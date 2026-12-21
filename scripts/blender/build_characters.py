import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from lib_stylized import (
    add_calame,
    add_capsule,
    add_cone,
    add_empty,
    add_scimitar,
    add_sphere,
    add_torus,
    export_glb,
    make_material,
    reset_scene,
)

OUT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "sources", "3d", "archives", "procedural-prototypes"))


def build_cassim():
    reset_scene()
    root = add_empty("CassimRoot")

    # Materials matching Cassim & Mahdi.jpeg
    skin = make_material("Skin", (0.85, 0.60, 0.43, 1.0))
    hair = make_material("Hair", (0.09, 0.08, 0.12, 1.0))
    shirt = make_material("Shirt", (0.86, 0.80, 0.69, 1.0))
    vest = make_material("VestBlue", (0.16, 0.28, 0.54, 1.0))
    sash = make_material("SashRed", (0.64, 0.16, 0.16, 1.0))
    pants = make_material("Pants", (0.20, 0.18, 0.20, 1.0))
    leather = make_material("Leather", (0.31, 0.19, 0.11, 1.0))
    steel = make_material("Steel", (0.76, 0.80, 0.85, 1.0))
    brass = make_material("Brass", (0.78, 0.62, 0.26, 1.0))
    calame_glow = make_material("CalameGlow", (0.45, 0.78, 1.0, 1.0), emissive=(0.25, 0.68, 1.0, 1.0), emissive_strength=1.8)

    # Torso & Vest
    torso = add_empty("Torso", (0, 0, 1.05), parent=root)
    add_capsule("ShirtTorso", (0, 0, 0.14), 0.18, 0.34, shirt, parent=torso)
    add_capsule("BlueVest", (0, -0.01, 0.15), 0.195, 0.30, vest, parent=torso)
    # Shoulder pads / vest trim
    add_sphere("ShoulderPadL", (-0.21, 0, 0.31), 0.085, leather, scale=(1.1, 1.0, 0.65), parent=torso)
    add_sphere("ShoulderPadR", (0.21, 0, 0.31), 0.085, leather, scale=(1.1, 1.0, 0.65), parent=torso)
    # Red sash & belt
    add_torus("RedSash", (0, 0, -0.05), 0.17, 0.045, sash, parent=torso, scale=(1.08, 0.88, 1.2))
    # Lower coat tails
    add_cone("CoatSkirt", (0, 0, -0.18), 0.25, 0.19, 0.28, vest, parent=torso)

    # Head & stylized hair
    head = add_empty("Head", (0, 0, 1.50), parent=root)
    add_sphere("Skull", (0, 0, 0.14), 0.155, skin, scale=(0.95, 1.0, 1.12), parent=head)
    add_sphere("HairCap", (0, 0.02, 0.20), 0.165, hair, scale=(1.02, 1.06, 0.92), parent=head)
    for idx, (hx, hy, hz, rx, ry, rz) in enumerate([
        (-0.08, -0.12, 0.22, 0.5, 0.2, 0.3),
        (0.06, -0.13, 0.24, 0.6, -0.2, -0.2),
        (0.0, 0.10, 0.28, -0.4, 0.0, 0.0),
        (-0.14, 0.02, 0.18, 0.1, 0.5, 0.2),
        (0.14, 0.02, 0.18, 0.1, -0.5, -0.2),
    ]):
        add_cone(f"HairSpike_{idx}", (hx, hy, hz), 0.055, 0.008, 0.14, hair, parent=head, rotation=(rx, ry, rz))

    # Arms (pivoted at shoulders)
    arm_l = add_empty("ArmL", (-0.25, 0, 1.35), parent=root)
    add_capsule("SleeveL", (0, 0, -0.12), 0.062, 0.18, shirt, parent=arm_l)
    add_capsule("ForearmL", (0, 0, -0.34), 0.05, 0.18, leather, parent=arm_l)
    add_sphere("HandL", (0, 0, -0.48), 0.048, skin, parent=arm_l)
    add_calame("Calame", (0, -0.04, -0.50), brass, calame_glow, parent=arm_l)

    arm_r = add_empty("ArmR", (0.25, 0, 1.35), parent=root)
    add_capsule("SleeveR", (0, 0, -0.12), 0.062, 0.18, shirt, parent=arm_r)
    add_capsule("ForearmR", (0, 0, -0.34), 0.05, 0.18, leather, parent=arm_r)
    add_sphere("HandR", (0, 0, -0.48), 0.048, skin, parent=arm_r)
    scim = add_scimitar("ScimitarR", (0, -0.05, -0.50), steel, brass, parent=arm_r, scale=0.85)
    scim.rotation_euler = (-math.pi / 2.2, 0, 0)

    # Legs (pivoted at hips)
    for side, sx in [("L", -0.11), ("R", 0.11)]:
        leg = add_empty(f"Leg{side}", (sx, 0, 0.86), parent=root)
        add_capsule(f"Thigh{side}", (0, 0, -0.22), 0.082, 0.28, pants, parent=leg)
        add_capsule(f"Boot{side}", (0, 0, -0.56), 0.072, 0.28, leather, parent=leg)
        add_sphere(f"Foot{side}", (0, -0.05, -0.78), 0.075, leather, scale=(0.95, 1.45, 0.65), parent=leg)

    export_glb(os.path.join(OUT_DIR, "cassim.glb"))


