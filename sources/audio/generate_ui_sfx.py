"""Generate soft, non-aggressive JRPG battle UI confirm and cancel WAV cues for Djinns."""

from __future__ import annotations

import math
import os
import random
import struct
import wave

SAMPLE_RATE = 44100


def write_wav(path: str, samples: list[float], peak_target: float) -> None:
    max_abs = max((abs(s) for s in samples), default=1.0) or 1.0
    scale = peak_target / max_abs
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for sample in samples:
            clamped = max(-1.0, min(1.0, sample * scale))
            frames.extend(struct.pack("<h", int(round(clamped * 32767))))
        wf.writeframes(bytes(frames))


def soft_tone(
    duration: float,
    notes: list[tuple[float, float, float, float]],
    warmth: float,
    seed: int,
) -> list[float]:
    """Synthesize a warm, rounded plucked-wood / soft-chime UI cue.

    notes: list of (start_s, freq_hz, decay_tau_s, amp)
    """
    n_samples = int(round(duration * SAMPLE_RATE))
    buf = [0.0] * n_samples
    rng = random.Random(seed)

    # Gentle low-passed tactile tap (parchment/wood) at onset
    tap_lp = 0.0
    for i in range(min(n_samples, int(0.025 * SAMPLE_RATE))):
        t = i / SAMPLE_RATE
        env = math.sin(min(1.0, t / 0.004) * math.pi * 0.5) * math.exp(-t / 0.0045)
        noise = rng.uniform(-1.0, 1.0)
        tap_lp += (noise - tap_lp) * 0.14
        buf[i] += tap_lp * env * 0.14

    for start_s, freq, tau, amp in notes:
        start_i = int(round(start_s * SAMPLE_RATE))
        attack_s = 0.007
        for i in range(start_i, n_samples):
            t = (i - start_i) / SAMPLE_RATE
            attack = 0.5 * (1.0 - math.cos(math.pi * min(1.0, t / attack_s)))
            env1 = attack * math.exp(-t / tau)
            env2 = attack * math.exp(-t / (tau * 0.48))
            env3 = attack * math.exp(-t / (tau * 0.25))

            # Subtle pitch settle for organic feel
            phase = 2.0 * math.pi * freq * t
            val = (
                math.sin(phase) * env1
                + warmth * 0.22 * math.sin(2.0 * phase) * env2
                + warmth * 0.05 * math.sin(3.0 * phase) * env3
            )
            buf[i] += val * amp

    # Smooth fade-out on the last 18 ms to guarantee zero clicks
    fade_n = int(0.018 * SAMPLE_RATE)
    for k in range(fade_n):
        idx = n_samples - fade_n + k
        if idx >= 0:
            buf[idx] *= 0.5 * (1.0 + math.cos(math.pi * (k + 1) / fade_n))

    return buf


def main() -> None:
    out_dir = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", "public", "audio"))

    # Confirm: gentle rising fifth (D5 -> A5), warm and clear without harshness
    confirm_samples = soft_tone(
        duration=0.18,
        notes=[
            (0.0, 587.33, 0.048, 0.72),
            (0.042, 880.00, 0.068, 0.88),
        ],
        warmth=0.85,
        seed=101,
    )
    write_wav(os.path.join(out_dir, "ui-confirm.wav"), confirm_samples, peak_target=0.35)

    # Cancel: soft descending fourth (A4 -> E4), warmer/darker register
    cancel_samples = soft_tone(
        duration=0.16,
        notes=[
            (0.0, 440.00, 0.044, 0.78),
            (0.038, 329.63, 0.058, 0.82),
        ],
        warmth=0.55,
        seed=202,
    )
    write_wav(os.path.join(out_dir, "ui-cancel.wav"), cancel_samples, peak_target=0.32)
    print("Generated ui-confirm.wav and ui-cancel.wav in", out_dir)


if __name__ == "__main__":
    main()
