/* battle.js — one fight in progress: the fighters, attack entities and effects, plus the hooks the active game mode
   uses (spawns, KOs, its own HUD and rules). It also renders the fight in HD: a follow camera that zooms in when the
   fighters are close, painted parallax stages, a world pass, an additive light pass with bloom, and the cinematic
   layers on top (ultimate cut-ins with a camera punch-in, black-and-white impact frames on knockouts, the Void's
   darkness, banners). */
'use strict';

/* a soft-edged disc, used to thin the light layer around a fighter */
let shadeCv = null;
function shadeImg() {
  if (!shadeCv) {
    shadeCv = U.canvas(64, 64); const c = shadeCv.getContext('2d'), gr = c.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.92)'); gr.addColorStop(0.75, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
  }
  return shadeCv;
}
class Battle {
  constructor(o) {
    this.stage = STAGES[o.stage || 'nyc'];
    this.mode = o.mode;
    this.opts = Object.assign({ grav: 1, speed: 1, infHP: false, infPow: false, hitboxes: false, freezeAI: false }, o.opts || {});
    this.fighters = []; this.ents = []; this.fx = new FXSys(); this.dbg = [];
    this.fx.floor = this.stage.floor;
    this.t = 0; this.shakeT = 0; this.shakeA = 0; this.flashC = null; this.flashT = 0; this.flashM = 1;
    this.sf = null; this.acc = 0; this.viewTeam = 1; this.slow = 0; this.paused = false; this.over = false;
    this.banner = null; this.dark = 0; this.impact = null; this.frames = 0;
    this.cam = { x: W / 2, y: H / 2, z: 1, b: 1 }; this.camSet = false;
    this.kick = 0;   // a heavy blow bumps the zoom for an instant
    this.dim = 0;    // a mode can turn the lights down
  }
  spawn(id, o = {}) {
    const f = new Fighter(id, o);
    if (o.human === undefined || o.human < 0) { f.ai = new Brain(f, o.level || 'normal'); }
    this.fighters.push(f);
    return f;
  }
  remove(f) { f.gone = true; }
  shake(a) { const k = +Game.settings.shake || 0; if (k > 0) { this.shakeA = Math.max(this.shakeA, a * k); this.shakeT = 12; } }
  /* a full-screen flash: colour, seconds, peak opacity; a weaker flash never cuts a stronger one short */
  flash(c, t, a = 0.6) { if (this.flashT > 0 && this.flashA * this.flashT / this.flashM > a) return; this.flashC = c; this.flashT = t; this.flashM = t; this.flashA = a; }
  superFreeze(f, name) { this.sf = { f, name, t: 0, dur: Game.settings.cutin === 'short' ? 32 : Game.settings.cutin === 'off' ? 12 : 56 }; SND.sfx('ult'); }
  say(text, color = '#ffffff', dur = 1.6, big = false) { this.banner = { text, color, t: 0, dur, big }; }
  onKO(f, killer) {
    if (!f.minion && !f.decoy && f.def.side !== 'minion' && !this.sf && !this.impact) this.impact = { f, k: killer && killer !== f && !killer.gone ? killer : null, t: 0, seed: U.rint(1, 9999) };
    if (this.mode && this.mode.onKO) this.mode.onKO(this, f, killer);
  }
  enemiesOf(team) { return this.fighters.filter(e => e.team !== team && e.alive); }
  teamAlive(team) { return this.fighters.filter(e => e.team === team && e.alive && !e.gone); }

