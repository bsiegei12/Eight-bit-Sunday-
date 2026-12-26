/* ui.js — menus drawn on the game canvas: a list widget, the title screen, main menu, mode setup, character select,
   stage select, story dialogue, controls and settings. Everything works with keys, gamepads, mouse and touch.
   Menus share the battle's look: painted stages behind, cel-shaded characters with glowing parts and bloom. */
'use strict';

const OL = '#0b0714';
function txt(ctx, s, x, y, o = {}) { return FONT.draw(ctx, s, x, y, Object.assign({ ol: OL }, o)); }
function dim(ctx, a = 0.6) { ctx.fillStyle = 'rgba(8,5,16,' + a + ')'; ctx.fillRect(-2, -2, W + 4, H + 4); }
/* a rounded glass panel with a soft drop shadow and a lit edge */
function box(ctx, x, y, w, h, fill = 'rgba(16,10,30,0.88)', edge = '#5a4a8e', r = 5) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; GFX.rr(ctx, x + 1.2, y + 2.2, w, h, r); ctx.fill();
  ctx.fillStyle = fill; GFX.rr(ctx, x, y, w, h, r); ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(255,255,255,0.08)'); g.addColorStop(0.35, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; GFX.rr(ctx, x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 0.7; GFX.rr(ctx, x + 0.35, y + 0.35, w - 0.7, h - 0.7, r); ctx.stroke();
  ctx.restore();
}
function hit(r) { const p = INP.ptr; return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h; }

/* the menus' light layer: figures add their glowing parts while it is on, then it blooms onto the screen */
let MENU_G = null;
function lightOn() { MENU_G = GFX.light(null); return MENU_G; }
function lightOff(ctx) { if (MENU_G) { GFX.bloom(ctx); MENU_G = null; } GFX.screen(ctx); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
/* a character on a menu, animated: pose, fractional frame, feet at (x, y) */
function figure(ctx, def, pose, fr, x, y, sc, face = 1, o = {}) {
  SPR.figure(ctx, def, pose, fr, x, y, sc, face, o);
  if (MENU_G && !o.tint) SPR.figure(MENU_G, def, pose, fr, x, y, sc, face, Object.assign({ glow: true }, o));
}
function shadowAt(ctx, x, y, w, a = 0.6) { ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.2); GFX.dot(ctx, 0, 0, w, '#000000', a); ctx.restore(); }

/* the game logo: metal letters in the display face with a dark rim and a coloured glow, cached at screen resolution */
const LOGO = (() => {
  const cache = new Map();
  const PAL = {
    silver: { stops: [[0, '#ffffff'], [0.46, '#dfe7f6'], [0.5, '#8c9dc0'], [0.78, '#cad6ee'], [1, '#6c7ca2']], glow: '#6f9cff', edge: '#070512' },
    doom: { stops: [[0, '#f2fff6'], [0.44, '#93ffb8'], [0.5, '#1db458'], [0.8, '#43ff82'], [1, '#0d6a2c']], glow: '#2eff72', edge: '#020c06' },
    gold: { stops: [[0, '#fffbe2'], [0.45, '#ffd96e'], [0.5, '#b37c18'], [0.8, '#ffd04c'], [1, '#8a5a10']], glow: '#ffb03a', edge: '#120802' },
  };
  try { document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => cache.clear()); } catch (e) { /* no fonts API */ }
  function make(str, s, kind, k) {
    const P = PAL[kind] || PAL.silver, pad = 5 * s, cap = 7 * s, tw = FONT.width(str, s, false, true);
    const w = Math.ceil((tw + pad * 2) * k), h = Math.ceil((cap + pad * 2) * k), cv = U.canvas(w, h), c = cv.getContext('2d');
    const sp = FONT.spec(s, false, true), x = pad, by = pad + cap;
    c.scale(k, k); c.font = sp.font; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    c.save(); c.shadowColor = P.glow; c.shadowBlur = 3.2 * s * k; c.fillStyle = P.glow; c.globalAlpha = 0.9; c.fillText(str, x, by); c.fillText(str, x, by); c.restore();
    c.strokeStyle = P.edge; c.lineWidth = sp.size * 0.15; c.strokeText(str, x, by);
    const g = c.createLinearGradient(0, by - cap, 0, by); for (const [o, col] of P.stops) g.addColorStop(o, col);
    c.fillStyle = g; c.fillText(str, x, by);
    c.save(); c.globalCompositeOperation = 'source-atop'; c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = Math.max(0.3, sp.size * 0.02); c.strokeText(str, x - sp.size * 0.006, by - sp.size * 0.01); c.restore();
    return { cv, w: w / k, h: h / k, pad };
  }
  return function (ctx, str, cx, y, s, kind = 'silver') {
    const k = GFX.k, key = str + '|' + s + '|' + kind + '|' + k.toFixed(3);
    let L = cache.get(key);
    if (!L) { if (cache.size > 24) cache.clear(); L = make(str, s, kind, k); cache.set(key, L); }
    ctx.drawImage(L.cv, cx - L.w / 2, y - L.pad, L.w, L.h);
    return L;
  };
})();

