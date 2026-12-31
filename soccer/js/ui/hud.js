// hud.js - everything drawn over the live match: score, clock, player panel, radar, power bar, captions.
import { esc, FONT } from './draw.js';
import { store } from '../core/store.js';
import { PITCH } from '../sim/constants.js';
import { kitTone, colorDistance } from '../data/teams.js';

const lumOf = h => { const n = parseInt(h.slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };
export const inkOn = c => (lumOf(c) > 145 ? '#17201b' : '#ffffff');

export class Hud {
  constructor(root, input) {
    this.root = root; this.input = input; this.capT = 0; this.banT = 0;
    root.innerHTML = `<div class="sb"><div class="tm" data-t="0"></div><div class="sc"></div><div class="tm" data-t="1"></div><div class="ck"></div><div class="ad" hidden></div><div class="cards"></div></div>
      <div class="cap" role="status"></div><div class="pl me"><b></b><div class="en"><i></i><u></u></div></div><div class="pl op"><b></b></div>
      <canvas class="radar" width="428" height="284"></canvas><div class="pow" hidden><i></i></div><div class="hint" hidden></div><div class="keys"></div>
      <div class="rep" hidden></div><div class="banner"><div><div class="big"></div><div class="det"></div></div></div><div class="wipe"></div><button class="hud-btn">Pause</button>`;
    const q = s => root.querySelector(s);
    this.e = { tm: root.querySelectorAll('.tm'), sc: q('.sc'), ck: q('.ck'), ad: q('.ad'), cards: q('.cards'), cap: q('.cap'), me: q('.me b'), en: q('.en i'), fit: q('.en u'), mePanel: q('.me'), op: q('.op'), opb: q('.op b'), radar: q('.radar'), pow: q('.pow'), powi: q('.pow i'), hint: q('.hint'), keys: q('.keys'), rep: q('.rep'), ban: q('.banner'), big: q('.big'), det: q('.det'), wipe: q('.wipe'), pause: q('.hud-btn') };
    this.g = this.e.radar.getContext('2d'); this.cache = {};
  }
  start(m, ctl) {
    this.m = m; this.ctl = ctl; this.cache = {};
    m.teams.forEach((t, i) => { const e = this.e.tm[i]; e.textContent = t.data.short; e.style.setProperty('--c1', t.kit.a); e.style.setProperty('--c2', t.kit.b); });
    // Radar colours: each side's shirt, unless it would vanish against the green or blend with the other side.
    const dots = m.teams.map(t => [kitTone(t.kit), t.kit.a, t.kit.b, t.kit.num, '#ffffff', '#ff8a3c'].find(c => lumOf(c) > 78 && colorDistance(c, '#1c3a2a') > 95)); if (colorDistance(...dots) < 100) dots[1] = colorDistance(dots[0], '#ffffff') > 100 ? '#ffffff' : '#ff8a3c'; this.dot = dots;
    this.root.classList.toggle('touch', this.input.device === 'touch');
    this.e.mePanel.hidden = !ctl; this.capT = this.banT = 0; this.e.cap.classList.remove('on'); this.e.ban.classList.remove('on'); this.e.rep.hidden = true; this.hint(null);
  }
  set(el, key, v) { if (this.cache[key] !== v) { this.cache[key] = v; el.textContent = v; } }
  caption(text, sec = 2.6) { if (!store.settings.captions) return; this.e.cap.textContent = text; this.e.cap.classList.add('on'); this.capT = sec; }
  banner(big, title, sub, kit, sec = 3.6) { this.e.big.textContent = big; this.e.big.style.setProperty('--c1', kit?.a || '#17201b'); this.e.big.style.setProperty('--cn', kit ? inkOn(kit.a) : '#efe6d2'); this.e.det.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; this.e.ban.classList.add('on'); this.banT = sec; }
  quiet(on) { this.root.classList.toggle('quiet', on); }
  hideBanner() { this.e.ban.classList.remove('on'); this.banT = 0; }
  hint(html) { if (this.cache.hint === html) return; this.cache.hint = html; this.e.hint.hidden = !html; if (html) this.e.hint.innerHTML = html; }
  wipe() { const w = this.e.wipe; w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); }
  replay(on) { this.quiet(on); this.e.rep.hidden = !on; if (on) this.e.rep.innerHTML = `Replay<small>${this.input.device === 'touch' ? 'Tap to skip' : `<kbd>${esc(this.input.label('pass'))}</kbd> skips`}</small>`; }

  update(dt, view, playing) {
    const m = this.m; if (!m) return; const E = this.e, S = store.settings;
    if (this.capT > 0 && (this.capT -= dt) <= 0) E.cap.classList.remove('on');
    if (this.banT > 0 && (this.banT -= dt) <= 0) E.ban.classList.remove('on');
    this.set(E.sc, 'sc', `${m.teams[0].goals} – ${m.teams[1].goals}`);
    const base = m.half === 1 ? 45 : 90, c = Math.min(m.clock, base); this.set(E.ck, 'ck', `${String(Math.floor(c)).padStart(2, '0')}:${String(Math.floor(c % 1 * 60)).padStart(2, '0')}`);
    const ad = m.added ? `+${m.added}` : ''; if (this.cache.ad !== ad) { this.cache.ad = ad; E.ad.hidden = !ad; E.ad.textContent = ad; }
    const reds = m.teams.map(t => t.stats.red).join('|'); if (this.cache.reds !== reds) { this.cache.reds = reds; E.cards.innerHTML = '<i></i>'.repeat(m.teams[0].stats.red + m.teams[1].stats.red); }
    const p = this.ctl?.player;
    if (p) { const n = p.data.number + ' ' + p.name; if (this.cache.me !== n) { this.cache.me = n; E.me.innerHTML = `<span>${p.data.number}</span>${esc(p.name)}`; } E.en.style.transform = `scaleX(${(p.energy * p.fitness).toFixed(3)})`; E.fit.style.width = `${((1 - p.fitness) * 100).toFixed(1)}%`; }
    const o = m.ball.owner || m.ball.held, opp = o && (!this.ctl || o.team !== this.ctl.team) ? o : this.lastOp; if (opp && opp !== this.lastOp) { this.lastOp = opp; E.opb.innerHTML = `<span>${opp.data.number}</span>${esc(opp.name)}`; }
    // Power bar rides under the active player's marker.
    const pw = this.ctl?.charge && playing ? this.ctl.power : -1; E.pow.hidden = pw < 0;
    if (pw >= 0) { const at = m.phase === 'ready' ? m.restart.taker : p, w = view.where(at), s = view.project(w.x, 2.35, w.z); E.pow.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - 34).toFixed(1)}px)`; E.powi.style.width = `${(pw * 100).toFixed(0)}%`; E.powi.classList.toggle('hot', pw > 0.84); }
    if (S.radar !== !E.radar.hidden) E.radar.hidden = !S.radar;
    if (S.radar) this.drawRadar();
    this.keys();
  }

  /** A short reminder of the controls, matched to what the player can do right now. */
  keys() {
    const S = store.settings, show = this.ctl && this.input.device !== 'touch' && S.keyHints !== false; if (this.cache.kh !== show) { this.cache.kh = show; this.e.keys.hidden = !show; } if (!show) return;
    const m = this.m, o = m.ball.owner || m.ball.held, d = o ? o.team !== this.ctl.team : m.passTo ? m.passTo.team !== this.ctl.team : false, k = (d ? 'd' : 'a') + this.input.device + (m.phase === 'ready' ? 'r' : ''); if (this.cache.kk === k) return; this.cache.kk = k;
    const L = d ? [['pass', 'Contain'], ['shoot', 'Tackle'], ['lob', 'Slide'], ['switch', 'Switch player'], ['sprint', 'Sprint']] : [['pass', 'Pass'], ['shoot', 'Shoot'], ['lob', 'Lob / cross'], ['through', 'Through ball'], ['sprint', 'Sprint']];
    this.e.keys.innerHTML = L.map(([b, t]) => `<div>${t} <kbd>${esc(this.input.label(b))}</kbd></div>`).join('');
  }

  drawRadar() {
    const g = this.g, m = this.m, W = 428, H = 284, sx = W / (PITCH.L + 6), sy = H / (PITCH.W + 6), X = x => W / 2 + x * sx, Y = z => H / 2 + z * sy; g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(12,28,19,.55)'; g.fillRect(X(-52.5), Y(-34), 105 * sx, 68 * sy); g.strokeStyle = 'rgba(239,230,210,.5)'; g.lineWidth = 2; g.strokeRect(X(-52.5), Y(-34), 105 * sx, 68 * sy);
    g.beginPath(); g.moveTo(X(0), Y(-34)); g.lineTo(X(0), Y(34)); g.stroke(); g.beginPath(); g.arc(X(0), Y(0), 9.15 * sx, 0, 7); g.stroke(); for (const s of [-1, 1]) g.strokeRect(X(s > 0 ? 36 : -52.5), Y(-20.16), 16.5 * sx, 40.32 * sy);
    for (const p of m.players) { if (!p.active) continue; const on = p === this.ctl?.player; g.beginPath(); g.arc(X(p.x), Y(p.z), on ? 9 : 7, 0, 7); g.fillStyle = this.dot[p.team.side]; g.fill(); g.lineWidth = on ? 4 : 1.5; g.strokeStyle = on ? '#ffd92e' : 'rgba(0,0,0,.65)'; g.stroke(); }
    const b = m.ball; g.beginPath(); g.arc(X(b.x), Y(b.z), 5, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke();
  }
}
