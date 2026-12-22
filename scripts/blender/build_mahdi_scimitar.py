"""Build Mahdi's short curved Arabian scimitar (~42 cm) and decimate Cassim's weapons.

Reference concept arts:
  - references/concept-art/Character - Art - Mahdi.jpeg
  - references/concept-art/Menu - principal.jpeg
  - references/concept-art/storyboard-scene1.1-panel - Chapitre 1 Acte  2.jpeg
  - references/docs/GDD.md §2.6.2 (Mahdi: short curved scimitar)

Outputs (kept strictly in sources/3d/, never in public/models/):
  - sources/3d/mahdi-scimitar.glb (~0.42 m, ~1,200 tris, packed 1024px Albedo/ORM/Normal)
  - sources/3d/Calame.glb (~2,600 tris, UV & PBR maps preserved from meshy-originals)
  - sources/3d/Cassim-sword.glb (~3,000 tris, UV & PBR maps preserved from meshy-originals)

Run with Blender 5.3:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background \
        --factory-startup --disable-autoexec --python-exit-code 1 \
        --python scripts/blender/build_mahdi_scimitar.py
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prop_decimate import decimate_textured_glb


ROOT = Path(__file__).resolve().parents[2]
SOURCES_3D = ROOT / "sources" / "3d"
MESHY_DIR = SOURCES_3D / "meshy-originals"

# Axis convention matching hero_battle.py::mount_prop and dagger.glb (Blender Z-up):
# - Longitudinal axis along Z, total length = 0.420 m (z in [-0.335, +0.085])
# - Pommel at +Z, grip centered around z = +0.015 (grip fraction ~0.83)
# - Blade width / curve in X-Z plane: convex cutting belly on -X, concave spine on +X,
#   tip sweeps gracefully toward +X with a stepped Arabian yelman clip-point.
# - Blade flat thickness along Y.
Z_TIP = -0.335
Z_RICASSO = -0.036
Z_GUARD_BOTTOM = -0.043
Z_GUARD_TOP = -0.022
Z_GRIP_TOP = 0.060
Z_POMMEL_TOP = 0.085

TEX_SIZE = 1024


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _add_tube_ring_mesh(
    bm: bmesh.types.BMesh,
    uv_layer,
    rings: list[list[Vector]],
    uv_rings: list[list[tuple[float, float]]],
    *,
    cap_start: bool = False,
    cap_end: bool = False,
    sharp_cols: tuple[int, ...] = (),
) -> None:
    """Loft a closed ring sequence with clean UVs and optional end caps."""
    bm_rings: list[list[bmesh.types.BMVert]] = []
    for ring in rings:
        bm_rings.append([bm.verts.new(p) for p in ring])

    n_rows = len(bm_rings)
    n_cols = len(bm_rings[0])
    sharp_set = set(sharp_cols)

    for r in range(n_rows - 1):
        for c in range(n_cols):
            cn = (c + 1) % n_cols
            v00 = bm_rings[r][c]
            v01 = bm_rings[r][cn]
            v11 = bm_rings[r + 1][cn]
            v10 = bm_rings[r + 1][c]
            try:
                face = bm.faces.new((v00, v01, v11, v10))
            except ValueError:
                continue
            face.smooth = True
            u00 = uv_rings[r][c]
            u01 = uv_rings[r][c + 1] if len(uv_rings[r]) > n_cols else uv_rings[r][cn]
            u11 = uv_rings[r + 1][c + 1] if len(uv_rings[r + 1]) > n_cols else uv_rings[r + 1][cn]
            u10 = uv_rings[r + 1][c]
            for loop, uv in zip(face.loops, (u00, u01, u11, u10)):
                loop[uv_layer].uv = uv
            if c in sharp_set:
                edge = bm.edges.get((v00, v10))
                if edge:
                    edge.smooth = False

    if cap_start:
        center = sum(rings[0], Vector()) / n_cols
        vc = bm.verts.new(center)
        uv_c = (
            sum(uv_rings[0][i][0] for i in range(n_cols)) / n_cols,
            sum(uv_rings[0][i][1] for i in range(n_cols)) / n_cols,
        )
        for c in range(n_cols):
            cn = (c + 1) % n_cols
            try:
                face = bm.faces.new((bm_rings[0][cn], bm_rings[0][c], vc))
                face.smooth = True
                for loop, uv in zip(face.loops, (uv_rings[0][cn], uv_rings[0][c], uv_c)):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass

    if cap_end:
        center = sum(rings[-1], Vector()) / n_cols
        vc = bm.verts.new(center)
        uv_c = (
            sum(uv_rings[-1][i][0] for i in range(n_cols)) / n_cols,
            sum(uv_rings[-1][i][1] for i in range(n_cols)) / n_cols,
        )
        for c in range(n_cols):
            cn = (c + 1) % n_cols
            try:
                face = bm.faces.new((bm_rings[-1][c], bm_rings[-1][cn], vc))
                face.smooth = True
                for loop, uv in zip(face.loops, (uv_rings[-1][c], uv_rings[-1][cn], uv_c)):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass


def _build_blade(bm: bmesh.types.BMesh, uv_layer) -> None:
    """Sculpt a curved Arabian scimitar blade with fuller groove and stepped yelman clip-point."""
    n_sections = 18
    rings: list[list[Vector]] = []
    uv_rings: list[list[tuple[float, float]]] = []

    # UV island for blade: u in [0.03, 0.53], v in [0.03, 0.97]
    # v=0.03 at ricasso, v=0.97 at tip.
    # Perimeter order around cross-section (8 cols):
    #   0: cutting edge (-X, y=0)
    #   1: bevel shoulder +Y
    #   2: fuller center +Y
    #   3: spine shoulder +Y
    #   4: spine back (+X, y=0)
    #   5: spine shoulder -Y
    #   6: fuller center -Y
    #   7: bevel shoulder -Y
    # Note: keep u monotonic across 0..4 (front) and mirror cleanly on 4..8 (back)
    # so both blade faces share identical brushed steel, fuller, and bevel details.
    u_profile = (0.04, 0.16, 0.34, 0.48, 0.52, 0.48, 0.34, 0.16, 0.04)

    for i in range(n_sections):
        s = i / (n_sections - 1)
        z = Z_RICASSO + (Z_TIP - Z_RICASSO) * s

        # Smooth, continuous Arabian scimitar silhouette (no tip kink):
        # - Convex cutting edge (-X) bellies outward gracefully around s=0.45 then sweeps up to x_tip=+0.022.
        # - Concave spine (+X) dips subtly, widens slightly at the yelman (s~0.64), then clips straight to the tip.
        x_tip = 0.022
        edge_arc = (1.0 - s) * (1.0 - s) * (-0.0185) + 2.0 * (1.0 - s) * s * (-0.0365) + s * s * x_tip
        x_edge = edge_arc

        if s <= 0.68:
            u_s = s / 0.68
            # Gentle concave spine curving toward a subtle yelman shoulder at s=0.68
            x_spine = (1.0 - u_s) * (1.0 - u_s) * 0.0155 + 2.0 * (1.0 - u_s) * u_s * 0.0085 + u_s * u_s * 0.0235
        else:
            # Crisp Arabian yelman / clip-point straight-concave sweep from shoulder (0.0235) to tip (0.022)
            u_c = (s - 0.68) / 0.32
            # Subtle inward clip step along the spine back toward the sharp tip
            x_spine = 0.0235 * (1.0 - u_c) + x_tip * u_c - 0.0045 * math.sin(math.pi * u_c)

        width = max(0.0014, x_spine - x_edge)
        tip_taper = 1.0 - smoothstep(0.75, 1.0, s)
        # Spine thickness tapers smoothly from 6.0 mm at ricasso to 0.7 mm near tip
        half_thick = (0.0030 * (1.0 - 0.70 * (s ** 1.1))) * max(0.16, tip_taper)
        bevel_thick = half_thick * 0.78
        # Recessed blood fuller along upper-mid blade (s in [0.07, 0.60])
        fuller_depth = 0.34 * smoothstep(0.05, 0.14, s) * (1.0 - smoothstep(0.52, 0.63, s))
        fuller_thick = half_thick * (1.0 - fuller_depth)
        edge_thick = 0.00032 * max(0.30, tip_taper)

        x_bevel = x_edge + width * 0.28
        x_fuller = x_edge + width * 0.62
        x_spine_sh = x_edge + width * 0.88

        ring = [
            Vector((x_edge, 0.0, z)),
            Vector((x_bevel, bevel_thick, z)),
            Vector((x_fuller, fuller_thick, z)),
            Vector((x_spine_sh, half_thick, z)),
            Vector((x_spine, edge_thick * 1.4, z)),
            Vector((x_spine_sh, -half_thick, z)),
            Vector((x_fuller, -fuller_thick, z)),
            Vector((x_bevel, -bevel_thick, z)),
        ]
        rings.append(ring)

        v_coord = 0.03 + 0.94 * s
        uv_rings.append([(u, v_coord) for u in u_profile])

    # Create final tip apex cleanly instead of degenerate zero-area quad
    main_rings = rings[:-1]
    main_uvs = uv_rings[:-1]
    _add_tube_ring_mesh(bm, uv_layer, main_rings, main_uvs, cap_start=True, cap_end=False, sharp_cols=(0, 4))

    # Stitch last ring cleanly to single tip vertex
    tip_vert = bm.verts.new(Vector((0.022, 0.0, Z_TIP)))
    # Retrieve last ring's bm verts by proximity
    last_positions = main_rings[-1]
    last_verts = [min(bm.verts, key=lambda v, p=pos: (v.co - p).length_squared) for pos in last_positions]
    n_cols = len(last_verts)
    for c in range(n_cols):
        cn = (c + 1) % n_cols
        try:
            face = bm.faces.new((last_verts[c], last_verts[cn], tip_vert))
            face.smooth = True
            for loop, uv in zip(face.loops, (main_uvs[-1][c], main_uvs[-1][c + 1], (0.28, 0.97))):
                loop[uv_layer].uv = uv
        except ValueError:
            pass


def _build_crossguard(bm: bmesh.types.BMesh, uv_layer) -> None:
    """Build compact Arabian brass crossguard with curved drooping quillons and central ecusson."""
    # Quillon bar lofted along X from -0.047 to +0.047
    n_span = 13
    n_profile = 8
    rings: list[list[Vector]] = []
    uv_rings: list[list[tuple[float, float]]] = []

    for i in range(n_span):
        t = i / (n_span - 1)  # 0..1 across -X..+X
        u_sym = 2.0 * t - 1.0  # -1..+1
        ax = abs(u_sym)

        x = u_sym * 0.0475
        # Slight Arabian droop toward the blade (-Z) near the quillon tips
        z_center = -0.0315 - 0.0085 * (ax ** 1.9)
        # Central diamond ecusson swells along Z and Y over the ricasso
        center_swell = math.exp(-((ax / 0.24) ** 2))
        tip_flare = 0.0022 * smoothstep(0.68, 1.0, ax)

        hz = 0.0072 + 0.0068 * center_swell + tip_flare
        hy = 0.0085 + 0.0042 * center_swell + tip_flare * 0.65

        ring = []
        uv_ring = []
        for j in range(n_profile):
            ang = math.tau * j / n_profile
            # Subtle chamfered octagonal brass cross-section
            ry = math.sin(ang) * hy
            rz = math.cos(ang) * hz
            ring.append(Vector((x, ry, z_center + rz)))
            # Brass UV island: u in [0.58, 0.96], v in [0.54, 0.96]
            uv_ring.append((0.58 + 0.38 * t, 0.54 + 0.42 * (j / n_profile)))
        uv_ring.append((0.58 + 0.38 * t, 0.96))
        rings.append(ring)
        uv_rings.append(uv_ring)

    _add_tube_ring_mesh(bm, uv_layer, rings, uv_rings, cap_start=True, cap_end=True)


def _build_grip_and_pommel(bm: bmesh.types.BMesh, uv_layer) -> None:
    """Build wrapped leather grip and collared iron/brass pommel."""
    # 1) Leather-wrapped ergonomic grip (z in [-0.023, +0.060])
    n_grip = 14
    n_rad = 12
    grip_rings: list[list[Vector]] = []
    grip_uvs: list[list[tuple[float, float]]] = []

    for i in range(n_grip):
        t = i / (n_grip - 1)
        z = Z_GUARD_TOP - 0.001 + (Z_GRIP_TOP - (Z_GUARD_TOP - 0.001)) * t
        # Gentle ergonomic waist + subtle helical cord wrap ribs (5 wraps)
        waist = 1.0 - 0.09 * math.sin(math.pi * t)
        rx_base = 0.0148 * waist
        ry_base = 0.0114 * waist
        # Slight curve into the palm near the pommel
        x_off = 0.0032 * (t ** 2)

        ring = []
        uv_ring = []
        for j in range(n_rad):
            ang = math.tau * j / n_rad
            # Spiral leather wrap bulge
            wrap_phase = t * 5.0 * math.tau + ang
            rib = 0.00075 * (0.5 + 0.5 * math.sin(wrap_phase)) * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.88, 1.0, t))
            px = x_off + math.cos(ang) * (rx_base + rib)
            py = math.sin(ang) * (ry_base + rib)
            ring.append(Vector((px, py, z)))
            # Leather UV island: u in [0.58, 0.96], v in [0.04, 0.46]
            uv_ring.append((0.58 + 0.38 * (j / n_rad), 0.04 + 0.42 * t))
        uv_ring.append((0.96, 0.04 + 0.42 * t))
        grip_rings.append(ring)
        grip_uvs.append(uv_ring)

    _add_tube_ring_mesh(bm, uv_layer, grip_rings, grip_uvs, cap_start=True, cap_end=False)

    # 2) Collared rounded brass/forged pommel cap (z in [+0.058, +0.085])
    pommel_profile = (
        (0.058, 0.0156, 0.0124),
        (0.062, 0.0178, 0.0142),
        (0.066, 0.0154, 0.0125),
        (0.072, 0.0188, 0.0156),
        (0.078, 0.0172, 0.0144),
        (0.0825, 0.0112, 0.0098),
        (Z_POMMEL_TOP, 0.0035, 0.0032),
    )
    pom_rings: list[list[Vector]] = []
    pom_uvs: list[list[tuple[float, float]]] = []
    for idx, (z, rx, ry) in enumerate(pommel_profile):
        t = idx / (len(pommel_profile) - 1)
        x_off = 0.0032 + 0.0018 * t
        ring = []
        uv_ring = []
        for j in range(n_rad):
            ang = math.tau * j / n_rad
            ring.append(Vector((x_off + math.cos(ang) * rx, math.sin(ang) * ry, z)))
            # Share brass/metal UV island (upper strip v in [0.78, 0.96])
            uv_ring.append((0.58 + 0.38 * (j / n_rad), 0.78 + 0.18 * t))
        uv_ring.append((0.96, 0.78 + 0.18 * t))
        pom_rings.append(ring)
        pom_uvs.append(uv_ring)

    _add_tube_ring_mesh(bm, uv_layer, pom_rings, pom_uvs, cap_start=True, cap_end=True)


def _height_to_normal_map(height: np.ndarray, strength: float = 2.5) -> np.ndarray:
    """Convert a [0..1] 2D heightfield to tangent-space RGB normal map [0..1]."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx /= length
    ny /= length
    nz /= length
    rgba = np.ones((height.shape[0], height.shape[1], 4), dtype=np.float32)
    rgba[..., 0] = nx * 0.5 + 0.5
    rgba[..., 1] = ny * 0.5 + 0.5
    rgba[..., 2] = nz * 0.5 + 0.5
    return rgba


