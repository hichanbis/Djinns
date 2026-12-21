"""Migrate the Bala axeman to Mixamo and adapt the pack's vertical axe cut."""

import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from al_ras_mixamo_rig import build_axe_mixamo_rig
from hero_battle import aim_limb, set_orientation
from opening_export import export_cel_gltf
from retarget_cassim_mixamo import (
    HIPS, Pose, apply_pose, ease, ground_pose, legacy_map, mixamo, pose_rotations, rest_rotations,
)


ROOT = Path(__file__).resolve().parents[2]
FPS = 30
ATTACK_INTERVALS = 29
ATTACK_CONTACT = 13
SOURCE_CONTACT = 26
AXE_EDGE = Vector((-.164, 0, .574))
SIDES = ("Left", "Right")


def capture_existing(source, target):
    animation = source.animation_data
    tracks = [(track.name, track.strips[0]) for track in animation.nla_tracks]
    animation.use_nla = False
    old_rest = rest_rotations(source)
    new_rest = rest_rotations(target)
    origin = source.matrix_world @ source.data.bones["Pelvis"].head_local
    mapping = {new: old.replace("Upper arm", "UpperArm") for new, old in legacy_map().items()}
    mapping = {new: old for new, old in mapping.items() if old in old_rest and new in new_rest}
    clips = {}
    for name, strip in tracks:
        if name == "Attack":
            continue
        animation.action = strip.action
        animation.action_slot = strip.action_slot
        samples = []
        for frame in range(round(strip.action_frame_start), round(strip.action_frame_end) + 1):
            bpy.context.scene.frame_set(frame)
            absolute = pose_rotations(source)
            rotations = {new: absolute[old] @ old_rest[old].inverted() @ new_rest[new] for new, old in mapping.items()}
            lower = rotations[mixamo("Spine")] @ new_rest[mixamo("Spine")].inverted()
            upper = rotations[mixamo("Spine2")] @ new_rest[mixamo("Spine2")].inverted()
            rotations[mixamo("Spine1")] = lower.slerp(upper, .5) @ new_rest[mixamo("Spine1")]
            travel = source.matrix_world @ source.pose.bones["Pelvis"].head - origin
            samples.append(Pose(rotations, travel))
        clips[name] = samples
    animation.action = None
    return clips


def bind_axe(source, rig, axe):
    source.data.pose_position = "REST"
    axe.hide_set(False)
    bpy.context.view_layer.update()
    world = axe.matrix_world.copy()
    apply_pose(rig, Pose({}, Vector()))
    axe.parent = rig
    axe.parent_type = "BONE"
    axe.parent_bone = mixamo("RightHand")
    axe.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()
    axe.matrix_world = world
    bpy.context.view_layer.update()
    if (axe.matrix_world.translation - world.translation).length > .0001:
        raise ValueError("The axe did not preserve its bind position in the right hand")


def calibrated_rest(rig, donor_rest):
    """Use a virtual T-pose reference for the arms of the A-pose target."""
    rest = rest_rotations(rig)
    calibrated = rest.copy()
    length_axis = Vector((0, 1, 0))
    for side in SIDES:
        arm_correction = Quaternion()
        for part in ("Arm", "ForeArm", "Hand"):
            name = mixamo(side + part)
            current = arm_correction @ rest[name]
            direction = donor_rest[name] @ length_axis
            calibrated[name] = (current @ length_axis).rotation_difference(direction) @ current
            arm_correction = calibrated[name] @ rest[name].inverted()
    return calibrated


def attack_time(index, source_intervals):
    if index <= ATTACK_CONTACT:
        return index * SOURCE_CONTACT / ATTACK_CONTACT
    return SOURCE_CONTACT + (index - ATTACK_CONTACT) * (source_intervals - SOURCE_CONTACT) / (ATTACK_INTERVALS - ATTACK_CONTACT)


