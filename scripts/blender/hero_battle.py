"""Add poses and held props to the two editable rigs used on the road to Bala."""

import json
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree


ROOT = Path(__file__).resolve().parents[2]

# Torso and arm rotations use the model's XYZ axes in degrees. Foot contacts
# stay in model space so the supporting leg takes the weight of the pose.
READY = {
    "Spine": (9, 0, -6), "Chest": (2, 0, -8), "Head": (-7, 0, 14),
    "upper.R": (-18, -21, 12), "Forearm.R": (-36, -4, 4), "Hand.R": (2, 0, 4),
    "upper.L": (-13, 19, -6), "Forearm.L": (-25, 4, -4), "Hand.L": (0, 0, -2),
}
CALAME_WINDUP = {
    "Spine": (0, 6, -11), "Chest": (-3, 2, -17), "Head": (1, 0, 21),
    "upper.L": (14, 17, -18), "Forearm.L": (-61, 11, -5), "Hand.L": (-11, 5, 8),
    "upper.R": (-12, -12, 19),
}
CALAME_STRIKE = {
    "Spine": (16, -4, 16), "Chest": (9, -3, 21), "Head": (-19, 2, -28),
    "upper.L": (-52, 16, -42), "Forearm.L": (-15, 2, 0), "Hand.L": (-10, -5, -8),
    "upper.R": (8, -13, -16),
}
GUARD = {
    "Spine": (10, 0, 1), "Chest": (14, 2, -8), "Head": (-9, 0, 5),
    "upper.R": (-35, -22, 38), "Forearm.R": (-66, -8, 14), "Hand.R": (-4, -8, 12),
    "upper.L": (-20, 25, -5), "Forearm.L": (-55, 11, -7),
}
BRACE = GUARD | {
    "Pelvis": (1, -3, 5), "Chest": (6, -6, -11), "Head": (-4, 2, 8),
    "upper.R": (-12, -24, -16), "Forearm.R": (-47, -11, 6), "Hand.R": (-4, -7, -15),
}
HIT = {
    "Spine": (-17, -6, -12), "Chest": (-13, -5, 4), "Head": (-5, -7, 9),
    "upper.R": (16, -8, -12), "Forearm.R": (-19, 4, 4),
    "upper.L": (13, 13, 8), "Forearm.L": (-30, -12, 2),
}
KNEEL = {
    "Spine": (24, 6, -8), "Chest": (14, 2, 6), "Head": (21, -5, -6),
    "upper.R": (6, -14, 9), "Forearm.R": (-16, -5, 10),
    "upper.L": (-20, 19, -23), "Forearm.L": (-46, 1, -6),
}
ITEM = {
    "Spine": (4, -2, 6), "Chest": (5, 5, 15), "Head": (8, -3, -14),
    "upper.L": (-27, 16, -34), "Forearm.L": (-63, 7, -11), "Hand.L": (-5, -8, 16),
    "upper.R": (-10, -19, 5),
}
POISONED = {
    "Pelvis": (1, -8, 6), "Spine": (24, -10, 4), "Chest": (7, -3, 8), "Head": (-12, 8, -11),
    "upper.R": (-25, -13, 30), "Forearm.R": (-65, -2, 29),
    "upper.L": (14, 16, -16), "Forearm.L": (-27, 8, 7), "Hand.L": (1, 4, 9),
}
SUPPORT = {
    "Pelvis": (1, -3, 5), "Spine": (15, 2, 4), "Chest": (8, -4, 5), "Head": (16, 0, -8),
    "upper.R": (-48, -12, 27), "Forearm.R": (-32, -4, 13), "Hand.R": (6, -8, 24),
    "upper.L": (-12, 8, -9), "Forearm.L": (-28, 4, -4),
}
DRAW = {
    "Pelvis": (1, 0, -15), "Spine": (8, -3, -12), "Chest": (6, 3, -16), "Head": (-9, 0, 30),
    "upper.R": (-13, -2, 28), "Forearm.R": (-53, -3, 41), "Hand.R": (13, 9, 14),
    "upper.L": (-9, 9, 1), "Forearm.L": (-32, -10, -15), "Hand.L": (0, 3, 7),
}
CASSIM_CARRY = {
    "upper.R": (-2, -15, 1), "Forearm.R": (-54, -5, 6), "Hand.R": (9, -10, 4),
    "upper.L": (5, 14, -5), "Forearm.L": (-43, 4, 0), "Hand.L": (4, 0, -9),
}
MAHDI_CARRY = {
    "upper.R": (10, -13, -6), "Forearm.R": (-72, 0, 8), "Hand.R": (2, -9, 3),
    "upper.L": (-21, 17, -8), "Forearm.L": (-39, 4, -1), "Hand.L": (-6, -3, -6),
}


