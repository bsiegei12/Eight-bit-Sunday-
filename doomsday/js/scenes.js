/* scenes.js — the fight screen (with its pause menu and the sandbox tools), the results screen, the two endings,
   and Flow: which screen leads to which for every mode. */
'use strict';

const DIFFS = ['easy', 'normal', 'hard'];
const TIPS = {
  versus: 'KNOCK OUT YOUR RIVAL TO WIN A ROUND. HOLD DOWN TO GUARD; DOWN + LEFT OR RIGHT ROLLS.',
  hero: 'CLEAR THE WAVES, THEN BEAT THE BOSS. YOUR TWO ALLIES FOLLOW YOUR LEAD.',
  incursion: 'HOLD DOWN AT THE BOMB TO DISABLE A LOCK. VILLAINS ON THE BOMB SPEED UP THE TIMER. TAKING A HIT COSTS PROGRESS.',
  doom: 'DEFEAT EVERY HERO. EACH ONE BRINGS DOOM CLOSER TO GODHOOD. YOUR WITCHES HEAL YOU AND FALLEN DOOMBOTS ARE REPLACED.',
  court: 'KEEP THE COURT AWAY FROM THE LAMP. WHILE IT BURNS IT HEALS YOU; WHEN IT GOES OUT THEY HIT HARDER. HOLD DOWN AT THE LAMP TO RELIGHT IT.',
  sandbox: 'SANDBOX TOOLS: SPAWN ANYONE ON EITHER SIDE, CHANGE GRAVITY, SPEED, STAGE AND MORE.',
};

