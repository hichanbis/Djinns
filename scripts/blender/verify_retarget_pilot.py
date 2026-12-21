"""Compare a retargeted Blender scene and its GLB with the original assets.

blender --background --python-exit-code 1 --python scripts/blender/verify_retarget_pilot.py
Use -- --help to override the inputs and expected pilot clip names.
"""

import argparse
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from retarget_cassim_pilot import ATTACK, ATTACK_CONTACT, GAITS
from retarget_cassim_calame import CLIP as CALAME_ATTACK
from rig_cassim_opening import RUN_SPEED, RUN_STANCE, WALK_SPEED, WALK_STANCE


ROOT = Path(__file__).resolve().parents[2]
PILOT_CLIPS = tuple(gait.name for gait in GAITS) + (ATTACK, CALAME_ATTACK)
GAIT_TIMING = {"Walk": (WALK_SPEED, WALK_STANCE), "Run": (RUN_SPEED, RUN_STANCE)}
GAIT_TIMING.update({gait.name: (gait.speed, gait.stance) for gait in GAITS})
BASELINE_CLIPS = ("Walk", "Run", "Attack", "Ability")
SIDES = ("L", "R")
GROUND_WINDOW = .015
BLADE_TIP_FRACTION = .77


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(values):
    return hashlib.sha256(repr(values).encode()).hexdigest()


def matrix_signature(matrix):
    return tuple(map(tuple, matrix))


def parent_name(item):
    return item.parent.name if item.parent else None


