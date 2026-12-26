/* modes.js — the rules of each game mode: 1 vs 1, Hero Mode (the story), Incursion (defuse the bomb),
   Doom Mode (become God Emperor) and Sandbox. A mode spawns fighters, reacts to KOs, draws its HUD and sets
   `result` when the fight is decided. */
'use strict';

/* bossHp multiplies a boss's own tier health (a Cosmic-tier Thanos already has twice a street-level fighter's) */
const DIFF = {
  easy: { ai: 'easy', minion: 'minion', hp: 0.8, boss: 'normal', bossHp: 1.0, timer: 1.25, lives: 5, defuse: 2.6 },
  normal: { ai: 'normal', minion: 'minion', hp: 1, boss: 'hard', bossHp: 1.35, timer: 1, lives: 3, defuse: 3.2 },
  hard: { ai: 'hard', minion: 'easy', hp: 1.15, boss: 'legend', bossHp: 1.7, timer: 0.85, lives: 3, defuse: 3.8 },
};
/* story modes ease off for lower-tier heroes: a street-level hero gets extra health ("hero's resolve") and the
   bosses they face a little less, so a Black Widow run is hard but fair while a Sentry run feels like a god's */
function resolveOf(id) {
  const t = CHAR[id].tier || 3;
  return { hpMul: 1 + Math.max(0, 3 - t) * 0.15, foeK: Math.pow(Math.min(1, TIERS[t].dmg / TIERS[3].dmg), 0.8) };
}

class Mode {
  constructor(cfg) { this.cfg = cfg; this.D = DIFF[cfg.diff || 'normal']; this.q = []; this.result = null; this.phase = 'play'; this.t = 0; }
  later(t, fn) { this.q.push({ t, fn }); }
  tick(bt) { this.t += DT; for (const j of this.q.slice()) if (bt.t >= j.t) { this.q.splice(this.q.indexOf(j), 1); j.fn(); } }
  drop(bt, id, o = {}) {
    const side = o.side ?? (Math.random() < 0.5 ? 0 : 1);
    const x = o.x ?? (side ? U.rnd(370, 450) : U.rnd(30, 110));
    const f = bt.spawn(id, Object.assign({ x, y: 50, face: side ? -1 : 1, team: 2 }, o));
    f.vy = 40; f.inv = 40; bt.fx.portal(x, 44, (o.team || 2) === 1 ? '#ffd23a' : '#ff4a6a'); SND.sfx('teleport');
    return f;
  }
  hero(bt, id, x, o = {}) { const f = bt.spawn(id, Object.assign({ team: 1, human: 0, x, y: bt.stage.floor, face: 1 }, o)); f.keep = true; return f; }
  respawn(bt, f, x) { this.later(bt.t + 1.6, () => { f.revive(x, 50); f.vy = 0; bt.fx.portal(x, 44, '#ffd23a'); SND.sfx('teleport'); }); }
  finish(res, delay = 2.2) { if (this.result) return; this.result = res; this.endIn = delay; this.phase = 'end'; }
  koOthers(bt, team) { for (const e of bt.fighters) if (e.team === team && e.alive) { e.removeOnKO = true; e.ko(null, bt, U.sign(e.x - 240)); } }
}

