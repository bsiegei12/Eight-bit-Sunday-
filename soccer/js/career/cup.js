// cup.js - one tournament on its own: pick a team and try to win it.
import { Career, World, db, date, plural } from './career.js';
import { INTL, CONT, CUPS } from '../season/rules.js';
import { alive, runOf } from '../season/comp.js';
import { tacticsFor } from '../data/db.js';
import { withSheet } from './sheet.js';

/** What can be played, and how true to life the field is. */
export const CUP_LIST = [
  { id: 'wc', kind: 'nation', note: 'The real groups and squads of the 2026 World Cup.' },
  { id: 'euro', kind: 'nation', note: 'A projected field for 2028: hosts and the strongest teams today. Qualifying has not been played.' },
  { id: 'copa', kind: 'nation', note: 'A projected field for 2028: the ten South American teams and six guests. Qualifying has not been played.' },
  ...['ucl', 'uel', 'uecl'].map(id => ({ id, kind: 'europe' })), ...['eng_fa', 'eng_lc', 'esp_cup', 'ger_cup', 'ita_cup', 'fra_cup', 'ned_cup', 'por_cup', 'sco_cup', 'sco_lc', 'usa_cup', 'bra_cup', 'ksa_cup', 'orig_cup'].map(id => ({ id, kind: 'cup' })),
];
export const cupRules = id => INTL[id] || CONT[id] || CUPS[id];

export class CupRun extends withSheet(Career) {
  static create({ seed = 1, id, world, team, injuries = true }) {
    const W = world || World.single({ seed, id }), k = Object.values(W.comps)[0], nt = team.startsWith('nt-'), U = { mode: 'cup', comp: k.key, cid: id, club: nt ? '' : team, nt: nt ? team : '', inbox: [], trophies: [], news: [], injuries, born: W.day, rec: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 } }, C = new CupRun(W, U); C.freshSheet(nt ? db.team(team).formation : W.c.get(team).fm, nt ? tacticsFor(db.team(team).style) : W.c.get(team).tac); return C;
  }
  get id() { return this.U.nt || this.U.club; }
  get team() { return this.teamInfo(this.id); }
  get comp() { return this.W.comps[this.U.comp]; }
  squadNow() { return this.U.nt ? this.W.natSquad(this.U.nt) : this.club.squad; }
  canPlay(p) { return this.W.ready(p); }
  lineup(m, k) { const S = this.U.sheet; if (S.auto) this.autoPick(m, 0.35); const r = this.repair(m); return { xi: r.xi, bench: r.bench, formation: S.fm, tactics: S.tac, takers: S.takers, captain: S.cap }; }
  get alive() { return alive(this.comp, this.id) || this.comp.champ === this.id; }
  onResult(m, k, r) { const s = m.h === this.id ? 0 : 1, w = this.won(m, this.id), R = this.U.rec; R.p++; R[w > 0 ? 'w' : w < 0 ? 'l' : 'd']++; R.gf += r.x[s]; R.ga += r.x[1 - s]; }
  onStage(k, S) { const t = S.t === 'ko' && S.ties.find(q => q.a === this.id || q.b === this.id); if (t) this.post('news', `Into the ${S.n.toLowerCase()}`, `The opponents are ${this.W.name(t.a === this.id ? t.b : t.a)}.`); else if (S.t === 'ko' && S.top?.includes(this.id)) this.post('news', 'Straight into the last 16', 'A place in the top eight means no play-off.'); else if (S.t === 'ko' && S.byes?.includes(this.id)) this.post('news', 'A free round', 'You go straight to the next round.'); else if (this.today && !this.out && !alive(k, this.id)) { this.U.outAt = this.W.day; } }
  onChampion(k, t) { super.onChampion(k, t); const r = runOf(k, this.id); this.U.over = { d: this.W.day, champ: t, run: typeof r === 'string' ? r : r ? `Finished ${plural(r.pos, 'place').replace(/ .*/, '')}` : '' }; this.stop('over'); }
  step() { if (this.comp.champ && this.U.over) return { why: 'over' }; return super.step(); }
}
export { date };
