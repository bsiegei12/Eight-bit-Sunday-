#!/usr/bin/env python3
"""Builds soccer/assets/body.bin + body.json: the footballer every player model is made from.

Source: the MakeHuman base mesh, morph targets and skin weights, released under CC0 1.0 (public domain).
None of MakeHuman's program code is used. Run:  python3 -I build_body.py <makehuman>/makehuman/data ../assets <node_modules/meshoptimizer>
The output is committed, so this only has to run again when the model itself changes.
"""
import sys, os, json, math
import numpy as np

SRC, OUT, MESHOPT = sys.argv[1].rstrip('/') + '/', sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ''
NBODY = 13380

# ------------------------------------------------------------------ source data
def load_obj(path):
    V, VT, F, FT, G, g = [], [], [], [], [], None
    for l in open(path):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '): VT.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '): g = l.split()[1]
        elif l.startswith('f '):
            q = [p.split('/') for p in l.split()[1:]]; F.append([int(p[0]) - 1 for p in q]); FT.append([int(p[1]) - 1 for p in q]); G.append(g)
    return np.array(V), np.array(VT), F, FT, G
V0, VT, F, FT, G = load_obj(SRC + '3dobjs/base.obj')
_cache = {}
def target(name):
    if name not in _cache:
        I, D = [], []
        for l in open(SRC + 'targets/' + name + '.target', encoding='utf8'):
            if l[0] != '#' and l.strip(): a = l.split(); I.append(int(a[0])); D.append([float(x) for x in a[1:4]])
        _cache[name] = (np.array(I, int), np.array(D).reshape(-1, 3))
    return _cache[name]
def add(V, name, w=1.0):
    if w: i, d = target(name); V[i] += d * w
def human(muscle=.32, lean=.35, heavy=0., race=(.36, .34, .30), ideal=.35, extra=()):
    V = V0.copy()
    for n, w in zip(('caucasian', 'african', 'asian'), race): add(V, f'macrodetails/{n}-male-young', w)
    for m, mw in (('average', 1 - muscle), ('max', muscle)):
        for q, qw in (('average', 1 - lean - heavy), ('min', lean), ('max', heavy)):
            add(V, f'macrodetails/universal-male-young-{m}muscle-{q}weight', mw * qw)
            add(V, f'macrodetails/proportions/male-young-{m}muscle-{q}weight-idealproportions', mw * qw * ideal)
    for n, w in extra: add(V, n, w)
    return V
JV = {}
for f, g in zip(F, G):
    if g.startswith('joint-'): JV.setdefault(g[6:], set()).update(f)
JV = {k: np.array(sorted(v)) for k, v in JV.items()}
EYE = {s: np.array(sorted({i for f, g in zip(F, G) if g == f'helper-{s}-eye' for i in f})) for s in 'lr'}

WJ = json.load(open(SRC + 'rigs/default_weights.mhw'))['weights']
def group(names):
    w = np.zeros(len(V0))
    for n in names:
        if n in WJ: a = np.array(WJ[n]); np.add.at(w, a[:, 0].astype(int), a[:, 1])
    return w
FINGERS = [f'finger{i}-{k}' for i in range(1, 6) for k in (1, 2, 3)]
def arm_groups(s):
    S = '.' + s.upper()
    return group(['upperarm01' + S, 'upperarm02' + S]), group(['lowerarm01' + S, 'lowerarm02' + S]), group(['wrist' + S] + [f'metacarpal{i}{S}' for i in range(1, 5)] + [f + S for f in FINGERS])
def leg_groups(s):
    S = '.' + s.upper()
    return group(['upperleg01' + S, 'upperleg02' + S]), group(['lowerleg01' + S, 'lowerleg02' + S]), group(['foot' + S] + [f'toe{i}-{k}{S}' for i in range(1, 6) for k in (1, 2, 3)])
total = np.zeros(len(V0))
for n, a in WJ.items(): a = np.array(a); np.add.at(total, a[:, 0].astype(int), a[:, 1])
total[total == 0] = 1
ARM = {s: [w / total for w in arm_groups(s)] for s in 'rl'}; LEGW = {s: [w / total for w in leg_groups(s)] for s in 'rl'}
FING = {s: {(i, k): group([f'finger{i}-{k}.{s.upper()}']) / total for i in range(1, 6) for k in (1, 2, 3)} for s in 'rl'}

# ------------------------------------------------------------------ posing: arms a little away from the body, legs straight
nrm = lambda v: v / np.linalg.norm(v)
perp = lambda v, y: nrm(v - y * np.dot(v, y))
def frame(y, z): x = np.cross(y, z); return np.stack([x, y, z], 1)
def rot(axis, a):
    x, y, z = nrm(axis); c, s, t = math.cos(a), math.sin(a), 1 - math.cos(a)
    return np.array([[t*x*x+c, t*x*y-s*z, t*x*z+s*y], [t*x*y+s*z, t*y*y+c, t*y*z-s*x], [t*x*z-s*y, t*y*z+s*x, t*z*z+c]])
ABD, FLEX, CURL = math.radians(40), math.radians(14), 0.34
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def repose(V, curl=CURL):
    """Returns the mesh in the football rest pose, 1.80 m tall, and the joints of the game skeleton."""
    V = V.copy(); j = lambda n: V[JV[n]].mean(0); JR = {}
    P = V.copy()
    for s, sg in (('r', -1), ('l', 1)):
        q = lambda n: j(f'{s}-{n}'); hand = q('hand'); fdir = nrm(q('finger-3-1') - hand); across = nrm(q('finger-5-1') - q('finger-2-1'))
        # Curl the fingers toward the palm, joint by joint.
        thumb = q('finger-1-4'); pn = nrm(np.cross(fdir, across)); pn = pn if np.dot(thumb - hand, pn) > 0 else -pn
        for i in range(2, 6):
            M, T = np.eye(3), np.zeros(3); ax = np.cross(fdir, pn); a = curl * (0.75 + 0.13 * i)
            for k, m in ((1, 0.8), (2, 1.25), (3, 0.8)):
                c = q(f'finger-{i}-{k}'); Rk = rot(ax, a * m); M2 = M @ Rk; T = M @ (c - Rk @ c) + T; M = M2
                w = FING[s][(i, k)][:, None]; P += w * ((V @ M.T + T) - V)
        V2 = P; c = {n: q(n) for n in ('shoulder', 'elbow', 'hand', 'finger-3-1', 'finger-2-1', 'finger-5-1')}
        wU, wF, wH = (w[:, None] for w in ARM[s])
        yU = -nrm(c['elbow'] - c['shoulder']); fore = nrm(c['hand'] - c['elbow']); zU = perp(fore, yU); FU = frame(yU, zU); hinge = FU[:, 0]
        yF = -fore; zF = np.cross(hinge, yF); FF = np.stack([hinge, yF, zF], 1); yH = -nrm(c['finger-3-1'] - c['hand']); zH = perp(c['finger-2-1'] - c['finger-5-1'], yH); FH = frame(yH, zH)
        yt = -np.array([sg * math.sin(ABD), -math.cos(ABD), 0]); TU = frame(yt, np.array([0, 0, 1.0])); TF = rot(TU[:, 0], -FLEX) @ TU
        RU, RF, RH = TU @ FU.T, TF @ FF.T, TF @ FH.T
        sh = c['shoulder']; el = sh + RU @ (c['elbow'] - sh); wr = el + RF @ (c['hand'] - c['elbow'])
        zh = RF @ zH; tw = math.atan2(np.dot(np.cross(zh, TF[:, 2]), TF[:, 1]), np.dot(zh, TF[:, 2])); L = np.linalg.norm(c['hand'] - c['elbow'])
        t = np.clip((V2 - c['elbow']) @ fore / L, 0, 1); ang = tw * smooth(0.12, 1.0, t); fr = (V2 - c['elbow']) @ RF.T; ax = TF[:, 1]
        fr = fr * np.cos(ang)[:, None] + np.cross(ax, fr) * np.sin(ang)[:, None] + ax * (fr @ ax)[:, None] * (1 - np.cos(ang))[:, None]
        V = V + 0; P = V2 * (1 - wU - wF - wH) + wU * ((V2 - sh) @ RU.T + sh) + wF * (fr + el) + wH * ((V2 - c['hand']) @ RH.T + wr)
        JR['arm' + s] = sh; JR['fore' + s] = el; JR['hand' + s] = wr; JR['tip' + s] = wr + RH @ (c['finger-3-1'] - c['hand'])
        hip, kn, an = q('upper-leg'), q('knee'), q('ankle'); wT, wS, wA = (w[:, None] for w in LEGW[s]); down = np.array([0, -1.0, 0])
        def toDown(d): d = nrm(d); v = np.cross(d, down); a = math.asin(min(1, np.linalg.norm(v))); return rot(v, a) if a > 1e-5 else np.eye(3)
        RT, RS = toDown(kn - hip), toDown(an - kn); kn2 = hip + RT @ (kn - hip); an2 = kn2 + RS @ (an - kn); toe = rot(np.array([0, 1.0, 0]), sg * math.radians(6))
        P = P * (1 - wT - wS - wA) + wT * ((V2 - hip) @ RT.T + hip) + wS * ((V2 - kn) @ RS.T + kn2) + wA * ((V2 - an) @ toe.T + an2)
        JR['leg' + s] = hip; JR['shin' + s] = kn2; JR['foot' + s] = an2
    JR['hips'] = j('pelvis') * [0, 1, 0]; JR['spine'] = j('spine-3') * [0, 1, 0]; JR['chest'] = (j('spine-2') * .4 + j('spine-1') * .6) * [0, 1, 0]; JR['neck'] = j('neck') + [0, -.42, -.18]; JR['head'] = j('head') + [0, -.32, -.22]
    for s in 'lr': JR['eye' + s] = P[EYE[s]].mean(0)
    B = P[:NBODY]; y0 = B[:, 1].min(); k = 1.8 / (B[:, 1].max() - y0); sh = np.array([0, y0, 0])
    return (P - sh) * k, {n: (p - sh) * k for n, p in JR.items()}, k
BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armr', 'forer', 'handr', 'arml', 'forel', 'handl', 'legr', 'shinr', 'footr', 'legl', 'shinl', 'footl']
def bone_weights():
    S = lambda a: [a + '.L', a + '.R']; W = np.zeros((len(V0), 17))
    W[:, 0] = group(['root', 'spine05'] + S('pelvis')); W[:, 1] = group(['spine04', 'spine03']); W[:, 2] = group(['spine02', 'spine01'] + S('clavicle') + S('breast') + S('shoulder01'))
    W[:, 3] = group(['neck01', 'neck02']); n3 = group(['neck03']); W[:, 3] += n3 * .5
    for s, a, l in (('R', 5, 11), ('L', 8, 14)):
        for i, w in enumerate(arm_groups(s)): W[:, a + i] = w
        for i, w in enumerate(leg_groups(s)): W[:, l + i] = w
    W[:, 4] = np.maximum(0, total - W.sum(1)) ; W[total == 1, :] = W[total == 1, :]
    s = W.sum(1); s[s == 0] = 1; return W / s[:, None]
W17 = bone_weights()

# ------------------------------------------------------------------ meshes whose vertices are blends of source vertices
class Mesh:
    """idx, w: every vertex is sum(w * source[idx]). tri: triangles. Survives cutting, so morphs carry through."""
    def __init__(s, idx, w, tri): s.idx, s.w, s.tri = idx, w, tri
    def at(s, A): return np.einsum('nk,nk...->n...', s.w, A[s.idx])
    def used(s):
        u = np.unique(s.tri); m = np.full(len(s.idx), -1); m[u] = np.arange(len(u)); return Mesh(s.idx[u], s.w[u], m[s.tri])
    def cut(s, f):
        """Keep the part where f >= 0; f is given per vertex."""
        new_i, new_w, cache, out = [], [], {}, []; n = len(s.idx)
        def edge(a, b):
            k = (a, b) if a < b else (b, a)
            if k not in cache:
                a, b = k; t = f[a] / (f[a] - f[b]); d = {}
                for q, c in ((a, 1 - t), (b, t)):
                    for i, w in zip(s.idx[q], s.w[q]):
                        if w > 0: d[i] = d.get(i, 0) + w * c
                l = sorted(d.items(), key=lambda e: -e[1])[:8]; z = sum(e[1] for e in l); l = [(i, w / z) for i, w in l] + [(0, 0.0)] * (8 - len(l))
                new_i.append([e[0] for e in l]); new_w.append([e[1] for e in l]); cache[k] = n + len(new_i) - 1
            return cache[k]
        for t in s.tri:
            v = f[t]
            if (v >= 0).all(): out.append(tuple(t)); continue
            if (v < 0).all(): continue
            poly = []
            for q in range(3):
                a, b = t[q], t[(q + 1) % 3]
                if f[a] >= 0: poly.append(a)
                if (f[a] >= 0) != (f[b] >= 0): poly.append(edge(a, b))
            out += [(poly[0], poly[q], poly[q + 1]) for q in range(1, len(poly) - 1)]
        idx = np.vstack([s.idx, np.array(new_i, int).reshape(-1, 8)]); w = np.vstack([s.w, np.array(new_w, float).reshape(-1, 8)])
        return Mesh(idx, w, np.array(out, int).reshape(-1, 3)).used()
def body_mesh(faces, uvs=False):
    tri = []
    for i in faces:
        f = F[i]; tri.append((f[0], f[1], f[2]))
        if len(f) == 4: tri.append((f[0], f[2], f[3]))
    n = NBODY; idx = np.zeros((n, 8), int); idx[:, 0] = np.arange(n); w = np.zeros((n, 8)); w[:, 0] = 1
    return Mesh(idx, w, np.array(tri, int)).used()
def normals(P, tri):
    a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]; fn = np.cross(b - a, c - a); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, tri[:, k], fn)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
def neighbours(n, tri):
    E = np.unique(np.sort(np.vstack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1), axis=0); return E
def loops(tri):
    """Boundary edge loops, each an ordered list of vertices."""
    c = {}
    for a, b in np.vstack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]).tolist(): c[(a, b)] = 1
    nx = {a: b for a, b in c if (b, a) not in c}; out = []
    while nx:
        a = next(iter(nx)); l = [a]; b = nx.pop(a)
        while b != a and b in nx: l.append(b); b = nx.pop(b)
        out.append(l)
    return out
def relax(P, E, k, it, pin=None):
    P = P.copy(); deg = np.bincount(E.ravel(), minlength=len(P))[:, None]; deg[deg == 0] = 1
    for _ in range(it):
        S = np.zeros_like(P); np.add.at(S, E[:, 0], P[E[:, 1]]); np.add.at(S, E[:, 1], P[E[:, 0]]); d = (S / deg - P) * k
        if pin is not None: d *= pin
        P += d
    return P

def even(P, loop, it=14, flat=None):
    """Smooth a boundary loop along itself so hems and collars are clean curves with evenly spaced points."""
    q = P[loop].copy(); c0 = q.mean(0); r0 = np.linalg.norm(q - c0, axis=1).mean()
    for _ in range(it): q = q * .5 + (np.roll(q, 1, 0) + np.roll(q, -1, 0)) * .25
    q = (q - q.mean(0)) * (r0 / np.linalg.norm(q - q.mean(0), axis=1).mean()) + c0
    if flat is not None: q[:, 1] = flat
    P[loop] = q

# ------------------------------------------------------------------ cloth
YB, NT = np.arange(0.56, 1.56, 0.01), 48
def polar_table(P, sel, cx, cz, eps, slope, sm=1.2):
    """Largest radius per height and angle, hung from above: cloth falls from the widest point instead of clinging."""
    q = P[sel]; th = np.arctan2(q[:, 2] - cz, q[:, 0] - cx); r = np.hypot(q[:, 0] - cx, q[:, 2] - cz); T = np.full((len(YB), NT), np.nan)
    yi = np.clip(np.round((q[:, 1] - YB[0]) / 0.01).astype(int), 0, len(YB) - 1); ti = np.round((th / (2 * np.pi)) * NT).astype(int) % NT
    for dy in range(-2, 3):
        for dt in (-1, 0, 1):
            a, b = np.clip(yi + dy, 0, len(YB) - 1), (ti + dt) % NT; cur = T[a, b]; np.fmax.at(T, (a, b), r)
    for i in range(len(YB)):
        row = T[i]; ok = ~np.isnan(row)
        if ok.any(): T[i] = np.interp(np.arange(NT), np.concatenate([np.where(ok)[0] - NT, np.where(ok)[0], np.where(ok)[0] + NT]), np.tile(row[ok], 3))
    good = ~np.isnan(T[:, 0]); lo, hi = np.where(good)[0][[0, -1]]; T[:lo] = T[lo]; T[hi + 1:] = T[hi]; T = T + eps
    for i in range(len(YB) - 2, -1, -1): T[i] = np.maximum(T[i], T[i + 1] - slope * 0.01)
    for _ in range(3): T = (T + np.roll(T, 1, 1) + np.roll(T, -1, 1)) / 3; T[1:-1] = (T[:-2] + 2 * T[1:-1] + T[2:]) / 4
    return T
