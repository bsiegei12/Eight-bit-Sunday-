// teamai.js - collective behaviour: block height and width, who presses, who covers, who marks, who runs in behind.
// Works in the team's own frame, where +x is always the direction of attack.
import { PITCH, BOX } from './constants.js';
import { clamp, clamp01, lerp, dist, segDist } from '../core/math.js';
import { skill } from './player.js';
import { PATH_DT } from './ball.js';

const HL = PITCH.HL, HW = PITCH.HW;

/** For every player, the first place and time they can meet the moving ball. */
export function computeIntercepts(m) {
  const b = m.ball, path = b.predict(), age = path.age / 60;
  for (const p of m.players) {
    const k = p.ai;
    k.iT = 9; k.iX = path.x[path.n - 1]; k.iZ = path.z[path.n - 1]; k.iY = 0.11;
    if (!p.active) { k.iT = 99; continue; }
    const head = p.data.height / 100 + 0.25;
    // Attackers in the box and defenders in their own box will meet the ball in the air.
    const inBox = Math.abs(p.x) > HL - BOX.D - 3 && Math.abs(p.z) < BOX.HW;
    const maxY = inBox ? head : 0.95;
    // Opponents need a moment to read a pass before they can set off to cut it out.
    let wait = 0;
    if (m.lastKickTeam && m.lastKickTeam !== p.team && m.passTo) {
      const react = p.team.prof.react + lerp(0.46, 0.2, skill(p.data.interceptions) * 0.7 + skill(p.data.reactions) * 0.3) - (p.traits.has('reader') ? 0.06 : 0);
      wait = Math.max(0, react - (m.time - m.lastKickAt));
    }
    for (let i = 0; i < path.n; i++) {
      const t = Math.max(0, i * PATH_DT - age);
      if (path.y[i] > maxY) continue;
      if (Math.abs(path.x[i]) > HL + 0.3 || Math.abs(path.z[i]) > HW + 0.3) { k.iT = Math.max(9, t); break; }
      if (p.timeTo(path.x[i], path.z[i], 0.55) + wait <= t + 0.03) { k.iT = t; k.iX = path.x[i]; k.iZ = path.z[i]; k.iY = path.y[i]; break; }
      if (i === path.n - 1) k.iT = p.timeTo(path.x[i], path.z[i], 0.5);
    }
  }
}

export function teamThink(m, team) {
  const dir = team.dir, b = m.ball, opp = team.opp, tac = team.tactics;
  const bx = b.x * dir, bz = b.z * dir;
  const attacking = m.possTeam === team;
  const carrier = b.owner || b.held || null;
  mood(m, team);
  const ment = team.mood;

  // Offside line: second-last opponent, never behind the ball or the halfway line.
  let l1 = -99, l2 = -99;
  for (const o of opp.active) { const x = o.x * dir; if (x > l1) { l2 = l1; l1 = x; } else if (x > l2) l2 = x; }
  team.offsideX = Math.max(l2, bx, 0);

  let back, front, width, slide;
  if (attacking) {
    back = clamp(bx * 0.6 - 19 + (tac.line - 0.5) * 10 + ment * 5, -40, 12);
    front = clamp(bx * 0.6 + 28 + ment * 3, 4, 47);
    width = lerp(0.8, 1.0, tac.width); slide = 0.1;
  } else {
    const ad = team.adapt;
    back = clamp(bx * 0.68 - 20 + (tac.line - 0.5) * 16 + ment * 4 - ad.depth * 5, -43.5, 6);
    back = Math.min(back, Math.max(bx - 4.5, -46.5));
    front = clamp(bx * 0.55 + 23 + (tac.press - 0.5) * 10 + ment * 4, back + 20, 32);
    if (bx < -30) front = Math.min(front, -6);
    width = lerp(0.62, 0.76, tac.width); slide = 0.32;
  }
  team.back = back; team.front = front;

  const outfield = [];
  for (const p of team.active) {
    if (p.isGK) continue;
    const s = p.slot, k = p.ai;
    let hx = lerp(back, front, s.x), hz = s.z * HW * width + bz * slide;
    // Forwards cheat upfield when their team defends: an outlet for the counter, and one fewer body in the block.
    if (!attacking && s.line === 'att') hx = Math.max(hx, lerp(hx, bx + 6, (s.pos === 'ST' ? 0.75 : 0.35) * (1 - Math.max(0, -ment) * 0.6)));
    if (!attacking) hz += team.adapt.flank * 3.5 * (1 - Math.abs(s.z) * 0.4);
    if (attacking && s.line === 'def' && Math.abs(s.z) > 0.6 && s.x > 0.03) hx += 5 + tac.width * 5 + ment * 3;    // full-backs join in
    // What his role asks of him.
    const r = p.role;
    if (attacking) { hx += r.fwd * (s.line === 'def' ? 8 : 6); if (Math.abs(s.z) > 0.55) hz *= 1 + r.wide * (r.wide < 0 ? 0.42 : 0.12); else hz *= 1 + r.wide * 0.3; }
    else { hx += r.fwd * 1.5 + r.press * 1.5; }
    k.hx = clamp(hx, -HL + 4, HL - 4) * dir; k.hz = clamp(hz, -HW + 1.8, HW - 1.8) * dir;
    k.markOf = null;
    if (!p.controlled) outfield.push(p);
  }
  if (carrier && carrier.team === team || (!carrier && attacking)) attackTasks(m, team, outfield, bx, bz);
  else defendTasks(m, team, outfield, bx);
}

