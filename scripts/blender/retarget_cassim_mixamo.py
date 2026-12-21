"""Migrate Cassim's Bala asset onto Mixamo and bake three selected FBX takes."""

import argparse
from dataclasses import dataclass
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True

from cassim_mixamo_rig import build_mixamo_rig, legacy_t_pose
from hero_battle import aim_limb, set_orientation, weapon_contact
from locomotion_run_fit import RunFit
from opening_export import export_cel_gltf
from verify_locomotion import inspect_locomotion, make_foot_probe


ROOT = Path(__file__).resolve().parents[2]
FPS = 30
HIPS = "mixamorig:Hips"
SIDES = (("L", "Left"), ("R", "Right"))
COATS = ("Coat.L", "Coat.R")
SWORD_INTERVALS = 29
SWORD_IMPACT = 11


@dataclass
class Pose:
    rotations: dict
    travel: Vector

    def blend(self, other, weight):
        rotations = {name: rotation.slerp(other.rotations[name], weight)
                     for name, rotation in self.rotations.items()}
        return Pose(rotations, self.travel.lerp(other.travel, weight))


def ease(value):
    value = max(0.0, min(1.0, value))
    return value * value * (3 - 2 * value)


def mixamo(name):
    return f"mixamorig:{name}"


def legacy_map():
    mapping = {
        HIPS: "Pelvis", mixamo("Spine"): "Spine", mixamo("Spine2"): "Chest",
        mixamo("Neck"): "Neck", mixamo("Head"): "Head",
        **{name: name for name in COATS},
    }
    for suffix, side in SIDES:
        names = {
            "Shoulder": "Clavicle", "Arm": "Upper arm", "ForeArm": "Forearm", "Hand": "Hand",
            "UpLeg": "Thigh", "Leg": "Shin", "Foot": "Foot",
        }
        mapping.update({mixamo(side + target): f"{source}.{suffix}" for target, source in names.items()})
        for digit, legacy in (("Thumb", "Thumb"), ("Index", "Index"), ("Middle", "Middle"),
                              ("Ring", "Ring"), ("Pinky", "Little")):
            for joint in range(1, 4):
                mapping[mixamo(f"{side}Hand{digit}{joint}")] = f"{legacy}.{joint:02d}.{suffix}"
    return mapping


def rest_rotations(rig):
    world = rig.matrix_world
    return {bone.name: (world @ bone.matrix_local).to_quaternion() for bone in rig.data.bones}


def pose_rotations(rig):
    world = rig.matrix_world
    return {bone.name: (world @ bone.matrix).to_quaternion() for bone in rig.pose.bones}


def apply_pose(rig, pose):
    """Resolve absolute rotation targets through the deformation hierarchy."""
    assembled = {}
    for bone in rig.pose.bones:
        rest = bone.bone.matrix_local
        parent = bone.parent
        rotation = pose.rotations.get(bone.name)
        if parent:
            parent_rest = parent.bone.matrix_local
            parent_pose = assembled[parent.name]
            matrix = parent_pose @ parent_rest.inverted() @ rest
        else:
            matrix = rest.copy()
            matrix.translation += pose.travel
        if rotation is not None:
            position = matrix.translation.copy()
            matrix = rotation.to_matrix().to_4x4()
            matrix.translation = position
        if parent:
            basis = bone.bone.convert_local_to_pose(
                matrix, rest, parent_matrix=parent_pose, parent_matrix_local=parent_rest, invert=True,
            )
        else:
            basis = bone.bone.convert_local_to_pose(matrix, rest, invert=True)
        bone.rotation_mode = "QUATERNION"
        bone.matrix_basis = basis
        assembled[bone.name] = matrix
    bpy.context.view_layer.update()


def bind_weapons(source, target, neutral, weapons):
    source.data.pose_position = "REST"
    apply_pose(target, neutral)
    for prop, side in zip(weapons, ("Right", "Left"), strict=True):
        prop.hide_set(False)
        bpy.context.view_layer.update()
        world = prop.matrix_world.copy()
        prop.parent = target
        prop.parent_bone = mixamo(side + "Hand")
        prop.matrix_parent_inverse = Matrix.Identity(4)
        bpy.context.view_layer.update()
        prop.matrix_world = world
        bpy.context.view_layer.update()
        if (prop.matrix_world.translation - world.translation).length > .0001:
            raise RuntimeError(f"Unable to preserve {prop.name}'s grip on the Mixamo hand")
    source.data.pose_position = "POSE"