def aim(bone, target):
    direction = bone.tail - bone.head
    rotation = direction.rotation_difference(target - bone.head)
    set_orientation(bone, rotation @ bone.matrix.to_quaternion())


def set_orientation(bone, rotation):
    transform = rotation.to_matrix().to_4x4()
    transform.translation = bone.head
    bone.matrix = transform
    bpy.context.view_layer.update()


def aim_limb(upper, lower, target, pole):
    start = upper.head.copy()
    offset = target - start
    direction = offset.normalized()
    reach = min(offset.length, upper.length + lower.length - .0003)
    along = (upper.length**2 - lower.length**2 + reach**2) / (2 * reach)
    height = max(0.0, upper.length**2 - along**2) ** .5
    bend = (pole - direction * pole.dot(direction)).normalized()
    aim(upper, start + direction * along + bend * height)
    aim(lower, start + direction * reach)


def plant_feet(bones, kneel, steps):
    for side, sign in (("L", 1), ("R", -1)):
        thigh, shin, foot = (bones[f"{name}.{side}"] for name in ("Thigh", "Shin", "Foot"))
        rest_ankle = foot.bone.head_local
        ankle = Vector((rest_ankle.x + sign * .047, rest_ankle.y + sign * .095, rest_ankle.z))
        front, lift, toe_pitch = steps.get(side, (0, 0, 0))
        ankle.y += front
        ankle.z += lift
        if side == "L":
            ankle.y += kneel * .24
        aim_limb(thigh, shin, ankle, Vector((sign * .14, -1, 0)))
        toe_rotation = Quaternion((1, 0, 0), radians(toe_pitch))
        planted = (toe_rotation @ foot.bone.matrix_local.to_quaternion()).to_matrix().to_4x4()
        planted.translation = foot.head
        foot.matrix = planted
        bpy.context.view_layer.update()


def apply_pose(rig, changes, weight_shift=0, drop=0, kneel=0, steps=None, grip=1,
               right_hand=None, strike=None, reference=None, offhand=None, *, pose_fingers=None):
    bones = rig.pose.bones
    for bone in bones:
        bone.rotation_mode = "QUATERNION"
        bone.rotation_quaternion = (1, 0, 0, 0)
        bone.location = (0, 0, 0)
    pelvis = bones["Pelvis"]
    translation = Vector((weight_shift * -.043, weight_shift * -.118, -.063 + drop))
    pelvis.location = pelvis.bone.matrix_local.to_quaternion().inverted() @ translation
    upper = "Upper arm" if bones.get("Upper arm.R") else "UpperArm"
    for name, angles in (READY | changes).items():
        bone = bones[name.replace("upper", upper)]
        basis = bone.bone.matrix_local.to_quaternion()
        rotation = Euler(tuple(radians(angle) for angle in angles), "XYZ").to_quaternion()
        bone.rotation_quaternion = basis.inverted() @ rotation @ basis
    for side, sign in (("L", 1), ("R", -1)):
        closure = grip if isinstance(grip, (int, float)) else grip[0 if side == "L" else 1]
        if pose_fingers:
            pose_fingers(rig, side, closure)
            continue
        for name, angle in (("Fingers", 33), ("Fingertips", 28)):
            joint = bones.get(f"{name}.{side}")
            if joint:
                axis = joint.bone.matrix_local.to_quaternion().inverted() @ Vector((0, -sign, 0))
                joint.rotation_quaternion = Quaternion(axis, radians(angle * closure))
    bpy.context.view_layer.update()
    if reference and reference[1] > .0001:
        align_reference_torso(bones, *reference)
    plant_feet(bones, kneel, steps or {})
    if reference and reference[1] > .0001:
        align_reference_arms(bones, upper, *reference)
        if bpy.data.objects.get("BattleCalame"):
            align_held_weapon(bones, upper, "L", (.39, -.17, .94), (.56, -.62, .55),
                              max(.43, reference[1]), clear_forearm=True)
    if right_hand:
        hand_target, finger_direction, follows_waist = right_hand
        target = Vector(hand_target)
        fingers = Vector(finger_direction)
        if follows_waist:
            waist_transform = pelvis.matrix @ pelvis.bone.matrix_local.inverted()
            target = waist_transform @ target
            fingers = waist_transform.to_quaternion() @ fingers
        hand = bones["Hand.R"]
        aim_limb(bones[f"{upper}.R"], bones["Forearm.R"], target, Vector((-.58, .26, -.28)))
        aim(hand, hand.head + fingers)
    if strike:
        align_held_weapon(bones, upper, *strike)
    if offhand:
        align_held_weapon(bones, upper, *offhand)


