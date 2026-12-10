"""Strict Pydantic v2 schemas for StoryInput, 6-Axis StoryboardPlan, and Job API contracts."""
from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from .config import (
    ALLOWLIST_BGM_ARCS,
    ALLOWLIST_BGM_STYLES,
    ALLOWLIST_EMOTES,
    ALLOWLIST_EMOTIONS,
    ALLOWLIST_FX,
    ALLOWLIST_LIGHTING,
    ALLOWLIST_MOTION_PRESETS,
    ALLOWLIST_SFX,
    ALLOWLIST_SHOT_TYPES,
    ALLOWLIST_SUBTITLE_MODES,
    ALLOWLIST_TRANSITIONS,
    ALLOWLIST_VOICE_PRESETS,
    FALLBACK_SCENES,
    PROCEDURAL_SCENES,
    QUALITY_PRESETS,
    get_style_ids,
)
from .svg_sanitizer import sanitize_svg

_ARTIFACT_PATTERNS = [
    re.compile(r"\bno\s+(blood|wound|scar|scars|gore|pores|sweat|text|watermark|logo|blur|blurry)\b[^.,;!?]*[.,;]?", re.IGNORECASE),
    re.compile(r"\b(high quality|masterpiece|8k|4k|ultra detailed|photorealistic|cinematic lighting)\b[.,;]?", re.IGNORECASE),
    re.compile(r"\bVisual\s*:\s*[^.\n]+(?:\.|$)", re.IGNORECASE),
]


def clean_prompt_artifacts(text: str) -> str:
    """Strip leaked AI image-prompt negative artifacts or stage-direction noise from student text."""
    out = (text or "").strip()
    for pat in _ARTIFACT_PATTERNS:
        out = pat.sub("", out)
    out = re.sub(r"\s{2,}", " ", out).strip(" ,;-")
    return out


class CharacterInput(BaseModel):
    id: str
    name: str
    species: str = ""
    age: str = ""
    appearance: str = ""
    traits: str = ""
    background: str = ""
    imageUrl: str = ""
    spriteUrl: str = ""
    localImage: str = ""


class MindmapNode(BaseModel):
    id: str
    type: str = "idea"
    label: str = ""
    imageUrl: str = ""
    localImage: str = ""


class MindmapInput(BaseModel):
    nodes: list[MindmapNode] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)


class DramaLineInput(BaseModel):
    id: str = ""
    actorId: str = ""
    characterId: str = ""
    speaker: str = ""
    type: str = "dialogue"
    text: str = ""


class DramaSceneInput(BaseModel):
    id: str = ""
    name: str = ""
    backgroundPrompt: str = ""
    sceneDescription: str = ""
    backgroundImageUrl: str = ""
    localBackground: str = ""
    actors: list[dict[str, Any]] = Field(default_factory=list)
    lines: list[dict[str, Any]] = Field(default_factory=list)


class DramaInput(BaseModel):
    id: str = ""
    title: str = ""
    scenes: list[DramaSceneInput] = Field(default_factory=list)


class StoryInput(BaseModel):
    storyId: str
    title: str
    username: str = "Student Author"
    sections: list[str] = Field(default_factory=list)
    mindmap: MindmapInput = Field(default_factory=MindmapInput)
    characters: list[CharacterInput] = Field(default_factory=list)
    drama: DramaInput | None = None


class VoiceRolePlan(BaseModel):
    voice_preset: str = "Chloe"
    instruct: str = "Warm, expressive storytelling voice."

    @field_validator("voice_preset")
    @classmethod
    def check_voice_preset(cls, v: str) -> str:
        if v not in ALLOWLIST_VOICE_PRESETS:
            raise ValueError(f"Invalid voice_preset '{v}'. Allowed: {ALLOWLIST_VOICE_PRESETS}")
        return v


