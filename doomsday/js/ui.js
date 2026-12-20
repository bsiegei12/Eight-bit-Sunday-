/* ui.js — menus drawn on the game canvas: a list widget, the title screen, main menu, mode setup, character select,
   stage select, story dialogue, controls and settings. Everything works with keys, gamepads, mouse and touch. */
'use strict';

const OL = '#120c1c';
function txt(ctx, s, x, y, o = {}) { return FONT.draw(ctx, s, x, y, Object.assign({ ol: OL }, o)); }
function dim(ctx, a = 0.6) { ctx.fillStyle = 'rgba(10,6,20,' + a + ')'; ctx.fillRect(0, 0, W, H); }
function box(ctx, x, y, w, h, fill = '#1a1230', edge = '#4a3a6e') { ctx.fillStyle = OL; ctx.fillRect(x - 1, y - 1, w + 2, h + 2); ctx.fillStyle = edge; ctx.fillRect(x, y, w, h); ctx.fillStyle = fill; ctx.fillRect(x + 1, y + 1, w - 2, h - 2); }
function hit(r) { const p = INP.ptr; return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h; }

/* the game logo: banded metal letters with a dark outline, cached */
const LOGO = (() => {
  const c = {};
  return (str, s, cols) => {
    const k = str + s + cols.join();
    if (c[k]) return c[k];
    const w = FONT.width(str, s) + s * 4, h = 7 * s + s * 4, cv = U.canvas(w, h), x = cv.getContext('2d');
    const t = U.canvas(w, h), tx = t.getContext('2d');
    FONT.draw(tx, str, s * 2, s * 2, { c: '#ffffff', s });
    tx.globalCompositeOperation = 'source-atop';
    cols.forEach((col, i) => { tx.fillStyle = col; tx.fillRect(0, s * 2 + Math.floor(i * 7 * s / cols.length), w, Math.ceil(7 * s / cols.length)); });
    for (const [dx, dy] of [[-s, 0], [s, 0], [0, -s], [0, s], [s, s], [-s, s], [s, -s], [-s, -s], [s, s * 2], [0, s * 2]]) { x.drawImage(SPR.white(t, OL), dx, dy); }
    x.drawImage(t, 0, 0);
    return (c[k] = cv);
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
    const lh = o.lh || 13, w = this.o.w || 200;
    this.rects = [];
    this.items.forEach((it, k) => {
      const label = typeof it.label === 'function' ? it.label() : it.label, sel = k === this.i, yy = y + k * lh;
      if (sel) { ctx.fillStyle = 'rgba(255,210,58,0.16)'; ctx.fillRect(cx - w / 2, yy - 3, w, lh - 1); ctx.fillStyle = '#ffd23a'; ctx.fillRect(cx - w / 2, yy - 3, 2, lh - 1); }
      const off = ListMenu.off(it);
      txt(ctx, label, cx, yy, { c: off ? '#6a5a7a' : sel ? '#ffd23a' : '#e8e0f0', a: 'center' });
      if (sel && it.lr && !off) { txt(ctx, '<', cx - w / 2 + 6, yy, { c: '#ffd23a' }); txt(ctx, '>', cx + w / 2 - 11, yy, { c: '#ffd23a' }); }
      this.rects.push({ x: cx - w / 2, y: yy - 3, w, h: lh });
    });
  }
}

/* a stepped pixel glow rising from (x, y) */
function glow(ctx, x, y, w, h, rgb, a) {
  for (let i = 0; i < 4; i++) { ctx.fillStyle = 'rgba(' + rgb + ',' + a + ')'; const ww = w + i * 14, hh = h - i * 14; ctx.fillRect(Math.round(x - ww / 2), y - hh, ww, hh); }
}
/* shared backdrop for menus: a dimmed arena with drifting stars */
function menuBack(ctx, id = 'latveria', a = 0.62) {
  ctx.drawImage(STAGES.bg(id), 0, 0); STAGES[id].anim(ctx, STAGES[id], performance.now() / 1000); dim(ctx, a);
}
function footer(ctx, s = 'UNOFFICIAL FAN GAME. NOT AFFILIATED WITH OR ENDORSED BY MARVEL OR DISNEY.') { txt(ctx, s, W / 2, H - 8, { c: '#8a7aa0', a: 'center', small: true }); }
function backBtn(ctx) { const r = { x: 4, y: 4, w: 40, h: 12 }; box(ctx, r.x, r.y, r.w, r.h, '#241a3a'); txt(ctx, '< BACK', r.x + 4, r.y + 3, { c: '#e8e0f0', small: true }); return r; }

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
    ctx.drawImage(STAGES.bg('battleworld'), 0, 0); dim(ctx, 0.45);
    if (Math.floor(t * 0.8) % 5 === 4 && (t * 10) % 8 < 1) { ctx.fillStyle = 'rgba(58,255,122,0.18)'; ctx.fillRect(0, 0, W, H); }
    const a = LOGO('AVENGERS', 3, ['#ffffff', '#dfe8ff', '#b8c8f0', '#8aa0d8', '#6a80c0']);
    const d = LOGO('DOOMSDAY', 5, ['#eaffef', '#9dffb8', '#3aff7a', '#1fc85a', '#12873a']);
    ctx.drawImage(a, Math.round(W / 2 - a.width / 2), 12);
    ctx.drawImage(d, Math.round(W / 2 - d.width / 2), 38 + Math.round(Math.sin(t * 2)));
    txt(ctx, 'AN 8-BIT FAN GAME', W / 2, 97, { c: '#ffd23a', a: 'center' });
    this.line.forEach((id, i) => {
      const img = SPR.get(CHAR[id], 'idle', Math.floor(t * 2.5 + i)), an = SPR.anchor(CHAR[id]);
      const x = i < 4 ? 40 + i * 32 : 344 + (i - 4) * 32;
      ctx.save(); ctx.translate(x, 236); if (i > 3) ctx.scale(-1, 1); ctx.drawImage(img, -an.ox, -an.oy); ctx.restore();
    });
    const dimg = SPR.get(CHAR.doom, Math.floor(t / 4) % 2 ? 'power' : 'idle', Math.floor(t * 2.5)), da = SPR.anchor(CHAR.doom);
    glow(ctx, 240, 236, 34, 100, '58,255,122', 0.07 + Math.sin(t * 3) * 0.02);
    ctx.drawImage(dimg, 240 - da.ox * 2, 236 - da.oy * 2, dimg.width * 2, dimg.height * 2);
    if (Math.floor(t * 2) % 2) txt(ctx, INP.touchMode ? 'TAP TO START' : 'PRESS START', W / 2, 114, { c: '#ffffff', a: 'center', s: 2 });
    footer(ctx);
  }
}

