// player.js - one footballer on the pitch: attributes, momentum-based movement, stamina and timed actions.
import { clamp, clamp01, lerp, approachAngle, angleDiff } from '../core/math.js';
import { PITCH } from './constants.js';
import { NO_ROLE } from '../data/roles.js';

/** Rating to a 0..1 skill value. 40 or below is 0, 99 is 1. */
export const skill = v => clamp01((v - 40) / 59);

/**
 * Timed actions. `strike` is when the ball is played, `dur` the full length, `ctl` how much steering the player
 * keeps while it runs. The animator reads the same numbers, so what you see is what the simulation did.
 */
export const ACTIONS = {
  pass: { strike: 0.09, dur: 0.34, ctl: 0.7 },
  lob: { strike: 0.14, dur: 0.46, ctl: 0.5 },
  shot: { strike: 0.17, dur: 0.54, ctl: 0.35 },
  power: { strike: 0.44, dur: 0.95, ctl: 0.12 },
  volley: { strike: 0.18, dur: 0.62, ctl: 0.2 },
  header: { strike: 0.24, dur: 0.66, ctl: 0.25 },
  tackle: { from: 0.07, to: 0.26, dur: 0.52, ctl: 0.25 },
  slide: { from: 0.10, to: 0.62, dur: 1.25, ctl: 0 },
  block: { dur: 0.48, ctl: 0.2 },
  stumble: { dur: 0.55, ctl: 0.35 },
  fall: { dur: 1.75, ctl: 0 },
  stepover: { dur: 0.42, ctl: 0.7 },
  roll: { dur: 0.42, ctl: 0.35 },
  roulette: { dur: 0.62, ctl: 0.45 },
  dragback: { dur: 0.46, ctl: 0.4 },
  dive: { dur: 1.35, ctl: 0 },
  spread: { dur: 0.75, ctl: 0 },
  reflex: { dur: 0.7, ctl: 0.05 },
  tip: { dur: 0.95, ctl: 0 },
  punch: { dur: 0.95, ctl: 0 },
  smother: { dur: 1.2, ctl: 0 },
  catch: { dur: 0.6, ctl: 0.2 },
  throwin: { strike: 0.42, dur: 0.8, ctl: 0 },
  gkthrow: { strike: 0.36, dur: 0.8, ctl: 0 },
  punt: { strike: 0.5, dur: 1.0, ctl: 0 },
  setkick: { strike: 0.95, dur: 1.6, ctl: 0 },
  celebrate: { dur: 6, ctl: 0 },
};