def align_held_weapon(bones, upper, side, wrist, direction, influence=1, *, clear_forearm=False):
    hand = bones[f"Hand.{side}"]
    sign = 1 if side == "L" else -1
    target = hand.head.lerp(Vector(wrist), influence)
    forearm = bones[f"Forearm.{side}"]
    aim_limb(bones[f"{upper}.{side}"], forearm, target, Vector((sign * .7, .28, -.4)))
    prop = bpy.data.objects["BattleCalame" if side == "L" else "BattleSword"]
    prop_axis = prop.rotation_quaternion @ Vector((0, 0, sign))
    orientation = hand.matrix.to_quaternion()
    actual_axis = orientation @ prop_axis
    goal = actual_axis.lerp(Vector(direction).normalized(), influence)
    if clear_forearm:
        # A double-ended calame must sit across the forearm. Keeping the palm
        # ahead of the wrist also keeps the rear point away from the bandages.
        forearm_axis = (hand.head - forearm.head).normalized()
        shaft = (goal - forearm_axis * goal.dot(forearm_axis)).normalized()
        local_palm = Vector((0, 1, 0))
        local_palm = (local_palm - prop_axis * local_palm.dot(prop_axis)).normalized()
        local_grip = Matrix((prop_axis, local_palm, prop_axis.cross(local_palm))).transposed()
        posed_grip = Matrix((shaft, forearm_axis, shaft.cross(forearm_axis))).transposed()
        orientation = (posed_grip @ local_grip.transposed()).to_quaternion()
    else:
        orientation = actual_axis.rotation_difference(goal) @ orientation
    set_orientation(hand, orientation)


def align_reference_torso(bones, joints, strength):
    hips = joints["thigh_l"] - joints["thigh_r"]
    shoulders = joints["upperarm_l"] - joints["upperarm_r"]
    sections = (
        ("Pelvis", hips, joints["spine_01"] - joints["pelvis"], .72),
        ("Spine", hips.lerp(shoulders, .54), joints["spine_03"] - joints["spine_01"], .64),
        ("Chest", shoulders, joints["neck_01"] - joints["spine_03"], .68),
        ("Head", shoulders, joints["Head"] - joints["neck_01"], .26),
    )
    for name, transverse, vertical, weight in sections:
        across = transverse.normalized()
        back = vertical.cross(across).normalized()
        up = across.cross(back)
        basis = Matrix((across, back, up)).transposed().to_quaternion()
        bone = bones[name]
        target = basis @ bone.bone.matrix_local.to_quaternion()
        set_orientation(bone, bone.matrix.to_quaternion().slerp(target, weight * strength))


def align_reference_arms(bones, upper, joints, strength):
    for side in ("L", "R"):
        suffix = side.lower()
        arm, elbow, hand = (bones[f"{name}.{side}"] for name in (upper, "Forearm", "Hand"))
        source_elbow = joints[f"lowerarm_{suffix}"]
        source_wrist = joints[f"hand_{suffix}"]
        for bone, vector in (
            (arm, source_elbow - joints[f"upperarm_{suffix}"]),
            (elbow, source_wrist - source_elbow),
            (hand, joints[f"middle_01_{suffix}"] - source_wrist),
        ):
            direction = bone.tail - bone.head
            goal = direction.normalized().lerp(vector.normalized(), strength)
            aim(bone, bone.head + goal)
        if side == "R":
            # The index-to-little-finger direction supplies the blade's arc.
            # The sword's calibrated transform remains rigid relative to the grip.
            sword = bpy.data.objects["BattleSword"]
            axis = sword.rotation_quaternion @ Vector((0, 0, -1))
            orientation = hand.matrix.to_quaternion()
            blade = joints["index_01_r"] - joints["pinky_01_r"]
            goal = (orientation @ axis).lerp(blade.normalized(), strength)
            set_orientation(hand, (orientation @ axis).rotation_difference(goal) @ orientation)


