// controller.js - turns a human's intent (stick, buttons, optional mouse aim) into actions for one team, or for one
// player when `lock` is set (Player Career). It knows nothing about keyboards or gamepads: js/input fills in `intent`.
import { PITCH } from './constants.js';
import { clamp, clamp01, lerp, dist, angleDiff, approachAngle, segDist } from '../core/math.js';
import { beginKick, beginTackle, beginSlide, beginSkill } from './possession.js';
import { findPassTarget, leadPoint, inCrossZone } from './kicks.js';
import { press } from './playerai.js';
import { manualDive } from './keeper.js';

const HL = PITCH.HL, HW = PITCH.HW;
export const BUTTONS = ['pass', 'shoot', 'lob', 'through', 'mod', 'switch', 'sprint', 'shield'];
const KICKS = ['pass', 'shoot', 'lob', 'through'];
const CHARGE = { pass: 0.7, shoot: 0.8, lob: 0.85, through: 0.75 };          // seconds to a full bar
const CONTAIN = { react: 0.2, noise: 0.13, tempo: 1, tackle: 0.9, press: 0.9 };

export const makeIntent = () => ({ mx: 0, mz: 0, mag: 0, sprint: false, down: {}, hit: {}, rel: {}, aim: null, skill: null, flick: null });

export class HumanController {
  constructor(team, opts = {}) {
    this.team = team;
    this.intent = makeIntent();
    this.opts = { autoSwitch: true, passAssist: true, lock: null, ...opts };
    this.player = null;
    this.bound = {};                    // button -> 'att' | 'def' | 'set', fixed when the button goes down
    this.charge = null;                 // { btn, t } while a kick is being charged
    this.buffer = null;                 // a kick pressed a moment too early
    this.hold = null;                   // the stick direction used to aim a pass, not yet a run for the receiver
    this.switchAt = -9; this.manualAt = -9; this.recent = []; this.tackleAt = -9; this.tackled = false;
    this.ours = false; this.wonAt = -9;                                          // when possession last came our way
    this.preview = null;                // team-mate the current pass would go to
    this.lastMove = 0; this.asked = null;
    this.counts = { pressed: 0, fired: 0 };
    team.human = true;
  }
  /** The one player this controller may use, in Player Career. */
  get lockP() { return this.opts.lock ? this.team.active.find(p => p.id === this.opts.lock) || null : null; }
  /** Whether a restart is this controller's to take. */
  takes(r) { return !!r?.taker && r.taker.team === this.team && (!this.opts.lock || r.taker.id === this.opts.lock); }

  // ------------------------------------------------------------------ who is being controlled

  setActive(m, p, manual = false) {
    if (!p || p === this.player || !p.active) return;
    if (this.opts.lock && p.id !== this.opts.lock) return;
    if (this.player) { const q = this.player; q.controlled = false; q.shielding = false; q.pressing = false; q.ai.manual = false; q.ai.mustDive = false; }
    this.player = p; p.controlled = true;
    p.ai.run = null;
    this.buffer = null; this.tackled = false; this.tackleAt = -9;
    this.switchAt = m.time;
    if (manual) this.manualAt = m.time;
    m.emit('switch', { p });
  }

  /** Best man to take over when defending: close, goal-side, and on his feet. */
  pickDefender(m, exclude = null, dir = null) {
    const b = m.ball, t = 0.35, bx = b.x + b.vx * t, bz = b.z + b.vz * t, gx = -HL * this.team.dir;
    let best = null, bs = 1e9;
    for (const p of this.team.active) {
      if (p.isGK || p === exclude || p === this.player) continue;
      let s = p.timeTo(bx, bz, 1);
      if (!b.owner && !b.held) s = Math.min(s, p.ai.iT);
      const goalSide = dist(p.x, p.z, gx, 0) < dist(bx, bz, gx, 0) + 0.5;
      if (!goalSide) s += 0.9;
      if (this.recent.includes(p)) s += 1.6;
      if (dir) { const a = Math.abs(angleDiff(Math.atan2(dir.z, dir.x), Math.atan2(p.z - this.player.z, p.x - this.player.x))); if (a > 1.1) continue; s = dist(p.x, p.z, this.player.x, this.player.z) / 8 + a * 1.5; }
      if (s < bs) { bs = s; best = p; }
    }
    return best;
  }

