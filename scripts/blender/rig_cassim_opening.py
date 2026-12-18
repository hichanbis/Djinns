"""Rig the existing Cassim model and export the exploration animation clips.

Run with Blender 5.3:
    blender --background --python scripts/blender/rig_cassim_opening.py
Use -- --preview-dir <directory> to also render pose checks.
"""

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector


ROOT = Path(__file__).resolve().parents[2]
X_AXIS = Vector((1, 0, 0))
Y_AXIS = Vector((0, 1, 0))
Z_AXIS = Vector((0, 0, 1))
SIDES = (("L", 1), ("R", -1))
FPS = 24
WALK_FRAMES = 28


def build_rig():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "public/models/cassim.glb"))
    mesh, = (obj for obj in bpy.context.scene.objects if obj.type == "MESH")
    world = mesh.matrix_world.copy()
    mesh.parent = None
    mesh.matrix_world = world
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mesh.name = "Cassim"
    for obj in tuple(bpy.context.scene.objects):
        if obj != mesh and obj.type == "EMPTY":
            bpy.data.objects.remove(obj, do_unlink=True)

    armature = bpy.data.armatures.new("Cassim skeleton")
    rig = bpy.data.objects.new("Cassim rig", armature)
    bpy.context.collection.objects.link(rig)
    rig.show_in_front = True
    bpy.context.view_layer.objects.active = rig
    mesh.select_set(False)
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")

    def bone(name, head, tail, parent=None, deform=True):
        joint = armature.edit_bones.new(name)
        joint.head = head
        joint.tail = tail
        joint.use_deform = deform
        if parent:
            joint.parent = armature.edit_bones[parent]
        return joint

    bone("Root", (0, 0, 0), (0, 0, .22), deform=False)
    bone("Pelvis", (0, .020, .859), (0, .013, 1.010), "Root")
    bone("Spine", (0, .013, 1.010), (0, .018, 1.168), "Pelvis")
    bone("Chest", (0, .018, 1.168), (0, .023, 1.353), "Spine")
    bone("Neck", (0, .023, 1.353), (0, -.006, 1.448), "Chest")
    bone("Head", (0, -.006, 1.448), (0, -.035, 1.638), "Neck")

    for side, sign in SIDES:
        def point(x, y, z):
            return (sign * x, y, z)

        shoulder = point(.179, .005, 1.311)
        elbow = point(.299, .004, 1.085)
        wrist = point(.417, -.066, .856)
        hip = point(.108, .022, .852)
        knee = point(.131, -.018, .409)
        ankle = point(.154, .036, .107)
        toe = point(.170, -.139, .029)
        bone(f"Clavicle.{side}", point(.055, .019, 1.314), shoulder, "Chest")
        bone(f"Upper arm.{side}", shoulder, elbow, f"Clavicle.{side}")
        bone(f"Forearm.{side}", elbow, wrist, f"Upper arm.{side}")
        bone(f"Hand.{side}", wrist, point(.445, -.097, .758), f"Forearm.{side}")
        bone(f"Thigh.{side}", hip, knee, "Pelvis")
        bone(f"Shin.{side}", knee, ankle, f"Thigh.{side}")
        bone(f"Foot.{side}", ankle, toe, f"Shin.{side}")
        bone(f"Coat.{side}", point(.126, .012, .914), point(.187, .063, .485), "Pelvis")

    bpy.ops.object.mode_set(mode="OBJECT")
    mesh.parent = rig
    skin = mesh.modifiers.new("Opening skin", "ARMATURE")
    skin.object = rig
    return mesh, rig


def smooth(start, end, value):
    t = min(1.0, max(0.0, (value - start) / (end - start)))
    return t * t * (3 - 2 * t)


