/* cast.js — the original cast, made for this game: the Lamplighters (five heroes) and the Hollow Court (five
   villains). Everything about them lives here: their looks (heads, wings, weapons and lights plugged into sprites.js),
   their projectiles and strikes (plugged into fx.js), the two move kinds only they use, and their roster entries. */
'use strict';

/* ======================= looks ======================= */
SPR.extend({
  head: K => ({
    /* Kilnheart: a squat clay kiln with a chimney and an arched fire door */
    kiln(x, y, R, L) {
      const { c } = K;
      K.poly([x - R * 0.42, y - R * 0.9, x - R * 0.36, y - R * 1.75, x + R * 0.12, y - R * 1.75, x + R * 0.16, y - R * 0.9]); K.grad(K.tone(L.clay, -0.15), x + R, y - R, x - R, y);
      c.beginPath(); c.moveTo(x - R * 1.15, y + R * 0.95); c.bezierCurveTo(x - R * 1.35, y - R * 0.5, x - R * 0.75, y - R * 1.15, x, y - R * 1.15);
      c.bezierCurveTo(x + R * 0.85, y - R * 1.15, x + R * 1.3, y - R * 0.4, x + R * 1.12, y + R * 0.95); c.closePath(); K.grad(L.clay, x + R, y - R, x - R, y + R);
      /* glaze running down from the rim */
      c.beginPath(); c.moveTo(x - R * 0.98, y - R * 0.4); c.quadraticCurveTo(x - R * 0.7, y - R * 1.12, x, y - R * 1.12); c.quadraticCurveTo(x + R * 0.8, y - R * 1.12, x + R * 1.02, y - R * 0.45);
      c.quadraticCurveTo(x + R * 0.86, y - R * 0.1, x + R * 0.72, y - R * 0.5); c.quadraticCurveTo(x + R * 0.4, y - R * 0.2, x + R * 0.24, y - R * 0.6); c.quadraticCurveTo(x - R * 0.05, y + R * 0.15, x - R * 0.3, y - R * 0.55);
      c.quadraticCurveTo(x - R * 0.62, y + R * 0.1, x - R * 0.98, y - R * 0.4); c.closePath(); K.flat(L.glaze, K.ow * 0.6);
      c.beginPath(); c.moveTo(x + R * 0.12, y + R * 0.78); c.lineTo(x + R * 0.12, y + R * 0.22); c.quadraticCurveTo(x + R * 0.52, y - R * 0.3, x + R * 0.94, y + R * 0.22); c.lineTo(x + R * 0.94, y + R * 0.78); c.closePath(); K.flat('#ff9a3a', K.ow * 0.8);
      if (!K.tint) for (let i = 0; i < 3; i++) K.stroke('#3a1a10', R * 0.09, [x + R * (0.32 + i * 0.21), y + R * 0.05, x + R * (0.32 + i * 0.21), y + R * 0.78]);
    },
    /* Foldwren: a bird folded from one sheet of paper */
    fold(x, y, R, L) {
      const p = (pts, col) => { K.poly(pts.map((v, i) => (i % 2 ? y : x) + v * R)); K.flat(col, K.ow * 0.6); };
      p([-0.5, -0.4, -2.3, -1.7, -1.5, -0.55, -2.5, -0.6, -0.7, 0.3], L.crest);
      p([-0.9, 0.5, -0.8, -0.7, 0.1, -1.15, 0.75, -0.55, 0.7, 0.5, 0.1, 1.0], L.paper);
      p([0.1, -1.15, 0.75, -0.55, 0.05, -0.1, -0.8, -0.7], K.tone(L.paper, 0.4));
      p([-0.9, 0.5, -0.8, -0.7, 0.05, -0.1, 0.1, 1.0], K.tone(L.paper, -0.16));
      p([0.62, -0.42, 1.95, 0.28, 0.68, 0.4], L.crest); p([0.68, 0.4, 1.95, 0.28, 0.72, 0.02], K.tone(L.crest, -0.25));
      K.poly([x + R * 0.18, y - R * 0.2, x + R * 0.64, y - R * 0.36, x + R * 0.58, y + R * 0.02]); K.fillOnly('#1c2340');
    },
    /* Bellwether: white curls and a pair of bronze ram horns */
    ram(x, y, R, L) {
      const { c } = K;
      K.face(x, y, R, Object.assign({}, L, { hairStyle: 'bald' }));
      for (const [a, b, r] of [[-0.95, 0.1, 0.42], [-0.95, -0.45, 0.48], [-0.6, -0.9, 0.5], [-0.1, -1.08, 0.48], [0.38, -0.95, 0.4]]) { c.beginPath(); c.arc(x + R * a, y + R * b, R * r, 0, TAU); K.grad(L.hair, x + R, y - R, x - R, y); }
      c.beginPath(); for (let i = 0; i <= 26; i++) { const u = i / 26, a = -1.9 - u * 5.4, r = R * (1.12 - u * 0.86); const px = x - R * 0.42 + Math.cos(a) * r, py = y - R * 0.12 + Math.sin(a) * r; i ? c.lineTo(px, py) : c.moveTo(px, py); }
      c.lineWidth = R * 0.52; c.strokeStyle = K.tint || K.OUT; c.stroke(); c.lineWidth = R * 0.34; c.strokeStyle = K.tint || K.col(L.horn); c.stroke();
      if (!K.tint) { c.lineWidth = R * 0.1; c.strokeStyle = U.shade(L.horn, 0.45); c.stroke(); }
    },
    /* Orrery: a glass globe with a small sun inside, held by a brass meridian */
    globe(x, y, R, L) {
      const { c } = K;
      c.beginPath(); c.arc(x + R * 0.05, y - R * 0.15, R * 1.2, 0, TAU); K.ink(); c.fillStyle = K.tint || '#141038'; c.fill();
      if (!K.tint) {
        const g = c.createRadialGradient(x + R * 0.05, y - R * 0.15, 0, x, y, R * 1.2); g.addColorStop(0, '#fff6d0'); g.addColorStop(0.24, '#ffc24a'); g.addColorStop(0.42, '#6a3aa0'); g.addColorStop(1, 'rgba(20,16,56,0)');
        c.fillStyle = g; c.fill(); c.fillStyle = '#e8ecff'; const r = U.seeded(11); for (let i = 0; i < 9; i++) { const a = r() * TAU, d = R * (0.62 + r() * 0.45); c.beginPath(); c.arc(x + Math.cos(a) * d, y - R * 0.15 + Math.sin(a) * d, R * 0.045, 0, TAU); c.fill(); }
        c.beginPath(); c.ellipse(x - R * 0.35, y - R * 0.75, R * 0.34, R * 0.14, -0.6, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
      }
      for (const [w, col] of [[0.34, K.OUT], [0.2, L.brass]]) { c.beginPath(); c.ellipse(x + R * 0.05, y - R * 0.15, R * 0.42, R * 1.28, 0.35, 0, TAU); c.lineWidth = R * w; c.strokeStyle = K.tint || col; c.stroke(); }
      K.poly([x - R * 0.8, y + R * 1.25, x - R * 0.55, y + R * 0.8, x + R * 0.65, y + R * 0.8, x + R * 0.9, y + R * 1.25]); K.flat(L.brass, K.ow * 0.7);
    },
    /* Nightline: a conductor's cap over a calm grey face */
    cap(x, y, R, L) {
      const { c } = K;
      K.face(x, y, R, Object.assign({}, L, { hairStyle: 'mid' }));
      c.beginPath(); c.moveTo(x - R * 1.0, y - R * 0.45); c.lineTo(x - R * 1.3, y - R * 1.35); c.quadraticCurveTo(x - R * 0.1, y - R * 1.95, x + R * 1.05, y - R * 1.4); c.lineTo(x + R * 0.95, y - R * 0.5); c.closePath(); K.grad(L.cloth, x + R, y - R * 2, x - R, y);
      K.poly([x - R * 1.02, y - R * 0.42, x - R * 1.08, y - R * 0.76, x + R * 1.0, y - R * 0.82, x + R * 0.95, y - R * 0.46]); K.flat(L.band, K.ow * 0.5);
      c.beginPath(); c.moveTo(x + R * 0.3, y - R * 0.5); c.quadraticCurveTo(x + R * 1.1, y - R * 0.72, x + R * 1.7, y - R * 0.2); c.quadraticCurveTo(x + R * 1.0, y - R * 0.34, x + R * 0.3, y - R * 0.5); K.flat('#0e1220', K.ow * 0.7);
      K.circ(x + R * 0.62, y - R * 1.08, R * 0.22, L.brass);
    },
    /* Magistrate Ink: a glass inkwell, two pale slits for eyes and a quill for a plume */
    inkwell(x, y, R, L) {
      const { c } = K;
      c.beginPath(); c.moveTo(x - R * 0.1, y - R * 1.0); c.quadraticCurveTo(x - R * 1.6, y - R * 1.9, x - R * 2.6, y - R * 3.3); c.quadraticCurveTo(x - R * 0.7, y - R * 3.1, x + R * 0.15, y - R * 1.0); c.closePath(); K.grad(L.quill, x, y - R * 3, x - R * 2, y - R);
      K.stroke(K.OUT, R * 0.08, [x, y - R, x - R * 1.1, y - R * 2.2, x - R * 2.3, y - R * 3.1]);
      K.poly([x - R * 0.5, y - R * 0.7, x - R * 0.55, y - R * 1.2, x + R * 0.6, y - R * 1.2, x + R * 0.55, y - R * 0.7]); K.flat(L.brass, K.ow * 0.8);
      c.beginPath(); c.moveTo(x - R * 0.5, y - R * 0.72); c.lineTo(x + R * 0.55, y - R * 0.72); c.quadraticCurveTo(x + R * 1.3, y - R * 0.3, x + R * 1.12, y + R * 0.95); c.lineTo(x - R * 1.05, y + R * 0.95); c.quadraticCurveTo(x - R * 1.2, y - R * 0.3, x - R * 0.5, y - R * 0.72); c.closePath(); K.grad(L.glass, x + R, y - R, x - R, y + R);
      if (!K.tint) {
        c.save(); c.clip(); const w = Math.sin(K.t * 3) * R * 0.08; c.beginPath(); c.moveTo(x - R * 1.4, y - R * 0.3 + w); c.quadraticCurveTo(x, y - R * 0.12 - w * 2, x + R * 1.4, y - R * 0.3 - w); c.lineTo(x + R * 1.4, y + R * 2); c.lineTo(x - R * 1.4, y + R * 2); c.fillStyle = '#0c0a14'; c.fill(); c.restore();
        K.poly([x + R * 0.1, y + R * 0.06, x + R * 0.42, y + R * 0.2, x + R * 0.12, y + R * 0.26]); c.fillStyle = '#f4ecd0'; c.fill(); K.poly([x + R * 1.0, y + R * 0.02, x + R * 0.62, y + R * 0.2, x + R * 0.98, y + R * 0.24]); c.fill();
        c.beginPath(); c.ellipse(x - R * 0.72, y + R * 0.1, R * 0.1, R * 0.5, 0.1, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fill();
      }
    },
    /* Mournglory: a trumpet flower turned toward whoever it is mourning, under a black veil */
    bloom(x, y, R, L) {
      const { c } = K, sw = Math.sin(K.t * 2) * R * 0.06;
      c.beginPath(); c.moveTo(x - R * 0.2, y - R * 0.9); c.quadraticCurveTo(x - R * 1.9, y - R * 0.8, x - R * 1.9, y + R * 2.6); c.quadraticCurveTo(x - R * 1.1, y + R * 2.1, x - R * 0.4, y + R * 2.4); c.lineTo(x + R * 0.1, y + R * 0.4); c.closePath(); K.grad(L.veil, x, y - R, x - R * 1.6, y + R * 2);
      K.poly([x - R * 1.0, y + R * 0.7, x - R * 0.9, y - R * 0.35, x + R * 0.5, y - R * 0.9, x + R * 0.5, y + R * 0.9]); K.grad(K.tone(L.petal, -0.2), x, y - R, x, y + R);
      for (let i = 0; i < 5; i++) { const a = -1.9 + i * 0.95, cx = x + R * 0.55 + Math.cos(a) * R * 0.35, cy = y + Math.sin(a) * R * 1.0 + sw; c.beginPath(); c.ellipse(cx, cy, R * 0.5, R * 0.66, a + 1.57, 0, TAU); K.grad(L.petal, cx + R * 0.5, cy - R * 0.5, cx - R * 0.5, cy + R * 0.6); }
      c.beginPath(); c.ellipse(x + R * 0.68, y + sw, R * 0.42, R * 0.72, 0, 0, TAU); K.flat('#f3e6ff', K.ow * 0.5); c.beginPath(); c.ellipse(x + R * 0.72, y + sw, R * 0.2, R * 0.4, 0, 0, TAU); K.fillOnly('#ffd84a');
    },
    /* Rustmother: a car crusher's jaws under one headlamp */
    crusher(x, y, R, L) {
      const { c } = K, bite = Math.abs(Math.sin(K.t * 1.6)) * R * 0.14;
      K.poly([x - R * 1.0, y + R * 0.3, x + R * 1.25, y + R * 0.42 + bite, x + R * 1.15, y + R * 1.15 + bite, x - R * 0.9, y + R * 1.05]); K.grad(L.steel, x + R, y, x - R, y + R);
      K.poly([x - R * 1.2, y + R * 0.4, x - R * 1.2, y - R * 1.0, x + R * 0.9, y - R * 1.1, x + R * 1.4, y - R * 0.5, x + R * 1.35, y + R * 0.22, x - R * 0.7, y + R * 0.4]); K.grad(L.paint, x + R, y - R, x - R, y + R * 0.4);
      if (!K.tint) { c.save(); c.clip(); c.fillStyle = '#1c1a1e'; for (let i = 0; i < 4; i++) { K.poly([x - R * (1.4 - i * 0.8), y + R * 0.45, x - R * (1.1 - i * 0.8), y - R * 0.02, x - R * (0.75 - i * 0.8), y - R * 0.02, x - R * (1.05 - i * 0.8), y + R * 0.45]); c.fill(); } c.restore(); }
      for (let i = 0; i < 4; i++) { const tx = x - R * 0.35 + i * R * 0.45; K.poly([tx, y + R * 0.26, tx + R * 0.36, y + R * 0.24, tx + R * 0.18, y + R * 0.62]); K.flat('#d8dce2', K.ow * 0.45); }
      K.circ(x + R * 0.55, y - R * 0.5, R * 0.4, '#3a3e46'); c.beginPath(); c.arc(x + R * 0.6, y - R * 0.5, R * 0.27, 0, TAU); K.fillOnly('#fff2b8');
    },
    /* Vitrine: a pointed church window worn as a helm */
    lancet(x, y, R, L) {
      const { c } = K, shape = () => { c.beginPath(); c.moveTo(x - R * 0.85, y + R * 1.0); c.lineTo(x - R * 0.95, y - R * 0.4); c.quadraticCurveTo(x - R * 0.8, y - R * 1.3, x + R * 0.1, y - R * 2.0); c.quadraticCurveTo(x + R * 0.95, y - R * 1.3, x + R * 1.0, y - R * 0.4); c.lineTo(x + R * 0.85, y + R * 1.0); c.closePath(); };
      shape(); K.grad(L.panes[0], x + R, y - R, x - R, y + R); if (K.tint) return;
      c.save(); shape(); c.clip();
      const m = [[-1, -2, 0.1, -1.0], [0.1, -2, 1.1, -0.95], [-1, -1.0, -0.2, 0.1], [0.45, -0.95, 1.1, 0.0], [-1, 0.1, 0.15, 1.1], [0.15, 0.2, 1.1, 1.1]];
      m.forEach(([a, b, d, e], i) => { c.fillStyle = L.panes[(i + 1) % L.panes.length]; c.fillRect(x + a * R, y + b * R, (d - a) * R, (e - b) * R); });
      c.fillStyle = '#fff3cf'; K.poly([x + R * 0.12, y - R * 0.28, x + R * 1.0, y - R * 0.36, x + R * 0.94, y - R * 0.04, x + R * 0.16, y + R * 0.06]); c.fill();
      c.strokeStyle = '#15131c'; c.lineWidth = R * 0.12; c.beginPath(); for (const [a, b, d, e] of [[0.1, -2, 0.1, 1.1], [-1, -1, 1.1, -0.95], [-1, 0.1, 1.1, 0.16], [-0.2, -1, -0.2, 0.1]]) { c.moveTo(x + a * R, y + b * R); c.lineTo(x + d * R, y + e * R); } c.stroke(); c.restore(); shape(); K.ink(K.ow * 0.8);
    },
    /* a snuffer: a brass candle-snuffer pulled down over nothing at all */
    snuffer(x, y, R, L) {
      const { c } = K;
      c.beginPath(); c.moveTo(x - R * 1.25, y + R * 0.95); c.quadraticCurveTo(x - R * 0.75, y - R * 0.8, x - R * 0.12, y - R * 1.9); c.quadraticCurveTo(x + R * 0.1, y - R * 2.1, x + R * 0.3, y - R * 1.9); c.quadraticCurveTo(x + R * 0.8, y - R * 0.8, x + R * 1.35, y + R * 0.95); c.closePath(); K.grad(L.brass, x + R, y - R, x - R, y + R);
      c.beginPath(); c.ellipse(x + R * 0.05, y + R * 0.95, R * 1.32, R * 0.34, 0, 0, TAU); K.flat('#0c0e1a', K.ow * 0.8); K.circ(x + R * 0.1, y - R * 2.1, R * 0.26, L.brass);
      if (!K.tint) for (const e of [0.2, 0.75]) { c.beginPath(); c.arc(x + R * e, y + R * 0.98, R * 0.13, 0, TAU); c.fillStyle = '#9fe0ff'; c.fill(); }
    },
    /* a clerk of the Court: a sheaf of paper with one blot that watches you */
    sheaf(x, y, R, L) {
      const { c } = K;
      for (let i = 2; i >= 0; i--) { c.save(); c.translate(x, y); c.rotate(-0.14 * i + Math.sin(K.t * 2 + i) * 0.03); K.poly([-R * 0.95, -R * 1.2, R * 0.75, -R * 1.2, R * 1.05, -R * 0.85, R * 1.05, R * 1.1, -R * 0.95, R * 1.1]); K.flat(i ? '#cbbd96' : L.paper, K.ow * 0.6); c.restore(); }
      if (K.tint) return;
      for (let i = 0; i < 4; i++) K.stroke('#8a7a58', R * 0.07, [x - R * 0.7, y - R * (0.9 - i * 0.24), x + R * (i % 2 ? 0.2 : 0.55), y - R * (0.9 - i * 0.24)]);
      K.star(x + R * 0.38, y + R * 0.3, R * 0.62, 9, K.t * 0.2, 0.72); c.fillStyle = '#14121c'; c.fill(); c.beginPath(); c.arc(x + R * 0.48, y + R * 0.27, R * 0.2, 0, TAU); c.fillStyle = '#f4ecd0'; c.fill();
    },
    /* Noctille: velvet, feathered antennae and eyes like wet stones */
    moth(x, y, R, L) {
      const { c } = K, sw = Math.sin(K.t * 2.4) * R * 0.1;
      for (const [ox, len] of [[-0.25, 1.9], [0.35, 2.1]]) {
        const bx = x + R * ox, by = y - R * 0.8, ex = bx + R * 0.7 + sw, ey = by - R * len;
        K.stroke(K.OUT, R * 0.22, [bx, by, bx + R * 0.15, by - R * len * 0.6, ex, ey]); K.stroke(L.fluff, R * 0.12, [bx, by, bx + R * 0.15, by - R * len * 0.6, ex, ey]);
        for (let i = 1; i < 7; i++) { const u = i / 7, px = bx + (ex - bx) * u * u, py = by - R * len * u, l = R * 0.42 * (1 - u * 0.5); K.stroke(L.fluff, R * 0.07, [px - l, py - l * 0.6, px, py, px + l, py - l * 0.5]); }
      }
      K.headFill(x, y, R * 1.04, L.velvet);
      for (let i = 0; i < 6; i++) { const a = 0.5 + i * 0.5; c.beginPath(); c.ellipse(x - R * 0.1 + Math.cos(a) * R * 0.9, y + R * 0.72 + Math.sin(a) * R * 0.32, R * 0.42, R * 0.34, 0, 0, TAU); K.grad(L.fluff, x + R, y, x - R, y + R * 1.3); }
      c.beginPath(); c.ellipse(x + R * 0.5, y - R * 0.1, R * 0.46, R * 0.6, -0.25, 0, TAU); K.flat('#3a0c24', K.ow * 0.7); c.beginPath(); c.ellipse(x + R * 0.62, y - R * 0.32, R * 0.14, R * 0.2, -0.25, 0, TAU); K.fillOnly('#ffb0cc');
    },
  }),

  back: K => ({
    /* two pleated paper fans */
    paper(S, r) {
      const b = K.b, L = K.L, x = S.shX - b.sh * 0.3, y = S.shY + 2, up = r.gr > 0.5 ? 0 : Math.sin(K.t * 14) * 22;
      for (const [base, len, col] of [[205, 11, K.tone(L.paper, -0.2)], [238, 13.5, L.paper]]) for (let i = 4; i >= 0; i--) {
        const a = base + i * 13 + up, a2 = a + 15, l = len * (1 - i * 0.08);
        K.poly([x, y, x + K.sn(a) * l, y + K.cs(a) * l, x + K.sn(a2) * l * 0.9, y + K.cs(a2) * l * 0.9]); K.flat(i % 2 ? col : K.tone(col, -0.12), K.ow * 0.5);
      }
    },
    /* broad velvet wings with eye spots */
    moth(S, r) {
      const { c } = K, b = K.b, L = K.L, x = S.shX - b.sh * 0.3, y = S.shY + 2, fl = (r.gr > 0.5 ? Math.sin(K.t * 2) * 5 : Math.sin(K.t * 16) * 26);
      for (const [a, l, w, col, spot] of [[-62 - fl * 0.6, 12, 7.5, K.tone(L.velvet, -0.15), 0.62], [-122 - fl, 17, 9, L.velvet, 0.66]]) {
        c.save(); c.translate(x, y); c.rotate(-a * Math.PI / 180);
        c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(w * 1.1, l * 0.2, w * 1.0, l * 0.95, w * 0.1, l); c.bezierCurveTo(-w * 0.5, l * 1.02, -w * 0.72, l * 0.6, 0, 0); c.closePath(); K.grad(col, w, 0, -w, l);
        if (!K.tint) { c.beginPath(); c.moveTo(w * 0.72, l * 0.45); c.quadraticCurveTo(w * 0.7, l * 0.86, w * 0.05, l * 0.88); c.lineWidth = 0.7; c.strokeStyle = L.fluff; c.stroke(); for (const [q, cc] of [[2.3, '#1c1226'], [1.7, L.spot], [0.9, '#1c1226'], [0.35, '#ffffff']]) { c.beginPath(); c.arc(w * 0.2, l * spot, q, 0, TAU); c.fillStyle = cc; c.fill(); } }
        c.restore();
      }
    },
    /* a crane arm over the shoulder, magnet swinging from it */
    crane(S) {
      const L = K.L, x = S.shX - 3.6, y = S.shY + 1.5, ex = x - 4.5, ey = y - 12, tx = ex + 9.5, ty = ey - 3.5, s = Math.sin(K.t * 1.7) * 1.4;
      K.limb(x, y, ex, ey, 1.4, 1.1, L.paint); K.limb(ex, ey, tx, ty, 1.1, 0.8, L.paint); K.circ(ex, ey, 1.3, L.steel);
      K.stroke('#2a2c32', 0.45, [tx, ty, tx + s, ty + 4]); K.poly([tx + s - 2.6, ty + 4, tx + s + 2.6, ty + 4, tx + s + 3, ty + 5.9, tx + s - 3, ty + 5.9]); K.flat('#b32a2a', K.ow * 0.6);
    },
    /* creeping vines that never stop reaching */
    vines(S) {
      const { c } = K, L = K.L;
      for (let i = 0; i < 4; i++) {
        const a = 150 + i * 32 + Math.sin(K.t * 1.8 + i) * 9, l = 11 + (i % 2) * 3, x = S.shX - 1, y = S.shY + 3 + i, ex = x + K.sn(-a) * l, ey = y + K.cs(a) * l * 0.8, mx = (x + ex) / 2 - 3, my = (y + ey) / 2 - 3;
        for (const [w, col] of [[1.7, K.OUT], [1, L.vine]]) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(mx, my, ex, ey); c.lineWidth = w; c.strokeStyle = K.tint || col; c.stroke(); }
        c.beginPath(); c.ellipse(ex, ey, 1.7, 0.9, a * 0.03, 0, TAU); K.flat(K.tone(L.vine, 0.2), K.ow * 0.4); K.circ(mx * 0.5 + (x + ex) / 4, my * 0.5 + (y + ey) / 4, 0.75, i % 2 ? L.petal : '#f3e6ff');
      }
    },
    /* a conductor's scarf streaming behind */
    scarf(S, r) {
      const { c } = K, x = S.shX - 1, y = S.shY + 0.2, a = Math.min(100, 28 + r.cape), l = 12;
      for (const o of [0, 1]) { const q = a - o * 16, ex = x - K.sn(q) * l, ey = y + K.cs(q) * l + Math.sin(K.t * 8 + o) * 0.8; c.beginPath(); c.moveTo(x, y - 0.6); c.quadraticCurveTo((x + ex) / 2, (y + ey) / 2 - 1.8 + Math.sin(K.t * 7) * 0.7, ex, ey - 0.8); c.lineTo(ex - 0.2, ey + 1.1); c.quadraticCurveTo((x + ex) / 2, (y + ey) / 2 + 0.6, x, y + 1.2); c.closePath(); K.flat(o ? K.tone(K.L.scarf, -0.2) : K.L.scarf, K.ow * 0.6); }
    },
  }),

  weapon: K => ({
    crook(A, hp) {
      const { c } = K, [x, y] = hp, d = [K.sn(A.a2 * 0.25 + 150), K.cs(A.a2 * 0.25 + 150)];
      K.limb(x - d[0] * 9, y - d[1] * 9, x + d[0] * 9, y + d[1] * 9, 0.45, 0.45, '#7a5a3a');
      const tx = x + d[0] * 9, ty = y + d[1] * 9; for (const [w, col] of [[1.7, K.OUT], [0.9, '#7a5a3a']]) { c.beginPath(); c.arc(tx + 2, ty - 0.4, 2, Math.PI, Math.PI * 2.35); c.lineWidth = w; c.strokeStyle = K.tint || col; c.stroke(); }
      const bx = tx + 3.6, by = ty + 1.6; c.beginPath(); c.moveTo(bx - 1.4, by + 2.2); c.quadraticCurveTo(bx - 1.0, by - 0.3, bx, by - 0.4); c.quadraticCurveTo(bx + 1.0, by - 0.3, bx + 1.4, by + 2.2); c.closePath(); K.flat('#e8b84a', K.ow * 0.6); K.circ(bx, by + 2.4, 0.4, '#8a5a1a');
    },
    quill(A, hp) {
      const { c } = K, [x, y] = hp, d = [K.sn(A.a2), K.cs(A.a2)], n = [d[1], -d[0]];
      c.beginPath(); c.moveTo(x - d[0] * 2, y - d[1] * 2); c.quadraticCurveTo(x - d[0] * 6 + n[0] * 3, y - d[1] * 6 + n[1] * 3, x - d[0] * 11, y - d[1] * 11); c.quadraticCurveTo(x - d[0] * 7 - n[0] * 2, y - d[1] * 7 - n[1] * 2, x - d[0] * 2, y - d[1] * 2); K.flat(K.L.quill, K.ow * 0.6);
      K.poly([x - d[0] * 2 + n[0] * 0.4, y - d[1] * 2 + n[1] * 0.4, x + d[0] * 7, y + d[1] * 7, x - d[0] * 2 - n[0] * 0.4, y - d[1] * 2 - n[1] * 0.4]); K.flat('#14121c', K.ow * 0.5);
    },
    lance(A, hp) {
      const [x, y] = hp, d = [K.sn(A.a2), K.cs(A.a2)], n = [d[1], -d[0]], P = K.L.panes;
      K.limb(x - d[0] * 5, y - d[1] * 5, x + d[0] * 2, y + d[1] * 2, 0.5, 0.5, '#2a2734');
      for (let i = 0; i < 4; i++) { const a = 2 + i * 2.8, b = a + 2.8, wa = 1.5 - i * 0.36, wb = 1.5 - (i + 1) * 0.36; K.poly([x + d[0] * a + n[0] * wa, y + d[1] * a + n[1] * wa, x + d[0] * b + n[0] * wb, y + d[1] * b + n[1] * wb, x + d[0] * b - n[0] * wb, y + d[1] * b - n[1] * wb, x + d[0] * a - n[0] * wa, y + d[1] * a - n[1] * wa]); K.flat(P[i % P.length], K.ow * 0.55); }
    },
  }),

  mid: K => ({
    cracks(S) {
      if (K.tint) return; const x = S.shX, y = S.shY, b = K.b;
      K.stroke('#ff9a3a', 0.5, [x + b.sh * 0.1, y + 3, x + b.sh * 0.4, y + 5, x + b.sh * 0.15, y + 7, x + b.sh * 0.45, S.hipY - 1.5]); K.stroke('#ffcf6a', 0.4, [x + b.sh * 0.4, y + 5, x + b.sh * 0.85, y + 4.2]);
      K.stroke('#ff9a3a', 0.4, [S.F.h[0] + 0.6, S.F.h[1] + 2.5, S.F.k[0] + 0.2, S.F.k[1] - 1.2]);
    },
    wool(S) { const b = K.b; for (let i = 0; i < 6; i++) K.circ(S.shX - b.sh * 0.95 + i * b.sh * 0.38, S.shY + 0.3 + (i % 2) * 0.55, 1.15, '#f4ecdc'); },
    panes(S) {
      if (K.tint) return; const { c } = K, P = K.L.panes, b = K.b, x = S.shX, y = S.shY;
      [[-0.35, 1.6, 0.35, 3.6, 0], [0.38, 1.4, 0.98, 3.8, 1], [-0.3, 4.0, 0.2, 7.2, 2], [0.25, 4.2, 0.8, 7.0, 3]].forEach(([a, y0, d, y1, i]) => { K.poly([x + a * b.sh, y + y0, x + d * b.sh, y + y0 + 0.4, x + d * b.sh * 0.92, y + y1, x + a * b.sh * 0.9, y + y1 - 0.3]); c.fillStyle = P[(i + 1) % P.length]; c.fill(); c.lineWidth = 0.32; c.strokeStyle = '#15131c'; c.stroke(); });
    },
    buttons(S) { if (!K.tint) for (let i = 0; i < 4; i++) { K.c.beginPath(); K.c.arc(S.shX * (1 - i * 0.2) + 1.9, S.shY + 1.8 + i * 1.8, 0.36, 0, TAU); K.c.fillStyle = '#e8b84a'; K.c.fill(); } },
    seal(S) { K.circ(S.shX + 1.4, S.shY + 3, 1.25, '#9c1f2e'); K.stroke('#9c1f2e', 0.7, [S.shX + 1, S.shY + 3.8, S.shX + 0.6, S.shY + 6.4]); K.stroke('#c23a4a', 0.7, [S.shX + 1.8, S.shY + 3.8, S.shX + 2.2, S.shY + 6]); },
  }),

  over: K => ({
    orbits(S) {
      const { c } = K, x = S.shX, y = S.shY + 3.5;
      if (!K.tint) { c.beginPath(); c.ellipse(x, y, 10.5, 3, -0.18, 0, TAU); c.lineWidth = 0.22; c.strokeStyle = 'rgba(232,184,90,0.75)'; c.stroke(); }
      [['#d98a4a', 1.15, 0, 1], ['#5aa0d8', 1.4, 2.1, 1], ['#c8c0a8', 0.85, 4.2, 1]].forEach(([col, r, o]) => { const a = K.t * 1.7 + o, px = x + Math.cos(a) * 10.5, py = y + Math.sin(a) * 3 - Math.cos(a) * 1.9; K.circ(px, py, r, col); if (r > 1.3) K.stroke('#e8d8a8', 0.35, [px - 2.2, py + 0.5, px + 2.2, py - 0.5]); });
    },
  }),

  glow: K => ({
    kiln(S) {
      const g = K.c, R = K.b.head, t = K.t, f = 0.8 + Math.sin(t * 11) * 0.12;
      GFX.hot(g, S.hx + R * 0.52, S.hy + R * 0.4, R * 1.15 * f, '#ff9a3a', 0.95); GFX.dot(g, S.shX + 1.5, S.shY + 5, 5 * f, '#ff7a1f', 0.55); GFX.dot(g, S.F.k[0], S.F.k[1] - 1, 2.4, '#ff7a1f', 0.45);
      for (let i = 0; i < 4; i++) { const u = (t * 0.7 + i / 4) % 1; GFX.dot(g, S.hx - R * 0.1 - u * 4 + Math.sin(t * 5 + i) * 0.8, S.hy - R * 1.8 - u * 9, 1.5 * (1 - u), '#ffb04a', 0.9 * (1 - u)); }
    },
    fold(S) { GFX.dot(K.c, S.hx + K.b.head * 0.45, S.hy - K.b.head * 0.18, 1.6, '#ff8a5a', 0.8); },
    bell(S, r, hf) { if (K.o.bare) return; const a = S.AF.a2 * 0.25 + 150; GFX.dot(K.c, hf[0] + K.sn(a) * 9 + 3.6, hf[1] + K.cs(a) * 9 + 2.4, 4 + Math.sin(K.t * 3) * 0.5, '#8fe8e0', 0.35); },
    sunhead(S) { const g = K.c, R = K.b.head; GFX.hot(g, S.hx, S.hy - R * 0.15, R * 1.1 + Math.sin(K.t * 4) * 0.2, '#ffc24a', 0.95); GFX.dot(g, S.hx, S.hy, R * 2.6, '#a86aff', 0.28); },
    lantern(S) { const g = K.c; GFX.hot(g, S.shX + 1.2, S.shY + 2.6, 2.6, '#ffe08a', 0.7); GFX.dot(g, S.F.f[0], S.F.f[1], 4.5, '#7ad8ff', 0.4); GFX.dot(g, S.K.f[0], S.K.f[1], 4.5, '#7ad8ff', 0.35); },
    ink(S) { const g = K.c, R = K.b.head; GFX.dot(g, S.hx + R * 0.28, S.hy + R * 0.16, 1.3, '#ffe9b0', 0.9); GFX.dot(g, S.hx + R * 0.85, S.hy + R * 0.14, 1.3, '#ffe9b0', 0.9); },
    throat(S) { const g = K.c, R = K.b.head; GFX.hot(g, S.hx + R * 0.75, S.hy, R * 0.75, '#ffd84a', 0.8); GFX.dot(g, S.hx + R * 0.5, S.hy, R * 2, '#a05aff', 0.28); },
    lamp(S) {
      const g = K.c, R = K.b.head, x = S.hx + R * 0.6, y = S.hy - R * 0.5; GFX.hot(g, x, y, R * 0.95, '#fff2b8', 0.95);
      g.save(); g.globalAlpha *= 0.16; g.fillStyle = '#fff2b8'; g.beginPath(); g.moveTo(x, y - 0.8); g.lineTo(x + 26, y - 5); g.lineTo(x + 26, y + 9); g.lineTo(x, y + 0.8); g.fill(); g.restore();
    },
    panes(S, r, hf) { const g = K.c, P = K.L.panes, R = K.b.head; P.forEach((p, i) => GFX.dot(g, S.shX + (i % 2 ? 2 : -0.5), S.shY + 2 + i * 1.6, 2.6, p, 0.4)); GFX.dot(g, S.hx + R * 0.5, S.hy - R * 0.2, 1.7, '#fff3cf', 0.9); GFX.dot(g, S.hx, S.hy - R * 1.1, 2.6, P[1], 0.45); if (!K.o.bare) GFX.dot(g, hf[0] + 2, hf[1], 3, P[2], 0.35); },
    snuff(S) { const R = K.b.head; for (const e of [0.2, 0.75]) GFX.dot(K.c, S.hx + R * e, S.hy + R * 0.98, 1.4, '#7ad8ff', 0.9); },
    moth(S) { const g = K.c, R = K.b.head, t = K.t; GFX.dot(g, S.hx + R * 0.5, S.hy - R * 0.1, 1.8, '#ff5a9a', 0.7); for (let i = 0; i < 7; i++) { const u = (t * 0.35 + i / 7) % 1; GFX.dot(g, S.shX - 9 + Math.sin(i * 2.3 + t) * 9, S.shY - 4 + u * 24, 0.9, i % 2 ? '#cbb8ff' : '#ffd8ec', Math.sin(u * Math.PI) * 0.8); } },
  }),
});

/* ======================= what they throw ======================= */
Object.assign(TRAIL, {
  glaze: ['#ff9a3a', '#ffd27a', '#2fb0a8'], wren: ['#ff8a5a', '#fff3e0'], toll: ['#8fe8e0'], planet: ['#ffc24a', '#a86aff'], ticket: ['#ffe08a'], tram: ['#7ad8ff', '#ffe08a'],
  ink: ['#6a5a9a'], soot: ['#4a5a80'], thorn: ['#b07aff', '#6adf8a'], scrap: ['#ffb04a'], glass: ['#ff6a8a', '#6aa8ff', '#ffc85a'], lull: ['#cbb8ff', '#ffd8ec'], hail: ['#dff8ff', '#8fe8e0'],
});
{
  const at = (c, x, y, a, fn) => { c.save(); c.translate(x, y); c.rotate(a); fn(); c.restore(); };
  const P = (c, pts, col) => { c.beginPath(); pts.forEach((v, i) => (i % 2 ? 0 : i ? c.lineTo(v, pts[i + 1]) : c.moveTo(v, pts[i + 1]))); c.closePath(); c.fillStyle = col; c.fill(); };
  const PANES = ['#2b5fb8', '#c22a4a', '#f0a83a', '#2f9a6a'];
  Object.assign(FXDRAW.PK, {
    glaze: { draw(c, p, x, y, ang, ink) { at(c, x, y, ang, () => { c.beginPath(); c.moveTo(4.6, 0); c.quadraticCurveTo(2, 4.4, -2, 3); c.quadraticCurveTo(-8, 0, -2, -3); c.quadraticCurveTo(2, -4.4, 4.6, 0); c.fillStyle = '#ff8a2a'; c.fill(); ink(0.5); c.beginPath(); c.arc(0.8, -0.6, 1.8, 0, TAU); c.fillStyle = '#ffe9b0'; c.fill(); }); },
      glow(g, p, x, y, sx, sy, fl) { GFX.hot(g, x, y, 9 * fl, '#ff9a3a'); GFX.dot(g, x - sx * 6, y - sy * 6, 6, '#ff5a1f', 0.5); } },
    wren: { draw(c, p, x, y, ang, ink) { const f = Math.sin(p.t * 26) * 3.4; at(c, x, y, ang, () => { P(c, [-1, 0, -4.5, -4 - f, 2, -0.4], '#d9d2c2'); ink(0.3); P(c, [6, 0, -4, -1.2, -6.5, 0.4, -3, 1.2], '#fffaf0'); ink(0.35); P(c, [0, 0, -3.6, 4 + f, 2.6, 0.5], '#f2ede0'); ink(0.3); P(c, [6, 0, 3.4, -0.7, 3.4, 0.6], '#e2492f'); }); },
      glow(g, p, x, y) { GFX.dot(g, x, y, 7, '#ff9a6a', 0.4); } },
    toll: { draw(c, p, x, y) { const r = 5 + p.t * 13; c.globalAlpha = 0.9; c.strokeStyle = '#f2fffc'; c.lineWidth = 0.7; for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(x - Math.sign(p.vx) * i * 3.4, y, r * 0.32, r * (1 - i * 0.2), 0, 0, TAU); c.stroke(); } c.globalAlpha = 1; },
      glow(g, p, x, y) { const r = 5 + p.t * 13; for (let i = 0; i < 3; i++) { g.globalAlpha = 0.75 - i * 0.2; g.strokeStyle = '#8fe8e0'; g.lineWidth = 2.2; g.beginPath(); g.ellipse(x - Math.sign(p.vx) * i * 3.4, y, r * 0.32, r * (1 - i * 0.2), 0, 0, TAU); g.stroke(); } g.globalAlpha = 1; GFX.dot(g, x, y, r, '#8fe8e0', 0.3); } },
    planet: { draw(c, p, x, y, ang, ink) { const gr = c.createRadialGradient(x - 1.6, y - 1.8, 0.4, x, y, 5); gr.addColorStop(0, '#ffe0b0'); gr.addColorStop(0.5, '#d98a4a'); gr.addColorStop(1, '#6a3420'); c.beginPath(); c.arc(x, y, 4.6, 0, TAU); c.fillStyle = gr; c.fill(); ink(0.5); c.beginPath(); c.ellipse(x, y, 8, 2, -0.35 + Math.sin(p.t * 6) * 0.15, 0, TAU); c.lineWidth = 1; c.strokeStyle = '#f0dca0'; c.stroke(); },
      glow(g, p, x, y, sx, sy, fl) { GFX.dot(g, x, y, 13 * fl, '#ffc24a', 0.5); GFX.ring(g, x, y, 9, 0.8, '#a86aff', 0.5); } },
    ticket: { draw(c, p, x, y, ang, ink) { at(c, x, y, ang + Math.sin(p.t * 30) * 0.25, () => { c.beginPath(); c.rect(-4, -2, 8, 4); c.fillStyle = '#f6e6b0'; c.fill(); ink(0.4); c.fillStyle = '#c2482a'; c.fillRect(-2.8, -1.1, 3.6, 0.6); c.fillRect(-2.8, 0.3, 2.6, 0.6); c.beginPath(); c.arc(2.4, 0, 0.7, 0, TAU); c.fillStyle = '#1d2a4a'; c.fill(); }); },
      glow(g, p, x, y, sx, sy, fl, streak) { streak(12, 1.6, '#ffe08a', 0.55); GFX.dot(g, x, y, 6, '#ffe08a', 0.4); } },
    /* the last tram home: a glowing ghost of a night tram, straight through the stage */
    tram: { draw(c, p, x, y) {
      const d = Math.sign(p.vx); c.save(); c.translate(x, y); c.scale(d, 1); c.globalAlpha = 0.9;
      GFX.rr(c, -46, -23, 92, 40, 8); const gr = c.createLinearGradient(0, -23, 0, 17); gr.addColorStop(0, '#24406e'); gr.addColorStop(0.55, '#14264a'); gr.addColorStop(1, '#0c1730'); c.fillStyle = gr; c.fill(); c.lineWidth = 1; c.strokeStyle = '#0a0710'; c.stroke();
      c.fillStyle = '#c2482a'; c.fillRect(-46, 1, 92, 3.6); c.fillStyle = '#e8b84a'; c.fillRect(-46, 4.6, 92, 0.9);
      for (let i = 0; i < 5; i++) { GFX.rr(c, -41 + i * 16, -17, 12, 14, 2); c.fillStyle = '#ffeeb0'; c.fill(); c.fillStyle = 'rgba(20,28,60,0.75)'; if (i % 2) { c.beginPath(); c.arc(-35 + i * 16, -8, 2.6, 0, TAU); c.fill(); c.fillRect(-38 + i * 16, -6, 6, 3); } }
      GFX.rr(c, 38, -16, 7, 13, 2); c.fillStyle = '#dff6ff'; c.fill(); c.fillStyle = '#0c1020'; for (const w of [-30, -14, 14, 30]) { c.beginPath(); c.arc(w, 17, 4, 0, TAU); c.fill(); }
      c.strokeStyle = '#1c2a4a'; c.lineWidth = 1; c.beginPath(); c.moveTo(-6, -23); c.lineTo(0, -32); c.lineTo(8, -23); c.stroke(); c.restore(); },
      glow(g, p, x, y) { const d = Math.sign(p.vx); for (let i = 0; i < 5; i++) GFX.dot(g, x + d * (-35 + i * 16), y - 10, 10, '#ffe08a', 0.5); GFX.hot(g, x + d * 46, y - 2, 16, '#fff6d0'); g.save(); g.globalAlpha = 0.28; g.fillStyle = '#fff6d0'; g.beginPath(); g.moveTo(x + d * 46, y - 4); g.lineTo(x + d * 130, y - 22); g.lineTo(x + d * 130, y + 18); g.lineTo(x + d * 46, y + 2); g.fill(); g.restore(); GFX.dot(g, x, y + 16, 48, '#7ad8ff', 0.4); GFX.bolt(g, null, x, y - 32, x - d * 24, y - 60, '#9fe8ff', { seed: Math.floor(p.t * 40), w: 0.7, branches: 1, depth: 4 }); } },
    ink: { draw(c, p, x, y, ang) { at(c, x, y, ang, () => { c.fillStyle = '#0c0a14'; c.beginPath(); c.moveTo(5.5, 0); c.quadraticCurveTo(2, 4, -2.5, 2.6); c.quadraticCurveTo(-10, 0.6, -2.5, -2.6); c.quadraticCurveTo(2, -4, 5.5, 0); c.fill(); for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-8 - i * 3.4, Math.sin(p.t * 24 + i * 2) * 2, 1.5 - i * 0.35, 0, TAU); c.fill(); } c.beginPath(); c.ellipse(1.6, -1.2, 1.4, 0.5, -0.4, 0, TAU); c.fillStyle = 'rgba(200,190,255,0.7)'; c.fill(); }); },
      glow(g, p, x, y) { GFX.ring(g, x, y, 4.4, 0.9, '#8a7ad8', 0.55); } },
    thorn: { draw(c, p, x, y, ang, ink) { at(c, x, y, ang, () => { P(c, [7, 0, -1, -1.7, -4, 0, -1, 1.7], '#3f8a58'); ink(0.4); P(c, [-3, 0, -6.5, -2.4, -5, 0, -6.5, 2.4], '#a05ad8'); ink(0.3); }); },
      glow(g, p, x, y, sx, sy, fl, streak) { streak(11, 1.8, '#6adf8a', 0.5); GFX.dot(g, x, y, 6, '#b07aff', 0.5); } },
    scrap: { draw(c, p, x, y, ang, ink) { at(c, x, y, p.spin * 0.3, () => { P(c, [-7, -4, 1, -6, 7, -2.5, 6, 4, -2, 5.6, -7, 2.5], '#8a4a2a'); ink(0.6); P(c, [-5, -2, 1, -4, 3, 0, -3, 1.4], '#e0a81f'); ink(0.3); c.beginPath(); c.arc(2.6, 2.4, 1.9, 0, TAU); c.fillStyle = '#5a6068'; c.fill(); ink(0.4); c.strokeStyle = '#aab2bc'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(-6, 3); c.lineTo(-9, 6); c.stroke(); }); },
      glow(g, p, x, y) { GFX.dot(g, x, y, 8, '#ffb04a', 0.25); } },
    glass: { draw(c, p, x, y, ang) { const col = PANES[Math.abs(Math.round(p.v0 + p.vy)) % 4]; at(c, x, y, ang, () => { P(c, [7, 0, -2, -2.4, -4.4, 0.4, -1, 2], col); c.lineWidth = 0.5; c.strokeStyle = '#15131c'; c.stroke(); P(c, [5.4, -0.2, -1.4, -1.6, -1, -0.4], 'rgba(255,255,255,0.65)'); }); },
      glow(g, p, x, y, sx, sy, fl, streak) { const col = PANES[Math.abs(Math.round(p.v0 + p.vy)) % 4]; streak(13, 2.2, col, 0.8); GFX.dot(g, x, y, 7, col, 0.7); } },
    lull: { draw(c, p, x, y, ang, ink) { const f = Math.abs(Math.sin(p.t * 22)) * 0.8 + 0.2; at(c, x, y, Math.sin(p.t * 9) * 0.3, () => { for (const s of [-1, 1]) { c.save(); c.scale(s * f, 1); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(6.5, -6, 6, -0.6); c.quadraticCurveTo(5, 4, 0, 1); c.fillStyle = '#b8a4e0'; c.fill(); ink(0.35); c.beginPath(); c.arc(3.8, -1.8, 1, 0, TAU); c.fillStyle = '#ff8ac0'; c.fill(); c.restore(); } c.beginPath(); c.ellipse(0, 0, 0.9, 2.6, 0, 0, TAU); c.fillStyle = '#4a3c62'; c.fill(); }); },
      glow(g, p, x, y, sx, sy, fl) { GFX.dot(g, x, y, 10 * fl, '#cbb8ff', 0.55); for (let i = 1; i < 4; i++) GFX.dot(g, x - sx * i * 4, y - sy * i * 4 + Math.sin(p.t * 14 + i) * 2, 2.4, '#ffd8ec', 0.6 - i * 0.13); } },
    soot: { draw(c, p, x, y) { for (let i = 3; i >= 0; i--) { c.globalAlpha = 0.75 - i * 0.15; c.fillStyle = i % 2 ? '#2a3350' : '#151a2c'; c.beginPath(); c.arc(x - Math.sign(p.vx) * i * 3.2, y + Math.sin(p.t * 12 + i) * 1.6, 4 - i * 0.5, 0, TAU); c.fill(); } c.globalAlpha = 1; },
      glow(g, p, x, y) { GFX.ring(g, x, y, 4.4, 1, '#7ad8ff', 0.5); } },
    hail: { draw(c, p, x, y, ang, ink) { at(c, x, y, p.spin * 0.2, () => { P(c, [0, -4.6, 3.4, -1.6, 2.8, 3, -1, 4.4, -3.6, 1.4, -2.6, -2.6], '#e6fbff'); ink(0.4); P(c, [0, -3.4, 2, -1, -0.6, 0.6, -2, -1.8], '#ffffff'); }); },
      glow(g, p, x, y, sx, sy, fl, streak) { streak(14, 2, '#8fe8e0', 0.6); GFX.dot(g, x, y, 8, '#bff6f0', 0.5); } },
  });

  Object.assign(FXDRAW.STRIKE_COL, { quills: '#a898ff', roots: '#6adf8a' });
  const grow = s => Math.min(1, (s.t - s.hitAt) / 3);
  Object.assign(FXDRAW.ST, {
    /* giant quills stabbing down through a spreading pool of ink */
    quills: {
      draw(c, s, fl, warn, k) {
        const u = warn ? s.t / s.hitAt : 1; c.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.5) * 2) * 0.9; c.fillStyle = '#0c0a14'; c.beginPath(); c.ellipse(s.x, fl, s.w * 0.9 * u, 3 * u, 0, 0, TAU); c.fill();
        if (!warn) for (let i = -1; i <= 1; i++) { const x = s.x + i * s.w * 0.36, y = fl - (1 - grow(s)) * 60 - (i ? 6 : 0); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1.4, y - 16); c.quadraticCurveTo(x - 9 + i * 2, y - 40, x + 4 + i * 4, y - 66); c.quadraticCurveTo(x + 7, y - 34, x + 1.4, y - 16); c.closePath(); c.fillStyle = i ? '#d8c89a' : '#f1e6c4'; c.fill(); c.lineWidth = 0.6; c.strokeStyle = '#0a0710'; c.stroke(); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1.4, y - 16); c.lineTo(x + 1.4, y - 16); c.closePath(); c.fillStyle = '#0c0a14'; c.fill(); }
        c.globalAlpha = 1;
      },
      glow(g, s, fl, warn, k) { const u = warn ? s.t / s.hitAt : Math.max(0, 1 - k); FXDRAW.rune(g, s.x, fl - 1, s.w * 0.9, '#a898ff', u * 0.9, s.t * 0.05, true); if (!warn) GFX.dot(g, s.x, fl - 6, s.w * 1.3, '#a898ff', u * 0.55); },
    },
    /* roots that burst up, knot together and flower */
    roots: {
      draw(c, s, fl, warn, k) {
        if (warn) { c.fillStyle = '#3a2a1c'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(s.x + (i - 2) * s.w * 0.22 + Math.sin(s.t + i) * 0.6, fl, 1.5 + (s.t / s.hitAt) * 1.6, Math.PI, TAU); c.fill(); } return; }
        const h = 40 * grow(s); c.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.5) * 2); c.lineCap = 'round';
        for (let i = 0; i < 5; i++) { const x = s.x + (i - 2) * s.w * 0.24, tx = s.x - (i - 2) * s.w * 0.14; for (const [w, col] of [[3.6, '#0a0710'], [2.4, i % 2 ? '#2f6b45' : '#46905c']]) { c.beginPath(); c.moveTo(x, fl + 1); c.bezierCurveTo(x + (i % 2 ? 9 : -9), fl - h * 0.4, tx - (i % 2 ? 8 : -8), fl - h * 0.7, tx, fl - h * (0.8 + (i % 3) * 0.12)); c.lineWidth = w; c.strokeStyle = col; c.stroke(); } const py = fl - h * (0.8 + (i % 3) * 0.12); for (let q = 0; q < 5; q++) { c.beginPath(); c.ellipse(tx + Math.cos(q * 1.257) * 2, py + Math.sin(q * 1.257) * 2, 1.9, 1.3, q * 1.257, 0, TAU); c.fillStyle = '#a05ad8'; c.fill(); } c.beginPath(); c.arc(tx, py, 1.1, 0, TAU); c.fillStyle = '#ffd84a'; c.fill(); }
        c.globalAlpha = 1;
      },
      glow(g, s, fl, warn, k) { const u = warn ? (s.t / s.hitAt) * 0.5 : Math.max(0, 1 - k); GFX.dot(g, s.x, fl - (warn ? 0 : 20), s.w * 1.2, '#6adf8a', u * 0.55); if (!warn) for (let i = 0; i < 5; i++) GFX.dot(g, s.x - (i - 2) * s.w * 0.14, fl - 34, 5, '#c08aff', u * 0.6); },
    },
  });
}