def build_mahdi():
    reset_scene()
    root = add_empty("MahdiRoot")

    skin = make_material("Skin", (0.88, 0.68, 0.54, 1.0))
    hair = make_material("HairBlond", (0.86, 0.68, 0.28, 1.0))
    bandana = make_material("Bandana", (0.76, 0.66, 0.42, 1.0))
    shirt = make_material("Shirt", (0.88, 0.84, 0.74, 1.0))
    vest = make_material("VestBlue", (0.20, 0.34, 0.60, 1.0))
    pants = make_material("PantsPatch", (0.34, 0.28, 0.24, 1.0))
    leather = make_material("Leather", (0.38, 0.24, 0.14, 1.0))
    steel = make_material("Steel", (0.78, 0.82, 0.88, 1.0))
    brass = make_material("Brass", (0.82, 0.66, 0.28, 1.0))
    glass = make_material("Glasses", (0.72, 0.88, 0.96, 1.0))

    # Slightly shorter (14 years old)
    torso = add_empty("Torso", (0, 0, 0.92), parent=root)
    add_capsule("ShirtTorso", (0, 0, 0.12), 0.16, 0.28, shirt, parent=torso)
    add_capsule("BlueVest", (0, -0.01, 0.13), 0.17, 0.25, vest, parent=torso)
    add_torus("Belt", (0, 0, -0.04), 0.155, 0.032, leather, parent=torso, scale=(1.05, 0.85, 1.1))
    # Crossbody pouch
    add_sphere("Pouch", (-0.16, -0.05, -0.05), 0.07, leather, scale=(0.8, 0.7, 1.1), parent=torso)

    head = add_empty("Head", (0, 0, 1.32), parent=root)
    add_sphere("Skull", (0, 0, 0.13), 0.145, skin, scale=(0.95, 1.0, 1.08), parent=head)
    add_sphere("HairCap", (0, 0.02, 0.19), 0.155, hair, scale=(1.04, 1.04, 0.90), parent=head)
    add_torus("Headband", (0, 0, 0.20), 0.145, 0.026, bandana, parent=head, scale=(1.02, 1.06, 1.0))
    # Round glasses
    add_torus("GlassL", (-0.055, -0.14, 0.135), 0.035, 0.006, glass, parent=head, rotation=(math.pi / 2, 0, 0))
    add_torus("GlassR", (0.055, -0.14, 0.135), 0.035, 0.006, glass, parent=head, rotation=(math.pi / 2, 0, 0))

    arm_l = add_empty("ArmL", (-0.22, 0, 1.18), parent=root)
    add_capsule("SleeveL", (0, 0, -0.10), 0.055, 0.15, shirt, parent=arm_l)
    add_capsule("ForearmL", (0, 0, -0.28), 0.045, 0.15, skin, parent=arm_l)
    add_sphere("HandL", (0, 0, -0.40), 0.042, skin, parent=arm_l)

    arm_r = add_empty("ArmR", (0.22, 0, 1.18), parent=root)
    add_capsule("SleeveR", (0, 0, -0.10), 0.055, 0.15, shirt, parent=arm_r)
    add_capsule("ForearmR", (0, 0, -0.28), 0.045, 0.15, skin, parent=arm_r)
    add_sphere("HandR", (0, 0, -0.40), 0.042, skin, parent=arm_r)
    scim = add_scimitar("ScimitarR", (0, -0.04, -0.42), steel, brass, parent=arm_r, scale=0.72)
    scim.rotation_euler = (-math.pi / 2.2, 0, 0)

    for side, sx in [("L", -0.095), ("R", 0.095)]:
        leg = add_empty(f"Leg{side}", (sx, 0, 0.76), parent=root)
        add_capsule(f"LegMesh{side}", (0, 0, -0.32), 0.068, 0.48, pants, parent=leg)
        add_sphere(f"Sandal{side}", (0, -0.04, -0.71), 0.065, leather, scale=(0.95, 1.4, 0.55), parent=leg)

    export_glb(os.path.join(OUT_DIR, "mahdi.glb"))


