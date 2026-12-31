#!/usr/bin/env python3
"""build_data.py - turns public data into the game's database (js/data/real/*.json).

  python3 -I build_data.py --openfootball DIR --internationals DIR [--wiki DIR] --out ../js/data/real

  --openfootball   folder holding clones of github.com/openfootball/{football.json,worldcup.json} (public domain, CC0)
  --internationals clone of github.com/martj42/international_results (public domain, CC0)
  --wiki           cache written by fetch_wiki.py (Wikipedia text, CC BY-SA 4.0, and Wikidata, CC0)

Facts (names, clubs, birth dates, numbers, fixtures, results, goals) come from the sources. Overall ratings and attributes are
this game's own estimates, worked out in ratings_model.py from those facts. Nothing is taken from another football game.
"""
import argparse, csv, datetime as dt, json, os, re, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from names_util import fold, slug, key, table, Clubs
import ratings_model as rm

ap = argparse.ArgumentParser(); [ap.add_argument('--' + a, default='') for a in ('openfootball', 'internationals', 'wiki', 'out')]; A = ap.parse_args()
HERE = os.path.dirname(os.path.abspath(__file__)); EPOCH = dt.date(1970, 1, 1); day = lambda s: (dt.date.fromisoformat(s) - EPOCH).days
load = lambda *p: json.load(open(os.path.join(*p), encoding='utf8'))
def ft_of(m):
    s = m.get('score'); s = s.get('ft') if isinstance(s, dict) else s
    return s if s and len(s) == 2 and all(isinstance(v, int) for v in s) else None
OF = lambda f: os.path.join(A.openfootball, 'football.json', f + '.json')

# ---- tables written by hand
clubs, order = {}, collections.defaultdict(list)
for f in ('clubs.txt', 'clubs2.txt'):
    if not os.path.exists(os.path.join(HERE, 'data', f)): continue
    for sec, c in table(os.path.join(HERE, 'data', f)):
        cid, name, short, code, home, away, style = c[:7]; alias = [x.strip() for x in c[7].split(';')] if len(c) > 7 else []
        clubs[cid] = dict(id=cid, name=name, short=short, code=code, home=home, away=away, style=style, nat={'EUR': c[8] if len(c) > 8 else ''}.get(sec[:3].upper(), sec[:3].upper()), sec=sec, alias=alias); order[sec].append(cid)
find = Clubs([(c['id'], c['nat'], [c['name'], c['short']] + c['alias']) for c in clubs.values()])
nations = {c[0]: dict(code=c[0], name=c[1], conf=c[2], home=c[3], away=c[4], pool=c[5], alias=[x for x in c[6].split(';') if x]) for _, c in table(os.path.join(HERE, 'data', 'nations.txt'))}
natname = {fold(n): v['code'] for v in nations.values() for n in [v['name'], v['code'], *v['alias']]}

# ---- national teams: Elo from every international since 1872
elo = collections.defaultdict(lambda: 1500.0); last_int = ''; former = {}
if A.internationals:
    W = {'FIFA World Cup': 60, 'UEFA Euro': 50, 'Copa América': 50, 'African Cup of Nations': 50, 'AFC Asian Cup': 50, 'Gold Cup': 45, 'UEFA Nations League': 40, 'Friendly': 20}
    for r in csv.DictReader(open(os.path.join(A.internationals, 'results.csv'), encoding='utf8')):
        if r['home_score'] in ('NA', ''): continue
        h, a, x, y = r['home_team'], r['away_team'], int(r['home_score']), int(r['away_score']); k = W.get(r['tournament'], 40 if 'qualification' in r['tournament'] else 30); d = elo[h] - elo[a] + (0 if r['neutral'] == 'TRUE' else 100)
        e = 1 / (1 + 10 ** (-d / 400)); g = abs(x - y); m = 1 if g < 2 else 1.5 if g == 2 else (11 + g) / 8; s = 1 if x > y else 0 if x < y else 0.5; q = k * m * (s - e); elo[h] += q; elo[a] -= q; last_int = r['date']
