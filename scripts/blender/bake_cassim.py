"""Phase 3.2 — Build Cassim's standardized 71-bone rig, 4-bone coat, facial morphs,
1024px PBR textures, decimated weapons, and full 30 fps Mixamo/Rokoko clip catalog.

Outputs:
  - sources/3d/cassim-mixamo.blend
  - public/models/cassim-mixamo.glb

Run with Blender 5.3:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background \
        --factory-startup --disable-autoexec --python-exit-code 1 \
        --python scripts/blender/bake_cassim.py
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

from cassim_hands import align_shaft, fit_wrapped_handle
from djinns_rig_pipeline import (
    COAT_4_BONES,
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
    close_loop_seam,
    ease,
    export_character_rig_and_blend,
    find_sole_vertices,
    import_prepared_prop,
    load_mocap_take,
    make_relaxed_hand_pose,
    seat_handle,
    make_weapon_grip_pose,
    measure_sole_floor,
    mixamo,
    rest_rotations,
    restore_meshy_pbr_material,
    sample_sequence,
    set_pose_bone_orientation,
    solve_two_bone_ik,
    stabilize_pelvis_and_feet,
    upgrade_cassim_coat_4bones,
    verify_reimported_glb,
)


FPS = 30
ACTION_ADV = MIXAMO_DIR / "cassim/Action Adventure Pack.zip"
BASIC_LOCO = MIXAMO_DIR / "cassim/Basic Locomotion Pack.zip"
LITE_SWORD = MIXAMO_DIR / "cassim/Lite Sword and Shield Pack.zip"
MAGIC_SPELL = MIXAMO_DIR / "cassim/Magic Spell Pack.zip"
AXE_PACK = MIXAMO_DIR / "al-ras-axe/Pro Melee Axe Pack.zip"
IDLE_TO_SPRINT = MIXAMO_DIR / "cassim/Idle To Sprint.fbx"

ROKOKO_GOODCOP = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\DETECTIVE SHOW\MIXAMO\Interogation_GoodCop_mixamo.fbx"
ROKOKO_LAWYER = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\COURTROOM\MIXAMO\Lawyer_01_mixamo.fbx"
ROKOKO_RESCUE = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\KidPhoto_AlienSky\MIXAMO\RescuingDeadFriend_mixamo.fbx"
ROKOKO_SWORD = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\COMBAT\MIXAMO\Sword_Generic_mixamo.fbx"

SWORD_INTERVALS = 29
SWORD_IMPACT = 11
CALAME_INTERVALS = 31
CALAME_IMPACT = 19


def _replace_cassim_weapon(
    rig: bpy.types.Object,
    old_name: str,
    prepared_glb: Path,
    *,
    length: float,
    grip_fraction: float,
    is_sword: bool,
) -> bpy.types.Object:
    """Swap high-poly legacy weapon with Phase 2 decimated 1024px PBR mesh preserving exact grip."""
    old = bpy.data.objects[old_name]
    old.hide_set(False)
    parent_bone = old.parent_bone
    loc = old.location.copy()
    rot_mode = old.rotation_mode
    rot_q = old.rotation_quaternion.copy()
    rot_e = old.rotation_euler.copy()
    mpi = old.matrix_parent_inverse.copy()

    prop = import_prepared_prop(prepared_glb, f"{old_name}_New", max_size=1024)
    zs = [v.co.z for v in prop.data.vertices]
    lo, hi = min(zs), max(zs)
    span = max(hi - lo, 1e-4)
    handle_z = lo + span * grip_fraction
    band = [v.co for v in prop.data.vertices if abs(v.co.z - handle_z) < span * 0.025]
    handle = sum(band, Vector()) / len(band) if band else Vector((0.0, 0.0, handle_z))
    handle.z = handle_z
    prop.data.transform(Matrix.Scale(length / span, 4) @ Matrix.Translation(-handle))
    align_shaft(prop.data)
    if is_sword:
        fit_wrapped_handle(prop.data)
    prop.data.update()

    bpy.data.objects.remove(old, do_unlink=True)
    prop.name = old_name
    prop.parent = rig
    prop.parent_type = "BONE"
    prop.parent_bone = parent_bone
    prop.matrix_parent_inverse = mpi
    prop.location = loc
    prop.rotation_mode = rot_mode
    prop.rotation_quaternion = rot_q
    prop.rotation_euler = rot_e
    bpy.context.view_layer.update()
    return prop


def _create_contact_marker(rig: bpy.types.Object, name: str, prop: bpy.types.Object, *, is_calame: bool) -> bpy.types.Object:
    """Create or replace an Empty contact marker at the active striking zone of prop."""
    existing = bpy.data.objects.get(name)
    if existing is not None:
        bpy.data.objects.remove(existing, do_unlink=True)
    zs = [v.co.z for v in prop.data.vertices]
    lo, hi = min(zs), max(zs)
    span = hi - lo
    level = lo + span * (0.89 if is_calame else 0.19)
    ring = [v.co for v in prop.data.vertices if abs(v.co.z - level) < 0.035 * span]
    local_pt = sum(ring, Vector()) / len(ring) if ring else Vector((0.0, 0.0, level))
    local_pt.z = level

    marker = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(marker)
    marker.parent = rig
    marker.location = rig.matrix_world.inverted() @ (prop.matrix_world @ local_pt)
    marker.empty_display_type = "SPHERE"
    marker.empty_display_size = 0.037
    return marker


def _add_walk_knee_flex(
    rig: bpy.types.Object,
    samples: list[PoseSample],
    drop: float = 0.024,
    bounce_scale: float = 0.42,
) -> list[PoseSample]:
    """Damp excess mid-stance pelvis bounce and add subtle knee flexion while pinning ankles in world space."""
    min_tz = min(s.travel.z for s in samples)
    out: list[PoseSample] = []
    for s in samples:
        apply_pose(rig, s)
        ankles = {side: rig.pose.bones[mixamo(f"{side}Foot")].head.copy() for side in ("Left", "Right")}
        foot_rots = {side: rig.pose.bones[mixamo(f"{side}Foot")].matrix.to_quaternion() for side in ("Left", "Right")}
        lowered = s.copy()
        lowered.travel.z = min_tz + (s.travel.z - min_tz) * bounce_scale - drop
        apply_pose(rig, lowered)
        for side, sign in (("Left", 1.0), ("Right", -1.0)):
            thigh = rig.pose.bones[mixamo(f"{side}UpLeg")]
            shin = rig.pose.bones[mixamo(f"{side}Leg")]
            foot = rig.pose.bones[mixamo(f"{side}Foot")]
            solve_two_bone_ik(thigh, shin, ankles[side], Vector((sign * 0.02, -1.0, 0.0)))
            set_pose_bone_orientation(foot, foot_rots[side])
        out.append(capture_current_pose(rig))
    out[-1] = out[0].copy()
    return out


def _refine_cassim_run(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    samples: list[PoseSample],
    soles: dict[str, tuple[int, ...]],
) -> list[PoseSample]:
    """Keep Cassim's run athletic and organic while preventing splay/pigeon-toeing or pelvis jitter."""
    stabilized = stabilize_pelvis_and_feet(rig, body, samples, soles, cyclic=True, lock_stationary_feet=False, sigma=1.5)

    # Precompute heel & toe vertex groups matching cassimRetargeted.test.mjs
    sole_groups: dict[str, tuple[tuple[int, ...], tuple[int, ...]]] = {}
    for side in ("Left", "Right"):
        g_foot = body.vertex_groups.get(mixamo(f"{side}Foot"))
        g_toe = body.vertex_groups.get(mixamo(f"{side}ToeBase"))
        foot_ids = {g.index for g in (g_foot, g_toe) if g is not None}
        verts = []
        for v in body.data.vertices:
            if v.co.z > 0.04:
                continue
            w = sum(g.weight for g in v.groups if g.group in foot_ids)
            if w >= 0.15:
                verts.append(v.index)
        verts.sort(key=lambda idx: -body.data.vertices[idx].co.y)
        gs = max(1, int(len(verts) * 0.23))
        sole_groups[side] = (tuple(verts[:gs]), tuple(verts[-gs:]))

    def _measure_sole_yaw(side: str) -> float:
        heel_ids, toe_ids = sole_groups[side]
        dg = bpy.context.evaluated_depsgraph_get()
        eval_obj = body.evaluated_get(dg)
        eval_mesh = eval_obj.to_mesh()
        try:
            mw = eval_obj.matrix_world
            hc = sum((mw @ eval_mesh.vertices[i].co for i in heel_ids), Vector()) / float(len(heel_ids))
            tc = sum((mw @ eval_mesh.vertices[i].co for i in toe_ids), Vector()) / float(len(toe_ids))
            boot = tc - hc
            return math.atan2(boot.x, -boot.y)
        finally:
            eval_obj.to_mesh_clear()

    out: list[PoseSample] = []
    for s in stabilized:
        apply_pose(rig, s)
        # Keep ankles within a crisp athletic track (< 0.185 m) and deformed sole yaw strictly < 5 deg
        for side, sign in (("Left", 1.0), ("Right", -1.0)):
            thigh = rig.pose.bones[mixamo(f"{side}UpLeg")]
            shin = rig.pose.bones[mixamo(f"{side}Leg")]
            foot = rig.pose.bones[mixamo(f"{side}Foot")]

            ankle = foot.head.copy()
            max_x = 0.088
            if sign * ankle.x > max_x:
                ankle.x = sign * (max_x + (sign * ankle.x - max_x) * 0.20)
            pole = Vector((sign * 0.015, -1.0, 0.0))
            foot_q = foot.matrix.to_quaternion()
            solve_two_bone_ik(thigh, shin, ankle, pole)
            set_pose_bone_orientation(foot, foot_q)

            sole_yaw = _measure_sole_yaw(side)
            target_yaw = max(math.radians(-4.0), min(math.radians(4.0), sole_yaw))
            delta_yaw = target_yaw - sole_yaw
            if abs(delta_yaw) > 1e-4:
                base_q = foot.matrix.to_quaternion()
                set_pose_bone_orientation(foot, Quaternion(Vector((0.0, 0.0, 1.0)), delta_yaw) @ base_q)
                new_yaw = _measure_sole_yaw(side)
                if abs(new_yaw) > abs(sole_yaw):
                    set_pose_bone_orientation(foot, Quaternion(Vector((0.0, 0.0, 1.0)), -delta_yaw) @ base_q)

        out.append(capture_current_pose(rig))
    out[-1] = out[0].copy()
    return out


