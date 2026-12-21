"""Transfer the Bala captain and bake his two-handed Great Sword motions."""

import argparse
import math
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import bpy
from mathutils import Matrix, Quaternion, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from al_ras_hands import GRIP_CENTERS, finger_turns, grip_axis
from al_ras_leader_sheath import DRAW_INTERVALS, DRAW_SWAP, SHEATHED, LeaderScabbard, attach as marker_on, intro_clips
from al_ras_mixamo_rig import POSITION_TOLERANCE, _bind_skin, _check_topology_and_uv, _mesh_and_rig
from cassim_mixamo_rig import _apply_world_transform
from hero_battle import aim_limb, set_orientation
from opening_export import export_cel_gltf
from retarget_al_ras_axe_mixamo import bind_axe, calibrated_rest, capture_existing, settle_defeat
from retarget_cassim_mixamo import (
    HIPS, Pose, apply_pose, ease, ground_pose, legacy_map, mixamo, pose_rotations, rest_rotations, sole_floor,
)
from rig_al_ras_bala import LEADER


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "sources/3d/al-ras-leader-bala.blend"
ARCHIVE = ROOT / "sources/3d/mixamo/al-ras-leader/Great Sword Pack.zip"
WALK_ARCHIVE = ROOT / "sources/3d/mixamo/cassim/Action Adventure Pack.zip"
INTRO_WALK = "walking.fbx"
RIG_SOURCE = "Chef-Al-Ras-Mixamo-A-pose.fbx"
ATTACK_CONTACT = 13
ATTACK_INTERVALS = 29
SHAFT = Vector((0, 0, 1))
RIGHT_GRIP = Vector((.001, 0, .332))
LEFT_GRIP = Vector((.001, 0, .418))
EDGE = Vector((.05032, 0, -.076))
SPINE = Vector((-.00517, 0, -.076))
TIP = Vector((-.065, 0, -.497))
TAKES = {
    "BattleIdle": ("great sword idle.fbx", 53),
    "Walk": ("great sword walk.fbx", 41),
    "BattleAdvance": ("great sword run (2).fbx", 18),
    "BattleRetreat": ("great sword walk (2).fbx", 20),
    "Attack": ("great sword attack.fbx", ATTACK_INTERVALS),
    "Brace": ("great sword blocking.fbx", 19),
    "Hit": ("great sword impact (2).fbx", 12),
}
ARMED_LOOPS = {"BattleIdle", "Guard", "Walk", "BattleAdvance", "BattleRetreat"}
LOOPS = ARMED_LOOPS | {"ApproachSheathed", "GuardSheathed"}
ARMED = ARMED_LOOPS | {"Attack", "Brace", "Hit", "Dodge"}


def build_leader_skin(path, obj, legacy):
    upload, skin, rig = _mesh_and_rig(path, obj)
    _check_topology_and_uv(legacy.data, upload.data)
    _check_topology_and_uv(upload.data, skin.data)
    _apply_world_transform(rig)
    body = bpy.data.objects.new("Al Ras Leader Mixamo", legacy.data.copy())
    bpy.context.collection.objects.link(body)
    for slot, old in zip(body.material_slots, legacy.material_slots, strict=True):
        slot.link = old.link
        slot.material = old.material
    for vertex, reference, skinned in zip(body.data.vertices, upload.data.vertices, skin.data.vertices, strict=True):
        position = upload.matrix_world @ reference.co
        if (position - skin.matrix_world @ skinned.co).length > POSITION_TOLERANCE:
            raise ValueError(f"The captain's Mixamo skin differs from the upload at vertex {vertex.index}")
        vertex.co = position
    body.data.update()
    _bind_skin(body, rig, skin)
    rig.name = "Al Ras Leader Mixamo Rig"
    rig.show_in_front = True
    return body, rig