def lookup(T, y, th):
    a = np.clip((y - YB[0]) / 0.01, 0, len(YB) - 1.001); b = (th / (2 * np.pi) * NT) % NT; i, j = a.astype(int), b.astype(int) % NT; u, v = a - i, b - np.floor(b); j2 = (j + 1) % NT
    return (T[i, j] * (1 - v) + T[i, j2] * v) * (1 - u) + (T[i + 1, j] * (1 - v) + T[i + 1, j2] * v) * u
def ring_out(tri, loop, n0, up=False):
    """Triangles joining a loop to a copy of it that starts at vertex n0."""
    m = len(loop); t = []
    for k in range(m):
        a, b = loop[k], loop[(k + 1) % m]; c, d = n0 + k, n0 + (k + 1) % m; t += [(b, a, c), (b, c, d)]
    return t

AXZ = -0.012
def neckline(q, grow):
    """Positive outside the collar: a tilted opening around the neck. grow > 0 makes the opening smaller."""
    return np.maximum(1.478 - .52 * q[:, 2] - q[:, 1], np.hypot(q[:, 0], (q[:, 2] - 0.004 - (q[:, 1] - 1.49) * .35) * .93) - (0.083 - grow) + np.maximum(0, 1.475 - q[:, 1]) * .5)
armW = {s: np.clip(sum(ARM[s]), 0, 1) for s in 'rl'}; legW = {s: np.clip(sum(LEGW[s]), 0, 1) for s in 'rl'}
def arm_t(P, J, s):
    d = J['fore' + s] - J['arm' + s]; L = np.linalg.norm(d); return (P - J['arm' + s]) @ (d / L) / L
class Cloth:
    """A garment: `mesh` cut from the body, `shape(P, J)` its positions for any posed body, extra rings appended."""
class Shirt(Cloth):
    HEM, CUT, SLEEVE = 0.822, 0.965, 0.72
    def __init__(s, P, J, faces):
        m = body_mesh(faces); m = m.cut(m.at(P)[:, 1] - s.CUT); m = m.cut(1.56 - m.at(P)[:, 1]); q = m.at(P); m = m.cut(neckline(q, 0.0))
        for sd in 'rl':
            q = m.at(P); m = m.cut(np.where(m.at(armW[sd]) > 0.3, s.SLEEVE - arm_t(q, J, sd), 1))
        s.mesh = m; q = m.at(P); L = loops(m.tri); s.loops = {}
        for l in L:
            c = q[l].mean(0)
            if len(l) < 8: continue
            s.loops['neck' if c[1] > 1.4 and abs(c[0]) < .05 else 'hem' if c[1] < 1.0 else 'r' if c[0] < 0 else 'l'] = l
        n = len(m.idx); tri = m.tri.tolist(); s.rings = []; last = s.loops['hem']
        for y in (0.93, 0.89, 0.852, s.HEM, 'in'):
            if y == 'in': s.rings.append(('copy', s.loops['hem'])); last = list(range(n, n + len(last))); n += len(last)
            tri += ring_out(tri, last, n); s.rings.append((y, s.loops['hem'])); last = list(range(n, n + len(last))); n += len(last)
        for k in 'rl':
            m2 = len(s.loops[k]); s.rings.append(('copy', s.loops[k])); tri += ring_out(tri, list(range(n, n + m2)), n + m2); s.rings.append((k, s.loops[k])); n += 2 * m2
        for k in ('collar', 'collar2'):
            tri += ring_out(tri, s.loops['neck'] if k == 'collar' else list(range(n - len(s.loops['neck']), n)), n); s.rings.append((k, s.loops['neck'])); n += len(s.loops['neck'])
        s.tri = np.array(tri); s.E = neighbours(len(m.idx), m.tri); s.arm = {k: m.at(armW[k]) for k in 'rl'}
    def shape(s, P, J):
        m = s.mesh; q = m.at(P); N = normals(q, m.tri); A = s.arm['r'] + s.arm['l']; bodyArm = armW['r'][:NBODY] + armW['l'][:NBODY]
        B = P[:NBODY]; T = polar_table(B, (bodyArm < .35) & (B[:, 1] < 1.47) & (B[:, 1] > .80), 0, AXZ, 0.0135, 0.2); s.T = T
        th = np.arctan2(q[:, 2] - AXZ, q[:, 0]); r = lookup(T, q[:, 1], th); hang = np.stack([np.cos(th) * r, q[:, 1], np.sin(th) * r + AXZ], 1)
        lift = q + N * 0.0075; w = (smooth(1.47, 1.37, q[:, 1]) * smooth(0.42, 0.05, A))[:, None]; out = lift * (1 - w) + hang * w
        for k in 'rl':
            t = arm_t(q, J, k); a = J['arm' + k]; d = nrm(J['fore' + k] - a); c = a + np.outer((q - a) @ d, d); rad = q - c; rl = np.linalg.norm(rad, axis=1, keepdims=True); wa = smooth(.45, .85, s.arm[k])[:, None]
            ex = 0.008 + 0.016 * smooth(0.0, s.SLEEVE, t)[:, None]; down = np.array([0, -1.0, 0]); sag = np.clip((rad / np.maximum(rl, 1e-6)) @ down, 0, 1)[:, None] * 0.010 * smooth(0.05, s.SLEEVE, t)[:, None]
            slv = c + rad * (1 + (ex + sag) / np.maximum(rl, 1e-6)); out = out * (1 - wa) + slv * wa
        pin = np.ones(len(out)); pin[s.loops['neck']] = 0.0; pin[s.loops['hem']] = 0.0
        for k in 'rl': pin[s.loops[k]] = 0.0
        [even(out, l, flat=s.CUT if k == 'hem' else None) for k, l in s.loops.items()]
        out = relax(out, s.E, .5, 9, pin[:, None]); gap = np.einsum('ij,ij->i', out - q, N); out += N * (np.maximum(0, 0.0055 - gap) * pin)[:, None]
        rows = [out]; hem = s.loops['hem']; ph = np.arctan2(out[hem][:, 2] - AXZ, out[hem][:, 0]); prev = None
        for y, l in s.rings:
            if isinstance(y, float): r = lookup(T, np.full(len(l), y), ph) + (0.004 if y < .9 else 0); prev = np.stack([np.cos(ph) * r, np.full(len(l), y), np.sin(ph) * r + AXZ], 1); rows.append(prev)
            elif y == 'copy': rows.append(rows[-1].copy() if l is hem else out[l])
            elif y == 'in': rows.append(np.stack([prev[:, 0] * .95, prev[:, 1] + .012, (prev[:, 2] - AXZ) * .95 + AXZ], 1))
            elif y in 'rl': a = J['arm' + y]; d = nrm(J['fore' + y] - a); e = out[l]; c = a + np.outer((e - a) @ d, d); rows.append(c + (e - c) * .9 - d * .012)
            else:
                e = out[l]; c = e.mean(0); up = np.array([0, .9, .42]); rows.append(c + (e - c) * (.965 if y == 'collar' else .90) + up * (.012 if y == 'collar' else .006))
        return np.vstack(rows)
    def source(s, A):
        """Carry any per-vertex quantity of the body over to the garment."""
        v = s.mesh.at(A); return np.concatenate([v] + [v[l] for _, l in s.rings])
