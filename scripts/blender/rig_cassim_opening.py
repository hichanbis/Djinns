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
from mathutils import Euler, Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from opening_export import export_cel_gltf


ROOT = Path(__file__).resolve().parents[2]
X_AXIS = Vector((1, 0, 0))
SIDES = (("L", 1), ("R", -1))
FPS = 30
IDLE_FRAMES = 108
WALK_FRAMES = 35
RUN_FRAMES = 22
TALK_FRAMES = 72

WALK_STANCE = .61
RUN_STANCE = .416
WALK_SPEED = .85
RUN_SPEED = 2.95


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
        knuckles = point(.455, -.076, .812)
        finger_joint = point(.474, -.079, .767)
        bone(f"Fingers.{side}", knuckles, finger_joint, f"Hand.{side}")
        bone(f"Fingertips.{side}", finger_joint, point(.478, -.084, .724), f"Fingers.{side}")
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
    fingers = smooth(.431, .459, width) * (1 - smooth(.786, .819, z))
    fingertips = 1 - smooth(.749, .780, z)
    add(f"Clavicle.{side}", arm * arm_blend)
    add(f"Upper arm.{side}", arm * (1 - arm_blend) * (1 - forearm))
    add(f"Forearm.{side}", arm * (1 - arm_blend) * forearm * (1 - hand))
    palm = arm * (1 - arm_blend) * forearm * hand
    add(f"Hand.{side}", palm * (1 - fingers))
    add(f"Fingers.{side}", palm * fingers * (1 - fingertips))
    add(f"Fingertips.{side}", palm * fingers * fingertips)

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
    garment_height = smooth(.410, .471, z)
    garment_surface = max(
        smooth(.088, .128, abs(y - .012)),
        smooth(.177, .220, width),
        (1 - smooth(.015, .104, width)) * smooth(.071, .122, y),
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


def set_angles(bone, pitch=0, roll=0, yaw=0, offset=False):
    basis = bone.bone.matrix_local.to_quaternion()
    rotation = Euler(tuple(math.radians(angle) for angle in (pitch, roll, yaw))).to_quaternion()
    local_rotation = basis.inverted() @ rotation @ basis
    bone.rotation_quaternion = bone.rotation_quaternion @ local_rotation if offset else local_rotation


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


def pose_arms(bones, swing, elbow_bend, shoulder_release, effort):
    for side, sign in SIDES:
        arm_swing = sign * swing
        forward = max(0, -arm_swing)
        set_angles(bones[f"Clavicle.{side}"], roll=sign * shoulder_release, yaw=-arm_swing * .07)
        set_angles(
            bones[f"Upper arm.{side}"],
            pitch=arm_swing - effort * 4,
            roll=sign * (12.8 - effort * 3.5 + forward * .065),
            yaw=sign * effort * -5,
        )
        set_angles(bones[f"Forearm.{side}"], pitch=-elbow_bend - .39 * forward, roll=sign * 2.5 * effort)
        set_angles(bones[f"Hand.{side}"], pitch=-arm_swing * .12, yaw=sign * effort * 3)
        set_angles(bones[f"Fingers.{side}"], roll=sign * (12 + 15 * effort))
        set_angles(bones[f"Fingertips.{side}"], roll=sign * (10 + 22 * effort))


def ankle_from_sole(y, lift, pitch):
    # Measured heel and toe distances in the rest mesh. Rotate around the sole
    # edge so toe-off does not drag the boot backwards or lift it off the sand.
    edge = -.191 if pitch >= 0 else .077
    sine = math.sin(math.radians(pitch))
    cosine = math.cos(math.radians(pitch))
    ankle_y = y + edge * (1 - cosine) - .106 * sine
    ankle_z = .001 - edge * sine + .106 * cosine
    return ankle_y, ankle_z + lift, pitch


def swing_position(t, forward, back, ground_speed):
    # Cubic swing with the same rearward speed as the planted foot at each
    # boundary. The toe can finish its reach before taking the character's weight.
    reverse = 3 * t**2 - 2 * t**3
    tangent = t * (1 - t) * (1 - 2 * t)
    return back + (forward - back) * reverse + ground_speed * tangent


def walk_contact(phase):
    forward = -.286
    back = forward + WALK_SPEED * WALK_FRAMES / FPS * WALK_STANCE
    if phase < WALK_STANCE:
        t = phase / WALK_STANCE
        y = forward + (back - forward) * t
        pitch = -10 * (1 - smooth(0, .19, t)) + 34 * smooth(.67, 1, t)
        lift = 0
    else:
        t = (phase - WALK_STANCE) / (1 - WALK_STANCE)
        y = swing_position(t, forward, back, WALK_SPEED * WALK_FRAMES / FPS * (1 - WALK_STANCE))
        pitch = 34 - 46 * smooth(0, .75, t) + 2 * smooth(.75, 1, t)
        lift = .123 * math.sin(math.pi * t) ** 1.4
    return ankle_from_sole(y, lift, pitch)


def run_contact(phase):
    forward = -.345
    back = forward + RUN_SPEED * RUN_FRAMES / FPS * RUN_STANCE
    if phase < RUN_STANCE:
        t = phase / RUN_STANCE
        y = forward + (back - forward) * t
        pitch = -4 * (1 - smooth(0, .22, t)) + 56 * smooth(.47, 1, t)
        lift = 0
    else:
        t = (phase - RUN_STANCE) / (1 - RUN_STANCE)
        y = swing_position(t, forward, back, RUN_SPEED * RUN_FRAMES / FPS * (1 - RUN_STANCE))
        pitch = 56 - 64 * smooth(.15, .81, t) + 4 * smooth(.81, 1, t)
        lift = .327 * math.sin(math.pi * t**.74) ** 1.5
    return ankle_from_sole(y, lift, pitch)


def set_pelvis(bones, translation, pitch=0, roll=0, yaw=0):
    pelvis = bones["Pelvis"]
    pelvis.location = pelvis.bone.matrix_local.to_quaternion().inverted() @ Vector(translation)
    set_angles(pelvis, pitch, roll, yaw)


def idle_pose(bones, phase):
    cycle = phase * math.tau
    breath = math.sin(cycle)
    shift = math.cos(cycle - .55)
    set_pelvis(bones, (.014 + .010 * shift, .012, -.022 + .006 * breath), roll=1.1 + .8 * shift, yaw=-2)
    set_angles(bones["Spine"], pitch=1 + .9 * breath, roll=-.7 * shift)
    set_angles(bones["Chest"], pitch=.7 * breath, yaw=2.2 + 1.4 * shift)
    set_angles(bones["Neck"], pitch=-.8 * breath)
    set_angles(bones["Head"], pitch=.35 * shift, yaw=-1.2 + 1.5 * math.sin(cycle - .8))
    pose_arms(bones, 2.2 + 1.2 * breath, 12, 1.1 * shift, 0)
    bpy.context.view_layer.update()
    for side, sign in SIDES:
        ankle = Vector((sign * .15, .038 + sign * .046, .107))
        position_leg(bones, side, sign, ankle, 0)


def walk_pose(bones, phase):
    cycle = math.tau * phase
    sway = math.sin(cycle)
    swing = math.cos(cycle)
    step = math.sin(2 * cycle)
    set_pelvis(bones, (.019 * sway, 0, -.041 - .018 * math.cos(2 * cycle + .19)), roll=2.4 * sway, yaw=-5.4 * swing)
    set_angles(bones["Spine"], pitch=2.2 + .75 * step, roll=-1.4 * sway, yaw=3.0 * swing)
    set_angles(bones["Chest"], pitch=1.4 + .9 * step, roll=-1.1 * sway, yaw=5.8 * swing)
    set_angles(bones["Neck"], pitch=-1.1 * step, roll=-.6 * sway)
    set_angles(bones["Head"], pitch=-.45 * step, yaw=-2.4 * swing)
    pose_arms(bones, 18 * math.cos(cycle + .23), 13, 1.5 * sway, .2)
    bpy.context.view_layer.update()

    for side, sign in SIDES:
        foot_phase = (phase + (.5 if side == "R" else 0)) % 1
        y, z, pitch = walk_contact(foot_phase)
        swing_phase = max(0, (foot_phase - WALK_STANCE) / (1 - WALK_STANCE))
        x = sign * (.154 - .014 * math.sin(math.pi * swing_phase) ** 2)
        position_leg(bones, side, sign, Vector((x, y, z)), pitch)
        coat = bones[f"Coat.{side}"]
        # A leading thigh needs more clearance than the trailing thigh.
        pitch = -16 * max(0, (.02 - y) / .31) + 11 * max(0, (y - .02) / .30)
        set_rotation(coat, X_AXIS, pitch)


def run_pose(bones, phase):
    cycle = math.tau * phase
    swing = math.cos(cycle)
    sway = math.sin(cycle)
    step = 2 * cycle
    height = -.058 + .042 * math.cos(step + math.tau * .11 * 2)
    set_pelvis(bones, (.019 * sway, -.024, height), pitch=4, roll=2.9 * sway, yaw=-6.1 * swing)
    set_angles(bones["Spine"], pitch=7.0 - 1.8 * math.sin(step), roll=-1.5 * sway, yaw=3.6 * swing)
    set_angles(bones["Chest"], pitch=5.2 - 1.9 * math.sin(step - .24), roll=-1.8 * sway, yaw=7.8 * swing)
    set_angles(bones["Neck"], pitch=-5.2 + 1.05 * math.sin(step), roll=-.4 * sway)
    set_angles(bones["Head"], pitch=-5.3 + .8 * math.sin(step - .45), yaw=-3.9 * swing)
    pose_arms(bones, 30 * math.cos(cycle + .24), 61, 1.85 * sway, 1)
    bpy.context.view_layer.update()

    for side, sign in SIDES:
        foot_phase = (phase + (.5 if side == "R" else 0)) % 1
        y, z, pitch = run_contact(foot_phase)
        swing_phase = max(0, (foot_phase - RUN_STANCE) / (1 - RUN_STANCE))
        x = sign * (.144 - .019 * math.sin(math.pi * swing_phase) ** 2)
        position_leg(bones, side, sign, Vector((x, y, z)), pitch)
        # The coat lifts behind the leg with a delayed recoil on foot strike.
        echo = math.sin(math.tau * (foot_phase - .16))
        thigh = bones[f"Thigh.{side}"]
        direction = thigh.tail - thigh.head
        knee_forward = math.degrees(math.atan2(-direction.y, -direction.z))
        clearance = .71 * max(0, knee_forward)
        set_angles(bones[f"Coat.{side}"], pitch=11 - clearance + 6 * echo, roll=-sign * 3, yaw=sign * 2.5 * echo)


def talk_pose(bones, phase):
    idle_pose(bones, 0)
    wary = smooth(.00, .21, phase) * (1 - smooth(.38, .56, phase))
    decisive = smooth(.44, .68, phase) * (1 - smooth(.77, 1, phase))
    nod = math.sin(math.pi * smooth(.52, .78, phase))
    set_angles(bones["Spine"], pitch=1.7 * decisive, roll=1.6 * wary, yaw=-1.4 * wary, offset=True)
    set_angles(bones["Chest"], pitch=1.5 * decisive, roll=-1.7 * decisive, yaw=-3.9 * wary + 3.0 * decisive, offset=True)
    set_angles(bones["Head"], pitch=-2.8 * wary + 5.2 * nod, yaw=-5.2 * wary + 1.8 * decisive, offset=True)
    set_angles(bones["Upper arm.R"], pitch=-8.5 * wary - 16 * decisive, roll=5.0 * decisive, offset=True)
    set_angles(bones["Forearm.R"], pitch=-21 * wary - 39 * decisive, roll=-7 * decisive, yaw=5 * decisive, offset=True)
    set_angles(bones["Hand.R"], pitch=9 * decisive, yaw=-7 * decisive, offset=True)
    set_angles(bones["Fingers.R"], roll=9 * decisive, offset=True)


def key_clip(rig, name, frames, pose, loop=True):
    animation = rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    animation.action = action
    bones = rig.pose.bones
    previous_rotations = {}
    for index in range(frames + 1):
        for bone in bones:
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = (1, 0, 0, 0)
            bone.location = (0, 0, 0)
        phase = (index % frames if loop else index) / frames
        pose(bones, phase)
        for bone in bones:
            if bone.name != "Root":
                rotation = bone.rotation_quaternion.copy()
                if bone.name in previous_rotations:
                    rotation.make_compatible(previous_rotations[bone.name])
                    bone.rotation_quaternion = rotation
                previous_rotations[bone.name] = rotation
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
    scene.render.resolution_x = 620
    scene.render.resolution_y = 620
    scene.render.resolution_percentage = 100
    scene.display.shading.color_type = "TEXTURE"
    scene.render.image_settings.file_format = "PNG"
    scenes = (
        ("idle-front", (0, -3, .86), "Idle", 18),
        ("idle-back", (0, 3, .86), "Idle", 37),
        ("walk-contact", (3, -.35, .91), "Walk", 1),
        ("walk-passing", (3, -.35, .91), "Walk", 10),
        ("run-contact", (3, -.35, .91), "Run", 1),
        ("run-compressed", (3, -.35, .91), "Run", 4),
        ("run-passing", (3, -.35, .91), "Run", 7),
        ("run-flight", (3, -.35, .91), "Run", 11),
        ("run-front", (1.45, -2.6, 1.12), "Run", 4),
        ("run-rear", (2.1, 2.4, 1.25), "Run", 18),
        ("talk", (1.45, -2.6, 1.12), "Talk", 49),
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
    scene.frame_end = IDLE_FRAMES + 1
    clips = (
        key_clip(rig, "Idle", IDLE_FRAMES, idle_pose),
        key_clip(rig, "Walk", WALK_FRAMES, walk_pose),
        key_clip(rig, "Run", RUN_FRAMES, run_pose),
        key_clip(rig, "Talk", TALK_FRAMES, talk_pose, loop=False),
    )
    for action, slot in clips:
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        strip = track.strips.new(action.name, 1, action)
        strip.action_slot = slot

    scene.frame_set(1)
    export_cel_gltf(
        mesh,
        filepath=str(ROOT / "public/models/cassim-opening.glb"),
        export_format="GLB",
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
        export_def_bones=True,
    )

    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != "Idle"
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