def _make_blender_image(name: str, rgba: np.ndarray, colorspace: str) -> bpy.types.Image:
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).ravel())
    img.pack()
    return img


def _build_scimitar_textures() -> tuple[bpy.types.Image, bpy.types.Image, bpy.types.Image]:
    """Generate stylized 1024x1024 Albedo, ORM (Roughness/Metallic), and Normal maps."""
    u = np.linspace(0.0, 1.0, TEX_SIZE, dtype=np.float32)[None, :]  # (1, W)
    v = np.linspace(0.0, 1.0, TEX_SIZE, dtype=np.float32)[:, None]  # (H, 1)

    albedo = np.ones((TEX_SIZE, TEX_SIZE, 4), dtype=np.float32)
    orm = np.ones((TEX_SIZE, TEX_SIZE, 4), dtype=np.float32)
    height = np.full((TEX_SIZE, TEX_SIZE), 0.5, dtype=np.float32)

    # --- 1) Blade region: u < 0.56 ---
    blade_mask = u < 0.56
    # Normalized chord position across blade (0 = cutting edge, 1 = spine)
    u_blade = np.clip((u - 0.04) / 0.48, 0.0, 1.0)
    # Brushed steel grain along blade length + subtle hammered Damascus waves
    grain = (
        0.5
        + 0.25 * np.sin(u_blade * 95.0 + 1.8 * np.sin(v * 24.0))
        + 0.15 * np.cos(v * 140.0 + u_blade * 18.0)
        + 0.10 * np.sin((u_blade * 45.0 - v * 35.0) * 1.7)
    )
    # Honed bright bevel along cutting edge (u_blade < 0.24)
    edge_bevel = np.clip(1.0 - (u_blade / 0.24), 0.0, 1.0) ** 1.4
    # Recessed fuller channel (u_blade in [0.46, 0.72], v in [0.09, 0.62])
    fuller_u = np.exp(-(((u_blade - 0.58) / 0.12) ** 2))
    fuller_v = np.clip((v - 0.07) / 0.08, 0.0, 1.0) * np.clip((0.64 - v) / 0.08, 0.0, 1.0)
    fuller = fuller_u * fuller_v
    # Subtle warm weathered bronze-patina near ricasso
    ricasso_wear = np.clip(1.0 - v / 0.16, 0.0, 1.0) * 0.22

    # Base steel color (sRGB stylized cool-silver steel, cel-friendly luminance)
    steel_r = 0.58 + 0.16 * edge_bevel - 0.16 * fuller + 0.05 * grain + 0.06 * ricasso_wear
    steel_g = 0.60 + 0.17 * edge_bevel - 0.17 * fuller + 0.05 * grain + 0.02 * ricasso_wear
    steel_b = 0.65 + 0.18 * edge_bevel - 0.15 * fuller + 0.04 * grain - 0.04 * ricasso_wear

    # --- 2) Brass Crossguard & Pommel region: u >= 0.56 and v >= 0.50 ---
    brass_mask = (u >= 0.56) & (v >= 0.50)
    ub = (u - 0.56) / 0.44
    vb = (v - 0.50) / 0.50
    hammer = 0.5 + 0.28 * np.sin(ub * 52.0) * np.cos(vb * 48.0) + 0.22 * np.sin((ub + vb) * 84.0)
    brass_band = np.exp(-(((vb - 0.50) / 0.08) ** 2)) * 0.16
    brass_r = 0.62 + 0.10 * hammer + brass_band
    brass_g = 0.46 + 0.08 * hammer + brass_band * 0.85
    brass_b = 0.21 + 0.04 * hammer + brass_band * 0.4

    # --- 3) Wrapped Leather Grip region: u >= 0.56 and v < 0.50 ---
    leather_mask = (u >= 0.56) & (v < 0.50)
    ul = (u - 0.56) / 0.44
    vl = v / 0.50
    # 6 diagonal leather cord wraps
    wrap_arg = (vl * 6.0 + ul * 0.85) * math.tau
    wrap_profile = 0.5 + 0.5 * np.sin(wrap_arg)
    crevice = np.clip(1.0 - wrap_profile, 0.0, 1.0) ** 2.4
    leather_grain = 0.5 + 0.28 * np.sin(ul * 110.0 + vl * 35.0) * np.cos(vl * 95.0 - ul * 20.0)
    leather_r = 0.34 - 0.14 * crevice + 0.05 * leather_grain
    leather_g = 0.19 - 0.09 * crevice + 0.03 * leather_grain
    leather_b = 0.10 - 0.05 * crevice + 0.02 * leather_grain

    # Assign regions
    albedo[..., 0] = np.where(blade_mask, steel_r, np.where(brass_mask, brass_r, leather_r))
    albedo[..., 1] = np.where(blade_mask, steel_g, np.where(brass_mask, brass_g, leather_g))
    albedo[..., 2] = np.where(blade_mask, steel_b, np.where(brass_mask, brass_b, leather_b))

    # ORM: R=AO (1.0), G=Roughness, B=Metallic
    rough_blade = 0.34 - 0.10 * edge_bevel + 0.12 * fuller + 0.06 * (1.0 - grain)
    rough_brass = 0.40 + 0.10 * (1.0 - hammer)
    rough_leather = 0.78 + 0.10 * crevice

    metal_blade = 0.86 - 0.14 * fuller - 0.15 * ricasso_wear
    metal_brass = 0.76 - 0.08 * (1.0 - hammer)
    metal_leather = 0.04

    orm[..., 0] = 1.0
    orm[..., 1] = np.where(blade_mask, rough_blade, np.where(brass_mask, rough_brass, rough_leather))
    orm[..., 2] = np.where(blade_mask, metal_blade, np.where(brass_mask, metal_brass, metal_leather))

    # Heightfield for normal map
    h_blade = 0.55 + 0.14 * edge_bevel - 0.36 * fuller + 0.03 * grain
    h_brass = 0.50 + 0.12 * hammer + 0.24 * brass_band
    h_leather = 0.32 + 0.42 * (wrap_profile ** 0.75) + 0.05 * leather_grain
    height = np.where(blade_mask, h_blade, np.where(brass_mask, h_brass, h_leather))

    normal_rgba = _height_to_normal_map(height, strength=4.2)

    img_albedo = _make_blender_image("scimitar_albedo", albedo, "sRGB")
    img_orm = _make_blender_image("scimitar_orm", orm, "Non-Color")
    img_normal = _make_blender_image("scimitar_normal", normal_rgba, "Non-Color")
    return img_albedo, img_orm, img_normal