class ListMenu {
  constructor(items, o = {}) { this.items = items; this.i = 0; this.o = o; this.rects = []; }
  static off(it) { return !!(it.dis && (typeof it.dis === 'function' ? it.dis() : it.dis)); }
  update(ev) {
    const n = this.items.length; if (!n) return;
    if (ev.up) { this.i = (this.i - 1 + n) % n; SND.sfx('move'); }
    if (ev.down) { this.i = (this.i + 1) % n; SND.sfx('move'); }
    const it = this.items[this.i];
    if (!ListMenu.off(it)) {
      if (ev.left && it.lr) { it.lr(-1); SND.sfx('move'); }
      if (ev.right && it.lr) { it.lr(1); SND.sfx('move'); }
      if (ev.ok && (it.ok || it.lr)) { SND.sfx('select'); (it.ok || (() => it.lr(1)))(); return; }
    }
    const P = INP.ptr;
    for (let k = 0; k < this.rects.length; k++) {
      const r = this.rects[k];
      if (!hit(r)) continue;
      if (P.moved && this.i !== k) { this.i = k; SND.sfx('move'); }
      if (P.click) {
        this.i = k; const t = this.items[k]; P.click = false;
        if (ListMenu.off(t)) return;
        SND.sfx('select');
        if (t.lr && P.x < r.x + r.w * 0.25) t.lr(-1); else if (t.lr && P.x > r.x + r.w * 0.75) t.lr(1); else if (t.ok) t.ok(); else if (t.lr) t.lr(1);
        return;
      }
    }
  }
  draw(ctx, cx, y, o = {}) {
    const lh = o.lh || 13, w = this.o.w || 200, now = performance.now() / 1000;
    this.rects = [];
    this.items.forEach((it, k) => {
      const label = typeof it.label === 'function' ? it.label() : it.label, yy = y + k * lh, sel = k === this.i, off = ListMenu.off(it);
      if (sel) {
        const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
        g.addColorStop(0, 'rgba(255,200,60,0.02)'); g.addColorStop(0.18, 'rgba(255,200,60,0.24)'); g.addColorStop(0.82, 'rgba(255,200,60,0.24)'); g.addColorStop(1, 'rgba(255,200,60,0.02)');
        ctx.fillStyle = g; GFX.rr(ctx, cx - w / 2, yy - 3, w, lh - 1, 3); ctx.fill();
        ctx.fillStyle = 'rgba(255,226,140,' + (0.55 + Math.sin(now * 5) * 0.2) + ')'; ctx.fillRect(cx - w / 2 + 6, yy + lh - 4.6, w - 12, 0.5);
      }
      const col = off ? '#6a5a7a' : sel ? '#ffd23a' : '#ece6f6';
      if (it.val) {
        txt(ctx, label, cx - w / 2 + 12, yy, { c: col });
        HUD.bar(ctx, cx + 4, yy + 1.4, w / 2 - 22, 4.2, it.val(), sel ? '#ffd23a' : '#8fb4ff', '#1c1430');
      } else txt(ctx, label, cx, yy, { c: col, a: 'center' });
      if (sel && it.lr && !off) {
        const bob = Math.sin(now * 6) * 0.8;
        ctx.fillStyle = '#ffd23a';
        ctx.beginPath(); ctx.moveTo(cx - w / 2 + 4 - bob, yy + 3.5); ctx.lineTo(cx - w / 2 + 8 - bob, yy + 0.8); ctx.lineTo(cx - w / 2 + 8 - bob, yy + 6.2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx + w / 2 - 4 + bob, yy + 3.5); ctx.lineTo(cx + w / 2 - 8 + bob, yy + 0.8); ctx.lineTo(cx + w / 2 - 8 + bob, yy + 6.2); ctx.fill();
      }
      this.rects.push({ x: cx - w / 2, y: yy - 3, w, h: lh });
    });
  }
}

/* shared backdrop for menus: a painted stage drifting slowly, dimmed, with a vignette. Returns the floor's y. */
function menuBack(ctx, id = 'latveria', a = 0.62) {
  const fy = STAGES.back(ctx, id); dim(ctx, a); STAGES.vignette(ctx); return fy;
}
function footer(ctx, s = 'UNOFFICIAL FAN GAME. NOT AFFILIATED WITH OR ENDORSED BY MARVEL OR DISNEY.') { txt(ctx, s, W / 2, H - 8, { c: '#9a8cb4', a: 'center', small: true }); }
function backBtn(ctx) {
  const r = { x: 5, y: 5, w: 42, h: 13 };
  box(ctx, r.x, r.y, r.w, r.h, 'rgba(30,20,54,0.9)', '#6a5a9e', 6);
  ctx.fillStyle = '#e8e0f0'; ctx.beginPath(); ctx.moveTo(r.x + 6, r.y + 6.5); ctx.lineTo(r.x + 9.5, r.y + 3.8); ctx.lineTo(r.x + 9.5, r.y + 9.2); ctx.fill();
  txt(ctx, 'BACK', r.x + 12, r.y + 4, { c: '#e8e0f0', small: true });
  return r;
}

/* ---------------- title ---------------- */
class TitleScene {
  constructor() { this.t = 0; this.line = ['cap', 'ironman', 'thor', 'hulk', 'spidey', 'panther', 'witch', 'marvel']; }
  enter() { SND.play('title'); INP.twoP = false; }
  update() {
    this.t += DT;
    const ev = INP.menu();
    if (this.t > 0.4 && (ev.ok || ev.start || INP.ptr.click || ev.back)) { SND.sfx('start'); Game.go(new MainMenu()); return; }
    if (this.t > 22) Flow.demo();
  }
  draw(ctx) {
    const t = this.t;
    const fy = menuBack(ctx, 'battleworld', 0.4);
    /* god rays and a green backlight, added before the figures so they stand dark against it */
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(240, 64);
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + t * 0.08; ctx.globalAlpha = 0.05 + 0.03 * Math.sin(t * 1.3 + i * 2); ctx.fillStyle = i % 2 ? '#3aff7a' : '#ffe27a'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 300, a, a + 0.07); ctx.fill(); }
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    GFX.dot(ctx, 240, fy - 34, 74, '#3aff7a', 0.3 + Math.sin(t * 3) * 0.06);
    ctx.restore();
    const g = lightOn();
    GFX.dot(g, 240, fy + 2, 40, '#3aff7a', 0.35);
    this.line.forEach((id, i) => {
      const left = i < 4, x = left ? 34 + i * 34 : 446 - (i - 4) * 34, d = CHAR[id], sc = d.build === 'big' ? 1.45 : 1.75;
      shadowAt(ctx, x, fy, 12);
      figure(ctx, d, 'idle', t * 1.6 + i * 0.7, x, fy, sc, left ? 1 : -1, { t });
    });
    shadowAt(ctx, 240, fy, 26, 0.7);
    figure(ctx, CHAR.doom, Math.floor(t / 4) % 2 ? 'power' : 'idle', t * 1.6, 240, fy, 2.6, 1, { t });
    lightOff(ctx);
    LOGO(ctx, 'AVENGERS', 240, 14, 3.2, 'silver');
    LOGO(ctx, 'DOOMSDAY', 240, 42 + Math.sin(t * 2) * 0.8, 5.2, 'doom');
    txt(ctx, 'AN UNOFFICIAL FAN GAME', W / 2, 87, { c: '#ffd23a', a: 'center', s: 1.15 });
    if (Math.floor(t * 2) % 2) txt(ctx, INP.touchMode ? 'TAP TO START' : 'PRESS START', W / 2, 104, { c: '#ffffff', a: 'center', s: 2 });
    footer(ctx);
  }
}

