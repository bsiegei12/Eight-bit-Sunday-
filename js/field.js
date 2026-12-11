/* field.js — the on-field engine: 11-on-11 play simulation, controls and pixel rendering.
   Field coordinates are in yards: x 0..120 (end zones 0-10 and 110-120), y 0..53.33.
   The user's offense always drives toward +x. */
'use strict';

const FW = 640, FH = 360, SX = 12, SY = 5, TOP = 64, FLD_H = 53.33, MIDY = 26.665, HASH = [23.58, 29.75];
const HALF_W = FW / SX / 2;

const ROUTES = {
  go: { pts: [[28, 0]], cont: 1 }, seam: { pts: [[26, 1]], cont: 1 },
  slant: { pts: [[2, 0], [7, 5]], cont: 1 }, out: { pts: [[6, 0], [6, -9]], cont: 1 },
  dig: { pts: [[11, 0], [11, 14]], cont: 1 }, post: { pts: [[11, 0], [26, 9]], cont: 1 },
  corner: { pts: [[11, 0], [22, -9]], cont: 1 }, curl: { pts: [[11, 0], [9, 1]], cont: 0 },
  hitch: { pts: [[6, 0], [5, 0]], cont: 0 }, flat: { pts: [[1, -3], [2, -10]], cont: 1 },
  wheel: { pts: [[1, -5], [7, -8], [30, -8]], cont: 1 }, drag: { pts: [[2, 1], [3, 24]], cont: 1 },
  drag2: { pts: [[5, 1], [6, 24]], cont: 1 }, comeback: { pts: [[15, 0], [12, -3]], cont: 0 },
  screen: { pts: [[-1.5, -4], [-1.2, -7.5]], cont: 0 }, check: { pts: [[2, -3], [5, -3]], cont: 0 },
  angle: { pts: [[2, -3], [6, 4]], cont: 1 }, out10: { pts: [[10, 0], [10, -9]], cont: 1 },
};

const PLAYS = [
  { id: 'slants', name: 'Quick Slants', type: 'pass', form: 'gun', drop: 2, tip: 'Fast throws inside. Beats the blitz.', r: { X: 'slant', Z: 'slant', SL: 'hitch', TE: 'flat', RB: 'check' } },
  { id: 'curl', name: 'Curl Flat', type: 'pass', form: 'gun', drop: 2.5, tip: 'Curls at 10 with a flat outlet.', r: { X: 'curl', Z: 'curl', SL: 'flat', TE: 'out', RB: 'block' } },
  { id: 'mesh', name: 'Mesh Cross', type: 'pass', form: 'gun', drop: 2.5, tip: 'Two crossing drags rub man coverage.', r: { X: 'post', Z: 'dig', SL: 'drag', TE: 'drag2', RB: 'flat' } },
  { id: 'smash', name: 'Smash', type: 'pass', form: 'gun', drop: 3, tip: 'Corner over a hitch. Beats Cover 2.', r: { X: 'hitch', Z: 'comeback', SL: 'corner', TE: 'seam', RB: 'check' } },
  { id: 'verts', name: 'Four Verticals', type: 'pass', form: 'gun', drop: 3.5, tip: 'Everyone goes deep. Needs time.', r: { X: 'go', Z: 'go', SL: 'seam', TE: 'seam', RB: 'block' } },
  { id: 'pa', name: 'Play-Action Shot', type: 'pass', form: 'ace', drop: 7, pa: true, tip: 'Fake the run, then a deep post.', r: { X: 'post', Z: 'go', SL: 'out10', TE: 'block', RB: 'fake' } },
  { id: 'screen', name: 'RB Screen', type: 'pass', form: 'gun', drop: 3, screen: true, tip: 'Let the rush in, dump it to the back.', r: { X: 'go', Z: 'go', SL: 'go', TE: 'block', RB: 'screen' } },
  { id: 'zone', name: 'Inside Zone', type: 'run', form: 'ace', lane: [[-2.5, 0.8], [2, 1.5], [12, 1.5]], tip: 'Hand off between the tackles.', r: { X: 'block', Z: 'block', SL: 'block', TE: 'block' } },
  { id: 'stretch', name: 'Outside Stretch', type: 'run', form: 'ace', lane: [[-3, 4], [0, 9], [10, 11]], tip: 'Bounce it to the edge.', r: { X: 'block', Z: 'block', SL: 'block', TE: 'block' } },
  { id: 'draw', name: 'QB Draw', type: 'qbrun', form: 'gun', drop: 1, tip: 'Fake a pass, then the QB runs.', r: { X: 'go', Z: 'go', SL: 'go', TE: 'block', RB: 'block' } },
];

const FORMS = {
  gun: { QB: [-5, 0], RB: [-5, 2.2] },
  ace: { QB: [-1.1, 0], RB: [-6.5, 0] },
};

const DCALLS = ['man', 'cover2', 'cover3', 'blitz'];

const pk = (e, id) => !!(e && e.p && R.has(e.p, id));   // perk (always on)
const fx = (e, k) => (e && e.p ? R.fx(e.p, k) : 0);     // X-Factor strength while on fire, 0 otherwise
const at = (e, k, d = 60) => (e && e.p && e.p.a[k] != null ? e.p.a[k] : d);

/* difficulty: how the defense plays. Plain keys when you have the ball, d_ keys when you are on defense
   (the CPU offense then faces a tougher defense so drives look like real football). react: added reaction time,
   spd: defender speed, blk: how long blocks hold, acc: throw spread, tkl: added tackle chance, int: interception
   and contested-catch edge, tmin: the lowest tackle chance. Adaptive slides every knob from Hard toward Impossible
   (Coach.bal) and hands the engine the result as lineup option B. */
const BAL = {
  easy: { react: 0.12, spd: 0.94, blk: 1.2, acc: 0.8, tkl: -0.1, int: -0.07, tmin: 0.3 },
  normal: { react: 0, spd: 1, blk: 1, acc: 1, tkl: 0, int: 0, tmin: 0.3 },
  hard: { react: -0.06, spd: 1.03, blk: 0.88, acc: 1.1, tkl: 0.06, int: 0.05, tmin: 0.3 },
  d_easy: { react: -0.15, spd: 1.08, blk: 0.75, acc: 1.3, tkl: 0.15, int: 0, tmin: 0.3 },
  d_normal: { react: -0.11, spd: 1.06, blk: 0.8, acc: 1.24, tkl: 0.11, int: 0, tmin: 0.3 },
  d_hard: { react: -0.06, spd: 1.03, blk: 0.88, acc: 1.1, tkl: 0.06, int: 0, tmin: 0.3 },
  // Impossible: defenders jump every route, outrun everyone, blow up blocks and rarely miss; your throws spray.
  impossible: { react: -0.22, spd: 1.1, blk: 0.55, acc: 1.45, tkl: 0.22, int: 0.06, tmin: 0.3 },
  // ...and when you defend, your players are a step slow, can't get off blocks and miss tackles; the CPU passer rarely misses.
  d_impossible: { react: 0.12, spd: 0.97, blk: 1.45, acc: 0.65, tkl: -0.2, int: -0.4, tmin: 0.15 },
  // _max: Impossible's top gear, used whenever you get ahead (or are tied in the 4th quarter or overtime)
  impossible_max: { react: -0.3, spd: 1.2, blk: 0.4, acc: 1.9, tkl: 0.35, int: 0.3, tmin: 0.3 },
  d_impossible_max: { react: 0.3, spd: 0.84, blk: 1.9, acc: 0.45, tkl: -0.35, int: -0.5, tmin: 0.1 },
};