def weights_for(point):
    x, y, z = point
    width = abs(x)
    side = "L" if x >= 0 else "R"
    weights = {}

    def add(name, weight):
        if weight > 0:
            weights[name] = weights.get(name, 0) + weight

    # Sleeve isolation tapers from the shoulders toward the hands. The waist
    # accessories remain attached to the pelvis throughout the stride.
    inner_sleeve = .147 + min(.150, max(0, 1.14 - z) * .40)
    sleeve_blend = .029 + .048 * smooth(1.072, 1.224, z)
    arm = smooth(inner_sleeve, inner_sleeve + sleeve_blend, width) * (1 - smooth(1.378, 1.444, z))
    arm *= smooth(.654, .705, z)
    arm_blend = smooth(1.239, 1.390, z) * (1 - smooth(.178, .237, width))
    forearm = 1 - smooth(1.009, 1.160, z)
    hand = 1 - smooth(.827, .908, z)
    add(f"Clavicle.{side}", arm * arm_blend)
    add(f"Upper arm.{side}", arm * (1 - arm_blend) * (1 - forearm))
    add(f"Forearm.{side}", arm * (1 - arm_blend) * forearm * (1 - hand))
    add(f"Hand.{side}", arm * (1 - arm_blend) * forearm * hand)

    body = 1 - arm
    lower_body = body * (1 - smooth(.843, .946, z))
    torso = body - lower_body
    head = max(smooth(1.389, 1.472, z), smooth(.056, .112, -y) * smooth(1.402, 1.435, z))
    neck = smooth(1.31, 1.427, z) * (1 - smooth(.070, .147, width))
    chest = smooth(1.089, 1.232, z)
    spine = smooth(.960, 1.112, z)
    add("Head", torso * head)
    add("Neck", torso * (1 - head) * neck)
    add("Chest", torso * (1 - head) * (1 - neck) * chest)
    add("Spine", torso * (1 - head) * (1 - neck) * (1 - chest) * spine)
    add("Pelvis", torso * (1 - head) * (1 - neck) * (1 - chest) * (1 - spine))

    # The long coat crosses between the legs at the back. Its left and right
    # panels blend around the midline instead of inheriting full knee motion.
    garment_height = smooth(.429, .551, z)
    garment_surface = max(
        smooth(.035, .120, abs(y - .012)),
        smooth(.162, .225, width),
        (1 - smooth(.015, .104, width)) * smooth(.029, .095, y),
    )
    coat = lower_body * garment_height * garment_surface
    coat_left = smooth(-.085, .085, x)
    add("Coat.L", coat * coat_left)
    add("Coat.R", coat * (1 - coat_left))

    leg = lower_body - coat
    shin = 1 - smooth(.343, .489, z)
    foot = 1 - smooth(.082, .156, z)
    left = smooth(-.035, .035, x)
    for leg_side, side_weight in (("L", left), ("R", 1 - left)):
        add(f"Thigh.{leg_side}", leg * side_weight * (1 - shin))
        add(f"Shin.{leg_side}", leg * side_weight * shin * (1 - foot))
        add(f"Foot.{leg_side}", leg * side_weight * shin * foot)

    strongest = sorted(weights.items(), key=lambda entry: entry[1], reverse=True)[:4]
    total = sum(weight for _, weight in strongest)
    return [(name, weight / total) for name, weight in strongest]


def skin_mesh(mesh, rig):
    groups = {
        bone.name: mesh.vertex_groups.new(name=bone.name)
        for bone in rig.data.bones
        if bone.use_deform
    }
    for vertex in mesh.data.vertices:
        for name, weight in weights_for(vertex.co):
            groups[name].add([vertex.index], weight, "REPLACE")


def set_rotation(bone, axis, angle):
    # Work in armature axes, then let the parent transform carry the result.
    local_axis = bone.bone.matrix_local.to_quaternion().inverted() @ axis
    bone.rotation_quaternion = Quaternion(local_axis, math.radians(angle))


def apply_world_rotation(bone, rotation):
    transform = (rotation @ bone.matrix.to_quaternion()).to_matrix().to_4x4()
    transform.translation = bone.head
    bone.matrix = transform
    bpy.context.view_layer.update()


