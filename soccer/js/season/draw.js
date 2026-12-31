// draw.js - fixture lists and draws: round robins, the 36-club league phase, seeded and open knockout rounds.

/** Fisher-Yates with the game's own random numbers. Returns a new array. */
export function shuffle(rng, list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/**
 * Everyone plays everyone `legs` times. Returns rounds: [[ [home, away], ... ], ...].
 * Uses the circle method, so nobody has more than two home or away matches in a row inside a leg.
 */
export function roundRobin(teams, legs = 2, rng = null) {
  let t = rng ? shuffle(rng, teams) : teams.slice(); if (t.length % 2) t.push(null); const n = t.length, first = [];
  for (let r = 0; r < n - 1; r++) {
    const round = [];
    for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; if (a === null || b === null) continue; round.push(i === 0 ? (r % 2 ? [b, a] : [a, b]) : i % 2 ? [b, a] : [a, b]); }
    first.push(round); t = [t[0], t[n - 1], ...t.slice(1, n - 1)];
  }
  const out = []; for (let l = 0; l < legs; l++) out.push(...first.map(r => r.map(([a, b]) => (l % 2 ? [b, a] : [a, b])))); return out;
}

/** Split a regular graph into rounds in which everybody plays exactly once. Null when this graph cannot be split that way. */
function intoRounds(rng, n, edges, rounds) {
  const adj = Array.from({ length: n }, () => []); edges.forEach((e, i) => { adj[e[0]].push(i); adj[e[1]].push(i); }); const used = new Array(edges.length).fill(false), out = []; let budget = 60000;
  const other = (i, v) => (edges[i][0] === v ? edges[i][1] : edges[i][0]);
  const round = (done, busy, picked) => {
    if (--budget < 0) return false;
    let v = -1, opts = null; for (let u = 0; u < n; u++) { if (busy[u]) continue; const l = adj[u].filter(i => !used[i] && !busy[other(i, u)]); if (!opts || l.length < opts.length) { v = u; opts = l; if (l.length < 2) break; } }
    if (v < 0) { out.push(picked.slice()); if (done + 1 === rounds || round(done + 1, new Array(n).fill(false), [])) return true; out.pop(); return false; }
    for (const i of shuffle(rng, opts)) { const u = other(i, v); busy[v] = busy[u] = used[i] = true; picked.push(i); if (round(done, busy, picked)) return true; picked.pop(); busy[v] = busy[u] = used[i] = false; }
    return false;
  };
  return round(0, new Array(n).fill(false), []) ? out.map(r => r.map(i => edges[i])) : null;
}

/**
 * The league phase draw. teams: best seeds first. Every club gets `games` different opponents, half at home, spread across
 * the pots, nobody from its own country and no more than two from any other. Returns rounds of [home, away].
 */
