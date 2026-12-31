// home.js - the first screen: where to go, what is being carried on, and what this game is and is not.
import { h, clubVars, plural } from '../dom.js';
import { crest } from '../parts.js';
import { store } from '../../core/store.js';
import { db } from '../../data/db.js';
import { saveMark } from './careers.js';

export const homeScreens = {
  home(ui, args, st) {
    const g = ui.game, R = store.data.record, S = store.setup, mine = db.team(S.side === 1 ? S.away : S.home);
    const item = (label, sub, fn, key) => h('button.hitem', { 'data-nav': '', 'data-key': key, onclick: fn }, h('b', label), sub ? h('span', sub) : null);
    const recent = R.recent.slice(0, 4).map(r => { const a = db.team(r.us), b = db.team(r.them); if (!a || !b) return null; const w = r.gf > r.ga ? 'W' : r.gf < r.ga ? 'L' : 'D'; return h('li', h('span.form', h('i', { class: w }, w)), crest(a, 22), h('b', `${r.gf}–${r.ga}`), crest(b, 22), h('span', b.name)); }).filter(Boolean);
    const last = (g.desk.list || []).find(m => !m.over), go = async () => { ui.open('making', { title: 'Opening your career' }); await new Promise(r => setTimeout(r, 60)); try { await g.desk.load(last.id); } catch (e) { ui.back(); ui.toast(e.message, 'bad'); } }, n = k => (g.desk.list || []).filter(m => m.mode === k).length, saved = (k, text) => (n(k) ? `${plural(n(k), 'career')} saved` : text);
    const el = h('div.page.home.clear', { style: clubVars((last && db.team(last.club)) || mine) },
      h('div.hleft', h('h1.word', h('span', 'Sunday'), h('span', 'Eleven')),
        h('nav.hnav', { 'aria-label': 'Main menu' }, last ? h('button.hitem.on', { 'data-nav': '', 'data-key': 'cont', 'data-first': '', onclick: go }, saveMark(last, 34), h('b', 'Continue'), h('span', `${last.title || last.name}, ${last.mode === 'player' ? last.clubName : last.mode === 'cup' ? last.clubName : last.clubName}`)) : null,
          item('Kick off', 'One match, any two teams', () => ui.open('kickoff'), 'kick'), item('Manager Career', saved('manager', 'Run a club for as long as you last'), () => ui.open('careers', { mode: 'manager' }), 'mgr'), item('Player Career', saved('player', 'Make a player and live the journey'), () => ui.open('careers', { mode: 'player' }), 'plr'), item('Tournaments', 'World Cup, Europe and national cups', () => ui.open('careers', { mode: 'cup' }), 'cup'),
          h('div.hsmall', item('Players and clubs', null, () => ui.open('database'), 'db'), item('Controls', null, () => ui.open('controls'), 'ctl'), item('Settings', null, () => ui.open('settings'), 'set'))),
        h('p.legal', 'An independent, unofficial game. Not licensed by or connected with any league, club or player.')),
      recent.length ? h('aside.hright', h('h2', 'Your last matches'), h('ul.recent', recent), h('p', `${plural(R.played, 'match', 'matches')} played. ${R.won} won, ${R.drawn} drawn, ${R.lost} lost.`)) : null);
    return { el, onBack: () => {} };
  },
};
