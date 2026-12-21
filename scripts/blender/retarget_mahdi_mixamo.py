"""Transfer Mahdi to his Mixamo A-pose skin and adapt the Bala combat takes."""

import argparse
import math
import os
from pathlib import Path
import sys
import tempfile
from zipfile import ZipFile

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from al_ras_mixamo_rig import build_axe_mixamo_rig
from hero_battle import aim_limb, fit_wound, set_orientation, weapon_contact
from opening_export import export_cel_gltf
from retarget_al_ras_axe_mixamo import calibrated_rest, settle_defeat
from retarget_cassim_mixamo import HIPS, Pose, apply_pose, ease, ground_pose, legacy_map, mixamo, pose_rotations, rest_rotations


ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "sources/3d"
ARCHIVES = ASSETS / "mixamo"
SWORD_PACK = ARCHIVES / "cassim/Lite Sword and Shield Pack.zip"
AXE_PACK = ARCHIVES / "al-ras-axe/Pro Melee Axe Pack.zip"
SWORD_CONTACT = 14
ATTACK_INTERVALS = 29
FPS = 30
SIDES = ("Left", "Right")


def capture_existing(source, target):
    animation = source.animation_data
    tracks = tuple((track.name, track.strips[0]) for track in animation.nla_tracks)
    animation.use_nla = False
    source_rest, target_rest = rest_rotations(source), rest_rotations(target)
    origin = source.matrix_world @ source.data.bones["Pelvis"].head_local
    mapping = {new: old.replace("Upper arm", "UpperArm") for new, old in legacy_map().items()}
    mapping = {new: old for new, old in mapping.items() if old in source_rest and new in target_rest}
    clips, flank = {}, {}
    for name, strip in tracks:
        animation.action, animation.action_slot = strip.action, strip.action_slot
        frames = []
        wrists = []
        for frame in range(round(strip.action_frame_start), round(strip.action_frame_end) + 1):
            bpy.context.scene.frame_set(frame)
            old = pose_rotations(source)
            rotations = {new: old[legacy] @ source_rest[legacy].inverted() @ target_rest[new]
                         for new, legacy in mapping.items()}
            lower = rotations[mixamo("Spine")] @ target_rest[mixamo("Spine")].inverted()
            upper = rotations[mixamo("Spine2")] @ target_rest[mixamo("Spine2")].inverted()
            rotations[mixamo("Spine1")] = lower.slerp(upper, .5) @ target_rest[mixamo("Spine1")]
            travel = source.matrix_world @ source.pose.bones["Pelvis"].head - origin
            frames.append(Pose(rotations, travel))
            if name in {"Wound", "Poisoned"}:
                wrists.append(source.matrix_world @ source.pose.bones["Hand.R"].head)
        clips[name] = frames
        if wrists:
            flank[name] = wrists
    animation.action = None
    return clips, flank


def transfer_details(source, rig, body):
    source.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dagger = bpy.data.objects["BattleSword"]
    dagger.hide_set(False)
    transform = dagger.matrix_world.copy()
    original_wrist = source.matrix_world @ source.data.bones["Hand.R"].head_local
    wrist = rig.matrix_world @ rig.data.bones[mixamo("RightHand")].head_local
    transform.translation += wrist - original_wrist
    dagger.parent = rig
    dagger.parent_type = "BONE"
    dagger.parent_bone = mixamo("RightHand")
    dagger.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()
    dagger.matrix_world = transform
    for name in ("BattleWound", "AttackContact"):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    wound = fit_wound(rig, body)
    rims, eyes = bpy.data.objects["MahdiGlassRims"], bpy.data.objects["MahdiEyes"]
    for detail in (rims, eyes):
        detail.parent = rig
        detail.vertex_groups["Head"].name = mixamo("Head")
        detail.modifiers[0].object = rig
    return dagger, wound, rims, eyes


def load_take(archive, clip, scratch, target):
    with ZipFile(archive) as pack:
        scratch.write_bytes(pack.read(clip))
    old_objects, old_actions = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=str(scratch), global_scale=100.0)
    imported = set(bpy.data.objects) - old_objects
    donor, = (obj for obj in imported if obj.type == "ARMATURE")
    action = donor.animation_data.action
    start, end = action.frame_range
    scene = bpy.context.scene
    donor_rest = rest_rotations(donor)
    if set(donor_rest) != set(target.data.bones.keys()):
        raise ValueError(f"Invalid Mixamo armature for {clip}")
    calibration = calibrated_rest(target, donor_rest)
    hips = donor.pose.bones[HIPS]
    samples = []
    for frame in range(round(start), round(end) + 1):
        scene.frame_set(frame)
        world_pose = pose_rotations(donor)
        rotations = {name: world_pose[name] @ donor_rest[name].inverted() @ rest
                     for name, rest in calibration.items()}
        travel = donor.matrix_world @ hips.head
        samples.append(Pose(rotations, travel))
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    for action in set(bpy.data.actions) - old_actions:
        bpy.data.actions.remove(action)
    return samples


