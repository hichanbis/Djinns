"""Bind the axe fighter's textured body to its Mixamo A-pose skin."""

import math
from collections import defaultdict

import bpy
from mathutils import Vector

from cassim_mixamo_rig import _apply_world_transform


POSITION_TOLERANCE = .00002
UV_TOLERANCE = .00001
MAX_INFLUENCES = 4
BOOT_ADJUSTMENT_TOP = .27


def _import_objects(operator, path, **options):
    before = set(bpy.data.objects)
    if "FINISHED" not in operator(filepath=str(path), **options):
        raise ValueError(f"Unable to import Al Ras rig input {path}")
    return set(bpy.data.objects) - before


def _mesh_and_rig(fbx_path, obj_path):
    objects = _import_objects(bpy.ops.wm.obj_import, obj_path, forward_axis="NEGATIVE_Z", up_axis="Y")
    if len(objects) != 1 or (upload := next(iter(objects))).type != "MESH":
        raise ValueError("The Al Ras upload OBJ must contain one body mesh")
    fbx = _import_objects(bpy.ops.import_scene.fbx, fbx_path, global_scale=100.0, use_anim=False)
    meshes = [obj for obj in fbx if obj.type == "MESH"]
    rigs = [obj for obj in fbx if obj.type == "ARMATURE"]
    if len(meshes) != 1 or len(rigs) != 1 or len(rigs[0].data.bones) != 65 or meshes[0].find_armature() != rigs[0]:
        raise ValueError("The Al Ras FBX must contain a skinned body and the 65-joint Mixamo armature")
    return upload, meshes[0], rigs[0]


def _uv_by_vertex(mesh):
    layer = mesh.uv_layers.active
    if layer is None:
        raise ValueError(f"Al Ras mesh {mesh.name!r} has no UV map")
    coordinates = defaultdict(set)
    for loop in mesh.loops:
        coordinates[loop.vertex_index].add(tuple(layer.uv[loop.index].vector))
    return coordinates


def _check_topology_and_uv(reference, other):
    faces = lambda mesh: sorted(tuple(sorted(face.vertices)) for face in mesh.polygons)
    if len(reference.vertices) != len(other.vertices) or faces(reference) != faces(other):
        raise ValueError(f"Al Ras mesh {other.name!r} does not match the upload's indexed topology")
    expected, actual = _uv_by_vertex(reference), _uv_by_vertex(other)
    if (expected.keys() != actual.keys() or any(
            not any(math.dist(uv, candidate) <= UV_TOLERANCE for candidate in target[index])
            for source, target in ((expected, actual), (actual, expected))
            for index, values in source.items() for uv in values)):
        raise ValueError(f"Al Ras mesh {other.name!r} does not match the upload's UV map")


def _prepared_positions(source, upload, skin):
    _check_topology_and_uv(upload.data, source.data)
    _check_topology_and_uv(upload.data, skin.data)
    points = [upload.matrix_world @ vertex.co for vertex in upload.data.vertices]
    source_points = [source.matrix_world @ vertex.co for vertex in source.data.vertices]
    floor_delta = min(point.z for point in points) - min(point.z for point in source_points)
    floor_offset = Vector((0, 0, floor_delta))
    for index, (point, original, skinned) in enumerate(zip(points, source_points, skin.data.vertices, strict=True)):
        if (point - skin.matrix_world @ skinned.co).length > POSITION_TOLERANCE:
            raise ValueError(f"Al Ras Mixamo skin does not match the upload at vertex {index}")
        # The upload keeps the A-pose and ground height, with a small turn around each ankle.
        delta = point - (original + floor_offset)
        tolerance = .04 if original.z < BOOT_ADJUSTMENT_TOP else POSITION_TOLERANCE
        if abs(delta.z) > POSITION_TOLERANCE or delta.length > tolerance:
            raise ValueError(f"Al Ras upload does not match the textured body at vertex {index}")
    return points


def _bind_skin(body, rig, skin):
    body.vertex_groups.clear()
    groups = {bone.name: body.vertex_groups.new(name=bone.name) for bone in rig.data.bones if bone.use_deform}
    indices = list(range(len(body.data.vertices)))
    for group in groups.values():
        # A copied mesh can retain the legacy deform layer even on a new object.
        group.remove(indices)
    for vertex in skin.data.vertices:
        influences = [(skin.vertex_groups[weight.group].name, weight.weight) for weight in vertex.groups
                      if weight.weight > 0 and skin.vertex_groups[weight.group].name in groups]
        strongest = sorted(influences, key=lambda influence: influence[1], reverse=True)[:MAX_INFLUENCES]
        total = sum(weight for _, weight in strongest)
        if not math.isfinite(total) or total <= 0:
            raise ValueError(f"Al Ras Mixamo skin has no usable weight at vertex {vertex.index}")
        for name, weight in strongest:
            groups[name].add([vertex.index], weight / total, "REPLACE")
    body.parent = rig
    modifier = body.modifiers.new("Al Ras Mixamo skin", "ARMATURE")
    modifier.object = rig


def build_axe_mixamo_rig(fbx_path, obj_path, source_body, source_rig):
    """Return the textured Mixamo body and A-pose rig, leaving legacy objects available."""
    if source_body.find_armature() != source_rig or source_rig.type != "ARMATURE":
        raise ValueError("The Al Ras source body must belong to the legacy armature")
    original_objects = set(bpy.data.objects)
    original_meshes = set(bpy.data.meshes)
    original_armatures = set(bpy.data.armatures)
    retained = set()
    try:
        upload, skin, rig = _mesh_and_rig(fbx_path, obj_path)
        points = _prepared_positions(source_body, upload, skin)
        _apply_world_transform(rig)
        mesh = source_body.data.copy()
        for vertex, position in zip(mesh.vertices, points, strict=True):
            vertex.co = position
        mesh.update()

        body = bpy.data.objects.new("Al Ras Axe Mixamo", mesh)
        bpy.context.collection.objects.link(body)
        for slot, old in zip(body.material_slots, source_body.material_slots, strict=True):
            slot.link = old.link
            slot.material = old.material
        _bind_skin(body, rig, skin)
        rig.name = "Al Ras Axe Mixamo Rig"
        rig.show_in_front = True
        retained = {body, rig}
    finally:
        for obj in set(bpy.data.objects) - original_objects - retained:
            bpy.data.objects.remove(obj, do_unlink=True)
        for collection, previous in ((bpy.data.meshes, original_meshes), (bpy.data.armatures, original_armatures)):
            for block in set(collection) - previous:
                if block.users == 0:
                    collection.remove(block)
    bpy.context.view_layer.update()
    return body, rig
