"""Re-bake pinch-free facial shape keys, recess the dental arch on all 4 rigs,
and calm Cassim's Idle animation (removing frantic head scanning + relaxed hand-near-hip pose).

Run with Blender 5.3:
    $env:TEMP = "$env:LOCALAPPDATA\\Temp"
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background `
        --factory-startup --disable-autoexec --python-exit-code 1 `
        --python scripts/blender/update_facial_shapekeys.py
"""
from __future__ import annotations

import sys
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from djinns_rig_pipeline import (
    LIP_PROFILES,
    MIXAMO_DIR,
    PoseSample,
    ROOT,
    SOURCES_3D,
    add_facial_shape_keys,
    apply_finger_grip,
    bake_poses_to_nla,
    export_character_rig_and_blend,
    find_sole_vertices,
    load_mocap_take,
    make_relaxed_hand_pose,
    rest_rotations,
    stabilize_pelvis_and_feet,
)

CHARACTERS = (
    ("cassim", "cassim-mixamo.blend", "cassim-mixamo.glb"),
    ("mahdi", "mahdi-mixamo.blend", "mahdi-mixamo.glb"),
    ("leader", "al-ras-leader-mixamo.blend", "al-ras-leader-mixamo.glb"),
    ("axe", "al-ras-axe-mixamo.blend", "al-ras-axe-mixamo.glb"),
)


def attach_dental_arch(rig: bpy.types.Object, char_id: str) -> bpy.types.Object:
    """The sculpted lips occlude a fixed, curved dental arch parented to the head."""
    for obj in list(bpy.data.objects):
        if obj.name.startswith(("MouthOverlay", "DentalArch")):
            bpy.data.objects.remove(obj, do_unlink=True)

    mesh = bpy.data.meshes.new("DentalArchMesh")
    centre, rise, depth, width = LIP_PROFILES[char_id]
    verts, faces, mat_indices = [], [], []
    for material, half_width, top, bottom in ((0, width * 0.84, 0.003, -0.010),
                                               (1, width * 0.65, 0.002, -0.0018)):
        for step in range(17):
            x = half_width * (step / 8 - 1)
            u = abs(x) / width
            y = 0.015 * u * u + (0.0045 if material == 0 else 0.0012)
            # Cassim has a shallow oral fold. Keep the teeth between its
            # inner wall and the lip edge, curving back toward the corners.
            if char_id == "cassim":
                y = 0.017 * u * u + (-0.0007 if material == 0 else -0.0022)
            if char_id == "axe":
                y = 0.013 * u * u + (0.003 if material == 0 else 0.0015)
            offset = rise * u + 0.001 * u * u
            n = len(verts)
            recess = 0.008 if material == 0 else 0.0006
            if char_id == "cassim" and material == 0:
                recess = 0.005
            verts.extend([(x, y, top + offset), (x, y + recess, bottom + offset)])
            if step:
                faces.append((n - 2, n - 1, n + 1, n))
                mat_indices.append(material)

    mesh.from_pydata(verts, [], faces)
    mesh.update()

    # Materials: dark warm maroon mouth interior + soft ivory teeth
    mat_interior = bpy.data.materials.new("MouthInteriorMat")
    mat_interior.use_nodes = True
    bsdf_i = mat_interior.node_tree.nodes.get("Principled BSDF")
    if bsdf_i:
        bsdf_i.inputs["Base Color"].default_value = (0.11, 0.025, 0.028, 1.0)
        bsdf_i.inputs["Roughness"].default_value = 0.95
    mat_teeth = bpy.data.materials.new("MouthTeethMat")
    mat_teeth.use_nodes = True
    bsdf_t = mat_teeth.node_tree.nodes.get("Principled BSDF")
    if bsdf_t:
        bsdf_t.inputs["Base Color"].default_value = (0.86, 0.80, 0.72, 1.0)
        bsdf_t.inputs["Roughness"].default_value = 0.75

    mesh.materials.append(mat_interior)
    mesh.materials.append(mat_teeth)
    for poly, mi in zip(mesh.polygons, mat_indices):
        poly.material_index = mi

    obj = bpy.data.objects.new("DentalArch", mesh)
    bpy.context.scene.collection.objects.link(obj)

    head_bone = rig.data.bones.get("mixamorig:Head") or rig.data.bones.get("mixamorigHead")
    if head_bone is None:
        raise RuntimeError(f"Missing Head bone on {char_id}")

    world_pos = Vector((0, -depth, centre))
    obj.parent = rig
    obj.parent_type = "BONE"
    obj.parent_bone = head_bone.name
    # Bone parent space originates at bone tail in Blender; compute exact matrix_parent_inverse
    bone_tail_world = rig.matrix_world @ Matrix.Translation(head_bone.tail_local) @ head_bone.matrix_local.to_3x3().to_4x4()
    obj.matrix_parent_inverse = bone_tail_world.inverted()
    obj.location = world_pos
    return obj


