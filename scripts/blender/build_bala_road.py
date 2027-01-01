"""Export the v4 Road to Bala canyon environment (120 m, 3 zones, packed 1024px textures).

Coordinate convention:
  - Blender +Y runs toward Bala and exports as Three.js -Z.
  - Blender -Y runs back toward Damascus and exports as Three.js +Z.
  - Blender +Z is elevation and exports as Three.js +Y.
  - WalkableGround is the collision/raycast ground surface consumed by DesertScene.

Zones:
  1) Upstream exploration canyon (Blender y = -34..0 / Three.js z = +34..0):
     stratified cliffs, natural sandstone gateway arch (y=-19.5, soffit > 8m),
     roadside boulders synced with desertColliders.ts, Milestone of Bala (-3.15, -6.5),
     and arid shrubs / dry grass tufts.
  2) Shaded lay-by & cleared ambush corridor (Blender y = +2..+17 / Three.js z = -2..-17):
     recessed eastern alcove backdrop, secondary desert acacias, Caravan Tethering Post
     (4.35, +8.1), completely clear ambush & Scene 1.2 west escape corridors.
  3) Flat battle arena (y = +1.5..+7.5 / z = -1.5..-7.5) & rising Bala crest (y = +23 / z = -23)
     leading to the vista seam at y = +112..+115 (z = -112..-115).

Run with Blender 5.3:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background \
        --factory-startup --disable-autoexec --python-exit-code 1 \
        --python scripts/blender/build_bala_road.py
"""

from __future__ import annotations

import math
from pathlib import Path
import random

import bpy
import numpy as np


ROOT = Path(__file__).resolve().parents[2]
TAU = math.tau
TEX_SIZE = 1024


def color(hex_rgb: str) -> tuple[float, float, float]:
    channels = [int(hex_rgb[index : index + 2], 16) / 255.0 for index in (0, 2, 4)]
    return tuple(
        channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
        for channel in channels
    )


def mix(first, second, weight: float):
    return tuple(start + (end - start) * weight for start, end in zip(first, second))


def smoothstep(start: float, end: float, value: float) -> float:
    t = min(1.0, max(0.0, (value - start) / (end - start)))
    return t * t * (3.0 - 2.0 * t)


def trail_center(y: float) -> float:
    return 0.8 * math.sin((y - 5.0) * 0.16) + 2.5 * smoothstep(13.0, 43.0, y)


def terrain_height(x: float, y: float) -> float:
    distance = abs(x - trail_center(y))
    # Flatten lateral undulation across the battle arena (y in [1.5, 16.5]) so fighters stand level.
    arena_flat = 1.0 - 0.72 * (
        smoothstep(-1.0, 2.0, y) * (1.0 - smoothstep(14.5, 19.0, y)) * (1.0 - smoothstep(3.2, 6.0, distance))
    )
    undulation = (0.13 * math.sin(y * 0.42) + 0.10 * math.sin(x * 0.59 + y * 0.21)) * arena_flat
    wind = 0.64 + 0.29 * math.sin(y * 0.15 - x * 0.075)
    right_dune = 7.5 * smoothstep(5.5, 24.0, x) * (1.0 - smoothstep(28.0, 57.0, x)) * wind
    left_shelf = 1.4 * smoothstep(6.5, 18.0, -x) * (0.8 + 0.2 * math.cos(y * 0.31))
    # Keep exploration canyon shoulders raised gently behind y < 0
    canyon_banks = (
        1.9 * smoothstep(6.8, 16.0, distance) * (1.0 - smoothstep(-2.0, 5.0, y))
    )
    horizon_basin = 0.3 + 0.7 * smoothstep(7.0, 42.0, distance)
    outer_dunes = (
        9.5
        * horizon_basin
        * smoothstep(25.0, 82.0, math.hypot(x, max(0.0, y)))
        * (0.63 + 0.35 * math.cos(x * 0.11 - y * 0.17))
    )
    wind_ripples = math.sin(x * 1.55 - y * 2.4 + 0.9 * math.sin(y * 0.41 + x * 0.24))
    sand_ridges = 0.032 * wind_ripples * smoothstep(1.8, 7.0, distance)
    # Preserve the Bala crest at y = +23 (Three.js z = -23) required by BalaSkyline.test.mjs
    crest = 1.22 * smoothstep(16.0, 23.0, y) * (1.0 - smoothstep(26.0, 36.0, y))
    crest *= 1.0 - smoothstep(4.0, 18.0, distance)
    return undulation + right_dune + left_shelf + canyon_banks + outer_dunes + sand_ridges + crest


# ---------------------------------------------------------------------------
# Procedural Stylized 1024x1024 Albedo + Normal Texture Generation (numpy)
# ---------------------------------------------------------------------------