def aim_at(bone, target):
    direction = bone.tail - bone.head
    apply_world_rotation(bone, direction.rotation_difference(target - bone.head))


def position_leg(bones, side, sign, ankle, pitch):
    thigh = bones[f"Thigh.{side}"]
    shin = bones[f"Shin.{side}"]
    foot = bones[f"Foot.{side}"]
    hip = thigh.head.copy()
    direction = (ankle - hip).normalized()
    distance = min((ankle - hip).length, thigh.length + shin.length - .0001)
    length_along_axis = (thigh.length**2 - shin.length**2 + distance**2) / (2 * distance)
    perpendicular_length = math.sqrt(max(0, thigh.length**2 - length_along_axis**2))
    pole = Vector((sign * .14, -1, 0))
    bend = (pole - direction * pole.dot(direction)).normalized()
    knee = hip + direction * length_along_axis + bend * perpendicular_length
    aim_at(thigh, knee)
    aim_at(shin, hip + direction * distance)

    orientation = Quaternion(X_AXIS, math.radians(pitch)) @ foot.bone.matrix_local.to_quaternion()
    transform = orientation.to_matrix().to_4x4()
    transform.translation = foot.head
    foot.matrix = transform
    bpy.context.view_layer.update()


def pose_upper_body(bones, breath, twist, swing):
    set_rotation(bones["Spine"], X_AXIS, 1 + .6 * breath)
    set_rotation(bones["Chest"], Z_AXIS, twist)
    set_rotation(bones["Neck"], X_AXIS, -.55 * breath)
    set_rotation(bones["Head"], Z_AXIS, -.42 * twist)

    for side, sign in SIDES:
        shoulder = bones[f"Upper arm.{side}"]
        relax = Quaternion(Y_AXIS, math.radians(sign * 13.5))
        stride = Quaternion(X_AXIS, math.radians(sign * swing + 1.5))
        shoulder.rotation_quaternion = (
            shoulder.bone.matrix_local.to_quaternion().inverted()
            @ stride @ relax @ shoulder.bone.matrix_local.to_quaternion()
        )
        set_rotation(bones[f"Forearm.{side}"], X_AXIS, -9 - max(0, -sign * swing) * .30)
        set_rotation(bones[f"Hand.{side}"], X_AXIS, sign * swing * .14)


def contact_curve(phase):
    stance = .61
    forward = -.286
    back = .318
    if phase < stance:
        t = phase / stance
        y = forward + (back - forward) * t
        pitch = -10 * (1 - smooth(0, .20, t)) + 31 * smooth(.69, 1, t)
        lift = 0
    else:
        t = (phase - stance) / (1 - stance)
        y = back + (forward - back) * smooth(0, 1, t)
        pitch = 31 - 48 * smooth(0, .73, t) + 7 * smooth(.73, 1, t)
        lift = .111 * math.sin(math.pi * t) ** 1.4
    sole_clearance = .157 * max(0, math.sin(math.radians(pitch)))
    sole_clearance += .056 * max(0, -math.sin(math.radians(pitch)))
    sole_clearance += .005 * smooth(0, 10, abs(pitch))
    return y, .107 + lift + sole_clearance, pitch


def idle_pose(bones, phase):
    breath = math.sin(phase * math.tau)
    set_rotation(bones["Pelvis"], Y_AXIS, .40 * breath)
    pose_upper_body(bones, breath, .65 * breath, .40 * breath)
    bpy.context.view_layer.update()
    for side, sign in SIDES:
        ankle = Vector((sign * .154, .036, .107))
        position_leg(bones, side, sign, ankle, 0)


