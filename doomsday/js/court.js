/* court.js — THE HOLLOW COURT: an original mode with its own cast. One Lamplighter holds the last lamp in the city
   through seven nights (or as many as they can, in Endless). Every night brings the Court's servants and one of the
   Court itself; every morning brings a choice of three gifts that change how the next night is fought. */
'use strict';

const NIGHTS = [
  { title: 'THE FIRST LAMP', waves: [[['snuffer', 3]], [['snuffer', 4]]], boss: [] },
  { title: 'FLOWERS AT THE DOOR', waves: [[['snuffer', 3], ['clerk', 1]]], boss: ['mournglory'] },
  { title: 'THE WINDOW STEPS DOWN', waves: [[['snuffer', 3], ['clerk', 2]]], boss: ['vitrine'] },
  { title: 'SCRAP AND RAIN', waves: [[['snuffer', 5]]], boss: ['rustmother'] },
  { title: 'COURT IS IN SESSION', waves: [[['clerk', 4], ['snuffer', 1]]], boss: ['magink'] },
  { title: 'NO QUIET STREETS', waves: [[['snuffer', 4], ['clerk', 2]]], boss: ['vitrine', 'mournglory'] },
  { title: 'THE LONG NIGHT', waves: [[['snuffer', 4], ['clerk', 3]]], boss: ['noctille'] },
];
/* what each gift does: a number adds to that part of the hero's `bo`; `get` runs once */
const GIFTS = [
  { id: 'wick', name: 'LONG WICK', text: '+25% HEALTH, AND HEAL TO FULL', col: '#ff7a6a', icon: 'heart', get: p => { p.maxHp = Math.round(p.maxHp * 1.25); p.hp = p.maxHp; } },
  { id: 'edge', name: 'BRASS KNUCKLES', text: '+18% DAMAGE', col: '#ffb04a', icon: 'fist', add: { dmg: 0.18 } },
  { id: 'clock', name: 'FAST CLOCK', text: 'SPECIALS RECHARGE 30% FASTER', col: '#7ad8ff', icon: 'clock', add: { cd: 0.3 } },
  { id: 'boots', name: 'RAIN BOOTS', text: '+12% SPEED AND ONE MORE AIR JUMP', col: '#8fe8e0', icon: 'boot', add: { spd: 0.12, air: 1 } },
  { id: 'soup', name: 'WARM SOUP', text: 'HEAL FOR 9% OF THE DAMAGE YOU DEAL', col: '#6adf8a', icon: 'bowl', add: { leech: 0.09 } },
  { id: 'ember', name: 'EMBER GLOVES', text: 'YOUR HITS SET ENEMIES ON FIRE', col: '#ff8a2a', icon: 'flame', add: { ember: 1.6 } },
  { id: 'coat', name: 'HEAVY COAT', text: 'TAKE 15% LESS DAMAGE', col: '#a8b4d8', icon: 'shield', add: { arm: 0.15 } },
  { id: 'nettle', name: 'NETTLE CUFFS', text: 'ENEMIES THAT HIT YOU UP CLOSE GET 40% BACK', col: '#b07aff', icon: 'thorn', add: { thorns: 0.4 } },
  { id: 'match', name: 'BOX OF MATCHES', text: 'YOUR ULTIMATE CHARGES MUCH FASTER', col: '#ffe06a', icon: 'spark', add: { pow: 0.6 } },
  { id: 'friend', name: 'KNOCK AT THE DOOR', text: 'ANOTHER LAMPLIGHTER JOINS YOU', col: '#ffd23a', icon: 'friend', once: 2 },
  { id: 'life', name: 'SPARE KEY', text: '+1 EXTRA LIFE', col: '#ff9ac0', icon: 'key' },
  { id: 'oil', name: 'WHALE-FREE OIL', text: 'THE LAMP DIMS HALF AS FAST AND HEALS TWICE AS MUCH', col: '#ffc46a', icon: 'drop', once: 1 },
];