def _guide_sword_attack(rig: bpy.types.Object, sword: bpy.types.Object, phase: float) -> None:
    impact = SWORD_IMPACT / float(SWORD_INTERVALS)
    strength = ease((phase - 0.20) / (impact - 0.20)) * ease((0.68 - phase) / (0.68 - impact))
    if strength <= 1e-4:
        return
    arm = rig.pose.bones[mixamo("RightArm")]
    forearm = rig.pose.bones[mixamo("RightForeArm")]
    hand = rig.pose.bones[mixamo("RightHand")]
    wrist = hand.head.lerp(Vector((-0.23, -0.46, 1.08)), 0.55 * strength)
    solve_two_bone_ik(arm, forearm, wrist, forearm.head - arm.head)
    blade_local = sword.rotation_quaternion @ Vector((0.0, 0.0, -1.0))
    orient = hand.matrix.to_quaternion()
    cur = orient @ blade_local
    goal = cur.lerp(Vector((0.31, -0.94, 0.11)).normalized(), 0.72 * strength).normalized()
    set_pose_bone_orientation(hand, cur.rotation_difference(goal) @ orient)


def _hold_sword_low_clear(rig: bpy.types.Object, sword: bpy.types.Object, weight: float = 1.0) -> None:
    """Keep Cassim's right-hand cimeterre strictly low and lateral at hip guard (>0.25m from head)."""
    if weight <= 1e-4:
        return
    arm = rig.pose.bones[mixamo("RightArm")]
    forearm = rig.pose.bones[mixamo("RightForeArm")]
    hand = rig.pose.bones[mixamo("RightHand")]
    hips = rig.pose.bones[HIPS]
    target_wrist = hips.head + Vector((-0.36, -0.14, 0.04))
    wrist = hand.head.lerp(target_wrist, weight)
    solve_two_bone_ik(arm, forearm, wrist, Vector((-0.75, 0.35, -0.45)))
    blade_local = sword.rotation_quaternion @ Vector((0.0, 0.0, -1.0))
    orient = hand.matrix.to_quaternion()
    cur = orient @ blade_local
    goal = cur.lerp(Vector((-0.52, -0.78, -0.34)).normalized(), weight).normalized()
    set_pose_bone_orientation(hand, cur.rotation_difference(goal) @ orient)