/* 2-player keyboard: each player keeps his own keys whichever side of the ball he is on */
const PKEYS = {
  p1: { u: 'KeyW', d: 'KeyS', l: 'KeyA', r: 'KeyD', act: ['Space'], sw: ['KeyQ', 'KeyE'], thr: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'] },
  p2: { u: 'ArrowUp', d: 'ArrowDown', l: 'ArrowLeft', r: 'ArrowRight', act: ['Enter', 'NumpadEnter', 'Slash', 'ShiftRight'], sw: ['Period', 'Quote'],
    thr: ['Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'], thr2: ['Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5'] },
};
const PKEY_OF = {};
for (const [who, K] of Object.entries(PKEYS)) for (const c of [K.u, K.d, K.l, K.r, ...K.act, ...K.sw, ...K.thr, ...(K.thr2 || [])]) PKEY_OF[c] = who;

function mkEnt(p, side, role, x, y, kit) {
  const a = p ? p.a : {};
  const spd = a.SPD || 60, acl = a.ACL || a.AGI || 60;
  const track = p && R.has(p, 'track') ? 1 : 0;
  const sp = p ? Math.max(1, R.fx(p, 'speed')) : 1, accel = p ? Math.max(1, R.fx(p, 'accel')) : 1;
  return {
    p, side, role, x, y, vx: 0, vy: 0, kit,
    max: (4.7 + (spd - 40) / 59 * 3.3) * sp * (track ? 1.03 : 1), acc: (13 + acl / 9) * accel * (track ? 1.15 : 1),
    lunge: 0, lungeCD: 0,
    route: null, ri: 0, zone: null, man: null, st: 'idle', eng: null, blockT: 0, freed: false, stun: 0,
    juke: 0, jukeCD: 0, tkCD: 0, react: 0, slow: 0, anim: Math.random() * 4, face: side === 'O' ? 1 : -1,
    perc: { x, y, vx: 0, vy: 0 }, blockedOnce: false, label: 0, down: 0,
  };
}

class Field {
  constructor(cv) {
    this.cv = cv;
    this.g = cv ? cv.getContext('2d') : null;
    if (cv) { cv.width = FW; cv.height = FH; this.g.imageSmoothingEnabled = false; }
    this.ents = []; this.ball = null; this.phase = 'idle'; this.camX = 40; this.t = 0;
    this.keys = {}; this.ptr = null; this.pops = []; this.parts = []; this.shake = 0; this.flash = 0;
    this.home = null; this.away = null; this.los = 35; this.fdX = 45; this.by = MIDY;
    this.diff = 'normal'; this.bal = 'normal'; this.B = BAL.normal; this.adapt = null; this.userD = false; this.auto = false; this.onResult = null; this.onTick = null; this.onSnap = null;
    this.kick = null; this.mirror = false; this.banner = null; this.headless = !cv;
    this.pvp = null; this.dctrl = null; this.codes = {}; this.star = null;
    if (cv) {
      this.bindInput();
      this.last = performance.now();
      const loop = now => { const dt = Math.min(0.034, (now - this.last) / 1000); this.last = now; this.step(dt); this.render(); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
  }

  step(dt) { this.t += dt; if (this.onTick) this.onTick(dt); this.update(dt); }

  /* ------------------------------------------------------------ teams & kits */
  setTeams(home, away) {
    this.home = home; this.away = away;
    if (this.g) this.crowd = this.makeCrowd();
  }
  kitFor(team) {
    const home = team === this.home;
    const dark = U.lum(team.c1) < 0.5 ? team.c1 : (team.c2 || '#333');
    const trim = team.c2 && team.c2 !== dark ? team.c2 : (team.c3 || '#ffffff');
    return home ? { jersey: dark, trim, pants: U.lum(trim) > 0.35 ? trim : '#d8d8d8', helmet: team.c1, stripe: trim }
      : { jersey: '#f4f4f0', trim: dark, pants: '#d8d8d2', helmet: team.c1, stripe: trim };
  }

  /* ------------------------------------------------------------ lineup */
  lineup(o) {
    this.o = o; this.los = o.los; this.fdX = o.fdX ?? o.los + 10; this.mirror = !!o.mirror;
    this.by = o.by ?? MIDY; this.play = o.play; this.diff = o.diff || this.diff;
    // when the user plays defense, "easy" should favour the defense: swap the engine's balance tables
    this.userD = !!o.userD; this.bal = (this.userD ? 'd_' : '') + (BAL[this.diff] ? this.diff : 'normal');
    this.B = o.B || BAL[this.bal] || BAL.normal; this.adapt = o.adapt || null; // Adaptive: knobs and scouting hints
    this.throwInfo = null; this.scrambled = false; this.jukeN = 0; this.jukeWins = 0;
    this.pvp = o.pvp || null; this.dctrl = null; // 2 players: pvp = { o: 'p1'|'p2', d: 'p1'|'p2', live: second player steers a defender }
    this.presSet = new Set();
    this.ents = []; this.pops = []; this.parts = []; this.result = null; this.t = 0; this.kick = null; this.banner = null;
    this.phase = 'pre'; this.thrown = false; this.handed = false; this.runRead = false; this.caught = false;
    this.ctrl = null; this.passOK = false; this.dcall = o.dcall || 'man'; this.pressure = 0;
    this.catcher = this.intBy = this.tackler = this.pdBy = this.pass = this.target = this.fumbleBy = this.dropped = null;
    this.assists = []; this.fumbleLost = false; this.autoT = null; this.userSteered = false; this.paT = 0; this.down = o.down || 0;
    const by = this.by, los = this.los, fl = o.flip ? -1 : 1;
    const play = o.play, F = FORMS[play.form];
    const S = o.offS, D = o.defS, kO = this.kitFor(o.offTeam), kD = this.kitFor(o.defTeam);
    const add = (p, side, role, x, y) => { const e = mkEnt(p, side, role, x, U.clamp(y, 1.2, FLD_H - 1.2), side === 'O' ? kO : kD); this.ents.push(e); return e; };
    // offense
    this.OL = S.OL.slice(0, 5).map((p, i) => add(p, 'O', 'OL', los - 0.6, by + (i - 2) * 2 * fl));
    this.QB = add(S.QB[0], 'O', 'QB', los + F.QB[0], by + F.QB[1] * fl);
    this.RB = add(S.RB[0], 'O', 'RB', los + F.RB[0], by + F.RB[1] * fl);
    this.TE = add(S.TE[0], 'O', 'TE', los - 0.8, by + 5.5 * fl);
    this.X = add(S.WR[0], 'O', 'X', los - 0.6, fl > 0 ? 5 : FLD_H - 5);
    this.Z = add(S.WR[1], 'O', 'Z', los - 1.2, fl > 0 ? FLD_H - 5 : 5);
    this.SL = add(S.WR[2], 'O', 'SL', los - 1.2, fl > 0 ? Math.max(10, by - 9) : Math.min(FLD_H - 10, by + 9));
    this.rcv = [this.X, this.SL, this.TE, this.RB, this.Z];
    for (const r of this.rcv) {
      const name = play.r[r.role];
      const def = ROUTES[name];
      r.st = name === 'block' || name === 'fake' ? name : (def ? 'route' : 'block');
      if (def) {
        const inn = r.y < by - 0.1 ? 1 : r.y > by + 0.1 ? -1 : -fl;
        r.route = { pts: def.pts.map(([dx, dy]) => [r.x + dx, U.clamp(r.y + dy * inn, 1, FLD_H - 1)]), cont: def.cont, sx: r.x, sy: r.y };
      }
    }
    if (play.type !== 'pass') for (const r of [this.X, this.Z, this.SL, this.TE]) if (play.type === 'run') r.st = 'block';
    [...this.rcv].sort((a, b) => a.y - b.y).filter(r => r.st === 'route').forEach((r, i) => { r.label = i + 1; });
    // defense
    const dl = [D.EDGE[0], D.DT[0], D.DT[1], D.EDGE[1]];
    const dly = [-5.5, -1.2, 1.2, 7.5];
    this.DL = dl.map((p, i) => add(p, 'D', i % 3 === 0 ? 'EDGE' : 'DT', los + 1, by + dly[i] * fl));
    this.LB = [add(D.LB[0], 'D', 'LB', los + 4.5, by - 2.5 * fl), add(D.LB[1], 'D', 'LB', los + 4.5, by + 3 * fl)];
    const call = this.dcall, press = call === 'man' || call === 'blitz';
    const cbOn = (p, r, i) => add(p, 'D', 'CB', los + (press ? 1.6 : i < 2 ? 6.5 : 4.5), r.y + (r.y < by ? 0.8 : -0.8));
    this.CB = [cbOn(D.CB[0], this.X, 0), cbOn(D.CB[1], this.Z, 1), cbOn(D.CB[2], this.SL, 2)];
    this.S = [add(D.S[0], 'D', 'S', los + 13, by - 9 * fl), add(D.S[1], 'D', 'S', los + 13, by + 9 * fl)];
    this.assignDefense();
    const qb = this.QB;
    this.ball = { st: 'held', h: qb, x: qb.x, y: qb.y, z: 1 };
    // centre ball with center lineman visually
    this.ball.x = los; this.ball.y = by; this.ball.h = null; this.ball.st = 'snap';
    this.camX = U.clamp(this.mirror ? 111 - los : los + 9, HALF_W - 6, 126 - HALF_W);
    if (o.user && !this.auto) this.ctrl = null;
    if (this.userD) {
      const ds = this.defOrder();
      this.ctrl = ds[U.clamp(o.ctrlIdx ?? 0, 0, ds.length - 1)] || ds[0];
    }
    if (this.pvp && this.pvp.live) { const ds = this.defOrder(); this.dctrl = ds[U.clamp(o.ctrlIdx ?? 0, 0, ds.length - 1)] || ds[0]; }
  }
  /* defenders in the order the switch button cycles through them before the snap */
  defOrder() { return [...this.LB, ...this.S, ...this.CB, ...this.DL]; }

  assignDefense() {
    const los = this.los, by = this.by, c = this.dcall, X = this.X, Z = this.Z, SL = this.SL, TE = this.TE, RB = this.RB;
    const zone = (e, x, y, r, deep) => { e.st = 'zone'; e.zone = { x: los + x, y: U.clamp(y, 3, FLD_H - 3), r, deep }; };
    const man = (e, r) => { e.st = 'man'; e.man = r; e.perc = { x: r.x, y: r.y, vx: 0, vy: 0 }; };
    for (const d of this.DL) d.st = 'rush';
    const [CB1, CB2, CB3] = this.CB, [S1, S2] = this.S, [LB1, LB2] = this.LB;
    const top = X.y < by ? 1 : -1; // which side X is on (1: top)
    if (c === 'man' || c === 'blitz') {
      man(CB1, X); man(CB2, Z); man(CB3, SL);
      zone(S1, 15, by, 16, true);
      if (c === 'man') { man(S2, TE); man(LB1, RB); zone(LB2, 5, by, 6); }
      else { man(S2, TE); LB1.st = 'rush'; LB2.st = 'rush'; S2.x = los + 6; S2.y = TE.y; }
    } else if (c === 'cover2') {
      zone(CB1, 4, top > 0 ? 7 : FLD_H - 7, 7); zone(CB2, 4, top > 0 ? FLD_H - 7 : 7, 7);
      zone(CB3, 7, SL.y + (SL.y < by ? 2 : -2), 6); zone(LB1, 7, by - 2, 6); zone(LB2, 7, by + 5 * (TE.y > by ? 1 : -1), 6);
      zone(S1, 16, by - 11, 14, true); zone(S2, 16, by + 11, 14, true);
    } else { // cover3
      zone(CB1, 15, X.y < by ? 9 : FLD_H - 9, 12, true); zone(CB2, 15, Z.y < by ? 9 : FLD_H - 9, 12, true);
      zone(S1, 18, by, 13, true); zone(S2, 6, TE.y > by ? FLD_H - 12 : 12, 7);
      zone(CB3, 6, SL.y < by ? 12 : FLD_H - 12, 7); zone(LB1, 6, by - 4, 6); zone(LB2, 6, by + 4, 6);
    }
    if (this.o.prevent) for (const d of [...this.CB, ...this.S, ...this.LB]) if (d.zone) { d.zone.x += 5; d.zone.r += 2; }
    if (this.o.stack) { // stack the box: linebackers and a safety creep up to stop the run
      for (const d of this.LB) if (d.zone) { d.zone.x = los + 3; d.zone.r = 5; }
      const s2 = this.S[1]; if (s2.zone && !s2.zone.deep) { s2.zone.x = los + 5; s2.zone.r = 5; }
      for (const d of [...this.LB, this.S[1]]) { d.x = Math.min(d.x, los + 4); }
    }
    const B = this.B, dk = B.react;
    for (const d of this.ents) if (d.side === 'D') {
      const skill = d.st === 'man' ? at(d, 'MCV', at(d, 'COV')) : d.st === 'zone' ? at(d, 'ZCV', at(d, 'COV')) : at(d, 'PRC', at(d, 'TKL'));
      let r = 0.42 - (skill - 40) / 240 + dk;
      if (pk(d, 'film')) r *= 0.85;
      if (d.st === 'man') {
        if (pk(d, 'blanket')) r *= 0.75;
        r *= 1 - 0.6 * Math.min(1, fx(d, 'lock'));
        if (pk(d.man, 'sharp')) r += 0.08;
        r += 0.25 * fx(d.man, 'sep');
      }
      const zf = fx(d, 'zone');
      if (d.st === 'zone' && zf) { r *= 1 - 0.5 * Math.min(1, zf); d.zone.r *= 1 + 0.35 * zf; }
      if (this.o.stack && (d.role === 'LB' || d.role === 'S')) r *= 0.85;
      d.react = U.clamp(r, 0.06, 0.75);
      d.max *= B.spd;
    }
    if (this.adapt) this.applyScouting(this.adapt);
  }

  /* Adaptive defense: lean the coverage toward what the scouting report on the user expects. */
  applyScouting(A) {
    const los = this.los, defs = this.ents.filter(d => d.side === 'D'), zones = defs.filter(d => d.zone);
    const nearest = (list, y) => list.slice().sort((a, b) => Math.abs(a.zone.y - y) - Math.abs(b.zone.y - y))[0];
    // bracket the favourite target: tighter man coverage, and the closest deep and underneath zones slide over
    const fav = A.shade && A.shadeK > 0 ? this[A.shade] : null;
    if (fav && fav.st === 'route') {
      for (const d of defs) if (d.man === fav) d.tight = A.shadeK;
      const deep = nearest(zones.filter(d => d.zone.deep), fav.y), und = nearest(zones.filter(d => !d.zone.deep), fav.y);
      if (deep) deep.zone.y += U.clamp(fav.y - deep.zone.y, -6, 6) * A.shadeK;
      if (und) und.zone.y += U.clamp(fav.y - und.zone.y, -4, 4) * A.shadeK;
    }
    for (const d of zones) {
      // throw depth: deep zones sit deeper against a deep thrower, underneath zones squat against a short one
      if (A.depth) d.zone.x += A.depth * (d.zone.deep ? 3 : 1.5);
      // favourite side of the field
      if (A.side) d.zone.y = U.clamp(d.zone.y + A.side * 2.5, 3, FLD_H - 3);
      // expecting a run: safeties creep into the box
      if (A.box > 0 && d.role === 'S') d.zone.x = Math.max(los + 6, d.zone.x - 5 * A.box);
    }
    // a scrambling QB gets a linebacker spy
    if (A.spy) { // prefer the zone linebacker so nobody's man is left uncovered
      const lb = this.LB.find(l => l.st === 'zone') || this.LB.find(l => l.st !== 'rush' && !l.man);
      if (lb) { lb.st = 'spy'; lb.zone = null; }
    }
    for (const d of defs) {
      let r = d.react;
      if (A.read) r *= 0.72;               // the defense diagnosed the play
      if (d.tight) r *= 1 - 0.35 * d.tight;
      d.react = Math.max(0.06, r);
    }
  }

  /* ------------------------------------------------------------ snap */
  snap() {
    if (this.phase !== 'pre') return;
    this.phase = 'live'; this.t = 0; this.snapT = 0;
    SFX.hike();
    const play = this.play, qb = this.QB, los = this.los;
    this.ball = { st: 'held', h: qb, x: qb.x, y: qb.y, z: 1.2 };
    this.passOK = play.type === 'pass' || play.type === 'qbrun';
    qb.st = 'drop';
    const fl0 = this.o.flip ? -1 : 1, ln0 = (play.lane || [[-2.5, 0.8]])[0];
    qb.dropTo = play.type === 'run' ? { x: los + ln0[0] + 0.3, y: U.clamp(this.by + (ln0[1] - 0.9) * fl0, 2, FLD_H - 2) } : { x: qb.x - (play.drop || 2), y: qb.y };
    if (play.type === 'run' || play.pa) {
      const lane = play.lane || [[-2.5, 0.8], [2, 1.5], [12, 1.5]];
      const fl = this.o.flip ? -1 : 1;
      this.RB.st = play.pa ? 'fake' : 'runlane';
      this.RB.lane = lane.map(([dx, dy]) => [los + dx, U.clamp(this.by + dy * fl, 2, FLD_H - 2)]); this.RB.ri = 0;
    }
    if (play.type === 'qbrun') qb.drawT = 0.75;
    // press coverage: a strong jam slows the receiver's release
    for (const d of this.CB.concat(this.S)) if (d.st === 'man' && d.man && d.x - this.los < 2.5) {
      const edge = at(d, 'PRE', 60) - at(d.man, 'RLS', at(d.man, 'RTE', 65));
      if (edge > 8 || pk(d, 'blanket')) { d.man.slow = 0.35 + Math.max(0, edge) / 100; }
    }
    this.smokeUsed = false;
    this.setupBlocks();
    if (this.adapt?.read) this.pop(los + 5, this.by - 5, 'THEY READ IT!', '#ff6a5a');
    if (this.onSnap) this.onSnap();
  }

  setupBlocks() {
    const pass = this.play.type !== 'run';
    const rushers = this.ents.filter(d => d.side === 'D' && d.st === 'rush').sort((a, b) => a.y - b.y);
    const blockers = this.OL.slice().sort((a, b) => a.y - b.y);
    const extra = [];
    if (this.TE.st === 'block') extra.push(this.TE);
    if (this.RB.st === 'block') extra.push(this.RB);
    const free = new Set(blockers);
    for (const r of rushers) {
      let best = null, bd = 1e9;
      for (const b of free) { const d = Math.abs(b.y - r.y); if (d < bd) { bd = d; best = b; } }
      if (best && bd < 6) { free.delete(best); this.engage(best, r, pass); }
    }
    // spare linemen help on the most dangerous rusher; spare TE/RB pick up blitzers
    const loose = () => rushers.filter(r => !r.eng);
    for (const b of extra) { const r = loose()[0]; if (r) this.engage(b, r, pass); else b.st = pass ? 'protect' : 'climb'; }
    for (const b of free) {
      const r = loose()[0];
      if (r && Math.abs(r.y - b.y) < 7) this.engage(b, r, pass);
      else if (pass) { const top = rushers.filter(x => x.eng).sort((a, c) => (c.p.a.PRS || 0) - (a.p.a.PRS || 0))[0]; if (top) top.blockT *= 1.45; b.st = 'pocket'; }
      else b.st = 'climb';
    }
    if (this.play.screen) for (const r of rushers) if (r.eng) r.blockT = Math.min(r.blockT, U.rnd(0.7, 1.0));
  }

  engage(b, r, pass) {
    const blk0 = b.p?.a.BLK || (b.role === 'RB' ? (b.p?.a.STR || 55) - 5 : b.p?.a.STR || 60);
    const blk = pass ? at(b, 'PBK', blk0) : at(b, 'RBK', blk0);
    const att = pass ? at(r, 'PRS', 55) * 0.5 + Math.max(at(r, 'PWM', 55), at(r, 'FNM', 55)) * 0.5 : at(r, 'BSH', at(r, 'TKL', 55) * 0.6 + at(r, 'STR', 60) * 0.4);
    const base = pass ? 3.3 : 2.0;
    const dk = this.B.blk * (pass && this.adapt?.rush || 1);
    let mult = 1;
    const wr = Math.min(1.2, fx(r, 'wreck'));
    if (pass) {
      if (pk(b, 'anchor')) mult *= 1.2;
      if (pk(this.QB, 'poise')) mult *= 1.12;
      if (pk(r, 'swim')) mult *= 0.82;
      mult *= (1 - 0.55 * wr) * (1 + 1.5 * fx(b, 'wall'));
    } else {
      if (pk(b, 'grader')) mult *= 1.2;
      if (pk(r, 'shed')) mult *= 0.7;
      mult *= (1 - 0.4 * wr) * (1 - 0.7 * Math.min(1, fx(r, 'shed'))) * (1 + fx(b, 'drive') + 0.5 * fx(b, 'wall'));
    }
    r.blockT = U.clamp(base * Math.pow(blk / Math.max(30, att), pass ? 1.6 : 2) * U.rnd(0.55, 1.35) * dk * mult, 0.2, 10);
    r.push = U.clamp(0.35 + (att - blk) / 90 + (pk(r, 'bull') ? 0.3 : 0) + 0.5 * fx(r, 'push'), 0.08, 1.8);
    r.eng = b; b.eng = r; b.st = 'engaged';
    if (b.role === 'RB' || b.role === 'TE') r.blockT *= 0.55;
  }

  /* ------------------------------------------------------------ input */
  bindInput() {
    const down = e => {
      const k = e.key.toLowerCase();
      if (e.target && /input|select|textarea/i.test(e.target.tagName)) return;
      if (!this.active()) return;
      if (this.pvp && this.pvp.live) { this.pvpKey(e); return; }
      this.keys[k] = true;
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (this.userD && (k === 'q' || k === 'e' || k === 'tab')) { e.preventDefault(); this.switchD(); return; }
      if (this.phase === 'pre' && (k === ' ' || k === 'enter') && (this.o?.user || this.userD)) { e.preventDefault(); this.snap(); return; }
      if (this.phase === 'kick' && (k === ' ' || k === 'enter')) { e.preventDefault(); this.stopKick(); return; }
      if (this.phase === 'live') {
        if (/^[1-5]$/.test(k) && this.o?.user && !this.auto) { const r = this.rcv.find(x => x.label === +k); if (r) this.throwAt(r); }
        if (k === ' ' || k === 'shift' || k === 'j') { if (this.userD) this.dAction(); else this.doJuke(this.ctrl); }
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', e => { this.keys[e.key.toLowerCase()] = false; this.codes[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.codes = {}; });
    const pos = e => { const r = this.cv.getBoundingClientRect(); return { px: (e.clientX - r.left) * FW / r.width, py: (e.clientY - r.top) * FH / r.height }; };
    this.cv.addEventListener('pointerdown', e => {
      if (!this.active()) return;
      e.preventDefault(); SFX.unlock();
      const p = pos(e); const f = this.toField(p.px, p.py); f.x = this.mx(f.x);
      try { this.cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (this.phase === 'pre' && this.userD) { // tap a defender to take him, tap grass to snap
        const d = this.nearestD(f.x, f.y, 2.6);
        if (d && d !== this.ctrl) { this.ctrl = d; SFX.click(); return; }
        this.snap(); return;
      }
      if (this.phase === 'pre' && this.o?.user) { this.snap(); return; }
      if (this.phase === 'kick') { this.stopKick(); return; }
      if (this.phase !== 'live') return;
      const now = performance.now();
      if (this.userD) {
        const d = this.nearestD(f.x, f.y, 1.4);
        if (d && d !== this.ctrl && !(this.ball.h && this.ball.h.side === 'D')) { this.ctrl = d; SFX.click(); }
        else if (this.ptrLastTap && now - this.ptrLastTap < 280) this.dAction();
        this.ptrLastTap = now;
        this.ptr = { ...f, ...p, mode: 'move', id: e.pointerId };
        return;
      }
      const nearQB = this.ctrl === this.QB && U.dist(f.x, f.y, this.QB.x, this.QB.y) < 3.2;
      const mode = this.passOK && this.ctrl === this.QB && !nearQB ? 'aim' : 'move';
      if (mode === 'move' && this.ptrLastTap && now - this.ptrLastTap < 280) this.doJuke(this.ctrl);
      this.ptrLastTap = now;
      this.ptr = { ...f, ...p, mode, id: e.pointerId };
    });
    this.cv.addEventListener('pointermove', e => { if (!this.ptr) return; const p = pos(e); const f = this.toField(p.px, p.py); f.x = this.mx(f.x); Object.assign(this.ptr, p, f); });
    const up = e => {
      if (!this.ptr) return;
      const p = this.ptr; this.ptr = null;
      if (p.mode === 'aim' && this.phase === 'live' && this.passOK && this.ctrl === this.QB) {
        const r = this.aimTarget(p.x, p.y);
        if (r) this.throwAt(r); else this.throwAt(null, p.x, p.y);
      }
    };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', () => { this.ptr = null; });
  }
  active() { return this.phase === 'pre' || this.phase === 'live' || this.phase === 'kick'; }
  /* 2 players on one keyboard: P1 = WASD, Space, Q, 1-5. P2 = arrows, Enter (or right Shift or /), period, 6-0 or numpad 1-5 */
  pvpKey(e) {
    const c = e.code, who = PKEY_OF[c]; if (!who) return;
    e.preventDefault(); this.codes[c] = true;
    if (e.repeat) return;
    const K = PKEYS[who], isO = who === this.pvp.o, isD = who === this.pvp.d;
    if (K.act.includes(c)) {
      if (this.phase === 'kick') return this.stopKick();
      if (this.phase === 'pre' && isO) return this.snap();
      if (this.phase === 'live') { if (isO) this.doJuke(this.ctrl); else if (isD) this.dAction(this.dctrl); }
      return;
    }
    if (K.sw.includes(c) && isD) return this.switchD(true);
    if (this.phase === 'live' && isO && this.o?.user) {
      let i = K.thr.indexOf(c); if (i < 0 && K.thr2) i = K.thr2.indexOf(c);
      if (i >= 0) { const r = this.rcv.find(x => x.label === i + 1); if (r) this.throwAt(r); }
    }
  }
  /* the number a player presses to throw to receiver n (P2 uses 6-0) */
  rcvKey(n) { return this.pvp && this.pvp.live && this.pvp.o === 'p2' ? String((n + 5) % 10) : String(n); }
  aimTarget(x, y) {
    let best = null, bd = 4.2;
    for (const r of this.rcv) { if (r.st !== 'route' && r.st !== 'protect' && r.st !== 'free') continue; const d = U.dist(x, y, r.x, r.y); if (d < bd) { bd = d; best = r; } }
    return best;
  }
  nearestD(x, y, r) {
    let best = null, bd = r;
    for (const d of this.ents) if (d.side === 'D') { const dd = U.dist(d.x, d.y, x, y); if (dd < bd) { bd = dd; best = d; } }
    return best;
  }
  inputVec(side = 'O') {
    if (this.pvp && this.pvp.live) {
      const K = PKEYS[side === 'D' ? this.pvp.d : this.pvp.o], c = this.codes;
      let ix = (c[K.r] ? 1 : 0) - (c[K.l] ? 1 : 0), iy = (c[K.d] ? 1 : 0) - (c[K.u] ? 1 : 0);
      if (this.mirror) ix = -ix;
      if (side === 'O' && this.ptr && this.ptr.mode === 'move' && this.ctrl) {
        const dx = this.ptr.x - this.ctrl.x, dy = this.ptr.y - this.ctrl.y, d = Math.hypot(dx, dy);
        if (d > 0.6) { ix = dx / d; iy = dy / d; }
      }
      return { ix, iy, any: ix !== 0 || iy !== 0 };
    }
    const k = this.keys;
    let ix = (k.arrowright || k.d ? 1 : 0) - (k.arrowleft || k.a ? 1 : 0);
    if (this.mirror) ix = -ix; // the screen is flipped when the other team has the ball
    let iy = (k.arrowdown || k.s ? 1 : 0) - (k.arrowup || k.w ? 1 : 0);
    if (this.ptr && this.ptr.mode === 'move' && this.ctrl) {
      const dx = this.ptr.x - this.ctrl.x, dy = this.ptr.y - this.ctrl.y, d = Math.hypot(dx, dy);
      if (d > 0.6) { ix = dx / d; iy = dy / d; }
    }
    return { ix, iy, any: ix !== 0 || iy !== 0 };
  }

  /* ------------------------------------------------------------ actions */
  /* defense button: dive at the ball carrier, shed a block, or juke on an interception return */
  dAction(who) {
    const e = who || this.ctrl; if (!e || this.phase !== 'live') return;
    if (this.ball.h === e) { this.doJuke(e); return; }
    if (e.eng) { e.blockT -= U.rnd(0.3, 0.6); this.pop(e.x, e.y - 1, 'SHED', '#9ff'); SFX.juke(); return; }
    if (e.lungeCD > 0) return;
    e.lunge = 0.42; e.lungeCD = 1.1; SFX.juke(); this.pop(e.x, e.y, 'DIVE', '#ffd21f');
    const b = this.ball, tg = b.st === 'air' ? { x: b.tx, y: b.ty } : b.h || this.QB;
    const dx = tg.x - e.x, dy = tg.y - e.y, d = Math.hypot(dx, dy) || 1;
    e.vx += dx / d * 3; e.vy += dy / d * 3;
  }
  /* defense: before the snap cycle through the defense; during the play jump to whoever is closest to the ball */
  switchD(p2) {
    const key = p2 ? 'dctrl' : 'ctrl';
    if (!(p2 ? this.pvp && this.pvp.live : this.userD) || !this.active()) return;
    const ds = this.ents.filter(d => d.side === 'D');
    if (this.phase === 'pre') { const order = this.defOrder(), i = order.indexOf(this[key]); this[key] = order[(i + 1) % order.length]; SFX.click(); return; }
    if (this.ball.h && this.ball.h.side === 'D') return;
    const b = this.ball, tx = b.st === 'air' ? b.tx : b.h ? b.h.x : b.x, ty = b.st === 'air' ? b.ty : b.h ? b.h.y : b.y;
    let best = null, bd = 1e9;
    for (const d of ds) { if (d === this[key]) continue; const dd = U.dist(d.x, d.y, tx, ty); if (dd < bd) { bd = dd; best = d; } }
    if (best) { this[key] = best; SFX.click(); }
  }
  ctrlIndex() { return Math.max(0, this.defOrder().indexOf(this.pvp && this.pvp.live ? this.dctrl : this.ctrl)); }
  userDefMove(e, dt) {
    const v = this.inputVec(this.pvp ? 'D' : 'O'); if (!v.any) return false;
    this.moveTo(e, e.x + v.ix * 4, e.y + v.iy * 4, dt, 1, false);
    return true;
  }

  doJuke(e) {
    if (!e || e.jukeCD > 0 || this.phase !== 'live' || this.ball.h !== e) return;
    if (e.side === 'O' && this.o?.user) this.jukeN++;
    const agi = at(e, 'ELU', at(e, 'AGI'));
    const jf = fx(e, 'juke');
    e.juke = (0.2 + agi / 1000) * (pk(e, 'ankle') ? 1.4 : 1) * (1 + 0.5 * jf); e.jukeCD = jf ? 0.65 : 1.3;
    let nd = null, best = 99;
    for (const d of this.ents) if (d.side !== e.side && !d.stun) { const dd = U.dist(d.x, d.y, e.x, e.y); if (dd < best) { best = dd; nd = d; } }
    const dir = nd ? (e.y >= nd.y ? 1 : -1) : (Math.random() < 0.5 ? 1 : -1);
    e.vy += dir * (3 + agi / 30); SFX.juke();
    this.pop(e.x, e.y, 'JUKE', '#9ff');
  }

  throwAt(r, tx, ty) {
    const qb = this.QB;
    if (!this.passOK || this.ball.h !== qb || this.thrown) return;
    const arm = at(qb, 'ARM', 65);
    const laser = fx(qb, 'acc'), moon = fx(qb, 'deep');
    const v = (14.5 + (arm - 40) / 59 * 8.5) * (laser ? 1.12 : moon ? 1.08 : 1);
    let T, ax, ay;
    if (r) {
      // lead the receiver along his route
      T = U.dist(qb.x, qb.y, r.x, r.y) / v;
      for (let i = 0; i < 4; i++) { const pr = this.predict(r, T); T = Math.max(0.3, U.dist(qb.x, qb.y, pr.x, pr.y) / v); ax = pr.x; ay = pr.y; }
    } else { ax = tx; ay = ty; T = Math.max(0.3, U.dist(qb.x, qb.y, ax, ay) / v); }
    this.throwInfo = { tgtRole: r?.role || null, airX: ax - this.los, airY: ay - this.by, throwT: this.snapT };
    let dist = U.dist(qb.x, qb.y, ax, ay);
    const maxD = 38 + arm * 0.28 + (moon ? 12 : 0);
    if (dist > maxD) { const k = maxD / dist; ax = qb.x + (ax - qb.x) * k; ay = qb.y + (ay - qb.y) * k; dist = maxD; T = dist / v; }
    const moving = Math.hypot(qb.vx, qb.vy) > 2;
    const pressured = this.pressure > 0;
    const dk = this.B.acc;
    const acc = dist < 12 ? at(qb, 'SAC', at(qb, 'ACC', 65)) : dist < 25 ? at(qb, 'MAC', at(qb, 'ACC', 65)) : at(qb, 'DAC', at(qb, 'ACC', 65));
    let pres = Math.max(1, 1 + (100 - at(qb, 'TUP', 60)) / 100 * 1.5); if (pk(qb, 'quick')) pres = 1 + (pres - 1) * 0.5;
    let mov = Math.max(1, 1 + (100 - at(qb, 'TOR', 60)) / 100 * 0.6); if (pk(qb, 'runngun') || fx(qb, 'escape')) mov = 1;
    let far = Math.pow(dist / 28, 1.6); if (dist > 20 && pk(qb, 'dime')) far *= 0.75; if (moon) far *= 0.6;
    const sd = (0.3 + far) * (1.55 - acc / 100 * 1.15) * (pressured ? pres : 1) * (moving ? mov : 1) * dk * (laser ? 0.4 : 1);
    ax += U.gauss() * sd; ay += U.gauss() * sd;
    if (!r) r = this.aimTarget(ax, ay) || this.rcv.filter(x => x.st === 'route').sort((a, b) => U.dist(a.x, a.y, ax, ay) - U.dist(b.x, b.y, ax, ay))[0];
    if (r && !this.throwInfo.tgtRole) this.throwInfo.tgtRole = r.role;
    this.thrown = true; this.passOK = false;
    this.ball = { st: 'air', h: null, x: qb.x, y: qb.y, z: 2, fx: qb.x, fy: qb.y, tx: ax, ty: ay, t: 0, T, peak: U.clamp(dist * 0.14, 1.2, 9), tgt: r };
    this.passFrom = qb.x; this.target = r; if (!this.userD) this.ctrl = null;
    if (r) { r.st = 'chase'; r.react = 0.08; }
    // defense: hand the user the defender with the best shot at the ball
    const dkey = this.userD ? 'ctrl' : this.pvp && this.pvp.live ? 'dctrl' : null;
    if (dkey && this[dkey] && !this[dkey].eng) {
      let best = null, bd = 1e9;
      for (const d of this.ents) if (d.side === 'D' && !d.eng) { const dd = U.dist(d.x, d.y, ax, ay); if (dd < bd) { bd = dd; best = d; } }
      if (best && best !== this[dkey] && U.dist(this[dkey].x, this[dkey].y, ax, ay) - bd > 4) this[dkey] = best;
    }
    // defenders read the throw
    for (const d of this.ents) if (d.side === 'D' && !d.eng && !d.stun) {
      const dd = U.dist(d.x, d.y, ax, ay);
      const range = d.st === 'man' && d.man === r ? 99 : d.zone ? d.zone.r + (d.zone.deep ? 10 : 6) : 9;
      if (dd < range) { d.st = 'ball'; d.wait = d.react + dd * 0.012; }
    }
    qb.st = 'idle';
    SFX.throw();
  }

  predict(r, T) {
    if (r.st !== 'route' || !r.route) return { x: r.x + r.vx * T, y: r.y + r.vy * T };
    let x = r.x, y = r.y, i = r.ri, t = T;
    const sp = r.max * 0.95, pts = r.route.pts;
    while (t > 0) {
      let tx, ty;
      if (i < pts.length) [tx, ty] = pts[i];
      else if (r.route.cont) { const a = pts[pts.length - 2] || [r.route.sx, r.route.sy], b = pts[pts.length - 1]; const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; tx = x + dx / d * 50; ty = y + dy / d * 50; }
      else break;
      const d = U.dist(x, y, tx, ty), step = sp * t;
      if (d <= step) { x = tx; y = ty; t -= d / sp; i++; } else { x += (tx - x) / d * step; y += (ty - y) / d * step; t = 0; }
    }
    return { x, y: U.clamp(y, 0.8, FLD_H - 0.8) };
  }

  /* ------------------------------------------------------------ update */
  update(dt) {
    for (const p of this.pops) p.t += dt;
    this.pops = this.pops.filter(p => p.t < 1.2);
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 30 * dt; p.t += dt; }
    this.parts = this.parts.filter(p => p.t < p.life);
    this.shake = Math.max(0, this.shake - dt * 18); this.flash = Math.max(0, this.flash - dt);
    if (this.phase === 'kick') { this.updateKick(dt); return; }
    if (this.phase === 'pre' || this.phase === 'drive' || this.phase === 'idle') {
      for (const e of this.ents) e.anim += dt * 0.6;
      if (this.phase === 'pre' && this.auto && this.t > 0.9) this.snap();
      this.camFollow(dt, this.mirror ? 111 - this.los : this.los + 9);
      return;
    }
    if (this.phase === 'post') {
      for (const e of this.ents) { e.vx *= 0.9; e.vy *= 0.9; e.x += e.vx * dt; e.y += e.vy * dt; e.stun = Math.max(0, e.stun - dt); }
      this.postT -= dt;
      this.camFollow(dt, this.mx(this.ball.x));
      if (this.postT <= 0 && this.result) { const r = this.result; this.result = null; this.phase = 'done'; if (this.onResult) this.onResult(r); }
      return;
    }
    if (this.phase !== 'live') return;
    this.snapT += dt;
    const b = this.ball;
    // who does the user steer?
    if (this.o.user && !this.auto) this.ctrl = b.h && b.h.side === 'O' && !(this.play.type === 'run' && !this.handed) ? b.h : null;
    if (this.userD && b.h && b.h.side === 'D' && b.h !== this.ctrl) this.ctrl = b.h; // you run back your own interception
    if (this.dctrl && b.h && b.h.side === 'D' && b.h !== this.dctrl) this.dctrl = b.h;
    // pressure
    this.pressure = 0;
    for (const d of this.ents) if (d.side === 'D' && (d.freed || d.st === 'rush' && !d.eng) && U.dist(d.x, d.y, this.QB.x, this.QB.y) < 4) this.pressure = 1;
    for (const e of this.ents) {
      e.stun = Math.max(0, e.stun - dt); e.juke = Math.max(0, e.juke - dt); e.jukeCD = Math.max(0, e.jukeCD - dt);
      e.tkCD = Math.max(0, e.tkCD - dt); e.slow = Math.max(0, e.slow - dt); e.lunge = Math.max(0, e.lunge - dt); e.lungeCD = Math.max(0, e.lungeCD - dt);
      if (e.stun > 0) { e.vx *= 0.85; e.vy *= 0.85; e.x += e.vx * dt; e.y += e.vy * dt; continue; }
      if (e.side === 'O') this.thinkO(e, dt); else this.thinkD(e, dt);
    }
    this.separate(dt);
    this.updateBall(dt);
    if (this.phase === 'live') this.checkCarrier(dt);
    const focus = b.st === 'air' ? b.x : b.h ? b.h.x + (b.h === this.QB && this.passOK ? 11 : b.h.side === 'D' ? -6 : 6) : this.los;
    this.camFollow(dt, this.mx(focus));
  }

  camFollow(dt, x) {
    const tx = U.clamp(x, HALF_W - 6, 126 - HALF_W);
    this.camX += (tx - this.camX) * Math.min(1, dt * 3.2);
  }

  moveTo(e, tx, ty, dt, f = 1, arrive = true) {
    let dx = tx - e.x, dy = ty - e.y; const d = Math.hypot(dx, dy);
    let sp = e.max * f * (e.slow > 0 ? 0.72 : 1) * (e.juke > 0 ? 1.12 : 1) * (e.lunge > 0 ? 1.25 : 1);
    if (e === this.ball?.h && e.side === 'O') {
      if (e.x > this.los + 3 && pk(e, 'second')) sp *= 1.05;
      if (pk(e, 'breakaway') && !this.ents.some(d => d.side === 'D' && !d.stun && U.dist(d.x, d.y, e.x, e.y) < 4)) sp *= 1.05;
    }
    if (arrive && d < 1.2) sp *= d / 1.2;
    if (d > 1e-4) { dx /= d; dy /= d; } else { dx = dy = 0; }
    this.steer(e, dx * sp, dy * sp, dt);
  }
  steer(e, wx, wy, dt) {
    const ax = wx - e.vx, ay = wy - e.vy, a = Math.hypot(ax, ay), m = e.acc * dt;
    if (a > m) { e.vx += ax / a * m; e.vy += ay / a * m; } else { e.vx = wx; e.vy = wy; }
    e.x += e.vx * dt; e.y += e.vy * dt;
    const sp = Math.hypot(e.vx, e.vy);
    e.anim += sp * dt * 1.6;
    if (Math.abs(e.vx) > 0.3) e.face = e.vx > 0 ? 1 : -1;
    if (e !== this.ball.h) e.y = U.clamp(e.y, 0.5, FLD_H - 0.5);
    e.x = U.clamp(e.x, -2, 122);
  }

  separate(dt) {
    const es = this.ents;
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
      const a = es[i], c = es[j];
      if (a.eng === c || c.eng === a) continue;
      const dx = c.x - a.x, dy = (c.y - a.y), d = Math.hypot(dx, dy);
      if (d < 0.75 && d > 1e-4) {
        const push = (0.75 - d) * 0.5, nx = dx / d, ny = dy / d;
        const ha = a === this.ball.h, hc = c === this.ball.h;
        if (!ha) { a.x -= nx * push; a.y -= ny * push; }
        if (!hc) { c.x += nx * push; c.y += ny * push; }
      }
    }
  }

  carrier() { const b = this.ball; return b.st === 'held' ? b.h : null; }

  /* --- offense AI / user control --- */
  thinkO(e, dt) {
    const b = this.ball, holder = b.h, los = this.los;
    if (e === this.QB && this.play.type === 'run' && !this.handed) {
      this.moveTo(e, e.dropTo.x, e.dropTo.y, dt, 0.85);
      if (this.snapT > 0.3 && U.dist(e.x, e.y, this.RB.x, this.RB.y) < 1.5) this.handoff();
      return;
    }
    if (e !== holder && (this.caught || this.runRead) && ['route', 'chase', 'protect', 'pocket', 'screenlead', 'drop', 'set'].includes(e.st) && e !== this.QB) e.st = 'climb';
    if (e === holder && e === this.ctrl && this.o.user && !this.auto) { this.userMove(e, dt); return; }
    if (e === holder) { this.aiCarry(e, dt); return; }
    if (b.st === 'held' && holder && holder.side === 'D') { this.pursue(e, holder, dt, 0.95); return; }
    switch (e.st) {
      case 'drop': {
        const dt2 = e.dropTo;
        this.moveTo(e, dt2.x, dt2.y, dt, e === this.QB ? 0.8 : 1);
        if (this.play.type === 'run' && !this.handed) { if (U.dist(e.x, e.y, this.RB.x, this.RB.y) < 1.4 && this.snapT > 0.3) this.handoff(); }
        if (this.play.pa && !this.handed && this.snapT > 0.55) { this.handed = 'fake'; e.dropTo = { x: los - 7, y: e.y }; this.paT = this.snapT; }
        if (U.dist(e.x, e.y, dt2.x, dt2.y) < 0.3) e.st = 'set';
        break;
      }
      case 'set': this.moveTo(e, e.x, e.y, dt); if ((this.auto || this.userD) && e === holder) this.autoQB(); break;
      case 'route': {
        const r = e.route; let tx, ty;
        if (e.ri < r.pts.length) { [tx, ty] = r.pts[e.ri]; if (U.dist(e.x, e.y, tx, ty) < 0.6) e.ri++; }
        if (e.ri >= r.pts.length) {
          if (!r.cont) { tx = r.pts[r.pts.length - 1][0]; ty = r.pts[r.pts.length - 1][1]; }
          else { const a = r.pts.length > 1 ? r.pts[r.pts.length - 2] : [r.sx, r.sy], c = r.pts[r.pts.length - 1]; const dx = c[0] - a[0], dy = c[1] - a[1], d = Math.hypot(dx, dy) || 1; tx = e.x + dx / d * 5; ty = e.y + dy / d * 5; if (ty < 2 || ty > FLD_H - 2) { ty = U.clamp(ty, 2, FLD_H - 2); tx = e.x + 5; } }
        }
        const cut = e.ri > 0 && e.ri < r.pts.length && this.snapT < 4 ? 0.95 : 1;
        this.moveTo(e, Math.min(tx, 119), ty, dt, cut, !r.cont);
        break;
      }
      case 'chase': {
        e.react -= dt;
        if (e.react <= 0) this.moveTo(e, b.st === 'air' ? b.tx : e.x, b.st === 'air' ? b.ty : e.y, dt, 1, true);
        else this.steer(e, e.vx, e.vy, dt);
        break;
      }
      case 'runlane': case 'fake': {
        const ln = e.lane; if (!ln) { e.st = 'block'; break; }
        if (e.ri < ln.length) { const [tx, ty] = ln[e.ri]; this.moveTo(e, tx, ty, dt, e.ri === 0 ? 0.8 : 1, false); if (U.dist(e.x, e.y, tx, ty) < 0.8) e.ri++; }
        else if (e.st === 'fake') { e.st = 'protect'; }
        else this.moveTo(e, e.x + 5, e.y, dt);
        break;
      }
      case 'engaged': {
        const r = e.eng;
        if (!r || r.freed || r.eng !== e) { e.eng = null; e.st = this.play.type === 'run' || this.caught ? 'climb' : 'pocket'; break; }
        // hold the rusher: stay between rusher and the ball
        const tgt = holder || this.QB, dx = tgt.x - r.x, dy = tgt.y - r.y, d = Math.hypot(dx, dy) || 1;
        const run = this.play.type === 'run' || this.handed === true || this.caught;
        if (!run) { r.x += dx / d * r.push * dt; r.y += dy / d * r.push * 0.6 * dt; }
        else { const drive = U.clamp((at(e, 'RBK', at(e, 'BLK')) - at(r, 'BSH', at(r, 'TKL'))) / 90 + (pk(e, 'grader') ? 0.25 : 0) + 0.6 * fx(e, 'drive'), -0.6, 1.5); r.x += drive * dt; }
        e.x = r.x - (run ? 0.85 : dx / d * 0.85); e.y = r.y - (run ? 0 : dy / d * 0.85); e.vx = r.vx = 0; e.vy = r.vy = 0;
        e.anim += dt * 2; r.anim += dt * 2;
        break;
      }
      case 'pocket': case 'protect': {
        // pick up any free rusher near the QB
        const qb = this.QB;
        const thr = this.ents.find(d => d.side === 'D' && !d.eng && !d.stun && (d.freed || d.st === 'rush') && U.dist(d.x, d.y, qb.x, qb.y) < 5 && U.dist(d.x, d.y, e.x, e.y) < 2.6);
        if (thr && !e.blockedOnce) { this.engage(e, thr, true); e.blockedOnce = true; thr.freed = false; break; }
        if (this.play.screen && this.snapT > 0.9 && e.role === 'OL') { e.st = 'screenlead'; break; }
        this.moveTo(e, Math.max(qb.x + 1.6, los - 2.2), e.y + (qb.y - e.y) * 0.02, dt, 0.5);
        break;
      }
      case 'screenlead': {
        const rb = this.RB; this.moveTo(e, rb.x + 3 + (this.OL.indexOf(e) % 3) * 2, rb.y + (this.OL.indexOf(e) - 2) * 1.5, dt, 0.9);
        if (this.caught) e.st = 'climb';
        break;
      }
      case 'block': case 'climb': {
        // move to the nearest unblocked defender ahead of the ball and wall him off
        if (e.blockedOnce) { this.moveTo(e, e.x + 1, e.y, dt, 0.4); break; }
        const ref = holder || this.QB;
        let best = null, bd = 1e9;
        for (const d of this.ents) {
          if (d.side !== 'D' || d.eng || d.stun) continue;
          if (e.st === 'block' && !this.caught && !this.handed && this.play.type === 'pass') continue;
          const dd = U.dist(d.x, d.y, e.x, e.y) + U.dist(d.x, d.y, ref.x, ref.y) * 0.6;
          if (dd < bd && d.x > ref.x - 3 && (this.play.type === 'run' && !this.caught || U.dist(d.x, d.y, e.x, e.y) < 5)) { bd = dd; best = d; }
        }
        if (!best) { this.moveTo(e, e.x + (this.play.type === 'run' ? 2 : 0.3), e.y, dt, 0.6); break; }
        this.moveTo(e, best.x - 0.5, best.y + (best.y > ref.y ? -0.3 : 0.3), dt, 0.95, false);
        if (U.dist(e.x, e.y, best.x, best.y) < 0.95) {
          let t = U.clamp((this.caught ? 0.3 : 0.55) + (at(e, 'RBK', at(e, 'STR', 55)) - at(best, 'BSH', at(best, 'STR'))) / 110 + U.rnd(0, this.caught ? 0.4 : 0.6), 0.2, 1.6);
          if (pk(e, 'pull')) t *= 1.4;
          t *= 1 + 1.5 * fx(e, 'convoy');
          best.eng = e; best.blockT = t; best.push = 0; e.eng = best; e.st = 'engaged'; e.blockedOnce = true;
        }
        break;
      }
      default: this.moveTo(e, e.x, e.y, dt);
    }
  }

  handoff() {
    const rb = this.RB;
    this.handed = true; this.passOK = false; this.runRead = true;
    this.ball.h = rb; rb.st = 'carry'; this.QB.st = 'idle'; this.rusher = rb;
    this.runT = this.snapT;
  }

  userMove(e, dt) {
    const v = this.inputVec();
    const qbPocket = e === this.QB && this.passOK;
    if (qbPocket) {
      if (v.any) { this.moveTo(e, e.x + v.ix * 3, e.y + v.iy * 3, dt, 0.9, false); e.st = 'scramble'; }
      else if (e.st === 'drop') { this.moveTo(e, e.dropTo.x, e.dropTo.y, dt, 0.8); if (U.dist(e.x, e.y, e.dropTo.x, e.dropTo.y) < 0.3) e.st = 'set'; }
      else this.moveTo(e, e.x, e.y, dt);
      if (this.play.type === 'qbrun' && this.snapT > e.drawT) { this.passOK = false; this.runRead = true; this.rusher = e; this.runT = this.snapT; }
      if (e.x > this.los + 0.3) { this.passOK = false; this.runRead = true; this.rusher = e; this.runT = this.snapT; this.scrambled = this.play.type === 'pass'; this.pop(e.x, e.y, 'SCRAMBLE', '#ff6'); }
      if (this.play.pa && !this.handed && this.snapT > 0.55) { this.handed = 'fake'; e.dropTo = { x: this.los - 7, y: e.y }; this.paT = this.snapT; }
      return;
    }
    if (v.any) this.moveTo(e, e.x + v.ix * 4, e.y + v.iy * 4, dt, 1, false);
    else if (e.lane && e.ri < e.lane.length && !this.userSteered) {
      const [tx, ty] = e.lane[e.ri]; this.moveTo(e, Math.max(tx, e.x + 0.4), ty, dt, 1, false); if (U.dist(e.x, e.y, tx, ty) < 1) e.ri++;
    } else this.moveTo(e, e.x + 4, e.y + (e.vy * 0.2), dt, 1, false);
    if (v.any) this.userSteered = true;
  }

  /* simple AI ball carrier: run to the goal, slide away from tacklers */
  aiCarry(e, dt) {
    if (e === this.QB && this.passOK) { if (this.auto || this.userD) this.autoQB(); this.thinkQBIdle(e, dt); return; }
    const dir = e.side === 'O' ? 1 : -1;
    let wx = dir * 1.0, wy = 0;
    for (const d of this.ents) {
      if (d.side === e.side || d.stun || d.eng) continue;
      const dx = e.x - d.x, dy = e.y - d.y, dd = Math.hypot(dx, dy);
      if (dd < 7 && dd > 0.01 && dx * dir < 2) { wy += dy / (dd * dd) * 4; wx += dx / (dd * dd) * 1.2; }
      if (dd < 1.8 && dx * dir < 0 && e.jukeCD <= 0 && Math.random() < 0.02) this.doJuke(e);
    }
    if (e.y < 4) wy += 0.8; if (e.y > FLD_H - 4) wy -= 0.8;
    if (e.lane && e.ri < e.lane.length) { const [tx, ty] = e.lane[e.ri]; this.moveTo(e, Math.max(tx, e.x + 0.3), ty, dt, 1, false); if (U.dist(e.x, e.y, tx, ty) < 1) e.ri++; return; }
    const m = Math.hypot(wx, wy) || 1;
    this.moveTo(e, e.x + wx / m * 4, e.y + wy / m * 4, dt, 1, false);
  }
  thinkQBIdle(e, dt) {
    if (e.st === 'drop') { this.moveTo(e, e.dropTo.x, e.dropTo.y, dt, 0.8); if (U.dist(e.x, e.y, e.dropTo.x, e.dropTo.y) < 0.3) e.st = 'set'; }
    else this.moveTo(e, e.x, e.y, dt);
    if (this.play.pa && !this.handed && this.snapT > 0.55) { this.handed = 'fake'; e.dropTo = { x: this.los - 7, y: e.y }; }
    if (this.play.type === 'qbrun' && this.snapT > (e.drawT || 0.75)) { this.passOK = false; this.runRead = true; this.rusher = e; this.runT = this.snapT; }
  }

  autoQB() {
    if (!this.passOK || this.thrown) return;
    if (this.autoT == null) this.autoT = U.rnd(1.3, 3.0) + (this.play.drop || 2) * 0.1;
    if (this.snapT < this.autoT && !(this.pressure && this.snapT > 1)) return;
    let best = null, bs = -1e9;
    for (const r of this.rcv) {
      if (r.st !== 'route') continue;
      const pr = this.predict(r, 0.9);
      let sep = 99; for (const d of this.ents) if (d.side === 'D') sep = Math.min(sep, U.dist(d.x, d.y, pr.x, pr.y));
      const s = Math.min(sep, 6) * 1.6 + (pr.x - this.los) * 0.08 + Math.random() * 1.5;
      if (s > bs) { bs = s; best = r; }
    }
    if (best && (bs > 4 || this.snapT > 3.6)) { this.throwAt(best); this.autoT = null; }
  }

  /* --- defense AI --- */
  thinkD(e, dt) {
    const b = this.ball, holder = b.h, los = this.los;
    if (holder === e) { if (((this.userD && e === this.ctrl) || e === this.dctrl) && this.userDefMove(e, dt)) return; this.aiCarry(e, dt); return; }
    if (b.st === 'held' && holder && holder.side === 'D') { // interception return: block for him
      this.moveTo(e, holder.x - 3, holder.y + (e.y > holder.y ? 3 : -3), dt, 0.8); return;
    }
    // engaged with a blocker
    if (e.eng) {
      e.blockT -= dt;
      if (e.blockT <= 0) {
        const bl = e.eng; e.eng = null; if (bl.eng === e) { bl.eng = null; bl.stun = 0.35; bl.blockedOnce = true; bl.st = bl.role === 'OL' && !this.runRead && !this.caught ? 'pocket' : 'climb'; }
        const runPlay = this.play.type === 'run' || this.handed === true || this.caught;
        if (runPlay && fx(bl, 'drive') && Math.random() < 0.65 * fx(bl, 'drive')) { e.stun = 1.1; e.down = 1; this.pop(e.x, e.y - 1, 'PANCAKE', '#ff8a3d'); return; }
        e.freed = true; this.pop(e.x, e.y, '!', '#f66');
        if (!runPlay && e.p) this.presSet.add(e.p);
      } else return;
    }
    if (((this.userD && e === this.ctrl) || e === this.dctrl) && this.userDefMove(e, dt)) return;
    const carrier = holder && holder !== this.QB ? holder : holder === this.QB && !this.passOK ? holder : null;
    const pursuing = carrier && (this.caught || this.runRead);
    if (pursuing) {
      if (e.wait == null) e.wait = e.st === 'spy' ? 0.05 : e.react + (this.runRead && !this.caught ? 0.1 - 0.12 * (this.adapt?.box || 0) : 0);
      e.wait -= dt;
      if (e.wait > 0 && !e.freed) { this.steer(e, e.vx * 0.9, e.vy * 0.9, dt); return; }
      this.pursue(e, carrier, dt, 1); return;
    }
    if (b.st === 'air') {
      if (e.st === 'ball') { e.wait -= dt; if (e.wait <= 0) this.moveTo(e, b.tx, b.ty, dt, 1.05, true); else this.steer(e, e.vx, e.vy, dt); return; }
    }
    // play-action: second level bites on the fake
    if (this.handed === 'fake' && this.snapT - (this.paT || 0) < 0.75 && (e.role === 'LB' || e.role === 'S')) { this.moveTo(e, this.RB.x + 1, this.RB.y, dt, 0.7); return; }
    switch (e.st) {
      case 'rush': case 'free': {
        const qb = this.QB; const tgt = holder || qb;
        const lead = Math.min(1, U.dist(e.x, e.y, tgt.x, tgt.y) / e.max) * 0.5;
        this.moveTo(e, tgt.x + tgt.vx * lead, tgt.y + tgt.vy * lead, dt, e.freed ? 1 : 0.9, false);
        break;
      }
      case 'man': {
        const r = e.man; const tau = e.react;
        const P = e.perc; const k = Math.min(1, dt / tau);
        P.x += (r.x - P.x) * k; P.y += (r.y - P.y) * k; P.vx += (r.vx - P.vx) * k; P.vy += (r.vy - P.vy) * k;
        const inside = r.y < this.by ? 0.6 : -0.6;
        const tx = P.x + P.vx * 0.35 + 0.9, ty = P.y + P.vy * 0.35 + inside;
        if (e.role === 'LB' && r.st === 'block') { e.st = 'zone'; e.zone = { x: los + 5, y: this.by, r: 6 }; break; }
        if (r.st === 'block' || r.st === 'engaged' || r.st === 'protect') { this.moveTo(e, los + 4, r.y, dt, 0.6); break; }
        this.moveTo(e, tx, ty, dt, 1, false);
        break;
      }
      case 'spy': { // shadow the QB five yards off the ball, ready to pounce if he runs
        const qb = this.QB;
        this.moveTo(e, U.clamp(qb.x + 6, los + 3.5, los + 6.5), qb.y, dt, 0.9);
        break;
      }
      case 'zone': case 'ball': {
        const z = e.zone; if (!z) { this.moveTo(e, e.x, e.y, dt); break; }
        let thr = null, td = 1e9;
        for (const r of this.rcv) {
          if (r.st !== 'route' && r.st !== 'chase') continue;
          const d = U.dist(r.x, r.y, z.x, z.y);
          if (z.deep) { if (Math.abs(r.y - z.y) < z.r && r.x > los + 6 && (!thr || r.x > thr.x)) { thr = r; td = d; } }
          else if (d < z.r * 1.25 && d < td) { thr = r; td = d; }
        }
        let tx = z.x, ty = z.y;
        if (thr) {
          if (z.deep) { tx = Math.max(z.x, thr.x + 4.5 + Math.max(0, thr.vx) * 0.6); ty = z.y + U.clamp(thr.y - z.y, -z.r * 0.85, z.r * 0.85); }
          else if (thr.x > z.x + 1 && thr.vx > 2) { tx = Math.min(thr.x + 1, z.x + 10); ty = U.lerp(z.y, thr.y, 0.85); } // carry vertical routes
          else { const dx = thr.x + 0.8 - z.x, dy = thr.y - z.y, d = Math.hypot(dx, dy) || 1, m = Math.min(d, z.r); tx = z.x + dx / d * m; ty = z.y + dy / d * m; }
        }
        this.moveTo(e, tx, ty, dt, 1, !thr);
        break;
      }
      default: this.moveTo(e, e.x, e.y, dt);
    }
  }

  pursue(e, c, dt, f) {
    // aim at the earliest point where we can meet the carrier (true intercept course)
    if (fx(c, 'chase') && (c.x - e.x) * (c.side === 'O' ? 1 : -1) > 0) f *= 0.9;
    const rx = c.x - e.x, ry = c.y - e.y, vx = c.vx, vy = c.vy, s = e.max * f;
    const a = vx * vx + vy * vy - s * s, b = 2 * (rx * vx + ry * vy), cc = rx * rx + ry * ry;
    let t = -1;
    if (Math.abs(a) < 1e-6) t = b < 0 ? -cc / b : -1;
    else { const disc = b * b - 4 * a * cc; if (disc >= 0) { const q = Math.sqrt(disc), t1 = (-b - q) / (2 * a), t2 = (-b + q) / (2 * a); t = Math.min(...[t1, t2].filter(x => x > 0), 99); if (t === 99) t = -1; } }
    if (t < 0) t = Math.min(1.2, Math.sqrt(cc) / Math.max(3, s));
    t = Math.min(t, 2.5);
    this.moveTo(e, c.x + vx * t, U.clamp(c.y + vy * t, -1, FLD_H + 1), dt, f, false);
  }

  /* --- ball flight & catches --- */
  updateBall(dt) {
    const b = this.ball;
    if (b.st === 'held') { const h = b.h; b.x = h.x + h.face * 0.3; b.y = h.y; b.z = 1.1; return; }
    if (b.st !== 'air') return;
    b.t += dt; const s = Math.min(1, b.t / b.T);
    b.x = U.lerp(b.fx, b.tx, s); b.y = U.lerp(b.fy, b.ty, s);
    b.z = 2 + 4 * b.peak * s * (1 - s) - 0.9 * s;
    if (s >= 1) this.resolveCatch();
  }

  resolveCatch() {
    const b = this.ball, x = b.tx, y = b.ty;
    const qb = this.QB;
    const inField = y >= 0 && y <= FLD_H && x <= 120;
    let ro = null, dO = 1e9, rd = null, dD = 1e9;
    for (const e of this.ents) {
      if (e.stun > 0.2) continue;
      const d = U.dist(e.x, e.y, x, y);
      if (e.side === 'O' && e.role !== 'OL' && e !== qb) { if (d < dO) { dO = d; ro = e; } }
      else if (e.side === 'D' && !e.eng) { const de = d - (e.lunge > 0 ? 0.7 : 0); if (de < dD) { dD = de; rd = e; } }
    }
    const dk = this.B.int;
    const hands = ro ? fx(ro, 'hands') : 0;
    const rR = ro ? (1.0 + at(ro, 'HND', 65) / 220) * (pk(ro, 'highpt') ? 1.15 : 1) * (1 + 0.3 * hands) : 0, dR = 1.2;
    this.pass = { qb: qb.p, tgt: this.target?.p || ro?.p };
    if (inField && rd && dD < dR && (!ro || dD < dO - 0.25 || dO > rR)) {
      const cov = at(rd, 'COV', 55);
      const ip = 0.2 + (cov - 60) / 170 + dk + (rd.role === 'DT' || rd.role === 'EDGE' ? -0.12 : 0) + (pk(rd, 'magnet') ? 0.08 : 0) + 0.15 * Math.min(1, fx(rd, 'lock') + fx(rd, 'zone')) - 0.15 * fx(ro, 'jump') + (rd.lunge > 0 ? 0.1 : 0);
      if (Math.random() < U.clamp(ip, 0.04, 0.7)) {
        this.ball = { st: 'held', h: rd, x: rd.x, y: rd.y, z: 1 }; rd.st = 'carry'; this.intBy = rd; this.caught = true;
        this.pop(rd.x, rd.y, 'INTERCEPTED!', '#f55'); SFX.bad(); this.shake = 3;
        for (const e of this.ents) e.wait = null;
        return;
      }
      this.pdBy = rd.p; this.pop(x, y, 'BROKEN UP', '#fff'); this.endPlay('inc', x); return;
    }
    if (inField && ro && dO < rR) {
      const hnd = at(ro, 'HND', 65), cov = rd ? at(rd, 'COV', 60) : 60, cit = at(ro, 'CIT', hnd);
      const mitts = hands > 0;
      let p = 0.86 + (hnd - 60) / 280 + (dk < 0 ? 0.04 : 0) + (pk(ro, 'glue') ? 0.05 : 0);
      if (rd && dD < 2.2) {
        let hit = (0.8 + dk) * (cov / 100) * (1 - dD / 2.2) * (1.35 - cit / 200);
        if (pk(ro, 'highpt')) hit *= 0.7;
        if (mitts) hit *= 1 - 0.6 * Math.min(1, hands);
        const lk = Math.min(1, fx(rd, 'lock')), zn = Math.min(1, fx(rd, 'zone'));
        hit = hit * (1 + 0.6 * lk + 0.3 * zn) + 0.15 * lk + 0.08 * zn + 0.1 * fx(rd, 'hit') + (rd.lunge > 0 ? 0.1 : 0);
        p *= 1 - U.clamp(hit, 0, 0.9);
      }
      if (dO > rR * 0.75) p *= mitts ? 0.97 : 0.85;
      if (mitts) p = Math.max(p, 0.9);
      if (Math.random() < p) {
        this.ball = { st: 'held', h: ro, x: ro.x, y: ro.y, z: 1.1 }; ro.st = 'carry'; ro.slow = pk(ro, 'yac') ? 0 : 0.25; this.caught = true; this.catcher = ro; this.catchX = ro.x;
        let dd = 99; for (const d of this.ents) if (d.side === 'D') dd = Math.min(dd, U.dist(d.x, d.y, ro.x, ro.y)); this.catchSep = dd;
        this.lane = null; ro.lane = null;
        SFX.catch(); this.pop(ro.x, ro.y, 'CATCH', '#7f7');
        for (const e of this.ents) if (e.side === 'D') e.wait = e.st === 'ball' ? 0.04 : e.react * 0.6;
        if (ro.x >= 110) this.endPlay('td', ro.x);
        return;
      }
      this.pop(x, y, rd && dD < 2.2 ? 'BROKEN UP' : 'DROPPED', '#fff');
      if (rd && dD < 2.2) this.pdBy = rd.p; else this.dropped = ro.p;
      this.endPlay('inc', x); return;
    }
    this.pop(x, y, 'INCOMPLETE', '#ccc'); this.endPlay('inc', x);
  }

  /* --- tackles, sideline, goal line --- */
  checkCarrier(dt) {
    const c = this.carrier(); if (!c) return;
    const off = c.side === 'O';
    if (c.y < 0 || c.y > FLD_H) { this.pop(c.x, c.y, 'OUT OF BOUNDS', '#fff'); this.endPlay('oob', c.x); return; }
    if (off && c.x >= 110 && !(c === this.QB && this.passOK)) { this.endPlay('td', c.x); return; }
    if (!off && c.x <= 10) { this.endPlay('td', c.x); return; }
    if (c.x > 121 || c.x < -1) { this.endPlay('oob', c.x); return; }
    const dk = this.B.tkl;
    const near = this.ents.filter(d => d.side !== c.side && !d.stun && !d.eng && U.dist(d.x, d.y, c.x, c.y) < (d.lunge > 0 ? 1.5 : 0.9));
    for (const d of near) {
      if (d.tkCD > 0) continue;
      d.tkCD = 0.5;
      const isQBp = c === this.QB && this.passOK;
      const tkl = at(d, 'TKL', d.side === 'O' ? 50 : 60) + (pk(d, 'wrap') ? 8 : 0) + 30 * fx(d, 'hit') + (d.lunge > 0 ? 12 : 0);
      let el = c.role === 'QB' ? (at(c, 'MOB') + at(c, 'AGI')) / 2 - 6
        : c.side === 'O' ? at(c, 'BTK', 65) * 0.4 + at(c, 'ELU', at(c, 'AGI', 65)) * 0.3 + at(c, 'TRK', at(c, 'STR', 55)) * 0.3
        : (at(c, 'AGI') + at(c, 'STR', 55)) / 2;
      if (pk(c, 'stiff')) el += 8;
      if (pk(c, 'yac') && c === this.catcher) el += 6;
      el += 35 * fx(c, 'ram');
      if (isQBp && fx(c, 'escape') && !this.smokeUsed) { this.smokeUsed = true; d.stun = 0.9; d.down = 1; this.pop(c.x, c.y - 1, 'SMOKE BOMB!', '#f93'); continue; }
      const gang = this.ents.filter(o => o !== d && o.side === d.side && !o.stun && !o.eng && U.dist(o.x, o.y, c.x, c.y) < 1.7).length;
      let p = U.clamp(0.75 + (tkl - el) / 110 + gang * 0.1 + (c.side === 'O' ? dk : 0) + (isQBp ? 0.12 : 0), this.B.tmin, 0.97);
      if (d.side === 'O') p = U.clamp(0.5 + (tkl - el) / 150 + gang * 0.1, 0.2, 0.85);
      if (c.juke > 0) { const jk = fx(c, 'juke') ? 0.15 : pk(c, 'ankle') ? 0.3 : 0.42; p *= c.side === 'O' && this.adapt ? jk * this.adapt.juke / 0.42 : jk; } // Adaptive learns your jukes
      if (Math.random() < p) {
        this.tackler = d; this.assists = this.ents.filter(o => o !== d && o.side === d.side && U.dist(o.x, o.y, c.x, c.y) < 1.7).map(o => o.p);
        SFX.hit(); this.shake = 4; this.dust(c.x, c.y);
        c.vx = (c.vx + d.vx) * 0.3; c.vy *= 0.3; c.stun = 1; d.stun = 0.6; c.down = 1; d.down = 1;
        let fp = 0.011 * (1 + (at(d, 'HIT', at(d, 'STR')) - 60) / 60) * (1.6 - at(c, 'CAR', 80) / 100) / 0.8;
        if (pk(c, 'secure')) fp *= 0.35;
        if (pk(d, 'punch')) fp *= 2.2;
        fp *= 1 + 2 * fx(d, 'hit');
        const sf = fx(d, 'strip'); if (sf) fp = Math.max(fp, 0.25 * sf);
        const fum = c.side === 'O' && (!isQBp || sf || pk(d, 'punch')) && Math.random() < fp;
        if (fum) { const lost = Math.random() < 0.55; this.pop(c.x, c.y, lost ? 'FUMBLE! LOST' : 'FUMBLE! RECOVERED', lost ? '#f55' : '#ff6'); this.fumbleLost = lost; this.fumbleBy = d.p; }
        this.endPlay(isQBp && c.x < this.los ? 'sack' : 'tackle', c.x);
        return;
      }
      d.stun = 0.75; d.down = 1; c.slow = 0.3; this.dust(d.x, d.y);
      if (c.juke > 0 && c.side === 'O') this.jukeWins++;
      this.pop(c.x, c.y - 1, c.juke > 0 ? 'MISSED!' : 'BROKEN TACKLE', '#ff6'); SFX.hit();
    }
  }

  endPlay(kind, x) {
    if (this.phase !== 'live') return;
    const c = this.carrier();
    this.phase = 'post'; this.postT = kind === 'td' ? 1.9 : 1.25;
    SFX.whistle();
    const b = this.ball;
    if (kind === 'inc') { this.ball = { st: 'dead', x: b.tx ?? b.x, y: b.ty ?? b.y, z: 0 }; }
    const los = this.los;
    const res = { kind, endX: x, los, dur: this.snapT, qb: this.QB.p, pres: [...this.presSet], scr: this.scrambled, jukes: this.jukeN, jukeWins: this.jukeWins };
    if (this.throwInfo) Object.assign(res, this.throwInfo);
    if (this.intBy) {
      res.kind = 'int'; res.intBy = this.intBy.p; res.thrower = this.QB.p; res.target = this.pass?.tgt;
      res.retTD = kind === 'td'; res.endX = kind === 'td' ? 0 : x;
      res.tackler = this.tackler?.p;
    } else if (kind === 'inc') {
      res.kind = 'inc'; res.endX = los; res.target = this.pass?.tgt; res.pdBy = this.pdBy; res.drop = this.dropped;
    } else {
      res.carrier = c?.p; res.tackler = this.tackler?.p; res.assists = this.assists || [];
      res.td = kind === 'td'; res.oob = kind === 'oob'; res.sack = kind === 'sack';
      if (this.catcher) { res.kind = 'pass'; res.rec = this.catcher.p; res.air = Math.round(this.catchX - los); res.sep = this.catchSep; }
      else if (kind === 'sack') res.kind = 'sack';
      else res.kind = 'run';
      res.endX = res.td ? 110 : Math.min(x, 109.5);
      res.yards = Math.round(res.endX - los);
      res.safety = !res.td && res.endX <= 10;
      res.fumbleLost = !!this.fumbleLost; res.fumbleBy = this.fumbleBy;
      if (res.td) { this.celebrate(c); SFX.td(); this.banner = { text: 'TOUCHDOWN!', t: 0 }; }
    }
    if (res.kind === 'int' && res.retTD) { this.banner = { text: 'PICK SIX', t: 0 }; }
    this.result = res;
  }

  /* ------------------------------------------------------------ kicking */
  startKick(o) {
    // o: {dist, kicker, team, onDone}
    this.phase = 'kick'; this.ents = []; this.pops = []; this.banner = null;
    const spot = 120 - o.dist; // holder kneels 7 yds behind the line of scrimmage
    const kit = this.kitFor(o.team);
    const holder = mkEnt(null, 'O', 'H', spot, MIDY + 0.4, kit), kicker = mkEnt(o.kicker, 'O', 'K', spot - 2.5, MIDY - 1.5, kit);
    this.ents.push(holder, kicker);
    this.OL = []; this.mirror = false;
    const kac = o.kicker?.a.KAC || 70, kpw = o.kicker?.a.KPW || 70;
    const kf = o.kicker ? R.fx(o.kicker, 'kick') : 0, rng = o.kicker ? R.fx(o.kicker, 'range') : 0;
    const steady = o.kicker && R.has(o.kicker, 'steady'), leg = o.kicker && R.has(o.kicker, 'longleg');
    const imp = String(this.diff).startsWith('impossible') && !o.auto; // Impossible: your kick meter is faster and its green zone smaller
    const kw = o.kk ? o.kk.w : imp ? 0.6 : 1, ks = o.kk ? o.kk.s : imp ? 1.4 : 1; // o.kk: Adaptive, part of the way
    this.kick = {
      ...o, holder, kicker, n: 0, t: 0, stopped: false, w: U.clamp((0.30 * (Math.min(110, kac) / 90) - (o.dist - 20) * 0.0042) * (steady ? 1.15 : 1) * (1 + 0.6 * kf) * kw, 0.04, 0.45),
      speed: (2.6 + o.dist * 0.045) * ks, maxR: 46 + (kpw - 40) * 0.3 + (leg ? 5 : 0) + 6 * kf + 12 * rng, fly: null, auto: o.auto,
    };
    this.ball = { st: 'kick', x: holder.x + 0.6, y: holder.y, z: 0.4 };
    this.camX = U.clamp(spot + 2, HALF_W - 6, 126 - HALF_W);
  }
  stopKick() {
    const k = this.kick; if (!k || k.stopped) return;
    k.stopped = true;
    const inZone = Math.abs(k.n) <= k.w;
    const longOK = k.dist <= k.maxR || Math.random() < 0.22;
    k.good = inZone && longOK;
    k.short = inZone && !longOK;
    const lat = k.good ? k.n * 1.4 : (k.short ? k.n * 2 : Math.sign(k.n || 1) * (3.6 + Math.abs(k.n) * 4));
    k.fly = { t: 0, T: 0.6 + k.dist * 0.018, fx: this.ball.x, fy: this.ball.y, tx: k.short ? 113 : 121, ty: MIDY + lat, peak: k.short ? 6 : 9 };
    SFX.kick();
  }
  updateKick(dt) {
    const k = this.kick; if (!k) return;
    k.t += dt;
    const kicker = k.kicker;
    if (!k.stopped) {
      k.n = Math.sin(k.t * k.speed);
      if (k.auto && k.t > 0.6 && Math.abs(k.n) < k.w * 0.6) this.stopKick();
      this.camFollow(dt, this.ball.x + 8);
      return;
    }
    const f = k.fly;
    if (f) {
      if (f.t < 0.25) { this.moveTo(kicker, this.ball.x - 0.4, this.ball.y, dt, 0.6, false); }
      f.t += dt; const s = Math.min(1, f.t / f.T);
      this.ball.x = U.lerp(f.fx, f.tx, s); this.ball.y = U.lerp(f.fy, f.ty, s); this.ball.z = 4 * f.peak * s * (1 - s) + (k.short ? 0 : 8 * s);
      this.camFollow(dt, Math.min(this.ball.x, 112));
      if (s >= 1 && !k.done) {
        k.done = true; k.endT = 1.3;
        if (k.good) { SFX.good(); this.banner = { text: "IT'S GOOD!", t: 0 }; } else { SFX.bad(); this.banner = { text: k.short ? 'NO GOOD - SHORT' : 'NO GOOD - WIDE ' + (k.n < 0 ? 'LEFT' : 'RIGHT'), t: 0 }; }
      }
      if (k.done) { k.endT -= dt; if (k.endT <= 0) { const cb = k.onDone; this.kick = null; this.phase = 'done'; cb && cb(!!k.good); } }
    }
  }

  /* ------------------------------------------------------------ fx */
  pop(x, y, text, color) { this.pops.push({ x, y, text, color, t: 0 }); }
  flare(p, text) {
    const e = this.ents.find(x => x.p === p);
    if (e) { this.pop(e.x, e.y - 2, text, '#ff8a3d'); for (let i = 0; i < 14; i++) this.parts.push({ x: e.x, y: e.y, z: 1.5, vx: U.rnd(-2, 2), vy: U.rnd(-1, 1), vz: U.rnd(3, 8), t: 0, life: 0.7, c: U.pick(['#ff5a1f', '#ffd21f', '#fff']) }); }
  }
  dust(x, y) { for (let i = 0; i < 8; i++) this.parts.push({ x, y, z: 0.2, vx: U.rnd(-2, 2), vy: U.rnd(-1, 1), vz: U.rnd(2, 6), t: 0, life: 0.5, c: '#c9b98a' }); }
  celebrate(c) {
    const cols = [this.o?.offTeam?.c1 || '#fff', this.o?.offTeam?.c2 || '#ff0', '#ffffff', '#ffd21f'];
    for (let i = 0; i < 70; i++) this.parts.push({ x: (c?.x ?? 112) + U.rnd(-6, 6), y: U.rnd(4, 50), z: U.rnd(4, 14), vx: U.rnd(-2, 2), vy: U.rnd(-1, 1), vz: U.rnd(0, 6), t: 0, life: U.rnd(1, 2), c: U.pick(cols) });
    this.flash = 0.3;
  }

  /* ------------------------------------------------------------ drawing */
  toScreen(x, y) { return [Math.round((x - this.camX) * SX + FW / 2), Math.round(TOP + y * SY)]; }
  toField(px, py) { return { x: (px - FW / 2) / SX + this.camX, y: (py - TOP) / SY }; }
  mx(x) { return this.mirror ? 120 - x : x; }

  makeCrowd() {
    const c = document.createElement('canvas'); c.width = 900; c.height = TOP - 14;
    const g = c.getContext('2d');
    g.fillStyle = '#1b1f2a'; g.fillRect(0, 0, c.width, c.height);
    const pal = [this.home?.c1, this.home?.c2, this.home?.c1, this.away?.c1, this.away?.c2, '#d8d2c4', '#8a8478', '#3c3a44', '#b3473a', '#e6c06a'].filter(Boolean);
    for (let row = 0; row < c.height / 4; row++) {
      const y = row * 4 + 1;
      g.fillStyle = row % 2 ? '#262b38' : '#232733'; g.fillRect(0, y + 3, c.width, 1);
      for (let x = (row % 2) * 2; x < c.width; x += 4) {
        if (Math.random() < 0.1) continue;
        g.fillStyle = U.pick(pal); g.fillRect(x, y, 3, 2);
        g.fillStyle = Math.random() < 0.5 ? '#c79a7c' : Math.random() < 0.5 ? '#8d5e45' : '#5a3b2b'; g.fillRect(x + 1, y - 1, 1, 1);
      }
    }
    return c;
  }

  render() {
    const g = this.g; if (!g) return;
    g.save();
    if (this.shake > 0) g.translate(Math.round(U.rnd(-1, 1) * this.shake * 0.5), Math.round(U.rnd(-1, 1) * this.shake * 0.5));
    this.drawStands(g); this.drawField(g);
    const es = this.ents.slice().sort((a, b) => a.y - b.y);
    for (const e of es) this.drawPlayer(g, e);
    this.drawBall(g);
    this.drawPosts(g);
    for (const p of this.parts) { const [sx, sy] = this.toScreen(this.mx(p.x), p.y); g.fillStyle = p.c; g.fillRect(sx, sy - Math.round(p.z * 3), 2, 2); }
    this.drawOverlay(g);
    g.restore();
    if (this.flash > 0) { g.fillStyle = `rgba(255,255,255,${this.flash})`; g.fillRect(0, 0, FW, FH); }
  }

  drawStands(g) {
    if (!this.crowd) this.crowd = this.makeCrowd();
    const off = ((this.camX * SX * 0.55) % 900 + 900) % 900;
    g.drawImage(this.crowd, off, 0, Math.min(FW, 900 - off), this.crowd.height, 0, 0, Math.min(FW, 900 - off), this.crowd.height);
    if (900 - off < FW) g.drawImage(this.crowd, 0, 0, FW - (900 - off), this.crowd.height, 900 - off, 0, FW - (900 - off), this.crowd.height);
    // camera flashes
    if (Math.random() < 0.15) { g.fillStyle = '#fff'; g.fillRect(U.rint(0, FW), U.rint(2, this.crowd.height - 4), 1, 1); }
    // wall
    const wy = this.crowd.height;
    g.fillStyle = '#0f3b2a'; g.fillRect(0, wy, FW, TOP - wy);
    g.fillStyle = '#0a2a1e'; g.fillRect(0, wy, FW, 2);
    const wall = '8-BIT SUNDAY   ' + (this.home?.ab || '') + ' VS ' + (this.away?.ab || '') + '   ';
    const ww = PIX.width(wall, 1) + 4, ox = -((this.camX * SX * 0.8) % ww);
    for (let x = ox; x < FW; x += ww) PIX.draw(g, wall, x, wy + 4, 1, '#e9d98b');
  }

  drawField(g) {
    const x0 = this.camX - HALF_W - 1, x1 = this.camX + HALF_W + 1;
    // grass beyond the lines
    g.fillStyle = '#2f6b33'; g.fillRect(0, TOP - 4, FW, FH - TOP + 4);
    for (let yd = Math.floor(x0 / 5) * 5; yd < x1; yd += 5) {
      const [sa] = this.toScreen(yd, 0), [sb] = this.toScreen(yd + 5, 0);
      if (yd < 0 || yd >= 120) continue;
      const ez = yd < 10 || yd >= 110;
      g.fillStyle = ez ? '#2c6a35' : (Math.floor(yd / 5) % 2 ? '#3b8a3f' : '#358039');
      g.fillRect(sa, TOP, sb - sa, Math.round(FLD_H * SY));
    }
    // end zones
    const ez = (from, team, flip) => {
      if (!team) return;
      const [a] = this.toScreen(from, 0), [b] = this.toScreen(from + 10, 0);
      if (b < 0 || a > FW) return;
      g.fillStyle = U.hexA(team.c1, 0.85); g.fillRect(a, TOP, b - a, Math.round(FLD_H * SY));
      g.fillStyle = U.hexA(team.c2 || '#fff', 0.5);
      for (let i = 0; i < 6; i++) g.fillRect(a, TOP + 10 + i * 44, b - a, 2);
      const label = team.ab;
      for (let i = 0; i < 3; i++) PIX.draw(g, label, (a + b) / 2, TOP + 38 + i * 84, 4, '#ffffffdd', 'center', '#00000055');
      void flip;
    };
    const leftTeam = this.mirror ? this.o?.defTeam : this.o?.offTeam || this.home, rightTeam = this.mirror ? this.o?.offTeam : this.o?.defTeam || this.away;
    ez(0, this.userTeam || leftTeam, false); ez(110, this.oppTeam || rightTeam, true);
    // lines
    g.fillStyle = '#f2f2ea';
    const [l0] = this.toScreen(0, 0), [l1] = this.toScreen(120, 0);
    g.fillRect(l0, TOP - 1, l1 - l0, 2); g.fillRect(l0, TOP + Math.round(FLD_H * SY) - 1, l1 - l0, 2);
    for (let yd = Math.max(0, Math.floor(x0)); yd <= Math.min(120, x1); yd++) {
      const [sx] = this.toScreen(yd, 0);
      if (yd % 5 === 0 && yd >= 10 && yd <= 110 || yd === 0 || yd === 120) {
        g.fillStyle = '#f2f2ea'; g.fillRect(sx, TOP, yd === 10 || yd === 110 ? 2 : 1, Math.round(FLD_H * SY));
        if (yd % 10 === 0 && yd > 10 && yd < 110) {
          const n = String(yd <= 60 ? yd - 10 : 110 - yd);
          PIX.draw(g, n, sx, TOP + 12 * SY - 4, 2, '#f2f2eadd', 'center');
          PIX.draw(g, n, sx, TOP + (FLD_H - 12) * SY - 4, 2, '#f2f2eadd', 'center');
        }
      } else if (yd > 10 && yd < 110) {
        g.fillStyle = '#e8e8dcbb';
        for (const hy of [0.8, HASH[0], HASH[1], FLD_H - 0.8]) { const [, sy] = this.toScreen(yd, hy); g.fillRect(sx, sy - 1, 1, 3); }
      }
    }
    // line of scrimmage + first down line
    if (this.phase !== 'kick' && this.o) {
      const los = this.mx(this.los), fd = this.mx(this.fdX);
      const [ls] = this.toScreen(los, 0); g.fillStyle = '#5ab4ff'; g.fillRect(ls, TOP, 2, Math.round(FLD_H * SY));
      if (this.fdX > 0 && this.fdX < 110 && this.o && !this.o.noFD) { const [fs] = this.toScreen(fd, 0); g.fillStyle = '#ffd21f'; g.fillRect(fs, TOP, 2, Math.round(FLD_H * SY)); }
      // chain crew on the near sideline
      const sy = TOP + Math.round(FLD_H * SY) + 6;
      if (this.o && !this.o.noFD && this.fdX < 110) { const [fs] = this.toScreen(fd, 0); g.fillStyle = '#ff7a1a'; g.fillRect(fs, sy, 2, 12); g.fillRect(fs - 2, sy, 6, 3); }
      const [ds] = this.toScreen(los, 0); g.fillStyle = '#ff7a1a'; g.fillRect(ds, sy, 2, 12); g.fillRect(ds - 3, sy - 1, 8, 6);
      if (this.down) PIX.draw(g, String(this.down), ds + 1, sy, 1, '#111', 'center');
    }
    // near sideline crowd strip
    g.fillStyle = '#245a2a'; g.fillRect(0, TOP + Math.round(FLD_H * SY) + 2, FW, 3);
  }

  drawPosts(g) {
    for (const gx of [0, 120]) {
      const [sx, sm] = this.toScreen(gx, MIDY);
      if (sx < -30 || sx > FW + 30) continue;
      const st = this.toScreen(gx, MIDY - 3.08)[1], sb = this.toScreen(gx, MIDY + 3.08)[1];
      const lean = gx === 0 ? -1 : 1, cb = 12, up = 34, n = sb - st;
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(sx + 2 * lean, sm, 10 * lean, 1);
      g.fillStyle = '#f5d000';
      g.fillRect(sx, sm - cb, 2, cb);
      for (let i = 0; i <= n; i++) g.fillRect(Math.round(sx - 4 * lean + 8 * lean * i / n), st - cb + i, 2, 1);
      g.fillRect(sx - 4 * lean, st - cb - up, 2, up);
      g.fillRect(sx + 4 * lean, sb - cb - up, 2, up);
    }
  }

  drawPlayer(g, e) {
    const [sx, sy] = this.toScreen(this.mx(e.x), e.y);
    if (sx < -12 || sx > FW + 12) return;
    const k = e.kit, face = this.mirror ? -e.face : e.face;
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(sx - 4, sy - 1, 9, 2);
    if (e.stun > 0 && e.down) { // on the ground
      g.fillStyle = k.helmet; g.fillRect(sx + face * 4 - 2, sy - 4, 4, 3);
      g.fillStyle = k.jersey; g.fillRect(sx - 4, sy - 4, 7, 3);
      g.fillStyle = k.pants; g.fillRect(sx - 6 * face - (face > 0 ? 0 : 0), sy - 3, 3, 2);
      return;
    }
    if (e.stun <= 0) e.down = 0;
    const fr = Math.floor(e.anim * 2) % 4, moving = Math.hypot(e.vx, e.vy) > 0.8;
    const st = moving ? [0, 1, 0, -1][fr] : 0;
    const y0 = sy - 15;
    // legs
    g.fillStyle = '#f0f0f0'; // socks
    g.fillRect(sx - 2 + st, y0 + 11, 2, 3); g.fillRect(sx + 1 - st, y0 + 11, 2, 3);
    g.fillStyle = '#111'; g.fillRect(sx - 2 + st, y0 + 14, 2, 1); g.fillRect(sx + 1 - st, y0 + 14, 2, 1);
    // pants
    g.fillStyle = k.pants; g.fillRect(sx - 2, y0 + 9, 5, 2);
    // body + shoulder pads
    g.fillStyle = k.jersey; g.fillRect(sx - 3, y0 + 4, 7, 2); g.fillRect(sx - 2, y0 + 6, 5, 3);
    g.fillStyle = k.trim; g.fillRect(sx - 3, y0 + 5, 1, 1); g.fillRect(sx + 3, y0 + 5, 1, 1); g.fillRect(sx - 2, y0 + 8, 5, 1);
    // arms + gloves
    const arm = moving ? (fr % 2 ? 1 : -1) : 0;
    g.fillStyle = k.jersey; g.fillRect(sx - 4, y0 + 5 + arm, 1, 3); g.fillRect(sx + 4, y0 + 5 - arm, 1, 3);
    g.fillStyle = k.trim; g.fillRect(sx - 4, y0 + 8 + arm, 1, 1); g.fillRect(sx + 4, y0 + 8 - arm, 1, 1);
    // helmet
    g.fillStyle = k.helmet; g.fillRect(sx - 2, y0, 5, 4); g.fillRect(sx - 1, y0 - 1, 3, 1);
    g.fillStyle = k.stripe; g.fillRect(sx, y0 - 1, 1, 3);
    g.fillStyle = '#b9b9b9'; g.fillRect(face > 0 ? sx + 2 : sx - 2, y0 + 2, 1, 2); g.fillRect(face > 0 ? sx + 3 : sx - 3, y0 + 2, 1, 1);
    // ball in hands
    if (this.ball && this.ball.st === 'held' && this.ball.h === e) { g.fillStyle = '#7a3f17'; g.fillRect(sx + (face > 0 ? 2 : -3), y0 + 6, 2, 2); g.fillStyle = '#fff'; g.fillRect(sx + (face > 0 ? 2 : -3), y0 + 6, 1, 1); }
    // on fire: a flickering pixel flame over the helmet
    if (e.p && R.isOn(e.p) && !(e.stun > 0 && e.down)) {
      const f = Math.floor(this.t * 12 + e.x) % 3;
      g.fillStyle = 'rgba(255,150,40,.6)'; g.fillRect(sx - 6, sy - 2, 13, 3); // glow at his feet
      g.fillStyle = '#ff3d14'; g.fillRect(sx - 2, y0 - 4, 5, 2); g.fillRect(sx - 2 + (f === 1 ? 1 : 0), y0 - 7, 3, 3); g.fillRect(sx + 1 - (f === 2 ? 1 : 0), y0 - 8, 2, 4);
      g.fillStyle = '#ffd21f'; g.fillRect(sx - 1, y0 - 4, 3, 2); g.fillRect(sx + (f === 0 ? 0 : -1), y0 - 6, 1, 2);
      g.fillStyle = '#fff'; g.fillRect(sx, y0 - 3, 1, 1);
    }
    // controlled marker (on defense it also shows before the snap, with a ring at his feet)
    if (e === this.ctrl && this.userD && (this.phase === 'live' || this.phase === 'pre')) {
      g.fillStyle = 'rgba(255,210,31,.85)'; g.fillRect(sx - 6, sy, 13, 1); g.fillRect(sx - 7, sy - 1, 1, 1); g.fillRect(sx + 7, sy - 1, 1, 1);
    }
    if (e === this.ctrl && (this.phase === 'live' || (this.phase === 'pre' && this.userD))) { g.fillStyle = '#ffd21f'; g.fillRect(sx - 2, y0 - 6, 5, 1); g.fillRect(sx - 1, y0 - 5, 3, 1); g.fillRect(sx, y0 - 4, 1, 1); }
    if (this.star && e.p && e.p.id === this.star && this.phase !== 'kick') { // career mode: your player wears a star
      g.fillStyle = '#000'; g.fillRect(sx - 2, y0 - 16, 5, 5);
      g.fillStyle = '#ffd21f'; g.fillRect(sx, y0 - 15, 1, 3); g.fillRect(sx - 1, y0 - 14, 3, 1);
    }
    if (e === this.dctrl && (this.phase === 'live' || this.phase === 'pre')) {
      g.fillStyle = 'rgba(90,220,255,.9)'; g.fillRect(sx - 6, sy, 13, 1); g.fillRect(sx - 7, sy - 1, 1, 1); g.fillRect(sx + 7, sy - 1, 1, 1);
      g.fillRect(sx - 2, y0 - 6, 5, 1); g.fillRect(sx - 1, y0 - 5, 3, 1); g.fillRect(sx, y0 - 4, 1, 1);
    }
    if (e.juke > 0) { g.fillStyle = 'rgba(150,255,255,.5)'; g.fillRect(sx - 5 * face, y0 + 4, 2, 6); }
    // receiver numbers while the QB can throw
    if (e.label && this.o?.user && !this.auto && ((this.phase === 'live' && this.passOK) || (this.phase === 'pre' && this.play?.type === 'pass'))) {
      const hov = this.ptr && this.ptr.mode === 'aim' && this.aimTarget(this.ptr.x, this.ptr.y) === e;
      g.fillStyle = hov ? '#ffd21f' : 'rgba(10,20,30,.8)'; g.fillRect(sx - 4, y0 - 10, 9, 8);
      PIX.draw(g, this.rcvKey(e.label), sx + 1, y0 - 9, 1, hov ? '#111' : '#fff', 'center');
    }
  }

  drawBall(g) {
    const b = this.ball; if (!b || b.st === 'held') return;
    const [sx, sy] = this.toScreen(this.mx(b.x), b.y);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(sx - 1, sy - 1, 3, 1);
    const zy = sy - Math.round((b.z || 0) * 3.2);
    if (b.z > 0.6) { g.fillStyle = 'rgba(20,8,2,.85)'; g.fillRect(sx - 2, zy - 3, 5, 4); } // outline so it reads in the air
    g.fillStyle = '#9a521d'; g.fillRect(sx - 1, zy - 2, 3, 2); g.fillStyle = '#eee'; g.fillRect(sx, zy - 2, 1, 1);
    if (b.st === 'air' && (this.o?.user || this.userD)) { // landing marker
      const [tx, ty] = this.toScreen(this.mx(b.tx), b.ty);
      g.fillStyle = 'rgba(255,210,31,.7)'; g.fillRect(tx - 3, ty, 7, 1); g.fillRect(tx, ty - 2, 1, 5);
    }
  }

  drawOverlay(g) {
    // aim line while dragging
    if (this.ptr && this.ptr.mode === 'aim' && this.passOK && this.phase === 'live') {
      const [qx, qy] = this.toScreen(this.QB.x, this.QB.y);
      const r = this.aimTarget(this.ptr.x, this.ptr.y);
      const [tx, ty] = r ? this.toScreen(r.x, r.y) : [Math.round(this.ptr.px), Math.round(this.ptr.py)];
      g.fillStyle = 'rgba(255,255,255,.55)';
      const n = Math.max(1, Math.floor(Math.hypot(tx - qx, ty - qy) / 6));
      for (let i = 1; i < n; i++) g.fillRect(Math.round(qx + (tx - qx) * i / n), Math.round(qy - 8 + (ty - qy) * i / n), 2, 1);
      g.strokeStyle = r ? '#ffd21f' : '#fff'; g.lineWidth = 1; g.strokeRect(tx - 5.5, ty - 12.5, 11, 13);
    }
    for (const p of this.pops) {
      const [sx, sy] = this.toScreen(this.mx(p.x), p.y);
      PIX.draw(g, p.text, sx, sy - 26 - p.t * 14, 1, p.color, 'center', '#000');
    }
    if (this.banner) {
      this.banner.t += 1 / 60;
      const s = Math.min(1, this.banner.t * 5);
      const w = PIX.width(this.banner.text, 4) + 24;
      g.fillStyle = 'rgba(8,14,10,.82)'; g.fillRect(FW / 2 - w / 2 * s, 140, w * s, 40);
      g.fillStyle = '#ffd21f'; g.fillRect(FW / 2 - w / 2 * s, 140, w * s, 2); g.fillRect(FW / 2 - w / 2 * s, 178, w * s, 2);
      if (s >= 1) PIX.draw(g, this.banner.text, FW / 2, 150, 4, '#fff', 'center', '#b8860b');
    }
    if (this.phase === 'pre' && ((this.o?.user && !this.auto) || this.userD)) {
      const tx = this.pvp && this.pvp.live ? (this.pvp.o === 'p1' ? 'OFFENSE SNAPS WITH SPACE - DEFENSE PICKS HIS MAN WITH .' : 'OFFENSE SNAPS WITH ENTER - DEFENSE PICKS HIS MAN WITH Q')
        : this.userD ? 'PICK A DEFENDER: TAP HIM OR Q - SNAP: TAP GRASS OR SPACE' : 'TAP FIELD OR PRESS SPACE TO SNAP';
      const blink = Math.floor(this.t * 2) % 2;
      if (blink) PIX.draw(g, tx, FW / 2, FH - 8, 1, '#fff', 'center', '#000');
    }
    if (this.kick && !this.kick.stopped) this.drawMeter(g);
  }

  drawMeter(g) {
    const k = this.kick, W = 260, x = FW / 2 - W / 2, y = TOP + 20;
    g.fillStyle = 'rgba(8,14,10,.85)'; g.fillRect(x - 8, y - 18, W + 16, 46);
    PIX.draw(g, `${k.dist} YD ${k.label || 'FIELD GOAL'}`, FW / 2, y - 13, 1, '#ffd21f', 'center');
    g.fillStyle = '#7a2a2a'; g.fillRect(x, y, W, 12);
    const zw = Math.round(k.w * W / 2 * 2 / 2);
    g.fillStyle = k.dist > k.maxR ? '#a07a20' : '#2f9a46'; g.fillRect(x + W / 2 - zw, y, zw * 2, 12);
    g.fillStyle = '#fff'; g.fillRect(x + W / 2, y - 2, 1, 16);
    const nx = Math.round(x + W / 2 + k.n * W / 2);
    g.fillStyle = '#ffd21f'; g.fillRect(nx - 1, y - 4, 3, 20);
    PIX.draw(g, k.dist > k.maxR ? 'BEYOND RANGE' : 'TAP OR SPACE IN THE GREEN', FW / 2, y + 17, 1, '#ddd', 'center');
  }
}
