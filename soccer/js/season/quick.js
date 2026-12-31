// quick.js - plays a match on paper in a few microseconds: score, scorers, cards, injuries, substitutions, player lines.
// Used for every match nobody is watching, and to finish a match the user leaves early. Same rules, same record format.
import { clamp } from '../core/math.js';
import { rollInjury } from '../sim/injuries.js';
import { familiarity as fam } from '../data/formations.js';

/** What a player's line holds, in order. Rating and xG are kept times 100. */
export const LINE = ['apps', 'starts', 'mins', 'goals', 'assists', 'shots', 'onTarget', 'keyPasses', 'tackles', 'interceptions', 'saves', 'conceded', 'cleanSheets', 'yellow', 'red', 'rating', 'motm', 'passes', 'passesOk', 'xg'];
export const L = Object.fromEntries(LINE.map((k, i) => [k, i]));

const T = (a, b, c, d, e, f, g, h) => ({ ST: a, LW: b, RW: b, CAM: c, LM: d, RM: d, CM: e, CDM: f, LB: g, RB: g, CB: h });
const SCORE = { ...T(1, 0.68, 0.55, 0.4, 0.31, 0.16, 0.1, 0.16), GK: 0.0004 }, ASSIST = { ...T(0.42, 0.9, 1, 0.78, 0.62, 0.34, 0.5, 0.1), GK: 0.02 };
const CARD = { ...T(0.5, 0.45, 0.5, 0.6, 0.8, 1.25, 0.95, 1), GK: 0.12 }, WIN = { ...T(0.22, 0.4, 0.4, 0.6, 0.9, 1.25, 1.05, 0.95), GK: 0.02 }, READ = { ...T(0.12, 0.25, 0.3, 0.4, 0.7, 1.15, 0.9, 1.25), GK: 0.05 }, TOUCH = { ...T(0.5, 0.62, 0.85, 0.7, 1.15, 1.2, 0.95, 1), GK: 0.55 };
const LINES = { GK: 'g', CB: 'd', LB: 'd', RB: 'd', CDM: 'm', CM: 'm', CAM: 'a', LM: 'm', RM: 'm', LW: 'a', RW: 'a', ST: 'a' };

export function poisson(rng, l) { if (l <= 0) return 0; let k = 0, p = Math.exp(-l), s = p; const u = rng.next(); while (u > s && k < 24) { k++; p *= l / k; s += p; } return k; }
/** Goals come a little more often late in each half. */
const minuteOf = (rng, from, to) => { for (;;) { const m = from + rng.next() * (to - from); if (rng.next() < 0.62 + 0.38 * (m / 95)) return Math.min(to, Math.floor(m) + 1); } };

/** How well a player does in this slot today, on the usual 1-99 scale. */
export const effective = (p, pos) => p.o * fam(p.pos, pos, p.alt) * (0.82 + 0.18 * (p.fitness ?? 1)) + (p.form || 0) * 1.5 + ((p.mood ?? 0.6) - 0.6) * 4;

/** Attack and defence of a side from the players on the pitch. */
export function strengths(men, tac = {}, boost = 0) {
  let g = 0, d = 0, dn = 0, m = 0, mn = 0, a = 0, an = 0;
  for (const q of men) { const v = effective(q.p, q.pos), l = LINES[q.pos]; if (l === 'g') g = v; else if (l === 'd') { d += v; dn++; } else if (l === 'm') { m += v; mn++; } else { a += v; an++; } }
  const all = (d + m + a) / Math.max(1, dn + mn + an), D = dn ? d / dn : all - 6, M = mn ? m / mn : all - 3, A = an ? a / an : all - 5, short = 11 - men.length, k = tac.mentality || 0;
  const att = A * 0.5 + M * 0.32 + D * 0.18 + (an - 3) * 0.9 + k * 3 + boost - short * 4.5, def = (g || all - 30) * 0.24 + D * 0.44 + M * 0.22 + A * 0.1 + (dn - 4) * 1.1 - k * 3.4 + boost - short * 5; return { att, def, mid: M * 0.6 + A * 0.2 + D * 0.2 - short * 4 };
}
/** Goals to expect from an attack against a defence. */
export const expected = (att, def, home) => clamp(1.37 * Math.exp((att - def) * 0.058) * (home === 0 ? 1 : home > 0 ? 1.14 : 0.88), 0.08, 6.5);

