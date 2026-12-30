/* 비바리움 키퍼 — 프로시저럴 PBR 텍스처 (Canvas → THREE.CanvasTexture)
   종별 피부(albedo/bump/roughness/head/eye) + 사육장·방 배경 텍스처를 코드로 생성. */
(function () {
  const BV = (window.BV = window.BV || {});
  const T = (BV.tex = {});

  /* ---------------- helpers ---------------- */
  function C(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  T.canvas = C;

  function R(seed) {
    let a = (seed || 1) >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  T.rng = R;

  function hex2rgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(h, a) { const c = hex2rgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mixHex(a, b, t) {
    const A = hex2rgb(a), B = hex2rgb(b);
    const r = Math.round(A[0] + (B[0] - A[0]) * t), g = Math.round(A[1] + (B[1] - A[1]) * t), bl = Math.round(A[2] + (B[2] - A[2]) * t);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }
  T.mixHex = mixHex; T.rgba = rgba;

  function blobPath(ctx, x, y, rx, ry, rand, wob) {
    const n = 10, pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = 1 + (rand() - 0.5) * wob;
      pts.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]);
    }
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i % n], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      if (i === 0) ctx.moveTo(p1[0], p1[1]);
      ctx.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
        p2[0], p2[1]);
    }
    ctx.closePath();
  }
  function blob(ctx, x, y, rx, ry, rand, wob, fill, stroke, lw) {
    blobPath(ctx, x, y, rx, ry, rand, wob);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 3; ctx.lineJoin = 'round'; ctx.stroke(); }
  }

  function mkTex(canvas, srgb, rx, ry) {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    if (rx || ry) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); }
    t.anisotropy = 4;
    return t;
  }
  T.mkTex = mkTex;

  function vgray(v) { const k = Math.max(0, Math.min(255, Math.round(v * 255))); return 'rgb(' + k + ',' + k + ',' + k + ')'; }

  /* ---------------- body / head / eye skin ---------------- */
  const skinCache = {};

  function drawBodyBase(ctx, W, H, pal) {
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0.00, pal.belly);
    g.addColorStop(0.055, pal.belly);
    g.addColorStop(0.105, mixHex(pal.belly, pal.flank, 0.72));
    g.addColorStop(0.17, pal.flank);
    g.addColorStop(0.32, mixHex(pal.flank, pal.dorsal, 0.55));
    g.addColorStop(0.44, pal.dorsal);
    g.addColorStop(0.50, pal.dorsal);
    g.addColorStop(0.56, pal.dorsal);
    g.addColorStop(0.68, mixHex(pal.flank, pal.dorsal, 0.55));
    g.addColorStop(0.83, pal.flank);
    g.addColorStop(0.895, mixHex(pal.belly, pal.flank, 0.72));
    g.addColorStop(0.945, pal.belly);
    g.addColorStop(1.00, pal.belly);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  function postFinish(ctx, W, H, rand) {
    // fine grain
    for (let i = 0; i < 4200; i++) {
      const x = rand() * W, y = rand() * H, s = 1 + rand() * 1.6;
      ctx.fillStyle = rand() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.035)';
      ctx.fillRect(x, y, s, s * (1 + rand()));
    }
    // tail tip darken
    let g = ctx.createLinearGradient(0, H * 0.9, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = g; ctx.fillRect(0, H * 0.9, W, H * 0.1);
    // neck slight shade
    g = ctx.createLinearGradient(0, 0, 0, H * 0.04);
    g.addColorStop(0, 'rgba(0,0,0,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.04);
  }

  const BODY_DRAW = {};

  BODY_DRAW.blue_insularis = function (ctx, W, H, pal, rand) {
    // faint transverse banding
    for (let i = 0; i < 24; i++) {
      const y = H * (0.03 + i * 0.041);
      const g = ctx.createLinearGradient(0, y - 16, 0, y + 16);
      g.addColorStop(0, 'rgba(5,56,80,0)'); g.addColorStop(0.5, 'rgba(5,56,80,0.17)'); g.addColorStop(1, 'rgba(5,56,80,0)');
      ctx.fillStyle = g; ctx.fillRect(W * 0.18, y - 16, W * 0.64, 32);
    }
    // dorsal ridge tone
    let g = ctx.createLinearGradient(W * 0.34, 0, W * 0.66, 0);
    g.addColorStop(0, 'rgba(6,78,108,0)'); g.addColorStop(0.5, 'rgba(6,66,96,0.3)'); g.addColorStop(1, 'rgba(6,78,108,0)');
    ctx.fillStyle = g; ctx.fillRect(W * 0.34, 0, W * 0.32, H);
    // bright flank streaks (subtle)
    for (const fx of [0.2, 0.8]) {
      g = ctx.createLinearGradient(W * (fx - 0.05), 0, W * (fx + 0.05), 0);
      g.addColorStop(0, 'rgba(120,240,246,0)'); g.addColorStop(0.5, 'rgba(120,240,246,0.10)'); g.addColorStop(1, 'rgba(120,240,246,0)');
      ctx.fillStyle = g; ctx.fillRect(W * (fx - 0.05), 0, W * 0.1, H);
    }
    // scale mosaic speckles (rich turquoise dorsal with cobalt/dark mottling)
    for (let i = 0; i < 2400; i++) {
      const x = W * (0.13 + 0.74 * rand()), y = H * rand(), r = rand();
      const w = 1.4 + rand() * 4.2, h = 3 + rand() * 7;
      let col;
      if (r < 0.4) col = 'rgba(6,62,86,' + (0.22 + rand() * 0.4) + ')';
      else if (r < 0.6) col = 'rgba(22,78,196,' + (0.24 + rand() * 0.42) + ')';
      else if (r < 0.78) col = 'rgba(92,232,240,' + (0.18 + rand() * 0.36) + ')';
      else if (r < 0.84) col = 'rgba(190,250,252,' + (0.22 + rand() * 0.3) + ')';
      else col = 'rgba(10,128,160,' + (0.22 + rand() * 0.35) + ')';
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, w, h, 0, 0, 6.2832); ctx.fill();
    }
    // clearer transverse blotch bands
    for (let i = 0; i < 13; i++) {
      const y = H * (0.06 + i * 0.072) + (rand() - 0.5) * H * 0.02;
      blob(ctx, W * 0.5 + (rand() - 0.5) * W * 0.06, y, W * (0.12 + rand() * 0.03), H * 0.015, rand, 0.3, 'rgba(7,74,98,0.5)', null, 0);
      for (const sx of [W * 0.28, W * 0.72]) blob(ctx, sx, y + H * 0.012, W * 0.075, H * 0.009, rand, 0.35, 'rgba(12,64,110,0.4)', null, 0);
    }
  };

  BODY_DRAW.corn = function (ctx, W, H, pal, rand) {
    // belly checkers (u near 0 & 1)
    const cw = W * 0.05, ch = H * 0.0265;
    for (let row = 0; row < 40; row++) {
      for (let col = 0; col < 4; col++) {
        if ((row + col) % 2 === 0) {
          ctx.fillStyle = 'rgba(34,20,14,0.82)';
          const x = col * cw, y = row * ch;
          ctx.fillRect(x + 1, y, cw - 2, ch * 0.84);
          ctx.fillRect(W - x - cw + 1, y, cw - 2, ch * 0.84);
        }
      }
    }
    // throat lighter
    // saddles
    const n = 25;
    for (let i = 0; i < n; i++) {
      const y = H * (0.03 + i * 0.039) + (rand() - 0.5) * H * 0.008;
      const cx = W * 0.5 + (rand() - 0.5) * W * 0.03;
      const rx = W * (0.285 + rand() * 0.045), ry = H * 0.021 * (0.82 + rand() * 0.36);
      blob(ctx, cx, y, rx, ry, rand, 0.26, pal.pattern, pal.outline, 7);
      blob(ctx, cx, y, rx * 0.6, ry * 0.48, rand, 0.3, pal.pattern2, null, 0);
      if (i % 2 === 0) {
        for (const sx of [W * 0.21, W * 0.79]) blob(ctx, sx, y + H * 0.019, W * 0.027, H * 0.0085, rand, 0.4, pal.pattern, pal.outline, 4);
      }
    }
    // warm dorsal wash
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.08);
    g.addColorStop(0, 'rgba(120,40,10,0.35)'); g.addColorStop(1, 'rgba(120,40,10,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.08);
  };

  BODY_DRAW.ball_python = function (ctx, W, H, pal, rand) {
    // subtle dark mottling
    for (let i = 0; i < 260; i++) {
      const x = W * (0.1 + 0.8 * rand()), y = H * rand();
      ctx.fillStyle = rand() < 0.5 ? 'rgba(18,9,5,0.18)' : 'rgba(88,58,30,0.14)';
      ctx.beginPath(); ctx.ellipse(x, y, 6 + rand() * 16, 4 + rand() * 10, rand() * 3, 0, 6.2832); ctx.fill();
    }
    // belly tan smudges near edge
    for (let i = 0; i < 40; i++) {
      const y = H * rand(), x = (rand() < 0.5 ? 1 : -1) * W * (0.05 + rand() * 0.03) + (rand() < 0.5 ? 0 : W);
      ctx.fillStyle = 'rgba(180,140,80,0.18)';
      ctx.beginPath(); ctx.ellipse(x, y, W * 0.028, H * 0.012, 0, 0, 6.2832); ctx.fill();
    }
    // alien-head lateral pattern
    const n = 13;
    for (let i = 0; i < n; i++) {
      const y = H * (0.055 + i * 0.0715) + (rand() - 0.5) * H * 0.014;
      // dark dorsal saddle that connects both sides
      blob(ctx, W * 0.5, y - H * 0.004, W * 0.135, H * 0.02, rand, 0.22, pal.dorsal2, 'rgba(16,8,4,0.9)', 4);
      for (const s of [-1, 1]) {
        const cx = W * 0.5 + s * W * (0.262 + (rand() - 0.5) * 0.02);
        blob(ctx, cx, y, W * 0.083, H * 0.026, rand, 0.22, pal.pattern, pal.outline, 5);
        blob(ctx, cx + s * W * 0.006, y + H * 0.001, W * 0.036, H * 0.012, rand, 0.25, pal.dorsal2, null, 0);
        // small dark link to dorsal
        ctx.fillStyle = 'rgba(18,9,5,0.75)';
        ctx.beginPath(); ctx.ellipse(W * 0.5 + s * W * 0.17, y - H * 0.003, W * 0.02, H * 0.009, 0, 0, 6.2832); ctx.fill();
      }
      // golden speckles on dorsal center
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = 'rgba(200,148,78,' + (0.2 + rand() * 0.3) + ')';
        ctx.beginPath(); ctx.ellipse(W * 0.5 + (rand() - 0.5) * W * 0.16, y + (rand() - 0.5) * H * 0.045, 2 + rand() * 3, 4 + rand() * 5, 0, 0, 6.2832); ctx.fill();
      }
    }
  };

  BODY_DRAW.hognose = function (ctx, W, H, pal, rand, morph) {
    const ana = morph === 'anaconda';
    // speckle mottling
    for (let i = 0; i < 200; i++) {
      const x = W * (0.15 + 0.7 * rand()), y = H * rand();
      ctx.fillStyle = rand() < 0.5 ? 'rgba(40,26,12,0.12)' : 'rgba(255,240,200,0.10)';
      ctx.beginPath(); ctx.ellipse(x, y, 4 + rand() * 12, 3 + rand() * 8, 0, 0, 6.2832); ctx.fill();
    }
    if (ana) {
      for (let i = 0; i < 9; i++) {
        const y = H * (0.06 + i * 0.097) + (rand() - 0.5) * H * 0.012;
        blob(ctx, W * 0.5 + (rand() - 0.5) * W * 0.04, y, W * (0.17 + rand() * 0.03), H * 0.03 * (0.85 + rand() * 0.3), rand, 0.24, pal.pattern, pal.outline, 6);
        blob(ctx, W * 0.5, y, W * 0.09, H * 0.014, rand, 0.28, pal.pattern2, null, 0);
      }
    } else {
      const n = 18;
      for (let i = 0; i < n; i++) {
        const y = H * (0.045 + i * 0.052) + (rand() - 0.5) * H * 0.008;
        blob(ctx, W * 0.5 + (rand() - 0.5) * W * 0.03, y, W * (0.13 + rand() * 0.02), H * 0.023 * (0.85 + rand() * 0.3), rand, 0.24, pal.pattern, pal.outline, 6);
        if (i % 2 === 1) {
          for (const sx of [W * 0.245, W * 0.755]) blob(ctx, sx, y + H * 0.012, W * 0.05, H * 0.0105, rand, 0.34, pal.pattern, pal.outline, 4);
        }
      }
    }
  };

  BODY_DRAW.kingsnake = function (ctx, W, H, pal, rand) {
    // cool blue-violet sheen patches
    const g = ctx.createLinearGradient(W * 0.2, 0, W * 0.8, 0);
    g.addColorStop(0, 'rgba(60,76,150,0)'); g.addColorStop(0.5, 'rgba(64,80,150,0.22)'); g.addColorStop(1, 'rgba(60,76,150,0)');
    ctx.fillStyle = g; ctx.fillRect(W * 0.2, 0, W * 0.6, H);
    for (let i = 0; i < 420; i++) {
      const x = W * (0.18 + 0.64 * rand()), y = H * rand();
      const c = rand();
      ctx.fillStyle = c < 0.55 ? 'rgba(66,82,150,' + (0.16 + rand() * 0.3) + ')' : 'rgba(28,32,54,' + (0.3 + rand() * 0.3) + ')';
      ctx.beginPath(); ctx.ellipse(x, y, 1.5 + rand() * 3.5, 3 + rand() * 6, 0, 0, 6.2832); ctx.fill();
    }
    // faint pale specks (very sparse)
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = 'rgba(232,226,210,' + (0.28 + rand() * 0.3) + ')';
      ctx.fillRect(W * (0.2 + 0.6 * rand()), H * rand(), 1.6, 2.6);
    }
    // belly sheen
    const gb = ctx.createLinearGradient(0, 0, W * 0.12, 0);
    gb.addColorStop(0, 'rgba(90,96,120,0.36)'); gb.addColorStop(1, 'rgba(90,96,120,0)');
    ctx.fillStyle = gb; ctx.fillRect(0, 0, W * 0.12, H);
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1); ctx.fillStyle = gb; ctx.fillRect(0, 0, W * 0.12, H); ctx.restore();
  };

  BODY_DRAW.gtp = function (ctx, W, H, pal, rand) {
    // dark cross bands
    for (let i = 0; i < 34; i++) {
      const y = H * (0.015 + i * 0.029);
      ctx.fillStyle = 'rgba(10,66,32,0.12)';
      ctx.fillRect(W * 0.2, y, W * 0.6, H * 0.011);
    }
    // bright flank wash
    for (const fx of [0.2, 0.8]) {
      const g = ctx.createLinearGradient(W * (fx - 0.07), 0, W * (fx + 0.07), 0);
      g.addColorStop(0, 'rgba(190,255,110,0)'); g.addColorStop(0.5, 'rgba(190,255,110,0.22)'); g.addColorStop(1, 'rgba(190,255,110,0)');
      ctx.fillStyle = g; ctx.fillRect(W * (fx - 0.07), 0, W * 0.14, H);
    }
    // vertebral diamonds
    const n = 52;
    for (let i = 0; i < n; i++) {
      const y = H * (0.014 + i * 0.019) + (rand() - 0.5) * H * 0.004;
      const big = i % 3 === 0;
      const rx = big ? W * (0.052 + rand() * 0.012) : W * (0.022 + rand() * 0.008);
      const ry = big ? H * 0.0115 : H * 0.005;
      const cx = W * 0.5 + (rand() - 0.5) * W * 0.025;
      ctx.save(); ctx.translate(cx, y); ctx.rotate((rand() - 0.5) * 0.5);
      ctx.beginPath(); ctx.moveTo(0, -ry); ctx.lineTo(rx, 0); ctx.lineTo(0, ry); ctx.lineTo(-rx, 0); ctx.closePath();
      ctx.fillStyle = 'rgba(242,255,214,' + (big ? 0.88 : 0.7) + ')'; ctx.fill();
      if (big) {
        ctx.beginPath(); ctx.moveTo(0, -ry * 0.5); ctx.lineTo(rx * 0.5, 0); ctx.lineTo(0, ry * 0.5); ctx.lineTo(-rx * 0.5, 0); ctx.closePath();
        ctx.fillStyle = 'rgba(255,232,110,0.85)'; ctx.fill();
      }
      ctx.restore();
    }
    // scattered individual white / yellow scales
    for (let i = 0; i < 1100; i++) {
      const x = W * (0.17 + 0.66 * rand()), y = H * rand();
      const s = 1.1 + rand() * 2.1;
      const w = rand();
      ctx.fillStyle = w < 0.72 ? 'rgba(244,255,228,' + (0.26 + rand() * 0.55) + ')' : w < 0.9 ? 'rgba(255,232,112,' + (0.3 + rand() * 0.45) + ')' : 'rgba(190,228,255,' + (0.3 + rand() * 0.4) + ')';
      ctx.fillRect(x, y, s * 1.7, s * 2.5);
    }
  };

  BODY_DRAW.img_boa = function (ctx, W, H, pal, rand) {
    // broad soft saddles (barely visible)
    const n = 16;
    for (let i = 0; i < n; i++) {
      const y = H * (0.04 + i * 0.061) + (rand() - 0.5) * H * 0.01;
      blob(ctx, W * 0.5 + (rand() - 0.5) * W * 0.04, y, W * (0.19 + rand() * 0.03), H * 0.0185, rand, 0.24, pal.pattern, pal.pattern2, 3.5);
      for (const s of [-1, 1]) {
        blob(ctx, W * 0.5 + s * W * 0.255, y + H * 0.03, W * 0.05, H * 0.0105, rand, 0.3, pal.pattern, pal.pattern2, 3);
      }
    }
    // cool specks
    for (let i = 0; i < 620; i++) {
      const x = W * (0.15 + 0.7 * rand()), y = H * rand();
      ctx.fillStyle = rand() < 0.6 ? 'rgba(54,48,84,' + (0.14 + rand() * 0.22) + ')' : 'rgba(70,44,58,' + (0.12 + rand() * 0.2) + ')';
      ctx.beginPath(); ctx.ellipse(x, y, 1.2 + rand() * 2.6, 2.5 + rand() * 5, 0, 0, 6.2832); ctx.fill();
    }
    // dorsal soft sheen
    const g = ctx.createLinearGradient(W * 0.3, 0, W * 0.7, 0);
    g.addColorStop(0, 'rgba(90,96,160,0)'); g.addColorStop(0.5, 'rgba(96,100,170,0.14)'); g.addColorStop(1, 'rgba(90,96,160,0)');
    ctx.fillStyle = g; ctx.fillRect(W * 0.3, 0, W * 0.4, H);
  };

  function drawRough(ctx, W, H, sp, pal, rand) {
    const d = sp.body.gloss, b = 0.62, f = (d + b) / 2;
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0.00, vgray(b)); g.addColorStop(0.1, vgray(b)); g.addColorStop(0.2, vgray(f));
    g.addColorStop(0.36, vgray(d + 0.05)); g.addColorStop(0.5, vgray(d)); g.addColorStop(0.64, vgray(d + 0.05));
    g.addColorStop(0.8, vgray(f)); g.addColorStop(0.9, vgray(b)); g.addColorStop(1, vgray(b));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      const x = rand() * W, y = rand() * H;
      const v = Math.max(0, Math.min(1, d + (rand() - 0.5) * 0.18));
      ctx.fillStyle = vgray(v);
      ctx.fillRect(x, y, 2 + rand() * 5, 3 + rand() * 8);
    }
  }

  function drawHeadBase(ctx, S, pal) {
    const g = ctx.createLinearGradient(0, 0, S, 0);
    g.addColorStop(0.00, pal.belly); g.addColorStop(0.1, pal.belly); g.addColorStop(0.18, mixHex(pal.belly, pal.flank, 0.6));
    g.addColorStop(0.27, pal.flank); g.addColorStop(0.4, mixHex(pal.flank, pal.dorsal, 0.7)); g.addColorStop(0.5, pal.dorsal);
    g.addColorStop(0.6, mixHex(pal.flank, pal.dorsal, 0.7)); g.addColorStop(0.73, pal.flank); g.addColorStop(0.82, mixHex(pal.belly, pal.flank, 0.6));
    g.addColorStop(0.9, pal.belly); g.addColorStop(1, pal.belly);
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    // snout lightening (canvas top = snout)
    const rg = ctx.createRadialGradient(S * 0.5, S * 0.22, 4, S * 0.5, S * 0.22, S * 0.6);
    rg.addColorStop(0, 'rgba(255,255,255,0.10)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, S, S);
  }

  const HEAD_DRAW = {};

  HEAD_DRAW.blue_insularis = function (ctx, S, pal, rand) {
    for (let i = 0; i < 220; i++) {
      const x = S * (0.22 + 0.56 * rand()), y = S * (0.02 + 0.9 * rand());
      ctx.fillStyle = rand() < 0.45 ? 'rgba(6,62,86,' + (0.25 + rand() * 0.35) + ')' : 'rgba(140,245,250,' + (0.25 + rand() * 0.4) + ')';
      ctx.beginPath(); ctx.ellipse(x, y, 1.5 + rand() * 3.5, 2.5 + rand() * 5, 0, 0, 6.2832); ctx.fill();
    }
    // dark post-ocular band
    ctx.strokeStyle = 'rgba(4,44,64,0.5)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (const x of [S * 0.17, S * 0.83]) { ctx.beginPath(); ctx.moveTo(x, S * 0.38); ctx.quadraticCurveTo(x + (x < S / 2 ? 8 : -8), S * 0.58, x, S * 0.74); ctx.stroke(); }
    // lip scales slightly pale
    ctx.fillStyle = 'rgba(214,240,242,0.28)'; ctx.fillRect(0, S * 0.34, S * 0.1, S * 0.5); ctx.fillRect(S * 0.9, S * 0.34, S * 0.1, S * 0.5);
  };

  HEAD_DRAW.corn = function (ctx, S, pal, rand) {
    // dark arrow mark on top
    ctx.fillStyle = rgba(pal.pattern, 0.9);
    ctx.beginPath();
    ctx.moveTo(S * 0.5, S * 0.06);
    ctx.bezierCurveTo(S * 0.62, S * 0.24, S * 0.78, S * 0.4, S * 0.8, S * 0.74);
    ctx.lineTo(S * 0.66, S * 0.78);
    ctx.bezierCurveTo(S * 0.62, S * 0.5, S * 0.54, S * 0.34, S * 0.5, S * 0.26);
    ctx.bezierCurveTo(S * 0.46, S * 0.34, S * 0.38, S * 0.5, S * 0.34, S * 0.78);
    ctx.lineTo(S * 0.2, S * 0.74);
    ctx.bezierCurveTo(S * 0.22, S * 0.4, S * 0.38, S * 0.24, S * 0.5, S * 0.06);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = pal.outline; ctx.lineWidth = 4; ctx.stroke();
    // post-ocular stripe
    ctx.strokeStyle = rgba(pal.pattern, 0.85); ctx.lineWidth = 8; ctx.lineCap = 'round';
    for (const x of [S * 0.13, S * 0.87]) { ctx.beginPath(); ctx.moveTo(x, S * 0.4); ctx.lineTo(x + (x < S / 2 ? 4 : -4), S * 0.76); ctx.stroke(); }
    for (let i = 0; i < 90; i++) { ctx.fillStyle = 'rgba(255,220,170,' + (0.14 + rand() * 0.2) + ')'; ctx.beginPath(); ctx.ellipse(S * (0.2 + 0.6 * rand()), S * rand(), 1.5 + rand() * 3, 2 + rand() * 4, 0, 0, 6.2832); ctx.fill(); }
  };

  HEAD_DRAW.ball_python = function (ctx, S, pal, rand) {
    // golden eye stripes along the sides
    for (const s of [1, -1]) {
      const bx = S * 0.5 + s * S * 0.286;
      ctx.save(); ctx.translate(bx, S * 0.44); ctx.rotate(s * 0.16);
      blob(ctx, 0, 0, S * 0.045, S * 0.2, rand, 0.16, pal.pattern, pal.outline, 4);
      ctx.restore();
    }
    for (let i = 0; i < 120; i++) {
      const x = S * (0.3 + 0.4 * rand()), y = S * (0.04 + 0.9 * rand());
      ctx.fillStyle = 'rgba(200,148,78,' + (0.16 + rand() * 0.26) + ')';
      ctx.beginPath(); ctx.ellipse(x, y, 1.4 + rand() * 3, 2 + rand() * 4, 0, 0, 6.2832); ctx.fill();
    }
    // pale chin edge
    ctx.fillStyle = 'rgba(234,217,182,0.4)'; ctx.fillRect(0, S * 0.36, S * 0.07, S * 0.48); ctx.fillRect(S * 0.93, S * 0.36, S * 0.07, S * 0.48);
  };

  HEAD_DRAW.hognose = function (ctx, S, pal, rand, morph) {
    // dark dorsal stripe
    const g = ctx.createLinearGradient(S * 0.36, 0, S * 0.64, 0);
    g.addColorStop(0, rgba(pal.pattern, 0)); g.addColorStop(0.5, rgba(pal.pattern, 0.55)); g.addColorStop(1, rgba(pal.pattern, 0));
    ctx.fillStyle = g; ctx.fillRect(S * 0.36, S * 0.02, S * 0.28, S * 0.9);
    // snout tip dark smudge
    ctx.fillStyle = rgba(pal.pattern, 0.5); ctx.beginPath(); ctx.ellipse(S * 0.5, S * 0.035, S * 0.11, S * 0.04, 0, 0, 6.2832); ctx.fill();
    // pale sides
    ctx.fillStyle = rgba(pal.belly === '#2c2824' ? pal.flank : pal.belly, 0.25); ctx.fillRect(0, S * 0.4, S * 0.08, S * 0.44); ctx.fillRect(S * 0.92, S * 0.4, S * 0.08, S * 0.44);
    for (let i = 0; i < 140; i++) { ctx.fillStyle = rand() < 0.5 ? 'rgba(40,26,12,0.16)' : 'rgba(255,245,215,0.14)'; ctx.beginPath(); ctx.ellipse(S * (0.15 + 0.7 * rand()), S * rand(), 1.5 + rand() * 3, 2 + rand() * 4, 0, 0, 6.2832); ctx.fill(); }
  };

  HEAD_DRAW.kingsnake = function (ctx, S, pal, rand, morph, ff) {
    // glossy highlight
    const g = ctx.createRadialGradient(S * 0.5, S * 0.3, 2, S * 0.5, S * 0.3, S * 0.5);
    g.addColorStop(0, 'rgba(80,92,160,0.3)'); g.addColorStop(1, 'rgba(80,92,160,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    // chin flecks (fade after sheds)
    const n = 54;
    for (let i = 0; i < n; i++) {
      const side = rand() < 0.5 ? 0 : 1;
      const x = side === 0 ? S * (0.015 + 0.19 * rand()) : S - S * (0.015 + 0.19 * rand());
      const y = S * (0.14 + 0.8 * rand());
      const r = 1.4 + rand() * 2.2;
      ctx.fillStyle = 'rgba(244,238,224,' + (0.9 * ff * (0.5 + rand() * 0.5)) + ')';
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    }
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = 'rgba(60,74,140,' + (0.2 + rand() * 0.3) + ')';
      ctx.beginPath(); ctx.ellipse(S * (0.25 + 0.5 * rand()), S * rand(), 1.5 + rand() * 3, 2 + rand() * 4, 0, 0, 6.2832); ctx.fill();
    }
  };

  HEAD_DRAW.gtp = function (ctx, S, pal, rand) {
    // pale labial line
    ctx.fillStyle = 'rgba(238,244,168,0.4)'; ctx.fillRect(0, S * 0.34, S * 0.09, S * 0.5); ctx.fillRect(S * 0.91, S * 0.34, S * 0.09, S * 0.5);
    // yellow/white speckles
    for (let i = 0; i < 300; i++) {
      const x = S * (0.15 + 0.7 * rand()), y = S * (0.02 + 0.92 * rand());
      ctx.fillStyle = rand() < 0.75 ? 'rgba(246,255,220,' + (0.3 + rand() * 0.5) + ')' : 'rgba(255,232,110,' + (0.3 + rand() * 0.5) + ')';
      ctx.fillRect(x, y, 1.6 + rand() * 2, 2.2 + rand() * 2.6);
    }
    // soft lighter top
    const g = ctx.createLinearGradient(S * 0.5, 0, S * 0.5, S * 0.5);
    g.addColorStop(0, 'rgba(190,255,130,0.18)'); g.addColorStop(1, 'rgba(190,255,130,0)');
    ctx.fillStyle = g; ctx.fillRect(S * 0.25, 0, S * 0.5, S * 0.5);
  };

  HEAD_DRAW.img_boa = function (ctx, S, pal, rand) {
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = 'rgba(60,52,90,' + (0.12 + rand() * 0.2) + ')';
      ctx.beginPath(); ctx.ellipse(S * (0.18 + 0.64 * rand()), S * rand(), 1.4 + rand() * 3, 2 + rand() * 4, 0, 0, 6.2832); ctx.fill();
    }
    // subtle band behind eyes
    ctx.strokeStyle = 'rgba(50,40,34,0.5)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    for (const x of [S * 0.16, S * 0.84]) { ctx.beginPath(); ctx.moveTo(x, S * 0.4); ctx.lineTo(x + (x < S / 2 ? 6 : -6), S * 0.7); ctx.stroke(); }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(176,164,150,' + (0.16 + rand() * 0.22) + ')';
      ctx.beginPath(); ctx.arc(S * (0.1 + 0.8 * rand()), S * (0.35 + 0.6 * rand()), 1 + rand() * 1.6, 0, 6.2832); ctx.fill();
    }
  };

  function drawEye(ctx, pal, pupil) {
    const S = 128, c = S / 2;
    ctx.fillStyle = '#08080a'; ctx.fillRect(0, 0, S, S);
    const g = ctx.createRadialGradient(c, c, 3, c, c, S * 0.48);
    g.addColorStop(0, mixHex(pal.eyeIris, '#ffffff', 0.35));
    g.addColorStop(0.5, pal.eyeIris);
    g.addColorStop(0.85, mixHex(pal.eyeIris, '#000000', 0.55));
    g.addColorStop(1, '#060608');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, S * 0.48, 0, 6.2832); ctx.fill();
    // iris fibers
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * 6.2832 + 0.05;
      const r0 = S * 0.16, r1 = S * (0.38 + 0.08 * ((i * 7) % 5) / 5);
      ctx.strokeStyle = i % 2 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1); ctx.stroke();
    }
    // pupil
    ctx.fillStyle = '#020203';
    if (pupil === 'slit') {
      ctx.beginPath(); ctx.ellipse(c, c, S * 0.07, S * 0.31, 0, 0, 6.2832); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(c, c, S * 0.155, 0, 6.2832); ctx.fill();
    }
    // limbal ring
    ctx.strokeStyle = 'rgba(0,0,0,0.72)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(c, c, S * 0.45, 0, 6.2832); ctx.stroke();
    // catchlights
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.beginPath(); ctx.ellipse(c - 16, c - 20, 7, 5, -0.6, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(c + 15, c + 15, 3.2, 0, 6.2832); ctx.fill();
  }

  /* ---------------- bump (keeled/smooth/rough scale) ---------------- */
  const bumpCache = {};
  T.getBump = function (type) {
    if (bumpCache[type]) return bumpCache[type];
    const S = 256, c = C(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = '#161616'; ctx.fillRect(0, 0, S, S);
    const cellH = type === 'rough' ? 12 : 16, cellW = type === 'rough' ? 12 : 16;
    const cols = Math.round(S / cellW), rows = Math.round(S / cellH);
    for (let row = rows; row >= -1; row--) {
      for (let col = -1; col <= cols; col++) {
        const off = (row & 1) ? cellW * 0.5 : 0;
        const cx = col * cellW + off + (type === 'rough' ? (Math.sin(row * 3.1 + col) * 1.2) : 0);
        const cy = row * cellH;
        const w = cellW * (type === 'rough' ? 0.56 : 0.52), h = cellH * 0.66;
        ctx.beginPath();
        ctx.moveTo(cx, cy - h);
        ctx.quadraticCurveTo(cx + w, cy - h * 0.15, cx, cy + h);
        ctx.quadraticCurveTo(cx - w, cy - h * 0.15, cx, cy - h);
        ctx.closePath();
        const g = ctx.createRadialGradient(cx, cy + h * 0.1, 1, cx, cy, w * 1.35);
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#b0b0b0'); g.addColorStop(1, '#303030');
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = type === 'smooth' ? 1.2 : 1.8; ctx.stroke();
        if (type === 'keeled') {
          ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(cx, cy - h * 0.9); ctx.lineTo(cx, cy + h * 0.6); ctx.stroke();
          ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(cx - 3, cy - h * 0.5); ctx.lineTo(cx - 3, cy + h * 0.3); ctx.moveTo(cx + 3, cy - h * 0.5); ctx.lineTo(cx + 3, cy + h * 0.3); ctx.stroke();
        } else if (type === 'smooth') {
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.beginPath(); ctx.ellipse(cx, cy - h * 0.2, w * 0.3, h * 0.3, 0, 0, 6.2832); ctx.fill();
        }
      }
    }
    const t = mkTex(c, false, 1, 1);
    bumpCache[type] = t; return t;
  };

  T.makeSkin = function (sp, morphId, fleckFade) {
    morphId = morphId || 'classic';
    const ff = fleckFade == null ? 1 : fleckFade;
    const key = sp.id + '|' + morphId + '|' + (sp.chinFleck ? ff.toFixed(2) : '1');
    if (skinCache[key]) return skinCache[key];
    const pal = BV.palette(sp, morphId);

    // albedo (512 x 1024)
    const W = 512, H = 1024, a = C(W, H), actx = a.getContext('2d');
    drawBodyBase(actx, W, H, pal);
    (BODY_DRAW[sp.id] || BODY_DRAW.corn)(actx, W, H, pal, R(1000 + sp.order * 97), morphId);
    postFinish(actx, W, H, R(2000 + sp.order * 31));

    // roughness (256 x 512)
    const rc = C(256, 512), rctx = rc.getContext('2d');
    drawRough(rctx, 256, 512, sp, pal, R(3000 + sp.order * 13));

    // head (256 x 256)
    const S = 256, hc = C(S, S), hctx = hc.getContext('2d');
    drawHeadBase(hctx, S, pal);
    (HEAD_DRAW[sp.id] || HEAD_DRAW.corn)(hctx, S, pal, R(4000 + sp.order * 57), morphId, ff);

    // eye
    const ec = C(128, 128), ectx = ec.getContext('2d');
    drawEye(ectx, pal, sp.head.pupil);

    const skin = {
      albedo: mkTex(a, true),
      rough: mkTex(rc, false),
      head: mkTex(hc, true),
      eye: mkTex(ec, true),
      bump: T.getBump(sp.body.scale)
    };
    skinCache[key] = skin;
    return skin;
  };

  /* ---------------- environment textures ---------------- */
  T.env = function () {
    if (T._env) return T._env;
    const E = {};

    // coco husk substrate
    {
      const S = 512, c = C(S, S), x = c.getContext('2d'), rnd = R(11);
      x.fillStyle = '#3a2b20'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 5200; i++) {
        const px = rnd() * S, py = rnd() * S, len = 4 + rnd() * 16, ang = rnd() * 6.28;
        const cols = ['#2a1d14', '#4a382a', '#5c4634', '#241812', '#6b543f', '#3f2f22', '#7a644c'];
        x.strokeStyle = cols[(rnd() * cols.length) | 0]; x.globalAlpha = 0.35 + rnd() * 0.5; x.lineWidth = 1 + rnd() * 2.2;
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len); x.stroke();
      }
      x.globalAlpha = 1;
      for (let i = 0; i < 260; i++) { x.fillStyle = 'rgba(190,176,150,' + (0.2 + rnd() * 0.3) + ')'; x.fillRect(rnd() * S, rnd() * S, 1.5 + rnd() * 2, 1.5 + rnd() * 2); }
      E.coco = mkTex(c, true, 2.4, 2.4);
    }

    // rock / foam back wall
    {
      const S = 512, c = C(S, S), x = c.getContext('2d'), rnd = R(22);
      x.fillStyle = '#5a5249'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 90; i++) {
        const px = rnd() * S, py = rnd() * S, r = 18 + rnd() * 54;
        blob(x, px, py, r, r * (0.5 + rnd() * 0.5), rnd, 0.4, ['#544d44', '#625a4f', '#6d6457', '#4c463f', '#756c5e'][(rnd() * 5) | 0], null, 0);
      }
      for (let i = 0; i < 46; i++) {
        x.strokeStyle = 'rgba(24,20,16,' + (0.2 + rnd() * 0.25) + ')'; x.lineWidth = 0.8 + rnd() * 1.4;
        let px = rnd() * S, py = rnd() * S; x.beginPath(); x.moveTo(px, py);
        for (let k = 0; k < 4; k++) { px += (rnd() - 0.5) * 46; py += rnd() * 34; x.lineTo(px, py); }
        x.stroke();
      }
      for (let i = 0; i < 3000; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,245,225,0.09)'; x.fillRect(rnd() * S, rnd() * S, 1.2 + rnd() * 2.6, 1.2 + rnd() * 2.6); }
      // mossy patches
      for (let i = 0; i < 22; i++) { x.fillStyle = 'rgba(74,104,52,' + (0.12 + rnd() * 0.14) + ')'; blob(x, rnd() * S, rnd() * S, 14 + rnd() * 40, 10 + rnd() * 24, rnd, 0.5, null, null, 0); x.fill(); }
      E.rock = mkTex(c, true, 1.6, 1.1);
    }

    // cork bark
    {
      const S = 512, c = C(S, S), x = c.getContext('2d'), rnd = R(33);
      x.fillStyle = '#6d4a2e'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 120; i++) {
        const px = rnd() * S; x.strokeStyle = rnd() < 0.5 ? 'rgba(56,34,18,' + (0.5 + rnd() * 0.4) + ')' : 'rgba(156,116,76,' + (0.3 + rnd() * 0.4) + ')';
        x.lineWidth = 2 + rnd() * 9; x.beginPath();
        let y = 0, xx = px; x.moveTo(xx, y);
        while (y < S) { y += 24 + rnd() * 26; xx += (rnd() - 0.5) * 22; x.lineTo(xx, y); }
        x.stroke();
      }
      for (let i = 0; i < 900; i++) { x.fillStyle = 'rgba(40,24,12,' + (0.2 + rnd() * 0.35) + ')'; x.beginPath(); x.ellipse(rnd() * S, rnd() * S, 1 + rnd() * 4, 1 + rnd() * 2.4, 0, 0, 6.2832); x.fill(); }
      E.bark = mkTex(c, true, 2, 1.2);
    }

    // wood (cabinet)
    {
      const S = 512, c = C(S, S), x = c.getContext('2d'), rnd = R(44);
      x.fillStyle = '#7d5533'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 160; i++) {
        const py = rnd() * S; x.strokeStyle = rnd() < 0.5 ? 'rgba(48,30,16,' + (0.25 + rnd() * 0.3) + ')' : 'rgba(160,116,74,' + (0.18 + rnd() * 0.28) + ')';
        x.lineWidth = 1 + rnd() * 4; x.beginPath();
        let px = 0, yy = py; x.moveTo(px, yy);
        while (px < S) { px += 30 + rnd() * 40; yy += (rnd() - 0.5) * 10; x.lineTo(px, yy); }
        x.stroke();
      }
      for (let i = 0; i < 4; i++) { const px = rnd() * S, py = rnd() * S; for (let k = 4; k > 0; k--) { x.strokeStyle = 'rgba(40,24,12,0.35)'; x.lineWidth = 2; x.beginPath(); x.ellipse(px, py, k * 5, k * 3, 0.2, 0, 6.2832); x.stroke(); } }
      E.wood = mkTex(c, true, 1.4, 1.4);
    }

    // moss
    {
      const S = 256, c = C(S, S), x = c.getContext('2d'), rnd = R(55);
      x.fillStyle = '#3d6127'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 1400; i++) {
        const cols = ['#4f7c30', '#6aa23c', '#2c4a1c', '#86bd4e', '#3a5d24', '#597f33'];
        x.fillStyle = cols[(rnd() * cols.length) | 0]; x.globalAlpha = 0.4 + rnd() * 0.5;
        x.beginPath(); x.arc(rnd() * S, rnd() * S, 1 + rnd() * 5, 0, 6.2832); x.fill();
      }
      x.globalAlpha = 1;
      E.moss = mkTex(c, true, 2, 2);
    }

    // pothos leaf (alpha)
    {
      const S = 256, c = C(S, S), x = c.getContext('2d');
      x.clearRect(0, 0, S, S);
      x.save(); x.translate(S / 2, S / 2);
      const g = x.createLinearGradient(0, -100, 0, 110);
      g.addColorStop(0, '#4f9a3c'); g.addColorStop(0.5, '#2f7c36'); g.addColorStop(1, '#1e5a2a');
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(0, 112);
      x.bezierCurveTo(96, 86, 118, -6, 74, -70);
      x.bezierCurveTo(48, -108, 16, -96, 0, -60);
      x.bezierCurveTo(-16, -96, -48, -108, -74, -70);
      x.bezierCurveTo(-118, -6, -96, 86, 0, 112);
      x.closePath(); x.fill();
      // veins
      x.strokeStyle = 'rgba(190,235,150,0.55)'; x.lineWidth = 4; x.beginPath(); x.moveTo(0, 108); x.lineTo(0, -56); x.stroke();
      x.lineWidth = 2;
      for (let i = 0; i < 4; i++) { const y = 60 - i * 38; x.beginPath(); x.moveTo(0, y); x.quadraticCurveTo(34, y - 10, 64, y - 40); x.stroke(); x.beginPath(); x.moveTo(0, y); x.quadraticCurveTo(-34, y - 10, -64, y - 40); x.stroke(); }
      // pale variegation
      x.fillStyle = 'rgba(220,245,170,0.14)'; x.beginPath(); x.ellipse(20, -10, 26, 46, 0.3, 0, 6.2832); x.fill();
      x.restore();
      E.leaf = mkTex(c, true);
    }

    // fern frond (alpha)
    {
      const W = 128, H = 256, c = C(W, H), x = c.getContext('2d');
      x.clearRect(0, 0, W, H);
      x.strokeStyle = '#3f7a2e'; x.lineWidth = 3; x.beginPath(); x.moveTo(W / 2, H - 4); x.quadraticCurveTo(W / 2 - 6, H / 2, W / 2, 6); x.stroke();
      for (let i = 0; i < 22; i++) {
        const t = i / 22, y = H - 14 - t * (H - 26);
        const len = (1 - t * 0.85) * 52 + 6;
        for (const s of [-1, 1]) {
          x.fillStyle = 'rgba(' + (44 + (i * 7) % 24) + ',' + (112 + (i * 5) % 30) + ',46,0.95)';
          x.beginPath(); x.ellipse(W / 2 + s * len * 0.52, y - 5, len * 0.5, 5.5, s * -0.42, 0, 6.2832); x.fill();
        }
      }
      E.fern = mkTex(c, true);
    }

    // bromeliad leaf
    {
      const W = 96, H = 256, c = C(W, H), x = c.getContext('2d');
      const g = x.createLinearGradient(0, H, 0, 0);
      g.addColorStop(0, '#3c7a36'); g.addColorStop(0.55, '#4f9140'); g.addColorStop(0.85, '#b8563e'); g.addColorStop(1, '#d86a44');
      x.fillStyle = g;
      x.beginPath(); x.moveTo(W / 2 - 16, H); x.quadraticCurveTo(W / 2 - 20, H * 0.45, W / 2, 0); x.quadraticCurveTo(W / 2 + 20, H * 0.45, W / 2 + 16, H); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(210,240,170,0.4)'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(W / 2, H); x.lineTo(W / 2, 6); x.stroke();
      for (let i = 1; i < 9; i++) { const y = H - i * 26; x.strokeStyle = 'rgba(30,70,30,0.22)'; x.lineWidth = 2; x.beginPath(); x.moveTo(W / 2 - 12 + i * 1.2, y); x.lineTo(W / 2 + 12 - i * 1.2, y - 12); x.stroke(); }
      E.bromeliad = mkTex(c, true);
    }

    // mesh lid screen
    {
      const S = 128, c = C(S, S), x = c.getContext('2d');
      x.clearRect(0, 0, S, S);
      x.strokeStyle = 'rgba(22,22,26,0.95)'; x.lineWidth = 2;
      for (let i = 0; i <= 16; i++) { const p = i * 8; x.beginPath(); x.moveTo(p, 0); x.lineTo(p, S); x.stroke(); x.beginPath(); x.moveTo(0, p); x.lineTo(S, p); x.stroke(); }
      E.mesh = mkTex(c, true, 8, 6);
    }

    // egg + cracks
    {
      const S = 256, c = C(S, S), x = c.getContext('2d'), rnd = R(66);
      const g = x.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, '#f6ecd4'); g.addColorStop(0.6, '#e9d8b6'); g.addColorStop(1, '#c9b38c');
      x.fillStyle = g; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 240; i++) { x.fillStyle = 'rgba(150,120,80,' + (0.12 + rnd() * 0.25) + ')'; x.beginPath(); x.ellipse(rnd() * S, rnd() * S, 1 + rnd() * 3.5, 1 + rnd() * 2.5, rnd() * 3, 0, 6.2832); x.fill(); }
      E.egg = mkTex(c, true);

      const cc = C(S, S), cx = cc.getContext('2d');
      cx.clearRect(0, 0, S, S);
      cx.strokeStyle = 'rgba(40,28,16,0.9)'; cx.lineWidth = 3; cx.lineJoin = 'round'; cx.lineCap = 'round';
      function crack(px, py, ang, len, depth) {
        cx.beginPath(); cx.moveTo(px, py);
        let a = ang;
        for (let i = 0; i < len; i++) { a += (rnd() - 0.5) * 1.1; px += Math.cos(a) * 13; py += Math.sin(a) * 13; cx.lineTo(px, py); if (depth > 0 && rnd() < 0.35) { cx.stroke(); crack(px, py, a + (rnd() < 0.5 ? 0.8 : -0.8), len * 0.5, depth - 1); cx.beginPath(); cx.moveTo(px, py); } }
        cx.stroke();
      }
      crack(S * 0.5, S * 0.3, 0.2, 5, 2); crack(S * 0.5, S * 0.3, 2.6, 4, 1); crack(S * 0.5, S * 0.3, -1.1, 4, 1);
      E.eggCrack = mkTex(cc, true);
    }

    // glow / mist sprites
    {
      const S = 128, c = C(S, S), x = c.getContext('2d');
      const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, S, S);
      E.glow = mkTex(c, true);
    }

    // water surface
    {
      const S = 256, c = C(S, S), x = c.getContext('2d'), rnd = R(77);
      x.fillStyle = '#1f6f86'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 26; i++) {
        x.strokeStyle = 'rgba(190,240,255,' + (0.15 + rnd() * 0.3) + ')'; x.lineWidth = 2 + rnd() * 4;
        x.beginPath(); const y = rnd() * S; x.moveTo(0, y); for (let px = 0; px <= S; px += 16) x.lineTo(px, y + Math.sin(px * 0.06 + i) * 10); x.stroke();
      }
      E.water = mkTex(c, true, 1, 1);
    }

    // room backdrops (day / night)
    E.roomDay = mkTex(drawRoom(false), true);
    E.roomNight = mkTex(drawRoom(true), true);

    T._env = E;
    return E;
  };

  function drawRoom(night) {
    const W = 1024, H = 640, c = C(W, H), x = c.getContext('2d'), rnd = R(88);
    const P = night ? {
      wallTop: '#171d33', wallBot: '#0c101d', wallMid: '#121729', shelf: '#1a1410', shelfEdge: '#2c2218',
      skyTop: '#070d24', skyBot: '#1d2c54', hill: '#0a0f1e', floorTop: '#141009', floorBot: '#090604',
      frame: '#2a2016', mat: '#3a3028', lamp: '#ffce8a', lampA: 0.85, curtainA: '#2c3048', curtainB: '#1c2136', bright: 0.35
    } : {
      wallTop: '#ead7b8', wallBot: '#c7a377', wallMid: '#dcc29b', shelf: '#6d4a2c', shelfEdge: '#4a3019',
      skyTop: '#8fcdf0', skyBot: '#e8f6ff', hill: '#7fa88a', floorTop: '#6a4a2c', floorBot: '#3a2714',
      frame: '#7a5630', mat: '#f0e6d2', lamp: '#ffd9a0', lampA: 0.35, curtainA: '#f3e6cf', curtainB: '#d9c4a2', bright: 1
    };
    // wall
    let g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, P.wallTop); g.addColorStop(0.55, P.wallMid); g.addColorStop(1, P.wallBot);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // subtle stripes
    for (let i = 0; i < 18; i++) { x.fillStyle = night ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.07)'; x.fillRect(i * 60 + 10, 0, 26, 470); }
    // floor line & baseboard
    x.fillStyle = P.floorTop; x.fillRect(0, 470, W, H - 470);
    g = x.createLinearGradient(0, 470, 0, H); g.addColorStop(0, night ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
    x.fillStyle = g; x.fillRect(0, 470, W, H - 470);
    x.fillStyle = P.shelfEdge; x.fillRect(0, 456, W, 16);

    // window (right)
    const wx = 590, wy = 62, ww = 350, wh = 330;
    x.fillStyle = P.frame; x.fillRect(wx - 14, wy - 14, ww + 28, wh + 28);
    g = x.createLinearGradient(0, wy, 0, wy + wh);
    g.addColorStop(0, P.skyTop); g.addColorStop(1, P.skyBot);
    x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
    // sun / moon
    if (night) {
      x.fillStyle = 'rgba(240,242,255,0.95)'; x.beginPath(); x.arc(wx + 250, wy + 76, 30, 0, 6.2832); x.fill();
      x.fillStyle = 'rgba(240,242,255,0.12)'; x.beginPath(); x.arc(wx + 250, wy + 76, 60, 0, 6.2832); x.fill();
      for (let i = 0; i < 46; i++) { x.fillStyle = 'rgba(255,255,255,' + (0.3 + rnd() * 0.6) + ')'; x.beginPath(); x.arc(wx + rnd() * ww, wy + rnd() * wh * 0.75, 0.8 + rnd() * 1.5, 0, 6.2832); x.fill(); }
    } else {
      x.fillStyle = 'rgba(255,247,214,0.95)'; x.beginPath(); x.arc(wx + 260, wy + 70, 34, 0, 6.2832); x.fill();
      x.fillStyle = 'rgba(255,247,214,0.22)'; x.beginPath(); x.arc(wx + 260, wy + 70, 70, 0, 6.2832); x.fill();
      for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(255,255,255,0.8)'; blob(x, wx + 60 + rnd() * 240, wy + 50 + rnd() * 90, 30 + rnd() * 22, 11 + rnd() * 6, rnd, 0.25, null, null, 0); x.fill(); }
    }
    // hills silhouette
    x.fillStyle = P.hill;
    x.beginPath(); x.moveTo(wx, wy + wh);
    x.lineTo(wx, wy + wh - 70);
    x.quadraticCurveTo(wx + 70, wy + wh - 118, wx + 150, wy + wh - 76);
    x.quadraticCurveTo(wx + 230, wy + wh - 40, wx + ww, wy + wh - 96);
    x.lineTo(wx + ww, wy + wh); x.closePath(); x.fill();
    // window bars
    x.fillStyle = P.frame; x.fillRect(wx + ww / 2 - 5, wy, 10, wh); x.fillRect(wx, wy + wh / 2 - 5, ww, 10);
    // curtains
    for (const s of [0, 1]) {
      const cx0 = s === 0 ? wx - 28 : wx + ww - 10;
      const cg = x.createLinearGradient(cx0, 0, cx0 + 46, 0);
      cg.addColorStop(0, P.curtainA); cg.addColorStop(0.5, P.curtainB); cg.addColorStop(1, P.curtainA);
      x.fillStyle = cg;
      x.beginPath(); x.moveTo(cx0, wy - 26); x.lineTo(cx0 + 46, wy - 26);
      x.quadraticCurveTo(cx0 + 30, wy + wh * 0.5, cx0 + (s === 0 ? 20 : 16), wy + wh + 40);
      x.lineTo(cx0 - (s === 0 ? 4 : 4), wy + wh + 40); x.closePath(); x.fill();
    }
    // curtain rod
    x.fillStyle = P.frame; x.fillRect(wx - 60, wy - 36, ww + 120, 10);

    // picture frame (left top)
    const fx = 96, fy = 78, fw = 250, fh = 180;
    x.fillStyle = P.frame; x.fillRect(fx - 12, fy - 12, fw + 24, fh + 24);
    x.fillStyle = P.mat; x.fillRect(fx, fy, fw, fh);
    // abstract snake painting
    x.strokeStyle = night ? '#3f7f7a' : '#2c8a86'; x.lineWidth = 12; x.lineCap = 'round';
    x.beginPath(); x.moveTo(fx + 40, fy + 130); x.bezierCurveTo(fx + 90, fy + 30, fx + 150, fy + 160, fx + 200, fy + 56); x.stroke();
    x.strokeStyle = night ? '#c9a45e' : '#e0a23c'; x.lineWidth = 4;
    x.beginPath(); x.moveTo(fx + 40, fy + 130); x.bezierCurveTo(fx + 90, fy + 30, fx + 150, fy + 160, fx + 200, fy + 56); x.stroke();
    x.fillStyle = night ? '#c9a45e' : '#e0a23c'; x.beginPath(); x.arc(fx + 204, fy + 52, 8, 0, 6.2832); x.fill();

    // shelf with books + plant
    x.fillStyle = P.shelf; x.fillRect(76, 330, 330, 14);
    x.fillStyle = P.shelfEdge; x.fillRect(76, 344, 330, 8);
    const bookCols = ['#b5503a', '#3e6b8a', '#c99a3e', '#4f7a4a', '#7a4a8a', '#b8834a'];
    let bx = 92;
    for (let i = 0; i < 11; i++) {
      const bw = 14 + ((i * 7) % 5) * 3, bh = 58 + ((i * 5) % 4) * 9;
      x.fillStyle = night ? mixHex(bookCols[i % 6], '#1a1d2e', 0.55) : bookCols[i % 6];
      x.fillRect(bx, 330 - bh, bw, bh);
      x.fillStyle = 'rgba(255,255,255,0.16)'; x.fillRect(bx + 2, 330 - bh + 6, bw - 4, 4);
      bx += bw + 3;
    }
    // small potted plant on shelf right
    x.fillStyle = night ? '#5c3a28' : '#b0653e'; x.beginPath(); x.moveTo(342, 300); x.lineTo(382, 300); x.lineTo(374, 330); x.lineTo(350, 330); x.closePath(); x.fill();
    x.strokeStyle = night ? '#2f5a34' : '#3f7f3f'; x.lineWidth = 5; x.lineCap = 'round';
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i - 2.5) * 0.32; x.beginPath(); x.moveTo(362, 300); x.quadraticCurveTo(362 + Math.cos(a) * 26, 300 + Math.sin(a) * 26, 362 + Math.cos(a) * 44, 300 + Math.sin(a) * 50); x.stroke(); x.fillStyle = night ? '#2f5a34' : '#4f9747'; x.beginPath(); x.ellipse(362 + Math.cos(a) * 46, 300 + Math.sin(a) * 52, 12, 6, a, 0, 6.2832); x.fill(); }

    // pendant lamp glow (top center-left)
    const lg = x.createRadialGradient(470, 60, 4, 470, 60, 240);
    lg.addColorStop(0, 'rgba(255,206,138,' + P.lampA + ')'); lg.addColorStop(1, 'rgba(255,206,138,0)');
    x.fillStyle = lg; x.fillRect(230, 0, 480, 320);
    x.strokeStyle = P.frame; x.lineWidth = 4; x.beginPath(); x.moveTo(470, 0); x.lineTo(470, 46); x.stroke();
    x.fillStyle = P.lamp; x.beginPath(); x.moveTo(440, 70); x.lineTo(500, 70); x.lineTo(484, 44); x.lineTo(456, 44); x.closePath(); x.fill();
    // hanging plant top-left corner
    x.strokeStyle = night ? '#234a2c' : '#3d7a3f'; x.lineWidth = 4;
    for (let i = 0; i < 5; i++) { const px = 40 + i * 26; x.beginPath(); x.moveTo(px, 0); x.quadraticCurveTo(px - 10 + i * 4, 70 + i * 16, px - 4 + i * 6, 120 + i * 22); x.stroke(); x.fillStyle = night ? '#2c5834' : '#4f9a4a'; x.beginPath(); x.ellipse(px - 4 + i * 6, 118 + i * 22, 11, 6, 0.4, 0, 6.2832); x.fill(); }

    // soft vignette
    const vg = x.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, night ? 'rgba(0,0,0,0.55)' : 'rgba(30,15,0,0.28)');
    x.fillStyle = vg; x.fillRect(0, 0, W, H);
    return c;
  }
  T.drawRoom = drawRoom;

  // simple equirect environment for reflections
  T.makeEnvEquirect = function () {
    const W = 256, H = 128, c = C(W, H), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#3a3320'); g.addColorStop(0.45, '#54452e'); g.addColorStop(0.55, '#2a2018'); g.addColorStop(1, '#120e0a');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // warm lamp blob
    let rg = x.createRadialGradient(70, 34, 2, 70, 34, 44);
    rg.addColorStop(0, 'rgba(255,214,150,1)'); rg.addColorStop(1, 'rgba(255,214,150,0)');
    x.fillStyle = rg; x.fillRect(0, 0, W, H);
    // cool window blob
    rg = x.createRadialGradient(190, 44, 2, 190, 44, 40);
    rg.addColorStop(0, 'rgba(180,220,255,0.9)'); rg.addColorStop(1, 'rgba(180,220,255,0)');
    x.fillStyle = rg; x.fillRect(0, 0, W, H);
    const t = mkTex(c, true);
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  };
})();