/* ---------------- main menu ---------------- */
const MODES = [
  { id: 'hero', label: 'HERO MODE', desc: 'PLAY AS A HERO AND SAVE THE WORLD WITH THE AVENGERS. SIX CHAPTERS.' },
  { id: 'versus', label: '1 VS 1', desc: 'ANYONE VS ANYONE, WITH REALISTIC POWER SCALING OR AN EVEN FIGHT. VS THE CPU OR A FRIEND.' },
  { id: 'incursion', label: 'INCURSION', desc: 'ONE HERO. A CABAL OF VILLAINS. A BOMB THAT ENDS TWO WORLDS. DEFUSE IT.' },
  { id: 'doom', label: 'DOOM MODE', desc: 'PLAY AS DOCTOR DOOM WITH HIS LATVERIAN WITCHES AND DOOMBOTS. CRUSH THE HEROES AND BECOME GOD EMPEROR DOOM.' },
  { id: 'sandbox', label: 'SANDBOX', desc: 'SPAWN ANYONE ON ANY SIDE, BEND GRAVITY AND TIME, TRY EVERY MOVE.' },
  { id: 'court', label: 'THE HOLLOW COURT', desc: 'NEW: AN ORIGINAL CAST. KEEP ONE LAMP LIT FOR SEVEN NIGHTS, AND PICK A GIFT EVERY MORNING.' },
  { id: 'controls', label: 'CONTROLS', desc: 'KEYBOARD, GAMEPAD AND TOUCH CONTROLS.' },
  { id: 'settings', label: 'SETTINGS', desc: 'SOUND, GRAPHICS, CAMERA, SCREEN SHAKE, FLASHES, FULL SCREEN AND SAVE DATA.' },
];
class MainMenu {
  constructor(i = 0) {
    this.m = new ListMenu(MODES.map(md => ({ label: md.label, ok: () => Flow.open(md.id) })), { w: 170 }); this.m.i = i; this.t = 0;
  }
  enter() { SND.play('title'); INP.twoP = false; }
  update() { this.t += DT; const ev = INP.menu(); if (ev.back) { SND.sfx('back'); Game.go(new TitleScene()); return; } this.m.update(ev); }
  draw(ctx) {
    const fy = menuBack(ctx, 'battleworld', 0.5), t = this.t;
    const L = [['cap', 'doom'], ['spidey', 'thanos'], ['strange', 'kang'], ['doom', 'cap'], ['hulk', 'ultron'], ['nightline', 'noctille'], ['widow', 'loki'], ['sentry', 'hela']][this.m.i];
    lightOn();
    L.forEach((id, j) => {
      const d = CHAR[id], sc = d.build === 'big' ? 2.3 : 2.8, x = j ? 418 : 62;
      shadowAt(ctx, x, fy, 22);
      figure(ctx, d, 'idle', t * 1.6 + j, x, fy, sc, j ? -1 : 1, { t });
    });
    lightOff(ctx);
    LOGO(ctx, 'AVENGERS', 240, 7, 1.9, 'silver'); LOGO(ctx, 'DOOMSDAY', 240, 23, 3, 'doom');
    box(ctx, W / 2 - 95, 54, 190, 108, 'rgba(16,10,32,0.86)', '#6a5aa8', 7);
    this.m.draw(ctx, W / 2, 61, { lh: 12.6 });
    const md = MODES[this.m.i];
    FONT.wrap(md.desc, 260, 1, true).forEach((l, k) => txt(ctx, l, W / 2, 168 + k * 8, { c: '#e0d8f0', a: 'center', small: true }));
    txt(ctx, INP.touchMode ? 'TAP A MODE TO PLAY' : '↑ ↓ CHOOSE   ENTER / J SELECT   ESC BACK', W / 2, 196, { c: '#a898c0', a: 'center', small: true });
    footer(ctx);
  }
}

/* ---------------- a list of options, then START ---------------- */
class SetupScene {
  constructor(title, items, onBack, note) { this.title = title; this.m = new ListMenu(items, { w: 264 }); this.onBack = onBack; this.note = note; }
  update() { const ev = INP.menu(); if (ev.back || (INP.ptr.click && hit(this.bk || {}))) { SND.sfx('back'); INP.ptr.click = false; this.onBack(); return; } this.m.update(ev); }
  draw(ctx) {
    menuBack(ctx, this.bg || 'latveria', 0.62); this.bk = backBtn(ctx);
    txt(ctx, this.title, W / 2, 20, { c: '#ffd23a', a: 'center', s: 2.6, sh: 'rgba(0,0,0,0.6)' });
    box(ctx, W / 2 - 138, 52, 276, this.m.items.length * 14 + 10, 'rgba(16,10,32,0.86)', '#6a5aa8', 7);
    this.m.draw(ctx, W / 2, 59, { lh: 14 });
    if (this.note) FONT.wrap(typeof this.note === 'function' ? this.note() : this.note, 340, 1, true).forEach((l, k) => txt(ctx, l, W / 2, 70 + this.m.items.length * 14 + k * 8, { c: '#e0d8f0', a: 'center', small: true }));
    footer(ctx, INP.touchMode ? 'TAP < > TO CHANGE   TAP START TO PLAY' : '↑ ↓ CHOOSE   ← → CHANGE   ENTER SELECT   ESC BACK');
  }
}

