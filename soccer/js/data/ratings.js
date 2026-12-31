// ratings.js - the attribute model. Every attribute is on the same 1-99 scale. A player's overall is the weighted
// average of the attributes that matter in his position, so changing an attribute changes the overall, and nothing else.
import { clamp, lerp, RNG, hashString } from '../core/math.js';

export const GROUPS = [
  { id: 'technical', name: 'Technical', attrs: ['finishing', 'shotPower', 'longShots', 'volleys', 'penalties', 'freeKicks', 'shortPass', 'longPass', 'vision', 'crossing', 'curve', 'dribbling', 'ballControl', 'firstTouch', 'weakFoot', 'skill'] },
  { id: 'physical', name: 'Physical', attrs: ['acceleration', 'sprint', 'agility', 'balance', 'stamina', 'strength', 'jumping', 'reactions', 'aggression'] },
  { id: 'mental', name: 'Mental', attrs: ['positioning', 'composure'] },
  { id: 'defensive', name: 'Defensive', attrs: ['defAwareness', 'marking', 'standTackle', 'slideTackle', 'interceptions', 'heading'] },
  { id: 'goalkeeping', name: 'Goalkeeping', attrs: ['gkDiving', 'gkHandling', 'gkReflexes', 'gkPositioning', 'gkKicking'] },
];
export const ATTR_NAMES = {
  finishing: 'Finishing', shotPower: 'Shot power', longShots: 'Long shots', volleys: 'Volleys', penalties: 'Penalties', freeKicks: 'Free kicks',
  shortPass: 'Short passing', longPass: 'Long passing', vision: 'Vision', crossing: 'Crossing', curve: 'Curve', dribbling: 'Dribbling', ballControl: 'Ball control', firstTouch: 'First touch',
  weakFoot: 'Weak foot', skill: 'Skill ability', acceleration: 'Acceleration', sprint: 'Sprint speed', agility: 'Agility', balance: 'Balance', stamina: 'Stamina', strength: 'Strength',
  jumping: 'Jumping', reactions: 'Reactions', aggression: 'Aggression', positioning: 'Attacking position', composure: 'Composure', defAwareness: 'Defensive awareness', marking: 'Marking',
  standTackle: 'Standing tackle', slideTackle: 'Sliding tackle', interceptions: 'Interceptions', heading: 'Heading accuracy',
  gkDiving: 'Diving', gkHandling: 'Handling', gkReflexes: 'Reflexes', gkPositioning: 'Positioning', gkKicking: 'Kicking',
};
export const ATTRS = GROUPS.flatMap(g => g.attrs);
export const GK_ATTRS = GROUPS[4].attrs;