class BattleScene {
  constructor(make, info = {}) { this.make = make; this.info = info; this.build(); }
  build() {
    const c = this.make();
    this.mode = c.mode;
    this.bt = new Battle({ stage: c.stage, mode: c.mode, opts: c.opts });
    this.mode.setup(this.bt);
    this.paused = false; this.sub = null; this.leaving = false;
    this.pm = new ListMenu(this.pauseItems(), { w: 200 });
  }
  enter() { SND.play(this.mode.music || this.bt.stage.music); document.body.classList.add('inbattle'); document.body.classList.remove('paused'); }
  exit() { document.body.classList.remove('inbattle', 'paused'); }
  get sandbox() { return this.mode instanceof SandboxMode; }
  get player() { return this.mode.p || this.mode.a; }
  pauseItems() {
    const it = [{ label: 'RESUME', ok: () => this.resume() }];
    if (this.sandbox) it.push({ label: 'SANDBOX TOOLS', ok: () => { this.resume(); this.tools(); } });
    it.push({ label: 'RESTART', ok: () => { this.exit(); this.build(); this.enter(); } });
    it.push({ label: 'CONTROLS', ok: () => { this.sub = new ControlsScene(() => { this.sub = null; }); } });
    it.push({ label: 'QUIT TO MENU', ok: () => Flow.menu(this.info.menu || 0) });
    return it;
  }
  pause() {
    if (this.paused || this.leaving || (this.sandbox && this.mode.open)) return;
    this.paused = true; this.pm.i = 0; SND.sfx('back'); document.body.classList.add('paused');
  }
  resume() { this.paused = false; if (!this.mode.choice) document.body.classList.remove('paused'); }
  tools() { this.mode.open = true; document.body.classList.add('paused'); SND.sfx('select'); }
  update() {
    if (this.sub) { this.sub.update(); return; }
    if (this.sandbox && this.mode.open) {
      const ev = INP.menu();
      if (ev.back || INP.keyPressed('Tab')) { this.mode.open = false; SND.sfx('back'); }
      else this.mode.menu.update(ev);
      if (!this.mode.open) document.body.classList.remove('paused');
      return;
    }
    if (this.paused) {
      if (INP.keyPressed('KeyP') || INP.keyPressed('Escape')) { this.resume(); return; }
      const ev = INP.menu();
      if (ev.back) { this.resume(); return; }
      this.pm.update(ev);
      return;
    }
    if (this.info.demo) {
      const ev = INP.menu();
      if (ev.ok || ev.back || ev.start || INP.ptr.click || (this.mode.result && this.mode.endIn <= 0)) { Game.go(new TitleScene()); return; }
      this.bt.frame(); if (this.mode.result) this.mode.endIn -= DT; return;
    }
    if (INP.pausePressed()) { this.pause(); return; }
    if (this.mode.choice) { this.mode.choose(INP.menu()); return; }
    if (this.sandbox && INP.keyPressed('Tab')) { this.tools(); return; }
    if (INP.ptr.click && hit({ x: W - 22, y: H - 20, w: 22, h: 20 }) && !INP.touchMode) { this.pause(); return; }
    this.bt.frame();
    const m = this.mode;
    if (m.result && !this.leaving) {
      m.endIn -= DT;
      if (m.endIn <= 0) { this.leaving = true; Game.go(new ResultsScene(m.result, this)); }
    }
  }
  draw(ctx) {
    this.bt.draw(ctx);
    if (this.mode.drawHUD) this.mode.drawHUD(ctx, this.bt);
    if (!INP.touchMode && !this.paused && !this.mode.open && !this.info.demo) { ctx.globalAlpha = 0.5; txt(ctx, 'II', W - 14, H - 14, { c: '#ffffff', small: true }); ctx.globalAlpha = 1; }
    if (this.sandbox && this.mode.open) {
      dim(ctx, 0.55);
      box(ctx, W / 2 - 116, 12, 232, 240, 'rgba(20,12,36,0.94)', '#2f8a52');
      txt(ctx, 'SANDBOX TOOLS', W / 2, 17, { c: '#5be38a', a: 'center' });
      this.mode.menu.draw(ctx, W / 2, 31, { lh: 12 });
      footer(ctx, INP.touchMode ? 'TAP < > TO CHANGE, THE MIDDLE TO USE' : '↑ ↓ CHOOSE   ← → CHANGE   ENTER USE   TAB / ESC CLOSE');
    }
    if (this.info.demo) { txt(ctx, 'DEMO', W / 2, H - 30, { c: '#ffd23a', a: 'center', s: 2 }); if (Math.floor(this.bt.t * 2) % 2) txt(ctx, INP.touchMode ? 'TAP TO PLAY' : 'PRESS START', W / 2, H - 12, { c: '#ffffff', a: 'center' }); }
    if (this.paused) this.drawPause(ctx);
    if (this.sub) this.sub.draw(ctx);
  }
  drawPause(ctx) {
    dim(ctx, 0.66);
    txt(ctx, 'PAUSED', W / 2, 16, { c: '#ffd23a', a: 'center', s: 3 });
    const n = this.pm.items.length, top = 48;
    box(ctx, W / 2 - 105, top, 210, n * 14 + 8, 'rgba(20,12,36,0.94)');
    this.pm.draw(ctx, W / 2, top + 7, { lh: 14 });
    const f = this.player; let y = top + n * 14 + 18;
    if (f) {
      const K = INP.touchMode ? ['ATK', 'SPC', 'POW', 'ULT'] : INP.twoP ? ['F', 'G', 'H', 'R'] : ['J', 'K', 'L', 'I'], d = f.def;
      txt(ctx, d.name + ' - MOVES', W / 2, y, { c: '#ffffff', a: 'center' }); y += 11;
      [[K[0], 'ATTACK', 'TAP FOR A COMBO, ALSO IN THE AIR'], [K[1], 'SPECIAL', d.spc && d.spc.name], [K[2], 'POWER', d.pow && d.pow.name], [K[3], 'ULTIMATE', d.ult ? d.ult.name + '  (NEEDS A FULL POWER BAR)' : '']]
        .forEach(([k, n2, v]) => { if (!v) return; txt(ctx, k, 120, y, { c: '#ffd23a', small: true }); txt(ctx, n2, 140, y, { c: '#9fc0ff', small: true }); txt(ctx, v, 184, y, { c: '#ffffff', small: true }); y += 8; });
    }
    const tip = TIPS[this.info.kind];
    if (tip) FONT.wrap(tip, 380, 1, true).forEach((l, k) => txt(ctx, l, W / 2, y + 6 + k * 8, { c: '#d8d0e8', a: 'center', small: true }));
  }
}