/** Game management: chase a deficit, protect a lead, and learn how the opponent attacks. */
function mood(m, team) {
  const diff = team.goals - team.opp.goals, left = clamp01(1 - m.clock / 90);
  let v = tacMent(team);
  if (!team.led || team.autoMentality) {
    if (diff < 0) v += clamp(-diff * 0.35, 0, 0.9) * (1.15 - left);
    if (diff > 0) v -= clamp(diff * 0.25, 0, 0.7) * (1.0 - left);
  }
  if (team.active.length < 11) v -= 0.25;
  team.mood = clamp(v, -1, 1);
  const A = team.adapt, S = team.opp.habits, strength = team.prof.adapt;
  const tot = S.left + S.centre + S.right;
  // Habits are recorded in the attacking team's frame; its left is this team's right.
  A.flank = tot > 4 ? clamp((S.left - S.right) / tot, -1, 1) * strength : 0;
  const pl = S.through + S.short;
  A.depth = pl > 12 ? clamp((S.through / pl - 0.1) * 4, 0, 1) * strength : 0;
  A.close = S.longShots > 1 ? clamp((S.longShots - 1) / 4, 0, 1) * strength : 0;
}
const tacMent = t => t.tactics.mentality;

// ---------------------------------------------------------------- without the ball

function defendTasks(m, team, outfield, bx) {
  const b = m.ball, dir = team.dir, gx = -HL * dir, opp = team.opp;
  const c = b.owner && b.owner.team === opp ? b.owner : b.held && b.held.team === opp ? b.held : null;
  const target = c || m.passTo && m.passTo.team === opp && m.passTo || nearestOpp(opp, b);
  const loose = !c;
  for (const p of outfield) { p.ai.task = 'home'; p.pressing = false; if (team.prof.lapse && !(m.time < p.ai.lapse) && m.rng.chance(team.prof.lapse * 0.1)) p.ai.lapse = m.time + m.rng.range(0.7, 1.7); }

  // A loose ball: the fastest man goes, unless the keeper or the human is clearly better placed.
  let free = outfield.slice(), chasing = false;
  if (loose && !b.held) {
    let best = null;
    for (const p of team.active) if (!p.isGK && (!best || p.ai.iT < best.ai.iT)) best = p;
    if (best) {
      const them = Math.min(...opp.active.map(o => o.ai.iT));
      if (!best.controlled && (best.ai.iT < them + 1.1 || !target)) { best.ai.task = 'chase'; free = free.filter(p => p !== best); }
      chasing = best.ai.iT < them + 0.25;                                          // we should get there first: no need to pile in
    }
  }
  if (target && !(target.isGK && b.held === target)) {
    const tx = target.x + target.vx * 0.35, tz = target.z + target.vz * 0.35;
    const ux = gx - tx, uz = -tz, ul = Math.hypot(ux, uz) || 1;
    const px = tx + ux / ul * 1.4, pz = tz + uz / ul * 1.4;
    const cost = p => {
      const goalSide = (p.x - target.x) * dir < 0.6 ? 0 : 0.9;                   // already beaten
      const line = p.slot.line === 'def' && target.x * dir > -12 ? 0.55 : 0;       // centre-backs do not chase into midfield
      return p.timeTo(px, pz, 0.5) + goalSide + line + (p.energy < 0.25 ? 0.4 : 0) - p.role.press * 0.3 + (m.time < p.ai.lapse ? 0.8 : 0);
    };
    const human = team.active.find(p => p.controlled && !p.isGK);
    // The human has him, as long as he is close and between the man and the goal. Once beaten, a team-mate steps in.
    const humanOn = human && dist(human.x, human.z, target.x, target.z) < lerp(6.5, 3.2, m.profile.user.help) && (human.x - target.x) * dir < 0.6;
    const ranked = free.map(p => ({ p, c: cost(p) })).sort((a, z) => a.c - z.c);
    const zone = target.x * dir;                                                   // + = they have it in their own half
    const P = team.against(target), press = P.press * (0.75 + tacPress(team) * 0.5), stand = team.human ? 0 : clamp01(1 - P.press) ** 1.3 * 3.2;      // easier opponents stand off
    const deep = zone > 12 - tacPress(team) * 26 - team.mood * 10;                  // too far away to be worth pressing hard
    if (ranked.length) {
      const first = ranked[0].p;
      if ((!humanOn || team.callPress) && !chasing) {
        first.ai.task = 'press'; first.ai.pressOn = target; first.pressing = true;
        first.ai.gap = (deep && !team.callPress ? lerp(6, 2.4, clamp01(press * tacPress(team))) : lerp(1.9, 1.05, clamp01(press * 0.8)) + (zone < -30 ? -0.1 : 0)) + stand * (zone < -34 ? 0.55 : 1);
        free = free.filter(p => p !== first);
      }
      const second = free.length ? free.map(p => ({ p, c: cost(p) })).sort((a, z) => a.c - z.c)[0].p : null;
      if (second) {
        // Cover: goal-side of the presser, protecting the middle.
        const k = second.ai, D = zone < -28 ? 3.6 : 6.5;
        k.task = 'cover'; k.tx = target.x + ux / ul * D; k.tz = target.z + uz / ul * D + Math.sign(-target.z || 1) * 0.8;
        free = free.filter(p => p !== second);
      }
      if (!humanOn && !chasing && c && tacPress(team) * press > 0.78 && zone > -20 && zone < 40 && free.length) {
        const third = free.map(p => ({ p, c: cost(p) })).sort((a, z) => a.c - z.c)[0].p;
        third.ai.task = 'press'; third.ai.pressOn = target; third.ai.gap = 3.2;
        free = free.filter(p => p !== third);
      }
    }
  }
  // Marking: dangerous attackers get picked up by the nearest free defender, goal-side.
  const threats = opp.active.filter(o => !o.isGK && o !== target && o.x * dir < 4).map(o => ({ o, d: dist(o.x, o.z, gx, 0) })).sort((a, z) => a.d - z.d);
  for (const { o, d } of threats) {
    let best = null, bs = 13;
    for (const p of free) {
      if (p.slot.line === 'att') continue;
      const s = dist(p.x, p.z, o.x, o.z) + dist(p.ai.hx, p.ai.hz, o.x, o.z) * 0.8;
      if (s < bs) { bs = s; best = p; }
    }
    if (!best) continue;
    const k = best.ai, tight = clamp01((42 - d) / 26) * (best.slot.line === 'def' ? 1 : 0.75);
    const loose = team.prof.mark, gap = lerp(4.7 + loose, 1.35 + loose * 0.45, tight);
    const ux = gx - o.x, uz = -o.z, l = Math.hypot(ux, uz) || 1;
    const bxd = b.x - o.x, bzd = b.z - o.z, bl = Math.hypot(bxd, bzd) || 1;
    // Nobody tracks a runner perfectly: the marker works from where the man was a moment ago.
    const lag = lerp(0.55, 0.15, skill(best.data.marking) * 0.5 + skill(best.data.defAwareness) * 0.5) + team.prof.react * 0.6 + team.prof.lagMark;
    const mx = o.x - o.vx * lag + ux / l * gap + bxd / bl * 0.5, mz = o.z - o.vz * lag + uz / l * gap + bzd / bl * 0.5;
    const w = lerp(0.3, 0.92, tight);
    k.task = 'mark'; k.markOf = o;
    k.tx = lerp(k.hx, mx, w); k.tz = lerp(k.hz, mz, w);
    // Hold the line rather than dropping onto someone standing offside.
    if (o.x * dir < team.back - 1.5 && best.slot.line === 'def' && d > 20) k.tx = Math.max(k.tx * dir, team.back - 1.5) * dir;
    free = free.filter(p => p !== best);
  }
  for (const p of free) if (p.ai.task === 'home') { p.ai.tx = p.ai.hx; p.ai.tz = p.ai.hz; }
}
const tacPress = t => t.callPress ? 1 : t.tactics.press;
function nearestOpp(opp, b) { let r = null, d = 1e9; for (const o of opp.active) { const q = dist(o.x, o.z, b.x, b.z); if (q < d && !o.isGK) { d = q; r = o; } } return r; }

