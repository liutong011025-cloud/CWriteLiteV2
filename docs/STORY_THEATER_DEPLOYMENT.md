# CWriteLite Story Theater v3 — Deployment & API Guide

The Story Theater v3 pipeline transforms student-authored **stories, Mindmaps, character illustrations, and optional Drama scenes** in CWriteLite into multi-style animated short films (H.264/AAC MP4 + 8-panel preview contact sheet). It runs on **CPU-only classroom or cloud servers** without requiring a GPU and integrates with CWriteLite without any Prisma schema migrations.

> **Scope Note**: This repository ships the standalone `theater-worker/` render service, the shared helper module (`lib/story-theater.ts`), and the authenticated Next.js App Router endpoint (`app/api/story-theater/route.ts`). Frontend UI entry points are intentionally deferred to a separate pull request so existing Drama Video flows remain untouched.

---

## 1. System Architecture

```text
CWriteLite (Next.js App Router)
   |-- lib/story-theater.ts              (config, revisionHash, character merge, payload builder)
   |-- app/api/story-theater/route.ts    (session auth, Prisma VideoJob cache, IDOR guard, Range proxy)
   |      |  POST /jobs, GET /jobs/{id}, GET /styles (Authorization: Bearer THEATER_WORKER_SECRET)
   v      v
theater-worker/ (CPU-only HTTP Worker :8787, SQLite data/jobs.db)
   |-- 1. AI Film & Style Director v3 (service/director.py)
   |      |-- Autonomous direction across 6 orthogonal filmmaking axes + style rationale
   |      |-- <student_story_data> prompt-injection fence + strict Pydantic allowlists
   |      |-- Anti-template shot diversity validator (>= 3 distinct shot_types) + editing-flow guardrails
   |      +-- Sanitized inline SVG prop filter (service/svg_sanitizer.py) + deterministic fallback
   |-- 2. Automatic Character Cutout Cache (service/cutouts.py)
   |      +-- Border BFS flood-fill + guarded interior loops + edge decontamination (SHA-256 disk cache)
   |-- 3. Cloud Voice Synthesis (service/tts_providers.py)
   |      |-- Production default: Xiaomi MiMo TTS API (mimo-v2.5-tts / voicedesign), zero local GPU
   |      +-- Offline dev fallback: local_qwen (via LOCAL_QWEN_PYTHON)
   |-- 4. CPU-Only Audio Mixer (service/audio_mixer.py)
   |      +-- 10 style BGM beds + 6 multi-act BGM arcs + 11 SFX + narration ducking + -1.2 dB limiter (48 kHz stereo)
   +-- 5. Deterministic Browser Renderer (service/renderer.py + engine/web/)
          +-- Playwright Chromium + FFmpeg CFR pipe, default 720p30 smooth mode / 720p24 fast / 1080p30 HD
```

---

## 2. Zero Prisma Migrations & Security Model

- **Prisma `VideoJob` reuse**: Story Theater jobs persist in the existing `VideoJob` table with `model = 'cwrite-theater-v3'` and `plan.mode = 'theater-v3'`. No database migrations are required, and existing Drama Video jobs remain completely isolated.
- **Deterministic caching**: `buildTheaterRevisionHash()` hashes `cwrite-theater-v3`, story content, optional drama canvas, quality preset, and style override. Repeat `POST /api/story-theater` calls return immediately from `VideoJob` (`cached: true`) once succeeded.
- **Strict IDOR protection**: On `GET /api/story-theater?storyId=...&workerJobId=...` (status polling, video streaming, or preview streaming), the route validates `workerJobId` format and verifies ownership in Prisma (`storyId`, `userId`, `model = 'cwrite-theater-v3'`, `plan.workerJobId === workerJobId`) **before** contacting the worker. Unauthorized or unknown IDs return `404` without hitting `theater-worker`.
- **Character & asset ownership**: Character lookups are scoped strictly to `{ id: { in: charIds }, userId: user.id }`, with `story.characterSnapshots` fallback and relative `/...` URL resolution against `APP_BASE_URL`.
- **Vercel bundle isolation**: `.vercelignore` excludes `theater-worker/` so Python, Chromium, and bundled render assets are never uploaded to Vercel serverless functions.

