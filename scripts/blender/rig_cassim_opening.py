"""Rig the existing Cassim model and export the exploration animation clips.

Run with Blender 5.3:
    blender --background --python scripts/blender/rig_cassim_opening.py
Use -- --preview-dir <directory> to also render pose checks.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cassim_hands import build_finger_bones, create_grip_guides, digit_weights, fit_held_prop, pose_fingers, pose_relaxed_fingers
from opening_export import export_cel_gltf
from hero_battle import add_hero_battle_motion


ROOT = Path(__file__).resolve().parents[2]
X_AXIS = Vector((1, 0, 0))
Z_AXIS = Vector((0, 0, 1))
SIDES = (("L", 1), ("R", -1))
FPS = 30
IDLE_FRAMES = 108
WALK_FRAMES = 35
TALK_FRAMES = 72

WALK_STANCE = .61
WALK_SPEED = .85
RUN_SPEED = 4.1
RUN_FRAMES = 20
RUN_STANCE = 8 / RUN_FRAMES
SOURCE_RUN_STANCE = 5 / 28


def build_rig():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "sources/3d/meshy-originals/cassim.glb"))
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
    finger_collections = {
        "L": armature.collections.new("Doigts gauches"),
        "R": armature.collections.new("Doigts droits"),
    }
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
            joint.use_connect = (joint.head - joint.parent.tail).length < .0001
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
        build_finger_bones(bone, side, finger_collections[side])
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
    palm = arm * (1 - arm_blend) * forearm * hand
    if palm > 0:
        for joint, weight in digit_weights(point, side):
            add(joint, palm * weight)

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


def set_world_rotation(bone, rotation):
    transform = rotation.to_matrix().to_4x4()
    transform.translation = bone.head
    bone.matrix = transform
    bpy.context.view_layer.update()


def aim_at(bone, target):
    direction = bone.tail - bone.head
    rotation = direction.rotation_difference(target - bone.head)
    set_world_rotation(bone, rotation @ bone.matrix.to_quaternion())


def position_leg(bones, side, sign, ankle, pitch, *, running=False):
    thigh = bones[f"Thigh.{side}"]
    shin = bones[f"Shin.{side}"]
    foot = bones[f"Foot.{side}"]
    hip = thigh.head.copy()
    direction = (ankle - hip).normalized()
    distance = min((ankle - hip).length, thigh.length + shin.length - .0001)
    length_along_axis = (thigh.length**2 - shin.length**2 + distance**2) / (2 * distance)
    perpendicular_length = math.sqrt(max(0, thigh.length**2 - length_along_axis**2))
    # During a run the knee folds forward over the boot, without an outward pole.
    pole = Vector((0 if running else sign * .14, -1, 0))
    bend = (pole - direction * pole.dot(direction)).normalized()
    knee = hip + direction * length_along_axis + bend * perpendicular_length
    aim_at(thigh, knee)
    aim_at(shin, hip + direction * distance)

    rest_orientation = foot.bone.matrix_local.to_quaternion()
    if running:
        rest_direction = foot.bone.tail_local - foot.bone.head_local
        rest_yaw = math.atan2(rest_direction.x, -rest_direction.y)
        rest_orientation = Quaternion(Z_AXIS, -rest_yaw) @ rest_orientation
    orientation = Quaternion(X_AXIS, math.radians(pitch)) @ rest_orientation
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
            roll=sign * (23.0 + forward * .065),
            yaw=sign * effort * -5,
        )
        set_angles(bones[f"Forearm.{side}"], pitch=-elbow_bend - .39 * forward, roll=sign * 2.5 * effort)
        set_angles(bones[f"Hand.{side}"], pitch=-arm_swing * .12, yaw=sign * effort * 3)
        pose_relaxed_fingers(bones, side, .11 + .56 * effort)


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


def set_pelvis(bones, translation, pitch=0, roll=0, yaw=0):
    pelvis = bones["Pelvis"]
    pelvis.location = pelvis.bone.matrix_local.to_quaternion().inverted() @ Vector(translation)
    set_angles(pelvis, pitch, roll, yaw)


def idle_pose(bones, phase):
    cycle = phase * math.tau
    breath = math.sin(cycle)
    shift = math.cos(cycle - .55)
    set_pelvis(bones, (.014 + .008 * shift, .008, -.017 + .005 * breath), roll=1.1 + .55 * shift, yaw=-2)
    set_angles(bones["Spine"], pitch=1 + .9 * breath, roll=-.7 * shift)
    set_angles(bones["Chest"], pitch=.7 * breath, yaw=2.2 + 1.4 * shift)
    set_angles(bones["Neck"], pitch=-.8 * breath)
    set_angles(bones["Head"], pitch=.35 * shift, yaw=-1.2 + 1.5 * math.sin(cycle - .8))
    pose_arms(bones, 4.0 + 1.05 * breath, 13, .8 * shift, 0)
    bpy.context.view_layer.update()
    for side, sign in SIDES:
        ankle = Vector((sign * .108, .032 + sign * .035, .107))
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
        x = sign * (.112 - .016 * math.sin(math.pi * swing_phase) ** 2)
        position_leg(bones, side, sign, Vector((x, y, z)), pitch)
        coat = bones[f"Coat.{side}"]
        # A leading thigh needs more clearance than the trailing thigh.
        pitch = -16 * max(0, (.02 - y) / .31) + 11 * max(0, (y - .02) / .30)
        set_rotation(coat, X_AXIS, pitch)


def align_torso(bone, across, up, strength):
    right = across.normalized()
    back = up.cross(right).normalized()
    vertical = right.cross(back)
    orientation = Matrix((right, back, vertical)).transposed().to_quaternion()
    rest = bone.bone.matrix_local.to_quaternion()
    set_world_rotation(bone, Quaternion().slerp(orientation, strength) @ rest)


def run_plant(phase):
    t = phase / RUN_STANCE
    # In armature space the road goes towards +Y at the player's forward speed.
    # Both sole edges have fixed world positions, with continuous roll between them.
    heel_y = -.389 + RUN_SPEED * RUN_FRAMES / FPS * phase
    pitch = -8 * (1 - smooth(0, .23, t)) + 53 * smooth(.53, 1, t)
    return ankle_from_sole(heel_y - .077, 0, pitch)


def run_foot(motion, side, sign, phase):
    width = sign * .070
    if phase <= RUN_STANCE:
        y, z, pitch = run_plant(phase)
        return Vector((width, y, z)), pitch

    t = (phase - RUN_STANCE) / (1 - RUN_STANCE)
    offset = .5 if side == "R" else 0
    source_phase = SOURCE_RUN_STANCE + (1 - SOURCE_RUN_STANCE) * t - offset
    foot_key, ball_key = f"foot_{side.lower()}", f"ball_{side.lower()}"
    source = motion(source_phase)
    foot = source[foot_key]
    direction = source[ball_key] - foot
    source_pitch = -30.7 - math.degrees(math.atan2(direction.z, -direction.y))
    source_rad = math.radians(source_pitch)
    source_edge = -.151 if source_pitch >= 0 else .070
    source_height = foot.z + source_edge * math.sin(source_rad) - .104 * math.cos(source_rad) - .024

    takeoff_y, _, takeoff_pitch = run_plant(RUN_STANCE)
    landing_y, _, landing_pitch = run_plant(0)
    swing_distance = RUN_SPEED * RUN_FRAMES / FPS * (1 - RUN_STANCE)
    y = swing_position(t, landing_y, takeoff_y, .25 * swing_distance)
    original_takeoff = motion(SOURCE_RUN_STANCE - offset)[foot_key]
    original_landing = motion(1 - offset)[foot_key]
    recovery = foot - original_takeoff.lerp(original_landing, t)
    envelope = math.sin(math.pi * t) ** 2
    y += .33 * envelope * recovery.y
    width += sign * .007 * envelope

    pitch = min(72, max(-18, source_pitch))
    pitch = (1 - smooth(0, .22, t)) * takeoff_pitch + smooth(0, .22, t) * pitch
    pitch += (landing_pitch - pitch) * smooth(.71, 1, t)
    lift = max(0, source_height) * .54 * smooth(0, .25, t) * (1 - smooth(.72, 1, t))
    clearance = math.sin(math.pi * t)
    lift += .055 * clearance + .031 * math.sqrt(clearance) * (1 - clearance)
    _, z, _ = ankle_from_sole(0, lift, pitch)
    return Vector((width, y, z)), pitch


def fit_run_legs(bones, feet):
    lower_by = 0
    for side, _ in SIDES:
        thigh = bones[f"Thigh.{side}"]
        shin = bones[f"Shin.{side}"]
        hip_to_ankle = thigh.head - feet[side][0]
        reach = thigh.length + shin.length - .006
        vertical_reach = math.sqrt(max(0, reach**2 - hip_to_ankle.x**2 - hip_to_ankle.y**2))
        lower_by = max(lower_by, hip_to_ankle.z - vertical_reach)
    pelvis = bones["Pelvis"]
    pelvis.location -= pelvis.bone.matrix_local.to_quaternion().inverted() @ Vector((0, 0, lower_by))
    bpy.context.view_layer.update()


def retarget_run(bones, motion, phase):
    joints = motion(phase)
    stride = (phase * 2) % 1
    transfer = math.cos(math.tau * (phase - .19))
    compression = math.cos(math.tau * (stride - .075))
    set_pelvis(bones, (.026 * transfer, -.028, -.097 - .028 * compression))
    bpy.context.view_layer.update()
    hips = joints["thigh_l"] - joints["thigh_r"]
    shoulders = joints["upperarm_l"] - joints["upperarm_r"]
    align_torso(bones["Pelvis"], hips, joints["spine_01"] - joints["pelvis"], .48)
    align_torso(bones["Spine"], hips.lerp(shoulders, .55), joints["spine_03"] - joints["spine_01"], .67)
    align_torso(bones["Chest"], shoulders, joints["neck_01"] - joints["spine_03"], .68)
    align_torso(bones["Head"], shoulders, joints["Head"] - joints["neck_01"], .23)
    feet = {side: run_foot(motion, side, sign, (phase + (.5 if side == "R" else 0)) % 1)
            for side, sign in SIDES}
    fit_run_legs(bones, feet)

    for side, sign in SIDES:
        suffix = side.lower()
        upper = bones[f"Upper arm.{side}"]
        forearm = bones[f"Forearm.{side}"]
        hand = bones[f"Hand.{side}"]
        source_elbow = joints[f"lowerarm_{suffix}"]
        source_wrist = joints[f"hand_{suffix}"]
        upper_direction = source_elbow - joints[f"upperarm_{suffix}"]
        forearm_direction = source_wrist - source_elbow
        # A soft elbow lane and shoulder lead keep the arm swing close to the coat.
        set_angles(bones[f"Clavicle.{side}"], pitch=10 * upper_direction.y, yaw=sign * 1.8 * transfer)
        bpy.context.view_layer.update()
        upper_direction.x *= .37
        forearm_direction.x *= .56
        aim_at(upper, upper.head + upper_direction)
        aim_at(forearm, forearm.head + forearm_direction)
        hand_direction = joints[f"middle_01_{suffix}"] - source_wrist
        aim_at(hand, hand.head + hand_direction)
        pose_relaxed_fingers(bones, side, .46)

        ankle, pitch = feet[side]
        position_leg(bones, side, sign, ankle, pitch, running=True)
        foot_phase = phase + (.5 if side == "R" else 0)
        echo = math.sin(math.tau * (foot_phase - .16))
        thigh = bones[f"Thigh.{side}"]
        direction = thigh.tail - thigh.head
        knee_forward = math.degrees(math.atan2(-direction.y, -direction.z))
        clearance = .9 * max(0, knee_forward)
        set_angles(bones[f"Coat.{side}"], pitch=11 - clearance + 6 * echo, roll=-sign * 3, yaw=sign * 2.5 * echo)


def load_run():
    path = ROOT / "sources/3d/quaternius-jog.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    samples = []
    for values in data["frames"][:-1]:
        joints = dict(zip(data["joints"], map(Vector, values), strict=True))
        samples.append({joint: position - joints["root"] for joint, position in joints.items()})
    count = len(samples)

    def motion(phase):
        # The library starts one sample before the left foot lands. Sync it with Walk.
        sample = (phase * count + 1) % count
        index = math.floor(sample)
        return {joint: position.lerp(samples[(index + 1) % count][joint], sample - index)
                for joint, position in samples[index].items()}

    return RUN_FRAMES, lambda bones, phase: retarget_run(bones, motion, phase)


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
    pose_relaxed_fingers(bones, "R", .11 + .24 * decisive)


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
        ("run-compressed", (3, -.35, .91), "Run", 3),
        ("run-passing", (3, -.35, .91), "Run", 6),
        ("run-flight", (3, -.35, .91), "Run", 11),
        ("run-front", (0, -3, .86), "Run", 5),
        ("run-rear", (0, 3, .86), "Run", 8),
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


def check_hands(rig, props, destination):
    destination.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 620
    scene.render.resolution_y = 620
    scene.render.resolution_percentage = 100
    scene.display.shading.color_type = "TEXTURE"
    scene.render.image_settings.file_format = "PNG"
    samples = (
        ("battle-idle", "BattleIdle", 14, ("L", "R")),
        ("guard", "Guard", 24, ("L", "R")),
        ("calame-contact", "Attack", 12, ("L",)),
        ("sword-contact", "Ability", 12, ("R",)),
        ("support", "Support", 23, ("R",)),
    )
    for label, clip, frame, sides in samples:
        for track in rig.animation_data.nla_tracks:
            track.mute = track.name != clip
        scene.frame_set(frame)
        for prop in props:
            prop.hide_set(clip == "Support")
            prop.hide_render = clip == "Support"
        bpy.context.view_layer.update()

        for side in sides:
            hand = rig.pose.bones[f"Hand.{side}"]
            sign = 1 if side == "L" else -1
            palm_frame = hand.matrix.to_quaternion() @ hand.bone.matrix_local.to_quaternion().inverted()
            held = next(prop for prop in props if prop.parent_bone == hand.name)
            center = held.matrix_world.translation if clip != "Support" else hand.head.lerp(hand.tail, .7)
            for view, offset in (("outer", (sign * .9, -.68, .39)), ("palm", (-sign * .84, -.83, -.29))):
                bpy.ops.object.camera_add(location=center + palm_frame @ Vector(offset))
                camera = bpy.context.object
                camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
                camera.data.type = "ORTHO"
                camera.data.ortho_scale = .235
                camera.data.clip_start = (camera.location - center).length - .13
                scene.camera = camera
                scene.render.filepath = str(destination / f"{label}-{side.lower()}-{view}.png")
                bpy.ops.render.render(write_still=True)
                bpy.data.objects.remove(camera, do_unlink=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview-dir", type=Path)
    parser.add_argument("--hands-preview-dir", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    mesh, rig = build_rig()
    skin_mesh(mesh, rig)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = IDLE_FRAMES + 1
    run_frames, run_pose = load_run()
    clips = (
        key_clip(rig, "Idle", IDLE_FRAMES, idle_pose),
        key_clip(rig, "Walk", WALK_FRAMES, walk_pose),
        key_clip(rig, "Run", run_frames, run_pose),
        key_clip(rig, "Talk", TALK_FRAMES, talk_pose, loop=False),
    )
    for action, slot in clips:
        track = rig.animation_data.nla_tracks.new()
        track.name = action.name
        strip = track.strips.new(action.name, 1, action)
        strip.action_slot = slot

    battle_props = add_hero_battle_motion(rig, "Cassim", fit_held_prop=fit_held_prop, pose_fingers=pose_fingers)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    scene.frame_set(1)
    (ROOT / "sources/3d/archives").mkdir(parents=True, exist_ok=True)
    export_cel_gltf(
        mesh,
        props=battle_props,
        filepath=str(ROOT / "sources/3d/archives/cassim-opening.glb"),
        export_format="GLB",
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
        export_def_bones=True,
    )

    for prop in battle_props:
        prop.hide_set(True)
    create_grip_guides(battle_props)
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
    if args.hands_preview_dir:
        check_hands(rig, battle_props, args.hands_preview_dir)


if __name__ == "__main__":
    main()
