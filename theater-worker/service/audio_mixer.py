"""Pure-CPU Audio Mixer & Time-Locked timeline.json Builder (v2 Multi-Act Score + Credits Dedup).

Synthesizes/layers 10 style-matched BGM beds with scene-level bgm_arc emotional evolution
+ 11 SFX with smooth narration ducking and a -1.2 dB true-peak limiter -> 48kHz 16-bit stereo mix.wav.
"""
from __future__ import annotations

import json
import math
import pathlib
import subprocess
import tempfile
import wave
from typing import Any

import numpy as np
from scipy.ndimage import minimum_filter1d, uniform_filter1d
from scipy.signal import butter, resample_poly, sosfiltfilt

from .config import ASSETS_DIR, FFMPEG_BIN, get_style_map
from .schemas import StoryboardPlan
from .tts_providers import TTSClipResult, read_wav_mono_float32

SR = 48000
BGM_PIXEL_HEARTS = ASSETS_DIR / "yoshiyuki_tatsuya-pixel-hearts-foreverwav-427383.mp3"
BUNDLED_SFX = {
    "bubble-pop": ASSETS_DIR / "idea-playground" / "sounds" / "bubble-pop.mp3",
    "star-rescue": ASSETS_DIR / "idea-playground" / "sounds" / "star-rescue.mp3",
}

# Axis 6C: Multi-Act BGM Arc gain (dB) and brightness mix (0=dark mellow, 1=bright bloom)
BGM_ARC_PARAMS: dict[str, tuple[float, float]] = {
    "calm_intro": (-2.4, 0.25),
    "curious_build": (0.0, 0.55),
    "tension_drop": (-1.2, 0.15),
    "warm_bloom": (2.2, 0.85),
    "celebration": (3.0, 1.00),
    "silence_beat": (-14.0, 0.10),
}


def _db(x: float) -> float:
    return 10.0 ** (x / 20.0)


def _hp(x: np.ndarray, freq: float = 75.0) -> np.ndarray:
    sos = butter(2, freq, "high", fs=SR, output="sos")
    return sosfiltfilt(sos, x, axis=0)


def _lp(x: np.ndarray, freq: float = 4000.0) -> np.ndarray:
    sos = butter(2, freq, "low", fs=SR, output="sos")
    return sosfiltfilt(sos, x, axis=0)


def _voice_fx(x: np.ndarray, kind: str, role: str) -> np.ndarray:
    if "ai" in role.lower() or "robot" in role.lower():
        sos = butter(2, [340.0, 4400.0], "bandpass", fs=SR, output="sos")
        y = sosfiltfilt(sos, x)
        return (0.58 * y + 0.42 * x).astype(np.float32)
    if kind == "thought":
        d = int(0.036 * SR)
        out = x.copy()
        if len(x) > d:
            out[d:] += 0.14 * _lp(x[:-d], 2700.0)
        return out.astype(np.float32)
    return x


def _decode_mp3_48k_stereo(path: pathlib.Path) -> np.ndarray:
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        subprocess.run(
            [
                FFMPEG_BIN,
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(path),
                "-ar",
                str(SR),
                "-ac",
                "2",
                "-c:a",
                "pcm_s16le",
                tmp.name,
            ],
            check=True,
        )
        with wave.open(tmp.name, "rb") as wf:
            frames = wf.readframes(wf.getnframes())
            arr = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
            return arr.reshape(-1, 2)


def write_wav_stereo_16bit(path: pathlib.Path, audio: np.ndarray, sr: int = SR) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(audio.astype(np.float32), -1.0, 1.0)
    pcm = (clipped * 32767.0).astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def _add_stereo(buf: np.ndarray, sig: np.ndarray, t0: float, gain: float = 1.0) -> None:
    i0 = int(round(t0 * SR))
    if sig.ndim == 1:
        sig = np.stack([sig, sig], axis=1)
    if i0 < 0:
        sig = sig[-i0:]
        i0 = 0
    n = min(len(sig), len(buf) - i0)
    if n > 0:
        buf[i0 : i0 + n] += sig[:n] * gain


