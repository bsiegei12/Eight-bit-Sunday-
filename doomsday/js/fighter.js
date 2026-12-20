/* fighter.js — one fighter: platform physics, the melee chain, guard and roll, taking hits, status effects and drawing.
   Humans and the CPU both drive a fighter through its pad (input.js). Frame counts are 60ths of a second. */
'use strict';

const GRAV = 950, MAX_FALL = 430;

/* melee presets: s startup, act active, r recovery frames; hb = [forward offset, height offset, w, h] of the hitbox centre */
const MELEE = {
  fist: { chain: [
    { a: 'jab', s: 4, act: 3, r: 7, dmg: 4, kb: [70, -20], st: 15, hb: [10, -21, 15, 10], lunge: 40 },
    { a: 'cross', s: 4, act: 3, r: 8, dmg: 5, kb: [90, -30], st: 16, hb: [10, -21, 16, 10], lunge: 50 },
    { a: 'kick', s: 6, act: 4, r: 14, dmg: 7, kb: [210, -170], st: 24, hb: [11, -15, 18, 11], lunge: 60, heavy: true }],
    air: { a: 'airk', s: 4, act: 9, r: 10, dmg: 6, kb: [150, -60], st: 18, hb: [8, -12, 16, 13] } },
  fast: { chain: [
    { a: 'jab', s: 3, act: 2, r: 5, dmg: 3, kb: [50, -15], st: 13, hb: [10, -21, 14, 10], lunge: 50 },
    { a: 'cross', s: 3, act: 2, r: 5, dmg: 3, kb: [60, -15], st: 13, hb: [10, -21, 14, 10], lunge: 50 },
    { a: 'jab', s: 3, act: 3, r: 6, dmg: 4, kb: [60, -20], st: 14, hb: [10, -21, 15, 10], lunge: 60 },
    { a: 'kick', s: 5, act: 4, r: 13, dmg: 6, kb: [200, -170], st: 22, hb: [11, -15, 18, 11], lunge: 70, heavy: true }],
    air: { a: 'airk', s: 3, act: 9, r: 8, dmg: 5, kb: [140, -60], st: 16, hb: [8, -12, 16, 13] } },
  heavy: { chain: [
    { a: 'jab', s: 6, act: 4, r: 9, dmg: 7, kb: [100, -30], st: 18, hb: [15, -30, 22, 15], lunge: 40 },
    { a: 'cross', s: 6, act: 4, r: 10, dmg: 8, kb: [120, -40], st: 18, hb: [15, -30, 22, 15], lunge: 40 },
    { a: 'slam', s: 10, act: 5, r: 16, dmg: 13, kb: [260, -230], st: 28, hb: [15, -18, 28, 24], lunge: 20, heavy: true, shake: 3 }],
    air: { a: 'airk', s: 5, act: 9, r: 12, dmg: 9, kb: [180, -80], st: 20, hb: [10, -18, 24, 18] } },
  stretch: { chain: [
    { a: 'jab', s: 5, act: 3, r: 8, dmg: 4, kb: [80, -20], st: 15, hb: [22, -21, 34, 8], lunge: 20, reach: 30 },
    { a: 'cross', s: 5, act: 3, r: 9, dmg: 5, kb: [100, -30], st: 16, hb: [22, -21, 34, 8], lunge: 20, reach: 30 },
    { a: 'kick', s: 7, act: 4, r: 14, dmg: 7, kb: [220, -160], st: 24, hb: [20, -14, 34, 10], lunge: 30, heavy: true, reach: 26 }],
    air: { a: 'airk', s: 4, act: 9, r: 10, dmg: 6, kb: [150, -60], st: 18, hb: [10, -12, 24, 13] } },
};

