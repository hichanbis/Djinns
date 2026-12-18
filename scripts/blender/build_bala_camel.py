"""Fit and export a riding saddle on the CC0 Grab3D dromedary.

Run with Blender 5.3:
    blender --background --python scripts/blender/build_bala_camel.py -- <source.glb>
See sources/3d/bala-camel-source.md for the source asset and its license.
"""

import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

sys.path.insert(0, str(Path(__file__).resolve().parent))
from opening_export import export_cel_gltf


ROOT = Path(__file__).resolve().parents[2]
SEAT = (0, .34, 2.24)


def material(name, color, roughness=.8, metal=0):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1)
    result.use_nodes = True
    shader = result.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    return result


def mesh_object(name, vertices, faces, materials, indices=None):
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


def attach(obj, armature, bone):
    bpy.context.view_layer.update()
    world = obj.matrix_world.copy()
    obj.parent = armature
    obj.parent_type = 'BONE'
    obj.parent_bone = bone
    obj.matrix_world = world


def surface_mesh(name, grid, materials, index_for=None):
    rows, columns = len(grid), len(grid[0])
    faces = []
    indices = []
    for row in range(rows - 1):
        for column in range(columns - 1):
            i = row * columns + column
            faces.append((i, i + 1, i + columns + 1, i + columns))
            indices.append(index_for(row, column) if index_for else 0)
    return mesh_object(name, [point for row in grid for point in row], faces, materials, indices)


def pipe(name, points, radius, finish, *, axis=Vector((0, 0, 1)), closed=False):
    points = list(map(Vector, points))
    circumference = 7
    vertices = []
    faces = []
    for i, point in enumerate(points):
        previous = points[i - 1] if i > 0 or closed else point
        next_point = points[(i + 1) % len(points)] if i + 1 < len(points) or closed else point
        tangent = (next_point - previous).normalized()
        normal = tangent.cross(axis).normalized()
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


def strap(name, points, width, finish, across):
    width_axis = Vector(across).normalized() * width / 2
    grid = [[Vector(point) - width_axis, Vector(point) + width_axis] for point in points]
    return surface_mesh(name, grid, [finish])


def section_point(surface, y, height, angle, clearance):
    direction = Vector((math.sin(angle), 0, math.cos(angle)))
    center = Vector((0, y, height))
    contact, _normal, _face, _depth = surface.ray_cast(center, direction)
    if contact is None:
        contact, _normal, _face, _depth = surface.ray_cast(center + direction, -direction)
    if contact is None:
        contact, _normal, _face, _depth = surface.find_nearest(center + direction * .22)
    return contact + direction * clearance


def bind_drape(obj, armature, body, surface):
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
                weight = max(0, coefficient) * influence.weight
                influences[index] = influences.get(index, 0) + weight
        strongest = sorted(influences.items(), key=lambda pair: pair[1], reverse=True)[:4]
        weight_sum = sum(weight for _group, weight in strongest)
        if weight_sum == 0:
            raise ValueError(f'Saddle vertex {vertex.index} has no body weights')
        for group, weight in strongest:
            vertex_groups[group].add([vertex.index], weight / weight_sum, 'REPLACE')
    obj.parent = armature
    obj.modifiers.new('Follow dromedary skin', 'ARMATURE').object = armature


def fit_drape(surface, finishes):
    grid = []
    for row in range(13):
        progression = row / 12
        y = -.17 + progression * .99
        longitudinal = math.sin(math.pi * progression)
        spread = math.radians(103 + 15 * longitudinal)
        ring = []
        for column in range(25):
            angle = (column / 12 - 1) * spread
            small_folds = .007 * math.sin(progression * 22 + angle * 3) * abs(math.sin(angle))
            ring.append(section_point(surface, y, 1.48, angle, .038 + small_folds))
        grid.append(ring)

    def weave(row, column):
        if column in (0, 23) or row in (0, 11):
            return 2
        if column in (1, 22) or row in (2, 9):
            return 1
        return 0

    blanket = surface_mesh('Woven saddle blanket', grid, finishes, weave)
    hem = [*grid[0], *(row[-1] for row in grid[1:]), *list(reversed(grid[-1]))[1:],
           *(row[0] for row in reversed(grid[1:-1]))]
    binding = pipe('Braided blanket edge', hem, .009, finishes[2], closed=True)
    return [blanket, binding]