/* ---------------- main menu ---------------- */
const MODES = [
  { id: 'hero', label: 'HERO MODE', desc: 'PLAY AS A HERO AND SAVE THE WORLD WITH THE AVENGERS. SIX CHAPTERS.' },
  { id: 'versus', label: '1 VS 1', desc: 'ANYONE VS ANYONE. FIGHT THE CPU OR A FRIEND ON ONE KEYBOARD OR TWO PADS.' },
  { id: 'incursion', label: 'INCURSION', desc: 'ONE HERO. A CABAL OF VILLAINS. A BOMB THAT ENDS TWO WORLDS. DEFUSE IT.' },
  { id: 'doom', label: 'DOOM MODE', desc: 'PLAY AS DOCTOR DOOM. CRUSH EARTH\'S HEROES AND BECOME GOD EMPEROR DOOM.' },
  { id: 'sandbox', label: 'SANDBOX', desc: 'SPAWN ANYONE ON ANY SIDE, BEND GRAVITY AND TIME, TRY EVERY MOVE.' },
  { id: 'controls', label: 'CONTROLS', desc: 'KEYBOARD, GAMEPAD AND TOUCH CONTROLS.' },
  { id: 'settings', label: 'SETTINGS', desc: 'SOUND, SCREEN SHAKE, FULL SCREEN AND SAVE DATA.' },
];
class MainMenu {
  constructor(i = 0) {
    this.m = new ListMenu(MODES.map(md => ({ label: md.label, ok: () => Flow.open(md.id) })), { w: 170 }); this.m.i = i; this.t = 0;
  }
  enter() { SND.play('title'); INP.twoP = false; }
  update() { this.t += DT; const ev = INP.menu(); if (ev.back) { SND.sfx('back'); Game.go(new TitleScene()); return; } this.m.update(ev); }
  draw(ctx) {
    menuBack(ctx, 'battleworld', 0.55);
    const a = LOGO('AVENGERS', 2, ['#ffffff', '#b8c8f0', '#6a80c0']), d = LOGO('DOOMSDAY', 3, ['#eaffef', '#3aff7a', '#12873a']);
    ctx.drawImage(a, Math.round(W / 2 - a.width / 2), 8); ctx.drawImage(d, Math.round(W / 2 - d.width / 2), 25);
    box(ctx, W / 2 - 95, 60, 190, 102, 'rgba(20,12,36,0.85)', '#4a3a6e');
    this.m.draw(ctx, W / 2, 68, { lh: 13 });
    const md = MODES[this.m.i];
    FONT.wrap(md.desc, 250, 1, true).forEach((l, k) => txt(ctx, l, W / 2, 170 + k * 8, { c: '#d8d0e8', a: 'center', small: true }));
    const L = [['cap', 'doom'], ['spidey', 'thanos'], ['strange', 'kang'], ['doom', 'cap'], ['hulk', 'ultron'], ['widow', 'loki'], ['thor', 'hela']][this.m.i];
    L.forEach((id, j) => {
      const d = CHAR[id], img = SPR.get(d, 'idle', Math.floor(this.t * 2.5 + j)), an = SPR.anchor(d), sc = 2;
      ctx.save(); ctx.translate(j ? 420 : 60, 236); ctx.scale(j ? -sc : sc, sc); ctx.drawImage(img, -an.ox, -an.oy); ctx.restore();
    });
    txt(ctx, INP.touchMode ? 'TAP A MODE TO PLAY' : '↑ ↓ CHOOSE   ENTER / J SELECT   ESC BACK', W / 2, 192, { c: '#9a8ab0', a: 'center', small: true });
    footer(ctx);
  }
}

