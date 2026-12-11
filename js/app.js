/* app.js — screens, season hub, game flow (clock, downs, scoring, kicks), stats and saving. */
'use strict';
{
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const SAVE = 'eightbit-sunday-save-v1';
  const EDITS = 'eightbit-sunday-edits-v1'; // player edits live outside the season save, so they apply to every season
  const CSAVE = 'eightbit-sunday-career-v1'; // career mode has its own save slot
  const LEN = { short: { hud: 150, label: 'Short' }, normal: { hud: 105, label: 'Normal' }, long: { hud: 62, label: 'Long' } };
  const DIFF = { easy: 'Easy', normal: 'Normal', hard: 'Hard', adaptive: 'Adaptive', impossible: 'Impossible' };
  const IMP_NOTE = 'Impossible: the CPU defense swarms every play, its offense almost never stops, and its X-Factor players are on fire all game. You will almost never win.';
  const isImp = () => { const c = GM && GM.pvp ? GM.pvp.set : S && S.settings; return !!(c && c.diff === 'impossible'); };
  const QTR = 900;
  let S = null, GM = null, field = null, keepSettings = null, attractOn = false, hubTab = 'game', rosterPos = 'QB', lgQuery = { q: '', team: '', pos: '', sort: 'ovr' };
  let trQ = { team: '', give: [], get: [], pos: '', note: null }, upNote = null, edits = {}, editResetAsk = false;
  const XP_SP = 20;        // XP for one skill point (GUESS, tune with play)
  const CAMP_SP = 12;      // skill points every player on your team starts a season with (GUESS)
  const TRADE_K = { easy: 0.95, normal: 1.1, hard: 1.25, impossible: 1.6 }; // CPU wants this much value back
  const tradeK = () => S.settings.diff === 'adaptive' ? Coach.tradeK(coach().level) : TRADE_K[S.settings.diff] || 1.1;

  /* ================================================================ helpers */
  const esc = U.esc;
  const team = ab => L.T[ab];
  const userTeam = () => team(S.user);
  const rec = ab => { const r = S.rec[ab]; return `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`; };
  const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  const num = n => (n ?? 0).toLocaleString('en-US');
  const swatch = t => `<i class="sw" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}"></i>`;
  function statLine(p, s) {
    if (!s) return p.pos === 'OL' ? `${Math.round((p.snp || 0) * 100)}% of snaps` : '—';
    switch (p.pos) {
      case 'QB': return `${num(s.pyd)} yds · ${s.ptd || 0} TD · ${s.int || 0} INT${s.att ? ` · ${(100 * (s.cmp || 0) / s.att).toFixed(1)}%` : ''}`;
      case 'RB': return `${num(s.ryd)} rush yds · ${(s.rtd || 0) + (s.wtd || 0)} TD${s.car ? ` · ${((s.ryd || 0) / s.car).toFixed(1)} ypc` : ''}`;
      case 'WR': case 'TE': return `${s.rec || 0} rec · ${num(s.wyd)} yds · ${s.wtd || 0} TD`;
      case 'K': return `${s.fgm || 0}/${s.fga || 0} FG · long ${s.lng || '—'}`;
      case 'P': return s.pun ? `${s.pun} punts · ${(s.puy / s.pun).toFixed(1)} avg` : '—';
      case 'OL': return `${Math.round((p.snp || 0) * 100)}% of snaps`;
      default: return `${(s.solo || 0) + (s.ast || 0)} tkl · ${s.dsk || 0} sk · ${s.dint || 0} INT · ${s.pd || 0} PD`;
    }
  }
  const keyAttrs = p => (L.ATTR[p.pos] || []).map(k => [k, p.a[k] ?? '—']);
  const ovrCls = o => o >= 90 ? 'o-elite' : o >= 80 ? 'o-good' : o >= 70 ? 'o-ok' : 'o-low';
  const styleName = p => R.styleOf(p)?.name || '';
  const pwBadge = p => p.power ? `<span class="pw" title="X-Factor: ${esc(R.POWERS[p.power].name)}">⚡ ${esc(R.POWERS[p.power].name)}</span>` : '';
  /* ✎ Edit button next to a player's name in lists (not in a game, not for a created career player) */
  const edBtn = p => GM || p.created ? '' : `<button class="ed-btn" data-edit="${esc(p.id)}" aria-label="Edit ${esc(p.n)}" title="Edit his ratings and abilities">✎ Edit</button>`;
  /* one-time tips: shown until opened or dismissed */
  const TIPS = 'eightbit-sunday-tips-v1';
  let tips = {};
  function seenTip(k) { if (!tips[k]) { tips[k] = 1; U.store.set(TIPS, tips); } }
  const edCard = () => tips.editor ? '' : `<div class="card note ed-note"><span><b>New: player editor.</b> Change any player's ratings, playstyle, perks and X-Factor. Tap <b class="ed-k">✎ Edit</b> next to a name in Roster or Players.</span><span class="row"><button class="btn xs primary" data-tab="league">Edit players</button><button class="btn xs" data-tipx="editor">Got it</button></span></div>`;
  const perkDots = p => {
    const l = p.perks || [], reg = l.filter(k => !R.PERKS[k].speed).length, fast = l.some(k => R.PERKS[k].speed);
    return (l.length ? `<span class="pk-n" title="${esc(l.map(k => R.PERKS[k].name).join(', '))}">${fast ? '💨' : ''}${'◆'.repeat(reg)}</span>` : '')
      + (edits[p.id] ? '<span class="tag ed-tag" title="Changed in the player editor">Edited</span>' : '');
  };
  const yl = x => x === 60 ? 'the 50' : x < 60 ? `own ${Math.round(x - 10)}` : `opp ${Math.round(110 - x)}`;
  function save() { if (S) U.store.set(S.career ? CSAVE : SAVE, S); }
  const cfg = () => (GM && GM.pvp ? GM.pvp.set : S.settings); // game settings: the season's, or the 2-player game's
  /* Impossible's top gear kicks in whenever you lead, or when it's tied in the 4th quarter or overtime */
  const diffNow = () => { const d = cfg().diff; return d === 'impossible' && GM && GM.score && (GM.score.U > GM.score.O || (GM.score.U === GM.score.O && (GM.q >= 4 || GM.ot))) ? 'impossible_max' : d; };
  function show(id) { $$('.screen').forEach(s => s.hidden = s.id !== id); window.scrollTo(0, 0); }
  /* Adaptive difficulty: the opposing coach's scouting report lives in the season (or career) save.
     Never in a 2-player game, whose settings are its own. */
  const adaptive = () => !!S && !(GM && GM.pvp) && S.settings.diff === 'adaptive';
  const coach = () => S.adapt || (S.adapt = Coach.blank());
  const aiPct = () => Math.round(coach().level * 100);
  const levelBar = () => `<span class="lvl" title="Adaptive AI level: 0% plays like Hard, 100% like Impossible"><small>Hard</small><i><b style="width:${aiPct()}%"></b></i><small>Impossible</small><em>${aiPct()}%</em></span>`;
  const diffLabel = () => adaptive() ? `Adaptive, AI at ${aiPct()}%` : DIFF[S.settings.diff];
  const adDrive = how => { if (adaptive() && GM && !GM.pvp) Coach.noteDrive(coach(), how); };
  const AD_NOTE = 'Adaptive plays between Hard and Impossible: it starts in the middle, climbs while you play well and eases back when you struggle. Its defense studies your play calls and favourite targets, its offense copies your style, and the higher it climbs the more of its X-Factor stars stay on fire all game.';
  /* Adaptive: the CPU's X-Factor starters burn all game in proportion to how close the AI is to Impossible
     (all of them at 100%, like Impossible). Called at kickoff and at every quarter break as the level moves. */
  function adFires() {
    if (!GM || !GM.ad) return;
    const list = L.POS.flatMap(k => GM.oS[k] || []).filter(p => p && p.power).sort((a, b) => b.ovr - a.ovr);
    const n = Math.round(Coach.share(coach().level) * list.length);
    list.forEach((p, i) => { if (i < n) R.ignite(p); else R.douse(p); });
    GM.ad.fires = n;
  }

  /* ================================================================ boot */
  async function boot() {
    field = new Field($('#cv'));
    try {
      await loadLeague(n => { $('#load-txt').textContent = `Loading rosters… ${Math.round(n / 1024)} KB`; $('#load-bar').style.width = Math.min(100, n / 6450) + '%'; });
    } catch (e) {
      $('#load-txt').textContent = 'Could not load player data (' + e.message + '). If you opened the file directly, serve the folder over http.';
      return;
    }
    $('#loading').hidden = true;
    edits = U.store.get(EDITS) || {};
    tips = U.store.get(TIPS) || {};
    applyEdits();
    const sv = U.store.get(SAVE) || U.store.get(CSAVE);
    SFX.enabled = sv && sv.settings ? sv.settings.sound !== false : true;
    $('#meta-line').textContent = `${num(L.meta.players)} real players on 2026 active rosters · stats through week ${L.meta.thruWeek}`;
    renderTitle();
    startAttract();
    bind();
  }

  /* open a saved franchise ('f') or career ('c'): a clean league, then the save's trades and upgrades on top */
  function validSave(sv) { return sv && sv.v === 1 && L.T[sv.user] && (!sv.career || sv.career.base) ? sv : null; }
  function loadSlot(kind) {
    if (S && !!S.career === (kind === 'c')) { hubTab = S.career ? 'career' : hubTab; return renderHub(); }
    const sv = validSave(U.store.get(kind === 'c' ? CSAVE : SAVE));
    if (!sv) return renderTitle();
    restoreLeague(); applyEdits();
    S = sv; S.settings.dmode = S.settings.dmode || 'play';
    if (S.career) addCareerPlayer();
    for (const [id, s] of Object.entries(S.ss || {})) if (L.P[id]?.pos === 'QB' && s.sk) delete s.sk; // older saves counted sacks a QB took as his sacks
    replaySave(); applyUserDepth();
    SFX.enabled = S.settings.sound !== false;
    hubTab = S.career ? 'career' : 'game';
    renderHub();
  }

  /* put the saved upgrades and trades back into the league */
  function replaySave() {
    const fresh = !S.prog;
    S.prog = S.prog || {}; S.trades = S.trades || []; S.tlog = S.tlog || [];
    if (fresh) for (const p of L.T[S.user].roster) prog(p.id).sp += CAMP_SP; // saves from before upgrades existed get the camp points too
    for (const [id, g] of Object.entries(S.prog)) {
      const p = L.P[id]; if (!p || !g.up) continue;
      for (const [k, n] of Object.entries(g.up)) if (p.a[k] != null) p.a[k] = Math.min(99, p.a[k] + n);
      R.recalc(p);
    }
    for (const [id, ab] of S.trades) if (L.P[id] && L.T[ab]) movePlayer(L.P[id], ab);
    for (const t of L.teams) if (t.ab !== S.user) t.depth = defaultDepth(t);
  }

  function applyUserDepth() {
    const t = userTeam();
    for (const pos of L.POS) {
      const known = (S.depth[pos] || []).filter(id => L.P[id] && L.P[id].t === t.ab);
      const rest = t.depth[pos].filter(id => !known.includes(id));
      S.depth[pos] = [...known, ...rest];
    }
    t.depth = S.depth;
    careerStarter();
  }

  /* ================================================================ attract mode (title screen) */
  function startAttract() {
    R.reset(); field.star = null;
    attractOn = true; field.auto = true; field.diff = 'normal';
    const a = U.pick(L.teams), b = U.pick(L.teams.filter(t => t !== a));
    field.setTeams(a, b); field.userTeam = a; field.oppTeam = b;
    const go = () => {
      if (!attractOn) return;
      field.lineup({ los: U.rint(25, 70), by: MIDY + U.rnd(-3, 3), play: U.pick(PLAYS), offTeam: a, defTeam: b, offS: starters(a), defS: starters(b), user: false, dcall: U.pick(DCALLS), fdX: 999 });
    };
    field.onResult = () => setTimeout(go, 700);
    go();
  }
  function stopAttract() { attractOn = false; field.auto = false; field.onResult = null; }

  /* ================================================================ title + team pick */
  function renderTitle() {
    show('scr-play'); $('#sb').hidden = true; hideOverlays(); $('#ov-title').hidden = false;
    if (!attractOn && L.teams.length) startAttract();
    const sf = S && !S.career ? S : validSave(U.store.get(SAVE)), sc = S && S.career ? S : validSave(U.store.get(CSAVE));
    const recOf = (sv, ab) => { const r = sv.rec[ab]; return `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`; };
    $('#btn-continue').hidden = !sf;
    if (sf) $('#btn-continue').textContent = `Continue ${sf.user} season (${recOf(sf, sf.user)})`;
    $('#btn-ccontinue').hidden = !sc;
    if (sc) $('#btn-ccontinue').textContent = `Continue career: ${sc.career.fn} ${sc.career.ln}`;
  }

  function renderPick() {
    stopAttract(); show('scr-pick');
    const ratings = L.teams.map(t => [t, teamRatings(t)]);
    const html = divisions().map(([div, abs]) => `<section class="div"><h3>${esc(div)}</h3><div class="tiles">${abs.map(ab => {
      const t = team(ab), r = ratings.find(x => x[0] === t)[1], qb = r.S.QB[0], star = [...r.S.WR, ...r.S.RB, ...r.S.EDGE, ...r.S.CB].sort((a, b) => b.ovr - a.ovr)[0];
      return `<button class="tile" data-team="${esc(ab)}" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}">
        <span class="t-ab">${esc(ab)}</span><span class="t-name">${esc(t.name)}</span>
        <span class="t-rt"><b>${r.ovr}</b> OVR · OFF ${r.off} · DEF ${r.def}</span>
        <span class="t-pl">QB ${esc(qb ? U.initial(qb) : '—')} · ★ ${esc(star ? U.initial(star) : '—')}</span></button>`;
    }).join('')}</div></section>`).join('');
    $('#pick-grid').innerHTML = html;
  }

  function pickTeam(ab, carry) {
    const settings = S?.settings || keepSettings || { len: 'normal', diff: 'adaptive', sound: true, dmode: 'play' };
    settings.dmode = settings.dmode || 'play';
    const keep = carry && S ? { trades: S.trades || [], prog: S.prog || {}, tlog: S.tlog || [], career: S.career || null, adapt: S.adapt || null } : null;
    if (!keep) { restoreLeague(); applyEdits(); }
    for (const t of L.teams) t.depth = defaultDepth(t);
    S = newSeason(ab, settings);
    S.trades = keep ? keep.trades : []; S.prog = keep ? keep.prog : {}; S.tlog = [];
    if (keep && keep.career) S.career = keep.career;
    if (keep && keep.adapt) S.adapt = keep.adapt;
    for (const p of team(ab).roster) prog(p.id).sp += CAMP_SP;
    S.depth = JSON.parse(JSON.stringify(team(ab).depth));
    team(ab).depth = S.depth;
    careerStarter();
    save(); hubTab = S.career ? 'career' : 'game'; renderHub();
  }

  /* ================================================================ hub */
  function renderHub() {
    stopAttract(); show('scr-hub');
    const t = userTeam(), r = teamRatings(t, S.inj);
    $('#hub-head').style.setProperty('--c1', t.c1); $('#hub-head').style.setProperty('--c2', t.c2);
    const phase = S.phase === 'reg' ? `Week ${S.week} of 18` : S.phase === 'post' ? S.playoffs.names[S.playoffs.round] + ' round' : 'Season complete';
    $('#hub-team').innerHTML = `<span class="hh-ab">${esc(t.ab)}</span><span><b>${esc(t.name)}</b><small>${rec(t.ab)} · ${esc(t.div)} · ${phase}</small></span>`;
    $('#hub-rt').innerHTML = [['OVR', r.ovr], ['OFF', r.off], ['DEF', r.def], ['ST', r.st]].map(([k, v]) => `<span><small>${k}</small><b>${v}</b></span>`).join('');
    $('#tab-career').hidden = !S.career;
    if (hubTab === 'career' && !S.career) hubTab = 'game';
    $$('#hub-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === hubTab));
    const body = $('#hub-body');
    if (hubTab === 'career') body.innerHTML = renderCareer();
    else if (hubTab === 'game') body.innerHTML = careerStrip() + edCard() + renderGameDay();
    else if (hubTab === 'roster') body.innerHTML = renderRoster();
    else if (hubTab === 'standings') body.innerHTML = renderStandings();
    else if (hubTab === 'schedule') body.innerHTML = renderSchedule();
    else if (hubTab === 'league') { body.innerHTML = renderLeagueShell(); renderLeagueRows(); }
    else if (hubTab === 'settings') body.innerHTML = renderSettings();
    else if (hubTab === 'upgrades') body.innerHTML = renderUpgrades();
    else if (hubTab === 'trades') body.innerHTML = renderTrades();
  }

  function keyPlayers(t, inj) {
    const s = starters(t, inj);
    const skill = [...s.WR, ...s.TE, ...s.RB].sort((a, b) => b.ovr - a.ovr).slice(0, 2);
    const def = [...s.EDGE, ...s.DT, ...s.LB, ...s.CB, ...s.S].sort((a, b) => b.ovr - a.ovr).slice(0, 2);
    return [s.QB[0], ...skill, ...def].filter(Boolean);
  }

  function renderGameDay() {
    if (S.phase === 'done') {
      const c = team(S.champ), won = S.champ === S.user;
      return `<div class="card champ" style="--c1:${esc(c.c1)};--c2:${esc(c.c2)}"><p class="eyebrowless">${won ? 'You did it.' : 'Season over'}</p>
        <h2>${esc(c.name)} win the Big Game</h2><p>${won ? 'Your team finished on top of the league.' : `${esc(userTeam().name)} finished ${rec(S.user)}.`}</p>
        <div class="row"><button class="btn primary" data-act="new-season">Play another season</button></div></div>` + renderSeasonLeaders();
    }
    const g = userGame(S);
    if (!g) {
      const elim = S.phase === 'post';
      return `<div class="card"><h2>${elim ? 'Eliminated' : 'Bye week'}</h2><p>${elim ? 'Your season is over. Watch the rest of the playoffs.' : 'No game this week. Rest up.'}</p>
        <div class="row"><button class="btn primary" data-act="advance">${elim ? 'Sim next round' : 'Advance to next week'}</button></div></div>` + renderSeasonLeaders();
    }
    const home = team(g.h), away = team(g.a), opp = g.h === S.user ? away : home;
    const ru = teamRatings(userTeam(), S.inj), ro = teamRatings(opp);
    const bar = (lbl, a, b) => `<div class="cmp"><span>${a}</span><div class="cmp-b"><i style="width:${(a / (a + b) * 100).toFixed(1)}%"></i></div><span>${b}</span><small>${lbl}</small></div>`;
    const plist = (t, inj) => keyPlayers(t, inj).map(p => `<li><button class="plink" data-pid="${esc(p.id)}"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b> <span>${esc(p.pos)} ${esc(p.n)} ${pwBadge(p)}</span><small>${esc(styleName(p))} · ${esc(statLine(p, p.s26))}</small></button></li>`).join('');
    const stars = (t, inj) => { const st = starters(t, inj); const l = L.POS.flatMap(k => st[k]).filter(p => p && p.power).sort((a, b) => b.ovr - a.ovr); return l.length ? `<div class="xf-list">${l.map(p => `<button class="plink xf" data-pid="${esc(p.id)}" title="${esc(R.POWERS[p.power].desc)}"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b><span>${esc(p.pos)} ${esc(U.initial(p))}</span><small>⚡ ${esc(R.POWERS[p.power].name)}</small></button>`).join('')}</div>` : '<p class="fine">No starters rated 80 or higher.</p>'; };
    const title = S.phase === 'post' ? S.playoffs.names[S.playoffs.round] + (S.playoffs.round === 3 ? '' : ' round') : `Week ${g.w}`;
    const spTot = userTeam().roster.reduce((n, p) => n + ((S.prog || {})[p.id]?.sp || 0), 0);
    const spCard = spTot ? `<div class="card note sp-note"><b>${spTot} skill points to spend.</b> <button class="btn xs" data-tab="upgrades">Go to Upgrades</button></div>` : '';
    return spCard + `<div class="card matchup">
      <p class="mu-when">${esc(title)} · ${g.neutral ? 'Neutral site' : esc(home.name) + ' home'}</p>
      <div class="mu-teams">
        <div class="mu-t" style="--c1:${esc(away.c1)};--c2:${esc(away.c2)}"><span class="mu-ab">${esc(away.ab)}</span><b>${esc(away.name)}</b><small>${rec(away.ab)}</small></div>
        <span class="mu-at">at</span>
        <div class="mu-t" style="--c1:${esc(home.c1)};--c2:${esc(home.c2)}"><span class="mu-ab">${esc(home.ab)}</span><b>${esc(home.name)}</b><small>${rec(home.ab)}</small></div>
      </div>
      <div class="cmps"><p class="cmp-h"><span>${esc(userTeam().ab)}</span><span>${esc(opp.ab)}</span></p>${bar('Overall', ru.ovr, ro.ovr)}${bar('Offense', ru.off, ro.off)}${bar('Defense', ru.def, ro.def)}</div>
      <div class="row"><button class="btn primary big" data-act="play">Play the game</button><button class="btn" data-act="sim">Sim it</button></div>
      ${isImp() ? `<p class="imp-note">${esc(IMP_NOTE)}</p>` : ''}
      ${adaptive() ? `<div class="ad-card">${levelBar()}<p class="fine">${S.adapt && S.adapt.n >= 5 ? `${esc(opp.ab)} have studied ${num(Math.round(S.adapt.n))} of your plays. Mix up your calls and targets to stay ahead of them.` : `Adaptive is on: ${esc(opp.ab)} start between Hard and Impossible and adjust to how you play.`}</p></div>` : ''}
      <p class="fine">${S.settings.dmode === 'sim' ? `You run the offense. On defense you call the scheme and watch ${esc(opp.ab)}'s drives play out (change it in Settings).` : `You run the offense and play defense on the field. You can also sim any ${esc(opp.ab)} drive.`}</p>
    </div>
    <div class="two"><div class="card"><h3>${esc(userTeam().ab)} key players</h3><ul class="plist">${plist(userTeam(), S.inj)}</ul></div>
      <div class="card"><h3>${esc(opp.ab)} key players</h3><ul class="plist">${plist(opp, {})}</ul></div></div>
    <div class="two"><div class="card"><h3>${esc(userTeam().ab)} X-Factors</h3>${stars(userTeam(), S.inj)}</div>
      <div class="card"><h3>${esc(opp.ab)} X-Factors</h3>${stars(opp, {})}</div></div>
    <p class="fine">Every player rated 80 or higher has an X-Factor from his playstyle. It turns on when he catches fire during a game (flame over his helmet): +${R.BOOST} to his key ratings and his ability kicks in for 6 snaps, or until a bad play cools him off. Tap a player to see what lights him up.</p>` + renderSeasonLeaders();
  }

  function renderSeasonLeaders() {
    const ids = Object.keys(S.ss).filter(id => L.P[id]);
    if (!ids.length) return `<div class="card"><h3>Your season stats</h3><p class="fine">Stats from games you play show up here.</p></div>`;
    const top = (fn, lbl, fmt) => { const best = ids.map(id => [L.P[id], fn(S.ss[id])]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0]; return best ? `<li><small>${lbl}</small><button class="plink" data-pid="${esc(best[0].id)}">${esc(best[0].n)}</button><b>${fmt(best[1], S.ss[best[0].id])}</b></li>` : ''; };
    return `<div class="card"><h3>Your season leaders</h3><ul class="leaders">
      ${top(s => s.py || 0, 'Passing', (v, s) => `${num(v)} yds · ${s.ptd || 0} TD`)}
      ${top(s => s.ry || 0, 'Rushing', (v, s) => `${num(v)} yds · ${s.rtd || 0} TD`)}
      ${top(s => s.wy || 0, 'Receiving', (v, s) => `${num(v)} yds · ${s.rec || 0} rec`)}
      ${top(s => s.tk || 0, 'Tackles', v => v)}
      ${top(s => s.sk || 0, 'Sacks', v => v)}
      ${top(s => s.di || 0, 'Interceptions', v => v)}</ul></div>`;
  }

  function renderRoster() {
    const t = userTeam();
    const chips = L.POS.map(p => `<button class="chip" data-rpos="${p}" aria-pressed="${p === rosterPos}">${p}</button>`).join('');
    const ids = S.depth[rosterPos] || [];
    const n = L.STARTERS[rosterPos];
    const head = (L.ATTR[rosterPos] || []).map(k => `<th class="num" title="${esc(L.ATTR_NAME[k])}">${k}</th>`).join('');
    const rows = ids.map((id, i) => {
      const p = L.P[id], inj = S.inj[id];
      return `<tr class="${i < n ? 'starter' : ''}${inj ? ' hurt' : ''}">
        <td class="num">${i + 1}</td>
        <td><button class="plink" data-pid="${esc(id)}">${esc(p.n)}</button>${edBtn(p)}${i < n && !inj ? '<span class="tag">Starter</span>' : ''}${inj ? `<span class="tag inj">Out ${inj} wk</span>` : ''}${pwBadge(p)}</td>
        <td class="sty">${esc(styleName(p))} ${perkDots(p)}</td>
        <td class="num">${p.num || '—'}</td><td class="num">${p.age ?? '—'}</td>
        <td class="num"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b></td>
        ${(L.ATTR[rosterPos] || []).map(k => `<td class="num">${p.a[k] ?? '—'}</td>`).join('')}
        <td class="st">${esc(statLine(p, p.s26))}</td>
        <td class="mv">${i > 0 ? `<button class="btn xs" data-up="${esc(id)}" aria-label="Move ${esc(p.n)} up">▲</button>` : ''}${i < ids.length - 1 ? `<button class="btn xs" data-down="${esc(id)}" aria-label="Move ${esc(p.n)} down">▼</button>` : ''}</td></tr>`;
    }).join('');
    return `<div class="card"><h3>${esc(t.name)} depth chart</h3><p class="fine">The top ${n} healthy ${n > 1 ? 'players start' : 'player starts'}. Use the arrows to change the order. Tap <b class="ed-k">✎ Edit</b> to change a player's ratings and abilities. Stats are the real 2026 season through week ${L.meta.thruWeek}.</p>
      <div class="chips">${chips}</div>
      <div class="scroll"><table class="tbl"><thead><tr><th class="num">Depth</th><th>Player</th><th>Playstyle</th><th class="num">No.</th><th class="num">Age</th><th class="num">OVR</th>${head}<th>2026</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="10">No players at this position.</td></tr>'}</tbody></table></div></div>`;
  }

  /* ================================================================ upgrades: XP and skill points */
  function prog(id) { S.prog = S.prog || {}; return S.prog[id] = S.prog[id] || { xp: 0, sp: 0, up: {} }; }
  /* XP after a game: starters more than backups, extra for big stats and wins (played games pay more than simmed ones) */
  function awardXP(won, played, extra) {
    const t = userTeam(), st = starters(t, S.inj);
    const on = new Set(L.POS.flatMap(k => st[k]).filter(Boolean).map(p => p.id));
    let sp = 0;
    for (const p of t.roster) {
      const b = played && GM ? GM.box[p.id] : extra && extra.id === p.id ? extra.b : null;
      let xp = on.has(p.id) ? (played ? 30 : 25) + (won ? (played ? 15 : 10) : 0) : 10;
      if (b) xp += (b.py || 0) / 12 + (b.ptd || 0) * 12 - (b.pi || 0) * 6 + (b.ry || 0) / 4 + (b.rtd || 0) * 12 + (b.rec || 0) * 2 + (b.wy || 0) / 4 + (b.wtd || 0) * 12
        + (b.tk || 0) * 5 + (b.sk || 0) * 15 + (b.di || 0) * 20 + (b.pdf || 0) * 6 + (b.ff || 0) * 12 + (b.dtd || 0) * 20 + (b.fgm || 0) * 8 + (b.xpm || 0) * 2;
      if (played && GM && on.has(p.id) && p.pos === 'OL') xp += GM.ts.U.yds / 12;
      if (S.career && p.id === S.career.id && on.has(p.id)) xp += played ? 15 : 8; // career bonus (GUESS)
      const g = prog(p.id); g.xp += Math.max(5, Math.round(xp));
      while (g.xp >= XP_SP) { g.xp -= XP_SP; g.sp++; sp++; }
    }
    return sp;
  }
  function upgrade(p, k) {
    const g = prog(p.id), c = R.upCost(p.a[k]);
    if (p.a[k] == null || p.a[k] >= 99 || g.sp < c) return false;
    g.sp -= c; p.a[k]++; g.up[k] = (g.up[k] || 0) + 1;
    R.recalc(p);
    return true;
  }
  const snapUp = p => ({ ovr: p.ovr, perks: (p.perks || []).length, power: p.power });
  function unlockText(p, b) {
    const out = [];
    if (p.ovr !== b.ovr) out.push(`${p.n} is now ${p.ovr} overall.`);
    if (p.power && p.power !== b.power) out.push(`X-Factor unlocked: ${R.POWERS[p.power].name}!`);
    if ((p.perks || []).length > b.perks) out.push(`New perk: ${p.perks.slice(b.perks).map(k => R.PERKS[k].name).join(', ')}.`);
    return out.join(' ');
  }
  function autoSpend(p) {
    const g = prog(p.id), b = snapUp(p);
    let k, n = 0;
    while ((k = R.bestUp(p, g.sp)) && n < 500) { upgrade(p, k); n++; }
    return n ? (unlockText(p, b) || `${p.n}: ${n} upgrade${n > 1 ? 's' : ''}.`) : '';
  }

  function renderUpgrades() {
    const t = userTeam();
    const rows = t.roster.map(p => [p, prog(p.id)]).sort((a, b) => (b[1].sp > 0) - (a[1].sp > 0) || b[0].ovr - a[0].ovr);
    const total = rows.reduce((s, [, g]) => s + g.sp, 0);
    const xfStat = p => p.power ? `<span class="pw">⚡ ${esc(R.POWERS[p.power].name)}</span>` : p.ovr >= 72 && R.xfFor(p) ? `<small class="fine">at ${R.XF_MIN} (+${R.XF_MIN - p.ovr})</small>` : '';
    const note = upNote && !upNote.id ? `<p class="up-note">${esc(upNote.text)}</p>` : '';
    upNote = null;
    return `<div class="card"><h3>Upgrades</h3>
      <p>Players earn XP every game: starters more than backups, plus extra for big stats and wins. Every ${XP_SP} XP is a skill point. Raising a rating by 1 costs 1 point below 70, 2 below 85, 3 below 92 and 4 above that. Reaching ${R.XF_MIN} overall unlocks a player's X-Factor, and 78, 85 and 92 unlock perks.</p>
      ${note}<div class="row"><button class="btn primary" id="up-all" ${total ? '' : 'disabled'}>Auto-spend all ${total} points</button></div>
      <div class="scroll"><table class="tbl"><thead><tr><th>Player</th><th>Pos</th><th class="num">OVR</th><th>X-Factor</th><th class="num">XP</th><th class="num">Points</th><th></th></tr></thead><tbody>
      ${rows.map(([p, g]) => `<tr><td><button class="plink" data-pid="${esc(p.id)}">${esc(p.n)}</button>${S.inj[p.id] ? '<span class="tag inj">Inj</span>' : ''}</td><td>${esc(p.pos)}</td><td class="num"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b></td><td>${xfStat(p)}</td><td class="num">${g.xp}/${XP_SP}</td><td class="num"><b>${g.sp}</b></td><td class="mv"><button class="btn xs" data-auto="${esc(p.id)}" ${R.bestUp(p, g.sp) ? '' : 'disabled'}>Auto-spend</button></td></tr>`).join('')}
      </tbody></table></div><p class="fine">Tap a player to spend his points one rating at a time.</p></div>`;
  }

  /* ================================================================ trades */
  const tradeVal = ids => ids.reduce((s, id) => s + R.value(L.P[id]), 0);
  function renderTrades() {
    if (S.phase !== 'reg') return `<div class="card"><h3>Trades</h3><p>Trades are closed for the playoffs. They open again next season.</p></div>`;
    const others = L.teams.filter(t => t.ab !== S.user).sort((a, b) => a.name.localeCompare(b.name));
    if (!L.T[trQ.team] || trQ.team === S.user) trQ.team = others[0].ab;
    const o = team(trQ.team), u = userTeam(), k = tradeK();
    trQ.give = trQ.give.filter(id => L.P[id] && L.P[id].t === u.ab);
    trQ.get = trQ.get.filter(id => L.P[id] && L.P[id].t === o.ab);
    const gv = tradeVal(trQ.give), tv = tradeVal(trQ.get), need = Math.ceil(tv * k);
    const ok = trQ.give.length > 0 && trQ.get.length > 0;
    const pct = need ? Math.min(100, gv / need * 100) : 0;
    const side = (t, sel, key) => {
      const list = t.roster.filter(p => !trQ.pos || p.pos === trQ.pos).sort((a, b) => b.ovr - a.ovr);
      return `<div class="scroll tr-list"><table class="tbl compact"><thead><tr><th></th><th>Player</th><th>Pos</th><th class="num">Age</th><th class="num">OVR</th><th class="num">Value</th></tr></thead><tbody>${list.map(p => {
        const on = sel.includes(p.id), inj = t.ab === S.user && S.inj[p.id], full = !on && sel.length >= 3 || p.created;
        return `<tr class="${on ? 'sel' : ''}"><td><button class="chk" data-tr="${key}" data-id="${esc(p.id)}" aria-pressed="${on}" aria-label="${on ? 'Remove' : 'Add'} ${esc(p.n)}" ${inj || full ? 'disabled' : ''}>${on ? '✓' : '+'}</button></td><td><button class="plink" data-pid="${esc(p.id)}">${esc(p.n)}</button>${pwBadge(p)}${inj ? '<span class="tag inj">Inj</span>' : ''}</td><td>${esc(p.pos)}</td><td class="num">${p.age ?? '—'}</td><td class="num"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b></td><td class="num" title="Trade value">${R.value(p)}</td></tr>`;
      }).join('')}</tbody></table></div>`;
    };
    const names = ids => ids.map(id => `${L.P[id].pos} ${U.initial(L.P[id])}`).join(', ') || 'nobody yet';
    const note = trQ.note; trQ.note = null;
    return `<div class="card"><h3>Trades</h3>
      <p class="fine">Pick up to 3 players on each side. ${esc(o.ab)} say yes when what you send is worth at least ${Math.round(k * 100)}% of what you ask for (it depends on difficulty). Young players, high overalls, quarterbacks and X-Factor players are worth the most. Injured players can't be traded.</p>
      <div class="filters"><label>Trade with<select id="tr-team">${others.map(t => `<option value="${esc(t.ab)}"${t.ab === o.ab ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <label>Position<select id="tr-pos"><option value="">All</option>${L.POS.map(p => `<option${trQ.pos === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label></div>
      <div class="tr-meter"><p><b>You give:</b> ${esc(names(trQ.give))} <small>(value ${gv})</small></p><p><b>You get:</b> ${esc(names(trQ.get))} <small>(value ${tv})</small></p>
        <div class="cmp-b tr-bar"><i class="${ok && gv >= need ? 'ok' : ''}" style="width:${pct.toFixed(0)}%"></i></div>
        <p class="fine">${!ok ? 'Add at least one player on each side.' : gv >= need ? `${esc(o.ab)} would take this deal.` : `${esc(o.ab)} want about ${need - gv} more value.`}</p>
        ${note ? `<p class="up-note${note.ok ? '' : ' bad'}">${esc(note.text)}</p>` : ''}
        <div class="row"><button class="btn primary" id="tr-go" ${ok ? '' : 'disabled'}>Propose trade</button><button class="btn" id="tr-clear">Clear</button></div></div>
      <div class="two tr-sides"><div><h4>${esc(u.ab)}: you give</h4>${side(u, trQ.give, 'give')}</div><div><h4>${esc(o.ab)}: you get</h4>${side(o, trQ.get, 'get')}</div></div>
      ${(S.tlog || []).length ? `<h4>Your trades this season</h4><ul class="fine">${S.tlog.slice().reverse().map(x => `<li>Week ${x.w}: sent ${esc(x.give)} to ${esc(x.team)} for ${esc(x.get)}</li>`).join('')}</ul>` : ''}</div>`;
  }
  function proposeTrade() {
    const u = userTeam(), o = team(trQ.team);
    const give = trQ.give.map(id => L.P[id]), get = trQ.get.map(id => L.P[id]);
    if (!give.length || !get.length || S.phase !== 'reg' || give.some(p => p.created)) return;
    const hole = tradeHole(u.ab, o.ab, give, get);
    if (hole) { SFX.bad(); trQ.note = { ok: false, text: `No deal: that would leave ${hole.team.ab} without enough players at ${hole.pos}.` }; return renderHub(); }
    const gv = tradeVal(trQ.give), tv = tradeVal(trQ.get), need = Math.ceil(tv * tradeK());
    if (gv < need) { SFX.bad(); trQ.note = { ok: false, text: `${o.ab} turned it down. They want about ${need - gv} more value.` }; return renderHub(); }
    for (const p of give) { movePlayer(p, o.ab); S.trades.push([p.id, o.ab]); }
    for (const p of get) { movePlayer(p, u.ab); S.trades.push([p.id, u.ab]); prog(p.id); }
    o.depth = defaultDepth(o);
    const nm = l => l.map(p => `${p.pos} ${p.n}`).join(', ');
    S.tlog = S.tlog || []; S.tlog.push({ w: S.week, team: o.ab, give: nm(give), get: nm(get) });
    trQ.note = { ok: true, text: `Trade done! ${nm(get)} ${get.length > 1 ? 'join' : 'joins'} ${u.ab}. Set your depth chart in Roster.` };
    trQ.give = []; trQ.get = [];
    SFX.td(); save(); renderHub();
  }

  function renderStandings() {
    const seedOf = {};
    if (S.playoffs) for (const c of ['AFC', 'NFC']) S.playoffs.seeds[c].forEach((ab, i) => seedOf[ab] = i + 1);
    const block = ([div, abs]) => `<div class="card st-div"><h3>${esc(div)}</h3><table class="tbl compact"><thead><tr><th>Team</th><th class="num">W</th><th class="num">L</th><th class="num">T</th><th class="num">PF</th><th class="num">PA</th><th class="num">Diff</th></tr></thead><tbody>${sortTeams(S, abs).map(ab => {
      const r = S.rec[ab], t = team(ab);
      return `<tr class="${ab === S.user ? 'me' : ''}"><td>${swatch(t)}${esc(t.name)}${seedOf[ab] ? ` <small class="seed">#${seedOf[ab]}</small>` : ''}</td><td class="num">${r.w}</td><td class="num">${r.l}</td><td class="num">${r.t}</td><td class="num">${r.pf}</td><td class="num">${r.pa}</td><td class="num">${r.pf - r.pa > 0 ? '+' : ''}${r.pf - r.pa}</td></tr>`;
    }).join('')}</tbody></table></div>`;
    let po = '';
    if (S.playoffs) {
      po = `<div class="card"><h3>Playoffs</h3>${S.playoffs.games.map((gs, i) => `<h4>${esc(S.playoffs.names[i])}</h4><ul class="po">${gs.map(g => `<li class="${g.h === S.user || g.a === S.user ? 'me' : ''}">${esc(g.a)} ${g.sa ?? ''} at ${esc(g.h)} ${g.sh ?? ''}</li>`).join('')}</ul>`).join('')}</div>`;
    }
    return po + `<div class="grid-div">${divisions().map(block).join('')}</div>`;
  }

  function renderSchedule() {
    const mine = S.games.filter(g => g.h === S.user || g.a === S.user);
    const rows = [];
    for (let w = 1; w <= 18; w++) {
      const g = mine.find(x => x.w === w);
      if (!g) { rows.push(`<tr><td class="num">${w}</td><td colspan="3"><i>Bye</i></td></tr>`); continue; }
      const home = g.h === S.user, opp = team(home ? g.a : g.h);
      let res = '';
      if (g.sh != null) { const us = home ? g.sh : g.sa, them = home ? g.sa : g.sh; res = `<b class="${us > them ? 'win' : us < them ? 'loss' : ''}">${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}-${them}</b>`; }
      else if (w === S.week && S.phase === 'reg') res = '<span class="tag">Next</span>';
      rows.push(`<tr class="${w === S.week && S.phase === 'reg' ? 'me' : ''}"><td class="num">${w}</td><td>${home ? 'vs' : 'at'}</td><td>${swatch(opp)}${esc(opp.name)} <small>${rec(opp.ab)}</small></td><td>${res}</td></tr>`);
    }
    return `<div class="card"><h3>${esc(userTeam().name)} schedule</h3><p class="fine">The real 2026 regular-season schedule.</p><div class="scroll"><table class="tbl"><thead><tr><th class="num">Wk</th><th></th><th>Opponent</th><th>Result</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
  }

  function renderLeagueShell() {
    return `<div class="card"><h3>League players</h3><p class="fine">All ${num(L.meta.players)} players on 2026 active rosters. Ratings are derived from real stats, snap counts and combine results. Tap <b class="ed-k">✎ Edit</b> next to any player to change his ratings and abilities.</p>
      <div class="filters"><label>Search<input id="lg-q" type="search" placeholder="Name or college" value="${esc(lgQuery.q)}"></label>
      <label>Team<select id="lg-team"><option value="">All teams</option>${L.teams.map(t => `<option value="${esc(t.ab)}"${lgQuery.team === t.ab ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <label>Position<select id="lg-pos"><option value="">All</option>${L.POS.map(p => `<option${lgQuery.pos === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>Sort<select id="lg-sort">${[['ovr', 'Overall'], ['SPD', 'Speed'], ['AWR', 'Awareness'], ['age', 'Age (young first)'], ['name', 'Name']].map(([v, l]) => `<option value="${v}"${lgQuery.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Abilities<select id="lg-ab">${[['', 'Everyone'], ['power', 'X-Factor players'], ['perk', 'Any perk'], ['speed', 'Speedsters']].map(([v, l]) => `<option value="${v}"${(lgQuery.ab || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <p id="lg-count" class="fine"></p><div class="scroll"><table class="tbl"><thead><tr><th>Player</th><th>Team</th><th>Pos</th><th class="num">Age</th><th class="num">OVR</th><th>Playstyle</th><th class="num">SPD</th><th>2026 stats</th></tr></thead><tbody id="lg-rows"></tbody></table></div></div>`;
  }
  function renderLeagueRows() {
    const q = lgQuery.q.trim().toLowerCase();
    let list = Object.values(L.P).filter(p => (!lgQuery.team || p.t === lgQuery.team) && (!lgQuery.pos || p.pos === lgQuery.pos) && (!q || p.n.toLowerCase().includes(q) || (p.col || '').toLowerCase().includes(q)) && (!lgQuery.ab || (lgQuery.ab === 'power' ? !!p.power : lgQuery.ab === 'speed' ? R.isSpeedster(p) : (p.perks || []).length > 0)));
    const s = lgQuery.sort;
    list.sort((a, b) => s === 'name' ? a.ln.localeCompare(b.ln) : s === 'age' ? (a.age || 99) - (b.age || 99) : s === 'SPD' || s === 'AWR' ? (b.a[s] || 0) - (a.a[s] || 0) : b.ovr - a.ovr);
    $('#lg-count').textContent = `${num(list.length)} players${list.length > 150 ? ' · showing the top 150' : ''}`;
    $('#lg-rows').innerHTML = list.slice(0, 150).map(p => `<tr class="${p.t === S.user ? 'me' : ''}"><td><button class="plink" data-pid="${esc(p.id)}">${esc(p.n)}</button>${edBtn(p)}</td><td>${swatch(team(p.t))}${esc(p.t)}</td><td>${esc(p.pos)}</td><td class="num">${p.age ?? '—'}</td><td class="num"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b></td><td class="sty">${esc(styleName(p))} ${perkDots(p)}${pwBadge(p)}</td><td class="num">${p.a.SPD ?? '—'}</td><td class="st">${esc(statLine(p, p.s26))}</td></tr>`).join('') || '<tr><td colspan="8">No players match.</td></tr>';
  }

  function renderSettings() {
    const st = S.settings;
    const seg = (key, opts) => `<div class="seg" role="group">${Object.entries(opts).map(([v, l]) => `<button class="chip${v === 'impossible' ? ' imp' : ''}" data-set="${key}" data-val="${v}" aria-pressed="${String(st[key]) === v}">${l}</button>`).join('')}</div>`;
    return `<div class="card"><h3>Settings</h3>
      <div class="set"><span>Game length<small>How fast the clock runs between plays.</small></span>${seg('len', { short: 'Short', normal: 'Normal', long: 'Long' })}</div>
      <div class="set"><span>Difficulty<small>${st.diff === 'impossible' ? '<b class="imp-k">Impossible: you will almost never win.</b>' : st.diff === 'adaptive' ? esc(AD_NOTE) : 'Defender reactions, tackling and passing windows. Adaptive plays between Hard and Impossible and learns how you play.'}</small></span>${seg('diff', DIFF)}</div>
      ${S.adapt || st.diff === 'adaptive' ? `<div class="set"><span>Adaptive AI<small>Learned from ${num(Math.round(coach().n))} of your plays.</small>${levelBar()}</span><button class="btn" data-act="forget-ai">Forget my habits</button></div>` : ''}
      <div class="set"><span>Defense<small>Play each snap on the field yourself, or call the scheme and watch the drive.</small></span>${seg('dmode', { play: 'Play it', sim: 'Sim drives' })}</div>
      <div class="set"><span>Sound<small>Chiptune effects.</small></span>${seg('sound', { true: 'On', false: 'Off' })}</div>
      <div class="set"><span>Player edits<small>${Object.keys(edits).length ? `${Object.keys(edits).length} player${Object.keys(edits).length > 1 ? 's' : ''} edited. Open any player card and tap Edit to change ratings and abilities.` : 'Open any player card and tap Edit to change his ratings and abilities.'}</small></span>${!Object.keys(edits).length ? '' : editResetAsk ? `<span class="row"><button class="btn danger" data-act="reset-edits-yes">Erase all edits</button><button class="btn" data-act="reset-edits-no">Keep them</button></span>` : `<button class="btn" data-act="reset-edits">Undo all edits…</button>`}</div>
      <div class="set"><span>Start over<small>Erase this season and pick a new team.</small></span><button class="btn danger" data-act="reset">New team…</button></div></div>
      <div class="card"><h3>About the data</h3><p>Rosters, 2025 stats, 2026 stats through week ${L.meta.thruWeek}, snap counts, combine results and the 2026 schedule come from the open <a href="https://github.com/nflverse" rel="noopener">nflverse</a> datasets. Ratings (0–99) are 8-Bit Sunday's own estimates computed from those numbers: speed from 40-yard dash times, accuracy from completion rate, pass rush from sacks and QB hits, and so on. Each position has its own overall formula, playstyles, perks and X-Factors; they are not taken from any other game. Speed ratings for a few well-known burners without a 40 time on file are hand-set estimates.</p>
      <p class="fine">An unofficial fan game. Not affiliated with or endorsed by the NFL, the NFLPA or any team.</p></div>`;
  }

  /* ================================================================ player editor */
  /* An edit is stored as { a: ratings that differ from his real ones, style, power, perks }.
     power: 'auto' (the normal rule: his playstyle's X-Factor at 80+), '' (none) or an X-Factor id.
     perks: null (automatic from overall and playstyle) or the exact list picked. */
  const XF_G = { QB: ['qb'], RB: ['run', 'speed'], WR: ['rec', 'speed'], TE: ['rec', 'block', 'speed'], OL: ['block'], EDGE: ['front'], DT: ['front'], LB: ['front', 'cover'], CB: ['cover'], S: ['cover'], K: ['kick'], P: ['punt'] };
  const SPEED_PK = { track: ['QB', 'RB', 'WR', 'TE', 'CB', 'S', 'LB'], breakaway: ['RB', 'WR', 'TE'] };
  const xfMode = e => (e && e.power != null ? e.power : 'auto');
  function applyEdit(p, e) {
    p.a = { ...p.base.a, ...(e.a || {}) };
    p.style = e.style || p.base.style;
    R.sync(p); p.ovr = R.ovrOf(p);
    const xf = xfMode(e);
    p.lockXf = xf !== 'auto'; p.lockPk = Array.isArray(e.perks);
    p.power = p.lockXf ? (R.POWERS[xf] ? xf : null) : null;
    p.perks = p.lockPk ? e.perks.filter(k => R.PERKS[k]) : [];
    R.grant(p); // fills in whatever is left on automatic
  }
  function applyEdits() {
    const ts = new Set();
    for (const [id, e] of Object.entries(edits)) if (L.P[id]) { applyEdit(L.P[id], e); ts.add(L.P[id].t); }
    for (const ab of ts) if (L.T[ab] && (!S || ab !== S.user)) L.T[ab].depth = defaultDepth(L.T[ab]); // edited players start (or sit) by their new overall
  }
  /* CPU teams re-sort their depth chart so an edited player starts (or sits) right away; your own depth chart stays yours */
  function redepth(p) { const t = team(p.t); if (t && (!S || p.t !== S.user)) t.depth = defaultDepth(t); }
  /* back to the real-data player, plus any upgrades earned since */
  function unEdit(p) {
    p.a = { ...p.base.a }; p.ovr = p.base.ovr; p.perks = [...p.base.perks]; p.power = p.base.power; p.style = p.base.style; delete p.lockPk; delete p.lockXf;
    const g = S && S.prog && S.prog[p.id];
    if (g && g.up) for (const [k, n] of Object.entries(g.up)) if (p.a[k] != null) p.a[k] = Math.min(99, p.a[k] + n);
    R.recalc(p);
  }
  /* what the editor would save, as a stand-in player (never touches the real one) */
  function readEditor(p) {
    const a = { ...p.a };
    for (const el of $$('#pc [data-ek]')) { if (el.value.trim() === '') continue; const v = Math.round(+el.value); if (Number.isFinite(v)) a[el.dataset.ek] = U.clamp(v, 0, 99); }
    const style = $('#pc [data-ef="style"]')?.value || p.style;
    const power = $('#pc [data-ef="power"]')?.value ?? 'auto';
    const pick = $('#pc [data-ef="pkmode"]')?.value === 'pick';
    const tmp = { ...p, a, style, perks: [], power: null, lockPk: false, lockXf: false };
    R.sync(tmp); tmp.ovr = R.ovrOf(tmp);
    R.grant(tmp); // tmp.perks / tmp.power: what automatic would give him
    const perks = pick ? $$('#pc [data-epk]').filter(el => el.checked).map(el => el.dataset.epk) : null;
    return { a: tmp.a, style, power, perks, ovr: tmp.ovr, auto: tmp };
  }
  function editorPreview() {
    const p = L.P[$('#pc [data-edsave]')?.dataset.edsave]; if (!p) return;
    const e = readEditor(p);
    $('#ed-ovr').textContent = e.ovr;
    const want = R.POWERS[R.xfFor(e.auto)];
    $('#ed-xf-note').textContent = e.power === 'auto'
      ? (!want ? '' : e.ovr >= R.XF_MIN ? `Automatic gives him ${want.name}.` : `Automatic: he gets ${want.name} at ${R.XF_MIN} overall (needs +${R.XF_MIN - e.ovr}).`)
      : e.power && e.ovr < R.XF_MIN ? `He's under ${R.XF_MIN} overall, so he would not normally have an X-Factor. Edited players keep the one you pick.` : '';
    const boxes = $$('#pc [data-epk]');
    for (const el of boxes) { el.disabled = !e.perks; if (!e.perks) el.checked = e.auto.perks.includes(el.dataset.epk); }
    $('#pc .ed-perks').classList.toggle('auto', !e.perks);
  }
  function openEditor(id) {
    const p = L.P[id]; if (!p || GM || p.created) return;
    seenTip('editor');
    const t = team(p.t), ed = edits[id];
    const num = k => `<label class="ed-r"><span>${esc(L.ATTR_NAME[k] || k)}</span><input type="number" inputmode="numeric" min="0" max="99" step="1" data-ek="${k}" value="${Math.min(99, p.a[k])}" aria-label="${esc(L.ATTR_NAME[k] || k)}"></label>`;
    const rat = (R.GROUPS[p.pos] || [['Ratings', Object.keys(p.a)]]).map(([h, ks]) => { const l = ks.filter(k => p.a[k] != null); return l.length ? `<h4>${esc(h)}</h4><div class="ed-grid">${l.map(num).join('')}</div>` : ''; }).join('');
    const styles = R.STYLES[p.pos] || [];
    const xf = xfMode(ed);
    const xfs = Object.entries(R.POWERS).filter(([k, w]) => (XF_G[p.pos] || []).includes(w.g) || k === p.power);
    const pick = !!(ed && Array.isArray(ed.perks));
    const perks = Object.entries(R.PERKS).filter(([k, d]) => d.pos.includes(p.pos) || (SPEED_PK[k] || []).includes(p.pos));
    $('#pc').innerHTML = `<div class="pc-head" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}"><span class="pc-num">${p.num || ''}</span>
      <div><p>${esc(t.name)} · ${esc(p.pos)}</p><h2 id="pc-title">Edit ${esc(p.n)}</h2><p>Saved on this device. Counts in every season, for your team and the CPU's.</p></div>
      <span class="pc-ovr"><small>OVR</small><b id="ed-ovr">${p.ovr}</b></span></div>
      <div class="pc-body ed"><section><h3>Ratings <small class="fine">0 to 99. Overall updates as you type.</small></h3>${rat}</section>
      <section><h3>Abilities</h3>
        ${styles.length ? `<label class="ed-f"><span>Playstyle</span><select data-ef="style">${styles.map(x => `<option value="${x.id}"${p.style === x.id ? ' selected' : ''}>${esc(x.name)}: ${esc(x.desc)}</option>`).join('')}</select></label>` : ''}
        <label class="ed-f"><span>X-Factor</span><select data-ef="power">
          <option value="auto"${xf === 'auto' ? ' selected' : ''}>Automatic: his playstyle's X-Factor at ${R.XF_MIN}+ overall</option>
          <option value=""${xf === '' ? ' selected' : ''}>None</option>
          ${xfs.map(([k, w]) => `<option value="${k}"${xf === k ? ' selected' : ''}>${esc(w.name)}: ${esc(w.desc)}</option>`).join('')}</select></label>
        <p class="fine" id="ed-xf-note"></p>
        <label class="ed-f"><span>Perks</span><select data-ef="pkmode">
          <option value="auto"${pick ? '' : ' selected'}>Automatic: from his overall and playstyle</option>
          <option value="pick"${pick ? ' selected' : ''}>Pick them myself</option></select></label>
        <div class="ed-perks">${perks.map(([k, d]) => `<label class="ed-pk"><input type="checkbox" data-epk="${k}"${(p.perks || []).includes(k) ? ' checked' : ''}><span><b>${d.speed ? '💨 ' : ''}${esc(d.name)}</b><small>${esc(d.desc)}</small></span></label>`).join('')}</div>
        <div class="row"><button class="btn primary" data-edsave="${esc(id)}">Save changes</button><button class="btn" data-edcancel="${esc(id)}">Cancel</button>${ed ? `<button class="btn danger" data-edreset="${esc(id)}">Back to his real ratings</button>` : ''}</div>
      </section></div>`;
    $('#modal').hidden = false; $('#pc-close').focus();
    editorPreview();
  }
  function saveEditor(id) {
    const p = L.P[id]; if (!p) return;
    const e = readEditor(p);
    const diff = {}; for (const k of Object.keys(e.a)) if (e.a[k] !== p.base.a[k]) diff[k] = e.a[k];
    if (!Object.keys(diff).length && e.style === p.base.style && e.power === 'auto' && !e.perks) { delete edits[id]; unEdit(p); } // nothing left to change
    else { edits[id] = { a: diff, style: e.style, power: e.power, perks: e.perks }; applyEdit(p, edits[id]); }
    U.store.set(EDITS, edits);
    if (S && S.prog && S.prog[id]) { S.prog[id].up = {}; save(); } // the edit already includes his upgrades
    redepth(p);
    SFX.click(); upNote = { id, text: 'Saved. His new ratings and abilities count from the next snap.' };
    openPlayer(id); if (S) renderHub();
  }
  function resetEdit(id) {
    const p = L.P[id]; if (!p) return;
    delete edits[id]; U.store.set(EDITS, edits); unEdit(p); redepth(p);
    SFX.click(); upNote = { id, text: 'Back to his real ratings and abilities.' };
    openPlayer(id); if (S) renderHub();
  }

  /* ================================================================ player card */
  function openPlayer(id) {
    const p = L.P[id]; if (!p) return;
    const t = team(p.t);
    const mine = S && p.t === S.user && !GM, g = mine ? prog(p.id) : null;
    const upBtn = k => !mine ? '' : p.a[k] >= 99 ? '<span class="upb"></span>' : `<button class="upb" data-upk="${k}" data-upid="${esc(p.id)}" ${g.sp >= R.upCost(p.a[k]) ? '' : 'disabled'} title="Raise ${esc(L.ATTR_NAME[k] || k)} by 1 for ${R.upCost(p.a[k])} skill point${R.upCost(p.a[k]) > 1 ? 's' : ''}" aria-label="Raise ${esc(L.ATTR_NAME[k] || k)} by 1 (${R.upCost(p.a[k])} points)">+1<small>${R.upCost(p.a[k])}pt</small></button>`;
    const bar1 = k => p.a[k] == null ? '' : `<div class="bar${mine ? ' up' : ''}"><span>${esc(L.ATTR_NAME[k] || k)}</span><div><i class="${ovrCls(Math.min(99, p.a[k]))}" style="width:${Math.min(100, p.a[k])}%"></i></div><b>${p.a[k]}</b>${upBtn(k)}</div>`;
    const bars = (R.GROUPS[p.pos] || [['Ratings', Object.keys(p.a)]]).map(([h, ks]) => `<h4>${esc(h)}</h4>${ks.map(bar1).join('')}`).join('');
    const sty = R.styleOf(p), pwr = p.power ? R.POWERS[p.power] : null;
    const nx = !pwr && R.xfFor(p), nextXf = nx ? R.POWERS[nx] : null;
    const abil = `<div class="abil">
      ${sty ? `<div class="ab-row"><span class="ab-k">Playstyle</span><b>${esc(sty.name)}</b><small>${esc(sty.desc)}</small></div>` : ''}
      ${pwr ? `<div class="ab-row ab-pw"><span class="ab-k">⚡ X-Factor</span><b>${esc(pwr.name)}</b><small>${esc(pwr.desc)}</small><small><b>On fire:</b> +${R.BOOST} ${esc(pwr.boost.filter(k => p.a[k] != null).map(k => L.ATTR_NAME[k] || k).join(', '))}</small><small><b>Catches fire:</b> ${esc(pwr.fire)} <b>Cools off:</b> ${esc(pwr.cool)}</small></div>`
        : p.lockXf ? `<div class="ab-row ab-lock"><span class="ab-k">X-Factor</span><b>None</b><small>Set to none in the player editor.</small></div>`
        : nextXf ? `<div class="ab-row ab-lock"><span class="ab-k">🔒 X-Factor</span><b>${esc(nextXf.name)}</b><small>Unlocks at ${R.XF_MIN} overall (needs +${R.XF_MIN - p.ovr}). ${esc(nextXf.desc)}</small></div>` : ''}
      ${(p.perks || []).map(k => `<div class="ab-row"><span class="ab-k">${R.PERKS[k].speed ? '💨 Speed' : '◆ Perk'}</span><b>${esc(R.PERKS[k].name)}</b><small>${esc(R.PERKS[k].desc)}</small></div>`).join('')}
      ${!(p.perks || []).length ? '<p class="fine">No perks yet. The first perk comes at 78 overall, a second at 85 and a third at 92.</p>' : ''}</div>`;
    const sline = (s) => {
      if (!s) return '<p class="fine">No regular-season stats.</p>';
      const show = [['g', 'Games'], ['cmp', 'Cmp'], ['att', 'Att'], ['pyd', 'Pass yds'], ['ptd', 'Pass TD'], ['int', 'INT'], ['car', 'Carries'], ['ryd', 'Rush yds'], ['rtd', 'Rush TD'], ['tgt', 'Targets'], ['rec', 'Rec'], ['wyd', 'Rec yds'], ['wtd', 'Rec TD'], ['solo', 'Solo tkl'], ['ast', 'Ast tkl'], ['tfl', 'TFL'], ['dsk', 'Sacks'], ['qbh', 'QB hits'], ['dint', 'INT'], ['pd', 'PD'], ['ff', 'FF'], ['fgm', 'FGM'], ['fga', 'FGA'], ['lng', 'FG long'], ['xpm', 'XPM'], ['pun', 'Punts'], ['puy', 'Punt yds']];
      return `<dl class="stats">${show.filter(([k]) => s[k] != null).map(([k, l]) => `<div><dt>${l}</dt><dd>${num(s[k])}</dd></div>`).join('')}</dl>`;
    };
    const cmb = p.cmb ? `<dl class="stats">${[['forty', '40-yd', 's'], ['bench', 'Bench', ' reps'], ['vertical', 'Vertical', '"'], ['broad_jump', 'Broad', '"'], ['cone', '3-cone', 's'], ['shuttle', 'Shuttle', 's']].filter(([k]) => p.cmb[k]).map(([k, l, u]) => `<div><dt>${l}</dt><dd>${p.cmb[k]}${u}</dd></div>`).join('')}</dl>` : '<p class="fine">No combine results on file; physical ratings are estimated from size and age.</p>';
    const my = S && S.ss[id];
    const myLine = my ? `<dl class="stats">${[['gp', 'Games'], ['pc', 'Cmp'], ['pa', 'Att'], ['py', 'Pass yds'], ['ptd', 'Pass TD'], ['pi', 'INT'], ['ru', 'Carries'], ['ry', 'Rush yds'], ['rtd', 'Rush TD'], ['rec', 'Rec'], ['wy', 'Rec yds'], ['wtd', 'Rec TD'], ['tk', 'Tackles'], ['sk', 'Sacks'], ['di', 'INT'], ['pdf', 'PD'], ['fgm', 'FGM'], ['fga', 'FGA']].filter(([k]) => my[k]).map(([k, l]) => `<div><dt>${l}</dt><dd>${num(my[k])}</dd></div>`).join('')}</dl>` : '';
    const dr = p.dr && p.dr[1] ? `${p.dr[0]} draft, round ${p.dr[1]}, pick ${p.dr[2]}` : p.dr && p.dr[0] ? `Undrafted, ${p.dr[0]}` : 'Undrafted';
    const canMove = S && p.t === S.user && hubTab === 'roster';
    const canTrade = S && !GM && p.t !== S.user && S.phase === 'reg';
    const upHead = mine ? `<div class="up-head"><span><b>${g.sp}</b> skill point${g.sp === 1 ? '' : 's'} · ${g.xp}/${XP_SP} XP to the next<small>Each +1 costs the points shown: 1 below 70, 2 below 85, 3 below 92, 4 above.</small></span><button class="btn xs" data-auto="${esc(p.id)}" ${R.bestUp(p, g.sp) ? '' : 'disabled'}>Auto-spend</button></div>${upNote && upNote.id === p.id ? `<p class="up-note">${esc(upNote.text)}</p>` : ''}` : '';
    $('#pc').innerHTML = `<div class="pc-head" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}"><span class="pc-num">${p.num || ''}</span>
      <div><p>${esc(t.name)} · ${esc(p.pos)}${p.dpos && p.dpos !== p.pos ? ` (${esc(p.dpos)})` : ''}</p><h2 id="pc-title">${esc(p.n)}</h2>
      <p>Age ${p.age ?? '—'} · ${U.ht(p.ht)} · ${p.wt} lb · ${esc(p.col || '—')} · ${p.exp ? p.exp + ' yr exp' : 'Rookie'} · ${esc(dr)}</p></div>
      <span class="pc-ovr"><small>OVR</small><b>${p.ovr}</b>${sty ? `<small>${esc(sty.name)}</small>` : ''}</span></div>
      <div class="pc-body"><section>${!GM && !p.created ? `<p class="ed-bar">${edits[id] ? '<span class="tag">Edited</span>' : ''}<button class="btn xs" data-edit="${esc(id)}">Edit ratings and abilities</button></p>` : ''}${upNote && upNote.id === id && !mine ? `<p class="up-note">${esc(upNote.text)}</p>` : ''}<h3>Playstyle and abilities</h3>${abil}<h3>Ratings</h3>${upHead}${bars}<p class="fine">8-Bit Sunday's own estimates, built from real production, snap counts and combine results.</p></section>
      <section><h3>2026 season <small>through week ${L.meta.thruWeek}</small></h3>${sline(p.s26)}<h3>2025 season</h3>${sline(p.s25)}<h3>Combine</h3>${cmb}${myLine ? `<h3>With you this season</h3>${myLine}` : ''}
      ${S && S.inj[id] ? `<p class="tag inj">Injured · out ${S.inj[id]} week(s)</p>` : ''}${canMove ? `<p><button class="btn" data-start="${esc(id)}">Make starter</button></p>` : ''}${canTrade ? `<p><button class="btn" data-tradefor="${esc(id)}">Trade for him</button> <small class="fine">Trade value ${R.value(p)}</small></p>` : ''}</section></div>`;
    upNote = null;
    const m = $('#modal'); m.hidden = false; $('#pc-close').focus();
  }

  /* ================================================================ settings / depth actions */
  function moveDepth(id, dir) {
    const pos = L.P[id].pos, arr = S.depth[pos], i = arr.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; save(); renderHub();
  }
  function makeStarter(id) {
    const pos = L.P[id].pos, arr = S.depth[pos], i = arr.indexOf(id);
    if (i > 0) { arr.splice(i, 1); arr.unshift(id); save(); }
    $('#modal').hidden = true; renderHub();
  }

  /* ================================================================ dialogs inside the stage */
  function hideOverlays() { $$('.ov').forEach(o => o.hidden = true); $('#touch').hidden = true; }
  const HELP = {
    O: 'Snap: <kbd>Space</kbd> · Throw: <kbd>1</kbd>–<kbd>5</kbd> or tap a receiver · Move: arrows or <kbd>WASD</kbd> · Juke: <kbd>Space</kbd> · Plays: <kbd>1</kbd>–<kbd>0</kbd>',
    D: 'Pick a defender: tap him or <kbd>Q</kbd> · Snap: <kbd>Space</kbd> · Move: arrows or <kbd>WASD</kbd> · Dive / shed: <kbd>Space</kbd> or double tap · Switch: <kbd>Q</kbd> · Calls: <kbd>1</kbd>–<kbd>6</kbd>',
    V: 'Defense: pick a call in secret with <kbd>1</kbd>–<kbd>6</kbd> or a tap. The offense looks away.',
    K: '<b>P1</b> <kbd>WASD</kbd> move · <kbd>Space</kbd> snap, juke, dive · <kbd>Q</kbd> switch · <kbd>1</kbd>–<kbd>5</kbd> throw &nbsp; <b>P2</b> arrows · <kbd>Enter</kbd> · <kbd>.</kbd> switch · <kbd>6</kbd>–<kbd>0</kbd> throw',
  };
  /* on-screen buttons for touch screens: Juke on offense, Dive and Switch on defense */
  function setTouch(mode) {
    const coarse = matchMedia('(pointer: coarse)').matches;
    $('#touch').hidden = !mode || !coarse;
    $('#btn-juke').textContent = mode === 'D' ? 'Dive' : 'Juke';
    $('#btn-switch').hidden = mode !== 'D';
    if (mode) $('#help').innerHTML = GM && GM.pvp && GM.pvp.live ? HELP.K : HELP[mode];
  }
  function msg(title, html, buttons) {
    hideOverlays();
    const o = $('#ov-msg'); o.hidden = false;
    $('#msg-t').textContent = title; $('#msg-b').innerHTML = html;
    const bx = $('#msg-btns'); bx.innerHTML = '';
    buttons.forEach(([label, fn, cls]) => { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.textContent = label; b.onclick = () => { SFX.click(); o.hidden = true; fn(); }; bx.appendChild(b); });
    setTimeout(() => bx.querySelector('button')?.focus(), 30);
  }

  /* ================================================================ game setup */
  function startGame() {
    const g = userGame(S); if (!g) return;
    stopAttract();
    const user = userTeam(), opp = team(g.h === S.user ? g.a : g.h);
    const home = team(g.h), away = team(g.a);
    GM = {
      g, user, opp, home, away, userHome: g.h === S.user, playoff: S.phase === 'post',
      score: { U: 0, O: 0 }, q: 1, clock: QTR, poss: null, los: 35, by: MIDY, down: 1, togo: 10, fdX: 45,
      tos: { U: 3, O: 3 }, pend: 0, pendT: 0, box: {}, log: [], last: '', ot: false, over: false,
      firstRecv: null, dcall: 'balanced', ts: { U: { yds: 0, plays: 0, fd: 0, to: 0 }, O: { yds: 0, plays: 0, fd: 0, to: 0 } }, auto: true, drive: null,
      uS: null, oS: starters(opp, {}), flares: [],
    };
    GM.ad = adaptive() ? { reads: 0, n: 0, from: coach().level, cur: null, fires: 0 } : null;
    R.reset();
    careerStarter();
    GM.uS = starters(user, S.inj);
    if (isImp()) for (const p of opp.roster) R.ignite(p);
    adFires();
    field.auto = false; field.setTeams(home, away); field.userTeam = user; field.oppTeam = opp; field.diff = S.settings.diff;
    field.star = S.career ? S.career.id : null;
    field.onResult = onPlayResult;
    show('scr-play'); $('#sb').hidden = false; hideOverlays();
    field.lineup({ los: 35, by: MIDY, play: PLAYS[0], offTeam: user, defTeam: opp, offS: GM.uS, defS: GM.oS, user: false, fdX: 999 });
    field.phase = 'idle';
    updateSB();
    const userWins = Math.random() < 0.5;
    GM.firstRecv = userWins ? user.ab : opp.ab;
    msg('Coin toss', `<p>${esc(userWins ? user.name : opp.name)} won the toss and will receive.</p><p class="fine">${esc(away.ab)} at ${esc(home.ab)} · ${GM.playoff ? esc(S.playoffs.names[S.playoffs.round]) : 'Week ' + g.w} · ${LEN[S.settings.len].label} game, ${esc(diffLabel())}</p>${GM.ad && GM.ad.fires ? `<p class="fine">🔥 ${GM.ad.fires} of ${esc(opp.ab)}'s X-Factor stars are on fire from the opening kick.</p>` : ''}`,
      [['Kick off', () => kickoff(userWins ? 'O' : 'U'), 'primary']]);
  }

  /* ---------- stats ---------- */
  function bx(p) { return GM.box[p.id] = GM.box[p.id] || { t: p.t }; }
  function add(p, k, v = 1) { if (!p) return; const b = bx(p); b[k] = (b[k] || 0) + v; }

  /* ---------- Power-Ups: who caught fire, who cooled off ---------- */
  function fireNews(list, toLog) {
    for (const m of list) {
      GM.log.push(`Q${GM.q} ${U.fmtClock(GM.clock)} — ${m.text}`);
      if (m.on) GM.flares.push(m.p);
      if (toLog) logLine((m.on ? '🔥 ' : '❄ ') + m.text, m.on ? 'fire' : 'note');
    }
    return list.length ? ' ' + list.map(m => (m.on ? '🔥 ' : '❄ ') + m.text + '.').join(' ') : '';
  }
  function showFlares() {
    for (const p of GM.flares) field.flare(p, 'ON FIRE');
    GM.flares = [];
  }

  /* ---------- clock ---------- */
  function huddle(side) {
    const late = (GM.q === 2 || GM.q >= 4) && GM.clock <= 120;
    const diff = side === 'U' ? GM.score.U - GM.score.O : GM.score.O - GM.score.U;
    let h = LEN[cfg().len].hud;
    if (late) h = diff <= 0 || GM.q === 2 ? 11 : 38;
    if (GM.q >= 4 && GM.clock <= 300 && diff > 0) h = Math.max(h, 40);
    return h;
  }
  function runClock(sec) {
    const before = GM.clock;
    GM.clock = Math.max(0, GM.clock - sec);
    if ((GM.q === 2 || GM.q === 4) && before > 120 && GM.clock < 120 && !GM.ot) { GM.clock = 120; GM.twoMin = true; }
    updateSB();
  }

  /* ---------- kickoffs ---------- */
  function kickoff(kicker, free) {
    hideOverlays();
    let start = 35, note = 'Touchback.';
    if (!free && Math.random() < 0.3) { start = U.rint(22, 44); note = `Returned to the ${start}.`; }
    if (free) { start = U.rint(30, 45); note = `Free kick returned to the ${start}.`; }
    if (Math.random() < 0.004) { // kick return TD
      const recv = kicker === 'U' ? 'O' : 'U';
      score(recv, 6, 'Kickoff returned for a touchdown!');
      return afterTD(recv);
    }
    if (kicker === 'U') { GM.last = `Kickoff: ${GM.opp.ab} start at their ${start}. ${note}`; oppDrive(start); }
    else { GM.last = `${GM.prevLast ? GM.prevLast + ' ' : ''}` + (GM.pvp ? `Kickoff: ${GM.user.ab} start at their ${start}. ${note}` : `Kickoff: you start at your ${start}. ${note}`); GM.prevLast = null; userDrive(10 + start); }
  }

  function score(side, pts, why) {
    GM.score[side] += pts; updateSB();
    GM.log.push(`Q${GM.q} ${U.fmtClock(GM.clock)} — ${side === 'U' ? GM.user.ab : GM.opp.ab} ${why} (${GM.score.U}-${GM.score.O})`);
  }

  /* ================================================================ user offense */
  function userDrive(x) {
    GM.poss = 'U'; GM.los = x; GM.down = 1; GM.togo = Math.min(10, 110 - x); GM.fdX = x + GM.togo; GM.by = MIDY;
    GM.driveStart = x;
    showCall();
  }

  function showCall(opts = {}) {
    if (GM.over) return;
    if (GM.pvp && !GM.pvpD) return pvpDefCall(opts);
    hideOverlays();
    const o = $('#ov-call'); o.hidden = false;
    GM.pendT = 0; GM.calling = true; GM.twoPt = !!opts.twoPt;
    field.phase = 'idle'; field.o = null;
    field.lineup({ los: GM.los, by: GM.by, play: PLAYS[0], offTeam: GM.user, defTeam: GM.opp, offS: GM.uS, defS: GM.oS, user: false, fdX: GM.twoPt ? 999 : GM.fdX, down: GM.down, mirror: !!GM.flipped });
    field.phase = 'idle';
    showFlares();
    const kickerS = GM.uS.K[0], fgDist = Math.round(110 - GM.los + 17);
    const fgP = Math.round(fgChance(kickerS, fgDist) * 100);
    const late = (GM.q === 2 || GM.q >= 4) && GM.clock <= 120;
    const lead = GM.score.U - GM.score.O;
    const sit = GM.twoPt ? 'Two-point try from the 2' : `${ordinal(GM.down)} & ${GM.fdX >= 110 ? 'Goal' : GM.togo} · ball on ${yl(GM.los)}`;
    $('#call-sit').textContent = sit;
    $('#call-last').textContent = (GM.pvp ? `${pName('U')} on offense. ` : '') + (GM.last || '');
    const sc = $('#call-scout');
    sc.hidden = !adaptive();
    if (adaptive()) sc.innerHTML = `${levelBar()}<span class="rep">${esc(Coach.report(coach(), { down: GM.down, togo: GM.togo, ballX: GM.los }, GM.uS))}</span>`;
    $('#call-plays').innerHTML = PLAYS.map((p, i) => `<button class="play" data-play="${i}"><span class="pk">${i < 9 ? i + 1 : 0}</span>${playIcon(p)}<b>${esc(p.name)}</b><small>${esc(p.tip)}</small></button>`).join('');
    const sp = [];
    if (!GM.twoPt) {
      if (GM.down === 4 || GM.los > 70) sp.push(`<button class="btn" data-sp="fg" ${fgDist > 66 ? 'disabled' : ''}>Field goal · ${fgDist} yd · ${fgP}%</button>`);
      if (GM.down === 4) sp.push(`<button class="btn" data-sp="punt">Punt</button>`);
      if (late && lead > 0) sp.push(`<button class="btn" data-sp="kneel">Kneel</button>`);
      if (late && GM.pend > 0) sp.push(`<button class="btn" data-sp="spike">Spike</button>`);
      sp.push(`<button class="btn" data-sp="to" ${GM.tos.U && GM.pend > 0 ? '' : 'disabled'}>Timeout (${GM.tos.U})</button>`);
    }
    sp.push(`<label class="flip"><input type="checkbox" id="flip" ${GM.flip ? 'checked' : ''}> Flip play</label>`);
    $('#call-sp').innerHTML = sp.join('');
    $('#help').innerHTML = GM.pvp && GM.pvp.live ? HELP.K : HELP.O;
    updateSB();
    setTimeout(() => o.querySelector('.play')?.focus({ preventScroll: true }), 30);
  }

  function playIcon(p) {
    // tiny route diagram drawn from the real route data
    const W = 60, H = 34, ox = 10, oy = 17, sx = 1.6, sy = 0.55;
    const form = { X: [0, -14], SL: [0, -8], TE: [0, 5.5], Z: [0, 14], RB: [p.form === 'gun' ? -5 : -6.5, p.form === 'gun' ? 2.2 : 0] };
    let path = '';
    for (const [role, [fx, fy]] of Object.entries(form)) {
      const name = p.r[role], R = ROUTES[name];
      const inn = fy < 0 ? 1 : fy > 0 ? -1 : -1;
      const x0 = ox + fx * sx, y0 = oy + fy * sy * 2.2;
      if (R) path += `<polyline points="${[[0, 0], ...R.pts].map(([dx, dy]) => `${(x0 + dx * sx * 0.9).toFixed(1)},${(y0 + dy * inn * sy * 2).toFixed(1)}`).join(' ')}"/>`;
      else path += `<rect x="${x0 - 1.5}" y="${y0 - 1.5}" width="3" height="3" class="blk"/>`;
    }
    if (p.type !== 'pass') {
      const lane = p.lane || [[-2.5, 0.8], [2, 1.5], [12, 1.5]];
      path += `<polyline class="run" points="${[[-6.5, 0], ...lane].map(([dx, dy]) => `${(ox + dx * sx * 0.9 + 6).toFixed(1)},${(oy + dy * sy * 2).toFixed(1)}`).join(' ')}"/>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="${ox + 1}" y1="2" x2="${ox + 1}" y2="${H - 2}" class="los"/>${path}</svg>`;
  }

  function callPlay(i) {
    if (!GM || !GM.calling) return;
    const play = PLAYS[i]; if (!play) return;
    SFX.click();
    GM.flip = $('#flip')?.checked || false;
    if (!commitPending()) return;
    GM.calling = false; hideOverlays();
    if (document.activeElement) document.activeElement.blur();
    const dp = GM.pvp ? GM.pvpD : null; GM.pvpD = null;
    const prevent = !!(dp && dp.prevent), stack = !!(dp && dp.stack);
    let dcall, B = null, adapt = null;
    if (dp) dcall = dp.dcall;
    else if (adaptive()) {
      const A = coach();
      if (GM.down === 4 && !GM.twoPt) Coach.note4th(A, true);
      const dc = Coach.callDefense(A, { down: GM.down, togo: GM.togo, ballX: GM.los, play, protect: GM.q >= 4 && GM.clock < 240 && GM.score.O > GM.score.U });
      dcall = dc.call; adapt = Coach.hints(A, dc); B = Coach.bal(A.level, false);
      GM.ad = GM.ad || { reads: 0, n: 0, from: A.level, cur: null, fires: 0 };
      GM.ad.cur = { play, call: dc.call, sk: dc.sk, down: GM.down, togo: GM.togo, two: GM.twoPt };
      if (dc.read) GM.ad.reads++;
    } else dcall = chooseDefense();
    field.onResult = onPlayResult; field.onSnap = null;
    const pvp = GM.pvp ? { o: GM.pvp.p.U, d: GM.pvp.p.O, live: GM.pvp.live } : null;
    field.lineup({ los: GM.los, by: GM.by, play, offTeam: GM.user, defTeam: GM.opp, offS: GM.uS, defS: GM.oS, user: true, dcall, diff: diffNow(), B, adapt, fdX: GM.twoPt ? 999 : GM.fdX, flip: GM.flip, prevent, stack, down: GM.down, mirror: !!GM.flipped, pvp });
    GM.curPlay = play;
    setTouch('O');
  }

  function chooseDefense() {
    const ld = GM.score.O - GM.score.U, late = GM.q >= 4 && GM.clock < 240;
    const w = GM.togo >= 8 ? { man: 15, cover2: 35, cover3: 35, blitz: 15 } : GM.togo <= 2 ? { man: 40, cover2: 10, cover3: 20, blitz: 30 } : { man: 30, cover2: 20, cover3: 30, blitz: 20 };
    if (late && ld > 0) { w.cover2 += 30; w.blitz = 5; }
    return U.wpick(Object.keys(w), k => w[k]);
  }

  // Apply the huddle time that ran while the play was being called. Returns false if the quarter ended first.
  function commitPending() {
    if (GM.pend > 0) {
      const used = GM.pend; GM.pend = 0;
      if (used >= GM.clock && !GM.twoPt) { GM.clock = 0; updateSB(); endQuarter(); return false; }
      runClock(used);
    }
    return true;
  }

  function special(k) {
    SFX.click();
    if (k === 'dto') {
      if (!GM || !GM.dcalling || GM.tos.U <= 0 || GM.pend <= 0) return;
      GM.tos.U--; const used = Math.min(GM.pend, Math.floor(GM.pendT)); GM.pend = 0; runClock(used);
      GM.last = `Timeout ${GM.user.ab}. Clock stopped at ${U.fmtClock(GM.clock)}.`;
      return showDefCall();
    }
    if (GM && GM.pvp && k !== 'to') GM.pvpD = null;
    if (k === 'simdrive') {
      if (!GM || !GM.drive) return;
      if (GM.pend > 0) { GM.dcalling = false; if (!commitPending()) return; }
      GM.dcalling = false; GM.simDrive = true; GM.auto = true;
      if (GM.dplay) GM.dcall = GM.dplay.sim;
      hideOverlays(); oppLineup();
      $('#ov-def').hidden = false; renderDefCalls();
      if (GM.last) logLine(GM.last, 'note');
      return scheduleOpp(500);
    }
    if (k === 'to') { if (GM.tos.U > 0 && GM.pend > 0) { GM.tos.U--; const used = Math.min(GM.pend, Math.floor(GM.pendT)); GM.pend = 0; runClock(used); GM.last = `Timeout ${GM.user.ab}. Clock stopped at ${U.fmtClock(GM.clock)}.`; showCall(); } return; }
    if (k === 'spike') { if (!commitPending()) return; GM.calling = false; runClock(3); GM.down++; GM.togo = GM.fdX - GM.los; GM.last = 'Spiked to stop the clock.'; return nextUserSnap(); }
    if (k === 'kneel') { if (!commitPending()) return; GM.calling = false; runClock(4); GM.pend = 40; GM.los = Math.max(11, GM.los - 1); GM.down++; GM.togo = GM.fdX - GM.los; GM.last = 'QB kneels.'; if (GM.clock <= 0) return endQuarter(); return nextUserSnap(); }
    if ((k === 'punt' || k === 'fg') && adaptive() && GM.down === 4) Coach.note4th(coach(), false);
    if (k === 'punt') { if (!commitPending()) return; GM.calling = false; return doPunt(); }
    if (k === 'fg') { if (!commitPending()) return; GM.calling = false; return doFG(); }
  }

  function nextUserSnap() {
    if (GM.down > 4) { GM.last += ' Turnover on downs.'; GM.ts.U.to++; return oppDrive(110 - GM.los); }
    if (GM.clock <= 0) return endQuarter();
    showCall();
  }

  function doPunt() {
    const p = GM.uS.P[0];
    const dist = puntDist(p), pin = R.fx(p, 'pin');
    let land = GM.los + dist;
    let ret = 0, txt;
    if (land >= 110 && pin) { land = 105; txt = `${U.initial(p)} pins it at the 5. Coffin corner!`; }
    else if (land >= 110) { land = 90; txt = `${p ? U.initial(p) : 'Punt'} ${dist} yards into the end zone. Touchback.`; }
    else { ret = Math.random() < 0.4 || pin ? 0 : U.rint(0, 14); land -= ret; txt = `${p ? U.initial(p) : 'Punt'} punts ${dist} yards${ret ? `, returned ${ret}` : ', fair catch'}.`; }
    txt += fireNews(R.punt(p, dist));
    if (p) { add(p, 'pun'); add(p, 'puy', dist); }
    SFX.kick(); runClock(8);
    GM.last = txt; GM.log.push(`Q${GM.q} ${txt}`);
    if (GM.clock <= 0) { GM.pendingPoss = { side: 'O', yl: 110 - land }; return endQuarter(); }
    oppDrive(Math.round(110 - land));
  }

  function doFG(pat) {
    hideOverlays();
    const k = GM.uS.K[0];
    const dist = pat ? 33 : Math.round(110 - GM.los + 17);
    GM.kicking = true; updateSB();
    field.startKick({ dist, kicker: k, team: GM.user, label: pat ? 'EXTRA POINT' : 'FIELD GOAL', kk: adaptive() ? Coach.kick(coach().level) : null, onDone: good => {
      GM.kicking = false;
      if (k) { add(k, pat ? 'xpa' : 'fga'); if (good) add(k, pat ? 'xpm' : 'fgm'); }
      const heatTxt = pat ? '' : fireNews(R.kick(k, good));
      if (pat) { if (good) score('U', 1, 'extra point good'); GM.last = good ? 'Extra point is good.' : 'Extra point missed.'; return afterScoreKick('U'); }
      runClock(5);
      if (good) { score('U', 3, `${dist}-yard field goal`); GM.last = `${dist}-yard field goal is good.` + heatTxt; return afterScoreKick('U'); }
      GM.last = `${dist}-yard field goal missed.` + heatTxt; GM.log.push(`Q${GM.q} ${GM.last}`);
      const spot = Math.min(GM.los - 7, 90);
      if (GM.clock <= 0) { GM.pendingPoss = { side: 'O', yl: 110 - spot }; return endQuarter(); }
      oppDrive(110 - spot);
    } });
  }

  function onPlayResult(res) {
    setTouch(null);
    if (!GM || GM.over) return;
    const los = GM.los, qb = GM.uS.QB[0];
    const dur = Math.max(3, Math.round(res.dur));
    GM.ts.U.plays++;
    if (GM.ad && GM.ad.cur) { Coach.noteOffense(coach(), { ...GM.ad.cur, res }); GM.ad.n++; GM.ad.cur = null; }
    let clockStops = false, txt = '';
    // --- stats
    if (res.kind === 'inc' || res.kind === 'int' || res.kind === 'pass') { add(qb, 'pa'); add(res.target || res.rec, 'tg'); }
    if (res.kind === 'inc') { clockStops = true; txt = `Incomplete${res.target ? ' to ' + U.initial(res.target) : ''}${res.pdBy ? `, broken up by ${U.initial(res.pdBy)}` : res.drop ? ', dropped' : ''}.`; add(res.pdBy, 'pdf'); }
    if (res.kind === 'int') { add(qb, 'pi'); add(res.intBy, 'di'); add(res.tackler, 'tk'); txt = `INTERCEPTED by ${U.initial(res.intBy)}!`; GM.ts.U.to++; }
    if (res.kind === 'pass') { add(qb, 'pc'); add(qb, 'py', res.yards); add(res.rec, 'rec'); add(res.rec, 'wy', res.yards); txt = `${U.initial(qb)} to ${U.initial(res.rec)} for ${res.yards} yd${Math.abs(res.yards) === 1 ? '' : 's'}.`; if (res.td) { add(qb, 'ptd'); add(res.rec, 'wtd'); } }
    if (res.kind === 'run') { add(res.carrier, 'ru'); add(res.carrier, 'ry', res.yards); txt = `${U.initial(res.carrier)} runs for ${res.yards} yd${Math.abs(res.yards) === 1 ? '' : 's'}.`; if (res.td) add(res.carrier, 'rtd'); }
    if (res.kind === 'sack') { add(qb, 'skd'); add(res.tackler, 'sk'); add(res.tackler, 'tk'); txt = `Sacked by ${U.initial(res.tackler)} for ${res.yards}.`; }
    else if (res.tackler && res.kind !== 'int') add(res.tackler, 'tk');
    if (res.oob) { clockStops = true; txt += ' Out of bounds.'; }
    // --- Power-Up heat
    const evKind = res.fumbleLost ? 'fumble' : res.kind;
    txt += fireNews(R.afterPlay({ kind: evKind, yards: res.yards, td: !!res.td, qb, tgt: res.rec || res.target, carrier: res.fumbleLost ? (res.carrier || res.rec) : res.carrier, def: res.tackler || res.intBy || res.pdBy || res.fumbleBy, drop: !!res.drop, pd: !!res.pdBy, pres: res.pres }, GM.uS, GM.oS));
    // --- two point try
    if (GM.twoPt) {
      GM.twoPt = false; runClock(0);
      if (res.td) { score('U', 2, 'two-point conversion'); GM.last = 'Two-point conversion is good!'; }
      else GM.last = 'Two-point try fails.';
      return afterScoreKick('U');
    }
    runClock(dur);
    if (res.kind === 'int') {
      if (res.retTD) { score('O', 6, `interception return TD by ${res.intBy.n}`); GM.last = txt + ' Returned for a touchdown.'; return afterTD('O'); }
      const x = res.endX >= 110 ? 90 : res.endX;
      GM.last = txt + (res.endX >= 110 ? ' Touchback.' : ` Returned to the ${yl(x).replace('own', GM.user.ab).replace('opp', GM.opp.ab)}.`);
      GM.log.push(`Q${GM.q} ${GM.last}`);
      if (GM.clock <= 0) { GM.pendingPoss = { side: 'O', yl: 110 - x }; return endQuarter(); }
      return oppDrive(110 - x);
    }
    if (res.td) { GM.ts.U.yds += res.yards; score('U', 6, txt.replace(/\.$/, '') + ', touchdown'); GM.last = txt + ' TOUCHDOWN!'; return afterTD('U'); }
    if (res.safety) { score('O', 2, 'safety'); GM.last = txt + ' Safety!'; return safetyKick('U'); }
    const nx = res.kind === 'inc' ? los : res.endX;
    if (res.kind !== 'inc') GM.ts.U.yds += res.yards;
    if (res.fumbleLost) {
      GM.ts.U.to++; add(res.fumbleBy, 'ff');
      GM.last = txt + ' FUMBLE — recovered by the defense.'; GM.log.push(`Q${GM.q} ${GM.last}`);
      if (GM.clock <= 0) { GM.pendingPoss = { side: 'O', yl: 110 - nx }; return endQuarter(); }
      return oppDrive(110 - nx);
    }
    GM.los = U.clamp(nx, 10.5, 109); if (res.kind !== 'inc') GM.by = U.clamp(field.ball.y, HASH[0], HASH[1]);
    if (GM.los >= GM.fdX) { GM.down = 1; GM.togo = Math.min(10, 110 - GM.los); GM.fdX = GM.los + GM.togo; GM.ts.U.fd++; txt += ' FIRST DOWN!'; }
    else { GM.down++; GM.togo = Math.max(1, Math.round(GM.fdX - GM.los)); }
    GM.last = txt;
    GM.pend = clockStops ? 0 : huddle('U');
    if (GM.clock <= 0) return endQuarter();
    if (GM.down > 4) { GM.last += ' Turnover on downs.'; GM.ts.U.to++; GM.log.push(`Q${GM.q} ${GM.last}`); GM.pend = 0; return oppDrive(110 - GM.los); }
    showCall();
  }

  function afterTD(side) {
    GM.pend = 0;
    if (side === 'U') {
      const k = GM.uS.K[0];
      msg('Touchdown!', `<p>${esc(GM.last)}</p><p>Kick the extra point (${k ? esc(U.initial(k)) : 'kicker'}) or go for two from the 2-yard line?</p>`, [
        ['Kick extra point', () => { if (adaptive()) Coach.noteTwo(coach(), false); doFG(true); }, 'primary'],
        ['Go for two', () => { if (adaptive()) Coach.noteTwo(coach(), true); GM.los = 108; GM.by = MIDY; GM.down = 1; GM.togo = 2; GM.fdX = 110; showCall({ twoPt: true }); }],
      ]);
    } else {
      if (GM.pvp) { swapSides(); return afterTD('U'); } // a defensive score: the scoring player picks kick or two
      const k = GM.oS.K[0];
      const trail = GM.score.O - GM.score.U;
      const goTwo = GM.q >= 4 && [-2, -5, -10, 1, 5].includes(trail) && GM.clock < 600 || adaptive() && Math.random() < Coach.twoRate(coach()) * 0.8; // Adaptive copies your PAT habit
      let t;
      if (goTwo) { const ok = Math.random() < 0.48; if (ok) score('O', 2, 'two-point conversion'); t = ok ? 'Two-point try is good.' : 'Two-point try fails.'; }
      else { const ok = Math.random() < fgChance(k, 33); if (k) { add(k, 'xpa'); if (ok) add(k, 'xpm'); } if (ok) score('O', 1, 'extra point'); t = ok ? 'Extra point is good.' : 'Extra point is no good!'; }
      GM.last = (GM.last ? GM.last + ' ' : '') + t;
      afterScoreKick('O');
    }
  }

  function afterScoreKick(side) {
    updateSB();
    if (GM.clock <= 0) { GM.pendingKick = side; return endQuarter(); }
    if (GM.ot && GM.score.U !== GM.score.O) return endGame();
    if (side === 'U') {
      const trail = GM.score.O - GM.score.U;
      if (GM.q >= 4 && GM.clock < 300 && trail > 0) {
        return msg('Kickoff', `<p>${esc(GM.last)}</p><p>You're behind late. Try an onside kick? About 1 in 8 is recovered.</p>`, [
          ['Kick it deep', () => kickoff('U'), 'primary'],
          ['Onside kick', () => { runClock(4); if (Math.random() < (isImp() ? 0.01 : adaptive() ? Coach.onside(coach().level) : 0.13)) { GM.last = 'ONSIDE KICK RECOVERED!'; userDrive(60 - 10); } else { GM.last = 'Onside kick recovered by ' + GM.opp.ab + '.'; oppDrive(50); } }],
        ]);
      }
      return msg('Kickoff', `<p>${esc(GM.last)}</p>`, [['Kick off', () => kickoff('U'), 'primary']]);
    }
    GM.prevLast = GM.last; // the opponent just scored: keep that line on screen after the kickoff
    kickoff('O');
  }

  function safetyKick(side) { // side = team that gave up the safety and must free kick
    updateSB();
    if (GM.ot) return endGame();
    if (GM.clock <= 0) { GM.pendingKick = side; GM.pendingFree = true; return endQuarter(); }
    msg('Safety', `<p>${esc(GM.last)}</p><p>${side === 'U' ? 'You free kick from your 20.' : GM.opp.ab + ' must free kick to you.'}</p>`, [['Continue', () => kickoff(side, true), 'primary']]);
  }

  /* ================================================================ opponent drive
     Two ways to defend: play each snap on the field yourself (default), or call the scheme and watch the drive. */
  const DPLAYS = [
    { id: 'man', name: 'Man Press', dcall: 'man', sim: 'balanced', tip: 'Corners jam and trail. Good against quick throws.' },
    { id: 'cover2', name: 'Cover 2', dcall: 'cover2', sim: 'balanced', tip: 'Two deep safeties take away the bomb.' },
    { id: 'cover3', name: 'Cover 3', dcall: 'cover3', sim: 'balanced', tip: 'Three deep zones, four underneath.' },
    { id: 'blitz', name: 'Blitz', dcall: 'blitz', sim: 'blitz', tip: 'Send the linebackers. Sacks or big plays.' },
    { id: 'stack', name: 'Stack the Box', dcall: 'cover3', stack: true, sim: 'runstop', tip: 'Eight near the line. Stuffs the run.' },
    { id: 'prevent', name: 'Prevent', dcall: 'cover2', prevent: true, sim: 'prevent', tip: 'Everyone deep. Gives up short gains.' },
  ];
  const playDefense = () => S.settings.dmode !== 'sim' && !GM.simDrive;
  const situOf = d => `${ordinal(d.down)} & ${d.yl + d.togo >= 100 ? 'Goal' : d.togo} at ${d.yl < 50 ? GM.opp.ab + ' ' + d.yl : d.yl === 50 ? '50' : GM.user.ab + ' ' + (100 - d.yl)}`;

  function oppDrive(ylStart) {
    if (GM.pvp) { swapSides(); return userDrive(U.clamp(10 + ylStart, 11, 109)); } // 2 players: the other player takes the offense
    GM.poss = 'O'; GM.pend = 0; GM.simDrive = false; GM.oby = MIDY;
    GM.drive = { yl: U.clamp(Math.round(ylStart), 1, 99), down: 1, togo: Math.min(10, 100 - Math.round(ylStart)), plays: 0, lines: [], startYl: ylStart };
    hideOverlays();
    $('#def-lines').innerHTML = '';
    $('#def-head').textContent = `${GM.opp.name} ball`;
    $('#def-mirror').hidden = !adaptive();
    oppLineup();
    if (playDefense()) return showDefCall();
    $('#ov-def').hidden = false;
    renderDefCalls();
    if (GM.last) logLine(GM.last, 'note');
    scheduleOpp(900);
  }

  function oppLineup() {
    const d = GM.drive;
    const play = U.pick(PLAYS.filter(p => p.type !== 'qbrun'));
    field.lineup({ los: 10 + d.yl, by: GM.oby || MIDY, play, offTeam: GM.opp, defTeam: GM.user, offS: GM.oS, defS: GM.uS, user: false, mirror: true, fdX: 10 + d.yl + d.togo, down: d.down, dcall: 'man' });
    field.phase = 'drive';
    showFlares();
    if (adaptive()) $('#def-mirror').innerHTML = `${levelBar()}<span>${esc(Coach.mirrorNote(coach(), d))}</span>`;
    GM.los = 110 - d.yl; updateSB();
  }

  /* the opponent's play: more passes on long downs, a QB keeper now and then for running quarterbacks */
  function oppPickPlay(d) {
    if (adaptive()) return Coach.mirrorPlay(coach(), d, GM.oS.QB[0]);
    const passP = d.togo >= 8 ? 0.7 : d.togo <= 2 ? 0.35 : 0.55;
    const qb = GM.oS.QB[0];
    if ((qb?.a.MOB || 0) > 82 && Math.random() < 0.12) return PLAYS.find(p => p.type === 'qbrun');
    const type = Math.random() < passP ? 'pass' : 'run'; // one coin flip for the whole call (not one per play)
    return U.pick(PLAYS.filter(p => p.type === type));
  }

  /* defensive huddle: pick the call, then line up on the field */
  function showDefCall() {
    if (!GM || GM.over || !GM.drive) return;
    const d = GM.drive;
    if (d.down === 4 && oppFourthDown()) return;
    hideOverlays();
    oppLineup();
    const o = $('#ov-dcall'); o.hidden = false;
    $('#dcall-sit').textContent = `${GM.opp.ab} ball · ${situOf(d)}`;
    $('#dcall-last').textContent = GM.last || '';
    const ms = $('#dcall-scout');
    ms.hidden = !adaptive();
    if (adaptive()) ms.innerHTML = `${levelBar()}<span class="rep">${esc(Coach.mirrorNote(coach(), d))}</span>`;
    $('#dcall-plays').innerHTML = DPLAYS.map((p, i) => `<button class="play" data-dplay="${i}"><span class="pk">${i + 1}</span>${defIcon(p)}<b>${esc(p.name)}</b><small>${esc(p.tip)}</small></button>`).join('');
    $('#dcall-sp').innerHTML = `<button class="btn" data-sp="dto" ${GM.tos.U > 0 && GM.pend > 0 ? '' : 'disabled'}>Timeout (${GM.tos.U})</button><button class="btn" data-sp="simdrive">Sim the rest of this drive</button><span class="fine">After the call: tap a defender (or Q) to pick him, then snap. Move with arrows or a finger. Space or double tap: dive / shed. Q: switch.</span>`;
    GM.dcalling = true;
    $('#help').innerHTML = HELP.D;
    updateSB();
    setTimeout(() => o.querySelector('.play')?.focus({ preventScroll: true }), 30);
  }

  function defIcon(p) {
    const W = 60, H = 34, l = 20; let g = '';
    const dot = (x, y) => `<rect x="${x - 1.5}" y="${y - 1.5}" width="3" height="3" class="blk"/>`;
    const zone = (x, y, r) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.7}" class="zn"/>`;
    const arrow = (x1, y1, x2, y2) => `<polyline points="${x1},${y1} ${x2},${y2}"/>`;
    if (p.id === 'man') { for (const y of [5, 12, 22, 29]) g += arrow(l + 4, y, l + 14, y); g += zone(l + 30, 17, 7); }
    if (p.id === 'cover2') { g += zone(l + 30, 9, 7) + zone(l + 30, 25, 7); for (const y of [5, 12, 17, 22, 29]) g += dot(l + 12, y); }
    if (p.id === 'cover3') { g += zone(l + 32, 6, 5) + zone(l + 32, 17, 5) + zone(l + 32, 28, 5); for (const y of [8, 15, 20, 27]) g += dot(l + 12, y); }
    if (p.id === 'blitz') { for (const y of [10, 17, 24]) g += `<polyline class="run" points="${l + 8},${y} ${l - 6},${y + (17 - y) * 0.4}"/>`; g += zone(l + 30, 17, 6); }
    if (p.id === 'stack') { for (const y of [6, 11, 16, 21, 26, 31]) g += dot(l + 4, y); for (const y of [12, 22]) g += dot(l + 9, y); g += zone(l + 30, 17, 6); }
    if (p.id === 'prevent') { for (const y of [5, 13, 21, 29]) g += zone(l + 33, y, 4); g += dot(l + 14, 12) + dot(l + 14, 22); }
    return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="${l}" y1="2" x2="${l}" y2="${H - 2}" class="los"/>${g}</svg>`;
  }

  function callDefense(i) {
    if (GM && GM.pvp) return pvpPickD(i);
    if (!GM || !GM.dcalling || !GM.drive) return;
    const dp = DPLAYS[i]; if (!dp) return;
    SFX.click(); GM.dcalling = false; GM.dplay = dp;
    hideOverlays();
    if (document.activeElement) document.activeElement.blur();
    if (!commitPending()) return;
    if (oppKneelOK()) return oppKneel();
    const d = GM.drive, play = oppPickPlay(d);
    if (adaptive()) Coach.noteDcall(coach(), dp.sim);
    field.onResult = onDefResult;
    field.onSnap = () => { GM.ctrlIdx = field.ctrlIndex(); };
    field.lineup({ los: 10 + d.yl, by: GM.oby || MIDY, play, offTeam: GM.opp, defTeam: GM.user, offS: GM.oS, defS: GM.uS, user: false, userD: true, mirror: true,
      fdX: 10 + d.yl + d.togo, down: d.down, dcall: dp.dcall, stack: !!dp.stack, prevent: !!dp.prevent, diff: diffNow(), B: adaptive() ? Coach.bal(coach().level, true) : null, ctrlIdx: GM.ctrlIdx || 0 });
    showFlares();
    setTouch('D');
  }

  /* turn a play the user defended on the field into the same shape the drive logic uses */
  function onDefResult(res) {
    setTouch(null);
    if (!GM || GM.over || !GM.drive) return;
    const d = GM.drive, qb = GM.oS.QB[0], I = U.initial;
    GM.oby = U.clamp(field.ball.y, HASH[0], HASH[1]);
    // keep the yard line in step with what happened on the field (touchdown, safety or neither)
    let y = res.yards || 0;
    if (res.kind === 'pass' || res.kind === 'run' || res.kind === 'sack') {
      y = res.td ? Math.max(y, 100 - d.yl) : Math.min(y, 99 - d.yl);
      y = res.safety ? Math.min(y, -d.yl) : Math.max(y, 1 - d.yl);
    }
    let r;
    const rcv = res.fumbleBy || res.tackler;
    const fum = (carrier, base) => ({ ...base, kind: 'fumble', carrier, def: rcv, text: `${I(carrier)} fumbles! Recovered by ${rcv ? I(rcv) : 'the defense'}` });
    if (res.kind === 'pass') {
      r = { kind: 'pass', yards: y, qb, tgt: res.rec, def: res.tackler, oob: res.oob, text: `${I(qb)} to ${I(res.rec)} for ${y}` };
      if (res.fumbleLost) r = fum(res.rec, { yards: y, qb, tgt: res.rec });
    } else if (res.kind === 'run') {
      r = { kind: 'run', yards: y, carrier: res.carrier, def: res.tackler, oob: res.oob, text: `${I(res.carrier)} runs for ${y}` };
      if (res.fumbleLost) r = fum(res.carrier, { yards: y });
    } else if (res.kind === 'sack') {
      r = { kind: 'sack', yards: y, qb, def: res.tackler, text: `${I(qb)} sacked by ${res.tackler ? I(res.tackler) : 'the defense'} for ${y}` };
      if (res.fumbleLost) r = fum(qb, { yards: y, qb, sack: true });
    } else if (res.kind === 'inc') {
      r = { kind: 'inc', yards: 0, qb, tgt: res.target, def: res.pdBy, pd: !!res.pdBy, drop: !!res.drop,
        text: res.pdBy ? `${I(qb)} pass broken up by ${I(res.pdBy)}` : `${I(qb)} incomplete${res.target ? ' to ' + I(res.target) : ''}${res.drop ? ' (dropped)' : ''}` };
    } else if (res.kind === 'int') {
      r = { kind: 'int', yards: 0, qb, tgt: res.target, def: res.intBy, text: `${I(qb)} intercepted by ${I(res.intBy)}!`, fieldInt: { retTD: res.retTD, endX: res.endX } };
    } else return showDefCall();
    r.pres = res.pres || [];
    applyOppResult(r, Math.max(3, Math.round(res.dur || 5)));
  }

  function renderDefCalls() {
    $('#def-calls').innerHTML = Object.entries(DEF_CALLS).map(([k, c]) => `<button class="chip" data-dcall="${k}" aria-pressed="${GM.dcall === k}" title="${esc(c.note)}">${esc(c.label)}</button>`).join('');
    $('#def-note').textContent = DEF_CALLS[GM.dcall].note;
    $('#def-auto').textContent = GM.auto ? 'Pause' : 'Next play';
  }

  function logLine(t, cls = '') {
    const li = document.createElement('li'); li.className = cls; li.textContent = t;
    const ul = $('#def-lines'); ul.prepend(li);
    while (ul.children.length > 6) ul.lastChild.remove();
  }

  function scheduleOpp(ms) {
    clearTimeout(GM.oppTimer);
    if (!GM.auto) return;
    GM.oppTimer = setTimeout(oppStep, ms);
  }

  /* fourth down: kick a field goal or punt (returns true), or go for it (returns false) */
  function oppFourthDown() {
    const d = GM.drive, opp = GM.opp, k = GM.oS.K[0], P = GM.oS.P[0];
    if (GM.pend > 0 && !commitPending()) return true; // the quarter ran out first
    const lead = GM.score.O - GM.score.U, late = GM.q >= 4 && GM.clock < 180, situ = situOf(d);
    const fgDist = 100 - d.yl + 17;
    let goForIt = (d.togo <= 1 && d.yl >= 45 && d.yl <= 70 && Math.random() < 0.55) || (late && lead < 0 && !(lead >= -3 && fgDist <= 55)) || (d.yl > 97);
    if (!goForIt && adaptive() && d.togo <= 4 && d.yl >= 35 && d.yl <= 85) goForIt = Math.random() < Coach.goRate(coach()) * 0.85; // mirrors the user's 4th-down habit
    if (!goForIt && fgDist <= 57 && fgChance(k, fgDist) > 0.35) {
      hideOverlays(); $('#ov-def').hidden = playDefense();
      runClock(5);
      const ok = Math.random() < fgChance(k, fgDist);
      if (k) { add(k, 'fga'); if (ok) add(k, 'fgm'); }
      logLine(`${situ}: ${fgDist}-yd field goal ${ok ? 'is GOOD' : 'is NO GOOD'}`, ok ? 'bad' : 'good');
      adDrive(ok ? 'fg' : 'stop');
      const heatTxt = fireNews(R.kick(k, ok), true);
      if (ok) { score('O', 3, `${fgDist}-yard field goal`); GM.last = `${opp.ab} kick a ${fgDist}-yard field goal.` + heatTxt; endOppDrive(() => afterScoreKick('O')); return true; }
      GM.last = `${opp.ab} miss a ${fgDist}-yard field goal.` + heatTxt;
      const spot = Math.max(10 + (100 - d.yl) + 7, 30);
      endOppDrive(() => GM.clock <= 0 ? (GM.pendingPoss = { side: 'U', x: spot }, endQuarter()) : userDrive(spot));
      return true;
    }
    if (!goForIt) {
      const dist = puntDist(P);
      let land = d.yl + dist, ret = 0;
      if (P) { add(P, 'pun'); add(P, 'puy', dist); }
      const pin = R.fx(P, 'pin');
      if (land >= 100) land = pin ? 95 : 80; else { ret = Math.random() < 0.4 || pin ? 0 : U.rint(0, 12); land -= ret; }
      runClock(8); adDrive('stop');
      const ux = 10 + (100 - land);
      logLine(`${situ}: punt ${dist} yds${ret ? `, returned ${ret}` : ''}`, 'good');
      GM.last = `${opp.ab} punt ${dist} yards. Your ball at ${yl(ux)}.` + fireNews(R.punt(P, dist), true);
      endOppDrive(() => GM.clock <= 0 ? (GM.pendingPoss = { side: 'U', x: ux }, endQuarter()) : userDrive(ux));
      return true;
    }
    return false;
  }

  /* leading late, the opponent takes a knee when that runs out the clock (each kneel burns about 40 seconds
     unless you stop the clock with a timeout) */
  function oppKneelOK() {
    const d = GM.drive, lead = GM.score.O - GM.score.U;
    if (!d || GM.q < 4 || GM.ot || lead <= 0 || d.yl <= 2) return false;
    const n = 5 - d.down;
    return GM.clock <= 2 * n + 40 * Math.max(0, n - 1 - GM.tos.U);
  }
  function oppKneel() {
    const qb = GM.oS.QB[0];
    applyOppResult({ kind: 'run', yards: -1, carrier: qb, def: null, kneel: true, text: `${U.initial(qb)} takes a knee` }, 2);
  }

  /* simulated defense: one snap at a time from the opponent's ratings and your call */
  function oppStep() {
    if (!GM || GM.poss !== 'O' || GM.over || !GM.drive) return;
    const d = GM.drive;
    if (oppKneelOK()) return oppKneel();
    if (d.down === 4 && oppFourthDown()) return;
    if (adaptive()) Coach.noteDcall(coach(), GM.dcall);
    const r = oppPlay(d, GM.opp, GM.user, GM.dcall, {}, S.inj, diffNow(), adaptive() ? Coach.oppMods(coach(), d) : null);
    applyOppResult(r, U.rint(4, 7));
  }

  function nextOppSnap() {
    if (GM.clock <= 0) return endQuarter();
    if (playDefense()) return showDefCall();
    oppLineup();
    scheduleOpp(GM.fast ? 60 : 1150);
  }

  function applyOppResult(r, dur) {
    const d = GM.drive, opp = GM.opp;
    GM.pend = 0; GM.pendT = 0;
    const lead = GM.score.O - GM.score.U;
    const situ = situOf(d);
    d.plays++; GM.ts.O.plays++;
    let stops = false;
    // stats
    if (r.qb && (r.kind === 'pass' || r.kind === 'inc' || r.kind === 'int')) { add(r.qb, 'pa'); add(r.tgt, 'tg'); }
    if (r.kind === 'pass') { add(r.qb, 'pc'); add(r.qb, 'py', r.yards); add(r.tgt, 'rec'); add(r.tgt, 'wy', r.yards); add(r.def, 'tk'); }
    if ((r.kind === 'run' || r.kind === 'fumble') && !r.sack) { add(r.carrier, 'ru'); add(r.carrier, 'ry', r.yards); add(r.def, 'tk'); }
    if (r.kind === 'sack' || r.sack) { add(r.qb, 'skd'); add(r.def, 'sk'); add(r.def, 'tk'); }
    if (r.kind === 'fumble') add(r.def, 'ff');
    const oppTD = (r.kind === 'pass' || r.kind === 'run') && d.yl + r.yards >= 100;
    const heatTxt = r.kneel ? '' : fireNews(R.afterPlay({ kind: r.kind, yards: r.yards, td: oppTD, qb: r.qb || GM.oS.QB[0], tgt: r.tgt, carrier: r.carrier, def: r.def, pd: !!r.pd, drop: !!r.drop, pres: r.pres }, GM.oS, GM.uS), true);
    if (r.kind === 'int') { add(r.qb, 'pi'); add(r.def, 'di'); }
    if (r.kind === 'inc') { stops = true; if (r.pd && r.def) add(r.def, 'pdf'); }
    if (r.oob) stops = true;
    runClock(dur);
    // turnovers
    if (r.kind === 'int' || r.kind === 'fumble') {
      GM.ts.O.to++; adDrive('stop');
      let ux = 10 + (100 - (d.yl + (r.kind === 'fumble' ? r.yards : 0)));
      if (r.kind === 'int' && r.fieldInt) ux = r.fieldInt.endX >= 110 ? 30 : 120 - r.fieldInt.endX;
      else if (r.kind === 'int') { const target = d.yl + U.rint(8, 30); ux = 10 + (100 - Math.min(99, target)) + (r.ret || 0); }
      ux = U.clamp(ux, 11, 109);
      const six = r.kind === 'int' && (r.fieldInt ? r.fieldInt.retTD : Math.random() < 0.04);
      if (six) { logLine(`${situ}: ${r.text} — returned for a TOUCHDOWN!`, 'good'); add(r.def, 'dtd'); score('U', 6, `pick six by ${r.def.n}`); GM.last = `Pick six! ${r.def.n} takes it to the house.` + heatTxt; return endOppDrive(() => afterTD('U')); }
      logLine(`${situ}: ${r.text}`, 'good');
      GM.last = `Turnover! ${r.text}. Your ball at ${yl(ux)}.` + heatTxt;
      return endOppDrive(() => GM.clock <= 0 ? (GM.pendingPoss = { side: 'U', x: ux }, endQuarter()) : userDrive(ux));
    }
    const gain = r.yards;
    d.yl += gain;
    GM.ts.O.yds += gain;
    if (d.yl >= 100) { // touchdown
      if (r.kind === 'pass') { add(r.qb, 'ptd'); add(r.tgt, 'wtd'); } else add(r.carrier, 'rtd');
      logLine(`${situ}: ${r.text} — TOUCHDOWN`, 'bad'); adDrive('td');
      score('O', 6, r.text + ', touchdown'); GM.last = `${opp.ab} touchdown: ${r.text}.` + heatTxt;
      return endOppDrive(() => afterTD('O'));
    }
    if (d.yl <= 0) { adDrive('stop'); logLine(`${situ}: ${r.text} — SAFETY!`, 'good'); score('U', 2, 'safety'); GM.last = 'Safety! Two points for you.' + heatTxt; return endOppDrive(() => safetyKick('O')); }
    let note = '';
    if (gain >= d.togo) { d.down = 1; d.togo = Math.min(10, 100 - d.yl); GM.ts.O.fd++; note = ' — first down'; }
    else { d.down++; d.togo -= gain; }
    logLine(`${situ}: ${r.text}${note}`, gain >= 15 ? 'bad' : gain <= 0 ? 'good' : '');
    GM.last = `${r.text}${note}.` + heatTxt;
    if (d.down > 4) { adDrive('stop'); GM.last = `Stopped on downs! Your ball.` + heatTxt; logLine('Turnover on downs!', 'good'); const ux = 10 + (100 - d.yl); return endOppDrive(() => GM.clock <= 0 ? (GM.pendingPoss = { side: 'U', x: ux }, endQuarter()) : userDrive(ux)); }
    // clock between plays (opponent manages timeouts when trailing late)
    if (!stops) {
      let h = huddle('O');
      if ((GM.q === 2 || GM.q >= 4) && GM.clock <= 120 && lead <= 0 && GM.tos.O > 0 && GM.clock > 8) { GM.tos.O--; h = 0; logLine(`${opp.ab} call timeout`); GM.last += ` ${opp.ab} call timeout.`; }
      if (playDefense()) { GM.pend = h; GM.pendT = 0; } // runs while you pick the call; a timeout stops it
      else { if (h >= GM.clock) { runClock(GM.clock); return endQuarter(); } runClock(h); }
    }
    nextOppSnap();
  }

  function endOppDrive(next) {
    clearTimeout(GM.oppTimer);
    GM.drive = null; GM.fast = false;
    setTimeout(() => { if (!GM || GM.over) return; next(); }, GM.auto ? 1100 : 300);
  }

  /* ================================================================ quarters, end of game */
  function endQuarter() {
    clearTimeout(GM.oppTimer);
    GM.calling = false; GM.dcalling = false; setTouch(null);
    const q = GM.q;
    if (GM.ad) { Coach.noteMargin(coach(), GM.score.U - GM.score.O); adFires(); }
    if (GM.ot) return endGame();
    if (q === 4) {
      if (GM.score.U === GM.score.O) {
        GM.ot = true; GM.q = 5; GM.clock = 600; GM.tos = { U: 2, O: 2 };
        const recv = Math.random() < 0.5 ? 'U' : 'O';
        return msg('Overtime', `<p>Tied ${GM.score.U}-${GM.score.O} after regulation. Next score wins.</p><p>${esc(recv === 'U' ? GM.user.name : GM.opp.name)} receive.</p>`, [['Kick off', () => kickoff(recv === 'U' ? 'O' : 'U'), 'primary']]);
      }
      return endGame();
    }
    GM.q++; GM.clock = QTR; GM.twoMin = false;
    if (q === 2) {
      GM.tos = { U: 3, O: 3 }; GM.pendingPoss = null; GM.pendingKick = null; GM.pend = 0;
      const recv = GM.firstRecv === GM.user.ab ? 'O' : 'U';
      return msg('Halftime', `<p class="big-score">${esc(GM.user.ab)} ${GM.score.U} — ${GM.score.O} ${esc(GM.opp.ab)}</p>${boxHTML(true)}<p>${esc(recv === 'U' ? GM.user.name : GM.opp.name)} receive the second-half kickoff.</p>`,
        [['Start second half', () => kickoff(recv === 'U' ? 'O' : 'U'), 'primary']]);
    }
    // Q1 -> Q2, Q3 -> Q4: carry on
    const cont = () => {
      if (GM.pendingKick) { const s = GM.pendingKick; const free = GM.pendingFree; GM.pendingKick = null; GM.pendingFree = false; return free ? kickoff(s, true) : s === 'U' ? afterScoreKick('U') : kickoff('O'); }
      if (GM.pendingPoss) { const pp = GM.pendingPoss; GM.pendingPoss = null; return pp.side === 'U' ? userDrive(pp.x) : oppDrive(pp.yl); }
      if (GM.poss === 'U') { GM.pend = 0; return showCall(); }
      if (GM.poss === 'O' && GM.drive) { GM.pend = 0; if (playDefense()) return showDefCall(); oppLineup(); $('#ov-def').hidden = false; return scheduleOpp(600); }
      showCall();
    };
    msg(`End of the ${ordinal(q)} quarter`, `<p class="big-score">${esc(GM.user.ab)} ${GM.score.U} — ${GM.score.O} ${esc(GM.opp.ab)}</p>`, [[`Start ${ordinal(q + 1)} quarter`, cont, 'primary']]);
  }

  function boxHTML(half) {
    const ts = GM.ts;
    const top = (side) => {
      const ab = side === 'U' ? GM.user.ab : GM.opp.ab;
      const ent = Object.entries(GM.box).filter(([, b]) => b.t === ab);
      const best = (k) => ent.filter(([, b]) => b[k]).sort((a, b) => b[1][k] - a[1][k])[0];
      const out = [];
      const p = best('py'); if (p) out.push(`${U.initial(L.P[p[0]])} ${p[1].pc || 0}/${p[1].pa || 0}, ${p[1].py} yds, ${p[1].ptd || 0} TD, ${p[1].pi || 0} INT`);
      const r = best('ry'); if (r) out.push(`${U.initial(L.P[r[0]])} ${r[1].ru} car, ${r[1].ry} yds${r[1].rtd ? ', ' + r[1].rtd + ' TD' : ''}`);
      const w = best('wy'); if (w) out.push(`${U.initial(L.P[w[0]])} ${w[1].rec} rec, ${w[1].wy} yds${w[1].wtd ? ', ' + w[1].wtd + ' TD' : ''}`);
      const t = best('tk'); if (t) out.push(`${U.initial(L.P[t[0]])} ${t[1].tk} tackles${t[1].sk ? ', ' + t[1].sk + ' sack' : ''}`);
      return `<td>${out.map(esc).join('<br>') || '—'}</td>`;
    };
    return `<div class="scroll"><table class="tbl compact box"><thead><tr><th></th><th>${esc(GM.user.ab)}</th><th>${esc(GM.opp.ab)}</th></tr></thead><tbody>
      <tr><td>Total yards</td><td class="num">${ts.U.yds}</td><td class="num">${ts.O.yds}</td></tr>
      <tr><td>Plays</td><td class="num">${ts.U.plays}</td><td class="num">${ts.O.plays}</td></tr>
      <tr><td>First downs</td><td class="num">${ts.U.fd}</td><td class="num">${ts.O.fd}</td></tr>
      <tr><td>Turnovers</td><td class="num">${ts.U.to}</td><td class="num">${ts.O.to}</td></tr>
      ${half ? '' : `<tr><td>Leaders</td>${top('U')}${top('O')}</tr>`}</tbody></table></div>`;
  }

  function endGame() {
    if (GM.pvp) return pvpEnd();
    clearTimeout(GM.oppTimer);
    GM.over = true; hideOverlays(); R.reset();
    const us = GM.score.U, them = GM.score.O;
    const g = GM.g;
    if (GM.playoff && us === them) { if (Math.random() < 0.5) GM.score.U += 3; else GM.score.O += 3; }
    const sh = GM.userHome ? GM.score.U : GM.score.O, sa = GM.userHome ? GM.score.O : GM.score.U;
    finishUserGame(g, sh, sa, true);
    const won = GM.score.U > GM.score.O, tie = GM.score.U === GM.score.O;
    const injTxt = GM.injuries.length ? `<p class="inj-note">Injury report: ${GM.injuries.map(([p, w]) => `${esc(p.n)} (${esc(p.pos)}) out ${w} week${w > 1 ? 's' : ''}`).join('; ')}.</p>` : '';
    if (won) SFX.td(); else if (!tie) SFX.bad();
    const spTxt = GM.spGot ? `<p class="fine">Your players earned ${GM.spGot} skill point${GM.spGot > 1 ? 's' : ''}. Spend them in Upgrades.</p>` : '';
    const adTxt = GM.ad ? `<p class="fine">Adaptive AI read ${GM.ad.reads} of your ${GM.ad.n} plays before the snap. AI level ${Math.round(GM.ad.from * 100)}% → ${aiPct()}%.</p>` : '';
    msg(won ? 'Victory!' : tie ? 'Tie game' : 'Final', `<p class="big-score">${esc(GM.user.ab)} ${GM.score.U} — ${GM.score.O} ${esc(GM.opp.ab)}</p>${boxHTML(false)}${injTxt}${spTxt}${adTxt}`,
      [['Back to the team', () => { GM = null; renderHub(); }, 'primary']]);
  }

  function finishUserGame(g, sh, sa, played) {
    if (S.phase === 'reg') applyResult(S, g, sh, sa); else { g.sh = sh; g.sa = sa; }
    // merge stats into the season
    if (played && GM) {
      const map = { pc: 'pc', pa: 'pa', py: 'py', ptd: 'ptd', pi: 'pi', ru: 'ru', ry: 'ry', rtd: 'rtd', rec: 'rec', wy: 'wy', wtd: 'wtd', tk: 'tk', sk: 'sk', di: 'di', pdf: 'pdf', fgm: 'fgm', fga: 'fga', xpm: 'xpm', xpa: 'xpa' };
      for (const [id, b] of Object.entries(GM.box)) {
        if (b.t !== S.user) continue;
        const s = S.ss[id] = S.ss[id] || {};
        s.gp = (s.gp || 0) + 1; s.gpp = (s.gpp || 0) + 1; // gpp: games played on the field (shorter than simmed ones)
        for (const k of Object.keys(map)) if (b[k]) s[k] = (s[k] || 0) + b[k];
      }
    }
    const won = (g.h === S.user ? sh - sa : sa - sh) > 0;
    const simLine = !played && S.career ? simCareerLine() : null;
    const spGot = awardXP(won, played, simLine);
    if (GM) GM.spGot = spGot; else S.lastSp = spGot;
    // injuries: a small chance for each starter
    const inj = [];
    const st = starters(userTeam(), S.inj);
    for (const pos of L.POS) for (const p of st[pos]) if (!S.inj[p.id] && Math.random() < R.injuryRisk(p)) { const w = U.rint(1, 4); S.inj[p.id] = w + 1; inj.push([p, w]); }
    if (GM) GM.injuries = inj;
    S.lastInj = inj.map(([p, w]) => [p.id, w]);
    simOthers(S);
    advanceWeek(S);
    save();
  }

  /* Impossible, simmed: you score on about 1 drive in 12, the CPU on about 4 in 5 */
  function impossibleSim() {
    let u = 0, o = 0;
    for (let i = 0; i < 11; i++) { const r = Math.random(); if (r < 0.03) u += 7; else if (r < 0.08) u += 3; }
    for (let i = 0; i < 11; i++) { const r = Math.random(); if (r < 0.66) o += 7; else if (r < 0.82) o += 3; }
    return [u, o];
  }
  function simUserGame() {
    const g = userGame(S); if (!g) return;
    careerStarter();
    const tilt = adaptive() ? { side: g.h === S.user ? 'h' : 'a', k: Coach.share(coach().level) } : null; // Adaptive: part of the way to Impossible's sim
    let [h, a] = simScore(team(g.h), team(g.a), g.h === S.user ? S.inj : {}, g.a === S.user ? S.inj : {}, tilt);
    if (isImp()) { const [u, o] = impossibleSim(); [h, a] = g.h === S.user ? [u, o] : [o, u]; }
    let sh = h, sa = a;
    if (S.phase === 'post' && sh === sa) sh += 3;
    GM = null;
    finishUserGame(g, sh, sa, false);
    const us = g.h === S.user ? sh : sa, them = g.h === S.user ? sa : sh;
    const opp = team(g.h === S.user ? g.a : g.h);
    hubTab = 'game'; renderHub();
    const body = $('#hub-body');
    const injs = (S.lastInj || []).map(([id, w]) => `${L.P[id].n} out ${w} wk`).join('; ');
    body.insertAdjacentHTML('afterbegin', `<div class="card note ${us > them ? 'win' : 'loss'}"><b>Simulated: ${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}-${them} vs ${esc(opp.name)}</b>${injs ? `<p class="fine">Injuries: ${esc(injs)}</p>` : ''}${S.lastSp ? `<p class="fine">Your players earned ${S.lastSp} skill points. Spend them in Upgrades.</p>` : ''}</div>`);
  }

  function advanceBye() {
    simOthers(S); advanceWeek(S); save(); renderHub();
  }

  /* ================================================================ scoreboard */
  function updateSB() {
    if (!GM) return;
    const u = GM.user, o = GM.opp;
    const away = GM.userHome ? o : u, home = GM.userHome ? u : o;
    const sc = t => t === u ? GM.score.U : GM.score.O;
    const posTeam = GM.poss === 'U' ? u : GM.poss === 'O' ? o : null;
    const team1 = t => `<div class="sb-t${posTeam === t ? ' poss' : ''}" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}"><span class="sb-ab">${esc(t.ab)}</span><span class="sb-sc">${sc(t)}</span><span class="sb-to" aria-label="${GM.tos[t === u ? 'U' : 'O']} timeouts">${'•'.repeat(GM.tos[t === u ? 'U' : 'O'])}</span></div>`;
    const disp = (GM.calling || GM.dcalling) && GM.pend > 0 ? Math.max(0, GM.clock - Math.min(GM.pend, GM.pendT)) : GM.clock;
    const qtxt = GM.ot ? 'OT' : ordinal(GM.q);
    let dd = '';
    if (GM.poss === 'U' && !GM.twoPt && !GM.kicking) dd = `${ordinal(GM.down)} & ${GM.fdX >= 110 ? 'Goal' : GM.togo} · ${yl(GM.los)}`;
    if (GM.poss === 'O' && GM.drive) { const d = GM.drive; dd = `${ordinal(d.down)} & ${d.yl + d.togo >= 100 ? 'Goal' : d.togo} · ${d.yl < 50 ? o.ab + ' ' + d.yl : d.yl === 50 ? '50' : u.ab + ' ' + (100 - d.yl)}`; }
    const fire = R.onFire().filter(p => p.t === u.ab || p.t === o.ab).sort((a, b) => L.POS.indexOf(a.pos === 'OL' ? 'K' : a.pos) - L.POS.indexOf(b.pos === 'OL' ? 'K' : b.pos)).slice(0, 3).map(p => '🔥 ' + U.initial(p)).join('  ');
    $('#sb').innerHTML = `${team1(away)}<div class="sb-mid"><span class="sb-q">${qtxt}</span><span class="sb-clock">${U.fmtClock(disp)}</span></div>${team1(home)}<div class="sb-dd">${esc(dd)}${fire ? `<span class="sb-fire" title="On fire: X-Factor active">${esc(fire)}</span>` : ''}</div>`;
  }

  /* ================================================================ ticking clock while calling a play */
  function tick(dt) {
    if (!GM || !(GM.calling || GM.dcalling) || GM.over) return;
    if (GM.pend > 0) {
      GM.pendT = Math.min(GM.pend, GM.pendT + dt * 9);
      if (GM.pendT >= GM.clock && !GM.twoPt) { GM.calling = false; GM.dcalling = false; GM.pend = 0; GM.clock = 0; updateSB(); hideOverlays(); return endQuarter(); }
      if (Math.floor(GM.pendT) !== GM.lastShown) { GM.lastShown = Math.floor(GM.pendT); updateSB(); }
    }
  }

  /* ================================================================ events */
  function bind() {
    field.onTick = tick;
    document.addEventListener('click', e => {
      const t = e.target.closest('button, a'); if (!t) return;
      SFX.unlock();
      if (t.id === 'btn-new') { SFX.click(); if (S && S.career) { S = null; restoreLeague(); applyEdits(); } return renderPick(); }
      if (t.id === 'btn-continue') { SFX.click(); return loadSlot('f'); }
      if (t.id === 'btn-ccontinue') { SFX.click(); return loadSlot('c'); }
      if (t.id === 'btn-career') { SFX.click(); return renderCreate(); }
      if (t.id === 'btn-vs') { SFX.click(); return renderVs(); }
      if (t.dataset.vs) { vsQ[t.dataset.vs] = t.dataset.val === 'true' ? true : t.dataset.val === 'false' ? false : t.dataset.val; SFX.click(); return renderVs(); }
      if (t.id === 'vs-go') { SFX.click(); return startPvp(); }
      if (t.dataset.cr) { crQ[t.dataset.cr] = t.dataset.val; if (t.dataset.cr === 'pos') crQ.style = R.STYLES[crQ.pos][0].id; SFX.click(); return renderCreate(); }
      if (t.id === 'cr-draft') { SFX.click(); return renderDraft(); }
      if (t.dataset.draft) { SFX.click(); return startCareer(+t.dataset.draft); }
      if (t.id === 'cr-back') { SFX.click(); return renderCreate(); }
      if (t.id === 'cr-retire') { return confirmRetire(); }
      if (t.dataset.act === 'ccontinue') { SFX.click(); return loadSlot('c'); }
      if (t.id === 'btn-how') { $('#how').hidden = !$('#how').hidden; return; }
      if (t.dataset.team) { SFX.click(); return pickTeam(t.dataset.team); }
      if (t.dataset.tab) { hubTab = t.dataset.tab; SFX.click(); return renderHub(); }
      if (t.dataset.pid) return openPlayer(t.dataset.pid);
      if (t.dataset.rpos) { rosterPos = t.dataset.rpos; return renderHub(); }
      if (t.dataset.up) return moveDepth(t.dataset.up, -1);
      if (t.dataset.down) return moveDepth(t.dataset.down, 1);
      if (t.dataset.start) return makeStarter(t.dataset.start);
      if (t.dataset.edit) { SFX.click(); return openEditor(t.dataset.edit); }
      if (t.dataset.tipx) { SFX.click(); seenTip(t.dataset.tipx); return renderHub(); }
      if (t.dataset.edsave) return saveEditor(t.dataset.edsave);
      if (t.dataset.edcancel) return openPlayer(t.dataset.edcancel);
      if (t.dataset.edreset) return resetEdit(t.dataset.edreset);
      if (t.dataset.upk) { const p = L.P[t.dataset.upid], b = snapUp(p); if (upgrade(p, t.dataset.upk)) { SFX.click(); upNote = { id: p.id, text: unlockText(p, b) || `${L.ATTR_NAME[t.dataset.upk] || t.dataset.upk} is now ${p.a[t.dataset.upk]}.` }; save(); openPlayer(p.id); if (hubTab === 'upgrades' || hubTab === 'roster') renderHub(); } return; }
      if (t.dataset.auto) { const p = L.P[t.dataset.auto], txt = autoSpend(p); SFX.click(); save(); const inCard = !$('#modal').hidden; upNote = { id: inCard ? p.id : null, text: txt || 'Not enough points for another upgrade yet.' }; if (inCard) openPlayer(p.id); renderHub(); return; }
      if (t.id === 'up-all') { const rank = x => /X-Factor/.test(x) ? 0 : /perk/.test(x) ? 1 : 2;
        const msgs = userTeam().roster.slice().sort((a, b) => b.ovr - a.ovr).map(autoSpend).filter(x => /X-Factor|perk|overall/.test(x)).sort((a, b) => rank(a) - rank(b)); SFX.click(); save(); upNote = { id: null, text: msgs.length ? msgs.slice(0, 6).join(' ') + (msgs.length > 6 ? ` And ${msgs.length - 6} more.` : '') : 'Points spent.' }; return renderHub(); }
      if (t.dataset.tr) { const l = trQ[t.dataset.tr], id = t.dataset.id, i = l.indexOf(id); if (i >= 0) l.splice(i, 1); else if (l.length < 3) l.push(id); SFX.click(); return renderHub(); }
      if (t.id === 'tr-go') return proposeTrade();
      if (t.id === 'tr-clear') { trQ.give = []; trQ.get = []; return renderHub(); }
      if (t.dataset.tradefor) { const p = L.P[t.dataset.tradefor]; trQ = { team: p.t, give: [], get: [p.id], pos: '', note: null }; hubTab = 'trades'; $('#modal').hidden = true; SFX.click(); return renderHub(); }
      if (t.dataset.set) {
        const v = t.dataset.val; S.settings[t.dataset.set] = v === 'true' ? true : v === 'false' ? false : v;
        SFX.enabled = S.settings.sound !== false; save(); return renderHub();
      }
      if (t.dataset.play) return callPlay(+t.dataset.play);
      if (t.dataset.dplay) return callDefense(+t.dataset.dplay);
      if (t.dataset.sp) return special(t.dataset.sp);
      if (t.dataset.dcall) { GM.dcall = t.dataset.dcall; SFX.click(); return renderDefCalls(); }
      if ((t.id === 'def-auto' || t.id === 'def-skip') && (!GM || !GM.drive)) return;
      if (t.id === 'def-auto') { GM.auto = !GM.auto; renderDefCalls(); if (GM.auto) scheduleOpp(200); else { clearTimeout(GM.oppTimer); oppStep(); } return; }
      if (t.id === 'def-skip') { GM.auto = true; GM.fast = true; renderDefCalls(); scheduleOpp(30); return; }
      if (t.id === 'pc-close' || t.id === 'modal') { $('#modal').hidden = true; return; }
      if (t.id === 'btn-juke') { if (field.userD) field.dAction(); else field.doJuke(field.ctrl); return; }
      if (t.id === 'btn-switch') { field.switchD(); return; }
      if (t.id === 'btn-quit') { return quitGame(); }
      const act = t.dataset.act;
      if (act === 'play') { SFX.click(); return startGame(); }
      if (act === 'sim') { SFX.click(); return simUserGame(); }
      if (act === 'advance') { SFX.click(); return advanceBye(); }
      if (act === 'new-season') { const ab = S.user; S.settings = S.settings || {}; if (S.career) careerRollover(); return pickTeam(ab, true); }
      if (act === 'reset') { return confirmReset(); }
      if (act === 'forget-ai') { S.adapt = Coach.blank(); save(); return renderHub(); }
      if (act === 'reset-edits') { editResetAsk = true; return renderHub(); }
      if (act === 'reset-edits-no') { editResetAsk = false; return renderHub(); }
      if (act === 'reset-edits-yes') { for (const id of Object.keys(edits)) if (L.P[id]) { unEdit(L.P[id]); redepth(L.P[id]); } edits = {}; U.store.set(EDITS, edits); editResetAsk = false; return renderHub(); }
      if (act === 'home') { if (GM) return quitGame(); return renderTitle(); }
    });
    $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').hidden = true; });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !$('#modal').hidden) { $('#modal').hidden = true; return; }
      if (GM && GM.calling && !e.target.closest('input,select') && /^[0-9]$/.test(e.key)) { const i = e.key === '0' ? 9 : +e.key - 1; if (PLAYS[i]) { e.preventDefault(); callPlay(i); } }
      if (GM && GM.dcalling && !e.target.closest('input,select') && /^[1-6]$/.test(e.key)) { e.preventDefault(); callDefense(+e.key - 1); }
      if (GM && GM.pvp && GM.calling && e.key === 'Enter' && !e.target.closest('input,select,button')) e.preventDefault();
    });
    document.addEventListener('input', e => {
      if (e.target.id === 'lg-q') { lgQuery.q = e.target.value; renderLeagueRows(); }
      if (e.target.dataset && (e.target.dataset.ek || e.target.dataset.ef || e.target.dataset.epk)) editorPreview();
      if (e.target.dataset.crf) { crQ[e.target.dataset.crf] = e.target.value; if (e.target.dataset.crf === 'num') renderCrPreview(); }
    });
    document.addEventListener('change', e => {
      if (e.target.id === 'lg-team') { lgQuery.team = e.target.value; renderLeagueRows(); }
      if (e.target.id === 'lg-pos') { lgQuery.pos = e.target.value; renderLeagueRows(); }
      if (e.target.id === 'lg-sort') { lgQuery.sort = e.target.value; renderLeagueRows(); }
      if (e.target.id === 'lg-ab') { lgQuery.ab = e.target.value; renderLeagueRows(); }
      if (e.target.id === 'tr-team') { trQ.team = e.target.value; trQ.get = []; renderHub(); }
      if (e.target.id === 'tr-pos') { trQ.pos = e.target.value; renderHub(); }
      if (e.target.dataset && e.target.dataset.ek && e.target.value.trim() !== '') e.target.value = U.clamp(Math.round(+e.target.value) || 0, 0, 99);
      if (e.target.dataset && (e.target.dataset.ef || e.target.dataset.epk)) editorPreview();
      if (e.target.id === 'vs-a' || e.target.id === 'vs-b') { vsQ[e.target.id === 'vs-a' ? 'a' : 'b'] = e.target.value; renderVs(); }
    });
  }

  function quitGame() {
    if (!GM) return renderHub();
    const prev = GM.calling, ph = field.phase;
    const midPlay = ph === 'live' || ph === 'post' || ph === 'kick' || (ph === 'pre' && (field.o?.user || field.userD) && !GM.calling && !GM.dcalling);
    GM.calling = false; clearTimeout(GM.oppTimer);
    const pv = !!GM.pvp;
    msg('Leave this game?', pv ? '<p>The 2-player game ends here.</p>' : '<p>The game will not count and your progress in it is lost. Your season stays saved.</p>', [
      ['Keep playing', () => {
        if (!GM) return;
        if (midPlay) return setTouch(field.userD ? 'D' : field.o?.user ? 'O' : null);
        if (GM.poss === 'U') showCall();
        else if (GM.drive) { if (playDefense()) showDefCall(); else { $('#ov-def').hidden = false; scheduleOpp(300); } }
        else GM.calling = prev;
      }, 'primary'],
      ['Leave game', () => { clearTimeout(GM.oppTimer); field.onResult = null; R.reset(); GM = null; if (pv) renderTitle(); else renderHub(); }, 'danger'],
    ]);
  }

  function confirmReset() {
    const body = $('#hub-body');
    body.insertAdjacentHTML('afterbegin', `<div class="card note loss" id="reset-box"><b>Erase this season?</b><p class="fine">Your record, stats and depth chart changes will be deleted.</p><div class="row"><button class="btn danger" id="reset-yes">Erase and pick a team</button><button class="btn" id="reset-no">Cancel</button></div></div>`);
    $('#reset-yes').onclick = () => { const wasCareer = !!S.career; U.store.del(wasCareer ? CSAVE : SAVE); keepSettings = S.settings; S = null; restoreLeague(); applyEdits(); if (wasCareer) renderCreate(); else renderPick(); };
    $('#reset-no').onclick = () => $('#reset-box').remove();
  }

  /* ================================================================ 2 players, one device
     Player 1 and Player 2 each pick a team. Whoever has the ball runs the offense with the normal controls.
     The defense picks its call first, in secret. On a keyboard the defense also steers a defender (field.pvp).
     The game keeps the usual "you vs them" flow: when the ball changes hands the two sides swap places. */
  const coarsePtr = () => matchMedia('(pointer: coarse)').matches;
  let vsQ = { a: null, b: null, len: 'short', live: null };
  function renderVs() {
    stopAttract(); GM = null; show('scr-vs');
    if (!vsQ.a) { const l = L.teams.slice().sort(() => Math.random() - 0.5); vsQ.a = l[0].ab; vsQ.b = l[1].ab; }
    if (vsQ.live == null) vsQ.live = !coarsePtr();
    const opts = sel => divisions().map(([div, abs]) => `<optgroup label="${esc(div)}">${abs.map(ab => `<option value="${esc(ab)}"${ab === sel ? ' selected' : ''}>${esc(team(ab).name)}</option>`).join('')}</optgroup>`).join('');
    const side = (k, lbl, keys) => {
      const t = team(vsQ[k]), r = teamRatings(t), st = starters(t), qb = st.QB[0];
      const stars = L.POS.flatMap(pp => st[pp]).filter(p => p && p.power).sort((x, y) => y.ovr - x.ovr).slice(0, 3);
      return `<div class="card vs-side" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}"><p class="vs-p">${lbl}</p>
        <label class="vs-pick">Team<select id="vs-${k}">${opts(vsQ[k])}</select></label>
        <p class="vs-rt"><b>${r.ovr}</b> OVR · OFF ${r.off} · DEF ${r.def}</p>
        <p class="fine">QB ${esc(qb ? qb.n : '—')}${stars.length ? ' · ⚡ ' + stars.map(p => esc(U.initial(p))).join(', ') : ''}</p>
        <p class="fine vs-keys">${keys}</p></div>`;
    };
    const seg = (key, o) => `<div class="seg" role="group">${Object.entries(o).map(([v, l]) => `<button class="chip" data-vs="${key}" data-val="${v}" aria-pressed="${String(vsQ[key]) === v}">${l}</button>`).join('')}</div>`;
    $('#vs-body').innerHTML = `<div class="two">${side('a', 'Player 1 · away', vsQ.live ? 'Keys: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <kbd>Space</kbd> snap, juke, dive · <kbd>Q</kbd> switch defender · <kbd>1</kbd>–<kbd>5</kbd> throw' : 'Tap and drag on the field, like a normal game.')}
      ${side('b', 'Player 2 · home', vsQ.live ? 'Keys: arrows move · <kbd>Enter</kbd> snap, juke, dive · <kbd>.</kbd> switch defender · <kbd>6</kbd>–<kbd>0</kbd> throw (or numpad <kbd>1</kbd>–<kbd>5</kbd>)' : 'Tap and drag on the field, like a normal game.')}</div>
      <div class="card"><h3>Game options</h3>
        <div class="set"><span>Game length<small>How fast the clock runs between plays.</small></span>${seg('len', { short: 'Short', normal: 'Normal', long: 'Long' })}</div>
        <div class="set"><span>Defense<small>On a keyboard the defense can steer a defender on the field. On a phone or tablet the defense picks the call and the computer plays it.</small></span>${seg('live', { true: 'Steer a defender (keyboard)', false: 'Call it only' })}</div>
        <p class="fine">The team on defense picks its call first while the other player looks away, then hands over for the offense to call a play. Mouse and touch still work for the offense.</p>
        <div class="row"><button class="btn primary big" id="vs-go" ${vsQ.a === vsQ.b ? 'disabled' : ''}>Kick off</button>${vsQ.a === vsQ.b ? '<span class="fine">Pick two different teams.</span>' : ''}</div></div>`;
  }

  function startPvp() {
    if (vsQ.a === vsQ.b) return;
    if (S) { S = null; restoreLeague(); applyEdits(); } // a saved season or career stays on disk; Continue reloads it
    stopAttract(); R.reset();
    const A = team(vsQ.a), B = team(vsQ.b);
    GM = {
      pvp: { p: { U: 'p1', O: 'p2' }, live: !!vsQ.live, set: { len: vsQ.len, diff: 'normal' }, t1: A, t2: B },
      g: null, user: A, opp: B, home: B, away: A, userHome: false, playoff: false,
      score: { U: 0, O: 0 }, q: 1, clock: QTR, poss: null, los: 35, by: MIDY, down: 1, togo: 10, fdX: 45,
      tos: { U: 3, O: 3 }, pend: 0, pendT: 0, box: {}, log: [], last: '', ot: false, over: false,
      firstRecv: null, dcall: 'balanced', ts: { U: { yds: 0, plays: 0, fd: 0, to: 0 }, O: { yds: 0, plays: 0, fd: 0, to: 0 } }, auto: true, drive: null,
      uS: starters(A), oS: starters(B), flares: [], flipped: false, pvpD: null,
    };
    field.auto = false; field.setTeams(B, A); field.userTeam = A; field.oppTeam = B; field.diff = 'normal'; field.star = null;
    field.onResult = onPlayResult;
    show('scr-play'); $('#sb').hidden = false; hideOverlays();
    field.lineup({ los: 35, by: MIDY, play: PLAYS[0], offTeam: A, defTeam: B, offS: GM.uS, defS: GM.oS, user: false, fdX: 999 });
    field.phase = 'idle';
    updateSB();
    const p1 = Math.random() < 0.5;
    GM.firstRecv = p1 ? A.ab : B.ab;
    msg('Coin toss', `<p>${esc(p1 ? pName('U') : pName('O'))} won the toss and will receive.</p><p class="fine">${esc(A.ab)} at ${esc(B.ab)} · ${LEN[vsQ.len].label} game · 2 players${GM.pvp.live ? ', keyboard defense' : ''}</p>`,
      [['Kick off', () => kickoff(p1 ? 'O' : 'U'), 'primary']]);
  }

  /* "P1 (BUF)": the player on side 'U' (offense) or 'O' (defense) right now */
  const pName = side => `${GM.pvp.p[side] === 'p1' ? 'P1' : 'P2'} (${(side === 'U' ? GM.user : GM.opp).ab})`;

  /* the ball changes hands: the other player becomes the side that runs the offense */
  function swapSides() {
    const sw = (o) => ({ U: o.O, O: o.U });
    [GM.user, GM.opp] = [GM.opp, GM.user]; [GM.uS, GM.oS] = [GM.oS, GM.uS];
    GM.score = sw(GM.score); GM.tos = sw(GM.tos); GM.ts = sw(GM.ts); GM.pvp.p = sw(GM.pvp.p);
    GM.userHome = !GM.userHome; GM.flipped = !GM.flipped; GM.pvpD = null; GM.flip = false;
    field.userTeam = GM.user; field.oppTeam = GM.opp;
  }

  function pvpDefCall(opts) {
    hideOverlays(); GM.pvpOpts = opts; GM.calling = false;
    GM.twoPt = !!opts.twoPt;
    field.phase = 'idle'; field.o = null;
    field.lineup({ los: GM.los, by: GM.by, play: PLAYS[0], offTeam: GM.user, defTeam: GM.opp, offS: GM.uS, defS: GM.oS, user: false, fdX: GM.twoPt ? 999 : GM.fdX, down: GM.down, mirror: !!GM.flipped });
    field.phase = 'idle';
    showFlares();
    const o = $('#ov-dcall'); o.hidden = false;
    const sit = GM.twoPt ? 'Two-point try from the 2' : `${ordinal(GM.down)} & ${GM.fdX >= 110 ? 'Goal' : GM.togo} · ${GM.user.ab} ball on ${yl(GM.los).replace('own', GM.user.ab).replace('opp', GM.opp.ab)}`;
    $('#dcall-sit').textContent = `${pName('O')} on defense · ${sit}`;
    $('#dcall-last').textContent = `${pName('U')}, look away! ` + (GM.last || '');
    $('#dcall-plays').innerHTML = DPLAYS.map((p, i) => `<button class="play" data-dplay="${i}"><span class="pk">${i + 1}</span>${defIcon(p)}<b>${esc(p.name)}</b><small>${esc(p.tip)}</small></button>`).join('');
    $('#dcall-sp').innerHTML = `<span class="fine">Pick your call in secret. Then hand over to ${esc(pName('U'))} to call the offense.${GM.pvp.live ? ` You steer the defender with the cyan ring: ${GM.pvp.p.O === 'p1' ? 'WASD, Space to dive, Q to switch' : 'arrows, Enter to dive, period to switch'}.` : ''}</span>`;
    GM.dcalling = true;
    $('#help').innerHTML = HELP.V;
    updateSB();
    setTimeout(() => o.querySelector('.play')?.focus({ preventScroll: true }), 30);
  }

  function pvpPickD(i) {
    if (!GM.dcalling) return;
    const dp = DPLAYS[i]; if (!dp) return;
    SFX.click(); GM.dcalling = false; GM.pvpD = dp;
    if (document.activeElement) document.activeElement.blur();
    msg(`${pName('U')}: your ball`, `<p>${esc(pName('O'))} has called the defense.</p><p>${esc(pName('U'))}, take over and call your play.</p>`, [['Call a play', () => showCall(GM.pvpOpts || {}), 'primary']]);
  }

  function pvpEnd() {
    GM.over = true; hideOverlays(); R.reset();
    const { t1, t2 } = GM.pvp, sc = t => (t === GM.user ? GM.score.U : GM.score.O);
    const s1 = sc(t1), s2 = sc(t2);
    // the box score reads P1 first: put the sides back in P1 / P2 order
    if (GM.user !== t1) swapSides();
    if (s1 !== s2) SFX.td();
    const head = s1 === s2 ? 'Tie game' : `${s1 > s2 ? 'Player 1' : 'Player 2'} wins!`;
    msg(head, `<p class="big-score">${esc(t1.ab)} ${s1} — ${s2} ${esc(t2.ab)}</p><p class="fine">Player 1: ${esc(t1.name)} · Player 2: ${esc(t2.name)}</p>${boxHTML(false)}`,
      [['Rematch', () => { GM = null; startPvp(); }, 'primary'], ['Swap teams', () => { GM = null; [vsQ.a, vsQ.b] = [vsQ.b, vsQ.a]; startPvp(); }], ['Menu', () => { GM = null; renderTitle(); }]]);
  }

  /* ================================================================ career mode
     Create a player, get drafted, then play season after season with him as your team's starter.
     He earns XP like everyone else plus a career bonus, grows in the offseason while young and slows down after 30.
     Saved in its own slot, so a career and a normal season can live side by side. All numbers are first guesses. */
  const CR_POS = ['QB', 'RB', 'WR', 'TE', 'EDGE', 'DT', 'LB', 'CB', 'S'];
  const CR_BODY = { QB: [75, 220], RB: [70, 212], WR: [73, 195], TE: [77, 250], EDGE: [76, 262], DT: [75, 305], LB: [74, 236], CB: [71, 190], S: [72, 205] };
  const CR_LEVEL = -0.35; // rookie ratings vs. the league average at his position, in standard deviations (GUESS: about a 66-70 overall)
  // season goals for 17 full games: [stat key, label, target] (GUESS). Pro Bowl at the goal, All-Pro at 1.35x.
  const CR_GOAL = {
    QB: [['py', 'pass yds', 4000], ['ptd', 'pass TD', 30]], RB: [['ry', 'rush yds', 1000], ['rtd', 'rush TD', 10]],
    WR: [['wy', 'rec yds', 1000], ['wtd', 'rec TD', 8]], TE: [['wy', 'rec yds', 800], ['wtd', 'rec TD', 6]],
    EDGE: [['sk', 'sacks', 10], ['tk', 'tackles', 50]], DT: [['sk', 'sacks', 7], ['tk', 'tackles', 45]],
    LB: [['tk', 'tackles', 110], ['sk', 'sacks', 4]], CB: [['di', 'INT', 4], ['pdf', 'passes defended', 12]], S: [['tk', 'tackles', 80], ['di', 'INT', 3]],
  };
  const LEN_K = { short: 0.55, normal: 0.75, long: 1 }; // played games are shorter than real ones; goals scale with game length (GUESS)
  let crQ = { fn: '', ln: '', pos: 'WR', style: null, num: '', col: '', seed: Math.random().toString(36).slice(2, 8), offers: null };

  function crAttrs(q) { return R.createAttrs(q.pos, q.style, CR_LEVEL, q.seed); }
  function crTemp(q) {
    const [ht, wt] = CR_BODY[q.pos];
    const p = { id: 'cr-preview', n: 'Preview', pos: q.pos, t: null, a: crAttrs(q), ht, wt };
    R.adopt(p, q.style); return p;
  }

  function renderCreate() {
    stopAttract(); GM = null; show('scr-career');
    if (!crQ.style || !R.STYLES[crQ.pos].some(s => s.id === crQ.style)) crQ.style = R.STYLES[crQ.pos][0].id;
    $('#cr-h').textContent = 'Create your player'; $('#cr-sub').textContent = 'Build a rookie, get drafted, and play his career one season at a time.';
    const had = validSave(U.store.get(CSAVE));
    $('#cr-body').innerHTML = `${had ? `<div class="card note loss"><b>You already have a career going (${esc(had.career.fn)} ${esc(had.career.ln)}).</b><p class="fine">Starting a new one replaces it when you finish the draft. <button class="btn xs" id="btn-ccontinue2" data-act="ccontinue">Continue that career instead</button></p></div>` : ''}
      <div class="two cr-grid"><div class="card">
        <h3>Who is he?</h3>
        <div class="filters"><label>First name<input data-crf="fn" maxlength="14" value="${esc(crQ.fn)}" placeholder="Jordan" autocomplete="off"></label>
        <label>Last name<input data-crf="ln" maxlength="16" value="${esc(crQ.ln)}" placeholder="Rivers" autocomplete="off"></label>
        <label>Jersey number<input data-crf="num" inputmode="numeric" maxlength="2" value="${esc(crQ.num)}" placeholder="${{ QB: 7, RB: 28, WR: 11, TE: 85, EDGE: 91, DT: 95, LB: 54, CB: 24, S: 31 }[crQ.pos]}"></label>
        <label>College<input data-crf="col" maxlength="24" value="${esc(crQ.col)}" placeholder="State" autocomplete="off"></label></div>
        <h4>Position</h4><div class="chips">${CR_POS.map(p => `<button class="chip" data-cr="pos" data-val="${p}" aria-pressed="${p === crQ.pos}">${p}</button>`).join('')}</div>
        <h4>Playstyle</h4><div class="cr-styles">${R.STYLES[crQ.pos].map(st => `<button class="play cr-sty" data-cr="style" data-val="${esc(st.id)}" aria-pressed="${st.id === crQ.style}"><b>${esc(st.name)}</b><small>${esc(st.desc)}</small><small class="pw">⚡ ${esc(R.POWERS[st.power].name)} at ${R.XF_MIN}</small></button>`).join('')}</div>
      </div><div class="card" id="cr-prev"></div></div>`;
    renderCrPreview();
  }

  function renderCrPreview() {
    const box = $('#cr-prev'); if (!box) return;
    const p = crTemp(crQ), sty = R.styleOf(p), pw = R.POWERS[sty.power];
    const keys = R.KEY[p.pos] || [];
    box.innerHTML = `<h3>Rookie card</h3>
      <div class="cr-card"><span class="pc-num">${esc(crQ.num || '')}</span><div><b>${esc(crQ.pos)} · ${esc(sty.name)}</b><small>Age 21 · ${U.ht(p.ht)} · ${p.wt} lb</small></div><span class="pc-ovr"><small>OVR</small><b>${p.ovr}</b></span></div>
      ${keys.map(k => `<div class="bar"><span>${esc(L.ATTR_NAME[k] || R.NAME[k] || k)}</span><div><i class="${ovrCls(p.a[k])}" style="width:${p.a[k]}%"></i></div><b>${p.a[k]}</b></div>`).join('')}
      <p class="fine">X-Factor: <b>⚡ ${esc(pw.name)}</b> unlocks when he reaches ${R.XF_MIN} overall. ${esc(pw.desc)}</p>
      <p class="fine">He starts from day one. Every game earns him XP (more than his teammates), skill points raise his ratings, and he grows each offseason until about 27. After 30 his speed starts to fade.</p>
      <div class="row"><button class="btn primary big" id="cr-draft">Go to the draft</button></div>`;
  }

  /* draft night: three teams want him; the better his rookie overall, the earlier he goes */
  function renderDraft() {
    crQ.fn = (crQ.fn || '').trim() || 'Jordan'; crQ.ln = (crQ.ln || '').trim() || 'Rivers';
    const n = parseInt(crQ.num, 10); crQ.num = String(Number.isFinite(n) && n >= 0 && n <= 99 ? n : { QB: 7, RB: 28, WR: 11, TE: 85, EDGE: 91, DT: 95, LB: 54, CB: 24, S: 31 }[crQ.pos]);
    const p = crTemp(crQ);
    const round = p.ovr >= 70 ? 1 : p.ovr >= 67 ? 2 : 3;
    const picks = L.teams.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    crQ.offers = picks.map(t => ({ ab: t.ab, round, pick: (round - 1) * 32 + U.rint(1, 32) })).sort((a, b) => a.pick - b.pick);
    $('#cr-h').textContent = 'Draft night'; $('#cr-sub').textContent = `${crQ.fn} ${crQ.ln}, ${crQ.pos}, ${p.ovr} overall. Three teams want him. Where does he sign?`;
    $('#cr-body').innerHTML = `<div class="tiles cr-offers">${crQ.offers.map((o, i) => {
      const t = team(o.ab), r = teamRatings(t), st = starters(t), cur = st[crQ.pos] || [];
      return `<button class="tile" data-draft="${i}" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}"><span class="t-ab">${esc(t.ab)}</span><span class="t-name">${esc(t.name)}</span>
        <span class="t-rt">Round ${o.round}, pick ${o.pick} · team <b>${r.ovr}</b> OVR</span><span class="t-pl">Starting ${esc(crQ.pos)} now: ${esc(cur.map(x => `${U.initial(x)} (${x.ovr})`).join(', ') || 'nobody')}</span></button>`;
    }).join('')}</div><div class="row"><button class="btn" id="cr-back">← Back to his rookie card</button></div>`;
  }

  function startCareer(i) {
    const o = crQ.offers && crQ.offers[i]; if (!o) return;
    const settings = (S && S.settings) || keepSettings || { len: 'normal', diff: 'adaptive', sound: true, dmode: 'play' };
    S = null; restoreLeague(); applyEdits();
    const [ht, wt] = CR_BODY[crQ.pos];
    const career = { id: 'cr-' + Date.now().toString(36), fn: crQ.fn, ln: crQ.ln, pos: crQ.pos, style: crQ.style, num: +crQ.num, col: crQ.col || '', ht, wt,
      age: 21, year: 1, base: crAttrs(crQ), draft: { year: 2026, round: o.round, pick: o.pick, team: o.ab }, hist: [] };
    S = newSeason(o.ab, settings); S.career = career;
    addCareerPlayer();
    for (const t of L.teams) t.depth = defaultDepth(t);
    S.trades = []; S.prog = {}; S.tlog = [];
    for (const p of team(o.ab).roster) prog(p.id).sp += CAMP_SP;
    S.depth = JSON.parse(JSON.stringify(team(o.ab).depth)); team(o.ab).depth = S.depth;
    careerStarter();
    crQ = { fn: '', ln: '', pos: crQ.pos, style: null, num: '', col: '', seed: Math.random().toString(36).slice(2, 8), offers: null };
    save(); hubTab = 'career'; renderHub();
  }

  /* put the created player into the league (base ratings only; replaySave adds his upgrades) */
  function addCareerPlayer() {
    const c = S.career;
    const p = { id: c.id, n: `${c.fn} ${c.ln}`, fn: c.fn, ln: c.ln, t: S.user, pos: c.pos, dpos: c.pos, num: c.num, age: c.age, ht: c.ht, wt: c.wt, col: c.col || '—',
      exp: c.year - 1, dr: [c.draft.year, c.draft.round, c.draft.pick], snp: 0.95, a: { ...c.base }, s26: null, s25: null };
    R.adopt(p, c.style);
    L.P[p.id] = p; L.T[p.t].roster.push(p);
  }
  const careerP = () => (S && S.career ? L.P[S.career.id] : null);
  /* your player always starts when healthy */
  function careerStarter() {
    const p = careerP(); if (!p || !S.depth) return;
    const l = S.depth[p.pos] = (S.depth[p.pos] || []).filter(id => id !== p.id);
    l.unshift(p.id);
  }

  function crGoals(p, s, len) {
    const k = LEN_K[len] || 0.75, gp = s.gp || 0, gpp = Math.min(gp, s.gpp || 0);
    const w = gp ? ((gp - gpp) + gpp * k) / gp : k; // simmed games count at full length, played ones at the game-length rate
    return (CR_GOAL[p.pos] || []).map(([key, lbl, tgt]) => {
      const v = s[key] || 0, goal = Math.max(1, Math.round(tgt * w)), pace = gp ? Math.round(v / gp * 17) : 0;
      return { key, lbl, v, goal, pace, pct: Math.min(100, v / goal * 100) };
    });
  }
  const crLine = (pos, s) => {
    if (!s || !s.gp) return 'No games yet';
    const g = `${s.gp} G`;
    if (pos === 'QB') return `${g} · ${s.pc || 0}/${s.pa || 0} · ${num(s.py)} yds · ${s.ptd || 0} TD · ${s.pi || 0} INT`;
    if (pos === 'RB') return `${g} · ${s.ru || 0} car · ${num(s.ry)} yds · ${s.rtd || 0} TD · ${s.rec || 0} rec`;
    if (pos === 'WR' || pos === 'TE') return `${g} · ${s.rec || 0} rec · ${num(s.wy)} yds · ${s.wtd || 0} TD`;
    return `${g} · ${s.tk || 0} tkl · ${s.sk || 0} sk · ${s.di || 0} INT · ${s.pdf || 0} PD`;
  };

  function careerStrip() {
    const p = careerP(); if (!p) return '';
    const s = S.ss[p.id] || {};
    return `<div class="card cr-strip"><span class="cr-star">★</span><button class="plink" data-pid="${esc(p.id)}"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b> <span>${esc(p.pos)} ${esc(p.n)} ${pwBadge(p)}</span><small>${esc(crLine(p.pos, s))}</small></button>
      ${prog(p.id).sp ? `<button class="btn xs" data-tab="career">${prog(p.id).sp} skill points to spend</button>` : ''}</div>`;
  }

  function renderCareer() {
    const c = S.career, p = careerP(); if (!p) return '<div class="card"><p>Career player not found.</p></div>';
    const t = userTeam(), g = prog(p.id), s = S.ss[p.id] || {}, sty = R.styleOf(p);
    const pw = p.power ? R.POWERS[p.power] : null, next = !pw && R.xfFor(p) ? R.POWERS[R.xfFor(p)] : null;
    const goals = crGoals(p, s, S.settings.len);
    const hist = c.hist || [];
    const tot = {}; for (const h of hist) for (const [k, v] of Object.entries(h.s || {})) if (typeof v === 'number') tot[k] = (tot[k] || 0) + v;
    for (const [k, v] of Object.entries(s)) if (typeof v === 'number') tot[k] = (tot[k] || 0) + v;
    const awards = hist.flatMap(h => h.aw.map(a => `${a} (${h.y + 2025})`));
    return `<div class="card cr-head" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}">
        <span class="pc-num">${p.num ?? ''}</span>
        <div><p>${esc(t.name)} · ${esc(p.pos)} · ${esc(sty ? sty.name : '')}</p><h2>${esc(p.n)}</h2>
        <p>Year ${c.year} (${2025 + c.year} season) · Age ${c.age} · ${U.ht(p.ht)} · ${p.wt} lb${c.col ? ' · ' + esc(c.col) : ''} · Drafted ${c.draft.year}, round ${c.draft.round}, pick ${c.draft.pick} by ${esc(c.draft.team)}</p></div>
        <span class="pc-ovr"><small>OVR</small><b>${p.ovr}</b></span></div>
      <div class="two">
        <div class="card"><h3>Get better</h3>
          <p><b>${g.sp}</b> skill point${g.sp === 1 ? '' : 's'} · ${g.xp}/${XP_SP} XP to the next</p>
          <div class="cmp-b"><i style="width:${(g.xp / XP_SP * 100).toFixed(0)}%"></i></div>
          <div class="row"><button class="btn primary" data-pid="${esc(p.id)}">Spend points</button><button class="btn" data-auto="${esc(p.id)}" ${R.bestUp(p, g.sp) ? '' : 'disabled'}>Auto-spend</button></div>
          ${pw ? `<p class="up-note">⚡ X-Factor unlocked: <b>${esc(pw.name)}</b>. ${esc(pw.desc)}</p>` : next ? `<p class="fine">🔒 X-Factor <b>${esc(next.name)}</b> unlocks at ${R.XF_MIN} overall (+${R.XF_MIN - p.ovr} to go).</p>` : ''}
          ${(p.perks || []).length ? `<p class="fine">Perks: ${esc(p.perks.map(k => R.PERKS[k].name).join(', '))}</p>` : '<p class="fine">First perk at 78 overall.</p>'}
          ${c.lastOff ? `<p class="fine">Offseason: ${esc(c.lastOff)}</p>` : ''}</div>
        <div class="card"><h3>This season</h3><p>${esc(crLine(p.pos, s))}</p>
          ${goals.map(x => `<div class="cr-goal"><span>${esc(x.lbl)}: <b>${num(x.v)}</b> of ${num(x.goal)}${x.pace ? ` <small>(on pace for ${num(x.pace)})</small>` : ''}</span><div class="cmp-b"><i class="${x.pct >= 100 ? 'ok' : ''}" style="width:${x.pct.toFixed(0)}%"></i></div></div>`).join('')}
          <p class="fine">Hit the first goal for a Pro Bowl, beat it by a third for All-Pro. Simmed games count too. Games you play are shorter than real ones, so their part of the goal scales with game length (${esc(LEN[S.settings.len].label)} now).</p>
          <div class="row"><button class="btn" data-tab="game">Go to game day</button></div></div></div>
      <div class="card"><h3>Career</h3>
        ${hist.length ? `<div class="scroll"><table class="tbl compact"><thead><tr><th>Season</th><th>Team</th><th class="num">Age</th><th class="num">OVR</th><th>Stats</th><th>Honors</th></tr></thead><tbody>
          ${hist.map(h => `<tr><td>${h.y + 2025}</td><td>${esc(h.team)} <small>${esc(h.rec)}</small></td><td class="num">${h.age}</td><td class="num"><b class="ovr ${ovrCls(h.ovr)}">${h.ovr}</b></td><td>${esc(crLine(c.pos, h.s))}</td><td>${esc(h.aw.join(', ') || '—')}</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="fine">His first season is under way. Finished seasons show up here.</p>'}
        <p><b>Career totals:</b> ${esc(crLine(c.pos, tot))}</p>
        ${awards.length ? `<p><b>Honors:</b> ${esc(awards.join(' · '))}</p>` : ''}
        <div class="row"><button class="btn danger" id="cr-retire">Retire…</button></div></div>`;
  }

  /* a box-score line for your player when you sim a game (from his overall; GUESS) */
  function simCareerLine() {
    const p = careerP(); if (!p || S.inj[p.id]) return null;
    const q = U.clamp((p.ovr - 60) / 35, 0, 1), r = (a, b) => Math.max(0, Math.round(U.rnd(a, b)));
    const b = {};
    switch (p.pos) {
      case 'QB': b.pa = r(26, 38); b.pc = Math.round(b.pa * U.rnd(0.56, 0.64 + q * 0.08)); b.py = Math.round(b.pc * U.rnd(9.5, 11.5 + q * 1.5)); b.ptd = U.rint(0, 2 + Math.round(q * 2)); b.pi = U.chance(0.55 - q * 0.3) ? U.rint(1, 2) : 0; b.ru = r(1, 5); b.ry = r(0, 10 + q * 25); break;
      case 'RB': b.ru = r(12, 20); b.ry = Math.round(b.ru * U.rnd(3.4, 4.3 + q * 1.4)); b.rtd = U.chance(0.35 + q * 0.4) ? U.rint(1, 2) : 0; b.rec = r(1, 4); b.wy = b.rec * U.rint(5, 9); break;
      case 'WR': case 'TE': b.rec = r(2 + q * 2, 5 + q * 4); b.wy = Math.round(b.rec * U.rnd(9.5, 12.5 + q * 3)); b.wtd = U.chance(0.25 + q * 0.35) ? U.rint(1, 2) : 0; break;
      case 'EDGE': case 'DT': b.tk = r(1, 3 + q * 3); b.sk = U.chance(0.3 + q * 0.4) ? U.rint(1, 2) : 0; break;
      case 'LB': b.tk = r(4, 7 + q * 4); b.sk = U.chance(0.12 + q * 0.2) ? 1 : 0; b.di = U.chance(0.05 + q * 0.08) ? 1 : 0; b.pdf = U.chance(0.25) ? 1 : 0; break;
      case 'S': b.tk = r(3, 5 + q * 4); b.di = U.chance(0.1 + q * 0.12) ? 1 : 0; b.pdf = r(0, 1 + q * 1.5); break;
      default: b.tk = r(2, 4 + q * 2); b.di = U.chance(0.1 + q * 0.15) ? 1 : 0; b.pdf = r(0, 1.5 + q * 2);
    }
    const s = S.ss[p.id] = S.ss[p.id] || {};
    s.gp = (s.gp || 0) + 1;
    for (const [k, v] of Object.entries(b)) if (v) s[k] = (s[k] || 0) + v;
    return { id: p.id, b };
  }

  /* end of a season: record it, hand out honors, age him, offseason growth (or decline) */
  function careerRollover() {
    const c = S.career, p = careerP(); if (!p) return;
    const s = { ...(S.ss[p.id] || {}) }, aw = [];
    const goals = crGoals(p, s, S.settings.len), main = goals[0];
    if (main && main.v >= main.goal * 1.35) aw.push('All-Pro'); else if (main && main.v >= main.goal) aw.push('Pro Bowl');
    if (c.year === 1 && aw.length) aw.push('Rookie of the Year');
    if (S.champ === S.user) aw.push('Champion');
    c.hist = c.hist || [];
    c.hist.push({ y: c.year, team: S.user, rec: rec(S.user), age: c.age, ovr: p.ovr, s, aw });
    c.year++; c.age++; p.age = c.age; p.exp = c.year - 1;
    const g = prog(p.id);
    const grow = c.age <= 24 ? 10 : c.age <= 27 ? 6 : c.age <= 30 ? 3 : 0; // GUESS
    g.sp += grow;
    let lost = 0;
    if (c.age > 30) {
      const n = Math.min(4, c.age - 30);
      for (const k of ['SPD', 'ACL', 'AGI']) if (p.a[k] != null) { const d = Math.min(n, p.a[k] - 40); p.a[k] -= d; g.up[k] = (g.up[k] || 0) - d; lost += d; }
      R.recalc(p);
    }
    c.lastOff = `+${grow} training points${lost ? `, lost ${lost} points of speed and agility to age` : ''}.`;
  }

  function confirmRetire() {
    const body = $('#hub-body'); if ($('#retire-box')) return;
    body.insertAdjacentHTML('afterbegin', `<div class="card note loss" id="retire-box"><b>Retire ${esc(S.career.fn)} ${esc(S.career.ln)}?</b><p class="fine">His career save is deleted and you can create a new player. Your normal season is not touched.</p><div class="row"><button class="btn danger" id="retire-yes">Retire him</button><button class="btn" id="retire-no">Keep playing</button></div></div>`);
    $('#retire-yes').onclick = () => { U.store.del(CSAVE); keepSettings = S.settings; S = null; restoreLeague(); applyEdits(); renderCreate(); };
    $('#retire-no').onclick = () => $('#retire-box').remove();
    window.scrollTo(0, 0);
  }

  boot();
}
