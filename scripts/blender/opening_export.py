"""Export Djinns character and prop GLBs with 1024px PBR maps, skinning, and facial morphs."""

from __future__ import annotations

import bpy


def _collect_socket_images(socket, visited_nodes: set) -> list[bpy.types.Image]:
    images: list[bpy.types.Image] = []
    for link in socket.links:
        node = link.from_node
        if node in visited_nodes:
            continue
        visited_nodes.add(node)
        if node.type == "TEX_IMAGE" and getattr(node, "image", None) is not None:
            images.append(node.image)
        for inp in node.inputs:
            images.extend(_collect_socket_images(inp, visited_nodes))
    return images


def prepare_pbr_materials_1024(objects, max_size: int = 1024) -> None:
    """Preserve Normal, Metallic, and Roughness links while capping textures to <= 1024x1024."""
    materials: set[bpy.types.Material] = set()
    for obj in objects:
        if obj is None or getattr(obj, "data", None) is None:
            continue
        mat_slots = getattr(obj.data, "materials", None)
        if not mat_slots:
            continue
        for mat in mat_slots:
            if mat is not None:
                materials.add(mat)

    srgb_images: set[bpy.types.Image] = set()
    non_color_images: set[bpy.types.Image] = set()
    all_images: set[bpy.types.Image] = set()

    for mat in materials:
        if not mat.use_nodes or mat.node_tree is None:
            continue
        tree = mat.node_tree
        for node in tree.nodes:
            if node.type == "TEX_IMAGE" and node.image is not None:
                all_images.add(node.image)
            elif node.type == "BSDF_PRINCIPLED":
                for srgb_input in ("Base Color", "Emission Color"):
                    if srgb_input in node.inputs:
                        srgb_images.update(_collect_socket_images(node.inputs[srgb_input], set()))
                for linear_input in ("Metallic", "Roughness", "Normal"):
                    if linear_input in node.inputs:
                        non_color_images.update(_collect_socket_images(node.inputs[linear_input], set()))

    for img in non_color_images:
        img.colorspace_settings.name = "Non-Color"
    for img in srgb_images - non_color_images:
        img.colorspace_settings.name = "sRGB"

    if max_size and max_size > 0:
        for img in all_images:
            width, height = img.size[0], img.size[1]
            peak = max(width, height)
            if peak > max_size and width > 0 and height > 0:
                scale = max_size / float(peak)
                new_w = max(1, round(width * scale))
                new_h = max(1, round(height * scale))
                img.scale(new_w, new_h)
                img.pack()
            elif img.packed_file is None and img.source == "GENERATED":
                img.pack()


def export_cel_gltf(mesh, *, props=(), max_texture_size: int = 1024, **options):
    """Export character/prop hierarchy to glTF/GLB keeping BaseColor, ORM, Normal, and Shape Keys."""
    target_objects = [mesh, *props]
    if getattr(mesh, "parent", None) is not None:
        for child in mesh.parent.children:
            if child not in target_objects:
                target_objects.append(child)

    prepare_pbr_materials_1024(target_objects, max_size=max_texture_size)

    defaults = {
        "export_format": "GLB",
        "export_yup": True,
        "export_texcoords": True,
        "export_normals": True,
        "export_tangents": False,
        "export_materials": "EXPORT",
        "export_morph": True,
        "export_morph_normal": True,
        "export_morph_tangent": False,
        "export_morph_animation": False,
        "export_skins": True,
        "export_all_influences": False,
        "export_def_bones": True,
        "export_animation_mode": "NLA_TRACKS",
        "export_anim_slide_to_zero": True,
        "export_optimize_animation_size": True,
    }
    merged = {**defaults, **options}
    valid_keys = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    filtered = {k: v for k, v in merged.items() if k in valid_keys}
    return bpy.ops.export_scene.gltf(**filtered)
