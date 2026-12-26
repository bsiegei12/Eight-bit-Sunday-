/* fighter.js — one fighter: platform physics, the melee chain, guard and roll, taking hits, status effects,
   passives (rage, healing factor, spider-sense, kinetic charge, force field), pose blending and drawing.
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
/* the Sentry turns into the Void while his ultimate plays out */
const VOIDDEF = {};
for (const c of ROSTER) if (c.voidLook) VOIDDEF[c.id] = Object.assign({}, c, { look: c.voidLook });
/* status effects that hold a fighter still until they wear off, and what happens when they do */
const HOLD = { time: [120, -150, '#3dff9a'], bubble: [0, -200, '#bff6ff'], lift: [40, 420, '#ff2a4a'], void: [220, -260, '#ff2050'] };

let FID = 0;
class Fighter {
  constructor(id, o = {}) {
    this.uid = ++FID;
    this.def = CHAR[id]; this.id = id;
    const big = this.def.build === 'big', stat = statsOf(this.def, o.even);
    this.bw = big ? 20 : 12; this.bh = big ? 37 : 29;
    this.team = o.team || 1; this.human = o.human ?? -1;
    this.x = o.x ?? 240; this.y = o.y ?? 200; this.vx = 0; this.vy = 0; this.face = o.face || 1;
    this.maxHp = Math.round(stat.hp * (o.hpMul || 1)); this.hp = this.maxHp; this.atk = stat.dmg * (o.atkMul || 1); this.arm = stat.def;
    this.power = o.power || 0; this.pad = new Pad();
    this.ai = null; this.level = o.level || 'normal';
    this.state = 'idle'; this.t = 0; this.onGround = false; this.plat = null;
    this.air = this.def.airJumps; this.flyE = 1.2; this.coyote = 0; this.dropT = 0;
    this.act = null; this.combo = 0; this.hitstun = 0; this.freeze = 0; this.inv = 0; this.flashT = 0;
    this.guard = false; this.cd = { spc: 0, pow: 0, roll: 0 }; this.bareT = 0; this.armorT = 0; this.lastHit = 9; this.held = 0;
    this.st = { web: 0, shock: 0, time: 0, bubble: 0, slow: 0, burn: 0, shrink: 0, invis: 0, binary: 0, giant: 0, tiny: 0, bind: 0, lift: 0, void: 0, odin: 0 };
    this.pend = 0; this.scale = 1; this.alpha = 1;
    this.minion = !!o.minion; this.owner = o.owner || null; this.life = o.life; this.decoy = !!o.decoy;
    this.boss = !!o.boss; this.tag = o.tag || '';
    this.hits = 0; this.comboT = 0; this.dealt = 0; this.kos = 0; this.koT = 0; this.gone = false;
    this.w = this.bw; this.h = this.bh;
    this.kin = 0; this.senseCd = 1; this.fieldT = 1; this.fieldFx = 0; this.voidT = 0; this.ultInv = 0;
    this.rig = SPR.rig(); this.rigT = {};
    this.sq = 1; this.sqv = 0;   // squash and stretch: under 1 is squat, over 1 is tall
    this.bo = null;              // lantern gifts picked up between nights (court.js)
  }
  get alive() { return this.state !== 'ko' && !this.gone; }
  get cx() { return this.x; }
  get cy() { return this.y - this.h / 2; }
  get big() { return this.def.build === 'big'; }
  hurtbox() { return { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h }; }
  hand() { const s = this.scale; return { x: this.x + this.face * (this.big ? 14 : 10) * s, y: this.y - (this.big ? 26 : 20) * s }; }
  held2() { return this.st.time > 0 || this.st.bubble > 0 || this.st.void > 0; }
  stunned() { return this.st.web > 0 || this.st.shock > 0 || this.st.bind > 0 || this.st.lift > 0 || this.held2() || this.held > 0; }
  dmgMul() {
    let m = this.atk;
    if (this.st.binary) m *= 1.5; if (this.st.giant) m *= 1.7; if (this.st.shrink) m *= 0.5; if (this.st.odin) m *= 1.2;
    if (this.def.passive === 'rage') m *= 1 + 0.55 * (1 - this.hp / this.maxHp);
    if (this.bo) m *= 1 + this.bo.dmg;
    if (this.gloom) m *= 1.3;
    return m;
  }
  defMul() { let m = this.arm; if (this.st.giant) m *= 0.5; if (this.st.invis) m *= 0.5; if (this.st.binary) m *= 0.8; if (this.st.odin) m *= 0.85; if (this.bo) m *= 1 - this.bo.arm; return m; }
  spdMul() { let m = 1; if (this.st.slow) m *= 0.55; if (this.st.binary) m *= 1.2; if (this.st.giant) m *= 0.88; if (this.bo) m *= 1 + this.bo.spd; return m; }
  armored() { return this.armorT > 0 || this.st.giant > 0 || this.st.binary > 0; }
  actionable() { return this.alive && this.state !== 'hurt' && !this.stunned() && !this.act; }
  drawDef() { return this.voidT > 0 && VOIDDEF[this.id] ? VOIDDEF[this.id] : this.def; }

