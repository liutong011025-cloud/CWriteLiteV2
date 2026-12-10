"""Playwright Chromium + FFmpeg pipe renderer (720p30 smooth default, 720p24 fast, 1080p30 HD) & visual gallery builder."""
from __future__ import annotations

import concurrent.futures
import functools
import http.server
import json
import pathlib
import re
import socketserver
import subprocess
import threading
from typing import Any

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

from .config import FFMPEG_BIN, FFPROBE_BIN, PREVIEWS_DIR, QUALITY_PRESETS, SERVICE_ROOT, load_style_catalog


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass


class _ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def start_asset_server(root_dir: pathlib.Path = SERVICE_ROOT) -> tuple[_ThreadedHTTPServer, int]:
    handler = functools.partial(_QuietHandler, directory=str(root_dir))
    srv = _ThreadedHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv, port


def _open_stage_page(playwright: Any, port: int, timeline_rel: str, width: int, height: int):
    browser = playwright.chromium.launch(
        args=["--force-color-profile=srgb", "--font-render-hinting=none", "--disable-gpu"]
    )
    page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
    errs: list[str] = []
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    page.on("console", lambda m: m.type == "error" and errs.append(f"console.error: {m.text}"))

    url = f"http://127.0.0.1:{port}/engine/web/index.html?w={width}&h={height}"
    if timeline_rel:
        url += f"&timeline=/{timeline_rel.lstrip('/')}"
    page.goto(url)
    page.wait_for_function("window.__READY__ === true", timeout=45000)
    if errs:
        browser.close()
        raise RuntimeError(f"Browser console errors during theater load: {errs}")
    return browser, page


def pick_contact_sheet_moments(tl: dict[str, Any]) -> list[tuple[str, float]]:
    moments: list[tuple[str, float]] = []
    ta = tl.get("titleAct", {"start": 0.0, "end": 3.2})
    moments.append(("01_title", ta["start"] + 0.52 * (ta["end"] - ta["start"])))

    picked: list[tuple[str, float]] = []
    scenes = tl.get("scenes", [])
    cues = tl.get("cues", [])
    scene_map = {s["id"]: s for s in scenes}
    seen_shots: set[str] = set()
    used_times: list[float] = []

    def _add_cue(c: dict[str, Any]) -> bool:
        t_mid = c["start"] + 0.55 * (c["end"] - c["start"])
        if any(abs(t_mid - ut) < 1.8 for ut in used_times):
            return False
        sc = scene_map.get(c["sceneId"], {})
        st = c.get("shotType") or sc.get("shotType") or "stage"
        picked.append((f"{c['sceneId']}_{st}", t_mid))
        used_times.append(t_mid)
        seen_shots.add(st)
        return True

    # 1. Pick one representative cue per scene prioritizing distinct shotTypes
    for sc in scenes:
        sc_cues = [c for c in cues if c["sceneId"] == sc["id"]]
        novel = [c for c in sc_cues if (c.get("shotType") or sc.get("shotType")) not in seen_shots]
        pool = novel or sc_cues
        bubble_cues = [c for c in pool if c.get("bubble")]
        chosen = bubble_cues[0] if bubble_cues else (pool[-1] if pool else None)
        if chosen:
            _add_cue(chosen)

    # 2. Fill remaining up to 6 slots prioritizing unseen shotTypes first, then time-spaced cues
    for c in cues:
        if len(picked) >= 6:
            break
        sc = scene_map.get(c["sceneId"], {})
        st = c.get("shotType") or sc.get("shotType") or "stage"
        if st not in seen_shots:
            _add_cue(c)

    for c in cues:
        if len(picked) >= 6:
            break
        _add_cue(c)

    if scenes and scenes[-1].get("intertitle") and scenes[-1].get("tailBlackHold", 0) > 0:
        t_it = scenes[-1]["end"] - scenes[-1]["tailBlackHold"] * 0.5
        if len(picked) >= 6:
            picked[-1] = ("intertitle", t_it)
        else:
            picked.append(("intertitle", t_it))

    picked = sorted(picked[:6], key=lambda x: x[1])
    for idx, (lbl, t) in enumerate(picked, start=2):
        moments.append((f"{idx:02d}_{lbl}", t))

    ca = tl.get("creditsAct", {"start": max(0.0, tl["totalDuration"] - 4.0), "end": tl["totalDuration"]})
    moments.append(("08_credits", ca["start"] + 0.50 * (ca["end"] - ca["start"])))
    return moments[:8]


