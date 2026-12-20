/* modes.js — the rules of each game mode: 1 vs 1, Hero Mode (the story), Incursion (defuse the bomb),
   Doom Mode (become God Emperor) and Sandbox. A mode spawns fighters, reacts to KOs, draws its HUD and sets
   `result` when the fight is decided. */
'use strict';

const DIFF = {
  easy: { ai: 'easy', minion: 'minion', hp: 0.8, boss: 'normal', bossHp: 1.6, timer: 1.25, lives: 5, defuse: 2.6 },
  normal: { ai: 'normal', minion: 'minion', hp: 1, boss: 'hard', bossHp: 2.1, timer: 1, lives: 3, defuse: 3.2 },
  hard: { ai: 'hard', minion: 'easy', hp: 1.15, boss: 'legend', bossHp: 2.6, timer: 0.85, lives: 3, defuse: 3.8 },
};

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
  hero(bt, id, x) { const f = bt.spawn(id, { team: 1, human: 0, x, y: bt.stage.floor, face: 1 }); f.keep = true; return f; }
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
    const hm = id => ({ hpMul: CHAR[id].side === 'minion' ? 2.4 : 1 });
    this.a = bt.spawn(this.cfg.p1, Object.assign(hm(this.cfg.p1), this.cfg.demo ? { team: 1, x: 150, y: fl, face: 1, level: 'hard' } : { team: 1, human: 0, x: 150, y: fl, face: 1 }));
    this.b = bt.spawn(this.cfg.p2, Object.assign(hm(this.cfg.p2), this.cfg.p2human ? { team: 2, human: 1, x: 330, y: fl, face: -1 } : { team: 2, x: 330, y: fl, face: -1, level: this.cfg.level }));
    this.a.keep = this.b.keep = true;
    this.startRound(bt);
  }
  startRound(bt) {
    this.round++; this.time = 99; this.phase = 'intro'; this.pt = 0; bt.locked = true; this.fought = false;
    bt.fighters = bt.fighters.filter(f => f === this.a || f === this.b); bt.ents.length = 0;
    [[this.a, 150, 1], [this.b, 330, -1]].forEach(([f, x, face]) => { f.revive(x, bt.stage.floor); f.inv = 0; f.face = face; f.power = Math.min(f.power, 100); });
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
    const t = Math.ceil(this.time);
    ctx.fillStyle = '#120c1c'; ctx.fillRect(W / 2 - 14, 4, 28, 18); ctx.fillStyle = '#2a1a3e'; ctx.fillRect(W / 2 - 13, 5, 26, 16);
    FONT.draw(ctx, String(t), W / 2, 7, { c: t <= 10 ? '#ff4a4a' : '#ffffff', s: 2, a: 'center' });
    for (let i = 0; i < this.need; i++) {
      ctx.fillStyle = i < this.wins[0] ? '#ffd23a' : '#3a2a4a'; ctx.fillRect(W / 2 - 22 - i * 7, 25, 5, 5);
      ctx.fillStyle = i < this.wins[1] ? '#ffd23a' : '#3a2a4a'; ctx.fillRect(W / 2 + 17 + i * 7, 25, 5, 5);
    }
    if (this.a.hits >= 2) FONT.draw(ctx, this.a.hits + ' HITS', 10, 44, { c: '#ffd23a', s: 1, ol: '#120c1c' });
    if (this.b.hits >= 2) FONT.draw(ctx, this.b.hits + ' HITS', W - 10, 44, { c: '#ffd23a', s: 1, a: 'right', ol: '#120c1c' });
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
  { title: 'DOOMSDAY', stage: 'latveria', allies: ['ironman', 'witch', 'thing'], boss: 'doom', adds: 'doombot', phase2: true,
    waves: [[['doombot', 5]], [['doombot', 4], ['drone', 3]]],
    intro: [['doom', 'YOU CAME ALL THIS WAY TO KNEEL. HOW THOUGHTFUL.'], ['ironman', 'WE CAME TO SHUT DOWN YOUR SCIENCE PROJECT, VICTOR.'], ['doom', 'SCIENCE? THIS IS DESTINY.']],
    outro: [['cap', 'THE WORLDS ARE PULLING APART. EARTH IS SAFE.'], ['@', 'AVENGERS... WE DID IT.']] },
];