/* ---------------- character select ---------------- */
const PASSIVES = {
  regen: 'PASSIVE: HEALING FACTOR', rage: 'PASSIVE: THE ANGRIER, THE STRONGER', sense: 'PASSIVE: SPIDER-SENSE DODGES',
  kinetic: 'PASSIVE: ABSORBS HITS AS KINETIC ENERGY', field: 'PASSIVE: FORCE FIELD BLOCKS A HIT',
};
class CharSelect {
  constructor(o) {
    this.o = o; this.t = 0;
    /* heroes, then the original cast, then villains and minions, so each group sits together */
    const rank = id => { const c = CHAR[id]; return c.side === 'minion' ? 4 : c.orig ? (c.side === 'hero' ? 1 : 2) : c.side === 'hero' ? 0 : 3; };
    this.pool = o.pool.slice().sort((a, b) => rank(a) - rank(b)); this.pool.push('?');
    this.cols = Math.min(this.pool.length > 36 ? 15 : 12, this.pool.length);
    this.pk = o.two ? [{ i: 0, done: null }, { i: Math.min(this.pool.length - 2, 5), done: null }] : [{ i: Math.max(0, this.pool.indexOf(o.start || '')), done: null }];
    if (o.cpu2) this.cpu = { i: Math.max(0, this.pool.indexOf('doom')), done: null };
    this.stage = 0;
  }
  rows() { return Math.ceil(this.pool.length / this.cols); }
  cell(k) {
    const cs = this.cols > 12 ? 29 : this.rows() > 3 ? 26 : this.pool.length < 9 ? 38 : 30, gx = W / 2 - this.cols * cs / 2, r = Math.floor(k / this.cols), c = k % this.cols;
    const inRow = Math.min(this.cols, this.pool.length - r * this.cols), off = (this.cols - inRow) * cs / 2;
    return { x: gx + off + c * cs + 1, y: 23 + r * cs, w: cs - 2, h: cs - 2 };
  }
  pickId(k) { const id = this.pool[k]; if (id !== '?') return id; const ok = this.pool.filter(p => p !== '?' && unlocked(p)); return U.pick(ok); }
  active() { if (this.o.cpu2 && this.pk[0].done) return [this.cpu]; return this.pk; }
  move(p, ev) {
    const n = this.pool.length, c = this.cols;
    if (ev.left) p.i = (p.i - 1 + n) % n; if (ev.right) p.i = (p.i + 1) % n;
    if (ev.up || ev.down) {
      // rows are centred, so step to whichever cell in the next row is nearest on screen
      const r = Math.floor(p.i / c) + (ev.up ? -1 : 1), here = this.cell(p.i).x; let best = 1e9;
      for (let k = r * c, from = p.i; r >= 0 && k < Math.min(n, (r + 1) * c); k++) { const d = Math.abs(this.cell(k).x - here); if (d < best - 0.01) { best = d; from = k; p.i = from; } }
    }
    if (ev.left || ev.right || ev.up || ev.down) SND.sfx('move');
  }
  choose(p) {
    const id = this.pool[p.i];
    if (id !== '?' && !unlocked(id)) { SND.sfx('back'); return; }
    p.done = this.pickId(p.i); SND.sfx('select'); p.at = this.t;
    this.check();
  }
  check() {
    const all = this.o.cpu2 ? this.pk[0].done && this.cpu.done : this.pk.every(p => p.done);
    if (all && !this.leaving) { this.leaving = 0.45; this.ids = this.o.cpu2 ? [this.pk[0].done, this.cpu.done] : this.pk.map(p => p.done); }
  }
  update() {
    this.t += DT;
    if (this.leaving) { if ((this.leaving -= DT) <= 0) { this.leaving = 1e9; this.o.onDone(this.ids); } return; }
    const evs = this.o.two ? [INP.menu(0), INP.menu(1)] : [INP.menu()];
    if (INP.ptr.click && hit(this.bk || {})) { evs[0].back = true; INP.ptr.click = false; }
    if (this.o.two && INP.keyPressed('Escape')) evs[0].back = true;
    const act = this.active();
    evs.forEach((ev, j) => {
      const p = this.o.cpu2 && this.pk[0].done ? this.cpu : this.pk[j];
      if (!p) return;
      if (ev.back) {
        SND.sfx('back');
        if (this.o.cpu2 && p === this.cpu && !this.cpu.done) { this.pk[0].done = null; return; }
        if (p.done) { p.done = null; return; }
        if (j === 0) { this.o.onBack(); this.gone = true; }
        return;
      }
      if (p.done) return;
      this.move(p, ev);
      if (ev.ok) this.choose(p);
    });
    if (this.gone) return;
    const P = INP.ptr;
    for (let k = 0; k < this.pool.length; k++) {
      if (!hit(this.cell(k))) continue;
      const p = act.find(q => !q.done); if (!p) break;
      if (P.moved) p.i = k;
      if (P.click) { p.i = k; this.choose(p); }
    }
  }
  drawPreview(ctx, id, x, y, w, h, label, col, done, at) {
    box(ctx, x, y, w, h, 'rgba(14,9,28,0.88)', col, 7);
    txt(ctx, label + (done ? '  READY!' : ''), x + 7, y + 5, { c: col, small: true });
    if (id === '?') { txt(ctx, '?', x + w / 2, y + h / 2 - 18, { c: '#ffd23a', a: 'center', s: 5 }); txt(ctx, 'RANDOM', x + w / 2, y + h / 2 + 24, { c: '#ffffff', a: 'center', s: 1.4 }); return; }
    const d = CHAR[id], lock = !unlocked(id), wide = w > 300, big = d.build === 'big';
    const sc = (big ? 2.5 : 3.1) * (wide ? 1 : 0.82), fx = x + (wide ? 62 : 44), fy = y + h - 8;
    ctx.save(); GFX.rr(ctx, x + 2, y + 2, w - 4, h - 4, 6); ctx.clip();
    const sideCol = d.side === 'hero' ? '#2a4ab8' : d.side === 'villain' ? '#a8183a' : '#3a5a3a';
    const bg = ctx.createRadialGradient(fx, fy - 40, 4, fx, fy - 40, 90); bg.addColorStop(0, U.rgba(sideCol, 0.55)); bg.addColorStop(1, U.rgba(sideCol, 0));
    ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
    shadowAt(ctx, fx, fy, 20);
    const pop = done ? U.ease(Math.min(1, (this.t - (at || 0)) * 4)) : 0;
    if (lock) figure(ctx, d, 'idle', this.t * 1.6, fx, fy, sc, 1, { tint: '#05030a' });
    else figure(ctx, d, done ? 'victory' : 'idle', this.t * (done ? 2 : 1.6), fx, fy - pop * 2, sc, 1, { t: this.t });
    ctx.restore();
    const tx = x + (wide ? 124 : 84), tw = w - (tx - x) - 8;
    if (lock) { txt(ctx, '???', tx, y + 20, { c: '#ffffff', s: 2.4 }); FONT.wrap('BEAT DOOM MODE TO UNLOCK.', tw, 1, true).forEach((l, k) => txt(ctx, l, tx, y + 44 + k * 8, { c: '#e0d8f0', small: true })); return; }
    const T = TIERS[d.tier];
    const ns = FONT.width(d.name, 2.2, false, true) <= tw ? 2.2 : FONT.width(d.name, 1.6, false, true) <= tw ? 1.6 : 1.2;
    txt(ctx, d.name, tx, y + 15, { c: '#ffffff', s: ns, disp: true });
    txt(ctx, d.role, tx, y + 34, { c: d.side === 'hero' ? '#8fb8ff' : d.side === 'villain' ? '#ff9a9a' : '#9adfa8', small: true });
    const tl = 'TIER ' + d.tier + ' \u00b7 ' + T.name, tlw = FONT.width(tl, 1, true) + 10;
    ctx.fillStyle = U.rgba(T.col, 0.18); GFX.rr(ctx, tx, y + 42, tlw, 9, 4.5); ctx.fill(); ctx.strokeStyle = T.col; ctx.lineWidth = 0.5; GFX.rr(ctx, tx, y + 42, tlw, 9, 4.5); ctx.stroke();
    txt(ctx, tl, tx + 5, y + 44, { c: T.col, small: true });
    let yy = y + 55;
    if (wide) { FONT.wrap(d.blurb, tw, 1, true).slice(0, 2).forEach((l, k) => txt(ctx, l, tx, yy + k * 7.5, { c: '#ddd6ec', small: true })); yy += 17; }
    const bw = Math.min(wide ? 92 : 64, tw - 40);
    const st = [['HEALTH', d.hp / 250], ['POWER', d.dmg / 1.9], ['DEFENSE', (1.25 - d.def) / 0.7], ['SPEED', (d.spd - 88) / 60]];
    st.forEach(([n, v], k) => { const sx = wide && k >= 2 ? tx + bw + 48 : tx, sy = yy + (wide ? (k % 2) : k) * 8.5; txt(ctx, n, sx, sy, { c: '#b0a4c8', small: true }); HUD.bar(ctx, sx + 34, sy + 1, bw, 3.4, U.clamp(v, 0.06, 1), T.col, '#1c1430'); });
    yy += wide ? 20 : 36;
    [['SPECIAL', d.spc], ['POWER', d.pow], ['ULTIMATE', d.ult]].forEach(([n, m], k) => {
      if (!m) return;
      txt(ctx, n, tx, yy + k * 8, { c: '#b0a4c8', small: true });
      txt(ctx, m.name, tx + 36, yy + k * 8, { c: k === 2 ? '#ffd23a' : '#ffffff', small: true });
    });
    if (d.passive && PASSIVES[d.passive] && yy + 26 < y + h - 6) txt(ctx, PASSIVES[d.passive], tx, yy + 25, { c: '#5be38a', small: true });
  }
  draw(ctx) {
    menuBack(ctx, this.o.bg || 'nyc', 0.66); this.bk = backBtn(ctx);
    txt(ctx, this.o.title, W / 2, 6, { c: '#ffd23a', a: 'center', s: 1.5, disp: true });
    const cur = new Map();
    this.pk.forEach((p, j) => cur.set(p.i, j === 0 ? '#ffd23a' : '#4ab8ff'));
    if (this.cpu && this.pk[0].done) cur.set(this.cpu.i, '#d0d0dc');
    this.pool.forEach((id, k) => {
      const r = this.cell(k), side = id === '?' ? 'x' : CHAR[id].side, hl = cur.get(k);
      const c0 = side === 'villain' ? '#6a1428' : side === 'minion' ? '#2c3a30' : side === 'hero' ? '#1d3a8a' : '#3a2a5a', c1 = side === 'villain' ? '#24060e' : side === 'minion' ? '#101612' : side === 'hero' ? '#08102e' : '#140c24';
      ctx.fillStyle = OL; GFX.rr(ctx, r.x - 0.8, r.y - 0.8, r.w + 1.6, r.h + 1.6, 3.4); ctx.fill();
      const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h); g.addColorStop(0, c0); g.addColorStop(1, c1);
      ctx.fillStyle = g; GFX.rr(ctx, r.x, r.y, r.w, r.h, 2.8); ctx.fill();
      if (id === '?') { txt(ctx, '?', r.x + r.w / 2, r.y + r.h / 2 - 6.5, { c: '#ffd23a', a: 'center', s: 1.9 }); }
      else {
        const p = SPR.portrait(CHAR[id]);
        ctx.save(); GFX.rr(ctx, r.x, r.y, r.w, r.h, 2.8); ctx.clip(); ctx.imageSmoothingEnabled = true;
        ctx.drawImage(unlocked(id) ? p : SPR.tintImg(p, '#05030a'), 4, 2, 120, 120, r.x - 1, r.y, r.w + 2, r.w + 2);
        ctx.restore();
        HUD.tierPip(ctx, CHAR[id], r.x + r.w - 3, r.y + 3, 0.7);
      }
      ctx.strokeStyle = hl ? hl : id !== '?' && CHAR[id].orig ? 'rgba(255,206,130,0.75)' : 'rgba(150,130,200,0.35)'; ctx.lineWidth = hl ? 0.9 : 0.5; GFX.rr(ctx, r.x + 0.3, r.y + 0.3, r.w - 0.6, r.h - 0.6, 2.6); ctx.stroke();
    });
    const marks = [];
    this.pk.forEach((p, j) => marks.push([p.i, j === 0 ? '#ffd23a' : '#4ab8ff', 'P' + (j + 1), p.done]));
    if (this.cpu && this.pk[0].done) marks.push([this.cpu.i, '#d0d0dc', 'CPU', this.cpu.done]);
    lightOn();
    marks.forEach(([i, col, lbl, done], j) => {
      const r = this.cell(i), pulse = done ? 1 : 0.65 + Math.sin(this.t * 8) * 0.35;
      ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.globalAlpha = pulse; GFX.rr(ctx, r.x - 1.4 + j * 0.8, r.y - 1.4 + j * 0.8, r.w + 2.8 - j * 1.6, r.h + 2.8 - j * 1.6, 3.8); ctx.stroke(); ctx.globalAlpha = 1;
      MENU_G.strokeStyle = col; MENU_G.lineWidth = 2.6; MENU_G.globalAlpha = 0.7 * pulse; GFX.rr(MENU_G, r.x - 1.4, r.y - 1.4, r.w + 2.8, r.h + 2.8, 3.8); MENU_G.stroke(); MENU_G.globalAlpha = 1;
      const lw = FONT.width(lbl, 1, true) + 5;
      ctx.fillStyle = col; GFX.rr(ctx, r.x - 1, r.y + r.h - 5.5 - j * 0.5, lw, 7, 3); ctx.fill();
      txt(ctx, lbl, r.x + 1.5, r.y + r.h - 4.5 - j * 0.5, { c: OL, small: true, ol: null });
    });
    const y = this.cell(this.pool.length - 1).y + this.cell(0).h + 6, h = H - y - 6;
    const shown = this.o.cpu2 ? (this.pk[0].done ? [[this.cpu, 'CPU', '#d0d0dc'], [this.pk[0], 'P1', '#ffd23a']] : [[this.pk[0], 'P1', '#ffd23a']]) : this.pk.map((p, j) => [p, 'P' + (j + 1), j ? '#4ab8ff' : '#ffd23a']);
    if (shown.length === 1) this.drawPreview(ctx, shown[0][0].done || this.pool[shown[0][0].i], 36, y, 408, h, shown[0][1], shown[0][2], !!shown[0][0].done, shown[0][0].at);
    else shown.forEach(([p, l, c], j) => this.drawPreview(ctx, p.done || this.pool[p.i], j ? 243 : 21, y, 216, h, l, c, !!p.done, p.at));
    lightOff(ctx);
    if (this.o.cpu2 && this.pk[0].done && !this.cpu.done) txt(ctx, 'NOW PICK YOUR OPPONENT', W / 2, y - 1, { c: '#ffffff', a: 'center', small: true });
  }
}