// ---------------------------------------------------------------- with the ball

function attackTasks(m, team, outfield, bx, bz) {
  const b = m.ball, dir = team.dir, c = b.owner || b.held;
  const line = team.offsideX, opp = team.opp;
  for (const p of outfield) { p.pressing = false; if (p !== c) p.ai.task = 'home'; p.ai.runCd = Math.max(0, p.ai.runCd - 0.1); }
  let free = outfield.filter(p => p !== c);

  // Receiving or chasing
  if (!c) {
    let best = m.passTo && m.passTo.team === team && m.passTo.active ? m.passTo : null, fast = null;
    for (const p of team.active) if (!p.isGK && (!fast || p.ai.iT < fast.ai.iT)) fast = p;
    if (!best || (fast && fast.ai.iT < best.ai.iT - 0.75 && !fast.ai.run)) best = fast;
    if (best && !best.controlled) best.ai.task = 'chase';
    if (best) free = free.filter(p => p !== best);
  }

  const cx = c ? c.x * dir : bx, cz = c ? c.z * dir : bz;
  const wide = cx > 27 && Math.abs(cz) > 12.5;
  let runs = 0;
  for (const p of free) {
    const r = p.ai.run;
    if (r && (m.time > r.until || (p.x * dir > HL - 5))) { p.ai.run = null; p.ai.runCd = 1.6; }
    if (p.ai.run) runs++;
  }

  // Attack the box when the ball is wide
  if (wide) {
    const near = Math.sign(cz);
    const spots = [[HL - 6, near * 3.0], [HL - 9.5, -near * 0.8], [HL - 6.5, -near * 5.8], [HL - 17.5, near * 1.5], [HL - 19, -near * 9]];
    const goers = free.filter(p => p.slot.line !== 'def' && !p.ai.run && !(Math.abs(p.slot.z) > 0.6 && Math.sign(p.slot.z) === near)).sort((a, z) => z.x * dir - a.x * dir);
    for (const [sx, sz] of spots) {
      let best = null, bs = 1e9;
      for (const p of goers) if (p.ai.task === 'home') { const s = dist(p.x * dir, p.z * dir, sx, sz) - (p.slot.pos === 'ST' ? 6 : 0) - (sx > HL - 12 ? skill(p.data.heading) * 3 : 0); if (s < bs) { bs = s; best = p; } }
      if (!best || bs > 26) continue;
      best.ai.task = 'box'; best.ai.tx = Math.min(sx, Math.max(line - 0.4, cx - 0.5)) * dir; best.ai.tz = sz * dir;
    }
    free = free.filter(p => p.ai.task === 'home');
  }

  // Runs in behind, timed off the carrier having his head up.
  const calm = c && c.team === team && !c.isGK && c.ownTime > 0.25;
  const eager = team.prof.runs;
  if (calm && runs < Math.round((3 + (team.mood > 0.3 ? 1 : 0)) * Math.min(eager, 1.2))) {
    for (const p of free) {
      const k = p.ai, x = p.x * dir;
      if (k.run || k.runCd > 0 || p.energy < 0.35 || p === c) continue;
      const s = p.slot, front = s.line === 'att' ? 1 : s.pos === 'LM' || s.pos === 'RM' ? 0.7 : s.pos === 'CM' ? 0.28 : 0;
      const d = dist(p.x, p.z, c.x, c.z);
      if (front > 0 && x > line - 13 && x < line + 1 && line < HL - 13 && d < 42 && x > cx - 8) {
        const want = front * (0.5 + team.tactics.tempo * 0.6 + team.mood * 0.3) * lerp(0.6, 1.3, skill(p.data.positioning)) * eager * Math.max(0.15, 1 + p.role.runs * 0.75);
        if (m.rng.chance(want * 0.5)) {
          const lane = p.z * dir, inner = clamp(lane * 0.62 + m.rng.range(-5, 5), -20, 20);
          k.run = { kind: 'behind', x: clamp(line + 17, 0, HL - 5) * dir, z: inner * dir, until: m.time + m.rng.range(1.7, 2.8) };
          if (++runs >= 4) break;
        }
      }
      // Overlap: full-back outside his winger
      if (s.line === 'def' && Math.abs(s.z) > 0.6 && Math.sign(s.z) === Math.sign(cz) && Math.abs(cz) > 13 && cx > 2 && x > cx - 16 && x < cx + 2 && d < 20 && m.rng.chance(0.1 * (1 + team.mood) * eager * Math.max(0.1, 1 + p.role.fwd))) {
        k.run = { kind: 'overlap', x: clamp(cx + 15, -HL, HL - 6) * dir, z: Math.sign(s.z) * (HW - 3) * dir, until: m.time + 3 };
        runs++;
      }
      // One-two: whoever just passed keeps going
      if (m.lastPasser === p && m.time - m.lastKickAt < 0.8 && x > -10 && s.line !== 'def' && m.rng.chance(0.18)) {
        k.run = { kind: 'give', x: clamp(x + 13, -HL, HL - 6) * dir, z: p.z * 0.9, until: m.time + 1.8 };
        runs++;
      }
    }
  }
  for (const p of free) {
    const k = p.ai;
    if (k.run) { k.task = 'run'; continue; }
    // Support angles for the players near the ball; everyone else keeps the shape.
    const d = dist(p.x, p.z, b.x, b.z);
    k.tx = k.hx; k.tz = k.hz;
    if (d < 30 && c) {
      if (m.time > (k.supAt || 0)) { const f = lerp(1, 0.6, team.prof.support ?? 0.4); k.supAt = m.time + m.rng.range(0.35, 0.6) * f; findSpace(m, team, p, c); }
      k.task = 'support'; k.tx = k.supX; k.tz = k.supZ;
    }
    const lim = (line - (p.slot.line === 'att' ? 0.5 : 1.5));
    if (k.tx * dir > lim) k.tx = lim * dir;
  }
}

