// parts.js - reusable controls and football furniture: rows, sliders, tables, crests, kits, form guides, tactics board.
import { h, frag, esc, inkOn, fold } from './dom.js';
import { paintPattern, paintCrest } from '../render/kits.js';
import { clamp } from '../core/math.js';
import { photo } from '../render/portrait.js';

export const btn = (label, fn, o = {}) => h('button.btn', { class: o.cls || '', 'data-nav': '', 'data-key': o.key, 'data-first': o.first ? '' : null, disabled: o.disabled, onclick: e => fn(e) }, label);

/** A labelled value that steps left and right; pressing it opens the full list. options: [[value, text]] */
export function stepper(ui, { label, note, options, value, onChange, key, disabled }) {
  let at = Math.max(0, options.findIndex(o => o[0] === value)); const val = h('b', options[at]?.[1] ?? ''), set = i => { at = (i + options.length) % options.length; val.textContent = options[at][1]; onChange(options[at][0]); };
  const pick = async () => { if (options.length < 4) { set(at + 1); return; } const v = await ui.pick({ title: label, value: options[at][0], options: options.map(([value, label, sub]) => ({ value, label, sub })) }); if (v !== undefined) set(options.findIndex(o => o[0] === v)); };
  const arrow = (d, name) => h('button.arr', { tabindex: -1, 'aria-label': name, onclick: e => { e.stopPropagation(); if (!disabled) set(at + d); } }, h('i', { class: d < 0 ? 'l' : 'r' }));
  const row = h('div.row', { 'data-nav': disabled ? null : '', 'data-key': key || 'row-' + label, tabindex: 0, role: 'button', 'aria-label': `${label}: ${options[at]?.[1]}`, class: disabled ? 'off' : '', onclick: () => { if (!disabled) pick(); } }, h('span.lb', label, note ? h('small', note) : null), h('div.step', arrow(-1, 'Previous'), val, arrow(1, 'Next')));
  row.step = d => { if (!disabled) set(at + d); }; row.set = v => { const i = options.findIndex(o => o[0] === v); if (i >= 0) { at = i; val.textContent = options[i][1]; } }; return row;
}
export function toggle({ label, note, value, onChange, key }) {
  let on = !!value; const sw = h('i.sw', h('u')), row = h('div.row', { 'data-nav': '', 'data-key': key || 'row-' + label, tabindex: 0, role: 'switch', 'aria-checked': String(on), 'aria-label': label, onclick: () => flip() }, h('span.lb', label, note ? h('small', note) : null), sw);
  const flip = (v = !on) => { if (v === on) return; on = v; row.setAttribute('aria-checked', String(on)); onChange(on); }; row.step = d => flip(d > 0); return row;
}
export function slider({ label, note, min = 0, max = 100, step = 1, value, format = v => String(v), onChange, key, ends }) {
  const out = h('b.val', format(value)), inp = h('input', { type: 'range', min, max, step, value, tabindex: -1, 'aria-label': label, oninput: () => put(+inp.value) }); let v = value;
  const put = x => { v = clamp(Math.round(x / step) * step, min, max); v = +v.toFixed(4); inp.value = v; inp.style.setProperty('--f', (v - min) / (max - min)); out.textContent = format(v); onChange(v); }; inp.style.setProperty('--f', (value - min) / (max - min));
  const row = h('div.row.slide', { 'data-nav': '', 'data-key': key || 'row-' + label, tabindex: 0, role: 'group', 'aria-label': label }, h('span.lb', label, note ? h('small', note) : null), h('div.sl', h('div', inp, ends ? h('p', h('span', ends[0]), h('span', ends[1])) : null), out));
  row.step = d => put(v + d * Math.max(step, (max - min) / 20)); row.set = x => { v = x; inp.value = x; inp.style.setProperty('--f', (x - min) / (max - min)); out.textContent = format(x); }; return row;
}
/** A few choices side by side. options: [[value, text]] */
export function segmented({ label, options, value, onChange, key }) {
  const bs = options.map(([v, t]) => h('button', { tabindex: -1, 'aria-pressed': String(v === value), onclick: e => { e.stopPropagation(); set(v); } }, t)); let cur = value;
  const set = v => { cur = v; bs.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v))); onChange(v); };
  const row = h('div.row', { 'data-nav': '', 'data-key': key || 'row-' + label, tabindex: 0, role: 'group', 'aria-label': label, onclick: () => row.step(1) }, h('span.lb', label), h('div.seg', bs));
  row.step = d => set(options[(options.findIndex(o => o[0] === cur) + d + options.length) % options.length][0]); return row;
}
export function field({ label, value = '', onChange, max = 24, placeholder = '', key }) { const i = h('input.field', { type: 'text', value, maxlength: max, placeholder, 'data-nav': '', 'data-key': key || 'f-' + label, 'aria-label': label, autocomplete: 'off', spellcheck: 'false', oninput: () => onChange(i.value) }); return h('label.fieldrow', h('span', label), i); }
export const group = (title, ...kids) => h('section.group', title ? h('h2', title) : null, ...kids);