/* ======================= 1 VS 1 ======================= */
class VersusMode extends Mode {
  constructor(cfg) { super(cfg); this.wins = [0, 0]; this.round = 0; this.need = Math.ceil((cfg.rounds || 3) / 2); this.time = 99; this.music = STAGES[cfg.stage].music; }
  setup(bt) {
    INP.twoP = !!this.cfg.p2human;
    const fl = bt.stage.floor;
    const hm = id => ({ hpMul: (CHAR[id].side === 'minion' ? (CHAR[id].tier > 1 ? 1.5 : 2.4) : 1) * (this.cfg.hpPct || 100) / 100, even: !!this.cfg.even });
    this.a = bt.spawn(this.cfg.p1, Object.assign(hm(this.cfg.p1), this.cfg.demo ? { team: 1, x: 150, y: fl, face: 1, level: 'hard' } : { team: 1, human: 0, x: 150, y: fl, face: 1 }));
    this.b = bt.spawn(this.cfg.p2, Object.assign(hm(this.cfg.p2), this.cfg.p2human ? { team: 2, human: 1, x: 330, y: fl, face: -1 } : { team: 2, x: 330, y: fl, face: -1, level: this.cfg.level }));
    this.a.keep = this.b.keep = true;
    this.startRound(bt);
  }
  startRound(bt) {
    this.round++; this.time = this.cfg.timer === 0 ? Infinity : this.cfg.timer || 99; this.phase = 'intro'; this.pt = 0; bt.locked = true; this.fought = false;
    bt.fighters = bt.fighters.filter(f => f === this.a || f === this.b); bt.ents.length = 0;
    [[this.a, 150, 1], [this.b, 330, -1]].forEach(([f, x, face]) => { f.revive(x, bt.stage.floor); f.inv = 0; f.face = face; f.power = U.clamp(Math.max(f.power, this.cfg.power || 0), 0, 100); });
    bt.say(this.round === this.need * 2 - 1 && this.round > 1 ? 'FINAL ROUND' : 'ROUND ' + this.round, '#ffffff', 1.0, true); SND.sfx('beep');
  }
  update(bt) {
    this.tick(bt); this.pt += DT;
    if (this.phase === 'intro' && this.pt > 1.1) { this.phase = 'fight'; bt.locked = false; bt.say('FIGHT!', '#ffd23a', 0.8, true); SND.sfx('go'); }
    else if (this.phase === 'fight') {
      this.time -= DT;
      if (this.time <= 0) {
        this.time = 0; const fa = this.a.hp / this.a.maxHp, fb = this.b.hp / this.b.maxHp;
        if (Math.abs(fa - fb) > 0.001) this.score(fa > fb ? this.a : this.b);
        bt.say(Math.abs(fa - fb) > 0.001 ? 'TIME!' : 'DRAW', '#ffd23a', 2, true); this.phase = 'ko'; this.pt = 0; bt.locked = true;
      }
    } else if (this.phase === 'ko' && this.pt > 2.8) {
      const w = this.wins[0] >= this.need ? this.a : this.wins[1] >= this.need ? this.b : null;
      if (w) {
        const l = w === this.a ? this.b : this.a, who = w.human >= 0 ? 'P' + (w.human + 1) : 'CPU';
        this.finish({ kind: 'versus', win: w === this.a || this.cfg.p2human, winner: w, loser: l, title: w.def.name + ' WINS', sub: who + ' TAKES THE MATCH ' + Math.max(...this.wins) + '-' + Math.min(...this.wins) }, 0.2);
      } else this.startRound(bt);
    }
  }
  score(w) { this.wins[w === this.a ? 0 : 1]++; this.last = w; }
  onKO(bt, f) {
    if (f !== this.a && f !== this.b) { f.removeOnKO = true; return; }
    if (this.phase !== 'fight') return;
    this.score(f === this.a ? this.b : this.a);
    bt.slow = 1.2; bt.say('K.O.', '#ff4a4a', 2.2, true); this.phase = 'ko'; this.pt = 0;
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.a, 8, 6, { label: this.cfg.demo ? 'CPU' : 'P1', w: 130 });
    HUD.panel(ctx, this.b, W - 8, 6, { label: this.cfg.p2human ? 'P2' : 'CPU', right: true, w: 130 });
    const t = Math.ceil(this.time), inf = !isFinite(this.time);
    ctx.fillStyle = '#0b0714'; GFX.rr(ctx, W / 2 - 16, 3, 32, 21, 5); ctx.fill();
    const tg = ctx.createLinearGradient(0, 4, 0, 23); tg.addColorStop(0, '#3a2a5e'); tg.addColorStop(1, '#140c24');
    ctx.fillStyle = tg; GFX.rr(ctx, W / 2 - 15, 4, 30, 19, 4.4); ctx.fill();
    ctx.strokeStyle = t <= 10 ? '#ff4a4a' : '#8a7ab8'; ctx.lineWidth = 0.6; GFX.rr(ctx, W / 2 - 15, 4, 30, 19, 4.4); ctx.stroke();
    if (inf) { ctx.save(); ctx.translate(W / 2, 13.5); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, d = 1 + Math.sin(a) ** 2; const px = 7 * Math.cos(a) / d, py = 7 * Math.sin(a) * Math.cos(a) / d; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.stroke(); ctx.restore(); }
    else FONT.draw(ctx, String(t), W / 2, 7.4, { c: t <= 10 ? '#ff5a5a' : '#ffffff', s: 1.9, a: 'center', disp: true });
    for (let i = 0; i < this.need; i++) for (const [side, won] of [[-1, i < this.wins[0]], [1, i < this.wins[1]]]) {
      const gx = W / 2 + side * (22 + i * 8), gy = 14;
      ctx.fillStyle = '#0b0714'; ctx.beginPath(); ctx.arc(gx, gy, 3.2, 0, TAU); ctx.fill();
      const gg = ctx.createRadialGradient(gx - 0.8, gy - 0.8, 0.2, gx, gy, 2.6); gg.addColorStop(0, won ? '#fff6c8' : '#5a4a6a'); gg.addColorStop(1, won ? '#e09a1a' : '#241a30');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(gx, gy, 2.5, 0, TAU); ctx.fill();
    }
    if (this.cfg.even) FONT.draw(ctx, 'EVEN FIGHT', W / 2, 27, { c: '#9fd0ff', small: true, a: 'center', ol: '#0b0714' });
    for (const [f, x, a] of [[this.a, 10, 'left'], [this.b, W - 10, 'right']]) if (f.hits >= 2) {
      const pop = 1 + Math.max(0, (f.comboT - 60) / 10) * 0.35;
      FONT.draw(ctx, f.hits + ' HITS', x, 42, { c: '#ffd23a', s: 1.5 * pop, a, disp: true, ol: '#0b0714' });
    }
  }
}

/* ======================= HERO MODE ======================= */
const CHAPTERS = [
  { title: 'DOOMBOTS OVER MANHATTAN', stage: 'nyc', allies: ['spidey', 'cap'], boss: 'ultron', adds: 'drone',
    waves: [[['doombot', 3]], [['doombot', 3], ['drone', 2]]],
    intro: [['cap', 'DOOMBOTS OVER MANHATTAN. DOOM IS TESTING OUR DEFENSES.'], ['spidey', 'COOL. I\'LL TEST THEIR DEFENSES BACK.'], ['ultron', 'DOOM PROMISED ME A NEW WORLD. I PLAN TO COLLECT.']],
    outro: [['cap', 'ULTRON WAS A DISTRACTION. DOOM IS AFTER SOMETHING BIGGER.']] },
  { title: 'WAKANDA STANDS', stage: 'wakanda', allies: ['panther', 'shangchi'], boss: 'magneto', adds: 'doombot',
    waves: [[['doombot', 3], ['drone', 1]], [['doombot', 4], ['drone', 2]]],
    intro: [['panther', 'MAGNETO HAS COME FOR OUR VIBRANIUM.'], ['magneto', 'DOOM NEEDS METAL FOR HIS ENGINE. AND I NEED A WORLD THAT FEARS NO ONE.'], ['shangchi', 'THEN LET\'S GIVE HIM A REASON TO LEAVE.']],
    outro: [['panther', 'THE VIBRANIUM WAS ONLY HALF OF IT. DOOM IS BUILDING A MACHINE THE SIZE OF A MOON.']] },
  { title: 'ASGARD BURNS', stage: 'asgard', allies: ['thor', 'loki'], boss: 'hela', adds: 'doombot',
    waves: [[['doombot', 4]], [['doombot', 3], ['drone', 3]]],
    intro: [['thor', 'HELA WALKS ASGARD AGAIN. DOOM OPENED THE GATES OF HEL.'], ['loki', 'AH, FAMILY REUNIONS. ALWAYS SO WARM.'], ['hela', 'BOW, LITTLE BROTHERS. A NEW KING IS RISING.']],
    outro: [['thor', 'THE BIFROST IS CRACKED. OTHER WORLDS ARE BLEEDING INTO OURS.']] },
  { title: 'THE INCURSION', stage: 'incursion', allies: ['strange', 'antman'], boss: 'kang', adds: 'drone',
    waves: [[['drone', 3], ['doombot', 2]], [['doombot', 3], ['drone', 3]]],
    intro: [['strange', 'AN INCURSION. ANOTHER EARTH IS FALLING INTO OURS.'], ['antman', 'THAT IS A WHOLE PLANET. IN THE SKY. RIGHT THERE.'], ['kang', 'I HAVE SEEN EVERY ENDING OF THIS STORY. DOOM WINS MOST OF THEM.']],
    outro: [['strange', 'DOOM IS FEEDING ON THE INCURSIONS. HE WANTS THE POWER OF THE BEYONDERS.']] },
  { title: 'THE MAD TITAN', stage: 'carrier', allies: ['marvel', 'hulk'], boss: 'thanos', adds: 'doombot',
    waves: [[['doombot', 4], ['drone', 2]], [['doombot', 4], ['drone', 3]]],
    intro: [['marvel', 'THANOS IS GUARDING THE ROAD TO LATVERIA.'], ['hulk', 'HULK SMASH PURPLE MAN.'], ['thanos', 'DOOM OFFERED ME A UNIVERSE IN BALANCE. I ACCEPTED.']],
    outro: [['marvel', 'THE ROAD TO CASTLE DOOM IS OPEN. EVERYONE, ASSEMBLE.']] },
  { title: 'DOOMSDAY', stage: 'latveria', allies: ['ironman', 'witch', 'thing'], boss: 'doom', adds: 'lwitch', phase2: true,
    waves: [[['doombot', 4], ['lwitch', 1]], [['doombot', 3], ['lwitch', 2], ['drone', 2]]],
    intro: [['doom', 'YOU CAME ALL THIS WAY TO KNEEL. HOW THOUGHTFUL.'], ['ironman', 'WE CAME TO SHUT DOWN YOUR SCIENCE PROJECT, VICTOR.'], ['doom', 'SCIENCE? THIS IS DESTINY.']],
    outro: [['cap', 'THE WORLDS ARE PULLING APART. EARTH IS SAFE.'], ['@', 'AVENGERS... WE DID IT.']] },
];

