"""Central configuration, 6-axis combinatorial allowlists, quality presets, and bundled/procedural scene registries."""
from __future__ import annotations

import json
import os
import pathlib
import shutil
import sys
from functools import lru_cache
from typing import Any

SERVICE_ROOT = pathlib.Path(__file__).resolve().parent.parent
ENGINE_DIR = SERVICE_ROOT / "engine"
STYLES_CATALOG_PATH = ENGINE_DIR / "styles" / "catalog.json"
ASSETS_DIR = ENGINE_DIR / "assets" / "cwritelite"
WEB_DIR = ENGINE_DIR / "web"

DATA_DIR = pathlib.Path(os.environ.get("THEATER_DATA_DIR", str(SERVICE_ROOT / "data")))
CACHE_DIR = pathlib.Path(os.environ.get("THEATER_CACHE_DIR", str(SERVICE_ROOT / "cache")))
JOBS_DIR = pathlib.Path(os.environ.get("THEATER_JOBS_DIR", str(SERVICE_ROOT / "jobs")))
PREVIEWS_DIR = pathlib.Path(os.environ.get("THEATER_PREVIEWS_DIR", str(SERVICE_ROOT / "previews")))

_SQL_PATH_ENV = os.environ.get("THEATER_SQL_PATH", "").strip()
DEFAULT_SQL_PATH: pathlib.Path | None = pathlib.Path(_SQL_PATH_ENV) if _SQL_PATH_ENV else None
LOCAL_QWEN_PYTHON = pathlib.Path(os.environ.get("LOCAL_QWEN_PYTHON", sys.executable))

FFMPEG_BIN = shutil.which("ffmpeg") or ("/opt/homebrew/bin/ffmpeg" if pathlib.Path("/opt/homebrew/bin/ffmpeg").exists() else "ffmpeg")
FFPROBE_BIN = shutil.which("ffprobe") or ("/opt/homebrew/bin/ffprobe" if pathlib.Path("/opt/homebrew/bin/ffprobe").exists() else "ffprobe")

QUALITY_PRESETS: dict[str, dict[str, Any]] = {
    "720p30": {
        "width": 1280,
        "height": 720,
        "fps": 30,
        "crf": 20,
        "preset": "veryfast",
        "audio_bitrate": "192k",
    },
    "720p24": {
        "width": 1280,
        "height": 720,
        "fps": 24,
        "crf": 20,
        "preset": "veryfast",
        "audio_bitrate": "192k",
    },
    "1080p30": {
        "width": 1920,
        "height": 1080,
        "fps": 30,
        "crf": 18,
        "preset": "medium",
        "audio_bitrate": "256k",
    },
}

# Axis 2: 8 Cinematic Shot & Layout Grammars (per-scene AND per-cue override)
ALLOWLIST_SHOT_TYPES: tuple[str, ...] = (
    "establishing_wide",
    "two_shot_stage",
    "speaker_closeup",
    "over_shoulder_focus",
    "split_diptych",
    "comic_panel_grid",
    "prop_insert_closeup",
    "poetic_intertitle",
)

# Axis 3: Living Character Acting, Stage Blocking & Reaction Glyphs
ALLOWLIST_MOTION_PRESETS: tuple[str, ...] = (
    "none",
    "enter_walk",
    "exit_walk",
    "step_closer",
    "step_back",
)

ALLOWLIST_EMOTIONS: tuple[str, ...] = (
    "idle_calm",
    "excited_hop",
    "curious_lean",
    "shy_sway",
    "sad_droop",
    "surprised_jolt",
    "proud_shine",
    "whisper_huddle",
    "hologram_float",
    "tremble",
)

ALLOWLIST_EMOTES: tuple[str, ...] = (
    "none",
    "question",
    "exclaim",
    "bulb",
    "sparkle",
    "heart",
    "sweat",
    "music",
    "ellipsis",
)

# Axis 4: Dynamic Lighting x Composable Atmosphere/Weather FX
ALLOWLIST_LIGHTING: tuple[str, ...] = (
    "morning_gold",
    "daylight_crisp",
    "golden_hour",
    "twilight_violet",
    "midnight_blue",
    "dim_indoor",
    "neon_cyber",
    "stage_spotlight",
)

