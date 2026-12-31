// teamsheet.js - the tactics board and forms, shared by the match menu and the career modes.
import { h, clubVars, inkOn } from './dom.js';
import { BOARD_SVG, boardPos, dragSwap, ovr, stepper, slider, group } from './parts.js';
import { FORMATIONS, FORMATION_NAMES, familiarity } from '../data/formations.js';
import { ROLES } from '../data/roles.js';
import { POSITION_NAMES } from '../data/ratings.js';

/**
 * The pitch with eleven chips and a list beside it. Drag one player onto another, or press one and then the other.
 * model: { club, kit, slots, xi: [player], bench: [player], reserves?: [player], note(p) → small text, warn(p) → true, onSwap(aId, bId) → message, onInfo(p) }
 * player: { id, name, number, ovr, pos, alt, fit 0..1, mark: text }
 */
export function board(ui, st, model) {
  const root = h('div.sheet'), k = model.club.kits[model.kit || 0], msg = h('p.boardmsg', { role: 'status' }, st.msg || model.hint || 'Pick a player, then pick who to swap with. You can also drag.');
  const all = [...model.xi, ...model.bench, ...(model.reserves || [])];
  const swap = (a, b) => { st.sel = null; st.msg = model.onSwap(a, b) || ''; ui.refresh(); };
  const press = id => { if (st.sel && st.sel !== id) swap(st.sel, id); else { st.sel = st.sel === id ? null : id; const p = all.find(q => q.id === st.sel); st.msg = p ? `${p.name} selected (${p.pos}${p.alt?.length ? ', ' + p.alt.join(', ') : ''}). Now pick who to swap with.` : ''; ui.refresh(); } };
  const chip = (p, i) => {
    const s = model.slots[i], q = boardPos(s), fam = p ? familiarity(p.pos, s.pos, p.alt) : 1;
    if (!p) return h('span.chip.gone', { style: { left: q.left + '%', top: q.top + '%' } }, h('i', '–'), h('b', 'Empty'));
    return h('button.chip', { class: (st.sel === p.id ? 'sel ' : '') + (p.mark ? 'marked' : ''), 'data-nav': '', 'data-key': 'p' + p.id, 'data-drag': p.id, style: { left: q.left + '%', top: q.top + '%' }, onclick: () => press(p.id), 'aria-label': `${p.name}, ${s.pos}, ${p.ovr}` },
      h('i', { style: { background: s.pos === 'GK' ? '#2c3a3f' : k.a, color: s.pos === 'GK' ? '#fff' : inkOn(k.a), 'box-shadow': `inset 0 0 0 2px ${k.b === k.a ? k.num : k.b}` } }, p.number), h('b', p.name), h('small', { class: fam < 0.8 ? 'bad' : fam < 0.93 ? 'mid' : '' }, `${s.pos} ${p.ovr}`), p.fit !== undefined ? h('u', { style: { '--v': p.fit } }) : null, p.mark ? h('em', p.mark) : null);
  };
  const row = p => h('button.brow', { class: st.sel === p.id ? 'sel' : p.off ? 'out' : '', 'data-nav': '', 'data-key': 'p' + p.id, 'data-drag': p.id, onclick: () => press(p.id) }, h('span.pos', p.pos), h('b', p.name), p.mark ? h('em', p.mark) : null, p.fit !== undefined ? h('u', { style: { '--v': p.fit } }) : null, ovr(p.ovr));
  root.append(h('div.board', { style: clubVars(model.club, model.kit || 0), html: BOARD_SVG }), h('div.bench', h('h2', 'Substitutes'), model.bench.length ? model.bench.map(row) : h('p.empty', 'Nobody left.'), model.reserves ? [h('h2', 'Reserves'), model.reserves.map(row)] : null));
  root.firstChild.append(...model.slots.map((_, i) => chip(model.xi[i], i))); dragSwap(root, swap); return h('div.sheetwrap', msg, root);
}

