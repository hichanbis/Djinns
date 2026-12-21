"""Bake the CC0 Quaternius UAL1 pilot onto a copy of the saved Cassim rig.

Source: https://quaternius.itch.io/universal-animation-library (v3 Standard).
Use the GLB with Root Motion from the Unreal-Godot folder of the archive.
The optional sword source is Quaternius UAL2 Standard v2.2 (CC0):
https://quaternius.itch.io/universal-animation-library-2

blender --background --factory-startup --python-exit-code 1 \
    --python scripts/blender/retarget_cassim_pilot.py -- UAL1_Standard_RM.glb
"""

import argparse
import hashlib
import math
import sys
from dataclasses import dataclass
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from cassim_hands import pose_fingers, pose_relaxed_fingers
from hero_battle import align_held_weapon, align_reference_arms, align_reference_torso, weapon_contact
from opening_export import export_cel_gltf
from rig_cassim_opening import (
    FPS, SIDES, X_AXIS, Z_AXIS, align_torso, aim_at, fit_run_legs, key_clip, position_leg,
    set_angles, set_pelvis, smooth, swing_position,
)


PROJECT = Path(__file__).resolve().parents[2]
SOURCE_SHA256 = "be684571ed655a1b892c2c07e6e2aeca053b606c442d34004adaf1d944090d01"
SWORD_SOURCE_SHA256 = "814eee878f82934992d3ea746c539df25e981487109c591f5efbb8dd03286f99"
SOURCE_JOINTS = ("root", "pelvis", "spine_01", "spine_03", "neck_01", "Head") + tuple(
    f"{joint}_{side.lower()}" for side, _ in SIDES
    for joint in ("thigh", "calf", "foot", "ball", "upperarm", "lowerarm", "hand",
                  "middle_01", "index_01", "pinky_01")
)
ATTACK = "PilotSwordAttack"
ATTACK_FRAMES = 31
ATTACK_CONTACT = 19


@dataclass(frozen=True)
class Gait:
    name: str
    source: str
    frames: int
    speed: float
    stance: float
    source_stance: float
    source_offset: float
    landing: float
    width: float
    hip_height: float
    contact_pitch: float
    release_pitch: float
    swing_height: float
    running: bool = False


GAITS = (
    Gait("PilotWalk", "Walk_Loop", 36, .85, 22 / 36, .52, 0, -.286, .113, -.037, -10, 34, .095),
    Gait("PilotRun", "Sprint_Loop", 20, 4.1, 7 / 20, .20, .05, -.436, .083, -.084, -8, 52, .083, True),
)


@dataclass(frozen=True)
class SwordTiming:
    # Pairs of output and donor frame offsets, including the contact.
    frames: tuple[tuple[int, int], ...]
    torso: float
    blade_guide: float
    step: float
    guide_clearance: bool = False

    def donor_phase(self, phase):
        frame = phase * ATTACK_FRAMES
        for (start, source_start), (end, source_end) in zip(self.frames, self.frames[1:]):
            if frame <= end:
                t = (frame - start) / (end - start)
                return (source_start + (source_end - source_start) * t) / self.frames[-1][1]
        return 1


SWORD_TIMING = SwordTiming(((0, 0), (ATTACK_CONTACT, 12), (ATTACK_FRAMES, 46)), .90, .84, .182)
SWORD_WITH_RECOVERY_TIMING = SwordTiming(
    ((0, 0), (10, 1), (14, 2), (ATTACK_CONTACT, 7), (24, 16), (28, 27), (ATTACK_FRAMES, 42)),
    .62, .68, .196, guide_clearance=True,
)


