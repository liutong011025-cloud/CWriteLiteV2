"""Comprehensive automated unit & integration test suite for CWriteLite Scheme C Theater Service v2."""
from __future__ import annotations

import base64
import http.server
import io
import json
import math
import os
import pathlib
import re
import socketserver
import tempfile
import threading
import time
import unittest
import wave
from typing import Any

import httpx
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from pydantic import ValidationError

from service.audio_mixer import _apply_multi_act_bgm_arc, deduplicate_credits_cast
from service.config import (
    ALLOWLIST_BGM_ARCS,
    ALLOWLIST_BGM_STYLES,
    ALLOWLIST_EMOTES,
    ALLOWLIST_EMOTIONS,
    ALLOWLIST_FX,
    ALLOWLIST_LIGHTING,
    ALLOWLIST_MOTION_PRESETS,
    ALLOWLIST_SHOT_TYPES,
    ALLOWLIST_SUBTITLE_MODES,
    ALLOWLIST_TRANSITIONS,
    FALLBACK_SCENES,
    PROCEDURAL_SCENES,
    QUALITY_PRESETS,
    SERVICE_ROOT,
    get_capabilities_manifest,
    get_style_ids,
    load_style_catalog,
)
from service.director import _auto_repair_shot_diversity, _build_system_prompt, deterministic_fallback_director
from service.renderer import _open_stage_page, start_asset_server
from service.schemas import (
    ActorActingPlan,
    ActorPlacementPlan,
    CuePlan,
    JobSubmitRequest,
    PropPlan,
    ScenePlan,
    StoryboardPlan,
    StoryInput,
    VoiceRolePlan,
    collect_distinct_shot_types,
    validate_and_normalize_plan,
    validate_plan_against_assets,
    validate_shot_diversity,
)
from service.server import TheaterWorkerApp, create_worker_server
from service.svg_sanitizer import sanitize_svg
from service.tts_providers import MiMoTTSProvider, TTSClipRequest, read_wav_mono_float32, strip_mimo_tags


def _make_padded_sine_wav_bytes(sr: int = 24000, tone_sec: float = 0.45, pad_sec: float = 0.35) -> bytes:
    """Create a valid 16-bit PCM WAV with leading/trailing silence + 440Hz tone."""
    pad = np.zeros(int(pad_sec * sr), dtype=np.float32)
    t = np.arange(int(tone_sec * sr), dtype=np.float32) / sr
    tone = 0.35 * np.sin(2.0 * math.pi * 440.0 * t).astype(np.float32)
    sig = np.concatenate([pad, tone, pad])
    pcm = (np.clip(sig, -1.0, 1.0) * 32767.0).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


class _ThreadedMockServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


class TestSixAxisRegistry(unittest.TestCase):
    def test_all_10_style_presets_loaded_and_valid(self) -> None:
        cat = load_style_catalog()
        styles = cat["styles"]
        self.assertEqual(len(styles), 10)
        expected_ids = {
            "watercolor_storybook",
            "nostalgic_cinema",
            "scifi_holo",
            "comic_pop",
            "ink_poetic",
            "campus_bright",
            "mystery_noir",
            "magic_fantasy",
            "retro_pixel_arcade",
            "stage_puppet_theater",
        }
        self.assertEqual(set(get_style_ids()), expected_ids)
        for s in styles:
            self.assertIn(s["default_transition"], ALLOWLIST_TRANSITIONS)
            self.assertIn(s["bgm_style"], ALLOWLIST_BGM_STYLES)
            self.assertTrue(len(s["default_fx"]) >= 1)
            for fx in s["default_fx"]:
                self.assertIn(fx, ALLOWLIST_FX)
            self.assertNotIn("name_zh", s)
            self.assertTrue(s["name_en"] and s["tagline"])

    def test_pure_english_no_cjk_in_codebase(self) -> None:
        cjk_re = re.compile(r"[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]")
        skip_dirs = {"cache", "jobs", "previews", "__pycache__", "data", ".git", "node_modules"}
        offenders: list[str] = []
        for path in sorted(SERVICE_ROOT.rglob("*")):
            if any(part in skip_dirs for part in path.relative_to(SERVICE_ROOT).parts):
                continue
            if not path.is_file():
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue
            for line_no, line in enumerate(text.splitlines(), start=1):
                if cjk_re.search(line):
                    offenders.append(f"{path.relative_to(SERVICE_ROOT)}:L{line_no}: {line.strip()[:80]}")
        self.assertEqual(offenders, [], f"Unexpected CJK characters found in codebase: {offenders}")

        sys_prompt = _build_system_prompt(None)
        self.assertIn("PURE ENGLISH ONLY", sys_prompt)
        self.assertIsNone(cjk_re.search(sys_prompt))

    def test_all_6_combinatorial_axes_and_assets_exist_on_disk(self) -> None:
        self.assertEqual(len(ALLOWLIST_SHOT_TYPES), 8)
        self.assertEqual(len(ALLOWLIST_MOTION_PRESETS), 5)
        self.assertEqual(len(ALLOWLIST_EMOTIONS), 10)
        self.assertEqual(len(ALLOWLIST_EMOTES), 9)
        self.assertEqual(len(ALLOWLIST_LIGHTING), 8)
        self.assertGreaterEqual(len(ALLOWLIST_FX), 18)
        self.assertGreaterEqual(len(ALLOWLIST_TRANSITIONS), 8)
        self.assertEqual(len(ALLOWLIST_BGM_ARCS), 6)
        self.assertIn("auto_smart", ALLOWLIST_SUBTITLE_MODES)
        self.assertEqual(len(PROCEDURAL_SCENES), 8)
        self.assertGreaterEqual(len(FALLBACK_SCENES), 20)
        for key, meta in FALLBACK_SCENES.items():
            full = SERVICE_ROOT / meta["path"]
            self.assertTrue(full.exists(), f"Missing bundled scene asset for '{key}': {full}")
        cap = get_capabilities_manifest()
        self.assertEqual(cap["version"], 2)
        self.assertEqual(cap["axes"]["shot_types"]["count"], 8)
        self.assertEqual(cap["axes"]["backdrops"]["procedural_count"], 8)