/* ---------------- results ---------------- */
class ResultsScene {
  constructor(res, bs) {
    this.res = res; this.bs = bs; this.t = 0; this.stage = bs.bt.stage.id;
    this.m = new ListMenu(Flow.after(res, bs), { w: 170 });
    const w = res.winner, f = w || res.hero;
    this.def = f ? f.def : null; this.pose = w ? 'victory' : 'hurt';
    this.other = res.loser ? res.loser.def : null;
    const p = bs.player;
    this.stats = p && bs.info.kind !== 'versus' ? 'DAMAGE DEALT ' + Math.round(p.dealt) + '   KNOCKOUTS ' + p.kos : '';
    if (bs.info.kind === 'versus') this.stats = 'P1 DAMAGE ' + Math.round(bs.mode.a.dealt) + '   ' + (bs.mode.cfg.p2human ? 'P2' : 'CPU') + ' DAMAGE ' + Math.round(bs.mode.b.dealt);
  }
  enter() { SND.play(this.res.win ? 'victory' : 'defeat'); }
  update() { this.t += DT; if (this.t < 0.5) return; this.m.update(INP.menu()); }
  draw(ctx) {
    const r = this.res, t = this.t;
    const fy = menuBack(ctx, this.stage, 0.58);
    lightOn();
    if (this.other) {
      shadowAt(ctx, 214, fy, 16, 0.5);
      ctx.globalAlpha = 0.9; figure(ctx, this.other, 'hurt', 0, 214, fy, this.other.build === 'big' ? 1.7 : 2.1, -1, { t }); ctx.globalAlpha = 1;
    }
    if (this.def) {
      const d = this.def, sc = d.build === 'big' ? 2.8 : 3.5, rise = U.ease(Math.min(1, t * 3));
      shadowAt(ctx, 112, fy, 26, 0.7);
      figure(ctx, d, this.pose, this.pose === 'victory' ? t * 2 : 0, 112, fy + (1 - rise) * 10, sc, 1, { t });
    }
    lightOff(ctx);
    const s = FONT.width(r.title, 3.4, false, true) < W - 24 ? 3.4 : 2.4, inn = U.ease(Math.min(1, t * 4));
    ctx.globalAlpha = inn;
    txt(ctx, r.title, W / 2, 10 + (1 - inn) * -10, { c: r.win ? '#ffd23a' : '#ff6a6a', a: 'center', s, disp: true, sh: 'rgba(0,0,0,0.6)' });
    ctx.globalAlpha = 1;
    txt(ctx, r.sub, W / 2, 42, { c: '#ffffff', a: 'center', s: 1.1 });
    if (this.stats) txt(ctx, this.stats, W / 2, 55, { c: '#b8acd0', a: 'center', small: true });
    if (this.def && r.winner && this.def.quote) {
      const lines = FONT.wrap('\u201c' + this.def.quote + '\u201d', 168, 1, true);
      box(ctx, 26, 68, 178, lines.length * 8 + 9, 'rgba(10,6,22,0.88)', '#7a6aae', 6);
      lines.forEach((l, k) => txt(ctx, l, 115, 73 + k * 8, { c: '#ffffff', a: 'center', small: true }));
    }
    const n = this.m.items.length;
    box(ctx, 300 - 94, 118, 188, n * 14 + 10, 'rgba(14,9,28,0.88)', '#6a5aa8', 7);
    this.m.draw(ctx, 300, 126, { lh: 14 });
    footer(ctx);
  }
}

