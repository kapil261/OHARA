"""Tests for the open-source text-to-speech endpoint (Meta MMS-TTS)."""

import base64

import pytest
from fastapi.testclient import TestClient

from app import tts
from app.config import ML_API_KEY
from app.main import app

client = TestClient(app)
HEADERS = {"X-ML-Key": ML_API_KEY}


def test_language_names_and_codes():
    assert tts.language_code("Assamese") == "as"
    assert tts.language_code("hindi") == "hi"
    assert tts.language_code("en") == "en"
    with pytest.raises(ValueError):
        tts.language_code("Klingon")


def test_needs_key_and_rejects_unknown_language():
    assert client.post("/tts", json={"text": "Hello", "language": "English"}).status_code == 401
    assert client.post("/tts", json={"text": "Hello", "language": "Klingon"}, headers=HEADERS).status_code == 400


@pytest.mark.parametrize("language,text", [("English", "Time for your medicine."), ("Assamese", "নমস্কাৰ"), ("Hindi", "नमस्ते")])
def test_speaks_each_language_as_wav(language, text):
    try:
        import transformers  # noqa: F401
    except ImportError:
        pytest.skip("speech libraries are installed only in the Docker image")
    res = client.post("/tts", json={"text": text, "language": language}, headers=HEADERS)
    assert res.status_code == 200
    body = res.json()
    wav = base64.b64decode(body["audioBase64"])
    assert body["mimeType"] == "audio/wav" and wav[:4] == b"RIFF" and len(wav) > 8000