  onKick(m, p, target) {
    this.charge = p.team === this.team ? null : this.charge;
    if (p.team !== this.team || this.opts.lock) return;
    if (target && target.active && target !== this.player) {
      const it = this.intent;
      this.setActive(m, target);
      // The stick is still pointing where the pass was aimed: that was not an order to the receiver.
      if (it.mag > 0.25) this.hold = { x: it.mx, z: it.mz, until: m.time + 0.7 };
    }
  }
  onControl(m, p) {
    this.hold = null;
    if (p.team === this.team) { if (!this.ours) this.wonAt = m.time; this.ours = true; this.setActive(m, p); this.recent.length = 0; this.asked = null; }
    else if (((this.ours = false), this.player) && m.time - this.switchAt > 0.25) {
      const near = dist(this.player.x, this.player.z, p.x, p.z);
      if (this.player.isGK || near > 9) this.setActive(m, this.pickDefender(m));
    }
  }
  onRestart(m, r) {
    this.charge = null; this.buffer = null; this.bound = {}; this.recent.length = 0; this.hold = null; this.asked = null;
    if (this.opts.lock) { this.setActive(m, this.lockP); return; }
    if (r.team === this.team) this.setActive(m, r.taker);
    else if (r.type === 'penalty') this.setActive(m, this.team.keeper);
    else {
      let best = null, bs = 1e9;
      for (const p of this.team.active) { if (p.isGK) continue; const s = r.spots.get(p) || p, d = Math.abs(dist(s.x, s.z, r.x, r.z) - 10); if (d < bs) { bs = d; best = p; } }
      this.setActive(m, best);
    }
  }

  // ------------------------------------------------------------------ every tick

  update(m, dt) {
    const it = this.intent;
    if (!this.player || !this.player.active) { this.player = null; this.setActive(m, this.opts.lock ? this.lockP : this.pickDefender(m) || this.team.active[1]); }
    if (!this.player) { this.clearEdges(); return; }                             // sent off or substituted in Player Career
    if (m.phase === 'ready' || m.phase === 'setup' || m.phase === 'dead') { this.setPiece(m, dt); this.clearEdges(); return; }
    if (m.phase !== 'play') { this.charge = null; this.team.callPress = false; this.clearEdges(); return; }

    const p = this.player, b = m.ball, holder = b.owner || b.held;
    const defending = holder ? holder.team !== this.team : m.passTo ? m.passTo.team !== this.team : false;
    if (it.mag > 0.25) this.lastMove = m.time;
    if (this.hold && (m.time > this.hold.until || it.mag < 0.25 || Math.abs(angleDiff(Math.atan2(this.hold.z, this.hold.x), Math.atan2(it.mz, it.mx))) > 0.5)) this.hold = null;

    // A button keeps the meaning it had when it was pressed, so winning the ball mid-tackle never fires off a shot.
    for (const k of BUTTONS) if (it.hit[k]) this.bound[k] = defending || this.lateTackle(m, k, holder) ? 'def' : 'att';
    const calling = this.opts.lock && !defending && holder && holder !== p;      // Player Career: a team-mate has it
    for (const k of KICKS) {
      if (it.hit[k] && this.bound[k] === 'att') { if (calling) this.call(m, k); else { this.charge = { btn: k, t: 0 }; this.counts.pressed++; } }
      if (it.rel[k] && this.charge?.btn === k) { const c = this.charge; this.charge = null; if (!defending) this.fire(m, k, clamp01(c.t / CHARGE[k]), c.t); }
    }
    if (this.charge) { if (defending || !it.down[this.charge.btn]) this.charge = null; else this.charge.t += dt; }
    this.updatePreview(m);

    if (defending) this.defend(m, dt); else this.attack(m, dt);

    // A kick asked for while the player was still finishing the last action.
    if (this.buffer) {
      if (m.time > this.buffer.until) this.buffer = null;
      else if (b.owner === this.player && !this.player.busy) { const s = this.buffer.spec; this.buffer = null; beginKick(m, this.player, s); }
    }
    const gk = this.team.keeper;
    if (gk) gk.ai.rushHeld = defending && !!it.down.through && this.bound.through === 'def' && (!this.opts.lock || p === gk);
    this.team.callPress = defending && !!it.down.mod && !this.opts.lock;
    this.clearEdges();
    if (p !== this.player) this.charge = null;
  }

