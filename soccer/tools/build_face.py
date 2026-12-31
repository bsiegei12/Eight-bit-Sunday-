#!/usr/bin/env python3
"""Paints soccer/assets/face.webp: grey masks in the head's texture layout, one 512 x 1024 panel each, side by side:
brow, beard, lips, skin detail, scalp, warmth. The game packs them into two textures and colours them per player.
Run after build_body.py, which has to be started with a fifth argument so that it leaves _face.npz behind:
  python3 -I build_face.py ../assets"""
import sys, os, math
import numpy as np
from PIL import Image, ImageFilter
OUT = sys.argv[1]; Z = np.load(os.path.join(OUT, '_face.npz')); P, HF, HT, VT, (u0, v0, u1, v1) = Z['P'], Z['headF'], Z['headFT'], Z['VT'], Z['rect']; LIPS = Z['lips']; W, H = 512, 1024
rng = np.random.default_rng(7)
# position of every texel on the head
UVX = np.stack([(VT[:, 0] - u0) / (u1 - u0) * W, (1 - (VT[:, 1] - v0) / (v1 - v0)) * H], 1); POS = np.full((H, W, 3), np.nan); LIP = np.zeros((H, W))
for f, t in zip(HF, HT):
    for tri in ((0, 1, 2), (0, 2, 3)):
        a, b, c = (UVX[t[k]] for k in tri); pa, pb, pc = (P[f[k]] for k in tri); la, lb, lc = (LIPS[f[k]] for k in tri); x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int); x0, y0 = max(x0 - 1, 0), max(y0 - 1, 0); x1, y1 = min(x1 + 2, W), min(y1 + 2, H)
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5); d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9: continue
        l0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d; l1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d; l2 = 1 - l0 - l1; m = (l0 >= -.12) & (l1 >= -.12) & (l2 >= -.12); q = l0[..., None] * pa + l1[..., None] * pb + l2[..., None] * pc; w = POS[y0:y1, x0:x1]; inside = (l0 >= 0) & (l1 >= 0) & (l2 >= 0); put = m & (np.isnan(w[..., 0]) | inside); w[put] = q[put]; LIP[y0:y1, x0:x1][put] = (l0 * la + l1 * lb + l2 * lc)[put]
hole = np.isnan(POS[..., 0]); POS[hole] = [0, -1, 0]
x, y, z = POS[..., 0], POS[..., 1], POS[..., 2]; eye = Z['eye']; ex, ey, ez = eye; ml = Z['mouth']; S = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); ax = np.abs(x)
az = np.degrees(np.arctan2(ax, z - .035))
def noise(sx, sy, ang=0):
    n = rng.random((H + 256, W + 256)); im = Image.fromarray((n * 255).astype(np.uint8)); im = im.resize(((W + 256) * 1, (H + 256) * 1))
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(sx)), float); a = (a - a.mean()) / a.std(); return a[128:128 + H, 128:128 + W]
GX, GY = np.gradient(POS, axis=1), np.gradient(POS, axis=0); GX2, GY2 = (GX ** 2).sum(-1) + 1e-12, (GY ** 2).sum(-1) + 1e-12
def along(d):
    """A direction on the face (x away from the middle, y up, z forward) as a direction in the texture."""
    def f(px, py): v = np.array(d(px, py)) * [np.sign(x[py, px]) or 1, 1, 1]; return float(v @ GX[py, px] / GX2[py, px]), float(v @ GY[py, px] / GY2[py, px])
    return f
def strands(count, length, wide, field, dens, seed, grey=(150, 255)):
    """Short hairs drawn in texture space, following `field` (dx, dy) and kept where `dens` allows."""
    r = np.random.default_rng(seed); from PIL import ImageDraw; im = Image.new('L', (W * 2, H * 2)); d = ImageDraw.Draw(im); ys, xs = np.where(dens > .02); k = r.integers(0, len(ys), count)
    for i in k:
        py, px = ys[i], xs[i]
        if r.random() > dens[py, px]: continue
        fx, fy = field(px, py); n = math.hypot(fx, fy) or 1; l = length * (0.6 + r.random() * .8); a = math.atan2(fy, fx) + r.normal(0, .22); d.line((px * 2, py * 2, (px + math.cos(a) * l) * 2, (py + math.sin(a) * l) * 2), fill=int(r.uniform(*grey)), width=wide)
    return np.asarray(im.resize((W, H), Image.LANCZOS), float) / 255
# ---- brows
t = np.clip((ax - .0105) / .0435, 0, 1); cy = ey + .0168 + .0052 * np.sin(np.pi * np.clip(t * .80 + .04, 0, 1)) - .0036 * t ** 3; half = (.0018 + .0024 * np.sin(np.pi * np.clip(t * .75 + .22, 0, 1))) * (1 - .35 * t); inB = S(1.45, .3, np.abs(y - cy) / half) * (.55 * S(.0095, .0165, ax) + .45 * S(.014, .027, ax)) * S(.0555, .046, ax) * (z > .06)
brow = strands(3600, 8, 1, along(lambda px, py: (1.0, .8 - 1.2 * t[py, px], -.3)), inB, 1); brow = np.clip(brow * .95 + inB * .30, 0, 1)
# ---- eyelashes: a dark rim along the lids, found from the edge the eye sockets were cut out of
E2 = {}
for f in HF:
    for i in range(4): e = tuple(sorted((f[i], f[(i + 1) % 4]))); E2[e] = E2.get(e, 0) + 1
