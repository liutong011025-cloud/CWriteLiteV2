"""Production Cloud TTS Adapter (Xiaomi MiMo TTS API) + Offline Local Qwen3-TTS fallback."""
from __future__ import annotations

import base64
import concurrent.futures
import io
import json
import math
import os
import pathlib
import random
import re
import subprocess
import tempfile
import time
import wave
from dataclasses import dataclass
from typing import Any

import httpx
import numpy as np
from scipy.signal import resample_poly

from .config import FFMPEG_BIN, LOCAL_QWEN_PYTHON

TARGET_SR = 48000
_MIMO_TAG_RE = re.compile(r"\[(?:pause|sigh|laughing|whisper|excited|gasp|chuckle)\]", re.IGNORECASE)

# Map MiMo preset voices to Qwen3-TTS CustomVoice speakers for offline dev fallback
_MIMO_TO_QWEN_SPEAKER = {
    "Chloe": "Serena",
    "Mia": "Serena",
    "Serena": "Serena",
    "Milo": "Aiden",
    "Aiden": "Aiden",
    "Dean": "Ryan",
    "Ryan": "Ryan",
    "mimo_default": "Serena",
}


@dataclass
class TTSClipRequest:
    cue_id: str
    text: str
    voice_preset: str
    instruct: str


@dataclass
class TTSClipResult:
    cue_id: str
    wav_path: pathlib.Path
    duration: float
    sample_rate: int
    rms: float
    peak: float


def strip_mimo_tags(text: str) -> str:
    """Strip MiMo bracketed expressive cues like [pause], [sigh], [laughing] for Qwen3-TTS."""
    cleaned = _MIMO_TAG_RE.sub(" ", text or "")
    return re.sub(r"\s{2,}", " ", cleaned).strip()


def write_wav_mono_float32(path: pathlib.Path, audio: np.ndarray, sr: int = TARGET_SR) -> None:
    """Write mono float32 [-1, 1] array to 16-bit PCM WAV using stdlib wave."""
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(audio.astype(np.float32), -1.0, 1.0)
    pcm = (clipped * 32767.0).astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def read_wav_mono_float32(path: pathlib.Path) -> tuple[np.ndarray, int]:
    """Read PCM WAV file into mono float32 [-1, 1] array (with ffmpeg fallback for IEEE float WAV)."""
    try:
        with wave.open(str(path), "rb") as wf:
            nch = wf.getnchannels()
            sw = wf.getsampwidth()
            sr = wf.getframerate()
            frames = wf.readframes(wf.getnframes())
        if sw == 2:
            arr = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
        elif sw == 4:
            arr = np.frombuffer(frames, dtype="<i4").astype(np.float32) / 2147483648.0
        elif sw == 1:
            arr = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
        else:
            raise wave.Error("Unsupported sample width")
        if nch > 1:
            arr = arr.reshape(-1, nch).mean(axis=1)
        return arr, sr
    except wave.Error:
        return decode_bytes_to_mono_48k(path.read_bytes(), fmt="wav")