def nat_elo(c): n = nations[c]; return max([elo.get(x, 0) for x in [n['name'], *n['alias']]] or [0]) or 1200
for c, n in nations.items(): n['elo'] = round(nat_elo(c)); n['str'] = round(min(89, max(48, 65 + (n['elo'] - 1500) * 0.0345)), 1)

# ---- leagues, fixtures and club strength
LEAGUES = {'eng1': '2026-27/en.1', 'eng2': '2026-27/en.2', 'esp1': '2026-27/es.1', 'ger1': '2026-27/de.1', 'ita1': '2026-27/it.1', 'fra1': '2026-27/fr.1', 'ned1': '2026-27/nl.1', 'por1': '2026-27/pt.1', 'bra1': '2026/br.1'}
LEVEL = rm.LEVEL; members, fixtures, played_to = {}, {}, {}
for lg, f in LEAGUES.items():
    ids, rows, last = [], [], ''
    for m in load(OF(f))['matches']:
        h, a = (find.find(m[t], lg[:3].upper()) for t in ('team1', 'team2')); assert h and a, (lg, m['team1'], m['team2'])
        for t in (h, a):
            if t not in ids: ids.append(t)
        r = int(re.sub(r'\D', '', m['round']) or 0); ft = ft_of(m); rows.append([r, day(m['date']), h, a] + (ft if ft else [])); last = max(last, m['date']) if ft else last
    members[lg] = sorted(ids, key=lambda i: fold(clubs[i]['name'])); ix = {c: i for i, c in enumerate(members[lg])}; fixtures[lg] = [[r[0], r[1], ix[r[2]], ix[r[3]], *r[4:]] for r in sorted(rows, key=lambda r: (r[1], r[0]))]; played_to[lg] = last
members.setdefault('sco1', order['sco1'])                                        # 2026/27: St Johnstone up, Livingston down (SPFL)
cel = collections.defaultdict(lambda: None); hist = collections.defaultdict(list); base = {'1': 1650, '2': 1480, '3': 1360, '4': 1270}
CC = {'en': 'ENG', 'es': 'ESP', 'de': 'GER', 'it': 'ITA', 'fr': 'FRA', 'nl': 'NED', 'pt': 'POR', 'br': 'BRA', 'sco': 'SCO'}; root = os.path.join(A.openfootball, 'football.json')
allm = []
for s in sorted(os.listdir(root)):
    if not re.fullmatch(r'20\d\d(-\d\d)?', s) or s < '2017': continue
    for f in sorted(os.listdir(os.path.join(root, s))):
        m = re.fullmatch(r'(en|es|de|it|fr|nl|pt|br|sco)\.(\d)\.json', f)
        if m: allm += [(x['date'], CC[m[1]], m[2], x['team1'], x['team2'], *ft_of(x)) for x in load(root, s, f)['matches'] if ft_of(x) and x.get('date')]
for d, cc, tier, t1, t2, x, y in sorted(allm):
    k1, k2 = ((find.find(t, cc) or cc + ':' + key(t)) for t in (t1, t2))
    for k in (k1, k2):
        if cel[k] is None: cel[k] = base.get(tier, 1250)
    e = 1 / (1 + 10 ** (-(cel[k1] - cel[k2] + 55) / 400)); g = abs(x - y); q = 22 * (1 if g < 2 else 1.4 if g == 2 else (11 + g) / 8) * ((1 if x > y else 0 if x < y else 0.5) - e); cel[k1] += q; cel[k2] -= q
    if d > '2023': hist[k1].append(cel[k1]); hist[k2].append(cel[k2])
for lg, ids in members.items():
    v = {c: cel[c] for c in ids if cel[c]}; mean = sum(v.values()) / max(1, len(v)) if v else 0
    for c in ids:
        clubs[c]['league'] = lg; clubs[c]['str'] = round(LEVEL[lg] + max(-6, min(9, ((v.get(c, mean) - mean) * 0.027) if v else 0)), 1); past = hist.get(c); clubs[c]['long'] = round(LEVEL[lg] + ((sum(past) / len(past) - mean) * 0.027 if past else 0), 1)