class HeroMode extends Mode {
  constructor(cfg) { super(cfg); this.ch = CHAPTERS[cfg.chapter]; this.lives = this.D.lives; this.wave = 0; this.music = STAGES[this.ch.stage].music; }
  setup(bt) {
    INP.twoP = false;
    this.res = resolveOf(this.cfg.hero);
    this.p = this.hero(bt, this.cfg.hero, 110, { hpMul: this.res.hpMul });
    const used = new Set([this.cfg.hero, ...this.ch.allies]);
    this.allies = this.ch.allies.map((id, i) => {
      if (id === this.cfg.hero) { id = U.pick(HEROES.filter(h => !used.has(h))); used.add(id); }
      const f = bt.spawn(id, { team: 1, x: 70 + i * 26, y: bt.stage.floor, face: 1, level: this.cfg.diff === 'hard' ? 'normal' : 'hard' });
      f.keep = true; f.ally = true; f.ai.leader = this.p; return f;
    });
    bt.say('CHAPTER ' + (this.cfg.chapter + 1), '#ffd23a', 2.0);
    this.later(bt.t + 2.2, () => this.next(bt));
  }
  pending() { return this.q.some(j => j.spawn); }
  next(bt) {
    if (this.wave < this.ch.waves.length) {
      const w = this.ch.waves[this.wave++]; let k = 0;
      bt.say('WAVE ' + this.wave + ' OF ' + this.ch.waves.length, '#ffffff', 1.3);
      for (const [id, n] of w) for (let i = 0; i < n; i++, k++) {
        const j = { t: bt.t + 0.6 + k * 0.7, spawn: true, fn: () => this.drop(bt, id, { level: this.D.minion, hpMul: this.D.hp, side: k % 2 }) };
        this.q.push(j);
      }
      this.phase = 'wave';
    } else {
      this.phase = 'boss'; this.addT = 8;
      bt.say(CHAR[this.ch.boss].name, '#ff4a4a', 2.0, false);
      this.boss = this.drop(bt, this.ch.boss, { boss: true, hpMul: this.D.bossHp * this.res.foeK, atkMul: this.res.foeK, level: this.D.boss, side: 1, x: 400 });
      this.boss.keep = true; SND.play('boss');
    }
  }
  update(bt) {
    this.tick(bt);
    if (this.result || this.phase === 'cine') return;
    const foes = bt.teamAlive(2);
    if (this.phase === 'wave' && !this.pending() && foes.length === 0) {
      this.phase = 'clear'; bt.say('WAVE CLEAR!', '#5be38a', 1.2); SND.sfx('coin'); this.later(bt.t + 1.8, () => this.next(bt));
    }
    if (this.phase === 'boss' && this.boss.alive && (this.addT -= DT) <= 0) {
      this.addT = 13; if (foes.length < 3) for (let i = 0; i < 2; i++) this.drop(bt, this.ch.adds, { level: this.D.minion, hpMul: this.D.hp * 0.8, side: i });
    }
  }
  onKO(bt, f) {
    if (f === this.p) {
      if (this.lives > 0) { this.lives--; this.respawn(bt, f, 90); }
      else this.finish({ kind: 'chapter', win: false, title: 'DEFEATED', sub: 'THE WORLD NEEDS YOU. TRY AGAIN.', winner: this.boss && this.boss.alive ? this.boss : null, hero: f });
    } else if (f.ally) this.later(bt.t + 6, () => { if (!this.result) { f.revive(U.rnd(40, 120), 50); bt.fx.portal(f.x, 44, '#ffd23a'); } });
    else if (f === this.boss) {
      if (this.ch.phase2 && !this.p2) return this.ascend(bt);
      this.phase = 'won'; bt.slow = 1.5; this.koOthers(bt, 2); bt.say('VICTORY!', '#ffd23a', 2.5, true); SND.play('victory');
      const prog = Store.get('hero', 0); if (this.cfg.chapter + 1 > prog) Store.set('hero', Math.min(CHAPTERS.length, this.cfg.chapter + 1));
      this.finish({ kind: 'chapter', win: true, title: this.cfg.chapter === CHAPTERS.length - 1 ? 'THE WORLD IS SAVED' : 'CHAPTER COMPLETE', sub: this.ch.title, winner: this.p }, 3);
    } else f.removeOnKO = true;
  }
  ascend(bt) {
    this.p2 = true; this.phase = 'cine'; bt.locked = true; const d = this.boss;
    bt.say('DOOM TAKES THE POWER OF THE BEYONDERS!', '#ffe27a', 2.4);
    for (let i = 0; i < 40; i++) this.later(bt.t + i * 0.05, () => bt.fx.converge(d.x, d.cy, U.pick(['#ffe27a', '#ffffff', '#9ff7ff'])));
    this.later(bt.t + 2.4, () => {
      d.gone = true; d.keep = false;
      bt.stage = STAGES.battleworld; bt.flash('#ffffff', 1.4, 0.95); bt.shake(10); SND.sfx('boom');
      this.boss = bt.spawn('ged', { team: 2, boss: true, hpMul: this.D.bossHp * 0.9 * this.res.foeK, atkMul: this.res.foeK, level: this.D.boss, x: d.x, y: bt.stage.floor, face: -1 });
      this.boss.keep = true;
      bt.say('GOD EMPEROR DOOM', '#ffe27a', 2.6, true);
      this.later(bt.t + 1.6, () => { bt.locked = false; this.phase = 'boss'; this.addT = 10; });
    });
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.p, 8, 6, { lives: this.lives, w: 110 });
    this.allies.forEach((a, i) => HUD.mini(ctx, a, 8 + i * 52, 38));
    FONT.draw(ctx, this.ch.title, W - 8, 5, { c: '#ffd23a', s: 1.5, a: 'right', disp: true, ol: '#0b0714' });
    const info = this.phase === 'boss' || this.phase === 'cine' ? 'BOSS FIGHT' : this.phase === 'won' ? 'VICTORY' : 'WAVE ' + this.wave + ' / ' + this.ch.waves.length;
    FONT.draw(ctx, info, W - 8, 17, { c: '#ffffff', small: true, a: 'right', ol: '#0b0714' });
    if (this.boss && this.boss.alive && this.phase !== 'cine') HUD.boss(ctx, this.boss);
  }
}