def _build_calame_ability(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    soles: dict[str, tuple[int, ...]],
    guard_pose: PoseSample,
    sword: bpy.types.Object,
    calame: bpy.types.Object,
) -> list[PoseSample]:
    """Left-hand Calame strike from mirrored Rokoko Sword_Generic with safe low right-hand cimeterre."""
    raw = load_mocap_take(
        ROKOKO_SWORD,
        rig,
        fps=FPS,
        subwindow=(240, 272),
        intervals=CALAME_INTERVALS,
        is_rokoko=True,
        unyaw=True,
        mirror_x=True,
    )
    out: list[PoseSample] = []
    impact_phase = CALAME_IMPACT / float(CALAME_INTERVALS)
    for i in range(CALAME_INTERVALS + 1):
        p = i / float(CALAME_INTERVALS)
        env = ease(p / 0.18) * ease((1.0 - p) / 0.24)
        pose = guard_pose.blend(raw[i], 0.85 * env)
        # Keep lunge compact and centered
        pose.travel = Vector((
            guard_pose.travel.x + (raw[i].travel.x - raw[0].travel.x) * 0.22 * env,
            guard_pose.travel.y + max(-0.22, min(0.10, (raw[i].travel.y - raw[0].travel.y) * 0.28)) * env,
            guard_pose.travel.z + max(-0.08, min(0.05, (raw[i].travel.z - raw[0].travel.z) * 0.55)) * env,
        ))
        apply_pose(rig, pose)

        # Guide left hand Calame cleanly forward at impact (19/31)
        hit = ease((p - 0.36) / (impact_phase - 0.36)) * ease((0.86 - p) / (0.86 - impact_phase))
        if hit > 1e-4:
            l_arm = rig.pose.bones[mixamo("LeftArm")]
            l_fa = rig.pose.bones[mixamo("LeftForeArm")]
            l_hand = rig.pose.bones[mixamo("LeftHand")]
            target_l = l_hand.head.lerp(Vector((0.26, -0.54, 1.09)), 0.78 * hit)
            solve_two_bone_ik(l_arm, l_fa, target_l, Vector((0.72, 0.25, -0.40)))
            c_local = calame.rotation_quaternion @ Vector((0.0, 0.0, 1.0))
            orient = l_hand.matrix.to_quaternion()
            cur = orient @ c_local
            goal = cur.lerp(Vector((0.18, -0.94, 0.28)).normalized(), 0.82 * hit).normalized()
            set_pose_bone_orientation(l_hand, cur.rotation_difference(goal) @ orient)

        # CRITICAL: Hold right-hand cimeterre strictly low at hip guard so blade never nears head!
        _hold_sword_low_clear(rig, sword, weight=max(0.75, env))
        out.append(capture_current_pose(rig))

    out[0] = guard_pose.copy()
    out[-1] = guard_pose.copy()
    return stabilize_pelvis_and_feet(rig, body, out, soles, cyclic=False, sigma=1.4)