def walk_pose(bones, phase):
    cycle = math.tau * phase
    sway = math.sin(cycle)
    swing = math.cos(cycle)
    pelvis = bones["Pelvis"]
    local = pelvis.bone.matrix_local.to_quaternion().inverted()
    pelvis.location = local @ Vector((.018 * sway, 0, -.038 - .017 * math.cos(2 * cycle + .19)))
    set_rotation(pelvis, Z_AXIS, -4.5 * swing)
    pose_upper_body(bones, .45 * math.sin(2 * cycle), 8 * swing, 16 * swing)
    bpy.context.view_layer.update()

    for side, sign in SIDES:
        foot_phase = (phase + (.5 if side == "R" else 0)) % 1
        y, z, pitch = contact_curve(foot_phase)
        x = sign * (.154 - .012 * math.sin(math.pi * foot_phase))
        position_leg(bones, side, sign, Vector((x, y, z)), pitch)
        coat = bones[f"Coat.{side}"]
        # A leading thigh needs more clearance than the trailing thigh.
        pitch = -16 * max(0, (.02 - y) / .31) + 11 * max(0, (y - .02) / .30)
        set_rotation(coat, X_AXIS, pitch)


def key_clip(rig, name, frames, pose):
    animation = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    animation.action = action
    bones = rig.pose.bones
    for index in range(frames + 1):
        for bone in bones:
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = (1, 0, 0, 0)
            bone.location = (0, 0, 0)
        pose(bones, (index % frames) / frames)
        for bone in bones:
            if bone.name != "Root":
                bone.keyframe_insert(data_path="rotation_quaternion", frame=index + 1, group=bone.name)
        bones["Pelvis"].keyframe_insert(data_path="location", frame=index + 1, group="Pelvis")
    for channelbag in action.layers[0].strips[0].channelbags:
        for curve in channelbag.fcurves:
            for key in curve.keyframe_points:
                key.interpolation = "LINEAR"
    slot = animation.action_slot
    animation.action = None
    return action, slot


def check_poses(rig, mesh, destination):
    destination.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 760
    scene.render.resolution_y = 760
    scene.render.resolution_percentage = 100
    scene.display.shading.color_type = "TEXTURE"
    scene.render.image_settings.file_format = "PNG"
    scenes = (
        ("idle-front", (0, -3, .86), "Idle", 18),
        ("idle-back", (0, 3, .86), "Idle", 37),
        ("walk-contact", (3, -.35, .91), "Walk", 1),
        ("walk-passing", (3, -.35, .91), "Walk", 8),
        ("walk-rear", (2.1, 2.4, 1.25), "Walk", 16),
    )
    for label, viewpoint, clip, frame in scenes:
        bpy.ops.object.camera_add(location=viewpoint)
        camera = bpy.context.object
        camera.rotation_euler = (Vector((0, 0, .85)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.type = "ORTHO"
        camera.data.ortho_scale = 1.90
        scene.camera = camera
        for track in rig.animation_data.nla_tracks:
            track.mute = track.name != clip
        scene.frame_set(frame)
        evaluated = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        print(f"{label}: minimum vertex Z {min(v.co.z for v in evaluated.data.vertices):.4f}")
        scene.render.filepath = str(destination / f"{label}.png")
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(camera, do_unlink=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview-dir", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    mesh, rig = build_rig()
    skin_mesh(mesh, rig)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = FPS * 3 + 1
    idle, idle_slot = key_clip(rig, "Idle", FPS * 3, idle_pose)
    walk, walk_slot = key_clip(rig, "Walk", WALK_FRAMES, walk_pose)
    for action, slot in ((idle, idle_slot), (walk, walk_slot)):
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        strip = track.strips.new(action.name, 1, action)
        strip.action_slot = slot

    scene.frame_set(1)
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public/models/cassim-opening.glb"),
        export_format="GLB",
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
        export_def_bones=True,
    )

    rig.animation_data.nla_tracks["Walk"].mute = True
    scene.frame_set(1)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                view = area.spaces.active.region_3d
                view.view_location = (0, 0, .85)
                view.view_distance = 3.2
                view.view_rotation = Quaternion(X_AXIS, math.radians(84))
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    source = ROOT / "sources/3d/cassim-opening.blend"
    source.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(source), compress=True)

    if args.preview_dir:
        check_poses(rig, mesh, args.preview_dir)


if __name__ == "__main__":
    main()
