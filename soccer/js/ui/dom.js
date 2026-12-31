// dom.js - the small building blocks every screen is made from: element helper, number formats, club colours.
import { clamp } from '../core/math.js';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const add = (el, kid) => { if (kid === null || kid === undefined || kid === false || kid === '') return; if (Array.isArray(kid)) { for (const k of kid) add(el, k); return; } el.append(kid instanceof Node ? kid : document.createTextNode(String(kid))); };
/** h('div.row.big', { onclick, 'data-key': 1, style: { '--c': '#fff' } }, ...children) */
export function h(sel, props, ...kids) {
  const parts = sel.split('.'), el = document.createElement(parts[0] || 'div'); if (parts.length > 1) el.className = parts.slice(1).join(' ');
  if (props instanceof Node || Array.isArray(props) || (props !== null && props !== undefined && typeof props !== 'object')) { kids.unshift(props); props = null; }
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') { for (const [p, q] of Object.entries(v)) if (q !== null && q !== undefined) el.style.setProperty(p, q); }
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v; else if (k === 'html') el.innerHTML = v;
    else if (typeof v === 'function' || (k in el && typeof v === 'object')) el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids); return el;
}
export const frag = (...kids) => { const f = document.createDocumentFragment(); add(f, kids); return f; };

// ---------------------------------------------------------------- colour
export const rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const lumOf = h => { const [r, g, b] = rgb(h); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
export const contrast = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const inkOn = c => (contrast(c, '#0b1214') >= contrast(c, '#ffffff') ? '#0b1214' : '#ffffff');
const hex = a => '#' + a.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
/** A club colour lightened until it reads as text or a line on the dark interface. */
export function onDark(c, want = 4.6) { let a = rgb(c); for (let i = 0; i < 20 && contrast(hex(a), '#131c1f') < want; i++) a = a.map(v => v + (255 - v) * 0.12); return hex(a); }
/** The kit as a CSS background: the interface wears the club's own shirt. */
export function weave(k, size = 28) {
  const a = k.a, b = k.pattern === 'plain' ? k.a : k.b, s = size;
  if (k.pattern === 'stripes' || k.pattern === 'pin') { const w = k.pattern === 'pin' ? s * 0.12 : s * 0.5; return `repeating-linear-gradient(90deg, ${a} 0 ${s - w}px, ${b} ${s - w}px ${s}px)`; }
  if (k.pattern === 'hoops') return `repeating-linear-gradient(180deg, ${a} 0 ${s / 2}px, ${b} ${s / 2}px ${s}px)`;
  if (k.pattern === 'halves') return `linear-gradient(90deg, ${a} 50%, ${b} 50%)`; if (k.pattern === 'quarters') return `conic-gradient(${b} 0 25%, ${a} 0 50%, ${b} 0 75%, ${a} 0)`;
  if (k.pattern === 'sash') return `linear-gradient(115deg, ${a} 42%, ${b} 42% 58%, ${a} 58%)`; if (k.pattern === 'check') return `conic-gradient(${b} 0 25%, ${a} 0 50%, ${b} 0 75%, ${a} 0) 0 0 / ${s}px ${s}px`;
  if (k.pattern === 'band') return `linear-gradient(180deg, ${a} 34%, ${b} 34% 66%, ${a} 66%)`; if (k.pattern === 'centre') return `linear-gradient(90deg, ${a} 38%, ${b} 38% 62%, ${a} 62%)`;
  return `linear-gradient(${a}, ${a})`;
}
/** CSS variables that dress an element in a club's colours. */
export function clubVars(team, kit = 0) {
  const k = team?.kits?.[kit] || team?.kit || { a: '#eef4f2', b: '#eef4f2', num: '#0b1214', pattern: 'plain' }, b = k.b === k.a ? k.num : k.b;
  return { '--club': k.a, '--club-ink': contrast(k.num, k.a) > 3 ? k.num : inkOn(k.a), '--club-2': b, '--club-text': onDark(contrast(k.a, '#131c1f') > 1.7 ? k.a : b), '--weave': weave(k) };
}

export * from '../core/text.js';