/**
 * A sortable table. cols: [{ id, label, get, cell, w, num, sort, cls }]. Rows past `chunk` are added while scrolling.
 */
export function table({ cols, rows, onRow, key = r => r.id, sort, dir = -1, onSort, empty = 'Nothing to show.', cls = '', chunk = 60, rowCls, first }) {
  if (sort) { const c = cols.find(q => q.id === sort); if (c) { const g = c.sort || c.get; rows = [...rows].sort((a, b) => { const x = g(a), y = g(b); return (typeof x === 'string' ? x.localeCompare(y) : (x ?? -1e9) - (y ?? -1e9)) * dir; }); } }
  const body = h('tbody'); let n = 0;
  const more = () => { const end = Math.min(rows.length, n + chunk); for (; n < end; n++) { const r = rows[n], i = n; body.append(h('tr', { 'data-nav': onRow ? '' : null, 'data-key': 'r-' + key(r, i), 'data-first': first && first(r) ? '' : null, tabindex: onRow ? 0 : null, class: rowCls?.(r, i) || '', onclick: onRow ? () => onRow(r) : null }, cols.map(c => { const v = c.cell ? c.cell(r, i) : c.get(r, i); return h(c.head ? 'th' : 'td', { class: (c.num ? 'n ' : '') + (c.cls || ''), scope: c.head ? 'row' : null }, v ?? '–'); }))); } if (n >= rows.length) see?.disconnect(); };
  const tail = h('div.tail'), see = 'IntersectionObserver' in globalThis ? new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) more(); }, { rootMargin: '600px' }) : null; more(); if (n < rows.length) see?.observe(tail);
  body.addEventListener('focusin', e => { if (n < rows.length && [...body.children].indexOf(e.target.closest('tr')) > n - 8) more(); });
  return h('div.tw', { class: cls }, h('table', h('thead', h('tr', cols.map(c => h('th', { class: (c.num ? 'n ' : '') + (c.cls || ''), style: { width: c.w }, scope: 'col', 'aria-sort': sort === c.id ? (dir > 0 ? 'ascending' : 'descending') : null }, onSort && c.sort !== false ? h('button', { 'data-nav': '', 'data-key': 'sort-' + c.id, title: c.title, onclick: () => onSort(c.id, sort === c.id ? -dir : c.dir || (c.num ? -1 : 1)) }, c.label) : h('span', { title: c.title }, c.label))))), body), rows.length ? tail : h('p.empty', empty));
}

// ---------------------------------------------------------------- football furniture

