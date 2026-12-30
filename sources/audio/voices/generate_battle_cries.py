"""Generate short battle attack cries for Cassim (Orus), Mahdi (Puck), and Al Ras (Charon)."""

from __future__ import annotations

import argparse
import base64
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent / "battle"
PROJECT_ID = "946562536235"
MODEL_NAME = "gemini-3.8-flash-tts"
ENDPOINT = (
    f"https://aiplatform.googleapis.com/v1/projects/{PROJECT_ID}"
    f"/locations/global/publishers/google/models/{MODEL_NAME}:generateContent"
)

CRIES = [
    # Cassim (Orus) — 18 ans, sec, combat à l'épée
    {
        "id": "battle-cassim-1",
        "voice": "Orus",
        "style": "Jeune homme français de 18 ans en combat à l'épée, cri d'effort martial très court, sec et percutant en donnant un coup de sabre.",
        "tts_text": "Hah !",
    },
    {
        "id": "battle-cassim-2",
        "voice": "Orus",
        "style": "Jeune homme français de 18 ans en combat à l'épée, cri d'attaque martial très bref et énergique en frappant.",
        "tts_text": "Yah !",
    },
    {
        "id": "battle-cassim-3",
        "voice": "Orus",
        "style": "Jeune homme français de 18 ans en combat à l'épée, kiai court, vif et déterminé en portant un coup.",
        "tts_text": "Heyah !",
    },
    # Mahdi (Puck) — 14 ans, vif, agile
    {
        "id": "battle-mahdi-1",
        "voice": "Puck",
        "style": "Jeune adolescent français de 14 ans, voix très jeune et vive, cri d'attaque rapide et énergique façon JRPG en donnant un coup de lame.",
        "tts_text": "Yah !",
    },
    {
        "id": "battle-mahdi-2",
        "voice": "Puck",
        "style": "Jeune adolescent français de 14 ans, voix très jeune et vive, petit cri d'effort bref et dynamique en attaquant.",
        "tts_text": "Hah !",
    },
    {
        "id": "battle-mahdi-3",
        "voice": "Puck",
        "style": "Jeune adolescent français de 14 ans, voix très jeune et vive, cri d'attaque vif et agile en bondissant.",
        "tts_text": "Hiyah !",
    },
    # Hommes d'Al Ras (Charon) — adultes, lourds, menaçants
    {
        "id": "battle-alras-1",
        "voice": "Charon",
        "style": "Mercenaire adulte à la voix grave et rauque, grognement d'effort court et brutal en abattant une arme lourde.",
        "tts_text": "Grah !",
    },
    {
        "id": "battle-alras-2",
        "voice": "Charon",
        "style": "Mercenaire adulte à la voix grave et menaçante, cri d'attaque lourd, sec et agressif en frappant.",
        "tts_text": "Haaah !",
    },
    {
        "id": "battle-alras-3",
        "voice": "Charon",
        "style": "Mercenaire adulte à la voix grave et rauque, cri d'effort martial court et puissant en donnant un coup violent.",
        "tts_text": "Rhah !",
    },
]


def get_access_token() -> str:
    env_token = os.environ.get("GCP_TOKEN", "").strip()
    if env_token:
        return env_token
    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Cloud SDK/google-cloud-sdk/bin/gcloud.cmd",
        Path("C:/Program Files (x86)/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.cmd"),
        Path("C:/Program Files/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.cmd"),
    ]
    gcloud = next((str(p) for p in candidates if p.exists()), "gcloud")
    return subprocess.check_output(
        [gcloud, "auth", "application-default", "print-access-token"],
        text=True,
    ).strip()


def synthesize(token: str, voice_name: str, text: str, style: str, dest: Path) -> None:
    payload = json.dumps(
        {
            "contents": [
                {
                    "role": "user",
                    "parts": [{"text": text, "speechMetadata": {"style": style}}],
                }
            ],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {
                    "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice_name}}
                },
            },
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        ENDPOINT,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "x-goog-user-project": PROJECT_ID,
        },
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.loads(resp.read())
    part = data["candidates"][0]["content"]["parts"][0]["inlineData"]
    dest.write_bytes(base64.b64decode(part["data"]))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", nargs="*", help="IDs à régénérer (ou vide pour tout)")
    args = parser.parse_args()
    force_all = args.force is not None and len(args.force) == 0
    force_ids = set(args.force or [])

    token = get_access_token()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for cry in CRIES:
        dest = OUT_DIR / f"{cry['id']}.wav"
        if not force_all and cry["id"] not in force_ids and dest.exists() and dest.stat().st_size > 0:
            continue
        try:
            synthesize(token, cry["voice"], cry["tts_text"], cry["style"], dest)
            print(f"OK  {cry['id']}.wav ({dest.stat().st_size} o)", flush=True)
        except urllib.error.HTTPError as exc:
            print(f"ERR {cry['id']}: HTTP {exc.code} {exc.read().decode('utf-8', 'ignore')}", file=sys.stderr)
            return 1
    print("DONE")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
