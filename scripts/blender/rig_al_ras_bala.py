"""Adapt the two approved Al Ras meshes and their weapons for the Bala ambush."""

import argparse
from dataclasses import dataclass
from math import atan2, cos, pi, radians, sin
from pathlib import Path
import sys

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from al_ras_hands import (GRIP_CENTERS, digit_name, finger_turns, grip_axis, hand_paths,
                         hand_weights, make_hand_weights)
from opening_export import export_cel_gltf

PROJECT = Path(__file__).resolve().parents[2]
MODELS = PROJECT / "public" / "models"
SOURCES = PROJECT / "sources" / "3d"
MESHY_ORIGINALS = SOURCES / "meshy-originals"
ARCHIVES = SOURCES / "archives"
GROUND_CONTACT_CLIPS = ("BattleIdle", "Walk", "Guard", "Brace", "Talk", "Attack", "Hit", "Dodge")
FLOOR_CLEARANCE = .002
ATTACK_CONTACT_FRAME = 14


@dataclass(frozen=True)
class Fighter:
    source: str
    output: str
    height: float
    shoulder: float
    elbow: float
    wrist: float
    hand: float
    coat_bottom: float
    weapon: str
    grip: tuple
    weapon_scale: float
    defeat_hip_drop: float


LEADER = Fighter("al-ras-man1", "al-ras-leader-bala", 1.86, 0.102, 0.178, 0.229,
                 0.245, 0.244, "al-ras-sword", (0.001, 0, 0.372), 0.96, .334)
RETAINER = Fighter("al-ras-man2", "al-ras-axe-bala", 1.80, 0.131, 0.205, 0.263,
                   0.277, 0.326, "hache", (-0.0025, 0, -0.026), 1.0, .360)


def import_mesh(stem, name):
    previous = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(MESHY_ORIGINALS / f"{stem}.glb"))
    imported = set(bpy.context.scene.objects) - previous
    mesh, = [obj for obj in imported if obj.type == "MESH"]
    world = mesh.matrix_world.copy()
    mesh.parent = None
    mesh.data.transform(world)
    mesh.matrix_world = Matrix.Identity(4)
    mesh.name = name
    for obj in imported - {mesh}:
        bpy.data.objects.remove(obj, do_unlink=True)
    return mesh


def build_rig(fighter):
    skeleton = bpy.data.armatures.new("Al Ras Skeleton")
    rig = bpy.data.objects.new("Al Ras Rig", skeleton)
    bpy.context.collection.objects.link(rig)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    rig.show_in_front = True
    bpy.ops.object.mode_set(mode="EDIT")

    def bone(name, head, tail, parent=None):
        joint = skeleton.edit_bones.new(name)
        joint.head = Vector(head) * fighter.height
        joint.tail = Vector(tail) * fighter.height
        if parent:
            joint.parent = skeleton.edit_bones[parent]
            joint.use_connect = (joint.head - joint.parent.tail).length < 0.001

    bone("Root", (0, 0, 0), (0, 0, 0.1))
    skeleton.edit_bones["Root"].use_deform = False
    bone("Pelvis", (0, 0.036, 0.51), (0, 0.026, 0.58), "Root")
    bone("Spine", (0, 0.026, 0.58), (0, 0.011, 0.69), "Pelvis")
    bone("Chest", (0, 0.011, 0.69), (0, 0.015, 0.81), "Spine")
    bone("Neck", (0, 0.015, 0.81), (0, -0.012, 0.872), "Chest")
    bone("Head", (0, -0.012, 0.872), (0, -0.023, 0.985), "Neck")

    for side, sign in (("L", 1), ("R", -1)):
        shoulder = (sign * fighter.shoulder, 0.028, 0.793)
        elbow = (sign * fighter.elbow, 0.008, 0.64)
        wrist = (sign * fighter.wrist, -0.055, 0.521)
        palm = (sign * fighter.hand, -0.073, 0.476)
        hip = (sign * 0.071, 0.035, 0.497)
        knee = (sign * 0.101, 0.031, 0.241)
        ankle = (sign * 0.11, 0.032, 0.062)
        bone(f"UpperArm.{side}", shoulder, elbow, "Chest")
        bone(f"Forearm.{side}", elbow, wrist, f"UpperArm.{side}")
        bone(f"Hand.{side}", wrist, palm, f"Forearm.{side}")
        for digit, landmarks in hand_paths(fighter.source, side).items():
            parent = f"Hand.{side}"
            for segment, (head, tail) in enumerate(zip(landmarks, landmarks[1:])):
                name = digit_name(digit, segment, side)
                bone(name, head / fighter.height, tail / fighter.height, parent)
                parent = name
        bone(f"Thigh.{side}", hip, knee, "Pelvis")
        bone(f"Shin.{side}", knee, ankle, f"Thigh.{side}")
        bone(f"Foot.{side}", ankle, (sign * 0.115, -0.081, 0.019), f"Shin.{side}")

    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def smoothstep(start, end, value):
    value = min(1.0, max(0.0, (value - start) / (end - start)))
    return value * value * (3 - 2 * value)


