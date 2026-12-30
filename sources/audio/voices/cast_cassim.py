"""Generate a 5-voice casting board for Cassim (Chapter 1) using ElevenLabs."""

from __future__ import annotations

import html
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ENV_PATH = ROOT / ".env.local"
OUT_DIR = Path(__file__).resolve().parent / "casting" / "cassim"
MODEL_ID = "eleven_v3"
OUTPUT_FORMAT = "mp3_44100_128"

VOICES = [
    {
        "slug": "harry",
        "voice_id": "SOYHLrjzK2X1ezoPC6cr",
        "label": "Harry",
        "note": "Jeune, nerveux, profil personnage d'action",
    },
    {
        "slug": "charlie",
        "voice_id": "IKne3meq5aSn9XLyUdCD",
        "label": "Charlie",
        "note": "Jeune, plus grave et assuré",
    },
    {
        "slug": "liam",
        "voice_id": "TX3LPaxmHKxFdv7VOQHJ",
        "label": "Liam",
        "note": "Jeune, clair et articulé (18 ans)",
    },
    {
        "slug": "will",
        "voice_id": "bIHbv24MWmeRgasZH58o",
        "label": "Will",
        "note": "Jeune, plus posé et naturel",
    },
    {
        "slug": "callum",
        "voice_id": "N2lVS1w4EtoT3dr4eOWO",
        "label": "Callum",
        "note": "Plus rauque / roublard (côté charlatan)",
    },
]

LINES = [
    {
        "id": "01_principle",
        "scene": "1.1",
        "direction": "Posé, grave, vigilant",
        "text": "Al Ras se fiche de la distance, Mahdi. C'est une question de principe pour lui.",
        "tts_text": "Al Ras se fiche de la distance, Mahdi. C'est une question de principe pour lui.",
    },
    {
        "id": "02_remount",
        "scene": "1.1",
        "direction": "Directif, bref, un peu las",
        "text": "Remonte en selle, on ne traîne pas.",
        "tts_text": "[sighs] Remonte en selle, on ne traîne pas.",
    },
    {
        "id": "03_warning",
        "scene": "1.1",
        "direction": "Tendu, bas, concentré et protecteur",
        "text": "Mahdi, fais attention.",
        "tts_text": "[exhales] Mahdi... fais attention.",
    },
    {
        "id": "04_venom",
        "scene": "1.2",
        "direction": "Choc contenu puis reproche tendu et urgent",
        "text": "Du venin… Je t'avais dit de rester derrière moi !",
        "tts_text": "[gasps] Du venin… Je t'avais dit de rester derrière moi !",
    },
    {
        "id": "05_bala",
        "scene": "1.2",
        "direction": "Visage fermé, déterminé, grave et rassurant",
        "text": "Bala est au bout de cette route. On va trouver quelqu'un pour te soigner.",
        "tts_text": "Bala est au bout de cette route. On va trouver quelqu'un pour te soigner.",
    },
]


def load_api_key() -> str:
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        if line.startswith("ELEVENLABS_API_KEY="):
            return line.split("=", 1)[1].strip()
    raise RuntimeError(f"ELEVENLABS_API_KEY introuvable dans {ENV_PATH}")


def synthesize(api_key: str, voice_id: str, text: str, dest: Path) -> None:
    url = (
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"
        f"?output_format={OUTPUT_FORMAT}"
    )
    payload = json.dumps(
        {
            "text": text,
            "model_id": MODEL_ID,
            "language_code": "fr",
            "voice_settings": {
                "stability": 0.5,
                "similarity_boost": 0.75,
            },
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        method="POST",
        headers={
            "xi-api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        dest.write_bytes(resp.read())


def write_html_board() -> Path:
    rows = []
    for line in LINES:
        cells = []
        for voice in VOICES:
            rel = f"{voice['slug']}/{line['id']}.mp3"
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
        f"<th>{html.escape(v['label'])}<div class='note'>{html.escape(v['note'])}</div></th>"
        for v in VOICES
    )
    doc = f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Casting Cassim — Chapitre 1 (ElevenLabs {MODEL_ID})</title>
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
  <h1>Casting vocal — Cassim (Chapitre 1)</h1>
  <p class="sub">Modèle ElevenLabs : <code>{MODEL_ID}</code> · 5 voix × 5 répliques</p>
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
    api_key = load_api_key()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    generated = 0
    skipped = 0

    for voice in VOICES:
        vdir = OUT_DIR / voice["slug"]
        vdir.mkdir(parents=True, exist_ok=True)
        for line in LINES:
            dest = vdir / f"{line['id']}.mp3"
            if dest.exists() and dest.stat().st_size > 0:
                skipped += 1
                continue
            try:
                synthesize(api_key, voice["voice_id"], line["tts_text"], dest)
                generated += 1
                print(f"OK  {voice['slug']}/{line['id']}.mp3 ({dest.stat().st_size} o)", flush=True)
            except urllib.error.HTTPError as exc:
                body = exc.read().decode("utf-8", "ignore")
                print(f"ERR {voice['slug']}/{line['id']}: HTTP {exc.code} {body}", file=sys.stderr)
                return 1

    board = write_html_board()
    req = urllib.request.Request(
        "https://api.elevenlabs.io/v1/user/subscription",
        headers={"xi-api-key": api_key},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        sub = json.loads(resp.read())
    print(
        f"DONE generated={generated} skipped={skipped} board={board} "
        f"quota={sub.get('character_count')}/{sub.get('character_limit')}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