class Motion:
    def __init__(self, source_samples):
        self.samples = []
        for sample in source_samples:
            # Blender forward is -Y for both models. Strip the displacement at
            # the donor's floor root, keeping the pose movement above that root.
            ground = sample["root"].copy()
            ground.z = 0
            self.samples.append({name: point - ground for name, point in sample.items()})
        self.pelvis_center = sum((pose["pelvis"] for pose in self.samples[:-1]), Vector()) / (len(self.samples) - 1)

    def sample(self, phase, *, loop=False):
        phase = phase % 1 if loop else min(1, max(0, phase))
        sample = phase * (len(self.samples) - 1)
        left = min(math.floor(sample), len(self.samples) - 2)
        return {name: point.lerp(self.samples[left + 1][name], sample - left)
                for name, point in self.samples[left].items()}


@dataclass(frozen=True)
class Sole:
    vertices: tuple
    heel: Vector
    toe: Vector

    @classmethod
    def measure(cls, mesh, bone):
        group = mesh.vertex_groups[bone.name].index
        points = [vertex.co - bone.head_local for vertex in mesh.data.vertices
                  if any(weight.group == group and weight.weight >= .98 for weight in vertex.groups)]
        low = min(point.z for point in points)
        direction = bone.tail_local - bone.head_local
        yaw = Quaternion(Z_AXIS, -math.atan2(direction.x, -direction.y))
        sole = tuple(yaw @ point for point in points if point.z <= low + .035)
        return cls(sole, max(sole, key=lambda point: point.y), min(sole, key=lambda point: point.y))

    def ankle(self, width, position, lift, pitch):
        roll = Quaternion(X_AXIS, math.radians(pitch))
        anchor = self.toe if pitch >= 0 else self.heel
        # Roll around the measured part of the boot that bears the load.
        y = position + anchor.y - (roll @ anchor).y
        z = lift + .001 - min((roll @ point).z for point in self.vertices)
        return Vector((width, y, z))