class TestStoryboardValidationAndAntiTemplate(unittest.TestCase):
    def _sample_valid_plan(self, diverse: bool = True) -> dict[str, Any]:
        shots = ["establishing_wide", "speaker_closeup", "prop_insert_closeup"] if diverse else ["two_shot_stage"] * 3
        bgs = ["proc:cozy_bedroom_dim", "proc:sunlit_bedroom_window", "fallback:future_space"]
        lights = ["dim_indoor", "morning_gold", "neon_cyber"]
        arcs = ["calm_intro", "warm_bloom", "celebration"]
        return {
            "style_id": "scifi_holo",
            "style_rationale": "Futuristic robot city matches holographic HUD speech cards and scanlines.",
            "title": "Test Story",
            "author": "student1",
            "bgm_style": "scifi_synth",
            "title_bg": "proc:sunlit_bedroom_window",
            "subtitle_mode": "auto_smart",
            "voices": {
                "narrator": {"voice_preset": "Chloe", "instruct": "Warm narrator."},
                "hero": {"voice_preset": "Milo", "instruct": "Curious boy."},
            },
            "scenes": [
                {
                    "id": f"s{i}",
                    "name": f"Scene {i}",
                    "bg": bgs[i - 1],
                    "shot_type": shots[i - 1],
                    "lighting": lights[i - 1],
                    "bgm_arc": arcs[i - 1],
                    "transition": "page_turn" if i == 2 else "glitch_cut",
                    "fx": ["holo_scanlines", "sunbeams_angled"],
                    "actors": [
                        {
                            "actorId": "char_1",
                            "x": 5,
                            "y": 120,
                            "h": 900,
                            "from_x": 10,
                            "to_x": 34,
                            "motion": "enter_walk",
                            "emotion": "curious_lean",
                            "emote": "bulb",
                        }
                    ],
                    "props": [],
                    "cues": [
                        {
                            "id": f"s{i}_c1",
                            "kind": "dialogue",
                            "role": "hero",
                            "actorId": "char_1",
                            "shot_type": "over_shoulder_focus" if (diverse and i == 2) else None,
                            "acting": {"emotion": "excited_hop", "emote": "sparkle", "motion": "step_closer"},
                            "spoken_text": "Hello future! no blood, no wound, no scar.",
                            "subtitle": "Hero: Hello future!",
                            "bubble": "Hello future!",
                        }
                    ],
                }
                for i in range(1, 4)
            ],
        }

    def test_valid_v2_plan_clamps_coords_and_accepts_all_proc_scenes(self) -> None:
        plan = StoryboardPlan.model_validate(self._sample_valid_plan(diverse=True))
        act = plan.scenes[0].actors[0]
        self.assertEqual(act.x, 12.0)
        self.assertEqual(act.y, 94.0)
        self.assertEqual(act.h, 480.0)
        self.assertEqual(act.motion, "enter_walk")
        self.assertEqual(act.emote, "bulb")
        self.assertNotIn("no blood", plan.scenes[0].cues[0].spoken_text.lower())
        validate_plan_against_assets(plan, {"char_1"}, set(), set(), require_shot_diversity=True)
        self.assertGreaterEqual(len(collect_distinct_shot_types(plan)), 3)

    def test_anti_template_validator_rejects_monotonous_and_auto_repairs(self) -> None:
        monotonous = StoryboardPlan.model_validate(self._sample_valid_plan(diverse=False))
        with self.assertRaises(ValueError):
            validate_shot_diversity(monotonous)
        with self.assertRaises(ValueError):
            validate_plan_against_assets(monotonous, {"char_1"}, set(), set(), require_shot_diversity=True)

        repaired = _auto_repair_shot_diversity(monotonous)
        validate_shot_diversity(repaired)
        self.assertGreaterEqual(len(collect_distinct_shot_types(repaired)), 3)

    def test_fallback_director_chooses_procedural_bedroom_and_diverse_shots(self) -> None:
        story = StoryInput(
            storyId="st_bed",
            title="A Bedroom Discovery",
            username="student",
            sections=[
                "Boy A looks at a thick red sweater in a dim bedroom. It is too dark here.",
                "They move the sweaters to the bright sunny bedroom window.",
                "Now sunlight shines on the knitted stitches and solves their puzzle!",
            ],
            characters=[
                {"id": "c1", "name": "Johnny", "species": "Boy"},
                {"id": "c2", "name": "Akui", "species": "Boy"},
            ],
        )
        plan = deterministic_fallback_director(story)
        validate_shot_diversity(plan)
        bgs = [s.bg for s in plan.scenes]
        self.assertTrue(any(bg.startswith("proc:") for bg in bgs), f"Expected proc:* bedroom bg, got {bgs}")
        self.assertNotIn("fallback:museum", bgs)
        self.assertEqual(plan.subtitle_mode, "auto_smart")

    def test_rejects_invalid_enums_and_asset_refs(self) -> None:
        bad_style = self._sample_valid_plan()
        bad_style["style_id"] = "nonexistent_style"
        with self.assertRaises(ValidationError):
            StoryboardPlan.model_validate(bad_style)

        bad_shot = self._sample_valid_plan()
        bad_shot["scenes"][0]["shot_type"] = "drone_orbit_360"
        with self.assertRaises(ValidationError):
            StoryboardPlan.model_validate(bad_shot)

        bad_light = self._sample_valid_plan()
        bad_light["scenes"][0]["lighting"] = "infrared_vision"
        with self.assertRaises(ValidationError):
            StoryboardPlan.model_validate(bad_light)

        bad_fx = self._sample_valid_plan()
        bad_fx["scenes"][0]["fx"] = ["eval_evil_fx"]
        with self.assertRaises(ValidationError):
            StoryboardPlan.model_validate(bad_fx)

        bad_tr = self._sample_valid_plan()
        bad_tr["scenes"][0]["transition"] = "explode_3d"
        with self.assertRaises(ValidationError):
            StoryboardPlan.model_validate(bad_tr)

        bad_voice = self._sample_valid_plan()
        bad_voice["voices"]["hero"]["voice_preset"] = "UnknownSpeaker"
        with self.assertRaises(ValidationError):
            StoryboardPlan.model_validate(bad_voice)

        plan = StoryboardPlan.model_validate(self._sample_valid_plan())
        with self.assertRaises(ValueError):
            validate_plan_against_assets(plan, {"char_other"}, set(), set())
        bad_bg_plan = self._sample_valid_plan()
        bad_bg_plan["scenes"][0]["bg"] = "/etc/passwd"
        plan2 = StoryboardPlan.model_validate(bad_bg_plan)
        with self.assertRaises(ValueError):
            validate_plan_against_assets(plan2, {"char_1"}, set(), set())

    def test_editing_flow_guardrails_prevent_panel_contradiction_and_cold_cutaway(self) -> None:
        raw = {
            "style_id": "campus_bright",
            "style_rationale": "Testing editing flow guardrails on multi-scene plans.",
            "title": "Editing Flow Test",
            "author": "tester",
            "bgm_style": "campus_acoustic",
            "title_bg": "proc:cozy_bedroom_dim",
            "subtitle_mode": "auto_smart",
            "voices": {
                "narrator": {"voice_preset": "Chloe", "instruct": "Warm."},
                "a": {"voice_preset": "Milo", "instruct": "Friendly."},
                "b": {"voice_preset": "Aiden", "instruct": "Calm."},
            },
            "scenes": [
                {
                    # Cold-open on prop_insert_closeup -> must shift to Cue 2 and establish first on Cue 1
                    "id": "s1",
                    "name": "Scene 1",
                    "bg": "proc:cozy_bedroom_dim",
                    "shot_type": "prop_insert_closeup",
                    "lighting": "dim_indoor",
                    "bgm_arc": "calm_intro",
                    "transition": "crossfade",
                    "fx": ["dust_motes"],
                    "actors": [
                        {"actorId": "c1", "x": 30, "y": 87},
                        {"actorId": "c2", "x": 70, "y": 87, "flipped": True},
                    ],
                    "props": [
                        {
                            "kind": "svg",
                            "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='35' fill='#ef4444'/></svg>",
                            "caption": "Red Yarn",
                        }
                    ],
                    "cues": [
                        {
                            "id": "s1_c1",
                            "kind": "dialogue",
                            "role": "a",
                            "actorId": "c1",
                            "shot_type": "prop_insert_closeup",
                            "spoken_text": "Look at this sweater in our bedroom.",
                            "subtitle": "A: Look at this sweater in our bedroom.",
                            "bubble": "Look at this sweater in our bedroom.",
                        },
                        {
                            "id": "s1_c2",
                            "kind": "dialogue",
                            "role": "a",
                            "actorId": "c1",
                            "shot_type": "speaker_closeup",
                            "spoken_text": "These knitted loops are super thick!",
                            "subtitle": "A: These knitted loops are super thick!",
                            "bubble": "These knitted loops are super thick!",
                        },
                    ],
                },
                {
                    # Contradictory comic_panel_grid overwhelmingly overridden by standard shots -> normalize scene.shot_type
                    # Plus same-speaker whipsaw speaker_closeup -> over_shoulder_focus -> must hold earlier framing
                    "id": "s2",
                    "name": "Scene 2",
                    "bg": "proc:sunlit_bedroom_window",
                    "shot_type": "comic_panel_grid",
                    "lighting": "morning_gold",
                    "bgm_arc": "curious_build",
                    "transition": "page_turn",
                    "fx": ["sunbeams_angled"],
                    "actors": [
                        {"actorId": "c1", "x": 30, "y": 87},
                        {"actorId": "c2", "x": 70, "y": 87, "flipped": True},
                    ],
                    "cues": [
                        {
                            "id": "s2_c1",
                            "kind": "narration",
                            "role": "narrator",
                            "shot_type": "two_shot_stage",
                            "spoken_text": "Sunlight pours across the desk.",
                            "subtitle": "Sunlight pours across the desk.",
                        },
                        {
                            "id": "s2_c2",
                            "kind": "dialogue",
                            "role": "b",
                            "actorId": "c2",
                            "shot_type": "speaker_closeup",
                            "spoken_text": "Now we can see every stitch clearly!",
                            "subtitle": "B: Now we can see every stitch clearly!",
                            "bubble": "Now we can see every stitch clearly!",
                        },
                        {
                            "id": "s2_c3",
                            "kind": "dialogue",
                            "role": "b",
                            "actorId": "c2",
                            "shot_type": "over_shoulder_focus",
                            "spoken_text": "Look how the loose wool traps warm air.",
                            "subtitle": "B: Look how the loose wool traps warm air.",
                            "bubble": "Look how the loose wool traps warm air.",
                        },
                    ],
                },
                {
                    # Unified split_diptych with a single stray override -> align all cues cleanly inside split_diptych
                    "id": "s3",
                    "name": "Scene 3",
                    "bg": "proc:cozy_bedroom_dim",
                    "split_bg": "proc:sunlit_bedroom_window",
                    "shot_type": "split_diptych",
                    "lighting": "dim_indoor",
                    "split_lighting": "morning_gold",
                    "bgm_arc": "warm_bloom",
                    "transition": "crossfade",
                    "fx": ["dust_motes"],
                    "actors": [
                        {"actorId": "c1", "x": 30, "y": 87},
                        {"actorId": "c2", "x": 70, "y": 87, "flipped": True},
                    ],
                    "cues": [
                        {
                            "id": "s3_c1",
                            "kind": "dialogue",
                            "role": "a",
                            "actorId": "c1",
                            "shot_type": None,
                            "spoken_text": "Dim light hides the tiny details.",
                            "subtitle": "A: Dim light hides the tiny details.",
                            "bubble": "Dim light hides the tiny details.",
                        },
                        {
                            "id": "s3_c2",
                            "kind": "dialogue",
                            "role": "b",
                            "actorId": "c2",
                            "shot_type": "speaker_closeup",
                            "spoken_text": "Bright daylight reveals everything!",
                            "subtitle": "B: Bright daylight reveals everything!",
                            "bubble": "Bright daylight reveals everything!",
                        },
                        {
                            "id": "s3_c3",
                            "kind": "narration",
                            "role": "narrator",
                            "shot_type": None,
                            "spoken_text": "Both friends smile at their discovery.",
                            "subtitle": "Both friends smile at their discovery.",
                        },
                    ],
                },
            ],
        }
        plan = StoryboardPlan.model_validate(raw)
        norm = validate_and_normalize_plan(plan)

        # Scene 1 opened on establishing_wide and shifted prop_insert_closeup to Cue 2
        self.assertEqual(norm.scenes[0].shot_type, "establishing_wide")
        self.assertEqual(norm.scenes[0].cues[0].shot_type or norm.scenes[0].shot_type, "establishing_wide")
        self.assertEqual(norm.scenes[0].cues[1].shot_type, "prop_insert_closeup")

        # Scene 2 normalized contradictory comic_panel_grid -> two_shot_stage, and prevented same-speaker whipsaw
        self.assertEqual(norm.scenes[1].shot_type, "two_shot_stage")
        c2_eff = norm.scenes[1].cues[1].shot_type or norm.scenes[1].shot_type
        c3_eff = norm.scenes[1].cues[2].shot_type or norm.scenes[1].shot_type
        self.assertEqual(c2_eff, "speaker_closeup")
        self.assertEqual(c3_eff, "speaker_closeup")

        # Scene 3 kept unified split_diptych across all cues
        self.assertEqual(norm.scenes[2].shot_type, "split_diptych")
        for c in norm.scenes[2].cues:
            self.assertIsNone(c.shot_type)

        # Anti-template >= 3 distinct shot_types preserved
        validate_shot_diversity(norm)
        self.assertGreaterEqual(len(collect_distinct_shot_types(norm)), 3)

        # Also verify 720p30 is the default quality preset while preserving 720p24 and 1080p30
        self.assertIn("720p30", QUALITY_PRESETS)
        self.assertEqual(QUALITY_PRESETS["720p30"]["fps"], 30)
        req_default = JobSubmitRequest(
            storyId="s",
            revisionHash="rev_1234",
            story=StoryInput(storyId="s", title="T"),
        )
        self.assertEqual(req_default.quality, "720p30")


