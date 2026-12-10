"""End-to-end Scheme C theater job pipeline: direct -> cutouts -> tts -> mix -> render."""
from __future__ import annotations

import json
import pathlib
import time
from typing import Any, Callable

from .audio_mixer import build_timeline_and_mix
from .config import FALLBACK_SCENES, JOBS_DIR, PROCEDURAL_SCENES, SERVICE_ROOT, ensure_runtime_dirs
from .cutouts import download_cached_image, matte_character_file
from .director import direct_story
from .renderer import render_timeline_video
from .schemas import StoryInput, StoryboardPlan, collect_distinct_shot_types
from .tts_providers import TTSClipRequest, get_tts_provider


def _rel_to_root(path: pathlib.Path) -> str:
    return str(path.resolve().relative_to(SERVICE_ROOT.resolve()))


def prepare_story_assets(story: StoryInput) -> tuple[dict[str, str], dict[str, dict[str, str]], dict[str, str]]:
    """Download & cache drama BGs, register proc:* scenes, matte cutouts (SHA-256 cached), and cache mindmap props."""
    resolved_bgs: dict[str, str] = {}
    for k in PROCEDURAL_SCENES:
        resolved_bgs[f"proc:{k}"] = f"proc:{k}"
    for k, meta in FALLBACK_SCENES.items():
        resolved_bgs[f"fallback:{k}"] = meta["path"]
        resolved_bgs[meta["path"]] = meta["path"]

    if story.drama and story.drama.scenes:
        for idx, sc in enumerate(story.drama.scenes):
            src = sc.localBackground or sc.backgroundImageUrl
            if src:
                local_p = download_cached_image(src, allow_missing=True)
                if local_p:
                    resolved_bgs[f"drama:{idx}"] = _rel_to_root(local_p)

    resolved_actors: dict[str, dict[str, str]] = {}
    for ch in story.characters:
        src = ch.localImage or ch.imageUrl
        if not src:
            continue
        raw_p = download_cached_image(src, allow_missing=True)
        if not raw_p:
            continue
        sprite_p = download_cached_image(ch.spriteUrl, allow_missing=True) if ch.spriteUrl else None
        cutout_p = matte_character_file(raw_p, sprite_ref_path=sprite_p)
        resolved_actors[ch.id] = {
            "id": ch.id,
            "name": ch.name,
            "cutout": _rel_to_root(cutout_p),
        }

    resolved_props: dict[str, str] = {}
    for node in story.mindmap.nodes:
        src = node.localImage or node.imageUrl
        if src:
            local_p = download_cached_image(src, allow_missing=True)
            if local_p:
                resolved_props[f"mindmap:{node.id}"] = _rel_to_root(local_p)

    return resolved_bgs, resolved_actors, resolved_props


def run_theater_pipeline(
    story: StoryInput,
    job_id: str,
    quality: str = "720p30",
    style_override: str | None = None,
    tts_provider_name: str | None = None,
    director_base_url: str | None = None,
    director_api_key: str | None = None,
    director_model: str | None = None,
    workers: int = 2,
    on_stage: Callable[[str, dict[str, Any]], None] | None = None,
    prebuilt_plan: StoryboardPlan | None = None,
    stills_only: bool = False,
) -> dict[str, Any]:
    """Execute full production pipeline and write video.mp4 (or stills), preview.png, timeline.json, plan.json."""
    ensure_runtime_dirs()
    t0 = time.time()
    job_dir = JOBS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    clips_dir = job_dir / "clips"
    clips_dir.mkdir(parents=True, exist_ok=True)

    def emit(stage: str, extra: dict[str, Any] | None = None) -> None:
        if on_stage:
            on_stage(stage, extra or {})

    # Stage 1: Direct
    emit("directing")
    if prebuilt_plan is not None:
        plan = prebuilt_plan
        dir_meta = {"source": "prebuilt", "distinctShotTypes": sorted(collect_distinct_shot_types(plan))}
    else:
        plan, dir_meta = direct_story(
            story=story,
            style_override=style_override,
            base_url=director_base_url,
            api_key=director_api_key,
            model=director_model,
        )
    (job_dir / "plan.json").write_text(
        json.dumps({"plan": plan.model_dump(), "directorMeta": dir_meta}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Stage 2: Cutouts & Assets
    emit("cutouts", {"style_id": plan.style_id, "style_rationale": plan.style_rationale})
    resolved_bgs, resolved_actors, resolved_props = prepare_story_assets(story)

    default_fb = FALLBACK_SCENES["village"]["path"]
    if plan.title_bg not in resolved_bgs:
        resolved_bgs[plan.title_bg] = default_fb
    for sc in plan.scenes:
        if sc.bg not in resolved_bgs:
            resolved_bgs[sc.bg] = default_fb
        if sc.split_bg and sc.split_bg not in resolved_bgs:
            resolved_bgs[sc.split_bg] = default_fb

    # Stage 3: TTS
    emit("tts")
    tts = get_tts_provider(tts_provider_name)
    clip_reqs: list[TTSClipRequest] = []
    for sc in plan.scenes:
        for c in sc.cues:
            v = plan.voices[c.role]
            clip_reqs.append(
                TTSClipRequest(
                    cue_id=c.id,
                    text=c.spoken_text,
                    voice_preset=v.voice_preset,
                    instruct=v.instruct,
                )
            )
    clip_results = tts.synthesize_batch(clip_reqs, clips_dir)

    # Stage 4: Mix & Timeline
    emit("mixing")
    timeline, mix_wav = build_timeline_and_mix(
        plan=plan,
        clip_results=clip_results,
        resolved_bgs=resolved_bgs,
        resolved_actors=resolved_actors,
        resolved_prop_images=resolved_props,
        job_dir=job_dir,
    )

    # Stage 5: Render
    emit("rendering")
    video_mp4 = job_dir / "video.mp4"
    preview_png = job_dir / "preview.png"
    media_info = render_timeline_video(
        timeline_path=job_dir / "timeline.json",
        mix_wav_path=mix_wav,
        output_mp4=video_mp4,
        preview_sheet_path=preview_png,
        quality=quality,
        workers=workers,
        stills_only=stills_only,
    )

    elapsed = round(time.time() - t0, 2)
    result = {
        "jobId": job_id,
        "styleId": plan.style_id,
        "styleRationale": plan.style_rationale,
        "distinctShotTypes": sorted(collect_distinct_shot_types(plan)),
        "directorMeta": dir_meta,
        "ttsProvider": tts.name,
        "quality": quality,
        "duration": timeline["totalDuration"],
        "videoPath": str(video_mp4) if not stills_only else "",
        "previewPath": str(preview_png),
        "timelinePath": str(job_dir / "timeline.json"),
        "media": media_info,
        "elapsedSeconds": elapsed,
    }
    (job_dir / "result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    emit("succeeded", result)
    return result
