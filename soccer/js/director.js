// director.js - decides what the viewer sees around the football: introductions, set-piece cameras, celebrations,
// replays, broadcast graphics. The match waits while it is `held`. Any button skips a scene.
import { store } from './core/store.js';
import { clamp, clamp01 } from './core/math.js';
import { PITCH } from './sim/constants.js';

const CARD = { yellow: 'Yellow card', red: 'Red card', second: 'Second yellow card' };
const PLAN = { chase: 'push players forward', allout: 'throw everyone forward', protect: 'look to protect their lead', dig: 'drop deep and dig in' };

export class Director {
  constructor(game) { this.g = game; this.reset(); }
  reset() { this.held = false; this.skippable = null; this.next = null; this.t = 0; this.cut = null; this.setShot = null; this.end = null; this.pen = null; this.near = null; this.facts = 0; }
  get busy() { return this.held || !!this.g.view.replay || !!this.skippable; }
  skip() { const s = this.skippable; if (s) { this.skippable = null; s(); } }

  /** Run a list of timed shots with the match held. */
  scene(list, done) {
    this.held = true; let i = -1; this.t = 0;
    const next = () => { i++; if (i >= list.length) { this.held = false; this.next = null; this.skippable = null; this.g.input.flush(); done(); return; } this.t = list[i][0]; list[i][1](); };
    this.next = next; this.skippable = () => { i = list.length; next(); }; next();
  }
  intro() {
    const g = this.g, m = g.match, S = g.spec, C = g.view.camera, H = g.hud, T = m.teams, mine = g.controller?.team || T[0], ground = g.groundOf(S);
    const star = t => t.active.filter(p => !p.isGK).sort((a, b) => b.data.ovr - a.data.ovr)[0], hero = p => { C.play('hero', { p, dist: 3.8, hideMarkers: true }); const d = p.data; H.banner(String(d.number), `${d.first ? d.first + ' ' : ''}${d.last || p.name}`, S.heroNote?.(p) || `One to watch for ${p.team.data.name}. Rated ${d.ovr}.`, p.team.kit, 2.8); };
    H.quiet(true);
    this.scene([
      [3.6, () => { C.play('flyover', { hideMarkers: true }); H.banner('', `${T[0].data.name} v ${T[1].data.name}`, [S.title, ground.stadium].filter(Boolean).join('. '), T[0].kit, 3.4); g.commentary.say(`Welcome to ${ground.stadium}. ${T[0].data.name} against ${T[1].data.name}.`, true); }],
      [3.4, () => { C.play('orbit', { hideMarkers: true, a: 0.6 }); H.hideBanner(); H.lineup(T[0]); }], [3.4, () => { C.play('orbit', { hideMarkers: true, a: 2.4 }); H.lineup(T[1]); }],
      [2.9, () => { H.lineup(null); hero((S.lock && mine.active.find(p => p.id === S.lock)) || star(mine)); }],
      [2, () => { C.play('centre', { hideMarkers: true }); H.hideBanner(); }],
    ], () => { C.stop(); H.lineup(null); H.quiet(false); H.wipe(T[0].kit); g.firstHints(); });
  }

  /** A look at one player while the ball is dead. Any button, or the restart, ends it. */
  closeUp(p, sec, wait = 0.55) {
    const g = this.g, m = g.match; if (!store.settings.closeups || !p || m.shootout || this.setShot || this.cut || this.end || this.held || g.view.replay || m.phase !== 'dead') return;
    m.linger = Math.max(0, sec + wait - 1.3); this.near = { p, t: -wait, sec };
  }
  endCloseUp() { const c = this.near, g = this.g; if (!c) return; this.near = null; if (c.on) { this.skippable = null; g.view.camera.stop(); g.hud.quiet(false); g.input.flush(); } if (g.match.phase === 'dead') g.match.linger = 0; }

  // ------------------------------------------------------------------ match events