---

## 3. Six-Axis Combinatorial Engine & Built-In Styles

The engine combines **six orthogonal filmmaking axes** exposed via `GET /capabilities` and `GET /styles`:

1. **Art Styles (10 presets)**: Visual grading, bespoke stage framing, typography, speech bubbles, subtitles, and default soundscape (`watercolor_storybook`, `nostalgic_cinema`, `scifi_holo`, `comic_pop`, `ink_poetic`, `campus_bright`, `mystery_noir`, `magic_fantasy`, `retro_pixel_arcade`, `stage_puppet_theater`).
2. **Cinematic Shot & Layout Grammars (8 `shot_type`s, per-scene & per-cue)**: `establishing_wide`, `two_shot_stage`, `speaker_closeup`, `over_shoulder_focus`, `split_diptych`, `comic_panel_grid`, `prop_insert_closeup`, and `poetic_intertitle`.
3. **Living 2D Character Acting**: 5 motion presets (`none`, `enter_walk`, `exit_walk`, `step_closer`, `step_back`), 10 emotional poses, and 9 hand-drawn reaction emotes.
4. **Dynamic Lighting x Atmosphere FX**: 8 lighting moods layered with 23 composable FX primitives.
5. **Story-Accurate Backdrops**: Student Drama backgrounds (`drama:*`), 8 animated procedural environments (`proc:*`), and 23 bundled illustrated scenes (`fallback:*`).
6. **Smart Subtitles, Transitions & Multi-Act Score**: `auto_smart` non-redundant subtitles, 9 frame-accurate transitions, and 6 musical dynamics arcs (`bgm_arc`).

---

## 4. Environment Configuration

### A. Standalone Worker (`theater-worker/.env`)

Copy `theater-worker/.env.example` to `theater-worker/.env` and populate production secrets via your secret manager (never commit `.env`):

| Variable | Required | Default | Description |
|---|---|---|---|
| `VIDEO_WORKER_SECRET` | Yes | — | Shared Bearer authentication token between CWriteLite and the worker |
| `THEATER_HOST` | No | `0.0.0.0` | Bind address for the HTTP worker |
| `THEATER_PORT` | No | `8787` | Bind port for the HTTP worker |
| `MAX_CONCURRENT_RENDERS` | No | `1` | Max simultaneous render jobs to bound CPU and RAM usage |
| `DIRECTOR_BASE_URL` | No | `https://api.xiaomimimo.com/v1` | OpenAI-compatible AI Style Director base URL |
| `DIRECTOR_API_KEY` | Prod | — | API key for the AI Style Director endpoint |
| `DIRECTOR_MODEL` | No | `xiaomi/mimo-v2.6-flash` | LLM model name for storyboard direction |
| `TTS_PROVIDER` | No | `mimo` | Use `mimo` in production; `local_qwen` for offline local development |
| `MIMO_BASE_URL` | No | `https://api.xiaomimimo.com/v1` | Xiaomi MiMo TTS API base URL |
| `MIMO_API_KEY` | Prod | — | Xiaomi MiMo TTS API key (required when `TTS_PROVIDER=mimo`) |
| `MIMO_TTS_MODE` | No | `preset` | `preset` (`mimo-v2.5-tts`) or `voicedesign` (`mimo-v2.5-tts-voicedesign`) |
| `MIMO_TTS_CONCURRENCY` | No | `4` | Max concurrent TTS synthesis requests per job (with 429/5xx backoff) |

### B. CWriteLite Next.js App (`.env` / Vercel Env Vars)

Add the following optional variables (documented in `env.example`):