def build_ifrit():
    reset_scene()
    root = add_empty("IfritRoot")

    obsidian = make_material("ObsidianSkin", (0.14, 0.10, 0.12, 1.0))
    lava = make_material("LavaCore", (1.0, 0.42, 0.08, 1.0), emissive=(1.0, 0.35, 0.05, 1.0), emissive_strength=2.2)
    flame = make_material("FlameVortex", (1.0, 0.62, 0.12, 1.0), emissive=(1.0, 0.48, 0.08, 1.0), emissive_strength=1.6)
    eye_glow = make_material("EyeGlow", (1.0, 0.90, 0.25, 1.0), emissive=(1.0, 0.85, 0.18, 1.0), emissive_strength=2.8)
    gold = make_material("GoldTrim", (0.84, 0.62, 0.22, 1.0))

    # Floating upper body
    torso = add_empty("Torso", (0, 0, 1.45), parent=root)
    add_sphere("Chest", (0, 0, 0.22), 0.32, obsidian, scale=(1.15, 0.82, 1.1), parent=torso)
    add_sphere("LavaChestCore", (0, -0.14, 0.22), 0.15, lava, scale=(1.1, 0.5, 0.9), parent=torso)
    add_torus("WaistRing", (0, 0, -0.05), 0.18, 0.04, gold, parent=torso)

    # Swirling flame tail instead of legs
    add_cone("FlameTailTop", (0, 0, -0.35), 0.22, 0.10, 0.55, flame, parent=torso, rotation=(math.pi, 0, 0))
    add_cone("FlameTailTip", (0, 0.06, -0.78), 0.11, 0.01, 0.42, lava, parent=torso, rotation=(math.pi - 0.2, 0, 0))
    add_torus("FlameSwirl", (0, 0, -0.38), 0.26, 0.035, lava, parent=torso, rotation=(0.25, 0.15, 0))

    # Head & curved horns
    head = add_empty("Head", (0, 0, 1.96), parent=root)
    add_sphere("Skull", (0, 0, 0.12), 0.17, obsidian, scale=(0.92, 1.0, 1.15), parent=head)
    add_sphere("EyeL", (-0.065, -0.15, 0.13), 0.028, eye_glow, scale=(1.3, 0.6, 0.7), parent=head)
    add_sphere("EyeR", (0.065, -0.15, 0.13), 0.028, eye_glow, scale=(1.3, 0.6, 0.7), parent=head)
    # Horns
    for side, sx, rz in [("L", -0.12, 0.45), ("R", 0.12, -0.45)]:
        add_cone(f"HornBase{side}", (sx, 0.02, 0.28), 0.048, 0.025, 0.20, obsidian, parent=head, rotation=(-0.2, 0, rz))
        add_cone(f"HornTip{side}", (sx * 1.55, 0.06, 0.43), 0.025, 0.004, 0.16, lava, parent=head, rotation=(0.15, 0, rz * 0.4))

    # Muscular arms + flame gauntlets
    for side, sx in [("L", -0.38), ("R", 0.38)]:
        arm = add_empty(f"Arm{side}", (sx, 0, 1.74), parent=root)
        add_sphere(f"Shoulder{side}", (0, 0, 0), 0.11, obsidian, parent=arm)
        add_capsule(f"UpperArm{side}", (0, 0, -0.14), 0.08, 0.22, obsidian, parent=arm)
        add_capsule(f"Forearm{side}", (0, -0.05, -0.36), 0.075, 0.22, lava, parent=arm, rotation=(0.35, 0, 0))
        add_sphere(f"Hand{side}", (0, -0.13, -0.53), 0.085, flame, parent=arm)

    export_glb(os.path.join(OUT_DIR, "ifrit.glb"))


if __name__ == "__main__":
    os.makedirs(OUT_DIR, exist_ok=True)
    build_cassim()
    build_mahdi()
    build_ifrit()
    print("All character models built successfully.")
