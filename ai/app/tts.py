"""Open-source text-to-speech for the elder's screens: Meta MMS-TTS (VITS), one small model per language.

Used when Bhashini is not configured. Runs on CPU; each model is ~36M parameters and is baked into the
Docker image at build time, so speaking needs no internet. Models are loaded lazily on first use.
Licence of the MMS-TTS checkpoints: CC-BY-NC 4.0 (non-commercial).
"""

from __future__ import annotations

import base64
import io
import os
import threading
import wave
from collections import OrderedDict
from typing import Any, Dict, Tuple

# Screen language code -> Hugging Face model id. Override with TTS_MODEL_<CODE>, e.g. TTS_MODEL_AS.
MODELS: Dict[str, str] = {
    "as": os.getenv("TTS_MODEL_AS", "facebook/mms-tts-asm"),
    "hi": os.getenv("TTS_MODEL_HI", "facebook/mms-tts-hin"),
    "en": os.getenv("TTS_MODEL_EN", "facebook/mms-tts-eng"),
}
# uroman language codes (ISO 639-3) for models trained on romanised text.
UROMAN_LANG = {"as": "asm", "hi": "hin", "en": "eng"}
# Names the backend may send instead of codes.
ALIASES = {"assamese": "as", "hindi": "hi", "english": "en", "asm": "as", "hin": "hi", "eng": "en"}

MAX_CHARS = 500
CACHE_SIZE = 128

_lock = threading.Lock()
_loaded: Dict[str, Tuple[Any, Any]] = {}
_cache: "OrderedDict[Tuple[str, str], Dict[str, Any]]" = OrderedDict()
_uroman = None


class TtsUnavailable(RuntimeError):
    """The speech libraries or the model for this language are not installed."""


def language_code(language: str) -> str:
    key = language.strip().lower()
    code = ALIASES.get(key, key[:2])
    if code not in MODELS:
        raise ValueError(f"No voice for language '{language}'. Available: {', '.join(sorted(MODELS))}")
    return code


def _load(code: str) -> Tuple[Any, Any]:
    with _lock:
        if code not in _loaded:
            try:
                from transformers import AutoTokenizer, VitsModel  # heavy: imported only when speech is needed
            except ImportError as e:  # pragma: no cover - only without the TTS extras
                raise TtsUnavailable("Text-to-speech libraries are not installed") from e
            model_id = MODELS[code]
            try:
                _loaded[code] = (VitsModel.from_pretrained(model_id).eval(), AutoTokenizer.from_pretrained(model_id))
            except Exception as e:  # pragma: no cover - missing model files
                raise TtsUnavailable(f"Voice model {model_id} is not available: {e}") from e
        return _loaded[code]


def _romanise(text: str, code: str) -> str:
    global _uroman
    if _uroman is None:
        import uroman  # noqa: PLC0415

        _uroman = uroman.Uroman()
    return _uroman.romanize_string(text, lcode=UROMAN_LANG[code])


def _wav_base64(samples: Any, rate: int) -> str:
    import numpy as np

    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm.tobytes())
    return base64.b64encode(buf.getvalue()).decode("ascii")


def synthesise(text: str, language: str) -> Dict[str, Any]:
    """Speak `text` in `language`; returns base64 WAV (16-bit mono) and its sample rate."""
    code = language_code(language)
    text = " ".join(text.split())[:MAX_CHARS]
    if not text:
        raise ValueError("Nothing to say")
    key = (code, text)
    if key in _cache:
        _cache.move_to_end(key)
        return _cache[key]

    try:
        import torch
    except ImportError as e:  # light image (Render free plan): no voice models installed
        raise TtsUnavailable("Text-to-speech is not installed on this server") from e

    model, tokenizer = _load(code)
    spoken = _romanise(text, code) if getattr(tokenizer, "is_uroman", False) else text
    inputs = tokenizer(spoken, return_tensors="pt")
    if inputs["input_ids"].shape[-1] == 0:
        raise ValueError("Nothing this voice can read in that text")
    with torch.no_grad():
        waveform = model(**inputs).waveform[0].cpu().numpy()
    rate = int(model.config.sampling_rate)
    out = {
        "audioBase64": _wav_base64(waveform, rate),
        "mimeType": "audio/wav",
        "sampleRate": rate,
        "language": code,
        "model": MODELS[code],
    }
    _cache[key] = out
    if len(_cache) > CACHE_SIZE:
        _cache.popitem(last=False)
    return out


def preload() -> None:
    """Download every model (used at image build time so the container can speak offline)."""
    for code in MODELS:
        _load(code)
