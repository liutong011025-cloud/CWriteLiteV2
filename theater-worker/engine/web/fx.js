/* ==========================================================================
   Deterministic Composable FX Registry (23 primitives), 8 Dynamic Lighting
   Presets, and 8 Stage Transitions (zero Math.random() — pure function of t)
   ========================================================================== */
(function (global) {
  const W = 1920;
  const H = 1080;

  function hash(i, seed) {
    const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /* ---------- Existing 16 FX Primitives ---------- */

  function drawSunMotes(ctx, t) {
    ctx.save();
    const beamGrad = ctx.createLinearGradient(0, 0, 760, 820);
    beamGrad.addColorStop(0, "rgba(255, 245, 200, 0.18)");
    beamGrad.addColorStop(0.55, "rgba(255, 238, 175, 0.06)");
    beamGrad.addColorStop(1, "rgba(255, 238, 175, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(780, 0);
    ctx.lineTo(1180, H);
    ctx.lineTo(240, H);
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < 42; i++) {
      const bx = hash(i, 1) * W;
      const by = hash(i, 2) * H;
      const r = 2.2 + hash(i, 3) * 5.2;
      const vx = 12 + hash(i, 4) * 18;
      const vy = -(8 + hash(i, 5) * 16);
      const x = ((bx + t * vx + Math.sin(t * 0.9 + i) * 26) % W + W) % W;
      const y = ((by + t * vy) % H + H) % H;
      const alpha = 0.28 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.1 + i * 1.7));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.8);
      g.addColorStop(0, `rgba(255, 250, 220, ${alpha.toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 240, 180, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSunbeamsAngled(ctx, t) {
    ctx.save();
    for (let b = 0; b < 4; b++) {
      const sway = Math.sin(t * 0.45 + b * 1.3) * 32;
      const x0 = 180 + b * 360 + sway;
      const g = ctx.createLinearGradient(x0, 0, x0 + 420, H);
      g.addColorStop(0, "rgba(255, 251, 210, 0.26)");
      g.addColorStop(0.55, "rgba(254, 240, 138, 0.10)");
      g.addColorStop(1, "rgba(254, 240, 138, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + 185, 0);
      ctx.lineTo(x0 + 620, H);
      ctx.lineTo(x0 + 360, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawDustMotes(ctx, t) {
    ctx.save();
    for (let i = 0; i < 58; i++) {
      const bx = hash(i, 121) * W;
      const by = hash(i, 122) * H;
      const r = 1.6 + hash(i, 123) * 3.8;
      const x = ((bx + t * (6 + hash(i, 124) * 10) + Math.sin(t * 0.8 + i) * 20) % W + W) % W;
      const y = ((by - t * (4 + hash(i, 125) * 9) + Math.cos(t * 0.6 + i) * 16) % H + H) % H;
      const a = 0.22 + 0.52 * (0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.9));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
      g.addColorStop(0, `rgba(255, 248, 220, ${a.toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 248, 220, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFilmGrain(ctx, t) {
    ctx.save();
    // Steady warm 16mm glaze (zero brightness strobe)
    ctx.fillStyle = "rgba(255, 230, 185, 0.022)";
    ctx.fillRect(0, 82, W, H - 164);

    // Soft slow-drifting fine grain (zero random frame popping or vertical scratches)
    const spanH = H - 168;
    for (let i = 0; i < 180; i++) {
      const bx = hash(i, 11) * W;
      const by = hash(i, 12) * spanH;
      const vx = 7 + hash(i, 15) * 11;
      const vy = 4 + hash(i, 16) * 8;
      const x = ((bx + t * vx) % W + W) % W;
      const y = 84 + (((by + t * vy) % spanH + spanH) % spanH);
      const sz = 1.1 + hash(i, 13) * 1.7;
      const alpha = 0.022 + 0.013 * (0.5 + 0.5 * Math.sin(t * 1.3 + i));
      const light = hash(i, 14) > 0.5;
      ctx.fillStyle = light
        ? `rgba(255, 248, 230, ${alpha.toFixed(4)})`
        : `rgba(18, 14, 10, ${alpha.toFixed(4)})`;
      ctx.fillRect(x, y, sz, sz);
    }
    ctx.restore();
  }

  function drawRisingSteam(ctx, t) {
    ctx.save();
    for (let i = 0; i < 16; i++) {
      const cycle = ((t * (0.14 + hash(i, 31) * 0.12) + hash(i, 32)) % 1 + 1) % 1;
      const x = 180 + hash(i, 33) * (W - 360) + Math.sin(t * 0.8 + i * 2.1) * 48;
      const y = H - 80 - cycle * (H * 0.72);
      const r = 46 + cycle * 95;
      const a = Math.sin(cycle * Math.PI) * 0.14;
      const g = ctx.createRadialGradient(x, y, 6, x, y, r);
      g.addColorStop(0, `rgba(255, 246, 232, ${a.toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 246, 232, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRainStreaks(ctx, t) {
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 110; i++) {
      const speed = 780 + hash(i, 41) * 520;
      const len = 34 + hash(i, 42) * 56;
      const bx = hash(i, 43) * (W + 300);
      const by = hash(i, 44) * H;
      const y = ((by + t * speed) % (H + 120)) - 60;
      const x = ((bx - t * speed * 0.22) % (W + 300) + (W + 300)) % (W + 300) - 150;
      const alpha = 0.14 + hash(i, 45) * 0.26;
      ctx.strokeStyle = `rgba(196, 220, 248, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.2 + hash(i, 46) * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.22, y + len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStormFlash(ctx, t) {
    ctx.save();
    // Slow, gentle cloud sheen every 7 seconds (alpha <= 0.12, smooth bell curve)
    const cyc = ((t / 7.0) % 1 + 1) % 1;
    const dist = (cyc - 0.72) / 0.14;
    const sheen = 0.11 * Math.exp(-0.5 * dist * dist);
    if (sheen > 0.004) {
      const g = ctx.createRadialGradient(W * 0.5, H * 0.24, 60, W * 0.5, H * 0.36, W * 0.72);
      g.addColorStop(0, `rgba(224, 242, 254, ${sheen.toFixed(4)})`);
      g.addColorStop(1, "rgba(224, 242, 254, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  function drawSnowfall(ctx, t) {
    ctx.save();
    for (let i = 0; i < 72; i++) {
      const r = 2.5 + hash(i, 141) * 5.5;
      const vy = 42 + hash(i, 142) * 56;
      const x = ((hash(i, 143) * W + Math.sin(t * (0.9 + hash(i, 144)) + i) * 52) % W + W) % W;
      const y = ((hash(i, 145) * H + t * vy) % H + H) % H;
      const a = 0.48 + hash(i, 146) * 0.42;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.6);
      g.addColorStop(0, `rgba(255, 255, 255, ${a.toFixed(3)})`);
      g.addColorStop(1, "rgba(224, 242, 254, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawAutumnLeaves(ctx, t) {
    ctx.save();
    const colors = ["#ea580c", "#d97706", "#dc2626", "#f59e0b", "#b45309"];
    for (let i = 0; i < 32; i++) {
      const bx = hash(i, 151) * W;
      const by = hash(i, 152) * H;
      const x = ((bx + t * (28 + hash(i, 153) * 32) + Math.sin(t * 1.6 + i) * 44) % W + W) % W;
      const y = ((by + t * (34 + hash(i, 154) * 36)) % H + H) % H;
      const rot = t * (1.2 + hash(i, 155) * 1.4) + i;
      const sz = 9 + hash(i, 156) * 9;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = colors[i % colors.length];
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.moveTo(-sz, 0);
      ctx.quadraticCurveTo(0, -sz * 0.75, sz, 0);
      ctx.quadraticCurveTo(0, sz * 0.75, -sz, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPlumRainPetals(ctx, t) {
    ctx.save();
    ctx.strokeStyle = "rgba(226, 232, 240, 0.20)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 45; i++) {
      const x = ((hash(i, 51) * W - t * 65) % W + W) % W;
      const y = ((hash(i, 52) * H + t * 340) % H + H) % H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 10, y + 48);
      ctx.stroke();
    }
    for (let i = 0; i < 28; i++) {
      const bx = hash(i, 53) * W;
      const by = hash(i, 54) * H;
      const x = ((bx - t * (32 + hash(i, 55) * 30) + Math.sin(t * 1.4 + i) * 35) % W + W) % W;
      const y = ((by + t * (28 + hash(i, 56) * 28)) % H + H) % H;
      const rot = t * (0.9 + hash(i, 57)) + i;
      const sz = 6 + hash(i, 58) * 7;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = i % 3 === 0 ? "rgba(244, 182, 194, 0.78)" : "rgba(255, 246, 242, 0.76)";
      ctx.beginPath();
      ctx.ellipse(0, 0, sz, sz * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawHoloScanlines(ctx, t) {
    ctx.save();
    ctx.fillStyle = "rgba(34, 211, 238, 0.045)";
    for (let y = 0; y < H; y += 6) {
      ctx.fillRect(0, y, W, 2);
    }
    const sweepY = ((t * 155) % (H + 200)) - 100;
    const g = ctx.createLinearGradient(0, sweepY - 60, 0, sweepY + 60);
    g.addColorStop(0, "rgba(34, 211, 238, 0)");
    g.addColorStop(0.5, "rgba(34, 211, 238, 0.16)");
    g.addColorStop(1, "rgba(34, 211, 238, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, sweepY - 60, W, 120);

    for (let i = 0; i < 8; i++) {
      const hBar = 8 + 18 * (0.5 + 0.5 * Math.sin(t * 4.5 + i * 0.9));
      ctx.fillStyle = "rgba(56, 189, 248, 0.55)";
      ctx.fillRect(W - 148 + i * 12, 68 - hBar, 6, hBar);
    }
    ctx.restore();
  }

  function drawDataParticles(ctx, t) {
    ctx.save();
    for (let i = 0; i < 36; i++) {
      const x = ((hash(i, 61) * W + Math.sin(t * 0.6 + i) * 28) % W + W) % W;
      const y = ((hash(i, 62) * H - t * (28 + hash(i, 63) * 42)) % H + H) % H;
      const s = 3 + hash(i, 64) * 5;
      const a = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3 + i));
      ctx.strokeStyle = i % 2 === 0 ? `rgba(34, 211, 238, ${a.toFixed(3)})` : `rgba(129, 140, 248, ${a.toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(x - s, y - s, s * 2, s * 2);
    }
    ctx.restore();
  }

  function drawComicSpeedlines(ctx, t) {
    ctx.save();
    const cx = W * 0.5;
    const cy = H * 0.48;
    const n = 56;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + Math.sin(t * 2.0 + i) * 0.012;
      const rInner = 640 + hash(i, 71) * 190;
      const rOuter = 1240;
      const alpha = 0.14 + hash(i, 72) * 0.20;
      ctx.strokeStyle = i % 5 === 0 ? `rgba(253, 224, 71, ${(alpha * 1.4).toFixed(3)})` : `rgba(17, 24, 39, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.5 + hash(i, 73) * 4.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
      ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(239, 68, 68, 0.28)";
    for (let gx = 0; gx < 10; gx++) {
      for (let gy = 0; gy < 6; gy++) {
        if (gx + gy > 9) continue;
        const r = Math.max(1.2, 5.2 - (gx + gy) * 0.45);
        ctx.beginPath();
        ctx.arc(W - 44 - gx * 18, 44 + gy * 18, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawSpotlightBeam(ctx, t) {
    ctx.save();
    const sx = W * 0.5 + Math.sin(t * 0.55) * 320;
    const grad = ctx.createRadialGradient(sx, H * 0.58, 40, sx, H * 0.55, 620);
    grad.addColorStop(0, "rgba(254, 243, 199, 0.22)");
    grad.addColorStop(0.55, "rgba(245, 158, 11, 0.08)");
    grad.addColorStop(1, "rgba(2, 6, 23, 0.48)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const cone = ctx.createLinearGradient(sx, 0, sx, H * 0.9);
    cone.addColorStop(0, "rgba(254, 243, 199, 0.20)");
    cone.addColorStop(1, "rgba(254, 243, 199, 0)");
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(sx - 60, 0);
    ctx.lineTo(sx + 60, 0);
    ctx.lineTo(sx + 440, H);
    ctx.lineTo(sx - 440, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMagicRunes(ctx, t) {
    ctx.save();
    const rings = [
      { x: 250, y: 230, r: 95, dir: 1 },
      { x: W - 260, y: 240, r: 108, dir: -1 },
    ];
    for (const ring of rings) {
      ctx.save();
      ctx.translate(ring.x, ring.y);
      ctx.rotate(t * 0.28 * ring.dir);
      ctx.strokeStyle = "rgba(251, 191, 36, 0.34)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, ring.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, ring.r * 0.74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(216, 180, 254, 0.36)";
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        for (let v = 0; v < 3; v++) {
          const a = (v / 3) * Math.PI * 2 + k * Math.PI;
          const px = Math.cos(a) * ring.r * 0.72;
          const py = Math.sin(a) * ring.r * 0.72;
          if (v === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawFireflies(ctx, t) {
    ctx.save();
    for (let i = 0; i < 44; i++) {
      const bx = hash(i, 81) * W;
      const by = 80 + hash(i, 82) * (H - 180);
      const x = bx + Math.sin(t * (0.7 + hash(i, 83)) + i * 1.9) * 58;
      const y = by + Math.cos(t * (0.6 + hash(i, 84)) + i * 2.3) * 42;
      const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 3.1 + i * 2.1), 2);
      const r = 4 + hash(i, 85) * 6;
      const isGold = i % 3 !== 0;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
      g.addColorStop(0, isGold ? `rgba(254, 240, 138, ${pulse.toFixed(3)})` : `rgba(216, 180, 254, ${pulse.toFixed(3)})`);
      g.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPixelStars(ctx, t) {
    ctx.save();
    const colors = ["#facc15", "#38bdf8", "#f472b6", "#4ade80", "#ffffff"];
    for (let i = 0; i < 28; i++) {
      const x = ((hash(i, 91) * W + Math.sin(t * 0.8 + i) * 20) % W + W) % W;
      const y = ((hash(i, 92) * (H - 180) + 60 - t * 20) % (H - 180) + (H - 180)) % (H - 180);
      const u = 4.0 + 1.0 * (0.5 + 0.5 * Math.sin(t * 2.2 + i));
      const alpha = 0.48 + 0.36 * (0.5 + 0.5 * Math.sin(t * 2.0 + i * 1.3));
      ctx.fillStyle = colors[i % colors.length];
      ctx.globalAlpha = alpha;
      ctx.fillRect(x, y - u * 2, u, u * 5);
      ctx.fillRect(x - u * 2, y, u * 5, u);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y, u, u);
    }
    ctx.restore();
  }

  function drawConfettiBurst(ctx, t) {
    ctx.save();
    const palette = ["#ef4444", "#facc15", "#3b82f6", "#22c55e", "#f472b6", "#a855f7"];
    for (let i = 0; i < 42; i++) {
      const x = ((hash(i, 101) * W + Math.sin(t * 1.8 + i) * 44) % W + W) % W;
      const y = ((hash(i, 102) * H + t * (75 + hash(i, 103) * 75)) % H + H) % H;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * (2.5 + hash(i, 104) * 2) + i);
      ctx.fillStyle = palette[i % palette.length];
      ctx.globalAlpha = 0.82;
      ctx.fillRect(-7, -4, 14, 8);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawConfettiCelebration(ctx, t) {
    drawConfettiBurst(ctx, t);
    ctx.save();
    const palette = ["#fde047", "#38bdf8", "#f472b6", "#4ade80"];
    for (let i = 0; i < 20; i++) {
      const x = ((hash(i, 171) * W + Math.cos(t * 1.5 + i) * 38) % W + W) % W;
      const y = ((hash(i, 172) * H + t * (55 + hash(i, 173) * 65)) % H + H) % H;
      ctx.strokeStyle = palette[i % palette.length];
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 1.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRedAlertPulse(ctx, t) {
    ctx.save();
    const a = 0.14 + 0.16 * (0.5 + 0.5 * Math.sin(t * 6.0));
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.62);
    g.addColorStop(0, "rgba(239, 68, 68, 0)");
    g.addColorStop(1, `rgba(220, 38, 38, ${a.toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawMirrorShimmer(ctx, t) {
    ctx.save();
    const xPos = ((t * 220) % (W + 700)) - 350;
    const g = ctx.createLinearGradient(xPos - 180, 0, xPos + 180, H);
    g.addColorStop(0, "rgba(255, 255, 255, 0)");
    g.addColorStop(0.5, "rgba(224, 242, 254, 0.18)");
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawCurtainFrame(ctx, t) {
    ctx.save();
    for (const sx of [W * 0.34, W * 0.66]) {
      const spot = ctx.createRadialGradient(sx, 0, 20, sx, 260, 560);
      spot.addColorStop(0, "rgba(254, 240, 175, 0.22)");
      spot.addColorStop(1, "rgba(254, 240, 175, 0)");
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, W, H);
    }

    const floorGrad = ctx.createLinearGradient(0, H - 56, 0, H);
    floorGrad.addColorStop(0, "#4a1c12");
    floorGrad.addColorStop(0.25, "#7c2d12");
    floorGrad.addColorStop(1, "#2a0e09");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, H - 48, W, 48);
    ctx.fillStyle = "#eab308";
    ctx.fillRect(0, H - 51, W, 3);

    const sideW = 148;
    const sway = Math.sin(t * 0.9) * 5;
    for (const side of ["left", "right"]) {
      const isLeft = side === "left";
      ctx.save();
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(0, 0);
        ctx.lineTo(sideW + 22, 0);
        ctx.quadraticCurveTo(sideW - 22 + sway, H * 0.42, sideW - 44, H * 0.62);
        ctx.quadraticCurveTo(sideW + 6 + sway, H * 0.84, sideW - 18, H);
        ctx.lineTo(0, H);
      } else {
        ctx.moveTo(W, 0);
        ctx.lineTo(W - sideW - 22, 0);
        ctx.quadraticCurveTo(W - sideW + 22 - sway, H * 0.42, W - sideW + 44, H * 0.62);
        ctx.quadraticCurveTo(W - sideW - 6 - sway, H * 0.84, W - sideW + 18, H);
        ctx.lineTo(W, H);
      }
      ctx.closePath();
      const grad = ctx.createLinearGradient(isLeft ? 0 : W - sideW - 20, 0, isLeft ? sideW + 20 : W, 0);
      grad.addColorStop(0, "#450a0a");
      grad.addColorStop(0.28, "#991b1b");
      grad.addColorStop(0.50, "#641010");
      grad.addColorStop(0.76, "#b91c1c");
      grad.addColorStop(1, "#450a0a");
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#eab308";
      ctx.stroke();

      const cordY = H * 0.61;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 7;
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(0, cordY - 12);
        ctx.quadraticCurveTo(sideW * 0.55, cordY + 14, sideW - 40, cordY);
      } else {
        ctx.moveTo(W, cordY - 12);
        ctx.quadraticCurveTo(W - sideW * 0.55, cordY + 14, W - sideW + 40, cordY);
      }
      ctx.stroke();
      ctx.restore();
    }

    const swags = 7;
    const swW = W / swags;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 56);
    for (let i = swags - 1; i >= 0; i--) {
      const x1 = i * swW;
      const xc = x1 + swW * 0.5;
      ctx.quadraticCurveTo(xc, 114, x1, 56);
    }
    ctx.closePath();
    const valGrad = ctx.createLinearGradient(0, 0, 0, 110);
    valGrad.addColorStop(0, "#450a0a");
    valGrad.addColorStop(0.65, "#991b1b");
    valGrad.addColorStop(1, "#7f1d1d");
    ctx.fillStyle = valGrad;
    ctx.fill();
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  /* ========================================================================
     Axis 4A: 8 Decoupled Dynamic Lighting Presets
     ======================================================================== */
  function drawLighting(ctx, lightingId, t, alphaMult = 1.0) {
    if (!lightingId || alphaMult <= 0.001) return;
    ctx.save();
    if (alphaMult < 0.999) {
      ctx.globalAlpha = clamp(alphaMult, 0, 1);
    }
    if (lightingId === "morning_gold") {
      const g = ctx.createLinearGradient(0, 0, W * 0.85, H);
      g.addColorStop(0, "rgba(254, 240, 138, 0.26)");
      g.addColorStop(0.5, "rgba(253, 224, 71, 0.08)");
      g.addColorStop(1, "rgba(255, 251, 235, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (lightingId === "daylight_crisp") {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "rgba(224, 242, 254, 0.14)");
      g.addColorStop(0.6, "rgba(255, 255, 255, 0.05)");
      g.addColorStop(1, "rgba(186, 230, 253, 0.08)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (lightingId === "golden_hour") {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, "rgba(251, 146, 60, 0.24)");
      g.addColorStop(0.55, "rgba(245, 158, 11, 0.12)");
      g.addColorStop(1, "rgba(124, 45, 18, 0.22)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (lightingId === "twilight_violet") {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "rgba(76, 29, 149, 0.26)");
      g.addColorStop(0.55, "rgba(124, 58, 237, 0.12)");
      g.addColorStop(1, "rgba(15, 23, 42, 0.34)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (lightingId === "midnight_blue") {
      ctx.fillStyle = "rgba(10, 22, 54, 0.36)";
      ctx.fillRect(0, 0, W, H);
      const moon = ctx.createRadialGradient(W * 0.78, 160, 20, W * 0.78, 160, 620);
      moon.addColorStop(0, "rgba(186, 230, 253, 0.16)");
      moon.addColorStop(1, "rgba(15, 23, 42, 0)");
      ctx.fillStyle = moon;
      ctx.fillRect(0, 0, W, H);
    } else if (lightingId === "dim_indoor") {
      // Dramatic warm-center dim room vignette (stark contrast vs morning_gold!)
      const g = ctx.createRadialGradient(W * 0.44, H * 0.46, 120, W * 0.5, H * 0.5, W * 0.65);
      g.addColorStop(0, "rgba(251, 191, 36, 0.06)");
      g.addColorStop(0.52, "rgba(15, 18, 34, 0.36)");
      g.addColorStop(1, "rgba(6, 9, 20, 0.68)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (lightingId === "neon_cyber") {
      const g1 = ctx.createLinearGradient(0, 0, W, 0);
      g1.addColorStop(0, "rgba(6, 182, 212, 0.22)");
      g1.addColorStop(0.5, "rgba(15, 23, 42, 0.08)");
      g1.addColorStop(1, "rgba(217, 70, 239, 0.20)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
    } else if (lightingId === "stage_spotlight") {
      const sx = W * 0.5 + Math.sin(t * 0.4) * 140;
      const g = ctx.createRadialGradient(sx, H * 0.45, 90, sx, H * 0.5, 720);
      g.addColorStop(0, "rgba(255, 250, 220, 0.14)");
      g.addColorStop(0.55, "rgba(15, 12, 20, 0.25)");
      g.addColorStop(1, "rgba(5, 6, 12, 0.68)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  const FX_REGISTRY = {
    sun_motes: { layer: "fg", draw: drawSunMotes },
    sunbeams_angled: { layer: "fg", draw: drawSunbeamsAngled },
    dust_motes: { layer: "fg", draw: drawDustMotes },
    film_grain: { layer: "fg", draw: drawFilmGrain },
    rising_steam: { layer: "bg", draw: drawRisingSteam },
    rain_streaks: { layer: "fg", draw: drawRainStreaks },
    storm_flash: { layer: "fg", draw: drawStormFlash },
    snowfall: { layer: "fg", draw: drawSnowfall },
    autumn_leaves: { layer: "fg", draw: drawAutumnLeaves },
    plum_rain_petals: { layer: "fg", draw: drawPlumRainPetals },
    holo_scanlines: { layer: "fg", draw: drawHoloScanlines },
    data_particles: { layer: "bg", draw: drawDataParticles },
    comic_speedlines: { layer: "bg", draw: drawComicSpeedlines },
    spotlight_beam: { layer: "fg", draw: drawSpotlightBeam },
    magic_runes: { layer: "bg", draw: drawMagicRunes },
    fireflies: { layer: "fg", draw: drawFireflies },
    pixel_stars: { layer: "fg", draw: drawPixelStars },
    confetti_burst: { layer: "fg", draw: drawConfettiBurst },
    confetti_celebration: { layer: "fg", draw: drawConfettiCelebration },
    red_alert_pulse: { layer: "fg", draw: drawRedAlertPulse },
    mirror_shimmer: { layer: "fg", draw: drawMirrorShimmer },
    curtain_frame: { layer: "fg", draw: drawCurtainFrame },
    curtain_drapes: { layer: "fg", draw: drawCurtainFrame },
  };

  function drawSceneFX(bgCtx, fgCtx, fxList, t, lightingId, prevLightingId = null, lightingBlend = 1.0) {
    bgCtx.clearRect(0, 0, W, H);
    fgCtx.clearRect(0, 0, W, H);
    if (prevLightingId && prevLightingId !== lightingId && lightingBlend < 0.999) {
      drawLighting(fgCtx, prevLightingId, t, 1.0 - lightingBlend);
      if (lightingId) {
        drawLighting(fgCtx, lightingId, t, lightingBlend);
      }
    } else if (lightingId) {
      drawLighting(fgCtx, lightingId, t, 1.0);
    }
    if (!Array.isArray(fxList)) return;
    for (const name of fxList) {
      const mod = FX_REGISTRY[name];
      if (!mod) continue;
      const ctx = mod.layer === "bg" ? bgCtx : fgCtx;
      mod.draw(ctx, t);
    }
  }

  function drawCrossfadeSceneFX(bgCtx, fgCtx, outFx, outLight, inFx, inLight, t, blend) {
    bgCtx.clearRect(0, 0, W, H);
    fgCtx.clearRect(0, 0, W, H);
    const b = clamp(blend, 0, 1);
    const aOut = 1.0 - b;
    const aIn = b;

    if (outLight && aOut > 0.002) {
      drawLighting(fgCtx, outLight, t, aOut);
    }
    if (inLight && aIn > 0.002) {
      drawLighting(fgCtx, inLight, t, aIn);
    }

    const drawList = (list, alpha) => {
      if (!Array.isArray(list) || alpha <= 0.002) return;
      for (const name of list) {
        const mod = FX_REGISTRY[name];
        if (!mod) continue;
        const ctx = mod.layer === "bg" ? bgCtx : fgCtx;
        ctx.save();
        ctx.globalAlpha = alpha;
        mod.draw(ctx, t);
        ctx.restore();
      }
    };
    drawList(outFx, aOut);
    drawList(inFx, aIn);
  }

  function drawCreditsMotes(ctx, t, alpha = 1.0) {
    if (alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    for (let i = 0; i < 36; i++) {
      const bx = hash(i, 811) * W;
      const by = hash(i, 812) * H;
      const r = 1.8 + hash(i, 813) * 3.4;
      const x = ((bx + t * (10 + hash(i, 814) * 14) + Math.sin(t * 0.7 + i) * 24) % W + W) % W;
      const y = ((by - t * (9 + hash(i, 815) * 12) + Math.cos(t * 0.6 + i) * 18) % H + H) % H;
      const a = 0.16 + 0.34 * (0.5 + 0.5 * Math.sin(t * 1.9 + i * 1.7));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.0);
      g.addColorStop(0, i % 3 === 0 ? `rgba(254, 240, 138, ${a.toFixed(3)})` : `rgba(224, 242, 254, ${a.toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawIntertitleMotes(ctx, t, isLightMatte = false, alpha = 1.0) {
    if (alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    for (let i = 0; i < 34; i++) {
      const bx = hash(i, 851) * W;
      const by = hash(i, 852) * H;
      const r = 2.6 + hash(i, 853) * 4.8;
      const x = ((bx + t * (16 + hash(i, 854) * 20) + Math.sin(t * 0.9 + i) * 32) % W + W) % W;
      const y = ((by - t * (12 + hash(i, 855) * 16) + Math.cos(t * 0.7 + i) * 22) % H + H) % H;
      const a = 0.20 + 0.34 * (0.5 + 0.5 * Math.sin(t * 1.8 + i * 1.5));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
      if (isLightMatte) {
        g.addColorStop(0, i % 2 === 0 ? `rgba(217, 119, 6, ${a.toFixed(3)})` : `rgba(245, 158, 11, ${(a * 0.85).toFixed(3)})`);
        g.addColorStop(1, "rgba(245, 158, 11, 0)");
      } else {
        g.addColorStop(0, i % 3 === 0 ? `rgba(254, 240, 138, ${a.toFixed(3)})` : `rgba(186, 230, 253, ${a.toFixed(3)})`);
        g.addColorStop(1, "rgba(255, 255, 255, 0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function smooth01(u) {
    const x = clamp(u, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function plateauCover(p, holdLo = 0.46, holdHi = 0.54) {
    if (p <= 0 || p >= 1) return 0;
    if (p < holdLo) return smooth01(p / holdLo);
    if (p <= holdHi) return 1.0;
    return smooth01((1 - p) / (1 - holdHi));
  }

  /* ========================================================================
     Axis 6B: 8 Stage Transitions (p in [0, 1], 100% opaque cover across [0.46, 0.54])
     ======================================================================== */
  function drawTransition(ctx, type, p) {
    ctx.clearRect(0, 0, W, H);
    if (p <= 0 || p >= 1 || type === "crossfade") return;
    const eased = plateauCover(p, 0.46, 0.54);

    ctx.save();
    if (type === "dip_black") {
      ctx.fillStyle = `rgba(6, 7, 10, ${clamp(eased, 0, 1).toFixed(4)})`;
      ctx.fillRect(0, 0, W, H);
    } else if (type === "curtain_wipe") {
      const cw = W * 0.52 * eased;
      const gL = ctx.createLinearGradient(0, 0, Math.max(1, cw), 0);
      gL.addColorStop(0, "#450a0a");
      gL.addColorStop(0.55, "#991b1b");
      gL.addColorStop(1, "#7f1d1d");
      ctx.fillStyle = gL;
      ctx.fillRect(0, 0, cw, H);
      ctx.fillRect(W - cw, 0, cw, H);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(cw - 6, 0, 6, H);
      ctx.fillRect(W - cw, 0, 6, H);
    } else if (type === "ink_wash") {
      const baseInk = Math.pow(eased, 1.35);
      if (baseInk > 0.001) {
        ctx.fillStyle = `rgba(20, 26, 36, ${clamp(baseInk, 0, 1).toFixed(4)})`;
        ctx.fillRect(0, 0, W, H);
      }
      const r = 1480 * eased;
      for (let i = 0; i < 6; i++) {
        const cx = W * (0.12 + i * 0.152);
        const cy = H * (0.34 + (i % 2) * 0.32);
        const g = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, Math.max(1, r));
        g.addColorStop(0, `rgba(20, 26, 36, ${clamp(eased, 0, 1).toFixed(4)})`);
        g.addColorStop(1, "rgba(20, 26, 36, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "comic_wipe" || type === "comic_slash") {
      const slant = 210;
      if (p < 0.46) {
        const q = smooth01(p / 0.46);
        const edgeX = (W + slant) * (1 - q) - slant;
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.moveTo(edgeX + slant, 0);
        ctx.lineTo(W + slant, 0);
        ctx.lineTo(W + slant, H);
        ctx.lineTo(edgeX, H);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(edgeX + slant, 0);
        ctx.lineTo(edgeX, H);
        ctx.stroke();
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(edgeX + slant + 24, 0);
        ctx.lineTo(edgeX + 24, H);
        ctx.stroke();
      } else if (p <= 0.54) {
        ctx.fillStyle = "#fde047";
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(W * 0.55, 0);
        ctx.lineTo(W * 0.45, H);
        ctx.stroke();
      } else {
        const q = smooth01((p - 0.54) / 0.46);
        const edgeX = (W + slant) * (1 - q);
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.moveTo(-slant, 0);
        ctx.lineTo(edgeX, 0);
        ctx.lineTo(edgeX - slant, H);
        ctx.lineTo(-slant, H);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(edgeX, 0);
        ctx.lineTo(edgeX - slant, H);
        ctx.stroke();
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(edgeX - 24, 0);
        ctx.lineTo(edgeX - slant - 24, H);
        ctx.stroke();
      }
    } else if (type === "iris_circle") {
      const maxR = Math.hypot(W / 2, H / 2) + 30;
      const holeR = Math.max(0, maxR * (1 - eased));
      ctx.fillStyle = "#060812";
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      if (holeR > 0.5) {
        ctx.arc(W / 2, H / 2, holeR, 0, Math.PI * 2, true);
      }
      ctx.fill("evenodd");
    } else if (type === "page_turn") {
      // Seamless opaque parchment page turn: 100% covered across p in [0.46, 0.54]
      if (p < 0.46) {
        const q = smooth01(p / 0.46);
        const foldX = W * (1.0 - q);
        const creaseW = Math.sin(q * Math.PI) * 140;

        // Soft cast shadow ahead of lifting page edge
        if (creaseW > 1) {
          const shG = ctx.createLinearGradient(foldX - creaseW * 1.1, 0, foldX, 0);
          shG.addColorStop(0, "rgba(18, 12, 6, 0)");
          shG.addColorStop(1, `rgba(18, 12, 6, ${(0.42 * Math.sin(q * Math.PI)).toFixed(3)})`);
          ctx.fillStyle = shG;
          ctx.fillRect(foldX - creaseW * 1.1, 0, creaseW * 1.1, H);
        }

        // Opaque warm parchment covering [foldX .. W]
        ctx.fillStyle = "#f5ecd8";
        ctx.fillRect(foldX, 0, W - foldX + 2, H);

        // Curved highlight/shadow crease at foldX
        if (creaseW > 1) {
          const pg = ctx.createLinearGradient(foldX, 0, foldX + creaseW, 0);
          pg.addColorStop(0, "#d8c7ab");
          pg.addColorStop(0.28, "#fffdf6");
          pg.addColorStop(0.70, "#f5ecd8");
          pg.addColorStop(1, "rgba(245, 236, 216, 0)");
          ctx.fillStyle = pg;
          ctx.fillRect(foldX, 0, creaseW, H);
          ctx.strokeStyle = "rgba(120, 84, 48, 0.36)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(foldX, 0);
          ctx.lineTo(foldX, H);
          ctx.stroke();
        }
      } else if (p <= 0.54) {
        // Full-frame opaque warm parchment across the exact cut point
        const pg = ctx.createLinearGradient(0, 0, W, 0);
        pg.addColorStop(0, "#efe4cd");
        pg.addColorStop(0.5, "#faf4e6");
        pg.addColorStop(1, "#efe4cd");
        ctx.fillStyle = pg;
        ctx.fillRect(0, 0, W, H);
      } else {
        const q = smooth01((p - 0.54) / 0.46);
        const foldX = W * (1.0 - q);
        const creaseW = Math.sin(q * Math.PI) * 140;

        // Opaque parchment sweeping off [0 .. foldX], revealing new scene on [foldX .. W]
        ctx.fillStyle = "#f5ecd8";
        ctx.fillRect(0, 0, foldX, H);

        if (creaseW > 1) {
          const pg = ctx.createLinearGradient(foldX - creaseW, 0, foldX, 0);
          pg.addColorStop(0, "rgba(245, 236, 216, 0)");
          pg.addColorStop(0.35, "#f5ecd8");
          pg.addColorStop(0.75, "#fffdf6");
          pg.addColorStop(1, "#cbb898");
          ctx.fillStyle = pg;
          ctx.fillRect(foldX - creaseW, 0, creaseW, H);

          const shG = ctx.createLinearGradient(foldX, 0, foldX + creaseW * 0.9, 0);
          shG.addColorStop(0, `rgba(18, 12, 6, ${(0.38 * Math.sin(q * Math.PI)).toFixed(3)})`);
          shG.addColorStop(1, "rgba(18, 12, 6, 0)");
          ctx.fillStyle = shG;
          ctx.fillRect(foldX, 0, creaseW * 0.9, H);

          ctx.strokeStyle = "rgba(120, 84, 48, 0.36)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(foldX, 0);
          ctx.lineTo(foldX, H);
          ctx.stroke();
        }
      }
    } else if (type === "glitch_cut") {
      // Sleek non-strobing holographic shutter-scan dissolve (zero neon flashing bars!)
      const fullCover = plateauCover(p, 0.44, 0.56);
      const veilAlpha = 0.98 * fullCover;
      ctx.fillStyle = `rgba(8, 16, 34, ${veilAlpha.toFixed(4)})`;
      ctx.fillRect(0, 0, W, H);

      // Subtle holographic horizontal grid sheen
      if (fullCover > 0.05) {
        ctx.fillStyle = `rgba(56, 189, 248, ${(0.045 * fullCover).toFixed(4)})`;
        for (let y = 0; y < H; y += 12) {
          ctx.fillRect(0, y, W, 1.5);
        }
      }

      // 2 smooth continuous cyan laser scan beams sweeping continuously across Y
      const beamEnv = Math.sin(p * Math.PI);
      const y1 = -60 + p * (H + 120);
      const y2 = H + 60 - p * (H + 120);

      const g1 = ctx.createLinearGradient(0, y1 - 75, 0, y1 + 75);
      g1.addColorStop(0, "rgba(34, 211, 238, 0)");
      g1.addColorStop(0.5, `rgba(103, 232, 249, ${(0.52 * beamEnv).toFixed(4)})`);
      g1.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, y1 - 75, W, 150);
      ctx.fillStyle = `rgba(186, 248, 255, ${(0.78 * beamEnv).toFixed(4)})`;
      ctx.fillRect(0, y1 - 1.5, W, 3);

      const g2 = ctx.createLinearGradient(0, y2 - 55, 0, y2 + 55);
      g2.addColorStop(0, "rgba(56, 189, 248, 0)");
      g2.addColorStop(0.5, `rgba(56, 189, 248, ${(0.32 * beamEnv).toFixed(4)})`);
      g2.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, y2 - 55, W, 110);
      ctx.fillStyle = `rgba(125, 211, 252, ${(0.48 * beamEnv).toFixed(4)})`;
      ctx.fillRect(0, y2 - 1, W, 2);
    }
    ctx.restore();
  }

  global.TheaterFX = {
    FX_REGISTRY,
    drawLighting,
    drawSceneFX,
    drawCrossfadeSceneFX,
    drawCreditsMotes,
    drawIntertitleMotes,
    drawTransition,
  };
})(window);
