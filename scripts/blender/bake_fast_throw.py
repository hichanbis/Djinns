"""Bake the left-handed FastThrow on the two existing Bala rigs (Blender 5.3)."""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Quaternion, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from djinns_rig_pipeline import (
    HIPS, ROOT, ROKOKO_ROOT, SOURCES_3D, apply_pose, bake_poses_to_nla,
    capture_current_pose, load_mocap_take, make_relaxed_hand_pose, make_weapon_grip_pose,
    mixamo, sample_sequence, set_pose_bone_orientation, smoothstep, solve_two_bone_ik,
    verify_reimported_glb,
)
from opening_export import export_cel_gltf


# Source at 24 fps. Keep the knee lift and the separation between hip and
# shoulder rotation. Give the arm whip five ticks, skip the held finish.
TIMING = [(0, 451), (8, 460), (17, 477), (25, 491), (32, 498),
          (35, 502), (39, 516), (46, 529), (55, 536)]


def pitch_time(frame):
    for (a, start), (b, end) in zip(TIMING, TIMING[1:]):
        if frame <= b:
            return start + (frame - a) * (end - start) / (b - a)


def guide_sword(pose, guard, frame):
    # The donor clasps a glove against his face. Keep the right hand low
    # and outside the right knee, extending as a counterweight during stride.
    reach = smoothstep(13, 24, frame) * (1 - smoothstep(24, 32, frame))
    tuck = smoothstep(25, 33, frame) * (1 - smoothstep(45, 54, frame))
    upper = Vector((-.72, -.42 - .65 * reach + 1.12 * tuck, -.91 + .69 * reach))
    lower = Vector((-.67, -.77 - .55 * reach + .55 * tuck, -.27 + .34 * reach))
    for part, direction in [('RightArm', upper), ('RightForeArm', lower)]:
        key = mixamo(part)
        rest = guard.rotations[key]
        swing = (rest @ Vector((0, 1, 0))).rotation_difference(direction)
        pose.rotations[key] = swing @ rest
    # Roll the blade away from the face on the pull-back.
    roll = Quaternion(lower.normalized(), -1.38 * tuck)
    pose.rotations[mixamo('RightForeArm')] = roll @ pose.rotations[mixamo('RightForeArm')]
    pose.rotations[mixamo('RightHand')] = roll @ swing @ guard.rotations[mixamo('RightHand')]


# Directions in rig space (+Y away from the target). The capture keeps the
# ball inside a glove through knee lift. Break the hands early instead:
# elbow draws back first, then the wrist sweeps up as the front foot plants.
WINDUP = [
    (3,  (.83, .20, -.58), (.41, .80, -.32)),
    (8,  (.67, .69, -.46), (.85, .56, .28)),
    (13, (.46, .83, -.29), (.85, .54, .58)),
    (18, (.46, .90, -.12), (.76, .50, .79)),
    (22, (.44, .91, .03),  (.52, .43, .95)),
    (26, (.43, .88, .18),  (.12, .48, .96)),
    (28, (.80, .54, .32),  (-.26, .78, .76)),
    (30, (.80, -.38, .43), (-.34, .87, .46)),
    (32, (.60, -.73, .32), (-.06, -.46, .88)),
]


def draw_back(pose, frame):
    weight = smoothstep(3, 10, frame) * (1 - smoothstep(28, 32, frame))
    if not weight:
        return
    before, after = next((a, b) for a, b in zip(WINDUP, WINDUP[1:]) if a[0] <= frame <= b[0])
    t = (frame - before[0]) / (after[0] - before[0])
    for i, part in enumerate(('LeftArm', 'LeftForeArm'), 1):
        joint = mixamo(part)
        direction = pose.rotations[joint] @ Vector((0, 1, 0))
        target = Vector(before[i]).lerp(Vector(after[i]), t)
        swing = Quaternion().slerp(direction.rotation_difference(target), weight)
        pose.rotations[joint] = swing @ pose.rotations[joint]
        if part == 'LeftForeArm':
            hand = mixamo('LeftHand')
            pose.rotations[hand] = swing @ pose.rotations[hand]


def lock_foot(rig, side, goal, rotation, toe, pole=None):
    bones = rig.pose.bones
    thigh, shin, ankle, ball = [bones[mixamo(side + part)] for part in ('UpLeg', 'Leg', 'Foot', 'ToeBase')]
    if pole is None:
        pole = shin.head - thigh.head
    solve_two_bone_ik(thigh, shin, goal, pole)
    set_pose_bone_orientation(ankle, rotation)
    set_pose_bone_orientation(ball, toe)