export class Player {
  constructor(team, data, slot, index) {
    this.team = team; this.data = data; this.slot = slot; this.index = index;
    this.traits = new Set(data.styles || (data.style ? [data.style] : []));
    this.role = NO_ROLE;                      // tactical role: tendencies read by the team AI
    this.injury = null;                       // { name, days, sev } once hurt
    this.isGK = slot.pos === 'GK';
    this.id = data.id;
    this.x = 0; this.z = 0; this.y = 0;
    this.px = 0; this.pz = 0; this.py = 0; this.pheading = 0;
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.ax = 0; this.az = 0;                 // smoothed acceleration, used for body lean
    this.heading = 0;
    this.cmd = { x: 0, z: 0, speed: 0, face: null, sprint: false };
    this.want = { x: 0, z: 0, speed: 0, sprint: false };    // the direction asked for, before running after the ball
    this.controlled = false;
    this.action = null;
    this.energy = 1;                          // short-term legs: burned by sprinting, recovers with rest
    this.fitness = 1;                         // long-term condition: only goes down during a match
    this.touchCd = 0;                         // cannot touch the ball again until this runs out
    this.dribbleCd = 0;
    this.missedKick = -1;                     // kickId of a ball this player already failed to cut out
    this.stun = 0;                            // beaten by a skill move or wrong-footed
    this.pending = null;                      // first-time action waiting for the ball
    this.ownTime = 0;                         // how long this player has been on the ball
    this.yellow = 0; this.sentOff = false;
    this.lastTouchFoot = 1; this.touchPulse = 0; this.trapPulse = 0;
    this.ai = { task: 'home', tx: 0, tz: 0, speed: 0, face: null, run: null, runCd: 0, think: 0, decideAt: 0, plan: null, supX: 0, supZ: 0, markOf: null, iT: 9, iX: 0, iZ: 0, iY: 0, hx: 0, hz: 0 };
    this.stats = { goals: 0, assists: 0, shots: 0, onTarget: 0, xg: 0, passes: 0, passesOk: 0, tackles: 0, interceptions: 0, saves: 0, fouls: 0, fouled: 0, dist: 0, sprints: 0, dribbles: 0, keyPasses: 0, chances: 0, crosses: 0, clearances: 0, blocks: 0, conceded: 0, touches: 0, lost: 0, offsides: 0, errors: 0 };
    this.on = 0; this.off = null;             // match minutes he came on and went off
    this.refreshSpeeds();
  }
  get name() { return this.data.last; }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get fx() { return Math.cos(this.heading); }
  get fz() { return Math.sin(this.heading); }
  get busy() { return this.action !== null && this.action.type !== 'celebrate'; }
  get down() { const a = this.action; return !!a && (a.type === 'fall' || (a.type === 'slide' && a.t > 0.55) || (a.type === 'dive' && a.t > 0.45 && a.t < a.dur - 0.25) || (a.type === 'smother' && a.t > 0.5)); }
  get active() { return !this.sentOff; }
  /** The player under human control reacts on the first step: quicker feet, same top speed. */
  get zip() { return this.controlled ? 1.36 : 1.06; }

  refreshSpeeds() {
    const d = this.data, m = (this.team.paceMul ?? 1) * (this.injury ? lerp(0.86, 0.5, this.injury.sev) : 1);
    this.vSprint = (6.9 + skill(d.sprint) * 2.55) * m;
    this.vJog = (4.6 + skill(d.sprint) * 0.75) * m;
    this.accel = (8.4 + skill(d.acceleration) * 5.2 + (this.traits.has('speedster') ? 0.7 : 0)) * m;
    this.lateral = 9.5 + skill(d.agility) * 6.5;
    this.brake = 11.5 + skill(d.balance) * 5;
    this.turn = 9 + skill(d.agility) * 5;
  }

  /** Tired legs lose a little top speed and a lot of repeat-sprint ability. */
  legFactor() { return lerp(0.8, 1, clamp01(this.energy * 2.2)) * lerp(0.9, 1, this.fitness); }
  maxSpeed(sprint, withBall) {
    const dri = skill(this.data.dribbling);
    let v = sprint ? this.vSprint * this.legFactor() : this.vJog;
    if (withBall) v *= sprint ? lerp(0.86, 0.95, dri) : lerp(0.86, 0.96, dri);
    return v;
  }

  start(type, extra = {}) {
    this.action = { type, t: 0, done: false, ...ACTIONS[type], ...extra };
    return this.action;
  }

  move(dx, dz, speed, sprint = false, face = null) {
    const l = Math.hypot(dx, dz);
    const c = this.cmd;
    if (l < 1e-4 || speed <= 0) { c.x = 0; c.z = 0; c.speed = 0; } else { c.x = dx / l; c.z = dz / l; c.speed = speed; }
    c.sprint = sprint; c.face = face;
  }
  /** Run to a spot, easing down on arrival. Returns the remaining distance. */
  moveTo(x, z, speed, sprint = false, face = null) {
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { this.move(0, 0, 0, false, face); return d; }
    const v = Math.min(speed, Math.sqrt(2 * 5.5 * d) + 0.2);
    this.move(dx, dz, v, sprint, face);
    return d;
  }