def capture_legacy(source, target):
    rig_animation = source.animation_data
    tracks = tuple((track.name, track.strips[0]) for track in rig_animation.nla_tracks)
    legacy_rest = rest_rotations(source)
    target_rest = rest_rotations(target)
    initial = source.matrix_world @ source.data.bones["Pelvis"].head_local
    legacy_t_pose(source)
    reference = pose_rotations(source)
    mapping = legacy_map()

    def remap(rotations, translation):
        desired = {new: rotations[old] @ reference[old].inverted() @ target_rest[new]
                   for new, old in mapping.items()}
        # Mixamo has a third spine section between the two legacy sections.
        lower = desired[mixamo("Spine")] @ target_rest[mixamo("Spine")].inverted()
        upper = desired[mixamo("Spine2")] @ target_rest[mixamo("Spine2")].inverted()
        desired[mixamo("Spine1")] = lower.slerp(upper, .5) @ target_rest[mixamo("Spine1")]
        return Pose(desired, translation)

    neutral = remap(legacy_rest, Vector())
    clips = {}
    for name, strip in tracks:
        if name in {"PilotWalk", "PilotRun", "PilotSwordAttack"}:
            continue
        rig_animation.action = strip.action
        rig_animation.action_slot = strip.action_slot
        start, end = round(strip.action_frame_start), round(strip.action_frame_end)
        samples = []
        for frame in range(start, end + 1):
            bpy.context.scene.frame_set(frame)
            travel = source.matrix_world @ source.pose.bones["Pelvis"].head - initial
            samples.append(remap(pose_rotations(source), travel))
        clips[name] = samples
    rig_animation.action = None
    return neutral, clips


def follow_coat(rotations, rest):
    hip_motion = rotations[HIPS] @ rest[HIPS].inverted()
    for (suffix, side), coat in zip(SIDES, COATS, strict=True):
        thigh = mixamo(side + "UpLeg")
        thigh_motion = rotations[thigh] @ rest[thigh].inverted()
        rotations[coat] = hip_motion.slerp(thigh_motion, .33) @ rest[coat]


def load_take(path, target):
    objects_before = set(bpy.data.objects)
    actions_before = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=str(path), global_scale=100.0)
    imported = set(bpy.data.objects) - objects_before
    donor, = (obj for obj in imported if obj.type == "ARMATURE")
    if any(obj.type == "MESH" for obj in imported):
        raise ValueError(f"Expected an animation-only Mixamo FBX: {path}")
    action = donor.animation_data.action
    start, end = action.frame_range
    scene = bpy.context.scene
    rate = scene.render.fps / scene.render.fps_base
    count = round((end - start) * FPS / rate)
    if count < 2:
        raise ValueError(f"Mixamo take has too few frames: {path}")
    neutral = rest_rotations(donor)
    target_rest = rest_rotations(target)
    required = set(target_rest) - set(COATS)
    if set(neutral) != required:
        raise ValueError(f"Mixamo joints do not match Cassim's rig: {path}")
    origin = donor.matrix_world @ donor.data.bones[HIPS].head_local
    frames = []
    for frame in range(count + 1):
        time = min(end, start + frame * rate / FPS)
        whole = math.floor(time)
        scene.frame_set(whole, subframe=time - whole)
        absolute = pose_rotations(donor)
        rotations = {name: absolute[name] @ neutral[name].inverted() @ target_rest[name] for name in required}
        follow_coat(rotations, target_rest)
        travel = donor.matrix_world @ donor.pose.bones[HIPS].head - origin
        frames.append(Pose(rotations, travel))
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    for action in set(bpy.data.actions) - actions_before:
        bpy.data.actions.remove(action)
    scene.render.fps = FPS
    scene.render.fps_base = 1
    return frames