def _build_protect_mahdi(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    soles: dict[str, tuple[int, ...]],
    idle_pose: PoseSample,
    guard_pose: PoseSample,
    draw_take: list[PoseSample],
    sword: bpy.types.Object,
) -> list[PoseSample]:
    """Cassim steps defensively in front of Mahdi with low-forward cimeterre (>0.25m clear of head)."""
    intervals = 28
    out: list[PoseSample] = []
    for i in range(intervals + 1):
        p = i / float(intervals)
        draw_p = sample_sequence(draw_take, min(1.0, p * 1.15))
        draw_w = ease(p / 0.25) * (1.0 - ease((p - 0.45) / 0.40))
        guard_w = ease((p - 0.30) / 0.55)
        pose = idle_pose.blend(draw_p, draw_w * 0.65).blend(guard_pose, guard_w)
        apply_pose(rig, pose)

        # Protective left arm reaches slightly back/side to shield Mahdi
        shield_w = ease(p / 0.28) * ease((1.0 - p) / 0.28)
        if shield_w > 1e-4:
            l_arm = rig.pose.bones[mixamo("LeftArm")]
            l_fa = rig.pose.bones[mixamo("LeftForeArm")]
            l_hand = rig.pose.bones[mixamo("LeftHand")]
            hips = rig.pose.bones[HIPS]
            target_l = l_hand.head.lerp(hips.head + Vector((0.38, 0.10, 0.18)), 0.72 * shield_w)
            solve_two_bone_ik(l_arm, l_fa, target_l, Vector((0.65, 0.40, -0.35)))

        # Keep right-hand cimeterre strictly low & forward-clear of head
        _hold_sword_low_clear(rig, sword, weight=0.90)
        out.append(capture_current_pose(rig))
    return stabilize_pelvis_and_feet(rig, body, out, soles, cyclic=False, sigma=1.4)