  update(dt, hasBall, clockRate) {
    this.px = this.x; this.pz = this.z; this.py = this.y; this.pheading = this.heading;
    this.touchCd = Math.max(0, this.touchCd - dt);
    this.dribbleCd = Math.max(0, this.dribbleCd - dt);
    this.stun = Math.max(0, this.stun - dt);
    this.touchPulse = Math.max(0, this.touchPulse - dt);
    this.trapPulse = Math.max(0, this.trapPulse - dt);
    this.ownTime = hasBall ? this.ownTime + dt : 0;

    const c = this.cmd, a = this.action;
    let ctl = a ? a.ctl : 1;
    if (this.stun > 0) ctl = Math.min(ctl, 0.3);
    let top = this.maxSpeed(c.sprint && this.energy > 0.02, hasBall);
    // Moving where you are not looking is slower.
    if (c.face !== null && c.speed > 0.5) {
      const off = Math.abs(angleDiff(this.heading, Math.atan2(c.z, c.x)));
      top *= off < 0.7 ? 1 : this.isGK ? (off < 2.1 ? 0.92 : 0.7) : off < 2 ? 0.74 : 0.62;       // keepers train to move sideways
    }
    const want = Math.min(c.speed, top);
    const tx = c.x * want, tz = c.z * want;
    const ox = this.vx, oz = this.vz;
    if (ctl > 0) this.accelerate(tx, tz, top, ctl, dt, hasBall);
    if (a) this.actionPhysics(a, dt);

    // Vertical motion for jumps
    if (this.y > 0 || this.vy > 0) {
      this.vy -= 9.81 * dt; this.y += this.vy * dt;
      if (this.y <= 0) { this.y = 0; this.vy = 0; }
    }
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.x = clamp(this.x, -PITCH.HL - 5, PITCH.HL + 5);
    this.z = clamp(this.z, -PITCH.HW - 4, PITCH.HW + 4);
    this.ax = lerp(this.ax, (this.vx - ox) / dt, 0.18);
    this.az = lerp(this.az, (this.vz - oz) / dt, 0.18);

    // Turn the body
    if (!a || a.ctl > 0) {
      let target = this.heading;
      const sp = this.speed;
      if (c.face !== null) target = c.face;
      else if (c.speed > 0.2) target = sp > 2.2 ? Math.atan2(this.vz * 0.6 + tz * 0.6, this.vx * 0.6 + tx * 0.6) : Math.atan2(c.z, c.x);
      const rate = lerp(this.turn, this.turn * 0.55, clamp01(sp / 9)) * (this.controlled ? 1.45 : 1) * (this.stun > 0 ? 0.35 : 1) * (a ? 0.6 : 1);
      this.heading = approachAngle(this.heading, target, rate * dt);
    }
    if (a) {
      a.t += dt;
      if (a.t >= a.dur) this.action = null;
    }
    this.burn(dt, clockRate);
  }

  accelerate(tx, tz, top, ctl, dt, hasBall) {
    const sp = this.speed, zip = this.zip;
    let dx = tx - this.vx, dz = tz - this.vz;
    if (sp < 1.2) {
      const lim = this.accel * 1.25 * zip * ctl * dt, l = Math.hypot(dx, dz);
      if (l > lim) { dx *= lim / l; dz *= lim / l; }
    } else {
      const ux = this.vx / sp, uz = this.vz / sp;
      let f = dx * ux + dz * uz;
      let lx = dx - f * ux, lz = dz - f * uz;
      const ll = Math.hypot(lx, lz);
      // Push-off weakens as the player nears top speed, which gives a natural acceleration curve.
      const fl = f > 0 ? this.accel * lerp(1, zip, 0.5) * (1 - 0.72 * Math.pow(clamp01(sp / Math.max(top, 1)), 1.6)) : this.brake * zip;
      const lat = this.lateral * zip * (hasBall ? 0.95 : 1) * lerp(1.15, 0.9, clamp01(sp / 9));
      f = clamp(f, -fl * ctl * dt, fl * ctl * dt);
      const lk = ll > lat * ctl * dt ? lat * ctl * dt / ll : 1;
      dx = f * ux + lx * lk; dz = f * uz + lz * lk;
    }
    this.vx += dx; this.vz += dz;
  }