ALLOWLIST_FX: tuple[str, ...] = (
    "sun_motes",
    "sunbeams_angled",
    "dust_motes",
    "film_grain",
    "rising_steam",
    "rain_streaks",
    "storm_flash",
    "snowfall",
    "autumn_leaves",
    "plum_rain_petals",
    "holo_scanlines",
    "data_particles",
    "comic_speedlines",
    "spotlight_beam",
    "magic_runes",
    "fireflies",
    "pixel_stars",
    "confetti_burst",
    "confetti_celebration",
    "red_alert_pulse",
    "mirror_shimmer",
    "curtain_frame",
    "curtain_drapes",
)

# Axis 6: Transitions, Smart Subtitles, Multi-Act Audio Score
ALLOWLIST_TRANSITIONS: tuple[str, ...] = (
    "crossfade",
    "dip_black",
    "curtain_wipe",
    "ink_wash",
    "comic_slash",
    "comic_wipe",  # backward-compatible alias for comic_slash
    "iris_circle",
    "page_turn",
    "glitch_cut",
)

ALLOWLIST_SUBTITLE_MODES: tuple[str, ...] = (
    "auto_smart",
    "always",
    "narration_only",
)

ALLOWLIST_BGM_ARCS: tuple[str, ...] = (
    "calm_intro",
    "curious_build",
    "tension_drop",
    "warm_bloom",
    "celebration",
    "silence_beat",
)

ALLOWLIST_BGM_STYLES: tuple[str, ...] = (
    "storybook_cheerful",
    "nostalgic_piano",
    "scifi_synth",
    "comic_upbeat",
    "ink_pentatonic",
    "campus_acoustic",
    "mystery_pulse",
    "magic_adventure",
    "retro_chiptune",
    "theater_acoustic",
)

ALLOWLIST_SFX: tuple[str, ...] = (
    "heartbeat",
    "ai-ping",
    "ai-alert",
    "soft-chime",
    "magic-chime",
    "comic-pop",
    "clock-tick",
    "pixel-coin",
    "stage-bell",
    "bubble-pop",
    "star-rescue",
)

ALLOWLIST_VOICE_PRESETS: tuple[str, ...] = (
    "Chloe",
    "Mia",
    "Milo",
    "Dean",
    "mimo_default",
    "Aiden",
    "Serena",
    "Ryan",
)

# Axis 5A: 8 Lush Animated Procedural Illustrated Environments (proc:*)
PROCEDURAL_SCENES: dict[str, dict[str, Any]] = {
    "cozy_bedroom_dim": {
        "id": "proc:cozy_bedroom_dim",
        "desc": "Dimly lit cozy home bedroom with wooden bed, bookshelf, warm shaded bedside lamp, and drawn curtains — ideal for indoor discoveries, dim light problems, or bedtime talks",
        "tags": ["bedroom", "dim", "indoor", "home", "lamp", "cozy", "sweater", "dark room"],
    },
    "sunlit_bedroom_window": {
        "id": "proc:sunlit_bedroom_window",
        "desc": "Bright bedroom beside a large open window with angled golden sunbeams, drifting clouds outside, sunlit wooden desk, and floating dust motes — ideal for moving to sunlight, morning discoveries, or studying at home",
        "tags": ["bedroom", "window", "sunlight", "bright", "morning", "desk", "home", "indoor"],
    },
    "sunny_classroom": {
        "id": "proc:sunny_classroom",
        "desc": "Bright art or school classroom with green chalkboard, tall sunlit windows, wooden student desks, and colorful pinboard — ideal for school, homework, teachers, and art projects",
        "tags": ["classroom", "school", "chalkboard", "desk", "teacher", "art", "study"],
    },
    "warm_kitchen": {
        "id": "proc:warm_kitchen",
        "desc": "Warm family kitchen in morning light with window curtains, wooden dining table, gentle stove glow, kettle steam, and cozy cupboards — ideal for family meals, tea, and home warmth",
        "tags": ["kitchen", "family", "dining", "tea", "cooking", "morning", "home", "grandma"],
    },
    "rainy_city_street": {
        "id": "proc:rainy_city_street",
        "desc": "Atmospheric evening city street with glowing streetlamps, soft bokeh shop windows, glistening wet pavement reflections, and twilight mist — ideal for mysteries, urban walks, or rainy nights",
        "tags": ["city", "street", "rain", "evening", "mystery", "noir", "lamps", "urban"],
    },
    "starry_rooftop": {
        "id": "proc:starry_rooftop",
        "desc": "Twilight-to-night rooftop terrace overlooking glowing city silhouettes beneath twinkling stars, drifting clouds, and a crescent moon — ideal for quiet reflections, promises, and stargazing",
        "tags": ["rooftop", "night", "stars", "moon", "skyline", "reflection", "twilight"],
    },
    "jiangnan_courtyard": {
        "id": "proc:jiangnan_courtyard",
        "desc": "Poetic white-wall dark-tile Jiangnan courtyard with circular moon gate, blue-brick paving, swaying willow and wisteria vines, and soft spring mist — ideal for lyrical essays and watertown stories",
        "tags": ["courtyard", "jiangnan", "yangtze", "blue bricks", "wisteria", "poetic", "rain", "traditional"],
    },
    "secret_lab_tower": {
        "id": "proc:secret_lab_tower",
        "desc": "Whimsical glowing alchemy and robotics observatory workshop with arched starlight window, specimen shelves, drafting table, and floating energy orbs — ideal for inventions, magic, or sci-fi workshops",
        "tags": ["lab", "workshop", "science", "magic", "invention", "robot", "tower", "observatory"],
    },
}