/** Sample spots around the player's home and pick one that is open, passable and useful. */
function findSpace(m, team, p, c) {
  const dir = team.dir, k = p.ai, opp = team.opp.active;
  let bs = -1e9;
  const come = Math.max(0, -p.role.runs), help = team.prof.support ?? 0.4;                    // some roles come to the ball; helpful team-mates offer an angle
  const oneTwo = clamp01((26 - dist(p.x, p.z, c.x, c.z)) / 20) * (1 + come * 0.9 + help * 0.5);
  for (let i = 0; i < 11; i++) {
    const a = i === 0 ? 0 : i * 2.4, r = i === 0 ? 0 : 2.4 + i * 0.72;
    let x = lerp(k.hx, c.x + dir * 6, oneTwo * 0.18) + Math.cos(a) * r, z = lerp(k.hz, c.z, oneTwo * 0.12) + Math.sin(a) * r;
    x = clamp(x, -HL + 3, HL - 3); z = clamp(z, -HW + 1.5, HW - 1.5);
    let near = 12, block = 0;
    for (const o of opp) {
      near = Math.min(near, dist(o.x, o.z, x, z));
      const s = segDist(o.x, o.z, c.x, c.z, x, z);
      if (s.t > 0.05 && s.d < 2.2) block = Math.max(block, 1 - s.d / 2.2);
    }
    for (const q of team.active) if (q !== p) { const d = dist(q.x, q.z, x, z); if (d < 9.5) near -= (9.5 - d) * 0.6; }
    const dc = dist(c.x, c.z, x, z);
    const s = Math.min(near, 9) * 0.26 - block * lerp(1.3, 2.3, help) + x * dir * 0.022 - (dc < 9 ? (9 - dc) * 0.35 : 0) - dist(x, z, p.x, p.z) * 0.05 - (i ? 0 : -0.15);
    if (s > bs) { bs = s; k.supX = x; k.supZ = z; }
  }
}