/** How much each attribute counts toward the overall in each position. Each row adds up to 1. */
export const WEIGHTS = {
  ST: { finishing: 0.18, positioning: 0.13, heading: 0.1, shotPower: 0.1, reactions: 0.08, dribbling: 0.07, ballControl: 0.07, firstTouch: 0.04, sprint: 0.05, acceleration: 0.04, strength: 0.05, longShots: 0.03, volleys: 0.03, shortPass: 0.03 },
  LW: { dribbling: 0.16, crossing: 0.09, ballControl: 0.11, acceleration: 0.08, sprint: 0.07, finishing: 0.1, positioning: 0.09, shortPass: 0.08, vision: 0.06, reactions: 0.06, agility: 0.04, longShots: 0.03, firstTouch: 0.03 },
  LM: { crossing: 0.12, dribbling: 0.14, ballControl: 0.12, shortPass: 0.11, sprint: 0.07, acceleration: 0.07, stamina: 0.06, reactions: 0.07, positioning: 0.07, vision: 0.07, finishing: 0.06, longPass: 0.04 },
  CAM: { shortPass: 0.16, vision: 0.15, ballControl: 0.14, dribbling: 0.13, positioning: 0.08, reactions: 0.07, longShots: 0.06, finishing: 0.07, agility: 0.03, acceleration: 0.04, firstTouch: 0.04, sprint: 0.03 },
  CM: { shortPass: 0.17, longPass: 0.13, vision: 0.13, ballControl: 0.13, dribbling: 0.07, reactions: 0.08, interceptions: 0.05, positioning: 0.05, standTackle: 0.05, stamina: 0.06, longShots: 0.04, defAwareness: 0.04 },
  CDM: { interceptions: 0.14, defAwareness: 0.1, marking: 0.04, standTackle: 0.13, slideTackle: 0.05, shortPass: 0.14, longPass: 0.1, ballControl: 0.09, reactions: 0.07, stamina: 0.06, strength: 0.04, aggression: 0.04 },
  CB: { defAwareness: 0.13, marking: 0.07, standTackle: 0.17, slideTackle: 0.1, interceptions: 0.13, heading: 0.1, strength: 0.1, aggression: 0.06, reactions: 0.05, shortPass: 0.05, jumping: 0.02, ballControl: 0.02 },
  LB: { standTackle: 0.12, slideTackle: 0.12, interceptions: 0.12, defAwareness: 0.08, marking: 0.03, crossing: 0.1, stamina: 0.08, reactions: 0.08, sprint: 0.08, acceleration: 0.05, shortPass: 0.07, ballControl: 0.07 },
  GK: { gkDiving: 0.2, gkHandling: 0.2, gkPositioning: 0.22, gkReflexes: 0.23, gkKicking: 0.05, reactions: 0.1 },
};
WEIGHTS.RW = WEIGHTS.LW; WEIGHTS.RM = WEIGHTS.LM; WEIGHTS.RB = WEIGHTS.LB;
export const POSITIONS = ['GK', 'RB', 'CB', 'LB', 'CDM', 'CM', 'RM', 'LM', 'CAM', 'RW', 'LW', 'ST'];
export const POSITION_NAMES = { GK: 'Goalkeeper', RB: 'Right-back', CB: 'Centre-back', LB: 'Left-back', CDM: 'Defensive midfielder', CM: 'Central midfielder', RM: 'Right midfielder', LM: 'Left midfielder', CAM: 'Attacking midfielder', RW: 'Right winger', LW: 'Left winger', ST: 'Striker' };
export const lineOf = pos => (pos === 'GK' ? 'gk' : ['RB', 'CB', 'LB'].includes(pos) ? 'def' : ['CDM', 'CM', 'RM', 'LM', 'CAM'].includes(pos) ? 'mid' : 'att');

export function overall(d, pos = d.pos) {
  const w = WEIGHTS[pos]; let s = 0;
  for (const k in w) s += w[k] * d[k];
  return clamp(Math.round(s), 1, 99);
}

/** Six headline numbers for cards. */
export function headline(d) {
  const avg = (...a) => Math.round(a.reduce((s, k) => s + d[k], 0) / a.length);
  if (d.pos === 'GK') return [['DIV', d.gkDiving], ['HAN', d.gkHandling], ['KIC', d.gkKicking], ['REF', d.gkReflexes], ['SPD', avg('sprint', 'acceleration')], ['POS', d.gkPositioning]];
  return [['PAC', avg('sprint', 'acceleration')], ['SHO', avg('finishing', 'shotPower', 'longShots', 'finishing')], ['PAS', avg('shortPass', 'longPass', 'vision', 'crossing')], ['DRI', avg('dribbling', 'ballControl', 'firstTouch', 'agility')], ['DEF', avg('defAwareness', 'standTackle', 'interceptions', 'marking')], ['PHY', avg('strength', 'stamina', 'jumping', 'aggression')]];
}

// ---------------------------------------------------------------- what kind of player he is

