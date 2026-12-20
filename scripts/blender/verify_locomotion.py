"""Check neutral feet, ground contacts and configured full strides after retargeting."""

import argparse
import json
import math
from pathlib import Path
import re
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from locomotion_foot_metrics import FootProbe, FootSpec
from locomotion_quality import FootObservation, StrideObservation, check_stride, check_support


SIDES = ("left", "right")
SAMPLES_PER_SECOND = 90


def open_asset(path, profile):
    extension = path.suffix.lower()
    if extension == ".blend":
        return bpy.ops.wm.open_mainfile(filepath=str(path), use_scripts=False, load_ui=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    if extension == ".obj":
        return bpy.ops.wm.obj_import(filepath=str(path), forward_axis="NEGATIVE_Z", up_axis="Y")
    if extension == ".fbx":
        scale = positive(profile.get("fbx_import_scale", 1), "fbx_import_scale")
        return bpy.ops.import_scene.fbx(filepath=str(path), global_scale=scale)
    if extension == ".glb":
        return bpy.ops.import_scene.gltf(filepath=str(path))
    raise ValueError(f"Unsupported model type: {path.name}. Use an OBJ, FBX, BLEND or GLB.")


def find_body(mesh_name):
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if mesh_name:
        matches = [mesh for mesh in meshes if mesh.name == mesh_name]
    else:
        skinned = [mesh for mesh in meshes if any(mod.type == "ARMATURE" and mod.object for mod in mesh.modifiers)]
        matches = skinned or meshes
    if len(matches) != 1:
        raise ValueError("Select one body mesh with --mesh. Scene meshes: " + ", ".join(mesh.name for mesh in meshes))
    body = matches[0]
    rigs = {mod.object for mod in body.modifiers if mod.type == "ARMATURE" and mod.object}
    if len(rigs) > 1:
        raise ValueError(f"{body.name} is bound to multiple armatures")
    return body, next(iter(rigs), None)


def default_bone(rig, suffix):
    if rig is None:
        return None
    pattern = re.compile(r"(?:mixamorig\d*)?" + suffix)
    matches = [bone.name for bone in rig.data.bones if pattern.fullmatch(re.sub(r"[^a-z0-9]", "", bone.name.lower()))]
    if len(matches) != 1:
        raise ValueError(f"Missing or ambiguous Mixamo joint {suffix}; set its bone name in the profile's feet section")
    return matches[0]


def specs(profile, rig, *, measure_hips):
    result = {}
    for side in SIDES:
        options = dict(profile.get("feet", {}).get(side, {}))
        fields = {"knee_bone": "leg", "ankle_bone": "foot", "toe_bone": "toebase"}
        if measure_hips:
            fields["hip_bone"] = "upleg"
        for field, suffix in fields.items():
            if rig is None:
                options[field] = None
            elif field not in options:
                options[field] = default_bone(rig, side + suffix)
        if rig is None:
            options.pop("hip_bone", None)
            options.pop("skin_groups", None)
        result[side] = FootSpec(**options)
    return result


def make_foot_probe(body, rig, profile, *, measure_hips=False):
    forward_x, forward_y = profile.get("forward", (0, -1))
    if not all(math.isfinite(value) for value in (forward_x, forward_y)) or math.hypot(forward_x, forward_y) == 0:
        raise ValueError("forward must be a nonzero horizontal direction")
    return FootProbe(body, rig, specs(profile, rig, measure_hips=measure_hips),
                     forward=(forward_x, forward_y, 0), sole_band=positive(profile.get("sole_band_m", .04), "sole_band_m"))


def activate_clip(rig, name):
    animation = rig.animation_data
    if not animation:
        raise ValueError(f"No animation data for {name}")
    strips = [strip for track in animation.nla_tracks for strip in track.strips
              if track.name == name or strip.action and strip.action.name == name]
    if len(strips) == 1:
        strip = strips[0]
        action, slot = strip.action, strip.action_slot
        start, end = strip.action_frame_start, strip.action_frame_end
    elif not strips and animation.action and animation.action.name == name:
        action, slot = animation.action, animation.action_slot
        start, end = action.frame_range
    else:
        raise ValueError(f"Expected a single action for {name}; found {len(strips)} matching strips")
    if not action or end <= start:
        raise ValueError(f"Action {name} has no measurable duration")
    animation.use_nla = False
    animation.action = action
    if slot is not None:
        animation.action_slot = slot
    return start, end


def positive(value, field):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value <= 0:
        raise ValueError(f"{field} must be a positive finite number")
    return value


def neutral_report(probe, profile):
    limit = positive(profile["neutral_max_abs_yaw_deg"], "neutral_max_abs_yaw_deg")
    results = {}
    for side, sample in probe.rest.items():
        yaw = sample.yaw
        if yaw is None:
            raise ValueError(f"Cannot measure the {side} sole in the reference pose")
        results[side] = {"yaw_deg": yaw, "bone_yaw_deg": sample.bone_yaw, "min_height_m": sample.minimum_height}
    issues = [f"{side} rest sole yaw {sample['yaw_deg']:.1f}° exceeds {limit:g}°"
              for side, sample in results.items() if abs(sample["yaw_deg"]) > limit]
    return {"feet": results, "max_abs_yaw_deg": limit, "issues": issues}


def stride_observation(phase, samples):
    left, right = samples["left"], samples["right"]

    def separation(left_joint, right_joint):
        if left_joint is None or right_joint is None:
            return None
        return float(left_joint[0] - right_joint[0])

    return StrideObservation(phase, separation(left.hip, right.hip), separation(left.knee, right.knee),
                             separation(left.ankle, right.ankle), left.sagittal_deviation, right.sagittal_deviation)


def sample_clip(rig, probe, name, *, check_cycle):
    rig.data.pose_position = "POSE"
    start, end = activate_clip(rig, name)
    scene = bpy.context.scene
    duration = (end - start) * scene.render.fps_base / scene.render.fps
    intervals = max(6, math.ceil(duration * SAMPLES_PER_SECOND))
    frames = {side: [] for side in SIDES}
    stride = []
    min_projection = {side: .45 * math.dist(sample.toe, sample.heel) for side, sample in probe.rest.items()}
    for index in range(intervals + 1):
        phase = index / intervals
        frame = start + (end - start) * phase
        whole = math.floor(frame)
        scene.frame_set(whole, subframe=frame - whole)
        feet = probe.sample()
        for side, sample in feet.items():
            # A nearly vertical shoe has no reliable heading in the ground plane.
            yaw = sample.yaw if sample.projected_length >= min_projection[side] else None
            frames[side].append(FootObservation(phase, yaw, sample.minimum_height, sample.shin_lateral))
        if check_cycle:
            stride.append(stride_observation(phase, feet))
    return duration, frames, stride


def clip_report(rig, probe, name, config):
    limits = {
        "max_yaw_deg": positive(config["max_abs_yaw_deg"], f"{name}.max_abs_yaw_deg"),
        "max_ground_gap_m": positive(config["max_ground_gap_m"], f"{name}.max_ground_gap_m"),
        "max_sink_m": positive(config["max_sink_m"], f"{name}.max_sink_m"),
    }
    cycle = config.get("cycle")
    if "run_fit" in config and cycle is None:
        raise ValueError(f"{name} needs cycle limits when run_fit is enabled")
    duration, observations, stride = sample_clip(rig, probe, name, check_cycle=cycle is not None)
    support = {side: check_support(observations[side], *config["stance"][side], **limits) for side in SIDES}
    issues = [f"{name} {side}: {issue}" for side, report in support.items() for issue in report["issues"]]
    result = {"duration_s": duration, "stance": config["stance"], "limits": limits, "feet": support, "issues": issues}
    if cycle is not None:
        stride_limits = {
            key: positive(cycle[key], f"{name}.cycle.{key}")
            for key in ("max_ankle_to_hip_ratio", "max_knee_to_hip_ratio", "max_sagittal_deviation_deg")
        }
        result["cycle"] = {"limits": stride_limits, **check_stride(stride, **stride_limits)}
        issues.extend(f"{name} full cycle: {issue}" for issue in result["cycle"]["issues"])
    return result


def inspect_locomotion(body, rig, profile, *, neutral=False, clip=None):
    configs = {} if neutral else profile["clips"]
    names = () if neutral else (clip,) if clip else tuple(configs)
    if not neutral and (not names or any(name not in configs for name in names)):
        raise ValueError(f"Missing clip configuration for {clip or 'animation checks'}")
    measure_hips = any(configs[name].get("cycle") is not None for name in names)
    probe = make_foot_probe(body, rig, profile, measure_hips=measure_hips)
    rest = neutral_report(probe, profile)
    result = {"mesh": body.name, "armature": rig.name if rig else None, "reference_pose": rest}
    if neutral:
        return {**result, "issues": rest["issues"]}
    if rig is None:
        raise ValueError("An animated asset needs a skinned mesh and an armature")
    animation = rig.animation_data
    if animation is None:
        raise ValueError(f"No animation data for {rig.name}")
    action, slot, use_nla = animation.action, animation.action_slot, animation.use_nla
    scene = bpy.context.scene
    frame, subframe, pose_position = scene.frame_current, scene.frame_subframe, rig.data.pose_position
    try:
        clips = {name: clip_report(rig, probe, name, configs[name]) for name in names}
    finally:
        animation.action = action
        if slot is not None:
            animation.action_slot = slot
        animation.use_nla = use_nla
        rig.data.pose_position = pose_position
        scene.frame_set(frame, subframe=subframe)
    issues = [issue for report in clips.values() for issue in report["issues"]]
    return {**result, "clips": clips, "issues": issues}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("asset", type=Path)
    parser.add_argument("--profile", type=Path, required=True)
    parser.add_argument("--neutral", action="store_true", help="Check the reference pose instead of animation clips")
    parser.add_argument("--clip", help="Check a single configured clip")
    parser.add_argument("--mesh", help="Specify the mesh object when the asset has multiple candidates")
    parser.add_argument("--report", type=Path, help="Write the same JSON report to this file")
    parser.add_argument("--measure-only", action="store_true", help="Record quality findings without failing")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.neutral and args.clip:
        parser.error("--neutral and --clip are mutually exclusive")
    if args.report and args.report.resolve() in (args.asset.resolve(), args.profile.resolve()):
        parser.error("--report must not overwrite an input")
    try:
        profile = json.loads(args.profile.read_text(encoding="utf-8-sig"))
        if "FINISHED" not in open_asset(args.asset.resolve(), profile):
            raise ValueError(f"Could not open {args.asset}")
        checks = inspect_locomotion(*find_body(args.mesh), profile, neutral=args.neutral, clip=args.clip)
        output = json.dumps({"asset": str(args.asset), "passes": not checks["issues"], **checks}, indent=2, allow_nan=False)
        if args.report:
            args.report.write_text(output + "\n", encoding="utf-8")
        print(output, flush=True)
    except (OSError, KeyError, TypeError, ValueError) as error:
        raise RuntimeError(f"Locomotion audit could not run: {error}") from None
    if checks["issues"] and not args.measure_only:
        raise RuntimeError("Locomotion quality gate failed: " + "; ".join(checks["issues"]))


if __name__ == "__main__":
    main()