  event(e) {
    const g = this.g, m = g.match, H = g.hud, C = g.view.camera, mine = g.controller?.team, at = () => { const n = m.minute; return `${n.m}${n.plus ? '+' + n.plus : ''}'`; };
    switch (e.type) {
      case 'goal': {
        const s = e.scorer; g.crowd = 1; H.banner('Goal', s ? (e.own ? `${s.name} (own goal)` : `${s.data.first ? s.data.first + ' ' : ''}${s.data.last || s.name}`) : e.team.data.name, `${at()}  ${e.assist ? `Assist: ${e.assist.name}` : e.team.data.name}`, e.team.kit, 4.6);
        this.cut = { t: 0, e, stage: 0, gx: Math.sign(m.ball.x) * PITCH.HL, x0: m.shotFrom?.x ?? m.ball.x, z0: m.shotFrom?.z ?? 0 }; g.input.rumble(0.9, 0.6, 500); break;
      }
      case 'kick': if (e.shot) { m.shotFrom = { x: e.p.x, z: e.p.z, at: m.time }; g.crowd = Math.max(g.crowd, 0.75); } if (e.p.team === mine && e.p.controlled) g.input.rumble(clamp(e.speed / 60, 0.1, 0.5), 0.2, 70); if (this.setShot && !m.shootout) this.endSetShot(0.9); break;
      case 'save': case 'post': g.crowd = Math.max(g.crowd, 0.85); if (e.type === 'post') g.input.rumble(0.7, 0.5, 180); break;
      case 'contact': if (e.p === g.controller?.player || e.man === g.controller?.player) g.input.rumble(clamp01(e.sev), 0.4, 120); break;
      case 'foul': g.crowd = Math.max(g.crowd, 0.7); if (e.card) H.banner('', e.p.name, `${CARD[e.card]}. ${e.p.team.data.name}`, { a: e.card === 'yellow' ? '#ffd21f' : '#e03a35' }, 3.2, e.p); if (e.pen) H.banner('Penalty', e.p.team.opp.data.name, `Foul by ${e.p.name}`, e.p.team.opp.kit, 3); if (e.card) this.closeUp(e.p, 2.1); break;
      case 'miss': if (e.near && e.xg > 0.13 || e.xg > 0.3) this.closeUp(e.p, 1.7); break;
      case 'offside': H.banner('', 'Offside', e.p.name, e.p.team.kit, 2); break;
      case 'injury': H.banner('', `${e.p.name} is hurt`, e.off ? 'Unable to carry on.' : 'Trying to run it off.', e.p.team.kit, 3, e.p); break;
      case 'walkoff': H.banner('', `${e.p.name} goes off`, 'No substitutes left. They carry on a man short.', e.p.team.kit, 3); break;
      case 'sub': H.change(e.team, e.on, e.off, e.injured); break;
      case 'plan': if (e.team !== mine && PLAN[e.plan]) H.caption(`${e.team.data.name} ${PLAN[e.plan]}.`, 3); break;
      case 'added': H.banner(`+${e.minutes}`, 'Added time', `${e.minutes} ${e.minutes > 1 ? 'minutes' : 'minute'}`, null, 2.6); break;
      case 'dead': this.fact(m, e); break;
      case 'setup': this.endCloseUp(); this.setPieceCamera(e); break;
      case 'ready': if (e.kind === 'kickoff' || e.kind === 'penalty') g.audio.whistle('short'); break;
      case 'cut': this.endCloseUp(); if (!e.soft) { this.endSetShot(0); if (!m.shootout) H.wipe(m.restart.team.kit); } break;
      case 'pen': g.crowd = e.scored ? 1 : 0.9; H.banner(e.scored ? 'Scored' : e.saved ? 'Saved' : 'Missed', e.p.name, `${m.teams[0].data.short} ${e.score[0]}–${e.score[1]} ${m.teams[1].data.short}`, e.team.kit, 2.2); break;
      case 'halftime': case 'fulltime': this.endHalf(e.type === 'fulltime'); break;
    }
  }
  setPieceCamera(e) {
    const g = this.g, m = g.match, r = m.restart, C = g.view.camera, mine = g.controller?.team, pen = e.kind === 'penalty';
    if (m.shootout && r.team !== mine && !(mine && r.team.opp === mine)) { C.play('strike', { at: { x: r.x, z: r.z }, aim: () => 0, pen: true, hideMarkers: true }); this.setShot = { t: Infinity }; return; }
    if (!mine || (!pen && !(e.kind === 'freekick' && e.shoot && r.team === mine))) return;
    if (r.team === mine) { C.play('strike', { at: { x: r.x, z: r.z }, aim: () => m.restart?.aim ?? r.th, pen, steer: true, hideMarkers: pen }); C.yaw = r.th; } else C.play('keeper', { gx: r.x > 0 ? PITCH.HL : -PITCH.HL, steer: true, hideMarkers: true });
    this.setShot = { t: Infinity };
  }
  endSetShot(after) { if (!this.setShot) return; this.setShot.t = after; if (!after) { this.setShot = null; this.g.view.camera.stop(); } }
  endHalf(full) {
    const g = this.g, m = g.match; this.endSetShot(0); this.cut = null; this.skippable = null; const name = full ? 'Full time' : { 2: 'Half time', 3: 'Level after 90 minutes', 4: 'Extra time, half time', 5: 'It goes to penalties' }[m.next];
    if (full) { g.crowd = 0.9; g.recordResult(); } this.end = { t: full ? 3.2 : m.next === 4 ? 1.6 : 2.6, full }; g.view.camera.play('flyover', { hideMarkers: true }); g.hud.banner('', name, `${m.teams[0].data.name} ${m.teams[0].goals}–${m.teams[1].goals} ${m.teams[1].data.name}${m.pens ? ` (${m.pens.join('–')} pens)` : ''}`, m.winner >= 0 && full ? m.teams[m.winner].kit : null, 3);
  }