def saddle(leather, hide, thread):
    sections = [(.035, .12, 1.963), (.12, .17, 2.069), (.225, .196, 2.145),
                (.34, .204, 2.205), (.44, .197, 2.211), (.54, .165, 2.176), (.65, .12, 2.106)]
    pad = []
    for y, width, height in sections:
        pad.append([(math.cos(j * math.tau / 12) * width, y, height + math.sin(j * math.tau / 12) * .039)
                    for j in range(13)])
    upholstered = surface_mesh('Leather saddle seat', pad, [leather])
    edge = [(x, y, z + .004) for x, y, z in [*(row[0] for row in pad), *(row[6] for row in reversed(pad))]]
    piping = pipe('Seat piping', edge, .012, thread, closed=True)
    attachments = [upholstered, piping]
    for name, y, position, span, rise in [('front', .14, 2.082, .175, .145), ('rear', .55, 2.189, .15, .108)]:
        bow = [(span * s, y + .021 * s * s, position + rise * (1 - s * s)) for s in (i / 6 - 1 for i in range(13))]
        attachments.append(pipe(f'{name.title()} saddle bow', bow, .038, hide, axis=Vector((0, 1, 0))))
        stitching = [(x, by - .025, z + .022) for x, by, z in bow]
        attachments.append(pipe(f'{name.title()} saddle seam', stitching, .008, thread, axis=Vector((0, 1, 0))))
    return attachments


