"""Layer a braced collapse onto the two existing Al Ras kneeling takes (Blender 5.3)."""
from pathlib import Path
import math
import sys
import bpy
from mathutils import Matrix, Quaternion, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from djinns_rig_pipeline import (ROOT, SOURCES_3D, export_character_rig_and_blend,
    verify_reimported_glb, solve_two_bone_ik, set_pose_bone_orientation, smoothstep)


def axes(x, y):
    x = Vector(x).normalized()
    z = x.cross(Vector(y)).normalized()
    return Matrix((x, z.cross(x), z)).transposed().to_quaternion()


def bake(role):
    leader = role == 'leader'
    stem = f'al-ras-{role}-mixamo'
    path = SOURCES_3D / (stem + '.blend')
    source = Path(sys.argv[sys.argv.index('--source')+1]) / path.name if '--source' in sys.argv else path
    bpy.ops.wm.open_mainfile(filepath=str(source))
    scene = bpy.context.scene
    rig = next(o for o in scene.objects if o.type == 'ARMATURE')
    body = max((o for o in scene.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
    def bone(name):
        return rig.pose.bones['mixamorig:' + name]
    def rest(name):
        return bone(name).bone.matrix_local.to_quaternion()
    def origin(name):
        return bone('LeftHand' + name).bone.head_local
    hand = bone('LeftHand')
    spread = origin('Pinky1') - origin('Index1')
    forward = origin('Middle3') - hand.bone.head_local
    palm = axes((1, .14, -.04), (0, -1, -.135)) @ axes(spread, forward).inverted() @ rest('LeftHand')
    fingers = [b for b in hand.children_recursive if b.name.startswith('mixamorig:LeftHand')]
    torso = ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head']
    limbs = [side + part for side in ['Left','Right'] for part in ['Shoulder','Arm','ForeArm','Hand']]
    legs = [side + part for side in ('Left', 'Right') for part in ('UpLeg', 'Leg', 'Foot')]
    bones = [bone(n) for n in torso + limbs + legs] + fingers
    hips = bone('Hips')
    # Preserve the authored boot pitch, while folding the rear shin under the pelvis.
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != 'Defeat'
    scene.frame_set(73 if leader else 37)
    feet = {side: bone(side+'Foot').matrix.to_quaternion() for side in ('Left','Right')}

    ankle = Vector((.172, -.279 if leader else -.232, .127 if leader else .121))

    def plant_foot(target, orientation):
        solve_two_bone_ik(bone('LeftUpLeg'), bone('LeftLeg'), target, Vector((.19, -.5, 1)))
        set_pose_bone_orientation(bone('LeftFoot'), orientation)

    def settle_legs():
        # Settle back over the right heel; the weight is carried by knee and boot.
        pitch = math.radians(35 if leader else 24)
        lean = Quaternion((0, 1, 0), .13 if leader else .025) @ Quaternion((1, 0, 0), pitch)
        set_pose_bone_orientation(hips, lean @ rest('Hips'))
        offset = Vector((-.04, .23, .455 if leader else .43)) - hips.head
        hips.location += hips.bone.matrix_local.to_quaternion().inverted() @ offset
        bpy.context.view_layer.update()
        thigh, shin = bone('RightUpLeg'), bone('RightLeg')
        def point(b, direction):
            align = (b.tail - b.head).rotation_difference(direction)
            set_pose_bone_orientation(b, align @ b.matrix.to_quaternion())
        def direction(length, dx, dz, sign):
            return Vector((dx, sign * math.sqrt(length**2 - dx**2 - dz**2), dz))
        point(thigh, direction(thigh.length, -.018, (.062 if leader else .08) - thigh.head.z, -1))
        point(shin, direction(shin.length, -.012, .201 - shin.head.z, 1))
        set_pose_bone_orientation(bone('RightFoot'), feet['Right'])
        plant_foot(ankle, feet['Left'])
        return shin.head.copy()

    def pose(p, breath):
        weight = smoothstep(.19, .89, p)
        if not weight:
            return
        original = {b.name: b.rotation_quaternion.copy() for b in bones}
        initial = hips.location.copy()
        rotation = hips.rotation_quaternion.copy()
        knee = settle_legs()
        shin_rotation = bone('RightLeg').matrix.to_quaternion()
        # Fold the trunk in stages, rolling the free shoulder toward the ground.
        for n, pitch, roll in zip(torso, [59, 70, 77, 80, 85], [14, 23, 36, 24, 16]):
            q = (Quaternion((0, 0, 1), -.46)
                 @ Quaternion((0, 1, 0), math.radians(roll))
                 @ Quaternion((1, 0, 0), math.radians(pitch - breath)))
            set_pose_bone_orientation(bone(n), q @ rest(n))
        for side in ('Left','Right'):
            b = bone(side+'Shoulder')
            b.rotation_quaternion.identity()
        bpy.context.view_layer.update()
        clavicle = bone('LeftShoulder')
        set_pose_bone_orientation(clavicle, Quaternion((0, 1, 0), .57 if leader else .32) @ clavicle.matrix.to_quaternion())
        for b in fingers:
            b.rotation_quaternion.identity()
        goal = Vector((-.075, -.28, .054 if leader else .066))
        solve_two_bone_ik(bone('LeftArm'), bone('LeftForeArm'), goal, Vector((.55, .8, .1)))
        set_pose_bone_orientation(hand, palm)
        # Keep the armed fist on the outside of the belt, blade pointing away from the boot.
        hip = Vector((-.34, .133, .49 if leader else .46))
        solve_two_bone_ik(bone('RightArm'), bone('RightForeArm'), hip, Vector((-.8, 1, .15)))
        set_pose_bone_orientation(bone('RightHand'), axes((-.88,-.43,-.42 if leader else -.08), (.55,-.62,-.52)))
        thumb = bone('LeftHandThumb1')
        thumb_axis = (bone('LeftHandThumb3').head - thumb.head).normalized()
        raised = thumb_axis.copy()
        raised.z += .30
        set_pose_bone_orientation(thumb, thumb_axis.rotation_difference(raised) @ thumb.matrix.to_quaternion())
        hips.location = initial.lerp(hips.location, weight)
        hips.rotation_quaternion = rotation.slerp(hips.rotation_quaternion, weight)
        for b in bones:
            b.rotation_quaternion = original[b.name].slerp(b.rotation_quaternion, weight)

        # The boot carries the weight first. Keep the knee over its landing spot
        # while the pelvis eases back onto the trailing heel.
        bpy.context.view_layer.update()
        front = bone('LeftFoot')
        load = smoothstep(.2, .53, p)
        step = front.head.lerp(ankle, load)
        step.z += (.022 if leader else .042) * math.sin(math.pi * load)
        plant_foot(step, front.matrix.to_quaternion().slerp(feet['Left'], load))
        thigh = bone('RightUpLeg')
        shin = bone('RightLeg')
        landing = smoothstep(.31, .62, p)
        align = (shin.head - thigh.head).rotation_difference(knee - thigh.head)
        target = align @ thigh.matrix.to_quaternion()
        shin_goal = shin.matrix.to_quaternion().slerp(shin_rotation, landing)
        rear = bone('RightFoot')
        foot_goal = rear.matrix.to_quaternion().slerp(feet['Right'], landing)
        set_pose_bone_orientation(thigh, thigh.matrix.to_quaternion().slerp(target, landing))
        set_pose_bone_orientation(shin, shin_goal)
        set_pose_bone_orientation(rear, foot_goal)

    for clip in ['Defeat','DefeatLoop']:
        for t in rig.animation_data.nla_tracks:
            t.mute = t.name != clip
        action = bpy.data.actions[clip]
        # Preserve the incoming mocap curves in the editable file for repeatable adjustments.
        backup = bpy.data.actions.get(clip + '_BeforeBrace')
        if not backup:
            backup = action.copy()
            backup.name = clip + '_BeforeBrace'
            backup.use_fake_user = True
        else:
            strip = rig.animation_data.nla_tracks[clip].strips[0]
            strip.action = backup.copy()
            bpy.data.actions.remove(action)
            action = strip.action
            action.name = clip
            strip.action_slot = action.slots[0]
        curves = action.layers[0].strips[0].channelbags[0].fcurves
        samples = []
        for i in range(37):
            scene.frame_set(1 + i * (2 if leader else 1))
            p = i / 36
            loop = clip == 'DefeatLoop'
            pose(1 if loop else p, .75 * (1 - math.cos(math.tau * p)) if loop else 0)
            sample = {'travel': hips.location.copy(), hips.name: hips.rotation_quaternion.copy()}
            for b in bones:
                q = b.rotation_quaternion.copy()
                if samples and q.dot(samples[-1][b.name]) < 0:
                    q.negate()
                sample[b.name] = q
            samples.append(sample)
        for fc in curves:
            if fc.data_path == hips.path_from_id('location'):
                for key, sample in zip(fc.keyframe_points, samples):
                    key.co.y = sample['travel'][fc.array_index]
                fc.update()
        for b in [hips, *bones]:
            channels = [fc for fc in curves if fc.data_path == b.path_from_id('rotation_quaternion')]
            if not channels and b.name.endswith('4'):
                continue
            assert len(channels) == 4, b.name
            for fc in channels:
                assert len(fc.keyframe_points) == len(samples)
                for key, sample in zip(fc.keyframe_points, samples):
                    key.co.y = sample[b.name][fc.array_index]
                    key.interpolation = 'LINEAR'
                fc.update()
    props = tuple(o for o in scene.objects if o != body and o.type in ('MESH','EMPTY'))
    glb = ROOT / 'public/models' / (stem + '.glb')
    export_character_rig_and_blend(rig, body, props, blend_path=path, glb_path=glb,
        default_track='GuardSheathed' if leader else 'BattleIdle',
        hide_props_in_blend=tuple(o for o in props if o.hide_get()))
    verify_reimported_glb(glb, expected_bones=67, required_clips=('Defeat','DefeatLoop','BattleIdle','Attack'),
        required_objects=('AlRasWeapon',))


for role in ('axe','leader'):
    bake(role)