/* ---------------- endings ---------------- */
class EndingScene {
  constructor(kind, hero) { this.kind = kind; this.hero = hero; this.t = 0; }
  enter() { SND.play(this.kind === 'doom' ? 'boss' : 'victory'); }
  update() {
    this.t += DT; const ev = INP.menu();
    if (this.t > 2.5 && (ev.ok || ev.back || INP.ptr.click)) { SND.sfx('select'); Flow.menu(this.kind === 'doom' ? 3 : this.kind === 'court' ? 5 : 0); }
  }
  lines() {
    if (this.kind === 'court') return [['THE SUN CAME UP', '#ffd890', 3], ['THE COURT FOLDED ITSELF AWAY WITH THE LAST OF THE DARK.', '#ffffff', 1], ['SOMEBODY OPENED A BAKERY WINDOW. THE TRAM RANG ITS BELL.', '#ffffff', 1],
      ['THE LAMP WAS STILL BURNING, SO THEY LET IT.', '#8fe8e0', 1], ['NOW TRY ENDLESS.', '#ffd890', 1]];
    return this.kind === 'doom'
      ? [['ALL HAIL', '#ffe27a', 2], ['GOD EMPEROR DOOM', '#ffe27a', 3], ['THE HEROES HAVE FALLEN. THE BROKEN WORLDS ARE STITCHED', '#ffffff', 1],
        ['INTO ONE: BATTLEWORLD. AND DOOM ALONE RULES IT.', '#ffffff', 1], ['UNLOCKED: PLAY AS GOD EMPEROR DOOM IN 1 VS 1 AND SANDBOX!', '#3aff7a', 1]]
      : [['THE WORLD IS SAVED', '#ffd23a', 3], ['DOOM\'S ENGINE LIES IN RUINS AND THE INCURSIONS HAVE STOPPED.', '#ffffff', 1],
        ['WHEN THE WORLD NEEDS THEM, THE AVENGERS WILL ASSEMBLE.', '#ffffff', 1], ['THANK YOU FOR PLAYING!', '#5be38a', 1], ['NOW TRY DOOM MODE... IF YOU DARE.', '#3aff7a', 1]];
  }
  draw(ctx) {
    const t = this.t;
    if (this.kind === 'doom') {
      const fy = menuBack(ctx, 'battleworld', 0.28);
      const g = lightOn();
      g.save(); g.translate(240, fy - 60);
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + t * 0.1; g.globalAlpha = 0.08 + 0.05 * Math.sin(t * 1.5 + i); g.fillStyle = '#ffe27a'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 320, a, a + 0.1); g.fill(); }
      g.restore(); g.globalAlpha = 1;
      ['cap', 'ironman', 'thor', 'strange', 'spidey', 'witch', 'panther', 'marvel'].forEach((id, i) => {
        const left = i < 4, x = left ? 36 + i * 36 : 444 - (i - 4) * 36, d = CHAR[id];
        shadowAt(ctx, x, fy, 12, 0.5); figure(ctx, d, 'kneel', 0, x, fy, d.build === 'big' ? 1.5 : 1.8, left ? 1 : -1, { t });
      });
      shadowAt(ctx, 240, fy, 30, 0.7);
      figure(ctx, CHAR.ged, 'victory', t * 1.4, 240, fy, 2.7, 1, { t });
      lightOff(ctx);
    } else if (this.kind === 'court') {
      const fy = menuBack(ctx, 'quarter', 0.18), g = lightOn();
      GFX.dot(g, 240, fy, 300, '#ff9a4a', 0.2 + Math.min(0.25, t * 0.04));
      LAMPLIGHTERS.filter(h => h !== this.hero).forEach((id, i) => { const x = [70, 146, 334, 410][i], d = CHAR[id]; shadowAt(ctx, x, fy, 16, 0.5); figure(ctx, d, 'victory', t * 1.6 + i * 0.6, x, fy, d.build === 'big' ? 1.9 : 2.3, x < 240 ? 1 : -1, { t }); });
      if (this.hero) { const d = CHAR[this.hero]; shadowAt(ctx, 240, fy, 26, 0.7); figure(ctx, d, 'victory', t * 1.8, 240, fy, d.build === 'big' ? 2.6 : 3.2, 1, { t }); }
      lightOff(ctx);
    } else {
      const fy = menuBack(ctx, 'nyc', 0.28);
      lightOn();
      const ids = HEROES.filter(h => h !== this.hero).slice(0, 14);
      ids.forEach((id, i) => {
        const left = i < 7, x = left ? 20 + i * 27 : 460 - (i - 7) * 27, d = CHAR[id];
        shadowAt(ctx, x, fy, 10, 0.5); figure(ctx, d, 'victory', t * 1.6 + i * 0.6, x, fy, d.build === 'big' ? 1.3 : 1.6, left ? 1 : -1, { t });
      });
      if (this.hero) { const d = CHAR[this.hero]; shadowAt(ctx, 240, fy, 26, 0.7); figure(ctx, d, 'victory', t * 1.8, 240, fy, d.build === 'big' ? 2.6 : 3.2, 1, { t }); }
      lightOff(ctx);
    }
    let y = 14;
    this.lines().forEach(([s, c, sc], k) => {
      if (t < 0.5 + k * 0.7) return;
      txt(ctx, s, W / 2, y, { c, a: 'center', s: sc, small: sc === 1, sh: sc > 1 ? 'rgba(0,0,0,0.6)' : undefined });
      y += sc === 1 ? 10 : sc * 7 + 6;
    });
    if (t > 2.5 && Math.floor(t * 2) % 2) txt(ctx, INP.touchMode ? 'TAP TO CONTINUE' : 'PRESS ENTER', W / 2, H - 20, { c: '#ffffff', a: 'center', small: true });
    footer(ctx);
  }
}

