"""Articulate Cassim's existing fingers and fit his two held props."""

from functools import lru_cache
from itertools import product
from math import radians

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree


# Joint centers measured in the hands of the grounded Cassim mesh. The same
# centerlines mirror from the right hand to the left, while clothing stays in
# the arm's existing vertex groups. Values give MCP/PIP/DIP/tip on long digits
# and CMC/MCP/IP/tip on the thumb.
DIGITS = {
    "Thumb": ((.413, -.104, .846), (.398, -.113, .822), (.390, -.123, .795), (.395, -.126, .770)),
    "Index": ((.433, -.110, .825), (.459, -.118, .787), (.466, -.131, .756), (.466, -.135, .735)),
    "Middle": ((.443, -.084, .823), (.462, -.095, .775), (.462, -.101, .743), (.459, -.103, .721)),
    "Ring": ((.440, -.059, .820), (.459, -.062, .776), (.457, -.066, .744), (.450, -.067, .721)),
    "Little": ((.432, -.034, .815), (.450, -.035, .779), (.444, -.035, .752), (.438, -.036, .740)),
}
PAD_RADIUS = {
    "Thumb": (.013, .011, .008), "Index": (.012, .009, .008), "Middle": (.011, .009, .007),
    "Ring": (.011, .009, .007), "Little": (.008, .007, .005),
}


def bone_name(digit, index, side):
    return f"{digit}.{index + 1:02d}.{side}"


@lru_cache(maxsize=2)
def joint_centers(side):
    sign = 1 if side == "L" else -1
    return {name: tuple(Vector((sign * x, y, z)) for x, y, z in points)
            for name, points in DIGITS.items()}


def build_finger_bones(add_bone, side, collection):
    for digit, points in joint_centers(side).items():
        parent = f"Hand.{side}"
        for index, (head, tail) in enumerate(zip(points, points[1:])):
            name = bone_name(digit, index, side)
            collection.assign(add_bone(name, head, tail, parent))
            parent = name


def smooth(start, end, value):
    phase = max(0, min(1, (value - start) / (end - start)))
    return phase * phase * (3 - 2 * phase)


@lru_cache(maxsize=2)
def digit_segments(side):
    segments = {}
    for digit, points in joint_centers(side).items():
        distance = 0
        chain = []
        for start, end in zip(points, points[1:]):
            offset = end - start
            length = offset.length
            chain.append((start, offset / length, length, distance))
            distance += length
        segments[digit] = chain
    return segments


def digit_weights(point, side):
    """Return the hand's normalized palm/digit weights at a rest-mesh vertex."""
    palm = f"Hand.{side}"
    if point.z > .868 or abs(point.x) < .368:
        return [(palm, 1)]

    near = []
    for digit, segments in digit_segments(side).items():
        best_distance = float("inf")
        along = 0
        for index, (start, direction, length, previous) in enumerate(segments):
            offset = point - start
            t = offset.dot(direction)
            at = max(-.009 if index == 0 else 0, min(t, length))
            distance = (offset - direction * at).length_squared
            if distance < best_distance:
                best_distance = distance
                along = previous + at
        near.append((best_distance, digit, along, segments))

    near.sort(key=lambda result: result[0])
    best_distance = near[0][0]
    weights = {}
    for distance, digit, along, segments in near[:2]:
        # Short webbing around each knuckle may share a little movement with
        # its neighbor. Farther down the digit, keep each finger independent.
        shared = (1 - smooth(0, .000092, distance - best_distance))
        if distance != best_distance:
            shared *= 1 - smooth(.001, .018, along)
        radius = PAD_RADIUS[digit][0]
        follow = smooth(-.010, .013, along) * (1 - smooth(radius**2, (radius + .015)**2, distance))
        if follow == 0 or shared == 0:
            continue
        first_joint = segments[1][3]
        second_joint = segments[2][3]
        second = smooth(first_joint - .009, first_joint + .009, along)
        third = smooth(second_joint - .007, second_joint + .007, along)
        for index, partition in enumerate((1 - second, second * (1 - third), second * third)):
            if partition > 0:
                weights[bone_name(digit, index, side)] = follow * partition * shared

    total = sum(weights.values())
    if total > 1:
        weights = {name: weight / total for name, weight in weights.items()}
    elif total < 1:
        weights[palm] = 1 - total
    return weights.items()


