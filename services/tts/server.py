"""Speech API: uv run uvicorn server:app --port 8123"""

import base64
import io

import soundfile as sf
from fastapi import FastAPI
from pydantic import BaseModel, Field

from speech import SAMPLE_RATE, synthesize

app = FastAPI()


class SpeechRequest(BaseModel):
    text: str = Field(min_length=1)
    voice: str = Field(pattern=r"^[ab][fm]_[a-z]+$")
    speed: float = Field(default=1.0, ge=0.5, le=2.0)


@app.post("/speech")
def speech(req: SpeechRequest):
    audio, words = synthesize(req.text, req.voice, req.speed)
    wav = io.BytesIO()
    sf.write(wav, audio, SAMPLE_RATE, format="WAV")
    return {
        "wavBase64": base64.b64encode(wav.getvalue()).decode(),
        "durationSeconds": len(audio) / SAMPLE_RATE,
        "words": words,
    }
