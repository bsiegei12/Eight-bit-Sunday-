// rules.js - how every competition works: size, tie-breakers, promotion, play-offs, cups and European places.
// Formats follow the 2026/27 season. Money figures are the game's own estimates.
//
// tie: what separates clubs level on points, in order.
//   gd goal difference, gf goals scored, w wins, aw away wins, ag away goals, hp / hd / hg head-to-head points, difference, goals

export const LEAGUES = {
  eng1: { name: 'Premier League', nat: 'ENG', tier: 1, below: 'eng2', legs: 2, tie: ['gd', 'gf', 'hp', 'hg'], down: 3, from: [8, 14], to: [5, 24], rich: 1.6, rep: 94, pot: 170, reg: { max: 25, home: 8 } },
  eng2: { name: 'Championship', nat: 'ENG', tier: 2, above: 'eng1', below: 'eng3', legs: 2, tie: ['gd', 'gf', 'hp'], down: 3, up: 2, po: [3, 8], from: [8, 7], to: [5, 3], rich: 0.55, rep: 70, pot: 14, reg: { max: 25, home: 8 } },
  eng3: { name: 'League One', nat: 'ENG', tier: 3, above: 'eng2', legs: 2, tie: ['gd', 'gf', 'hp'], up: 2, po: [3, 6], from: [8, 1], to: [5, 2], rich: 0.2, rep: 55, pot: 3 },
  esp1: { name: 'La Liga', nat: 'ESP', tier: 1, below: 'esp2', legs: 2, tie: ['hp', 'hd', 'gd', 'gf'], down: 3, from: [8, 14], to: [5, 24], off: [[12, 22, 1, 1]], rich: 0.95, rep: 91, pot: 75, reg: { max: 25 } },
  esp2: { name: 'Segunda División', nat: 'ESP', tier: 2, above: 'esp1', legs: 2, tie: ['hp', 'hd', 'gd', 'gf'], up: 2, po: [3, 6], from: [8, 14], to: [5, 31], off: [[12, 22, 1, 1]], rich: 0.25, rep: 62, pot: 9 },
  ger1: { name: 'Bundesliga', nat: 'GER', tier: 1, below: 'ger2', legs: 2, tie: ['gd', 'gf', 'hp', 'hg'], down: 2, duel: 16, from: [8, 21], to: [5, 22], off: [[12, 20, 1, 8]], rich: 0.95, rep: 88, pot: 70 },
  ger2: { name: '2. Bundesliga', nat: 'GER', tier: 2, above: 'ger1', legs: 2, tie: ['gd', 'gf', 'hp', 'hg'], up: 2, po: [3, 3], from: [8, 7], to: [5, 23], off: [[12, 20, 1, 14]], rich: 0.35, rep: 65, pot: 12 },
  ita1: { name: 'Serie A', nat: 'ITA', tier: 1, below: 'ita2', legs: 2, tie: ['hp', 'hd', 'gd', 'gf'], down: 3, from: [8, 21], to: [5, 30], rich: 0.9, rep: 88, pot: 65, reg: { max: 25, home: 8 } },
  ita2: { name: 'Serie B', nat: 'ITA', tier: 2, above: 'ita1', legs: 2, tie: ['hp', 'hd', 'gd', 'gf'], up: 2, po: [3, 8], from: [8, 21], to: [5, 10], off: [[12, 28, 1, 14]], rich: 0.25, rep: 62, pot: 8 },
  fra1: { name: 'Ligue 1', nat: 'FRA', tier: 1, below: 'fra2', legs: 2, tie: ['gd', 'hp', 'hd', 'gf'], down: 2, duel: 16, from: [8, 21], to: [5, 22], off: [[12, 21, 1, 2]], rich: 0.65, rep: 83, pot: 35 },
  fra2: { name: 'Ligue 2', nat: 'FRA', tier: 2, above: 'fra1', legs: 2, tie: ['gd', 'hp', 'hd', 'gf'], up: 2, po: [3, 5], from: [8, 8], to: [5, 9], off: [[12, 21, 1, 2]], rich: 0.2, rep: 60, pot: 6 },
  ned1: { name: 'Eredivisie', nat: 'NED', tier: 1, below: 'ned2', legs: 2, tie: ['gd', 'gf', 'hp', 'hd'], down: 2, duel: 16, euroPo: [5, 8], from: [8, 7], to: [5, 23], off: [[12, 21, 1, 7]], rich: 0.35, rep: 76, pot: 10 },
  ned2: { name: 'Eerste Divisie', nat: 'NED', tier: 2, above: 'ned1', legs: 2, tie: ['gd', 'gf', 'hp', 'hd'], up: 2, po: [3, 6], from: [8, 7], to: [4, 30], off: [[12, 21, 1, 7]], rich: 0.1, rep: 54, pot: 2 },
  por1: { name: 'Primeira Liga', nat: 'POR', tier: 1, below: 'por2', legs: 2, tie: ['hp', 'hd', 'gd', 'w', 'gf'], down: 2, duel: 16, from: [8, 7], to: [5, 16], off: [[12, 23, 1, 1]], rich: 0.35, rep: 78, pot: 12 },
  por2: { name: 'Liga Portugal 2', nat: 'POR', tier: 2, above: 'por1', legs: 2, tie: ['hp', 'hd', 'gd', 'w', 'gf'], up: 2, po: [3, 3], from: [8, 7], to: [5, 16], rich: 0.1, rep: 54, pot: 2 },
  sco1: { name: 'Scottish Premiership', nat: 'SCO', tier: 1, below: 'sco2', legs: 3, fmt: 'split', tie: ['gd', 'gf', 'hp'], down: 1, duel: 11, from: [8, 1], to: [5, 16], rich: 0.25, rep: 70, pot: 4 },
  sco2: { name: 'Scottish Championship', nat: 'SCO', tier: 2, above: 'sco1', legs: 4, tie: ['gd', 'gf', 'hp'], up: 1, po: [2, 4], from: [8, 1], to: [5, 2], rich: 0.06, rep: 48, pot: 1 },
  bra1: { name: 'Brasileirão Série A', nat: 'BRA', tier: 1, below: 'bra2', legs: 2, tie: ['w', 'gd', 'gf', 'hp'], down: 4, cal: true, from: [1, 28], to: [12, 2], windows: 'south', rich: 0.45, rep: 79, pot: 22, reg: { foreign: 9 } },
  bra2: { name: 'Brasileirão Série B', nat: 'BRA', tier: 2, above: 'bra1', legs: 2, tie: ['w', 'gd', 'gf', 'hp'], up: 4, cal: true, from: [3, 20], to: [11, 28], windows: 'south', rich: 0.12, rep: 58, pot: 3 },
  usa1: { name: 'Major League Soccer', short: 'MLS', nat: 'USA', tier: 1, fmt: 'mls', legs: 2, tie: ['w', 'gd', 'gf'], from: [7, 17], to: [4, 15], off: [[12, 13, 2, 4]], rich: 0.4, rep: 73, pot: 8 },
  mex1: { name: 'Liga MX', nat: 'MEX', tier: 1, fmt: 'mex', legs: 1, tie: ['gd', 'gf', 'hp'], from: [7, 11], to: [5, 30], rich: 0.4, rep: 74, pot: 9, reg: { foreign: 9 } },
  ksa1: { name: 'Saudi Pro League', nat: 'KSA', tier: 1, below: 'ksa2', legs: 2, tie: ['hp', 'hd', 'gd', 'gf'], down: 3, from: [8, 13], to: [5, 29], off: [[12, 24, 2, 6]], offOnce: 2026, rich: 1.1, rep: 77, pot: 25, reg: { max: 25, foreign: 10 } },
  ksa2: { name: 'Saudi First Division', nat: 'KSA', tier: 2, above: 'ksa1', legs: 2, tie: ['hp', 'hd', 'gd', 'gf'], up: 2, po: [3, 6], from: [8, 25], to: [5, 15], rich: 0.12, rep: 50, pot: 2 },
  // The game's own clubs.
  orig1: { name: 'Sunday League One', nat: 'SUN', tier: 1, below: 'orig2', legs: 2, tie: ['gd', 'gf', 'hp'], down: 2, from: [8, 21], to: [5, 15], rich: 0.6, rep: 80, pot: 30 },
  orig2: { name: 'Sunday League Two', nat: 'SUN', tier: 2, above: 'orig1', legs: 2, tie: ['gd', 'gf', 'hp'], up: 2, from: [8, 21], to: [5, 15], rich: 0.25, rep: 64, pot: 6 },
};

