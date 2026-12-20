/* audio.js — WebAudio chiptune: synthesized sound effects and a 4-channel music sequencer with original tunes.
   Nothing plays until the first key press or tap (browsers block audio before that). */
'use strict';

const SND = (() => {
  let ac = null, master = null, musG = null, sfxG = null, noiseBuf = null, waves = {};
  const vol = Object.assign({ music: 0.55, sfx: 0.8, mute: false }, Store.get('vol', {}));
  const last = {};

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; return; }
    master = ac.createGain(); master.connect(ac.destination);
    musG = ac.createGain(); musG.connect(master);
    sfxG = ac.createGain(); sfxG.connect(master);
    applyVol();
    const n = ac.sampleRate; noiseBuf = ac.createBuffer(1, n, n);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    for (const duty of [0.125, 0.25, 0.5]) {
      const N = 40, re = new Float32Array(N), im = new Float32Array(N);
      for (let k = 1; k < N; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(Math.PI * k * duty);
      waves[duty] = ac.createPeriodicWave(re, im);
    }
    if (pending) { const p = pending; pending = null; play(p); }
  }
  function applyVol() {
    if (!ac) return;
    master.gain.value = vol.mute ? 0 : 0.9;
    musG.gain.value = vol.music * 0.5;
    sfxG.gain.value = vol.sfx * 0.7;
  }
  function osc(type, f, t) {
    const o = ac.createOscillator();
    if (type === 'p12' || type === 'p25') o.setPeriodicWave(waves[type === 'p12' ? 0.125 : 0.25]); else o.type = type;
    o.frequency.setValueAtTime(f, t); return o;
  }
  function tone(f0, f1, dur, type = 'square', v = 0.2, delay = 0, out = sfxG) {
    if (!ac) return;
    const t = ac.currentTime + delay, o = osc(type, f0, t), g = ac.createGain();
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, v = 0.2, ftype = 'lowpass', f0 = 2000, f1 = 0, delay = 0, out = sfxG) {
    if (!ac) return;
    const t = ac.currentTime + delay, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; fl.type = ftype; fl.frequency.setValueAtTime(f0, t);
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
  }

  const FX = {
    hit: () => { noise(0.07, 0.35, 'bandpass', 1800, 600); tone(190, 70, 0.08, 'square', 0.12); },
    hit2: () => { noise(0.16, 0.5, 'lowpass', 1600, 200); tone(130, 40, 0.16, 'square', 0.18); },
    block: () => { tone(1100, 800, 0.06, 'square', 0.08); tone(2200, 0, 0.05, 'triangle', 0.06); },
    whiff: () => noise(0.08, 0.12, 'bandpass', 900, 3000),
    jump: () => tone(260, 520, 0.08, 'p25', 0.06),
    land: () => noise(0.05, 0.12, 'lowpass', 500),
    shoot: () => { tone(1000, 180, 0.16, 'p25', 0.1); noise(0.06, 0.08, 'highpass', 3000); },
    beam: () => { tone(110, 90, 0.9, 'sawtooth', 0.1); tone(220, 180, 0.9, 'p25', 0.06); noise(0.9, 0.08, 'bandpass', 2000, 800); },
    boom: () => { noise(0.6, 0.55, 'lowpass', 1200, 60); tone(90, 30, 0.5, 'sine', 0.35); },
    thunder: () => { noise(0.08, 0.5, 'highpass', 2500); noise(0.9, 0.45, 'lowpass', 900, 80, 0.05); tone(60, 30, 0.6, 'sine', 0.3, 0.05); },
    shield: () => { tone(1300, 1700, 0.08, 'triangle', 0.12); tone(2600, 0, 0.1, 'p12', 0.05, 0.03); },
    magic: () => [660, 880, 1320].forEach((f, i) => tone(f, f * 1.02, 0.09, 'p25', 0.07, i * 0.04)),
    dark: () => { tone(220, 110, 0.35, 'p12', 0.1); tone(330, 160, 0.35, 'p25', 0.06, 0.02); },
    ko: () => { tone(700, 90, 0.45, 'square', 0.14); noise(0.5, 0.35, 'lowpass', 900, 80, 0.05); },
    ult: () => { tone(160, 1300, 0.55, 'p25', 0.13); tone(240, 1950, 0.55, 'p12', 0.07); noise(0.5, 0.15, 'highpass', 800, 6000); },
    move: () => tone(700, 0, 0.035, 'p25', 0.05),
    select: () => { tone(880, 0, 0.05, 'square', 0.07); tone(1320, 0, 0.07, 'square', 0.07, 0.05); },
    back: () => tone(440, 260, 0.08, 'p25', 0.07),
    start: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0, 0.12, 'square', 0.08, i * 0.07)),
    beep: () => tone(880, 0, 0.1, 'square', 0.09),
    go: () => { tone(1320, 0, 0.3, 'square', 0.1); tone(660, 0, 0.3, 'p25', 0.08); },
    tick: () => tone(1800, 0, 0.03, 'square', 0.05),
    alarm: () => { tone(900, 600, 0.18, 'square', 0.08); tone(900, 600, 0.18, 'square', 0.08, 0.2); },
    charge: () => tone(300, 900, 0.3, 'p12', 0.06),
    defuse: () => [523, 784, 1046, 1568].forEach((f, i) => tone(f, 0, 0.1, 'p25', 0.08, i * 0.06)),
    heal: () => [523, 659, 784].forEach((f, i) => tone(f, 0, 0.12, 'triangle', 0.1, i * 0.06)),
    roar: () => { noise(0.5, 0.4, 'lowpass', 700, 150); tone(90, 60, 0.5, 'sawtooth', 0.12); },
    teleport: () => { tone(1500, 200, 0.12, 'sine', 0.12); tone(200, 1500, 0.14, 'sine', 0.1, 0.12); },
    web: () => { noise(0.06, 0.15, 'highpass', 4000); tone(1500, 900, 0.05, 'p12', 0.05); },
    fire: () => noise(0.35, 0.25, 'bandpass', 900, 400),
    summon: () => [196, 247, 294, 392].forEach((f, i) => tone(f, 0, 0.1, 'p25', 0.08, i * 0.06)),
    grow: () => tone(120, 60, 0.6, 'sawtooth', 0.12),
    snap: () => { tone(2400, 0, 0.04, 'square', 0.15); noise(0.04, 0.3, 'highpass', 5000); noise(1.4, 0.18, 'bandpass', 1200, 300, 0.2); },
    coin: () => { tone(988, 0, 0.06, 'square', 0.07); tone(1319, 0, 0.12, 'square', 0.07, 0.06); },
  };
  function sfx(name) {
    if (!ac || !FX[name]) return;
    const now = performance.now();
    if (last[name] && now - last[name] < 45) return;
    last[name] = now; FX[name]();
  }

  /* ---------- music: 16th-note steps. Notes like C4 / D#5 start a note, '-' holds it, '.' is a rest. Drums: k kick, s snare, h hat. */
  const R = n => n;
  const TR = {
    title: { bpm: 112, lead: [
      'C5 - - - G4 - - C5 E5 - - - D5 - C5 -', 'A4 - - - - - E5 - D5 - C5 - B4 - A4 -', 'F4 - A4 - C5 - - - F5 - - - E5 - D5 -', 'D5 - - - G4 - - - B4 - D5 - G5 - - -',
      'E5 - - - C5 - - E5 G5 - - - E5 - C5 -', 'B4 - - - G4 - B4 - E5 - - - D5 - B4 -', 'C5 - - - A4 - C5 - F5 - - - A5 - G5 -', 'G5 - - - - - - - D5 - G4 - B4 - D5 -'],
      harm: ['C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4', 'A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4', 'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3', 'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3',
        'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4', 'E3 G3 B3 G3 E3 G3 B3 G3 E3 G3 B3 G3 E3 G3 B3 G3', 'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3', 'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 F4 G4 - - -'],
      bass: ['C3 - C3 - C3 - G2 - C3 - C3 - G2 - C3 -', 'A2 - A2 - A2 - E2 - A2 - A2 - E2 - A2 -', 'F2 - F2 - F2 - C3 - F2 - F2 - C3 - F2 -', 'G2 - G2 - G2 - D3 - G2 - G2 - D3 - G2 -',
        'C3 - C3 - C3 - G2 - C3 - C3 - G2 - C3 -', 'E2 - E2 - E2 - B2 - E2 - E2 - B2 - E2 -', 'F2 - F2 - F2 - C3 - F2 - F2 - C3 - F2 -', 'G2 - G2 - G2 - D3 - G2 - G2 - G2 - G2 -'],
      drum: ['k . h . s . h . k . h k s . h .'] },
    battle: { bpm: 150, lead: [
      'A4 - C5 - E5 - A5 - G5 - E5 - C5 - D5 -', 'F5 - - - E5 - C5 - A4 - C5 - - - F5 -', 'G5 - - - D5 - B4 - G4 - B4 - D5 - G5 -', 'E5 - - - - - B4 - E5 - G5 - - - - -',
      'A5 - G5 - E5 - A5 - G5 - E5 - D5 - C5 -', 'A4 - C5 - F5 - - - E5 - D5 - C5 - A4 -', 'B4 - D5 - G5 - - - F5 - D5 - B4 - D5 -', 'E5 - - - G#4 - B4 - E5 - - - - - - -'],
      harm: ['A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4', 'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3', 'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3', 'E3 G3 B3 G3 E3 G3 B3 G3 E3 G3 B3 G3 E3 G3 B3 G3',
        'A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4', 'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3', 'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3', 'E3 G#3 B3 G#3 E3 G#3 B3 G#3 E3 G#3 B3 G#3 E3 G#3 B3 D4'],
      bass: ['A2 - A3 - A2 - A3 - A2 - A3 - A2 - A3 -', 'F2 - F3 - F2 - F3 - F2 - F3 - F2 - F3 -', 'G2 - G3 - G2 - G3 - G2 - G3 - G2 - G3 -', 'E2 - E3 - E2 - E3 - E2 - E3 - E2 - E3 -',
        'A2 - A3 - A2 - A3 - A2 - A3 - A2 - A3 -', 'F2 - F3 - F2 - F3 - F2 - F3 - F2 - F3 -', 'G2 - G3 - G2 - G3 - G2 - G3 - G2 - G3 -', 'E2 - E3 - E2 - E3 - E2 - E3 - E2 - G#2 -'],
      drum: ['k . h . s . h k k . h . s . h h'] },
    doom: { bpm: 96, lead: [
      'D5 - - - - - - - F5 - - - E5 - - -', 'D5 - - - - - - - A4 - - - - - - -', 'G4 - - - A#4 - - - D5 - - - C5 - A#4 -', 'A4 - - - - - - - C#5 - - - E5 - - -',
      'F5 - - - E5 - - - D5 - - - A4 - - -', 'A#4 - - - A4 - - - G4 - - - F4 - - -', 'G4 - - - A#4 - - - D5 - - - G5 - - -', 'A5 - - - - - - - E5 - - - C#5 - - -'],
      harm: ['D4 - A4 - D4 - A4 - D4 - A4 - D4 - A4 -', 'A#3 - F4 - A#3 - F4 - A#3 - F4 - A#3 - F4 -', 'G3 - D4 - G3 - D4 - G3 - D4 - G3 - D4 -', 'A3 - E4 - A3 - E4 - A3 - E4 - A3 - C#4 -'],
      bass: ['D2 - - - D2 - - - D2 - - - D3 - C3 -', 'A#1 - - - A#1 - - - A#1 - - - A#2 - A2 -', 'G1 - - - G1 - - - G1 - - - G2 - F2 -', 'A1 - - - A1 - - - A1 - - - A2 - C#2 -'],
      drum: ['k . . . . . h . s . . . k . h .'] },
    incursion: { bpm: 168, lead: [
      'E5 . E5 . G5 . E5 . B5 - A5 - G5 - F#5 -', 'E5 . E5 . G5 . E5 . C6 - B5 - A5 - G5 -', 'F#5 . F#5 . A5 . F#5 . D6 - C6 - B5 - A5 -', 'B5 - - - F#5 - - - D#5 - - - B4 - - -'],
      harm: ['E4 B4 E4 B4 E4 B4 E4 B4 E4 B4 E4 B4 E4 B4 E4 B4', 'C4 G4 C4 G4 C4 G4 C4 G4 C4 G4 C4 G4 C4 G4 C4 G4', 'D4 A4 D4 A4 D4 A4 D4 A4 D4 A4 D4 A4 D4 A4 D4 A4', 'B3 F#4 B3 F#4 B3 F#4 B3 F#4 D#4 F#4 D#4 F#4 B3 F#4 B3 F#4'],
      bass: ['E2 E2 E3 E2 E2 E2 E3 E2 E2 E2 E3 E2 E2 E2 E3 E2', 'C2 C2 C3 C2 C2 C2 C3 C2 C2 C2 C3 C2 C2 C2 C3 C2', 'D2 D2 D3 D2 D2 D2 D3 D2 D2 D2 D3 D2 D2 D2 D3 D2', 'B1 B1 B2 B1 B1 B1 B2 B1 B1 B1 B2 B1 B1 B1 B2 B1'],
      drum: ['k h s h k h s h k h s h k k s h'] },
    boss: { bpm: 132, lead: [
      'C5 - - - G4 - C5 - D#5 - - - D5 - C5 -', 'G#4 - - - C5 - D#5 - G#5 - - - G5 - D#5 -', 'A#4 - - - D5 - F5 - A#5 - - - G#5 - G5 -', 'G5 - - - - - D5 - B4 - - - G4 - - -',
      'C6 - - - A#5 - G#5 - G5 - - - D#5 - C5 -', 'G#5 - - - G5 - D#5 - C5 - - - D#5 - G#5 -', 'A#5 - - - G#5 - G5 - F5 - - - D5 - A#4 -', 'B4 - - - D5 - F5 - G5 - - - - - - -'],
      harm: ['C4 D#4 G4 D#4 C4 D#4 G4 D#4 C4 D#4 G4 D#4 C4 D#4 G4 D#4', 'G#3 C4 D#4 C4 G#3 C4 D#4 C4 G#3 C4 D#4 C4 G#3 C4 D#4 C4', 'A#3 D4 F4 D4 A#3 D4 F4 D4 A#3 D4 F4 D4 A#3 D4 F4 D4', 'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 F4'],
      bass: ['C2 C2 C3 C2 C2 C2 C3 C2 C2 C2 C3 C2 C2 C2 C3 C2', 'G#1 G#1 G#2 G#1 G#1 G#1 G#2 G#1 G#1 G#1 G#2 G#1 G#1 G#1 G#2 G#1', 'A#1 A#1 A#2 A#1 A#1 A#1 A#2 A#1 A#1 A#1 A#2 A#1 A#1 A#1 A#2 A#1', 'G1 G1 G2 G1 G1 G1 G2 G1 G1 G1 G2 G1 G1 G1 G2 G1'],
      drum: ['k . h k s . h . k k h . s . h s'] },
    victory: { bpm: 140, loop: false, lead: ['C5 E5 G5 C6 - - G5 C6 - - - - - - - -', 'A#5 - - - C6 - D6 - C6 - - - - - - -'],
      harm: ['E4 G4 C5 E5 - - C5 E5 - - - - - - - -', 'F5 - - - G5 - A#5 - G5 - - - - - - -'],
      bass: ['C3 - - - - - - - C3 - - - - - - -', 'A#2 - - - - - - - C3 - - - - - - -'], drum: ['k . . . s . . . k . . . s . s s', 'k . . . . . . . k . . . . . . .'] },
    defeat: { bpm: 90, loop: false, lead: ['A4 - G4 - F4 - E4 - - - D4 - - - - -', 'C#4 - - - - - - - - - - - - - - -'],
      harm: ['F3 - - - D3 - - - A#2 - - - - - - -', 'A2 - - - - - - - - - - - - - - -'], bass: ['D2 - - - A#1 - - - G1 - - - - - - -', 'A1 - - - - - - - - - - - - - - -'], drum: ['k . . . . . . . k . . . . . . .', '. . . . . . . . . . . . . . . .'] },
  };
  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  const freq = n => { const m = /^([A-G]#?)(\d)$/.exec(n); return m ? 440 * 2 ** ((NOTE[m[1]] + (+m[2] + 1) * 12 - 69) / 12) : 0; };
  function parse(def) {
    const len = Math.max(...['lead', 'harm', 'bass'].map(k => def[k].length)) * 16;
    const chans = {};
    for (const k of ['lead', 'harm', 'bass']) {
      const toks = []; for (let i = 0; i < len / 16; i++) toks.push(...def[k][i % def[k].length].split(/\s+/));
      const ev = new Array(len).fill(null);
      for (let i = 0; i < len; i++) {
        const t = toks[i]; if (!t || t === '-' || t === '.') continue;
        let d = 1; while (i + d < len && toks[i + d] === '-') d++;
        ev[i] = { f: freq(t), d };
      }
      chans[k] = ev;
    }
    const dr = []; for (let i = 0; i < len / 16; i++) dr.push(...def.drum[i % def.drum.length].split(/\s+/));
    chans.drum = dr;
    return { len, bpm: def.bpm, loop: def.loop !== false, chans };
  }
  let cur = null, curName = null, step = 0, nextT = 0, timer = null, pending = null;
  const INST = { lead: ['p25', 0.16], harm: ['p12', 0.07], bass: ['triangle', 0.3] };
  function note(k, f, t, dur) {
    const [type, v] = INST[k], o = osc(type, f, t), g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(v * 0.55, t + Math.min(dur, 0.12));
    g.gain.setValueAtTime(v * 0.55, t + Math.max(0.01, dur - 0.03)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(musG); o.start(t); o.stop(t + dur + 0.02);
  }
  function drum(c, t) {
    if (c === 'k') { const o = osc('sine', 150, t), g = ac.createGain(); o.frequency.exponentialRampToValueAtTime(40, t + 0.12); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14); o.connect(g).connect(musG); o.start(t); o.stop(t + 0.16); }
    else if (c === 's' || c === 'h') {
      const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noiseBuf; fl.type = c === 's' ? 'bandpass' : 'highpass'; fl.frequency.value = c === 's' ? 1800 : 7000;
      const d = c === 's' ? 0.13 : 0.035; g.gain.setValueAtTime(c === 's' ? 0.32 : 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(fl).connect(g).connect(musG); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
    }
  }
  function tick() {
    if (!cur || !ac) return;
    const spb = 60 / cur.bpm / 4;
    while (nextT < ac.currentTime + 0.14) {
      for (const k of ['lead', 'harm', 'bass']) { const e = cur.chans[k][step]; if (e) note(k, e.f, nextT, e.d * spb * 0.95); }
      drum(cur.chans.drum[step], nextT);
      nextT += spb; step++;
      if (step >= cur.len) { if (cur.loop) step = 0; else { cur = null; curName = null; clearInterval(timer); timer = null; return; } }
    }
  }
  function play(name) {
    if (!ac) { pending = name; return; }
    if (curName === name && cur) return;
    stop(); cur = parse(TR[name]); curName = name; step = 0; nextT = ac.currentTime + 0.08;
    timer = setInterval(tick, 25); tick();
  }
  function stop() { if (timer) clearInterval(timer); timer = null; cur = null; curName = null; }
  function save() { Store.set('vol', vol); applyVol(); }
  return {
    init, sfx, play, stop, vol, save,
    toggleMute() { vol.mute = !vol.mute; save(); return vol.mute; },
    get track() { return curName; },
  };
})();