def rig_and_body():
    rig, = (obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    body, = (obj for obj in bpy.context.scene.objects if obj.type == "MESH" and
             any(mod.type == "ARMATURE" and mod.object == rig for mod in obj.modifiers))
    return rig, body


def action_signature(action):
    curves = []
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    keys = tuple((tuple(key.co), tuple(key.handle_left), tuple(key.handle_right),
                                  key.interpolation, key.easing) for key in curve.keyframe_points)
                    curves.append((bag.slot_handle, curve.data_path, curve.array_index,
                                   curve.extrapolation, keys))
    return digest((tuple(action.frame_range), curves))


def blend_structure(rig, body):
    bones = {bone.name: (parent_name(bone), matrix_signature(bone.matrix_local),
                         tuple(bone.tail_local), bone.use_deform, bone.use_connect,
                         bone.inherit_scale) for bone in rig.data.bones}
    objects = {obj.name: (obj.type, parent_name(obj), obj.parent_type, obj.parent_bone,
                          matrix_signature(obj.matrix_basis), matrix_signature(obj.matrix_parent_inverse))
               for obj in bpy.context.scene.objects if obj != rig}
    groups = tuple(group.name for group in body.vertex_groups)
    weights = tuple(tuple((g.group, g.weight) for g in vertex.groups) for vertex in body.data.vertices)
    meshes = {obj.name: digest((tuple(tuple(v.co) for v in obj.data.vertices),
                                tuple(tuple(p.vertices) for p in obj.data.polygons)))
              for obj in bpy.context.scene.objects if obj.type == "MESH"}
    binding = tuple((mod.object.name, mod.use_vertex_groups, mod.use_bone_envelopes,
                     mod.use_deform_preserve_volume, mod.vertex_group)
                    for mod in body.modifiers if mod.type == "ARMATURE")
    tracks = {track.name: tuple((strip.name, strip.action.name,
                                strip.action_frame_start, strip.action_frame_end,
                                strip.frame_start, strip.frame_end, strip.scale, strip.repeat,
                                strip.blend_type, strip.influence) for strip in track.strips)
              for track in rig.animation_data.nla_tracks}
    return {
        "armature": (rig.name, matrix_signature(rig.matrix_basis), bones,
                     sum(len(bone.constraints) for bone in rig.pose.bones)),
        "skin weights and binding": digest((groups, weights, binding)),
        "objects and attachments": objects,
        "rest geometry": meshes,
        "actions": {action.name: action_signature(action) for action in bpy.data.actions},
        "NLA tracks": tracks,
    }


def mesh_positions(mesh, matrix):
    coordinates = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", coordinates)
    return coordinates.reshape(-1, 3) @ np.asarray(matrix.to_3x3()).T + np.asarray(matrix.translation)


def sole_drift(samples, duration, speed, phase_window, phase_offset, minimum_time=1 / 15):
    interval = duration / (len(samples) - 1)
    # Repeat a loop so an appui that crosses its seam is measured as one interval.
    points_by_time = samples[:-1] + samples if speed else samples
    best = None
    planted = {}
    for step, points in enumerate(points_by_time):
        time = interval * step
        phase = (step / (len(samples) - 1) - phase_offset) % 1
        offset = Vector((0, -speed * time, 0))
        next_planted = {}
        if phase_window[0] - 1e-8 <= phase <= phase_window[1] + 1e-8:
            for i, point in enumerate(points):
                if point.z <= GROUND_WINDOW:
                    current = (point + offset).to_2d()
                    origin, began = planted.get(i, (current, time))
                    next_planted[i] = origin, began
                    if time - began >= minimum_time - 1e-8:
                        change = current - origin
                        if best is None or change.length > best[0].length:
                            best = change, (began % duration) / duration, phase, time - began
        planted = next_planted
    if best is None:
        return None
    change, start, end, elapsed = best
    return {"distance_m": round(change.length, 6), "lateral_m": round(change.x, 6),
            "forward_m": round(-change.y, 6), "start_clip_phase": round(start, 3),
            "end_foot_phase": round(end, 3), "elapsed_s": round(elapsed, 6)}


def weapon_contact_error(rig, depsgraph, clip):
    is_calame = clip == CALAME_ATTACK
    weapon = bpy.data.objects["BattleCalame" if is_calame else "BattleSword"]
    contact = bpy.data.objects[f"{clip}Contact"]
    require(contact.parent == rig, f"{clip} contact marker is not attached to the actor rig")
    low, high = min(vertex.co.z for vertex in weapon.data.vertices), max(vertex.co.z for vertex in weapon.data.vertices)
    span = high - low
    level = low + (.89 if is_calame else .19) * span
    section = [vertex.co for vertex in weapon.data.vertices if abs(vertex.co.z - level) < .035 * span]
    point = sum(section, Vector()) / len(section) if section else Vector((0, 0, level))
    point.z = level
    blade = weapon.evaluated_get(depsgraph).matrix_world @ point
    marker = contact.evaluated_get(depsgraph).matrix_world.translation
    return (blade - marker).length


def blade_faces(sword):
    # Keep the cutting part of the blade and exclude the mounting point
    # and handle, where the model intentionally overlaps the fingers.
    heights = np.array([vertex.co.z for vertex in sword.data.vertices])
    cutoff = heights.min() + BLADE_TIP_FRACTION * np.ptp(heights)
    return [tuple(face.vertices) for face in sword.data.polygons
            if max(heights[i] for i in face.vertices) < cutoff]


def calame_end_faces(calame):
    heights = np.array([vertex.co.z for vertex in calame.data.vertices])
    span = np.ptp(heights)
    lower, upper = heights.min() + .30 * span, heights.max() - .28 * span
    return [tuple(face.vertices) for face in calame.data.polygons
            if max(heights[i] for i in face.vertices) < lower or min(heights[i] for i in face.vertices) > upper]


def blade_overlaps(depsgraph, weapon, cutting_faces, other, other_faces, body_xyz, body_faces):
    posed_weapon = weapon.evaluated_get(depsgraph)
    posed_other = other.evaluated_get(depsgraph)
    blade_bvh = BVHTree.FromPolygons(mesh_positions(posed_weapon.data, posed_weapon.matrix_world), cutting_faces)
    body_bvh = BVHTree.FromPolygons(body_xyz, body_faces)
    other_bvh = BVHTree.FromPolygons(mesh_positions(posed_other.data, posed_other.matrix_world), other_faces)
    return {"body_faces": len({face for face, _ in body_bvh.overlap(blade_bvh)}),
            "other_weapon_faces": len({face for face, _ in other_bvh.overlap(blade_bvh)})}


def sample_action(rig, body, name, fps):
    scene = bpy.context.scene
    animation = rig.animation_data
    strip, = animation.nla_tracks[name].strips
    animation.use_nla = False
    animation.action = strip.action
    animation.action_slot = strip.action_slot
    start, end = strip.action.frame_range
    count = max(3, round((end - start) * 2))
    rest = mesh_positions(body.data, body.matrix_world)
    ground = rest[:, 2].min()
    edges = np.empty(len(body.data.edges) * 2, dtype=np.int32)
    body.data.edges.foreach_get("vertices", edges)
    edges = edges.reshape(-1, 2)
    original_lengths = np.linalg.norm(rest[edges[:, 1]] - rest[edges[:, 0]], axis=1)
    measured = original_lengths >= .0007 * np.ptp(rest, axis=0).max()
    edges = edges[measured]
    original_lengths = original_lengths[measured]
    feet = {body.vertex_groups[f"Foot.{side}"].index: side for side in SIDES}
    sole_indices = {side: [] for side in SIDES}
    for vertex, position in zip(body.data.vertices, rest, strict=True):
        if position[2] <= ground + .035:
            for influence in vertex.groups:
                if influence.group in feet and influence.weight >= .15:
                    sole_indices[feet[influence.group]].append(vertex.index)
    require(all(sole_indices.values()), "Mesh has no measurable sole vertices")

    soles = {side: [] for side in SIDES}
    poses, origins, bounds, props = [], [], [], []
    compressed = stretched = max_ratio = 0
    min_ratio = 1
    impact_error = None
    check_blade = name in {ATTACK, CALAME_ATTACK, "Ability"}
    if check_blade:
        sword = bpy.data.objects["BattleSword"]
        calame = bpy.data.objects["BattleCalame"]
        striking, other = (calame, sword) if name == CALAME_ATTACK else (sword, calame)
        cutting = calame_end_faces(calame) if name == CALAME_ATTACK else blade_faces(sword)
        require(cutting, f"No cutting faces found on {striking.name}")
        body_faces = [tuple(face.vertices) for face in body.data.polygons]
        other_faces = [tuple(face.vertices) for face in other.data.polygons]
        intersections = []
    for index in range(count + 1):
        frame = start + (end - start) * index / count
        scene.frame_set(math.floor(frame), subframe=frame % 1)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        posed_rig = rig.evaluated_get(depsgraph)
        poses.append({bone.name: posed_rig.matrix_world @ bone.head for bone in posed_rig.pose.bones})
        origins.append(posed_rig.matrix_world.translation.copy())
        props.append({obj.name: obj.evaluated_get(depsgraph).matrix_world.copy()
                      for obj in rig.children if obj.parent_type == "BONE"})
        if name in {ATTACK, CALAME_ATTACK} and abs(frame - start - ATTACK_CONTACT) <= .0001:
            impact_error = weapon_contact_error(rig, depsgraph, name)

        posed_body = body.evaluated_get(depsgraph)
        mesh = posed_body.to_mesh()
        try:
            positions = mesh_positions(mesh, posed_body.matrix_world)
            bounds.append(float(positions[:, 2].min()))
            if check_blade:
                hits = blade_overlaps(depsgraph, striking, cutting, other, other_faces, positions, body_faces)
                if any(hits.values()):
                    intersections.append({"frame_offset": round(frame - start, 3), **hits})
            ratios = np.linalg.norm(positions[edges[:, 1]] - positions[edges[:, 0]], axis=1) / original_lengths
            compressed = max(compressed, int(np.count_nonzero(ratios < .5)))
            stretched = max(stretched, int(np.count_nonzero(ratios > 2)))
            min_ratio = min(min_ratio, float(ratios.min()))
            max_ratio = max(max_ratio, float(ratios.max()))
            for side, indices in sole_indices.items():
                soles[side].append([Vector(point) for point in positions[indices]])
        finally:
            posed_body.to_mesh_clear()

    duration = (end - start) / fps
    speed, stance = GAIT_TIMING.get(name, (0, 1))
    sole_report = {}
    for side, samples in soles.items():
        contacts = sum(any(point.z <= GROUND_WINDOW for point in points) for points in samples)
        sole_report[side] = {
            "min_z_m": round(min(point.z for points in samples for point in points), 6),
            "near_ground_fraction": round(contacts / len(samples), 3),
            "near_ground_drift": sole_drift(samples, duration, speed, (0, 1), 0),
        }
        if speed:
            phase_offset = 0 if side == "L" else .5
            sole_report[side]["stance_drift"] = sole_drift(samples, duration, speed, (0, stance), phase_offset)
            if name in PILOT_CLIPS:
                # The pilot releases backwards pitch by 23% of stance and
                # begins forward pitch at 57% of stance.
                sole_report[side]["heel_drift"] = sole_drift(
                    samples, duration, speed, (0, .23 * stance), phase_offset, minimum_time=1 / fps)
                sole_report[side]["forefoot_drift"] = sole_drift(
                    samples, duration, speed, (.57 * stance, stance), phase_offset, minimum_time=1 / fps)

    common_bones = set(poses[0]) - {"Root"}
    report = {
        "duration_s": round(duration, 6),
        "samples": len(poses),
        "measurement_speed_m_s": speed,
        "body_min_z_m": round(min(bounds), 6),
        "rig_origin_travel_m": round(max((origin - origins[0]).length for origin in origins), 6),
        "pelvis_horizontal_net_m": round((poses[0]["Pelvis"] - poses[-1]["Pelvis"]).to_2d().length, 6),
        "end_pose_joint_gap_m": round(max((poses[0][bone] - poses[-1][bone]).length
                                          for bone in common_bones), 6),
        "sole_contact": sole_report,
        "skin_edge_length": {"measured_edges": len(edges), "max_count_below_half": compressed,
                             "max_count_above_double": stretched, "min_ratio": round(min_ratio, 4),
                             "max_ratio": round(max_ratio, 4)},
    }
    if name in {ATTACK, CALAME_ATTACK}:
        require(impact_error is not None, f"Unable to sample {name} at its configured impact frame")
        report["weapon_contact_error_m"] = round(impact_error, 6)
    if check_blade:
        report["blade_clearance"] = {"weapon": striking.name, "intersections": intersections}
    return report, poses, props


def glb_data(path):
    asset = path.read_bytes()
    magic, version, length, json_length, chunk = struct.unpack_from("<4sIII4s", asset)
    require((magic, version, length, chunk) == (b"glTF", 2, len(asset), b"JSON"), f"Invalid GLB: {path}")
    binary_header = 20 + json_length
    gltf = json.loads(asset[20:binary_header])
    _, chunk = struct.unpack_from("<I4s", asset, binary_header)
    require(chunk == b"BIN\x00", f"Missing binary chunk: {path}")
    binary = memoryview(asset)[binary_header + 8:]
    nodes = gltf["nodes"]
    parents = {child: node["name"] for node in nodes for child in node.get("children", ())}
    named_nodes = {node["name"]: (parents.get(index), node.get("translation", [0, 0, 0]),
                                  node.get("rotation", [0, 0, 0, 1]), node.get("scale", [1, 1, 1]))
                   for index, node in enumerate(nodes)}

    def values(index):
        accessor = gltf["accessors"][index]
        view = gltf["bufferViews"][accessor["bufferView"]]
        columns = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}[accessor["type"]]
        require(accessor["componentType"] == 5126, "Expected float GLB animation or bind data")
        offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        stride = view.get("byteStride", columns * 4)
        return tuple(struct.unpack_from(f"<{columns}f", binary, offset + i * stride)
                     for i in range(accessor["count"]))

    skins = {nodes[skin["joints"][0]]["name"]: {nodes[joint]["name"]: transform for joint, transform
             in zip(skin["joints"], values(skin["inverseBindMatrices"]), strict=True)}
             for skin in gltf["skins"]}
    clips = {}
    for animation in gltf["animations"]:
        channels = {}
        for channel in animation["channels"]:
            target = channel["target"]
            key = nodes[target["node"]]["name"], target["path"]
            sampler = animation["samplers"][channel["sampler"]]
            times = values(sampler["input"])
            poses = values(sampler["output"])
            require(key not in channels, f"Duplicate animation target {animation['name']}: {key}")
            require(all(math.isfinite(value) for row in times + poses for value in row),
                    f"Non-finite animation data {animation['name']}: {key}")
            channels[key] = times, poses, sampler.get("interpolation", "LINEAR")
        clips[animation["name"]] = channels
    require(len(clips) == len(gltf["animations"]), "GLB has duplicate clip names")
    textures = tuple((mat["name"], "baseColorTexture" in mat.get("pbrMetallicRoughness", {}))
                     for mat in gltf["materials"])
    return named_nodes, skins, clips, sorted(textures)


