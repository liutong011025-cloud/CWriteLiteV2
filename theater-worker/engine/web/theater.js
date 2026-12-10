/* ==========================================================================
   CWriteLite Story Theater v3 — Seamless Cinema Editing, 30fps Smoothness &
   6-Axis Combinatorial Film-Direction Engine.
   ZERO hardcoded story slugs. Driven purely by timeline.json + catalog.json.
   100% deterministic pure function of timestamp t.
   ========================================================================== */
(() => {
  const params = new URLSearchParams(window.location.search);
  const TIMELINE_URL = params.get("timeline");
  const VIEW_W = parseInt(params.get("w") || "1920", 10);
  const VIEW_H = parseInt(params.get("h") || "1080", 10);

  const viewportEl = document.getElementById("viewport");
  const stageEl = document.getElementById("stage");
  const cameraRig = document.getElementById("camera-rig");
  const bgSlideA = document.getElementById("bg-slide-a");
  const bgSlideB = document.getElementById("bg-slide-b");
  const procBgCanvasA = document.getElementById("proc-bg-canvas");
  const procBgCanvasB = document.getElementById("proc-bg-canvas-b");
  const procBgCtxA = procBgCanvasA.getContext("2d");
  const procBgCtxB = procBgCanvasB.getContext("2d");
  const fxBgCanvas = document.getElementById("fx-bg-canvas");
  const fxFgCanvas = document.getElementById("fx-fg-canvas");
  const transCanvas = document.getElementById("transition-canvas");
  const fxBgCtx = fxBgCanvas.getContext("2d");
  const fxFgCtx = fxFgCanvas.getContext("2d");
  const transCtx = transCanvas.getContext("2d");

  const propsLayer = document.getElementById("props-layer");
  const actorsLayer = document.getElementById("actors-layer");
  const shotSpecialLayer = document.getElementById("shot-special-layer");
  const sceneBadge = document.getElementById("scene-badge");
  const kineticCalloutLayer = document.getElementById("kinetic-callout-layer");
  const bubbleLayer = document.getElementById("bubble-layer");
  const subtitlePill = document.getElementById("subtitle-pill");
  const intertitleLayer = document.getElementById("intertitle-layer");
  const intertitleKicker = document.getElementById("intertitle-kicker");
  const intertitleText = document.getElementById("intertitle-text");

  const titleCard = document.getElementById("title-card");
  const titleKicker = document.getElementById("title-kicker");
  const titleMain = document.getElementById("title-main");
  const titleAuthor = document.getElementById("title-author");
  const titleStylePill = document.getElementById("title-style-pill");

  const creditsCard = document.getElementById("credits-card");
  const creditsInner = creditsCard.querySelector(".credits-inner");
  const creditsTitle = document.getElementById("credits-title");
  const creditsBy = document.getElementById("credits-by");
  const creditsCast = document.getElementById("credits-cast");

  viewportEl.style.width = `${VIEW_W}px`;
  viewportEl.style.height = `${VIEW_H}px`;
  if (VIEW_W !== 1920 || VIEW_H !== 1080) {
    const sx = VIEW_W / 1920;
    const sy = VIEW_H / 1080;
    stageEl.style.transform = `scale(${sx.toFixed(6)}, ${sy.toFixed(6)})`;
  }

  let TL = null;
  let STYLE = null;
  let CATALOG = null;
  let STYLE_BG_BASE_FILTER = "";
  const IMG_CACHE = new Map();

  // Persistent actor DOM pool to avoid destroying/recreating <img> every frame
  let actorPoolKey = "";
  const actorPool = new Map();

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };
  const easeOutBack = (t) => {
    const x = clamp(t, 0, 1) - 1;
    const c = 1.70158;
    return 1 + (c + 1) * x * x * x + c * x * x;
  };

  function resolveAsset(rel) {
    if (!rel) return "";
    if (/^(https?:|\/|data:|proc:)/.test(rel)) return rel;
    return `/${rel.replace(/^\.?\//, "")}`;
  }

  function isProcedural(bg) {
    return window.TheaterProceduralScenes && window.TheaterProceduralScenes.isProceduralBg(bg);
  }

  function loadImg(rel) {
    if (!rel || isProcedural(rel)) return Promise.resolve(null);
    const url = resolveAsset(rel);
    if (IMG_CACHE.has(url)) return Promise.resolve(IMG_CACHE.get(url));
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => {
        IMG_CACHE.set(url, im);
        resolve(im);
      };
      im.onerror = () => reject(new Error(`Failed to load image: ${url}`));
      im.src = url;
    });
  }

  function collectCast(tl) {
    const source = Array.isArray(tl.creditsCast) && tl.creditsCast.length > 0 ? tl.creditsCast : null;
    const seenNames = new Set();
    const out = [];
    const pushIfNew = (item) => {
      if (!item || !item.cutout) return;
      const key = (item.name || item.id || item.cutout).trim().toLowerCase();
      if (seenNames.has(key)) return;
      seenNames.add(key);
      out.push({ name: item.name || "", cutout: item.cutout });
    };
    if (source) {
      for (const c of source) pushIfNew(c);
      return out.slice(0, 5);
    }
    for (const sc of tl.scenes || []) {
      for (const a of sc.actors || []) pushIfNew(a);
    }
    return out.slice(0, 5);
  }

  function clearActorPool() {
    if (actorPool.size > 0 || actorsLayer.childElementCount > 0) {
      actorsLayer.innerHTML = "";
      actorPool.clear();
    }
    actorPoolKey = "";
  }

  async function applyTimeline(tlData) {
    TL = tlData;
    clearActorPool();
    bgSlideA.dataset.bgUrl = "";
    bgSlideB.dataset.bgUrl = "";

    const styles = (CATALOG && CATALOG.styles) || [];
    STYLE = styles.find((s) => s.id === TL.styleId) || styles[0] || {
      id: "watercolor_storybook",
      name_en: "Watercolor Storybook",
      default_transition: "crossfade",
      default_fx: ["sun_motes"],
      gait: "bouncy",
    };

    stageEl.className = `style-${STYLE.id}`;

    // Cache the style preset's base CSS filter on .bg-slide so blur/dim interpolation never snaps
    bgSlideA.style.filter = "";
    const compFilter = getComputedStyle(bgSlideA).filter;
    STYLE_BG_BASE_FILTER = compFilter && compFilter !== "none" ? compFilter : "";

    const urls = new Set();
    if (TL.titleBg && !isProcedural(TL.titleBg)) urls.add(TL.titleBg);
    for (const sc of TL.scenes || []) {
      if (sc.bg && !isProcedural(sc.bg)) urls.add(sc.bg);
      if (sc.splitBg && !isProcedural(sc.splitBg)) urls.add(sc.splitBg);
      for (const a of sc.actors || []) {
        if (a.cutout) urls.add(a.cutout);
      }
      for (const p of sc.props || []) {
        if (p.image) urls.add(p.image);
      }
    }
    for (const c of TL.cues || []) {
      if (c.prop && c.prop.image) urls.add(c.prop.image);
    }
    const cast = collectCast(TL);
    for (const c of cast) {
      if (c.cutout) urls.add(c.cutout);
    }
    await Promise.all([...urls].map(loadImg));
    await document.fonts.ready;

    titleKicker.textContent = TL.titleKicker || "CWRITELITE STORY THEATER";
    titleMain.textContent = TL.title || "Untitled Story";
    titleAuthor.textContent = TL.author ? `A Story by ${TL.author}` : "";
    titleStylePill.textContent = STYLE.name_en || STYLE.id;

    creditsTitle.textContent = TL.title || "Untitled Story";
    creditsBy.textContent = TL.author ? `Story, World & Characters by ${TL.author}` : "CWriteLite Story Theater";
    creditsCast.innerHTML = "";
    for (const c of cast) {
      const item = document.createElement("div");
      item.className = "credits-cast-item";
      const im = document.createElement("img");
      im.src = resolveAsset(c.cutout);
      im.alt = c.name || "";
      const nm = document.createElement("div");
      nm.className = "credits-cast-name";
      nm.textContent = c.name || "";
      item.appendChild(im);
      item.appendChild(nm);
      creditsCast.appendChild(item);
    }
  }

  function findScene(t) {
    const scenes = TL.scenes || [];
    for (let i = 0; i < scenes.length; i++) {
      // Half-open [start, end) except last scene covers end cleanly
      if (t >= scenes[i].start && (t < scenes[i].end || i === scenes.length - 1)) {
        return { scene: scenes[i], index: i };
      }
    }
    if (scenes.length && t < scenes[0].start) return { scene: scenes[0], index: 0 };
    return { scene: scenes[scenes.length - 1], index: Math.max(0, scenes.length - 1) };
  }

  function findActiveCue(t) {
    for (const c of TL.cues || []) {
      if (t >= c.start && t <= c.end) return c;
    }
    return null;
  }

  function getSceneCues(sceneId) {
    return (TL.cues || [])
      .filter((c) => c.sceneId === sceneId)
      .slice()
      .sort((a, b) => a.start - b.start);
  }

  /* Continuous Visual Cue Resolution: NEVER snap back to scene.shotType during
     lead-in, inter-cue breath pauses (0.40-0.46s), or scene tail-hold (0.85-1.05s) */
  function resolveVisualCue(scene, t) {
    const scCues = getSceneCues(scene.id);
    if (!scCues.length) {
      return { visualCue: null, prevVisualCue: null, switchElapsed: 999 };
    }
    if (t < scCues[0].start) {
      return { visualCue: scCues[0], prevVisualCue: null, switchElapsed: 999 };
    }
    for (let k = 0; k < scCues.length; k++) {
      const cur = scCues[k];
      if (t >= cur.start && t <= cur.end) {
        return {
          visualCue: cur,
          prevVisualCue: k > 0 ? scCues[k - 1] : null,
          switchElapsed: t - cur.start,
        };
      }
      if (k < scCues.length - 1 && t > cur.end && t < scCues[k + 1].start) {
        // Hold scCues[k] smoothly through inter-cue breath pause
        return {
          visualCue: cur,
          prevVisualCue: k > 0 ? scCues[k - 1] : null,
          switchElapsed: t - cur.start,
        };
      }
    }
    const last = scCues.length - 1;
    return {
      visualCue: scCues[last],
      prevVisualCue: last > 0 ? scCues[last - 1] : null,
      switchElapsed: t - scCues[last].start,
    };
  }

  /* Continuous speaking envelope: ramps 0->1 over 0.22s at cue.start and 1->0 over 0.26s after cue.end */
  function speakingWeight(actorId, scene, t) {
    if (!actorId || !scene) return 0;
    const scCues = getSceneCues(scene.id);
    let maxW = 0;
    for (const c of scCues) {
      if (c.actorId !== actorId) continue;
      if (t < c.start || t > c.end + 0.26) continue;
      const up = smooth(clamp((t - c.start) / 0.22, 0, 1));
      const down = t <= c.end ? 1.0 : smooth(clamp(1.0 - (t - c.end) / 0.26, 0, 1));
      const w = up * down;
      if (w > maxW) maxW = w;
    }
    return maxW;
  }

  function shotBgParams(shotType) {
    if (shotType === "speaker_closeup") return { blur: 4.5, dim: 0.86 };
    if (shotType === "over_shoulder_focus") return { blur: 2.2, dim: 0.92 };
    if (shotType === "prop_insert_closeup") return { blur: 7.0, dim: 0.66 };
    if (shotType === "poetic_intertitle") return { blur: 7.5, dim: 0.52 };
    return { blur: 0, dim: 1.0 };
  }

  function buildBgFilter(isProc, blurPx, dimMult) {
    const parts = [];
    if (!isProc && STYLE_BG_BASE_FILTER) {
      parts.push(STYLE_BG_BASE_FILTER);
    }
    if (blurPx > 0.02) {
      parts.push(`blur(${blurPx.toFixed(2)}px)`);
    }
    if (Math.abs(dimMult - 1.0) > 0.005) {
      parts.push(`brightness(${dimMult.toFixed(3)})`);
    }
    return parts.join(" ");
  }

  function hideBgSlot(slot) {
    const slide = slot === "b" ? bgSlideB : bgSlideA;
    const canvas = slot === "b" ? procBgCanvasB : procBgCanvasA;
    slide.style.display = "none";
    slide.style.opacity = "0";
    canvas.style.display = "none";
    canvas.style.opacity = "0";
  }

  function renderBgSlot(slot, bgRef, kbInput, localT, sceneDur, t, blurPx = 0, dimMult = 1.0, opacity = 1.0, extraDrift = 0) {
    const slide = slot === "b" ? bgSlideB : bgSlideA;
    const canvas = slot === "b" ? procBgCanvasB : procBgCanvasA;
    const ctx = slot === "b" ? procBgCtxB : procBgCtxA;

    if (!bgRef || opacity <= 0.0005) {
      hideBgSlot(slot);
      return;
    }

    const kb = kbInput || { z0: 1.02, z1: 1.07, x0: 0, x1: 0, y0: 0, y1: 0 };
    const p = clamp(localT / Math.max(sceneDur, 0.1), 0, 1);
    const z = lerp(kb.z0 ?? 1.02, kb.z1 ?? 1.07, p) + extraDrift * 0.006;
    const x = lerp(kb.x0 ?? 0, kb.x1 ?? 0, p) + extraDrift * 2.5;
    const y = lerp(kb.y0 ?? 0, kb.y1 ?? 0, p);

    if (isProcedural(bgRef)) {
      slide.style.display = "none";
      slide.style.opacity = "0";
      canvas.style.display = "block";
      canvas.style.opacity = opacity.toFixed(4);
      window.TheaterProceduralScenes.drawProceduralScene(ctx, bgRef, t, x * 2.2, y * 1.5);
      canvas.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${z.toFixed(4)})`;
      canvas.style.filter = buildBgFilter(true, blurPx, dimMult);
    } else {
      canvas.style.display = "none";
      canvas.style.opacity = "0";
      const resolvedUrl = resolveAsset(bgRef);
      if (slide.dataset.bgUrl !== resolvedUrl) {
        slide.style.backgroundImage = `url("${resolvedUrl}")`;
        slide.dataset.bgUrl = resolvedUrl;
      }
      slide.style.display = "block";
      slide.style.opacity = opacity.toFixed(4);
      slide.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${z.toFixed(4)})`;
      slide.style.filter = buildBgFilter(false, blurPx, dimMult);
    }
  }

  /* Calm, organic gait parameters (3.0-4.4 rad/s, 5-8px, zero quantized stepping) */
  function gaitParams(gait) {
    switch (gait) {
      case "bouncy":     return { idleAmp: 2.6, speakAmp: 7.4, speed: 4.0, tilt: 1.35 };
      case "energetic":  return { idleAmp: 3.0, speakAmp: 8.0, speed: 4.4, tilt: 1.65 };
      case "snappy":     return { idleAmp: 2.4, speakAmp: 6.4, speed: 4.1, tilt: 0.90 };
      case "glide":      return { idleAmp: 2.5, speakAmp: 5.2, speed: 3.0, tilt: 0.80 };
      case "gentle":     return { idleAmp: 2.2, speakAmp: 5.0, speed: 3.1, tilt: 0.70 };
      case "serene":     return { idleAmp: 1.8, speakAmp: 4.6, speed: 2.8, tilt: 0.60 };
      case "measured":   return { idleAmp: 2.0, speakAmp: 5.2, speed: 3.3, tilt: 0.90 };
      case "theatrical": return { idleAmp: 2.8, speakAmp: 7.6, speed: 3.9, tilt: 1.50 };
      default:           return { idleAmp: 2.4, speakAmp: 6.2, speed: 3.6, tilt: 1.10 };
    }
  }

  /* Axis 3: Organic living path motion + 10 smooth emotional poses */
  function computeActingKinematics(actor, localT, sceneDur, cueElapsed, speakW, g, idx, cueOverride) {
    const emotion = (cueOverride && cueOverride.emotion) || actor.emotion || "idle_calm";
    const emote = (cueOverride && cueOverride.emote) || actor.emote || "none";
    const motion = (cueOverride && cueOverride.motion) || actor.motion || "none";

    // Path motion: from_x -> to_x
    const baseXPct = clamp(actor.x ?? 50, 12, 88);
    let walkActive = false;
    let walkDir = 0;
    let walkEnv = 0;
    let xFrom = actor.from_x;
    let xTo = actor.to_x ?? baseXPct;

    if (motion === "enter_walk" && xFrom == null) {
      xFrom = baseXPct < 50 ? -8 : 108;
      xTo = baseXPct;
    } else if (motion === "exit_walk" && actor.to_x == null) {
      xFrom = baseXPct;
      xTo = baseXPct < 50 ? -10 : 110;
    } else if (motion === "step_closer") {
      xFrom = baseXPct;
      xTo = baseXPct < 50 ? Math.min(44, baseXPct + 8) : Math.max(56, baseXPct - 8);
    } else if (motion === "step_back") {
      xFrom = baseXPct;
      xTo = baseXPct < 50 ? Math.max(16, baseXPct - 7) : Math.min(84, baseXPct + 7);
    }

    let curXPct = baseXPct;
    if (xFrom != null && xTo != null && Math.abs(xTo - xFrom) > 0.5) {
      const walkStart = motion === "exit_walk" ? Math.max(0, sceneDur - 1.8) : 0.0;
      const walkDur = (motion === "step_closer" || motion === "step_back") ? 1.25 : 1.55;
      const wp = smooth((localT - walkStart) / walkDur);
      curXPct = lerp(xFrom, xTo, wp);
      if (wp > 0.01 && wp < 0.99) {
        walkActive = true;
        walkDir = xTo > xFrom ? 1 : -1;
        walkEnv = Math.sin(wp * Math.PI);
      }
    }

    // Smooth raised-cosine breathing & speaking (zero sharp |sin| cusps!)
    const phase = localT * g.speed + idx * 1.7;
    const idleDy = Math.sin(localT * 1.5 + idx * 2.0) * g.idleAmp;
    const speakDy = -(0.5 - 0.5 * Math.cos(phase)) * g.speakAmp;
    let dx = 0;
    let dy = lerp(idleDy, speakDy, speakW);
    let rot = Math.sin(phase * 0.5) * g.tilt * speakW;
    let scaleX = 1.0;
    let scaleY = 1.0;

    if (walkActive) {
      const walkDy = -(0.5 - 0.5 * Math.cos(localT * 8.0)) * 11;
      dy = lerp(dy, walkDy, walkEnv);
      rot = lerp(rot, walkDir * 2.4 + Math.sin(localT * 4.0) * 1.2, walkEnv);
    }

    // Apply 10 Emotional Poses (smooth organic curves)
    switch (emotion) {
      case "excited_hop": {
        const hop = 0.5 - 0.5 * Math.cos(localT * 4.2 + idx);
        dy -= hop * 11;
        rot += Math.sin(localT * 2.1 + idx) * 2.2;
        scaleY *= 1.0 + hop * 0.025;
        break;
      }
      case "curious_lean":
        rot += (curXPct < 50 ? 5.5 : -5.5) + Math.sin(localT * 1.8) * 1.0;
        dy -= 3;
        break;
      case "shy_sway":
        rot += Math.sin(localT * 2.0 + idx) * 3.8;
        scaleX *= 0.965;
        scaleY *= 0.965;
        break;
      case "sad_droop":
        dy += 12;
        rot += curXPct < 50 ? -2.8 : 2.8;
        scaleY *= 0.955;
        break;
      case "surprised_jolt": {
        const jolt = Math.exp(-Math.max(0, cueElapsed) * 3.0) * smooth(clamp(cueElapsed / 0.12, 0, 1));
        dy -= 18 * jolt;
        scaleY *= 1.0 + 0.06 * jolt;
        scaleX *= 1.0 - 0.02 * jolt;
        break;
      }
      case "proud_shine":
        dy -= 6;
        scaleX *= 1.04;
        scaleY *= 1.045;
        break;
      case "whisper_huddle":
        rot += curXPct < 50 ? 7.0 : -7.0;
        dy += 5;
        scaleX *= 0.975;
        break;
      case "hologram_float":
        dy = -18 + Math.sin(localT * 2.1 + idx) * 9;
        rot = Math.sin(localT * 1.2 + idx) * 1.2;
        break;
      case "tremble":
        dx += Math.sin(localT * 12.0 + idx * 3.1) * 2.0;
        rot += Math.cos(localT * 10.0) * 0.9;
        break;
      default:
        break;
    }

    // 180-degree screen-direction continuity: left actor faces right (flipped=false), right actor faces left (flipped=true)
    let flipped = baseXPct >= 50 ? true : Boolean(actor.flipped);
    if (baseXPct < 50 && actor.flipped === false) flipped = false;
    if (walkActive && walkDir !== 0) {
      flipped = walkDir < 0;
    }

    const speakScale = lerp(1.0, 1.035, speakW);
    return {
      xPct: curXPct,
      dx,
      dy,
      rot,
      scaleX: scaleX * speakScale,
      scaleY: scaleY * speakScale,
      flipped,
      emotion,
      emote,
    };
  }

  function applyActorTransform(wrap, geom, kin, opacity) {
    const posX = geom.cx - geom.wPx / 2 + kin.dx;
    const posY = geom.bottomY - geom.hPx + kin.dy;
    wrap.style.width = `${geom.wPx.toFixed(2)}px`;
    wrap.style.height = `${geom.hPx.toFixed(2)}px`;
    wrap.style.opacity = opacity.toFixed(4);
    wrap.style.zIndex = String(geom.zIndex || 10);
    wrap.style.transform = `translate3d(${posX.toFixed(2)}px, ${posY.toFixed(2)}px, 0) rotate(${kin.rot.toFixed(2)}deg) scale(${kin.scaleX.toFixed(4)}, ${kin.scaleY.toFixed(4)})`;
  }

  function buildActorEl(actor, geom, kin, opacity, t, extraClass = "") {
    const wrap = document.createElement("div");
    wrap.className = `actor-wrap emotion-${kin.emotion}` + (geom.isSpeaking ? " speaking" : "") + (extraClass ? ` ${extraClass}` : "");
    applyActorTransform(wrap, geom, kin, opacity);

    const shadow = document.createElement("div");
    shadow.className = "actor-shadow";
    wrap.appendChild(shadow);

    const img = document.createElement("img");
    img.className = "actor-img";
    img.src = resolveAsset(actor.cutout);
    img.alt = actor.name || "";
    if (kin.flipped) img.style.transform = "scaleX(-1)";
    wrap.appendChild(img);

    if (kin.emote && kin.emote !== "none" && window.TheaterProps && window.TheaterProps.createEmoteElement) {
      const em = window.TheaterProps.createEmoteElement(kin.emote, t);
      if (em) {
        if (kin.flipped) {
          em.style.right = "auto";
          em.style.left = "-58px";
        }
        wrap.appendChild(em);
      }
    }
    return wrap;
  }

  /* Persistent DOM Actor Pool: reuses <div> and <img> across frames whenever (shotMode, actorKeys) match */
  function syncActorPool(poolKey, specs, t) {
    if (poolKey !== actorPoolKey) {
      clearActorPool();
      actorPoolKey = poolKey;
      for (const sp of specs) {
        const wrap = document.createElement("div");
        const shadow = document.createElement("div");
        shadow.className = "actor-shadow";
        wrap.appendChild(shadow);

        const img = document.createElement("img");
        img.className = "actor-img";
        const cutoutUrl = resolveAsset(sp.actor.cutout);
        img.src = cutoutUrl;
        img.alt = sp.actor.name || "";
        wrap.appendChild(img);

        actorsLayer.appendChild(wrap);
        actorPool.set(sp.key, {
          wrap,
          shadow,
          img,
          cutoutUrl,
          emoteEl: null,
          emoteType: "none",
        });
      }
    }

    for (const sp of specs) {
      const entry = actorPool.get(sp.key);
      if (!entry) continue;
      const { actor, geom, kin, opacity, extraClass } = sp;
      entry.wrap.className =
        `actor-wrap emotion-${kin.emotion}` +
        (geom.isSpeaking ? " speaking" : "") +
        (extraClass ? ` ${extraClass}` : "");
      applyActorTransform(entry.wrap, geom, kin, opacity);

      const cutoutUrl = resolveAsset(actor.cutout);
      if (entry.cutoutUrl !== cutoutUrl) {
        entry.img.src = cutoutUrl;
        entry.cutoutUrl = cutoutUrl;
      }
      entry.img.style.transform = kin.flipped ? "scaleX(-1)" : "";

      const wantEmote = kin.emote && kin.emote !== "none" ? kin.emote : "none";
      if (wantEmote !== entry.emoteType) {
        if (entry.emoteEl && entry.emoteEl.parentNode) {
          entry.emoteEl.parentNode.removeChild(entry.emoteEl);
        }
        entry.emoteEl = null;
        entry.emoteType = wantEmote;
        if (wantEmote !== "none" && window.TheaterProps && window.TheaterProps.createEmoteElement) {
          const em = window.TheaterProps.createEmoteElement(wantEmote, t);
          if (em) {
            entry.wrap.appendChild(em);
            entry.emoteEl = em;
          }
        }
      }
      if (entry.emoteEl) {
        if (kin.flipped) {
          entry.emoteEl.style.right = "auto";
          entry.emoteEl.style.left = "-58px";
        } else {
          entry.emoteEl.style.left = "auto";
          entry.emoteEl.style.right = "-58px";
        }
        if (window.TheaterProps && window.TheaterProps.updateEmoteTransform) {
          window.TheaterProps.updateEmoteTransform(entry.emoteEl, t);
        }
      }
    }
  }

  function getActorAspect(cutout) {
    const im = IMG_CACHE.get(resolveAsset(cutout));
    return im && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 0.65;
  }

  function resolveBaseY(rawY) {
    let baseY = (clamp(rawY ?? 87, 76, 94) / 100) * 1080;
    if (STYLE.letterbox) baseY = Math.min(baseY, 960);
    if (STYLE.id === "stage_puppet_theater") baseY = Math.min(baseY, 995);
    return baseY;
  }

  /* ========================================================================
     Shot Grammar Renderers (All 8 Axes — Driven by visualCue + smooth weights)
     ======================================================================== */

  function renderStandardActors(scene, localT, sceneDur, visualCue, prevVisualCue, switchElapsed, t, shotType) {
    const g = gaitParams(STYLE.gait);
    const actorBoxes = new Map();
    const actors = scene.actors || [];

    const isSymmetricPair =
      shotType === "two_shot_stage" &&
      actors.length === 2 &&
      Math.abs((actors[0].x ?? 32) + (actors[1].x ?? 68) - 100) < 6;

    // Smoothly ease two_shot_stage foreground/midground depth weights over 0.36s
    const curLeadIdx = visualCue && actors.length === 2 && visualCue.actorId === actors[1].id ? 1 : 0;
    const prevLeadIdx = prevVisualCue && actors.length === 2 && prevVisualCue.actorId === actors[1].id ? 1 : curLeadIdx;
    const depthEase = smooth(clamp(switchElapsed / 0.36, 0, 1));

    const specs = [];
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      const spW = speakingWeight(a.id, scene, t);
      const isVisualTarget = Boolean(visualCue && visualCue.actorId === a.id);
      const cueElapsed = visualCue ? Math.max(0, t - visualCue.start) : 0;
      const cueAct = isVisualTarget && visualCue ? visualCue.acting : null;
      const kin = computeActingKinematics(a, localT, sceneDur, cueElapsed, spW, g, i, cueAct);

      // Strict 180-degree screen direction for standard two-actor scenes
      if (actors.length === 2 && !(a.motion && a.motion !== "none" && localT < 1.55)) {
        kin.flipped = (a.x ?? 50) >= 50;
      }

      let xPx = (kin.xPct / 100) * 1920;
      let bottomY = resolveBaseY(a.y);
      let hPx = clamp(a.h ?? 385, 260, 480);

      if (shotType === "establishing_wide") {
        hPx *= 0.86;
        bottomY = Math.min(bottomY, 955);
      } else if (isSymmetricPair) {
        const wPrev = i === prevLeadIdx ? 1.0 : 0.0;
        const wCur = i === curLeadIdx ? 1.0 : 0.0;
        const leadW = lerp(wPrev, wCur, depthEase);
        hPx *= lerp(0.91, 1.09, leadW);
        bottomY = Math.min(1005, bottomY + lerp(-24, 18, leadW));
        xPx += i === 0 ? lerp(55, -42, leadW) : lerp(-55, 42, leadW);
      }

      const enterDur = 0.70;
      const enterP = smooth(localT / enterDur);
      let xOff = 0;
      let opacity = 1;
      if (!a.motion || a.motion === "none") {
        if (a.enterFrom === "left") {
          xOff = lerp(-240, 0, enterP);
          opacity = enterP;
        } else if (a.enterFrom === "right") {
          xOff = lerp(240, 0, enterP);
          opacity = enterP;
        } else if (a.enterFrom === "fade") {
          opacity = enterP;
        }
      }

      const wPx = hPx * getActorAspect(a.cutout);
      const geom = { cx: xPx + xOff, bottomY, hPx, wPx, isSpeaking: spW > 0.35, zIndex: spW > 0.35 ? 20 : 10 + i };
      specs.push({ key: `${a.id}_${i}`, actor: a, geom, kin, opacity, extraClass: "" });
      actorBoxes.set(a.id, { cx: geom.cx, topY: bottomY - hPx, bottomY, w: wPx, h: hPx });
    }

    const poolKey = `${shotType}:${scene.id}:${specs.map((s) => s.key).join(",")}`;
    syncActorPool(poolKey, specs, t);
    return actorBoxes;
  }

  function renderSpeakerCloseup(scene, localT, sceneDur, visualCue, t) {
    const g = gaitParams(STYLE.gait);
    const actors = scene.actors || [];
    const speaker = (visualCue && actors.find((a) => a.id === visualCue.actorId)) || actors[0];
    const actorBoxes = new Map();
    if (!speaker) {
      clearActorPool();
      return { actorBoxes, bubbleHint: null };
    }

    const cueElapsed = visualCue ? Math.max(0, t - visualCue.start) : localT;
    const punchP = smooth(clamp(cueElapsed / 0.38, 0, 1));
    const spW = speakingWeight(speaker.id, scene, t);
    const kin = computeActingKinematics(speaker, localT, sceneDur, cueElapsed, spW, g, 0, visualCue ? visualCue.acting : null);

    // 180-degree screen-direction continuity: left actor stays left facing right, right actor stays right facing left
    const onLeft = (speaker.x ?? 35) < 50;
    kin.flipped = !onLeft;
    const cx = onLeft ? 620 : 1300;
    const hPx = lerp(640, 740, punchP);
    const wPx = hPx * getActorAspect(speaker.cutout);
    const bottomY = STYLE.letterbox ? 1140 : 1220;

    const rim = document.createElement("div");
    rim.className = "closeup-rim-vignette";
    rim.style.setProperty("--focus-x", onLeft ? "34%" : "66%");
    shotSpecialLayer.appendChild(rim);

    const geom = { cx, bottomY, hPx, wPx, isSpeaking: spW > 0.35, zIndex: 25 };
    syncActorPool(`speaker_closeup:${scene.id}:${speaker.id}`, [{ key: speaker.id, actor: speaker, geom, kin, opacity: 1.0, extraClass: "" }], t);
    actorBoxes.set(speaker.id, { cx, topY: bottomY - hPx, bottomY, w: wPx, h: hPx });

    const bubbleHint = {
      left: onLeft ? 1040 : 170,
      top: STYLE.letterbox ? 260 : 250,
      maxWidth: 670,
      anchorX: cx,
      sideTail: onLeft ? "left" : "right",
    };
    return { actorBoxes, bubbleHint };
  }

  function renderOverShoulderFocus(scene, localT, sceneDur, visualCue, t) {
    const g = gaitParams(STYLE.gait);
    const actors = scene.actors || [];
    const actorBoxes = new Map();
    if (actors.length === 0) {
      clearActorPool();
      return { actorBoxes, bubbleHint: null };
    }

    const speaker = (visualCue && actors.find((a) => a.id === visualCue.actorId)) || actors[0];
    const listener = actors.find((a) => a.id !== speaker.id) || null;
    const cueElapsed = visualCue ? Math.max(0, t - visualCue.start) : localT;

    // 180-degree continuity: respect stage left (<50) vs stage right (>=50)
    const speakerOnRight = (speaker.x ?? 65) >= 50;
    const spW = speakingWeight(speaker.id, scene, t);
    const spKin = computeActingKinematics(speaker, localT, sceneDur, cueElapsed, spW, g, 0, visualCue ? visualCue.acting : null);
    spKin.flipped = speakerOnRight;
    const spH = 515;
    const spWpx = spH * getActorAspect(speaker.cutout);
    const spCx = speakerOnRight ? 1190 : 730;
    const spBottomY = STYLE.letterbox ? 965 : 1015;

    const specs = [
      {
        key: `sp_${speaker.id}`,
        actor: speaker,
        geom: { cx: spCx, bottomY: spBottomY, hPx: spH, wPx: spWpx, isSpeaking: spW > 0.35, zIndex: 18 },
        kin: spKin,
        opacity: 1.0,
        extraClass: "",
      },
    ];
    actorBoxes.set(speaker.id, { cx: spCx, topY: spBottomY - spH, bottomY: spBottomY, w: spWpx, h: spH });

    if (listener) {
      const liKin = computeActingKinematics(listener, localT, sceneDur, cueElapsed, 0, g, 1, null);
      liKin.emote = "none";
      liKin.flipped = !speakerOnRight;
      const liH = 840;
      const liW = liH * getActorAspect(listener.cutout);
      const liCx = speakerOnRight ? 235 : 1685;
      const liBottomY = 1280;
      specs.push({
        key: `li_${listener.id}`,
        actor: listener,
        geom: { cx: liCx, bottomY: liBottomY, hPx: liH, wPx: liW, isSpeaking: false, zIndex: 28 },
        kin: liKin,
        opacity: 0.96,
        extraClass: "ots-foreground",
      });
    }

    const poolKey = `over_shoulder_focus:${scene.id}:${specs.map((s) => s.key).join(",")}`;
    syncActorPool(poolKey, specs, t);
    return { actorBoxes, bubbleHint: null };
  }

  function renderSplitDiptych(scene, localT, sceneDur, visualCue, t) {
    clearActorPool();
    const g = gaitParams(STYLE.gait);
    const actors = scene.actors || [];
    const actorBoxes = new Map();
    const cueElapsed = visualCue ? Math.max(0, t - visualCue.start) : localT;

    const container = document.createElement("div");
    container.className = "diptych-container";

    const leftBg = scene.bg;
    const rightBg = scene.splitBg || scene.bg;
    const leftLight = scene.lighting || "dim_indoor";
    const rightLight = scene.splitLighting || (leftLight === "dim_indoor" ? "morning_gold" : "golden_hour");

    const speakerId = visualCue ? visualCue.actorId : null;
    const aLeft = actors[0] || null;
    const aRight = actors[1] || null;

    const buildPane = (side, bgRef, lightingId, actor, dimmed, idx) => {
      const pane = document.createElement("div");
      pane.className = `diptych-pane ${side}` + (dimmed ? " dimmed" : "");

      if (isProcedural(bgRef)) {
        const c = document.createElement("canvas");
        c.className = "diptych-proc-canvas";
        c.width = 1920;
        c.height = 1080;
        const cctx = c.getContext("2d");
        window.TheaterProceduralScenes.drawProceduralScene(cctx, bgRef, t, side === "left" ? -18 : 18, 0);
        window.TheaterFX.drawLighting(cctx, lightingId, t);
        pane.appendChild(c);
      } else {
        const bg = document.createElement("div");
        bg.className = "diptych-bg";
        bg.style.backgroundImage = `url("${resolveAsset(bgRef)}")`;
        bg.style.transform = `scale(1.06) translate3d(${side === "left" ? -30 : 30}px, 0, 0)`;
        pane.appendChild(bg);
        const tint = document.createElement("canvas");
        tint.className = "diptych-proc-canvas";
        tint.width = 1920;
        tint.height = 1080;
        window.TheaterFX.drawLighting(tint.getContext("2d"), lightingId, t);
        tint.style.zIndex = "2";
        pane.appendChild(tint);
      }

      if (actor) {
        const spW = speakingWeight(actor.id, scene, t);
        const isSp = Boolean(speakerId && speakerId === actor.id);
        const kin = computeActingKinematics(actor, localT, sceneDur, cueElapsed, spW, g, idx, isSp && visualCue ? visualCue.acting : null);
        kin.flipped = side === "right";
        const hPx = 500;
        const wPx = hPx * getActorAspect(actor.cutout);
        const cx = side === "left" ? 470 : 1450;
        const bottomY = STYLE.letterbox ? 965 : 1020;
        const el = buildActorEl(actor, { cx, bottomY, hPx, wPx, isSpeaking: spW > 0.35, zIndex: 5 }, kin, 1.0, t);
        pane.appendChild(el);
        actorBoxes.set(actor.id, { cx, topY: bottomY - hPx, bottomY, w: wPx, h: hPx });
      }
      return pane;
    };

    const leftDim = Boolean(speakerId && aRight && speakerId === aRight.id);
    const rightDim = Boolean(speakerId && aLeft && speakerId === aLeft.id);
    container.appendChild(buildPane("left", leftBg, leftLight, aLeft, leftDim, 0));
    container.appendChild(buildPane("right", rightBg, rightLight, aRight, rightDim, 1));

    const divEl = document.createElement("div");
    divEl.className = "diptych-divider";
    container.appendChild(divEl);

    if (scene.splitLabels && scene.splitLabels.length === 2) {
      const l1 = document.createElement("div");
      l1.className = "diptych-label left";
      l1.textContent = scene.splitLabels[0];
      const l2 = document.createElement("div");
      l2.className = "diptych-label right";
      l2.textContent = scene.splitLabels[1];
      container.appendChild(l1);
      container.appendChild(l2);
    }

    shotSpecialLayer.appendChild(container);
    return { actorBoxes, bubbleHint: null };
  }

  function renderComicPanelGrid(scene, localT, visualCue, t) {
    clearActorPool();
    const scCues = getSceneCues(scene.id);
    const actors = scene.actors || [];

    const backdrop = document.createElement("div");
    backdrop.className = "comic-grid-backdrop";
    shotSpecialLayer.appendChild(backdrop);

    const wrap = document.createElement("div");
    wrap.className = "comic-grid-wrap";

    const panelCount = scCues.length >= 3 ? 3 : 2;
    let activeIdx = scCues.findIndex((c) => visualCue && c.id === visualCue.id);
    if (activeIdx < 0) activeIdx = Math.min(panelCount - 1, Math.floor((localT / Math.max(0.1, scene.end - scene.start)) * panelCount));
    const shownCount = Math.max(panelCount === 2 ? 2 : 1, Math.min(panelCount, activeIdx + 1));

    const tilts = panelCount === 3 ? [-1.6, 0.8, 1.8] : [-1.4, 1.4];

    for (let i = 0; i < panelCount; i++) {
      const cue = scCues[i] || scCues[scCues.length - 1] || null;
      const revealed = i < shownCount;
      const isCurrent = i === Math.min(activeIdx, panelCount - 1);

      const panel = document.createElement("div");
      panel.className = "comic-panel" + (isCurrent ? " active" : "") + (!isCurrent && revealed ? " past" : "");
      const popScale = revealed ? (isCurrent ? 1.02 : 0.98) : 0.90;
      panel.style.opacity = revealed ? "1" : "0.18";
      panel.style.transform = `rotate(${tilts[i % tilts.length]}deg) scale(${popScale})`;

      if (isProcedural(scene.bg)) {
        const cv = document.createElement("canvas");
        cv.className = "comic-panel-canvas";
        cv.width = 1920;
        cv.height = 1080;
        window.TheaterProceduralScenes.drawProceduralScene(cv.getContext("2d"), scene.bg, t + i * 0.5, (i - 1) * 35, 0);
        panel.appendChild(cv);
      } else {
        const bg = document.createElement("div");
        bg.className = "comic-panel-bg";
        bg.style.backgroundImage = `url("${resolveAsset(scene.bg)}")`;
        bg.style.backgroundPosition = `${20 + i * 30}% center`;
        bg.style.transform = "scale(1.16)";
        panel.appendChild(bg);
      }

      const panelActor = (cue && actors.find((a) => a.id === cue.actorId)) || actors[i % Math.max(1, actors.length)];
      if (panelActor && revealed) {
        const im = document.createElement("img");
        im.className = "comic-panel-actor";
        im.src = resolveAsset(panelActor.cutout);
        im.alt = panelActor.name || "";
        if (i % 2 === 1) im.style.transform = "translateX(-50%) scaleX(-1)";
        panel.appendChild(im);

        const emoteName = (cue && cue.acting && cue.acting.emote) || panelActor.emote;
        if (isCurrent && emoteName && emoteName !== "none" && window.TheaterProps.createEmoteElement) {
          const em = window.TheaterProps.createEmoteElement(emoteName, t);
          if (em) {
            em.style.top = "120px";
            em.style.right = "46px";
            panel.appendChild(em);
          }
        }
      }

      const num = document.createElement("div");
      num.className = "comic-panel-num";
      num.textContent = `PANEL ${i + 1}`;
      panel.appendChild(num);

      if (cue && revealed) {
        const cap = document.createElement("div");
        cap.className = "comic-panel-caption";
        const spPrefix = cue.speakerName ? `${cue.speakerName}: ` : "";
        cap.textContent = spPrefix + (cue.bubble || cue.subtitle || "");
        panel.appendChild(cap);
      }
      wrap.appendChild(panel);
    }

    shotSpecialLayer.appendChild(wrap);
    return { actorBoxes: new Map(), suppressFloatingBubble: true, suppressSubtitle: true };
  }

  function renderPropInsertCloseup(scene, localT, visualCue, t) {
    clearActorPool();
    propsLayer.innerHTML = "";

    const prop = (visualCue && visualCue.prop) || (scene.props && scene.props[0]) || null;
    const actors = scene.actors || [];
    const speaker = (visualCue && actors.find((a) => a.id === visualCue.actorId)) || actors[0] || null;
    const cueElapsed = visualCue ? Math.max(0, t - visualCue.start) : localT;
    const zoomP = easeOutBack(clamp(cueElapsed / 0.38, 0, 1));
    const gentleFloat = Math.sin(t * 1.6) * 3.5;

    const stageDiv = document.createElement("div");
    stageDiv.className = "prop-insert-stage";

    const med = document.createElement("div");
    med.className = "prop-insert-medallion";
    med.style.marginLeft = speaker ? "220px" : "0px";
    med.style.transform = `translate3d(0, ${gentleFloat.toFixed(2)}px, 0) scale(${lerp(0.86, 1.0, clamp(zoomP, 0, 1.04)).toFixed(4)})`;

    const art = document.createElement("div");
    art.className = "prop-insert-artwork";
    if (prop && prop.kind === "svg" && prop.svg && window.TheaterProps.parseSafeSvg) {
      const svgEl = window.TheaterProps.parseSafeSvg(prop.svg);
      if (svgEl) art.appendChild(svgEl);
    } else if (prop && prop.image) {
      const im = document.createElement("img");
      im.src = resolveAsset(prop.image);
      im.alt = prop.caption || "story prop";
      art.appendChild(im);
    } else {
      const fallbackSvg = window.TheaterProps.parseSafeSvg(
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 220 220'>" +
        "<circle cx='110' cy='110' r='86' fill='#fef08a' stroke='#d97706' stroke-width='8'/>" +
        "<polygon points='110,36 130,86 184,90 142,124 156,176 110,146 64,176 78,124 36,90 90,86' fill='#f59e0b' stroke='#92400e' stroke-width='5'/>" +
        "</svg>"
      );
      if (fallbackSvg) art.appendChild(fallbackSvg);
    }
    med.appendChild(art);

    const lbl = document.createElement("div");
    lbl.className = "prop-insert-label";
    lbl.textContent = (prop && prop.caption) || scene.name || "Close-Up";
    med.appendChild(lbl);
    stageDiv.appendChild(med);

    if (speaker) {
      const port = document.createElement("div");
      port.className = "prop-insert-portrait";
      const im = document.createElement("img");
      im.src = resolveAsset(speaker.cutout);
      im.alt = speaker.name || "";
      port.appendChild(im);
      const nm = document.createElement("div");
      nm.className = "prop-insert-portrait-name";
      nm.textContent = speaker.name || "";
      port.appendChild(nm);
      stageDiv.appendChild(port);

      const emoteName = (visualCue && visualCue.acting && visualCue.acting.emote) || speaker.emote;
      if (emoteName && emoteName !== "none" && window.TheaterProps.createEmoteElement) {
        const emWrap = document.createElement("div");
        emWrap.className = "prop-insert-portrait-emote";
        const em = window.TheaterProps.createEmoteElement(emoteName, t);
        if (em) {
          em.style.position = "static";
          emWrap.appendChild(em);
          stageDiv.appendChild(emWrap);
        }
      }
    }

    shotSpecialLayer.appendChild(stageDiv);

    const bubbleHint = speaker
      ? { left: 74, top: STYLE.letterbox ? 430 : 465, maxWidth: 550, anchorX: 194 }
      : null;
    return { actorBoxes: new Map(), bubbleHint };
  }

  function renderBubble(activeCue, actorBoxes, t, bubbleHint) {
    bubbleLayer.innerHTML = "";
    if (!activeCue || !activeCue.bubble) return false;

    const cueElapsed = t - activeCue.start;
    const cueRem = activeCue.end - t;
    const popIn = easeOutBack(clamp(cueElapsed / 0.24, 0, 1));
    const fadeOut = smooth(clamp(cueRem / 0.22, 0, 1));
    const scale = lerp(0.88, 1.0, clamp(popIn, 0, 1.05));
    const opacity = smooth(clamp(cueElapsed / 0.16, 0, 1)) * fadeOut;

    const isThought = activeCue.kind === "thought";
    const bubble = document.createElement("div");
    bubble.className = "speech-bubble" + (isThought ? " thought" : "");
    if (bubbleHint && bubbleHint.maxWidth) {
      bubble.style.maxWidth = `${bubbleHint.maxWidth}px`;
    }

    if (activeCue.speakerName) {
      const sp = document.createElement("div");
      sp.className = "bubble-speaker";
      sp.textContent = activeCue.speakerName;
      bubble.appendChild(sp);
    }

    const txt = document.createElement("div");
    txt.className = "bubble-text";
    txt.textContent = activeCue.bubble;
    bubble.appendChild(txt);

    bubble.style.visibility = "hidden";
    bubble.style.left = "0px";
    bubble.style.top = "0px";
    bubbleLayer.appendChild(bubble);
    const bw = bubble.offsetWidth || 460;
    const bh = bubble.offsetHeight || 130;

    const safeLeft = STYLE.id === "stage_puppet_theater" ? 185 : 70;
    const safeRight = STYLE.id === "stage_puppet_theater" ? 1920 - 185 : 1920 - 70;
    const safeTop = STYLE.letterbox ? 118 : 108;
    const safeBottom = STYLE.letterbox ? 1080 - 165 : 1080 - 135;

    let left, top, anchorX;
    const box = activeCue.actorId ? actorBoxes.get(activeCue.actorId) : null;
    if (bubbleHint) {
      left = clamp(bubbleHint.left, safeLeft, safeRight - bw);
      top = clamp(bubbleHint.top, safeTop, safeBottom - bh);
      anchorX = bubbleHint.anchorX ?? (left + bw / 2);
    } else {
      anchorX = box ? box.cx : 960;
      left = clamp(anchorX - bw / 2, safeLeft, safeRight - bw);
      const desiredTop = box ? box.topY - bh - 62 : 170;
      top = clamp(desiredTop, safeTop, safeBottom - bh);
    }

    const tailLocalX = clamp(anchorX - left, 48, bw - 48);
    if (isThought) {
      const dots = document.createElement("div");
      dots.className = "bubble-thought-dots";
      dots.style.left = `${(tailLocalX - 10).toFixed(1)}px`;
      dots.innerHTML =
        `<div class="bubble-thought-dot" style="width:16px;height:16px;"></div>` +
        `<div class="bubble-thought-dot" style="width:10px;height:10px;"></div>`;
      bubble.appendChild(dots);
    } else if (box || bubbleHint) {
      const tail = document.createElement("div");
      tail.className = "bubble-tail";
      tail.style.left = `${(tailLocalX - 12).toFixed(1)}px`;
      bubble.appendChild(tail);
    }

    const comicTilt = STYLE.id === "comic_pop" ? (anchorX < 960 ? -1.4 : 1.4) : 0;
    bubble.style.visibility = "visible";
    bubble.style.left = `${left.toFixed(1)}px`;
    bubble.style.top = `${top.toFixed(1)}px`;
    bubble.style.opacity = opacity.toFixed(4);
    bubble.style.transform = `rotate(${comicTilt}deg) scale(${scale.toFixed(4)})`;
    return true;
  }

  function renderSubtitle(activeCue, t, bubbleShown, forceSuppress = false) {
    if (forceSuppress || !activeCue || !activeCue.subtitle) {
      subtitlePill.style.opacity = "0";
      return;
    }
    const mode = TL.subtitleMode || "auto_smart";
    if (mode === "auto_smart" && bubbleShown) {
      subtitlePill.style.opacity = "0";
      return;
    }
    if (mode === "narration_only" && activeCue.kind !== "narration") {
      subtitlePill.style.opacity = "0";
      return;
    }
    const fi = smooth(clamp((t - activeCue.start) / 0.16, 0, 1));
    const fo = smooth(clamp((activeCue.end - t) / 0.18, 0, 1));
    subtitlePill.textContent = activeCue.subtitle;
    subtitlePill.style.opacity = (fi * fo).toFixed(4);
  }

  function renderKineticCallout(activeCue, t) {
    kineticCalloutLayer.innerHTML = "";
    if (!activeCue || !activeCue.kineticCallout) return;
    const elapsed = t - activeCue.start;
    const rem = activeCue.end - t;
    const sc = easeOutBack(clamp(elapsed / 0.25, 0, 1));
    const op = smooth(clamp(elapsed / 0.16, 0, 1)) * smooth(clamp(rem / 0.22, 0, 1));
    const el = document.createElement("div");
    el.className = "kinetic-callout";
    el.textContent = activeCue.kineticCallout;
    el.style.opacity = op.toFixed(4);
    el.style.transform = `rotate(-2.2deg) scale(${lerp(0.76, 1.0, clamp(sc, 0, 1.08)).toFixed(4)})`;
    kineticCalloutLayer.appendChild(el);
  }

  /* Render a scene's foreground content (actors, props, special shot, FX, bubbles/subtitles) */
  function renderSceneContent(scene, index, t, opts = {}) {
    const localT = Math.max(0, t - scene.start);
    const sceneDur = Math.max(0.1, scene.end - scene.start);
    const extraDrift = Math.max(0, t - scene.end);
    const isCreditsBackdrop = Boolean(opts.isCreditsBackdrop);
    const isTitlePreview = Boolean(opts.isTitlePreview);
    const contentAlpha = opts.contentAlpha !== undefined ? opts.contentAlpha : 1.0;

    const { visualCue, prevVisualCue, switchElapsed } = resolveVisualCue(scene, isTitlePreview ? scene.start : t);
    const activeCue = (isCreditsBackdrop || isTitlePreview) ? null : findActiveCue(t);

    const shotType = (visualCue && visualCue.shotType) || scene.shotType || "two_shot_stage";
    const prevShotType = prevVisualCue ? ((prevVisualCue.shotType) || scene.shotType || "two_shot_stage") : shotType;
    const lightingId = (visualCue && visualCue.lighting) || scene.lighting || null;
    const prevLightingId = prevVisualCue ? ((prevVisualCue.lighting) || scene.lighting || null) : lightingId;
    const fxList = Array.isArray(scene.fx) && scene.fx.length ? scene.fx : (STYLE.default_fx || []);

    const shotChanged = Boolean(prevVisualCue && prevShotType !== shotType);
    const blurDimP = (shotChanged || (prevVisualCue && prevLightingId !== lightingId))
      ? smooth(clamp(switchElapsed / 0.32, 0, 1))
      : 1.0;

    const prevBgP = shotBgParams(prevShotType);
    const curBgP = shotBgParams(shotType);
    const bgBlur = lerp(prevBgP.blur, curBgP.blur, blurDimP);
    const bgDim = lerp(prevBgP.dim, curBgP.dim, blurDimP);

    // Subtle 0.24s optical cut-softening cross-ease on within-scene shot switches
    let cutOpacityMult = 1.0;
    let cutVeilAlpha = 0.0;
    if (!isTitlePreview && !isCreditsBackdrop && shotChanged && switchElapsed >= 0 && switchElapsed < 0.24) {
      const cutP = smooth(clamp(switchElapsed / 0.24, 0, 1));
      cutOpacityMult = lerp(0.84, 1.0, cutP);
      cutVeilAlpha = 0.18 * (1.0 - cutP);
      const cutZoom = lerp(1.016, 1.0, cutP);
      cameraRig.style.transform = `scale(${cutZoom.toFixed(4)})`;
    } else {
      cameraRig.style.transform = "";
    }

    const effContentAlpha = clamp(contentAlpha * cutOpacityMult, 0, 1);

    // Background rendering (skipped if caller manages dual-layer crossfade)
    if (!opts.skipBackground) {
      if (shotType !== "split_diptych" && shotType !== "comic_panel_grid") {
        renderBgSlot("a", scene.bg, scene.kenBurns, localT, sceneDur, t, bgBlur, bgDim, 1.0, extraDrift);
        hideBgSlot("b");
      } else {
        hideBgSlot("a");
        hideBgSlot("b");
      }
    }

    if (!opts.skipFX) {
      window.TheaterFX.drawSceneFX(
        fxBgCtx,
        fxFgCtx,
        fxList,
        t,
        shotType === "split_diptych" ? null : lightingId,
        shotType === "split_diptych" ? null : prevLightingId,
        blurDimP
      );
    }

    if (cutVeilAlpha > 0.002) {
      fxFgCtx.save();
      fxFgCtx.fillStyle = `rgba(12, 16, 28, ${cutVeilAlpha.toFixed(4)})`;
      fxFgCtx.fillRect(0, 0, 1920, 1080);
      fxFgCtx.restore();
    }

    if (shotType === "poetic_intertitle") {
      clearActorPool();
      propsLayer.innerHTML = "";
      bubbleLayer.innerHTML = "";
      subtitlePill.style.opacity = "0";
      sceneBadge.style.opacity = "0";

      const cueElapsed = visualCue ? Math.max(0, t - visualCue.start) : localT;
      const isLastScene = index === (TL.scenes || []).length - 1;
      const inAlpha = smooth(clamp(cueElapsed / 0.45, 0, 1));
      // Keep the final-scene matte steady through Credits dissolve (zero bright-room flash-through),
      // while fading only the kicker/quote text cleanly before ca.start (zero text overlap).
      const outAlpha = isLastScene ? 1.0 : effContentAlpha;
      const preCreditsTextFade = isLastScene
        ? smooth(clamp(((scene.end - 0.05) - t) / 0.50, 0, 1))
        : 1.0;
      intertitleKicker.textContent = scene.name || "";
      intertitleText.textContent = (visualCue && (visualCue.subtitle || visualCue.bubble)) || scene.intertitle || scene.name || "";
      const ls = lerp(0.06, 0.03, smooth(cueElapsed / 1.2));
      const driftY = Math.sin(t * 0.8) * 3.0 + lerp(14, 0, smooth(cueElapsed / 0.65));
      intertitleText.style.letterSpacing = `${ls.toFixed(3)}em`;
      intertitleText.style.transform = `translate3d(0, ${driftY.toFixed(2)}px, 0)`;
      intertitleKicker.style.opacity = preCreditsTextFade.toFixed(4);
      intertitleText.style.opacity = preCreditsTextFade.toFixed(4);
      intertitleLayer.style.opacity = (inAlpha * outAlpha).toFixed(4);
      actorsLayer.style.opacity = "0";
      propsLayer.style.opacity = "0";
      shotSpecialLayer.style.opacity = "0";
    } else {
      intertitleLayer.style.opacity = "0";
      intertitleKicker.style.opacity = "1";
      intertitleText.style.opacity = "1";
      actorsLayer.style.opacity = effContentAlpha.toFixed(4);
      propsLayer.style.opacity = effContentAlpha.toFixed(4);
      shotSpecialLayer.style.opacity = effContentAlpha.toFixed(4);

      let actorBoxes = new Map();
      let bubbleHint = null;
      let suppressFloatingBubble = isCreditsBackdrop || isTitlePreview;
      let suppressSubtitle = isCreditsBackdrop || isTitlePreview;

      const evalLocalT = isTitlePreview ? 0 : localT;
      if (shotType === "speaker_closeup") {
        propsLayer.innerHTML = "";
        const res = renderSpeakerCloseup(scene, evalLocalT, sceneDur, visualCue, t);
        actorBoxes = res.actorBoxes;
        bubbleHint = res.bubbleHint;
      } else if (shotType === "over_shoulder_focus") {
        propsLayer.innerHTML = "";
        const res = renderOverShoulderFocus(scene, evalLocalT, sceneDur, visualCue, t);
        actorBoxes = res.actorBoxes;
        bubbleHint = res.bubbleHint;
      } else if (shotType === "split_diptych") {
        propsLayer.innerHTML = "";
        const res = renderSplitDiptych(scene, evalLocalT, sceneDur, visualCue, t);
        actorBoxes = res.actorBoxes;
        bubbleHint = res.bubbleHint;
      } else if (shotType === "comic_panel_grid") {
        propsLayer.innerHTML = "";
        const res = renderComicPanelGrid(scene, evalLocalT, visualCue, t);
        actorBoxes = res.actorBoxes;
        suppressFloatingBubble = true;
        suppressSubtitle = true;
      } else if (shotType === "prop_insert_closeup") {
        const res = renderPropInsertCloseup(scene, evalLocalT, visualCue, t);
        actorBoxes = res.actorBoxes;
        bubbleHint = res.bubbleHint;
      } else {
        window.TheaterProps.renderProps(propsLayer, scene.props || [], evalLocalT, resolveAsset);
        actorBoxes = renderStandardActors(scene, evalLocalT, sceneDur, visualCue, prevVisualCue, switchElapsed, t, shotType);
      }

      let bubbleShown = false;
      if (!suppressFloatingBubble) {
        bubbleShown = renderBubble(activeCue, actorBoxes, t, bubbleHint);
      } else {
        bubbleLayer.innerHTML = "";
      }
      renderSubtitle(activeCue, t, bubbleShown, suppressSubtitle);
      if (!isCreditsBackdrop && !isTitlePreview) {
        renderKineticCallout(activeCue, t);
      }

      if (!isCreditsBackdrop && !isTitlePreview && scene.name) {
        sceneBadge.textContent = scene.name;
        const bIn = smooth(clamp(localT / 0.45, 0, 1));
        const bOut = smooth(clamp((scene.end - t) / 0.45, 0, 1));
        sceneBadge.style.opacity = (bIn * bOut * 0.96).toFixed(4);
      } else {
        sceneBadge.style.opacity = "0";
      }

      if (!isTitlePreview && scene.intertitle && scene.tailBlackHold > 0 && t >= scene.end - scene.tailBlackHold) {
        const isLastScene = index === (TL.scenes || []).length - 1;
        const itT = t - (scene.end - scene.tailBlackHold);
        const itIn = smooth(clamp(itT / 0.45, 0, 1));
        const itOut = isLastScene ? 1.0 : effContentAlpha;
        const preCreditsTextFade = isLastScene
          ? smooth(clamp(((scene.end - 0.05) - t) / 0.50, 0, 1))
          : 1.0;
        intertitleKicker.textContent = "";
        intertitleText.textContent = scene.intertitle;
        intertitleText.style.transform = `translate3d(0, ${(Math.sin(t * 0.8) * 3.0).toFixed(2)}px, 0)`;
        intertitleKicker.style.opacity = preCreditsTextFade.toFixed(4);
        intertitleText.style.opacity = preCreditsTextFade.toFixed(4);
        intertitleLayer.style.opacity = (itIn * itOut).toFixed(4);
      }
    }

    return { visualCue, activeCue, shotType, lightingId, bgBlur, bgDim };
  }

  function render(t) {
    if (!TL) return;
    const ta = TL.titleAct || { start: 0, end: 3.2 };
    const ca = TL.creditsAct || { start: TL.totalDuration - 4.0, end: TL.totalDuration };
    const scenes = TL.scenes || [];

    shotSpecialLayer.innerHTML = "";
    kineticCalloutLayer.innerHTML = "";
    cameraRig.style.transform = "";

    // 1. Title Act (with 0.80s seamless dissolve into Scene 1)
    if (t < ta.end) {
      const firstScene = scenes[0] || { id: "s1", bg: TL.titleBg, fx: STYLE.default_fx, start: ta.end, end: ta.end + 5, kenBurns: null, actors: [], props: [] };
      const titleBg = TL.titleBg || firstScene.bg;
      const overlapDur = Math.min(0.80, Math.max(0.25, (ta.end - ta.start) * 0.4));
      const overlapStart = ta.end - overlapDur;
      const titleOutP = t >= overlapStart ? smooth(clamp((t - overlapStart) / overlapDur, 0, 1)) : 0.0;
      const fi = smooth(clamp(t / 0.65, 0, 1));

      creditsCard.style.opacity = "0";
      if (creditsInner) creditsInner.style.transform = "";
      transCtx.clearRect(0, 0, 1920, 1080);

      const s1Vis = resolveVisualCue(firstScene, firstScene.start);
      const s1Shot = (s1Vis.visualCue && s1Vis.visualCue.shotType) || firstScene.shotType || "two_shot_stage";
      const s1BgP = shotBgParams(s1Shot);
      const s1Kb = firstScene.kenBurns || { z0: 1.02, z1: 1.07, x0: 0, x1: 0, y0: 0, y1: 0 };

      if (titleOutP > 0.001 && scenes.length > 0) {
        const curBlur = lerp(6.0, s1BgP.blur, titleOutP);
        const curDim = lerp(0.76, s1BgP.dim, titleOutP);
        if (titleBg === firstScene.bg) {
          // Ease smoothly from Title's framing into Scene 1's exact opening Ken Burns frame
          const zNow = lerp(1.06, s1Kb.z0 ?? 1.02, titleOutP);
          const xNow = lerp(0, s1Kb.x0 ?? 0, titleOutP);
          const yNow = lerp(0, s1Kb.y0 ?? 0, titleOutP);
          renderBgSlot("a", firstScene.bg, { z0: zNow, z1: zNow, x0: xNow, x1: xNow, y0: yNow, y1: yNow }, 0, 1, t, curBlur, curDim, 1.0);
          hideBgSlot("b");
        } else {
          renderBgSlot("a", titleBg, { z0: 1.04, z1: 1.08, x0: 0, x1: 0, y0: 0, y1: 0 }, t, ta.end, t, 6.0, 0.76, 1.0);
          renderBgSlot("b", firstScene.bg, { z0: s1Kb.z0 ?? 1.02, z1: s1Kb.z0 ?? 1.02, x0: s1Kb.x0 ?? 0, x1: s1Kb.x0 ?? 0, y0: s1Kb.y0 ?? 0, y1: s1Kb.y0 ?? 0 }, 0, 1, t, curBlur, curDim, titleOutP);
        }
        const s1Fx = Array.isArray(firstScene.fx) && firstScene.fx.length ? firstScene.fx : (STYLE.default_fx || []);
        const s1Light = (s1Vis.visualCue && s1Vis.visualCue.lighting) || firstScene.lighting || null;
        window.TheaterFX.drawCrossfadeSceneFX(
          fxBgCtx,
          fxFgCtx,
          STYLE.default_fx || [],
          firstScene.lighting || null,
          s1Fx,
          s1Shot === "split_diptych" ? null : s1Light,
          t,
          titleOutP
        );
        renderSceneContent(firstScene, 0, t, {
          isTitlePreview: true,
          skipBackground: true,
          skipFX: true,
          contentAlpha: titleOutP,
        });
      } else {
        renderBgSlot("a", titleBg, { z0: 1.04, z1: 1.06, x0: 0, x1: 0, y0: 0, y1: 0 }, t, Math.max(0.1, overlapStart), t, 6.0, 0.76, 1.0);
        hideBgSlot("b");
        window.TheaterFX.drawSceneFX(fxBgCtx, fxFgCtx, STYLE.default_fx || [], t, firstScene.lighting || null);
        clearActorPool();
        propsLayer.innerHTML = "";
        bubbleLayer.innerHTML = "";
        subtitlePill.style.opacity = "0";
        sceneBadge.style.opacity = "0";
        intertitleLayer.style.opacity = "0";
        intertitleKicker.style.opacity = "1";
        intertitleText.style.opacity = "1";
      }

      titleCard.style.opacity = (fi * (1.0 - titleOutP)).toFixed(4);
      window.__LAST_RENDER_STATE__ = {
        t,
        phase: "title",
        sceneId: firstScene.id || null,
        shotType: titleOutP > 0 ? s1Shot : "title",
        lightingId: firstScene.lighting || null,
        visualCueId: s1Vis.visualCue ? s1Vis.visualCue.id : null,
        activeCueId: null,
        transitionType: titleOutP > 0 ? "title_dissolve" : "none",
        transitionP: titleOutP,
      };
      return;
    }

    // 2. Credits Act (ALWAYS render softly drifting final scene beneath + floating ambient motes + subtle inner drift)
    if (t >= ca.start) {
      titleCard.style.opacity = "0";
      bubbleLayer.innerHTML = "";
      subtitlePill.style.opacity = "0";
      sceneBadge.style.opacity = "0";

      const lastIdx = Math.max(0, scenes.length - 1);
      const lastScene = scenes[lastIdx] || null;
      let lastShot = "credits";
      let lastLight = null;
      let lastVisId = null;

      if (lastScene) {
        const res = renderSceneContent(lastScene, lastIdx, t, {
          isCreditsBackdrop: true,
          contentAlpha: 1.0,
        });
        lastShot = res.shotType;
        lastLight = res.lightingId;
        lastVisId = res.visualCue ? res.visualCue.id : null;
      } else {
        hideBgSlot("a");
        hideBgSlot("b");
        clearActorPool();
        intertitleLayer.style.opacity = "0";
        intertitleKicker.style.opacity = "1";
        intertitleText.style.opacity = "1";
      }

      const credIn = smooth(clamp((t - ca.start) / 0.90, 0, 1));
      creditsCard.style.opacity = credIn.toFixed(4);

      const credSpan = Math.max(0.1, ca.end - ca.start);
      const credP = clamp((t - ca.start) / credSpan, 0, 1);
      if (creditsInner) {
        const credScale = lerp(1.0, 1.025, credP);
        const credY = lerp(6.0, -6.0, credP);
        creditsInner.style.transform = `translate3d(0, ${credY.toFixed(2)}px, 0) scale(${credScale.toFixed(4)})`;
      }

      transCtx.clearRect(0, 0, 1920, 1080);
      if (window.TheaterFX && window.TheaterFX.drawCreditsMotes) {
        window.TheaterFX.drawCreditsMotes(transCtx, t, credIn);
      }

      window.__LAST_RENDER_STATE__ = {
        t,
        phase: "credits",
        sceneId: lastScene ? lastScene.id : null,
        shotType: lastShot,
        lightingId: lastLight,
        visualCueId: lastVisId,
        activeCueId: null,
        transitionType: credIn < 0.999 ? "credits_dissolve" : "none",
        transitionP: credIn,
      };
      return;
    }

    // 3. Active Theater Scene
    titleCard.style.opacity = "0";
    creditsCard.style.opacity = "0";
    if (creditsInner) creditsInner.style.transform = "";

    const { scene, index } = findScene(t);
    const localT = Math.max(0, t - scene.start);

    // Check between-scene transition window (trDur = 0.84s -> +/- 0.42s around boundary)
    const trDur = 0.84;
    const halfTr = trDur * 0.5;
    let trType = "none";
    let trP = 0;
    let crossfadeInfo = null;

    if (index > 0 && localT < halfTr) {
      const prevSc = scenes[index - 1];
      trType = scene.transition || STYLE.default_transition || "crossfade";
      trP = 0.5 + localT / trDur;
      if (trType === "crossfade") {
        crossfadeInfo = {
          outScene: prevSc,
          inScene: scene,
          boundary: scene.start,
          side: "in",
          blend: smooth(clamp(trP, 0, 1)),
        };
      }
    } else if (index < scenes.length - 1 && (scene.end - t) < halfTr) {
      const nextSc = scenes[index + 1];
      trType = nextSc.transition || STYLE.default_transition || "crossfade";
      trP = 0.5 - (scene.end - t) / trDur;
      if (trType === "crossfade") {
        crossfadeInfo = {
          outScene: scene,
          inScene: nextSc,
          boundary: scene.end,
          side: "out",
          blend: smooth(clamp(trP, 0, 1)),
        };
      }
    }

    let res;
    if (crossfadeInfo) {
      // TRUE optical cross-dissolve: Slot A (outgoing, opacity=1) + Slot B (incoming, opacity=blend)
      // Zero black dip! Outgoing actors/props ease 1->0 over 0.38s; incoming ease 0->1 over 0.38s.
      const { outScene, inScene, boundary, side, blend } = crossfadeInfo;
      const outVis = resolveVisualCue(outScene, t);
      const inVis = resolveVisualCue(inScene, inScene.start);
      const outShot = (outVis.visualCue && outVis.visualCue.shotType) || outScene.shotType || "two_shot_stage";
      const inShot = (inVis.visualCue && inVis.visualCue.shotType) || inScene.shotType || "two_shot_stage";
      const outBgP = shotBgParams(outShot);
      const inBgP = shotBgParams(inShot);

      renderBgSlot(
        "a",
        outScene.bg,
        outScene.kenBurns,
        Math.max(0, t - outScene.start),
        Math.max(0.1, outScene.end - outScene.start),
        t,
        outBgP.blur,
        outBgP.dim,
        1.0,
        Math.max(0, t - outScene.end)
      );
      renderBgSlot(
        "b",
        inScene.bg,
        inScene.kenBurns,
        Math.max(0, t - inScene.start),
        Math.max(0.1, inScene.end - inScene.start),
        t,
        inBgP.blur,
        inBgP.dim,
        blend
      );

      const outFx = Array.isArray(outScene.fx) && outScene.fx.length ? outScene.fx : (STYLE.default_fx || []);
      const inFx = Array.isArray(inScene.fx) && inScene.fx.length ? inScene.fx : (STYLE.default_fx || []);
      const outLight = outShot === "split_diptych" ? null : ((outVis.visualCue && outVis.visualCue.lighting) || outScene.lighting || null);
      const inLight = inShot === "split_diptych" ? null : ((inVis.visualCue && inVis.visualCue.lighting) || inScene.lighting || null);
      window.TheaterFX.drawCrossfadeSceneFX(fxBgCtx, fxFgCtx, outFx, outLight, inFx, inLight, t, blend);

      const contentAlpha = side === "out"
        ? smooth(clamp((boundary - t) / 0.38, 0, 1))
        : smooth(clamp((t - boundary) / 0.38, 0, 1));

      res = renderSceneContent(scene, index, t, {
        skipBackground: true,
        skipFX: true,
        contentAlpha,
      });
      transCtx.clearRect(0, 0, 1920, 1080);
    } else {
      res = renderSceneContent(scene, index, t, {
        skipBackground: false,
        contentAlpha: 1.0,
      });
      if (trType !== "none") {
        window.TheaterFX.drawTransition(transCtx, trType, trP);
      } else {
        transCtx.clearRect(0, 0, 1920, 1080);
        if (res.shotType === "poetic_intertitle" && window.TheaterFX && window.TheaterFX.drawIntertitleMotes) {
          const isLightMatte =
            STYLE.id === "ink_poetic" ||
            STYLE.id === "watercolor_storybook" ||
            STYLE.id === "campus_bright";
          const itAlpha = parseFloat(intertitleLayer.style.opacity || "0") || 0;
          window.TheaterFX.drawIntertitleMotes(transCtx, t, isLightMatte, itAlpha);
        }
      }
    }

    window.__LAST_RENDER_STATE__ = {
      t,
      phase: "scene",
      sceneId: scene.id,
      shotType: res.shotType,
      lightingId: res.lightingId,
      visualCueId: res.visualCue ? res.visualCue.id : null,
      activeCueId: res.activeCue ? res.activeCue.id : null,
      transitionType: trType,
      transitionP: trP,
    };
  }

  async function init() {
    const catResp = await fetch("../styles/catalog.json");
    CATALOG = await catResp.json();
    if (TIMELINE_URL) {
      const tlResp = await fetch(TIMELINE_URL);
      const tlData = await tlResp.json();
      await applyTimeline(tlData);
      window.render(0);
    }
    window.__READY__ = true;
  }

  window.loadTimeline = async (tlData) => {
    await applyTimeline(tlData);
    window.render(0);
    return true;
  };
  window.render = render;
  init().catch((err) => {
    console.error("Theater init error:", err);
    window.__INIT_ERROR__ = String(err);
  });
})();
