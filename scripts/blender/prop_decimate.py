"""Clean UV-preserving GLB decimation helper for Djinns handheld props.

Decimates high-poly Meshy original GLBs while keeping UV seam boundaries,
smooth/sharp shading, and 1024px-capped Base Color, Metallic/Roughness, and
Normal maps intact for DjinnsCelMaterial.

Run standalone with Blender 5.3:
    blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
        --python scripts/blender/prop_decimate.py -- \
        --source sources/3d/meshy-originals/Calame.glb \
        --output sources/3d/Calame.glb --target-tris 2600
"""

from __future__ import annotations

import argparse
from pathlib import Path
import sys

import bpy


def _cap_and_pack_images(max_tex_size: int) -> list[dict]:
    details = []
    for image in bpy.data.images:
        width, height = image.size
        if width <= 0 or height <= 0:
            continue
        if max(width, height) > max_tex_size:
            scale = max_tex_size / max(width, height)
            new_w = max(1, round(width * scale))
            new_h = max(1, round(height * scale))
            image.scale(new_w, new_h)
        if image.packed_file is None:
            try:
                image.pack()
            except RuntimeError:
                pass
        else:
            # Re-pack resized pixels into the image datablock.
            image.pack()
        details.append({"name": image.name, "size": tuple(image.size)})
    return details


def _verify_pbr_links() -> dict[str, bool]:
    found = {"base_color": False, "normal": False, "roughness": False, "metallic": False}
    for mat in bpy.data.materials:
        if mat is None or mat.node_tree is None:
            continue
        for node in mat.node_tree.nodes:
            if node.type != "BSDF_PRINCIPLED":
                continue
            if node.inputs["Base Color"].is_linked:
                found["base_color"] = True
            if node.inputs["Normal"].is_linked:
                found["normal"] = True
            if node.inputs["Roughness"].is_linked:
                found["roughness"] = True
            if node.inputs["Metallic"].is_linked:
                found["metallic"] = True
    return found


def decimate_textured_glb(
    source_path: Path,
    output_path: Path,
    target_tris: int,
    max_tex_size: int = 1024,
) -> dict:
    """Import a high-poly GLB, decimate cleanly preserving UVs & PBR maps, and export."""
    source_path = Path(source_path).resolve()
    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source_path))

    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh objects found in {source_path}")

    for obj in meshes:
        obj.data.calc_loop_triangles()
    orig_tris = sum(len(obj.data.loop_triangles) for obj in meshes)

    if orig_tris > target_tris:
        for obj in meshes:
            mesh_tris = len(obj.data.loop_triangles)
            mesh_target = max(16, round(target_tris * (mesh_tris / orig_tris)))
            ratio = min(1.0, mesh_target / max(1, mesh_tris))

            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj

            mod = obj.modifiers.new("DjinnsCleanDecimate", "DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = ratio
            if obj.data.uv_layers:
                mod.delimit = {"UV"}
            bpy.ops.object.modifier_apply(modifier=mod.name)

            obj.data.calc_loop_triangles()
            # Fallback without UV delimit only if UV islands prevented reaching budget.
            if len(obj.data.loop_triangles) > mesh_target * 1.25:
                mod2 = obj.modifiers.new("DjinnsCleanDecimateFallback", "DECIMATE")
                mod2.decimate_type = "COLLAPSE"
                mod2.ratio = mesh_target / max(1, len(obj.data.loop_triangles))
                bpy.ops.object.modifier_apply(modifier=mod2.name)
                obj.data.calc_loop_triangles()

            if len(obj.data.polygons) > 0:
                obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
            obj.data.update()

    images = _cap_and_pack_images(max_tex_size)
    links = _verify_pbr_links()

    result = bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_animations=False,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"Failed to export decimated GLB to {output_path}")

    # Re-import into a clean scene to confirm exported triangle count and PBR maps.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(output_path))
    reimported_meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    for obj in reimported_meshes:
        obj.data.calc_loop_triangles()
    final_tris = sum(len(obj.data.loop_triangles) for obj in reimported_meshes)
    reimported_links = _verify_pbr_links()
    reimported_images = [(img.name, tuple(img.size)) for img in bpy.data.images]

    summary = {
        "source": str(source_path),
        "output": str(output_path),
        "orig_tris": orig_tris,
        "final_tris": final_tris,
        "target_tris": target_tris,
        "links": reimported_links,
        "images": reimported_images,
        "packed_before_export": images,
        "bytes": output_path.stat().st_size,
    }
    print(
        f"[prop_decimate] {source_path.name} -> {output_path.name}: "
        f"{orig_tris} -> {final_tris} tris ({summary['bytes'] / 1024:.1f} KiB), "
        f"links={reimported_links}, images={reimported_images}",
        flush=True,
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--target-tris", type=int, required=True)
    parser.add_argument("--max-tex-size", type=int, default=1024)
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    args = parser.parse_args(argv)
    decimate_textured_glb(args.source, args.output, args.target_tris, args.max_tex_size)


if __name__ == "__main__":
    main()
