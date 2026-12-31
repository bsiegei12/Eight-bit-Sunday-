// teams.js - the fictional football database: 24 clubs in two divisions, 24 players each, generated from fixed
// seeds so every player keeps the same face, name and ratings between sessions.
import { RNG, clamp, hashString } from '../core/math.js';
import { NAME_POOLS } from './names.js';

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

export const ATTRS = ['acceleration', 'sprint', 'finishing', 'shotPower', 'longShots', 'shortPass', 'longPass', 'vision', 'crossing', 'curve',
  'dribbling', 'ballControl', 'agility', 'balance', 'tackling', 'marking', 'interceptions', 'heading', 'strength', 'stamina', 'jumping', 'aggression', 'composure', 'positioning',
  'gkDiving', 'gkHandling', 'gkReflexes', 'gkPositioning', 'gkKicking'];

// Offsets from a player's overall for each position, in ATTRS order (outfield attributes only).
const PROFILE = {
  //     acc spr fin pow lng shp lgp vis cro cur dri ctl agi bal tac mrk int hea str sta jum agg com pos
  CB: [-10, -8, -38, -18, -32, -8, -10, -18, -30, -30, -20, -10, -16, -12, 3, 3, 2, 2, 5, -4, 2, 3, -4, -28],
  LB: [3, 4, -26, -10, -18, -3, -5, -9, 1, -6, -4, -3, 1, 0, -1, -2, -1, -12, -6, 5, -4, -1, -5, -12],
  RB: [3, 4, -26, -10, -18, -3, -5, -9, 1, -6, -4, -3, 1, 0, -1, -2, -1, -12, -6, 5, -4, -1, -5, -12],
  CDM: [-7, -7, -20, -3, -8, 2, 1, -2, -14, -12, -7, 0, -6, -3, 2, 1, 3, -5, 2, 4, -3, 3, 1, -12],
  CM: [-5, -6, -11, -2, -3, 4, 3, 3, -5, -5, 0, 3, -1, 0, -8, -9, -5, -14, -5, 5, -9, -4, 2, -3],
  CAM: [0, -2, -3, -2, 0, 4, 1, 5, 0, 2, 4, 5, 4, 3, -28, -30, -22, -20, -13, -2, -14, -14, 3, 2],
  LM: [4, 4, -7, -2, -4, 1, -1, 0, 3, 1, 3, 3, 4, 3, -20, -22, -18, -20, -12, 3, -12, -10, -1, 0],
  RM: [4, 4, -7, -2, -4, 1, -1, 0, 3, 1, 3, 3, 4, 3, -20, -22, -18, -20, -12, 3, -12, -10, -1, 0],
  LW: [6, 6, -1, 0, -2, -1, -5, 0, 1, 2, 5, 4, 6, 3, -34, -36, -30, -22, -14, -1, -12, -16, 0, 2],
  RW: [6, 6, -1, 0, -2, -1, -5, 0, 1, 2, 5, 4, 6, 3, -34, -36, -30, -22, -14, -1, -12, -16, 0, 2],
  ST: [1, 2, 5, 3, 0, -7, -16, -6, -16, -4, 0, 2, 0, 0, -44, -44, -40, 0, 1, -2, 1, -10, 3, 6],
};
// Which attributes matter to the overall in each position.
const WEIGHTS = {
  GK: { gkDiving: 0.24, gkHandling: 0.2, gkReflexes: 0.28, gkPositioning: 0.2, gkKicking: 0.08 },
  CB: { tackling: 0.24, marking: 0.22, interceptions: 0.16, heading: 0.12, strength: 0.12, shortPass: 0.06, sprint: 0.05, composure: 0.03 },
  LB: { tackling: 0.18, marking: 0.12, interceptions: 0.12, sprint: 0.12, acceleration: 0.1, crossing: 0.12, stamina: 0.1, shortPass: 0.08, ballControl: 0.06 },
  CDM: { interceptions: 0.18, tackling: 0.18, marking: 0.1, shortPass: 0.17, longPass: 0.1, stamina: 0.09, strength: 0.06, ballControl: 0.1, vision: 0.02 },
  CM: { shortPass: 0.2, longPass: 0.13, vision: 0.14, ballControl: 0.15, dribbling: 0.08, stamina: 0.09, positioning: 0.06, longShots: 0.06, interceptions: 0.05, composure: 0.04 },
  CAM: { shortPass: 0.18, vision: 0.17, ballControl: 0.16, dribbling: 0.15, positioning: 0.09, finishing: 0.09, longShots: 0.07, agility: 0.05, composure: 0.04 },
  LM: { dribbling: 0.17, ballControl: 0.14, crossing: 0.13, shortPass: 0.13, acceleration: 0.09, sprint: 0.09, vision: 0.08, stamina: 0.07, finishing: 0.05, positioning: 0.05 },
  LW: { dribbling: 0.19, ballControl: 0.15, finishing: 0.12, positioning: 0.1, acceleration: 0.1, sprint: 0.1, crossing: 0.09, shortPass: 0.08, vision: 0.07 },
  ST: { finishing: 0.24, positioning: 0.16, shotPower: 0.1, heading: 0.1, ballControl: 0.11, dribbling: 0.08, strength: 0.06, sprint: 0.06, composure: 0.05, longShots: 0.04 },
};
WEIGHTS.RB = WEIGHTS.LB; WEIGHTS.RM = WEIGHTS.LM; WEIGHTS.RW = WEIGHTS.LW;