def load_take(path, rig, name, intervals):
    before = set(bpy.data.objects)
    actions = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=str(path), global_scale=100.0)
    imported = set(bpy.data.objects) - before
    donor, = (obj for obj in imported if obj.type == "ARMATURE")
    if any(obj.type == "MESH" for obj in imported):
        raise ValueError(f"Expected a Great Sword animation-only FBX for {name}")
    action = donor.animation_data.action
    start, end = action.frame_range
    scene = bpy.context.scene
    if round(scene.render.fps / scene.render.fps_base) != 30 or set(donor.data.bones.keys()) != set(rig.data.bones.keys()):
        raise ValueError(f"Great Sword take {name} has unexpected sampling or joints")
    donor_rest = rest_rotations(donor)
    reference = calibrated_rest(rig, donor_rest)
    deltas = {joint: donor_rest[joint].inverted() @ rest for joint, rest in reference.items()}
    hips = donor.pose.bones[HIPS]
    scene.frame_set(round(start))
    origin = (donor.matrix_world @ hips.head).copy()
    target_hip = rig.data.bones[HIPS].head_local.z
    donor_hip = (donor.matrix_world @ hips.bone.head_local).z
    if not .6 < donor_hip < 1.3:
        raise ValueError(f"Great Sword take {name} has an unexpected scale: {donor_hip} m pelvis")
    support_height = (origin.z - donor_hip) * target_hip / donor_hip
    samples = []
    for index in range(intervals + 1):
        phase = index / intervals
        if name == "Attack":
            # The fast part of the authored cut falls near source interval 13 of 36.
            contact = ATTACK_CONTACT / ATTACK_INTERVALS
            phase = .36 * phase / contact if phase < contact else .36 + .64 * (phase - contact) / (1 - contact)
        elif name == "Brace":
            phase *= .56
        time = start + phase * (end - start)
        whole = math.floor(time)
        scene.frame_set(whole, subframe=time - whole)
        rotations = {joint: rotation @ deltas[joint] for joint, rotation in pose_rotations(donor).items()}
        travel = (donor.matrix_world @ hips.head - origin) * (target_hip / donor_hip)
        travel.z += support_height
        if name in LOOPS:
            travel.x = travel.y = 0
        else:
            travel.x *= .48
            travel.y *= .48
        samples.append(Pose(rotations, travel))
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    for item in set(bpy.data.actions) - actions:
        bpy.data.actions.remove(item)
    if name in LOOPS:
        samples[-1] = samples[0]
    return samples


def blade_orientation(shaft, edge):
    z = Vector(shaft).normalized()
    x = (Vector(edge) - z * z.dot(Vector(edge))).normalized()
    return Matrix((x, z.cross(x), z)).transposed().to_quaternion()


def drive_lunge(rig, strength):
    feet = []
    for side in ("Left", "Right"):
        thigh, shin, foot = (rig.pose.bones[mixamo(side + part)] for part in ("UpLeg", "Leg", "Foot"))
        feet.append((thigh, shin, foot, foot.head.copy(), foot.matrix.to_quaternion(), shin.head - thigh.head))
    hips = rig.pose.bones[HIPS]
    hips.location += hips.bone.matrix_local.to_quaternion().inverted() @ (Vector((0, -.18, -.024)) * strength)
    bpy.context.view_layer.update()
    for thigh, shin, foot, position, rotation, pole in feet:
        aim_limb(thigh, shin, position, pole)
        set_orientation(foot, rotation)


def plant_defeat(rig, body, left_sole, phase):
    settle_defeat(rig, body, phase)
    strength = ease((phase - .38) / .52)
    if strength:
        thigh, shin, foot = (rig.pose.bones[mixamo("Left" + part)] for part in ("UpLeg", "Leg", "Foot"))
        rotation = foot.matrix.to_quaternion()
        height = sole_floor(body, left_sole)
        target = foot.head + Vector((0, -.085, min(0, .006 - height))) * strength
        aim_limb(thigh, shin, target, shin.head - thigh.head)
        set_orientation(foot, rotation)


