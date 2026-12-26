"""Phase 3.3 — Build Mahdi's standardized 67-bone rig, facial morphs, 1024px PBR textures,
curved Arabian scimitar (BattleSword), rebuilt flank wound (BattleWound), preserved eyes/glasses,
and full 30 fps Mixamo/Rokoko clip catalog.

Outputs:
  - sources/3d/mahdi-mixamo.blend
  - public/models/mahdi-mixamo.glb

Run with Blender 5.3:
    $env:TEMP = "$env:LOCALAPPDATA\\Temp"
    & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background `
        --factory-startup --disable-autoexec --python-exit-code 1 `
        --python scripts/blender/bake_mahdi.py
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from djinns_rig_pipeline import (
    HIPS,
    MAX_SKIN_INFLUENCES,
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
    ease,
    export_character_rig_and_blend,
    find_sole_vertices,
    import_prepared_prop,
    load_mocap_take,
    make_relaxed_hand_pose,
    make_thumbs_up_hand_pose,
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
    verify_reimported_glb,
    write_normalized_weights,
)


FPS = 30
ACTION_ADV = MIXAMO_DIR / "cassim/Action Adventure Pack.zip"
BASIC_LOCO = MIXAMO_DIR / "cassim/Basic Locomotion Pack.zip"
LITE_SWORD = MIXAMO_DIR / "cassim/Lite Sword and Shield Pack.zip"
MAGIC_SPELL = MIXAMO_DIR / "cassim/Magic Spell Pack.zip"
AXE_PACK = MIXAMO_DIR / "al-ras-axe/Pro Melee Axe Pack.zip"
IDLE_TO_SPRINT = MIXAMO_DIR / "cassim/Idle To Sprint.fbx"
MAHDI_DRAW_FBX = MIXAMO_DIR / "mahdi/Standing Idle To Fight Idle (1).fbx"

ROKOKO_GOODCOP = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\DETECTIVE SHOW\MIXAMO\Interogation_GoodCop_mixamo.fbx"
ROKOKO_SHRUGGING = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\ClassicTV_Shots\Mixamo\Shrugging_mixamo.fbx"
ROKOKO_SITCOM = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\ClassicTV_Shots\Mixamo\SitcomIntroShots_mixamo.fbx"
ROKOKO_LAWYER = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\COURTROOM\MIXAMO\Lawyer_01_mixamo.fbx"
ROKOKO_STOMACH = ROKOKO_ROOT / r"RokokoTVContest_MocapAssets\Illness\Mixamo\StomacheIssue_mixamo.fbx"

ATTACK_INTERVALS = 29
ATTACK_IMPACT = 14


def _verify_eyes_and_glasses(rig: bpy.types.Object) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Ensure MahdiEyes & MahdiGlassRims stay skinned to mixamorig:Head with >= 3 mm clearance."""
    eyes = bpy.data.objects["MahdiEyes"]
    rims = bpy.data.objects["MahdiGlassRims"]
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()

    head_bone = mixamo("Head")
    for obj in (eyes, rims):
        obj.hide_set(False)
        obj.parent = rig
        if head_bone not in obj.vertex_groups:
            vg = obj.vertex_groups.new(name=head_bone)
            vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        arm_mod = next((m for m in obj.modifiers if m.type == "ARMATURE"), None)
        if arm_mod is None:
            arm_mod = obj.modifiers.new("Armature", "ARMATURE")
        arm_mod.object = rig

    # In Blender -Y is front: eyeFront is min(y) of eyes, backOfRims is max(y) of rims.
    # Clearance in front of eye = eyeFront - backOfRims (positive when rims sit forward of eyes).
    eye_front_y = min((eyes.matrix_world @ v.co).y for v in eyes.data.vertices)
    rims_back_y = max((rims.matrix_world @ v.co).y for v in rims.data.vertices)
    clearance = eye_front_y - rims_back_y
    if clearance <= 0.003:
        raise RuntimeError(
            f"MahdiGlassRims clearance too small: {clearance:.5f} m (eyeFront={eye_front_y:.5f}, rimsBack={rims_back_y:.5f})"
        )
    print(f"[bake_mahdi] Verified MahdiEyes/MahdiGlassRims clearance = {clearance * 1000.0:.2f} mm", flush=True)
    rig.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    return rims, eyes


def _mount_mahdi_scimitar(rig: bpy.types.Object, scimitar_glb: Path) -> bpy.types.Object:
    """Replace old BattleSword with 0.42 m curved Arabian scimitar mounted cleanly in RightHand."""
    old = bpy.data.objects.get("BattleSword")
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)

    prop = import_prepared_prop(scimitar_glb, "BattleSword", max_size=1024)
    zs = [v.co.z for v in prop.data.vertices]
    span = max(zs) - min(zs)
    if not (0.38 <= span <= 0.46):
        raise RuntimeError(f"Expected mahdi-scimitar span in [0.38, 0.46] m, got {span:.4f} m")

    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()

    rh = rig.data.bones[mixamo("RightHand")]
    idx1 = rig.data.bones[mixamo("RightHandIndex1")]
    mid1 = rig.data.bones[mixamo("RightHandMiddle1")]
    pnk1 = rig.data.bones[mixamo("RightHandPinky1")]

    # Right-hand saber/scimitar frame in armature space:
    #   -Z (blade axis)          -> thumb_dir (index minus pinky, pointing forward out thumb side)
    #   -X (convex cutting belly)-> along_dir (wrist to middle knuckle, facing into the strike)
    #   +Y (blade thickness)     -> palm normal (-palm = inward)
    thumb_dir = (idx1.head_local - pnk1.head_local).normalized()
    along_dir = (mid1.head_local - rh.head_local).normalized()
    palm_dorsal = along_dir.cross(thumb_dir).normalized()

    z_axis = -thumb_dir
    x_proj = -(along_dir - z_axis * along_dir.dot(z_axis))
    x_axis = x_proj.normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    rot_arm = Matrix((x_axis, y_axis, z_axis)).transposed()

    palm_center = rh.head_local.lerp(mid1.head_local, 0.56) - palm_dorsal * 0.015
    grip_local = Vector((0.0, 0.0, 0.018))
    prop_world = rot_arm.to_4x4()
    prop_world.translation = palm_center - (rot_arm @ grip_local)

    prop.parent = rig
    prop.parent_type = "BONE"
    prop.parent_bone = mixamo("RightHand")
    prop.matrix_parent_inverse = Matrix.Identity(4)
    prop.rotation_mode = "QUATERNION"
    bpy.context.view_layer.update()
    prop.matrix_world = rig.matrix_world @ prop_world
    bpy.context.view_layer.update()

    rig.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    print(f"[bake_mahdi] Mounted BattleSword (scimitar span={span:.4f} m) in RightHand", flush=True)
    return prop