def weapon_contact(rig, name, prop):
    direction = 1 if prop.name == "BattleCalame" else -1
    lower = min(vertex.co.z for vertex in prop.data.vertices)
    upper = max(vertex.co.z for vertex in prop.data.vertices)
    span = upper - lower
    level = lower + span * (.89 if direction > 0 else .19)
    cross_section = [vertex.co for vertex in prop.data.vertices if abs(vertex.co.z - level) < .035 * span]
    point = sum(cross_section, Vector()) / len(cross_section) if cross_section else Vector((0, 0, level))
    point.z = level
    reference = bpy.data.objects.new(f"{name}Contact", None)
    bpy.context.collection.objects.link(reference)
    reference.parent = rig
    reference.location = rig.matrix_world.inverted() @ (prop.matrix_world @ point)
    reference.empty_display_type = "SPHERE"
    reference.empty_display_size = .037


def key_clip(rig, name, poses, pose_fingers, contact_frame=None, weapon=None):
    animation = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    animation.action = action
    previous_rotations = {}
    for frame, *pose in poses:
        apply_pose(rig, *pose, pose_fingers=pose_fingers)
        if frame == contact_frame:
            weapon_contact(rig, name, weapon)
        for bone in rig.pose.bones:
            if not bone.bone.use_deform:
                continue
            rotation = bone.rotation_quaternion.copy()
            if bone.name in previous_rotations:
                rotation.make_compatible(previous_rotations[bone.name])
            previous_rotations[bone.name] = rotation
            bone.rotation_quaternion = rotation
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
        rig.pose.bones["Pelvis"].keyframe_insert("location", frame=frame, group="Pelvis")
    slot = animation.action_slot
    if name in {"BattleAdvance", "BattleRetreat", "Attack", "Ability", "Block"}:
        channel = action.layers[0].strips[0].channelbag(slot)
        for curve in channel.fcurves:
            for keyframe in curve.keyframe_points:
                keyframe.interpolation = "LINEAR"
    animation.action = None
    track = animation.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action).action_slot = slot


def mount_prop(rig, name, file_name, hand, length, grip, aim_direction):
    original_objects = set(bpy.data.objects)
    candidate = ROOT / "sources/3d" / file_name
    prop_path = candidate if candidate.is_file() else ROOT / "sources/3d/meshy-originals" / file_name
    bpy.ops.import_scene.gltf(filepath=str(prop_path))
    imported = set(bpy.data.objects) - original_objects
    prop, = (obj for obj in imported if obj.type == "MESH")
    prop.data.transform(prop.matrix_world)
    minimum = min(vertex.co.z for vertex in prop.data.vertices)
    maximum = max(vertex.co.z for vertex in prop.data.vertices)
    span = maximum - minimum
    handle_z = minimum + span * grip
    handle_vertices = [vertex.co for vertex in prop.data.vertices if abs(vertex.co.z - handle_z) < span * .025]
    handle = sum(handle_vertices, Vector()) / len(handle_vertices) if handle_vertices else Vector((0, 0, handle_z))
    handle.z = handle_z
    prop.data.transform(Matrix.Scale(length / span, 4) @ Matrix.Translation(-handle))
    prop.data.calc_loop_triangles()
    if len(prop.data.loop_triangles) > 8400:
        bpy.context.view_layer.objects.active = prop
        modifier = prop.modifiers.new("Geometry for handheld scale", "DECIMATE")
        modifier.ratio = 8400 / len(prop.data.loop_triangles)
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    for material in prop.data.materials:
        if material is None or material.node_tree is None:
            continue
        for node in material.node_tree.nodes:
            if node.type != "BSDF_PRINCIPLED":
                continue
            for link in node.inputs["Base Color"].links:
                source = link.from_node
                if source.type != "TEX_IMAGE" or not source.image:
                    continue
                width, height = source.image.size
                scale = 512 / max(width, height)
                if scale < 1:
                    source.image.scale(max(1, round(width * scale)), max(1, round(height * scale)))
                    source.image.pack()
    prop.name = name
    prop.parent = rig
    prop.parent_type = "BONE"
    prop.parent_bone = hand
    prop.matrix_parent_inverse = Matrix.Identity(4)
    bone = rig.pose.bones[hand]
    orientation = Vector(aim_direction).to_track_quat("Z", "Y")
    prop.rotation_mode = "QUATERNION"
    prop.rotation_quaternion = bone.matrix.to_quaternion().inverted() @ orientation
    prop.location = (0, -bone.length * .43, .013)
    for obj in imported - {prop}:
        bpy.data.objects.remove(obj, do_unlink=True)
    return prop


