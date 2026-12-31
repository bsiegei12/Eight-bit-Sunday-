// desk.js - the career that is open: loading and saving it, moving through the days, and handing matches to the 3D game and back.
import { World } from '../season/world.js';
import { ManagerCareer } from './manager.js';
import { PlayerCareer, ME } from './player.js';
import { CupRun } from './cup.js';
import { saves } from '../core/saves.js';
import { date } from '../core/text.js';

const KIND = { manager: ManagerCareer, player: PlayerCareer, cup: CupRun }, frame = () => new Promise(r => requestAnimationFrame(r));
export const wakeCareer = o => { const K = KIND[o.user?.mode]; if (!K) throw new Error('This career was made by a different version of the game.'); return new K(World.from(o.world), o.user); };

export class Desk {
  constructor(game) { this.g = game; this.C = null; this.id = null; this.running = false; this.error = null; this.after = null; }

  // ---------------------------------------------------------------- files
  async begin(C) { this.C = C; this.id = `${C.U.mode}-${Date.now().toString(36)}`; await this.save(); this.g.ui.start('home'); this.g.ui.open('hub'); }
  async load(id) { const o = await saves.read(id); this.C = wakeCareer(o); this.id = id; this.g.ui.start('home'); this.g.ui.open('hub'); }
  meta() {
    const C = this.C, U = C.U, c = C.club, p = C.place?.(), team = C.teamInfo(U.nt || U.club), me = U.mode === 'player' ? C.me : null;
    return { mode: U.mode, name: U.mode === 'cup' ? C.comp.name : U.name, club: U.mode === 'cup' ? C.id : U.club, clubName: team?.name || 'Without a club', season: C.season, day: C.day, line: U.mode === 'cup' ? (U.over ? U.over.run : C.alive ? 'Still in it' : 'Knocked out') : p?.row.p ? `${p.comp.name}, ${p.pos}. place` : c ? C.league?.name || '' : '', ovr: me ? Math.round(me.o) : null, over: !!U.over, scope: C.W.scope };
  }
  /** Save now. Two requests at once become one after the other. */
  async save() {
    if (!this.C) return; if (this.busy) { this.again = true; return this.busy; } clearTimeout(this.timer); this.timer = 0;
    this.busy = (async () => { do { this.again = false; try { await saves.write(this.id, this.meta(), JSON.stringify(this.C)); this.error = null; } catch (e) { this.error = e; this.g.ui.toast('The career could not be saved. Free some storage space, or export it from the saves list.', 'bad'); } } while (this.again); })(); try { await this.busy; } finally { this.busy = null; }
  }
  /** Something was decided: save when things have calmed down. */
  touch() { clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 1500); }
  async leave() { this.running = false; if (this.C?.live) this.C.live = null; await this.save(); this.C = null; this.id = null; }

  // ---------------------------------------------------------------- days
  /** Go on until something needs the user. onDay is called whenever the date changes. Returns the reason to stop. */
  async advance(onDay) {
    if (this.running || !this.C) return null; const C = this.C; this.running = true; let n = 0, r = null, saved = C.day;
    try {
      while (this.running && this.C === C) {
        const t = performance.now(), pace = n < 8 ? 70 : n < 25 ? 34 : 12; do { r = C.step(); n++; if (r?.why === 'match' && C.U.mode === 'player') r = this.skipMatch(r.m); } while (!r && performance.now() - t < pace && n >= 25); onDay?.(); if (r) break; if (C.day - saved > 27) { saved = C.day; this.save(); } while (performance.now() - t < pace) await frame(); await frame();
      }
    } finally { this.running = false; } this.save(); return r;
  }
  stop() { this.running = false; }
  /** In a Player Career, matches without me go by like any other day. */
  skipMatch(m) { const C = this.C, s = C.selection(m); if (s.role !== 'out') return { why: 'match', m }; C.simulate(m); C.U.missed = { d: C.day, why: s.why }; return null; }
  /** The next thing that needs the user has come up: show it. */
  async go(onDay) { const r = await this.advance(onDay), ui = this.g.ui; if (!r || !this.C) { ui.refresh(); return; } if (r.why === 'match') { ui.backTo('hub'); ui.open('matchday'); } else if (r.why === 'inbox') { ui.backTo('hub'); ui.top.state.tab = 'mail'; ui.top.state.mail = r.msg.id; ui.render(); } else if (r.why === 'review') { ui.backTo('hub'); ui.open('review'); } else if (r.why === 'over') { ui.backTo('hub'); ui.open('over'); } }

  // ---------------------------------------------------------------- matches
  ready() { const C = this.C, m = C.today(); if (!m) return null; if (C.live?.m !== m) C.begin(m); return C.live; }
  /** Walk out: the rest of the match in 3D. mode: 'play' | 'coach' (the computer moves the players, the user gives the orders) */
  play(mode = 'play') {
    const C = this.C; if (!C.live) this.ready(); C.live.sides[C.live.side].hold = true; const lock = C.U.mode === 'player' ? ME : undefined, spec = C.spec({ lock, coach: mode === 'coach' }); this.g.startMatch(this.dress(spec));
  }
  dress(spec) { spec.onEvent = (e, m) => this.matchEvent(e, m); spec.heroNote = spec.lock ? () => 'That is you' : null; return spec; }
  /** Things a match can do to the user's own player. */
  matchEvent(e, m) { const lock = this.g.spec?.lock; if (!lock || this.gone) return; const off = (e.type === 'sub' && e.off?.id === lock) || (e.type === 'red' && e.player?.id === lock); if (off) { this.gone = e.type; setTimeout(() => { this.gone = null; if (this.g.state === 'match' && this.g.match === m) this.g.benched(e.type); }, 2200); } }
  /** 3D is over: write the result down and show the report. */
  finish() { const g = this.g, C = this.C; if (!C?.live || !g.match) return; if (g.spec.lock) C.discipline = g.discipline?.() ?? null; C.absorb(g.match); this.report(C.commit()); }
  simRest() { const g = this.g, C = this.C; if (!C?.live) return; if (g.state === 'match' && g.match) { if (g.spec.lock) C.discipline = g.discipline?.() ?? null; C.absorb(g.match); } this.report(C.simRest()); }
  /** Result only, no pictures. */
  quick() { const C = this.C; this.ready(); if (C.U.mode === 'player') { C.live = null; this.report(C.simulate()); } else this.report(C.simRest()); }
  report(last) { this.after = last; this.save(); const show = () => { const ui = this.g.ui; ui.start('home'); ui.open('hub'); ui.open('report'); }; if (this.g.state === 'match') this.g.toMenu(show); else show(); }
  when() { return date(this.C.day, 'long'); }
}
