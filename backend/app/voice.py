"""Local voice peripherals. No model prompts, audio logs or session writes."""

import asyncio
import base64
import json
import io
import wave
import threading
import logging
import os
import subprocess
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from .engine import EXAMINER, opening

router = APIRouter(prefix="/api/voice")
resources = Path(__file__).resolve().parents[1] / "models" / "sensevoice"
# One CPU decode at a time. Synthesis must never block streaming model responses.
speech_limit = asyncio.Semaphore(1)
recognition_limit = asyncio.Lock()


class Question(BaseModel):
    role: str = Field(default=EXAMINER, max_length=32)
    english: bool = False
    text: str = Field(min_length=1, max_length=2200)


voice_dir = resources.parent / "kokoro-multi-lang-v1_1"
voice_lock = threading.Lock()
speaker_id = 68


@lru_cache(maxsize=1)
def narrator():
    import sherpa_onnx as so

    # Use relative paths for Windows machines with non-ASCII user folders.
    root = Path(os.path.relpath(voice_dir))

    def path(file):
        return (root / file).as_posix()

    model = so.OfflineTtsKokoroModelConfig(
        model=path("model.onnx"),
        voices=path("voices.bin"),
        tokens=path("tokens.txt"),
        lexicon=path("lexicon-us-en.txt") + "," + path("lexicon-zh.txt"),
    )
    cfg = so.OfflineTtsConfig(
        model=so.OfflineTtsModelConfig(kokoro=model, num_threads=4),
        rule_fsts=path("number-zh.fst"),
    )
    if not cfg.validate():
        raise ValueError("Invalid local voice pack")
    return so.OfflineTts(cfg)


def neural_audio(text):
    import numpy as np

    with voice_lock:
        audio = narrator().generate(text=text, sid=speaker_id, speed=0.96)
    if not len(audio.samples):
        raise ValueError("No speech generated")
    result = io.BytesIO()
    with wave.open(result, "wb") as wav:
        wav.setparams((1, 2, audio.sample_rate, 0, "NONE", "NONE"))
        wav.writeframes(
            (np.asarray(audio.samples).clip(-1, 1) * 30000).astype("<i2").tobytes()
        )
    return result.getvalue()


def synthesize(q):
    if (voice_dir / "model.onnx").is_file():
        try:
            # Only the fixed greeting can be cached on disk. Never save private questions.
            greeting = voice_dir / f"intro-{speaker_id}.wav"
            if q.text == opening() and greeting.is_file():
                return greeting.read_bytes()
            return neural_audio(q.text)
        except Exception:
            logging.getLogger(__name__).warning(
                "Local neural voice unavailable. Using system voice."
            )
    return system_voice(q)


def system_voice(q):
    data = dict(
        text=q.text, name="Microsoft Kangkang", pitch=0.91, rate=1.04, english=q.english
    )
    program = (
        Path(os.environ["SystemRoot"])
        / "System32/WindowsPowerShell/v1.0/powershell.exe"
    )
    out = subprocess.run(
        [
            str(program),
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(Path(__file__).with_name("say.ps1")),
        ],
        input=base64.b64encode(json.dumps(data, ensure_ascii=False).encode()),
        capture_output=True,
        check=True,
        timeout=18,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    if not out.stdout.startswith(b"RIFF"):
        raise ValueError()
    return out.stdout


@router.post("/speak")
async def play(q: Question):
    async with speech_limit:
        try:
            return Response(
                await asyncio.to_thread(synthesize, q), media_type="audio/wav"
            )
        except Exception:
            raise HTTPException(503, "本机语音暂不可用，请检查语音包。")


@lru_cache(maxsize=1)
def recognizer():
    import sherpa_onnx

    return sherpa_onnx.OfflineRecognizer.from_sense_voice(
        model=str(resources / "model.int8.onnx"),
        tokens=str(resources / "tokens.txt"),
        num_threads=3,
        use_itn=True,
        language="auto",
    )


def transcribe(raw):
    import numpy as np

    if not all((resources / x).is_file() for x in ("model.int8.onnx", "tokens.txt")):
        raise FileNotFoundError()
    samples = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
    if np.max(np.abs(samples)) < 0.003:
        return ""
    engine = recognizer()
    pieces = []
    while samples.size:
        # Keep long answers in the model's window and cut near the quietest pause.
        stop = len(samples)
        if stop > 26 * 16000:
            window = samples[18 * 16000 : 25 * 16000].reshape(-1, 1600)
            stop = 18 * 16000 + int(np.argmin(np.mean(window**2, axis=1))) * 1600 + 800
        stream = engine.create_stream()
        stream.accept_waveform(16000, samples[:stop])
        engine.decode_stream(stream)
        pieces.append(stream.result.text.strip())
        samples = samples[stop:]
    return " ".join(pieces).strip()


@router.post("/transcribe")
async def listen(file: UploadFile):
    raw = await file.read(16000 * 2 * 121 + 1)
    if len(raw) % 2 or not 6400 <= len(raw) <= 16000 * 2 * 121:
        raise HTTPException(400, "每段录音需在 0.2 秒到 2 分钟之间。")
    async with recognition_limit:
        try:
            result = await asyncio.to_thread(transcribe, raw)
        except Exception:
            raise HTTPException(503, "本机转写暂不可用，请检查语音模型或先用文字作答。")
        if not result:
            raise HTTPException(422, "没有听清，请靠近麦克风重新录音。")
        return {"text": result}