def _surface_weights(
    vertices: bpy.types.MeshVertices,
    tri: tuple[int, int, int],
    point: Vector,
    idx_to_name: dict[int, str],
) -> dict[str, float]:
    a, b, c = (vertices[index].co for index in tri)
    u, v, w = b - a, c - a, point - a
    uu, uv, vv = u.dot(u), u.dot(v), v.dot(v)
    det = uu * vv - uv * uv
    if abs(det) < 1e-12:
        ratios = (1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0)
    else:
        bw = (vv * w.dot(u) - uv * w.dot(v)) / det
        cw = (uu * w.dot(v) - uv * w.dot(u)) / det
        ratios = (max(0.0, 1.0 - bw - cw), max(0.0, bw), max(0.0, cw))
    weights: dict[str, float] = {}
    for v_idx, ratio in zip(tri, ratios):
        if ratio <= 1e-7:
            continue
        for g in vertices[v_idx].groups:
            bname = idx_to_name.get(g.group)
            if bname and g.weight > 1e-7:
                weights[bname] = weights.get(bname, 0.0) + ratio * float(g.weight)
    return weights


def _rebuild_battle_wound(rig: bpy.types.Object, body: bpy.types.Object) -> bpy.types.Object:
    """Rebuild BattleWound on Mahdi's right-front flank (~14.5 cm x 2.4 cm, 5 rows, 3.2 mm offset)."""
    old = bpy.data.objects.get("BattleWound")
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)

    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()

    body.data.calc_loop_triangles()
    source = body.data.vertices
    triangles = [tuple(face.vertices) for face in body.data.loop_triangles]
    surface = BVHTree.FromPolygons([v.co.copy() for v in source], triangles, all_triangles=True)
    idx_to_name = {vg.index: vg.name for vg in body.vertex_groups}

    front = Vector((0.0, 1.0, 0.0))
    row_offsets = (-1.0, -0.5, 0.0, 0.5, 1.0)
    n_rows = len(row_offsets)
    segments = 21

    positions: list[Vector] = []
    raw_weights: list[dict[str, float]] = []
    faces: list[tuple[int, int, int, int]] = []

    # Diagonal slash across right-front flank within x in [-0.148, -0.024], z in [0.825, 0.928]
    # Centerline: x from -0.141 to -0.031 (dx=0.110), z from 0.920 to 0.833 (dz=-0.087) -> ~14.5 cm arc
    # Half-width at center = 0.012 m (total width 2.4 cm)
    for i in range(segments):
        t = i / float(segments - 1)
        taper = max(0.06, math.sin(math.pi * t)) ** 0.55
        half_w = 0.0120 * taper * (1.0 + 0.14 * math.sin(i * 2.35))
        cx = -0.141 + 0.110 * t
        cz = 0.920 - 0.087 * t + 0.0045 * math.sin(math.pi * t)

        # Tangent is (+0.110, -0.087), perpendicular in XZ is (+0.620, +0.785)
        for ro in row_offsets:
            sx = max(-0.148, min(-0.024, cx + ro * half_w * 0.620))
            sz = max(0.825, min(0.928, cz + ro * half_w * 0.785))
            sample = Vector((sx, -0.45, sz))
            point, normal, face_idx, _ = surface.ray_cast(sample, front, 1.0)
            if point is None:
                raise RuntimeError(f"BattleWound raycast missed Mahdi flank at x={sx:.4f}, z={sz:.4f}")
            out_normal = -normal if normal.dot(front) > 0.0 else normal
            out_normal.normalize()
            # Slight crown at center row so the wound sits proud (3.2 mm at edges, 3.8 mm at center)
            crown = 0.0032 + 0.0006 * (1.0 - abs(ro))
            positions.append(point + out_normal * crown)
            raw_weights.append(_surface_weights(source, triangles[face_idx], point, idx_to_name))

        if i > 0:
            prev_base = (i - 1) * n_rows
            cur_base = i * n_rows
            for r in range(n_rows - 1):
                faces.append((prev_base + r, cur_base + r, cur_base + r + 1, prev_base + r + 1))

    mesh = bpy.data.meshes.new("BattleWoundMesh")
    mesh.from_pydata(positions, [], faces)
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.update()

    wound = bpy.data.objects.new("BattleWound", mesh)
    bpy.context.collection.objects.link(wound)
    wound.parent = rig
    write_normalized_weights(wound, rig, raw_weights, max_influences=MAX_SKIN_INFLUENCES)
    wound.modifiers.new("Armature", "ARMATURE").object = rig

    mat = bpy.data.materials.new("MahdiBattleWoundMat")
    crimson = (0.42, 0.055, 0.045, 1.0)
    mat.diffuse_color = crimson
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = crimson
        bsdf.inputs["Roughness"].default_value = 0.62
        bsdf.inputs["Metallic"].default_value = 0.0
    mesh.materials.append(mat)

    rig.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    print(
        f"[bake_mahdi] Rebuilt BattleWound ({len(positions)} verts, {len(faces)} quads, 5 rows, 3.2 mm offset)",
        flush=True,
    )
    return wound


def _apply_combat_hands(
    samples: list[PoseSample],
    weapon_fingers: PoseSample,
    relaxed_fingers: PoseSample,
) -> list[PoseSample]:
    """Right hand grips BattleSword; left hand stays naturally relaxed."""
    step1 = apply_finger_grip(samples, weapon_fingers, sides=("Right",))
    return apply_finger_grip(step1, relaxed_fingers, sides=("Left",))


