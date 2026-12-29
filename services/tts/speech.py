"""Text to audio plus word timings, using Kokoro."""

import json
from functools import lru_cache
from pathlib import Path

import numpy as np
from kokoro import KModel, KPipeline

SAMPLE_RATE = 24_000
REPO = "hexgrad/Kokoro-82M"
VOICES = Path(__file__).resolve().parents[2] / "packages/core/src/kokoro.json"
# The studio's own voices: each is a blend of others, with the pace that suits it.
BLENDS = {v["id"]: v for v in json.loads(VOICES.read_text()) if "mix" in v}


@lru_cache(maxsize=1)
def _model() -> KModel:
    return KModel(repo_id=REPO).eval()


@lru_cache(maxsize=2)
def _pipeline(lang: str) -> KPipeline:
    # Voice names start with their accent: a = American, b = British.
    pipeline = KPipeline(lang_code=lang, repo_id=REPO, model=_model())
    for name, blend in BLENDS.items():
        if name[0] == lang:
            pipeline.voices[name] = sum(pipeline.load_single_voice(v) * share for v, share in blend["mix"].items())
    return pipeline


def group_words(tokens: list[tuple[str, bool, float | None, float | None]]) -> list[dict]:
    """Join (text, space after, start, end) pieces into the words between spaces, as the story
    counts them. Quotes, brackets and "$" stay with the word they touch, whichever side they're on."""
    words: list[dict] = []
    group: list[tuple[str, float | None, float | None]] = []

    def close():
        if not group:
            return
        text = "".join(t for t, _, _ in group)
        spoken = [(a, b) for t, a, b in group if any(c.isalnum() for c in t)]
        group.clear()
        if spoken:
            starts = [a for a, _ in spoken if a is not None]
            ends = [b for _, b in spoken if b is not None]
            words.append({"text": text, "start": min(starts, default=None), "end": max(ends, default=None)})
        elif words:
            # A dash or "&" on its own isn't a word, so it shows with the one before it.
            words[-1]["text"] += f" {text}"

    for text, space, start, end in tokens:
        group.append((text, start, end))
        if space:
            close()
    close()
    # Kokoro leaves out a time now and then; the words on either side show where it goes.
    for i, word in enumerate(words):
        before = words[i - 1]["end"] if i else 0.0
        if word["start"] is None:
            word["start"] = before
        if word["end"] is None:
            later = next((w["start"] for w in words[i + 1 :] if w["start"] is not None), word["start"])
            word["end"] = max(word["start"], later)
    return words


def synthesize(text: str, voice: str, speed: float = 1.0) -> tuple[np.ndarray, list[dict]]:
    """Return mono float audio and [{text, start, end}] in seconds."""
    chunks, tokens, offset = [], [], 0.0
    speed *= BLENDS.get(voice, {}).get("pace", 1)
    at = lambda t: None if t is None else round(offset + t, 3)
    for result in _pipeline(voice[0])(text, voice=voice, speed=speed):
        if result.audio is None:
            continue
        own = [(t.text, bool(t.whitespace), at(t.start_ts), at(t.end_ts)) for t in result.tokens or []]
        if own:
            # Long texts are spoken in pieces, which always end between words.
            own[-1] = (own[-1][0], True, *own[-1][2:])
        tokens += own
        audio = result.audio.numpy()
        chunks.append(audio)
        offset += len(audio) / SAMPLE_RATE
    if not chunks:
        raise ValueError("No speech was generated")
    return np.concatenate(chunks), group_words(tokens)