export const STYLES_OF_PLAY = [
  ['balanced', 'Balanced', { mentality: 0, press: 0.5, line: 0.5, width: 0.5, tempo: 0.5, build: 0.5 }], ['possession', 'Possession', { mentality: 0.1, press: 0.6, line: 0.65, width: 0.6, tempo: 0.3, build: 0.15 }],
  ['press', 'High press', { mentality: 0.25, press: 0.9, line: 0.8, width: 0.5, tempo: 0.7, build: 0.5 }], ['counter', 'Counter-attack', { mentality: -0.15, press: 0.3, line: 0.3, width: 0.5, tempo: 0.8, build: 0.75 }],
  ['direct', 'Direct', { mentality: 0, press: 0.5, line: 0.45, width: 0.6, tempo: 0.85, build: 0.95 }], ['wings', 'Down the wings', { mentality: 0.15, press: 0.55, line: 0.6, width: 0.95, tempo: 0.6, build: 0.45 }],
  ['block', 'Deep block', { mentality: -0.5, press: 0.1, line: 0.1, width: 0.3, tempo: 0.55, build: 0.8 }],
];
const near = T => STYLES_OF_PLAY.find(([, , v]) => Object.keys(v).every(k => Math.abs((T[k] ?? 0.5) - v[k]) < 0.04))?.[0] || 'custom';

/** Formation, style and the six team instructions. T is changed in place. */
export function tacticsForm(ui, { formation, T, onFormation, onChange }) {
  const word = (list, lo, hi) => v => list[Math.round((v - lo) / (hi - lo) * (list.length - 1))];
  const sl = (label, k, words, lo = 0, hi = 1, note) => slider({ label, note, min: lo, max: hi, step: 0.05, value: T[k] ?? 0.5, format: word(words, lo, hi), onChange: v => { T[k] = v; style.set(near(T)); onChange?.(k, v); }, key: 't-' + k });
  const style = stepper(ui, { label: 'Playing style', options: [...STYLES_OF_PLAY.map(s => [s[0], s[1]]), ['custom', 'Your own mix']], value: near(T), key: 't-style', onChange: v => { const s = STYLES_OF_PLAY.find(q => q[0] === v); if (s) { Object.assign(T, s[2]); for (const r of rows) r.set?.(T[r.k]); onChange?.('style', v); } } });
  const rows = [['Mentality', 'mentality', ['Defend at all costs', 'Defensive', 'Balanced', 'Attacking', 'All-out attack'], -1, 1], ['Pressing', 'press', ['Stand off', 'Low', 'Medium', 'High', 'Relentless']], ['Defensive line', 'line', ['Very deep', 'Deep', 'Normal', 'High', 'Very high']], ['Width', 'width', ['Narrow', 'Tight', 'Normal', 'Wide', 'Very wide']], ['Tempo', 'tempo', ['Patient', 'Measured', 'Normal', 'Quick', 'Frantic']], ['Build-up', 'build', ['Short from the back', 'Short', 'Mixed', 'Early balls', 'Long balls']]].map(a => { const r = sl(...a); r.k = a[1]; return r; });
  return [group('Shape', stepper(ui, { label: 'Formation', options: FORMATION_NAMES.map(f => [f, f]), value: formation, onChange: onFormation, key: 't-form' }), style), group('Team instructions', ...rows)];
}
/** One role per player. men: [{ id, name, pos, role }] */
export const rolesForm = (ui, men, onChange) => group('Player roles', ...men.map(p => { const list = ROLES[p.pos] || []; return stepper(ui, { label: p.name, note: `${POSITION_NAMES[p.pos] || p.pos}. ${list.find(r => r.id === p.role)?.desc || ''}`, options: list.map(r => [r.id, r.name, r.desc]), value: p.role, key: 'role-' + p.id, onChange: v => onChange(p, v) }); }));
/** Captain and set pieces. value: { captain, penalty, freekick, corner } */
export const takersForm = (ui, men, value, onChange) => group('Captain and set pieces', ...[['captain', 'Captain'], ['penalty', 'Penalties'], ['freekick', 'Free kicks'], ['corner', 'Corners']].map(([k, label]) => stepper(ui, { label, options: [['', 'Best available'], ...men.map(p => [p.id, p.name])], value: value[k] || '', key: 'take-' + k, onChange: v => onChange(k, v || null) })));
export { FORMATIONS };
