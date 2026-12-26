/* gfx.js — the HD drawing pipeline. The screen canvas runs at device resolution while the game keeps thinking in a
   480 x 270 world; a camera maps one to the other (zoom, follow, parallax). Everything that gives off light draws
   into a second, half-size "light" layer that is added on top with a cheap bloom (blurred copies made by
   halving it again and again). Also small shared helpers: rounded boxes, glow sprites, lightning. */
'use strict';

const GFX = (() => {
  const Q = {
    high: { cap: 1920, gs: 0.5, bloom: 3 },
    medium: { cap: 1366, gs: 0.5, bloom: 2 },
    low: { cap: 1024, gs: 0.5, bloom: 0 },
  };
  let view = null, ctx = null, k = 1, bw = W, bh = H, quality = 'high';
  let gl = null, g = null, gk = 0.5, used = false;
  const oct = [];
  const mk = (w, h) => { const c = U.canvas(Math.max(2, Math.ceil(w)), Math.max(2, Math.ceil(h))); return { c, x: c.getContext('2d') }; };

  function init(cv) { view = cv; ctx = cv.getContext('2d'); return ctx; }
  /* size the backing store for a CSS size, capped by the quality level */
  function resize(cssW, cssH) {
    const q = Q[quality], dpr = Math.min(3, window.devicePixelRatio || 1);
    let w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
    if (w > q.cap) { h = Math.round(h * q.cap / w); w = q.cap; }
    if (w < W) { h = Math.round(h * W / w); w = W; }
    view.width = w; view.height = h; bw = w; bh = h; k = w / W;
    const L = mk(w * q.gs, h * q.gs); gl = L.c; g = L.x; gk = gl.width / W;
    oct.length = 0;
    let cw = gl.width, ch = gl.height;
    for (let i = 0; i < 4; i++) { cw = Math.max(2, Math.ceil(cw / 2)); ch = Math.max(2, Math.ceil(ch / 2)); oct.push(mk(cw, ch)); }
  }

  /* camera: world point X lands on screen at (X - p*vx) * zp, where zp = 1 + p*(z - 1). p = 1 is the play field,
     smaller p are far-away layers that move and zoom less. Any p in 0..1 still covers the whole screen. */
  function camOf(cam, p) {
    const z = cam ? cam.z : 1, zp = 1 + p * (z - 1);
    const vx = cam ? cam.x - W / (2 * z) : 0, vy = cam ? cam.y - H / (2 * z) : 0;
    return [zp, -p * vx * zp, -p * vy * zp];
  }
  function world(c, cam, sx = 0, sy = 0, p = 1, kk = k) { const [z, tx, ty] = camOf(cam, p); c.setTransform(kk * z, 0, 0, kk * z, (tx + sx) * kk, (ty + sy) * kk); }
  function screen(c = ctx, kk = k) { c.setTransform(kk, 0, 0, kk, 0, 0); }
  /* screen units of a world point (for things drawn over the camera, like ultimate banners) */
  function toScreen(cam, x, y) { const [z, tx, ty] = camOf(cam, 1); return [x * z + tx, y * z + ty]; }

  /* start the light layer for this frame: world space when a camera is given, screen space for null */
  function light(cam, sx = 0, sy = 0) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.clearRect(0, 0, gl.width, gl.height);
    if (cam === null) screen(g, gk); else world(g, cam, sx, sy, 1, gk);
    g.globalCompositeOperation = 'lighter'; used = true;
    return g;
  }
  /* add the light layer (and its blurred copies) onto the screen */
  function bloom(c = ctx, amt = 1) {
    if (!used) return; used = false;
    const q = Q[quality], gk = typeof Game !== 'undefined' && Game.settings ? Game.settings.glow ?? 1 : 1;
    amt *= gk;
    if (q.bloom) {
      let src = gl;
      for (const o of oct) { o.x.globalCompositeOperation = 'copy'; o.x.imageSmoothingEnabled = true; o.x.drawImage(src, 0, 0, o.c.width, o.c.height); src = o.c; }
      /* fold the blurred copies back into the half-size light layer, so the screen only takes one full-size blend */
      const lw = gl.width, lh = gl.height;
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = true;
      if (q.bloom >= 3) { g.globalAlpha = Math.min(1, 0.4 * amt); g.drawImage(oct[0].c, 0, 0, lw, lh); }
      g.globalAlpha = Math.min(1, 0.46 * amt); g.drawImage(oct[2].c, 0, 0, lw, lh);
      g.globalAlpha = Math.min(1, 0.4 * amt); g.drawImage(oct[3].c, 0, 0, lw, lh);
      g.globalAlpha = 1;
    }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'lighter'; c.imageSmoothingEnabled = true;
    c.globalAlpha = Math.min(1, gk); if (gk > 0) c.drawImage(gl, 0, 0, bw, bh);
    c.restore();
  }

  /* ---------- helpers ---------- */
  function rr(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  /* glow sprites: a soft round light of a colour, and a "hot" one with a white core */
  const dots = new Map();
  function dotImg(col, hot) {
    const key = col + (hot ? '*' : '');
    let c = dots.get(key);
    if (!c) {
      c = U.canvas(64, 64); const x = c.getContext('2d'), [r, gg, b] = U.rgb(col), rgb = r + ',' + gg + ',' + b;
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      if (hot) { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(' + rgb + ',0.95)'); gr.addColorStop(0.45, 'rgba(' + rgb + ',0.32)'); }
      else { gr.addColorStop(0, 'rgba(' + rgb + ',1)'); gr.addColorStop(0.3, 'rgba(' + rgb + ',0.5)'); gr.addColorStop(0.65, 'rgba(' + rgb + ',0.14)'); }
      gr.addColorStop(1, 'rgba(' + rgb + ',0)');
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64); dots.set(key, c);
    }
    return c;
  }
  function dot(c, x, y, r, col, a = 1, hot = false) {
    if (a <= 0.003 || r <= 0) return;
    const pa = c.globalAlpha; c.globalAlpha = pa * Math.min(1, a);
    c.drawImage(dotImg(col, hot), x - r, y - r, r * 2, r * 2);
    c.globalAlpha = pa;
  }
  const hot = (c, x, y, r, col, a = 1) => dot(c, x, y, r, col, a, true);
  function ring(c, x, y, r, w, col, a = 1) {
    if (a <= 0 || r <= 0) return;
    c.save(); c.globalAlpha *= a; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); c.restore();
  }
  /* a lightning bolt from (x0, y0) to (x1, y1): jagged midpoint displacement with a few branches */
  function boltPts(x0, y0, x1, y1, rough, rnd, depth = 5) {
    let pts = [[x0, y0], [x1, y1]];
    let amp = Math.hypot(x1 - x0, y1 - y0) * rough;
    for (let d = 0; d < depth; d++) {
      const n = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, o = (rnd() - 0.5) * amp;
        n.push([(a[0] + b[0]) / 2 - dy / l * o, (a[1] + b[1]) / 2 + dx / l * o], b);
      }
      pts = n; amp *= 0.55;
    }
    return pts;
  }
  function strokePts(c, pts, w, col, a = 1) {
    c.save(); c.globalAlpha *= a; c.strokeStyle = col; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.stroke(); c.restore();
  }
  /* draw a bolt into the light layer (gc) with an optional crisp white core on the screen (mc) */
  function bolt(gc, mc, x0, y0, x1, y1, col, o = {}) {
    const rnd = U.seeded(o.seed || 1), w = o.w || 1, a = o.a ?? 1;
    const pts = boltPts(x0, y0, x1, y1, o.rough || 0.22, rnd, o.depth || 5);
    strokePts(gc, pts, w * 5, col, a * 0.45); strokePts(gc, pts, w * 2.2, col, a); strokePts(gc, pts, w * 0.9, '#ffffff', a);
    if (mc) { mc.save(); mc.globalCompositeOperation = 'lighter'; strokePts(mc, pts, w * 0.6, '#ffffff', a * 0.9); mc.restore(); }
    const br = o.branches ?? 2;
    for (let i = 0; i < br; i++) {
      const p = pts[Math.floor(rnd() * (pts.length - 2)) + 1], ang = Math.atan2(y1 - y0, x1 - x0) + (rnd() - 0.5) * 1.8, len = Math.hypot(x1 - x0, y1 - y0) * (0.15 + rnd() * 0.25);
      const q = boltPts(p[0], p[1], p[0] + Math.cos(ang) * len, p[1] + Math.sin(ang) * len, 0.3, rnd, 3);
      strokePts(gc, q, w * 1.4, col, a * 0.8); strokePts(gc, q, w * 0.5, '#ffffff', a * 0.8);
    }
    return pts;
  }
  /* a star-shaped flash (anime impact) */
  function starburst(c, x, y, r0, r1, n, rot, col, a = 1) {
    c.save(); c.globalAlpha *= a; c.fillStyle = col; c.beginPath();
    for (let i = 0; i < n * 2; i++) { const ang = rot + i * Math.PI / n, r = i % 2 ? r0 : r1 * (0.7 + ((i * 37) % 10) / 30); c.lineTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r); }
    c.closePath(); c.fill(); c.restore();
  }
  function setQuality(qv) { if (Q[qv]) quality = qv; }

  return {
    init, resize, world, screen, toScreen, light, bloom, camOf, rr, dot, hot, ring, bolt, boltPts, strokePts, starburst, setQuality,
    get k() { return k; }, get g() { return g; }, get gk() { return gk; }, get ctx() { return ctx; }, get quality() { return quality; },
    get w() { return bw; }, get h() { return bh; }, Q,
  };
})();