def grip_pole(arm, forearm, wrist, palm, pole):
    """Keep the original elbow side, turning it towards a straight wrist."""
    shoulder_to_hand = (wrist - arm.head).normalized()
    bend = (pole - shoulder_to_hand * pole.dot(shoulder_to_hand)).normalized()
    anatomical = -(palm - shoulder_to_hand * palm.dot(shoulder_to_hand)).normalized()
    if not bend.length_squared or not anatomical.length_squared:
        return pole
    angle = math.atan2(shoulder_to_hand.dot(bend.cross(anatomical)), bend.dot(anatomical))
    current = (wrist - forearm.head).angle(palm)
    # Avoid switching elbow sides when the alternate pole points directly
    # against the authored bend.
    turn = 1.05 * math.sin(angle) * ease((current - .30) / .70)
    return Quaternion(shoulder_to_hand, turn) @ bend


class TwoHandedGrip:
    def __init__(self, rig, weapon, guard):
        self.weapon = weapon
        self.bones = rig.pose.bones
        self.right = self.bones[mixamo("RightHand")]
        self.left = self.bones[mixamo("LeftHand")]
        rest_center = Vector(GRIP_CENTERS[LEADER.source])
        self.right_palm = self.right.bone.matrix_local.inverted() @ rest_center
        rest_center.x *= -1
        self.left_palm = self.left.bone.matrix_local.inverted() @ rest_center
        self.forward = {}
        for side, hand in (("Right", self.right), ("Left", self.left)):
            knuckle = self.bones[mixamo(side + "HandMiddle1")].bone.head_local
            self.forward[side] = (hand.bone.matrix_local.inverted() @ knuckle).normalized()
        self.left_axis = self.left.bone.matrix_local.to_quaternion().inverted() @ grip_axis(LEADER.source, "L")
        position = self.weapon.matrix_world.copy()
        center = position @ Vector(LEADER.grip)
        position = position @ Quaternion(SHAFT, math.radians(168)).to_matrix().to_4x4()
        position.translation += center - position @ RIGHT_GRIP
        self.weapon.matrix_world = position
        bpy.context.view_layer.update()
        self.weapon_in_hand = self.right.matrix.to_quaternion().inverted() @ self.weapon.matrix_world.to_quaternion()

        apply_pose(rig, guard)
        self.ready_orientation = blade_orientation((.20, .42, -.886), (-.78, -.31, -.34))
        set_orientation(self.right, self.ready_orientation @ self.weapon_in_hand.inverted())
        orientation = self.left.matrix.to_quaternion()
        blade_frame = weapon.matrix_world.to_quaternion()
        axis = orientation @ self.left_axis
        shaft = blade_frame @ SHAFT
        aligned = axis.rotation_difference(shaft if axis.dot(shaft) > 0 else -shaft) @ orientation
        aligned = Quaternion(shaft, math.radians(42)) @ aligned
        self.left_orientation = blade_frame.inverted() @ aligned
        wrist_offset = self.left_orientation @ self.left_palm
        self.target = marker_on(weapon, "LeftHandGrip", LEFT_GRIP - wrist_offset / LEADER.weapon_scale)
        self.edge = marker_on(weapon, "SwordEdgeContact", EDGE)
        marker_on(weapon, "SwordSpineContact", SPINE)
        marker_on(weapon, "SwordTip", TIP)
        self.attack_axes = [(0, blade_frame)]
        for frame, direction, edge in ((8, (.35, -.48, -.80), (-.71, -.28, -.16)),
                                       (10, (.38, .55, -.74), (.20, -.26, -.945)),
                                       (ATTACK_CONTACT, (-.19, .94, .28), (.20, .04, -.96)),
                                       (19, (.30, .57, .76), None)):
            previous = self.attack_axes[-1][1]
            axis = Vector(direction).normalized()
            rotation = blade_orientation(axis, edge) if edge else (previous @ SHAFT).rotation_difference(axis) @ previous
            self.attack_axes.append((frame, rotation))
        self.attack_axes.append((ATTACK_INTERVALS, blade_frame))
        mapping = legacy_map()
        curls = finger_turns(LEADER.source, "Ride", 1)
        self.fingers = {}
        for joint, old in mapping.items():
            if old in curls and joint in self.bones:
                reference = self.bones[joint].bone.matrix_local.to_quaternion()
                self.fingers[joint] = reference.inverted() @ curls[old] @ reference

    def orient_attack(self, frame):
        for (start, first), (end, last) in zip(self.attack_axes, self.attack_axes[1:]):
            if frame <= end:
                # Interpolate blade space directly so the forearm cannot flip the sword around its axis.
                fraction = (frame - start) / (end - start)
                rotation = first.slerp(last, fraction)
                set_orientation(self.right, rotation @ self.weapon_in_hand.inverted())
                return

    def curl(self, side, strength=1):
        prefix = mixamo(side + "Hand")
        for joint, rotation in self.fingers.items():
            if joint.startswith(prefix):
                self.bones[joint].rotation_quaternion = self.bones[joint].rotation_quaternion.slerp(rotation, strength)
        bpy.context.view_layer.update()

    def place_limbs(self, attack_frame, *, brace=0):
        right_arm, right_forearm = (self.bones[mixamo("Right" + part)] for part in ("Arm", "ForeArm"))
        left_arm, left_forearm = (self.bones[mixamo("Left" + part)] for part in ("Arm", "ForeArm"))
        if attack_frame is None:
            sword = self.ready_orientation @ Quaternion(SHAFT, math.radians(-60) * brace)
            set_orientation(self.right, sword @ self.weapon_in_hand.inverted())
        else:
            clearance = ease((attack_frame - 3) / 4) * ease((12 - attack_frame) / 2)
            if clearance:
                # Carry the rising blade outside the right shoulder, clear of the head.
                wrist = self.right.head + Vector((-.073, -.03, 0)) * clearance
                aim_limb(right_arm, right_forearm, wrist, Vector((-.75, .10, -.65)))
            self.orient_attack(attack_frame)
        target = self.target.matrix_world.translation.copy()
        reach = left_arm.length + left_forearm.length - .014
        blend = ease(attack_frame / 4) * ease((ATTACK_INTERVALS - attack_frame) / 5) if attack_frame is not None else 0
        # Give the support hand room, then move the elbow around the hand
        # instead of letting the fixed sword heading fold the wrist back.
        orientation = self.right.matrix.to_quaternion()
        pole = (right_forearm.head - right_arm.head).normalized().lerp(Vector((-.75, .10, -.65)).normalized(), blend)
        wrist = self.right.head.copy()
        palm = orientation @ self.forward["Right"]
        if brace:
            neutral_elbow = wrist - palm * right_forearm.length - right_arm.head
            neutral_wrist = right_arm.head + neutral_elbow.normalized() * right_arm.length + palm * right_forearm.length
            bend = (wrist - right_forearm.head).angle(palm)
            wrist = wrist.lerp(neutral_wrist, .72 * ease((bend - .85) / .70))
        offset = target + wrist - self.right.head - left_arm.head
        wrist += offset.normalized() * min(0, reach - offset.length)
        pole = grip_pole(right_arm, right_forearm, wrist, palm, pole)
        aim_limb(right_arm, right_forearm, wrist, pole)
        set_orientation(self.right, orientation)
        target = self.target.matrix_world.translation.copy()
        pole = left_forearm.head - left_arm.head if attack_frame is None else Vector((.75, .10, -.65))
        if attack_frame is not None:
            pole = (left_forearm.head - left_arm.head).normalized().lerp(pole.normalized(), blend)
        orientation = self.weapon.matrix_world.to_quaternion() @ self.left_orientation
        pole = grip_pole(left_arm, left_forearm, target, orientation @ self.forward["Left"], pole)
        aim_limb(left_arm, left_forearm, target, pole)
        set_orientation(self.left, orientation)
        for joint, rotation in self.fingers.items():
            self.bones[joint].rotation_quaternion = rotation
        bpy.context.view_layer.update()
        return (self.left.head - target).length