  /* ---------------- per-step update ---------------- */
  update(bt) {
    if (this.gone) return;
    this.t += DT;
    if (this.freeze > 0) { this.freeze--; return; }
    this.tickStatus(bt);
    // visual timers keep running while a fighter is held in place
    if (this.flashT > 0) this.flashT--;
    if (this.fieldFx > 0) this.fieldFx -= DT;
    if (this.held2()) return;
    if (this.st.lift > 0) { this.vx = 0; this.vy = 0; this.onGround = false; if (this.y - this.h > 30) this.y -= 24 * DT; this.animate(); return; }
    if (this.life !== undefined && this.alive) { this.life -= DT; if (this.life <= 0) { this.vanish(bt); return; } }
    if (this.inv > 0) this.inv--;
    if (this.ultInv > 0) this.ultInv--;
    if (this.armorT > 0) this.armorT -= DT;
    if (this.bareT > 0) this.bareT -= DT;
    if (this.held > 0) this.held--;
    if (this.senseCd > 0) this.senseCd -= DT;
    if (this.fieldT > 0) this.fieldT -= DT;
    if (this.voidT > 0) this.voidT -= DT;
    if (this.comboT > 0 && --this.comboT === 0) this.hits = 0;
    this.lastHit += DT;
    for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] -= DT * (this.bo ? 1 + this.bo.cd : 1);
    if (this.alive) this.power = Math.min(100, this.power + DT * (this.human >= 0 ? 1.4 : 1.1));
    if (bt.opts.infPow && this.human >= 0) this.power = 100;
    if (bt.opts.infHP && this.human >= 0 && this.alive) this.hp = this.maxHp;
    if (this.def.passive === 'regen' && this.alive && this.lastHit > 1.2) this.hp = Math.min(this.maxHp, this.hp + 3.2 * DT);
    const sc = this.st.giant > 0 ? 2 : this.st.tiny > 0 ? 0.45 : this.st.shrink > 0 ? 0.6 : 1;
    this.scale = U.approach(this.scale, sc, DT * 4);
    this.w = this.bw * this.scale; this.h = this.bh * this.scale;
    const p = this.pad;