/** Difference from the player's level for each attribute, by position. */
const SHAPE = {
  ST: { finishing: 4, positioning: 4, shotPower: 3, heading: 1, volleys: 1, penalties: 0, longShots: -3, reactions: 1, composure: 1, dribbling: -1, ballControl: 0, firstTouch: 0, shortPass: -6, vision: -7, longPass: -16, crossing: -14, curve: -8, freeKicks: -14, sprint: 2, acceleration: 2, agility: -1, balance: -3, stamina: -4, strength: 0, jumping: 0, aggression: -14, defAwareness: -42, marking: -42, standTackle: -44, slideTackle: -47, interceptions: -42 },
  LW: { dribbling: 4, crossing: -1, ballControl: 2, firstTouch: 2, acceleration: 6, sprint: 5, agility: 5, balance: 1, finishing: -4, positioning: 0, shortPass: -2, vision: -2, longPass: -10, curve: -1, longShots: -5, shotPower: -4, volleys: -9, penalties: -9, freeKicks: -9, reactions: -2, composure: -3, stamina: -3, strength: -14, jumping: -13, heading: -24, aggression: -24, defAwareness: -36, marking: -37, standTackle: -36, slideTackle: -39, interceptions: -38 },
  LM: { dribbling: 2, crossing: 2, ballControl: 2, firstTouch: 1, acceleration: 4, sprint: 4, agility: 3, balance: 1, finishing: -7, positioning: -2, shortPass: 0, vision: -1, longPass: -5, curve: -2, longShots: -6, shotPower: -5, volleys: -11, penalties: -10, freeKicks: -9, reactions: -2, composure: -3, stamina: 3, strength: -11, jumping: -11, heading: -20, aggression: -14, defAwareness: -21, marking: -23, standTackle: -19, slideTackle: -22, interceptions: -21 },
  CAM: { shortPass: 3, vision: 4, ballControl: 3, firstTouch: 4, dribbling: 2, positioning: -1, reactions: -1, longShots: -2, finishing: -5, agility: 1, acceleration: -3, sprint: -5, balance: 1, longPass: -2, crossing: -5, curve: -1, freeKicks: -4, shotPower: -4, volleys: -8, penalties: -7, composure: 1, stamina: -4, strength: -15, jumping: -16, heading: -25, aggression: -21, defAwareness: -30, marking: -32, standTackle: -29, slideTackle: -33, interceptions: -28 },
  CM: { shortPass: 4, longPass: 2, vision: 2, ballControl: 2, firstTouch: 2, dribbling: -2, reactions: 0, interceptions: -5, positioning: -6, standTackle: -5, stamina: 4, longShots: -5, defAwareness: -8, marking: -10, slideTackle: -10, finishing: -13, shotPower: -4, volleys: -17, penalties: -15, freeKicks: -10, crossing: -10, curve: -8, composure: 1, acceleration: -7, sprint: -8, agility: -4, balance: -2, strength: -5, jumping: -8, heading: -15, aggression: -5 },
  CDM: { interceptions: 3, defAwareness: 2, marking: 0, standTackle: 3, slideTackle: -2, shortPass: 1, longPass: -1, ballControl: -2, firstTouch: -2, reactions: -1, stamina: 2, strength: 1, aggression: 2, vision: -6, dribbling: -9, positioning: -18, finishing: -25, longShots: -13, shotPower: -7, volleys: -26, penalties: -22, freeKicks: -20, crossing: -18, curve: -18, composure: 0, acceleration: -13, sprint: -12, agility: -12, balance: -8, jumping: -3, heading: -7 },
  CB: { defAwareness: 2, marking: 2, standTackle: 3, slideTackle: 0, interceptions: 1, heading: 2, strength: 4, aggression: 0, reactions: -4, shortPass: -10, jumping: 0, ballControl: -15, firstTouch: -15, longPass: -14, vision: -25, dribbling: -24, composure: -4, positioning: -42, finishing: -46, longShots: -40, shotPower: -22, volleys: -44, penalties: -36, freeKicks: -38, crossing: -34, curve: -38, acceleration: -15, sprint: -11, agility: -21, balance: -21, stamina: -8 },
  LB: { standTackle: 0, slideTackle: 0, interceptions: 0, defAwareness: -1, marking: -2, crossing: -1, stamina: 4, reactions: -2, sprint: 5, acceleration: 4, shortPass: -2, ballControl: -2, firstTouch: -3, dribbling: -4, agility: -1, balance: -2, longPass: -8, vision: -10, composure: -4, positioning: -14, finishing: -30, longShots: -20, shotPower: -10, volleys: -32, penalties: -28, freeKicks: -20, curve: -10, strength: -8, jumping: -7, heading: -13, aggression: -3 },
  GK: { gkDiving: 1, gkHandling: -1, gkReflexes: 2, gkPositioning: 0, gkKicking: -5, reactions: -1 },
};
SHAPE.RW = SHAPE.LW; SHAPE.RM = SHAPE.LM; SHAPE.RB = SHAPE.LB;