class Shorts(Cloth):
    HEM = 0.655
    def __init__(s, P, J, faces):
        m = body_mesh(faces); m = m.cut(np.where(m.at(armW['r']) + m.at(armW['l']) > .05, -1, 0.94 - m.at(P)[:, 1])); m = m.cut(m.at(P)[:, 1] - s.HEM); s.mesh = m; q = m.at(P); s.loops = {}
        for l in loops(m.tri):
            c = q[l].mean(0)
            if len(l) >= 8: s.loops['waist' if c[1] > .85 else 'r' if c[0] < 0 else 'l'] = l
        n = len(m.idx); tri = m.tri.tolist(); s.rings = []
        for k in 'rl': m2 = len(s.loops[k]); s.rings.append(('copy', s.loops[k])); tri += ring_out(tri, list(range(n, n + m2)), n + m2); s.rings.append((k, s.loops[k])); n += 2 * m2
        s.tri = np.array(tri); s.E = neighbours(len(m.idx), m.tri); s.side = np.where(q[:, 0] < 0, 'r', 'l')
    def shape(s, P, J):
        m = s.mesh; q = m.at(P); N = normals(q, m.tri); B = P[:NBODY]; A = armW['r'][:NBODY] + armW['l'][:NBODY]
        T = polar_table(B, (A < .3) & (B[:, 1] < 1.1) & (B[:, 1] > .84), 0, AXZ, 0.004, 0.1); th = np.arctan2(q[:, 2] - AXZ, q[:, 0]); r = lookup(T, q[:, 1], th); hip = np.stack([np.cos(th) * r, q[:, 1], np.sin(th) * r + AXZ], 1); hip = hip * .75 + (q + N * .006) * .25
        leg = q.copy()
        for k, sg in (('r', -1), ('l', 1)):
            c = J['leg' + k]; sel = (legW[k][:NBODY] > .5) & (B[:, 1] < .90) & (B[:, 1] > .56) & (B[:, 0] * sg > 0.004); T = polar_table(B, sel, c[0], c[2], 0.010, 0.015); w = s.side == k; p = q[w]
            th = np.arctan2(p[:, 2] - c[2], p[:, 0] - c[0]); r = lookup(T, p[:, 1], th) + 0.010 * smooth(.86, s.HEM, p[:, 1]); o = np.stack([c[0] + np.cos(th) * r, p[:, 1], c[2] + np.sin(th) * r], 1)
            o[:, 0] = sg * np.maximum(o[:, 0] * sg, 0.007 * smooth(.88, .80, p[:, 1])); leg[w] = o
        w = smooth(.90, .83, q[:, 1])[:, None]; out = hip * (1 - w) + leg * w; pin = np.ones(len(out))
        for k in s.loops: pin[s.loops[k]] = 0; even(out, s.loops[k], 10, s.HEM if k in 'rl' else None)
        out = relax(out, s.E, .5, 10, pin[:, None]); gap = np.einsum('ij,ij->i', out - q, N); out += N * (np.maximum(0, 0.005 - gap) * pin)[:, None] * (np.abs(q[:, 0]) > .012)[:, None]
        rows = [out]
        for k, l in s.rings: e = out[l]; c = e.mean(0); rows.append(e if k == 'copy' else (e - c) * [.93, 1, .93] + c + [0, .012, 0])
        return np.vstack(rows)
    source = Shirt.source
class Sock(Cloth):
    TOP, LOW = 0.468, 0.105
    def __init__(s, P, J, faces):
        m = body_mesh(faces); m = m.cut(s.TOP - m.at(P)[:, 1]); s.mesh = m = m.cut(m.at(P)[:, 1] - s.LOW); q = m.at(P); n = len(m.idx); tri = m.tri.tolist(); s.rings = []; s.loops = {}
        for l in loops(m.tri):
            c = q[l].mean(0)
            if len(l) >= 8 and c[1] > .3: m2 = len(l); s.rings.append(('copy', l)); tri += ring_out(tri, list(range(n, n + m2)), n + m2); s.rings.append(('t', l)); n += 2 * m2
        s.tri = np.array(tri); s.E = neighbours(len(m.idx), m.tri)
    def shape(s, P, J):
        m = s.mesh; q = m.at(P); N = normals(q, m.tri); f = N[:, 2]; pad = 0.006 * smooth(.15, .22, q[:, 1]) * smooth(.45, .38, q[:, 1]) * smooth(.1, .7, f); out = q + N * (0.0042 + pad)[:, None]; out = relax(out, s.E, .4, 3); gap = np.einsum('ij,ij->i', out - q, N); out += N * np.maximum(0, 0.0036 - gap)[:, None]; [even(out, l, 8, s.TOP) for k, l in s.rings if k == 't']; rows = [out]
        for k, l in s.rings:
            e = out[l]
            if k == 'copy': rows.append(e); continue
            c = J['legr' if e[:, 0].mean() < 0 else 'legl'] * [1, 0, 1] + [0, e[:, 1].mean(), 0]; rows.append((e - c) * [.93, 1, .93] + c - [0, .008, 0])
        return np.vstack(rows)
    source = Shirt.source

# ------------------------------------------------------------------ boots, gloves, eyes
def boot(P, J, k, dense=1):
    """Shrink-wrap the bare foot: rings from toe to heel with a flat sole, then a collar round the ankle."""
    sg = -1 if k == 'r' else 1; a = math.radians(6) * sg; an = J['foot' + k]; f, sd = np.array([math.sin(a), 0, math.cos(a)]), np.array([math.cos(a), 0, -math.sin(a)]); B = P[:NBODY]; sel = (LEGW[k][2][:NBODY] > .3) & (B[:, 1] < .135); q = B[sel] - an * [1, 0, 1]; u, x, y = q @ f, q @ sd, q[:, 1]
    lo, hi = u.min() - .004, u.max() + .004; n = 15; us = lo + (hi - lo) * (1 - np.cos(np.linspace(0.0, 1, n) * np.pi)) / 2; W = []
    for c in us:
        m = abs(u - np.clip(c, lo + .02, hi - .028)) < .014; W.append([x[m].min(), x[m].max(), y[m].max()])
    W = np.array(W); 
    for _ in range(3): W[1:-1] = (W[:-2] + 2 * W[1:-1] + W[2:]) / 4
    m = 16; rows, uv = [], []
    for i, c in enumerate(us):
        t = i / (n - 1); end = math.sqrt(max(0, 1 - (2 * t - 1) ** 2)) ; e = (max(0, 1 - (max(0, t - .52) / .48) ** 2.5)) ** .5 if t > .5 else min(1, end * 1.5); x0, x1, top = W[i]; mid, half = (x0 + x1) / 2, (x1 - x0) / 2 * .93 + .001; top = min(top, .090 if t < .45 else 1) * .95 + .001; half *= max(.16, e); h = .012 + (top - .012) * max(.30, e ** .75 if t > .5 else min(1, e * 1.15)); lift = .014 * smooth(.66, 1, t)
        for jn in range(m):
            p = jn / m * 2 * np.pi; cx, cy = math.cos(p), math.sin(p); ex = math.copysign(abs(cx) ** .72, cx); yy = (-.012 + lift) if cy < -.35 else 0; body = h * max(0, cy) ** .62
            xx = mid + ex * half * (.86 if cy < -.35 else 1.0); yy = yy if cy < -.35 else (.004 + lift) * (1 - max(0, cy) ** .62) * 1 + body; rows.append(an * [1, 0, 1] + f * c + sd * xx + [0, yy, 0]); uv.append([jn / m, t])
    tri = []
    for i in range(n - 1):
        for jn in range(m): a0, b0 = i * m + jn, i * m + (jn + 1) % m; tri += [(a0, b0, a0 + m), (b0, b0 + m, a0 + m)]
    for i, fl in ((0, 0), (n - 1, 1)):
        c = len(rows); rows.append(np.mean(rows[i * m:i * m + m], 0)); uv.append([.5, i / (n - 1)])
        for jn in range(m): t3 = (i * m + jn, i * m + (jn + 1) % m, c); tri.append(t3 if fl else t3[::-1])
    st = len(rows)
    for r, y, back, g in ((.0455, .060, -.002, 0), (.0405, .088, -.007, 0), (.0415, .108, -.009, 0), (.036, .106, -.009, 1)):
        for jn in range(m): p = jn / m * 2 * np.pi; rows.append(an * [1, 0, 1] + sd * math.cos(p) * r * .93 + f * (math.sin(p) * r * 1.16 + back) + [0, y + .004 * math.sin(p), 0]); uv.append([jn / m, .02 + .05 * (y - .06) / .05])
    for i in range(3):
        for jn in range(m): a0, b0 = st + i * m + jn, st + i * m + (jn + 1) % m; tri += [(a0, a0 + m, b0), (b0, a0 + m, b0 + m)]
    # studs
    for uu, ss in ((-.045, -.021), (-.045, .021), (.045, -.030), (.045, .028), (.10, -.032), (.10, .030), (.145, -.020), (.145, .018)):
        c = an * [1, 0, 1] + f * uu + sd * ss; b = len(rows)
        for q2, (rr, yy) in enumerate(((.0075, -.011), (.0045, -.021))):
            for jn in range(4): p = jn / 4 * 2 * np.pi; rows.append(c + np.array([math.cos(p) * rr, yy, math.sin(p) * rr])); uv.append([.5, .5])
        for jn in range(4): a0, b0 = b + jn, b + (jn + 1) % 4; tri += [(a0, b0, a0 + 4), (b0, b0 + 4, a0 + 4)]
        tri += [(b + 4, b + 5, b + 6), (b + 4, b + 6, b + 7)]
    return np.array(rows), np.array(tri), np.array(uv), st