def weights_at(point, fighter, hands):
    x, _, z = point / fighter.height
    side, x = ("L" if x >= 0 else "R"), abs(x)
    # Keep the inner forearm independent from the adjacent belt and torso.
    # Above the elbow the junction broadens into the shoulders.
    shoulder_blend = smoothstep(0.637, 0.786, z)
    forearm_inner = fighter.wrist - (0.067 + 0.033 * smoothstep(0.52, 0.56, z))
    arm_inner = forearm_inner * (1 - shoulder_blend) + (fighter.shoulder - 0.016) * shoulder_blend
    arm_feather = 0.023 + 0.032 * shoulder_blend
    arm = smoothstep(arm_inner, arm_inner + arm_feather, x) * smoothstep(0.36, 0.395, z)
    arm *= 1 - smoothstep(0.8, 0.845, z)
    elbow = 1 - smoothstep(0.594, 0.688, z)
    wrist = 1 - smoothstep(0.496, 0.551, z)
    leg = 1 - smoothstep(fighter.coat_bottom + 0.025, 0.549, z)
    knee = smoothstep(0.192, 0.287, z)
    ankle = smoothstep(0.041, 0.091, z)
    spine = smoothstep(0.55, 0.64, z)
    chest = smoothstep(0.655, 0.743, z)
    neck = smoothstep(0.783, 0.847, z) * (1 - smoothstep(0.044, 0.117, x))
    head = smoothstep(0.827, 0.878, z)
    torso = 1 - arm
    leg_side = smoothstep(-0.027, 0.027, point.x / fighter.height)
    weights = {
        f"UpperArm.{side}": arm * (1 - elbow),
        f"Forearm.{side}": arm * elbow * (1 - wrist),
        "Pelvis": torso * (1 - leg) * (1 - spine),
        "Spine": torso * spine * (1 - chest),
        "Chest": torso * chest * (1 - neck) * (1 - head),
        "Neck": torso * chest * neck * (1 - head),
        "Head": torso * chest * head,
    }
    hand = arm * elbow * wrist
    if hand > 0:
        weights.update({name: hand * weight for name, weight in hand_weights(point, side, hands[side]).items()})
    for name, strength in (("Thigh", knee), ("Shin", (1 - knee) * ankle), ("Foot", (1 - knee) * (1 - ankle))):
        weights[f"{name}.L"] = torso * leg * strength * leg_side
        weights[f"{name}.R"] = torso * leg * strength * (1 - leg_side)
    return weights


def skin(mesh, rig, fighter):
    groups = {bone.name: mesh.vertex_groups.new(name=bone.name)
              for bone in rig.data.bones if bone.use_deform}
    hands = make_hand_weights(fighter.source)
    for vertex in mesh.data.vertices:
        weights = weights_at(vertex.co, fighter, hands)
        strongest = sorted(weights.items(), key=lambda entry: entry[1], reverse=True)[:4]
        total = sum(weight for _, weight in strongest)
        for name, weight in strongest:
            if weight > 0:
                groups[name].add([vertex.index], weight / total, "REPLACE")
    mesh.parent = rig
    modifier = mesh.modifiers.new("Al Ras skin", "ARMATURE")
    modifier.object = rig


def attach_weapon(rig, fighter):
    weapon = import_mesh(fighter.weapon, "AlRasWeapon")
    hand = rig.data.bones["Hand.R"]
    grip = Vector(GRIP_CENTERS[fighter.source])
    # The sword blade runs toward -Z in its source. The axe head is on +Z.
    shaft = grip_axis(fighter.source, "R") * (1 if fighter == RETAINER else -1)
    grip_orientation = Vector((0, 0, 1)).rotation_difference(shaft)
    weapon.matrix_world = (
        Matrix.Translation(grip)
        @ grip_orientation.to_matrix().to_4x4()
        @ Matrix.Scale(fighter.weapon_scale, 4)
        @ Matrix.Translation(-Vector(fighter.grip))
    )
    world = weapon.matrix_world.copy()
    weapon.parent = rig
    weapon.parent_type = "BONE"
    weapon.parent_bone = hand.name
    bpy.context.view_layer.update()
    weapon.matrix_world = world
    return weapon