/* ======================= INCURSION ======================= */
class IncursionMode extends Mode {
  constructor(cfg) { super(cfg); this.lives = this.D.lives; this.time = Math.round((180 + Math.max(0, 3 - (CHAR[cfg.hero].tier || 3)) * 25) * this.D.timer); this.locks = 3; this.prog = 0; this.music = 'incursion'; this.bomb = { x: 240, y: 236, armed: true }; this.n = 0; this.trT = 0; this.ovT = 0; this.beep = 0; }
  setup(bt) {
    INP.twoP = false; this.bomb.y = bt.stage.floor;
    this.res = resolveOf(this.cfg.hero);
    // one hero against a whole cabal: they dig deep
    this.p = this.hero(bt, this.cfg.hero, 110, { hpMul: this.res.hpMul * 1.6 });
    bt.say('DEFUSE THE INCURSION BOMB!', '#ff4a6a', 2.4);
    this.later(bt.t + 1.6, () => this.wave(bt));
  }
  wave(bt) {
    const n = this.n++, pool = U.shuffle(VILLAINS.filter(v => v !== 'doom'));
    const list = n === 0 ? [pool[0], 'doombot', 'doombot'] : n === 1 ? [pool[1], 'drone', pool[2], 'drone'] : ['doom', 'lwitch', pool[3] || pool[0], 'doombot'];
    list.forEach((id, i) => this.q.push({ t: bt.t + 0.4 + i * 0.9, spawn: true, fn: () => {
      const vil = CHAR[id].side === 'villain';
      const f = this.drop(bt, id, { level: vil ? this.D.ai : this.D.minion, hpMul: (vil ? 0.7 * this.res.foeK : 0.85) * this.D.hp, atkMul: vil ? this.res.foeK : 0.85, side: i % 2 });
      if (i === 0 || i === 1) f.ai.goal = this.bomb;
      if (vil) bt.fx.text(f.x, 30, CHAR[id].short + '!', '#ff8a8a');
    } }));
  }
  update(bt) {
    this.tick(bt);
    if (this.result || this.phase === 'boom') return;
    const p = this.p, B = this.bomb, foes = bt.teamAlive(2);
    if (B.armed) {
      let over = 0; for (const e of foes) if (Math.abs(e.x - B.x) < 20 && Math.abs(e.y - B.y) < 6) over += e.def.side === 'villain' ? 1 : 0.4;
      this.over = over; this.rate = 1 + over * 0.55;
      this.time -= DT * this.rate;
      if (over && (this.ovT -= DT) <= 0) { this.ovT = 1; bt.fx.text(B.x, B.y - 46, 'OVERLOAD!', '#ff4a4a'); SND.sfx('alarm'); }
      if (p.lastHit < DT * 1.5 && this.prog > 0) this.prog = Math.max(0, this.prog - 0.08);
      this.defusing = p.alive && p.onGround && Math.abs(p.x - B.x) < 26 && Math.abs(p.y - B.y) < 4 && p.pad.h.down && !p.act && p.state !== 'hurt' && p.lastHit > 0.35;
      if (this.defusing) {
        this.prog += DT / this.D.defuse;
        if ((this.beep += DT) > 0.18) { this.beep = 0; SND.sfx('tick'); bt.fx.spark(B.x + U.rnd(-6, 6), B.y - 20, '#9ff7ff', 2); }
        if (this.prog >= 1) this.lockDone(bt);
      }
      if ((this.trT += DT) > 12 && foes.length < 3 && this.n > 0) { this.trT = 0; const f = this.drop(bt, U.pick(['doombot', 'drone', 'doombot', 'lwitch']), { level: this.D.minion, hpMul: this.D.hp * 0.85, atkMul: 0.85 }); if (Math.random() < 0.5) f.ai.goal = B; }
      const sec = Math.ceil(this.time);
      if (sec <= 10 && sec !== this.lastSec) { this.lastSec = sec; SND.sfx('beep'); }
      if (this.time <= 0) this.boom(bt);
    } else if (this.phase === 'mop' && foes.length === 0 && !this.q.some(j => j.spawn)) {
      this.phase = 'won'; bt.say('THE WORLD IS SAVED!', '#5be38a', 2.6, true); SND.play('victory');
      const best = Store.get('incBest', 0), score = Math.round(this.time);
      if (score > best) Store.set('incBest', score);
      this.finish({ kind: 'incursion', win: true, title: 'INCURSION STOPPED', sub: Math.round(this.time) + ' SECONDS TO SPARE' + (score > best ? ' - NEW BEST!' : ''), winner: p }, 2.8);
    }
  }
  lockDone(bt) {
    const B = this.bomb, p = this.p; this.locks--; this.prog = 0; SND.sfx('defuse'); bt.flash('#9ff7ff', 0.3); bt.shake(4);
    if (p.alive) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.4); bt.fx.text(p.x, p.y - 40, '+HEALTH', '#5be38a'); SND.sfx('heal'); }
    bt.ents.push(new Area({ cx: B.x, cy: B.y - 12, r: 72, owner: this.p, team: 1, dmg: 6, kb: [320, -220], st: 24, heavy: true, color: '#9ff7ff', unblock: true }));
    if (this.locks > 0) { bt.say('LOCK ' + (3 - this.locks) + ' OF 3 DISABLED!', '#9ff7ff', 1.8); this.later(bt.t + 1.4, () => this.wave(bt)); }
    else {
      B.armed = false; this.phase = 'mop'; bt.say('BOMB DEFUSED! NOW STOP THE VILLAINS!', '#5be38a', 2.4); SND.play('battle');
      for (const e of bt.fighters) if (e.ai) e.ai.goal = null;
    }
  }
  boom(bt) {
    this.phase = 'boom'; this.bomb.armed = false; this.time = 0; bt.locked = true; SND.sfx('boom'); SND.stop();
    for (let i = 0; i < 12; i++) this.later(bt.t + i * 0.12, () => { bt.flash(i % 2 ? '#ff4a6a' : '#ffffff', 0.3, 0.5); bt.shake(10); SND.sfx('boom'); bt.fx.burst(U.rnd(40, 440), U.rnd(40, 230), U.pick(['#ffffff', '#ff4a6a', '#ffd23a']), 16); });
    this.later(bt.t + 1.6, () => bt.flash('#ffffff', 2.5, 0.95));
    this.finish({ kind: 'incursion', win: false, title: 'THE WORLDS COLLIDED', sub: 'THE BOMB WENT OFF. BOTH EARTHS ARE GONE.', winner: null, hero: this.p }, 3.4);
  }
  onKO(bt, f) {
    if (f === this.p) {
      if (this.lives > 0) { this.lives--; this.respawn(bt, f, 60); }
      else if (this.phase !== 'boom') this.finish({ kind: 'incursion', win: false, title: 'THE HERO HAS FALLEN', sub: 'THE CABAL WINS THIS ROUND.', hero: f, winner: null });
    } else f.removeOnKO = true;
  }
  camPts() { return this.bomb.armed ? [this.bomb] : []; }
  /* the bomb: a squat reactor housing with a pulsing core, three lock lamps, a beam into the sky while armed */
  drawBack(ctx, bt) {
    const B = this.bomb, x = B.x, y = B.y, t = bt.t, armed = B.armed;
    if (armed) {
      const a = 0.16 + Math.sin(t * 6) * 0.06, g = ctx.createLinearGradient(x - 6, 0, x + 6, 0);
      g.addColorStop(0, 'rgba(255,74,138,0)'); g.addColorStop(0.5, 'rgba(255,120,170,' + a + ')'); g.addColorStop(1, 'rgba(255,74,138,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 6, -20, 12, y - 30 + 20);
    }
    const metal = ctx.createLinearGradient(x - 15, 0, x + 15, 0);
    metal.addColorStop(0, '#9aa0b4'); metal.addColorStop(0.25, '#5a5e72'); metal.addColorStop(0.7, '#2e3040'); metal.addColorStop(1, '#16161e');
    ctx.fillStyle = '#0b0714'; GFX.rr(ctx, x - 15.6, y - 31.6, 31.2, 32.2, 5); ctx.fill();
    ctx.fillStyle = metal; GFX.rr(ctx, x - 15, y - 31, 30, 31, 4.6); ctx.fill();
    ctx.fillStyle = '#1a1a24'; GFX.rr(ctx, x - 17, y - 5, 34, 5, 1.6); ctx.fill(); ctx.fillStyle = '#6a6e82'; ctx.fillRect(x - 16.4, y - 5, 32.8, 0.8);
    ctx.fillStyle = '#1a1a24'; GFX.rr(ctx, x - 11, y - 35, 22, 5, 2); ctx.fill();
    ctx.fillStyle = '#0c0a14'; GFX.rr(ctx, x - 8, y - 26, 16, 17, 3); ctx.fill();
    const hot = armed ? (this.time < 30 ? 0.6 + Math.sin(t * 16) * 0.4 : 0.7 + Math.sin(t * 5) * 0.3) : 1;
    const cg = ctx.createRadialGradient(x, y - 17.5, 0.5, x, y - 17.5, 8);
    const cc = armed ? '#ff4a8a' : '#5be38a';
    cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.35, U.mix('#ffffff', cc, 0.4 + 0.4 * (1 - hot))); cg.addColorStop(1, U.shade(cc, -0.5));
    ctx.fillStyle = cg; GFX.rr(ctx, x - 6.4, y - 24.4, 12.8, 13.8, 2.6); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const on = i < 3 - this.locks, lx = x - 8 + i * 8;
      ctx.fillStyle = '#0b0714'; ctx.beginPath(); ctx.arc(lx, y - 7.6, 1.8, 0, TAU); ctx.fill();
      ctx.fillStyle = on ? '#7affb0' : '#ff3a4a'; ctx.beginPath(); ctx.arc(lx, y - 7.6, 1.2, 0, TAU); ctx.fill();
    }
    if (armed) {
      const crit = this.time < 30;
      FONT.draw(ctx, U.fmtTime(this.time), x, y - 50, { c: crit ? '#ff5a5a' : '#ffffff', s: 1.5, a: 'center', disp: true, ol: '#0b0714' });
      if (this.prog > 0) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(8,5,16,0.85)'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.arc(x, y - 17, 21, 0, TAU); ctx.stroke();
        ctx.strokeStyle = '#bff6ff'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(x, y - 17, 21, -Math.PI / 2, -Math.PI / 2 + TAU * this.prog); ctx.stroke();
      }
    }
  }
  drawGlow(g, bt) {
    const B = this.bomb, x = B.x, y = B.y, t = bt.t, armed = B.armed;
    const hot = armed ? (this.time < 30 ? 0.6 + Math.sin(t * 16) * 0.4 : 0.7 + Math.sin(t * 5) * 0.3) : 0.8;
    GFX.hot(g, x, y - 17.5, 16, armed ? '#ff4a8a' : '#5be38a', 0.7 * hot);
    if (armed) GFX.dot(g, x, y - 40, 40, '#ff4a8a', 0.12 + 0.08 * hot);
    for (let i = 0; i < 3; i++) GFX.dot(g, x - 8 + i * 8, y - 7.6, 4, i < 3 - this.locks ? '#5be38a' : '#ff3a4a', 0.7);
    if (armed && this.prog > 0) { g.save(); g.strokeStyle = '#9ff7ff'; g.lineWidth = 3; g.lineCap = 'round'; g.globalAlpha = 0.7; g.beginPath(); g.arc(x, y - 17, 21, -Math.PI / 2, -Math.PI / 2 + TAU * this.prog); g.stroke(); g.restore(); }
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.p, 8, 6, { lives: this.lives, w: 110 });
    const col = this.time < 30 && Math.floor(bt.t * 4) % 2 ? '#ff4a4a' : this.time < 30 ? '#ffb0b0' : '#ffffff';
    ctx.fillStyle = 'rgba(8,5,16,0.7)'; GFX.rr(ctx, W / 2 - 34, 3, 68, 30, 6); ctx.fill();
    ctx.strokeStyle = this.bomb.armed ? 'rgba(255,74,138,0.8)' : 'rgba(91,227,138,0.8)'; ctx.lineWidth = 0.6; GFX.rr(ctx, W / 2 - 34, 3, 68, 30, 6); ctx.stroke();
    FONT.draw(ctx, U.fmtTime(this.time), W / 2, 6, { c: this.bomb.armed ? col : '#5be38a', s: 2.2, a: 'center', disp: true, ol: '#0b0714' });
    FONT.draw(ctx, this.bomb.armed ? 'LOCKS LEFT: ' + this.locks : 'BOMB DEFUSED', W / 2, 24, { c: '#ff9bb0', small: true, a: 'center', ol: '#0b0714' });
    if (this.over && this.bomb.armed) FONT.draw(ctx, 'VILLAINS AT THE BOMB! TIME x' + this.rate.toFixed(1), W / 2, 37, { c: '#ff4a4a', small: true, a: 'center', ol: '#0b0714' });
    FONT.draw(ctx, 'FOES ' + bt.teamAlive(2).length, W - 8, 6, { c: '#ffffff', s: 1.4, a: 'right', disp: true, ol: '#0b0714' });
    if (this.bomb.armed && Math.abs(this.p.x - this.bomb.x) < 40 && !this.defusing) HUD.hint(ctx, INP.touchMode ? 'HOLD THE STICK DOWN AT THE BOMB TO DEFUSE' : 'HOLD ↓ (S) AT THE BOMB TO DEFUSE', H - 22);
  }
}

