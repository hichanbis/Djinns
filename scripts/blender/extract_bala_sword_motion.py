"""Extract the CC0 sword reference used by the Bala choreography.

Run with Blender 5.3:
    blender --background --python scripts/blender/extract_bala_sword_motion.py -- UAL2_Standard_RM.glb
"""

import hashlib
import json
import sys
from pathlib import Path

import bpy


SOURCE_SHA256 = "814eee878f82934992d3ea746c539df25e981487109c591f5efbb8dd03286f99"
CLIPS = ("Sword_Regular_A_Rec", "Sword_Regular_B_Rec", "Sword_Block")
JOINTS = ("root", "pelvis", "spine_01", "spine_03", "neck_01", "Head") + tuple(
    f"{joint}_{side}"
    for side in ("l", "r")
    for joint in ("thigh", "calf", "foot", "ball", "upperarm", "lowerarm", "hand",
                  "middle_01", "index_01", "pinky_01")
)


def points(rig, *, rest=False):
    bones = rig.data.bones if rest else rig.pose.bones
    coords = [bones[name].head_local if rest else bones[name].head for name in JOINTS]
    return [[round(value, 5) for value in (rig.matrix_world @ coordinate)] for coordinate in coords]


def main(source):
    if hashlib.sha256(source.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("Expected the Standard root-motion glTF from Quaternius UAL2")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(source))
    rig, = (obj for obj in scene.objects if obj.type == "ARMATURE")
    animation = rig.animation_data
    animation.use_nla = False
    tracks = {}
    for name in CLIPS:
        strip = animation.nla_tracks[name].strips[0]
        animation.action = strip.action
        animation.action_slot = strip.action_slot
        start, end = (round(value) for value in strip.action.frame_range)
        samples = []
        for frame in range(start, end + 1):
            scene.frame_set(frame)
            samples.append(points(rig))
        rows = ",\n".join("    " + json.dumps(frame, separators=(",", ":")) for frame in samples)
        tracks[name] = f'  "{name}": [\n{rows}\n  ]'

    metadata = {
        "author": "Quaternius",
        "package": "Universal Animation Library 2 [Standard]",
        "source": "https://quaternius.com/packs/universalanimationlibrary2.html",
        "download": "https://quaternius.itch.io/universal-animation-library-2",
        "sourceFile": source.name,
        "sourceSha256": SOURCE_SHA256,
        "license": "https://creativecommons.org/publicdomain/zero/1.0/",
        "fps": scene.render.fps,
        "joints": JOINTS,
        "rest": points(rig, rest=True),
    }
    lines = json.dumps(metadata, indent=2).removesuffix("\n}")
    output = Path(__file__).resolve().parents[2] / "sources/3d/quaternius-bala-sword.json"
    output.write_text(f'{lines},\n' + ",\n".join(tracks.values()) + "\n}\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main(Path(sys.argv[sys.argv.index("--") + 1]))
