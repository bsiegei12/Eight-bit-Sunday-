// game.js - runs the game: which screen is up, the fixed-step match loop, sound, and the bridge between them.
import { store, DEFAULTS } from './core/store.js';
import { clamp, clamp01, lerp } from './core/math.js';
import { TICK, PITCH } from './sim/constants.js';
import { LEVELS, levelById, adaptLevel } from './sim/difficulty.js';
import { Match } from './sim/match.js';
import { HumanController } from './sim/controller.js';
import { roleById } from './data/roles.js';
import { db } from './data/db.js';
import { kitTone } from './data/teams.js';
import { MatchView, QUALITY } from './render/view.js';
import { stadiumFor, TIMES } from './render/stadium.js';
import { openStudio } from './render/portrait.js';
import { CONDITIONS, conditionOf } from './data/weather.js';
import { CAMERAS } from './render/cameras.js';
import { Input } from './input/input.js';
import { Audio } from './audio/audio.js';
import { Hud } from './ui/hud.js';
import { UI } from './ui/ui.js';
import { homeScreens } from './ui/screens/home.js';
import { kickoffScreens } from './ui/screens/kickoff.js';
import { optionScreens } from './ui/screens/options.js';
import { matchScreens } from './ui/screens/match.js';
import { careerScreens } from './ui/screens/careers.js';
import { hubScreens } from './ui/screens/hub.js';
import { dayScreens } from './ui/screens/matchday.js';
import { profileScreens } from './ui/screens/profile.js';
import { Desk } from './career/desk.js';
import { Commentary } from './ui/commentary.js';
import { Director } from './director.js';

const $ = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms));
export function fatal(title, text) { const b = $('boot'); b.className = 'error'; b.hidden = false; b.querySelector('strong').textContent = title; $('boot-msg').textContent = text; }
const MOOD = ['Defend at all costs', 'Defensive', 'Balanced', 'Attacking', 'All-out attack'];