export function overall(p, pos = p.pos) {
  let s = 0; const w = WEIGHTS[pos];
  for (const k in w) s += p[k] * w[k];
  return Math.round(s);
}
/** The six headline numbers shown on player cards. */
export function faceStats(p) {
  const avg = (...k) => Math.round(k.reduce((a, x) => a + p[x], 0) / k.length);
  if (p.pos === 'GK') return { DIV: p.gkDiving, HAN: p.gkHandling, KIC: p.gkKicking, REF: p.gkReflexes, SPD: avg('sprint', 'acceleration'), POS: p.gkPositioning };
  return { PAC: avg('acceleration', 'sprint'), SHO: avg('finishing', 'shotPower', 'longShots'), PAS: avg('shortPass', 'longPass', 'vision', 'crossing'), DRI: avg('dribbling', 'ballControl', 'agility'), DEF: avg('tackling', 'marking', 'interceptions'), PHY: avg('strength', 'stamina', 'jumping', 'aggression') };
}

// Individual playing styles. Each has a real effect in the simulation (see player.js, kicks.js and playerai.js).
export const STYLES = {
  speedster: 'Speedster: quicker over the first ten metres.',
  playmaker: 'Playmaker: tighter through balls and wider vision.',
  poacher: 'Poacher: sharper first-time finishing in the box.',
  targetman: 'Target man: wins headers and holds the ball up.',
  finesse: 'Curler: bends finesse shots further.',
  cannon: 'Cannon: hits power shots harder.',
  wall: 'Ball winner: longer reach in the tackle.',
  reader: 'Reader: steps in front of passes earlier.',
  engine: 'Engine: tires slowly.',
  trickster: 'Trickster: skill moves fool defenders for longer.',
  crosser: 'Whipped crosser: more accurate deliveries.',
  sweeper: 'Sweeper keeper: starts higher and rushes out early.',
  cat: 'Shot stopper: reacts faster at close range.',
};
const STYLE_BY_POS = {
  GK: ['sweeper', 'cat'], CB: ['wall', 'reader', 'targetman'], LB: ['speedster', 'engine', 'crosser'], RB: ['speedster', 'engine', 'crosser'],
  CDM: ['wall', 'reader', 'engine'], CM: ['engine', 'playmaker', 'reader'], CAM: ['playmaker', 'trickster', 'finesse'],
  LM: ['speedster', 'crosser', 'engine'], RM: ['speedster', 'crosser', 'engine'], LW: ['speedster', 'trickster', 'finesse'], RW: ['speedster', 'trickster', 'finesse'],
  ST: ['poacher', 'targetman', 'cannon', 'speedster', 'finesse'],
};

