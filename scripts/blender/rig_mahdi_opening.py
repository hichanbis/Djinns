"""Rig Mahdi from his original model and export the Bala road clips."""

from math import radians
from pathlib import Path
import sys

import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from opening_export import export_cel_gltf
from hero_battle import add_hero_battle_motion
from mahdi_glasses import make_wire_rims, remove_opaque_lenses, restore_eye_surfaces
from mahdi_hands import add_finger_bones, fit_held_prop, hand_weights, pose_fingers


PROJECT = Path(__file__).resolve().parents[2]
INPUT = PROJECT / "sources/3d/meshy-originals/mahdi.glb"
SOURCE = PROJECT / "sources/3d/mahdi-opening.blend"
EXPORT = PROJECT / "sources/3d/archives/mahdi-opening.glb"


def load_mesh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(INPUT))
    mesh, = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    world = mesh.matrix_world.copy()
    floor = min((world @ vertex.co).z for vertex in mesh.data.vertices)
    mesh.parent = None
    mesh.data.transform(Matrix.Translation(Vector((0, 0, -floor))) @ world)
    mesh.matrix_world = Matrix.Identity(4)
    mesh.name = "Mahdi"
    for obj in list(bpy.context.scene.objects):
        if obj != mesh:
            bpy.data.objects.remove(obj, do_unlink=True)
    return mesh


def build_rig():
    skeleton = bpy.data.armatures.new("Mahdi Skeleton")
    rig = bpy.data.objects.new("Mahdi Rig", skeleton)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    rig.show_in_front = True
    bpy.ops.object.mode_set(mode="EDIT")

    def bone(name, head, tail, parent=None):
        entry = skeleton.edit_bones.new(name)
        entry.head = head
        entry.tail = tail
        if parent:
            entry.parent = skeleton.edit_bones[parent]
            entry.use_connect = (entry.head - entry.parent.tail).length < 0.0001

    bone("Root", (0, 0, 0), (0, 0, 0.14))
    skeleton.edit_bones["Root"].use_deform = False
    bone("Pelvis", (0, 0.027, 0.75), (0, 0.018, 0.87), "Root")
    bone("Spine", (0, 0.018, 0.87), (0, 0.02, 1.04), "Pelvis")
    bone("Chest", (0, 0.02, 1.04), (0, 0.022, 1.205), "Spine")
    bone("Neck", (0, 0.022, 1.205), (0, -0.004, 1.313), "Chest")
    bone("Head", (0, -0.004, 1.313), (0, -0.008, 1.54), "Neck")

    for side, sign in (("L", 1), ("R", -1)):
        shoulder = (sign * 0.162, 0.044, 1.203)
        elbow = (sign * 0.284, 0.018, 1.005)
        wrist = (sign * 0.369, -0.053, 0.853)
        hip = (sign * 0.079, 0.026, 0.754)
        knee = (sign * 0.13, 0.011, 0.436)
        ankle = (sign * 0.142, 0.031, 0.112)
        bone(f"UpperArm.{side}", shoulder, elbow, "Chest")
        bone(f"Forearm.{side}", elbow, wrist, f"UpperArm.{side}")
        bone(f"Hand.{side}", wrist, (sign * 0.441, -0.074, 0.743), f"Forearm.{side}")
        add_finger_bones(side, sign, bone)
        bone(f"Thigh.{side}", hip, knee, "Pelvis")
        bone(f"Shin.{side}", knee, ankle, f"Thigh.{side}")
        bone(f"Foot.{side}", ankle, (sign * 0.157, -0.125, 0.024), f"Shin.{side}")

    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def smoothstep(start, end, value):
    fraction = min(1.0, max(0.0, (value - start) / (end - start)))
    return fraction * fraction * (3 - 2 * fraction)


def region_weights(point):
    """Feather anatomical seams in the imported mesh's grounded A-pose."""
    x, _, z = point
    side = "L" if x >= 0 else "R"
    x = abs(x)

    # The arm has a clear silhouette break below the sleeve. The waist has
    # a belt and satchel, so its lateral clothing stays bound to the torso.
    arm_inner = 0.127 + 0.165 * (1 - smoothstep(0.8, 1.2, z))
    upper_arm_limit = 1 - smoothstep(1.245, 1.29, z)
    arm = smoothstep(arm_inner, arm_inner + 0.075, x) * upper_arm_limit
    elbow = smoothstep(0.236, 0.321, x)

    legs = 1 - smoothstep(0.575, 0.708, z)
    knee = smoothstep(0.374, 0.49, z)
    ankle = smoothstep(0.072, 0.163, z)
    spine = smoothstep(0.842, 0.982, z)
    chest = smoothstep(0.982, 1.10, z)
    neck = smoothstep(1.185, 1.271, z) * (1 - smoothstep(0.053, 0.12, x))
    head = smoothstep(1.276, 1.334, z)
    torso = 1 - arm

    if z < 0.575:
        torso, arm = 1, 0

    return {
        f"UpperArm.{side}": arm * (1 - elbow),
        **{name: arm * elbow * weight for name, weight in hand_weights(point, side).items()},
        f"Thigh.{side}": torso * legs * knee,
        f"Shin.{side}": torso * legs * (1 - knee) * ankle,
        f"Foot.{side}": torso * legs * (1 - knee) * (1 - ankle),
        "Pelvis": torso * (1 - legs) * (1 - spine),
        "Spine": torso * spine * (1 - chest),
        "Chest": torso * chest * (1 - neck) * (1 - head),
        "Neck": torso * chest * neck * (1 - head),
        "Head": torso * chest * head,
    }