def _loop_bgm(bgm: np.ndarray, n_samples: int) -> np.ndarray:
    if len(bgm) >= n_samples:
        return bgm[:n_samples].copy()
    out = np.zeros((n_samples, 2), dtype=np.float32)
    xf = min(int(1.5 * SR), len(bgm) // 4)
    pos = 0
    first = True
    while pos < n_samples:
        chunk = bgm.copy()
        if not first and xf > 0:
            fi = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
            fo = np.linspace(1.0, 0.0, xf, dtype=np.float32)[:, None]
            out[pos - xf : pos] = out[pos - xf : pos] * fo + chunk[:xf] * fi
            rem = min(len(chunk) - xf, n_samples - pos)
            if rem > 0:
                out[pos : pos + rem] = chunk[xf : xf + rem]
            pos += len(chunk) - xf
        else:
            rem = min(len(chunk), n_samples - pos)
            out[pos : pos + rem] = chunk[:rem]
            pos += rem
            first = False
    return out


def _synth_pad(
    n_samples: int,
    chords: list[list[float]],
    chord_dur: float = 5.0,
    bright: float = 0.25,
    pulse_hz: float = 0.0,
    pentatonic_bell: bool = False,
) -> np.ndarray:
    t = np.arange(n_samples, dtype=np.float64) / SR
    out_l = np.zeros(n_samples, dtype=np.float64)
    out_r = np.zeros(n_samples, dtype=np.float64)
    chord_len = int(chord_dur * SR)
    n_chords = (n_samples + chord_len - 1) // chord_len
    xf = min(int(1.1 * SR), chord_len // 3)

    for c_i in range(n_chords):
        i0 = c_i * chord_len
        i1 = min(n_samples, (c_i + 1) * chord_len)
        seg_len = i1 - i0
        if seg_len <= 0:
            break
        freqs = chords[c_i % len(chords)]
        tt = t[i0:i1]
        env = np.ones(seg_len, dtype=np.float64)
        fi = min(xf, seg_len // 3)
        if fi > 0:
            env[:fi] *= np.sin(np.linspace(0, math.pi / 2, fi)) ** 2
            env[-fi:] *= np.sin(np.linspace(math.pi / 2, 0, fi)) ** 2
        if pulse_hz > 0:
            env *= 0.72 + 0.28 * np.sin(2 * math.pi * pulse_hz * tt)

        pl = np.zeros(seg_len, dtype=np.float64)
        pr = np.zeros(seg_len, dtype=np.float64)
        for k, f in enumerate(freqs):
            det = 1.0 + (k - 1.5) * 0.0017
            s1 = np.sin(2 * math.pi * f * det * tt)
            s2 = 0.32 * np.sin(2 * math.pi * (f * 2.0) * tt) * (0.25 + 0.75 * bright)
            pan = 0.32 + 0.36 * (k / max(len(freqs) - 1, 1))
            pl += (1.0 - pan) * (s1 + s2)
            pr += pan * (s1 + s2)
        out_l[i0:i1] += pl * env * 0.17
        out_r[i0:i1] += pr * env * 0.17

        if seg_len > int(0.5 * SR):
            bell_f = freqs[-1] * (2.0 if not pentatonic_bell else 3.0)
            bt = np.arange(min(seg_len, int(2.6 * SR)), dtype=np.float64) / SR
            b_env = np.exp(-bt * (2.4 if pentatonic_bell else 1.9)) * (1.0 - np.exp(-bt * 90.0))
            bell = np.sin(2 * math.pi * bell_f * bt) * b_env * (0.045 + 0.03 * bright)
            out_l[i0 : i0 + len(bt)] += bell * (0.62 if c_i % 2 == 0 else 0.38)
            out_r[i0 : i0 + len(bt)] += bell * (0.38 if c_i % 2 == 0 else 0.62)

    sig = np.stack([out_l, out_r], axis=1).astype(np.float32)
    return _lp(sig, 2400.0 + 2200.0 * bright).astype(np.float32)


def synth_sfx(kind: str) -> np.ndarray:
    if kind in BUNDLED_SFX and BUNDLED_SFX[kind].exists():
        return _decode_mp3_48k_stereo(BUNDLED_SFX[kind])
    if kind == "heartbeat":
        t = np.arange(int(0.75 * SR), dtype=np.float64) / SR
        lub = np.sin(2 * math.pi * 54.0 * t) * np.exp(-t * 16.0) * (1.0 - np.exp(-t * 140.0))
        t2 = np.maximum(0.0, t - 0.22)
        dub = np.where(t >= 0.22, np.sin(2 * math.pi * 46.0 * t2) * np.exp(-t2 * 19.0) * (1.0 - np.exp(-t2 * 140.0)), 0.0)
        sig = (lub * 0.9 + dub * 0.65).astype(np.float32)
        return np.stack([sig, sig], axis=1)
    if kind == "ai-ping":
        t = np.arange(int(0.36 * SR), dtype=np.float64) / SR
        env = np.exp(-t * 11.5) * (1.0 - np.exp(-t * 180.0))
        sig = ((np.sin(2 * math.pi * 880.0 * t) * 0.5 + np.sin(2 * math.pi * 1320.0 * t) * 0.35) * env).astype(np.float32)
        return np.stack([sig, sig], axis=1)
    if kind == "ai-alert":
        t = np.arange(int(0.55 * SR), dtype=np.float64) / SR
        p1 = np.where(t < 0.20, np.sin(2 * math.pi * 660.0 * t) * np.exp(-t * 10.0), 0.0)
        t2 = np.maximum(0.0, t - 0.22)
        p2 = np.where(t >= 0.22, np.sin(2 * math.pi * 520.0 * t2) * np.exp(-t2 * 9.0), 0.0)
        sig = ((p1 + p2) * 0.45).astype(np.float32)
        return np.stack([sig, sig], axis=1)
    if kind == "magic-chime":
        t = np.arange(int(1.0 * SR), dtype=np.float64) / SR
        sig = np.zeros_like(t)
        for idx, freq in enumerate([783.99, 987.77, 1174.66, 1567.98]):
            t_off = np.maximum(0.0, t - idx * 0.08)
            env = np.where(t >= idx * 0.08, np.exp(-t_off * 5.2) * (1.0 - np.exp(-t_off * 140.0)), 0.0)
            sig += np.sin(2 * math.pi * freq * t_off) * env * 0.28
        return np.stack([sig * 0.85, sig * 0.95], axis=1).astype(np.float32)
    if kind == "comic-pop":
        t = np.arange(int(0.24 * SR), dtype=np.float64) / SR
        freq = 280.0 + 780.0 * np.exp(-t * 18.0)
        phase = 2 * math.pi * np.cumsum(freq) / SR
        env = np.exp(-t * 18.0) * (1.0 - np.exp(-t * 240.0))
        sig = (np.sin(phase) * env * 0.72).astype(np.float32)
        return np.stack([sig, sig], axis=1)
    if kind == "clock-tick":
        t = np.arange(int(0.45 * SR), dtype=np.float64) / SR
        tick1 = np.sin(2 * math.pi * 1850.0 * t) * np.exp(-t * 65.0)
        t2 = np.maximum(0.0, t - 0.24)
        tick2 = np.where(t >= 0.24, np.sin(2 * math.pi * 1420.0 * t2) * np.exp(-t2 * 65.0), 0.0)
        sig = ((tick1 + tick2) * 0.52).astype(np.float32)
        return np.stack([sig, sig], axis=1)
    if kind == "pixel-coin":
        t = np.arange(int(0.38 * SR), dtype=np.float64) / SR
        s1 = np.where(t < 0.09, np.sign(np.sin(2 * math.pi * 987.77 * t)), 0.0)
        s2 = np.where(t >= 0.09, np.sign(np.sin(2 * math.pi * 1318.51 * t)) * np.exp(-(t - 0.09) * 9.0), 0.0)
        sig = _lp(((s1 + s2) * 0.25).astype(np.float32), 4500.0)
        return np.stack([sig, sig], axis=1)
    if kind == "stage-bell":
        t = np.arange(int(1.2 * SR), dtype=np.float64) / SR
        env = np.exp(-t * 3.2) * (1.0 - np.exp(-t * 180.0))
        sig = ((np.sin(2 * math.pi * 523.25 * t) * 0.45 + np.sin(2 * math.pi * 1046.5 * t) * 0.25) * env).astype(np.float32)
        return np.stack([sig * 0.85, sig * 0.90], axis=1)
    t = np.arange(int(0.9 * SR), dtype=np.float64) / SR
    env = np.exp(-t * 4.8) * (1.0 - np.exp(-t * 120.0))
    sig = ((np.sin(2 * math.pi * 659.25 * t) * 0.4 + np.sin(2 * math.pi * 987.77 * t) * 0.25) * env).astype(np.float32)
    return np.stack([sig * 0.78, sig * 0.90], axis=1)


def generate_bgm_bed(bgm_style: str, n_samples: int) -> np.ndarray:
    if bgm_style in ("storybook_cheerful", "retro_chiptune", "comic_upbeat") and BGM_PIXEL_HEARTS.exists():
        raw = _decode_mp3_48k_stereo(BGM_PIXEL_HEARTS)
        bed = _loop_bgm(raw, n_samples)
        target_db = -35.5 if bgm_style == "retro_chiptune" else -37.0
        bed *= _db(target_db) / float(np.sqrt(np.mean(bed ** 2)) + 1e-9)
        return bed

    presets = {
        "nostalgic_piano": (
            [[174.61, 220.0, 261.63, 329.63], [146.83, 220.0, 261.63, 349.23], [116.54, 174.61, 220.0, 293.66], [130.81, 196.0, 220.0, 261.63]],
            6.0, 0.12, 0.0, False, -32.5,
        ),
        "scifi_synth": (
            [[130.81, 196.0, 246.94, 329.63], [110.0, 164.81, 246.94, 293.66], [146.83, 220.0, 293.66, 392.0], [123.47, 185.0, 246.94, 369.99]],
            5.2, 0.48, 0.75, False, -32.0,
        ),
        "ink_pentatonic": (
            [[146.83, 220.0, 293.66, 329.63], [164.81, 220.0, 293.66, 440.0], [130.81, 196.0, 261.63, 329.63], [146.83, 220.0, 293.66, 392.0]],
            6.4, 0.20, 0.0, True, -32.5,
        ),
        "campus_acoustic": (
            [[196.0, 246.94, 293.66, 392.0], [164.81, 246.94, 293.66, 369.99], [130.81, 196.0, 246.94, 329.63], [146.83, 220.0, 293.66, 369.99]],
            4.5, 0.50, 0.0, False, -32.0,
        ),
        "mystery_pulse": (
            [[110.0, 130.81, 164.81, 207.65], [98.0, 130.81, 155.56, 196.0], [103.83, 130.81, 164.81, 196.0], [110.0, 130.81, 164.81, 246.94]],
            5.6, 0.14, 1.15, False, -32.5,
        ),
        "magic_adventure": (
            [[146.83, 220.0, 277.18, 329.63], [164.81, 246.94, 329.63, 415.30], [196.0, 246.94, 293.66, 392.0], [146.83, 220.0, 293.66, 440.0]],
            4.8, 0.58, 0.0, True, -32.0,
        ),
        "theater_acoustic": (
            [[174.61, 220.0, 261.63, 349.23], [196.0, 246.94, 293.66, 392.0], [164.81, 196.0, 246.94, 329.63], [146.83, 220.0, 261.63, 349.23]],
            5.0, 0.36, 0.0, False, -32.0,
        ),
    }
    chords, dur, bright, pulse, penta, target_db = presets.get(bgm_style, presets["campus_acoustic"])
    bed = _synth_pad(n_samples, chords, chord_dur=dur, bright=bright, pulse_hz=pulse, pentatonic_bell=penta)
    bed *= _db(target_db) / float(np.sqrt(np.mean(bed ** 2)) + 1e-9)
    return bed


def _apply_multi_act_bgm_arc(bgm: np.ndarray, scenes_tl: list[dict[str, Any]]) -> np.ndarray:
    """Axis 6C: Smoothly evolve BGM dynamics & harmonic brightness per scene bgm_arc."""
    n = len(bgm)
    if n < 256 or not scenes_tl:
        return bgm
    mellow = _lp(bgm, 1100.0).astype(np.float32)
    gain_curve = np.ones(n, dtype=np.float32)
    bright_curve = np.full(n, 0.55, dtype=np.float32)

    for sc in scenes_tl:
        arc = sc.get("bgmArc", "curious_build")
        db_off, bright = BGM_ARC_PARAMS.get(arc, (0.0, 0.55))
        i0 = max(0, min(n, int(round(float(sc["start"]) * SR))))
        i1 = max(i0, min(n, int(round(float(sc["end"]) * SR))))
        gain_curve[i0:i1] = _db(db_off)
        bright_curve[i0:i1] = bright

    win = max(3, int(1.1 * SR) | 1)
    gain_smooth = uniform_filter1d(gain_curve, min(win, n))
    bright_smooth = uniform_filter1d(bright_curve, min(win, n))
    shaped = (mellow * (1.0 - bright_smooth[:, None]) + bgm * bright_smooth[:, None]) * gain_smooth[:, None]
    return shaped.astype(np.float32)


def deduplicate_credits_cast(
    plan: StoryboardPlan,
    resolved_actors: dict[str, dict[str, str]],
) -> list[dict[str, str]]:
    """Axis 6D: Deduplicate credits sprites by case-insensitive character name, preferring primary scene cast."""
    cast: list[dict[str, str]] = []
    seen_names: set[str] = set()

    def _add(aid: str) -> None:
        info = resolved_actors.get(aid)
        if not info or not info.get("cutout"):
            return
        nk = (info.get("name") or aid).strip().lower()
        if nk in seen_names:
            return
        seen_names.add(nk)
        cast.append({"name": info["name"], "cutout": info["cutout"]})

    # 1. Prioritize actors actually cast in storyboard scenes (keeps primary/Drama cutout!)
    for sc in plan.scenes:
        for a in sc.actors:
            _add(a.actorId)
    # 2. Add any remaining uniquely-named resolved actors not yet represented
    for aid in resolved_actors:
        _add(aid)
    return cast[:5]


def _serialize_prop(p: Any, resolved_prop_images: dict[str, str]) -> dict[str, Any] | None:
    if p is None:
        return None
    if p.kind == "svg" and p.svg:
        return {
            "kind": "svg",
            "svg": p.svg,
            "x": p.x,
            "y": p.y,
            "size": p.size,
            "glow": p.glow,
            "bob": p.bob,
            "caption": p.caption,
        }
    if p.kind == "image" and p.image in resolved_prop_images:
        return {
            "kind": "image",
            "image": resolved_prop_images[p.image],
            "x": p.x,
            "y": p.y,
            "size": p.size,
            "glow": p.glow,
            "bob": p.bob,
            "caption": p.caption,
        }
    return None


def limit_audio(x: np.ndarray, ceil_db: float = -1.2, win: float = 0.025) -> np.ndarray:
    thr = _db(ceil_db)
    up = np.abs(resample_poly(x, 4, 1, axis=0)).max(axis=1)
    tp = up[: len(x) * 4].reshape(-1, 4).max(axis=1)
    need = np.minimum(1.0, thr / np.maximum(np.maximum(tp, np.abs(x).max(axis=1)), 1e-9))
    L = int(win * SR) | 1
    g = minimum_filter1d(need, L)
    g = uniform_filter1d(g, (L // 2) | 1)
    return np.clip(x * g[:, None], -thr, thr).astype(np.float32)


def build_timeline_and_mix(
    plan: StoryboardPlan,
    clip_results: dict[str, TTSClipResult],
    resolved_bgs: dict[str, str],
    resolved_actors: dict[str, dict[str, str]],
    resolved_prop_images: dict[str, str],
    job_dir: pathlib.Path,
) -> tuple[dict[str, Any], pathlib.Path]:
    """Assemble exact time-locked v2 timeline.json and render 48kHz stereo mix.wav."""
    style = get_style_map()[plan.style_id]
    t = 0.0
    title_start = 0.0
    title_end = round(plan.title_dur, 3)
    t = title_end

    scenes_tl: list[dict[str, Any]] = []
    cues_tl: list[dict[str, Any]] = []
    sfx_cues: list[dict[str, Any]] = []

    for s_idx, sc in enumerate(plan.scenes):
        sc_start = round(t, 3)
        if s_idx > 0:
            sfx_cues.append({"t": sc_start, "sound": style["transition_sfx"], "gain": 0.24})

        t += 0.65 if s_idx == 0 else 0.80
        for c_idx, c in enumerate(sc.cues):
            if c.sfx:
                sfx_cues.append({"t": round(max(0.0, t - 0.14), 3), "sound": c.sfx, "gain": 0.30})
            cr = clip_results[c.id]
            c_start = round(t, 3)
            c_end = round(c_start + cr.duration, 3)
            actor_info = resolved_actors.get(c.actorId or "", {})
            cue_entry: dict[str, Any] = {
                "id": c.id,
                "sceneId": sc.id,
                "kind": c.kind,
                "role": c.role,
                "actorId": c.actorId,
                "speakerName": actor_info.get("name", ""),
                "subtitle": c.subtitle,
                "bubble": c.bubble,
                "start": c_start,
                "end": c_end,
                "wavPath": str(cr.wav_path),
            }
            if c.shot_type:
                cue_entry["shotType"] = c.shot_type
            if c.lighting:
                cue_entry["lighting"] = c.lighting
            if c.acting:
                cue_entry["acting"] = c.acting.model_dump()
            if c.kinetic_callout:
                cue_entry["kineticCallout"] = c.kinetic_callout
            if c.prop:
                sp = _serialize_prop(c.prop, resolved_prop_images)
                if sp:
                    cue_entry["prop"] = sp

            cues_tl.append(cue_entry)
            gap = 0.46 if c.kind in ("dialogue", "thought") else 0.40
            if c_idx == len(sc.cues) - 1:
                gap = 0.0
            t = c_end + gap

        tail = float(sc.tailBlackHold or 0.0)
        sc_pad = 0.90 if s_idx < len(plan.scenes) - 1 else (1.05 + tail)
        t = round(t + sc_pad, 3)

        scene_actors = []
        for a in sc.actors:
            info = resolved_actors.get(a.actorId)
            if not info:
                continue
            scene_actors.append(
                {
                    "id": a.actorId,
                    "name": info["name"],
                    "cutout": info["cutout"],
                    "x": a.x,
                    "y": a.y,
                    "h": a.h,
                    "flipped": a.flipped,
                    "enterFrom": a.enterFrom,
                    "from_x": a.from_x,
                    "to_x": a.to_x,
                    "motion": a.motion,
                    "emotion": a.emotion,
                    "emote": a.emote,
                }
            )

        scene_props = []
        for p in sc.props:
            sp = _serialize_prop(p, resolved_prop_images)
            if sp:
                scene_props.append(sp)

        sc_entry: dict[str, Any] = {
            "id": sc.id,
            "name": sc.name,
            "bg": resolved_bgs[sc.bg],
            "shotType": sc.shot_type,
            "lighting": sc.lighting,
            "bgmArc": sc.bgm_arc,
            "transition": sc.transition,
            "fx": sc.fx or list(style["default_fx"]),
            "kenBurns": sc.kenBurns.model_dump(),
            "actors": scene_actors,
            "props": scene_props,
            "intertitle": sc.intertitle,
            "tailBlackHold": tail,
            "start": sc_start,
            "end": t,
        }
        if sc.split_bg and sc.split_bg in resolved_bgs:
            sc_entry["splitBg"] = resolved_bgs[sc.split_bg]
        if sc.split_lighting:
            sc_entry["splitLighting"] = sc.split_lighting
        if sc.split_labels:
            sc_entry["splitLabels"] = sc.split_labels[:2]
        scenes_tl.append(sc_entry)

    credits_start = round(t, 3)
    credits_end = round(credits_start + plan.credits_dur, 3)
    sfx_cues.append({"t": credits_start, "sound": style["accent_sfx"], "gain": 0.22})

    credits_cast = deduplicate_credits_cast(plan, resolved_actors)

    timeline = {
        "version": 2,
        "styleId": plan.style_id,
        "styleRationale": plan.style_rationale,
        "subtitleMode": plan.subtitle_mode,
        "title": plan.title,
        "author": plan.author,
        "bgmStyle": plan.bgm_style,
        "titleBg": resolved_bgs[plan.title_bg],
        "totalDuration": credits_end,
        "titleAct": {"start": title_start, "end": title_end},
        "creditsAct": {"start": credits_start, "end": credits_end},
        "creditsCast": credits_cast,
        "scenes": scenes_tl,
        "cues": cues_tl,
        "sfxCues": sfx_cues,
    }

    tl_path = job_dir / "timeline.json"
    tl_path.write_text(json.dumps(timeline, ensure_ascii=False, indent=2), encoding="utf-8")

    # Mix 48kHz stereo track
    n_samples = int(round(credits_end * SR))
    vo = np.zeros((n_samples, 2), dtype=np.float32)
    duck_mask = np.zeros(n_samples, dtype=np.float32)

    for c in cues_tl:
        a, sr = read_wav_mono_float32(pathlib.Path(c["wavPath"]))
        if sr != SR:
            g = math.gcd(SR, sr)
            a = resample_poly(a, SR // g, sr // g).astype(np.float32)
        if len(a) > 64:
            a = _hp(a, 75.0).astype(np.float32)
        a = _voice_fx(a, c["kind"], c["role"])
        win = max(1, int(0.02 * SR))
        e = np.sqrt(np.convolve(a ** 2, np.ones(win) / win, "same"))
        voiced = e > (e.max() * 0.12)
        rms = float(np.sqrt(np.mean(a[voiced] ** 2))) if np.any(voiced) else float(np.sqrt(np.mean(a ** 2)) + 1e-9)
        target_db = -19.2 if c["kind"] == "thought" else -17.8
        a *= _db(target_db) / max(rms, 1e-9)
        _add_stereo(vo, a, c["start"], gain=1.0 / math.sqrt(2.0))

        i0 = max(0, int((c["start"] - 0.15) * SR))
        i1 = min(n_samples, int((c["end"] + 0.25) * SR))
        duck_mask[i0:i1] = 1.0

    # Smooth narration ducking + multi-act bgm_arc emotional shaping
    smooth_duck = uniform_filter1d(duck_mask, int(0.32 * SR) | 1)
    bgm = generate_bgm_bed(plan.bgm_style, n_samples)
    bgm = _apply_multi_act_bgm_arc(bgm, scenes_tl)
    bgm_gain = 1.0 - smooth_duck * (1.0 - _db(-5.5))
    fi = min(int(1.2 * SR), n_samples // 4)
    fo = min(int(2.0 * SR), n_samples // 4)
    if fi > 0:
        bgm_gain[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    if fo > 0:
        bgm_gain[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)
    bgm *= bgm_gain[:, None]

    sfx_buf = np.zeros((n_samples, 2), dtype=np.float32)
    for scue in sfx_cues:
        sig = synth_sfx(scue["sound"])
        _add_stereo(sfx_buf, sig, float(scue["t"]), gain=float(scue.get("gain", 0.25)))

    mix = vo + bgm + sfx_buf
    mix = limit_audio(mix, ceil_db=-1.2)
    mix_wav = job_dir / "mix.wav"
    write_wav_stereo_16bit(mix_wav, mix, sr=SR)
    return timeline, mix_wav