/* ---------------- how the screens connect ---------------- */
const Flow = {
  c: { diff: 'normal', level: 'normal', rounds: 3, p2human: false, even: false, timer: 99, hpPct: 100, power: 0, hero: 'cap', chapter: 0, doomStage: 0, p1: 'cap', p2: 'doom', stage: 'nyc', sbHero: 'ironman', sbStage: 'carrier', lamp: 'nightline', endless: false },
  cyc(list, v, d) { const i = Math.max(0, list.indexOf(v)); return list[(i + d + list.length) % list.length]; },
  menu(i = 0) { Game.go(new MainMenu(i)); },
  demo() {
    const all = ROSTER.filter(r => r.side !== 'minion' && !r.unlock).map(r => r.id), p1 = U.pick(all), p2 = U.pick(all.filter(i => i !== p1)), stage = U.pick(STAGES.list).id;
    Game.go(new BattleScene(() => ({ stage, mode: new VersusMode({ p1, p2, demo: true, level: 'hard', rounds: 1, stage }) }), { kind: 'versus', demo: true }));
  },
  open(id) {
    const go = {
      hero: () => this.heroSetup(), versus: () => this.versusSetup(), incursion: () => this.incSetup(), doom: () => this.doomSetup(), sandbox: () => this.sbPick(), court: () => this.courtSetup(),
      controls: () => Game.go(new ControlsScene(() => this.menu(6))), settings: () => Game.go(new SettingsScene(() => this.menu(7))),
    };
    go[id]();
  },
  diffItem() { const c = this.c; return { label: () => 'DIFFICULTY: ' + c.diff.toUpperCase(), lr: d => { c.diff = this.cyc(DIFFS, c.diff, d); } }; },

  /* hero mode: chapter + difficulty, hero, intro dialogue, fight, results, outro, next chapter */
  heroSetup() {
    const c = this.c, prog = Store.get('hero', 0), max = Math.min(CHAPTERS.length - 1, prog);
    c.chapter = Math.min(c.chapter, max);
    const s = new SetupScene('HERO MODE', [
      { label: () => 'CHAPTER ' + (c.chapter + 1) + ': ' + CHAPTERS[c.chapter].title, lr: d => { c.chapter = U.clamp(c.chapter + d, 0, max); } },
      this.diffItem(),
      { label: 'CHOOSE YOUR HERO', ok: () => this.heroPick() },
    ], () => this.menu(0), () => 'TEAM UP WITH TWO AVENGERS, CLEAR THE WAVES OF DOOMBOTS, THEN TAKE DOWN THE BOSS. CLEAR A CHAPTER TO OPEN THE NEXT.   CHAPTERS CLEARED: ' + prog + '/' + CHAPTERS.length);
    s.bg = CHAPTERS[c.chapter].stage; Game.go(s);
  },
  heroPick() {
    Game.go(new CharSelect({ pool: HEROES, title: 'HERO MODE: CHOOSE YOUR HERO', start: this.c.hero, bg: CHAPTERS[this.c.chapter].stage,
      onBack: () => this.heroSetup(), onDone: ([id]) => { this.c.hero = id; this.chapter(this.c.chapter); } }));
  },
  chapter(k) { const ch = CHAPTERS[k]; this.c.chapter = k; Game.go(new StoryScene(ch.intro, ch.stage, () => this.heroGo(k), this.c.hero)); },
  heroGo(k) {
    const hero = this.c.hero, diff = this.c.diff;
    Game.go(new BattleScene(() => ({ stage: CHAPTERS[k].stage, mode: new HeroMode({ chapter: k, hero, diff }) }), { kind: 'hero', k, menu: 0 }));
  },

  /* 1 vs 1 */
  versusSetup() {
    const c = this.c;
    Game.go(new SetupScene('1 VS 1', [
      { label: () => 'OPPONENT: ' + (c.p2human ? 'PLAYER 2' : 'CPU'), lr: () => { c.p2human = !c.p2human; } },
      { label: () => 'CPU LEVEL: ' + c.level.toUpperCase(), lr: d => { c.level = this.cyc(['easy', 'normal', 'hard', 'legend'], c.level, d); }, dis: () => c.p2human },
      { label: () => 'ROUNDS: BEST OF ' + c.rounds, lr: d => { c.rounds = this.cyc([1, 3, 5], c.rounds, d); } },
      { label: () => 'POWER SCALING: ' + (c.even ? 'EVEN FIGHT' : 'REALISTIC'), lr: () => { c.even = !c.even; } },
      { label: () => 'TIMER: ' + (c.timer ? c.timer + ' SECONDS' : 'NONE'), lr: d => { c.timer = this.cyc([30, 60, 99, 0], c.timer ?? 99, d); } },
      { label: () => 'HEALTH: ' + (c.hpPct || 100) + '%', lr: d => { c.hpPct = this.cyc([50, 75, 100, 150, 200], c.hpPct || 100, d); } },
      { label: () => 'STARTING POWER: ' + ({ 0: 'EMPTY', 50: 'HALF', 100: 'FULL' }[c.power || 0]), lr: d => { c.power = this.cyc([0, 50, 100], c.power || 0, d); } },
      { label: 'CHOOSE FIGHTERS', ok: () => this.versusPick() },
    ], () => this.menu(1), () => (c.even ? 'EVEN FIGHT: EVERYONE FIGHTS ON THE SAME POWER TIER, SO ONLY SKILL AND MOVES MATTER. ' : 'REALISTIC: EVERY FIGHTER HAS THEIR TRUE POWER TIER, FROM STREET LEVEL TO BEYOND. A COSMIC BEING WILL CRUSH A STREET-LEVEL HERO. ')
      + (c.p2human ? 'TWO PLAYERS: P1 USES W A S D WITH F G H R, P2 THE ARROWS WITH J K L I. GAMEPADS WORK TOO.' : 'PICK YOUR FIGHTER, THEN WHO THE CPU PLAYS.')));
  },
  versusPick() {
    const c = this.c; INP.twoP = c.p2human;
    Game.go(new CharSelect({ pool: ROSTER.map(r => r.id), title: c.p2human ? 'PLAYER 1 AND PLAYER 2, CHOOSE!' : 'CHOOSE YOUR FIGHTER', two: c.p2human, cpu2: !c.p2human, bg: 'nyc',
      onBack: () => this.versusSetup(), onDone: ids => { c.p1 = ids[0]; c.p2 = ids[1]; this.versusStage(); } }));
  },
  versusStage() { Game.go(new StageSelect(id => { this.c.stage = id; this.versusGo(); }, () => this.versusPick())); },
  versusGo() {
    const c = Object.assign({}, this.c);
    Game.go(new BattleScene(() => ({ stage: c.stage, mode: new VersusMode({ p1: c.p1, p2: c.p2, p2human: c.p2human, level: c.level, rounds: c.rounds, stage: c.stage, even: !!c.even, timer: c.timer ?? 99, hpPct: c.hpPct || 100, power: c.power || 0 }) }), { kind: 'versus', menu: 1 }));
  },

  /* incursion */
  incSetup() {
    const best = Store.get('incBest', 0);
    Game.go(new SetupScene('INCURSION', [this.diffItem(), { label: 'CHOOSE YOUR HERO', ok: () => this.incPick() }], () => this.menu(2),
      () => 'ANOTHER EARTH IS FALLING INTO OURS. YOU ALONE STAND BETWEEN A CABAL OF VILLAINS AND THE BOMB. HOLD DOWN AT THE BOMB TO DISABLE ITS 3 LOCKS BEFORE TIME RUNS OUT, THEN DEFEAT THE VILLAINS.' + (best ? '   BEST: ' + best + ' SECONDS TO SPARE' : '')));
  },
  incPick() {
    Game.go(new CharSelect({ pool: HEROES, title: 'INCURSION: CHOOSE YOUR HERO', start: this.c.hero, bg: 'incursion',
      onBack: () => this.incSetup(), onDone: ([id]) => { this.c.hero = id; this.incGo(); } }));
  },
  incGo() { const hero = this.c.hero, diff = this.c.diff; Game.go(new BattleScene(() => ({ stage: 'incursion', mode: new IncursionMode({ hero, diff }) }), { kind: 'incursion', menu: 2 })); },

  /* the hollow court */
  courtSetup() {
    const c = this.c, best = Store.get('courtBest', 0), s = new SetupScene('THE HOLLOW COURT', [
      { label: () => 'LENGTH: ' + (c.endless ? 'ENDLESS' : 'SEVEN NIGHTS'), lr: () => { c.endless = !c.endless; } },
      this.diffItem(),
      { label: 'CHOOSE YOUR LAMPLIGHTER', ok: () => this.courtPick() },
    ], () => this.menu(5), () => 'AN ORIGINAL STORY. ONE LAMP IS STILL BURNING IN THE QUARTER, AND THE HOLLOW COURT WANTS IT OUT. HOLD IT THROUGH THE NIGHT, THEN PICK ONE OF THREE GIFTS EACH MORNING.' + (best ? '   BEST: ' + best + (best === 1 ? ' NIGHT' : ' NIGHTS') : ''));
    s.bg = 'quarter'; Game.go(s);
  },
  courtPick() {
    Game.go(new CharSelect({ pool: LAMPLIGHTERS, title: 'WHO KEEPS THE LAMP?', start: this.c.lamp, bg: 'quarter', onBack: () => this.courtSetup(),
      onDone: ([id]) => { this.c.lamp = id; Game.go(new StoryScene([['magink', 'ONE LAMP REMAINS LIT IN THIS QUARTER. THAT IS A VIOLATION.'], ['noctille', 'LET THEM KEEP IT A LITTLE WHILE. IT WILL MAKE THE DARK TASTE BETTER.'], ['@', 'THEN YOU HAD BETTER COME AND TAKE IT.']], 'quarter', () => this.courtGo(), id)); } }));
  },
  courtGo() { const hero = this.c.lamp, diff = this.c.diff, endless = this.c.endless; Game.go(new BattleScene(() => ({ stage: 'quarter', mode: new CourtMode({ hero, diff, endless }) }), { kind: 'court', menu: 5 })); },

  /* doom mode */
  doomSetup() {
    const c = this.c, prog = Store.get('doom', 0), max = Math.min(DOOM_STAGES.length - 1, prog);
    c.doomStage = Math.min(c.doomStage, max);
    const s = new SetupScene('DOOM MODE', [
      { label: () => 'STAGE ' + (c.doomStage + 1) + ': ' + DOOM_STAGES[c.doomStage].title, lr: d => { c.doomStage = U.clamp(c.doomStage + d, 0, max); } },
      this.diffItem(),
      { label: 'BEGIN THE CONQUEST', ok: () => this.doomStage(c.doomStage) },
    ], () => this.menu(3), () => 'YOU ARE DOCTOR DOOM, AND YOUR LATVERIAN WITCHES AND DOOMBOTS FIGHT AT YOUR SIDE. EVERY HERO YOU DEFEAT FEEDS YOUR GODHOOD. FILL IT, SEIZE THE POWER OF THE BEYONDERS AND BECOME GOD EMPEROR DOOM.   STAGES CLEARED: ' + prog + '/' + DOOM_STAGES.length);
    s.bg = 'latveria'; Game.go(s);
  },
  doomStage(k, god) {
    const S = DOOM_STAGES[k]; this.c.doomStage = k;
    const g = god ?? Math.round(Math.min(k, 3) * 100 / 3);
    Game.go(new StoryScene(S.intro, S.stage, () => this.doomGo(k, g), 'doom'));
  },
  doomGo(k, g) { const diff = this.c.diff; Game.go(new BattleScene(() => ({ stage: DOOM_STAGES[k].stage, mode: new DoomMode({ stage: k, god: g, diff }) }), { kind: 'doom', k, menu: 3 })); },

  /* sandbox */
  sbPick() {
    Game.go(new CharSelect({ pool: ROSTER.map(r => r.id), title: 'SANDBOX: CHOOSE WHO YOU PLAY', start: this.c.sbHero, bg: 'carrier',
      onBack: () => this.menu(4), onDone: ([id]) => { this.c.sbHero = id; this.sbStage(); } }));
  },
  sbStage() { Game.go(new StageSelect(id => { this.c.sbStage = id; this.sbGo(); }, () => this.sbPick())); },
  sbGo() { const hero = this.c.sbHero, stage = this.c.sbStage; Game.go(new BattleScene(() => ({ stage, mode: new SandboxMode({ hero, stage }) }), { kind: 'sandbox', menu: 4 })); },

  /* what the results screen offers next */
  after(res, bs) {
    const I = bs.info, retry = label => ({ label, ok: () => Game.go(new BattleScene(bs.make, bs.info)) }), menu = { label: 'MAIN MENU', ok: () => this.menu(I.menu || 0) };
    if (I.kind === 'versus') return [retry('REMATCH'), { label: 'NEW FIGHTERS', ok: () => this.versusPick() }, { label: 'NEW STAGE', ok: () => this.versusStage() }, menu];
    if (I.kind === 'hero') {
      if (!res.win) return [retry('TRY AGAIN'), { label: 'CHANGE HERO', ok: () => this.heroPick() }, menu];
      const ch = CHAPTERS[I.k], last = I.k >= CHAPTERS.length - 1, hero = this.c.hero;
      const next = () => Game.go(new StoryScene(ch.outro, ch.stage, () => (last ? Game.go(new EndingScene('hero', hero)) : this.chapter(I.k + 1)), hero));
      return [{ label: last ? 'CONTINUE' : 'NEXT CHAPTER', ok: next }, retry('REPLAY CHAPTER'), menu];
    }
    if (I.kind === 'incursion') return [retry(res.win ? 'PLAY AGAIN' : 'TRY AGAIN'), { label: 'CHANGE HERO', ok: () => this.incPick() }, menu];
    if (I.kind === 'court') return res.win ? [{ label: 'CONTINUE', ok: () => Game.go(new EndingScene('court', this.c.lamp)) }, retry('PLAY AGAIN'), menu] : [retry('TRY AGAIN'), { label: 'CHANGE LAMPLIGHTER', ok: () => this.courtPick() }, menu];
    if (I.kind === 'doom') {
      if (!res.win) return [retry('TRY AGAIN'), menu];
      if (I.k + 1 > Store.get('doom', 0)) Store.set('doom', Math.min(DOOM_STAGES.length, I.k + 1));
      const last = I.k >= DOOM_STAGES.length - 1;
      return [{ label: last ? 'CONTINUE' : 'NEXT CONQUEST', ok: () => (last ? Game.go(new EndingScene('doom')) : this.doomStage(I.k + 1, bs.mode.god)) }, menu];
    }
    return [menu];
  },
};