/**
 * Domestic cups. dates: [month, day] of each round, the last is the final; a shorter field uses the later dates.
 * two: rounds from the end played over two legs (1 = final, 2 = semi-finals ...). low: the club from the lower division is at home.
 */
export const CUPS = {
  eng_fa: { name: 'FA Cup', nat: 'ENG', dates: [[12, 5], [1, 9], [2, 13], [3, 3], [4, 3], [4, 24], [5, 22]], names: ['Second round', 'Third round', 'Fourth round', 'Fifth round'], euro: 'uel', w: 0.8, pot: 5 },
  eng_lc: { name: 'EFL Cup', nat: 'ENG', dates: [[8, 12], [8, 26], [10, 28], [12, 16], [1, 13, 2, 3], [3, 21]], names: ['Second round', 'Third round', 'Fourth round'], two: [2], pens: true, euro: 'uecl', w: 0.45, pot: 1.5, tiers: 2 },
  esp_cup: { name: 'Copa del Rey', nat: 'ESP', dates: [[12, 2], [12, 16], [1, 6], [2, 3], [2, 10, 3, 3], [4, 24]], two: [2], low: true, euro: 'uel', w: 0.7, pot: 3 },
  ger_cup: { name: 'DFB-Pokal', nat: 'GER', dates: [[8, 15], [10, 28], [12, 2], [2, 3], [4, 21], [5, 29]], low: true, euro: 'uel', w: 0.75, pot: 4 },
  ita_cup: { name: 'Coppa Italia', nat: 'ITA', dates: [[8, 15], [10, 28], [12, 16], [2, 10], [3, 3, 4, 21], [5, 12]], two: [2], euro: 'uel', w: 0.65, pot: 4 },
  fra_cup: { name: 'Coupe de France', nat: 'FRA', dates: [[12, 19], [1, 10], [2, 3], [3, 3], [4, 7], [5, 15]], low: true, pens: true, euro: 'uel', w: 0.65, pot: 2 },
  ned_cup: { name: 'KNVB Cup', nat: 'NED', dates: [[10, 28], [12, 16], [1, 13], [2, 3], [3, 3], [4, 18]], euro: 'uel', w: 0.7, pot: 1.5 },
  por_cup: { name: 'Taça de Portugal', nat: 'POR', dates: [[10, 18], [11, 22], [12, 20], [1, 13], [2, 10, 4, 21], [5, 23]], two: [2], euro: 'uel', w: 0.7, pot: 1 },
  sco_cup: { name: 'Scottish Cup', nat: 'SCO', dates: [[12, 12], [1, 16], [2, 13], [3, 6], [4, 17], [5, 22]], euro: 'uel', w: 0.75, pot: 0.6 },
  sco_lc: { name: 'Scottish League Cup', nat: 'SCO', dates: [[7, 18], [7, 25], [8, 15], [9, 19], [11, 1], [12, 13]], w: 0.5, pot: 0.4 },
  bra_cup: { name: 'Copa do Brasil', nat: 'BRA', cal: true, dates: [[4, 21], [5, 12, 5, 19], [7, 29, 8, 5], [8, 26, 9, 9], [10, 28, 11, 4], [12, 6]], two: [2, 3, 4, 5], w: 0.85, pot: 12 },
  usa_cup: { name: 'U.S. Open Cup', nat: 'USA', dates: [[9, 9], [10, 14], [2, 10], [3, 10], [4, 7], [5, 12]], skip: 2026, w: 0.4, pot: 0.5 },
  ksa_cup: { name: "King's Cup", nat: 'KSA', dates: [[9, 15], [10, 27], [12, 8], [2, 24], [4, 6], [5, 8]], w: 0.7, pot: 3 },
  orig_cup: { name: 'Sunday Cup', nat: 'SUN', dates: [[9, 15], [10, 28], [1, 13], [2, 24], [4, 14], [5, 22]], w: 0.7, pot: 4 },
};

