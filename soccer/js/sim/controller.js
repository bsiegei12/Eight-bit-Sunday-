// controller.js - turns a human's intent (stick, buttons, optional mouse aim) into actions for one team.
// It knows nothing about keyboards or gamepads: js/input fills in `intent`, tests can script it directly.
import { PITCH, BOX, GOAL } from './constants.js';
import { clamp, clamp01, lerp, dist, angleDiff, approachAngle } from '../core/math.js';
import { beginKick, beginTackle, beginSlide, beginSkill } from './possession.js';
import { findPassTarget, leadPoint, inCrossZone } from './kicks.js';
import { press } from './playerai.js';

const HL = PITCH.HL, HW = PITCH.HW;
export const BUTTONS = ['pass', 'shoot', 'lob', 'through', 'mod', 'switch', 'sprint', 'shield'];
const KICKS = ['pass', 'shoot', 'lob', 'through'];
const CHARGE = { pass: 0.7, shoot: 0.8, lob: 0.85, through: 0.75 };          // seconds to a full bar
const CONTAIN = { react: 0.22, noise: 0.13, tempo: 1, tackle: 0.9, press: 0.9 };

export const makeIntent = () => ({ mx: 0, mz: 0, mag: 0, sprint: false, down: {}, hit: {}, rel: {}, aim: null, skill: null, flick: null });

export class HumanController {
  constructor(team, opts = {}) {
    this.team = team;
    this.intent = makeIntent();
    this.opts = { autoSwitch: true, passAssist: true, ...opts };
    this.player = null;
    this.bound = {};                    // button -> 'att' | 'def' | 'set', fixed when the button goes down
    this.charge = null;                 // { btn, t } while a kick is being charged
    this.buffer = null;                 // a kick pressed a moment too early
    this.switchAt = -9; this.manualAt = -9; this.recent = [];
    this.preview = null;                // team-mate the current pass would go to
    this.lastMove = 0;
    team.human = true;
  }

  // ------------------------------------------------------------------ who is being controlled

  setActive(m, p, manual = false) {
    if (!p || p === this.player || !p.active) return;
    if (this.player) { this.player.controlled = false; this.player.shielding = false; this.player.pressing = false; }
    this.player = p; p.controlled = true;
    p.ai.run = null;
    this.buffer = null;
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
    if (p.team !== this.team) return;
    if (target && target.active) this.setActive(m, target);
  }
  onControl(m, p) {
    if (p.team === this.team) { this.setActive(m, p); this.recent.length = 0; }
    else if (this.player && m.time - this.switchAt > 0.25) {
      const near = dist(this.player.x, this.player.z, p.x, p.z);
      if (this.player.isGK || near > 9) this.setActive(m, this.pickDefender(m));
    }
  }
  onRestart(m, r) {
    this.charge = null; this.buffer = null; this.bound = {}; this.recent.length = 0;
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
    if (!this.player || !this.player.active) this.setActive(m, this.pickDefender(m) || this.team.active[1]);
    if (m.phase === 'ready' || m.phase === 'setup' || m.phase === 'dead') { this.setPiece(m, dt); this.clearEdges(); return; }
    if (m.phase !== 'play') { this.charge = null; this.team.callPress = false; this.clearEdges(); return; }

    const p = this.player, b = m.ball, holder = b.owner || b.held;
    const defending = holder ? holder.team !== this.team : m.passTo ? m.passTo.team !== this.team : false;
    if (it.mag > 0.25) this.lastMove = m.time;

    // A button keeps the meaning it had when it was pressed, so winning the ball mid-tackle never fires off a shot.
    for (const k of BUTTONS) if (it.hit[k]) this.bound[k] = defending ? 'def' : 'att';
    for (const k of KICKS) {
      if (it.hit[k] && this.bound[k] === 'att') this.charge = { btn: k, t: 0 };
      if (it.rel[k] && this.charge?.btn === k) { const c = this.charge; this.charge = null; if (!defending) this.fire(m, k, clamp01(c.t / CHARGE[k])); }
    }
    if (this.charge) { if (defending || !it.down[this.charge.btn] ) this.charge = null; else this.charge.t += dt; }
    this.updatePreview(m);

    if (defending) this.defend(m, dt); else this.attack(m, dt);

    // A kick asked for while the player was still finishing the last action.
    if (this.buffer) {
      if (m.time > this.buffer.until) this.buffer = null;
      else if (b.owner === this.player && !this.player.busy) { const s = this.buffer.spec; this.buffer = null; beginKick(m, this.player, s); }
    }
    const gk = this.team.keeper;
    if (gk) gk.ai.rushHeld = defending && !!it.down.through && this.bound.through === 'def';
    this.team.callPress = defending && !!it.down.mod;
    this.clearEdges();
    if (p !== this.player) this.charge = null;
  }