def load_motion(path, fingerprint, names):
    if hashlib.sha256(path.read_bytes()).hexdigest() != fingerprint:
        raise ValueError(f"Unexpected Quaternius Standard root-motion asset: {path}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(path))
    donor, = (obj for obj in scene.objects if obj.type == "ARMATURE")
    animation = donor.animation_data
    animation.use_nla = False
    motions = {}
    for name in names:
        strip, = animation.nla_tracks[name].strips
        animation.action = strip.action
        animation.action_slot = strip.action_slot
        start, end = map(round, strip.action.frame_range)
        samples = []
        for frame in range(start, end + 1):
            scene.frame_set(frame)
            samples.append({joint: donor.matrix_world @ donor.pose.bones[joint].head for joint in SOURCE_JOINTS})
        travel = samples[-1]["root"] - samples[0]["root"]
        print(f"{name}: {end - start} source intervals; horizontal root displacement {travel.xy.length:.3f} m")
        motions[name] = samples
    return motions


def load_sword_recovery(path):
    names = ("Sword_Regular_A", "Sword_Regular_A_Rec")
    clips = load_motion(path, SWORD_SOURCE_SHA256, names)
    strike = clips[names[0]][:14]
    recovery = clips[names[1]]
    discontinuity = max((point - recovery[0][joint]).length for joint, point in strike[-1].items())
    if discontinuity > .001:
        raise ValueError(f"The source strike and recovery do not meet: {discontinuity:.4f} m")
    return Motion(strike + recovery[1:])


def gait_foot(gait, motion, sole, side, sign, phase):
    side_offset = .5 if side == "R" else 0
    local = (phase + side_offset) % 1
    distance_per_cycle = gait.speed * gait.frames / FPS
    rear = gait.landing + distance_per_cycle * gait.stance
    width = sign * gait.width
    if local <= gait.stance:
        stance = local / gait.stance
        position = gait.landing + distance_per_cycle * local
        pitch = gait.contact_pitch * (1 - smooth(0, .23, stance)) + gait.release_pitch * smooth(.57, 1, stance)
        lift = 0
    else:
        swing = (local - gait.stance) / (1 - gait.stance)
        origin = gait.source_offset - side_offset
        source_phase = gait.source_stance + (1 - gait.source_stance) * swing + origin
        sample = motion.sample(source_phase, loop=True)
        suffix = side.lower()
        joint = f"foot_{suffix}"
        toe = sample[f"ball_{suffix}"] - sample[joint]
        takeoff = motion.sample(gait.source_stance + origin, loop=True)[joint]
        landing = motion.sample(1 + origin, loop=True)[joint]
        difference = sample[joint] - takeoff.lerp(landing, swing)
        # Retain the timing and shape of the donor's recovery, with the stance
        # distance tied to the actual in-game speed and Cassim's boot geometry.
        envelope = math.sin(math.pi * swing)
        position = swing_position(swing, gait.landing, rear, .45 * distance_per_cycle * (1 - gait.stance))
        position += .34 * difference.y * envelope
        width += max(-.026, min(.026, difference.x * .45)) * envelope
        donor_pitch = -30.7 - math.degrees(math.atan2(toe.z, -toe.y))
        pitch = gait.release_pitch + (max(-22, min(72, donor_pitch)) - gait.release_pitch) * smooth(0, .25, swing)
        pitch += (gait.contact_pitch - pitch) * smooth(.69, 1, swing)
        lift = gait.swing_height * envelope ** 1.5 + max(0, difference.z) * (.44 if gait.running else .28) * envelope
    return sole.ankle(width, position, lift, pitch), pitch


def gait_pose(bones, gait, motion, soles, phase):
    joints = motion.sample(phase + gait.source_offset, loop=True)
    hips = joints["thigh_l"] - joints["thigh_r"]
    shoulders = joints["upperarm_l"] - joints["upperarm_r"]
    transfer = joints["pelvis"] - motion.pelvis_center
    bob = max(-.039, min(.043, transfer.z * .63))
    set_pelvis(bones, (transfer.x * .62, transfer.y * .32, gait.hip_height + bob))
    bpy.context.view_layer.update()
    align_torso(bones["Pelvis"], hips, joints["spine_01"] - joints["pelvis"], .57)
    align_torso(bones["Spine"], hips.lerp(shoulders, .55), joints["spine_03"] - joints["spine_01"], .66)
    align_torso(bones["Chest"], shoulders, joints["neck_01"] - joints["spine_03"], .71)
    align_torso(bones["Head"], shoulders, joints["Head"] - joints["neck_01"], .24)

    feet = {side: gait_foot(gait, motion, soles[side], side, sign, phase) for side, sign in SIDES}
    fit_run_legs(bones, feet)
    for side, sign in SIDES:
        suffix = side.lower()
        elbow = joints[f"lowerarm_{suffix}"]
        wrist = joints[f"hand_{suffix}"]
        upper = elbow - joints[f"upperarm_{suffix}"]
        forearm = wrist - elbow
        fingers = joints[f"middle_01_{suffix}"] - wrist
        set_angles(bones[f"Clavicle.{side}"], pitch=12 * upper.y, yaw=sign * transfer.x * 36)
        bpy.context.view_layer.update()
        # A controlled lateral lane allows the shoulder to lead without letting
        # the donor's different arm proportions pull Cassim through his coat.
        upper.x = sign * max(.041, abs(upper.x) * .68)
        forearm.x *= .75
        for name, direction in (("Upper arm", upper), ("Forearm", forearm), ("Hand", fingers)):
            bone = bones[f"{name}.{side}"]
            aim_at(bone, bone.head + direction)
        pose_relaxed_fingers(bones, side, .39 if gait.running else .16)
        ankle, pitch = feet[side]
        position_leg(bones, side, sign, ankle, pitch, running=True)
        shin = bones[f"Shin.{side}"].head - bones[f"Thigh.{side}"].head
        knee_lead = math.degrees(math.atan2(-shin.y, -shin.z))
        echo = math.sin(math.tau * (phase + (.5 if side == "R" else 0) - .16))
        set_angles(bones[f"Coat.{side}"], pitch=7 - .75 * max(0, knee_lead) + 3 * echo,
                   roll=-sign * 2, yaw=sign * 1.9 * echo)


def battle_stance(rig):
    animation = rig.animation_data
    for track in animation.nla_tracks:
        track.mute = track.name != "BattleIdle"
    bpy.context.scene.frame_set(1)
    bones = rig.pose.bones
    matrix = {bone.name: bone.matrix_basis.copy() for bone in bones}
    feet = {side: bones[f"Foot.{side}"].head.copy() for side, _ in SIDES}
    for track in animation.nla_tracks:
        track.mute = True
    bpy.context.view_layer.update()
    return matrix, feet


def guide_sword_clearance(bones, phase):
    # Keep Cassim's curved blade in front of his silhouette during the cut
    # and recovery. The transferred hand path passes close to his body.
    weight = smooth(.39, .48, phase) * (1 - smooth(.79, .90, phase))
    if weight == 0:
        return
    hand = bones["Hand.R"]
    sword = bpy.data.objects["BattleSword"]
    blade = hand.matrix.to_quaternion() @ sword.rotation_quaternion @ Vector((0, 0, -1))
    blade.y = min(blade.y, -.48)
    wrist = hand.head.copy()
    front_of_body = min(bones["Chest"].head.y, bones["Head"].head.y) - .255
    wrist.y = min(wrist.y, front_of_body)
    align_held_weapon(bones, "Upper arm", "R", wrist, blade, weight)


def sword_pose(rig, motion, timing, rest, phase):
    bones = rig.pose.bones
    matrices, planted = rest
    for bone in bones:
        bone.matrix_basis = matrices[bone.name]
    bpy.context.view_layer.update()
    if phase == 0 or phase == 1:
        return

    contact = ATTACK_CONTACT / ATTACK_FRAMES
    joints = motion.sample(timing.donor_phase(phase))
    origin = motion.samples[0]
    entry = smooth(0, .26, phase)
    recovery = smooth(.72, 1, phase)
    weight = entry * (1 - recovery)
    hips = joints["pelvis"] - origin["pelvis"]
    drive = smooth(.35, contact, phase) * (1 - smooth(.71, 1, phase))
    pelvis = bones["Pelvis"]
    pelvis.location += pelvis.bone.matrix_local.to_quaternion().inverted() @ Vector((
        max(-.065, min(.065, hips.x * .48)) * weight, -.104 * drive,
        max(-.046, min(.042, hips.z * .52)) * weight - .023 * drive,
    ))
    bpy.context.view_layer.update()
    align_reference_torso(bones, joints, timing.torso * weight)
    align_reference_arms(bones, "Upper arm", joints, .88 * weight)
    # Treat the mounted blade and depth of cut as Cassim's constraints. The
    # donor controls the anticipation and follow-through around the contact.
    accent = smooth(.40, contact, phase) * (1 - smooth(contact, .82, phase))
    align_held_weapon(bones, "Upper arm", "R", (-.20, -.435, 1.08), (.28, -.93, .12), timing.blade_guide * accent)
    align_held_weapon(bones, "Upper arm", "L", (.33, -.025, 1.01), (.56, -.45, .68),
                      .76 * weight, clear_forearm=True)
    if timing.guide_clearance:
        guide_sword_clearance(bones, phase)
    pose_fingers(rig, "R", 1)
    pose_fingers(rig, "L", 1)

    feet = {}
    for side, sign in SIDES:
        ankle = planted[side].copy()
        if side == "R":
            # The rear foot anchors the turn. The lead foot transfers the load,
            # then swings clear of the ground before returning to guard.
            lunge = smooth(.18, .46, phase) * (1 - smooth(.76, .95, phase))
            ankle.y -= timing.step * lunge
            ankle.z += .050 * math.sin(math.pi * smooth(.18, .46, phase))
            ankle.z += .064 * math.sin(math.pi * smooth(.76, .95, phase))
        feet[side] = (ankle, 0)
    fit_run_legs(bones, feet)
    for side, sign in SIDES:
        position_leg(bones, side, sign, *feet[side])
        set_angles(bones[f"Coat.{side}"], pitch=(-12 if side == "R" else 7) * drive, roll=-sign * 3 * weight)


def add_track(rig, name, frames, pose, *, loop):
    action, slot = key_clip(rig, name, frames, pose, loop=loop)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action).action_slot = slot
    track.mute = True


