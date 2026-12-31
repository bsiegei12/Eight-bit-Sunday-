// people.js - turns the short records of the database into full players, and makes up new ones where the world needs them
// (youth intakes, places in a squad no source covers). Made-up players always carry `gen`, so a screen can say so.
import { RNG, clamp, hashString } from '../core/math.js';
import { makeAttributes, STYLES } from './ratings.js';
import { ageOn } from '../season/cal.js';

export const pools = {};
/** Generic looks per country group: digit = skin tone, letter = hair type (s straight, m mixed, c coiled, e east). Only used when nobody described the player. */
const LOOKS = { eng: '1s1s2s2s2s1s5m6c7c7c', irl: '0s1s1s2s1s6c', fra: '1s2s2s3m4m6c6c7c7c8c', esp: '2s2s2s3s3s2s6c', ger: '1s1s2s1s2s3m6c7c', ita: '2s2s2s3s2s6c', ned: '1s1s1s2s4m6c7c7c', bel: '1s1s2s2s4m6c7c', sui: '1s1s2s2s3s6c7c', nor: '0s1s1s1s1s1s6c', pol: '1s1s1s1s2s', cze: '1s1s1s1s2s', hun: '1s1s2s2s', srb: '1s2s2s2s', cro: '1s2s2s2s', ukr: '1s1s1s2s', tur: '2s2s3s3s', gre: '2s2s3s', rou: '1s2s2s3s', alb: '1s2s2s', geo: '2s2s3s', isr: '2s2s3s3m6c', por: '2s2s2s3s5m6c7c', bra: '2s2s3s3m4m5m5m6c6c7c', arg: '2s2s2s3s3s', lat: '3s3s4m4m5m6c7c7c', mex: '3s3s3s4s2s', usa: '1s1s2s2s3s6c7c', car: '6c7c7c8c5m', hai: '7c8c8c6c', arb: '3s3s3s4m4m2s', wfr: '7c8c8c9c7c', nga: '7c8c8c9c', gha: '7c8c8c9c', cgo: '7c8c8c9c', rsa: '6c7c7c8c', eaf: '7c8c8c9c', jpn: '1e2e2e', kor: '1e1e2e', irn: '2s3s3s', uzb: '2s2e3e', chn: '1e2e2e', idn: '3e4e3e' };
const KIND = { s: 'straight', m: 'mixed', c: 'coiled', e: 'east' };
export function genericLook(p, pool) { const l = LOOKS[pool] || LOOKS.eng, i = hashString('tone-' + p.id) % (l.length / 2); return { tone: +l[i * 2], kind: KIND[l[i * 2 + 1]] }; }

const BY_POS = { GK: ['sweeper', 'cat', 'claimer'], CB: ['wall', 'reader', 'aerial', 'bruiser', 'slider'], LB: ['speedster', 'engine', 'crosser', 'slider'], CDM: ['wall', 'reader', 'engine', 'switcher'], CM: ['engine', 'playmaker', 'reader', 'velcro', 'switcher'], CAM: ['playmaker', 'trickster', 'finesse', 'velcro', 'deadball'], LM: ['speedster', 'crosser', 'engine'], LW: ['speedster', 'trickster', 'finesse'], ST: ['poacher', 'targetman', 'cannon', 'speedster', 'finesse', 'aerial'] };
const side = { RB: 'LB', RM: 'LM', RW: 'LW' };
export const stylesFor = (id, pos) => { const l = BY_POS[side[pos] || pos]; return [l[hashString('style-' + id) % l.length]]; };
const HEIGHT = { GK: 190, CB: 187, ST: 183, CDM: 183, CM: 180, LB: 179, RB: 180, CAM: 178, LM: 177, RM: 177, LW: 177, RW: 177 };

/** Attributes of a player at a given level and age. Attributes from a source or an editor keep their shape as the player develops. */
export function attributesOf(p, ovr = p.ovr, age = p.age) {
  if (p.tag === 'user') { const key = 'u' + (p.rev || 0) + '|' + p.pos; if (p._ak !== key) { const a = {}; for (const k in p.known) a[k] = clamp(Math.floor(p.known[k]), 1, 99); keep(p, key, a); } return p._a; }          // a created player's attributes are his own, one by one
  const key = Math.round(ovr) + '|' + Math.floor(age) + '|' + p.pos + '|' + (p.edit ? JSON.stringify(p.edit) : '') + (p.shape ? JSON.stringify(p.shape) : ''); if (p._ak === key) return p._a; const by = Math.round(ovr) - Math.round(p.ovr0 ?? p.ovr), known = {};
  for (const [k, v] of Object.entries(p.known || {})) known[k] = clamp(Math.round(v + by * 0.9 - (by < 0 && (k === 'sprint' || k === 'acceleration') ? 2 : 0) + (p.shape?.[k] || 0)), 5, 99); Object.assign(known, p.edit?.attrs);
  const a = makeAttributes({ seed: 'p-' + p.id, pos: p.pos, ovr: Math.round(ovr), age: Math.floor(age), height: p.height || HEIGHT[p.pos], styles: p.styles, known, bias: p.shape || null }); keep(p, key, a); return a;
}
function keep(p, key, a) { for (const [k, value] of [['_ak', key], ['_a', a]]) Object.defineProperty(p, k, { value, writable: true, configurable: true, enumerable: false }); }

