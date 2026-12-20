/* sprites.js — every fighter is drawn by code: a jointed pixel skeleton (poses as joint angles) dressed with a
   character's colours, head, emblem, cape and weapon, then outlined. Frames are cached per character, pose and frame. */
'use strict';

const SPR = (() => {
  const OUT = '#0d0a16';
  const BUILD = {
    slim:   { hip: 12, torso: 9, thigh: 6, shin: 6, ua: 5, fa: 5, tw: [7, 5], aw: 2, lw: 3, hw: 6, hh: 6, cw: 52, ch: 52, oy: 47 },
    normal: { hip: 12, torso: 9, thigh: 6, shin: 6, ua: 5, fa: 5, tw: [8, 6], aw: 3, lw: 3, hw: 6, hh: 6, cw: 52, ch: 52, oy: 47 },
    big:    { hip: 15, torso: 12, thigh: 8, shin: 7, ua: 7, fa: 7, tw: [13, 10], aw: 5, lw: 5, hw: 8, hh: 7, cw: 76, ch: 68, oy: 64 },
  };

  /* ---------- poses: angles in degrees from straight down, + = toward the facing direction ---------- */
  const P = o => Object.assign({ lean: 0, aF: [30, 80], aB: [20, 90], lF: [14, 14], lB: [-14, 12], gr: true, cape: 8 }, o);
  const POSE = {
    idle: [P({ aF: [35, 85], aB: [25, 95], lF: [14, 14], lB: [-14, 12] }), P({ aF: [32, 92], aB: [22, 100], lF: [15, 22], lB: [-15, 20], cape: 4 })],
    run: [
      P({ lean: 2, lF: [35, 10], lB: [-35, 40], aF: [-35, 80], aB: [45, 80], cape: 45 }),
      P({ lean: 2, lF: [18, 25], lB: [-25, 75], aF: [-15, 80], aB: [30, 80], cape: 50 }),
      P({ lean: 2, lF: [-5, 30], lB: [25, 95], aF: [10, 80], aB: [5, 80], cape: 45 }),
      P({ lean: 2, lF: [-35, 40], lB: [35, 10], aF: [45, 80], aB: [-35, 80], cape: 45 }),
      P({ lean: 2, lF: [-25, 75], lB: [18, 25], aF: [30, 80], aB: [-15, 80], cape: 50 }),
      P({ lean: 2, lF: [25, 95], lB: [-5, 30], aF: [5, 80], aB: [10, 80], cape: 45 }),
    ],
    jump: [P({ gr: false, lF: [70, 100], lB: [-15, 40], aF: [140, 30], aB: [-40, 50], cape: 25 })],
    fall: [P({ gr: false, lF: [25, 40], lB: [-20, 20], aF: [110, 20], aB: [-70, 30], cape: 150 })],
    fly: [P({ gr: false, lean: 3, lF: [-40, 10], lB: [-55, 15], aF: [85, 5], aB: [-50, 20], cape: 75 })],
    jab: [P({ lean: -1, aF: [30, 120], aB: [30, 100], lF: [25, 15], lB: [-25, 10] }), P({ lean: 2, aF: [88, 5], aB: [20, 100], lF: [28, 10], lB: [-28, 10], cape: 20 })],
    cross: [P({ lean: -1, aB: [-20, 110], aF: [40, 100], lF: [25, 15], lB: [-25, 10] }), P({ lean: 3, aB: [88, 5], aF: [20, 110], lF: [30, 10], lB: [-30, 15], cape: 25 })],
    kick: [P({ lean: -1, lF: [60, 100], lB: [-5, 10], aF: [40, 80], aB: [-30, 60] }), P({ lean: -2, lF: [95, 5], lB: [-10, 5], aF: [30, 70], aB: [-50, 50], cape: 20 })],
    upper: [P({ aF: [20, 130], aB: [30, 90], lF: [25, 45], lB: [-25, 35] }), P({ gr: false, aF: [172, 5], aB: [-20, 60], lF: [10, 60], lB: [-15, 20], cape: 160 })],
    airk: [P({ gr: false, lF: [50, 90], lB: [-20, 40], aF: [100, 40], aB: [-60, 40], cape: 60 }), P({ gr: false, lF: [65, 5], lB: [-25, 60], aF: [120, 20], aB: [-80, 30], cape: 70 })],
    cast: [P({ lean: -1, aF: [20, 110], aB: [30, 100], lF: [22, 12], lB: [-22, 10] }), P({ lean: 2, aF: [90, 0], aB: [60, 40], lF: [26, 10], lB: [-26, 10], cape: 25 })],
    beam: [P({ lean: -1, aF: [60, 60], aB: [55, 60], lF: [25, 15], lB: [-30, 15] }), P({ lean: 2, aF: [90, 0], aB: [86, 0], lF: [30, 10], lB: [-32, 12], cape: 35 })],
    throw: [P({ lean: -2, aF: [-80, 40], aB: [40, 80], lF: [28, 15], lB: [-28, 12] }), P({ lean: 3, aF: [100, 5], aB: [-30, 60], lF: [32, 10], lB: [-30, 10], cape: 30 })],
    slam: [P({ gr: false, aF: [175, 10], aB: [170, 10], lF: [40, 70], lB: [-20, 60], cape: 140 }), P({ lean: 2, aF: [60, 10], aB: [55, 10], lF: [35, 70], lB: [-35, 70] })],
    dash: [P({ lean: 4, aF: [90, 0], aB: [-70, 20], lF: [45, 30], lB: [-60, 30], cape: 80 })],
    guard: [P({ lean: -1, aF: [60, 140], aB: [55, 135], lF: [25, 30], lB: [-25, 30] })],
    hurt: [P({ lean: -3, aF: [-35, 30], aB: [-55, 30], lF: [20, 5], lB: [-15, 5], cape: 30 })],
    down: [P({ gr: false, aF: [150, 10], aB: [-40, 20], lF: [8, 0], lB: [-6, 0], cape: 0 })],
    victory: [P({ aF: [178, 0], aB: [25, 80], lF: [15, 5], lB: [-15, 5] }), P({ aF: [176, 0], aB: [25, 85], lF: [15, 12], lB: [-15, 10] })],
    power: [P({ aF: [125, 10], aB: [-125, 10], lF: [25, 5], lB: [-25, 5], cape: 60 })],
  };

  /* ---------- pixel grid ---------- */
  let G = null, OX = 0, OY = 0;
  const grid = (w, h) => ({ w, h, c: new Array(w * h).fill(null) });
  function px(x, y, col) {
    if (!col) return;
    x = Math.round(x + OX); y = Math.round(y + OY);
    if (x >= 0 && y >= 0 && x < G.w && y < G.h) G.c[y * G.w + x] = col;
  }
  function rect(x, y, w, h, col) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, col); }
  function brush(x, y, w, col) { const s = -Math.floor(w / 2), cx = Math.round(x), cy = Math.round(y); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) px(cx + s + i, cy + s + j, col); }
  function line(x0, y0, x1, y1, w, col) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2));
    for (let i = 0; i <= n; i++) brush(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, w, col);
  }
  function disc(cx, cy, r, col) { for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) for (let x = -Math.ceil(r); x <= Math.ceil(r); x++) if (x * x + y * y <= r * r + 0.3) px(cx + x, cy + y, col); }
  function poly(pts, col) {
    let y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) px(x, y, col);
    }
  }
  const D2R = Math.PI / 180, dir = a => [Math.sin(a * D2R), Math.cos(a * D2R)];
  const dk = c => (c ? U.shade(c, -0.3) : c);

  /* ---------- heads: (x, y) is the top-left of the head box, facing right ---------- */
  function hairCap(x, y, w, h, L, style) {
    const hc = L.hair, hd = dk(L.hair);
    if (style === 'bald') return;
    rect(x, y, w, 1, hc); rect(x, y + 1, w - 1, 1, hc); rect(x, y + 2, 2, 1, hc);
    if (style === 'long') { rect(x - 1, y + 1, 2, h + 3, hd); rect(x, y + 2, 1, h + 1, hc); }
    if (style === 'mid') { rect(x - 1, y + 1, 2, h + 1, hd); }
    if (style === 'spiky') { for (let i = 0; i < w; i += 2) px(x + i, y - 1, hc); px(x - 1, y, hc); }
    if (style === 'temples') { px(x, y + 2, '#c8c8d0'); px(x, y + 3, '#c8c8d0'); }
    if (style === 'messy') { px(x + 1, y - 1, hc); px(x + 3, y - 1, hc); px(x - 1, y + 1, hc); rect(x, y + 3, 1, 1, hc); }
  }
  function face(x, y, w, h, L) {
    rect(x, y, w, h, L.skin); rect(x, y + h - 1, 1, 1, null);
    px(x + w - 2, y + 3, L.eye || '#1a1422');
    px(x + w - 1, y + h - 2, dk(L.skin));
  }
  const HEAD = {
    face(x, y, w, h, L) { face(x, y, w, h, L); hairCap(x, y, w, h, L, L.hairStyle || 'short'); if (L.beard) { rect(x + 2, y + h - 2, w - 2, 2, L.beard); px(x + w - 2, y + 3, L.eye || '#1a1422'); } if (L.goatee) px(x + w - 2, y + h - 1, L.goatee); },
    mask(x, y, w, h, L) {
      rect(x, y, w, h, L.mask);
      if (L.lowerFace) { rect(x + 2, y + h - 2, w - 2, 2, L.skin); px(x + w - 1, y + h - 1, dk(L.skin)); }
      const ex = x + w - 3; rect(ex, y + 2, 2, L.bigEyes ? 2 : 1, L.eyes || '#fff');
      if (L.ears) { px(x + 1, y - 1, L.mask); px(x + w - 2, y - 1, L.mask); }
      if (L.fins) { px(x, y - 1, L.fins); px(x, y - 2, L.fins); px(x + 1, y - 1, L.fins); px(x + w - 3, y - 1, L.fins); px(x + w - 3, y - 2, L.fins); }
      if (L.letter) px(x + w - 3, y, L.letter);
      if (L.wing) { px(x + 1, y + 2, L.wing); px(x, y + 1, L.wing); }
      if (L.webs) { px(x + 2, y + 1, dk(L.mask)); px(x + 1, y + 3, dk(L.mask)); px(x + 3, y + 4, dk(L.mask)); }
    },
    helm(x, y, w, h, L) {
      rect(x, y, w, h, L.mask); rect(x + Math.floor(w / 2), y + 1, Math.ceil(w / 2), h - 1, L.plate);
      rect(x + w - 3, y + 2, 3, 1, L.eyes || '#e8fbff'); px(x + w - 1, y + h - 2, dk(L.plate));
    },
    doom(x, y, w, h, L) {
      rect(x - 1, y - 1, w + 1, h + 2, L.hood); rect(x - 1, y + h + 1, 2, 2, L.hood);
      rect(x + 1, y + 1, w - 1, h - 1, L.mask); rect(x + w - 3, y + 2, 2, 1, L.eyes || '#14101c'); rect(x + w - 2, y + h - 2, 2, 1, dk(L.mask));
      px(x + w - 1, y + h - 1, dk(L.mask)); if (L.crown) { px(x + 1, y - 2, L.crown); px(x + 3, y - 3, L.crown); px(x + 5, y - 2, L.crown); }
    },
    robot(x, y, w, h, L) {
      rect(x, y + 1, w, h - 1, L.mask); rect(x + 1, y, w - 2, 1, L.mask); px(x + 2, y - 1, L.mask);
      rect(x + w - 3, y + 2, 2, 1, L.eyes); rect(x + w - 3, y + h - 2, 3, 1, L.eyes); px(x + w - 1, y + 3, dk(L.mask));
    },
    titan(x, y, w, h, L) {
      rect(x, y, w, h + 1, L.skin); rect(x, y, w, 1, dk(L.skin)); px(x + w - 2, y + 3, L.eye || '#101018');
      for (let i = 0; i < 3; i++) px(x + w - 3 + i, y + h - 1 + (i % 2), dk(L.skin)); px(x + w - 4, y + h, dk(L.skin));
      if (L.helmet) { rect(x, y - 1, w - 1, 3, L.helmet); rect(x - 1, y, 2, h - 1, L.helmet); }
    },
    rock(x, y, w, h, L) {
      rect(x, y, w, h, L.skin); rect(x + 1, y + 2, w - 1, 1, dk(L.skin)); px(x + w - 2, y + 3, L.eye || '#3a7bd5');
      px(x + 1, y + 1, U.shade(L.skin, 0.25)); px(x + 3, y + 4, dk(L.skin)); px(x + 2, y + h - 1, dk(L.skin));
    },
    flame(x, y, w, h, L) {
      rect(x, y, w, h, L.skin); for (let i = 0; i < w; i++) px(x + i, y - 1 - (i % 2), i % 3 ? '#ffe066' : '#fff6c2');
      px(x + 1, y - 2, '#ff9b2f'); px(x - 1, y + 1, '#ff9b2f'); px(x + w - 2, y + 3, '#7a2a00');
    },
    horns(x, y, w, h, L) {
      face(x, y, w, h, L); hairCap(x, y, w, h, L, 'long');
      rect(x, y, w, 1, L.helmet); rect(x + w - 2, y + 1, 2, 1, L.helmet);
      px(x + w - 2, y - 1, L.helmet); px(x + w - 1, y - 2, L.helmet); px(x + w, y - 3, L.helmet); px(x + w + 1, y - 4, L.helmet);
      px(x + 1, y - 1, L.helmet); px(x + 1, y - 2, L.helmet); px(x + 2, y - 3, L.helmet); px(x + 3, y - 4, L.helmet);
    },
    magneto(x, y, w, h, L) {
      face(x, y, w, h, L); rect(x, y - 1, w, 3, L.helmet); rect(x - 1, y, 2, h, L.helmet); rect(x, y + 2, 2, 3, L.helmet2);
      rect(x + w - 1, y + 2, 1, 2, L.skin); px(x + w - 2, y + 3, L.eye || '#1a1422');
    },
    kang(x, y, w, h, L) {
      rect(x, y, w, h, L.mask); rect(x, y - 1, w - 1, 2, L.helmet); rect(x - 1, y, 2, h, L.helmet); px(x - 2, y + 1, L.fins); px(x - 2, y + 2, L.fins); px(x - 1, y - 1, L.fins);
      px(x + w - 2, y + 3, L.eyes || '#fff');
    },
    hela(x, y, w, h, L) {
      face(x, y, w, h, L); rect(x, y, w, 2, L.hair); rect(x - 1, y + 1, 2, h + 3, L.hair);
      const c = L.crown; for (let i = 0; i < 4; i++) { px(x + i * 2, y - 1, c); px(x + i * 2 - 1, y - 2 - i % 2, c); px(x + i * 2 - 2, y - 3 - (i % 2) * 2, c); }
    },
    tiara(x, y, w, h, L) {
      face(x, y, w, h, L); hairCap(x, y, w, h, L, 'long'); px(x + w - 2, y + 1, L.crown); px(x + w - 1, y + 1, L.crown); px(x + w - 2, y, L.crown); px(x + w - 2, y - 1, L.crown);
    },
    hulk(x, y, w, h, L) {
      face(x, y, w, h, L); hairCap(x, y, w, h, L, 'messy'); rect(x + w - 3, y + 2, 3, 1, dk(L.skin)); px(x + w - 2, y + 3, L.eye || '#1a1422');
    },
  };

  /* chest emblems at (x, y), the front of the chest */
  const EMB = {
    star: (x, y, c) => { px(x, y, c); px(x - 1, y, c); px(x + 1, y, c); px(x, y - 1, c); px(x - 1, y + 1, c); px(x + 1, y + 1, c); },
    spider: (x, y, c) => { px(x, y, c); px(x, y + 1, c); px(x - 1, y - 1, c); px(x + 1, y - 1, c); px(x - 1, y + 2, c); px(x + 1, y + 2, c); },
    arc: (x, y, c) => { rect(x - 1, y, 2, 2, '#e9fdff'); px(x - 2, y, c); px(x + 1, y + 1, c); px(x, y - 1, c); px(x - 1, y + 2, c); },
    four: (x, y, c) => { rect(x - 1, y - 1, 3, 3, '#f4f4f4'); px(x, y, c); },
    burst: (x, y, c) => { px(x, y, c); px(x - 1, y, c); px(x + 1, y, c); px(x, y - 1, c); px(x, y + 1, c); px(x - 1, y - 1, '#ffe9a0'); px(x + 1, y + 1, '#ffe9a0'); },
    amulet: (x, y, c) => { rect(x - 1, y, 2, 2, c); px(x, y, '#5dff9a'); },
    core: (x, y, c) => { rect(x - 1, y, 2, 2, c); px(x - 1, y, '#ffd0c8'); },
    discs: (x, y, c) => { px(x - 2, y, c); px(x, y, c); px(x - 2, y + 2, c); px(x, y + 2, c); },
    ring: (x, y, c) => { px(x, y, c); px(x - 1, y + 1, c); px(x + 1, y + 1, c); px(x, y + 2, c); },
    v: (x, y, c) => { px(x - 2, y - 1, c); px(x - 1, y, c); px(x, y + 1, c); px(x + 1, y, c); },
  };

  /* ---------- one frame ---------- */
  function draw(def, pose, opt) {
    const L = def.look, b = BUILD[def.build || 'normal'];
    G = grid(b.cw, b.ch); OX = b.cw / 2; OY = b.oy;
    const lean = pose.lean || 0;
    let hipY = -b.hip;
    const leg = (hx, a) => { const d1 = dir(a[0]), k = [hx + d1[0] * b.thigh, hipY + d1[1] * b.thigh], d2 = dir(a[0] - a[1]); return { h: [hx, hipY], k, f: [k[0] + d2[0] * b.shin, k[1] + d2[1] * b.shin], a2: a[0] - a[1] }; };
    let LF = leg(1, pose.lF), LB = leg(-1, pose.lB);
    if (pose.gr) {
      const drop = -Math.max(LF.f[1], LB.f[1]);
      hipY += drop; LF = leg(1, pose.lF); LB = leg(-1, pose.lB);
    }
    const shY = hipY - b.torso, shX = lean;
    const arm = (sx, a) => { const d1 = dir(a[0]), e = [sx + d1[0] * b.ua, shY + 1 + d1[1] * b.ua], d2 = dir(a[0] + a[1]); return { s: [sx, shY + 1], e, hnd: [e[0] + d2[0] * b.fa, e[1] + d2[1] * b.fa], a2: a[0] + a[1] }; };
    const AF = arm(shX + 1, pose.aF), AB = arm(shX - 1, pose.aB);
    const hw = b.hw, hh = b.hh, hx = Math.round(shX - hw / 2 + 1), hy = Math.round(shY - hh - 1);

    // cape, behind everything
    if (L.cape) {
      const len = b.torso + b.thigh + 3 + (L.capeLen || 0), a = (pose.cape || 0) + (L.capeStiff ? 0 : 0);
      const d = dir(-a), cx = shX - 2, cy = shY;
      const bx = cx + d[0] * len, by = cy + d[1] * len, pw = (L.capeW || 7) / 2, nx = d[1], ny = -d[0];
      poly([[cx + 2, cy - 1], [cx - 2, cy - 1], [bx - nx * pw, by - ny * pw], [bx + nx * pw, by + ny * pw]], L.cape);
      line(cx - 1, cy, bx - nx * (pw - 1), by - ny * (pw - 1), 1, dk(L.cape));
    }
    if (L.wings) { poly([[shX - 1, shY], [shX - 14, shY - 8], [shX - 15, shY + 2], [shX - 3, shY + 6]], L.wings); line(shX - 3, shY + 1, shX - 13, shY - 5, 1, dk(L.wings)); }
    if (L.hairStyle === 'long' || L.longHair) rect(hx - 1, hy + 2, 2, hh + 3, dk(L.hair));

    // back limbs (shaded)
    const limb = (A, w, c1, c2, c3) => { line(A.s[0], A.s[1], A.e[0], A.e[1], w, c1); line(A.e[0], A.e[1], A.hnd[0], A.hnd[1], w, c2); brush(A.hnd[0], A.hnd[1], w, c3); };
    const legDraw = (Lg, sh) => {
      const c = k => (sh ? dk(L[k]) : L[k]);
      line(Lg.h[0], Lg.h[1], Lg.k[0], Lg.k[1], b.lw, c('thigh'));
      line(Lg.k[0], Lg.k[1], Lg.f[0], Lg.f[1], b.lw, c('shin'));
      const t = 0.45, bx0 = Lg.k[0] + (Lg.f[0] - Lg.k[0]) * t, by0 = Lg.k[1] + (Lg.f[1] - Lg.k[1]) * t;
      line(bx0, by0, Lg.f[0], Lg.f[1], b.lw, c('boot'));
      const fd = dir(Lg.a2 + 90); line(Lg.f[0], Lg.f[1], Lg.f[0] + fd[0] * (b.lw - 1), Lg.f[1] + fd[1] * (b.lw - 1), Math.max(2, b.lw - 1), c('boot'));
    };
    limb(AB, b.aw, dk(L.ua), dk(L.fa), dk(L.glove));
    legDraw(LB, true);

    // torso
    const tH = b.torso + 1;
    for (let r = 0; r < tH; r++) {
      const t = r / (tH - 1), cx = shX + (0 - shX) * t, w = Math.round(b.tw[0] + (b.tw[1] - b.tw[0]) * t), x0 = Math.round(cx - w / 2 + 0.5), y = shY + r;
      let col = r < tH * 0.55 ? L.torso : (L.torso2 || L.torso);
      if (L.pattern === 'stripes' && r >= tH * 0.55) col = (r % 2) ? L.stripe : L.torso2;
      for (let i = 0; i < w; i++) {
        let c = col;
        if (i === 0) c = dk(col);
        if (L.sides && (i <= 1)) c = L.sides;
        if (L.pattern === 'rock' && (i + r) % 3 === 0) c = dk(col);
        if (L.pattern === 'trim' && (i === w - 1 || r === 0)) c = L.trim;
        if (L.pattern === 'robe' && i === Math.floor(w / 2) + 1) c = L.trim;
        if (L.pattern === 'flame' && (i * 7 + r * 3 + (opt.seed || 0)) % 5 === 0) c = '#fff2a8';
        px(x0 + i, y, c);
      }
      if (r === tH - 1 && L.belt) { for (let i = 0; i < w; i++) px(x0 + i, y, L.belt); if (L.buckle) px(x0 + w - 2, y, L.buckle); }
    }
    if (L.collar) rect(shX - 2, shY, 5, 1, L.collar);
    if (L.emblem) EMB[L.emblem](shX + (def.build === 'big' ? 2 : 1), shY + (def.build === 'big' ? 4 : 3), L.emblemC);
    legDraw(LF, false);
    if (L.skirt) { const sw = b.tw[1] + 2, sl = L.skirtLen || 5; poly([[-sw / 2, hipY - 1], [sw / 2 + 1, hipY - 1], [sw / 2 + 2, hipY + sl], [-sw / 2 - 1, hipY + sl]], L.skirt); rect(Math.round(-sw / 2), hipY + sl - 1, sw + 2, 1, dk(L.skirt)); }

    // neck and head
    rect(shX, shY - 1, 2, 1, L.neck || L.skin || L.mask);
    (HEAD[L.head] || HEAD.face)(hx, hy, hw, hh, L);

    // front arm and weapon
    limb(AF, b.aw, L.ua, L.fa, L.glove);
    if (L.rings) { const m = [(AF.e[0] + AF.hnd[0]) / 2, (AF.e[1] + AF.hnd[1]) / 2]; px(m[0] - 1, m[1], L.rings); px(m[0] + 1, m[1], L.rings); px(m[0], m[1] - 1, '#6fd3ff'); }
    if (!opt.bare) weapon(def, L, AF, b);
    if (L.gem) px(AF.hnd[0], AF.hnd[1], L.gem);

    // ko frames lie down: rotate the grid a quarter turn so the figure lies on its back
    if (opt.rot) rotate(b);
    const sp = outline();
    if (L.aura) auraFx(sp, L.aura, opt.seed || 0);
    return toCanvas(sp);
  }

  function weapon(def, L, A, b) {
    const d = dir(A.a2), [hx, hy] = A.hnd, nx = d[1], ny = -d[0];
    switch (L.weapon) {
      case 'shield': {
        const cx = (A.e[0] + A.hnd[0]) / 2 + 2, cy = (A.e[1] + A.hnd[1]) / 2;
        disc(cx, cy, 4.2, '#c8202a'); disc(cx, cy, 3.1, '#f2f2f2'); disc(cx, cy, 2.1, '#c8202a'); disc(cx, cy, 1.2, '#2a49b8'); px(cx, cy, '#fff');
        break;
      }
      case 'hammer': {
        const ex = hx + d[0] * 4, ey = hy + d[1] * 4;
        line(hx, hy, ex, ey, 1, '#6b4a2b');
        for (let i = -2; i <= 2; i++) for (let j = 0; j < 3; j++) px(ex + nx * i + d[0] * j, ey + ny * i + d[1] * j, j === 0 ? '#c9ced6' : '#8d949e');
        break;
      }
      case 'claws': for (const o of [-1, 0, 1]) line(hx + nx * o * 0.8, hy + ny * o * 0.8, hx + d[0] * 5 + nx * o * 1.2, hy + d[1] * 5 + ny * o * 1.2, 1, '#e3e8ef'); break;
      case 'staff': line(hx - d[0] * 4, hy - d[1] * 4, hx + d[0] * 7, hy + d[1] * 7, 1, '#d8b23a'); brush(hx + d[0] * 8, hy + d[1] * 8, 2, '#56c8ff'); break;
      case 'sword': line(hx, hy, hx + d[0] * 9, hy + d[1] * 9, 2, '#1a2a1e'); line(hx + d[0] * 2, hy + d[1] * 2, hx + d[0] * 9, hy + d[1] * 9, 1, '#5be38a'); line(hx - nx * 2, hy - ny * 2, hx + nx * 2, hy + ny * 2, 1, '#3d3d3d'); break;
      case 'gauntlet': brush(hx, hy, b.aw + 1, '#e2b33c'); px(hx, hy, '#7a5cff'); px(hx + 1, hy - 1, '#ff3a5a'); px(hx - 1, hy, '#3affb0'); break;
      default: break;
    }
  }

  function rotate(b) {
    const cx = Math.floor(G.w / 2), cy = Math.floor(G.h / 2), n = grid(G.w, G.h);
    let maxY = 0;
    for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) {
      const c = G.c[y * G.w + x]; if (!c) continue;
      const nx = cx + (y - cy), ny = cy - (x - cx);
      if (nx >= 0 && ny >= 0 && nx < G.w && ny < G.h) { n.c[ny * G.w + nx] = c; maxY = Math.max(maxY, ny); }
    }
    const sh = b.oy - maxY, m = grid(G.w, G.h);
    for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) { const c = n.c[y * G.w + x], ny = y + sh; if (c && ny >= 0 && ny < G.h) m.c[ny * G.w + x] = c; }
    G = m;
  }
  function outline() {
    const o = grid(G.w, G.h);
    for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) {
      const i = y * G.w + x;
      if (G.c[i]) { o.c[i] = G.c[i]; continue; }
      if ((x > 0 && G.c[i - 1]) || (x < G.w - 1 && G.c[i + 1]) || (y > 0 && G.c[i - G.w]) || (y < G.h - 1 && G.c[i + G.w])) o.c[i] = OUT;
    }
    return o;
  }
  function auraFx(g, kind, seed) {
    const cols = kind === 'flame' ? ['#ffcf3a', '#ff8a1f', '#ff5a1f'] : ['#fff6c8', '#ffd76a', '#9ff7ff'];
    let s = seed * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const list = [];
    for (let y = 1; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.c[y * g.w + x] === OUT && !g.c[(y - 1) * g.w + x] && rnd() < 0.5) list.push([x, y - 1]);
    for (const [x, y] of list) { g.c[y * g.w + x] = cols[Math.floor(rnd() * 3)]; if (y > 1 && rnd() < 0.4) g.c[(y - 1) * g.w + x] = cols[0]; }
  }
  function toCanvas(g) {
    const c = U.canvas(g.w, g.h), x = c.getContext('2d'), im = x.createImageData(g.w, g.h), d = im.data;
    for (let i = 0; i < g.c.length; i++) { const col = g.c[i]; if (!col) continue; const [r, gg, bb] = U.rgb(col); d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = bb; d[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0);
    return c;
  }

  /* ---------- cache and public API ---------- */
  const cache = new Map();
  function get(def, pose, frame = 0, bare = false) {
    const list = POSE[pose] || POSE.idle, f = frame % list.length;
    const flick = def.look.aura ? (Math.floor(performance.now() / 110) % 3) : 0;
    const key = def.id + '|' + pose + '|' + f + '|' + (bare ? 1 : 0) + '|' + flick;
    let c = cache.get(key);
    if (!c) {
      c = draw(def, pose === 'ko' ? POSE.down[0] : list[f], { bare, rot: pose === 'ko', seed: flick * 7 + f });
      cache.set(key, c);
    }
    return c;
  }
  const whiteCache = new Map();
  function white(src, col = '#ffffff') {
    const k = src; let m = whiteCache.get(k);
    if (!m) { m = new Map(); whiteCache.set(k, m); }
    let c = m.get(col);
    if (!c) { c = U.canvas(src.width, src.height); const x = c.getContext('2d'); x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); m.set(col, c); }
    return c;
  }
  const portraits = new Map();
  /* head-and-shoulders crop of the idle frame, used on menus and the HUD */
  function portrait(def) {
    let p = portraits.get(def.id);
    if (p) return p;
    const src = get(def, 'idle', 0), b = BUILD[def.build || 'normal'];
    const x = src.getContext('2d').getImageData(0, 0, src.width, src.height).data;
    let top = src.height;
    for (let y = 0; y < src.height && top === src.height; y++) for (let i = 0; i < src.width; i++) if (x[(y * src.width + i) * 4 + 3]) { top = y; break; }
    const size = def.build === 'big' ? 20 : 16;
    p = U.canvas(size, size);
    p.getContext('2d').drawImage(src, Math.round(b.cw / 2 - size / 2 + 1), Math.max(0, top - 2), size, size, 0, 0, size, size);
    portraits.set(def.id, p);
    return p;
  }
  function anchor(def) { const b = BUILD[def.build || 'normal']; return { ox: b.cw / 2, oy: b.oy, h: b.hip + b.torso + b.hh + 1 }; }
  return { get, white, portrait, anchor, POSE, BUILD, frames: pose => (POSE[pose] || POSE.idle).length };
})();