NEUTRAL = {
    "UpperArm.L": (-1, 21, 0), "UpperArm.R": (-7, -18, 0),
    "Forearm.L": (-11, 1, 0), "Forearm.R": (-29, 0, 0),
}

GUARD = {
    "Pelvis": (1.5, 0, -5), "Chest": (4, 0, 8), "Head": (-2, 0, -3),
    "UpperArm.L": (-8, 17, 0), "UpperArm.R": (-18, -13, -5),
    "Forearm.L": (-20, 1, 0), "Forearm.R": (-53, -4, 9),
    "Thigh.L": (-5, 3, 0), "Thigh.R": (6, -2, 0),
    "Shin.L": (8, 0, 0), "Shin.R": (2, 0, 0),
}


def walk_pose(sign, passing=False):
    swing = 15 * sign
    if passing:
        return {
            "Pelvis": (0, 0, swing * -0.2), "Root": (0, 0, 0),
            "Chest": (2, 0, swing * 0.25), "Head": (-1, 0, swing * -0.13),
            "Thigh.L": (swing * -0.44, 1, 0), "Thigh.R": (swing * 0.44, -1, 0),
            "Shin.L": (24 if sign > 0 else 4, 0, 0),
            "Shin.R": (24 if sign < 0 else 4, 0, 0),
            "Foot.L": (-9 if sign > 0 else 0, 0, 0),
            "Foot.R": (-9 if sign < 0 else 0, 0, 0),
            "UpperArm.L": (swing * -0.58, 18, 0), "UpperArm.R": (swing * 0.35 - 6, -18, 0),
        }
    return {
        "Pelvis": (0, 0, swing * 0.2), "Chest": (3, 0, swing * -0.22),
        "Head": (-2, 0, swing * 0.12),
        "Thigh.L": (swing, 0, 0), "Thigh.R": (-swing, 0, 0),
        "Shin.L": (3 if sign < 0 else 11, 0, 0),
        "Shin.R": (3 if sign > 0 else 11, 0, 0),
        "Foot.L": (-swing, 0, 0), "Foot.R": (swing, 0, 0),
        "UpperArm.L": (swing * -0.7, 18, 0), "UpperArm.R": (swing * 0.42 - 6, -18, 0),
    }


def animate(rig, fighter, name, poses, neutral, *, boot_contacts=None):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data_create().action = action
    previous_rotations = {}
    for frame, changes, offset in poses:
        angles = neutral | changes
        fingers = finger_turns(fighter.source, name, frame)
        for bone in rig.pose.bones:
            orientation = bone.bone.matrix_local.to_quaternion()
            gesture = fingers.get(bone.name)
            if gesture is None:
                gesture = Euler(tuple(radians(value) for value in angles.get(bone.name, (0, 0, 0))), "XYZ").to_quaternion()
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = orientation.inverted() @ gesture @ orientation
        root = rig.pose.bones["Root"]
        root.location = root.bone.matrix_local.to_quaternion().inverted() @ Vector(offset)
        if boot_contacts is not None:
            bpy.context.view_layer.update()
            plant_defeat_stance(rig, boot_contacts, frame)
            weapon_settle = smoothstep(7, 20, frame)
            if weapon_settle > 0:
                aim_held_weapon(rig, fighter, Vector((-.59, -.79, -.17)).normalized(), weapon_settle)
        if name == "Ride":
            bpy.context.view_layer.update()
            for side, sign in (("L", 1), ("R", -1)):
                hold_rein(rig, fighter, side, sign)
                settle_boot(rig, fighter, side, sign)
        if name == "Brace" or (name == "Attack" and frame in (ATTACK_CONTACT_FRAME, 19)):
            bpy.context.view_layer.update()
            if name == "Brace":
                aimed = Vector((-.52, -.11, -.84))
            elif frame == ATTACK_CONTACT_FRAME:
                aimed = Vector((-.12, -.90, -.39)) if fighter == RETAINER else Vector((.24, -.94, -.20))
            else:
                aimed = Vector((.20, -.48, -.85)) if fighter == RETAINER else Vector((.68, -.67, -.32))
            aim_held_weapon(rig, fighter, aimed.normalized())
        for bone in rig.pose.bones:
            rotation = bone.rotation_quaternion.copy()
            if bone.name in previous_rotations:
                rotation.make_compatible(previous_rotations[bone.name])
            bone.rotation_quaternion = rotation
            previous_rotations[bone.name] = rotation
            bone.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=bone.name)
        root.keyframe_insert(data_path="location", frame=frame, group=root.name)
    return action


