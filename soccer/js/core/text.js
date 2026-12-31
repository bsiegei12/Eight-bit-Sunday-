// text.js - numbers, money, dates and searchable names. No page needed: the career engine uses it too.
export const pct = v => `${Math.round(v * 100)}%`;
export const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
export function money(v, sign = false) {
  const a = Math.abs(v), s = v < 0 ? '−' : sign && v > 0 ? '+' : '';
  return s + '€' + (a >= 1e9 ? (a / 1e9).toFixed(2) + 'bn' : a >= 1e8 ? Math.round(a / 1e6) + 'm' : a >= 1e6 ? (a / 1e6).toFixed(a % 1e6 && a < 1e8 ? 1 : 0).replace(/\.0$/, '') + 'm' : a >= 1e3 ? Math.round(a / 1e3) + 'k' : Math.round(a));
}
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Dates are plain day numbers (days since 1 Jan 1970) everywhere in the game. */
export const dayOf = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 864e5);
export const isoOf = d => new Date(d * 864e5).toISOString().slice(0, 10);
export const date = (d, style = 'short') => { const t = new Date(d * 864e5), D = t.getUTCDate(), M = MONTHS[t.getUTCMonth()], Y = t.getUTCFullYear(), W = DAYS[t.getUTCDay()]; return style === 'long' ? `${W} ${D} ${M} ${Y}` : style === 'day' ? `${W.slice(0, 3)} ${D} ${M.slice(0, 3)}` : style === 'month' ? `${M} ${Y}` : `${D} ${M.slice(0, 3)} ${Y}`; };
export const signed = n => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');
export const cyc = (list, cur, d) => list[(list.indexOf(cur) + d + list.length * 4) % list.length];
/** Lower-case, accent-free text for searching: "Ødegaard" is found by "odegaard". */
export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/đ|ð/g, 'd').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ı/g, 'i').replace(/þ/g, 'th').replace(/[’'`.-]/g, ' ');
