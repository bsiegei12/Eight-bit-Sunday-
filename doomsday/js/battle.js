/* battle.js — one fight in progress: the fighters, attack entities, effects, camera shake, flashes, the ultimate
   "super freeze" banner, and hooks the active game mode uses (spawns, KOs, its own HUD and rules). */
'use strict';

class Battle {
  constructor(o) {
    this.stage = STAGES[o.stage || 'nyc'];
    this.mode = o.mode;
    this.opts = Object.assign({ grav: 1, speed: 1, infHP: false, infPow: false, hitboxes: false, freezeAI: false }, o.opts || {});
    this.fighters = []; this.ents = []; this.fx = new FXSys(); this.dbg = [];
    this.t = 0; this.shakeT = 0; this.shakeA = 0; this.flashC = null; this.flashT = 0; this.flashM = 1;
    this.sf = null; this.acc = 0; this.viewTeam = 1; this.slow = 0; this.paused = false; this.over = false;
    this.banner = null;
  }
  spawn(id, o = {}) {
    const f = new Fighter(id, o);
    if (o.human === undefined || o.human < 0) { f.ai = new Brain(f, o.level || 'normal'); }
    this.fighters.push(f);
    return f;
  }
  remove(f) { f.gone = true; }
  shake(a) { if (Game.settings.shake) { this.shakeA = Math.max(this.shakeA, a); this.shakeT = 12; } }
  flash(c, t) { this.flashC = c; this.flashT = t; this.flashM = t; }
  superFreeze(f, name) { this.sf = { f, name, t: 0, dur: 52 }; SND.sfx('ult'); }
  say(text, color = '#ffffff', dur = 1.6, big = false) { this.banner = { text, color, t: 0, dur, big }; }
  onKO(f, killer) { if (this.mode && this.mode.onKO) this.mode.onKO(this, f, killer); }
  enemiesOf(team) { return this.fighters.filter(e => e.team !== team && e.alive); }
  teamAlive(team) { return this.fighters.filter(e => e.team === team && e.alive && !e.gone); }

  /* one frame of the game: runs 0, 1 or 2 fixed steps depending on the speed setting and slow motion */
  frame() {
    let sp = this.opts.speed;
    if (this.slow > 0) { this.slow -= DT; sp *= 0.35; }
    this.acc += sp;
    let n = 0;
    while (this.acc >= 1 && n < 3) { this.acc -= 1; this.step(); n++; }
  }
  step() {
    this.dbg.length = 0;
    if (this.sf) {
      this.sf.t++;
      if (this.sf.t % 2) this.fx.converge(this.sf.f.x, this.sf.f.cy, '#ffffff');
      this.fx.update();
      if (this.sf.t >= this.sf.dur) this.sf = null;
      return;
    }
    this.t += DT;
    for (const f of this.fighters) {
      if (f.gone) continue;
      if (this.locked) { f.pad.clear(); f.pad.latch(); }
      else if (f.human >= 0) INP.poll(f.pad, f.human);
      else if (f.ai) { f.ai.think(this); f.pad.latch(); }
    }
    for (const f of this.fighters) f.update(this);
    this.ents = this.ents.filter(e => e.update(this) !== false);
    this.fx.update();
    if (this.mode && this.mode.update) this.mode.update(this);
    for (const f of this.fighters) if (f.state === 'ko' && f.removeOnKO && f.koT > 1.7) f.gone = true;
    this.fighters = this.fighters.filter(f => !(f.gone && !f.keep));
    if (this.shakeT > 0) { this.shakeT--; if (!this.shakeT) this.shakeA = 0; }
    if (this.flashT > 0) this.flashT -= DT;
    if (this.banner) { this.banner.t += DT; if (this.banner.t > this.banner.dur) this.banner = null; }
  }