/* ---------------- a list of options, then START ---------------- */
class SetupScene {
  constructor(title, items, onBack, note) { this.title = title; this.m = new ListMenu(items, { w: 264 }); this.onBack = onBack; this.note = note; }
  update() { const ev = INP.menu(); if (ev.back || (INP.ptr.click && hit(this.bk || {}))) { SND.sfx('back'); INP.ptr.click = false; this.onBack(); return; } this.m.update(ev); }
  draw(ctx) {
    menuBack(ctx, this.bg || 'latveria', 0.66); this.bk = backBtn(ctx);
    txt(ctx, this.title, W / 2, 24, { c: '#ffd23a', a: 'center', s: 2 });
    box(ctx, W / 2 - 137, 54, 274, this.m.items.length * 14 + 10, 'rgba(20,12,36,0.85)');
    this.m.draw(ctx, W / 2, 61, { lh: 14 });
    if (this.note) FONT.wrap(typeof this.note === 'function' ? this.note() : this.note, 340, 1, true).forEach((l, k) => txt(ctx, l, W / 2, 70 + this.m.items.length * 14 + k * 8, { c: '#d8d0e8', a: 'center', small: true }));
    footer(ctx, INP.touchMode ? 'TAP < > TO CHANGE   TAP START TO PLAY' : '↑ ↓ CHOOSE   ← → CHANGE   ENTER SELECT   ESC BACK');
  }
}

