// match.js - the referee and the rulebook: match phases, clock, restarts, offside, fouls, goals and statistics.
// Pure simulation. It never touches the screen: everything the presentation needs is in public state or m.events.
import { PITCH, GOAL, BOX, SIX, PEN_SPOT, CIRCLE_R, BALL_R, TICK } from './constants.js';
import { makeProfile, adaptInMatch, NEUTRAL } from './difficulty.js';
import { rollInjury } from './injuries.js';
import { roleById, naturalRole } from '../data/roles.js';
import { RNG, clamp, clamp01, lerp, dist, angleDiff } from '../core/math.js';
import { Ball, turfFor, useTurf } from './ball.js';
import { Player, skill } from './player.js';
import { expectedGoals, laneBlock } from './kicks.js';
import { beginKick, updateKick, updateTackle, updateSkill, dribble, followBall, resolveLooseBall, collidePlayers, nickBall, throwBlocks } from './possession.js';
import { keeperThink, keeperContact, inOwnBox, ability, startDive } from './keeper.js';
import { computeIntercepts, teamThink } from './teamai.js';
import { onBall, offBall } from './playerai.js';
import { FORMATIONS, pickLineup, familiarity as fam } from '../data/formations.js';

const HL = PITCH.HL, HW = PITCH.HW;

export class Team {
  constructor(match, side, data, kit) {
    this.match = match; this.side = side; this.data = data; this.kit = kit;
    this.dir = side === 0 ? 1 : -1;
    this.goals = 0; this.human = false; this.opp = null;
    this.formation = data.formation;
    this.tactics = { build: 0.5, ...data.tactics }; this.plan = 'normal'; this.wants = null;
    this.mood = 0; this.adapt = { flank: 0, depth: 0, close: 0 };
    this.habits = { left: 0, centre: 0, right: 0, through: 0, short: 0, longShots: 0 };
    this.players = []; this.bench = []; this.subsLeft = 5; this.subQueue = [];
    this.active = []; this.callPress = false; this.offsideX = 0;
    this.stats = { possession: 0, shots: 0, onTarget: 0, xg: 0, passes: 0, passesOk: 0, corners: 0, fouls: 0, offsides: 0, yellow: 0, red: 0, saves: 0, tackles: 0, interceptions: 0 };
  }
  /** How this side thinks: the CPU opponent's profile, your team-mates' profile, or true to ratings when nobody is playing. */
  get prof() { const P = this.match.profile; return this.human ? P.mates : this.opp.human ? P.cpu : NEUTRAL; }
  /** How hard this side may be on one opponent. With a single player under control, the level only counts against that player. */
  against(o) { const D = this.match.profile.duel; return D && !this.human && o?.controlled ? D : this.prof; }
  get keeper() { return this.active.find(p => p.isGK) || null; }
  /** Orders and substitutions come from a person. */
  get led() { return this.human || !!this.coached; }
  refresh() { this.active = this.players.filter(p => !p.sentOff); }
}

export class Match {
  constructor(opts) {
    const { home, away, homeKit = 0, awayKit = 1, difficulty = 'pro', halfMinutes = 4, seed = Date.now() & 0xffffffff, humans = [] } = opts;
    this.rng = new RNG(seed); this.seed = seed;
    this.solo = !!opts.solo; this.profile = opts.profile || makeProfile(difficulty, opts.sliders, this.solo);
    this.adaptive = !!opts.adaptive; this.baseX = this.profile.x; this.sliders = opts.sliders || null;
    this.rules = { offside: true, fouls: true, injuries: true, extraTime: false, ...opts.rules };
    this.wet = opts.wet || 0;                               // 0 dry .. 1 soaked: heavier touches, slippery gloves, a ball that skids
    this.turf = turfFor(this.wet, opts.snow || 0); useTurf(this.turf);
    this.halfMinutes = halfMinutes;
    this.clockRate = 45 / halfMinutes;                      // match seconds per real second
    this.dt = TICK;
    this.time = 0;                                          // real seconds simulated
    this.clock = 0;                                         // match minutes
    this.half = 1; this.added = 0; this.stoppage = 0;
    this.ball = new Ball();
    this.teams = [new Team(this, 0, home, home.kits[homeKit]), new Team(this, 1, away, away.kits[awayKit])];
    this.teams[0].opp = this.teams[1]; this.teams[1].opp = this.teams[0];
    for (const h of humans) this.teams[h].human = true; if (opts.coach >= 0) this.teams[opts.coach].coached = true;
    for (const t of this.teams) {
      const l = opts.lineups?.[t.side] || pickLineup(t.data.players, t.formation);
      if (l.formation) t.formation = l.formation;
      if (l.tactics) Object.assign(t.tactics, l.tactics);
      t.base = { ...t.tactics }; t.autoMentality = !!l.autoMentality;
      const slots = FORMATIONS[t.formation];
      t.paceMul = this.paceOf(t);
      t.players = l.xi.map((d, i) => { if (!d) return null; const p = new Player(t, d, slots[i], i); p.role = l.roles?.[i] ? roleById(slots[i].pos, l.roles[i]) : naturalRole(d, slots[i].pos); if (d.fitness !== undefined) p.fitness = d.fitness; return p; }).filter(Boolean);
      t.captain = l.captain || t.data.captain || t.players.reduce((a, p) => (p.data.ovr + p.data.age * 0.8 > a.data.ovr + a.data.age * 0.8 ? p : a)).id;
      t.takers = l.takers || {};
      t.bench = l.bench.slice();
      t.refresh();
    }
    this.controllers = [];
    this.events = [];
    this.log = [];                                          // goals and cards with minutes, for the scoreboard and results
    this.shotLog = []; this.shootout = null; this.pens = null; this.next = 2;
    this.possTeam = this.teams[0];
    this.passTo = null; this.lastPass = null; this.lastPasser = null; this.lastShot = null;
    this.lastKickTeam = null; this.lastKickAt = -9; this.lastTouch = null; this.backPass = null;
    this.offsideSet = null; this.offsideWhistle = false;
    this.kickoffTeam = this.teams[0];
    this.tick = 0;
    this.phase = 'dead'; this.phaseT = 0; this.linger = 0; this.restart = null;
    if (opts.start) this.joinAt(opts.start);
    this.setRestart('kickoff', this.kickoffTeam, 0, 0);
    this.placeRestart(true);
  }

  /** Begin in the middle: a substitute comes on, or somebody takes over a match that was being simulated. s: { clock, goals, log, subsLeft, booked: [ids] } */
  joinAt(s) {
    this.from = this.clock = s.clock; this.half = s.clock >= 45 ? 2 : 1; if (this.half === 2) for (const t of this.teams) t.dir *= -1; this.kickoffTeam = this.teams[this.half === 2 ? 1 : 0]; this.log = (s.log || []).slice();
    this.teams.forEach((t, i) => { t.goals = s.goals[i]; t.subsLeft = s.subsLeft?.[i] ?? 5; for (const p of t.players) { p.on = s.clock; if (s.booked?.includes(p.id)) p.yellow = 1; } if (t.players.length < 11) this.reshape(t); });
  }