  draw(ctx) {
    const S = this.stage;
    ctx.save();
    if (this.shakeT > 0) ctx.translate(Math.round(U.rnd(-1, 1) * this.shakeA), Math.round(U.rnd(-1, 1) * this.shakeA));
    ctx.drawImage(STAGES.bg(S.id), 0, 0);
    S.anim(ctx, S, this.t);
    if (this.mode && this.mode.drawBack) this.mode.drawBack(ctx, this);
    const fs = this.fighters.slice().sort((a, b) => (a.human >= 0) - (b.human >= 0) || a.uid - b.uid);
    for (const f of fs) if (f.state === 'ko') f.draw(ctx, this);
    for (const f of fs) if (f.state !== 'ko') { this.shadow(ctx, f); f.draw(ctx, this); }
    for (const e of this.ents) e.draw(ctx, this);
    this.fx.draw(ctx);
    for (const f of fs) this.tagOf(ctx, f);
    if (this.opts.hitboxes) {
      ctx.strokeStyle = 'rgba(255,60,60,0.9)'; for (const b of this.dbg) ctx.strokeRect(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5, Math.round(b.w), Math.round(b.h));
      ctx.strokeStyle = 'rgba(60,255,120,0.7)'; for (const f of this.fighters) { const b = f.hurtbox(); ctx.strokeRect(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5, Math.round(b.w), Math.round(b.h)); }
    }
    ctx.restore();
    if (this.flashT > 0 && this.flashC) { ctx.save(); ctx.globalAlpha = Math.min(0.85, this.flashT / this.flashM); ctx.fillStyle = this.flashC; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    if (this.sf) this.drawSuper(ctx);
    if (this.banner) {
      const b = this.banner, k = Math.min(1, b.t * 6);
      if (b.t < b.dur - 0.2 || Math.floor(b.t * 20) % 2) {
        const s = b.big ? 4 : 2;
        FONT.draw(ctx, b.text, W / 2, Math.round(110 - (1 - k) * 20), { c: b.color, s, a: 'center', ol: '#120c1c', sh: '#120c1c' });
      }
    }
  }
  shadow(ctx, f) {
    let gy = this.stage.floor;
    for (const p of this.stage.plats) if (f.x > p.x && f.x < p.x + p.w && p.y >= f.y - 1 && p.y < gy) gy = p.y;
    const d = U.clamp((gy - f.y) / 120, 0, 1), w = Math.round(f.w * (1 - d * 0.5) + 2);
    ctx.fillStyle = 'rgba(0,0,0,' + (0.35 * (1 - d)) + ')'; ctx.fillRect(Math.round(f.x - w / 2), gy - 1, w, 2);
  }
  tagOf(ctx, f) {
    if (!f.alive || f.gone) return;
    const top = Math.round(f.y - f.h - 6);
    if (f.human >= 0) {
      const col = f.human === 0 ? '#ffd23a' : '#4ab8ff', lbl = 'P' + (f.human + 1);
      FONT.draw(ctx, lbl, Math.round(f.x), top - 8, { c: col, a: 'center', small: true, ol: '#120c1c' });
      ctx.fillStyle = col; ctx.fillRect(Math.round(f.x) - 1, top - 2, 3, 1); ctx.fillRect(Math.round(f.x), top - 1, 1, 1);
      return;
    }
    if (this.mode && this.mode.hideBars) return;
    if (f.boss) return;
    const w = f.big ? 22 : 16, x = Math.round(f.x - w / 2), col = f.team === 1 ? '#5be38a' : '#ff4a5a';
    ctx.fillStyle = '#120c1c'; ctx.fillRect(x - 1, top - 1, w + 2, 4);
    ctx.fillStyle = '#3a2a3a'; ctx.fillRect(x, top, w, 2);
    ctx.fillStyle = col; ctx.fillRect(x, top, Math.max(0, Math.round(w * f.hp / f.maxHp)), 2);
  }
  drawSuper(ctx) {
    const s = this.sf, k = s.t / s.dur, f = s.f;
    ctx.save();
    ctx.fillStyle = 'rgba(8,4,16,0.55)'; ctx.fillRect(0, 0, W, H);
    const slide = Math.min(1, s.t / 8), out = Math.max(0, (s.t - s.dur + 8) / 8);
    const y = 96, bx = Math.round(-W + slide * W - out * W);
    ctx.fillStyle = f.team === 1 ? '#1a2a6a' : '#4a0e1e'; ctx.fillRect(bx, y, W, 54);
    ctx.fillStyle = f.team === 1 ? '#ffd23a' : '#3aff7a'; ctx.fillRect(bx, y, W, 2); ctx.fillRect(bx, y + 52, W, 2);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(bx + ((s.t * 14 + i * 90) % W), y + 2, 30, 50); }
    const por = SPR.portrait(f.def);
    ctx.imageSmoothingEnabled = false; ctx.drawImage(por, bx + 24, y + 3, por.width * 3 > 54 ? 48 : por.width * 3, por.width * 3 > 54 ? 48 : por.height * 3);
    FONT.draw(ctx, f.def.name, bx + 90, y + 10, { c: '#ffffff', small: true, s: 2 });
    FONT.draw(ctx, s.name, bx + 90, y + 26, { c: f.team === 1 ? '#ffd23a' : '#3aff7a', s: 2, ol: '#120c1c' });
    ctx.restore();
    if (k < 0.15) { ctx.fillStyle = 'rgba(255,255,255,' + (0.6 - k * 4) + ')'; ctx.fillRect(0, 0, W, H); }
  }
}
