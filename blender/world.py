"""Bâtiments, végétation, accessoires. Une case = 2 m, façade principale vers -Y (le sud de la carte)."""
from lib import *
from chars import emblem, FRONT, fletch, STEEL, STEEL_D, GOLD, LEA, LEA_D

ST, ST_L, ST_D = '#b3a78f', '#c9bea6', '#8d8270'
OAK, OAK_D, OAK_L = '#6b4a2c', '#46301c', '#93683e'
PLA = '#dccfae'
THA, THA_D = '#b8954e', '#8f7036'
IRON = '#4a4d52'
SL = BLUE
sway = lambda f: (lambda p: (lambda k: {'sway': k, 'root': 1 - k})(max(0, min(1, f(p)))))
NRM = {'S': 0, 'E': 90, 'N': 180, 'W': 270}


def face(x, y, z, d='S'):
    """Repère de façade : x vers la droite, y vers le haut, z vers l'extérieur."""
    return T(x, y, z) @ R('Z', NRM[d]) @ R('X', 90)


def quoins(m, x, y, z0, z1, s=.34, col=ST_L):
    z = z0; i = 0
    while z < z1 - .05:
        h = min(.30, z1 - z); a, b = (s, s * .62) if i % 2 else (s * .62, s)
        m.box((x, y, z + h / 2), (a, b, h - .02), col, 'rock', bev=.018, var=.08); z += h; i += 1