def build_contact_sheet(
    frame_items: list[tuple[str, pathlib.Path]],
    out_png: pathlib.Path,
    cols: int = 4,
    tile_w: int = 640,
    tile_h: int = 360,
) -> pathlib.Path:
    header_h = 34
    cell_h = tile_h + header_h
    rows = (len(frame_items) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tile_w, rows * cell_h), (11, 15, 26))
    draw = ImageDraw.Draw(sheet)
    for idx, (label, path) in enumerate(frame_items):
        im = Image.open(path).convert("RGB").resize((tile_w, tile_h), Image.LANCZOS)
        x0 = (idx % cols) * tile_w
        y0 = (idx // cols) * cell_h
        draw.rectangle([x0, y0, x0 + tile_w - 1, y0 + header_h - 1], fill=(15, 23, 42))
        draw.line([(x0, y0 + header_h - 1), (x0 + tile_w, y0 + header_h - 1)], fill=(51, 65, 85), width=1)
        draw.text((x0 + 14, y0 + 10), label[:64], fill=(253, 224, 71))
        sheet.paste(im, (x0, y0 + header_h))
    out_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_png)
    return out_png


def _render_chunk_worker(args: tuple[int, str, int, int, int, int, int, int, str, int, str]) -> str:
    port, timeline_rel, width, height, fps, crf, chunk_idx, f0, f1, preset, out_path_str = args
    out_path = pathlib.Path(out_path_str)
    with sync_playwright() as p:
        browser, page = _open_stage_page(p, port, timeline_rel, width, height)
        ff = subprocess.Popen(
            [
                FFMPEG_BIN,
                "-y",
                "-loglevel",
                "error",
                "-f",
                "image2pipe",
                "-framerate",
                str(fps),
                "-c:v",
                "mjpeg",
                "-i",
                "-",
                "-r",
                str(fps),
                "-c:v",
                "libx264",
                "-preset",
                preset,
                "-crf",
                str(crf),
                "-g",
                str(fps * 2),
                "-vsync",
                "cfr",
                "-video_track_timescale",
                "90000",
                "-pix_fmt",
                "yuv420p",
                str(out_path),
            ],
            stdin=subprocess.PIPE,
        )
        assert ff.stdin is not None
        for frame_i in range(f0, f1):
            t = frame_i / float(fps)
            page.evaluate(f"window.render({t:.6f})")
            jpg = page.screenshot(type="jpeg", quality=92, clip={"x": 0, "y": 0, "width": width, "height": height})
            ff.stdin.write(jpg)
        ff.stdin.close()
        rc = ff.wait()
        browser.close()
        if rc != 0:
            raise RuntimeError(f"ffmpeg chunk {chunk_idx} failed with exit code {rc}")
    return str(out_path)