# ---- World Cup 2026: squads, groups, results, what each player did
WC = os.path.join(A.openfootball, 'worldcup.json', '2026'); people, wc = {}, dict(groups=[], matches=[], squads={}, stats={})
def person(name, dob, nat):
    pid = slug(name) + '-' + (dob[2:4] if dob else 'x')
    while pid in people and (people[pid]['dob'] != dob or people[pid]['nat'] != nat): pid += 'b'
    return people.setdefault(pid, dict(id=pid, name=name, dob=dob, nat=nat, src=set()))
squads = load(WC, 'worldcup.squads.json'); full = load(WC, 'worldcup-full.json')['matches']; byname = {}
for t in squads:
    c = natname[fold(t['name'])]; rows = []
    for p in t['players']:
        q = person(p['name'].strip(), p['date_of_birth'], c); q['wcpos'] = p['pos']; q['wcnum'] = p['number']; q['src'].add('worldcup'); cl = p['club']; q['clubname'] = cl['name']; q['clubnat'] = cl['country']
        q['club'] = find.find(cl['name'], {'WAL': 'ENG', 'CAN': 'USA'}.get(cl['country'], cl['country'])) if any(k[1] == {'WAL': 'ENG', 'CAN': 'USA'}.get(cl['country'], cl['country']) for v in find.exact.values() for k in v) else None; rows.append([q['id'], p['number'], p['pos']])
        byname[(c, fold(p['name']))] = q['id']
    wc['squads'][c] = rows
def who(nat, name):
    f = fold(name); hit = byname.get((nat, f))
    if hit: return hit
    w = set(re.sub(r'[^a-z ]', ' ', f).split()); best = [(len(w & set(re.sub(r'[^a-z ]', ' ', n).split())) / max(1, len(w)), i) for (c, n), i in byname.items() if c == nat]; best.sort(reverse=True); return best[0][1] if best and best[0][0] >= 0.5 and (len(best) < 2 or best[0][0] > best[1][0]) else None
G = collections.defaultdict(list); missing = 0; mins = lambda s: int(re.match(r'\d+', s)[0]); st = collections.defaultdict(lambda: [0] * 7)
for m in full:
    h, a = natname[fold(m['team1'])], natname[fold(m['team2'])]; sc = m['score']; g = re.search(r'Group ([A-L])', m['round'])
    if g:
        for t in (h, a):
            if t not in G[g[1]]: G[g[1]].append(t)
    wc['matches'].append([g[1] if g else m['round'].split(', ')[-1], day(m['date']), h, a, (sc.get('et') or sc['ft']), 1 if sc.get('et') else 0, sc.get('p') or 0]); length = 120 if sc.get('et') else 90
    for side, nat in ((0, h), (1, a)):
        L = (m.get('lineup') or [{}, {}])[side]; out = {fold(s['off']): mins(s['minute']) for s in L.get('subs', [])}; off = {fold(b['name']): mins(b['minute']) for b in (m.get('bookings') or [[], []])[side] if b['type'] != 'Y'}
        for p in L.get('starter', []):
            i = who(nat, p['name']); missing += not i
            if i: s = st[i]; s[0] += 1; s[1] += 1; s[2] += min(out.get(fold(p['name']), length), off.get(fold(p['name']), length))
        for x in L.get('subs', []):
            i = who(nat, x['on']); missing += not i
            if i: s = st[i]; s[0] += 1; s[2] += max(1, length - mins(x['minute']))
        for b in (m.get('bookings') or [[], []])[side]:
            i = who(nat, b['name'])
            if i: st[i][5 if b['type'] == 'Y' else 6] += 1
        for x in m.get('goals1' if side == 0 else 'goals2', []):
            i = who(nat, x['name'])
            if i and not x.get('owngoal') and not x.get('og'): st[i][3] += 1
wc['groups'] = [G[k] for k in sorted(G)]; wc['stats'] = {k: v for k, v in st.items()}

