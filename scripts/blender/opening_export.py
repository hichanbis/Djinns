"""Export the textures the opening's Three.js toon material uses."""

import bpy


def export_cel_gltf(mesh, **options):
    removed_links = []
    try:
        for material in mesh.data.materials:
            if material is None or material.node_tree is None:
                continue
            tree = material.node_tree
            for node in tree.nodes:
                if node.type != "BSDF_PRINCIPLED":
                    continue
                for name in ("Normal", "Metallic", "Roughness"):
                    for link in node.inputs[name].links:
                        removed_links.append((tree, link.from_socket, link.to_socket))
                        tree.links.remove(link)
        return bpy.ops.export_scene.gltf(**options)
    finally:
        for tree, source, target in removed_links:
            tree.links.new(source, target)