const crests = new Map();
export function crest(team, size = 40) {
  if (!team) return h('i.crest', { style: { width: size + 'px', height: size + 'px' } });
  let url = crests.get(team.id); if (!url) { const c = document.createElement('canvas'); c.width = 116; c.height = 132; paintCrest(c.getContext('2d'), team, 58, 64, 46); url = c.toDataURL(); crests.set(team.id, url); }
  return h('img.crest', { src: url, alt: '', style: { height: size + 'px' }, draggable: 'false' });
}
export const forgetCrest = id => crests.delete(id);

/** A flat drawing of a strip: shirt, shorts and socks. */
export function kitCanvas(team, index = 0) { const c = h('canvas.kitart', { role: 'img', 'aria-label': `${team.name} kit` }); drawKit(c, team, index); return c; }
export function drawKit(canvas, team, kitIndex) {
  const W = 540, H = 620, g = canvas.getContext('2d'), k = team.kits[kitIndex]; canvas.width = W; canvas.height = H; g.lineJoin = 'round';
  const shirt = () => { g.beginPath(); g.moveTo(196, 44); g.quadraticCurveTo(270, 92, 344, 44); g.lineTo(402, 66); g.quadraticCurveTo(478, 104, 512, 196); g.lineTo(440, 236); g.quadraticCurveTo(420, 196, 398, 182); g.lineTo(402, 432); g.quadraticCurveTo(270, 452, 138, 432); g.lineTo(142, 182); g.quadraticCurveTo(120, 196, 100, 236); g.lineTo(28, 196); g.quadraticCurveTo(62, 104, 138, 66); g.closePath(); };
  const legs = () => { g.beginPath(); g.moveTo(154, 422); g.lineTo(386, 422); g.lineTo(412, 566); g.lineTo(290, 572); g.lineTo(270, 492); g.lineTo(250, 572); g.lineTo(128, 566); g.closePath(); };
  legs(); g.fillStyle = k.shorts; g.fill(); g.save(); legs(); g.clip(); const lf = g.createLinearGradient(130, 0, 410, 0); lf.addColorStop(0, 'rgba(0,0,0,.28)'); lf.addColorStop(0.3, 'rgba(255,255,255,.05)'); lf.addColorStop(0.5, 'rgba(0,0,0,.2)'); lf.addColorStop(0.7, 'rgba(255,255,255,.05)'); lf.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = lf; g.fillRect(100, 400, 340, 200); g.restore();
  g.save(); shirt(); g.clip(); paintPattern(g, k, 138, 40, 264, 410, true);
  for (const s of [0, 1]) { g.save(); g.beginPath(); s ? (g.moveTo(400, 40), g.lineTo(524, 60), g.lineTo(524, 260), g.lineTo(398, 260)) : (g.moveTo(140, 40), g.lineTo(16, 60), g.lineTo(16, 260), g.lineTo(142, 260)); g.closePath(); g.clip(); paintPattern(g, k, s ? 396 : 16, 40, 128, 220, false); g.restore(); }
  const f = g.createLinearGradient(130, 0, 410, 0); f.addColorStop(0, 'rgba(0,0,0,.34)'); f.addColorStop(0.2, 'rgba(0,0,0,.02)'); f.addColorStop(0.42, 'rgba(255,255,255,.1)'); f.addColorStop(0.8, 'rgba(0,0,0,.02)'); f.addColorStop(1, 'rgba(0,0,0,.34)'); g.fillStyle = f; g.fillRect(16, 30, 510, 430);
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 3; for (const [a, b, c, d] of [[142, 182, 176, 240], [398, 182, 364, 240], [150, 380, 210, 420], [390, 380, 330, 420]]) { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c) / 2 + 8, (b + d) / 2 - 10, c, d); g.stroke(); }
  g.restore(); g.strokeStyle = k.collar || (k.pattern === 'plain' ? k.b : k.num); g.lineWidth = 14; g.lineCap = 'round'; g.beginPath(); g.moveTo(200, 48); g.quadraticCurveTo(270, 98, 340, 48); g.stroke();
  paintCrest(g, team, 326, 158, 25); g.fillStyle = k.num; g.globalAlpha = 0.9; g.font = '800 58px Archivo, Arial'; g.textAlign = 'center'; g.fillText('10', 270, 300); g.globalAlpha = 1;
}
export const tier = v => (v >= 85 ? 'a' : v >= 77 ? 'b' : v >= 68 ? 'c' : v >= 58 ? 'd' : 'e');
export const ovr = v => h('span.ovr', { class: tier(v) }, Math.round(v));
export const meter = (v, max = 100, cls = '') => h('span.meter', { class: cls, style: { '--v': clamp(v / max, 0, 1) } }, h('i'));
export const form = list => h('span.form', { 'aria-label': 'Form ' + list.join(' ') }, list.map(r => h('i', { class: r }, r)));
export const stat = (label, value, sub) => h('div.stat', h('b', value), h('span', label), sub ? h('small', sub) : null);
export const matchRating = r => h('span.mr', { class: r >= 8 ? 'a' : r >= 7 ? 'b' : r >= 6 ? 'c' : 'd' }, r ? r.toFixed(1) : '–');