def _create_scimitar_contact_marker(rig: bpy.types.Object, sword: bpy.types.Object) -> bpy.types.Object:
    """Calibrate AttackContact directly on BattleSword's curved cutting belly (-X) at impact."""
    existing = bpy.data.objects.get("AttackContact")
    if existing is not None:
        bpy.data.objects.remove(existing, do_unlink=True)

    zs = [v.co.z for v in sword.data.vertices]
    lo, hi = min(zs), max(zs)
    span = hi - lo
    # Active cutting belly zone (~28% up from tip toward pommel)
    target_z = lo + span * 0.28
    band = [v.co for v in sword.data.vertices if abs(v.co.z - target_z) <= 0.045 * span]
    if not band:
        raise RuntimeError("No vertices found in scimitar cutting belly band")

    # Convex cutting belly is minimum X on the blade surface
    belly_local = min(band, key=lambda p: p.x).copy()
    world_pt = sword.matrix_world @ belly_local
    arm_pt = rig.matrix_world.inverted() @ world_pt

    # Verify distance to prop surface (< 0.012 m) and distance from RightHand (> 0.15 m)
    min_surf_dist = min((sword.matrix_world @ v.co - world_pt).length for v in sword.data.vertices)
    hand_world = rig.matrix_world @ rig.pose.bones[mixamo("RightHand")].head
    hand_dist = (world_pt - hand_world).length
    if min_surf_dist >= 0.012 or hand_dist <= 0.15:
        raise RuntimeError(
            f"AttackContact calibration out of bounds: surf_dist={min_surf_dist:.4f} m, hand_dist={hand_dist:.4f} m"
        )

    marker = bpy.data.objects.new("AttackContact", None)
    bpy.context.collection.objects.link(marker)
    marker.parent = rig
    marker.location = arm_pt
    marker.empty_display_type = "SPHERE"
    marker.empty_display_size = 0.037
    print(
        f"[bake_mahdi] Calibrated AttackContact at {tuple(round(c, 4) for c in arm_pt)} "
        f"(surf_dist={min_surf_dist:.4f} m, hand_dist={hand_dist:.4f} m)",
        flush=True,
    )
    return marker


def _guide_mahdi_scimitar_attack(rig: bpy.types.Object, sword: bpy.types.Object, phase: float) -> None:
    """Keep Mahdi's scimitar slash crisp and forward through the 14/29 impact frame."""
    impact = ATTACK_IMPACT / float(ATTACK_INTERVALS)
    strength = ease((phase - 0.20) / (impact - 0.20)) * ease((0.76 - phase) / (0.76 - impact))
    if strength <= 1e-4:
        return
    arm = rig.pose.bones[mixamo("RightArm")]
    forearm = rig.pose.bones[mixamo("RightForeArm")]
    hand = rig.pose.bones[mixamo("RightHand")]
    wrist = hand.head.lerp(Vector((-0.24, -0.45, 1.00)), 0.52 * strength)
    solve_two_bone_ik(arm, forearm, wrist, forearm.head - arm.head)
    blade_local = sword.rotation_quaternion @ Vector((0.0, 0.0, -1.0))
    orient = hand.matrix.to_quaternion()
    cur = orient @ blade_local
    goal = cur.lerp(Vector((0.36, -0.92, 0.14)).normalized(), 0.72 * strength).normalized()
    set_pose_bone_orientation(hand, cur.rotation_difference(goal) @ orient)


def _rot_xyz(deg_x: float, deg_y: float, deg_z: float) -> Quaternion:
    return (
        Quaternion(Vector((0.0, 0.0, 1.0)), math.radians(deg_z))
        @ Quaternion(Vector((0.0, 1.0, 0.0)), math.radians(deg_y))
        @ Quaternion(Vector((1.0, 0.0, 0.0)), math.radians(deg_x))
    )


def _flank_target_in_armature(rig: bpy.types.Object) -> Vector:
    """Return Mahdi's right-front flank target point in armature space, following Spine."""
    spine = rig.pose.bones[mixamo("Spine")]
    xform = spine.matrix @ spine.bone.matrix_local.inverted()
    return xform @ Vector((-0.148, -0.145, 0.875))


def _place_right_hand_near_flank(
    rig: bpy.types.Object,
    weight: float = 1.0,
    pull_back: Vector | None = None,
) -> None:
    """Guide Mahdi's right hand to clutch his wounded right-front flank (or pull back by offset)."""
    if weight <= 1e-4:
        return
    arm = rig.pose.bones[mixamo("RightArm")]
    forearm = rig.pose.bones[mixamo("RightForeArm")]
    hand = rig.pose.bones[mixamo("RightHand")]
    target = _flank_target_in_armature(rig)
    if pull_back is not None:
        target = target + pull_back
    goal = hand.head.lerp(target, weight)
    hand_rot = hand.matrix.to_quaternion()
    solve_two_bone_ik(arm, forearm, goal, Vector((-0.65, 0.35, -0.35)))
    set_pose_bone_orientation(hand, hand_rot)


def _build_protected_step_back(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    soles: dict[str, tuple[int, ...]],
    idle_pose: PoseSample,
    guard_pose: PoseSample,
) -> list[PoseSample]:
    """Mahdi steps back protectively while Cassim steps forward to cover him."""
    intervals = 24
    out: list[PoseSample] = []
    for i in range(intervals + 1):
        p = i / float(intervals)
        w = ease(p / 0.65)
        pose = idle_pose.blend(guard_pose, 0.85 * w)
        # Compact defensive weight shift backward (+Y) and slight crouch
        pose.travel = Vector((
            pose.travel.x - 0.04 * w,
            pose.travel.y + 0.16 * w,
            pose.travel.z - 0.035 * math.sin(math.pi * min(1.0, p / 0.70)),
        ))
        apply_pose(rig, pose)
        # Keep left hand slightly raised in defensive awareness
        l_arm = rig.pose.bones[mixamo("LeftArm")]
        l_fa = rig.pose.bones[mixamo("LeftForeArm")]
        l_hand = rig.pose.bones[mixamo("LeftHand")]
        hips = rig.pose.bones[HIPS]
        l_goal = l_hand.head.lerp(hips.head + Vector((0.26, -0.26, 0.24)), 0.55 * w)
        solve_two_bone_ik(l_arm, l_fa, l_goal, Vector((0.65, 0.35, -0.35)))
        out.append(capture_current_pose(rig))
    return stabilize_pelvis_and_feet(rig, body, out, soles, cyclic=False, sigma=1.4)


