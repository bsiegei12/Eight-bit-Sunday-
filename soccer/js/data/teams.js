// teams.js - the fictional football database: 24 clubs in two divisions, 24 players each, generated from fixed
// seeds so every player keeps the same face, name and ratings between sessions.
import { RNG, clamp, hashString } from '../core/math.js';
import { NAME_POOLS } from './names.js';
import { makeAttributes, headline, overall } from './ratings.js';
export { overall };

// [id, name, short, tier, strength, formation, style, stadium, capacity, kits[home, away], mix of name pools]
// kit: [pattern, primary, secondary, shorts, socks, number colour]
const CLUBS = [
  ['har', 'Harbour City', 'HAR', 1, 85, '4-3-3', 'possession', 'Meridian Park', 61000, [['plain', '#0f6fd1', '#ffffff', '#ffffff', '#0f6fd1', '#ffffff'], ['sash', '#f4f1e8', '#e0483e', '#22252e', '#f4f1e8', '#22252e']], ['isles', 'gaul', 'iberia']],
  ['vul', 'Vulcan Athletic', 'VUL', 1, 84, '4-2-3-1', 'press', 'The Foundry', 54000, [['plain', '#c81e2c', '#ffffff', '#c81e2c', '#c81e2c', '#ffffff'], ['hoops', '#1c1f26', '#5a6070', '#1c1f26', '#1c1f26', '#ffffff']], ['isles', 'north', 'africa']],
  ['mar', 'Real Marisol', 'MAR', 1, 84, '4-3-3', 'possession', 'Estadio del Faro', 72000, [['plain', '#f7f7f4', '#d9a520', '#f7f7f4', '#f7f7f4', '#1d2a52'], ['plain', '#5a2a82', '#f0c23c', '#5a2a82', '#5a2a82', '#ffffff']], ['iberia', 'iberia', 'africa']],
  ['bor', 'Borealis FK', 'BOR', 1, 82, '4-1-4-1', 'balanced', 'Polar Arena', 43000, [['stripes', '#101820', '#19b3a6', '#101820', '#101820', '#ffffff'], ['plain', '#e9eef2', '#19b3a6', '#e9eef2', '#e9eef2', '#101820']], ['north', 'north', 'slav']],
  ['cas', 'Castellan United', 'CAS', 1, 81, '4-4-2', 'direct', 'Castle Road', 48000, [['halves', '#7a1631', '#8ec3ea', '#ffffff', '#7a1631', '#ffffff'], ['plain', '#f2d43a', '#1d2a52', '#1d2a52', '#f2d43a', '#1d2a52']], ['isles', 'isles', 'levant']],
  ['oly', 'Olympique Sauvelle', 'OLY', 1, 81, '3-4-3', 'press', 'Stade des Dunes', 52000, [['plain', '#f58220', '#101018', '#101018', '#f58220', '#101018'], ['plain', '#f5f5f5', '#f58220', '#f5f5f5', '#f5f5f5', '#101018']], ['gaul', 'gaul', 'africa', 'levant']],
  ['gru', 'Tannen Grunwald', 'GRU', 1, 80, '4-2-3-1', 'press', 'Tannenpark', 58000, [['hoops', '#0c7a43', '#ffffff', '#ffffff', '#0c7a43', '#101010'], ['plain', '#22252e', '#0c7a43', '#22252e', '#22252e', '#ffffff']], ['north', 'slav', 'africa']],
  ['tor', 'Torrente CF', 'TOR', 1, 79, '4-1-2-1-2', 'possession', 'Campo Alto', 39000, [['stripes', '#d6202f', '#ffffff', '#1d2a6b', '#d6202f', '#1d2a6b'], ['plain', '#1d2a6b', '#d6202f', '#1d2a6b', '#1d2a6b', '#ffffff']], ['iberia', 'iberia', 'gaul']],
  ['kin', 'Kingsferry Town', 'KIN', 1, 78, '4-4-2', 'direct', 'Ferry Lane', 31000, [['sleeves', '#6b1fb1', '#ffffff', '#ffffff', '#6b1fb1', '#ffffff'], ['plain', '#9fe870', '#1c1f26', '#1c1f26', '#9fe870', '#1c1f26']], ['isles', 'isles', 'africa']],
  ['aqu', 'Aquila Nera', 'AQU', 1, 80, '3-5-2', 'counter', 'Arena Nera', 47000, [['stripes', '#15161a', '#2456c9', '#15161a', '#15161a', '#ffffff'], ['plain', '#f4f4f4', '#2456c9', '#f4f4f4', '#f4f4f4', '#15161a']], ['iberia', 'slav', 'gaul']],
  ['sak', 'Sakura Dynamo', 'SAK', 1, 78, '4-2-3-1', 'possession', 'Hanami Dome', 36000, [['plain', '#f38fb0', '#1a2440', '#1a2440', '#f38fb0', '#1a2440'], ['sash', '#1a2440', '#f38fb0', '#1a2440', '#1a2440', '#ffffff']], ['east', 'east', 'iberia']],
  ['kan', 'Kanemba Stars', 'KAN', 1, 79, '4-3-3', 'counter', 'Sunrise Bowl', 45000, [['plain', '#f7c325', '#0c7a43', '#0c7a43', '#f7c325', '#0b4d2c'], ['plain', '#0b4d2c', '#f7c325', '#0b4d2c', '#0b4d2c', '#f7c325']], ['africa', 'africa', 'gaul']],
  ['ash', 'Ashbourne Rovers', 'ASH', 2, 74, '4-4-2', 'direct', 'Quarry Lane', 22000, [['quarters', '#1b4fa0', '#ffffff', '#ffffff', '#1b4fa0', '#101820'], ['plain', '#e0483e', '#ffffff', '#ffffff', '#e0483e', '#ffffff']], ['isles', 'isles', 'gaul']],
  ['dun', 'Dunmoor Athletic', 'DUN', 2, 73, '5-3-2', 'counter', 'Moor End', 19000, [['hoops', '#14633a', '#f4f1e8', '#f4f1e8', '#14633a', '#101820'], ['plain', '#f0c23c', '#14633a', '#14633a', '#f0c23c', '#14633a']], ['isles', 'north']],
  ['lys', 'Lysander', 'LYS', 2, 75, '4-3-3', 'possession', 'Orangerie', 26000, [['plain', '#7fc8ee', '#ffffff', '#ffffff', '#7fc8ee', '#12304a'], ['plain', '#12304a', '#7fc8ee', '#12304a', '#12304a', '#ffffff']], ['gaul', 'north', 'africa']],
  ['pet', 'Petrograd Wharf', 'PWH', 2, 74, '4-1-4-1', 'balanced', 'Dockside', 24000, [['plain', '#17375e', '#d8dde3', '#17375e', '#17375e', '#ffffff'], ['plain', '#d8dde3', '#17375e', '#d8dde3', '#d8dde3', '#17375e']], ['slav', 'slav', 'north']],
  ['zar', 'Zaragal SD', 'ZAR', 2, 73, '4-1-2-1-2', 'press', 'La Cantera', 21000, [['halves', '#1d1d1f', '#e0483e', '#1d1d1f', '#1d1d1f', '#ffffff'], ['plain', '#f4f1e8', '#1d1d1f', '#f4f1e8', '#f4f1e8', '#1d1d1f']], ['iberia', 'levant']],
  ['qas', 'Qasira Falcons', 'QAS', 2, 75, '4-2-3-1', 'counter', 'Oasis Stadium', 40000, [['plain', '#f4f4f0', '#0f8b7c', '#0f8b7c', '#f4f4f0', '#0f8b7c'], ['plain', '#0f8b7c', '#f4f4f0', '#f4f4f0', '#0f8b7c', '#ffffff']], ['levant', 'levant', 'iberia']],
  ['nov', 'Nova Lagoa', 'NOV', 2, 74, '4-3-3', 'possession', 'Praia Grande', 33000, [['stripes', '#0c8f4f', '#f7e04a', '#1d3f9b', '#ffffff', '#1d3f9b'], ['plain', '#1d3f9b', '#f7e04a', '#ffffff', '#1d3f9b', '#ffffff']], ['iberia', 'iberia', 'africa']],
  ['hel', 'Helvarg BK', 'HEL', 2, 72, '4-4-2', 'direct', 'Fjordbanen', 16000, [['plain', '#a3122b', '#f4f1e8', '#f4f1e8', '#a3122b', '#ffffff'], ['plain', '#f4f1e8', '#a3122b', '#a3122b', '#f4f1e8', '#a3122b']], ['north', 'north']],
  ['whi', 'Whitcombe Albion', 'WHI', 2, 72, '3-5-2', 'balanced', 'Chalk Down', 18000, [['plain', '#fafafa', '#22252e', '#22252e', '#fafafa', '#22252e'], ['stripes', '#e8772e', '#22252e', '#22252e', '#e8772e', '#ffffff']], ['isles', 'isles', 'east']],
  ['min', 'Minato Waves', 'MIN', 2, 73, '3-4-3', 'press', 'Bayfront', 25000, [['sash', '#2338c4', '#ffffff', '#2338c4', '#2338c4', '#ffffff'], ['plain', '#ffffff', '#2338c4', '#ffffff', '#ffffff', '#2338c4']], ['east', 'east', 'gaul']],
  ['cor', 'Corvino Calcio', 'COR', 2, 74, '5-3-2', 'counter', 'Stadio Olmo', 23000, [['plain', '#4a1d6e', '#e8d9b0', '#4a1d6e', '#4a1d6e', '#e8d9b0'], ['plain', '#e8d9b0', '#4a1d6e', '#e8d9b0', '#e8d9b0', '#4a1d6e']], ['iberia', 'gaul', 'slav']],
  ['red', 'Redfern Wanderers', 'RED', 2, 71, '4-2-3-1', 'balanced', 'Redfern Oval', 15000, [['sleeves', '#d2342b', '#1c1f26', '#1c1f26', '#d2342b', '#ffffff'], ['plain', '#8fd3c8', '#1c1f26', '#1c1f26', '#8fd3c8', '#1c1f26']], ['isles', 'levant', 'east']],
];