  /**
   * Shoot and lob double as tackle and slide. A tackle pressed a moment after the ball has been won, or while it is
   * running loose far from goal, was meant as a tackle: do not blast the ball away.
   */
  lateTackle(m, k, holder) {
    if (k !== 'shoot' && k !== 'lob' && k !== 'pass') return false;
    const p = this.player, far = dist(p.x, p.z, HL * this.team.dir, 0), since = m.time - this.wonAt;
    if (k === 'pass') return since < 0.16 && this.ours;
    return far > 33 && ((this.ours && since < 0.45) || (!holder && !m.passTo && !this.ours));
  }

  clearEdges() { const it = this.intent; it.hit = {}; it.rel = {}; it.skill = null; it.flick = null; }
  get power() { return this.charge ? clamp01(this.charge.t / CHARGE[this.charge.btn]) : 0; }

  // ------------------------------------------------------------------ in possession

  attack(m, dt) {
    const it = this.intent, p = this.player, b = m.ball;
    if (b.held && b.held.team === this.team && !this.opts.lock) { if (p !== b.held) this.setActive(m, b.held); p.ai.aimFace = it.mag > 0.3 ? Math.atan2(it.mz, it.mx) : null; return; }
    if (b.held === p) { p.ai.aimFace = it.mag > 0.3 ? Math.atan2(it.mz, it.mx) : null; return; }

    if (it.hit.switch) { this.bound.switch = 'att'; }
    if (it.rel.switch && this.bound.switch === 'att' && !this.modUsed && b.owner === p) this.callRun(m);
    if (it.hit.switch) this.modUsed = false;
    if (it.hit.shoot || it.hit.through || it.hit.pass) this.modUsed = true;

    if (b.owner === p) {
      if (it.skill && this.skillMove(m, it.skill)) return;
      const shield = it.down.shield && !it.down.sprint;
      p.shielding = !!shield;
      const sp = shield ? 2.7 : it.sprint ? p.vSprint : lerp(1.4, p.vJog, clamp01((it.mag - 0.12) / 0.7));
      let face = null;
      if (shield) {
        // Put the body between the ball and the nearest opponent.
        let near = null, nd = 3.2;
        for (const o of this.team.opp.active) { const d = dist(o.x, o.z, p.x, p.z); if (d < nd) { nd = d; near = o; } }
        if (near) face = Math.atan2(p.z - near.z, p.x - near.x);
      }
      if (it.mag > 0.12) p.move(it.mx, it.mz, sp, it.sprint && !shield, null); else p.move(0, 0, 0, false, face);
      return;
    }
    p.shielding = false;
    if (p.busy) return;
    if (p.isGK) { p.ai.mustDive = false; p.ai.manual = it.mag > 0.25; if (p.ai.manual) p.move(it.mx, it.mz, it.sprint ? p.vSprint : p.vJog, it.sprint); return; }

    const mine = m.passTo === p, mag = this.hold ? 0 : it.mag;
    if (this.opts.lock) {
      // One player only: he goes where the stick says, and helps himself to balls played to him.
      const loose = !b.owner && !b.held && p.ai.iT < 1.2 && !m.passTo;
      if (!mine && !(loose && mag < 0.25)) { if (mag > 0.15) p.move(it.mx, it.mz, it.sprint ? p.vSprint : lerp(1.6, p.vJog, clamp01((it.mag - 0.12) / 0.7)), it.sprint); else p.move(0, 0, 0, false, Math.atan2(b.z - p.z, b.x - p.x)); return; }
    }
    // Nobody has it: a pass on its way to us, or a loose ball.
    if (!this.opts.lock && !mine && !m.passTo && (!this.pending(p)) && this.opts.autoSwitch && m.time - this.switchAt > 0.4 && m.time - this.manualAt > 1.2) {
      let q = p, bt = p.ai.iT - 0.3;
      for (const o of this.team.active) if (!o.isGK && o.ai.iT < bt) { bt = o.ai.iT; q = o; }
      if (q !== p) { this.setActive(m, q); return; }
    }
    const dx = p.ai.iX - p.x, dz = p.ai.iZ - p.z, d = Math.hypot(dx, dz), urgent = it.sprint || d > 3 || !mine;
    if (mag > 0.25) {
      // The stick decides, with a nudge toward the ball so receiving feels natural.
      const a = Math.abs(angleDiff(Math.atan2(it.mz, it.mx), Math.atan2(dz, dx)));
      const w = d < 0.3 ? 0 : mine ? (a < 1.3 ? 0.78 : 0.5) : a < 0.9 ? 0.45 : 0;
      const l = d || 1, x = lerp(it.mx, dx / l, w), z = lerp(it.mz, dz / l, w);
      const settle = mine && d < 0.8 ? 0.45 : 1;
      p.move(x, z, (it.sprint ? p.vSprint : p.vJog) * settle, it.sprint);
    } else if (mine || this.hold || m.time - this.lastMove > 0.3) {
      if (d > 0.35) p.moveTo(p.ai.iX, p.ai.iZ, urgent ? p.vSprint : p.vJog, urgent); else p.move(0, 0, 0, false, Math.atan2(b.z - p.z, b.x - p.x));
    } else p.move(0, 0, 0, false, Math.atan2(b.z - p.z, b.x - p.x));
  }
  pending(p) { return !!p.pending; }

