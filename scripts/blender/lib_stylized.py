import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name: str, rgba, emissive=None, emissive_strength: float = 1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = 0.85
        if emissive is not None:
            bsdf.inputs["Emission Color"].default_value = emissive
            bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def assign_material(obj, mat):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def set_smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True


def add_capsule(name, location, radius, depth, mat, parent=None, rotation=(0, 0, 0), segments=14):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=10, radius=radius)
    for v in bm.verts:
        if v.co.z > 0:
            v.co.z += depth * 0.5
        else:
            v.co.z -= depth * 0.5
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = rotation
    assign_material(obj, mat)
    set_smooth(obj)
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_sphere(name, location, radius, mat, scale=(1, 1, 1), parent=None, rotation=(0, 0, 0), segments=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=12, radius=radius, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rotation
    assign_material(obj, mat)
    set_smooth(obj)
    if parent:
        obj.parent = parent
    return obj


def add_cone(name, location, r1, r2, depth, mat, parent=None, rotation=(0, 0, 0), vertices=12):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=r1, radius2=r2, depth=depth, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = rotation
    assign_material(obj, mat)
    set_smooth(obj)
    if parent:
        obj.parent = parent
    return obj


def add_torus(name, location, major_r, minor_r, mat, parent=None, rotation=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=24,
        minor_segments=10,
        major_radius=major_r,
        minor_radius=minor_r,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    assign_material(obj, mat)
    set_smooth(obj)
    if parent:
        obj.parent = parent
    return obj


def add_empty(name, location=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.location = location
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_scimitar(name, location, mat_blade, mat_hilt, parent=None, scale=1.0):
    root = add_empty(name, location=location, parent=parent)
    root.scale = (scale, scale, scale)

    # Hilt
    add_cone(f"{name}_Grip", (0, 0, -0.06), 0.022, 0.026, 0.14, mat_hilt, parent=root)
    add_sphere(f"{name}_Guard", (0, 0, 0.02), 0.035, mat_hilt, scale=(1.8, 0.6, 0.5), parent=root)

    # Curved scimitar blade segments
    segments = [
        ((0, 0.01, 0.16), (0.08, 0, 0), 0.032, 0.028, 0.24),
        ((0, 0.045, 0.36), (0.22, 0, 0), 0.028, 0.020, 0.22),
        ((0, 0.105, 0.53), (0.42, 0, 0), 0.020, 0.003, 0.18),
    ]
    for idx, (loc, rot, r1, r2, d) in enumerate(segments):
        seg = add_cone(f"{name}_Blade_{idx}", loc, r1, r2, d, mat_blade, parent=root, rotation=rot, vertices=6)
        seg.scale = (0.28, 1.0, 1.0)
    return root


def add_calame(name, location, mat_body, mat_tip, parent=None):
    root = add_empty(name, location=location, parent=parent)
    add_cone(f"{name}_Shaft", (0, 0, 0), 0.018, 0.022, 0.34, mat_body, parent=root)
    add_cone(f"{name}_Tip", (0, 0, 0.21), 0.018, 0.002, 0.10, mat_tip, parent=root)
    return root


def export_glb(filepath: str):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
    )
    print(f"Exported: {filepath}")
