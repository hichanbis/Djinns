"""Normalize, trim silence, and export Chapter 1 voice clips into public/audio/voices/."""

from __future__ import annotations

import math
import struct
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SRC_DIR = Path(__file__).resolve().parent / "chapter1"
BATTLE_SRC_DIR = Path(__file__).resolve().parent / "battle"
DST_DIR = ROOT / "public" / "audio" / "voices"

BATTLE_EXPORTS = [
    ("battle-cassim-1.wav", "battle-cassim-1.wav"),
    ("battle-cassim-2.wav", "battle-cassim-2.wav"),
    ("battle-cassim-3.wav", "battle-cassim-3.wav"),
    ("battle-mahdi-1.wav", "battle-mahdi-1.wav"),
    ("battle-mahdi-2.wav", "battle-mahdi-2.wav"),
    ("battle-mahdi-3.wav", "battle-mahdi-3.wav"),
    ("battle-alras-1.wav", "battle-alras-1.wav"),
    ("battle-alras-2.wav", "battle-alras-2.wav"),
    ("battle-alras-3.wav", "battle-alras-3.wav"),
]

EXPORTS = [
    ("s10_00_merchant_plea.wav", "s10-plea.wav"),
    ("s10_01c_merchant_purse.wav", "s10-purse.wav"),
    ("s10_02_cassim_flame.wav", "s10-flame.wav"),
    ("s10_03_mahdi_banished.wav", "s10-banished.wav"),
    ("s10_03b_merchant_guards.wav", "s10-guards.wav"),
    ("s10_04_cassim_knot.wav", "s10-knot.wav"),
    ("s10_01a_cassim_step_back.wav", "s10-step-back.wav"),
    ("s10_01b_cassim_price.wav", "s10-price.wav"),
    ("s11_01_mahdi_relief.wav", "s11-relief.wav"),
    ("s11_02_mahdi_banter.wav", "s11-banter.wav"),
    ("s11_03_cassim_principle.wav", "s11-principle.wav"),
    ("s11_04_cassim_debt.wav", "s11-debt.wav"),
    ("s11_05_cassim_remount_order.wav", "s11-remount-order.wav"),
    ("s11_06_mahdi_dry_reply.wav", "s11-dry-reply.wav"),
    ("s11_07_mahdi_new_city.wav", "s11-new-city.wav"),
    ("s11_08_mahdi_fresh_start.wav", "s11-fresh-start.wav"),
    ("s11_08b_alras_offscreen.wav", "s11-offscreen.wav"),
    ("s11_08c_alras_demand.wav", "s11-demand.wav"),
    ("s11_09_cassim_warning.wav", "s11-warning.wav"),
    ("s12_00_alras_taunt.wav", "s12-taunt.wav"),
    ("s12_01_mahdi_burn.wav", "s12-burn.wav"),
    ("s12_02_cassim_venom.wav", "s12-venom.wav"),
    ("s12_03_mahdi_apology.wav", "s12-apology.wav"),
    ("s12_04_cassim_reassure.wav", "s12-reassure.wav"),
    ("s12_05_cassim_bala.wav", "s12-bala.wav"),
]

TARGET_PEAK = 0.84  # ~ -1.5 dBFS
SILENCE_THRESHOLD = 280  # ~ -41 dBFS on 16-bit PCM


def process_wav(src: Path, dst: Path) -> tuple[float, int]:
    with wave.open(str(src), "rb") as w:
        channels = w.getnchannels()
        sampwidth = w.getsampwidth()
        framerate = w.getframerate()
        raw = w.readframes(w.getnframes())
    if channels != 1 or sampwidth != 2:
        raise ValueError(f"Format inattendu pour {src.name}: {channels}ch, {sampwidth*8}bit")

    samples = list(struct.unpack(f"<{len(raw)//2}h", raw))
    if not samples:
        raise ValueError(f"Fichier vide: {src}")

    # Trim leading/trailing silence while keeping natural breath/tail margins.
    first = 0
    for i, s in enumerate(samples):
        if abs(s) >= SILENCE_THRESHOLD:
            first = i
            break
    last = len(samples) - 1
    for i in range(len(samples) - 1, -1, -1):
        if abs(samples[i]) >= SILENCE_THRESHOLD:
            last = i
            break

    lead_pad = int(framerate * 0.025)
    tail_pad = int(framerate * 0.060)
    start = max(0, first - lead_pad)
    end = min(len(samples), last + 1 + tail_pad)
    trimmed = samples[start:end]

    peak = max(abs(s) for s in trimmed) or 1
    scale = (32767.0 * TARGET_PEAK) / peak
    fade_in = min(int(framerate * 0.006), len(trimmed) // 4)
    fade_out = min(int(framerate * 0.012), len(trimmed) // 4)

    out: list[int] = []
    n = len(trimmed)
    for i, s in enumerate(trimmed):
        val = s * scale
        if i < fade_in and fade_in > 0:
            val *= i / fade_in
        elif i >= n - fade_out and fade_out > 0:
            val *= (n - 1 - i) / fade_out
        out.append(max(-32767, min(32767, int(round(val)))))

    dst.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(dst), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(framerate)
        w.writeframes(struct.pack(f"<{len(out)}h", *out))

    return len(out) / framerate, dst.stat().st_size


def main() -> int:
    total_bytes = 0
    for src_name, dst_name in EXPORTS:
        src = SRC_DIR / src_name
        dst = DST_DIR / dst_name
        dur, size = process_wav(src, dst)
        total_bytes += size
        print(f"OK  {dst_name:<24} {dur:4.2f}s  ({size/1024:6.1f} Ko)")
    for src_name, dst_name in BATTLE_EXPORTS:
        src = BATTLE_SRC_DIR / src_name
        if not src.exists():
            continue
        dst = DST_DIR / dst_name
        dur, size = process_wav(src, dst)
        total_bytes += size
        print(f"OK  {dst_name:<24} {dur:4.2f}s  ({size/1024:6.1f} Ko)")
    print(f"DONE {len(EXPORTS) + len(BATTLE_EXPORTS)} fichiers -> {DST_DIR} ({total_bytes / (1024 * 1024):.2f} Mo)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
