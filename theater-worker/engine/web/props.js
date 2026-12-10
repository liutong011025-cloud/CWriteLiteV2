/* ==========================================================================
   Safe Declarative Prop Layer + Hand-Drawn SVG Reaction Emote Glyphs
   ========================================================================== */
(function (global) {
  const SAFE_SVG_TAGS = new Set([
    "svg", "g", "path", "circle", "ellipse", "rect",
    "polygon", "polyline", "line", "defs",
    "lineargradient", "radialgradient", "stop"
  ]);

  function sanitizeSvgNode(node) {
    if (!node || node.nodeType !== 1) return null;
    const tag = node.tagName.toLowerCase();
    if (!SAFE_SVG_TAGS.has(tag)) return null;
    const clean = document.createElementNS("http://www.w3.org/2000/svg", node.tagName);
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      const val = (attr.value || "").trim();
      if (name.startsWith("on")) continue;
      if (name === "href" || name === "xlink:href" || name === "style") continue;
      if (/javascript:|data:|https?:|\/\//i.test(val)) continue;
      if (/url\(/i.test(val) && !/^url\(#[a-zA-Z0-9_-]+\)$/.test(val)) continue;
      clean.setAttribute(attr.name, val);
    }
    for (const child of Array.from(node.children)) {
      const c = sanitizeSvgNode(child);
      if (c) clean.appendChild(c);
    }
    return clean;
  }

  const SVG_CACHE = new Map();

  function parseSafeSvg(svgStr) {
    if (!svgStr || typeof svgStr !== "string") return null;
    if (SVG_CACHE.has(svgStr)) {
      const cached = SVG_CACHE.get(svgStr);
      return cached ? cached.cloneNode(true) : null;
    }
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgStr, "image/svg+xml");
      if (doc.querySelector("parsererror")) {
        SVG_CACHE.set(svgStr, null);
        return null;
      }
      const clean = sanitizeSvgNode(doc.documentElement);
      SVG_CACHE.set(svgStr, clean);
      return clean ? clean.cloneNode(true) : null;
    } catch (_) {
      SVG_CACHE.set(svgStr, null);
      return null;
    }
  }

  /* Crisp Hand-Drawn SVG Reaction Emote Glyphs (Axis 3) */
  const EMOTE_SVGS = {
    question:
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'>" +
      "<circle cx='40' cy='40' r='34' fill='#fef3c7' stroke='#d97706' stroke-width='5'/>" +
      "<path d='M29 31 C29 21 51 20 51 31 C51 39 40 40 40 48' fill='none' stroke='#b45309' stroke-width='7' stroke-linecap='round'/>" +
      "<circle cx='40' cy='59' r='4.5' fill='#b45309'/></svg>",
    exclaim:
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'>" +
      "<polygon points='40,5 50,16 66,14 64,30 75,40 64,50 66,66 50,64 40,75 30,64 14,66 16,50 5,40 16,30 14,14 30,16' fill='#fef08a' stroke='#dc2626' stroke-width='4'/>" +
      "<line x1='40' y1='20' x2='40' y2='47' stroke='#dc2626' stroke-width='8' stroke-linecap='round'/>" +
      "<circle cx='40' cy='58' r='4.8' fill='#dc2626'/></svg>",
    bulb:
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'>" +
      "<circle cx='40' cy='36' r='22' fill='#fde047' stroke='#ca8a04' stroke-width='4.5'/>" +
      "<rect x='31' y='56' width='18' height='10' rx='3' fill='#94a3b8' stroke='#334155' stroke-width='3'/>" +
      "<path d='M34 38 L40 28 L46 38' fill='none' stroke='#fffbeb' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/>" +
      "<line x1='40' y1='4' x2='40' y2='11' stroke='#facc15' stroke-width='4' stroke-linecap='round'/>" +
      "<line x1='12' y1='18' x2='18' y2='22' stroke='#facc15' stroke-width='4' stroke-linecap='round'/>" +
      "<line x1='68' y1='18' x2='62' y2='22' stroke='#facc15' stroke-width='4' stroke-linecap='round'/></svg>",
    sparkle:
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'>" +
      "<path d='M40 8 Q43 37 72 40 Q43 43 40 72 Q37 43 8 40 Q37 37 40 8 Z' fill='#fef08a' stroke='#f59e0b' stroke-width='3.5'/>" +
      "<path d='M62 10 Q63 18 71 19 Q63 20 62 28 Q61 20 53 19 Q61 18 62 10 Z' fill='#38bdf8'/></svg>",
    heart:
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'>" +
      "<path d='M40 68 C16 52 10 34 18 22 C25 12 36 16 40 25 C44 16 55 12 62 22 C70 34 64 52 40 68 Z' fill='#fb7185' stroke='#be123c' stroke-width='4.5'/>" +
      "<circle cx='28' cy='28' r='5' fill='#ffe4e6' opacity='0.8'/></svg>",
    sweat:
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'>" +
      "<path d='M40 12 C56 34 62 46 62 54 C62 66 52 72 40 72 C28 72 18 66 18 54 C18 46 24 34 40 12 Z' fill='#7dd3fc' stroke='#0284c7' stroke-width='4.5'/>" +
      "<path d='M31 48 C30 56 34 62 40 62' fill='none' stroke='#ffffff' stroke-width='4' stroke-linecap='round'/></svg>",
    music:
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'>" +
      "<circle cx='40' cy='40' r='34' fill='#ede9fe' stroke='#7c3aed' stroke-width='4.5'/>" +
      "<path d='M32 54 L32 24 L56 19 L56 48' fill='none' stroke='#6d28d9' stroke-width='5.5' stroke-linecap='round' stroke-linejoin='round'/>" +
      "<circle cx='26' cy='54' r='7' fill='#7c3aed'/>" +
      "<circle cx='50' cy='48' r='7' fill='#7c3aed'/></svg>",
    ellipsis:
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'>" +
      "<rect x='8' y='20' width='64' height='40' rx='20' fill='#f8fafc' stroke='#475569' stroke-width='4.5'/>" +
      "<circle cx='26' cy='40' r='5.5' fill='#334155'/>" +
      "<circle cx='40' cy='40' r='5.5' fill='#334155'/>" +
      "<circle cx='54' cy='40' r='5.5' fill='#334155'/></svg>",
  };

  function createEmoteElement(emoteType, t) {
    if (!emoteType || emoteType === "none" || !EMOTE_SVGS[emoteType]) return null;
    const svgEl = parseSafeSvg(EMOTE_SVGS[emoteType]);
    if (!svgEl) return null;
    const el = document.createElement("div");
    el.className = `actor-emote emote-${emoteType}`;
    const bob = Math.sin(t * 3.0) * 4;
    const scale = 1.0 + Math.sin(t * 2.6) * 0.04;
    const rot = Math.sin(t * 2.2) * 3.2;
    el.style.transform = `translate3d(0, ${bob.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    el.appendChild(svgEl);
    return el;
  }

  function updateEmoteTransform(el, t) {
    if (!el) return;
    const bob = Math.sin(t * 3.0) * 4;
    const scale = 1.0 + Math.sin(t * 2.6) * 0.04;
    const rot = Math.sin(t * 2.2) * 3.2;
    el.style.transform = `translate3d(0, ${bob.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
  }

  function renderProps(layer, props, localT, assetResolver, opts = {}) {
    layer.innerHTML = "";
    if (!Array.isArray(props) || props.length === 0) return;

    const isInsertMode = Boolean(opts.insertMode);
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      const appear = p.appearAt || 0;
      const hideAt = p.hideAt || 1e9;
      if (localT < appear || localT > hideAt) continue;

      const alpha = Math.min(1, Math.max(0, (localT - appear) / 0.40));
      const size = isInsertMode && i === 0
        ? 440
        : Math.max(96, Math.min(320, p.size || 180));
      const xPct = isInsertMode && i === 0 ? 50 : (p.x ?? 50);
      const yPct = isInsertMode && i === 0 ? 48 : (p.y ?? 34);
      const xPx = (xPct / 100) * 1920 - size / 2;
      const yPx = (yPct / 100) * 1080 - size / 2;
      const bob = p.bob !== false ? Math.sin(localT * 2.2 + i * 1.4) * (isInsertMode ? 6 : 8) : 0;
      const rot = (p.rotate || 0) + Math.sin(localT * 1.3 + i) * (isInsertMode ? 1.2 : 1.8);

      const wrap = document.createElement("div");
      wrap.className = "stage-prop" + (p.glow || isInsertMode ? " glow" : "") + (isInsertMode && i === 0 ? " prop-insert-hero" : "");
      wrap.style.left = `${xPx.toFixed(1)}px`;
      wrap.style.top = `${(yPx + bob).toFixed(1)}px`;
      wrap.style.width = `${size}px`;
      wrap.style.height = `${size}px`;
      wrap.style.opacity = alpha.toFixed(4);
      wrap.style.transform = `rotate(${rot.toFixed(2)}deg) scale(${(0.86 + 0.14 * alpha).toFixed(3)})`;

      if (p.kind === "svg" && p.svg) {
        const svgEl = parseSafeSvg(p.svg);
        if (svgEl) wrap.appendChild(svgEl);
      } else if (p.image) {
        const img = document.createElement("img");
        img.src = assetResolver(p.image);
        img.alt = p.caption || "prop";
        wrap.appendChild(img);
      } else {
        continue;
      }

      if (p.caption) {
        const cap = document.createElement("div");
        cap.className = "stage-prop-caption";
        cap.textContent = p.caption;
        wrap.appendChild(cap);
      }
      layer.appendChild(wrap);
      if (isInsertMode) break; // In prop_insert_closeup, hero-frame the primary prop cleanly
    }
  }

  global.TheaterProps = { renderProps, parseSafeSvg, createEmoteElement, updateEmoteTransform };
})(window);
