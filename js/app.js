/* app.js — screens, season hub, game flow (clock, downs, scoring, kicks), stats and saving. */
'use strict';
{
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const SAVE = 'eightbit-sunday-save-v1';
  const LEN = { short: { hud: 150, label: 'Short' }, normal: { hud: 105, label: 'Normal' }, long: { hud: 62, label: 'Long' } };
  const DIFF = { easy: 'Easy', normal: 'Normal', hard: 'Hard', adaptive: 'Adaptive' };
  const QTR = 900;
  let S = null, GM = null, field = null, keepSettings = null, attractOn = false, hubTab = 'game', rosterPos = 'QB', lgQuery = { q: '', team: '', pos: '', sort: 'ovr' };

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
  const yl = x => x === 60 ? 'the 50' : x < 60 ? `own ${Math.round(x - 10)}` : `opp ${Math.round(110 - x)}`;
  function save() { if (S) U.store.set(SAVE, S); }
  // Adaptive difficulty: the opposing coach's scouting report lives in the season save.
  const adaptive = () => !!S && S.settings.diff === 'adaptive';
  const coach = () => S.adapt || (S.adapt = Coach.blank());
  const aiPct = () => Math.round(coach().level * 100);
  const levelBar = () => `<span class="lvl" title="Adaptive AI level: 0% plays like Hard, 100% like Impossible"><small>Hard</small><i><b style="width:${aiPct()}%"></b></i><small>Impossible</small><em>${aiPct()}%</em></span>`;
  const diffLabel = () => adaptive() ? `Adaptive, AI at ${aiPct()}%` : DIFF[S.settings.diff];
  const adDrive = how => { if (adaptive()) Coach.noteDrive(coach(), how); };
  function show(id) { $$('.screen').forEach(s => s.hidden = s.id !== id); window.scrollTo(0, 0); }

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
    const saved = U.store.get(SAVE);
    if (saved && saved.v === 1 && L.T[saved.user]) { S = saved; applyUserDepth(); }
    SFX.enabled = S ? S.settings.sound !== false : true;
    $('#meta-line').textContent = `${num(L.meta.players)} real players on 2026 active rosters · stats through week ${L.meta.thruWeek}`;
    renderTitle();
    startAttract();
    bind();
  }

  function applyUserDepth() {
    const t = userTeam();
    for (const pos of L.POS) {
      const known = (S.depth[pos] || []).filter(id => L.P[id] && L.P[id].t === t.ab);
      const rest = t.depth[pos].filter(id => !known.includes(id));
      S.depth[pos] = [...known, ...rest];
    }
    t.depth = S.depth;
  }

  /* ================================================================ attract mode (title screen) */
  function startAttract() {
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
    $('#btn-continue').hidden = !S;
    if (S) $('#btn-continue').textContent = `Continue ${team(S.user).ab} season (${rec(S.user)})`;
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

  function pickTeam(ab) {
    const settings = S?.settings || keepSettings || { len: 'normal', diff: 'adaptive', sound: true };
    for (const t of L.teams) t.depth = defaultDepth(t);
    S = newSeason(ab, settings);
    S.depth = JSON.parse(JSON.stringify(team(ab).depth));
    team(ab).depth = S.depth;
    save(); hubTab = 'game'; renderHub();
  }

  /* ================================================================ hub */
  function renderHub() {
    stopAttract(); show('scr-hub');
    const t = userTeam(), r = teamRatings(t, S.inj);
    $('#hub-head').style.setProperty('--c1', t.c1); $('#hub-head').style.setProperty('--c2', t.c2);
    const phase = S.phase === 'reg' ? `Week ${S.week} of 18` : S.phase === 'post' ? S.playoffs.names[S.playoffs.round] + ' round' : 'Season complete';
    $('#hub-team').innerHTML = `<span class="hh-ab">${esc(t.ab)}</span><span><b>${esc(t.name)}</b><small>${rec(t.ab)} · ${esc(t.div)} · ${phase}</small></span>`;
    $('#hub-rt').innerHTML = [['OVR', r.ovr], ['OFF', r.off], ['DEF', r.def], ['ST', r.st]].map(([k, v]) => `<span><small>${k}</small><b>${v}</b></span>`).join('');
    $$('#hub-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === hubTab));
    const body = $('#hub-body');
    if (hubTab === 'game') body.innerHTML = renderGameDay();
    else if (hubTab === 'roster') body.innerHTML = renderRoster();
    else if (hubTab === 'standings') body.innerHTML = renderStandings();
    else if (hubTab === 'schedule') body.innerHTML = renderSchedule();
    else if (hubTab === 'league') { body.innerHTML = renderLeagueShell(); renderLeagueRows(); }
    else if (hubTab === 'settings') body.innerHTML = renderSettings();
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
    const plist = (t, inj) => keyPlayers(t, inj).map(p => `<li><button class="plink" data-pid="${esc(p.id)}"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b> <span>${esc(p.pos)} ${esc(p.n)}</span><small>${esc(statLine(p, p.s26))}</small></button></li>`).join('');
    const title = S.phase === 'post' ? S.playoffs.names[S.playoffs.round] + (S.playoffs.round === 3 ? '' : ' round') : `Week ${g.w}`;
    return `<div class="card matchup">
      <p class="mu-when">${esc(title)} · ${g.neutral ? 'Neutral site' : esc(home.name) + ' home'}</p>
      <div class="mu-teams">
        <div class="mu-t" style="--c1:${esc(away.c1)};--c2:${esc(away.c2)}"><span class="mu-ab">${esc(away.ab)}</span><b>${esc(away.name)}</b><small>${rec(away.ab)}</small></div>
        <span class="mu-at">at</span>
        <div class="mu-t" style="--c1:${esc(home.c1)};--c2:${esc(home.c2)}"><span class="mu-ab">${esc(home.ab)}</span><b>${esc(home.name)}</b><small>${rec(home.ab)}</small></div>
      </div>
      <div class="cmps"><p class="cmp-h"><span>${esc(userTeam().ab)}</span><span>${esc(opp.ab)}</span></p>${bar('Overall', ru.ovr, ro.ovr)}${bar('Offense', ru.off, ro.off)}${bar('Defense', ru.def, ro.def)}</div>
      <div class="row"><button class="btn primary big" data-act="play">Play the game</button><button class="btn" data-act="sim">Sim it</button></div>
      <p class="fine">You run the offense. On defense you call the scheme and watch ${esc(opp.ab)}'s drive play out.</p>
      ${adaptive() ? `<div class="ad-card">${levelBar()}<p class="fine">${S.adapt && S.adapt.n >= 5 ? `${esc(opp.ab)} have studied ${num(Math.round(S.adapt.n))} of your plays. Mix up your calls and targets to stay ahead of them.` : `Adaptive is on: ${esc(opp.ab)} start between Hard and Impossible and adjust to how you play.`}</p></div>` : ''}
    </div>
    <div class="two"><div class="card"><h3>${esc(userTeam().ab)} key players</h3><ul class="plist">${plist(userTeam(), S.inj)}</ul></div>
      <div class="card"><h3>${esc(opp.ab)} key players</h3><ul class="plist">${plist(opp, {})}</ul></div></div>` + renderSeasonLeaders();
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
        <td><button class="plink" data-pid="${esc(id)}">${esc(p.n)}</button>${i < n && !inj ? '<span class="tag">Starter</span>' : ''}${inj ? `<span class="tag inj">Out ${inj} wk</span>` : ''}</td>
        <td class="num">${p.num || '—'}</td><td class="num">${p.age ?? '—'}</td>
        <td class="num"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b></td>
        ${(L.ATTR[rosterPos] || []).map(k => `<td class="num">${p.a[k] ?? '—'}</td>`).join('')}
        <td class="st">${esc(statLine(p, p.s26))}</td>
        <td class="mv">${i > 0 ? `<button class="btn xs" data-up="${esc(id)}" aria-label="Move ${esc(p.n)} up">▲</button>` : ''}${i < ids.length - 1 ? `<button class="btn xs" data-down="${esc(id)}" aria-label="Move ${esc(p.n)} down">▼</button>` : ''}</td></tr>`;
    }).join('');
    return `<div class="card"><h3>${esc(t.name)} depth chart</h3><p class="fine">The top ${n} healthy ${n > 1 ? 'players start' : 'player starts'}. Use the arrows to change the order. Stats are the real 2026 season through week ${L.meta.thruWeek}.</p>
      <div class="chips">${chips}</div>
      <div class="scroll"><table class="tbl"><thead><tr><th class="num">Depth</th><th>Player</th><th class="num">No.</th><th class="num">Age</th><th class="num">OVR</th>${head}<th>2026</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="9">No players at this position.</td></tr>'}</tbody></table></div></div>`;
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
    return `<div class="card"><h3>League players</h3><p class="fine">All ${num(L.meta.players)} players on 2026 active rosters. Ratings are derived from real stats, snap counts and combine results.</p>
      <div class="filters"><label>Search<input id="lg-q" type="search" placeholder="Name or college" value="${esc(lgQuery.q)}"></label>
      <label>Team<select id="lg-team"><option value="">All teams</option>${L.teams.map(t => `<option value="${esc(t.ab)}"${lgQuery.team === t.ab ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <label>Position<select id="lg-pos"><option value="">All</option>${L.POS.map(p => `<option${lgQuery.pos === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>Sort<select id="lg-sort">${[['ovr', 'Overall'], ['SPD', 'Speed'], ['age', 'Age (young first)'], ['name', 'Name']].map(([v, l]) => `<option value="${v}"${lgQuery.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <p id="lg-count" class="fine"></p><div class="scroll"><table class="tbl"><thead><tr><th>Player</th><th>Team</th><th>Pos</th><th class="num">Age</th><th class="num">OVR</th><th class="num">SPD</th><th>2026 stats</th></tr></thead><tbody id="lg-rows"></tbody></table></div></div>`;
  }
  function renderLeagueRows() {
    const q = lgQuery.q.trim().toLowerCase();
    let list = Object.values(L.P).filter(p => (!lgQuery.team || p.t === lgQuery.team) && (!lgQuery.pos || p.pos === lgQuery.pos) && (!q || p.n.toLowerCase().includes(q) || (p.col || '').toLowerCase().includes(q)));
    const s = lgQuery.sort;
    list.sort((a, b) => s === 'name' ? a.ln.localeCompare(b.ln) : s === 'age' ? (a.age || 99) - (b.age || 99) : s === 'SPD' ? (b.a.SPD || 0) - (a.a.SPD || 0) : b.ovr - a.ovr);
    $('#lg-count').textContent = `${num(list.length)} players${list.length > 150 ? ' · showing the top 150' : ''}`;
    $('#lg-rows').innerHTML = list.slice(0, 150).map(p => `<tr class="${p.t === S.user ? 'me' : ''}"><td><button class="plink" data-pid="${esc(p.id)}">${esc(p.n)}</button></td><td>${swatch(team(p.t))}${esc(p.t)}</td><td>${esc(p.pos)}</td><td class="num">${p.age ?? '—'}</td><td class="num"><b class="ovr ${ovrCls(p.ovr)}">${p.ovr}</b></td><td class="num">${p.a.SPD ?? '—'}</td><td class="st">${esc(statLine(p, p.s26))}</td></tr>`).join('') || '<tr><td colspan="7">No players match.</td></tr>';
  }

  function renderSettings() {
    const st = S.settings;
    const seg = (key, opts) => `<div class="seg" role="group">${Object.entries(opts).map(([v, l]) => `<button class="chip" data-set="${key}" data-val="${v}" aria-pressed="${String(st[key]) === v}">${l}</button>`).join('')}</div>`;
    return `<div class="card"><h3>Settings</h3>
      <div class="set"><span>Game length<small>How fast the clock runs between plays.</small></span>${seg('len', { short: 'Short', normal: 'Normal', long: 'Long' })}</div>
      <div class="set"><span>Difficulty<small>Defender reactions, tackling and passing windows. Adaptive plays between Hard and Impossible: it starts halfway, climbs while you play well and eases back when you struggle. Its defense studies your play calls and favourite targets, and its offense copies your style.</small></span>${seg('diff', DIFF)}</div>
      ${S.adapt || adaptive() ? `<div class="set"><span>Adaptive AI<small>Learned from ${num(Math.round(coach().n))} of your plays.</small>${levelBar()}</span><button class="btn" data-act="forget-ai">Forget my habits</button></div>` : ''}
      <div class="set"><span>Sound<small>Chiptune effects.</small></span>${seg('sound', { true: 'On', false: 'Off' })}</div>
      <div class="set"><span>Start over<small>Erase this season and pick a new team.</small></span><button class="btn danger" data-act="reset">New team…</button></div></div>
      <div class="card"><h3>About the data</h3><p>Rosters, 2025 stats, 2026 stats through week ${L.meta.thruWeek}, snap counts, combine results and the 2026 schedule come from the open <a href="https://github.com/nflverse" rel="noopener">nflverse</a> datasets. Ratings (0–99) are estimates computed from those numbers: speed from 40-yard dash times, accuracy from completion rate, pass rush from sacks and QB hits, and so on.</p>
      <p class="fine">An unofficial fan game. Not affiliated with or endorsed by the NFL, the NFLPA or any team.</p></div>`;
  }

  /* ================================================================ player card */
  function openPlayer(id) {
    const p = L.P[id]; if (!p) return;
    const t = team(p.t);
    const bars = Object.entries(p.a).map(([k, v]) => `<div class="bar"><span>${esc(L.ATTR_NAME[k] || k)}</span><div><i class="${ovrCls(v)}" style="width:${v}%"></i></div><b>${v}</b></div>`).join('');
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
    $('#pc').innerHTML = `<div class="pc-head" style="--c1:${esc(t.c1)};--c2:${esc(t.c2)}"><span class="pc-num">${p.num || ''}</span>
      <div><p>${esc(t.name)} · ${esc(p.pos)}${p.dpos && p.dpos !== p.pos ? ` (${esc(p.dpos)})` : ''}</p><h2 id="pc-title">${esc(p.n)}</h2>
      <p>Age ${p.age ?? '—'} · ${U.ht(p.ht)} · ${p.wt} lb · ${esc(p.col || '—')} · ${p.exp ? p.exp + ' yr exp' : 'Rookie'} · ${esc(dr)}</p></div>
      <span class="pc-ovr"><small>OVR</small><b>${p.ovr}</b></span></div>
      <div class="pc-body"><section><h3>Ratings</h3>${bars}<p class="fine">Derived from real production and measurables.</p></section>
      <section><h3>2026 season <small>through week ${L.meta.thruWeek}</small></h3>${sline(p.s26)}<h3>2025 season</h3>${sline(p.s25)}<h3>Combine</h3>${cmb}${myLine ? `<h3>With you this season</h3>${myLine}` : ''}
      ${S && S.inj[id] ? `<p class="tag inj">Injured · out ${S.inj[id]} week(s)</p>` : ''}${canMove ? `<p><button class="btn" data-start="${esc(id)}">Make starter</button></p>` : ''}</section></div>`;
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
      uS: null, oS: starters(opp, {}),
      ad: adaptive() ? { reads: 0, n: 0, from: coach().level, cur: null } : null,
    };
    GM.uS = starters(user, S.inj);
    field.auto = false; field.setTeams(home, away); field.userTeam = user; field.oppTeam = opp; field.diff = S.settings.diff;
    field.onResult = onPlayResult;
    show('scr-play'); $('#sb').hidden = false; hideOverlays();
    field.lineup({ los: 35, by: MIDY, play: PLAYS[0], offTeam: user, defTeam: opp, offS: GM.uS, defS: GM.oS, user: false, fdX: 999 });
    field.phase = 'idle';
    updateSB();
    const userWins = Math.random() < 0.5;
    GM.firstRecv = userWins ? 'U' : 'O';
    msg('Coin toss', `<p>${esc(userWins ? user.name : opp.name)} won the toss and will receive.</p><p class="fine">${esc(away.ab)} at ${esc(home.ab)} · ${GM.playoff ? esc(S.playoffs.names[S.playoffs.round]) : 'Week ' + g.w} · ${LEN[S.settings.len].label} game, ${esc(diffLabel())}</p>`,
      [['Kick off', () => kickoff(userWins ? 'O' : 'U'), 'primary']]);
  }

  /* ---------- stats ---------- */
  function bx(p) { return GM.box[p.id] = GM.box[p.id] || { t: p.t }; }
  function add(p, k, v = 1) { if (!p) return; const b = bx(p); b[k] = (b[k] || 0) + v; }

  /* ---------- clock ---------- */
  function huddle(side) {
    const late = (GM.q === 2 || GM.q >= 4) && GM.clock <= 120;
    const diff = side === 'U' ? GM.score.U - GM.score.O : GM.score.O - GM.score.U;
    let h = LEN[S.settings.len].hud;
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
    else { GM.last = `Kickoff: you start at your ${start}. ${note}`; userDrive(10 + start); }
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
    hideOverlays();
    const o = $('#ov-call'); o.hidden = false;
    GM.pendT = 0; GM.calling = true; GM.twoPt = !!opts.twoPt;
    field.phase = 'idle'; field.o = null;
    field.lineup({ los: GM.los, by: GM.by, play: PLAYS[0], offTeam: GM.user, defTeam: GM.opp, offS: GM.uS, defS: GM.oS, user: false, fdX: GM.twoPt ? 999 : GM.fdX, down: GM.down });
    field.phase = 'idle';
    const kickerS = GM.uS.K[0], fgDist = Math.round(110 - GM.los + 17);
    const fgP = Math.round(fgChance(kickerS, fgDist) * 100);
    const late = (GM.q === 2 || GM.q >= 4) && GM.clock <= 120;
    const lead = GM.score.U - GM.score.O;
    const sit = GM.twoPt ? 'Two-point try from the 2' : `${ordinal(GM.down)} & ${GM.fdX >= 110 ? 'Goal' : GM.togo} · ball on ${yl(GM.los)}`;
    $('#call-sit').textContent = sit;
    $('#call-last').textContent = GM.last || '';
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
    const prevent = false;
    let dcall, dk = null, adapt = null;
    if (adaptive()) {
      const A = coach();
      if (GM.down === 4 && !GM.twoPt) Coach.note4th(A, true);
      const dc = Coach.callDefense(A, { down: GM.down, togo: GM.togo, ballX: GM.los, play, protect: GM.q >= 4 && GM.clock < 240 && GM.score.O > GM.score.U });
      dcall = dc.call; adapt = Coach.hints(A, dc); dk = diffK('adaptive', A.level);
      GM.ad = GM.ad || { reads: 0, n: 0, from: A.level, cur: null };
      GM.ad.cur = { play, call: dc.call, sk: dc.sk, down: GM.down, togo: GM.togo, two: GM.twoPt };
      if (dc.read) GM.ad.reads++;
    } else dcall = chooseDefense();
    field.lineup({ los: GM.los, by: GM.by, play, offTeam: GM.user, defTeam: GM.opp, offS: GM.uS, defS: GM.oS, user: true, dcall, diff: S.settings.diff, dk, adapt, fdX: GM.twoPt ? 999 : GM.fdX, flip: GM.flip, prevent, down: GM.down });
    GM.curPlay = play;
    if (matchMedia('(pointer: coarse)').matches) $('#touch').hidden = false;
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
    const dist = Math.round(40 + ((p?.a.KPW || 70) - 60) * 0.25 + U.gauss() * 5);
    let land = GM.los + dist;
    let ret = 0, txt;
    if (land >= 110) { land = 90; txt = `${p ? U.initial(p) : 'Punt'} ${dist} yards into the end zone. Touchback.`; }
    else { ret = Math.random() < 0.4 ? 0 : U.rint(0, 14); land -= ret; txt = `${p ? U.initial(p) : 'Punt'} punts ${dist} yards${ret ? `, returned ${ret}` : ', fair catch'}.`; }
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
    field.startKick({ dist, kicker: k, team: GM.user, label: pat ? 'EXTRA POINT' : 'FIELD GOAL', onDone: good => {
      GM.kicking = false;
      if (k) { add(k, pat ? 'xpa' : 'fga'); if (good) add(k, pat ? 'xpm' : 'fgm'); }
      if (pat) { if (good) score('U', 1, 'extra point good'); GM.last = good ? 'Extra point is good.' : 'Extra point missed.'; return afterScoreKick('U'); }
      runClock(5);
      if (good) { score('U', 3, `${dist}-yard field goal`); GM.last = `${dist}-yard field goal is good.`; return afterScoreKick('U'); }
      GM.last = `${dist}-yard field goal missed.`; GM.log.push(`Q${GM.q} ${GM.last}`);
      const spot = Math.min(GM.los - 7, 90);
      if (GM.clock <= 0) { GM.pendingPoss = { side: 'O', yl: 110 - spot }; return endQuarter(); }
      oppDrive(110 - spot);
    } });
  }

  function onPlayResult(res) {
    $('#touch').hidden = true;
    if (!GM || GM.over) return;
    const los = GM.los, qb = GM.uS.QB[0];
    const dur = Math.max(3, Math.round(res.dur));
    GM.ts.U.plays++;
    if (GM.ad && GM.ad.cur) { Coach.noteOffense(coach(), { ...GM.ad.cur, res }); GM.ad.n++; GM.ad.cur = null; }
    let clockStops = false, txt = '';
    // --- stats
    if (res.kind === 'inc' || res.kind === 'int' || res.kind === 'pass') { add(qb, 'pa'); add(res.target || res.rec, 'tg'); }
    if (res.kind === 'inc') { clockStops = true; txt = `Incomplete${res.target ? ' to ' + U.initial(res.target) : ''}${res.pdBy ? `, broken up by ${U.initial(res.pdBy)}` : ''}.`; add(res.pdBy, 'pdf'); }
    if (res.kind === 'int') { add(qb, 'pi'); add(res.intBy, 'di'); add(res.tackler, 'tk'); txt = `INTERCEPTED by ${U.initial(res.intBy)}!`; GM.ts.U.to++; }
    if (res.kind === 'pass') { add(qb, 'pc'); add(qb, 'py', res.yards); add(res.rec, 'rec'); add(res.rec, 'wy', res.yards); txt = `${U.initial(qb)} to ${U.initial(res.rec)} for ${res.yards} yd${Math.abs(res.yards) === 1 ? '' : 's'}.`; if (res.td) { add(qb, 'ptd'); add(res.rec, 'wtd'); } }
    if (res.kind === 'run') { add(res.carrier, 'ru'); add(res.carrier, 'ry', res.yards); txt = `${U.initial(res.carrier)} runs for ${res.yards} yd${Math.abs(res.yards) === 1 ? '' : 's'}.`; if (res.td) add(res.carrier, 'rtd'); }
    if (res.kind === 'sack') { add(qb, 'sk'); add(res.tackler, 'sk'); add(res.tackler, 'tk'); txt = `Sacked by ${U.initial(res.tackler)} for ${res.yards}.`; }
    else if (res.tackler && res.kind !== 'int') add(res.tackler, 'tk');
    if (res.oob) { clockStops = true; txt += ' Out of bounds.'; }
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
      const k = GM.oS.K[0];
      const trail = GM.score.O - GM.score.U;
      const goTwo = GM.q >= 4 && [-2, -5, -10, 1, 5].includes(trail) && GM.clock < 600 || adaptive() && Math.random() < Coach.twoRate(coach()) * 0.8;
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
          ['Onside kick', () => { runClock(4); if (Math.random() < 0.13) { GM.last = 'ONSIDE KICK RECOVERED!'; userDrive(60 - 10); } else { GM.last = 'Onside kick recovered by ' + GM.opp.ab + '.'; oppDrive(50); } }],
        ]);
      }
      return msg('Kickoff', `<p>${esc(GM.last)}</p>`, [['Kick off', () => kickoff('U'), 'primary']]);
    }
    kickoff('O');
  }

  function safetyKick(side) { // side = team that gave up the safety and must free kick
    updateSB();
    if (GM.ot) return endGame();
    if (GM.clock <= 0) { GM.pendingKick = side; GM.pendingFree = true; return endQuarter(); }
    msg('Safety', `<p>${esc(GM.last)}</p><p>${side === 'U' ? 'You free kick from your 20.' : GM.opp.ab + ' must free kick to you.'}</p>`, [['Continue', () => kickoff(side, true), 'primary']]);
  }

  /* ================================================================ opponent drive */
  function oppDrive(ylStart) {
    GM.poss = 'O'; GM.pend = 0;
    GM.drive = { yl: U.clamp(Math.round(ylStart), 1, 99), down: 1, togo: Math.min(10, 100 - Math.round(ylStart)), plays: 0, lines: [], startYl: ylStart };
    hideOverlays();
    $('#ov-def').hidden = false;
    $('#def-lines').innerHTML = '';
    $('#def-head').textContent = `${GM.opp.name} ball`;
    $('#def-mirror').hidden = !adaptive();
    renderDefCalls();
    oppLineup();
    if (GM.last) logLine(GM.last, 'note');
    scheduleOpp(900);
  }

  function oppLineup() {
    const d = GM.drive;
    const play = U.pick(PLAYS.filter(p => p.type !== 'qbrun'));
    field.lineup({ los: 10 + d.yl, by: MIDY, play, offTeam: GM.opp, defTeam: GM.user, offS: GM.oS, defS: GM.uS, user: false, mirror: true, fdX: 10 + d.yl + d.togo, down: d.down, dcall: 'man' });
    field.phase = 'drive';
    if (adaptive()) $('#def-mirror').innerHTML = `${levelBar()}<span>${esc(Coach.mirrorNote(coach(), d))}</span>`;
    GM.los = 110 - d.yl; updateSB();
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

  function oppStep() {
    if (!GM || GM.poss !== 'O' || GM.over || !GM.drive) return;
    const d = GM.drive, opp = GM.opp, k = GM.oS.K[0], P = GM.oS.P[0];
    const lead = GM.score.O - GM.score.U;
    const late = GM.q >= 4 && GM.clock < 180;
    const situ = `${ordinal(d.down)} & ${d.yl + d.togo >= 100 ? 'Goal' : d.togo} at ${d.yl < 50 ? opp.ab + ' ' + d.yl : d.yl === 50 ? '50' : GM.user.ab + ' ' + (100 - d.yl)}`;
    // fourth down decisions
    if (d.down === 4) {
      const fgDist = 100 - d.yl + 17;
      let goForIt = (d.togo <= 1 && d.yl >= 45 && d.yl <= 70 && Math.random() < 0.55) || (late && lead < 0 && !(lead >= -3 && fgDist <= 55)) || (d.yl > 97);
      if (!goForIt && adaptive() && d.togo <= 4 && d.yl >= 35 && d.yl <= 85) goForIt = Math.random() < Coach.goRate(coach()) * 0.85; // mirrors the user's 4th-down habit
      if (!goForIt && fgDist <= 57 && fgChance(k, fgDist) > 0.35) {
        runClock(5);
        const ok = Math.random() < fgChance(k, fgDist);
        if (k) { add(k, 'fga'); if (ok) add(k, 'fgm'); }
        logLine(`${situ}: ${fgDist}-yd field goal ${ok ? 'is GOOD' : 'is NO GOOD'}`, ok ? 'bad' : 'good');
        adDrive(ok ? 'fg' : 'stop');
        if (ok) { score('O', 3, `${fgDist}-yard field goal`); GM.last = `${opp.ab} kick a ${fgDist}-yard field goal.`; return endOppDrive(() => afterScoreKick('O')); }
        GM.last = `${opp.ab} miss a ${fgDist}-yard field goal.`;
        const spot = Math.max(10 + (100 - d.yl) + 7, 30);
        return endOppDrive(() => GM.clock <= 0 ? (GM.pendingPoss = { side: 'U', x: spot }, endQuarter()) : userDrive(spot));
      }
      if (!goForIt) {
        const dist = Math.round(40 + ((P?.a.KPW || 70) - 60) * 0.25 + U.gauss() * 5);
        let land = d.yl + dist, ret = 0;
        if (P) { add(P, 'pun'); add(P, 'puy', dist); }
        if (land >= 100) land = 80; else { ret = Math.random() < 0.4 ? 0 : U.rint(0, 12); land -= ret; }
        runClock(8); adDrive('stop');
        const ux = 10 + (100 - land);
        logLine(`${situ}: punt ${dist} yds${ret ? `, returned ${ret}` : ''}`, 'good');
        GM.last = `${opp.ab} punt. Your ball at ${yl(ux)}.`;
        return endOppDrive(() => GM.clock <= 0 ? (GM.pendingPoss = { side: 'U', x: ux }, endQuarter()) : userDrive(ux));
      }
    }
    if (adaptive()) Coach.noteDcall(coach(), GM.dcall);
    const r = oppPlay(d, opp, GM.user, GM.dcall, {}, S.inj, S.settings.diff, adaptive() ? Coach.oppMods(coach(), d) : null);
    d.plays++; GM.ts.O.plays++;
    let stops = false;
    // stats
    if (r.qb && (r.kind === 'pass' || r.kind === 'inc' || r.kind === 'int')) { add(r.qb, 'pa'); add(r.tgt, 'tg'); }
    if (r.kind === 'pass') { add(r.qb, 'pc'); add(r.qb, 'py', r.yards); add(r.tgt, 'rec'); add(r.tgt, 'wy', r.yards); add(r.def, 'tk'); }
    if (r.kind === 'run' || r.kind === 'fumble') { add(r.carrier, 'ru'); add(r.carrier, 'ry', r.yards); add(r.def, 'tk'); }
    if (r.kind === 'sack') { add(r.qb, 'sk'); add(r.def, 'sk'); add(r.def, 'tk'); }
    if (r.kind === 'int') { add(r.qb, 'pi'); add(r.def, 'di'); }
    if (r.kind === 'inc') { stops = true; if (r.pd && r.def) add(r.def, 'pdf'); }
    if (r.oob) stops = true;
    runClock(U.rint(4, 7));
    // turnovers
    if (r.kind === 'int' || r.kind === 'fumble') {
      GM.ts.O.to++; adDrive('stop');
      let ux = 10 + (100 - (d.yl + (r.kind === 'fumble' ? r.yards : 0)));
      if (r.kind === 'int') { const target = d.yl + U.rint(8, 30); ux = 10 + (100 - Math.min(99, target)) + (r.ret || 0); }
      ux = U.clamp(ux, 11, 109);
      if (r.kind === 'int' && Math.random() < 0.04) { logLine(`${situ}: ${r.text} — returned for a TOUCHDOWN!`, 'good'); add(r.def, 'dtd'); score('U', 6, `pick six by ${r.def.n}`); GM.last = `Pick six! ${r.def.n} takes it to the house.`; return endOppDrive(() => afterTD('U')); }
      logLine(`${situ}: ${r.text}`, 'good');
      GM.last = `Turnover! ${r.text}. Your ball at ${yl(ux)}.`;
      return endOppDrive(() => GM.clock <= 0 ? (GM.pendingPoss = { side: 'U', x: ux }, endQuarter()) : userDrive(ux));
    }
    const gain = r.yards;
    d.yl += gain;
    GM.ts.O.yds += gain;
    if (d.yl >= 100) { // touchdown
      if (r.kind === 'pass') { add(r.qb, 'ptd'); add(r.tgt, 'wtd'); } else add(r.carrier, 'rtd');
      logLine(`${situ}: ${r.text} — TOUCHDOWN`, 'bad'); adDrive('td');
      score('O', 6, r.text + ', touchdown'); GM.last = `${opp.ab} touchdown: ${r.text}.`;
      return endOppDrive(() => afterTD('O'));
    }
    if (d.yl <= 0) { adDrive('stop'); logLine(`${situ}: ${r.text} — SAFETY!`, 'good'); score('U', 2, 'safety'); GM.last = 'Safety! Two points for you.'; return endOppDrive(() => safetyKick('O')); }
    let note = '';
    if (gain >= d.togo) { d.down = 1; d.togo = Math.min(10, 100 - d.yl); GM.ts.O.fd++; note = ' — first down'; }
    else { d.down++; d.togo -= gain; }
    logLine(`${situ}: ${r.text}${note}`, gain >= 15 ? 'bad' : gain <= 0 ? 'good' : '');
    if (d.down > 4) { adDrive('stop'); GM.last = `Stopped on downs! Your ball.`; logLine('Turnover on downs!', 'good'); const ux = 10 + (100 - d.yl); return endOppDrive(() => GM.clock <= 0 ? (GM.pendingPoss = { side: 'U', x: ux }, endQuarter()) : userDrive(ux)); }
    // clock between plays (opponent manages timeouts when trailing late)
    if (!stops) {
      let h = huddle('O');
      if ((GM.q === 2 || GM.q >= 4) && GM.clock <= 120 && lead <= 0 && GM.tos.O > 0 && GM.clock > 8) { GM.tos.O--; h = 0; logLine(`${opp.ab} call timeout`); }
      if (h >= GM.clock) { runClock(GM.clock); return endQuarter(); }
      runClock(h);
    }
    if (GM.clock <= 0) return endQuarter();
    oppLineup();
    scheduleOpp(GM.fast ? 60 : 1150);
  }

  function endOppDrive(next) {
    clearTimeout(GM.oppTimer);
    GM.drive = null; GM.fast = false;
    setTimeout(() => { if (!GM || GM.over) return; next(); }, GM.auto ? 1100 : 300);
  }

  /* ================================================================ quarters, end of game */
  function endQuarter() {
    clearTimeout(GM.oppTimer);
    GM.calling = false;
    const q = GM.q;
    if (adaptive()) Coach.noteMargin(coach(), GM.score.U - GM.score.O);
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
      const recv = GM.firstRecv === 'U' ? 'O' : 'U';
      return msg('Halftime', `<p class="big-score">${esc(GM.user.ab)} ${GM.score.U} — ${GM.score.O} ${esc(GM.opp.ab)}</p>${boxHTML(true)}<p>${esc(recv === 'U' ? GM.user.name : GM.opp.name)} receive the second-half kickoff.</p>`,
        [['Start second half', () => kickoff(recv === 'U' ? 'O' : 'U'), 'primary']]);
    }
    // Q1 -> Q2, Q3 -> Q4: carry on
    const cont = () => {
      if (GM.pendingKick) { const s = GM.pendingKick; const free = GM.pendingFree; GM.pendingKick = null; GM.pendingFree = false; return free ? kickoff(s, true) : s === 'U' ? afterScoreKick('U') : kickoff('O'); }
      if (GM.pendingPoss) { const pp = GM.pendingPoss; GM.pendingPoss = null; return pp.side === 'U' ? userDrive(pp.x) : oppDrive(pp.yl); }
      if (GM.poss === 'U') { GM.pend = 0; return showCall(); }
      if (GM.poss === 'O' && GM.drive) { oppLineup(); $('#ov-def').hidden = false; return scheduleOpp(600); }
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
    clearTimeout(GM.oppTimer);
    GM.over = true; hideOverlays();
    const us = GM.score.U, them = GM.score.O;
    const g = GM.g;
    if (GM.playoff && us === them) { if (Math.random() < 0.5) GM.score.U += 3; else GM.score.O += 3; }
    const sh = GM.userHome ? GM.score.U : GM.score.O, sa = GM.userHome ? GM.score.O : GM.score.U;
    finishUserGame(g, sh, sa, true);
    const won = GM.score.U > GM.score.O, tie = GM.score.U === GM.score.O;
    const injTxt = GM.injuries.length ? `<p class="inj-note">Injury report: ${GM.injuries.map(([p, w]) => `${esc(p.n)} (${esc(p.pos)}) out ${w} week${w > 1 ? 's' : ''}`).join('; ')}.</p>` : '';
    if (won) SFX.td(); else if (!tie) SFX.bad();
    const adTxt = GM.ad ? `<p class="fine">Adaptive AI read ${GM.ad.reads} of your ${GM.ad.n} plays before the snap. AI level ${Math.round(GM.ad.from * 100)}% → ${aiPct()}%.</p>` : '';
    msg(won ? 'Victory!' : tie ? 'Tie game' : 'Final', `<p class="big-score">${esc(GM.user.ab)} ${GM.score.U} — ${GM.score.O} ${esc(GM.opp.ab)}</p>${boxHTML(false)}${injTxt}${adTxt}`,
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
        s.gp = (s.gp || 0) + 1;
        for (const k of Object.keys(map)) if (b[k]) s[k] = (s[k] || 0) + b[k];
      }
    }
    // injuries: a small chance for each starter
    const inj = [];
    const st = starters(userTeam(), S.inj);
    for (const pos of L.POS) for (const p of st[pos]) if (!S.inj[p.id] && Math.random() < 0.014) { const w = U.rint(1, 4); S.inj[p.id] = w + 1; inj.push([p, w]); }
    if (GM) GM.injuries = inj;
    S.lastInj = inj.map(([p, w]) => [p.id, w]);
    simOthers(S);
    advanceWeek(S);
    save();
  }

  function simUserGame() {
    const g = userGame(S); if (!g) return;
    const [h, a] = simScore(team(g.h), team(g.a), g.h === S.user ? S.inj : {}, g.a === S.user ? S.inj : {});
    let sh = h, sa = a;
    if (S.phase === 'post' && sh === sa) sh += 3;
    GM = null;
    finishUserGame(g, sh, sa, false);
    const us = g.h === S.user ? sh : sa, them = g.h === S.user ? sa : sh;
    const opp = team(g.h === S.user ? g.a : g.h);
    hubTab = 'game'; renderHub();
    const body = $('#hub-body');
    const injs = (S.lastInj || []).map(([id, w]) => `${L.P[id].n} out ${w} wk`).join('; ');
    body.insertAdjacentHTML('afterbegin', `<div class="card note ${us > them ? 'win' : 'loss'}"><b>Simulated: ${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}-${them} vs ${esc(opp.name)}</b>${injs ? `<p class="fine">Injuries: ${esc(injs)}</p>` : ''}</div>`);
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
    const disp = GM.calling && GM.pend > 0 ? Math.max(0, GM.clock - Math.min(GM.pend, GM.pendT)) : GM.clock;
    const qtxt = GM.ot ? 'OT' : ordinal(GM.q);
    let dd = '';
    if (GM.poss === 'U' && !GM.twoPt && !GM.kicking) dd = `${ordinal(GM.down)} & ${GM.fdX >= 110 ? 'Goal' : GM.togo} · ${yl(GM.los)}`;
    if (GM.poss === 'O' && GM.drive) { const d = GM.drive; dd = `${ordinal(d.down)} & ${d.yl + d.togo >= 100 ? 'Goal' : d.togo} · ${d.yl < 50 ? o.ab + ' ' + d.yl : d.yl === 50 ? '50' : u.ab + ' ' + (100 - d.yl)}`; }
    $('#sb').innerHTML = `${team1(away)}<div class="sb-mid"><span class="sb-q">${qtxt}</span><span class="sb-clock">${U.fmtClock(disp)}</span></div>${team1(home)}<div class="sb-dd">${esc(dd)}</div>`;
  }

  /* ================================================================ ticking clock while calling a play */
  function tick(dt) {
    if (!GM || !GM.calling) return;
    if (GM.pend > 0) {
      GM.pendT += dt * 9;
      if (GM.pendT >= GM.clock && !GM.twoPt) { GM.calling = false; GM.pend = 0; GM.clock = 0; updateSB(); hideOverlays(); return endQuarter(); }
      if (Math.floor(GM.pendT) !== GM.lastShown) { GM.lastShown = Math.floor(GM.pendT); updateSB(); }
    }
  }

  /* ================================================================ events */
  function bind() {
    field.onTick = tick;
    document.addEventListener('click', e => {
      const t = e.target.closest('button, a'); if (!t) return;
      SFX.unlock();
      if (t.id === 'btn-new') { SFX.click(); return renderPick(); }
      if (t.id === 'btn-continue') { SFX.click(); return renderHub(); }
      if (t.id === 'btn-how') { $('#how').hidden = !$('#how').hidden; return; }
      if (t.dataset.team) { SFX.click(); return pickTeam(t.dataset.team); }
      if (t.dataset.tab) { hubTab = t.dataset.tab; SFX.click(); return renderHub(); }
      if (t.dataset.pid) return openPlayer(t.dataset.pid);
      if (t.dataset.rpos) { rosterPos = t.dataset.rpos; return renderHub(); }
      if (t.dataset.up) return moveDepth(t.dataset.up, -1);
      if (t.dataset.down) return moveDepth(t.dataset.down, 1);
      if (t.dataset.start) return makeStarter(t.dataset.start);
      if (t.dataset.set) {
        const v = t.dataset.val; S.settings[t.dataset.set] = v === 'true' ? true : v === 'false' ? false : v;
        SFX.enabled = S.settings.sound !== false; save(); return renderHub();
      }
      if (t.dataset.play) return callPlay(+t.dataset.play);
      if (t.dataset.sp) return special(t.dataset.sp);
      if (t.dataset.dcall) { GM.dcall = t.dataset.dcall; SFX.click(); return renderDefCalls(); }
      if ((t.id === 'def-auto' || t.id === 'def-skip') && (!GM || !GM.drive)) return;
      if (t.id === 'def-auto') { GM.auto = !GM.auto; renderDefCalls(); if (GM.auto) scheduleOpp(200); else { clearTimeout(GM.oppTimer); oppStep(); } return; }
      if (t.id === 'def-skip') { GM.auto = true; GM.fast = true; renderDefCalls(); scheduleOpp(30); return; }
      if (t.id === 'pc-close' || t.id === 'modal') { $('#modal').hidden = true; return; }
      if (t.id === 'btn-juke') { field.doJuke(field.ctrl); return; }
      if (t.id === 'btn-quit') { return quitGame(); }
      const act = t.dataset.act;
      if (act === 'play') { SFX.click(); return startGame(); }
      if (act === 'sim') { SFX.click(); return simUserGame(); }
      if (act === 'advance') { SFX.click(); return advanceBye(); }
      if (act === 'new-season') { const ab = S.user; S.settings = S.settings || {}; return pickTeam(ab); }
      if (act === 'reset') { return confirmReset(); }
      if (act === 'forget-ai') { S.adapt = Coach.blank(); save(); return renderHub(); }
      if (act === 'home') { if (GM) return quitGame(); return renderTitle(); }
    });
    $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').hidden = true; });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !$('#modal').hidden) { $('#modal').hidden = true; return; }
      if (GM && GM.calling && !e.target.closest('input,select') && /^[0-9]$/.test(e.key)) { const i = e.key === '0' ? 9 : +e.key - 1; if (PLAYS[i]) { e.preventDefault(); callPlay(i); } }
    });
    document.addEventListener('input', e => {
      if (e.target.id === 'lg-q') { lgQuery.q = e.target.value; renderLeagueRows(); }
    });
    document.addEventListener('change', e => {
      if (e.target.id === 'lg-team') { lgQuery.team = e.target.value; renderLeagueRows(); }
      if (e.target.id === 'lg-pos') { lgQuery.pos = e.target.value; renderLeagueRows(); }
      if (e.target.id === 'lg-sort') { lgQuery.sort = e.target.value; renderLeagueRows(); }
    });
  }

  function quitGame() {
    if (!GM) return renderHub();
    const prev = GM.calling;
    GM.calling = false;
    msg('Leave this game?', '<p>The game will not count and your progress in it is lost. Your season stays saved.</p>', [
      ['Keep playing', () => { if (GM.poss === 'U') showCall(); else if (GM.drive) { $('#ov-def').hidden = false; scheduleOpp(300); } else GM.calling = prev; }, 'primary'],
      ['Leave game', () => { clearTimeout(GM.oppTimer); GM = null; renderHub(); }, 'danger'],
    ]);
  }

  function confirmReset() {
    const body = $('#hub-body');
    body.insertAdjacentHTML('afterbegin', `<div class="card note loss" id="reset-box"><b>Erase this season?</b><p class="fine">Your record, stats and depth chart changes will be deleted.</p><div class="row"><button class="btn danger" id="reset-yes">Erase and pick a team</button><button class="btn" id="reset-no">Cancel</button></div></div>`);
    $('#reset-yes').onclick = () => { U.store.del(SAVE); keepSettings = S.settings; S = null; renderPick(); };
    $('#reset-no').onclick = () => $('#reset-box').remove();
  }

  boot();
}