/* ======================= moves only they use ======================= */
/* a spectral tram enters behind its conductor and runs the length of the stage */
MOVES.tram = {
  start: () => ({ anim: 'power', wind: 26 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t < a.wind && a.t % 2) bt.fx.converge(f.hand().x, f.hand().y, '#ffe08a');
    if (a.t === 6 || a.t === 16) SND.sfx('beep');
    if (a.t === a.wind) {
      const d = f.face;
      bt.ents.push(new Proj({ x: d > 0 ? -36 : W + 36, y: bt.stage.floor - 21, vx: d * m.spd, vy: 0, owner: f, team: f.team, dir: d, pk: 'tram', dmg: m.dmg, kb: m.kb, st: m.st, life: 3, w: 92, h: 42, pierce: true, ground: true, heavy: true, unblock: true }));
      bt.shake(8); SND.sfx('thunder'); SND.sfx('roar');
    }
    if (a.t >= a.wind + 26) return false;
  },
};

/* ======================= the roster ======================= */
{
  const cast = [
    /* ---------------- the Lamplighters ---------------- */
    { id: 'kilnheart', name: 'KILNHEART', short: 'KILN', side: 'hero', role: 'LAMPLIGHTER: LIVING KILN', tier: 4, hpK: 1.12, dmgK: 0.98, weight: 1.6, blurb: 'A potter\'s last work, fired so hot it woke up. Slow, patient, and nearly impossible to crack.',
      build: 'big', spd: 100, jump: 330, airJumps: 1, melee: 'heavy',
      look: { head: 'kiln', clay: '#b9673f', glaze: '#1f9a94', torso: '#b9673f', torso2: '#a35733', yoke: '#1f9a94', ua: '#1f9a94', fa: '#b9673f', glove: '#8a4527', belt: '#6a3420', thigh: '#a35733', shin: '#b9673f', boot: '#1f9a94', neck: '#8a4527', mid: 'cracks', light: 'kiln' },
      spc: { name: 'MOLTEN GLAZE', kind: 'shot', anim: 'throw', pk: 'glaze', spd: 250, vy: -120, grav: 420, boom: 26, dmg: 10, kb: [170, -160], stun: 20, life: 1.6, w: 10, h: 10, status: { burn: 2 }, cd: 1.6, sfx: 'fire' },
      pow: { name: 'FIRED EARTH', kind: 'slam', vy: -370, vx: 110, dmg: 12, r: 46, wave: { spd: 210, dmg: 7, life: 0.7 }, kb: [190, -240], cd: 3.2 },
      ult: { name: 'OPEN THE KILN', kind: 'burst', r: 118, dmg: 30, kb: [340, -260], stun: 34, status: { burn: 4 }, color: '#ff8a2a' },
      quote: 'I WAS MADE BY HAND. SO WAS THIS.' },
    { id: 'foldwren', name: 'FOLDWREN', short: 'WREN', side: 'hero', role: 'LAMPLIGHTER: PAPER DUELLIST', tier: 2, dmgK: 1.05, blurb: 'One sheet of paper, folded until it learned to fly. Never in the place you aimed at.',
      build: 'slim', spd: 142, jump: 350, airJumps: 2, fly: true, melee: 'fast',
      look: { head: 'fold', paper: '#f4efe2', crest: '#e2492f', torso: '#f4efe2', torso2: '#2b3a67', ua: '#f4efe2', fa: '#2b3a67', glove: '#e2492f', belt: '#e2492f', thigh: '#2b3a67', shin: '#f4efe2', boot: '#e2492f', skirt: '#e2492f', skirtLen: 4, neck: '#d9d2c2', back: 'paper', light: 'fold' },
      spc: { name: 'PAPER WRENS', kind: 'shot', anim: 'cast', pk: 'wren', n: 3, spread: 16, homing: 4, spd: 260, dmg: 4, kb: [90, -60], stun: 13, life: 1.6, cd: 1.5, sfx: 'whiff' },
      pow: { name: 'CREASE STEP', kind: 'teleport', color: '#ff8a5a', dmg: 9, kb: [210, -160], stun: 20, cd: 2.6 },
      ult: { name: 'A THOUSAND FOLDS', kind: 'storm', sky: 'wren', n: 24, every: 0.07, dmg: 6, kb: [90, -150], spd: 330, homing: 3 },
      quote: 'FOLD ONCE FOR LUCK. FOLD TWICE FOR YOU.' },
    { id: 'bellwether', name: 'BELLWETHER', short: 'BELL', side: 'hero', role: 'LAMPLIGHTER: STORM SHEPHERD', tier: 3, caster: true, hpK: 1.12, dmgK: 1.12, blurb: 'Herds weather across the high country. One bell calls shelter, the other calls hail.',
      build: 'normal', spd: 112, jump: 335, airJumps: 1, melee: 'fist',
      look: { head: 'ram', skin: '#8a5a3c', hair: '#f4ecdc', horn: '#a8783a', brow: '#f4ecdc', torso: '#1f6f78', torso2: '#184f58', pattern: 'robe', trim: '#e8b84a', ua: '#1f6f78', fa: '#184f58', glove: '#6a4a2e', belt: '#6a4a2e', thigh: '#3a3a44', shin: '#3a3a44', boot: '#6a4a2e', skirt: '#1f6f78', skirtLen: 7, weapon: 'crook', mid: 'wool', light: 'bell' },
      spc: { name: 'TOLLING RING', kind: 'shot', anim: 'cast', pk: 'toll', spd: 300, dmg: 9, kb: [190, -90], stun: 20, life: 1.1, w: 10, h: 26, pierce: true, cd: 1.15, sfx: 'shield' },
      pow: { name: 'SHELTER BELL', kind: 'heal', r: 150, amt: 26, ring: 58, dmg: 9, cd: 5.5 },
      ult: { name: 'HAIL SEASON', kind: 'storm', sky: 'hail', n: 22, every: 0.09, dmg: 8, kb: [70, -190], spd: 400, status: { slow: 1.6 } },
      quote: 'THE FLOCK IS SAFE. GO HOME BEFORE IT RAINS.' },
    { id: 'nightline', name: 'NIGHTLINE', short: 'NIGHT', side: 'hero', role: 'LAMPLIGHTER: GHOST CONDUCTOR', tier: 3, dmgK: 1.03, blurb: 'Runs a tram that was scrapped in 1931. It still stops for anyone who is lost.',
      build: 'normal', spd: 128, jump: 340, airJumps: 1, melee: 'fist',
      look: { head: 'cap', skin: '#aab4c8', hair: '#3a4560', eye: '#ffd84a', cloth: '#1d2a4a', band: '#c2482a', brass: '#e8b84a', torso: '#24345c', torso2: '#1d2a4a', ua: '#24345c', fa: '#24345c', glove: '#f0ead8', cuff: 0.7, belt: '#c2482a', buckle: '#e8b84a', thigh: '#1d2a4a', shin: '#1d2a4a', boot: '#10162a', scarf: '#c2482a', back: 'scarf', mid: 'buttons', light: 'lantern', handGlow: '#ffe08a' },
      spc: { name: 'TICKET PUNCH', kind: 'shot', anim: 'throw', pk: 'ticket', n: 3, spread: 9, spd: 380, dmg: 4, kb: [100, -50], stun: 14, life: 0.9, cd: 1.1, sfx: 'web' },
      pow: { name: 'EXPRESS SERVICE', kind: 'dash', spd: 380, time: 0.3, dmg: 11, kb: [250, -150], stun: 22, cd: 2.3, armor: true, trail: '#7ad8ff' },
      ult: { name: 'LAST TRAM HOME', kind: 'tram', spd: 420, dmg: 34, kb: [380, -260], stun: 36 },
      quote: 'END OF THE LINE. MIND THE GAP.' },
    { id: 'orrery', name: 'ORRERY', short: 'ORRERY', side: 'hero', role: 'LAMPLIGHTER: CLOCKWORK COSMOS', tier: 5, caster: true, hpK: 0.92, dmgK: 0.94, blurb: 'A solar system that got curious and built itself a body. The planets are real. They are just small.',
      build: 'normal', spd: 108, jump: 325, airJumps: 2, fly: true, melee: 'fist',
      look: { head: 'globe', brass: '#e0ac4a', torso: '#3b2a6b', torso2: '#2a1d52', pattern: 'robe', trim: '#e0ac4a', ua: '#3b2a6b', fa: '#2a1d52', glove: '#e0ac4a', cuff: 0.6, belt: '#e0ac4a', thigh: '#1e1640', shin: '#1e1640', boot: '#e0ac4a', skirt: '#3b2a6b', skirtLen: 10, neck: '#e0ac4a', over: 'orbits', light: 'sunhead' },
      spc: { name: 'LOANED PLANET', kind: 'shot', anim: 'cast', pk: 'planet', spd: 300, dmg: 9, kb: [170, -100], stun: 20, life: 1.3, w: 12, h: 12, ret: true, pierce: true, cd: 1.4, sfx: 'magic' },
      pow: { name: 'GRAVITY WELL', kind: 'pullall', r: 170, dmg: 9, cd: 3.4 },
      ult: { name: 'GRAND ALIGNMENT', kind: 'beam', dur: 1.7, dmg: 3.4, tick: 5, h: 22, color: '#ffc24a', kb: [90, -30] },
      quote: 'EVERYTHING FALLS. I MERELY CHOOSE WHERE.' },

    /* ---------------- the Hollow Court ---------------- */
    { id: 'magink', name: 'MAGISTRATE INK', short: 'INK', side: 'villain', role: 'HOLLOW COURT: THE JUDGE', tier: 4, caster: true, blurb: 'Whatever it writes becomes law. It has never once written the word "innocent".',
      build: 'normal', spd: 106, jump: 325, airJumps: 1, melee: 'fist',
      look: { head: 'inkwell', glass: '#8a94b8', brass: '#c89a3a', quill: '#f1e6c4', torso: '#17141f', torso2: '#17141f', pattern: 'robe', trim: '#e9dcb8', ua: '#17141f', fa: '#e9dcb8', glove: '#17141f', belt: '#9c1f2e', thigh: '#100e18', shin: '#100e18', boot: '#100e18', skirt: '#17141f', skirtLen: 11, cape: '#241d33', capeLen: 1, neck: '#e9dcb8', weapon: 'quill', mid: 'seal', light: 'ink' },
      spc: { name: 'BLACK CLAUSE', kind: 'shot', anim: 'cast', pk: 'ink', n: 2, spread: 12, spd: 290, homing: 2, dmg: 6, kb: [120, -60], stun: 16, life: 1.5, status: { slow: 1.8 }, cd: 1.4, sfx: 'dark' },
      pow: { name: 'WRIT OF QUILLS', kind: 'strike', anim: 'power', style: 'quills', target: 'nearest', dmg: 12, delay: 0.52, w: 24, kb: [80, -250], stun: 24, cd: 3.2 },
      ult: { name: 'FINAL VERDICT', kind: 'storm', style: 'quills', n: 13, every: 0.13, dmg: 10, kb: [80, -240] },
      quote: 'GUILTY. THE REST IS PUNCTUATION.' },
    { id: 'mournglory', name: 'MOURNGLORY', short: 'GLORY', side: 'villain', role: 'HOLLOW COURT: THE FLORIST', tier: 3, caster: true, hpK: 0.9, dmgK: 0.88, blurb: 'Grown on graves and fond of guests. Its garden is always short of one more.',
      build: 'slim', spd: 114, jump: 335, airJumps: 1, melee: 'stretch',
      look: { head: 'bloom', petal: '#8a4ad0', veil: '#1a1622', vine: '#3f8a58', torso: '#2f6b45', torso2: '#24543a', ua: '#2f6b45', fa: '#3f8a58', glove: '#3f8a58', belt: '#8a4ad0', thigh: '#24543a', shin: '#2f6b45', boot: '#1f4a32', skirt: '#1a1622', skirtLen: 9, neck: '#3f8a58', back: 'vines', light: 'throat' },
      spc: { name: 'THORN SEEDS', kind: 'shot', anim: 'cast', pk: 'thorn', n: 3, spread: 14, spd: 330, dmg: 4, kb: [90, -50], stun: 14, life: 1.1, cd: 1.3, sfx: 'web' },
      pow: { name: 'ROOT CAGE', kind: 'strike', anim: 'power', style: 'roots', target: 'nearest', dmg: 9, delay: 0.48, w: 22, kb: [10, -90], stun: 28, cd: 3.4 },
      ult: { name: 'GARDEN OF GUESTS', kind: 'storm', style: 'roots', n: 12, every: 0.13, dmg: 9, kb: [40, -230] },
      quote: 'HUSH NOW. LET THEM BRING FLOWERS.' },
    { id: 'rustmother', name: 'RUSTMOTHER', short: 'RUST', side: 'villain', role: 'HOLLOW COURT: THE SCRAPYARD', tier: 4, hpK: 1.18, dmgK: 0.97, weight: 1.7, blurb: 'Every machine ever thrown away, and she remembers who threw it.',
      build: 'big', spd: 94, jump: 315, airJumps: 1, melee: 'heavy',
      look: { head: 'crusher', paint: '#e0a81f', steel: '#6a7078', torso: '#8a4a2a', torso2: '#5a6068', pattern: 'armor', yoke: '#e0a81f', ua: '#6a7078', fa: '#8a4a2a', glove: '#4a5058', belt: '#2c2e34', thigh: '#5a6068', shin: '#8a4a2a', boot: '#2c2e34', neck: '#4a5058', back: 'crane', light: 'lamp' },
      spc: { name: 'SCRAP LOB', kind: 'shot', anim: 'throw', pk: 'scrap', spd: 260, vy: -130, grav: 430, boom: 24, dmg: 10, kb: [200, -150], stun: 20, life: 1.6, w: 13, h: 12, cd: 1.6, sfx: 'whiff' },
      pow: { name: 'ELECTROMAGNET', kind: 'pullall', r: 180, dmg: 9, cd: 3.4 },
      ult: { name: 'CRUSH CYCLE', kind: 'quake', n: 3, every: 0.55, dmg: 12, kb: [150, -290] },
      quote: 'NOTHING IS RUBBISH, DEAR. ONLY PARTS.' },
    { id: 'vitrine', name: 'VITRINE', short: 'VITRINE', side: 'villain', role: 'HOLLOW COURT: THE GLASS KNIGHT', tier: 3, hpK: 0.94, dmgK: 1.1, blurb: 'A cathedral window that stepped down to join the war it was showing.',
      build: 'normal', spd: 126, jump: 340, airJumps: 1, melee: 'fist',
      look: { head: 'lancet', panes: ['#2b5fb8', '#c22a4a', '#f0a83a', '#2f9a6a'], torso: '#26305c', torso2: '#26305c', ua: '#2b5fb8', fa: '#c22a4a', glove: '#2a2734', belt: '#2a2734', thigh: '#2f9a6a', shin: '#2b5fb8', boot: '#2a2734', neck: '#2a2734', cape: '#c22a4a', capeIn: '#f0a83a', weapon: 'lance', mid: 'panes', light: 'panes' },
      spc: { name: 'SHARD FAN', kind: 'shot', anim: 'throw', pk: 'glass', n: 5, spread: 11, spd: 370, dmg: 3, kb: [90, -50], stun: 13, life: 0.8, cd: 1.4, sfx: 'shield' },
      pow: { name: 'REFLECTION', kind: 'counter', time: 0.6, dmg: 14, r: 46, kb: [270, -200], color: '#ff6a8a', cd: 3.0 },
      ult: { name: 'ROSE WINDOW', kind: 'beam', dur: 1.5, dmg: 3.2, tick: 5, h: 18, color: '#ff5a86', kb: [90, -30] },
      quote: 'YOU SAW YOURSELF IN ME. THAT WAS THE MISTAKE.' },
    { id: 'noctille', name: 'NOCTILLE', short: 'NOCT', side: 'villain', role: 'HOLLOW COURT: THE LONG NIGHT', tier: 5, hpK: 0.93, dmgK: 0.88, caster: true, blurb: 'Queen of the Court. She does not hate the light. She has simply eaten most of it.',
      build: 'normal', spd: 116, jump: 335, airJumps: 2, fly: true, melee: 'fast',
      look: { head: 'moth', velvet: '#6f5d92', fluff: '#eadfcb', spot: '#ff6aa8', torso: '#6f5d92', torso2: '#55456f', ua: '#55456f', fa: '#6f5d92', glove: '#3a2e50', belt: '#eadfcb', thigh: '#3a2e50', shin: '#55456f', boot: '#3a2e50', skirt: '#55456f', skirtLen: 8, trim: '#eadfcb', neck: '#eadfcb', back: 'moth', light: 'moth', handGlow: '#cbb8ff' },
      spc: { name: 'LULL', kind: 'shot', anim: 'cast', pk: 'lull', n: 3, spread: 20, homing: 4, spd: 230, dmg: 5, kb: [90, -50], stun: 14, life: 2.0, status: { slow: 1.2 }, cd: 1.5, sfx: 'magic' },
      pow: { name: 'WINGBEAT', kind: 'burst', r: 58, dmg: 12, kb: [330, -200], stun: 24, color: '#b8a0ff', cd: 2.9 },
      ult: { name: 'THE LIGHT GOES OUT', kind: 'storm', sky: 'lull', n: 26, every: 0.075, dmg: 7, kb: [80, -170], spd: 300, homing: 4, dark: true },
      quote: 'SLEEP. I WILL KEEP THE STARS FOR YOU.' },

    /* ---------------- the Court's servants ---------------- */
    { id: 'snuffer', name: 'SNUFFER', short: 'SNUFFER', side: 'minion', role: 'SERVANT OF THE COURT', tier: 1, hpK: 0.55, dmgK: 0.8, blurb: 'There is nothing under the hat. It would like there to be nothing anywhere.',
      build: 'slim', spd: 104, jump: 325, airJumps: 1, melee: 'fist',
      look: { head: 'snuffer', brass: '#b8903e', torso: '#1c2238', torso2: '#161b2e', ua: '#1c2238', fa: '#161b2e', glove: '#0c0e1a', belt: '#b8903e', thigh: '#10142a', shin: '#10142a', boot: '#0c0e1a', skirt: '#1c2238', skirtLen: 7, neck: '#0c0e1a', cape: '#161b2e', light: 'snuff' },
      spc: { name: 'COLD SMOKE', kind: 'shot', anim: 'cast', pk: 'soot', spd: 210, dmg: 4, kb: [70, -30], stun: 12, life: 1.2, cd: 2.6, sfx: 'whiff' },
      pow: { name: 'SWEEP', kind: 'dash', spd: 300, time: 0.22, dmg: 5, kb: [170, -110], stun: 16, cd: 2.8, trail: '#6a8ab8' },
      ult: { name: 'LIGHTS OUT', kind: 'burst', r: 60, dmg: 14, kb: [260, -180], stun: 24, color: '#7ad8ff' },
      quote: '. . .' },
    { id: 'clerk', name: 'COURT CLERK', short: 'CLERK', side: 'minion', role: 'SERVANT OF THE COURT', tier: 1, hpK: 0.5, dmgK: 0.85, caster: true, blurb: 'Takes notes on everything you do wrong. Throws them at you.',
      build: 'slim', spd: 100, jump: 325, airJumps: 1, melee: 'fast',
      look: { head: 'sheaf', paper: '#f1e6c4', torso: '#3a2430', torso2: '#2a1a24', pattern: 'robe', trim: '#e9dcb8', ua: '#3a2430', fa: '#e9dcb8', glove: '#17141f', belt: '#9c1f2e', thigh: '#1c121a', shin: '#1c121a', boot: '#120c12', skirt: '#3a2430', skirtLen: 9, neck: '#17141f' },
      spc: { name: 'MARGIN NOTE', kind: 'shot', anim: 'throw', pk: 'ink', spd: 270, dmg: 4, kb: [80, -40], stun: 12, life: 1.2, status: { slow: 0.8 }, cd: 2.2, sfx: 'dark' },
      pow: { name: 'FOOTNOTE', kind: 'strike', anim: 'power', style: 'quills', target: 'nearest', dmg: 7, delay: 0.7, w: 18, kb: [50, -190], stun: 20, cd: 5 },
      ult: { name: 'IN TRIPLICATE', kind: 'summon', who: 'self', n: 2, life: 7, hpMul: 0.6, atkMul: 0.7 },
      quote: 'NOTED.' },
  ];
  for (const c of cast) { c.orig = true; ROSTER.push(c); enlist(c); }
}
Object.assign(SLASH_COL, { kilnheart: '#ffb04a', foldwren: '#ffd8c0', bellwether: '#8fe8e0', nightline: '#ffe08a', orrery: '#ffc24a', magink: '#a898ff', mournglory: '#7aef9a', rustmother: '#ffc85a', vitrine: '#ff8aa8', noctille: '#cbb8ff' });
const LAMPLIGHTERS = ['kilnheart', 'foldwren', 'bellwether', 'nightline', 'orrery'];
const HOLLOW_COURT = ['mournglory', 'vitrine', 'rustmother', 'magink', 'noctille'];