def compare(original, pilot, additional):
    for category, data in original.items():
        if category in {"actions", "NLA tracks", "objects and attachments", "rest geometry"}:
            actual = {name: pilot[category].get(name) for name in data}
            require(actual == data, f"Original {category} changed: "
                    f"{[name for name in data if data[name] != actual[name]]}")
        else:
            require(pilot[category] == data, f"Original {category} changed")
    require(set(pilot["actions"]) - original["actions"].keys() == additional,
            "Unexpected or missing pilot actions in Blender")
    require(set(pilot["NLA tracks"]) - original["NLA tracks"].keys() == additional,
            "Unexpected or missing pilot NLA tracks in Blender")


def compare_gltf(original, pilot, additional):
    nodes, skins, clips, textures = original
    actual_nodes, actual_skins, actual_clips, actual_textures = pilot
    require(textures == actual_textures, "Original GLB material or base color texture assignment changed")
    require(skins.keys() == actual_skins.keys(), "Original GLB skin root changed")
    for name, joints in skins.items():
        require(joints.keys() == actual_skins[name].keys(), f"Original GLB joints changed for {name}")
        for joint, transform in joints.items():
            require(math.dist(transform, actual_skins[name][joint]) <= 1e-5,
                    f"Inverse bind matrix changed for {joint}")
    for name, (parent, *transform) in nodes.items():
        actual_parent, *actual_transform = actual_nodes.get(name, (None,))
        require(parent == actual_parent and len(transform) == len(actual_transform) and
                all(math.dist(a, b) <= 1e-5 for a, b in zip(transform, actual_transform)),
                f"Name, parent or local transform changed for GLB node {name}")

    require(actual_clips.keys() == clips.keys() | additional, "Unexpected or missing GLB clips")
    for name, channels in clips.items():
        require(channels.keys() == actual_clips[name].keys(), f"Animation targets changed for {name}")
        for target, (times, values, interpolation) in channels.items():
            actual_times, actual_values, actual_interpolation = actual_clips[name][target]
            require(times == actual_times and interpolation == actual_interpolation and
                    len(values) == len(actual_values), f"Timing changed for {name}: {target}")
            for a, b in zip(values, actual_values):
                delta = math.dist(a, b)
                if target[1] == "rotation":
                    delta = min(delta, math.dist(a, tuple(-value for value in b)))
                require(delta <= 1e-5, f"Original clip values changed for {name}: {target}")