def replace_cassim_idle_with_mixamo(rig: bpy.types.Object, body: bpy.types.Object) -> None:
    """Replace Cassim's frantic scanning Idle with the real, calm upright Mixamo 'unarmed idle.fbx'."""
    axe_pack = list(MIXAMO_DIR.rglob("Pro Melee Axe Pack.zip"))[0]
    soles = find_sole_vertices(body, rig)
    rest_pose = PoseSample(rest_rotations(rig), Vector())
    relaxed_fingers = make_relaxed_hand_pose(rig, rest_pose, curl_rad=0.22)
    idle_raw = load_mocap_take(
        (axe_pack, "unarmed idle.fbx"), rig, fps=30, intervals=90, unyaw=True, close_seam=True, seam_blend_frames=8,
    )
    idle_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(idle_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )
    # Remove existing Idle NLA track cleanly and bake the real Mixamo clip in its place.
    if rig.animation_data:
        for track in list(rig.animation_data.nla_tracks):
            if track.name == "Idle":
                rig.animation_data.nla_tracks.remove(track)
    old_action = bpy.data.actions.get("Idle")
    if old_action:
        bpy.data.actions.remove(old_action)
    bake_poses_to_nla(rig, "Idle", idle_frames)
    print("  Replaced Cassim's Idle with real upright Mixamo 'unarmed idle.fbx'")


def main() -> None:
    models_dir = ROOT / "public" / "models"
    for char_id, blend_name, glb_name in CHARACTERS:
        if "--axe-only" in sys.argv and char_id != "axe":
            continue
        if "--heroes-only" in sys.argv and char_id not in ("cassim", "mahdi"):
            continue
        blend_path = SOURCES_3D / blend_name
        glb_path = models_dir / glb_name
        print(f"=== Updating facial rig for {char_id} ({blend_name}) ===")
        bpy.ops.wm.open_mainfile(filepath=str(blend_path))

        armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
        if len(armatures) != 1:
            raise RuntimeError(f"Expected 1 armature in {blend_name}, found {len(armatures)}")
        rig = armatures[0]

        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        body = max(
            (m for m in meshes if any(mod.type == "ARMATURE" for mod in m.modifiers)),
            key=lambda m: len(m.data.vertices),
        )

        add_facial_shape_keys(body, char_id)
        if char_id == "mahdi":
            # The separate iris surface otherwise stays visible through the lids.
            eyes = bpy.data.objects["MahdiEyes"]
            eyes.shape_key_clear()
            eyes.shape_key_add(name="Basis", from_mix=False)
            blink = eyes.shape_key_add(name="blink", from_mix=False)
            for point in blink.data:
                x, y, z = point.co
                centre = 1.4234 - (abs(x) - 0.0348) * 0.045
                point.co.z = centre - 0.002 + 0.04 * (z - centre)
                point.co.y += 0.003
        mouth_obj = attach_dental_arch(rig, char_id)
        if char_id == "cassim" and "--faces-only" not in sys.argv:
            replace_cassim_idle_with_mixamo(rig, body)

        props = tuple(o for o in bpy.data.objects if o not in (rig, body) and o.type in ("MESH", "EMPTY"))
        hidden_props = tuple(o for o in props if o is not mouth_obj and o.hide_get())

        export_character_rig_and_blend(
            rig,
            body,
            props,
            blend_path=blend_path,
            glb_path=glb_path,
            hide_props_in_blend=hidden_props,
        )
        print(f"  Exported {glb_path.name} ({glb_path.stat().st_size / (1024 * 1024):.2f} MB)")


if __name__ == "__main__":
    main()
