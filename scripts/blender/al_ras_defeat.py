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
    bones = [bone(n) for n in torso + limbs] + fingers

    def pose(p, breath):
        weight = smoothstep(.19, .89, p)
        if not weight:
            return
        original = {b.name: b.rotation_quaternion.copy() for b in bones}
        # Fold the trunk in stages, rolling the free shoulder toward the ground.
        for n, pitch, roll in zip(torso, [84, 95, 99, 85, 82], [16, 29, 47, 30, 18]):
            q = Quaternion((0,0,1), -.33) @ Quaternion((0,1,0), math.radians(roll)) @ Quaternion((1,0,0), math.radians(pitch - breath + ((22 if leader else 5) if n.startswith('Spine') else -18)))
            set_pose_bone_orientation(bone(n), q @ rest(n))
        for side in ('Left','Right'):
            b = bone(side+'Shoulder')
            b.rotation_quaternion.identity()
        bpy.context.view_layer.update()
        for b in fingers:
            b.rotation_quaternion.identity()
        goal = Vector((-.022, -.465, .054 if leader else .066))
        solve_two_bone_ik(bone('LeftArm'), bone('LeftForeArm'), goal, Vector((.55, .8, .1)))
        set_pose_bone_orientation(hand, palm)
        # Keep the armed fist on the outside of the belt, blade pointing away from the boot.
        hip = Vector((-.36, .005, .59 if leader else .56))
        solve_two_bone_ik(bone('RightArm'), bone('RightForeArm'), hip, Vector((-.8, 1, .15)))
        set_pose_bone_orientation(bone('RightHand'), axes((-.88,-.43,-.68 if leader else -.25), (.55,-.62,-.52)))
        thumb = bone('LeftHandThumb1')
        thumb_axis = (bone('LeftHandThumb3').head - thumb.head).normalized()
        raised = thumb_axis.copy()
        raised.z += .30
        set_pose_bone_orientation(thumb, thumb_axis.rotation_difference(raised) @ thumb.matrix.to_quaternion())
        for b in bones:
            b.rotation_quaternion = original[b.name].slerp(b.rotation_quaternion, weight)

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
            sample = {}
            for b in bones:
                q = b.rotation_quaternion.copy()
                if samples and q.dot(samples[-1][b.name]) < 0:
                    q.negate()
                sample[b.name] = q
            samples.append(sample)
        for b in bones:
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