def aim_bone(bone, point):
    rotation = (bone.tail - bone.head).rotation_difference(point - bone.head)
    matrix = (rotation @ bone.matrix.to_quaternion()).to_matrix().to_4x4()
    matrix.translation = bone.head
    bone.matrix = matrix
    bpy.context.view_layer.update()


def aim_held_weapon(rig, fighter, target, weight=1):
    forearm = rig.pose.bones["Forearm.R"]
    hand = rig.pose.bones["Hand.R"]
    rest_shaft = grip_axis(fighter.source, "R")
    arm_axis = (forearm.tail - forearm.head).normalized()

    def shaft_in_pose():
        return (hand.matrix.to_quaternion() @ hand.bone.matrix_local.to_quaternion().inverted()) @ rest_shaft

    def turn(bone, correction):
        matrix = (correction @ bone.matrix.to_quaternion()).to_matrix().to_4x4()
        matrix.translation = bone.head
        bone.matrix = matrix
        bpy.context.view_layer.update()

    def around_arm(direction):
        return (direction - arm_axis * direction.dot(arm_axis)).normalized()

    shaft = shaft_in_pose()
    target = shaft.lerp(target, weight).normalized()
    current = around_arm(shaft)
    intended = around_arm(target)
    rotation = atan2(arm_axis.dot(current.cross(intended)), current.dot(intended))
    turn(forearm, Quaternion(arm_axis, max(radians(-68), min(radians(68), rotation))))
    correction = shaft_in_pose().rotation_difference(target)
    turn(hand, Quaternion().slerp(correction, min(1, radians(61) / max(correction.angle, .001))))


def mark_attack_contact(rig, fighter, weapon):
    # Use a striking edge rather than the weapon origin or the tip of its hilt.
    edge = Vector((-.164, 0, .574) if fighter == RETAINER else (.048, 0, -.076))
    marker = bpy.data.objects.get("AttackContact")
    if marker is None:
        marker = bpy.data.objects.new("AttackContact", None)
        bpy.context.collection.objects.link(marker)
    marker.parent = rig
    marker.location = rig.matrix_world.inverted() @ (weapon.matrix_world @ edge)
    marker.empty_display_type = "SPHERE"
    marker.empty_display_size = .037


def position_limb_tip(first, second, tip, target, pole):
    orientation = tip.matrix.to_quaternion()
    origin = first.head.copy()
    vector = target - origin
    direction = vector.normalized()
    reach = min(vector.length, first.length + second.length - .003)
    along = (first.length**2 - second.length**2 + reach**2) / (2 * reach)
    height = max(0, first.length**2 - along**2) ** .5
    hinge = origin + direction * along + (pole - direction * pole.dot(direction)).normalized() * height
    aim_bone(first, hinge)
    aim_bone(second, origin + direction * reach)
    transform = orientation.to_matrix().to_4x4()
    transform.translation = tip.head
    tip.matrix = transform
    bpy.context.view_layer.update()


def hold_rein(rig, fighter, side, sign):
    upper, forearm, hand = (rig.pose.bones[f"{part}.{side}"] for part in ("UpperArm", "Forearm", "Hand"))
    grip = Vector(GRIP_CENTERS[fighter.source])
    grip.x *= -sign
    # The rein tips and stirrup treads in the dromedary rig share the moving
    # space of RiderSocket. Their coordinates here are expressed in that space.
    control = Vector((sign * .225, -.458, .30))
    current_grip = hand.matrix @ hand.bone.matrix_local.inverted() @ grip
    position_limb_tip(upper, forearm, hand, hand.head + control - current_grip, Vector((sign * .32, .25, -1)))