  /** Player Career: ask the team-mate on the ball for a pass, a ball over the top, a cross, or tell him to shoot. */
  call(m, k) {
    const kind = { pass: 'short', through: 'through', lob: 'lob', shoot: 'shoot' }[k];
    this.asked = this.team.wants = { p: this.player, kind, until: m.time + 1.6, at: m.time };
    m.emit('call', { p: this.player, kind });
  }

  aimDir(p, kind) {
    const it = this.intent;
    if (it.aim) { const x = it.aim.x - p.x, z = it.aim.z - p.z, l = Math.hypot(x, z); if (l > 0.5) return { x: x / l, z: z / l }; }
    if (it.mag > 0.25) return { x: it.mx, z: it.mz };
    if (kind === 'shoot') {
      // No direction given: aim away from the goalkeeper.
      const gx = HL * this.team.dir, gk = this.team.opp.keeper, s = gk && Math.abs(gk.z) > 0.25 ? -Math.sign(gk.z) : -Math.sign(p.z || 1);
      const x = gx - p.x, z = s * 2.2 - p.z, l = Math.hypot(x, z) || 1;
      return { x: x / l, z: z / l, tz: s * 2.2 };
    }
    return { x: p.fx, z: p.fz };
  }

  spec(m, p, btn, power) {
    const it = this.intent, a = this.aimDir(p, btn), base = { ax: a.x, az: a.z, power };
    if (!this.opts.passAssist && btn !== 'shoot') base.auto = false;
    if (btn === 'pass') return { ...base, kind: 'short', firm: !!it.down.mod, give: !!it.down.switch };
    if (btn === 'through') {
      if (it.down.switch) {
        const q = findPassTarget(m, p, a.x, a.z, power, 'through');
        return q ? { ...base, kind: 'lob', target: q, point: leadPoint(p, q, 'through', this.team, power) } : { ...base, kind: 'lob' };
      }
      return { ...base, kind: 'through' };
    }
    if (btn === 'lob') {
      if (inCrossZone(p) && a.x * this.team.dir > -0.75) return { ...base, kind: 'cross', driven: !!it.down.mod };
      return { ...base, kind: 'lob' };
    }
    const kind = it.down.shield ? 'power' : it.down.mod ? 'finesse' : it.down.switch ? 'chip' : 'shot';
    const s = { ...base, kind };
    if (it.aim) {
      // Mouse: the cursor picks the exact spot across the goal; the height still comes from the power bar.
      const gx = HL * this.team.dir, f = (gx - p.x) / ((it.aim.x - p.x) || 1e-3);
      if (f > 0) { const z = p.z + (it.aim.z - p.z) * f; if (Math.abs(z) < 14) { s.tz = clamp(z, -4.2, 4.2); s.ty = heightFor(power); } }
    }
    return this.assistShot(m, p, s, power);
  }