def ball(c, r, U=12, V=9):
    """Front of an eyeball; uv.y runs from the pupil outward."""
    rows, uv, tri = [], [], []
    for i in range(V):
        a = i / (V - 1) * 1.75
        for jn in range(U): p = jn / U * 2 * np.pi; rows.append(c + r * np.array([math.sin(a) * math.cos(p), math.sin(a) * math.sin(p), math.cos(a)])); uv.append([.5 + math.sin(a) * math.cos(p) * .5, .5 + math.sin(a) * math.sin(p) * .5])
    for i in range(V - 1):
        for jn in range(U): a0, b0 = i * U + jn, i * U + (jn + 1) % U; tri += [(a0, a0 + U, b0), (b0, a0 + U, b0 + U)]
    return np.array(rows), np.array(tri), np.array(uv)

# MAIN ------------------------------------------------------------------ atlas charts, attributes, levels of detail, export
ATLAS = dict(torso=[0, 0, 1, .47], sleeveR=[0, .47, .25, .64], sleeveL=[.25, .47, .5, .64], shortR=[.5, .47, .75, .72], shortL=[.75, .47, 1, .72], foreR=[0, .64, .25, .80], foreL=[.25, .64, .5, .80],
             sock=[.5, .72, .75, .92], boot=[.75, .72, 1, .92], glove=[0, .80, .25, 1], collar=[.25, .80, .5, .86], band=[.25, .86, .5, .92])
KIT, SKIN, HEAD, EYE_M = 0, 1, 2, 3
def rect(name, u, v): x0, y0, x1, y1 = ATLAS[name]; m = .002; return np.stack([x0 + m + np.clip(u, 0, 1) * (x1 - x0 - 2 * m), 1 - (y0 + m + np.clip(v, 0, 1) * (y1 - y0 - 2 * m))], 1)
def whole(n, tri): idx = np.zeros((n, 8), int); idx[:, 0] = np.arange(n); w = np.zeros((n, 8)); w[:, 0] = 1; return Mesh(idx, w, np.asarray(tri, int))
def cat(ms):
    n = np.cumsum([0] + [len(m.idx) for m in ms]); return Mesh(np.vstack([m.idx for m in ms]), np.vstack([m.w for m in ms]), np.vstack([m.tri + k for m, k in zip(ms, n)]))
def halves(m, X, g): v = g(m.at(X)); return m.cut(v), m.cut(-v)

print('posing'); BASE = dict(); P0, J0, _ = repose(human(**BASE)); faces = [i for i, g in enumerate(G) if g == 'body']; RAISE = 0.021
isl = {}; par = {}
def find(a):
    while par.setdefault(a, a) != a: a = par[a]
    return a
for i in faces:
    for a in FT[i][1:]: par[find(a)] = find(FT[i][0])
for i in faces: isl.setdefault(find(FT[i][0]), []).append(i)
isl = sorted(isl.values(), key=len, reverse=True); headF = isl[1]; inner = set(isl[6] + isl[7] + isl[8]); skinF = [i for i in faces if i not in inner]
shirt, shorts, sock = Shirt(P0, J0, skinF), Shorts(P0, J0, skinF), Sock(P0, J0, skinF)

LR = dict(r='R', l='L'); SG = dict(r=-1, l=1); parts = []
def part(name, mat, mesh, src, uv, p=None, smoothgroup=None, n0=None, n1=None, fixed=None): parts.append(dict(fixed=fixed, name=name, mat=mat, mesh=mesh, src=src, uv=uv, p=np.zeros(len(mesh.idx)) if p is None else p, grp=np.zeros(len(mesh.idx)) if smoothgroup is None else smoothgroup, n0=n0, n1=n1))

# --- skin
hv = {}; hi, hw, ht, huv = [], [], [], []; u0, v0, u1, v1 = HRECT = (.641, .149, .9945, .819)
def hvert(i, t):
    if (i, t) not in hv: hv[(i, t)] = len(hi); hi.append(i); huv.append([(VT[t][0] - u0) / (u1 - u0), (VT[t][1] - v0) / (v1 - v0)])
    return hv[(i, t)]
hs = set(headF)
for i in headF:
    q = [hvert(a, b) for a, b in zip(F[i], FT[i])]; ht += [(q[0], q[1], q[2])] + ([(q[0], q[2], q[3])] if len(q) == 4 else [])
idx = np.zeros((len(hi), 8), int); idx[:, 0] = hi; w = np.zeros((len(hi), 8)); w[:, 0] = 1; part('head', HEAD, Mesh(idx, w, np.array(ht)), None, np.array(huv), n0=3300, n1=420)
nk = body_mesh([i for i in skinF if i not in hs]); nk = nk.cut(np.where(nk.at(armW['r']) + nk.at(armW['l']) > .5, -1, nk.at(P0)[:, 1] - 1.40)); nk = nk.cut(-neckline(nk.at(P0), .0) + .016); part('neck', SKIN, nk, None, np.zeros((len(nk.idx), 2)), n0=420, n1=70)
def limb_p(q, k): t = arm_t(q, J0, k); d = nrm(J0['hand' + k] - J0['fore' + k]); L = np.linalg.norm(J0['hand' + k] - J0['fore' + k]); f = (q - J0['fore' + k]) @ d / L; return np.where(f > 0, 1 + f, np.minimum(t, 1))
for k in 'rl':
    a = body_mesh(skinF); a = a.cut(np.where(a.at(armW[k]) > .3, arm_t(a.at(P0), J0, k) - .52, -1)); q = a.at(P0); p = limb_p(q, k); d = nrm(J0['hand' + k] - J0['fore' + k]); fr = q - J0['fore' + k]; rad = fr - np.outer(fr @ d, d); ang = np.arctan2(rad[:, 2], rad @ np.array([SG[k], .2, 0])) / (2 * np.pi) + .5
    fore = a.cut(1.985 - p); hand = a.cut(p - 1.985)
    for nm, m, n0, n1 in (('arm', fore, 300, 64), ('hand', hand, 760, 84)):
        q = m.at(P0); pp = limb_p(q, k); fr = q - J0['fore' + k]; rad = fr - np.outer(fr @ d, d); ang = np.arctan2(rad[:, 2], rad @ np.array([SG[k], .2, 0])) / (2 * np.pi) + .5; part(nm + LR[k], SKIN, m, None, rect('fore' + LR[k], ang, (pp - .52) / 1.48) if nm == 'arm' else rect('glove', ang, (pp - 1.985) / .9), pp, n0=n0, n1=n1)
for k in 'rl':
    m = body_mesh(skinF); sd = m.at(P0)[:, 0] * SG[k]; m = m.cut(np.where(m.at(legW[k]) > .3, np.minimum(.742 - m.at(P0)[:, 1], m.at(P0)[:, 1] - .43), -1)); part('leg' + LR[k], SKIN, m, None, np.zeros((len(m.idx), 2)), m.at(P0)[:, 1], n0=330, n1=70)
# --- shirt
X = shirt.shape(P0, J0); nm = len(shirt.mesh.idx); fold = np.zeros(len(X)); o = nm
for y, l in shirt.rings: fold[o:o + len(l)] = 1 if y in ('copy', 'in', 'r', 'l') else 2 if y in ('collar', 'collar2') else 0; o += len(l)
armt = {k: arm_t(X, J0, k) for k in 'rl'}; isArm = {k: shirt.source(armW[k]) for k in 'rl'}; S0 = whole(len(X), shirt.tri); col = np.array([(fold[t] == 2).any() for t in shirt.tri]); slv = {}
cen = X[shirt.tri].mean(1); used = col.copy()
for k in 'rl':
    d = nrm(J0['fore' + k] - J0['arm' + k]); t = arm_t(cen, J0, k); rad = cen - J0['arm' + k]; slv[k] = (~col) & (cen[:, 0] * SG[k] > .165) & (t > .02) & (np.linalg.norm(rad - np.outer(rad @ d, d), axis=1) < .16) & (isArm[k][shirt.tri].mean(1) > .28); used |= slv[k]