def surface_weights(vertices, tri, point):
    a, b, c = (vertices[index].co for index in tri)
    u, v, w = b - a, c - a, point - a
    uu, uv, vv = u.dot(u), u.dot(v), v.dot(v)
    determinant = uu * vv - uv * uv
    b_weight = (vv * w.dot(u) - uv * w.dot(v)) / determinant
    c_weight = (uu * w.dot(v) - uv * w.dot(u)) / determinant
    weights = {}
    for index, ratio in zip(tri, (1 - b_weight - c_weight, b_weight, c_weight)):
        for group in vertices[index].groups:
            weights[group.group] = weights.get(group.group, 0) + max(0, ratio) * group.weight
    return weights


def fit_wound(rig, clothing):
    # Project an irregular, shallow tear onto the rest surface. Interpolating
    # the garment's weights keeps the mark on the fabric as Mahdi hunches.
    clothing.data.calc_loop_triangles()
    source = clothing.data.vertices
    triangles = [tuple(face.vertices) for face in clothing.data.loop_triangles]
    surface = BVHTree.FromPolygons([v.co.copy() for v in source], triangles, all_triangles=True)
    front = Vector((0, 1, 0))
    positions, skin_weights, faces = [], [], []
    segments = 17
    for i in range(segments):
        t = i / (segments - 1)
        width = .0105 * max(.04, sin(pi * t)) ** .60 * (1 + .21 * sin(i * 2.77))
        x = -.122 + .090 * t
        z = .909 - .071 * t + .005 * sin(pi * t)
        for offset in (-1, 0, 1):
            sample = Vector((x + offset * width * .54, -.4, z + offset * width * .84))
            point, normal, face, _ = surface.ray_cast(sample, front, 1.0)
            if point is None:
                raise ValueError(f"Wound misses the garment at x={sample.x:.3f}, z={sample.z:.3f}")
            normal = -normal if normal.dot(front) > 0 else normal
            positions.append(point + normal * .0024)
            skin_weights.append(surface_weights(source, triangles[face], point))
        if i:
            start = (i - 1) * 3
            for edge in (start, start + 1):
                faces.append((edge, edge + 3, edge + 4, edge + 1))

    mesh = bpy.data.meshes.new("Torn cloth on Mahdi's flank")
    mesh.from_pydata(positions, [], faces)
    mesh.update()
    wound = bpy.data.objects.new("BattleWound", mesh)
    bpy.context.collection.objects.link(wound)
    wound.parent = rig
    groups = {group.index: wound.vertex_groups.new(name=group.name) for group in clothing.vertex_groups}
    for index, weights in enumerate(skin_weights):
        for group, weight in weights.items():
            if weight > 0:
                groups[group].add([index], weight, "REPLACE")
    wound.modifiers.new("Follow the garment skin", "ARMATURE").object = rig
    material = bpy.data.materials.new("Frayed dark cloth")
    material.diffuse_color = (.067, .016, .009, 1)
    material.use_nodes = True
    material.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = material.diffuse_color
    mesh.materials.append(material)
    return wound


def traveling_foot(phase, stride, direction, stance):
    # While the foot is down its motion exactly opposes the root at the
    # advertised travel speed. The lifted foot swings between the contacts.
    contact_range = stance * stride
    if phase < stance:
        progress = phase / stance
        return direction * contact_range * (progress - .5), 0, direction * (18 * progress**4 - 7 * (1 - progress)**3)
    swing = (phase - stance) / (1 - stance)
    easing = swing * swing * (3 - 2 * swing)
    lift = (.22 if direction > 0 else .14) * sin(pi * swing)**1.35
    pitch = 18 * (1 - swing) ** 2 - 7 * swing ** 3
    return direction * contact_range * (.5 - easing), lift, direction * pitch