def skin(mesh, rig):
    groups = {bone.name: mesh.vertex_groups.new(name=bone.name)
              for bone in rig.data.bones if bone.use_deform}
    for vertex in mesh.data.vertices:
        weights = region_weights(vertex.co)
        strongest = sorted(weights.items(), key=lambda entry: entry[1], reverse=True)[:4]
        total = sum(weight for _, weight in strongest)
        for name, weight in strongest:
            if weight > 0:
                groups[name].add([vertex.index], weight / total, "REPLACE")
    mesh.parent = rig
    modifier = mesh.modifiers.new("Skeleton Deform", "ARMATURE")
    modifier.object = rig


NEUTRAL = {
    "Spine": (0, 0, 0),
    "Chest": (0, 0, 0),
    "Neck": (0, 0, 0),
    "Head": (0, 0, 0),
    "UpperArm.L": (-3, 15, 0),
    "UpperArm.R": (-3, -15, 0),
    "Forearm.L": (-7, 2, 0),
    "Forearm.R": (-7, -2, 0),
    "Hand.L": (0, 0, 0),
    "Hand.R": (0, 0, 0),
}


def animate(rig, name, poses):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data_create().action = action
    for frame, changes in poses:
        angles_by_bone = NEUTRAL | changes
        for bone in rig.pose.bones:
            if not bone.bone.use_deform:
                continue
            angles = angles_by_bone.get(bone.name, (0, 0, 0))
            basis = bone.bone.matrix_local.to_quaternion()
            world_rotation = Euler(tuple(radians(angle) for angle in angles), "XYZ").to_quaternion()
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = basis.inverted() @ world_rotation @ basis
            bone.location = (0, 0, 0)
        pose_fingers(rig, "L", .15)
        pose_fingers(rig, "R", .14)
        for bone in rig.pose.bones:
            if bone.bone.use_deform:
                bone.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=bone.name)
        rig.pose.bones["Pelvis"].keyframe_insert(data_path="location", frame=frame, group="Pelvis")
    return action


def add_motion(rig):
    idle = animate(rig, "Idle", [
        (1, {}),
        (25, {"Chest": (-0.8, -0.6, 0.4), "Head": (0.7, 0.1, -0.4),
              "UpperArm.L": (-3.8, 14.4, 0), "UpperArm.R": (-3.8, -14.4, 0)}),
        (49, {"Chest": (0.5, 0.5, 0.8), "Head": (-0.35, -0.6, -0.4)}),
        (73, {"Chest": (-0.7, 0.55, -0.2), "Head": (0.7, -0.4, 0.7),
              "Forearm.L": (-7.8, 2.4, 0), "Forearm.R": (-8, -2.4, 0)}),
        (97, {}),
    ])
    talk = animate(rig, "Talk", [
        (1, {}),
        (8, {"Chest": (0.5, 0.7, -1.7), "Head": (1.7, -1, 2.5),
             "UpperArm.R": (-6, -13, 2), "Forearm.R": (-11, -2, 1)}),
        (20, {"Spine": (-0.9, 0.4, 0), "Chest": (-0.6, 1.4, -3.2),
              "Head": (-3.2, -2.5, 3.9), "UpperArm.R": (-14, -10, 4),
              "Forearm.R": (-29, 1.5, 4), "Hand.R": (-5, -2.4, 5)}),
        (32, {"Chest": (0.2, 0.45, -1.3), "Head": (1.5, -0.8, 1.1),
              "UpperArm.R": (-7.3, -12, 1.8), "Forearm.R": (-13, -2, 1)}),
        (46, {}),
    ])
    rig.animation_data.action = None
    for action in (idle, talk):
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, 1, action)
        track.mute = action == talk


def main():
    mesh = load_mesh()
    remove_opaque_lenses(mesh)
    rig = build_rig()
    skin(mesh, rig)
    glasses = make_wire_rims(rig)
    eyes = restore_eye_surfaces(rig, mesh)
    add_motion(rig)
    battle_props = add_hero_battle_motion(rig, "Mahdi", fit_held_prop=fit_held_prop, pose_fingers=pose_fingers)

    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 1
    scene.frame_end = 97
    scene.frame_set(1)
    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    for prop in battle_props:
        prop.hide_set(True)
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE))

    # The editable file opens in exploration. The GLB also includes the battle tracks and weapon.
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    for prop in battle_props:
        prop.hide_set(False)
    EXPORT.parent.mkdir(parents=True, exist_ok=True)
    export_cel_gltf(
        mesh,
        props=(*battle_props, glasses, eyes),
        filepath=str(EXPORT),
        export_format="GLB",
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
    )


if __name__ == "__main__":
    main()
