// sheet.js - a team sheet the user owns: eleven, bench, formation, roles, set pieces, instructions.
// Mixed into every career in which the user picks the team. The host provides squadNow() and canPlay(p, comp).
import { FORMATIONS, familiarity } from '../data/formations.js';
import { naturalRole, ROLES } from '../data/roles.js';

export const BENCH = 9;
export const withSheet = Base => class extends Base {
  freshSheet(fm, tac) { const s = this.W.pick(this.squadNow(), fm); this.U.sheet = { fm, xi: s.xi.map(p => p.id), bench: s.bench.map(p => p.id), roles: {}, takers: {}, cap: null, tac: { ...tac }, auto: false }; }
  own(id) { const p = this.p(id); return p && this.squadNow().includes(p) ? p : null; }
  /** Problems with the sheet for a match: [{ id, p, why }] */
  problems(m = this.nextMatch()) { const k = m && this.W.comps[m.k], out = []; for (const id of this.U.sheet.xi) { const p = this.p(id); if (!this.own(id)) out.push({ id, p, why: 'no longer in the squad' }); else if (this.W.hurt(p)) out.push({ id, p, why: `injured (${p.inj[0].toLowerCase()})` }); else if (p.ban) out.push({ id, p, why: 'suspended' }); else if (!this.canPlay(p, k)) out.push({ id, p, why: 'not registered' }); } return out; }
  /** The sheet with every gap filled by the best man available. Nothing is saved; `out` lists the changes. */
  repair(m) {
    const S = this.U.sheet, k = m && this.W.comps[m.k], slots = FORMATIONS[S.fm], all = this.squadNow(), sq = all.filter(p => this.canPlay(p, k)), used = new Set(), out = [], xi = slots.map((s, i) => { const p = this.own(S.xi[i]); if (p && sq.includes(p) && !used.has(p)) { used.add(p); return p; } return null; }), bench = S.bench.map(id => this.own(id)).filter(p => p && sq.includes(p) && !used.has(p));
    xi.forEach((p, i) => { if (p) return; let b = null, bv = -1; for (const q of sq) { if (used.has(q)) continue; const v = q.o * familiarity(q.pos, slots[i].pos, q.alt) * (0.8 + 0.2 * this.W.fitness(q)) + (bench.includes(q) ? 0.5 : 0); if (v > bv) { bv = v; b = q; } } if (!b) b = all.find(q => !used.has(q)); if (!b) return; used.add(b); xi[i] = b; out.push([this.p(S.xi[i])?.last || 'Empty place', b.last]); });
    const rest = sq.filter(p => !used.has(p)).sort((a, b) => b.o - a.o), B = [...new Set(bench)].filter(p => !used.has(p)); if (!B.some(p => p.pos === 'GK')) { const g = rest.find(p => p.pos === 'GK'); if (g) B.unshift(g); } for (const p of rest) if (B.length < BENCH && !B.includes(p) && (p.pos !== 'GK' || !B.some(q => q.pos === 'GK'))) B.push(p); return { xi: xi.filter(Boolean), bench: B.slice(0, BENCH), out };
  }
  /** Make the repairs permanent. */
  settleSheet(m = this.nextMatch()) { const r = this.repair(m); this.U.sheet.xi = r.xi.map(p => p.id); this.U.sheet.bench = r.bench.map(p => p.id); return r.out; }
  /** Let the assistant choose. rest: how much tired legs matter. */
  autoPick(m = this.nextMatch(), rest = 0.3) { const S = this.U.sheet, k = m && this.W.comps[m.k], s = this.W.pick(this.squadNow().filter(p => this.canPlay(p, k)), S.fm, { rest }); S.xi = s.xi.map(p => p.id); S.bench = s.bench.map(p => p.id); S.roles = {}; }
  /** Another formation with the same men as far as possible. */
  setFormation(f) {
    const S = this.U.sheet, slots = FORMATIONS[f], xi = S.xi.map(id => this.own(id)).filter(Boolean); S.fm = f; if (this.club && !this.U.nt) this.club.fm = f; S.roles = {}; S.xi = shapeUp(xi, slots).map(p => p?.id || null); this.settleSheet();
  }
  /** Change places: two starters, a starter and a substitute, or somebody from the reserves. Returns a message. */
  swap(a, b) {
    const S = this.U.sheet, where = id => (S.xi.includes(id) ? ['xi', S.xi.indexOf(id)] : S.bench.includes(id) ? ['bench', S.bench.indexOf(id)] : null), A = where(a), B = where(b), pa = this.p(a), pb = this.p(b); if (!A && !B) return 'Neither of them is in the match squad.';
    const slots = FORMATIONS[S.fm], gk = (w, p) => w?.[0] === 'xi' && (slots[w[1]].pos === 'GK') !== (p.pos === 'GK'); if (gk(A, pb) || gk(B, pa)) return 'A goalkeeper can only change with a goalkeeper.';
    const put = (w, id) => { S[w[0]][w[1]] = id; }; if (A) put(A, b); if (B) put(B, a); if (A?.[0] === 'xi' && B?.[0] === 'xi') { [S.roles[A[1]], S.roles[B[1]]] = [null, null]; return `${pa.last} and ${pb.last} change places.`; } const on = A?.[0] === 'xi' ? pb : B?.[0] === 'xi' ? pa : null, w = A?.[0] === 'xi' ? A : B; if (on) S.roles[w[1]] = null; return on ? `${on.last} comes in for ${(on === pa ? pb : pa).last}.` : `${pa.last} and ${pb.last} change places.`;
  }
  rolesNow(xi) { const S = this.U.sheet; return FORMATIONS[S.fm].map((s, i) => S.roles[i] || (xi[i] ? naturalRole(xi[i].finishing !== undefined ? xi[i] : { ...xi[i].a, foot: xi[i].foot }, s.pos).id : ROLES[s.pos][0].id)); }
  sheetExtra(xi) { const S = this.U.sheet, on = id => id && xi.some(p => p?.id === id); return { roles: this.rolesNow(xi), captain: on(S.cap) ? S.cap : null, takers: { ...S.takers } }; }
};
/** Give each slot the man who fits it best. */
export function shapeUp(men, slots) { const used = new Set(), out = new Array(slots.length).fill(null), order = [...slots.keys()].sort((a, b) => (slots[b].pos === 'GK') - (slots[a].pos === 'GK')); for (const i of order) { let b = null, bv = -1; for (const p of men) { if (used.has(p)) continue; const v = familiarity(p.pos, slots[i].pos, p.alt) * 100 + p.o * 0.1; if (v > bv) { bv = v; b = p; } } if (b) { used.add(b); out[i] = b; } } return out; }