def _build_scimitar_material() -> bpy.types.Material:
    img_albedo, img_orm, img_normal = _build_scimitar_textures()

    mat = bpy.data.materials.new("MahdiScimitarMaterial")
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes.get("Principled BSDF")

    tex_albedo = tree.nodes.new("ShaderNodeTexImage")
    tex_albedo.image = img_albedo
    tree.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Base Color"])

    tex_orm = tree.nodes.new("ShaderNodeTexImage")
    tex_orm.image = img_orm
    sep = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
    tree.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    tree.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    tex_normal = tree.nodes.new("ShaderNodeTexImage")
    tex_normal.image = img_normal
    normal_node = tree.nodes.new("ShaderNodeNormalMap")
    normal_node.inputs["Strength"].default_value = 1.0
    tree.links.new(tex_normal.outputs["Color"], normal_node.inputs["Color"])
    tree.links.new(normal_node.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def build_mahdi_scimitar(output_path: Path) -> dict:
    """Create Mahdi's ~42 cm short curved Arabian scimitar and export as GLB."""
    bpy.ops.wm.read_factory_settings(use_empty=True)

    mesh = bpy.data.meshes.new("MahdiScimitarMesh")
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    _build_blade(bm, uv_layer)
    _build_crossguard(bm, uv_layer)
    _build_grip_and_pommel(bm, uv_layer)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    mesh.calc_loop_triangles()
    mesh.update()

    obj = bpy.data.objects.new("MahdiScimitar", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(_build_scimitar_material())

    # Validate dimensions before export
    zs = [v.co.z for v in mesh.vertices]
    xs = [v.co.x for v in mesh.vertices]
    ys = [v.co.y for v in mesh.vertices]
    span_z = max(zs) - min(zs)
    tris = len(mesh.loop_triangles)

    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    res = bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_animations=False,
    )
    if "FINISHED" not in res:
        raise RuntimeError(f"Failed to export Mahdi scimitar to {output_path}")

    # Re-import check
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(output_path))
    reimported = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in reimported:
        o.data.calc_loop_triangles()
    final_tris = sum(len(o.data.loop_triangles) for o in reimported)
    final_images = [(img.name, tuple(img.size)) for img in bpy.data.images]

    summary = {
        "output": str(output_path),
        "length_m": round(span_z, 4),
        "z_range": (round(min(zs), 4), round(max(zs), 4)),
        "x_range": (round(min(xs), 4), round(max(xs), 4)),
        "y_range": (round(min(ys), 4), round(max(ys), 4)),
        "tris": final_tris,
        "images": final_images,
        "bytes": output_path.stat().st_size,
    }
    print(
        f"[build_mahdi_scimitar] Exported {output_path.name}: "
        f"length={summary['length_m']}m, tris={final_tris}, "
        f"bytes={summary['bytes'] / 1024:.1f} KiB, images={final_images}",
        flush=True,
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=SOURCES_3D / "mahdi-scimitar.glb")
    parser.add_argument("--skip-decimate", action="store_true")
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    args = parser.parse_args(argv)

    build_mahdi_scimitar(args.output)

    if not args.skip_decimate:
        decimate_textured_glb(
            MESHY_DIR / "Calame.glb",
            SOURCES_3D / "Calame.glb",
            target_tris=2600,
            max_tex_size=1024,
        )
        decimate_textured_glb(
            MESHY_DIR / "Cassim-sword.glb",
            SOURCES_3D / "Cassim-sword.glb",
            target_tris=3000,
            max_tex_size=1024,
        )


if __name__ == "__main__":
    main()