def settle_boot(rig, fighter, side, sign):
    thigh, shin, foot = (rig.pose.bones[f"{part}.{side}"] for part in ("Thigh", "Shin", "Foot"))
    # Sole contact measured on the weighted boot surface of each seated pose.
    current = Vector((sign * .522, -.18, -.534) if fighter == LEADER else (sign * .494, -.118, -.514))
    sole = Vector((sign * .501, -.17, -.523))
    position_limb_tip(thigh, shin, foot, foot.head + sole - current, Vector((sign * .37, -1, 0)))


def plant_ankle(leg, target, side, pitch=0):
    thigh, shin, foot = leg
    hip = thigh.head.copy()
    direction = (target - hip).normalized()
    reach = min((target - hip).length, thigh.length + shin.length - .0003)
    along = (thigh.length**2 - shin.length**2 + reach**2) / (2 * reach)
    height = max(0, thigh.length**2 - along**2) ** .5
    pole = Vector((side * .13, -1, 0))
    bend = (pole - direction * pole.dot(direction)).normalized()
    aim_bone(thigh, hip + direction * along + bend * height)
    aim_bone(shin, hip + direction * reach)
    foot_rotation = Quaternion((1, 0, 0), pitch) @ foot.bone.matrix_local.to_quaternion()
    planted = foot_rotation.to_matrix().to_4x4()
    planted.translation = foot.head
    foot.matrix = planted
    bpy.context.view_layer.update()


def defeat_boot_contacts(mesh, rig, height):
    contacts = {}
    for side, sign in (("L", 1), ("R", -1)):
        ankle = rig.data.bones[f"Foot.{side}"].head_local
        contacts[side] = [vertex.co - ankle for vertex in mesh.data.vertices
                          if vertex.co.x * sign > 0 and vertex.co.z < height * .065]
    return contacts


def plant_defeat_stance(rig, boot_contacts, frame):
    # Step onto the left sole before lowering the right knee. The rear toe stays tucked.
    for side, sign in (("L", 1), ("R", -1)):
        front = side == "L"
        leg = tuple(rig.pose.bones[f"{name}.{side}"] for name in ("Thigh", "Shin", "Foot"))
        ankle = leg[-1].bone.head_local.copy()
        step = smoothstep(4 if front else 3, 13 if front else 15, frame)
        tuck = smoothstep(5, 19, frame)
        pitch = 0 if front else radians(47) * tuck
        sole_rotation = Quaternion((1, 0, 0), pitch)
        ground_height = -min((sole_rotation @ point).z for point in boot_contacts[side])
        ankle.x += sign * .019
        start_y = ankle.y + (-.03 if front else .07)
        ankle.y = start_y + ((-.34 if front else .405) - start_y) * step
        ankle.z = ground_height + .005 + sin(pi * step) * (.091 if front else .055)
        plant_ankle(leg, ankle, sign, pitch)


def defeat_poses(guard, hit, kneeling, hip_drop):
    stand = Vector((0, 0, -.029))
    recoil = Vector((0, .036, -.053))
    settle = Vector((-.027, .048, -hip_drop))
    for frame in range(1, 23):
        if frame <= 4:
            start, end = guard, hit
            offset_start, offset_end = stand, recoil
            weight = smoothstep(1, 4, frame)
        else:
            start, end = hit, kneeling
            offset_start, offset_end = recoil, settle
            weight = smoothstep(4, 20, frame)
        pose = {name: Vector(start.get(name, (0, 0, 0))).lerp(Vector(end.get(name, (0, 0, 0))), weight)
                for name in start.keys() | end.keys()}
        yield frame, pose, offset_start.lerp(offset_end, weight)