seam = lambda q: q[:, 2] - (AXZ - .006)
ys = np.linspace(.80, 1.56, 77); bodyx = X[np.unique(shirt.tri[~used])]; half = np.array([np.abs(bodyx[np.abs(bodyx[:, 1] - y) < .022][:, 0]).max(initial=.10) for y in ys]); half = np.convolve(np.pad(half, 3, 'edge'), np.ones(7) / 7, 'valid')
TOPY, LOWY = 1.525, .815
for sd, g in enumerate(halves(Mesh(S0.idx, S0.w, S0.tri[~used]).used(), X, seam)):
    q = g.at(X); a = np.clip(q[:, 0] / np.interp(q[:, 1], ys, half), -1, 1); u = .25 + .25 * np.arcsin(a) / (np.pi / 2); u = u if sd == 0 else 1 - u; sway = smooth(1.15, .82, q[:, 1]); part('shirt' + 'FB'[sd], KIT, g, shirt, rect('torso', u, (TOPY - q[:, 1]) / (TOPY - LOWY)), sway, np.round(g.at(fold)), n0=860, n1=140)
for k in 'rl':
    d = nrm(J0['fore' + k] - J0['arm' + k]); out = nrm(np.array([0, 1.0, 0]) - d * d[1]); e = out if k == 'r' else -out; ax = lambda q: (q - J0['arm' + k]) - np.outer((q - J0['arm' + k]) @ d, d)
    for sd, g in enumerate(halves(Mesh(S0.idx, S0.w, S0.tri[slv[k]]).used(), X, lambda q: q[:, 2] - J0['arm' + k][2])):
        q = g.at(X); rd = ax(q); ps = np.arctan2(np.abs(rd[:, 2]) * (1 if sd == 0 else -1), rd @ e) / (2 * np.pi); u = ps if sd == 0 else 1 + ps; part('sleeve' + LR[k] + 'FB'[sd], KIT, g, shirt, rect('sleeve' + LR[k], u, arm_t(q, J0, k) / .73), smooth(.3, .72, arm_t(q, J0, k)) * .6, np.round(g.at(fold)), n0=250, n1=40)
nl = np.array(shirt.loops['neck']); cr = [nl, None, None]; o = nm
for y, l in shirt.rings:
    if y in ('collar', 'collar2'): cr[1 if y == 'collar' else 2] = np.arange(o, o + len(l))
    o += len(l)
def hoop(n):
    """The collar with n evenly spaced columns."""
    k = np.round(np.linspace(0, len(nl), n + 1)).astype(int) % len(nl); t = []
    for a, b in ((0, 1), (1, 2)):
        for i in range(n): x, w, y, z = cr[a][k[i]], cr[a][k[i + 1]], cr[b][k[i]], cr[b][k[i + 1]]; t += [(w, x, y), (w, y, z)]
    return np.array(t, int)
h0, h1 = hoop(40), hoop(16); g = Mesh(S0.idx, S0.w, np.vstack([h0, h1])).used(); q = g.at(X); part('collar', KIT, g, shirt, rect('collar', np.arctan2(q[:, 2], -q[:, 0]) / (2 * np.pi) % 1, np.clip((fold[np.argmax(g.w, 1) * 0 + g.idx[:, 0]] == 2) * .8 + .1, 0, 1)), None, np.full(len(g.idx), 2), fixed=(g.tri[:len(h0)], g.tri[len(h0):]))
# --- shorts and socks
X2 = shorts.shape(P0, J0); fold2 = np.concatenate([np.zeros(len(shorts.mesh.idx))] + [np.ones(len(l)) for _, l in shorts.rings]); M2 = whole(len(X2), shorts.tri)
for k in 'rl':
    c = J0['leg' + k]
    for sd, g in enumerate(halves(M2.cut(X2[:, 0] * SG[k]), X2, lambda q: q[:, 2] - c[2])):
        q = g.at(X2); ps = np.arctan2(np.abs(q[:, 2] - c[2]) * (1 if sd == 0 else -1), -(q[:, 0] - c[0])) / (2 * np.pi); part('short' + LR[k] + 'FB'[sd], KIT, g, shorts, rect('short' + LR[k], ps if sd == 0 else 1 + ps, (.95 - q[:, 1]) / .31), smooth(.86, .65, q[:, 1]) * .7, np.round(g.at(fold2)), n0=230, n1=40)
X3 = sock.shape(P0, J0); fold3 = np.concatenate([np.zeros(len(sock.mesh.idx))] + [np.ones(len(l)) for _, l in sock.rings]); M3 = whole(len(X3), sock.tri)
for k in 'rl':
    c = J0['leg' + k]
    for sd, g in enumerate(halves(M3.cut(X3[:, 0] * SG[k]), X3, lambda q: q[:, 2] - c[2])):
        q = g.at(X3); ps = np.arctan2(np.abs(q[:, 2] - c[2]) * (1 if sd == 0 else -1), -(q[:, 0] - c[0])) / (2 * np.pi); part('sock' + LR[k] + 'FB'[sd], KIT, g, sock, rect('sock', ps if sd == 0 else 1 + ps, (.47 - q[:, 1]) / .37), None, np.round(g.at(fold3)), n0=120, n1=30)
class Fixed:
    """Boots and eyes: made from the joints, not from the skin."""
    def __init__(s, f): s.f = f
    def shape(s, P, J): return s.f(P, J)[0]
for k in 'rl':
    fx = Fixed(lambda P, J, k=k: boot(P, J, k)); b = boot(P0, J0, k); m = whole(len(b[0]), b[1]); uv = b[2]; part('boot' + LR[k], KIT, m, fx, rect('boot', uv[:, 0], uv[:, 1]), None, np.where(np.arange(len(b[0])) >= b[3], 1.0, 0), n0=640, n1=90)
for k in 'rl':
    fx = Fixed(lambda P, J, k=k: ball(J['eye' + k], .0124)); b = ball(J0['eye' + k], .0124); part('eye' + LR[k], EYE_M, whole(len(b[0]), b[1]), fx, b[2], None, None, n0=190, n1=1)

# ------------------------------------------------------------------ skin weights
GW = {}
def weights_of(pt):
    m, src = pt['mesh'], pt['src']
    if src is None:
        W = m.at(W17)
        if pt['name'] in ('neck', 'head'): W[:, 5:11] *= smooth(.085, .155, np.abs(m.at(P0)[:, 0]))[:, None]
    elif isinstance(src, Fixed):
        n = len(m.idx); W = np.zeros((n, 17)); k = pt['name'][-1].lower()
        if pt['name'].startswith('eye'): W[:, 4] = 1
        else: X = src.shape(P0, J0); s = smooth(.075, .125, X[:, 1]); W[:, 13 if k == 'r' else 16] = 1 - s * .8; W[:, 12 if k == 'r' else 15] = s * .8
    else:
        if id(src) not in GW:                                             # even out the borrowed weights so cloth bends smoothly
            w0 = relax(src.mesh.at(W17), src.E, .5, 10); q0 = src.shape(P0, J0)[:len(w0)]
            if src is shirt: k = smooth(.085, .155, np.abs(q0[:, 0]))[:, None]; w0[:, 5:11] *= k; w0[:, 4] = 0
            w0 = np.maximum(w0, 0); w0 /= w0.sum(1, keepdims=True); GW[id(src)] = np.concatenate([w0] + [w0[l] for _, l in src.rings])
        base = GW[id(src)].copy()
        if src is shirt:
            o = len(shirt.mesh.idx); X = shirt.shape(P0, J0)
            for y, l in shirt.rings:
                if y in (.93, .89, .852, shirt.HEM, 'in'):
                    h = np.zeros((len(l), 17)); f = smooth(.95, .82, X[o:o + len(l), 1]); s = X[o:o + len(l), 0]; h[:, 0] = 1; lg = f * .42; h[:, 0] -= lg; h[:, 11] = lg * smooth(.06, -.06, s); h[:, 14] = lg * smooth(-.06, .06, s); base[o:o + len(l)] = h
                o += len(l)
        W = m.at(base)
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w[w < .012] = 0; return i, w / w.sum(1, keepdims=True)

# ------------------------------------------------------------------ morphs: body builds first, then faces
two = lambda n: [('l-' + n.split('/')[1], 1), ('r-' + n.split('/')[1], 1)]
def T(*names):
    out = []
    for n in names:
        n, w = n if isinstance(n, tuple) else (n, 1); d, b = n.split('/')
        if os.path.exists(SRC + 'targets/' + n + '.target'): out.append((n, w))
        else: out += [(f'{d}/l-{b}', w), (f'{d}/r-{b}', w)]
    return out
