/* audio.js — WebAudio synthesis: sound effects and a music sequencer with original tunes, played on
   analog-style instruments (detuned saw leads, plucked arpeggios, sub bass, string pads) through a hall reverb.
   Nothing plays until the first key press or tap (browsers block audio before that). */
'use strict';

const SND = (() => {
  let ac = null, master = null, musG = null, sfxG = null, noiseBuf = null, rev = null;
  const vol = Object.assign({ music: 0.55, sfx: 0.8, mute: false }, Store.get('vol', {}));
  const last = {};

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; return; }
    /* master bus: a gentle compressor glues everything; a generated hall reverb gives it space */
    master = ac.createGain();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.22;
    master.connect(comp).connect(ac.destination);
    rev = ac.createConvolver(); rev.buffer = hall(2.6, 2.8);
    const revOut = ac.createGain(); revOut.gain.value = 0.5; rev.connect(revOut).connect(master);
    musG = ac.createGain(); musG.connect(master);
    const musSend = ac.createGain(); musSend.gain.value = 0.42; musG.connect(musSend).connect(rev);
    sfxG = ac.createGain(); sfxG.connect(master);
    const sfxSend = ac.createGain(); sfxSend.gain.value = 0.16; sfxG.connect(sfxSend).connect(rev);
    applyVol();
    const n = ac.sampleRate; noiseBuf = ac.createBuffer(1, n, n);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    if (pending) { const p = pending; pending = null; play(p); }
  }
  /* a stereo impulse response: decaying noise, a little darker as it fades */
  function hall(sec, decay) {
    const sr = ac.sampleRate, len = Math.floor(sr * sec), b = ac.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) { const k = i / len, x = Math.random() * 2 - 1; lp += (x - lp) * (0.9 - k * 0.75); d[i] = lp * Math.pow(1 - k, decay) * (i < sr * 0.012 ? i / (sr * 0.012) : 1); }
    }
    return b;
  }
  function applyVol() {
    if (!ac) return;
    master.gain.value = vol.mute ? 0 : 0.9;
    musG.gain.value = vol.music * 0.5;
    sfxG.gain.value = vol.sfx * 0.7;
  }
  /* the old pulse-wave names map onto filtered saws: bright, but never a chip buzz */
  function osc(type, f, t, cents = 0) {
    const o = ac.createOscillator();
    o.type = type === 'sine' || type === 'triangle' ? type : 'sawtooth';
    o.frequency.setValueAtTime(f, t); if (cents) o.detune.setValueAtTime(cents, t); return o;
  }
  function pan(node, x) {
    if (!x || !ac.createStereoPanner) return node;
    const p = ac.createStereoPanner(); p.pan.value = x; node.connect(p); return p;
  }
  function tone(f0, f1, dur, type = 'square', v = 0.2, delay = 0, out = sfxG) {
    if (!ac) return;
    const t = ac.currentTime + delay, soft = type === 'sine' || type === 'triangle', g = ac.createGain();
    const oscs = soft ? [osc(type, f0, t)] : [osc(type, f0, t, -7), osc(type, f0, t, 7)];
    for (const o of oscs) if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const peak = soft ? v : v * 0.6;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let into = g;
    if (!soft) {
      const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 1.5;
      fl.frequency.setValueAtTime(U.clamp(f0 * 4, 500, 9000), t);
      if (f1) fl.frequency.exponentialRampToValueAtTime(U.clamp(f1 * 4, 300, 9000), t + dur);
      fl.connect(g); into = fl;
    }
    for (const o of oscs) { o.connect(into); o.start(t); o.stop(t + dur + 0.03); }
    g.connect(out);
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
    court: { bpm: 126, lead: [
      'E5 - - B4 - - G4 - A4 - B4 - - - - -', 'C5 - - G4 - - E4 - F#4 - G4 - - - B4 -', 'A4 - - C5 - - E5 - D5 - C5 - B4 - A4 -', 'B4 - - D#5 - - F#5 - - - D#5 - B4 - - -',
      'G5 - - E5 - - B4 - C5 - D5 - E5 - - -', 'F#5 - - D5 - - A4 - B4 - C5 - D5 - - -', 'E5 - - C5 - - A4 - F#4 - A4 - C5 - - -', 'B4 - - - - - D#5 - E5 - - - - - - -'],
      harm: ['E4 G4 B4 E4 G4 B4 E4 G4 B4 G4 E4 G4 B4 G4 E4 G4', 'C4 E4 G4 C4 E4 G4 C4 E4 G4 E4 C4 E4 G4 E4 C4 E4', 'A3 C4 E4 A3 C4 E4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4', 'B3 D#4 F#4 B3 D#4 F#4 B3 D#4 F#4 D#4 B3 D#4 F#4 D#4 B3 D#4',
        'E4 G4 B4 E4 G4 B4 E4 G4 B4 G4 E4 G4 B4 G4 E4 G4', 'D4 F#4 A4 D4 F#4 A4 D4 F#4 A4 F#4 D4 F#4 A4 F#4 D4 F#4', 'A3 C4 E4 A3 C4 E4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4', 'B3 D#4 F#4 B3 D#4 F#4 B3 D#4 E4 - B3 - E4 - - -'],
      bass: ['E2 - - E2 - - E2 - E3 - - E2 - - D2 -', 'C2 - - C2 - - C2 - C3 - - C2 - - B1 -', 'A1 - - A1 - - A1 - A2 - - A1 - - A1 -', 'B1 - - B1 - - B1 - B2 - - B1 - - D#2 -',
        'E2 - - E2 - - E2 - E3 - - E2 - - E2 -', 'D2 - - D2 - - D2 - D3 - - D2 - - C2 -', 'A1 - - A1 - - A1 - A2 - - A1 - - A1 -', 'B1 - - B1 - - B1 - E2 - - E2 - - - -'],
      drum: ['k . h s . h k . s . h k s . h h'] },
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
  /* the instruments */
  function env(g, t, a, peak, sus, dur, rel) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * sus), t + Math.min(dur, a + 0.18));
    g.gain.setValueAtTime(Math.max(0.0002, peak * sus), t + Math.max(a + 0.01, dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
  }
  function note(k, f, t, dur) {
    const g = ac.createGain();
    if (k === 'lead') {
      /* two detuned saws through a filter that opens on the attack, with a little vibrato on long notes */
      const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 2.2;
      fl.frequency.setValueAtTime(Math.min(7500, f * 7), t); fl.frequency.exponentialRampToValueAtTime(Math.min(4200, f * 2.6), t + 0.28);
      const os = [osc('sawtooth', f, t, -6), osc('sawtooth', f, t, 6)];
      if (dur > 0.3) { const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 5.4; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.006, t + 0.35); lfo.connect(lg); for (const o of os) lg.connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.3); }
      for (const o of os) { o.connect(fl); o.start(t); o.stop(t + dur + 0.3); }
      env(g, t, 0.014, 0.075, 0.7, dur, 0.22); pan(fl.connect(g), 0.12).connect(musG);
    } else if (k === 'harm') {
      /* a plucked, harp-like arpeggio */
      const o = osc('triangle', f, t), o2 = osc('sine', f * 2, t), g2 = ac.createGain(); g2.gain.value = 0.35;
      o.connect(g); o2.connect(g2).connect(g);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.9, 0.22 + dur));
      for (const x of [o, o2]) { x.start(t); x.stop(t + Math.min(0.9, 0.22 + dur) + 0.02); }
      pan(g, -0.28).connect(musG);
    } else {
      /* a filtered saw with a sine underneath */
      const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 3; fl.frequency.setValueAtTime(900, t); fl.frequency.exponentialRampToValueAtTime(260, t + 0.16);
      const o = osc('sawtooth', f, t), sub = osc('sine', f, t), sg = ac.createGain(); sg.gain.value = 1.6;
      o.connect(fl).connect(g); sub.connect(sg).connect(g);
      env(g, t, 0.006, 0.13, 0.75, dur, 0.06);
      for (const x of [o, sub]) { x.start(t); x.stop(t + dur + 0.1); }
      g.connect(musG);
    }
  }
  /* a slow string pad on the root and fifth of each bar, under everything */
  function pad(f, t, dur) {
    while (f > 200) f /= 2;
    while (f < 98) f *= 2;
    const fl = ac.createBiquadFilter(), g = ac.createGain(); fl.type = 'lowpass'; fl.frequency.value = 1300; fl.Q.value = 0.7;
    for (const [m, c] of [[1, -9], [1, 9], [1.5, -5], [2, 6]]) { const o = osc('sawtooth', f * m, t, c); o.connect(fl); o.start(t); o.stop(t + dur + 0.7); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.022, t + 0.35); g.gain.setValueAtTime(0.022, t + Math.max(0.36, dur - 0.1)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6);
    fl.connect(g).connect(musG);
  }
  function drum(c, t) {
    if (c === 'k') {
      const o = osc('sine', 160, t), g = ac.createGain(); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24); o.connect(g).connect(musG); o.start(t); o.stop(t + 0.26);
      hit(t, 0.012, 0.2, 'highpass', 3000);
    } else if (c === 's') {
      hit(t, 0.18, 0.34, 'bandpass', 1900);
      const o = osc('triangle', 200, t), g = ac.createGain(); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
      g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1); o.connect(g).connect(musG); o.start(t); o.stop(t + 0.12);
    } else if (c === 'h') hit(t, 0.03, 0.07, 'highpass', 8500);
  }
  function hit(t, d, v, type, fq) {
    const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; fl.type = type; fl.frequency.value = fq;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl).connect(g).connect(musG); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
  }
  function tick() {
    if (!cur || !ac) return;
    const spb = 60 / cur.bpm / 4;
    while (nextT < ac.currentTime + 0.14) {
      for (const k of ['lead', 'harm', 'bass']) { const e = cur.chans[k][step]; if (e) note(k, e.f, nextT, e.d * spb * 0.95); }
      if (step % 16 === 0) { const b = cur.chans.bass[step]; if (b) pad(b.f, nextT, spb * 16); }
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