def reimport(path, fps):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = fps
    require(bpy.ops.import_scene.gltf(filepath=str(path)) == {"FINISHED"}, f"Could not reimport {path}")
    return rig_and_body()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--original-blend", type=Path, default=ROOT / "sources/3d/cassim-opening.blend")
    parser.add_argument("--original-glb", type=Path, default=ROOT / "sources/3d/archives/cassim-opening.glb")
    parser.add_argument("--pilot-blend", type=Path, default=ROOT / "sources/3d/cassim-retargeted.blend")
    parser.add_argument("--pilot-glb", type=Path, default=ROOT / "sources/3d/archives/cassim-retargeted.glb")
    parser.add_argument("--clip", action="append", help="Expected new clip, repeat for each clip")
    parser.add_argument("--baseline-only", action="store_true", help="Measure the original Blender-to-GLB round trip")
    parser.add_argument("--allow-sword-intersections", action="store_true",
                        help="Report blade intersections without failing an archived candidate")
    parser.add_argument("--report", type=Path, help="Write the JSON measurements to this file")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    original_glb = glb_data(args.original_glb)
    pilot_glb = args.original_glb if args.baseline_only else args.pilot_glb
    pilot_blend = args.original_blend if args.baseline_only else args.pilot_blend
    clips = BASELINE_CLIPS if args.baseline_only else tuple(args.clip or PILOT_CLIPS)
    additional = set() if args.baseline_only else set(clips)
    bpy.ops.wm.open_mainfile(filepath=str(args.original_blend.resolve()), load_ui=False)
    original = blend_structure(*rig_and_body())
    bpy.ops.wm.open_mainfile(filepath=str(pilot_blend.resolve()), load_ui=False)
    rig, body = rig_and_body()
    compare(original, blend_structure(rig, body), additional)
    fps = bpy.context.scene.render.fps
    current_glb = glb_data(pilot_glb)
    compare_gltf(original_glb, current_glb, additional)
    nodes, skins, actions, _ = current_glb
    require(len(skins) == 1 and "Pelvis" in skins and "Root" not in nodes,
            "Cassim GLB skin must keep Pelvis as the first joint and omit the non-deforming Root")
    for name in additional:
        require(all(target in skins["Pelvis"] for target, _ in actions[name]),
                f"Unexpected object or root animation in {name}")
        for (target, path), (_, values, _) in actions[name].items():
            if path == "translation" and target != "Pelvis":
                require(max(math.dist(values[0], row) for row in values) <= 1e-5,
                        f"Non-pelvis translation in {name}: {target}")
            if name in GAIT_TIMING:
                gap = math.dist(values[0], values[-1])
                if path == "rotation":
                    gap = min(gap, math.dist(values[0], tuple(-value for value in values[-1])))
                require(gap <= 1e-4, f"Open animation loop: {name}, {target}.{path}")

    baked = {name: sample_action(rig, body, name, fps) for name in clips}
    rig, body = reimport(pilot_glb.resolve(), fps)
    require(set(rig.animation_data.nla_tracks.keys()) == actions.keys(), "GLB reimport dropped or renamed clips")
    require(set(rig.data.bones.keys()) == skins["Pelvis"].keys(), "GLB reimport changed the joint set")
    for prop, bone in (("BattleSword", "Hand.R"), ("BattleCalame", "Hand.L")):
        item = bpy.data.objects.get(prop)
        require(item and item.parent == rig and item.parent_type == "BONE" and item.parent_bone == bone,
                f"GLB reimport lost {prop} attachment to {bone}")

    report = {}
    for name, (before, poses_before, props_before) in baked.items():
        after, poses_after, props_after = sample_action(rig, body, name, fps)
        require(abs(after["duration_s"] - before["duration_s"]) < 1 / (2 * fps), f"Duration changed in {name}")
        joint_errors = [max((a[bone] - b[bone]).length for bone in b)
                        for a, b in zip(poses_before, poses_after, strict=True)]
        prop_errors = [max((a[prop].translation - b[prop].translation).length for prop in b)
                       for a, b in zip(props_before, props_after, strict=True)]
        maximum_joint_error = max(joint_errors[::2])
        maximum_prop_error = max(prop_errors[::2])
        if not args.baseline_only:
            require(maximum_joint_error <= .001 and maximum_prop_error <= .001,
                    f"GLB round-trip pose error at authored frames in {name}: "
                    f"joints {maximum_joint_error:.6f} m, props {maximum_prop_error:.6f} m")
        require(after["rig_origin_travel_m"] < .001, f"Unexpected root motion in {name}")
        if name in GAIT_TIMING:
            require(after["end_pose_joint_gap_m"] <= .001, f"Open animation loop: {name}")
        report[name] = {"glb_reimport": after, "blender_bake": before,
                        "max_joint_error_m": round(maximum_joint_error, 6),
                        "max_prop_error_m": round(maximum_prop_error, 6),
                        "max_subframe_joint_error_m": round(max(joint_errors), 6),
                        "max_subframe_prop_error_m": round(max(prop_errors), 6)}

    result = {"original_blender_actions": len(original["actions"]), "glb_clips": len(actions),
              "baked_bones": len(original["armature"][2]), "glb_joints": len(rig.data.bones),
              "glb_skin_root": "Pelvis", "clips": report}
    serialized = json.dumps(result, indent=2)
    if args.report:
        args.report.write_text(serialized + "\n", encoding="utf-8")
    print(serialized)
    for name in {ATTACK, CALAME_ATTACK}.intersection(report):
        if name == ATTACK and args.allow_sword_intersections:
            continue
        for stage in ("blender_bake", "glb_reimport"):
            hits = report[name][stage]["blade_clearance"]["intersections"]
            if hits:
                raise ValueError(f"Weapon in {name} intersects Cassim or his other weapon in {stage} at clip frame "
                                 f"{hits[0]['frame_offset']}")


if __name__ == "__main__":
    main()