def decode_bytes_to_mono_48k(raw_bytes: bytes, fmt: str = "wav") -> tuple[np.ndarray, int]:
    """Decode WAV or MP3 audio bytes to 48kHz mono float32 numpy array."""
    if not raw_bytes:
        raise ValueError("Empty audio bytes from TTS provider.")

    # Fast pure-Python path for standard RIFF PCM WAV
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE":
        try:
            with wave.open(io.BytesIO(raw_bytes), "rb") as wf:
                nch = wf.getnchannels()
                sw = wf.getsampwidth()
                sr = wf.getframerate()
                frames = wf.readframes(wf.getnframes())
            if sw == 2:
                arr = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
                if nch > 1:
                    arr = arr.reshape(-1, nch).mean(axis=1)
                if sr != TARGET_SR:
                    g = math.gcd(TARGET_SR, sr)
                    arr = resample_poly(arr, TARGET_SR // g, sr // g).astype(np.float32)
                return arr, TARGET_SR
        except wave.Error:
            pass

    # General fallback via ffmpeg (handles MP3, IEEE float WAV, etc.)
    suffix = ".mp3" if fmt.lower() == "mp3" else ".wav"
    with tempfile.NamedTemporaryFile(suffix=suffix) as src_f, tempfile.NamedTemporaryFile(suffix=".wav") as dst_f:
        src_f.write(raw_bytes)
        src_f.flush()
        subprocess.run(
            [
                FFMPEG_BIN,
                "-y",
                "-loglevel",
                "error",
                "-i",
                src_f.name,
                "-ar",
                str(TARGET_SR),
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                dst_f.name,
            ],
            check=True,
        )
        return read_wav_mono_float32(pathlib.Path(dst_f.name))


def trim_silence(
    audio: np.ndarray,
    sr: int = TARGET_SR,
    thresh: float = 0.011,
    pad_in: float = 0.05,
    pad_out: float = 0.08,
) -> np.ndarray:
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    audio = audio.astype(np.float32)
    active = np.flatnonzero(np.abs(audio) > thresh)
    if len(active) == 0:
        return audio
    i0 = max(0, int(active[0] - pad_in * sr))
    i1 = min(len(audio), int(active[-1] + pad_out * sr))
    seg = audio[i0:i1].copy()
    fade = min(int(0.008 * sr), len(seg) // 4)
    if fade > 0:
        seg[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
        seg[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    return seg


class TTSProvider:
    name: str = "base"

    def synthesize_batch(self, clips: list[TTSClipRequest], out_dir: pathlib.Path) -> dict[str, TTSClipResult]:
        raise NotImplementedError


class MiMoTTSProvider(TTSProvider):
    """Production cloud TTS provider using Xiaomi MiMo TTS Chat Completions API (zero GPU)."""

    name = "mimo"

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
        model: str | None = None,
        mode: str | None = None,
        audio_format: str = "wav",
        concurrency: int | None = None,
        max_retries: int = 4,
        base_backoff: float = 0.6,
    ) -> None:
        self.api_key = (api_key if api_key is not None else os.environ.get("MIMO_API_KEY", "")).strip()
        if not self.api_key:
            raise RuntimeError(
                "TTS_PROVIDER=mimo requires MIMO_API_KEY to be set in the environment. "
                "Export MIMO_API_KEY=<your-xiaomi-mimo-key> for production cloud TTS, "
                "or pass --tts-provider local_qwen for offline Mac development."
            )
        self.base_url = (base_url or os.environ.get("MIMO_BASE_URL") or "https://api.xiaomimimo.com/v1").rstrip("/")
        self.mode = (mode or os.environ.get("MIMO_TTS_MODE") or "preset").strip().lower()
        default_model = "mimo-v2.5-tts-voicedesign" if self.mode == "voicedesign" else "mimo-v2.5-tts"
        self.model = (model or os.environ.get("MIMO_TTS_MODEL") or default_model).strip()
        self.audio_format = audio_format
        self.concurrency = max(1, int(concurrency or os.environ.get("MIMO_TTS_CONCURRENCY", "4")))
        self.max_retries = max_retries
        self.base_backoff = base_backoff

    def build_request_payload(self, req: TTSClipRequest) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": [
                {"role": "user", "content": req.instruct or "Warm, clear storytelling voice."},
                {"role": "assistant", "content": req.text},
            ],
            "audio": {
                "format": self.audio_format,
                "voice": req.voice_preset or "mimo_default",
            },
        }
        return payload

    def synthesize_one(self, req: TTSClipRequest, out_dir: pathlib.Path) -> TTSClipResult:
        url = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = self.build_request_payload(req)

        last_err: Exception | None = None
        for attempt in range(self.max_retries):
            try:
                with httpx.Client(timeout=60.0) as client:
                    resp = client.post(url, headers=headers, json=payload)
                if resp.status_code == 429 or resp.status_code >= 500:
                    raise httpx.HTTPStatusError(
                        f"Transient MiMo TTS HTTP {resp.status_code}",
                        request=resp.request,
                        response=resp,
                    )
                resp.raise_for_status()
                body = resp.json()
                audio_obj = body["choices"][0]["message"]["audio"]
                b64_data = audio_obj["data"]
                resp_fmt = audio_obj.get("format", self.audio_format)
                raw_bytes = base64.b64decode(b64_data)
                audio, sr = decode_bytes_to_mono_48k(raw_bytes, fmt=resp_fmt)
                audio = trim_silence(audio, sr=sr)
                dur = len(audio) / float(sr)
                rms = float(np.sqrt(np.mean(audio ** 2))) if len(audio) else 0.0
                peak = float(np.abs(audio).max()) if len(audio) else 0.0
                if dur < 0.08 or rms < 1e-4:
                    raise ValueError(f"MiMo TTS returned near-silent audio for cue '{req.cue_id}' (dur={dur:.3f}s, rms={rms:.5f})")
                out_wav = out_dir / f"{req.cue_id}.wav"
                write_wav_mono_float32(out_wav, audio, sr=sr)
                return TTSClipResult(
                    cue_id=req.cue_id,
                    wav_path=out_wav,
                    duration=dur,
                    sample_rate=sr,
                    rms=rms,
                    peak=peak,
                )
            except (httpx.HTTPStatusError, httpx.TransportError, ValueError, KeyError) as exc:
                last_err = exc
                is_retryable = isinstance(exc, httpx.TransportError) or (
                    isinstance(exc, httpx.HTTPStatusError)
                    and exc.response is not None
                    and (exc.response.status_code == 429 or exc.response.status_code >= 500)
                )
                if not is_retryable or attempt >= self.max_retries - 1:
                    raise
                delay = self.base_backoff * (2 ** attempt) + random.uniform(0.0, 0.25)
                time.sleep(delay)

        raise RuntimeError(f"MiMo TTS failed for cue '{req.cue_id}': {last_err}")

    def synthesize_batch(self, clips: list[TTSClipRequest], out_dir: pathlib.Path) -> dict[str, TTSClipResult]:
        out_dir.mkdir(parents=True, exist_ok=True)
        results: dict[str, TTSClipResult] = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(self.concurrency, max(1, len(clips)))) as pool:
            futs = {pool.submit(self.synthesize_one, clip, out_dir): clip.cue_id for clip in clips}
            for fut in concurrent.futures.as_completed(futs):
                res = fut.result()
                results[res.cue_id] = res
        return results