def in_place(frames, name, first_contact):
    intervals = len(frames) - 1
    if not 0 <= first_contact < intervals:
        raise ValueError(f"{name}: contact frame falls outside the Mixamo take")
    displacement = frames[-1].travel - frames[0].travel
    horizontal = Vector((displacement.x, displacement.y, 0))
    print(f"{name}: {intervals} intervals, {horizontal.length:.3f} m, "
          f"nominal speed {FPS * horizontal.length / intervals:.3f} m/s")
    for index, frame in enumerate(frames):
        frame.travel -= horizontal * (index / intervals)
    # Start on the right contact so the audio cycle begins on a planted boot.
    # Close exactly at the same sample for Three.js's repeat blend.
    cycle = frames[first_contact:-1] + frames[:first_contact]
    return cycle + [Pose(cycle[0].rotations.copy(), cycle[0].travel.copy())]


def sample_sword(frames, index, donor_impact):
    if index <= SWORD_IMPACT:
        time = index * donor_impact / SWORD_IMPACT
    else:
        time = donor_impact + (index - SWORD_IMPACT) * (len(frames) - 1 - donor_impact) / (SWORD_INTERVALS - SWORD_IMPACT)
    base = min(math.floor(time), len(frames) - 2)
    return frames[base].blend(frames[base + 1], time - base)


def sword_poses(donor, guard, contact_index):
    # Complete the legacy guard with native terminal joints before blending.
    guard_rotations = guard.rotations
    chest_name = mixamo("Spine2")
    starts = set(donor[0].rotations) & set(guard_rotations)
    right = mixamo("RightHand")
    left = mixamo("LeftHand")
    poses = []
    for index in range(SWORD_INTERVALS + 1):
        phase = index / SWORD_INTERVALS
        source = sample_sword(donor, index, contact_index)
        weight = ease(phase / .20) * ease((1 - phase) / .28)
        framed = {key: guard_rotations[key].slerp(source.rotations[key], weight) for key in starts}
        chest_follow = framed[chest_name] @ guard_rotations[chest_name].inverted()
        for name in (mixamo("LeftShoulder"), mixamo("LeftArm"), mixamo("LeftForeArm"), left):
            # Keep Cassim's calame out of the donor's forward shield lane.
            offhand = chest_follow @ guard_rotations[name]
            framed[name] = offhand.slerp(source.rotations[name], .17 * weight)
        for hand in (right, left):
            for name in starts:
                if name.startswith(hand) and name != hand:
                    framed[name] = framed[hand] @ guard_rotations[hand].inverted() @ guard_rotations[name]
        # Preserve the planted guard at the contact ends. Adapt the short
        # donor step and pelvis drive during the cut.
        translation = guard.travel + (source.travel - donor[0].travel) * weight
        poses.append(Pose(framed, translation))
    return poses


def guide_cimeterre(rig, prop, phase):
    impact = SWORD_IMPACT / SWORD_INTERVALS
    strength = ease((phase - .23) / (impact - .23)) * ease((.65 - phase) / (.65 - impact))
    if not strength:
        return
    shoulder = rig.pose.bones[mixamo("RightArm")]
    elbow = rig.pose.bones[mixamo("RightForeArm")]
    hand = rig.pose.bones[mixamo("RightHand")]
    # Give the curve of the cimeterre some clearance from the coat during impact.
    wrist = hand.head.lerp(Vector((-.23, -.46, 1.08)), .55 * strength)
    aim_limb(shoulder, elbow, wrist, elbow.head - shoulder.head)
    blade = prop.rotation_quaternion @ Vector((0, 0, -1))
    orientation = hand.matrix.to_quaternion()
    current = orientation @ blade
    goal = current.lerp(Vector((.31, -.94, .11)).normalized(), .72 * strength)
    set_orientation(hand, current.rotation_difference(goal) @ orientation)


def sole_vertices(mesh):
    return {
        side: tuple(vertex.index for vertex in mesh.data.vertices
                    if vertex.co.z < .044 and vertex.co.x * sign > .066)
        for side, sign in (("Left", 1), ("Right", -1))
    }


def sole_floor(body, indices):
    evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return min((evaluated.matrix_world @ evaluated.data.vertices[index].co).z for index in indices)


def ground_pose(rig, body, indices, *, plant):
    floor = sole_floor(body, indices)
    if floor < .001 or plant:
        hips = rig.pose.bones[HIPS]
        hips.location += hips.bone.matrix_local.to_quaternion().inverted() @ Vector((0, 0, .001 - floor))
        bpy.context.view_layer.update()


