FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/app/hf-cache \
    HF_HUB_DISABLE_TELEMETRY=1

COPY requirements.txt requirements-tts.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
 && pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.5.1 \
 && pip install --no-cache-dir -r requirements-tts.txt

COPY app/ ./app/
COPY simulation/ ./simulation/

# Download the Assamese, Hindi and English voices now, so the container speaks without internet.
RUN python -c "from app.tts import preload; preload()" \
 && HF_HUB_OFFLINE=1 python -c "from app.tts import synthesise; print(synthesise('Hello', 'en')['sampleRate'])"
ENV HF_HUB_OFFLINE=1

EXPOSE 8000

# Render (and others) pass the port in $PORT; Docker Compose uses 8000.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