/* ---------------- stage select ---------------- */
class StageSelect {
  constructor(onDone, onBack) { this.onDone = onDone; this.onBack = onBack; this.i = 0; this.list = STAGES.list.map(s => s.id).concat('?'); this.t = 0; }
  rect(k) { const c = k % 5, r = Math.floor(k / 5); return { x: 20 + c * 89 + (r ? 44 : 0), y: 58 + r * 84, w: 83, h: 47 }; }
  go(k) { const id = this.list[k] === '?' ? U.pick(STAGES.list).id : this.list[k]; SND.sfx('select'); this.onDone(id); }
  update() {
    this.t += DT; const ev = INP.menu(), n = this.list.length;
    if (ev.back || (INP.ptr.click && hit(this.bk || {}))) { SND.sfx('back'); this.onBack(); return; }
    if (ev.left) this.i = (this.i - 1 + n) % n; if (ev.right) this.i = (this.i + 1) % n;
    if (ev.up && this.i - 5 >= 0) this.i -= 5; if (ev.down && this.i < 5) this.i = Math.min(n - 1, this.i + 5);
    if (ev.left || ev.right || ev.up || ev.down) SND.sfx('move');
    if (ev.ok) return this.go(this.i);
    for (let k = 0; k < n; k++) if (hit(this.rect(k))) { if (INP.ptr.moved) this.i = k; if (INP.ptr.click) return this.go(k); }
  }
  draw(ctx) {
    const cur = this.list[this.i];
    menuBack(ctx, cur === '?' ? 'carrier' : cur, 0.6); this.bk = backBtn(ctx);
    txt(ctx, 'CHOOSE A STAGE', W / 2, 9, { c: '#ffd23a', a: 'center', s: 2.4 });
    const g = lightOn();
    this.list.forEach((id, k) => {
      const r0 = this.rect(k), sel = k === this.i, z = sel ? 1.06 : 1;
      const r = { x: r0.x + r0.w / 2 - r0.w * z / 2, y: r0.y + r0.h / 2 - r0.h * z / 2, w: r0.w * z, h: r0.h * z };
      ctx.fillStyle = OL; GFX.rr(ctx, r.x - 1, r.y - 1, r.w + 2, r.h + 2, 5); ctx.fill();
      ctx.save(); GFX.rr(ctx, r.x, r.y, r.w, r.h, 4.4); ctx.clip();
      if (id === '?') {
        const gg = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h); gg.addColorStop(0, '#2a1a5a'); gg.addColorStop(0.5, '#6a2a7a'); gg.addColorStop(1, '#1a3a6a');
        ctx.fillStyle = gg; ctx.fillRect(r.x, r.y, r.w, r.h);
        txt(ctx, '?', r.x + r.w / 2, r.y + r.h / 2 - 11, { c: '#ffd23a', a: 'center', s: 3.2 });
      } else {
        ctx.imageSmoothingEnabled = true; ctx.drawImage(STAGES.flat(id), r.x, r.y, r.w, r.h);
        if (!sel) { ctx.fillStyle = 'rgba(8,5,16,0.35)'; ctx.fillRect(r.x, r.y, r.w, r.h); }
      }
      const sh = ctx.createLinearGradient(0, r.y, 0, r.y + r.h); sh.addColorStop(0, 'rgba(255,255,255,0.18)'); sh.addColorStop(0.3, 'rgba(255,255,255,0)'); ctx.fillStyle = sh; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      ctx.strokeStyle = sel ? '#ffd23a' : 'rgba(160,140,210,0.5)'; ctx.lineWidth = sel ? 1.2 : 0.6; GFX.rr(ctx, r.x, r.y, r.w, r.h, 4.4); ctx.stroke();
      if (sel) { g.strokeStyle = '#ffb83a'; g.lineWidth = 3; g.globalAlpha = 0.6 + Math.sin(this.t * 6) * 0.2; GFX.rr(g, r.x, r.y, r.w, r.h, 4.4); g.stroke(); g.globalAlpha = 1; }
      txt(ctx, id === '?' ? 'RANDOM' : STAGES[id].name, r0.x + r0.w / 2, r0.y + r0.h + 6, { c: sel ? '#ffd23a' : '#ece6f6', a: 'center', s: sel ? 1.15 : 1 });
    });
    lightOff(ctx);
    footer(ctx, INP.touchMode ? 'TAP A STAGE' : '← → ↑ ↓ CHOOSE   ENTER SELECT   ESC BACK');
  }
}

