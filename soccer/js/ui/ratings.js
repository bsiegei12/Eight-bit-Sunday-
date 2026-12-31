// ratings.js - a 0-10 match rating per player from what they actually did.
import { clamp } from '../core/math.js';
export function rating(p, m) {
  const s = p.stats, t = p.team, acc = s.passes > 3 ? s.passesOk / s.passes : 0.75, def = p.slot.line === 'def' || p.isGK;
  let r = 6.3 + s.goals * 1.1 + s.assists * 0.7 + s.onTarget * 0.12 + s.dribbles * 0.05 + (acc - 0.75) * 1.6 + Math.min(s.passesOk, 40) * 0.008 + s.tackles * 0.09 + s.interceptions * 0.1 - s.lost * 0.035 - s.fouls * 0.12 - p.yellow * 0.35 - (p.sentOff ? 1.5 : 0);
  if (p.isGK) r += s.saves * 0.38 - s.conceded * 0.35;
  if (def && m.half === 2 && m.clock > 60 && t.opp.goals === 0) r += 0.6; else if (def) r -= t.opp.goals * 0.12;
  if (m.phase === 'fulltime') r += t.goals > t.opp.goals ? 0.25 : t.goals < t.opp.goals ? -0.2 : 0;
  return clamp(r, 3, 10);
}
export const allPlayers = t => [...t.players, ...(t.off || [])];
export function bestOf(m) { let b = null, s = -1; for (const t of m.teams) for (const p of allPlayers(t)) { const r = rating(p, m); if (r > s) { s = r; b = p; } } return { p: b, r: s }; }