def door(m, mt, w=1.0, h=1.9, arch=True, col=OAK, stone=True):
    keep = m.xf; m.xf = keep @ mt
    n = 5
    top = lambda x: h - (w / 2 - math.sqrt(max(0, (w / 2) ** 2 - x * x)) if arch else 0)
    for i in range(n):
        x0 = -w / 2 + w * i / n; x1 = x0 + w / n - .012
        m.prism([(x0, 0), (x1, 0), (x1, top(x1)), ((x0 + x1) / 2, top((x0 + x1) / 2)), (x0, top(x0))], .07, T(0, 0, .02), col, 'woodz', var=.14)
    for y in (h * .2, h * .66):
        m.box((0, y, .10), (w * .92, .055, .02), IRON, 'iron', bev=.005)
        for i in range(5): m.sphere((-w * .4 + i * w * .2, y, .113), .016, '#73777d', 'iron', 6, 4)
    m.tube([(w * .3 + .05 * math.cos(a), h * .45 + .05 * math.sin(a), .115) for a in [k * math.pi / 5 for k in range(11)]], .009, 5, IRON, 'iron')
    if stone:
        r = w / 2 + .11; k = 9; yb = h - w / 2 if arch else h
        y = 0; i = 0
        while y < yb - .02:
            hh = min(.27, yb - y)
            for s in (1, -1): m.box((s * (w / 2 + .10), y + hh / 2, .06), (.22 if i % 2 else .28, hh - .015, .20), ST_L, 'rock', bev=.015, var=.08)
            y += hh; i += 1
        if arch:
            for i in range(k):
                a = math.pi * (i + .5) / k; m.box((r * math.cos(a), yb + r * math.sin(a), .06), (.24, math.pi * r / k - .015, .22 if i != k // 2 else .28), ST_L, 'rock', R('Z', math.degrees(a)), .015, .08)
        else: m.box((0, h + .10, .06), (w + .5, .2, .22), OAK, 'woodx', bev=.02)
        m.box((0, .04, .2), (w + .5, .10, .42), ST, 'rock', bev=.02)
    m.xf = keep


def window(m, mt, w=.6, h=.9, arch=False, shut=False, glow=True, frame=ST_L):
    keep = m.xf; m.xf = keep @ mt
    m.box((0, h / 2, .005), (w, h, .03), '#f0b45a' if glow else '#1c2026', 'glow' if glow else 'eye')
    f = 'rock' if frame == ST_L else 'woodz'
    for s in (1, -1): m.box((s * (w / 2 + .05), h / 2, .04), (.10, h + .1, .13), frame, f, bev=.012)
    m.box((0, h + .06, .045), (w + .26, .13, .15), frame, f if f == 'rock' else 'woodx', bev=.014); m.box((0, -.05, .07), (w + .30, .10, .22), frame, f if f == 'rock' else 'woodx', bev=.014)
    m.box((0, h / 2, .03), (.045, h, .05), OAK_D, 'woodz'); m.box((0, h * .62, .03), (w, .04, .05), OAK_D, 'woodx')
    k = 3
    for i in range(1, 2 * k): m.box((-w / 2 + w * i / (2 * k), h / 2, .022), (.008, h, .008), '#26282b', 'iron')
    for i in range(1, 6): m.box((0, h * i / 6, .022), (w, .008, .008), '#26282b', 'iron')
    if shut:
        for s in (1, -1):
            c = V((s * (w * .78 + .12), h / 2, .06)); m.box(c, (w * .5, h, .035), SL, 'team', bev=.008)
            for y in (-.3, .3): m.box(c + V((0, y * h, .025)), (w * .46, .05, .02), IRON, 'iron')
    m.xf = keep


def timber(m, mt, w, h, n=4, brace=True, d=.12, seed=1, mid=True):
    """Pan de bois : hourdis enduit, poteaux, sablières, écharpes."""
    keep = m.xf; m.xf = keep @ mt; b = .13
    m.box((0, h / 2, -d / 2), (w, h, d), PLA, 'plaster')
    for y in ((0 + b / 2, h - b / 2) + ((h * .52,) if mid else ())): m.box((0, y, .015), (w + .04, b, .09), OAK, 'woodx', bev=.012, var=.1)
    for i in range(n + 1):
        x = -w / 2 + b / 2 + (w - b) * i / n; m.box((x, h / 2, .02), (b, h, .10), OAK, 'woodz', bev=.012, var=.1)
    if brace:
        for i in range(n):
            x0 = -w / 2 + b / 2 + (w - b) * i / n; x1 = x0 + (w - b) / n; k = (i + seed) % 3; g = b * .8
            if k == 0: m.beam((x0 + g, b, .012), (x1 - g, h - b, .012), .07, .10, OAK, 'woodz', .008, up=(0, 0, 1))
            elif k == 1: m.beam((x0 + g, h - b, .012), (x1 - g, b, .012), .07, .10, OAK, 'woodz', .008, up=(0, 0, 1))
            else:
                m.beam((x0 + g, b, .010), (x1 - g, h - b, .010), .07, .09, OAK, 'woodz', .008, up=(0, 0, 1)); m.beam((x0 + g, h - b, .016), (x1 - g, b, .016), .07, .09, OAK, 'woodz', .008, up=(0, 0, 1))
    m.xf = keep


def roof(m, mt, L, W, H, mat='roof', col=SL, over=.35, eave=.30, row=.27, seg=.62, gable=None, thick=.055, seed=0):
    """Toit à deux pans en rangs de tuiles. Faîtage selon x du repère, base à z=0."""
    keep = m.xf; m.xf = keep @ mt
    sl = math.hypot(W / 2, H); a = math.atan2(H, W / 2); tot = sl + eave; n = max(3, round(tot / row)); lx = L + 2 * over
    if gable: gable(m)
    for s in (1, -1):
        dy, dz = -math.cos(a) * s * -1, -math.sin(a)      # descente du pan
        rm = M(((1, 0, 0), (0, math.cos(a), math.sin(a) * s), (0, -math.sin(a) * s, math.cos(a)))).to_4x4()
        m.beam((-lx / 2 + .04, 0, H - .07), (-lx / 2 + .04, s * math.cos(a) * tot, H - .07 - math.sin(a) * tot), .07, .15, OAK_D, 'woodz', up=(1, 0, 0)); m.beam((lx / 2 - .04, 0, H - .07), (lx / 2 - .04, s * math.cos(a) * tot, H - .07 - math.sin(a) * tot), .07, .15, OAK_D, 'woodz', up=(1, 0, 0))
        k = max(1, round(lx / seg))
        for j in range(n):
            q = tot * (j + .5) / n; ln = tot / n
            x = -lx / 2; off = (j % 2) * .5
            ed = [-lx / 2] + [-lx / 2 + lx * (i + off) / k for i in range(0 if off else 1, k + (0 if off else 0))] + [lx / 2]
            for x0, x1 in zip(ed, ed[1:]):
                if x1 - x0 < .02: continue
                p = V(((x0 + x1) / 2, s * math.cos(a) * q, H - math.sin(a) * q)) + V((0, s * math.sin(a), math.cos(a))) * (.02 + m.rnd.random() * .012)
                m.box(p, (x1 - x0 - .008, ln * 1.22, thick), col, mat, rm @ R('X', 4 * -s), var=.13 if mat != 'thatch' else .08)
    nn = max(2, round(lx / .34))
    for i in range(nn):
        x = -lx / 2 + lx * (i + .5) / nn; m.cyl((x - lx / nn * .54, 0, H + .02), (x + lx / nn * .54, 0, H + .03), .085, .095, 8, mul(col, .82), mat if mat != 'roof' else 'roof', var=.1)
    m.xf = keep


def gable_stone(L, W, H, col=ST, mat='block', t=.24):
    def f(m):
        for s in (1, -1): m.prism([(-W / 2, 0), (W / 2, 0), (0, H)], t, M(((0, 0, s, s * (L / 2 - t)), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), col, mat)
    return f


def gable_timber(L, W, H):
    def f(m):
        gable_stone(L, W, H, PLA, 'plaster', .12)(m)
        for s in (1, -1):
            x = s * (L / 2 + .01)
            m.beam((x, -W / 2, .07), (x, W / 2, .07), .10, .14, OAK, 'woody', .01); m.beam((x, 0, 0), (x, 0, H - .1), .10, .13, OAK, 'woodz', .01, up=(0, 1, 0))
            for q in (1, -1):
                m.beam((x, q * W / 2 * .98, .05), (x, 0, H - .05), .09, .12, OAK, 'woodz', .01, up=(1, 0, 0)); m.beam((x, q * W * .25, .1), (x, q * W * .25, H * .48), .09, .11, OAK, 'woodz', .01, up=(0, 1, 0)); m.beam((x, q * W * .25, .12), (x, q * .05, H * .55), .08, .10, OAK, 'woodz', .008, up=(1, 0, 0))
            m.beam((x, -W * .27, H * .46), (x, W * .27, H * .46), .09, .11, OAK, 'woody', .01)
    return f


def cone_roof(m, c, r, h, col=SL, mat='roof', seg=16, rows=None, over=.22, fin=True, sides=None):
    c = V(c); R0 = r + over; rows = rows or max(5, round(math.hypot(R0, h) / .26)); seg = sides or seg
    for j in range(rows):
        t0, t1 = j / rows, (j + 1.12) / rows; f = lambda t: max(.02, R0 * (1 - min(1, t)) ** .92)
        rg = [(c + V((0, 0, h * t0 - .02)), f(t0) - .03, f(t0) - .03), (c + V((0, 0, h * t0)), f(t0) + .02, f(t0) + .02), (c + V((0, 0, min(h, h * t1))), f(t1), f(t1))]
        cols = [mul(col, .88 + .24 * m.rnd.random()) for _ in range(seg)]
        vs, cs = [], []
        for cc, a, b in rg:
            for i in range(seg):
                an = 2 * math.pi * (i + .5 * (0 if sides else j % 2)) / seg + (math.pi / seg if sides else 0); vs.append(cc + V((a * math.cos(an), a * math.sin(an), 0))); cs.append(cols[i])
        m.add(vs, [(q * seg + i, q * seg + (i + 1) % seg, (q + 1) * seg + (i + 1) % seg, (q + 1) * seg + i) for q in range(2) for i in range(seg)], cs, mat, smooth=not sides)
    if fin:
        m.cyl(c + V((0, 0, h - .1)), c + V((0, 0, h + .55)), .035, .012, 8, IRON, 'iron'); m.sphere(c + V((0, 0, h + .12)), .085, GOLD, 'gold', 10, 7)


def crenels(m, pts, z, w=.36, h=.42, d=.24, gap=1.9, col=ST_L):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        L = math.hypot(x1 - x0, y1 - y0); n = max(1, round(L / (w * gap))); a = math.degrees(math.atan2(y1 - y0, x1 - x0))
        for i in range(n):
            t = (i + .5) / n; m.box((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z + h / 2), (w, d, h), col, 'rock', R('Z', a), .02, .07); m.box((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z + h + .03), (w + .05, d + .06, .06), mul(col, 1.05), 'rock', R('Z', a), .015, .05)


def flag(m, p, L=1.0, H=.62, pole=1.7, d=(1, 0, 0)):
    p = V(p); d = V(d).normalized(); sd = V((0, 0, 1)).cross(d)
    m.cyl(p, p + V((0, 0, pole)), .028, .020, 8, OAK_D, 'woodz'); m.sphere(p + V((0, 0, pole + .03)), .05, GOLD, 'gold', 8, 6)
    o = p + V((0, 0, pole - .05)); w = sway(lambda q: (q - o).dot(d) / L)
    m.grid(lambda u, v: o + d * (u * L + .02) + V((0, 0, -v * H * (1 - .15 * u))), 12, 5, SL, 'flag', w)
    for s in (1, -1):
        mt = M.Translation(o + d * L * .46 + V((0, 0, -H * .47)) + sd * s * .006) @ M((d, V((0, 0, 1)), sd * s)).transposed().to_4x4()
        emblem(m, mt, H * .33, .004, w)


def banner(m, x, y, z, d='S', w=.7, h=1.7):
    """Bannière verticale pendue à une hampe."""
    f = face(x, y, z, d); keep = m.xf; m.xf = keep @ f
    m.cyl((-w / 2 - .1, 0, .14), (w / 2 + .1, 0, .14), .025, .025, 8, OAK_D, 'woodx')
    for s in (1, -1): m.sphere((s * (w / 2 + .12), 0, .14), .04, GOLD, 'gold', 8, 6); m.box((s * w * .3, 0, .07), (.03, .03, .16), IRON, 'iron')
    sw = sway(lambda p: (-p.y / h) * .35)
    bot = lambda u: 1 - .16 * (1 - abs(u - .5) * 2)
    m.grid(lambda u, v: V(((u - .5) * w, -v * h * (1 if v < 1 else bot(u)), .14 + .02 * math.sin(u * 9))), 8, 8, SL, 'flag', sw)
    for s in (1, -1): m.grid(lambda u, v: V((s * (w / 2 - .05 * u), -v * h, .152 + .02 * math.sin((.5 + s * .5) * 9))), 1, 8, GOLD, 'gold', sw)
    emblem(m, T(0, -h * .40, .165), w * .36, .006, sw); m.xf = keep


def barrel(m, x, y, z=0, r=.24, h=.62, lay=None):
    keep = m.xf; m.xf = keep @ T(x, y, z) @ (R('Z', lay) @ T(0, 0, r) @ R('X', 90) @ T(0, 0, -h / 2) if lay is not None else M.Identity(4))
    m.loft([((0, 0, .02), r * .80, r * .80), ((0, 0, 0), r * .84, r * .84), ((0, 0, h * .25), r * .97, r * .97), ((0, 0, h * .5), r, r), ((0, 0, h * .75), r * .97, r * .97), ((0, 0, h), r * .84, r * .84), ((0, 0, h - .03), r * .78, r * .78)], 14, OAK_L, 'woodz', var=.12)
    for t, k in ((.12, .925), (.32, .995), (.68, .995), (.88, .925)): m.loft([((0, 0, h * t - .018), r * k + .006, r * k + .006), ((0, 0, h * t + .018), r * k + .006, r * k + .006)], 14, IRON, 'iron', caps=(False, False), smooth=False)
    m.xf = keep


def crate(m, x, y, z=0, s=.5, a=0, col='#a37a48'):
    keep = m.xf; m.xf = keep @ T(x, y, z + s / 2) @ R('Z', a); m.box((0, 0, 0), (s * .94,) * 3, col, 'woodx', var=.1); b = .055
    for i in (1, -1):
        for j in (1, -1): m.box((i * s / 2, j * s / 2, 0), (b, b, s), OAK, 'woodz', bev=.006); m.box((i * s / 2, 0, j * s / 2), (b, s, b), OAK, 'woody', bev=.006); m.box((0, i * s / 2, j * s / 2), (s, b, b), OAK, 'woodx', bev=.006)
    for sx, sy in ((1, 0), (-1, 0), (0, 1), (0, -1)): m.beam((sx * s / 2 - sy * s * .4, sy * s / 2 - sx * s * .4, -s * .4), (sx * s / 2 + sy * s * .4, sy * s / 2 + sx * s * .4, s * .4), .02, .05, OAK, 'woodz', up=(sx, sy, 0))
    m.xf = keep


def sack(m, x, y, z=0, k=1.0, col='#b7a27a'):
    m.loft([((x, y, z), .17 * k, .14 * k), ((x, y, z + .06 * k), .21 * k, .18 * k), ((x, y, z + .25 * k), .20 * k, .17 * k), ((x, y, z + .37 * k), .10 * k, .09 * k), ((x, y, z + .41 * k), .05 * k, .05 * k), ((x, y, z + .47 * k), .10 * k, .07 * k)], 12, col, 'cloth', var=.1)


def logs(m, x, y, rows=(4, 3, 2), L=1.8, r=.13, ax='x', z=0):
    rn = m.rnd
    for j, n in enumerate(rows):
        for i in range(n):
            o = (i - (n - 1) / 2) * r * 2.02; zz = z + r + j * r * 1.74; e = rn.uniform(-.08, .08); rr = r * rn.uniform(.88, 1.0)
            p = (V((x - L / 2 + e, y + o, zz)), V((x + L / 2 + e, y + o, zz))) if ax == 'x' else (V((x + o, y - L / 2 + e, zz)), V((x + o, y + L / 2 + e, zz)))
            m.cyl(*p, rr, rr * .95, 10, '#5e4329', 'woodx' if ax == 'x' else 'woody', caps=(False, False), var=.15); d = (p[1] - p[0]).normalized()
            for q, s in ((p[0], -1), (p[1], 1)): m.cyl(q - d * .01, q + d * s * .006, rr * .93, rr * .93, 10, '#c79c66', 'matte', var=.08)


def fence(m, pts, h=.85, step=.9):
    for a, b in zip(pts, pts[1:]):
        a, b = V((*a, 0)), V((*b, 0)); L = (b - a).length; n = max(1, round(L / step))
        for i in range(n + 1):
            p = a.lerp(b, i / n); m.cyl(p - V((0, 0, .1)), p + V((m.rnd.uniform(-.03, .03), 0, h + m.rnd.uniform(-.06, .06))), .045, .038, 7, OAK, 'woodz', var=.12)
        for z in (.35, .68): m.beam(a + V((0, 0, h * z)), b + V((0, 0, h * z + m.rnd.uniform(-.04, .04))), .035, .075, OAK_L, 'woodx' if abs(b.x - a.x) > abs(b.y - a.y) else 'woody', .008, var=.12)


def ground(m, w, h, col='#7c6847', seed=0):
    """Sol battu irrégulier sous le bâtiment."""
    n = 28; vs = [V((0, 0, .035))]
    for r, z in ((.80, .035), (1.0, -.02)):
        for i in range(n):
            a = 2 * math.pi * i / n; ca, sa = math.cos(a), math.sin(a); k = 1 - .05 * math.sin(i * 2.3 + seed) - .04 * math.sin(i * 5.1)
            vs.append(V((w / 2 * r * k * math.copysign(abs(ca) ** .45, ca), h / 2 * r * k * math.copysign(abs(sa) ** .45, sa), z)))
    m.add(vs, [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)] + [(1 + i, 1 + n + i, 1 + n + (i + 1) % n, 1 + (i + 1) % n) for i in range(n)], col, 'hay')
    for i in range(int(w * h * .5)):
        x, y = m.rnd.uniform(-.45, .45) * w, m.rnd.uniform(-.45, .45) * h; r = m.rnd.uniform(.03, .08); m.sphere((x, y, .03), (r, r * .8, r * .5), '#8f8674', 'rock', 6, 4, var=.15)


def chimney(m, x, y, z0, z1, w=.55, d=.45):
    m.box((x, y, (z0 + z1) / 2), (w, d, z1 - z0), ST_D, 'block'); m.box((x, y, z1), (w + .14, d + .14, .12), ST_L, 'rock', bev=.02)
    for s in (-1, 1): m.cyl((x + s * w * .22, y, z1), (x + s * w * .22, y, z1 + .28), .085, .075, 8, '#9a5a3c', 'plaster')


def torch(m, mt):
    keep = m.xf; m.xf = keep @ mt
    m.beam((0, 0, .02), (0, .10, .16), .03, .03, IRON, 'iron', up=(1, 0, 0)); m.cyl((0, .02, .14), (0, .34, .20), .022, .032, 8, OAK_D, 'woodz'); m.cyl((0, .28, .188), (0, .38, .208), .048, .056, 8, IRON, 'iron')
    m.loft([((0, .36, .205), .04, .04, (0, 1, 0)), ((0, .44, .21), .055, .055, (0, 1, 0)), ((0, .56, .215), .028, .028, (0, 1, 0)), ((0, .66, .22), .003, .003, (0, 1, 0))], 8, '#ff9a38', 'glow', sway(lambda p: (p.y - .36) * 1.2)); m.xf = keep


# ============================================================ bâtiments
def hall():
    m = MB(21); ground(m, 8, 8, '#8a7a5c')
    # logis principal en pierre
    X, Y0, Y1, Z = 3.25, -1.35, 3.3, 3.7; cy = (Y0 + Y1) / 2; W = Y1 - Y0
    m.box((0, cy, .25), (2 * X + .3, W + .3, .6), ST_D, 'block', bev=.06); m.box((0, cy, Z / 2 + .2), (2 * X, W, Z - .2), ST, 'block')
    m.box((0, cy, 2.02), (2 * X + .12, W + .12, .12), ST_L, 'rock', bev=.03); m.box((0, cy, Z + .06), (2 * X + .22, W + .22, .18), ST_L, 'rock', bev=.04)
    for x in (-X, X):
        for y in (Y0, Y1): quoins(m, x, y, .5, Z)
    roof(m, T(0, cy, Z + .1), 2 * X, W, 3.1, gable=gable_stone(2 * X, W, 3.1), over=.18, eave=.34)
    for s in (1, -1):
        for x in (2.35,):
            window(m, face(s * x, Y0, .95), .62, .85); window(m, face(s * x, Y0, 2.40), .55, .95, shut=False)
        for y in (cy - 1.1, cy + 1.1):
            d = 'E' if s > 0 else 'W'; window(m, face(s * X, y, .95, d), .62, .85); window(m, face(s * X, y, 2.40, d), .55, .95)
        window(m, face(s * (X + .0), cy, Z + .75, 'E' if s > 0 else 'W'), .5, .8); m.box((s * (X + .06), cy, 1.7), (.26, .42, 3.3), ST_L, 'block', bev=.03); m.box((s * (X + .06), cy, 3.42), (.22, .38, .26), ST_L, 'rock', R('Y', s * 25), .02)
        # lucarnes
        for y0, sg in ((Y0 + .62, -1),):
            x = s * 2.1; keep = m.xf; m.xf = T(x, y0, Z + .55); m.box((0, .35, .35), (.82, 1.0, .95), PLA, 'plaster'); timber(m, face(0, -.15, -.10), .86, .95, 1, False, .06, mid=False); window(m, face(0, -.17, .10), .36, .52, frame=OAK)
            roof(m, T(0, .5, .84) @ R('Z', 90), 1.5, .92, .62, over=.12, eave=.14, row=.22, seg=.5, gable=gable_stone(1.5, .92, .62, PLA, 'plaster', .08)); m.xf = keep
    for i in (1, -1): chimney(m, i * 2.7, cy + .9, Z + .6, Z + 3.5)
    # échauguettes d'angle
    for s in (1, -1):
        c = V((s * X, Y0, 0)); m.loft([(c + V((0, 0, 2.0)), .08, .08), (c + V((0, 0, 2.35)), .36, .36), (c + V((0, 0, 2.6)), .52, .52), (c + V((0, 0, 2.62)), .58, .58), (c + V((0, 0, 2.74)), .58, .58), (c + V((0, 0, 2.76)), .53, .53), (c + V((0, 0, 4.7)), .53, .53), (c + V((0, 0, 4.72)), .62, .62), (c + V((0, 0, 4.86)), .62, .62)], 16, ST_L, 'block')
        for a in (-150, -90, -30): m.box(c + V((.535 * math.cos(rad(a)), .535 * math.sin(rad(a)), 3.75)), (.10, .05, .62), '#17130f', 'matte', R('Z', a + 90))
        cone_roof(m, c + V((0, 0, 4.84)), .58, 1.9, seg=14)
    # beffroi
    B, by = 1.2, -2.05; H = 7.0
    m.box((0, by, .3), (2 * B + .34, 2 * B + .34, .7), ST_D, 'block', bev=.06); m.box((0, by, H / 2 + .2), (2 * B, 2 * B, H - .2), ST, 'block')
    for sx in (-B, B):
        for sy in (-B, B): quoins(m, sx, by + sy, .6, H, .40)
    for z in (3.0, 5.15): m.box((0, by, z), (2 * B + .16, 2 * B + .16, .14), ST_L, 'rock', bev=.03)
    door(m, face(0, by - B, .28), 1.25, 2.15)
    for i in range(3): m.box((0, by - B - .32 - i * .26, .20 - i * .07), (2.3 - i * .0, .52, .14), ST_L, 'rock', bev=.025)
    window(m, face(0, by - B, 3.45), .62, 1.05); window(m, face(-B, by, 3.45, 'W'), .5, 1.05); window(m, face(B, by, 3.45, 'E'), .5, 1.05)
    banner(m, -.92, by - B, 5.0, 'S', .50, 1.75); banner(m, .92, by - B, 5.0, 'S', .50, 1.75)
    for s in (1, -1): torch(m, face(s * 1.0, by - B, 1.75))
    # horloge
    for d, (x, y) in {'S': (0, by - B), 'W': (-B, by), 'E': (B, by)}.items():
        k = m.xf; m.xf = face(x, y, 5.95, d); m.cyl((0, 0, 0), (0, 0, .07), .56, .54, 24, ST_L, 'rock'); m.cyl((0, 0, .06), (0, 0, .09), .46, .46, 24, '#efe6cf', 'plaster')
        m.tube([(.46 * math.cos(a), .46 * math.sin(a), .085) for a in [i * math.pi / 12 for i in range(25)]], .028, 6, GOLD, 'gold')
        for i in range(12): a = i * math.pi / 6; m.box((.37 * math.cos(a), .37 * math.sin(a), .095), (.09, .028, .012), '#2a2420', 'matte', R('Z', math.degrees(a)))
        m.beam((0, 0, .105), (.10, .20, .105), .03, .014, '#1c1916', 'iron', up=(0, 0, 1)); m.beam((0, 0, .11), (-.30, .10, .11), .022, .014, '#1c1916', 'iron', up=(0, 0, 1)); m.sphere((0, 0, .11), .035, GOLD, 'gold', 8, 5); m.xf = k
    # chambre des cloches
    for x in (-B + .1, B - .1):
        for y in (-B + .1, B - .1):
            m.box((x, by + y, H + .2), (.32, .32, .5), ST_L, 'rock', bev=.03)
            m.box((x * .92, by + y * .92, H + 1.0), (.24, .24, 1.6), OAK, 'woodz', bev=.02)
    m.box((0, by, H + .12), (2 * B + .3, 2 * B + .3, .2), ST_L, 'rock', bev=.04); m.box((0, by, H + .36), (2 * B - .4, 2 * B - .2, .1), OAK, 'woodx')
    for s in (1, -1): m.box((0, by + s * 1.02, H + .70), (1.8, .08, .10), OAK, 'woodx', bev=.01); m.box((s * 1.02, by, H + .70), (.08, 1.8, .10), OAK, 'woody', bev=.01); m.box((0, by + s * 1.0, H + 1.72), (2.3, .2, .2), OAK, 'woodx', bev=.02); m.box((s * 1.0, by, H + 1.72), (.2, 2.3, .2), OAK, 'woody', bev=.02)
    m.loft([((0, by, H + .82), .46, .46), ((0, by, H + .86), .44, .44), ((0, by, H + 1.02), .34, .34), ((0, by, H + 1.32), .27, .27), ((0, by, H + 1.48), .17, .17), ((0, by, H + 1.54), .04, .04)], 18, '#a77d34', 'gold'); m.sphere((0, by, H + .80), .08, IRON, 'iron', 8, 6); m.beam((-1, by, H + 1.6), (1, by, H + 1.6), .12, .12, OAK_D, 'woodx')
    cone_roof(m, (0, by, H + 1.8), 1.32 * 1.15, 3.1, sides=4, over=.40); flag(m, (0, by, H + 4.9), 1.15, .7, 1.45)
    # abords
    barrel(m, 2.2, -1.85); barrel(m, 2.65, -1.75, r=.2, h=.5); crate(m, -2.2, -1.8, s=.55, a=12); crate(m, -2.7, -1.75, s=.42, a=-20); sack(m, -2.35, -2.35)
    for s in (1, -1):      # bornes et haies basses
        m.box((s * 1.75, -3.45, .28), (.34, .34, .62), ST_L, 'rock', bev=.05); m.sphere((s * 1.75, -3.45, .70), .17, ST_L, 'rock', 12, 8)
        flag(m, (s * 3.4, -3.3, 0), .85, .55, 2.9)
    return m


def tower():
    m = MB(22); ground(m, 4, 4, '#85765a'); H = 6.1
    m.loft([((0, 0, -.1), 1.78, 1.78), ((0, 0, .5), 1.66, 1.66), ((0, 0, .55), 1.55, 1.55), ((0, 0, H * .5), 1.42, 1.42), ((0, 0, H), 1.36, 1.36)], 28, ST, 'block')
    for z in (2.5, 4.3): m.loft([((0, 0, z - .07), 1.44, 1.44), ((0, 0, z - .05), 1.53, 1.53), ((0, 0, z + .05), 1.53, 1.53), ((0, 0, z + .07), 1.42, 1.42)], 28, ST_L, 'rock', caps=(False, False))
    door(m, face(0, -1.49, .1), .85, 1.8)
    m.box((0, -1.78, .04), (1.5, .6, .12), ST_L, 'rock', bev=.03)
    for a, z in ((-140, 1.6), (-40, 1.6), (180, 1.9), (-90, 3.3), (0, 3.2), (180, 3.4), (90, 3), (-135, 5.0), (-45, 5.0), (45, 5.0), (135, 5.0)):
        r = 1.47 - z * .018; c = V((r * math.cos(rad(a)), r * math.sin(rad(a)), z)); rz = R('Z', a + 90)
        m.box(c, (.09, .10, .75), '#120f0c', 'matte', rz); m.box(c, (.26, .09, .09), '#120f0c', 'matte', rz)
        for s in (1, -1): m.box(c + rz @ V((s * .16, 0, .0)), (.12, .10, .95), ST_L, 'rock', rz, .012)
    n = 18
    for i in range(n):      # mâchicoulis
        a = 360 * i / n; d = V((math.cos(rad(a)), math.sin(rad(a)), 0)); rz = R('Z', a)
        m.box(d * 1.45 + V((0, 0, H - .28)), (.26, .17, .22), ST_L, 'rock', rz, .02); m.box(d * 1.55 + V((0, 0, H - .06)), (.46, .17, .24), ST_L, 'rock', rz, .02)
    m.loft([((0, 0, H + .04), 1.0, 1.0), ((0, 0, H + .04), 1.80, 1.80), ((0, 0, H + .24), 1.80, 1.80), ((0, 0, H + .24), 1.76, 1.76), ((0, 0, H + .72), 1.76, 1.76), ((0, 0, H + .72), 1.52, 1.52), ((0, 0, H + .26), 1.52, 1.52), ((0, 0, H + .26), .05, .05)], 28, ST, 'block', smooth=False)
    for i in range(12):
        a = 30 * i + 15; d = V((math.cos(rad(a)), math.sin(rad(a)), 0)); m.box(d * 1.64 + V((0, 0, H + .95)), (.27, .46, .50), ST_L, 'rock', R('Z', a), .025, .08); m.box(d * 1.64 + V((0, 0, H + 1.22)), (.33, .52, .07), mul(ST_L, 1.05), 'rock', R('Z', a), .015)
    for i in range(6):
        a = 60 * i; d = V((math.cos(rad(a)), math.sin(rad(a)), 0)); m.beam(d * 1.36 + V((0, 0, H + .26)), d * 1.36 + V((0, 0, H + 2.1)), .13, .13, OAK, 'woodz', .015); m.beam(d * 1.36 + V((0, 0, H + 1.6)), d * .8 + V((0, 0, H + 2.15)), .08, .08, OAK, 'woodz')
    m.loft([((0, 0, H + 2.02), 1.46, 1.46), ((0, 0, H + 2.16), 1.46, 1.46)], 18, OAK, 'woodx'); cone_roof(m, (0, 0, H + 2.14), 1.45, 2.5, seg=20, over=.34); flag(m, (0, 0, H + 4.6), .95, .58, 1.35)
    banner(m, 0, -1.40, 4.15, 'S', .62, 1.45); torch(m, face(.72, -1.36, 1.6)); torch(m, face(-.72, -1.36, 1.6))
    barrel(m, 1.45, -1.35); crate(m, -1.5, -1.45, s=.42, a=30)
    m.box((-.0, .0, H + .5), (.5, .35, .45), '#a37a48', 'woodx', bev=.02); rn = m.rnd
    for i in range(14): x, y = rn.uniform(-.2, .2), rn.uniform(-.12, .12); m.cyl((x, y, H + .5), (x * 1.3, y * 1.4, H + 1.25), .008, .008, 5, '#c9b07c', 'woodz')
    return m


def farm():
    m = MB(23); ground(m, 4, 4, '#6f5836'); keep = m.xf
    m.xf = T(-.55, .88, 0); L, W, Z = 2.5, 1.75, 1.75
    m.box((0, 0, .2), (L + .12, W + .12, .55), ST_D, 'block', bev=.05); m.box((0, 0, Z / 2 + .2), (L, W, Z - .2), PLA, 'plaster')
    timber(m, face(0, -W / 2, .42), L, Z - .42, 4, True, .06, 1); timber(m, face(-L / 2, 0, .42, 'W'), W, Z - .42, 3, True, .06, 2); timber(m, face(L / 2, 0, .42, 'E'), W, Z - .42, 3, True, .06, 0); timber(m, face(0, W / 2, .42, 'N'), L, Z - .42, 4, True, .06, 2)
    door(m, face(.32, -W / 2 - .03, .05), .72, 1.55, False, stone=False); m.box((.32, -W / 2 - .06, 1.64), (.95, .12, .12), OAK_D, 'woodx', bev=.01)
    window(m, face(-.62, -W / 2 - .03, .85), .42, .46, shut=True, frame=OAK); window(m, face(-L / 2 - .03, 0, .85, 'W'), .4, .46, frame=OAK)
    roof(m, T(0, 0, Z), L, W, 1.55, 'thatch', THA, over=.30, eave=.42, row=.22, seg=.34, thick=.15, gable=gable_timber(L, W, 1.55))
    for i in range(9): x = -L / 2 - .2 + i * .36; m.beam((x, -.13, Z + 1.55), (x + .1, .13, Z + 1.72), .035, .035, OAK, 'woody'); m.beam((x, .13, Z + 1.55), (x + .1, -.13, Z + 1.72), .035, .035, OAK, 'woody')
    chimney(m, .85, .35, Z + .3, Z + 2.0, .42, .38); m.xf = keep
    # champ de blé ondulant
    rn = m.rnd; w = sway(lambda p: p.z * .45)
    for j in range(7):
        y = -1.72 + j * .235
        m.box((-.25, y, .03), (2.95, .13, .08), '#5a452a', 'hay', var=.1)
        for i in range(24):
            x = -1.68 + i * .122 + rn.uniform(-.04, .04); h = rn.uniform(.48, .64); a = rn.uniform(0, 3.14); c, s = math.cos(a) * .045, math.sin(a) * .045; o = V((rn.uniform(-.05, .05), rn.uniform(-.05, .05), 0)); p = V((x, y + rn.uniform(-.03, .03), .04)); cl = mix('#c79a3a', '#e0bd5a', rn.random())
            m.add([p + V((-c, -s, 0)), p + V((c, s, 0)), p + o + V((c * .9, s * .9, h * .72)), p + o * 1.6 + V((0, 0, h)), p + o + V((-c * .9, -s * .9, h * .72))], [(0, 1, 2, 3, 4)], [mul('#8f7a35', .8), mul('#8f7a35', .8), cl, cl, cl], 'thatch', w)
    fence(m, [(-1.85, -.05), (-1.85, -1.85), (1.4, -1.85)]); fence(m, [(1.85, -1.2), (1.85, 1.8), (.9, 1.8)])
    for k, (r, h) in enumerate(((.52, .0), )):
        m.loft([((1.28, .65, 0), .50, .50), ((1.28, .65, .3), .56, .56), ((1.28, .65, .75), .46, .46), ((1.28, .65, 1.15), .22, .22), ((1.28, .65, 1.32), .03, .03)], 14, THA, 'thatch', var=.05); m.cyl((1.28, .65, 1.1), (1.28, .65, 1.6), .025, .02, 6, OAK, 'woodz')
    # charrette, courges, seau
    m.xf = T(1.32, -.75, .42) @ R('Z', -62) @ R('Y', -7); m.box((0, 0, 0), (1.0, .56, .05), OAK_L, 'woodx')
    for s in (1, -1):
        m.box((0, s * .28, .14), (1.0, .03, .24), OAK_L, 'woodx', bev=.006); m.beam((.4, s * .2, 0), (1.2, s * .2, -.05), .04, .05, OAK, 'woodx'); m.loft([(V((-.05, s * .36 + q, -.1)), r, r, (0, 1, 0)) for q, r in ((-.02, .25), (-.02, .30), (.02, .30), (.02, .25), (-.02, .25))], 18, OAK, 'woodz', caps=(False, False), smooth=False)
        for k in range(6): a = k * math.pi / 3; m.beam((-.05, s * .36, -.1), (-.05 + .27 * math.cos(a), s * .36, -.1 + .27 * math.sin(a)), .025, .03, OAK, 'woodz', up=(0, 1, 0))
    m.sphere((-.05, 0, .10), (.42, .24, .20), THA, 'thatch', 12, 7); m.xf = keep
    for x, y, r in ((.75, -.02, .11), (.98, .02, .09), (.86, -.2, .08)): m.sphere((x, y, r * .8), (r, r, r * .8), '#c96f22', 'matte', 12, 7, lambda p, n: p * (1 - .08 * abs(math.sin(math.atan2(n.y, n.x) * 4))))
    return m


def barracks():
    m = MB(24); ground(m, 6, 6, '#88765a'); L, W, Z1, Z2, cy = 5.3, 2.6, 2.1, 3.9, 1.35
    m.box((0, cy, .2), (L + .24, W + .24, .55), ST_D, 'block', bev=.05); m.box((0, cy, Z1 / 2 + .1), (L, W, Z1 - .1), ST, 'block')
    for x in (-L / 2, L / 2):
        for y in (cy - W / 2, cy + W / 2): quoins(m, x, y, .45, Z1)
    ov = .16
    for i in range(12): x = -L / 2 + .2 + i * (L - .4) / 11; m.box((x, cy, Z1 + .06), (.13, W + .62, .15), OAK_D, 'woody', bev=.015)
    m.box((0, cy, Z1 + .5), (L + .1, W + .1, .8), PLA, 'plaster'); LL, WW = L + 2 * ov, W + 2 * ov; h = Z2 - Z1 - .14
    for d, x, y, w, n, sd in (('S', 0, cy - WW / 2, LL, 8, 0), ('N', 0, cy + WW / 2, LL, 8, 1), ('W', -LL / 2, cy, WW, 4, 2), ('E', LL / 2, cy, WW, 4, 1)): timber(m, face(x, y, Z1 + .14, d), w, h, n, True, .12, sd)
    roof(m, T(0, cy, Z2), LL, WW, 2.0, gable=gable_timber(LL, WW, 2.0), over=.32, eave=.36)
    door(m, face(0, cy - W / 2, .08), 1.35, 1.9)
    for s in (1, -1): window(m, face(s * 1.75, cy - W / 2, .85), .5, .72); window(m, face(s * 1.45, cy - WW / 2 - .02, Z1 + .62), .46, .62, shut=False, frame=OAK); banner(m, s * 2.35, cy - WW / 2, Z2 - .62, 'S', .52, 1.35); torch(m, face(s * .98, cy - W / 2, 1.35))
    window(m, face(-L / 2, cy, .85, 'W'), .5, .72); window(m, face(-LL / 2 - .02, cy, Z1 + .62, 'W'), .46, .62, frame=OAK); chimney(m, 1.9, cy + .6, Z2 + .5, Z2 + 2.6)
    # enseigne aux armes sur le pignon de façade
    m.xf = face(0, cy - WW / 2 - .02, Z1 + .95); m.prism([(-.36, .42), (.36, .42), (.36, -.05), (.20, -.38), (0, -.52), (-.20, -.38), (-.36, -.05)], .07, T(0, 0, .04), SL, 'team', smooth=False); emblem(m, T(0, .02, .11), .28, .02); m.xf = M.Identity(4)
    for s in (1, -1): m.beam((s * .52, cy - WW / 2 - .1, Z1 + .32), (-s * .52, cy - WW / 2 - .1, Z1 + 1.55), .03, .025, STEEL, 'steel', up=(0, 1, 0)); m.box((s * .38, cy - WW / 2 - .1, Z1 + .49), (.22, .04, .035), GOLD, 'gold', R('Y', s * 40), .008)
    # cour d'exercice
    for s in (1, -1): fence(m, [(s * 2.8, -.3), (s * 2.8, -2.75), (s * 1.0, -2.75)], .95, .85)
    x, y = -1.65, -1.55         # mannequin
    m.cyl((x, y, 0), (x, y, 1.75), .06, .05, 8, OAK, 'woodz'); m.beam((x - .62, y, 1.32), (x + .62, y, 1.32), .07, .07, OAK, 'woodx'); m.loft([((x, y, .78), .16, .14), ((x, y, 1.0), .20, .17), ((x, y, 1.35), .22, .17), ((x, y, 1.46), .08, .08)], 12, '#a88a52', 'thatch'); m.sphere((x, y, 1.62), (.13, .13, .15), '#b89a62', 'cloth', 12, 8)
    m.loft([((x, y, 1.62), .145, .145), ((x, y, 1.72), .14, .14), ((x, y, 1.80), .07, .07), ((x, y, 1.83), .01, .01)], 14, STEEL_D, 'steel'); m.prism([(-.2, .22), (.2, .22), (.2, -.02), (0, -.26), (-.2, -.02)], .03, T(x + .55, y - .06, 1.28) @ R('X', 90), SL, 'team')
    x, y = 1.75, -1.45          # cible
    m.xf = T(x, y, .95) @ R('Z', -14) @ R('X', 78); m.cyl((0, 0, -.12), (0, 0, .06), .55, .55, 24, THA, 'thatch')
    for r, c in ((.52, '#e8dfc8'), (.40, SL), (.27, '#e8dfc8'), (.13, '#c9a227')): m.cyl((0, 0, .06), (0, 0, .066 + (.6 - r) * .02), r, r, 24, c, 'cloth' if c != SL else 'team')
    for a, b in ((.1, .07), (-.16, .2)): m.cyl((a, b, .02), (a + .04, b + .02, .55), .007, .007, 5, '#c9b07c', 'woodz'); fletch(m, V((a + .036, b + .018, .46)), V((0, 0, 1)), 'root', '#e9e2d0')
    m.xf = M.Identity(4)
    for s in (1, -1): m.beam((x + s * .42, y + .05, 0), (x + s * .1, y + .15, 1.55), .06, .06, OAK, 'woodz')
    m.beam((x, y + .75, 0), (x, y + .18, 1.5), .06, .06, OAK, 'woodz')
    x, y = -.0, -.42            # râtelier d'armes
    x = -2.35
    for s in (1, -1): m.beam((x + s * .32 , y, 0), (x + s * .32, y, 1.05), .07, .07, OAK, 'woodz', .008)
    for z in (.4, .98): m.box((x, y, z), (.85, .09, .07), OAK, 'woodx', bev=.008)
    for i in range(5):
        xx = x - .30 + i * .15; m.cyl((xx, y - .16, .02), (xx, y + .06, 1.85), .016, .014, 7, OAK_L, 'woodz'); m.loft([((xx, y + .06, 1.83), .015, .012), ((xx, y + .07, 1.92), .038, .008), ((xx, y + .085, 2.12), .001, .001)], 6, STEEL, 'steel', smooth=False)
    barrel(m, 2.35, -.35); barrel(m, 1.95, -.2, r=.2, h=.52); crate(m, .95, -.25, s=.45, a=18); flag(m, (1.0, -2.75, 0), .8, .5, 2.6); flag(m, (-1.0, -2.75, 0), .8, .5, 2.6)
    return m


def depot():
    m = MB(25); ground(m, 4, 4, '#8a7757'); Z = 2.15
    for x in (-1.55, 0, 1.55):
        for y in (-1.3, 1.3):
            m.box((x, y, .16), (.36, .36, .36), ST_L, 'rock', bev=.04); m.beam((x, y, .3), (x, y, Z), .17, .17, OAK, 'woodz', .02)
            for s in (1, -1):
                if abs(x + s * .5) < 1.6: m.beam((x + s * .05, y, Z - .62), (x + s * .55, y, Z - .06), .08, .09, OAK, 'woodz', .008, up=(0, 1, 0))
            m.beam((x, y - math.copysign(.05, y), Z - .62), (x, y - math.copysign(.6, y), Z - .02), .08, .09, OAK, 'woodz', .008, up=(1, 0, 0))
    for y in (-1.3, 1.3): m.box((0, y, Z + .07), (3.6, .18, .19), OAK, 'woodx', bev=.02)
    for x in (-1.55, 0, 1.55): m.box((x, 0, Z + .10), (.16, 3.0, .18), OAK, 'woody', bev=.02)
    roof(m, T(0, 0, Z + .18), 3.3, 2.9, 1.45, gable=gable_timber(3.3, 2.9, 1.45), over=.28, eave=.32)
    m.box((0, .55, .09), (3.0, 1.35, .10), OAK_L, 'woodx', bev=.01)
    logs(m, -.72, .68, (5, 4, 3, 2), 1.35, .13, 'y', .14)
    crate(m, .55, .85, .14, .52, 6); crate(m, 1.12, .9, .14, .5, -8); crate(m, .82, .88, .66, .45, 22); barrel(m, 1.25, .28, .14); sack(m, .45, .25, .14); sack(m, .82, .22, .14, .9); sack(m, .62, .32, .42, .85)
    m.box((-.45, -.95, .28), (.75, .46, .36), OAK, 'woodx', bev=.02)            # coffre
    for x in (-.72, -.18): m.box((x, -.95, .28), (.05, .49, .39), IRON, 'iron', bev=.005)
    m.box((-.45, -.70, .62), (.75, .05, .42), OAK, 'woodx', R('X', -14), .015); rn = m.rnd
    for i in range(70): m.cyl(*((lambda p: (p, p + V((rn.uniform(-.004, .004), rn.uniform(-.004, .004), .012))))(V((-.45 + rn.uniform(-.32, .32), -.95 + rn.uniform(-.18, .18), .45 + rn.uniform(0, .07))))), .035, .035, 8, '#f0c544', 'gold')
    m.cyl((1.0, -1.1, 0), (1.0, -1.1, 1.05), .045, .035, 8, OAK, 'woodz'); m.beam((.62, -1.1, 1.05), (1.38, -1.1, 1.05), .04, .05, OAK, 'woodx')   # balance
    for s in (1, -1):
        c = V((1.0 + s * .36, -1.1, .55)); m.loft([(c, .14, .14), (c + V((0, 0, .03)), .16, .16)], 12, GOLD, 'gold')
        for a in (0, 120, 240): m.cyl(c + V((.15 * math.cos(rad(a)), .15 * math.sin(rad(a)), .03)), (1.0 + s * .36, -1.1, 1.04), .004, .004, 4, IRON, 'iron')
    m.sphere((1.36, -1.1, .62), (.09, .09, .06), '#f0c544', 'gold', 8, 5); flag(m, (-1.75, -1.72, 0), .75, .48, 2.7); banner(m, 0, -1.40, Z - .22, 'S', .55, .8); logs(m, .35, -1.72, (2, 1), .95, .09)
    return m


def forge():
    m = MB(26); ground(m, 6, 6, '#6b5f4e'); L, W, Z, cy = 5.0, 3.0, 2.5, 1.1; y0 = cy - W / 2
    m.box((0, cy + .1, .06), (L + .3, W + .2, .16), ST_D, 'rock', bev=.04)
    m.box((0, cy + W / 2 - .15, Z / 2), (L, .3, Z), ST, 'block'); m.box((-L / 2 + .15, cy, Z / 2), (.3, W, Z), ST, 'block'); m.box((L / 2 - .15, cy, Z / 2), (.3, W, Z), ST, 'block')
    m.box((1.55, y0 + .15, Z / 2), (1.9, .3, Z), ST, 'block'); m.box((-.95, y0 + .15, Z - .16), (3.2, .3, .34), OAK, 'woodx', bev=.03); m.beam((-.95, y0 + .15, 0), (-.95, y0 + .15, Z - .3), .2, .2, OAK, 'woodz', .02)
    for x in (-L / 2, L / 2):
        for y in (y0, cy + W / 2): quoins(m, x, y, .1, Z - .25)
    m.box((0, cy + W / 2 - .32, 1.2), (L - .6, .02, 2.3), '#3b342d', 'block')
    roof(m, T(0, cy, Z), L, W, 1.9, gable=gable_stone(L, W, 1.9), over=.22, eave=.42)
    # cheminée massive et foyer
    m.box((1.95, cy + .7, 2.9), (1.25, 1.1, 5.8), ST_D, 'block', bev=.03); m.box((1.95, cy + .7, 5.85), (1.45, 1.3, .16), ST_L, 'rock', bev=.03); m.box((1.95, cy + .7, 6.05), (1.05, .9, .3), ST_D, 'block', bev=.02); m.box((1.95, cy + .7, 6.21), (.75, .6, .03), '#ff8a30', 'glow')
    m.box((-1.35, cy + .55, .45), (1.35, 1.0, .85), ST_D, 'block', bev=.03); m.box((-1.35, cy + .5, .92), (1.0, .7, .1), '#2a211b', 'rock')
    for i in range(34): p = V((-1.35 + m.rnd.uniform(-.42, .42), cy + .5 + m.rnd.uniform(-.28, .28), .97 + m.rnd.random() * .05)); m.sphere(p, m.rnd.uniform(.04, .075), '#ff7a22' if m.rnd.random() < .6 else '#2b2320', 'glow' if m.rnd.random() < .6 else 'rock', 6, 4)
    m.loft([((-1.35, cy + .62, 1.75), .78, .58), ((-1.35, cy + .7, 2.3), .45, .40), ((-1.35, cy + .75, 2.6), .35, .32)], 4, '#5b5148', 'block', smooth=False)
    door(m, face(1.55, y0, .06), .9, 1.75); banner(m, 2.22, y0, 1.85, 'S', .36, 1.0); window(m, face(-L / 2, cy, 1.0, 'W'), .55, .7)
    # enclume sur billot
    x, y = -.95, -1.05; m.cyl((x, y, 0), (x, y, .55), .27, .24, 14, OAK, 'woodz'); m.loft([((x, y, .55), .17, .11), ((x, y, .60), .16, .10), ((x, y, .66), .085, .06), ((x, y, .74), .085, .06), ((x, y, .79), .20, .085), ((x, y, .88), .21, .088)], 12, '#5a5f66', 'steel', smooth=False, expo=.4); m.loft([((x - .18, y, .84), .04, .075, (-1, 0, 0)), ((x - .30, y, .845), .032, .055, (-1, 0, 0)), ((x - .44, y, .86), .006, .008, (-1, 0, 0))], 10, '#5a5f66', 'steel')
    m.beam((x + .05, y - .02, .895), (x + .55, y + .1, .905), .03, .03, '#ff9a3c', 'glow'); m.beam((x + .02, y + .09, .91), (x + .1, y - .32, .93), .028, .028, OAK, 'woody'); m.box((x + .02, y + .1, .925), (.16, .07, .07), '#54585d', 'iron', bev=.01)
    # meule, auge, charbon, râtelier
    x, y = .55, -1.55
    for s in (1, -1): m.beam((x + s * .22, y - .25, 0), (x + s * .16, y, .72), .07, .07, OAK, 'woodz'); m.beam((x + s * .22, y + .25, 0), (x + s * .16, y, .72), .07, .07, OAK, 'woodz')
    m.cyl((x - .06, y, .70), (x + .06, y, .70), .36, .36, 24, '#a8a294', 'rock'); m.cyl((x - .3, y, .70), (x + .34, y, .70), .025, .025, 8, IRON, 'iron')
    m.box((-2.2, -1.15, .28), (.62, 1.25, .5), OAK_L, 'woody', bev=.02); m.box((-2.2, -1.15, .50), (.50, 1.12, .06), '#2f4f5c', 'eye')
    for i in range(46): a = m.rnd.random() * 6.28; r = m.rnd.random() ** .6 * .6; m.sphere((2.2 + r * math.cos(a), -.95 + r * math.sin(a), .06 + (.6 - r) * .5), m.rnd.uniform(.07, .12), '#1f1c1a', 'rock', 6, 4, var=.2)
    x, y = 1.5, -.62
    for s in (1, -1): m.beam((x + s * .5, y, 0), (x + s * .5, y, 1.25), .06, .06, OAK, 'woodz')
    m.box((x, y, 1.18), (1.1, .06, .07), OAK, 'woodx')
    for i in range(4): xx = x - .36 + i * .24; m.beam((xx, y - .05, .32), (xx, y - .05, 1.02), .05, .012, STEEL, 'steel', up=(1, 0, 0)); m.box((xx, y - .05, 1.05), (.18, .03, .03), GOLD, 'gold'); m.cyl((xx, y - .05, 1.06), (xx, y - .05, 1.22), .014, .014, 7, LEA_D, 'leather')
    barrel(m, -2.35, -2.2); crate(m, 2.3, -2.2, s=.5, a=14); flag(m, (-2.7, -2.75, 0), .8, .5, 2.6); logs(m, 1.3, -2.45, (3, 2), 1.1, .09)
    return m


def workshop():
    m = MB(27); ground(m, 6, 6, '#8b7a5a'); L, W, Z, cy = 4.9, 3.3, 2.9, 1.05
    m.box((0, cy, .16), (L + .2, W + .2, .42), ST_D, 'block', bev=.05)
    for d, x, y, w, n, sd in (('N', 0, cy + W / 2, L, 6, 1), ('W', -L / 2, cy, W, 4, 0), ('E', L / 2, cy, W, 4, 2)): timber(m, face(x, y, .3, d), w, Z - .3, n, True, .14, sd)
    y0 = cy - W / 2
    for x0, x1, n in ((-L / 2, -1.25, 1), (1.25, L / 2, 1)): timber(m, face((x0 + x1) / 2, y0, .3), x1 - x0, Z - .3, n, True, .14, 2)
    m.box((0, y0, Z - .14), (2.8, .22, .28), OAK, 'woodx', bev=.03); m.box((0, cy + W / 2 - .2, 1.5), (L - .3, .02, 2.6), '#3a2d1f', 'woodx')
    for s in (1, -1):    # vantaux ouverts
        m.beam((s * 1.27, y0 - .02, .1), (s * 1.27, y0 - .02, Z - .2), .16, .16, OAK, 'woodz', .015); m.xf = T(s * 1.36, y0 - .12, .12) @ R('Z', s * 62); 
        for i in range(5): m.box((s * (.12 + i * .23), 0, 1.22), (.215, .05, 2.4), OAK_L, 'woodz', bev=.006, var=.14)
        for z in (.4, 2.0): m.box((s * .58, -.045, z), (1.1, .05, .13), OAK, 'woodx', bev=.01)
        m.beam((s * .08, -.045, .45), (s * 1.08, -.045, 1.95), .05, .12, OAK, 'woodz', up=(0, 1, 0)); m.xf = M.Identity(4)
    roof(m, T(0, cy, Z), L, W, 2.2, gable=gable_timber(L, W, 2.2), over=.36, eave=.4)
    # potence et palan au-dessus de l'entrée
    m.beam((0, y0 + .6, Z + .25), (0, y0 - 1.15, Z + .25), .16, .16, OAK, 'woody', .02); m.beam((0, y0 - .05, Z - .35), (0, y0 - .75, Z + .2), .1, .1, OAK, 'woody'); m.cyl((-.05, y0 - 1.0, Z + .02), (.05, y0 - 1.0, Z + .02), .12, .12, 14, OAK_D, 'woodx'); m.cyl((.0, y0 - 1.12, .95), (.0, y0 - 1.12, Z + .05), .014, .014, 6, '#c2a56c', 'cloth'); m.box((0, y0 - 1.1, .82), (.9, .16, .16), OAK_L, 'woodx', R('Z', 12), .015)
    banner(m, -1.85, y0, Z - .72, 'S', .62, 1.4); banner(m, 1.85, y0, Z - .72, 'S', .62, 1.4); window(m, face(-L / 2 - .02, cy, 1.15, 'W'), .5, .7, frame=OAK)
    def wheel(c, r, ax, w=.07):
        c = V(c); ax = V(ax).normalized(); u = ax.orthogonal().normalized(); v = ax.cross(u)
        m.loft([(c + ax * q, k, k, ax) for q, k in ((-w / 2, r * .84), (-w / 2, r), (w / 2, r), (w / 2, r * .84), (-w / 2, r * .84))], 24, OAK_L, 'woodz', caps=(False, False), smooth=False); m.cyl(c - ax * w, c + ax * w, r * .2, r * .2, 10, OAK_D, 'woodx')
        for i in range(8): a = i * math.pi / 4; d = u * math.cos(a) + v * math.sin(a); m.beam(c + d * r * .15, c + d * r * .88, .045, .04, OAK_L, 'woodz', up=ax)
    wheel((2.62, .1, .50), .5, (1, 0, .22)); wheel((2.45, -.75, .06), .46, (0.02, 0, 1)); wheel((2.5, -.72, .15), .44, (0.05, .04, 1))
    # tréteaux, scie, machine en construction
    x, y = -1.75, -1.65
    for s in (1, -1):
        for q in (1, -1): m.beam((x + s * .6 + q * .22, y - .24, 0), (x + s * .6 - q * .05, y, .68), .06, .06, OAK, 'woodz'); m.beam((x + s * .6 + q * .22, y + .24, 0), (x + s * .6 - q * .05, y, .68), .06, .06, OAK, 'woodz')
    m.cyl((x - 1.0, y, .80), (x + 1.0, y, .80), .13, .12, 12, '#5e4329', 'woodx'); m.box((x + .2, y, 1.02), (.02, 1.2, .16), STEEL, 'steel'); 
    for s in (1, -1): m.cyl((x + .2, y + s * .6, .94), (x + .2, y + s * .6, 1.24), .022, .022, 7, OAK, 'woodz')
    x, y = 1.15, -1.8
    for s in (1, -1): m.beam((x - .75, y + s * .32, .16), (x + .9, y + s * .32, .16), .13, .15, OAK_L, 'woodx', .015); m.beam((x, y + s * .32, .22), (x, y + s * .32, 1.15), .12, .12, OAK_L, 'woodz', .015); m.beam((x + .7, y + s * .32, .24), (x + .05, y + s * .32, 1.02), .08, .08, OAK_L, 'woodz')
    for q in (-.65, .75): m.beam((x + q, y - .4, .16), (x + q, y + .4, .16), .1, .1, OAK_L, 'woody', .01)
    m.beam((x, y - .42, 1.18), (x, y + .42, 1.18), .14, .14, OAK_L, 'woody', .015)
    logs(m, -1.2, -2.55, (4, 3, 2), 2.2, .11); crate(m, .4, -2.5, s=.42, a=20); barrel(m, -2.6, -.9); flag(m, (2.7, -2.7, 0), .8, .5, 2.6)
    for i in range(40): p = V((x - 1.5 + m.rnd.uniform(-1.6, 1.6), -1.7 + m.rnd.uniform(-.7, .7), .045)); m.box(p, (.09, .025, .006), '#d2ab70', 'matte', R('Z', m.rnd.random() * 360))
    return m


def lancet(m, mt, w=.42, h=1.5, rows=5, seed=0):
    """Baie en arc brisé garnie d'un vitrail."""
    keep = m.xf; m.xf = keep @ mt; rn = random.Random(seed); C = ('#c8322a', '#2f62c8', '#e8b23c', '#3a8a4a', '#7a3aa0', '#e8d8a8')
    yb = h - w * .85; hw = lambda y: w / 2 if y <= yb else w / 2 * math.sqrt(max(0, 1 - ((y - yb) / (h - yb)) ** 1.6))
    n = rows + 2
    for j in range(n):
        y0, y1 = h * j / n, h * (j + 1) / n - .012
        for i in (0, 1):
            f = lambda y, e: (-hw(y) if i == 0 else 0) + e * (hw(y))
            m.prism([(f(y0, .03), y0), (f(y0, .97), y0), (f(y1, .97), y1), (f(y1, .03), y1)], .012, M.Identity(4), mul(C[(i * 3 + j + rn.randrange(3)) % 6], .72), 'glow', var=.2)
    out = [(-w / 2, 0)] + [(-hw(yb + (h - yb) * k / 7), yb + (h - yb) * k / 7) for k in range(8)] + [(hw(yb + (h - yb) * k / 7), yb + (h - yb) * k / 7) for k in range(7, -1, -1)] + [(w / 2, 0)]
    m.tube([(x * 1.16, y * 1.03, .05) for x, y in out], .062, 6, ST_L, 'rock'); m.box((0, -.05, .07), (w + .28, .10, .20), ST_L, 'rock', bev=.014)
    m.box((0, h * .47, .022), (.025, h * .92, .025), '#26282b', 'iron'); m.xf = keep


def rose(m, mt, r=.78):
    """Rosace rayonnante."""
    keep = m.xf; m.xf = keep @ mt; C = ('#2f62c8', '#c8322a', '#e8b23c', '#3a8a4a')
    P = lambda q, a: (q * math.cos(a), q * math.sin(a))
    for q0, q1, k, o in ((.16, .52, 8, 0), (.56, .94, 16, 1)):
        for i in range(k):
            a0, a1 = 2 * math.pi * (i + .06) / k, 2 * math.pi * (i + .94) / k; am = (a0 + a1) / 2
            m.prism([P(r * q0, a0), P(r * q1 * .94, a0), P(r * q1, am), P(r * q1 * .94, a1), P(r * q0, a1)], .014, T(0, 0, .01), mul(C[(i + o) % (4 if o else 2)], .75), 'glow', var=.12)
    m.cyl((0, 0, .01), (0, 0, .03), r * .13, r * .13, 12, '#e8c860', 'glow')
    for i in range(8): a = 2 * math.pi * i / 8; m.beam((*P(r * .13, a), .03), (*P(r * .97, a), .03), .045, .05, ST_L, 'rock', up=(0, 0, 1))
    for q, w in ((.54, .030), (1.0, .075), (1.12, .05)): m.tube([(*P(r * q, i * math.pi / 14), .04) for i in range(29)], w, 6, ST_L, 'rock')
    m.xf = keep


def cross(m, p, h=1.0, col=GOLD, mat='gold', d='x', t=.07):
    p = V(p); a = V((1, 0, 0)) if d == 'x' else V((0, 1, 0))
    m.box(p + V((0, 0, h / 2)), (t, t, h), col, mat, bev=t * .2); m.box(p + V((0, 0, h * .68)), tuple(abs(x) * h * .58 + t * (1 - abs(x)) for x in a), col, mat, bev=t * .2)


def church():
    m = MB(29); ground(m, 8, 8, '#8c8064'); W, Z = 4.0, 3.5; y0, y1 = -2.0, 2.35; L = y1 - y0; cy = (y0 + y1) / 2; X = W / 2
    # nef
    m.box((0, cy, .25), (W + .34, L + .30, .6), ST_D, 'block', bev=.06); m.box((0, cy, Z / 2 + .2), (W, L, Z - .2), ST, 'block'); m.box((0, cy, Z + .05), (W + .24, L + .2, .18), ST_L, 'rock', bev=.04)
    roof(m, T(0, cy, Z + .10) @ R('Z', 90), L, W, 3.0, gable=gable_stone(L, W, 3.0), over=.10, eave=.34)
    for i in range(3):
        y = y0 + .92 + i * 1.28
        for s in (1, -1): lancet(m, face(s * X, y, 1.15, 'E' if s > 0 else 'W'), .50, 1.75, 5, i + (s > 0) * 9)
    # contreforts à ressauts et pinacles
    for y in (y0 + .22, y0 + 1.55, y0 + 2.84, y1 - .22):
        for s in (1, -1):
            m.box((s * (X + .26), y, 1.15), (.56, .40, 2.3), ST_L, 'block', bev=.03); m.box((s * (X + .16), y, 2.65), (.36, .36, .9), ST_L, 'block', bev=.03); m.box((s * (X + .30), y, 2.33), (.52, .44, .12), ST_D, 'rock', R('Y', s * 24), .02)
            m.box((s * (X + .16), y, 3.42), (.30, .30, .75), ST, 'block', bev=.02); cone_roof(m, (s * (X + .16), y, 3.78), .17, .62, col=ST_L, mat='rock', sides=4, rows=2, over=.06, fin=False); m.sphere((s * (X + .16), y, 4.44), .06, ST_L, 'rock', 8, 6)
    # abside en cul-de-four
    m.loft([((0, y1, 0), 1.62, 1.35), ((0, y1, .55), 1.62, 1.35), ((0, y1, .56), 1.5, 1.22), ((0, y1, 2.9), 1.5, 1.22), ((0, y1, 2.92), 1.62, 1.33), ((0, y1, 3.06), 1.62, 1.33)], 18, ST, 'block'); cone_roof(m, (0, y1, 3.04), 1.32, 1.55, seg=18, over=.24, fin=False)
    for a in (40, 90, 140): c = V((1.5 * math.cos(rad(a)), y1 + 1.22 * math.sin(rad(a)), 1.0)); lancet(m, T(c) @ R('Z', a + 90) @ R('X', 90), .40, 1.45, 4, a)
    # façade : portail à voussures, rosace, croix
    door(m, face(0, y0 - .30, .20), 1.15, 2.05); m.box((0, y0 - .14, 1.35), (2.3, .30, 2.5), ST, 'block', bev=.03)
    m.prism([(-1.30, 0), (1.30, 0), (0, 1.15)], .42, T(0, y0 - .02, 2.58) @ R('X', 90), ST_L, 'block'); cross(m, (0, y0 - .24, 3.70), .55, ST_L, 'rock', t=.09)
    for k, r in enumerate((.80, .95)):
        for i in range(9): a = math.pi * (i + .5) / 9; m.box((r * math.cos(a), y0 - .33 + k * .05, .20 + 2.05 - .575 + r * math.sin(a)), (.13, .16, .27), ST_L, 'rock', R('Y', 90 - math.degrees(a)), .02, .06)
    for s in (1, -1):
        for x in (.78, .96): m.cyl((s * x, y0 - .36, .2), (s * x, y0 - .36, 1.6), .065, .065, 10, ST_L, 'rock'); m.sphere((s * x, y0 - .36, 1.66), (.10, .10, .08), ST_L, 'rock', 8, 6)
    for i in range(3): m.box((0, y0 - .52 - i * .24, .19 - i * .065), (2.5 + i * .3, .5, .13), ST_L, 'rock', bev=.025)
    rose(m, face(0, y0 - .02, 4.55), .72)
    # clocher sur le flanc gauche de la façade
    B = 1.02; bx, by, H = -X - .15, y0 + .55, 6.6
    m.box((bx, by, .3), (2 * B + .3, 2 * B + .3, .7), ST_D, 'block', bev=.06); m.box((bx, by, H / 2 + .2), (2 * B, 2 * B, H - .2), ST, 'block')
    for sx in (-B, B):
        for sy in (-B, B): quoins(m, bx + sx, by + sy, .6, H, .36)
    for z in (2.5, 4.55, 6.55): m.box((bx, by, z), (2 * B + .18, 2 * B + .18, .15), ST_L, 'rock', bev=.03)
    for d, (x, y) in {'S': (bx, by - B), 'W': (bx - B, by), 'N': (bx, by + B)}.items(): lancet(m, face(x, y, 2.85, d), .36, 1.35, 4, 3)
    for d, (x, y) in {'S': (bx, by - B), 'W': (bx - B, by), 'E': (bx + B, by), 'N': (bx, by + B)}.items():      # baies du beffroi
        for q in (-.40, .40):
            f = face(x, y, 4.80, d); keep = m.xf; m.xf = f; m.box((q, .55, .01), (.44, 1.10, .05), '#0e0c0a', 'matte'); m.cyl((q, 1.08, -.01), (q, 1.08, .035), .22, .22, 14, '#0e0c0a', 'matte')
            for e in (-.25, .25): m.box((q + e, .55, .05), (.07, 1.10, .10), ST_L, 'rock', bev=.012)
            m.tube([(q + .25 * math.cos(a), 1.08 + .25 * math.sin(a), .05) for a in [i * math.pi / 8 for i in range(9)]], .045, 6, ST_L, 'rock')
            for z in (.28, .55, .82): m.box((q, z, .045), (.42, .06, .05), OAK, 'woodx', R('X', 28))
            m.xf = keep
    for sx in (-1, 1):
        for sy in (-1, 1): cone_roof(m, (bx + sx * B * .92, by + sy * B * .92, 6.6), .17, .80, col=ST_L, mat='rock', sides=4, rows=2, over=.06, fin=False)
    cone_roof(m, (bx, by, 6.62), .98, 4.3, sides=8, over=.10, rows=15, fin=False); m.sphere((bx, by, 10.92), .12, GOLD, 'gold', 10, 7); cross(m, (bx, by, 10.95), 1.15, t=.075)
    # flèche de croisée, croix de chevet
    m.box((0, y1 - .9, Z + 2.75), (.55, .55, .9), OAK, 'woodz', bev=.02); cone_roof(m, (0, y1 - .9, Z + 3.15), .36, 1.7, sides=8, over=.10, rows=7, fin=False); cross(m, (0, y1 - .9, Z + 4.80), .55, t=.05)
    # bannières, cimetière, if
    banner(m, 1.45, y0, 3.35, 'S', .46, 1.7); banner(m, bx, by - B, 2.45, 'S', .50, 1.35); torch(m, face(1.12, y0 - .3, 1.5)); torch(m, face(-1.12, y0 - .3, 1.5))
    rn = m.rnd
    for i, (x, y) in enumerate(((3.0, -.6), (3.45, .15), (2.95, .9), (3.45, 1.6), (3.0, 2.35))):
        a = rn.uniform(-10, 10); m.sphere((x, y - .42, 0), (.24, .50, .10), '#5e6b38', 'hay', 10, 5)
        if i % 2: keep = m.xf; m.xf = T(x, y, 0) @ R('Z', a) @ R('X', rn.uniform(-6, 6)); cross(m, (0, 0, -.05), .85, ST_L, 'rock', t=.12); m.xf = keep
        else: m.prism([(-.22, 0), (.22, 0), (.22, .45), (.14, .60), (0, .66), (-.14, .60), (-.22, .45)], .10, T(x, y + .05, 0) @ R('Z', a) @ R('X', 90), ST_L, 'rock', smooth=False)
    fence(m, [(2.45, -1.35), (3.8, -1.35), (3.8, 3.1), (2.45, 3.1)], .6, .7)
    m.cyl((3.1, 3.35, 0), (3.1, 3.35, .8), .10, .08, 8, OAK_D, 'woodz')
    for i, (z, r) in enumerate(((.8, .62), (1.3, .56), (1.8, .42), (2.25, .24))): m.sphere((3.1, 3.35, z), (r, r, r * 1.05), '#24401f', 'leaf', 10, 7, lambda p, n: p * (1 + .14 * nz(n, 5, i)))
    x, y = 2.75, -2.55          # puits
    m.loft([((x, y, 0), .46, .46), ((x, y, .55), .46, .46), ((x, y, .55), .34, .34), ((x, y, .2), .34, .34)], 14, ST, 'block', smooth=False); m.cyl((x, y, .25), (x, y, .28), .34, .34, 14, '#1f3a48', 'eye')
    for s in (1, -1): m.beam((x + s * .42, y, .5), (x + s * .42, y, 1.45), .08, .08, OAK, 'woodz')
    m.cyl((x - .5, y, 1.25), (x + .5, y, 1.25), .05, .05, 8, OAK, 'woodx'); roof(m, T(x, y, 1.45), .95, .85, .40, over=.08, eave=.10, row=.16, seg=.34)
    return m


def armillary(m, c, r):
    """Sphère armillaire dorée sur son pied."""
    c = V(c)
    for ax, k in (((0, 0, 1), 1), ((0, 1, 0), 1.0), ((1, 0, 0), .97), ((.40, 0, .92), .93), ((.2, .5, .8), .80)):
        ax = V(ax).normalized(); u = ax.orthogonal().normalized(); v = ax.cross(u)
        m.tube([c + (u * math.cos(a) + v * math.sin(a)) * r * k for a in [i * math.pi / 14 for i in range(29)]], r * .038, 6, GOLD, 'gold')
    m.sphere(c, r * .22, '#4f86d8', 'eye', 12, 9); d = V((.42, 0, .91)).normalized(); m.cyl(c - d * r * 1.25, c + d * r * 1.25, r * .022, r * .022, 6, GOLD, 'gold'); m.cyl(c + d * r * 1.25, c + d * r * 1.42, r * .06, .001, 7, GOLD, 'gold')


def academy():
    m = MB(30); ground(m, 6, 6, '#8d8266'); L, W, Z, cy = 5.2, 2.7, 3.7, 1.25; y0 = cy - W / 2
    m.box((0, cy, .22), (L + .28, W + .26, .56), ST_D, 'block', bev=.05); m.box((0, cy, Z / 2 + .15), (L, W, Z - .15), ST, 'block'); m.box((0, cy, 2.0), (L + .12, W + .12, .13), ST_L, 'rock', bev=.03); m.box((0, cy, Z + .05), (L + .2, W + .2, .18), ST_L, 'rock', bev=.04)
    for x in (-L / 2, L / 2):
        for y in (y0, cy + W / 2): quoins(m, x, y, .45, Z)
    roof(m, T(0, cy, Z + .10), L, W, 2.1, gable=gable_stone(L, W, 2.1), over=.14, eave=.30)
    # galerie de cloître à arcades
    g = y0 - .95; n = 4; step = 1.02; x0 = -2.05
    m.box((x0 + step * n / 2 - .0, (g + y0) / 2 - .05, .12), (step * n + .4, 1.25, .26), ST_L, 'rock', bev=.03)
    for i in range(n + 1):
        x = x0 + i * step; m.cyl((x, g, .25), (x, g, 1.38), .085, .078, 12, ST_L, 'rock'); m.box((x, g, .31), (.26, .26, .13), ST_L, 'rock', bev=.02); m.box((x, g, 1.44), (.27, .27, .13), ST_L, 'rock', bev=.03)
    for i in range(n):
        c = x0 + (i + .5) * step; r = step / 2 - .10
        for k in range(8): a = math.pi * (k + .5) / 8; m.box((c + (r + .06) * math.cos(a), g, 1.50 + (r + .06) * math.sin(a)), (.13, .24, math.pi * r / 8 + .03), ST_L, 'rock', R('Y', -math.degrees(a)), .01, .07)
        window(m, face(c, y0, .80), .42, .85) if i != 1 else door(m, face(c, y0, .20), .78, 1.6)
        lancet(m, face(c, y0, 2.35), .36, 1.05, 3, i)
    m.box((x0 + step * n / 2, g, 2.06), (step * n + .28, .26, .14), ST_L, 'rock', bev=.02)
    for j in range(5): t = j / 4; m.box((x0 + step * n / 2, g - .10 + (y0 - g + .02) * t, 2.16 + .36 * t), (step * n + .42, .34, .06), SL, 'roof', R('X', 20), var=.1)
    window(m, face(-L / 2, cy, .95, 'W'), .5, .8); lancet(m, face(-L / 2, cy, 2.35, 'W'), .40, 1.05, 3, 8); window(m, face(-L / 2, cy, Z + .55, 'W'), .42, .66); window(m, face(L / 2, cy + .3, .95, 'E'), .5, .8); lancet(m, face(L / 2, cy + .3, 2.35, 'E'), .40, 1.05, 3, 5)
    # tour d'astronomie, dôme et sphère armillaire
    tx, ty, H = 2.05, y0 - .35, 6.0
    m.loft([((tx, ty, 0), .98, .98), ((tx, ty, .5), .98, .98), ((tx, ty, .55), .86, .86), ((tx, ty, H - .5), .84, .84), ((tx, ty, H - .2), 1.02, 1.02), ((tx, ty, H), 1.02, 1.02)], 20, ST, 'block')
    for z in (2.0, 3.85): m.loft([((tx, ty, z), .92, .92), ((tx, ty, z + .13), .92, .92)], 20, ST_L, 'rock')
    for a, z in ((-90, 2.5), (-90, 4.3), (0, 3.2), (-180, 4.5), (0, 4.9)): lancet(m, T(tx + .845 * math.cos(rad(a)), ty + .845 * math.sin(rad(a)), z) @ R('Z', a + 90) @ R('X', 90), .30, .95, 3, int(z * 3))
    door(m, face(tx, ty - .86, .14), .62, 1.45)
    for i in range(10): a = 2 * math.pi * i / 10; m.cyl((tx + .94 * math.cos(a), ty + .94 * math.sin(a), H), (tx + .94 * math.cos(a), ty + .94 * math.sin(a), H + .42), .045, .045, 7, ST_L, 'rock')
    m.tube([(tx + .94 * math.cos(a), ty + .94 * math.sin(a), H + .45) for a in [i * math.pi / 12 for i in range(25)]], .055, 6, ST_L, 'rock')
    m.loft([((tx, ty, H), .30, .30), ((tx, ty, H + .25), .22, .22), ((tx, ty, H + .75), .09, .09), ((tx, ty, H + .82), .16, .16), ((tx, ty, H + .88), .06, .06)], 12, ST_L, 'rock'); armillary(m, (tx, ty, H + 1.55), .72)
    # cour : lutrin, globe, livres, bannières
    x, y = -1.35, -2.0; m.cyl((x, y, 0), (x, y, .95), .06, .05, 8, OAK, 'woodz'); m.box((x, y, .04), (.46, .46, .08), OAK, 'woodx', bev=.02); m.box((x, y - .02, 1.05), (.66, .46, .05), OAK, 'woodx', R('X', 32), .01)
    for s in (1, -1): m.box((x + s * .155, y - .05, 1.105), (.30, .38, .035), '#efe6cc', 'cloth', R('X', 32) @ R('Y', s * -5), .008)
    for i in range(6): m.box((x - .15 + (i % 2) * .30, y - .09 - .035 * (i // 2) + .10, 1.13 + .04 * (1 - i // 2)), (.20, .012, .004), '#5a4a3a', 'matte', R('X', 32))
    x, y = .15, -2.25; m.cyl((x, y, 0), (x, y, .5), .05, .05, 8, OAK, 'woodz')
    for a in (0, 120, 240): m.beam((x, y, .22), (x + .28 * math.cos(rad(a)), y + .28 * math.sin(rad(a)), 0), .05, .05, OAK, 'woodz')
    m.sphere((x, y, .84), .31, '#3f73a8', 'cloth', 18, 13, colf=lambda p, n: hexc('#b9a15e') if nz(n, 2.7, 4) > .12 else hexc('#3a6fa6')); m.tube([(x + .36 * math.cos(a), y, .84 + .36 * math.sin(a)) for a in [i * math.pi / 12 for i in range(25)]], .018, 6, GOLD, 'gold')
    x, y = -2.35, -1.55; m.box((x, y, .36), (.75, .50, .07), OAK, 'woodx', bev=.01)
    for s in (1, -1): m.box((x + s * .30, y, .17), (.07, .42, .34), OAK, 'woodz', bev=.01)
    for i, c in enumerate(('#7a2620', '#2f4a7a', '#3f5a32', '#8a6a2a', '#5a2f5a')): m.box((x - .1 + .02 * i, y + .01 * (i % 2), .43 + i * .075), (.36 - .02 * i, .28, .065), c, 'leather', R('Z', i * 13 - 20), .008)
    banner(m, -2.32, y0, 3.25, 'S', .44, 1.05); banner(m, tx, ty - 1.0, H - .45, 'S', .46, 1.15); torch(m, face(-1.50, y0 - .02, 1.35)) if False else None
    flag(m, (-2.75, -2.65, 0), .8, .5, 2.6); flag(m, (-L / 2 + .1, cy, Z + 2.1), .85, .52, 1.3); crate(m, 1.05, -2.45, s=.42, a=18); barrel(m, 2.65, 1.1 - 3.6, r=.2, h=.5)
    return m


BRIDGE_Z = .50      # hauteur du tablier, partagée avec src/render/terrain.js


def bridge():
    """Travée de pont d'une case. Parties 10 à 13 : garde-corps (S, E, N, O) sur l'eau libre ; 14 à 17 : rampes vers la rive."""
    m = MB(31); Z = BRIDGE_Z; rn = m.rnd
    for x in (-.72, .72):
        for y in (-.72, .72): m.cyl((x, y, -1.7), (x, y, Z - .16), .115, .10, 10, OAK_D, 'woodz', var=.1); m.loft([((x, y, Z - .50), .125, .125), ((x, y, Z - .40), .125, .125)], 10, IRON, 'iron', caps=(False, False), smooth=False)
    for y in (-.72, .72): m.beam((-.98, y, Z - .20), (.98, y, Z - .20), .17, .16, OAK, 'woodx', .02); m.beam((-.70, y, -.55), (.70, y, Z - .28), .08, .08, OAK, 'woodx', up=(0, 1, 0)); m.beam((.70, y, -.55), (-.70, y, Z - .28), .08, .08, OAK, 'woodx', up=(0, 1, 0))
    for x in (-.72, 0, .72): m.beam((x, -.99, Z - .09), (x, .99, Z - .09), .13, .11, OAK, 'woody', .015)
    n = 9
    for i in range(n): x = -1 + (i + .5) * 2 / n; m.box((x, rn.uniform(-.015, .015), Z - .012 + rn.uniform(-.006, .006)), (2 / n - .014, 1.985, .055), OAK_L, 'woody', bev=.010, var=.16)
    for i in range(n):
        for y in (-.72, .72): m.sphere((-1 + (i + .5) * 2 / n, y, Z + .018), .014, '#4a4d52', 'iron', 6, 4)
    for k, a in enumerate((0, 90, 180, 270)):       # S, E, N, O
        keep = m.xf; m.xf = R('Z', a); m.part = 10 + k
        for x in (-.90, 0, .90): m.box((x, -.93, Z + .30), (.10, .10, .68), OAK, 'woodz', bev=.015); m.box((x, -.93, Z + .66), (.13, .13, .05), OAK_D, 'woodx', bev=.012)
        m.beam((-.99, -.93, Z + .56), (.99, -.93, Z + .56), .06, .08, OAK, 'woodx', .01); m.tube([(-.90, -.93, Z + .32), (-.45, -.93, Z + .24), (0, -.93, Z + .32), (.45, -.93, Z + .24), (.90, -.93, Z + .32)], .018, 6, '#c2a56c', 'cloth')
        m.part = 14 + k; L, dz = 1.35, .46; ang = math.degrees(math.atan2(dz, L)); c = V((0, -1 - L / 2, Z - dz / 2 - .02))
        for i in range(7): m.box(c + V((0, -L / 2 + (i + .5) * L / 7, -dz / 2 + (i + .5) * dz / 7)), (1.90, L / 7 - .012, .055), OAK_L, 'woodx', R('X', ang), .010, .16)
        for x in (-.80, .80): m.beam((x, -.98, Z - .10), (x, -1 - L, Z - dz - .12), .12, .12, OAK, 'woody', .015); m.box((x * 1.12, -1.10, Z + .22), (.14, .14, .86), OAK_D, 'woodz', bev=.02); m.sphere((x * 1.12, -1.10, Z + .70), .085, GOLD, 'gold', 10, 7)
        m.xf = keep
    m.part = 0
    return m


def nz(p, f, s=0):
    return (math.sin(p.x * f + s) * math.cos(p.y * f * 1.3 + s * 2) + math.sin(p.z * f * 1.1 + p.x * f * .7 + s * 3) + math.cos(p.y * f * .8 - p.z * f + s)) / 3


def mine():
    m = MB(28); ground(m, 6, 6, '#8a7a5e'); rn = m.rnd
    def rock(c, r, s, nu=26, nv=18, col='#8a8376', cut=None):
        def fn(p, n):
            k = 1 + .20 * nz(n, 2.6, s) + .10 * nz(n, 6.3, s + 1) + .045 * nz(n, 13, s + 2); q = p * k
            q.z = round(q.z / .22) * .22 * .45 + q.z * .55
            return q
        def cf(p, n): return mix(mul(col, .85), mul(col, 1.18), max(0, min(1, .5 + .5 * nz(p, 2.1, s)))) if n.z < .75 else mix(col, '#6f7d45', .55)
        m.sphere(c, r, col, 'rock', nu, nv, fn, colf=cf)
    rock((-.3, 1.1, .1), (2.5, 1.75, 3.4), 1, 34, 24); rock((1.75, .55, 0), (1.25, 1.35, 2.1), 4); rock((-2.05, .35, 0), (.95, 1.25, 1.7), 7); rock((.5, 2.1, 0), (1.9, .85, 2.4), 9)
    # entrée boisée
    y = -1.0; m.box((-.25, y + .75, 1.0), (1.55, 1.7, 2.0), '#0d0a08', 'matte')
    for k, yy in enumerate((y - .22, y + .35)):
        for s in (1, -1): m.beam((-.25 + s * .88, yy, 0), (-.25 + s * .76, yy, 2.05), .22, .22, OAK, 'woodz', .025)
        m.beam((-1.35, yy, 2.12), (.85, yy, 2.12), .24, .24, OAK, 'woodx', .03)
    for i in range(9): m.box((-1.2 + i * .235, y + .06, 2.28), (.21, .85, .06), OAK_L, 'woody', bev=.008, var=.14)
    for s in (1, -1): m.beam((-.25 + s * .72, y - .24, 1.45), (-.25 + s * .3, y - .24, 2.0), .1, .1, OAK, 'woodz', up=(0, 1, 0))
    m.tube([(.42, y - .36, 2.0), (.42, y - .42, 1.85)], .008, 5, IRON, 'iron'); m.box((.42, y - .42, 1.72), (.13, .13, .2), '#ffb347', 'glow', bev=.02); m.box((.42, y - .42, 1.84), (.17, .17, .04), IRON, 'iron')
    # rails et wagonnet
    for s in (1, -1): m.beam((-.25 + s * .30, y + .5, .10), (-.25 + s * .30, -2.75, .10), .05, .06, '#6a6d70', 'iron')
    for i in range(8): m.box((-.25, -2.65 + i * .32, .05), (.95, .12, .06), OAK_D, 'woodx', bev=.008)
    c = V((-.25, -2.0, .30)); m.loft([(c, .30, .40), (c + V((0, 0, .42)), .42, .52), (c + V((0, 0, .42)), .37, .47), (c + V((0, 0, .30)), .33, .43)], 4, OAK, 'woodx', smooth=False, expo=.25)
    for s in (1, -1):
        for q in (1, -1): m.cyl(c + V((s * .30 - .03, q * .26, -.09)), c + V((s * .30 + .03, q * .26, -.09)), .11, .11, 14, IRON, 'iron')
    def nug(p, r, col='#eebc3a', mt='gold'): m.sphere(p, (r, r * .9, r * .75), col, mt, 7, 5, lambda q, n: q * (1 + .18 * math.sin(n.x * 9 + p.x * 40) * math.cos(n.y * 7 + n.z * 5)), var=.12)
    for i in range(34): a = rn.random() * 6.28; r = rn.random() ** .5; nug(c + V((r * .28 * math.cos(a), r * .38 * math.sin(a), .42 + (1 - r) * .14)), rn.uniform(.055, .10))
    # filons affleurants
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromPolygons(m.v, m.f)
    for k in range(7):
        x, z = rn.uniform(-2.3, 2.3), rn.uniform(.5, 2.6); dx, dz = rn.uniform(-.13, .13), rn.uniform(.05, .16)
        for i in range(11):
            if abs(x + .25) < 1.15 and z < 2.6: x += .35
            h = bvh.ray_cast(V((x, -6, z)), V((0, 1, 0)))
            if h[0] is not None and h[0].y > -1.4 and h[0].z > .3: nug(h[0] + V((0, .05, 0)), rn.uniform(.05, .15), '#c8932a')
            x += dx + rn.uniform(-.06, .06); z += dz * rn.choice((1, .6, -.2))
    for k in range(5):
        y_, z = rn.uniform(-.2, 2.0), rn.uniform(.5, 2.0)
        for i in range(9):
            for sd in (-1,):
                h = bvh.ray_cast(V((-6, y_, z)), V((1, 0, 0)))
                if h[0] is not None and h[0].x < -.8: nug(h[0] + V((.05, 0, 0)), rn.uniform(.05, .15), '#c8932a')
            y_ += rn.uniform(-.05, .16); z += rn.uniform(.0, .16)
    for i in range(26): a = rn.uniform(-3.0, -.1); r = rn.uniform(2.0, 2.75); p = V((r * math.cos(a), r * math.sin(a) * .95 + .1, .06)); (nug(p, rn.uniform(.06, .12)) if i % 3 == 0 else m.sphere(p, rn.uniform(.10, .24), '#8a8376', 'rock', 8, 6, lambda q, n: q * (1 + .2 * nz(n, 4, i)), var=.15)) if abs(p.x + .25) > .6 else None
    barrel(m, 1.35, -1.6); crate(m, 1.9, -1.45, s=.5, a=24); m.beam((1.05, -1.35, 0), (1.25, -1.1, 1.0), .035, .035, OAK, 'woodz'); m.tube([(1.0, -1.02, .86), (1.25, -1.10, 1.02), (1.5, -1.2, .92)], .028, 6, '#6a6d70', 'steel', taper=.4)
    return m


def scaffold(n):
    m = MB(40 + n); S_ = n * 2 - .3; H = {2: 3.4, 3: 4.6, 4: 5.8}[n]; e = S_ / 2; k = n + 1
    ps = [(-e + S_ * i / (k - 1), -e) for i in range(k)] + [(-e, -e + S_ * i / (k - 1)) for i in range(1, k)] + [(e, -e + S_ * i / (k - 1)) for i in range(1, k)]
    for x, y in ps: m.cyl((x, y, 0), (x + m.rnd.uniform(-.04, .04), y, H + m.rnd.uniform(-.3, .3)), .05, .042, 7, OAK_L, 'woodz', var=.12)
    for z in [1.45 * (i + 1) for i in range(int(H / 1.45))]:
        for a, b in (((-e, -e), (e, -e)), ((-e, -e), (-e, e)), ((e, -e), (e, e))):
            m.cyl((*a, z), (*b, z + .02), .038, .038, 6, OAK_L, 'woodx' if a[1] == b[1] else 'woody'); d = V((b[0] - a[0], b[1] - a[1], 0)).normalized(); nn = V((-d.y, d.x, 0)) * (1 if a == (-e, -e) and b == (e, -e) else 1)
            inn = V((0, 1, 0)) if a[1] == b[1] else V((1 if a[0] < 0 else -1, 0, 0))
            for q in (.12, .32): m.beam(V((*a, z + .05)) + inn * q, V((*b, z + .05)) + inn * q, .18, .035, '#a98352', 'woodx' if a[1] == b[1] else 'woody', var=.15)
    m.beam((-e, -e, .1), (-e + S_ / (k - 1), -e, 1.45), .05, .05, OAK_L, 'woodz'); m.beam((e, -e, .1), (e - S_ / (k - 1), -e, 1.45), .05, .05, OAK_L, 'woodz')
    for s in (-.18, .18): m.beam((s, -e - .55, 0), (s, -e - .02, 1.9), .05, .06, OAK, 'woodz')
    for i in range(6): t = (i + .7) / 6.5; m.cyl((-.2, -e - .55 + .53 * t, 1.9 * t), (.2, -e - .55 + .53 * t, 1.9 * t), .022, .022, 6, OAK, 'woodx')
    logs(m, -e * .45, -e * .35, (3, 2), 1.1, .09)
    for i in range(12): m.box((e * .45 + (i % 4) * .28 - .4, -e * .3 + (i // 8) * .05, .1 + (i // 4) * .19), (.26, .2, .17), ST, 'rock', bev=.015, var=.12)
    return m


def rubble():
    m = MB(50); rn = m.rnd; ground(m, 5.4, 5.4, '#5e5344')
    for i in range(95):
        a = rn.random() * 6.28; r = rn.random() ** .7 * 2.3; s = rn.uniform(.12, .42); m.box((r * math.cos(a), r * math.sin(a), max(.05, (2.3 - r) * .22) + rn.uniform(-.05, .08)), (s, s * rn.uniform(.6, 1), s * rn.uniform(.5, .9)), ST if i % 3 else ST_D, 'rock', R('Z', rn.random() * 360) @ R('X', rn.uniform(-40, 40)), .02, .2)
    for i in range(16): a = rn.random() * 6.28; p = V((rn.uniform(-1.8, 1.8), rn.uniform(-1.8, 1.8), .15)); m.beam(p, p + V((math.cos(a) * 1.3, math.sin(a) * 1.3, rn.uniform(.1, 1.0))), .11, .11, '#2b211a', 'woodz', .01, var=.2)
    for i in range(26): m.box((rn.uniform(-2, 2), rn.uniform(-2, 2), rn.uniform(.08, .4)), (.4, .3, .05), SL, 'roof', R('Z', rn.random() * 360) @ R('X', rn.uniform(-30, 30)))
    return m


# ============================================================ nature
def tree(kind, lod, seed):
    m = MB(seed); rn = random.Random(seed); BK = {'oak': '#5b4631', 'beech': '#7d766a', 'pine': '#5a3e2a', 'birch': '#d6d0c2'}[kind]
    CO = {'oak': ('#33561f', '#5f8a30'), 'beech': ('#3f6a24', '#7ba03c'), 'pine': ('#1f4230', '#3a6a45'), 'birch': ('#5d8230', '#9db84c')}[kind]
    H = {'oak': 5.0, 'beech': 5.7, 'pine': 6.6, 'birch': 5.3}[kind]; sg = (10, 6, 4)[lod]; sw = sway(lambda p: (p.z - .8) / H * .5)
    if kind == 'pine':
        m.loft([((0, 0, -.2), .20, .20), ((0, 0, .2), .145, .145), ((0, 0, H * .55), .09, .09), ((0, 0, H * .97), .015, .015)], sg, BK, 'woodz', sw)
        rows = (11, 6, 4)[lod]
        for j in range(rows):
            t = j / (rows - 1); z = .95 + (H - 1.25) * t; R_ = 1.38 * (1 - t) ** .85 + .12
            if lod:
                n = 9 if lod == 1 else 6; dz = (H / rows) * 1.35; c0, c1 = mul(CO[0], .8), CO[1]; vs = [V((0, 0, z + dz))]; cs = [hexc(mix(CO[0], CO[1], .5))]
                for i in range(n): a = 6.283 * (i + (j % 2) * .5) / n; k = R_ * (1.08 if i % 2 else .86); vs.append(V((k * math.cos(a), k * math.sin(a), z - .16 * R_))); cs.append(hexc(mix(c0, c1, .5 + .4 * rn.random())))
                m.add(vs, [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)], cs, 'leaf', sw); continue
            n = max(6, int(15 * R_ / 1.3))
            for i in range(n):
                a = 6.283 * (i + rn.random() * .7) / n; d = V((math.cos(a), math.sin(a), 0)); s = V((-d.y, d.x, 0)); L = R_ * rn.uniform(.85, 1.1); zz = z + rn.uniform(-.12, .12)
                sp = [V((0, 0, zz)) + d * (L * q) + V((0, 0, -.30 * L * q ** 1.6 + .05)) for q in (0, .33, .66, 1.0)]
                for b in range(3):       # rameaux d'aiguilles en chevrons
                    p0, p1 = sp[b], sp[b + 1]; w = L * .27 * (1.05 - b * .28); c = [hexc(mix(CO[0], CO[1], .15 + .25 * b + .25 * rn.random())) for _ in range(6)]
                    m.add([p0, p1 + (p1 - p0) * .25, p0 + s * w + (p1 - p0) * .75 - V((0, 0, w * .35)), p0 - s * w + (p1 - p0) * .75 - V((0, 0, w * .35)), p0 + s * w * .6 + (p1 - p0) * .1 - V((0, 0, w * .2)), p0 - s * w * .6 + (p1 - p0) * .1 - V((0, 0, w * .2))], [(0, 4, 2, 1), (0, 1, 3, 5)], c, 'leaf', sw)
        return m
    th = H * {'oak': .36, 'beech': .42, 'birch': .40}[kind]; r0 = {'oak': .25, 'beech': .19, 'birch': .11}[kind]; bend = V((rn.uniform(-.2, .2), rn.uniform(-.2, .2), 0))
    m.loft([((0, 0, -.25), r0 * 1.9, r0 * 1.9), ((0, 0, .08), r0 * 1.35, r0 * 1.3), ((0, 0, .45), r0, r0), (bend * .5 + V((0, 0, th)), r0 * .8, r0 * .8), (bend + V((0, 0, H * .66)), r0 * .42, r0 * .42), (bend + V((0, 0, H * .85)), .02, .02)], sg, BK, 'woodz', sw)
    if lod == 0:
        for i in range(6): a = i * 1.047 + rn.random() * .5; d = V((math.cos(a), math.sin(a), 0)); m.loft([(d * r0 * .6 + V((0, 0, .28)), r0 * .38, r0 * .45, d + V((0, 0, -.7))), (d * r0 * 1.5 + V((0, 0, .04)), r0 * .26, r0 * .30, d + V((0, 0, -.4))), (d * r0 * 3.0 + V((0, 0, -.10)), .02, .02, d)], 7, BK, 'woodz')
        if kind == 'birch':
            for i in range(22): a = rn.random() * 6.28; z = rn.uniform(.3, th * 1.2); k = r0 * (1.0 - .1 * z / th); m.box((k * math.cos(a) + bend.x * .5 * z / th, k * math.sin(a) + bend.y * .5 * z / th, z), (.09, .012, .022), '#2a2622', 'matte', R('Z', math.degrees(a) + 90))
    nc = {'oak': 9, 'beech': 9, 'birch': 8}[kind]; cr = {'oak': 1.02, 'beech': .86, 'birch': .62}[kind]; cl = []
    for i in range(nc):
        a = 2.4 * i + rn.random() * .5; q = (i + .5) / nc; z = th + (H - th) * (.16 + .74 * q); rr = cr * math.sin(math.pi * (.22 + .66 * q)) * (1 if i < nc - 1 else 0)
        c = bend + V((math.cos(a) * rr, math.sin(a) * rr, z)); r = {'oak': 1.08, 'beech': .96, 'birch': .72}[kind] * rn.uniform(.85, 1.1) * (1.0 - .25 * q); cl.append((c, r))
        if lod < 2:
            b0 = bend * .6 + V((0, 0, th * .85 + (z - th) * .45)); m.loft([(b0, r0 * .42, r0 * .42, c - b0), (b0.lerp(c, .55) + V((0, 0, -.05)), r0 * .24, r0 * .24, c - b0), (c, .015, .015, c - b0)], 6 if lod == 0 else 4, BK, 'woodz', sw)
    ctr = bend + V((0, 0, th + (H - th) * .5))
    for c, r in cl:
        nu, nv = ((9, 6), (8, 5), (5, 3))[lod]; k = .74 if lod == 0 else 1.0; ph = rn.random() * 9
        fn = lambda p, n: V((p.x, p.y, p.z * .82)) * (1 + .16 * nz(n, 3.4, ph))
        cf = lambda p, n: mul(mix(CO[0], CO[1], max(0, min(1, .35 + .45 * n.z + .22 * (p.z - ctr.z) / H * 3 + rn.uniform(-.12, .12)))), .62 if lod == 0 else .84)
        m.sphere(c, r * k, CO[0], 'leaf', nu, nv, fn, sw, cf)
        if lod == 0:
            nl = int(170 * (r / .9) ** 2 * (1.25 if kind == 'birch' else 1))
            for i in range(nl):     # feuilles pliées, orientées vers l'extérieur
                zc = rn.uniform(-.75, 1); a = rn.random() * 6.283; q = math.sqrt(1 - zc * zc); n = V((q * math.cos(a), q * math.sin(a), zc)); p = c + V((n.x, n.y, n.z * .82)) * r * rn.uniform(.80, 1.12)
                t = (n.orthogonal().normalized()); t.rotate(M.Rotation(rn.random() * 6.28, 3, n)); t = (t + n * rn.uniform(-.1, .6)).normalized(); b = n.cross(t).normalized(); l = rn.uniform(.17, .28); w = l * .40
                c0 = mix(CO[0], CO[1], max(0, min(1, .30 + .42 * zc + .25 * (p.z - ctr.z) / H * 3 + rn.uniform(-.2, .25))))
                m.add([p - t * l * .5, p + b * w + n * .03, p + t * l * .62, p - b * w + n * .03], [(0, 1, 2), (0, 2, 3)], [mul(c0, .78), c0, mul(c0, 1.12), c0], 'leaf', sw)
    return m


def leaf_normals(me, H):
    """Normales de feuillage gonflées vers l'extérieur : éclairage doux de la couronne."""
    li = MI['leaf']; c = V((0, 0, H * .55)); ns = []
    for p in me.polygons:
        for l in p.loop_indices:
            v = me.vertices[me.loops[l].vertex_index].co
            if p.material_index == li:
                d = (v - c); d.z = d.z * .8 + .35; n = (d.normalized() * .8 + me.corner_normals[l].vector * (.35 if me.corner_normals[l].vector.dot(d) > 0 else -.35)).normalized(); ns.append(n)
            else: ns.append(me.corner_normals[l].vector.copy())
    me.normals_split_custom_set([tuple(n) for n in ns])


def blade_tuft(seed, n=16, h=.34, r=.20, cols=('#3f6a24', '#86a544'), flower=None):
    m = MB(seed); rn = random.Random(seed); sw = sway(lambda p: p.z / h * .55)
    for i in range(n):
        a = rn.random() * 6.283; q = rn.random() ** .5 * r; p = V((q * math.cos(a), q * math.sin(a), -.03)); f = rn.random() * 6.283; s = V((math.cos(f), math.sin(f), 0)) * .012; L = h * rn.uniform(.55, 1.1); d = V((math.cos(a), math.sin(a), 0)) * L * rn.uniform(.1, .5)
        c = mix(cols[0], cols[1], rn.random()); m.add([p - s, p + s, p + s * .8 + d * .35 + V((0, 0, L * .6)), p + d + V((0, 0, L)), p - s * .8 + d * .35 + V((0, 0, L * .6))], [(0, 1, 2, 3, 4)], [mul(c, .55), mul(c, .55), c, mul(c, 1.2), c], 'leaf', sw)
    if flower:
        for i in range(5):
            a = rn.random() * 6.283; q = rn.random() * r; L = h * rn.uniform(.8, 1.25); p = V((q * math.cos(a), q * math.sin(a), 0)); t = p + V((rn.uniform(-.05, .05), rn.uniform(-.05, .05), L)); m.cyl(p, t, .004, .003, 3, '#4d7429', 'leaf', w=sw)
            for k in range(5): b = k * 1.2566; d = V((math.cos(b), math.sin(b), .35)); e = V((-d.y, d.x, 0)) * .013; m.add([t, t + d * .022 + e, t + d * .042, t + d * .022 - e], [(0, 1, 2, 3)], flower, 'leaf', sw)
            m.sphere(t + V((0, 0, .006)), .009, '#e8c23a', 'leaf', 5, 3, w=sw)
    return m


def stump():
    m = MB(60); m.loft([((0, 0, -.1), .40, .38), ((0, 0, .06), .28, .27), ((0, 0, .30), .22, .22), ((0, 0, .32), .20, .20)], 14, '#5b4631', 'woodz', caps=(False, False)); m.cyl((0, 0, .28), (0, 0, .325), .205, .20, 14, '#c79c66', 'matte'); m.cyl((0, 0, .32), (0, 0, .329), .12, .12, 12, '#a97f4c', 'matte')
    for i in range(10): a = i * .63; m.box((.45 * math.cos(a), .45 * math.sin(a), .02), (.10, .04, .015), '#d2ab70', 'matte', R('Z', i * 77))
    return m


def rock(seed, k):
    m = MB(seed)
    for i in range(3):
        a = i * 2.2 + seed; r = k * (1 - i * .28); m.sphere((k * .75 * math.cos(a) * (i > 0), k * .75 * math.sin(a) * (i > 0), r * .25), (r, r * .85, r * .7), '#8d877a', 'rock', 14, 10, lambda p, n: p * (1 + .22 * nz(n, 3.1, seed + i) + .08 * nz(n, 8, seed)), var=.1)
    return m


def bush(seed, lod=0):
    m = MB(seed); rn = random.Random(seed); sw = sway(lambda p: p.z * .3)
    for i in range(4):
        c = V((rn.uniform(-.3, .3), rn.uniform(-.3, .3), .26)); r = rn.uniform(.28, .4); m.sphere(c, r * .8, '#2f5420', 'leaf', 8, 5, lambda p, n: p * (1 + .15 * nz(n, 4, i)), sw, lambda p, n: mix('#24451a', '#4f7a2c', .5 + .4 * n.z))
        for j in range(70):
            zc = rn.uniform(-.4, 1); a = rn.random() * 6.283; q = math.sqrt(1 - zc * zc); n = V((q * math.cos(a), q * math.sin(a), zc)); p = c + n * r * rn.uniform(.85, 1.1); t = n.orthogonal().normalized(); t.rotate(M.Rotation(rn.random() * 6.28, 3, n)); t = (t + n * .4).normalized(); b = n.cross(t).normalized(); l = .12; cc = mix('#335c20', '#7fa343', max(0, min(1, .4 + .4 * zc + rn.uniform(-.2, .2)))); m.add([p - t * l * .5, p + b * l * .35, p + t * l * .6, p - b * l * .35], [(0, 1, 2, 3)], cc, 'leaf', sw)
    return m


def arrow():
    m = MB(70); m.cyl((0, .38, 0), (0, -.38, 0), .008, .008, 5, '#cdb47e', 'woody'); m.loft([((0, -.36, 0), .018, .008, (0, -1, 0)), ((0, -.46, 0), .001, .001, (0, -1, 0))], 5, STEEL, 'steel'); fletch(m, V((0, .28, 0)), V((0, 1, 0)), 'root', '#e9e2d0'); return m


def fire_arrow():
    """Trait enflammé : étoupe en feu sous la pointe."""
    m = arrow(); m.sphere((0, -.33, 0), (.030, .055, .030), '#2a1a10', 'cloth', 8, 6)
    w = sway(lambda p: (p.y + .34) * 1.6)
    m.loft([((0, -.42, 0), .012, .012, (0, 1, 0)), ((0, -.34, 0), .070, .070, (0, 1, 0)), ((0, -.18, .02), .055, .055, (0, 1, 0)), ((0, .02, .05), .025, .025, (0, 1, 0)), ((0, .20, .06), .002, .002, (0, 1, 0))], 8, '#ff9a38', 'glow', w)
    m.loft([((0, -.40, 0), .008, .008, (0, 1, 0)), ((0, -.33, 0), .042, .042, (0, 1, 0)), ((0, -.16, .015), .028, .028, (0, 1, 0)), ((0, -.02, .03), .002, .002, (0, 1, 0))], 7, '#ffe08a', 'glow', w); return m


def boulder():
    m = MB(71); m.sphere((0, 0, 0), .125, '#8d877c', 'rock', 12, 9, lambda p, n: p * (1 + .10 * math.sin(n.x * 5 + 1) * math.cos(n.y * 4 + n.z * 6))); return m


def rally():
    m = MB(72); flag(m, (0, 0, 0), .95, .62, 2.4); m.sphere((0, 0, .03), (.24, .24, .09), '#8d877a', 'rock', 10, 6); return m


BUILD = {'hall': hall, 'farm': farm, 'barracks': barracks, 'depot': depot, 'tower': tower, 'forge': forge, 'workshop': workshop, 'church': church, 'academy': academy, 'bridge': bridge, 'mine': mine}
PROPS = {'scaf2': lambda: scaffold(2), 'scaf3': lambda: scaffold(3), 'scaf4': lambda: scaffold(4), 'rubble': rubble, 'stump': stump, 'rockA': lambda: rock(3, .5), 'rockB': lambda: rock(8, .3), 'bush': lambda: bush(5),
         'arrow': arrow, 'fireArrow': fire_arrow, 'boulder': boulder, 'rally': rally, 'grass': lambda: blade_tuft(80), 'grassB': lambda: blade_tuft(81, 11, .5, .15, ('#55722a', '#b3a852')), 'poppy': lambda: blade_tuft(82, 7, .36, .2, flower='#c8322a'), 'bleuet': lambda: blade_tuft(83, 7, .36, .2, flower='#4a68d8')}
TREES = {'oak': 90, 'beech': 91, 'pine': 92, 'birch': 93}
TH = {'oak': 5.0, 'beech': 5.7, 'pine': 6.6, 'birch': 5.3}
