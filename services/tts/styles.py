"""TikTok-style narrator presets in several styles: uv run styles.py"""

import json
import subprocess
import time
from pathlib import Path

import soundfile as sf

from samples import STORY
from speech import SAMPLE_RATE, synthesize

# name: (Kokoro voice, speed, pitch multiplier, extra ffmpeg filter)
STYLES = {
    "1-upbeat-female": ("af_bella", 1.15, 1.03, None),
    "2-fast-storytime-male": ("am_adam", 1.25, 1.0, None),
    "3-deep-movie-trailer": ("am_onyx", 0.9, 0.9, "aecho=0.8:0.6:45:0.15"),
    "4-whispery-asmr": ("af_nicole", 1.1, 1.0, None),
    "5-playful-male": ("am_puck", 1.15, 1.0, None),
    "6-british-storyteller": ("bf_emma", 1.0, 1.0, None),
}


def main() -> None:
    out = Path(__file__).resolve().parents[2] / "out" / "voice-samples" / "tiktok-styles"
    out.mkdir(parents=True, exist_ok=True)
    for name, (voice, speed, pitch, extra) in STYLES.items():
        began = time.time()
        audio, words = synthesize(STORY, voice, speed)
        filters = []
        if pitch != 1.0:
            # Shift pitch, then restore the tempo so the word timings still match.
            filters += [f"asetrate={round(SAMPLE_RATE * pitch)}", f"aresample={SAMPLE_RATE}", f"atempo={1 / pitch:.6f}"]
        if extra:
            filters.append(extra)
        filters.append("loudnorm=I=-14:TP=-1.5:LRA=11")
        raw = out / f"{name}.raw.wav"
        sf.write(raw, audio, SAMPLE_RATE)
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", raw, "-af", ",".join(filters), "-ar", "48000", out / f"{name}.wav"],
            check=True,
        )
        raw.unlink()
        (out / f"{name}.json").write_text(json.dumps(words, indent=2))
        drift = sf.info(out / f"{name}.wav").duration - len(audio) / SAMPLE_RATE
        print(f"{name} ({voice}): {len(audio) / SAMPLE_RATE:.1f}s, {len(words)} words, drift {drift:+.3f}s, took {time.time() - began:.1f}s")


if __name__ == "__main__":
    main()