class HeroMode extends Mode {
  constructor(cfg) { super(cfg); this.ch = CHAPTERS[cfg.chapter]; this.lives = this.D.lives; this.wave = 0; this.music = STAGES[this.ch.stage].music; }
  setup(bt) {
    INP.twoP = false;
    this.p = this.hero(bt, this.cfg.hero, 110);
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
      this.boss = this.drop(bt, this.ch.boss, { boss: true, hpMul: this.D.bossHp, level: this.D.boss, side: 1, x: 400 });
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
      bt.stage = STAGES.battleworld; bt.flash('#ffffff', 1.4); bt.shake(10); SND.sfx('boom');
      this.boss = bt.spawn('ged', { team: 2, boss: true, hpMul: this.D.bossHp * 0.85, level: this.D.boss, x: d.x, y: bt.stage.floor, face: -1 });
      this.boss.keep = true;
      bt.say('GOD EMPEROR DOOM', '#ffe27a', 2.6, true);
      this.later(bt.t + 1.6, () => { bt.locked = false; this.phase = 'boss'; this.addT = 10; });
    });
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.p, 8, 6, { lives: this.lives, w: 110 });
    this.allies.forEach((a, i) => HUD.mini(ctx, a, 8 + i * 52, 36));
    FONT.draw(ctx, this.ch.title, W - 8, 6, { c: '#ffd23a', small: true, a: 'right', ol: '#120c1c' });
    const info = this.phase === 'boss' || this.phase === 'cine' ? 'BOSS FIGHT' : this.phase === 'won' ? 'VICTORY' : 'WAVE ' + this.wave + '/' + this.ch.waves.length;
    FONT.draw(ctx, info, W - 8, 14, { c: '#ffffff', small: true, a: 'right', ol: '#120c1c' });
    if (this.boss && this.boss.alive && this.phase !== 'cine') HUD.boss(ctx, this.boss);
  }
}

