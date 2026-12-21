"""Fit the captain's approved scabbard and bake a visible waist draw."""

from math import atan2, radians

import bpy
from mathutils import Matrix, Quaternion, Vector

from hero_battle import aim_limb, set_orientation
from retarget_cassim_mixamo import HIPS, Pose, apply_pose, ease, ground_pose, mixamo
from rig_al_ras_bala import LEADER, import_mesh


DRAW_INTERVALS = 48
DRAW_SWAP = 10
DRAW_CLEAR = 30
DRAW_JOIN = 36
SHEATHED = {"ApproachSheathed", "GuardSheathed", "TalkSheathed"}
POMMEL = Vector((.018, 0, .492))
MOUTH = Vector((.002, 0, .246))
BRACE = Vector((.025, -.008, .178))
TIP = Vector((-.065, 0, -.497))
SCABBARD_COLLAR = Vector((-.220, -.160, .978))
DRAW_AXIS = Vector((.54, -.23, .81)).normalized()
EXTRACTION = .749
POMMEL_POLE = Vector((-1, .18, -.22))
RELEASE_POLE = Vector((-.85, -.15, .30))
UPPER_BONES = tuple(mixamo(part) for part in ("Spine", "Neck", "Head", "LeftShoulder", "RightShoulder",
                                              "LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"))


def attach(parent, name, local):
    marker = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(marker)
    marker.parent = parent
    marker.location = local
    marker.empty_display_size = .018
    return marker


def leather_hanger(rig):
    vertices = []
    faces = []
    for front in (-1, 1):
        # Two leather tabs bridge the forward belt to the brass throat.
        belt = Vector((-.192 + front * .028, -.133, SCABBARD_COLLAR.z + .084))
        throat = SCABBARD_COLLAR - DRAW_AXIS * .036 + Vector((front * .013, .010, 0))
        bow = (belt + throat) * .5 + Vector((-.009, -.012, .006))
        first = len(vertices)
        for center in (belt, bow, throat):
            for y, z in ((-.014, -.004), (.014, -.004), (.014, .004), (-.014, .004)):
                vertices.append(center + Vector((0, y, z)))
        faces.extend(((first + 3, first + 2, first + 1, first), tuple(range(first + 8, first + 12))))
        for ring in (first, first + 4):
            for a in range(4):
                b = (a + 1) % 4
                faces.append((ring + a, ring + b, ring + b + 4, ring + a + 4))

    mesh = bpy.data.meshes.new("Leather sword hanger")
    mesh.from_pydata(vertices, [], [tuple(reversed(face)) for face in faces])
    mesh.update()
    material = bpy.data.materials.new("Bala brown leather")
    material.diffuse_color = (.27, .12, .050, 1)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = material.diffuse_color
    shader.inputs["Roughness"].default_value = .83
    mesh.materials.append(material)
    hanger = bpy.data.objects.new("AlRasSwordHanger", mesh)
    bpy.context.collection.objects.link(hanger)
    hanger.parent = rig
    hanger.parent_type = "BONE"
    hanger.parent_bone = HIPS
    bpy.context.view_layer.update()
    hanger.matrix_world = Matrix.Identity(4)
    return hanger


def lift_blade(first, last, fraction, grip):
    start = first.to_quaternion()
    end = last.to_quaternion()
    shaft = Vector((0, 0, 1))
    edge = Vector((1, 0, 0))
    first_shaft, last_shaft = start @ shaft, end @ shaft
    swing = first_shaft.rotation_difference(last_shaft)
    transported_edge = swing @ start @ edge
    target_edge = end @ edge
    twist = atan2(last_shaft.dot(transported_edge.cross(target_edge)), transported_edge.dot(target_edge))
    partial_swing = Quaternion().slerp(swing, fraction)
    transported = Quaternion(partial_swing @ first_shaft, twist * fraction) @ partial_swing @ start
    # Favour the shortest overall turn while keeping the rising tip forward of the chest.
    rotation = start.slerp(end, fraction).slerp(transported, .40)
    matrix = rotation.to_matrix().to_4x4() @ Matrix.Scale(LEADER.weapon_scale, 4)
    position = (first @ grip).lerp(last @ grip, fraction)
    position += Vector((0, -.080, -.180)) * (2 * fraction * (1 - fraction))
    matrix.translation = position - matrix.to_3x3() @ grip
    return matrix


