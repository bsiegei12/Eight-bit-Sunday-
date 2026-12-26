/* sprites.js — every fighter is drawn by code as a smooth vector figure in a cel-shaded comic style: a jointed skeleton
   (poses are joint angles, blended frame to frame) dressed with each character's colours, head, costume details,
   cape and weapon, with dark ink outlines. A second "glow" pass draws only what gives off light (eyes, reactors,
   flames, auras, gems) into the bloom layer (gfx.js). Figures face right; the caller flips them. */
'use strict';

const SPR = (() => {
  const OUT = '#0a0710', PI = Math.PI, TAU = PI * 2, D2R = PI / 180;
  const sn = a => Math.sin(a * D2R), cs = a => Math.cos(a * D2R);

  /* body proportions in world units (a normal fighter stands about 29.5 tall) */
  const BUILD = {
    slim:   { hip: 13.6, thigh: 6.4, shin: 6.3, foot: 0.9, torso: 8.8, neck: 0.95, head: 3.1, sh: 3.35, wa: 2.25, ua: 5.0, fa: 4.7,
      arm: [1.12, 0.9], fore: [0.95, 0.78], leg: [1.6, 1.2], calf: [1.16, 0.84], hand: 1.0, toe: 2.3, ow: 0.5 },
    normal: { hip: 13.6, thigh: 6.4, shin: 6.3, foot: 0.9, torso: 8.8, neck: 1.0, head: 3.15, sh: 3.95, wa: 2.65, ua: 5.0, fa: 4.7,
      arm: [1.38, 1.1], fore: [1.16, 0.94], leg: [1.82, 1.36], calf: [1.3, 0.96], hand: 1.18, toe: 2.6, ow: 0.52 },
    big:    { hip: 16, thigh: 7.6, shin: 7.2, foot: 1.2, torso: 11.6, neck: 1.3, head: 3.65, sh: 6.3, wa: 4.5, ua: 6.8, fa: 6.5,
      arm: [2.6, 2.1], fore: [2.2, 1.8], leg: [2.8, 2.15], calf: [2.15, 1.6], hand: 2.0, toe: 3.4, ow: 0.6 },
  };

  /* ---------- poses: angles in degrees from straight down, + = toward the facing direction ---------- */
  const P = o => Object.assign({ lean: 0, aF: [30, 80], aB: [20, 90], lF: [14, 14], lB: [-14, 12], gr: true, cape: 8 }, o);
  const POSE = {
    idle: [P({ aF: [35, 85], aB: [25, 95], lF: [14, 14], lB: [-14, 12] }), P({ aF: [31, 93], aB: [21, 101], lF: [15, 22], lB: [-15, 20], cape: 4 })],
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
    channel: [P({ lean: 1, aF: [70, 30], aB: [60, 40], lF: [20, 8], lB: [-20, 8], cape: 20 })],
    float: [P({ gr: false, aF: [60, 50], aB: [40, 60], lF: [8, 25], lB: [-10, 30], cape: 15 })],
    kneel: [P({ lean: 3, aF: [10, 60], aB: [-10, 40], lF: [80, 85], lB: [-10, 100], cape: 10 })],
  };
  const CYCLE = new Set(['idle', 'run', 'victory']);
  const KEYS = ['lean', 'aF0', 'aF1', 'aB0', 'aB1', 'lF0', 'lF1', 'lB0', 'lB1', 'cape', 'gr', 'rot'];
  function setPose(r, p) {
    r.lean = p.lean; r.aF0 = p.aF[0]; r.aF1 = p.aF[1]; r.aB0 = p.aB[0]; r.aB1 = p.aB[1];
    r.lF0 = p.lF[0]; r.lF1 = p.lF[1]; r.lB0 = p.lB[0]; r.lB1 = p.lB[1]; r.cape = p.cape; r.gr = p.gr ? 1 : 0;
  }
  function rig() { const r = { rot: 0 }; setPose(r, POSE.idle[0]); return r; }
  /* the pose to aim for: cycles (idle, run) blend between their frames */
  function target(name, fr, out) {
    out = out || {};
    if (name === 'ko') { setPose(out, POSE.down[0]); out.rot = 90; return out; }
    const list = POSE[name] || POSE.idle, n = list.length;
    if (CYCLE.has(name) && n > 1) {
      const f = ((fr % n) + n) % n, i = Math.floor(f), u = f - i, a = list[i], b = list[(i + 1) % n];
      setPose(out, a);
      const tmp = {}; setPose(tmp, b);
      for (const k of KEYS) if (k !== 'rot') out[k] += (tmp[k] - out[k]) * u;
    } else setPose(out, list[Math.floor(fr) % n]);
    out.rot = 0;
    return out;
  }
  /* ov carries some of the last step's motion into this one, so limbs swing a little past the pose and settle back */
  function approach(r, t, k, ov = 0) {
    const v = r.v || (r.v = {});
    for (const key of KEYS) { const o = key === 'gr' || key === 'rot' ? 0 : ov, d = (t[key] - r[key]) * k + (v[key] || 0) * o; r[key] += d; v[key] = d; }
  }

  /* ---------- joint positions ---------- */
  function skel(b, r) {
    const leg = (hx, hy, a0, a1) => {
      const k = [hx + sn(a0) * b.thigh, hy + cs(a0) * b.thigh], a2 = a0 - a1;
      return { h: [hx, hy], k, f: [k[0] + sn(a2) * b.shin, k[1] + cs(a2) * b.shin], a2 };
    };
    let hipY = -b.hip;
    let F = leg(0.45, hipY, r.lF0, r.lF1), K = leg(-0.45, hipY, r.lB0, r.lB1);
    if (r.gr > 0.001) {
      hipY += (-Math.max(F.f[1], K.f[1]) - b.foot) * r.gr;
      F = leg(0.45, hipY, r.lF0, r.lF1); K = leg(-0.45, hipY, r.lB0, r.lB1);
    }
    const shX = r.lean, shY = hipY - b.torso;
    const arm = (sx, sy, a0, a1) => {
      const e = [sx + sn(a0) * b.ua, sy + cs(a0) * b.ua], a2 = a0 + a1;
      return { s: [sx, sy], e, h: [e[0] + sn(a2) * b.fa, e[1] + cs(a2) * b.fa], a2 };
    };
    const ay = shY + b.arm[0] * 0.75;
    return {
      hipY, shX, shY, F, K,
      AF: arm(shX + b.sh * 0.22, ay, r.aF0, r.aF1), AB: arm(shX - b.sh * 0.38, ay, r.aB0, r.aB1),
      hx: shX + b.sh * 0.1, hy: shY - b.neck - b.head * 0.95,
    };
  }

  /* ---------- painting state and primitives ---------- */
  let C = null, B = BUILD.normal, Lk = null, T = null, OW = 1, TM = 0, DK = false, O = {};
  const tone = (c, k) => (T ? T : !c ? c : U.shade(c, k));
  const col = c => (T ? T : !c ? c : DK ? U.shade(c, -0.26) : c);
  function ink(w = OW) { C.lineWidth = w; C.strokeStyle = T || OUT; C.stroke(); }
  function flat(c, w) { if (!c) return; ink(w); C.fillStyle = T || col(c); C.fill(); }
  function fillOnly(c) { if (!c) return; C.fillStyle = T || col(c); C.fill(); }
  /* cel shading: a lit band, the base colour and a shadow band, across the shape from (x0,y0) to (x1,y1) */
  function grad(c, x0, y0, x1, y1, noInk) {
    if (!c) return;
    if (!noInk) ink();
    if (T) { C.fillStyle = T; C.fill(); return; }
    c = col(c);
    const g = C.createLinearGradient(x0, y0, x1, y1), hi = U.shade(c, 0.22), sh = U.shade(c, -0.32);
    g.addColorStop(0, hi); g.addColorStop(0.22, hi); g.addColorStop(0.24, c); g.addColorStop(0.62, c); g.addColorStop(0.64, sh); g.addColorStop(1, sh);
    C.fillStyle = g; C.fill();
  }
  /* a limb segment: round ends, optional bulge (muscle) at fraction tm with radius rm */
  function seg(x0, y0, x1, y1, r0, r1, rm, tm = 0.4) {
    const dx = x1 - x0, dy = y1 - y0, a = Math.atan2(dy, dx), l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    C.beginPath(); C.arc(x0, y0, r0, a + PI / 2, a + PI * 1.5);
    if (rm) {
      const mx = x0 + dx * tm, my = y0 + dy * tm, rq = rm * 2 - (r0 + r1) / 2;
      C.quadraticCurveTo(mx - nx * rq, my - ny * rq, x1 - nx * r1, y1 - ny * r1);
      C.arc(x1, y1, r1, a - PI / 2, a + PI / 2);
      C.quadraticCurveTo(mx + nx * rq, my + ny * rq, x0 + nx * r0, y0 + ny * r0);
    } else C.arc(x1, y1, r1, a - PI / 2, a + PI / 2);
    C.closePath();
  }
  const cap = (x0, y0, x1, y1, r0, r1) => seg(x0, y0, x1, y1, r0, r1);
  function shadeSeg(x0, y0, x1, y1, rr, c) {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, s = nx * 0.5 - ny * 0.86 >= 0 ? 1 : -1;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    grad(c, mx + nx * s * rr, my + ny * s * rr, mx - nx * s * rr, my - ny * s * rr, true);
  }
  function limb(x0, y0, x1, y1, r0, r1, c, rm, tm) {
    if (!c) return;
    seg(x0, y0, x1, y1, r0, r1, rm, tm); ink();
    seg(x0, y0, x1, y1, r0, r1, rm, tm); shadeSeg(x0, y0, x1, y1, Math.max(r0, r1, rm || 0), c);
  }
  /* a chain of segments that reads as one shape: all the ink first, then all the fills, so joints stay clean */
  function chain(parts) {
    for (const p of parts) { if (!p[6]) continue; if (p[9]) { C.beginPath(); C.arc(p[0], p[1], p[4], 0, TAU); } else seg(p[0], p[1], p[2], p[3], p[4], p[5], p[7], p[8]); ink(); }
    for (const p of parts) {
      if (!p[6]) continue;
      if (p[9]) { C.beginPath(); C.arc(p[0], p[1], p[4], 0, TAU); grad(p[6], p[0] + p[4] * 0.5, p[1] - p[4] * 0.8, p[0] - p[4] * 0.5, p[1] + p[4] * 0.8, true); }
      else { seg(p[0], p[1], p[2], p[3], p[4], p[5], p[7], p[8]); shadeSeg(p[0], p[1], p[2], p[3], Math.max(p[4], p[5], p[7] || 0), p[6]); }
      if (p[10] && !T) { // a thin seam where a glove or boot starts
        const dx = p[2] - p[0], dy = p[3] - p[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * p[4], ny = dx / l * p[4];
        C.beginPath(); C.moveTo(p[0] + nx, p[1] + ny); C.lineTo(p[0] - nx, p[1] - ny); C.lineWidth = OW * 0.45; C.strokeStyle = OUT; C.stroke();
      }
    }
  }
  function circ(x, y, r, c, noInk) { C.beginPath(); C.arc(x, y, r, 0, TAU); if (noInk) fillOnly(c); else grad(c, x + r * 0.5, y - r * 0.8, x - r * 0.5, y + r * 0.8); }
  function stroke(c, w, pts, close) {
    C.beginPath(); C.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) C.lineTo(pts[i], pts[i + 1]);
    if (close) C.closePath();
    C.lineWidth = w; C.strokeStyle = T || col(c); C.stroke();
  }
  function poly(pts) { C.beginPath(); C.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) C.lineTo(pts[i], pts[i + 1]); C.closePath(); }
  function star(x, y, r, n, rot, inner = 0.45) { C.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * PI / n, q = i % 2 ? r * inner : r; C.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } C.closePath(); }

  /* ---------- heads: (x, y) centre, R radius, facing right ---------- */
  function skull(x, y, R) {
    C.beginPath();
    C.moveTo(x - R * 0.12, y - R * 1.02);
    C.bezierCurveTo(x + R * 0.72, y - R * 1.06, x + R * 1.04, y - R * 0.5, x + R * 1.0, y + R * 0.08);
    C.bezierCurveTo(x + R * 0.98, y + R * 0.55, x + R * 0.66, y + R * 1.02, x + R * 0.16, y + R * 1.03);
    C.bezierCurveTo(x - R * 0.42, y + R * 1.02, x - R * 0.96, y + R * 0.58, x - R * 0.98, y - R * 0.02);
    C.bezierCurveTo(x - R * 0.98, y - R * 0.68, x - R * 0.64, y - R * 1.0, x - R * 0.12, y - R * 1.02);
    C.closePath();
  }
  const headFill = (x, y, R, c) => { skull(x, y, R); grad(c, x + R * 0.7, y - R * 0.9, x - R * 0.8, y + R * 0.8); };
  function nose(x, y, R, c) {
    C.beginPath(); C.moveTo(x + R * 0.9, y - R * 0.14); C.quadraticCurveTo(x + R * 1.42, y + R * 0.26, x + R * 0.93, y + R * 0.34); C.closePath(); fillOnly(c);
    C.beginPath(); C.moveTo(x + R * 0.94, y - R * 0.1); C.quadraticCurveTo(x + R * 1.42, y + R * 0.26, x + R * 0.93, y + R * 0.34); C.lineWidth = OW * 0.5; C.strokeStyle = T || OUT; C.stroke();
  }
  function eyeFull(x, y, R, iris) {
    C.beginPath(); C.ellipse(x + R * 0.54, y - R * 0.08, R * 0.21, R * 0.16, 0, 0, TAU); C.fillStyle = T || '#f8f4ee'; C.fill();
    C.beginPath(); C.ellipse(x + R * 0.62, y - R * 0.07, R * 0.11, R * 0.14, 0, 0, TAU); C.fillStyle = T || iris || '#2a2030'; C.fill();
    C.beginPath(); C.ellipse(x + R * 0.54, y - R * 0.08, R * 0.21, R * 0.16, 0, 0, TAU); C.lineWidth = R * 0.06; C.strokeStyle = T || OUT; C.stroke();
  }
  function eyeDot(x, y, R, c = '#1a1422', s = 1) { C.beginPath(); C.ellipse(x + R * 0.5, y - R * 0.06, R * 0.13 * s, R * 0.2 * s, 0, 0, TAU); C.fillStyle = T || c; C.fill(); }
  function brow(x, y, R, c, ang = 0) { stroke(c, R * 0.16, [x + R * 0.22, y - R * 0.34 - ang, x + R * 0.78, y - R * 0.3 + ang]); }
  function mouth(x, y, R, c) { stroke(c, R * 0.09, [x + R * 0.48, y + R * 0.56, x + R * 0.8, y + R * 0.5]); }
  function earAt(x, y, R, c) { C.beginPath(); C.ellipse(x - R * 0.12, y + R * 0.08, R * 0.2, R * 0.3, 0.2, 0, TAU); flat(tone(c, -0.08), OW * 0.7); }
  function lens(x, y, R, c, big) {
    C.beginPath();
    if (big) C.ellipse(x + R * 0.52, y - R * 0.12, R * 0.27, R * 0.42, -0.45, 0, TAU);
    else C.ellipse(x + R * 0.55, y - R * 0.12, R * 0.24, R * 0.12, -0.25, 0, TAU);
    ink(OW * (big ? 1.3 : 0.9)); C.fillStyle = T || c; C.fill();
  }
  function hair(x, y, R, L, style) {
    const hc = L.hair;
    if (!hc || style === 'bald') return;
    C.beginPath();
    switch (style) {
      case 'long': case 'mid': {
        const low = style === 'long' ? 2.4 : 1.25;
        C.moveTo(x + R * 0.82, y - R * 0.42);
        C.quadraticCurveTo(x + R * 0.8, y - R * 1.2, x - R * 0.1, y - R * 1.16);
        C.quadraticCurveTo(x - R * 1.25, y - R * 1.0, x - R * 1.2, y + R * 0.3);
        C.quadraticCurveTo(x - R * 1.28, y + R * low * 0.7, x - R * 1.05, y + R * low);
        C.lineTo(x - R * 0.45, y + R * (low - 0.2));
        C.quadraticCurveTo(x - R * 0.4, y + R * 0.2, x - R * 0.05, y - R * 0.35);
        C.quadraticCurveTo(x + R * 0.45, y - R * 0.66, x + R * 0.82, y - R * 0.42);
        break;
      }
      case 'spiky': case 'messy': {
        C.moveTo(x + R * 0.85, y - R * 0.4);
        const pts = [[0.9, -1.0], [0.55, -1.08], [0.5, -1.45], [0.1, -1.15], [-0.2, -1.5], [-0.45, -1.12], [-0.9, -1.35], [-0.95, -0.85], [-1.35, -0.6], [-1.05, -0.2], [-1.2, 0.2], [-0.85, 0.35]];
        for (const [a, bb] of pts) C.lineTo(x + R * a, y + R * bb);
        C.quadraticCurveTo(x - R * 0.4, y - R * 0.2, x + R * 0.0, y - R * 0.45);
        C.quadraticCurveTo(x + R * 0.45, y - R * 0.68, x + R * 0.85, y - R * 0.4);
        break;
      }
      case 'swept': {
        C.moveTo(x + R * 0.9, y - R * 0.5);
        C.bezierCurveTo(x + R * 1.0, y - R * 1.5, x - R * 0.4, y - R * 1.7, x - R * 1.15, y - R * 0.9);
        C.quadraticCurveTo(x - R * 1.25, y - R * 0.1, x - R * 0.9, y + R * 0.35);
        C.quadraticCurveTo(x - R * 0.45, y - R * 0.2, x + R * 0.0, y - R * 0.5);
        C.quadraticCurveTo(x + R * 0.5, y - R * 0.75, x + R * 0.9, y - R * 0.5);
        break;
      }
      default: { // short, temples
        C.moveTo(x + R * 0.82, y - R * 0.42);
        C.quadraticCurveTo(x + R * 0.8, y - R * 1.16, x - R * 0.1, y - R * 1.16);
        C.quadraticCurveTo(x - R * 1.14, y - R * 1.0, x - R * 1.08, y + R * 0.12);
        C.lineTo(x - R * 0.72, y + R * 0.48);
        C.quadraticCurveTo(x - R * 0.52, y - R * 0.15, x - R * 0.05, y - R * 0.36);
        C.quadraticCurveTo(x + R * 0.45, y - R * 0.64, x + R * 0.82, y - R * 0.42);
      }
    }
    C.closePath(); grad(hc, x + R * 0.4, y - R * 1.2, x - R * 0.8, y + R * 0.5);
    if (style === 'temples') { C.beginPath(); C.ellipse(x - R * 0.42, y - R * 0.12, R * 0.22, R * 0.34, 0.3, 0, TAU); C.fillStyle = T || '#d0d0d8'; C.fill(); }
  }
  function backHair(S, L) {
    const R = B.head, x = S.hx, y = S.hy, low = L.hairStyle === 'mid' ? 1.4 : 2.6;
    C.beginPath();
    C.moveTo(x - R * 0.2, y - R * 1.0);
    C.quadraticCurveTo(x - R * 1.5, y - R * 0.6, x - R * 1.35, y + R * low);
    C.quadraticCurveTo(x - R * 0.9, y + R * (low + 0.3), x - R * 0.2, y + R * (low - 0.3));
    C.lineTo(x + R * 0.1, y + R * 0.2);
    C.closePath(); grad(tone(L.hair, -0.12), x, y - R, x - R * 1.4, y + R * 2);
  }
  function face(x, y, R, L) {
    headFill(x, y, R, L.skin);
    nose(x, y, R, L.skin);
    earAt(x, y, R, L.skin);
    if (L.beard) {
      C.beginPath(); C.moveTo(x - R * 0.25, y + R * 0.15);
      C.quadraticCurveTo(x - R * 0.1, y + R * 1.22, x + R * 0.45, y + R * 1.18);
      C.quadraticCurveTo(x + R * 0.97, y + R * 1.05, x + R * 1.0, y + R * 0.5);
      C.quadraticCurveTo(x + R * 0.72, y + R * 0.66, x + R * 0.45, y + R * 0.64);
      C.quadraticCurveTo(x + R * 0.05, y + R * 0.6, x - R * 0.25, y + R * 0.15);
      C.closePath(); flat(L.beard, OW * 0.6);
      stroke(L.beard, R * 0.16, [x + R * 0.5, y + R * 0.47, x + R * 0.95, y + R * 0.42]);
    }
    if (L.goatee) { C.beginPath(); C.moveTo(x + R * 0.38, y + R * 0.42); C.lineTo(x + R * 0.92, y + R * 0.38); C.lineTo(x + R * 0.86, y + R * 0.62); C.lineTo(x + R * 0.66, y + R * 1.05); C.lineTo(x + R * 0.48, y + R * 0.62); C.closePath(); fillOnly(L.goatee); }
    hair(x, y, R, L, L.hairStyle || 'short');
    eyeFull(x, y, R, L.eye);
    brow(x, y, R, L.brow || tone(L.hair || L.skin, -0.25));
    if (!L.beard && !L.goatee) mouth(x, y, R, tone(L.skin, -0.45));
  }
  const HEAD = {
    face,
    mask(x, y, R, L) {
      headFill(x, y, R, L.mask);
      if (L.lowerFace) {
        C.save(); skull(x, y, R); C.clip();
        C.beginPath(); C.moveTo(x - R * 0.05, y + R * 0.2); C.quadraticCurveTo(x + R * 0.5, y + R * 0.08, x + R * 1.2, y + R * 0.05); C.lineTo(x + R * 1.2, y + R * 1.3); C.lineTo(x - R * 0.2, y + R * 1.3); C.closePath();
        C.fillStyle = T || col(L.skin); C.fill(); mouth(x, y, R, tone(L.skin, -0.45));
        if (L.sideburns) { C.beginPath(); C.moveTo(x - R * 0.05, y + R * 0.2); C.lineTo(x + R * 0.25, y + R * 0.16); C.lineTo(x + R * 0.1, y + R * 0.9); C.lineTo(x - R * 0.1, y + R * 0.7); C.closePath(); C.fillStyle = T || col(L.sideburns); C.fill(); }
        C.restore(); skull(x, y, R); ink(OW);
      }
      if (L.webs && !T) {
        C.save(); skull(x, y, R); C.clip();
        C.strokeStyle = U.shade(col(L.mask), -0.55); C.lineWidth = R * 0.05;
        const cx = x + R * 0.45, cy = y + R * 0.05;
        C.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; C.moveTo(cx, cy); C.lineTo(cx + Math.cos(a) * R * 2, cy + Math.sin(a) * R * 2); }
        for (const rr of [0.45, 0.85, 1.3]) { C.moveTo(cx + rr * R, cy); C.arc(cx, cy, rr * R, 0, TAU); }
        C.stroke(); C.restore();
      }
      if (L.fins) {
        for (const s of [0, 1]) {
          C.beginPath(); C.moveTo(x + R * (0.25 - s * 0.55), y - R * 0.25); C.quadraticCurveTo(x - R * (0.2 + s * 0.4), y - R * 0.85, x - R * (0.35 + s * 0.55), y - R * 1.55);
          C.quadraticCurveTo(x - R * (0.1 + s * 0.4), y - R * 0.75, x + R * (0.7 - s * 0.55), y - R * 0.05); C.closePath(); flat(L.fins, OW * 0.8);
        }
        C.beginPath(); C.ellipse(x + R * 0.55, y - R * 0.1, R * 0.36, R * 0.22, -0.2, 0, TAU); fillOnly(L.fins);
      }
      if (L.ears) { for (const ex of [-0.35, 0.3]) { poly([x + R * (ex - 0.22), y - R * 0.8, x + R * (ex - 0.05), y - R * 1.45, x + R * (ex + 0.22), y - R * 0.86]); flat(L.mask, OW * 0.7); } }
      if (L.antenna) stroke(L.antenna, R * 0.12, [x - R * 0.1, y - R * 0.95, x - R * 0.45, y - R * 1.6, x - R * 0.9, y - R * 1.75]);
      if (L.letter) { stroke(L.letter, R * 0.13, [x + R * 0.12, y - R * 0.45, x + R * 0.32, y - R * 0.98, x + R * 0.52, y - R * 0.45]); stroke(L.letter, R * 0.1, [x + R * 0.2, y - R * 0.62, x + R * 0.44, y - R * 0.62]); }
      if (L.wing) { for (let i = 0; i < 3; i++) stroke(L.wing, R * 0.12, [x - R * 0.25, y - R * (0.35 - i * 0.12), x - R * (0.62 + i * 0.12), y - R * (0.68 - i * 0.18)]); }
      if (L.mouthGrill) { C.beginPath(); C.ellipse(x + R * 0.72, y + R * 0.52, R * 0.26, R * 0.32, 0, 0, TAU); flat(L.mouthGrill, OW * 0.7); }
      if (L.trimLine) stroke(L.trimLine, R * 0.08, [x + R * 0.95, y - R * 0.05, x + R * 0.4, y - R * 0.4, x - R * 0.2, y - R * 0.95]);
      if (L.eyeHole) { C.beginPath(); C.ellipse(x + R * 0.52, y - R * 0.08, R * 0.3, R * 0.22, -0.1, 0, TAU); C.fillStyle = T || col(L.skin); C.fill(); eyeFull(x, y, R, '#2a4a8a'); }
      else lens(x, y, R, L.eyes || '#fff', L.bigEyes);
      if (L.eyes2) { C.beginPath(); C.ellipse(x + R * 0.05, y - R * 0.12, R * 0.14, R * 0.2, -0.2, 0, TAU); C.fillStyle = T || L.eyes; C.fill(); }
    },
    helm(x, y, R, L) {
      headFill(x, y, R, L.mask);
      C.beginPath(); C.moveTo(x + R * 0.0, y - R * 0.95); C.quadraticCurveTo(x + R * 0.75, y - R * 0.95, x + R * 1.0, y - R * 0.15);
      C.quadraticCurveTo(x + R * 1.05, y + R * 0.55, x + R * 0.55, y + R * 1.0); C.lineTo(x + R * 0.05, y + R * 0.98);
      C.quadraticCurveTo(x - R * 0.1, y + R * 0.4, x + R * 0.05, y + R * 0.0); C.quadraticCurveTo(x - R * 0.2, y - R * 0.45, x + R * 0.0, y - R * 0.95);
      C.closePath(); grad(L.plate, x + R * 0.9, y - R * 0.8, x - R * 0.1, y + R);
      stroke(OUT, R * 0.06, [x + R * 0.55, y + R * 0.58, x + R * 0.95, y + R * 0.5]);
      C.beginPath(); C.moveTo(x + R * 0.38, y - R * 0.16); C.lineTo(x + R * 0.96, y - R * 0.22); C.lineTo(x + R * 0.9, y - R * 0.05); C.lineTo(x + R * 0.4, y - R * 0.02); C.closePath();
      C.fillStyle = T || L.eyes || '#e9fdff'; C.fill();
    },
    doom(x, y, R, L) {
      // hood around the head and down to the shoulders
      C.beginPath(); C.moveTo(x + R * 0.55, y - R * 1.15); C.quadraticCurveTo(x - R * 0.6, y - R * 1.55, x - R * 1.35, y - R * 0.3);
      C.quadraticCurveTo(x - R * 1.55, y + R * 1.0, x - R * 1.2, y + R * 1.75); C.lineTo(x + R * 0.6, y + R * 1.65); C.quadraticCurveTo(x + R * 1.35, y + R * 0.4, x + R * 1.1, y - R * 0.55);
      C.quadraticCurveTo(x + R * 1.0, y - R * 1.0, x + R * 0.55, y - R * 1.15); C.closePath(); grad(L.hood, x + R, y - R, x - R * 1.4, y + R);
      // the iron mask
      C.beginPath(); C.moveTo(x - R * 0.15, y - R * 0.88); C.lineTo(x + R * 0.78, y - R * 0.82); C.quadraticCurveTo(x + R * 1.06, y - R * 0.3, x + R * 1.0, y + R * 0.35);
      C.quadraticCurveTo(x + R * 0.95, y + R * 0.9, x + R * 0.5, y + R * 1.02); C.lineTo(x - R * 0.1, y + R * 0.95); C.quadraticCurveTo(x - R * 0.35, y + R * 0.05, x - R * 0.15, y - R * 0.88);
      C.closePath(); grad(L.mask, x + R, y - R * 0.6, x - R * 0.2, y + R);
      C.fillStyle = T || L.eyes || '#14101c';
      C.beginPath(); C.ellipse(x + R * 0.5, y - R * 0.15, R * 0.24, R * 0.11, -0.1, 0, TAU); C.fill();
      C.beginPath(); C.ellipse(x + R * 0.02, y - R * 0.17, R * 0.14, R * 0.1, -0.1, 0, TAU); C.fill();
      stroke(tone(L.mask, -0.4), R * 0.1, [x + R * 0.82, y - R * 0.05, x + R * 0.98, y + R * 0.32]);
      stroke(T || OUT, R * 0.09, [x + R * 0.25, y + R * 0.55, x + R * 0.9, y + R * 0.5]);
      for (let i = 0; i < 4; i++) stroke(tone(L.mask, -0.35), R * 0.05, [x + R * (0.35 + i * 0.15), y + R * 0.62, x + R * (0.33 + i * 0.15), y + R * 0.88]);
      C.fillStyle = T || tone(L.mask, 0.3); for (const [a, bb] of [[-0.05, -0.55], [-0.08, 0.5], [0.72, -0.6]]) { C.beginPath(); C.arc(x + R * a, y + R * bb, R * 0.07, 0, TAU); C.fill(); }
      if (L.crown) for (let i = 0; i < 5; i++) { poly([x + R * (-0.5 + i * 0.32), y - R * 1.15, x + R * (-0.38 + i * 0.32), y - R * (1.75 + (i % 2) * 0.4), x + R * (-0.26 + i * 0.32), y - R * 1.15]); flat(L.crown, OW * 0.7); }
    },
    robot(x, y, R, L) {
      poly([x - R * 0.95, y - R * 0.35, x - R * 0.4, y - R * 1.05, x + R * 0.55, y - R * 1.0, x + R * 1.02, y - R * 0.35, x + R * 0.98, y + R * 0.4, x + R * 0.55, y + R * 1.08, x - R * 0.2, y + R * 0.95, x - R * 0.9, y + R * 0.4]);
      grad(L.mask, x + R, y - R, x - R, y + R);
      stroke(tone(L.mask, -0.35), R * 0.08, [x - R * 0.4, y - R * 1.0, x - R * 0.1, y - R * 0.2, x - R * 0.2, y + R * 0.9]);
      C.fillStyle = T || L.eyes;
      C.beginPath(); C.moveTo(x + R * 0.3, y - R * 0.25); C.lineTo(x + R * 0.95, y - R * 0.32); C.lineTo(x + R * 0.9, y - R * 0.08); C.lineTo(x + R * 0.35, y - R * 0.05); C.closePath(); C.fill();
      C.beginPath(); C.moveTo(x + R * 0.42, y + R * 0.5); C.lineTo(x + R * 0.9, y + R * 0.45); C.lineTo(x + R * 0.86, y + R * 0.6); C.lineTo(x + R * 0.45, y + R * 0.64); C.closePath(); C.fill();
    },
    titan(x, y, R, L) {
      C.beginPath(); C.moveTo(x - R * 0.2, y - R * 1.0); C.quadraticCurveTo(x + R * 0.9, y - R * 1.05, x + R * 1.0, y - R * 0.1);
      C.lineTo(x + R * 1.0, y + R * 0.75); C.quadraticCurveTo(x + R * 0.8, y + R * 1.3, x + R * 0.1, y + R * 1.25); C.quadraticCurveTo(x - R * 0.9, y + R * 1.0, x - R * 1.0, y + R * 0.1);
      C.quadraticCurveTo(x - R * 1.0, y - R * 0.85, x - R * 0.2, y - R * 1.0); C.closePath(); grad(L.skin, x + R, y - R, x - R, y + R);
      for (let i = 0; i < 4; i++) stroke(tone(L.skin, -0.35), R * 0.08, [x + R * (0.2 + i * 0.2), y + R * 0.75, x + R * (0.22 + i * 0.2), y + R * 1.18]);
      eyeDot(x, y, R, L.eye || '#16101e', 0.8); brow(x, y, R, tone(L.skin, -0.4), -R * 0.05); mouth(x, y + R * 0.1, R, tone(L.skin, -0.5));
      if (L.helmet) { C.beginPath(); C.moveTo(x - R * 1.05, y + R * 0.4); C.quadraticCurveTo(x - R * 1.2, y - R * 1.25, x + R * 0.3, y - R * 1.2); C.quadraticCurveTo(x + R * 1.05, y - R * 1.0, x + R * 1.05, y - R * 0.45); C.lineTo(x + R * 0.1, y - R * 0.5); C.lineTo(x - R * 0.35, y + R * 0.5); C.closePath(); grad(L.helmet, x + R, y - R, x - R, y + R); }
    },
    rock(x, y, R, L) {
      poly([x - R * 0.9, y - R * 0.6, x - R * 0.35, y - R * 1.05, x + R * 0.6, y - R * 0.98, x + R * 1.08, y - R * 0.3, x + R * 1.05, y + R * 0.6, x + R * 0.55, y + R * 1.05, x - R * 0.3, y + R * 1.0, x - R * 0.95, y + R * 0.45]);
      grad(L.skin, x + R, y - R, x - R, y + R);
      if (!T) {
        C.strokeStyle = U.shade(L.skin, -0.42); C.lineWidth = R * 0.07; C.beginPath();
        C.moveTo(x - R * 0.35, y - R * 1.0); C.lineTo(x - R * 0.2, y - R * 0.4); C.lineTo(x - R * 0.7, y + R * 0.1); C.moveTo(x - R * 0.2, y - R * 0.4); C.lineTo(x + R * 0.4, y - R * 0.55);
        C.moveTo(x - R * 0.7, y + R * 0.1); C.lineTo(x - R * 0.2, y + R * 0.6); C.lineTo(x + R * 0.5, y + R * 0.55); C.stroke();
      }
      C.beginPath(); C.moveTo(x + R * 0.15, y - R * 0.45); C.lineTo(x + R * 1.12, y - R * 0.42); C.lineTo(x + R * 1.0, y - R * 0.2); C.lineTo(x + R * 0.2, y - R * 0.25); C.closePath(); flat(tone(L.skin, -0.1), OW * 0.7);
      eyeDot(x, y + R * 0.02, R, L.eye || '#3a7bd5', 0.9); mouth(x, y + R * 0.05, R, tone(L.skin, -0.5));
    },
    flame(x, y, R, L) {
      const t = TM * 9, fl = i => Math.sin(t + i * 1.7) * 0.18;
      C.beginPath(); C.moveTo(x + R * 0.95, y - R * 0.2);
      const tips = [[0.7, -1.2], [0.3, -1.55], [-0.15, -1.3], [-0.5, -1.75], [-0.85, -1.2], [-1.25, -1.15], [-1.05, -0.5], [-1.2, 0.1]];
      tips.forEach(([a, bb], i) => C.quadraticCurveTo(x + R * (a + 0.2), y + R * (bb + 0.35), x + R * (a + fl(i)), y + R * (bb + fl(i + 3))));
      C.quadraticCurveTo(x - R * 0.9, y + R * 0.9, x + R * 0.2, y + R * 1.02); C.quadraticCurveTo(x + R * 0.95, y + R * 0.8, x + R * 0.95, y - R * 0.2); C.closePath();
      if (T) { C.fillStyle = T; C.fill(); } else {
        const g = C.createLinearGradient(x, y + R, x, y - R * 1.6); g.addColorStop(0, '#ff7a1a'); g.addColorStop(0.5, '#ffb43a'); g.addColorStop(1, '#fff3a0');
        ink(); C.fillStyle = g; C.fill();
      }
      eyeDot(x, y, R, '#fffbe8', 0.9);
    },
    horns(x, y, R, L) {
      face(x, y, R, Object.assign({}, L, { hairStyle: 'short' }));
      C.beginPath(); C.moveTo(x + R * 0.85, y - R * 0.5); C.quadraticCurveTo(x + R * 0.4, y - R * 1.3, x - R * 0.75, y - R * 0.95);
      C.lineTo(x - R * 0.95, y - R * 0.45); C.quadraticCurveTo(x - R * 0.1, y - R * 0.95, x + R * 0.85, y - R * 0.5); C.closePath(); grad(L.helmet, x + R, y - R, x - R, y);
      C.beginPath(); C.moveTo(x + R * 0.98, y - R * 0.38); C.lineTo(x + R * 0.98, y + R * 0.3); C.lineTo(x + R * 0.78, y + R * 0.1); C.closePath(); flat(L.helmet, OW * 0.5);
      for (const [bx, sc] of [[-0.2, 0.85], [0.42, 1]]) {
        const ox = x + R * bx, oy = y - R * 0.92;
        C.beginPath(); C.moveTo(ox - R * 0.2 * sc, oy + R * 0.05);
        C.bezierCurveTo(ox + R * 0.25 * sc, oy - R * 1.2 * sc, ox - R * 0.35 * sc, oy - R * 2.2 * sc, ox - R * 1.35 * sc, oy - R * 2.75 * sc);
        C.bezierCurveTo(ox - R * 0.55 * sc, oy - R * 1.9 * sc, ox + R * 0.05 * sc, oy - R * 1.1 * sc, ox + R * 0.22 * sc, oy + R * 0.02);
        C.closePath(); grad(L.helmet, ox + R, oy - R * 2, ox - R, oy);
      }
    },
    magneto(x, y, R, L) {
      face(x, y, R, Object.assign({}, L, { hair: null }));
      C.beginPath(); C.moveTo(x + R * 0.95, y - R * 0.35); C.quadraticCurveTo(x + R * 0.95, y - R * 1.25, x - R * 0.1, y - R * 1.22);
      C.quadraticCurveTo(x - R * 1.25, y - R * 1.1, x - R * 1.15, y + R * 0.35); C.lineTo(x - R * 0.85, y + R * 1.0); C.lineTo(x - R * 0.2, y + R * 0.85);
      C.lineTo(x - R * 0.05, y + R * 0.05); C.quadraticCurveTo(x + R * 0.35, y - R * 0.5, x + R * 0.95, y - R * 0.35); C.closePath(); grad(L.helmet, x + R, y - R, x - R, y + R);
      C.beginPath(); C.moveTo(x - R * 0.35, y - R * 0.2); C.lineTo(x - R * 0.9, y - R * 0.5); C.lineTo(x - R * 0.95, y + R * 0.5); C.lineTo(x - R * 0.4, y + R * 0.55); C.closePath(); flat(L.helmet2, OW * 0.7);
      poly([x + R * 0.4, y - R * 0.9, x + R * 0.62, y - R * 0.48, x + R * 0.2, y - R * 0.58]); flat(L.helmet2, OW * 0.6);
    },
    kang(x, y, R, L) {
      C.beginPath(); C.moveTo(x + R * 0.6, y - R * 1.35); C.quadraticCurveTo(x - R * 0.8, y - R * 1.6, x - R * 1.4, y - R * 0.2);
      C.lineTo(x - R * 1.2, y + R * 1.3); C.lineTo(x + R * 0.3, y + R * 1.2); C.quadraticCurveTo(x + R * 1.3, y + R * 0.6, x + R * 1.15, y - R * 0.5); C.closePath(); grad(L.helmet, x + R, y - R, x - R, y + R);
      C.beginPath(); C.ellipse(x + R * 0.38, y + R * 0.05, R * 0.72, R * 0.88, 0, 0, TAU); grad(L.mask, x + R, y - R, x - R * 0.4, y + R);
      for (const s of [0, 1]) { poly([x - R * (0.9 + s * 0.15), y - R * (0.1 - s * 0.5), x - R * (1.9 + s * 0.2), y - R * (0.6 - s * 0.4), x - R * (1.15 + s * 0.1), y + R * (0.25 + s * 0.5)]); flat(L.fins, OW * 0.7); }
      eyeDot(x, y, R, L.eyes || '#fff', 1.1);
    },
    hela(x, y, R, L) {
      face(x, y, R, Object.assign({}, L, { hairStyle: 'bald' }));
      C.beginPath(); C.moveTo(x + R * 0.8, y - R * 0.45); C.quadraticCurveTo(x + R * 0.3, y - R * 1.25, x - R * 0.8, y - R * 0.95); C.lineTo(x - R * 1.05, y + R * 0.8); C.lineTo(x - R * 0.6, y + R * 0.85);
      C.quadraticCurveTo(x - R * 0.3, y - R * 0.3, x + R * 0.8, y - R * 0.45); C.closePath(); grad(L.hair, x, y - R, x - R, y + R);
      for (let i = 0; i < 7; i++) {
        const a = -150 + i * 22, bx = x - R * 0.1 + Math.cos(a * D2R) * R * 0.9, by = y - R * 0.35 + Math.sin(a * D2R) * R * 0.9;
        const len = R * (1.6 + (i % 2) * 0.9), ex = bx + Math.cos(a * D2R) * len, ey = by + Math.sin(a * D2R) * len;
        poly([bx - Math.sin(a * D2R) * R * 0.22, by + Math.cos(a * D2R) * R * 0.22, ex, ey, bx + Math.sin(a * D2R) * R * 0.22, by - Math.cos(a * D2R) * R * 0.22]); flat(L.crown, OW * 0.6);
      }
      C.beginPath(); C.ellipse(x + R * 0.5, y - R * 0.08, R * 0.28, R * 0.16, -0.2, 0, TAU); C.fillStyle = T || '#1c2a20'; C.fill();
    },
    tiara(x, y, R, L) {
      face(x, y, R, Object.assign({}, L, { hairStyle: 'long' }));
      poly([x - R * 0.1, y - R * 0.88, x + R * 0.5, y - R * 0.98, x + R * 0.48, y - R * 1.6, x + R * 0.78, y - R * 0.9, x + R * 0.98, y - R * 0.62]); flat(L.crown, OW * 0.7);
    },
    hulk(x, y, R, L) {
      headFill(x, y, R, L.skin); earAt(x, y, R, L.skin);
      hair(x, y, R, L, 'messy');
      C.beginPath(); C.moveTo(x + R * 0.1, y - R * 0.45); C.lineTo(x + R * 1.05, y - R * 0.3); C.lineTo(x + R * 0.95, y - R * 0.08); C.lineTo(x + R * 0.15, y - R * 0.18); C.closePath(); flat(tone(L.skin, -0.18), OW * 0.6);
      eyeDot(x, y + R * 0.05, R, L.eye || '#1a1422', 0.85);
      C.beginPath(); C.moveTo(x + R * 0.42, y + R * 0.5); C.lineTo(x + R * 0.95, y + R * 0.42); C.lineTo(x + R * 0.9, y + R * 0.7); C.lineTo(x + R * 0.48, y + R * 0.74); C.closePath(); flat('#f4f0e0', OW * 0.6);
    },
    hood(x, y, R, L) {
      C.beginPath(); C.moveTo(x + R * 0.95, y - R * 0.6); C.quadraticCurveTo(x + R * 0.2, y - R * 2.1, x - R * 1.4, y - R * 0.4);
      C.quadraticCurveTo(x - R * 1.6, y + R * 1.0, x - R * 1.0, y + R * 1.8); C.lineTo(x + R * 0.7, y + R * 1.6); C.quadraticCurveTo(x + R * 1.35, y + R * 0.3, x + R * 0.95, y - R * 0.6);
      C.closePath(); grad(L.hood, x + R, y - R, x - R * 1.4, y + R);
      C.beginPath(); C.ellipse(x + R * 0.38, y + R * 0.15, R * 0.62, R * 0.8, 0, 0, TAU); grad(L.skin, x + R, y - R, x - R * 0.2, y + R);
      if (L.trim) stroke(L.trim, R * 0.12, [x + R * 0.95, y - R * 0.55, x + R * 0.3, y - R * 0.75, x - R * 0.2, y - R * 0.4]);
      eyeDot(x - R * 0.02, y + R * 0.05, R, L.eye || '#3aff7a', 0.85);
      mouth(x - R * 0.05, y, R, tone(L.skin, -0.5));
    },
  };

  /* chest emblems at (x, y) with size s */
  const EMB = {
    star(x, y, s, c) { star(x, y, s, 5, -PI / 2); flat(c, OW * 0.6); },
    spider(x, y, s, c) {
      C.fillStyle = T || c; C.beginPath(); C.ellipse(x, y, s * 0.28, s * 0.5, 0, 0, TAU); C.fill(); C.beginPath(); C.arc(x, y - s * 0.55, s * 0.2, 0, TAU); C.fill();
      C.strokeStyle = T || c; C.lineWidth = s * 0.12; C.beginPath();
      for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) { const yy = y - s * 0.35 + i * s * 0.25; C.moveTo(x, yy); C.lineTo(x + sd * s * 0.7, yy - s * 0.3 + i * s * 0.15); C.lineTo(x + sd * s * 0.95, yy + s * (i < 2 ? -0.45 : 0.45)); }
      C.stroke();
    },
    arc(x, y, s, c) { C.beginPath(); C.arc(x, y, s * 0.7, 0, TAU); flat('#46505e', OW * 0.6); C.beginPath(); C.arc(x, y, s * 0.48, 0, TAU); C.fillStyle = T || '#e9fdff'; C.fill(); C.beginPath(); C.arc(x, y, s * 0.48, 0, TAU); C.lineWidth = s * 0.12; C.strokeStyle = T || c; C.stroke(); },
    four(x, y, s, c) { C.beginPath(); C.arc(x, y, s * 0.72, 0, TAU); flat('#f4f4f4', OW * 0.6); stroke(c, s * 0.22, [x + s * 0.12, y + s * 0.5, x + s * 0.12, y - s * 0.45, x - s * 0.38, y + s * 0.15, x + s * 0.35, y + s * 0.15]); },
    burst(x, y, s, c) { star(x, y, s * 0.95, 8, -PI / 2, 0.42); flat(c, OW * 0.6); C.beginPath(); C.arc(x, y, s * 0.2, 0, TAU); C.fillStyle = T || '#fff6d0'; C.fill(); },
    amulet(x, y, s, c) { C.beginPath(); C.arc(x, y, s * 0.55, 0, TAU); flat(c, OW * 0.6); C.beginPath(); C.arc(x, y, s * 0.3, 0, TAU); C.fillStyle = T || '#5dff9a'; C.fill(); },
    core(x, y, s, c) { C.beginPath(); C.arc(x, y, s * 0.5, 0, TAU); flat(c, OW * 0.6); C.beginPath(); C.arc(x - s * 0.15, y - s * 0.15, s * 0.16, 0, TAU); C.fillStyle = T || '#ffffff'; C.fill(); },
    discs(x, y, s, c) { for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { C.beginPath(); C.arc(x - s * 0.9 + j * s * 1.1, y - s * 0.55 + i * s * 0.62, s * 0.26, 0, TAU); flat(c, OW * 0.5); } },
    ring(x, y, s, c) { C.beginPath(); C.arc(x, y, s * 0.55, 0, TAU); C.lineWidth = s * 0.24; C.strokeStyle = T || c; C.stroke(); },
    v(x, y, s, c) { stroke(c, s * 0.28, [x - s * 0.9, y - s * 1.0, x - s * 0.05, y + s * 0.35, x + s * 0.7, y - s * 1.0]); },
    sun(x, y, s, c) { star(x, y, s * 0.9, 12, 0, 0.6); flat(c, OW * 0.5); },
    doom(x, y, s, c) { C.beginPath(); C.arc(x, y, s * 0.42, 0, TAU); flat(c, OW * 0.5); },
  };

  /* ---------- body parts ---------- */
  function torsoPath(S) {
    const b = B, x = S.shX, y = S.shY, h = S.hipY, sw = b.sh, wa = b.wa, wy = h - b.torso * 0.3, wx = x * 0.35, cy = y + b.torso * 0.3;
    C.beginPath();
    C.moveTo(x - sw * 0.8, y - 0.6);
    C.quadraticCurveTo(x, y - 1.0, x + sw * 0.75, y - 0.6);
    C.quadraticCurveTo(x + sw * 1.12, y - 0.3, x + sw * 1.06, y + 1.3);
    C.quadraticCurveTo(x + sw * 1.0, cy, wx + wa * 0.95, wy);
    C.quadraticCurveTo(wx + wa * 1.05, h - 0.4, wa * 1.08, h + 1.0);
    C.lineTo(-wa * 1.08, h + 1.0);
    C.quadraticCurveTo(wx - wa * 1.05, h - 0.4, wx - wa * 0.95, wy);
    C.quadraticCurveTo(x - sw * 1.02, cy, x - sw * 1.0, y + 1.3);
    C.quadraticCurveTo(x - sw * 1.08, y - 0.3, x - sw * 0.8, y - 0.6);
    C.closePath();
  }
  function torso(S) {
    const L = Lk, b = B, x = S.shX, y = S.shY, h = S.hipY, sw = b.sh;
    torsoPath(S); grad(L.torso, x + sw, y, x - sw, y + b.torso * 0.3);
    if (T) return;
    C.save(); torsoPath(S); C.clip();
    const R = (x0, y0, w, hh, c) => { C.fillStyle = c; C.fillRect(x0, y0, w, hh); };
    const lower = y + b.torso * 0.55;
    if (L.torso2 && L.torso2 !== L.torso) {
      const g = C.createLinearGradient(x + sw, 0, x - sw, 0), c2 = L.torso2;
      g.addColorStop(0, U.shade(c2, 0.18)); g.addColorStop(0.24, c2); g.addColorStop(0.62, c2); g.addColorStop(0.64, U.shade(c2, -0.3)); g.addColorStop(1, U.shade(c2, -0.3));
      C.fillStyle = g;
      if (L.pattern === 'armor') { C.beginPath(); C.moveTo(x + sw * 0.15, y + b.torso * 0.42); C.lineTo(x + sw * 1.2, y + b.torso * 0.42); C.lineTo(x + sw * 1.2, h + 1); C.lineTo(-b.wa * 0.2, h + 1); C.closePath(); C.fill(); }
      else C.fillRect(x - sw * 1.3, lower, sw * 2.6, h - lower + 2);
    }
    switch (L.pattern) {
      case 'stripes': { const n = 6, x0 = -b.wa - 1, w = (b.wa * 2 + 2) / n; for (let i = 0; i < n; i += 2) R(x0 + i * w + w * 0.5, lower, w * 0.95, h - lower + 2, L.stripe); break; }
      case 'rock': {
        C.strokeStyle = U.shade(L.torso, -0.42); C.lineWidth = 0.22; C.beginPath();
        for (let r = 0; r < 4; r++) for (let i = -3; i < 4; i++) { const px = x + i * 2.2 + (r % 2) * 1.1, py = y + r * b.torso / 3.6; C.moveTo(px, py); C.lineTo(px + 1.0, py + 1.5); C.lineTo(px + 2.2, py + 0.4); }
        C.stroke(); break;
      }
      case 'trim': stroke(L.trim, 0.45, [x + sw * 0.95, y + 0.5, wa(b) * 0.6, h]); stroke(L.trim, 0.35, [x - sw, y - 0.2, x + sw * 0.6, y - 0.2]); break;
      case 'robe': stroke(L.trim, 0.55, [x + sw * 0.15, y - 0.4, 0.4, h + 1]); stroke(L.trim, 0.4, [x - sw, y + 0.3, x + sw, y + 0.3]); break;
      case 'flame': { const t = TM * 6; C.fillStyle = '#fff2a8'; for (let i = 0; i < 5; i++) { const px = x - sw + i * sw * 0.5 + Math.sin(t + i) * 0.4; C.beginPath(); C.ellipse(px, y + b.torso * (0.3 + (i % 3) * 0.2), 0.35, 1.3, 0.3, 0, TAU); C.fill(); } break; }
      case 'muscle': {
        C.strokeStyle = U.shade(L.torso, -0.38); C.lineWidth = b.ow * 0.6; C.beginPath();
        C.moveTo(x - sw * 0.3, y + b.torso * 0.36); C.quadraticCurveTo(x + sw * 0.4, y + b.torso * 0.48, x + sw * 0.95, y + b.torso * 0.3);
        C.moveTo(x + sw * 0.25, y + b.torso * 0.45); C.lineTo(sw * 0.25, h - 0.5);
        for (let i = 0; i < 3; i++) { const yy = y + b.torso * (0.58 + i * 0.13); C.moveTo(x * 0.5 - sw * 0.15, yy); C.lineTo(x * 0.5 + sw * 0.75, yy - 0.2); }
        C.stroke(); break;
      }
      case 'armor': {
        C.strokeStyle = U.shade(L.torso, -0.45); C.lineWidth = 0.18; C.beginPath();
        C.moveTo(x - sw * 0.2, y + 0.4); C.lineTo(x + sw * 0.1, y + b.torso * 0.4); C.moveTo(x - sw, y + b.torso * 0.5); C.lineTo(x + sw, y + b.torso * 0.5);
        C.stroke(); break;
      }
      case 'web': {
        C.strokeStyle = U.shade(L.torso, -0.55); C.lineWidth = 0.12; C.beginPath();
        const ex = x + sw * 0.3, ey = y + b.torso * 0.32;
        for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; C.moveTo(ex, ey); C.lineTo(ex + Math.cos(a) * 12, ey + Math.sin(a) * 12); }
        for (const rr of [2.4, 4.6, 7]) { C.moveTo(ex + rr, ey); C.arc(ex, ey, rr, 0, TAU); }
        C.stroke(); break;
      }
      case 'strap': stroke(L.trim, 0.55, [x - sw, y + 0.3, x + sw * 0.9, h - 0.5]); stroke(L.trim, 0.55, [x + sw * 0.8, y + 0.3, -b.wa, h - 0.5]); break;
      case 'zip': stroke('#5a5e6a', 0.2, [x + sw * 0.55, y - 0.3, b.wa * 0.55, h]); break;
      default: break;
    }
    if (L.pattern !== 'robe' && L.pattern !== 'flame' && L.pattern !== 'muscle' && L.pattern !== 'rock') {
      C.strokeStyle = U.shade(col(L.torso), -0.36); C.lineWidth = 0.2; C.beginPath();
      C.moveTo(x - sw * 0.15, y + b.torso * 0.44); C.quadraticCurveTo(x + sw * 0.4, y + b.torso * 0.52, x + sw * 0.92, y + b.torso * 0.36); C.stroke();
    }
    if (L.sides) { C.fillStyle = L.sides; C.beginPath(); C.moveTo(x - sw * 1.2, y - 1); C.lineTo(x - sw * 0.45, y - 1); C.lineTo(-b.wa * 0.35, h + 1); C.lineTo(-b.wa * 1.3, h + 1); C.closePath(); C.fill(); }
    if (L.yoke) {
      C.fillStyle = L.yoke; C.beginPath(); C.moveTo(x - sw * 1.3, y - 1); C.lineTo(x + sw * 1.3, y - 1); C.lineTo(x + sw * 1.3, y + b.torso * 0.22);
      C.lineTo(x + sw * 0.25, y + b.torso * 0.52); C.lineTo(x - sw * 1.3, y + b.torso * 0.25); C.closePath(); C.fill();
    }
    if (L.briefs) { C.fillStyle = L.briefs; C.fillRect(-b.wa * 1.3, h - b.torso * 0.1, b.wa * 2.6, b.torso * 0.4); }
    if (L.belt) {
      C.fillStyle = L.belt; C.fillRect(-b.wa - 1, h - b.torso * 0.08, b.wa * 2 + 2, b.torso * 0.13);
      if (L.buckle) { C.fillStyle = L.buckle; C.beginPath(); if (L.hourglass) { C.moveTo(b.wa * 0.2, h - b.torso * 0.09); C.lineTo(b.wa * 0.85, h - b.torso * 0.09); C.lineTo(b.wa * 0.2, h + b.torso * 0.06); C.lineTo(b.wa * 0.85, h + b.torso * 0.06); } else GFX.rr(C, b.wa * 0.2, h - b.torso * 0.09, b.wa * 0.6, b.torso * 0.15, 0.2); C.fill(); }
    }
    C.restore();
    torsoPath(S); ink(OW * 0.55);
    if (L.collar) stroke(L.collar, b.torso * 0.08, [x - sw * 0.55, y - 0.2, x + sw * 0.3, y + 0.6, x + sw * 0.85, y - 0.2]);
    if (L.emblem && EMB[L.emblem]) EMB[L.emblem](x + sw * 0.32, y + b.torso * 0.3, sw * 0.42, L.emblemC || '#fff');
  }
  const wa = b => b.wa;

  function arm(A) {
    const L = Lk, b = B, big = b === BUILD.big;
    const hx = A.h[0] + sn(A.a2) * b.hand * 0.5, hy = A.h[1] + cs(A.a2) * b.hand * 0.5;
    const parts = [
      [A.s[0], A.s[1], A.e[0], A.e[1], b.arm[0], b.arm[1], L.ua, b.arm[0] * (big ? 1.16 : 1.1), 0.42],
      [A.e[0], A.e[1], A.h[0], A.h[1], b.fore[0], b.fore[1], L.fa, b.fore[0] * (big ? 1.14 : 1.06), 0.3],
    ];
    if (L.glove && L.glove !== L.fa) {
      const t = L.cuff ?? 0.45, cx = A.e[0] + (A.h[0] - A.e[0]) * t, cy = A.e[1] + (A.h[1] - A.e[1]) * t, rr = b.fore[0] + (b.fore[1] - b.fore[0]) * t;
      parts.push([cx, cy, A.h[0], A.h[1], rr * 1.08, b.fore[1] * 1.12, L.glove, 0, 0, false, true]);
    }
    parts.push([hx, hy, 0, 0, b.hand, 0, L.glove || L.fa, 0, 0, true]);
    chain(parts);
    if (L.rings) for (const t of [0.35, 0.6]) { const rx = A.e[0] + (A.h[0] - A.e[0]) * t, ry = A.e[1] + (A.h[1] - A.e[1]) * t; C.beginPath(); C.ellipse(rx, ry, b.fore[0] * 1.25, b.fore[0] * 0.55, (A.a2 + 90) * -D2R, 0, TAU); C.lineWidth = 0.32; C.strokeStyle = T || col(L.rings); C.stroke(); }
    if (L.rock && !T) { C.strokeStyle = U.shade(col(L.ua), -0.4); C.lineWidth = 0.18; C.beginPath(); for (const t of [0.3, 0.7]) { const px = A.s[0] + (A.e[0] - A.s[0]) * t, py = A.s[1] + (A.e[1] - A.s[1]) * t; C.moveTo(px - 1, py - 0.6); C.lineTo(px + 0.4, py + 0.4); C.lineTo(px + 1.2, py - 0.3); } C.stroke(); }
    return [hx, hy];
  }
  function leg(Lg) {
    const L = Lk, b = B, big = b === BUILD.big;
    const fx = sn(Lg.a2 + 90), fy = cs(Lg.a2 + 90), dx = sn(Lg.a2), dy = cs(Lg.a2), ft = b.foot * 0.55;
    const parts = [
      [Lg.h[0], Lg.h[1], Lg.k[0], Lg.k[1], b.leg[0], b.leg[1], L.thigh, b.leg[0] * (big ? 1.1 : 1.04), 0.35],
      [Lg.k[0], Lg.k[1], Lg.f[0], Lg.f[1], b.calf[0], b.calf[1], L.shin, b.calf[0] * 1.1, 0.28],
    ];
    if (L.briefs) { const t = 0.32, cx = Lg.h[0] + (Lg.k[0] - Lg.h[0]) * t, cy = Lg.h[1] + (Lg.k[1] - Lg.h[1]) * t; parts.splice(1, 0, [Lg.h[0], Lg.h[1], cx, cy, b.leg[0] * 1.06, b.leg[0] * 1.02, L.briefs, 0, 0, false, false]); }
    const bt = L.bootH ?? 0.42;
    if (L.boot && L.boot !== L.shin) { const t = bt, cx = Lg.k[0] + (Lg.f[0] - Lg.k[0]) * t, cy = Lg.k[1] + (Lg.f[1] - Lg.k[1]) * t, rr = b.calf[0] + (b.calf[1] - b.calf[0]) * t; parts.push([cx, cy, Lg.f[0], Lg.f[1], rr * 1.07, b.calf[1] * 1.14, L.boot, 0, 0, false, true]); }
    parts.push([Lg.f[0] - fx * 0.45 + dx * ft, Lg.f[1] - fy * 0.45 + dy * ft, Lg.f[0] + fx * b.toe + dx * ft * 1.1, Lg.f[1] + fy * b.toe + dy * ft * 1.1, b.calf[1] * 1.05, b.calf[1] * 0.72, L.boot || L.shin]);
    chain(parts);
    if (L.torn && !T) { // ragged trouser ends just below the knee
      const kx = Lg.k[0] + (Lg.f[0] - Lg.k[0]) * 0.18, ky = Lg.k[1] + (Lg.f[1] - Lg.k[1]) * 0.18, nx = cs(Lg.a2) * b.calf[0] * 1.15, ny = -sn(Lg.a2) * b.calf[0] * 1.15;
      C.beginPath(); C.moveTo(Lg.k[0] + nx, Lg.k[1] + ny);
      for (let i = 0; i <= 4; i++) { const u = i / 4, px = kx + nx * (1 - 2 * u), py = ky + ny * (1 - 2 * u); C.lineTo(px + dx * (i % 2 ? 1.2 : 0), py + dy * (i % 2 ? 1.2 : 0)); }
      C.lineTo(Lg.k[0] - nx, Lg.k[1] - ny); C.closePath(); C.fillStyle = col(L.torn); C.fill(); C.lineWidth = OW * 0.4; C.strokeStyle = OUT; C.stroke();
    }
  }
  function capeShape(S, r) {
    const L = Lk, b = B, x = S.shX, y = S.shY;
    const len = b.torso + b.thigh + 2.6 + (L.capeLen || 0) * 1.25;
    const a = r.cape + Math.sin(TM * 2.3) * 3, dx = sn(-a), dy = cs(-a), nx = dy, ny = -dx;
    const w0 = b.sh * 0.85, w1 = (L.capeW || 7) * b.sh / 7.2;
    const tx = x - b.sh * 0.25, ty = y + 0.1, bx = tx + dx * len, by = ty + dy * len;
    const bill = Math.min(1, Math.abs(a) / 60) * 1.8;
    C.beginPath();
    C.moveTo(tx - nx * w0, ty - ny * w0);
    C.quadraticCurveTo(tx + dx * len * 0.55 - nx * (w0 + w1) * 0.55 - dy * bill, ty + dy * len * 0.55 - ny * (w0 + w1) * 0.55 + dx * bill, bx - nx * w1, by - ny * w1);
    const n = 4;
    for (let i = 1; i <= n; i++) {
      const u = i / n, px = bx + nx * w1 * (2 * u - 1), py = by + ny * w1 * (2 * u - 1), wv = Math.sin(TM * 7 + i * 1.9) * 0.55 + (i % 2 ? 0.6 : -0.2);
      const mx = bx + nx * w1 * (2 * (u - 0.5 / n) - 1) + dx * wv, my = by + ny * w1 * (2 * (u - 0.5 / n) - 1) + dy * wv;
      C.quadraticCurveTo(mx, my, px, py);
    }
    C.quadraticCurveTo(tx + dx * len * 0.5 + nx * (w0 + w1) * 0.5, ty + dy * len * 0.5 + ny * (w0 + w1) * 0.5, tx + nx * w0, ty + ny * w0);
    C.closePath();
    return [tx, ty, bx, by, nx, ny];
  }
  function capeDraw(S, r) {
    const L = Lk;
    const [tx, ty, bx, by, nx, ny] = capeShape(S, r);
    grad(L.cape, tx + nx * 3, ty + ny * 3, bx - nx * 3, by - ny * 3);
    if (L.capeIn && !T) { capeShape(S, r); C.save(); C.clip(); C.fillStyle = U.shade(L.capeIn, -0.1); C.globalAlpha = 0.45; C.fillRect(tx - 30, ty - 30, 60, 60); C.restore(); }
  }
  function skirt(S) {
    const L = Lk, b = B, h = S.hipY, len = (L.skirtLen || 5) * (b === BUILD.big ? 1.6 : 1.3), wa0 = b.wa + 0.3;
    const xs = L.trunks ? [0] : [S.F.k[0], S.K.k[0], len > 8 ? S.F.f[0] : 0, len > 8 ? S.K.f[0] : 0];
    const lo = Math.min(-wa0 - 0.8, Math.min(...xs) - 1.2), hi = Math.max(wa0 + 0.8, Math.max(...xs) + 1.2);
    const by = h + len;
    C.beginPath(); C.moveTo(-wa0, h - 0.8); C.lineTo(wa0, h - 0.8); C.lineTo(hi, by);
    const n = 4; for (let i = 1; i <= n; i++) { const u = i / n, px = hi + (lo - hi) * u, wv = Math.sin(TM * 5 + i * 2.1) * 0.35; C.quadraticCurveTo(hi + (lo - hi) * (u - 0.5 / n), by + 0.8 + wv, px, by); }
    C.closePath(); grad(L.skirt, hi, h, lo, by);
    if (L.trim && !T) stroke(L.trim, 0.4, [hi - 0.2, by - 0.4, lo + 0.2, by - 0.4]);
  }
  function weapon(A, hp) {
    const L = Lk, b = B, [hx, hy] = hp, d = [sn(A.a2), cs(A.a2)], n = [d[1], -d[0]], sc = b === BUILD.big ? 1.35 : 1;
    switch (L.weapon) {
      case 'shield': {
        const cx = (A.e[0] + A.h[0]) / 2 + 1.1, cy = (A.e[1] + A.h[1]) / 2, r = 3.7;
        C.beginPath(); C.ellipse(cx, cy, r * 0.9, r, 0, 0, TAU); grad('#c8202a', cx + r, cy - r, cx - r, cy + r);
        if (!T) {
          C.beginPath(); C.ellipse(cx, cy, r * 0.66, r * 0.74, 0, 0, TAU); C.fillStyle = '#eef0f4'; C.fill();
          C.beginPath(); C.ellipse(cx, cy, r * 0.46, r * 0.52, 0, 0, TAU); C.fillStyle = '#c8202a'; C.fill();
          C.beginPath(); C.ellipse(cx, cy, r * 0.28, r * 0.31, 0, 0, TAU); C.fillStyle = '#2a49b8'; C.fill();
          star(cx, cy, r * 0.27, 5, -PI / 2); C.fillStyle = '#ffffff'; C.fill();
          C.beginPath(); C.ellipse(cx + r * 0.35, cy - r * 0.45, r * 0.3, r * 0.12, -0.6, 0, TAU); C.fillStyle = 'rgba(255,255,255,0.35)'; C.fill();
        }
        break;
      }
      case 'hammer': {
        const ex = hx + d[0] * 3.6 * sc, ey = hy + d[1] * 3.6 * sc;
        limb(hx - d[0] * 1.2, hy - d[1] * 1.2, ex, ey, 0.42, 0.42, '#5a3a22');
        const hw = 2.5 * sc, hl = 1.6 * sc;
        poly([ex + n[0] * hw, ey + n[1] * hw, ex + n[0] * hw + d[0] * hl * 1.9, ey + n[1] * hw + d[1] * hl * 1.9, ex - n[0] * hw + d[0] * hl * 1.9, ey - n[1] * hw + d[1] * hl * 1.9, ex - n[0] * hw, ey - n[1] * hw]);
        grad('#9aa3b0', ex + n[0] * hw, ey + n[1] * hw, ex - n[0] * hw, ey - n[1] * hw);
        if (!T) stroke('#c9ced6', 0.25, [ex + n[0] * hw * 0.8 + d[0] * 0.5, ey + n[1] * hw * 0.8 + d[1] * 0.5, ex - n[0] * hw * 0.8 + d[0] * 0.5, ey - n[1] * hw * 0.8 + d[1] * 0.5]);
        break;
      }
      case 'claws': {
        const len = Lk.clawLen || 4.2;
        for (const o of [-0.55, 0, 0.55]) { C.beginPath(); C.moveTo(hx + n[0] * o, hy + n[1] * o); C.lineTo(hx + d[0] * len + n[0] * o * 1.5, hy + d[1] * len + n[1] * o * 1.5); C.lineWidth = 0.55; C.strokeStyle = T || OUT; C.stroke(); C.lineWidth = 0.28; C.strokeStyle = T || '#e8edf4'; C.stroke(); }
        break;
      }
      case 'staff': {
        limb(hx - d[0] * 4, hy - d[1] * 4, hx + d[0] * 6.5, hy + d[1] * 6.5, 0.4, 0.4, '#d8b23a');
        const tx = hx + d[0] * 7.4, ty = hy + d[1] * 7.4;
        poly([tx - n[0] * 1.2, ty - n[1] * 1.2, tx + d[0] * 2.6, ty + d[1] * 2.6, tx + n[0] * 0.4, ty + n[1] * 0.4]); flat('#c9ced6', OW * 0.6);
        circ(tx - d[0] * 0.6, ty - d[1] * 0.6, 0.75, '#56c8ff');
        break;
      }
      case 'sword': {
        const len = 8.5;
        poly([hx + n[0] * 0.55, hy + n[1] * 0.55, hx + d[0] * len + n[0] * 0.2, hy + d[1] * len + n[1] * 0.2, hx + d[0] * (len + 1.4), hy + d[1] * (len + 1.4), hx + d[0] * len - n[0] * 0.3, hy + d[1] * len - n[1] * 0.3, hx - n[0] * 0.55, hy - n[1] * 0.55]);
        flat('#1a221c', OW * 0.7);
        if (!T) stroke('#5be38a', 0.22, [hx + d[0] * 1 + n[0] * 0.3, hy + d[1] * 1 + n[1] * 0.3, hx + d[0] * len, hy + d[1] * len]);
        stroke('#3d3d3d', 0.5, [hx - n[0] * 1.3, hy - n[1] * 1.3, hx + n[0] * 1.3, hy + n[1] * 1.3]);
        break;
      }
      case 'gauntlet': {
        circ(hx, hy, b.hand * 1.22, '#e2b33c');
        if (!T) [['#7a5cff', -0.5, -0.4], ['#ff3a5a', 0.1, -0.6], ['#3a9bff', 0.6, -0.3], ['#ffd23a', 0.5, 0.35], ['#3affb0', -0.2, 0.45], ['#ff8a1f', 0, 0]].forEach(([c, ox, oy]) => { C.beginPath(); C.arc(hx + ox * b.hand, hy + oy * b.hand, b.hand * 0.2, 0, TAU); C.fillStyle = c; C.fill(); });
        break;
      }
      case 'fire': break;
      default: break;
    }
  }

  /* ---------- one figure ---------- */
  /* o: t (seconds, for flutter), tint (one colour for everything: silhouettes, flashes), bare (no weapon in hand),
     glow (draw only the light-giving parts, onto the light layer), power (a move is charging: light the hands) */
  function draw(c, def, r, o = {}) {
    C = c; Lk = def.look; B = BUILD[def.build || 'normal']; T = o.tint || null; TM = o.t || 0; OW = B.ow * 2; O = o; DK = false;
    const S = skel(B, r), L = Lk;
    c.save();
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (r.rot > 0.5) {
      const u = Math.min(1, r.rot / 90), py = -B.hip;
      c.translate(0, (B.hip - B.sh * 0.95) * u + py); c.rotate(-r.rot * D2R); c.translate(0, -py);
    }
    if (o.glow) { glowPass(S, r); c.restore(); return; }
    if (L.back && EXT.back[L.back]) EXT.back[L.back](S, r);
    if (L.cape) capeDraw(S, r);
    if (L.hairStyle === 'long' || L.hairStyle === 'mid' || L.head === 'tiara' || L.head === 'horns') if (L.hair) backHair(S, L);
    DK = true; arm(S.AB); leg(S.K); DK = false;
    torso(S);
    leg(S.F);
    if (L.skirt) skirt(S);
    limb(S.shX + 0.2, S.shY + 0.4, S.hx - 0.1, S.hy + B.head * 0.55, B.head * 0.36, B.head * 0.33, L.neck || L.skin || L.mask || L.hood);
    (EXT.head[L.head] || HEAD[L.head] || HEAD.face)(S.hx, S.hy, B.head, L);
    if (L.collarUp) { const x = S.shX, y = S.shY; C.beginPath(); C.moveTo(x - B.sh * 0.9, y + 0.6); C.quadraticCurveTo(x - B.sh * 1.4, y - 4.2, x - B.sh * 0.2, y - 5.6); C.lineTo(x + B.sh * 0.05, y - 1.0); C.closePath(); grad(L.collarUp, x, y - 5, x - B.sh, y); }
    if (L.mid && EXT.mid[L.mid]) EXT.mid[L.mid](S, r);
    const hp = arm(S.AF);
    if (!o.bare) { if (EXT.weapon[L.weapon]) EXT.weapon[L.weapon](S.AF, hp); else weapon(S.AF, hp); }
    if (L.over && EXT.over[L.over]) EXT.over[L.over](S, r);
    c.restore();
    return S;
  }
  /* parts supplied by other files (cast.js): each is called with the painting kit while a figure is being drawn */
  const EXT = { head: {}, weapon: {}, back: {}, mid: {}, over: {}, glow: {} };
  const kit = {
    get c() { return C; }, get b() { return B; }, get L() { return Lk; }, get tint() { return T; }, get t() { return TM; }, get ow() { return OW; }, get o() { return O; },
    OUT, sn, cs, tone, col, ink, flat, fillOnly, grad, seg, limb, circ, stroke, poly, star, skull, headFill, eyeDot, mouth, face,
  };
  function extend(parts) { for (const k in parts) Object.assign(EXT[k], typeof parts[k] === 'function' ? parts[k](kit) : parts[k]); }

  /* the parts that give off light, drawn additively */
  function glowPass(S, r) {
    const L = Lk, b = B, R = b.head, g = C, t = TM, o = O;
    const eye = (dx, dy, rad, cl, a = 1) => GFX.hot(g, S.hx + R * dx, S.hy + R * dy, rad, cl, a);
    if (L.glowEyes) {
      const ge = L.glowEyes;
      if (L.head === 'helm' || L.head === 'robot') { eye(0.68, -0.14, R * 0.55, ge, 0.85); if (L.head === 'robot') eye(0.66, 0.55, R * 0.42, ge, 0.6); }
      else if (L.head === 'hood') eye(0.36, 0.05, R * 0.5, ge, 0.9);
      else if (L.head === 'face') eye(0.6, -0.08, R * 0.5, ge, 0.9);
      else { eye(0.5, -0.15, R * 0.5, ge, 0.85); eye(0.02, -0.17, R * 0.32, ge, 0.5); }
    }
    const ex = S.shX + b.sh * 0.32, ey = S.shY + b.torso * 0.3;
    if (L.emblem === 'arc') GFX.hot(g, ex, ey, b.sh * 0.62, '#9ff7ff', 0.8);
    if (L.emblem === 'amulet') GFX.dot(g, ex, ey, b.sh * 0.6, '#5dff9a', 0.8);
    if (L.emblem === 'core' && L.emblemC && L.glowCore) GFX.hot(g, ex, ey, b.sh * 0.55, L.emblemC, 0.8);
    const hand = A => [A.h[0] + sn(A.a2) * b.hand * 0.5, A.h[1] + cs(A.a2) * b.hand * 0.5];
    const hf = hand(S.AF), hb = hand(S.AB);
    if (L.handGlow) { const a = o.power ? 0.9 : 0.3 + Math.sin(t * 5) * 0.06; GFX.dot(g, hf[0], hf[1], b.hand * (o.power ? 4.2 : 2.1), L.handGlow, a); GFX.dot(g, hb[0], hb[1], b.hand * (o.power ? 3.2 : 1.7), L.handGlow, a * 0.75); }
    if (o.power && o.powerC) { GFX.hot(g, hf[0], hf[1], b.hand * 4.5, o.powerC, 0.9); GFX.dot(g, hb[0], hb[1], b.hand * 3, o.powerC, 0.6); }
    if (L.weapon === 'staff' && !o.bare) { const d = [sn(S.AF.a2), cs(S.AF.a2)]; GFX.hot(g, hf[0] + d[0] * 6.8, hf[1] + d[1] * 6.8, 2.4, '#56c8ff', 0.9); }
    if (L.weapon === 'gauntlet') GFX.dot(g, hf[0], hf[1], b.hand * 3.4, '#c58aff', 0.55 + Math.sin(t * 4) * 0.15);
    if (L.weapon === 'sword' && !o.bare) { const d = [sn(S.AF.a2), cs(S.AF.a2)]; for (let i = 2; i <= 8; i += 3) GFX.dot(g, hf[0] + d[0] * i, hf[1] + d[1] * i, 1.6, '#5be38a', 0.5); }
    if (L.rings) for (const tt of [0.35, 0.6]) GFX.dot(g, S.AF.e[0] + (S.AF.h[0] - S.AF.e[0]) * tt, S.AF.e[1] + (S.AF.h[1] - S.AF.e[1]) * tt, 2.2, '#4ab8ff', 0.55);
    if (L.kinetic && o.kin > 0) {
      const a = Math.min(1, o.kin / 30);
      g.save(); g.globalAlpha = a; g.strokeStyle = L.kinetic; g.lineWidth = 0.35;
      g.beginPath(); g.moveTo(S.shX - b.sh * 0.5, S.shY + 0.5); g.lineTo(S.shX + b.sh * 0.35, S.shY + b.torso * 0.45); g.lineTo(S.shX + b.sh * 0.9, S.shY + 0.3);
      for (const A of [S.AF]) { g.moveTo(A.s[0], A.s[1]); g.lineTo(A.e[0], A.e[1]); g.lineTo(A.h[0], A.h[1]); }
      g.moveTo(S.F.h[0], S.F.h[1]); g.lineTo(S.F.k[0], S.F.k[1]); g.lineTo(S.F.f[0], S.F.f[1]);
      g.stroke(); g.restore();
      GFX.dot(g, S.shX, S.shY + b.torso * 0.4, b.sh * 3, L.kinetic, a * 0.35);
    }
    const aura = o.aura || L.aura;
    if (aura) {
      const col = aura === 'flame' ? ['#ff8a1f', '#ffcf3a'] : aura === 'rage' ? ['#7aff4a', '#ff4a2a'] : aura === 'void' ? ['#ff2050', '#7a1aff'] : aura === 'sun' ? ['#ffd76a', '#fff3b0'] : aura === 'binary' ? ['#ffd76a', '#ff9b2f'] : aura === 'doom' ? ['#3aff7a', '#b8ffd0'] : aura === 'odin' ? ['#ffe27a', '#bff6ff'] : ['#ffe27a', '#9ff7ff'];
      const pts = aura === 'sun' ? [[S.shX, S.shY + b.torso * 0.4], [0, S.hipY], S.AF.h, S.F.k, S.K.k] : [[S.hx, S.hy], [S.shX, S.shY + b.torso * 0.4], [0, S.hipY], S.AF.h, S.AB.h, S.F.k, S.K.k, S.F.f, S.K.f, S.AF.e];
      const strong = aura === 'flame' || aura === 'binary' || aura === 'gold' || aura === 'void' || aura === 'doom' || aura === 'odin';
      const rk = b === BUILD.big ? 0.75 : 1;
      pts.forEach((p, i) => {
        const fl = 0.75 + Math.sin(t * 9 + i * 1.7) * 0.25;
        GFX.dot(g, p[0], p[1] - (aura === 'flame' ? 1.2 : 0), b.sh * rk * (strong ? 1.35 : 1.05) * fl, col[i % 2], aura === 'flame' ? 0.36 : aura === 'gold' ? 0.13 : strong ? 0.26 : 0.16);
      });
      if (aura === 'flame') for (let i = 0; i < 4; i++) { const ph = (t * 1.6 + i / 4) % 1; GFX.dot(g, S.hx + Math.sin(t * 7 + i) * 2, S.hy - 2 - ph * 9, 2.6 * (1 - ph), '#ffb03a', 0.8 * (1 - ph)); }
      if (aura === 'gold') { GFX.dot(g, S.hx, S.hy, R * 3.2, '#fff3b0', 0.1); g.save(); g.globalAlpha *= 0.55 + Math.sin(t * 2.4) * 0.15; g.strokeStyle = '#ffe9a0'; g.lineWidth = 0.7; g.beginPath(); g.arc(S.hx - R * 0.5, S.hy - R * 0.2, R * 2.1, 0, Math.PI * 2); g.stroke(); g.restore(); }
    }
    if (L.head === 'flame') GFX.dot(g, S.hx, S.hy - R * 0.4, R * 2.2, '#ffb03a', 0.45);
    if (L.light && EXT.glow[L.light]) EXT.glow[L.light](S, r, hf, hb);
  }

  /* ---------- menus and portraits ---------- */
  const height = def => { const b = BUILD[def.build || 'normal']; return b.hip + b.torso + b.neck + b.head * 2; };
  /* a figure in a fixed pose, feet at (x, y) */
  const tmpR = rig();
  function figure(c, def, pose, fr, x, y, sc = 1, face = 1, o = {}) {
    target(pose, fr, tmpR);
    c.save(); c.translate(x, y); c.scale(sc * face, sc); draw(c, def, tmpR, o); c.restore();
  }
  const portraits = new Map();
  /* head-and-shoulders picture, 128 px square, facing right */
  function portrait(def) {
    let p = portraits.get(def.id);
    if (p) return p;
    p = U.canvas(128, 128);
    const c = p.getContext('2d'), b = BUILD[def.build || 'normal'], r = rig();
    target('idle', 0, r); r.aF0 = 20; r.aF1 = 40; r.aB0 = 10; r.aB1 = 40;
    const S = skel(b, r), s = 30 / b.head;
    c.translate(60 - S.hx * s, 58 - S.hy * s); c.scale(s, s);
    draw(c, def, r, { t: 0.3 });
    const gc = U.canvas(128, 128), gx = gc.getContext('2d');
    gx.translate(60 - S.hx * s, 58 - S.hy * s); gx.scale(s, s); gx.globalCompositeOperation = 'lighter';
    draw(gx, def, r, { t: 0.3, glow: true });
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.8; c.drawImage(gc, 0, 0);
    portraits.set(def.id, p);
    return p;
  }

  /* an image filled flat with one colour (locked portraits, silhouettes) */
  const tints = new Map();
  function tintImg(img, col) {
    let m = tints.get(img); if (!m) { m = new Map(); tints.set(img, m); }
    let c = m.get(col);
    if (!c) { c = U.canvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); m.set(col, c); }
    return c;
  }

  return { POSE, BUILD, extend, rig, target, approach, draw, figure, portrait, height, skel, tintImg, frames: pose => (POSE[pose] || POSE.idle).length };
})();