# Axis 5B: 23 Bundled CWriteLite Illustrated Scene Assets (fallback:*)
FALLBACK_SCENES: dict[str, dict[str, str]] = {
    "ocean": {
        "path": "engine/assets/cwritelite/adventure/scene-ocean.webp",
        "desc": "Sunny ocean beach, turquoise waves, and coastal adventure",
    },
    "space": {
        "path": "engine/assets/cwritelite/adventure/scene-space.webp",
        "desc": "Deep outer space, nebula stars, planets, and cosmic adventure",
    },
    "rainforest": {
        "path": "engine/assets/cwritelite/adventure/scene-rainforest.webp",
        "desc": "Lush tropical jungle and mysterious emerald rainforest canopy",
    },
    "polar": {
        "path": "engine/assets/cwritelite/adventure/scene-polar.webp",
        "desc": "Snowy arctic icebergs, aurora sky, and polar expedition",
    },
    "museum": {
        "path": "engine/assets/cwritelite/adventure/scene-museum.webp",
        "desc": "Grand natural history museum gallery with fossils, globe, and exhibition hall",
    },
    "wetlands": {
        "path": "engine/assets/cwritelite/adventure/scene-wetlands.webp",
        "desc": "Peaceful riverside wetlands, misty watertown, reeds, and water reflections",
    },
    "winter": {
        "path": "engine/assets/cwritelite/adventure/scene-winter.webp",
        "desc": "Quiet snow-covered village, winter courtyard, and nostalgic cold season",
    },
    "village": {
        "path": "engine/assets/cwritelite/student-village/scene.webp",
        "desc": "Warm storybook town square, village cottages, and friendly neighborhood",
    },
    "writing_room": {
        "path": "engine/assets/cwritelite/student-village/writing.webp",
        "desc": "Cozy storybook writing study room with wooden desk and warm indoor light",
    },
    "village_bookshelf": {
        "path": "engine/assets/cwritelite/student-village/bookshelf.webp",
        "desc": "Cozy reading nook and tall storybook bookshelf interior",
    },
    "village_garden": {
        "path": "engine/assets/cwritelite/student-village/garden.webp",
        "desc": "Blooming cottage flower garden and sunlit neighborhood backyard",
    },
    "farm_home": {
        "path": "engine/assets/cwritelite/farm-home-background.webp",
        "desc": "Warm countryside farm cottage yard with golden fields and homey charm",
    },
    "lumina_library": {
        "path": "engine/assets/cwritelite/farm-lumina-library.webp",
        "desc": "Enchanted sunlit wooden library filled with glowing books and study tables",
    },
    "forest": {
        "path": "engine/assets/cwritelite/storybook-forest.webp",
        "desc": "Enchanted fairy-tale woodland path and sun-dappled magical forest",
    },
    "park": {
        "path": "engine/assets/cwritelite/examples/park.webp",
        "desc": "Sunny public park, playground benches, and cheerful outdoor afternoon",
    },
    "future_space": {
        "path": "engine/assets/cwritelite/examples/space.webp",
        "desc": "Futuristic sci-fi planet vista, glowing skyline, or starship horizon",
    },
    "maze_seaside": {
        "path": "engine/assets/cwritelite/idea-playground/game-scenes/maze-seaside.webp",
        "desc": "Playful seaside boardwalk maze by sparkling ocean water",
    },
    "maze_garden": {
        "path": "engine/assets/cwritelite/idea-playground/game-scenes/maze-garden.webp",
        "desc": "Whimsical hedge-garden labyrinth with colorful blooms",
    },
    "maze_lantern": {
        "path": "engine/assets/cwritelite/idea-playground/game-scenes/maze-lantern.webp",
        "desc": "Glowing evening lantern courtyard and warm festival pathways",
    },
    "maze_stars": {
        "path": "engine/assets/cwritelite/idea-playground/game-scenes/maze-stars.webp",
        "desc": "Starlit celestial dreamscape pathway among constellations",
    },
    "bubble_grotto": {
        "path": "engine/assets/cwritelite/idea-playground/game-scenes/bubble-grotto.webp",
        "desc": "Underwater crystal bubble grotto with glowing coral and playful sea light",
    },
    "river_crossing": {
        "path": "engine/assets/cwritelite/idea-playground/game-scenes/river-crossing.webp",
        "desc": "Scenic stepping-stone river crossing between grassy banks",
    },
    "star_rescue": {
        "path": "engine/assets/cwritelite/idea-playground/game-scenes/star-rescue.webp",
        "desc": "Cosmic star-rescue launchpad and glowing night sky adventure",
    },
}