def _build_kneeling_wound_pose(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    base_pose: PoseSample,
) -> PoseSample:
    """Construct Mahdi's controlled right-knee kneel clutching his flank with multi-spine curve & readable head."""
    rest = rest_rotations(rig)
    hips_h = rig.data.bones[HIPS].head_local.z

    rots = {k: v.copy() for k, v in base_pose.rotations.items()}
    # Distributed multi-spine curve (14 + 12 + 10 = 36 deg total, no single-bone fold)
    # Head counter-tilts slightly up (-10 deg) so Mahdi's face & glasses stay clearly readable!
    overrides = {
        HIPS: _rot_xyz(5.0, -4.0, 5.0),
        mixamo("Spine"): _rot_xyz(14.0, -5.0, 4.0),
        mixamo("Spine1"): _rot_xyz(12.0, -3.0, 3.0),
        mixamo("Spine2"): _rot_xyz(10.0, -2.0, 3.0),
        mixamo("Neck"): _rot_xyz(-4.0, 2.0, -3.0),
        mixamo("Head"): _rot_xyz(-6.0, 3.0, -5.0),
        mixamo("LeftUpLeg"): _rot_xyz(-80.0, -6.0, 4.0),
        mixamo("LeftLeg"): _rot_xyz(86.0, 0.0, 0.0),
        mixamo("LeftFoot"): _rot_xyz(-6.0, 0.0, 0.0),
        mixamo("RightUpLeg"): _rot_xyz(16.0, 4.0, -3.0),
        mixamo("RightLeg"): _rot_xyz(96.0, 0.0, 0.0),
        mixamo("RightFoot"): _rot_xyz(36.0, 0.0, 0.0),
        mixamo("LeftArm"): _rot_xyz(-28.0, 14.0, -10.0),
        mixamo("LeftForeArm"): _rot_xyz(-42.0, 6.0, -4.0),
    }
    for bname, dq in overrides.items():
        if bname in rest:
            rots[bname] = dq @ rest[bname]

    pose = PoseSample(rots, Vector((0.0, 0.03, -hips_h * 0.40)))
    apply_pose(rig, pose)

    # Calibrate drop so right knee sits cleanly at z ~ 0.080 m
    rknee_z = rig.pose.bones[mixamo("RightLeg")].head.z
    pose.travel.z += (0.080 - rknee_z)
    apply_pose(rig, pose)

    # Plant left boot forward on the ground
    l_thigh = rig.pose.bones[mixamo("LeftUpLeg")]
    l_shin = rig.pose.bones[mixamo("LeftLeg")]
    l_foot = rig.pose.bones[mixamo("LeftFoot")]
    rknee_pos = rig.pose.bones[mixamo("RightLeg")].head.copy()
    l_ankle = Vector((
        l_foot.bone.head_local.x + 0.035,
        rknee_pos.y - 0.33,
        l_foot.bone.head_local.z + 0.005,
    ))
    solve_two_bone_ik(l_thigh, l_shin, l_ankle, Vector((0.12, -1.0, 0.0)))
    set_pose_bone_orientation(l_foot, rest[mixamo("LeftFoot")])

    # Clutch right-front flank with right hand
    _place_right_hand_near_flank(rig, weight=1.0)

    # Ensure lowest body vertex stays cleanly above floor (>= 0.003 m)
    all_verts = tuple(range(len(body.data.vertices)))
    floor = measure_sole_floor(body, all_verts)
    if floor < 0.002:
        hips_pb = rig.pose.bones[HIPS]
        hips_pb.location += hips_pb.bone.matrix_local.to_quaternion().inverted() @ Vector((0.0, 0.0, 0.004 - floor))
        bpy.context.view_layer.update()

    return capture_current_pose(rig)


