"""Remove the baked lens disks from Mahdi and restore their round wire rims."""

from math import atan2, cos, hypot, sin, tau

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def remove_opaque_lenses(mesh):
    # The two painted lens disks and their bridge are one disconnected part.
    # Compare coincident vertices for the search, since the UV seams are split.
    positions = [tuple(round(value, 5) for value in vertex.co) for vertex in mesh.data.vertices]
    front_vertices = {index for index, (x, y, z) in enumerate(positions)
                      if abs(x) < .061 and y < -.085 and 1.391 < z < 1.445}
    neighbours = {positions[index]: set() for index in front_vertices}
    for edge in mesh.data.edges:
        left, right = edge.vertices
        if left in front_vertices and right in front_vertices:
            a, b = positions[left], positions[right]
            neighbours[a].add(b)
            neighbours[b].add(a)

    components = []
    unseen = set(neighbours)
    while unseen:
        stack = [unseen.pop()]
        component = set(stack)
        while stack:
            nearby = neighbours[stack.pop()] & unseen
            stack.extend(nearby)
            component.update(nearby)
            unseen.difference_update(nearby)
        if min(point[0] for point in component) < -.056 and max(point[0] for point in component) > .056:
            components.append(component)
    lens, = components

    topology = bmesh.new()
    topology.from_mesh(mesh.data)
    bmesh.ops.delete(topology, geom=[vertex for vertex in topology.verts if positions[vertex.index] in lens], context="VERTS")
    topology.to_mesh(mesh.data)
    topology.free()
    mesh.data.update()


def make_wire_rims(rig):
    vertices, faces = [], []
    sections = 12

    def tube(path, radius, depth, closed=False):
        start = len(vertices)
        count = len(path)
        for index, center in enumerate(path):
            before = path[(index - 1) % count] if closed else path[max(0, index - 1)]
            after = path[(index + 1) % count] if closed else path[min(index + 1, count - 1)]
            tangent = (after - before).normalized()
            normal = Vector((0, -1, -.18)).cross(tangent).normalized()
            forward = tangent.cross(normal).normalized()
            for profile in range(sections):
                angle = tau * profile / sections
                vertices.append(center + normal * (radius * cos(angle)) + forward * (depth * sin(angle)))
        for index in range(count if closed else count - 1):
            row = start + index * sections
            following = start + ((index + 1) % count) * sections
            for side in range(sections):
                neighbour = (side + 1) % sections
                faces.append((row + side, row + neighbour, following + neighbour, following + side))
        if not closed:
            faces.append(tuple(start + k for k in reversed(range(sections))))
            end = start + (count - 1) * sections
            faces.append(tuple(end + k for k in range(sections)))

    center_z = 1.418
    for sign in (-1, 1):
        path = []
        for step in range(64):
            angle = tau * step / 64
            dx = .0243 * cos(angle)
            dz = .0235 * sin(angle)
            path.append(Vector((sign * (.0351 + dx), -.09295 - .181 * dz + .0021 * cos(angle), center_z + dz)))
        tube(path, radius=.0011, depth=.00092, closed=True)
    bridge = [Vector((x, -.0944, 1.4214 + .0013 * cos(x * 133)))
              for x in (-.0118, -.0084, -.0042, 0, .0042, .0084, .0118)]
    tube(bridge, radius=.00100, depth=.00100)

    mesh = bpy.data.meshes.new("Mahdi's round wire rims")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    topology = bmesh.new()
    topology.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(topology, faces=list(topology.faces))
    topology.to_mesh(mesh)
    topology.free()
    material = bpy.data.materials.new("Dark bronze wire")
    material.diffuse_color = (.045, .031, .022, 1)
    material.use_nodes = True
    surface = material.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Base Color"].default_value = material.diffuse_color
    surface.inputs["Metallic"].default_value = .64
    surface.inputs["Roughness"].default_value = .44
    mesh.materials.append(material)
    for face in mesh.polygons:
        face.use_smooth = True

    return bind_to_head(rig, mesh, "MahdiGlassRims")