/* ======================= DOOM MODE ======================= */
const DOOM_STAGES = [
  { title: 'THE INVASION OF LATVERIA', stage: 'latveria', waves: [['spidey', 'antman'], ['widow', 'panther']],
    intro: [['doom', 'HEROES IN LATVERIA. THEY CALL IT A RESCUE. I CALL IT TRESPASSING.'], ['spidey', 'WE JUST WANT TO TALK! ALSO PUNCH. MOSTLY TALK.']] },
  { title: 'THE AVENGERS FALL', stage: 'nyc', waves: [['cap', 'ironman'], ['thor', 'hulk']],
    intro: [['doom', 'NEW YORK. THE AVENGERS WILL WATCH THEIR CITY BECOME MINE.'], ['cap', 'NOT WHILE WE\'RE STANDING, VICTOR.'], ['doom', 'THEN DOOM WILL SEE THAT YOU FALL.']] },
  { title: 'FANTASTIC FOES', stage: 'incursion', ascend: true, waves: [['reed', 'sue'], ['thing', 'torch']],
    intro: [['reed', 'VICTOR, STOP. THE INCURSIONS WILL DESTROY EVERYTHING.'], ['doom', 'RICHARDS. YOU WILL WATCH ME SAVE REALITY BY RULING IT.']] },
  { title: 'THE LAST STAND', stage: 'battleworld', ged: true, waves: [['wolverine', 'shangchi'], ['strange', 'witch'], ['marvel', 'sentry']],
    intro: [['strange', 'THIS IS OUR LAST STAND. HOLD NOTHING BACK.'], ['sentry', 'STAY BEHIND ME. IF ANYONE CAN HURT A GOD, IT IS ME.'], ['ged', 'STAND, THEN. A GOD ENJOYS AN AUDIENCE.']] },
];
class DoomMode extends Mode {
  constructor(cfg) { super(cfg); this.st = DOOM_STAGES[cfg.stage]; this.lives = this.D.lives; this.god = cfg.god || 0; this.wave = 0; this.music = this.st.ged ? 'boss' : 'doom'; }
  setup(bt) {
    INP.twoP = false;
    this.p = this.hero(bt, this.st.ged ? 'ged' : 'doom', 110);
    bt.viewTeam = 1;
    bt.say(this.st.title, '#3aff7a', 2.2);
    /* Doom never fights alone: his Latverian witches and Doombots march with him */
    this.legion = []; this.legionT = 6; this.raised = 0;
    for (const [id, x] of [['doombot', 150], ['lwitch', 76], ['doombot', 170], ['lwitch', 56]]) this.raise(bt, id, x, true);
    this.later(bt.t + 2.2, () => this.next(bt));
  }
  raise(bt, id, x, quiet = false) {
    const f = bt.spawn(id, { team: 1, x, y: quiet ? bt.stage.floor : 50, face: 1, level: 'normal', hpMul: id === 'lwitch' ? 1.15 : 1.1 });
    f.ally = true; f.legion = true; f.ai.leader = this.p; this.raised++;
    if (!quiet) { f.vy = 40; f.inv = 40; bt.fx.portal(x, 44, '#3aff7a'); bt.fx.rune(x, 44, 18, '#3aff7a', 0.8, false); SND.sfx('teleport'); }
    this.legion.push(f);
    return f;
  }
  next(bt) {
    if (this.wave < this.st.waves.length) {
      const ids = this.st.waves[this.wave++];
      bt.say(ids.map(i => CHAR[i].short).join(' + '), '#9fd8ff', 1.6);
      /* the heroes come in pairs; against a god they send their best, at full strength */
      const lvl = !this.st.ged ? this.D.ai : this.D.ai === 'easy' ? 'normal' : this.D.ai === 'normal' ? 'hard' : 'legend';
      const hpMul = this.D.hp * (this.st.ged ? 1.7 : 1.5);
      ids.forEach((id, i) => this.q.push({ t: bt.t + 0.3 + i * 0.7, spawn: true, fn: () => { const f = this.drop(bt, id, { level: lvl, hpMul, side: 1 }); f.hero = true; } }));
      this.phase = 'wave';
    } else if (this.st.ascend) this.ascend(bt);
    else {
      this.phase = 'won'; bt.say('DOOM IS VICTORIOUS', '#3aff7a', 2.6, true); SND.play('victory');
      if (this.st.ged) Store.set('unlocks', Object.assign(Store.get('unlocks', {}), { ged: true }));
      this.finish({ kind: 'doom', win: true, title: this.st.ged ? 'HAIL GOD EMPEROR DOOM' : 'STAGE CLEAR', sub: this.st.title, winner: this.p }, 2.6);
    }
  }
  update(bt) {
    this.tick(bt);
    if (this.result || this.phase === 'cine') return;
    this.legion = this.legion.filter(f => !f.gone);
    const alive = this.legion.filter(f => f.alive);
    for (const f of alive) if (f.ai) f.ai.leader = this.p;
    if (alive.length < 4 && this.phase !== 'won' && (this.legionT -= DT) <= 0) {
      this.legionT = 9;
      const w = alive.filter(f => f.id === 'lwitch').length, b = alive.length - w, id = w < 2 && (w <= b) ? 'lwitch' : 'doombot';
      this.raise(bt, id, U.clamp(this.p.x + U.rnd(-50, 50), 30, 450));
      bt.fx.text(this.p.x, this.p.y - 50, id === 'lwitch' ? 'THE COVEN ANSWERS' : 'DOOMBOT DEPLOYED', '#3aff7a');
    }
    if (this.phase === 'wave' && !this.q.some(j => j.spawn) && bt.teamAlive(2).length === 0) {
      this.phase = 'clear'; SND.sfx('coin'); this.later(bt.t + 1.5, () => this.next(bt));
      const p = this.p;
      if (p.alive && this.wave < this.st.waves.length) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.3); bt.fx.text(p.x, p.y - 44, 'DOOM ABSORBS THEIR POWER', '#3aff7a'); SND.sfx('heal'); }
    }
  }
  onKO(bt, f) {
    if (f === this.p) {
      if (this.lives > 0) { this.lives--; this.respawn(bt, f, 90); }
      else this.finish({ kind: 'doom', win: false, title: 'DOOM... DEFEATED?', sub: 'NO. MERELY DELAYED. TRY AGAIN.', hero: f, winner: null });
    } else {
      f.removeOnKO = true;
      if (f.hero && !this.st.ged) { this.god = Math.min(100, this.god + 100 / 12); bt.fx.text(this.p.x, this.p.y - 44, '+GODHOOD', '#3aff7a'); }
    }
  }
  ascend(bt) {
    this.phase = 'cine'; bt.locked = true; const d = this.p; this.god = 100;
    bt.say('THE POWER OF THE BEYONDERS... IS MINE!', '#ffe27a', 2.6);
    for (let i = 0; i < 50; i++) this.later(bt.t + i * 0.05, () => { bt.fx.converge(d.x, d.cy, U.pick(['#ffe27a', '#ffffff', '#9ff7ff', '#3aff7a'])); d.vy = -40; });
    this.later(bt.t + 2.6, () => {
      const x = d.x; d.gone = true; d.keep = false;
      this.p = bt.spawn('ged', { team: 1, human: 0, x, y: bt.stage.floor, face: 1 }); this.p.keep = true; this.p.dealt = d.dealt; this.p.kos = d.kos;
      for (const f of this.legion) if (f.ai) f.ai.leader = this.p;
      bt.flash('#ffffff', 1.6, 0.9); bt.shake(12); SND.sfx('boom'); SND.play('boss');
      bt.say('GOD EMPEROR DOOM', '#ffe27a', 2.6, true);
      Store.set('unlocks', Object.assign(Store.get('unlocks', {}), { ged: true }));
      this.finish({ kind: 'doom', win: true, title: 'ASCENSION', sub: 'DOOM HAS BECOME A GOD.', winner: this.p }, 3.2);
    });
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.p, 8, 6, { lives: this.lives, w: 110 });
    const w = 150, x = W - 8 - w, full = this.st.ged || this.god >= 100;
    FONT.draw(ctx, 'GODHOOD', x, 4, { c: full ? '#ffe27a' : '#3aff7a', s: 1.3, disp: true, ol: '#0b0714' });
    FONT.draw(ctx, Math.round(this.st.ged ? 100 : this.god) + '%', x + w, 5, { c: '#ffffff', small: true, a: 'right', ol: '#0b0714' });
    HUD.bar(ctx, x, 14, w, 5, this.st.ged ? 1 : this.god / 100, full ? '#ffe27a' : '#3aff7a');
    if (full || this.god > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; GFX.dot(ctx, x + w * (this.st.ged ? 1 : this.god / 100), 16.5, 10, full ? '#ffe27a' : '#3aff7a', 0.5 + Math.sin(bt.t * 5) * 0.2); ctx.restore(); }
    FONT.draw(ctx, this.phase === 'cine' ? 'ASCENDING' : 'WAVE ' + this.wave + ' / ' + this.st.waves.length, W - 8, 23, { c: '#ffffff', small: true, a: 'right', ol: '#0b0714' });
    FONT.draw(ctx, 'LEGION', 8, 36, { c: '#3aff7a', small: true, ol: '#0b0714' });
    this.legion.filter(f => f.alive).slice(0, 4).forEach((f, i) => HUD.mini(ctx, f, 36 + i * 50, 36));
  }
}