/**
 * Play-offs that decide promotion and relegation. A16 is 16th in the upper division, B3 third in the lower one,
 * W1.0 the winner of the first tie of step 1, Hi1 / Lo1 the better or worse placed winner of step 1.
 * In a two-legged tie the first named is at home in the second leg. rank: a tie that stays level goes to the better placed club.
 */
export const PLAYOFFS = {
  eng2: { name: 'Championship play-offs', steps: [{ n: 'Eliminators', t: [['B5', 'B8'], ['B6', 'B7']] }, { n: 'Semi-finals', t: [['B3', 'Lo1'], ['B4', 'Hi1']], legs: 2 }, { n: 'Final', t: [['W2.0', 'W2.1']], neutral: true }] },
  eng3: { name: 'League One play-offs', steps: [{ n: 'Semi-finals', t: [['B3', 'B6'], ['B4', 'B5']], legs: 2 }, { n: 'Final', t: [['W1.0', 'W1.1']], neutral: true }] },
  esp2: { name: 'Segunda División play-offs', rank: true, steps: [{ n: 'Semi-finals', t: [['B3', 'B6'], ['B4', 'B5']], legs: 2 }, { n: 'Final', t: [['Hi1', 'Lo1']], legs: 2 }] },
  ita2: { name: 'Serie B play-offs', rank: true, steps: [{ n: 'Preliminary round', t: [['B5', 'B8'], ['B6', 'B7']] }, { n: 'Semi-finals', t: [['B3', 'Lo1'], ['B4', 'Hi1']], legs: 2 }, { n: 'Final', t: [['Hi2', 'Lo2']], legs: 2 }] },
  ger2: { name: 'Relegation play-off', steps: [{ n: 'Play-off', t: [['B3', 'A16']], legs: 2 }] },
  por2: { name: 'Relegation play-off', steps: [{ n: 'Play-off', t: [['B3', 'A16']], legs: 2 }] },
  fra2: { name: 'Ligue 2 play-offs', steps: [{ n: 'First round', t: [['B4', 'B5']] }, { n: 'Second round', t: [['B3', 'W1.0']] }, { n: 'Final', t: [['A16', 'W2.0']], legs: 2 }] },
  ned2: { name: 'Eredivisie play-offs', steps: [{ n: 'First round', t: [['B3', 'B6'], ['B4', 'B5']], legs: 2 }, { n: 'Second round', t: [['Hi1', 'Lo1']], legs: 2 }, { n: 'Final', t: [['A16', 'W2.0']], legs: 2 }] },
  ned1: { name: 'Conference League play-offs', steps: [{ n: 'Semi-finals', t: [['B5', 'B8'], ['B6', 'B7']] }, { n: 'Final', t: [['Hi1', 'Lo1']] }] },
  sco2: { name: 'Premiership play-offs', steps: [{ n: 'Quarter-final', t: [['B3', 'B4']], legs: 2 }, { n: 'Semi-final', t: [['B2', 'W1.0']], legs: 2 }, { n: 'Final', t: [['A11', 'W2.0']], legs: 2 }] },
  ksa2: { name: 'First Division play-offs', steps: [{ n: 'Semi-finals', t: [['B3', 'B6'], ['B4', 'B5']] }, { n: 'Final', t: [['Hi1', 'Lo1']] }] },
};

