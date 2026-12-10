#!/usr/bin/env python3
"""CLI for CWriteLite Production Multi-Style Animated Story Theater Service (Scheme C)."""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

from service.config import DATA_DIR, PREVIEWS_DIR, SERVICE_ROOT, ensure_runtime_dirs
from service.cutouts import download_cached_image, matte_character_file
from service.director import direct_story
from service.extractor import extract_story_from_sql
from service.pipeline import run_theater_pipeline
from service.renderer import render_shot_grammar_showcase, render_style_gallery
from service.schemas import StoryInput, collect_distinct_shot_types
from service.server import run_server


def _load_story(args: argparse.Namespace) -> StoryInput:
    if getattr(args, "story_json", None):
        return StoryInput.model_validate_json(pathlib.Path(args.story_json).read_text(encoding="utf-8"))
    if getattr(args, "story_id", None):
        sql_path = pathlib.Path(args.sql_path) if getattr(args, "sql_path", None) else None
        return extract_story_from_sql(args.story_id, drama_id=getattr(args, "drama_id", None), sql_path=sql_path)
    raise SystemExit("Provide either --story-json <path> or --story-id <id>.")


def cmd_extract(args: argparse.Namespace) -> None:
    ensure_runtime_dirs()
    sql_path = pathlib.Path(args.sql_path) if getattr(args, "sql_path", None) else None
    story = extract_story_from_sql(args.story_id, drama_id=args.drama_id, sql_path=sql_path)
    out = pathlib.Path(args.out) if args.out else (DATA_DIR / f"{args.story_id}.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(story.model_dump_json(indent=2), encoding="utf-8")
    print(f"Extracted '{story.title}' by {story.username} ({len(story.characters)} chars, drama={'yes' if story.drama else 'no'}) -> {out}")


def cmd_direct(args: argparse.Namespace) -> None:
    story = _load_story(args)
    style_override = None if args.style in (None, "", "auto") else args.style
    plan, meta = direct_story(
        story,
        style_override=style_override,
        base_url=args.director_base_url,
        api_key=args.director_api_key,
        model=args.director_model,
        allow_fallback=not args.no_fallback,
    )
    print(f"Style chosen: {plan.style_id} | source={meta.get('source')} | attempts={meta.get('attempts', 0)}")
    print(f"Rationale: {plan.style_rationale}")
    print(f"Scenes: {len(plan.scenes)} | Cues: {sum(len(s.cues) for s in plan.scenes)} | title_bg={plan.title_bg}")
    print(f"Distinct shot_types ({len(collect_distinct_shot_types(plan))}): {sorted(collect_distinct_shot_types(plan))}")
    if args.out:
        out = pathlib.Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"plan": plan.model_dump(), "directorMeta": meta}, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Wrote plan -> {out}")


def _collect_cutouts_from_json_files(story_files: list[pathlib.Path]) -> list[dict[str, str]]:
    actor_cutouts: list[dict[str, str]] = []
    seen_names: set[str] = set()
    for sf in story_files:
        if not sf.exists():
            continue
        st = StoryInput.model_validate_json(sf.read_text(encoding="utf-8"))
        for ch in st.characters:
            nk = ch.name.strip().lower()
            if nk in seen_names or not ch.imageUrl:
                continue
            raw_p = download_cached_image(ch.imageUrl, allow_missing=True)
            if not raw_p:
                continue
            sp_p = download_cached_image(ch.spriteUrl, allow_missing=True) if ch.spriteUrl else None
            cut_p = matte_character_file(raw_p, sprite_ref_path=sp_p)
            seen_names.add(nk)
            actor_cutouts.append(
                {
                    "name": ch.name,
                    "cutout": str(cut_p.resolve().relative_to(SERVICE_ROOT.resolve())),
                }
            )
    return actor_cutouts


def cmd_gallery(args: argparse.Namespace) -> None:
    ensure_runtime_dirs()
    story_files = (
        [pathlib.Path(p) for p in args.story_json]
        if getattr(args, "story_json", None)
        else sorted(DATA_DIR.glob("*.json"))[:2]
    )
    actor_cutouts = _collect_cutouts_from_json_files(story_files)
    if not actor_cutouts:
        raise SystemExit("No character cutouts available for gallery rendering. Pass --story-json <path>.")
    out_png = pathlib.Path(args.out) if args.out else (PREVIEWS_DIR / "style_gallery_10.png")
    gallery_png, per_style = render_style_gallery(actor_cutouts, out_gallery_png=out_png)
    print(f"Rendered {len(per_style)} style frames + 5x2 showcase sheet -> {gallery_png}")


