"""Anatomical landmarks and finger poses for the original Al Ras meshes."""

from math import radians

from mathutils import Euler, Quaternion, Vector


# Joint centers measured at the cross-sections of each separate digit, from
# proximal to distal. The right origins are reflected for the matching left
# hand. The jewelry stays in the leader's original mesh and follows the skin.
LANDMARKS = {
    'al-ras-man1': {
        'Thumb': ((-.427, -.139, .938), (-.407, -.165, .914), (-.392, -.194, .875), (-.392, -.199, .848)),
        'Index': ((-.445, -.184, .906), (-.452, -.196, .869), (-.447, -.207, .837), (-.425, -.209, .797)),
        'Middle': ((-.450, -.162, .902), (-.465, -.171, .854), (-.458, -.177, .821), (-.431, -.177, .784)),
        'Ring': ((-.465, -.138, .895), (-.472, -.142, .852), (-.457, -.143, .824), (-.428, -.142, .796)),
        'Little': ((-.468, -.113, .892), (-.472, -.112, .864), (-.462, -.111, .841), (-.437, -.110, .820)),
    },
    'al-ras-man2': {
        'Thumb': ((-.475, -.098, .921), (-.450, -.139, .891), (-.438, -.172, .859), (-.438, -.181, .832)),
        'Index': ((-.506, -.155, .885), (-.511, -.166, .850), (-.510, -.177, .816), (-.492, -.186, .784)),
        'Middle': ((-.512, -.121, .878), (-.528, -.131, .838), (-.522, -.139, .803), (-.491, -.137, .759)),
        'Ring': ((-.516, -.087, .876), (-.530, -.089, .833), (-.524, -.091, .799), (-.493, -.087, .766)),
        'Little': ((-.513, -.056, .874), (-.520, -.054, .838), (-.511, -.055, .810), (-.486, -.052, .788)),
    },
}

GRIP_CENTERS = {
    'al-ras-man1': (-.418, -.151, .869),
    'al-ras-man2': (-.476, -.109, .842),
}

# Flex angles relative to the shallow natural curl in the source meshes.
CLOSURE = {
    'al-ras-man1': {
        'Index': (14, 27, 26), 'Middle': (25, 28, 8),
        'Ring': (1, 28, 26), 'Little': (-2, 0, 25),
    },
    'al-ras-man2': {
        'Index': (-3, 16, 38), 'Middle': (15, 9, 33),
        'Ring': (18, 1, 31), 'Little': (-3, 0, 20),
    },
}

THUMB_CLOSURE = {
    'al-ras-man1': ((8, -1, -8), (-56, -18, 42), (20, -11, 5)),
    'al-ras-man2': ((8, 8, -8), (-34, -18, 25), (27, 8, 26)),
}


def hand_paths(source, side):
    mirror = 1 if side == 'R' else -1
    return {digit: tuple(Vector((mirror * x, y, z)) for x, y, z in points)
            for digit, points in LANDMARKS[source].items()}


def digit_name(digit, segment, side):
    return f'{digit}.{segment + 1:02d}.{side}'


def smooth(start, end, value):
    t = min(1.0, max(0.0, (value - start) / (end - start)))
    return t * t * (3 - 2 * t)


def make_hand_weights(source):
    hands = {}
    for side in ('L', 'R'):
        fingers = []
        for digit, path in hand_paths(source, side).items():
            segments = []
            for head, tail in zip(path, path[1:]):
                delta = tail - head
                segments.append((tuple(head), tuple(delta), 1 / delta.length_squared))
            fingers.append((digit, segments))
        hands[side] = fingers
    return hands


def hand_weights(point, side, fingers):
    """Use each digit's own center line, then blend only along its hinges."""
    result = {f'Hand.{side}': 1.0}
    x, y, z = point
    best_distance = .044 * .044
    match = None
    for digit, segments in fingers:
        for segment, (head, delta, inverse_length_squared) in enumerate(segments):
            dx, dy, dz = x - head[0], y - head[1], z - head[2]
            u = (dx * delta[0] + dy * delta[1] + dz * delta[2]) * inverse_length_squared
            t = min(1.0, max(0.0, u))
            distance = (dx - t * delta[0])**2 + (dy - t * delta[1])**2 + (dz - t * delta[2])**2
            if distance < best_distance:
                best_distance = distance
                match = digit, segment, u
    if match is None:
        return result
    digit, segment, u = match
    location = segment + u
    weight = smooth(-.24, .38, location) * (1 - smooth(.0010, .00194, best_distance))
    if weight == 0:
        return result
    proximal = 1 - smooth(.72, 1.29, location)
    distal = smooth(1.73, 2.26, location)
    result[f'Hand.{side}'] = 1 - weight
    result[digit_name(digit, 0, side)] = weight * proximal
    result[digit_name(digit, 1, side)] = weight * (1 - proximal - distal)
    result[digit_name(digit, 2, side)] = weight * distal
    return result


def grip_axis(source, side):
    paths = hand_paths(source, side)
    return (paths['Index'][0] - paths['Little'][0]).normalized()


def finger_turns(source, action, frame):
    rotations = {}
    for side in ('R', 'L'):
        mirror = 1 if side == 'R' else -1
        axis = grip_axis(source, side)
        pinch = 1.0 if side == 'R' else .17
        if action == 'Ride':
            pinch = .86
        if action == 'Talk' and side == 'L':
            pointing = smooth(1, 12, frame) * (1 - smooth(34, 60, frame))
        else:
            pointing = 0
        if action in ('Guard', 'Brace', 'BattleIdle', 'Attack') and side == 'L':
            pinch = .33

        for digit, folds in CLOSURE[source].items():
            if action == 'Ride':
                folds = (32, 38, 41)
            elif side == 'L':
                folds = (26, 34, 32)
            tension = pinch + pointing * (.38 if digit != 'Index' else -.41)
            for segment, fold in enumerate(folds):
                rotations[digit_name(digit, segment, side)] = Quaternion(axis, radians(mirror * fold * tension))

        # Opposition sends the thumb pad across the shaft. Distal flex keeps
        # pressure on the handle while the right forearm drives each strike.
        for segment, angles in enumerate(THUMB_CLOSURE[source]):
            x, y, z = angles
            rotations[digit_name('Thumb', segment, side)] = Euler(
                (radians(x * pinch), radians(y * mirror * pinch), radians(z * mirror * pinch)), 'XYZ'
            ).to_quaternion()
    return rotations