/** European places by country: from the league, for the cup winner, and for the league cup winner. */
export const EURO = {
  ENG: { ucl: 4, uel: 1, uecl: 0, cup: 'uel', lcup: 'uecl' }, ESP: { ucl: 4, uel: 1, uecl: 1, cup: 'uel' }, ITA: { ucl: 4, uel: 1, uecl: 1, cup: 'uel' }, GER: { ucl: 4, uel: 1, uecl: 1, cup: 'uel' },
  FRA: { ucl: 4, uel: 1, uecl: 1, cup: 'uel' }, NED: { ucl: 2, uel: 1, uecl: 1, cup: 'uel' }, POR: { ucl: 2, uel: 1, uecl: 1, cup: 'uel' }, SCO: { ucl: 1, uel: 1, uecl: 1, cup: 'uel' },
};
export const CONT = {
  ucl: { name: 'Champions League', full: 'UEFA Champions League', games: 8, mid: 2, w: 1.15, rep: 98, start: 18.6, win: 2.1, draw: 0.7, top: 11, r16: 11, qf: 12.5, sf: 15, f: 18.5, champ: 6.5 },
  uel: { name: 'Europa League', full: 'UEFA Europa League', games: 8, mid: 4, w: 0.95, rep: 84, start: 4.3, win: 0.45, draw: 0.15, top: 0.6, r16: 1.75, qf: 2.5, sf: 4.2, f: 7, champ: 6 },
  uecl: { name: 'Conference League', full: 'UEFA Conference League', games: 6, mid: 4, w: 0.85, rep: 72, start: 3.2, win: 0.4, draw: 0.13, top: 0.4, r16: 0.8, qf: 1.3, sf: 2.5, f: 4, champ: 3 },
};