/** Fill in what a record leaves open: height, foot, styles, look. Estimated values are noted in `est` (1 position, 2 foot, 4 height). */
export function round(p, pool) {
  const r = new RNG(hashString('body-' + p.id)); if (!p.height) { p.height = Math.round(clamp((HEIGHT[p.pos] || 180) + r.gauss(4.5), 165, 202)); p.est |= 4; } if (!p.foot) { p.foot = 'LB LM'.includes(p.pos) ? (r.chance(0.85) ? 'L' : 'R') : p.pos === 'LW' ? (r.chance(0.35) ? 'L' : 'R') : p.pos === 'RW' ? (r.chance(0.35) ? 'L' : 'R') : r.chance(0.2) ? 'L' : 'R'; p.est |= 2; }
  p.build ??= clamp(r.gauss(0.32), -1, 1); p.styles = p.styles?.length ? p.styles : stylesFor(p.id, p.pos); p.look ||= genericLook(p, pool); return p;
}
/** A record the match engine and the 3D view can use. */
export function matchReady(p, ovr = p.ovr, age = p.age) { return { ...p, ...attributesOf(p, ovr, age), ovr: Math.round(ovr), age: Math.floor(age) }; }

const pickName = (rng, pool) => { const [f, l] = pools[pool] || pools.eng || [['Alex'], ['Player']]; return [rng.pick(f), rng.pick(l)]; };
const curve = pos => (pos === 'GK' ? 30 : 27.5);
/** What a player of this level and age can still become. u: 0..1, how promising. The nearer to the top, the less room is left. */
export const promise = (ovr, age, pos, u) => clamp(ovr + Math.max(0, curve(pos) - age) * clamp((96 - ovr) / 22, 0.12, 1.25) * (0.6 + 0.75 * u), ovr, 95);
/** Make up a player. The same seed gives the same player. */
export function makePerson(rng, { id, nation, pool, pos, ovr, age, day, number = 0, potential = null, club = '' }) {
  const [first, last] = pickName(rng, pool), p = { id, first, last, nation, pos, alt: [], dob: Math.round(day - age * 365.25 - rng.next() * 300), number, ovr: Math.round(clamp(ovr, 40, 94) * 10) / 10, caps: 0, est: 7, gen: 1, club };
  p.potential = Math.round(clamp(potential ?? promise(p.ovr, age, pos, rng.next()), p.ovr, 95) * 10) / 10; const near = { CB: ['LB', 'RB', 'CDM'], LB: ['LM', 'CB'], RB: ['RM', 'CB'], CDM: ['CM', 'CB'], CM: ['CDM', 'CAM'], CAM: ['CM', 'LW', 'RW'], LM: ['LW', 'LB'], RM: ['RW', 'RB'], LW: ['RW', 'ST', 'LM'], RW: ['LW', 'ST', 'RM'], ST: ['LW', 'RW', 'CAM'], GK: [] }[pos]; if (near.length && rng.chance(0.55)) p.alt = [rng.pick(near)];
  return round(p, pool);
}

/** What a full squad looks like, best players first in each position. */
export const SQUAD = ['GK', 'GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB', 'CDM', 'CDM', 'CM', 'CM', 'CM', 'CAM', 'CAM', 'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'ST'];
const KIN = { LM: 'LW', RM: 'RW' }, NUM = { GK: [1, 13, 31], CB: [4, 5, 15, 24], LB: [3, 21], RB: [2, 22], CDM: [6, 16], CM: [8, 14, 18], CAM: [10, 20], LW: [11, 17], RW: [7, 19], ST: [9, 23, 29] };
/** Players to add so that a club can fill every position. have: the players it already has. */
export function fillSquad({ id, nation, pool, strength, have, day, min = 23, foreign = [] }) {
  const rng = new RNG(hashString('fill-' + id)), left = {}, out = [], nums = new Set(have.map(p => p.number)), names = new Set(have.map(p => p.last)); for (const p of have) { const k = KIN[p.pos] || p.pos; left[k] = (left[k] || 0) + 1; }
  const want = { GK: 2, CB: 4, LB: 2, RB: 2, CDM: 2, CM: 3, CAM: 1, LW: 2, RW: 2, ST: 2 }; let n = 0;
  const add = pos => { const k = left[pos] = (left[pos] || 0) + 1, abroad = foreign.length && rng.chance(0.28) ? rng.pick(foreign) : null, first = k === 1 || (pos === 'CB' && k === 2) || (pos === 'CM' && k === 2); let p, g = 0; do { p = makePerson(rng, { id: `g-${id}-${n}`, nation: abroad ? abroad[0] : nation, pool: abroad ? abroad[1] : pool, pos, ovr: strength + (first ? 0.4 + rng.gauss(1.3) : -3.2 - k * 1.1 + rng.gauss(1.8)), age: first ? 22 + rng.next() * 9 : 18 + rng.next() * 13, day, club: id }); } while (names.has(p.last) && ++g < 8); names.add(p.last); n++; p.number = (NUM[pos] || []).find(x => !nums.has(x)) || [...Array(60).keys()].map(x => x + 25).find(x => !nums.has(x)); nums.add(p.number); out.push(p); };
  for (const pos of Object.keys(want)) while ((left[pos] || 0) < want[pos] && !(pos === 'CDM' && (left.CDM || 0) + (left.CM || 0) >= 5) && !(pos === 'CM' && (left.CDM || 0) + (left.CM || 0) >= 5) && !(pos === 'CAM' && (left.CM || 0) >= 4)) add(pos);
  const order = ['ST', 'CM', 'CB', 'GK', 'LW', 'RW', 'CAM', 'RB', 'LB']; for (let i = 0; have.length + out.length < min; i++) add(order[i % order.length]); return out;
}
export const styleName = id => STYLES[id]?.name || '';
export const ageAt = (p, day) => (p.dob ? ageOn(p.dob, day) : p.age || 25);