def _build_wound_sequence(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    soles: dict[str, tuple[int, ...]],
    idle_pose: PoseSample,
    stomach_raw: list[PoseSample],
) -> tuple[list[PoseSample], list[PoseSample], list[PoseSample], list[PoseSample]]:
    """Build WoundStumbleKneel, WoundRevealFlank, WoundArmGiveOut, and Poisoned."""
    kneel_clutch = _build_kneeling_wound_pose(rig, body, idle_pose)

    # 1. WoundStumbleKneel (42 int): Rokoko StomacheIssue stagger -> controlled right-knee drop clutching flank
    stumble_intervals = 42
    stumble: list[PoseSample] = []
    all_verts = tuple(range(len(body.data.vertices)))
    for i in range(stumble_intervals + 1):
        p = i / float(stumble_intervals)
        mocap = sample_sequence(stomach_raw, p)
        mocap_w = ease(p / 0.16) * (1.0 - ease((p - 0.36) / 0.48))
        kneel_w = ease((p - 0.34) / 0.58)
        pose = idle_pose.blend(mocap, 0.85 * mocap_w).blend(kneel_clutch, kneel_w)
        apply_pose(rig, pose)
        # Right hand progressively clutches right-front flank
        _place_right_hand_near_flank(rig, weight=ease((p - 0.14) / 0.30))
        floor = measure_sole_floor(body, (*soles["Left"], *soles["Right"]))
        if floor < 0.001:
            hips_pb = rig.pose.bones[HIPS]
            hips_pb.location += hips_pb.bone.matrix_local.to_quaternion().inverted() @ Vector((0.0, 0.0, 0.002 - floor))
            bpy.context.view_layer.update()
        stumble.append(capture_current_pose(rig))
    stumble[-1] = kneel_clutch.copy()

    # 2. WoundRevealFlank (30 int): from kneel_clutch, right hand pulls back ~14 cm to expose BattleWound
    reveal_intervals = 30
    reveal: list[PoseSample] = []
    for i in range(reveal_intervals + 1):
        p = i / float(reveal_intervals)
        pull = ease(p / 0.55)
        pose = kneel_clutch.copy()
        # Slight torso open toward camera so the wound on the right-front flank is unmistakably readable
        for bname, deg_z in ((mixamo("Spine1"), -4.0 * pull), (mixamo("Spine2"), -5.0 * pull), (mixamo("Head"), 5.0 * pull)):
            if bname in pose.rotations:
                pose.rotations[bname] = Quaternion(Vector((0.0, 0.0, 1.0)), math.radians(deg_z)) @ pose.rotations[bname]
        apply_pose(rig, pose)
        # Pull right hand ~14.5 cm laterally (-X) and slightly forward/down to uncover BattleWound
        offset = Vector((-0.135, -0.055, -0.025)) * pull
        _place_right_hand_near_flank(rig, weight=1.0, pull_back=offset)
        reveal.append(capture_current_pose(rig))

    # 3. WoundArmGiveOut (32 int): strength falters; left palm plants cleanly on ground with smooth multi-spine curve
    giveout_intervals = 32
    giveout: list[PoseSample] = []
    for i in range(giveout_intervals + 1):
        p = i / float(giveout_intervals)
        fall = ease(p / 0.65)
        rebound = 0.015 * math.sin(math.pi * max(0.0, min(1.0, (p - 0.65) / 0.35)))
        pose = kneel_clutch.copy()
        # Smooth multi-spine curve (distributed: +8 / +8 / +7 deg = +23 deg additional; no 90 deg single-bone fold!)
        # Head lifts slightly (-8 deg) to stay readable while catching himself
        spine_adds = (
            (mixamo("Spine"), _rot_xyz(8.0 * fall, 3.0 * fall, 2.0 * fall)),
            (mixamo("Spine1"), _rot_xyz(8.0 * fall, 3.0 * fall, 2.0 * fall)),
            (mixamo("Spine2"), _rot_xyz(7.0 * fall, 2.0 * fall, 1.0 * fall)),
            (mixamo("Neck"), _rot_xyz(-3.0 * fall, 0.0, 0.0)),
            (mixamo("Head"), _rot_xyz(-5.0 * fall, -2.0 * fall, -3.0 * fall)),
        )
        for bname, dq in spine_adds:
            if bname in pose.rotations:
                pose.rotations[bname] = dq @ pose.rotations[bname]
        pose.travel.z -= 0.045 * fall - rebound
        pose.travel.y -= 0.045 * fall
        pose.travel.x += 0.030 * fall
        apply_pose(rig, pose)

        # Plant left palm cleanly onto the ground (z ~ 0.028 m) to brace weight
        l_arm = rig.pose.bones[mixamo("LeftArm")]
        l_fa = rig.pose.bones[mixamo("LeftForeArm")]
        l_hand = rig.pose.bones[mixamo("LeftHand")]
        l_shoulder = l_arm.head.copy()
        palm_ground = Vector((l_shoulder.x + 0.14, l_shoulder.y - 0.18, 0.032))
        l_goal = l_hand.head.lerp(palm_ground, fall)
        solve_two_bone_ik(l_arm, l_fa, l_goal, Vector((0.35, 0.85, 0.25)))
        # Orient left palm flat toward ground (-Z)
        if fall > 0.1:
            rest_lhand = rest_rotations(rig)[mixamo("LeftHand")]
            flat_q = _rot_xyz(-12.0 * fall, 10.0 * fall, -15.0 * fall) @ rest_lhand
            set_pose_bone_orientation(l_hand, l_hand.matrix.to_quaternion().slerp(flat_q, 0.65 * fall))

        # Keep right hand guarding the wounded flank
        _place_right_hand_near_flank(rig, weight=1.0)

        floor = measure_sole_floor(body, all_verts)
        if floor < 0.001:
            hips_pb = rig.pose.bones[HIPS]
            hips_pb.location += hips_pb.bone.matrix_local.to_quaternion().inverted() @ Vector((0.0, 0.0, 0.003 - floor))
            bpy.context.view_layer.update()
        giveout.append(capture_current_pose(rig))

    # 4. Poisoned (56 int): kneeling weakened breathing loop matching kneel_clutch seamlessly
    poison_intervals = 56
    poisoned: list[PoseSample] = []
    for i in range(poison_intervals + 1):
        cyc = (i % poison_intervals) / float(poison_intervals) * math.tau
        breath = math.sin(cyc)
        pose = kneel_clutch.copy()
        for bname, deg in (
            (mixamo("Spine1"), 1.8 * breath),
            (mixamo("Spine2"), 2.8 * breath),
            (mixamo("Head"), -2.2 * breath),
        ):
            if bname in pose.rotations:
                pose.rotations[bname] = Quaternion(Vector((1.0, 0.0, 0.0)), math.radians(deg)) @ pose.rotations[bname]
        pose.travel.z += 0.006 * breath
        apply_pose(rig, pose)
        _place_right_hand_near_flank(rig, weight=1.0)
        poisoned.append(capture_current_pose(rig))
    poisoned[-1] = poisoned[0].copy()

    return stumble, reveal, giveout, poisoned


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


def _build_supported_walk(
    rig: bpy.types.Object,
    walk_cycle: list[PoseSample],
) -> list[PoseSample]:
    """Slow wounded walk cycle: Mahdi's left arm draped over Cassim's shoulder, right hand on flank."""
    intervals = 34
    out: list[PoseSample] = []
    for i in range(intervals + 1):
        p = (i % intervals) / float(intervals)
        pose = sample_sequence(walk_cycle, p)
        # Slight wounded lean toward supporting partner on Mahdi's left (+X)
        for bname, dq in (
            (mixamo("Spine"), _rot_xyz(8.0, 4.0, 2.0)),
            (mixamo("Spine1"), _rot_xyz(6.0, 3.0, 1.0)),
            (mixamo("Head"), _rot_xyz(-4.0, -3.0, -3.0)),
        ):
            if bname in pose.rotations:
                pose.rotations[bname] = dq @ pose.rotations[bname]
        apply_pose(rig, pose)
        hips = rig.pose.bones[HIPS]
        l_arm = rig.pose.bones[mixamo("LeftArm")]
        l_fa = rig.pose.bones[mixamo("LeftForeArm")]
        solve_two_bone_ik(l_arm, l_fa, hips.head + Vector((0.36, -0.18, 0.42)), Vector((0.65, 0.30, -0.25)))
        _place_right_hand_near_flank(rig, weight=0.95)
        out.append(capture_current_pose(rig))
    out[-1] = out[0].copy()
    return out