// ---------------------------------------------------------------- national teams
export const INTL = {
  wc: { name: 'World Cup', full: 'FIFA World Cup', teams: 48, groups: 12, best: 8, third: true, from: [6, 11], first: 2026, every: 4, hosts: { 2026: ['USA', 'MEX', 'CAN'], 2030: ['ESP', 'POR', 'MAR'], 2034: ['KSA'] },
    r1: [['2A', '2B'], ['1E', '3ABCDF'], ['1F', '2C'], ['1C', '2F'], ['1I', '3CDFGH'], ['2E', '2I'], ['1A', '3CEFHI'], ['1L', '3EHIJK'], ['1D', '3BEFIJ'], ['1G', '3AEHIJ'], ['2K', '2L'], ['1H', '2J'], ['1B', '3EFGIJ'], ['1J', '2H'], ['1K', '3DEIJL'], ['2D', '2G']],
    next: [[1, 4], [0, 2], [3, 5], [6, 7], [10, 11], [8, 9], [13, 15], [12, 14], [16, 17], [20, 21], [18, 19], [22, 23], [24, 25], [26, 27], [28, 29]], names: ['Round of 32', 'Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'] },
  euro: { name: 'European Championship', full: 'UEFA European Championship', teams: 24, groups: 6, best: 4, from: [6, 9], first: 2028, every: 4, conf: 'UEFA', hosts: { 2028: ['ENG', 'SCO', 'WAL', 'IRL'] },
    r1: [['1B', '3ADEF'], ['1A', '2C'], ['1F', '3ABC'], ['2D', '2E'], ['1E', '3ABCD'], ['1D', '2F'], ['1C', '3DEF'], ['2A', '2B']],
    next: [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]], names: ['Round of 16', 'Quarter-finals', 'Semi-finals', 'Final'] },
  copa: { name: 'Copa América', full: 'CONMEBOL Copa América', teams: 16, groups: 4, best: 0, third: true, from: [6, 14], first: 2028, every: 4, conf: 'CONMEBOL', guests: 'CONCACAF', hosts: {}, pensEarly: true,
    r1: [['1A', '2B'], ['1B', '2A'], ['1C', '2D'], ['1D', '2C']], next: [[0, 1], [2, 3], [4, 5]], names: ['Quarter-finals', 'Semi-finals', 'Final'] },
};

export const KO_NAMES = { 64: 'Round of 64', 32: 'Round of 32', 16: 'Round of 16', 8: 'Quarter-finals', 4: 'Semi-finals', 2: 'Final' };
/** What a finishing position means, for colouring a table: [{ from, to, kind, text }]. */
export function zones(id, n, { extra = 0, below = true } = {}) {
  const L = LEAGUES[id], E = L?.tier === 1 ? EURO[L.nat] : null, z = []; if (!L) return z; let p = 1;
  if (E) { const u = E.ucl + extra; z.push({ from: 1, to: u, kind: 'ucl', text: 'Champions League' }); p = u + 1; const e = E.uel; z.push({ from: p, to: p + e - 1, kind: 'uel', text: 'Europa League' }); p += e; if (L.euroPo) z.push({ from: L.euroPo[0], to: L.euroPo[1], kind: 'uecl', text: 'Conference League play-offs' }); else if (E.uecl) z.push({ from: p, to: p + E.uecl - 1, kind: 'uecl', text: 'Conference League' }); }
  if (L.up) z.push({ from: 1, to: L.up, kind: 'up', text: 'Promotion' }); if (L.po && PLAYOFFS[id]) z.push({ from: L.po[0], to: L.po[1], kind: 'po', text: 'Play-offs' });
  if (below && L.down) z.push({ from: n - L.down + 1, to: n, kind: 'down', text: 'Relegation' }); if (below && L.duel) z.push({ from: L.duel, to: L.duel, kind: 'duel', text: 'Relegation play-off' });
  return z;
}