/* ======================= INCURSION ======================= */
class IncursionMode extends Mode {
  constructor(cfg) { super(cfg); this.lives = this.D.lives; this.time = Math.round(180 * this.D.timer); this.locks = 3; this.prog = 0; this.music = 'incursion'; this.bomb = { x: 240, y: 236, armed: true }; this.n = 0; this.trT = 0; this.ovT = 0; this.beep = 0; }
  setup(bt) {
    INP.twoP = false; this.bomb.y = bt.stage.floor;
    this.p = this.hero(bt, this.cfg.hero, 110);
    bt.say('DEFUSE THE INCURSION BOMB!', '#ff4a6a', 2.4);
    this.later(bt.t + 1.6, () => this.wave(bt));
  }
  wave(bt) {
    const n = this.n++, pool = U.shuffle(VILLAINS.filter(v => v !== 'doom'));
    const list = n === 0 ? [pool[0], 'doombot', pool[1], 'doombot'] : n === 1 ? [pool[2], 'drone', pool[3], 'drone'] : ['doom', 'doombot', pool[4] || pool[0], 'doombot'];
    list.forEach((id, i) => this.q.push({ t: bt.t + 0.4 + i * 0.9, spawn: true, fn: () => {
      const vil = CHAR[id].side === 'villain';
      const f = this.drop(bt, id, { level: vil ? this.D.ai : this.D.minion, hpMul: (vil ? 0.8 : 1) * this.D.hp, side: i % 2 });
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
      this.over = over; this.rate = 1 + over * 0.75;
      this.time -= DT * this.rate;
      if (over && (this.ovT -= DT) <= 0) { this.ovT = 1; bt.fx.text(B.x, B.y - 46, 'OVERLOAD!', '#ff4a4a'); SND.sfx('alarm'); }
      if (p.lastHit < DT * 1.5 && this.prog > 0) this.prog = Math.max(0, this.prog - 0.08);
      this.defusing = p.alive && p.onGround && Math.abs(p.x - B.x) < 26 && Math.abs(p.y - B.y) < 4 && p.pad.h.down && !p.act && p.state !== 'hurt' && p.lastHit > 0.35;
      if (this.defusing) {
        this.prog += DT / this.D.defuse;
        if ((this.beep += DT) > 0.18) { this.beep = 0; SND.sfx('tick'); bt.fx.spark(B.x + U.rnd(-6, 6), B.y - 20, '#9ff7ff', 2); }
        if (this.prog >= 1) this.lockDone(bt);
      }
      if ((this.trT += DT) > 9 && foes.length < 4 && this.n > 0) { this.trT = 0; const f = this.drop(bt, U.pick(['doombot', 'drone']), { level: this.D.minion, hpMul: this.D.hp }); if (Math.random() < 0.5) f.ai.goal = B; }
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
    if (p.alive) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.3); bt.fx.text(p.x, p.y - 40, '+HEALTH', '#5be38a'); SND.sfx('heal'); }
    bt.ents.push(new Area({ cx: B.x, cy: B.y - 12, r: 72, owner: this.p, team: 1, dmg: 6, kb: [320, -220], st: 24, heavy: true, color: '#9ff7ff', unblock: true }));
    if (this.locks > 0) { bt.say('LOCK ' + (3 - this.locks) + ' OF 3 DISABLED!', '#9ff7ff', 1.8); this.later(bt.t + 1.4, () => this.wave(bt)); }
    else {
      B.armed = false; this.phase = 'mop'; bt.say('BOMB DEFUSED! NOW STOP THE VILLAINS!', '#5be38a', 2.4); SND.play('battle');
      for (const e of bt.fighters) if (e.ai) e.ai.goal = null;
    }
  }
  boom(bt) {
    this.phase = 'boom'; this.bomb.armed = false; this.time = 0; bt.locked = true; SND.sfx('boom'); SND.stop();
    for (let i = 0; i < 12; i++) this.later(bt.t + i * 0.12, () => { bt.flash(i % 2 ? '#ff4a6a' : '#ffffff', 0.3); bt.shake(10); SND.sfx('boom'); bt.fx.burst(U.rnd(40, 440), U.rnd(40, 230), U.pick(['#ffffff', '#ff4a6a', '#ffd23a']), 16); });
    this.later(bt.t + 1.6, () => bt.flash('#ffffff', 2.5));
    this.finish({ kind: 'incursion', win: false, title: 'THE WORLDS COLLIDED', sub: 'THE BOMB WENT OFF. BOTH EARTHS ARE GONE.', winner: null, hero: this.p }, 3.4);
  }
  onKO(bt, f) {
    if (f === this.p) {
      if (this.lives > 0) { this.lives--; this.respawn(bt, f, 60); }
      else if (this.phase !== 'boom') this.finish({ kind: 'incursion', win: false, title: 'THE HERO HAS FALLEN', sub: 'THE CABAL WINS THIS ROUND.', hero: f, winner: null });
    } else f.removeOnKO = true;
  }
  drawBack(ctx, bt) {
    const B = this.bomb, x = Math.round(B.x), y = Math.round(B.y), t = bt.t;
    if (B.armed) { ctx.fillStyle = 'rgba(255,74,138,' + (0.12 + Math.sin(t * 6) * 0.08) + ')'; ctx.fillRect(x - 3, 0, 6, y - 30); }
    ctx.fillStyle = '#120c1c'; ctx.fillRect(x - 14, y - 30, 28, 30);
    ctx.fillStyle = '#3a3a4a'; ctx.fillRect(x - 13, y - 29, 26, 29); ctx.fillStyle = '#5a5a6e'; ctx.fillRect(x - 13, y - 29, 26, 3); ctx.fillRect(x - 13, y - 4, 26, 4);
    ctx.fillStyle = '#26262e'; ctx.fillRect(x - 10, y - 24, 20, 16);
    const core = B.armed ? (Math.floor(t * (this.time < 30 ? 8 : 3)) % 2 ? '#ff4a6a' : '#ff9bb0') : '#5be38a';
    ctx.fillStyle = core; ctx.fillRect(x - 4, y - 21, 8, 10);
    for (let i = 0; i < 3; i++) { ctx.fillStyle = i < 3 - this.locks ? '#5be38a' : '#ff3a3a'; ctx.fillRect(x - 9 + i * 7, y - 7, 4, 2); }
    if (B.armed) {
      FONT.draw(ctx, U.fmtTime(this.time), x, y - 42, { c: this.time < 30 ? '#ff4a4a' : '#ffffff', a: 'center', ol: '#120c1c' });
      if (this.prog > 0) {
        ctx.strokeStyle = '#120c1c'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y - 16, 20, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#9ff7ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y - 16, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.prog); ctx.stroke(); ctx.lineWidth = 1;
      }
    }
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.p, 8, 6, { lives: this.lives, w: 110 });
    const col = this.time < 30 && Math.floor(bt.t * 4) % 2 ? '#ff4a4a' : this.time < 30 ? '#ffb0b0' : '#ffffff';
    FONT.draw(ctx, U.fmtTime(this.time), W / 2, 6, { c: this.bomb.armed ? col : '#5be38a', s: 2, a: 'center', ol: '#120c1c' });
    FONT.draw(ctx, this.bomb.armed ? 'LOCKS LEFT: ' + this.locks : 'BOMB DEFUSED', W / 2, 24, { c: '#ff9bb0', small: true, a: 'center', ol: '#120c1c' });
    if (this.over && this.bomb.armed) FONT.draw(ctx, 'VILLAINS AT THE BOMB! TIME x' + this.rate.toFixed(1), W / 2, 32, { c: '#ff4a4a', small: true, a: 'center', ol: '#120c1c' });
    FONT.draw(ctx, 'FOES ' + bt.teamAlive(2).length, W - 8, 6, { c: '#ffffff', small: true, a: 'right', ol: '#120c1c' });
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
  { title: 'THE LAST STAND', stage: 'battleworld', ged: true, waves: [['strange', 'witch', 'marvel'], ['wolverine', 'shangchi', 'loki']],
    intro: [['strange', 'THIS IS OUR LAST STAND. HOLD NOTHING BACK.'], ['ged', 'STAND, THEN. A GOD ENJOYS AN AUDIENCE.']] },
];
class DoomMode extends Mode {
  constructor(cfg) { super(cfg); this.st = DOOM_STAGES[cfg.stage]; this.lives = this.D.lives; this.god = cfg.god || 0; this.wave = 0; this.music = this.st.ged ? 'boss' : 'doom'; }
  setup(bt) {
    INP.twoP = false;
    this.p = this.hero(bt, this.st.ged ? 'ged' : 'doom', 110);
    bt.viewTeam = 1;
    bt.say(this.st.title, '#3aff7a', 2.2);
    this.later(bt.t + 2.2, () => this.next(bt));
  }
  next(bt) {
    if (this.wave < this.st.waves.length) {
      const ids = this.st.waves[this.wave++];
      bt.say(ids.map(i => CHAR[i].short).join(' + '), '#9fd8ff', 1.6);
      const lvl = !this.st.ged ? this.D.ai : this.D.ai === 'easy' ? 'normal' : this.D.ai === 'normal' ? 'hard' : 'legend';
      ids.forEach((id, i) => this.q.push({ t: bt.t + 0.3 + i * 0.7, spawn: true, fn: () => { const f = this.drop(bt, id, { level: lvl, hpMul: this.D.hp * 0.95, side: i % 2 }); f.hero = true; } }));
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
      bt.flash('#ffffff', 1.6); bt.shake(12); SND.sfx('boom'); SND.play('boss');
      bt.say('GOD EMPEROR DOOM', '#ffe27a', 2.6, true);
      Store.set('unlocks', Object.assign(Store.get('unlocks', {}), { ged: true }));
      this.finish({ kind: 'doom', win: true, title: 'ASCENSION', sub: 'DOOM HAS BECOME A GOD.', winner: this.p }, 3.2);
    });
  }
  drawHUD(ctx, bt) {
    HUD.panel(ctx, this.p, 8, 6, { lives: this.lives, w: 110 });
    const w = 150, x = W - 8 - w;
    FONT.draw(ctx, 'GODHOOD', x, 6, { c: '#3aff7a', small: true, ol: '#120c1c' });
    HUD.bar(ctx, x, 13, w, 5, this.st.ged ? 1 : this.god / 100, this.st.ged || this.god >= 100 ? '#ffe27a' : '#3aff7a');
    FONT.draw(ctx, this.phase === 'cine' ? 'ASCENDING' : 'WAVE ' + this.wave + '/' + this.st.waves.length, W - 8, 22, { c: '#ffffff', small: true, a: 'right', ol: '#120c1c' });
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