def animate_combat_stride(rig, fighter, name, neutral, reverse=False):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data.action = action
    bones = rig.pose.bones
    root = bones["Root"]
    duration = 20 if reverse else 18
    stride = 1.50 if reverse else 2.0
    stance = .58 if reverse else .45
    previous = {}
    fingers = finger_turns(fighter.source, name, 1)
    for frame in range(duration + 1):
        cycle = frame / duration
        swing = sin(cycle * 2 * pi)
        center = Vector((swing * .021, 0, -.12 + .026 * cos(cycle * 4 * pi)))
        root.location = root.bone.matrix_local.to_quaternion().inverted() @ center
        pose = neutral | {
            "Pelvis": (1, swing * -2, swing * -7),
            "Chest": (-3 if reverse else 13, swing * 2, swing * 6),
            "Head": (4 if reverse else -9, 0, -swing * 4),
            "UpperArm.L": (-9 - 18 * swing, 19, 0), "Forearm.L": (-36, 1, 0),
            "UpperArm.R": (-12 + 6 * swing, -18, 7), "Forearm.R": (-30, -4, 8),
        }
        for bone in bones:
            rest = bone.bone.matrix_local.to_quaternion()
            turn = fingers.get(bone.name)
            if turn is None:
                turn = Euler(tuple(radians(angle) for angle in pose.get(bone.name, (0, 0, 0))), "XYZ").to_quaternion()
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = rest.inverted() @ turn @ rest
        bpy.context.view_layer.update()
        for side, sign, offset in (("L", 1, 0), ("R", -1, .5)):
            leg = tuple(bones[f"{name}.{side}"] for name in ("Thigh", "Shin", "Foot"))
            phase = (cycle + offset) % 1
            reach = stride * stance * .5
            travel = -reach + stride * phase
            lift = 0.0
            if phase > stance:
                t = (phase - stance) / (1 - stance)
                travel = reach * (1 - 2 * t * t * (3 - 2 * t))
                lift = sin(pi * t) * (.135 if reverse else .185)
            ankle = leg[-1].bone.head_local.copy()
            ankle.x += sign * .008
            ankle.y += -travel if reverse else travel
            ankle.z += lift
            plant_ankle(leg, ankle, sign)
        for bone in bones:
            rotation = bone.rotation_quaternion.copy()
            if bone.name in previous:
                rotation.make_compatible(previous[bone.name])
            previous[bone.name] = rotation
            bone.rotation_quaternion = rotation
            bone.keyframe_insert("rotation_quaternion", frame=frame + 1, group=bone.name)
        root.keyframe_insert("location", frame=frame + 1, group=root.name)
    return action