const SQUAD = ['GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB', 'CDM', 'CDM', 'CM', 'CM', 'CM', 'CAM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'ST', 'ST', 'ST'];

export const SKIN = ['#f1c9a5', '#dfab82', '#c98e62', '#b0764b', '#96603a', '#7a4a2b', '#5c3620', '#432617'];
const HAIR = ['#17120f', '#17120f', '#2b1c12', '#3c2616', '#5a3a1e', '#8a5a2b', '#c49a55', '#a14a22'];

function makePlayer(rng, id, pos, target, pools, number, starter) {
  const pool = NAME_POOLS[rng.pick(pools)];
  const p = { id, first: rng.pick(pool.f), last: rng.pick(pool.l), nation: pool.n, pos, number };
  p.age = Math.round(clamp(rng.gauss(4.2) + (starter ? 26.5 : 23), 17, 37));
  p.foot = pos === 'LB' || pos === 'LM' ? (rng.chance(0.85) ? 'L' : 'R') : pos === 'LW' ? (rng.chance(0.4) ? 'L' : 'R') : rng.chance(0.2) ? 'L' : 'R';
  p.weakFoot = clamp(Math.round(2.8 + rng.gauss(0.9)), 1, 5);
  p.skill = clamp(Math.round((pos === 'GK' ? 1 : 'CB LB RB CDM'.includes(pos) ? 2.2 : 3.3) + rng.gauss(0.7)), 1, 5);
  const baseH = { GK: 190, CB: 187, ST: 183, CDM: 183 }[pos] ?? 178;
  p.height = Math.round(clamp(baseH + rng.gauss(5), 165, 202));
  p.build = clamp(rng.gauss(0.32), -1, 1);
  const outfield = PROFILE[pos] || PROFILE.CB;
  const gk = pos === 'GK';
  ATTRS.forEach((a, i) => {
    let v;
    if (i >= 24) v = gk ? target + rng.gauss(3) + (a === 'gkKicking' ? -4 : 0) : rng.range(6, 15);
    else if (gk) v = [48, 50, 14, 45, 14, target - 26, target - 24, target - 28, 14, 16, 18, target - 34, 52, 50, 18, 18, 26, 18, target - 12, 40, 68, 32, target - 10, 14][i] + rng.gauss(4);
    else v = target + outfield[i] + rng.gauss(4.2);
    p[a] = v;
  });
  // Body shape matters: tall players head and hold better, small players turn better.
  if (!gk) {
    const tall = (p.height - 181) / 10;
    p.heading += tall * 5; p.strength += tall * 3 + p.build * 5; p.jumping += tall * 2;
    p.agility -= tall * 5; p.balance -= tall * 6; p.acceleration -= tall * 2;
  }
  p.style = rng.pick(STYLE_BY_POS[pos]);
  const boost = { speedster: ['acceleration', 'sprint'], playmaker: ['vision', 'longPass'], poacher: ['finishing', 'positioning'], targetman: ['heading', 'strength'], finesse: ['curve', 'longShots'], cannon: ['shotPower', 'longShots'], wall: ['tackling', 'aggression'], reader: ['interceptions', 'marking'], engine: ['stamina'], trickster: ['dribbling', 'agility'], crosser: ['crossing', 'curve'], sweeper: ['gkPositioning', 'gkKicking'], cat: ['gkReflexes', 'gkDiving'] }[p.style];
  for (const b of boost) p[b] += 4;
  // Pull the attributes that matter so the overall lands on the intended level, keeping the player's own shape.
  const shift = target - overall(p);
  for (const a of ATTRS) if (gk ? a.startsWith('gk') : !a.startsWith('gk')) p[a] += shift;
  for (const a of ATTRS) p[a] = Math.round(clamp(p[a], 5, 97));
  p.ovr = overall(p);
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
  const m = { stripes: 0.45, hoops: 0.45, halves: 0.5, quarters: 0.5, sash: 0.2, sleeves: 0.25, plain: 0 }[k.pattern];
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