def _build_ride_wounded(
    rig: bpy.types.Object,
    idle_pose: PoseSample,
) -> list[PoseSample]:
    """Seated wounded dromedary riding loop with right hand cradling BattleWound."""
    raw = build_seated_ride(rig, idle_pose, mode="wounded", intervals=44)
    out: list[PoseSample] = []
    for sample in raw:
        apply_pose(rig, sample)
        _place_right_hand_near_flank(rig, weight=0.92)
        out.append(capture_current_pose(rig))
    out[-1] = out[0].copy()
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCES_3D / "mahdi-mixamo.blend")
    parser.add_argument("--blend", type=Path, default=SOURCES_3D / "mahdi-mixamo.blend")
    parser.add_argument("--glb", type=Path, default=ROOT / "public/models/mahdi-mixamo.glb")
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)

    bpy.ops.wm.open_mainfile(filepath=str(args.source.resolve()), use_scripts=False, load_ui=False)
    body = bpy.data.objects["Mahdi Mixamo"]
    rig = bpy.data.objects["Mahdi Mixamo Rig"]
    rig.data.pose_position = "POSE"
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1

    # Clear old actions & contact markers
    clear_all_nla_and_actions(rig)
    for cname in ("AttackContact",):
        old_m = bpy.data.objects.get(cname)
        if old_m is not None:
            bpy.data.objects.remove(old_m, do_unlink=True)

    # 1. Verify MahdiEyes & MahdiGlassRims stay skinned to mixamorig:Head with > 3 mm clearance
    rims, eyes = _verify_eyes_and_glasses(rig)

    # 2. Restore 1024px PBR textures on Mahdi from meshy-originals/mahdi.glb
    restore_meshy_pbr_material(body, MESHY_DIR / "mahdi.glb", max_size=1024, material_name="Mahdi_CelPBR")

    # 3. Add ForeArmTwist.L/R (67 deform bones total) + 5 facial shape keys
    add_forearm_twist_bones(rig, body)
    add_facial_shape_keys(body, "mahdi")

    # 4. Mount 0.42 m curved Arabian scimitar as BattleSword in mixamorig:RightHand
    sword = _mount_mahdi_scimitar(rig, SOURCES_3D / "mahdi-scimitar.glb")

    # 5. Rebuild BattleWound on Mahdi's right-front flank (5 rows, 3.2 mm offset, 4-influence skin)
    wound = _rebuild_battle_wound(rig, body)

    soles = find_sole_vertices(body, rig)
    rest_pose = PoseSample(rest_rotations(rig), Vector())
    seat_handle(rig, sword, "Right", 0.031, 0.018)
    relaxed_fingers = make_relaxed_hand_pose(rig, rest_pose, curl_rad=0.22)
    weapon_fingers = make_weapon_grip_pose(rig, rest_pose, sides=("Right",))
    thumbs_up_fingers = make_thumbs_up_hand_pose(rig, rest_pose, sides=("Right",))

    # 6. Locomotion mocap (100% dynamic Mixamo)
    idle_raw = load_mocap_take(
        (ACTION_ADV, "idle.fbx"), rig, fps=FPS, intervals=90, unyaw=True, close_seam=True, seam_blend_frames=8,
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
    run_frames = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(run_raw, relaxed_fingers), soles, cyclic=True, sigma=1.5,
    )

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

    # 7. Dialogues (Rokoko standing, is_rokoko=True, unyaw=True, foot-locked)
    talk_calm_raw = load_mocap_take(
        ROKOKO_GOODCOP, rig, fps=FPS, subwindow=(96, 168), intervals=90, is_rokoko=True, unyaw=True, close_seam=True,
    )
    talk_calm = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_calm_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    talk_upbeat_raw = load_mocap_take(
        ROKOKO_SHRUGGING, rig, fps=FPS, subwindow=(412, 476), intervals=80, is_rokoko=True, unyaw=True, close_seam=True,
    )
    talk_upbeat = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_upbeat_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    talk_shrug_raw = load_mocap_take(
        ROKOKO_SHRUGGING, rig, fps=FPS, subwindow=(304, 376), intervals=90, is_rokoko=True, unyaw=True, close_seam=True,
    )
    talk_shrug = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_shrug_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    talk_emph_raw = load_mocap_take(
        ROKOKO_LAWYER, rig, fps=FPS, subwindow=(36, 108), intervals=90, is_rokoko=True, unyaw=True, close_seam=True,
    )
    talk_emph = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(talk_emph_raw, relaxed_fingers), soles, cyclic=True, lock_stationary_feet=True,
    )

    # Relief thumbs-up from Rokoko SitcomIntroShots (frames 1192..1254: casual raised right-hand approval)
    thumbs_raw = load_mocap_take(
        ROKOKO_SITCOM, rig, fps=FPS, subwindow=(1192, 1254), intervals=66, is_rokoko=True, unyaw=True,
    )
    thumbs_left_rel = apply_finger_grip(thumbs_raw, relaxed_fingers, sides=("Left",))
    thumbs_right_up = apply_finger_grip(thumbs_left_rel, thumbs_up_fingers, sides=("Right",))
    thumbs_right_rel = apply_finger_grip(thumbs_left_rel, relaxed_fingers, sides=("Right",))
    thumbs_blended = [
        thumbs_right_rel[i].blend(
            thumbs_right_up[i],
            ease((i / 66.0) / 0.22) * (1.0 - ease(((i / 66.0) - 0.72) / 0.20)),
        )
        for i in range(len(thumbs_raw))
    ]
    talk_thumbs_up = stabilize_pelvis_and_feet(
        rig, body, thumbs_blended, soles, cyclic=False, lock_stationary_feet=True,
    )

    # 8. Combat mocap (100% dynamic Mixamo, zero 40%/60% statue dilution)
    draw_raw = load_mocap_take(MAHDI_DRAW_FBX, rig, fps=FPS, intervals=30)
    draw_weapon = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(draw_raw, weapon_fingers, relaxed_fingers), soles,
    )

    battle_idle_raw = load_mocap_take(
        (LITE_SWORD, "sword and shield idle.fbx"), rig, fps=FPS, intervals=76, close_seam=True, seam_blend_frames=6,
    )
    battle_idle = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(battle_idle_raw, weapon_fingers, relaxed_fingers),
        soles, cyclic=True, lock_stationary_feet=True,
    )
    guard_pose = battle_idle[0]

    focus_raw = load_mocap_take((MAGIC_SPELL, "standing idle.fbx"), rig, fps=FPS, intervals=56, close_seam=True)
    focus_loop = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(focus_raw, weapon_fingers, relaxed_fingers),
        soles, cyclic=True, lock_stationary_feet=True,
    )

    dash_raw = load_mocap_take((LITE_SWORD, "sword and shield run.fbx"), rig, fps=FPS, intervals=21, in_place=True)
    dash_in = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(dash_raw, weapon_fingers, relaxed_fingers), soles, cyclic=True, sigma=1.4,
    )

    jump_raw = load_mocap_take((BASIC_LOCO, "jump.fbx"), rig, fps=FPS, intervals=32, in_place=True)
    leap_back = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(build_leap_back(guard_pose, jump_raw, 24), weapon_fingers, relaxed_fingers),
        soles, allow_airborne=True, sigma=1.2,
    )

    # Scimitar Attack (29 int, impact warped to 14/29)
    attack_raw = load_mocap_take((LITE_SWORD, "sword and shield attack (4).fbx"), rig, fps=FPS, intervals=ATTACK_INTERVALS)
    attack_frames: list[PoseSample] = []
    impact_phase = ATTACK_IMPACT / float(ATTACK_INTERVALS)
    for idx in range(ATTACK_INTERVALS + 1):
        p = idx / float(ATTACK_INTERVALS)
        # Warp source peak (~0.45) to exact 14/29 engine impact timing
        src_p = (0.45 * p / impact_phase) if p <= impact_phase else (0.45 + 0.55 * (p - impact_phase) / (1.0 - impact_phase))
        src_pose = sample_sequence(attack_raw, src_p)
        w = ease(p / 0.16) * ease((1.0 - p) / 0.24)
        pose = guard_pose.blend(src_pose, w)
        apply_pose(rig, pose)
        _guide_mahdi_scimitar_attack(rig, sword, p)
        attack_frames.append(capture_current_pose(rig))
    attack_frames[0] = guard_pose.copy()
    attack_frames[-1] = guard_pose.copy()
    attack_frames = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(attack_frames, weapon_fingers, relaxed_fingers), soles, sigma=1.3,
    )

    guard_raw = load_mocap_take((LITE_SWORD, "sword and shield block idle.fbx"), rig, fps=FPS, intervals=42, close_seam=True)
    guard_clip = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(guard_raw, weapon_fingers, relaxed_fingers),
        soles, cyclic=True, lock_stationary_feet=True,
    )

    brace_clip: list[PoseSample] = []
    for i in range(29):
        p = i / 28.0
        s = sample_sequence(guard_clip, p).copy()
        s.travel.z -= 0.042 * ease(min(1.0, p / 0.30))
        brace_clip.append(s)
    brace_clip = stabilize_pelvis_and_feet(rig, body, brace_clip, soles, cyclic=True, lock_stationary_feet=True)

    block_raw = load_mocap_take((LITE_SWORD, "sword and shield block.fbx"), rig, fps=FPS, intervals=19)
    block_clip = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(
            [guard_clip[0].blend(block_raw[i], ease(i / 4.0) * ease((19 - i) / 5.0)) for i in range(20)],
            weapon_fingers, relaxed_fingers,
        ),
        soles,
    )

    strafe_raw = load_mocap_take((LITE_SWORD, "sword and shield strafe (2).fbx"), rig, fps=FPS, intervals=21, in_place=True)
    dodge_clip = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(
            build_lateral_dodge(guard_pose, strafe_raw, 20, lateral_distance=0.28),
            weapon_fingers, relaxed_fingers,
        ),
        soles,
    )

    hit_raw = load_mocap_take((AXE_PACK, "standing react large gut.fbx"), rig, fps=FPS, intervals=22)
    hit_clip = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(
            [guard_pose.blend(hit_raw[i], ease(i / 3.0) * ease((22 - i) / 6.0)) for i in range(23)],
            weapon_fingers, relaxed_fingers,
        ),
        soles,
    )

    death_raw = load_mocap_take((LITE_SWORD, "sword and shield death.fbx"), rig, fps=FPS, intervals=42)
    defeat_clip, defeat_loop = build_kneel_defeat(rig, body, soles, guard_pose, death_raw, intervals=36)
    defeat_clip = _apply_combat_hands(defeat_clip, weapon_fingers, relaxed_fingers)
    defeat_loop = _apply_combat_hands(defeat_loop, weapon_fingers, relaxed_fingers)

    item_raw = load_mocap_take((MAGIC_SPELL, "standing 1H cast spell 01.fbx"), rig, fps=FPS, subwindow=(1, 40), intervals=28)
    item_clip = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(
            [guard_pose.blend(item_raw[i], ease(i / 5.0) * ease((28 - i) / 6.0) * 0.78) for i in range(29)],
            weapon_fingers, relaxed_fingers,
        ),
        soles, lock_stationary_feet=True,
    )

    victory_raw = load_mocap_take((LITE_SWORD, "sheath sword 1.fbx"), rig, fps=FPS, intervals=38)
    victory_clip = stabilize_pelvis_and_feet(
        rig, body, _apply_combat_hands(victory_raw, weapon_fingers, relaxed_fingers), soles, lock_stationary_feet=True,
    )

    # 9. Cinematics, Wound & Mounts
    protected_step_back = _apply_combat_hands(
        _build_protected_step_back(rig, body, soles, idle_pose, guard_pose),
        weapon_fingers, relaxed_fingers,
    )

    stomach_raw = load_mocap_take(
        ROKOKO_STOMACH, rig, fps=FPS, subwindow=(248, 312), intervals=42, is_rokoko=True, unyaw=True,
    )
    wound_stumble, wound_reveal, wound_giveout, poisoned = _build_wound_sequence(
        rig, body, soles, idle_pose, stomach_raw,
    )
    wound_stumble = apply_finger_grip(wound_stumble, relaxed_fingers)
    wound_reveal = apply_finger_grip(wound_reveal, relaxed_fingers)
    wound_giveout = apply_finger_grip(wound_giveout, relaxed_fingers)
    poisoned = apply_finger_grip(poisoned, relaxed_fingers)

    supported_walk = stabilize_pelvis_and_feet(
        rig, body, apply_finger_grip(_build_supported_walk(rig, walk_frames), relaxed_fingers), soles, cyclic=True,
    )

    ride_idle = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="idle", intervals=40), relaxed_fingers)
    ride_trot = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="trot", intervals=32), relaxed_fingers)
    ride_gallop = apply_finger_grip(build_seated_ride(rig, idle_pose, mode="gallop", intervals=18), relaxed_fingers)
    ride_wounded = apply_finger_grip(_build_ride_wounded(rig, idle_pose), relaxed_fingers)
    mount_front = apply_finger_grip(build_mount_camel(rig, idle_pose, ride_idle[0], intervals=42, dismount=False), relaxed_fingers)
    dismount = apply_finger_grip(build_mount_camel(rig, idle_pose, ride_idle[0], intervals=34, dismount=True), relaxed_fingers)

    # 10. Bake all primary clips to Blender 5.3 NLA tracks (with ForeArmTwist.L/R)
    def _attack_contact_cb(idx: int, _total: int) -> None:
        if idx == ATTACK_IMPACT:
            _create_scimitar_contact_marker(rig, sword)

    clip_plan = [
        ("Idle", idle_frames, True, None),
        ("IdleVariant", idle_var_frames, True, None),
        ("Walk", walk_frames, True, None),
        ("WalkStart", walk_start, False, None),
        ("WalkStop", walk_stop, False, None),
        ("Run", run_frames, True, None),
        ("RunStart", run_start, False, None),
        ("RunStop", run_stop, False, None),
        ("TurnLeft90", turn_l, False, None),
        ("TurnRight90", turn_r, False, None),
        ("TalkCalm", talk_calm, True, None),
        ("TalkUpbeat", talk_upbeat, True, None),
        ("TalkShrug", talk_shrug, True, None),
        ("TalkEmphatic", talk_emph, True, None),
        ("TalkThumbsUp", talk_thumbs_up, False, None),
        ("DrawWeapon", draw_weapon, False, None),
        ("BattleIdle", battle_idle, True, None),
        ("FocusLoop", focus_loop, True, None),
        ("DashIn", dash_in, True, None),
        ("LeapBack", leap_back, False, None),
        ("Attack", attack_frames, False, _attack_contact_cb),
        ("Guard", guard_clip, True, None),
        ("Brace", brace_clip, True, None),
        ("Block", block_clip, False, None),
        ("Dodge", dodge_clip, False, None),
        ("Hit", hit_clip, False, None),
        ("Defeat", defeat_clip, False, None),
        ("DefeatLoop", defeat_loop, True, None),
        ("Item", item_clip, False, None),
        ("Victory", victory_clip, False, None),
        ("ProtectedStepBack", protected_step_back, False, None),
        ("WoundStumbleKneel", wound_stumble, False, None),
        ("WoundRevealFlank", wound_reveal, False, None),
        ("WoundArmGiveOut", wound_giveout, False, None),
        ("Poisoned", poisoned, True, None),
        ("SupportedWalkLoop", supported_walk, True, None),
        ("MountCamelFront", mount_front, False, None),
        ("DismountCamel", dismount, False, None),
        ("RideIdle", ride_idle, True, None),
        ("RideTrot", ride_trot, True, None),
        ("RideGallop", ride_gallop, True, None),
        ("RideWoundedLoop", ride_wounded, True, None),
    ]

    for cname, frames, cyclic, cb in clip_plan:
        bake_poses_to_nla(
            rig, cname, frames,
            is_cassim=False, is_riding=False, cyclic=cyclic, post_pose_callback=cb,
        )
        print(f"[bake_mahdi] Baked {cname} ({len(frames) - 1} int)", flush=True)

    # Required aliases
    aliases = (
        ("TalkCalm", "Talk"),
        ("DashIn", "BattleAdvance"),
        ("LeapBack", "BattleRetreat"),
        ("ProtectedStepBack", "Cover"),
        ("WoundStumbleKneel", "Wound"),
        ("RideIdle", "Ride"),
    )
    for src, alias in aliases:
        clone_nla_alias(rig, src, alias)

    export_character_rig_and_blend(
        rig,
        body,
        (sword, wound, rims, eyes),
        blend_path=args.blend,
        glb_path=args.glb,
        default_track="Idle",
        hide_props_in_blend=(sword, wound),
    )

    verify_reimported_glb(
        args.glb,
        expected_bones=67,
        required_clips=(
            "Idle", "IdleVariant", "Walk", "WalkStart", "WalkStop",
            "Run", "RunStart", "RunStop", "TurnLeft90", "TurnRight90",
            "TalkCalm", "Talk", "TalkUpbeat", "TalkShrug", "TalkEmphatic", "TalkThumbsUp",
            "DrawWeapon", "BattleIdle", "FocusLoop",
            "DashIn", "BattleAdvance", "LeapBack", "BattleRetreat",
            "Attack", "Guard", "Brace", "Block", "Dodge", "Hit",
            "Defeat", "DefeatLoop", "Item", "Victory",
            "ProtectedStepBack", "Cover",
            "WoundStumbleKneel", "Wound", "WoundRevealFlank", "WoundArmGiveOut",
            "Poisoned", "SupportedWalkLoop",
            "MountCamelFront", "DismountCamel",
            "RideIdle", "Ride", "RideTrot", "RideGallop", "RideWoundedLoop",
        ),
        required_objects=(
            "BattleSword", "BattleWound", "AttackContact", "MahdiEyes", "MahdiGlassRims",
        ),
        max_size_mb=14.0,
    )


if __name__ == "__main__":
    main()
