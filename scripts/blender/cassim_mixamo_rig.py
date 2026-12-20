"""Fit the Mixamo skin to the textured Cassim mesh and restore coat deformation."""

import bpy
from mathutils import Matrix, Vector


COAT_BONES = ("Coat.L", "Coat.R")
SKIN_INFLUENCES = 4
MATCH_TOLERANCE = .0002


def legacy_t_pose(rig):
    """Set the old rig's unanimated pose to the one exported for Mixamo."""
    animation = rig.animation_data
    if animation:
        animation.action = None
        animation.use_nla = False
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()

    for side, sign in (("L", 1), ("R", -1)):
        for name in ("Upper arm", "Forearm"):
            bone = rig.pose.bones[f"{name}.{side}"]
            orientation = bone.matrix.to_quaternion()
            correction = (bone.tail - bone.head).rotation_difference(Vector((sign, 0, 0)))
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = bone.rotation_quaternion @ (
                orientation.inverted() @ correction @ orientation
            )
            bpy.context.view_layer.update()


def _textured_t_pose(body, rig):
    """Recreate the pose used for the geometry-only Mixamo upload."""
    animation = rig.animation_data
    active_action = animation.action if animation else None
    active_slot = animation.action_slot if active_action else None
    use_nla = animation.use_nla if animation else False
    pose = [(bone, bone.rotation_mode, bone.matrix_basis.copy()) for bone in rig.pose.bones]
    try:
        legacy_t_pose(rig)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        evaluated = body.evaluated_get(depsgraph)
        mesh = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=depsgraph)
        mesh.transform(evaluated.matrix_world)
        if len(mesh.vertices) != len(body.data.vertices) or len(mesh.polygons) != len(body.data.polygons):
            raise ValueError("Cassim's T-pose changed the source mesh topology")
        return mesh
    finally:
        for bone, mode, basis in pose:
            bone.rotation_mode = mode
            bone.matrix_basis = basis
        if animation:
            animation.use_nla = use_nla
            animation.action = active_action
            if active_slot:
                animation.action_slot = active_slot
        bpy.context.view_layer.update()


def _import_mixamo_skin(path):
    previous = set(bpy.data.objects)
    if "FINISHED" not in bpy.ops.import_scene.fbx(filepath=str(path), global_scale=100.0, use_anim=False):
        raise ValueError(f"Unable to import Cassim's Mixamo skin: {path}")
    imported = set(bpy.data.objects) - previous
    bodies = [obj for obj in imported if obj.type == "MESH"]
    rigs = [obj for obj in imported if obj.type == "ARMATURE"]
    if len(bodies) != 1 or len(rigs) != 1 or len(rigs[0].data.bones) != 65:
        raise ValueError("Cassim's Mixamo FBX must contain one body and the standard 65-joint rig")
    return bodies[0], rigs[0], imported


def _validate_vertex_order(mesh, skin):
    if len(mesh.vertices) != len(skin.data.vertices):
        raise ValueError("Mixamo changed Cassim's vertex count")
    # Keep index identity even where UV seam vertices share exactly the same position.
    for vertex, upload_vertex in zip(mesh.vertices, skin.data.vertices, strict=True):
        distance = (vertex.co - skin.matrix_world @ upload_vertex.co).length
        if distance > MATCH_TOLERANCE:
            raise ValueError(f"Mixamo skin does not match Cassim at vertex {vertex.index}: {distance:.6f} m")


def _apply_world_transform(rig):
    world = rig.matrix_world.copy()
    rig.parent = None
    rig.matrix_world = world
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def _restore_coat_bones(target, source):
    source_to_target = target.matrix_world.inverted() @ source.matrix_world
    bpy.ops.object.mode_set(mode="EDIT")
    try:
        for name in COAT_BONES:
            old = source.data.bones[name]
            bone = target.data.edit_bones.new(name)
            bone.head = source_to_target @ old.head_local
            bone.tail = source_to_target @ old.tail_local
            bone.align_roll((source_to_target @ old.matrix_local).to_3x3().col[2])
            bone.parent = target.data.edit_bones["mixamorig:Hips"]
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")


def _bind_skin(body, rig, upload, source_body):
    # Evaluating the posed mesh can retain the legacy deform layer.
    body.vertex_groups.clear()
    groups = {bone.name: body.vertex_groups.new(name=bone.name) for bone in rig.data.bones if bone.use_deform}
    vertices = list(range(len(body.data.vertices)))
    for group in groups.values():
        group.remove(vertices)
    coat_groups = {source_body.vertex_groups[name].index: name for name in COAT_BONES}
    for index, vertex in enumerate(upload.data.vertices):
        coat = [
            (coat_groups[group.group], group.weight)
            for group in source_body.data.vertices[index].groups
            if group.group in coat_groups and group.weight > 0
        ]
        coat_total = sum(weight for _, weight in coat)
        imported = [
            (upload.vertex_groups[group.group].name, group.weight)
            for group in vertex.groups
            if upload.vertex_groups[group.group].name in groups and group.weight > 0
        ]
        imported.sort(key=lambda item: item[1], reverse=True)
        largest = imported[:SKIN_INFLUENCES - len(coat)]
        largest_total = sum(weight for _, weight in largest)
        if not largest or coat_total > 1.00001:
            raise ValueError(f"No valid Mixamo skin for Cassim vertex {index}")
        for name, weight in coat:
            groups[name].add([index], weight / max(1.0, coat_total), "REPLACE")
        remaining = max(0.0, 1.0 - coat_total)
        if remaining:
            for name, weight in largest:
                groups[name].add([index], remaining * weight / largest_total, "REPLACE")

    body.parent = rig
    body.modifiers.new(name="Cassim Mixamo skin", type="ARMATURE").object = rig


def build_mixamo_rig(fbx_path, source_body, source_rig):
    """Return a textured body and fitted Mixamo rig without deleting legacy objects."""
    mesh = _textured_t_pose(source_body, source_rig)
    upload, rig, imported = _import_mixamo_skin(fbx_path)
    _validate_vertex_order(mesh, upload)
    _apply_world_transform(rig)
    _restore_coat_bones(rig, source_rig)
    body = bpy.data.objects.new("Cassim Mixamo", mesh)
    bpy.context.collection.objects.link(body)
    _bind_skin(body, rig, upload, source_body)
    rig.name = "Cassim Mixamo Rig"
    rig.show_in_front = True
    for obj in imported - {rig}:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.context.view_layer.update()
    return body, rig
