/* stages.js — the arenas, painted in layers for parallax. Each stage has a few backdrop layers (sky, far, mid) that
   are painted once at screen resolution and cached; the camera slides and zooms them by different amounts so they
   read as depth. The ground and the one-way platforms are drawn as vectors every frame so they stay sharp when the
   camera zooms in. Layers may also animate (searchlights, trains, storms) and add light to the bloom layer.
   The floor is solid; platforms can be jumped through and dropped through. */
'use strict';

const STAGES = (() => {
  /* ---------------- painting helpers ---------------- */
  function vgrad(c, y0, y1, stops, x0 = -2, x1 = W + 2) {
    const g = c.createLinearGradient(0, y0, 0, y1); for (const [o, col] of stops) g.addColorStop(o, col);
    c.fillStyle = g; c.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  /* a soft round light baked into a layer */
  function light(c, x, y, r, col, a = 1, core = 0.35) {
    const [R, G, B] = U.rgb(col), g = c.createRadialGradient(x, y, 0, x, y, r), s = `rgba(${R},${G},${B},`;
    g.addColorStop(0, s + a + ')'); g.addColorStop(core, s + a * 0.38 + ')'); g.addColorStop(1, s + '0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function haze(c, y0, y1, col, a0 = 0, a1 = 0.6) {
    const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, U.rgba(col, a0)); g.addColorStop(1, U.rgba(col, a1));
    c.fillStyle = g; c.fillRect(-2, y0, W + 4, y1 - y0);
  }
  function stars(c, r, n, y0, y1, cols = ['#ffffff', '#cfe0ff', '#ffeec0']) {
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = y0 + Math.pow(r(), 1.3) * (y1 - y0), big = r() < 0.07, s = big ? 0.55 + r() * 0.4 : 0.18 + r() * 0.3, col = cols[Math.floor(r() * cols.length)];
      c.globalAlpha = 0.3 + r() * 0.7; c.fillStyle = col; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
      if (big) { c.globalAlpha = 0.5; light(c, x, y, s * 7, col, 0.5, 0.2); c.globalAlpha = 0.6; c.fillRect(x - s * 4, y - 0.08, s * 8, 0.16); c.fillRect(x - 0.08, y - s * 4, 0.16, s * 8); }
    }
    c.globalAlpha = 1;
  }
  /* a ridge of hills or mountains filled down to the bottom; returns the outline points */
  function ridge(c, r, base, amp, fill, o = {}) {
    const step = o.step || 16, jag = o.jag || 0.9, pts = [];
    let y = base - r() * amp;
    for (let x = -step * 2; x <= W + step * 2; x += step * (0.7 + r() * 0.6)) { y = U.clamp(y + (r() - 0.5) * amp * jag, base - amp, base); pts.push([x, y]); }
    const path = () => {
      c.beginPath(); c.moveTo(pts[0][0], H + 2); c.lineTo(pts[0][0], pts[0][1]);
      if (o.sharp) for (const p of pts) c.lineTo(p[0], p[1]);
      else for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      c.lineTo(pts[pts.length - 1][0], H + 2); c.closePath();
    };
    path();
    if (Array.isArray(fill)) { const g = c.createLinearGradient(0, base - amp, 0, base + (o.fall || 40)); fill.forEach((col, i) => g.addColorStop(i / (fill.length - 1), col)); c.fillStyle = g; } else c.fillStyle = fill;
    c.fill();
    if (o.rim) {
      c.save(); path(); c.clip(); c.strokeStyle = o.rim; c.lineWidth = o.rimW || 1.2; c.globalAlpha = o.rimA || 0.5;
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      if (o.sharp) for (const p of pts) c.lineTo(p[0], p[1]); else for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      c.stroke(); c.restore();
    }
    return pts;
  }
  function cloud(c, r, x, y, w, h, top, bot, a = 1) {
    c.save(); c.globalAlpha = a;
    const g = c.createLinearGradient(0, y - h, 0, y + h * 0.6); g.addColorStop(0, top); g.addColorStop(1, bot); c.fillStyle = g;
    c.beginPath();
    const n = 4 + Math.floor(w / 18);
    for (let i = 0; i < n; i++) { const px = x - w / 2 + (i + 0.5) * w / n + (r() - 0.5) * 6, rr = h * (0.5 + r() * 0.6) * (1 - Math.abs(i / (n - 1) - 0.5) * 0.8); c.moveTo(px + rr, y); c.arc(px, y - rr * 0.3, rr, 0, TAU); }
    c.rect(x - w / 2, y - h * 0.15, w, h * 0.5);
    c.fill(); c.restore();
  }
  /* rows of buildings with lit windows; o: base minH maxH minW maxW col dark lit win winP wx wy gx gy spire water ant dome */
  function skyline(c, r, o) {
    const out = [];
    let x = -6 - r() * 10;
    while (x < W + 6) {
      const w = o.minW + r() * (o.maxW - o.minW), h = o.minH + r() * (o.maxH - o.minH), top = o.base - h;
      out.push({ x, w, top });
      bldg(c, r, x, w, top, o.base, o, out);
      x += w + (r() < 0.3 ? r() * (o.gap || 4) : 0) - (r() < 0.25 ? w * 0.3 : 0);
    }
    return out;
  }
  function bldg(c, r, x, w, top, base, o, out) {
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, o.lit || o.col); g.addColorStop(0.18, o.col); g.addColorStop(1, o.dark || o.col);
    c.fillStyle = g; c.fillRect(x, top, w, base - top + 2);
    const roof = r();
    c.fillStyle = o.dark || o.col;
    if (o.dome && roof < o.dome) { c.beginPath(); c.ellipse(x + w / 2, top, w / 2, w * 0.4, 0, Math.PI, 0); c.fill(); }
    else if (roof < (o.spire || 0)) { c.fillRect(x + w * 0.2, top - 6, w * 0.6, 6); c.beginPath(); c.moveTo(x + w * 0.3, top - 6); c.lineTo(x + w / 2, top - 16 - r() * 14); c.lineTo(x + w * 0.7, top - 6); c.fill(); }
    else if (roof < (o.spire || 0) + 0.25) { c.fillRect(x + w * 0.15, top - 5, w * 0.7, 5); c.fillRect(x + w * 0.3, top - 9, w * 0.4, 4); }
    if (o.water && r() < o.water) {
      const wx = x + w * (0.2 + r() * 0.4), wy = top;
      c.fillRect(wx + 0.6, wy - 3, 0.6, 3); c.fillRect(wx + 4, wy - 3, 0.6, 3);
      c.beginPath(); c.moveTo(wx, wy - 3); c.lineTo(wx, wy - 8); c.lineTo(wx + 2.6, wy - 10.5); c.lineTo(wx + 5.2, wy - 8); c.lineTo(wx + 5.2, wy - 3); c.fill();
    }
    if (o.ant && r() < o.ant) { const ax = x + w * (0.3 + r() * 0.4), ah = 8 + r() * 14; c.fillRect(ax, top - ah, 0.6, ah); if (out && out.ants) out.ants.push([ax + 0.3, top - ah]); }
    if (o.win) {
      const wx = o.wx || 1.4, wy = o.wy || 2, gx = o.gx || 1.4, gy = o.gy || 1.8;
      for (let yy = top + 3; yy < base - 3; yy += wy + gy) {
        const rowLit = r() < 0.85;
        for (let xx = x + 1.6; xx < x + w - wx - 1; xx += wx + gx) {
          if (rowLit && r() < o.winP) { c.globalAlpha = 0.45 + r() * 0.55; c.fillStyle = o.win[Math.floor(r() * o.win.length)]; c.fillRect(xx, yy, wx, wy); }
        }
      }
      c.globalAlpha = 1;
    }
    /* a thin lit edge on one side, the way city light catches corners */
    if (o.edge) { c.globalAlpha = 0.35; c.fillStyle = o.edge; c.fillRect(x, top, 0.5, base - top); c.globalAlpha = 1; }
  }
  /* floor tiles in perspective: joints fan out from a vanishing point above the stage */
  function tiles(c, S, col, a, nx = 18, rows = [5, 12, 22]) {
    const y = S.floor, vx = W / 2, sp = 1.9;
    c.save(); c.strokeStyle = col; c.globalAlpha = a; c.lineWidth = 0.5;
    c.beginPath();
    for (let i = -nx; i <= nx * 2; i++) { const x0 = i * W / nx; c.moveTo(x0, y + 2); c.lineTo(vx + (x0 - vx) * sp, H + 2); }
    for (const ry of rows) { c.moveTo(-4, y + ry); c.lineTo(W + 4, y + ry); }
    c.stroke(); c.restore();
  }
  function groundBase(c, S, top, body0, body1, edge) {
    const y = S.floor, g = c.createLinearGradient(0, y, 0, H);
    g.addColorStop(0, body0); g.addColorStop(1, body1);
    c.fillStyle = g; c.fillRect(-4, y, W + 8, H - y + 4);
    return () => {
      c.fillStyle = top; c.fillRect(-4, y - 0.2, W + 8, 1.4);
      c.fillStyle = edge; c.fillRect(-4, y + 1.2, W + 8, 0.6);
      const s = c.createLinearGradient(0, y + 1.6, 0, y + 8); s.addColorStop(0, 'rgba(0,0,0,0.38)'); s.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = s; c.fillRect(-4, y + 1.6, W + 8, 6.4);
    };
  }

  /* ---------------- platforms ---------------- */
  function slab(c, x, y, w, th, top, face0, face1, r = 1.4) {
    const g = c.createLinearGradient(0, y, 0, y + th); g.addColorStop(0, face0); g.addColorStop(1, face1);
    c.fillStyle = g; GFX.rr(c, x, y, w, th, r); c.fill();
    c.fillStyle = top; GFX.rr(c, x + 0.4, y, w - 0.8, 1.3, 0.6); c.fill();
    c.strokeStyle = 'rgba(6,4,10,0.85)'; c.lineWidth = 0.5; GFX.rr(c, x, y, w, th, r); c.stroke();
  }
  const PLAT = {
    steel(c, p) {
      const { x, y, w } = p;
      c.strokeStyle = 'rgba(30,34,44,0.9)'; c.lineWidth = 0.5;
      c.beginPath(); c.moveTo(x + 6, y); c.lineTo(x + 6, -20); c.moveTo(x + w - 6, y); c.lineTo(x + w - 6, -20); c.stroke();
      slab(c, x, y, w, 7, '#dfe6f0', '#8d97a6', '#3c434f', 0.8);
      c.fillStyle = '#262b35'; c.fillRect(x + 1, y + 2.4, w - 2, 2.2);
      c.fillStyle = '#9aa4b4'; for (let i = x + 4; i < x + w - 3; i += 6) { c.beginPath(); c.arc(i, y + 5.6, 0.45, 0, TAU); c.fill(); }
      for (const ex of [x, x + w - 8]) { c.save(); c.beginPath(); c.rect(ex, y + 2.4, 8, 2.2); c.clip(); c.fillStyle = '#ffd23a'; c.fillRect(ex, y + 2.4, 8, 2.2); c.fillStyle = '#1a1a1a'; for (let i = -4; i < 10; i += 3) { c.beginPath(); c.moveTo(ex + i, y + 4.6); c.lineTo(ex + i + 1.5, y + 2.4); c.lineTo(ex + i + 3, y + 2.4); c.lineTo(ex + i + 1.5, y + 4.6); c.fill(); } c.restore(); }
    },
    tech(c, p) {
      const { x, y, w } = p;
      c.fillStyle = 'rgba(20,10,40,0.5)'; c.beginPath(); c.moveTo(x + 8, y + 6); c.lineTo(x + w / 2, y + 16); c.lineTo(x + w - 8, y + 6); c.fill();
      slab(c, x, y, w, 6, '#f2f4ff', '#6a5e9a', '#241a40', 3);
      c.fillStyle = '#9ff0ff'; GFX.rr(c, x + 6, y + 3.2, w - 12, 0.8, 0.4); c.fill();
    },
    gold(c, p) {
      const { x, y, w } = p;
      slab(c, x, y, w, 7, '#fff4c0', '#e0aa3a', '#6e4a12', 1.2);
      c.fillStyle = '#8a5e18'; c.fillRect(x + 2, y + 3.2, w - 4, 0.5);
      c.fillStyle = '#fff0a8'; for (let i = x + 6; i < x + w - 4; i += 10) { c.beginPath(); c.moveTo(i, y + 4.4); c.lineTo(i + 1.4, y + 5.4); c.lineTo(i, y + 6.4); c.lineTo(i - 1.4, y + 5.4); c.fill(); }
      c.fillStyle = '#6e4a12'; c.beginPath(); c.moveTo(x + w / 2 - 8, y + 7); c.lineTo(x + w / 2, y + 12); c.lineTo(x + w / 2 + 8, y + 7); c.fill();
    },
    stone(c, p) {
      const { x, y, w } = p;
      slab(c, x, y, w, 8, '#c9bca4', '#7c705c', '#3a332a', 0.8);
      c.strokeStyle = 'rgba(30,24,18,0.7)'; c.lineWidth = 0.4; c.beginPath();
      for (let i = x + 9; i < x + w - 2; i += 9) { c.moveTo(i, y + 1.4); c.lineTo(i, y + 4); }
      for (let i = x + 4.5; i < x + w - 2; i += 9) { c.moveTo(i, y + 4); c.lineTo(i, y + 8); }
      c.moveTo(x + 0.5, y + 4); c.lineTo(x + w - 0.5, y + 4); c.stroke();
      c.fillStyle = '#5a5040'; c.beginPath(); c.moveTo(x + 6, y + 8); c.lineTo(x + w / 2, y + 14); c.lineTo(x + w - 6, y + 8); c.fill();
    },
    rock(c, p) {
      const { x, y, w } = p, r = U.seeded(p.x * 7 + p.y);
      c.fillStyle = '#2a1a34'; c.beginPath(); c.moveTo(x, y + 2);
      for (let i = 0; i <= 8; i++) { const px = x + w * i / 8, d = Math.sin(i / 8 * Math.PI); c.lineTo(px, y + 5 + d * (10 + r() * 8)); }
      c.lineTo(x + w, y + 2); c.closePath(); c.fill();
      slab(c, x, y, w, 5, '#b49ac8', '#6a4a7e', '#2a1a34', 2);
      c.strokeStyle = '#ff4a8a'; c.lineWidth = 0.5; c.globalAlpha = 0.9; c.beginPath();
      for (let k = 0; k < 2; k++) { let px = x + w * (0.25 + k * 0.45), py = y + 4; c.moveTo(px, py); for (let i = 0; i < 4; i++) { px += (r() - 0.5) * 6; py += 2 + r() * 2; c.lineTo(px, py); } }
      c.stroke(); c.globalAlpha = 1;
    },
    /* a wrought-iron balcony hung from chains, with flower boxes */
    iron(c, p) {
      const { x, y, w } = p;
      c.strokeStyle = 'rgba(14,16,28,0.9)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(x + 4, y); c.lineTo(x + 14, y - 40); c.moveTo(x + w - 4, y); c.lineTo(x + w - 14, y - 40); c.stroke();
      slab(c, x, y, w, 5, '#7a88a8', '#2c3450', '#12162a', 1.2);
      c.strokeStyle = '#161a2e'; c.lineWidth = 0.8;
      for (let i = x + 6; i < x + w - 5; i += 9) { c.beginPath(); c.moveTo(i, y + 5); c.quadraticCurveTo(i + 4.5, y + 13, i + 9, y + 5); c.stroke(); c.beginPath(); c.arc(i + 4.5, y + 7, 1.2, 0, TAU); c.stroke(); }
    },
  };
  const PLATGLOW = {
    tech(g, p, t) { GFX.strokePts(g, [[p.x + 6, p.y + 3.6], [p.x + p.w - 6, p.y + 3.6]], 1.6, '#6fd3ff', 0.55 + Math.sin(t * 2.4 + p.x) * 0.2); },
    rock(g, p, t) { GFX.dot(g, p.x + p.w / 2, p.y + 9, p.w * 0.45, '#ff4a8a', 0.18 + Math.sin(t * 2 + p.x) * 0.06); },
    gold(g, p) { GFX.dot(g, p.x + p.w / 2, p.y, p.w * 0.4, '#ffe9a0', 0.06); },
    iron(g, p, t) { for (const lx of [p.x + 5, p.x + p.w - 5]) { GFX.hot(g, lx, p.y + 9, 3.4 + Math.sin(t * 7 + lx) * 0.4, '#ffc46a', 0.85); GFX.dot(g, lx, p.y + 9, 20, '#ff9a3a', 0.22); } },
  };

  /* ---------------- the stages ---------------- */
  const list = [
    /* ===== MANHATTAN: a city night, purple dusk over the skyline ===== */
    { id: 'nyc', name: 'MANHATTAN', music: 'battle', plat: 'steel', floor: 236, seed: 7, tint: '#ff8a5a',
      plats: [{ x: 56, y: 176, w: 92 }, { x: 332, y: 176, w: 92 }, { x: 194, y: 124, w: 92 }],
      layers: [
        { p: 0.06,
          paint(c, S, r) {
            vgrad(c, 0, H, [[0, '#04061a'], [0.28, '#0c1136'], [0.5, '#22184f'], [0.66, '#472262'], [0.78, '#80325f'], [0.88, '#c95660'], [1, '#ff9a5c']]);
            stars(c, r, 170, 0, 140);
            light(c, 392, 50, 80, '#b8c4ff', 0.18);
            const mg = c.createRadialGradient(388, 46, 2, 392, 50, 13); mg.addColorStop(0, '#fffdf0'); mg.addColorStop(0.8, '#e6e0c8'); mg.addColorStop(1, '#c8c0a8');
            c.fillStyle = mg; c.beginPath(); c.arc(392, 50, 12, 0, TAU); c.fill();
            c.fillStyle = 'rgba(150,140,120,0.35)'; for (const [dx, dy, rr] of [[-4, -3, 2.6], [3, 2, 3.2], [-2, 5, 1.6], [5, -4, 1.4]]) { c.beginPath(); c.arc(392 + dx, 50 + dy, rr, 0, TAU); c.fill(); }
            for (let i = 0; i < 7; i++) { c.globalAlpha = 0.12 + r() * 0.1; c.fillStyle = '#9a86c8'; c.beginPath(); c.ellipse(r() * W, 70 + r() * 70, 40 + r() * 60, 1.5 + r() * 2.5, 0, 0, TAU); c.fill(); }
            c.globalAlpha = 1; haze(c, 140, 245, '#ff7a5a', 0, 0.4);
          },
          glow(g, S, t) {
            for (let i = 0; i < 2; i++) {
              const bx = 120 + i * 250, a = -Math.PI / 2 + Math.sin(t * 0.35 + i * 2.1) * 0.55, len = 300;
              const gr = g.createLinearGradient(bx, 240, bx + Math.cos(a) * len, 240 + Math.sin(a) * len);
              gr.addColorStop(0, 'rgba(200,220,255,0.22)'); gr.addColorStop(1, 'rgba(200,220,255,0)');
              g.fillStyle = gr; g.beginPath(); g.moveTo(bx - 2, 240); g.lineTo(bx + Math.cos(a - 0.06) * len, 240 + Math.sin(a - 0.06) * len); g.lineTo(bx + Math.cos(a + 0.06) * len, 240 + Math.sin(a + 0.06) * len); g.lineTo(bx + 2, 240); g.fill();
            }
          } },
        { p: 0.3,
          paint(c, S, r) {
            skyline(c, r, { base: 244, minH: 60, maxH: 150, minW: 10, maxW: 24, col: '#33285e', dark: '#271f4c', lit: '#4a3a7a', win: ['#ffd9a0', '#ffe9c8', '#a8d8ff'], winP: 0.16, wx: 0.8, wy: 1.2, gx: 1.2, gy: 1.5, spire: 0.2, ant: 0.3 });
            /* an art-deco spire: the landmark of the skyline */
            const x = 118;
            c.fillStyle = '#2c2456'; c.fillRect(x - 9, 96, 18, 150); c.fillRect(x - 6, 76, 12, 22); c.fillRect(x - 4, 62, 8, 16);
            c.beginPath(); c.moveTo(x - 4, 62); c.lineTo(x, 44); c.lineTo(x + 4, 62); c.fill(); c.fillRect(x - 0.3, 22, 0.6, 24);
            c.fillStyle = '#ffe2a8'; for (let i = 0; i < 5; i++) { c.globalAlpha = 0.85 - i * 0.12; c.beginPath(); c.moveTo(x - 3.5 + i * 0.3, 60 - i * 3.4); c.lineTo(x, 55 - i * 3.4); c.lineTo(x + 3.5 - i * 0.3, 60 - i * 3.4); c.lineTo(x + 3.5 - i * 0.3, 61 - i * 3.4); c.lineTo(x, 56 - i * 3.4); c.lineTo(x - 3.5 + i * 0.3, 61 - i * 3.4); c.fill(); }
            c.globalAlpha = 1; light(c, x, 56, 26, '#ffd9a0', 0.25);
            haze(c, 110, 250, '#c4507a', 0, 0.42);
          } },
        { p: 0.62,
          paint(c, S, r) {
            S.ants = [];
            const o = { base: 244, minH: 34, maxH: 112, minW: 22, maxW: 46, col: '#1b1534', dark: '#100c22', lit: '#3a2c5e', win: ['#ffcf7a', '#ffe2a8', '#ffb35a', '#bfe4ff'], winP: 0.32, wx: 1.5, wy: 2.1, gx: 1.5, gy: 1.9, water: 0.35, ant: 0.3, edge: '#ff9a7a' };
            const out = []; out.ants = S.ants;
            let x = -8;
            while (x < W + 8) { const w = o.minW + r() * (o.maxW - o.minW), h = o.minH + r() * (o.maxH - o.minH); if (Math.abs(x + w / 2 - 330) > 26) bldg(c, r, x, w, o.base - h, o.base, o, out); x += w + r() * 3; }
            /* a sleek tower with a glowing crown ring */
            const tx = 330;
            const tg = c.createLinearGradient(tx - 12, 0, tx + 12, 0); tg.addColorStop(0, '#5a4a8a'); tg.addColorStop(0.3, '#2a2250'); tg.addColorStop(1, '#120e26');
            c.fillStyle = tg; c.beginPath(); c.moveTo(tx - 12, 246); c.lineTo(tx - 9, 60); c.lineTo(tx - 4, 40); c.lineTo(tx + 6, 40); c.lineTo(tx + 9, 66); c.lineTo(tx + 12, 246); c.fill();
            c.fillStyle = '#16122a'; c.fillRect(tx - 16, 70, 32, 3); c.fillRect(tx - 1, 20, 1, 20);
            c.fillStyle = '#9fe8ff'; c.fillRect(tx - 9, 52, 18, 1.4); c.globalAlpha = 0.7; for (let y = 80; y < 240; y += 5) c.fillRect(tx - 7 + ((y / 5) % 3) * 4, y, 2.2, 1.4); c.globalAlpha = 1;
            light(c, tx, 52, 30, '#7fdcff', 0.3); S.ants.push([tx - 0.5, 20]);
            /* street lamps with pools of light */
            for (let lx = 30; lx < W; lx += 96) {
              c.fillStyle = '#0c0a18'; c.fillRect(lx, 214, 1, 30); c.fillRect(lx, 214, 6, 0.8);
              light(c, lx + 5.5, 215.5, 22, '#ffcf7a', 0.4); c.fillStyle = '#fff2c8'; c.fillRect(lx + 4.4, 214.6, 2.2, 1);
            }
            haze(c, 200, 246, '#ff9a6a', 0, 0.25);
          },
          glow(g, S, t) { if (S.ants) S.ants.forEach((p, i) => { if ((t * 1.2 + i * 0.37) % 1.6 < 0.8) GFX.hot(g, p[0], p[1], 2.4, '#ff3a3a', 0.9); }); } },
      ],
      front(c, S) {
        const top = groundBase(c, S, '#a8a4b8', '#3a3848', '#13121a', '#0a0910');
        const y = S.floor;
        c.fillStyle = '#4a4858'; c.fillRect(-4, y, W + 8, 5); c.fillStyle = '#26242e'; c.fillRect(-4, y + 5, W + 8, 1);
        c.fillStyle = 'rgba(255,190,110,0.07)'; for (let x = 0; x < W; x += 37) c.fillRect(x, y + 7, 7, 24);
        c.fillStyle = '#e8b830'; for (let x = 6; x < W; x += 36) { c.beginPath(); c.moveTo(x, y + 18); c.lineTo(x + 16, y + 18); c.lineTo(x + 17.5, y + 20); c.lineTo(x - 1.5, y + 20); c.fill(); }
        c.fillStyle = '#2c2a36'; c.beginPath(); c.ellipse(132, y + 12, 8, 1.6, 0, 0, TAU); c.ellipse(360, y + 27, 10, 2, 0, 0, TAU); c.fill();
        top();
        for (const p of S.plats) PLAT.steel(c, p);
      } },

    /* ===== WAKANDA: golden sunset over a vibranium city ===== */
    { id: 'wakanda', name: 'WAKANDA', music: 'battle', plat: 'tech', floor: 236, seed: 11, tint: '#ffb05a',
      plats: [{ x: 40, y: 180, w: 100 }, { x: 340, y: 180, w: 100 }, { x: 180, y: 130, w: 120 }],
      layers: [
        { p: 0.06,
          paint(c, S, r) {
            vgrad(c, 0, H, [[0, '#1a0c38'], [0.25, '#3e1758'], [0.45, '#86305e'], [0.6, '#d0505a'], [0.72, '#f2803e'], [0.82, '#ffb44e'], [1, '#ffe08a']]);
            stars(c, r, 40, 0, 60, ['#ffffff', '#ffd8f0']);
            light(c, 240, 186, 150, '#ffd27a', 0.55, 0.2); light(c, 240, 186, 60, '#fff0c0', 0.6, 0.3);
            c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(240, 186, 26, 0, TAU); c.fill();
            for (let i = 0; i < 9; i++) { const y = 120 + r() * 60, x = r() * W, w = 60 + r() * 120; c.globalAlpha = 0.5; c.fillStyle = r() < 0.5 ? '#ff9a6a' : '#c8507a'; c.beginPath(); c.ellipse(x, y, w, 1.6 + r() * 2.2, 0, 0, TAU); c.fill(); c.globalAlpha = 0.6; c.fillStyle = '#ffd9a0'; c.beginPath(); c.ellipse(x, y + 1, w * 0.8, 0.5, 0, 0, TAU); c.fill(); }
            c.globalAlpha = 1;
          } },
        { p: 0.3,
          paint(c, S, r) {
            ridge(c, r, 214, 70, ['#9a4a6a', '#6a2e5e'], { step: 22, rim: '#ffc48a', rimA: 0.5 });
            /* falls pouring from the mountains */
            const fg = c.createLinearGradient(0, 160, 0, 240); fg.addColorStop(0, 'rgba(220,240,255,0.8)'); fg.addColorStop(1, 'rgba(220,240,255,0.15)');
            c.fillStyle = fg; c.fillRect(402, 168, 10, 80); c.fillRect(416, 176, 5, 70);
            ridge(c, r, 228, 40, ['#5a2654', '#3e1a48'], { step: 18, rim: '#ff9a6a', rimA: 0.35 });
            haze(c, 150, 246, '#ff9a6a', 0, 0.35);
          } },
        { p: 0.62,
          paint(c, S, r) {
            const col = '#2a1640', dark = '#180c2a';
            for (let i = 0; i < 12; i++) {
              const x = -10 + i * 44 + r() * 14, w = 14 + r() * 16, h = 60 + r() * 110, top = 246 - h;
              const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#5a3462'); g.addColorStop(0.25, col); g.addColorStop(1, dark);
              c.fillStyle = g;
              c.beginPath(); c.moveTo(x, 248); c.lineTo(x + w * 0.08, top + w * 0.6); c.quadraticCurveTo(x + w / 2, top - w * 0.5, x + w * 0.92, top + w * 0.6); c.lineTo(x + w, 248); c.fill();
              if (r() < 0.5) { c.fillStyle = '#2f6a3a'; c.beginPath(); c.ellipse(x + w / 2, top + w * 0.7, w * 0.42, 2, 0, 0, TAU); c.fill(); }
              c.fillStyle = '#7fe0ff'; c.globalAlpha = 0.8;
              for (let yy = top + w * 0.9; yy < 240; yy += 6 + r() * 4) if (r() < 0.6) c.fillRect(x + w * 0.3, yy, w * 0.4, 0.8);
              c.globalAlpha = 1;
              c.fillStyle = '#ffd27a'; c.globalAlpha = 0.6; for (let yy = top + w; yy < 240; yy += 5) if (r() < 0.2) c.fillRect(x + w * (0.15 + r() * 0.6), yy, 1.2, 1.6); c.globalAlpha = 1;
            }
            /* the maglev line */
            c.fillStyle = '#140a22'; c.fillRect(-4, 196, W + 8, 2.4);
            for (let x = 10; x < W; x += 60) c.fillRect(x, 198, 2.4, 50);
            c.fillStyle = '#7fe0ff'; c.globalAlpha = 0.6; c.fillRect(-4, 196, W + 8, 0.5); c.globalAlpha = 1;
            haze(c, 190, 248, '#ffb46a', 0, 0.2);
          },
          anim(c, S, t) {
            const x = ((t * 70) % (W + 200)) - 140;
            const g = c.createLinearGradient(0, 188, 0, 196); g.addColorStop(0, '#d8d0ec'); g.addColorStop(1, '#5a4a7a');
            c.fillStyle = g; GFX.rr(c, x, 189.5, 110, 6.4, 3); c.fill();
            c.fillStyle = '#2a2040'; for (let i = 0; i < 9; i++) c.fillRect(x + 8 + i * 11, 191, 7, 2);
            const sx = W - ((t * 24) % (W + 80)) + 40, sy = 70 + Math.sin(t * 0.8) * 4;
            c.fillStyle = '#1a1030'; c.beginPath(); c.moveTo(sx - 9, sy); c.quadraticCurveTo(sx, sy - 4, sx + 9, sy); c.quadraticCurveTo(sx, sy + 2.4, sx - 9, sy); c.fill();
          },
          glow(g, S, t) {
            const x = ((t * 70) % (W + 200)) - 140;
            GFX.strokePts(g, [[x + 2, 195], [x + 108, 195]], 1.6, '#6fd3ff', 0.7); GFX.hot(g, x + 109, 192.5, 4, '#bff6ff', 0.9);
            const sx = W - ((t * 24) % (W + 80)) + 40, sy = 70 + Math.sin(t * 0.8) * 4;
            GFX.dot(g, sx - 9, sy, 4, '#6fd3ff', 0.7);
          } },
      ],
      front(c, S) {
        const top = groundBase(c, S, '#fff0c8', '#d8a860', '#7a4e24', '#4a2e12');
        tiles(c, S, '#5a3a1a', 0.45, 14);
        top();
        c.fillStyle = '#7fe0ff'; for (let x = 0; x < W; x += 48) { c.fillRect(x + 8, S.floor + 8, 18, 0.7); c.fillRect(x + 32, S.floor + 19, 12, 0.7); }
        for (const p of S.plats) PLAT.tech(c, p);
      },
      frontGlow(g, S, t) {
        for (let x = 0; x < W; x += 48) { const a = 0.4 + Math.sin(t * 2 - x * 0.05) * 0.25; GFX.strokePts(g, [[x + 8, S.floor + 8.3], [x + 26, S.floor + 8.3]], 1.8, '#6fd3ff', a); GFX.strokePts(g, [[x + 32, S.floor + 19.3], [x + 44, S.floor + 19.3]], 1.8, '#6fd3ff', a * 0.8); }
        for (const p of S.plats) PLATGLOW.tech(g, p, t);
      } },

    /* ===== ASGARD: a golden city under a cosmic night, the rainbow bridge underfoot ===== */
    { id: 'asgard', name: 'ASGARD', music: 'battle', plat: 'gold', shine: 0.16, floor: 234, seed: 23, tint: '#9ff7ff',
      plats: [{ x: 66, y: 170, w: 84 }, { x: 330, y: 170, w: 84 }, { x: 198, y: 118, w: 84 }],
      layers: [
        { p: 0.06,
          paint(c, S, r) {
            vgrad(c, 0, H, [[0, '#03051a'], [0.35, '#081238'], [0.6, '#122a5c'], [0.8, '#1d4478'], [1, '#2a6a98']]);
            for (let i = 0; i < 14; i++) { c.globalAlpha = 0.14; light(c, r() * W, 20 + r() * 120, 30 + r() * 60, U.pick(['#7a4aff', '#3ad8ff', '#ff4ad8', '#4a8aff']), 0.55); }
            c.globalAlpha = 1; stars(c, r, 230, 0, 190, ['#ffffff', '#cfe8ff', '#ffe8ff']);
            const px = 84, py = 62;
            light(c, px, py, 50, '#9fb8ff', 0.25);
            const pg = c.createRadialGradient(px - 8, py - 8, 3, px, py, 26); pg.addColorStop(0, '#8aa0d8'); pg.addColorStop(1, '#232a58');
            c.fillStyle = pg; c.beginPath(); c.arc(px, py, 24, 0, TAU); c.fill();
            c.strokeStyle = 'rgba(200,220,255,0.6)'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(px, py, 44, 7, -0.3, 0.1, Math.PI - 0.1); c.stroke();
            c.strokeStyle = 'rgba(200,220,255,0.25)'; c.lineWidth = 3; c.beginPath(); c.ellipse(px, py, 40, 6, -0.3, 0.1, Math.PI - 0.1); c.stroke();
          },
          glow(g, S, t) {
            for (let i = 0; i < 3; i++) {
              const col = ['#3dffb0', '#4af0ff', '#9a6aff'][i];
              g.globalAlpha = 0.16; g.strokeStyle = col; g.lineWidth = 7 - i * 1.6; g.beginPath();
              for (let x = -10; x <= W + 10; x += 12) { const y = 34 + i * 10 + Math.sin(x * 0.02 + t * (0.5 + i * 0.2)) * 9 + Math.sin(x * 0.05 - t * 0.7) * 3; if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); }
              g.stroke();
            }
            g.globalAlpha = 1;
          } },
        { p: 0.3,
          paint(c, S, r) {
            /* the city on its floating rock, far away, with falls spilling off the edge */
            c.fillStyle = '#1a2450'; c.beginPath(); c.moveTo(60, 200); c.quadraticCurveTo(240, 186, 440, 200); c.lineTo(400, 214); c.quadraticCurveTo(250, 240, 90, 212); c.fill();
            const fg = c.createLinearGradient(0, 205, 0, 250); fg.addColorStop(0, 'rgba(200,230,255,0.6)'); fg.addColorStop(1, 'rgba(200,230,255,0)');
            c.fillStyle = fg; for (let x = 80; x < 420; x += 14 + r() * 20) c.fillRect(x, 206, 2 + r() * 4, 44);
            for (let i = 0; i < 34; i++) {
              const x = 70 + r() * 340, h = 20 + Math.pow(r(), 2) * 70 + (Math.abs(x - 250) < 50 ? 40 : 0), w = 3 + r() * 5;
              const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#d8a84a'); g.addColorStop(1, '#6a4a1a');
              c.fillStyle = g; c.fillRect(x, 200 - h, w, h); c.beginPath(); c.moveTo(x, 200 - h); c.lineTo(x + w / 2, 200 - h - w * 2.4); c.lineTo(x + w, 200 - h); c.fill();
              c.fillStyle = '#ffe9a0'; c.globalAlpha = 0.7; c.fillRect(x + w / 2 - 0.3, 204 - h, 0.6, 1.4); c.globalAlpha = 1;
            }
            light(c, 250, 160, 80, '#ffd27a', 0.18);
            haze(c, 120, 240, '#3a6aa8', 0, 0.45);
          } },
        { p: 0.62,
          paint(c, S, r) {
            ridge(c, r, 238, 30, ['#14234a', '#0a1430'], { step: 20, rim: '#6ab8ff', rimA: 0.35 });
            /* the palace: a cluster of golden spires */
            const cx = 250;
            for (const [dx, h, w] of [[-64, 70, 8], [-48, 96, 10], [-30, 120, 12], [-12, 150, 14], [8, 176, 16], [28, 140, 12], [44, 110, 10], [60, 84, 8], [74, 60, 7]]) {
              const x = cx + dx - w / 2, top = 236 - h;
              const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#ffe7a0'); g.addColorStop(0.35, '#d89c34'); g.addColorStop(1, '#5a3a10');
              c.fillStyle = g; c.beginPath(); c.moveTo(x, 240); c.lineTo(x, top + w); c.lineTo(x + w / 2, top - w * 1.6); c.lineTo(x + w, top + w); c.lineTo(x + w, 240); c.fill();
              c.fillStyle = '#fff2c0'; c.globalAlpha = 0.85; for (let y = top + w * 1.4; y < 230; y += 7) if (r() < 0.55) c.fillRect(x + w * 0.4, y, w * 0.2, 2.4); c.globalAlpha = 1;
            }
            light(c, cx + 8, 90, 60, '#ffd27a', 0.2);
            for (const x of [40, 120, 380, 440]) { const g = c.createLinearGradient(x, 0, x + 8, 0); g.addColorStop(0, '#c8963a'); g.addColorStop(1, '#4a3010'); c.fillStyle = g; c.fillRect(x, 170, 8, 70); c.fillRect(x - 2, 166, 12, 4); c.beginPath(); c.moveTo(x - 2, 166); c.lineTo(x + 4, 150); c.lineTo(x + 10, 166); c.fill(); }
            haze(c, 200, 244, '#5a8ac8', 0, 0.25);
          } },
      ],
      front(c, S) {
        const y = S.floor;
        const top = groundBase(c, S, '#ffffff', '#1c2050', '#080a20', '#05061a');
        const rb = ['#ff4a5a', '#ff9b2f', '#ffe066', '#5be38a', '#4ab8ff', '#9a6aff'];
        for (let i = 0; i < 6; i++) { const g = c.createLinearGradient(0, y + i * 1.4, 0, y + i * 1.4 + 1.4); g.addColorStop(0, rb[i]); g.addColorStop(1, U.shade(rb[i], -0.3)); c.fillStyle = g; c.fillRect(-4, y + i * 1.4, W + 8, 1.5); }
        c.strokeStyle = 'rgba(160,200,255,0.25)'; c.lineWidth = 0.5; c.beginPath();
        for (let x = -20; x < W + 20; x += 22) { c.moveTo(x, y + 9); c.lineTo(x + 12, H); c.moveTo(x + 11, y + 9); c.lineTo(x - 2, H); }
        c.stroke();
        top();
        for (const p of S.plats) PLAT.gold(c, p);
      },
      frontGlow(g, S, t) {
        const y = S.floor, rb = ['#ff4a5a', '#ff9b2f', '#ffe066', '#5be38a', '#4ab8ff', '#9a6aff'];
        for (let i = 0; i < 6; i++) GFX.strokePts(g, [[-4, y + 0.7 + i * 1.4], [W + 4, y + 0.7 + i * 1.4]], 1.6, rb[i], 0.12);
        for (let k = 0; k < 3; k++) { const x = ((t * 60 + k * 181) % (W + 80)) - 40; GFX.dot(g, x, y + 4, 18, rb[(k * 2 + 1) % 6], 0.1); GFX.hot(g, x, y + 3, 3.2, '#e8f6ff', 0.28); }
        for (const p of S.plats) PLATGLOW.gold(g, p, t);
      } },

    /* ===== CASTLE DOOM: a storm over Latveria ===== */
    { id: 'latveria', name: 'CASTLE DOOM', music: 'doom', plat: 'stone', floor: 236, seed: 31, tint: '#3aff7a',
      plats: [{ x: 50, y: 172, w: 96 }, { x: 334, y: 172, w: 96 }, { x: 192, y: 122, w: 96 }],
      layers: [
        { p: 0.06,
          paint(c, S, r) {
            vgrad(c, 0, H, [[0, '#030605'], [0.35, '#08120e'], [0.6, '#102419'], [0.82, '#1d3826'], [1, '#2e4a34']]);
            light(c, 330, 58, 70, '#c8ffd8', 0.12);
            c.fillStyle = '#dfe8d0'; c.beginPath(); c.arc(330, 58, 11, 0, TAU); c.fill();
            for (let i = 0; i < 16; i++) cloud(c, r, r() * W, 30 + r() * 110, 80 + r() * 110, 10 + r() * 10, '#1c2a22', '#080e0b', 0.75);
            for (let i = 0; i < 6; i++) cloud(c, r, r() * W, 40 + r() * 60, 60 + r() * 80, 6 + r() * 6, '#3a4a3c', '#121a14', 0.35);
          },
          glow(g, S, t) {
            const k = (t * 0.55) % 5, flashA = k > 4.6 && k < 4.75 ? 1 : k > 4.82 && k < 4.9 ? 0.6 : 0;
            if (flashA) {
              const seed = Math.floor(t * 0.55 / 5) + 3, x = 80 + U.seeded(seed)() * 320;
              g.globalAlpha = 0.18 * flashA; g.fillStyle = '#9affc0'; g.fillRect(-4, -4, W + 8, 250); g.globalAlpha = 1;
              GFX.bolt(g, null, x, -10, x + 30, 190, '#7affb0', { seed, w: 1.2, a: flashA, branches: 3 });
            }
          } },
        { p: 0.3,
          paint(c, S, r) {
            ridge(c, r, 206, 80, ['#1a2a20', '#0c160f'], { step: 18, sharp: true, jag: 1.2, rim: '#6a9a7a', rimA: 0.3 });
            for (let i = 0; i < 60; i++) { const x = r() * W, h = 6 + r() * 10, y = 216 + r() * 22; c.fillStyle = '#08100b'; c.beginPath(); c.moveTo(x, y - h); c.lineTo(x + h * 0.32, y); c.lineTo(x - h * 0.32, y); c.fill(); }
            c.fillStyle = '#ffcf7a'; for (let i = 0; i < 18; i++) { c.globalAlpha = 0.5 + r() * 0.5; c.fillRect(r() * W, 222 + r() * 14, 0.8, 0.8); } c.globalAlpha = 1;
            haze(c, 150, 246, '#4a7a5a', 0, 0.35);
          } },
        { p: 0.62,
          paint(c, S, r) {
            const stone = '#141c18', lit = '#2c3a32', dark = '#0a0f0c';
            const tower = (x, w, top, cone) => {
              const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, lit); g.addColorStop(0.3, stone); g.addColorStop(1, dark);
              c.fillStyle = g; c.fillRect(x, top, w, 250 - top);
              if (cone) { c.fillStyle = '#0c1a12'; c.beginPath(); c.moveTo(x - 2, top); c.lineTo(x + w / 2, top - w * 1.5); c.lineTo(x + w + 2, top); c.fill(); }
              else { c.fillStyle = stone; for (let i = x; i < x + w; i += 4) c.fillRect(i, top - 3, 2.4, 3); }
              c.fillStyle = '#ffcf6a'; for (let i = 0; i < 3; i++) if (r() < 0.8) { const wy = top + 8 + r() * (200 - top - 20); c.globalAlpha = 0.9; c.beginPath(); c.moveTo(x + w / 2 - 1.2, wy + 4); c.lineTo(x + w / 2 - 1.2, wy + 1); c.quadraticCurveTo(x + w / 2, wy - 0.6, x + w / 2 + 1.2, wy + 1); c.lineTo(x + w / 2 + 1.2, wy + 4); c.fill(); light(c, x + w / 2, wy + 2, 8, '#ffb84a', 0.25); }
              c.globalAlpha = 1;
            };
            tower(14, 26, 120, true); tower(52, 18, 150, false); tower(400, 22, 130, true); tower(436, 30, 100, false);
            /* the keep */
            const kx = 150, kw = 180;
            const g = c.createLinearGradient(kx, 0, kx + kw, 0); g.addColorStop(0, lit); g.addColorStop(0.2, stone); g.addColorStop(1, dark);
            c.fillStyle = g; c.fillRect(kx, 150, kw, 100);
            c.fillStyle = stone; for (let i = kx; i < kx + kw; i += 8) c.fillRect(i, 145, 5, 5);
            tower(212, 56, 84, false); tower(190, 18, 110, true); tower(272, 18, 110, true);
            c.fillStyle = '#0c1a12'; c.beginPath(); c.moveTo(220, 84); c.lineTo(240, 52); c.lineTo(260, 84); c.fill();
            /* the great window with its ring of gold */
            c.fillStyle = '#3aff7a'; c.globalAlpha = 0.85; c.beginPath(); c.arc(240, 108, 9, 0, TAU); c.fill(); c.globalAlpha = 1;
            c.strokeStyle = '#d8b23a'; c.lineWidth = 1.6; c.beginPath(); c.arc(240, 108, 10, 0, TAU); c.stroke();
            light(c, 240, 108, 34, '#3aff7a', 0.35);
            /* banners */
            for (const bx of [166, 300]) {
              c.fillStyle = '#1f6b34'; c.beginPath(); c.moveTo(bx, 156); c.lineTo(bx + 14, 156); c.lineTo(bx + 14, 196); c.lineTo(bx + 7, 190); c.lineTo(bx, 196); c.fill();
              c.fillStyle = '#d8b23a'; c.fillRect(bx, 156, 14, 1.4); c.strokeStyle = '#d8b23a'; c.lineWidth = 0.8; c.beginPath(); c.arc(bx + 7, 170, 3.6, 0, TAU); c.stroke();
            }
            haze(c, 200, 250, '#2a4a34', 0, 0.3);
          } },
      ],
      front(c, S, t) {
        const top = groundBase(c, S, '#d2c6ae', '#6a604e', '#2a2520', '#16120e');
        const y = S.floor, r = U.seeded(5);
        c.strokeStyle = 'rgba(20,16,12,0.8)'; c.lineWidth = 0.6; c.beginPath();
        for (const [ry, h] of [[2, 6], [8, 8], [16, 10]]) { c.moveTo(-4, y + ry + h); c.lineTo(W + 4, y + ry + h); for (let x = (ry * 7) % 18; x < W; x += 16 + r() * 8) { c.moveTo(x, y + ry); c.lineTo(x - 1, y + ry + h); } }
        c.stroke();
        c.fillStyle = 'rgba(160,200,180,0.12)'; for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(30 + i * 84 + r() * 20, y + 12 + r() * 14, 10 + r() * 10, 1.2, 0, 0, TAU); c.fill(); }
        top();
        for (const p of S.plats) PLAT.stone(c, p);
        /* braziers on the platforms */
        for (const p of S.plats) for (const bx of [p.x + 4, p.x + p.w - 4]) { c.fillStyle = '#2a2420'; c.beginPath(); c.moveTo(bx - 2.4, p.y - 3); c.lineTo(bx + 2.4, p.y - 3); c.lineTo(bx + 1.2, p.y); c.lineTo(bx - 1.2, p.y); c.fill(); }
        /* rain */
        c.strokeStyle = 'rgba(190,220,205,0.22)'; c.lineWidth = 0.35; c.beginPath();
        for (let i = 0; i < 70; i++) { const rx = ((i * 97.3 + t * 260) % (W + 60)) - 30, ry = ((i * 53.7 + t * 520) % (H + 40)) - 20; c.moveTo(rx, ry); c.lineTo(rx - 2.2, ry + 7); }
        c.stroke();
      },
      frontGlow(g, S, t) {
        for (const p of S.plats) for (const bx of [p.x + 4, p.x + p.w - 4]) {
          const fl = 0.8 + Math.sin(t * 13 + bx) * 0.12 + Math.sin(t * 7.3 + bx * 2) * 0.08;
          GFX.dot(g, bx, p.y - 6, 14 * fl, '#3aff7a', 0.28);
          for (let i = 0; i < 3; i++) { const ph = (t * 1.8 + i / 3 + bx * 0.01) % 1; GFX.hot(g, bx + Math.sin(t * 9 + i * 2) * 0.8, p.y - 3.5 - ph * 7, 2.8 * (1 - ph), '#5dff9a', 0.9 * (1 - ph)); }
        }
      } },

    /* ===== INCURSION ZONE: another Earth fills the sky, reality cracking ===== */
    { id: 'incursion', name: 'INCURSION ZONE', music: 'incursion', plat: 'rock', floor: 236, seed: 47, tint: '#ff4a8a',
      plats: [{ x: 58, y: 170, w: 86 }, { x: 336, y: 170, w: 86 }, { x: 197, y: 120, w: 86 }],
      layers: [
        { p: 0.06,
          paint(c, S, r) {
            vgrad(c, 0, H, [[0, '#050109'], [0.4, '#12041a'], [0.7, '#2a0828'], [1, '#521236']]);
            stars(c, r, 200, 0, 230, ['#ffffff', '#ffc0dc', '#c0d8ff']);
            /* the other Earth */
            const px = 300, py = -64, pr = 170;
            light(c, px, py, pr * 1.5, '#ff4a6a', 0.35, 0.6);
            const pg = c.createRadialGradient(px - 60, py + 40, 20, px, py, pr); pg.addColorStop(0, '#5aa8e8'); pg.addColorStop(0.6, '#1a4a8a'); pg.addColorStop(1, '#0a1a3a');
            c.fillStyle = pg; c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill();
            c.save(); c.beginPath(); c.arc(px, py, pr, 0, TAU); c.clip();
            for (let i = 0; i < 9; i++) { const a = r() * Math.PI, d = 40 + r() * 120, x = px + Math.cos(a) * d, y = py + Math.sin(a) * d; c.fillStyle = r() < 0.5 ? '#3a8a52' : '#7a8a4a'; c.beginPath(); for (let k = 0; k < 9; k++) { const aa = k / 9 * TAU, rr = 10 + r() * 22; k ? c.lineTo(x + Math.cos(aa) * rr * 1.4, y + Math.sin(aa) * rr) : c.moveTo(x + Math.cos(aa) * rr * 1.4, y + Math.sin(aa) * rr); } c.fill(); }
            c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 2; for (let i = 0; i < 10; i++) { const a = r() * Math.PI, d = 30 + r() * 130; c.beginPath(); c.arc(px, py, d, a, a + 0.3 + r() * 0.4); c.stroke(); }
            const sh = c.createLinearGradient(px - pr, 0, px + pr, 0); sh.addColorStop(0, 'rgba(0,0,10,0)'); sh.addColorStop(0.55, 'rgba(0,0,10,0.15)'); sh.addColorStop(1, 'rgba(0,0,10,0.75)');
            c.fillStyle = sh; c.fillRect(px - pr, py - pr, pr * 2, pr * 2); c.restore();
            c.strokeStyle = 'rgba(150,210,255,0.8)'; c.lineWidth = 1.6; c.beginPath(); c.arc(px, py, pr + 0.5, 0.15, Math.PI - 0.15); c.stroke();
            c.strokeStyle = 'rgba(255,90,140,0.5)'; c.lineWidth = 5; c.beginPath(); c.arc(px, py, pr + 4, 0.2, Math.PI - 0.2); c.stroke();
            S.cracks = [];
            for (let k = 0; k < 4; k++) { let x = 20 + k * 60 + r() * 30, y = 30 + r() * 80; const pts = [[x, y]]; for (let i = 0; i < 7; i++) { x += 5 + r() * 10; y += (r() - 0.5) * 16; pts.push([x, y]); } S.cracks.push(pts); GFX.strokePts(c, pts, 1.6, '#ff6aa8', 0.6); GFX.strokePts(c, pts, 0.5, '#ffffff', 0.9); }
          },
          glow(g, S, t) { if (S.cracks) S.cracks.forEach((pts, i) => GFX.strokePts(g, pts, 3, '#ff4a8a', 0.35 + Math.sin(t * 2.2 + i) * 0.2)); } },
        { p: 0.3,
          paint(c, S, r) {
            for (let i = 0; i < 9; i++) { const x = r() * W, y = 90 + r() * 90, s = 3 + r() * 8; c.fillStyle = '#1e0c22'; c.beginPath(); c.moveTo(x - s, y); c.lineTo(x - s * 0.4, y - s * 0.7); c.lineTo(x + s * 0.8, y - s * 0.5); c.lineTo(x + s, y + s * 0.3); c.lineTo(x, y + s * 0.8); c.fill(); }
            const o = { base: 246, minH: 30, maxH: 110, minW: 12, maxW: 30, col: '#2a1030', dark: '#1a0820', lit: '#4a1c46', win: ['#ff8a5a', '#ffb06a'], winP: 0.05, wx: 1, wy: 1.4, gx: 1.6, gy: 2 };
            let x = -6;
            while (x < W + 6) {
              const w = o.minW + r() * (o.maxW - o.minW), h = o.minH + r() * (o.maxH - o.minH), top = o.base - h;
              bldg(c, r, x, w, top, o.base, o);
              c.fillStyle = '#12041a'; c.beginPath(); c.moveTo(x - 1, top - 1); for (let k = 0; k <= 4; k++) c.lineTo(x + w * k / 4, top + (k % 2 ? 6 + r() * 8 : r() * 3)); c.lineTo(x + w + 1, top - 1); c.fill();
              x += w + r() * 6;
            }
            for (let i = 0; i < 5; i++) light(c, r() * W, 230 + r() * 10, 30 + r() * 20, '#ff6a2a', 0.3);
            haze(c, 130, 246, '#7a1a4a', 0, 0.45);
          } },
        { p: 0.62,
          paint(c, S, r) {
            for (const [x, w, h, tilt] of [[20, 40, 90, -0.06], [100, 30, 60, 0.04], [360, 46, 110, 0.07], [430, 36, 70, -0.04]]) {
              c.save(); c.translate(x + w / 2, 250); c.rotate(tilt);
              const g = c.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, '#3a1640'); g.addColorStop(0.3, '#1e0a24'); g.addColorStop(1, '#0e0412');
              c.fillStyle = g; c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(-w / 2, -h); for (let k = 1; k <= 5; k++) c.lineTo(-w / 2 + w * k / 5, -h + (k % 2 ? 10 + r() * 12 : r() * 4)); c.lineTo(w / 2, 0); c.fill();
              c.fillStyle = '#060208'; for (let yy = -h + 18; yy < -6; yy += 7) for (let xx = -w / 2 + 3; xx < w / 2 - 4; xx += 6) if (r() < 0.7) c.fillRect(xx, yy, 3, 3.5);
              c.restore();
            }
            ridge(c, r, 246, 14, ['#2a1228', '#14060e'], { step: 10, sharp: true });
            haze(c, 200, 250, '#ff4a6a', 0, 0.18);
          } },
      ],
      front(c, S, t) {
        const top = groundBase(c, S, '#c8a0c8', '#4a2a4a', '#1a0a1e', '#0e040e');
        const y = S.floor, r = U.seeded(9);
        S.fis = S.fis || [];
        if (!S.fis.length) for (let k = 0; k < 7; k++) { let x = 20 + k * 68 + r() * 20, yy = y + 2; const pts = [[x, yy]]; for (let i = 0; i < 5; i++) { x += (r() - 0.5) * 12; yy += 3 + r() * 4; pts.push([x, yy]); } S.fis.push(pts); }
        for (const pts of S.fis) { GFX.strokePts(c, pts, 1.6, '#12040e', 1); GFX.strokePts(c, pts, 0.6, '#ff6aa8', 0.9); }
        top();
        for (const p of S.plats) PLAT.rock(c, p);
        /* ash and embers drifting up */
        for (let i = 0; i < 26; i++) { const ex = ((i * 71.3 + Math.sin(t * 0.7 + i) * 20) % W + W) % W, ey = H - ((t * (10 + (i % 5) * 4) + i * 37) % 200); c.fillStyle = i % 3 ? 'rgba(60,40,60,0.6)' : '#ff8a5a'; c.fillRect(ex, ey, 0.8, 0.8); }
      },
      frontGlow(g, S, t) {
        if (S.fis) S.fis.forEach((pts, i) => GFX.strokePts(g, pts, 2.6, '#ff4a8a', 0.4 + Math.sin(t * 3 + i) * 0.2));
        for (let i = 0; i < 26; i += 3) { const ex = ((i * 71.3 + Math.sin(t * 0.7 + i) * 20) % W + W) % W, ey = H - ((t * (10 + (i % 5) * 4) + i * 37) % 200); GFX.dot(g, ex + 0.4, ey + 0.4, 2.4, '#ff8a3a', 0.6); }
        for (const p of S.plats) PLATGLOW.rock(g, p, t);
      } },

    /* ===== BATTLEWORLD: the patchwork world of the God Emperor ===== */
    { id: 'battleworld', name: 'BATTLEWORLD', music: 'boss', plat: 'gold', shine: 0.12, floor: 236, seed: 59, tint: '#ffe27a',
      plats: [{ x: 48, y: 174, w: 92 }, { x: 340, y: 174, w: 92 }, { x: 190, y: 124, w: 100 }],
      layers: [
        { p: 0.06,
          paint(c, S, r) {
            vgrad(c, 0, H, [[0, '#12061e'], [0.35, '#2a0c3a'], [0.6, '#521a48'], [0.8, '#8a2e44'], [1, '#c85a3a']]);
            c.globalAlpha = 0.16; c.fillStyle = '#3aff7a'; c.beginPath(); c.moveTo(-4, -4); c.lineTo(150, -4); c.lineTo(110, 250); c.lineTo(-4, 250); c.fill();
            c.fillStyle = '#ffaa3a'; c.beginPath(); c.moveTo(340, -4); c.lineTo(W + 4, -4); c.lineTo(W + 4, 250); c.lineTo(380, 250); c.fill();
            c.fillStyle = '#4a8aff'; c.beginPath(); c.moveTo(150, -4); c.lineTo(200, -4); c.lineTo(180, 250); c.lineTo(130, 250); c.fill(); c.globalAlpha = 1;
            stars(c, r, 90, 0, 120);
            for (const [x, y, rr, col] of [[70, 40, 16, '#c8a0ff'], [410, 30, 10, '#ffd0a0']]) { light(c, x, y, rr * 3, col, 0.2); const g = c.createRadialGradient(x - rr * 0.4, y - rr * 0.4, 1, x, y, rr); g.addColorStop(0, '#ffffff'); g.addColorStop(1, col); c.fillStyle = g; c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill(); }
          } },
        { p: 0.3,
          paint(c, S, r) {
            ridge(c, r, 210, 60, ['#3a1a3e', '#22102a'], { step: 20, rim: '#ff9a6a', rimA: 0.3 });
            /* a medieval town on the left, glass towers on the right: two domains side by side */
            for (let i = 0; i < 10; i++) { const x = 10 + i * 12 + r() * 6, h = 14 + r() * 24; c.fillStyle = '#1e0e22'; c.fillRect(x, 224 - h, 8, h); c.beginPath(); c.moveTo(x - 1, 224 - h); c.lineTo(x + 4, 214 - h); c.lineTo(x + 9, 224 - h); c.fill(); }
            for (let i = 0; i < 9; i++) { const x = 360 + i * 13 + r() * 4, h = 30 + r() * 60; const g = c.createLinearGradient(x, 0, x + 9, 0); g.addColorStop(0, '#5a6aa8'); g.addColorStop(1, '#1a1a40'); c.fillStyle = g; c.fillRect(x, 226 - h, 9, h); c.fillStyle = '#bfe4ff'; c.globalAlpha = 0.5; for (let yy = 230 - h; yy < 222; yy += 4) c.fillRect(x + 1.5, yy, 6, 0.6); c.globalAlpha = 1; }
            haze(c, 140, 246, '#a84a5a', 0, 0.45);
          } },
        { p: 0.62,
          paint(c, S, r) {
            /* the colossus of the God Emperor, robed and crowned, watching over the plaza */
            const cx = 240, base = 246;
            const robe = c.createLinearGradient(cx - 50, 0, cx + 50, 0); robe.addColorStop(0, '#3a1e3a'); robe.addColorStop(0.35, '#1c0c20'); robe.addColorStop(1, '#0c0410');
            c.fillStyle = robe;
            c.beginPath(); c.moveTo(cx - 56, base); c.lineTo(cx - 34, 110); c.quadraticCurveTo(cx - 30, 80, cx - 14, 74); c.lineTo(cx + 14, 74); c.quadraticCurveTo(cx + 30, 80, cx + 34, 110); c.lineTo(cx + 56, base); c.fill();
            c.beginPath(); c.moveTo(cx - 40, 82); c.quadraticCurveTo(cx - 52, 74, cx - 58, 92); c.lineTo(cx - 44, 104); c.fill(); c.beginPath(); c.moveTo(cx + 40, 82); c.quadraticCurveTo(cx + 52, 74, cx + 58, 92); c.lineTo(cx + 44, 104); c.fill();
            c.fillStyle = '#26122a'; c.beginPath(); c.arc(cx, 60, 15, 0, TAU); c.fill();
            c.fillStyle = '#c8962a'; c.beginPath(); c.moveTo(cx - 15, 52); for (let i = 0; i <= 6; i++) c.lineTo(cx - 15 + i * 5, i % 2 ? 34 : 46); c.lineTo(cx + 15, 52); c.fill();
            c.fillStyle = '#4a3a3a'; c.fillRect(cx - 9, 58, 18, 10);
            c.fillStyle = '#ffe27a'; c.fillRect(cx - 7, 60, 5, 1.6); c.fillRect(cx + 2, 60, 5, 1.6);
            c.strokeStyle = '#c8962a'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(cx - 14, 74); c.lineTo(cx, 96); c.lineTo(cx + 14, 74); c.stroke();
            light(c, cx, 60, 40, '#ffe27a', 0.22);
            for (const ox of [-150, -100, 100, 150]) { const x = cx + ox; const g = c.createLinearGradient(x - 5, 0, x + 5, 0); g.addColorStop(0, '#e8c070'); g.addColorStop(1, '#5a3a14'); c.fillStyle = g; c.fillRect(x - 5, 150, 10, 96); c.fillRect(x - 8, 146, 16, 5); c.beginPath(); c.moveTo(x - 6, 146); c.lineTo(x, 120 - Math.abs(ox) * 0.1); c.lineTo(x + 6, 146); c.fill(); light(c, x, 130, 14, '#ffe27a', 0.25); }
            ridge(c, r, 248, 12, ['#2a1426', '#120610'], { step: 14 });
            haze(c, 190, 250, '#ff8a5a', 0, 0.2);
          },
          glow(g, S, t) { const a = 0.55 + Math.sin(t * 2.6) * 0.25; GFX.hot(g, 235.5, 60.8, 4, '#ffe27a', a); GFX.hot(g, 244.5, 60.8, 4, '#ffe27a', a); } },
      ],
      front(c, S) {
        const top = groundBase(c, S, '#fffbe8', '#ece0c0', '#a89060', '#6a5432');
        tiles(c, S, '#c8962a', 0.8, 16, [6, 14, 25]);
        const g = c.createLinearGradient(0, S.floor, 0, S.floor + 14); g.addColorStop(0, 'rgba(255,240,200,0.35)'); g.addColorStop(1, 'rgba(255,240,200,0)'); c.fillStyle = g; c.fillRect(-4, S.floor, W + 8, 14);
        top();
        for (const p of S.plats) PLAT.gold(c, p);
      },
      frontGlow(g, S, t) { for (const p of S.plats) PLATGLOW.gold(g, p, t); GFX.dot(g, W / 2, S.floor + 6, 120, '#ffe9a0', 0.06); } },

    /* ===== HELICARRIER: the flight deck above a sea of clouds ===== */
    { id: 'carrier', name: 'HELICARRIER', music: 'battle', plat: 'steel', shine: 0.1, floor: 232, seed: 71, tint: '#bfe4ff',
      plats: [{ x: 76, y: 172, w: 84 }, { x: 320, y: 172, w: 84 }, { x: 200, y: 122, w: 80 }],
      layers: [
        { p: 0.06,
          paint(c, S, r) {
            vgrad(c, 0, H, [[0, '#1c4c9a'], [0.35, '#3a78c4'], [0.65, '#76aee2'], [0.85, '#b4d8f2'], [1, '#e8f4fc']]);
            light(c, 400, 40, 120, '#fff8e0', 0.45, 0.15); c.fillStyle = '#fffdf2'; c.beginPath(); c.arc(400, 40, 9, 0, TAU); c.fill();
            for (let i = 0; i < 8; i++) { c.globalAlpha = 0.25; c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(r() * W, 30 + r() * 60, 50 + r() * 60, 1.2 + r() * 2, -0.05, 0, TAU); c.fill(); }
            c.globalAlpha = 1;
          } },
        { p: 0.3,
          paint(c, S, r) {
            for (let i = 0; i < 26; i++) cloud(c, r, r() * (W + 80) - 40, 200 + r() * 30, 70 + r() * 90, 12 + r() * 12, '#ffffff', '#a8c4e0', 0.95);
            for (let i = 0; i < 14; i++) cloud(c, r, r() * (W + 80) - 40, 226 + r() * 20, 80 + r() * 90, 10 + r() * 10, '#e8f2fc', '#8aa8cc', 1);
            c.fillStyle = 'rgba(70,90,120,0.55)'; c.beginPath(); c.moveTo(60, 160); c.lineTo(120, 160); c.lineTo(126, 164); c.lineTo(54, 164); c.fill(); c.fillRect(100, 154, 6, 6);
            haze(c, 150, 250, '#dceaf8', 0, 0.35);
          },
          anim(c, S, t) {
            const r = U.seeded(4);
            for (let i = 0; i < 4; i++) { const x = ((r() * W + t * (6 + i * 3)) % (W + 160)) - 80; cloud(c, r, x, 150 + i * 14, 50 + i * 10, 5 + i, 'rgba(255,255,255,0.9)', 'rgba(200,220,240,0.6)', 0.7); }
          } },
        { p: 0.62,
          paint(c, S, r) {
            /* the island: control tower with antennas and dishes, and a lift-fan housing hanging past the deck edge */
            const tx = 360, g = c.createLinearGradient(tx, 0, tx + 70, 0); g.addColorStop(0, '#8a96a8'); g.addColorStop(0.3, '#5a6474'); g.addColorStop(1, '#2e3440');
            c.fillStyle = g; c.beginPath(); c.moveTo(tx, 240); c.lineTo(tx + 6, 130); c.lineTo(tx + 64, 130); c.lineTo(tx + 70, 240); c.fill();
            c.fillStyle = '#2a303a'; c.fillRect(tx + 14, 100, 42, 30); c.fillStyle = '#9ff0ff'; c.globalAlpha = 0.85; c.fillRect(tx + 16, 106, 38, 6); c.globalAlpha = 1;
            c.fillStyle = '#20242c'; c.fillRect(tx + 34, 66, 1.4, 34); c.fillRect(tx + 24, 78, 22, 1.2); c.fillRect(tx + 44, 86, 1, 14);
            c.strokeStyle = '#3a404c'; c.lineWidth = 1.6; c.beginPath(); c.arc(tx + 22, 96, 5, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
            c.fillStyle = '#ffd23a'; for (let y = 140; y < 236; y += 14) c.fillRect(tx + 12, y, 46, 1);
            c.fillStyle = '#c8d0dc'; c.globalAlpha = 0.6; for (let y = 146; y < 230; y += 7) for (let x = tx + 14; x < tx + 56; x += 6) if (r() < 0.5) c.fillRect(x, y, 3, 2); c.globalAlpha = 1;
            S.fan = { x: 120, y: 236 };
            const fg = c.createLinearGradient(0, 226, 0, 262); fg.addColorStop(0, '#6a7484'); fg.addColorStop(1, '#262c36');
            c.fillStyle = fg; GFX.rr(c, 70, 228, 100, 30, 6); c.fill();
            c.fillStyle = '#14181e'; c.beginPath(); c.ellipse(120, 236, 44, 6, 0, 0, TAU); c.fill();
            for (const jx of [190, 250]) { c.fillStyle = '#4a5260'; c.beginPath(); c.moveTo(jx, 236); c.lineTo(jx + 30, 236); c.lineTo(jx + 26, 232); c.lineTo(jx + 12, 231); c.lineTo(jx + 4, 228); c.lineTo(jx + 2, 232); c.closePath(); c.fill(); c.fillStyle = '#9ff0ff'; c.globalAlpha = 0.6; c.fillRect(jx + 18, 231.6, 5, 1); c.globalAlpha = 1; }
          },
          anim(c, S, t) {
            c.save(); c.translate(120, 236); c.scale(1, 0.14);
            c.fillStyle = 'rgba(160,170,190,0.35)';
            for (let i = 0; i < 6; i++) { const a = t * 18 + i * TAU / 6; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 42, a, a + 0.18); c.fill(); }
            c.restore();
          },
          glow(g, S, t) {
            GFX.dot(g, 120, 236, 30, '#9ff0ff', 0.25);
            if ((t * 1.3) % 1 < 0.5) { GFX.hot(g, 394.7, 66, 2.6, '#ff3a3a', 0.9); GFX.hot(g, 404.5, 86, 2, '#ff3a3a', 0.8); }
          } },
      ],
      front(c, S) {
        const top = groundBase(c, S, '#e0e8f0', '#6e7886', '#3a414c', '#20252c');
        tiles(c, S, '#2a3038', 0.6, 12, [7, 17, 28]);
        const y = S.floor;
        c.fillStyle = '#ffd23a'; for (let x = 0; x < W; x += 40) { c.beginPath(); c.moveTo(x, y + 9); c.lineTo(x + 20, y + 9); c.lineTo(x + 21, y + 11); c.lineTo(x - 1, y + 11); c.fill(); }
        c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(-4, y + 22, W + 8, 0.8); c.fillRect(-4, y + 24, W + 8, 0.4);
        top();
        for (let x = 12; x < W; x += 34) { c.fillStyle = '#20252c'; c.fillRect(x - 1.4, y - 0.8, 2.8, 1); }
        for (const p of S.plats) PLAT.steel(c, p);
      },
      frontGlow(g, S, t) { for (let x = 12; x < W; x += 34) { const on = Math.floor(t * 3 - x / 34) % 6 === 0; GFX.hot(g, x, S.floor - 0.6, on ? 5 : 2.2, on ? '#ffffff' : '#9ff0ff', on ? 0.9 : 0.4); } } },
    /* ===== THE LAMPLIT QUARTER: crooked canal houses, gas lamps and rain that has just stopped ===== */
    { id: 'quarter', name: 'LAMPLIT QUARTER', music: 'court', plat: 'iron', floor: 236, seed: 41, tint: '#ffb45a', shine: 0.3,
      plats: [{ x: 48, y: 178, w: 88 }, { x: 344, y: 178, w: 88 }, { x: 190, y: 128, w: 100 }],
      layers: [
        { p: 0.06,
          paint(c, S, r) {
            vgrad(c, 0, H, [[0, '#050a1c'], [0.35, '#0c1c38'], [0.62, '#17405a'], [0.82, '#3a6c74'], [1, '#c98a5a']]);
            stars(c, r, 120, 0, 120, ['#ffffff', '#bfe8ff', '#ffe2b0']);
            light(c, 118, 74, 130, '#ffe6b8', 0.3); const mg = c.createRadialGradient(108, 64, 4, 118, 74, 34); mg.addColorStop(0, '#fffaf0'); mg.addColorStop(1, '#e8cfa0'); c.fillStyle = mg; c.beginPath(); c.arc(118, 74, 30, 0, TAU); c.fill();
            c.fillStyle = 'rgba(170,130,90,0.28)'; for (const [dx, dy, q] of [[-9, -8, 6], [8, 3, 8], [-6, 12, 4], [13, -13, 3.4]]) { c.beginPath(); c.arc(118 + dx, 74 + dy, q, 0, TAU); c.fill(); }
            for (let i = 0; i < 8; i++) cloud(c, r, r() * W, 70 + r() * 90, 80 + r() * 80, 4 + r() * 6, 'rgba(120,170,190,0.5)', 'rgba(20,50,80,0.4)', 0.45);
          } },
        { p: 0.3,
          paint(c, S, r) {
            /* the far bank: steep roofs, a leaning clock tower, all of it in silhouette with a few lit windows */
            for (let x = -10; x < W + 10;) {
              const w = 20 + r() * 16, h = 60 + r() * 46, y = 244 - h; c.fillStyle = r() < 0.5 ? '#16304a' : '#122840'; c.fillRect(x, y, w, h);
              c.beginPath(); c.moveTo(x - 1.5, y); c.lineTo(x + w * (0.4 + r() * 0.2), y - 14 - r() * 16); c.lineTo(x + w + 1.5, y); c.fill(); c.fillRect(x + w * 0.7, y - 16, 3, 14);
              for (let i = 0; i < 6; i++) if (r() < 0.5) { c.globalAlpha = 0.75; c.fillStyle = r() < 0.7 ? '#ffc878' : '#ffe9bc'; GFX.rr(c, x + 3 + r() * (w - 9), y + 5 + r() * (h - 24), 2.4, 3.8, 1); c.fill(); c.globalAlpha = 1; } x += w - 1;
            }
            c.save(); c.translate(336, 244); c.rotate(0.05); c.fillStyle = '#0f2238'; c.fillRect(-15, -142, 30, 142); c.beginPath(); c.moveTo(-19, -142); c.lineTo(0, -188); c.lineTo(19, -142); c.fill(); c.fillRect(-19, -146, 38, 5);
            light(c, 0, -122, 30, '#ffd890', 0.45); c.fillStyle = '#ffeec4'; c.beginPath(); c.arc(0, -122, 9.5, 0, TAU); c.fill(); c.strokeStyle = '#0f2238'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(0, -122); c.lineTo(0, -129); c.moveTo(0, -122); c.lineTo(4.6, -119.6); c.stroke(); c.restore();
            haze(c, 140, 250, '#5a9a98', 0, 0.4);
          } },
        { p: 0.62,
          paint(c, S, r) {
            /* the near houses: crooked gables, shutters, shop signs */
            const cols = [['#3a5a68', '#1f3644'], ['#7a4a44', '#42262a'], ['#54506e', '#2a2840'], ['#4a6a58', '#26392f'], ['#8a6242', '#4a3224']]; let k = 0;
            for (const [x, w, h] of [[-14, 62, 142], [46, 50, 112], [94, 58, 132], [330, 54, 126], [382, 48, 108], [428, 66, 146]]) {
              const [a, b] = cols[k++ % cols.length], y = 240 - h, lean = (r() - 0.5) * 6, g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, a); g.addColorStop(1, b);
              c.fillStyle = g; c.beginPath(); c.moveTo(x, 242); c.lineTo(x + lean, y); c.lineTo(x + w * 0.24 + lean, y - 8); c.lineTo(x + w * 0.3 + lean, y - 20); c.quadraticCurveTo(x + w * 0.5 + lean, y - 34, x + w * 0.7 + lean, y - 20); c.lineTo(x + w * 0.76 + lean, y - 8); c.lineTo(x + w + lean, y); c.lineTo(x + w, 242); c.fill();
              c.strokeStyle = 'rgba(240,220,190,0.4)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(x + lean, y); c.lineTo(x + w + lean, y); c.stroke();
              for (let ry = y + 10; ry < 200; ry += 26) for (let i = 0; i < 3; i++) {
                const wx = x + lean * (1 - (ry - y) / h) + w * (0.12 + i * 0.29), ww = w * 0.17, lit = r() < 0.6;
                c.fillStyle = 'rgba(8,10,20,0.6)'; GFX.rr(c, wx - 1, ry - 1, ww + 2, 17, 2.5); c.fill(); c.fillStyle = lit ? '#ffcf82' : '#16283a'; GFX.rr(c, wx, ry, ww, 15, 2); c.fill();
                if (lit) light(c, wx + ww / 2, ry + 7, 14, '#ffb45a', 0.3); c.fillStyle = 'rgba(20,20,34,0.8)'; c.fillRect(wx + ww / 2 - 0.35, ry, 0.7, 15); c.fillRect(wx, ry + 6.6, ww, 0.7);
              }
              c.fillStyle = '#141828'; GFX.rr(c, x + w * 0.36, 210, w * 0.28, 32, 4); c.fill(); c.fillStyle = b; c.fillRect(x + 2, 204, w - 4, 3);
            }
            /* the canal bridge between the two rows */
            c.fillStyle = '#2c4250'; c.beginPath(); c.moveTo(146, 242); c.lineTo(146, 216); c.quadraticCurveTo(240, 180, 334, 216); c.lineTo(334, 242); c.quadraticCurveTo(240, 192, 146, 242); c.fill();
            c.strokeStyle = '#16242e'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i <= 12; i++) { const u = i / 12, bx = 146 + 188 * u, by = 216 - 36 * 2 * u * (1 - u); c.moveTo(bx, by); c.lineTo(bx, by - 11); } c.moveTo(146, 205); c.quadraticCurveTo(240, 169, 334, 205); c.stroke();
            haze(c, 176, 250, '#6aa8a0', 0, 0.3);
          },
          anim(c, S, t) { for (let i = 0; i < 4; i++) { const x = ((i * 151 + t * (5 + i)) % (W + 220)) - 110; c.globalAlpha = 0.09; c.fillStyle = '#cfeee8'; c.beginPath(); c.ellipse(x, 224 - i * 5, 90, 7, 0, 0, TAU); c.fill(); } c.globalAlpha = 1; } },
      ],
      front(c, S) {
        const y = S.floor, top = groundBase(c, S, '#8aa0b0', '#3a4a5c', '#141c2a', '#1a2434');
        c.save(); c.beginPath(); c.rect(-4, y, W + 8, H - y); c.clip(); c.strokeStyle = 'rgba(10,14,24,0.55)'; c.lineWidth = 0.5;
        for (let row = 0, ry = y + 3; ry < H + 4; row++) { const rh = 3.6 + row * 1.5, cw = 11 + row * 3; for (let x = -10 - (row % 2) * cw / 2; x < W + 10; x += cw) { c.beginPath(); c.ellipse(x + cw / 2, ry + rh / 2, cw * 0.47, rh * 0.46, 0, 0, TAU); c.fillStyle = (Math.floor(x * 7 + row * 13) % 3) ? 'rgba(120,150,170,0.09)' : 'rgba(160,190,200,0.16)'; c.fill(); c.stroke(); } ry += rh; }
        for (const lx of [22, 160, 320, 458]) { const g = c.createLinearGradient(0, y, 0, H); g.addColorStop(0, 'rgba(255,186,96,0.34)'); g.addColorStop(1, 'rgba(255,150,60,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(lx, y + 12, 15, 24, 0, 0, TAU); c.fill(); }
        c.restore(); top();
        for (const lx of [22, 160, 320, 458]) { c.fillStyle = '#0e1220'; c.fillRect(lx - 1.1, y - 62, 2.2, 62); c.fillRect(lx - 3, y - 4, 6, 4); c.fillRect(lx - 6, y - 56, 12, 1.2); c.beginPath(); c.moveTo(lx - 3, y - 62); c.lineTo(lx - 5, y - 74); c.lineTo(lx, y - 80); c.lineTo(lx + 5, y - 74); c.lineTo(lx + 3, y - 62); c.fill(); c.fillStyle = '#ffd890'; c.beginPath(); c.moveTo(lx - 2.2, y - 63); c.lineTo(lx - 3.8, y - 73); c.lineTo(lx + 3.8, y - 73); c.lineTo(lx + 2.2, y - 63); c.fill(); }
        for (const p of S.plats) PLAT.iron(c, p);
      },
      frontGlow(g, S, t) { for (const lx of [22, 160, 320, 458]) { const f = 0.9 + Math.sin(t * 9 + lx) * 0.05; GFX.hot(g, lx, S.floor - 68, 9 * f, '#ffc46a', 0.95); GFX.dot(g, lx, S.floor - 66, 52, '#ff9a3a', 0.24 * f); } for (const p of S.plats) PLATGLOW.iron(g, p, t); } },
  ];

  /* ---------------- caching and drawing ---------------- */
  const S = {};
  for (const s of list) { s.left = 4; s.right = W - 4; S[s.id] = s; }
  let live = null;            // the battle layers of one stage at the current resolution
  const flats = new Map();    // one flattened, half-resolution picture per stage for menus and previews

  function paintLayer(st, L, i, k, w, h) {
    const cv = U.canvas(w, h), c = cv.getContext('2d');
    c.setTransform(k, 0, 0, k, 0, 0); c.lineJoin = 'round'; c.lineCap = 'round';
    L.paint(c, st, U.seeded(st.seed * 31 + i * 7 + 1));
    return cv;
  }
  function layersOf(st) {
    const k = GFX.k;
    if (!live || live.id !== st.id || live.k !== k) {
      live = null;
      const w = Math.ceil(W * k), h = Math.ceil(H * k);
      live = { id: st.id, k, layers: st.layers.map((L, i) => ({ L, p: L.p, cv: paintLayer(st, L, i, k, w, h) })) };
    }
    return live.layers;
  }
  /* the stage seen through the camera: parallax layers, their animation, then the ground and platforms */
  function draw(ctx, st, cam, sx = 0, sy = 0, t = 0) {
    const k = GFX.k;
    for (const l of layersOf(st)) {
      const [z, tx, ty] = GFX.camOf(cam, l.p), ox = sx * l.p, oy = sy * l.p;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(l.cv, (tx + ox) * k, (ty + oy) * k, l.cv.width * z, l.cv.height * z);
      if (l.L.anim) { GFX.world(ctx, cam, ox, oy, l.p); l.L.anim(ctx, st, t); }
      if (l.L.glow) {
        // a layer's lights are added straight after it, so nearer layers and the fighters still cover them
        GFX.world(ctx, cam, ox, oy, l.p);
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.85;
        l.L.glow(ctx, st, t);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
    }
    GFX.world(ctx, cam, sx, sy, 1);
    st.front(ctx, st, t);
  }
  /* the ground's own lights, for the bloom layer */
  function glow(g, st, cam, sx = 0, sy = 0, t = 0) {
    const a = g.globalAlpha;
    if (st.frontGlow) { GFX.world(g, cam, sx, sy, 1, GFX.gk); g.globalAlpha = a; st.frontGlow(g, st, t); }
    g.globalAlpha = 1;
  }
  function flat(id) {
    const st = S[id] || S.nyc, fw = U.clamp(Math.round(GFX.w * 0.5), 480, 960);
    let cv = flats.get(st.id);
    if (!cv || cv.width !== fw) {
      const fh = Math.round(fw * H / W), kk = fw / W;
      cv = U.canvas(fw, fh); const c = cv.getContext('2d');
      st.layers.forEach((L, i) => c.drawImage(paintLayer(st, L, i, kk, fw, fh), 0, 0));
      c.setTransform(kk, 0, 0, kk, 0, 0); c.lineJoin = 'round'; c.lineCap = 'round';
      for (const L of st.layers) if (L.anim) L.anim(c, st, 3);
      st.front(c, st, 3);
      c.globalCompositeOperation = 'lighter';
      for (const L of st.layers) if (L.glow) L.glow(c, st, 3);
      if (st.frontGlow) st.frontGlow(c, st, 3);
      flats.set(st.id, cv);
    }
    return cv;
  }
  /* a slowly drifting picture of a stage behind the menus */
  function back(ctx, id, t = performance.now() / 1000) {
    const cv = flat(id), s = 1.08, ox = Math.sin(t * 0.09) * W * 0.03;
    GFX.screen(ctx);
    ctx.drawImage(cv, -W * (s - 1) / 2 + ox, -H * (s - 1) / 2, W * s, H * s);
    return (S[id] || S.nyc).floor * s - H * (s - 1) / 2;
  }
  let vig = null;
  function vignette(ctx) {
    if (!vig) {
      vig = U.canvas(320, 180); const c = vig.getContext('2d'), g = c.createRadialGradient(160, 92, 30, 160, 90, 196);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.62, 'rgba(0,0,0,0.06)'); g.addColorStop(1, 'rgba(0,0,0,0.5)');
      c.fillStyle = g; c.fillRect(0, 0, 320, 180);
    }
    ctx.drawImage(vig, 0, 0, W, H);
  }
  Object.assign(S, { list, draw, glow, flat, back, vignette, PLAT });
  return S;
})();
