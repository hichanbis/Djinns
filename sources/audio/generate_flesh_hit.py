"""Generate an organic sword-into-flesh slash & body thud WAV for Djinns (public/audio/hit.wav).

Layers:
  1. Wet blade-into-flesh slice transient (band-passed noise sweeping 2.6 kHz -> 620 Hz, 55 ms)
  2. Deep organic body impact thud (145 Hz -> 44 Hz pitch-drop sine + soft saturation, 130 ms)
  3. Muffled leather/cloth tear tail (low-passed 780 Hz noise, 110 ms)

No metallic high-frequency ringing.
"""
import math
import random
import struct
import wave
from pathlib import Path

SAMPLE_RATE = 32000
DURATION = 0.28
N = int(SAMPLE_RATE * DURATION)


def generate(out_path: Path) -> None:
    rng = random.Random(20260419)
    samples = [0.0] * N

    # One-pole filter states for noise shaping
    lp_slice = 0.0
    hp_slice = 0.0
    prev_in = 0.0
    lp_tear = 0.0
    phase = 0.0

    for i in range(N):
        t = i / SAMPLE_RATE
        white = rng.uniform(-1.0, 1.0)

        # 1. Sharp wet flesh-cut transient (band-pass sweeping down 2600 -> 620 Hz)
        slice_env = math.exp(-t / 0.024) * min(1.0, t / 0.0025)
        fc_slice = 620.0 + 2000.0 * math.exp(-t / 0.018)
        alpha_lp = min(0.95, 2.0 * math.pi * fc_slice / (SAMPLE_RATE + 2.0 * math.pi * fc_slice))
        lp_slice += alpha_lp * (white - lp_slice)
        # High-pass around 260 Hz to keep slice crisp without mud
        hp_slice = 0.94 * (hp_slice + lp_slice - prev_in)
        prev_in = lp_slice
        slice_sig = hp_slice * slice_env * 1.45

        # 2. Organic low-end body thud (145 Hz -> 44 Hz)
        thud_env = math.exp(-t / 0.048) * min(1.0, t / 0.003)
        freq = 44.0 + 101.0 * math.exp(-t / 0.016)
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        thud_sig = math.tanh(math.sin(phase) * 1.8) * thud_env * 0.92

        # 3. Short muffled cloth/flesh tear tail
        tear_env = math.exp(-max(0.0, t - 0.012) / 0.042) * min(1.0, t / 0.012)
        lp_tear += 0.14 * (white - lp_tear)
        tear_sig = lp_tear * tear_env * 0.55

        val = slice_sig + thud_sig + tear_sig
        # Soft limiter + short fade-out at end
        if i > N - 320:
            val *= (N - i) / 320.0
        samples[i] = math.tanh(val * 1.15)

    peak = max(abs(s) for s in samples) or 1.0
    scale = 0.92 / peak
    pcm = struct.pack(f'<{N}h', *(int(max(-32767, min(32767, s * scale * 32767))) for s in samples))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm)


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    target = root / 'public' / 'audio' / 'hit.wav'
    generate(target)
    print(f'Wrote {target} ({target.stat().st_size} bytes)')