class CourtMode extends Mode {
  constructor(cfg) {
    super(cfg); this.music = 'court'; this.lives = Math.max(1, this.D.lives - 1); this.night = 0; this.cleared = 0;
    this.lamp = { x: 240, y: 236, armed: true, fuel: 1 }; this.oil = 1; this.relight = 0; this.have = {}; this.friends = []; this.bosses = []; this.choice = null; this.sway = 0;
  }
  setup(bt) {
    INP.twoP = false; this.lamp.y = bt.stage.floor; this.bt = bt;
    this.res = resolveOf(this.cfg.hero);
    this.p = this.hero(bt, this.cfg.hero, 200, { hpMul: this.res.hpMul * 1.25 });
    this.p.bo = { dmg: 0, spd: 0, cd: 0, leech: 0, ember: 0, thorns: 0, pow: 0, arm: 0, air: 0 };
    this.dusk(bt);
  }
  get plan() {
    if (this.night <= NIGHTS.length) return NIGHTS[this.night - 1];
    /* endless: the Court stops taking turns */
    const n = this.night - NIGHTS.length, k = Math.min(3, 1 + Math.floor(n / 2));
    return this._plan && this._plan.n === this.night ? this._plan : (this._plan = { n: this.night, title: 'NIGHT WITHOUT END', waves: [[['snuffer', 3 + Math.min(3, n)], ['clerk', 2 + Math.min(2, n)]]], boss: U.shuffle(HOLLOW_COURT.slice()).slice(0, k) });
  }
  get grow() { return 1 + (this.night - 1) * 0.045 + Math.max(0, this.night - 7) * 0.12; }
  /* the Court's early callers are gentler */
  get ease() { return Math.min(1, 0.66 + this.night * 0.07); }
  dusk(bt) {
    this.night++; this.wave = 0; this.bosses = []; this.phase = 'dusk'; this.lamp.armed = true; this.lamp.fuel = 1;
    bt.say('NIGHT ' + this.night, '#ffd890', 2.2, true); this.sub = 2.6; SND.play('court');
    for (const f of this.friends) if (!f.alive) { f.revive(U.rnd(200, 280), 60); bt.fx.portal(f.x, 44, '#ffd23a'); }
    this.later(bt.t + 2.4, () => this.next(bt));
  }
  next(bt) {
    const P = this.plan;
    if (this.wave < P.waves.length) {
      const w = P.waves[this.wave++]; let k = 0; this.phase = 'wave';
      for (const [id, n] of w) for (let i = 0; i < n; i++, k++) this.q.push({ t: bt.t + 0.3 + k * 0.75, spawn: true, fn: () => this.send(bt, id, { side: this.sway++ % 2 }) });
    } else if (P.boss.length) {
      this.phase = 'boss'; this.addT = 9;
      bt.say(P.boss.map(b => CHAR[b].name).join(' AND '), '#d8b8ff', 2.2); SND.play('boss');
      const n = P.boss.length;
      P.boss.forEach((id, i) => this.q.push({ t: bt.t + 0.5 + i * 0.6, spawn: true, fn: () => {
        const f = this.send(bt, id, { boss: true, level: this.D.boss, side: i % 2 ? 0 : 1, hpMul: this.D.bossHp * this.res.foeK * (n > 1 ? 0.72 : 1) * this.grow * this.ease, atkMul: this.res.foeK * (n > 1 ? 0.85 : 1) * this.ease }); f.keep = true; this.bosses.push(f);
      } }));
    } else this.dawn(bt);
  }
  send(bt, id, o) {
    const f = this.drop(bt, id, Object.assign({ level: this.D.minion, hpMul: this.D.hp * this.grow, atkMul: 0.9 + (this.grow - 1) * 0.6 }, o));
    if (!o.boss && Math.random() < 0.7) f.ai.goal = this.lamp;
    return f;
  }
  dawn(bt) {
    this.cleared = this.night; this.phase = 'dawn'; this.koOthers(bt, 2); this.lamp.fuel = 1; this.lamp.armed = true;
    const best = Store.get('courtBest', 0); if (this.cleared > best) Store.set('courtBest', this.cleared);
    if (this.night >= NIGHTS.length && !this.cfg.endless) {
      bt.slow = 1.2; bt.say('DAWN', '#ffe2a8', 2.8, true); SND.play('victory');
      return this.finish({ kind: 'court', win: true, title: 'THE SUN CAME UP', sub: 'SEVEN NIGHTS, AND THE LAMP IS STILL LIT.', winner: this.p }, 3);
    }
    bt.say('THE LAMP HOLDS', '#8fe8e0', 1.6); SND.sfx('coin');
    this.later(bt.t + 1.9, () => this.offer(bt));
  }