  // ------------------------------------------------------------------ per frame

  tick(dt) {
    const g = this.g;
    if (this.held && this.next && (this.t -= dt) <= 0) this.next();
    if (this.end && (this.end.t -= dt) <= 0) { const f = this.end.full; this.end = null; g.input.inMatch = false; g.hud.root.classList.add('menu'); g.ui.start(f ? 'full' : 'half'); g.syncTouch(); }
  }
  /** Now and then, while the ball is out of play, a line of match facts. */
  fact(m, e) {
    if (m.clock < this.facts || m.shootout || !['goalkick', 'throwin', 'corner'].includes(e.kind)) return; if (!this.facts) { this.facts = 17 + (m.seed % 7); return; } this.facts = m.clock + 14 + (m.seed % 5);
    const [a, b] = m.teams.map(t => t.stats), tot = a.possession + b.possession || 1, row = [['Possession', `${Math.round(a.possession / tot * 100)}%`, `${Math.round(b.possession / tot * 100)}%`], ['Shots', a.shots, b.shots], ['On target', a.onTarget, b.onTarget], ['Corners', a.corners, b.corners]]; this.g.hud.fact(m.teams, row);
  }
  playTick(dt) {
    const c = this.near; if (c) { c.t += dt; if (!c.on && c.t >= 0) { c.on = true; this.g.view.camera.play('hero', { p: c.p, dist: 4.4, hideMarkers: true }); this.g.hud.quiet(true); this.skippable = () => this.endCloseUp(); } else if (c.t > c.sec) this.endCloseUp(); }
    this.goalFlow(dt); if (this.setShot && (this.setShot.t -= dt) <= 0) this.endSetShot(0); }
  /** Goal: watch the celebration, then replays while the match waits, then kick off. */
  goalFlow(dt) {
    const c = this.cut, g = this.g; if (!c || g.view.replay) return; c.t += dt; const C = g.view.camera, s = c.e.scorer;
    if (c.stage === 0 && c.t > 1.15 && s && !c.e.own) { c.stage = 1; C.play('celebrate', { p: s, hideMarkers: true }); this.skippable = () => { c.t = 99; c.skip = true; }; }
    else if (c.stage < 2 && c.t > 4.4) {
      c.stage = 2; this.skippable = null; g.hud.hideBanner(); const m = g.match, since = m.shotFrom ? m.time - m.shotFrom.at : 6, foot = g.view.footage;
      const finish = () => { this.skippable = null; g.hud.replay(false); g.hud.wipe(c.e.team.kit); this.held = false; this.cut = null; C.stop(); g.input.flush(); };
      if (!store.settings.replays || c.skip || foot < since + 1) { finish(); return; }
      const a = since + 2.1, z = Math.max(0.2, since - 2.6); this.held = true; g.hud.wipe(c.e.team.kit); g.hud.replay(true); this.skippable = () => g.view.stopReplay();
      const angles = Math.abs(c.z0) > 13 ? ['high', 'behindGoal'] : ['shoulder', 'behindGoal']; if (Math.abs(c.x0) < PITCH.HL - 19) angles[1] = 'lowSide';
      g.view.startReplay([{ angle: angles[0], from: a, to: z, speed: 0.8 }, { angle: angles[1], from: since + 0.5, to: z, speed: 0.42 }], c, finish);
    }
  }
}