def add_motion(rig, fighter, mesh):
    hold = (0, 0, 0)
    axe = fighter == RETAINER
    neutral = NEUTRAL | ({"Forearm.R": (-12, 0, 0)} if axe else {})
    guard = GUARD | ({"UpperArm.R": (-11, -7, 0), "Forearm.R": (-24, -4, 8)} if axe else {})
    brace = guard | {
        "Chest": (8, 0, 3), "Head": (-6, 0, -3),
        "UpperArm.L": (-17, 15, 6), "Forearm.L": (-33, 7, 6),
        "UpperArm.R": (5, 6, 2), "Forearm.R": (9, 3, -4), "Hand.R": (25, -9, 0),
    }
    windup = guard | {
        "Chest": (5, 1, -24), "Head": (-5, 2, 13), "UpperArm.R": (-41, 12, 4) if axe else (18, 12, 4),
        "Forearm.R": (-38 if axe else -72, -10, -5), "Hand.R": (0, -16, 5),
        "UpperArm.L": (-18, 13, 0), "Thigh.L": (8, 0, 0), "Thigh.R": (-9, 0, 0),
    }
    strike = guard | {
        "Chest": (12, -9, 28), "Head": (-6, 8, -16), "UpperArm.R": (-78, -8, 12),
        "Forearm.R": (-17, -8, 3), "Hand.R": (32, -12, 8) if axe else (-5, -12, 8),
        "UpperArm.L": (9, 22, 0), "Thigh.L": (-18, 0, 0), "Thigh.R": (13, -1, 0),
        "Shin.L": (20, 0, 0), "Shin.R": (10, 0, 0),
    }
    hit = guard | {
        "Pelvis": (-11, 0, -7), "Spine": (-8, 4, -7), "Head": (-16, -4, 6),
        "UpperArm.L": (-12, 8, -9), "UpperArm.R": (4, 10, 8), "Forearm.R": (-12, 0, 0),
    }
    defeated = guard | {
        "Pelvis": (2, -2, -4), "Spine": (15, 2, 4), "Chest": (8, -3, -4), "Head": (14, -4, 4),
        "UpperArm.L": (-24, 8, -13), "Forearm.L": (-19, 2, 6),
        "UpperArm.R": (-6, -23, 3), "Forearm.R": (-15, 0, -5),
    }
    seated = {
        "Chest": (8, -1, 0), "Head": (-3, 0, 0),
        "Thigh.L": (-60, -26, 13), "Thigh.R": (-60, 26, -13),
        "Shin.L": (70, 0, 0), "Shin.R": (70, 0, 0),
        "Foot.L": (-15, 0, 0), "Foot.R": (-15, 0, 0),
        "UpperArm.L": (-36, 14, -4), "UpperArm.R": (-36, -14, 4),
        "Forearm.L": (-43, 4, -5), "Forearm.R": (-43, -4, 5),
    }
    saddle_level = .08 - fighter.height * .51
    actions = [
        ("Idle", [(1, {}, hold), (29, {"Chest": (-1.1, 1.6, -1.6), "Head": (0.3, 0, 2)}, hold),
                  (57, {"Chest": (0.7, -1.1, 0.8), "Head": (-0.6, 0, -1.1)}, hold), (85, {}, hold)]),
        ("BattleIdle", [(1, guard, (0, 0, -0.029)),
                        (26, guard | {"Chest": (5, 1.2, 7)}, (0, 0, -0.024)),
                        (54, guard, (0, 0, -0.029))]),
        ("Walk", [(1, walk_pose(1), hold), (8, walk_pose(1, True), (0, 0, 0.028)),
                  (15, walk_pose(-1), hold), (22, walk_pose(-1, True), (0, 0, 0.028)), (29, walk_pose(1), hold)]),
        ("Guard", [(1, guard, (0, 0, -0.028)),
                   (17, guard | {"Head": (-3, 0, -3), "Forearm.R": (-28 if axe else -57, -3, 7)}, (0, 0, -0.02)),
                   (34, guard, (0, 0, -0.028))]),
        ("Brace", [(1, brace, (0, 0, -0.037)), (20, brace, (0, 0, -0.037))]),
        ("Talk", [(1, guard, (0, 0, -0.028)),
                  (12, guard | {"Head": (5, 1, -1), "UpperArm.L": (-18, 12, 0),
                               "Forearm.L": (-46, 1, 5)}, (0, 0, -0.028)),
                  (34, guard | {"Head": (-5, 3, -4), "Chest": (7, 0, 10),
                               "Forearm.L": (-26, 1, 2)}, (0, 0, -0.028)),
                  (60, guard, (0, 0, -0.028))]),
        ("Attack", [(1, guard, (0, 0, -0.029)), (11, windup, (0, 0.035, -0.04)),
                    (14, strike, (0, -0.06, -0.09)), (19, strike, (0, -0.02, -0.08)), (30, guard, (0, 0, -0.029))]),
        ("Hit", [(1, guard, (0, 0, -0.029)), (4, hit, (0, 0.073, -0.04)), (13, guard, (0, 0, -0.029))]),
        ("Dodge", [(1, guard, (0, 0, -0.029)),
                   (5, guard | {"Spine": (3, 22, 1), "Head": (0, -17, -2)}, (-0.15, 0.025, -0.085)),
                   (13, guard, (0, 0, -0.029))]),
        ("Ride", [(1, seated, (0, 0.06, saddle_level)),
                  (5, seated | {"Spine": (-6, -2, 0), "Head": (3, 0, -2)}, (0, 0.06, saddle_level)),
                  (9, seated | {"Spine": (5, 1, 0), "Head": (-2, 0, 2)}, (0, 0.06, saddle_level)),
                  (13, seated, (0, 0.06, saddle_level))]),
    ]
    clips = [animate(rig, fighter, name, poses, neutral) for name, poses in actions]
    contacts = defeat_boot_contacts(mesh, rig, fighter.height)
    clips.append(animate(rig, fighter, "Defeat", defeat_poses(guard, hit, defeated, fighter.defeat_hip_drop), neutral,
                         boot_contacts=contacts))
    clips.extend((animate_combat_stride(rig, fighter, "BattleAdvance", neutral),
                  animate_combat_stride(rig, fighter, "BattleRetreat", neutral, reverse=True)))
    rig.animation_data.action = None
    for action in clips:
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, 1, action)
        track.mute = action.name != "Guard"