let FID = 0;
class Fighter {
  constructor(id, o = {}) {
    this.uid = ++FID;
    this.def = CHAR[id]; this.id = id;
    const big = this.def.build === 'big';
    this.bw = big ? 20 : 12; this.bh = big ? 38 : 29;
    this.team = o.team || 1; this.human = o.human ?? -1;
    this.x = o.x ?? 240; this.y = o.y ?? 200; this.vx = 0; this.vy = 0; this.face = o.face || 1;
    this.maxHp = Math.round(this.def.hp * (o.hpMul || 1)); this.hp = this.maxHp;
    this.power = o.power || 0; this.pad = new Pad();
    this.ai = null; this.level = o.level || 'normal';
    this.state = 'idle'; this.t = 0; this.onGround = false; this.plat = null;
    this.air = this.def.airJumps; this.flyE = 1.2; this.coyote = 0; this.dropT = 0;
    this.act = null; this.combo = 0; this.hitstun = 0; this.freeze = 0; this.inv = 0; this.flashT = 0;
    this.guard = false; this.cd = { spc: 0, pow: 0, roll: 0 }; this.bareT = 0; this.armorT = 0; this.lastHit = 9; this.held = 0;
    this.st = { web: 0, shock: 0, time: 0, bubble: 0, slow: 0, burn: 0, shrink: 0, invis: 0, binary: 0, giant: 0, tiny: 0 };
    this.pend = 0; this.scale = 1; this.alpha = 1;
    this.minion = !!o.minion; this.owner = o.owner || null; this.life = o.life; this.decoy = !!o.decoy;
    this.boss = !!o.boss; this.tag = o.tag || '';
    this.hits = 0; this.comboT = 0; this.dealt = 0; this.kos = 0; this.koT = 0; this.gone = false;
    this.w = this.bw; this.h = this.bh;
  }
  get alive() { return this.state !== 'ko' && !this.gone; }
  get cx() { return this.x; }
  get cy() { return this.y - this.h / 2; }
  get big() { return this.def.build === 'big'; }
  hurtbox() { return { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h }; }
  hand() { const s = this.scale; return { x: this.x + this.face * 10 * s, y: this.y - (this.big ? 28 : 20) * s }; }
  stunned() { return this.st.web > 0 || this.st.shock > 0 || this.st.time > 0 || this.st.bubble > 0 || this.held > 0; }
  dmgMul() { let m = this.def.dmg; if (this.st.binary) m *= 1.5; if (this.st.giant) m *= 1.7; if (this.st.shrink) m *= 0.5; if (this.def.passive === 'rage' && this.hp < this.maxHp * 0.4) m *= 1.3; return m; }
  defMul() { let m = this.def.def; if (this.st.giant) m *= 0.5; if (this.st.invis) m *= 0.5; if (this.st.binary) m *= 0.8; return m; }
  spdMul() { let m = 1; if (this.st.slow) m *= 0.55; if (this.st.binary) m *= 1.2; if (this.st.giant) m *= 0.88; return m; }
  armored() { return this.armorT > 0 || this.st.giant > 0 || this.st.binary > 0; }
  actionable() { return this.alive && this.state !== 'hurt' && !this.stunned() && !this.act; }

  /* ---------------- per-step update ---------------- */
  update(bt) {
    if (this.gone) return;
    this.t += DT;
    if (this.freeze > 0) { this.freeze--; return; }
    this.tickStatus(bt);
    if (this.st.time > 0 || this.st.bubble > 0) return;
    if (this.life !== undefined && this.alive) { this.life -= DT; if (this.life <= 0) { this.vanish(bt); return; } }
    if (this.inv > 0) this.inv--;
    if (this.flashT > 0) this.flashT--;
    if (this.armorT > 0) this.armorT -= DT;
    if (this.bareT > 0) this.bareT -= DT;
    if (this.held > 0) this.held--;
    if (this.comboT > 0 && --this.comboT === 0) this.hits = 0;
    this.lastHit += DT;
    for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] -= DT;
    if (this.alive) this.power = Math.min(100, this.power + DT * (this.human >= 0 ? 1.4 : 1.1));
    if (bt.opts.infPow && this.human >= 0) this.power = 100;
    if (bt.opts.infHP && this.human >= 0 && this.alive) this.hp = this.maxHp;
    if (this.def.passive === 'regen' && this.alive && this.lastHit > 1.5) this.hp = Math.min(this.maxHp, this.hp + 2.2 * DT);
    const sc = this.st.giant > 0 ? 2 : this.st.tiny > 0 ? 0.45 : this.st.shrink > 0 ? 0.6 : 1;
    this.scale = U.approach(this.scale, sc, DT * 4);
    this.w = this.bw * this.scale; this.h = this.bh * this.scale;
    const p = this.pad;