def resampled(take, phase):
    position = phase * (len(take) - 1)
    index = min(int(position), len(take) - 2)
    return take[index].blend(take[index + 1], position - index)


def mix_motion(take, reference, index, weight, *, attack=False):
    baseline = reference[index]
    phase = index / (len(reference) - 1)
    if attack:
        # Warp the forward edge of the source swing to the 14/29 engine contact.
        impact = SWORD_CONTACT / ATTACK_INTERVALS
        phase = .5 * phase / impact if phase <= impact else .5 + .5 * (phase - impact) / (1 - impact)
    donor = resampled(take, phase)
    rotations = {name: old.slerp(donor.rotations[name], weight)
                 for name, old in baseline.rotations.items()}
    chest_name = mixamo("Spine2")
    chest_follow = rotations[chest_name] @ baseline.rotations[chest_name].inverted()
    for part in ("Arm", "ForeArm", "Hand"):
        # The source expects a shield. Keep Mahdi's free arm in his own guard.
        name = mixamo("Left" + part)
        rotations[name] = (chest_follow @ baseline.rotations[name]).slerp(donor.rotations[name], .12 * weight)
    for side in SIDES:
        hand = mixamo(side + "Hand")
        delta = rotations[hand] @ baseline.rotations[hand].inverted()
        for name in rotations:
            if name.startswith(hand) and name != hand:
                rotations[name] = delta @ baseline.rotations[name]
    # Keep authored foot placement and body travel, particularly the turn-based advance.
    return Pose(rotations, baseline.travel)


def adapt_combat(rig, clips, scratch):
    idle = load_take(SWORD_PACK, "sword and shield idle.fbx", scratch, rig)
    guard = load_take(SWORD_PACK, "sword and shield block idle.fbx", scratch, rig)
    block = load_take(SWORD_PACK, "sword and shield block.fbx", scratch, rig)
    attack = load_take(SWORD_PACK, "sword and shield attack (4).fbx", scratch, rig)
    hit = load_take(AXE_PACK, "standing react large gut.fbx", scratch, rig)
    for name, take, strength in (("BattleIdle", idle, .40), ("Guard", guard, .42), ("Brace", guard, .32),
                                 ("Block", block, .70), ("Attack", attack, .86), ("Hit", hit, .55)):
        baseline = clips[name]
        final = len(baseline) - 1
        if name == "Attack":
            # Start and finish in the mixed idle stance. The isolated cut then supplies the swing.
            guard = clips["BattleIdle"][0]
            for index in range(len(baseline)):
                blend = ease(index / 5) * ease((final - index) / 8)
                baseline[index] = guard.blend(baseline[index], blend)
        frames = []
        for index in range(len(baseline)):
            edge = ease(index / 4) * ease((final - index) / 5) if name in {"Attack", "Hit", "Block"} else 1
            frames.append(mix_motion(take, baseline, index, strength * edge, attack=name == "Attack"))
        if name in {"BattleIdle", "Guard", "Brace"}:
            frames[-1] = frames[0]
        clips[name] = frames


def guide_dagger(rig, dagger, index):
    blend = ease((index - 7) / 7) * ease((23 - index) / 9)
    if not blend:
        return
    arm, elbow, hand = (rig.pose.bones[mixamo("Right" + name)] for name in ("Arm", "ForeArm", "Hand"))
    reach = hand.head.lerp(Vector((-.37, -.395, .975)), .64 * blend)
    aim_limb(arm, elbow, reach, elbow.head - arm.head)
    current = dagger.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    forward = Vector((.45, -.88, .12)).normalized()
    desired = current.normalized().lerp(forward, .86 * blend).normalized()
    set_orientation(hand, current.rotation_difference(desired) @ hand.matrix.to_quaternion())


