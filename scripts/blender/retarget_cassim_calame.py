"""Transfer an isolated Rokoko sword gesture to Cassim's left-hand calame.

Start with the unmodified Quaternius bake built by retarget_cassim_pilot.py.
The donor is Sword_Generic_ue.fbx from the Rokoko pack of 263 mocap assets.
"""

import argparse
import hashlib
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

PROJECT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True

from cassim_hands import pose_fingers
from hero_battle import aim_limb, align_held_weapon, align_reference_torso, set_orientation, weapon_contact
from retarget_cassim_pilot import ATTACK_CONTACT, ATTACK_FRAMES, add_track, battle_stance, export_pilot, show_track
from rig_cassim_opening import SIDES, aim_at, fit_run_legs, position_leg, set_angles, smooth


CLIP = "RokokoCalame"
SOURCE_SHA256 = "e6764d95f752772e015287069caefc88b2d5e7d8d503dff90ce06063c5046535"
SOURCE_WINDOW = (346, 372, 378)
TORSO = {"pelvis": "pelvis", "spine_01": "spine_01", "spine_03": "spine_03", "neck_01": "neck_01", "Head": "head"}
SOURCE_LIMBS = ("thigh", "upperarm", "lowerarm", "hand", "index_01", "pinky_01")


def load_motion(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("Expected the Unreal Engine Sword_Generic_ue.fbx from the Rokoko pack")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path), use_anim=True)
    scene = bpy.context.scene
    rig, = (obj for obj in scene.objects if obj.type == "ARMATURE")
    action = rig.animation_data.action
    fps = scene.render.fps / scene.render.fps_base
    start, end = action.frame_range
    duration = (end - start) / fps
    if duration < SOURCE_WINDOW[-1] / 30:
        raise ValueError(f"Rokoko take is too short: {duration:.3f} s")

    # Import limbs and torso in world space. Exchange sides and reflect
    # about the donor's forward plane to keep Cassim's calame in his left hand.
    required = {**TORSO, **{f"{name}_{side}": f"{name}_{opposite}" for name in SOURCE_LIMBS
                             for side, opposite in (("l", "r"), ("r", "l"))}}
    print(f"Rokoko: {action.name}, {fps:.3f} fps, {duration:.3f} seconds")
    samples = []
    for frame in range(SOURCE_WINDOW[0], SOURCE_WINDOW[-1] + 1):
        time = start + frame / 30 * fps
        scene.frame_set(math.floor(time), subframe=time % 1)
        matrix = rig.matrix_world
        coordinates = {alias: matrix @ rig.pose.bones[name].head for alias, name in required.items()}
        horizontal = coordinates["pelvis"].copy()
        horizontal.z = 0
        for joint, point in coordinates.items():
            relative = point - horizontal
            coordinates[joint] = Vector((-relative.x, relative.y, relative.z))
        samples.append(coordinates)
    return tuple(samples)


def sample_swing(samples, phase):
    contact = ATTACK_CONTACT / ATTACK_FRAMES
    impact = SOURCE_WINDOW[1] - SOURCE_WINDOW[0]
    last = SOURCE_WINDOW[-1] - SOURCE_WINDOW[0]
    frame = (phase / contact * impact if phase <= contact
             else impact + (phase - contact) / (1 - contact) * (last - impact))
    index = min(int(frame), last - 1)
    return {name: point.lerp(samples[index + 1][name], frame - index) for name, point in samples[index].items()}