def show_track(rig, name, frame):
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != name
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()


def export_pilot(rig, path, *, extra_contacts=()):
    names = ("Cassim", "BattleSword", "BattleCalame", "AttackContact", "AbilityContact", f"{ATTACK}Contact",
             *extra_contacts)
    objects = [bpy.data.objects[name] for name in names]
    for obj in bpy.context.scene.objects:
        obj.select_set(False)
    for obj in (rig, *objects):
        obj.hide_set(False)
        obj.select_set(True)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.context.scene.frame_set(1)
    result = export_cel_gltf(
        objects[0], props=objects[1:3], filepath=str(path), export_format="GLB", use_selection=True,
        export_animation_mode="NLA_TRACKS", export_anim_slide_to_zero=True, export_def_bones=True,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"glTF export returned {result}")
    return objects[1:3]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Quaternius UAL1_Standard_RM.glb, CC0")
    parser.add_argument("--sword-source", type=Path, help="Quaternius UAL2_Standard_RM.glb, CC0")
    parser.add_argument("--blend", type=Path, help="Override the editable output path")
    parser.add_argument("--glb", type=Path, help="Override the runtime output path")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    destination = "cassim-retargeted" if args.sword_source else "cassim-retarget-pilot"
    blend_path = args.blend or PROJECT / "sources/3d" / f"{destination}.blend"
    glb_path = args.glb or PROJECT / "sources/3d/archives" / f"{destination}.glb"
    original = PROJECT / "sources/3d/cassim-opening.blend"
    original_glb = PROJECT / "sources/3d/archives/cassim-opening.glb"
    reserved = {original.resolve(), original_glb.resolve(), args.source.resolve()}
    if args.sword_source:
        reserved.add(args.sword_source.resolve())
    if blend_path.resolve() in reserved or glb_path.resolve() in reserved or glb_path.resolve() == blend_path.resolve():
        parser.error("The pilot requires separate output files")

    names = tuple(gait.source for gait in GAITS)
    if not args.sword_source:
        names += ("Sword_Attack",)
    motions = {name: Motion(samples) for name, samples in load_motion(args.source, SOURCE_SHA256, names).items()}
    sword_motion, sword_timing = ((load_sword_recovery(args.sword_source), SWORD_WITH_RECOVERY_TIMING)
                                  if args.sword_source else (motions["Sword_Attack"], SWORD_TIMING))
    bpy.ops.wm.open_mainfile(filepath=str(original), use_scripts=False)
    rig = bpy.data.objects["Cassim rig"]
    body = bpy.data.objects["Cassim"]
    soles = {side: Sole.measure(body, rig.data.bones[f"Foot.{side}"]) for side, _ in SIDES}
    rest = battle_stance(rig)
    for gait in GAITS:
        add_track(rig, gait.name, gait.frames,
                  lambda bones, phase: gait_pose(bones, gait, motions[gait.source], soles, phase), loop=True)
    add_track(rig, ATTACK, ATTACK_FRAMES, lambda _bones, phase: sword_pose(rig, sword_motion, sword_timing, rest, phase),
              loop=False)
    sword = bpy.data.objects["BattleSword"]
    sword.hide_set(False)
    show_track(rig, ATTACK, 1 + ATTACK_CONTACT)
    weapon_contact(rig, ATTACK, sword)
    props = export_pilot(rig, glb_path)
    for prop in props:
        prop.hide_set(True)
    show_track(rig, "PilotWalk", 1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)


if __name__ == "__main__":
    main()