def _height_to_normal(height: np.ndarray, strength: float) -> np.ndarray:
    """Convert periodic [0..1] 2D heightfield into tangent-space normal RGBA [0..1]."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    rgba = np.ones((height.shape[0], height.shape[1], 4), dtype=np.float32)
    rgba[..., 0] = nx * inv_len * 0.5 + 0.5
    rgba[..., 1] = ny * inv_len * 0.5 + 0.5
    rgba[..., 2] = nz * inv_len * 0.5 + 0.5
    return rgba


def _pack_image(name: str, rgba: np.ndarray, colorspace: str) -> bpy.types.Image:
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).ravel())
    img.pack()
    return img


def _make_textured_material(
    name: str,
    albedo_img: bpy.types.Image,
    normal_img: bpy.types.Image,
    *,
    roughness: float = 0.92,
    normal_strength: float = 0.85,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0

    tex_albedo = tree.nodes.new("ShaderNodeTexImage")
    tex_albedo.image = albedo_img
    tree.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Base Color"])

    tex_normal = tree.nodes.new("ShaderNodeTexImage")
    tex_normal.image = normal_img
    normal_node = tree.nodes.new("ShaderNodeNormalMap")
    normal_node.inputs["Strength"].default_value = normal_strength
    tree.links.new(tex_normal.outputs["Color"], normal_node.inputs["Color"])
    tree.links.new(normal_node.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _make_flat_material(name: str, hex_rgb: str, roughness: float = 0.88, metallic: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    rgb = color(hex_rgb)
    mat.diffuse_color = (*rgb, 1.0)
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def build_environment_materials() -> dict[str, bpy.types.Material]:
    """Generate and pack 3 stylized 1024x1024 Albedo+Normal texture sets + prop materials."""
    grid = np.linspace(0.0, TAU, TEX_SIZE, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(grid, grid)  # (H, W) periodic over [0, 2pi)
    rng = np.random.default_rng(7059)

    # Periodic multi-octave helper
    def periodic_fbm(freq_pairs: list[tuple[int, int, float, float]]) -> np.ndarray:
        acc = np.zeros_like(u)
        for ku, kv, amp, phase in freq_pairs:
            acc += amp * np.sin(ku * u + kv * v + phase)
        return acc

    # 1) Unified Seamless Desert Ground (sol_bala: BeatenTrail center + RippledSand flanks, 1024x1024)
    # Single material guarantees WalkableGround exports as one THREE.Mesh (required by DesertScene
    # and BalaSkyline.test.mjs) with a painterly feathered transition from trail to wind-rippled sand.
    u_norm = u / TAU  # [0..1) across road corridor (0.5 = trail center, <0.25 or >0.75 = pure sand)
    warp_s = 0.42 * np.sin(u * 2.0 + v * 1.0) + 0.24 * np.cos(u * 3.0 - v * 2.0)
    wave_arg = u * 12.0 + v * 5.0 + warp_s * 3.0
    ripple = 0.5 + 0.36 * np.sin(wave_arg) + 0.14 * np.sin(2.0 * wave_arg - 0.65)
    fine_grain = 0.5 + 0.22 * np.sin(u * 37.0 - v * 29.0) * np.cos(u * 23.0 + v * 41.0)
    sand_noise = rng.normal(0.0, 0.016, size=u.shape).astype(np.float32)
    sand_h = np.clip(ripple * 0.72 + fine_grain * 0.18 + 0.10 + sand_noise, 0.0, 1.0)

    sand_r = 0.79 + 0.13 * ripple + 0.03 * fine_grain
    sand_g = 0.59 + 0.14 * ripple + 0.03 * fine_grain
    sand_b = 0.38 + 0.11 * ripple + 0.02 * fine_grain

    # Beaten Caravan Trail details centered around u_norm = 0.5 (feathered softly across [0.22..0.78])
    edge_wobble = 0.032 * np.sin(v * 3.0 + 0.6) + 0.018 * np.cos(v * 7.0 - 0.4)
    dist_center = np.abs(u_norm - 0.5) + edge_wobble
    trail_mask = np.clip((0.28 - dist_center) / 0.09, 0.0, 1.0)
    trail_mask = trail_mask * trail_mask * (3.0 - 2.0 * trail_mask)

    # Organic wind-swept caravan tracks & dust streaks (zero orthogonal grid artifacts)
    rut_wobble = 0.014 * np.sin(v * 2.0 + 0.5) + 0.007 * np.cos(v * 5.0 - 1.1)
    track_band = (
        np.exp(-(((u_norm - 0.41 + rut_wobble) / 0.036) ** 2))
        + np.exp(-(((u_norm - 0.59 - rut_wobble * 0.8) / 0.036) ** 2))
    )
    wind_streaks = (
        0.5
        + 0.24 * np.sin(u * 5.0 + v * 2.0 + 0.8 * np.sin(v * 3.0 - u * 1.0))
        + 0.16 * np.cos(u * 9.0 - v * 3.0 + 0.6 * np.sin(u * 4.0 + v * 2.0))
        + 0.10 * np.sin(u * 17.0 + v * 7.0)
    )
    # Scattered small natural desert pebbles along the verge and trail
    pebbles = np.zeros_like(u)
    for _ in range(190):
        pu = rng.uniform(0.22 * TAU, 0.78 * TAU)
        pv = rng.uniform(0.0, TAU)
        pr = rng.uniform(0.025, 0.068)
        du = np.angle(np.exp(1j * (u - pu)))
        dv = np.angle(np.exp(1j * (v - pv)))
        d2 = (du * du + dv * dv) / (pr * pr)
        pebbles = np.maximum(pebbles, np.clip(1.0 - d2, 0.0, 1.0) ** 0.75)

    dust_mottle = 0.5 + 0.24 * np.sin(u * 3.0 + v * 2.0) + 0.18 * np.cos(u * 6.0 - v * 4.0)
    trail_h = np.clip(
        0.52 - 0.14 * track_band + 0.12 * wind_streaks + 0.24 * pebbles + 0.06 * dust_mottle + sand_noise,
        0.0,
        1.0,
    )
    trail_r = 0.86 - 0.06 * track_band + 0.04 * wind_streaks - 0.06 * pebbles + 0.03 * dust_mottle
    trail_g = 0.72 - 0.06 * track_band + 0.04 * wind_streaks - 0.07 * pebbles + 0.03 * dust_mottle
    trail_b = 0.53 - 0.05 * track_band + 0.03 * wind_streaks - 0.05 * pebbles + 0.02 * dust_mottle

    ground_albedo = np.ones((TEX_SIZE, TEX_SIZE, 4), dtype=np.float32)
    ground_albedo[..., 0] = sand_r * (1.0 - trail_mask) + trail_r * trail_mask
    ground_albedo[..., 1] = sand_g * (1.0 - trail_mask) + trail_g * trail_mask
    ground_albedo[..., 2] = sand_b * (1.0 - trail_mask) + trail_b * trail_mask
    ground_h = sand_h * (1.0 - trail_mask) + trail_h * trail_mask
    ground_norm = _height_to_normal(ground_h, strength=6.0)

    mat_ground = _make_textured_material(
        "BalaDesertGround",
        _pack_image("sol_bala_albedo", ground_albedo, "sRGB"),
        _pack_image("sol_bala_normal", ground_norm, "Non-Color"),
        roughness=0.93,
        normal_strength=0.82,
    )

    # 3) Stratified Desert Sandstone (gres_stratifie) — layered ochre/terracotta beds + fractures
    bed_warp = 0.22 * np.sin(u * 2.0 + 0.6) + 0.12 * np.cos(u * 5.0 - v * 1.0)
    vv = v + bed_warp
    strata_major = 0.5 + 0.35 * np.sin(vv * 5.0) + 0.18 * np.sin(vv * 11.0 + 1.1)
    strata_fine = 0.5 + 0.30 * np.sin(vv * 23.0 + 0.4) + 0.20 * np.cos(vv * 37.0 - 0.8)
    # Sharp horizontal bedding ledges & vertical erosion cracks
    ledge = np.clip((0.16 - np.abs(np.sin(vv * 4.5 + 0.2))) / 0.16, 0.0, 1.0) ** 1.5
    vert_fracture = np.clip((0.08 - np.abs(np.sin(u * 5.0 + 0.35 * np.sin(v * 3.0)))) / 0.08, 0.0, 1.0) ** 1.7
    grain_r = 0.5 + 0.25 * np.sin(u * 19.0 + v * 13.0) * np.cos(u * 11.0 - v * 29.0)
    rock_h = np.clip(
        0.54 + 0.18 * strata_major + 0.09 * strata_fine - 0.26 * ledge - 0.24 * vert_fracture + 0.05 * grain_r,
        0.0,
        1.0,
    )

    rock_albedo = np.ones((TEX_SIZE, TEX_SIZE, 4), dtype=np.float32)
    # Stylized warm ochre / sienna / cream sedimentary layers (kept bright enough for 3-band cel-shading)
    warm_band = np.clip(strata_major, 0.0, 1.0)
    crevice_dark = np.clip(ledge * 0.65 + vert_fracture * 0.70, 0.0, 1.0)
    rock_albedo[..., 0] = (0.72 + 0.17 * warm_band + 0.05 * strata_fine) * (1.0 - 0.34 * crevice_dark)
    rock_albedo[..., 1] = (0.48 + 0.16 * warm_band + 0.04 * strata_fine) * (1.0 - 0.38 * crevice_dark)
    rock_albedo[..., 2] = (0.31 + 0.12 * warm_band + 0.03 * strata_fine) * (1.0 - 0.36 * crevice_dark)
    rock_norm = _height_to_normal(rock_h, strength=8.0)

    mat_rock = _make_textured_material(
        "StratifiedSandstone",
        _pack_image("gres_stratifie_albedo", rock_albedo, "sRGB"),
        _pack_image("gres_stratifie_normal", rock_norm, "Non-Color"),
        roughness=0.90,
        normal_strength=0.92,
    )

    return {
        "ground": mat_ground,
        "rock": mat_rock,
        "milestone_stone": _make_flat_material("MilestoneCarvedStone", "d4b48a", roughness=0.86),
        "milestone_brass": _make_flat_material("MilestoneBrassPlaque", "c89448", roughness=0.42, metallic=0.58),
        "wood": _make_flat_material("CaravanWeatheredWood", "7c5a3e", roughness=0.92),
        "iron": _make_flat_material("CaravanIronRing", "3f3b3a", roughness=0.48, metallic=0.68),
        "rope": _make_flat_material("CaravanHempRope", "bfa074", roughness=0.96),
        "shrub": _make_flat_material("DesertSageShrub", "6a7b4d", roughness=0.95),
        "grass": _make_flat_material("DryDesertGrass", "a99358", roughness=0.96),
        "bark": _make_flat_material("AcaciaBark", "6e523d", roughness=0.96),
        "canopy": _make_flat_material("AcaciaCanopy", "657647", roughness=0.95),
    }


# ---------------------------------------------------------------------------
# Mesh Builders with Clean World-Scale UVs & Subtle Macro Vertex Tinting
# ---------------------------------------------------------------------------

def _terrain_tint(x: float, y: float, z: float) -> tuple[float, float, float]:
    """Subtle bright macro vertex tint (0.84..1.04) multiplying the 1024px ground textures."""
    distance = abs(x - trail_center(y))
    # Bright sunlit trail center, slightly warmer golden flanks, subtle cool umber cliff-base contact
    trail_bright = mix((0.97, 0.94, 0.90), (1.03, 1.01, 0.97), 1.0 - smoothstep(1.2, 4.2, distance))
    dune_warm = mix(trail_bright, (0.99, 0.93, 0.85), smoothstep(4.0, 14.0, distance))
    cliff_base = (1.0 - smoothstep(-11.5, -6.5, x)) * (1.0 - smoothstep(25.0, 48.0, abs(y)))
    return mix(dune_warm, (0.80, 0.72, 0.68), cliff_base * 0.45 * (1.0 - smoothstep(1.4, 3.6, z)))


def _ground_uv(x: float, y: float) -> tuple[float, float]:
    """Continuous UV mapping: trail center at u=0.5, feathering into periodic rippled sand flanks."""
    half_corridor = 7.2 if (-2.0 <= y <= 17.5) else 6.0
    d = x - trail_center(y)
    if abs(d) <= half_corridor:
        u = 0.5 + 0.5 * (d / half_corridor)
    elif d < -half_corridor:
        # Fold smoothly inside pure-sand band [0.0..0.20] so outer dunes show only wind ripples
        excess = (-d - half_corridor) / 3.2
        phase = excess % 2.0
        u = 0.20 * (phase if phase <= 1.0 else 2.0 - phase)
    else:
        excess = (d - half_corridor) / 3.2
        phase = excess % 2.0
        u = 1.0 - 0.20 * (phase if phase <= 1.0 else 2.0 - phase)
    return (u, y * 0.14)


def build_ground(mats: dict[str, bpy.types.Material]) -> bpy.types.Object:
    # Extended upstream to y = -34 (Three.js z = +34) and downstream to y = +115 (z = -115)
    xs = [*range(-84, -20, 3), *[value / 2.0 for value in range(-39, 43)], *range(24, 85, 3)]
    ys = [*range(-34, -14, 2), *[value / 2.0 for value in range(-28, 77)], *range(40, 116, 3)]
    vertices = [(x, y, terrain_height(x, y)) for y in ys for x in xs]
    stride = len(xs)
    faces = []
    for row in range(len(ys) - 1):
        for col in range(stride - 1):
            corner = row * stride + col
            faces.append((corner, corner + 1, corner + stride + 1, corner + stride))

    mesh = bpy.data.meshes.new("WalkableGround")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("WalkableGround", mesh)
    bpy.context.collection.objects.link(obj)

    mesh.materials.append(mats["ground"])
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))

    uv_layer = mesh.uv_layers.new(name="UVMap")
    uvs = []
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            uvs.extend(_ground_uv(v.x, v.y))
    uv_layer.data.foreach_set("uv", uvs)
    return obj


def cliff_profile(rng: random.Random):
    """Alternate thin shale ledges and broad sandstone beds along the same wall."""
    profile = [(-0.15, 1.10, 0.1), (0.03, 1.04, 0.15), (0.12, 0.98, 0.36)]
    thicknesses = [rng.uniform(0.65, 1.6) for _ in range(7)]
    height = 0.12
    total = sum(thicknesses)
    for thickness in thicknesses:
        next_height = height + 0.83 * thickness / total
        spread = 1.03 - 0.20 * height + rng.uniform(-0.025, 0.025)
        retreat = rng.uniform(0.015, 0.055)
        bed_height = next_height - height
        profile.extend(
            (
                (height + bed_height * 0.08, spread - retreat, 0.08),
                (height + bed_height * 0.32, spread - retreat * 0.4, 0.42),
                (height + bed_height * 0.75, spread, 0.58),
                (height + bed_height * 0.93, spread + 0.009, 0.69),
                (next_height, spread - retreat * 0.5, 0.27),
            )
        )
        height = next_height
    profile.extend(((1.00, 0.66, 0.64), (1.025, 0.42, 0.72)))
    return profile


def append_sandstone(
    vertices: list,
    faces: list,
    colors: list,
    x: float,
    y: float,
    width: float,
    depth: float,
    height: float,
    bearing: float,
    rng: random.Random,
    *,
    cliff: bool = False,
    distant: bool = False,
):
    """Make a continuous fractured sandstone outcrop with sedimentary ledges."""
    resolution = 33 if cliff else 11
    seam_phase = rng.uniform(0, TAU)
    breakpoints = (
        cliff_profile(rng)
        if cliff
        else (
            (-0.31, 0.66, 0.0),
            (0.06, 0.96, 0.24),
            (0.43, 0.92, 0.64),
            (0.78, 0.62, 0.65),
            (1.0, 0.30, 0.52),
        )
    )
    if distant:
        resolution = 25
        breakpoints = (
            (-0.44, 1.14, 0.2),
            (-0.08, 1.06, 0.32),
            (0.17, 0.92, 0.53),
            (0.39, 0.86, 0.58),
            (0.64, 0.76, 0.47),
            (0.79, 0.68, 0.65),
            (0.94, 0.54, 0.62),
            (1.0, 0.34, 0.68),
        )
    angular_profiles = []
    for index in range(resolution):
        theta = TAU * index / resolution + rng.uniform(-0.045, 0.045)
        fracture = 0.11 * math.sin(theta * 3 + seam_phase)
        fracture += 0.052 * math.sin(theta * 7 - seam_phase)
        fracture += rng.uniform(-0.033, 0.056) if cliff else rng.uniform(-0.10, 0.10)
        angular_profiles.append((theta, fracture, rng.uniform(-0.08, 0.09)))

    offset = len(vertices)
    if cliff or distant:
        base = terrain_height(x, y) - 0.10
    else:
        # Anchor boulders to the lowest surrounding slope point so downhill edges never float on dunes
        base = min(
            terrain_height(x, y),
            terrain_height(x - width * 0.9, y),
            terrain_height(x + width * 0.9, y),
            terrain_height(x, y - depth * 0.9),
            terrain_height(x, y + depth * 0.9),
        ) - 0.22
    for row, (rise, spread, bed_tint) in enumerate(breakpoints):
        for theta, fracture, chip in angular_profiles:
            weathering = 0.043 * math.sin(rise * 9 + theta * 5 + seam_phase)
            weathering += 0.025 * math.sin(rise * 31 + theta * 3)
            outer_shape = 1.03 - 0.20 * rise
            exposed_bedding = 0.64 + 0.36 * math.sin(theta * 2 + rise * 3 + seam_phase)
            cross_section = outer_shape + (spread - outer_shape) * exposed_bedding if cliff else spread
            local_radius = cross_section * (1 + fracture + weathering)
            u = math.cos(theta) * width * local_radius
            v = math.sin(theta) * depth * local_radius
            xx = x + math.cos(bearing) * u - math.sin(bearing) * v + rise * width * 0.14
            yy = y + math.sin(bearing) * u + math.cos(bearing) * v
            twist = (
                0.021 * math.sin(theta * 3 + seam_phase)
                + 0.012 * math.sin(theta * 6 + rise * 13 + seam_phase)
                + 0.028 * chip
            ) * height
            zz = base + rise * height + twist + height * 0.05 * math.sin(theta + seam_phase)
            if row == 0:
                zz = min(zz, terrain_height(xx, yy) - 0.26)
            vertices.append((xx, yy, zz))

            # Bright-normalized vertex tint (0.76..1.04) so StratifiedSandstone 1024px texture shines cleanly
            shade = (1.0 - smoothstep(0.0, 0.32, rise)) * 0.22 + (1.0 - bed_tint) * 0.09
            tint_r = min(1.04, max(0.74, (0.98 + 0.08 * chip) * (1.0 - shade * 0.78)))
            tint_g = min(1.03, max(0.70, (0.95 + 0.07 * chip) * (1.0 - shade * 0.88)))
            tint_b = min(1.02, max(0.68, (0.93 + 0.05 * chip) * (1.0 - shade * 0.92)))
            colors.append((tint_r, tint_g, tint_b))

    for row in range(len(breakpoints) - 1):
        lower = offset + row * resolution
        upper = lower + resolution
        for index in range(resolution):
            next_index = (index + 1) % resolution
            faces.append((lower + index, lower + next_index, upper + next_index, upper + index))

    top = offset + (len(breakpoints) - 1) * resolution
    cap = len(vertices)
    vertices.append((x + width * 0.14, y, base + height * (1.05 if cliff else 1.0)))
    colors.append((1.02, 0.98, 0.94))
    for index in range(resolution):
        faces.append((top + index, top + (index + 1) % resolution, cap))


def append_canyon_arch(vertices: list, faces: list, colors: list, y_center: float, rng: random.Random):
    """Build a dramatic natural sandstone canyon gateway arch spanning the upstream exploration road.

    Placed at Blender y = -19.5 (Three.js z = +19.5), completely behind the Scene 1.1 arrival camera
    (z <= +8.8), with piers synced to desertColliders.ts (x = -6.4 and x = +6.8) and soffit > 8.0 m.
    """
    n_span = 19
    n_ring = 12
    offset = len(vertices)
    base_z = terrain_height(0.0, y_center)
    for i in range(n_span):
        t = i / (n_span - 1)  # 0 (west pier) -> 1 (east pier)
        ang = math.pi * (1.0 - t)
        cx = 0.2 + math.cos(ang) * 6.6
        # High natural parabolic arch: base buried at -0.5, crown center at +9.4 m (soffit > 8.1 m!)
        cz = base_z - 0.4 + math.sin(ang) * 9.8
        cy = y_center + math.sin(t * math.pi) * 0.85
        # Thicker piers at base, tapered weathered stone span overhead
        arch_thick = 1.65 - 0.58 * math.sin(ang)
        arch_depth = 1.75 - 0.35 * math.sin(ang)

        # The angle decreases from pi to zero. The tangent rises at the west
        # pier and descends at the east one, keeping every ring facing outward.
        tx = math.sin(ang) * 6.6
        tz = -math.cos(ang) * 9.8
        t_len = max(1e-5, math.hypot(tx, tz))
        # Normal perpendicular to arch spine in X-Z plane
        nx, nz = -tz / t_len, tx / t_len

        for j in range(n_ring):
            theta = TAU * j / n_ring
            rough = 1.0 + 0.11 * math.sin(theta * 3 + i * 0.9) + rng.uniform(-0.04, 0.04)
            r_in = math.cos(theta) * arch_thick * rough
            r_y = math.sin(theta) * arch_depth * rough
            px = cx + nx * r_in
            py = cy + r_y
            pz = cz + nz * r_in
            vertices.append((px, py, pz))
            shade = 0.16 * (1.0 - smoothstep(0.0, 4.0, pz - base_z))
            colors.append((0.99 - shade, 0.95 - shade, 0.91 - shade))

    for i in range(n_span - 1):
        row = offset + i * n_ring
        nxt = row + n_ring
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            faces.append((row + j, nxt + j, nxt + jn, row + jn))


def build_outcrops(mats: dict[str, bpy.types.Material]) -> bpy.types.Object:
    rng = random.Random(7059)
    vertices, faces, colors = [], [], []

    # Continuous western sandstone escarpment (cliffs[1] at (-13.3, 11.6) satisfies sampleSandstone!)
    cliffs = (
        (-15.5, -28.0, 5.8, 7.2, 11.2, 0.14),
        (-14.6, -15.5, 5.4, 6.8, 10.6, -0.18),
        (-15.3, 2.0, 5.9, 7.4, 9.8, -0.07),
        (-13.3, 11.6, 4.4, 6.5, 11.9, 0.23),   # Peak inside Three.js x in (-16,-11), z in (-14,-9)
        (-15.4, 20.5, 7.1, 5.9, 9.5, -0.29),
        (-19.4, 29.0, 6.5, 7.1, 14.0, 0.06),
        (-16.8, 41.3, 5.3, 7.1, 10.1, -0.22),
        (-18.8, 53.0, 5.4, 5.8, 7.8, 0.55),
        (-27.4, 65.2, 8.6, 8.2, 12.0, 0.09),
        (-33.6, 76.1, 8.0, 7.6, 12.5, -0.35),
    )
    # Eastern canyon wall & recessed lay-by alcove backdrop (kept east of x >= +11.5)
    east_cliffs = (
        (15.2, -27.5, 5.8, 6.8, 10.5, -0.22),
        (14.8, -14.8, 5.2, 6.5, 9.6, 0.19),
        (15.6, -3.5, 5.4, 6.2, 8.4, -0.14),
        (15.8, 12.5, 5.8, 6.6, 8.9, 0.28),
        (18.5, 26.5, 6.4, 7.2, 8.2, -0.16),
    )
    weathered_ridges = (
        (24.1, 65.2, 8.8, 8.7, 4.8, 0.37),
        (31.7, 72.7, 11.0, 7.7, 6.0, -0.21),
        (39.4, 79.4, 12.9, 10.0, 6.6, 0.13),
    )
    # Exact boulders synchronized with ROAD_STATIC_COLLIDERS in desertColliders.ts (y_blender = -z_three)
    shoulders = (
        # Zone 1 exploration canyon boulders
        (-5.8, -25.0, 1.50, 1.80, 2.35, -0.20),
        (6.2, -24.5, 1.70, 1.90, 2.55, 0.30),
        (-6.4, -12.2, 1.50, 1.70, 2.15, -0.35),
        (6.4, -11.4, 1.60, 1.80, 2.25, 0.25),
        (-6.9, -4.8, 1.35, 1.55, 1.75, 0.18),
        (7.4, -2.2, 1.65, 1.85, 2.05, -0.40),
        # Zone 2/3 outer shoulders (kept clear of Scene 1.2 west escape lane x=-8.4..-4.3)
        (-10.5, 2.0, 1.30, 1.80, 1.45, -0.17),
        (-11.2, 8.0, 1.80, 2.10, 2.05, -0.12),
        (-10.4, 14.2, 1.40, 1.40, 1.32, 0.30),
        (-11.8, 21.8, 2.30, 2.20, 2.10, 0.06),
        (10.2, 6.1, 1.50, 2.00, 1.15, 0.30),
        (10.7, 16.8, 1.30, 2.00, 1.25, 0.79),
        (9.5, 25.9, 1.50, 1.50, 1.22, -0.23),
        (12.2, 30.7, 2.41, 2.32, 1.44, 0.27),
    )

    for dimensions in cliffs:
        append_sandstone(vertices, faces, colors, *dimensions, rng, cliff=True)
    for dimensions in east_cliffs:
        append_sandstone(vertices, faces, colors, *dimensions, rng, cliff=True)
    for dimensions in weathered_ridges:
        append_sandstone(vertices, faces, colors, *dimensions, rng, distant=True)
    for dimensions in shoulders:
        append_sandstone(vertices, faces, colors, *dimensions, rng)

    # Natural canyon gateway arch at y_blender = -19.5 (Three.js z = +19.5)
    append_canyon_arch(vertices, faces, colors, -19.5, rng)

    # Low scree & gravel along shoulders (strictly outside the 3.4 m roadbed & battle arena)
    for _ in range(165):
        y = rng.uniform(-28.0, 48.0)
        side = -1 if rng.random() < 0.6 else 1
        x = trail_center(y) + side * rng.uniform(3.4, 13.5)
        # Keep Scene 1.2 west escape lane smooth
        if -2.5 <= y <= 17.5 and -8.8 <= x <= -4.8:
            continue
        size = rng.uniform(0.06, 0.22) if abs(x) < 7.8 else rng.uniform(0.14, 0.52)
        append_sandstone(
            vertices,
            faces,
            colors,
            x,
            y,
            size,
            size * rng.uniform(0.55, 1.5),
            size * rng.uniform(0.32, 0.68),
            rng.uniform(0, TAU),
            rng,
        )

    mesh = bpy.data.meshes.new("SandstoneOutcrops")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("SandstoneOutcrops", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mats["rock"])
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.set_sharp_from_angle(angle=math.radians(34.0))

    # Triplanar-style sedimentary UVs: horizontal beds follow world Z cleanly across every cliff/boulder
    uv_layer = mesh.uv_layers.new(name="UVMap")
    uvs = []
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            uvs.extend(((v.x + v.y) * 0.14, v.z * 0.18))
    uv_layer.data.foreach_set("uv", uvs)

    attr = mesh.color_attributes.new(name="ReliefColor", type="FLOAT_COLOR", domain="POINT")
    mesh.color_attributes.active_color = attr
    attr.data.foreach_set("color", [c for rgb in colors for c in (*rgb, 1.0)])
    return obj


# ---------------------------------------------------------------------------
# Narrative Props: Bala Milestone, Caravan Post & Arid Desert Vegetation
# ---------------------------------------------------------------------------

def _add_prism(
    verts: list,
    faces: list,
    mat_indices: list,
    mat_idx: int,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    yaw: float = 0.0,
    taper: float = 1.0,
):
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    c, s = math.cos(yaw), math.sin(yaw)
    base = len(verts)
    for k, (lx, ly, lz) in enumerate(
        (
            (-hx, -hy, -hz),
            (hx, -hy, -hz),
            (hx, hy, -hz),
            (-hx, hy, -hz),
            (-hx * taper, -hy * taper, hz),
            (hx * taper, -hy * taper, hz),
            (hx * taper, hy * taper, hz),
            (-hx * taper, hy * taper, hz),
        )
    ):
        wx = cx + lx * c - ly * s
        wy = cy + lx * s + ly * c
        verts.append((wx, wy, cz + lz))
    for quad in (
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ):
        faces.append(tuple(base + idx for idx in quad))
        mat_indices.append(mat_idx)


def _add_cylinder(
    verts: list,
    faces: list,
    mat_indices: list,
    mat_idx: int,
    bottom: tuple[float, float, float],
    top: tuple[float, float, float],
    r_bot: float,
    r_top: float,
    sides: int = 10,
):
    bx, by, bz = bottom
    tx, ty, tz = top
    dx, dy, dz = tx - bx, ty - by, tz - bz
    length = max(1e-5, math.sqrt(dx * dx + dy * dy + dz * dz))
    ax, ay, az = dx / length, dy / length, dz / length
    ref = (1.0, 0.0, 0.0) if abs(az) > 0.9 else (0.0, 0.0, 1.0)
    # u_vec = normalize(cross(axis, ref))
    ux = ay * ref[2] - az * ref[1]
    uy = az * ref[0] - ax * ref[2]
    uz = ax * ref[1] - ay * ref[0]
    ul = max(1e-5, math.sqrt(ux * ux + uy * uy + uz * uz))
    ux, uy, uz = ux / ul, uy / ul, uz / ul
    vx = ay * uz - az * uy
    vy = az * ux - ax * uz
    vz = ax * uy - ay * ux

    base = len(verts)
    for i in range(sides):
        ang = TAU * i / sides
        ca, sa = math.cos(ang), math.sin(ang)
        verts.append((bx + r_bot * (ca * ux + sa * vx), by + r_bot * (ca * uy + sa * vy), bz + r_bot * (ca * uz + sa * vz)))
    for i in range(sides):
        ang = TAU * i / sides
        ca, sa = math.cos(ang), math.sin(ang)
        verts.append((tx + r_top * (ca * ux + sa * vx), ty + r_top * (ca * uy + sa * vy), tz + r_top * (ca * uz + sa * vz)))
    top_cap = len(verts)
    verts.append((tx, ty, tz))

    for i in range(sides):
        inext = (i + 1) % sides
        faces.append((base + i, base + inext, base + sides + inext, base + sides + i))
        mat_indices.append(mat_idx)
        faces.append((base + sides + i, base + sides + inext, top_cap))
        mat_indices.append(mat_idx)


def build_bala_milestone(mats: dict[str, bpy.types.Material]) -> bpy.types.Object:
    """Carved sandstone milestone of Bala at (-3.15, -6.5) [Three.js (-3.15, +6.5)]."""
    x, y = -3.15, -6.5
    z0 = terrain_height(x, y) - 0.05
    yaw = -0.25
    verts, faces, mat_idx = [], [], []

    # Stepped plinth
    _add_prism(verts, faces, mat_idx, 0, (x, y, z0 + 0.11), (0.72, 0.56, 0.22), yaw=yaw, taper=0.92)
    # Main carved stele shaft
    _add_prism(verts, faces, mat_idx, 0, (x, y, z0 + 0.62), (0.50, 0.34, 0.84), yaw=yaw, taper=0.86)
    # Pointed Islamic cap / crown finial
    _add_prism(verts, faces, mat_idx, 0, (x, y, z0 + 1.14), (0.44, 0.30, 0.22), yaw=yaw, taper=0.22)
    # Brass directional inscription plaque on road-facing side (+X)
    px = x + math.cos(yaw) * 0.22
    py = y + math.sin(yaw) * 0.22
    _add_prism(verts, faces, mat_idx, 1, (px, py, z0 + 0.72), (0.04, 0.22, 0.34), yaw=yaw, taper=0.96)

    mesh = bpy.data.meshes.new("BalaMilestone")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("BalaMilestone", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mats["milestone_stone"])
    mesh.materials.append(mats["milestone_brass"])
    mesh.polygons.foreach_set("material_index", mat_idx)
    mesh.polygons.foreach_set("use_smooth", [False] * len(mesh.polygons))
    return obj


def build_caravan_post(mats: dict[str, bpy.types.Material]) -> bpy.types.Object:
    """Weathered caravan tethering post at (4.35, +8.1) [Three.js (4.35, -8.1)]."""
    x, y = 4.35, 8.1
    z0 = terrain_height(x, y) - 0.06
    verts, faces, mat_idx = [], [], []

    # Slightly leaning timber post
    _add_cylinder(verts, faces, mat_idx, 0, (x, y, z0), (x + 0.04, y - 0.03, z0 + 1.06), 0.075, 0.058, sides=9)
    # Iron hitching ring near top
    ring_segs = 12
    rx_c, ry_c, rz_c = x - 0.05, y - 0.02, z0 + 0.84
    for i in range(ring_segs):
        a0 = TAU * i / ring_segs
        a1 = TAU * (i + 1) / ring_segs
        p0 = (rx_c, ry_c + math.cos(a0) * 0.055, rz_c + math.sin(a0) * 0.055)
        p1 = (rx_c, ry_c + math.cos(a1) * 0.055, rz_c + math.sin(a1) * 0.055)
        _add_cylinder(verts, faces, mat_idx, 1, p0, p1, 0.011, 0.011, sides=6)
    # Rope wraps around upper post
    for wrap in range(3):
        wz = z0 + 0.72 + wrap * 0.032
        _add_cylinder(verts, faces, mat_idx, 2, (x + 0.025, y - 0.02, wz), (x + 0.028, y - 0.02, wz + 0.026), 0.078, 0.078, sides=10)

    mesh = bpy.data.meshes.new("CaravanPost")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("CaravanPost", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mats["wood"])
    mesh.materials.append(mats["iron"])
    mesh.materials.append(mats["rope"])
    mesh.polygons.foreach_set("material_index", mat_idx)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    return obj


def _append_desert_acacia(
    verts: list,
    faces: list,
    mat_indices: list,
    x: float,
    y: float,
    scale: float,
    rng: random.Random,
):
    """Low-poly stylized wind-pruned desert acacia (bark=mat 2, canopy=mat 3)."""
    z0 = terrain_height(x, y) - 0.08
    lean_x = rng.uniform(-0.22, 0.22) * scale
    lean_y = rng.uniform(-0.18, 0.18) * scale
    trunk_top = (x + lean_x, y + lean_y, z0 + 1.85 * scale)
    _add_cylinder(verts, faces, mat_indices, 2, (x, y, z0), trunk_top, 0.16 * scale, 0.075 * scale, sides=8)

    # 4 splayed boughs + flat umbrella desert acacia canopy pads
    for b in range(4):
        ang = TAU * b / 4.0 + rng.uniform(-0.35, 0.35)
        reach = rng.uniform(0.95, 1.45) * scale
        bz = trunk_top[2] + rng.uniform(0.55, 0.92) * scale
        bx = trunk_top[0] + math.cos(ang) * reach
        by = trunk_top[1] + math.sin(ang) * reach
        _add_cylinder(verts, faces, mat_indices, 2, trunk_top, (bx, by, bz), 0.062 * scale, 0.022 * scale, sides=6)

        # Stylized cel-friendly faceted foliage cluster (flat-topped acacia umbrella)
        pad_r = rng.uniform(0.72, 1.05) * scale
        pad_h = rng.uniform(0.26, 0.38) * scale
        _add_cylinder(
            verts,
            faces,
            mat_indices,
            3,
            (bx, by, bz - pad_h * 0.35),
            (bx, by, bz + pad_h * 0.55),
            pad_r * 0.78,
            pad_r,
            sides=9,
        )
        _add_cylinder(
            verts,
            faces,
            mat_indices,
            3,
            (bx, by, bz + pad_h * 0.55),
            (bx, by, bz + pad_h * 0.85),
            pad_r,
            pad_r * 0.45,
            sides=9,
        )


def _append_grass_tuft(
    verts: list,
    faces: list,
    mat_indices: list,
    mat_idx: int,
    x: float,
    y: float,
    scale: float,
    rng: random.Random,
):
    z0 = terrain_height(x, y) - 0.03
    n_blades = 7 if mat_idx == 1 else 9
    for i in range(n_blades):
        ang = TAU * i / n_blades + rng.uniform(-0.25, 0.25)
        h = rng.uniform(0.24, 0.50) * scale
        spread = rng.uniform(0.16, 0.34) * scale
        w = rng.uniform(0.035, 0.065) * scale
        ca, sa = math.cos(ang), math.sin(ang)
        px, py = -sa * w, ca * w
        base = len(verts)
        verts.extend(
            (
                (x - px, y - py, z0),
                (x + px, y + py, z0),
                (x + ca * spread * 0.55 + px * 0.65, y + sa * spread * 0.55 + py * 0.65, z0 + h * 0.58),
                (x + ca * spread * 0.55 - px * 0.65, y + sa * spread * 0.55 - py * 0.65, z0 + h * 0.58),
                (x + ca * spread, y + sa * spread, z0 + h),
            )
        )
        faces.append((base, base + 1, base + 2, base + 3))
        mat_indices.append(mat_idx)
        faces.append((base + 3, base + 2, base + 4))
        mat_indices.append(mat_idx)


def build_desert_vegetation(mats: dict[str, bpy.types.Material]) -> bpy.types.Object:
    """Place grounded desert scrub & arid grass tufts cleanly on open sand shoulders (zero cliff clipping)."""
    rng = random.Random(4091)
    verts, faces, mat_idx = [], [], []

    # Grounded multi-tuft woody desert bushes along open sandy shelves (never embedded in cliff faces)
    bush_spots = (
        (-5.25, 11.4, 1.35),
        (-4.85, 8.95, 1.25),
        (-3.65, -6.10, 1.15),
        (4.70, 8.50, 1.05),
        (5.15, -10.8, 1.20),
        (-5.05, -11.4, 1.25),
        (-4.80, -21.2, 1.35),
        (5.05, -21.8, 1.30),
        (-6.20, 22.8, 1.35),
        (6.80, 21.5, 1.25),
    )
    for bx, by, bscale in bush_spots:
        # Cluster 3 overlapping sage/golden-grass tufts with short woody twigs at base
        _append_grass_tuft(verts, faces, mat_idx, 0, bx, by, bscale, rng)
        _append_grass_tuft(verts, faces, mat_idx, 1, bx + 0.16, by - 0.12, bscale * 0.82, rng)
        _append_grass_tuft(verts, faces, mat_idx, 0, bx - 0.14, by + 0.15, bscale * 0.76, rng)

    for _ in range(74):
        y = rng.uniform(-27.0, 34.0)
        side = -1 if rng.random() < 0.5 else 1
        x = trail_center(y) + side * rng.uniform(3.3, 8.2)
        # Keep battle arena, central sightline, and Scene 1.2 west escape lane clear
        if -2.5 <= y <= 17.5 and -8.8 <= x <= -4.8:
            continue
        if 1.0 <= y <= 8.0 and abs(x) < 4.5:
            continue
        m_id = 0 if rng.random() < 0.48 else 1
        _append_grass_tuft(verts, faces, mat_idx, m_id, x, y, rng.uniform(0.62, 1.24), rng)

    mesh = bpy.data.meshes.new("DesertVegetation")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("DesertVegetation", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mats["shrub"])   # 0
    mesh.materials.append(mats["grass"])   # 1
    mesh.materials.append(mats["bark"])    # 2
    mesh.materials.append(mats["canopy"])  # 3
    mesh.polygons.foreach_set("material_index", mat_idx)
    mesh.polygons.foreach_set("use_smooth", [False] * len(mesh.polygons))
    return obj


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = build_environment_materials()
    build_ground(mats)
    build_outcrops(mats)
    build_bala_milestone(mats)
    build_caravan_post(mats)
    build_desert_vegetation(mats)

    out_path = ROOT / "public" / "models" / "bala-road.glb"
    res = bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_yup=True,
        export_animations=False,
    )
    if "FINISHED" not in res:
        raise RuntimeError(f"Failed to export {out_path}")

    # Re-import check to confirm packed 1024px textures and required meshes
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(out_path))
    objs = sorted(o.name for o in bpy.context.scene.objects if o.type == "MESH")
    imgs = sorted((img.name, tuple(img.size)) for img in bpy.data.images)
    print(
        f"[build_bala_road] Exported {out_path.name} ({out_path.stat().st_size / 1024:.1f} KiB), "
        f"meshes={objs}, images={imgs}",
        flush=True,
    )


if __name__ == "__main__":
    main()