def cmd_showcase(args: argparse.Namespace) -> None:
    ensure_runtime_dirs()
    story_files = (
        [pathlib.Path(p) for p in args.story_json]
        if getattr(args, "story_json", None)
        else sorted(DATA_DIR.glob("*.json"))[:2]
    )
    actor_cutouts = _collect_cutouts_from_json_files(story_files)
    if not actor_cutouts:
        raise SystemExit("No character cutouts available for shot grammar showcase. Pass --story-json <path>.")
    out_png = pathlib.Path(args.out) if args.out else (PREVIEWS_DIR / "shot_grammar_showcase.png")
    showcase_png, per_shot = render_shot_grammar_showcase(actor_cutouts, out_png=out_png)
    print(f"Rendered {len(per_shot)} shot grammar frames + 4x2 showcase -> {showcase_png}")


def cmd_render(args: argparse.Namespace) -> None:
    story = _load_story(args)
    style_override = None if args.style in (None, "", "auto") else args.style
    job_id = args.job_id or f"cli_{story.storyId[-8:]}_{args.quality}"
    prebuilt = None
    if getattr(args, "plan_json", None):
        raw_p = json.loads(pathlib.Path(args.plan_json).read_text(encoding="utf-8"))
        from service.schemas import StoryboardPlan
        prebuilt = StoryboardPlan.model_validate(raw_p.get("plan", raw_p))
    res = run_theater_pipeline(
        story=story,
        job_id=job_id,
        quality=args.quality,
        style_override=style_override,
        tts_provider_name=args.tts_provider,
        director_base_url=args.director_base_url,
        director_api_key=args.director_api_key,
        director_model=args.director_model,
        workers=args.workers,
        prebuilt_plan=prebuilt,
        stills_only=getattr(args, "stills_only", False),
    )
    print(json.dumps(res, ensure_ascii=False, indent=2))


def cmd_serve(args: argparse.Namespace) -> None:
    run_server(host=args.host, port=args.port)


def main() -> None:
    parser = argparse.ArgumentParser(description="CWriteLite Scheme C Multi-Style Story Theater CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_ext = sub.add_parser("extract", help="Extract a story (+ optional drama) from a PostgreSQL COPY dump")
    p_ext.add_argument("--story-id", required=True)
    p_ext.add_argument("--drama-id", default=None)
    p_ext.add_argument("--sql-path", default=None)
    p_ext.add_argument("--out", default=None)
    p_ext.set_defaults(func=cmd_extract)

    p_gal = sub.add_parser("gallery", help="Render all 10 style presets + previews/style_gallery_10.png")
    p_gal.add_argument("--story-json", action="append", default=None)
    p_gal.add_argument("--out", default=None)
    p_gal.set_defaults(func=cmd_gallery)

    p_show = sub.add_parser("showcase", help="Render 8-shot grammar & procedural scenes showcase -> previews/shot_grammar_showcase.png")
    p_show.add_argument("--story-json", action="append", default=None)
    p_show.add_argument("--out", default=None)
    p_show.set_defaults(func=cmd_showcase)

    p_dir = sub.add_parser("direct", help="Run AI Style Director on a story and print/save StoryboardPlan")
    p_dir.add_argument("--story-json", default=None)
    p_dir.add_argument("--story-id", default=None)
    p_dir.add_argument("--drama-id", default=None)
    p_dir.add_argument("--sql-path", default=None)
    p_dir.add_argument("--style", default="auto")
    p_dir.add_argument("--director-base-url", default=None)
    p_dir.add_argument("--director-api-key", default=None)
    p_dir.add_argument("--director-model", default=None)
    p_dir.add_argument("--no-fallback", action="store_true")
    p_dir.add_argument("--out", default=None)
    p_dir.set_defaults(func=cmd_direct)

    p_ren = sub.add_parser("render", help="Run full E2E theater render for a story")
    p_ren.add_argument("--story-json", default=None)
    p_ren.add_argument("--story-id", default=None)
    p_ren.add_argument("--drama-id", default=None)
    p_ren.add_argument("--sql-path", default=None)
    p_ren.add_argument("--job-id", default=None)
    p_ren.add_argument("--quality", choices=["720p30", "720p24", "1080p30"], default="720p30")
    p_ren.add_argument("--tts-provider", choices=["mimo", "local_qwen"], default=None)
    p_ren.add_argument("--style", default="auto")
    p_ren.add_argument("--director-base-url", default=None)
    p_ren.add_argument("--director-api-key", default=None)
    p_ren.add_argument("--director-model", default=None)
    p_ren.add_argument("--plan-json", default=None)
    p_ren.add_argument("--workers", type=int, default=2)
    p_ren.add_argument("--stills-only", action="store_true")
    p_ren.set_defaults(func=cmd_render)

    p_srv = sub.add_parser("serve", help="Start HTTP Worker server on 0.0.0.0:8787")
    p_srv.add_argument("--host", default="0.0.0.0")
    p_srv.add_argument("--port", type=int, default=8787)
    p_srv.set_defaults(func=cmd_serve)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