BODYM = dict(muscle=dict(muscle=1., lean=.35), slim=dict(muscle=.05, lean=1.), heavy=dict(muscle=.45, lean=0., heavy=.45), cauc=dict(race=(1, 0, 0)), afro=dict(race=(0, 1, 0)), asia=dict(race=(0, 0, 1)))
FACEM = dict(
  oval=T('head/head-oval'), round=T('head/head-round'), rect=T('head/head-rectangular'), square=T('head/head-square'), tri=T('head/head-triangular'), invtri=T('head/head-invertedtriangular'), diamond=T('head/head-diamond'),
  fat=T('head/head-fat-incr'), gaunt=T('head/head-fat-decr'), tallH=T('head/head-scale-vert-incr'), shortH=T('head/head-scale-vert-decr'), wideH=T('head/head-scale-horiz-incr'), slimH=T('head/head-scale-horiz-decr'), deepH=T('head/head-scale-depth-incr'), old=T('head/head-age-incr'),
  foreUp=T('forehead/forehead-scale-vert-incr'), foreDn=T('forehead/forehead-scale-vert-decr'), temple=T('forehead/forehead-temple-incr'), templeIn=T('forehead/forehead-temple-decr'), foreBulge=T('forehead/forehead-nubian-incr'), foreFlat=T('forehead/forehead-trans-backward'),
  browDn=T('eyebrows/eyebrows-trans-down'), browUp=T('eyebrows/eyebrows-trans-up'), browAng=T('eyebrows/eyebrows-angle-up'), browSad=T('eyebrows/eyebrows-angle-down'), browOut=T('eyebrows/eyebrows-trans-forward'),
  eyeBig=T('eyes/eye-scale-incr'), eyeSmall=T('eyes/eye-scale-decr'), eyeWide=T('eyes/eye-trans-out'), eyeClose=T('eyes/eye-trans-in'), eyeUp=T('eyes/eye-corner2-up'), eyeDown=T('eyes/eye-corner2-down'), eyeNarrow=T('eyes/eye-height2-decr'), eyeOpen=T('eyes/eye-height2-incr'), epic=T('eyes/eye-epicanthus-in', 'eyes/eye-eyefold-down'), hood=T('eyes/eye-eyefold-down', 'eyes/eye-eyefold-convex'), bags=T('eyes/eye-bag-incr'), deepEye=T('eyes/eye-push1-in', 'eyes/eye-push2-in'),
  noseWide=T('nose/nose-scale-horiz-incr'), noseSlim=T('nose/nose-scale-horiz-decr'), noseLong=T('nose/nose-scale-vert-incr'), noseShort=T('nose/nose-scale-vert-decr'), noseBig=T('nose/nose-scale-depth-incr'), noseFlat=T('nose/nose-scale-depth-decr'), hump=T('nose/nose-hump-incr'), concave=T('nose/nose-curve-concave'), noseUp=T('nose/nose-point-up'), noseDown=T('nose/nose-point-down'), tipWide=T('nose/nose-point-width-incr'), tipSlim=T('nose/nose-point-width-decr'), nostril=T('nose/nose-nostrils-width-incr'), flare=T('nose/nose-flaring-incr'), bridge=T('nose/nose-width1-incr', 'nose/nose-width2-incr'), bridgeSlim=T('nose/nose-width1-decr', 'nose/nose-width2-decr'),
  mouthWide=T('mouth/mouth-scale-horiz-incr'), mouthSlim=T('mouth/mouth-scale-horiz-decr'), lipUp=T('mouth/mouth-upperlip-volume-incr', 'mouth/mouth-upperlip-height-incr'), lipUpThin=T('mouth/mouth-upperlip-volume-decr', 'mouth/mouth-upperlip-height-decr'), lipLow=T('mouth/mouth-lowerlip-volume-incr', 'mouth/mouth-lowerlip-height-incr'), lipLowThin=T('mouth/mouth-lowerlip-volume-decr', 'mouth/mouth-lowerlip-height-decr'), mouthHigh=T('mouth/mouth-trans-up'), mouthLow=T('mouth/mouth-trans-down'), corners=T('mouth/mouth-angles-up'), cornersDn=T('mouth/mouth-angles-down'), mouthOut=T('mouth/mouth-trans-forward'),
  chinWide=T('chin/chin-width-incr'), chinSlim=T('chin/chin-width-decr'), chinLong=T('chin/chin-height-incr'), chinShort=T('chin/chin-height-decr'), chinOut=T('chin/chin-prominent-incr'), chinIn=T('chin/chin-prominent-decr'), prog=T('chin/chin-prognathism-incr'), cleft=T('chin/chin-cleft-incr'), jaw=T('chin/chin-bones-incr'), jawSoft=T('chin/chin-bones-decr'), jawDrop=T('chin/chin-jaw-drop-incr'),
  cheekbone=T('cheek/cheek-bones-incr'), cheekFlat=T('cheek/cheek-bones-decr'), cheekFull=T('cheek/cheek-volume-incr'), cheekHollow=T('cheek/cheek-volume-decr', 'cheek/cheek-inner-decr'),
  earBig=T('ears/ear-scale-incr'), earSmall=T('ears/ear-scale-decr'), earOut=T('ears/ear-wing-incr'), earIn=T('ears/ear-wing-decr'), neckThick=T('neck/neck-scale-horiz-incr'), neckSlim=T('neck/neck-scale-horiz-decr'))
U = 'expression/units/caucasian/'
EXPR = dict(blink=[(U + 'eye-left-closure', 1), (U + 'eye-right-closure', 1)], shout=[(U + 'mouth-open', .95), (U + 'mouth-parling', .3), (U + 'eyebrows-left-up', .3), (U + 'eyebrows-right-up', .3), (U + 'eye-left-slit', .35), (U + 'eye-right-slit', .35)],
            smile=[(U + 'mouth-corner-puller', 1), (U + 'mouth-part-later', .55), (U + 'eye-left-slit', .3), (U + 'eye-right-slit', .3)], strain=[(U + 'mouth-retraction', .8), (U + 'mouth-parling', .35), (U + 'eyebrows-left-down', .9), (U + 'eyebrows-right-down', .9), (U + 'eye-left-slit', .45), (U + 'eye-right-slit', .45), (U + 'nose-compression', .5)])
MOUTH_LINE = None
def part_pos(pt, P, J, c): 
    s = pt['src']
    if s is None:
        X = pt['mesh'].at(P)
        if pt['name'] == 'neck': X = X - normals(X, pt['mesh'].tri) * (.009 * smooth(-.006, .014, neckline(pt['mesh'].at(P0), 0)))[:, None]     # duck under the collar
        return X
    k = id(s) if not isinstance(s, Fixed) else None
    if k is None: return pt['mesh'].at(s.shape(P, J))
    if k not in c: c[k] = s.shape(P, J)
    return pt['mesh'].at(c[k])
print('base'); c0 = {}; base = [part_pos(q, P0, J0, c0) for q in parts]

# ------------------------------------------------------------------ levels of detail
print('simplify'); jobs = []
for q, X in zip(parts, base):
    if q['fixed']: continue
    N = normals(X, q['mesh'].tri); uvw = .0 if q['mat'] == SKIN else .6; at = np.hstack([N * .5, q['uv'] * 1.0, q['grp'][:, None]]); jobs.append(dict(pos=np.round(X, 5).ravel().tolist(), attr=np.round(at, 4).ravel().tolist(), na=6, weights=[.35, .35, .35, uvw, uvw, 1], tri=q['mesh'].tri.ravel().tolist(), targets=[q['n0'], q['n1']], error=1, flags=[['LockBorder'] if q['name'][:4] in ('shir', 'slee', 'shor', 'armR', 'armL', 'hand', 'neck', 'head') else [], ['LockBorder'] if q['name'][:4] in ('shir', 'slee', 'shor') else []]))
job = os.path.join(OUT, '_job.json'); json.dump(jobs, open(job, 'w')); assert os.system(f'node {os.path.dirname(os.path.abspath(sys.argv[0]))}/simplify.mjs {MESHOPT} {job}') == 0; lod = iter(json.load(open(job + '.out'))); lod = [q['fixed'] or next(lod) for q in parts]; os.remove(job); os.remove(job + '.out')

