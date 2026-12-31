// home.js - the first screen: where to go, what is being carried on, and what this game is and is not.
import { h, clubVars, plural } from '../dom.js';
import { crest } from '../parts.js';
import { store } from '../../core/store.js';
import { db } from '../../data/db.js';

export const homeScreens = {
  home(ui, args, st) {
    const g = ui.game, R = store.data.record, S = store.setup, mine = db.team(S.side === 1 ? S.away : S.home);
    const item = (label, sub, fn, key) => h('button.hitem', { 'data-nav': '', 'data-key': key, onclick: fn }, h('b', label), sub ? h('span', sub) : null);
    const recent = R.recent.slice(0, 4).map(r => { const a = db.team(r.us), b = db.team(r.them); if (!a || !b) return null; const w = r.gf > r.ga ? 'W' : r.gf < r.ga ? 'L' : 'D'; return h('li', h('span.form', h('i', { class: w }, w)), crest(a, 22), h('b', `${r.gf}–${r.ga}`), crest(b, 22), h('span', b.name)); }).filter(Boolean);
    const el = h('div.page.home.clear', { style: clubVars(mine) },
      h('div.hleft', h('h1.word', h('span', 'Sunday'), h('span', 'Eleven')),
        h('nav.hnav', { 'aria-label': 'Main menu' }, ...(g.homeItems?.(item) || []), item('Kick off', 'One match, any two clubs', () => ui.open('kickoff'), 'kick'), item('Controls', null, () => ui.open('controls'), 'ctl'), item('Settings', null, () => ui.open('settings'), 'set')),
        h('p.legal', 'An independent, unofficial game. Not licensed by or connected with any league, club or player.')),
      recent.length ? h('aside.hright', h('h2', 'Your last matches'), h('ul.recent', recent), h('p', `${plural(R.played, 'match', 'matches')} played. ${R.won} won, ${R.drawn} drawn, ${R.lost} lost.`)) : null);
    return { el, onBack: () => {} };
  },
};