  /** Shooting assistance: pull the aim into the corner that is open, and keep the ball under the bar. */
  assistShot(m, p, s, power) {
    const A = m.profile.user.shot, dir = this.team.dir, gx = HL * dir, gk = this.team.opp.keeper;
    if (A < 0.02 || s.ax * dir < -0.2) return s;
    const ray = s.ax * dir > 0.1 ? p.z + s.az / (s.ax * dir) * Math.abs(gx - p.x) : NaN;
    // The side asked for: from the mouse, or from where the stick points across the goal.
    let side = s.tz !== undefined ? Math.sign(s.tz) : this.intent.mag > 0.25 && Math.abs(s.az) > 0.22 ? Math.sign(s.az) : Number.isFinite(ray) && Math.abs(ray) > 1.6 && Math.abs(ray) < 9 && this.intent.mag > 0.25 ? Math.sign(ray) : 0;
    const value = z => {
      let v = gk ? Math.min(3.4, segDist(gk.x, gk.z, p.x, p.z, gx, z).d) : 3;
      for (const o of this.team.opp.active) { if (o.isGK) continue; const q = segDist(o.x, o.z, p.x, p.z, gx, z); if (q.t > 0.03 && q.t < 0.9 && q.d < 0.9) v -= (0.9 - q.d) * 2; }
      return v;
    };
    const C = 2.85, best = value(-C) > value(C) ? -1 : 1;
    if (!side) side = best;
    else if (A > 0.7 && value(best * C) > value(side * C) + 1.7) side = best;      // straight at the keeper with the other corner empty
    const z = s.tz ?? clamp(Number.isFinite(ray) && Math.abs(ray) < 7 ? ray : side * 2.4, -3.3, 3.3), y = s.ty ?? heightFor(power);
    s.tz = lerp(z, side * C, A * 0.85);
    s.ty = lerp(y, clamp(y, 0.35, 1.95), Math.min(1, A * 1.35));
    const l = Math.hypot(gx - p.x, s.tz - p.z); s.ax = (gx - p.x) / l; s.az = (s.tz - p.z) / l;
    s.power = lerp(power, clamp(power, 0.42, 0.8), A);
    return s;
  }

  fire(m, btn, power, held = 0) {
    const p = this.player, b = m.ball;
    if (b.held === p) {
      const a = this.aimDir(p, 'pass');
      p.heading = Math.atan2(a.z, a.x); this.counts.fired++;
      if (btn === 'pass' || btn === 'through') beginKick(m, p, { kind: 'gkroll', ax: a.x, az: a.z, power: Math.max(0.15, power) });
      else beginKick(m, p, { kind: 'punt', ax: a.x, az: a.z, power });
      return;
    }
    if (b.owner && b.owner !== p) return;
    const s = this.spec(m, p, btn, power); this.counts.fired++;
    if (b.owner === p) { s.wound = held; if (!beginKick(m, p, s)) this.buffer = { spec: s, until: m.time + 0.5 }; return; }
    // The ball is still on its way: hit it first time.
    p.pending = { ...s, expires: m.time + 1.7 };
  }

  updatePreview(m) {
    const c = this.charge, p = this.player;
    this.preview = null;
    if (!c || c.btn === 'shoot' || !p || !this.opts.passAssist) return;
    const a = this.aimDir(p, c.btn), kind = c.btn === 'pass' ? 'short' : c.btn;
    if (c.btn === 'lob' && inCrossZone(p)) return;
    this.preview = findPassTarget(m, p, a.x, a.z, this.power, kind);
  }