def travel_poses(hero, direction):
    frames, stride, stance = (18, 2.0, .43) if direction > 0 else (20, 1.5, .47)
    carry = CASSIM_CARRY if hero == "Cassim" else MAHDI_CARRY
    lean = 18 if direction > 0 else 8
    for frame in range(frames + 1):
        phase = frame % frames / frames
        cycle = phase * 2 * pi
        sway = sin(cycle)
        bounce = -cos(2 * cycle) * .046
        steps = {}
        for side, sign in (("L", 1), ("R", -1)):
            foot_phase = (phase + (.5 if side == "R" else 0)) % 1
            offset, lift, pitch = traveling_foot(foot_phase, stride, direction, stance)
            steps[side] = (offset - sign * .095, lift, pitch)
        leading_arm = carry["upper.R"]
        trailing_arm = carry["upper.L"]
        change = carry | {
            "Pelvis": (1, 3 * sway, 6 * sway), "Spine": (lean + 2 * bounce, -3 * sway, -8 * sway),
            "Chest": (2, sway, 4 * sway), "Head": (-lean * .62, -.8 * sway, -2 * sway),
            "upper.R": (leading_arm[0] + direction * 13 * sway, *leading_arm[1:]),
            "upper.L": (trailing_arm[0] - direction * 16 * sway, *trailing_arm[1:]),
        }
        yield (frame + 1, change, .36 * sway, -.024 + bounce, 0, steps)


def smooth(value):
    t = min(1.0, max(0.0, value))
    return t * t * (3 - 2 * t)


def sword_poses(data, clip, *, guard=False):
    joints = data["joints"]
    frames = data[clip]
    reference = [dict(zip(joints, map(Vector, pose), strict=True)) for pose in frames]
    initial = reference[0]
    last_frame = len(reference) - 1
    recovery_frames = 10 if clip == "Sword_Regular_A_Rec" else 8
    for frame, sample in enumerate(reference):
        transition = smooth(frame / 5) * smooth((last_frame - frame) / recovery_frames)
        landing = smooth((last_frame - frame) / 3)
        settle = 1 - landing
        feet = {}
        for side in ("L", "R"):
            name = f"foot_{side.lower()}"
            ankle = sample[name]
            distance = max(-.34, min(.12, (ankle.y - initial[name].y) * .54))
            air = max(0, ankle.z - .104) * .55
            if not guard:
                # The lead foot returns through a lifted step after the cut.
                reset = smooth((frame - last_frame + recovery_frames) / recovery_frames)
                air += sin(pi * reset) * min(abs(distance) * .31, .092)
                distance *= 1 - reset
            feet[side] = (distance * landing, air * landing, 0)
        pelvis = sample["pelvis"]
        drop = (pelvis.z - .874) * (.44 if guard else .48) * transition
        launch = (initial["pelvis"].y - pelvis.y) * 2.25 * transition
        rising_cut = clip == "Sword_Regular_B_Rec"
        grip = (1, 1) if rising_cut or guard else (.13, 1)
        follow = smooth((frame - 13) / 6) * smooth((24 - frame) / 5)
        guide = ("R", (-.34, -.402, 1.07), (.29, -.79, .53), .74 * follow) if rising_cut and follow else None
        yield (frame + 1, BRACE if guard else {}, launch + .09 * settle, drop, 0, feet, grip,
               None, guide, (sample, transition))


def calame_poses():
    rest = ({}, 0, 0, 0)
    press = ("L", (.23, -.593, 1.12), (-.30, -.90, .32))
    extend = ("L", (.28, -.436, 1.12), (.10, -.91, .39))
    recover = ("L", (.26, -.330, 1.10), (-.08, -.68, .68))
    keep_sword_clear = ("R", (-.41, -.10, .89), (-.74, -.33, -.55))
    continuation = CALAME_STRIKE | {"Hand.L": (3, -11, -5), "upper.R": (10, -26, -13)}
    planted = {"L": (-.30, 0, 0)}
    return [
        (1, *rest),
        (2, CALAME_WINDUP | {"Pelvis": (-1, 1, -3)}, -.16, -.004, 0, {}, 1, None,
         ("L", (.34, -.13, .98), (-.30, -.90, .32)), None, keep_sword_clear),
        (4, CALAME_WINDUP | {"Pelvis": (-3, 4, -12)}, -.66, -.012, 0, {}, 1, None,
         ("L", (.35, -.145, 1.05), (.68, -.30, .67)), None, keep_sword_clear),
        (7, CALAME_WINDUP | {"Pelvis": (4, 5, -14)}, -.51, -.043, 0, {"L": (-.11, .073, -8)}, 1, None,
         ("L", (.35, -.145, 1.05), (.68, -.30, .67)), None, keep_sword_clear),
        (9, CALAME_STRIKE | {"Pelvis": (4, 3, -1)}, .18, -.019, 0, {"L": (-.24, .083, -8)},
         1, None, extend, None, keep_sword_clear),
        (11, CALAME_STRIKE | {"Pelvis": (7, -1, 12)}, .82, -.037, 0, planted, 1, None, extend, None, keep_sword_clear),
        (12, CALAME_STRIKE | {"Pelvis": (9, -5, 15)}, 1.12, -.071, 0, planted, 1, None, press, None, keep_sword_clear),
        (14, continuation | {"Pelvis": (7, -5, 14)}, 1.02, -.076, 0, planted, 1, None, press, None, keep_sword_clear),
        (17, continuation | {"Pelvis": (4, -4, 10)}, .59, -.055, 0, planted, 1, None, recover, None, keep_sword_clear),
        (21, continuation | {"Pelvis": (1, -1, 5)}, .02, -.026, 0, planted, 1, None, recover, None, keep_sword_clear),
        (25, {"Spine": (10, 0, -4)}, -.18, .001, 0, {"L": (-.16, .084, 4)}, 1, None,
         ("L", (.36, -.23, 1.05), (.64, -.58, .50)), None, keep_sword_clear),
        (30, *rest),
    ]