  /* ---------- the choice of gifts ---------- */
  offer(bt) {
    if (this.result) return;
    const pool = U.shuffle(GIFTS.filter(g => !(g.once && (this.have[g.id] || 0) >= g.once)));
    this.choice = { cards: pool.slice(0, 3), i: 1, t: 0 }; SND.sfx('summon'); document.body.classList.add('paused');
  }
  rect(k) { return { x: W / 2 - 189 + k * 128, y: 78, w: 122, h: 122 }; }
  choose(ev) {
    const C = this.choice, P = INP.ptr; C.t += DT; if (C.t < 0.35) return;
    if (ev.left || ev.right) { C.i = (C.i + (ev.left ? 2 : 1)) % 3; SND.sfx('move'); }
    let ok = ev.ok;
    for (let k = 0; k < 3; k++) if (hit(this.rect(k))) { if (P.moved) C.i = k; if (P.click) { C.i = k; ok = true; } }
    if (!ok) return;
    const g = C.cards[C.i], p = this.p, bt = this.bt;
    this.have[g.id] = (this.have[g.id] || 0) + 1; this.choice = null; document.body.classList.remove('paused'); SND.sfx('heal');
    if (g.add) for (const k in g.add) p.bo[k] += g.add[k];
    if (g.get) g.get(p);
    if (g.id === 'life') this.lives++;
    if (g.id === 'oil') this.oil = 2;
    if (g.id === 'friend') this.join(bt);
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.4); bt.fx.burst(p.x, p.cy, g.col, 18); bt.fx.text(p.x, p.y - 42, g.name, g.col);
    this.later(bt.t + 0.8, () => this.dusk(bt));
  }
  join(bt) {
    const free = LAMPLIGHTERS.filter(id => id !== this.cfg.hero && !this.friends.some(f => f.id === id)), id = U.pick(free);
    const f = bt.spawn(id, { team: 1, x: this.p.x - 24, y: 60, face: 1, level: 'hard', hpMul: 0.9 }); f.keep = true; f.ally = true; f.ai.leader = this.p; f.inv = 60; this.friends.push(f);
    bt.fx.portal(f.x, 44, '#ffd23a'); bt.fx.text(f.x, 70, CHAR[id].name + ' IS HERE', '#ffd23a');
  }

  update(bt) {
    this.tick(bt); if (this.sub > 0) this.sub -= DT;
    const p = this.p, L = this.lamp;
    bt.dim = U.approach(bt.dim, L.armed ? (1 - L.fuel) * 0.12 : 0.46, DT * 0.9);
    if (this.result) return;
    const foes = bt.teamAlive(2), live = this.phase === 'wave' || this.phase === 'boss';
    for (const f of foes) f.gloom = !L.armed;
    if (live && L.armed) {
      let drain = 0; for (const e of foes) if (Math.abs(e.x - L.x) < 26 && Math.abs(e.y - L.y) < 8) drain += e.def.side === 'villain' ? 0.12 : 0.085;
      this.drain = drain; L.fuel = U.clamp(L.fuel + (drain ? -drain / this.oil : 0.03) * DT, 0, 1);
      if (p.alive && Math.abs(p.x - L.x) < 52 && p.lastHit > 1) p.hp = Math.min(p.maxHp, p.hp + 1.6 * this.oil * L.fuel * DT);
      if (L.fuel <= 0) { L.armed = false; this.relight = 0; bt.say('THE LAMP IS OUT', '#7ad8ff', 1.8); bt.shake(5); SND.sfx('dark'); bt.fx.smoke(L.x, L.y - 50, 14, '#2a3350'); }
    }
    this.lighting = !L.armed && p.alive && p.onGround && Math.abs(p.x - L.x) < 26 && Math.abs(p.y - L.y) < 4 && p.pad.h.down && !p.act && p.state !== 'hurt' && p.lastHit > 0.3;
    if (this.lighting) {
      this.relight += DT / 1.5; if (Math.random() < 0.5) bt.fx.spark(L.x, L.y - 48, '#ffb04a', 2);
      if (this.relight >= 1) {
        L.armed = true; L.fuel = 0.7; bt.flash('#ffd890', 0.4, 0.4); bt.shake(5); SND.sfx('fire'); SND.sfx('defuse'); bt.fx.explosion(L.x, L.y - 48, 26, '#ffc46a');
        bt.ents.push(new Area({ cx: L.x, cy: L.y - 16, r: 86, owner: p, team: 1, dmg: 14, kb: [320, -220], st: 28, heavy: true, color: '#ffc46a', unblock: true }));
      }
    } else if (this.relight > 0 && !L.armed) this.relight = Math.max(0, this.relight - DT * 0.4);
    const busy = this.q.some(j => j.spawn);
    if (this.phase === 'wave' && !busy && !foes.length) { this.phase = 'clear'; this.later(bt.t + 1.2, () => this.next(bt)); }
    if (this.phase === 'boss' && !busy && this.bosses.length && (this.addT -= DT) <= 0) { this.addT = 12; if (foes.length < 4) this.send(bt, Math.random() < 0.6 ? 'snuffer' : 'clerk', {}); }
  }
  onKO(bt, f) {
    if (f === this.p) {
      if (this.lives > 0) { this.lives--; this.respawn(bt, f, 200); }
      else this.finish({ kind: 'court', win: false, title: 'THE STREET GOES DARK', sub: this.cleared ? 'YOU HELD THE LAMP FOR ' + this.cleared + (this.cleared === 1 ? ' NIGHT.' : ' NIGHTS.') : 'THE COURT TOOK IT ON THE FIRST NIGHT.', hero: f, winner: null });
    } else if (f.ally) this.later(bt.t + 9, () => { if (!this.result && !f.alive) { f.revive(U.rnd(200, 280), 60); bt.fx.portal(f.x, 44, '#ffd23a'); } });
    else {
      f.removeOnKO = true; f.keep = false;
      if (this.phase === 'boss' && this.bosses.includes(f) && this.bosses.every(b => !b.alive) && !this.q.some(j => j.spawn)) { bt.slow = 1; this.dawn(bt); }
    }
  }
  camPts() { return this.lamp.armed ? [] : [this.lamp]; }

  /* ---------- the lamp ---------- */
  drawBack(ctx, bt) {
    const { x, y, armed, fuel } = this.lamp, t = bt.t, ink = '#0a0d1a';
    const post = ctx.createLinearGradient(x - 4, 0, x + 4, 0); post.addColorStop(0, '#6a7a98'); post.addColorStop(0.4, '#2e3a56'); post.addColorStop(1, '#141a2c');
    ctx.fillStyle = ink; GFX.rr(ctx, x - 9.6, y - 7.6, 19.2, 8.2, 2); ctx.fill(); ctx.fillRect(x - 2.6, y - 42, 5.2, 36); ctx.fillStyle = post; GFX.rr(ctx, x - 9, y - 7, 18, 7, 1.6); ctx.fill(); ctx.fillRect(x - 2, y - 42, 4, 36);
    ctx.fillStyle = '#d8a84a'; for (const by of [10, 24, 38]) GFX.rr(ctx, x - 3.2, y - by, 6.4, 1.8, 0.8), ctx.fill();
    const glass = () => { ctx.beginPath(); ctx.moveTo(x - 6, y - 42); ctx.lineTo(x - 10, y - 60); ctx.lineTo(x + 10, y - 60); ctx.lineTo(x + 6, y - 42); ctx.closePath(); };
    glass(); ctx.lineWidth = 2; ctx.strokeStyle = ink; ctx.stroke(); ctx.fillStyle = armed ? 'rgba(255,206,120,' + (0.35 + fuel * 0.5) + ')' : 'rgba(30,40,64,0.9)'; ctx.fill(); ctx.lineWidth = 0.9; ctx.strokeStyle = '#d8a84a'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 12, y - 60); ctx.quadraticCurveTo(x - 4, y - 66, x, y - 74); ctx.quadraticCurveTo(x + 4, y - 66, x + 12, y - 60); ctx.closePath(); ctx.fillStyle = post; ctx.fill(); ctx.lineWidth = 0.8; ctx.strokeStyle = ink; ctx.stroke();
    if (armed) { const h = 5 + fuel * 8, w = Math.sin(t * 11) * 0.8; for (const [k, col] of [[1, '#ff9a3a'], [0.6, '#fff3c8']]) { ctx.beginPath(); ctx.moveTo(x, y - 43.5 - h * k); ctx.quadraticCurveTo(x + 3.8 * k + w, y - 46, x, y - 43.5); ctx.quadraticCurveTo(x - 3.8 * k + w, y - 46, x, y - 43.5 - h * k); ctx.fillStyle = col; ctx.fill(); } }
    const v = armed ? fuel : this.relight;
    if (!armed || fuel < 0.995) { ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(8,8,18,0.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y - 52, 17, 0, TAU); ctx.stroke(); if (v > 0.01) { ctx.strokeStyle = !armed ? '#ffb04a' : fuel < 0.35 ? '#ff6a5a' : '#ffd890'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y - 52, 17, -Math.PI / 2, -Math.PI / 2 + TAU * v); ctx.stroke(); } }
  }
  drawGlow(g, bt) {
    const { x, y, armed, fuel } = this.lamp; if (!armed) { if (this.relight > 0) GFX.dot(g, x, y - 48, 16, '#ff9a3a', this.relight * 0.7); return; }
    const f = 0.94 + Math.sin(bt.t * 9) * 0.04; GFX.hot(g, x, y - 49, (12 + fuel * 10) * f, '#ffc46a', 0.95); GFX.dot(g, x, y - 40, (60 + fuel * 70) * f, '#ff9a3a', 0.1 + fuel * 0.17);
    g.save(); g.translate(x, y); g.scale(1, 0.16); GFX.dot(g, 0, 0, 56, '#ffc46a', 0.45 * fuel); g.restore();
  }

  /* ---------- HUD ---------- */
  static icon(c, id, x, y, s, col) {
    c.save(); c.translate(x, y); c.scale(s, s); c.lineJoin = c.lineCap = 'round'; c.lineWidth = 1.5; c.strokeStyle = col; c.fillStyle = col; const line = a => { c.beginPath(); a.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); };
    switch (id) {
      case 'heart': c.beginPath(); c.moveTo(0, 6); c.bezierCurveTo(-11, -1, -6, -9, 0, -3.4); c.bezierCurveTo(6, -9, 11, -1, 0, 6); c.fill(); break;
      case 'fist': for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(-5.4 + i * 3.6, -1.6, 2.1, 0, TAU); c.stroke(); } GFX.rr(c, -7, 1.4, 14, 4, 2); c.fill(); break;
      case 'clock': c.beginPath(); c.arc(0, 0, 6.5, 0, TAU); c.stroke(); line([[0, -4], [0, 0], [3, 1.6]]); break;
      case 'boot': c.beginPath(); c.moveTo(-3.6, -7); c.lineTo(1.4, -7); c.lineTo(1.4, 1); c.quadraticCurveTo(7, 1.4, 7, 5.6); c.lineTo(-3.6, 5.6); c.closePath(); c.fill(); break;
      case 'bowl': c.beginPath(); c.arc(0, 0, 7, 0, Math.PI); c.closePath(); c.fill(); for (const o of [-3, 0, 3]) line([[o, -2.6], [o + 1, -4.4], [o, -6.6]]); break;
      case 'flame': c.beginPath(); c.moveTo(0, -8); c.quadraticCurveTo(8, 1, 3, 6); c.quadraticCurveTo(0, 8, -3, 6); c.quadraticCurveTo(-7, 1, -2, -3); c.quadraticCurveTo(-1, -5, 0, -8); c.fill(); break;
      case 'shield': c.beginPath(); c.moveTo(0, -7); c.lineTo(6, -4.6); c.quadraticCurveTo(6, 4, 0, 7.4); c.quadraticCurveTo(-6, 4, -6, -4.6); c.closePath(); c.fill(); break;
      case 'thorn': line([[-7, 5], [7, -5]]); for (const o of [-4, 0, 4]) line([[o, -o * 0.71], [o - 1.4, -o * 0.71 - 4]]); break;
      case 'spark': c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8, r = i % 2 ? 2.4 : 7.6; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); break;
      case 'friend': for (const o of [-3.4, 3.4]) { c.beginPath(); c.arc(o, -3.6, 2.6, 0, TAU); c.fill(); c.beginPath(); c.arc(o, 5.6, 4, Math.PI, 0); c.fill(); } break;
      case 'key': c.beginPath(); c.arc(-4, 0, 3, 0, TAU); c.stroke(); line([[-1, 0], [7, 0], [7, 3]]); line([[4, 0], [4, 2.6]]); break;
      default: c.beginPath(); c.moveTo(0, -7.6); c.quadraticCurveTo(7.4, 1.4, 4, 5); c.quadraticCurveTo(0, 8.4, -4, 5); c.quadraticCurveTo(-7.4, 1.4, 0, -7.6); c.fill();
    }
    c.restore();
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.p, 8, 6, { lives: this.lives, w: 110 });
    this.friends.forEach((a, i) => HUD.mini(ctx, a, 8 + i * 52, 38));
    const end = this.cfg.endless; FONT.draw(ctx, 'NIGHT ' + this.night + (end ? '' : ' / ' + NIGHTS.length), W - 8, 5, { c: '#ffd890', s: 1.5, a: 'right', disp: true, ol: '#0b0714' });
    FONT.draw(ctx, this.phase === 'boss' ? 'THE COURT IS HERE' : 'FOES ' + bt.teamAlive(2).length, W - 8, 17, { c: '#ffffff', small: true, a: 'right', ol: '#0b0714' });
    let gx = W - 14; for (const g of GIFTS) if (this.have[g.id]) { CourtMode.icon(ctx, g.icon, gx, 31, 0.55, g.col); if (this.have[g.id] > 1) FONT.draw(ctx, String(this.have[g.id]), gx + 5, 32, { c: '#ffffff', small: true, a: 'center', ol: '#0b0714' }); gx -= 13; }
    if (this.sub > 0 && !bt.sf) { ctx.globalAlpha = Math.min(1, this.sub); FONT.draw(ctx, this.plan.title, W / 2, H / 2 + 26, { c: '#8fe8e0', a: 'center', s: 1.3, ol: '#0b0714' }); ctx.globalAlpha = 1; }
    const b = this.bosses.filter(f => f.alive); if (b.length && this.phase === 'boss') HUD.boss(ctx, b.sort((q, w) => w.hp - q.hp)[0]);
    if (!this.lamp.armed && !this.lighting) HUD.hint(ctx, INP.touchMode ? 'HOLD THE STICK DOWN AT THE LAMP TO RELIGHT IT' : 'HOLD ↓ (S) AT THE LAMP TO RELIGHT IT', H - 30);
    else if (this.drain > 0 && this.lamp.fuel < 0.6 && Math.floor(bt.t * 3) % 2) HUD.hint(ctx, 'GET THEM AWAY FROM THE LAMP!', H - 30);
    if (this.choice) this.drawChoice(ctx);
  }
  drawChoice(ctx) {
    const C = this.choice, u = U.ease(Math.min(1, C.t * 4)); dim(ctx, 0.7 * u);
    ctx.globalAlpha = u; txt(ctx, 'MORNING', W / 2, 28, { c: '#ffd890', a: 'center', s: 3, disp: true }); txt(ctx, 'SOMEONE LEFT SOMETHING ON THE STEP. TAKE ONE.', W / 2, 56, { c: '#e6def4', a: 'center' });
    const g = lightOn();
    C.cards.forEach((cd, k) => {
      const r = this.rect(k), sel = k === C.i, y = r.y + (1 - U.ease(U.clamp(C.t * 4 - k * 0.35, 0, 1))) * 60 - (sel ? 4 : 0);
      box(ctx, r.x, y, r.w, r.h, sel ? 'rgba(38,28,58,0.96)' : 'rgba(16,12,30,0.94)', sel ? cd.col : '#4a4070', 8);
      if (sel) { g.globalAlpha = 0.6 + Math.sin(C.t * 6) * 0.15; g.strokeStyle = cd.col; g.lineWidth = 3; GFX.rr(g, r.x, y, r.w, r.h, 8); g.stroke(); g.globalAlpha = 1; }
      ctx.fillStyle = U.rgba(cd.col, 0.16); ctx.beginPath(); ctx.arc(r.x + r.w / 2, y + 36, 22, 0, TAU); ctx.fill(); CourtMode.icon(ctx, cd.icon, r.x + r.w / 2, y + 36, 1.9, cd.col); GFX.dot(g, r.x + r.w / 2, y + 36, 26, cd.col, sel ? 0.4 : 0.18);
      txt(ctx, cd.name, r.x + r.w / 2, y + 66, { c: sel ? '#ffffff' : '#d0c8e0', a: 'center', s: 1.15 }); FONT.wrap(cd.text, r.w - 16, 1, true).forEach((l, i) => txt(ctx, l, r.x + r.w / 2, y + 82 + i * 8.5, { c: '#c8bedc', a: 'center', small: true }));
      if (this.have[cd.id]) txt(ctx, 'YOU HAVE ' + this.have[cd.id], r.x + r.w / 2, y + r.h - 11, { c: cd.col, a: 'center', small: true });
    });
    lightOff(ctx); txt(ctx, INP.touchMode ? 'TAP A GIFT' : '← → CHOOSE   ENTER / J TAKE IT', W / 2, 216, { c: '#a898c0', a: 'center', small: true });
  }
}