/** Kept for screens that want the old shape: headline numbers as an object. */
export const faceStats = p => Object.fromEntries(headline(p));
const STYLE_BY_POS = {
  GK: ['sweeper', 'cat', 'claimer'], CB: ['wall', 'reader', 'aerial', 'bruiser', 'slider'], LB: ['speedster', 'engine', 'crosser', 'slider'], RB: ['speedster', 'engine', 'crosser', 'slider'],
  CDM: ['wall', 'reader', 'engine', 'switcher'], CM: ['engine', 'playmaker', 'reader', 'velcro', 'switcher'], CAM: ['playmaker', 'trickster', 'finesse', 'velcro', 'deadball'],
  LM: ['speedster', 'crosser', 'engine'], RM: ['speedster', 'crosser', 'engine'], LW: ['speedster', 'trickster', 'finesse'], RW: ['speedster', 'trickster', 'finesse'],
  ST: ['poacher', 'targetman', 'cannon', 'speedster', 'finesse', 'aerial'],
};

const SQUAD = ['GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB', 'CDM', 'CDM', 'CM', 'CM', 'CM', 'CAM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'ST', 'ST', 'ST'];

export const SKIN = ['#f1c9a5', '#dfab82', '#c98e62', '#b0764b', '#96603a', '#7a4a2b', '#5c3620', '#432617'];
const HAIR = ['#17120f', '#17120f', '#2b1c12', '#3c2616', '#5a3a1e', '#8a5a2b', '#c49a55', '#a14a22'];

function makePlayer(rng, id, pos, target, pools, number, starter) {
  const pool = NAME_POOLS[rng.pick(pools)];
  const p = { id, first: rng.pick(pool.f), last: rng.pick(pool.l), nation: pool.n, pos, number };
  p.age = Math.round(clamp(rng.gauss(4.2) + (starter ? 26.5 : 23), 17, 37));
  p.foot = pos === 'LB' || pos === 'LM' ? (rng.chance(0.85) ? 'L' : 'R') : pos === 'LW' ? (rng.chance(0.4) ? 'L' : 'R') : rng.chance(0.2) ? 'L' : 'R';
  const baseH = { GK: 190, CB: 187, ST: 183, CDM: 183 }[pos] ?? 178;
  p.height = Math.round(clamp(baseH + rng.gauss(5), 165, 202));
  p.build = clamp(rng.gauss(0.32), -1, 1);
  p.styles = [rng.pick(STYLE_BY_POS[pos])]; p.alt = [];
  p.ovr = Math.round(clamp(target, 48, 94));
  Object.assign(p, makeAttributes({ seed: `original-${id}`, pos, ovr: p.ovr, age: p.age, height: p.height, styles: p.styles }));
  const growth = p.age < 29 ? Math.max(0, (28 - p.age) * 1.35 + rng.gauss(3)) : 0;
  p.potential = Math.round(clamp(p.ovr + growth, p.ovr, 95));
  p.look = {
    skin: clamp(rng.pick(pool.tones) + rng.int(-1, 1), 0, SKIN.length - 1),
    hair: rng.int(0, 7), hairColor: null, beard: rng.chance(0.38) ? rng.int(1, 3) : 0,
    boots: rng.pick(['#111111', '#f4f4f4', '#ff4d2e', '#22d3c5', '#ffd400', '#7c3aed', '#ff5fa2', '#1f6bff']),
    sleeves: rng.chance(0.22) ? 'long' : 'short',
  };
  p.look.hairColor = p.look.skin >= 5 ? HAIR[rng.int(0, 2)] : HAIR[rng.int(0, HAIR.length - 1)];
  return p;
}

const NUMBERS = { GK: [1, 13], CB: [4, 5, 15, 22], LB: [3, 23], RB: [2, 12], CDM: [6, 16], CM: [8, 14, 18], CAM: [10, 20], LM: [21], RM: [17], LW: [11], RW: [7], ST: [9, 19, 27] };

/** Third kit: whichever neutral strip is furthest from the club's other two shirts. */
function thirdKit(home, away) {
  const tone = k => kitTone({ pattern: k[0], a: k[1], b: k[2] });
  const far = c => Math.min(colorDistance(c.a, tone(home)), colorDistance(c.a, tone(away)));
  return [['#f5f5f2', '#1c1f26'], ['#16181d', '#f5f5f2'], ['#ffd21f', '#1c1f26'], ['#19b8a6', '#10201e'], ['#ff6a3d', '#1c1f26']]
    .map(([a, num]) => ({ pattern: 'plain', a, b: num, shorts: a, socks: a, num }))
    .sort((x, y) => far(y) - far(x))[0];
}

function buildClub(row) {
  const [id, name, short, tier, strength, formation, style, stadium, capacity, kits, pools] = row;
  const rng = new RNG(hashString('eleven-' + id));
  const seen = {}, names = new Set();
  const players = SQUAD.map((pos, i) => {
    const k = (seen[pos] = (seen[pos] ?? -1) + 1);
    const starter = k < ({ CB: 2, CM: 2, ST: 1 }[pos] ?? 1);
    const star = rng.chance(0.09) ? 5 : 0;
    const target = strength + (starter ? rng.gauss(2) + 0.5 + star : -5.5 - k * 0.8 + rng.gauss(2.5));
    let p; do { p = makePlayer(rng, `${id}-${i}`, pos, target, pools, NUMBERS[pos][k], starter); } while (names.has(p.last));
    names.add(p.last);
    return p;
  });
  const kit = k => ({ pattern: k[0], a: k[1], b: k[2], shorts: k[3], socks: k[4], num: k[5] });
  const top = [...players].sort((a, b) => b.ovr - a.ovr);
  const avg = f => { const l = top.filter(f).slice(0, 4); return Math.round(l.reduce((s, p) => s + p.ovr, 0) / l.length); };
  return {
    id, name, short, tier, strength, formation, style, stadium, capacity, players,
    kits: [kit(kits[0]), kit(kits[1]), thirdKit(kits[0], kits[1])],
    gkKits: [{ pattern: 'plain', a: '#c8e62e', b: '#1b1d22', shorts: '#c8e62e', socks: '#c8e62e', num: '#1b1d22' }, { pattern: 'plain', a: '#f0762b', b: '#1b1d22', shorts: '#f0762b', socks: '#f0762b', num: '#1b1d22' }],
    rating: { att: avg(p => 'ST LW RW CAM'.includes(p.pos)), mid: avg(p => ['CM', 'CDM', 'LM', 'RM'].includes(p.pos)), def: avg(p => ['CB', 'LB', 'RB', 'GK'].includes(p.pos)) },
    // Default tactics: every number is read by the team AI.
    tactics: { mentality: 0, ...({ possession: { press: 0.55, line: 0.6, width: 0.6, tempo: 0.35 }, press: { press: 0.9, line: 0.75, width: 0.55, tempo: 0.65 }, direct: { press: 0.45, line: 0.45, width: 0.65, tempo: 0.8 }, counter: { press: 0.3, line: 0.25, width: 0.5, tempo: 0.85 }, balanced: { press: 0.5, line: 0.5, width: 0.55, tempo: 0.55 } }[style]) },
  };
}

const rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export function colorDistance(a, b) { const x = rgb(a), y = rgb(b); return Math.hypot((x[0] - y[0]) * 0.8, x[1] - y[1], (x[2] - y[2]) * 0.7); }
/** Average shirt colour, allowing for two-colour patterns. */
export function kitTone(k) {
  const m = { stripes: 0.45, hoops: 0.45, halves: 0.5, quarters: 0.5, check: 0.5, diagonal: 0.5, fade: 0.45, thin: 0.28, sash: 0.2, sleeves: 0.25, band: 0.22, centre: 0.26, cross: 0.18, yoke: 0.25, pin: 0.07 }[k.pattern] || 0;
  const a = rgb(k.a), b = rgb(k.b);
  return '#' + a.map((v, i) => Math.round(v * (1 - m) + b[i] * m).toString(16).padStart(2, '0')).join('');
}
/** True when two kits would be hard to tell apart on the pitch. */
export const kitsClash = (a, b) => colorDistance(kitTone(a), kitTone(b)) < 95;

/** Kit index for the away side that stands out against the home side's shirt. */
export function bestAwayKit(home, homeKit, away) {
  const h = kitTone(home.kits[homeKit]);
  return [0, 1, 2].map(i => ({ i, d: colorDistance(h, kitTone(away.kits[i])) - i * 25 })).sort((a, b) => b.d - a.d).find((o, _, l) => o === l[0] || o.d > 140).i;
}

export const TEAMS = CLUBS.map(buildClub);
export const teamById = id => TEAMS.find(t => t.id === id);