def wound_poses():
    open_palm = .10
    hold_flank = ((-.169, -.126, .868), (.58, .47, -.14), True)
    weak_hold = (POISONED, -.45, -.13, .11, {"L": (.12, 0, 0)}, open_palm, hold_flank)
    wound = [
        (1, {}, -.07, .047, 0, {}, .18),
        (5, {"Spine": (-3, -4, 3), "Head": (12, 7, -13), "upper.R": (-12, -9, 14)}, -.08, .04, 0, {}, .17),
        (10, {"Spine": (9, -6, 2), "Head": (27, 8, -15), "upper.L": (3, 18, -9)}, -.15, .007, 0, {}, open_palm,
         ((-.225, -.221, .822), (.48, .1, -.25), True)),
        (15, POISONED | {"Spine": (15, -8, 2), "Head": (24, 5, -12)}, -.16, -.044, 0, {}, open_palm, hold_flank),
        (21, POISONED | {"Spine": (33, -12, 6), "Head": (12, 8, -16)}, -.52, -.175, .24,
         {"L": (.11, .049, 14)}, open_palm, hold_flank),
        (28, POISONED | {"Spine": (29, -11, 6), "Head": (2, 9, -11)}, -.55, -.154, .19,
         {"L": (.12, 0, 0)}, open_palm, hold_flank),
        (42, *weak_hold),
    ]
    poisoned = [
        (1, *weak_hold),
        (18, POISONED | {"Spine": (26, -11, 5), "Head": (-6, 9, -9)}, -.48, -.141, .12,
         {"L": (.12, 0, 0)}, open_palm, hold_flank),
        (35, POISONED | {"Spine": (22, -9, 6), "Head": (-15, 7, -9)}, -.42, -.124, .11,
         {"L": (.12, 0, 0)}, open_palm, hold_flank),
        (58, *weak_hold),
    ]
    return wound, poisoned