/* ---------------- story dialogue ---------------- */
class StoryScene {
  constructor(lines, stage, onDone, hero) { this.lines = lines; this.stage = stage; this.onDone = onDone; this.hero = hero; this.k = 0; this.c = 0; this.t = 0; this.lt = 0; }
  enter() { SND.play(STAGES[this.stage].music); }
  update() {
    this.t += DT; this.lt += DT; const ev = INP.menu();
    const line = this.lines[this.k]; if (!line) return;
    this.c = Math.min(line[1].length, this.c + DT * 55);
    if (ev.start && !ev.ok) { this.onDone(); return; }
    if (ev.back) { SND.sfx('back'); this.onDone(); return; }
    if (ev.ok || INP.ptr.click) {
      if (this.c < line[1].length) this.c = line[1].length;
      else { this.k++; this.c = 0; this.lt = 0; SND.sfx('move'); if (this.k >= this.lines.length) this.onDone(); }
    }
  }
  draw(ctx) {
    const fy = menuBack(ctx, this.stage, 0.3);
    const line = this.lines[Math.min(this.k, this.lines.length - 1)];
    const id = line[0] === '@' ? this.hero : line[0], d = CHAR[id];
    const left = d.side === 'hero', slide = U.ease(Math.min(1, this.lt * 4));
    const sc = d.build === 'big' ? 2.9 : 3.6, x = (left ? 104 : 376) + (1 - slide) * (left ? -40 : 40);
    lightOn();
    shadowAt(ctx, x, fy, 28, 0.7 * slide);
    ctx.globalAlpha = slide; figure(ctx, d, 'idle', this.t * 1.6, x, fy, sc, left ? 1 : -1, { t: this.t }); ctx.globalAlpha = 1;
    lightOff(ctx);
    const edge = left ? '#5a7aff' : '#3aff7a';
    box(ctx, 14, 190, W - 28, 68, 'rgba(10,6,22,0.92)', edge, 8);
    HUD.portrait(ctx, { def: d, team: left ? 1 : 2 }, 22, 198, 2.6);
    txt(ctx, d.name, 78, 197, { c: left ? '#a8c4ff' : '#8affb4', s: 1.6, disp: true });
    const shown = line[1].slice(0, Math.floor(this.c));
    FONT.wrap(shown, W - 112, 1.05, false).forEach((l, k) => txt(ctx, l, 78, 213 + k * 10.5, { c: '#ffffff', s: 1.05 }));
    if (this.c >= line[1].length) { const bob = Math.sin(this.t * 6) * 1.2; ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.moveTo(W - 30, 247 + bob); ctx.lineTo(W - 22, 247 + bob); ctx.lineTo(W - 26, 252 + bob); ctx.fill(); }
    txt(ctx, (this.k + 1) + ' / ' + this.lines.length + (INP.touchMode ? '   TAP TO CONTINUE' : '   ENTER NEXT   ESC SKIP'), W - 20, 180, { c: '#e0d8f0', a: 'right', small: true });
  }
}