def bind_to_head(rig, mesh, name):
    head_detail = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(head_detail)
    head_detail.parent = rig
    skin = head_detail.vertex_groups.new(name="Head")
    skin.add(list(range(len(mesh.vertices))), 1, "REPLACE")
    head_detail.modifiers.new("Follow Mahdi’s head", "ARMATURE").object = rig
    return head_detail


def ocular_color(dx, dz, rim):
    iris_x = (dx - .0003) / .00635
    iris_z = (dz - .0005) / .00645
    iris = hypot(iris_x, iris_z)
    if hypot(iris_x + .37, iris_z - .39) < .15:
        return (.88, .85, .75, 1)
    if hypot(iris_x - .38, iris_z + .34) < .075:
        return (.47, .39, .29, 1)
    if iris < .43:
        return (.007, .0054, .005, 1)
    if iris < 1:
        fibers = .5 + .5 * sin(atan2(iris_z, iris_x) * 21 + 2.8 * iris)
        brightness = (.42 + .58 * (1 - iris**6)) * (.72 + .28 * fibers)
        return tuple(shade * brightness for shade in (.215, .126, .078)) + (1,)

    darkness = max(.60, 1 - max(0, dz + .002) * 33 - .12 * rim**4)
    corner_tint = (abs(dx) / .016)**3
    return tuple(shade * darkness + tint * corner_tint for shade, tint in
                 zip((.72, .68, .59), (.03, -.03, -.06))) + (1,)


def restore_eye_surfaces(rig, head):
    # The original decals leave smeared pupils on the orbital surface after
    # removal. Fit a small convex, colored sclera and iris inside each lid.
    head.data.calc_loop_triangles()
    head_surface = BVHTree.FromPolygons(
        [v.co.copy() for v in head.data.vertices],
        [tuple(t.vertices) for t in head.data.loop_triangles],
        all_triangles=True,
    )
    vertices, faces, colors = [], [], []
    segments, rings = 80, 24
    def eye_vertex(sign, radius, angle):
        dx = .0157 * radius * cos(angle)
        height = .0079 if sin(angle) >= 0 else .0068
        dz = height * radius * sin(angle) * (.79 + .21 * abs(sin(angle)))
        x = sign * .0348 + dx
        z = 1.4234 + dz - sign * dx * .045
        original, _normal, _face, _distance = head_surface.ray_cast(Vector((x, -.121, z)), Vector((0, 1, 0)), .09)
        shape = -.0796 + .32 * sign * dx + .0034 * radius**2
        if original is not None:
            seam = max(0, radius - .74) / .26
            edge = original.y - .0004
            shape = min(shape * (1 - seam) + edge * seam, edge)
        vertices.append((x, shape, z))
        colors.append(ocular_color(dx, dz, radius))

    for sign in (-1, 1):
        first = len(vertices)
        eye_vertex(sign, 0, 0)
        for ring in range(1, rings + 1):
            for segment in range(segments):
                eye_vertex(sign, ring / rings, tau * segment / segments)
        for segment in range(segments):
            next_segment = (segment + 1) % segments
            faces.append((first, first + 1 + segment, first + 1 + next_segment))
            for ring in range(rings - 1):
                inner = first + 1 + ring * segments
                outer = inner + segments
                faces.append((inner + segment, outer + segment, outer + next_segment, inner + next_segment))

    mesh = bpy.data.meshes.new("Mahdi's exposed eye surfaces")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    color = mesh.color_attributes.new(name="Iris and sclera", type="FLOAT_COLOR", domain="POINT")
    for index, value in enumerate(colors):
        color.data[index].color = value
    material = bpy.data.materials.new("Mahdi's light brown eyes")
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    color_node = material.node_tree.nodes.new("ShaderNodeVertexColor")
    color_node.layer_name = color.name
    material.node_tree.links.new(color_node.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = .54
    mesh.materials.append(material)
    for face in mesh.polygons:
        face.use_smooth = True
    return bind_to_head(rig, mesh, "MahdiEyes")