/** Play styles. Each one does something specific in the match engine; `suits` is where it is commonly found. */
export const STYLES = {
  poacher: { name: 'Poacher', desc: 'More accurate with first-time finishes.', suits: ['ST'], tilt: { finishing: 3, positioning: 3, dribbling: -3, longShots: -4 } },
  finesse: { name: 'Finesse Shot', desc: 'Extra bend on placed shots.', suits: ['LW', 'RW', 'CAM', 'ST'], tilt: { curve: 6, longShots: 3, finishing: 1, shotPower: -1 } },
  cannon: { name: 'Power Shot', desc: 'Hits the ball harder than anyone.', suits: ['ST', 'CM', 'CAM', 'CDM'], tilt: { shotPower: 6, longShots: 5 } },
  targetman: { name: 'Target Man', desc: 'Wins more headers and holds defenders off.', suits: ['ST'], tilt: { heading: 7, strength: 8, jumping: 5, acceleration: -8, sprint: -6, agility: -8, dribbling: -5 } },
  speedster: { name: 'Quick Step', desc: 'Explodes away over the first few metres.', suits: ['LW', 'RW', 'ST', 'LB', 'RB', 'LM', 'RM'], tilt: { sprint: 7, acceleration: 7, longPass: -3, strength: -2 } },
  trickster: { name: 'Trickster', desc: 'Skill moves fool defenders more often.', suits: ['LW', 'RW', 'CAM', 'LM', 'RM'], tilt: { dribbling: 4, agility: 4, skill: 12, balance: 3, strength: -4 } },
  velcro: { name: 'Close Control', desc: 'The ball stays closer under pressure.', suits: ['CAM', 'CM', 'LW', 'RW'], tilt: { ballControl: 4, firstTouch: 5, balance: 4, sprint: -3 } },
  playmaker: { name: 'Incisive Pass', desc: 'Sharper through balls.', suits: ['CAM', 'CM', 'CDM'], tilt: { vision: 6, shortPass: 3, longPass: 2, sprint: -4, strength: -3 } },
  switcher: { name: 'Long Ball Pass', desc: 'Long passes land where they are meant to.', suits: ['CM', 'CDM', 'CB'], tilt: { longPass: 7, vision: 3, acceleration: -3 } },
  crosser: { name: 'Whipped Pass', desc: 'More dangerous crosses.', suits: ['LB', 'RB', 'LM', 'RM', 'LW', 'RW'], tilt: { crossing: 7, curve: 4, finishing: -3 } },
  deadball: { name: 'Dead Ball', desc: 'More accurate from free kicks and corners.', suits: ['CM', 'CAM', 'LW', 'RW', 'LB'], tilt: { freeKicks: 11, curve: 5, penalties: 4 } },
  engine: { name: 'Relentless', desc: 'Tires more slowly and recovers sooner.', suits: ['CM', 'CDM', 'LB', 'RB', 'LM', 'RM'], tilt: { stamina: 7, aggression: 3, vision: -2 } },
  reader: { name: 'Intercept', desc: 'Reads passes earlier and reaches further for them.', suits: ['CDM', 'CB', 'LB', 'RB', 'CM'], tilt: { interceptions: 5, defAwareness: 3, reactions: 2, sprint: -2 } },
  wall: { name: 'Anticipate', desc: 'Longer reach in standing tackles.', suits: ['CB', 'CDM'], tilt: { standTackle: 4, strength: 4, marking: 2, acceleration: -4 } },
  slider: { name: 'Slide Tackle', desc: 'Slides win the ball cleanly more often.', suits: ['CB', 'LB', 'RB', 'CDM'], tilt: { slideTackle: 6, aggression: 4 } },
  bruiser: { name: 'Bruiser', desc: 'Wins shoulder-to-shoulder battles.', suits: ['CB', 'CDM', 'ST'], tilt: { strength: 8, aggression: 6, agility: -6, balance: -3 } },
  aerial: { name: 'Aerial', desc: 'Jumps higher and heads with more power.', suits: ['CB', 'ST'], tilt: { jumping: 7, heading: 5, agility: -3 } },
  cat: { name: 'Far Reach', desc: 'Reacts faster to shots from close in.', suits: ['GK'], tilt: { gkReflexes: 3, gkDiving: 2, gkHandling: -2 } },
  sweeper: { name: 'Rush Out', desc: 'Comes further off the line to sweep up.', suits: ['GK'], tilt: { gkPositioning: 1, gkKicking: 7, sprint: 5, acceleration: 5 } },
  claimer: { name: 'Cross Claimer', desc: 'Comes for more crosses and holds them.', suits: ['GK'], tilt: { gkHandling: 4, jumping: 7, gkReflexes: -2 } },
};

/**
 * Build a full set of attributes around a level, reproducibly from the seed.
 * known: attributes that are fixed because a source or an editor gave them. bias: what training has pushed, on top of the usual shape.
 */
