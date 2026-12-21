"""Build Bala dromedary rig with cel-friendly tack, caravan packs, and baked crouch clips.

Idempotent on sources/3d/bala-camel.blend (default) or on the original CC0 Grab3D GLB.
Preserves packed Normal and Metallic/Roughness maps on the dromedary skin and exports:
  - public/models/bala-camel.glb (clips: Idle, Walk, Run, CrouchDown, CrouchIdle, StandUp)
  - sources/3d/bala-camel.blend

Run with Blender 5.3:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background \
        --factory-startup --disable-autoexec --python-exit-code 1 \
        --python scripts/blender/build_bala_camel.py
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE = ROOT / "sources" / "3d" / "bala-camel.blend"
SEAT = (0.0, 0.34, 2.24)
BASE_CLIPS = ("Idle", "Walk", "Run")
FPS = 30


def material(name: str, color: tuple[float, float, float], roughness: float = 0.78, metal: float = 0.0):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1.0)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    return result


def mesh_object(name: str, vertices, faces, materials, indices=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for finish in materials:
        mesh.materials.append(finish)
    for face in mesh.polygons:
        face.use_smooth = True
        if indices:
            face.material_index = indices[face.index]
    return obj


def attach(obj, armature, bone: str):
    bpy.context.view_layer.update()
    world = obj.matrix_world.copy()
    obj.parent = armature
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    obj.matrix_world = world


def surface_mesh(name: str, grid, materials, index_for=None):
    rows, columns = len(grid), len(grid[0])
    faces = []
    indices = []
    for row in range(rows - 1):
        for column in range(columns - 1):
            i = row * columns + column
            faces.append((i, i + 1, i + columns + 1, i + columns))
            indices.append(index_for(row, column) if index_for else 0)
    return mesh_object(name, [point for row in grid for point in row], faces, materials, indices)


def pipe(name: str, points, radius: float, finish, *, axis=Vector((0, 0, 1)), closed: bool = False):
    points = list(map(Vector, points))
    circumference = 8
    vertices = []
    faces = []
    for i, point in enumerate(points):
        previous = points[i - 1] if i > 0 or closed else point
        next_point = points[(i + 1) % len(points)] if i + 1 < len(points) or closed else point
        tangent = (next_point - previous).normalized()
        normal = tangent.cross(axis)
        if normal.length_squared < 1e-6:
            normal = tangent.cross(Vector((1, 0, 0)))
        normal.normalize()
        binormal = normal.cross(tangent)
        for j in range(circumference):
            angle = j * math.tau / circumference
            vertices.append(point + radius * (math.cos(angle) * normal + math.sin(angle) * binormal))
    for i in range(len(points) if closed else len(points) - 1):
        current = i * circumference
        following = (i + 1) % len(points) * circumference
        for j in range(circumference):
            adjacent = (j + 1) % circumference
            faces.append((current + j, following + j, following + adjacent, current + adjacent))
    return mesh_object(name, vertices, faces, [finish])


def strap(name: str, points, width: float, finish, across):
    width_axis = Vector(across).normalized() * width / 2.0
    grid = [[Vector(point) - width_axis, Vector(point) + width_axis] for point in points]
    return surface_mesh(name, grid, [finish])


def rounded_box_mesh(
    name: str,
    center: tuple[float, float, float],
    half_extents: tuple[float, float, float],
    finish,
    *,
    yaw: float = 0.0,
    roll: float = 0.0,
    segments: int = 12,
    rings: int = 8,
):
    """Create a stuffed leather/canvas pouch or rolled pack via superellipsoid loft."""
    cx, cy, cz = center
    hx, hy, hz = half_extents
    rot = Euler((0.0, roll, yaw), "XYZ").to_matrix()
    vertices = []
    faces = []
    for r in range(rings + 1):
        phi = -math.pi * 0.5 + math.pi * (r / rings)
        cphi = math.cos(phi)
        sphi = math.sin(phi)
        # Soft pillowed superellipsoid shaping
        z_local = math.copysign(abs(sphi) ** 0.72, sphi) * hz
        rad = abs(cphi) ** 0.72
        for s in range(segments):
            theta = math.tau * s / segments
            ct, st = math.cos(theta), math.sin(theta)
            x_local = math.copysign(abs(ct) ** 0.72, ct) * hx * rad
            y_local = math.copysign(abs(st) ** 0.72, st) * hy * rad
            p = Vector((cx, cy, cz)) + rot @ Vector((x_local, y_local, z_local))
            vertices.append(p)
    for r in range(rings):
        row = r * segments
        nxt = (r + 1) * segments
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append((row + s, row + sn, nxt + sn, nxt + s))
    return mesh_object(name, vertices, faces, [finish])


def section_point(surface: BVHTree, y: float, height: float, angle: float, clearance: float) -> Vector:
    direction = Vector((math.sin(angle), 0.0, math.cos(angle)))
    center = Vector((0.0, y, height))
    contact, _normal, _face, _depth = surface.ray_cast(center, direction)
    if contact is None:
        contact, _normal, _face, _depth = surface.ray_cast(center + direction, -direction)
    if contact is None:
        contact, _normal, _face, _depth = surface.find_nearest(center + direction * 0.22)
    return contact + direction * clearance


def bind_drape(obj, armature, body, surface: BVHTree):
    vertex_groups = [obj.vertex_groups.new(name=group.name) for group in body.vertex_groups]
    axes = tuple(Vector(axis) for axis in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
    for vertex in obj.data.vertices:
        contact, _normal, polygon, _distance = surface.find_nearest(vertex.co)
        triangle = [body.data.vertices[index] for index in body.data.polygons[polygon].vertices[:3]]
        coefficients = barycentric_transform(contact, *(corner.co for corner in triangle), *axes)
        influences = {}
        for corner, coefficient in zip(triangle, coefficients):
            for influence in corner.groups:
                index = influence.group
                weight = max(0.0, coefficient) * influence.weight
                influences[index] = influences.get(index, 0.0) + weight
        strongest = sorted(influences.items(), key=lambda pair: pair[1], reverse=True)[:4]
        weight_sum = sum(weight for _group, weight in strongest)
        if weight_sum == 0:
            raise ValueError(f"Saddle vertex {vertex.index} has no body weights")
        for group, weight in strongest:
            vertex_groups[group].add([vertex.index], weight / weight_sum, "REPLACE")
    obj.parent = armature
    obj.modifiers.new("Follow dromedary skin", "ARMATURE").object = armature


def fit_drape(surface: BVHTree, finishes):
    grid = []
    for row in range(13):
        progression = row / 12.0
        y = -0.17 + progression * 1.06
        longitudinal = math.sin(math.pi * progression)
        spread = math.radians(103 + 15 * longitudinal)
        ring = []
        for column in range(25):
            angle = (column / 12.0 - 1.0) * spread
            small_folds = 0.007 * math.sin(progression * 22 + angle * 3) * abs(math.sin(angle))
            ring.append(section_point(surface, y, 1.48, angle, 0.038 + small_folds))
        grid.append(ring)

    def weave(row, column):
        if column in (0, 23) or row in (0, 11):
            return 2
        if column in (1, 22) or row in (2, 9):
            return 1
        return 0

    blanket = surface_mesh("Woven saddle blanket", grid, finishes, weave)
    hem = [
        *grid[0],
        *(row[-1] for row in grid[1:]),
        *list(reversed(grid[-1]))[1:],
        *(row[0] for row in reversed(grid[1:-1])),
    ]
    binding = pipe("Braided blanket edge", hem, 0.009, finishes[2], closed=True)
    return [blanket, binding]


def saddle(leather, hide, thread):
    sections = [
        (0.035, 0.12, 1.963),
        (0.12, 0.17, 2.069),
        (0.225, 0.196, 2.145),
        (0.34, 0.204, 2.205),
        (0.44, 0.197, 2.211),
        (0.54, 0.165, 2.176),
        (0.65, 0.12, 2.106),
    ]
    pad = []
    for y, width, height in sections:
        pad.append(
            [
                (math.cos(j * math.tau / 12) * width, y, height + math.sin(j * math.tau / 12) * 0.039)
                for j in range(13)
            ]
        )
    upholstered = surface_mesh("Leather saddle seat", pad, [leather])
    edge = [(x, y, z + 0.004) for x, y, z in [*(row[0] for row in pad), *(row[6] for row in reversed(pad))]]
    piping = pipe("Seat piping", edge, 0.012, thread, closed=True)
    attachments = [upholstered, piping]
    for name, y, position, span, rise in [("front", 0.14, 2.082, 0.175, 0.145), ("rear", 0.55, 2.189, 0.15, 0.108)]:
        bow = [
            (span * s, y + 0.021 * s * s, position + rise * (1 - s * s))
            for s in (i / 6 - 1 for i in range(13))
        ]
        attachments.append(pipe(f"{name.title()} saddle bow", bow, 0.038, hide, axis=Vector((0, 1, 0))))
        stitching = [(x, by - 0.025, z + 0.022) for x, by, z in bow]
        attachments.append(pipe(f"{name.title()} saddle seam", stitching, 0.008, thread, axis=Vector((0, 1, 0))))
    return attachments


def caravan_packs(armature, surface: BVHTree, bag_leather, flap_leather, canvas, cord, brass):
    """Add caravan saddlebags & capped rolled bedroll hugging the rear flanks (y >= 0.72, z <= 2.08).

    Uses BVH surface raycasts so every bag & bedroll sits flush against the dromedary flank/blanket
    with zero floating gap while preserving full double-riding clearance for Mahdi (y ~ 0.15) and
    Cassim (y ~ 0.64, legs at y ~ 0.50..0.68).
    """
    parts = []

    # Capped rolled canvas bedroll resting snugly on top of the croup behind the rear saddle bow
    croup_top = section_point(surface, 0.78, 1.56, 0.0, 0.095)
    bed_y = croup_top.y
    bed_z = min(2.04, croup_top.z)
    bedroll = rounded_box_mesh(
        "Caravan bedroll",
        (0.0, bed_y, bed_z),
        (0.245, 0.082, 0.078),
        canvas,
        segments=14,
        rings=8,
    )
    parts.append(bedroll)

    # Two leather binding straps encircling the bedroll
    for sx in (-0.13, 0.13):
        ring_pts = [
            (sx, bed_y + math.cos(a) * 0.084, bed_z + math.sin(a) * 0.080)
            for a in (math.tau * j / 14 for j in range(15))
        ]
        parts.append(
            pipe(
                f"Bedroll leather strap {'L' if sx > 0 else 'R'}",
                ring_pts,
                0.011,
                bag_leather,
                axis=Vector((1, 0, 0)),
                closed=True,
            )
        )

    # Cross-croup strap hugging the blanket to connect left and right saddlebags
    cross_pts = [section_point(surface, 0.78, 1.54, (i / 10.0 - 0.5) * math.radians(146), 0.044) for i in range(11)]
    parts.append(strap("Caravan pack leather strap", cross_pts, 0.055, bag_leather, (0, 1, 0)))

    # Left and right stuffed caravan saddlebags raycasted directly onto the camel's rear flanks
    for sign, side in ((-1, "Right"), (1, "Left")):
        flank = section_point(surface, 0.78, 1.54, sign * math.radians(74), 0.068)
        bag_center = (flank.x, flank.y, flank.z)
        bag = rounded_box_mesh(
            f"{side} caravan saddlebag",
            bag_center,
            (0.076, 0.128, 0.142),
            bag_leather,
            yaw=-sign * 0.14,
            roll=-sign * 0.18,
        )
        parts.append(bag)

        # Top flap hugging the outer upper third of the saddlebag
        flap = rounded_box_mesh(
            f"{side} saddlebag flap",
            (flank.x + sign * 0.024, flank.y, flank.z + 0.068),
            (0.048, 0.124, 0.062),
            flap_leather,
            yaw=-sign * 0.14,
            roll=-sign * 0.18,
            segments=10,
            rings=6,
        )
        parts.append(flap)

        # Brass clasp buckle flush against the outer flap face
        buckle_pts = [
            (flank.x + sign * 0.074, flank.y + math.cos(a) * 0.020, flank.z + 0.018 + math.sin(a) * 0.024)
            for a in (math.tau * j / 12 for j in range(12))
        ]
        parts.append(
            pipe(f"{side} saddlebag brass buckle", buckle_pts, 0.007, brass, axis=Vector((1, 0, 0)), closed=True)
        )

        # Tied water gourd tucked snugly behind the right saddlebag against the haunch
        if sign < 0:
            gourd_pt = section_point(surface, 0.96, 1.52, -math.radians(66), 0.055)
            canteen = rounded_box_mesh(
                "Caravan waterskin",
                (gourd_pt.x, gourd_pt.y, gourd_pt.z),
                (0.056, 0.054, 0.080),
                flap_leather,
                roll=0.18,
                segments=10,
                rings=6,
            )
            parts.append(canteen)
            neck_pts = [(gourd_pt.x + 0.006, gourd_pt.y, gourd_pt.z + 0.072), (gourd_pt.x + 0.014, gourd_pt.y, gourd_pt.z + 0.115)]
            parts.append(pipe("Waterskin neck cord", neck_pts, 0.015, cord, axis=Vector((1, 0, 0))))

    for part in parts:
        attach(part, armature, "hips")
    return parts


def halter_loop(surface: BVHTree, angles, y: float, height: float, side_radius: float, vertical_radius: float):
    points = []
    for angle in angles:
        direction = Vector((math.sin(angle), 0.0, math.cos(angle)))
        sample = Vector(
            (
                -0.019 + direction.x * side_radius,
                y + 0.021 * direction.z,
                height + direction.z * vertical_radius,
            )
        )
        contact, _normal, _face, distance = surface.find_nearest(sample, 0.062)
        points.append((contact if distance is not None else sample) + direction * 0.020)
    return points


def harness(armature, body, surface: BVHTree, leather, brass):
    torso_band = []
    for index in range(25):
        angle = math.tau * index / 24.0
        torso_band.append(section_point(surface, 0.09 + 0.055 * math.cos(angle), 1.49, angle, 0.047))
    cinch = strap("Belly girth", torso_band, 0.063, leather, (0, 1, 0))
    bind_drape(cinch, armature, body, surface)
    parts = []
    for sign, side in ((-1, "right"), (1, "left")):
        stirrup_anchor = [
            (sign * 0.18, 0.261, 2.17),
            (sign * 0.34, 0.229, 1.99),
            (sign * 0.458, 0.191, 1.91),
            (sign * 0.501, 0.17, 1.85),
        ]
        parts.append(strap(f"{side.title()} stirrup leather", stirrup_anchor, 0.045, leather, (0, 1, 0)))
        stirrup = [
            (sign * 0.501 + dx, 0.17, 1.766 + dz)
            for dx, dz in [
                (-0.074, -0.047),
                (-0.077, 0.020),
                (-0.046, 0.075),
                (0.046, 0.075),
                (0.077, 0.020),
                (0.074, -0.047),
                (0.056, -0.060),
                (-0.056, -0.060),
            ]
        ]
        parts.append(pipe(f"{side.title()} brass stirrup", stirrup, 0.012, brass, axis=Vector((0, 1, 0)), closed=True))
    for part in parts:
        attach(part, armature, "spine2")

    angles = [math.tau * index / 28.0 for index in range(29)]
    nose_band = halter_loop(surface, angles, -1.369, 1.914, 0.093, 0.105)
    headband = halter_loop(surface, angles, -1.168, 1.910, 0.139, 0.190)
    head_parts = [
        strap("Nose band", nose_band, 0.042, leather, (0, 1, 0)),
        strap("Brow and throat band", headband, 0.034, leather, (0, 1, 0)),
    ]
    for sign, side in ((-1, "right"), (1, "left")):
        nose = section_point(surface, -1.35, 1.90, sign * 1.74, 0.019)
        cheek = section_point(surface, -1.25, 1.92, sign * 1.74, 0.017)
        brow = section_point(surface, -1.116, 1.944, sign * 1.67, 0.017)
        head_parts.append(strap(f"{side.title()} cheek leather", [nose, cheek, brow], 0.027, leather, (0, 0, 1)))
        bit = [
            (nose.x + sign * 0.007, nose.y + math.sin(angle) * 0.026, nose.z + 0.026 * math.cos(angle))
            for angle in (math.tau * i / 14.0 for i in range(14))
        ]
        head_parts.append(pipe(f"{side.title()} halter ring", bit, 0.008, brass, axis=Vector((1, 0, 0)), closed=True))
        controls = [
            nose + Vector((sign * 0.015, 0.019, -0.004)),
            Vector((sign * 0.225, -0.925, 1.66)),
            Vector((sign * 0.255, -0.445, 2.19)),
            Vector((sign * 0.225, -0.118, 2.54)),
        ]
        rein_points = []
        for point in range(19):
            t = point / 18.0
            rein_points.append(
                (1 - t) ** 3 * controls[0]
                + 3 * t * (1 - t) ** 2 * controls[1]
                + 3 * t ** 2 * (1 - t) * controls[2]
                + t ** 3 * controls[3]
            )
        rein = pipe(f"{side.title()} rein", rein_points, 0.012, leather)
        head_group = rein.vertex_groups.new(name="head")
        back_group = rein.vertex_groups.new(name="spine2")
        for vertex in rein.data.vertices:
            t = (vertex.index // 8) / 18.0
            influence = 1.0 - t * t * (3.0 - 2.0 * t)
            head_group.add([vertex.index], influence, "REPLACE")
            back_group.add([vertex.index], 1.0 - influence, "REPLACE")
        rein.parent = armature
        rein.modifiers.new("Follow head and saddle", "ARMATURE").object = armature
        parts.append(rein)
    for part in head_parts:
        attach(part, armature, "head")
    return [cinch, *parts, *head_parts]


def minimize(body):
    body.data.calc_loop_triangles()
    if len(body.data.loop_triangles) > 31500:
        bpy.context.view_layer.objects.active = body
        body.select_set(True)
        reduction = body.modifiers.new("Bala runtime topology", "DECIMATE")
        reduction.ratio = min(1.0, 31000 / len(body.data.loop_triangles))
        bpy.ops.object.modifier_move_up(modifier=reduction.name)
        bpy.ops.object.modifier_apply(modifier=reduction.name)
    for texture in bpy.data.images:
        width, height = texture.size
        if max(width, height) > 1024:
            scale = 1024 / max(width, height)
            texture.scale(max(1, round(width * scale)), max(1, round(height * scale)))
            texture.pack()


def _capture_idle_frame1(armature) -> dict[str, tuple[Vector, Quaternion]]:
    """Sample Idle frame 1 pose so crouch clips blend seamlessly from standing Idle."""
    for track in armature.animation_data.nla_tracks:
        track.mute = track.name != "Idle"
    armature.animation_data.action = None
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    snapshot: dict[str, tuple[Vector, Quaternion]] = {}
    for pb in armature.pose.bones:
        pb.rotation_mode = "QUATERNION"
        snapshot[pb.name] = (pb.location.copy(), pb.rotation_quaternion.copy())
    return snapshot


def _apply_crouch_pose(
    armature,
    base_pose: dict[str, tuple[Vector, Quaternion]],
    fore_fold: float,
    hind_fold: float,
    *,
    breath: float = 0.0,
    head_yaw: float = 0.0,
    ear_flick: float = 0.0,
    tail_sway: float = 0.0,
) -> None:
    """Pose dromedary in natural two-beat sternal recumbency (barrak Z-fold).

    In Bala dromedary rig every bone's local axes are:
      +X = world +X (left), +Y = world +Z (up), +Z = world -Y (forward).
    Therefore for downward leg chains:
      +rx swings child backward (+Y world), -rx swings child forward (-Y world).
    For spine/neck/head:
      +rx pitches nose down, -rx pitches nose up.
    """
    for pb in armature.pose.bones:
        loc, quat = base_pose[pb.name]
        pb.rotation_mode = "QUATERNION"
        pb.location = loc.copy()
        pb.rotation_quaternion = quat.copy()

    def add_rot(name: str, rx_deg: float = 0.0, ry_deg: float = 0.0, rz_deg: float = 0.0):
        pb = armature.pose.bones.get(name)
        if pb is None:
            return
        delta = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_quaternion()
        pb.rotation_quaternion = (pb.rotation_quaternion @ delta).normalized()

    # Body drop: root sits at the rump; lower smoothly with hind_fold + fore_fold pitch
    avg_fold = 0.5 * (fore_fold + hind_fold)
    # Full crouch drops RiderSocket by ~0.72 m (from 2.25 m to ~1.53 m, > 0.60 m requirement)
    # while keeping knees, hocks, and pads flush on the sand (min_vert_z ~ 0.0).
    root_drop = 0.70 * hind_fold + 0.015 * fore_fold
    pitch_diff = fore_fold - hind_fold  # positive when forequarters drop ahead of hindquarters

    root_pb = armature.pose.bones["root"]
    root_pb.location.y -= root_drop
    # Slight forward shift as body settles onto folded legs
    root_pb.location.z += 0.05 * avg_fold

    # Spine & chest pitch to absorb two-beat kneel and keep saddle level at full crouch
    add_rot("root", rx_deg=12.0 * pitch_diff)
    add_rot("hips", rx_deg=-4.0 * pitch_diff + 2.0 * hind_fold)
    add_rot("spine_02", rx_deg=4.5 * pitch_diff - 1.5 * avg_fold)
    add_rot("spine2", rx_deg=2.5 * pitch_diff + 1.2 * breath)
    add_rot("spine_04", rx_deg=2.0 * pitch_diff + 1.5 * breath)
    add_rot("chest", rx_deg=-4.5 * fore_fold + 2.0 * breath)

    # Neck & head counter-balance upright and proud while kneeling
    add_rot("neck_01", rx_deg=-8.0 * avg_fold - 5.0 * pitch_diff + 1.2 * breath)
    add_rot("neck_02", rx_deg=-6.0 * avg_fold + 0.8 * breath)
    add_rot("neck1", rx_deg=3.0 * avg_fold, ry_deg=head_yaw * 0.5)
    add_rot("neck2", rx_deg=5.0 * avg_fold, ry_deg=head_yaw * 0.35)
    add_rot("head", rx_deg=7.0 * avg_fold - 1.5 * breath, ry_deg=head_yaw * 0.45)

    # Subtle ear and tail liveliness during CrouchIdle
    add_rot("head_03", rz_deg=ear_flick * 7.0)
    add_rot("head_06", rz_deg=-ear_flick * 9.0)
    add_rot("tail2", rx_deg=12.0 * hind_fold, ry_deg=tail_sway * 5.0)
    add_rot("tail3", rx_deg=8.0 * hind_fold, ry_deg=tail_sway * 7.0)

    # Front legs: Z-fold under chest (carpal knee forward/down to sand, cannon folded backward)
    for side, sign in (("L", 1.0), ("R", -1.0)):
        # Humerus swings backward and splays slightly outward to clear ribcage
        add_rot(f"frontUpr.{side}", rx_deg=40.0 * fore_fold, rz_deg=sign * 7.0 * fore_fold)
        # Forearm pitches forward so carpal knee lowers onto the sand
        add_rot(f"frontLwr.{side}", rx_deg=-86.0 * fore_fold, rz_deg=-sign * 3.0 * fore_fold)
        # Cannon folds sharply backward underneath the forearm, keeping frontFoot near sand height (~0.10..0.14 m)
        add_rot(f"frontHorselink.{side}", rx_deg=132.0 * fore_fold)
        # Pastern & pad tuck smoothly along ground
        add_rot(f"frontFoot.{side}", rx_deg=-16.0 * fore_fold)
        add_rot(f"frontToe.{side}", rx_deg=-8.0 * fore_fold)

    # Rear legs: Z-fold under haunches (thigh forward, tibia back to hock, rear cannon forward along sand)
    for side, sign in (("L", 1.0), ("R", -1.0)):
        # Thigh flexes forward & splays slightly to clear flank
        add_rot(f"rearLeg.{side}_02", rx_deg=-52.0 * hind_fold, rz_deg=sign * 8.5 * hind_fold)
        # Tibia folds backward bringing hock down to sand
        add_rot(f"rearLwr.{side}", rx_deg=96.0 * hind_fold, rz_deg=-sign * 3.5 * hind_fold)
        # Rear cannon folds forward along the sand
        add_rot(f"rearHorselink.{side}", rx_deg=-124.0 * hind_fold)
        # Rear foot & pad rest flat on sand
        add_rot(f"rearFoot.{side}", rx_deg=14.0 * hind_fold)
        add_rot(f"rearToe.{side}", rx_deg=6.0 * hind_fold)


def _set_action_bezier_auto_clamped(action, slot) -> None:
    channelbag = action.layers[0].strips[0].channelbag(slot)
    for fcurve in channelbag.fcurves:
        for kp in fcurve.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"


def _bake_crouch_clip(
    armature,
    base_pose: dict[str, tuple[Vector, Quaternion]],
    name: str,
    keyframes: list[tuple[int, float, float, dict]],
    animated_bones: tuple[str, ...],
) -> None:
    anim = armature.animation_data
    for track in anim.nla_tracks:
        track.mute = True

    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    anim.action = action
    slot = anim.action_slot
    if slot is None:
        slot = action.slots.new(id_type="OBJECT", name=armature.name)
        anim.action_slot = slot

    prev_quats: dict[str, Quaternion] = {}
    for frame, fore_fold, hind_fold, extras in keyframes:
        bpy.context.scene.frame_set(frame)
        _apply_crouch_pose(armature, base_pose, fore_fold, hind_fold, **extras)
        bpy.context.view_layer.update()

        for bone_name in animated_bones:
            pb = armature.pose.bones.get(bone_name)
            if pb is None:
                continue
            q = pb.rotation_quaternion.copy()
            if bone_name in prev_quats:
                q.make_compatible(prev_quats[bone_name])
            prev_quats[bone_name] = q
            pb.rotation_quaternion = q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=bone_name)
            if bone_name == "root":
                pb.keyframe_insert(data_path="location", frame=frame, group=bone_name)

    _set_action_bezier_auto_clamped(action, slot)
    anim.action = None
    track = anim.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, action)
    strip.action_slot = slot
    track.mute = True


def add_crouch_animations(armature, body, socket) -> None:
    """Bake CrouchDown, CrouchIdle, and StandUp NLA tracks in Blender 5.3."""
    base_pose = _capture_idle_frame1(armature)
    animated_bones = (
        "root",
        "hips",
        "spine_02",
        "spine2",
        "spine_04",
        "chest",
        "neck_01",
        "neck_02",
        "neck1",
        "neck2",
        "head",
        "head_03",
        "head_06",
        "tail2",
        "tail3",
        "frontUpr.L",
        "frontLwr.L",
        "frontHorselink.L",
        "frontFoot.L",
        "frontToe.L",
        "frontUpr.R",
        "frontLwr.R",
        "frontHorselink.R",
        "frontFoot.R",
        "frontToe.R",
        "rearLeg.L_02",
        "rearLwr.L",
        "rearHorselink.L",
        "rearFoot.L",
        "rearToe.L",
        "rearLeg.R_02",
        "rearLwr.R",
        "rearHorselink.R",
        "rearFoot.R",
        "rearToe.R",
    )

    # 1) CrouchDown: 37 frames (1.20 s at 30 fps) — natural two-beat kneel (forequarters lead slightly)
    crouch_down_keys = [
        (1, 0.00, 0.00, {}),
        (7, 0.24, 0.06, {}),
        (14, 0.62, 0.28, {}),
        (22, 0.88, 0.66, {}),
        (30, 0.98, 0.92, {}),
        (37, 1.00, 1.00, {}),
    ]
    _bake_crouch_clip(armature, base_pose, "CrouchDown", crouch_down_keys, animated_bones)

    # 2) CrouchIdle: 49 frames (1.60 s at 30 fps) — calm sternal breathing loop
    crouch_idle_keys = [
        (1, 1.00, 1.00, {"breath": 0.0, "head_yaw": 0.0, "ear_flick": 0.0, "tail_sway": 0.0}),
        (13, 1.00, 1.00, {"breath": 1.0, "head_yaw": 2.4, "ear_flick": 0.8, "tail_sway": 0.7}),
        (25, 1.00, 1.00, {"breath": 0.15, "head_yaw": 0.6, "ear_flick": -0.3, "tail_sway": 0.1}),
        (37, 1.00, 1.00, {"breath": -0.85, "head_yaw": -2.1, "ear_flick": 0.4, "tail_sway": -0.8}),
        (49, 1.00, 1.00, {"breath": 0.0, "head_yaw": 0.0, "ear_flick": 0.0, "tail_sway": 0.0}),
    ]
    _bake_crouch_clip(armature, base_pose, "CrouchIdle", crouch_idle_keys, animated_bones)

    # 3) StandUp: 37 frames (1.20 s at 30 fps) — natural camel rise (hindquarters push up first)
    stand_up_keys = [
        (1, 1.00, 1.00, {}),
        (8, 0.96, 0.78, {}),
        (16, 0.76, 0.36, {}),
        (24, 0.38, 0.12, {}),
        (31, 0.10, 0.02, {}),
        (37, 0.00, 0.00, {}),
    ]
    _bake_crouch_clip(armature, base_pose, "StandUp", stand_up_keys, animated_bones)

    # Verify RiderSocket drop and frontFoot.L ground height on CrouchDown
    for track in armature.animation_data.nla_tracks:
        track.mute = track.name != "CrouchDown"
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    saddle_rest_z = socket.matrix_world.translation.z
    hoof_rest_z = (armature.matrix_world @ armature.pose.bones["frontFoot.L"].head).z

    bpy.context.scene.frame_set(37)
    bpy.context.view_layer.update()
    saddle_crouch_z = socket.matrix_world.translation.z
    hoof_crouch_z = (armature.matrix_world @ armature.pose.bones["frontFoot.L"].head).z
    knee_crouch_z = (armature.matrix_world @ armature.pose.bones["frontHorselink.L"].head).z
    hock_crouch_z = (armature.matrix_world @ armature.pose.bones["rearHorselink.L"].head).z

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_body = body.evaluated_get(depsgraph)
    eval_mesh = eval_body.to_mesh()
    min_vert_z = min((eval_body.matrix_world @ v.co).z for v in eval_mesh.vertices)
    eval_body.to_mesh_clear()

    drop = saddle_rest_z - saddle_crouch_z
    hoof_delta = abs(hoof_crouch_z - hoof_rest_z)
    print(
        f"[build_bala_camel] CrouchDown metrics: saddle_drop={drop:.3f}m "
        f"(rest={saddle_rest_z:.3f}m -> crouch={saddle_crouch_z:.3f}m), "
        f"frontFoot.L z={hoof_crouch_z:.3f}m (|delta|={hoof_delta:.3f}m), "
        f"knee_z={knee_crouch_z:.3f}m, hock_z={hock_crouch_z:.3f}m, min_vert_z={min_vert_z:.3f}m",
        flush=True,
    )
    if drop <= 0.62:
        raise RuntimeError(f"CrouchDown saddle drop too small: {drop:.3f}m (need > 0.62m)")
    if hoof_delta >= 0.068:
        raise RuntimeError(f"CrouchDown frontFoot.L delta too large: {hoof_delta:.3f}m (need < 0.068m)")


def load_base_dromedary(source: Path):
    """Load Dromedary mesh & armature idempotently from .blend or Grab3D .glb."""
    source = source.resolve()
    if source.suffix.lower() == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(source), use_scripts=False, load_ui=False)
        armature = bpy.data.objects.get("Bala dromedary rig")
        body = bpy.data.objects.get("Dromedary")
        if armature is None or body is None:
            raise RuntimeError(f"Expected 'Bala dromedary rig' and 'Dromedary' in {source}")

        # Strip all previously generated tack/helpers so rebuild is 100% idempotent
        for obj in list(bpy.data.objects):
            if obj not in (armature, body):
                bpy.data.objects.remove(obj, do_unlink=True)

        # Keep only the 3 original base clips (Idle, Walk, Run)
        for track in list(armature.animation_data.nla_tracks):
            if track.name not in BASE_CLIPS:
                armature.animation_data.nla_tracks.remove(track)
                continue
            track.mute = True
        armature.animation_data.action = None
        for act in list(bpy.data.actions):
            if act.name not in BASE_CLIPS:
                bpy.data.actions.remove(act)

        # Purge orphan tack materials & meshes while preserving Dromedary's Material_0 & packed textures
        keep_mats = {m for m in body.data.materials if m is not None}
        for mat in list(bpy.data.materials):
            if mat not in keep_mats:
                bpy.data.materials.remove(mat)
        for mesh in list(bpy.data.meshes):
            if mesh != body.data and mesh.users == 0:
                bpy.data.meshes.remove(mesh)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(source))
        (armature,) = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
        body = bpy.data.objects["dromedary-camel"]
        armature.name = "Bala dromedary rig"
        body.name = "Dromedary"
        for track in tuple(armature.animation_data.nla_tracks):
            if track.name.lower() not in {"walk", "run", "idle"}:
                armature.animation_data.nla_tracks.remove(track)
                continue
            clean_name = track.name.capitalize()
            track.name = clean_name
            track.mute = True
            for strip in track.strips:
                strip.name = clean_name
                strip.action.name = clean_name
        armature.animation_data.action = None

    return armature, body


def previews(armature, directory: Path):
    directory.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 650
    scene.display.shading.color_type = "TEXTURE"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.show_cavity = True
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 3.78
    scene.camera = camera
    for filename, clip, frame, location in (
        ("saddle-profile", "Idle", 1, (5, -0.8, 2.2)),
        ("saddle-three-quarter", "Idle", 10, (3, -4.7, 2.5)),
        ("crouch-profile", "CrouchDown", 37, (5, -0.8, 1.5)),
        ("crouch-three-quarter", "CrouchDown", 37, (3, -4.4, 1.8)),
    ):
        for track in armature.animation_data.nla_tracks:
            track.mute = track.name != clip
        scene.frame_set(frame)
        camera.location = location
        camera.rotation_euler = (Vector((0, 0, 1.15)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(directory / f"{filename}.png")
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--preview-dir", type=Path)
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    params = parser.parse_args(argv)

    armature, body = load_base_dromedary(params.source)
    bpy.context.scene.render.fps = FPS
    bpy.context.scene.render.fps_base = 1.0
    minimize(body)

    # Reset pose to exact REST before building fitted tack meshes
    armature.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # Cel-friendly linear RGB palette matching approved storyboards (readable 3-band shading)
    chestnut = material("Oiled walnut leather", (0.30, 0.15, 0.075), roughness=0.68)
    saddle_tan = material("Worn saddle leather", (0.44, 0.24, 0.12), roughness=0.72)
    seam = material("Waxed linen cord", (0.68, 0.52, 0.32), roughness=0.88)
    metal = material("Antique brass", (0.64, 0.44, 0.18), roughness=0.40, metal=0.55)
    terracotta = material("Clay wool", (0.44, 0.145, 0.085), roughness=0.90)
    flax = material("Flax wool", (0.72, 0.49, 0.24), roughness=0.90)
    indigo = material("Smoked indigo wool", (0.13, 0.23, 0.31), roughness=0.88)
    canvas = material("Caravan sand canvas", (0.62, 0.50, 0.34), roughness=0.92)

    geometry = body.data
    surface = BVHTree.FromPolygons(
        [vertex.co.copy() for vertex in geometry.vertices],
        [polygon.vertices[:] for polygon in geometry.polygons],
    )
    blanket = fit_drape(surface, [terracotta, flax, indigo])
    seat = saddle(chestnut, saddle_tan, seam)
    for obj in blanket:
        bind_drape(obj, armature, body, surface)
    for obj in seat:
        attach(obj, armature, "spine2")

    harness_parts = harness(armature, body, surface, chestnut, metal)
    pack_parts = caravan_packs(armature, surface, chestnut, saddle_tan, canvas, seam, metal)
    _props = [*blanket, *seat, *harness_parts, *pack_parts]

    socket = bpy.data.objects.new("RiderSocket", None)
    bpy.context.collection.objects.link(socket)
    socket.matrix_world = Matrix.Translation(Vector(SEAT))
    socket.empty_display_type = "ARROWS"
    socket.empty_display_size = 0.22
    attach(socket, armature, "spine2")

    # Switch back to POSE position and bake CrouchDown / CrouchIdle / StandUp clips
    armature.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    add_crouch_animations(armature, body, socket)

    # Export GLB with ALL tracks unmuted and preserving Dromedary's Normal & Metallic/Roughness maps
    for track in armature.animation_data.nla_tracks:
        track.mute = False
    bpy.context.scene.frame_set(1)
    glb_path = ROOT / "public" / "models" / "bala-camel.glb"
    res = bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_yup=True,
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
        export_def_bones=True,
        export_animations=True,
    )
    if "FINISHED" not in res:
        raise RuntimeError(f"Failed to export {glb_path}")

    # Save editable .blend opening on Idle frame 1
    for track in armature.animation_data.nla_tracks:
        track.mute = track.name != "Idle"
    bpy.context.scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    blend_path = ROOT / "sources" / "3d" / "bala-camel.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)

    if params.preview_dir:
        previews(armature, params.preview_dir)

    print(
        f"[build_bala_camel] Exported {glb_path.name} ({glb_path.stat().st_size / 1024:.1f} KiB) "
        f"with tracks={[t.name for t in armature.animation_data.nla_tracks]}",
        flush=True,
    )


if __name__ == "__main__":
    main()
