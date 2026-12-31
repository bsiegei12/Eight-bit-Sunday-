// cal.js - the football calendar. Every date is a day number (days since 1 January 1970).
export const day = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 864e5);
/** 0 = Sunday ... 6 = Saturday. */
export const weekday = d => (((d + 4) % 7) + 7) % 7;
export const ymd = d => { const t = new Date(d * 864e5); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; };
export const yearOf = d => ymd(d)[0];
/** The first such weekday on or after a date. */
export const onOrAfter = (d, wd) => d + ((wd - weekday(d)) % 7 + 7) % 7;
/** The nearest such weekday to a date. */
export const nearest = (d, wd) => onOrAfter(d - 3, wd);
export const ageOn = (dob, d) => { const [y, m, q] = ymd(d), [a, b, c] = ymd(dob); return y - a - (m < b || (m === b && q < c) ? 1 : 0); };

/** Breaks for national teams in the season that starts in year y. September and October share one long window from 2026. */
export function windows(y) {
  const a = nearest(day(y, 9, 21), 1), n = nearest(day(y, 11, 9), 1), m = nearest(day(y + 1, 3, 23), 1), j = nearest(day(y + 1, 6, 7), 1);
  return [{ id: 'autumn', from: a, to: a + 15, games: [a + 3, a + 6, a + 10, a + 13] }, { id: 'november', from: n, to: n + 8, games: [n + 3, n + 7] }, { id: 'march', from: m, to: m + 8, games: [m + 3, m + 7] }, { id: 'june', from: j, to: j + 8, games: [j + 2, j + 6] }];
}
export const inWindow = (d, y) => windows(y).some(w => d >= w.from && d <= w.to);

/** Dates of the European rounds for the season that starts in year y (Tuesdays; other cups move within the week). */
export function euroDates(y) {
  const t = (m, d) => nearest(day(m > 6 ? y : y + 1, m, d), 2);
  return { draw: day(y, 8, 27), league: [t(9, 8), t(10, 13), t(10, 20), t(11, 3), t(11, 24), t(12, 8), t(1, 19), t(1, 26)], playoff: [t(2, 16), t(2, 23)], r16: [t(3, 9), t(3, 16)], qf: [t(4, 13), t(4, 20)], sf: [t(4, 27), t(5, 4)], final: nearest(day(y + 1, 6, 5), 6), finalE: nearest(day(y + 1, 5, 26), 3), finalC: nearest(day(y + 1, 6, 2), 3) };
}
const EU_WEEKS = new Map();
/** True when a midweek belongs to European football. */
export function euroWeek(d, y) { let s = EU_WEEKS.get(y); if (!s) { const e = euroDates(y); s = new Set([...e.league, ...e.playoff, ...e.r16, ...e.qf, ...e.sf].map(t => t - 1)); EU_WEEKS.set(y, s); } return s.has(onOrAfter(d - 6, 1)); }

/**
 * Pick `n` match rounds between two dates: weekends first, then midweeks where the season is too short for weekends alone.
 * Returns [{ day, mid }]. o: { from, to, year, off: [[from, to]] no matches, keep: [days] weekends reserved for cups, euro: avoid European midweeks }
 */
export function roundDays(n, o) {
  const free = d => !(o.off || []).some(([a, b]) => d >= a && d <= b) && !inWindow(d, o.year) && !inWindow(d, o.year - 1) && !(o.keep || []).some(k => Math.abs(k - d) < 3), wk = [], mid = [];
  for (let d = onOrAfter(o.from, 6); d <= o.to; d += 7) { if (free(d) && free(d + 1)) wk.push(d); const m = d + 4; if (m <= o.to && free(m) && !(o.keepMid || []).some(k => Math.abs(k - m) < 3) && !(o.euro !== false && euroWeek(m, o.year))) mid.push(m); }
  const even = (list, k) => (k >= list.length ? list : Array.from({ length: k }, (_, i) => list[Math.floor((i + 0.5) * list.length / k)]));
  let out;
  if (n <= wk.length) { // drop spare weekends in the middle of the season, keep the first and the last
    const drop = new Set(even(wk.slice(1, -1), wk.length - n)); out = wk.filter(d => !drop.has(d)).map(d => ({ day: d, mid: false }));
  } else out = [...wk.map(d => ({ day: d, mid: false })), ...even(mid, n - wk.length).map(d => ({ day: d, mid: true }))].sort((a, b) => a.day - b.day);
  for (let i = 0; out.length < n; i++) { const e = [...wk, ...mid][i % (wk.length + mid.length)] + 2; out.push({ day: e, mid: true }); if (out.length >= n) out.sort((a, b) => a.day - b.day); }
  return out;
}
