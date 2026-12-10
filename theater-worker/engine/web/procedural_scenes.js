/* ==========================================================================
   8 Lush Deterministic Procedural Illustrated Environments (proc:*)
   100% pure function of (ctx, sceneKey, t, parallaxX, parallaxY).
   Zero Math.random() / Date.now() — frame-exact reproducible!
   ========================================================================== */
(function (global) {
  const W = 1920;
  const H = 1080;

  function hash(i, seed) {
    const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCloud(ctx, x, y, scale, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = `rgba(255, 253, 245, ${alpha})`;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.arc(32, -10, 42, 0, Math.PI * 2);
    ctx.arc(72, -2, 36, 0, Math.PI * 2);
    ctx.arc(102, 8, 26, 0, Math.PI * 2);
    ctx.arc(-28, 10, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWoodFloor(ctx, floorY, colTop, colBot, plankCol) {
    const fg = ctx.createLinearGradient(0, floorY, 0, H);
    fg.addColorStop(0, colTop);
    fg.addColorStop(1, colBot);
    ctx.fillStyle = fg;
    ctx.fillRect(0, floorY, W, H - floorY);

    ctx.strokeStyle = plankCol;
    ctx.lineWidth = 2;
    for (let y = floorY + 26; y < H; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    // Perspective plank lines
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + i * 110, floorY);
      ctx.lineTo(W * 0.5 + i * 210, H);
      ctx.stroke();
    }
  }

  function drawBookshelf(ctx, x, y, w, h, dimFactor) {
    ctx.save();
    ctx.fillStyle = dimFactor < 0.7 ? "#3a251a" : "#6b4428";
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = dimFactor < 0.7 ? "#24160e" : "#4a2c18";
    ctx.lineWidth = 4;
    ctx.stroke();

    const shelves = 4;
    const shH = (h - 28) / shelves;
    const palette = ["#c2410c", "#1d4ed8", "#15803d", "#b45309", "#7e22ce", "#0f766e", "#be123c", "#ca8a04"];
    for (let s = 0; s < shelves; s++) {
      const sy = y + 14 + s * shH;
      ctx.fillStyle = dimFactor < 0.7 ? "#1f140e" : "#3f2616";
      ctx.fillRect(x + 12, sy, w - 24, shH - 12);
      let bx = x + 18;
      let bi = 0;
      while (bx < x + w - 34) {
        const bw = 18 + Math.floor(hash(s * 17 + bi, 3) * 18);
        const bh = shH * (0.56 + hash(s * 17 + bi, 4) * 0.28);
        if (bx + bw > x + w - 18) break;
        ctx.fillStyle = palette[(s * 5 + bi) % palette.length];
        ctx.globalAlpha = 0.55 + 0.45 * dimFactor;
        roundRect(ctx, bx, sy + shH - 12 - bh, bw - 2, bh, 3);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.fillRect(bx + 3, sy + shH - 12 - bh + 8, bw - 8, 3);
        bx += bw + 1;
        bi++;
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = dimFactor < 0.7 ? "#4d3223" : "#855534";
      ctx.fillRect(x + 8, sy + shH - 12, w - 16, 10);
    }
    ctx.restore();
  }

  /* ========================================================================
     1. proc:cozy_bedroom_dim — Dimly lit cozy bedroom with warm shaded lamp
     ======================================================================== */
  function drawCozyBedroomDim(ctx, t, px, py) {
    // Deep muted warm-indigo wall
    const wallG = ctx.createLinearGradient(0, 0, 0, 770);
    wallG.addColorStop(0, "#1c1f33");
    wallG.addColorStop(0.55, "#28263d");
    wallG.addColorStop(1, "#332a3e");
    ctx.fillStyle = wallG;
    ctx.fillRect(0, 0, W, 770);

    // Subtle vertical wallpaper stripes
    ctx.fillStyle = "rgba(255, 236, 200, 0.025)";
    for (let x = 0; x < W; x += 72) {
      ctx.fillRect(x, 0, 28, 770);
    }
    // Wainscoting baseboard
    ctx.fillStyle = "#261d29";
    ctx.fillRect(0, 680, W, 90);
    ctx.fillStyle = "#41303f";
    ctx.fillRect(0, 676, W, 10);

    drawWoodFloor(ctx, 768, "#2b1d19", "#18100d", "rgba(12, 8, 6, 0.45)");

    // Woven oval bedroom rug
    ctx.save();
    ctx.translate(W * 0.5 + px * 0.3, 920);
    ctx.fillStyle = "#4b2c3b";
    ctx.beginPath();
    ctx.ellipse(0, 0, 480, 96, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#8a5a44";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = "rgba(251, 191, 36, 0.25)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 430, 76, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Drawn curtains over dim window (right-center)
    const wx = 1130 + px * 0.15;
    const wy = 140 + py * 0.1;
    ctx.fillStyle = "#161b2c";
    roundRect(ctx, wx, wy, 360, 380, 12);
    ctx.fill();
    ctx.strokeStyle = "#4a3c4a";
    ctx.lineWidth = 14;
    ctx.stroke();
    // Faint twilight slit between drawn curtains
    const slitG = ctx.createLinearGradient(wx + 165, wy, wx + 195, wy + 380);
    slitG.addColorStop(0, "rgba(129, 140, 248, 0.22)");
    slitG.addColorStop(1, "rgba(99, 102, 241, 0.06)");
    ctx.fillStyle = slitG;
    ctx.fillRect(wx + 162, wy + 10, 36, 360);

    // Drawn heavy drapes
    const sway = Math.sin(t * 0.8) * 3;
    for (const side of [0, 1]) {
      const cx0 = side === 0 ? wx - 16 : wx + 186;
      const cg = ctx.createLinearGradient(cx0, wy, cx0 + 185, wy);
      cg.addColorStop(0, "#312442");
      cg.addColorStop(0.5, "#4c3863");
      cg.addColorStop(1, "#2a1e38");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(cx0, wy - 14);
      ctx.lineTo(cx0 + 186, wy - 14);
      ctx.quadraticCurveTo(cx0 + 182 + sway, wy + 220, cx0 + 178 + sway, wy + 425);
      ctx.lineTo(cx0 + 6 + sway, wy + 425);
      ctx.closePath();
      ctx.fill();
    }
    // Curtain rod
    ctx.fillStyle = "#6d5044";
    roundRect(ctx, wx - 42, wy - 24, 444, 14, 7);
    ctx.fill();

    // Bookshelf on right
    drawBookshelf(ctx, 1570 + px * 0.25, 220, 270, 540, 0.45);

    // Wooden bed on left
    const bx = 95 + px * 0.22;
    const by = 455;
    // Headboard
    ctx.fillStyle = "#4d2f20";
    roundRect(ctx, bx, by, 44, 330, 10);
    ctx.fill();
    roundRect(ctx, bx + 20, by + 30, 480, 110, 14);
    ctx.fill();
    // Pillow
    ctx.fillStyle = "#cbd5e1";
    ctx.globalAlpha = 0.72;
    roundRect(ctx, bx + 48, by + 115, 165, 68, 28);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Quilt / Blanket
    const bedG = ctx.createLinearGradient(bx + 30, by + 165, bx + 560, by + 310);
    bedG.addColorStop(0, "#5b3b5c");
    bedG.addColorStop(1, "#3b2640");
    ctx.fillStyle = bedG;
    roundRect(ctx, bx + 34, by + 160, 520, 148, 24);
    ctx.fill();
    // Folded sweater silhouette resting on bed
    ctx.fillStyle = "#991b1b";
    roundRect(ctx, bx + 290, by + 132, 130, 46, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(254, 202, 202, 0.28)";
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 7]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Bed frame base
    ctx.fillStyle = "#3f2418";
    roundRect(ctx, bx, by + 286, 566, 50, 8);
    ctx.fill();

    // Nightstand + glowing shaded warm bedside lamp
    const nx = 695 + px * 0.22;
    const ny = 585;
    ctx.fillStyle = "#462a1d";
    roundRect(ctx, nx, ny, 165, 185, 10);
    ctx.fill();
    ctx.fillStyle = "#5c3928";
    roundRect(ctx, nx + 16, ny + 22, 133, 60, 6);
    ctx.fill();
    roundRect(ctx, nx + 16, ny + 98, 133, 66, 6);
    ctx.fill();
    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.arc(nx + 82, ny + 52, 6, 0, Math.PI * 2);
    ctx.arc(nx + 82, ny + 131, 6, 0, Math.PI * 2);
    ctx.fill();

    // Lamp base & gentle steady warm glow
    const flicker = 0.97 + 0.03 * Math.sin(t * 1.1);
    const lx = nx + 82;
    const ly = ny - 75;
    const glow = ctx.createRadialGradient(lx, ly + 10, 18, lx, ly + 40, 460);
    glow.addColorStop(0, `rgba(254, 215, 140, ${(0.42 * flicker).toFixed(3)})`);
    glow.addColorStop(0.45, `rgba(245, 158, 11, ${(0.14 * flicker).toFixed(3)})`);
    glow.addColorStop(1, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#78350f";
    ctx.fillRect(lx - 8, ly + 22, 16, 54);
    roundRect(ctx, lx - 30, ny - 12, 60, 14, 6);
    ctx.fill();
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.moveTo(lx - 42, ly - 24);
    ctx.lineTo(lx + 42, ly - 24);
    ctx.lineTo(lx + 62, ly + 32);
    ctx.lineTo(lx - 62, ly + 32);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Framed picture on wall
    ctx.fillStyle = "#3a251c";
    roundRect(ctx, 730 + px * 0.12, 190, 220, 170, 8);
    ctx.fill();
    ctx.fillStyle = "#26314a";
    ctx.fillRect(746 + px * 0.12, 206, 188, 138);
    ctx.fillStyle = "#64748b";
    ctx.beginPath();
    ctx.arc(870 + px * 0.12, 248, 22, 0, Math.PI * 2);
    ctx.fill();

    // Dim atmospheric vignette
    const vig = ctx.createRadialGradient(lx, ly + 140, 160, W * 0.5, H * 0.5, W * 0.72);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(8, 10, 22, 0.58)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  /* ========================================================================
     2. proc:sunlit_bedroom_window — Bright sunlit bedroom by large window
     ======================================================================== */
  function drawSunlitBedroomWindow(ctx, t, px, py) {
    // Sunny pastel cream walls
    const wallG = ctx.createLinearGradient(0, 0, W, 760);
    wallG.addColorStop(0, "#fff8e7");
    wallG.addColorStop(0.55, "#fef3d6");
    wallG.addColorStop(1, "#fae5be");
    ctx.fillStyle = wallG;
    ctx.fillRect(0, 0, W, 768);

    // Subtle cheerful wall molding
    ctx.fillStyle = "#f4dfb8";
    ctx.fillRect(0, 680, W, 88);
    ctx.fillStyle = "#e5c592";
    ctx.fillRect(0, 675, W, 9);

    drawWoodFloor(ctx, 768, "#d49b63", "#a86f3e", "rgba(120, 72, 32, 0.26)");

    // Large sunlit picture window (center-left)
    const wx = 430 + px * 0.15;
    const wy = 92 + py * 0.1;
    const ww = 760;
    const wh = 470;
    ctx.save();
    roundRect(ctx, wx, wy, ww, wh, 14);
    ctx.clip();

    // Outdoor morning blue sky
    const skyG = ctx.createLinearGradient(wx, wy, wx, wy + wh);
    skyG.addColorStop(0, "#38bdf8");
    skyG.addColorStop(0.55, "#7dd3fc");
    skyG.addColorStop(1, "#fef3c7");
    ctx.fillStyle = skyG;
    ctx.fillRect(wx, wy, ww, wh);

    // Warm sun disc
    const sunG = ctx.createRadialGradient(wx + 170, wy + 120, 12, wx + 170, wy + 120, 180);
    sunG.addColorStop(0, "rgba(255, 253, 224, 0.95)");
    sunG.addColorStop(0.35, "rgba(254, 240, 138, 0.55)");
    sunG.addColorStop(1, "rgba(254, 240, 138, 0)");
    ctx.fillStyle = sunG;
    ctx.fillRect(wx, wy, ww, wh);

    // Deterministically drifting clouds
    const c1x = wx + (((t * 14 + 90) % (ww + 260)) - 130);
    const c2x = wx + (((t * 9 + 460) % (ww + 260)) - 130);
    drawCloud(ctx, c1x, wy + 130, 1.05, 0.92);
    drawCloud(ctx, c2x, wy + 205, 0.85, 0.85);

    // Distant green trees & rooftops outside
    ctx.fillStyle = "#4ade80";
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.arc(wx + i * 115 + 30, wy + wh - 10, 74 + (i % 3) * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#22c55e";
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(wx + i * 130 + 60, wy + wh + 14, 68 + (i % 2) * 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Window wooden mullions & sill
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 18;
    roundRect(ctx, wx, wy, ww, wh, 14);
    ctx.stroke();
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(wx + ww / 2, wy);
    ctx.lineTo(wx + ww / 2, wy + wh);
    ctx.moveTo(wx, wy + wh * 0.55);
    ctx.lineTo(wx + ww, wy + wh * 0.55);
    ctx.stroke();

    // Flowing sheer sunlit curtains pulled wide open
    const breeze = Math.sin(t * 1.4) * 10;
    for (const side of [0, 1]) {
      const cx0 = side === 0 ? wx - 64 : wx + ww - 84;
      ctx.fillStyle = "rgba(255, 251, 235, 0.88)";
      ctx.beginPath();
      ctx.moveTo(cx0, wy - 20);
      ctx.lineTo(cx0 + 148, wy - 20);
      ctx.quadraticCurveTo(cx0 + (side === 0 ? 110 : 38) + breeze, wy + 260, cx0 + (side === 0 ? 74 : 74) + breeze, wy + wh + 68);
      ctx.lineTo(cx0 + (side === 0 ? -12 : 160), wy + wh + 68);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // Window sill + potted succulent
    ctx.fillStyle = "#fffbeb";
    roundRect(ctx, wx - 28, wy + wh - 6, ww + 56, 26, 8);
    ctx.fill();
    ctx.fillStyle = "#ea580c";
    roundRect(ctx, wx + 66, wy + wh - 56, 48, 50, 8);
    ctx.fill();
    ctx.fillStyle = "#16a34a";
    ctx.beginPath();
    ctx.arc(wx + 90, wy + wh - 70, 26, 0, Math.PI * 2);
    ctx.arc(wx + 74, wy + wh - 62, 18, 0, Math.PI * 2);
    ctx.arc(wx + 106, wy + wh - 62, 18, 0, Math.PI * 2);
    ctx.fill();

    // Sunlit wooden study desk beneath window
    const dx = 490 + px * 0.25;
    const dy = 605;
    ctx.fillStyle = "#b46e38";
    roundRect(ctx, dx, dy, 650, 28, 8);
    ctx.fill();
    ctx.fillStyle = "#945628";
    ctx.fillRect(dx + 32, dy + 28, 28, 175);
    ctx.fillRect(dx + 590, dy + 28, 28, 175);
    // Open notebook & pencil on desk
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, dx + 260, dy - 14, 130, 16, 4);
    ctx.fill();
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(dx + 260, dy - 4, 130, 5);

    // Cheerful bookshelf on right & corner of cozy bed on left
    drawBookshelf(ctx, 1480 + px * 0.25, 220, 290, 540, 1.0);
    ctx.fillStyle = "#f97316";
    roundRect(ctx, -60 + px * 0.2, 575, 340, 185, 26);
    ctx.fill();
    ctx.fillStyle = "#fffbeb";
    roundRect(ctx, -30 + px * 0.2, 540, 150, 55, 22);
    ctx.fill();

    // Diagonal volumetric golden sunbeams streaming across the room!
    ctx.save();
    for (let b = 0; b < 3; b++) {
      const bx0 = wx + 80 + b * 220;
      const g = ctx.createLinearGradient(bx0, wy + 20, bx0 + 380, H);
      g.addColorStop(0, "rgba(255, 250, 205, 0.30)");
      g.addColorStop(0.55, "rgba(254, 240, 138, 0.14)");
      g.addColorStop(1, "rgba(254, 240, 138, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx0, wy + 18);
      ctx.lineTo(bx0 + 170, wy + 18);
      ctx.lineTo(bx0 + 560, H);
      ctx.lineTo(bx0 + 300, H);
      ctx.closePath();
      ctx.fill();
    }
    // Floating sunlit dust motes
    for (let i = 0; i < 32; i++) {
      const mx = wx + 60 + ((hash(i, 201) * 980 + t * (12 + hash(i, 202) * 14)) % 980);
      const my = wy + 60 + ((hash(i, 203) * 760 - t * (8 + hash(i, 204) * 10) + 760) % 760);
      const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.5 + i));
      ctx.fillStyle = `rgba(255, 251, 210, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, 2.5 + hash(i, 205) * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ========================================================================
     3. proc:sunny_classroom — Bright school/art classroom with chalkboard
     ======================================================================== */
  function drawSunnyClassroom(ctx, t, px, py) {
    const wallG = ctx.createLinearGradient(0, 0, 0, 770);
    wallG.addColorStop(0, "#fdf8eb");
    wallG.addColorStop(1, "#f2e5cb");
    ctx.fillStyle = wallG;
    ctx.fillRect(0, 0, W, 770);
    drawWoodFloor(ctx, 770, "#d7a872", "#b37e49", "rgba(120, 74, 34, 0.25)");

    // Tall sunlit windows along left wall
    for (let wIdx = 0; wIdx < 2; wIdx++) {
      const wx = 75 + wIdx * 245 + px * 0.15;
      const wy = 110 + py * 0.08;
      ctx.fillStyle = "#7dd3fc";
      roundRect(ctx, wx, wy, 200, 440, 10);
      ctx.fill();
      drawCloud(ctx, wx + 40 + Math.sin(t * 0.3 + wIdx) * 18, wy + 130, 0.6, 0.88);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 14;
      roundRect(ctx, wx, wy, 200, 440, 10);
      ctx.stroke();
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(wx, wy + 220);
      ctx.lineTo(wx + 200, wy + 220);
      ctx.stroke();
    }

    // Green chalkboard center-right
    const cx = 610 + px * 0.18;
    const cy = 140;
    ctx.fillStyle = "#925c31";
    roundRect(ctx, cx - 18, cy - 18, 860, 405, 12);
    ctx.fill();
    const cbG = ctx.createLinearGradient(cx, cy, cx + 824, cy + 370);
    cbG.addColorStop(0, "#1f4d3a");
    cbG.addColorStop(1, "#163b2c");
    ctx.fillStyle = cbG;
    ctx.fillRect(cx, cy, 824, 369);
    // Subtle chalk doodles (sun, stars, waves)
    ctx.strokeStyle = "rgba(255, 255, 255, 0.34)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx + 120, cy + 120, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 220, cy + 250);
    ctx.quadraticCurveTo(cx + 390, cy + 140, cx + 560, cy + 250);
    ctx.stroke();
    // Chalk tray
    ctx.fillStyle = "#b57a48";
    ctx.fillRect(cx - 10, cy + 368, 844, 20);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(cx + 140, cy + 360, 46, 9);
    ctx.fillStyle = "#f472b6";
    ctx.fillRect(cx + 205, cy + 360, 38, 9);

    // Colorful art pinboard on right
    const bx = 1520 + px * 0.2;
    ctx.fillStyle = "#b87c4b";
    roundRect(ctx, bx, 155, 315, 365, 10);
    ctx.fill();
    ctx.fillStyle = "#d9a46d";
    ctx.fillRect(bx + 14, 169, 287, 337);
    const notes = [
      { x: bx + 32, y: 192, w: 110, h: 120, c: "#fef08a" },
      { x: bx + 165, y: 204, w: 118, h: 105, c: "#bae6fd" },
      { x: bx + 48, y: 336, w: 125, h: 130, c: "#fbcfe8" },
      { x: bx + 190, y: 332, w: 96, h: 125, c: "#bbf7d0" },
    ];
    for (const n of notes) {
      ctx.fillStyle = n.c;
      ctx.fillRect(n.x, n.y, n.w, n.h);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(n.x + n.w / 2, n.y + 10, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wooden student desks midground
    for (let i = 0; i < 3; i++) {
      const dx = 280 + i * 480 + px * 0.28;
      const dy = 660;
      ctx.fillStyle = "#c0844c";
      roundRect(ctx, dx, dy, 280, 26, 6);
      ctx.fill();
      ctx.fillStyle = "#64748b";
      ctx.fillRect(dx + 26, dy + 26, 14, 124);
      ctx.fillRect(dx + 240, dy + 26, 14, 124);
    }

    // Soft window sunbeams
    const sg = ctx.createLinearGradient(80, 120, 880, 980);
    sg.addColorStop(0, "rgba(255, 250, 200, 0.26)");
    sg.addColorStop(1, "rgba(255, 250, 200, 0)");
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(80, 120);
    ctx.lineTo(540, 120);
    ctx.lineTo(1180, H);
    ctx.lineTo(360, H);
    ctx.closePath();
    ctx.fill();
  }

  /* ========================================================================
     4. proc:warm_kitchen — Cozy morning family kitchen with kettle steam
     ======================================================================== */
  function drawWarmKitchen(ctx, t, px, py) {
    const wallG = ctx.createLinearGradient(0, 0, 0, 760);
    wallG.addColorStop(0, "#fff5e1");
    wallG.addColorStop(1, "#f7ddb7");
    ctx.fillStyle = wallG;
    ctx.fillRect(0, 0, W, 760);

    // Cream tiled backsplash
    ctx.fillStyle = "#fdf2dc";
    ctx.fillRect(0, 440, W, 175);
    ctx.strokeStyle = "rgba(180, 125, 72, 0.22)";
    ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 440); ctx.lineTo(x, 615); ctx.stroke();
    }
    for (let y = 440; y <= 615; y += 44) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    drawWoodFloor(ctx, 760, "#c88d55", "#945e30", "rgba(100, 56, 24, 0.25)");

    // Kitchen window with gingham valance
    const wx = 710 + px * 0.14;
    const wy = 115 + py * 0.08;
    ctx.fillStyle = "#fde68a";
    roundRect(ctx, wx, wy, 480, 300, 12);
    ctx.fill();
    const skyG = ctx.createLinearGradient(wx, wy, wx, wy + 300);
    skyG.addColorStop(0, "#bae6fd");
    skyG.addColorStop(1, "#fef3c7");
    ctx.fillStyle = skyG;
    ctx.fillRect(wx + 10, wy + 10, 460, 280);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 14;
    roundRect(ctx, wx, wy, 480, 300, 12);
    ctx.stroke();

    // Hanging warm cabinets on left & right
    for (const cx of [90 + px * 0.18, 1340 + px * 0.18]) {
      ctx.fillStyle = "#b4703c";
      roundRect(ctx, cx, 110, 480, 270, 12);
      ctx.fill();
      ctx.strokeStyle = "#8a5228";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeRect(cx + 22, 132, 205, 226);
      ctx.strokeRect(cx + 253, 132, 205, 226);
    }

    // Countertop + warm stove & kettle on left
    ctx.fillStyle = "#9c5e31";
    ctx.fillRect(0, 610, W, 165);
    ctx.fillStyle = "#f5e6d3";
    ctx.fillRect(0, 595, W, 24);

    // Red enamel kettle with gentle rising steam
    const kx = 420 + px * 0.2;
    const ky = 540;
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(kx, ky + 34, 42, Math.PI, 0);
    ctx.lineTo(kx + 42, ky + 54);
    ctx.lineTo(kx - 42, ky + 54);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1f2937";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(kx, ky + 8, 28, Math.PI, 0);
    ctx.stroke();

    // Animated kettle steam wisps
    for (let i = 0; i < 6; i++) {
      const cyc = ((t * 0.45 + i * 0.17) % 1 + 1) % 1;
      const sx = kx + 38 + Math.sin(t * 2.5 + i * 1.4) * 16;
      const sy = ky - cyc * 145;
      const a = Math.sin(cyc * Math.PI) * 0.36;
      ctx.fillStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 12 + cyc * 24, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm pendant dining light glow
    const pg = ctx.createRadialGradient(W * 0.5, 240, 20, W * 0.5, 420, 620);
    pg.addColorStop(0, "rgba(254, 240, 165, 0.34)");
    pg.addColorStop(1, "rgba(254, 240, 165, 0)");
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, W, H);
  }

  /* ========================================================================
     5. proc:rainy_city_street — Atmospheric evening city street & reflections
     ======================================================================== */
  function drawRainyCityStreet(ctx, t, px, py) {
    // Deep evening indigo sky
    const skyG = ctx.createLinearGradient(0, 0, 0, 740);
    skyG.addColorStop(0, "#0b1124");
    skyG.addColorStop(0.55, "#17203d");
    skyG.addColorStop(1, "#2a2b4c");
    ctx.fillStyle = skyG;
    ctx.fillRect(0, 0, W, 740);

    // Distant skyline silhouettes
    for (let i = 0; i < 16; i++) {
      const bw = 95 + hash(i, 301) * 90;
      const bh = 220 + hash(i, 302) * 340;
      const bx = i * 126 - 40 + px * 0.12;
      ctx.fillStyle = i % 2 === 0 ? "#121a30" : "#18223d";
      ctx.fillRect(bx, 740 - bh, bw, bh);
      // Warm glowing windows
      for (let wy = 740 - bh + 28; wy < 700; wy += 36) {
        for (let wx = bx + 16; wx < bx + bw - 22; wx += 28) {
          if (hash(wx + wy, 305) > 0.42) {
            ctx.fillStyle = hash(wx, 306) > 0.3 ? "rgba(253, 224, 130, 0.62)" : "rgba(125, 211, 252, 0.48)";
            ctx.fillRect(wx, wy, 14, 18);
          }
        }
      }
    }

    // Wet glistening street & sidewalk
    const roadG = ctx.createLinearGradient(0, 738, 0, H);
    roadG.addColorStop(0, "#14192b");
    roadG.addColorStop(1, "#0b0f1c");
    ctx.fillStyle = roadG;
    ctx.fillRect(0, 738, W, H - 738);
    ctx.fillStyle = "#26304a";
    ctx.fillRect(0, 738, W, 38);

    // Glowing vintage streetlamps + shimmering puddle reflections
    const lampXs = [310, 960, 1610];
    for (let li = 0; li < lampXs.length; li++) {
      const lx = lampXs[li] + px * 0.25;
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(lx - 7, 255, 14, 495);
      // Lamp halo
      const pulse = 0.92 + 0.08 * Math.sin(t * 2.1 + li);
      const halo = ctx.createRadialGradient(lx, 255, 10, lx, 255, 220);
      halo.addColorStop(0, `rgba(254, 240, 175, ${(0.72 * pulse).toFixed(3)})`);
      halo.addColorStop(0.35, `rgba(245, 158, 11, ${(0.22 * pulse).toFixed(3)})`);
      halo.addColorStop(1, "rgba(245, 158, 11, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lx, 255, 220, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(lx, 255, 18, 0, Math.PI * 2);
      ctx.fill();

      // Shimmering wet pavement reflection streaks
      for (let r = 0; r < 8; r++) {
        const ry = 795 + r * 32;
        const rw = 65 + Math.sin(t * 3.2 + r * 1.1 + li) * 24 + r * 10;
        ctx.fillStyle = `rgba(251, 191, 36, ${(0.20 - r * 0.02).toFixed(3)})`;
        ctx.fillRect(lx - rw / 2, ry, rw, 8);
      }
    }

    // Soft neon shop bokeh glows
    const bokehs = [
      { x: 560, y: 610, r: 75, c: "rgba(56, 189, 248, 0.20)" },
      { x: 1320, y: 600, r: 85, c: "rgba(244, 114, 182, 0.18)" },
      { x: 740, y: 640, r: 58, c: "rgba(251, 191, 36, 0.22)" },
    ];
    for (const bk of bokehs) {
      const g = ctx.createRadialGradient(bk.x + px * 0.2, bk.y, 4, bk.x + px * 0.2, bk.y, bk.r);
      g.addColorStop(0, bk.c);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bk.x + px * 0.2, bk.y, bk.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ========================================================================
     6. proc:starry_rooftop — Twilight/night rooftop overlooking glowing skyline
     ======================================================================== */
  function drawStarryRooftop(ctx, t, px, py) {
    const skyG = ctx.createLinearGradient(0, 0, 0, 820);
    skyG.addColorStop(0, "#090d24");
    skyG.addColorStop(0.50, "#1c1f4a");
    skyG.addColorStop(0.85, "#432864");
    skyG.addColorStop(1, "#7c3f6f");
    ctx.fillStyle = skyG;
    ctx.fillRect(0, 0, W, 820);

    // Twinkling stars
    for (let i = 0; i < 95; i++) {
      const sx = hash(i, 401) * W;
      const sy = hash(i, 402) * 580;
      const r = 1.2 + hash(i, 403) * 2.6;
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (2.2 + hash(i, 404) * 2.5) + i));
      ctx.fillStyle = `rgba(255, 252, 235, ${tw.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing crescent moon
    const mx = 1480 + px * 0.08;
    const my = 185 + py * 0.06;
    const mg = ctx.createRadialGradient(mx, my, 24, mx, my, 190);
    mg.addColorStop(0, "rgba(254, 249, 195, 0.42)");
    mg.addColorStop(1, "rgba(254, 249, 195, 0)");
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fef9c3";
    ctx.beginPath();
    ctx.arc(mx, my, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#121638";
    ctx.beginPath();
    ctx.arc(mx + 20, my - 10, 46, 0, Math.PI * 2);
    ctx.fill();

    // Distant glowing city skyline
    for (let i = 0; i < 24; i++) {
      const bw = 64 + hash(i, 411) * 58;
      const bh = 90 + hash(i, 412) * 210;
      const bx = i * 86 - 20 + px * 0.14;
      ctx.fillStyle = "#12142b";
      ctx.fillRect(bx, 790 - bh, bw, bh);
      for (let wy = 790 - bh + 18; wy < 760; wy += 24) {
        if (hash(bx + wy, 413) > 0.48) {
          ctx.fillStyle = "rgba(253, 224, 130, 0.52)";
          ctx.fillRect(bx + 12, wy, 10, 10);
          ctx.fillRect(bx + bw - 22, wy, 10, 10);
        }
      }
    }

    // Rooftop railing & tiled terrace floor
    ctx.fillStyle = "#262540";
    ctx.fillRect(0, 790, W, 290);
    ctx.fillStyle = "#363459";
    ctx.fillRect(0, 770, W, 28);
    // Railing bars
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 680);
    ctx.lineTo(W, 680);
    ctx.moveTo(0, 725);
    ctx.lineTo(W, 725);
    ctx.stroke();
    for (let rx = 40; rx < W; rx += 120) {
      ctx.fillStyle = "#475569";
      ctx.fillRect(rx, 678, 8, 95);
    }

    // Warm string fairy lights swaying gently across top
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 110);
    ctx.quadraticCurveTo(W * 0.5, 200 + Math.sin(t * 1.1) * 8, W, 120);
    ctx.stroke();
    for (let i = 1; i < 14; i++) {
      const u = i / 14;
      const lx = u * W;
      const ly = (1 - u) * (1 - u) * 110 + 2 * (1 - u) * u * (200 + Math.sin(t * 1.1) * 8) + u * u * 120;
      const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 28);
      glow.addColorStop(0, "rgba(254, 240, 138, 0.92)");
      glow.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, ly, 28, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ========================================================================
     7. proc:jiangnan_courtyard — White-wall dark-tile courtyard & moon gate
     ======================================================================== */
  function drawJiangnanCourtyard(ctx, t, px, py) {
    // Misty celadon-ivory spring sky
    const skyG = ctx.createLinearGradient(0, 0, 0, 560);
    skyG.addColorStop(0, "#cbd8de");
    skyG.addColorStop(0.55, "#e2eae8");
    skyG.addColorStop(1, "#f4f1e8");
    ctx.fillStyle = skyG;
    ctx.fillRect(0, 0, W, 560);

    // Distant misty ink hills
    ctx.fillStyle = "rgba(100, 120, 136, 0.26)";
    ctx.beginPath();
    ctx.moveTo(0, 420);
    ctx.quadraticCurveTo(420, 260, 860, 380);
    ctx.quadraticCurveTo(1380, 240, W, 390);
    ctx.lineTo(W, 560);
    ctx.lineTo(0, 560);
    ctx.closePath();
    ctx.fill();

    // Traditional whitewashed Jiangnan courtyard wall with dark-tile eaves
    const wy = 320;
    ctx.fillStyle = "#f2eee4";
    ctx.fillRect(0, wy, W, 450);
    // Subtle plaster ink wash texture
    const plasterG = ctx.createLinearGradient(0, wy, 0, wy + 450);
    plasterG.addColorStop(0, "rgba(71, 85, 105, 0.14)");
    plasterG.addColorStop(0.3, "rgba(71, 85, 105, 0.02)");
    plasterG.addColorStop(1, "rgba(51, 65, 85, 0.18)");
    ctx.fillStyle = plasterG;
    ctx.fillRect(0, wy, W, 450);

    // Curved dark-tile roof ridge
    ctx.fillStyle = "#2b3545";
    ctx.beginPath();
    ctx.moveTo(0, wy + 18);
    ctx.quadraticCurveTo(W * 0.5, wy - 26, W, wy + 18);
    ctx.lineTo(W, wy + 52);
    ctx.lineTo(0, wy + 52);
    ctx.closePath();
    ctx.fill();

    // Circular Moon Gate (center) opening to misty wisteria garden
    const gx = W * 0.5 + px * 0.16;
    const gy = 590;
    const gr = 205;
    ctx.save();
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.clip();
    const gardenG = ctx.createLinearGradient(gx, gy - gr, gx, gy + gr);
    gardenG.addColorStop(0, "#d7e6e2");
    gardenG.addColorStop(0.65, "#a7c4b5");
    gardenG.addColorStop(1, "#6b8f7a");
    ctx.fillStyle = gardenG;
    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    // Bamboo silhouettes inside moon gate
    ctx.strokeStyle = "rgba(45, 75, 62, 0.45)";
    ctx.lineWidth = 7;
    for (const bx of [gx - 80, gx - 42, gx + 75]) {
      ctx.beginPath();
      ctx.moveTo(bx, gy + gr);
      ctx.quadraticCurveTo(bx + Math.sin(t * 0.9) * 12, gy, bx + 14, gy - gr);
      ctx.stroke();
    }
    ctx.restore();
    // Blue-brick ring framing moon gate
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.stroke();

    // Blue-brick courtyard ground
    const flG = ctx.createLinearGradient(0, 760, 0, H);
    flG.addColorStop(0, "#64748b");
    flG.addColorStop(1, "#334155");
    ctx.fillStyle = flG;
    ctx.fillRect(0, 760, W, H - 760);
    ctx.strokeStyle = "rgba(226, 232, 240, 0.16)";
    ctx.lineWidth = 2;
    for (let y = 790; y < H; y += 38) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (let i = -9; i <= 9; i++) {
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + i * 95, 760);
      ctx.lineTo(W * 0.5 + i * 195, H);
      ctx.stroke();
    }

    // Swaying wisteria & willow garlands overhanging top corners
    for (let i = 0; i < 14; i++) {
      const isLeft = i < 7;
      const bx = isLeft ? 70 + i * 68 : W - 70 - (i - 7) * 68;
      const len = 140 + hash(i, 501) * 180;
      const sway = Math.sin(t * 1.1 + i * 0.7) * 14;
      ctx.strokeStyle = "rgba(63, 98, 72, 0.65)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.quadraticCurveTo(bx + sway * 0.5, len * 0.5, bx + sway, len);
      ctx.stroke();
      // Wisteria blossoms
      for (let k = 0; k < 5; k++) {
        const u = 0.25 + k * 0.16;
        const px2 = bx + sway * u;
        const py2 = len * u;
        ctx.fillStyle = i % 2 === 0 ? "rgba(196, 181, 253, 0.72)" : "rgba(167, 139, 250, 0.66)";
        ctx.beginPath();
        ctx.ellipse(px2, py2, 11 - k, 15 - k, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /* ========================================================================
     8. proc:secret_lab_tower — Whimsical alchemy & robotics observatory lab
     ======================================================================== */
  function drawSecretLabTower(ctx, t, px, py) {
    // Deep indigo stone tower wall
    const wallG = ctx.createLinearGradient(0, 0, 0, 790);
    wallG.addColorStop(0, "#151232");
    wallG.addColorStop(0.6, "#23194a");
    wallG.addColorStop(1, "#2f225c");
    ctx.fillStyle = wallG;
    ctx.fillRect(0, 0, W, 790);

    // Arched starlight observatory window (center)
    const cx = W * 0.5 + px * 0.14;
    const wy = 110 + py * 0.08;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, wy + 210, 230, Math.PI, 0);
    ctx.lineTo(cx + 230, wy + 520);
    ctx.lineTo(cx - 230, wy + 520);
    ctx.closePath();
    ctx.clip();

    const cosmosG = ctx.createLinearGradient(cx, wy, cx, wy + 520);
    cosmosG.addColorStop(0, "#090d26");
    cosmosG.addColorStop(0.5, "#1e1b4b");
    cosmosG.addColorStop(1, "#312e81");
    ctx.fillStyle = cosmosG;
    ctx.fillRect(cx - 240, wy - 40, 480, 580);
    for (let i = 0; i < 45; i++) {
      const sx = cx - 220 + hash(i, 601) * 440;
      const sy = wy + hash(i, 602) * 480;
      const a = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.5 + i));
      ctx.fillStyle = `rgba(224, 242, 254, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.5 + hash(i, 603) * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Brass arch frame
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, wy + 210, 230, Math.PI, 0);
    ctx.lineTo(cx + 230, wy + 520);
    ctx.lineTo(cx - 230, wy + 520);
    ctx.closePath();
    ctx.stroke();

    // Specimen shelves left & right with glowing flasks
    const flaskColors = ["#22d3ee", "#f472b6", "#fbbf24", "#4ade80", "#a78bfa"];
    for (const sx of [110 + px * 0.24, 1460 + px * 0.24]) {
      ctx.fillStyle = "#35214d";
      roundRect(ctx, sx, 200, 340, 540, 12);
      ctx.fill();
      for (let r = 0; r < 3; r++) {
        const ry = 290 + r * 140;
        ctx.fillStyle = "#5b3b75";
        ctx.fillRect(sx + 16, ry, 308, 12);
        for (let f = 0; f < 4; f++) {
          const fx = sx + 54 + f * 74;
          const col = flaskColors[(r * 4 + f) % flaskColors.length];
          const fg = ctx.createRadialGradient(fx, ry - 26, 4, fx, ry - 26, 42);
          fg.addColorStop(0, col);
          fg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(fx, ry - 26, 42, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(fx, ry - 22, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(fx - 6, ry - 52, 12, 22);
        }
      }
    }

    // Checkered stone laboratory floor
    drawWoodFloor(ctx, 785, "#2b2048", "#18112e", "rgba(129, 140, 248, 0.16)");

    // Floating energy light orbs
    for (let i = 0; i < 7; i++) {
      const ox = 360 + i * 200 + Math.sin(t * 1.1 + i * 1.7) * 32;
      const oy = 240 + (i % 3) * 120 + Math.cos(t * 1.4 + i) * 24;
      const col = i % 2 === 0 ? "rgba(56, 189, 248, 0.65)" : "rgba(251, 191, 36, 0.65)";
      const og = ctx.createRadialGradient(ox, oy, 3, ox, oy, 36);
      og.addColorStop(0, "#ffffff");
      og.addColorStop(0.3, col);
      og.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(ox, oy, 36, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const SCENE_MAP = {
    cozy_bedroom_dim: drawCozyBedroomDim,
    sunlit_bedroom_window: drawSunlitBedroomWindow,
    sunny_classroom: drawSunnyClassroom,
    warm_kitchen: drawWarmKitchen,
    rainy_city_street: drawRainyCityStreet,
    starry_rooftop: drawStarryRooftop,
    jiangnan_courtyard: drawJiangnanCourtyard,
    secret_lab_tower: drawSecretLabTower,
  };

  function isProceduralBg(bg) {
    return typeof bg === "string" && bg.startsWith("proc:");
  }

  function drawProceduralScene(ctx, bgKey, t, parallaxX = 0, parallaxY = 0) {
    const key = typeof bgKey === "string" ? bgKey.replace(/^proc:/, "") : "";
    const fn = SCENE_MAP[key] || drawSunlitBedroomWindow;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    fn(ctx, t, parallaxX, parallaxY);
    ctx.restore();
  }

  global.TheaterProceduralScenes = {
    SCENE_KEYS: Object.keys(SCENE_MAP),
    isProceduralBg,
    drawProceduralScene,
  };
})(window);