class ActorActingPlan(BaseModel):
    """Per-cue optional acting overrides (Axis 3)."""

    emotion: str = "idle_calm"
    emote: str = "none"
    motion: str = "none"

    @field_validator("emotion")
    @classmethod
    def check_emotion(cls, v: str) -> str:
        if v not in ALLOWLIST_EMOTIONS:
            raise ValueError(f"Invalid emotion '{v}'. Allowed: {ALLOWLIST_EMOTIONS}")
        return v

    @field_validator("emote")
    @classmethod
    def check_emote(cls, v: str) -> str:
        if v not in ALLOWLIST_EMOTES:
            raise ValueError(f"Invalid emote '{v}'. Allowed: {ALLOWLIST_EMOTES}")
        return v

    @field_validator("motion")
    @classmethod
    def check_motion(cls, v: str) -> str:
        if v not in ALLOWLIST_MOTION_PRESETS:
            raise ValueError(f"Invalid motion '{v}'. Allowed: {ALLOWLIST_MOTION_PRESETS}")
        return v


class ActorPlacementPlan(BaseModel):
    actorId: str
    x: float = Field(default=50.0)
    y: float = Field(default=86.0)
    h: float = Field(default=380.0)
    flipped: bool = False
    enterFrom: Literal["left", "right", "fade", "none"] = "fade"
    # Axis 3: Real path motion, emotional poses & reaction glyphs
    from_x: float | None = None
    to_x: float | None = None
    motion: str = "none"
    emotion: str = "idle_calm"
    emote: str = "none"

    @field_validator("x")
    @classmethod
    def clamp_x(cls, v: float) -> float:
        return max(12.0, min(88.0, float(v)))

    @field_validator("from_x", "to_x")
    @classmethod
    def clamp_path_x(cls, v: float | None) -> float | None:
        if v is None:
            return None
        return max(-12.0, min(112.0, float(v)))

    @field_validator("y")
    @classmethod
    def clamp_y(cls, v: float) -> float:
        return max(76.0, min(94.0, float(v)))

    @field_validator("h")
    @classmethod
    def clamp_h(cls, v: float) -> float:
        return max(260.0, min(480.0, float(v)))

    @field_validator("motion")
    @classmethod
    def check_motion(cls, v: str) -> str:
        if v not in ALLOWLIST_MOTION_PRESETS:
            raise ValueError(f"Invalid motion '{v}'. Allowed: {ALLOWLIST_MOTION_PRESETS}")
        return v

    @field_validator("emotion")
    @classmethod
    def check_emotion(cls, v: str) -> str:
        if v not in ALLOWLIST_EMOTIONS:
            raise ValueError(f"Invalid emotion '{v}'. Allowed: {ALLOWLIST_EMOTIONS}")
        return v

    @field_validator("emote")
    @classmethod
    def check_emote(cls, v: str) -> str:
        if v not in ALLOWLIST_EMOTES:
            raise ValueError(f"Invalid emote '{v}'. Allowed: {ALLOWLIST_EMOTES}")
        return v


class PropPlan(BaseModel):
    kind: Literal["svg", "image"] = "svg"
    svg: str | None = None
    image: str | None = None
    x: float = 50.0
    y: float = 34.0
    size: float = 170.0
    glow: bool = False
    bob: bool = True
    caption: str = ""

    @field_validator("x")
    @classmethod
    def clamp_px(cls, v: float) -> float:
        return max(14.0, min(86.0, float(v)))

    @field_validator("y")
    @classmethod
    def clamp_py(cls, v: float) -> float:
        return max(18.0, min(68.0, float(v)))

    @field_validator("size")
    @classmethod
    def clamp_size(cls, v: float) -> float:
        return max(110.0, min(320.0, float(v)))

    @model_validator(mode="after")
    def sanitize_prop(self) -> "PropPlan":
        if self.kind == "svg":
            cleaned = sanitize_svg(self.svg or "")
            if not cleaned:
                raise ValueError("SVG prop failed strict security sanitization or had no safe elements.")
            self.svg = cleaned
            self.image = None
        else:
            if not self.image:
                raise ValueError("Image prop requires an allowlisted image path.")
            self.svg = None
        return self