rim = np.array([(P[a] + P[b]) / 2 for (a, b), n in E2.items() if n == 1 and a != b and np.hypot(abs(P[a][0]) - ex, P[a][1] - ey) < .024 and P[a][2] > .09] + [P[a] for (a, b), n in E2.items() if n == 1 and a != b and np.hypot(abs(P[a][0]) - ex, P[a][1] - ey) < .024 and P[a][2] > .09])
near = np.hypot(ax - ex, y - ey) < .030; Q = POS[near]; d = np.full(len(Q), 9.0); up = np.zeros(len(Q))
for i in range(0, len(Q), 4000): D2 = np.linalg.norm(Q[i:i + 4000, None] - rim[None], axis=2); j = D2.argmin(1); d[i:i + 4000] = D2.min(1); up[i:i + 4000] = rim[j][:, 1]
upper = S(ey - .001, ey + .002, up); lash = np.zeros((H, W)); lash[near] = np.maximum(S(.0019, .0006, d) * upper * .95, S(.0012, .0003, d) * (1 - upper) * .5); brow = np.maximum(brow, lash)
# ---- beard: under a line from the sideburn to the corner of the mouth, moustache, chin and throat
my, mz = ml[1], ml[2]; cheek = np.interp(az, [0, 14, 24, 40, 58, 72, 90], [my + .020, my + .019, my + .009, my + .013, my + .026, ey + .004, ey + .012]); under = S(.004, -.006, y - cheek); front = S(90, 80, az); throat = S(my - .092, my - .070, y); side = S(60, 66, az) * S(74, 70, az) * S(ey + .022, ey + .006, y) * S(my, my + .02, y); ears = S(.0735, .0765, ax) * (z < .075) * (y > my); lipgap = S(.55, .2, LIP); nose = S(.006, .002, np.hypot(ax, (y - my - .024)) - .008)
beard = np.clip(np.maximum(under * front * throat, side) * lipgap * (1 - ears), 0, 1); beard *= 1 - .55 * S(my - .004, my - .012, y) * S(my - .030, my - .02, y) * S(.013, .017, ax) * S(.028, .020, ax); beardS = strands(26000, 5, 1, along(lambda px, py: (.15, -1, 0)), beard, 2, (110, 255)); beard = np.clip(beard * .55 + beardS * .75, 0, 1)
lips = S(.10, .42, LIP)
# ---- scalp: one hairline used by every short cut
line = ey + np.interp(az, [0, 18, 34, 46, 55, 61, 66, 71, 78, 86, 92, 98, 106, 118, 135, 150, 180], [.077, .078, .075, .064, .046, .022, -.008, .004, .013, .013, .006, -.012, -.034, -.052, -.062, -.066, -.066]); edge = noise(2.2, 2.2) * .0016 + noise(6, 6) * .0016; scalp = S(-.005, .008, y - line + edge) * (1 - ears); hairs = strands(60000, 5, 1, along(lambda px, py: (.2, -1, 0)), scalp * .9, 3, (120, 255)); scalp = np.clip(scalp * .72 + hairs * .35, 0, 1)
# ---- skin detail and warmth
g = noise(1.1, 1.1) * .035 + noise(3.2, 3.2) * .022 + noise(14, 14) * .02; socket = np.exp(-(((ax - ex) / .017) ** 2 + ((y - ey + .003) / .011) ** 2)) * (z > .07); crease = np.exp(-(((y - (my + .012 - (ax - .020) * 1.0)) / .0028) ** 2)) * S(.016, .020, ax) * S(.034, .028, ax) * (z > .07); fold = np.exp(-(((y - (ey + .044)) / .0016) ** 2)) * S(.03, .015, ax) * .25; det = .5 + g - .16 * socket - .10 * crease - .06 * fold + .03 * np.exp(-((ax / .008) ** 2)) * (z > .13)
ear = S(.074, .080, ax) * (np.abs(y - ey + .01) < .045); warm = np.clip(.42 * np.exp(-(((ax - .040) / .017) ** 2 + ((y - ey + .030) / .017) ** 2)) * (z > .05) + .5 * np.exp(-((ax / .014) ** 2 + ((y - ey + .034) / .012) ** 2)) * (z > .12) + .5 * ear + .12 * np.exp(-((ax / .02) ** 2 + ((y - my + .038) / .012) ** 2)) + noise(9, 9) * .035 + .1, 0, 1)
def spread(a):
    """Bleed values past the edge of the layout so mip levels stay clean."""
    a = a.copy(); m = ~hole
    for _ in range(12):
        s = np.zeros_like(a); n = np.zeros_like(a)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): p = np.pad(a * m, 1); q = np.pad(m.astype(float), 1); s += p[1 + dy:H + 1 + dy, 1 + dx:W + 1 + dx]; n += q[1 + dy:H + 1 + dy, 1 + dx:W + 1 + dx]
        new = (~m) & (n > 0); a[new] = s[new] / n[new]; m |= new
    return a
im = np.hstack([spread(np.clip(a, 0, 1)) for a in (brow, beard, lips, det, scalp, warm)]); Image.fromarray((im * 255).astype(np.uint8), 'L').save(os.path.join(OUT, 'face.webp'), quality=82, method=6); print('face.webp', os.path.getsize(os.path.join(OUT, 'face.webp')))