    if (this.state === 'ko') { this.koT += DT; this.physics(bt, 0); return; }
    if (this.state === 'hurt') {
      if (--this.hitstun <= 0) this.state = 'idle';
      this.physics(bt, 0); return;
    }
    if (this.stunned()) { this.guard = false; this.act = null; this.physics(bt, 0); return; }

    // guard and roll
    const free = !this.act;
    this.guard = free && this.onGround && p.h.down && !p.h.jump && !p.p.jump;
    if (this.guard && (p.p.left || p.p.right) && !this.cd.roll) {
      this.face = p.p.right ? 1 : -1;
      this.act = MOVES.roll(this); this.guard = false;
    }

    // jumping, dropping, flight
    if (p.p.jump && (free || (this.act && this.act.cancelJump))) {
      if (this.act && this.act.cancelJump) this.act = null;
      if (this.onGround && p.h.down && this.plat) { this.dropT = 0.22; this.onGround = false; this.plat = null; this.y += 2; }
      else if (this.onGround || this.coyote > 0) { this.vy = -this.def.jump * (this.st.giant ? 1.1 : 1); this.onGround = false; this.coyote = 0; SND.sfx('jump'); bt.fx.dust(this.x, this.y, 4); }
      else if (this.air > 0) { this.air--; this.vy = -this.def.jump * 0.92; SND.sfx('jump'); bt.fx.ring(this.x, this.y - 2, 10, '#ffffff'); }
    }
    this.flying = false;
    if (!this.onGround && this.def.fly && p.h.jump && !p.p.jump && !this.act) {
      if (this.flyE > 0) { this.vy = Math.max(-150, this.vy - 1700 * DT); this.flyE -= DT; this.flying = true; if (Math.random() < 0.3) bt.fx.puff(this.x, this.y, this.def.id === 'torch' ? '#ffb03a' : '#bfefff'); }
      else if (this.vy > 45) { this.vy = 45; this.flying = true; }
    }
    if (!this.onGround && p.h.down && this.vy > 0 && !this.act) this.vy += 700 * DT;

    // running
    const mv = (p.h.right ? 1 : 0) - (p.h.left ? 1 : 0);
    let tvx = 0, acc = this.onGround ? 1900 : 1150;
    if (free && !this.guard) { tvx = mv * this.def.spd * this.spdMul(); if (mv) this.face = mv; }
    if (this.act && this.act.move) { tvx = mv * this.def.spd * 0.35; }
    if (!this.act || this.act.move) this.vx = U.approach(this.vx, tvx, acc * DT);