/* ---------------- controls ---------------- */
class ControlsScene {
  constructor(back) { this.back = back; }
  update() { const ev = INP.menu(); if (ev.back || ev.ok || INP.ptr.click) { SND.sfx('back'); this.back(); } }
  draw(ctx) {
    menuBack(ctx, 'carrier', 0.72);
    txt(ctx, 'CONTROLS', W / 2, 8, { c: '#ffd23a', a: 'center', s: 2.4 });
    box(ctx, 10, 27, W - 20, 116, 'rgba(14,9,28,0.86)', '#6a5aa8', 7);
    const rows = [
      ['', 'ONE PLAYER', 'P1 (2 PLAYERS)', 'P2 (2 PLAYERS)', 'GAMEPAD'],
      ['MOVE', 'ARROWS / A D', 'A D', '← →', 'STICK / D-PAD'],
      ['JUMP', '↑ W SPACE', 'W', '↑', 'A'],
      ['GUARD', '↓ / S (HOLD)', 'S', '↓', 'LB / LT'],
      ['ATTACK', 'J OR Z', 'F', 'J / NUM 1', 'X'],
      ['SPECIAL', 'K OR X', 'G', 'K / NUM 2', 'Y'],
      ['POWER', 'L OR C', 'H', 'L / NUM 3', 'B'],
      ['ULTIMATE', 'I OR V', 'R OR T', 'I / NUM 0', 'RB / RT'],
      ['PAUSE', 'ESC OR P', 'ESC', 'ESC', 'START'],
    ];
    const xs = [20, 90, 192, 280, 370];
    rows.forEach((r, k) => {
      if (k && k % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fillRect(14, 30 + k * 12, W - 28, 12); }
      r.forEach((c, j) => txt(ctx, c, xs[j], 33 + k * 12, { c: k === 0 ? '#ffd23a' : j === 0 ? '#9fc0ff' : '#ffffff', small: true }));
    });
    const tips = ['TAP ATTACK FOR A COMBO. FLYERS HOLD JUMP IN THE AIR TO FLY.', 'GUARD + LEFT OR RIGHT TO ROLL. DOWN + JUMP DROPS THROUGH A PLATFORM.',
      'THE ULTIMATE NEEDS A FULL POWER BAR: HIT AND GET HIT TO FILL IT.', 'TOUCH: LEFT STICK MOVES (DOWN GUARDS), BUTTONS ON THE RIGHT.', 'MUSIC ON AND OFF: M.  FULL SCREEN: F11 OR SETTINGS.'];
    tips.forEach((l, k) => txt(ctx, l, W / 2, 152 + k * 10, { c: '#e0d8f0', a: 'center', small: true }));
    txt(ctx, 'PRESS ANY BUTTON', W / 2, 214, { c: '#ffd23a', a: 'center' });
    footer(ctx);
  }
}