/** A picture of a player's head and shoulders. o: { team, kit: a strip (goalkeepers get their own), size in pixels } */
export function face(d, { team, kit, size = 96 } = {}) { const gk = d.pos === 'GK', k = gk ? { a: '#2f9f74', b: '#10291d', pattern: 'plain', shorts: '#10291d' } : kit || team?.kits?.[0] || { a: '#5a666a', b: '#e8ecea', pattern: 'plain', shorts: '#2b3336' }; return photo(d, k, { team, gk, size }); }
export const BOARD_SVG = '<svg viewBox="0 0 68 84" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width=".3" aria-hidden="true"><rect x="2" y="2" width="64" height="80"/><path d="M2 30h64"/><circle cx="34" cy="30" r="8"/><rect x="15" y="67" width="38" height="15"/><rect x="25" y="76.5" width="18" height="5.5"/><path d="M27 67a8 8 0 0 1 14 0"/></svg>';
/** Where a formation slot sits on the tactics board, in per cent. */
export const boardPos = s => ({ left: 50 + s.z * 40, top: s.pos === 'GK' ? 90 : 76 - s.x * 64 });

/** Drag one [data-drag] onto another inside `root`. onSwap(aId, bId). Presses without movement stay ordinary clicks. */
export function dragSwap(root, onSwap) {
  root.addEventListener('pointerdown', e => {
    const from = e.target.closest('[data-drag]'); if (!from || e.button) return; const sx = e.clientX, sy = e.clientY; let ghost = null, moved = false;
    const under = q => document.elementFromPoint(q.clientX, q.clientY)?.closest('[data-drag]'), clear = () => root.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
    const move = q => {
      if (q.pointerId !== e.pointerId || (!moved && Math.hypot(q.clientX - sx, q.clientY - sy) < 9)) return;
      if (!moved) { if (q.pointerType === 'touch' && from.closest('.bench') && Math.abs(q.clientY - sy) > Math.abs(q.clientX - sx) * 1.2) { stop(); return; } moved = true; ghost = from.cloneNode(true); ghost.classList.add('ghost'); ghost.style.width = from.offsetWidth + 'px'; document.body.append(ghost); from.classList.add('drag'); }
      ghost.style.left = q.clientX + 'px'; ghost.style.top = q.clientY + 'px'; clear(); const o = under(q); if (o && o !== from && root.contains(o)) o.classList.add('over');
    };
    const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); ghost?.remove(); from.classList.remove('drag'); clear(); };
    const end = q => { if (q.pointerId !== e.pointerId) return; const o = moved && q.type === 'pointerup' ? under(q) : null, was = moved; stop(); if (!was) return; const eat = c => { c.stopPropagation(); c.preventDefault(); }; root.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => root.removeEventListener('click', eat, true), 60); if (o && o !== from && root.contains(o)) onSwap(from.dataset.drag, o.dataset.drag); };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
}

export { h, frag, esc, inkOn, fold };
