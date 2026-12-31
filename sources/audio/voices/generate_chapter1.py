"""Generate Chapter 1 dialogue via Vertex AI Gemini TTS."""

from __future__ import annotations

import argparse
import base64
import html
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent / "chapter1"
PROJECT_ID = "946562536235"
MODEL_NAME = "gemini-3.8-flash-tts"
ENDPOINT = (
    f"https://aiplatform.googleapis.com/v1/projects/{PROJECT_ID}"
    f"/locations/global/publishers/google/models/{MODEL_NAME}:generateContent"
)

CAST = {
    "Marchand": {
        "voice": "Algenib",
        "age_cue": "Riche marchand d'une cinquantaine d'années, voix masculine grave, ample et légèrement rocailleuse, français de France",
    },
    "Cassim": {
        "voice": "Orus",
        "age_cue": "Jeune homme français de 18 ans, voix masculine jeune mais posée et ferme, accent français natif",
    },
    "Mahdi": {
        "voice": "Puck",
        "age_cue": "Jeune adolescent français de 14 ans, voix masculine très jeune, vive, claire et espiègle, accent français natif",
    },
    "Homme d’Al Ras": {
        "voice": "Charon",
        "age_cue": (
            "Homme adulte de 35-45 ans, homme de main / mercenaire du désert, "
            "voix masculine adulte grave, rauque et menaçante, accent français natif"
        ),
    },
}

