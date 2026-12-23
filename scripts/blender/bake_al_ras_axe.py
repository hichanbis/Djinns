"""Phase 3.4 — Build the Al-Ras axeman's standardized 67-bone rig (with ForeArmTwist.L/R),
5 facial morphs, 1024px PBR textures (body & axe), and 100% Pro Melee Axe Pack mocap catalog.

Outputs:
  - sources/3d/al-ras-axe-mixamo.blend
  - public/models/al-ras-axe-mixamo.glb

Run with Blender 5.3:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background \
        --factory-startup --disable-autoexec --python-exit-code 1 \
        --python scripts/blender/bake_al_ras_axe.py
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

from djinns_rig_pipeline import (
    HIPS,
    MESHY_DIR,
    MIXAMO_DIR,
    ROOT,
    SOURCES_3D,
    PoseSample,
    add_facial_shape_keys,
    add_forearm_twist_bones,
    apply_finger_grip,
    apply_pose,
    bake_poses_to_nla,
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


FPS = 30
AXE_PACK = MIXAMO_DIR / "al-ras-axe/Pro Melee Axe Pack.zip"

ATTACK_INTERVALS = 42
ATTACK_CONTACT = 19
SOURCE_CONTACT = 26
SOURCE_INTERVALS = 68
AXE_EDGE = Vector((-0.164, 0.0, 0.574))


def _warped_attack_time(index: int) -> float:
    """Piecewise warp: donor 0..26 -> 0..19 and 26..68 -> 19..42."""
    if index <= ATTACK_CONTACT:
        return index * (SOURCE_CONTACT / float(ATTACK_CONTACT))
    return SOURCE_CONTACT + (index - ATTACK_CONTACT) * (
        (SOURCE_INTERVALS - SOURCE_CONTACT) / float(ATTACK_INTERVALS - ATTACK_CONTACT)
    )


def _striking_axis(index: int) -> Vector:
    """Shaft headings through overhead wind-up and downward vertical cut scaled to 42 intervals (impact @ 19)."""
    keys = (
        (9, Vector((-0.18, 0.35, 0.92))),
        (13, Vector((-0.12, 0.59, 0.80))),
        (16, Vector((-0.10, -0.45, 0.89))),
        (19, Vector((0.08, -0.95, -0.30))),
        (23, Vector((0.18, -0.56, -0.81))),
        (29, Vector((0.15, -0.64, -0.75))),
        (34, Vector((0.10, -0.81, -0.58))),
    )
    for (first, left), (last, right) in zip(keys, keys[1:]):
        if index <= last:
            w = ease((index - first) / float(last - first))
            return left.normalized().slerp(right.normalized(), w)
    return keys[-1][1].normalized()


def _guide_axe_cut(rig: bpy.types.Object, axe: bpy.types.Object, index: int) -> None:
    strength = ease((index - 4) / 6.0) * ease((39 - index) / 10.0)
    if strength <= 1e-4:
        return
    arm = rig.pose.bones[mixamo("RightArm")]
    forearm = rig.pose.bones[mixamo("RightForeArm")]
    hand = rig.pose.bones[mixamo("RightHand")]

    impact = ease((index - 13) / float(ATTACK_CONTACT - 13)) * ease((26 - index) / float(26 - ATTACK_CONTACT))
    if impact > 1e-4:
        wrist = hand.head.lerp(Vector((-0.26, -0.48, 1.32)), 0.55 * impact)
        solve_two_bone_ik(arm, forearm, wrist, forearm.head - arm.head)

    shaft = _striking_axis(index)
    blade = Vector((1.0, 0.0, 0.0)).cross(shaft).normalized()
    x = -blade
    desired = Matrix((x, shaft.cross(x), shaft)).transposed().to_quaternion()
    current = axe.matrix_world.to_quaternion()
    goal = current.slerp(desired, strength)

    arm_axis = (forearm.tail - forearm.head).normalized()
    head_axis = Vector((0.0, 0.0, 1.0))
    before = current @ head_axis
    after = goal @ head_axis
    twist = math.atan2(
        arm_axis.dot(before.cross(after)),
        before.dot(after) - before.dot(arm_axis) * after.dot(arm_axis),
    )
    twist = max(math.radians(-60.0), min(math.radians(60.0), twist))
    set_pose_bone_orientation(forearm, Quaternion(arm_axis, twist) @ forearm.matrix.to_quaternion())
    correction = goal @ axe.matrix_world.to_quaternion().inverted()
    set_pose_bone_orientation(hand, correction @ hand.matrix.to_quaternion())


def _build_axe_attack(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    axe: bpy.types.Object,
    soles: dict[str, tuple[int, ...]],
    guard_pose: PoseSample,
    grip_ref: PoseSample,
) -> list[PoseSample]:
    """Warp Pro Melee Axe Pack downward cut onto 42 intervals (1.40 s) with impact at interval 19."""
    raw = load_mocap_take(
        (AXE_PACK, "standing melee attack downward.fbx"),
        rig,
        fps=FPS,
        intervals=SOURCE_INTERVALS,
    )
    warped: list[PoseSample] = []
    for idx in range(ATTACK_INTERVALS + 1):
        src_phase = _warped_attack_time(idx) / float(SOURCE_INTERVALS)
        src = sample_sequence(raw, src_phase)
        w = ease(idx / 6.0) * ease((ATTACK_INTERVALS - idx) / 10.0)
        pose = guard_pose.blend(src, w)
        apply_pose(rig, pose)
        _guide_axe_cut(rig, axe, idx)
        warped.append(capture_current_pose(rig))
    warped[0] = guard_pose.copy()
    warped[-1] = guard_pose.copy()
    warped = apply_finger_grip(warped, grip_ref, sides=("Left", "Right"))
    warped = stabilize_pelvis_and_feet(rig, body, warped, soles, cyclic=False, sigma=1.3)
    warped[0] = guard_pose.copy()
    warped[-1] = guard_pose.copy()
    return warped


def _calibrate_axe_contact(rig: bpy.types.Object, axe: bpy.types.Object) -> Vector:
    found, edge, _, _ = axe.closest_point_on_mesh(AXE_EDGE)
    if not found or (edge - AXE_EDGE).length > 0.025:
        raise ValueError(f"Axe cutting edge mismatch: found={found}, edge={tuple(edge)}")
    marker = bpy.data.objects.get("AttackContact")
    if marker is None:
        marker = bpy.data.objects.new("AttackContact", None)
        bpy.context.collection.objects.link(marker)
    marker.parent = rig
    marker.location = rig.matrix_world.inverted() @ (axe.matrix_world @ edge)
    marker.empty_display_type = "SPHERE"
    marker.empty_display_size = 0.037
    print(
        f"[bake_al_ras_axe] AttackContact calibrated: {tuple(round(v, 4) for v in marker.location)} "
        f"(edge={tuple(round(v, 4) for v in edge)})",
        flush=True,
    )
    return marker.location.copy()


def _verify_axe_cut_trajectory(
    rig: bpy.types.Object,
    axe: bpy.types.Object,
    attack_frames: list[PoseSample],
) -> None:
    def _edge_world(idx: int) -> Vector:
        apply_pose(rig, attack_frames[idx])
        return axe.matrix_world @ AXE_EDGE

    guard_pt = _edge_world(0)
    windup_z = max(_edge_world(i).z for i in range(6, ATTACK_CONTACT))
    before_pt = _edge_world(ATTACK_CONTACT - 1)
    impact_pt = _edge_world(ATTACK_CONTACT)
    after_pt = _edge_world(ATTACK_CONTACT + 1)
    end_pt = _edge_world(ATTACK_INTERVALS)

    windup_gain = windup_z - impact_pt.z
    downward = before_pt.z - after_pt.z
    lateral = math.hypot(before_pt.x - after_pt.x, before_pt.y - after_pt.y)
    print(
        f"[bake_al_ras_axe] Cut check: windup_gain={windup_gain:.3f} m (>0.40), "
        f"downward={downward:.3f} m vs lateral={lateral:.3f} m, "
        f"impact_fwd={-impact_pt.y:.3f} m (>0.35), end_err={(end_pt - guard_pt).length:.4f} m",
        flush=True,
    )
    if windup_gain <= 0.40:
        raise ValueError(f"Axe overhead windup {windup_gain:.3f} m <= 0.40 m above impact")
    if downward <= lateral:
        raise ValueError(f"Axe cut is not downward-dominant: downward={downward:.3f} <= lateral={lateral:.3f}")
    if -impact_pt.y <= 0.35:
        raise ValueError(f"Axe impact forward reach {-impact_pt.y:.3f} <= 0.35 m")
    if (end_pt - guard_pt).length >= 0.01:
        raise ValueError(f"Axe attack end does not return to guard: {(end_pt - guard_pt).length:.4f} m")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCES_3D / "al-ras-axe-mixamo.blend")
    parser.add_argument("--blend", type=Path, default=SOURCES_3D / "al-ras-axe-mixamo.blend")
    parser.add_argument("--glb", type=Path, default=ROOT / "public/models/al-ras-axe-mixamo.glb")
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)

    bpy.ops.wm.open_mainfile(filepath=str(args.source.resolve()), use_scripts=False, load_ui=False)
    body = bpy.data.objects["Al Ras Axe Mixamo"]
    rig = bpy.data.objects["Al Ras Axe Mixamo Rig"]
    axe = bpy.data.objects["AlRasWeapon"]
    rig.data.pose_position = "POSE"

    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1

    clear_all_nla_and_actions(rig)

    # 1. Restore 1024px PBR textures on body & axe
    restore_meshy_pbr_material(body, MESHY_DIR / "al-ras-man2.glb", max_size=1024, material_name="AlRasAxe_CelPBR")
    restore_meshy_pbr_material(axe, MESHY_DIR / "hache.glb", max_size=1024, material_name="AlRasAxeWeapon_CelPBR")

    # 2. Add ForeArmTwist.L/R (67 deform bones total) + 5 facial shape keys
    add_forearm_twist_bones(rig, body)
    add_facial_shape_keys(body, "axe")

    soles = find_sole_vertices(body, rig)
    rest_pose = PoseSample(rest_rotations(rig), Vector())
    relaxed_left = make_relaxed_hand_pose(rig, rest_pose, curl_rad=0.22)
    axe_right = make_weapon_grip_pose(rig, relaxed_left, sides=("Right",))

    # 3. Load 100% Pro Melee Axe Pack mocap at 30 fps
    idle_raw = load_mocap_take((AXE_PACK, "unarmed idle.fbx"), rig, fps=FPS, intervals=84, close_seam=True, seam_blend_frames=8)
    idle_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(idle_raw, axe_right), soles, cyclic=True, lock_stationary_feet=True,
    )
    idle_pose = idle_frames[0]

    idle_var_raw = load_mocap_take((AXE_PACK, "standing idle looking ver. 1.fbx"), rig, fps=FPS, intervals=92, close_seam=True, seam_blend_frames=8)
    idle_var_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(idle_var_raw, axe_right), soles, cyclic=True, lock_stationary_feet=True,
    )

    walk_raw = load_mocap_take((AXE_PACK, "standing walk forward.fbx"), rig, fps=FPS, intervals=31, in_place=True, close_seam=True)
    walk_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(walk_raw, axe_right), soles, cyclic=True, sigma=1.4,
    )
    walk_start = stabilize_pelvis_and_feet(rig, body, build_start_transition(idle_pose, walk_frames, 16), soles)
    walk_stop = stabilize_pelvis_and_feet(rig, body, build_stop_transition(walk_frames, idle_pose, 18), soles)

    run_raw = load_mocap_take((AXE_PACK, "standing run forward.fbx"), rig, fps=FPS, intervals=20, in_place=True, close_seam=True)
    run_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(run_raw, axe_right), soles, cyclic=True, sigma=1.4,
    )

    turn_l = stabilize_pelvis_and_feet(
        rig, body,
        apply_finger_grip(load_mocap_take((AXE_PACK, "standing turn left 90.fbx"), rig, fps=FPS, intervals=26), axe_right),
        soles,
    )
    turn_r = stabilize_pelvis_and_feet(
        rig, body,
        apply_finger_grip(load_mocap_take((AXE_PACK, "standing turn right 90.fbx"), rig, fps=FPS, intervals=26), axe_right),
        soles,
    )

    talk_raw = load_mocap_take((AXE_PACK, "standing idle looking ver. 2.fbx"), rig, fps=FPS, intervals=84, close_seam=True, seam_blend_frames=8)
    talk_calm = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_raw, axe_right), soles, cyclic=True, lock_stationary_feet=True,
    )

    draw_raw = load_mocap_take((AXE_PACK, "unarmed equip over shoulder.fbx"), rig, fps=FPS, intervals=28)
    draw_weapon = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(draw_raw, axe_right), soles,
    )

    battle_idle_raw = load_mocap_take((AXE_PACK, "standing idle.fbx"), rig, fps=FPS, intervals=72, close_seam=True, seam_blend_frames=6)
    battle_idle = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(battle_idle_raw, axe_right), soles, cyclic=True, lock_stationary_feet=True,
    )
    battle_pose = battle_idle[0]

    guard_raw = load_mocap_take((AXE_PACK, "standing block idle.fbx"), rig, fps=FPS, intervals=48, close_seam=True, seam_blend_frames=6)
    guard_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(guard_raw, axe_right), soles, cyclic=True, lock_stationary_feet=True,
    )

    crouch_raw = load_mocap_take((AXE_PACK, "crouch idle.fbx"), rig, fps=FPS, intervals=54, close_seam=True, seam_blend_frames=6)
    focus_loop = stabilize_pelvis_and_feet(
        rig, body,
        apply_finger_grip([battle_pose.blend(crouch_raw[i], 0.35) for i in range(len(crouch_raw))], axe_right),
        soles, cyclic=True, lock_stationary_feet=True,
    )

    dash_in = [p.copy() for p in run_frames]

    jump_raw = load_mocap_take((AXE_PACK, "standing jump.fbx"), rig, fps=FPS, intervals=30, in_place=True)
    leap_back = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(build_leap_back(battle_pose, jump_raw, 24), axe_right),
        soles, allow_airborne=True, sigma=1.2,
    )

    # Overhead downward axe cut warped onto 42 intervals (1.40 s), impact @ 19
    attack_frames = _build_axe_attack(rig, body, axe, soles, battle_pose, axe_right)
    _verify_axe_cut_trajectory(rig, axe, attack_frames)

    brace_clip: list[PoseSample] = []
    for i in range(29):
        p = i / 28.0
        s = sample_sequence(guard_clip, p).copy()
        s.travel.z -= 0.045 * ease(min(1.0, p / 0.30))
        brace_clip.append(s)
    brace_clip = stabilize_pelvis_and_feet(rig, body, brace_clip, soles, cyclic=True, lock_stationary_feet=True)

    block_raw = load_mocap_take((AXE_PACK, "standing block react large.fbx"), rig, fps=FPS, intervals=22)
    block_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(
            [guard_clip[0].blend(block_raw[i], ease(i / 4.0) * ease((22 - i) / 6.0)) for i in range(23)],
            axe_right,
        ),
        soles,
    )

    strafe_raw = load_mocap_take((AXE_PACK, "standing walk right.fbx"), rig, fps=FPS, intervals=22, in_place=True)
    dodge_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(build_lateral_dodge(battle_pose, strafe_raw, 20, lateral_distance=0.28), axe_right),
        soles,
    )

    hit_raw = load_mocap_take((AXE_PACK, "standing react large gut.fbx"), rig, fps=FPS, intervals=24)
    hit_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(
            [battle_pose.blend(hit_raw[i], ease(i / 3.0) * ease((24 - i) / 6.0)) for i in range(25)],
            axe_right,
        ),
        soles,
    )

    defeat_clip, defeat_loop = build_kneel_defeat(rig, body, soles, battle_pose, hit_raw, intervals=36)
    # Ensure planted left boot sole touches ground (< 0.035 m) on the final kneeling pose
    kneel_end = defeat_clip[-1].copy()
    apply_pose(rig, kneel_end)
    left_sole_z = measure_sole_floor(body, soles["Left"])
    if left_sole_z > 0.012:
        l_thigh = rig.pose.bones[mixamo("LeftUpLeg")]
        l_shin = rig.pose.bones[mixamo("LeftLeg")]
        l_foot = rig.pose.bones[mixamo("LeftFoot")]
        l_rot = l_foot.matrix.to_quaternion()
        goal = l_foot.head + Vector((0.0, 0.0, -(left_sole_z - 0.005)))
        solve_two_bone_ik(l_thigh, l_shin, goal, Vector((0.12, -1.0, 0.0)))
        set_pose_bone_orientation(l_foot, l_rot)
        kneel_end = capture_current_pose(rig)
        n_def = len(defeat_clip) - 1
        for i in range(len(defeat_clip)):
            w = ease((i / float(n_def) - 0.50) / 0.50)
            if w > 0.0:
                defeat_clip[i] = defeat_clip[i].blend(kneel_end, w)
        defeat_clip[-1] = kneel_end.copy()
        x_ax = Vector((1.0, 0.0, 0.0))
        loop_n = len(defeat_loop) - 1
        rebuilt_loop: list[PoseSample] = []
        for i in range(loop_n + 1):
            breath = math.sin((i % loop_n) / float(loop_n) * math.tau)
            p_copy = kneel_end.copy()
            for bname, deg in ((mixamo("Spine2"), 2.4 * breath), (mixamo("Head"), -1.8 * breath)):
                if bname in p_copy.rotations:
                    p_copy.rotations[bname] = Quaternion(x_ax, math.radians(deg)) @ p_copy.rotations[bname]
            p_copy.travel.z += 0.005 * breath
            rebuilt_loop.append(p_copy)
        rebuilt_loop[-1] = rebuilt_loop[0].copy()
        defeat_loop = rebuilt_loop
    defeat_clip = apply_finger_grip(defeat_clip, axe_right)
    defeat_loop = apply_finger_grip(defeat_loop, axe_right)

    snatch_raw = load_mocap_take((AXE_PACK, "standing disarm underarm.fbx"), rig, fps=FPS, intervals=26)
    snatch_purse = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(
            [idle_pose.blend(snatch_raw[i], ease(i / 5.0) * ease((26 - i) / 6.0)) for i in range(27)],
            axe_right,
        ),
        soles,
    )

    ride_idle = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="idle", intervals=40), relaxed_left)
    ride_trot = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="trot", intervals=32), relaxed_left)
    ride_gallop = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="gallop", intervals=18), relaxed_left)
    mount_camel = apply_finger_grip(build_mount_camel(rig, idle_pose, ride_idle[0], intervals=42, dismount=False), relaxed_left)

    def _axe_contact_cb(idx: int, _total: int) -> None:
        if idx == ATTACK_CONTACT:
            _calibrate_axe_contact(rig, axe)

    clip_plan = [
        ("Idle", idle_frames, True, False, None),
        ("IdleVariant", idle_var_frames, True, False, None),
        ("Walk", walk_frames, True, False, None),
        ("WalkStart", walk_start, False, False, None),
        ("WalkStop", walk_stop, False, False, None),
        ("Run", run_frames, True, False, None),
        ("TurnLeft90", turn_l, False, False, None),
        ("TurnRight90", turn_r, False, False, None),
        ("TalkCalm", talk_calm, True, False, None),
        ("DrawWeapon", draw_weapon, False, False, None),
        ("BattleIdle", battle_idle, True, False, None),
        ("Guard", guard_clip, True, False, None),
        ("FocusLoop", focus_loop, True, False, None),
        ("DashIn", dash_in, True, False, None),
        ("LeapBack", leap_back, False, False, None),
        ("Attack", attack_frames, False, False, _axe_contact_cb),
        ("Brace", brace_clip, True, False, None),
        ("Block", block_clip, False, False, None),
        ("Dodge", dodge_clip, False, False, None),
        ("Hit", hit_clip, False, False, None),
        ("Defeat", defeat_clip, False, False, None),
        ("DefeatLoop", defeat_loop, True, False, None),
        ("SnatchPurse", snatch_purse, False, False, None),
        ("MountCamel", mount_camel, False, True, None),
        ("RideIdle", ride_idle, True, True, None),
        ("RideTrot", ride_trot, True, True, None),
        ("RideGallop", ride_gallop, True, True, None),
    ]

    for cname, frames, cyclic, riding, cb in clip_plan:
        bake_poses_to_nla(
            rig, cname, frames,
            is_cassim=False, is_riding=riding, cyclic=cyclic, post_pose_callback=cb,
        )
        print(f"[bake_al_ras_axe] Baked {cname:16s} ({len(frames) - 1} int)", flush=True)

    for src, alias in (
        ("TalkCalm", "Talk"),
        ("DashIn", "BattleAdvance"),
        ("LeapBack", "BattleRetreat"),
        ("RideIdle", "Ride"),
    ):
        clone_nla_alias(rig, src, alias)

    export_character_rig_and_blend(
        rig,
        body,
        (axe,),
        blend_path=args.blend,
        glb_path=args.glb,
        default_track="BattleIdle",
    )

    verify_reimported_glb(
        args.glb,
        expected_bones=67,
        required_clips=(
            "Idle", "IdleVariant", "Walk", "WalkStart", "WalkStop", "Run",
            "TurnLeft90", "TurnRight90", "TalkCalm", "Talk", "DrawWeapon",
            "BattleIdle", "Guard", "FocusLoop", "DashIn", "BattleAdvance",
            "LeapBack", "BattleRetreat", "Attack", "Brace", "Block", "Dodge",
            "Hit", "Defeat", "DefeatLoop", "SnatchPurse", "MountCamel",
            "RideIdle", "Ride", "RideTrot", "RideGallop",
        ),
        required_objects=("AlRasWeapon", "AttackContact"),
    )


if __name__ == "__main__":
    main()