function pickBy(rng, men, w) { let t = 0; for (const q of men) t += w(q); let r = rng.next() * t; for (const q of men) { r -= w(q); if (r <= 0) return q; } return men[men.length - 1]; }
const lift = (v, mid, k) => Math.exp((v - mid) / k);

/**
 * A match on paper can be played in one go (quickMatch) or minute by minute (open, run, close), so it can be watched, changed and taken over.
 * sides: [{ xi: [{ p, pos }], bench: [p], tactics, boost, pen: player id, hold, care, left }] home first.
 * p: { id, pos, alt, o overall, fitness 0..1, form -1..1, mood 0..1, age, a: attributes }
 * o: { neutral, level: { extraTime, penalties, aggregate }, from: minute, x: score so far, injuries: false, plain: no player lines }
 * A side with `hold` makes no changes of its own except for injuries. Players may carry { y: booked, st: started }.
 */
export function open(rng, sides, o = {}) {
  const from = o.from || 0, res = { x: o.x ? o.x.slice() : [0, 0], ht: null, goals: [], cards: [], subs: [], inj: [], st: null, men: [] };
  const S = sides.map((s, i) => ({ side: i, on: s.xi.map((q, i) => man(q.p, q.pos, from, q.st ?? (from ? 0 : 1), q.y ? 1 : 0, q.i ?? i)), off: [], bench: (s.bench || []).slice(), tac: s.tactics || {}, boost: s.boost || 0, pen: s.pen, left: s.left ?? 5, hold: !!s.hold, care: s.care ?? 1, xg: 0, sh: 0, so: 0 }));
  return { rng, S, res, o, from, at: from, feed: null, hg: o.neutral ? 0 : 1, leg: o.level?.aggregate || [0, 0], noise: rng.gauss(0.035) };
}
const man = (p, pos, from, st, y, i) => ({ p, pos, i, from, to: 90, st, g: 0, as: 0, y, y0: y, r: 0, sh: 0, so: 0 });

/** Somebody comes off for somebody on the bench. Without `out` and `on` the side decides for itself. */
export function change(Q, s, m, out, on) {
  if (!s.left || !s.bench.length) return false; const rng = Q.rng; let q = out;
  if (!q) { let bs = 0.1; for (const x of s.on) { if (x.pos === 'GK') continue; const need = (1 - (x.p.fitness ?? 1)) * 1.4 + (x.y ? 0.25 : 0) + rng.next() * 0.55 + (LINES[x.pos] === 'a' ? 0.12 : 0) + (x.st ? 0 : -9); if (need > bs) { bs = need; q = x; } } } if (!q) return false;
  let b = on || null, bv = 0; if (!b) { for (const p of s.bench) { if ((p.pos === 'GK') !== (q.pos === 'GK')) continue; const v = effective(p, q.pos) + rng.next() * 5; if (v > bv) { bv = v; b = p; } } if (!b || (!out && bv < effective(q.p, q.pos) * 0.84)) return false; }
  s.bench.splice(s.bench.indexOf(b), 1); s.left--; q.to = m; s.off.push(q); s.on[s.on.indexOf(q)] = man(b, q.pos, m, 0, 0, q.i); Q.res.subs.push([m, s.side, b.id, q.p.id]); return true;
}
/** Goals each side can expect from the players and tactics of the moment. */
export function chances(Q) { const [a, b] = Q.S.map(s => strengths(s.on, s.tac, s.boost)); return [expected(a.att, b.def, Q.hg), expected(b.att, a.def, -Q.hg), clamp(0.5 + (a.mid - b.mid) * 0.011 + Q.noise, 0.24, 0.76)]; }

