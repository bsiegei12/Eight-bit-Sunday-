// main.js - boots the game and runs it: screen flow, the fixed-step loop, and the "director" that decides when to
// cut to intros, set-piece cameras, celebrations and replays.
import { store, DEFAULTS } from './core/store.js';
import { clamp, clamp01, lerp } from './core/math.js';
import { TICK, PITCH } from './sim/constants.js';
import { LEVELS as DIFFICULTY } from './sim/difficulty.js';
import { Match } from './sim/match.js';
import { HumanController } from './sim/controller.js';
import { teamById, TEAMS, kitTone } from './data/teams.js';
import { MatchView, QUALITY } from './render/view.js';
import { stadiumFor, TIMES } from './render/stadium.js';
import { CAMERAS } from './render/cameras.js';
import { Input } from './input/input.js';
import { Audio } from './audio/audio.js';
import { Hud } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { Commentary } from './ui/commentary.js';

const $ = id => document.getElementById(id);
const CARD = { yellow: 'Yellow card', red: 'Red card', second: 'Second yellow, sent off' };

class Game {
  constructor() {
    this.checkSaved(); this.canvas = $('view'); this.audio = new Audio(); this.input = new Input(this.canvas, $('touch')); this.hud = new Hud($('hud'), this.input);
    this.menus = new Menus($('ui'), this); this.state = 'boot'; this.acc = 0; this.last = 0; this.match = null; this.controller = null; this.crowd = 0.15; this.fps = 60; this.slow = 0;
    this.view = new MatchView(this.canvas, this.pickQuality());
    const size = () => { this.view.resize(innerWidth, innerHeight); }; addEventListener('resize', size); size();
    addEventListener('pointerdown', () => this.audio.unlock()); addEventListener('keydown', () => this.audio.unlock());
    this.hud.e.pause.addEventListener('click', () => this.pause());
    this.canvas.addEventListener('pointerdown', () => { if (this.skippable) this.skip(); });
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fatal('The graphics context was lost', 'Your browser stopped drawing the match, usually because the device ran out of graphics memory. Reload the page and choose lower graphics in Settings.'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); }); addEventListener('blur', () => { if (this.state === 'match' && !this.noBlurPause) this.pause(); });
    this.input.onDevice = (kind, d) => { this.hud.cache.kk = null; this.hud.root.classList.toggle('touch', this.input.device === 'touch'); this.syncTouch(); if (kind === 'disconnected' && this.state === 'match' && this.input.device === 'pad') this.pause(); };
    this.applySettings();
  }
  /** Saved settings may come from an older version or a damaged save: anything unknown goes back to its default. */
  checkSaved() {
    const s = store.setup, d = DEFAULTS.setup, S = store.settings; if (!teamById(s.home) || !teamById(s.away) || s.home === s.away) Object.assign(s, { home: d.home, away: d.away });
    for (const k of ['homeKit', 'awayKit']) if (![0, 1, 2].includes(s[k])) s[k] = d[k]; if (![0, 1, -1].includes(s.side)) s.side = d.side; if (s.stadium !== 'home' && !teamById(s.stadium)) s.stadium = 'home';
    if (!TIMES[s.time]) s.time = d.time; if (!DIFFICULTY.some(x => x.id === s.difficulty)) s.difficulty = d.difficulty; if (!(s.halfMinutes >= 2 && s.halfMinutes <= 10)) s.halfMinutes = d.halfMinutes;
    if (!CAMERAS.some(c => c.id === S.camera)) S.camera = DEFAULTS.settings.camera; if (S.quality !== 'auto' && !QUALITY[S.quality]) S.quality = 'auto';
  }
  pickQuality() { const q = store.settings.quality; if (q !== 'auto') return q; return this.auto || (this.auto = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4 ? 'medium' : 'high'); }
  applySettings(quality) {
    const s = store.settings; this.view.camera.mode = s.camera; this.view.camera.zoom = s.zoom; this.audio.applyVolumes(); if (this.controller) { this.controller.opts.passAssist = s.passAssist; this.controller.opts.autoSwitch = s.autoSwitch; }
    if (quality) { const q = this.pickQuality(); if (q !== this.view.quality) this.view.setQuality(q), this.view.resize(innerWidth, innerHeight); } store.save(); this.syncTouch();
  }
  syncTouch() { const on = this.state === 'match' && !!this.controller && this.input.device === 'touch' && !this.menus.open; $('touch').hidden = !on; this.input.touch.active = on; }

  // ------------------------------------------------------------------ screens

  async fade(work) { $('fade').classList.add('on'); await wait(300); await work(); await wait(60); $('fade').classList.remove('on'); }

  /** The menu backdrop is a real ground with a real match going on in it. */
  backdrop() {
    const S = store.setup, home = teamById(S.home) || TEAMS[0], away = teamById(S.away) || TEAMS[1];
    this.view.stopReplay(); this.view.clearMatch(); this.loadGround({ ...S, home: home.id, away: away.id }); this.match = new Match({ home, away, awayKit: S.awayKit, homeKit: S.homeKit, difficulty: 'pro', halfMinutes: 10 }); this.controller = null; this.view.loadMatch(this.match); this.view.camera.play('orbit', { hideMarkers: true, a: 0.9 });
    for (let i = 0; i < 600; i++) { this.match.step(); } this.match.drain();
  }
  loadGround(s) {
    const home = teamById(s.home), away = teamById(s.away), g = s.stadium === 'home' ? home : teamById(s.stadium) || home, key = [g.id, s.time, away.id, s.awayKit, this.view.quality].join(); if (this.groundKey === key) return; this.groundKey = key;
    this.view.loadStadium(stadiumFor(g), s.time, kitTone(away.kits[s.awayKit]));
  }
  toTitle(screen = 'title') {
    this.fade(() => { this.state = 'menu'; this.input.inMatch = false; this.audio.hush(); this.hud.root.hidden = true; this.backdrop(); this.menus.show(screen, screen === 'setup' ? { onBack: () => this.menus.show('title') } : {}); this.syncTouch(); });
  }

  startMatch(setup) {
    if (this.starting) return; this.starting = true; this.lastSetup = setup; this.audio.hush();
    this.fade(() => {
      this.starting = false; const home = teamById(setup.home), away = teamById(setup.away), S = store.settings;
      this.view.stopReplay(); this.view.clearMatch(); this.loadGround(setup);
      const m = this.match = new Match({ home, away, homeKit: setup.homeKit, awayKit: setup.awayKit, difficulty: setup.difficulty, halfMinutes: setup.halfMinutes, humans: setup.side < 0 ? [] : [setup.side], seed: setup.seed });
      this.controller = null; if (setup.side >= 0) { this.controller = new HumanController(m.teams[setup.side], { passAssist: S.passAssist, autoSwitch: S.autoSwitch }); m.controllers.push(this.controller); }
      this.view.loadMatch(m); this.commentary = new Commentary(m, (t, urgent) => { this.hud.caption(t, urgent ? 3.4 : 2.6); this.audio.say(t, urgent); });
      this.menus.hide(); this.hud.root.classList.remove('menu'); this.endT = null; this.hud.start(m, this.controller); this.hud.root.hidden = false; this.state = 'match'; this.input.inMatch = true; this.input.flush(); this.acc = 0; this.crowd = 0.3; this.skippable = null; this.goalCut = null; this.setShot = null; this.syncTouch();
      this.intro();
    }).catch(e => { this.starting = false; fatal('The match could not start', e.message); throw e; });
  }
  intro() {
    const m = this.match, star = t => t.active.filter(p => !p.isGK).sort((a, b) => b.data.ovr - a.data.ovr)[0], mine = this.controller?.team || m.teams[0], T = m.teams, C = this.view.camera, ground = this.lastSetup.stadium === 'home' ? T[0].data : teamById(this.lastSetup.stadium);
    this.hud.quiet(true);
    this.scene([
      [3.6, () => { C.play('flyover', { hideMarkers: true }); this.hud.banner(T[0].data.short, `${T[0].data.name} v ${T[1].data.name}`, ground.stadium, T[0].kit, 3.4); this.commentary.say(`Welcome to ${ground.stadium}. ${T[0].data.name} against ${T[1].data.name}.`, true); }],
      [2.9, () => { const p = star(mine); C.play('hero', { p, dist: 3.8, hideMarkers: true }); this.hud.banner(String(p.data.number), `${p.data.first} ${p.name}`, `One to watch for ${mine.data.name}. Rated ${p.data.ovr}.`, mine.kit, 2.8); }],
      [2.2, () => { C.play('centre', { hideMarkers: true }); this.hud.hideBanner(); }],
    ], () => { C.stop(); this.hud.quiet(false); this.hud.wipe(); this.firstHints(); });
  }
  /** Run a list of timed shots with the match held; any button skips. */
  scene(list, done) { this.held = true; let i = -1; this.sceneT = 0; const next = () => { i++; if (i >= list.length) { this.held = false; this.sceneNext = null; this.skippable = null; this.input.flush(); done(); return; } this.sceneT = list[i][0]; list[i][1](); }; this.sceneNext = next; this.skippable = () => { i = list.length; this.hud.hideBanner(); next(); }; next(); }
  skip() { const s = this.skippable; if (s) { this.skippable = null; s(); } }
  firstHints() { if (this.controller && !store.data.seenHelp) { store.data.seenHelp = true; store.save(); this.tip = 9; } }

  pause() { if (this.state !== 'match' || this.menus.open || !this.match || this.match.phase === 'fulltime') return; this.audio.hush(); this.input.inMatch = false; this.input.releaseAll(); this.hud.root.classList.add('menu'); this.menus.show('pause'); this.syncTouch(); }
  resume() { this.menus.hide(); this.hud.root.classList.remove('menu'); this.input.inMatch = true; this.input.flush(); this.last = 0; this.syncTouch(); if (this.controller) this.controller.charge = null; }
  secondHalf() { this.fade(() => { this.match.startSecondHalf(); this.view.camera.stop(); this.view.resetRecording(); this.resume(); }); }

  // ------------------------------------------------------------------ director: reacts to match events

  event(e) {
    const m = this.match, H = this.hud, C = this.view.camera; this.view.event(e, m);
    if (this.state !== 'match') return;
    this.audio.event(e, m); this.commentary.event(e); const mine = this.controller?.team;
    switch (e.type) {
      case 'goal': {
        const s = e.scorer, min = m.minute; this.crowd = 1; H.banner('Goal', s ? (e.own ? `${s.name} (own goal)` : `${s.data.first} ${s.name}`) : e.team.data.name, `${min.m}${min.plus ? '+' + min.plus : ''}'  ${e.assist ? `Assist: ${e.assist.name}` : e.team.data.name}`, e.team.kit, 4.6);
        this.goalCut = { t: 0, e, stage: 0, gx: Math.sign(m.ball.x) * PITCH.HL, x0: m.shotFrom?.x ?? m.ball.x, z0: m.shotFrom?.z ?? 0 }; this.input.rumble(0.9, 0.6, 500); break;
      }
      case 'kick': if (e.shot) { m.shotFrom = { x: e.p.x, z: e.p.z, at: m.time }; this.crowd = Math.max(this.crowd, 0.75); } if (e.p.team === mine && e.p.controlled) this.input.rumble(clamp(e.speed / 60, 0.1, 0.5), 0.2, 70); if (this.setShot) this.endSetShot(0.9); break;
      case 'save': case 'post': this.crowd = Math.max(this.crowd, 0.85); if (e.type === 'post') this.input.rumble(0.7, 0.5, 180); break;
      case 'contact': if (e.p === this.controller?.player || e.man === this.controller?.player) this.input.rumble(clamp01(e.sev), 0.4, 120); break;
      case 'foul': this.crowd = Math.max(this.crowd, 0.7); if (e.card) H.banner(e.card === 'yellow' ? 'Book' : 'Off', e.p.name, `${CARD[e.card]}, ${e.p.team.data.name}`, { a: e.card === 'yellow' ? '#ffd21f' : '#d11f1f' }, 3); if (e.pen) H.banner('Pen', 'Penalty', e.p.team.opp.data.name, e.p.team.opp.kit, 3); break;
      case 'offside': H.banner('Flag', 'Offside', e.p.name, e.p.team.kit, 2); break;
      case 'sub': H.banner('Sub', `${e.on.name} on`, `${e.off.name} off, ${e.team.data.name}`, e.team.kit, 3); break;
      case 'added': H.banner(`+${e.minutes}`, 'Added time', `${e.minutes} ${e.minutes > 1 ? 'minutes' : 'minute'}`, null, 2.6); break;
      case 'setup': this.setPieceCamera(e); break;
      case 'ready': if (e.kind === 'kickoff') this.audio.whistle('short'); else if (e.kind === 'penalty') this.audio.whistle('short'); break;
      case 'cut': if (!e.soft) { this.endSetShot(0); H.wipe(); } break;
      case 'halftime': this.endHalf('half'); break; case 'fulltime': this.endHalf('full'); break;
    }
  }
  setPieceCamera(e) {
    const m = this.match, r = m.restart, C = this.view.camera, mine = this.controller?.team;
    if (!mine || (e.kind !== 'penalty' && !(e.kind === 'freekick' && e.shoot && r.team === mine))) return;
    if (r.team === mine) { C.play('strike', { at: { x: r.x, z: r.z }, aim: () => r.aim ?? r.th, pen: e.kind === 'penalty', steer: true, hideMarkers: e.kind === 'penalty' }); C.yaw = r.th; } else C.play('keeper', { gx: r.x > 0 ? PITCH.HL : -PITCH.HL, steer: true, hideMarkers: true });
    this.setShot = { t: Infinity };
  }
  endSetShot(after) { if (!this.setShot) return; this.setShot.t = after; if (!after) { this.setShot = null; this.view.camera.stop(); } }
  endHalf(kind) {
    const m = this.match; this.endSetShot(0); this.goalCut = null; this.skippable = null; if (kind === 'full') { this.crowd = 0.9; const c = this.controller?.team; if (c) store.addResult({ gf: c.goals, ga: c.opp.goals, us: c.data.id, them: c.opp.data.id }); }
    this.endT = { t: 2.6, kind }; this.view.camera.play('flyover', { hideMarkers: true }); this.hud.banner(kind === 'full' ? 'FT' : 'HT', `${m.teams[0].data.name} ${m.teams[0].goals}, ${m.teams[1].data.name} ${m.teams[1].goals}`, kind === 'full' ? 'Full time' : 'Half time', null, 2.6);
  }
  /** Goal: watch the celebration, then replays while the match waits, then kick off. */
  goalFlow(dt) {
    const g = this.goalCut; if (!g || this.view.replay) return; g.t += dt; const C = this.view.camera, s = g.e.scorer;
    if (g.stage === 0 && g.t > 1.15 && s && !g.e.own) { g.stage = 1; C.play('celebrate', { p: s, hideMarkers: true }); this.skippable = () => { g.t = 99; g.skip = true; }; }
    else if (g.stage < 2 && g.t > 4.4) {
      g.stage = 2; this.skippable = null; this.hud.hideBanner(); const m = this.match, since = g.shot ?? (m.shotFrom ? m.time - m.shotFrom.at : 6), foot = this.view.footage;
      const finish = () => { this.skippable = null; this.hud.replay(false); this.hud.wipe(); this.held = false; this.goalCut = null; C.stop(); this.input.flush(); };
      if (!store.settings.replays || g.skip || foot < since + 1) { finish(); return; }
      const a = since + 2.1, z = Math.max(0.2, since - 2.6 - (m.goalLag || 0)); this.held = true; this.hud.wipe(); this.hud.replay(true); this.skippable = () => this.view.stopReplay();
      const angles = Math.abs(g.z0) > 13 ? ['high', 'behindGoal'] : ['shoulder', 'behindGoal']; if (Math.abs(g.x0) < PITCH.HL - 19) angles[1] = 'lowSide';
      this.view.startReplay([{ angle: angles[0], from: a, to: z, speed: 0.8 }, { angle: angles[1], from: since + 0.5, to: z, speed: 0.42 }], g, finish);
    }
  }

  // ------------------------------------------------------------------ frame

  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60; this.last = now; this.tickFrame(clamp(raw, 0, 0.1), raw);
  }
  tickFrame(dt, raw = dt) {
    const m = this.match, V = this.view; if (this.menus.open) this.input.pollMenu(raw);
    const paused = this.state === 'match' && this.menus.open; let vdt = dt;
    if (this.state === 'match' && !paused) {
      const watch = !this.controller, it = this.controller?.intent || (this._it ||= { hit: {}, rel: {} }), want = this.input.poll(it, this);
      if (this.held || this.view.replay || this.skippable) { if (Object.keys(it.hit).length && this.skippable) this.skip(); it.hit = {}; it.rel = {}; }
      if (watch) { it.hit = {}; it.rel = {}; }
      if (want === 'pause') { if (this.skippable && this.held) this.skip(); else { this.pause(); return this.tickFrame(0, 0); } }
      if (want === 'camera') { const i = CAMERAS.findIndex(c => c.id === V.camera.mode), c = CAMERAS[(i + 1) % CAMERAS.length]; store.settings.camera = V.camera.mode = c.id; V.camera.cutNext = true; store.save(); this.hud.caption(`Camera: ${c.name}`, 1.6); }
      if (this.held && this.sceneNext) { this.sceneT -= dt; if (this.sceneT <= 0) this.sceneNext(); }
    }
    if (m && !paused && !this.held && !(this.state === 'match' && (m.phase === 'halftime' || m.phase === 'fulltime'))) {
      this.acc += dt; let n = 0;
      while (this.acc >= TICK && n < 7) { this.acc -= TICK; n++; m.step(); for (const e of m.drain()) this.event(e); if (this.held) break; }
      if (n === 7) this.acc = 0;
      if (this.state === 'match') { this.goalFlow(dt); this.commentary.tick(dt); if (this.setShot && (this.setShot.t -= dt) <= 0) this.endSetShot(0); }
      else if (m.phase === 'halftime' || m.phase === 'fulltime') this.backdrop();
    }
    if (paused) vdt = 0;
    if (this.endT && !paused && (this.endT.t -= dt) <= 0) { const k = this.endT.kind; this.endT = null; this.input.inMatch = false; this.hud.root.classList.add('menu'); this.menus.show(k === 'full' ? 'full' : 'half'); this.syncTouch(); }
    V.update(vdt, clamp01(this.acc / TICK), { controller: this.held ? null : this.controller, dir: this.controller?.team.dir || 1, hideMarkers: this.state !== 'match' });
    this.atmosphere(dt, paused); if (this.state === 'match') { this.hud.root.classList.toggle('scene', !!this.goalCut || !!this.setShot || !!this.endT); this.hud.update(vdt, V, !this.held && !V.replay); this.hints(vdt); this.touchMode(); }
    V.render(); if (raw > 0) this.watchSpeed(raw, paused);
  }
  atmosphere(dt, paused) {
    const m = this.match, V = this.view; if (!V.stadium) return;
    const b = m.ball, near = clamp01((Math.abs(b.x) - 18) / 30) * (1 - clamp01((Math.abs(b.z) - 14) / 26) * 0.5), base = this.state === 'match' ? 0.16 + near * 0.42 + (m.clock > 78 ? 0.08 : 0) : 0.14;
    this.crowd = this.crowd > base ? Math.max(base, this.crowd - dt * 0.16) : lerp(this.crowd, base, 1 - Math.exp(-dt * 1.4));
    const g = this.goalCut?.e.team.side; V.stadium.excite = g === 1 ? 0.12 : this.crowd; V.stadium.exciteAway = g === 0 ? 0.1 : g === 1 ? 1 : this.crowd * 0.8;
    this.audio.update(dt, this.crowd, this.state === 'match' ? (paused ? 0.25 : 1) : 0.22);
  }
  hints(dt) {
    const m = this.match, c = this.controller, H = this.hud, k = id => `<kbd>${this.input.label(id)}</kbd>`; if (!c || this.held || this.view.replay) { H.hint(null); return; }
    const r = m.restart, touch = this.input.device === 'touch', move = touch ? 'the stick' : this.input.device === 'pad' ? 'the left stick' : 'the direction keys'; let s = null;
    if ((m.phase === 'ready' || m.phase === 'setup') && r?.taker) {
      if (r.team === c.team) { if (r.type === 'penalty') s = `Hold ${k('shoot')} for height, hold ${move} toward a corner, let go`; else if (r.type === 'freekick' && r.shoot) s = `Aim with ${move}. Hold ${k('shoot')} to shoot, ${k('pass')} to pass`; else if (r.type === 'corner') s = `Hold ${k('lob')} to cross, ${k('pass')} to play it short`; else if (r.type === 'throwin') s = `Aim, then ${k('pass')} for a short throw or ${k('lob')} for a long one`; else if (r.type === 'kickoff') s = `${k('pass')} to kick off`; else if (r.type === 'goalkick') s = `${k('pass')} short, ${k('lob')} long`; else s = `Aim with ${move}, then ${k('pass')} or ${k('lob')}`; }
      else if (r.type === 'penalty') s = `Hold a direction to dive that way, or ${k('pass')} to stay central`;
    } else if (m.ball.held?.isGK && m.ball.held.team === c.team) s = `Aim, then ${k('pass')} to roll, ${k('through')} to throw or ${k('lob')} to kick`;
    else if (this.tip > 0 && m.phase === 'play') { this.tip -= dt; const o = m.ball.owner; s = o && o.team !== c.team ? `Hold ${k('pass')} to close down, ${k('shoot')} to tackle, ${k('switch')} to switch player` : `Hold ${k('pass')} or ${k('shoot')} for more power, then let go. ${touch ? 'Push the stick to its edge' : `Hold ${k('sprint')}`} to sprint`; }
    H.hint(s);
  }
  touchMode() { if (this.input.device !== 'touch' || !this.controller) return; const m = this.match, o = m.ball.owner || m.ball.held, t = this.controller.team; this.input.touch.mode(m.phase !== 'play' ? (m.restart?.team === t ? 'att' : 'def') : o?.isGK && o.team === t && m.ball.held ? 'gk' : (o ? o.team : m.possTeam) === t ? 'att' : 'def'); }
  /** Automatic graphics: step down when the frame rate stays low. */
  watchSpeed(raw, paused) {
    if (raw > 0.5 || document.hidden) return; this.fps = lerp(this.fps, 1 / raw, 0.03); if (store.settings.quality !== 'auto' || paused) return;
    this.slow = this.fps < 40 ? this.slow + raw : 0; if (this.slow > 5) { const n = { high: 'medium', medium: 'low' }[this.view.quality]; this.slow = 0; this.fps = 60; if (n) { this.auto = n; this.view.setQuality(n); this.view.resize(innerWidth, innerHeight); } }
  }

  // what the input layer asks of the view
  toWorld(x, y) { return this.view.camera.toWorld(x, y); }
  cursorOnPitch(px, py) { const c = this.view.camera.cam, v = this.view._v.set(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2, 0.5).unproject(c).sub(c.position); if (v.y > -0.001) return null; const t = -c.position.y / v.y; return { x: clamp(c.position.x + v.x * t, -PITCH.HL - 1, PITCH.HL + 1), z: clamp(c.position.z + v.z * t, -PITCH.HW, PITCH.HW) }; }
}