def walk_contacts(rig, body, soles, phase):
    # Pin only the support foot during the opposite leg's recovery. Keeping
    # both feet at the floor erases the donor's small swing clearance.
    duty = .55
    phases = {"Right": phase, "Left": (phase - 15 / 31) % 1}
    support = tuple(vertex for side, local in phases.items() if local <= duty for vertex in soles[side])
    ground_pose(rig, body, support, plant=True)
    for side, local in phases.items():
        if local <= duty:
            continue
        sweep = (local - duty) / (1 - duty)
        crest = math.sin(math.pi * sweep) ** 1.4
        clearance = .001 + .066 * crest
        floor = sole_floor(body, soles[side])
        if floor >= clearance:
            continue
        thigh, shin, foot = (rig.pose.bones[mixamo(side + name)] for name in ("UpLeg", "Leg", "Foot"))
        roll = Quaternion((1, 0, 0), -math.radians(10) * crest)
        rotation = roll @ foot.matrix.to_quaternion()
        set_orientation(foot, rotation)
        lift = max(0.0, clearance - sole_floor(body, soles[side]))
        if lift:
            aim_limb(thigh, shin, foot.head + Vector((0, 0, lift)), shin.head - thigh.head)
            set_orientation(foot, rotation)


def align_walk_feet(rig, probe, phase):
    yaw_limit = 12
    samples = probe.sample()
    for side, contact in (("Right", 0), ("Left", 15 / 31)):
        local = (phase - contact + .32) % 1 - .32
        weight = ease((local + .13) / .13) * (1 - ease((local - .48) / .14))
        sample = samples[side.lower()]
        if not weight or sample.yaw is None:
            continue
        # A lifted boot can point almost vertically. Fade out the ground-plane correction there.
        rest_length = probe.rest[side.lower()].projected_length
        weight *= ease((sample.projected_length / rest_length - .36) / .28)
        yaw = sample.yaw
        target = max(-yaw_limit, min(yaw_limit, yaw))
        delta = max(-24, min(24, target - yaw)) * weight
        if abs(delta) < .01:
            continue

        thigh, shin, foot = (rig.pose.bones[mixamo(side + name)] for name in ("UpLeg", "Leg", "Foot"))
        turn = Quaternion((0, 0, 1), math.radians(delta))
        foot_rotation = turn @ foot.matrix.to_quaternion()
        # Counter the ankle rotation with an IK offset around the lowest part of the boot.
        # Keep the donor's lift and roll through push-off.
        front = ease(.5 + (sample.heel[2] - sample.toe[2]) / .07)
        contact_point = sample.heel + (sample.toe - sample.heel) * front
        offset = Vector((contact_point[0], -contact_point[1], 0)) - foot.head
        offset.z = 0
        ankle = foot.head + offset - turn @ offset
        pole = shin.head - thigh.head
        aim_limb(thigh, shin, ankle, pole)
        set_orientation(foot, foot_rotation)


def bake(rig, body, name, frames, soles, gait_probe, run_fit, weapon=None, marker=None):
    animation = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    animation.action = action
    previous = {}
    for index, sample in enumerate(frames):
        frame = index + 1
        bpy.context.scene.frame_set(frame)
        apply_pose(rig, sample)
        if name == "PilotSwordAttack":
            guide_cimeterre(rig, weapon, index / SWORD_INTERVALS)
        if run_fit is not None or name == "PilotWalk":
            intervals = len(frames) - 1
            gait_phase = (index % intervals) / intervals
            if run_fit is not None:
                run_fit.apply(gait_phase)
                ground_pose(rig, body, (*soles["Left"], *soles["Right"]), plant=False)
            else:
                align_walk_feet(rig, gait_probe, gait_phase)
                walk_contacts(rig, body, soles, gait_phase)
        elif name in {"PilotRun", "PilotSwordAttack", "RokokoCalame", "Attack", "Ability", "Defeat"}:
            ground_pose(rig, body, (*soles["Left"], *soles["Right"]), plant=name == "PilotSwordAttack")
        if marker is not None and frame == marker:
            weapon_contact(rig, name, weapon)
        for bone in rig.pose.bones:
            rotation = bone.rotation_quaternion.copy()
            if bone.name in previous:
                rotation.make_compatible(previous[bone.name])
            previous[bone.name] = rotation
            bone.rotation_quaternion = rotation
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
    print(f"Baked {name}: {len(frames) - 1} intervals")


