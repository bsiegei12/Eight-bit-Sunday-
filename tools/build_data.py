#!/usr/bin/env python3
"""Build data/league.json from the public nflverse CSVs (see fetch_data.sh).

Usage: python3 tools/build_data.py RAW_DIR OUT_JSON

Every player on a 2026 active roster gets:
  * real bio data (age, height, weight, college, experience, draft slot)
  * real combine measurables when they exist (40, bench, vertical, cone...)
  * real regular-season stats for 2025 and 2026-to-date
  * 0-99 ratings DERIVED from those numbers (the formulas are below, so the
    ratings are an estimate, not an official grade).
"""
import csv, json, os, sys, datetime, statistics, collections

RAW, OUT = sys.argv[1], sys.argv[2]
SEASON = 2026
W25 = 0.6          # weight of last season's production vs. this season's


def rows(name):
    with open(os.path.join(RAW, name), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def num(x, d=0.0):
    try:
        return float(x) if x not in ("", "NA", None) else d
    except ValueError:
        return d


def clamp(v, lo=25, hi=99):
    return max(lo, min(hi, v))


def m(v, a, b, lo=40, hi=99):
    """Linear map: a -> lo, b -> hi (clamped)."""
    if b == a:
        return lo
    return clamp(lo + (v - a) * (hi - lo) / (b - a))


def shrink(val, prior, n, k):
    return (val * n + prior * k) / (n + k) if n + k > 0 else prior


def avg(*xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


# ---------------------------------------------------------------- inputs
roster = [r for r in rows(f"roster_{SEASON}.csv") if r["status"] == "ACT"]
teams_raw = {t["team_abbr"]: t for t in rows("teams.csv")}
combine = {c["pfr_id"]: c for c in rows("combine.csv") if c["pfr_id"]}
stats = {
    SEASON: {s["player_id"]: s for s in rows(f"stats_player_reg_{SEASON}.csv")},
    SEASON - 1: {s["player_id"]: s for s in rows(f"stats_player_reg_{SEASON-1}.csv")},
}


def snap_shares(season):
    """pfr_id -> (offense share, defense share, special-teams share) of team games."""
    sc = rows(f"snap_counts_{season}.csv")
    team_games = collections.defaultdict(set)
    acc = collections.defaultdict(lambda: [0.0, 0.0, 0.0])
    team_of = {}
    for r in sc:
        if r["game_type"] != "REG":
            continue
        team_games[r["team"]].add(r["game_id"])
        a = acc[r["pfr_player_id"]]
        a[0] += num(r["offense_pct"]); a[1] += num(r["defense_pct"]); a[2] += num(r["st_pct"])
        team_of[r["pfr_player_id"]] = r["team"]
    out = {}
    for pid, (o, d, s) in acc.items():
        g = max(1, len(team_games[team_of[pid]]))
        out[pid] = (o / g, d / g, s / g)
    weeks = max((int(r["week"]) for r in sc if r["game_type"] == "REG"), default=0)
    return out, weeks


snaps26, WEEKS_PLAYED = snap_shares(SEASON)
snaps25, _ = snap_shares(SEASON - 1)

TODAY = datetime.date(2026, 12, 10)
POSMAP = {"QB": "QB", "RB": "RB", "FB": "RB", "WR": "WR", "TE": "TE",
          "T": "OL", "G": "OL", "C": "OL", "OL": "OL",
          "DE": "EDGE", "DT": "DT", "NT": "DT", "DL": "DT",
          "OLB": "LB", "ILB": "LB", "MLB": "LB", "LB": "LB",
          "CB": "CB", "FS": "S", "SS": "S", "S": "S", "DB": "S",
          "K": "K", "P": "P"}
OFF = {"QB", "RB", "WR", "TE", "OL"}


# ---------------------------------------------------------------- stats
STAT_KEYS = {
    # short key: nflverse column
    "g": "games", "cmp": "completions", "att": "attempts", "pyd": "passing_yards",
    "ptd": "passing_tds", "int": "passing_interceptions", "sk": "sacks_suffered",
    "car": "carries", "ryd": "rushing_yards", "rtd": "rushing_tds",
    "rec": "receptions", "tgt": "targets", "wyd": "receiving_yards", "wtd": "receiving_tds",
    "fum": "fumbles_lost_total",
    "solo": "def_tackles_solo", "ast": "def_tackle_assists", "tfl": "def_tackles_for_loss",
    "dsk": "def_sacks", "qbh": "def_qb_hits", "dint": "def_interceptions",
    "pd": "def_pass_defended", "ff": "def_fumbles_forced", "dtd": "def_tds",
    "fgm": "fg_made", "fga": "fg_att", "lng": "fg_long", "xpm": "pat_made", "xpa": "pat_att",
    "fg50": "fg_made_50_59", "fg60": "fg_made_60_",
    "pun": "pt_att", "puy": "pt_yards", "pi20": "pt_inside_20",
}


def season_line(pid, season):
    s = stats[season].get(pid)
    if not s:
        return None
    line = {}
    for k, col in STAT_KEYS.items():
        v = num(s.get(col))
        if v:
            line[k] = round(v, 1) if k in ("dsk",) else int(round(v))
    return line or None


def combined(l26, l25):
    """Blend this season and last season into one weighted bag of counts."""
    c = collections.defaultdict(float)
    for line, w in ((l26, 1.0), (l25, W25)):
        if line:
            for k, v in line.items():
                if k == "lng":
                    c[k] = max(c[k], v)
                else:
                    c[k] += v * w
    return c


# ---------------------------------------------------------------- physicals
def forty_from_weight(wt):
    return 4.40 + (wt - 185) * 0.0058


def physicals(r, cmb, age):
    wt = num(r["weight"], 230)
    forty = num(cmb.get("forty")) if cmb else 0
    spd = m(forty, 5.40, 4.24) if forty else m(forty_from_weight(wt), 5.40, 4.24) - 3
    spd -= max(0, age - 29) * 1.5
    bench = num(cmb.get("bench")) if cmb else 0
    str_w = m(wt, 175, 330, 42, 92)
    strn = 0.55 * m(bench, 10, 38, 45, 99) + 0.45 * str_w if bench else str_w
    parts = []
    if cmb:
        if num(cmb.get("cone")):
            parts.append(m(num(cmb["cone"]), 7.9, 6.55))
        if num(cmb.get("shuttle")):
            parts.append(m(num(cmb["shuttle"]), 4.85, 3.95))
        if num(cmb.get("vertical")):
            parts.append(m(num(cmb["vertical"]), 25, 42))
    agi = sum(parts) / len(parts) if parts else clamp(spd - (wt - 200) * 0.08 - 2)
    return round(spd), round(strn), round(agi)


# ---------------------------------------------------------------- ratings
def rate(pos, c, share, pedigree, phys, wt, yrs):
    spd, strn, agi = phys
    pri = 46 + 30 * share + pedigree
    G = max(c["g"], 0.0)
    R = {}
    if pos == "QB":
        att = c["att"]
        if att > 0:
            acc_r = m(c["cmp"] / att, 0.56, 0.71)
            arm_r = avg(m((c["pyd"] / max(1, c["cmp"])), 9.5, 12.8), m(c["pyd"] / att, 5.8, 8.6))
            dec_r = avg(m((c["ptd"] - 1.6 * c["int"]) / att, -0.03, 0.045), m(c["sk"] / (att + c["sk"]), 0.10, 0.04))
        else:
            acc_r = arm_r = dec_r = pri
        R["ACC"] = shrink(acc_r, pri, att, 180)
        R["ARM"] = shrink(arm_r, pri + 2, att, 180)
        R["VIS"] = shrink(dec_r, pri - 2, att, 220)
        R["MOB"] = avg(spd, m(c["ryd"] / max(G, 1), 0, 40)) if G else spd
        ovr = 0.30 * R["ACC"] + 0.22 * R["ARM"] + 0.34 * R["VIS"] + 0.14 * R["MOB"]
        ovr = shrink(ovr, pri, att, 120)
    elif pos == "RB":
        car, tgt = c["car"], c["tgt"]
        ypc = c["ryd"] / car if car else 0
        R["BTK"] = 0.75 * shrink(m(ypc, 3.5, 5.6), pri, car, 80) + 0.25 * strn
        R["HND"] = shrink(m(c["rec"] / tgt, 0.62, 0.88) if tgt else 60, 60, tgt, 25)
        R["PRD"] = shrink(m((c["ryd"] + c["wyd"]) / G, 12, 115) if G else pri, pri, G, 4)
        ovr = 0.22 * spd + 0.24 * R["BTK"] + 0.12 * agi + 0.10 * R["HND"] + 0.32 * R["PRD"]
    elif pos in ("WR", "TE"):
        tgt = c["tgt"]
        te = pos == "TE"
        cr = c["rec"] / tgt if tgt else 0
        ypt = c["wyd"] / tgt if tgt else 0
        R["HND"] = shrink(m(cr, 0.62 if te else 0.55, 0.82 if te else 0.78) if tgt else pri, pri - 2, tgt, 35)
        R["RTE"] = shrink(m(ypt, 5.5 if te else 6.0, 10.0 if te else 11.0) if tgt else pri, pri, tgt, 35)
        R["PRD"] = shrink(m(c["wyd"] / G, 5 if te else 10, 80 if te else 100) if G else pri, pri, G, 4)
        if te:
            R["BLK"] = 0.45 * strn + 0.55 * pri
            ovr = 0.12 * spd + 0.16 * R["HND"] + 0.16 * R["RTE"] + 0.30 * R["PRD"] + 0.26 * R["BLK"]
        else:
            ovr = 0.22 * spd + 0.18 * R["HND"] + 0.22 * R["RTE"] + 0.30 * R["PRD"] + 0.08 * agi
    elif pos == "OL":
        exp_adj = -3 if yrs == 0 else -1 if yrs == 1 else 2 if yrs <= 9 else 0
        R["BLK"] = clamp(48 + 38 * share + pedigree * 1.3 + (strn - 60) * 0.15 + exp_adj)
        ovr = 0.85 * R["BLK"] + 0.15 * strn
    elif pos in ("EDGE", "DT", "LB", "CB", "S"):
        tk = (c["solo"] + 0.5 * c["ast"] + 1.5 * c["tfl"]) / G if G else 0
        pr = (c["dsk"] + 0.35 * c["qbh"]) / G if G else 0
        cv = (2 * c["dint"] + c["pd"]) / G if G else 0
        tk_rng = {"EDGE": (0.5, 5.0), "DT": (0.5, 4.5), "LB": (1.0, 9.0), "CB": (0.8, 5.0), "S": (1.0, 6.5)}[pos]
        R["TKL"] = shrink(m(tk, *tk_rng), pri, G, 6)
        R["PRS"] = shrink(m(pr, 0.0, 1.10 if pos != "LB" else 0.6), pri - (0 if pos in ("EDGE", "DT") else 12), G, 6)
        R["COV"] = shrink(m(cv, 0.0, 0.55) if pos == "LB" else m(cv, 0.05, 1.05) if pos in ("CB", "S") else 40,
                          pri - (0 if pos in ("CB", "S", "LB") else 15), G, 6)
        if pos == "EDGE":
            ovr = 0.50 * R["PRS"] + 0.20 * R["TKL"] + 0.15 * spd + 0.15 * strn
        elif pos == "DT":
            ovr = 0.38 * R["PRS"] + 0.30 * R["TKL"] + 0.22 * strn + 0.10 * spd
        elif pos == "LB":
            ovr = 0.38 * R["TKL"] + 0.22 * R["COV"] + 0.15 * R["PRS"] + 0.25 * spd
        elif pos == "CB":
            ovr = 0.50 * R["COV"] + 0.12 * R["TKL"] + 0.30 * spd + 0.08 * agi
        else:
            ovr = 0.40 * R["COV"] + 0.28 * R["TKL"] + 0.24 * spd + 0.08 * agi
        ovr = 0.8 * ovr + 0.2 * pri
    elif pos == "K":
        fga = c["fga"]
        R["KAC"] = shrink(m(c["fgm"] / fga, 0.74, 0.95) if fga else 65, 65, fga, 12)
        made50 = c["fg50"] + c["fg60"]
        R["KPW"] = avg(m(c["lng"], 44, 62) if c["lng"] else 60, m(made50, 0, 8))
        ovr = 0.55 * R["KAC"] + 0.45 * R["KPW"]
    elif pos == "P":
        pa = c["pun"]
        R["KPW"] = shrink(m(c["puy"] / pa, 42, 51.5) if pa else 60, 60, pa, 15)
        R["KAC"] = shrink(m(c["pi20"] / pa, 0.25, 0.48) if pa else 60, 60, pa, 15)
        ovr = 0.6 * R["KPW"] + 0.4 * R["KAC"]
    else:
        ovr = pri
    return ovr, R


players, raw_ovr = [], collections.defaultdict(list)
for r in roster:
    pos = POSMAP.get(r["depth_chart_position"] or r["position"]) or POSMAP.get(r["position"])
    if not pos:
        continue  # long snappers
    wt = num(r["weight"], 230)
    if r["depth_chart_position"] == "OLB" and wt >= 245:
        pos = "EDGE"
    bd = r["birth_date"]
    age = None
    if bd:
        y, mo, d = map(int, bd.split("-"))
        age = TODAY.year - y - ((TODAY.month, TODAY.day) < (mo, d))
    cmb = combine.get(r["pfr_id"])
    yrs = int(num(r["years_exp"]))
    rnd = 0
    dn = int(num(r["draft_number"]))
    if dn:
        rnd = 1 if dn <= 32 else 2 if dn <= 64 else 3 if dn <= 100 else 4 if dn <= 140 else 5 if dn <= 180 else 6 if dn <= 220 else 7
    pedigree = {0: -1, 1: 6, 2: 4, 3: 2}.get(rnd, 0)
    s26, s25 = snaps26.get(r["pfr_id"]), snaps25.get(r["pfr_id"])
    idx = 0 if pos in OFF else 1
    if pos in ("K", "P"):
        idx = 2
    share26 = s26[idx] if s26 else 0
    share25 = s25[idx] if s25 else 0
    share = max(share26, 0.75 * share25)
    if pos in ("K", "P"):
        share = 0.6
    l26 = season_line(r["gsis_id"], SEASON)
    l25 = season_line(r["gsis_id"], SEASON - 1)
    c = combined(l26, l25)
    phys = physicals(r, cmb, age or 26)
    ovr, R = rate(pos, c, share, pedigree, phys, wt, yrs)
    p = {
        "id": r["gsis_id"], "n": r["full_name"], "fn": r["football_name"] or r["first_name"], "ln": r["last_name"],
        "t": r["team"], "pos": pos, "dpos": r["depth_chart_position"], "num": int(num(r["jersey_number"])),
        "age": age, "ht": int(num(r["height"])), "wt": int(wt), "col": r["college"].split(";")[0],
        "exp": yrs, "dr": [int(num(r["entry_year"])) or None, rnd, dn or None],
        "snp": round(share26, 2),
        "a": {"SPD": phys[0], "STR": phys[1], "AGI": phys[2], **{k: round(v) for k, v in R.items()}},
        "s26": l26, "s25": l25,
    }
    if cmb:
        cm = {k: num(cmb[k]) for k in ("forty", "bench", "vertical", "broad_jump", "cone", "shuttle") if num(cmb[k])}
        if cm:
            p["cmb"] = cm
    players.append(p)
    raw_ovr[pos].append(ovr)
    p["_raw"] = ovr

# Re-centre OVR per position so every position uses the same 0-99 scale:
# median -> 66, 98th percentile -> 96.
for pos, vals in raw_ovr.items():
    vals = sorted(vals)
    p50 = statistics.median(vals)
    p98 = vals[min(len(vals) - 1, int(len(vals) * 0.98))]
    span = max(1e-6, p98 - p50)
    for p in players:
        if p["pos"] == pos:
            p["ovr"] = int(clamp(round(66 + (p.pop("_raw") - p50) / span * 30), 40, 99))

# Re-centre the skill attributes the same way, per position, around a median that
# reflects the role (a median linebacker covers worse than a median corner).
ANCHOR = {
    ("QB", "ACC"): 68, ("QB", "ARM"): 70, ("QB", "VIS"): 66, ("QB", "MOB"): 62,
    ("RB", "BTK"): 68, ("RB", "HND"): 60, ("WR", "HND"): 68, ("WR", "RTE"): 68, ("TE", "HND"): 64,
    ("TE", "RTE"): 60, ("TE", "BLK"): 58, ("OL", "BLK"): 72,
    ("EDGE", "PRS"): 70, ("DT", "PRS"): 64, ("LB", "PRS"): 50, ("EDGE", "TKL"): 62, ("DT", "TKL"): 64,
    ("LB", "TKL"): 70, ("CB", "TKL"): 58, ("S", "TKL"): 66, ("LB", "COV"): 55, ("CB", "COV"): 66,
    ("S", "COV"): 62, ("EDGE", "COV"): 38, ("DT", "COV"): 32, ("K", "KAC"): 70, ("K", "KPW"): 70,
    ("P", "KAC"): 66, ("P", "KPW"): 70,
}
PHYS = {"SPD", "STR", "AGI"}
by_pos_attr = collections.defaultdict(list)
for p in players:
    for k, v in p["a"].items():
        if k not in PHYS:
            by_pos_attr[(p["pos"], k)].append(v)
for (pos, k), vals in by_pos_attr.items():
    vals = sorted(vals)
    p50 = statistics.median(vals)
    p98 = vals[min(len(vals) - 1, int(len(vals) * 0.98))]
    span = max(1e-6, p98 - p50)
    mid = ANCHOR.get((pos, k), 66)
    for p in players:
        if p["pos"] == pos and k in p["a"]:
            p["a"][k] = int(clamp(round(mid + (p["a"][k] - p50) / span * min(30, 98 - mid)), 25, 99))

# ---------------------------------------------------------------- teams + schedule
team_abbrs = sorted({p["t"] for p in players})
teams = []
for ab in team_abbrs:
    t = teams_raw[ab]
    teams.append({"ab": ab, "name": t["team_name"], "nick": t["team_nick"], "conf": t["team_conf"],
                  "div": t["team_division"], "c1": t["team_color"], "c2": t["team_color2"],
                  "c3": t["team_color3"]})

sched = []
for g in rows("games.csv"):
    if g["season"] == str(SEASON) and g["game_type"] == "REG":
        sched.append([int(g["week"]), g["away_team"], g["home_team"]])
sched.sort()

out = {
    "meta": {
        "season": SEASON, "thruWeek": WEEKS_PLAYED, "built": TODAY.isoformat(),
        "source": "nflverse (rosters, player stats, snap counts, combine, schedules)",
        "players": len(players),
    },
    "teams": teams, "schedule": sched, "players": players,
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
def write_lines(obj, f):
    """Valid JSON, one record per line, so the file diffs and reads easily."""
    d = lambda v: json.dumps(v, separators=(",", ":"), ensure_ascii=False)
    f.write('{"meta":' + d(obj["meta"]))
    for key in ("teams", "schedule", "players"):
        f.write(',\n"' + key + '":[\n' + ",\n".join(d(r) for r in obj[key]) + "\n]")
    f.write("}\n")

with open(OUT, "w", encoding="utf-8") as f:
    write_lines(out, f)
print(f"{len(players)} players, {len(teams)} teams, {len(sched)} games, thru week {WEEKS_PLAYED} -> {OUT} "
      f"({os.path.getsize(OUT)//1024} KB)")
