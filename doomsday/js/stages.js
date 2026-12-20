/* stages.js — the arenas. Each one paints a static pixel backdrop once (cached), animates a few details each frame,
   and lists its one-way platforms. The floor is solid; platforms can be jumped through and dropped through. */
'use strict';

const STAGES = (() => {
  const seeded = s => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const bands = (c, y0, y1, cols) => { const h = (y1 - y0) / cols.length; cols.forEach((col, i) => { c.fillStyle = col; c.fillRect(0, Math.round(y0 + i * h), W, Math.ceil(h) + 1); }); };
  const stars = (c, r, n, y1, cols = ['#ffffff', '#bcd0ff', '#ffe9a0']) => { for (let i = 0; i < n; i++) { c.fillStyle = cols[Math.floor(r() * cols.length)]; c.fillRect(Math.floor(r() * W), Math.floor(r() * y1), 1, 1); } };
  function skyline(c, r, base, minH, maxH, col, win, wP = 0.25) {
    let x = -4;
    while (x < W) {
      const w = 14 + Math.floor(r() * 26), h = minH + Math.floor(r() * (maxH - minH));
      c.fillStyle = col; c.fillRect(x, base - h, w, h);
      if (r() < 0.3) { c.fillRect(x + Math.floor(w / 2) - 1, base - h - 6, 2, 6); }
      if (win) for (let yy = base - h + 3; yy < base - 3; yy += 4) for (let xx = x + 2; xx < x + w - 2; xx += 3) if (r() < wP) { c.fillStyle = win; c.fillRect(xx, yy, 1, 2); }
      x += w + Math.floor(r() * 3);
    }
  }
  function mountains(c, r, base, amp, col, step = 12) {
    c.fillStyle = col; c.beginPath(); c.moveTo(0, H); let y = base - r() * amp;
    for (let x = 0; x <= W + step; x += step) { y = U.clamp(y + (r() - 0.5) * amp * 0.9, base - amp, base); c.lineTo(x, Math.round(y)); }
    c.lineTo(W, H); c.fill();
  }
  function ground(c, S, top, body, line, pattern) {
    c.fillStyle = body; c.fillRect(0, S.floor, W, H - S.floor);
    c.fillStyle = top; c.fillRect(0, S.floor, W, 3);
    c.fillStyle = line; c.fillRect(0, S.floor + 3, W, 1);
    if (pattern) pattern(c);
  }
  function plat(c, p, style) {
    const P = {
      steel: ['#9aa3b0', '#5d6572', '#2e333d', '#ffd23a'], stone: ['#a89c88', '#6e6454', '#3c352c', null], gold: ['#ffe27a', '#c9962a', '#6e4e12', '#fff3b0'],
      rock: ['#8a7a9a', '#5a4a6a', '#2c2238', '#ff4a8a'], tech: ['#c9d3ff', '#5a6a9a', '#262c48', '#6fd3ff'], wood: ['#c08850', '#7a5030', '#3e2614', null],
    }[style] || ['#ccc', '#888', '#444', null];
    c.fillStyle = P[2]; c.fillRect(p.x, p.y, p.w, 7);
    c.fillStyle = P[1]; c.fillRect(p.x, p.y, p.w, 5);
    c.fillStyle = P[0]; c.fillRect(p.x, p.y, p.w, 2);
    if (P[3]) { c.fillStyle = P[3]; for (let x = p.x + 4; x < p.x + p.w - 2; x += 10) c.fillRect(x, p.y + 3, 2, 1); }
    if (style === 'stone') { c.fillStyle = P[1]; for (let x = p.x; x < p.x + p.w; x += 12) c.fillRect(x, p.y - 4, 7, 4); c.fillStyle = P[0]; for (let x = p.x; x < p.x + p.w; x += 12) c.fillRect(x, p.y - 4, 7, 1); }
    if (style === 'steel') { c.fillStyle = P[2]; c.fillRect(p.x + 6, p.y + 7, 3, 10); c.fillRect(p.x + p.w - 9, p.y + 7, 3, 10); }
    if (style === 'rock') { c.fillStyle = P[2]; for (let x = p.x + 4; x < p.x + p.w - 4; x += 6) c.fillRect(x, p.y + 7, 4, 2 + ((x * 7) % 5)); }
  }

  const list = [
    { id: 'nyc', name: 'MANHATTAN', music: 'battle', plat: 'steel', floor: 236,
      plats: [{ x: 56, y: 176, w: 92 }, { x: 332, y: 176, w: 92 }, { x: 194, y: 124, w: 92 }],
      paint(c, S) {
        const r = seeded(7);
        bands(c, 0, 200, ['#0b0b26', '#121236', '#1a1846', '#261c52', '#3a1f5a', '#562463', '#7a2e66']);
        stars(c, r, 70, 110);
        c.fillStyle = '#f4f1d8'; c.beginPath(); c.arc(410, 40, 13, 0, 7); c.fill(); c.fillStyle = '#d8d4b8'; c.fillRect(404, 36, 3, 3); c.fillRect(413, 44, 4, 2);
        skyline(c, r, 236, 40, 110, '#1c1a3c', '#3c3a6a', 0.2);
        c.fillStyle = '#26244a'; c.fillRect(96, 40, 30, 196); c.fillRect(102, 26, 18, 14); c.fillRect(110, 8, 2, 18);
        c.fillStyle = '#6fd3ff'; c.fillRect(102, 30, 18, 2); for (let y = 48; y < 230; y += 6) { c.fillStyle = r() < 0.6 ? '#ffd27a' : '#3a3866'; c.fillRect(100 + ((y / 6) % 3) * 8, y, 4, 2); }
        skyline(c, r, 236, 30, 80, '#100f26', '#ffd27a', 0.18);
        ground(c, S, '#4a4a5a', '#2a2a36', '#1a1a24', g => { g.fillStyle = '#ffd23a'; for (let x = 8; x < W; x += 34) g.fillRect(x, S.floor + 16, 16, 2); });
      },
      anim(c, S, t) { if (Math.floor(t * 2) % 2) { c.fillStyle = '#ff3a3a'; c.fillRect(110, 7, 2, 2); } } },

    { id: 'wakanda', name: 'WAKANDA', music: 'battle', plat: 'tech', floor: 236,
      plats: [{ x: 40, y: 180, w: 100 }, { x: 340, y: 180, w: 100 }, { x: 180, y: 130, w: 120 }],
      paint(c, S) {
        const r = seeded(11);
        bands(c, 0, 210, ['#2c1450', '#4a1a5e', '#7a2462', '#b53a5a', '#e0604a', '#f08a3a', '#f8b24a']);
        c.fillStyle = '#ffe9a0'; c.beginPath(); c.arc(240, 170, 26, 0, 7); c.fill();
        mountains(c, r, 200, 70, '#5a2a5e'); mountains(c, r, 216, 40, '#3c1c48');
        for (let i = 0; i < 9; i++) {
          const x = 20 + i * 52 + Math.floor(r() * 10), h = 50 + Math.floor(r() * 80);
          c.fillStyle = '#24163a'; c.fillRect(x, 236 - h, 14, h); c.beginPath(); c.arc(x + 7, 236 - h, 7, Math.PI, 0); c.fill();
          c.fillStyle = '#6fd3ff'; for (let y = 236 - h + 4; y < 230; y += 8) c.fillRect(x + 6, y, 2, 3);
        }
        ground(c, S, '#e0b060', '#9a6a30', '#6e4a20', g => { g.fillStyle = '#6fd3ff'; for (let x = 0; x < W; x += 24) { g.fillRect(x, S.floor + 9, 10, 1); g.fillRect(x + 12, S.floor + 20, 10, 1); } });
      },
      anim(c, S, t) { c.fillStyle = 'rgba(111,211,255,0.5)'; const x = (t * 30) % (W + 40) - 20; c.fillRect(x, 70, 8, 1); c.fillRect(x + 2, 71, 4, 1); } },

    { id: 'asgard', name: 'ASGARD', music: 'battle', plat: 'gold', floor: 234,
      plats: [{ x: 66, y: 170, w: 84 }, { x: 330, y: 170, w: 84 }, { x: 198, y: 118, w: 84 }],
      paint(c, S) {
        const r = seeded(23);
        bands(c, 0, 234, ['#060a24', '#0a1236', '#0e1a4a', '#14265c', '#1a3470', '#20427e']);
        stars(c, r, 90, 150);
        c.fillStyle = '#2a2a52'; c.beginPath(); c.arc(80, 60, 30, 0, 7); c.fill(); c.fillStyle = '#3a3a6a'; c.beginPath(); c.arc(74, 54, 10, 0, 7); c.fill();
        const gold = ['#c9962a', '#e8b84a', '#8a6420'];
        for (let i = 0; i < 14; i++) {
          const x = 150 + i * 14 + Math.floor(r() * 6), h = 40 + Math.abs(7 - i) * -4 + 60 + Math.floor(r() * 30);
          c.fillStyle = gold[i % 3]; c.fillRect(x, 220 - h, 8, h); c.beginPath(); c.moveTo(x, 220 - h); c.lineTo(x + 4, 206 - h); c.lineTo(x + 8, 220 - h); c.fill();
          c.fillStyle = '#ffe9a0'; c.fillRect(x + 3, 230 - h, 2, 3);
        }
        mountains(c, r, 226, 26, '#0a1030');
        const rb = ['#ff4a4a', '#ff9b2f', '#ffe066', '#5be38a', '#4aa8ff', '#9a6aff'];
        c.fillStyle = '#20204a'; c.fillRect(0, S.floor, W, H - S.floor);
        rb.forEach((col, i) => { c.fillStyle = col; c.fillRect(0, S.floor + i * 2, W, 2); });
        c.fillStyle = '#fff'; c.fillRect(0, S.floor, W, 1);
      },
      anim(c, S, t) {
        c.save(); c.globalAlpha = 0.35;
        for (let i = 0; i < 3; i++) { c.fillStyle = ['#3dffb0', '#4af0ff', '#9a6aff'][i]; for (let x = 0; x < W; x += 4) c.fillRect(x, 30 + i * 9 + Math.round(Math.sin(x * 0.03 + t * (0.8 + i * 0.3)) * 6), 4, 2); }
        c.restore();
      } },

    { id: 'latveria', name: 'CASTLE DOOM', music: 'doom', plat: 'stone', floor: 236,
      plats: [{ x: 50, y: 172, w: 96 }, { x: 334, y: 172, w: 96 }, { x: 192, y: 122, w: 96 }],
      paint(c, S) {
        const r = seeded(31);
        bands(c, 0, 236, ['#0c140e', '#121c14', '#18261a', '#1e3020', '#243a26', '#2c4430']);
        c.fillStyle = '#0e1610';
        for (const [x, w, h] of [[20, 60, 140], [100, 40, 110], [150, 180, 90], [340, 40, 120], [390, 70, 150]]) {
          c.fillRect(x, 236 - h, w, h);
          for (let i = x; i < x + w; i += 8) c.fillRect(i, 236 - h - 5, 5, 5);
          c.fillStyle = '#ffd27a'; for (let k = 0; k < 3; k++) if (r() < 0.8) c.fillRect(x + 6 + Math.floor(r() * (w - 12)), 236 - h + 12 + Math.floor(r() * (h - 40)), 2, 4); c.fillStyle = '#0e1610';
        }
        c.beginPath(); c.moveTo(214, 146); c.lineTo(240, 92); c.lineTo(266, 146); c.fill(); c.fillRect(224, 146, 32, 4);
        for (const x of [170, 300]) { c.fillStyle = '#1f6b2f'; c.fillRect(x, 160, 12, 30); c.fillStyle = '#d8b23a'; c.fillRect(x + 4, 168, 4, 4); }
        ground(c, S, '#6e6454', '#4a4238', '#2c261e', g => { g.fillStyle = '#3c352c'; for (let y = S.floor + 8; y < H; y += 8) for (let x = (y / 8) % 2 * 8; x < W; x += 16) g.fillRect(x, y, 1, 7); });
      },
      anim(c, S, t) {
        const k = (t * 0.7) % 4;
        if (k > 3.75 && k < 3.85) { c.fillStyle = 'rgba(58,255,122,0.15)'; c.fillRect(0, 0, W, S.floor); c.strokeStyle = '#7affa8'; c.beginPath(); let x = 330; c.moveTo(x, 0); for (let y = 0; y < 120; y += 14) { x += U.rnd(-10, 10); c.lineTo(x, y); } c.stroke(); }
      } },

    { id: 'incursion', name: 'INCURSION ZONE', music: 'incursion', plat: 'rock', floor: 236,
      plats: [{ x: 58, y: 170, w: 86 }, { x: 336, y: 170, w: 86 }, { x: 197, y: 120, w: 86 }],
      paint(c, S) {
        const r = seeded(47);
        bands(c, 0, 236, ['#08020e', '#120418', '#1c0622', '#2a0a2c', '#3a0e34', '#4e1238']);
        stars(c, r, 110, 200, ['#ffffff', '#ffb0d0', '#b0d0ff']);
        c.fillStyle = '#ff4a6a'; c.beginPath(); c.arc(300, -30, 132, 0, 7); c.fill();
        c.fillStyle = '#1a4a8a'; c.beginPath(); c.arc(300, -30, 128, 0, 7); c.fill();
        c.fillStyle = '#2a8a5a'; for (let i = 0; i < 26; i++) { const a = r() * Math.PI, d = 30 + r() * 90; c.fillRect(300 + Math.cos(a) * d, -30 + Math.sin(a) * d, 6 + r() * 14, 3 + r() * 6); }
        c.fillStyle = 'rgba(255,255,255,0.15)'; c.beginPath(); c.arc(280, -50, 118, 0, 7); c.fill();
        c.strokeStyle = '#ffffff'; c.lineWidth = 1;
        for (let k = 0; k < 3; k++) { c.beginPath(); let x = 60 + k * 70, y = 40 + k * 30; c.moveTo(x, y); for (let i = 0; i < 6; i++) { x += 8 + r() * 10; y += (r() - 0.5) * 18; c.lineTo(x, y); } c.stroke(); }
        skyline(c, r, 236, 20, 70, '#1a0820', '#ff4a8a', 0.08);
        ground(c, S, '#5a3a5a', '#2c1830', '#1a0c1e', g => { g.fillStyle = '#ff4a8a'; for (let x = 10; x < W; x += 46) { g.fillRect(x, S.floor + 6, 1, 8); g.fillRect(x + 1, S.floor + 13, 6, 1); g.fillRect(x + 7, S.floor + 14, 1, 10); } });
      },
      anim(c, S, t) { c.fillStyle = 'rgba(255,74,106,' + (0.08 + Math.sin(t * 2) * 0.06) + ')'; c.fillRect(0, 0, W, 100); } },

    { id: 'battleworld', name: 'BATTLEWORLD', music: 'boss', plat: 'gold', floor: 236,
      plats: [{ x: 48, y: 174, w: 92 }, { x: 340, y: 174, w: 92 }, { x: 190, y: 124, w: 100 }],
      paint(c, S) {
        const r = seeded(59);
        bands(c, 0, 236, ['#1a0a2a', '#2a0e3a', '#3c1446', '#5a1c4a', '#7a2a4a', '#9a3a3a']);
        c.fillStyle = 'rgba(58,255,122,0.12)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(160, 0); c.lineTo(120, 236); c.lineTo(0, 236); c.fill();
        c.fillStyle = 'rgba(255,170,58,0.12)'; c.beginPath(); c.moveTo(330, 0); c.lineTo(W, 0); c.lineTo(W, 236); c.lineTo(370, 236); c.fill();
        stars(c, r, 50, 120);
        c.fillStyle = '#140818';
        c.fillRect(222, 62, 36, 60); c.beginPath(); c.arc(240, 58, 14, Math.PI, 0); c.fill(); c.fillRect(226, 56, 28, 14);
        c.beginPath(); c.moveTo(222, 70); c.lineTo(196, 200); c.lineTo(284, 200); c.lineTo(258, 70); c.fill();
        c.fillStyle = '#e8c24a'; c.fillRect(233, 62, 4, 2); c.fillRect(243, 62, 4, 2);
        c.fillStyle = '#140818'; c.fillRect(150, 196, 180, 40); for (let x = 150; x < 330; x += 10) c.fillRect(x, 190, 6, 6);
        mountains(c, r, 222, 30, '#24102a');
        ground(c, S, '#f0e6c8', '#c8b890', '#8a7a58', g => { g.fillStyle = '#e8c24a'; for (let x = 0; x < W; x += 20) g.fillRect(x, S.floor + 3, 1, H); });
      },
      anim(c, S, t) { c.fillStyle = 'rgba(255,226,122,' + (0.25 + Math.sin(t * 3) * 0.2) + ')'; c.fillRect(232, 61, 6, 4); c.fillRect(242, 61, 6, 4); } },

    { id: 'carrier', name: 'HELICARRIER', music: 'battle', plat: 'steel', floor: 232,
      plats: [{ x: 76, y: 172, w: 84 }, { x: 320, y: 172, w: 84 }, { x: 200, y: 122, w: 80 }],
      paint(c, S) {
        const r = seeded(71);
        bands(c, 0, 232, ['#2a5a9a', '#3a6eb0', '#4a82c4', '#5e98d4', '#78aee0', '#9cc6ea']);
        c.fillStyle = '#d8e8f6'; for (let i = 0; i < 6; i++) { const x = r() * W, y = 150 + r() * 70; c.beginPath(); c.ellipse(x, y, 40, 8, 0, 0, 7); c.fill(); }
        c.fillStyle = '#4a5260'; c.fillRect(380, 120, 60, 112); c.fillRect(394, 96, 30, 24); c.fillStyle = '#9ff7ff'; c.fillRect(398, 102, 22, 6);
        ground(c, S, '#6b7480', '#4a525e', '#2e333d', g => { g.fillStyle = '#ffd23a'; for (let x = 0; x < W; x += 40) g.fillRect(x, S.floor + 10, 20, 2); g.fillStyle = '#ffffff'; g.fillRect(0, S.floor + 24, W, 1); });
      },
      anim(c, S, t) { c.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 4; i++) { const x = ((t * (14 + i * 6) + i * 140) % (W + 120)) - 60, y = 26 + i * 22; c.fillRect(x, y, 50, 6); c.fillRect(x + 10, y - 4, 26, 4); } } },
  ];

  const S = {};
  for (const s of list) {
    s.left = 4; s.right = W - 4;
    S[s.id] = s;
  }
  const cache = {};
  S.bg = id => {
    if (!cache[id]) { const cv = U.canvas(W, H), c = cv.getContext('2d'); const st = S[id]; st.paint(c, st); for (const p of st.plats) plat(c, p, st.plat); cache[id] = cv; }
    return cache[id];
  };
  S.list = list;
  return S;
})();
