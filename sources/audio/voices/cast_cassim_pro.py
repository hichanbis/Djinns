"""Generate a 5-voice French casting board for Cassim via Gemini 2.5 Pro TTS (lossless WAV)."""

from __future__ import annotations

import base64
import html
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent / "casting" / "cassim-pro"
PROJECT_ID = "946562536235"
MODEL_NAME = "gemini-2.5-pro-tts"
ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize"

VOICES = [
    {"slug": "charon", "name": "Charon", "note": "Posé, grave, retenu"},
    {"slug": "kore", "name": "Kore", "note": "Ferme, clair, précis"},
    {"slug": "enceladus", "name": "Enceladus", "note": "Soufflé, intense, cinématique"},
    {"slug": "umbriel", "name": "Umbriel", "note": "Décontracté, naturel, calme"},
    {"slug": "iapetus", "name": "Iapetus", "note": "Clair, posé, équilibré"},
]

LINES = [
    {
        "id": "01_principle",
        "scene": "1.1",
        "direction": "Neutre, naturel, posé",
        "prompt": "Parle en français naturel sur un ton neutre et posé, sans dramatiser.",
        "text": "Al Ras se fiche de la distance, Mahdi. C'est une question de principe pour lui.",
    },
    {
        "id": "02_remount",
        "scene": "1.1",
        "direction": "Directif, bref, ton de grand frère qui coupe court",
        "prompt": "Parle en français sur un ton bref, sec et directif, un peu las.",
        "text": "Remonte en selle, on ne traîne pas.",
    },
    {
        "id": "03_warning",
        "scene": "1.1",
        "direction": "Tendu, bas, concentré et protecteur",
        "prompt": "Parle en français à voix basse, tendue, concentrée et protectrice avant un combat.",
        "text": "Mahdi, fais attention.",
    },
    {
        "id": "04_venom",
        "scene": "1.2",
        "direction": "Choc contenu puis reproche tendu et urgent",
        "prompt": "Parle en français avec un choc soudain sur 'Du venin', puis une inquiétude urgente et tendue.",
        "text": "Du venin… Je t'avais dit de rester derrière moi !",
    },
    {
        "id": "05_bala",
        "scene": "1.2",
        "direction": "Visage fermé, déterminé, grave et maîtrisé pour rassurer",
        "prompt": "Parle en français sur un ton grave, déterminé et rassurant malgré l'urgence.",
        "text": "Bala est au bout de cette route. On va trouver quelqu'un pour te soigner.",
    },
    {
        "id": "06_flame",
        "scene": "1.0",
        "direction": "Grandiloquent, théâtral, voix projetée",
        "prompt": "Parle en français de façon très théâtrale et grandiloquente, voix projetée et dramatique comme un magicien qui lance un sort.",
        "text": "Que la flamme te consume !",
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
    out = subprocess.check_output(
        [gcloud, "auth", "application-default", "print-access-token"],
        text=True,
    )
    return out.strip()


def synthesize(token: str, voice_name: str, text: str, prompt: str, dest: Path) -> None:
    payload = json.dumps(
        {
            "input": {"text": text, "prompt": prompt},
            "voice": {
                "languageCode": "fr-FR",
                "name": voice_name,
                "modelName": MODEL_NAME,
            },
            "audioConfig": {
                "audioEncoding": "LINEAR16",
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
    dest.write_bytes(base64.b64decode(data["audioContent"]))


def write_html_board() -> Path:
    rows = []
    for line in LINES:
        cells = []
        for voice in VOICES:
            rel = f"{voice['slug']}/{line['id']}.wav"
            cells.append(
                f'<td><audio controls preload="none" src="{html.escape(rel)}"></audio></td>'
            )
        rows.append(
            "<tr>"
            f"<td class='line'><strong>Scène {html.escape(line['scene'])}</strong>"
            f"<div class='dir'>{html.escape(line['direction'])}</div>"
            f"<div class='txt'>« {html.escape(line['text'])} »</div></td>"
            + "".join(cells)
            + "</tr>"
        )

    headers = "".join(
        f"<th>{html.escape(v['name'])}<div class='note'>{html.escape(v['note'])}</div></th>"
        for v in VOICES
    )
    doc = f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Casting Cassim Pro — {MODEL_NAME} (WAV)</title>
<style>
  body {{ font-family: system-ui, sans-serif; background: #161412; color: #f3ece1; margin: 24px; }}
  h1 {{ margin: 0 0 8px; font-size: 1.5rem; }}
  p.sub {{ margin: 0 0 20px; color: #bfb5a6; }}
  table {{ border-collapse: collapse; width: 100%; }}
  th, td {{ border: 1px solid #352f29; padding: 10px; vertical-align: top; }}
  th {{ background: #231f1b; text-align: left; position: sticky; top: 0; }}
  th .note {{ font-weight: 400; font-size: 0.8rem; color: #bfb5a6; margin-top: 4px; }}
  td.line {{ min-width: 260px; max-width: 340px; background: #1d1a16; }}
  .dir {{ font-size: 0.82rem; color: #d8a75b; margin: 4px 0; }}
  .txt {{ font-size: 0.92rem; line-height: 1.35; }}
  audio {{ width: 200px; height: 36px; }}
</style>
</head>
<body>
  <h1>Casting vocal — Cassim (Pro, WAV sans compression)</h1>
  <p class="sub">Modèle : <code>{MODEL_NAME}</code> (fr-FR) · 5 voix × 6 répliques</p>
  <table>
    <thead><tr><th>Réplique</th>{headers}</tr></thead>
    <tbody>{''.join(rows)}</tbody>
  </table>
</body>
</html>
"""
    board = OUT_DIR / "index.html"
    board.write_text(doc, encoding="utf-8")
    return board


def main() -> int:
    token = get_access_token()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    generated = 0
    skipped = 0

    for voice in VOICES:
        vdir = OUT_DIR / voice["slug"]
        vdir.mkdir(parents=True, exist_ok=True)
        for line in LINES:
            dest = vdir / f"{line['id']}.wav"
            if dest.exists() and dest.stat().st_size > 0:
                skipped += 1
                continue
            try:
                synthesize(token, voice["name"], line["text"], line["prompt"], dest)
                generated += 1
                print(f"OK  {voice['slug']}/{line['id']}.wav ({dest.stat().st_size} o)", flush=True)
            except urllib.error.HTTPError as exc:
                body = exc.read().decode("utf-8", "ignore")
                print(f"ERR {voice['slug']}/{line['id']}: HTTP {exc.code} {body}", file=sys.stderr)
                return 1

    board = write_html_board()
    print(f"DONE generated={generated} skipped={skipped} board={board}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
