"""Shared Blender 5.3 rigging, PBR texture restoration, facial morphs, 3-axis retargeting,
4-bone coat solver, forearm twist, and temporal pelvis/foot-lock IK pipeline for Djinns."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import math
import os
from pathlib import Path
import tempfile
from zipfile import ZipFile

import bpy
from mathutils import Matrix, Quaternion, Vector

from opening_export import export_cel_gltf, prepare_pbr_materials_1024


ROOT = Path(__file__).resolve().parents[2]
SOURCES_3D = ROOT / "sources" / "3d"
MESHY_DIR = SOURCES_3D / "meshy-originals"
MIXAMO_DIR = SOURCES_3D / "mixamo"
AJIAN_DIR = SOURCES_3D / "ajian-motion"
ROKOKO_ROOT = Path(r"C:\Users\hichem.hocine\Downloads\Rokoko_Free_Mocap_FBX_263\Rokoko Studio (Mocap)")
AJIAN_MOTION_ROOT = Path(
    os.environ.get("AJIAN_MOTION_ROOT")
    or str(Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "Djinns" / "AjianMotion")
)

HIPS = "mixamorig:Hips"
SIDES = (("L", "Left", 1.0), ("R", "Right", -1.0))
COAT_4_BONES = ("CoatFront.L", "CoatFront.R", "CoatBack.L", "CoatBack.R")
LEGACY_COAT_BONES = ("Coat.L", "Coat.R")
TWIST_BONES = ("ForeArmTwist.L", "ForeArmTwist.R")
SHAPE_KEY_NAMES = ("blink", "mouth_talk", "expr_serious", "expr_pain", "expr_smile")
MAX_SKIN_INFLUENCES = 4


def mixamo(name: str) -> str:
    return name if name.startswith("mixamorig:") else f"mixamorig:{name}"


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if abs(edge1 - edge0) < 1e-9:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def ease(value: float) -> float:
    value = max(0.0, min(1.0, value))
    return value * value * (3.0 - 2.0 * value)


@dataclass
class PoseSample:
    """Armature-space bone quaternions and Hips world/armature translation delta."""
    rotations: dict[str, Quaternion]
    travel: Vector

    def copy(self) -> "PoseSample":
        return PoseSample(
            {k: v.copy() for k, v in self.rotations.items()},
            self.travel.copy(),
        )

    def blend(self, other: "PoseSample", weight: float) -> "PoseSample":
        w = max(0.0, min(1.0, weight))
        keys = self.rotations.keys() | other.rotations.keys()
        merged: dict[str, Quaternion] = {}
        for k in keys:
            a = self.rotations.get(k)
            b = other.rotations.get(k)
            if a is not None and b is not None:
                merged[k] = a.slerp(b, w)
            elif a is not None:
                merged[k] = a.copy()
            elif b is not None:
                merged[k] = b.copy()
        return PoseSample(merged, self.travel.lerp(other.travel, w))


# ---------------------------------------------------------------------------
# 1. PBR Material Restoration & Prepared Prop Import
# ---------------------------------------------------------------------------

def restore_meshy_pbr_material(
    target_obj: bpy.types.Object,
    meshy_glb_path: Path,
    *,
    max_size: int = 1024,
    material_name: str | None = None,
) -> bpy.types.Material:
    """Re-link 1:1 UV BaseColor + ORM + Normal maps from sources/3d/meshy-originals/*.glb."""
    meshy_glb_path = Path(meshy_glb_path).resolve()
    if not meshy_glb_path.is_file():
        raise FileNotFoundError(f"Missing Meshy original GLB: {meshy_glb_path}")

    before_objs = set(bpy.data.objects)
    before_meshes = set(bpy.data.meshes)
    bpy.ops.import_scene.gltf(filepath=str(meshy_glb_path))
    imported_objs = set(bpy.data.objects) - before_objs

    donor_meshes = [o for o in imported_objs if o.type == "MESH" and o.data.materials]
    if not donor_meshes:
        for o in imported_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        raise RuntimeError(f"No textured mesh found in {meshy_glb_path}")

    donor_mat = donor_meshes[0].data.materials[0]
    if donor_mat is None:
        raise RuntimeError(f"Null material slot on {meshy_glb_path}")

    donor_mat.name = material_name or f"{target_obj.name}_CelPBR"
    prepare_pbr_materials_1024([donor_meshes[0]], max_size=max_size)

    if donor_mat.use_nodes and donor_mat.node_tree is not None:
        for node in donor_mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image is not None and node.image.packed_file is None:
                try:
                    node.image.pack()
                except RuntimeError:
                    pass

    target_obj.data.materials.clear()
    target_obj.data.materials.append(donor_mat)

    for o in imported_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    for m in set(bpy.data.meshes) - before_meshes:
        if m.users == 0:
            bpy.data.meshes.remove(m)

    return donor_mat


def import_prepared_prop(glb_path: Path, name: str, *, max_size: int = 1024) -> bpy.types.Object:
    """Import a prepared GLB prop from sources/3d/ with its 1024px PBR maps baked in."""
    glb_path = Path(glb_path).resolve()
    if not glb_path.is_file():
        raise FileNotFoundError(f"Missing prepared prop GLB: {glb_path}")

    before_objs = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    imported = set(bpy.data.objects) - before_objs
    meshes = [o for o in imported if o.type == "MESH"]
    if len(meshes) != 1:
        for o in imported:
            bpy.data.objects.remove(o, do_unlink=True)
        raise RuntimeError(f"Expected 1 mesh in {glb_path}, found {len(meshes)}")

    prop = meshes[0]
    world = prop.matrix_world.copy()
    prop.parent = None
    prop.data.transform(world)
    prop.matrix_world = Matrix.Identity(4)
    prop.name = name
    prepare_pbr_materials_1024([prop], max_size=max_size)

    for o in imported - {prop}:
        bpy.data.objects.remove(o, do_unlink=True)
    return prop


# ---------------------------------------------------------------------------
# 2. Skin Weight Normalization, ForeArmTwist.L/R & Cassim 4-Bone Tunic
# ---------------------------------------------------------------------------

def write_normalized_weights(
    body: bpy.types.Object,
    rig: bpy.types.Object,
    vertex_weights: list[dict[str, float]],
    *,
    max_influences: int = MAX_SKIN_INFLUENCES,
) -> None:
    """Write normalized <=4 influence deform weights back to body.vertex_groups."""
    deform_bones = [b.name for b in rig.data.bones if b.use_deform]
    body.vertex_groups.clear()
    groups = {name: body.vertex_groups.new(name=name) for name in deform_bones}
    all_indices = list(range(len(body.data.vertices)))
    for vg in groups.values():
        vg.remove(all_indices)

    for idx, w_map in enumerate(vertex_weights):
        items = [(k, v) for k, v in w_map.items() if k in groups and v > 1e-6]
        items.sort(key=lambda kv: kv[1], reverse=True)
        top = items[:max_influences]
        total = sum(v for _, v in top)
        if total <= 1e-8:
            groups[HIPS].add([idx], 1.0, "REPLACE")
            continue
        for bname, val in top:
            groups[bname].add([idx], val / total, "REPLACE")

    body.data.update()


def _enter_edit_armature(rig: bpy.types.Object) -> None:
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    rig.hide_set(False)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")


def add_forearm_twist_bones(rig: bpy.types.Object, body: bpy.types.Object) -> None:
    """Idempotently add ForeArmTwist.L/R sibling deform bones and split forearm weights."""
    deform_set = {b.name for b in rig.data.bones if b.use_deform} | set(TWIST_BONES)
    idx_to_name = {vg.index: vg.name for vg in body.vertex_groups if vg.name in deform_set}
    raw_weights: list[dict[str, float]] = []
    for v in body.data.vertices:
        w: dict[str, float] = {}
        for g in v.groups:
            nm = idx_to_name.get(g.group)
            if not nm or g.weight <= 1e-7:
                continue
            if nm == "ForeArmTwist.L":
                nm = mixamo("LeftForeArm")
            elif nm == "ForeArmTwist.R":
                nm = mixamo("RightForeArm")
            w[nm] = w.get(nm, 0.0) + float(g.weight)
        raw_weights.append(w)

    _enter_edit_armature(rig)
    try:
        ebones = rig.data.edit_bones
        for suffix, side, _ in SIDES:
            tname = f"ForeArmTwist.{suffix}"
            if tname in ebones:
                ebones.remove(ebones[tname])
            fa = ebones[mixamo(f"{side}ForeArm")]
            tw = ebones.new(tname)
            tw.head = fa.head.lerp(fa.tail, 0.45)
            tw.tail = fa.tail.copy()
            tw.roll = fa.roll
            tw.parent = fa
            tw.use_connect = False
            tw.use_deform = True
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")

    bpy.context.view_layer.update()

    body_to_rig = rig.matrix_world.inverted() @ body.matrix_world
    fa_axes = {}
    for suffix, side, _ in SIDES:
        fa_bone = rig.data.bones[mixamo(f"{side}ForeArm")]
        h = fa_bone.head_local.copy()
        axis = fa_bone.tail_local - h
        fa_axes[suffix] = (mixamo(f"{side}ForeArm"), f"ForeArmTwist.{suffix}", h, axis, max(axis.length_squared, 1e-8))

    for idx, v in enumerate(body.data.vertices):
        pt = body_to_rig @ v.co
        w = raw_weights[idx]
        for suffix, (fa_name, tw_name, h, axis, len_sq) in fa_axes.items():
            w_fa = w.get(fa_name, 0.0)
            if w_fa <= 1e-5:
                continue
            t = max(0.0, min(1.0, (pt - h).dot(axis) / len_sq))
            alpha = smoothstep(0.22, 0.90, t) * 0.82
            w[fa_name] = w_fa * (1.0 - alpha)
            if alpha > 1e-5:
                w[tw_name] = w.get(tw_name, 0.0) + w_fa * alpha

    write_normalized_weights(body, rig, raw_weights)


def set_pose_bone_armature_quat(pbone: bpy.types.PoseBone, arm_quat: Quaternion) -> None:
    """Set pose bone rotation so its armature-space orientation equals arm_quat."""
    rest = pbone.bone.matrix_local
    if pbone.parent is not None:
        parent_pose = pbone.parent.matrix
        parent_rest = pbone.parent.bone.matrix_local
        matrix = parent_pose @ parent_rest.inverted() @ rest
        pos = matrix.translation.copy()
        target_mat = arm_quat.to_matrix().to_4x4()
        target_mat.translation = pos
        basis = pbone.bone.convert_local_to_pose(
            target_mat,
            rest,
            parent_matrix=parent_pose,
            parent_matrix_local=parent_rest,
            invert=True,
        )
    else:
        pos = pbone.matrix.translation.copy()
        target_mat = arm_quat.to_matrix().to_4x4()
        target_mat.translation = pos
        basis = pbone.bone.convert_local_to_pose(target_mat, rest, invert=True)
    pbone.rotation_mode = "QUATERNION"
    pbone.rotation_quaternion = basis.to_quaternion()


def apply_forearm_twist(rig: bpy.types.Object, ratio: float = 0.50) -> None:
    """Distribute 50% of Hand's longitudinal twist onto ForeArmTwist.L/R without moving Hand."""
    for suffix, side, _ in SIDES:
        tw_pb = rig.pose.bones.get(f"ForeArmTwist.{suffix}")
        if tw_pb is None:
            continue
        fa_pb = rig.pose.bones[mixamo(f"{side}ForeArm")]
        hand_pb = rig.pose.bones[mixamo(f"{side}Hand")]

        fa_pose_q = fa_pb.matrix.to_quaternion()
        fa_rest_q = fa_pb.bone.matrix_local.to_quaternion()
        fa_delta = fa_pose_q @ fa_rest_q.inverted()

        hand_pose_q = hand_pb.matrix.to_quaternion()
        hand_rest_q = hand_pb.bone.matrix_local.to_quaternion()
        hand_neutral_q = fa_delta @ hand_rest_q

        wrist_delta = hand_pose_q @ hand_neutral_q.inverted()
        if wrist_delta.w < 0.0:
            wrist_delta = -wrist_delta

        arm_axis = hand_pb.head - fa_pb.head
        if arm_axis.length_squared < 1e-9:
            continue
        arm_axis.normalize()

        vec_part = Vector((wrist_delta.x, wrist_delta.y, wrist_delta.z))
        proj = arm_axis * vec_part.dot(arm_axis)
        twist_q = Quaternion((wrist_delta.w, proj.x, proj.y, proj.z))
        if twist_q.magnitude < 1e-6:
            twist_q = Quaternion()
        else:
            twist_q.normalize()
            if twist_q.w < 0.0:
                twist_q = -twist_q
            if twist_q.angle > math.radians(115.0):
                twist_q = Quaternion(twist_q.axis, math.radians(115.0))

        partial_twist = Quaternion().slerp(twist_q, ratio)
        tw_rest_q = tw_pb.bone.matrix_local.to_quaternion()
        desired_tw_q = partial_twist @ (fa_delta @ tw_rest_q)
        set_pose_bone_armature_quat(tw_pb, desired_tw_q)
    bpy.context.view_layer.update()


def upgrade_cassim_coat_4bones(rig: bpy.types.Object, body: bpy.types.Object) -> None:
    """Replace 2-bone Coat.L/R with 4-bone CoatFront.L/R + CoatBack.L/R and purge shin leakage."""
    coat_source_names = set(LEGACY_COAT_BONES) | set(COAT_4_BONES)
    vg_by_idx = {vg.index: vg.name for vg in body.vertex_groups}

    coat_mask: list[float] = []
    base_weights: list[dict[str, float]] = []
    for v in body.data.vertices:
        c_sum = 0.0
        other: dict[str, float] = {}
        for g in v.groups:
            nm = vg_by_idx.get(g.group)
            if not nm or g.weight <= 1e-7:
                continue
            if nm in coat_source_names:
                c_sum += float(g.weight)
            else:
                other[nm] = other.get(nm, 0.0) + float(g.weight)
        if c_sum <= 1e-5 and 0.41 < v.co.z < 0.93:
            width = abs(v.co.x)
            garment_h = smoothstep(0.410, 0.471, v.co.z) * (1.0 - smoothstep(0.843, 0.946, v.co.z))
            garment_s = max(
                smoothstep(0.088, 0.128, abs(v.co.y - 0.012)),
                smoothstep(0.177, 0.220, width),
                (1.0 - smoothstep(0.015, 0.104, width)) * smoothstep(0.071, 0.122, v.co.y),
            )
            c_sum = garment_h * garment_s
        coat_mask.append(min(1.0, c_sum))
        base_weights.append(other)

    _enter_edit_armature(rig)
    try:
        ebones = rig.data.edit_bones
        for old_name in (*LEGACY_COAT_BONES, *COAT_4_BONES):
            if old_name in ebones:
                ebones.remove(ebones[old_name])

        hips_eb = ebones[HIPS]
        specs = (
            ("CoatFront.L", Vector((0.105, -0.088, 0.875)), Vector((0.155, -0.145, 0.455))),
            ("CoatFront.R", Vector((-0.105, -0.088, 0.875)), Vector((-0.155, -0.145, 0.455))),
            ("CoatBack.L", Vector((0.105, 0.092, 0.875)), Vector((0.155, 0.155, 0.455))),
            ("CoatBack.R", Vector((-0.105, 0.092, 0.875)), Vector((-0.155, 0.155, 0.455))),
        )
        for bname, head, tail in specs:
            cb = ebones.new(bname)
            cb.head = head
            cb.tail = tail
            cb.align_roll(Vector((0.0, 1.0, 0.0)))
            cb.parent = hips_eb
            cb.use_connect = False
            cb.use_deform = True
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")

    bpy.context.view_layer.update()

    forbidden_lower_leg = {
        mixamo("LeftLeg"),
        mixamo("RightLeg"),
        mixamo("LeftFoot"),
        mixamo("RightFoot"),
        mixamo("LeftToeBase"),
        mixamo("RightToeBase"),
    }
    thigh_bones = {mixamo("LeftUpLeg"), mixamo("RightUpLeg")}

    final_weights: list[dict[str, float]] = []
    for idx, v in enumerate(body.data.vertices):
        c_raw = coat_mask[idx]
        other = dict(base_weights[idx])
        if c_raw <= 0.015:
            final_weights.append(other)
            continue

        x, y, z = v.co.x, v.co.y, v.co.z
        if c_raw > 0.10:
            purged = 0.0
            for fb in forbidden_lower_leg:
                purged += other.pop(fb, 0.0)
            if z < 0.81:
                c_raw = min(1.0, c_raw + purged)
            else:
                other[HIPS] = other.get(HIPS, 0.0) + purged

            if c_raw > 0.35 and z < 0.79:
                for tb in thigh_bones:
                    leaked = other.pop(tb, 0.0)
                    c_raw = min(1.0, c_raw + leaked)
            elif c_raw > 0.25:
                for tb in thigh_bones:
                    if tb in other and other[tb] > 0.12 * (1.0 - c_raw):
                        excess = other[tb] - 0.12 * (1.0 - c_raw)
                        other[tb] -= excess
                        other[HIPS] = other.get(HIPS, 0.0) + excess

        c_eff = min(1.0, max(0.0, c_raw))
        other_sum = sum(other.values())
        w_out: dict[str, float] = {}
        rem = max(0.0, 1.0 - c_eff)
        if rem > 1e-5:
            if other_sum > 1e-6:
                for k, val in other.items():
                    w_out[k] = val * (rem / other_sum)
            else:
                w_out[HIPS] = rem
        else:
            c_eff = 1.0

        front = 1.0 - smoothstep(-0.045, 0.055, y - 0.010)
        left = smoothstep(-0.085, 0.085, x)
        q_weights = (
            ("CoatFront.L", c_eff * front * left),
            ("CoatFront.R", c_eff * front * (1.0 - left)),
            ("CoatBack.L", c_eff * (1.0 - front) * left),
            ("CoatBack.R", c_eff * (1.0 - front) * (1.0 - left)),
        )
        for qname, qval in q_weights:
            if qval > 1e-6:
                w_out[qname] = qval
        final_weights.append(w_out)

    write_normalized_weights(body, rig, final_weights)


def compute_cassim_coat_rotations(
    rig: bpy.types.Object,
    *,
    is_riding: bool = False,
) -> dict[str, Quaternion]:
    """Compute armature-space quaternions for CoatFront.L/R and CoatBack.L/R from current pose."""
    if not all(b in rig.pose.bones for b in COAT_4_BONES):
        return {}

    hips_pb = rig.pose.bones[HIPS]
    hips_q = hips_pb.matrix.to_quaternion()
    hips_rest_q = hips_pb.bone.matrix_local.to_quaternion()
    hips_delta = hips_q @ hips_rest_q.inverted()
    hips_delta_inv = hips_delta.inverted()

    out: dict[str, Quaternion] = {}
    x_axis = Vector((1.0, 0.0, 0.0))
    y_axis = Vector((0.0, 1.0, 0.0))

    for suffix, side, sign in SIDES:
        thigh_pb = rig.pose.bones[mixamo(f"{side}UpLeg")]
        thigh_vec = thigh_pb.tail - thigh_pb.head
        if thigh_vec.length_squared < 1e-9:
            thigh_dir = Vector((0.0, 0.0, -1.0))
        else:
            thigh_dir = hips_delta_inv @ thigh_vec.normalized()

        down = max(0.10, -thigh_dir.z)
        flex_fwd = max(0.0, math.atan2(max(0.0, -thigh_dir.y), down))
        ext_back = max(0.0, math.atan2(max(0.0, thigh_dir.y), down))
        abduct = max(0.0, math.atan2(max(0.0, sign * thigh_dir.x), down))

        if is_riding:
            fwd_angle = min(math.radians(36.0), flex_fwd * 0.42 + math.radians(6.0))
            out_front = min(math.radians(32.0), abduct * 0.48 + math.radians(8.0))
            back_angle = min(math.radians(24.0), math.radians(12.0) + ext_back * 0.30)
            out_back = min(math.radians(26.0), abduct * 0.40 + math.radians(8.0))
        else:
            fwd_angle = min(
                math.radians(58.0),
                flex_fwd * 0.72 + math.radians(2.5) - ext_back * 0.12,
            )
            out_front = min(
                math.radians(38.0),
                abduct * 0.65 + flex_fwd * 0.15 + math.radians(2.5),
            )
            back_angle = min(
                math.radians(48.0),
                ext_back * 0.75 + math.radians(3.0) + flex_fwd * 0.06,
            )
            out_back = min(
                math.radians(30.0),
                abduct * 0.45 + ext_back * 0.12 + math.radians(2.0),
            )
        q_front_char = Quaternion(y_axis, -sign * out_front) @ Quaternion(x_axis, -fwd_angle)
        q_back_char = Quaternion(y_axis, -sign * out_back) @ Quaternion(x_axis, back_angle)

        cf_bone = rig.data.bones[f"CoatFront.{suffix}"]
        cb_bone = rig.data.bones[f"CoatBack.{suffix}"]
        out[cf_bone.name] = hips_delta @ q_front_char @ cf_bone.matrix_local.to_quaternion()
        out[cb_bone.name] = hips_delta @ q_back_char @ cb_bone.matrix_local.to_quaternion()

    return out


# ---------------------------------------------------------------------------
# 3. Facial Shape Keys (blink, mouth_talk, expr_serious, expr_pain, expr_smile)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class FaceProfile:
    eye_x: float
    eye_z: float
    eye_rx: float
    eye_rz: float
    eye_max_front_y: float
    eye_back_y: float
    lid_drop: float
    lid_fwd: float
    brow_x: float
    brow_z: float
    brow_rx: float
    brow_rz: float
    brow_max_z: float
    mouth_z: float
    jaw_min_z: float


FACE_PROFILES: dict[str, FaceProfile] = {
    "cassim": FaceProfile(
        eye_x=0.033, eye_z=1.526, eye_rx=0.022, eye_rz=0.015,
        eye_max_front_y=-0.147, eye_back_y=-0.095, lid_drop=0.0092, lid_fwd=-0.0016,
        brow_x=0.032, brow_z=1.544, brow_rx=0.025, brow_rz=0.012, brow_max_z=1.555,
        mouth_z=1.465,
        jaw_min_z=1.425,
    ),
    "mahdi": FaceProfile(
        eye_x=0.0348, eye_z=1.4234, eye_rx=0.021, eye_rz=0.014,
        eye_max_front_y=-0.0865, eye_back_y=-0.052, lid_drop=0.0088, lid_fwd=-0.0022,
        brow_x=0.034, brow_z=1.441, brow_rx=0.024, brow_rz=0.011, brow_max_z=1.456,
        mouth_z=1.366,
        jaw_min_z=1.325,
    ),
    "leader": FaceProfile(
        eye_x=0.034, eye_z=1.688, eye_rx=0.022, eye_rz=0.015,
        eye_max_front_y=-0.198, eye_back_y=-0.145, lid_drop=0.0092, lid_fwd=-0.0018,
        brow_x=0.034, brow_z=1.704, brow_rx=0.025, brow_rz=0.011, brow_max_z=1.715,
        mouth_z=1.613,
        jaw_min_z=1.560,
    ),
    "axe": FaceProfile(
        eye_x=0.033, eye_z=1.666, eye_rx=0.022, eye_rz=0.015,
        eye_max_front_y=-0.178, eye_back_y=-0.115, lid_drop=0.0090, lid_fwd=-0.0016,
        brow_x=0.033, brow_z=1.683, brow_rx=0.025, brow_rz=0.011, brow_max_z=1.696,
        mouth_z=1.596,
        jaw_min_z=1.545,
    ),
}


def _surface_connected_face_set(mesh: bpy.types.Mesh, head_indices: set[int], fp: FaceProfile) -> set[int]:
    """Find contiguous skin/face vertex component reachable from nose bridge without crossing air gaps."""
    adj: dict[int, list[int]] = {i: [] for i in head_indices}
    for edge in mesh.edges:
        a, b = edge.vertices[0], edge.vertices[1]
        if a in adj and b in adj:
            adj[a].append(b)
            adj[b].append(a)

    mid_z = 0.5 * (fp.mouth_z + fp.eye_z)
    seeds = [
        i for i in head_indices
        if abs(mesh.vertices[i].co.x) < 0.020
        and abs(mesh.vertices[i].co.z - mid_z) < 0.028
        and mesh.vertices[i].co.y < fp.eye_back_y
    ]
    if not seeds:
        return head_indices

    # The mirrored halves and UV islands have separate indices. Traverse
    # coincident seam vertices too, without welding or changing the UVs.
    seams = {}
    for i in head_indices:
        point = tuple(round(v, 5) for v in mesh.vertices[i].co)
        other = seams.setdefault(point, i)
        if i != other:
            adj[i].append(other)
            adj[other].append(i)
    visited = set()
    for side in (-1, 1):
        half = [i for i in seeds if mesh.vertices[i].co.x * side > 0]
        if half:
            visited.add(min(half, key=lambda i: mesh.vertices[i].co.y))
    queue = deque(visited)
    max_z = fp.brow_max_z + 0.012
    min_z = fp.jaw_min_z - 0.012
    while queue:
        cur = queue.popleft()
        for nxt in adj[cur]:
            if nxt in visited:
                continue
            p = mesh.vertices[nxt].co
            if min_z <= p.z <= max_z and abs(p.x) <= 0.082 and p.y <= fp.eye_back_y + 0.025:
                visited.add(nxt)
                queue.append(nxt)
    return visited if len(visited) >= 40 else head_indices


# Rest-space lip seam and dental arch in metres, measured on the Mixamo sources.
# The corners of Mahdi's neutral mouth sit substantially above the centre.
LIP_PROFILES = {
    # centre height, lateral rise, arch depth, corner radius
    "mahdi": (1.3620, 0.0030, 0.087, 0.026),
    "cassim": (1.4654, 0.0016, 0.136, 0.024),
    "leader": (1.6180, 0.0000, 0.188, 0.026),
    "axe": (1.5913, -0.0007, 0.155, 0.026),
}


def anchor_axe_lips(body):
    """Keep the lips rigid with the teeth when the rider turns to look back."""
    head = body.vertex_groups[mixamo("Head")]
    neck = body.vertex_groups[mixamo("Neck")]
    centre, _, depth, _ = LIP_PROFILES["axe"]
    for v in body.data.vertices:
        x, y, z = v.co
        radius = max(abs(x), abs(z - centre) * 1.5, abs(y + depth))
        if radius >= 0.065:
            continue
        # Cap rather than accumulate so regenerating an edited rig is idempotent.
        limit = 0.18 * smoothstep(0.030, 0.065, radius)
        weights = {g.group: g.weight for g in v.groups}
        excess = weights.get(neck.index, 0) - limit
        if excess > 1e-6 and head.index in weights:
            neck.add([v.index], limit, 'REPLACE')
            head.add([v.index], weights[head.index] + excess, 'REPLACE')


def sculpt_lips(body, keys, character_id):
    centre, rise, depth, width = LIP_PROFILES[character_id]
    rounded = body.shape_key_add(name="mouth_round", from_mix=False)
    # Include both sides of UV seams, even when the lower lip is disconnected
    # from the nose bridge. All coincident points must get the same delta.
    for vertex in body.data.vertices:
        x, y, z = vertex.co
        u = abs(x) / width
        if u > 1.9 or not centre - 0.050 < z < centre + 0.020 or -y < depth - 0.036:
            continue
        i = vertex.index
        h = z - centre - rise * min(1.0, u ** 0.85)
        front = smoothstep(depth - 0.036, depth - 0.017, -y)
        lip = front * (1 - smoothstep(0.003, 0.019, abs(h)))
        aperture = 1 - smoothstep(0.10, 1.04, u)
        corner = lip * smoothstep(0.02, 1.13, u) * (1 - smoothstep(1.12, 1.85, u))
        lower = 1 - smoothstep(-0.00032, 0.00032, h)
        if character_id == "axe" and u < 0.8 and abs(h) < 0.004:
            # Both inner folds curl past the lip line. Separate the two
            # layers by depth so the upper fold doesn't stretch over the teeth.
            inset = y + 0.156 - 0.013 * u * u
            if 0.002 < inset < 0.005:
                lower = 0.0
            elif 0.005 <= inset < 0.012:
                lower = 1.0
        jaw = lower * front * (1 - smoothstep(0.010, 0.050, -h)) * (1 - smoothstep(0.3, 1.8, u))
        opening = 0.0016 * lip * aperture * (1 - lower) - 0.006 * jaw - 0.006 * lower * lip * aperture
        keys["mouth_talk"].data[i].co += Vector((0, 0.0015 * jaw, opening))
        rounded.data[i].co += Vector((-x * 0.19 * lip * aperture, -0.003 * lip * aperture, 0))
        # Relax the resting smile by moving the whole cheek fold with the corner.
        for name, drop in (("serious", 0.006 if character_id == "mahdi" else 0.003),
                           ("pain", 0.012 if character_id == "mahdi" else 0.005),
                           ("smile", -0.003)):
            lift = 0.0025 * lip * aperture if character_id == "mahdi" and name == "pain" else 0
            keys["expr_" + name].data[i].co += Vector((0, 0, lift - drop * corner))


def add_facial_shape_keys(body: bpy.types.Object, character_id: str) -> None:
    """Create Basis + blink, mouth_talk, expr_serious, expr_pain, expr_smile idempotently."""
    if character_id not in FACE_PROFILES:
        raise ValueError(f"Unknown character_id for facial shape keys: {character_id}")
    fp = FACE_PROFILES[character_id]

    if body.data.shape_keys is not None:
        if body.data.shape_keys.animation_data is not None:
            body.data.shape_keys.animation_data_clear()
        for kb in reversed(list(body.data.shape_keys.key_blocks)):
            body.shape_key_remove(kb)

    basis = body.shape_key_add(name="Basis", from_mix=False)
    basis.interpolation = "KEY_LINEAR"

    head_vg = body.vertex_groups.get(mixamo("Head"))
    head_idx = head_vg.index if head_vg is not None else -1
    head_verts: set[int] = set()
    for v in body.data.vertices:
        if head_idx >= 0:
            w = sum(g.weight for g in v.groups if g.group == head_idx)
            if w > 0.35:
                head_verts.add(v.index)
        elif v.co.z > fp.jaw_min_z - 0.02:
            head_verts.add(v.index)

    face_set = _surface_connected_face_set(body.data, head_verts, fp)
    base_coords = [body.data.vertices[i].co.copy() for i in range(len(body.data.vertices))]

    keys = {}
    for sk_name in SHAPE_KEY_NAMES:
        kb = body.shape_key_add(name=sk_name, from_mix=False)
        kb.interpolation = "KEY_LINEAR"
        kb.value = 0.0
        keys[sk_name] = kb

    for idx in face_set:
        p = base_coords[idx]
        x, y, z = p.x, p.y, p.z
        ax = abs(x)
        # Smooth lateral factor passing through 0 at the midline (prevents lip/brow pinch creases).
        x_brow = x / max(0.012, fp.brow_x)

        if fp.eye_max_front_y - 0.003 < y < fp.eye_back_y + 0.003 and z < fp.brow_max_z + 0.002:
            dx_eye = (ax - fp.eye_x) / (fp.eye_rx * 1.18)
            dz_eye = (z - fp.eye_z) / (fp.eye_rz * 1.18)
            r2_eye = dx_eye * dx_eye + dz_eye * dz_eye
            if r2_eye < 1.0:
                falloff = (1.0 - r2_eye) ** 1.35
                if z >= fp.eye_z - 0.0015:
                    upper_w = falloff * smoothstep(fp.eye_z - 0.0025, fp.eye_z + fp.eye_rz * 0.48, z)
                    keys["blink"].data[idx].co = p + Vector((0.0, fp.lid_fwd * 1.15 * upper_w, -fp.lid_drop * 1.28 * upper_w))
                    keys["expr_pain"].data[idx].co += Vector((0.0, fp.lid_fwd * 0.42 * upper_w, -fp.lid_drop * 0.48 * upper_w))
                    keys["expr_serious"].data[idx].co += Vector((0.0, fp.lid_fwd * 0.16 * upper_w, -fp.lid_drop * 0.18 * upper_w))
                else:
                    lower_w = falloff * smoothstep(fp.eye_z + 0.0015, fp.eye_z - fp.eye_rz * 0.48, z)
                    keys["blink"].data[idx].co = p + Vector((0.0, fp.lid_fwd * 0.4 * lower_w, fp.lid_drop * 0.34 * lower_w))
                    keys["expr_pain"].data[idx].co += Vector((0.0, -0.0004 * lower_w, fp.lid_drop * 0.42 * lower_w))
                    keys["expr_smile"].data[idx].co += Vector((0.0, -0.0008 * lower_w, fp.lid_drop * 0.34 * lower_w))

        if fp.eye_max_front_y - 0.005 < y < fp.eye_back_y + 0.003 and z <= fp.brow_max_z + 0.004:
            dx_brow = (ax - fp.brow_x) / (fp.brow_rx * 1.15)
            dz_brow = (z - fp.brow_z) / (fp.brow_rz * 1.2)
            r2_brow = dx_brow * dx_brow + dz_brow * dz_brow
            if r2_brow < 1.0:
                bf = (1.0 - r2_brow) ** 1.3
                inner = 1.0 - smoothstep(0.012, fp.brow_x + 0.010, ax)
                keys["expr_serious"].data[idx].co += Vector((-x_brow * 0.0024 * bf * inner, -0.0008 * bf, -0.0058 * bf))
                pain_dz = (0.0064 * inner - 0.0046 * (1.0 - inner)) * bf
                keys["expr_pain"].data[idx].co += Vector((-x_brow * 0.0032 * bf * inner, -0.0010 * bf, pain_dz))
                keys["expr_smile"].data[idx].co += Vector((0.0, -0.0004 * bf, 0.0026 * bf))

    if character_id == "axe":
        anchor_axe_lips(body)
    sculpt_lips(body, keys, character_id)
    body.data.update()


# ---------------------------------------------------------------------------
# 4. Full 3-Axis Calibration & Unified Mixamo/Rokoko Loader
# ---------------------------------------------------------------------------

def rest_rotations(rig: bpy.types.Object) -> dict[str, Quaternion]:
    world = rig.matrix_world
    return {bone.name: (world @ bone.matrix_local).to_quaternion() for bone in rig.data.bones}


def pose_rotations(rig: bpy.types.Object) -> dict[str, Quaternion]:
    world = rig.matrix_world
    return {bone.name: (world @ bone.matrix).to_quaternion() for bone in rig.pose.bones}


def _safe_orthonormal_quat(primary: Vector, secondary_hint: Vector) -> Quaternion:
    y = primary.normalized()
    z = secondary_hint - y * y.dot(secondary_hint)
    if z.length_squared < 1e-8:
        fallback = Vector((0.0, 0.0, 1.0)) if abs(y.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        z = fallback - y * y.dot(fallback)
    z.normalize()
    x = y.cross(z).normalized()
    z = x.cross(y).normalized()
    return Matrix((x, y, z)).transposed().to_quaternion()


def _bone_head_world(arm: bpy.types.Object, bname: str) -> Vector | None:
    b = arm.data.bones.get(bname)
    return (arm.matrix_world @ b.head_local) if b is not None else None


def calibrate_3axis_rest(
    target_rig: bpy.types.Object,
    donor_rig: bpy.types.Object,
) -> dict[str, Quaternion]:
    """Compute target virtual rest quaternions calibrated on 3 axes (Swing + Twist/Roll + Clavicle droop)."""
    t_rest = rest_rotations(target_rig)
    d_rest = rest_rotations(donor_rig)
    calibrated = {k: v.copy() for k, v in t_rest.items()}

    y_local = Vector((0.0, 1.0, 0.0))

    for _, side, sign in SIDES:
        sh_name = mixamo(f"{side}Shoulder")
        if sh_name in t_rest and sh_name in d_rest:
            t_dir = t_rest[sh_name] @ y_local
            d_dir = d_rest[sh_name] @ y_local
            sh_diff = t_dir.rotation_difference(d_dir)
            sh_corr = Quaternion().slerp(sh_diff, 0.52)
            calibrated[sh_name] = sh_corr @ t_rest[sh_name]
        else:
            sh_corr = Quaternion()

        arm_name = mixamo(f"{side}Arm")
        fa_name = mixamo(f"{side}ForeArm")
        hand_name = mixamo(f"{side}Hand")
        idx1_name = mixamo(f"{side}HandIndex1")
        mid1_name = mixamo(f"{side}HandMiddle1")
        pnk1_name = mixamo(f"{side}HandPinky1")

        if all(n in t_rest and n in d_rest for n in (arm_name, fa_name, hand_name)):
            def _hand_palm_frame(rig_obj: bpy.types.Object, h_rot: Quaternion) -> tuple[Vector, Vector]:
                hw = _bone_head_world(rig_obj, hand_name)
                mw = _bone_head_world(rig_obj, mid1_name)
                iw = _bone_head_world(rig_obj, idx1_name)
                pw = _bone_head_world(rig_obj, pnk1_name)
                along = (mw - hw).normalized() if (hw and mw and (mw - hw).length > 1e-4) else (h_rot @ y_local)
                if iw and pw and (iw - pw).length > 1e-4:
                    across = (iw - pw).normalized()
                    dorsal = (along.cross(across) * sign).normalized()
                else:
                    dorsal = h_rot @ Vector((0.0, 0.0, 1.0))
                return along, dorsal

            t_along_h, t_dorsal_h = _hand_palm_frame(target_rig, t_rest[hand_name])
            d_along_h, d_dorsal_h = _hand_palm_frame(donor_rig, d_rest[hand_name])

            parent_corr = sh_corr
            for part_name, is_hand in ((arm_name, False), (fa_name, False), (hand_name, True)):
                cur_t = parent_corr @ t_rest[part_name]
                if is_hand:
                    cur_along = parent_corr @ t_along_h
                    cur_dorsal = parent_corr @ t_dorsal_h
                    frame_t = _safe_orthonormal_quat(cur_along, cur_dorsal)
                    frame_d = _safe_orthonormal_quat(d_along_h, d_dorsal_h)
                    corr = frame_d @ frame_t.inverted()
                else:
                    swing = (cur_t @ y_local).rotation_difference(d_rest[part_name] @ y_local)
                    swung_t = swing @ cur_t
                    swung_dorsal = (swing @ parent_corr) @ t_dorsal_h
                    limb_axis = (d_rest[part_name] @ y_local).normalized()
                    a_proj = swung_dorsal - limb_axis * limb_axis.dot(swung_dorsal)
                    b_proj = d_dorsal_h - limb_axis * limb_axis.dot(d_dorsal_h)
                    if a_proj.length_squared > 1e-6 and b_proj.length_squared > 1e-6:
                        a_proj.normalize()
                        b_proj.normalize()
                        roll_ang = math.atan2(limb_axis.dot(a_proj.cross(b_proj)), max(-1.0, min(1.0, a_proj.dot(b_proj))))
                        roll_ang = max(math.radians(-45.0), min(math.radians(45.0), roll_ang)) * (0.45 if part_name == arm_name else 0.72)
                        twist = Quaternion(limb_axis, roll_ang)
                    else:
                        twist = Quaternion()
                    corr = twist @ swing
                calibrated[part_name] = corr @ cur_t
                parent_corr = calibrated[part_name] @ t_rest[part_name].inverted()

            for bname in t_rest:
                if bname.startswith(hand_name) and bname != hand_name:
                    calibrated[bname] = parent_corr @ t_rest[bname]

        upleg = mixamo(f"{side}UpLeg")
        leg = mixamo(f"{side}Leg")
        foot = mixamo(f"{side}Foot")
        toe = mixamo(f"{side}ToeBase")
        if all(n in t_rest and n in d_rest for n in (upleg, leg, foot)):
            leg_corr = Quaternion()
            for lname in (upleg, leg):
                cur_t = leg_corr @ t_rest[lname]
                swing = (cur_t @ y_local).rotation_difference(d_rest[lname] @ y_local)
                partial = Quaternion().slerp(swing, 0.85)
                calibrated[lname] = partial @ cur_t
                leg_corr = calibrated[lname] @ t_rest[lname].inverted()
            cur_foot = leg_corr @ t_rest[foot]
            t_fw = (_bone_head_world(target_rig, toe) - _bone_head_world(target_rig, foot)) if toe in t_rest else (t_rest[foot] @ y_local)
            d_fw = (_bone_head_world(donor_rig, toe) - _bone_head_world(donor_rig, foot)) if toe in d_rest else (d_rest[foot] @ y_local)
            if t_fw.length_squared > 1e-6 and d_fw.length_squared > 1e-6:
                cur_fw = leg_corr @ t_fw.normalized()
                f_swing = cur_fw.rotation_difference(d_fw.normalized())
                calibrated[foot] = Quaternion().slerp(f_swing, 0.75) @ cur_foot
                foot_corr = calibrated[foot] @ t_rest[foot].inverted()
                if toe in t_rest:
                    calibrated[toe] = foot_corr @ t_rest[toe]

    return calibrated


def apply_pose(rig: bpy.types.Object, pose: PoseSample) -> None:
    """Resolve armature-space rotation targets and Hips translation through hierarchy."""
    assembled: dict[str, Matrix] = {}
    for bone in rig.pose.bones:
        rest = bone.bone.matrix_local
        parent = bone.parent
        rotation = pose.rotations.get(bone.name)
        if parent is not None:
            parent_rest = parent.bone.matrix_local
            parent_pose = assembled[parent.name]
            matrix = parent_pose @ parent_rest.inverted() @ rest
        else:
            matrix = rest.copy()
            matrix.translation += pose.travel
        if rotation is not None:
            pos = matrix.translation.copy()
            matrix = rotation.to_matrix().to_4x4()
            matrix.translation = pos
        if parent is not None:
            basis = bone.bone.convert_local_to_pose(
                matrix,
                rest,
                parent_matrix=parent_pose,
                parent_matrix_local=parent_rest,
                invert=True,
            )
        else:
            basis = bone.bone.convert_local_to_pose(matrix, rest, invert=True)
        bone.rotation_mode = "QUATERNION"
        bone.matrix_basis = basis
        assembled[bone.name] = matrix
    bpy.context.view_layer.update()


def capture_current_pose(rig: bpy.types.Object) -> PoseSample:
    rots = {b.name: b.matrix.to_quaternion() for b in rig.pose.bones}
    hips_pb = rig.pose.bones[HIPS]
    travel = hips_pb.head - hips_pb.bone.head_local
    return PoseSample(rots, travel)


AJIAN_TO_MIXAMO: dict[str, str] = {
    "hips": mixamo("Hips"),
    "spine": mixamo("Spine"),
    "chest": mixamo("Spine2"),
    "neck": mixamo("Neck"),
    "head": mixamo("Head"),
    "leftShoulder": mixamo("LeftShoulder"),
    "leftUpperArm": mixamo("LeftArm"),
    "leftLowerArm": mixamo("LeftForeArm"),
    "leftHand": mixamo("LeftHand"),
    "leftIndexProximal": mixamo("LeftHandIndex1"),
    "leftIndexIntermediate": mixamo("LeftHandIndex2"),
    "leftIndexDistal": mixamo("LeftHandIndex3"),
    "leftMiddleProximal": mixamo("LeftHandMiddle1"),
    "leftMiddleIntermediate": mixamo("LeftHandMiddle2"),
    "leftMiddleDistal": mixamo("LeftHandMiddle3"),
    "leftRingProximal": mixamo("LeftHandRing1"),
    "leftRingIntermediate": mixamo("LeftHandRing2"),
    "leftRingDistal": mixamo("LeftHandRing3"),
    "leftLittleProximal": mixamo("LeftHandPinky1"),
    "leftLittleIntermediate": mixamo("LeftHandPinky2"),
    "leftLittleDistal": mixamo("LeftHandPinky3"),
    "leftThumbMetacarpal": mixamo("LeftHandThumb1"),
    "leftThumbProximal": mixamo("LeftHandThumb2"),
    "leftThumbDistal": mixamo("LeftHandThumb3"),
    "rightShoulder": mixamo("RightShoulder"),
    "rightUpperArm": mixamo("RightArm"),
    "rightLowerArm": mixamo("RightForeArm"),
    "rightHand": mixamo("RightHand"),
    "rightIndexProximal": mixamo("RightHandIndex1"),
    "rightIndexIntermediate": mixamo("RightHandIndex2"),
    "rightIndexDistal": mixamo("RightHandIndex3"),
    "rightMiddleProximal": mixamo("RightHandMiddle1"),
    "rightMiddleIntermediate": mixamo("RightHandMiddle2"),
    "rightMiddleDistal": mixamo("RightHandMiddle3"),
    "rightRingProximal": mixamo("RightHandRing1"),
    "rightRingIntermediate": mixamo("RightHandRing2"),
    "rightRingDistal": mixamo("RightHandRing3"),
    "rightLittleProximal": mixamo("RightHandPinky1"),
    "rightLittleIntermediate": mixamo("RightHandPinky2"),
    "rightLittleDistal": mixamo("RightHandPinky3"),
    "rightThumbMetacarpal": mixamo("RightHandThumb1"),
    "rightThumbProximal": mixamo("RightHandThumb2"),
    "rightThumbDistal": mixamo("RightHandThumb3"),
    "leftUpperLeg": mixamo("LeftUpLeg"),
    "leftLowerLeg": mixamo("LeftLeg"),
    "leftFoot": mixamo("LeftFoot"),
    "leftToes": mixamo("LeftToeBase"),
    "rightUpperLeg": mixamo("RightUpLeg"),
    "rightLowerLeg": mixamo("RightLeg"),
    "rightFoot": mixamo("RightFoot"),
    "rightToes": mixamo("RightToeBase"),
}


def resolve_ajian_bvh(source: str | Path) -> Path:
    """Resolve an Ajian Motion preset ID (e.g. 'door/Palm') or BVH path to a local .bvh file."""
    raw = str(source).strip()
    if raw.lower().startswith("ajian:"):
        raw = raw[6:].strip()
    candidate = Path(raw)
    if candidate.is_file():
        return candidate.resolve()

    normalized = raw.replace("\\", "/").lstrip("/")
    for prefix in ("Motions/BVH/", "BVH/"):
        if normalized.lower().startswith(prefix.lower()):
            normalized = normalized[len(prefix):]
    if not normalized.lower().endswith(".bvh"):
        normalized = f"{normalized}.bvh"

    for base in (AJIAN_DIR, AJIAN_MOTION_ROOT / "Motions" / "BVH", AJIAN_MOTION_ROOT):
        hit = base / normalized
        if hit.is_file():
            return hit.resolve()

    raise FileNotFoundError(
        f"Ajian Motion BVH not found for {source!r}. "
        f"Expected under {AJIAN_DIR} or {AJIAN_MOTION_ROOT / 'Motions' / 'BVH'} "
        f"(run `npm.cmd run ajian:sync` or set AJIAN_MOTION_ROOT)."
    )


def _reflect_x_vec(v: Vector) -> Vector:
    return Vector((-v.x, v.y, v.z))


def _reflect_x_quat(q: Quaternion) -> Quaternion:
    return Quaternion((q.w, q.x, -q.y, -q.z))


def _ajian_head_world(donor: bpy.types.Object, bname: str) -> Vector | None:
    b = donor.data.bones.get(bname)
    return _reflect_x_vec(donor.matrix_world @ b.head_local) if b is not None else None


def _ajian_rest_dir(donor: bpy.types.Object, bname: str) -> Vector | None:
    b = donor.data.bones.get(bname)
    if b is None:
        return None
    v = _reflect_x_vec(donor.matrix_world @ b.tail_local) - _reflect_x_vec(donor.matrix_world @ b.head_local)
    return v.normalized() if v.length_squared > 1e-10 else None


def calibrate_3axis_rest_ajian(
    target_rig: bpy.types.Object,
    donor_rig: bpy.types.Object,
) -> dict[str, Quaternion]:
    """Calibrate Mixamo target rest quaternions to an Ajian Motion BVH donor (reflected to right-handed Blender)."""
    t_rest = rest_rotations(target_rig)
    calibrated = {k: v.copy() for k, v in t_rest.items()}
    y_local = Vector((0.0, 1.0, 0.0))

    for _, side, sign in SIDES:
        sl = side.lower()
        sh_t = mixamo(f"{side}Shoulder")
        d_sh_dir = _ajian_rest_dir(donor_rig, f"{sl}Shoulder")
        if sh_t in t_rest and d_sh_dir is not None:
            t_dir = t_rest[sh_t] @ y_local
            sh_corr = Quaternion().slerp(t_dir.rotation_difference(d_sh_dir), 0.52)
            calibrated[sh_t] = sh_corr @ t_rest[sh_t]
        else:
            sh_corr = Quaternion()

        arm_t = mixamo(f"{side}Arm")
        fa_t = mixamo(f"{side}ForeArm")
        hand_t = mixamo(f"{side}Hand")
        arm_d, fa_d, hand_d = f"{sl}UpperArm", f"{sl}LowerArm", f"{sl}Hand"

        if all(n in t_rest for n in (arm_t, fa_t, hand_t)) and all(
            donor_rig.data.bones.get(d) is not None for d in (arm_d, fa_d, hand_d)
        ):
            def _target_palm() -> tuple[Vector, Vector]:
                hw = _bone_head_world(target_rig, hand_t)
                mw = _bone_head_world(target_rig, mixamo(f"{side}HandMiddle1"))
                iw = _bone_head_world(target_rig, mixamo(f"{side}HandIndex1"))
                pw = _bone_head_world(target_rig, mixamo(f"{side}HandPinky1"))
                along = (mw - hw).normalized() if (hw and mw and (mw - hw).length > 1e-4) else (t_rest[hand_t] @ y_local)
                if iw and pw and (iw - pw).length > 1e-4:
                    dorsal = (along.cross((iw - pw).normalized()) * sign).normalized()
                else:
                    dorsal = t_rest[hand_t] @ Vector((0.0, 0.0, 1.0))
                return along, dorsal

            def _donor_palm() -> tuple[Vector, Vector]:
                hw = _ajian_head_world(donor_rig, hand_d)
                mw = _ajian_head_world(donor_rig, f"{sl}MiddleProximal")
                iw = _ajian_head_world(donor_rig, f"{sl}IndexProximal")
                pw = _ajian_head_world(donor_rig, f"{sl}LittleProximal")
                fallback_along = _ajian_rest_dir(donor_rig, hand_d) or Vector((sign, 0.0, 0.0))
                along = (mw - hw).normalized() if (hw and mw and (mw - hw).length > 1e-4) else fallback_along
                if iw and pw and (iw - pw).length > 1e-4:
                    dorsal = (along.cross((iw - pw).normalized()) * sign).normalized()
                else:
                    dorsal = Vector((0.0, 0.0, 1.0))
                return along, dorsal

            t_along_h, t_dorsal_h = _target_palm()
            d_along_h, d_dorsal_h = _donor_palm()

            parent_corr = sh_corr
            for part_t, part_d, is_hand in ((arm_t, arm_d, False), (fa_t, fa_d, False), (hand_t, hand_d, True)):
                cur_t = parent_corr @ t_rest[part_t]
                if is_hand:
                    cur_along = parent_corr @ t_along_h
                    cur_dorsal = parent_corr @ t_dorsal_h
                    frame_t = _safe_orthonormal_quat(cur_along, cur_dorsal)
                    frame_d = _safe_orthonormal_quat(d_along_h, d_dorsal_h)
                    corr = frame_d @ frame_t.inverted()
                else:
                    limb_axis = _ajian_rest_dir(donor_rig, part_d)
                    if limb_axis is None:
                        corr = Quaternion()
                    else:
                        swing = (cur_t @ y_local).rotation_difference(limb_axis)
                        swung_dorsal = (swing @ parent_corr) @ t_dorsal_h
                        a_proj = swung_dorsal - limb_axis * limb_axis.dot(swung_dorsal)
                        b_proj = d_dorsal_h - limb_axis * limb_axis.dot(d_dorsal_h)
                        if a_proj.length_squared > 1e-6 and b_proj.length_squared > 1e-6:
                            a_proj.normalize()
                            b_proj.normalize()
                            roll_ang = math.atan2(
                                limb_axis.dot(a_proj.cross(b_proj)),
                                max(-1.0, min(1.0, a_proj.dot(b_proj))),
                            )
                            roll_ang = max(math.radians(-45.0), min(math.radians(45.0), roll_ang)) * (
                                0.45 if part_t == arm_t else 0.72
                            )
                            twist = Quaternion(limb_axis, roll_ang)
                        else:
                            twist = Quaternion()
                        corr = twist @ swing
                calibrated[part_t] = corr @ cur_t
                parent_corr = calibrated[part_t] @ t_rest[part_t].inverted()

            for bname in t_rest:
                if bname.startswith(hand_t) and bname != hand_t:
                    calibrated[bname] = parent_corr @ t_rest[bname]

        ul_t, lg_t = mixamo(f"{side}UpLeg"), mixamo(f"{side}Leg")
        ft_t, toe_t = mixamo(f"{side}Foot"), mixamo(f"{side}ToeBase")
        ul_d, lg_d, ft_d, toe_d = f"{sl}UpperLeg", f"{sl}LowerLeg", f"{sl}Foot", f"{sl}Toes"
        if all(n in t_rest for n in (ul_t, lg_t, ft_t)) and all(
            donor_rig.data.bones.get(d) is not None for d in (ul_d, lg_d, ft_d)
        ):
            leg_corr = Quaternion()
            for lt, ld in ((ul_t, ul_d), (lg_t, lg_d)):
                cur_t = leg_corr @ t_rest[lt]
                d_ld = _ajian_rest_dir(donor_rig, ld)
                if d_ld is not None:
                    swing = (cur_t @ y_local).rotation_difference(d_ld)
                    calibrated[lt] = Quaternion().slerp(swing, 0.85) @ cur_t
                else:
                    calibrated[lt] = cur_t
                leg_corr = calibrated[lt] @ t_rest[lt].inverted()
            cur_foot = leg_corr @ t_rest[ft_t]
            t_fw = (
                (_bone_head_world(target_rig, toe_t) - _bone_head_world(target_rig, ft_t))
                if toe_t in t_rest
                else (t_rest[ft_t] @ y_local)
            )
            d_ft_h = _ajian_head_world(donor_rig, ft_d)
            d_toe_h = _ajian_head_world(donor_rig, toe_d)
            d_fw = (d_toe_h - d_ft_h) if (d_ft_h and d_toe_h) else (_ajian_rest_dir(donor_rig, ft_d) or Vector())
            if t_fw.length_squared > 1e-6 and d_fw.length_squared > 1e-6:
                cur_fw = leg_corr @ t_fw.normalized()
                f_swing = cur_fw.rotation_difference(d_fw.normalized())
                calibrated[ft_t] = Quaternion().slerp(f_swing, 0.75) @ cur_foot
                foot_corr = calibrated[ft_t] @ t_rest[ft_t].inverted()
                if toe_t in t_rest:
                    calibrated[toe_t] = foot_corr @ t_rest[toe_t]

    return calibrated


def load_ajian_take(
    source: str | Path,
    target_rig: bpy.types.Object,
    *,
    fps: int = 30,
    subwindow: tuple[float, float] | None = None,
    intervals: int | None = None,
    unyaw: bool = False,
    in_place: bool = False,
    close_seam: bool = False,
    seam_blend_frames: int = 4,
    first_contact: int | None = None,
    mirror_x: bool = False,
) -> list[PoseSample]:
    """Import an Ajian Motion BVH take (preset ID or .bvh path), calibrate 3-axis rest, scale pelvis, and resample."""
    bvh_path = resolve_ajian_bvh(source)
    scene = bpy.context.scene
    prev_fps, prev_base = scene.render.fps, scene.render.fps_base

    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    try:
        bpy.ops.import_anim.bvh(
            filepath=str(bvh_path),
            global_scale=0.01,
            axis_forward="-Z",
            axis_up="Y",
            update_scene_fps=True,
            update_scene_duration=False,
        )
        imported = set(bpy.data.objects) - before_objs
        armatures = [o for o in imported if o.type == "ARMATURE"]
        if not armatures:
            raise RuntimeError(f"No armature in BVH: {bvh_path}")
        donor = armatures[0]
        if donor.animation_data is None or donor.animation_data.action is None:
            raise RuntimeError(f"No animation action in BVH: {bvh_path}")

        action = donor.animation_data.action
        raw_start, raw_end = action.frame_range
        donor_rate = scene.render.fps / scene.render.fps_base

        start_f = float(subwindow[0]) if subwindow is not None else float(raw_start)
        end_f = float(subwindow[1]) if subwindow is not None else float(raw_end)
        if end_f <= start_f:
            raise ValueError(f"Invalid frame window ({start_f}, {end_f}) for {bvh_path}")

        if intervals is None:
            intervals = max(2, round((end_f - start_f) * fps / donor_rate))

        donor_rest = rest_rotations(donor)
        target_rest = rest_rotations(target_rig)
        calibrated = calibrate_3axis_rest_ajian(target_rig, donor)

        target_hip_z = max(0.45, target_rig.data.bones[HIPS].head_local.z)
        hips_rest_z = (donor.matrix_world @ donor.data.bones["hips"].head_local).z
        toe_zs = [
            (donor.matrix_world @ donor.data.bones[t].head_local).z
            for t in ("leftToes", "rightToes")
            if t in donor.data.bones
        ]
        # Ajian rig.json places hips at y=0.910 m and toes at y=0.025 m above floor.
        donor_rest_hip_z = (hips_rest_z - min(toe_zs) + 0.025) if toe_zs else 0.910
        if donor_rest_hip_z < 0.05:
            donor_rest_hip_z = target_hip_z
        hip_scale = target_hip_z / donor_rest_hip_z

        hips_pb = donor.pose.bones["hips"]
        s_whole = math.floor(start_f)
        scene.frame_set(s_whole, subframe=start_f - s_whole)
        origin_world = (donor.matrix_world @ hips_pb.head).copy()
        support_z = (origin_world.z - donor_rest_hip_z) * hip_scale

        yaw_undo = Quaternion()
        if unyaw:
            hips_start_q = (donor.matrix_world @ hips_pb.matrix).to_quaternion()
            hips_start_delta = _reflect_x_quat(hips_start_q @ donor_rest["hips"].inverted())
            fwd = hips_start_delta @ Vector((0.0, -1.0, 0.0))
            yaw_rad = math.atan2(fwd.x, -fwd.y)
            yaw_undo = Quaternion(Vector((0.0, 0.0, 1.0)), -yaw_rad)

        spine1_name = mixamo("Spine1")
        active_map = [
            (dn, tn)
            for dn, tn in AJIAN_TO_MIXAMO.items()
            if dn in donor_rest and tn in calibrated
        ]

        samples: list[PoseSample] = []
        for idx in range(intervals + 1):
            t_donor = min(end_f, start_f + (end_f - start_f) * (idx / intervals))
            w_frame = math.floor(t_donor)
            scene.frame_set(w_frame, subframe=t_donor - w_frame)
            d_pose = pose_rotations(donor)

            d_deltas = {
                dn: _reflect_x_quat(d_pose[dn] @ donor_rest[dn].inverted())
                for dn, _ in active_map
            }
            rots = {bname: t_q.copy() for bname, t_q in target_rest.items()}
            for dn, tn in active_map:
                rots[tn] = yaw_undo @ (d_deltas[dn] @ calibrated[tn])
            if spine1_name in calibrated and "spine" in d_deltas and "chest" in d_deltas:
                mid_delta = d_deltas["spine"].slerp(d_deltas["chest"], 0.5)
                rots[spine1_name] = yaw_undo @ (mid_delta @ calibrated[spine1_name])

            raw_disp = _reflect_x_vec((donor.matrix_world @ hips_pb.head - origin_world) * hip_scale)
            travel = yaw_undo @ raw_disp
            travel.z += support_z

            if mirror_x:
                rots = _mirror_pose_rotations(rots, target_rest)
                travel.x = -travel.x

            samples.append(PoseSample(rots, travel))
    finally:
        for o in set(bpy.data.objects) - before_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        for act in set(bpy.data.actions) - before_acts:
            bpy.data.actions.remove(act)
        scene.render.fps = prev_fps
        scene.render.fps_base = prev_base

    if in_place:
        total_disp = samples[-1].travel - samples[0].travel
        horiz = Vector((total_disp.x, total_disp.y, 0.0))
        n_int = len(samples) - 1
        for i, s in enumerate(samples):
            s.travel -= horiz * (i / n_int)

    if first_contact is not None and 0 < first_contact < len(samples) - 1:
        cycle = samples[first_contact:-1] + samples[:first_contact]
        samples = cycle + [cycle[0].copy()]
    elif close_seam and len(samples) > seam_blend_frames + 2:
        samples = close_loop_seam(samples, blend_frames=seam_blend_frames)

    return samples


def load_mocap_take(
    source: str | Path | tuple[Path, str],
    target_rig: bpy.types.Object,
    *,
    fps: int = 30,
    subwindow: tuple[float, float] | None = None,
    intervals: int | None = None,
    is_rokoko: bool | None = None,
    unyaw: bool = False,
    in_place: bool = False,
    close_seam: bool = False,
    seam_blend_frames: int = 4,
    first_contact: int | None = None,
    mirror_x: bool = False,
) -> list[PoseSample]:
    """Import Mixamo FBX, Rokoko *_mixamo.fbx, or Ajian Motion BVH/preset, calibrate 3-axis rest, and resample."""
    if not isinstance(source, tuple):
        src_str = str(source).strip()
        if (
            src_str.lower().endswith(".bvh")
            or src_str.lower().startswith("ajian:")
            or (not src_str.lower().endswith(".fbx") and not Path(src_str).is_file())
        ):
            return load_ajian_take(
                source,
                target_rig,
                fps=fps,
                subwindow=subwindow,
                intervals=intervals,
                unyaw=unyaw,
                in_place=in_place,
                close_seam=close_seam,
                seam_blend_frames=seam_blend_frames,
                first_contact=first_contact,
                mirror_x=mirror_x,
            )

    scene = bpy.context.scene
    prev_fps, prev_base = scene.render.fps, scene.render.fps_base

    temp_fbx: Path | None = None
    if isinstance(source, tuple):
        archive_path, entry_name = Path(source[0]), source[1]
        scratch_dir = Path(tempfile.gettempdir())
        fd_path = scratch_dir / f"djinns_take_{abs(hash((str(archive_path), entry_name))) & 0xFFFFFFFF}.fbx"
        with ZipFile(archive_path) as zf:
            fd_path.write_bytes(zf.read(entry_name))
        fbx_path = fd_path
        temp_fbx = fd_path
    else:
        fbx_path = Path(source)

    if is_rokoko is None:
        is_rokoko = "rokoko" in str(fbx_path).lower() or fbx_path.name.endswith("_mixamo.fbx")

    import_scale = 1.0 if is_rokoko else 100.0

    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    try:
        bpy.ops.import_scene.fbx(filepath=str(fbx_path), global_scale=import_scale)
        imported = set(bpy.data.objects) - before_objs
        armatures = [o for o in imported if o.type == "ARMATURE"]
        if not armatures:
            raise RuntimeError(f"No armature in FBX: {fbx_path}")
        donor = armatures[0]
        if donor.animation_data is None or donor.animation_data.action is None:
            raise RuntimeError(f"No animation action in FBX: {fbx_path}")

        action = donor.animation_data.action
        raw_start, raw_end = action.frame_range
        donor_rate = scene.render.fps / scene.render.fps_base

        default_start = max(2.0, raw_start + 1.0) if is_rokoko else raw_start
        start_f = float(subwindow[0]) if subwindow is not None else default_start
        end_f = float(subwindow[1]) if subwindow is not None else float(raw_end)
        if is_rokoko and start_f < 2.0:
            start_f = 2.0
        if end_f <= start_f:
            raise ValueError(f"Invalid frame window ({start_f}, {end_f}) for {fbx_path}")

        if intervals is None:
            intervals = max(2, round((end_f - start_f) * fps / donor_rate))

        donor_rest = rest_rotations(donor)
        target_rest = rest_rotations(target_rig)
        calibrated = calibrate_3axis_rest(target_rig, donor)

        shared = [b for b in target_rest if b in donor_rest and b.startswith("mixamorig:")]
        deltas = {b: donor_rest[b].inverted() @ calibrated[b] for b in shared}

        target_hip_z = max(0.45, target_rig.data.bones[HIPS].head_local.z)
        donor_rest_hip_z = (donor.matrix_world @ donor.data.bones[HIPS].head_local).z
        if donor_rest_hip_z < 0.05:
            donor_rest_hip_z = target_hip_z
        hip_scale = target_hip_z / donor_rest_hip_z

        hips_pb = donor.pose.bones[HIPS]
        s_whole = math.floor(start_f)
        scene.frame_set(s_whole, subframe=start_f - s_whole)
        origin_world = (donor.matrix_world @ hips_pb.head).copy()
        support_z = (origin_world.z - donor_rest_hip_z) * hip_scale

        yaw_undo = Quaternion()
        if unyaw:
            fwd = donor.matrix_world.to_3x3() @ hips_pb.matrix.to_3x3().col[2]
            yaw_rad = math.atan2(fwd.x, -fwd.y)
            yaw_undo = Quaternion(Vector((0.0, 0.0, 1.0)), -yaw_rad)

        samples: list[PoseSample] = []
        for idx in range(intervals + 1):
            t_donor = min(end_f, start_f + (end_f - start_f) * (idx / intervals))
            w_frame = math.floor(t_donor)
            scene.frame_set(w_frame, subframe=t_donor - w_frame)
            d_pose = pose_rotations(donor)

            rots: dict[str, Quaternion] = {}
            for bname, t_q in target_rest.items():
                if bname in deltas:
                    rots[bname] = yaw_undo @ (d_pose[bname] @ deltas[bname])
                else:
                    rots[bname] = t_q.copy()

            raw_disp = (donor.matrix_world @ hips_pb.head - origin_world) * hip_scale
            travel = yaw_undo @ raw_disp
            travel.z += support_z

            if mirror_x:
                rots = _mirror_pose_rotations(rots, target_rest)
                travel.x = -travel.x

            samples.append(PoseSample(rots, travel))
    finally:
        for o in set(bpy.data.objects) - before_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        for act in set(bpy.data.actions) - before_acts:
            bpy.data.actions.remove(act)
        if temp_fbx is not None:
            temp_fbx.unlink(missing_ok=True)
        scene.render.fps = prev_fps
        scene.render.fps_base = prev_base

    if in_place:
        total_disp = samples[-1].travel - samples[0].travel
        horiz = Vector((total_disp.x, total_disp.y, 0.0))
        n_int = len(samples) - 1
        for i, s in enumerate(samples):
            s.travel -= horiz * (i / n_int)

    if first_contact is not None and 0 < first_contact < len(samples) - 1:
        cycle = samples[first_contact:-1] + samples[:first_contact]
        samples = cycle + [cycle[0].copy()]
    elif close_seam and len(samples) > seam_blend_frames + 2:
        samples = close_loop_seam(samples, blend_frames=seam_blend_frames)

    return samples


def _mirror_pose_rotations(
    rots: dict[str, Quaternion],
    target_rest: dict[str, Quaternion],
) -> dict[str, Quaternion]:
    """Mirror Mixamo pose across the sagittal X=0 plane (swapping Left <-> Right)."""
    out: dict[str, Quaternion] = {}
    for bname, t_q in target_rest.items():
        if "Left" in bname:
            src_name = bname.replace("Left", "Right")
        elif "Right" in bname:
            src_name = bname.replace("Right", "Left")
        elif bname.endswith(".L"):
            src_name = bname[:-2] + ".R"
        elif bname.endswith(".R"):
            src_name = bname[:-2] + ".L"
        else:
            src_name = bname

        src_pose = rots.get(src_name)
        src_rest = target_rest.get(src_name)
        if src_pose is None or src_rest is None:
            out[bname] = t_q.copy()
            continue
        delta = src_pose @ src_rest.inverted()
        mirrored_delta = Quaternion((delta.w, delta.x, -delta.y, -delta.z))
        out[bname] = mirrored_delta @ t_q
    return out


def close_loop_seam(samples: list[PoseSample], blend_frames: int = 5) -> list[PoseSample]:
    """Smoothly close a cyclic animation so frame[-1] == frame[0] with C1 continuity."""
    n = len(samples)
    if n < 4:
        return samples
    out = [s.copy() for s in samples]
    span = min(blend_frames, max(2, n // 4))
    first = out[0].copy()
    for k in range(1, span + 1):
        idx = n - 1 - span + k
        w = ease(k / float(span))
        out[idx] = out[idx].blend(first, w)
    out[-1] = out[0].copy()
    return out


# ---------------------------------------------------------------------------
# 5. 2-Bone Limb IK, Temporal Pelvis Smoothing & Foot-Lock IK
# ---------------------------------------------------------------------------

def aim_bone(bone: bpy.types.PoseBone, target_point: Vector) -> None:
    direction = bone.tail - bone.head
    diff = target_point - bone.head
    if direction.length_squared < 1e-10 or diff.length_squared < 1e-10:
        return
    rot = direction.rotation_difference(diff)
    set_pose_bone_orientation(bone, rot @ bone.matrix.to_quaternion())


def set_pose_bone_orientation(bone: bpy.types.PoseBone, arm_quat: Quaternion) -> None:
    transform = arm_quat.to_matrix().to_4x4()
    transform.translation = bone.head.copy()
    bone.matrix = transform
    bpy.context.view_layer.update()


def solve_two_bone_ik(
    upper: bpy.types.PoseBone,
    lower: bpy.types.PoseBone,
    target: Vector,
    pole_vector: Vector,
) -> None:
    start = upper.head.copy()
    offset = target - start
    raw_len = offset.length
    if raw_len < 1e-5:
        return
    direction = offset / raw_len
    max_reach = upper.length + lower.length - 0.0004
    min_reach = abs(upper.length - lower.length) + 0.004
    reach = max(min_reach, min(raw_len, max_reach))
    along = (upper.length ** 2 - lower.length ** 2 + reach ** 2) / (2.0 * reach)
    height = math.sqrt(max(0.0, upper.length ** 2 - along ** 2))
    bend = pole_vector - direction * pole_vector.dot(direction)
    if bend.length_squared < 1e-8:
        bend = Vector((0.0, -1.0, 0.0)) - direction * (-direction.y)
    bend.normalize()
    aim_bone(upper, start + direction * along + bend * height)
    aim_bone(lower, start + direction * reach)


def find_sole_vertices(body: bpy.types.Object, rig: bpy.types.Object) -> dict[str, tuple[int, ...]]:
    """Find weighted left and right sole vertex indices near z = 0 in rest pose."""
    soles: dict[str, tuple[int, ...]] = {}
    for _, side, sign in SIDES:
        foot_vgs = {
            vg.index for name in (mixamo(f"{side}Foot"), mixamo(f"{side}ToeBase"))
            if (vg := body.vertex_groups.get(name)) is not None
        }
        indices = []
        for v in body.data.vertices:
            if v.co.z < 0.048 and v.co.x * sign > 0.04:
                if not foot_vgs or sum(g.weight for g in v.groups if g.group in foot_vgs) >= 0.15:
                    indices.append(v.index)
        if not indices:
            indices = [v.index for v in body.data.vertices if v.co.z < 0.050 and v.co.x * sign > 0.02]
        soles[side] = tuple(indices)
    return soles


def measure_sole_floor(body: bpy.types.Object, indices: tuple[int, ...]) -> float:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = body.evaluated_get(depsgraph)
    mw = evaluated.matrix_world
    verts = evaluated.data.vertices
    return min((mw @ verts[i].co).z for i in indices)


def _gaussian_smooth_1d(values: list[float], sigma: float = 1.6, cyclic: bool = False) -> list[float]:
    n = len(values)
    if n <= 2 or sigma <= 0.05:
        return list(values)
    radius = max(1, int(math.ceil(sigma * 2.5)))
    weights = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-radius, radius + 1)]
    w_sum = sum(weights)
    weights = [w / w_sum for w in weights]

    if cyclic and n > 3:
        core = values[:-1]
        m = len(core)
        out_core = []
        for i in range(m):
            acc = 0.0
            for k, w in zip(range(-radius, radius + 1), weights):
                acc += core[(i + k) % m] * w
            out_core.append(acc)
        return out_core + [out_core[0]]

    out = []
    for i in range(n):
        acc = 0.0
        for k, w in zip(range(-radius, radius + 1), weights):
            j = max(0, min(n - 1, i + k))
            acc += values[j] * w
        out.append(acc)
    return out


def stabilize_pelvis_and_feet(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    samples: list[PoseSample],
    soles: dict[str, tuple[int, ...]],
    *,
    cyclic: bool = False,
    lock_stationary_feet: bool = False,
    floor_clearance: float = 0.002,
    sigma: float = 1.6,
    allow_airborne: bool = False,
) -> list[PoseSample]:
    """Smooth vertical Hips trajectory (no frame-by-frame min-vertex jitter) + optional Foot-Lock IK."""
    all_soles = (*soles["Left"], *soles["Right"])
    raw_floors: list[float] = []
    left_ankles: list[Vector] = []
    right_ankles: list[Vector] = []

    for s in samples:
        apply_pose(rig, s)
        raw_floors.append(measure_sole_floor(body, all_soles))
        left_ankles.append(rig.pose.bones[mixamo("LeftFoot")].head.copy())
        right_ankles.append(rig.pose.bones[mixamo("RightFoot")].head.copy())

    if allow_airborne:
        raw_dz = [max(0.0, floor_clearance - f) for f in raw_floors]
    else:
        raw_dz = [floor_clearance - f for f in raw_floors]

    smooth_dz = _gaussian_smooth_1d(raw_dz, sigma=sigma, cyclic=cyclic)

    anchor_l = sum(left_ankles, Vector()) / len(left_ankles) if lock_stationary_feet else None
    anchor_r = sum(right_ankles, Vector()) / len(right_ankles) if lock_stationary_feet else None

    stabilized: list[PoseSample] = []
    for idx, s in enumerate(samples):
        adjusted = s.copy()
        adjusted.travel.z += smooth_dz[idx]
        apply_pose(rig, adjusted)

        if lock_stationary_feet and anchor_l is not None and anchor_r is not None:
            for side, anchor in (("Left", anchor_l), ("Right", anchor_r)):
                thigh = rig.pose.bones[mixamo(f"{side}UpLeg")]
                shin = rig.pose.bones[mixamo(f"{side}Leg")]
                foot = rig.pose.bones[mixamo(f"{side}Foot")]
                cur_ankle = foot.head.copy()
                if (Vector((cur_ankle.x - anchor.x, cur_ankle.y - anchor.y, 0.0))).length < 0.11:
                    foot_rot = foot.matrix.to_quaternion()
                    pole = shin.head - thigh.head
                    if pole.length_squared < 1e-6 or pole.y > -0.02:
                        pole = Vector((0.08 if side == "Left" else -0.08, -1.0, 0.0))
                    goal = Vector((anchor.x, anchor.y, max(anchor.z - 0.004, min(anchor.z + 0.014, cur_ankle.z))))
                    solve_two_bone_ik(thigh, shin, goal, pole)
                    set_pose_bone_orientation(foot, foot_rot)

        actual_floor = measure_sole_floor(body, all_soles)
        if actual_floor < 0.001:
            hips_pb = rig.pose.bones[HIPS]
            lift = 0.0012 - actual_floor
            hips_pb.location += hips_pb.bone.matrix_local.to_quaternion().inverted() @ Vector((0.0, 0.0, lift))
            bpy.context.view_layer.update()

        stabilized.append(capture_current_pose(rig))

    if cyclic and len(stabilized) >= 2:
        stabilized[-1] = stabilized[0].copy()

    return stabilized


# ---------------------------------------------------------------------------
# 6. Blender 5.3 Slotted-Action NLA Baker, Export & Reimport Validator
# ---------------------------------------------------------------------------

def clear_all_nla_and_actions(rig: bpy.types.Object) -> None:
    if rig.animation_data is not None:
        rig.animation_data.action = None
        for track in reversed(list(rig.animation_data.nla_tracks)):
            rig.animation_data.nla_tracks.remove(track)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)


def bake_poses_to_nla(
    rig: bpy.types.Object,
    name: str,
    samples: list[PoseSample],
    *,
    is_cassim: bool = False,
    is_riding: bool = False,
    cyclic: bool = False,
    frame_step: int = 1,
    post_pose_callback=None,
) -> bpy.types.Action:
    """Bake PoseSamples to a Blender 5.3 slotted action, push to NLA, and apply twist & 4-bone coat."""
    anim = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    anim.action = action

    coat_seq: list[dict[str, Quaternion]] = []
    if is_cassim and all(b in rig.pose.bones for b in COAT_4_BONES):
        raw_coat: list[dict[str, Quaternion]] = []
        for index, sample in enumerate(samples):
            apply_pose(rig, sample)
            if post_pose_callback is not None:
                post_pose_callback(index, len(samples) - 1)
            raw_coat.append(compute_cassim_coat_rotations(rig, is_riding=is_riding))
        n_s = len(raw_coat)
        for i in range(n_s):
            prev_i = (i - 1) % (n_s - 1) if (cyclic and n_s > 2) else max(0, i - 1)
            next_i = (i + 1) % (n_s - 1) if (cyclic and n_s > 2) else min(n_s - 1, i + 1)
            smoothed: dict[str, Quaternion] = {}
            for cname in COAT_4_BONES:
                q_mid = raw_coat[prev_i][cname].slerp(raw_coat[next_i][cname], 0.5)
                smoothed[cname] = raw_coat[i][cname].slerp(q_mid, 0.38)
            coat_seq.append(smoothed)
        if cyclic and len(coat_seq) >= 2:
            coat_seq[-1] = {k: v.copy() for k, v in coat_seq[0].items()}

    previous_quats: dict[str, Quaternion] = {}
    for index, sample in enumerate(samples):
        frame = index * frame_step + 1
        bpy.context.scene.frame_set(frame)
        apply_pose(rig, sample)
        if post_pose_callback is not None:
            post_pose_callback(index, len(samples) - 1)
        if coat_seq:
            for cname, cq in coat_seq[index].items():
                set_pose_bone_armature_quat(rig.pose.bones[cname], cq)
            bpy.context.view_layer.update()
        apply_forearm_twist(rig, ratio=0.50)

        for bone in rig.pose.bones:
            bone.rotation_mode = "QUATERNION"
            rot = bone.rotation_quaternion.copy()
            if bone.name in previous_quats:
                rot.make_compatible(previous_quats[bone.name])
            previous_quats[bone.name] = rot
            bone.rotation_quaternion = rot
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
        rig.pose.bones[HIPS].keyframe_insert("location", frame=frame, group=HIPS)

    slot = anim.action_slot
    channelbag = action.layers[0].strips[0].channelbag(slot)
    for curve in channelbag.fcurves:
        for kp in curve.keyframe_points:
            kp.interpolation = "LINEAR"

    anim.action = None
    track = anim.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, action)
    strip.action_slot = slot
    track.mute = True
    return action


def clone_nla_alias(rig: bpy.types.Object, source_track_name: str, alias_name: str) -> None:
    """Create a distinct NLA track alias referencing a duplicated Action for legacy engine names."""
    anim = rig.animation_data
    src_track = anim.nla_tracks.get(source_track_name)
    if src_track is None or not src_track.strips:
        raise KeyError(f"Missing source NLA track {source_track_name!r} for alias {alias_name!r}")
    src_strip = src_track.strips[0]
    dup_action = src_strip.action.copy()
    dup_action.name = alias_name
    dup_action.use_fake_user = True
    slot = dup_action.slots[0] if dup_action.slots else src_strip.action_slot
    track = anim.nla_tracks.new()
    track.name = alias_name
    strip = track.strips.new(alias_name, round(src_strip.frame_start), dup_action)
    strip.action_slot = slot
    track.mute = True


def export_character_rig_and_blend(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    props: tuple[bpy.types.Object, ...],
    *,
    blend_path: Path,
    glb_path: Path,
    default_track: str = "Idle",
    hide_props_in_blend: tuple[bpy.types.Object, ...] = (),
) -> None:
    """Export active character GLB to public/models/ and save editable .blend in sources/3d/."""
    scene = bpy.context.scene
    for obj in (rig, body, *props, *rig.children):
        obj.hide_set(False)
    for track in rig.animation_data.nla_tracks:
        track.mute = False

    scene.frame_set(1)
    glb_path = Path(glb_path).resolve()
    glb_path.parent.mkdir(parents=True, exist_ok=True)
    result = export_cel_gltf(
        body,
        props=props,
        filepath=str(glb_path),
        export_format="GLB",
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
        export_def_bones=True,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"glTF export failed for {glb_path}: {result}")

    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != default_track
    for p in hide_props_in_blend:
        p.hide_set(True)
    scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    blend_path = Path(blend_path).resolve()
    blend_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)


def verify_reimported_glb(
    glb_path: Path,
    *,
    expected_bones: int,
    required_clips: tuple[str, ...],
    required_objects: tuple[str, ...] = (),
    max_size_mb: float = 14.0,
) -> dict:
    """Re-import exported GLB in a clean Blender factory scene and assert structure, morphs, PBR, and clips."""
    glb_path = Path(glb_path).resolve()
    size_mb = glb_path.stat().st_size / (1024 * 1024)
    if size_mb > max_size_mb:
        raise RuntimeError(f"{glb_path.name} is {size_mb:.2f} MB (> {max_size_mb} MB budget)")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))

    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if len(armatures) != 1:
        raise RuntimeError(f"{glb_path.name}: expected 1 armature, found {len(armatures)}")
    rig = armatures[0]
    bone_count = len(rig.data.bones)
    if bone_count != expected_bones:
        raise RuntimeError(f"{glb_path.name}: expected {expected_bones} bones, got {bone_count}")

    skinned = [o for o in bpy.data.objects if o.type == "MESH" and o.find_armature() == rig]
    main_mesh = max(skinned, key=lambda o: len(o.data.vertices))
    sk_blocks = [kb.name for kb in main_mesh.data.shape_keys.key_blocks] if main_mesh.data.shape_keys else []
    for sk in SHAPE_KEY_NAMES:
        if sk not in sk_blocks:
            raise RuntimeError(f"{glb_path.name}: missing facial shape key {sk!r} (found {sk_blocks})")

    mat = main_mesh.data.materials[0]
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    for sock in ("Base Color", "Roughness", "Metallic", "Normal"):
        if bsdf is None or not bsdf.inputs[sock].links:
            raise RuntimeError(f"{glb_path.name}: missing PBR link on {sock!r} in {mat.name}")
    oversized = [(img.name, tuple(img.size)) for img in bpy.data.images if max(img.size[0], img.size[1]) > 1024]
    if oversized:
        raise RuntimeError(f"{glb_path.name}: textures exceed 1024px: {oversized}")

    action_names = {a.name for a in bpy.data.actions}
    if rig.animation_data:
        action_names |= {t.name for t in rig.animation_data.nla_tracks}
    missing_clips = [c for c in required_clips if c not in action_names]
    if missing_clips:
        raise RuntimeError(f"{glb_path.name}: missing required clips {missing_clips}")

    obj_names = {o.name for o in bpy.data.objects}
    missing_objs = [o for o in required_objects if o not in obj_names]
    if missing_objs:
        raise RuntimeError(f"{glb_path.name}: missing required objects {missing_objs}")

    summary = {
        "file": glb_path.name,
        "size_mb": round(size_mb, 2),
        "bones": bone_count,
        "shape_keys": [k for k in sk_blocks if k != "Basis"],
        "clips_count": len(action_names),
        "images": [(img.name, tuple(img.size)) for img in bpy.data.images],
    }
    print(f"[verify_reimported_glb] OK {summary}", flush=True)
    return summary


# ---------------------------------------------------------------------------
# 7. Shared Mocap Motion Builders (Transitions, LeapBack, Dodge, Defeat, Ride)
# ---------------------------------------------------------------------------

def sample_sequence(samples: list[PoseSample], phase: float) -> PoseSample:
    """Sample a PoseSample list at normalized phase in [0, 1]."""
    p = max(0.0, min(1.0, phase))
    pos = p * (len(samples) - 1)
    idx = min(int(math.floor(pos)), len(samples) - 2)
    return samples[idx].blend(samples[idx + 1], pos - idx)


def apply_finger_grip(
    samples: list[PoseSample],
    grip_ref: PoseSample,
    sides: tuple[str, ...] = ("Left", "Right"),
) -> list[PoseSample]:
    """Transfer gripped finger rotations relative to each Hand bone from grip_ref onto samples."""
    out: list[PoseSample] = []
    for s in samples:
        copy = s.copy()
        for side in sides:
            hand = mixamo(f"{side}Hand")
            if hand not in copy.rotations or hand not in grip_ref.rotations:
                continue
            hand_delta = copy.rotations[hand] @ grip_ref.rotations[hand].inverted()
            for bname in list(copy.rotations.keys()):
                if bname.startswith(hand) and bname != hand and bname in grip_ref.rotations:
                    copy.rotations[bname] = hand_delta @ grip_ref.rotations[bname]
        out.append(copy)
    return out


def _palm_axes(rig, side, sign):
    # Mirror the hinge between hands, independent of the imported bone rolls.
    def joint(name):
        return rig.data.bones[mixamo(f"{side}Hand{name}")].head_local

    hinge = (joint("Pinky1") - joint("Index1")).normalized() * sign
    inward = hinge.cross(joint("Middle1") - joint("")).normalized()
    return hinge, inward.cross(hinge).normalized(), inward


def seat_handle(rig, prop, side, depth, offset=0.0):
    """Place the shaft behind the knuckles without changing its striking axis."""
    sign = next(sign for _, name, sign in SIDES if name == side)
    hinge, forward, inward = _palm_axes(rig, side, sign)
    bones = rig.data.bones
    center = bones[mixamo(side + "HandIndex1")].head_local.lerp(
        bones[mixamo(side + "HandPinky1")].head_local, 0.5)
    pose_position = rig.data.pose_position
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    world = prop.matrix_world.copy()
    world.translation = rig.matrix_world @ (center - forward * 0.009 + inward * depth + hinge * offset)
    prop.matrix_world = world
    bpy.context.view_layer.update()
    rig.data.pose_position = pose_position
    bpy.context.view_layer.update()


def _pose_digits(rig, base_pose, sides, *, weapon=False, curl_rad=0.22):
    pose = base_pose.copy()
    for _, side, sign in SIDES:
        if side not in sides:
            continue
        hinge, forward, inward = _palm_axes(rig, side, sign)
        hand = rig.data.bones[mixamo(side + "Hand")]
        hand_delta = pose.rotations[hand.name] @ hand.matrix_local.to_quaternion().inverted()
        # Absolute segment directions in degrees from the palm plane. The
        # calame is slimmer than a sword and the axe shaft is thicker.
        if side == "Left":
            grip = (72, 152, 211)
        elif rig.name == "Al Ras Axe Mixamo Rig":
            grip = (42, 105, 158)
        else:
            grip = (56, 125, 183)
        for index, digit in enumerate(("Index", "Middle", "Ring", "Pinky")):
            for segment, relaxed in enumerate((0.7, 1.8, 2.8), 1):
                bone = rig.data.bones[mixamo(f"{side}Hand{digit}{segment}")]
                direction = bone.tail_local - bone.head_local
                rest = math.atan2(direction.dot(inward), direction.dot(forward))
                angle = math.radians(grip[segment - 1]) if weapon else curl_rad * (relaxed + 0.22 * index)
                pose.rotations[bone.name] = hand_delta @ Quaternion(hinge, angle - rest) @ bone.matrix_local.to_quaternion()
        for segment, degrees in enumerate((8, 22, 42), 1):
            bone = rig.data.bones[mixamo(f"{side}HandThumb{segment}")]
            turn = sign * math.radians(degrees) if weapon else 0.0
            pose.rotations[bone.name] = hand_delta @ Quaternion(forward, turn) @ bone.matrix_local.to_quaternion()
    return pose


def make_relaxed_hand_pose(rig, base_pose, curl_rad=0.22):
    return _pose_digits(rig, base_pose, ("Left", "Right"), curl_rad=curl_rad)


def make_weapon_grip_pose(rig, base_pose, sides=("Right",)):
    return _pose_digits(rig, base_pose, sides, weapon=True)


def make_thumbs_up_hand_pose(rig, base_pose, sides=("Right",)):
    """Curl Index/Middle/Ring/Pinky cleanly into a fist and extend Thumb straight out."""
    pose = base_pose.copy()
    for _, side, sign in SIDES:
        if side not in sides:
            continue
        hinge, forward, inward = _palm_axes(rig, side, sign)
        thumb_side = -hinge * sign
        hand = rig.data.bones[mixamo(side + "Hand")]
        hand_delta = pose.rotations[hand.name] @ hand.matrix_local.to_quaternion().inverted()
        fist = (76, 152, 212)
        for digit in ("Index", "Middle", "Ring", "Pinky"):
            for segment in (1, 2, 3):
                bone = rig.data.bones[mixamo(f"{side}Hand{digit}{segment}")]
                direction = bone.tail_local - bone.head_local
                rest = math.atan2(direction.dot(inward), direction.dot(forward))
                angle = math.radians(fist[segment - 1])
                pose.rotations[bone.name] = hand_delta @ Quaternion(hinge, angle - rest) @ bone.matrix_local.to_quaternion()
        desired_thumb = (thumb_side * 0.94 + forward * 0.28 - inward * 0.14).normalized()
        for segment, slight in ((1, 0.0), (2, 0.04), (3, 0.08)):
            bone = rig.data.bones[mixamo(f"{side}HandThumb{segment}")]
            rest_dir = (bone.tail_local - bone.head_local).normalized()
            goal = (desired_thumb - inward * slight).normalized()
            dq = rest_dir.rotation_difference(goal)
            pose.rotations[bone.name] = hand_delta @ dq @ bone.matrix_local.to_quaternion()
    return pose


def build_start_transition(idle_pose: PoseSample, cycle: list[PoseSample], intervals: int = 16) -> list[PoseSample]:
    """Blend smoothly from stationary idle_pose into the first stride of cycle."""
    out: list[PoseSample] = []
    for i in range(intervals + 1):
        p = i / float(intervals)
        w = ease(p)
        target = sample_sequence(cycle, (p * 0.55) % 1.0)
        out.append(idle_pose.blend(target, w))
    return out


def build_stop_transition(cycle: list[PoseSample], idle_pose: PoseSample, intervals: int = 18) -> list[PoseSample]:
    """Decelerate smoothly from cycle into stationary idle_pose."""
    out: list[PoseSample] = []
    for i in range(intervals + 1):
        p = i / float(intervals)
        w = ease(p)
        src = sample_sequence(cycle, (0.45 + p * 0.55) % 1.0)
        out.append(src.blend(idle_pose, w))
    return out


def build_leap_back(
    guard_pose: PoseSample,
    jump_take: list[PoseSample],
    intervals: int = 24,
) -> list[PoseSample]:
    """Dynamic backward disengage hop with anticipation crouch, crisp airborne arc, and cushioned landing."""
    out: list[PoseSample] = []
    for i in range(intervals + 1):
        p = i / float(intervals)
        # Blend mocap jump body energy cleanly inside guard stance
        env = ease(p / 0.16) * ease((1.0 - p) / 0.24)
        src = sample_sequence(jump_take, p)
        pose = guard_pose.blend(src, 0.72 * env)
        # Keep in-place horizontally (engine moves root), add crisp crouch -> hop -> land vertical arc
        crouch = -0.085 * math.sin(math.pi * min(1.0, p / 0.25)) if p < 0.25 else 0.0
        air = 0.175 * (math.sin(math.pi * (p - 0.22) / 0.54) ** 1.25) if 0.22 <= p <= 0.76 else 0.0
        land = -0.075 * math.sin(math.pi * (p - 0.72) / 0.28) if p > 0.72 else 0.0
        pose.travel = Vector((
            guard_pose.travel.x,
            guard_pose.travel.y,
            guard_pose.travel.z + crouch + air + land,
        ))
        out.append(pose)
    out[0] = guard_pose.copy()
    out[-1] = guard_pose.copy()
    return out


def build_lateral_dodge(
    guard_pose: PoseSample,
    strafe_take: list[PoseSample],
    intervals: int = 20,
    lateral_distance: float = 0.28,
) -> list[PoseSample]:
    """True lateral sidestep evade with weight transfer, planted outer boot, and return to guard."""
    out: list[PoseSample] = []
    for i in range(intervals + 1):
        p = i / float(intervals)
        env = ease(p / 0.22) * ease((1.0 - p) / 0.30)
        src = sample_sequence(strafe_take, (p * 0.75) % 1.0)
        pose = guard_pose.blend(src, 0.78 * env)
        shift = math.sin(math.pi * p) ** 1.15
        pose.travel = Vector((
            guard_pose.travel.x + lateral_distance * shift,
            guard_pose.travel.y + 0.06 * shift,
            guard_pose.travel.z - 0.055 * shift,
        ))
        out.append(pose)
    out[0] = guard_pose.copy()
    out[-1] = guard_pose.copy()
    return out


def build_seated_ride(
    rig: bpy.types.Object,
    base_pose: PoseSample,
    *,
    mode: str = "idle",
    intervals: int = 40,
    saddle_offset_z: float | None = None,
) -> list[PoseSample]:
    """Co-animated dromedary riding loops (idle/trot/gallop/wounded) matched to bala-camel.glb."""
    hips_z = rig.data.bones[HIPS].head_local.z
    if saddle_offset_z is None:
        saddle_offset_z = 0.075 - hips_z
    rest = rest_rotations(rig)
    x_ax, y_ax, z_ax = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))

    def _rot(deg_x: float, deg_y: float, deg_z: float) -> Quaternion:
        return (
            Quaternion(z_ax, math.radians(deg_z))
            @ Quaternion(y_ax, math.radians(deg_y))
            @ Quaternion(x_ax, math.radians(deg_x))
        )

    samples: list[PoseSample] = []
    for i in range(intervals + 1):
        phase = (i % intervals) / float(intervals)
        cyc = phase * math.tau
        if mode == "gallop":
            bounce_z = 0.032 * math.sin(cyc)
            pitch_spine = 14.0 + 7.5 * math.cos(cyc)
            pitch_chest = 6.0 - 4.0 * math.cos(cyc)
            pitch_head = -12.0 - 3.0 * math.cos(cyc)
            sway_y = 2.0 * math.sin(cyc)
        elif mode == "trot":
            bounce_z = 0.022 * math.sin(cyc * 2.0)
            pitch_spine = 6.0 + 4.5 * math.cos(cyc * 2.0)
            pitch_chest = 4.0 - 2.5 * math.cos(cyc * 2.0)
            pitch_head = -6.0 - 2.0 * math.cos(cyc * 2.0)
            sway_y = 3.2 * math.sin(cyc)
        elif mode == "wounded":
            bounce_z = 0.012 * math.sin(cyc)
            pitch_spine = 18.0 + 3.0 * math.sin(cyc)
            pitch_chest = 12.0 + 2.5 * math.sin(cyc)
            pitch_head = 10.0 + 2.0 * math.cos(cyc)
            sway_y = 2.8 * math.sin(cyc)
        else:  # idle
            bounce_z = 0.008 * math.sin(cyc)
            pitch_spine = 3.5 + 1.8 * math.sin(cyc)
            pitch_chest = 3.0 + 1.2 * math.sin(cyc)
            pitch_head = -3.0 - 1.2 * math.sin(cyc)
            sway_y = 1.4 * math.sin(cyc)

        rots = {k: v.copy() for k, v in base_pose.rotations.items()}
        overrides = {
            HIPS: _rot(3.0, sway_y * 0.4, 0.0),
            mixamo("Spine"): _rot(pitch_spine * 0.55, -sway_y * 0.3, 0.0),
            mixamo("Spine1"): _rot(pitch_spine * 0.45, -sway_y * 0.2, 0.0),
            mixamo("Spine2"): _rot(pitch_chest, 0.0, 0.0),
            mixamo("Neck"): _rot(pitch_head * 0.4, 0.0, 0.0),
            mixamo("Head"): _rot(pitch_head * 0.6, 0.0, 0.0),
            mixamo("LeftUpLeg"): _rot(-58.0, -27.0, 12.0),
            mixamo("RightUpLeg"): _rot(-58.0, 27.0, -12.0),
            mixamo("LeftLeg"): _rot(66.0, 0.0, 0.0),
            mixamo("RightLeg"): _rot(66.0, 0.0, 0.0),
            mixamo("LeftFoot"): _rot(-14.0, 0.0, 0.0),
            mixamo("RightFoot"): _rot(-14.0, 0.0, 0.0),
            mixamo("LeftArm"): _rot(-34.0, 16.0, -6.0),
            mixamo("RightArm"): _rot(-34.0, -16.0, 6.0),
            mixamo("LeftForeArm"): _rot(-44.0, 4.0, -6.0),
            mixamo("RightForeArm"): _rot(-44.0, -4.0, 6.0),
        }
        for bname, delta_q in overrides.items():
            if bname in rest:
                rots[bname] = delta_q @ rest[bname]
        samples.append(PoseSample(rots, Vector((0.0, 0.04, saddle_offset_z + bounce_z))))

    samples[-1] = samples[0].copy()
    return samples


def build_mount_camel(
    rig: bpy.types.Object,
    idle_pose: PoseSample,
    ride_pose: PoseSample,
    intervals: int = 42,
    *,
    dismount: bool = False,
) -> list[PoseSample]:
    """Fluid stirrup step + right-leg swing over saddle cantle into seated RideIdle (or reverse dismount)."""
    rest = rest_rotations(rig)
    x_ax, y_ax = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0))

    samples: list[PoseSample] = []
    for i in range(intervals + 1):
        p = 1.0 - (i / float(intervals)) if dismount else (i / float(intervals))
        # Phase 0..0.30: gather & step left foot into stirrup
        # Phase 0.30..0.75: push up & swing right leg cleanly out/over cantle
        # Phase 0.75..1.00: settle weight into saddle
        seat_w = ease((p - 0.18) / 0.68)
        swing_arc = math.sin(math.pi * max(0.0, min(1.0, (p - 0.28) / 0.52)))
        pose = idle_pose.blend(ride_pose, seat_w)
        # Right leg swings wide/high to clear camel back without clipping
        r_thigh = mixamo("RightUpLeg")
        r_shin = mixamo("RightLeg")
        if r_thigh in pose.rotations and swing_arc > 1e-4:
            clear_q = Quaternion(y_ax, math.radians(48.0 * swing_arc)) @ Quaternion(x_ax, math.radians(26.0 * swing_arc))
            pose.rotations[r_thigh] = clear_q @ pose.rotations[r_thigh]
        if r_shin in pose.rotations and swing_arc > 1e-4:
            pose.rotations[r_shin] = Quaternion(x_ax, math.radians(-28.0 * swing_arc)) @ pose.rotations[r_shin]
        # Subtle upward vault crest over saddle before settling
        pose.travel.z += 0.16 * (swing_arc ** 1.3)
        samples.append(pose)
    return samples


def build_kneel_defeat(
    rig: bpy.types.Object,
    body: bpy.types.Object,
    soles: dict[str, tuple[int, ...]],
    guard_pose: PoseSample,
    death_take: list[PoseSample],
    intervals: int = 36,
) -> tuple[list[PoseSample], list[PoseSample]]:
    """Build Defeat (mocap stagger settling onto right knee & planted left boot) + DefeatLoop."""
    rest = rest_rotations(rig)
    x_ax, y_ax, z_ax = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))

    def _rot(dx: float, dy: float, dz: float) -> Quaternion:
        return Quaternion(z_ax, math.radians(dz)) @ Quaternion(y_ax, math.radians(dy)) @ Quaternion(x_ax, math.radians(dx))

    # Construct anatomical one-knee defeated end pose (right knee down ~0.07m, left boot planted forward)
    hips_h = rig.data.bones[HIPS].head_local.z
    kneel_rots = {k: v.copy() for k, v in guard_pose.rotations.items()}
    kneel_overrides = {
        HIPS: _rot(6.0, -3.0, -4.0),
        mixamo("Spine"): _rot(16.0, 2.0, 4.0),
        mixamo("Spine1"): _rot(12.0, 1.0, 2.0),
        mixamo("Spine2"): _rot(10.0, -2.0, -4.0),
        mixamo("Neck"): _rot(10.0, 0.0, 0.0),
        mixamo("Head"): _rot(14.0, -3.0, 4.0),
        mixamo("LeftUpLeg"): _rot(-82.0, -6.0, 4.0),
        mixamo("LeftLeg"): _rot(88.0, 0.0, 0.0),
        mixamo("LeftFoot"): _rot(-6.0, 0.0, 0.0),
        mixamo("RightUpLeg"): _rot(16.0, 4.0, -3.0),
        mixamo("RightLeg"): _rot(96.0, 0.0, 0.0),
        mixamo("RightFoot"): _rot(38.0, 0.0, 0.0),
    }
    for bname, dq in kneel_overrides.items():
        if bname in rest:
            kneel_rots[bname] = dq @ rest[bname]

    # Calibrate exact kneel drop so right knee rests cleanly at y ~ 0.075m and lowest vertex >= 0.002m
    kneel_pose = PoseSample(kneel_rots, Vector((0.0, 0.04, -hips_h * 0.40)))
    apply_pose(rig, kneel_pose)
    rknee_z = rig.pose.bones[mixamo("RightLeg")].head.z
    desired_knee_z = 0.082
    kneel_pose.travel.z += (desired_knee_z - rknee_z)
    apply_pose(rig, kneel_pose)
    # Plant left boot forward on the ground
    l_thigh = rig.pose.bones[mixamo("LeftUpLeg")]
    l_shin = rig.pose.bones[mixamo("LeftLeg")]
    l_foot = rig.pose.bones[mixamo("LeftFoot")]
    l_foot_rot = rest[mixamo("LeftFoot")]
    rknee_pos = rig.pose.bones[mixamo("RightLeg")].head.copy()
    l_ankle_goal = Vector((
        l_foot.bone.head_local.x + 0.03,
        rknee_pos.y - 0.34,
        l_foot.bone.head_local.z + 0.005,
    ))
    solve_two_bone_ik(l_thigh, l_shin, l_ankle_goal, Vector((0.12, -1.0, 0.0)))
    set_pose_bone_orientation(l_foot, l_foot_rot)
    # Ensure lowest deformed vertex on body is at ~0.004 m
    all_verts = tuple(range(len(body.data.vertices)))
    floor = measure_sole_floor(body, all_verts)
    if floor < 0.002:
        hips_pb = rig.pose.bones[HIPS]
        hips_pb.location += hips_pb.bone.matrix_local.to_quaternion().inverted() @ Vector((0.0, 0.0, 0.004 - floor))
        bpy.context.view_layer.update()
    kneel_pose = capture_current_pose(rig)

    # Blend initial mocap stagger (first 38% of death_take) smoothly into kneel_pose
    defeat_samples: list[PoseSample] = []
    for i in range(intervals + 1):
        p = i / float(intervals)
        stagger = sample_sequence(death_take, min(0.36, p * 0.55))
        stagger_w = ease(p / 0.18) * (1.0 - ease((p - 0.25) / 0.45))
        kneel_w = ease((p - 0.22) / 0.65)
        pose = guard_pose.blend(stagger, stagger_w * 0.70).blend(kneel_pose, kneel_w)
        apply_pose(rig, pose)
        floor = measure_sole_floor(body, (*soles["Left"], *soles["Right"]))
        if floor < 0.001:
            hips_pb = rig.pose.bones[HIPS]
            hips_pb.location += hips_pb.bone.matrix_local.to_quaternion().inverted() @ Vector((0.0, 0.0, 0.002 - floor))
            bpy.context.view_layer.update()
        defeat_samples.append(capture_current_pose(rig))
    defeat_samples[-1] = kneel_pose.copy()

    # Build exhausted panting DefeatLoop matching kneel_pose seamlessly
    loop_intervals = 36
    loop_samples: list[PoseSample] = []
    for i in range(loop_intervals + 1):
        cyc = (i % loop_intervals) / float(loop_intervals) * math.tau
        breath = math.sin(cyc)
        p_copy = kneel_pose.copy()
        for bname, deg in ((mixamo("Spine2"), 2.4 * breath), (mixamo("Head"), -1.8 * breath)):
            if bname in p_copy.rotations:
                p_copy.rotations[bname] = Quaternion(x_ax, math.radians(deg)) @ p_copy.rotations[bname]
        p_copy.travel.z += 0.005 * breath
        loop_samples.append(p_copy)
    loop_samples[-1] = loop_samples[0].copy()

    return defeat_samples, loop_samples