    // attacks
    if (this.alive) this.attackInput(bt);
    if (this.act) { const a = this.act; if (MOVES[a.kind].update(this, a, bt) === false && this.act === a) this.act = null; }
    this.physics(bt, this.act && this.act.noGrav ? -1 : 1);
  }

  attackInput(bt) {
    const p = this.pad, d = this.def;
    const free = !this.act;
    if (p.p.ult && d.ult && this.power >= 100 && (free || (this.act && this.act.kind === 'melee'))) {
      this.act = null; this.power = 0; this.combo = 0;
      bt.superFreeze(this, d.ult.name);
      this.act = MOVES.start(this, d.ult, bt, true);
      return;
    }
    if (p.p.pow && d.pow && this.cd.pow <= 0 && (free || (this.act && this.act.kind === 'melee' && this.act.t > this.act.hit.s))) {
      this.act = MOVES.start(this, d.pow, bt); if (this.act) this.cd.pow = d.pow.cd || 2; return;
    }
    if (p.p.spc && d.spc && this.cd.spc <= 0 && this.bareT <= 0 && (free || (this.act && this.act.kind === 'melee' && this.act.t > this.act.hit.s))) {
      this.act = MOVES.start(this, d.spc, bt); if (this.act) this.cd.spc = d.spc.cd || 1; return;
    }
    if (p.p.atk) {
      const set = MELEE[d.melee] || MELEE.fist;
      if (free) {
        if (!this.onGround) this.act = MOVES.melee(this, set.air, -1);
        else { this.combo = 0; this.act = MOVES.melee(this, set.chain[0], 0); }
      } else if (this.act.kind === 'melee' && this.act.idx >= 0 && this.act.idx < set.chain.length - 1) this.act.queued = true;
    }
  }

  physics(bt, g) {
    const S = bt.stage, gm = bt.opts.grav || 1;
    if (g !== -1) this.vy = Math.min(MAX_FALL * (gm < 1 ? 0.6 : 1), this.vy + GRAV * gm * DT);
    if (this.onGround && (!this.act || !this.act.keepVx) && this.state !== 'ko') {
      const fr = this.state === 'hurt' ? 500 : 1500;
      if (this.act || this.guard || this.state === 'hurt') this.vx = U.approach(this.vx, 0, fr * DT);
    }
    if (this.state === 'ko' && this.onGround) this.vx = U.approach(this.vx, 0, 600 * DT);
    const py = this.y;
    this.x += this.vx * DT; this.y += this.vy * DT;
    if (this.dropT > 0) this.dropT -= DT;
    const hw = this.w / 2;
    if (this.x < S.left + hw) { this.x = S.left + hw; if (this.state === 'hurt' && Math.abs(this.vx) > 150) { this.vx = -this.vx * 0.4; bt.fx.dust(this.x, this.cy, 3); } else this.vx = Math.max(0, this.vx); }
    if (this.x > S.right - hw) { this.x = S.right - hw; if (this.state === 'hurt' && Math.abs(this.vx) > 150) { this.vx = -this.vx * 0.4; bt.fx.dust(this.x, this.cy, 3); } else this.vx = Math.min(0, this.vx); }
    if (this.y - this.h < 6) { this.y = 6 + this.h; if (this.vy < 0) this.vy = 0; }
    const was = this.onGround;
    this.onGround = false;
    if (this.vy >= 0) {
      if (this.y >= S.floor) { this.y = S.floor; this.land(bt, was); this.plat = null; }
      else if (this.dropT <= 0) {
        for (const pl of S.plats) {
          if (this.x + hw * 0.5 < pl.x || this.x - hw * 0.5 > pl.x + pl.w) continue;
          if (py <= pl.y + 1 && this.y >= pl.y) { this.y = pl.y; this.land(bt, was); this.plat = pl; break; }
        }
      }
    }
    if (!this.onGround && was && this.vy >= 0) this.coyote = 5;
    else if (this.coyote > 0) this.coyote--;
  }
  land(bt, was) {
    if (!was && this.vy > 200) { bt.fx.dust(this.x, this.y, this.big ? 6 : 3); if (this.vy > 330) SND.sfx('land'); }
    if (this.state === 'hurt' && this.vy > 260 && this.hitstun > 4) { this.vy = -this.vy * 0.3; this.y -= 1; return; }
    this.vy = 0; this.onGround = true; this.air = this.def.airJumps; this.flyE = 1.2;
  }

  /* ---------------- getting hit ---------------- */
  hurt(src, hit, bt) {
    if (!this.alive || this.inv > 0 || this.st.tiny > 0) return false;
    const dir = hit.dir || U.sign(this.x - (hit.fx ?? src.x));
    if (this.act && this.act.kind === 'counter' && this.act.live) { MOVES.counterFire(this, this.act, bt, src); return false; }
    const atk = src && src.dmgMul ? src.dmgMul() : 1;
    let dmg = hit.raw ? hit.dmg : hit.dmg * atk * this.defMul();
    if (this.decoy) dmg = this.hp + 1;
    if (this.guard && !hit.unblock && U.sign((hit.fx ?? src.x) - this.x) === this.face) {
      dmg *= 0.15; this.hp -= dmg; this.vx = dir * 90; this.freeze = 3; if (src && src.freeze !== undefined) src.freeze = 3;
      bt.fx.spark(this.x + this.face * 6, this.cy, '#9fd8ff', 5); SND.sfx('block');
      this.power = Math.min(100, this.power + dmg * 2);
      if (this.hp <= 0) this.ko(src, bt, dir);
      return true;
    }
    this.hp -= dmg; this.lastHit = 0; this.flashT = 6;
    if (src && src.dealt !== undefined) { src.dealt += dmg; src.power = Math.min(100, src.power + dmg * (src.human >= 0 ? 1.1 : 0.9)); }
    this.power = Math.min(100, this.power + dmg * 0.6);
    const hs = hit.hs ?? (hit.heavy ? 7 : 4);
    this.freeze = hs; if (src && src.freeze !== undefined && !hit.noFreeze) src.freeze = Math.max(src.freeze, hs);
    if (src && src.hits !== undefined) { src.hits = (this.state === 'hurt' || this.stunned()) && src.comboT > 0 ? src.hits + 1 : 1; src.comboT = 70; }
    const big = this.st.shrink ? 1.3 : 1, wt = this.def.weight * (this.st.giant ? 2.5 : 1);
    if (this.armored() && !hit.heavy && !hit.unblock) {
      this.vx += dir * 30;
    } else if (!this.st.time && !this.st.bubble) {
      this.act = null; this.guard = false; this.state = 'hurt';
      this.hitstun = Math.round((hit.st || 14) * (this.boss ? 0.6 : 1));
      this.vx = dir * hit.kb[0] * big / wt; this.vy = hit.kb[1] * big / Math.max(1, wt * 0.8);
      if (this.vy < -40) this.onGround = false;
      if (this.boss && this.vy < -150) this.vy *= 0.6;
    }
    if (hit.status) for (const k in hit.status) if (k === 'pull') { this.vx = U.sign(src.x - this.x) * 330; this.vy = -140; this.hitstun = 18; this.state = 'hurt'; } else this.st[k] = Math.max(this.st[k], hit.status[k]);
    const col = hit.heavy ? '#ffe066' : '#ffffff';
    bt.fx.hit(this.x - dir * 2, this.cy - 2, col, hit.heavy ? 9 : 6);
    bt.fx.num(this.x, this.y - this.h - 4, Math.max(1, Math.round(dmg)), hit.heavy ? '#ffd23a' : '#ffffff');
    if (hit.heavy || dmg >= 10) bt.shake(hit.shake || 3);
    SND.sfx(hit.heavy || dmg >= 9 ? 'hit2' : 'hit');
    if (this.hp <= 0) this.ko(src, bt, dir);
    return true;
  }
  ko(src, bt, dir = 1) {
    if (this.state === 'ko') return;
    this.hp = 0; this.state = 'ko'; this.act = null; this.koT = 0; this.inv = 9999; this.guard = false;
    for (const k in this.st) this.st[k] = 0;
    this.vx = dir * 170; this.vy = -240; this.onGround = false; this.freeze = 10;
    if (src && src.kos !== undefined && src !== this) src.kos++;
    bt.fx.hit(this.x, this.cy, '#ffffff', 14); bt.shake(5); SND.sfx('ko');
    if (this.decoy) { bt.fx.burst(this.x, this.cy, '#5be38a', 16); this.gone = true; MOVES.decoyPop(this, bt); }
    bt.onKO(this, src);
  }
  vanish(bt) { this.gone = true; bt.fx.burst(this.x, this.cy, '#bfefff', 10); }
  revive(x, y) {
    this.hp = this.maxHp; this.state = 'idle'; this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.act = null;
    this.inv = 120; this.koT = 0; this.gone = false; this.hitstun = 0; for (const k in this.st) this.st[k] = 0; this.bareT = 0; this.cd.spc = this.cd.pow = 0;
  }
  tickStatus(bt) {
    const s = this.st;
    for (const k in s) if (s[k] > 0) {
      s[k] = Math.max(0, s[k] - DT);
      if (k === 'bubble' && s[k] === 0 && this.pend) { const d = this.pend; this.pend = 0; this.hurt(this.pendSrc, { dmg: d, kb: [0, -200], st: 20, unblock: true, heavy: true }, bt); bt.fx.ring(this.x, this.cy, 18, '#bff6ff'); }
      if (k === 'time' && s[k] === 0 && this.pend) { const d = this.pend; this.pend = 0; this.hurt(this.pendSrc, { dmg: d, kb: [120, -150], st: 20, unblock: true, heavy: true }, bt); }
    }
    if (s.burn > 0 && this.alive) { this.hp -= 2.2 * DT; if (Math.random() < 0.4) bt.fx.puff(this.x + U.rnd(-4, 4), this.cy, U.pick(['#ffb03a', '#ff6a1f', '#ffe066'])); if (this.hp <= 0) this.ko(null, bt); }
    if (s.binary > 0 && Math.random() < 0.5) bt.fx.puff(this.x + U.rnd(-6, 6), this.cy + U.rnd(-10, 10), U.pick(['#ffd76a', '#fff3b0']));
    if (s.shock > 0 && Math.random() < 0.4) bt.fx.spark(this.x + U.rnd(-6, 6), this.cy + U.rnd(-8, 8), '#7fd8ff', 1);
  }

  /* ---------------- drawing ---------------- */
  pose() {
    if (this.state === 'ko') return ['ko', 0];
    if (this.act) return [this.act.anim || 'idle', this.act.frame || 0];
    if (this.state === 'hurt' || this.stunned()) return ['hurt', 0];
    if (this.guard) return ['guard', 0];
    if (!this.onGround) { if (this.flying) return ['fly', 0]; return [this.vy < 0 ? 'jump' : 'fall', 0]; }
    if (Math.abs(this.vx) > 25) return ['run', Math.floor(this.t * 12 * this.spdMul())];
    return ['idle', Math.floor(this.t * 2.5)];
  }
  draw(ctx, bt) {
    if (this.gone) return;
    const [pose, fr] = this.pose();
    const img = SPR.get(this.def, pose, fr, this.bareT > 0);
    const a = SPR.anchor(this.def), s = this.scale;
    let alpha = this.alpha;
    if (this.st.invis > 0) alpha = this.team === bt.viewTeam ? 0.35 : 0.12;
    if (this.inv > 0 && this.inv < 9000 && Math.floor(this.inv / 4) % 2) alpha *= 0.4;
    if (this.state === 'ko' && this.koT > 1.2 && (this.minion || this.removeOnKO)) alpha *= Math.max(0, 1 - (this.koT - 1.2) * 2);
    if (this.decoy) alpha *= 0.85;
    ctx.save(); ctx.globalAlpha = alpha;
    const x = Math.round(this.x), y = Math.round(this.y);
    ctx.translate(x, y); if (this.face < 0) ctx.scale(-1, 1);
    const dw = Math.round(img.width * s), dh = Math.round(img.height * s), dx = -Math.round(a.ox * s), dy = -Math.round(a.oy * s);
    if (this.st.binary > 0 || this.def.id === 'ged') { ctx.globalAlpha = alpha * 0.5; ctx.drawImage(SPR.white(img, this.def.id === 'ged' ? '#ffe9a0' : '#ffd76a'), dx - 1, dy, dw, dh); ctx.drawImage(SPR.white(img, '#ffe9a0'), dx + 1, dy, dw, dh); ctx.globalAlpha = alpha; }
    if (this.decoy) { ctx.globalAlpha = alpha * 0.4; ctx.drawImage(SPR.white(img, '#5be38a'), dx + 1, dy, dw, dh); ctx.globalAlpha = alpha; }
    ctx.drawImage(img, dx, dy, dw, dh);
    if (this.flashT > 0) ctx.drawImage(SPR.white(img), dx, dy, dw, dh);
    else if (this.st.time > 0) { ctx.globalAlpha = 0.45; ctx.drawImage(SPR.white(img, '#3dff9a'), dx, dy, dw, dh); }
    else if (this.st.slow > 0) { ctx.globalAlpha = 0.3; ctx.drawImage(SPR.white(img, '#7aa0ff'), dx, dy, dw, dh); }
    else if (this.st.burn > 0 && Math.floor(this.t * 10) % 2) { ctx.globalAlpha = 0.25; ctx.drawImage(SPR.white(img, '#ff8a1f'), dx, dy, dw, dh); }
    ctx.restore();
    // status overlays
    const cy = this.cy;
    if (this.st.web > 0) { ctx.strokeStyle = '#f4f4f4'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i < 4; i++) { const a2 = i * Math.PI / 4; ctx.moveTo(x - Math.cos(a2) * 9, cy - Math.sin(a2) * 11); ctx.lineTo(x + Math.cos(a2) * 9, cy + Math.sin(a2) * 11); } ctx.stroke(); }
    if (this.st.bubble > 0) { ctx.strokeStyle = 'rgba(180,240,255,0.9)'; ctx.fillStyle = 'rgba(120,210,255,0.18)'; ctx.beginPath(); ctx.arc(x, cy, this.h * 0.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    if (this.st.time > 0) { FONT.draw(ctx, '★', x, this.y - this.h - 10, { c: '#3dff9a', a: 'center' }); }
    if (this.st.shrink > 0 && Math.floor(this.t * 6) % 2) FONT.draw(ctx, '↓', x, this.y - this.h - 9, { c: '#ff6a6a', a: 'center', small: true });
  }
}