```env
THEATER_WORKER_URL=https://theater-worker.example.com
THEATER_WORKER_SECRET=<same secret configured as VIDEO_WORKER_SECRET on the worker>
APP_BASE_URL=https://your-cwritelite-origin.example.com
```

If `THEATER_WORKER_URL` or `THEATER_WORKER_SECRET` are omitted, `lib/story-theater.ts` falls back to `VIDEO_WORKER_URL` and `VIDEO_WORKER_SECRET`. When unconfigured, `POST /api/story-theater` returns `503` (`{ configured: false }`) and `GET /api/story-theater?storyId=...` returns `{ configured: false, styles: [], jobs }`.

---

## 5. Quality Modes & CPU-Only Sizing

All modes use constant frame rate (CFR) H.264/AAC encoding via Playwright Chromium + FFmpeg:

| Mode | Resolution / FPS | Recommended Use Case | Est. Time for 75s Film (4 vCPU) | Output Size |
|---|---|---|---|---|
| **`720p30` (Default)** | `1280x720 @ 30fps` | Smooth classroom generation and everyday playback | ~45–80 s | ~6–12 MB |
| **`720p24` (Fast)** | `1280x720 @ 24fps` | CPU- or bandwidth-constrained batch renders | ~35–65 s | ~5–10 MB |
| **`1080p30` (HD)** | `1920x1080 @ 30fps` | School showcases, large screens, keepsake downloads | ~110–180 s | ~15–28 MB |

**Hardware recommendations (zero GPU required):**
- **Single classroom (<= 40 students)**: 4 vCPU / 4 GB RAM / 20 GB SSD, `MAX_CONCURRENT_RENDERS=1`.
- **Multi-class deployment (100+ concurrent students)**: 8 vCPU / 8 GB RAM with `MAX_CONCURRENT_RENDERS=2`, or horizontal scaling behind a load balancer with shared cache storage.

---

## 6. Docker Startup & Verification

```bash
cd theater-worker
cp .env.example .env
# Edit .env to set VIDEO_WORKER_SECRET, DIRECTOR_API_KEY, and MIMO_API_KEY
docker compose up -d --build

# Verify worker readiness
curl -fsS http://127.0.0.1:8787/health
curl -fsS http://127.0.0.1:8787/styles
curl -fsS http://127.0.0.1:8787/capabilities
```

---

## 7. Next.js API Contract (`app/api/story-theater/route.ts`)

All endpoints require an authenticated CWriteLite session (`401` otherwise):

- **`POST /api/story-theater`**:
  - Body: `{ storyId: string, dramaId?: string | null, quality?: "720p30" | "720p24" | "1080p30", styleOverride?: string | "auto" | null }`
  - Returns cached result (`200`, `cached: true`) if a succeeded `VideoJob` exists for the same `revisionHash`, or submits to the worker (`202`), upserts `VideoJob`, and returns `{ jobId, workerJobId, status, stage, styleId, styleRationale, outputUrl, previewUrl }`.
- **`GET /api/story-theater?storyId=<id>`**:
  - Lists the authenticated user's `cwrite-theater-v3` jobs for the story alongside available worker styles (`{ configured, styles, jobs }`).
- **`GET /api/story-theater?storyId=<id>&workerJobId=<jobId>`**:
  - Verifies ownership in Prisma, polls the worker for live progress (`directing -> cutouts -> tts -> mixing -> rendering -> succeeded`), syncs `VideoJob`, and returns `{ ...job, outputUrl, previewUrl }`.
- **`GET /api/story-theater?storyId=<id>&workerJobId=<jobId>&stream=video`**:
  - Proxies the MP4 stream with HTTP `Range` support (`206 Partial Content`, `Accept-Ranges: bytes`, `Cache-Control: private, max-age=3600`).
- **`GET /api/story-theater?storyId=<id>&workerJobId=<jobId>&stream=preview`**:
  - Proxies the 8-panel PNG contact sheet (`Cache-Control: private, max-age=3600`).