def render_timeline_video(
    timeline_path: pathlib.Path,
    mix_wav_path: pathlib.Path,
    output_mp4: pathlib.Path,
    preview_sheet_path: pathlib.Path,
    quality: str = "720p30",
    workers: int = 2,
    stills_only: bool = False,
) -> dict[str, Any]:
    """Render MP4 video + 8-panel contact sheet for a timeline.json + mix.wav."""
    qcfg = QUALITY_PRESETS[quality]
    width = int(qcfg["width"])
    height = int(qcfg["height"])
    fps = int(qcfg["fps"])
    crf = int(qcfg["crf"])
    preset = str(qcfg["preset"])
    audio_br = str(qcfg["audio_bitrate"])

    tl = json.loads(timeline_path.read_text(encoding="utf-8"))
    dur = float(tl["totalDuration"])
    tl_rel = str(timeline_path.resolve().relative_to(SERVICE_ROOT.resolve()))

    srv, port = start_asset_server(SERVICE_ROOT)
    try:
        # 1. Export 8-panel contact sheet stills
        stills_dir = output_mp4.parent / "_stills"
        stills_dir.mkdir(parents=True, exist_ok=True)
        moments = pick_contact_sheet_moments(tl)
        saved_stills: list[tuple[str, pathlib.Path]] = []
        with sync_playwright() as p:
            browser, page = _open_stage_page(p, port, tl_rel, width, height)
            for label, t in moments:
                page.evaluate(f"window.render({t:.4f})")
                out_p = stills_dir / f"{label}.png"
                page.screenshot(path=str(out_p), type="png", clip={"x": 0, "y": 0, "width": width, "height": height})
                saved_stills.append((f"{label} ({t:.1f}s)", out_p))
            browser.close()
        build_contact_sheet(saved_stills, preview_sheet_path, cols=4, tile_w=640, tile_h=360)

        if stills_only:
            return {"stills": len(saved_stills), "preview_sheet": str(preview_sheet_path)}

        # 2. Render video frames via chunked Playwright -> FFmpeg
        n_frames = max(1, int(round(dur * fps)))
        tmp_dir = output_mp4.parent / "_tmp_render"
        tmp_dir.mkdir(parents=True, exist_ok=True)
        silent_mp4 = tmp_dir / "silent.mp4"
        n_workers = max(1, min(workers, 4))

        if n_workers == 1 or n_frames < fps * 10:
            _render_chunk_worker((port, tl_rel, width, height, fps, crf, 0, 0, n_frames, preset, str(silent_mp4)))
        else:
            chunk_size = (n_frames + n_workers - 1) // n_workers
            tasks = []
            chunks: list[pathlib.Path] = []
            for wi in range(n_workers):
                f0 = wi * chunk_size
                f1 = min(n_frames, (wi + 1) * chunk_size)
                if f0 >= f1:
                    break
                cp = tmp_dir / f"chunk_{wi:02d}.mp4"
                chunks.append(cp)
                tasks.append((port, tl_rel, width, height, fps, crf, wi, f0, f1, preset, str(cp)))
            with concurrent.futures.ProcessPoolExecutor(max_workers=len(tasks)) as pool:
                list(pool.map(_render_chunk_worker, tasks))
            concat_txt = tmp_dir / "concat.txt"
            concat_txt.write_text("\n".join(f"file '{cp.resolve()}'" for cp in chunks), encoding="utf-8")
            subprocess.run(
                [
                    FFMPEG_BIN,
                    "-y",
                    "-loglevel",
                    "error",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(concat_txt),
                    "-c",
                    "copy",
                    str(silent_mp4),
                ],
                check=True,
            )
            for cp in chunks:
                cp.unlink(missing_ok=True)
            concat_txt.unlink(missing_ok=True)

        # 3. Mux silent video + stereo 48kHz mix.wav -> H.264/AAC faststart MP4
        output_mp4.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                FFMPEG_BIN,
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(silent_mp4),
                "-i",
                str(mix_wav_path),
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                audio_br,
                "-ar",
                "48000",
                "-shortest",
                "-movflags",
                "+faststart",
                str(output_mp4),
            ],
            check=True,
        )
        silent_mp4.unlink(missing_ok=True)
    finally:
        srv.shutdown()

    return probe_media(output_mp4)


def probe_media(mp4_path: pathlib.Path) -> dict[str, Any]:
    """Run ffprobe + ffmpeg volumedetect on a rendered MP4."""
    pr = subprocess.run(
        [
            FFPROBE_BIN,
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels",
            "-show_entries",
            "format=duration,size",
            "-of",
            "json",
            str(mp4_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    info = json.loads(pr.stdout)
    vd = subprocess.run(
        [FFMPEG_BIN, "-nostats", "-i", str(mp4_path), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=True,
    ).stderr
    mean_m = re.findall(r"mean_volume:\s+(-?[\d.]+)\s+dB", vd)
    max_m = re.findall(r"max_volume:\s+(-?[\d.]+)\s+dB", vd)

    v_stream = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), {})
    a_stream = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), {})
    return {
        "path": str(mp4_path),
        "bytes": int(info.get("format", {}).get("size", mp4_path.stat().st_size)),
        "duration": round(float(info.get("format", {}).get("duration", 0.0)), 2),
        "width": int(v_stream.get("width", 0)),
        "height": int(v_stream.get("height", 0)),
        "fps": v_stream.get("r_frame_rate", ""),
        "video_codec": v_stream.get("codec_name", ""),
        "audio_codec": a_stream.get("codec_name", ""),
        "mean_volume_db": float(mean_m[-1]) if mean_m else None,
        "max_volume_db": float(max_m[-1]) if max_m else None,
    }


