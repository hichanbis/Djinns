"""Bake Mahdi's point-first attack on the existing Bala rig (Blender 5.3).

Preserve the planted feet, weight transfer and guard at both ends of Attack.
The contact marker is fixed in rig space for the battle approach planner.
"""
from pathlib import Path
import math
import sys
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from djinns_rig_pipeline import ROOT, SOURCES_3D, export_character_rig_and_blend, smoothstep


def bake():
    path = SOURCES_3D / 'mahdi-mixamo.blend'
    source = sys.argv[sys.argv.index("--source") + 1] if "--source" in sys.argv else path
    bpy.ops.wm.open_mainfile(filepath=str(source))
    rig = bpy.data.objects['Mahdi Mixamo Rig']
    blade = bpy.data.objects['BattleSword']
    marker = bpy.data.objects['AttackContact']
    body = bpy.data.objects['Mahdi Mixamo']
    arm, elbow, hand = bones = [rig.pose.bones['mixamorig:Right' + part]
                                 for part in ('Arm', 'ForeArm', 'Hand')]
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != 'Attack'
    action = bpy.data.actions['Attack']
    curves = action.layers[0].strips[0].channelbags[0].fcurves
    tip = min(blade.data.vertices, key=lambda v: v.co.z).co.copy()
    scene = bpy.context.scene
    scene.frame_set(15)
    grip = hand.matrix.inverted() @ blade.matrix_world
    # Roll the cutting edge into the existing grip, then aim the point.
    axis = Vector((0.115, -1, 0.095)).normalized()
    original = hand.matrix.to_quaternion()
    hand_pose = (original @ (grip @ tip)).rotation_difference(axis) @ original
    samples = []
    for frame in range(30):
        scene.frame_set(frame + 1)
        weight = smoothstep(0, 7, frame) * (1 - smoothstep(20, 29, frame))
        # Chamber at the ribs, extend, hold for a beat, withdraw on the same line.
        extension = smoothstep(8, 14, frame) * (1 - smoothstep(15, 21, frame))
        shoulder = arm.head.copy()
        upper = (elbow.head - shoulder).length
        lower = (hand.head - elbow.head).length
        wrist = Vector((-0.245, -0.024, 1.035)).lerp(Vector((-0.145, -0.59, 1.103)), extension)
        reach = wrist - shoulder
        length = max(abs(upper - lower) + 0.02, min(upper + lower - 0.006, reach.length))
        reach.normalize()
        wrist = shoulder + length * reach
        pole = Vector((-0.86, 0.25, -1))
        pole = (pole - reach * pole.dot(reach)).normalized()
        along = (upper**2 - lower**2 + length**2) / (2 * length)
        joint = shoulder + along * reach + math.sqrt(max(0, upper**2 - along**2)) * pole
        # Transport the authored upper-arm roll into the thrust plane.
        swing = (elbow.head - shoulder).rotation_difference(joint - shoulder)
        forearm = (swing @ (hand.head - elbow.head)).rotation_difference(wrist - joint)
        targets = [swing @ arm.matrix.to_quaternion(),
                   forearm @ swing @ elbow.matrix.to_quaternion(), hand_pose]
        parent = arm.parent.matrix.to_quaternion()
        result = []
        for bone, target in zip(bones, targets):
            rest = bone.parent.bone.matrix_local.inverted() @ bone.bone.matrix_local
            local = (parent @ rest.to_quaternion()).inverted() @ target
            rotation = bone.rotation_quaternion.slerp(local, weight)
            if samples and rotation.dot(samples[-1][len(result)]) < 0:
                rotation.negate()
            result.append(rotation)
            parent = target
        samples.append(result)
        if frame == 14:
            marker.location = wrist + hand_pose @ (grip @ tip)
    for index, bone in enumerate(bones):
        channels = [fc for fc in curves if fc.data_path == bone.path_from_id('rotation_quaternion')]
        assert len(channels) == 4
        for fc in channels:
            assert len(fc.keyframe_points) == 30
            for point, sample in zip(fc.keyframe_points, samples):
                point.co.y = sample[index][fc.array_index]
                point.interpolation = 'LINEAR'
            fc.update()
    scene.frame_set(15)
    bpy.context.view_layer.update()
    error = (blade.matrix_world @ tip - marker.location).length
    if error > 0.002:
        raise RuntimeError(f'Attack point error: {error}')
    props = tuple(o for o in bpy.data.objects if o != body and o.type in ('MESH', 'EMPTY'))
    export_character_rig_and_blend(rig, body, props, blend_path=path,
        glb_path=ROOT / 'public/models/mahdi-mixamo.glb',
        hide_props_in_blend=tuple(o for o in props if o.hide_get()))


if __name__ == '__main__':
    bake()