    if (this.state === 'ko') { this.koT += DT; this.physics(bt, 0); this.animate(); return; }
    if (this.state === 'hurt') {
      if (--this.hitstun <= 0) this.state = 'idle';
      this.physics(bt, 0); this.animate(); return;
    }
    if (this.stunned()) { this.guard = false; this.act = null; this.physics(bt, 0); this.animate(); return; }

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
      else if (this.onGround || this.coyote > 0) { this.vy = -this.def.jump * (this.st.giant ? 1.1 : 1); this.onGround = false; this.coyote = 0; this.sq = 1.2; SND.sfx('jump'); bt.fx.dust(this.x, this.y, 4); }
      else if (this.air > 0) { this.air--; this.vy = -this.def.jump * 0.92; this.sq = 1.15; SND.sfx('jump'); bt.fx.ring(this.x, this.y - 2, 9, '#ffffff', 0.25, 1); }
    }
    this.flying = false;
    if (!this.onGround && this.def.fly && p.h.jump && !p.p.jump && !this.act) {
      if (this.flyE > 0) { this.vy = Math.max(-150, this.vy - 1700 * DT); this.flyE -= DT; this.flying = true; if (Math.random() < 0.35) bt.fx.puff(this.x, this.y, this.def.id === 'torch' ? '#ffb03a' : this.def.look.handGlow || '#bfefff'); }
      else if (this.vy > 45) { this.vy = 45; this.flying = true; }
    }
    if (!this.onGround && p.h.down && this.vy > 0 && !this.act) this.vy += 700 * DT;

    // running
    const mv = (p.h.right ? 1 : 0) - (p.h.left ? 1 : 0);
    let tvx = 0; const acc = this.onGround ? 1900 : 1150;
    if (free && !this.guard) { tvx = mv * this.def.spd * this.spdMul(); if (mv) this.face = mv; }
    if (this.act && this.act.move) { tvx = mv * this.def.spd * 0.35; }
    if (!this.act || this.act.move) this.vx = U.approach(this.vx, tvx, acc * DT);

    // attacks
    if (this.alive) this.attackInput(bt);
    if (this.act) { const a = this.act; if (MOVES[a.kind].update(this, a, bt) === false && this.act === a) this.act = null; }
    this.physics(bt, this.act && this.act.noGrav ? -1 : 1);
    this.animate();
  }
  /* ease the skeleton toward the pose of the moment */
  animate() {
    const [pose, fr] = this.pose();
    SPR.target(pose, fr, this.rigT);
    const k = pose === 'ko' ? 0.16 : pose === 'hurt' ? 0.5 : this.act ? (this.act.kind === 'melee' ? 0.62 : 0.5) : pose === 'run' ? 0.45 : 0.3;
    SPR.approach(this.rig, this.rigT, k, pose === 'run' || pose === 'ko' ? 0 : this.act ? 0.24 : 0.34);
    this.sqv = (this.sqv + (1 - this.sq) * 0.24) * 0.72; this.sq += this.sqv;
    if (this.state === 'hurt' && this.fxOn && Math.hypot(this.vx, this.vy) > 230) this.fxOn.puff(this.x + U.rnd(-4, 4), this.cy + U.rnd(-7, 7), '#ffffff');
  }

  attackInput(bt) {
    const p = this.pad, d = this.def;
    const free = !this.act;
    if (p.p.ult && d.ult && this.power >= 100 && (free || (this.act && this.act.kind === 'melee'))) {
      this.act = null; this.power = 0; this.combo = 0;
      bt.superFreeze(this, d.ult.name);
      this.act = MOVES.start(this, d.ult, bt, true);
      // an ultimate cannot be knocked out of its wind-up
      if (this.act) this.ultInv = (this.act.wind || 12) + 8;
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
    this.fxOn = bt.fx;
    const S = bt.stage, gm = bt.opts.grav || 1;
    if (g !== -1) this.vy = Math.min(MAX_FALL * (gm < 1 ? 0.6 : 1), this.vy + GRAV * gm * DT);
    if (this.onGround && (!this.act || !this.act.keepVx) && this.state !== 'ko') {
      const fr = this.state === 'hurt' ? 500 : 1500;
      if (this.act || this.guard || this.state === 'hurt' || this.stunned()) this.vx = U.approach(this.vx, 0, fr * DT);
    }
    if (this.state === 'ko' && this.onGround) this.vx = U.approach(this.vx, 0, 600 * DT);
    const py = this.y;
    this.x += this.vx * DT; this.y += this.vy * DT;
    if (this.dropT > 0) this.dropT -= DT;
    const hw = this.w / 2;
    if (this.x < S.left + hw) { this.x = S.left + hw; if (this.state === 'hurt' && Math.abs(this.vx) > 150) { this.vx = -this.vx * 0.4; bt.fx.dust(this.x, this.cy, 3); bt.fx.hit(this.x, this.cy, '#ffffff', 3); } else this.vx = Math.max(0, this.vx); }
    if (this.x > S.right - hw) { this.x = S.right - hw; if (this.state === 'hurt' && Math.abs(this.vx) > 150) { this.vx = -this.vx * 0.4; bt.fx.dust(this.x, this.cy, 3); bt.fx.hit(this.x, this.cy, '#ffffff', 3); } else this.vx = Math.min(0, this.vx); }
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
    if (!was && this.vy > 200) { bt.fx.dust(this.x, this.y, this.big ? 7 : 3); if (this.vy > 330) { SND.sfx('land'); if (this.big || this.state === 'hurt') bt.fx.shock(this.x, this.y, this.big ? 16 : 10, '#ffffff'); } }
    if (this.state === 'hurt' && this.vy > 260 && this.hitstun > 4) { this.vy = -this.vy * 0.3; this.y -= 1; return; }
    if (!was) this.sq = U.clamp(1 - this.vy / 1900, 0.72, 0.98);
    this.vy = 0; this.onGround = true; this.air = this.def.airJumps + (this.bo ? this.bo.air : 0); this.flyE = 1.2;
  }

  /* ---------------- getting hit ---------------- */
  hurt(src, hit, bt) {
    if (!this.alive || this.inv > 0 || this.ultInv > 0 || this.st.tiny > 0) return false;
    const dir = hit.dir || U.sign(this.x - (hit.fx ?? src.x));
    if (this.act && this.act.kind === 'counter' && this.act.live) { MOVES.counterFire(this, this.act, bt, src); return false; }
    // spider-sense: sometimes he is simply not there when the hit lands
    if (this.def.passive === 'sense' && this.senseCd <= 0 && !hit.unblock && !hit.raw && this.state !== 'hurt' && !this.stunned() && Math.random() < (this.human >= 0 ? 0.3 : 0.25)) {
      this.senseCd = 3.5; this.inv = 16; this.act = null; this.guard = false;
      this.vx = dir * 230; this.vy = -210; this.onGround = false;
      for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i - 2.5) * 0.45; bt.fx.line(this.x + Math.cos(a) * 5, this.y - this.h - 1 + Math.sin(a) * 5, this.x + Math.cos(a) * 11, this.y - this.h - 1 + Math.sin(a) * 11, '#ffe27a', 12); }
      bt.fx.text(this.x, this.y - this.h - 14, 'SPIDER-SENSE!', '#ffe27a'); SND.sfx('whiff');
      return false;
    }
    const atk = src && src.dmgMul ? src.dmgMul() : 1;
    let dmg = hit.raw ? hit.dmg : hit.dmg * atk * this.defMul();
    if (this.decoy) dmg = this.hp + 1;
    if (this.guard && !hit.unblock && U.sign((hit.fx ?? src.x) - this.x) === this.face) {
      dmg *= 0.15; this.hp -= dmg; this.vx = dir * 90; this.freeze = 3; if (src && src.freeze !== undefined) src.freeze = 3;
      bt.fx.spark(this.x + this.face * 6, this.cy, '#9fd8ff', 5); bt.fx.flare(this.x + this.face * 7, this.cy, 10, '#9fd8ff', 0.2); SND.sfx('block');
      this.power = Math.min(100, this.power + dmg * 2);
      if (this.def.passive === 'kinetic') this.kin = Math.min(40, this.kin + dmg * 3);
      if (this.hp <= 0) this.ko(src, bt, dir);
      return true;
    }
    // Doom's personal force field shrugs off one blow every few seconds
    if (this.def.passive === 'field' && this.fieldT <= 0 && !hit.raw && !this.minion) {
      this.fieldT = 8; this.fieldFx = 0.45; this.inv = 6; this.freeze = 3; if (src && src.freeze !== undefined) src.freeze = 3;
      bt.fx.ring(this.x, this.cy, this.h * 0.75, '#5dff9a', 0.4, 2.5); bt.fx.spark(this.x - dir * 8, this.cy, '#5dff9a', 6);
      bt.fx.text(this.x, this.y - this.h - 12, 'FORCE FIELD', '#5dff9a'); SND.sfx('block');
      return false;
    }
    this.hp -= dmg; this.lastHit = 0; this.flashT = 6;
    if (this.def.passive === 'kinetic') this.kin = Math.min(40, this.kin + dmg * 0.5);
    if (src && src.dealt !== undefined) { src.dealt += dmg; src.power = Math.min(100, src.power + dmg * (src.human >= 0 ? 1.1 : 0.9)); }
    this.power = Math.min(100, this.power + dmg * 0.6);
    if (src && src.bo && src.alive && src !== this) {
      const b = src.bo;
      if (b.leech) src.hp = Math.min(src.maxHp, src.hp + dmg * b.leech);
      if (b.pow) src.power = Math.min(100, src.power + dmg * b.pow);
      if (b.ember) this.st.burn = Math.max(this.st.burn, b.ember);
    }
    if (this.bo && this.bo.thorns && src && src.hurt && src !== this && src.alive && !hit.thorn && Math.abs(src.x - this.x) < 60) src.hurt(this, { dmg: dmg * this.bo.thorns, raw: true, kb: [60, -40], st: 8, thorn: true, unblock: true, noFreeze: true, dir: -dir }, bt);
    const hs = hit.hs ?? (hit.heavy ? 7 : 4);
    this.freeze = hs; if (src && src.freeze !== undefined && !hit.noFreeze) src.freeze = Math.max(src.freeze, hs);
    if (src && src.hits !== undefined) { src.hits = (this.state === 'hurt' || this.stunned()) && src.comboT > 0 ? src.hits + 1 : 1; src.comboT = 70; }
    const big = this.st.shrink ? 1.3 : 1, wt = this.def.weight * (this.st.giant ? 2.5 : 1);
    if (this.armored() && !hit.heavy && !hit.unblock) {
      this.vx += dir * 30;
    } else if (!this.held2() && !this.st.lift) {
      this.act = null; this.guard = false; this.state = 'hurt';
      this.hitstun = Math.round((hit.st || 14) * (this.boss ? 0.6 : 1));
      this.vx = dir * hit.kb[0] * big / wt; this.vy = hit.kb[1] * big / Math.max(1, wt * 0.8);
      if (this.vy < -40) this.onGround = false;
      if (this.boss && this.vy < -150) this.vy *= 0.6;
      this.rig.lean -= 6;
    }
    if (hit.status) for (const k in hit.status) {
      if (k === 'pull') { this.vx = U.sign(src.x - this.x) * 330; this.vy = -140; this.hitstun = 18; this.state = 'hurt'; }
      else this.st[k] = Math.max(this.st[k], hit.status[k]);
    }
    if (hit.heavy || dmg >= 10) { this.sq = 0.84; bt.kick = Math.max(bt.kick, Math.min(0.09, 0.02 + dmg * 0.0035)); }
    const col = hit.heavy ? '#ffe066' : '#ffffff';
    bt.fx.hit(this.x - dir * 2, this.cy - 2, col, hit.heavy ? 10 : 6);
    bt.fx.num(this.x, this.y - this.h - 4, Math.max(1, Math.round(dmg)), hit.heavy ? '#ffd23a' : '#ffffff', dmg >= 14);
    if (hit.heavy || dmg >= 10) bt.shake(hit.shake || 3);
    SND.sfx(hit.heavy || dmg >= 9 ? 'hit2' : 'hit');
    if (this.hp <= 0) this.ko(src, bt, dir);
    return true;
  }
  ko(src, bt, dir = 1) {
    if (this.state === 'ko') return;
    this.hp = 0; this.state = 'ko'; this.act = null; this.koT = 0; this.inv = 9999; this.guard = false;
    for (const k in this.st) this.st[k] = 0;
    this.vx = dir * 170; this.vy = -240; this.onGround = false; this.freeze = 10; this.voidT = 0;
    if (src && src.kos !== undefined && src !== this) src.kos++;
    bt.fx.hit(this.x, this.cy, '#ffffff', 14); bt.fx.ring(this.x, this.cy, 24, '#ffffff', 0.4, 3); bt.shake(5); SND.sfx('ko');
    if (this.decoy) { bt.fx.burst(this.x, this.cy, '#5be38a', 16); this.gone = true; MOVES.decoyPop(this, bt); }
    bt.onKO(this, src);
  }
  vanish(bt) { this.gone = true; bt.fx.burst(this.x, this.cy, '#bfefff', 10); }
  revive(x, y) {
    this.hp = this.maxHp; this.state = 'idle'; this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.act = null;
    this.inv = 120; this.koT = 0; this.gone = false; this.hitstun = 0; for (const k in this.st) this.st[k] = 0; this.bareT = 0; this.cd.spc = this.cd.pow = 0;
    this.rig = SPR.rig(); this.kin = 0;
  }
  tickStatus(bt) {
    const s = this.st;
    for (const k in s) if (s[k] > 0) {
      s[k] = Math.max(0, s[k] - DT);
      if (s[k] === 0 && HOLD[k] && this.pend) {
        const d = this.pend, [kx, ky, col] = HOLD[k]; this.pend = 0;
        this.hurt(this.pendSrc, { dmg: d, kb: [kx, ky], st: 22, unblock: true, heavy: true, shake: 6 }, bt);
        bt.fx.ring(this.x, this.cy, 20, col, 0.4, 2.5); bt.fx.flare(this.x, this.cy, 26, col, 0.35);
        if (k === 'void') bt.fx.explosion(this.x, this.cy, 14, '#ff2050');
      }
    }
    if (s.burn > 0 && this.alive) { this.hp -= 2.2 * DT; if (Math.random() < 0.5) bt.fx.puff(this.x + U.rnd(-4, 4), this.cy + U.rnd(-6, 8), U.pick(['#ffb03a', '#ff6a1f', '#ffe066'])); if (this.hp <= 0) this.ko(null, bt); }
    if (s.odin > 0 && Math.random() < 0.3) { const a = U.rnd(0, TAU), r = this.h * 0.5; bt.fx.bolt(this.x + Math.cos(a) * r * 0.4, this.cy + Math.sin(a) * r, this.x + Math.cos(a) * r, this.cy + Math.sin(a) * r * 1.3, U.pick(['#ffe27a', '#bff6ff', '#ffffff']), 0.1, 0.6); }
    if (s.binary > 0 && Math.random() < 0.6) bt.fx.puff(this.x + U.rnd(-6, 6), this.cy + U.rnd(-10, 10), U.pick(['#ffd76a', '#fff3b0', '#ff9b2f']));
    if (s.shock > 0 && Math.random() < 0.4) bt.fx.bolt(this.x + U.rnd(-6, 6), this.cy + U.rnd(-9, 3), this.x + U.rnd(-6, 6), this.cy + U.rnd(-3, 9), '#7fd8ff', 0.08, 0.5);
    if (s.lift > 0 && Math.random() < 0.6) bt.fx.puff(this.x + U.rnd(-8, 8), this.cy + U.rnd(-10, 10), U.pick(['#ff2a4a', '#c8102e', '#ff6a8a']));
  }

  /* ---------------- drawing ---------------- */
  pose() {
    if (this.state === 'ko') return ['ko', 0];
    if (this.st.lift > 0) return ['fall', 0];
    if (this.act) return [this.act.anim || 'idle', this.act.frame || 0];
    if (this.state === 'hurt' || this.stunned()) return ['hurt', 0];
    if (this.guard) return ['guard', 0];
    if (!this.onGround) { if (this.flying) return ['fly', 0]; return [this.vy < 0 ? 'jump' : 'fall', 0]; }
    if (Math.abs(this.vx) > 25) return ['run', this.t * 12 * this.spdMul()];
    return ['idle', this.t * 1.6];
  }
  alphaNow(bt) {
    let a = this.alpha;
    if (this.st.invis > 0) a = this.team === bt.viewTeam ? 0.35 : 0.12;
    if (this.inv > 0 && this.inv < 9000 && this.state !== 'ko' && Math.floor(this.inv / 4) % 2) a *= 0.45;
    if (this.state === 'ko' && this.koT > 1.2 && (this.minion || this.removeOnKO)) a *= Math.max(0, 1 - (this.koT - 1.2) * 2);
    if (this.decoy) a *= 0.85;
    return a;
  }
  place(c) {
    /* a fighter caught in hit-stop rattles in place; squash keeps the body's volume */
    const j = this.freeze > 0 && this.state === 'hurt' ? (this.freeze % 2 ? 1 : -1) * Math.min(1.5, this.freeze * 0.22) : 0, w = 1 / Math.sqrt(this.sq);
    c.translate(this.x + j, this.y); c.scale(this.face * this.scale * w, this.scale * this.sq);
  }
  draw(c, bt) {
    if (this.gone) return;
    const a = this.alphaNow(bt); if (a <= 0.01) return;
    const def = this.drawDef(), o = { t: this.t, bare: this.bareT > 0 };
    c.save(); c.globalAlpha = a; this.place(c);
    SPR.draw(c, def, this.rig, o);
    let tint = null, ta = 0;
    if (this.flashT > 0) { tint = '#ffffff'; ta = 0.5 * this.flashT / 6; }
    else if (this.st.time > 0) { tint = '#3dff9a'; ta = 0.4; }
    else if (this.st.void > 0) { tint = '#14060c'; ta = 0.55; }
    else if (this.st.slow > 0) { tint = '#7aa0ff'; ta = 0.28; }
    else if (this.st.burn > 0) { tint = '#ff8a1f'; ta = 0.18 + Math.sin(this.t * 20) * 0.08; }
    else if (this.st.shock > 0 && Math.floor(this.t * 30) % 2) { tint = '#bfefff'; ta = 0.5; }
    if (tint) { c.globalAlpha = a * ta; SPR.draw(c, def, this.rig, { t: this.t, bare: o.bare, tint }); }
    c.restore();
    this.drawStatus(c);
  }
  drawStatus(c) {
    const x = this.x, cy = this.cy, h = this.h, s = this.st;
    if (s.web > 0) {
      c.save(); c.strokeStyle = '#f4f4f4'; c.lineWidth = 0.6; c.globalAlpha = Math.min(1, s.web * 3);
      c.beginPath(); for (let i = 0; i < 5; i++) { const a = i * Math.PI / 5 + 0.2; c.moveTo(x - Math.cos(a) * 9, cy - Math.sin(a) * h * 0.45); c.lineTo(x + Math.cos(a) * 9, cy + Math.sin(a) * h * 0.45); } c.stroke();
      c.lineWidth = 0.4; c.beginPath(); c.ellipse(x, cy, 5, h * 0.25, 0, 0, TAU); c.ellipse(x, cy, 8, h * 0.42, 0, 0, TAU); c.stroke(); c.restore();
    }
    if (s.bubble > 0) {
      const r = h * 0.72; c.save();
      const gr = c.createRadialGradient(x - r * 0.3, cy - r * 0.4, r * 0.1, x, cy, r); gr.addColorStop(0, 'rgba(230,252,255,0.45)'); gr.addColorStop(0.7, 'rgba(120,210,255,0.12)'); gr.addColorStop(1, 'rgba(160,230,255,0.4)');
      c.fillStyle = gr; c.beginPath(); c.arc(x, cy, r, 0, TAU); c.fill(); c.strokeStyle = 'rgba(200,245,255,0.9)'; c.lineWidth = 0.6; c.stroke(); c.restore();
    }
    if (s.bind > 0) {
      c.save(); c.lineWidth = 1.1; c.strokeStyle = '#ff4a2a';
      for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(x, cy - h * 0.25 + i * h * 0.25, 9, 2.4, Math.sin(this.t * 3 + i) * 0.15, 0, TAU); c.stroke(); }
      c.restore();
    }
    if (s.void > 0) {
      c.save(); c.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const bx = x + (i - 2) * 5, k = Math.min(1, (1.7 - s.void) * 4), top = this.y - h * (0.2 + 0.18 * (i % 3)) * k, sw = Math.sin(this.t * 6 + i * 1.7) * 6;
        c.beginPath(); c.moveTo(bx, this.y + 2); c.bezierCurveTo(bx + sw, this.y - h * 0.3, x - sw, top + 6, x + (i - 2) * 2, top);
        c.lineWidth = 3.2 - (i % 2); c.strokeStyle = '#05030a'; c.stroke(); c.lineWidth = 0.6; c.strokeStyle = '#3a0a1a'; c.stroke();
      }
      c.restore();
    }
  }
  drawGlow(g, bt) {
    if (this.gone) return;
    const a = this.alphaNow(bt); if (a <= 0.01) return;
    const def = this.drawDef(), m = this.act && this.act.m, charging = !!(m && this.act.kind !== 'melee' && this.act.t < (this.act.wind || 12) + 8);
    const o = { glow: true, t: this.t, bare: this.bareT > 0, kin: this.kin, power: charging, powerC: m && (m.color || (m.pk && TRAIL[m.pk] && TRAIL[m.pk][0]) || def.look.handGlow) || '#ffffff' };
    if (this.st.binary > 0) o.aura = 'binary';
    else if (this.st.odin > 0) o.aura = 'odin';
    else if (this.def.passive === 'rage' && this.hp < this.maxHp * 0.5 && this.alive) o.aura = 'rage';
    if (this.state === 'ko') { o.aura = null; o.power = false; }
    g.save(); g.globalAlpha = a; this.place(g);
    SPR.draw(g, def, this.rig, o);
    if (this.st.binary > 0 || this.st.odin > 0 || this.def.id === 'ged' || this.voidT > 0) {
      const odin = this.st.odin > 0 && !(this.st.binary > 0);
      g.globalAlpha = a * (this.st.binary > 0 ? 0.32 : odin ? 0.2 + Math.sin(this.t * 10) * 0.06 : this.def.id === 'ged' ? 0.05 : 0.18);
      SPR.draw(g, def, this.rig, { t: this.t, bare: o.bare, tint: this.voidT > 0 ? '#ff2050' : odin ? '#ffe27a' : this.def.id === 'ged' ? '#ffe9a0' : '#ffd76a' });
    }
    if (this.decoy) { g.globalAlpha = a * 0.3; SPR.draw(g, def, this.rig, { t: this.t, bare: o.bare, tint: '#5be38a' }); }
    g.restore();
    const x = this.x, cy = this.cy, h = this.h, s = this.st;
    if (s.odin > 0 && this.alive) { GFX.dot(g, x, cy, h * 0.95, '#ffd76a', 0.16 * a); GFX.ring(g, x, cy, h * 0.7 + Math.sin(this.t * 6) * 2, 0.8, '#fff3b0', 0.35 * a); }
    if (this.fieldFx > 0) { const k = this.fieldFx / 0.45; FXDRAW.rune(g, x, cy, h * 0.8, '#5dff9a', k * 0.8, this.t, false); GFX.dot(g, x, cy, h, '#3aff7a', k * 0.28); }
    else if (this.def.passive === 'field' && this.fieldT <= 0 && this.alive && !this.minion) GFX.ring(g, x, cy, h * 0.62, 0.6, '#5dff9a', 0.12 + Math.sin(this.t * 3) * 0.05);
    if (s.time > 0) FXDRAW.rune(g, x, cy, h * 0.62, '#3dff9a', Math.min(1, s.time * 2), this.t * 0.6, false);
    if (s.bubble > 0) GFX.ring(g, x, cy, h * 0.72, 1.6, '#9fe8ff', 0.6);
    if (s.bind > 0) { GFX.dot(g, x, cy, h * 0.6, '#ff3a2a', 0.45); for (let i = 0; i < 3; i++) GFX.ring(g, x, cy - h * 0.25 + i * h * 0.25, 7, 1, '#ff6a3a', 0.5); }
    if (s.lift > 0) GFX.dot(g, x, cy, h * 0.9, '#ff2a4a', 0.45 + Math.sin(this.t * 8) * 0.1);
    if (s.void > 0) { GFX.dot(g, x, this.y, h * 0.8, '#ff2050', 0.35); GFX.dot(g, x, cy, h * 0.5, '#7a1aff', 0.25); }
    if (s.giant > 0) GFX.dot(g, x, cy, h * 0.4, '#ff6a6a', 0.12);
  }
}