  /* one frame of the game: runs 0, 1 or 2 fixed steps depending on the speed setting and slow motion */
  frame() {
    let sp = this.opts.speed * (Game.settings.speed || 1);
    if (this.slow > 0) { this.slow -= DT; sp *= 0.35; }
    this.acc += sp;
    let n = 0;
    while (this.acc >= 1 && n < 3) { this.acc -= 1; this.step(); n++; }
  }
  step() {
    this.dbg.length = 0; this.frames++;
    this.fx.floor = this.stage.floor;
    if (this.impact) {
      /* hit-stop on a knockout: the world holds still for a moment (the impact frames are drawn then) */
      if (++this.impact.t < 13) { this.camera(); return; }
      this.impact = null;
    }
    if (this.sf) {
      this.sf.t++;
      if (this.sf.t % 2) this.fx.converge(this.sf.f.x, this.sf.f.cy, '#ffffff');
      this.fx.update(); this.camera();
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
    if (this.dark > 0) this.dark -= DT;
    if (this.banner) { this.banner.t += DT; if (this.banner.t > this.banner.dur) this.banner = null; }
    this.camera();
  }

  /* ---------- camera ---------- */
  /* frame everyone who is still fighting, zoom in when they are close together, punch in on an ultimate */
  camera() {
    const c = this.cam, zmax = Game.settings.zoom === false ? 1 : 1.95;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, n = 0;
    const add = (ax, ay, bx, by) => { x0 = Math.min(x0, ax); x1 = Math.max(x1, bx); y0 = Math.min(y0, ay); y1 = Math.max(y1, by); n++; };
    for (const f of this.fighters) {
      if (f.gone || (f.state === 'ko' && f.koT > 0.9) || f.alpha < 0.2) continue;
      add(f.x - f.w, f.y - f.h, f.x + f.w, f.y);
    }
    if (this.mode && this.mode.camPts) for (const p of this.mode.camPts(this)) add(p.x - 20, p.y - 30, p.x + 20, p.y);
    let tx = W / 2, ty = H / 2, tz = 1;
    if (n) {
      const mx = 58, mt = 44, mb = 24, bw = x1 - x0 + mx * 2, bh = y1 - y0 + mt + mb;
      tz = U.clamp(Math.min(W / bw, H / bh), 1, zmax);
      tx = (x0 + x1) / 2; ty = (y0 + y1) / 2 - (mt - mb) / 2;
    }
    let kz = 0.05, kp = 0.1;
    if (this.sf && zmax > 1) {
      const f = this.sf.f, u = U.ease(Math.min(1, this.sf.t / 10)) * (1 - U.ease((this.sf.t - this.sf.dur + 12) / 12));
      tz = U.lerp(tz, Math.min(1.9, tz + 0.5), u); tx = U.lerp(tx, f.x, u); ty = U.lerp(ty, f.cy - 6, u); kz = 0.25; kp = 0.25;
    }
    const clampC = z => { const hw = W / (2 * z), hh = H / (2 * z); c.x = U.clamp(c.x, hw, W - hw); c.y = U.clamp(c.y, hh, H - hh); };
    this.kick *= 0.84;
    if (!this.camSet) { c.x = tx; c.y = ty; c.z = c.b = tz; this.camSet = true; clampC(c.z); return; }
    c.b += (tz - c.b) * (tz < c.b ? kz * 1.7 : kz); c.z = c.b * (1 + (zmax > 1 ? this.kick : 0)); c.x += (tx - c.x) * kp; c.y += (ty - c.y) * kp;
    clampC(c.z);
  }

  /* ---------- drawing ---------- */
  order() { return this.fighters.slice().sort((a, b) => (a.human >= 0) - (b.human >= 0) || a.uid - b.uid); }
  draw(ctx) {
    const cam = this.cam, fs = this.order();
    let sx = 0, sy = 0;
    if (this.shakeT > 0) { const a = this.shakeA * Math.min(1, this.shakeT / 8); sx = U.rnd(-1, 1) * a; sy = U.rnd(-1, 1) * a; }
    if (this.impact && this.impact.t < 8 && Game.settings.flash !== false && Game.settings.impact !== false) { this.drawImpact(ctx, sx, sy); GFX.screen(ctx); return; }

    /* stage and world */
    STAGES.draw(ctx, this.stage, cam, sx, sy, this.t);
    GFX.world(ctx, cam, sx, sy);
    if (this.mode && this.mode.drawBack) this.mode.drawBack(ctx, this);
    for (const f of fs) if (f.state === 'ko' && !f.gone) f.draw(ctx, this);
    if (this.stage.shine && GFX.quality === 'high' && fs.length < 9) for (const f of fs) this.reflect(ctx, f);
    for (const f of fs) if (f.state !== 'ko' && !f.gone) this.shadow(ctx, f);
    for (const f of fs) if (f.state !== 'ko' && !f.gone) f.draw(ctx, this);
    for (const e of this.ents) e.draw(ctx, this);
    this.fx.draw(ctx);
    if (this.opts.hitboxes) {
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = 'rgba(255,60,60,0.9)'; for (const b of this.dbg) ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(60,255,120,0.7)'; for (const f of this.fighters) { const b = f.hurtbox(); ctx.strokeRect(b.x, b.y, b.w, b.h); }
    }

    /* darkness: the Void swallowing the light, and the world dimming behind an ultimate */
    let dk = this.dark > 0 ? Math.min(1, this.dark * 2.5) * 0.66 : 0;
    if (this.dim > 0) dk = Math.max(dk, this.dim);
    if (this.sf) dk = Math.max(dk, 0.55 * Math.min(1, this.sf.t / 5) * Math.min(1, (this.sf.dur - this.sf.t) / 6));
    if (dk > 0) {
      GFX.screen(ctx); ctx.fillStyle = this.dark > 0 ? 'rgba(10,0,8,' + dk + ')' : 'rgba(4,2,14,' + dk + ')'; ctx.fillRect(-2, -2, W + 4, H + 4);
      if (this.sf) { GFX.world(ctx, cam, sx, sy); this.sf.f.draw(ctx, this); }
    }

    /* light */
    const g = GFX.light(cam, sx, sy);
    g.globalAlpha = 1 - dk * 0.8; STAGES.glow(g, this.stage, cam, sx, sy, this.t); g.globalAlpha = 1;
    GFX.world(g, cam, sx, sy, 1, GFX.gk);
    if (this.mode && this.mode.drawGlow) this.mode.drawGlow(g, this);
    for (const e of this.ents) if (e.drawGlow) e.drawGlow(g, this);
    this.fx.glow(g);
    /* thin the light where a fighter stands, so blasts glow around people instead of hiding them */
    g.globalCompositeOperation = 'destination-out';
    for (const f of fs) if (!f.gone && f.state !== 'ko') {
      const h = f.h * f.scale; g.globalAlpha = 0.86 * f.alphaNow(this);
      g.drawImage(shadeImg(), f.x - h * 0.62, f.y - h * 1.32, h * 1.24, h * 1.6);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'lighter';
    for (const f of fs) f.drawGlow(g, this);
    GFX.bloom(ctx, 1 + dk * 0.4);

    /* numbers, call-outs and name tags */
    GFX.world(ctx, cam, sx, sy);
    this.fx.over(ctx);
    GFX.screen(ctx);
    for (const f of fs) this.tagOf(ctx, f, sx, sy);
    STAGES.vignette(ctx);

    /* screen effects */
    if (this.flashT > 0 && this.flashC) { const k = Math.pow(this.flashT / this.flashM, 1.6) * (this.flashA || 0.6); ctx.globalAlpha = Game.settings.flash !== false ? Math.min(0.92, k) : Math.min(0.2, k * 0.3); ctx.fillStyle = this.flashC; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    if (this.impact) { const k = 1 - (this.impact.t - 8) / 5; if (k > 0 && Game.settings.flash !== false) { ctx.globalAlpha = k * 0.5; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; } }
    if (this.banner && !this.sf) this.drawBanner(ctx);
    if (this.sf) this.drawSuper(ctx);
    GFX.screen(ctx); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  /* a dim mirror image on polished or rain-wet ground */
  reflect(ctx, f) {
    const fl = this.stage.floor, up = fl - f.y; if (f.gone || up > 70) return;
    const a = this.stage.shine * (1 - up / 70) * f.alphaNow(this); if (a < 0.02) return;
    ctx.save(); ctx.beginPath(); ctx.rect(-4, fl + 1, W + 8, H - fl); ctx.clip(); ctx.globalAlpha = a;
    ctx.translate(f.x + Math.sin(this.t * 3 + f.uid) * 0.3, fl + up * 0.7); ctx.scale(f.face * f.scale, -f.scale * 0.7);
    SPR.draw(ctx, f.drawDef(), f.rig, { t: f.t, bare: f.bareT > 0 }); ctx.restore();
  }
  shadow(ctx, f) {
    let gy = this.stage.floor;
    for (const p of this.stage.plats) if (f.x > p.x && f.x < p.x + p.w && p.y >= f.y - 1 && p.y < gy) gy = p.y;
    const d = U.clamp((gy - f.y) / 130, 0, 1), w = (f.w * 0.9 + 6) * f.scale * (1 - d * 0.45);
    if (d >= 1) return;
    ctx.save(); ctx.translate(f.x, gy + 0.6); ctx.scale(1, 0.2);
    GFX.dot(ctx, 0, 0, w, '#000000', 0.75 * (1 - d) * Math.min(1, f.alphaNow(this) * 1.5));
    ctx.restore();
  }
  /* player labels and small health bars over the heads of everyone else, drawn in screen units */
  tagOf(ctx, f, sx, sy) {
    if (!f.alive || f.gone || f.alphaNow(this) < 0.2) return;
    const [x, y0] = GFX.toScreen(this.cam, f.x, f.y - f.h * (f.state === 'ko' ? 0.4 : 1));
    const X = x + sx, top = y0 + sy - 6;
    if (f.human >= 0) {
      const col = f.human === 0 ? '#ffd23a' : '#4ab8ff', lbl = 'P' + (f.human + 1), bob = Math.sin(this.t * 4) * 0.8;
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(X - 3, top - 4 + bob); ctx.lineTo(X + 3, top - 4 + bob); ctx.lineTo(X, top + bob); ctx.closePath(); ctx.fill();
      FONT.draw(ctx, lbl, X, top - 13 + bob, { c: col, a: 'center', small: true, ol: '#0b0714' });
      return;
    }
    if ((this.mode && this.mode.hideBars) || f.boss || Game.settings.tags === false) return;
    const w = f.big ? 26 : 18, bx = X - w / 2, by = top - 3, k = Math.max(0, f.hp / f.maxHp), col = f.team === 1 ? '#5be38a' : '#ff4a5a';
    ctx.fillStyle = 'rgba(8,5,14,0.75)'; GFX.rr(ctx, bx - 1, by - 1, w + 2, 4, 2); ctx.fill();
    if (k > 0) { ctx.fillStyle = col; GFX.rr(ctx, bx, by, w * k, 2, 1); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(bx + 0.5, by, Math.max(0, w * k - 1), 0.6); }
  }
  drawBanner(ctx) {
    const b = this.banner, k = U.ease(Math.min(1, b.t * 5)), out = U.ease((b.t - b.dur + 0.25) / 0.25);
    const s = b.big ? 4.2 : 2.2, y = 104 - (1 - k) * 14, a = (1 - out);
    if (a <= 0) return;
    const tw = FONT.width(b.text, s, false, true);
    ctx.save(); ctx.globalAlpha = a;
    /* a dark slash behind the words */
    const hh = 7 * s + 14, sk = 14, pw = tw + 60;
    const gr = ctx.createLinearGradient(W / 2 - pw / 2, 0, W / 2 + pw / 2, 0);
    gr.addColorStop(0, 'rgba(6,3,12,0)'); gr.addColorStop(0.2, 'rgba(6,3,12,0.72)'); gr.addColorStop(0.8, 'rgba(6,3,12,0.72)'); gr.addColorStop(1, 'rgba(6,3,12,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(W / 2 - pw / 2 * k + sk, y - 7); ctx.lineTo(W / 2 + pw / 2 * k + sk, y - 7); ctx.lineTo(W / 2 + pw / 2 * k - sk, y - 7 + hh); ctx.lineTo(W / 2 - pw / 2 * k - sk, y - 7 + hh); ctx.closePath(); ctx.fill();
    ctx.fillStyle = b.color; ctx.globalAlpha = a * 0.9; ctx.fillRect(W / 2 - pw / 2 * k, y - 8, pw * k, 1.2); ctx.fillRect(W / 2 - pw / 2 * k, y - 7 + hh, pw * k, 1.2);
    ctx.globalAlpha = a;
    /* glow behind the letters, then the letters */
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a * 0.5;
    FONT.draw(ctx, b.text, W / 2, y, { c: b.color, s, a: 'center', disp: true, ol: U.rgba(b.color, 0.6) });
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a;
    const tg = ctx.createLinearGradient(0, y, 0, y + 7 * s);
    tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.55, b.color); tg.addColorStop(1, U.shade(b.color, -0.35));
    FONT.draw(ctx, b.text, W / 2, y, { c: tg, s, a: 'center', disp: true, ol: '#0b0714', sh: 'rgba(0,0,0,0.6)' });
    ctx.restore();
  }

  /* ---------- the ultimate cut-in ---------- */
  drawSuper(ctx) {
    const s = this.sf, f = s.f, t = s.t, hero = f.team === 1;
    const inn = U.ease(Math.min(1, t / 8)), out = U.ease((t - s.dur + 9) / 9);
    const edge = hero ? '#ffd23a' : '#3aff7a', c1 = hero ? '#081236' : '#2a040c', c2 = hero ? '#1d3a9a' : '#7a1024', glow = f.def.look.handGlow || edge;
    const bh = 66, cy = 160, ang = -0.07;
    ctx.save();
    ctx.translate(W / 2 + (1 - inn) * -W * 1.25 + out * W * 1.25, cy); ctx.rotate(ang);
    /* the band */
    const gr = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
    gr.addColorStop(0, c2); gr.addColorStop(0.55, c1); gr.addColorStop(1, '#030208');
    ctx.fillStyle = gr; ctx.fillRect(-W, -bh / 2, W * 2, bh);
    ctx.save(); ctx.beginPath(); ctx.rect(-W, -bh / 2, W * 2, bh); ctx.clip();
    /* speed lines racing across */
    const rnd = U.seeded(97);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 34; i++) {
      const yy = (rnd() - 0.5) * bh, len = 30 + rnd() * 140, sp = 9 + rnd() * 14, x = W - ((rnd() * W * 2 + t * sp * 6) % (W * 2 + len));
      ctx.globalAlpha = 0.08 + rnd() * 0.22; ctx.fillStyle = rnd() < 0.3 ? edge : '#ffffff'; ctx.fillRect(x, yy, len, 0.5 + rnd() * 1.4);
    }
    /* light behind the hero and the big figure, cut off by the band */
    ctx.globalAlpha = 0.85; GFX.dot(ctx, -128, 4, 90, glow, 0.6);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    const def = f.drawDef(), sc = (f.big ? 3.3 : 4.1), bob = Math.sin(t * 0.25) * 1.5;
    const fx = -128 - (1 - inn) * 30, fy = bh / 2 + (f.big ? 92 : 78) + bob;
    SPR.figure(ctx, def, 'power', 0, fx, fy, sc, 1, { t: this.t });
    ctx.globalCompositeOperation = 'lighter';
    SPR.figure(ctx, def, 'power', 0, fx, fy, sc, 1, { t: this.t, glow: true, power: true, powerC: glow });
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    /* edges */
    const eg = ctx.createLinearGradient(-W, 0, W, 0); eg.addColorStop(0, U.rgba(edge, 0)); eg.addColorStop(0.3, edge); eg.addColorStop(0.7, edge); eg.addColorStop(1, U.rgba(edge, 0));
    ctx.fillStyle = eg; ctx.fillRect(-W, -bh / 2 - 2, W * 2, 2); ctx.fillRect(-W, bh / 2, W * 2, 2);
    /* names */
    const tx = -58 + (1 - inn) * 60;
    FONT.draw(ctx, f.def.name, tx, -bh / 2 + 9, { c: '#e9e4ff', s: 1.25, wt: 700, ol: '#05030a' });
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.55;
    FONT.draw(ctx, s.name, tx, -bh / 2 + 22, { c: edge, s: 3.4, disp: true, ol: U.rgba(edge, 0.5) });
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    const ng = ctx.createLinearGradient(0, -bh / 2 + 22, 0, -bh / 2 + 22 + 24);
    ng.addColorStop(0, '#ffffff'); ng.addColorStop(0.5, edge); ng.addColorStop(1, U.shade(edge, -0.4));
    FONT.draw(ctx, s.name, tx, -bh / 2 + 22, { c: ng, s: 3.4, disp: true, ol: '#05030a', sh: 'rgba(0,0,0,0.7)' });
    ctx.restore();
    /* the opening flash */
    if (t < 7 && Game.settings.flash !== false) { ctx.fillStyle = 'rgba(255,255,255,' + (0.7 * (1 - t / 7)) + ')'; ctx.fillRect(0, 0, W, H); }
  }

  /* ---------- knockout impact frames: a stark black-and-white still with speed lines ---------- */
  drawImpact(ctx, sx, sy) {
    const im = this.impact, inv = im.t >= 4, bg = inv ? '#f2eefc' : '#040208', fg = inv ? '#040208' : '#ffffff', v = im.f;
    GFX.screen(ctx); ctx.fillStyle = bg; ctx.fillRect(-2, -2, W + 4, H + 4);
    GFX.world(ctx, this.cam, sx, sy);
    const x = v.x, y = v.cy, rnd = U.seeded(im.seed);
    ctx.fillStyle = fg;
    for (let i = 0; i < 30; i++) {
      const a = rnd() * TAU, w = 0.012 + rnd() * 0.03, r0 = 26 + rnd() * 34, r1 = 700;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a - w) * r1, y + Math.sin(a - w) * r1); ctx.lineTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); ctx.lineTo(x + Math.cos(a + w) * r1, y + Math.sin(a + w) * r1); ctx.closePath(); ctx.fill();
    }
    for (const f of [im.k, v]) {
      if (!f || f.gone) continue;
      ctx.save(); f.place(ctx); SPR.draw(ctx, f.drawDef(), f.rig, { t: f.t, bare: f.bareT > 0, tint: fg }); ctx.restore();
    }
    GFX.starburst(ctx, x, y, 3, 16, 7, im.seed, inv ? '#040208' : '#ffffff', 0.9);
  }
}