def capture_cut(path, rig, guard):
    prior = set(bpy.context.scene.objects)
    bpy.ops.import_scene.fbx(filepath=str(path), global_scale=100)
    imported = set(bpy.context.scene.objects) - prior
    donor, = (obj for obj in imported if obj.type == "ARMATURE")
    if any(obj.type == "MESH" for obj in imported):
        raise ValueError("The cut must come from the animation-only FBX")
    action = donor.animation_data.action
    start, end = action.frame_range
    if round(end - start) != 68 or bpy.context.scene.render.fps != FPS:
        raise ValueError("Expected the Pro Melee Axe Pack cut at 30 fps over 68 intervals")
    donor_rest = rest_rotations(donor)
    if set(donor_rest) != set(rig.data.bones.keys()):
        raise ValueError("The donor armature must match the native Mixamo joints")
    calibrated = calibrated_rest(rig, donor_rest)

    apply_pose(rig, guard)
    guard_rotations = pose_rotations(rig)
    hips = donor.pose.bones[HIPS]
    bpy.context.scene.frame_set(round(start))
    origin = donor.matrix_world @ hips.head
    samples = []
    for index in range(ATTACK_INTERVALS + 1):
        time = start + attack_time(index, end - start)
        frame = math.floor(time)
        bpy.context.scene.frame_set(frame, subframe=time - frame)
        weight = ease(index / 5) * ease((ATTACK_INTERVALS - index) / 8)
        absolute = pose_rotations(donor)
        rotations = {name: guard_rotations[name].slerp(absolute[name] @ donor_rest[name].inverted() @ reference, weight)
                     for name, reference in calibrated.items()}
        # Keep the authored fingers closed around the axe handle when the hand turns.
        right_hand = mixamo("RightHand")
        hand_delta = rotations[right_hand] @ guard_rotations[right_hand].inverted()
        for name in rotations:
            if name.startswith(right_hand) and name != right_hand:
                rotations[name] = hand_delta @ guard_rotations[name]
        travel = guard.travel + (donor.matrix_world @ hips.head - origin) * weight
        samples.append(Pose(rotations, travel))
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.actions.remove(action)
    return samples


def striking_axis(index):
    # Shaft headings through the overhead wind-up and downward follow-through.
    keys = ((6, Vector((-.18, .35, .92))), (9, Vector((-.12, .59, .80))),
            (11, Vector((-.10, -.45, .89))), (13, Vector((.08, -.95, -.30))),
            (16, Vector((.18, -.56, -.81))), (20, Vector((.15, -.64, -.75))),
            (23, Vector((.10, -.81, -.58))))
    for (first, left), (last, right) in zip(keys, keys[1:]):
        if index <= last:
            weight = ease((index - first) / (last - first))
            return left.normalized().slerp(right.normalized(), weight)
    return keys[-1][1].normalized()


def guide_axe(rig, axe, index):
    strength = ease((index - 3) / 4) * ease((27 - index) / 7)
    if not strength:
        return
    arm, forearm, hand = (rig.pose.bones[mixamo("Right" + name)] for name in ("Arm", "ForeArm", "Hand"))
    impact = ease((index - 9) / (ATTACK_CONTACT - 9)) * ease((18 - index) / (18 - ATTACK_CONTACT))
    if impact:
        wrist = hand.head.lerp(Vector((-.26, -.48, 1.32)), .55 * impact)
        aim_limb(arm, forearm, wrist, forearm.head - arm.head)

    shaft = striking_axis(index)
    blade = Vector((1, 0, 0)).cross(shaft).normalized()
    x = -blade
    desired = Matrix((x, shaft.cross(x), shaft)).transposed().to_quaternion()
    current = axe.matrix_world.to_quaternion()
    goal = current.slerp(desired, strength)
    arm_axis = (forearm.tail - forearm.head).normalized()
    head_axis = Vector((0, 0, 1))
    before = current @ head_axis
    after = goal @ head_axis
    twist = math.atan2(arm_axis.dot(before.cross(after)), before.dot(after) - before.dot(arm_axis) * after.dot(arm_axis))
    twist = max(math.radians(-60), min(math.radians(60), twist))
    set_orientation(forearm, Quaternion(arm_axis, twist) @ forearm.matrix.to_quaternion())
    correction = goal @ axe.matrix_world.to_quaternion().inverted()
    set_orientation(hand, correction @ hand.matrix.to_quaternion())


def contact_marker(rig, axe):
    found, edge, _, _ = axe.closest_point_on_mesh(AXE_EDGE)
    if not found or (edge - AXE_EDGE).length > .025:
        raise ValueError("The axe cutting edge does not match the reference mesh")
    marker = bpy.data.objects.new("AttackContact", None)
    bpy.context.collection.objects.link(marker)
    marker.parent = rig
    marker.location = rig.matrix_world.inverted() @ (axe.matrix_world @ edge)
    marker.empty_display_type = "SPHERE"
    marker.empty_display_size = .037
    print(f"Axe impact {tuple(marker.location)}, edge {tuple(edge)}", flush=True)