def bake(rig, body, grip, sheath, name, samples, soles, left_sole):
    animation = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    animation.action = action
    previous = {}
    grips = []
    # Resolve the closed two-handed chain at 60 Hz through the swing. Baking
    # two independent arm chains at 30 Hz lets the support hand drift between keys.
    step = 1 if name == "Attack" else 2
    for frame_index in range(0, (len(samples) - 1) * 2 + 1, step):
        index, half = divmod(frame_index, 2)
        pose = samples[index].blend(samples[index + 1], .5) if half else samples[index]
        index += half * .5
        frame = frame_index + 1
        bpy.context.scene.frame_set(frame)
        apply_pose(rig, pose)
        contact = ease((index - 9) / 4) * ease((19 - index) / 6) if name == "Attack" else 0
        if contact:
            drive_lunge(rig, contact)
        if name != "Ride":
            ground_pose(rig, body, soles, plant=name in LOOPS or name in SHEATHED or name in {"Attack", "DrawGreatSword"})
        if name == "Defeat":
            plant_defeat(rig, body, left_sole, index / (len(samples) - 1))
            ground_pose(rig, body, soles, plant=False)
        if name in ARMED:
            brace = ease(index / (len(samples) - 1)) if name == "Brace" else 0
            grips.append(grip.place_limbs(index if name == "Attack" else None, brace=brace))
        if name in SHEATHED:
            error = sheath.hold_pommel()
            if error > .035:
                arm = sheath.right
                print(f"Pommel {tuple(sheath.pommel.matrix_world.translation)}, shoulder {tuple(arm.arm.head)}, wrist {tuple(arm.hand.head)}, reach {arm.arm.length + arm.forearm.length:.3f} m", flush=True)
                raise ValueError(f"{name} cannot reach the sheathed pommel at {index}: {error:.4f} m")
        if name == "DrawGreatSword":
            error = sheath.draw(int(index))
            if index == DRAW_SWAP:
                gap = (sheath.drawn.matrix_world.translation - sheath.sheathed.matrix_world.translation).length
                print(f"Draw swap: {gap:.6f} m blade alignment error at frame {DRAW_SWAP + 1}", flush=True)
                if gap > .018:
                    raise ValueError("The drawn sword must align with the sheathed sword at the visibility handoff")
            if index == DRAW_INTERVALS:
                gap = (sheath.drawn.matrix_world.translation - grip.weapon.matrix_world.translation).length
                print(f"Combat handoff: {gap:.6f} m blade alignment error at frame {DRAW_INTERVALS + 1}", flush=True)
                if gap > .018:
                    raise ValueError("The left and right sword must align at the combat handoff")
            if error > .045:
                raise ValueError(f"The drawing hand cannot reach the hilt at {index}: {error:.4f} m")
        if name == "Attack" and index == ATTACK_CONTACT:
            position = rig.matrix_world.inverted() @ grip.edge.matrix_world.translation
            marker_on(rig, "AttackContact", position)
            print(f"Leader impact: {tuple(position)} at {index}/{ATTACK_INTERVALS}", flush=True)
            if not (.65 < position.xy.length < 1.10 and position.y < -.35 and .65 < position.z < 1.45):
                raise ValueError(f"Great Sword impact falls outside the Bala target corridor: {tuple(position)}")
        for bone in rig.pose.bones:
            value = bone.rotation_quaternion.copy()
            if bone.name in previous:
                value.make_compatible(previous[bone.name])
            previous[bone.name] = value
            bone.rotation_quaternion = value
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
        rig.pose.bones[HIPS].keyframe_insert("location", frame=frame, group=HIPS)
    slot = animation.action_slot
    for curve in action.layers[0].strips[0].channelbag(slot).fcurves:
        for key in curve.keyframe_points:
            key.interpolation = "LINEAR"
    animation.action = None
    track = animation.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action).action_slot = slot
    track.mute = True
    slip = max(grips, default=0)
    print(f"Baked {name}: {len(samples) - 1} intervals, maximum grip slip {slip:.5f} m", flush=True)
    if slip > .013:
        raise ValueError(f"{name} moved the support hand more than 13 mm off the sword")


