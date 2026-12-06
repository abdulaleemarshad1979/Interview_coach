"""
Local Text-to-Speech microservice for Interview Coach, backed by Oomni/mithi-tiny
(13M parameters, Apache-2.0, 24 kHz). Runs on CPU, no internet call and no API key.

Setup (Python 3.10-3.12; misaki does not publish wheels for 3.14 yet):
    uv venv --python 3.12 .venv
    uv pip install --python .venv/bin/python -r requirements.txt
    hf download Oomni/mithi-tiny --local-dir models/mithi-tiny
    .venv/bin/python tts_server.py --port 8091

Endpoint:
    POST /speak   { "text": "...", "speed": 1.0, "voice": "charvi", "lang": "en" } -> audio/wav
    GET  /health  -> { "status": "ok", "voice": "charvi", "voices": [...] }
"""

import argparse
import io
import os
import sys
import threading

import numpy as np
import soundfile as sf
import uvicorn
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

SAMPLE_RATE = 24000
LANGS = {"hi", "en", "bn", "gu", "kn", "ml", "mr", "or", "pa", "ta", "te"}

app = FastAPI(title="Interview Coach Local TTS (Mithi Tiny)")
_tts = None
_lock = threading.Lock()  # one synthesis at a time keeps CPU latency predictable


class SpeakRequest(BaseModel):
    text: str
    speed: float = 1.0
    voice: str | None = None
    lang: str | None = None


@app.on_event("startup")
def load_model():
    global _tts
    args = app.state.args
    sys.path.insert(0, args.model_dir)
    os.chdir(args.model_dir)  # run.py loads its weights relative to its own folder
    import torch
    torch.set_num_threads(args.threads)
    from run import Mithi

    print(f"[TTS] Loading Mithi Tiny from {args.model_dir} ...")
    _tts = Mithi(device=args.device)
    if args.warmup:  # off by default: the warm-up pass alone can exceed a 512 MB instance
        _tts.synthesize("Ready.", lang=args.lang, voice=args.voice)
    print("[TTS] Ready.")


@app.get("/health")
def health():
    args = app.state.args
    return {"status": "ok" if _tts else "loading", "voice": args.voice, "lang": args.lang, "voices": list(getattr(_tts, "voices", []) or [])}


@app.post("/speak")
def speak(req: SpeakRequest, x_tts_token: str | None = Header(default=None)):
    expected = os.environ.get("TTS_TOKEN")  # the public Render free tier has no private network
    if expected and x_tts_token != expected:
        raise HTTPException(401, "Unauthorized")
    if _tts is None:
        raise HTTPException(503, "Voice still loading, try again shortly.")
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(400, "text is required")
    args = app.state.args
    voice = req.voice if req.voice in ("charvi", "satvik") else args.voice
    lang = req.lang if req.lang in LANGS else args.lang
    with _lock:
        audio = _tts.synthesize(text[:2000], lang=lang, voice=voice)
    samples = audio.detach().cpu().numpy() if hasattr(audio, "detach") else np.asarray(audio)
    samples = np.squeeze(samples).astype("float32")
    speed = min(1.3, max(0.7, req.speed))
    if abs(speed - 1.0) > 0.01:  # simple resample-free time stretch is not available; apply light linear resample
        idx = np.arange(0, len(samples), speed)
        samples = np.interp(idx, np.arange(len(samples)), samples).astype("float32")
    buf = io.BytesIO()
    sf.write(buf, samples, SAMPLE_RATE, format="WAV", subtype="PCM_16")
    return Response(content=buf.getvalue(), media_type="audio/wav")


def parse_args():
    here = os.path.dirname(os.path.abspath(__file__))
    p = argparse.ArgumentParser()
    p.add_argument("--host", default="0.0.0.0")
    p.add_argument("--port", type=int, default=8091)
    p.add_argument("--model-dir", default=os.path.join(here, "models", "mithi-tiny"))
    p.add_argument("--voice", default="charvi", choices=["charvi", "satvik"])
    p.add_argument("--lang", default="en", choices=sorted(LANGS))
    p.add_argument("--device", default="cpu")
    p.add_argument("--warmup", action="store_true")
    p.add_argument("--threads", type=int, default=4)
    return p.parse_args()


if __name__ == "__main__":
    args = parse_args()
    app.state.args = args
    uvicorn.run(app, host=args.host, port=args.port)
