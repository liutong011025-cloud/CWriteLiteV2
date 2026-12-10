"""CPU-friendly queue-backed HTTP Worker Service aligned with CWriteLite VIDEO_WORKER_URL contract.

Endpoints:
  GET  /health                     -> readiness, version, 6-axis counts, TTS provider
  GET  /styles                     -> full 10-style catalog JSON + combinatorial axes summary
  GET  /capabilities               -> complete 6-axis combinatorial filmmaking capability manifest
  POST /jobs                       -> Bearer auth; revisionHash+quality+styleOverride cache hit; async render queue
  GET  /jobs/{jobId}               -> Bearer auth; status, stage, style_id, rationale, duration, download paths
  GET  /jobs/{jobId}/video.mp4     -> Bearer auth; supports HTTP Range streaming
  GET  /jobs/{jobId}/preview.png   -> Bearer auth; 8-panel contact sheet PNG
"""
from __future__ import annotations

import contextlib
import hmac
import http.server
import json
import os
import pathlib
import queue
import re
import socketserver
import sqlite3
import threading
import time
import urllib.parse
import uuid
from typing import Any, Callable

from .config import (
    ALLOWLIST_SHOT_TYPES,
    DATA_DIR,
    PROCEDURAL_SCENES,
    ensure_runtime_dirs,
    get_capabilities_manifest,
    load_style_catalog,
)
from .pipeline import run_theater_pipeline
from .schemas import JobSubmitRequest, StoryInput

_JOB_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{4,64}$")