  clearEdges() { const it = this.intent; it.hit = {}; it.rel = {}; it.skill = null; it.flick = null; }
  get power() { return this.charge ? clamp01(this.charge.t / CHARGE[this.charge.btn]) : 0; }

  // ------------------------------------------------------------------ in possession

  attack(m, dt) {
    const it = this.intent, p = this.player, b = m.ball;
    if (b.held && b.held.team === this.team) { if (p !== b.held) this.setActive(m, b.held); p.ai.aimFace = it.mag > 0.3 ? Math.atan2(it.mz, it.mx) : null; return; }

    if (it.hit.switch) { this.bound.switch = 'att'; }
    if (it.rel.switch && this.bound.switch === 'att' && !this.modUsed && b.owner === p) this.callRun(m);
    if (it.hit.switch) this.modUsed = false;
    if (it.hit.shoot || it.hit.through) this.modUsed = true;

    if (b.owner === p) {
      if (it.skill && this.skillMove(m, it.skill)) return;
      const shield = it.down.shield && !it.down.sprint;
      p.shielding = !!shield;
      const sp = shield ? 2.7 : it.sprint ? p.vSprint : lerp(1.4, p.vJog, clamp01((it.mag - 0.15) / 0.75));
      let face = null;
      if (shield) {
        // Put the body between the ball and the nearest opponent.
        let near = null, nd = 3.2;
        for (const o of this.team.opp.active) { const d = dist(o.x, o.z, p.x, p.z); if (d < nd) { nd = d; near = o; } }
        if (near) face = Math.atan2(p.z - near.z, p.x - near.x);
      }
      if (it.mag > 0.15) p.move(it.mx, it.mz, sp, it.sprint && !shield, null); else p.move(0, 0, 0, false, face);
      return;
    }
    p.shielding = false;
    if (p.busy) return;

    // Nobody has it: a pass on its way to us, or a loose ball.
    const mine = m.passTo === p;
    if (!mine && !m.passTo && (!this.pending(p)) && this.opts.autoSwitch && m.time - this.switchAt > 0.5 && m.time - this.manualAt > 1.2) {
      let q = p, bt = p.ai.iT - 0.35;
      for (const o of this.team.active) if (!o.isGK && o.ai.iT < bt) { bt = o.ai.iT; q = o; }
      if (q !== p) { this.setActive(m, q); return; }
    }
    const dx = p.ai.iX - p.x, dz = p.ai.iZ - p.z, d = Math.hypot(dx, dz), urgent = it.sprint || d > 3 || !mine;
    if (it.mag > 0.25) {
      // The stick decides, with a nudge toward the ball so receiving feels natural.
      const a = Math.abs(angleDiff(Math.atan2(it.mz, it.mx), Math.atan2(dz, dx)));
      const w = d < 0.3 ? 0 : mine ? (a < 1.3 ? 0.72 : 0.45) : a < 0.9 ? 0.45 : 0;
      const l = d || 1, x = lerp(it.mx, dx / l, w), z = lerp(it.mz, dz / l, w);
      const settle = mine && d < 0.8 ? 0.45 : 1;
      p.move(x, z, (it.sprint ? p.vSprint : p.vJog) * settle, it.sprint);
    } else if (mine || m.time - this.lastMove > 0.35) {
      if (d > 0.35) p.moveTo(p.ai.iX, p.ai.iZ, urgent ? p.vSprint : p.vJog, urgent); else p.move(0, 0, 0, false, Math.atan2(b.z - p.z, b.x - p.x));
    } else p.move(0, 0, 0, false, Math.atan2(b.z - p.z, b.x - p.x));
  }
  pending(p) { return !!p.pending; }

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
    if (btn === 'pass') return { ...base, kind: 'short' };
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
      if (f > 0) { const z = p.z + (it.aim.z - p.z) * f; if (Math.abs(z) < 14) { s.tz = clamp(z, -4.2, 4.2); s.ty = power < 0.2 ? 0.25 : power < 0.82 ? lerp(0.35, 1.95, (power - 0.2) / 0.62) : lerp(2, 4.6, (power - 0.82) / 0.18); } }
    }
    return s;
  }

  fire(m, btn, power) {
    const p = this.player, b = m.ball;
    if (b.held === p) {
      const a = this.aimDir(p, 'pass');
      p.heading = Math.atan2(a.z, a.x);
      if (btn === 'pass' || btn === 'through') beginKick(m, p, { kind: 'gkroll', ax: a.x, az: a.z, power: Math.max(0.15, power) });
      else beginKick(m, p, { kind: 'punt', ax: a.x, az: a.z, power });
      return;
    }
    const s = this.spec(m, p, btn, power);
    if (b.owner === p) { if (!beginKick(m, p, s)) this.buffer = { spec: s, until: m.time + 0.4 }; return; }
    if (b.owner && b.owner !== p) return;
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
    const it = this.intent, b = m.ball;
    let p = this.player;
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
    p = this.player;
    p.shielding = false; p.pressing = false;
    if (p.busy) return;
    if (p.isGK) { if (it.mag > 0.25) p.move(it.mx, it.mz, it.sprint ? p.vSprint : p.vJog, it.sprint); return; }
    const toBall = Math.atan2(b.z - p.z, b.x - p.x), db = dist(p.x, p.z, b.x, b.z);
    if (it.hit.shoot && !b.held) { this.bound.shoot = 'def'; beginTackle(m, p); return; }
    if (it.hit.lob && !b.held) { this.bound.lob = 'def'; beginSlide(m, p); return; }
    p.pressing = db < 2.4;
    if (it.down.pass && this.bound.pass === 'def') {
      if (b.owner) press(m, p, CONTAIN, dt, true); else p.moveTo(p.ai.iX, p.ai.iZ, p.vSprint, true);
      if (it.mag > 0.4) {
        // Let the stick shade the angle while containing.
        const c = p.cmd, x = c.x * c.speed + it.mx * 2.2, z = c.z * c.speed + it.mz * 2.2, l = Math.hypot(x, z);
        p.move(x, z, Math.min(l, p.vSprint), c.sprint, c.face);
      }
      return;
    }
    const jockey = it.down.shield;
    if (it.mag > 0.2) p.move(it.mx, it.mz, it.sprint ? p.vSprint : jockey ? Math.min(p.vJog, 4.2) : lerp(1.6, p.vJog, clamp01((it.mag - 0.2) / 0.7)), it.sprint, jockey ? toBall : null);
    else if (m.passTo == null && !b.owner && !b.held && m.time - this.lastMove > 0.3) p.moveTo(p.ai.iX, p.ai.iZ, p.vSprint, true);
    else p.move(0, 0, 0, false, toBall);
  }

  // ------------------------------------------------------------------ free kicks, corners, throws, penalties

  setPiece(m, dt) {
    const it = this.intent, r = m.restart;
    this.preview = null; this.team.callPress = false;
    if (!r || !r.taker) { this.charge = null; return; }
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
      } else r.aim = approachAngle(r.aim, want, dt * 7);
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
    const it = this.intent, dir = this.team.dir, ax = Math.cos(r.aim), az = Math.sin(r.aim), base = { ax, az, power };
    if (r.type === 'penalty' || (shooting && btn === 'shoot')) {
      const pen = r.type === 'penalty', gx = HL * dir;
      let tz = ax * dir > 0.1 ? r.z + az / (ax * dir) * Math.abs(gx - r.x) : 0;
      if (pen && !it.aim) tz = it.mag > 0.3 ? it.mz * 3.05 : clamp(tz, -3, 3);
      tz = clamp(tz, -4.4, 4.4);
      const ty = pen ? lerp(0.22, 2.75, power ** 1.15) : lerp(0.9, 2.7, power);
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

const stub = t => ({ team: t.team, data: t.data, vx: 0, vz: 0, fx: t.fx, fz: t.fz });