def palm_frame(length, dorsal):
    across = dorsal.cross(length).normalized()
    along = across.cross(dorsal).normalized()
    return Matrix((along, across, dorsal)).transposed().to_quaternion()


class DrawArm:
    def __init__(self, rig, side, grip):
        self.side = side
        self.grip = grip
        self.shoulder, self.arm, self.forearm, self.hand = (
            rig.pose.bones[mixamo(side + name)] for name in ("Shoulder", "Arm", "ForeArm", "Hand")
        )
        prefix = mixamo(side + "Hand")
        self.digits = tuple(bone for bone in rig.pose.bones if bone.name.startswith(prefix) and bone != self.hand)
        self.pole = Vector((-.78 if side == "Right" else .78, .09, -.62))

    def place(self, target, rotation, pressure=1, pole=None):
        reach = self.arm.length + self.forearm.length
        stretch = (target - self.arm.head).length - (reach - .018)
        if stretch > 0:
            clavicle = self.arm.head - self.shoulder.head
            goal = target - self.shoulder.head
            turn = clavicle.rotation_difference(goal)
            angle = min(turn.angle, .80, stretch * 20)
            set_orientation(self.shoulder, Quaternion(turn.axis, angle) @ self.shoulder.matrix.to_quaternion())
        aim_limb(self.arm, self.forearm, target, self.pole if pole is None else pole)
        set_orientation(self.hand, rotation)
        if pressure is not None:
            self.grip.curl(self.side, pressure)
        return (self.hand.head - target).length

    def open_fingers(self, weight=1):
        # Open digits use the actor's rest shapes, independent of the clip's original grip.
        for bone in self.digits:
            bone.rotation_quaternion = bone.rotation_quaternion.slerp(Quaternion(), weight)
        bpy.context.view_layer.update()


