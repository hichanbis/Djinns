"""Export the opening stretch of the road to Bala.

Run with Blender in background mode. Blender +Y runs toward Bala and exports
as -Z in the game. WalkableGround is also the collision surface.
"""

import math
import random
from pathlib import Path

import bpy


ROOT = Path(__file__).resolve().parents[2]
TAU = math.tau


def color(hex_rgb):
    channels = [int(hex_rgb[index:index + 2], 16) / 255 for index in (0, 2, 4)]
    return tuple(
        channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
        for channel in channels
    )


def mix(first, second, weight):
    return tuple(start + (end - start) * weight for start, end in zip(first, second))


def smoothstep(start, end, value):
    t = min(1.0, max(0.0, (value - start) / (end - start)))
    return t * t * (3.0 - 2.0 * t)


def trail_center(y):
    return 0.8 * math.sin((y - 5) * 0.16) + 2.5 * smoothstep(13, 43, y)


def terrain_height(x, y):
    distance = abs(x - trail_center(y))
    undulation = 0.14 * math.sin(y * 0.42) + 0.11 * math.sin(x * 0.59 + y * 0.21)
    wind = 0.64 + 0.29 * math.sin(y * 0.15 - x * 0.075)
    right_dune = 7.5 * smoothstep(5, 24, x) * (1 - smoothstep(28, 57, x)) * wind
    left_shelf = 1.4 * smoothstep(6, 18, -x) * (0.8 + 0.2 * math.cos(y * 0.31))
    horizon_basin = 0.3 + 0.7 * smoothstep(7, 42, distance)
    outer_dunes = 9.5 * horizon_basin * smoothstep(25, 82, math.hypot(x, y)) * (
        0.63 + 0.35 * math.cos(x * 0.11 - y * 0.17)
    )
    wind_ripples = math.sin(x * 1.55 - y * 2.4 + 0.9 * math.sin(y * 0.41 + x * 0.24))
    sand_ridges = 0.035 * wind_ripples * smoothstep(1.5, 7, distance)
    crest = 1.2 * smoothstep(16, 23, y) * (1 - smoothstep(26, 36, y))
    crest *= 1 - smoothstep(4, 18, distance)
    return undulation + right_dune + left_shelf + outer_dunes + sand_ridges + crest


PATH_LIGHT = color("e0bc93")
PATH_DARK = color("bf956e")
DUNE_LIGHT = color("d5a270")
DUNE_DARK = color("ac7049")
ROCK_LIGHT = color("cc9565")
ROCK_DARK = color("744535")
ROCK_BANDS = tuple(color(tone) for tone in (
    "9d664c", "a47556", "b67d57", "cf9d6d", "a4664b", "c08c62", "d7a977", "b5825b",
))


def terrain_color(x, y, z):
    distance = abs(x - trail_center(y))
    dust = 0.48 + 0.17 * math.sin(x * 4.7 - y * 2.2) + 0.15 * math.cos(x * 1.7 + y * 3.1)
    dust += 0.13 * math.sin(x * 6.2 + y * 3.5) * math.cos(y * 5.2 - x * 1.3)
    drift = 0.55 + 0.17 * math.sin(x * 0.45 + y * 0.64) + 0.12 * math.cos(y * 0.61)
    path = mix(PATH_DARK, PATH_LIGHT, dust)
    sand = mix(DUNE_DARK, DUNE_LIGHT, 0.35 * dust + 0.65 * drift)
    color_at_point = mix(path, sand, smoothstep(1.1, 3.2, distance + 0.28 * math.sin(1.3 * y)))
    outcrop_shadow = (1 - smoothstep(-11, -6.5, x)) * (1 - smoothstep(25, 45, abs(y)))
    return mix(color_at_point, ROCK_DARK, outcrop_shadow * 0.22 * (1 - smoothstep(1.6, 3.5, z)))


