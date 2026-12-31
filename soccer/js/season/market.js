// market.js - transfers between clubs the computer runs, new contracts, and offers for the user's players.
import { clamp } from '../core/math.js';
import { familiarity as fam, FORMATIONS } from '../data/formations.js';
import { LEAGUES } from './rules.js';
import { valueOf, wageOf, nice } from './money.js';
import { level, yearsOf } from './growth.js';
import { ymd, day } from './cal.js';

/** Where a side is weakest: [{ pos, best, gap }] worst first. */
export function needs(c) {
  const slots = FORMATIONS[c.fm] || [], want = {}, lvl = level(c), out = []; for (const s of slots) want[s.pos] = (want[s.pos] || 0) + 1;
  for (const pos in want) { const l = c.squad.filter(p => !(p.loan && p.loan.until)).map(p => p.o * fam(p.pos, pos, p.alt)).sort((a, b) => b - a), n = want[pos], first = l[n - 1] ?? 40, cover = l[n * 2 - 1] ?? l[l.length - 1] ?? 40; out.push({ pos, best: first, gap: (lvl - first) + Math.max(0, lvl - 7 - cover) * 0.5, thin: l.filter(v => v > lvl - 12).length < n * 2 }); } return out.sort((a, b) => b.gap - a.gap);
}
/** Would this player want to go there? 0..1 */
export function interest(W, p, c, wage = null) {
  const from = W.c.get(p.club), now = from?.rep ?? (p.clubName ? 62 : 45), lvl = level(c), role = p.o - lvl, ask = wageOf(p.o, c.lg, c.rep), pay = wage === null ? 0 : (wage / Math.max(ask, p.wage * 0.95) - 1) * 1.6, euro = Object.values(W.comps).some(k => k.type === 'cont' && k.id === 'ucl' && k.teams.includes(c.id)) ? 0.07 : 0;
  return clamp(0.52 + (c.rep - now) * 0.028 + clamp(role, -8, 4) * 0.035 + pay + euro - ((p.mood ?? 0.62) - 0.62) * 0.9 + (p.age > 30 ? 0.08 : 0) + (p.listed ? 0.15 : 0) + (c.nat === p.nation ? 0.05 : 0) - (!p.club && !p.clubName ? -0.3 : 0), 0, 1);
}
/** What the owning club wants for a player. */
export function asking(W, p) { const c = W.c.get(p.club), v = W.value(p); if (!c) return p.clubName ? nice(v * 1.05) : 0; const lvl = level(c), key = clamp((p.o - lvl) * 0.055, -0.1, 0.45), left = (p.until - W.day) / 365; return nice(v * (p.listed ? 0.82 : 1.08 + key + (left > 2.5 ? 0.12 : 0) + (c.cash < 0 ? -0.15 : 0))); }

