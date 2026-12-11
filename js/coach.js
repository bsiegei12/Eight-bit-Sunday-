/* coach.js — the Adaptive difficulty: an opposing coach that studies the user.
   It keeps a scouting report (play calls by situation, favourite targets, throw depth and side, time to throw,
   scrambles, jukes, fourth-down and two-point habits, defensive calls), counters it when the user has the ball,
   copies the user's style when it has the ball, and slides every difficulty knob from Hard (level 0) to
   Impossible (level 1) to match how well the user is playing: the field engine's knobs, the simulated drives,
   the kick meter, all-game X-Factor fires, trades, onside kicks and simmed games. */
'use strict';

const Coach = (() => {
  const FADE = 0.97; // every new snap fades older habits a little, so roughly the last 35 plays count most
  const RUN = new Set(['zone', 'stretch', 'draw']);
  const ROLES = ['X', 'Z', 'SL', 'TE', 'RB'];
  const SIT = { first: 'on 1st down', short: 'in short yardage', mid: 'at medium distance', long: 'in long yardage', red: 'in the red zone' };
  const cap = t => t[0].toUpperCase() + t.slice(1);
  // Expected yards for each play against man / cover 2 / cover 3 / blitz on Hard, measured with this engine
  // (the average of a quick-throwing autopilot QB and one that holds the ball for 1.9 seconds; against the
  // blitz, three parts quick to one part holding). The defense starts here, then learns from the user's own results.
  const PRIOR = {
    slants: [8.3, 12.7, 5.7, 3.0], curl: [3.0, 4.3, 4.9, 0.5], mesh: [10.4, 9.6, 7.4, 5.7], smash: [7.9, 10.1, 10.1, 6.2],
    verts: [9.7, 10.9, 9.9, 7.4], pa: [9.6, 6.0, 5.2, 7.8], screen: [4.0, 1.6, 0.8, 5.6], zone: [5.7, 8.4, 4.4, 6.3],
    stretch: [2.9, 4.8, 2.7, -0.1], draw: [0.2, 2.1, 1.7, 1.1],
  };

  /* How far toward Impossible the difficulty knobs sit at a given AI level. Impossible is far harder than Hard,
     so the curve keeps the low and middle levels closer to Hard and saves the steep part for the top. */
  const CURVE = 2.5;
  const share = L => Math.pow(U.clamp(L, 0, 1), CURVE);
  /* the field engine's knobs (field.js BAL): userD for snaps where the user defends */
  function bal(L, userD) {
    const a = BAL[userD ? 'd_hard' : 'hard'], b = BAL[userD ? 'd_impossible' : 'impossible'], h = share(L), o = {};
    for (const k of Object.keys(a)) o[k] = a[k] + (b[k] - a[k]) * h;
    return o;
  }
  const lerp = (a, b, L) => a + (b - a) * share(L);

  const blank = () => ({ v: 1, level: 0.5, n: 0, sit: {}, all: {}, res: {}, tgt: {}, depth: [0, 0, 0], side: [0, 0],
    hold: 2.3, scr: 0.05, juke: [0, 0], fourth: [0, 0], two: [0, 0], dc: {} });
  const fade = (o, k) => { for (const key in o) o[key] *= k; };
  const bump = (A, d) => { A.level = U.clamp(A.level + d, 0, 1); };
  const total = o => Object.values(o).reduce((a, b) => a + b, 0);

  function sitKey(down, togo, ballX) { // ballX: the offense's spot, driving toward 110
    if (ballX >= 90) return 'red';
    if (down <= 1) return 'first';
    return togo <= 3 ? 'short' : togo >= 8 ? 'long' : 'mid';
  }

  // How likely the user is to call each play here, and how predictable that makes them (0 = no pattern).
  function predict(A, sk) {
    const s = A.sit[sk] || {};
    const w = PLAYS.map(p => (s[p.id] || 0) + 0.35 * (A.all[p.id] || 0) + 0.25);
    const sum = w.reduce((a, b) => a + b, 0), probs = w.map(x => x / sum);
    let H = 0; for (const p of probs) H -= p * Math.log(p);
    const pRun = PLAYS.reduce((a, p, i) => a + (RUN.has(p.id) ? probs[i] : 0), 0);
    return { probs, pred: 1 - H / Math.log(PLAYS.length), pRun, seen: total(s) };
  }

  function yardsVs(A, id, call) {
    const prior = (PRIOR[id] || [4, 4, 4, 4])[DCALLS.indexOf(call)], r = A.res[id + '|' + call];
    return r ? (prior * 4 + r[0]) / (4 + r[1]) : prior;
  }

  /* The defensive call for the user's next snap. ctx: {down, togo, ballX, play (the real call), protect}.
     The better the AI level and the more predictable the user, the more often it diagnoses the real play. */
  function callDefense(A, ctx) {
    const sk = sitKey(ctx.down, ctx.togo, ctx.ballX), P = predict(A, sk), h = A.level;
    const readP = U.clamp(0.04 + 0.14 * h + P.pred * (0.25 + 0.35 * h), 0, 0.6);
    if (ctx.play && Math.random() < readP) {
      const call = DCALLS.slice().sort((a, b) => yardsVs(A, ctx.play.id, a) - yardsVs(A, ctx.play.id, b))[0];
      return { call, read: true, sk, P };
    }
    const exp = {};
    for (const c of DCALLS) exp[c] = PLAYS.reduce((a, p, i) => a + P.probs[i] * yardsVs(A, p.id, c), 0);
    if (A.hold > 2.6) exp.blitz -= Math.min(3, (A.hold - 2.6) * 4); // a QB who holds the ball gets blitzed
    if (ctx.protect) { exp.blitz += 4; exp.man += 1.5; }             // ahead late: keep everything in front
    const T = 1.8 - 1.2 * h, best = Math.min(...Object.values(exp));
    return { call: U.wpick(DCALLS, c => Math.exp(-(exp[c] - best) / T)), read: false, sk, P };
  }

  /* Hints the field engine applies to the defense on this snap (see Field.applyScouting). */
  function hints(A, dc) {
    const h = A.level, k = 0.5 + 0.5 * h;
    const tt = ROLES.reduce((a, r) => a + (A.tgt[r] || 0), 0);
    let shade = null, shadeK = 0;
    if (tt >= 3) {
      shade = ROLES.reduce((a, r) => ((A.tgt[r] || 0) > (A.tgt[a] || 0) ? r : a));
      shadeK = U.clamp(((A.tgt[shade] + 0.5) / (tt + 2.5) - 0.25) * 2.5, 0, 1) * k;
    }
    const [sh, md, dp] = A.depth, dt = sh + md + dp, [l, r] = A.side, st = l + r;
    return {
      read: dc.read, shade, shadeK,
      depth: dt >= 3 ? U.clamp((dp - sh) / (dt + 1), -1, 1) * k : 0,
      side: st >= 3 ? U.clamp((r - l) / (st + 2), -1, 1) * k : 0,
      box: U.clamp((dc.P.pRun - 0.35) * 2, 0, 1) * k,
      spy: A.scr > 0.16 && dc.call !== 'blitz',
      rush: 1 - U.clamp((A.hold - 2.4) * 0.12, 0, 0.16) * k,
      juke: Math.min(0.72, 0.42 + 0.16 * h + Math.min(0.14, 0.035 * A.juke[1])),
    };
  }

  /* Learn from one user snap. x: {play, call, sk, res, down, togo, two}. Returns the success score used. */
  function noteOffense(A, x) {
    const { play, res } = x;
    fade(A.all, FADE); for (const k in A.sit) fade(A.sit[k], FADE);
    fade(A.tgt, FADE); fade(A.depth, FADE); fade(A.side, FADE); fade(A.juke, FADE);
    const s = A.sit[x.sk] = A.sit[x.sk] || {};
    s[play.id] = (s[play.id] || 0) + 1; A.all[play.id] = (A.all[play.id] || 0) + 1; A.n++;
    const lost = res.kind === 'int' || !!res.fumbleLost;
    const y = lost ? -12 : res.kind === 'inc' ? 0 : U.clamp(res.yards || 0, -12, 20);
    const key = play.id + '|' + x.call, r = A.res[key] = A.res[key] || [0, 0];
    r[0] = r[0] * 0.99 + y; r[1] = r[1] * 0.99 + 1;
    if (res.tgtRole) {
      A.tgt[res.tgtRole] = (A.tgt[res.tgtRole] || 0) + 1;
      A.depth[res.airX < 8 ? 0 : res.airX < 18 ? 1 : 2]++;
      A.side[res.airY < 0 ? 0 : 1]++;
      A.hold = A.hold * 0.85 + U.clamp(res.throwT || 0, 0.3, 6) * 0.15;
    }
    if (play.type === 'pass') A.scr = A.scr * 0.9 + (res.scr ? 0.1 : 0);
    if (res.jukes) { A.juke[0] += res.jukes; A.juke[1] += res.jukeWins || 0; }
    // The level tracks the user's success rate: a success gains 40% of the distance on 1st down,
    // 60% on 2nd and all of it on 3rd or 4th. Above about 42% the AI gets harder; below it, easier.
    let sc;
    if (lost || res.safety) sc = -1.2;
    else if (res.td) sc = 1.6;
    else if (x.two) sc = 0;
    else if (res.kind === 'sack') sc = -0.3;
    else {
      const need = x.down === 1 ? 0.4 * x.togo : x.down === 2 ? 0.6 * x.togo : x.togo;
      sc = res.kind !== 'inc' && (res.yards || 0) >= need ? 1 : 0;
      if ((res.yards || 0) >= 20) sc += 0.6;
    }
    bump(A, 0.05 * (sc - 0.42));
    return sc;
  }

  const noteDrive = (A, how) => bump(A, how === 'td' ? -0.05 : how === 'fg' ? -0.02 : 0.03); // the AI's own drive
  const noteMargin = (A, margin) => bump(A, 0.025 * U.clamp(margin / 7, -2, 2));               // end of a quarter
  const note4th = (A, go) => { fade(A.fourth, 0.9); A.fourth[go ? 0 : 1]++; };
  const noteTwo = (A, go) => { fade(A.two, 0.85); A.two[go ? 0 : 1]++; };
  const noteDcall = (A, c) => { fade(A.dc, 0.95); A.dc[c] = (A.dc[c] || 0) + 1; };
  const goRate = A => (A.fourth[0] + 0.3) / (A.fourth[0] + A.fourth[1] + 1);
  const twoRate = A => (A.two[0] + 0.1) / (A.two[0] + A.two[1] + 1);

  /* The AI offense mirrors the user: their run/pass mix for this situation and their deep-shot habit, and it
     leans away from the defensive calls the user likes (passes into a stacked box, quick throws against blitzers). */
  function oppMods(A, d) {
    const h = A.level, P = predict(A, sitKey(d.down, d.togo, d.yl + 10));
    const tot = Object.keys(DEF_CALLS).reduce((a, c) => a + (A.dc[c] || 0), 0) + 2;
    const f = c => ((A.dc[c] || 0) + 0.5) / tot;
    const [sh, md, dp] = A.depth;
    return {
      dk: lerp(4, 45, h), imp: share(h), // Hard's rating edge is +4, Impossible's +45 (league.js oppPlay)
      pass: 1 - P.pRun, passW: 0.65 * Math.min(1, P.seen / 5),
      prep: (0.3 * (f('runstop') - 0.25) - 0.2 * (f('prevent') - 0.25)) * (0.5 + 0.5 * h),
      big: 0.85 + 0.6 * (dp + 0.5) / (sh + md + dp + 1.5),
      sackMul: 1 - 0.45 * Math.max(0, f('blitz') - 0.25) * (0.5 + 0.5 * h),
    };
  }

  /* The AI's play when the user defends on the field: it copies the user's own calls for this situation (their
     run/pass mix and favourite plays), and throws quick against a user who loves to blitz. qb: the AI's passer. */
  function mirrorPlay(A, d, qb) {
    const m = oppMods(A, d), P = predict(A, sitKey(d.down, d.togo, d.yl + 10));
    const base = d.togo >= 8 ? 0.7 : d.togo <= 2 ? 0.35 : 0.55;
    const passP = U.clamp(base + (m.pass - base) * m.passW + m.prep, 0.15, 0.9);
    const run = Math.random() >= passP, w = m.passW, n = PLAYS.length;
    const tot = Object.keys(DEF_CALLS).reduce((a, c) => a + (A.dc[c] || 0), 0) + 2, blitz = ((A.dc.blitz || 0) + 0.5) / tot;
    const pool = PLAYS.filter(p => run ? p.type !== 'pass' && (p.type !== 'qbrun' || (qb?.a.MOB || 0) > 75) : p.type === 'pass');
    return U.wpick(pool, p => ((1 - w) + w * n * P.probs[PLAYS.indexOf(p)]) * (p.id === 'slants' || p.id === 'screen' ? 1 + 2 * Math.max(0, blitz - 0.25) : 1));
  }

  /* Adaptive's share of Impossible's other edges */
  const kick = L => ({ w: lerp(1, 0.6, L), s: lerp(1, 1.4, L) });  // your kick meter: green width, needle speed
  const tradeK = L => lerp(1.25, 1.6, L);                          // value the CPU wants back in a trade
  const onside = L => lerp(0.13, 0.01, L);                         // your onside kick recovery chance

  /* One line for the play-call screen: what the defense expects from the user here. st: the user's starters. */
  function report(A, ctx, st) {
    if (A.n < 5) return 'Their defense is studying your play calls.';
    const sk = sitKey(ctx.down, ctx.togo, ctx.ballX), P = predict(A, sk);
    const parts = [`${cap(SIT[sk])} they expect ${P.pRun >= 0.5 ? 'a run' : 'a pass'} (${Math.round(100 * Math.max(P.pRun, 1 - P.pRun))}%)`];
    const top = P.probs.indexOf(Math.max(...P.probs));
    if (P.probs[top] >= 0.2) parts.push(`${PLAYS[top].name} ${Math.round(100 * P.probs[top])}%`);
    const tt = ROLES.reduce((a, r) => a + (A.tgt[r] || 0), 0);
    if (tt >= 3) {
      const fav = ROLES.reduce((a, r) => ((A.tgt[r] || 0) > (A.tgt[a] || 0) ? r : a));
      const p = { X: st.WR[0], Z: st.WR[1], SL: st.WR[2], TE: st.TE[0], RB: st.RB[0] }[fav];
      if (p && A.tgt[fav] / tt >= 0.3) parts.push(`keying on ${U.initial(p)}`);
    }
    if (A.hold > 2.7) parts.push('blitzing a QB who holds the ball');
    else if (A.scr > 0.16) parts.push('spying your QB');
    return parts.join(' · ');
  }

  /* One line for the defense panel: how the AI offense is copying the user. */
  function mirrorNote(A, d) {
    if (A.n < 5) return 'Their coach is watching how you play.';
    const sk = sitKey(d.down, d.togo, d.yl + 10), P = predict(A, sk);
    return `They call it like you: ${Math.round(100 * (1 - P.pRun))}% passes ${SIT[sk]}${goRate(A) > 0.5 ? ', and they go for it on 4th' : ''}.`;
  }

  return { blank, sitKey, predict, callDefense, hints, noteOffense, noteDrive, noteMargin, note4th, noteTwo, noteDcall, goRate, twoRate, oppMods, mirrorPlay, report, mirrorNote,
    share, bal, kick, tradeK, onside, PRIOR, CURVE };
})();