export class Game {
  constructor() {
    this.checkSaved(); this.canvas = $('view'); this.audio = new Audio(); this.input = new Input(this.canvas, $('touch')); this.hud = new Hud($('hud'), this.input);
    this.ui = new UI($('ui'), this); this.ui.add({ ...homeScreens, ...kickoffScreens, ...optionScreens, ...matchScreens, ...careerScreens, ...hubScreens, ...dayScreens, ...profileScreens }); this.roleById = roleById; this.desk = new Desk(this);
    this.state = 'boot'; this.acc = 0; this.last = 0; this.match = null; this.controller = null; this.spec = null; this.crowd = 0.15; this.fps = 60; this.slow = 0; this.director = new Director(this);
    this.view = new MatchView(this.canvas, this.pickQuality()); this.studio = openStudio(this.view.renderer);
    const size = () => this.view.resize(innerWidth, innerHeight); addEventListener('resize', size); size();
    addEventListener('pointerdown', () => this.audio.unlock()); addEventListener('keydown', () => this.audio.unlock());
    this.hud.e.pause.addEventListener('click', () => this.pause()); this.canvas.addEventListener('pointerdown', () => this.director.skip());
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fatal('The graphics context was lost', 'Your browser stopped drawing the match, usually because the device ran out of graphics memory. Reload the page and choose lower graphics in Settings.'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); }); addEventListener('blur', () => { if (this.state === 'match' && !this.noBlurPause) this.pause(); });
    this.input.onDevice = (kind, name, pad, mine) => {
      this.hud.cache.kk = null; this.hud.root.classList.toggle('touch', this.input.device === 'touch'); this.syncTouch(); const say = t => (this.ui.isOpen ? this.ui.toast(t) : this.hud.caption(t, 2.6, true));
      if (kind === 'connected') say(`${name} connected`); if (kind === 'disconnected') { if (mine && this.state === 'match') { this.pause('The controller was disconnected. Reconnect it, or carry on with the keyboard or touch.'); } say(`${name} disconnected`); }
    };
    this.applySettings();
  }
  /** Saved settings may come from an older version or a damaged save: anything unknown goes back to its default. */
  checkSaved() {
    const s = store.setup, d = DEFAULTS.setup, S = store.settings; if (!db.team(s.home) || !db.team(s.away) || s.home === s.away) Object.assign(s, { home: d.home, away: d.away });
    for (const k of ['homeKit', 'awayKit']) if (![0, 1, 2].includes(s[k])) s[k] = d[k]; if (![0, 1, -1].includes(s.side)) s.side = d.side; if (s.stadium !== 'home' && !db.team(s.stadium)) s.stadium = 'home';
    if (!TIMES[s.time]) s.time = d.time; if (!CONDITIONS[s.weather] && s.weather !== 'any') s.weather = d.weather; s.difficulty = levelById(s.difficulty).id; if (!(s.halfMinutes >= 2 && s.halfMinutes <= 15)) s.halfMinutes = d.halfMinutes; if (!s.sliders || typeof s.sliders !== 'object') s.sliders = {};
    if (!CAMERAS.some(c => c.id === S.camera)) S.camera = DEFAULTS.settings.camera; if (S.quality !== 'auto' && !QUALITY[S.quality]) S.quality = 'auto'; for (const k of ['deadL', 'deadR', 'outer', 'trigger', 'touchSize']) if (!Number.isFinite(S[k])) S[k] = DEFAULTS.settings[k];
  }
  pickQuality() { const q = store.settings.quality; if (q !== 'auto') return q; return this.auto || (this.auto = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4 ? 'medium' : 'high'); }
  applySettings(quality) {
    const s = store.settings; this.view.camera.mode = s.camera; this.view.camera.zoom = s.zoom; this.audio.applyVolumes(); if (this.controller) { this.controller.opts.passAssist = s.passAssist; this.controller.opts.autoSwitch = s.autoSwitch; }
    if (quality) { const q = this.pickQuality(); if (q !== this.view.quality) this.view.setQuality(q), this.view.resize(innerWidth, innerHeight); } store.save(); this.syncTouch();
  }
  syncTouch() { const t = $('touch'), S = store.settings, on = this.state === 'match' && !!this.controller && this.input.device === 'touch' && !this.ui.isOpen; t.hidden = !on; this.input.touch.active = on; t.style.setProperty('--ts', S.touchSize); t.classList.toggle('left', !!S.touchLeft); }

  // ------------------------------------------------------------------ screens

  async fade(work) { $('fade').classList.add('on'); await wait(270); await work(); await wait(60); $('fade').classList.remove('on'); }
  groundOf(spec) { return (!spec.stadium || spec.stadium === 'home' ? null : db.team(spec.stadium)) || spec.home; }
  loadGround(spec) {
    const g = this.groundOf(spec), time = spec.time || 'day', weather = spec.weather || 'clear', key = [g.id, time, weather, spec.away.id, spec.awayKit, this.view.quality].join(); if (this.groundKey === key) return; this.groundKey = key;
    this.view.loadStadium({ ...stadiumFor(g), ...(spec.fill ? { fill: spec.fill } : null) }, time, kitTone(spec.away.kits[spec.awayKit || 0]), weather);
  }
  /** The menu backdrop is a real ground with a real match going on in it. */
  backdrop() {
    const S = store.setup, spec = this.desk.scene() || { home: db.team(S.home), away: db.team(S.away), homeKit: S.homeKit, awayKit: S.awayKit, stadium: S.stadium, time: S.time, weather: S.weather === 'any' ? 'clear' : S.weather };
    this.view.stopReplay(); this.view.clearMatch(); this.loadGround(spec); this.match = new Match({ ...spec, halfMinutes: 10 }); this.controller = null; this.view.loadMatch(this.match); this.view.camera.play('orbit', { hideMarkers: true }); this.view.resetRecording();
    for (let i = 0; i < 600; i++) this.match.step(); this.match.drain();
  }
  /** After new clubs are chosen the ground behind the menu follows, once the choice has settled. */
  dressBackdrop() { clearTimeout(this.dress); this.dress = setTimeout(() => { if (this.state === 'menu') this.backdrop(); }, 500); }
  toTitle(screen = 'home') { return this.toMenu(() => { this.ui.start('home'); if (screen !== 'home') this.ui.open(screen); }); }
  /** Leave the pitch and put a screen up. */
  toMenu(show) { return this.fade(() => { this.state = 'menu'; this.spec = null; this.director.reset(); this.input.inMatch = false; this.audio.hush(); this.hud.root.hidden = true; this.backdrop(); show(); this.syncTouch(); }); }

  // ------------------------------------------------------------------ matches

  /** The single match set up on the kick-off screen. */
  exhibition() { const S = store.setup; return { home: db.team(S.home), away: db.team(S.away), homeKit: S.homeKit, awayKit: S.awayKit, side: S.side, stadium: S.stadium, time: S.time, weather: S.weather === 'any' ? ['clear', 'clear', 'clear', 'cloudy', 'cloudy', 'rain', 'rain', 'storm', 'mist', 'snow'][Math.floor(Math.random() * 10)] : S.weather, halfMinutes: S.halfMinutes, rules: { ...S.rules }, usesSetup: true }; }

  /**
   * Start a match. spec: { home, away, homeKit, awayKit, side: 0 | 1 | -1, stadium, time, weather, halfMinutes, rules, lineups, title, lock: player id, seed, career, onEnd(match) }
   */
  startMatch(spec) {
    if (this.starting) return; this.starting = true; this.spec = spec; this.audio.hush();
    this.fade(() => {
      this.starting = false; const S = store.settings, D = store.setup, level = D.adaptive ? (D.adaptX ??= LEVELS.indexOf(levelById(D.difficulty))) : D.difficulty;
      this.view.stopReplay(); this.view.clearMatch(); this.loadGround(spec); this.director.reset(); this.adaptNote = null; this.pauseNote = null;
      const m = this.match = new Match({ home: spec.home, away: spec.away, homeKit: spec.homeKit, awayKit: spec.awayKit, difficulty: level, sliders: D.sliders, adaptive: D.adaptive, halfMinutes: spec.halfMinutes || D.halfMinutes, humans: spec.side < 0 || spec.coach ? [] : [spec.side], coach: spec.coach ? spec.side : -1, solo: !!spec.lock, seed: spec.seed, rules: spec.rules, lineups: spec.lineups, start: spec.start, wet: conditionOf(spec.weather).wet, snow: conditionOf(spec.weather).snow });
      this.controller = null; this.place = null; if (spec.lock) { m.teams[spec.side].autoSubs = true; this.place = { t: 0, ok: 0, n: 0 }; } if (spec.side >= 0 && !spec.coach) { this.controller = new HumanController(m.teams[spec.side], { passAssist: S.passAssist, autoSwitch: S.autoSwitch, lock: spec.lock }); m.controllers.push(this.controller); }
      this.view.loadMatch(m); this.commentary = new Commentary(m, (t, urgent) => { this.hud.caption(t, urgent ? 3.4 : 2.6); this.audio.say(t, urgent); });
      this.ui.close(); this.hud.root.classList.remove('menu'); this.hud.start(m, this.controller, spec); this.hud.root.hidden = false; this.state = 'match'; this.input.inMatch = true; this.input.flush(); this.acc = 0; this.crowd = 0.3; this.syncTouch(); this.view.resetRecording();
      this.director.intro();
    }).catch(e => { this.starting = false; fatal('The match could not start', e.message); throw e; });
  }
  /** The side the user gives orders to: played by hand, or coached from the bench. */
  get mine() { return this.controller && !this.spec?.lock ? this.controller.team : this.spec?.coach ? this.match.teams[this.spec.side] : null; }
  firstHints() { if (this.controller && !store.data.seenHelp) { store.data.seenHelp = true; store.save(); this.tip = 9; } }
  pause(note = null) { if (this.state !== 'match' || this.ui.isOpen || !this.match || this.match.phase === 'fulltime' || this.director.end) return; this.pauseNote = note; this.audio.hush(); this.input.inMatch = false; this.input.releaseAll(); this.hud.root.classList.add('menu'); this.ui.start('pause'); this.syncTouch(); }
  resume() { this.pauseNote = null; this.ui.close(); this.hud.root.classList.remove('menu'); this.input.inMatch = true; this.input.flush(); this.last = 0; this.syncTouch(); if (this.controller) this.controller.charge = null; }
  nextHalf() { if (this.starting) return; this.starting = true; this.fade(() => { this.starting = false; this.match.startSecondHalf(); this.view.camera.stop(); this.view.resetRecording(); for (const e of this.match.drain()) this.event(e); this.resume(); }); }
  // Career matches report back to the career that is open.
  finishMatch() { this.desk.finish(); }
  simulateRest() { this.desk.simRest(); }
  talk(m) { return this.spec?.career ? this.desk.talk(m) : null; }
  /** The created player has been taken off, sent off or carried off. */
  benched(kind) { if (this.state !== 'match' || this.match.phase === 'fulltime') return; this.director.reset(); this.view.camera.stop(); this.audio.hush(); this.input.inMatch = false; this.input.releaseAll(); this.hud.root.classList.add('menu'); this.ui.start('benched', { kind }); this.syncTouch(); }
  /** Stay and watch: nobody is controlled any more. */
  watchOn() { this.match.controllers.length = 0; for (const p of this.match.players) p.controlled = false; this.match.teams[this.spec.side].human = false; this.controller = null; this.hud.start(this.match, null, this.spec); this.resume(); }
  /** How well the created player keeps to the position: near its place in the team's shape, or near the ball. */
  keepPlace(dt) {
    const P = this.place, p = this.controller?.player, m = this.match; if (!P || !p || m.phase !== 'play' || (P.t += dt) < 0.25) return; P.t = 0; const k = p.ai, b = m.ball, away = Math.hypot(p.x - (k.hx ?? p.x), p.z - (k.hz ?? p.z)), ball = Math.hypot(p.x - b.x, p.z - b.z), mine = m.possTeam === p.team, far = mine ? 19 : 14; P.n++; P.ok += ball < 13 ? 1 : clamp01(1.6 - away / far);
  }
  discipline() { return this.place?.n > 40 ? this.place.ok / this.place.n : null; }
  recordResult() {
    const m = this.match, c = this.controller?.team, D = store.setup; if (!c) return;
    if (!this.spec.career) store.addResult({ gf: c.goals, ga: c.opp.goals, us: c.data.id, them: c.opp.data.id });
    if (D.adaptive) { const was = D.adaptX ?? 1; D.adaptX = +adaptLevel(was, { gf: c.goals, ga: c.opp.goals, xgf: c.stats.xg, xga: c.opp.stats.xg }).toFixed(2); store.save(); const n = x => LEVELS[Math.round(x)].name; this.adaptNote = Math.abs(D.adaptX - was) < 0.05 ? null : `Adaptive difficulty: the next match will be a little ${D.adaptX > was ? 'harder' : 'easier'}${n(was) !== n(D.adaptX) ? ` (${n(D.adaptX)})` : ''}.`; }
  }
  /** Change mentality without leaving the match. */
  shiftMood(d) { const t = this.mine; if (!t) return; const T = t.tactics; T.mentality = clamp(Math.round((T.mentality + d * 0.5) * 2) / 2, -1, 1); t.base = { ...T }; this.hud.caption(`Mentality: ${MOOD[Math.round((T.mentality + 1) * 2)]}`, 1.8, true); }

  event(e) { const m = this.match; this.view.event(e, m); if (this.state !== 'match') return; this.audio.event(e, m); this.commentary.event(e); this.director.event(e); this.spec.onEvent?.(e, m); }

  // ------------------------------------------------------------------ frame

  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60; this.last = now; this.tickFrame(clamp(raw, 0, 0.1), raw);
  }
  tickFrame(dt, raw = dt) {
    this.studio.tick(this.ui.solid ? 24 : 6); const m = this.match, V = this.view, D = this.director, open = this.ui.isOpen; if (open) { this.input.pollMenu(raw); this.ui.top?.view?.frame?.(raw); }
    const paused = this.state === 'match' && this.ui.isOpen; let vdt = dt;
    if (this.state === 'match' && !paused && !open) {
      const it = this.controller?.intent || (this._it ||= { hit: {}, rel: {} }), wants = this.input.poll(it, this);
      if (D.busy) { if (Object.keys(it.hit).length && D.skippable) D.skip(); it.hit = {}; it.rel = {}; }
      if (!this.controller) { it.hit = {}; it.rel = {}; }
      for (const w of wants) {
        if (w === 'pause') { if (D.skippable && D.held) D.skip(); else { this.pause(); return this.tickFrame(0, 0); } }
        else if (w === 'camera') { const i = CAMERAS.findIndex(c => c.id === V.camera.mode), c = CAMERAS[(i + 1) % CAMERAS.length]; store.settings.camera = V.camera.mode = c.id; V.camera.cutNext = true; store.save(); this.hud.caption(`Camera: ${c.name}`, 1.6, true); }
        else if (!D.busy) this.shiftMood(w === 'attack' ? 1 : -1);
      }
    }
    if (m && !paused && !D.held && !(this.state === 'match' && (m.phase === 'halftime' || m.phase === 'fulltime'))) {
      const pace = this.state === 'match' ? m.profile.speed : 1; vdt = dt * pace; this.acc += vdt; let n = 0;
      while (this.acc >= TICK && n < 8) { this.acc -= TICK; n++; m.step(); for (const e of m.drain()) this.event(e); if (D.held) break; }
      if (n === 8) this.acc = 0;
      if (this.state === 'match') { D.playTick(dt); this.commentary.tick(dt); this.keepPlace(dt); } else if (m.phase === 'halftime' || m.phase === 'fulltime') this.backdrop();
    }
    if (paused) vdt = 0; else if (this.state === 'match') D.tick(dt);
    if (this.ui.solid && !this.starting) { this.audio.update(dt, this.crowd, this.state === 'match' ? 0.2 : 0.16); return; }
    V.update(vdt, clamp01(this.acc / TICK), { controller: D.held ? null : this.controller, dir: this.controller?.team.dir || 1, hideMarkers: this.state !== 'match' });
    this.atmosphere(dt, paused); if (this.state === 'match') { this.hud.root.classList.toggle('scene', !!D.cut || !!D.setShot || !!D.end); this.hud.update(vdt, V, !D.held && !V.replay); this.hints(vdt); this.touchMode(); }
    V.render(); if (raw > 0) this.watchSpeed(raw, paused);
  }
  atmosphere(dt, paused) {
    const m = this.match, V = this.view; if (!V.stadium) return;
    const b = m.ball, near = clamp01((Math.abs(b.x) - 18) / 30) * (1 - clamp01((Math.abs(b.z) - 14) / 26) * 0.5), base = this.state === 'match' ? 0.16 + near * 0.42 + (m.clock > 78 ? 0.08 : 0) : 0.14;
    this.crowd = this.crowd > base ? Math.max(base, this.crowd - dt * 0.16) : lerp(this.crowd, base, 1 - Math.exp(-dt * 1.4));
    const g = this.director.cut?.e.team.side; V.stadium.excite = g === 1 ? 0.12 : this.crowd; V.stadium.exciteAway = g === 0 ? 0.1 : g === 1 ? 1 : this.crowd * 0.8;
    this.audio.weather(V.stadium.T.rain * (this.state === 'match' ? (paused ? 0.3 : 1) : 0.25)); this.audio.update(dt, this.crowd, this.state === 'match' ? (paused ? 0.25 : 1) : 0.22);
    const cut = this.director.cut, [A, B] = m.teams; if (this.state !== 'match') V.stadium.show(null); else V.stadium.show({ a: A.goals, b: B.goals, home: A.data.short, away: B.data.short, colors: [A.kit.a, B.kit.a], clock: m.phase === 'fulltime' ? 'Full time' : m.phase === 'halftime' ? 'Half time' : `${Math.floor(m.clock)}'` }, cut ? 'GOAL' : null);
  }
  hints(dt) {
    const m = this.match, c = this.controller, H = this.hud, k = id => `<kbd>${this.input.label(id)}</kbd>`; if (!c || this.director.held || this.view.replay) { H.hint(null); return; }
    const r = m.restart, touch = this.input.device === 'touch', move = touch ? 'the stick' : this.input.device === 'pad' ? 'the left stick' : 'the direction keys'; let s = null;
    if ((m.phase === 'ready' || m.phase === 'setup') && r?.taker) {
      if (c.takes(r)) { if (r.type === 'penalty') s = `Hold ${k('shoot')} for height, hold ${move} toward a corner, let go`; else if (r.type === 'freekick' && r.shoot) s = `Aim with ${move}. Hold ${k('shoot')} to shoot, ${k('pass')} to pass`; else if (r.type === 'corner') s = `Hold ${k('lob')} to cross, ${k('pass')} to play it short`; else if (r.type === 'throwin') s = `Aim with ${move}, then ${k('pass')} to throw`; else if (r.type === 'goalkick') s = `${k('pass')} to play it short, hold ${k('lob')} to go long`; else if (r.type === 'freekick') s = `Aim with ${move}, then ${k('pass')} or ${k('lob')}`; }
      else if (r.type === 'penalty' && r.team !== c.team && (!this.spec.lock || c.player?.isGK)) s = `Hold a direction to dive that way, or ${k('pass')} to stay central`;
    } else if (m.ball.held?.isGK && m.ball.held.team === c.team && (!this.spec.lock || c.player === m.ball.held)) s = `Aim, then ${k('pass')} to roll, ${k('through')} to throw or ${k('lob')} to kick`;
    else if (this.tip > 0 && m.phase === 'play') { this.tip -= dt; const o = m.ball.owner; s = o && o.team !== c.team ? `Hold ${k('pass')} to close down, ${k('shoot')} to tackle, ${k('switch')} to switch player` : `Hold ${k('pass')} or ${k('shoot')} for more power, then let go. ${touch ? 'Push the stick to its edge' : `Hold ${k('sprint')}`} to sprint`; }
    H.hint(s);
  }
  touchMode() { if (this.input.device !== 'touch' || !this.controller) return; $('touch').classList.toggle('off', this.director.busy); const m = this.match, o = m.ball.owner || m.ball.held, t = this.controller.team; this.input.touch.mode(m.phase !== 'play' ? (m.restart?.team === t ? 'att' : 'def') : o?.isGK && o.team === t && m.ball.held ? 'gk' : (o ? o.team : m.possTeam) === t ? 'att' : 'def'); }
  /** Automatic graphics: step down when the frame rate stays low. */
  watchSpeed(raw, paused) {
    if (raw > 0.5 || document.hidden) return; this.fps = lerp(this.fps, 1 / raw, 0.03); if (store.settings.quality !== 'auto' || paused) return;
    this.slow = this.fps < 40 ? this.slow + raw : 0; if (this.slow > 5) { const n = { high: 'medium', medium: 'low' }[this.view.quality]; this.slow = 0; this.fps = 60; if (n) { this.auto = n; this.view.setQuality(n); this.view.resize(innerWidth, innerHeight); } }
  }

  // what the input layer asks of the view
  toWorld(x, y) { return this.view.camera.toWorld(x, y); }
  cursorOnPitch(px, py) { const c = this.view.camera.cam, v = this.view._v.set(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2, 0.5).unproject(c).sub(c.position); if (v.y > -0.001) return null; const t = -c.position.y / v.y; return { x: clamp(c.position.x + v.x * t, -PITCH.HL - 1, PITCH.HL + 1), z: clamp(c.position.z + v.z * t, -PITCH.HW - 1, PITCH.HW + 1) }; }
}