LINES = [
    # Scène 1.0 — Le fiasco de Damas
    {
        "id": "s10_00_merchant_plea",
        "scene": "1.0",
        "beat": "plea",
        "speaker": "Marchand",
        "direction": "Terrifié, implorant",
        "style": "saisi d'effroi, le souffle court, s'écrie avec panique puis supplie de le sauver. Jeu théâtral de dessin animé.",
        "text": "Par les cieux... Il est encore là ! Bannissez-le, je vous en supplie !",
        "tts_text": "Par les cieux... Il est encore là ! Bannissez-le, je vous en supplie !",
    },
    {
        "id": "s10_01a_cassim_step_back",
        "scene": "1.0",
        "beat": "step-back",
        "speaker": "Cassim",
        "direction": "Théâtral, solennel et projeté",
        "style": "ton très théâtral, solennel, dramatique et héroïque, voix projetée qui en fait des caisses pour impressionner un marchand terrifié.",
        "text": "Reculez, maître. Ce n'est pas une créature pour des bannisseurs ordinaires.",
        "tts_text": "Reculez, maître ! <short pause> Ce n'est pas une créature pour des bannisseurs ordinaires.",
    },
    {
        "id": "s10_01b_cassim_price",
        "scene": "1.0",
        "beat": "price",
        "speaker": "Cassim",
        "direction": "Moins théâtral, filou, léger sourire en coin",
        "style": "ton qui redescend aussitôt, malin, filou, opportuniste et roublard, léger sourire en coin dans la voix, pragmatique et complice.",
        "text": "Mais rappelez-vous, le travail a un prix.",
        "tts_text": "Mais rappelez-vous... <short pause> le travail a un prix.",
    },
    {
        "id": "s10_01c_merchant_purse",
        "scene": "1.0",
        "beat": "purse",
        "speaker": "Marchand",
        "direction": "Paniqué, jetant la bourse",
        "style": "encore terrorisé, précipité et haletant, il jette son or pour en finir au plus vite, insiste sur le deuxième Prenez.",
        "text": "Prenez ! Prenez la bourse, mais renvoyez-le d'où il vient !",
        "tts_text": "Prenez ! Prenez la bourse, mais renvoyez-le d'où il vient !",
    },
    {
        "id": "s10_02_cassim_flame",
        "scene": "1.0",
        "beat": "flame",
        "speaker": "Cassim",
        "direction": "Grandiloquent, théâtral, voix projetée",
        "style": "ton très théâtral et grandiloquent, voix projetée et dramatique comme un magicien qui lance un sort.",
        "text": "Que la flamme te consume !!",
        "tts_text": "Que la flamme te consume !",
    },
    {
        "id": "s10_03_mahdi_banished",
        "scene": "1.0",
        "beat": "banished",
        "speaker": "Mahdi",
        "direction": "Se relevant en toussant, sourire gêné",
        "style": "tousse légèrement en se relevant dans la fumée, puis improvise avec un sourire gêné et maladroit pour rattraper le coup.",
        "text": "Euh... je crois que le djinn est banni. Il avait pris possession de cette machine de cuir et de métal ! Incroyable hein… non ?",
        "tts_text": "<cough> Euh... je crois que le djinn est banni. Il avait pris possession de cette machine de cuir et de métal ! <short pause> Incroyable hein… non ?",
    },
    {
        "id": "s10_03b_merchant_guards",
        "scene": "1.0",
        "beat": "guards",
        "speaker": "Marchand",
        "direction": "Fou de rage, hurle « GARDES ! » à pleins poumons",
        "style": "fou de rage et hors de lui après avoir été dupé. Il explose de colère crescendo : furieux sur 'Des charlatans !' et 'Des voleurs !', puis il hurle 'GARDES !' à pleins poumons avec rage en articulant nettement tout le mot jusqu'au 'd' final, sans couper la fin.",
        "text": "Des charlatans ! Des voleurs ! Gardes !",
        "tts_text": "Des charlatans ! Des voleurs ! <breath> GARDES ! <long pause>",
    },
    {
        "id": "s10_04_cassim_knot",
        "scene": "1.0",
        "beat": "knot",
        "speaker": "Cassim",
        "direction": "Soupirant froidement, sec et pressé",
        "style": "soupir froid et exaspéré, puis ton sec, réaliste et pressé au moment de fuir.",
        "text": "Je t’avais dit que le nœud tiendrait pas. Courons.",
        "tts_text": "<sigh> Je t’avais dit que le nœud tiendrait pas. <short pause> Courons.",
    },
    # Scène 1.1 — La pause sur la route de Bala
    {
        "id": "s11_01_mahdi_relief",
        "scene": "1.1",
        "beat": "relief",
        "speaker": "Mahdi",
        "direction": "Soulagé, léger, un peu espiègle",
        "style": "ton soulagé, léger et un peu espiègle.",
        "text": "Ah, ça va mieux !",
        "tts_text": "<sigh> Ah, ça va mieux !",
    },
    {
        "id": "s11_02_mahdi_banter",
        "scene": "1.1",
        "beat": "banter",
        "speaker": "Mahdi",
        "direction": "Taquin, confiant, décontracté",
        "style": "ton taquin, confiant et décontracté en parlant à son grand frère.",
        "text": "Avoue que tu stressais pour rien, Cassim. Même les hommes d'Al Ras ne traverseraient pas ce désert pour quelques pièces d'or.",
        "tts_text": "Avoue que tu stressais pour rien, Cassim. Même les hommes d'Al Ras ne traverseraient pas ce désert pour quelques pièces d'or.",
    },
    {
        "id": "s11_03_cassim_principle",
        "scene": "1.1",
        "beat": "principle",
        "speaker": "Cassim",
        "direction": "Neutre, posé",
        "style": "ton neutre, naturel et posé, sans dramatiser. Prononce clairement le prénom 'Madi' avec un 'a' ouvert, jamais 'Mehdi'.",
        "text": "Al Ras se fiche de la distance, Mahdi. C'est une question de principe pour lui.",
        "tts_text": "Al Ras se fiche de la distance, Madi. C'est une question de principe pour lui.",
    },
    {
        "id": "s11_04_cassim_debt",
        "scene": "1.1",
        "beat": "debt",
        "speaker": "Cassim",
        "direction": "Sec, réaliste, débit naturel",
        "style": "ton posé, réaliste et naturel, débit fluide et régulier sans accentuation forcée sur aucun mot.",
        "text": "Tant qu'on n'aura pas remboursé la dette, il ne lâchera pas l’affaire.",
        "tts_text": "Tant qu'on n'aura pas remboursé la dette, il ne lâchera pas l'affaire.",
    },
    {
        "id": "s11_05_cassim_remount_order",
        "scene": "1.1",
        "beat": "remount-order",
        "speaker": "Cassim",
        "direction": "Froid, ferme, sec",
        "style": "ton froid, sec, fermé et directif, zéro émotion superflue, net et coupé court.",
        "text": "Remonte en selle, on ne traîne pas.",
        "tts_text": "Remonte en selle, on ne traîne pas.",
    },
    {
        "id": "s11_06_mahdi_dry_reply",
        "scene": "1.1",
        "beat": "dry-reply",
        "speaker": "Mahdi",
        "direction": "Sarcastique, ironique",
        "style": "ton naturel et sarcastique, légère ironie taquine envers son grand frère, décontracté et normal.",
        "text": "Toujours aussi joyeux...",
        "tts_text": "Toujours aussi joyeux...",
    },
    {
        "id": "s11_07_mahdi_new_city",
        "scene": "1.1",
        "beat": "new-city",
        "speaker": "Mahdi",
        "direction": "Optimiste, voix qui s’éclaire",
        "style": "ton optimiste, enthousiaste, la voix qui s'éclaire en regardant vers la ville.",
        "text": "On va enfin voir une nouvelle ville ! À Bala, personne ne connaît notre réputation.",
        "tts_text": "On va enfin voir une nouvelle ville ! À Bala, personne ne connaît notre réputation.",
    },
    {
        "id": "s11_08_mahdi_fresh_start",
        "scene": "1.1",
        "beat": "fresh-start",
        "speaker": "Mahdi",
        "direction": "Très enthousiaste, plein d’entrain",
        "style": "ton très enthousiaste, plein d'entrain et d'énergie, voix vive, excitée et joyeuse !",
        "text": "On repart à zéro !",
        "tts_text": "On repart à zéro !",
    },
    {
        "id": "s11_08b_alras_offscreen",
        "scene": "1.1",
        "beat": "offscreen",
        "speaker": "Homme d’Al Ras",
        "direction": "Hors champ, projeté, goguenard, calme et menaçant",
        "style": "voix légèrement projetée venant de derrière un rocher, ton goguenard, calme et menaçant.",
        "text": "Vous repartez surtout à Damas.",
        "tts_text": "Vous repartez surtout à Damas.",
    },
    {
        "id": "s11_08c_alras_demand",
        "scene": "1.1",
        "beat": "demand",
        "speaker": "Homme d’Al Ras",
        "direction": "Posé mais froid, ironie menaçante",
        "style": "ton posé, froid, ironie menaçante en dégainant sa lame, pause inquiétante au milieu.",
        "text": "Al Ras veut son or... et il veut avoir une petite conversation avec vous.",
        "tts_text": "Al Ras veut son or... <short pause> et il veut avoir une petite conversation avec vous.",
    },
    {
        "id": "s11_09_cassim_warning",
        "scene": "1.1",
        "beat": "warning",
        "speaker": "Cassim",
        "direction": "Ferme, tendu, alerte et protecteur, sans chuchoter",
        "style": "voix normale et posée, ferme, tendue et alerte (ne chuchote pas), ton protecteur en dégainant. Prononce clairement le prénom 'Madi' avec un 'a' ouvert, surtout pas 'Mehdi'.",
        "text": "Mahdi, fais attention.",
        "tts_text": "Madi, fais attention.",
    },
    # Scène 1.2 — La lame empoisonnée
    {
        "id": "s12_00_alras_taunt",
        "scene": "1.2",
        "beat": "taunt",
        "speaker": "Homme d’Al Ras",
        "direction": "Crié à distance en fuyant, bref ricanement narquois",
        "style": "très bref rire sec en amorce puis voix criée à distance et narquoise en s'éloignant à dos de chameau, rapide et incisif.",
        "text": "Hehe, on reviendra pour le reste de la dette !",
        "tts_text": "Héhé, on reviendra pour le reste de la dette !",
    },
    {
        "id": "s12_01_mahdi_burn",
        "scene": "1.2",
        "beat": "burn",
        "speaker": "Mahdi",
        "direction": "Douleur physique nette, tente péniblement de crâner puis voix brisée",
        "style": "en grande douleur physique, blessé au flanc par une lame empoisonnée, gémit de douleur au début ('Aïe...'), voix crispée et essoufflée qui essaie péniblement de sourire, puis voix brisée, haletante et souffrante sur la fin.",
        "text": "Aïe... Je crois que celui de gauche a compris à qui il avait à faire. Par contre ça brûle drôlement son truc...",
        "tts_text": "<gasp> Aïe... <breath> Je crois que celui de gauche a compris à qui il avait à faire... <breath> Par contre ça brûle drôlement, son truc... <sigh>",
    },
    {
        "id": "s12_02_cassim_venom",
        "scene": "1.2",
        "beat": "venom",
        "speaker": "Cassim",
        "direction": "Choc contenu puis reproche tendu et urgent",
        "style": "choc soudain sur 'Du venin', puis inquiétude urgente qui éclate en reproche tendu.",
        "text": "Du venin… Je t'avais dit de faire attention !",
        "tts_text": "<gasp> Du venin… <short pause> Je t'avais dit de faire attention !",
    },
    {
        "id": "s12_03_mahdi_apology",
        "scene": "1.2",
        "beat": "apology",
        "speaker": "Mahdi",
        "direction": "Souffrance nette, voix tremblante, affaiblie, souffle haché",
        "style": "très affaibli et en grande souffrance à cause du poison qui le brûle, voix tremblante, haletante, coupable et presque brisée, respiration courte et douloureuse entre les mots.",
        "text": "Désolé… en plus il a pris la bourse du marchand.",
        "tts_text": "<breath> Désolé… <gasp> en plus... <breath> il a pris la bourse du marchand...",
    },
    {
        "id": "s12_04_cassim_reassure",
        "scene": "1.2",
        "beat": "reassure",
        "speaker": "Cassim",
        "direction": "Calme, posé, rassurant avec un léger sourire complice",
        "style": "ton calme, chaleureux et rassurant de grand frère avec un léger sourire complice pour dédramatiser et réconforter son frère blessé.",
        "text": "T'inquiète pas, le monde est plein de marchands crédules à la bourse pleine. On se refera.",
        "tts_text": "T'inquiète pas, le monde est plein de marchands crédules à la bourse pleine. <short pause> On se refera.",
    },
    {
        "id": "s12_05_cassim_bala",
        "scene": "1.2",
        "beat": "bala",
        "speaker": "Cassim",
        "direction": "Calme, solide, rassurant et déterminé",
        "style": "ton calme, posé, solide et rassurant de grand frère, voix naturelle et régulière pour réconforter son frère blessé tout en restant déterminé.",
        "text": "Bala est au bout de cette route. Tiens-toi à moi, je vais trouver quelqu'un pour te soigner.",
        "tts_text": "Bala est au bout de cette route. Tiens-toi à moi, je vais trouver quelqu'un pour te soigner.",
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


VERIFY_ENDPOINT = (
    f"https://aiplatform.googleapis.com/v1/projects/{PROJECT_ID}"
    "/locations/global/publishers/google/models/gemini-3-flash-preview:generateContent"
)


def verify_mahdi_pronunciation(token: str, wav_path: Path) -> tuple[bool, str]:
    """Listen to a generated WAV with Gemini and verify the spoken name is Mahdi (/madi/), not Mehdi (/medi/)."""
    audio_b64 = base64.b64encode(wav_path.read_bytes()).decode("ascii")
    payload = json.dumps(
        {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "inlineData": {
                                "mimeType": "audio/wav",
                                "data": audio_b64,
                            }
                        },
                        {
                            "text": (
                                "Écoute attentivement la voyelle de la première syllabe du prénom prononcé dans cet audio français. "
                                "Est-ce que le locuteur prononce clairement 'Ma-di' / 'Mahdi' (avec un son 'A' ouvert comme dans 'chat'), "
                                "ou bien 'Mé-di' / 'Mehdi' (avec un son 'É'/'È' comme dans 'blé' ou 'mère') ? "
                                "Réponds STRICTEMENT en JSON : {\"ok\": true/false, \"heard\": \"Mahdi\" ou \"Mehdi\", \"note\": \"courte explication\"}."
                            )
                        },
                    ],
                }
            ],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0},
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        VERIFY_ENDPOINT,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "x-goog-user-project": PROJECT_ID,
        },
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        data = json.loads(resp.read())
    txt = data["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(txt)
    return bool(parsed.get("ok")), f"{parsed.get('heard', '?')} ({parsed.get('note', '')})"


def synthesize(token: str, voice_name: str, text: str, style: str, dest: Path) -> None:
    payload = json.dumps(
        {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": text,
                            "speechMetadata": {"style": style},
                        }
                    ],
                }
            ],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {
                    "voiceConfig": {
                        "prebuiltVoiceConfig": {"voiceName": voice_name},
                    }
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


def write_html_board() -> Path:
    rows = []
    last_scene = None
    scene_titles = {
        "1.0": "Scène 1.0 — Le fiasco de Damas",
        "1.1": "Scène 1.1 — La pause sur la route de Bala",
        "1.2": "Scène 1.2 — La lame empoisonnée",
    }
    for line in LINES:
        if line["scene"] != last_scene:
            last_scene = line["scene"]
            rows.append(
                f"<tr class='scene-row'><td colspan='4'>{html.escape(scene_titles[last_scene])}</td></tr>"
            )
        voice = CAST[line["speaker"]]["voice"]
        cls = (
            "cassim"
            if line["speaker"] == "Cassim"
            else "mahdi"
            if line["speaker"] == "Mahdi"
            else "alras"
        )
        rows.append(
            "<tr>"
            f"<td class='id'><code>{html.escape(line['id'])}</code></td>"
            f"<td><span class='badge {cls}'>{html.escape(line['speaker'])}</span><div class='voice'>{html.escape(voice)}</div></td>"
            f"<td class='line'><div class='dir'>{html.escape(line['direction'])}</div>"
            f"<div class='txt'>« {html.escape(line['text'])} »</div></td>"
            f"<td><audio controls preload='none' src='{html.escape(line['id'])}.wav'></audio></td>"
            "</tr>"
        )

    doc = f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Djinns — Voix du chapitre 1</title>
<style>
  body {{ font-family: system-ui, sans-serif; background: #161412; color: #f3ece1; margin: 24px; }}
  h1 {{ margin: 0 0 8px; font-size: 1.5rem; }}
  p.sub {{ margin: 0 0 20px; color: #bfb5a6; }}
  table {{ border-collapse: collapse; width: 100%; max-width: 1120px; }}
  th, td {{ border: 1px solid #352f29; padding: 10px; vertical-align: middle; }}
  th {{ background: #231f1b; text-align: left; }}
  tr.scene-row td {{ background: #2a241d; color: #e8be78; font-weight: 700; padding: 10px 12px; }}
  td.id {{ white-space: nowrap; font-size: 0.82rem; color: #a79e90; }}
  .badge {{ display: inline-block; padding: 3px 8px; border-radius: 999px; font-weight: 600; font-size: 0.85rem; }}
  .badge.cassim {{ background: #2c4559; color: #d8eeff; }}
  .badge.mahdi {{ background: #5a3825; color: #ffe3cc; }}
  .badge.alras {{ background: #4a2328; color: #ffd4d8; }}
  .voice {{ font-size: 0.75rem; color: #bfb5a6; margin-top: 3px; }}
  .dir {{ font-size: 0.82rem; color: #d8a75b; margin-bottom: 4px; }}
  .txt {{ font-size: 0.95rem; line-height: 1.35; }}
  audio {{ width: 260px; height: 36px; }}
</style>
</head>
<body>
  <h1>Chapitre 1 — Voix complètes (Scènes 1.0, 1.1 et 1.2)</h1>
  <p class="sub">{" · ".join(f"{name} ({actor['voice']})" for name, actor in CAST.items())} · <code>{MODEL_NAME}</code> (Vertex AI, WAV)</p>
  <table>
    <thead><tr><th>ID</th><th>Personnage</th><th>Réplique</th><th>Audio</th></tr></thead>
    <tbody>{''.join(rows)}</tbody>
  </table>
</body>
</html>
"""
    board = OUT_DIR / "index.html"
    board.write_text(doc, encoding="utf-8")
    return board


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", nargs="*", help="IDs à régénérer (ou vide pour tout régénérer)")
    args = parser.parse_args()
    force_all = args.force is not None and len(args.force) == 0
    force_ids = set(args.force or [])

    token = get_access_token()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    generated = 0
    skipped = 0

    for line in LINES:
        dest = OUT_DIR / f"{line['id']}.wav"
        should_gen = force_all or (line["id"] in force_ids) or not (dest.exists() and dest.stat().st_size > 0)
        if not should_gen:
            skipped += 1
            continue
        cast = CAST[line["speaker"]]
        full_style = f"{cast['age_cue']}, {line['style']}"
        try:
            needs_mahdi_check = "mahdi" in line["text"].lower()
            max_attempts = 4 if needs_mahdi_check else 1
            for attempt in range(1, max_attempts + 1):
                synthesize(token, cast["voice"], line["tts_text"], full_style, dest)
                if not needs_mahdi_check:
                    break
                ok, detail = verify_mahdi_pronunciation(token, dest)
                print(f"CHK {line['id']} (essai {attempt}/{max_attempts}): {detail}", flush=True)
                if ok:
                    break
                if attempt == max_attempts:
                    print(f"WARN {line['id']}: prononciation Mahdi incertaine après {max_attempts} essais", file=sys.stderr)
            generated += 1
            print(f"OK  {line['id']}.wav ({dest.stat().st_size} o)", flush=True)
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", "ignore")
            print(f"ERR {line['id']}: HTTP {exc.code} {body}", file=sys.stderr)
            return 1

    board = write_html_board()
    print(f"DONE generated={generated} skipped={skipped} board={board}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