/* ---------------- character select ---------------- */
class CharSelect {
  constructor(o) {
    this.o = o; this.t = 0;
    this.pool = o.pool.slice(); this.pool.push('?');
    this.cols = Math.min(10, this.pool.length);
    this.pk = o.two ? [{ i: 0, done: null }, { i: Math.min(this.pool.length - 2, 5), done: null }] : [{ i: Math.max(0, this.pool.indexOf(o.start || '')), done: null }];
    if (o.cpu2) this.cpu = { i: Math.min(this.pool.length - 2, 18), done: null };
    this.stage = 0;
  }
  cell(k) { const cs = 34, gx = Math.round(W / 2 - this.cols * cs / 2), r = Math.floor(k / this.cols), c = k % this.cols; return { x: gx + c * cs, y: 24 + r * cs, w: 32, h: 32 }; }
  pickId(k) { const id = this.pool[k]; if (id !== '?') return id; const ok = this.pool.filter(p => p !== '?' && unlocked(p)); return U.pick(ok); }
  active() { if (this.o.cpu2 && this.pk[0].done) return [this.cpu]; return this.pk; }
  move(p, ev) {
    const n = this.pool.length, c = this.cols;
    if (ev.left) p.i = (p.i - 1 + n) % n; if (ev.right) p.i = (p.i + 1) % n;
    if (ev.up) p.i = p.i - c >= 0 ? p.i - c : p.i; if (ev.down) p.i = p.i + c < n ? p.i + c : p.i;
    if (ev.left || ev.right || ev.up || ev.down) SND.sfx('move');
  }
  choose(p) {
    const id = this.pool[p.i];
    if (id !== '?' && !unlocked(id)) { SND.sfx('back'); return; }
    p.done = this.pickId(p.i); SND.sfx('select');
    this.check();
  }
  check() {
    const all = this.o.cpu2 ? this.pk[0].done && this.cpu.done : this.pk.every(p => p.done);
    if (all && !this.leaving) { this.leaving = 0.3; this.ids = this.o.cpu2 ? [this.pk[0].done, this.cpu.done] : this.pk.map(p => p.done); }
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
  drawPreview(ctx, id, x, y, w, label, col, done) {
    box(ctx, x, y, w, 118, 'rgba(20,12,36,0.88)', col);
    txt(ctx, label + (done ? '  READY!' : ''), x + 5, y + 4, { c: col, small: true });
    if (id === '?') { txt(ctx, 'RANDOM', x + w / 2, y + 50, { c: '#ffffff', a: 'center', s: 2 }); return; }
    const d = CHAR[id], lock = !unlocked(id);
    const img = SPR.get(d, done ? 'victory' : 'idle', Math.floor(this.t * 2.5)), an = SPR.anchor(d);
    const sc = 2, sx = x + 36, sy = y + 112;
    ctx.save(); ctx.translate(sx, sy); ctx.drawImage(lock ? SPR.white(img, '#05030a') : img, -an.ox * sc, -an.oy * sc, img.width * sc, img.height * sc); ctx.restore();
    const tx = x + 70, tw = w - 76;
    if (lock) { txt(ctx, '???', tx, y + 16, { c: '#ffffff', s: 2 }); FONT.wrap('BEAT DOOM MODE TO UNLOCK.', tw, 1, true).forEach((l, k) => txt(ctx, l, tx, y + 36 + k * 8, { c: '#d8d0e8', small: true })); return; }
    const big = FONT.width(d.name, 1) <= tw;
    txt(ctx, d.name, tx, y + 14, { c: '#ffffff', small: !big });
    txt(ctx, d.role, tx, y + 24, { c: d.side === 'hero' ? '#7ab8ff' : '#ff8a8a', small: true });
    FONT.wrap(d.blurb, tw, 1, true).slice(0, 2).forEach((l, k) => txt(ctx, l, tx, y + 33 + k * 7, { c: '#d8d0e8', small: true }));
    const st = [['HEALTH', (d.hp - 30) / 200], ['SPEED', (d.spd - 88) / 56], ['POWER', ((d.dmg || 1) - 0.5) / 0.85 + (d.melee === 'heavy' ? 0.12 : 0)]];
    st.forEach(([n, v], k) => { txt(ctx, n, tx, y + 50 + k * 8, { c: '#a898c0', small: true }); HUD.bar(ctx, tx + 28, y + 51 + k * 8, Math.min(70, tw - 32), 3, U.clamp(v, 0.08, 1), '#ffd23a'); });
    [['SPECIAL', d.spc], ['POWER', d.pow], ['ULTIMATE', d.ult]].forEach(([n, m], k) => { if (m) { txt(ctx, n, tx, y + 78 + k * 8, { c: '#a898c0', small: true }); txt(ctx, m.name, tx + 34, y + 78 + k * 8, { c: k === 2 ? '#ffd23a' : '#ffffff', small: true }); } });
    if (d.passive) txt(ctx, d.passive === 'regen' ? 'PASSIVE: HEALS OVER TIME' : 'PASSIVE: STRONGER WHEN HURT', tx, y + 104, { c: '#5be38a', small: true });
  }
  draw(ctx) {
    menuBack(ctx, this.o.bg || 'nyc', 0.7); this.bk = backBtn(ctx);
    txt(ctx, this.o.title, W / 2, 8, { c: '#ffd23a', a: 'center' });
    this.pool.forEach((id, k) => {
      const r = this.cell(k);
      box(ctx, r.x, r.y, r.w, r.h, id !== '?' && CHAR[id].side === 'villain' ? '#3a1424' : id !== '?' && CHAR[id].side === 'minion' ? '#24242a' : '#162248', '#3a2e56');
      if (id === '?') { txt(ctx, '?', r.x + 16, r.y + 9, { c: '#ffd23a', a: 'center', s: 2 }); return; }
      const p = SPR.portrait(CHAR[id]);
      ctx.drawImage(unlocked(id) ? p : SPR.white(p, '#05030a'), 0, 0, p.width, p.height, r.x, r.y, 32, 32);
    });
    const marks = [];
    this.pk.forEach((p, j) => marks.push([p.i, j === 0 ? '#ffd23a' : '#4ab8ff', 'P' + (j + 1), p.done]));
    if (this.cpu && this.pk[0].done) marks.push([this.cpu.i, '#c0c0c8', 'CPU', this.cpu.done]);
    marks.forEach(([i, col, lbl, done], j) => {
      const r = this.cell(i), blink = done || Math.floor(this.t * 6) % 2 === 0;
      ctx.strokeStyle = col; ctx.lineWidth = 2; if (blink) ctx.strokeRect(r.x - 1 + j, r.y - 1 + j, r.w + 2 - j * 2, r.h + 2 - j * 2); ctx.lineWidth = 1;
      txt(ctx, lbl, r.x + 1, r.y + 1, { c: col, small: true });
    });
    const y = 24 + Math.ceil(this.pool.length / this.cols) * 34 + 4;
    const shown = this.o.cpu2 ? (this.pk[0].done ? [[this.cpu, 'CPU', '#c0c0c8'], [this.pk[0], 'P1', '#ffd23a']] : [[this.pk[0], 'P1', '#ffd23a']]) : this.pk.map((p, j) => [p, 'P' + (j + 1), j ? '#4ab8ff' : '#ffd23a']);
    if (shown.length === 1) this.drawPreview(ctx, shown[0][0].done || this.pool[shown[0][0].i], 40, y, 400, shown[0][1], shown[0][2], !!shown[0][0].done);
    else shown.forEach(([p, l, c], j) => this.drawPreview(ctx, p.done || this.pool[p.i], j ? 244 : 36, y, 200, l, c, !!p.done));
    if (this.o.cpu2 && this.pk[0].done && !this.cpu.done) txt(ctx, 'NOW PICK YOUR OPPONENT', W / 2, y - 2, { c: '#ffffff', a: 'center', small: true });
  }
}

/* ---------------- stage select ---------------- */
class StageSelect {
  constructor(onDone, onBack) { this.onDone = onDone; this.onBack = onBack; this.i = 0; this.list = STAGES.list.map(s => s.id).concat('?'); this.t = 0; }
  rect(k) { const c = k % 4, r = Math.floor(k / 4); return { x: 24 + c * 110, y: 34 + r * 86, w: 102, h: 58 }; }
  go(k) { const id = this.list[k] === '?' ? U.pick(STAGES.list).id : this.list[k]; SND.sfx('select'); this.onDone(id); }
  update() {
    this.t += DT; const ev = INP.menu(), n = this.list.length;
    if (ev.back || (INP.ptr.click && hit(this.bk || {}))) { SND.sfx('back'); this.onBack(); return; }
    if (ev.left) this.i = (this.i - 1 + n) % n; if (ev.right) this.i = (this.i + 1) % n;
    if (ev.up && this.i - 4 >= 0) this.i -= 4; if (ev.down && this.i + 4 < n) this.i += 4;
    if (ev.left || ev.right || ev.up || ev.down) SND.sfx('move');
    if (ev.ok) return this.go(this.i);
    for (let k = 0; k < n; k++) if (hit(this.rect(k))) { if (INP.ptr.moved) this.i = k; if (INP.ptr.click) return this.go(k); }
  }
  draw(ctx) {
    menuBack(ctx, 'carrier', 0.75); this.bk = backBtn(ctx);
    txt(ctx, 'CHOOSE A STAGE', W / 2, 10, { c: '#ffd23a', a: 'center', s: 2 });
    this.list.forEach((id, k) => {
      const r = this.rect(k), sel = k === this.i;
      box(ctx, r.x, r.y, r.w, r.h, '#120c1c', sel ? '#ffd23a' : '#3a2e56');
      if (id === '?') txt(ctx, '?', r.x + r.w / 2, r.y + 18, { c: '#ffd23a', a: 'center', s: 3 });
      else { ctx.imageSmoothingEnabled = true; ctx.drawImage(STAGES.bg(id), 0, 0, W, H, r.x + 1, r.y + 1, r.w - 2, r.h - 2); ctx.imageSmoothingEnabled = false; }
      txt(ctx, id === '?' ? 'RANDOM' : STAGES[id].name, r.x + r.w / 2, r.y + r.h + 4, { c: sel ? '#ffd23a' : '#e8e0f0', a: 'center', small: true });
    });
  }
}

/* ---------------- story dialogue ---------------- */
class StoryScene {
  constructor(lines, stage, onDone, hero) { this.lines = lines; this.stage = stage; this.onDone = onDone; this.hero = hero; this.k = 0; this.c = 0; this.t = 0; }
  enter() { SND.play(STAGES[this.stage].music); }
  update() {
    this.t += DT; const ev = INP.menu();
    const line = this.lines[this.k]; if (!line) return;
    this.c = Math.min(line[1].length, this.c + DT * 55);
    if (ev.start && !ev.ok) { this.onDone(); return; }
    if (ev.back) { SND.sfx('back'); this.onDone(); return; }
    if (ev.ok || INP.ptr.click) {
      if (this.c < line[1].length) this.c = line[1].length;
      else { this.k++; this.c = 0; SND.sfx('move'); if (this.k >= this.lines.length) this.onDone(); }
    }
  }
  draw(ctx) {
    menuBack(ctx, this.stage, 0.35);
    const line = this.lines[Math.min(this.k, this.lines.length - 1)];
    const id = line[0] === '@' ? this.hero : line[0], d = CHAR[id];
    const left = d.side === 'hero';
    const img = SPR.get(d, 'idle', Math.floor(this.t * 2.5)), an = SPR.anchor(d), sc = d.build === 'big' ? 2 : 3;
    ctx.save(); ctx.translate(left ? 110 : 370, 188); if (!left) ctx.scale(-1, 1); ctx.drawImage(img, -an.ox * sc, -an.oy * sc, img.width * sc, img.height * sc); ctx.restore();
    box(ctx, 14, 192, W - 28, 66, 'rgba(14,8,26,0.94)', left ? '#4a6ad8' : '#3aff7a');
    HUD.portrait(ctx, { def: d, team: left ? 1 : 2 }, 22, 200, 2);
    txt(ctx, d.name, 62, 199, { c: left ? '#9fc0ff' : '#7affa8' });
    const shown = line[1].slice(0, Math.floor(this.c));
    FONT.wrap(shown, W - 96, 1, false).forEach((l, k) => txt(ctx, l, 62, 212 + k * 10, { c: '#ffffff' }));
    if (this.c >= line[1].length && Math.floor(this.t * 3) % 2) txt(ctx, '▼', W - 26, 248, { c: '#ffd23a' });
    txt(ctx, (this.k + 1) + '/' + this.lines.length + (INP.touchMode ? '  TAP TO CONTINUE' : '  ENTER NEXT  ESC SKIP'), W - 22, 182, { c: '#d8d0e8', a: 'right', small: true });
  }
}

/* ---------------- controls ---------------- */
class ControlsScene {
  constructor(back) { this.back = back; }
  update() { const ev = INP.menu(); if (ev.back || ev.ok || INP.ptr.click) { SND.sfx('back'); this.back(); } }
  draw(ctx) {
    menuBack(ctx, 'carrier', 0.82);
    txt(ctx, 'CONTROLS', W / 2, 8, { c: '#ffd23a', a: 'center', s: 2 });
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
    const xs = [16, 88, 192, 280, 370];
    rows.forEach((r, k) => r.forEach((c, j) => txt(ctx, c, xs[j], 32 + k * 12, { c: k === 0 ? '#ffd23a' : j === 0 ? '#9fc0ff' : '#ffffff', small: true })));
    const tips = ['TAP ATTACK FOR A COMBO. FLYERS HOLD JUMP IN THE AIR TO FLY.', 'GUARD + LEFT OR RIGHT TO ROLL. DOWN + JUMP DROPS THROUGH A PLATFORM.',
      'THE ULTIMATE NEEDS A FULL POWER BAR: HIT AND GET HIT TO FILL IT.', 'TOUCH: LEFT STICK MOVES (DOWN GUARDS), BUTTONS ON THE RIGHT.', 'MUSIC ON AND OFF: M.  FULL SCREEN: F11 OR SETTINGS.'];
    tips.forEach((l, k) => txt(ctx, l, W / 2, 150 + k * 10, { c: '#d8d0e8', a: 'center', small: true }));
    txt(ctx, 'PRESS ANY BUTTON', W / 2, 212, { c: '#ffd23a', a: 'center' });
    footer(ctx);
  }
}

/* ---------------- settings ---------------- */
class SettingsScene {
  constructor(back) {
    const v = SND.vol, S = Game.settings;
    this.back = back; this.confirm = false;
    this.m = new ListMenu([
      { label: () => 'MUSIC   ' + '█'.repeat(Math.round(v.music * 10)).padEnd(10, '·'), lr: d => { v.music = U.clamp(Math.round(v.music * 10 + d) / 10, 0, 1); SND.save(); } },
      { label: () => 'SOUND FX' + '█'.repeat(Math.round(v.sfx * 10)).padEnd(10, '·'), lr: d => { v.sfx = U.clamp(Math.round(v.sfx * 10 + d) / 10, 0, 1); SND.save(); SND.sfx('hit'); } },
      { label: () => 'MUTE ALL: ' + (v.mute ? 'ON' : 'OFF'), lr: () => SND.toggleMute(), ok: () => SND.toggleMute() },
      { label: () => 'SCREEN SHAKE: ' + (S.shake ? 'ON' : 'OFF'), lr: () => { S.shake = !S.shake; Game.save(); }, ok: () => { S.shake = !S.shake; Game.save(); } },
      { label: () => 'SCANLINES: ' + (S.crt ? 'ON' : 'OFF'), lr: () => { S.crt = !S.crt; Game.save(); }, ok: () => { S.crt = !S.crt; Game.save(); } },
      { label: () => 'FULL SCREEN', ok: () => Game.fullscreen() },
      { label: () => this.confirm ? 'PRESS AGAIN TO ERASE PROGRESS' : 'ERASE PROGRESS', ok: () => { if (this.confirm) { Store.set('hero', 0); Store.set('doom', 0); Store.set('unlocks', {}); Store.set('incBest', 0); this.confirm = false; SND.sfx('ko'); } else this.confirm = true; } },
      { label: 'BACK', ok: () => this.back() },
    ], { w: 260 });
  }
  update() { const ev = INP.menu(); if (ev.back) { SND.sfx('back'); this.back(); return; } const i = this.m.i; this.m.update(ev); if (this.m.i !== i) this.confirm = false; }
  draw(ctx) {
    menuBack(ctx, 'asgard', 0.7);
    txt(ctx, 'SETTINGS', W / 2, 16, { c: '#ffd23a', a: 'center', s: 2 });
    box(ctx, W / 2 - 132, 46, 264, 124, 'rgba(20,12,36,0.85)');
    this.m.draw(ctx, W / 2, 54, { lh: 14 });
    const u = Store.get('unlocks', {});
    txt(ctx, 'HERO MODE: ' + Store.get('hero', 0) + '/' + CHAPTERS.length + ' CHAPTERS   DOOM MODE: ' + Store.get('doom', 0) + '/' + DOOM_STAGES.length + '   GOD EMPEROR DOOM: ' + (u.ged ? 'UNLOCKED' : 'LOCKED'), W / 2, 186, { c: '#d8d0e8', a: 'center', small: true });
    footer(ctx);
  }
}