  actionPhysics(a, dt) {
    if (a.type === 'slide') {
      const f = a.t < 0.1 ? 0 : a.t < 0.6 ? 5.2 : 11;
      const sp = this.speed, n = Math.max(0, sp - f * dt);
      if (sp > 0) { this.vx *= n / sp; this.vz *= n / sp; }
    } else if (a.type === 'punch' || a.type === 'tip') {
      if (this.y <= 0 && a.t > 0.2) { this.vx *= Math.exp(-6 * dt); this.vz *= Math.exp(-6 * dt); }
    } else if (a.type === 'fall' || a.type === 'smother') {
      const f = 7, sp = this.speed, n = Math.max(0, sp - f * dt);
      if (sp > 0) { this.vx *= n / sp; this.vz *= n / sp; }
    } else if (a.type === 'dive') {
      // The push-off takes a stride's length of time; then he is in the air; then the turf slows him.
      if (a.vz !== undefined && a.t < 0.08) this.vz = lerp(a.v0 ?? 0, a.vz, clamp01((a.t + dt) / 0.08));
      if (a.t > (a.flight ?? 0.45)) {
        const sp = this.speed, n = Math.max(0, sp - 13 * dt);
        if (sp > 0) { this.vx *= n / sp; this.vz *= n / sp; }
      }
    } else if (a.type === 'setkick' && a.t < a.strike) {
      // Run-up: arrive with the standing foot beside the ball exactly on time.
      const left = Math.max(a.strike - a.t, dt), k = 1.35 - 0.35 * (a.t / a.strike);
      this.vx = (a.gx - this.x) / left * k; this.vz = (a.gz - this.z) / left * k;
    } else if (a.ctl === 0 && a.type !== 'celebrate') {
      this.vx *= Math.exp(-9 * dt); this.vz *= Math.exp(-9 * dt);
    }
  }

  burn(dt, clockRate) {
    const sp = this.speed, sta = skill(this.data.stamina) + (this.traits.has('engine') ? 0.15 : 0);
    this.stats.dist += sp * dt;
    if (sp > this.vJog + 0.6) this.energy -= dt * lerp(0.115, 0.065, sta) * (sp / this.vSprint);
    else this.energy += dt * lerp(0.05, 0.095, sta) * (sp < 2 ? 1.5 : sp < 4 ? 1 : 0.55);
    this.energy = clamp(this.energy, 0, 1);
    // Long-term: about a third of the tank over ninety match minutes of normal work.
    const minutes = clockRate * dt / 60;
    const load = 0.0016 + 0.0042 * Math.pow(clamp01(sp / 8), 2);
    this.fitness = clamp(this.fitness - minutes * load * lerp(1.5, 0.75, sta), 0.25, 1);
  }

  /** Rough time for this player to reach a point from their current motion. */
  timeTo(x, z, reach = 0.7) {
    const dx = x - this.x, dz = z - this.z, d = Math.max(0, Math.hypot(dx, dz) - reach);
    if (d === 0) return 0;
    const v = this.vSprint * this.legFactor();
    const along = (this.vx * dx + this.vz * dz) / (d + reach);
    // Time lost getting up to speed from the current velocity along the line of the run.
    const lag = 0.62 * (1 - clamp(along / v, -0.6, 1)) * clamp01(d / 3.5);
    let extra = 0;
    if (this.action && this.action.ctl < 0.3) extra = Math.max(0, this.action.dur - this.action.t);
    return d / v + lag + extra + this.stun;
  }

  resetTo(x, z, heading) {
    this.x = this.px = x; this.z = this.pz = z; this.y = this.py = 0;
    this.vx = this.vz = this.vy = 0; this.ax = this.az = 0;
    this.heading = this.pheading = heading;
    this.action = null; this.pending = null; this.stun = 0;
    this.cmd.x = this.cmd.z = this.cmd.speed = 0; this.cmd.face = null;
    this.ai.run = null; this.ai.plan = null;
  }
}