def build(rig):
    scene = bpy.context.scene
    tracks = rig.animation_data.nla_tracks
    for track in tracks:
        track.mute = track.name != 'BattleIdle'
    scene.frame_set(1)
    guard = capture_current_pose(rig)
    feet = {s: rig.pose.bones[mixamo(s + 'Foot')].head.copy() for s in ('Left', 'Right')}
    poles = {s: (rig.pose.bones[mixamo(s + 'Leg')].head -
                 rig.pose.bones[mixamo(s + 'UpLeg')].head).normalized() for s in feet}
    for track in tracks:
        track.mute = True
    scene.render.fps = 24
    take = load_mocap_take(ROKOKO_ROOT / 'Sports/Baseball_Pitcher_mixamo.fbx', rig,
                           subwindow=(451, 536), intervals=85, mirror_x=True)
    scene.render.fps = 30
    head = mixamo('Head')
    height = rig.data.bones[HIPS].head_local.z
    print('hips_z', min(height + s.travel.z for s in take),
          'head_span', max(math.degrees(take[0].rotations[head].rotation_difference(
              s.rotations[head]).angle) for s in take))
    poses = []
    anchors = {}
    lifted = sample_sequence(take, (pitch_time(12) - 451) / 85)
    for frame in range(56):
        pose = sample_sequence(take, (pitch_time(frame) - 451) / 85)
        # Stabilize the gaze down the throwing lane. Clear the neck with
        # the vial and soften the captured wrist layback for a rigid bottle.
        for joint, weight in [('Head', .72), ('Neck', .36)]:
            key = mixamo(joint)
            pose.rotations[key] = pose.rotations[key].slerp(rig.data.bones[key].matrix_local.to_quaternion(), weight)
        guide_sword(pose, guard, frame)
        hand = mixamo('LeftHand')
        forearm = mixamo('LeftForeArm')
        draw_back(pose, frame)
        follow = smoothstep(32, 39, frame) * (1 - smoothstep(39, 49, frame))
        sweep = Quaternion((0, 0, 1), -.62 * follow) @ Quaternion((1, 0, 0), .84 * follow)
        pose.rotations[mixamo('LeftArm')] = sweep @ pose.rotations[mixamo('LeftArm')]
        for key in (forearm, hand):
            pose.rotations[key] = sweep @ pose.rotations[key]
        axis = rig.data.bones[mixamo('LeftHandMiddle1')].head_local - rig.data.bones[hand].head_local
        along = pose.rotations[hand] @ rig.data.bones[hand].matrix_local.to_quaternion().inverted() @ axis
        bend = along.rotation_difference(pose.rotations[forearm] @ Vector((0, 1, 0)))
        if bend.angle > .53:
            bend.angle -= .53
            pose.rotations[hand] = bend @ pose.rotations[hand]
        grip = 1 - smoothstep(30, 33, frame)
        pose = make_relaxed_hand_pose(rig, pose, curl_rad=.13 + .61 * grip)
        pose = make_weapon_grip_pose(rig, pose)
        pose.travel.z += .046
        # Carry the throwing shoulder over the braced knee after release.
        pose.travel.y -= .09 * follow
        for part in ('Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder'):
            key = mixamo(part)
            pose.rotations[key] = Quaternion((1, 0, 0), .32 * follow) @ pose.rotations[key]
        weight = smoothstep(0, 10, frame) * (1 - smoothstep(41, 55, frame))
        # Blend fingers relative to the wrist. Absolute quaternions can
        # otherwise take opposite arcs when rotating out of the calame grip.
        motion = pose
        pose = guard.blend(motion, weight)
        if frame < 13:
            # Keep the bottle upright as the forearm swings from guard.
            # The absolute wrist and elbow rotations cross opposite hemispheres.
            load = smoothstep(0, 12, frame)
            for joint in (mixamo('LeftArm'), forearm):
                pose.rotations[joint] = guard.rotations[joint].slerp(motion.rotations[joint], load)
            base = guard.rotations[forearm].inverted() @ guard.rotations[hand]
            grip_pose = motion.rotations[forearm].inverted() @ motion.rotations[hand]
            pose.rotations[hand] = pose.rotations[forearm] @ base.slerp(grip_pose, load)
        for side in ('Left', 'Right'):
            wrist = mixamo(side + 'Hand')
            for key in pose.rotations:
                if key.startswith(wrist) and key != wrist:
                    start = guard.rotations[wrist].inverted() @ guard.rotations[key]
                    end = motion.rotations[wrist].inverted() @ motion.rotations[key]
                    pose.rotations[key] = pose.rotations[wrist] @ start.slerp(end, weight)
        apply_pose(rig, pose)
        for side, plant, lift, land in [('Left', 9, 25, 44), ('Right', 26, 44, 55)]:
            name = mixamo(side + 'Foot')
            toe = mixamo(side + 'ToeBase')
            ankle = rig.pose.bones[name].head.copy()
            # Preserve the yaw of the pivot, flatten each sole using
            # the character's own guard (boots and sandals differ).
            yaw = Quaternion((0, 0, 1), 1.48 if side == 'Left' else 1.09)
            if frame == plant:
                ankle.z = feet[side].z
                anchors[side] = (ankle, yaw @ guard.rotations[name], yaw @ guard.rotations[toe])
            if plant <= frame <= lift:
                lock_foot(rig, side, *anchors[side])
            elif frame > lift:
                origin, rotation, ball = anchors[side]
                t = smoothstep(lift, land, frame)
                goal = origin.lerp(feet[side], t)
                goal.z += (.22 if side == 'Left' else .17) * 4 * t * (1 - t)
                pole = Vector((.45, -1, 0)) if side == 'Left' else Vector((-.31, -1, 0))
                pole = pole.lerp(poles[side], smoothstep(48, 55, frame))
                lock_foot(rig, side, goal, rotation.slerp(guard.rotations[name], t),
                          ball.slerp(guard.rotations[toe], t), pole)
            elif side == 'Right' and frame <= 12:
                t = smoothstep(4, 12, frame)
                goal = feet[side].lerp(ankle, t)
                goal.z += .045 * 4 * t * (1 - t)
                goal.x -= .16 * 4 * t * (1 - t)
                rotation = guard.rotations[name].slerp(lifted.rotations[name], t)
                ball = rotation @ (guard.rotations[name].inverted() @ guard.rotations[toe]).slerp(
                    lifted.rotations[name].inverted() @ lifted.rotations[toe], t)
                pole = poles[side].lerp(Vector((1, -.2, .65)), smoothstep(2, 11, frame))
                lock_foot(rig, side, goal, rotation, ball, pole)
            elif side == 'Left' or frame > plant - 5:
                if side == 'Left':
                    ankle.z += .09 * math.sin(math.pi * frame / plant)
                t = smoothstep(plant - 5, plant, frame)
                lock_foot(rig, side, ankle, pose.rotations[name].slerp(yaw @ guard.rotations[name], t),
                          pose.rotations[toe].slerp(yaw @ guard.rotations[toe], t))
        poses.append(capture_current_pose(rig))
    # Ease the elbow roll where the two grips separate. Carry the whole
    # hand with the forearm, preserving the wrist angle and finger curl.
    elbow = mixamo('LeftForeArm')
    rotations = [pose.rotations[elbow] for pose in poses]
    for i in range(4, 12):
        middle = rotations[i - 1].slerp(rotations[i + 1], .5)
        delta = rotations[i].slerp(middle, .61) @ rotations[i].inverted()
        for key in poses[i].rotations:
            if key == elbow or key.startswith(hand):
                poses[i].rotations[key] = delta @ poses[i].rotations[key]
    # Ease the change from the open sword guard to the lifted pitching
    # knee in flight only, keeping both contact intervals intact.
    for part in ('RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'):
        key = mixamo(part)
        rotations = [pose.rotations[key] for pose in poses]
        for i in range(5, 12):
            middle = rotations[i - 1].slerp(rotations[i + 1], .5)
            poses[i].rotations[key] = rotations[i].slerp(middle, .61)
    return poses


def main(hero):
    bpy.ops.wm.open_mainfile(filepath=str(SOURCES_3D / f'{hero}-mixamo.blend'))
    rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    body = max((o for o in rig.children if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
    samples = build(rig)
    bake_poses_to_nla(rig, 'FastThrow', samples, is_cassim=hero == 'cassim')
    for obj in [rig, *rig.children]:
        obj.hide_set(False)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.context.scene.frame_set(1)
    path = ROOT / 'public/models' / f'{hero}-mixamo.glb'
    export_cel_gltf(body, filepath=str(path))
    print(verify_reimported_glb(path, expected_bones=71 if hero == 'cassim' else 67,
                                required_clips=('FastThrow', 'Item', 'BattleIdle'),
                                required_objects=('BattleSword',), max_size_mb=15))


for character in ('mahdi', 'cassim'):
    main(character)