def settle_defeat(rig, body, phase):
    weight = ease((phase - .38) / .52)
    if not weight:
        return
    bones = rig.pose.bones
    knee = bones[mixamo("RightLeg")].head
    evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    floor = min((point.z for vertex in evaluated.data.vertices if
                 (point := evaluated.matrix_world @ vertex.co).z < knee.z + .07 and
                 math.hypot(point.x - knee.x, point.y - knee.y) < .14), default=knee.z)
    drop = min(.16, max(0, floor - .008)) * weight
    if not drop:
        return

    # Lower the rear knee while preserving the original planted front boot.
    thigh, shin, foot = (bones[mixamo("Left" + part)] for part in ("UpLeg", "Leg", "Foot"))
    anchor = foot.head.copy()
    rotation = foot.matrix.to_quaternion()
    pole = shin.head - thigh.head
    hips = bones[HIPS]
    hips.location -= hips.bone.matrix_local.to_quaternion().inverted() @ Vector((0, 0, drop))
    bpy.context.view_layer.update()
    aim_limb(thigh, shin, anchor, pole)
    set_orientation(foot, rotation)


def bake(rig, body, axe, name, samples, soles):
    animation = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    animation.action = action
    previous = {}
    for index, pose in enumerate(samples):
        frame = index + 1
        bpy.context.scene.frame_set(frame)
        apply_pose(rig, pose)
        if name == "Attack":
            guide_axe(rig, axe, index)
        if name != "Ride":
            ground_pose(rig, body, soles, plant=False)
        if name == "Defeat":
            settle_defeat(rig, body, index / (len(samples) - 1))
            ground_pose(rig, body, soles, plant=False)
        if name == "Attack" and index == ATTACK_CONTACT:
            contact_marker(rig, axe)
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
    print(f"Baked {name}: {len(samples) - 1} intervals", flush=True)


def export(rig, body, axe, args):
    scene = bpy.context.scene
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    scene.frame_set(1)
    result = export_cel_gltf(body, props=(axe,), filepath=str(args.glb), export_format="GLB",
                             export_animation_mode="NLA_TRACKS", export_anim_slide_to_zero=True,
                             export_def_bones=True)
    if "FINISHED" not in result:
        raise RuntimeError(f"glTF export returned {result}")
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != "BattleIdle"
    scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend), compress=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("rig", "obj", "attack", "blend", "glb"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    source_path = ROOT / "sources/3d/al-ras-axe-bala.blend"
    paths = (source_path, *vars(args).values())
    protected = {source_path, ROOT / "sources/3d/archives/al-ras-axe-bala.glb"}
    if len({path.resolve() for path in paths}) != len(paths) or {args.blend.resolve(), args.glb.resolve()} & protected:
        parser.error("The original Bala axeman is a migration input and must remain distinct from the outputs")
    bpy.ops.wm.open_mainfile(filepath=str(source_path), use_scripts=False, load_ui=False)
    legacy = bpy.data.objects["al-ras-axe-bala"]
    source = legacy.parent
    axe = bpy.data.objects["AlRasWeapon"]
    all_legacy_actions = set(bpy.data.actions)
    body, rig = build_axe_mixamo_rig(args.rig, args.obj, legacy, source)
    clips = capture_existing(source, rig)
    bind_axe(source, rig, axe)
    for obj in tuple(bpy.context.scene.objects):
        if obj not in (body, rig, axe):
            bpy.data.objects.remove(obj, do_unlink=True)
    for action in all_legacy_actions:
        bpy.data.actions.remove(action)

    clips["Attack"] = capture_cut(args.attack, rig, clips["BattleIdle"][0])
    soles = tuple(vertex.index for vertex in body.data.vertices if vertex.co.z < .044 and abs(vertex.co.x) > .066)
    if not soles:
        raise ValueError("Unable to measure the boots on the prepared mesh")
    for name, samples in clips.items():
        bake(rig, body, axe, name, samples, soles)
    export(rig, body, axe, args)


if __name__ == "__main__":
    main()