def add_mesh(name, vertices, faces, colors, sharp_angle=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    material = bpy.data.materials.get("Couleur du relief")
    if material is None:
        material = bpy.data.materials.new("Couleur du relief")
        material.use_nodes = True
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Roughness"].default_value = 1.0
        tint = material.node_tree.nodes.new("ShaderNodeVertexColor")
        tint.layer_name = "ReliefColor"
        material.node_tree.links.new(tint.outputs["Color"], shader.inputs["Base Color"])

    mesh.materials.append(material)
    attribute = mesh.color_attributes.new(name="ReliefColor", type="FLOAT_COLOR", domain="POINT")
    mesh.color_attributes.active_color = attribute
    attribute.data.foreach_set("color", [channel for rgb in colors for channel in (*rgb, 1.0)])
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if sharp_angle is not None:
        mesh.set_sharp_from_angle(angle=math.radians(sharp_angle))
    return obj


def build_ground():
    # Keep the denser tessellation at eye level, around the path and its shoulders.
    xs = [*range(-84, -20, 3), *[value / 2 for value in range(-39, 43)], *range(24, 85, 3)]
    ys = [*range(-26, -9, 2), *[value / 2 for value in range(-18, 77)], *range(40, 116, 3)]
    vertices = [(x, y, terrain_height(x, y)) for y in ys for x in xs]
    stride = len(xs)
    faces = []
    for row in range(len(ys) - 1):
        for col in range(stride - 1):
            corner = row * stride + col
            faces.append((corner, corner + 1, corner + stride + 1, corner + stride))
    return add_mesh("WalkableGround", vertices, faces, [terrain_color(*point) for point in vertices])


def cliff_profile(rng):
    """Alternate thin shale ledges and broad sandstone beds along the same wall."""
    profile = [(-0.15, 1.10, 0.1), (0.03, 1.04, 0.15), (0.12, 0.98, 0.36)]
    thicknesses = [rng.uniform(0.65, 1.6) for _ in range(7)]
    height = 0.12
    for thickness in thicknesses:
        next_height = height + 0.83 * thickness / sum(thicknesses)
        spread = 1.03 - 0.20 * height + rng.uniform(-0.025, 0.025)
        retreat = rng.uniform(0.015, 0.055)
        bed_height = next_height - height
        profile.extend((
            (height + bed_height * 0.08, spread - retreat, 0.08),
            (height + bed_height * 0.32, spread - retreat * 0.4, 0.42),
            (height + bed_height * 0.75, spread, 0.58),
            (height + bed_height * 0.93, spread + 0.009, 0.69),
            (next_height, spread - retreat * 0.5, 0.27),
        ))
        height = next_height
    profile.extend(((1.00, 0.66, 0.64), (1.025, 0.42, 0.72)))
    return profile


def append_sandstone(
    vertices, faces, colors, x, y, width, depth, height, bearing, rng, cliff=False, distant=False,
):
    """Make a continuous fractured wall, with undercuts and a broken cap."""
    resolution = 33 if cliff else 9
    seam_phase = rng.uniform(0, TAU)
    breakpoints = cliff_profile(rng) if cliff else (
        (-0.31, 0.64, 0.0), (0.06, 0.96, 0.24), (0.43, 0.92, 0.64),
        (0.78, 0.62, 0.65), (1.0, 0.30, 0.52),
    )
    if distant:
        resolution = 25
        breakpoints = (
            (-0.44, 1.14, 0.2), (-0.08, 1.06, 0.32), (0.17, 0.92, 0.53),
            (0.39, 0.86, 0.58), (0.64, 0.76, 0.47), (0.79, 0.68, 0.65),
            (0.94, 0.54, 0.62), (1.0, 0.34, 0.68),
        )
    angular_profiles = []
    for index in range(resolution):
        theta = TAU * index / resolution + rng.uniform(-0.045, 0.045)
        fracture = 0.11 * math.sin(theta * 3 + seam_phase)
        fracture += 0.052 * math.sin(theta * 7 - seam_phase)
        fracture += rng.uniform(-0.033, 0.056) if cliff else rng.uniform(-0.11, 0.11)
        angular_profiles.append((theta, fracture, rng.uniform(-0.09, 0.1)))

    offset = len(vertices)
    base = terrain_height(x, y) - 0.04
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
            xx = x + math.cos(bearing) * u - math.sin(bearing) * v + rise * width * 0.18
            yy = y + math.sin(bearing) * u + math.cos(bearing) * v
            twist = (
                0.021 * math.sin(theta * 3 + seam_phase)
                + 0.012 * math.sin(theta * 6 + rise * 13 + seam_phase)
                + 0.03 * chip
            ) * height
            zz = base + rise * height + twist + height * 0.055 * math.sin(theta + seam_phase)
            if row == 0:
                zz = min(zz, terrain_height(xx, yy) - 0.12)
            vertices.append((xx, yy, zz))

            band = ROCK_BANDS[(3 + row // 5) % len(ROCK_BANDS)] if cliff else ROCK_BANDS[2]
            tinted = mix(band, ROCK_LIGHT, bed_tint + chip)
            shade = (1 - smoothstep(0.0, 0.36, rise)) * 0.4
            shade += max(0, math.cos(theta * 4 + seam_phase + rise)) * 0.075
            shade += (1 - bed_tint) * 0.17
            colors.append(mix(tinted, ROCK_DARK, shade))

    for row in range(len(breakpoints) - 1):
        lower = offset + row * resolution
        upper = lower + resolution
        for index in range(resolution):
            next_index = (index + 1) % resolution
            faces.append((lower + index, lower + next_index, upper + next_index, upper + index))

    top = offset + (len(breakpoints) - 1) * resolution
    cap = len(vertices)
    vertices.append((x + width * 0.18, y, base + height * (1.06 if cliff else 1.0)))
    colors.append(mix(ROCK_LIGHT, ROCK_BANDS[-2], 0.5))
    for index in range(resolution):
        faces.append((top + index, top + (index + 1) % resolution, cap))


def build_outcrops():
    rng = random.Random(7059)
    vertices, faces, colors = [], [], []
    # Composed as one continuous escarpment on the left, broken by gullies and talus.
    cliffs = (
        (-15.3, 2.0, 5.9, 7.4, 9.8, -0.07),
        (-13.3, 11.6, 4.4, 6.5, 11.9, 0.23),
        (-15.4, 20.5, 7.1, 5.9, 9.5, -0.29),
        (-19.4, 29.0, 6.5, 7.1, 14.0, 0.06),
        (-16.8, 41.3, 5.3, 7.1, 10.1, -0.22),
        (-18.8, 53.0, 5.4, 5.8, 7.8, 0.55),
        (-27.4, 65.2, 8.6, 8.2, 12.0, 0.09),
        (-33.6, 76.1, 8.0, 7.6, 12.5, -0.35),
    )
    weathered_ridges = (
        (24.1, 65.2, 8.8, 8.7, 4.8, 0.37),
        (31.7, 72.7, 11.0, 7.7, 6.0, -0.21),
        (39.4, 79.4, 12.9, 10.0, 6.6, 0.13),
    )
    shoulders = (
        (-9.8, 1.9, 1.24, 2.12, 1.23, -0.17),
        (-10.9, 8.0, 1.90, 2.28, 2.0, -0.12),
        (-9.7, 14.2, 1.38, 1.35, 1.22, 0.30),
        (-11.6, 21.8, 2.42, 2.37, 2.05, 0.06),
        (-12.7, 27.1, 2.05, 1.86, 2.30, -0.62),
        (9.9, 6.1, 1.51, 2.04, 0.90, 0.30),
        (10.7, 16.8, 1.30, 2.08, 1.12, 0.79),
        (9.2, 25.9, 1.53, 1.48, 1.16, -0.23),
        (12.2, 30.7, 2.41, 2.32, 1.44, 0.27),
    )
    for dimensions in cliffs:
        append_sandstone(vertices, faces, colors, *dimensions, rng, cliff=True)
    for dimensions in weathered_ridges:
        append_sandstone(vertices, faces, colors, *dimensions, rng, distant=True)
    for dimensions in shoulders:
        append_sandstone(vertices, faces, colors, *dimensions, rng)

    # Talus rolls down from both shoulders. Only chips and gravel cross the footpath.
    for _ in range(148):
        y = rng.uniform(-3.0, 45.0)
        side = -1 if rng.random() < 0.65 else 1
        x = trail_center(y) + side * rng.uniform(1.6, 13.0)
        size = rng.uniform(0.045, 0.2) if abs(x) < 7.8 else rng.uniform(0.12, 0.55)
        append_sandstone(
            vertices, faces, colors, x, y, size, size * rng.uniform(0.52, 1.6),
            size * rng.uniform(0.36, 0.77), rng.uniform(0, TAU), rng,
        )
    return add_mesh("SandstoneOutcrops", vertices, faces, colors, sharp_angle=31)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_ground()
    build_outcrops()
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public" / "models" / "bala-road.glb"),
        export_format="GLB",
        export_yup=True,
        export_animations=False,
    )


if __name__ == "__main__":
    main()
