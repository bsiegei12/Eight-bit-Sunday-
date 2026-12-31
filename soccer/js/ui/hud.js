// hud.js - everything drawn over the live match: score, clock, player panels, radar, power bar, captions, line-ups.
import { h, esc, clubVars, contrast, inkOn } from './dom.js';
import { crest, boardPos, face } from './parts.js';
import { store } from '../core/store.js';
import { PITCH } from '../sim/constants.js';
import { kitTone, colorDistance } from '../data/teams.js';

export class Hud {
  constructor(root, input) {
    this.root = root; this.input = input; this.capT = 0; this.banT = 0; const el = (sel, ...k) => h(sel, ...k);
    this.e = {
      a: el('div.tm.a'), b: el('div.tm.b'), sc: el('div.sc'), ck: el('div.ck'), ad: el('div.ad', { hidden: true }), sbt: el('div.sbt'), pens: el('div.pens', { hidden: true }), cap: el('div.cap', { role: 'status' }),
      me: el('b'), fatigue: el('u'), energy: el('i'), note: el('small'), op: el('b'), radar: el('canvas.radar', { width: 428, height: 284 }), powi: el('i'), hint: el('div.hint', { hidden: true }), keys: el('div.keys'), rep: el('div.rep', { hidden: true }),
      big: el('div.big'), pic: el('div.pic', { hidden: true }), det: el('div.det'), fact: el('div.fact', { hidden: true }), wipe: el('div.wipe'), teams: el('div.teams'), pause: el('button.hud-btn', { tabindex: -1, 'aria-label': 'Pause' }, 'Pause'),
    };
    const E = this.e; E.en = h('div.en', E.energy, E.fatigue); E.mr = h('span.mr', { hidden: true }); E.jobs = h('ul.jobs', { hidden: true }); E.mePanel = h('div.who.me', E.jobs, h('div.nm', E.me, E.mr), E.en, E.note); E.pow = h('div.pow', { hidden: true }, E.powi); E.ban = h('div.lower', E.big, E.pic, E.det);
    root.append(h('div.sb', E.a, E.sc, E.b, E.ck, E.ad), E.sbt, E.pens, E.cap, E.mePanel, h('div.who.op', E.op), E.radar, E.pow, E.hint, E.keys, E.rep, E.ban, E.fact, E.teams, E.wipe, E.pause);
    E.pause.addEventListener('click', () => E.pause.blur()); this.g = E.radar.getContext('2d'); this.cache = {};
  }
  start(m, ctl, spec = {}) {
    this.m = m; this.ctl = ctl; this.cache = {}; this.spec = spec; const E = this.e;
    m.teams.forEach((t, i) => { const e = E[i ? 'b' : 'a']; e.replaceChildren(document.createTextNode(t.data.short), h('span.rc')); for (const [k, v] of Object.entries(clubVars({ kit: t.kit }))) e.style.setProperty(k, v); });
    // Radar colours: each side's shirt, unless it would vanish against the green or blend with the other side.
    const dots = m.teams.map(t => [kitTone(t.kit), t.kit.a, t.kit.b, t.kit.num, '#ffffff', '#ff8a3c'].find(c => contrast(c, '#10291d') > 2.6 && colorDistance(c, '#1c3a2a') > 95)); if (colorDistance(...dots) < 100) dots[1] = colorDistance(dots[0], '#ffffff') > 100 ? '#ffffff' : '#ff8a3c'; this.dot = dots;
    this.root.classList.toggle('touch', this.input.device === 'touch'); E.mePanel.hidden = !ctl; this.dress(E.mePanel, (ctl?.team || m.teams[0]).kit); this.dress(E.op.parentElement, (ctl?.team.opp || m.teams[1]).kit); this.dress(E.wipe, m.teams[0].kit);
    E.sbt.textContent = spec.title || ''; E.pens.hidden = true; E.mr.hidden = E.jobs.hidden = true; this.meT = 0; E.op.textContent = ''; this.lastOp = null; this.capT = this.banT = this.factT = 0; E.fact.hidden = true; for (const t of m.teams) for (const p of t.active) face(p.data, { team: t.data, kit: p.isGK ? null : t.kit, size: 8 }).keep = true; for (const q of [E.cap, E.ban, E.teams]) q.classList.remove('on'); E.rep.hidden = true; this.hint(null);
  }
  /** Rating so far and what the manager has asked for. Only when the user is one player of a career. */
  mine(dt) {
    const E = this.e, f = this.spec.me; this.meT = f ? (this.meT ?? 0) - dt : 1; if (this.meT > 0) return; this.meT = 0.8; const q = f?.(); if (!q) return;
    const r = q.rating.toFixed(1), key = r + q.jobs.map(j => +j.ok).join(''); if (this.cache.mine === key) return; this.cache.mine = key; E.mr.hidden = E.jobs.hidden = false; E.mr.textContent = r; E.mr.className = 'mr ' + (q.rating >= 8 ? 'a' : q.rating >= 7 ? 'b' : q.rating >= 6 ? 'c' : 'd');
    E.jobs.replaceChildren(...q.jobs.map(j => h('li', { class: j.ok ? 'ok' : '' }, h('i'), j.text)));
  }
  dress(el, kit) { for (const [k, v] of Object.entries(clubVars({ kit }))) el.style.setProperty(k, v); }
  set(el, key, v) { if (this.cache[key] !== v) { this.cache[key] = v; el.textContent = v; } }
  caption(text, sec = 2.6, force = false) { if (!store.settings.captions && !force) return; this.e.cap.textContent = text; this.e.cap.classList.add('on'); this.capT = sec; }
  /** The lower third. big: one or two words, title and sub: the detail. */
  banner(big, title, sub, kit, sec = 3.6, who = null) { const E = this.e; this.dress(E.ban, kit?.b ? kit : { a: kit?.a || '#eef4f2', b: kit?.a || '#eef4f2', num: inkOn(kit?.a || '#eef4f2'), pattern: 'plain' }); E.big.textContent = big; E.big.hidden = !big; E.pic.replaceChildren(who ? face(who.data, { team: who.team.data, kit: who.isGK ? null : who.team.kit, size: 132 }) : ''); E.pic.hidden = !who; E.ban.classList.remove('sub'); E.det.replaceChildren(h('b', title), sub ? h('span', sub) : ''); E.ban.classList.add('on'); this.banT = sec; }
  hideBanner() { this.e.ban.classList.remove('on'); this.banT = 0; }
  /** A line-up graphic for one side, or null to clear it. */
  /** The fourth official's board. */
  change(team, on, off, hurt) {
    this.banner('', `${on.name} comes on`, `${off.name} goes off${hurt ? ' injured' : ''}. ${team.data.name}`, team.kit, 3.6, on); const E = this.e; E.ban.classList.add('sub'); E.big.hidden = false; E.big.replaceChildren(h('i.on', on.data.number), h('i.off', off.data.number));
  }
  fact(teams, rows) { const E = this.e; E.fact.replaceChildren(h('table', h('tr', h('td', teams[0].data.short), h('td'), h('td', teams[1].data.short)), rows.map(([k, a, b]) => h('tr', h('td', a), h('th', k), h('td', b))))); E.fact.hidden = false; this.factT = 4.2; }
  lineup(t) { const T = this.e.teams; T.classList.toggle('on', !!t); if (!t) return; this.dress(T, t.kit); const xi = t.active.slice().sort((a, b) => a.index - b.index), board = h('div.form11', xi.map(p => { const q = boardPos(p.slot); return h('figure', { style: { left: q.left + '%', top: q.top + '%' } }, face(p.data, { team: t.data, kit: p.isGK ? null : t.kit, size: 160 }), h('figcaption', p.data.last || p.name)); })); T.replaceChildren(h('div.in', h('header', crest(t.data, 44), h('div', h('b', t.data.name), h('small', `${t.formation}${this.spec.managers?.[t.side] ? '. Manager: ' + this.spec.managers[t.side] : ''}`))), h('ol', xi.map(p => h('li', h('i', p.data.number), h('b', `${p.data.first ? p.data.first + ' ' : ''}${p.data.last || p.name}${p.id === t.captain ? ' (C)' : ''}`), h('span', p.slot.pos))))), board); }
  quiet(on) { this.root.classList.toggle('quiet', on); }
  hint(html) { if (this.cache.hint === html) return; this.cache.hint = html; this.e.hint.hidden = !html; if (html) this.e.hint.innerHTML = html; }
  wipe(kit) { const w = this.e.wipe; if (kit) this.dress(w, kit); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); }
  replay(on) { this.quiet(on); this.e.rep.hidden = !on; if (on) this.e.rep.innerHTML = `Replay<small>${this.input.device === 'touch' ? 'Tap to skip' : `<kbd>${esc(this.input.label('pass'))}</kbd> to skip`}</small>`; }
  tag(p) { return [h('span', p.data.number), document.createTextNode(p.name)]; }

  update(dt, view, playing) {
    const m = this.m; if (!m) return; const E = this.e, S = store.settings;
    if (this.capT > 0 && (this.capT -= dt) <= 0) E.cap.classList.remove('on');
    if (this.banT > 0 && (this.banT -= dt) <= 0) E.ban.classList.remove('on');
    if (this.factT > 0 && (this.factT -= dt) <= 0) E.fact.hidden = true;
    this.set(E.sc, 'sc', `${m.teams[0].goals}–${m.teams[1].goals}`);
    const c = Math.min(m.clock, m.halfEnd); this.set(E.ck, 'ck', m.shootout ? 'Pens' : `${String(Math.floor(c)).padStart(2, '0')}:${String(Math.floor(c % 1 * 60)).padStart(2, '0')}`);
    const ad = m.added && !m.shootout ? `+${m.added}` : ''; if (this.cache.ad !== ad) { this.cache.ad = ad; E.ad.hidden = !ad; E.ad.textContent = ad; }
    m.teams.forEach((t, i) => { const n = t.stats.red, k = 'red' + i; if (this.cache[k] !== n) { this.cache[k] = n; (i ? E.b : E.a).querySelector('.rc').innerHTML = '<i></i>'.repeat(n); } });
    const pk = m.shootout ? m.shootout.taken.map(t => t.map(x => +x).join('')).join('|') : ''; if (this.cache.pk !== pk) { this.cache.pk = pk; E.pens.hidden = !m.shootout; E.sbt.hidden = !!m.shootout; if (m.shootout) E.pens.replaceChildren(...m.teams.map((t, i) => { const k = m.shootout.taken[i], n = Math.max(5, k.length, m.shootout.taken[1 - i].length); return h('div', h('b', t.data.short), Array.from({ length: n }, (_, j) => h('i', { class: k[j] === undefined ? '' : k[j] ? 'y' : 'n' }))); })); }
    const p = this.ctl?.player; if (this.spec.me && playing) this.mine(dt);
    if (p) {
      if (this.cache.me !== p.id) { this.cache.me = p.id; E.me.replaceChildren(...this.tag(p)); } E.energy.style.transform = `scaleX(${(p.energy * p.fitness).toFixed(3)})`; E.fatigue.style.width = `${((1 - p.fitness) * 100).toFixed(1)}%`;
      const low = p.energy * p.fitness < 0.3; if (this.cache.low !== low) { this.cache.low = low; E.en.classList.toggle('low', low); } this.set(E.note, 'note', p.injury ? 'Carrying a knock' : p.yellow ? 'Booked' : '');
    }
    const o = m.ball.owner || m.ball.held, opp = o && (!this.ctl || o.team !== this.ctl.team) ? o : this.lastOp; if (opp && opp !== this.lastOp) { this.lastOp = opp; E.op.replaceChildren(...this.tag(opp).reverse()); }
    // Power bar rides over the active player.
    const pw = this.ctl?.charge && playing ? this.ctl.power : -1; E.pow.hidden = pw < 0;
    if (pw >= 0) { const at = m.phase === 'ready' ? m.restart.taker : p, w = view.where(at), s = view.project(w.x, 2.35, w.z); E.pow.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - 34).toFixed(1)}px)`; E.powi.style.width = `${(pw * 100).toFixed(0)}%`; E.powi.className = pw > 0.84 ? 'hot' : pw > 0.52 ? 'good' : ''; }
    if (S.radar === E.radar.hidden) E.radar.hidden = !S.radar; if (S.radar) this.drawRadar();
    this.keys();
  }

  /** A short reminder of the controls, matched to what the player can do right now. */
  keys() {
    const S = store.settings, show = !!this.ctl && this.input.device !== 'touch' && S.keyHints !== false; if (this.cache.kh !== show) { this.cache.kh = show; this.e.keys.hidden = !show; } if (!show) return;
    const m = this.m, o = m.ball.owner || m.ball.held, d = o ? o.team !== this.ctl.team : m.passTo ? m.passTo.team !== this.ctl.team : false, k = (d ? 'd' : 'a') + this.input.device + (m.phase === 'ready' ? 'r' : ''); if (this.cache.kk === k) return; this.cache.kk = k;
    const L = d ? [['pass', 'Contain'], ['shoot', 'Tackle'], ['lob', 'Slide'], ['switch', 'Switch player'], ['sprint', 'Sprint']] : [['pass', 'Pass'], ['shoot', 'Shoot'], ['lob', 'Lob or cross'], ['through', 'Through ball'], ['sprint', 'Sprint']];
    this.e.keys.replaceChildren(...L.map(([b, t]) => h('div', t, h('kbd', this.input.label(b)))));
  }

  drawRadar() {
    const g = this.g, m = this.m, W = 428, H = 284, sx = W / (PITCH.L + 6), sy = H / (PITCH.W + 6), X = x => W / 2 + x * sx, Y = z => H / 2 + z * sy; g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(8,18,15,.58)'; g.fillRect(X(-52.5), Y(-34), 105 * sx, 68 * sy); g.strokeStyle = 'rgba(238,244,242,.42)'; g.lineWidth = 2; g.strokeRect(X(-52.5), Y(-34), 105 * sx, 68 * sy);
    g.beginPath(); g.moveTo(X(0), Y(-34)); g.lineTo(X(0), Y(34)); g.stroke(); g.beginPath(); g.arc(X(0), Y(0), 9.15 * sx, 0, 7); g.stroke(); for (const s of [-1, 1]) g.strokeRect(X(s > 0 ? 36 : -52.5), Y(-20.16), 16.5 * sx, 40.32 * sy);
    for (const p of m.players) { if (!p.active) continue; const on = p === this.ctl?.player; g.beginPath(); g.arc(X(p.x), Y(p.z), on ? 9 : 7, 0, 7); g.fillStyle = this.dot[p.team.side]; g.fill(); g.lineWidth = on ? 4 : 1.5; g.strokeStyle = on ? '#ffd92e' : 'rgba(0,0,0,.65)'; g.stroke(); }
    const b = m.ball; g.beginPath(); g.arc(X(b.x), Y(b.z), 5, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke();
  }
}