def export_leader(rig, body, props, args):
    scene = bpy.context.scene
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    scene.frame_set(1)
    result = export_cel_gltf(body, props=props, filepath=str(args.glb), export_format="GLB",
                             export_animation_mode="NLA_TRACKS", export_anim_slide_to_zero=True,
                             export_def_bones=True)
    if "FINISHED" not in result:
        raise RuntimeError(f"glTF export returned {result}")
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != "GuardSheathed"
    for prop in props[:2]:
        prop.hide_set(True)
    scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend), compress=True)


def rebuild(folder, archive, args):
    with ZipFile(archive) as pack:
        for filename in (RIG_SOURCE, *(filename for filename, _ in TAKES.values())):
            (folder / filename).write_bytes(pack.read(filename))
    with ZipFile(WALK_ARCHIVE) as pack:
        (folder / INTRO_WALK).write_bytes(pack.read(INTRO_WALK))

    bpy.ops.wm.open_mainfile(filepath=str(SOURCE), use_scripts=False, load_ui=False)
    legacy = bpy.data.objects[LEADER.output]
    source = legacy.parent
    sword = bpy.data.objects["AlRasWeapon"]
    legacy_actions = set(bpy.data.actions)
    obj = ROOT / "sources/3d/mixamo-upload/Chef-Al-Ras-Mixamo-A-pose.obj"
    body, rig = build_leader_skin(folder / RIG_SOURCE, obj, legacy)
    clips = capture_existing(source, rig)
    bind_axe(source, rig, sword)
    for item in tuple(bpy.context.scene.objects):
        if item not in (body, rig, sword):
            bpy.data.objects.remove(item, do_unlink=True)
    for action in legacy_actions:
        bpy.data.actions.remove(action)

    for name, (filename, intervals) in TAKES.items():
        clips[name] = load_take(folder / filename, rig, name, intervals)
    guard = clips["BattleIdle"][0]
    clips["Guard"] = clips["BattleIdle"]
    for name, last in (("Attack", 6), ("Hit", 4)):
        samples = clips[name]
        clips[name] = [guard.blend(sample, ease(index / 4) * ease((len(samples) - 1 - index) / last))
                       for index, sample in enumerate(samples)]
    grip = TwoHandedGrip(rig, sword, guard)
    soles = tuple(vertex.index for vertex in body.data.vertices if vertex.co.z < .044 and abs(vertex.co.x) > .066)
    left_sole = tuple(index for index in soles if body.data.vertices[index].co.x > 0)
    if not left_sole or len(left_sole) == len(soles):
        raise ValueError("Unable to measure the boots of the Al Ras captain")
    sheath = LeaderScabbard(rig, sword, grip, guard, clips["Idle"][0], body, soles)
    approach = load_take(folder / INTRO_WALK, rig, "ApproachSheathed", 31)
    clips = intro_clips(clips, approach) | clips
    bpy.context.scene.render.fps = 60
    for name, samples in clips.items():
        bake(rig, body, grip, sheath, name, samples, soles, left_sole)
    export_leader(rig, body, (sword, sheath.drawn, sheath.scabbard, sheath.sheathed, sheath.hanger), args)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", default=ARCHIVE, type=Path)
    parser.add_argument("--blend", required=True, type=Path)
    parser.add_argument("--glb", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.blend.resolve() == SOURCE or args.glb.resolve() == ROOT / "sources/3d/archives/al-ras-leader-bala.glb":
        parser.error("The original Bala captain must remain distinct from the outputs")
    for path in (args.blend, args.glb):
        if not path.is_absolute():
            parser.error("Output paths must be absolute because Blender opens the source blend")
    scratch = Path(os.environ.get("TEMP", Path.home() / "AppData/Local/Temp")).resolve()
    if not scratch.is_dir() or scratch.is_relative_to(ROOT):
        parser.error("TEMP must be an accessible directory outside the repository")
    with TemporaryDirectory(dir=scratch, prefix="djinns-leader-mixamo-") as directory:
        rebuild(Path(directory), args.archive.resolve(), args)


if __name__ == "__main__":
    main()