@lru_cache(maxsize=10)
def flexion_axes(digit, side):
    sign = 1 if side == "L" else -1
    points = joint_centers(side)[digit]
    direction = (points[1] - points[0]).normalized()
    if digit == "Thumb":
        # Opposition brings the thumb toward the index before the two distal
        # joints flex, rather than bending it on the long fingers' hinge.
        opposition = direction.cross(Vector((sign * .53, .84, -.097))).normalized()
        flexion = direction.cross(Vector((sign * .77, .62, -.08))).normalized()
        return (opposition, flexion, flexion)

    palm = Vector((-sign * .95, -.05, -.27))
    flexion = direction.cross(palm).normalized()
    return (flexion, flexion, flexion)


def set_digit_pose(bones, side, digit, angles):
    for index, (axis, angle) in enumerate(zip(flexion_axes(digit, side), angles)):
        joint = bones[bone_name(digit, index, side)]
        local_axis = joint.bone.matrix_local.to_quaternion().inverted() @ axis
        joint.rotation_quaternion = Quaternion(local_axis, radians(angle))


def pose_relaxed_fingers(bones, side, effort):
    for index, digit in enumerate(DIGITS):
        if digit == "Thumb":
            angles = (4 + 8 * effort, 3 + 9 * effort, 3 + 8 * effort)
        else:
            angles = (6 + index + 34 * effort, 5 + index + 34 * effort, 3 + 23 * effort)
        set_digit_pose(bones, side, digit, angles)


def pose_fingers(rig, side, grip):
    hand = rig.pose.bones[f"Hand.{side}"]
    for digit in DIGITS:
        held = hand.get(f"Held grip {digit}")
        relaxed = (3, 5, 4) if digit == "Thumb" else (6, 8, 4)
        if held is None:
            set_digit_pose(rig.pose.bones, side, digit, relaxed)
        else:
            angles = tuple(opened + (closed - opened) * grip for opened, closed in zip(relaxed, held))
            set_digit_pose(rig.pose.bones, side, digit, angles)


def grip_score(digit, side, angles, center, to_prop, surface):
    points = joint_centers(side)[digit]
    position = points[0].copy()
    orientation = Quaternion()
    penetration = 0
    nearest = []
    for index, (hinge, angle) in enumerate(zip(flexion_axes(digit, side), angles)):
        orientation = orientation @ Quaternion(hinge, radians(angle))
        segment = orientation @ (points[index + 1] - points[index])
        pad = PAD_RADIUS[digit][index] * .86
        gaps = []
        for t in (.20, .48, .77, .97):
            sample = to_prop @ (position + segment * t - center)
            surface_point, normal, _face, distance = surface.find_nearest(sample)
            clearance = distance if (sample - surface_point).dot(normal) >= 0 else -distance
            gaps.append(clearance - pad)
        penetration += sum(max(0, -gap - .0022) ** 2 for gap in gaps)
        nearest.append(min(map(abs, gaps)))
        position += segment

    preferred = (26, 34, 24) if digit == "Thumb" else (45, 59, 32)
    deviation = sum(((actual - ideal) / 42) ** 2 for actual, ideal in zip(angles, preferred))
    return 13 * penetration + 2.2 * nearest[1]**2 + 2.7 * nearest[2]**2 + .000052 * deviation


def grip_angles(digit, side, center, to_prop, surface):
    if digit == "Thumb":
        opposition = (7, 17, 27, 38) if side == "R" else (6, 18, 30, 42, 54)
        candidates = (opposition, (0, 15, 30, 45, 60), (0, 12, 24, 36, 48))
    else:
        candidates = ((23, 35, 47, 59, 71), (32, 46, 60, 74, 88), (14, 25, 36, 47, 58))
    def score(angles):
        return grip_score(digit, side, angles, center, to_prop, surface)

    rough = min(product(*candidates), key=score)
    return min(product(*(tuple(max(0, angle + step) for step in (-5, 0, 5)) for angle in rough)), key=score)