export function makeAttributes({ seed, pos, ovr, age = 26, height = 180, styles = [], known = {}, bias = null }) {
  const r = new RNG(typeof seed === 'string' ? hashString(seed) : seed), gk = pos === 'GK', d = { pos }, sh = SHAPE[pos];
  for (const k of ATTRS) {
    let v;
    if (GK_ATTRS.includes(k)) v = gk ? ovr + (sh[k] ?? 0) + r.gauss(2.4) : 8 + r.next() * 8;
    else if (gk && sh[k] === undefined) v = k === 'strength' || k === 'jumping' ? 60 + r.gauss(6) + (ovr - 70) * 0.3 : k === 'composure' ? ovr - 12 + r.gauss(6) : k === 'sprint' || k === 'acceleration' || k === 'agility' ? 46 + r.gauss(6) + (ovr - 65) * 0.3 : k === 'shortPass' || k === 'longPass' || k === 'vision' ? 36 + r.gauss(7) + (ovr - 65) * 0.5 : 14 + r.next() * 14;
    else if (k === 'weakFoot') v = 55 + r.gauss(13) + (ovr - 70) * 0.35;
    else if (k === 'skill') v = { GK: 25, CB: 40, LB: 54, CDM: 52, CM: 60, LM: 68, CAM: 72, LW: 74, ST: 62 }[{ RB: 'LB', RM: 'LM', RW: 'LW' }[pos] || pos] + r.gauss(8) + (ovr - 72) * 0.7;
    else v = ovr + (sh[k] ?? -10) * lerp(1.1, 0.9, clamp((ovr - 55) / 35, 0, 1)) + r.gauss(3.4);
    d[k] = v;
  }
  if (!gk) {
    const t = (height - (pos === 'CB' || pos === 'ST' ? 186 : pos === 'CDM' ? 184 : 179)) / 7;     // tall: stronger and better in the air, less nimble
    d.heading += t * 3; d.strength += t * 3.4; d.jumping += t * 1; d.agility -= t * 3; d.balance -= t * 3.6; d.acceleration -= t * 1.2;
  }
  // Pace goes first with age; reading of the game keeps growing.
  const old = Math.max(0, age - 29), young = Math.max(0, 23 - age);
  if (!gk) { d.sprint -= old * 1.6; d.acceleration -= old * 1.7; d.agility -= old * 0.9; d.stamina -= old * 1.1 + young * 0.6; d.composure += old * 0.4 - young * 0.8; d.reactions += old * 0.2 - young * 0.5; d.strength -= young * 1.1; d.vision += old * 0.4 - young * 0.4; }
  for (const s of styles) for (const [k, v] of Object.entries(STYLES[s]?.tilt || {})) d[k] += v;
  if (bias) for (const k in bias) d[k] += bias[k];
  Object.assign(d, known);
  // Shift the free attributes that count until the overall comes out at the level asked for.
  const w = WEIGHTS[pos], free = Object.keys(w).filter(k => !(k in known));
  for (let i = 0; i < 6; i++) {
    let s = 0, fw = 0; for (const k in w) { s += w[k] * d[k]; } for (const k of free) fw += w[k];
    const miss = ovr + 0.02 - s; if (Math.abs(miss) < 0.06 || !fw) break;
    for (const k of free) d[k] = clamp(d[k] + miss / fw, 12, 99);
  }
  for (const k of ATTRS) d[k] = clamp(Math.round(d[k]), 1, 99);
  delete d.pos;
  return d;
}

/** Fill in anything a record lacks, from what it has. Used for the original clubs, created players and old saves. */
export function complete(d) {
  const has = k => typeof d[k] === 'number', put = (k, v) => { if (!has(k)) d[k] = clamp(Math.round(v), 1, 99); };
  if (d.weakFoot <= 5) d.weakFoot = 14 + d.weakFoot * 16;
  if (d.skill <= 5) d.skill = 14 + d.skill * 16;
  const base = d.ovr ?? 65;
  put('ballControl', base); put('finishing', base - 10); put('composure', base); put('shotPower', base - 5); put('curve', base - 10);
  put('volleys', d.finishing * 0.6 + d.ballControl * 0.35); put('penalties', d.finishing * 0.55 + d.composure * 0.42); put('freeKicks', d.curve * 0.6 + d.shotPower * 0.32);
  put('firstTouch', d.ballControl + 1); put('reactions', d.composure * 0.4 + base * 0.6); put('marking', base - 20); put('defAwareness', d.marking);
  put('standTackle', (d.tackling ?? base - 20) + 1); put('slideTackle', (d.tackling ?? base - 20) - 2);
  for (const k of ATTRS) put(k, base - 15);
  d.styles ||= d.style ? [d.style] : [];
  d.alt ||= [];
  return d;
}

/** A plain sentence about how a rating should be read. */
export const levelWord = v => (v >= 88 ? 'World class' : v >= 82 ? 'Elite' : v >= 76 ? 'Very good' : v >= 70 ? 'Good' : v >= 64 ? 'Solid' : v >= 57 ? 'Modest' : 'Developing');
