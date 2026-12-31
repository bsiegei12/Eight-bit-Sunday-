"""ratings_model.py - how this game estimates a player's level from public facts.

The scale is 1-99 and the same for every league. A rating starts from the strength of the club (from results) and the level of its
league, then moves with how much the player plays, what they produce for their position, how strong their national team is and how
much it uses them, and how old they are. Every number here is an estimate made for this game, not a measurement.
"""
import datetime as dt, hashlib, math
# Average first-team level of each division on the 1-99 scale. Set by hand from results in European competition.
LEVEL = dict(eng1=79.5, eng2=70.5, eng3=64.5, esp1=77, esp2=68, ger1=76.5, ger2=68, ita1=76.5, ita2=67.5, fra1=74.5, fra2=66, ned1=71.5, ned2=62, por1=71, por2=63, sco1=67.5, sco2=60.5, bra1=73.5, bra2=66, usa1=69, mex1=70.5, ksa1=71, ksa2=61)
TODAY = dt.date(2026, 7, 1)
def rnd(s, n=1000): return int(hashlib.md5(s.encode()).hexdigest()[:8], 16) % n / n
def age(p):
    if not p.get('dob'): return 25
    d = dt.date.fromisoformat(p['dob']); return (TODAY - d).days / 365.25
LINE = {'GK': 'GK', 'DF': 'CB', 'MF': 'CM', 'FW': 'ST'}
# Goals and assists per 90 that are normal for the position in a top division.
NORM = dict(ST=0.55, LW=0.42, RW=0.42, CAM=0.38, LM=0.28, RM=0.28, CM=0.18, CDM=0.09, LB=0.12, RB=0.12, CB=0.05, GK=0)

def rate(people, clubs, nations):
    for p in people.values():
        a = age(p); p['age'] = a; p.setdefault('pos', guess(p)); c = clubs.get(p.get('club') or ''); n = nations[p['nat']]; nat = n['str']; wc = p.get('wc'); level = None
        if c and 'str' in c: base = c['str'] - 0.5
        else: base = 62 + (nat - 62) * 0.35 if p.get('clubname') else 60
        share = p.get('share')                                                     # part of last season's league minutes, when known
        if share is not None: v = base + (-7 + 9.5 * min(1, share * 1.15) ** 0.7)
        else: v = base - 0.5
        if wc is not None or p.get('wcnum'):                                       # picked for the World Cup: judged against the national team too
            m = (wc[2] if wc else 0); use = min(1, m / 270); target = nat - 3.5 + use * 4.5; w = 0.42 if c else 0.72; v = v * (1 - w) + target * w + (1.0 if c and nat > 76 else 0)
        g = p.get('ga90'); norm = NORM[p['pos']]
        if g is not None and p['pos'] != 'GK': v += max(-2.5, min(7.5, (g * p.get('gfac', 1) - norm) * (9 if p['pos'] in ('ST', 'LW', 'RW', 'CAM') else 7))) * min(1, (p.get('mins90') or 0) / 18)
        elif p.get('intg') and p['pos'] in ('ST', 'LW', 'RW', 'CAM', 'CM'): v += min(4.5, p['intg'] * 0.2 + p.get('inta', 0) * 0.12)
        v += p.get('adj', 0)
        if a < 20.5 and share is None: v -= (20.5 - a) * 1.2
        if a > 33.5: v -= (a - 33.5) * 0.7
        p['ovr'] = max(45, min(94, v)); p['pot'] = promise(p['ovr'], a, p['pos'], rnd(p['id'] + 'pot'))

def promise(o, a, pos, u):
    """What a player can still become. The nearer to the top, the less room is left. Same rule as promise() in js/data/people.js."""
    return max(o, min(95, o + max(0, (30 if pos == 'GK' else 27.5) - a) * max(0.12, min(1.25, (96 - o) / 22)) * (0.6 + 0.75 * u)))

def guess(p):
    """A finer position from a broad one and the shirt number, used only when no source gives it (marked as estimated)."""
    k, n, r = p.get('wcpos', 'MF'), p.get('wcnum', 0), rnd(p['id'] + 'pos'); p['est'] = p.get('est', 0) | 1
    if k == 'GK': p['est'] &= ~1; return 'GK'
    if k == 'DF': return 'RB' if n in (2, 22) else 'LB' if n == 3 else 'CB' if n in (4, 5, 6, 15) else ('RB' if r < 0.2 else 'LB' if r < 0.4 else 'CB')
    if k == 'MF': return 'CDM' if n in (4, 5, 6) else 'CAM' if n == 10 else 'CM' if n == 8 else ('CDM' if r < 0.3 else 'CM' if r < 0.75 else 'CAM')
    return 'ST' if n == 9 else 'RW' if n == 7 else 'LW' if n == 11 else ('ST' if r < 0.45 else 'LW' if r < 0.72 else 'RW')

def row(p, day):
    """[id, first, last, nation, pos, alt, foot, height, dob, number, ovr, pot, caps, goals, joined club, contract end, est bits, known, history, look, loan, club name]"""
    parts = p['name'].split(' '); first, last = (' '.join(parts[:-1]), parts[-1]) if len(parts) > 1 else ('', p['name'])
    if p.get('last'): last = p['last']; first = p['name'][:-len(last)].strip() if p['name'].endswith(last) else first
    est = p.get('est', 0) | (0 if p.get('foot') else 2) | (0 if p.get('height') else 4)
    r = [p['id'], first, last, p['nat'], p['pos'], '/'.join(p.get('alt', [])), p.get('foot', ''), p.get('height', 0), day(p['dob']) if p.get('dob') else 0, p.get('number') or p.get('wcnum') or 0, round(p['ovr'], 1), round(p['pot'], 1), p.get('caps', 0), p.get('igoals', 0), p.get('joined', 0), p.get('until', 0), est, p.get('known', 0), p.get('hist', 0), p.get('look', 0), p.get('loan', 0), '' if p.get('club') else p.get('clubname', '')]
    while r and r[-1] in (0, '', None): r.pop()
    return r