class CuePlan(BaseModel):
    id: str
    kind: Literal["narration", "dialogue", "thought"]
    role: str
    actorId: str | None = None
    spoken_text: str
    subtitle: str
    bubble: str | None = None
    sfx: str | None = None
    # Axis 2/3/4/6 per-cue combinatorial overrides
    shot_type: str | None = None
    lighting: str | None = None
    acting: ActorActingPlan | None = None
    prop: PropPlan | None = None
    kinetic_callout: str | None = None

    @field_validator("spoken_text", "subtitle")
    @classmethod
    def clean_text_fields(cls, v: str) -> str:
        cleaned = clean_prompt_artifacts(v)
        if not cleaned:
            raise ValueError("Cue text cannot be empty after cleaning.")
        return cleaned

    @field_validator("bubble", "kinetic_callout")
    @classmethod
    def clean_optional_text(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = clean_prompt_artifacts(v)
        return cleaned[:140] if cleaned else None

    @field_validator("sfx")
    @classmethod
    def check_sfx(cls, v: str | None) -> str | None:
        if v in (None, ""):
            return None
        if v not in ALLOWLIST_SFX:
            raise ValueError(f"Invalid sfx '{v}'. Allowed: {ALLOWLIST_SFX}")
        return v

    @field_validator("shot_type")
    @classmethod
    def check_cue_shot_type(cls, v: str | None) -> str | None:
        if v in (None, ""):
            return None
        if v not in ALLOWLIST_SHOT_TYPES:
            raise ValueError(f"Invalid cue shot_type '{v}'. Allowed: {ALLOWLIST_SHOT_TYPES}")
        return v

    @field_validator("lighting")
    @classmethod
    def check_cue_lighting(cls, v: str | None) -> str | None:
        if v in (None, ""):
            return None
        if v not in ALLOWLIST_LIGHTING:
            raise ValueError(f"Invalid cue lighting '{v}'. Allowed: {ALLOWLIST_LIGHTING}")
        return v


class KenBurnsPlan(BaseModel):
    z0: float = 1.02
    z1: float = 1.07
    x0: float = 0.0
    x1: float = 0.0
    y0: float = 0.0
    y1: float = 0.0


class ScenePlan(BaseModel):
    id: str
    name: str
    bg: str
    shot_type: str = "two_shot_stage"
    lighting: str | None = None
    split_bg: str | None = None
    split_lighting: str | None = None
    split_labels: list[str] | None = None
    bgm_arc: str = "curious_build"
    transition: str = "crossfade"
    fx: list[str] = Field(default_factory=list)
    kenBurns: KenBurnsPlan = Field(default_factory=KenBurnsPlan)
    actors: list[ActorPlacementPlan] = Field(default_factory=list)
    props: list[PropPlan] = Field(default_factory=list)
    cues: list[CuePlan] = Field(min_length=1)
    intertitle: str | None = None
    tailBlackHold: float = 0.0

    @field_validator("shot_type")
    @classmethod
    def check_shot_type(cls, v: str) -> str:
        if v not in ALLOWLIST_SHOT_TYPES:
            raise ValueError(f"Invalid shot_type '{v}'. Allowed: {ALLOWLIST_SHOT_TYPES}")
        return v

    @field_validator("lighting", "split_lighting")
    @classmethod
    def check_lighting(cls, v: str | None) -> str | None:
        if v in (None, ""):
            return None
        if v not in ALLOWLIST_LIGHTING:
            raise ValueError(f"Invalid lighting '{v}'. Allowed: {ALLOWLIST_LIGHTING}")
        return v

    @field_validator("bgm_arc")
    @classmethod
    def check_bgm_arc(cls, v: str) -> str:
        if v not in ALLOWLIST_BGM_ARCS:
            raise ValueError(f"Invalid bgm_arc '{v}'. Allowed: {ALLOWLIST_BGM_ARCS}")
        return v

    @field_validator("transition")
    @classmethod
    def check_transition(cls, v: str) -> str:
        if v not in ALLOWLIST_TRANSITIONS:
            raise ValueError(f"Invalid transition '{v}'. Allowed: {ALLOWLIST_TRANSITIONS}")
        return v

    @field_validator("fx")
    @classmethod
    def check_fx(cls, v: list[str]) -> list[str]:
        invalid = [item for item in v if item not in ALLOWLIST_FX]
        if invalid:
            raise ValueError(f"Invalid fx entries {invalid}. Allowed: {ALLOWLIST_FX}")
        return v[:4]


class StoryboardPlan(BaseModel):
    style_id: str
    style_rationale: str = Field(min_length=8, max_length=400)
    title: str
    author: str
    bgm_style: str
    title_bg: str
    subtitle_mode: str = "auto_smart"
    title_dur: float = 3.2
    credits_dur: float = 4.2
    voices: dict[str, VoiceRolePlan]
    scenes: list[ScenePlan] = Field(min_length=3, max_length=6)

    @field_validator("style_id")
    @classmethod
    def check_style_id(cls, v: str) -> str:
        valid = get_style_ids()
        if v not in valid:
            raise ValueError(f"Invalid style_id '{v}'. Allowed: {valid}")
        return v

    @field_validator("bgm_style")
    @classmethod
    def check_bgm_style(cls, v: str) -> str:
        if v not in ALLOWLIST_BGM_STYLES:
            raise ValueError(f"Invalid bgm_style '{v}'. Allowed: {ALLOWLIST_BGM_STYLES}")
        return v

    @field_validator("subtitle_mode")
    @classmethod
    def check_subtitle_mode(cls, v: str) -> str:
        if v not in ALLOWLIST_SUBTITLE_MODES:
            raise ValueError(f"Invalid subtitle_mode '{v}'. Allowed: {ALLOWLIST_SUBTITLE_MODES}")
        return v

    @model_validator(mode="after")
    def validate_internal_refs(self) -> "StoryboardPlan":
        cue_ids = set()
        for sc in self.scenes:
            for c in sc.cues:
                if c.id in cue_ids:
                    raise ValueError(f"Duplicate cue id '{c.id}'.")
                cue_ids.add(c.id)
                if c.role not in self.voices:
                    raise ValueError(f"Cue '{c.id}' references unknown voice role '{c.role}'.")
        return self


def collect_distinct_shot_types(plan: StoryboardPlan) -> set[str]:
    """Return the set of distinct shot_type grammars used across scenes and cues."""
    shots: set[str] = set()
    for sc in plan.scenes:
        shots.add(sc.shot_type)
        for c in sc.cues:
            if c.shot_type:
                shots.add(c.shot_type)
    return shots


_UNIFIED_LAYOUT_MODES = frozenset({"comic_panel_grid", "split_diptych"})
_ORIENTATION_SHOTS = frozenset({"establishing_wide", "two_shot_stage", "split_diptych", "comic_panel_grid"})
_CLOSEUP_WHIPSAW_PAIR = frozenset({"speaker_closeup", "over_shoulder_focus"})


def validate_and_normalize_plan(plan: StoryboardPlan) -> StoryboardPlan:
    """Apply deterministic Cinema Editing-Flow Guardrails while preserving multi-scene shot diversity."""
    norm = plan.model_copy(deep=True)
    had_diverse_shots = len(norm.scenes) >= 3 and len(collect_distinct_shot_types(norm)) >= 3

    for s_idx, sc in enumerate(norm.scenes):
        if not sc.cues:
            continue

        # Guardrail 1: Unified Multi-Panel / Diptych Consistency
        if sc.shot_type in _UNIFIED_LAYOUT_MODES:
            standard_overrides = [
                c for c in sc.cues if c.shot_type and c.shot_type not in _UNIFIED_LAYOUT_MODES
            ]
            overwhelmingly_overridden = (
                len(standard_overrides) > len(sc.cues) / 2.0
                or (len(standard_overrides) >= 2 and sc.cues[0].shot_type in (set(ALLOWLIST_SHOT_TYPES) - _UNIFIED_LAYOUT_MODES))
            )
            if overwhelmingly_overridden:
                first_std = sc.cues[0].shot_type if (sc.cues[0].shot_type and sc.cues[0].shot_type not in _UNIFIED_LAYOUT_MODES) else standard_overrides[0].shot_type
                sc.shot_type = first_std or "two_shot_stage"
                if sc.cues[0].shot_type == sc.shot_type:
                    sc.cues[0].shot_type = None
            else:
                # Keep all cues cleanly inside the unified comic_panel_grid / split_diptych layout
                for c in sc.cues:
                    c.shot_type = None
                continue

        # Guardrail 2: Establish-First (never cold-open Cue 1 on cutaway prop_insert_closeup or poetic_intertitle)
        first_eff = sc.cues[0].shot_type or sc.shot_type
        if len(sc.cues) >= 2:
            if first_eff == "prop_insert_closeup":
                orient = "establishing_wide" if s_idx == 0 else "two_shot_stage"
                if sc.shot_type == "prop_insert_closeup":
                    sc.shot_type = orient
                sc.cues[0].shot_type = None if sc.shot_type == orient else orient
                if sc.cues[1].shot_type != "poetic_intertitle":
                    sc.cues[1].shot_type = "prop_insert_closeup"
                    if sc.cues[0].prop is not None and sc.cues[1].prop is None:
                        sc.cues[1].prop = sc.cues[0].prop
                        sc.cues[0].prop = None
            elif first_eff == "poetic_intertitle":
                orient = "establishing_wide" if s_idx == 0 else "two_shot_stage"
                if sc.shot_type == "poetic_intertitle":
                    sc.shot_type = orient
                sc.cues[0].shot_type = None if sc.shot_type == orient else orient
                if sc.cues[-1].shot_type is None or sc.cues[-1].kind == "narration":
                    sc.cues[-1].shot_type = "poetic_intertitle"
            elif s_idx == 0 and first_eff not in _ORIENTATION_SHOTS:
                orig_first = first_eff
                sc.shot_type = "establishing_wide"
                sc.cues[0].shot_type = None
                if sc.cues[1].shot_type is None and orig_first not in ("poetic_intertitle",):
                    sc.cues[1].shot_type = orig_first

        # Guardrail 3: Same-Speaker Close-Up Whipsaw Prevention
        prev_cue = sc.cues[0]
        prev_eff = prev_cue.shot_type or sc.shot_type
        for cur_cue in sc.cues[1:]:
            cur_eff = cur_cue.shot_type or sc.shot_type
            if (
                prev_cue.actorId
                and cur_cue.actorId == prev_cue.actorId
                and prev_eff in _CLOSEUP_WHIPSAW_PAIR
                and cur_eff in _CLOSEUP_WHIPSAW_PAIR
                and cur_eff != prev_eff
            ):
                cur_cue.shot_type = None if prev_eff == sc.shot_type else prev_eff
                cur_eff = prev_eff
            prev_cue = cur_cue
            prev_eff = cur_eff

        # Guardrail 4: Tail Intertitle Cleanliness (poetic_intertitle only cleanly at the end of a scene)
        if len(sc.cues) >= 2:
            for c_idx in range(len(sc.cues) - 1):
                if (sc.cues[c_idx].shot_type or sc.shot_type) == "poetic_intertitle":
                    if sc.shot_type == "poetic_intertitle":
                        sc.shot_type = "two_shot_stage"
                    sc.cues[c_idx].shot_type = None
                    if sc.cues[-1].kind == "narration" and sc.cues[-1].shot_type is None:
                        sc.cues[-1].shot_type = "poetic_intertitle"

    # Preserve anti-template >= 3 distinct shot_types if guardrails collapsed diversity
    if had_diverse_shots and len(collect_distinct_shot_types(norm)) < 3:
        existing = collect_distinct_shot_types(norm)
        for sc in norm.scenes:
            if sc.shot_type in _UNIFIED_LAYOUT_MODES:
                continue
            for c_idx, c in enumerate(sc.cues):
                if len(existing) >= 3:
                    break
                if c_idx == 0:
                    continue
                prev_c = sc.cues[c_idx - 1]
                prev_eff = prev_c.shot_type or sc.shot_type
                if c.actorId and c.actorId != prev_c.actorId:
                    for cand in ("speaker_closeup", "over_shoulder_focus"):
                        if cand not in existing:
                            c.shot_type = cand
                            existing.add(cand)
                            break
                elif c_idx == len(sc.cues) - 1 and c.kind == "narration" and "poetic_intertitle" not in existing:
                    c.shot_type = "poetic_intertitle"
                    existing.add("poetic_intertitle")
                elif "prop_insert_closeup" not in existing and sc.props:
                    c.shot_type = "prop_insert_closeup"
                    existing.add("prop_insert_closeup")
        if len(existing) < 3 and len(norm.scenes) >= 3:
            for s_idx, sc in enumerate(norm.scenes):
                if len(existing) >= 3:
                    break
                if sc.shot_type in _UNIFIED_LAYOUT_MODES:
                    continue
                if s_idx == 0 and "establishing_wide" not in existing:
                    sc.shot_type = "establishing_wide"
                    existing.add("establishing_wide")
                elif s_idx > 0 and "two_shot_stage" not in existing:
                    sc.shot_type = "two_shot_stage"
                    existing.add("two_shot_stage")

    return norm


def validate_shot_diversity(plan: StoryboardPlan, min_distinct: int = 3) -> None:
    """Anti-template rule: multi-scene stories (>= 3 scenes) MUST use >= 3 distinct shot_types."""
    if len(plan.scenes) >= 3:
        shots = collect_distinct_shot_types(plan)
        if len(shots) < min_distinct:
            raise ValueError(
                f"Anti-template violation: plan with {len(plan.scenes)} scenes only used "
                f"{len(shots)} distinct shot_type(s) ({sorted(shots)}); at least {min_distinct} required."
            )


def validate_plan_against_assets(
    plan: StoryboardPlan,
    allowed_actor_ids: set[str],
    allowed_bg_keys: set[str],
    allowed_prop_images: set[str],
    require_shot_diversity: bool = False,
) -> None:
    """Strict allowlist verification against known story characters, drama/proc/fallback BGs, and prop images."""
    valid_bgs = (
        set(allowed_bg_keys)
        | {f"fallback:{k}" for k in FALLBACK_SCENES}
        | {v["path"] for v in FALLBACK_SCENES.values()}
        | {f"proc:{k}" for k in PROCEDURAL_SCENES}
    )
    if plan.title_bg not in valid_bgs:
        raise ValueError(f"Invalid title_bg '{plan.title_bg}'. Must be one of {sorted(valid_bgs)}")
    for sc in plan.scenes:
        if sc.bg not in valid_bgs:
            raise ValueError(f"Scene '{sc.id}' has invalid bg '{sc.bg}'.")
        if sc.split_bg and sc.split_bg not in valid_bgs:
            raise ValueError(f"Scene '{sc.id}' has invalid split_bg '{sc.split_bg}'.")
        for act in sc.actors:
            if allowed_actor_ids and act.actorId not in allowed_actor_ids:
                raise ValueError(f"Scene '{sc.id}' references unknown actorId '{act.actorId}'.")
        for c in sc.cues:
            if c.actorId is not None and allowed_actor_ids and c.actorId not in allowed_actor_ids:
                raise ValueError(f"Cue '{c.id}' references unknown actorId '{c.actorId}'.")
            if c.prop and c.prop.kind == "image" and c.prop.image not in allowed_prop_images:
                raise ValueError(f"Cue '{c.id}' prop image '{c.prop.image}' is not in allowlist.")
        for p in sc.props:
            if p.kind == "image" and p.image not in allowed_prop_images:
                raise ValueError(f"Scene '{sc.id}' prop image '{p.image}' is not in allowlist.")
    if require_shot_diversity:
        validate_shot_diversity(plan)


class JobSubmitRequest(BaseModel):
    storyId: str
    revisionHash: str = Field(min_length=4, max_length=128)
    story: StoryInput
    drama: DramaInput | None = None
    characters: list[CharacterInput] = Field(default_factory=list)
    quality: Literal["720p30", "720p24", "1080p30"] = "720p30"
    styleOverride: str | None = None

    @field_validator("styleOverride")
    @classmethod
    def check_style_override(cls, v: str | None) -> str | None:
        if v in (None, "", "auto"):
            return None
        if v not in get_style_ids():
            raise ValueError(f"Invalid styleOverride '{v}'.")
        return v

    @field_validator("quality")
    @classmethod
    def check_quality(cls, v: str) -> str:
        if v not in QUALITY_PRESETS:
            raise ValueError(f"Invalid quality '{v}'.")
        return v