def calame_pose(rig, samples, stance, phase):
    bones = rig.pose.bones
    matrices, planted = stance
    for bone in bones:
        bone.matrix_basis = matrices[bone.name]
    bpy.context.view_layer.update()
    if phase == 0 or phase == 1:
        return

    joints = sample_swing(samples, phase)
    contact = ATTACK_CONTACT / ATTACK_FRAMES
    weight = smooth(0, .24, phase) * (1 - smooth(.77, 1, phase))
    drive = smooth(.37, contact, phase) * (1 - smooth(.74, 1, phase))
    pelvis = bones["Pelvis"]
    donor_bob = max(-.07, min(.07, joints["pelvis"].z - samples[0]["pelvis"].z))
    pelvis.location += pelvis.bone.matrix_local.to_quaternion().inverted() @ Vector((
        .022 * drive, -.094 * drive, donor_bob * .62 * weight - .034 * drive,
    ))
    bpy.context.view_layer.update()
    align_reference_torso(bones, joints, .62 * weight)

    upper = bones["Upper arm.L"]
    forearm = bones["Forearm.L"]
    hand = bones["Hand.L"]
    source_elbow = joints["lowerarm_l"]
    source_wrist = joints["hand_l"]
    hand_direction = (joints["index_01_l"] + joints["pinky_01_l"]) * .5 - source_wrist
    for bone, vector in ((upper, source_elbow - joints["upperarm_l"]),
                         (forearm, source_wrist - source_elbow), (hand, hand_direction)):
        direction = (bone.tail - bone.head).normalized().lerp(vector.normalized(), .77 * weight)
        aim_at(bone, bone.head + direction)

    # Keep the double-ended calame across the palm and its rear end away
    # from the arm. Guide the weapon forward only near the impact.
    hit = smooth(.44, contact, phase) * (1 - smooth(contact, .82, phase))
    wrist = hand.head.copy()
    wrist.x = max(.22, wrist.x)
    wrist.y = min(-.09, wrist.y)
    wrist = wrist.lerp(Vector((.28, -.526, 1.078)), .83 * hit)
    source_shaft = (joints["index_01_l"] - joints["pinky_01_l"]).normalized()
    direction = Vector((max(.20, source_shaft.x), -.47, max(.23, source_shaft.z)))
    direction = direction.lerp(Vector((.21, -.91, .36)), hit)
    align_held_weapon(bones, "Upper arm", "L", wrist, direction, weight, clear_forearm=True)
    # Guide the rear point of the calame around the bent lead knee on return.
    clearance = smooth(.72, .82, phase) * (1 - smooth(.89, 1, phase))
    if clearance:
        orientation = hand.matrix.to_quaternion()
        target = hand.head + Vector((.115, -.095, .036)) * clearance
        aim_limb(upper, forearm, target, forearm.head - upper.head)
        set_orientation(hand, orientation)
    align_held_weapon(bones, "Upper arm", "R", (-.35, -.15, .95), (-.68, -.55, .28), .66 * weight)
    for side, _ in SIDES:
        pose_fingers(rig, side, 1)

    feet = {side: (planted[side].copy(), 0) for side, _ in SIDES}
    lead = feet["L"][0]
    transfer = smooth(.18, .48, phase)
    recovery = smooth(.77, .97, phase)
    lead.y -= .242 * transfer * (1 - recovery)
    lead.z += .060 * math.sin(math.pi * transfer) + .064 * math.sin(math.pi * recovery)
    fit_run_legs(bones, feet)
    for side, sign in SIDES:
        position_leg(bones, side, sign, *feet[side])
        set_angles(bones[f"Coat.{side}"], pitch=(-12 if side == "L" else 7) * drive, roll=-sign * 2 * weight)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--input", type=Path, required=True, help="Cassim's editable Quaternius bake")
    parser.add_argument("--blend", type=Path, required=True)
    parser.add_argument("--glb", type=Path, required=True)
    opts = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if len({path.resolve() for path in (opts.source, opts.input, opts.blend, opts.glb)}) != 4:
        parser.error("The inputs and outputs must be separate files")
    originals = {PROJECT / "sources/3d/cassim-opening.blend", PROJECT / "sources/3d/archives/cassim-opening.glb"}
    if {opts.blend.resolve(), opts.glb.resolve()} & originals:
        parser.error("The original Cassim files must be preserved")
    samples = load_motion(opts.source)
    bpy.ops.wm.open_mainfile(filepath=str(opts.input), use_scripts=False)
    rig = bpy.data.objects["Cassim rig"]
    if rig.animation_data.nla_tracks.get(CLIP):
        parser.error("Use the Quaternius bake before the calame motion was added")
    stance = battle_stance(rig)
    add_track(rig, CLIP, ATTACK_FRAMES, lambda _bones, phase: calame_pose(rig, samples, stance, phase), loop=False)
    calame = bpy.data.objects["BattleCalame"]
    calame.hide_set(False)
    show_track(rig, CLIP, 1 + ATTACK_CONTACT)
    weapon_contact(rig, CLIP, calame)
    props = export_pilot(rig, opts.glb, extra_contacts=(f"{CLIP}Contact",))
    for prop in props:
        prop.hide_set(True)
    show_track(rig, "PilotWalk", 1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(opts.blend), compress=True)


if __name__ == "__main__":
    main()