def add_hero_battle_motion(rig, hero, *, fit_held_prop=None, pose_fingers=None):
    animation = rig.animation_data_create()
    opening_tracks = [(track, track.mute) for track in animation.nla_tracks]
    for track, _mute in opening_tracks:
        track.mute = True

    apply_pose(rig, {})
    if hero == "Cassim":
        props = (
            mount_prop(rig, "BattleSword", "Cassim-sword.glb", "Hand.R", .77, .897, (-.57, .52, .24)),
            mount_prop(rig, "BattleCalame", "Calame.glb", "Hand.L", .31, .48, (.33, -.50, .48)),
        )
    else:
        clothing = next(child for child in rig.children if child.type == "MESH")
        props = (
            mount_prop(rig, "BattleSword", "dagger.glb", "Hand.R", .63, .865, (-.56, .5, .12)),
            fit_wound(rig, clothing),
        )
    if fit_held_prop:
        for prop in props:
            if prop.parent_type == "BONE":
                fit_held_prop(rig, prop)

    source = json.loads((ROOT / "sources/3d/quaternius-bala-sword.json").read_text(encoding="utf-8"))
    cassim = hero == "Cassim"
    contacts = {"Attack": (12, props[1])} if cassim else {"Attack": (15, props[0])}
    rest = ({}, 0, 0, 0)
    idle_arc = ("R", (-.33, -.23, .89), (-.50, -.80, -.33)) if cassim else ("R", (-.30, -.21, .87), (-.48, -.85, .09))
    idle_grip = (1, 1) if cassim else (.14, 1)
    idle_start = (1, {}, 0, 0, 0, {}, idle_grip, None, idle_arc)
    clips = {
        "BattleIdle": [idle_start,
                       (20, {"Chest": (1, 1, -9), "Head": (-6, -1, 13)}, .07, -.006, 0, {}, idle_grip, None, idle_arc),
                       (40, {"Chest": (0, -1, -8), "Head": (-8, 0, 12)}, -.05, .005, 0, {}, idle_grip, None, idle_arc),
                       (59, *idle_start[1:])],
        "BattleAdvance": travel_poses(hero, direction=1),
        "BattleRetreat": travel_poses(hero, direction=-1),
        "Attack": calame_poses() if cassim else sword_poses(source, "Sword_Regular_A_Rec"),
        "Guard": [(1, GUARD, .02, -.042, 0), (22, GUARD, .02, -.047, 0), (43, GUARD, .02, -.042, 0)],
        "Brace": [(1, BRACE, -.29, -.049, 0), (15, BRACE, -.32, -.055, 0), (29, BRACE, -.29, -.049, 0)],
        "Block": sword_poses(source, "Sword_Block", guard=True),
        "Hit": [
            (1, *rest), (3, HIT | {"Pelvis": (-5, -3, -9)}, -.61, .016, 0, {"L": (.12, .084, 13)}),
            (6, HIT | {"Pelvis": (-3, -1, -5)}, -.90, -.062, 0, {"L": (.22, 0, 0)}),
            (10, {"Spine": (3, -1, -5), "Head": (-4, -4, 6)}, -.26, -.022, 0, {"L": (.12, .055, 9)}),
            (16, *rest),
        ],
        "Dodge": [(1, *rest), (4, {"Spine": (-22, 11, 12), "Head": (8, -8, -6)}, -.60, -.016, 0),
                  (8, {"Spine": (-14, 8, 8), "Head": (6, -5, -3)}, -.55, -.023, 0), (15, *rest)],
        "Defeat": [(1, *rest), (3, HIT, -.48, .006, 0),
                   (8, KNEEL | {"Spine": (11, 11, -7)}, -.18, -.12, .20),
                   (16, KNEEL, .28, -.34, 1),
                   (26, KNEEL | {"Spine": (27, 4, -8), "Head": (26, -5, -6)}, .26, -.33, 1)],
        "Item": [(1, *rest), (8, ITEM, .12, -.014, 0), (14, ITEM | {"Forearm.L": (-32, 0, 0)}, .30, -.020, 0), (22, *rest)],
        "Cover": [(1, {}, -.12, .035, 0), (7, DRAW, -.28, .008, 0), (15, GUARD, .17, -.034, 0), (21, GUARD, .09, -.036, 0)],
    }
    if cassim:
        clips["Ability"] = sword_poses(source, "Sword_Regular_B_Rec")
        contacts["Ability"] = (20, props[0])
        reach = ((-.154, -.574, 1.084), (.49, -.40, -.37), False)
        clips["Support"] = [
            (1, {}, -.08, .021, 0, {}, .18),
            (7, SUPPORT | {"Spine": (8, 1, 4), "upper.R": (-35, -12, 24)}, .08, .009, 0,
             {"R": (-.114, .087, -7)}, .17),
            (12, SUPPORT, .61, -.069, 0, {"R": (-.188, 0, 0)}, .08, reach),
            (16, SUPPORT | {"Spine": (18, 2, 4), "Head": (21, -2, -7)}, .61, -.077, 0,
             {"R": (-.188, 0, 0)}, .12, reach),
            (28, SUPPORT | {"Spine": (14, 1, 4)}, .49, -.055, 0, {"R": (-.188, 0, 0)}, .10, reach),
        ]
    else:
        clips["Wound"], clips["Poisoned"] = wound_poses()
    for name, poses in clips.items():
        contact, weapon = contacts.get(name, (None, None))
        key_clip(rig, name, poses, pose_fingers, contact, weapon)
        animation.nla_tracks[name].mute = True
    for track, mute in opening_tracks:
        track.mute = mute
    return props