def shaft_section(mesh, height):
    intersections = []
    for edge in mesh.edges:
        start, end = (mesh.vertices[index].co for index in edge.vertices)
        if (start.z - height) * (end.z - height) < 0:
            intersections.append(start.lerp(end, (height - start.z) / (end.z - start.z)))
    if not intersections:
        raise ValueError(f"No prop handle section at {height:.3f} m")
    x_bounds = min(point.x for point in intersections), max(point.x for point in intersections)
    y_bounds = min(point.y for point in intersections), max(point.y for point in intersections)
    return Vector((sum(x_bounds) / 2, sum(y_bounds) / 2, height))


def align_shaft(mesh):
    # A generated prop need not be straight along its imported local Z. Use
    # three handle sections, independent of the larger silhouette of the blade.
    center = shaft_section(mesh, 0)
    axis = (shaft_section(mesh, .022) - shaft_section(mesh, -.022)).normalized()
    upright = axis.rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4()
    mesh.transform(upright @ Matrix.Translation(-center))


def fit_wrapped_handle(mesh):
    # The imported leather handle is 56 mm across and 14 mm thick. Reshape
    # the leather locally for this hand while leaving guard, pommel and blade.
    for vertex in mesh.vertices:
        point = vertex.co
        blend = smooth(-.130, -.102, point.z) * (1 - smooth(.039, .062, point.z))
        point.x *= 1 + .35 * blend
        point.y *= 1 - .34 * blend
    mesh.update()


def fit_held_prop(rig, prop):
    """Place the actual handle against the palm and calibrate the closed grip."""
    sword = prop.name == "BattleSword"
    side, sign = ("R", -1) if sword else ("L", 1)
    hand = rig.pose.bones[f"Hand.{side}"]
    rest = hand.bone.matrix_local
    align_shaft(prop.data)
    if sword:
        fit_wrapped_handle(prop.data)

    # The handle runs across the pads at the bases of the four fingers, with
    # the point emerging on the thumb side. Keep the mesh's original axis
    # convention for strike direction and roll it to the correct blade plane.
    center = Vector((sign * (.410 if sword else .415), -.077, .801 if sword else .797))
    blade = Vector((sign * .13, -.97, .20)).normalized()
    mesh_axis = blade * (-1 if sword else 1)
    up = rest.to_quaternion() @ prop.rotation_quaternion @ Vector((0, 1, 0))
    along_blade = (up - mesh_axis * up.dot(mesh_axis)).normalized()
    across_blade = along_blade.cross(mesh_axis)
    frame = Matrix((across_blade, along_blade, mesh_axis)).transposed().to_quaternion()
    prop.rotation_quaternion = rest.to_quaternion().inverted() @ frame
    prop.location = rest.inverted() @ center - Vector((0, hand.bone.length, 0))

    samples = sorted(vertex.co.xy.length for vertex in prop.data.vertices if abs(vertex.co.z) < .028)
    radius = samples[int((len(samples) - 1) * .68)] if samples else (.016 if sword else .009)
    hand["Held grip radius"] = radius
    surface = BVHTree.FromPolygons([vertex.co.copy() for vertex in prop.data.vertices],
                                   [tuple(face.vertices) for face in prop.data.polygons])
    to_prop = frame.inverted()
    for digit in DIGITS:
        hand[f"Held grip {digit}"] = grip_angles(digit, side, center, to_prop, surface)


def create_grip_guides(props):
    """Place editor-only grip centers on the two prop shafts in the source file."""
    for prop in props:
        guide = bpy.data.objects.new(f"{prop.name} · centre de prise", None)
        bpy.context.collection.objects.link(guide)
        guide.parent = prop
        guide.empty_display_type = "ARROWS"
        guide.empty_display_size = .043
        guide.show_in_front = True
        guide.hide_set(True)
