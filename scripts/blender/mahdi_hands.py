"""Finger joints measured inside the separated digits of Mahdi's existing mesh."""

from math import radians

from mathutils import Quaternion, Vector


WRIST = Vector((.369, -.053, .853))
PALM_AXIS = (Vector((.435, -.068, .781)) - WRIST).normalized()
GRIP_CENTER = Vector((-.408, -.072, .751))
GRIP_AXIS = Vector((.073, 1.0, -.18)).normalized()

# Thumb: metacarpal, proximal and distal phalanges. The remaining fingers
# use the MCP, PIP and DIP joints along their independent mesh silhouettes.
DIGITS = {
    "Thumb": ((.390, -.084, .803), (.390, -.107, .775), (.392, -.118, .745), (.396, -.117, .728)),
    "Index": ((.422, -.094, .784), (.447, -.109, .744), (.459, -.114, .720), (.464, -.118, .700)),
    "Middle": ((.433, -.072, .780), (.446, -.081, .740), (.453, -.087, .707), (.457, -.085, .684)),
    "Ring": ((.433, -.048, .774), (.441, -.052, .738), (.444, -.051, .714), (.445, -.050, .695)),
    "Little": ((.427, -.028, .763), (.431, -.027, .735), (.434, -.028, .720), (.432, -.028, .709)),
}
CHAINS = {name: tuple(Vector(point) for point in points) for name, points in DIGITS.items()}


def smooth(start, end, value):
    fraction = min(1.0, max(0.0, (value - start) / (end - start)))
    return fraction * fraction * (3 - 2 * fraction)


def add_finger_bones(side, sign, bone):
    for name, chain in CHAINS.items():
        parent = f"Hand.{side}"
        for index, (start, end) in enumerate(zip(chain, chain[1:]), 1):
            name_and_joint = f"{name}{index}.{side}"
            head = (sign * start.x, start.y, start.z)
            tail = (sign * end.x, end.y, end.z)
            bone(name_and_joint, head, tail, parent)
            parent = name_and_joint


def hand_weights(point, side):
    position = Vector((abs(point.x), point.y, point.z))
    into_hand = (position - WRIST).dot(PALM_AXIS)
    wrist = smooth(-.020, .025, into_hand)
    if wrist == 0:
        return {f"Forearm.{side}": 1.0}

    best = None
    for name, chain in CHAINS.items():
        for index, (start, end) in enumerate(zip(chain, chain[1:])):
            axis = end - start
            offset = position - start
            projection = offset.dot(axis) / axis.length_squared
            nearest = start + min(1, max(0, projection)) * axis
            distance = (position - nearest).length_squared
            if best is None or distance < best[0]:
                best = (distance, name, index, projection, axis.length)
    distance, name, section, progress, length = best
    # Keep palm webbing on Hand and blend only a few millimetres across each
    # joint. The gap between fingers must remain open when one digit flexes.
    fraction = 1 - smooth(.012, .032, distance**.5)
    if section == 0:
        fraction *= smooth(-.008, .016 if name == "Thumb" else .009, progress * length)
    weights = {f"Forearm.{side}": 1 - wrist, f"Hand.{side}": wrist * (1 - fraction)}
    strength = wrist * fraction
    before = 1 - smooth(-.007, .007, progress * length) if section > 0 else 0
    after = smooth(-.007, .007, (progress - 1) * length) if section < 2 else 0
    weights[f"{name}{section + 1}.{side}"] = strength * (1 - before - after)
    if before:
        weights[f"{name}{section}.{side}"] = strength * before
    if after:
        weights[f"{name}{section + 2}.{side}"] = strength * after
    return weights


def pose_fingers(rig, side, grip):
    sign = 1 if side == "L" else -1
    # Only the right hand carries the weapon. The free left hand takes a
    # lighter curl in the same poses while remaining expressive in dialogue.
    closure = min(1, max(0, grip))
    if side == "R":
        for name, points in CHAINS.items():
            wrap_right_finger(rig, name, points, closure)
        return

    closure *= .24
    angles = {"Thumb": (31, 31, 23), "Index": (48, 65, 34), "Middle": (53, 69, 37),
              "Ring": (55, 74, 36), "Little": (60, 72, 39)}
    for name, bends in angles.items():
        for section, bend in enumerate(bends, 1):
            joint = rig.pose.bones[f"{name}{section}.{side}"]
            direction = joint.bone.tail_local - joint.bone.head_local
            inward = Vector((-sign * .93, .64 if name == "Thumb" else 0, .35))
            axis = direction.cross(inward).normalized()
            local = joint.bone.matrix_local.to_quaternion().inverted() @ axis
            joint.rotation_mode = "QUATERNION"
            joint.rotation_quaternion = Quaternion(local, radians(bend * closure))


def wrap_right_finger(rig, name, points, closure):
    # Each phalanx travels tangent to the handle plus the thickness of the
    # finger. The thumb curls around from the opposite side and locks the grip.
    parent_rotation = Quaternion()
    point = Vector((-points[0].x, points[0].y, points[0].z))
    clearance = (.024, .023, .022) if name != "Little" else (.022, .021, .020)
    for section, radius in enumerate(clearance, 1):
        joint = rig.pose.bones[f"{name}{section}.R"]
        rest_direction = (joint.bone.tail_local - joint.bone.head_local).normalized()
        from_axis = point - GRIP_CENTER
        radial = from_axis - GRIP_AXIS * from_axis.dot(GRIP_AXIS)
        reach = min(1.0, radius / radial.length)
        tangent = GRIP_AXIS.cross(radial).normalized()
        if section == 1:
            wrap_sign = 1 if rest_direction.dot(tangent) >= 0 else -1
        direction = wrap_sign * reach * tangent - max(0, 1 - reach * reach)**.5 * radial.normalized()
        # A small drift along the handle preserves the natural separation of
        # the digits without forcing every knuckle into the same flat plane.
        direction += GRIP_AXIS * (.22 if name == "Thumb" else .08 * rest_direction.dot(GRIP_AXIS))
        direction.normalize()
        point += direction * joint.length
        correction = (parent_rotation @ rest_direction).rotation_difference(direction)
        basis = joint.bone.matrix_local.to_quaternion()
        closed = basis.inverted() @ parent_rotation.inverted() @ correction @ parent_rotation @ basis
        joint.rotation_mode = "QUATERNION"
        joint.rotation_quaternion = Quaternion().slerp(closed, closure)
        parent_rotation = correction @ parent_rotation


def fit_held_prop(rig, prop):
    # The origin of the prop is the middle of its grip. Place that section
    # across the palm, about one handle radius inside the MCP arch.
    hand = rig.data.bones["Hand.R"]
    orientation = GRIP_AXIS.to_track_quat("Z", "Y")
    prop.location = hand.matrix_local.inverted() @ GRIP_CENTER - Vector((0, hand.length, 0))
    prop.rotation_quaternion = hand.matrix_local.to_quaternion().inverted() @ orientation