class LeaderScabbard:
    def __init__(self, rig, sword, grip, guard, standing, body, soles):
        self.right = DrawArm(rig, "Right", grip)
        self.left = DrawArm(rig, "Left", grip)
        apply_pose(rig, Pose({}, Vector()))
        self.main_wrist = sword.matrix_world.inverted() @ self.right.hand.matrix
        self.draw_wrist = (Matrix.Translation(grip.target.location) @ grip.left_orientation.to_matrix().to_4x4()
                           @ Matrix.Scale(1 / LEADER.weapon_scale, 4))
        self.blade_grip = self.draw_wrist @ grip.left_palm
        local_up = Vector((0, 0, 1))
        rotation = local_up.rotation_difference(DRAW_AXIS) @ Quaternion(local_up, radians(225))
        blade = rotation.to_matrix().to_4x4() @ Matrix.Scale(LEADER.weapon_scale, 4)
        blade.translation = SCABBARD_COLLAR - blade.to_3x3() @ MOUTH

        self.scabbard = import_mesh("al-ras-scabbard", "AlRasScabbard")
        fitted = Matrix.Translation(Vector((-.025, 0, -.132))) @ Matrix.Diagonal((1, 1, .755, 1))
        self.scabbard.parent = rig
        self.scabbard.parent_type = "BONE"
        self.scabbard.parent_bone = HIPS
        bpy.context.view_layer.update()
        self.scabbard.matrix_world = blade @ fitted
        self.hanger = leather_hanger(rig)

        self.sheathed = sword.copy()
        self.sheathed.name = "AlRasSheathedWeapon"
        bpy.context.collection.objects.link(self.sheathed)
        self.sheathed.parent = self.scabbard
        self.sheathed.parent_type = "OBJECT"
        self.sheathed.parent_bone = ""
        self.sheathed.matrix_parent_inverse = Matrix.Identity(4)
        self.sheathed.matrix_basis = fitted.inverted()
        self.mouth = attach(self.scabbard, "ScabbardMouth", fitted.inverted() @ MOUTH)
        self.drawn = sword.copy()
        self.drawn.name = "AlRasDrawWeapon"
        bpy.context.collection.objects.link(self.drawn)
        self.drawn.parent = rig
        self.drawn.parent_type = "BONE"
        self.drawn.parent_bone = self.left.hand.name
        self.drawn.matrix_parent_inverse = Matrix.Identity(4)
        bpy.context.view_layer.update()
        self.drawn.matrix_world = self.left.hand.matrix @ self.draw_wrist.inverted()
        attach(self.drawn, "LeftDrawSwordPommel", POMMEL)
        attach(self.drawn, "LeftDrawSwordTip", TIP)
        attach(self.drawn, "LeftDrawGrip", grip.target.location)
        attach(self.sheathed, "SheathedSwordPommel", POMMEL)
        attach(sword, "DrawSwordPommel", POMMEL)
        cap = max((vertex.co for vertex in sword.data.vertices if vertex.co.z >= .471),
                  key=lambda point: (blade @ point).z).copy()
        self.cap = attach(self.sheathed, "PommelTop", cap)
        right_index = rig.pose.bones[mixamo("RightHandIndex1")]
        right_middle = rig.pose.bones[mixamo("RightHandMiddle1")]
        right_ring = rig.pose.bones[mixamo("RightHandRing1")]
        right_pinky = rig.pose.bones[mixamo("RightHandPinky1")]
        finger_axis = (right_middle.head - self.right.hand.head).normalized()
        dorsal = finger_axis.cross(right_index.head - right_pinky.head).normalized()
        rest_rotation = self.right.hand.matrix.to_quaternion()
        self.open_frame = palm_frame(finger_axis, dorsal).inverted() @ rest_rotation
        knuckles = (right_index.head + right_middle.head + right_ring.head) / 3
        body_inverse = body.matrix_world.inverted()
        inward = (body_inverse.to_3x3() @ dorsal).normalized()
        for fraction in (.69, .62, .55):
            center = self.right.hand.head.lerp(knuckles, fraction)
            origin = body_inverse @ (center - dorsal * .050)
            hit, surface, _, _ = body.ray_cast(origin, inward, distance=.078)
            if hit:
                break
        if not hit:
            raise ValueError("The open right palm does not cover its contact point on the skin")
        palm = body.matrix_world @ surface
        self.open_palm = self.right.hand.matrix.inverted() @ palm
        palm_marker = attach(rig, "RightPalmContact", Vector())
        palm_marker.parent_type = "BONE"
        palm_marker.parent_bone = self.right.hand.name
        bpy.context.view_layer.update()
        palm_marker.matrix_world = Matrix.Translation(palm)

        world_brace = blade @ BRACE
        tangent = (world_brace - self.right.arm.head).normalized()
        orientation = finger_axis.rotation_difference(tangent) @ rest_rotation
        self.brace_rotation = rotation.inverted() @ orientation
        self.brace = attach(self.sheathed, "ScabbardHandGrip", blade.inverted() @ (world_brace - orientation @ grip.right_palm))
        bpy.context.view_layer.update()

        apply_pose(rig, standing)
        ground_pose(rig, body, soles, plant=True)
        self.hold_pommel()
        first_wrist = self.sheathed.matrix_world.inverted() @ self.right.hand.head
        self.pommel = attach(self.sheathed, "PommelHandGrip", first_wrist)

        apply_pose(rig, guard)
        ground_pose(rig, body, soles, plant=True)
        grip.place_limbs(None)
        self.guard = sword.matrix_world.copy()
        self.guard_right_pole = (self.right.forearm.head - self.right.arm.head).normalized()
        self.cleared = None

    def hold_pommel(self):
        shaft = self.sheathed.matrix_world.to_quaternion() @ Vector((0, 0, 1))
        dorsal = Vector((0, 0, 1)).lerp(shaft, .20).normalized()
        contact = self.cap.matrix_world.translation + dorsal * .003
        rotation = palm_frame(contact - self.right.arm.head, dorsal) @ self.open_frame
        # Palm orientation and the forearm share one effective axis. Short fixed-point iterations
        # keep the contact on the cap as the shoulders move while walking or speaking.
        for _ in range(6):
            target = contact - rotation @ self.open_palm
            self.right.place(target, rotation, pressure=None, pole=POMMEL_POLE)
            length = self.right.hand.head - self.right.forearm.head
            rotation = palm_frame(length, dorsal) @ self.open_frame
        target = contact - rotation @ self.open_palm
        error = self.right.place(target, rotation, pressure=None, pole=POMMEL_POLE)
        self.right.open_fingers()
        return error

    def draw(self, frame):
        seat = self.sheathed.matrix_world.copy()
        braced = ease(frame / 8)
        brace_rotation = seat.to_quaternion() @ self.brace_rotation
        right_target = self.brace.matrix_world.translation.copy()
        if frame <= DRAW_SWAP:
            wrist = seat @ self.draw_wrist
            ready = ease((frame - 1) / (DRAW_SWAP - 1))
            if braced < 1:
                self.hold_pommel()
                right_target = self.right.hand.head.lerp(right_target, braced)
                brace_rotation = self.right.hand.matrix.to_quaternion().slerp(brace_rotation, braced)
            self.right.place(right_target, brace_rotation, pressure=.74 * braced,
                             pole=POMMEL_POLE.lerp(self.right.pole, braced))
            if not ready:
                return 0
            left_target = self.left.hand.head.lerp(wrist.translation, ready)
            left_rotation = self.left.hand.matrix.to_quaternion().slerp(wrist.to_quaternion(), ready)
            return self.left.place(left_target, left_rotation, pressure=ready)

        extraction = ease((frame - DRAW_SWAP) / (DRAW_CLEAR - DRAW_SWAP))
        seat.translation += (seat.to_quaternion() @ Vector((0, 0, EXTRACTION))) * extraction
        settle = ease((frame - DRAW_JOIN) / (DRAW_INTERVALS - DRAW_JOIN))
        right_pole = self.right.pole
        if frame > DRAW_CLEAR:
            rise = ease((frame - DRAW_CLEAR) / (DRAW_INTERVALS - DRAW_CLEAR))
            seat = lift_blade(self.cleared, self.guard, rise, self.blade_grip)
            release = ease((frame - DRAW_CLEAR) / 3)
            right_target += Vector((0, .16, -.04)) * release
            right_pole = right_pole.lerp(RELEASE_POLE, release * ease((44 - frame) / 7))
        wrist = seat @ self.draw_wrist
        error = self.left.place(wrist.translation, wrist.to_quaternion())
        if frame == DRAW_CLEAR:
            self.cleared = self.drawn.matrix_world.copy()
        right_on_sword = self.drawn.matrix_world @ self.main_wrist
        right_target = right_target.lerp(right_on_sword.translation, settle)
        right_rotation = brace_rotation.slerp(right_on_sword.to_quaternion(), settle)
        self.right.place(right_target, right_rotation, pressure=.74 + .26 * settle,
                         pole=right_pole.lerp(self.guard_right_pole, settle))
        return error