# ---- goals for the national team since 2022
ig = collections.Counter(); ia = collections.Counter()
if A.internationals:
    idx = {(p['nat'], fold(p['name'])): i for i, p in people.items()}
    for r in csv.DictReader(open(os.path.join(A.internationals, 'goalscorers.csv'), encoding='utf8')):
        if r['date'] < '2023-07' or r['own_goal'] == 'TRUE': continue
        c = natname.get(fold(r['team'])); i = idx.get((c, fold(r['scorer'])))
        if i: ig[i] += 0.6 if r['penalty'] == 'TRUE' else 1
        i = idx.get((c, fold(r.get('assist') or '')));
        if i: ia[i] += 1

wiki = None
if A.wiki and os.path.exists(os.path.join(A.wiki, 'squads.json')):
    import merge_wiki; wiki = merge_wiki.merge(A.wiki, dict(clubs=clubs, order=order, members=members, fixtures=fixtures, nations=nations, natname=natname, find=find, people=people, person=person, wc=wc, LEVEL=LEVEL, played_to=played_to, day=day))

# ---- ratings
for i, p in people.items():
    s = wc['stats'].get(i); p['wc'] = s; p['intg'] = ig[i]; p['inta'] = ia[i]
rm.rate(people, clubs, nations)

# ---- write
def kit(s): return s
os.makedirs(A.out, exist_ok=True); today = dt.date.today().isoformat(); src = [
    dict(id='openfootball', name='openfootball', url='https://github.com/openfootball', licence='CC0 1.0 (public domain)', covers='League fixtures and results, World Cup 2026 squads, line-ups and results', date=max(played_to.values())),
    dict(id='internationals', name='International football results from 1872', url='https://github.com/martj42/international_results', licence='CC0 1.0 (public domain)', covers='National team results and scorers', date=last_int)]
if wiki: src += wiki['sources']
FULL = {lg: 'real' for lg in members}; world = dict(built=today, season='2026/27', sources=src, nations=[[n['code'], n['name'], n['conf'], n['home'], n['away'], n['pool'], n['str']] for n in nations.values()],
    leagues=[dict(id=lg, clubs=ids, asOf=played_to.get(lg, ''), squads=(wiki or {}).get('squads', {}).get(lg, 'partial')) for lg, ids in members.items()],
    clubs=[[c['id'], c['name'], c['short'], c['code'], c['nat'], c.get('league', ''), c.get('city', ''), c.get('stadium', ''), c.get('capacity', 0), c.get('founded', 0), c['str'], c.get('long', c['str']), c['home'], c['away'], c['style'], c.get('formation', ''), c.get('extra', 0)] for c in clubs.values() if 'str' in c],
    pools={c[0]: [c[1].split(), c[2].split()] for _, c in table(os.path.join(HERE, 'data', 'names.txt'))}, euro=(wiki or {}).get('euro', {}), note=(wiki or {}).get('note', ''))
rows = collections.defaultdict(list)
for p in people.values(): rows[p.get('club') or 'x'].append(rm.row(p, day))
for r in rows.values(): r.sort(key=lambda r: -r[10])
dump = lambda n, o: open(os.path.join(A.out, n), 'w', encoding='utf8').write(json.dumps(o, ensure_ascii=False, separators=(',', ':')))
dump('world.json', world); dump('players.json', rows); dump('fixtures.json', fixtures); dump('worldcup.json', wc)
if A.internationals and last_int: pass
print('clubs', len(world['clubs']), 'players', len(people), 'unmatched line-up names', missing, 'files', {f: os.path.getsize(os.path.join(A.out, f)) // 1024 for f in os.listdir(A.out)}, 'KB')
top = sorted(people.values(), key=lambda p: -p['ovr'])[:40]; print(', '.join(f"{p['name']} {p['ovr']:.0f}" for p in top)); print('nations', ', '.join(f"{n['code']} {n['str']}" for n in sorted(nations.values(), key=lambda n: -n['str'])[:30])); print('clubs', ', '.join(f"{c['short']} {c['str']}" for c in sorted((c for c in clubs.values() if 'str' in c), key=lambda c: -c['str'])[:50]))