def ground_support_poses(mesh, rig, weapon, fighter):
    """Bake the floor correction into each clip's vertical root curve."""
    scene = bpy.context.scene
    animation = rig.animation_data
    root = rig.pose.bones["Root"]
    up = (rig.matrix_world @ root.bone.matrix_local).to_3x3().inverted() @ Vector((0, 0, 1))
    vertical = max(range(3), key=lambda index: abs(up[index]))
    if any(abs(up[index]) > 1e-6 for index in range(3) if index != vertical):
        raise ValueError(f"{fighter.output} Root has no world-aligned vertical translation channel")

    foot_groups = {mesh.vertex_groups[f"Foot.{side}"].index for side in ("L", "R")}
    sole_indices = [vertex.index for vertex in mesh.data.vertices if vertex.co.z < fighter.height * .065 and
                    any(group.group in foot_groups and group.weight >= .15 for group in vertex.groups)]
    if not sole_indices:
        raise ValueError(f"{fighter.output} has no weighted sole vertices")

    animation.use_nla = False
    for label in GROUND_CONTACT_CLIPS:
        strip, = animation.nla_tracks[label].strips
        animation.action = strip.action
        animation.action_slot = strip.action_slot
        start, end = map(round, strip.action.frame_range)
        heights = []
        for frame in range(start, end + 1):
            scene.frame_set(frame)
            posed = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            lowest = min((posed.matrix_world @ posed.data.vertices[index].co).z for index in sole_indices)
            heights.append((root.location[vertical], max(0, FLOOR_CLEARANCE - lowest)))

        channel = strip.action.layers[0].strips[0].channelbag(strip.action_slot)
        curve = channel.fcurves.find(root.path_from_id("location"), index=vertical)
        curve.keyframe_points.clear()
        curve.keyframe_points.add(len(heights))
        for index, (key, (height, lift)) in enumerate(zip(curve.keyframe_points, heights, strict=True)):
            previous = heights[max(0, index - 1)][1]
            following = heights[min(index + 1, len(heights) - 1)][1]
            # Ease the correction when contact switches between feet. Use
            # its upper bound so smoothing cannot reintroduce a sunk sole.
            lift = max(lift, (previous + 2 * lift + following) / 4)
            key.co = start + index, height + up[vertical] * lift
            key.interpolation = "LINEAR"
        curve.update()

    attack, = animation.nla_tracks["Attack"].strips
    animation.action = attack.action
    animation.action_slot = attack.action_slot
    scene.frame_set(ATTACK_CONTACT_FRAME)
    bpy.context.view_layer.update()
    mark_attack_contact(rig, fighter, weapon)
    animation.action = None
    animation.use_nla = True
    scene.frame_set(1)


def save_fighter(mesh, rig, weapon, folder_blend, folder_glb, fighter):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.preferences.filepaths.use_file_compression = True
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(folder_blend / f"{fighter.output}.blend"), compress=True)

    for track in rig.animation_data.nla_tracks:
        track.mute = False
    export_cel_gltf(
        mesh,
        props=(weapon,),
        filepath=str(folder_glb / f"{fighter.output}.glb"),
        export_format="GLB",
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=True,
    )


def build(fighter):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = import_mesh(fighter.source, fighter.output)
    height = max(vertex.co.z for vertex in mesh.data.vertices)
    mesh.data.transform(Matrix.Scale(fighter.height / height, 4))
    rig = build_rig(fighter)
    skin(mesh, rig, fighter)
    weapon = attach_weapon(rig, fighter)
    add_motion(rig, fighter, mesh)

    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 1
    scene.frame_end = 85
    scene.frame_set(1)
    ground_support_poses(mesh, rig, weapon, fighter)
    SOURCES.mkdir(parents=True, exist_ok=True)
    ARCHIVES.mkdir(parents=True, exist_ok=True)
    save_fighter(mesh, rig, weapon, SOURCES, ARCHIVES, fighter)


def ground_saved_fighter(fighter, output):
    bpy.ops.wm.open_mainfile(filepath=str(SOURCES / f"{fighter.output}.blend"), load_ui=False)
    mesh = bpy.data.objects[fighter.output]
    rig = mesh.parent
    weapon = bpy.data.objects["AlRasWeapon"]
    ground_support_poses(mesh, rig, weapon, fighter)
    save_fighter(mesh, rig, weapon, output, output, fighter)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ground-saved-scenes", type=Path, metavar="OUTPUT_DIRECTORY",
                        help="Ground the existing rigs and export copies into a separate directory")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.ground_saved_scenes:
        output = args.ground_saved_scenes.resolve()
        if output in (SOURCES.resolve(), MODELS.resolve(), ARCHIVES.resolve(), MESHY_ORIGINALS.resolve()):
            parser.error("The grounding pass requires a separate directory for its output copies")
        output.mkdir(parents=True, exist_ok=True)
        for fighter in (LEADER, RETAINER):
            ground_saved_fighter(fighter, output)
    else:
        for fighter in (LEADER, RETAINER):
            build(fighter)