/* ======================= SANDBOX ======================= */
class SandboxMode extends Mode {
  constructor(cfg) {
    super(cfg); this.music = STAGES[cfg.stage].music; this.open = false;
    this.pool = ROSTER.filter(c => unlocked(c.id)).map(c => c.id);
    this.sp = this.pool.indexOf('doombot'); this.as = this.pool.indexOf(cfg.hero); this.team = 2; this.lv = 2; this.p2 = false;
    this.levels = ['dummy', 'easy', 'normal', 'hard', 'legend'];
  }
  setup(bt) {
    INP.twoP = false;
    this.p = this.hero(bt, this.cfg.hero, 140);
    const d = bt.spawn('doombot', { team: 2, x: 340, y: bt.stage.floor, face: -1, level: 'normal' }); d.keep = false;
    bt.say('SANDBOX', '#5be38a', 1.4);
    this.menu = new ListMenu(this.items(bt), { w: 220 });
  }
  update(bt) { this.tick(bt); }
  onKO(bt, f) {
    if (f.human >= 0) this.later(bt.t + 1.0, () => { f.revive(U.clamp(f.x, 40, 440), 50); });
    else f.removeOnKO = true;
  }
  items(bt) {
    const o = bt.opts, me = this, cyc = (v, n, d) => (v + d + n) % n;
    const spawn = () => {
      const id = me.pool[me.sp], lv = me.levels[me.lv];
      const f = me.drop(bt, id, { team: me.team, level: lv === 'dummy' ? 'normal' : lv, x: me.team === 1 ? U.rnd(60, 200) : U.rnd(280, 440), side: me.team === 1 ? 0 : 1 });
      if (lv === 'dummy') f.ai.level = 'dummy';
      if (me.team === 1) f.ai.leader = me.p;
    };
    return [
      { label: () => 'SPAWN: ' + CHAR[me.pool[me.sp]].name, lr: d => { me.sp = cyc(me.sp, me.pool.length, d); }, ok: spawn },
      { label: () => 'SIDE: ' + (me.team === 2 ? 'ENEMY' : 'ALLY'), lr: () => { me.team = me.team === 2 ? 1 : 2; }, ok: () => { me.team = me.team === 2 ? 1 : 2; } },
      { label: () => 'CPU: ' + me.levels[me.lv].toUpperCase(), lr: d => { me.lv = cyc(me.lv, me.levels.length, d); } },
      { label: () => 'PLAY AS: ' + CHAR[me.pool[me.as]].name, lr: d => { me.as = cyc(me.as, me.pool.length, d); }, ok: () => me.swap(bt) },
      { label: () => 'INFINITE HEALTH: ' + (o.infHP ? 'ON' : 'OFF'), lr: () => { o.infHP = !o.infHP; }, ok: () => { o.infHP = !o.infHP; } },
      { label: () => 'INFINITE POWER: ' + (o.infPow ? 'ON' : 'OFF'), lr: () => { o.infPow = !o.infPow; }, ok: () => { o.infPow = !o.infPow; } },
      { label: () => 'GRAVITY: ' + ({ 0.4: 'MOON', 1: 'NORMAL', 1.6: 'HEAVY' })[o.grav], lr: d => { const g = [0.4, 1, 1.6]; o.grav = g[cyc(g.indexOf(o.grav), 3, d)]; } },
      { label: () => 'GAME SPEED: ' + o.speed + 'X', lr: d => { const s = [0.5, 1, 1.5, 2]; o.speed = s[cyc(s.indexOf(o.speed), 4, d)]; } },
      { label: () => 'FREEZE CPU: ' + (o.freezeAI ? 'ON' : 'OFF'), lr: () => { o.freezeAI = !o.freezeAI; }, ok: () => { o.freezeAI = !o.freezeAI; } },
      { label: () => 'SHOW HITBOXES: ' + (o.hitboxes ? 'ON' : 'OFF'), lr: () => { o.hitboxes = !o.hitboxes; }, ok: () => { o.hitboxes = !o.hitboxes; } },
      { label: () => 'STAGE: ' + bt.stage.name, lr: d => { const L = STAGES.list; bt.stage = L[cyc(L.indexOf(bt.stage), L.length, d)]; SND.play(bt.stage.music); } },
      { label: () => 'PLAYER 2: ' + (me.p2 ? 'ON' : 'OFF'), lr: () => me.toggleP2(bt), ok: () => me.toggleP2(bt) },
      { label: () => 'HEAL EVERYONE', ok: () => { for (const f of bt.fighters) if (f.alive) f.hp = f.maxHp; SND.sfx('heal'); } },
      { label: () => 'FILL EVERYONE\'S POWER', ok: () => { for (const f of bt.fighters) f.power = 100; SND.sfx('charge'); } },
      { label: () => 'CLEAR ENEMIES', ok: () => { for (const f of bt.fighters) if (f.team === 2) f.gone = true; } },
      { label: () => 'CLEAR EVERYONE ELSE', ok: () => { for (const f of bt.fighters) if (f !== me.p && f.human < 0) f.gone = true; } },
      { label: () => 'BACK TO THE FIGHT', ok: () => { me.open = false; } },
    ];
  }
  swap(bt) {
    const old = this.p, id = this.pool[this.as];
    old.gone = true; old.keep = false;
    this.p = this.hero(bt, id, old.x); this.p.y = old.y; this.p.face = old.face;
    bt.fx.burst(this.p.x, this.p.cy, '#ffd23a', 12); SND.sfx('summon');
  }
  toggleP2(bt) {
    this.p2 = !this.p2; INP.twoP = this.p2;
    if (this.p2) { this.p2f = bt.spawn(U.pick(HEROES), { team: 2, human: 1, x: 340, y: bt.stage.floor, face: -1 }); this.p2f.keep = true; }
    else if (this.p2f) { this.p2f.gone = true; this.p2f.keep = false; this.p2f = null; }
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.p, 8, 6, { w: 110 });
    if (this.p2f && !this.p2f.gone) HUD.panel(ctx, this.p2f, W - 8, 6, { label: 'P2', right: true, w: 110 });
    else FONT.draw(ctx, 'FIGHTERS ' + bt.fighters.filter(f => f.alive).length, W - 8, 6, { c: '#ffffff', small: true, a: 'right', ol: '#120c1c' });
    if (!this.open) HUD.hint(ctx, INP.touchMode ? 'TAP II FOR SANDBOX TOOLS' : 'TAB: SANDBOX TOOLS   ESC: PAUSE');
  }
}
