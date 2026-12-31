// formations.js - formation shapes. x: 0 = defensive line, 1 = furthest forward. z: -1 = left touchline, +1 = right.
// `pos` is the natural position a player needs, `line` groups slots for tactical behaviour.

const s = (pos, line, x, z) => ({ pos, line, x, z });
const GK = s('GK', 'gk', -1, 0);

export const FORMATIONS = {
  '4-3-3': [GK, s('LB', 'def', 0.06, -0.82), s('CB', 'def', 0, -0.28), s('CB', 'def', 0, 0.28), s('RB', 'def', 0.06, 0.82),
    s('CM', 'mid', 0.44, -0.42), s('CDM', 'mid', 0.3, 0), s('CM', 'mid', 0.44, 0.42),
    s('LW', 'att', 0.86, -0.8), s('ST', 'att', 1, 0), s('RW', 'att', 0.86, 0.8)],
  '4-2-3-1': [GK, s('LB', 'def', 0.06, -0.82), s('CB', 'def', 0, -0.28), s('CB', 'def', 0, 0.28), s('RB', 'def', 0.06, 0.82),
    s('CDM', 'mid', 0.3, -0.28), s('CDM', 'mid', 0.3, 0.28),
    s('LW', 'att', 0.7, -0.78), s('CAM', 'att', 0.66, 0), s('RW', 'att', 0.7, 0.78), s('ST', 'att', 1, 0)],
  '4-4-2': [GK, s('LB', 'def', 0.06, -0.8), s('CB', 'def', 0, -0.28), s('CB', 'def', 0, 0.28), s('RB', 'def', 0.06, 0.8),
    s('LM', 'mid', 0.52, -0.8), s('CM', 'mid', 0.38, -0.26), s('CM', 'mid', 0.38, 0.26), s('RM', 'mid', 0.52, 0.8),
    s('ST', 'att', 0.96, -0.24), s('ST', 'att', 1, 0.24)],
  '3-5-2': [GK, s('CB', 'def', 0.02, -0.5), s('CB', 'def', 0, 0), s('CB', 'def', 0.02, 0.5),
    s('LM', 'mid', 0.42, -0.9), s('CM', 'mid', 0.42, -0.34), s('CDM', 'mid', 0.28, 0), s('CM', 'mid', 0.42, 0.34), s('RM', 'mid', 0.42, 0.9),
    s('ST', 'att', 0.96, -0.24), s('ST', 'att', 1, 0.24)],
  '4-1-2-1-2': [GK, s('LB', 'def', 0.08, -0.84), s('CB', 'def', 0, -0.28), s('CB', 'def', 0, 0.28), s('RB', 'def', 0.08, 0.84),
    s('CDM', 'mid', 0.24, 0), s('CM', 'mid', 0.44, -0.44), s('CM', 'mid', 0.44, 0.44), s('CAM', 'att', 0.68, 0),
    s('ST', 'att', 1, -0.3), s('ST', 'att', 1, 0.3)],
  '4-1-4-1': [GK, s('LB', 'def', 0.05, -0.82), s('CB', 'def', 0, -0.28), s('CB', 'def', 0, 0.28), s('RB', 'def', 0.05, 0.82),
    s('CDM', 'mid', 0.24, 0), s('LM', 'mid', 0.56, -0.82), s('CM', 'mid', 0.5, -0.28), s('CM', 'mid', 0.5, 0.28), s('RM', 'mid', 0.56, 0.82),
    s('ST', 'att', 1, 0)],
  '5-3-2': [GK, s('LB', 'def', 0.12, -0.88), s('CB', 'def', 0.01, -0.44), s('CB', 'def', 0, 0), s('CB', 'def', 0.01, 0.44), s('RB', 'def', 0.12, 0.88),
    s('CM', 'mid', 0.42, -0.42), s('CDM', 'mid', 0.32, 0), s('CM', 'mid', 0.42, 0.42),
    s('ST', 'att', 0.96, -0.24), s('ST', 'att', 1, 0.24)],
  '3-4-3': [GK, s('CB', 'def', 0.02, -0.5), s('CB', 'def', 0, 0), s('CB', 'def', 0.02, 0.5),
    s('LM', 'mid', 0.42, -0.86), s('CM', 'mid', 0.36, -0.26), s('CM', 'mid', 0.36, 0.26), s('RM', 'mid', 0.42, 0.86),
    s('LW', 'att', 0.88, -0.66), s('ST', 'att', 1, 0), s('RW', 'att', 0.88, 0.66)],
};
export const FORMATION_NAMES = Object.keys(FORMATIONS);

/** How comfortable a player of position `have` is in a slot needing `want` (1 = natural). */
const FAMILY = {
  GK: { GK: 1 },
  CB: { CB: 1, CDM: 0.86, LB: 0.84, RB: 0.84 },
  LB: { LB: 1, RB: 0.9, LM: 0.9, CB: 0.84, LW: 0.82 },
  RB: { RB: 1, LB: 0.9, RM: 0.9, CB: 0.84, RW: 0.82 },
  CDM: { CDM: 1, CM: 0.95, CB: 0.88, CAM: 0.82 },
  CM: { CM: 1, CDM: 0.95, CAM: 0.95, LM: 0.86, RM: 0.86 },
  CAM: { CAM: 1, CM: 0.94, LW: 0.9, RW: 0.9, ST: 0.87 },
  LM: { LM: 1, LW: 0.97, RM: 0.94, RW: 0.9, CM: 0.86, LB: 0.84 },
  RM: { RM: 1, RW: 0.97, LM: 0.94, LW: 0.9, CM: 0.86, RB: 0.84 },
  LW: { LW: 1, LM: 0.97, RW: 0.95, RM: 0.92, ST: 0.9, CAM: 0.9 },
  RW: { RW: 1, RM: 0.97, LW: 0.95, LM: 0.92, ST: 0.9, CAM: 0.9 },
  ST: { ST: 1, CAM: 0.88, LW: 0.88, RW: 0.88 },
};
export const familiarity = (have, want, alt) => (alt && alt.includes(want) ? Math.max(0.96, FAMILY[have]?.[want] ?? 0) : FAMILY[have]?.[want] ?? (have === 'GK' || want === 'GK' ? 0.35 : 0.74));

/** Pick the best eleven for a formation, then a bench ordered by quality with a spare keeper first. */
export function pickLineup(players, formation) {
  const slots = FORMATIONS[formation];
  const used = new Set();
  const xi = new Array(slots.length);
  // Fill the most specialised slots first so a natural keeper or centre-back is never wasted.
  const order = slots.map((_, i) => i).sort((a, b) => scarcity(players, slots[b].pos) - scarcity(players, slots[a].pos));
  for (const i of order) {
    let best = null, bs = -1;
    for (const p of players) {
      if (used.has(p.id)) continue;
      const v = p.ovr * familiarity(p.pos, slots[i].pos, p.alt);
      if (v > bs) { bs = v; best = p; }
    }
    used.add(best.id); xi[i] = best;
  }
  const rest = players.filter(p => !used.has(p.id)).sort((a, b) => b.ovr - a.ovr);
  const gk = rest.find(p => p.pos === 'GK');
  const bench = [...(gk ? [gk] : []), ...rest.filter(p => p !== gk && p.pos !== 'GK').slice(0, 8)];
  return { xi, bench };
}
const scarcity = (players, pos) => 1 / (1 + players.filter(p => familiarity(p.pos, pos, p.alt) > 0.93).length);