def _build_supported_walk(
    rig: bpy.types.Object,
    walk_cycle: list[PoseSample],
) -> list[PoseSample]:
    """Slow supportive walk cycle with Cassim's right arm braced around Mahdi's shoulder."""
    intervals = 34
    out: list[PoseSample] = []
    for i in range(intervals + 1):
        p = (i % intervals) / float(intervals)
        pose = sample_sequence(walk_cycle, p)
        apply_pose(rig, pose)
        hips = rig.pose.bones[HIPS]
        r_arm = rig.pose.bones[mixamo("RightArm")]
        r_fa = rig.pose.bones[mixamo("RightForeArm")]
        solve_two_bone_ik(r_arm, r_fa, hips.head + Vector((-0.34, -0.24, 0.36)), Vector((-0.65, 0.30, -0.30)))
        out.append(capture_current_pose(rig))
    out[-1] = out[0].copy()
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCES_3D / "cassim-mixamo.blend")
    parser.add_argument("--blend", type=Path, default=SOURCES_3D / "cassim-mixamo.blend")
    parser.add_argument("--glb", type=Path, default=ROOT / "public/models/cassim-mixamo.glb")
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)

    bpy.ops.wm.open_mainfile(filepath=str(args.source.resolve()), use_scripts=False, load_ui=False)
    body = bpy.data.objects["Cassim"]
    rig = bpy.data.objects["Cassim Mixamo Rig"]
    rig.data.pose_position = "POSE"
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1

    # Clear old actions & contact markers
    clear_all_nla_and_actions(rig)
    for cname in ("AttackContact", "AbilityContact", "PilotSwordAttackContact", "RokokoCalameContact"):
        old_m = bpy.data.objects.get(cname)
        if old_m is not None:
            bpy.data.objects.remove(old_m, do_unlink=True)

    # 1. Restore 1024px PBR textures on Cassim from meshy-originals/cassim.glb
    restore_meshy_pbr_material(body, MESHY_DIR / "cassim.glb", max_size=1024, material_name="Cassim_CelPBR")

    # 2. Swap high-poly weapons with Phase 2 decimated PBR weapons
    sword = _replace_cassim_weapon(
        rig, "BattleSword", SOURCES_3D / "Cassim-sword.glb",
        length=0.77, grip_fraction=0.897, is_sword=True,
    )
    calame = _replace_cassim_weapon(
        rig, "BattleCalame", SOURCES_3D / "Calame.glb",
        length=0.31, grip_fraction=0.48, is_sword=False,
    )

    # 3. Upgrade rig: 4-bone articulated coat + ForeArmTwist.L/R (71 deform bones total) + 5 facial morphs
    upgrade_cassim_coat_4bones(rig, body)
    add_forearm_twist_bones(rig, body)
    add_facial_shape_keys(body, "cassim")

    soles = find_sole_vertices(body, rig)
    rest_pose = PoseSample(rest_rotations(rig), Vector())
    seat_handle(rig, sword, "Right", 0.033)
    seat_handle(rig, calame, "Left", 0.026)
    relaxed_fingers = make_relaxed_hand_pose(rig, rest_pose, curl_rad=0.22)
    weapon_fingers = make_weapon_grip_pose(rig, rest_pose, sides=("Left", "Right"))

    # 4. Load & process locomotion mocap
    idle_raw = load_mocap_take(
        (MIXAMO_DIR / "al-ras/Pro Melee Axe Pack.zip", "unarmed idle.fbx"),
        rig, fps=FPS, intervals=90, unyaw=True, close_seam=True, seam_blend_frames=8,
    )
    idle_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(idle_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )
    idle_pose = idle_frames[0]

    idle_var_raw = load_mocap_take((ACTION_ADV, "idle (3).fbx"), rig, fps=FPS, intervals=98, close_seam=True, seam_blend_frames=8)
    idle_var_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(idle_var_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    walk_raw = load_mocap_take(
        (ACTION_ADV, "walking.fbx"), rig, fps=FPS, intervals=31, in_place=True, first_contact=26,
    )
    walk_frames = _add_walk_knee_flex(
        rig,
        stabilize_pelvis_and_feet(
            rig, body, apply_finger_grip(walk_raw, relaxed_fingers), soles, cyclic=True, sigma=1.4,
        ),
        drop=0.024,
        bounce_scale=0.42,
    )
    walk_start = stabilize_pelvis_and_feet(rig, body, build_start_transition(idle_pose, walk_frames, 16), soles)
    walk_stop = stabilize_pelvis_and_feet(rig, body, build_stop_transition(walk_frames, idle_pose, 18), soles)

    run_raw = load_mocap_take(
        (ACTION_ADV, "running.fbx"), rig, fps=FPS, intervals=21, in_place=True, first_contact=19,
    )
    run_frames = _refine_cassim_run(rig, body, apply_finger_grip(run_raw, relaxed_fingers), soles)

    run_start_raw = load_mocap_take(IDLE_TO_SPRINT, rig, fps=FPS, intervals=24, in_place=True)
    run_start = stabilize_pelvis_and_feet(rig, body, apply_finger_grip(run_start_raw, relaxed_fingers), soles)

    run_stop_raw = load_mocap_take((ACTION_ADV, "run to stop.fbx"), rig, fps=FPS, intervals=27, in_place=True)
    run_stop = stabilize_pelvis_and_feet(rig, body, apply_finger_grip(run_stop_raw, relaxed_fingers), soles)

    turn_l = stabilize_pelvis_and_feet(
        rig, body,
        apply_finger_grip(load_mocap_take((BASIC_LOCO, "left turn 90.fbx"), rig, fps=FPS, intervals=28), relaxed_fingers),
        soles,
    )
    turn_r = stabilize_pelvis_and_feet(
        rig, body,
        apply_finger_grip(load_mocap_take((BASIC_LOCO, "right turn 90.fbx"), rig, fps=FPS, intervals=28), relaxed_fingers),
        soles,
    )

    # 5. Rokoko standing dialogues (unyawed, foot-locked)
    talk_calm_raw = load_mocap_take(
        ROKOKO_GOODCOP, rig, fps=FPS, subwindow=(216, 288), intervals=90, is_rokoko=True, unyaw=True, close_seam=True,
    )
    talk_calm = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_calm_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )
    talk_emph_raw = load_mocap_take(
        ROKOKO_LAWYER, rig, fps=FPS, subwindow=(312, 392), intervals=100, is_rokoko=True, unyaw=True, close_seam=True,
    )
    talk_emph = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_emph_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )
    talk_crossed_raw = load_mocap_take(
        ROKOKO_GOODCOP, rig, fps=FPS, subwindow=(336, 424), intervals=110, is_rokoko=True, unyaw=True, close_seam=True,
    )
    talk_crossed = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_crossed_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    # 6. Combat mocap (100% dynamic Mixamo + Rokoko)
    battle_idle_raw = load_mocap_take(
        (LITE_SWORD, "sword and shield idle.fbx"), rig, fps=FPS, intervals=76, close_seam=True, seam_blend_frames=6,
    )
    battle_idle = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(battle_idle_raw, weapon_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )
    guard_pose = battle_idle[0]

    draw_raw = load_mocap_take((LITE_SWORD, "draw sword 1.fbx"), rig, fps=FPS, intervals=22)
    draw_weapon = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(draw_raw, weapon_fingers), soles,
    )

    focus_raw = load_mocap_take((MAGIC_SPELL, "standing idle.fbx"), rig, fps=FPS, intervals=56, close_seam=True)
    focus_loop = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(focus_raw, weapon_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    dash_raw = load_mocap_take((LITE_SWORD, "sword and shield run.fbx"), rig, fps=FPS, intervals=21, in_place=True)
    dash_in = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(dash_raw, weapon_fingers), soles, cyclic=True, sigma=1.4,
    )

    jump_raw = load_mocap_take((BASIC_LOCO, "jump.fbx"), rig, fps=FPS, intervals=32, in_place=True)
    leap_back = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(build_leap_back(guard_pose, jump_raw, 24), weapon_fingers),
        soles, allow_airborne=True, sigma=1.2,
    )

    # Primary cimeterre Attack (29 int, impact at 11/29)
    sword_raw = load_mocap_take((LITE_SWORD, "sword and shield attack (4).fbx"), rig, fps=FPS, intervals=SWORD_INTERVALS)
    sword_frames: list[PoseSample] = []
    for idx in range(SWORD_INTERVALS + 1):
        p = idx / float(SWORD_INTERVALS)
        w = ease(p / 0.18) * ease((1.0 - p) / 0.25)
        pose = guard_pose.blend(sword_raw[idx], w)
        apply_pose(rig, pose)
        _guide_sword_attack(rig, sword, p)
        sword_frames.append(capture_current_pose(rig))
    sword_frames[0] = guard_pose.copy()
    sword_frames[-1] = guard_pose.copy()
    attack_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(sword_frames, weapon_fingers), soles, sigma=1.3,
    )

    # Calame Ability (31 int, impact at 19/31, right-hand sword safe & low)
    calame_frames = apply_finger_grip(
        _build_calame_ability(rig, body, soles, guard_pose, sword, calame),
        weapon_fingers,
    )

    guard_raw = load_mocap_take((LITE_SWORD, "sword and shield block idle.fbx"), rig, fps=FPS, intervals=42, close_seam=True)
    guard_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(guard_raw, weapon_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    brace_clip: list[PoseSample] = []
    for i in range(29):
        p = i / 28.0
        s = sample_sequence(guard_clip, p).copy()
        s.travel.z -= 0.045 * ease(min(1.0, p / 0.30))
        brace_clip.append(s)
    brace_clip = stabilize_pelvis_and_feet(rig, body, brace_clip, soles, cyclic=True, lock_stationary_feet=True)

    block_raw = load_mocap_take((LITE_SWORD, "sword and shield block.fbx"), rig, fps=FPS, intervals=19)
    block_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(
            [guard_clip[0].blend(block_raw[i], ease(i / 4.0) * ease((19 - i) / 5.0)) for i in range(20)],
            weapon_fingers,
        ),
        soles,
    )

    strafe_raw = load_mocap_take((LITE_SWORD, "sword and shield strafe (2).fbx"), rig, fps=FPS, intervals=21, in_place=True)
    dodge_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(build_lateral_dodge(guard_pose, strafe_raw, 20, lateral_distance=0.28), weapon_fingers),
        soles,
    )

    hit_raw = load_mocap_take((AXE_PACK, "standing react large from left.fbx"), rig, fps=FPS, intervals=22)
    hit_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(
            [guard_pose.blend(hit_raw[i], ease(i / 3.0) * ease((22 - i) / 6.0)) for i in range(23)],
            weapon_fingers,
        ),
        soles,
    )

    death_raw = load_mocap_take((LITE_SWORD, "sword and shield death.fbx"), rig, fps=FPS, intervals=42)
    defeat_clip, defeat_loop = build_kneel_defeat(rig, body, soles, guard_pose, death_raw, intervals=36)
    defeat_clip = apply_finger_grip(defeat_clip, weapon_fingers)
    defeat_loop = apply_finger_grip(defeat_loop, weapon_fingers)

    item_raw = load_mocap_take((MAGIC_SPELL, "standing 1H cast spell 01.fbx"), rig, fps=FPS, subwindow=(1, 40), intervals=28)
    item_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(
            [guard_pose.blend(item_raw[i], ease(i / 5.0) * ease((28 - i) / 6.0) * 0.78) for i in range(29)],
            weapon_fingers,
        ),
        soles, lock_stationary_feet=True,
    )

    victory_raw = load_mocap_take((LITE_SWORD, "sheath sword 1.fbx"), rig, fps=FPS, intervals=38)
    victory_clip = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(victory_raw, weapon_fingers), soles, lock_stationary_feet=True,
    )

    # 7. Cinematics & Co-Animated Dromedary Clips
    ride_idle = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="idle", intervals=40), relaxed_fingers)
    ride_trot = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="trot", intervals=32), relaxed_fingers)
    ride_gallop = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="gallop", intervals=18), relaxed_fingers)
    mount_rear = apply_finger_grip(build_mount_camel(rig, idle_pose, ride_idle[0], intervals=42, dismount=False), relaxed_fingers)
    dismount = apply_finger_grip(build_mount_camel(rig, idle_pose, ride_idle[0], intervals=34, dismount=True), relaxed_fingers)

    protect_mahdi = apply_finger_grip(
        _build_protect_mahdi(rig, body, soles, idle_pose, guard_pose, draw_weapon, sword),
        relaxed_fingers,
    )

    crouch_raw = load_mocap_take(
        ROKOKO_RESCUE, rig, fps=FPS, subwindow=(385, 438), intervals=44, is_rokoko=True, unyaw=True,
    )
    crouch_inspect = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(crouch_raw, relaxed_fingers), soles,
    )

    catch_raw = load_mocap_take(
        ROKOKO_RESCUE, rig, fps=FPS, subwindow=(404, 444), intervals=34, is_rokoko=True, unyaw=True,
    )
    catch_shoulders = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(catch_raw, relaxed_fingers), soles,
    )

    supported_walk = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(_build_supported_walk(rig, walk_frames), relaxed_fingers), soles, cyclic=True,
    )

    # 8. Bake all primary clips to Blender 5.3 NLA tracks (with 4-bone coat + ForeArmTwist.L/R)
    def _sword_contact_cb(idx: int, _total: int) -> None:
        if idx == SWORD_IMPACT:
            _create_contact_marker(rig, "AttackContact", sword, is_calame=False)
            _create_contact_marker(rig, "PilotSwordAttackContact", sword, is_calame=False)

    def _calame_contact_cb(idx: int, _total: int) -> None:
        if idx == CALAME_IMPACT:
            _create_contact_marker(rig, "AbilityContact", calame, is_calame=True)
            _create_contact_marker(rig, "RokokoCalameContact", calame, is_calame=True)

    clip_plan = [
        ("Idle", idle_frames, True, False, None),
        ("IdleVariant", idle_var_frames, True, False, None),
        ("Walk", walk_frames, True, False, None),
        ("WalkStart", walk_start, False, False, None),
        ("WalkStop", walk_stop, False, False, None),
        ("Run", run_frames, True, False, None),
        ("RunStart", run_start, False, False, None),
        ("RunStop", run_stop, False, False, None),
        ("TurnLeft90", turn_l, False, False, None),
        ("TurnRight90", turn_r, False, False, None),
        ("TalkCalm", talk_calm, True, False, None),
        ("TalkEmphatic", talk_emph, True, False, None),
        ("TalkArmsCrossed", talk_crossed, True, False, None),
        ("DrawWeapon", draw_weapon, False, False, None),
        ("BattleIdle", battle_idle, True, False, None),
        ("FocusLoop", focus_loop, True, False, None),
        ("DashIn", dash_in, True, False, None),
        ("LeapBack", leap_back, False, False, None),
        ("Attack", attack_frames, False, False, _sword_contact_cb),
        ("Ability", calame_frames, False, False, _calame_contact_cb),
        ("Guard", guard_clip, True, False, None),
        ("Brace", brace_clip, True, False, None),
        ("Block", block_clip, False, False, None),
        ("Dodge", dodge_clip, False, False, None),
        ("Hit", hit_clip, False, False, None),
        ("Defeat", defeat_clip, False, False, None),
        ("DefeatLoop", defeat_loop, True, False, None),
        ("Item", item_clip, False, False, None),
        ("Victory", victory_clip, False, False, None),
        ("RideIdle", ride_idle, True, True, None),
        ("RideTrot", ride_trot, True, True, None),
        ("RideGallop", ride_gallop, True, True, None),
        ("MountCamelRear", mount_rear, False, True, None),
        ("DismountCamel", dismount, False, True, None),
        ("ProtectMahdi", protect_mahdi, False, False, None),
        ("CrouchInspectWound", crouch_inspect, False, False, None),
        ("CatchShoulders", catch_shoulders, False, False, None),
        ("SupportedWalkLoop", supported_walk, True, False, None),
    ]

    for cname, frames, cyclic, riding, cb in clip_plan:
        bake_poses_to_nla(
            rig, cname, frames,
            is_cassim=True, is_riding=riding, cyclic=cyclic, post_pose_callback=cb,
        )
        print(f"[bake_cassim] Baked {cname} ({len(frames) - 1} int)", flush=True)

    # Legacy clip aliases consumed by current DesertScene / BalaOpeningScene / BalaBattleScene / tests
    aliases = (
        ("Walk", "PilotWalk"),
        ("Run", "PilotRun"),
        ("Attack", "PilotSwordAttack"),
        ("Ability", "RokokoCalame"),
        ("TalkCalm", "Talk"),
        ("DashIn", "BattleAdvance"),
        ("LeapBack", "BattleRetreat"),
        ("ProtectMahdi", "Cover"),
        ("CatchShoulders", "Support"),
        ("RideIdle", "Ride"),
        ("RideTrot", "Trot"),
    )
    for src, alias in aliases:
        clone_nla_alias(rig, src, alias)

    export_character_rig_and_blend(
        rig,
        body,
        (sword, calame),
        blend_path=args.blend,
        glb_path=args.glb,
        default_track="Idle",
        hide_props_in_blend=(sword, calame),
    )

    verify_reimported_glb(
        args.glb,
        expected_bones=71,
        required_clips=(
            "Idle", "Walk", "PilotWalk", "Run", "PilotRun", "Talk", "TalkCalm",
            "BattleIdle", "Attack", "PilotSwordAttack", "Ability", "RokokoCalame",
            "DashIn", "BattleAdvance", "LeapBack", "BattleRetreat", "Dodge",
            "FocusLoop", "Guard", "Brace", "Block", "Hit", "Defeat", "DefeatLoop",
            "RideIdle", "Ride", "ProtectMahdi", "Cover", "CatchShoulders", "Support",
        ),
        required_objects=(
            "BattleSword", "BattleCalame",
            "AttackContact", "AbilityContact", "PilotSwordAttackContact", "RokokoCalameContact",
        ),
    )


if __name__ == "__main__":
    main()
