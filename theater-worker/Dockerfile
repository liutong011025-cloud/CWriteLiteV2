# CPU-only Production Dockerfile for CWriteLite Animated Story Theater Worker (Zero GPU)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    THEATER_HOST=0.0.0.0 \
    THEATER_PORT=8787 \
    TTS_PROVIDER=mimo \
    MAX_CONCURRENT_RENDERS=1

# Install FFmpeg, CJK fonts for crisp Chinese + English rendering, and Playwright runtime deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-noto-cjk \
    fonts-dejavu-core \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt \
    && playwright install --with-deps chromium

COPY engine /app/engine
COPY service /app/service
COPY cli.py /app/cli.py

RUN mkdir -p /app/data /app/cache/cutouts /app/cache/downloads /app/jobs /app/previews

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8787/health || exit 1

CMD ["python", "-m", "service.server"]