export function leaguePhase(rng, teams, games, nationOf) {
  const n = teams.length, pots = games === 6 ? 6 : 4, per = Math.floor(n / pots), pot = i => Math.min(pots - 1, Math.floor(i / per)), nat = teams.map(nationOf);
  for (let attempt = 0; attempt < 400; attempt++) {
    const loose = attempt > 200, edges = [], met = teams.map(() => new Set()), home = new Array(n).fill(0), deg = new Array(n).fill(0), from = teams.map(() => ({})), fromPot = teams.map(() => new Array(pots).fill(0)); let ok = true;
    const quota = Math.max(1, games / pots), can = (a, b) => a !== b && !met[a].has(b) && deg[a] < games && deg[b] < games && (loose ? attempt > 300 || nat[a] !== nat[b] : nat[a] !== nat[b] && (from[a][nat[b]] || 0) < 2 && (from[b][nat[a]] || 0) < 2);
    const link = (a, b) => { met[a].add(b); met[b].add(a); deg[a]++; deg[b]++; from[a][nat[b]] = (from[a][nat[b]] || 0) + 1; from[b][nat[a]] = (from[b][nat[a]] || 0) + 1; fromPot[a][pot(b)]++; fromPot[b][pot(a)]++; edges.push([a, b]); };
    // Fill the club with the fewest options first, preferring pots it still has to meet.
    for (let e = 0; e < n * games / 2 && ok; e++) {
      let v = -1, bo = null; const order = shuffle(rng, [...Array(n).keys()]);
      for (const a of order) { if (deg[a] >= games) continue; const l = []; for (let b = 0; b < n; b++) if (can(a, b)) l.push(b); const s = l.length - deg[a] * 0.2 - (games - deg[a]) * 1.2; if (!bo || s < bo.s) { bo = { l, s }; v = a; } }
      if (v < 0 || !bo.l.length) { ok = false; break; }
      const w = b => (fromPot[v][pot(b)] < quota ? 0 : 3 + fromPot[v][pot(b)]) + (fromPot[b][pot(v)] < quota ? 0 : 3) - deg[b] * -0.12 + rng.next(); link(v, bo.l.sort((x, y) => w(x) - w(y))[0]);
    }
    if (!ok) continue; const rounds = intoRounds(rng, n, edges, games); if (!rounds) continue;
    // Give everybody as many home matches as away matches, never three in a row at the same end where it can be avoided.
    const run = new Array(n).fill(0), H = new Array(n).fill(0); const out = rounds.map(r => r.map(([a, b]) => { const s = (H[a] - H[b]) * 3 + (run[a] - run[b]); const ab = s < 0 || (s === 0 && rng.chance(0.5)); const [h, w] = ab ? [a, b] : [b, a]; H[h]++; home[h]++; run[h] = Math.max(1, run[h] + 1); run[w] = Math.min(-1, run[w] - 1); return [h, w]; }));
    balance(out, H, games / 2); return out.map(r => r.map(([a, b]) => [teams[a], teams[b]]));
  }
  // A field too small or too one-sided for the rules above: an ordinary list, cut to length.
  return roundRobin(teams, 1, rng).slice(0, games);
}
/** Swap ends along chains of matches until everybody has the same number at home. */
function balance(rounds, H, want) {
  const all = rounds.flat();
  for (let guard = 0; guard < 500; guard++) {
    const a = H.findIndex(v => v > want); if (a < 0) return; const prev = new Map([[a, null]]), q = [a]; let end = -1;
    while (q.length && end < 0) { const v = q.shift(); for (const m of all) if (m[0] === v && !prev.has(m[1])) { prev.set(m[1], m); if (H[m[1]] < want) { end = m[1]; break; } q.push(m[1]); } }
    if (end < 0) return; for (let v = end; prev.get(v);) { const m = prev.get(v), u = m[0]; [m[0], m[1]] = [m[1], m[0]]; v = u; } H[a]--; H[end]++;
  }
}

/** An open draw: any two sides can meet. Returns pairs. */
export function openDraw(rng, teams, avoid = null) {
  for (let i = 0; i < 60; i++) { const t = shuffle(rng, teams), p = []; for (let k = 0; k + 1 < t.length; k += 2) p.push([t[k], t[k + 1]]); if (!avoid || i > 50 || !p.some(([a, b]) => avoid(a, b))) return p; }
  return [];
}
/** Groups from pots, each pot spread across the groups. limit(team, group) returns false to refuse a place. */
export function groupDraw(rng, pots, groups, limit = null) {
  for (let i = 0; i < 300; i++) {
    const g = Array.from({ length: groups }, () => []); let ok = true;
    for (const pot of pots) { const left = shuffle(rng, pot); for (const k of shuffle(rng, [...Array(groups).keys()])) { const j = left.findIndex(t => !limit || i > 280 || limit(t, g[k])); if (j < 0) { if (left.length) ok = false; break; } g[k].push(left.splice(j, 1)[0]); } if (!ok) break; }
    if (ok) return g;
  }
  return null;
}
/** Put third-placed teams into the knockout bracket. slots: [allowed group letters]; thirds: [{ team, group }]. */
export function placeThirds(slots, thirds) {
  const out = new Array(slots.length).fill(null), used = new Set();
  const go = i => { if (i === slots.length) return true; const order = thirds.filter(t => !used.has(t.group) && slots[i].includes(t.group)); for (const t of order) { used.add(t.group); out[i] = t.team; if (go(i + 1)) return true; used.delete(t.group); } return false; };
  if (!go(0)) { const rest = thirds.map(t => t.team); return slots.map((_, i) => rest[i]); } return out;
}