class TestCreditsDeduplicationAndAudioArc(unittest.TestCase):
    def test_credits_dedup_keeps_primary_scene_cast_once_per_name(self) -> None:
        plan = StoryboardPlan.model_validate(
            {
                "style_id": "scifi_holo",
                "style_rationale": "Sci-fi planet with robot city.",
                "title": "Unexpected Meeting",
                "author": "student_author",
                "bgm_style": "scifi_synth",
                "title_bg": "fallback:future_space",
                "voices": {"n": {"voice_preset": "Chloe", "instruct": "Warm."}},
                "scenes": [
                    {
                        "id": f"s{i}",
                        "name": f"Scene {i}",
                        "bg": "fallback:future_space",
                        "shot_type": ["establishing_wide", "speaker_closeup", "over_shoulder_focus"][i - 1],
                        "actors": [
                            {"actorId": "drama_kael", "x": 30, "y": 87},
                            {"actorId": "drama_ethan", "x": 70, "y": 87},
                        ],
                        "cues": [
                            {
                                "id": f"s{i}_c1",
                                "kind": "narration",
                                "role": "n",
                                "spoken_text": "Hello robot world.",
                                "subtitle": "Hello robot world.",
                            }
                        ],
                    }
                    for i in range(1, 4)
                ],
            }
        )
        resolved_actors = {
            "story_ethan": {"id": "story_ethan", "name": "Ethan", "cutout": "cache/cutouts/story_ethan.png"},
            "story_kael": {"id": "story_kael", "name": "Kael", "cutout": "cache/cutouts/story_kael.png"},
            "drama_kael": {"id": "drama_kael", "name": "kael", "cutout": "cache/cutouts/drama_kael.png"},
            "drama_ethan": {"id": "drama_ethan", "name": "Ethan", "cutout": "cache/cutouts/drama_ethan.png"},
        }
        cast = deduplicate_credits_cast(plan, resolved_actors)
        self.assertEqual(len(cast), 2)
        self.assertEqual([c["cutout"] for c in cast], ["cache/cutouts/drama_kael.png", "cache/cutouts/drama_ethan.png"])

    def test_multi_act_bgm_arc_modulates_dynamics(self) -> None:
        sr = 48000
        t = np.arange(sr * 6, dtype=np.float32) / sr
        tone = 0.2 * np.sin(2.0 * math.pi * 440.0 * t)
        bgm = np.stack([tone, tone], axis=1).astype(np.float32)
        scenes_tl = [
            {"start": 0.0, "end": 3.0, "bgmArc": "silence_beat"},
            {"start": 3.0, "end": 6.0, "bgmArc": "celebration"},
        ]
        shaped = _apply_multi_act_bgm_arc(bgm, scenes_tl)
        rms_quiet = float(np.sqrt(np.mean(shaped[sr // 2 : sr * 2] ** 2)))
        rms_loud = float(np.sqrt(np.mean(shaped[sr * 4 : sr * 5] ** 2)))
        self.assertGreater(rms_loud, rms_quiet * 3.0)


class TestBrowserEngineV2(unittest.TestCase):
    def test_all_8_proc_scenes_and_auto_smart_non_redundant_subtitles(self) -> None:
        srv, port = start_asset_server(SERVICE_ROOT)
        try:
            with sync_playwright() as p:
                browser, page = _open_stage_page(p, port, "", 640, 360)
                proc_keys = page.evaluate("window.TheaterProceduralScenes.SCENE_KEYS")
                self.assertEqual(set(proc_keys), set(PROCEDURAL_SCENES.keys()))

                # Render all 8 procedural scenes & verify auto_smart hides subtitle during bubble
                for idx, pk in enumerate(PROCEDURAL_SCENES.keys()):
                    tl = {
                        "version": 2,
                        "styleId": "campus_bright",
                        "subtitleMode": "auto_smart",
                        "title": "Test",
                        "author": "Tester",
                        "titleBg": f"proc:{pk}",
                        "totalDuration": 12.0,
                        "titleAct": {"start": 0.0, "end": 0.5},
                        "creditsAct": {"start": 10.0, "end": 12.0},
                        "scenes": [
                            {
                                "id": "s1",
                                "name": pk,
                                "bg": f"proc:{pk}",
                                "shotType": ALLOWLIST_SHOT_TYPES[idx % len(ALLOWLIST_SHOT_TYPES)],
                                "lighting": ALLOWLIST_LIGHTING[idx % len(ALLOWLIST_LIGHTING)],
                                "fx": ["sunbeams_angled"],
                                "actors": [],
                                "props": [],
                                "start": 0.5,
                                "end": 10.0,
                            }
                        ],
                        "cues": [
                            {
                                "id": "c1",
                                "sceneId": "s1",
                                "kind": "dialogue",
                                "role": "a",
                                "actorId": None,
                                "speakerName": "Johnny",
                                "bubble": "Look at the stitches!",
                                "subtitle": "Johnny: Look at the stitches!",
                                "start": 1.0,
                                "end": 5.0,
                            },
                            {
                                "id": "c2",
                                "sceneId": "s1",
                                "kind": "narration",
                                "role": "n",
                                "actorId": None,
                                "bubble": None,
                                "subtitle": "Warm sunlight fills the room.",
                                "start": 5.5,
                                "end": 9.0,
                            },
                        ],
                    }
                    page.evaluate("(tl) => window.loadTimeline(tl)", tl)
                    page.evaluate("window.render(2.5)")
                    if idx == 1:  # two_shot_stage: dialogue bubble shown -> bottom subtitle MUST be hidden!
                        sub_op = float(page.evaluate("getComputedStyle(document.getElementById('subtitle-pill')).opacity"))
                        self.assertEqual(sub_op, 0.0)
                        # Switch to narration cue -> bottom subtitle MUST be visible!
                        page.evaluate("window.render(7.0)")
                        nar_op = float(page.evaluate("getComputedStyle(document.getElementById('subtitle-pill')).opacity"))
                        self.assertGreater(nar_op, 0.8)
                        # Verify subtitle_mode='always' shows bottom subtitle on dialogue too
                        tl_always = dict(tl, subtitleMode="always")
                        page.evaluate("(tl) => window.loadTimeline(tl)", tl_always)
                        page.evaluate("window.render(2.5)")
                        always_op = float(page.evaluate("getComputedStyle(document.getElementById('subtitle-pill')).opacity"))
                        self.assertGreater(always_op, 0.8)
                browser.close()
        finally:
            srv.shutdown()

    def test_browser_cue_gap_holds_shot_without_snapback_and_smooth_transitions(self) -> None:
        """Verify visualCue holds shots through cue pauses/tail-hold, smooth transitions, and living Credits."""
        srv, port = start_asset_server(SERVICE_ROOT)
        try:
            with sync_playwright() as p:
                browser, page = _open_stage_page(p, port, "", 640, 360)

                def grab_rgb(t_val: float) -> tuple[np.ndarray, dict[str, Any]]:
                    page.evaluate(f"window.render({t_val:.6f})")
                    state = page.evaluate("window.__LAST_RENDER_STATE__")
                    raw_png = page.screenshot(type="png", clip={"x": 0, "y": 0, "width": 640, "height": 360})
                    arr = np.asarray(Image.open(io.BytesIO(raw_png)).convert("RGB"), dtype=np.float32)
                    return arr, state

                def mad(a: np.ndarray, b: np.ndarray) -> float:
                    return float(np.mean(np.abs(a - b)))

                tl = {
                    "version": 2,
                    "styleId": "scifi_holo",
                    "subtitleMode": "auto_smart",
                    "title": "Smooth Cinema Test",
                    "author": "Tester",
                    "titleBg": "proc:cozy_bedroom_dim",
                    "totalDuration": 24.0,
                    "titleAct": {"start": 0.0, "end": 3.0},
                    "creditsAct": {"start": 20.0, "end": 24.0},
                    "scenes": [
                        {
                            "id": "s1",
                            "name": "Scene 1 · Dim Room",
                            "bg": "proc:cozy_bedroom_dim",
                            "shotType": "establishing_wide",
                            "lighting": "dim_indoor",
                            "transition": "crossfade",
                            "fx": ["dust_motes"],
                            "kenBurns": {"z0": 1.02, "z1": 1.06, "x0": -6, "x1": 6, "y0": 0, "y1": 0},
                            "actors": [],
                            "props": [],
                            "start": 3.0,
                            "end": 9.0,
                        },
                        {
                            "id": "s2",
                            "name": "Scene 2 · Sunlit Window",
                            "bg": "proc:sunlit_bedroom_window",
                            "shotType": "two_shot_stage",
                            "lighting": "morning_gold",
                            "transition": "crossfade",
                            "fx": ["sunbeams_angled"],
                            "kenBurns": {"z0": 1.02, "z1": 1.06, "x0": 6, "x1": -6, "y0": 0, "y1": 0},
                            "actors": [],
                            "props": [],
                            "start": 9.0,
                            "end": 14.0,
                        },
                        {
                            "id": "s3",
                            "name": "Scene 3 · Rainy Street",
                            "bg": "proc:rainy_city_street",
                            "shotType": "two_shot_stage",
                            "lighting": "twilight_violet",
                            "transition": "page_turn",
                            "fx": ["rain_streaks"],
                            "kenBurns": {"z0": 1.02, "z1": 1.06, "x0": -4, "x1": 4, "y0": 0, "y1": 0},
                            "actors": [],
                            "props": [],
                            "start": 14.0,
                            "end": 17.0,
                        },
                        {
                            "id": "s4",
                            "name": "Scene 4 · Starry Epilogue",
                            "bg": "proc:starry_rooftop",
                            "shotType": "two_shot_stage",
                            "lighting": "midnight_blue",
                            "transition": "glitch_cut",
                            "fx": ["fireflies"],
                            "kenBurns": {"z0": 1.02, "z1": 1.06, "x0": 0, "x1": 0, "y0": 0, "y1": 0},
                            "actors": [],
                            "props": [],
                            "start": 17.0,
                            "end": 20.0,
                        },
                    ],
                    "cues": [
                        {
                            "id": "s1_c1",
                            "sceneId": "s1",
                            "kind": "narration",
                            "role": "n",
                            "actorId": None,
                            "shotType": "establishing_wide",
                            "subtitle": "A dim bedroom before sunrise.",
                            "bubble": None,
                            "start": 3.6,
                            "end": 5.2,
                        },
                        {
                            "id": "s1_c2",
                            "sceneId": "s1",
                            "kind": "dialogue",
                            "role": "a",
                            "actorId": None,
                            "shotType": "speaker_closeup",
                            "lighting": "golden_hour",
                            "speakerName": "Hero",
                            "bubble": "Wait—let us look closer!",
                            "subtitle": "Hero: Wait—let us look closer!",
                            "start": 5.66,
                            "end": 7.6,
                        },
                        {
                            "id": "s2_c1",
                            "sceneId": "s2",
                            "kind": "narration",
                            "role": "n",
                            "actorId": None,
                            "shotType": "prop_insert_closeup",
                            "subtitle": "Sunlight reveals every thread.",
                            "bubble": None,
                            "start": 9.8,
                            "end": 12.8,
                        },
                        {
                            "id": "s3_c1",
                            "sceneId": "s3",
                            "kind": "narration",
                            "role": "n",
                            "actorId": None,
                            "subtitle": "Evening rain shimmers on the street.",
                            "bubble": None,
                            "start": 14.6,
                            "end": 16.0,
                        },
                        {
                            "id": "s4_c1",
                            "sceneId": "s4",
                            "kind": "narration",
                            "role": "n",
                            "actorId": None,
                            "shotType": "poetic_intertitle",
                            "subtitle": "Light finds those who look closely.",
                            "bubble": None,
                            "start": 17.6,
                            "end": 19.0,
                        },
                    ],
                }
                page.evaluate("(tl) => window.loadTimeline(tl)", tl)

                # 1. Verify cue gap (5.20..5.66) holds s1_c1 shotType AND tail-hold (7.60..9.00) holds s1_c2 shotType (zero snapback!)
                f_during_c2, st_c2 = grab_rgb(7.20)
                f_tail_hold, st_tail = grab_rgb(8.10)
                self.assertEqual(st_c2["shotType"], "speaker_closeup")
                self.assertEqual(st_c2["lightingId"], "golden_hour")
                self.assertEqual(st_tail["shotType"], "speaker_closeup")
                self.assertEqual(st_tail["lightingId"], "golden_hour")
                self.assertEqual(st_tail["visualCueId"], "s1_c2")
                self.assertIsNone(st_tail["activeCueId"])
                # Zero A-B-A snapback jump between active cue end (bubble faded) and tail-hold
                f_tail_a, _ = grab_rgb(7.80)
                f_tail_b, _ = grab_rgb(7.833)
                self.assertLess(mad(f_tail_a, f_tail_b), 2.5, "Unexpected pixel spike during tail hold")

                # 2. Verify Title -> Scene 1 dissolve has no hard cut at t = 3.0s
                f_pre_title, _ = grab_rgb(2.967)
                f_post_title, st_s1 = grab_rgb(3.000)
                self.assertEqual(st_s1["phase"], "scene")
                self.assertLess(mad(f_pre_title, f_post_title), 4.0, "Hard cut detected at Title -> Scene 1 boundary")

                # 3. Verify true optical crossfade at t = 9.0s has zero hard-cut spike (smooth dissolve slope)
                f_xf_prev, _ = grab_rgb(8.933)
                f_xf_pre, _ = grab_rgb(8.967)
                f_xf_post, _ = grab_rgb(9.000)
                f_xf_next, _ = grab_rgb(9.033)
                m_before = mad(f_xf_prev, f_xf_pre)
                m_cross = mad(f_xf_pre, f_xf_post)
                m_after = mad(f_xf_post, f_xf_next)
                self.assertLess(m_cross, 8.0, f"Hard cut detected across crossfade boundary (MAD={m_cross:.2f})")
                self.assertLess(
                    m_cross,
                    max(m_before, m_after) * 1.45 + 0.8,
                    f"Discontinuity spike at crossfade midpoint: before={m_before:.2f}, cross={m_cross:.2f}, after={m_after:.2f}",
                )

                # 4. Verify page_turn at t = 14.0s masks cut completely with opaque parchment
                f_pt_pre, _ = grab_rgb(13.983)
                f_pt_post, _ = grab_rgb(14.017)
                self.assertLess(mad(f_pt_pre, f_pt_post), 4.0, "Exposed cut detected across page_turn boundary")

                # 5. Verify glitch_cut at t = 17.0s masks cut smoothly without strobing bars
                f_gl_pre, _ = grab_rgb(16.983)
                f_gl_post, _ = grab_rgb(17.017)
                self.assertLess(mad(f_gl_pre, f_gl_post), 5.0, "Hard strobe jump detected across glitch_cut boundary")

                # 6. Verify Scene N -> Credits dissolves smoothly AND Credits is alive (non-frozen!)
                f_cr_pre, _ = grab_rgb(19.967)
                f_cr_post, st_cr = grab_rgb(20.000)
                self.assertEqual(st_cr["phase"], "credits")
                self.assertLess(mad(f_cr_pre, f_cr_post), 4.5, "Hard cut detected at Scene N -> Credits boundary")

                f_cr_1, _ = grab_rgb(21.5)
                f_cr_2, _ = grab_rgb(22.8)
                self.assertGreater(mad(f_cr_1, f_cr_2), 0.15, "Credits appear frozen (zero motion)")

                browser.close()
        finally:
            srv.shutdown()


class TestSVGSanitizer(unittest.TestCase):
    def test_keeps_valid_safe_svg_and_local_gradients(self) -> None:
        safe = (
            "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'>"
            "<defs><linearGradient id='g1' x1='0' y1='0' x2='1' y2='1'>"
            "<stop offset='0%' stop-color='#fbbf24'/><stop offset='100%' stop-color='#f59e0b'/>"
            "</linearGradient></defs>"
            "<g><circle cx='100' cy='100' r='60' fill='url(#g1)' stroke='#78350f' stroke-width='5'/>"
            "<path d='M60 100 L140 100' stroke='#fff' stroke-width='4'/></g></svg>"
        )
        cleaned = sanitize_svg(safe)
        self.assertIsNotNone(cleaned)
        assert cleaned is not None
        self.assertIn("linearGradient", cleaned)
        self.assertIn("url(#g1)", cleaned)
        self.assertIn("<circle", cleaned)

    def test_strips_xss_vectors_and_rejects_xxe(self) -> None:
        malicious = (
            "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)' viewBox='0 0 200 200'>"
            "<script>alert('xss')</script>"
            "<foreignObject><body><iframe src='https://evil.test'></iframe></body></foreignObject>"
            "<style>body{background:url(https://evil.test/x)}</style>"
            "<a href='javascript:alert(2)'><rect x='10' y='10' width='20' height='20'/></a>"
            "<image href='https://evil.test/track.png'/>"
            "<use href='data:image/svg+xml,...'/>"
            "<circle cx='50' cy='50' r='30' onclick='evil()' fill='url(https://evil.test/#g)' stroke='#22d3ee'/>"
            "</svg>"
        )
        cleaned = sanitize_svg(malicious)
        self.assertIsNotNone(cleaned)
        assert cleaned is not None
        for bad in ("<script", "onload", "onclick", "foreignObject", "<style", "iframe", "javascript:", "evil.test", "<image", "<use"):
            self.assertNotIn(bad.lower(), cleaned.lower())
        self.assertIn("<circle", cleaned)
        self.assertIn('stroke="#22d3ee"', cleaned)

        xxe = "<!DOCTYPE svg [<!ENTITY xxe SYSTEM 'file:///etc/passwd'>]><svg><circle r='10'/></svg>"
        self.assertIsNone(sanitize_svg(xxe))

        with self.assertRaises(ValidationError):
            PropPlan(kind="svg", svg="<svg><script>alert(1)</script></svg>")


class TestMiMoTTSProvider(unittest.TestCase):
    def test_missing_api_key_raises_clear_error(self) -> None:
        old = os.environ.pop("MIMO_API_KEY", None)
        try:
            with self.assertRaises(RuntimeError) as ctx:
                MiMoTTSProvider(api_key="")
            self.assertIn("MIMO_API_KEY", str(ctx.exception))
        finally:
            if old is not None:
                os.environ["MIMO_API_KEY"] = old

    def test_mimo_preset_voicedesign_decode_trim_and_retry(self) -> None:
        wav_bytes = _make_padded_sine_wav_bytes(sr=24000, tone_sec=0.45, pad_sec=0.35)
        b64_wav = base64.b64encode(wav_bytes).decode("ascii")
        recorded: list[dict[str, Any]] = []
        state = {"calls": 0}

        class MockMiMoHandler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:
                pass

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(length).decode("utf-8"))
                recorded.append(
                    {
                        "path": self.path,
                        "auth": self.headers.get("Authorization"),
                        "body": body,
                    }
                )
                state["calls"] += 1
                if state["calls"] == 1:
                    self.send_response(429)
                    self.end_headers()
                    self.wfile.write(b'{"error":"rate limit"}')
                    return
                if state["calls"] == 2:
                    self.send_response(503)
                    self.end_headers()
                    self.wfile.write(b'{"error":"overloaded"}')
                    return

                resp = {
                    "id": "chatcmpl-mock",
                    "choices": [
                        {
                            "index": 0,
                            "message": {
                                "role": "assistant",
                                "audio": {"format": "wav", "data": b64_wav},
                            },
                        }
                    ],
                }
                raw = json.dumps(resp).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        srv = _ThreadedMockServer(("127.0.0.1", 0), MockMiMoHandler)
        port = srv.server_address[1]
        th = threading.Thread(target=srv.serve_forever, daemon=True)
        th.start()
        try:
            with tempfile.TemporaryDirectory() as td:
                out_dir = pathlib.Path(td)
                prov = MiMoTTSProvider(
                    api_key="test-secret-key",
                    base_url=f"http://127.0.0.1:{port}/v1",
                    mode="preset",
                    base_backoff=0.05,
                )
                res = prov.synthesize_batch(
                    [
                        TTSClipRequest(
                            cue_id="c1",
                            text="Hello world! [pause] Welcome to the theater.",
                            voice_preset="Chloe",
                            instruct="Warm animated storyteller.",
                        )
                    ],
                    out_dir,
                )
                self.assertEqual(state["calls"], 3)
                self.assertEqual(recorded[-1]["path"], "/v1/chat/completions")
                self.assertEqual(recorded[-1]["auth"], "Bearer test-secret-key")
                req_body = recorded[-1]["body"]
                self.assertEqual(req_body["model"], "mimo-v2.5-tts")
                self.assertEqual(req_body["messages"][0], {"role": "user", "content": "Warm animated storyteller."})
                self.assertEqual(req_body["messages"][1], {"role": "assistant", "content": "Hello world! [pause] Welcome to the theater."})
                self.assertEqual(req_body["audio"], {"format": "wav", "voice": "Chloe"})

                clip = res["c1"]
                self.assertEqual(clip.sample_rate, 48000)
                self.assertGreater(clip.duration, 0.40)
                self.assertLess(clip.duration, 0.85)
                self.assertGreater(clip.rms, 0.05)
                arr, sr = read_wav_mono_float32(clip.wav_path)
                self.assertEqual(sr, 48000)
                self.assertGreater(len(arr), 1000)

                prov_vd = MiMoTTSProvider(
                    api_key="test-secret-key",
                    base_url=f"http://127.0.0.1:{port}/v1",
                    mode="voicedesign",
                    base_backoff=0.05,
                )
                prov_vd.synthesize_one(
                    TTSClipRequest(cue_id="c2", text="Designing a custom voice.", voice_preset="mimo_default", instruct="Playful robot."),
                    out_dir,
                )
                self.assertEqual(recorded[-1]["body"]["model"], "mimo-v2.5-tts-voicedesign")
                self.assertEqual(strip_mimo_tags("Wait! [pause] Haha [laughing] nice!"), "Wait! Haha nice!")
        finally:
            srv.shutdown()
            srv.server_close()


class TestHTTPWorkerServer(unittest.TestCase):
    def test_health_styles_capabilities_auth_job_cache_and_range_streaming(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            td_path = pathlib.Path(td)
            run_counter = {"count": 0}

            def fake_runner(story: StoryInput, job_id: str, quality: str, style_override: str | None, **kwargs: Any) -> dict[str, Any]:
                run_counter["count"] += 1
                plan = deterministic_fallback_director(story, style_override=style_override)
                jdir = td_path / job_id
                jdir.mkdir(parents=True, exist_ok=True)
                vpath = jdir / "video.mp4"
                ppath = jdir / "preview.png"
                vpath.write_bytes(b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ")
                ppath.write_bytes(b"\x89PNG\r\n\x1a\nmockpng")
                return {
                    "jobId": job_id,
                    "styleId": plan.style_id,
                    "styleRationale": plan.style_rationale,
                    "duration": 72.5,
                    "videoPath": str(vpath),
                    "previewPath": str(ppath),
                }

            app = TheaterWorkerApp(
                db_path=td_path / "jobs.db",
                worker_secret="super-secret-token",
                tts_provider="mimo",
                max_concurrent_renders=1,
                runner_fn=fake_runner,
            )
            srv, app = create_worker_server("127.0.0.1", 0, app=app)
            port = srv.server_address[1]
            th = threading.Thread(target=srv.serve_forever, daemon=True)
            th.start()
            base = f"http://127.0.0.1:{port}"
            headers = {"Authorization": "Bearer super-secret-token"}
            try:
                with httpx.Client(timeout=10.0) as client:
                    # 1. /health
                    r = client.get(f"{base}/health")
                    self.assertEqual(r.status_code, 200)
                    h = r.json()
                    self.assertTrue(h["ready"])
                    self.assertEqual(h["version"], 2)
                    self.assertEqual(h["styles"], 10)
                    self.assertEqual(h["shotTypes"], 8)
                    self.assertEqual(h["proceduralScenes"], 8)
                    self.assertEqual(h["service"], "cwrite-theater-worker")

                    # 2. /styles
                    r = client.get(f"{base}/styles")
                    self.assertEqual(r.status_code, 200)
                    self.assertEqual(len(r.json()["styles"]), 10)
                    self.assertIn("capabilities", r.json())

                    # 3. /capabilities
                    r_cap = client.get(f"{base}/capabilities")
                    self.assertEqual(r_cap.status_code, 200)
                    cap = r_cap.json()
                    self.assertEqual(cap["version"], 2)
                    self.assertEqual(cap["axes"]["shot_types"]["count"], 8)
                    self.assertEqual(cap["axes"]["backdrops"]["procedural_count"], 8)
                    self.assertGreaterEqual(cap["axes"]["backdrops"]["bundled_count"], 20)

                    # 4. Auth guard -> 401
                    payload = {
                        "storyId": "st_demo_1",
                        "revisionHash": "rev_abc123456",
                        "quality": "720p24",
                        "story": {
                            "storyId": "st_demo_1",
                            "title": "Robot Friends",
                            "username": "alice",
                            "sections": ["A robot lands on a future planet."],
                            "characters": [{"id": "c1", "name": "Ethan", "species": "Robot"}],
                        },
                        "characters": [{"id": "c1", "name": "Ethan", "species": "Robot"}],
                    }
                    self.assertEqual(client.post(f"{base}/jobs", json=payload).status_code, 401)
                    self.assertEqual(
                        client.post(f"{base}/jobs", json=payload, headers={"Authorization": "Bearer wrong"}).status_code,
                        401,
                    )

                    # 5. Submit job -> 202 and wait until succeeded
                    r_sub = client.post(f"{base}/jobs", json=payload, headers=headers)
                    self.assertEqual(r_sub.status_code, 202)
                    job_id = r_sub.json()["jobId"]
                    self.assertFalse(r_sub.json()["cached"])

                    status = {}
                    for _ in range(40):
                        r_poll = client.get(f"{base}/jobs/{job_id}", headers=headers)
                        self.assertEqual(r_poll.status_code, 200)
                        status = r_poll.json()
                        if status["status"] in ("succeeded", "failed"):
                            break
                        time.sleep(0.05)
                    self.assertEqual(status["status"], "succeeded")
                    self.assertEqual(status["styleId"], "scifi_holo")
                    self.assertEqual(run_counter["count"], 1)

                    # 6. Cache hit on identical revisionHash + quality + styleOverride -> 200 cached=True
                    r_cache = client.post(f"{base}/jobs", json=payload, headers=headers)
                    self.assertEqual(r_cache.status_code, 200)
                    self.assertTrue(r_cache.json()["cached"])
                    self.assertEqual(r_cache.json()["jobId"], job_id)
                    self.assertEqual(run_counter["count"], 1)

                    # 7. Range streaming on /video.mp4 + /preview.png
                    r_range = client.get(
                        f"{base}/jobs/{job_id}/video.mp4",
                        headers={**headers, "Range": "bytes=0-9"},
                    )
                    self.assertEqual(r_range.status_code, 206)
                    self.assertEqual(r_range.content, b"0123456789")
                    self.assertIn("bytes 0-9/36", r_range.headers.get("Content-Range", ""))

                    r_prev = client.get(f"{base}/jobs/{job_id}/preview.png", headers=headers)
                    self.assertEqual(r_prev.status_code, 200)
                    self.assertTrue(r_prev.content.startswith(b"\x89PNG"))
            finally:
                srv.shutdown()
                srv.server_close()
                app.stop_workers()


if __name__ == "__main__":
    unittest.main()