  /** Send the best-placed team-mate in behind. */
  callRun(m) {
    const p = this.player, it = this.intent, dir = this.team.dir, a = this.aimDir(p, 'pass');
    let best = null, bs = 0.9;
    for (const q of this.team.active) {
      if (q === p || q.isGK) continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < 4 || d > 38 || q.x * dir < p.x * dir - 14) continue;
      const ang = Math.abs(angleDiff(Math.atan2(a.z, a.x), Math.atan2(dz, dx)));
      const s = 2.2 - ang * (it.mag > 0.3 ? 1 : 0.4) - Math.abs(d - 16) / 26 + q.slot.x * 0.5;
      if (s > bs) { bs = s; best = q; }
    }
    if (!best) return;
    const line = this.team.offsideX || 20;
    best.ai.run = { kind: 'behind', x: clamp(Math.max(line, best.x * dir) + 17, 0, HL - 5) * dir, z: best.z * 0.75, until: m.time + 2.8 };
    m.emit('callrun', { p: best });
  }

  skillMove(m, s) {
    const p = this.player, l = Math.hypot(s.x, s.z);
    if (this.intent.down.shield) return beginSkill(m, p, 'roulette', l > 0.2 && s.x * -p.fz + s.z * p.fx < 0 ? -1 : 1);
    if (l < 0.2) return beginSkill(m, p, 'stepover', 0);
    const f = (s.x * p.fx + s.z * p.fz) / l, r = (s.x * -p.fz + s.z * p.fx) / l;
    if (f < -0.6) return beginSkill(m, p, 'dragback', r < 0 ? -1 : 1);
    if (Math.abs(r) > 0.6) return beginSkill(m, p, 'roll', r < 0 ? -1 : 1);
    return beginSkill(m, p, 'stepover', 0);
  }

  // ------------------------------------------------------------------ out of possession

  defend(m, dt) {
    const it = this.intent, b = m.ball, lock = !!this.opts.lock, U = m.profile.user;
    let p = this.player;
    if (!lock) {
      if (it.flick) { const q = this.pickDefender(m, p, it.flick); if (q) { this.setActive(m, q, true); this.manualAt = m.time; } }
      if (it.hit.switch) {
        this.recent.push(p); if (this.recent.length > 2) this.recent.shift();
        this.setActive(m, this.pickDefender(m, p), true);
      } else if (this.opts.autoSwitch && !p.busy && m.time - this.manualAt > 1.6 && m.time - this.switchAt > 0.9 && !it.down.pass) {
        const o = b.owner || m.passTo || b, d = dist(p.x, p.z, o.x, o.z);
        if (d > 13 || p.isGK) {
          const q = this.pickDefender(m, p);
          if (q && (p.isGK || dist(q.x, q.z, o.x, o.z) < d * 0.6)) this.setActive(m, q);
        }
      }
    }
    p = this.player;
    p.shielding = false; p.pressing = false;
    if (p.isGK) { this.keep(m, p); return; }
    if (!it.down.shoot) this.tackled = false;
    if (p.busy) return;
    const toBall = Math.atan2(b.z - p.z, b.x - p.x), db = dist(p.x, p.z, b.x, b.z);
    if (it.hit.lob && !b.held) { beginSlide(m, p, U.help); return; }
    p.pressing = db < 2.4;

    // Tackle: at once when the ball is in range. Pressed too early, he closes in and tackles when he gets there.
    if (it.hit.shoot && !b.held) { this.tackleAt = m.time + 0.35; this.tackled = false; }
    const eager = !this.tackled && !b.held && (m.time < this.tackleAt || (it.down.shoot && this.bound.shoot === 'def'));
    if (eager) {
      const o = b.owner, reach = 1.75 + U.help * 0.45 + (o ? clamp(((p.vx - o.vx) * (b.x - p.x) + (p.vz - o.vz) * (b.z - p.z)) / (db || 1) * 0.12, 0, 0.5) : 0);
      if (db < reach) { this.tackled = true; this.tackleAt = -9; beginTackle(m, p, U.help); return; }
      const t = clamp(db / 9, 0.1, 0.6), tx = b.x + b.vx * t, tz = b.z + b.vz * t;
      if (it.mag < 0.25 || it.down.shoot) { const w = it.mag > 0.25 ? 0.35 : 0, l = dist(p.x, p.z, tx, tz) || 1; p.move(lerp((tx - p.x) / l, it.mx, w), lerp((tz - p.z) / l, it.mz, w), p.vSprint, true); return; }
    }
    if (it.down.pass && this.bound.pass === 'def') {
      if (b.owner) press(m, p, CONTAIN, dt, true); else p.moveTo(p.ai.iX, p.ai.iZ, p.vSprint, true);
      // On the easier levels, containing also takes the ball when the dribbler shows it.
      if (U.auto && b.owner && db < 1.5 && Math.abs(angleDiff(p.heading, toBall)) < 1 && dist(b.x, b.z, b.owner.x, b.owner.z) > 0.42 && m.rng.chance(dt * lerp(1.2, 3.4, U.help))) { beginTackle(m, p, U.help); return; }
      if (it.mag > 0.4) {
        // Let the stick shade the angle while containing.
        const c = p.cmd, x = c.x * c.speed + it.mx * 2.2, z = c.z * c.speed + it.mz * 2.2, l = Math.hypot(x, z);
        p.move(x, z, Math.min(l, p.vSprint), c.sprint, c.face);
      }
      return;
    }
    const jockey = it.down.shield;
    if (it.mag > 0.15) p.move(it.mx, it.mz, it.sprint ? p.vSprint : jockey ? Math.min(p.vJog, 4.4) : lerp(1.6, p.vJog, clamp01((it.mag - 0.12) / 0.7)), it.sprint, jockey ? toBall : null);
    else if (!lock && m.passTo == null && !b.owner && !b.held && m.time - this.lastMove > 0.3) p.moveTo(p.ai.iX, p.ai.iZ, p.vSprint, true);
    else p.move(0, 0, 0, false, toBall);
  }

  /** Being the goalkeeper: the stick moves him along his line, shoot dives that way, through rushes out. */
  keep(m, p) {
    const it = this.intent;
    p.ai.manual = it.mag > 0.25 && !(it.down.pass && this.bound.pass === 'def');
    p.ai.mustDive = !!this.opts.lock && !m.profile.user.auto;                    // on the easier levels he still makes the saves he can
    if (p.busy) return;
    if (it.hit.shoot && this.opts.lock) { manualDive(m, p, it.mag > 0.25 ? it : null); return; }
    if (p.ai.manual) p.move(it.mx, it.mz, it.sprint ? p.vSprint : p.vJog, it.sprint, it.sprint ? null : Math.atan2(m.ball.z - p.z, m.ball.x - p.x));
  }

  // ------------------------------------------------------------------ free kicks, corners, throws, penalties

  setPiece(m, dt) {
    const it = this.intent, r = m.restart, p = this.player;
    this.preview = null; this.team.callPress = false;
    if (!r || !r.taker) { this.charge = null; return; }
    if (this.opts.lock && !this.takes(r)) {
      this.charge = null;
      // Free to find his own spot, but not to stand in front of the taker.
      p.ai.manual = m.phase === 'ready' && it.mag > 0.25;
      if (p.ai.manual && !p.busy) p.move(it.mx, it.mz, it.sprint ? p.vSprint * 0.9 : p.vJog, it.sprint);
      if (r.type === 'penalty' && p.isGK && r.taker.team !== this.team) m.penaltyDive = it.mag > 0.4 && Math.abs(it.mz) > 0.35 ? Math.sign(it.mz) : it.down.pass ? 0 : null;
      return;
    }
    if (r.taker.team !== this.team) {
      this.charge = null;
      if (r.type === 'penalty') m.penaltyDive = it.mag > 0.4 && Math.abs(it.mz) > 0.35 ? Math.sign(it.mz) : it.down.pass ? 0 : null;
      return;
    }
    if (m.phase !== 'ready' || r.taken) { this.charge = null; return; }
    const dir = this.team.dir, t = r.taker, shooting = r.type === 'penalty' || (r.type === 'freekick' && r.shoot);
    r.aim ??= r.type === 'corner' ? Math.atan2(-Math.sign(r.z), -0.3 * dir) : r.th;
    if (r.type === 'kickoff' && !r.aimed) r.aim = dir > 0 ? Math.PI : 0;
    if (it.aim) { r.aim = Math.atan2(it.aim.z - r.z, it.aim.x - r.x); r.aimed = true; }
    else if (it.mag > 0.3) {
      const want = Math.atan2(it.mz, it.mx);
      if (shooting) {
        // Fine aiming: left and right swing the line slowly.
        const side = Math.sin(angleDiff(r.th, want)) * it.mag;
        r.aim = r.th + clamp(angleDiff(r.th, r.aim) + side * dt * 0.55, -0.9, 0.9);
      } else r.aim = approachAngle(r.aim, want, dt * 9);
      r.aimed = true;
    }
    // Throw-ins and corners must go into the pitch.
    if (r.type === 'throwin') { const inn = Math.atan2(-Math.sign(r.z), 0); r.aim = inn + clamp(angleDiff(inn, r.aim), -1.35, 1.35); }
    for (const k of KICKS) {
      if (it.hit[k]) this.charge = { btn: k, t: 0 };
      if (it.rel[k] && this.charge?.btn === k) { const pw = clamp01(this.charge.t / CHARGE[k]); this.charge = null; this.takeSetPiece(m, r, k, pw, shooting); return; }
    }
    if (this.charge) { if (it.down[this.charge.btn]) this.charge.t += dt; else this.charge = null; }
    const kind = this.charge && this.charge.btn !== 'pass' ? 'lob' : 'short';
    if (r.type !== 'penalty' && !(r.type === 'corner' && kind === 'lob') && !(shooting && this.charge?.btn !== 'pass'))
      this.preview = findPassTarget(m, { ...stub(t), x: r.x, z: r.z }, Math.cos(r.aim), Math.sin(r.aim), this.charge ? this.power : 0.3, kind);
  }

  takeSetPiece(m, r, btn, power, shooting) {
    const it = this.intent, dir = this.team.dir, ax = Math.cos(r.aim), az = Math.sin(r.aim), base = { ax, az, power }, A = m.profile.user.shot;
    if (r.type === 'penalty' || (shooting && btn === 'shoot')) {
      const pen = r.type === 'penalty', gx = HL * dir;
      let tz = ax * dir > 0.1 ? r.z + az / (ax * dir) * Math.abs(gx - r.x) : 0;
      if (pen && !it.aim) tz = it.mag > 0.3 ? it.mz * 3.05 : clamp(tz, -3, 3);
      tz = clamp(tz, -4.4, 4.4);
      let ty = pen ? lerp(0.22, 2.75, power ** 1.15) : lerp(0.9, 2.7, power);
      tz = lerp(tz, clamp(tz, -2.95, 2.95), A); ty = lerp(ty, Math.min(ty, 1.95), Math.min(1, A * 1.3));
      const kind = pen ? (it.down.switch ? 'chip' : 'shot') : it.down.shield ? 'power' : 'finesse', l = Math.hypot(gx - r.x, tz - r.z);
      m.takeRestart({ kind, ax: (gx - r.x) / l, az: (tz - r.z) / l, power: pen ? Math.max(0.45, power) : Math.max(0.55, power), tz, ty });
      return;
    }
    if (r.type === 'corner' && btn !== 'pass') { m.takeRestart({ ...base, kind: 'cross', driven: !!it.down.mod }); return; }
    if (r.type === 'throwin') { m.takeRestart({ ...base, power: btn === 'pass' ? power * 0.6 : Math.max(0.5, power), target: this.preview }); return; }
    const near = r.type === 'freekick' && btn === 'lob' && r.x * dir > HL - 38;
    if (near && Math.abs(r.z) > 8) { m.takeRestart({ ...base, kind: 'cross' }); return; }
    if (btn === 'shoot' && r.type === 'goalkick') { m.takeRestart({ ...base, kind: 'lob', power }); return; }
    m.takeRestart({ ...base, kind: btn === 'pass' ? 'short' : btn === 'through' ? 'through' : 'lob', ...(this.opts.passAssist ? {} : { auto: false }) });
  }
}

/** Height at the goal line for a power bar reading: low, rising, then over the bar in the red. */
const heightFor = p => (p < 0.2 ? 0.25 : p < 0.82 ? lerp(0.35, 1.95, (p - 0.2) / 0.62) : lerp(2, 4.6, (p - 0.82) / 0.18));
const stub = t => ({ team: t.team, data: t.data, controlled: true, vx: 0, vz: 0, fx: t.fx, fz: t.fz });