def keep_hand_on_flank(rig, point, weight):
    arm, elbow, hand = (rig.pose.bones[mixamo("Right" + name)] for name in ("Arm", "ForeArm", "Hand"))
    orientation = hand.matrix.to_quaternion()
    aim_limb(arm, elbow, hand.head.lerp(point, weight), elbow.head - arm.head)
    set_orientation(hand, orientation)


def bake(rig, body, dagger, name, frames, soles, wrist_samples):
    animation = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    animation.action = action
    previous = {}
    for index, sample in enumerate(frames):
        frame = index + 1
        bpy.context.scene.frame_set(frame)
        apply_pose(rig, sample)
        ground_pose(rig, body, soles, plant=False)
        if name == "Defeat":
            settle_defeat(rig, body, index / (len(frames) - 1))
            ground_pose(rig, body, soles, plant=False)
        if wrist_samples:
            keep_hand_on_flank(rig, wrist_samples[index], 1 if name == "Poisoned" else ease((index - 7) / 11))
        if name == "Attack":
            guide_dagger(rig, dagger, index)
            if index == SWORD_CONTACT:
                weapon_contact(rig, name, dagger)
                marker = bpy.data.objects["AttackContact"]
                print(f"Mahdi impact at {index}/{ATTACK_INTERVALS}: {tuple(marker.location)}", flush=True)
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
    print(f"Baked {name}: {len(frames) - 1} intervals", flush=True)


def export(rig, body, props, blend_path, glb_path):
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    scene = bpy.context.scene
    scene.frame_set(1)
    if "FINISHED" not in export_cel_gltf(body, props=props, filepath=str(glb_path), export_format="GLB",
                                         export_animation_mode="NLA_TRACKS", export_anim_slide_to_zero=True,
                                         export_def_bones=True):
        raise RuntimeError("Unable to export Mahdi's Mixamo GLB")
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != "Idle"
    for prop in props[:2]:
        prop.hide_set(True)
    scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rig", type=Path, default=ARCHIVES / "mahdi/Standing Idle To Fight Idle (1).fbx")
    parser.add_argument("--blend", type=Path, required=True)
    parser.add_argument("--glb", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    legacy = ASSETS / "mahdi-opening.blend"
    original = ROOT / "sources/3d/archives/mahdi-opening.glb"
    if len({path.resolve() for path in (legacy, original, args.rig, args.blend, args.glb)}) != 5:
        parser.error("The original Mahdi assets and rig FBX are bake inputs")
    bpy.ops.wm.open_mainfile(filepath=str(legacy), use_scripts=False, load_ui=False)
    source_body = bpy.data.objects["Mahdi"]
    source_rig = source_body.parent
    old_actions = set(bpy.data.actions)
    upload = ASSETS / "mixamo-upload/Mahdi-Mixamo-A-pose.obj"
    body, rig = build_axe_mixamo_rig(args.rig, upload, source_body, source_rig)
    body.name = "Mahdi Mixamo"
    rig.name = "Mahdi Mixamo Rig"
    clips, wrist_samples = capture_existing(source_rig, rig)
    props = transfer_details(source_rig, rig, body)
    for obj in tuple(bpy.context.scene.objects):
        if obj not in (body, rig, *props):
            bpy.data.objects.remove(obj, do_unlink=True)
    for action in old_actions:
        bpy.data.actions.remove(action)

    scratch_parent = Path(os.environ.get("TEMP", tempfile.gettempdir())).resolve()
    if scratch_parent.is_relative_to(ROOT) or scratch_parent == Path(r"C:\Windows\Temp"):
        raise RuntimeError("Set the bake process's TEMP to an accessible user scratch directory")
    scratch = Path(tempfile.mkdtemp(prefix="djinns-mahdi-mixamo-", dir=scratch_parent))
    take = scratch / "take.fbx"
    try:
        adapt_combat(rig, clips, take)
    finally:
        take.unlink(missing_ok=True)
        scratch.rmdir()

    bpy.context.scene.render.fps = FPS
    bpy.context.scene.render.fps_base = 1
    soles = tuple(vertex.index for vertex in body.data.vertices if vertex.co.z < .044 and abs(vertex.co.x) > .066)
    if not soles or len(clips["Attack"]) != ATTACK_INTERVALS + 1:
        raise ValueError("Mahdi's original sole profile and attack timing must be available")
    for name, frames in clips.items():
        bake(rig, body, props[0], name, frames, soles, wrist_samples.get(name))
    export(rig, body, props, args.blend, args.glb)


if __name__ == "__main__":
    main()