_QWEN_BATCH_SCRIPT = r"""
import json, math, pathlib, sys
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from mlx_audio.tts.utils import load_model as load_tts

manifest_path = pathlib.Path(sys.argv[1])
out_dir = pathlib.Path(sys.argv[2])
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

TTS_MODEL_ID = "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-bf16"
tts = load_tts(TTS_MODEL_ID)
SR_TARGET = 48000

def trim_silence(audio, sr, thresh=0.011, pad_in=0.05, pad_out=0.08):
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    audio = audio.astype(np.float32)
    active = np.flatnonzero(np.abs(audio) > thresh)
    if len(active) == 0:
        return audio
    i0 = max(0, int(active[0] - pad_in * sr))
    i1 = min(len(audio), int(active[-1] + pad_out * sr))
    seg = audio[i0:i1].copy()
    fade = min(int(0.008 * sr), len(seg) // 4)
    if fade > 0:
        seg[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
        seg[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    return seg

meta = {}
for item in manifest:
    cid = item["cue_id"]
    text = item["text"]
    speaker = item["speaker"]
    instruct = item["instruct"]
    lang = "Chinese" if any('\u4e00' <= ch <= '\u9fff' for ch in text) else "English"
    res = list(
        tts.generate_custom_voice(
            text=text,
            speaker=speaker,
            language=lang,
            instruct=instruct,
            temperature=0.65,
            repetition_penalty=1.08,
            max_tokens=4096,
        )
    )
    sr = res[0].sample_rate
    audio = np.concatenate([np.array(r.audio, dtype=np.float32) for r in res])
    audio = trim_silence(audio, sr)
    if sr != SR_TARGET:
        g = math.gcd(SR_TARGET, sr)
        audio = resample_poly(audio, SR_TARGET // g, sr // g).astype(np.float32)
    out_wav = out_dir / f"{cid}.wav"
    sf.write(str(out_wav), np.clip(audio, -1.0, 1.0), SR_TARGET, subtype="PCM_16")
    dur = len(audio) / float(SR_TARGET)
    rms = float(np.sqrt(np.mean(audio ** 2))) if len(audio) else 0.0
    peak = float(np.abs(audio).max()) if len(audio) else 0.0
    meta[cid] = {"wav_path": str(out_wav), "duration": dur, "sample_rate": SR_TARGET, "rms": rms, "peak": peak}
    print(f"[local_qwen] {cid}: {dur:.2f}s (speaker={speaker}, rms={rms:.4f})", flush=True)

(out_dir / "_qwen_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
"""


class LocalQwenTTSProvider(TTSProvider):
    """Offline dev/test TTS fallback running locally cached Qwen3-TTS sequentially via LOCAL_QWEN_PYTHON."""

    name = "local_qwen"

    def __init__(self, python_bin: pathlib.Path | None = None) -> None:
        self.python_bin = pathlib.Path(python_bin or LOCAL_QWEN_PYTHON)
        if not self.python_bin.exists():
            raise RuntimeError(f"Local Qwen3-TTS python not found at {self.python_bin}")

    def synthesize_batch(self, clips: list[TTSClipRequest], out_dir: pathlib.Path) -> dict[str, TTSClipResult]:
        out_dir.mkdir(parents=True, exist_ok=True)
        manifest = [
            {
                "cue_id": c.cue_id,
                "text": strip_mimo_tags(c.text),
                "speaker": _MIMO_TO_QWEN_SPEAKER.get(c.voice_preset, "Serena"),
                "instruct": c.instruct,
            }
            for c in clips
        ]
        manifest_path = out_dir / "_qwen_manifest.json"
        script_path = out_dir / "_qwen_runner.py"
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        script_path.write_text(_QWEN_BATCH_SCRIPT, encoding="utf-8")

        subprocess.run(
            [str(self.python_bin), str(script_path), str(manifest_path), str(out_dir)],
            check=True,
        )
        meta = json.loads((out_dir / "_qwen_meta.json").read_text(encoding="utf-8"))
        results: dict[str, TTSClipResult] = {}
        for cid, m in meta.items():
            results[cid] = TTSClipResult(
                cue_id=cid,
                wav_path=pathlib.Path(m["wav_path"]),
                duration=float(m["duration"]),
                sample_rate=int(m["sample_rate"]),
                rms=float(m["rms"]),
                peak=float(m["peak"]),
            )
        return results


def get_tts_provider(provider_name: str | None = None) -> TTSProvider:
    name = (provider_name or os.environ.get("TTS_PROVIDER") or "mimo").strip().lower()
    if name == "mimo":
        return MiMoTTSProvider()
    if name == "local_qwen":
        return LocalQwenTTSProvider()
    raise ValueError(f"Unknown TTS_PROVIDER '{name}'. Supported: 'mimo', 'local_qwen'.")