def export(rig, body, props, blend_path, glb_path):
    for obj in bpy.context.scene.objects:
        obj.select_set(False)
    for obj in (rig, *rig.children):
        obj.hide_set(False)
        obj.select_set(True)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.context.scene.frame_set(1)
    result = export_cel_gltf(
        body, props=props, filepath=str(glb_path), export_format="GLB",
        use_selection=True, export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True, export_def_bones=True,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"glTF export returned {result}")
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != "PilotWalk"
    for prop in props:
        prop.hide_set(True)
    bpy.context.scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rig", type=Path, required=True, help="Cassim's skinned Mixamo FBX in T-pose")
    parser.add_argument("--walk", type=Path, required=True)
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--sword", type=Path, required=True)
    parser.add_argument("--blend", type=Path, required=True)
    parser.add_argument("--glb", type=Path, required=True)
    parser.add_argument("--locomotion-profile", type=Path, default=ROOT / "sources/3d/cassim-locomotion-qa.json")
    parser.add_argument("--locomotion-report-only", action="store_true", help="Reproduce an archived bake with known quality findings")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source_path = ROOT / "sources/3d/cassim-retargeted.blend"
    paths = (source_path, args.rig, args.walk, args.run, args.sword, args.blend, args.glb, args.locomotion_profile)
    if len({path.resolve() for path in paths}) != len(paths):
        parser.error("The Mixamo migration requires distinct inputs and outputs")
    protected = {ROOT / "sources/3d/cassim-opening.blend",
                 ROOT / "sources/3d/archives/cassim-opening.glb",
                 ROOT / "sources/3d/archives/cassim-retargeted.glb"}
    if {args.blend.resolve(), args.glb.resolve()} & protected:
        parser.error("The legacy Cassim assets are the migration reference")
    profile = json.loads(args.locomotion_profile.read_text(encoding="utf-8-sig"))
    bpy.ops.wm.open_mainfile(filepath=str(source_path), use_scripts=False)
    source = bpy.data.objects["Cassim rig"]
    original_body = bpy.data.objects["Cassim"]
    weapons = bpy.data.objects["BattleSword"], bpy.data.objects["BattleCalame"]
    legacy_actions = set(bpy.data.actions)
    body, rig = build_mixamo_rig(args.rig, original_body, source)
    neutral, legacy = capture_legacy(source, rig)
    bind_weapons(source, rig, neutral, weapons)
    for obj in tuple(bpy.context.scene.objects):
        if obj not in (rig, body, *weapons):
            bpy.data.objects.remove(obj, do_unlink=True)
    for action in legacy_actions:
        bpy.data.actions.remove(action)
    body.name = "Cassim"

    walk = in_place(load_take(args.walk, rig), "PilotWalk", 26)
    run = in_place(load_take(args.run, rig), "PilotRun", 19)
    sword = sword_poses(load_take(args.sword, rig), legacy["BattleIdle"][0], 15)
    soles = sole_vertices(body)
    fit_configs = {name: clip["run_fit"] for name, clip in profile["clips"].items() if "run_fit" in clip}
    gait_probe = make_foot_probe(body, rig, profile, measure_hips=bool(fit_configs))
    run_fits = {name: RunFit.from_profile(gait_probe, config) for name, config in fit_configs.items()}
    contacts = {"Attack": (12, weapons[1]), "Ability": (20, weapons[0]),
                "RokokoCalame": (20, weapons[1]), "PilotSwordAttack": (1 + SWORD_IMPACT, weapons[0])}
    for name, frames in {**legacy, "PilotWalk": walk, "PilotRun": run, "PilotSwordAttack": sword}.items():
        marker, weapon = contacts.get(name, (None, None))
        bake(rig, body, name, frames, soles, gait_probe, run_fits.get(name), weapon, marker)
    checks = inspect_locomotion(body, rig, profile)
    for issue in checks["issues"]:
        print(f"Locomotion: {issue}", flush=True)
    if checks["issues"] and not args.locomotion_report_only:
        raise RuntimeError("Locomotion quality gate failed before writing the BLEND or GLB")
    export(rig, body, weapons, args.blend, args.glb)


if __name__ == "__main__":
    main()
