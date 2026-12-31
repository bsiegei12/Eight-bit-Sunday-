// audio.js - every sound is synthesised here with WebAudio: crowd bed, reactions, whistle, ball, woodwork, net.
import { clamp, clamp01, lerp } from '../core/math.js';
import { store } from '../core/store.js';

export class Audio {
  constructor() { this.ctx = null; this.mood = 0.25; this.moodNow = 0.25; this.nextClap = 12; this.t = 0; }
  /** Browsers only allow sound after a click or key press. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC(); } catch { return; }
    const c = this.ctx; this.master = c.createGain(); this.crowd = c.createGain(); this.fx = c.createGain();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; this.crowd.connect(this.master); this.fx.connect(this.master); this.master.connect(comp); comp.connect(c.destination);
    this.noise = this.makeNoise(4, 0.0); this.brown = this.makeNoise(7, 0.93); this.voices = this.makeVoices(9);
    // The bed: rumble, a mid "murmur" made of many short voice-like grains, and air.
    this.bed = c.createGain(); this.bed.gain.value = 0; this.bed.connect(this.crowd);
    this.loop(this.brown, 'lowpass', 420, 0.5, 0.5, this.bed); this.murmur = this.loop(this.voices, 'bandpass', 620, 0.45, 0.9, this.bed); this.loop(this.noise, 'bandpass', 1500, 0.4, 0.035, this.bed);
    this.roar = c.createGain(); this.roar.gain.value = 0; this.roar.connect(this.crowd);
    this.loop(this.voices, 'bandpass', 900, 0.5, 1.6, this.roar, 1.28); this.loop(this.noise, 'bandpass', 1100, 0.6, 0.35, this.roar); this.loop(this.brown, 'lowpass', 700, 0.5, 0.6, this.roar, 1.4);
    this.rain = c.createGain(); this.rain.gain.value = 0; this.rain.connect(this.fx); this.loop(this.noise, 'bandpass', 3400, 0.35, 0.16, this.rain); this.loop(this.brown, 'lowpass', 900, 0.4, 0.22, this.rain, 1.3);
    this.applyVolumes();
  }
  weather(amount) { if (this.ctx) this.rain.gain.setTargetAtTime(amount * 0.55, this.ctx.currentTime, 0.4); }
  applyVolumes() { if (!this.ctx) return; const s = store.settings; this.master.gain.value = s.master; this.crowd.gain.value = s.crowd * 0.55; this.fx.gain.value = s.effects; }
  makeNoise(sec, brown) { const c = this.ctx, b = c.createBuffer(2, sec * c.sampleRate, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = brown ? l * brown + w * (1 - brown) : w; d[i] = brown ? l * 3.2 : w; } const f = 0.25 * c.sampleRate; for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[d.length - f + i | 0] * (1 - k); } } return b; }
  /** Thousands of short voiced grains at random pitches: from a distance it reads as a crowd. */
  makeVoices(sec) {
    const c = this.ctx, sr = c.sampleRate, b = c.createBuffer(2, sec * sr, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch), n = d.length;
      for (let g = 0; g < 620; g++) { const f = 110 * 2 ** (Math.random() * 1.7), len = (0.18 + Math.random() * 0.7) * sr | 0, st = Math.random() * n | 0, a = 0.05 + Math.random() * 0.07, bend = (Math.random() - 0.5) * 0.25, h = 3 + (Math.random() * 5 | 0); let ph = Math.random() * 6; for (let i = 0; i < len; i++) { const k = i / len; ph += f * (1 + bend * k) / sr * 6.283; const e = Math.sin(k * Math.PI); d[(st + i) % n] += a * e * (Math.sin(ph) + 0.55 * Math.sin(ph * 2) + 0.4 * Math.sin(ph * h) + 0.22 * Math.sin(ph * (h + 1))); } }
    }
    return b;
  }
  loop(buf, type, f, q, g, out, rate = 1) { const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), gn = c.createGain(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; fl.type = type; fl.frequency.value = f; fl.Q.value = q; gn.gain.value = g; s.connect(fl); fl.connect(gn); gn.connect(out); s.start(0, Math.random() * buf.duration); return { gn, fl }; }

  /** level 0..1 of excitement from the match. on=false fades the ground out for menus. */
  update(dt, level, on = 1) {
    if (!this.ctx) return; this.t += dt;
    this.mood = level; this.moodNow = lerp(this.moodNow, level, 1 - Math.exp(-dt * (level > this.moodNow ? 2.5 : 0.7)));
    const wob = 0.86 + 0.14 * Math.sin(this.t * 0.9) * Math.sin(this.t * 0.37 + 1);
    this.bed.gain.setTargetAtTime(on * wob * lerp(0.35, 1.1, this.moodNow), this.ctx.currentTime, 0.12);
    this.murmur.fl.frequency.setTargetAtTime(lerp(480, 980, this.moodNow), this.ctx.currentTime, 0.2);
    this.nextClap -= dt * on; if (this.nextClap < 0) { this.nextClap = 22 + Math.random() * 30; if (on > 0.6) this.rhythm(); }
  }
  swell(amount, up, hold, down) { if (!this.ctx) return; const g = this.roar.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, g.value), t); g.linearRampToValueAtTime(amount, t + up); g.setValueAtTime(amount, t + up + hold); g.exponentialRampToValueAtTime(0.001, t + up + hold + down); g.setValueAtTime(0, t + up + hold + down + 0.01); }
  burst(dest, t, dur, vol, type, f0, f1, q = 1) { const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, Math.random() * 3); s.stop(t + dur + 0.02); }
  tone(dest, t, dur, vol, f0, f1, type = 'sine') { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02); }
  /** A stand clapping together: soft, spread out, never quite in time. */
  rhythm() { const t0 = this.ctx.currentTime + 0.2, beat = 0.27, pat = [0, 1.5, 3, 4, 5, 8, 9.5, 11, 12, 13]; for (const p of pat) for (let k = 0; k < 7; k++) this.burst(this.crowd, t0 + p * beat + Math.random() * 0.05, 0.07, 0.11, 'bandpass', 1300 + Math.random() * 500, 900, 1.4); }

  whistle(kind = 'short') {
    if (!this.ctx) return; const c = this.ctx, blow = (t, d, v = 0.13) => {
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.02); g.gain.setValueAtTime(v, t + d - 0.05); g.gain.linearRampToValueAtTime(0.0001, t + d); g.connect(this.fx);
      const am = c.createGain(); am.gain.value = 0.62; am.connect(g); const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 34; lg.gain.value = 0.38; lfo.connect(lg); lg.connect(am.gain); lfo.start(t); lfo.stop(t + d);
      for (const f of [2780, 3010, 5600]) { const o = c.createOscillator(), og = c.createGain(); o.frequency.setValueAtTime(f * 0.96, t); o.frequency.linearRampToValueAtTime(f, t + 0.05); og.gain.value = f > 5000 ? 0.12 : 0.5; o.connect(og); og.connect(am); o.start(t); o.stop(t + d); }
      this.burst(g, t, d, 0.35, 'bandpass', 3000, 2900, 3);
    }; const t = c.currentTime + 0.01;
    if (kind === 'short') blow(t, 0.22); else if (kind === 'long') blow(t, 0.75); else if (kind === 'half') { blow(t, 0.3); blow(t + 0.42, 0.9); } else if (kind === 'full') { blow(t, 0.3); blow(t + 0.42, 0.3); blow(t + 0.84, 1.3); } else blow(t, 0.42, 0.16);
  }
  kick(speed, first) { if (!this.ctx) return; const t = this.ctx.currentTime, v = clamp(speed / 30, 0.08, 1); this.tone(this.fx, t, 0.09 + v * 0.05, 0.3 + v * 0.75, 150 + v * 70, 52); this.burst(this.fx, t, 0.03 + v * 0.03, 0.12 + v * 0.4, 'bandpass', 1800 + v * 1400, 700, 0.8); }
  touch(v) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(this.fx, t, 0.05, 0.05 + v * 0.18, 190, 85); this.burst(this.fx, t, 0.02, 0.03 + v * 0.06, 'bandpass', 1500, 900); }
  bounce(v) { if (!this.ctx || v < 1.2) return; const t = this.ctx.currentTime, k = clamp01(v / 12); this.tone(this.fx, t, 0.07, 0.05 + k * 0.28, 175, 70); }
  post(v) { if (!this.ctx) return; const t = this.ctx.currentTime, k = 0.25 + clamp01(v / 30) * 0.4; for (const [f, d, a] of [[412, 0.9, 1], [1033, 0.6, 0.6], [1790, 0.4, 0.4], [2710, 0.22, 0.3]]) this.tone(this.fx, t, d, k * a * 0.5, f, f * 0.995); this.burst(this.fx, t, 0.03, 0.5, 'highpass', 2500, 1800); }
  net(v) { if (!this.ctx) return; this.burst(this.fx, this.ctx.currentTime, 0.34, 0.16 + clamp01(v / 30) * 0.24, 'bandpass', 3600, 1100, 0.7); }
  thud(k) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(this.fx, t, 0.12, 0.35 * k, 120, 45); this.burst(this.fx, t, 0.16, 0.16 * k, 'lowpass', 1400, 300); }
  slide() { if (!this.ctx) return; this.burst(this.fx, this.ctx.currentTime, 0.45, 0.2, 'bandpass', 2600, 700, 0.6); }
  ui(kind) { if (!this.ctx) return; const t = this.ctx.currentTime; if (kind === 'move') this.tone(this.fx, t, 0.035, 0.05, 620, 540, 'triangle'); else if (kind === 'ok') { this.tone(this.fx, t, 0.06, 0.1, 520, 780, 'triangle'); } else this.tone(this.fx, t, 0.07, 0.08, 480, 300, 'triangle'); }

  /** Match events. `mine` = +1 home side benefits, -1 away side. */
  event(e, m) {
    if (!this.ctx) return;
    switch (e.type) {
      case 'kick': this.kick(e.speed, e.first); if (e.shot) this.swell(0.35, 0.18, 0.15, 1.1); break;
      case 'touch': if (e.hard) this.touch(clamp01(e.hard / 20)); else if (e.soft) this.touch(0.05); break;
      case 'bounce': this.bounce(e.v ?? e.speed ?? 3); break;
      case 'post': this.post(e.speed ?? 20); this.swell(0.75, 0.12, 0.3, 1.8); break;
      case 'net': this.net(e.speed ?? 15); break;
      case 'save': this.thud(0.7); this.swell(e.stretch > 0.4 ? 0.8 : 0.45, 0.12, 0.3, 1.9); break;
      case 'gather': this.thud(0.3); break;
      case 'block': this.thud(0.6); break;
      case 'tackle': this.thud(0.55); if (e.slide) this.slide(); if (e.p.team.side === 0) this.swell(0.3, 0.15, 0.1, 0.9); break;
      case 'contact': if (e.sev > 0.35) this.thud(0.8); break;
      case 'dive': this.slide(); break;
      case 'foul': this.whistle(e.card ? 'long' : 'mid'); this.swell(e.p.team.side === 0 ? 0.25 : 0.7, 0.2, 0.5, 1.6); break;
      case 'offside': this.whistle('mid'); break;
      case 'miss': if (e.near || e.xg > 0.12) this.swell(0.7, 0.14, 0.35, 2.2); break;
      case 'goal': this.swell(e.team.side === 0 ? 1.5 : 0.65, 0.12, e.team.side === 0 ? 3.4 : 1.6, 5); break;
      case 'halftime': this.whistle('half'); this.swell(0.5, 0.4, 0.8, 3); break;
      case 'fulltime': this.whistle('full'); this.swell(0.9, 0.4, 2, 5); break;
    }
  }

  say(text, urgent) {
    if (!store.settings.voice || !window.speechSynthesis) return;
    const s = speechSynthesis; if (s.speaking) { if (!urgent) return; s.cancel(); }
    const u = new SpeechSynthesisUtterance(text); u.rate = urgent ? 1.18 : 1.06; u.pitch = urgent ? 1.15 : 1; u.volume = store.settings.master; const v = s.getVoices().find(q => /en-GB/i.test(q.lang)) || s.getVoices().find(q => /^en/i.test(q.lang)); if (v) u.voice = v; s.speak(u);
  }
  hush() { try { window.speechSynthesis?.cancel(); } catch { /* unsupported */ } }
}
