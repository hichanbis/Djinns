"""Extract the source joint motion for Cassim from the CC0 Quaternius library.

Run with Blender 5.3:
    blender --background --python scripts/blender/extract_cassim_jog.py -- UAL1_Standard_RM.glb
"""

import hashlib
import json
import sys
from pathlib import Path

import bpy


SOURCE_SHA256 = "be684571ed655a1b892c2c07e6e2aeca053b606c442d34004adaf1d944090d01"
SOURCE_CLIP = "Jog_Fwd_Loop"
JOINTS = ["root", "pelvis", "spine_01", "spine_03", "neck_01", "Head"] + [
    f"{joint}_{side}"
    for side in ("l", "r")
    for joint in ("thigh", "calf", "foot", "ball", "upperarm", "lowerarm", "hand", "middle_01")
]


def main(source):
    if hashlib.sha256(source.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("Expected the v3 Standard root-motion export of the Universal Animation Library")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(source))
    rig, = (obj for obj in scene.objects if obj.type == "ARMATURE")
    animation = rig.animation_data
    strip = animation.nla_tracks[SOURCE_CLIP].strips[0]
    animation.use_nla = False
    animation.action = strip.action
    animation.action_slot = strip.action_slot
    start, end = (round(value) for value in strip.action.frame_range)
    frames = []
    for frame in range(start, end + 1):
        scene.frame_set(frame)
        frames.append([
            [round(value, 5) for value in rig.matrix_world @ rig.pose.bones[name].head]
            for name in JOINTS
        ])

    metadata = {
        "author": "Quaternius",
        "package": "Universal Animation Library v3 Standard",
        "source": "https://quaternius.com/packs/universalanimationlibrary.html",
        "sourceMirror": "https://github.com/WaviestSun/atelier-packs/releases/tag/characters-1",
        "sourceFile": source.name,
        "sourceSha256": SOURCE_SHA256,
        "license": "https://creativecommons.org/publicdomain/zero/1.0/",
        "clip": SOURCE_CLIP,
        "fps": scene.render.fps,
        "joints": JOINTS,
    }
    # One row per sample makes the original timing easy to inspect and diff.
    header = json.dumps(metadata, indent=2).removesuffix("\n}")
    rows = ",\n".join("    " + json.dumps(frame, separators=(",", ":")) for frame in frames)
    destination = Path(__file__).resolve().parents[2] / "sources/3d/quaternius-jog.json"
    destination.write_text(f'{header},\n  "frames": [\n{rows}\n  ]\n}}\n', encoding="utf-8", newline="\n")


if __name__ == "__main__":
    source, = sys.argv[sys.argv.index("--") + 1 :]
    main(Path(source))