function goal(Q, s, m) {
  const { rng, S, res } = Q, u = rng.next(), foe = S[1 - s.side]; res.x[s.side]++;
  if (u < 0.028) { const q = pickBy(rng, foe.on, q => READ[q.pos] + 0.05); res.goals.push([m, s.side, q.p.id, 0, 'og']); return; }
  const pen = u > 0.91, q = pen ? s.on.find(q => q.p.id === s.pen) || s.on.reduce((a, b) => ((b.p.a?.penalties ?? b.p.o) > (a.p.a?.penalties ?? a.p.o) ? b : a)) : pickBy(rng, s.on, q => SCORE[q.pos] * lift(q.p.a ? q.p.a.finishing * 0.6 + q.p.a.positioning * 0.4 : q.p.o, 72, 42)); q.g++; q.sh++; q.so++;
  let as = 0; if (!pen && rng.next() < 0.74) { const r = pickBy(rng, s.on, r => (r === q ? 0 : ASSIST[r.pos] * lift(r.p.a ? r.p.a.vision * 0.4 + r.p.a.crossing * 0.3 + r.p.a.shortPass * 0.3 : r.p.o, 72, 19))); r.as++; as = r.p.id; } res.goals.push([m, s.side, q.p.id, as, pen ? 'pen' : '']);
}
/** One stretch of play. The sides stay as they are; what happens in it depends on them, the score and the clock. */
function span(Q, from, to, k = 1) {
  const { rng, S, res, leg, o } = Q, l = chances(Q), lead = res.x[0] + leg[0] - res.x[1] - leg[1], late = from >= 60, out = (s, q, m) => { q.to = m; s.off.push(q); s.on.splice(s.on.indexOf(q), 1); };
  for (const s of S) {
    const d = s.side ? -lead : lead, push = late ? (d < 0 ? 1.12 : d > 0 ? 0.94 : 1) : 1, x = l[s.side] * (to - from) / 93 * k * push * (S[1 - s.side].on.length < 11 ? 1.05 : 1) / (late && d > 0 ? 1.02 : 1); s.xg += x; const n = poisson(rng, x); for (let i = 0; i < n; i++) goal(Q, s, minuteOf(rng, from, to));
    const miss = poisson(rng, x * 5.4 + 3.2 * (to - from) / 90); s.sh += n + miss; s.so += n; for (let i = 0; i < miss; i++) { const q = pickBy(rng, s.on, q => (SCORE[q.pos] + 0.03) * (q.pos === 'GK' ? 0 : 1)), on = rng.next() < 0.27; q.sh++; if (on) { q.so++; s.so++; } if (Q.feed) Q.feed.push([minuteOf(rng, from, to), s.side, q.p.id, on ? 'saved' : 'wide']); }
    const y = poisson(rng, 0.02 * (to - from) * (0.8 + (s.tac.press ?? 0.5) * 0.4)); for (let i = 0; i < y; i++) { const q = pickBy(rng, s.on, q => CARD[q.pos] * lift(q.p.a ? q.p.a.aggression : 65, 65, 22) * (q.y ? 0.22 : 1)); if (!q || q.r) continue; const m = minuteOf(rng, from, to); if (q.y) { q.r = 1; res.cards.push([m, s.side, q.p.id, 'r']); out(s, q, m); } else { q.y = 1; res.cards.push([m, s.side, q.p.id, 'y']); } }
    if (rng.next() < 0.00055 * (to - from) && s.on.length > 8) { const q = pickBy(rng, s.on, q => CARD[q.pos]), m = minuteOf(rng, from, to); q.r = 1; res.cards.push([m, s.side, q.p.id, 'r']); out(s, q, m); }
    if (o.injuries !== false && rng.next() < 0.0013 * (to - from) * s.care) { const q = pickBy(rng, s.on, q => (q.pos === 'GK' ? 0.25 : 1) * (1.6 - (q.p.fitness ?? 1)) * (1 + Math.max(0, (q.p.age || 26) - 29) * 0.08)), i = rollInjury(rng, rng.next() < 0.5, 0.5), m = minuteOf(rng, from, to); res.inj.push([q.p.id, i.name, i.days, m, s.side]); if (i.sev > 0.55 && !change(Q, s, m, q) && q.pos !== 'GK' && s.on.length > 8) out(s, q, m); }
  }
}
/** Play on until this minute. At 90 a cup tie goes on to extra time and penalties by itself. */
export function run(Q, until = 90) {
  const { S, res, rng, leg, o } = Q, last = Math.min(90, until), from = Q.at, cuts = [45, 62, 74, 90].filter(c => c > from && c < last); if (last <= from) return Q; cuts.push(last);
  for (const c of cuts) { span(Q, Q.at, c); Q.at = c; if (c === 45) res.ht = res.x.slice(); if ((c === 45 || c === 62 || c === 74) && c > from) for (const s of S) { if (s.hold) continue; const n = c === 45 ? (rng.next() < 0.14 ? 1 : 0) : c === 62 ? 1 + (rng.next() < 0.55 ? 1 : 0) : (rng.next() < 0.8 ? 1 : 0) + (rng.next() < 0.45 ? 1 : 0); for (let i = 0; i < n; i++) change(Q, s, c + 1 + Math.floor(rng.next() * 6)); } }
  const level = () => res.x[0] + leg[0] === res.x[1] + leg[1], R = o.level; Q.end = last;
  if (R && last === 90 && level()) {
    if (R.extraTime) { for (const s of S) { s.left++; for (const q of s.on) q.to = 120; } Q.end = 120; span(Q, 90, 120, 0.85); res.e = 1; }
    if (level() && R.penalties) { const kick = s => rng.next() < 0.755 + (s.on.reduce((v, q) => v + (q.p.o - 75), 0) / 11) * 0.004; let a = 0, b = 0, n = 0; for (;;) { n++; a += kick(S[0]) ? 1 : 0; const la = Math.max(0, 5 - n), lb = Math.max(0, 6 - n); if (n <= 5 && (a > b + lb || b > a + la)) break; b += kick(S[1]) ? 1 : 0; if (n < 5 ? a > b + la || b > a + la : a !== b) break; } res.p = [a, b]; }
  }
  return Q;
}
/** Write the record: what every player did up to now. An unfinished match also hands back `state`, the sides to carry on with. */
export function close(Q) {
  const { S, res, o } = Q, end = Q.end ?? Q.at; res.goals.sort((a, b) => a[0] - b[0]); if (end < 90) res.state = S.map(s => ({ xi: s.on.map(q => ({ p: q.p, pos: q.pos, i: q.i, y: q.y, st: 0 })), bench: s.bench.slice(), left: s.left, tactics: s.tac, boost: s.boost, pen: s.pen, hold: s.hold, care: s.care }));
  const poss = chances({ ...Q, S: S.map(s => ({ ...s, on: s.on.length > 6 ? s.on : s.off.slice(0, 11) })) })[2]; for (const s of S) { for (const q of s.on) q.to = end; s.off.push(...s.on); } if (!o.plain) lines(Q.rng, S, res, end, Q.from, poss); return res;
}
/** The whole match, or up to `o.until`. */
export const quickMatch = (rng, sides, o = {}) => close(run(open(rng, sides, o), o.until ?? 90));