@lru_cache(maxsize=1)
def load_style_catalog() -> dict[str, Any]:
    return json.loads(STYLES_CATALOG_PATH.read_text(encoding="utf-8"))


def get_style_map() -> dict[str, dict[str, Any]]:
    return {s["id"]: s for s in load_style_catalog()["styles"]}


def get_style_ids() -> tuple[str, ...]:
    return tuple(s["id"] for s in load_style_catalog()["styles"])


def get_capabilities_manifest() -> dict[str, Any]:
    """Return full 6-axis combinatorial film-direction capability manifest for GET /capabilities."""
    return {
        "version": 2,
        "service": "cwrite-theater-worker",
        "axes": {
            "art_styles": {
                "count": len(get_style_ids()),
                "items": list(get_style_ids()),
            },
            "shot_types": {
                "count": len(ALLOWLIST_SHOT_TYPES),
                "per_scene_and_cue": True,
                "items": list(ALLOWLIST_SHOT_TYPES),
            },
            "character_acting": {
                "motions": list(ALLOWLIST_MOTION_PRESETS),
                "emotions": list(ALLOWLIST_EMOTIONS),
                "emotes": list(ALLOWLIST_EMOTES),
            },
            "lighting_and_fx": {
                "lighting": list(ALLOWLIST_LIGHTING),
                "fx": list(ALLOWLIST_FX),
            },
            "backdrops": {
                "procedural_count": len(PROCEDURAL_SCENES),
                "procedural": list(PROCEDURAL_SCENES.keys()),
                "bundled_count": len(FALLBACK_SCENES),
                "bundled": list(FALLBACK_SCENES.keys()),
            },
            "audio_and_editorial": {
                "subtitle_modes": list(ALLOWLIST_SUBTITLE_MODES),
                "transitions": list(ALLOWLIST_TRANSITIONS),
                "bgm_styles": list(ALLOWLIST_BGM_STYLES),
                "bgm_arcs": list(ALLOWLIST_BGM_ARCS),
                "sfx": list(ALLOWLIST_SFX),
            },
        },
    }


def ensure_runtime_dirs() -> None:
    for d in (DATA_DIR, CACHE_DIR, CACHE_DIR / "cutouts", CACHE_DIR / "downloads", JOBS_DIR, PREVIEWS_DIR):
        d.mkdir(parents=True, exist_ok=True)