const wait = ms => new Promise(r => setTimeout(r, ms));
function fatal(title, text) { const b = $('boot'); b.className = 'error'; b.hidden = false; b.querySelector('strong').textContent = title; $('boot-msg').textContent = text; }

async function boot() {
  let gl = null; try { gl = document.createElement('canvas').getContext('webgl2'); } catch { /* handled below */ }
  if (!gl) { fatal('No 3D graphics here', 'Sunday Eleven needs WebGL 2. Turn on hardware acceleration in your browser settings, or open the page in a current version of Chrome, Edge, Firefox or Safari.'); return; }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  try { await Promise.race([Promise.all(['700 20px "Barlow Condensed"', '800 20px "Barlow Condensed"', '900 20px "Big Shoulders Display"'].map(f => document.fonts.load(f))), wait(2500)]); } catch { /* fall back to system fonts */ }
  const game = new Game(); if (location.search.includes('debug')) window.game = game;
  game.backdrop(); game.state = 'menu'; game.menus.show('title'); requestAnimationFrame(t => game.frame(t));
  await wait(120); $('boot').classList.add('done'); setTimeout(() => { if ($('boot').className === 'done') $('boot').hidden = true; }, 600);
}
boot().catch(e => { console.error(e); fatal('Something went wrong while loading', e.message); });
