"""Read one short story in several voices: uv run samples.py"""

import json
import time
from pathlib import Path

import soundfile as sf

from speech import SAMPLE_RATE, synthesize

VOICES = ["af_heart", "am_michael", "am_fenrir", "bm_george"]
STORY = (
    "Nobody had answered the lighthouse on Europa in three hundred years. "
    "Every night, Mara switched it on anyway. One flash. Then darkness. "
    "Tonight, something under the ice blinked back. "
    "She checked the logs, and her hands went cold. "
    "It wasn't a reply. It was a countdown."
)


def main() -> None:
    out = Path(__file__).resolve().parents[2] / "out" / "voice-samples"
    out.mkdir(parents=True, exist_ok=True)
    for voice in VOICES:
        began = time.time()
        audio, words = synthesize(STORY, voice)
        sf.write(out / f"{voice}.wav", audio, SAMPLE_RATE)
        (out / f"{voice}.json").write_text(json.dumps(words, indent=2))
        print(f"{voice}: {len(audio) / SAMPLE_RATE:.1f}s audio, {len(words)} words, took {time.time() - began:.1f}s")


if __name__ == "__main__":
    main()