def harness(armature, body, surface, leather, brass):
    torso_band = []
    for index in range(25):
        angle = math.tau * index / 24
        torso_band.append(section_point(surface, .09 + .055 * math.cos(angle), 1.49, angle, .047))
    cinch = strap('Belly girth', torso_band, .063, leather, (0, 1, 0))
    bind_drape(cinch, armature, body, surface)
    parts = []
    for sign, side in ((-1, 'right'), (1, 'left')):
        stirrup_anchor = [(sign * .18, .261, 2.17), (sign * .34, .229, 1.99),
                          (sign * .458, .191, 1.91), (sign * .501, .17, 1.85)]
        parts.append(strap(f'{side.title()} stirrup leather', stirrup_anchor, .045, leather, (0, 1, 0)))
        stirrup = [(sign * .501 + dx, .17, 1.766 + dz)
                    for dx, dz in [(-.074, -.047), (-.077, .020), (-.046, .075), (.046, .075),
                                   (.077, .020), (.074, -.047), (.056, -.060), (-.056, -.060)]]
        parts.append(pipe(f'{side.title()} brass stirrup', stirrup, .012, brass, axis=Vector((0, 1, 0)), closed=True))
    for part in parts:
        attach(part, armature, 'spine2')

    angles = [math.tau * index / 28 for index in range(29)]
    # Bound these to the head so a ray below the throat cannot catch a foreleg.
    nose_band = halter_loop(surface, angles, -1.369, 1.914, .093, .105)
    headband = halter_loop(surface, angles, -1.168, 1.910, .139, .190)
    head_parts = [strap('Nose band', nose_band, .042, leather, (0, 1, 0)),
                  strap('Brow and throat band', headband, .034, leather, (0, 1, 0))]
    for sign, side in ((-1, 'right'), (1, 'left')):
        nose = section_point(surface, -1.35, 1.90, sign * 1.74, .019)
        cheek = section_point(surface, -1.25, 1.92, sign * 1.74, .017)
        brow = section_point(surface, -1.116, 1.944, sign * 1.67, .017)
        head_parts.append(strap(f'{side.title()} cheek leather',
            [nose, cheek, brow], .027, leather, (0, 0, 1)))
        bit = [(nose.x + sign * .007, nose.y + math.sin(angle) * .026, nose.z + .026 * math.cos(angle))
               for angle in (math.tau * i / 14 for i in range(14))]
        head_parts.append(pipe(f'{side.title()} halter ring', bit, .008, brass, axis=Vector((1, 0, 0)), closed=True))
        controls = [nose + Vector((sign * .015, .019, -.004)), Vector((sign * .225, -.925, 1.66)),
                    Vector((sign * .255, -.445, 2.19)), Vector((sign * .225, -.118, 2.54))]
        rein_points = []
        for point in range(19):
            t = point / 18
            rein_points.append((1 - t)**3 * controls[0] + 3 * t * (1 - t)**2 * controls[1]
                               + 3 * t**2 * (1 - t) * controls[2] + t**3 * controls[3])
        rein = pipe(f'{side.title()} rein', rein_points, .012, leather)
        head_group = rein.vertex_groups.new(name='head')
        back_group = rein.vertex_groups.new(name='spine2')
        for vertex in rein.data.vertices:
            t = (vertex.index // 7) / 18
            influence = 1 - t * t * (3 - 2 * t)
            head_group.add([vertex.index], influence, 'REPLACE')
            back_group.add([vertex.index], 1 - influence, 'REPLACE')
        rein.parent = armature
        rein.modifiers.new('Follow head and saddle', 'ARMATURE').object = armature
        parts.append(rein)
    for part in head_parts:
        attach(part, armature, 'head')
    return [cinch, *parts, *head_parts]


def halter_loop(surface, angles, y, height, side_radius, vertical_radius):
    points = []
    for angle in angles:
        direction = Vector((math.sin(angle), 0, math.cos(angle)))
        sample = Vector((-.019 + direction.x * side_radius, y + .021 * direction.z,
                         height + direction.z * vertical_radius))
        contact, _normal, _face, distance = surface.find_nearest(sample, .062)
        points.append((contact if distance is not None else sample) + direction * .020)
    return points


def minimize(body):
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    body.data.calc_loop_triangles()
    reduction = body.modifiers.new('Bala runtime topology', 'DECIMATE')
    reduction.ratio = min(1.0, 31000 / len(body.data.loop_triangles))
    bpy.ops.object.modifier_move_up(modifier=reduction.name)
    bpy.ops.object.modifier_apply(modifier=reduction.name)
    for texture in bpy.data.images:
        width, height = texture.size
        if max(width, height) > 1024:
            scale = 1024 / max(width, height)
            texture.scale(max(1, round(width * scale)), max(1, round(height * scale)))
            texture.pack()


def previews(armature, directory):
    directory.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x = 900
    scene.render.resolution_y = 650
    scene.display.shading.color_type = 'TEXTURE'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.show_cavity = True
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 3.78
    scene.camera = camera
    for filename, clip, frame, location in (
        ('saddle-profile', 'Idle', 1, (5, -.8, 2.2)),
        ('saddle-three-quarter', 'Idle', 10, (3, -4.7, 2.5)),
        ('run-extension', 'Run', 3, (5, -.8, 2.1)),
        ('run-contraction', 'Run', 7, (3.8, 3.6, 2.6)),
    ):
        for track in armature.animation_data.nla_tracks:
            track.mute = track.name != clip
        scene.frame_set(frame)
        camera.location = location
        camera.rotation_euler = (Vector((0, 0, 1.24)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(directory / f'{filename}.png')
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--preview-dir', type=Path)
    params = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(params.source.resolve()))
    armature, = [obj for obj in bpy.context.scene.objects if obj.type == 'ARMATURE']
    body = bpy.data.objects['dromedary-camel']
    armature.name = 'Bala dromedary rig'
    body.name = 'Dromedary'
    for track in tuple(armature.animation_data.nla_tracks):
        if track.name not in {'walk', 'run', 'idle'}:
            armature.animation_data.nla_tracks.remove(track)
            continue
        original_name = track.name
        track.name = original_name.capitalize()
        track.mute = True
        for strip in track.strips:
            strip.name = track.name
            strip.action.name = track.name
    armature.animation_data.action = None
    minimize(body)

    walnut = material('Oiled walnut leather', (.16, .071, .036))
    embossed = material('Worn saddle leather', (.25, .127, .066))
    seam = material('Waxed linen cord', (.48, .315, .167))
    metal = material('Antique brass', (.45, .29, .12), .56, .26)
    terracotta = material('Clay wool', (.31, .102, .058))
    flax = material('Flax wool', (.61, .379, .207))
    indigo = material('Smoked indigo wool', (.075, .096, .114))

    geometry = body.data
    surface = BVHTree.FromPolygons([vertex.co.copy() for vertex in geometry.vertices],
                                  [polygon.vertices[:] for polygon in geometry.polygons])
    blanket = fit_drape(surface, [terracotta, flax, indigo])
    seat = saddle(walnut, embossed, seam)
    for obj in blanket:
        bind_drape(obj, armature, body, surface)
    for obj in seat:
        attach(obj, armature, 'spine2')
    props = [*blanket, *seat, *harness(armature, body, surface, walnut, metal)]

    socket = bpy.data.objects.new('RiderSocket', None)
    bpy.context.collection.objects.link(socket)
    socket.matrix_world = Matrix.Translation(Vector(SEAT))
    socket.empty_display_type = 'ARROWS'
    socket.empty_display_size = .22
    attach(socket, armature, 'spine2')

    for track in armature.animation_data.nla_tracks:
        track.mute = False
    bpy.context.scene.frame_set(1)
    export_cel_gltf(body, props=props,
        filepath=str(ROOT / 'public/models/bala-camel.glb'), export_format='GLB',
        export_animation_mode='NLA_TRACKS', export_anim_slide_to_zero=True,
        export_def_bones=True, export_animations=True,
    )

    for track in armature.animation_data.nla_tracks:
        track.mute = track.name != 'Idle'
    bpy.context.scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'sources/3d/bala-camel.blend'), compress=True)

    if params.preview_dir:
        previews(armature, params.preview_dir)


if __name__ == '__main__':
    main()