# keep only the vertices level 0 uses, level 1 vertices first so the far model can use a short prefix
nv = 0; tris = [[], []]; V = []; meta = []
for q, X, L in zip(parts, base, lod):
    t0, t1 = [np.array(l, int).reshape(-1, 3) for l in L]
    if q['name'][:3] == 'eye': t1 = t1[:0]
    u1 = np.unique(t1); u0 = np.setdiff1d(np.unique(np.concatenate([t0.ravel(), t1.ravel()])), u1); keep = np.concatenate([u1, u0]).astype(int); m = np.full(len(X), -1); m[keep] = np.arange(len(keep)); q['keep'] = keep; q['v0'] = nv
    meta.append(dict(name=q['name'], mat=q['mat'], v=[nv, len(keep), len(u1)], i0=[sum(len(a) * 3 for a in tris[0]), len(t0) * 3], i1=[sum(len(a) * 3 for a in tris[1]), len(t1) * 3])); tris[0].append(m[t0]); tris[1].append(m[t1]); nv += len(keep)
gather = lambda A: np.concatenate([a[q['keep']] for a, q in zip(A, parts)])
POS = gather(base); UV = gather([q['uv'] for q in parts]); PAR = gather([q['p'] for q in parts]); wi, ww = zip(*[weights_of(q) for q in parts]); SI, SW = gather(wi), gather(ww); FULLN = gather([normals(X, q['mesh'].tri) for q, X in zip(parts, base)]); GRP = gather([q['grp'] for q in parts]); PARTID = np.concatenate([np.full(len(q['keep']), i) for i, q in enumerate(parts)]); MAT = np.array([q['mat'] for q in parts])[PARTID]

# vertices at the same place in the same smoothing group share a normal
key = {}; WELD = np.arange(nv); fam = {'shir': 0, 'slee': 0, 'shor': 1, 'sock': 2, 'coll': 3, 'boot': 4, 'eyeR': 5, 'eyeL': 6}
for i in range(nv):
    f = fam.get(parts[PARTID[i]]['name'][:4], 7); k = (f, int(GRP[i]), *np.round(POS[i] * 20000).astype(int).tolist()); WELD[i] = key.setdefault(k, i)

# ------------------------------------------------------------------ ambient occlusion by marching rays through a voxel model
print('occlusion')
def voxels(res):
    lo = POS.min(0) - .02; n = np.ceil((POS.max(0) + .02 - lo) / res).astype(int); G3 = np.zeros(n, bool)
    for q, X in zip(parts, base):
        a, b, c = (X[q['mesh'].tri[:, k]] for k in range(3)); m = int(np.ceil(max(np.linalg.norm(b - a, axis=1).max(), np.linalg.norm(c - a, axis=1).max()) / res)) + 1; m = min(m, 14)
        for i in range(m + 1):
            for j2 in range(m + 1 - i): p = a + (b - a) * (i / m) + (c - a) * (j2 / m); G3[tuple(((p - lo) / res).astype(int).T)] = True
    return G3, lo
def occlusion(P, N, res, reach, start, nd=72):
    G3, lo = voxels(res); g = (np.arange(nd) + .5) / nd; ph = np.pi * (1 + 5 ** .5) * np.arange(nd); D = np.stack([np.sqrt(1 - (1 - 2 * g) ** 2) * np.cos(ph), 1 - 2 * g, np.sqrt(1 - (1 - 2 * g) ** 2) * np.sin(ph)], 1); occ = np.zeros(len(P)); tot = np.zeros(len(P))
    for d in D:
        co = N @ d; ok = co > .08; hit = np.zeros(len(P)); alive = ok.copy(); L = start
        while L < reach:
            p = P + N * start * .8 + d * L; i = np.clip(((p - lo) / res).astype(int), 0, np.array(G3.shape) - 1); h = G3[tuple(i.T)] & alive; hit[h] = 1 - (L / reach) ** 1.0 * .8; alive &= ~h; L += res * .8
        occ += np.where(ok, co * hit, 0); tot += np.where(ok, co, 0)
    return 1 - occ / np.maximum(tot, 1e-6)
AO = occlusion(POS, FULLN, .006, .17, .013); fine = occlusion(POS, FULLN, .0025, .035, .0055); AO = np.clip(AO, 0, 1) * np.where(MAT == HEAD, .35 + .65 * fine, .6 + .4 * fine); AO[MAT == EYE_M] = 1

# ------------------------------------------------------------------ morph deltas
print('morphs'); order = []; blob = []; joints = []
JN = BONES + ['tipr', 'tipl', 'eyer', 'eyel']; JB = np.array([J0[n] for n in JN]); headish = np.isin(PARTID, [i for i, q in enumerate(parts) if q['name'][:4] in ('head', 'neck', 'eyeR', 'eyeL')]); MM = []
def record(name, V, kind):
    P, J, _ = repose(V) if kind != 'expr' else rigid(V); D = gather([part_pos(q, P, J, cc) for cc in [{}] for q in parts]) - POS
    if kind != 'body': D[~headish] = 0
    if kind == 'body': D[WELD != np.arange(nv)] = D[WELD[WELD != np.arange(nv)]]
    mag = np.abs(D).max(1); sel = np.where(mag > (.0006 if kind == 'body' else .00018))[0]; scale = max(1e-6, np.abs(D[sel]).max()) / 127 if len(sel) else 1; MM.append(dict(name=name, kind=kind, n=len(sel), scale=float(scale), joints=np.round(np.array([J[n] for n in JN]) - JB, 5).tolist() if kind != 'expr' else None)); blob.append((sel.astype(np.uint16), np.round(D[sel] / scale).astype(np.int8)))
_, _, K0 = repose(human(**BASE))
def rigid(V):
    """Faces: keep the average body's scale so a longer chin does not shrink the whole man."""
    return repose(V)
for n, kw in BODYM.items(): record(n, human(**{**BASE, **kw}), 'body')
for n, ex in FACEM.items(): record(n, human(**BASE, extra=ex), 'face')
for n, ex in EXPR.items(): record(n, human(**BASE, extra=ex), 'expr')

# ------------------------------------------------------------------ write
q16 = lambda a, s: np.round(a / s).astype(np.int16); buf = bytearray(); views = {}
def put(name, a):
    while len(buf) % 4: buf.append(0)
    views[name] = [len(buf), int(a.size), a.dtype.name]; buf.extend(np.ascontiguousarray(a).tobytes())
LIFT = np.array([0, RAISE, 0]); put('pos', q16(POS + LIFT, 1 / 15000)); put('uv', np.clip(np.round(UV * 65535), 0, 65535).astype(np.uint16)); put('par', q16(PAR, 1 / 8000)); put('ao', np.round(np.clip(AO, 0, 1) * 255).astype(np.uint8)); put('mat', MAT.astype(np.uint8)); put('part', PARTID.astype(np.uint8)); put('weld', WELD.astype(np.uint16)); put('si', SI.astype(np.uint8)); put('sw', np.round(SW * 255).astype(np.uint8))
for l in (0, 1): put(f'idx{l}', np.concatenate([t.ravel() + q['v0'] for t, q in zip(tris[l], parts)]).astype(np.uint16))
for m, (i, d) in zip(MM, blob): put('mi_' + m['name'], i); put('md_' + m['name'], d)
JB2 = JB + LIFT; json.dump(dict(about='Footballer built from the MakeHuman base mesh and targets (CC0 1.0).', n=nv, posScale=1 / 15000, parScale=1 / 8000, atlas=ATLAS, joints=JN, jointPos=np.round(JB2, 5).tolist(), parts=meta, morphs=MM, views=views), open(os.path.join(OUT, 'body.json'), 'w'), separators=(',', ':')); open(os.path.join(OUT, 'body.bin'), 'wb').write(buf)
print('vertices', nv, 'near', len(np.concatenate([t.ravel() for t in tris[0]])) // 3, 'far', len(np.concatenate([t.ravel() for t in tris[1]])) // 3, 'bytes', len(buf))
LP = np.zeros(len(V0))
for n in ('mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr'): i, d = target(n); m = np.linalg.norm(d, axis=1); LP[i] = np.maximum(LP[i], m / np.percentile(m, 92))
LP[NBODY:] = 0; lp = LP > .5; EC = (J0['eyel'] + LIFT); np.savez(os.path.join(OUT, '_face.npz'), lips=np.minimum(LP, 1), eye=EC, mouth=(P0[lp] + LIFT).mean(0), P=P0 + LIFT, headF=np.array([F[i] for i in headF]), headFT=np.array([FT[i] for i in headF]), VT=VT, rect=np.array(HRECT)) if len(sys.argv) > 4 else None