/* ---------------- settings ---------------- */
class SettingsScene {
  constructor(back) {
    const v = SND.vol, S = Game.settings, save = () => Game.save(), GQ = ['high', 'medium', 'low'];
    const tog = k => () => { S[k] = S[k] === false; save(); };
    const cyc = (k, list) => d => { S[k] = list[(list.indexOf(S[k]) + (d < 0 ? list.length - 1 : 1)) % list.length]; save(); };
    const slide = (k, lo, hi, step) => d => { S[k] = U.clamp(Math.round(((+S[k] || 0) + d * step) * 100) / 100, lo, hi); save(); };
    const pct = x => Math.round(x * 100) + '%', on = x => (x === false ? 'OFF' : 'ON');
    this.back = back; this.confirm = 0; this.tab = 0; this.focus = 'list';
    this.tabs = [
      { name: 'AUDIO', items: [
        { label: 'MUSIC', val: () => v.music, lr: d => { v.music = U.clamp(Math.round(v.music * 10 + d) / 10, 0, 1); SND.save(); }, note: 'MUSIC VOLUME.' },
        { label: 'SOUND FX', val: () => v.sfx, lr: d => { v.sfx = U.clamp(Math.round(v.sfx * 10 + d) / 10, 0, 1); SND.save(); SND.sfx('hit'); }, note: 'PUNCHES, BLASTS, THUNDER AND MENU SOUNDS.' },
        { label: () => 'MUTE ALL: ' + (v.mute ? 'ON' : 'OFF'), lr: () => SND.toggleMute(), ok: () => SND.toggleMute(), note: 'M MUTES OR UNMUTES AT ANY TIME.' },
      ] },
      { name: 'VIDEO', items: [
        { label: () => 'QUALITY: ' + S.gfx.toUpperCase() + (Game.autoQuality ? '  (NOW ' + Game.autoQuality.toUpperCase() + ')' : ''), lr: d => Game.setGfx(GQ[(GQ.indexOf(S.gfx) + (d > 0 ? 1 : 2)) % 3]), ok: () => Game.setGfx(GQ[(GQ.indexOf(S.gfx) + 1) % 3]), note: 'RESOLUTION AND BLOOM. HIGH IS SHARPEST; LOW RUNS ON ANYTHING.' },
        { label: () => 'AUTO QUALITY: ' + on(S.autoGfx), lr: tog('autoGfx'), ok: tog('autoGfx'), note: 'STEP THE QUALITY DOWN BY ITSELF IF THE GAME STARTS TO STUTTER.' },
        { label: 'GLOW', val: () => S.glow / 1.5, lr: slide('glow', 0, 1.5, 0.25), note: () => 'HOW BRIGHTLY ENERGY, EYES AND EXPLOSIONS GLOW: ' + pct(S.glow) + '.' },
        { label: () => 'PARTICLES: ' + S.fx.toUpperCase(), lr: cyc('fx', ['high', 'medium', 'low']), ok: cyc('fx', ['high', 'medium', 'low']), note: 'SPARKS, EMBERS, SMOKE AND DUST.' },
        { label: 'SCREEN SHAKE', val: () => S.shake / 1.5, lr: slide('shake', 0, 1.5, 0.25), note: () => 'SHAKE STRENGTH: ' + pct(S.shake) + (S.shake ? '' : ' (OFF)') + '.' },
        { label: () => 'FLASHES: ' + (S.flash !== false ? 'FULL' : 'REDUCED'), lr: tog('flash'), ok: tog('flash'), note: 'REDUCED SOFTENS SCREEN FLASHES AND SKIPS THE KNOCKOUT IMPACT FRAMES.' },
        { label: () => 'CAMERA: ' + (S.zoom !== false ? 'DYNAMIC ZOOM' : 'FIXED'), lr: tog('zoom'), ok: tog('zoom'), note: 'DYNAMIC ZOOM FOLLOWS THE FIGHT; FIXED SHOWS THE WHOLE STAGE.' },
        { label: () => 'SHOW FPS: ' + on(S.fps === true), lr: () => { S.fps = !S.fps; save(); }, ok: () => { S.fps = !S.fps; save(); }, note: 'FRAME RATE AND RESOLUTION IN THE CORNER.' },
        { label: 'FULL SCREEN', ok: () => Game.fullscreen(), note: 'OR PRESS F11.' },
      ] },
      { name: 'GAMEPLAY', items: [
        { label: () => 'ULTIMATE CUT-INS: ' + S.cutin.toUpperCase(), lr: cyc('cutin', ['full', 'short', 'off']), ok: cyc('cutin', ['full', 'short', 'off']), note: 'THE FREEZE-FRAME BANNER WHEN SOMEONE UNLEASHES AN ULTIMATE.' },
        { label: () => 'KNOCKOUT IMPACT FRAMES: ' + on(S.impact), lr: tog('impact'), ok: tog('impact'), note: 'THE BLACK-AND-WHITE SPLASH WHEN A FIGHTER IS KNOCKED OUT.' },
        { label: () => 'DAMAGE NUMBERS: ' + on(S.nums), lr: tog('nums'), ok: tog('nums'), note: 'NUMBERS THAT POP OUT OF EVERY HIT.' },
        { label: () => 'HEALTH OVER HEADS: ' + on(S.tags), lr: tog('tags'), ok: tog('tags'), note: 'SMALL HEALTH BARS ABOVE ALLIES, MINIONS AND CPU FIGHTERS.' },
        { label: () => 'BATTLE SPEED: ' + ({ 0.85: 'SLOW', 1: 'NORMAL', 1.15: 'FAST', 1.3: 'TURBO' }[S.speed] || 'NORMAL'), lr: d => { const L = [0.85, 1, 1.15, 1.3]; S.speed = L[U.clamp(L.indexOf(S.speed) + d, 0, L.length - 1)] || 1; save(); }, note: 'HOW FAST EVERY FIGHT RUNS.' },
        { label: 'CONTROLS', ok: () => Game.go(new ControlsScene(() => Game.go(new SettingsScene(back)))), note: 'KEYBOARD, GAMEPAD AND TOUCH CONTROLS.' },
      ] },
      { name: 'DATA', items: [
        { label: () => this.confirm === 1 ? 'PRESS AGAIN TO ERASE PROGRESS' : 'ERASE PROGRESS', ok: () => { if (this.confirm === 1) { Store.set('hero', 0); Store.set('doom', 0); Store.set('unlocks', {}); Store.set('incBest', 0); this.confirm = 0; SND.sfx('ko'); Game.toast('PROGRESS ERASED'); } else this.confirm = 1; }, note: 'CHAPTERS, DOOM MODE STAGES, UNLOCKS AND BEST TIMES.' },
        { label: () => this.confirm === 2 ? 'PRESS AGAIN TO RESET SETTINGS' : 'RESET SETTINGS', ok: () => { if (this.confirm === 2) { Game.resetSettings(); this.confirm = 0; SND.sfx('select'); Game.toast('SETTINGS RESET'); } else this.confirm = 2; }, note: 'EVERY OPTION BACK TO ITS DEFAULT. VOLUME STAYS.' },
      ] },
    ];
    this.menus = this.tabs.map(t => new ListMenu(t.items.concat([{ label: 'BACK', ok: () => this.back(), note: '' }]), { w: 272 }));
  }
  get m() { return this.menus[this.tab]; }
  setTab(i) { if (i === this.tab) return; this.tab = (i + this.tabs.length) % this.tabs.length; this.confirm = 0; SND.sfx('move'); }
  update() {
    const ev = INP.menu();
    if (ev.back) { SND.sfx('back'); this.back(); return; }
    if (INP.keyPressed('KeyQ') || INP.keyPressed('PageUp')) this.setTab(this.tab - 1);
    if (INP.keyPressed('KeyE') || INP.keyPressed('PageDown')) this.setTab(this.tab + 1);
    const P = INP.ptr;
    if (P.click) for (let k = 0; k < (this.tabRects || []).length; k++) if (hit(this.tabRects[k])) { P.click = false; this.setTab(k); this.focus = 'list'; return; }
    if (this.focus === 'tabs') {
      if (ev.left) this.setTab(this.tab - 1);
      if (ev.right) this.setTab(this.tab + 1);
      if (ev.down || ev.ok) { this.focus = 'list'; this.m.i = 0; SND.sfx('move'); }
      if (ev.up) { this.focus = 'list'; this.m.i = this.m.items.length - 1; SND.sfx('move'); }
      return;
    }
    if (ev.up && this.m.i === 0) { this.focus = 'tabs'; SND.sfx('move'); return; }
    const i = this.m.i; this.m.update(ev); if (this.m.i !== i) this.confirm = 0;
  }
  draw(ctx) {
    menuBack(ctx, 'asgard', 0.62);
    txt(ctx, 'SETTINGS', W / 2, 9, { c: '#ffd23a', a: 'center', s: 2.4 });
    /* tabs */
    const tw = 66, x0 = W / 2 - tw * this.tabs.length / 2, ty = 33, now = performance.now() / 1000;
    this.tabRects = [];
    this.tabs.forEach((t, k) => {
      const x = x0 + k * tw, sel = k === this.tab, foc = sel && this.focus === 'tabs';
      GFX.rr(ctx, x + 2, ty, tw - 4, 13, 4);
      if (sel) { const g = ctx.createLinearGradient(0, ty, 0, ty + 13); g.addColorStop(0, '#ffe27a'); g.addColorStop(1, '#d8901c'); ctx.fillStyle = g; }
      else ctx.fillStyle = 'rgba(30,20,56,0.88)';
      ctx.fill(); ctx.lineWidth = foc ? 1 : 0.5; ctx.strokeStyle = foc ? 'rgba(255,255,255,' + (0.6 + Math.sin(now * 6) * 0.3) + ')' : sel ? '#fff3b0' : '#6a5aa8'; ctx.stroke();
      txt(ctx, t.name, x + tw / 2, ty + 3, { c: sel ? '#2a1404' : '#cfc4e8', a: 'center', ol: sel ? 'rgba(255,246,214,0.55)' : OL });
      this.tabRects.push({ x: x + 2, y: ty, w: tw - 4, h: 13 });
    });
    const n = this.m.items.length, lh = 14, top = 54;
    box(ctx, W / 2 - 142, top - 6, 284, n * lh + 10, 'rgba(14,9,28,0.86)', '#6a5aa8', 7);
    if (this.focus === 'tabs') { const i = this.m.i; this.m.i = -1; this.m.draw(ctx, W / 2, top, { lh }); this.m.i = i; }
    else this.m.draw(ctx, W / 2, top, { lh });
    const it = this.m.items[this.m.i], note = this.focus === 'tabs' ? 'LEFT AND RIGHT CHANGE THE TAB. Q AND E WORK FROM ANYWHERE.' : it && (typeof it.note === 'function' ? it.note() : it.note);
    const ny = Math.max(top + n * lh + 10, 186);
    if (note) txt(ctx, note, W / 2, ny, { c: '#9fd0ff', a: 'center', small: true });
    if (this.tab === 3) {
      const u = Store.get('unlocks', {});
      txt(ctx, 'HERO MODE: ' + Store.get('hero', 0) + '/' + CHAPTERS.length + ' CHAPTERS   DOOM MODE: ' + Store.get('doom', 0) + '/' + DOOM_STAGES.length + '   GOD EMPEROR DOOM: ' + (u.ged ? 'UNLOCKED' : 'LOCKED'), W / 2, ny + 12, { c: '#e0d8f0', a: 'center', small: true });
      const best = Store.get('incBest', 0); if (best) txt(ctx, 'BEST INCURSION: ' + best + ' SECONDS TO SPARE', W / 2, ny + 21, { c: '#e0d8f0', a: 'center', small: true });
    }
    txt(ctx, 'Q / E  CHANGE TAB    ARROWS  ADJUST    ESC  BACK', W / 2, H - 20, { c: '#8a7aa8', a: 'center', small: true });
    footer(ctx);
  }
}