  get players() { return this._all && this._ver === this.rosterVersion ? this._all : (this._ver = this.rosterVersion, this._all = [...this.teams[0].players, ...this.teams[1].players]); }
  emit(type, data = {}) { this.events.push({ type, at: this.time, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  /** Multiplier on touch errors. 1 is true to the ratings, less is more forgiving. */
  touchCare(p) {
    const t = p.team, k = t.human ? (p.controlled ? this.profile.user.touch : this.profile.mates.touch) : t.prof.touch;
    return k * (p.traits.has('velcro') ? 0.75 : 1) * (1 + this.wet * 0.25);
  }
  /** Multipliers on passing and shooting error. */
  errors(p) {
    const t = p.team, P = this.profile;
    return t.human ? (p.controlled ? { pass: P.user.passErr, shot: P.user.shotErr } : { pass: P.mates.passErr, shot: P.mates.shotErr }) : { pass: t.prof.passErr, shot: t.prof.shotErr };
  }
  keeperBoost(team) { return team.human || team.opp.human ? team.against(this.lastShot?.p).keeper : 1; }
  paceOf(t) { return t.human ? (this.solo ? 1 : this.profile.user.sprint) * this.profile.mates.pace : t.opp.human ? this.profile.cpu.pace : 1; }
  /** Change difficulty or sliders, also in the middle of a match. */
  setProfile(level, sliders = this.sliders) {
    this.sliders = sliders; this.profile = makeProfile(level, sliders, this.solo);
    for (const t of this.teams) { t.paceMul = this.paceOf(t); for (const p of t.players) p.refreshSpeeds(); }
  }
  /** The minute this half ends, before stoppage time: 45, 90, and 105 and 120 in extra time. */
  get halfEnd() { return [45, 90, 105, 120, 120][this.half - 1]; }
  /** Goals including a first leg, when there was one. */
  total(side) { return this.teams[side].goals + (this.rules.aggregate?.[side] || 0); }
  /** 0 or 1, or -1 for a draw. Counts the first leg and penalties. */
  get winner() { const a = this.total(0), b = this.total(1); return a !== b ? (a > b ? 0 : 1) : this.pens ? (this.pens[0] > this.pens[1] ? 0 : 1) : -1; }
  get minute() { const base = this.halfEnd; return this.clock > base ? { m: base, plus: Math.floor(this.clock - base) + 1 } : { m: Math.min(Math.floor(this.clock) + 1, base), plus: 0 }; }

  // ------------------------------------------------------------------ main step

  step() {
    useTurf(this.turf);
    const dt = this.dt, b = this.ball;
    this.tick++; this.time += dt; this.phaseT += dt;
    b.path.age++;
    this.offsideWhistle = false;
    const live = this.phase === 'play';

    if (live || this.phase === 'dead' || this.phase === 'setup' || this.phase === 'ready') this.advanceClock(dt);
    if (this.phase === 'halftime' || this.phase === 'fulltime') return;

    for (const t of this.teams) t.hasBall = this.possTeam === t;
    if (live) {
      const now = this.rethink; this.rethink = false;
      if (now || (this.tick % 3 === 0 && !b.owner && !b.held)) computeIntercepts(this);
      for (const t of this.teams) if (now || (this.tick + t.side * 3) % 6 === 0) teamThink(this, t);
      if (this.tick % 90 === 0) { for (const t of this.teams) this.manage(t); this.strain(); }
    }
    for (const c of this.controllers) c.update(this, dt);
    for (const p of this.players) if (p.active) this.drive(p, dt);

    if (b.owner && live) followBall(this, b.owner);
    for (const p of this.players) {
      if (!p.active) continue;
      p.update(dt, b.owner === p, this.clockRate);
      updateSkill(this, p, dt);
      updateTackle(this, p);
    }
    collidePlayers(this, dt);
    for (const p of this.players) if (p.active) updateKick(this, p, dt);

    if (b.held) this.carryInHands(b.held);
    else {
      if (b.owner) dribble(this, b.owner, dt);
      b.step(dt, (t, d) => this.emit(t, d));
      if (live) {
        for (const t of this.teams) { const k = t.keeper; if (k) keeperContact(this, k); }
        if (this.shootout) { /* one kick, no rebounds */ } else if (b.owner) nickBall(this, dt); else resolveLooseBall(this, dt);
      }
    }
    if (live) { this.checkBounds(); if (!this.shootout) this.trackPossession(dt); }
    this.phaseLogic(dt);
  }

  /** Decide this tick's movement for one player. */
  drive(p, dt) {
    if (this.phase !== 'play') { this.drivePlaced(p, dt); return; }
    if (this.shootout) { if (p === this.restart.taker.team.opp.keeper) keeperThink(this, p, dt); else if (!p.busy) p.move(0, 0, 0, false, Math.atan2(this.ball.z - p.z, this.ball.x - p.x)); return; }
    if (p.isGK) { if (!p.controlled || this.ball.held === p || this.ball.owner !== p) keeperThink(this, p, dt); return; }
    if (p.controlled) return;                                                    // the human controller has already moved them
    if (this.ball.owner === p) onBall(this, p, dt);
    else offBall(this, p, dt);
  }

  carryInHands(p) {
    const b = this.ball;
    const thr = p.action && (p.action.type === 'throwin' || p.action.type === 'gkthrow');
    const a = p.action, low = a && (a.type === 'smother' || a.type === 'dive') ? lerp(0.32, 1.15, clamp01((a.t - a.dur + 0.42) / 0.36)) : 1.15;
    const up = thr ? lerp(1.2, 2.1, clamp01(p.action.t / p.action.strike)) : this.restart?.type === 'throwin' && this.phase !== 'play' ? 1.25 : a?.type === 'catch' && a.style === 'high' && a.t < 0.3 ? 2.1 : low;
    const f = thr ? lerp(0.3, -0.12, Math.sin(clamp01(p.action.t / p.action.strike) * Math.PI)) : 0.34;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.x = p.x + p.fx * f; b.z = p.z + p.fz * f; b.y = lerp(b.y, up + p.y, 0.35);
    b.vx = p.vx; b.vy = 0; b.vz = p.vz; b.wx = b.wy = b.wz = 0;
  }

  advanceClock(dt) {
    if (this.shootout) return;
    if (this.phase === 'dead' && this.restart?.type === 'kickoff') return;
    if (this.phase !== 'play' && this.restart?.type === 'kickoff') return;
    this.clock += this.clockRate * dt / 60;
  }

  trackPossession(dt) {
    const b = this.ball, o = b.owner || b.held;
    if (o) { this.possTeam = o.team; }
    this.possTeam.stats.possession += dt;
    this.possTeam.moveT = (this.possTeam.moveT || 0) + dt; this.possTeam.opp.moveT = 0;
    // Remember which channel attacks come down, so the CPU can shade that way.
    if (o && this.tick % 30 === 0 && o.x * o.team.dir > 14) { const z = o.z * o.team.dir, h = o.team.habits; if (z < -10) h.left++; else if (z > 10) h.right++; else h.centre++; }
  }

  // ------------------------------------------------------------------ ball events from the other modules

  onKick(p, spec, target, aim, shot) {
    const team = p.team, b = this.ball;
    const player = target && target.team ? target : null;
    this.passReached(p);                                                          // played on first time: the pass before still counts
    this.lastKickTeam = team; this.lastKickAt = this.time;
    this.lastTouch = p;
    this.backPass = !shot && p !== team.keeper && spec.kind !== 'header' && spec.kind !== 'throw' && spec.kind !== 'clear' ? team : null;
    this.lastShot = null; this.passTo = null;
    const wasRestart = this.phase === 'ready' ? this.restart : null;
    this.rethink = true;
    if (this.phase !== 'play') { this.phase = 'play'; this.phaseT = 0; if (!this.shootout) this.restart = null; for (const q of this.players) { q.ai.task = 'home'; q.ai.tx = q.x; q.ai.tz = q.z; } }
    if (shot) {
      const xg = wasRestart?.type === 'penalty' ? 0.76 : expectedGoals(this, p, b.x, b.z, spec.kind === 'header');
      this.lastShot = { p, xg, at: this.time, kickId: b.kickId, power: b.speed, dist: shot.dist, kind: spec.kind, pen: wasRestart?.type === 'penalty', set: wasRestart?.type || null };
      const S = this.lastShot; if (this.shootout) { this.keeperPenalty(p, shot); this.emit('kick', { p, kind: spec.kind, speed: b.speed, shot: true, target: null }); return; }
      Object.assign(S, { x: b.x * team.dir, z: b.z * team.dir, side: team.side, m: Math.min(Math.floor(this.clock) + 1, this.halfEnd), tz: shot.tz * team.dir, ty: shot.ty, out: 'off' }); this.shotLog.push(S);
      p.stats.shots++; p.stats.xg += xg; team.stats.shots++; team.stats.xg += xg;
      const by = p.receivedFrom; if (by && this.time - by.at < 9) { by.p.stats.keyPasses++; if (xg > 0.12) by.p.stats.chances++; }
      if (shot.dist > 21) team.habits.longShots++;
      if (wasRestart?.type === 'penalty') this.keeperPenalty(p, shot); else throwBlocks(this, p, shot.tz);
    } else if (spec.kind !== 'clear' && !spec.clear) {
      p.stats.passes++; team.stats.passes++;
      if (spec.kind === 'cross') p.stats.crosses++;
      this.lastPass = { p, team, at: this.time };
      this.lastPasser = p;
      this.passTo = player;
      if (spec.kind === 'through' || spec.kind === 'lob') team.habits.through++; else team.habits.short++;
    } else { this.lastPass = null; p.stats.clearances++; }
    if (spec.kind === 'cross' && !wasRestart && aim) throwBlocks(this, p, aim.z, aim.x);
    // Freeze the offside picture at the moment the ball is played.
    this.offsideSet = null;
    for (const q of team.active) q.offside = false;
    const exempt = wasRestart && ['throwin', 'goalkick', 'corner', 'kickoff'].includes(wasRestart.type);
    if (this.rules.offside && !exempt) {
      let l1 = -99, l2 = -99;
      for (const o of team.opp.active) { const x = o.x * team.dir; if (x > l1) { l2 = l1; l1 = x; } else if (x > l2) l2 = x; }
      const line = Math.max(l2, b.x * team.dir, 0) + 0.18 + (team.human ? this.profile.user.help * 0.45 : 0);     // beginners get the benefit of the doubt
      for (const q of team.active) if (q !== p && q.x * team.dir > line) (this.offsideSet ||= new Set()).add(q);
    }
    this.emit('kick', { p, kind: spec.kind, speed: b.speed, shot: !!shot, target: player, first: !!spec.first, dist: shot?.dist });
    for (const c of this.controllers) c.onKick(this, p, player);
  }

  /** Any contact with the ball. `clean` means a real touch rather than a dribbling nudge. */
  noteTouch(p, clean) {
    if (clean && this.offsideSet && this.phase === 'play') {
      if (this.offsideSet.has(p)) { this.offside(p); return; }
      this.offsideSet = null;
    }
    if (clean && this.lastTouch && this.lastTouch !== p) { this.prevTouch = this.lastTouch; this.backPass = this.backPass && p.isGK && p.team === this.backPass ? this.backPass : null; }
    if (clean && this.lastShot && p.team !== this.lastShot.p.team && !p.isGK) { this.lastShot.blocked = true; this.lastShot.out = 'blocked'; }
    this.lastTouch = p;
    if (clean) this.lastKickTeam = p.team;
  }

  passReached(p) {
    const lp = this.lastPass;
    if (!lp) return;
    if (lp.team === p.team && lp.p !== p) { lp.p.stats.passesOk++; lp.team.stats.passesOk++; p.receivedFrom = { p: lp.p, at: this.time }; }
    this.lastPass = null;
  }
  onControl(p) {
    this.passReached(p);
    if (this.possTeam !== p.team) { for (const q of p.team.opp.players) q.receivedFrom = null; this.emit('turnover', { team: p.team, p }); }
    this.passTo = null; this.lastShot = null; this.offsideSet = null;
    p.ai.run = null; p.ai.nextDecide = this.time + (p.team.human ? 0.2 : p.team.prof.react) * this.rng.range(0.5, 1.1);
    this.possTeam = p.team;
    for (const c of this.controllers) c.onControl(this, p);
  }

  canHandle(p) { return p.isGK && inOwnBox(p, this.ball.x, this.ball.z) && this.backPass !== p.team; }
  canHandleArea(p, x = this.ball.x, z = this.ball.z) { return p.isGK && inOwnBox(p, x, z) && this.backPass !== p.team; }

  keeperGather(p) {
    const b = this.ball;
    if (this.lastShot && this.lastShot.p.team !== p.team) this.creditSave(p, { rel: b.speed, held: true, stretch: 0, kind: 'stand' });
    this.noteTouch(p, true);
    b.owner = null; b.held = p; b.kickId++;
    b.vx = b.vy = b.vz = 0;
    p.ai.holdT = 0; p.ai.wait = null;
    this.onControl(p);
    if (!p.action) p.start('catch', { ty: b.y });
    this.emit('gather', { p });
  }
  /** One save per shot, however many times he touches it. Only shots that were going in count as on target. */
  creditSave(p, info) {
    const s = this.lastShot;
    if (!s || s.savedBy) return;
    s.savedBy = p; s.out = 'saved'; if (this.shootout) return; p.stats.saves++; p.team.stats.saves++; this.creditOnTarget();
    this.emit('save', { p, shooter: s.p, xg: s.xg, ...info });
  }
  creditOnTarget() {
    const s = this.lastShot; if (!s || s.counted) return;
    s.counted = true; s.p.stats.onTarget++; s.p.team.stats.onTarget++;
  }

  // ------------------------------------------------------------------ rules

  checkBounds() {
    const b = this.ball;
    if (b.held) return;
    const ax = Math.abs(b.x), az = Math.abs(b.z);
    if (ax > HL + BALL_R) {
      const side = Math.sign(b.x);
      // Position where the line was crossed
      const f = clamp01((HL + BALL_R - Math.abs(b.px)) / Math.max(1e-6, ax - Math.abs(b.px)));
      const z = lerp(b.pz, b.z, f), y = lerp(b.py, b.y, f);
      if (Math.abs(z) < GOAL.HW && y < GOAL.H) { this.goal(side); return; }
      const def = this.teams.find(t => t.dir === -side), last = this.lastTouch?.team;
      if (last === def) { def.opp.stats.corners++; this.deadBall('corner', def.opp, side * (HL - 0.4), Math.sign(z || 1) * (HW - 0.4)); }
      else { if (this.lastShot && !this.lastShot.blocked) this.emit('miss', { p: this.lastShot.p, near: Math.abs(z) < GOAL.HW + 1.5 && y < GOAL.H + 1.5, xg: this.lastShot.xg }); this.deadBall('goalkick', def, side * (HL - SIX.D), Math.sign(z || 1) * 5); }
    } else if (az > HW + BALL_R) {
      this.deadBall('throwin', this.lastTouch ? this.lastTouch.team.opp : this.teams[0], clamp(b.x, -HL + 0.5, HL - 0.5), Math.sign(b.z) * HW);
    }
  }

  goal(side) {
    if (this.shootout) { this.penResult(true); return; }
    const team = this.teams.find(t => t.dir === side);
    let scorer = this.lastTouch, own = false, assist = null;
    // A shot that goes in off the goalkeeper is still the shooter's goal.
    const shot = this.lastShot || (this.savedShot && this.time - this.savedShot.at < 2 && scorer?.isGK ? this.savedShot : null);
    if (shot && shot.p.team === team) { scorer = shot.p; this.creditOnTarget(); }                 // deflections still belong to the shooter
    else if (scorer && scorer.team !== team) {
      const prev = this.prevTouch;
      if (prev && prev.team === team && this.time - this.lastKickAt < 1.2 && scorer.isGK) scorer = prev; else own = true;
    }
    if (!own && scorer && scorer.receivedFrom && scorer.receivedFrom.p !== scorer && this.time - scorer.receivedFrom.at < 9) { assist = scorer.receivedFrom.p; assist.stats.assists++; }
    if (!own && scorer) scorer.stats.goals++;
    if (!own && scorer && shot?.p !== scorer) { scorer.stats.shots++; scorer.stats.onTarget++; team.stats.shots++; team.stats.onTarget++; }
    team.goals++; if (shot && !own) shot.out = 'goal';
    const k = team.opp.keeper; if (k) k.stats.conceded++;
    const min = this.minute;
    const pen = !!shot?.pen;
    this.log.push({ type: 'goal', side: team.side, name: scorer ? scorer.name : '', player: scorer, own, pen, assist: assist?.name || null, assistBy: assist, m: min.m, plus: min.plus });
    this.phase = 'goal'; this.phaseT = 0; this.stoppage += 0.7;
    if (this.adaptive && team.opp.human !== team.human) { const h = this.teams.find(t => t.human); this.setProfile(adaptInMatch(this.profile.x, this.baseX, h.goals - h.opp.goals)); }
    this.scorer = own ? null : scorer; this.goalTeam = team;
    this.passTo = null; this.lastShot = null; this.lastPass = null;
    this.ball.owner = null;
    for (const p of this.players) { p.pending = null; p.receivedFrom = null; }
    if (this.scorer && !this.scorer.busy) this.scorer.start('celebrate', { style: this.rng.int(0, 4) });
    this.kickoffTeam = team.opp;
    this.emit('goal', { team, scorer, own, assist, xg: shot?.xg, dist: shot?.dist, kind: shot?.kind });
  }

  offside(p) {
    this.offsideWhistle = true;
    p.team.stats.offsides++; p.stats.offsides++;
    this.offsideSet = null;
    this.ball.owner = null;
    this.emit('offside', { p });
    this.deadBall('freekick', p.team.opp, clamp(p.x, -HL + 2, HL - 2), clamp(p.z, -HW + 2, HW - 2), { indirect: true });
  }

  foul(p, victim, sev) {
    if (this.phase !== 'play' || !this.rules.fouls) return;
    p.stats.fouls++; p.team.stats.fouls++; victim.stats.fouled++;
    const gx = -HL * p.team.dir;
    const inBox = Math.abs(victim.x - gx) < BOX.D && Math.abs(victim.z) < BOX.HW;
    // Denying a clear run at goal raises the stakes.
    const dogso = !inBox && dist(victim.x, victim.z, gx, 0) < 34 && !p.team.active.some(q => q !== p && !q.isGK && (q.x - victim.x) * p.team.dir < 0 && Math.abs(q.z - victim.z) < 14) && this.ball && dist(this.ball.x, this.ball.z, victim.x, victim.z) < 3;
    let card = null;
    if (sev > 0.93 || (dogso && sev > 0.45)) card = 'red';
    else if (sev > 0.56 || (sev > 0.42 && this.rng.chance(0.45)) || (p.stats.fouls > 2 && !p.yellow)) card = 'yellow';      // hard, or once too often
    if (card === 'yellow') { p.yellow++; p.team.stats.yellow++; if (p.yellow > 1) card = 'second'; }
    if (card === 'red' || card === 'second') { p.team.stats.red++; this.sendOff = p; }
    const min = this.minute;
    if (card) this.log.push({ type: card === 'yellow' ? 'yellow' : 'red', side: p.team.side, name: p.name, player: p, m: min.m, plus: min.plus });
    this.stoppage += 0.4;
    this.emit('foul', { p, victim, card, pen: inBox });
    if (inBox) this.deadBall('penalty', victim.team, gx + p.team.dir * PEN_SPOT, 0);
    else this.deadBall('freekick', victim.team, clamp(victim.x, -HL + 1, HL - 1), clamp(victim.z, -HW + 1, HW - 1), { indirect: false });
  }

  // ------------------------------------------------------------------ restarts

  deadBall(type, team, x, z, extra = {}) {
    if (this.shootout) { this.penResult(false); return; }
    this.phase = 'dead'; this.phaseT = 0; this.linger = 0;                    // linger: extra seconds the presentation asks for, to show a face
    this.setRestart(type, team, x, z, extra);
    this.passTo = null; this.lastPass = null; this.offsideSet = null; this.lastShot = null; this.backPass = null;
    this.ball.owner = null;
    for (const p of this.players) { p.pending = null; p.ai.run = null; p.ai.plan = null; }
    this.emit('dead', { kind: type, team, x, z });
  }
  setRestart(type, team, x, z, extra = {}) { this.restart = { type, team, x, z, taker: null, spots: null, ...extra }; }

  phaseLogic(dt) {
    const r = this.restart;
    if (this.phase === 'dead') {
      const wait = { throwin: 0.7, goalkick: 1.3, corner: 1.4, freekick: 1.6, penalty: 2.4, kickoff: 0.4 }[r.type];
      if (this.phaseT > wait + this.linger) {
        if (this.halfOver(true)) return;
        this.processSubs();
        this.placeRestart(false);
      }
    } else if (this.phase === 'setup') {
      const t = r.taker, d = dist(t.x, t.z, r.tx, r.tz);
      if ((d < 0.45 && this.phaseT > r.minSetup) || this.phaseT > 6) {
        if (d >= 0.45) t.resetTo(r.tx, r.tz, r.th);
        t.vx = t.vz = 0; t.heading = r.th;
        this.phase = 'ready'; this.phaseT = 0;
        if (r.type === 'throwin') this.ball.held = t;
        r.auto = this.rng.range(0.7, 1.5) + (r.type === 'corner' || r.type === 'penalty' ? 0.7 : 0);
        this.emit('ready', { kind: r.type, taker: t });
      }
    } else if (this.phase === 'ready') {
      const human = this.controllers.some(c => c.takes(r));
      if (!r.taken && (human ? this.phaseT > 14 : this.phaseT > r.auto)) this.aiRestart();
    } else if (this.phase === 'goal') {
      if (this.phaseT > 6.2) { if (this.halfOver(true)) return; this.processSubs(); this.setRestart('kickoff', this.kickoffTeam, 0, 0); this.placeRestart(true); }
    } else if (this.phase === 'pen') { if (this.phaseT > (this.pens ? 3 : 2.3)) { if (this.pens) { this.phase = 'fulltime'; this.phaseT = 0; this.emit('fulltime'); } else this.nextPen(); } }
    else if (this.phase === 'play') {
      if (!this.shootout) { this.halfOver(false); return; }
      const b = this.ball, dir = this.restart.team.dir, t = this.time - this.lastKickAt;               // saved, stopped, or drifting away: the kick is over
      if (b.held || t > 4.5 || (t > 0.5 && (b.vx * dir < 0.4 || Math.hypot(b.vx, b.vz) < 0.8) && b.x * dir < HL)) this.penResult(false);
    }
  }

  halfOver(dead) {
    const end = this.halfEnd, extra = this.half > 2;
    if (this.clock < end) return false;
    if (!this.added) { this.added = clamp(Math.round(extra ? 0.3 + this.stoppage * 0.6 : 0.8 + this.stoppage), 1, extra ? 3 : 6); this.emit('added', { minutes: this.added }); }
    if (this.clock < end + this.added) return false;
    // Let a promising attack finish.
    const b = this.ball, o = b.owner || this.passTo;
    const promising = !dead && (this.lastShot || (o && o.x * o.team.dir > HL - 32)) && this.clock < end + this.added + 0.9;
    if (promising || (dead && this.restart?.type === 'penalty')) return false;
    const R = this.rules, level = this.total(0) === this.total(1), pens = level && (R.penalties ?? R.extraTime);
    this.next = this.half === 1 ? 2 : this.half === 2 ? (level && R.extraTime ? 3 : pens ? 5 : 0) : this.half === 3 ? 4 : pens ? 5 : 0;
    if (this.half === 1) this.htScore = this.teams.map(t => t.goals);
    this.phase = this.next ? 'halftime' : 'fulltime'; this.phaseT = 0;
    this.emit(this.phase, { next: this.next });
    return true;
  }

  /** Carry on after a break: second half, extra time, or penalties. `next` says which one is coming. */
  startSecondHalf() {
    const n = this.next || 2; this.half = n; this.clock = [0, 45, 90, 105, 120][n - 1]; this.added = 0; this.stoppage = 0;
    for (const t of this.teams) { t.dir *= -1; if (n === 3) t.subsLeft++; }                    // one more substitute is allowed in extra time
    for (const p of this.players) p.energy = 1;
    this.processSubs();
    if (n === 5) { this.startShootout(); return; }
    this.kickoffTeam = this.teams[n === 2 || n === 4 ? 1 : 0];
    this.setRestart('kickoff', this.kickoffTeam, 0, 0);
    this.placeRestart(true);
  }

  // ------------------------------------------------------------------ penalty shoot-out

  startShootout() {
    const order = t => { const first = this.named(t, 'penalty'); return t.active.slice().sort((a, b) => (b === first) - (a === first) || (a.isGK - b.isGK) || skill(b.data.penalties) + skill(b.data.composure) * 0.5 - skill(a.data.penalties) - skill(a.data.composure) * 0.5); };
    const [a, b] = this.teams.map(order), n = Math.min(a.length, b.length);                    // equal numbers take part, as the laws say
    this.shootout = { order: [a.slice(0, n), b.slice(0, n)], taken: [[], []], side: this.rng.int(0, 1), taker: null, score: [0, 0] };
    this.emit('shootoutstart', { team: this.teams[this.shootout.side] }); this.nextPen();
  }
  nextPen() {
    const S = this.shootout, team = this.teams[S.side], list = S.order[S.side];
    team.dir = 1; team.opp.dir = -1; S.taker = list[S.taken[S.side].length % list.length];
    for (const p of this.players) { p.action = null; p.pending = null; } this.lastShot = null; this.savedShot = null; this.ball.held = null; this.ball.owner = null;
    this.setRestart('penalty', team, HL - PEN_SPOT, 0, { shootout: true }); this.placeRestart(true);
  }
  penResult(scored) {
    const S = this.shootout, r = this.restart, p = r.taker, saved = !scored && !!(this.lastShot || this.savedShot)?.savedBy; if (this.phase !== 'play') return;
    S.taken[S.side].push(scored); this.lastShot = null; this.phase = 'pen'; this.phaseT = 0;
    const [a, b] = S.taken, ga = a.filter(Boolean).length, gb = b.filter(Boolean).length, la = Math.max(0, 5 - a.length), lb = Math.max(0, 5 - b.length);
    const over = a.length === b.length && a.length >= 5 ? ga !== gb : ga > gb + lb || gb > ga + la; S.score = [ga, gb]; S.side = 1 - S.side;
    if (over) this.pens = [ga, gb];
    if (scored && !p.busy) p.start('celebrate', { style: over ? 0 : 4, dur: 2 });
    this.emit('pen', { p, team: p.team, scored, saved, score: [ga, gb], over });
  }

  /** Decide where everybody goes for the restart. Close-in set pieces cut straight to the new positions. */
  placeRestart(first) {
    const r = this.restart, team = r.team, opp = team.opp, dir = team.dir, b = this.ball;
    if (this.sendOff) { const p = this.sendOff; this.sendOff = null; p.sentOff = true; p.x = p.px = 0; p.z = p.pz = HW + 60; p.team.refresh(); for (const c of this.controllers) if (c.player === p) c.player = null; this.reshape(p.team); this.emit('sentoff', { p }); }
    const cut = first || r.type === 'corner' || r.type === 'penalty' || r.type === 'kickoff' || r.type === 'freekick';
    const spots = new Map();
    const put = (p, x, z, h = null) => spots.set(p, { x: clamp(x, -HL + 0.3, HL - 0.3), z: clamp(z, -HW - 0.6, HW + 0.6), h });
    const X = r.x * dir;
    const field = team.active.filter(p => !p.isGK), dfield = opp.active.filter(p => !p.isGK);
    let back = 0.75, th = null;

    // Everyone starts from the normal shape for this ball position.
    for (const t of this.teams) {
      const att = t === team, bx = r.x * t.dir, bz = r.z * t.dir;
      const lo = att ? clamp(bx * 0.6 - 20, -38, 6) : clamp(bx * 0.66 - 21, -42, 4), hi = att ? clamp(bx * 0.55 + 24, 4, 44) : clamp(bx * 0.5 + 12, -14, 30);
      for (const p of t.active) {
        if (p.isGK) { put(p, -t.dir * (HL - clamp((bx + HL) * 0.12, 1.2, 9)), 0); continue; }
        put(p, lerp(lo, hi, p.slot.x) * t.dir, (p.slot.z * HW * (att ? 0.86 : 0.6) + bz * (att ? 0.1 : 0.35)) * t.dir);
      }
    }
    const nearestTo = (list, x, z) => list.reduce((a, p) => (!a || dist(p.x, p.z, x, z) < dist(a.x, a.z, x, z)) ? p : a, null);
    const best = (list, f) => list.reduce((a, p) => (!a || f(p) > f(a)) ? p : a, null);

    if (r.type === 'kickoff') {
      for (const t of this.teams) for (const p of t.active) {
        if (p.isGK) { put(p, -t.dir * (HL - 3), 0); continue; }
        let x = lerp(-34, t === team ? -3 : -11, p.slot.x), z = p.slot.z * HW * 0.84;
        if (Math.hypot(x, z) < CIRCLE_R + 0.6 && t !== team) x = -Math.sqrt(Math.max(0, (CIRCLE_R + 0.8) ** 2 - z * z));
        put(p, x * t.dir, z * t.dir);
      }
      for (const p of this.players) p.ai.manual = false;
      const st = best(field, p => p.slot.x * 10 - Math.abs(p.slot.z));
      r.taker = st; th = dir > 0 ? Math.PI : 0;                                    // faces back to play it to a midfielder
      r.tx = dir * 0.55; r.tz = 0;
    } else if (r.type === 'throwin') {
      r.taker = best(field, p => -dist(p.x, p.z, r.x, r.z) - (p.slot.line === 'def' && Math.abs(p.slot.z) > 0.6 ? -7 : 0) + (p.slot.pos === 'ST' ? -6 : 0));
      r.tx = r.x; r.tz = Math.sign(r.z) * (HW + 0.25); th = Math.atan2(-Math.sign(r.z), 0.25 * dir);
      const inn = -Math.sign(r.z), opts = field.filter(p => p !== r.taker).sort((a, c) => dist(a.x, a.z, r.x, r.z) - dist(c.x, c.z, r.x, r.z)).slice(0, 3);
      const off = [[7, 4], [-5, 8], [13, 10]];
      opts.forEach((p, i) => put(p, r.x + off[i][0] * dir, r.z + inn * off[i][1]));
      const mk = dfield.slice().sort((a, c) => dist(a.x, a.z, r.x, r.z) - dist(c.x, c.z, r.x, r.z));
      opts.forEach((p, i) => { const s = spots.get(p); if (mk[i]) put(mk[i], s.x + dir * 1.9, s.z + inn * 0.7); });
    } else if (r.type === 'goalkick') {
      r.taker = team.keeper || field[0]; r.tx = r.x - dir * 1.6; r.tz = r.z; th = dir > 0 ? 0 : Math.PI;
      for (const p of dfield) { const s = spots.get(p); if (s.x * dir < -HL + BOX.D + 3) s.x = (-HL + BOX.D + 4 + Math.abs(p.slot.z) * 3) * dir; }
      const cbs = field.filter(p => p.slot.pos === 'CB').slice(0, 2);
      cbs.forEach((p, i) => put(p, (-HL + 9) * dir, (i ? 1 : -1) * 15));
    } else if (r.type === 'corner') {
      const near = Math.sign(r.z), gx = HL * dir;
      r.taker = this.named(team, 'corner') || best(field.filter(p => p.slot.line !== 'def' || Math.abs(p.slot.z) > 0.6), p => skill(p.data.crossing) + skill(p.data.curve) * 0.4 + (p.traits.has('deadball') ? 0.2 : 0)) || field[0];
      r.tx = r.x + dir * 0.35; r.tz = r.z + near * 0.75; th = Math.atan2(-near, -0.35 * dir);
      const rest = field.filter(p => p !== r.taker).sort((a, c) => (skill(c.data.heading) + c.data.height / 90) - (skill(a.data.heading) + a.data.height / 90));
      const A = [[-6.5, near * 2.4], [-9, -near * 1.2], [-7.5, -near * 5], [-11.5, near * 3.2], [-12.5, -near * 4], [-19, near * 2], [-21, -near * 8]];
      const stay = rest.slice().sort((a, c) => a.slot.x - c.slot.x).filter(p => skill(p.data.heading) < 0.72).slice(0, 2);
      stay.forEach((p, i) => put(p, dir * (-2 + i), (i ? 9 : -9)));
      const up = rest.filter(p => !stay.includes(p));
      up.forEach((p, i) => { const a = A[Math.min(i, A.length - 1)]; put(p, gx + a[0] * dir, a[1] + (i >= A.length ? i : 0)); });
      const outlet = best(dfield, p => p.slot.x * 2 + skill(p.data.sprint));
      put(outlet, dir * 14, -near * 6);
      const D = dfield.filter(p => p !== outlet).sort((a, c) => skill(c.data.heading) - skill(a.data.heading));
      const zonal = [[-0.6, near * 3.4], [-4.6, near * 1.5], [-5, -near * 2.6]];
      zonal.forEach((q, i) => { const p = D.pop(); if (p) put(p, gx + q[0] * dir, q[1]); });
      D.forEach((p, i) => { const m = up[i]; if (!m) return; const s = spots.get(m); put(p, s.x + dir * 0.95, s.z + near * 0.3); });
      if (opp.keeper) put(opp.keeper, gx - dir * 1.4, near * 0.4);
    } else if (r.type === 'freekick') {
      const gx = HL * dir, D = dist(r.x, r.z, gx, 0);
      const range = D < 31 && Math.abs(r.z) < 22 && !r.indirect;
      r.shoot = range;
      r.taker = range ? this.named(team, 'freekick') || best(field, p => skill(p.data.freeKicks) * 1.6 + skill(p.data.curve) * 0.5 + skill(p.data.shotPower) * 0.3) : X < -15 ? nearestTo(field, r.x, r.z) : best(field, p => skill(p.data.longPass) + skill(p.data.vision) - dist(p.x, p.z, r.x, r.z) * 0.02);
      const a = X < 0 ? Math.atan2(-r.z * 0.02, dir) : Math.atan2(-r.z, gx - r.x);
      th = a; back = range ? 2.6 : 1.5;
      r.tx = r.x - Math.cos(a) * back; r.tz = r.z - Math.sin(a) * back;
      if (range) {
        const n = D < 22 ? 5 : D < 27 ? 4 : 3, ga = Math.atan2(Math.sign(r.z || 1) * 1.7 - r.z, gx - r.x);
        const wall = dfield.slice().sort((p, q) => q.data.height - p.data.height).slice(0, n);
        const cx = r.x + Math.cos(ga) * 9.3, cz = r.z + Math.sin(ga) * 9.3;
        wall.forEach((p, i) => put(p, cx - Math.sin(ga) * (i - (n - 1) / 2) * 0.62, cz + Math.cos(ga) * (i - (n - 1) / 2) * 0.62, ga + Math.PI));
        const line = Math.min(HL - 8, X + 9.5);
        const ups = field.filter(p => p !== r.taker && p.slot.line !== 'def').slice(0, 5);
        ups.forEach((p, i) => put(p, (line - 0.4) * dir, -r.z * 0.3 + (i - 2) * 4.2));
        const mark = dfield.filter(p => !wall.includes(p) && p.slot.line !== 'att');
        ups.forEach((p, i) => { if (mark[i]) { const s = spots.get(p); put(mark[i], s.x + dir * 0.8, s.z + 0.5); } });
        if (opp.keeper) put(opp.keeper, gx - dir * 0.9, -Math.sign(r.z || 1) * 1.0);
      }
      for (const p of dfield) { const s = spots.get(p), d = dist(s.x, s.z, r.x, r.z); if (d < 9.4) { const k = 9.6 / Math.max(d, 0.5); s.x = r.x + (s.x - r.x || dir) * k; s.z = r.z + (s.z - r.z) * k; } }
    } else if (r.type === 'penalty') {
      const gx = HL * dir;
      r.taker = this.shootout?.taker || this.named(team, 'penalty') || best(field, p => skill(p.data.penalties) + skill(p.data.composure) * 0.4 + (p.controlled ? 0.05 : 0));
      r.tx = r.x - dir * 3.2; r.tz = -(r.taker.data.foot === 'R' ? 1 : -1) * dir * 0.9; th = Math.atan2(-r.tz * 0.3, dir); back = 3.2;
      const line = gx - dir * (BOX.D + 1.2);
      let i = 0;
      for (const p of [...field, ...dfield]) { if (p === r.taker) continue; if (p.slot.line === 'def' && p.team === team) continue; const k = i++; put(p, line - dir * (k % 3) * 1.6, -13 + (k * 26) / 16 + (Math.abs(-13 + (k * 26) / 16) < 8 ? 0 : 0), Math.atan2(0, dir)); const s = spots.get(p); if (dist(s.x, s.z, r.x, 0) < CIRCLE_R + 0.5) s.x -= dir * 3.5; }
      if (this.shootout) { let n = [0, 0]; for (const p of this.players) if (p.active && p !== r.taker) { const s = p.team.side, k = n[s]++; if (p.isGK && p.team === team) put(p, gx - dir * 14, 22, null); else put(p, (s ? 1.6 : -1.6), (s ? -1 : 1) * (1 + k * 0.72), 0); } }
      if (opp.keeper) put(opp.keeper, gx - dir * 0.15, 0, dir > 0 ? Math.PI : 0);
    }
    if (r.type === 'throwin') { r.tx = clamp(r.tx, -HL + 1, HL - 1); }
    r.th = th ?? 0; r.spots = spots;
    if (r.type !== 'throwin' && r.type !== 'goalkick' && r.type !== 'kickoff') spots.set(r.taker, { x: r.tx, z: r.tz, h: r.th });
    else spots.set(r.taker, { x: r.tx, z: r.tz, h: r.th });
    r.minSetup = cut ? 0.35 : r.type === 'throwin' ? 0.5 : 1.0;
    b.place(r.x, r.z); b.frozen = false;
    if (cut) {
      for (const [p, s] of spots) p.resetTo(s.x, s.z, s.h ?? Math.atan2(r.z - s.z, r.x - s.x));
      this.emit('cut', { kind: r.type });
    } else {
      r.taker.action = null;
      // Do not make everyone wait for a player on the far side of the pitch.
      const d = dist(r.taker.x, r.taker.z, r.tx, r.tz);
      if (d > 22) this.emit('cut', { kind: r.type, soft: true }), r.taker.resetTo(r.tx + (r.taker.x - r.tx) * 8 / d, r.tz + (r.taker.z - r.tz) * 8 / d, r.th);
    }
    this.possTeam = team;
    this.phase = 'setup'; this.phaseT = 0;
    for (const c of this.controllers) c.onRestart(this, r);
    this.emit('setup', { kind: r.type, team, taker: r.taker, shoot: r.shoot });
  }

  /** Movement while the ball is dead, being set up, or in the net. */
  drivePlaced(p, dt) {
    const b = this.ball, r = this.restart;
    if (this.phase === 'goal') { this.driveCelebration(p); return; }
    if (p.ai.manual && p.controlled && this.phase === 'ready') return;                    // one-player mode: finding his own space
    if (this.phase === 'dead' || !r?.spots) {
      if (!p.busy) { const sp = p.speed; p.move(p.vx, p.vz, sp > 1.6 ? 1.6 : 0, false, null); }
      return;
    }
    if (p.busy) return;
    const s = r.spots.get(p), toBall = Math.atan2(b.z - p.z, b.x - p.x);
    if (!s) { p.move(0, 0, 0, false, toBall); return; }
    if (p === r.taker && this.phase === 'ready') { p.move(0, 0, 0, false, r.aim ?? r.th); return; }
    if (p === r.taker) { p.moveTo(s.x, s.z, p.vSprint * 0.85, true); return; }
    // Shuffle about a little while waiting, more in the box at corners.
    const lively = r.type === 'corner' ? 0.9 : 0.25, w = this.time * (1.1 + (p.index % 5) * 0.23) + p.index;
    const tx = s.x + (this.phase === 'ready' && r.type !== 'kickoff' && r.type !== 'penalty' && s.h === null ? Math.sin(w) * lively : 0), tz = s.z + (this.phase === 'ready' && s.h === null && r.type !== 'kickoff' && r.type !== 'penalty' ? Math.cos(w * 0.8) * lively : 0);
    const d = dist(p.x, p.z, tx, tz);
    p.moveTo(tx, tz, d > 14 ? p.vSprint * 0.9 : d > 3 ? p.vJog : 2, d > 14, d < 5 ? (s.h ?? toBall) : null);
  }

  driveCelebration(p) {
    const s = this.scorer, t = this.phaseT;
    if (s && p === s) {
      // Peel away toward the nearest corner flag, then stop for the pose.
      const cx = Math.sign(p.team.dir) * (HL - 5), cz = Math.sign(p.z || 1) * (HW - 5);
      if (t < 2.6) { const d = dist(p.x, p.z, cx, cz); const v = d > 1 ? 6.6 : 0; const dx = cx - p.x, dz = cz - p.z, l = Math.hypot(dx, dz) || 1; p.vx = lerp(p.vx, dx / l * v, 0.08); p.vz = lerp(p.vz, dz / l * v, 0.08); }
      else { p.vx *= 0.93; p.vz *= 0.93; }
      if (p.speed > 0.8) p.heading += angleDiff(p.heading, Math.atan2(p.vz, p.vx)) * 0.15;
      else p.heading += angleDiff(p.heading, Math.PI / 2) * 0.06;                       // face the main camera
      return;
    }
    if (p.busy) return;
    if (s && p.team === s.team && !p.isGK && t > 0.5) {
      const a = p.index * 0.9, d = dist(p.x, p.z, s.x, s.z);
      if (d > 2.6) p.moveTo(s.x + Math.cos(a) * 1.5, s.z + Math.sin(a) * 1.5, d > 25 ? p.vJog : p.vSprint * 0.8, d < 25);
      else { p.move(0, 0, 0, false, Math.atan2(s.z - p.z, s.x - p.x)); if (!p.action) p.start('celebrate', { style: 5, dur: 3 }); }
    } else p.move(p.team === this.goalTeam ? 1 : -p.team.dir, 0, p.team === this.goalTeam ? 0 : 1.2, false);
  }

  /** Play the restart. Used by both the AI and human controllers. */
  takeRestart(spec) {
    const r = this.restart;
    if (this.phase !== 'ready' || r.taken) return false;
    const t = r.taker;
    if (r.type === 'throwin') { t.action = null; t.heading = Math.atan2(spec.az, spec.ax); r.taken = beginKick(this, t, { ...spec, kind: 'throw', throwin: true }); return r.taken; }
    const quick = spec.kind === 'short' && r.type !== 'penalty';
    t.action = null;
    r.taken = beginKick(this, t, { ...spec, set: true, force: true, pen: r.type === 'penalty' });
    const a = t.action, b = this.ball;
    a.strike = quick ? 0.45 : r.type === 'penalty' ? 0.95 : r.type === 'goalkick' ? 0.7 : 0.8;
    a.dur = a.strike + 0.6;
    const ux = Math.cos(a.aim), uz = Math.sin(a.aim), f = t.data.foot === 'R' ? 1 : -1;
    a.gx = b.x - ux * 0.36 + uz * 0.2 * f; a.gz = b.z - uz * 0.36 - ux * 0.2 * f;       // where the standing foot plants
    return true;
  }

  aiRestart() {
    const r = this.restart, t = r.taker, team = r.team, dir = team.dir, opp = team.opp, rng = this.rng;
    const pass = (kind, q, power) => { const l = dist(r.x, r.z, q.x, q.z) || 1; this.takeRestart({ kind, ax: (q.x - r.x) / l, az: (q.z - r.z) / l, power, target: q }); };
    const open = (min, max) => {
      let b = null, bs = -9;
      for (const q of team.active) {
        if (q === t || q.isGK) continue;
        const d = dist(q.x, q.z, r.x, r.z); if (d < min || d > max) continue;
        let near = 12; for (const o of opp.active) near = Math.min(near, dist(o.x, o.z, q.x, q.z));
        const s = Math.min(near, 7) * 0.2 - laneBlock(opp.active, r.x, r.z, q.x, q.z) * 1.2 + (q.x - r.x) * dir * 0.012 + rng.range(0, 0.25);
        if (s > bs) { bs = s; b = q; }
      }
      return b;
    };
    if (r.type === 'penalty') {
      const s = rng.pick([-1, 1]), tz = rng.chance(0.12) ? 0 : s * rng.range(2.0, 3.0), ty = rng.range(0.25, 1.7), l = Math.hypot(PEN_SPOT, tz);
      this.takeRestart({ kind: 'shot', ax: dir * PEN_SPOT / l, az: tz / l, power: 0.72, tz, ty });
    } else if (r.type === 'corner') {
      if (rng.chance(0.14)) { const q = open(6, 22); if (q) { pass('short', q, 0.2); return; } }
      this.takeRestart({ kind: 'cross', ax: -0.3 * dir, az: -Math.sign(r.z), power: rng.range(0.1, 1) });
    } else if (r.type === 'freekick' && r.shoot) {
      const D = dist(r.x, r.z, HL * dir, 0), side = -Math.sign(r.z || rng.pick([-1, 1])) * (rng.chance(0.75) ? 1 : -1);
      if (D < 29 || rng.chance(0.5)) { const tz = side * rng.range(2.2, 3.0), ty = rng.range(1.5, 2.15), l = Math.hypot(HL * dir - r.x, tz - r.z); this.takeRestart({ kind: 'finesse', ax: (HL * dir - r.x) / l, az: (tz - r.z) / l, power: 0.8, tz, ty }); }
      else this.takeRestart({ kind: 'cross', ax: dir, az: 0, power: rng.range(0.2, 0.9) });
    } else {
      const short = open(4, r.type === 'throwin' ? 18 : 26);
      const long = r.type !== 'throwin' && r.type !== 'kickoff' && rng.chance(0.25 + team.tactics.tempo * 0.35) ? open(24, 48) : null;
      if (long) pass('lob', long, 0.6); else if (short) pass('short', short, 0.3);
      else this.takeRestart({ kind: r.type === 'throwin' ? 'throw' : 'lob', ax: dir * 0.8, az: -Math.sign(r.z || 1) * 0.6, power: 0.6 });
    }
  }

  /** The keeper commits early at penalties: a read, a guess, or the human's choice. */
  keeperPenalty(taker, shot) {
    const gk = taker.team.opp.keeper; if (!gk) return;
    let side = 0;                                                                   // world z direction
    if (this.penaltyDive !== undefined && this.penaltyDive !== null) side = this.penaltyDive;
    else { const s = Math.sign(shot.tz); side = this.rng.chance(0.4 + skill(gk.data.gkReflexes) * 0.16) ? s : this.rng.chance(0.75) ? -s : 0; }
    this.penaltyDive = null;
    const A = ability(this, gk), ez = this.rng.gauss(0.32), ey = this.rng.gauss(0.32);
    gk.ai.shot = { id: this.ball.kickId, at: this.time + 0.02, ez, ey };
    const right = Math.sign(shot.tz) === side;
    if (side === 0) { gk.start('catch', { ty: 1.2, tz: gk.z, style: 'waist', dur: 0.8 }); return; }
    startDive(this, gk, A, right ? shot.tz + ez : side * 2.4, right ? clamp(shot.ty + ey, 0.2, 2.2) : 0.9, 0.44);
  }

  /** The player chosen for a set piece, if he is on the pitch. */
  named(team, what) { const id = team.takers?.[what]; return id ? team.active.find(p => p.id === id && !p.isGK) || null : null; }

  // ------------------------------------------------------------------ knocks and strains

  /** A heavy challenge may hurt. sev 0..1 is how bad the contact was. */
  knock(p, sev, contact) {
    if (!this.rules.injuries || p.injury || this.phase !== 'play') return;
    const frail = (p.data.injuryProne ?? 1) * lerp(1.6, 0.8, p.fitness) * lerp(1.25, 0.8, skill(p.data.strength));
    if (this.rng.chance(clamp((sev - 0.18) * 0.085 * frail, 0, 0.14))) this.hurt(p, rollInjury(this.rng, contact, sev));
  }
  /** Tired legs at full sprint are when muscles go. Checked every second and a half. */
  strain() {
    if (!this.rules.injuries) return;
    for (const p of this.players) if (p.active && !p.injury && !p.isGK && p.speed > p.vJog + 1 && this.rng.chance(0.00022 * (p.data.injuryProne ?? 1) * lerp(4.5, 0.6, p.fitness) * (1 + Math.max(0, p.data.age - 30) * 0.08))) this.hurt(p, rollInjury(this.rng, false, 0.5));
  }
  hurt(p, injury) {
    p.injury = injury; p.refreshSpeeds(); this.stoppage += 0.6;
    if (!p.busy) p.start(injury.sev > 0.55 ? 'fall' : 'stumble');
    const min = this.minute;
    this.log.push({ type: 'injury', side: p.team.side, name: p.name, player: p, m: min.m, plus: min.plus });
    this.emit('injury', { p, injury, off: injury.sev > 0.55 });
  }

  // ------------------------------------------------------------------ the CPU bench

  /** Change the plan as the match goes: chase it, protect it, or go back to normal. */
  manage(t) {
    if (t.led && !t.autoMentality) return;
    const diff = t.goals - t.opp.goals, min = this.clock, wit = t.prof.wit, T = t.tactics, B = t.base;
    let plan = 'normal';
    if (diff < 0 && min > 78 && diff > -3) plan = 'allout'; else if (diff < 0 && min > 58) plan = 'chase'; else if (diff > 0 && min > 74 && diff < 3) plan = 'protect'; else if (t.active.length < 11) plan = 'dig in';
    if (wit < 0.4 && plan !== 'normal') plan = min > 80 ? plan : 'normal';                 // simple sides leave it late
    const d = { normal: [0, 0, 0, 0, 0], chase: [0.16, 0.12, 0.05, 0.14, 0.05], allout: [0.3, 0.25, 0.12, 0.28, 0.25], protect: [-0.14, -0.22, -0.12, -0.18, 0.12], 'dig in': [-0.1, -0.2, -0.1, -0.05, 0.2] }[plan];
    // Beaten in behind too often? Drop off. Pinned to one side? Spread the play.
    const deep = t.adapt.depth * 0.16;
    T.press = clamp01(B.press + d[0]); T.line = clamp01(B.line + d[1] - deep); T.width = clamp01(B.width + d[2]); T.tempo = clamp01(B.tempo + d[3]); T.build = clamp01((B.build ?? 0.5) + d[4]);
    if (plan !== t.plan) {
      const was = t.plan; t.plan = plan;
      if (wit > 0.55 && this.phase === 'play') {
        const f = plan === 'allout' ? (t.active.filter(p => p.slot.line === 'def').length > 3 ? '3-4-3' : t.formation) : plan === 'protect' && min > 82 ? '5-3-2' : null;
        if (f && f !== t.formation && t.active.length === 11) { t.wasFormation ||= t.formation; this.reshape(t, f); } else if (plan === 'normal' && t.wasFormation) { this.reshape(t, t.wasFormation); t.wasFormation = null; }
      }
      if (plan !== 'normal' || was !== 'normal') this.emit('plan', { team: t, plan, was });
    }
  }

  // ------------------------------------------------------------------ squads and tactics

  /** Swap formation or react to a red card: hand out slots so players end up in roles that suit them. */
  reshape(team, formation = team.formation) {
    team.formation = formation;
    const slots = FORMATIONS[formation].slice(1);
    const men = team.active.filter(p => !p.isGK);
    const order = ['ST', 'CAM', 'LW', 'RW', 'LM', 'RM', 'CM'];
    const use = slots.slice();
    while (use.length > men.length) { const i = use.findIndex(s => s.pos === order.find(o => use.some(u => u.pos === o))); use.splice(i < 0 ? use.length - 1 : i, 1); }
    const left = men.slice();
    for (const s of use) {
      let b = null, bs = -1e9;
      for (const p of left) { const v = p.data.ovr * (p.data.pos === s.pos ? 1.15 : 1) * fam(p.data.pos, s.pos) - dist(p.slot.x * 30, p.slot.z * 20, s.x * 30, s.z * 20) * 0.25; if (v > bs) { bs = v; b = p; } }
      if (b.slot.pos !== s.pos) b.role = naturalRole(b.data, s.pos);
      b.slot = s; left.splice(left.indexOf(b), 1);
    }
  }

  queueSub(team, outId, inId) {
    if (team.subsLeft - team.subQueue.length <= 0) return false;
    if (team.subQueue.some(s => s.outId === outId || s.inId === inId)) return false;
    if (!team.players.some(p => p.id === outId && p.active) || !team.bench.some(d => d.id === inId)) return false;
    team.subQueue.push({ outId, inId });
    return true;
  }

  processSubs() {
    for (const t of this.teams) {
      if (!t.led || t.autoSubs) this.cpuSubs(t);
      this.replaceInjured(t);
      for (const { outId, inId } of t.subQueue) {
        const i = t.players.findIndex(p => p.id === outId), j = t.bench.findIndex(d => d.id === inId);
        if (i < 0 || j < 0 || !t.subsLeft || t.players[i].sentOff) continue;
        const old = t.players[i], np = new Player(t, t.bench[j], old.slot, old.index);
        np.role = naturalRole(np.data, old.slot.pos); np.on = this.clock; old.off = this.clock;
        if (np.data.fitness !== undefined) np.fitness = np.data.fitness;
        np.resetTo(old.x, old.z, old.heading);
        t.players[i] = np; t.bench.splice(j, 1); t.subsLeft--;
        (t.off ||= []).push(old);
        this.rosterVersion = (this.rosterVersion || 0) + 1;
        t.refresh();
        for (const c of this.controllers) if (c.player === old) { c.player = np; np.controlled = true; }
        const min = this.minute;
        this.log.push({ type: 'sub', side: t.side, name: np.name, out: old.name, player: np, off: old, m: min.m, plus: min.plus });
        this.emit('sub', { team: t, on: np, off: old, injured: !!old.injury });
      }
      t.subQueue.length = 0;
    }
  }
  /** Nobody plays on with a serious injury. If the manager has not chosen a replacement, the best fit comes on. */
  replaceInjured(t) {
    for (const p of [...t.active]) {
      if (!p.injury || p.injury.sev <= 0.55 || t.subQueue.some(s => s.outId === p.id)) continue;
      const d = t.subsLeft - t.subQueue.length > 0 ? this.bestReplacement(t, p) : null;
      if (d) t.subQueue.push({ outId: p.id, inId: d.id });
      else if (!p.isGK && t.active.length > 7) {                                             // no changes left: ten men
        p.sentOff = true; p.off = this.clock; p.x = p.px = 0; p.z = p.pz = HW + 60; t.refresh();
        for (const c of this.controllers) if (c.player === p) c.player = null;
        this.reshape(t); this.emit('walkoff', { p });
      }
    }
  }
  bestReplacement(t, out, pos = out.slot.pos, bias = null) {
    let b = null, bs = 0;
    for (const d of t.bench) {
      if ((d.pos === 'GK') !== (pos === 'GK') || t.subQueue.some(s => s.inId === d.id)) continue;
      const v = d.ovr * fam(d.pos, pos, d.alt) * (bias ? bias(d) : 1); if (v > bs) { bs = v; b = d; }
    }
    return b;
  }
  /** Fresh legs from the hour, sooner for a man on a yellow; attackers when chasing, defenders when protecting. */
  cpuSubs(t) {
    if (this.clock < 55 || !t.subsLeft || !this.rng.chance(0.55)) return;
    const n = this.clock > 74 && this.rng.chance(0.5) ? 2 : 1;
    for (let i = 0; i < n && t.subsLeft - t.subQueue.length > 0; i++) {
      const men = t.active.filter(p => !p.isGK && !t.subQueue.some(s => s.outId === p.id));
      const need = p => (1 - p.fitness) * 2.2 + (p.yellow ? 0.25 : 0) + (p.injury ? 0.8 : 0) + (t.plan === 'allout' && p.slot.line === 'def' ? 0.2 : 0) + (t.plan === 'protect' && p.slot.line === 'att' ? 0.25 : 0) - (p.data.ovr - t.data.strength) * 0.02;
      const out = men.sort((a, b) => need(b) - need(a))[0];
      if (!out || need(out) < 0.5) return;
      const lean = { allout: d => ('ST LW RW CAM'.includes(d.pos) ? 1.12 : 0.95), chase: d => ('ST LW RW CAM'.includes(d.pos) ? 1.06 : 1), protect: d => ('CB LB RB CDM'.includes(d.pos) ? 1.08 : 1) }[t.plan];
      const b = this.bestReplacement(t, out, out.slot.pos, lean);
      if (b && b.ovr * fam(b.pos, out.slot.pos, b.alt) > out.data.ovr * lerp(0.7, 0.97, out.fitness) - (out.injury ? 20 : 0)) t.subQueue.push({ outId: out.id, inId: b.id });
    }
  }
}