export function cpuMarket(W) {
  if (W._mDay !== W.day) { W._mDay = W.day; W._pos = new Map(); for (const p of W.p.values()) { if (p.tag || p.o < 52) continue; (W._pos.get(p.pos) || W._pos.set(p.pos, []).get(p.pos)).push(p); } } const clubs = [...W.c.values()].filter(c => c.lg), n = Math.round(clubs.length * 0.075), [, mo] = ymd(W.day), jan = mo < 6;
  for (let i = 0; i < n; i++) { const c = W.rng.pick(clubs); if (W.hooks.mineClub?.(c.id) || (jan && W.rng.chance(0.5))) continue; buy(W, c); }
}
function buy(W, c) {
  const r = W.rng, N = needs(c), big = c.squad.length > 28, want = N[r.chance(0.6) ? 0 : r.int(0, Math.min(3, N.length - 1))], lvl = level(c); if (!want || (big && want.gap < 2) || (want.gap < -1.5 && !want.thin && !r.chance(0.12))) { if (big) sell(W, c); return; }
  let b = null, bv = -1e9, tries = 0; const list = W._pos.get(want.pos) || [], from = r.int(0, Math.max(0, list.length - 1)); for (let j = 0; j < list.length && tries < 260; j++) {
    const p = list[(from + j) % list.length]; if (p.club === c.id || p.loan || W.day - p.joined < 180) continue; tries++; if (p.o < want.best - (want.thin ? 5 : 0.3) || p.o > lvl + 7) continue; const seller = W.c.get(p.club), ask = p.club || p.clubName ? valueOf(p, W.day, seller?.lg) * (p.listed ? 0.85 : 1.12) : 0; if (ask > c.tb || (seller && seller.squad.length < 21) || (seller && p.o > level(seller) + 3 && c.rep < seller.rep + 4)) continue;
    const it = interest(W, p, c); if (it < 0.42) continue; const v = p.o + (p.age < 24 ? (p.pot - p.o) * 0.3 : 0) - Math.max(0, p.age - 29) * 0.9 + it * 3 - ask / Math.max(1e6, c.tb) * 2.2 + r.next() * 3; if (v > bv) { bv = v; b = [p, ask]; }
  }
  if (!b) return; const [p, ask] = b, mine = W.hooks.mineClub?.(p.club); if (mine) { W.hooks.offer?.(p, c, nice(ask * (0.8 + r.next() * 0.35))); return; } if (p.tag === 'user') return;
  const years = p.age < 24 ? 5 : p.age < 28 ? 4 : p.age < 31 ? 3 : p.age < 34 ? 2 : 1; W.move(p, c.id, { fee: p.club || p.clubName ? nice(ask * (0.95 + r.next() * 0.2)) : 0, years }); p.clubName = ''; if (c.squad.length > 29) sell(W, c);
}
/** Clubs short of players sign the best free agents they can get. */
export function topUp(W, min = 23) {
  const free = [...W.free].map(id => W.p.get(id)).filter(p => p && !p.club && !p.clubName && !p.tag).sort((a, b) => b.o - a.o); if (!free.length) return; const clubs = [...W.c.values()].filter(c => c.lg && !W.hooks.mineClub?.(c.id)).sort((a, b) => b.rep - a.rep);
  for (const c of clubs) {
    const gks = c.squad.filter(p => p.pos === 'GK').length; let n = Math.max(min - c.squad.length, gks < 2 ? 1 : 0); if (n <= 0) continue; const lvl = level(c), short = needs(c).filter(q => q.thin || q.gap > 1).map(q => q.pos);
    for (n = Math.min(n, 4); n > 0; n--) { const gk = c.squad.filter(p => p.pos === 'GK').length < 2, ok = p => p.o <= lvl + 3 && p.o > lvl - 14 && (gk ? p.pos === 'GK' : p.pos !== 'GK'); let i = free.findIndex(p => ok(p) && (gk || short.includes(p.pos))); if (i < 0) i = free.findIndex(ok); if (i < 0) break; const [p] = free.splice(i, 1); W.move(p, c.id, { years: p.age < 24 ? 3 : p.age < 31 ? 2 : 1 }); }
    // Nobody suitable left: promote from the academy.
    if (!c.squad.some(p => p.pos === 'GK')) W.addYouth(c, lvl, W.nationOf(c), { age: 18 + W.rng.next() * 2, pos: 'GK' }); while (c.squad.length < 19) W.addYouth(c, lvl, W.nationOf(c), { age: 17 + W.rng.next() * 2 });
  }
}
/** Too many players: put somebody on the list, lend a youngster out. */
function sell(W, c) {
  const r = W.rng, lvl = level(c), kids = c.squad.filter(p => p.age <= 21 && p.o < lvl - 6 && !p.loan && p.pot > lvl - 8); if (kids.length && r.chance(0.55)) { const p = r.pick(kids), to = [...W.c.values()].filter(t => t.lg && t.id !== c.id && !W.hooks.mineClub?.(t.id) && t.squad.length < 27 && Math.abs(level(t) - p.o - 1.5) < 3 && (t.nat === c.nat || r.chance(0.15))); if (to.length) { const [y, m] = ymd(W.day); W.move(p, r.pick(to).id, { loan: { from: c.id, until: day(m > 6 ? y + 1 : y, 7, 1) } }); return; } }
  const out = c.squad.filter(p => !p.listed && !p.loan && p.age > 21).sort((a, b) => a.o - b.o)[r.int(0, 2)]; if (out) out.listed = 1;
}
/** In May clubs decide whom to keep. */
export function renewals(W) {
  const [y] = ymd(W.day); for (const c of W.c.values()) { if (W.hooks.mineClub?.(c.id)) continue; const lvl = level(c); for (const p of c.squad) { if (p.loan || p.tag === 'user' || p.until > day(y, 7, 1)) continue; const keep = p.o > lvl - (p.age < 23 ? 14 : 6) && yearsOf(p, W.day) < 35.5; if (keep && W.rng.chance(p.o > lvl + 4 ? 0.8 : 0.88)) { p.until = day(y + (p.age < 25 ? 4 : p.age < 30 ? 3 : p.age < 33 ? 2 : 1), 6, 30); p.wage = Math.max(p.wage * 0.95, wageOf(p.o, c.lg, c.rep)); } } }
}
export { nice, LEAGUES };
