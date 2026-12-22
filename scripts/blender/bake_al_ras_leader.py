"""Phase 3.4 — Build the Al-Ras captain's standardized 67-bone rig (with ForeArmTwist.L/R),
5 facial morphs, 1024px PBR textures (body, 3 swords, scabbard), 15 preserved/recalibrated
empty markers, 60 Hz closed-chain DrawGreatSword & Attack, and full Mixamo/Rokoko clip catalog.

Outputs:
  - sources/3d/al-ras-leader-mixamo.blend
  - public/models/al-ras-leader-mixamo.glb

Run with Blender 5.3:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background \
        --factory-startup --disable-autoexec --python-exit-code 1 \
        --python scripts/blender/bake_al_ras_leader.py
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from al_ras_hands import GRIP_CENTERS, finger_turns, grip_axis
from al_ras_leader_sheath import (
    BRACE,
    DRAW_CLEAR,
    DRAW_INTERVALS,
    DRAW_JOIN,
    DRAW_SWAP,
    EXTRACTION,
    POMMEL_POLE,
    RELEASE_POLE,
    SHEATHED,
    UPPER_BONES,
    lift_blade,
    palm_frame,
)
from djinns_rig_pipeline import (
    HIPS,
    MESHY_DIR,
    MIXAMO_DIR,
    ROKOKO_ROOT,
    ROOT,
    SOURCES_3D,
    PoseSample,
    add_facial_shape_keys,
    add_forearm_twist_bones,
    apply_finger_grip,
    apply_forearm_twist,
    apply_pose,
    build_kneel_defeat,
    build_lateral_dodge,
    build_leap_back,
    build_mount_camel,
    build_seated_ride,
    build_start_transition,
    build_stop_transition,
    capture_current_pose,
    clear_all_nla_and_actions,
    clone_nla_alias,
    ease,
    export_character_rig_and_blend,
    find_sole_vertices,
    load_mocap_take,
    make_relaxed_hand_pose,
    make_weapon_grip_pose,
    measure_sole_floor,
    mixamo,
    rest_rotations,
    restore_meshy_pbr_material,
    sample_sequence,
    set_pose_bone_orientation,
    solve_two_bone_ik,
    stabilize_pelvis_and_feet,
    verify_reimported_glb,
)
from hero_battle import aim_limb, set_orientation
from retarget_al_ras_leader_mixamo import (
    ATTACK_CONTACT,
    ATTACK_INTERVALS,
    SHAFT,
    blade_orientation,
    drive_lunge,
    grip_pole,
)
from retarget_cassim_mixamo import legacy_map
from rig_al_ras_bala import LEADER


FPS_SOURCE = 30
FPS_SCENE = 60

GREAT_SWORD = MIXAMO_DIR / "al-ras-leader/Great Sword Pack.zip"
ACTION_ADV = MIXAMO_DIR / "cassim/Action Adventure Pack.zip"
ROKOKO_LAWYER = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\COURTROOM\MIXAMO\Lawyer_01_mixamo.fbx"

PRESERVED_MARKERS = (
    "AttackContact",
    "LeftHandGrip",
    "SwordEdgeContact",
    "SwordSpineContact",
    "SwordTip",
    "DrawSwordPommel",
    "LeftDrawGrip",
    "LeftDrawSwordPommel",
    "LeftDrawSwordTip",
    "PommelHandGrip",
    "PommelTop",
    "RightPalmContact",
    "ScabbardHandGrip",
    "ScabbardMouth",
    "SheathedSwordPommel",
)


def _ground_pose_soles(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    all_soles: tuple[int, ...],
    *,
    plant: bool = True,
) -> None:
    floor = measure_sole_floor(body, all_soles)
    if plant or floor < 0.001:
        lift = 0.002 - floor
        hips_pb = rig.pose.bones[HIPS]
        hips_pb.location += hips_pb.bone.matrix_local.to_quaternion().inverted() @ Vector((0.0, 0.0, lift))
        bpy.context.view_layer.update()


def _warp_leader_attack(raw_samples: list[PoseSample], guard: PoseSample) -> list[PoseSample]:
    """Warp Great Sword attack so the fast cut peaks at ATTACK_CONTACT (13/29) and blends with guard."""
    contact = ATTACK_CONTACT / float(ATTACK_INTERVALS)
    warped: list[PoseSample] = []
    for index in range(ATTACK_INTERVALS + 1):
        phase = index / float(ATTACK_INTERVALS)
        src_phase = (
            0.36 * phase / contact
            if phase < contact
            else 0.36 + 0.64 * (phase - contact) / (1.0 - contact)
        )
        sample = sample_sequence(raw_samples, src_phase)
        # Keep horizontal travel compact (0.48x like legacy) relative to first frame
        origin_xy = Vector((raw_samples[0].travel.x, raw_samples[0].travel.y, 0.0))
        sample.travel.x = origin_xy.x + (sample.travel.x - origin_xy.x) * 0.48
        sample.travel.y = origin_xy.y + (sample.travel.y - origin_xy.y) * 0.48
        w = ease(index / 4.0) * ease((ATTACK_INTERVALS - index) / 6.0)
        warped.append(guard.blend(sample, w))
    warped[0] = guard.copy()
    warped[-1] = guard.copy()
    return warped


class LeaderTwoHandedGrip:
    """Preserves the calibrated AlRasWeapon & markers in al-ras-leader-mixamo.blend while solving two-handed IK."""

    def __init__(self, rig: bpy.types.Object, weapon: bpy.types.Object, guard: PoseSample):
        self.rig = rig
        self.weapon = weapon
        self.bones = rig.pose.bones
        self.right = self.bones[mixamo("RightHand")]
        self.left = self.bones[mixamo("LeftHand")]

        rest_center = Vector(GRIP_CENTERS[LEADER.source])
        self.right_palm = self.right.bone.matrix_local.inverted() @ rest_center
        rest_center_l = rest_center.copy()
        rest_center_l.x *= -1.0
        self.left_palm = self.left.bone.matrix_local.inverted() @ rest_center_l

        self.forward: dict[str, Vector] = {}
        for side, hand in (("Right", self.right), ("Left", self.left)):
            knuckle = self.bones[mixamo(side + "HandMiddle1")].bone.head_local
            self.forward[side] = (hand.bone.matrix_local.inverted() @ knuckle).normalized()
        self.left_axis = self.left.bone.matrix_local.to_quaternion().inverted() @ grip_axis(LEADER.source, "L")

        # Measure existing calibrated weapon-in-hand transform in REST pose
        apply_pose(rig, PoseSample({}, Vector()))
        self.weapon_in_hand = self.right.matrix.to_quaternion().inverted() @ self.weapon.matrix_world.to_quaternion()

        # Preserve existing calibrated markers on AlRasWeapon
        self.target = bpy.data.objects["LeftHandGrip"]
        self.edge = bpy.data.objects["SwordEdgeContact"]

        apply_pose(rig, guard)
        self.ready_orientation = blade_orientation((0.20, 0.42, -0.886), (-0.78, -0.31, -0.34))
        set_orientation(self.right, self.ready_orientation @ self.weapon_in_hand.inverted())
        orientation = self.left.matrix.to_quaternion()
        blade_frame = self.weapon.matrix_world.to_quaternion()
        axis = orientation @ self.left_axis
        shaft = blade_frame @ SHAFT
        aligned = axis.rotation_difference(shaft if axis.dot(shaft) > 0 else -shaft) @ orientation
        aligned = Quaternion(shaft, math.radians(42.0)) @ aligned
        self.left_orientation = blade_frame.inverted() @ aligned

        # Recalibrate LeftHandGrip local offset if needed while preserving the exact object
        # (Use existing calibrated LeftHandGrip from drawn/weapon so DrawGreatSword handoff stays exact)
        drawn = bpy.data.objects["AlRasDrawWeapon"]
        apply_pose(rig, PoseSample({}, Vector()))
        self.left_orientation = drawn.matrix_world.to_quaternion().inverted() @ self.left.matrix.to_quaternion()

        apply_pose(rig, guard)
        set_orientation(self.right, self.ready_orientation @ self.weapon_in_hand.inverted())
        blade_frame = self.weapon.matrix_world.to_quaternion()
        self.attack_axes: list[tuple[float, Quaternion]] = [(0.0, blade_frame)]
        for frame, direction, edge in (
            (8.0, (0.35, -0.48, -0.80), (-0.71, -0.28, -0.16)),
            (10.0, (0.38, 0.55, -0.74), (0.20, -0.26, -0.945)),
            (float(ATTACK_CONTACT), (-0.19, 0.94, 0.28), (0.20, 0.04, -0.96)),
            (19.0, (0.30, 0.57, 0.76), None),
        ):
            previous = self.attack_axes[-1][1]
            axis_v = Vector(direction).normalized()
            rot = blade_orientation(axis_v, edge) if edge else (previous @ SHAFT).rotation_difference(axis_v) @ previous
            self.attack_axes.append((frame, rot))
        self.attack_axes.append((float(ATTACK_INTERVALS), blade_frame))

        mapping = legacy_map()
        curls = finger_turns(LEADER.source, "Ride", 1)
        self.fingers: dict[str, Quaternion] = {}
        for joint, old in mapping.items():
            if old in curls and joint in self.bones:
                reference = self.bones[joint].bone.matrix_local.to_quaternion()
                self.fingers[joint] = reference.inverted() @ curls[old] @ reference

    def orient_attack(self, frame: float) -> None:
        for (start, first), (end, last) in zip(self.attack_axes, self.attack_axes[1:]):
            if frame <= end:
                fraction = (frame - start) / (end - start)
                rotation = first.slerp(last, fraction)
                set_orientation(self.right, rotation @ self.weapon_in_hand.inverted())
                return

    def curl(self, side: str, strength: float = 1.0) -> None:
        prefix = mixamo(side + "Hand")
        for joint, rotation in self.fingers.items():
            if joint.startswith(prefix):
                self.bones[joint].rotation_quaternion = self.bones[joint].rotation_quaternion.slerp(rotation, strength)
        bpy.context.view_layer.update()

    def place_limbs(self, attack_frame: float | None, *, brace: float = 0.0) -> float:
        right_arm, right_forearm = (self.bones[mixamo("Right" + part)] for part in ("Arm", "ForeArm"))
        left_arm, left_forearm = (self.bones[mixamo("Left" + part)] for part in ("Arm", "ForeArm"))
        if attack_frame is None:
            sword_q = self.ready_orientation @ Quaternion(SHAFT, math.radians(-60.0) * brace)
            set_orientation(self.right, sword_q @ self.weapon_in_hand.inverted())
        else:
            clearance = ease((attack_frame - 3.0) / 4.0) * ease((12.0 - attack_frame) / 2.0)
            if clearance:
                wrist = self.right.head + Vector((-0.073, -0.03, 0.0)) * clearance
                aim_limb(right_arm, right_forearm, wrist, Vector((-0.75, 0.10, -0.65)))
            self.orient_attack(attack_frame)

        target = self.target.matrix_world.translation.copy()
        reach = left_arm.length + left_forearm.length - 0.014
        blend = (
            ease(attack_frame / 4.0) * ease((ATTACK_INTERVALS - attack_frame) / 5.0)
            if attack_frame is not None
            else 0.0
        )
        orientation = self.right.matrix.to_quaternion()
        pole = (right_forearm.head - right_arm.head).normalized().lerp(Vector((-0.75, 0.10, -0.65)).normalized(), blend)
        wrist = self.right.head.copy()
        palm = orientation @ self.forward["Right"]
        if attack_frame is None:
            bend = (wrist - right_forearm.head).angle(palm)
            if brace or bend > 0.85:
                neutral_elbow = wrist - palm * right_forearm.length - right_arm.head
                neutral_wrist = right_arm.head + neutral_elbow.normalized() * right_arm.length + palm * right_forearm.length
                wrist = wrist.lerp(neutral_wrist, 0.72 * ease((bend - 0.85) / 0.70))
        offset = target + wrist - self.right.head - left_arm.head
        wrist += offset.normalized() * min(0.0, reach - offset.length)
        pole = grip_pole(right_arm, right_forearm, wrist, palm, pole)
        aim_limb(right_arm, right_forearm, wrist, pole)
        set_orientation(self.right, orientation)

        target = self.target.matrix_world.translation.copy()
        pole = left_forearm.head - left_arm.head if attack_frame is None else Vector((0.75, 0.10, -0.65))
        if attack_frame is not None:
            pole = (left_forearm.head - left_arm.head).normalized().lerp(pole.normalized(), blend)
        orientation = self.weapon.matrix_world.to_quaternion() @ self.left_orientation
        pole = grip_pole(left_arm, left_forearm, target, orientation @ self.forward["Left"], pole)
        aim_limb(left_arm, left_forearm, target, pole)
        set_orientation(self.left, orientation)
        for joint, rotation in self.fingers.items():
            self.bones[joint].rotation_quaternion = rotation
        bpy.context.view_layer.update()
        return (self.left.head - target).length


class _DrawArm:
    def __init__(self, rig: bpy.types.Object, side: str, grip: LeaderTwoHandedGrip):
        self.side = side
        self.grip = grip
        self.shoulder, self.arm, self.forearm, self.hand = (
            rig.pose.bones[mixamo(side + name)] for name in ("Shoulder", "Arm", "ForeArm", "Hand")
        )
        prefix = mixamo(side + "Hand")
        self.digits = tuple(bone for bone in rig.pose.bones if bone.name.startswith(prefix) and bone != self.hand)
        self.pole = Vector((-0.78 if side == "Right" else 0.78, 0.09, -0.62))

    def place(self, target: Vector, rotation: Quaternion, pressure: float | None = 1.0, pole: Vector | None = None, align_wrist: bool = False) -> float:
        reach = self.arm.length + self.forearm.length
        stretch = (target - self.arm.head).length - (reach - 0.018)
        if stretch > 0.0:
            clavicle = self.arm.head - self.shoulder.head
            goal = target - self.shoulder.head
            turn = clavicle.rotation_difference(goal)
            angle = min(turn.angle, 0.80, stretch * 20.0)
            set_orientation(self.shoulder, Quaternion(turn.axis, angle) @ self.shoulder.matrix.to_quaternion())
        use_pole = self.pole if pole is None else pole
        if align_wrist:
            palm = rotation @ self.grip.forward[self.side]
            use_pole = grip_pole(self.arm, self.forearm, target, palm, use_pole)
        aim_limb(self.arm, self.forearm, target, use_pole)
        set_orientation(self.hand, rotation)
        if pressure is not None:
            self.grip.curl(self.side, pressure)
        return (self.hand.head - target).length

    def open_fingers(self, weight: float = 1.0) -> None:
        for bone in self.digits:
            bone.rotation_quaternion = bone.rotation_quaternion.slerp(Quaternion(), weight)
        bpy.context.view_layer.update()


class LeaderSheathController:
    """Preserves existing scabbard, sheathed/draw swords, hanger, and markers while solving sheathed & draw IK."""

    def __init__(
        self,
        rig: bpy.types.Object,
        sword: bpy.types.Object,
        grip: LeaderTwoHandedGrip,
        guard: PoseSample,
        standing: PoseSample,
        body: bpy.types.Object,
        all_soles: tuple[int, ...],
    ):
        self.rig = rig
        self.right = _DrawArm(rig, "Right", grip)
        self.left = _DrawArm(rig, "Left", grip)
        self.scabbard = bpy.data.objects["AlRasScabbard"]
        self.sheathed = bpy.data.objects["AlRasSheathedWeapon"]
        self.drawn = bpy.data.objects["AlRasDrawWeapon"]
        self.hanger = bpy.data.objects["AlRasSwordHanger"]
        self.cap = bpy.data.objects["PommelTop"]
        self.brace = bpy.data.objects["ScabbardHandGrip"]
        self.pommel = bpy.data.objects["PommelHandGrip"]
        self.palm_marker = bpy.data.objects["RightPalmContact"]

        apply_pose(rig, PoseSample({}, Vector()))
        self.main_wrist = sword.matrix_world.inverted() @ self.right.hand.matrix
        self.draw_wrist = self.drawn.matrix_world.inverted() @ self.left.hand.matrix
        self.blade_grip = self.draw_wrist @ grip.left_palm

        right_index = rig.pose.bones[mixamo("RightHandIndex1")]
        right_middle = rig.pose.bones[mixamo("RightHandMiddle1")]
        right_pinky = rig.pose.bones[mixamo("RightHandPinky1")]
        finger_axis = (right_middle.head - self.right.hand.head).normalized()
        dorsal = finger_axis.cross(right_index.head - right_pinky.head).normalized()
        rest_rotation = self.right.hand.matrix.to_quaternion()
        self.open_frame = palm_frame(finger_axis, dorsal).inverted() @ rest_rotation

        # Exact open-palm contact point from existing calibrated RightPalmContact
        self.open_palm = self.right.hand.matrix.inverted() @ self.palm_marker.matrix_world.translation

        blade = self.sheathed.matrix_world.copy()
        rotation = blade.to_quaternion()
        world_brace = blade @ BRACE
        tangent = (world_brace - self.right.arm.head).normalized()
        orientation = finger_axis.rotation_difference(tangent) @ rest_rotation
        self.brace_rotation = rotation.inverted() @ orientation

        # Recalibrate PommelHandGrip as centroid across standing & approach poses so all sheathed clips stay < 2 cm
        pommel_samples: list[Vector] = []
        for ref_pose in (standing,):
            apply_pose(rig, ref_pose)
            _ground_pose_soles(rig, body, all_soles, plant=True)
            self.hold_pommel()
            pommel_samples.append(self.sheathed.matrix_world.inverted() @ self.right.hand.head)
        self.pommel.location = sum(pommel_samples, Vector()) / len(pommel_samples)

        # Measure exact combat guard blade transform for DrawGreatSword handoff
        apply_pose(rig, guard)
        _ground_pose_soles(rig, body, all_soles, plant=True)
        grip.place_limbs(None)
        self.guard = sword.matrix_world.copy()
        self.guard_right_pole = (self.right.forearm.head - self.right.arm.head).normalized()
        self.cleared: Matrix | None = None

    def hold_pommel(self) -> float:
        shaft = self.sheathed.matrix_world.to_quaternion() @ Vector((0.0, 0.0, 1.0))
        dorsal = Vector((0.0, 0.0, 1.0)).lerp(shaft, 0.20).normalized()
        contact = self.cap.matrix_world.translation + dorsal * 0.003
        rotation = palm_frame(contact - self.right.arm.head, dorsal) @ self.open_frame
        for _ in range(6):
            target = contact - rotation @ self.open_palm
            self.right.place(target, rotation, pressure=None, pole=POMMEL_POLE)
            u = (self.right.hand.head - self.right.forearm.head).normalized()
            d_perp = Vector((0.0, 0.0, 1.0)) - u * u.z
            if d_perp.length_squared > 1e-6:
                d_perp.normalize()
                if d_perp.z >= 0.88:
                    dorsal = d_perp
                else:
                    h = Vector((d_perp.x, d_perp.y, 0.0))
                    if h.length_squared > 1e-6:
                        h.normalize()
                        dorsal = h * math.sqrt(1.0 - 0.88 * 0.88) + Vector((0.0, 0.0, 0.88))
                    else:
                        dorsal = Vector((0.0, 0.0, 1.0))
            contact = self.cap.matrix_world.translation + dorsal * 0.003
            rotation = palm_frame(u, dorsal) @ self.open_frame
        target = contact - rotation @ self.open_palm
        error = self.right.place(target, rotation, pressure=None, pole=POMMEL_POLE)
        self.right.open_fingers()
        return error

    def draw(self, frame: float) -> float:
        seat = self.sheathed.matrix_world.copy()
        braced = ease(frame / 8.0)
        brace_rotation = seat.to_quaternion() @ self.brace_rotation
        right_target = self.brace.matrix_world.translation.copy()
        if frame <= DRAW_SWAP:
            wrist = seat @ self.draw_wrist
            ready = ease((frame - 1.0) / (DRAW_SWAP - 1.0))
            if braced < 1.0:
                self.hold_pommel()
                right_target = self.right.hand.head.lerp(right_target, braced)
                brace_rotation = self.right.hand.matrix.to_quaternion().slerp(brace_rotation, braced)
            self.right.place(
                right_target,
                brace_rotation,
                pressure=0.74 * braced,
                pole=POMMEL_POLE.lerp(self.right.pole, braced),
            )
            if not ready:
                return 0.0
            left_target = self.left.hand.head.lerp(wrist.translation, ready)
            left_rotation = self.left.hand.matrix.to_quaternion().slerp(wrist.to_quaternion(), ready)
            return self.left.place(left_target, left_rotation, pressure=ready)

        extraction = ease((frame - DRAW_SWAP) / float(DRAW_CLEAR - DRAW_SWAP))
        seat.translation += (seat.to_quaternion() @ Vector((0.0, 0.0, EXTRACTION))) * extraction
        settle = ease((frame - DRAW_JOIN) / float(DRAW_INTERVALS - DRAW_JOIN))
        right_pole = self.right.pole
        if frame > DRAW_CLEAR:
            rise = ease((frame - DRAW_CLEAR) / float(DRAW_INTERVALS - DRAW_CLEAR))
            seat = lift_blade(self.cleared, self.guard, rise, self.blade_grip)
            release = ease((frame - DRAW_CLEAR) / 3.0)
            right_target += Vector((0.0, 0.16, -0.04)) * release
            right_pole = right_pole.lerp(RELEASE_POLE, release * ease((44.0 - frame) / 7.0))
        wrist = seat @ self.draw_wrist
        error = self.left.place(wrist.translation, wrist.to_quaternion(), align_wrist=True)
        if abs(frame - DRAW_CLEAR) < 1e-6:
            self.cleared = self.drawn.matrix_world.copy()
        right_on_sword = self.drawn.matrix_world @ self.main_wrist
        right_target = right_target.lerp(right_on_sword.translation, settle)
        right_rotation = brace_rotation.slerp(right_on_sword.to_quaternion(), settle)
        self.right.place(
            right_target,
            right_rotation,
            pressure=0.74 + 0.26 * settle,
            pole=right_pole.lerp(self.guard_right_pole, settle),
            align_wrist=True,
        )
        return error


def _build_draw_samples(talk_first: PoseSample, standing: PoseSample, combat: PoseSample) -> list[PoseSample]:
    draw: list[PoseSample] = []
    for frame in range(DRAW_INTERVALS + 1):
        settle = ease((frame - DRAW_SWAP) / float(DRAW_INTERVALS - DRAW_SWAP))
        straighten = ease(frame / float(DRAW_SWAP)) * ease((DRAW_INTERVALS - frame) / 14.0)
        pose = talk_first.blend(combat, settle).blend(standing, straighten)
        reach = ease(frame / float(DRAW_SWAP)) * ease((DRAW_CLEAR - frame) / float(DRAW_CLEAR - DRAW_SWAP))
        clear_lean = ease((frame - 18.0) / 12.0) * ease((46.0 - frame) / 16.0)
        tilt = Quaternion()
        if reach:
            tilt = Quaternion((0.0, 0.0, 1.0), -0.16 * reach) @ Quaternion((0.0, 1.0, 0.0), -0.15 * reach) @ tilt
        if clear_lean:
            # Slight proud chest/head lean-back as the greatsword clears the scabbard mouth for extra head room
            tilt = Quaternion((1.0, 0.0, 0.0), -0.14 * clear_lean) @ tilt
        if reach or clear_lean:
            pose = PoseSample(
                {
                    name: tilt @ rotation if name.startswith(UPPER_BONES) else rotation
                    for name, rotation in pose.rotations.items()
                },
                pose.travel.copy(),
            )
        draw.append(pose)
    return draw


def _bake_leader_clip(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    grip: LeaderTwoHandedGrip,
    sheath: LeaderSheathController,
    name: str,
    samples: list[PoseSample],
    all_soles: tuple[int, ...],
    *,
    armed: bool = False,
    sheathed: bool = False,
    is_draw: bool = False,
    is_attack: bool = False,
    is_brace: bool = False,
    is_block: bool = False,
    is_riding: bool = False,
    plant_ground: bool = False,
    frame_step: int = 2,
) -> None:
    """Bake Leader clip on a 60 fps scene timeline (frame_step=1 for 60 Hz, frame_step=2 for 30 Hz)."""
    anim = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    anim.action = action

    previous: dict[str, Quaternion] = {}
    grips: list[float] = []
    n_intervals = len(samples) - 1

    for frame_index in range(0, n_intervals * 2 + 1, frame_step):
        whole, half = divmod(frame_index, 2)
        pose = samples[whole].blend(samples[whole + 1], 0.5) if half else samples[whole]
        idx_f = whole + half * 0.5
        frame = frame_index + 1
        bpy.context.scene.frame_set(frame)
        apply_pose(rig, pose)

        if is_attack:
            contact = ease((idx_f - 9.0) / 4.0) * ease((19.0 - idx_f) / 6.0)
            if contact:
                drive_lunge(rig, contact)

        if not is_riding:
            _ground_pose_soles(rig, body, all_soles, plant=plant_ground)

        if armed:
            if is_attack:
                grips.append(grip.place_limbs(idx_f, brace=0.0))
            elif is_brace:
                grips.append(grip.place_limbs(None, brace=ease(idx_f / float(n_intervals))))
            elif is_block:
                b_w = ease(idx_f / 4.0) * ease((n_intervals - idx_f) / 5.0)
                grips.append(grip.place_limbs(None, brace=0.85 * b_w))
            else:
                grips.append(grip.place_limbs(None, brace=0.0))

        if sheathed:
            err = sheath.hold_pommel()
            if err > 0.035:
                raise ValueError(f"{name} cannot reach sheathed pommel at {idx_f}: {err:.4f} m")

        if is_draw:
            err = sheath.draw(idx_f)
            if abs(idx_f - DRAW_SWAP) < 1e-6:
                gap = (sheath.drawn.matrix_world.translation - sheath.sheathed.matrix_world.translation).length
                print(f"[bake_al_ras_leader] Draw swap error: {gap:.6f} m", flush=True)
                if gap > 0.018:
                    raise ValueError(f"Draw swap handoff error {gap:.5f} m > 18 mm")
            if abs(idx_f - DRAW_INTERVALS) < 1e-6:
                gap = (sheath.drawn.matrix_world.translation - grip.weapon.matrix_world.translation).length
                print(f"[bake_al_ras_leader] Combat handoff error: {gap:.6f} m", flush=True)
                if gap > 0.018:
                    raise ValueError(f"Combat handoff error {gap:.5f} m > 18 mm")
            if err > 0.045:
                raise ValueError(f"Draw hand cannot reach hilt at {idx_f}: {err:.4f} m")

        if is_attack and abs(idx_f - ATTACK_CONTACT) < 1e-6:
            pos = rig.matrix_world.inverted() @ grip.edge.matrix_world.translation
            marker = bpy.data.objects["AttackContact"]
            marker.location = pos
            print(f"[bake_al_ras_leader] AttackContact calibrated: {tuple(round(v, 4) for v in pos)}", flush=True)
            if not (0.65 < pos.xy.length < 1.10 and pos.y < -0.35 and 0.65 < pos.z < 1.45):
                raise ValueError(f"Great Sword impact outside target corridor: {tuple(pos)}")

        apply_forearm_twist(rig, ratio=0.50)

        for bone in rig.pose.bones:
            bone.rotation_mode = "QUATERNION"
            val = bone.rotation_quaternion.copy()
            if bone.name in previous:
                val.make_compatible(previous[bone.name])
            previous[bone.name] = val
            bone.rotation_quaternion = val
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
        rig.pose.bones[HIPS].keyframe_insert("location", frame=frame, group=HIPS)

    slot = anim.action_slot
    for curve in action.layers[0].strips[0].channelbag(slot).fcurves:
        for kp in curve.keyframe_points:
            kp.interpolation = "LINEAR"

    anim.action = None
    track = anim.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, action)
    strip.action_slot = slot
    track.mute = True

    slip = max(grips, default=0.0)
    if slip > 0.013:
        raise ValueError(f"{name} support hand slip {slip:.5f} m > 13 mm")
    print(f"[bake_al_ras_leader] Baked {name:18s} ({n_intervals:2d} int @ {FPS_SCENE // frame_step} Hz, slip={slip:.5f} m)", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCES_3D / "al-ras-leader-mixamo.blend")
    parser.add_argument("--blend", type=Path, default=SOURCES_3D / "al-ras-leader-mixamo.blend")
    parser.add_argument("--glb", type=Path, default=ROOT / "public/models/al-ras-leader-mixamo.glb")
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)

    bpy.ops.wm.open_mainfile(filepath=str(args.source.resolve()), use_scripts=False, load_ui=False)
    body = bpy.data.objects["Al Ras Leader Mixamo"]
    rig = bpy.data.objects["Al Ras Leader Mixamo Rig"]
    sword = bpy.data.objects["AlRasWeapon"]
    drawn = bpy.data.objects["AlRasDrawWeapon"]
    sheathed = bpy.data.objects["AlRasSheathedWeapon"]
    scabbard = bpy.data.objects["AlRasScabbard"]
    hanger = bpy.data.objects["AlRasSwordHanger"]

    for mname in PRESERVED_MARKERS:
        if mname not in bpy.data.objects:
            raise RuntimeError(f"Missing expected marker {mname!r} in {args.source}")

    rig.data.pose_position = "POSE"
    scene = bpy.context.scene
    scene.render.fps = FPS_SCENE
    scene.render.fps_base = 1

    clear_all_nla_and_actions(rig)

    # 1. Restore 1024px PBR textures on body, all 3 sword copies (shared material), and scabbard
    restore_meshy_pbr_material(body, MESHY_DIR / "al-ras-man1.glb", max_size=1024, material_name="AlRasLeader_CelPBR")
    sword_mat = restore_meshy_pbr_material(sword, MESHY_DIR / "al-ras-sword.glb", max_size=1024, material_name="AlRasSword_CelPBR")
    for copy_obj in (drawn, sheathed):
        copy_obj.data.materials.clear()
        copy_obj.data.materials.append(sword_mat)
    restore_meshy_pbr_material(scabbard, MESHY_DIR / "al-ras-scabbard.glb", max_size=1024, material_name="AlRasScabbard_CelPBR")

    # 2. Add ForeArmTwist.L/R (67 deform bones total) + 5 facial shape keys
    add_forearm_twist_bones(rig, body)
    add_facial_shape_keys(body, "leader")

    soles = find_sole_vertices(body, rig)
    all_soles = (*soles["Left"], *soles["Right"])
    rest_pose = PoseSample(rest_rotations(rig), Vector())
    relaxed_fingers = make_relaxed_hand_pose(rig, rest_pose, curl_rad=0.22)
    weapon_fingers = make_weapon_grip_pose(rig, rest_pose, sides=("Right",))

    # 3. Load standing, dialogue, and sheathed-intro mocap (30 fps source takes)
    idle_raw = load_mocap_take((ACTION_ADV, "idle.fbx"), rig, fps=FPS_SOURCE, intervals=90, unyaw=True, close_seam=True, seam_blend_frames=8)
    idle_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(idle_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )
    idle_pose = idle_frames[0]

    idle_var_raw = load_mocap_take((ACTION_ADV, "idle (3).fbx"), rig, fps=FPS_SOURCE, intervals=96, unyaw=True, close_seam=True, seam_blend_frames=8)
    idle_var_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(idle_var_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    talk_raw = load_mocap_take(
        ROKOKO_LAWYER, rig, fps=FPS_SOURCE, subwindow=(312, 392), intervals=90, is_rokoko=True, unyaw=True, close_seam=True,
    )
    talk_calm = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    approach_raw = load_mocap_take(
        (ACTION_ADV, "walking.fbx"), rig, fps=FPS_SOURCE, intervals=31, in_place=True, first_contact=26,
    )
    approach_sheathed = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(approach_raw, relaxed_fingers), soles, cyclic=True, sigma=1.4,
    )

    guard_sheathed = [idle_pose.blend(p, 0.35) for p in idle_frames]
    guard_sheathed[-1] = guard_sheathed[0].copy()

    # TalkSheathed: expressive left-hand ultimatum gesture while torso stays upright for scabbard & pommel rest
    talk_sheathed = [idle_pose.blend(p, 0.45) for p in talk_calm]
    talk_sheathed[-1] = talk_sheathed[0].copy()

    # 4. Load Great Sword combat & locomotion mocap
    battle_idle_raw = load_mocap_take((GREAT_SWORD, "great sword idle.fbx"), rig, fps=FPS_SOURCE, intervals=53, close_seam=True, seam_blend_frames=6)
    battle_idle = stabilize_pelvis_and_feet(rig, body, battle_idle_raw, soles, cyclic=True, lock_stationary_feet=True)
    guard_pose = battle_idle[0]

    guard_clip = [p.copy() for p in battle_idle]

    focus_raw = load_mocap_take((GREAT_SWORD, "great sword idle (2).fbx"), rig, fps=FPS_SOURCE, intervals=56, close_seam=True, seam_blend_frames=6)
    focus_loop = stabilize_pelvis_and_feet(rig, body, focus_raw, soles, cyclic=True, lock_stationary_feet=True)

    walk_raw = load_mocap_take((GREAT_SWORD, "great sword walk.fbx"), rig, fps=FPS_SOURCE, intervals=41, in_place=True, close_seam=True)
    walk_frames = stabilize_pelvis_and_feet(rig, body, walk_raw, soles, cyclic=True, sigma=1.4)
    walk_start = stabilize_pelvis_and_feet(rig, body, build_start_transition(guard_pose, walk_frames, 16), soles)
    walk_stop = stabilize_pelvis_and_feet(rig, body, build_stop_transition(walk_frames, guard_pose, 18), soles)

    run_raw = load_mocap_take((GREAT_SWORD, "great sword run.fbx"), rig, fps=FPS_SOURCE, intervals=20, in_place=True, close_seam=True)
    run_frames = stabilize_pelvis_and_feet(rig, body, run_raw, soles, cyclic=True, sigma=1.4)

    turn_l = stabilize_pelvis_and_feet(
        rig, body, load_mocap_take((GREAT_SWORD, "great sword turn.fbx"), rig, fps=FPS_SOURCE, intervals=24), soles,
    )
    turn_r = stabilize_pelvis_and_feet(
        rig, body, load_mocap_take((GREAT_SWORD, "great sword turn (2).fbx"), rig, fps=FPS_SOURCE, intervals=24), soles,
    )

    dash_raw = load_mocap_take((GREAT_SWORD, "great sword run (2).fbx"), rig, fps=FPS_SOURCE, intervals=18, in_place=True, close_seam=True)
    dash_in = stabilize_pelvis_and_feet(rig, body, dash_raw, soles, cyclic=True, sigma=1.4)

    jump_raw = load_mocap_take((GREAT_SWORD, "great sword jump.fbx"), rig, fps=FPS_SOURCE, intervals=28, in_place=True)
    leap_raw = build_leap_back(guard_pose, jump_raw, 20)
    leap_raw = [p.blend(guard_pose, 0.28) for p in leap_raw]
    leap_raw[0] = guard_pose.copy()
    leap_raw[-1] = guard_pose.copy()
    leap_back = stabilize_pelvis_and_feet(
        rig, body, leap_raw, soles, allow_airborne=True, sigma=1.2,
    )

    attack_raw = load_mocap_take((GREAT_SWORD, "great sword attack.fbx"), rig, fps=FPS_SOURCE, intervals=36)
    attack_frames = _warp_leader_attack(attack_raw, guard_pose)

    brace_raw = load_mocap_take((GREAT_SWORD, "great sword blocking.fbx"), rig, fps=FPS_SOURCE, intervals=34)
    brace_frames = stabilize_pelvis_and_feet(
        rig, body, [sample_sequence(brace_raw, (i / 19.0) * 0.56) for i in range(20)], soles, lock_stationary_feet=True,
    )

    block_raw = load_mocap_take((GREAT_SWORD, "great sword blocking (2).fbx"), rig, fps=FPS_SOURCE, intervals=18)
    block_frames = stabilize_pelvis_and_feet(
        rig, body, [guard_pose.blend(block_raw[i], ease(i / 4.0) * ease((18 - i) / 5.0)) for i in range(19)], soles,
    )

    strafe_raw = load_mocap_take((GREAT_SWORD, "great sword strafe.fbx"), rig, fps=FPS_SOURCE, intervals=22, in_place=True)
    dodge_frames = stabilize_pelvis_and_feet(
        rig, body, build_lateral_dodge(guard_pose, strafe_raw, 20, lateral_distance=0.28), soles,
    )

    hit_raw = load_mocap_take((GREAT_SWORD, "great sword impact (2).fbx"), rig, fps=FPS_SOURCE, intervals=12)
    hit_frames = stabilize_pelvis_and_feet(
        rig, body, [guard_pose.blend(hit_raw[i], ease(i / 3.0) * ease((12 - i) / 4.0)) for i in range(13)], soles,
    )

    death_raw = load_mocap_take((GREAT_SWORD, "two handed sword death.fbx"), rig, fps=FPS_SOURCE, intervals=40)
    defeat_frames, defeat_loop = build_kneel_defeat(rig, body, soles, guard_pose, death_raw, intervals=36)
    defeat_frames = apply_finger_grip(defeat_frames, weapon_fingers, sides=("Right",))
    defeat_loop = apply_finger_grip(defeat_loop, weapon_fingers, sides=("Right",))

    # 5. Co-animated camel ride & mount clips
    ride_idle = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="idle", intervals=40), relaxed_fingers)
    ride_trot = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="trot", intervals=32), relaxed_fingers)
    ride_gallop = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="gallop", intervals=18), relaxed_fingers)
    mount_camel = apply_finger_grip(build_mount_camel(rig, idle_pose, ride_idle[0], intervals=42, dismount=False), relaxed_fingers)

    # 6. Initialize TwoHandedGrip & LeaderScabbard preserving all 15 empty markers
    grip = LeaderTwoHandedGrip(rig, sword, guard_pose)
    sheath = LeaderSheathController(rig, sword, grip, guard_pose, idle_pose, body, all_soles)
    # Recalibrate PommelHandGrip to the midpoint across ApproachSheathed, GuardSheathed, and TalkSheathed
    pommel_pts: list[Vector] = []
    for seq in (approach_sheathed, guard_sheathed, talk_sheathed):
        for sample in (seq[0], seq[len(seq) // 2]):
            apply_pose(rig, sample)
            _ground_pose_soles(rig, body, all_soles, plant=True)
            sheath.hold_pommel()
            pommel_pts.append(sheath.sheathed.matrix_world.inverted() @ sheath.right.hand.head)
    sheath.pommel.location = sum(pommel_pts, Vector()) / len(pommel_pts)
    draw_samples = _build_draw_samples(talk_sheathed[0], idle_pose, guard_pose)

    # 7. Bake all clips on 60 fps timeline (60 Hz step=1 for Attack & DrawGreatSword, step=2 for others)
    scene.render.fps = FPS_SCENE
    scene.render.fps_base = 1

    _bake_leader_clip(rig, body, grip, sheath, "ApproachSheathed", approach_sheathed, all_soles, sheathed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "GuardSheathed", guard_sheathed, all_soles, sheathed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "TalkSheathed", talk_sheathed, all_soles, sheathed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "DrawGreatSword", draw_samples, all_soles, is_draw=True, plant_ground=True, frame_step=1)

    _bake_leader_clip(rig, body, grip, sheath, "BattleIdle", battle_idle, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "Guard", guard_clip, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "FocusLoop", focus_loop, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "Walk", walk_frames, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "WalkStart", walk_start, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "WalkStop", walk_stop, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "Run", run_frames, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "TurnLeft90", turn_l, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "TurnRight90", turn_r, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "DashIn", dash_in, all_soles, armed=True, plant_ground=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "LeapBack", leap_back, all_soles, armed=True, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "Attack", attack_frames, all_soles, armed=True, is_attack=True, plant_ground=True, frame_step=1)
    _bake_leader_clip(rig, body, grip, sheath, "Brace", brace_frames, all_soles, armed=True, is_brace=True, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "Block", block_frames, all_soles, armed=True, is_block=True, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "Dodge", dodge_frames, all_soles, armed=True, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "Hit", hit_frames, all_soles, armed=True, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "Defeat", defeat_frames, all_soles, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "DefeatLoop", defeat_loop, all_soles, plant_ground=False, frame_step=2)

    _bake_leader_clip(rig, body, grip, sheath, "Idle", idle_frames, all_soles, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "IdleVariant", idle_var_frames, all_soles, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "TalkCalm", talk_calm, all_soles, plant_ground=False, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "MountCamel", mount_camel, all_soles, is_riding=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "RideIdle", ride_idle, all_soles, is_riding=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "RideTrot", ride_trot, all_soles, is_riding=True, frame_step=2)
    _bake_leader_clip(rig, body, grip, sheath, "RideGallop", ride_gallop, all_soles, is_riding=True, frame_step=2)

    # 8. Legacy aliases
    for src, alias in (
        ("DashIn", "BattleAdvance"),
        ("LeapBack", "BattleRetreat"),
        ("TalkCalm", "Talk"),
        ("RideIdle", "Ride"),
    ):
        clone_nla_alias(rig, src, alias)

    export_character_rig_and_blend(
        rig,
        body,
        (sword, drawn, scabbard, sheathed, hanger),
        blend_path=args.blend,
        glb_path=args.glb,
        default_track="GuardSheathed",
        hide_props_in_blend=(sword, drawn),
    )

    verify_reimported_glb(
        args.glb,
        expected_bones=67,
        required_clips=(
            "ApproachSheathed", "GuardSheathed", "TalkSheathed", "DrawGreatSword",
            "BattleIdle", "Guard", "FocusLoop", "Walk", "WalkStart", "WalkStop",
            "Run", "TurnLeft90", "TurnRight90", "DashIn", "BattleAdvance",
            "LeapBack", "BattleRetreat", "Attack", "Brace", "Block", "Dodge",
            "Hit", "Defeat", "DefeatLoop", "Idle", "IdleVariant", "TalkCalm",
            "Talk", "MountCamel", "RideIdle", "Ride", "RideTrot", "RideGallop",
        ),
        required_objects=(
            "AlRasWeapon", "AlRasDrawWeapon", "AlRasSheathedWeapon",
            "AlRasScabbard", "AlRasSwordHanger", *PRESERVED_MARKERS,
        ),
    )


if __name__ == "__main__":
    main()