/** Everything a player did, in keeping with the score. */
function lines(rng, S, res, end, from, poss) {
  const len = (end - from) / 90; res.st = []; let best = null;
  for (const s of S) {
    const won = Math.sign(res.x[s.side] - res.x[1 - s.side]), ga = res.x[1 - s.side], sh = s.sh, so = s.so, share = s.side ? 1 - poss : poss, passes = Math.round(share * 960 * len), men = s.off;
    const count = (n, w) => { const l = men.map(() => 0); let t = 0; const ws = men.map(q => { const v = w(q) * (q.to - q.from); t += v; return v; }); for (let i = 0; i < n; i++) { let r = rng.next() * t, k = 0; while (k < ws.length - 1 && (r -= ws[k]) > 0) k++; l[k]++; } return l; };
    const keys = count(Math.round(sh * 0.68), q => ASSIST[q.pos] * lift(q.p.o, 72, 18)), tk = count(poisson(rng, (1 - share) * 34 * len), q => WIN[q.pos]), it = count(poisson(rng, (1 - share) * 19 * len), q => READ[q.pos]), tot = men.reduce((v, q) => v + TOUCH[q.pos] * (q.to - q.from), 0) || 1;
    men.forEach((q, i) => {
      const min = Math.max(0, q.to - q.from), part = min / 90, back = LINES[q.pos] === 'd' || q.pos === 'GK', gk = q.pos === 'GK', ps = Math.round(passes * TOUCH[q.pos] * min / tot), acc = clamp(0.8 + (q.p.o - 74) * 0.004 + rng.gauss(0.045) + (back && !gk ? 0.04 : 0) - (q.pos === 'ST' ? 0.06 : 0), 0.45, 0.97), ok = Math.round(ps * acc);
      const conc = gk ? res.goals.filter(g => g[1] !== s.side && g[0] >= q.from && g[0] <= q.to).length : 0, saves = 0, shot = q.sh, ont = q.so, cs = ga === 0 && min >= 60 && back ? 1 : 0;
      let r = 6.42 + q.g * 1.02 + q.as * 0.68 + keys[i] * 0.09 + (tk[i] + it[i]) * 0.055 + (acc - 0.8) * 1.4 * Math.min(1, part * 1.3) + ont * 0.05 + won * 0.22 * Math.min(1, part * 1.4) - q.y * 0.25 - q.r * 1.4 + rng.gauss(0.32) + (q.p.o - 73) * 0.012;
      if (back && min > 45) r += cs ? 0.5 : -ga * 0.13; r = clamp(r, 3, 10); const line = [1, q.st, min, q.g, q.as, shot, ont, keys[i], tk[i], it[i], saves, conc, cs, q.y - q.y0, q.r, Math.round(r * 100), 0, ps, ok, Math.round((shot * 0.09 + q.g * 0.18) * 100)]; const rec = { id: q.p.id, side: s.side, pos: q.pos, line }; res.men.push(rec); if (min > 20 && (!best || line[15] > best.line[15])) best = rec;
    });
    res.st.push({ shots: sh, onTarget: so, poss: Math.round(share * 100), corners: poisson(rng, 1.6 + sh * 0.27), fouls: poisson(rng, 11.5 * len), offsides: poisson(rng, 1.8 * len), xg: Math.round((s.xg * 0.8 + sh * 0.02) * 100) / 100, passes, passesOk: Math.round(passes * 0.82) });
  }
  // Saves: what was on target and did not go in.
  for (const s of S) { const n = S[1 - s.side].so - (res.x[1 - s.side] - res.goals.filter(g => g[1] !== s.side && g[4] === 'og').length), gk = res.men.filter(m => m.side === s.side && m.pos === 'GK'); let left = Math.max(0, n); gk.forEach((m, i) => { const k = i === gk.length - 1 ? left : Math.round(left * m.line[2] / end); left -= k; m.line[L.saves] = k; m.line[L.rating] = Math.min(1000, Math.round(m.line[L.rating] + k * 16 - m.line[L.conceded] * 20)); if (m.line[2] > 45 && m.line[L.rating] > (best?.line[L.rating] ?? 0)) best = m; }); }
  if (best) { best.line[L.motm] = 1; res.motm = best.id; }
}