def intro_clips(clips, walk):
    combat = clips["BattleIdle"][0]
    standing = clips["Idle"][0]
    talk = [standing.blend(pose, .38) for pose in clips["Talk"]]
    standing_loop = [standing.blend(pose, .65) for pose in clips["Idle"]]
    draw = []
    for frame in range(DRAW_INTERVALS + 1):
        settle = ease((frame - DRAW_SWAP) / (DRAW_INTERVALS - DRAW_SWAP))
        straighten = ease(frame / DRAW_SWAP) * ease((DRAW_INTERVALS - frame) / 14)
        pose = talk[0].blend(combat, settle).blend(standing, straighten)
        # Turn towards the right side of the belt for the cross-draw, then unwind as the blade clears.
        reach = ease(frame / DRAW_SWAP) * ease((DRAW_CLEAR - frame) / (DRAW_CLEAR - DRAW_SWAP))
        if reach:
            tilt = Quaternion((0, 0, 1), -.16 * reach) @ Quaternion((0, 1, 0), -.15 * reach)
            pose = Pose({name: tilt @ rotation if name.startswith(UPPER_BONES) else rotation
                         for name, rotation in pose.rotations.items()}, pose.travel)
        draw.append(pose)
    return {
        "ApproachSheathed": walk,
        "GuardSheathed": standing_loop,
        "TalkSheathed": talk,
        "DrawGreatSword": draw,
    }