def render_style_gallery(
    actor_cutouts: list[dict[str, str]],
    out_gallery_png: pathlib.Path | None = None,
) -> tuple[pathlib.Path, list[pathlib.Path]]:
    """Render 1 live theatrical frame for ALL 10 Style Presets + 5x2 showcase sheet style_gallery_10.png."""
    styles = load_style_catalog()["styles"]
    styles_dir = PREVIEWS_DIR / "styles"
    styles_dir.mkdir(parents=True, exist_ok=True)
    gallery_png = out_gallery_png or (PREVIEWS_DIR / "style_gallery_10.png")

    # Distinct themed scenarios matched to each of the 10 styles using bundled CWriteLite scenes + real student cutouts
    a0 = actor_cutouts[0]
    a1 = actor_cutouts[1 % len(actor_cutouts)]
    a2 = actor_cutouts[2 % len(actor_cutouts)]
    a3 = actor_cutouts[3 % len(actor_cutouts)]

    scenarios: dict[str, dict[str, Any]] = {
        "watercolor_storybook": {
            "bg": "engine/assets/cwritelite/adventure/scene-ocean.webp",
            "scene_name": "01 · Watercolor Storybook · Sunlit Shore",
            "actors": [a0, a1],
            "bubble": "Follow the sunlit shore—the woodland lantern is glowing ahead!",
            "subtitle": "Beneath warm golden clouds, two friends begin their storybook quest.",
            "prop_svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><circle cx='100' cy='100' r='70' fill='#fef08a' opacity='0.35'/><rect x='70' y='58' width='60' height='84' rx='14' fill='#fbbf24' stroke='#78350f' stroke-width='6'/><path d='M82 52 Q100 24 118 52' fill='none' stroke='#78350f' stroke-width='6'/></svg>",
        },
        "nostalgic_cinema": {
            "bg": "engine/assets/cwritelite/adventure/scene-winter.webp",
            "scene_name": "02 · Nostalgic 16mm Cinema · Reel 01",
            "actors": [a2, a3],
            "bubble": "Even after all these winters, I still remember your warm cup of tea.",
            "subtitle": "Soft snow falls across the quiet courtyard as old memories return.",
            "kind": "thought",
        },
        "scifi_holo": {
            "bg": "engine/assets/cwritelite/examples/space.webp",
            "scene_name": "03 · Sci-Fi Hologram HUD · SYS.LINK // 2050",
            "actors": [a1, a3],
            "bubble": "Orbital scan complete: human creativity cannot be replicated by code.",
            "subtitle": "Ethan and Kael gaze across the glowing skyline of the 2050 robot city.",
            "prop_svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><circle cx='100' cy='100' r='70' fill='none' stroke='#22d3ee' stroke-width='5' stroke-dasharray='14 8'/><circle cx='100' cy='100' r='36' fill='#06b6d4' opacity='0.45' stroke='#67e8f9' stroke-width='4'/></svg>",
        },
        "comic_pop": {
            "bg": "engine/assets/cwritelite/examples/park.webp",
            "scene_name": "04 · Comic Pop Panel · ACT I POW!",
            "actors": [a0, a2],
            "bubble": "WHOA! Did you see that giant knitted sweater jump off the bench?!",
            "subtitle": "An ordinary afternoon suddenly bursts into a hilarious comic chase!",
        },
        "ink_poetic": {
            "bg": "engine/assets/cwritelite/adventure/scene-wetlands.webp",
            "scene_name": "05 · Ink Wash Poetic · Misty Courtyard",
            "actors": [a0, a3],
            "bubble": "Between mist and river stones lives a seventeenth shade of blue.",
            "subtitle": "Spring petals drift softly across the blue bricks south of the Yangtze.",
        },
        "campus_bright": {
            "bg": "engine/assets/cwritelite/examples/park.webp",
            "scene_name": "06 · Bright Campus Sketchbook · Art Studio",
            "actors": [a0, a1],
            "bubble": "Look at my sketchbook—let's mix sunlight yellow with sky blue!",
            "subtitle": "Morning sunbeams dance across the campus courtyard before the bell rings.",
        },
        "mystery_noir": {
            "bg": "engine/assets/cwritelite/adventure/scene-museum.webp",
            "scene_name": "07 · Mystery Noir Spotlight · CASE FILE #07",
            "actors": [a2, a3],
            "bubble": "Wait... the brass key wasn't stolen. Someone hid it behind the frame.",
            "subtitle": "Rain lashes the museum windows as the spotlight reveals a hidden clue.",
            "prop_svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><circle cx='86' cy='86' r='44' fill='none' stroke='#f59e0b' stroke-width='10'/><line x1='118' y1='118' x2='168' y2='168' stroke='#f59e0b' stroke-width='14' stroke-linecap='round'/></svg>",
        },
        "magic_fantasy": {
            "bg": "engine/assets/cwritelite/adventure/scene-rainforest.webp",
            "scene_name": "08 · Enchanted Magic Fantasy · Arcane Glade",
            "actors": [a1, a0],
            "bubble": "Hold up the golden token! The ancient forest portal is awakening!",
            "subtitle": "Swirling golden runes and fireflies illuminate the secret magic glade.",
            "prop_svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><polygon points='100,18 124,74 184,78 138,118 152,178 100,144 48,178 62,118 16,78 76,74' fill='#fbbf24' stroke='#fef3c7' stroke-width='5'/></svg>",
        },
        "retro_pixel_arcade": {
            "bg": "engine/assets/cwritelite/adventure/scene-space.webp",
            "scene_name": "09 · Retro Pixel Arcade · STAGE 01",
            "actors": [a1, a2],
            "bubble": "LEVEL UP! You unlocked the Star Shield and gained +500 Courage!",
            "subtitle": "Press START to continue the retro pixel quest across Star Zone 9.",
        },
        "stage_puppet_theater": {
            "bg": "engine/assets/cwritelite/student-village/scene.webp",
            "scene_name": "10 · Velvet Puppet Stage · ACT II",
            "actors": [a0, a2],
            "bubble": "Welcome, dear audience! Tonight our story speaks straight from the heart!",
            "subtitle": "Crimson velvet curtains part as warm spotlights shine upon the stage.",
        },
    }

    srv, port = start_asset_server(SERVICE_ROOT)
    per_style_paths: list[pathlib.Path] = []
    sheet_items: list[tuple[str, pathlib.Path]] = []
    try:
        with sync_playwright() as p:
            browser, page = _open_stage_page(p, port, "", 1280, 720)
            for s in styles:
                sid = s["id"]
                sc = scenarios[sid]
                sc_actors = [
                    {
                        "id": "a0",
                        "name": sc["actors"][0]["name"],
                        "cutout": sc["actors"][0]["cutout"],
                        "x": 31,
                        "y": 87,
                        "h": 400,
                        "flipped": False,
                        "enterFrom": "none",
                    },
                    {
                        "id": "a1",
                        "name": sc["actors"][1]["name"],
                        "cutout": sc["actors"][1]["cutout"],
                        "x": 69,
                        "y": 87,
                        "h": 395,
                        "flipped": True,
                        "enterFrom": "none",
                    },
                ]
                props = []
                if sc.get("prop_svg"):
                    props.append({"kind": "svg", "svg": sc["prop_svg"], "x": 50, "y": 32, "size": 145, "glow": True})
                tl_obj = {
                    "styleId": sid,
                    "title": s["name_en"],
                    "author": "CWriteLite Studio",
                    "titleBg": sc["bg"],
                    "totalDuration": 20.0,
                    "titleAct": {"start": 0.0, "end": 1.0},
                    "creditsAct": {"start": 18.0, "end": 20.0},
                    "scenes": [
                        {
                            "id": "s1",
                            "name": sc["scene_name"],
                            "bg": sc["bg"],
                            "transition": s["default_transition"],
                            "fx": s["default_fx"],
                            "kenBurns": {"z0": 1.02, "z1": 1.06, "x0": 0, "x1": 0, "y0": 0, "y1": 0},
                            "actors": sc_actors,
                            "props": props,
                            "start": 1.0,
                            "end": 18.0,
                        }
                    ],
                    "cues": [
                        {
                            "id": "c1",
                            "sceneId": "s1",
                            "kind": sc.get("kind", "dialogue"),
                            "role": "a0",
                            "actorId": "a0",
                            "speakerName": sc["actors"][0]["name"],
                            "bubble": sc["bubble"],
                            "subtitle": sc["subtitle"],
                            "start": 1.5,
                            "end": 16.0,
                        }
                    ],
                }
                page.evaluate("(tl) => window.loadTimeline(tl)", tl_obj)
                page.evaluate("window.render(5.4)")
                out_png = styles_dir / f"{sid}.png"
                page.screenshot(path=str(out_png), type="png", clip={"x": 0, "y": 0, "width": 1280, "height": 720})
                per_style_paths.append(out_png)
                sheet_items.append((f"{sid} ({s['name_en']})", out_png))
            browser.close()
    finally:
        srv.shutdown()

    # Build 5x2 showcase sheet (2 cols x 5 rows so every panel is crisp and large to inspect, or 5x2 landscape!)
    # Spec says "5×2 showcase sheet previews/style_gallery_10.png" -> 2 columns x 5 rows at 960x540 = 1920x2700 (very crisp!)
    build_contact_sheet(sheet_items, gallery_png, cols=2, tile_w=960, tile_h=540)
    return gallery_png, per_style_paths