class JobStore:
    """Thread-safe SQLite store for theater render jobs and revisionHash caching."""

    def __init__(self, db_path: pathlib.Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init_db()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock, contextlib.closing(self._conn()) as conn:
            with conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS jobs (
                        job_id TEXT PRIMARY KEY,
                        story_id TEXT NOT NULL,
                        revision_hash TEXT NOT NULL,
                        quality TEXT NOT NULL,
                        style_override TEXT NOT NULL DEFAULT '',
                        status TEXT NOT NULL,
                        stage TEXT NOT NULL,
                        style_id TEXT DEFAULT '',
                        style_rationale TEXT DEFAULT '',
                        duration REAL DEFAULT 0.0,
                        error TEXT DEFAULT '',
                        video_path TEXT DEFAULT '',
                        preview_path TEXT DEFAULT '',
                        payload_json TEXT NOT NULL,
                        created_at REAL NOT NULL,
                        updated_at REAL NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_jobs_cache
                    ON jobs (revision_hash, quality, style_override, status)
                    """
                )

    def find_cached(self, revision_hash: str, quality: str, style_override: str | None) -> dict[str, Any] | None:
        so = style_override or ""
        with self._lock, contextlib.closing(self._conn()) as conn:
            row = conn.execute(
                """
                SELECT * FROM jobs
                WHERE revision_hash = ? AND quality = ? AND style_override = ?
                  AND status IN ('queued', 'running', 'succeeded')
                ORDER BY created_at DESC LIMIT 1
                """,
                (revision_hash, quality, so),
            ).fetchone()
            if not row:
                return None
            rec = dict(row)
            if rec["status"] == "succeeded" and rec["video_path"] and not pathlib.Path(rec["video_path"]).exists():
                return None
            return rec

    def create_job(self, req: JobSubmitRequest) -> dict[str, Any]:
        now = time.time()
        job_id = f"job_{uuid.uuid4().hex[:14]}"
        payload_json = req.model_dump_json()
        with self._lock, contextlib.closing(self._conn()) as conn:
            with conn:
                conn.execute(
                    """
                    INSERT INTO jobs (
                        job_id, story_id, revision_hash, quality, style_override,
                        status, stage, payload_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, 'queued', 'queued', ?, ?, ?)
                    """,
                    (job_id, req.storyId, req.revisionHash, req.quality, req.styleOverride or "", payload_json, now, now),
                )
        return self.get_job(job_id)  # type: ignore[return-value]

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock, contextlib.closing(self._conn()) as conn:
            row = conn.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
            return dict(row) if row else None

    def update_job(self, job_id: str, **fields: Any) -> None:
        if not fields:
            return
        fields["updated_at"] = time.time()
        cols = ", ".join(f"{k} = ?" for k in fields)
        vals = list(fields.values()) + [job_id]
        with self._lock, contextlib.closing(self._conn()) as conn:
            with conn:
                conn.execute(f"UPDATE jobs SET {cols} WHERE job_id = ?", vals)


def format_job_response(rec: dict[str, Any], cached: bool = False) -> dict[str, Any]:
    job_id = rec["job_id"]
    ready = rec["status"] == "succeeded"
    return {
        "jobId": job_id,
        "storyId": rec["story_id"],
        "revisionHash": rec["revision_hash"],
        "quality": rec["quality"],
        "styleOverride": rec["style_override"] or None,
        "status": rec["status"],
        "stage": rec["stage"],
        "styleId": rec["style_id"] or None,
        "styleRationale": rec["style_rationale"] or None,
        "duration": round(float(rec["duration"] or 0.0), 2),
        "error": rec["error"] or None,
        "cached": cached,
        "videoUrl": f"/jobs/{job_id}/video.mp4" if ready else None,
        "previewUrl": f"/jobs/{job_id}/preview.png" if ready else None,
        "createdAt": rec["created_at"],
        "updatedAt": rec["updated_at"],
    }


class TheaterWorkerApp:
    """Bounded worker queue + HTTP server state."""

    def __init__(
        self,
        db_path: pathlib.Path | None = None,
        worker_secret: str | None = None,
        tts_provider: str | None = None,
        max_concurrent_renders: int | None = None,
        runner_fn: Callable[..., dict[str, Any]] | None = None,
    ) -> None:
        ensure_runtime_dirs()
        self.store = JobStore(db_path or (DATA_DIR / "jobs.db"))
        self.worker_secret = (
            worker_secret if worker_secret is not None else os.environ.get("VIDEO_WORKER_SECRET", "")
        ).strip()
        self.tts_provider = (tts_provider or os.environ.get("TTS_PROVIDER") or "mimo").strip().lower()
        self.max_workers = max(1, int(max_concurrent_renders or os.environ.get("MAX_CONCURRENT_RENDERS", "1")))
        self.runner_fn = runner_fn or run_theater_pipeline
        self._queue: queue.Queue[str | None] = queue.Queue()
        self._threads: list[threading.Thread] = []
        self._stop_event = threading.Event()

    def start_workers(self) -> None:
        for i in range(self.max_workers):
            t = threading.Thread(target=self._worker_loop, name=f"theater-worker-{i}", daemon=True)
            t.start()
            self._threads.append(t)

    def stop_workers(self) -> None:
        self._stop_event.set()
        for _ in self._threads:
            self._queue.put(None)
        for t in self._threads:
            t.join(timeout=3.0)

    def enqueue(self, job_id: str) -> None:
        self._queue.put(job_id)

    def verify_auth(self, auth_header: str | None) -> bool:
        if not self.worker_secret:
            return False
        if not auth_header or not auth_header.startswith("Bearer "):
            return False
        token = auth_header[7:].strip()
        return hmac.compare_digest(token, self.worker_secret)

    def _worker_loop(self) -> None:
        while not self._stop_event.is_set():
            job_id = self._queue.get()
            if job_id is None:
                self._queue.task_done()
                break
            try:
                self._process_job(job_id)
            finally:
                self._queue.task_done()

    def _process_job(self, job_id: str) -> None:
        rec = self.store.get_job(job_id)
        if not rec:
            return
        self.store.update_job(job_id, status="running", stage="directing")
        try:
            req = JobSubmitRequest.model_validate_json(rec["payload_json"])
            story: StoryInput = req.story
            if req.drama and not story.drama:
                story = story.model_copy(update={"drama": req.drama})
            if req.characters and not story.characters:
                story = story.model_copy(update={"characters": req.characters})

            def on_stage(stage: str, extra: dict[str, Any]) -> None:
                updates: dict[str, Any] = {"stage": stage}
                if "style_id" in extra:
                    updates["style_id"] = extra["style_id"]
                if "style_rationale" in extra:
                    updates["style_rationale"] = extra["style_rationale"]
                self.store.update_job(job_id, **updates)

            res = self.runner_fn(
                story=story,
                job_id=job_id,
                quality=req.quality,
                style_override=req.styleOverride,
                tts_provider_name=self.tts_provider,
                on_stage=on_stage,
            )
            self.store.update_job(
                job_id,
                status="succeeded",
                stage="succeeded",
                style_id=res.get("styleId", ""),
                style_rationale=res.get("styleRationale", ""),
                duration=float(res.get("duration", 0.0)),
                video_path=res.get("videoPath", ""),
                preview_path=res.get("previewPath", ""),
                error="",
            )
        except Exception as exc:
            self.store.update_job(job_id, status="failed", stage="failed", error=str(exc)[:1000])


class _ThreadedWorkerHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _make_handler(app: TheaterWorkerApp):
    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            pass

        def _send_json(self, code: int, data: dict[str, Any]) -> None:
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _require_auth(self) -> bool:
            if not app.verify_auth(self.headers.get("Authorization")):
                self._send_json(401, {"error": "Unauthorized: valid Bearer VIDEO_WORKER_SECRET required."})
                return False
            return True

        def _serve_file(self, path: pathlib.Path, content_type: str, support_range: bool = False) -> None:
            if not path.exists() or not path.is_file():
                self._send_json(404, {"error": "Artifact not found."})
                return
            size = path.stat().st_size
            range_hdr = self.headers.get("Range") if support_range else None
            if range_hdr and range_hdr.startswith("bytes="):
                spec = range_hdr[6:].split(",")[0].strip()
                parts = spec.split("-", 1)
                start = int(parts[0]) if parts[0] else 0
                end = int(parts[1]) if len(parts) > 1 and parts[1] else size - 1
                start = max(0, min(start, size - 1))
                end = max(start, min(end, size - 1))
                length = end - start + 1
                self.send_response(206)
                self.send_header("Content-Type", content_type)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.send_header("Content-Length", str(length))
                self.end_headers()
                with path.open("rb") as f:
                    f.seek(start)
                    remaining = length
                    while remaining > 0:
                        chunk = f.read(min(65536, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
                return

            self.send_response(200)
            self.send_header("Content-Type", content_type)
            if support_range:
                self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(size))
            self.end_headers()
            with path.open("rb") as f:
                while True:
                    chunk = f.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path.rstrip("/") or "/"

            if path == "/health":
                catalog = load_style_catalog()
                self._send_json(
                    200,
                    {
                        "ready": True,
                        "version": 2,
                        "service": "cwrite-theater-worker",
                        "styles": len(catalog["styles"]),
                        "shotTypes": len(ALLOWLIST_SHOT_TYPES),
                        "proceduralScenes": len(PROCEDURAL_SCENES),
                        "ttsProvider": app.tts_provider,
                        "maxConcurrentRenders": app.max_workers,
                    },
                )
                return

            if path == "/styles":
                cat = dict(load_style_catalog())
                cat["capabilities"] = get_capabilities_manifest()["axes"]
                self._send_json(200, cat)
                return

            if path == "/capabilities":
                self._send_json(200, get_capabilities_manifest())
                return

            m_job = re.match(r"^/jobs/([^/]+)(?:/(video\.mp4|preview\.png))?$", path)
            if m_job:
                if not self._require_auth():
                    return
                job_id, sub = m_job.group(1), m_job.group(2)
                if not _JOB_ID_RE.match(job_id):
                    self._send_json(400, {"error": "Invalid jobId."})
                    return
                rec = app.store.get_job(job_id)
                if not rec:
                    self._send_json(404, {"error": f"Job '{job_id}' not found."})
                    return
                if sub == "video.mp4":
                    if rec["status"] != "succeeded" or not rec["video_path"]:
                        self._send_json(409, {"error": f"Job '{job_id}' video not ready (status={rec['status']})."})
                        return
                    self._serve_file(pathlib.Path(rec["video_path"]), "video/mp4", support_range=True)
                    return
                if sub == "preview.png":
                    if rec["status"] != "succeeded" or not rec["preview_path"]:
                        self._send_json(409, {"error": f"Job '{job_id}' preview not ready (status={rec['status']})."})
                        return
                    self._serve_file(pathlib.Path(rec["preview_path"]), "image/png", support_range=False)
                    return
                self._send_json(200, format_job_response(rec))
                return

            self._send_json(404, {"error": "Not found."})

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path.rstrip("/")
            if path != "/jobs":
                self._send_json(404, {"error": "Not found."})
                return
            if not self._require_auth():
                return

            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > 10 * 1024 * 1024:
                    raise ValueError("Invalid or oversized request body.")
                raw = self.rfile.read(length)
                req = JobSubmitRequest.model_validate_json(raw)
            except Exception as exc:
                self._send_json(400, {"error": f"Invalid job payload: {exc}"})
                return

            cached = app.store.find_cached(req.revisionHash, req.quality, req.styleOverride)
            if cached:
                self._send_json(200, format_job_response(cached, cached=True))
                return

            rec = app.store.create_job(req)
            app.enqueue(rec["job_id"])
            self._send_json(202, format_job_response(rec, cached=False))

    return Handler


def create_worker_server(
    host: str = "0.0.0.0",
    port: int = 8787,
    app: TheaterWorkerApp | None = None,
) -> tuple[_ThreadedWorkerHTTPServer, TheaterWorkerApp]:
    worker_app = app or TheaterWorkerApp()
    worker_app.start_workers()
    srv = _ThreadedWorkerHTTPServer((host, port), _make_handler(worker_app))
    return srv, worker_app


def run_server(host: str | None = None, port: int | None = None) -> None:
    h = host or os.environ.get("THEATER_HOST", "0.0.0.0")
    p = int(port or os.environ.get("THEATER_PORT", "8787"))
    srv, app = create_worker_server(h, p)
    print(f"[cwrite-theater-worker] listening on http://{h}:{p} (tts={app.tts_provider}, workers={app.max_workers})", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.shutdown()
        app.stop_workers()


if __name__ == "__main__":
    run_server()
