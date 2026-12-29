"""Text to audio plus word timings, using Kokoro."""

from functools import lru_cache

import numpy as np
from kokoro import KModel, KPipeline

SAMPLE_RATE = 24_000
REPO = "hexgrad/Kokoro-82M"


@lru_cache(maxsize=1)
def _model() -> KModel:
    return KModel(repo_id=REPO).eval()


@lru_cache(maxsize=2)
def _pipeline(lang: str) -> KPipeline:
    # Voice names start with their accent: a = American, b = British.
    return KPipeline(lang_code=lang, repo_id=REPO, model=_model())


def synthesize(text: str, voice: str, speed: float = 1.0) -> tuple[np.ndarray, list[dict]]:
    """Return mono float audio and [{text, start, end}] in seconds."""
    chunks, words, offset = [], [], 0.0
    for result in _pipeline(voice[0])(text, voice=voice, speed=speed):
        if result.audio is None:
            continue
        joins_previous = False
        for token in result.tokens or []:
            timed = token.start_ts is not None and token.end_ts is not None
            if not any(c.isalnum() for c in token.text) or (joins_previous and words):
                # Punctuation and pieces like "'s" belong to the word before them.
                if words:
                    words[-1]["text"] += token.text
                    if timed and any(c.isalnum() for c in token.text):
                        words[-1]["end"] = round(offset + token.end_ts, 3)
            else:
                if not timed:
                    raise ValueError(f"No timing for {token.text!r}")
                words.append({
                    "text": token.text,
                    "start": round(offset + token.start_ts, 3),
                    "end": round(offset + token.end_ts, 3),
                })
            joins_previous = not token.whitespace
        audio = result.audio.numpy()
        chunks.append(audio)
        offset += len(audio) / SAMPLE_RATE
    if not chunks:
        raise ValueError("No speech was generated")
    return np.concatenate(chunks), words