def render_shot_grammar_showcase(
    actor_cutouts: list[dict[str, str]],
    out_png: pathlib.Path | None = None,
) -> tuple[pathlib.Path, list[pathlib.Path]]:
    """Verification A: Render 4x2 showcase of ALL 8 distinct shot_types, proc:* scenes, emotes, lighting & smart bubbles."""
    shots_dir = PREVIEWS_DIR / "shots"
    shots_dir.mkdir(parents=True, exist_ok=True)
    showcase_png = out_png or (PREVIEWS_DIR / "shot_grammar_showcase.png")

    a0 = actor_cutouts[0]
    a1 = actor_cutouts[1 % len(actor_cutouts)]
    a2 = actor_cutouts[2 % len(actor_cutouts)]
    a3 = actor_cutouts[3 % len(actor_cutouts)]

    sweater_svg = (
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240'>"
        "<defs><linearGradient id='swg' x1='0' y1='0' x2='1' y2='1'>"
        "<stop offset='0%' stop-color='#ef4444'/><stop offset='100%' stop-color='#991b1b'/>"
        "</linearGradient></defs>"
        "<path d='M58 64 L92 42 L148 42 L182 64 L214 118 L184 136 L166 102 L166 200 L74 200 L74 102 L56 136 L26 118 Z' "
        "fill='url(#swg)' stroke='#450a0a' stroke-width='7' stroke-linejoin='round'/>"
        "<path d='M92 42 Q120 62 148 42' fill='none' stroke='#fecaca' stroke-width='7'/>"
        "<path d='M82 96 Q120 114 158 96 M82 128 Q120 146 158 128 M82 160 Q120 178 158 160' "
        "fill='none' stroke='#fef08a' stroke-width='6' stroke-dasharray='11 8' stroke-linecap='round'/>"
        "<circle cx='120' cy='112' r='44' fill='none' stroke='#fde047' stroke-width='4' stroke-dasharray='6 6' opacity='0.85'/>"
        "</svg>"
    )

    panels: list[dict[str, Any]] = [
        {
            "id": "01_establishing_wide",
            "label": "01 · establishing_wide · proc:jiangnan_courtyard",
            "style": "ink_poetic",
            "shotType": "establishing_wide",
            "bg": "proc:jiangnan_courtyard",
            "lighting": "daylight_crisp",
            "fx": ["plum_rain_petals"],
            "scene_name": "01 · ESTABLISHING WIDE · JIANGNAN COURTYARD",
            "actors": [
                {"id": "a0", "name": a0["name"], "cutout": a0["cutout"], "x": 28, "y": 87, "h": 395, "flipped": False, "motion": "enter_walk", "from_x": 8, "to_x": 28, "emotion": "curious_lean", "emote": "sparkle"},
                {"id": "a1", "name": a1["name"], "cutout": a1["cutout"], "x": 74, "y": 86, "h": 385, "flipped": True, "emotion": "hologram_float", "emote": "none"},
            ],
            "cues": [
                {"id": "c1", "sceneId": "s1", "kind": "narration", "role": "n", "actorId": None, "bubble": None, "subtitle": "Early spring mist settles softly over the blue-brick courtyard and moon gate.", "start": 1.2, "end": 16.0},
            ],
            "t": 2.4,
        },
        {
            "id": "02_two_shot_stage",
            "label": "02 · two_shot_stage · proc:cozy_bedroom_dim (dim_indoor)",
            "style": "campus_bright",
            "shotType": "two_shot_stage",
            "bg": "proc:cozy_bedroom_dim",
            "lighting": "dim_indoor",
            "fx": ["dust_motes"],
            "scene_name": "02 · TWO-SHOT STAGE · DIM BEDROOM",
            "actors": [
                {"id": "a0", "name": a0["name"], "cutout": a0["cutout"], "x": 32, "y": 87, "h": 395, "flipped": False, "emotion": "curious_lean", "emote": "question"},
                {"id": "a1", "name": a1["name"], "cutout": a1["cutout"], "x": 68, "y": 87, "h": 385, "flipped": True, "emotion": "sad_droop", "emote": "sweat"},
            ],
            "cues": [
                {"id": "c1", "sceneId": "s1", "kind": "dialogue", "role": "a0", "actorId": "a0", "speakerName": a0["name"], "bubble": "It is too dim in here—I can barely see the tight stitches!", "subtitle": "Should NOT duplicate below!", "start": 1.2, "end": 16.0},
            ],
            "t": 3.5,
        },
        {
            "id": "03_speaker_closeup",
            "label": "03 · speaker_closeup · proc:sunlit_bedroom_window (morning_gold)",
            "style": "watercolor_storybook",
            "shotType": "speaker_closeup",
            "bg": "proc:sunlit_bedroom_window",
            "lighting": "morning_gold",
            "fx": ["sunbeams_angled", "dust_motes"],
            "scene_name": "03 · SPEAKER CLOSE-UP · EUREKA LIGHT!",
            "actors": [
                {"id": "a0", "name": a0["name"], "cutout": a0["cutout"], "x": 34, "y": 87, "h": 395, "flipped": False, "emotion": "excited_hop", "emote": "bulb"},
                {"id": "a1", "name": a1["name"], "cutout": a1["cutout"], "x": 70, "y": 87, "h": 385, "flipped": True},
            ],
            "cues": [
                {"id": "c1", "sceneId": "s1", "kind": "dialogue", "role": "a0", "actorId": "a0", "speakerName": a0["name"], "bubble": "Wait—what if we carry both sweaters right beside the sunny window?!", "subtitle": "Hidden in auto_smart", "kineticCallout": "EUREKA!", "acting": {"emotion": "excited_hop", "emote": "bulb", "motion": "none"}, "start": 1.2, "end": 16.0},
            ],
            "t": 3.5,
        },
        {
            "id": "04_over_shoulder_focus",
            "label": "04 · over_shoulder_focus · proc:rainy_city_street (twilight_violet)",
            "style": "mystery_noir",
            "shotType": "over_shoulder_focus",
            "bg": "proc:rainy_city_street",
            "lighting": "twilight_violet",
            "fx": ["rain_streaks"],
            "scene_name": "04 · OVER-SHOULDER FOCUS · RAINY STREET",
            "actors": [
                {"id": "a2", "name": a2["name"], "cutout": a2["cutout"], "x": 28, "y": 87, "h": 395, "flipped": False},
                {"id": "a3", "name": a3["name"], "cutout": a3["cutout"], "x": 72, "y": 87, "h": 395, "flipped": True, "emotion": "surprised_jolt", "emote": "exclaim"},
            ],
            "cues": [
                {"id": "c1", "sceneId": "s1", "kind": "dialogue", "role": "a3", "actorId": "a3", "speakerName": a3["name"], "bubble": "You may visit our city, Ethan—but nobody can rule a living world.", "subtitle": "Hidden in auto_smart", "acting": {"emotion": "proud_shine", "emote": "exclaim", "motion": "none"}, "start": 1.2, "end": 16.0},
            ],
            "t": 3.5,
        },
        {
            "id": "05_split_diptych",
            "label": "05 · split_diptych · Dim vs Sunlit Worlds",
            "style": "scifi_holo",
            "shotType": "split_diptych",
            "bg": "proc:cozy_bedroom_dim",
            "splitBg": "proc:sunlit_bedroom_window",
            "lighting": "dim_indoor",
            "splitLighting": "morning_gold",
            "splitLabels": ["DIM ROOM", "SUNLIT WINDOW"],
            "fx": ["data_particles"],
            "scene_name": "05 · SPLIT DIPTYCH · TWO LIGHTS",
            "actors": [
                {"id": "a0", "name": a0["name"], "cutout": a0["cutout"], "x": 28, "y": 87, "h": 395, "flipped": False, "emotion": "sad_droop", "emote": "question"},
                {"id": "a1", "name": a1["name"], "cutout": a1["cutout"], "x": 72, "y": 87, "h": 395, "flipped": True, "emotion": "proud_shine", "emote": "sparkle"},
            ],
            "cues": [
                {"id": "c1", "sceneId": "s1", "kind": "dialogue", "role": "a1", "actorId": "a1", "speakerName": a1["name"], "bubble": "Sunlight turns invisible threads into clear discovery!", "subtitle": "Hidden in auto_smart", "acting": {"emotion": "proud_shine", "emote": "sparkle", "motion": "none"}, "start": 1.2, "end": 16.0},
            ],
            "t": 3.5,
        },
        {
            "id": "06_comic_panel_grid",
            "label": "06 · comic_panel_grid · proc:sunny_classroom (3-panel reveal)",
            "style": "comic_pop",
            "shotType": "comic_panel_grid",
            "bg": "proc:sunny_classroom",
            "lighting": "daylight_crisp",
            "fx": ["confetti_celebration"],
            "scene_name": "06 · COMIC PANEL GRID · 3-BEAT STRIP",
            "actors": [
                {"id": "a0", "name": a0["name"], "cutout": a0["cutout"], "x": 30, "y": 87, "h": 395, "flipped": False, "emote": "exclaim"},
                {"id": "a1", "name": a1["name"], "cutout": a1["cutout"], "x": 70, "y": 87, "h": 395, "flipped": True, "emote": "bulb"},
            ],
            "cues": [
                {"id": "c1", "sceneId": "s1", "kind": "dialogue", "role": "a0", "actorId": "a0", "speakerName": a0["name"], "bubble": "Hold on—feel how fluffy this red knit is!", "subtitle": "", "start": 1.2, "end": 3.0},
                {"id": "c2", "sceneId": "s1", "kind": "dialogue", "role": "a1", "actorId": "a1", "speakerName": a1["name"], "bubble": "Big loose loops trap warm air inside!", "subtitle": "", "start": 3.1, "end": 5.0},
                {"id": "c3", "sceneId": "s1", "kind": "dialogue", "role": "a0", "actorId": "a0", "speakerName": a0["name"], "bubble": "Mystery solved—science wins again!", "subtitle": "", "acting": {"emotion": "excited_hop", "emote": "sparkle", "motion": "none"}, "start": 5.1, "end": 16.0},
            ],
            "t": 6.4,
        },
        {
            "id": "07_prop_insert_closeup",
            "label": "07 · prop_insert_closeup · Red Knitted Sweater Cutaway",
            "style": "campus_bright",
            "shotType": "prop_insert_closeup",
            "bg": "proc:sunlit_bedroom_window",
            "lighting": "morning_gold",
            "fx": ["sunbeams_angled"],
            "scene_name": "07 · PROP INSERT CLOSE-UP · KNIT STITCHES",
            "actors": [
                {"id": "a0", "name": a0["name"], "cutout": a0["cutout"], "x": 30, "y": 87, "h": 395, "flipped": False, "emote": "bulb"},
            ],
            "props": [
                {"kind": "svg", "svg": sweater_svg, "x": 50, "y": 48, "size": 240, "glow": True, "caption": "Loose Red Knit Stitches (Traps Warm Air!)"},
            ],
            "cues": [
                {"id": "c1", "sceneId": "s1", "kind": "dialogue", "role": "a0", "actorId": "a0", "speakerName": a0["name"], "bubble": "Look right here! Every wide loop traps a cozy pocket of warm air!", "subtitle": "Hidden in auto_smart", "acting": {"emotion": "proud_shine", "emote": "bulb", "motion": "none"}, "start": 1.2, "end": 16.0},
            ],
            "t": 3.5,
        },
        {
            "id": "08_poetic_intertitle",
            "label": "08 · poetic_intertitle · proc:starry_rooftop (midnight_blue)",
            "style": "nostalgic_cinema",
            "shotType": "poetic_intertitle",
            "bg": "proc:starry_rooftop",
            "lighting": "midnight_blue",
            "fx": ["film_grain", "fireflies"],
            "scene_name": "EPILOGUE · THE SEVENTEENTH SHADE",
            "actors": [],
            "cues": [
                {"id": "c1", "sceneId": "s1", "kind": "narration", "role": "n", "actorId": None, "bubble": None, "subtitle": "“A shadow is never the absence of light—it is where light chooses to stay.”", "start": 1.2, "end": 16.0},
            ],
            "t": 3.6,
        },
    ]

    srv, port = start_asset_server(SERVICE_ROOT)
    per_shot_paths: list[pathlib.Path] = []
    sheet_items: list[tuple[str, pathlib.Path]] = []
    try:
        with sync_playwright() as p:
            browser, page = _open_stage_page(p, port, "", 1280, 720)
            for pan in panels:
                tl_obj = {
                    "version": 2,
                    "styleId": pan["style"],
                    "subtitleMode": "auto_smart",
                    "title": pan["label"],
                    "author": "CWriteLite Theater v2",
                    "titleBg": pan["bg"],
                    "totalDuration": 20.0,
                    "titleAct": {"start": 0.0, "end": 0.8},
                    "creditsAct": {"start": 18.0, "end": 20.0},
                    "scenes": [
                        {
                            "id": "s1",
                            "name": pan["scene_name"],
                            "bg": pan["bg"],
                            "shotType": pan["shotType"],
                            "lighting": pan["lighting"],
                            "splitBg": pan.get("splitBg"),
                            "splitLighting": pan.get("splitLighting"),
                            "splitLabels": pan.get("splitLabels"),
                            "transition": "crossfade",
                            "fx": pan["fx"],
                            "kenBurns": {"z0": 1.02, "z1": 1.06, "x0": 0, "x1": 0, "y0": 0, "y1": 0},
                            "actors": pan["actors"],
                            "props": pan.get("props", []),
                            "start": 0.8,
                            "end": 18.0,
                        }
                    ],
                    "cues": pan["cues"],
                }
                page.evaluate("(tl) => window.loadTimeline(tl)", tl_obj)
                page.evaluate(f"window.render({pan['t']:.3f})")
                out_p = shots_dir / f"{pan['id']}.png"
                page.screenshot(path=str(out_p), type="png", clip={"x": 0, "y": 0, "width": 1280, "height": 720})
                per_shot_paths.append(out_p)
                sheet_items.append((pan["label"], out_p))
            browser.close()
    finally:
        srv.shutdown()

    build_contact_sheet(sheet_items, showcase_png, cols=4, tile_w=640, tile_h=360)
    return showcase_png, per_shot_paths
