"""Personnages articulés : paysan, lancier, archer, chevalier et son destrier, catapulte et son servant."""
from lib import *

SKIN, SKIN2 = '#d9a27c', '#c98d68'
LEA, LEA_D = '#6a4527', '#3d2716'
STEEL, STEEL_D = '#b4bbc2', '#7f878f'
GOLD = '#d9ac3c'
LINEN = '#d8ccb0'
WOOD, WOOD_D = '#8a6238', '#5b3d21'

ARM = 38
SH = V((.185, .01, 1.42))
AD = V((math.sin(rad(ARM)), 0, -math.cos(rad(ARM))))
L_UP, L_FO = .285, .255
L_TH, L_SH = V((.005, -.01, -.43)).length, V((.005, .025, -.415)).length


def side(v, s):
    return V((v[0] * s, v[1], v[2]))


class Human:
    """Squelette humanoïde. base place le personnage dans l'armature (selle, arrière de la catapulte...)."""

    def __init__(self, rig, pfx='', base=None, parent=None):
        self.rig, self.p, self.base = rig, pfx, base or M.Identity(4)
        r = {'hips': (parent, (0, 0, .96), (0, 0, 1.04)), 'spine': ('hips', (0, 0, 1.06), (0, 0, 1.22)),
             'chest': ('spine', (0, 0, 1.24), (0, 0, 1.44)), 'neck': ('chest', (0, .005, 1.47), (0, 0, 1.55)),
             'head': ('neck', (0, 0, 1.555), (0, 0, 1.78))}
        for s, n in ((1, 'L'), (-1, 'R')):
            sh = side(SH, s); d = side(AD, s)
            e = sh + d * L_UP; w = e + d * L_FO
            r['uparm.' + n] = ('chest', sh, e)
            r['fore.' + n] = ('uparm.' + n, e, w)
            r['hand.' + n] = ('fore.' + n, w, w + d * .09)
            g = w + self.dn(s).inverted() @ self.grip(s)
            r['tool.' + n] = ('hand.' + n, g, g + V((0, -.15, 0)))
            r['thigh.' + n] = ('hips', side((.095, 0, .93), s), side((.1, -.01, .5), s))
            r['shin.' + n] = ('thigh.' + n, side((.1, -.01, .5), s), side((.105, .015, .085), s))
            r['foot.' + n] = ('shin.' + n, side((.105, .015, .085), s), side((.105, -.14, .03), s))
        self.r = r
        for n, (p, h, t) in r.items():
            rig.bone(pfx + n, (pfx + p if p != parent else p) if p else None, self.base @ V(h), self.base @ V(t))

    @staticmethod
    def dn(s):
        return to_down(side(AD, s))

    @staticmethod
    def grip(s):
        return V((-s * .028, 0, -.082))

    def hand_mtx(self, s, tool=False):
        """Repère « bras pendant » de la main au repos, pour modéliser mains et outils."""
        n = 'L' if s > 0 else 'R'
        return self.base @ T(self.r[('tool.' if tool else 'hand.') + n][1]) @ self.dn(s).inverted().to_4x4()

    def pose(self, P):
        """P : dictionnaire de paramètres. Retourne les matrices de peau par os."""
        g = P.get
        b3 = self.base.to_3x3(); out = {}; W = {}
        mv = g('move', M.Identity(4))

        def put(n, H, pos, D=None):
            Rm = H @ D if D else H
            W[n] = (H, pos)
            h = V(self.r[n][1])
            out[self.p + n] = mv @ self.base @ (T(pos) @ Rm.to_4x4() @ T(-h)) @ self.base.inverted()

        def child(n, p, Ru):
            H, pos = W[p]
            put(n, H @ Ru, pos + H @ (V(self.r[n][1]) - V(self.r[p][1])))

        put('hips', rot3(*g('hipr', (0, 0, 0))), V((0, 0, .96)) + V(g('hip', (0, 0, 0))))
        child('spine', 'hips', rot3(*g('spine', (0, 0, 0))))
        child('chest', 'spine', rot3(*g('chest', (0, 0, 0))))
        child('neck', 'chest', rot3(*g('neck', (0, 0, 0))))
        child('head', 'neck', rot3(*g('head', (0, 0, 0))))
        for s, n in ((-1, 'R'), (1, 'L')):
            # bras
            Hc, pc = W['chest']
            S0 = pc + Hc @ (side(SH, s) - V(self.r['chest'][1]))
            D = self.dn(s)
            ik = g('hand' + n)
            if ik:
                G = V(ik[0])
                if len(ik) > 2 and ik[2] == 'chest':
                    G = pc + Hc @ (G - V(self.r['chest'][1]))
                pole = V(ik[1]) if len(ik) > 1 and ik[1] else V((s * .5, .7, -.5))
                tw = G + V((0, .04, .06))
                for _ in range(4):
                    H1, H2, E, Wr = two_bone(S0, tw, L_UP, L_FO, pole)
                    HH = H2 @ rot3(*g('wrist' + n, (0, 0, 0)))
                    tw = G - HH @ self.grip(s)
            else:
                fk = g('arm' + n, ((0, s * 6, 0), 12))
                H1 = Hc @ rot3(fk[0][0], -fk[0][1], fk[0][2])
                E = S0 + H1 @ V((0, 0, -L_UP))
                H2 = H1 @ rot3(-fk[1], 0, 0)
                Wr = E + H2 @ V((0, 0, -L_FO))
                HH = H2 @ rot3(*g('wrist' + n, (0, 0, 0)))
            put('uparm.' + n, H1, S0, D); put('fore.' + n, H2, E, D); put('hand.' + n, HH, Wr, D)
            gp = Wr + HH @ self.grip(s)
            HT = HH
            o = g('tool' + n)
            if o:
                y = -V(o[0]).normalized()
                if o[1] == 'x':
                    x = V(o[2]); x = (x - y * x.dot(y)).normalized(); HT = M((x, y, x.cross(y))).transposed()
                else:
                    z = V(o[2]); z = (z - y * z.dot(y)).normalized(); HT = M((y.cross(z), y, z)).transposed()
            if g('toolpos' + n) is not None:
                q = V(g('toolpos' + n)); gp = pc + Hc @ (q - V(self.r['chest'][1]))
            put('tool.' + n, HT, gp, D)
            # jambes
            Hh, ph = W['hips']
            K0 = ph + Hh @ (side((.095, 0, .93), s) - V((0, 0, .96)))
            ft = V(g('foot' + n, side((.115, .015, .085), s)))
            pole = V(g('knee' + n, (s * .18, -1, 0)))
            H1, H2, E, Wr = two_bone(K0, ft, L_TH, L_SH, pole, True)
            put('thigh.' + n, H1, K0, to_down(side((.005, -.01, -.43), s)))
            put('shin.' + n, H2, E, to_down(side((.005, .025, -.415), s)))
            fr = g('footr' + n, (0, 0, s * 9))
            put('foot.' + n, rot3(*fr), Wr)
        self.W = W
        return out


def keys(t, ks):
    """Interpolation adoucie entre des clés (t, valeur) ; valeur scalaire ou tuple."""
    if t <= ks[0][0]:
        return ks[0][1]
    for (a, x), (b, y) in zip(ks, ks[1:]):
        if t <= b:
            k = smooth(0, 1, (t - a) / (b - a)) if b > a else 1
            if hasattr(x, '__len__'):
                return tuple(p + (q - p) * k for p, q in zip(x, y))
            return x + (y - x) * k
    return ks[-1][1]


# ------------------------------------------------------------ morphologie
def w_torso(p):
    x, y, z = p
    w = {}
    a = smooth(.98, 1.12, z); b = smooth(1.16, 1.3, z)
    w['hips'] = 1 - a; w['spine'] = a * (1 - b); w['chest'] = b
    k = smooth(.13, .2, abs(x)) * smooth(1.27, 1.38, z) * .55
    if k > 0:
        n = 'uparm.L' if x > 0 else 'uparm.R'
        for q in w:
            w[q] *= 1 - k
        w[n] = k
    return top3(w)


def top3(w):
    it = sorted(w.items(), key=lambda q: -q[1])[:3]
    return {k: v for k, v in it if v > .01} or {'hips': 1}


def w_skirt(p):
    x, y, z = p
    k = (1 - smooth(.74, 1.0, z)) * .97
    l = smooth(-.075, .075, x)
    return top3({'hips': 1 - k, 'thigh.L': k * l, 'thigh.R': k * (1 - l)})


def pre(pfx, w):
    """Préfixe les os d'une fonction ou d'un dictionnaire de poids."""
    if not pfx:
        return w
    if callable(w):
        return lambda p: {pfx + k: v for k, v in w(p).items()}
    if isinstance(w, str):
        return pfx + w
    return {pfx + k: v for k, v in w.items()}


class Body:
    """Habille un squelette Human dans un constructeur MB."""

    def __init__(self, mb, hu):
        self.m, self.h, self.p = mb, hu, hu.p

    def w(self, w):
        return pre(self.p, w)

    def torso(self, col, mat, bulk=1.0, under=None):
        k = bulk
        R0 = [(.93, .150, .112, .01), (1.0, .145, .108, .008), (1.07, .138, .100, .005), (1.16, .146, .106, .0), (1.25, .163, .116, -.004),
              (1.33, .172, .118, -.002), (1.40, .165, .104, .006), (1.45, .118, .080, .012), (1.482, .072, .064, .012)]
        self.m.loft([((0, y, z), rx * k, ry * k) for z, rx, ry, y in R0], 20, col, mat, self.w(w_torso), (True, True), expo=.9)

    def skirt(self, col, mat, hem=.6, flare=.235, folds=9, top=1.02, r0=.15, amp=.014, seg=36, trim=None):
        vs, cs = [], []
        nv = 6
        for j in range(nv + 1):
            t = j / nv; z = top + (hem - top) * t
            for i in range(seg):
                a = 2 * math.pi * i / seg
                r = r0 + (flare - r0) * t ** .8 + amp * t * math.cos(a * folds)
                vs.append(V((r * math.cos(a), r * .82 * math.sin(a) + .005, z + .012 * t * math.cos(a * folds + 1))))
                cs.append(mul(col, 1 - .16 * t * (math.cos(a * folds) < -.2)))
        fs = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(nv) for i in range(seg)]
        self.m.add(vs, fs, cs, mat, self.w(w_skirt))
        if trim:
            g = 'gold' if trim == GOLD else mat; tv = []
            for t in (.90, 1.015):
                z = top + (hem - top) * t
                for i in range(seg):
                    a = 2 * math.pi * i / seg; r = r0 + (flare - r0) * t ** .8 + amp * t * math.cos(a * folds) + .004
                    tv.append(V((r * math.cos(a), r * .82 * math.sin(a) + .005, z + .012 * t * math.cos(a * folds + 1))))
            self.m.add(tv, [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)], trim, g, self.w(w_skirt))

    def belt(self, z=1.035, r=.15, col=LEA, h=.036):
        m = self.m
        m.loft([((0, .006, z - h / 2), r + .004, r * .76), ((0, .006, z - h / 2), r + .012, r * .8), ((0, .006, z + h / 2), r + .012, r * .8), ((0, .006, z + h / 2), r + .004, r * .76)],
               24, col, 'leather', self.w('hips'), (False, False), smooth=False)
        m.box((0, -r * .80, z), (.05, .014, .048), GOLD, 'gold', bev=.005, w=self.w('hips'))

    def arm(self, s, prof, col, mat, t0=0.0, t1=1.0, seg=12):
        """prof : liste (t, rayon) le long du bras, 0 épaule, 1 poignet."""
        n = 'L' if s > 0 else 'R'
        d = side(AD, s); L = L_UP + L_FO; te = L_UP / L
        rg = []
        if prof[0][0] < 0:
            t0_, r_ = prof[0]; prof = [(t0_ - .075, r_ * .35), (t0_ - .06, r_ * .72), (t0_ - .025, r_ * .95)] + list(prof)
        for t, r in prof:
            c = side(SH, s) + d * (t * L)
            e = smooth(te - .1, te + .1, t); c0 = (1 - smooth(-.05, .16, t)) * .6; h = smooth(.96, 1.05, t)
            w = top3({'chest': c0, 'uparm.' + n: (1 - e) * (1 - c0), 'fore.' + n: e * (1 - h), 'hand.' + n: h})
            rg.append((c, r, r * .95, d, None, self.w(w)))
        self.m.loft(rg, seg, col, mat)

    def leg(self, s, prof, col, mat, seg=12):
        """prof : (z, rayon) de la hanche à la cheville."""
        n = 'L' if s > 0 else 'R'
        rg = []
        for z, r in prof:
            k = max(0, min(1, (.93 - z) / .845))
            c = side((.095 + .01 * k, 0 if z > .5 else (.5 - z) * .06 - .01, z), s)
            e = 1 - smooth(.42, .58, z); h = smooth(.84, .96, z)
            f = 1 - smooth(.06, .11, z)
            w = top3({'hips': h * .5, 'thigh.' + n: (1 - e) * (1 - h * .5), 'shin.' + n: e * (1 - f), 'foot.' + n: f})
            calf = .012 if .25 < z < .42 else 0
            rg.append((c + V((0, calf, 0)), r, r * 1.05, (0, 0, -1), None, self.w(w)))
        self.m.loft(rg, seg, col, mat)

    def boot(self, s, col=LEA_D, point=.03, mat='leather', cuff=.27):
        n = 'L' if s > 0 else 'R'; x = .105 * s
        m = self.m; w = self.w('foot.' + n)
        m.loft([((x, .055, .035), .028, .03, (0, -1, 0)), ((x, .04, .048), .038, .046, (0, -1, 0)), ((x, .0, .052), .041, .05, (0, -1, 0)),
                ((x, -.05, .044), .042, .042, (0, -1, 0)), ((x, -.11, .032), .043, .029, (0, -1, 0)), ((x, -.155, .026), .032, .021, (0, -1, 0)),
                ((x, -.18 - point, .024 + point * .5), .007, .008, (0, -1, 0))], 12, col, mat, w)
        m.box((x, -.045, .006), (.082, .225, .012), mul(col, .6), 'leather', w=w, bev=.004)
        if cuff:
            self.leg(s, [(cuff + .012, .062), (cuff, .066), (cuff - .05, .061), (.16, .05), (.09, .046), (.05, .044)], col, mat)
            m.tube([(x + math.cos(a) * .054, .008 + math.sin(a) * .058, .125) for a in [i * math.pi / 5 for i in range(11)]], .007, 5, mul(col, 1.5), 'leather', self.w('shin.' + n))

    def fist(self, s, col=SKIN, mat='skin', cuff=None):
        n = 'L' if s > 0 else 'R'; m = self.m; md = -s
        keep = m.xf; m.xf = self.h.hand_mtx(s); w = self.w('hand.' + n)
        m.loft([((0, 0, .012), .024, .029, (0, 0, -1)), ((0, 0, -.02), .024, .034, (0, 0, -1)), ((s * .004, 0, -.055), .021, .043, (0, 0, -1)), ((s * .008, .002, -.082), .016, .041, (0, 0, -1))], 10, col, mat, w)
        c = V((md * .028, 0, -.082))
        for i in range(4):
            y = -.033 + i * .0215; r = .0105 if i < 3 else .009
            pts = []
            for a in (200, 235, 275, 320, 365, 400):
                a = rad(a)
                pts.append(c + V((-md * math.cos(a + math.pi) * -.029, y, .029 * math.sin(a))))
            m.tube(pts, r, 6, mul(col, .97), mat, w, taper=.82)
        m.tube([(md * .004, -.03, -.035), (md * .03, -.047, -.05), (md * .05, -.044, -.068), (md * .055, -.03, -.085)], .0115, 6, col, mat, w, taper=.8)
        if cuff:
            m.loft([((0, 0, .075), .043, .043, (0, 0, -1)), ((0, 0, -.005), .034, .038, (0, 0, -1))], 12, cuff, 'leather', self.w('fore.' + n), (False, False))
        m.xf = keep

    def head(self, skin=SKIN, hair='#5a3a20', stubble=.0):
        m = self.m; w = self.w('head'); K = 1.1
        c = V((0, -.004, 1.672)); rx, ry, rz = .073 * K, .092 * K, .112 * K
        g = lambda x, z, x0, z0, sx, sz: math.exp(-((x - x0) / sx) ** 2 - ((z - z0) / sz) ** 2)

        def fn(p, n):
            x, y, z = p.x / K, p.y / K, p.z / K
            if n.z < 0:
                t = -n.z
                x *= 1 - .30 * t ** 1.6
                if n.y > 0:
                    y *= 1 - .35 * t
                else:
                    y *= 1 - .05 * t
            if n.y > .1:
                y *= 1.03
            if n.y < 0:
                f = smooth(0, .55, -n.y); ax = abs(x); d = 0
                nz = max(0, min(1, (.008 - z) / .034))
                if -.034 < z < .012:
                    d += (.006 + .020 * nz) * math.exp(-(x / (.008 + .006 * nz)) ** 2)
                d += .006 * g(ax, z, .013, -.026, .008, .007)
                d -= .012 * g(ax, z, .031, .004, .016, .011)
                d += .0065 * g(ax, z, .028, .023, .022, .008)
                d += .006 * g(ax, z, .044, -.018, .016, .016)
                d += .0075 * g(x, z, 0, -.050, .022, .006) + .008 * g(x, z, 0, -.061, .018, .006)
                d -= .0035 * g(x, z, 0, -.0555, .024, .0028)
                d += .011 * g(x, z, 0, -.090, .024, .016)
                d -= .004 * g(ax, z, .040, -.052, .012, .014)
                y = y * (1 - .06 * f) - d * f
            return V((x * K, y * K, z * K))

        def cf(p, n):
            x, z = p.x / K, (p.z - c.z) / K; ax = abs(x)
            k = hexc(skin)
            if n.y < 0:
                k = mix(k, '#b8604c', .28 * g(ax, z, .044, -.02, .018, .016) + .22 * g(x, z, 0, -.026, .014, .012))
                k = mix(k, '#a04a40', .42 * g(x, z, 0, -.056, .017, .0065))
                k = mix(k, '#7a4a36', .18 * g(ax, z, .031, .006, .016, .010))
                if stubble:
                    k = mix(k, hair, stubble * (1 - smooth(-.07, -.034, z)))
            return k
        m.sphere(c, (rx, ry, rz), skin, 'skin', 36, 30, fn, w, cf)
        m.loft([((0, .012, 1.44), .062, .062), ((0, .012, 1.50), .054, .056), ((0, .006, 1.60), .054, .058)], 14, mul(skin, .95), 'skin',
               lambda p: self.w({'chest': 1 - smooth(1.45, 1.5, p.z), 'neck': smooth(1.45, 1.5, p.z) * (1 - smooth(1.55, 1.6, p.z)), 'head': smooth(1.55, 1.6, p.z)}) if not self.p else
               {self.p + 'chest': 1 - smooth(1.45, 1.5, p.z), self.p + 'neck': smooth(1.45, 1.5, p.z) * (1 - smooth(1.55, 1.6, p.z)), self.p + 'head': smooth(1.55, 1.6, p.z)})
        for s in (1, -1):
            e = c + V((s * .0305 * K, -.0735 * K, .0035 * K))
            m.sphere(e, (.0132 * K, .0132 * K, .0118 * K), '#d9d0c2', 'eye', 12, 8, w=w)
            m.sphere(e + V((s * -.0008, -.0070 * K, 0)), (.0080 * K, .0074 * K, .0080 * K), '#3f5a6e', 'eye', 10, 6, w=w)
            m.sphere(e + V((s * -.0008, -.0118 * K, 0)), (.0042 * K, .0036 * K, .0042 * K), '#0c0a09', 'eye', 8, 5, w=w)
            m.tube([e + V((K * .0165 * math.cos(a), -K * (.0085 + .0065 * math.sin(a)), K * (.0085 * math.sin(a) + .0014))) for a in [rad(q) for q in (5, 45, 90, 135, 175)]], .0048 * K, 6, mul(skin, .86), 'skin', w)
            m.tube([e + V((K * .0155 * math.cos(a), -K * (.0085 + .004 * -math.sin(a)), K * (.0082 * math.sin(a) - .001))) for a in [rad(q) for q in (190, 230, 270, 310, 350)]], .0040 * K, 6, mul(skin, .92), 'skin', w)
            m.tube([c + V((s * a * K, y * K, z * K)) for a, y, z in ((.012, -.0905, .0215), (.026, -.090, .0275), (.044, -.077, .024))], .0042 * K, 5, mul(hair, .8), 'hair', w, taper=.6)
            m.tube([c + V((s * a * K, y * K, z * K)) for a, y, z in ((-.001, -.1045, -.0555), (.011, -.1025, -.0550), (.0225, -.0955, -.0535))], .0017, 5, '#6a2f28', 'skin', w, taper=.5)
            m.sphere(c + V((s * .071 * K, .006, -.004)), (.010, .019, .030), mul(skin, .96), 'skin', 8, 6, w=w)

    def hair(self, col, full=True, long=0.0):
        m = self.m; c = V((0, .006, 1.684)); K = 1.1
        rn = random.Random(5)

        def fn(p, n):
            front = max(0, -n.y)
            lim = .02 + .055 * front if full else .05
            z = max(p.z, (lim - .09 * max(0, n.y) - long * max(0, n.y) - .035 * (abs(n.x) > .75) * (n.y > -.3)) * K)
            k = 1 + .035 * math.sin(n.x * 23 + n.y * 17) * (n.z < .9)
            return V((p.x * k, p.y * k, z))
        m.sphere(c, (.0815 * K, .100 * K, .112 * K), col, 'hair', 28, 16, fn, self.w('head'), var=0)

    def beard(self, col, l=.03):
        m = self.m; c = V((0, -.004, 1.672)); K = 1.1

        def fn(u, v):
            a = rad(-90 + (u - .5) * 196)
            z = -.036 - v * (.062 + l * math.cos((u - .5) * math.pi) ** 2)
            r = 1 - .34 * v ** 1.4
            x, y = .0745 * r * math.cos(a), .0985 * r * math.sin(a)
            y -= .012 * math.exp(-(x / .03) ** 2) * v
            if v == 0:
                x *= .93; y *= .9
            q = 1 + .03 * math.sin(u * 60)
            return c + V((x * K * q, y * K * q, z * K))
        m.grid(fn, 22, 5, col, 'hair', self.w('head'), lambda p: mul(col, .85 + .3 * ((p.x * 90) % 1)))
        for s in (1, -1):
            m.tube([c + V((s * a * K, y * K, z * K)) for a, y, z in ((.002, -.104, -.041), (.016, -.101, -.043), (.031, -.088, -.053))], .0062, 6, col, 'hair', self.w('head'), taper=.4)


def fleur(k=1.0):
    r = [(.10, .06), (.16, .34), (.33, .60), (.55, .62), (.68, .42), (.62, .20), (.47, .16), (.47, .30), (.40, .36), (.31, .24), (.27, .06)]
    t = [(.10, -.10), (.27, -.10), (.36, -.34), (.26, -.40), (.15, -.26)]
    ce = [(0, 1.0), (.13, .74), (.19, .5), (.12, .24), (.07, .06), (-.07, .06), (-.12, .24), (-.19, .5), (-.13, .74)]
    lo = [(.07, -.10), (.06, -.34), (0, -.58), (-.06, -.34), (-.07, -.10)]
    band = [(-.33, -.09), (.33, -.09), (.33, .05), (-.33, .05)]
    mr = lambda p: [(-x, y) for x, y in p][::-1]
    return [[(x * k, (y - .2) * k) for x, y in p] for p in (r, mr(r), t, mr(t), ce, lo, band)]


def croix(k=1.0):
    a, b = .11, .30
    p = [(a, a), (b * 1.0, .72), (0, .62), (-b, .72), (-a, a), (-.72, b), (-.62, 0), (-.72, -b), (-a, -a), (-b, -.95), (0, -.85), (b, -.95), (a, -a), (.72, -b), (.62, 0), (.72, b)]
    return [[(x * k, y * k) for x, y in p]]


def emblem(m, mtx, k, d=.006, w=None, bend=None):
    """Meuble héraldique : fleur de lis (partie 8, camp bleu) et croix pattée (partie 9, camp rouge)."""
    keep = m.part
    for pt, ps in ((8, fleur(k)), (9, croix(k * .8))):
        m.part = pt
        for poly in ps:
            if bend:
                n = len(poly)
                vs = [mtx @ V((x, y, bend(x, y))) for x, y in poly] + [mtx @ V((x, y, bend(x, y) + d)) for x, y in poly]
                fs = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
                m.add(vs, fs, GOLD, 'gold', w, False)
            else:
                m.prism(poly, d, mtx, GOLD, 'gold', w=w)
    m.part = keep


FRONT = lambda x, y, z: T(x, y, z) @ R('X', 90)      # plan xz tourné vers l'avant (-Y)


def heater(m, hu, s, wname):
    """Écu français : champ bombé, orle doré, meuble."""
    keep = m.xf; m.xf = hu.hand_mtx(s, True)
    W, Hh = .27, .34
    prof = lambda v: 1.0 if v < .32 else math.sqrt(max(0, 1 - ((v - .32) / .68) ** 1.75))
    bulge = lambda x: .055 - .085 * (x / W) ** 2 * .9
    o = s

    def pt(u, v, off=0, k=1.0):
        x = (u * 2 - 1) * W * prof(v) * k
        y = Hh * (.86 - 1.86 * v) * k
        return V((o * (bulge(x) + off), -y, x * o))
    n1, n2 = 12, 14
    m.grid(lambda u, v: pt(u, min(v, .995)), n1, n2, BLUE, 'shield', wname)
    m.grid(lambda u, v: pt(u, min(v, .995), -.014), n1, n2, WOOD_D, 'woodz', wname)
    edge = [pt(0, v / 14) for v in range(15)] + [pt(1, v / 14) for v in range(14, -1, -1)]
    m.tube(edge, .020, 6, STEEL, 'armor', wname)
    m.tube([pt(u / 8, 0) for u in range(9)], .020, 6, STEEL, 'armor', wname)
    mt = M(((0, 0, o, 0), (0, -1, 0, 0), (o, 0, 0, 0), (0, 0, 0, 1)))
    emblem(m, mt @ T(0, .03, .001), .19, .007, wname, bend=lambda x, y: bulge(x))
    for u, v in ((.5, .035), (.12, .06), (.88, .06), (.15, .36), (.85, .36), (.5, .93)):      # clous
        m.sphere(pt(u, v, .008), .020, STEEL, 'armor', 8, 5, w=wname)
    keep_p = m.part; m.part = 12                 # niveau 3 et plus : umbo ciselé
    m.sphere(pt(.5, .80, .006), (.040, .040, .040), STEEL, 'armor', 10, 6, w=wname)
    m.part = 13                                  # niveau 4 et plus : pointes d'obsidienne
    for u in (.05, .95):
        q = pt(u, .02); m.cyl(q, q + V((0, -.09, (u - .5) * .10 * o)), .022, .002, 6, STEEL, 'armor', w=wname)
    m.part = keep_p
    m.box((-o * .004, 0, 0), (.02, .11, .028), LEA, 'leather', w=wname)
    m.xf = keep


# ------------------------------------------------------------ cycles communs
def cyc(n, f):
    return [f(i / n) for i in range(n)]


def once(n, f):
    return [f(i / (n - 1)) for i in range(n)]


def run_params(t, stride=1.9, st=.40, lean=10, bounce=.035, arms=True, swing=38):
    """Course : le pied d'appui recule exactement à la vitesse du sol, donc sans glisse."""
    P = {}
    tw = math.sin(2 * math.pi * t)
    for s, n, ph in ((1, 'L', 0), (-1, 'R', .5)):
        p = (t + ph) % 1
        half_ = st * stride / 2
        if p < st:
            q = p / st; y = -half_ + 2 * half_ * q
            z = .085 + .07 * smooth(.62, 1, q); pitch = -14 * (1 - smooth(0, .2, q)) + 42 * smooth(.55, 1, q)
        else:
            q = (p - st) / (1 - st); e = q * q * (3 - 2 * q)
            y = half_ - 2 * half_ * e + .10 * math.sin(q * math.pi); z = .155 * (1 - q) + .085 * q + .27 * math.sin(math.pi * min(1, q * 1.12)) ** 1.2 * (1 - q * .35)
            pitch = 42 + 26 * math.sin(math.pi * min(1, q * 1.6)) - 56 * smooth(.35, 1, q)
        P['foot' + n] = (s * .085, y - .02, z)
        P['footr' + n] = (pitch, 0, s * 4)
        P['knee' + n] = (s * .08, -1, .1)
        if arms:
            a = math.cos(2 * math.pi * (t + ph - .02))
            P['arm' + n] = ((-swing * -a - 4, s * 9, 0), 72 + 14 * a)
    P['hip'] = (0, -.02, -.075 + bounce * math.cos(4 * math.pi * (t - st / 2 - .25)))
    P['hipr'] = (lean * .4, 2.5 * tw, 7 * math.cos(2 * math.pi * t))
    P['spine'] = (lean * .5, 0, -5 * math.cos(2 * math.pi * t))
    P['chest'] = (lean * .4, 0, -8 * math.cos(2 * math.pi * t))
    P['head'] = (-lean * .9, 0, 5 * math.cos(2 * math.pi * t))
    return P


def breathe(t, k=1):
    b = math.sin(2 * math.pi * t)
    return {'chest': (-1.4 * b * k, 0, 0), 'spine': (.8, 0, 2 * math.sin(2 * math.pi * t + 1)), 'hip': (.012 * math.sin(2 * math.pi * t), 0, -.022 + .004 * b),
            'head': (1.5 * b, 0, 9 * math.sin(2 * math.pi * t + .6)), 'footL': (.13, -.06, .085), 'footR': (-.13, .06, .085), 'footrL': (0, 0, 14), 'footrR': (0, 0, -22)}


def die_params(t, armed=None):
    k = keys(t, [(0, 0), (.25, .18), (.62, 1), (.72, .955), (.82, 1)])
    P = {'hip': (0, .34 * k, keys(t, [(0, 0), (.25, -.16), (.62, -.80), (1, -.80)])), 'hipr': (-86 * k, 0, 9 * k),
         'spine': (keys(t, [(0, 0), (.2, 22), (.6, -6), (1, 0)]), 0, 4 * k), 'chest': (keys(t, [(0, 0), (.2, 14), (.6, -8), (1, 0)]), 0, 0),
         'head': (keys(t, [(0, 0), (.25, 26), (.62, 18), (.72, -8), (1, -4)]), 0, 32 * k),
         'armL': ((-60 * math.sin(math.pi * min(1, t * 1.5)) - 4 * k, 12 + 62 * k, 0), 30 + 20 * k), 'armR': ((-70 * math.sin(math.pi * min(1, t * 1.4)), -(12 + 48 * k), 0), 40),
         'footL': keys(t, [(0, (.12, 0, .085)), (.45, (.14, -.18, .09)), (.7, (.2, -.42, .09)), (1, (.22, -.46, .06))]),
         'footR': keys(t, [(0, (-.12, 0, .085)), (.4, (-.13, -.10, .1)), (.7, (-.14, -.28, .10)), (1, (-.15, -.22, .085))]),
         'footrL': (-55 * k, 0, 25 * k), 'footrR': (-10 * k, 0, -10)}
    return P


# ------------------------------------------------------------ paysan
def worker():
    rig = Rig('worker'); hu = Human(rig); m = MB(11); b = Body(m, hu)
    b.head(SKIN, '#6b4524', .35)
    b.hair('#6b4524')
    b.torso(BLUE, 'team', 1.06)
    b.skirt(BLUE, 'team', .60, .225, 9, trim=mul(BLUE, .6))
    b.belt(1.035, .152, LEA)
    # chaperon court sur les épaules, chemise de lin
    m.loft([((0, .01, 1.355), .205, .150), ((0, .01, 1.40), .196, .138), ((0, .012, 1.445), .135, .102), ((0, .012, 1.485), .082, .078), ((0, .006, 1.515), .072, .074), ((0, .006, 1.505), .058, .06)],
           20, '#7a3b2a', 'cloth', w_torso, (False, False))
    for s in (1, -1):
        b.arm(s, [(-.03, .066), (.08, .066), (.3, .059), (.46, .058), (.50, .054)], BLUE, 'team')
        b.arm(s, [(.46, .047), (.55, .046), (.7, .045), (.76, .050), (.80, .050), (.82, .042)], LINEN, 'cloth')
        b.arm(s, [(.74, .037), (.86, .034), (.96, .027), (1.02, .026)], SKIN, 'skin')
        b.fist(s)
        b.leg(s, [(.95, .07), (.8, .070), (.62, .064), (.5, .058), (.4, .057), (.3, .054), (.18, .042), (.08, .038)], '#6e5b41', 'cloth')
        b.boot(s, '#4e3420', .035, cuff=.2)
    # tablier de cuir, bourse, couteau
    m.grid(lambda u, v: V(((u - .5) * (.20 + .05 * v), -.128 - .072 * v ** .8 - .012 * math.cos((u - .5) * 3) + .035 * abs(u - .5) * 2, 1.03 - .36 * v)), 8, 6, '#7b5733', 'leather', w_skirt)
    m.sphere((-.145, -.055, .965), (.036, .032, .045), LEA, 'leather', 10, 7, w='hips'); m.tube([(-.145, -.06, 1.0), (-.15, -.05, 1.035)], .008, 5, LEA_D, w='hips')
    m.box((.155, -.03, .95), (.018, .03, .15), LEA_D, 'leather', R('Y', 6), .004, w='hips'); m.box((.147, -.03, 1.05), (.018, .022, .07), WOOD, 'woodz', w='hips')
    # têtes variées
    m.part = 5
    m.loft([((0, .0, 1.727), .205, .215, (0, -.06, 1), '#c9a24e'), ((0, .0, 1.742), .20, .21, (0, -.06, 1), '#dcb961'), ((0, .004, 1.752), .108, .124, (0, -.06, 1), '#a97e34'), ((0, .006, 1.80), .100, .114, None, '#d6b155'), ((0, .008, 1.835), .075, .085, None, '#dcb961'), ((0, .01, 1.848), .02, .025, None, '#c9a24e')], 26, '#d8b45a', 'thatch', 'head')
    m.part = 6
    hood(m, '#7a3b2a', 'cloth', 'head')
    m.part = 7
    b.beard('#6b4524', .035)
    # outils en main droite (axe de l'outil = -Y du repère de prise)
    keep = m.xf; m.xf = hu.hand_mtx(-1, True)
    m.part = 1     # cognée
    m.loft([((0, .36, 0), .017, .02, (0, -1, 0)), ((0, .1, .0), .013, .016, (0, -1, 0)), ((0, -.40, 0), .013, .017, (0, -1, 0))], 8, WOOD, 'woody', 'tool.R')
    m.prism([(-.045, -.03), (-.05, .03), (.02, .032), (.09, .075), (.145, .085), (.155, .0), (.14, -.085), (.09, -.055), (.02, -.03)], .02, T(-.01, -.37, 0) @ R('Y', 90) @ T(0, 0, 0), STEEL_D, 'steel', w='tool.R')
    m.part = 2     # maillet de charpentier
    m.loft([((0, .12, 0), .015, .015, (0, -1, 0)), ((0, -.26, 0), .013, .013, (0, -1, 0))], 8, WOOD, 'woody', 'tool.R')
    m.box((0, -.25, 0), (.085, .085, .17), '#a07a4a', 'woodz', bev=.012, w='tool.R')
    m.xf = keep
    # charges sur l'épaule gauche
    m.part = 3
    rn = random.Random(3)
    for i, (dx, dz) in enumerate(((0, 0), (.085, .01), (.04, .075), (-.035, .06), (.12, .07))):
        x, z = .14 + dx, 1.535 + dz; r = .042 + rn.random() * .01
        m.cyl((x, -.42 - rn.random() * .1, z), (x + .02, .40 + rn.random() * .1, z - .02), r, r * .92, 9, '#6d4b2c', 'woody', w='chest')
    for y in (-.2, .2):
        m.loft([((.18, y - .012, 1.565), .125, .092, (0, 1, 0)), ((.18, y + .012, 1.565), .125, .092, (0, 1, 0))], 14, '#b89a62', 'cloth', 'chest', (False, False))
    m.part = 4
    m.loft([((.17, .05, 1.47), .10, .13), ((.18, .05, 1.54), .15, .19), ((.18, .05, 1.63), .13, .165), ((.17, .02, 1.70), .06, .08), ((.17, .0, 1.73), .035, .045), ((.17, -.01, 1.77), .06, .07)], 14, '#b59a6a', 'cloth', 'chest')
    m.tube([(.17 + .045 * math.cos(a), .005 + .055 * math.sin(a), 1.727) for a in [i * math.pi / 5 for i in range(11)]], .009, 5, LEA, w='chest')
    for i in range(16):
        a = rn.random() * 6.28; r = rn.random() * .05
        m.sphere((.17 + r * math.cos(a), -.01 + r * math.sin(a), 1.772 + rn.random() * .02), (.018, .018, .013), '#f0c544', 'gold', 7, 5, w='chest')
    m.part = 0

    def idle(t):
        P = breathe(t); P['armL'] = ((-3, 9, 0), 16 + 2 * math.sin(6.28 * t)); P['armR'] = ((2, -9, 0), 14)
        return hu.pose(P)

    def chop(t):
        G = keys(t, [(0, (-.20, -.33, 1.10)), (.22, (-.27, -.14, 1.36)), (.42, (-.20, -.02, 1.56)), (.56, (-.06, -.46, 1.08)), (.68, (-.06, -.45, 1.06)), (1, (-.20, -.33, 1.10))])
        d = keys(t, [(0, (.1, -.6, .8)), (.22, (-.2, .1, 1)), (.42, (-.35, .75, .65)), (.56, (.55, -.84, -.18)), (.68, (.52, -.84, -.12)), (1, (.1, -.6, .8))])
        tw = keys(t, [(0, 0), (.42, -26), (.56, 16), (.68, 14), (1, 0)]); ln = keys(t, [(0, 6), (.42, -8), (.56, 24), (.68, 22), (1, 6)])
        dn = V(d).normalized()
        P = {'spine': (ln * .5, 0, tw * .4), 'chest': (ln * .5, 0, tw * .6), 'head': (-ln * .2 + 6, 0, -tw * .7), 'hip': (0, .03, -.07 - .03 * (ln > 15)), 'hipr': (ln * .15, 0, tw * .3),
             'footL': (.16, -.20, .085), 'footR': (-.17, .17, .085), 'footrL': (0, 0, 10), 'footrR': (0, 0, -35),
             'handR': (tuple(G), (-.7, .5, -.4)), 'handL': (tuple(V(G) - dn * .24), (.7, .4, -.5)), 'toolR': (d, 'z', (.0, .3, -.9))}
        return hu.pose(P)

    def hammer(t):
        G = keys(t, [(0, (-.24, -.30, 1.10)), (.4, (-.30, -.08, 1.50)), (.55, (-.14, -.48, 1.06)), (.65, (-.15, -.46, 1.10)), (1, (-.24, -.30, 1.10))])
        d = keys(t, [(0, (.05, -.5, .85)), (.4, (-.1, .35, .95)), (.55, (.25, -.95, .10)), (.65, (.2, -.9, .3)), (1, (.05, -.5, .85))])
        ln = keys(t, [(0, 10), (.4, 0), (.55, 22), (.65, 20), (1, 10)])
        P = {'spine': (ln * .5, 0, -6), 'chest': (ln * .5, 0, keys(t, [(0, 0), (.4, -16), (.55, 12), (1, 0)])), 'head': (8, 0, -4), 'hip': (0, .02, -.10), 'footL': (.17, -.16, .085), 'footR': (-.17, .16, .085),
             'footrR': (0, 0, -30), 'handR': (G, (-.7, .5, -.4)), 'toolR': (d, 'z', (0, .3, -.9)), 'handL': ((.17, -.44, .98), (.7, .3, -.5))}
        return hu.pose(P)

    def carry(t):
        P = run_params(t, lean=7, bounce=.022)
        P['handL'] = ((.20, -.24, 1.50), (.8, .1, -.6), 'chest')
        P['chest'] = (P['chest'][0], -4, P['chest'][2] * .5)
        return hu.pose(P)

    def strike(t):
        G = keys(t, [(0, (-.24, -.05, 1.52)), (.14, (-.10, -.50, 1.16)), (.3, (-.10, -.46, 1.08)), (.7, (-.26, -.28, 1.15)), (1, (-.24, -.05, 1.52))])
        d = keys(t, [(0, (-.1, .5, .85)), (.14, (.2, -.95, 0)), (.3, (.3, -.9, -.2)), (.7, (0, -.4, .9)), (1, (-.1, .5, .85))])
        ln = keys(t, [(0, -4), (.14, 20), (.3, 18), (.7, 6), (1, -4)])
        P = {'spine': (ln * .5, 0, 0), 'chest': (ln * .5, 0, keys(t, [(0, -24), (.14, 18), (.3, 16), (1, -24)])), 'hip': (0, 0, -.06), 'footL': (.15, -.2, .085), 'footR': (-.16, .2, .085), 'footrR': (0, 0, -30),
             'handR': (G, (-.7, .5, -.3)), 'toolR': (d, 'z', (0, .3, -.9)), 'armL': ((-28, 16, 0), 65)}
        return hu.pose(P)
    rig.clips = [('idle', True, cyc(24, idle)), ('run', True, cyc(20, lambda t: hu.pose(run_params(t)))), ('attack', True, cyc(24, strike)), ('chop', True, cyc(24, chop)),
                 ('hammer', True, cyc(20, hammer)), ('carry', True, cyc(20, carry)), ('die', False, once(20, lambda t: hu.pose(die_params(t))))]
    return m, rig


def hood(m, col, mat, w):
    c = V((0, .008, 1.685))

    def fn(p, n):
        k = 1.0
        if n.y < -.25 and n.z < .62:      # ouverture du visage
            f = smooth(.25, .6, -n.y)
            p = V((p.x * (1 + .12 * f), p.y * (1 - .42 * f), p.z))
        if n.z < -.5:
            p = V((p.x * 1.05, p.y, p.z))
        if n.y > .3 and n.z > .1:
            p += V((0, .035 * n.y, .012))
        return p
    vs0 = len(m.v)
    # calotte puis pans, sans la zone du visage
    seg = 28; vs = []
    rows = [(0.0, .004, .004, .135), (.25, .055, .066, .125), (.5, .088, .105, .085), (.75, .100, .122, .03), (1.0, .100, .120, -.03), (1.25, .094, .110, -.085), (1.5, .098, .108, -.135), (1.7, .15, .13, -.20)]
    for r, rx, ry, z in rows:
        for i in range(seg):
            a = 2 * math.pi * i / seg
            x, y = rx * math.cos(a), ry * math.sin(a)
            vs.append(c + V((x, y, z + (.02 * math.sin(a) if r < .4 else 0))))
    fs = []
    for j in range(len(rows) - 1):
        for i in range(seg):
            a = (i + .5) / seg * 360
            if 2 <= j <= 4 and 232 < a < 308:
                continue
            fs.append((j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i))
    m.add(vs, fs, col, mat, w)
    face = [vs[2 * seg + i] for i in range(18, 25)] + [vs[j * seg + 24] for j in (3, 4)] + [vs[5 * seg + i] for i in range(24, 17, -1)] + [vs[j * seg + 18] for j in (4, 3, 2)]
    m.tube(face, .010, 6, mul(col, .85), mat, w)
    m.tube([c + V((0, .09, .09)), c + V((0, .16, .06)), c + V((0, .19, -.02)), c + V((0, .18, -.14))], .032, 8, col, mat, w, taper=.25)


# ------------------------------------------------------------ niveaux d'équipement
# La Forge change la teinte des matières « armor » et « weapon » (nuanceur) et découvre ces parties :
#   armure 10 (cuir et plus), 11 (fer et plus), 12 (or et plus), 13 (obsidienne), 14 (cimier)
#   arme   15 (cuir et plus), 16 (fer et plus), 17 (obsidienne), 18 (houppe)
#   19 heaume du cavalier (fer et plus), 20 tête et cale du cavalier (toile et cuir)
def pauldrons(m, b, k=1.0):
    """Spallières à lames qui s'étoffent avec le niveau."""
    keep = m.part
    for s in (1, -1):
        n = b.w('uparm.' + ('L' if s > 0 else 'R')); o = side(SH, s)
        m.part = 11
        for j, (r, z) in enumerate(((.098, .022), (.090, -.030), (.080, -.075))):
            c = o + V((s * (.020 + .020 * j), 0, z))
            m.sphere(c, (r * k, r * 1.06 * k, r * .72 * k), STEEL, 'armor', 14, 7, lambda p, q, r=r: V((p.x, p.y, max(p.z, -.10 * r))), n)
        m.part = 12
        m.tube([o + V((s * .02 + .100 * k * math.cos(a) * s, .100 * k * math.sin(a), .030)) for a in [rad(q) for q in range(-90, 91, 30)]], .012, 6, STEEL, 'armor', n)
        m.part = 13
        for a, l in ((0, .13), (42, .10), (-42, .10)):
            d = V((s * math.cos(rad(a)) * .72, math.sin(rad(a)) * .72, .70)); q = o + V((s * .02, 0, .02)) + d * .075 * k
            m.loft([(q, .022, .018, d), (q + d * l * .55, .013, .011, d), (q + d * l, .001, .001, d)], 5, STEEL, 'armor', n, smooth=False)
    m.part = keep


def plume(m, w, z=1.86, k=1.0):
    """Cimier : porte-plumet d'obsidienne et haut panache aux couleurs du camp."""
    keep = m.part; m.part = 14
    m.cyl((0, .01, z - .02), (0, .01, z + .06), .030 * k, .020 * k, 8, STEEL, 'armor', w=w)
    rn = random.Random(7)
    for i in range(7):
        a = (i - 3) * .20; L = (.46 - .035 * abs(i - 3)) * k
        pts = [V((math.sin(a) * L * t * .55, .02 + .42 * k * t ** 1.8, z + .04 + L * math.sin(min(1.0, t * 1.02) * 2.2) * .80)) for t in (0, .2, .4, .6, .8, 1)]
        rg = []
        for j, q in enumerate(pts):
            d = pts[min(j + 1, 5)] - pts[max(j - 1, 0)]; r = (.018, .040, .050, .048, .038, .006)[j] * k
            rg.append((q, r * .62, r, d))
        m.loft(rg, 7, mul(BLUE, 1.0 + rn.uniform(-.18, .22)), 'team', w)
    m.part = keep


def tassel(m, y, w, k=1.0):
    """Houppe de crin sous le fer d'une arme d'hast (repère d'outil, axe -Y)."""
    keep = m.part; m.part = 18
    m.loft([((0, y + .03, 0), .024 * k, .024 * k, (0, 1, 0)), ((0, y + .08, 0), .060 * k, .060 * k, (0, 1, 0)), ((0, y + .22, 0), .068 * k, .068 * k, (0, 1, 0)), ((0, y + .32, 0), .030 * k, .030 * k, (0, 1, 0))], 10, BLUE, 'team', w)
    m.part = keep


def spearhead(m, y, w, k=1.0):
    """Fer de lance (repère d'outil, axe -Y) : douille, ailerons, puis lame d'obsidienne éclatée."""
    keep = m.part
    m.loft([((0, y + .13, 0), .019, .019, (0, -1, 0)), ((0, y, 0), .016, .016, (0, -1, 0)), ((0, y - .04, 0), .012, .010, (0, -1, 0)), ((0, y - .12, 0), .050 * k, .010, (0, -1, 0)), ((0, y - .36 * k, 0), .001, .001, (0, -1, 0))], 8, STEEL, 'weapon', w, smooth=False)
    m.part = 15
    for j in range(5): m.cyl((0, y + .17 + j * .035, 0), (0, y + .19 + j * .035, 0), .022, .022, 8, LEA, 'leather', w=w)
    m.part = 16
    for s in (1, -1): m.loft([((s * .012, y + .03, 0), .010, .020, (s, 0, 0)), ((s * .06 * k, y + .01, 0), .008, .016, (s, -.4, 0)), ((s * .105 * k, y - .045, 0), .001, .002, (s, -.8, 0))], 6, STEEL, 'weapon', w, smooth=False)
    m.part = 17
    for s in (1, -1):
        for q, l in ((-.10, .075), (-.18, .060)): m.loft([((s * .022, y + q, 0), .008, .030, (s, -.3, 0)), ((s * (.022 + l) * k, y + q - .06, 0), .001, .002, (s, -.7, 0))], 5, STEEL, 'weapon', w, smooth=False)
    m.part = keep


# ------------------------------------------------------------ lancier
def soldier():
    rig = Rig('soldier'); hu = Human(rig); m = MB(12); b = Body(m, hu)
    b.head(SKIN2, '#3c2817', .4); b.hair('#3c2817')
    b.torso('#8b939a', 'mail', 1.10)
    b.skirt('#8b939a', 'mail', .58, .205, 9, r0=.150, amp=.012)
    # tabard d'équipe, galon doré
    b.torso(BLUE, 'team', 1.15)
    b.skirt(BLUE, 'team', .66, .228, 9, top=1.03, r0=.164, amp=.015, trim=GOLD)
    b.belt(1.035, .168, LEA_D, .042)
    emblem(m, FRONT(0, -.139, 1.27), .105, .008, {'chest': .8, 'spine': .2})
    # camail
    m.loft([((0, .01, 1.35), .232, .160), ((0, .01, 1.405), .222, .152), ((0, .012, 1.44), .185, .130), ((0, .012, 1.47), .130, .108), ((0, .008, 1.505), .096, .094), ((0, .004, 1.56), .088, .099), ((0, .006, 1.60), .084, .101), ((0, .006, 1.60), .070, .07)],
           22, '#98a0a7', 'mail', lambda p: {'chest': 1 - smooth(1.44, 1.52, p.z), 'neck': smooth(1.44, 1.52, p.z) * .5, 'head': smooth(1.44, 1.52, p.z) * .5} if p.z < 1.53 else {'head': 1}, (False, False))
    for s in (1, -1):
        b.arm(s, [(-.04, .072), (.08, .073), (.3, .064), (.5, .057), (.7, .052), (.8, .050), (.82, .04)], '#8b939a', 'mail')
        b.arm(s, [(.78, .045), (.80, .05), (.96, .040), (1.0, .044), (1.01, .034)], LEA, 'leather')
        m.sphere(side(SH, s) + V((s * .012, 0, .005)), (.080, .084, .062), STEEL, 'armor', 14, 8, lambda p, n: V((p.x - s * .012, p.y, max(p.z, -.03))), 'uparm.' + ('L' if s > 0 else 'R'))
        b.fist(s, '#6d5136', 'leather')
        b.leg(s, [(.95, .07), (.8, .070), (.62, .066), (.5, .054), (.4, .041), (.3, .038), (.18, .034), (.08, .036)], '#4a4038', 'cloth')
        n = 'L' if s > 0 else 'R'
        m.sphere((s * .1, -.028, .5), (.056, .050, .062), STEEL, 'armor', 12, 8, w={'thigh.' + n: .5, 'shin.' + n: .5})
        m.loft([((s * .102, -.012, .45), .064, .064), ((s * .103, -.006, .36), .068, .070), ((s * .105, .004, .24), .056, .060), ((s * .105, .010, .13), .049, .053)], 14, STEEL, 'armor', 'shin.' + n, (False, False))
        b.boot(s, '#33251a', .02, cuff=.16)
    # fauchon au côté
    m.box((.195, .06, .86), (.022, .045, .40), LEA_D, 'leather', R('X', -18), .006, w={'hips': .7, 'thigh.L': .3})
    m.box((.180, -.005, 1.065), (.024, .13, .018), STEEL_D, 'steel', R('X', -18), .004, w='hips'); m.cyl((.18, -.01, 1.07), (.176, -.045, 1.17), .012, .012, 8, LEA, 'leather', w='hips'); m.sphere((.175, -.05, 1.185), .02, GOLD, 'gold', 8, 6, w='hips')
    m.part = 5     # chapel de fer
    m.loft([((0, 0, 1.708), .168, .184, None, STEEL_D), ((0, 0, 1.722), .170, .186), ((0, .002, 1.752), .112, .130), ((0, .004, 1.80), .101, .119), ((0, .006, 1.845), .070, .086), ((0, .008, 1.868), .02, .026)], 26, STEEL, 'armor', 'head')
    m.tube([(0, y, z) for y, z in ((-.127, 1.755), (-.112, 1.812), (-.07, 1.857), (.01, 1.876), (.085, 1.857), (.124, 1.812), (.134, 1.755))], .008, 6, STEEL_D, 'armor', 'head')
    m.part = 6     # cervelière à nasal
    m.loft([((0, .004, 1.690), .094, .114), ((0, .004, 1.75), .096, .116), ((0, .006, 1.80), .084, .103), ((0, .01, 1.85), .05, .066), ((0, .012, 1.885), .012, .015)], 22, STEEL, 'armor', 'head')
    m.loft([((0, .004, 1.688), .099, .119), ((0, .004, 1.712), .099, .119)], 22, STEEL, 'armor', 'head', (False, False), smooth=False)
    m.box((0, -.124, 1.668), (.022, .010, .085), STEEL, 'armor', bev=.003, w='head')
    m.part = 7
    b.beard('#3c2817', .02)
    m.part = 0
    # lance
    keep = m.xf; m.xf = hu.hand_mtx(-1, True)
    m.loft([((0, 1.02, 0), .012, .012, (0, -1, 0)), ((0, .9, 0), .0155, .0155, (0, -1, 0)), ((0, -1.05, 0), .0135, .0135, (0, -1, 0))], 8, WOOD, 'woody', 'tool.R')
    spearhead(m, -1.13, 'tool.R', 1.15); tassel(m, -1.10, 'tool.R')
    m.cyl((0, 1.0, 0), (0, 1.08, 0), .016, .003, 8, STEEL_D, 'steel', w='tool.R')
    m.grid(lambda u, v: V((.012 + u * .30, -.93 + v * .17 * (1 - u * .55) + .03 * u, .014 * math.sin(u * 7))), 6, 2, BLUE, 'team', 'tool.R')
    m.xf = keep
    heater(m, hu, 1, 'tool.L'); pauldrons(m, b); plume(m, 'head', 1.865)

    SHL = lambda P, x=.30, y=-.24, z=1.14, nx=.62: P.update({'handL': ((x, y, z), (.8, .3, -.6)), 'toolL': ((.04, 0, 1), 'x', (nx, -.8, 0))})

    def idle(t):
        P = breathe(t); P['handR'] = ((-.31, -.17, 1.10 + .003 * math.sin(6.28 * t)), (-.6, .7, -.5)); P['toolR'] = ((-.03, -.05, 1), 'z', (0, 1, 0)); SHL(P); return hu.pose(P)

    def run(t):
        P = run_params(t, lean=9); a = math.cos(6.283 * (t + .5)); by = P['hip'][2]
        P['handR'] = ((-.29, -.10 - .07 * a, 1.03 + by * .8), (-.6, .8, -.2)); P['toolR'] = ((.02, -.74 , .66), 'z', (0, .6, .8)); SHL(P, .29, -.27, 1.16 + by, .5); return hu.pose(P)

    def att(t):
        G = keys(t, [(0, (-.30, .20, 1.22)), (.13, (-.16, -.60, 1.25)), (.22, (-.16, -.60, 1.24)), (.5, (-.27, -.05, 1.20)), (1, (-.30, .20, 1.22))])
        k = keys(t, [(0, 0), (.13, 1), (.22, 1), (.5, .15), (1, 0)])
        P = {'hip': (0, .06 - .20 * k, -.09 - .05 * k), 'hipr': (6 * k, 0, -22 + 30 * k), 'spine': (4 + 8 * k, 0, -10 + 16 * k), 'chest': (2 + 6 * k, 0, -16 + 34 * k), 'head': (-4 - 10 * k, 0, 40 - 62 * k),
             'footL': (.13, -.30 - .10 * k, .085), 'footR': (-.16, .28, .085 + .03 * k), 'footrR': (24 * k, 0, -40), 'handR': (G, (-.8, .5, -.1)), 'toolR': ((.08, -1, -.02), 'z', (0, .1, 1))}
        SHL(P, .27, -.34 - .08 * k, 1.20, .45); return hu.pose(P)

    def die(t):
        P = die_params(t); return hu.pose(P)
    rig.clips = [('idle', True, cyc(24, idle)), ('run', True, cyc(20, run)), ('attack', True, cyc(28, att)), ('die', False, once(20, die))]
    return m, rig


# ------------------------------------------------------------ archer
def archer():
    rig = Rig('archer'); hu = Human(rig); m = MB(13); b = Body(m, hu)
    gl = hu.r['tool.L'][1]; Dl = hu.dn(1).inverted()
    sc = V(gl) + Dl @ V((0, 0, .165))
    rig.bone('string', 'tool.L', sc, sc + V((0, -.05, 0)))
    b.head(SKIN, '#7b4a22', .25); b.hair('#7b4a22', long=.02)
    b.torso('#a08a62', 'cloth', 1.10)
    b.skirt('#a08a62', 'cloth', .70, .192, 9, r0=.150, amp=.008)
    # gambison matelassé ouvert sur un surcot d'équipe
    b.torso(BLUE, 'team', 1.145); b.skirt(BLUE, 'team', .80, .205, 9, r0=.164, top=1.03, amp=.010, trim=GOLD)
    b.belt(1.035, .167, LEA)
    emblem(m, FRONT(.0, -.137, 1.25), .075, .007, {'chest': .7, 'spine': .3})
    for s in (1, -1):
        b.arm(s, [(-.03, .070), (.08, .070), (.18, .068), (.2, .075), (.34, .066), (.36, .060), (.5, .056), (.68, .050), (.8, .046), (.86, .044)], '#a08a62', 'cloth')
        b.arm(s, [(.70, .050), (.72, .056), (.95, .043), (.99, .045), (1.0, .03)], STEEL, 'armor')
        b.fist(s, SKIN)
        b.leg(s, [(.95, .07), (.8, .070), (.62, .064), (.5, .058), (.4, .057), (.3, .055), (.18, .042), (.08, .038)], '#5a4a36', 'cloth')
        b.boot(s, '#5b3b22', .03, cuff=.36)
    # carquois dans le dos et baudrier
    q0, q1 = V((-.05, .150, 1.10)), V((-.15, .155, 1.50))
    m.loft([(q0, .042, .035, q1 - q0), (q0.lerp(q1, .05), .050, .042, q1 - q0), (q0.lerp(q1, .95), .060, .050, q1 - q0), (q1, .064, .054, q1 - q0), (q1, .050, .04, q1 - q0)], 12, LEA, 'leather', 'chest', (True, False))
    m.loft([(q0.lerp(q1, .9), .064, .054, q1 - q0), (q0.lerp(q1, .97), .067, .057, q1 - q0)], 12, GOLD, 'gold', 'chest', (False, False))
    d = (q1 - q0).normalized(); rn = random.Random(4)
    for i in range(9):
        o = V((rn.uniform(-.035, .035), rn.uniform(-.028, .028), 0)); p = q1 + o
        m.cyl(p - d * .2, p + d * (.14 + rn.random() * .04), .004, .004, 5, '#c9b07c', 'woodz', w='chest'); fletch(m, p + d * .13, d, 'chest', '#e9e2d0' if i % 3 else '#b03a2e')
    m.tube([(-.16, .10, 1.42), (-.13, -.02, 1.455), (-.06, -.128, 1.37), (.06, -.14, 1.20), (.155, -.07, 1.09), (.16, .06, 1.07), (.05, .13, 1.12)], .013, 6, LEA_D, 'leather', w_torso)
    m.part = 5
    hood(m, BLUE, 'team', 'head')
    m.part = 6     # bycoket à plume
    m.loft([((0, -.02, 1.728), .112, .175, (0, .10, 1), mul(BLUE, .7)), ((0, -.01, 1.758), .115, .168, (0, .10, 1), mul(BLUE, .7)), ((0, .004, 1.752), .100, .120, (0, .06, 1)), ((0, .008, 1.81), .092, .110), ((0, .012, 1.855), .055, .07), ((0, .014, 1.868), .012, .015)], 22, BLUE, 'team', 'head')
    m.grid(lambda u, v: V((.104 + .012 * math.sin(u * 3), .0 + u * .24, 1.77 + .16 * math.sin(u * 2.1) + (v - .5) * .05 * math.sin(min(1, u * 1.15 + .12) * math.pi) ** .6)), 10, 2, '#e8dfc8', 'cloth', 'head')
    m.part = 7
    b.beard('#7b4a22', .045)
    # plastron de brigandine et armet léger, selon le niveau
    m.part = 10
    m.loft([((0, .0, 1.10), .173, .128), ((0, -.002, 1.20), .182, .134), ((0, -.003, 1.30), .194, .137), ((0, -.002, 1.385), .188, .126), ((0, .006, 1.43), .150, .104)], 20, STEEL, 'armor', b.w(w_torso), (False, False), expo=.9)
    for s in (1, -1): m.sphere(side(SH, s) + V((s * .012, 0, .008)), (.084, .088, .066), STEEL, 'armor', 14, 8, lambda p, n: V((p.x, p.y, max(p.z, -.03))), 'uparm.' + ('L' if s > 0 else 'R'))
    m.part = 11
    m.loft([((0, .012, 1.735), .121, .140), ((0, .012, 1.75), .124, .143), ((0, .012, 1.765), .114, .134), ((0, .013, 1.82), .102, .122), ((0, .016, 1.872), .066, .082), ((0, .018, 1.892), .012, .015)], 22, STEEL, 'armor', 'head')
    m.part = 0
    pauldrons(m, b, .94); plume(m, 'head', 1.885, .92)
    # arc long
    keep = m.xf; m.xf = hu.hand_mtx(1, True)
    pts = [(0, -.86 + 1.72 * i / 16) for i in range(17)]
    rg = []
    for _, y in pts:
        k = abs(y) / .86; z = .165 * k ** 2.1 - .0
        rg.append(((0, y, z), .010 + .006 * (1 - k), .011 + .007 * (1 - k), (0, 1, .33 * k * (1 if y > 0 else -1))))
    m.loft(rg, 8, '#8f5f2c', 'woody', 'tool.L')
    m.cyl((0, -.06, .001), (0, .06, .001), .019, .019, 8, LEA, 'leather', w='tool.L')
    for s in (1, -1):
        m.cyl((0, s * .84, .158), (0, s * .885, .172), .014, .008, 6, '#e8dfc8', 'weapon', w='tool.L')
        m.part = 15; m.loft([((0, s * .10, .003), .020, .020, (0, s, 0)), ((0, s * .24, .012), .019, .019, (0, s, .1))], 8, LEA, 'leather', 'tool.L')
        m.part = 16; m.loft([((0, s * .46, .044), .018, .019, (0, s, .25)), ((0, s * .60, .078), .018, .019, (0, s, .3)), ((0, s * .84, .158), .016, .016, (0, s, .33))], 8, STEEL, 'weapon', 'tool.L')
        m.part = 17; m.loft([((0, s * .74, .125), .012, .030, (0, .2, -1)), ((0, s * .82, .040), .001, .003, (0, .2, -1))], 5, STEEL, 'weapon', 'tool.L', smooth=False); m.loft([((0, s * .60, .078), .012, .028, (0, .2, -1)), ((0, s * .67, .005), .001, .003, (0, .2, -1))], 5, STEEL, 'weapon', 'tool.L', smooth=False)
        m.part = 18; m.loft([((0, s * .86, .165), .014, .014), ((0, s * .86, .10), .034, .034), ((0, s * .86, -.02), .036, .036), ((0, s * .86, -.10), .010, .010)], 8, BLUE, 'team', 'tool.L')
        m.part = 0
        m.add([(-.002, s * .862, .166), (.002, s * .862, .166), (.002, 0, .165), (-.002, 0, .165), (0, s * .862, .164), (0, s * .862, .168), (0, 0, .167), (0, 0, .163)], [(0, 1, 2, 3), (4, 5, 6, 7)], '#efe6d0', 'cloth', ['tool.L', 'tool.L', 'string', 'string', 'tool.L', 'tool.L', 'string', 'string'])
    m.xf = hu.hand_mtx(-1, True)
    m.cyl((0, -.76, 0), (0, .02, 0), .0045, .0045, 6, '#cdb47e', 'woody', w='tool.R'); m.loft([((0, -.75, 0), .010, .004, (0, -1, 0)), ((0, -.80, 0), .001, .001, (0, -1, 0))], 6, STEEL, 'weapon', 'tool.R'); fletch(m, V((0, -.03, 0)), V((0, 1, 0)), 'tool.R', '#e9e2d0')
    m.xf = keep

    def finish(P, draw=None, aim=(0, -1, .06)):
        out = hu.pose(P)
        Ht, gp = hu.W['tool.L']
        c = gp + Ht @ V((0, 0, .165))
        if draw is not None:
            c = hu.W['tool.R'][1]
        out['string'] = T(c) @ (Ht @ hu.dn(1)).to_4x4() @ T(-sc)
        return out
    QV = (-.12, .152, 1.32)

    def stow(P):
        P['toolposR'] = QV; P['toolR'] = ((.25, 0, -1), 'x', (1, 0, 0))

    def idle(t):
        P = breathe(t); P['handL'] = ((.30, -.20, 1.02), (.8, .5, -.4)); P['toolL'] = ((.10, -.12, 1), 'z', (.2, 1, 0)); P['armR'] = ((0, -10, 0), 18); stow(P); return finish(P)

    def run(t):
        P = run_params(t, lean=11); P['handL'] = ((.32, -.22 + .06 * math.cos(6.283 * t), 1.05 + P['hip'][2]), (.8, .5, -.3)); P['toolL'] = ((.2, -.75, .62), 'z', (0, .7, .7)); stow(P); return finish(P)

    def att(t):
        aim = V((.04, -1, .07)).normalized()
        a = keys(t, [(0, 1), (.2, .9), (.36, .55), (.55, .7), (.72, 1), (1, 1)])
        LH = V((.05, -.74, 1.46)).lerp(V((.22, -.50, 1.20)), 1 - a)
        full = V((-.115, -.03, 1.52)); nock = LH - aim * -0 + V((0, .165, 0))
        P = {'hip': (0, 0, -.045), 'hipr': (0, 0, -48), 'spine': (0, 0, -10), 'chest': (-2, 0, -14), 'neck': (0, 0, 26), 'head': (-2, 0, 40), 'footL': (.14, -.20, .085), 'footR': (-.13, .20, .085), 'footrL': (0, 0, -14), 'footrR': (0, 0, -78),
             'kneeL': (.1, -1, 0), 'kneeR': (-1, -.3, 0), 'handL': (tuple(LH), (.6, .4, -.7))}
        up = V((.10 * (1 - a), -.25 * (1 - a), 1))
        P['toolL'] = (tuple(up), 'z', tuple(-aim))
        draw = None
        if t < .035:
            RH = full; draw = 1
        elif t < .15:
            RH = full.lerp(V((-.24, .10, 1.50)), smooth(.035, .15, t))
        elif t < .56:
            RH = V(keys(t, [(.15, (-.24, .10, 1.50)), (.27, (-.25, .13, 1.62)), (.32, (-.25, .12, 1.64)), (.56, tuple(LH + V((-.01, .17, .0))))]))
        elif t < .62:
            RH = LH + V((-.01, .168, 0)); draw = 1
        else:
            RH = (LH + V((-.01, .168, 0))).lerp(full, smooth(.62, .92, t)); draw = 1
        P['handR'] = (tuple(RH), (-.75, .35, .15) if t < .1 or t > .5 else (-.8, .1, .3))
        if .035 <= t < .30:
            stow(P)
        elif t < .56 and t >= .30:
            d = V((.25, 0, -1)).lerp(aim, smooth(.32, .54, t)); P['toolR'] = (tuple(d), 'x', (1, 0, 0))
        else:
            d = (LH + V((0, 0, .012)) - RH) if (LH - RH).length > .1 else aim
            P['toolR'] = (tuple(d), 'x', (1, 0, 0))
        return finish(P, draw)

    def die(t):
        P = die_params(t); stow(P); return finish(P)
    rig.clips = [('idle', True, cyc(24, idle)), ('run', True, cyc(20, run)), ('attack', True, cyc(40, att)), ('die', False, once(20, die))]
    return m, rig


def fletch(m, p, d, w, col):
    d = V(d).normalized(); a = d.orthogonal().normalized()
    for i in range(3):
        q = (M.Rotation(i * 2.0944, 3, d) @ a) * .017
        m.add([p, p + d * .012 + q, p + d * .065 + q, p + d * .075], [(0, 1, 2, 3)], col, 'cloth', w, False)


# ------------------------------------------------------------ chevalier
def horse_bones(rig):
    rig.bone('body', None, (0, .1, 1.12), (0, -.25, 1.12))
    rig.bone('hneck', 'body', (0, -.58, 1.24), (0, -.86, 1.58))
    rig.bone('hneck2', 'hneck', (0, -.80, 1.50), (0, -.98, 1.76))
    rig.bone('hhead', 'hneck2', (0, -.97, 1.77), (0, -1.28, 1.50))
    rig.bone('tail', 'body', (0, .82, 1.22), (0, .95, .95)); rig.bone('tail2', 'tail', (0, .95, .92), (0, .98, .55))
    for s, n in ((1, 'L'), (-1, 'R')):
        rig.bone('fu.' + n, 'body', (s * .15, -.50, 1.02), (s * .15, -.50, .58)); rig.bone('fl.' + n, 'fu.' + n, (s * .15, -.50, .58), (s * .15, -.50, .16)); rig.bone('fh.' + n, 'fl.' + n, (s * .15, -.50, .16), (s * .15, -.56, .02))
        rig.bone('bu.' + n, 'body', (s * .16, .56, 1.06), (s * .16, .64, .60)); rig.bone('bl.' + n, 'bu.' + n, (s * .16, .64, .60), (s * .16, .58, .16)); rig.bone('bh.' + n, 'bl.' + n, (s * .16, .58, .16), (s * .16, .52, .02))


def horse_pose(rig, P):
    g = P.get; out = {}; mv = g('move', M.Identity(4))
    Hb = rot3(*g('body', (0, 0, 0))); pb = V((0, .1, 1.12)) + V(g('off', (0, 0, 0)))
    W = {'body': (Hb, pb)}

    def put(n, H, pos, D=None):
        W[n] = (H, pos); out[n] = mv @ T(pos) @ (H @ D if D else H).to_4x4() @ T(-rig.head(n))
    put('body', Hb, pb)
    for n, p in (('hneck', 'body'), ('hneck2', 'hneck'), ('hhead', 'hneck2'), ('tail', 'body'), ('tail2', 'tail')):
        H, pos = W[p]; put(n, H @ rot3(*g(n, (0, 0, 0))), pos + H @ (rig.head(n) - rig.head(p)))
    for s, n in ((1, 'L'), (-1, 'R')):
        for a, pole in (('f', (0, -1, 0)), ('b', (0, 1, 0))):
            u, l, h = a + 'u.' + n, a + 'l.' + n, a + 'h.' + n
            S0 = pb + Hb @ (rig.head(u) - rig.head('body'))
            tg = V(g(a + n, tuple(rig.head(h))));
            if g('local'):
                tg = pb + Hb @ (tg - rig.head('body')); pole = tuple(Hb @ V(pole))
            l1, l2 = (rig.head(l) - rig.head(u)).length, (rig.head(h) - rig.head(l)).length
            H1, H2, E, Wr = two_bone(S0, tg, l1 * 1.003, l2 * 1.003, pole, a == 'f')
            put(u, H1, S0, to_down(rig.head(l) - rig.head(u))); put(l, H2, E, to_down(rig.head(h) - rig.head(l)))
            put(h, (Hb if g('local') else M.Identity(3)) @ rot3(g(a + 'r' + n, 0), 0, 0), Wr)
    return out, W


def horse_mesh(m, coat='#6b4128'):
    Y = (0, -1, 0)
    wb = lambda p: top3({'body': 1 - .35 * smooth(.62, .8, -p.y) , 'hneck': .35 * smooth(.62, .8, -p.y)})
    m.loft([((0, .90, 1.16), .03, .05, Y), ((0, .86, 1.15), .13, .16, Y), ((0, .72, 1.12), .225, .245, Y), ((0, .5, 1.10), .255, .265, Y), ((0, .22, 1.08), .235, .255, Y), ((0, -.05, 1.07), .245, .27, Y), ((0, -.32, 1.08), .24, .285, Y), ((0, -.54, 1.11), .215, .28, Y), ((0, -.70, 1.13), .16, .22, Y), ((0, -.78, 1.14), .06, .1, Y)], 20, coat, 'coat', wb)
    nk = lambda p: top3({'body': 1 - smooth(1.12, 1.34, p.z), 'hneck': smooth(1.12, 1.34, p.z) * (1 - smooth(1.44, 1.6, p.z)), 'hneck2': smooth(1.44, 1.6, p.z)})
    m.loft([((0, -.50, 1.18), .13, .27, (0, -.75, .65)), ((0, -.62, 1.30), .115, .225, (0, -.7, .7)), ((0, -.74, 1.44), .095, .175, (0, -.65, .75)), ((0, -.86, 1.59), .08, .135, (0, -.6, .8)), ((0, -.94, 1.70), .072, .115, (0, -.7, .7)), ((0, -.99, 1.76), .05, .07, (0, -.8, .6))], 16, coat, 'coat', nk)
    hd = (0, -.76, -.65)
    m.loft([((0, -.925, 1.80), .05, .06, hd), ((0, -.96, 1.755), .078, .105, hd), ((0, -1.03, 1.70), .080, .115, hd), ((0, -1.11, 1.63), .066, .092, hd), ((0, -1.20, 1.55), .050, .066, hd), ((0, -1.27, 1.49), .050, .062, hd, '#3a2519'), ((0, -1.305, 1.46), .042, .050, hd, '#2a1b13'), ((0, -1.32, 1.448), .02, .025, hd, '#2a1b13')], 16, coat, 'coat', 'hhead')
    for s in (1, -1):
        m.sphere((s * .070, -1.045, 1.735), (.014, .020, .018), '#150d08', 'eye', 10, 7, w='hhead'); m.sphere((s * .026, -1.312, 1.475), (.010, .008, .014), '#0e0806', 'matte', 7, 5, w='hhead')
        m.loft([((s * .045, -.935, 1.83), .022, .016), ((s * .052, -.935, 1.88), .024, .012), ((s * .050, -.945, 1.945), .003, .003)], 8, coat, 'coat', 'hhead')
        n = 'L' if s > 0 else 'R'; x = s * .15
        wf = lambda p: top3({'body': smooth(.9, 1.1, p.z) * .7, 'fu.' + n: (1 - smooth(.9, 1.1, p.z) * .7) * smooth(.52, .64, p.z), 'fl.' + n: (1 - smooth(.52, .64, p.z)) * smooth(.12, .2, p.z), 'fh.' + n: 1 - smooth(.12, .2, p.z)})
        m.loft([((x * .9, -.48, 1.12), .10, .16), ((x, -.49, .95), .092, .125), ((x, -.50, .76), .066, .078), ((x, -.505, .62), .054, .060), ((x, -.51, .57), .055, .060), ((x, -.50, .48), .042, .045), ((x, -.50, .30), .036, .038), ((x, -.50, .20), .044, .046), ((x, -.515, .12), .038, .042)], 12, coat, 'coat', wf)
        x = s * .16
        wb2 = lambda p: top3({'body': smooth(.92, 1.15, p.z) * .7, 'bu.' + n: (1 - smooth(.92, 1.15, p.z) * .7) * smooth(.54, .66, p.z), 'bl.' + n: (1 - smooth(.54, .66, p.z)) * smooth(.12, .2, p.z), 'bh.' + n: 1 - smooth(.12, .2, p.z)})
        m.loft([((x * .85, .55, 1.18), .12, .23), ((x, .55, 1.0), .115, .19), ((x, .58, .82), .080, .115), ((x, .625, .68), .055, .070), ((x, .645, .60), .050, .066), ((x, .625, .50), .043, .050), ((x, .59, .30), .038, .040), ((x, .58, .20), .046, .048), ((x, .565, .12), .040, .043)], 12, coat, 'coat', wb2)
        for y, h in ((-.52, 'fh.'), (.56, 'bh.')):
            xx = s * (.15 if y < 0 else .16)
            m.loft([((xx, y, .125), .046, .050, None, '#e6ddcc'), ((xx, y - .012, .075), .050, .056, None, '#2c211a'), ((xx, y - .025, .0), .062, .072, None, '#2c211a')], 12, '#2c211a', 'coat', h + n)
    # crinière et queue
    rn = random.Random(8)
    for i in range(15):
        t = i / 14; p = V((0, -.44, 1.42)).lerp(V((0, -.93, 1.85)), t) + V((0, .03 * math.sin(t * 3.14), 0))
        s = rn.choice((-1, 1)) * .5 + .6
        m.loft([(p, .020, .045, (0, -.5, .8)), (p + V((s * .07, .03, -.05)), .014, .040, (s, 0, -.6)), (p + V((s * .10, .05, -.17)), .003, .008, (0, 0, -1))], 6, '#1f140d', 'hair', nk)
    tw = lambda p: {'tail': smooth(.8, 1.0, p.z), 'tail2': 1 - smooth(.8, 1.0, p.z)}
    m.loft([((0, .84, 1.24), .03, .03, (0, 1, -.3)), ((0, .93, 1.17), .045, .05, (0, .6, -.8)), ((0, .98, 1.0), .06, .065, (0, .1, -1)), ((0, .99, .8), .065, .06, (0, 0, -1)), ((0, .97, .6), .05, .045, (0, 0, -1)), ((0, .96, .45), .008, .008, (0, 0, -1))], 10, '#1f140d', 'hair', tw)


def knight():
    rig = Rig('knight'); horse_bones(rig)
    base = T(0, .04, .55)
    hu = Human(rig, 'k.', base, 'body'); m = MB(14); b = Body(m, hu)
    horse_mesh(m)
    # caparaçon semé d'armes, bordure dorée
    seg = 44; nv = 7; vs = []; cs = []; ws = []
    for j in range(nv + 1):
        t = j / nv
        for i in range(seg):
            a = 2 * math.pi * i / seg; ca, sa = math.cos(a), math.sin(a)
            # parcours dorsal vers le bas : anneaux empilés autour du corps
            y0, z0 = .02, 0
            rx = .12 + .17 * smooth(0, .28, t) + .045 * smooth(.3, 1, t); ry = .74 + .17 * smooth(0, .25, t) + .04 * smooth(.35, 1, t) + (.05 * smooth(0, .3, t) if sa > 0 else 0)
            rx += .03 * smooth(.2, .9, sa) * smooth(0, .3, t)
            z = 1.395 - .15 * smooth(0, .35, t) - .70 * max(0, t - .22) / .78
            fold = .020 * smooth(.35, 1, t) * math.cos(a * 11)
            x, y = (rx + fold) * math.copysign(abs(ca) ** .8, ca), (ry + fold) * math.copysign(abs(sa) ** .8, sa) + y0
            vs.append(V((x, y, z + .012 * math.cos(a * 11 + 1) * t)))
            cs.append(mul(BLUE, 1 - .13 * smooth(.35, 1, t) * (math.cos(a * 11) < -.2)))
            k = smooth(.4, 1, t) * .55; f = 1 - smooth(-.35, .25, y); n = 'L' if x > 0 else 'R'
            bk = smooth(.15, .5, y)
            ws.append(top3({'body': 1 - k * max(f, bk), 'fu.' + n: k * f if f > bk else 0, 'bu.' + n: k * bk if bk >= f else 0}))
    fs = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(nv) for i in range(seg)]
    fs.append(tuple(range(seg)))
    m.add(vs, fs, cs, 'herald', ws)
    o = nv * seg; up = [vs[(nv - 1) * seg + i].lerp(vs[o + i], .72) for i in range(seg)]
    out_ = lambda p: V((p.x * 1.012, p.y * 1.006, p.z - .004))
    m.add([out_(p) for p in up] + [out_(vs[o + i]) for i in range(seg)], [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)], GOLD, 'gold', ws[o:o + seg] * 2)
    nk = lambda p: top3({'body': 1 - smooth(1.12, 1.34, p.z), 'hneck': smooth(1.12, 1.34, p.z) * (1 - smooth(1.44, 1.6, p.z)), 'hneck2': smooth(1.44, 1.6, p.z)})
    m.loft([((0, -.50, 1.11), .215, .345, (0, -.75, .65)), ((0, -.54, 1.16), .185, .335, (0, -.75, .65)), ((0, -.63, 1.29), .145, .265, (0, -.7, .7)), ((0, -.75, 1.44), .118, .208, (0, -.65, .75)), ((0, -.87, 1.59), .100, .162, (0, -.6, .8)), ((0, -.945, 1.70), .090, .135, (0, -.7, .7)), ((0, -.955, 1.71), .096, .141, (0, -.7, .7), GOLD)], 20, BLUE, 'herald', nk, (False, False))
    # chanfrein, bride, selle
    hd = (0, -.76, -.65)
    m.grid(lambda u, v: V((math.sin((u - .5) * 2.3) * (.088 - .03 * v), -.985 - .275 * v - .0 + .055 * (1 - math.cos((u - .5) * 2.3)) - .035, 1.845 - .285 * v - .045 * (1 - math.cos((u - .5) * 2.3)))), 8, 8, STEEL, 'armor', 'hhead')
    m.cyl((0, -1.05, 1.80), (0, -1.10, 1.87), .012, .002, 8, GOLD, 'gold', w='hhead')
    for a, r in (((0, -1.215, 1.535), (.056, .073)), ((0, -1.0, 1.73), (.086, .122))):
        m.loft([(V(a) - V(hd) * .010, *r, hd), (V(a) + V(hd) * .010, *r, hd)], 14, LEA_D, 'leather', 'hhead', (False, False))
    for s in (1, -1):
        m.tube([(s * .058, -1.21, 1.52), (s * .13, -1.0, 1.50), (s * .15, -.75, 1.47), (s * .07, -.42, 1.53), (.03, -.27, 1.56)], .008, 5, LEA_D, 'leather', ['hhead', 'hneck2', 'hneck', 'body', 'body'])
        m.tube([(s * .23, .02, 1.33), (s * .31, -.04, 1.05), (s * .30, -.06, .80)], .012, 5, LEA_D, 'leather', 'body')
        m.tube([(s * .30, -.02, .79), (s * .30, -.02, .69), (s * .30, -.13, .69), (s * .30, -.13, .79), (s * .30, -.06, .83), (s * .30, -.02, .79)], .008, 5, STEEL_D, 'steel', 'body')
    m.loft([((0, .30, 1.42), .15, .06, (0, -1, 0)), ((0, .24, 1.41), .185, .07, (0, -1, 0)), ((0, .0, 1.385), .19, .055, (0, -1, 0)), ((0, -.20, 1.40), .165, .065, (0, -1, 0)), ((0, -.26, 1.42), .13, .05, (0, -1, 0))], 14, LEA, 'leather', 'body')
    m.prism([(-.15, 0), (.15, 0), (.13, .19), (.06, .25), (-.06, .25), (-.13, .19)], .035, FRONT(0, .295, 1.40), BLUE, 'team', w='body')
    m.prism([(-.12, 0), (.12, 0), (.10, .16), (0, .21), (-.10, .16)], .035, FRONT(0, -.235, 1.40), BLUE, 'team', w='body')
    # cavalier
    m.xf = base
    b.torso('#8b939a', 'mail', 1.12); b.torso(BLUE, 'team', 1.17)
    b.skirt(BLUE, 'team', .72, .25, 9, top=1.03, r0=.168, amp=.014, trim=GOLD)
    b.belt(1.035, .172, LEA_D, .045)
    emblem(m, FRONT(0, -.143, 1.27), .115, .008, b.w({'chest': .8, 'spine': .2}))
    m.loft([((0, .01, 1.35), .232, .160), ((0, .01, 1.405), .222, .152), ((0, .012, 1.44), .185, .130), ((0, .012, 1.47), .130, .110), ((0, .008, 1.51), .100, .1), ((0, .004, 1.58), .09, .09)], 20, '#98a0a7', 'mail', b.w('chest'), (False, True))
    for s in (1, -1):
        n = 'L' if s > 0 else 'R'
        b.arm(s, [(-.04, .074), (.08, .075), (.3, .066), (.5, .058), (.7, .052), (.82, .046)], '#8b939a', 'mail')
        b.arm(s, [(.12, .070), (.14, .075), (.40, .065), (.42, .058)], STEEL, 'armor'); b.arm(s, [(.60, .056), (.62, .062), (.94, .046), (.99, .052), (1.0, .036)], STEEL, 'armor')
        m.sphere(side(SH, s) + V((s * .014, 0, .008)), (.095, .100, .080), STEEL, 'armor', 14, 8, lambda p, n: V((p.x, p.y, max(p.z, -.022))), b.w('uparm.' + n))
        el = side(SH + AD * L_UP, s); m.sphere(el, (.062, .066, .062), STEEL, 'armor', 12, 8, w=b.w({'uparm.' + n: .5, 'fore.' + n: .5}))
        b.fist(s, STEEL, 'armor')
        b.leg(s, [(.95, .095), (.8, .092), (.62, .077), (.5, .066), (.4, .068), (.3, .064), (.18, .05), (.08, .045)], STEEL, 'armor')
        m.sphere((s * .1, -.03, .5), (.066, .060, .070), STEEL, 'armor', 12, 8, w=b.w({'thigh.' + n: .5, 'shin.' + n: .5}))
        b.boot(s, STEEL_D, .035, 'armor', cuff=0)
        m.tube([(s * .105, .07, .10), (s * .105, .12, .11), (s * .105, .15, .105)], .007, 5, GOLD, 'gold', b.w('foot.' + n)); m.sphere((s * .105, .165, .105), (.006, .022, .022), GOLD, 'gold', 8, 6, w=b.w('foot.' + n))
    # heaume, cimier et lambrequin
    hw = b.w('head'); m.part = 19
    m.loft([((0, -.004, 1.545), .100, .112), ((0, -.006, 1.62), .112, .134), ((0, -.004, 1.70), .110, .130), ((0, 0, 1.775), .102, .120), ((0, 0, 1.812), .080, .095), ((0, 0, 1.822), .02, .02)], 24, STEEL, 'armor', hw, smooth=True)
    m.box((0, -.139, 1.70), (.120, .014, .010), '#0b0b0c', 'matte', w=hw)
    for s in (1, -1):
        m.box((s * .060, -.122, 1.70), (.060, .022, .010), '#050505', 'matte', R('Z', s * 24), w=hw)
    m.box((0, -.141, 1.665), (.020, .012, .215), GOLD, 'gold', bev=.003, w=hw); m.box((0, -.137, 1.722), (.17, .012, .016), GOLD, 'gold', bev=.003, w=hw)
    for s in (1, -1):
        for i in range(3):
            for j in range(2):
                m.sphere((s * (.032 + i * .018), -.133 + i * .006, 1.60 + j * .022), .0045, '#0b0b0c', 'matte', 6, 4, w=hw)
    m.loft([((0, 0, 1.795), .098, .116), ((0, 0, 1.815), .106, .124), ((0, 0, 1.835), .092, .110)], 22, BLUE, 'team', hw, (False, True))
    m.grid(lambda u, v: V(((u - .5) * (.17 + .08 * v) , .085 + .075 * v + .03 * math.sin(v * 5), 1.81 - .36 * v + .02 * math.cos(u * 12) * v)), 8, 8, BLUE, 'team', lambda p: b.w({'head': smooth(1.45, 1.62, p.z), 'chest': 1 - smooth(1.45, 1.62, p.z)}))
    # tête nue sous une cale, avant le heaume
    m.part = 20
    b.head(SKIN, '#4a3020', .45); b.beard('#4a3020', .03)
    m.loft([((0, .004, 1.690), .096, .117), ((0, .004, 1.75), .099, .120), ((0, .006, 1.80), .087, .106), ((0, .01, 1.85), .052, .068), ((0, .012, 1.885), .012, .015)], 22, STEEL, 'armor', hw)
    m.loft([((0, .004, 1.688), .104, .125), ((0, .004, 1.716), .104, .125)], 22, STEEL_D, 'armor', hw, (False, False), smooth=False)
    for s in (1, -1): m.tube([(s * .096, .0, 1.70), (s * .092, -.03, 1.62), (s * .050, -.075, 1.555), (0, -.085, 1.545)], .010, 6, STEEL_D, 'armor', hw)
    m.part = 0
    pauldrons(m, b, 1.12); plume(m, hw, 1.845, 1.2)
    # lance de cavalerie, écu
    m.xf = hu.hand_mtx(-1, True); tr = b.w('tool.R')
    m.loft([((0, .62, 0), .022, .022, (0, -1, 0)), ((0, .10, 0), .024, .024, (0, -1, 0)), ((0, .06, 0), .016, .016, (0, -1, 0)), ((0, -.06, 0), .016, .016, (0, -1, 0)), ((0, -.24, 0), .026, .026, (0, -1, 0)), ((0, -2.0, 0), .013, .013, (0, -1, 0))], 10, '#e6dcc4', 'woody', tr)
    m.loft([((0, -.08, 0), .025, .025, (0, -1, 0)), ((0, -.09, 0), .085, .085, (0, -1, 0)), ((0, -.115, 0), .078, .078, (0, -1, 0)), ((0, -.17, 0), .030, .030, (0, -1, 0))], 12, STEEL, 'weapon', tr)
    for i in range(9):
        y0 = -.3 - i * .19; m.loft([((0, y0, 0), .0255 - i * .0013, .0255 - i * .0013, (0, -1, 0)), ((0, y0 - .09, 0), .0245 - i * .0013, .0245 - i * .0013, (0, -1, 0))], 10, BLUE, 'team', tr, (False, False))
    spearhead(m, -2.05, tr, 1.1); tassel(m, -1.98, tr, 1.1)
    m.grid(lambda u, v: V((.018 + u * .42, -1.88 + v * .22 * (1 - .8 * u) + .05 * u, .02 * math.sin(u * 8))), 8, 2, BLUE, 'team', tr)
    m.xf = M.Identity(4)
    heater(m, hu, 1, b.w('tool.L'))

    def ride(H, P):
        """Pose le cavalier sur la selle : son repère suit le corps du cheval."""
        out, W = horse_pose(rig, H)
        P.setdefault('hip', (0, .02, -.055)); P.setdefault('footL', (.30, -.115, .235)); P.setdefault('footR', (-.30, -.115, .235)); P.setdefault('kneeL', (.6, -1, .1)); P.setdefault('kneeR', (-.6, -1, .1))
        P.setdefault('footrL', (-6, 0, 12)); P.setdefault('footrR', (-6, 0, -12))
        P.setdefault('handL', ((.25, -.30, 1.14), (.8, .4, -.5))); P.setdefault('toolL', ((.05, 0, 1), 'x', (.72, -.68, 0)))
        P['move'] = out['body']; out.update(hu.pose(P)); return out

    def idle(t):
        s = math.sin(6.283 * t); H = {'off': (0, 0, -.012 + .004 * s), 'hneck': (4 + 3 * s, 0, 3 * math.sin(6.283 * t + 1)), 'hhead': (6 + 5 * math.sin(6.283 * t + .8), 0, 0), 'tail': (0, 14 * math.sin(12.566 * t), 0), 'tail2': (0, 18 * math.sin(12.566 * t - 1), 0)}
        return ride(H, {'chest': (-1.2 * s, 0, 0), 'head': (0, 0, 10 * math.sin(6.283 * t)), 'handR': ((-.33, -.20, 1.05), (-.7, .6, -.4)), 'toolR': ((-.05, -.12, 1), 'z', (0, 1, 0))})

    STR = 3.0

    def legs(t, H):
        for n, a, ph, y0, z0 in (('L', 'b', .0, .58, .16), ('R', 'b', .14, .58, .16), ('L', 'f', .42, -.50, .16), ('R', 'f', .56, -.50, .16)):
            p = (t + ph) % 1; st = .30; h = st * STR / 2
            if p < st:
                q = p / st; y = y0 - h + 2 * h * q; z = z0 + .05 * smooth(.75, 1, q); r = 35 * smooth(.6, 1, q)
            else:
                q = (p - st) / (1 - st); e = q * q * (3 - 2 * q); y = y0 + h - 2 * h * e; z = z0 + .05 * (1 - q) + .34 * math.sin(math.pi * q) ** 1.1; r = 35 + 50 * math.sin(math.pi * min(1, q * 1.4)) - 45 * q
            H[a + n] = ((-1 if n == 'R' else 1) * (.13), y, z); H[a + 'r' + n] = r

    def gallop(t, P=None):
        a = 6.283 * t; H = {'off': (0, 0, -.045 + .05 * math.sin(a + 1.2)), 'body': (4.5 * math.sin(a + 2.6), 0, 0)}
        H['hneck'] = (8 - 7 * math.sin(a + 2.4), 0, 0); H['hneck2'] = (3 * math.sin(a), 0, 0); H['hhead'] = (-8 + 4 * math.sin(a + 1), 0, 0)
        H['tail'] = (38 + 10 * math.sin(a), 0, 0); H['tail2'] = (20 + 16 * math.sin(a - 1), 0, 0)
        legs(t, H)
        Q = {'hip': (0, .02, -.045 + .03 * math.sin(a + .4)), 'spine': (9, 0, 0), 'chest': (6 + 3 * math.sin(a + 1), 0, 0), 'head': (-10, 0, 0), 'handR': ((-.30, -.16, 1.10), (-.8, .6, -.2)), 'toolR': ((.02, -.62, .78), 'z', (0, .7, .6))}
        Q.update(P or {}); return ride(H, Q)

    def att(t):
        k = keys(t, [(0, 0), (.12, 1), (.24, 1), (.6, .1), (1, 0)]); r = keys(t, [(0, .4), (.12, 0), (.45, 0), (.75, .5), (1, .4)])
        H = {'off': (0, .05 - .10 * k, -.03 + .03 * r), 'body': (-7 * r + 3 * k, 0, 0), 'hneck': (-6 + 10 * k, 0, 0), 'hhead': (8 * k, 0, 0), 'tail': (18, 10 * math.sin(6.283 * t), 0),
             'fL': (.14, -.56 - .12 * r, .16 + .26 * r), 'frL': 50 * r, 'fR': (-.14, -.52, .16 + .05 * r), 'bL': (.17, .58, .16), 'bR': (-.17, .64, .16)}
        G = keys(t, [(0, (-.30, .16, 1.22)), (.12, (-.22, -.42, 1.20)), (.24, (-.22, -.42, 1.18)), (.6, (-.28, -.02, 1.20)), (1, (-.30, .16, 1.22))])
        return ride(H, {'spine': (4 + 10 * k, 0, -8 + 12 * k), 'chest': (3 + 8 * k, 0, -14 + 26 * k), 'head': (-4 - 8 * k, 0, 18 - 30 * k), 'handR': (G, (-.9, .4, .1)), 'toolR': ((.06, -1, -.20), 'z', (0, .1, 1))})

    def die(t):
        k = keys(t, [(0, 0), (.3, .22), (.7, 1), (.8, .96), (.9, 1)])
        H = {'local': True, 'off': (-.55 * k, 0, -.82 * k), 'body': (0, -88 * k, 0), 'hneck': (14 * k, 0, 0), 'hneck2': (12 * k, 0, 0), 'hhead': (10 * k, 0, 0), 'tail': (-10, 0, 0)}
        for n, s in (('L', 1), ('R', -1)):
            H['f' + n] = (s * .15, -.50 - .25 * k * (s > 0), .16 + .28 * k); H['b' + n] = (s * .16, .56 - .12 * k * (s < 0), .16 + .22 * k)
        out, W = horse_pose(rig, H)
        f = keys(t, [(0, 0), (.35, .3), (.75, 1), (1, 1)])
        P = die_params(max(0, t * 1.15 - .15) if t < 1 else 1)
        hz = V(P['hip']); seat = V((0, .02, -.055)); P['hip'] = tuple(seat.lerp(hz, smooth(.1, .6, t)))
        for n, s in (('L', 1), ('R', -1)):
            P['foot' + n] = tuple(V((s * .30, -.115, .235)).lerp(V(P['foot' + n]), smooth(.1, .6, t)))
        P['move'] = T(V((-1.25 * f, .1 * f, -.55 * f ** 1.6 + .22 * math.sin(math.pi * f)))) @ M.Identity(4)
        out.update(hu.pose(P)); return out
    rig.clips = [('idle', True, cyc(24, idle)), ('run', True, cyc(20, gallop)), ('attack', True, cyc(28, att)), ('die', False, once(24, die))]
    return m, rig


# ------------------------------------------------------------ moine
def w_robe(p):
    """Bure jusqu'aux chevilles : suit les cuisses, puis les tibias, sans se fendre entre les jambes."""
    x, y, z = p
    k = (1 - smooth(.74, 1.0, z)) * .97; l = smooth(-.16, .16, x); d = (1 - smooth(.30, .62, z)) * .75
    w = {'hips': 1 - k, 'thigh.L': k * l * (1 - d), 'thigh.R': k * (1 - l) * (1 - d), 'shin.L': k * l * d, 'shin.R': k * (1 - l) * d}
    return top3(w)


def monk():
    rig = Rig('monk'); hu = Human(rig); m = MB(16); b = Body(m, hu)
    BU, BU_D, CREAM = '#6b4a30', '#4c3421', '#e6dcc2'
    b.head(SKIN, '#6a4a2c', .15)
    b.torso(BU, 'cloth', 1.14)
    # robe à plis profonds, ourlet usé
    seg, nv = 40, 12; vs, cs = [], []
    for j in range(nv + 1):
        t = j / nv; z = 1.03 - .95 * t
        for i in range(seg):
            a = 2 * math.pi * i / seg; r = .166 + .118 * t ** .75 + .020 * t * math.cos(a * 10) + .008 * t * math.cos(a * 17 + 2)
            vs.append(V((r * math.cos(a), r * .86 * math.sin(a) + .005, z + .012 * t * math.cos(a * 10 + 1)))); cs.append(mul(BU, 1 - .20 * t * (math.cos(a * 10) < -.2) - .16 * smooth(.88, 1, t)))
    m.add(vs, [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(nv) for i in range(seg)], cs, 'cloth', w_robe)
    # scapulaire aux couleurs du camp, galon doré
    for f in (-1, 1):
        zt = 1.40
        q = lambda u, v, o=0, f=f: V(((u - .5) * (.20 + .05 * v), f * ((.128 if v < .3 else .128 + .125 * ((v - .3) / .7) ** .8) + .012 + o) + (.01 if f > 0 else 0), zt - 1.17 * v))
        ww = lambda p: w_torso(p) if p.z > 1.04 else w_robe(p)
        m.grid(q, 8, 18, BLUE, 'team', ww)
        for e in (0, 1): m.tube([q(e, v / 14, .003) for v in range(15)], .008, 5, GOLD, 'gold', ww)
        m.tube([q(u / 6, 1, .003) for u in range(7)], .008, 5, GOLD, 'gold', ww)
    emblem(m, FRONT(0, -.262, .52), .085, .006, w_robe)
    # capuchon rabattu et pèlerine
    m.loft([((0, .01, 1.30), .238, .168), ((0, .01, 1.37), .226, .158), ((0, .012, 1.43), .182, .132), ((0, .014, 1.475), .122, .108), ((0, .016, 1.515), .104, .106), ((0, .014, 1.50), .080, .085)], 24, BU_D, 'cloth', w_torso, (False, False))
    m.loft([((0, .085, 1.475), .100, .055, (0, .5, 1)), ((0, .130, 1.455), .125, .070, (0, .9, .5)), ((0, .165, 1.40), .100, .060, (0, .6, -.8)), ((0, .175, 1.31), .045, .035, (0, .1, -1)), ((0, .172, 1.24), .006, .006, (0, 0, -1))], 14, BU_D, 'cloth', 'chest')
    # tonsure : couronne de cheveux
    c = V((0, .004, 1.692)); n = 34; ring = []
    rn = random.Random(9)
    for i in range(n):
        a = 2 * math.pi * i / n; ca, sa = math.cos(a), math.sin(a); front = max(0, -sa)
        z0 = .020 + .030 * front - .055 * max(0, sa); d = V((ca * .083, sa * .104, z0))
        m.loft([(c + d * .97, .012, .008, (0, 0, 1)), (c + d + V((ca * .010, sa * .010, .026)), .013, .012, (0, 0, 1)), (c + V((ca * .076, sa * .094, z0 + .056 - .012 * front)), .005, .005, (0, 0, 1))], 5, mul('#6a4a2c', rn.uniform(.8, 1.25)), 'hair', 'head')
    m.part = 7; b.beard('#8a7a66', .06); m.part = 0
    # manches amples, corde à nœuds, sandales
    for s in (1, -1):
        b.arm(s, [(-.03, .070), (.08, .070), (.3, .064), (.5, .064), (.68, .074), (.86, .092), (.90, .094), (.89, .074), (.80, .05)], BU, 'cloth')
        b.arm(s, [(.74, .040), (.86, .036), (.96, .028), (1.02, .026)], CREAM, 'cloth'); b.fist(s)
        b.leg(s, [(.60, .055), (.4, .052), (.25, .046), (.12, .038), (.06, .036)], SKIN2, 'skin'); b.boot(s, LEA, .0, cuff=0)
    b.belt(1.035, .176, CREAM, .030)
    for x, l in ((.115, .52), (.145, .40)):
        pts = [(x, -.135, 1.03), (x + .005, -.170, .90), (x + .008, -.205, .74), (x + .01, -.225, 1.03 - l)]
        m.tube(pts, .010, 6, CREAM, 'cloth', w_robe)
        for z in (.45, .7, 1.0): q = V(pts[0]).lerp(V(pts[3]), z) + V((0, -.022, 0)); m.sphere(q, .017, CREAM, 'cloth', 8, 6, w=w_robe)
    # livre d'heures, croix pectorale
    m.box((-.205, -.02, .93), (.05, .13, .17), '#5a1f1a', 'leather', R('Y', -8), .008, w='hips'); m.box((-.205, -.02, .93), (.036, .136, .155), CREAM, 'cloth', R('Y', -8), w='hips'); m.box((-.233, -.02, .935), (.006, .05, .06), GOLD, 'gold', R('Y', -8), w='hips')
    m.tube([(.09, -.06, 1.47), (.06, -.140, 1.36), (0, -.158, 1.24), (-.06, -.140, 1.36), (-.09, -.06, 1.47)], .005, 5, GOLD, 'gold', 'chest')
    m.box((0, -.166, 1.185), (.018, .012, .115), GOLD, 'gold', bev=.003, w='chest'); m.box((0, -.166, 1.205), (.072, .012, .018), GOLD, 'gold', bev=.003, w='chest')
    # bourdon surmonté d'une croix rayonnante
    keep = m.xf; m.xf = hu.hand_mtx(-1, True); t = 'tool.R'
    m.loft([((0, 1.05, 0), .012, .012, (0, -1, 0)), ((0, .9, 0), .017, .017, (0, -1, 0)), ((0, -.78, 0), .015, .015, (0, -1, 0))], 8, WOOD, 'woody', t)
    m.loft([((0, -.74, 0), .020, .020, (0, -1, 0)), ((0, -.78, 0), .034, .034, (0, -1, 0)), ((0, -.82, 0), .020, .020, (0, -1, 0)), ((0, -.86, 0), .014, .014, (0, -1, 0))], 10, GOLD, 'gold', t)
    m.box((0, -1.01, 0), (.036, .34, .024), GOLD, 'gold', bev=.006, w=t); m.box((0, -1.05, 0), (.22, .036, .024), GOLD, 'gold', bev=.006, w=t)
    m.tube([(.075 * math.cos(a), -1.05 + .075 * math.sin(a), 0) for a in [i * math.pi / 9 for i in range(19)]], .009, 6, GOLD, 'gold', t)
    m.sphere((0, -1.05, 0), (.026, .026, .022), '#8fd0ff', 'glow', 10, 7, w=t)
    for i in range(4): a = math.pi / 4 + i * math.pi / 2; m.cyl((.03 * math.cos(a), -1.05 + .03 * math.sin(a), 0), (.10 * math.cos(a), -1.05 + .10 * math.sin(a), 0), .006, .002, 5, GOLD, 'gold', w=t)
    m.xf = keep

    def idle(t):
        P = breathe(t); P['handR'] = ((-.30, -.20, 1.12), (-.7, .6, -.4)); P['toolR'] = ((-.02, -.03, 1), 'z', (0, 1, 0)); P['handL'] = ((.10, -.235, 1.10), (.8, .3, -.5)); P['head'] = (6 + 2 * math.sin(6.283 * t), 0, 5 * math.sin(6.283 * t)); return hu.pose(P)

    def walk(t):
        P = run_params(t, stride=1.35, st=.56, lean=4, bounce=.012, swing=18)
        for n in 'LR':
            x, y, z = P['foot' + n]; P['foot' + n] = (x, y, .085 + (z - .085) * .42); q = P['footr' + n]; P['footr' + n] = (q[0] * .55, 0, q[2])
        P['hip'] = (0, -.01, P['hip'][2] * .55); by = P['hip'][2]; a = math.cos(6.283 * t)
        P['handR'] = ((-.29, -.26 - .05 * a, 1.12 + by), (-.7, .6, -.4)); P['toolR'] = ((-.02, -.10 - .10 * a, 1), 'z', (0, 1, 0)); P['armL'] = ((-6 + 16 * a, 8, 0), 34); return hu.pose(P)

    def cast(t):
        """Bénédiction : la main ouverte se lève, le bourdon est brandi."""
        w = math.sin(6.283 * t); P = {'hip': (0, 0, -.03 + .006 * w), 'spine': (-3, 0, 0), 'chest': (-5 + 1.5 * w, 0, 0), 'head': (-8 + 3 * w, 0, 0), 'footL': (.13, -.14, .085), 'footR': (-.13, .10, .085), 'footrL': (0, 0, 12), 'footrR': (0, 0, -26)}
        P['handR'] = ((-.30, -.24, 1.40 + .035 * w), (-.8, .5, -.4)); P['toolR'] = ((-.10, -.22 + .05 * w, 1), 'z', (0, 1, 0)); P['handL'] = ((.20 + .03 * math.cos(6.283 * t), -.50, 1.50 + .04 * w), (.8, .5, -.4)); P['wristL'] = (-42, 0, 0); return hu.pose(P)
    rig.clips = [('idle', True, cyc(24, idle)), ('run', True, cyc(20, walk)), ('cast', True, cyc(24, cast)), ('die', False, once(20, lambda t: hu.pose(die_params(t))))]
    return m, rig


# ------------------------------------------------------------ catapulte (mangonneau) et servant
def catapult():
    rig = Rig('catapult')
    rig.bone('frame', None, (0, 0, .4), (0, -.4, .4))
    AX = V((0, .05, .72)); rig.bone('arm', 'frame', AX, (0, 1.2, .9))
    for n, y in (('axF', -.75), ('axR', .75)):
        rig.bone(n, 'frame', (0, y, .36), (0, y, .6))
    base = T(0, 1.62, 0); hu = Human(rig, 'c.', base, 'frame'); m = MB(15); b = Body(m, hu)
    O, OD = '#8a6338', '#5f4224'
    fw = 'frame'
    for s in (1, -1):
        m.beam((s * .40, 1.02, .46), (s * .40, -1.05, .46), .13, .15, O, 'woody', .015, w=fw)
        m.beam((s * .40, .16, .50), (s * .40, .02, 1.42), .12, .14, O, 'woodz', .015, up=(1, 0, 0), w=fw)
        m.beam((s * .40, -.92, .52), (s * .40, -.02, 1.32), .09, .10, O, 'woodz', .012, up=(1, 0, 0), w=fw); m.beam((s * .40, .82, .52), (s * .40, .14, 1.05), .08, .09, O, 'woodz', .012, up=(1, 0, 0), w=fw)
        for y, z in ((-.92, .48), (.98, .48), (.08, .56), (.03, 1.36)):
            m.box((s * .40, y, z), (.145, .06, .165), '#4a4d52', 'iron', bev=.006, w=fw)
            for q in (-.03, .03):
                m.sphere((s * .476, y, z + q * 1.6), .011, '#6d7278', 'iron', 6, 4, w=fw)
        for n, y in (('axF', -.75), ('axR', .75)):
            c = V((s * .56, y, .36))
            m.cyl(c - V((.045, 0, 0)), c + V((.045, 0, 0)), .075, .075, 12, OD, 'woodx', w=n)
            seg = 24; Wr = .36
            ring = []
            for x0, r in ((-.032, Wr - .055), (-.032, Wr - .006), (.032, Wr - .006), (.032, Wr - .055)):
                ring.append((c + V((x0, 0, 0)), r, r, (1, 0, 0)))
            m.loft(ring + [ring[0]], seg, O, 'woodz', n, (False, False), smooth=False)
            m.loft([(c + V((x0, 0, 0)), r, r, (1, 0, 0)) for x0, r in ((-.036, Wr - .008), (-.036, Wr), (.036, Wr), (.036, Wr - .008))], seg, '#54585d', 'iron', n, (False, False), smooth=False)
            for k in range(8):
                a = k * math.pi / 4; d = V((0, math.cos(a), math.sin(a)))
                m.beam(c + d * .06, c + d * (Wr - .045), .034, .034, O, 'woodz', up=(1, 0, 0), w=n)
            m.cyl(c + V((s * .045, 0, 0)), c + V((s * .07, 0, 0)), .03, .02, 8, '#54585d', 'iron', w=n)
    for y in (-1.0, -.45, .55, .98):
        m.beam((-.46, y, .46), (.46, y, .46), .11, .11, O, 'woodx', .012, w=fw)
    for n, y in (('axF', -.75), ('axR', .75)):
        m.cyl((-.62, y, .36), (.62, y, .36), .042, .042, 10, OD, 'woodx', w=n)
    m.beam((-.48, .02, 1.40), (.48, .02, 1.40), .15, .15, O, 'woodx', .02, w=fw)
    m.box((0, .10, 1.40), (.26, .10, .19), LEA, 'leather', bev=.035, w=fw)
    for i in range(9):      # écheveau de cordes
        x = -.33 + i * .0825
        if abs(x) < .06: continue
        m.cyl((x - .03, .05, .72), (x + .03, .05, .72), .098 - .012 * (i % 2), .098 - .012 * (i % 2), 12, '#c2a56c', 'cloth', w=fw)
    for s in (1, -1):
        m.cyl((s * .47, .05, .72), (s * .52, .05, .72), .14, .14, 14, '#54585d', 'iron', w=fw)
        for k in range(4):
            a = k * math.pi / 2 + .4; m.beam((s * .53, .05, .72), (s * .53, .05 + .2 * math.cos(a), .72 + .2 * math.sin(a)), .025, .025, O, 'woodz', up=(1, 0, 0), w=fw)
    m.cyl((-.46, .92, .66), (.46, .92, .66), .055, .055, 10, OD, 'woodx', w=fw)
    for i in range(6):
        m.cyl((-.12 + i * .045, .92, .66), (-.08 + i * .045, .92, .66), .072, .072, 10, '#c2a56c', 'cloth', w=fw)
    for s in (1, -1):
        for k in range(4):
            a = k * math.pi / 2 + .5; m.beam((s * .49, .92, .66), (s * .49, .92 + .19 * math.cos(a), .66 + .19 * math.sin(a)), .026, .026, O, 'woodz', up=(1, 0, 0), w=fw)
    # bras et cuillère : au repos horizontal vers l'arrière
    d = V((0, 1, .16)).normalized()
    m.loft([(AX - d * .22, .055, .065, d), (AX, .070, .080, d), (AX + d * .7, .052, .062, d), (AX + d * 1.08, .042, .050, d)], 10, '#9a7040', 'woody', 'arm')
    for q in (.2, .45, .75):
        m.cyl(AX + d * q, AX + d * (q + .06), .073 - q * .02, .073 - q * .02, 10, '#c2a56c', 'cloth', w='arm')
    bc = AX + d * 1.22 + V((0, 0, .05))
    m.sphere(bc, (.17, .17, .12), OD, 'woody', 16, 8, lambda p, n: V((p.x, p.y, min(p.z, .02))), 'arm'); m.sphere(bc + V((0, 0, .02)), (.145, .145, .09), '#3a2817', 'woody', 16, 8, lambda p, n: V((p.x, p.y, min(p.z, .003))), 'arm')
    m.part = 1; rn = random.Random(2)
    m.sphere(bc + V((0, 0, .06)), .118, '#8d877c', 'rock', 12, 9, lambda p, n: p * (1 + .10 * math.sin(n.x * 5 + 1) * math.cos(n.y * 4 + n.z * 6)), 'arm'); m.part = 0
    # pavois d'équipe à l'avant, réserve de boulets
    for s in (1, -1):
        m.box((s * .24, -1.12, .72), (.42, .035, .50), BLUE, 'team', bev=.008, w=fw); emblem(m, FRONT(s * .24, -1.14, .73), .15, .008, fw)
        m.beam((s * .24 - .22, -1.13, .98), (s * .24 + .22, -1.13, .98), .05, .05, GOLD, 'gold', .008, w=fw)
    for i, (x, y, z) in enumerate(((-.2, -.72, .60), (.02, -.72, .60), (.22, -.70, .60), (-.09, -.71, .77), (.12, -.71, .77))):
        m.sphere((x, y, z), .105, '#8d877c', 'rock', 10, 7, lambda p, n: p * (1 + .08 * math.sin(n.x * 5 + i) * math.cos(n.z * 6)), fw)
    m.beam((.0, 1.0, .46), (0, 1.40, .62), .06, .06, O, 'woody', .01, w=fw); m.beam((-.32, 1.34, .92), (.32, 1.34, .92), .045, .045, O, 'woodx', .01, w=fw)
    for s in (1, -1): m.beam((s * .30, .98, .5), (s * .30, 1.36, .94), .05, .05, O, 'woody', .008, w=fw)
    # servant
    m.xf = base
    b.head(SKIN2, '#2e2118', .5); b.hair('#2e2118'); b.torso('#8d7a56', 'cloth', 1.08); b.skirt('#8d7a56', 'cloth', .68, .21, 9, trim=mul('#8d7a56', .6)); b.belt(1.035, .156)
    m.loft([((0, .01, 1.355), .205, .150), ((0, .01, 1.40), .196, .138), ((0, .012, 1.445), .135, .102), ((0, .012, 1.485), .082, .078)], 18, BLUE, 'team', b.w(w_torso), (False, False))
    hood(m, BLUE, 'team', b.w('head'))
    for s in (1, -1):
        b.arm(s, [(-.03, .066), (.08, .066), (.3, .059), (.5, .054), (.7, .047), (.74, .05), (.76, .04)], '#8d7a56', 'cloth'); b.arm(s, [(.72, .037), (.86, .034), (.96, .027), (1.02, .026)], SKIN2, 'skin'); b.fist(s, SKIN2)
        b.leg(s, [(.95, .07), (.8, .070), (.62, .064), (.5, .058), (.4, .057), (.3, .054), (.18, .042), (.08, .038)], '#4f4335', 'cloth'); b.boot(s, cuff=.22)
    m.xf = M.Identity(4)

    def pose(P, arm=0, whl=0, roll=(0, 0, 0), off=(0, 0, 0), mv=None):
        F = T(off) @ T(0, 0, .4) @ rot3(*roll).to_4x4() @ T(0, 0, -.4); out = {'frame': F, 'arm': F @ T(AX) @ R('X', arm) @ T(-AX)}
        for n, y in (('axF', -.75), ('axR', .75)):
            c = V((0, y, .36)); out[n] = F @ T(c) @ R('X', whl) @ T(-c)
        if mv: P['move'] = mv
        out.update(hu.pose(P)); return out
    PUSH = lambda P, bob=0: P.update({'handL': ((.24, -.34, .98), (.8, .4, -.4)), 'handR': ((-.24, -.34, .98), (-.8, .4, -.4))})

    def idle(t):
        P = breathe(t); P['armL'] = ((-25, 14, 0), 55); P['armR'] = ((2, -9, 0), 14); return pose(P)
    LAP = 2 * math.pi * .36     # un tour de roue par cycle

    def roll(t):
        P = run_params((t * 1) % 1, stride=LAP, st=.55, lean=20, bounce=.015); PUSH(P); P['hip'] = (0, .12, P['hip'][2] - .05)
        return pose(P, 0, 360 * t, (0, .7 * math.sin(6.283 * t), 0), (0, 0, .008 * abs(math.sin(6.283 * t))))

    def att(t):
        arm = keys(t, [(0, 0), (.045, 94), (.06, 88), (.075, 93), (.18, 92), (.72, 0), (1, 0)]); kick = keys(t, [(0, 0), (.045, 1), (.10, -.4), (.18, 0), (1, 0)])
        w = max(0, min(1, (t - .18) / .54)); a = 6.283 * w * 4; on = smooth(.12, .2, t) * (1 - smooth(.72, .8, t))
        P = breathe(t); c = V((0, -.44, .92)); h = V((0, .12 * math.cos(a), .12 * math.sin(a)))
        rest = V((.25, -.05, .95))
        P['handL'] = (tuple(rest.lerp(c + h + V((.30, 0, 0)), on)), (.8, .5, -.3)); P['handR'] = (tuple(V((-.25, -.05, .95)).lerp(c - h + V((-.30, 0, 0)), on)), (-.8, .5, -.3))
        P['spine'] = (14 * on + 3 * math.sin(a) * on, 0, 0); P['chest'] = (12 * on, 0, 0); P['head'] = (-14 * on, 0, 0); P['hip'] = (0, 0, -.05 - .05 * on)
        return pose(P, arm, 0, (-3.0 * kick, 0, 0), (0, .05 * kick, .02 * abs(kick)))

    def die(t):
        k = keys(t, [(0, 0), (.4, .5), (.7, 1), (1, 1)]); return pose(die_params(t), 40 * k, 25 * k, (5 * k, -16 * k, 6 * k), (0, 0, -.16 * k))
    rig.clips = [('idle', True, cyc(24, idle)), ('run', True, cyc(24, roll)), ('attack', True, cyc(56, att)), ('die', False, once(20, die))]
    return m, rig


# ------------------------------------------------------------ milicien des tours
def militia():
    """Paysan levé à la hâte : gambison, cervelière de cuir, fourche de guerre et rondache."""
    rig = Rig('militia'); hu = Human(rig); m = MB(17); b = Body(m, hu)
    b.head(SKIN2, '#5a3a20', .5); b.hair('#5a3a20'); m.part = 7; b.beard('#5a3a20', .03); m.part = 0
    GA = '#a8956c'
    b.torso(GA, 'cloth', 1.12); b.skirt(GA, 'cloth', .66, .215, 9, r0=.156, amp=.010, trim=mul(GA, .6))
    for i in range(9):      # surpiqûres du gambison
        z = 1.08 + i * .036; m.loft([((0, 0, z), .172, .124), ((0, 0, z + .008), .174, .126)], 20, mul(GA, .72), 'cloth', w_torso, (False, False), expo=.9) if i % 2 == 0 else None
    # écharpe d'équipe en travers du torse, ceinture
    m.tube([(.17, .05, 1.42), (.13, -.09, 1.38), (.02, -.150, 1.24), (-.10, -.135, 1.12), (-.165, -.02, 1.05), (-.10, .12, 1.10), (.04, .15, 1.24), (.15, .10, 1.39), (.17, .05, 1.42)], .030, 7, BLUE, 'team', w_torso)
    b.belt(1.035, .164, LEA_D, .040)
    m.loft([((0, .01, 1.37), .205, .150), ((0, .012, 1.42), .180, .132), ((0, .012, 1.47), .118, .100), ((0, .010, 1.51), .088, .090), ((0, .010, 1.505), .068, .07)], 20, BLUE, 'team', w_torso, (False, False))
    for s in (1, -1):
        b.arm(s, [(-.03, .070), (.08, .071), (.3, .063), (.5, .058), (.7, .052), (.82, .047), (.84, .038)], GA, 'cloth'); b.arm(s, [(.80, .037), (.90, .034), (.96, .028), (1.02, .026)], SKIN2, 'skin'); b.fist(s, SKIN2)
        b.leg(s, [(.95, .07), (.8, .070), (.62, .064), (.5, .058), (.4, .056), (.3, .053), (.18, .042), (.08, .038)], '#5d4c38', 'cloth'); b.boot(s, '#3e2a1b', .025, cuff=.22)
    m.part = 5      # cervelière de cuir clouté
    m.loft([((0, .004, 1.700), .097, .117), ((0, .004, 1.75), .098, .118), ((0, .006, 1.80), .086, .105), ((0, .01, 1.85), .052, .068), ((0, .012, 1.88), .012, .015)], 22, LEA, 'leather', 'head'); m.loft([((0, .004, 1.698), .102, .122), ((0, .004, 1.722), .102, .122)], 22, STEEL_D, 'iron', 'head', (False, False), smooth=False)
    for i in range(10): a = i * math.pi / 5; m.sphere((.103 * math.cos(a), .004 + .123 * math.sin(a), 1.71), .009, STEEL, 'steel', 6, 4, w='head')
    m.part = 6
    hood(m, BLUE, 'team', 'head'); m.part = 0
    # fourche de guerre
    keep = m.xf; m.xf = hu.hand_mtx(-1, True); t = 'tool.R'
    m.loft([((0, .80, 0), .014, .014, (0, -1, 0)), ((0, -.92, 0), .013, .013, (0, -1, 0))], 8, WOOD, 'woody', t); m.cyl((0, -.86, 0), (0, -.98, 0), .020, .017, 8, STEEL_D, 'iron', w=t)
    m.tube([(-.085, -1.06, 0), (-.06, -1.0, 0), (0, -.975, 0), (.06, -1.0, 0), (.085, -1.06, 0)], .011, 6, STEEL_D, 'iron', t)
    for x in (-.085, 0, .085): m.loft([((x, -.99 if x == 0 else -1.05, 0), .011, .011, (0, -1, 0)), ((x * 1.05, -1.24, 0), .008, .008, (0, -1, 0)), ((x * 1.05, -1.33, 0), .001, .001, (0, -1, 0))], 6, STEEL, 'steel', t)
    # rondache
    m.xf = hu.hand_mtx(1, True); q = 'tool.L'
    m.loft([((.020, 0, 0), .235, .235, (1, 0, 0)), ((.045, 0, 0), .235, .235, (1, 0, 0)), ((.060, 0, 0), .12, .12, (1, 0, 0))], 22, BLUE, 'shield', q); m.tube([(.034, .236 * math.cos(a), .236 * math.sin(a)) for a in [i * math.pi / 12 for i in range(25)]], .014, 6, STEEL_D, 'iron', q)
    m.sphere((.055, 0, 0), (.045, .070, .070), STEEL_D, 'iron', 12, 8, w=q)
    for i in range(8): a = i * math.pi / 4; m.sphere((.052, .175 * math.cos(a), .175 * math.sin(a)), .012, STEEL, 'steel', 6, 4, w=q)
    m.xf = keep
    SHL = lambda P, x=.30, y=-.25, z=1.14, nx=.62: P.update({'handL': ((x, y, z), (.8, .3, -.6)), 'toolL': ((.04, 0, 1), 'x', (nx, -.8, 0))})

    def idle(t):
        P = breathe(t); P['handR'] = ((-.30, -.18, 1.08 + .003 * math.sin(6.28 * t)), (-.6, .7, -.5)); P['toolR'] = ((-.05, -.10, 1), 'z', (0, 1, 0)); SHL(P); return hu.pose(P)

    def run(t):
        P = run_params(t, lean=12); a = math.cos(6.283 * (t + .5)); by = P['hip'][2]
        P['handR'] = ((-.28, -.12 - .08 * a, 1.05 + by * .8), (-.6, .8, -.2)); P['toolR'] = ((.04, -.86, .50), 'z', (0, .5, .86)); SHL(P, .29, -.27, 1.14 + by, .5); return hu.pose(P)

    def att(t):
        G = keys(t, [(0, (-.29, .16, 1.16)), (.14, (-.15, -.58, 1.22)), (.24, (-.15, -.58, 1.20)), (.55, (-.27, -.05, 1.16)), (1, (-.29, .16, 1.16))]); k = keys(t, [(0, 0), (.14, 1), (.24, 1), (.55, .15), (1, 0)])
        P = {'hip': (0, .05 - .20 * k, -.09 - .05 * k), 'hipr': (6 * k, 0, -20 + 30 * k), 'spine': (5 + 9 * k, 0, -10 + 16 * k), 'chest': (3 + 7 * k, 0, -14 + 32 * k), 'head': (-5 - 10 * k, 0, 36 - 56 * k),
             'footL': (.13, -.28 - .12 * k, .085), 'footR': (-.16, .27, .085 + .03 * k), 'footrR': (22 * k, 0, -38), 'handR': (G, (-.8, .5, -.1)), 'toolR': ((.08, -1, .04), 'z', (0, .1, 1))}
        SHL(P, .27, -.33 - .08 * k, 1.18, .45); return hu.pose(P)
    rig.clips = [('idle', True, cyc(24, idle)), ('run', True, cyc(20, run)), ('attack', True, cyc(28, att)), ('die', False, once(20, lambda t: hu.pose(die_params(t))))]
    return m, rig


# ------------------------------------------------------------ dirigeable
def airship():
    """Nef volante : ballon de toile cousue dans un filet, coque de navire, voiles-ailes battantes, brasero."""
    rig = Rig('airship'); rig.bone('body', None, (0, 0, 1.2), (0, -.6, 1.2))
    for s, n in ((1, 'L'), (-1, 'R')): rig.bone('wing.' + n, 'body', (s * .55, -.1, .80), (s * 1.6, -.1, .95))
    rig.bone('rudder', 'body', (0, 2.75, 2.75), (0, 3.5, 2.75)); rig.bone('flame', 'body', (0, .15, 1.15), (0, .15, 1.6))
    base = T(.0, 1.02, .34); hu = Human(rig, 'a.', base, 'body'); m = MB(18); b = Body(m, hu); bw = 'body'
    O, OD, CR = '#8a6238', '#5b3d21', '#e4d6b4'
    # ballon : fuseaux alternés, galbe en poisson
    C = V((0, .15, 3.05)); LN, RD = 3.45, 1.30
    prof = lambda v: RD * (math.sin(math.pi * v ** .86) ** .72)
    seg, nv = 24, 18
    P_ = lambda u, v, o=0: C + V(((prof(v) + o) * math.cos(u), -LN + 2 * LN * v, (prof(v) + o) * .96 * math.sin(u)))
    for g in range(12):
        a0 = 2 * math.pi * g / 12; col, mt = (BLUE, 'team') if g % 2 == 0 else (CR, 'cloth')
        m.grid(lambda u, v, a0=a0: P_(a0 + u * math.pi / 6, .015 + v * .97, .012 * math.sin(math.pi * u) * math.sin(math.pi * v)), 3, nv, col, mt, bw)
    m.sphere(C + V((0, -LN + .02, 0)), (.20, .26, .20), GOLD, 'gold', 12, 8, w=bw); m.cyl(C + V((0, -LN - .15, 0)), C + V((0, -LN - .55, 0)), .035, .004, 8, GOLD, 'gold', w=bw); m.sphere(C + V((0, LN - .04, 0)), (.16, .20, .16), GOLD, 'gold', 10, 7, w=bw)
    for v in (.12, .28, .44, .60, .76, .90): m.tube([P_(i * math.pi / 14, v, .022) for i in range(29)], .018 if v not in (.28, .76) else .030, 5, '#b89a62' if v not in (.28, .76) else LEA, 'cloth' if v not in (.28, .76) else 'leather', bw)
    for g in range(12): m.tube([P_(2 * math.pi * g / 12, .02 + .96 * i / 16, .018) for i in range(17)], .013, 5, '#b89a62', 'cloth', bw)
    for s in (1, -1): emblem(m, M.Translation(C + V((s * (RD + .035), -.35, 0))) @ M(((0, 0, s), (s, 0, 0), (0, 1, 0))).to_4x4(), .60, .02, bw)
    # rapiéçages
    rn = random.Random(3)
    for i in range(7):
        a, v = rn.uniform(0, 6.28), rn.uniform(.2, .8); d = .06
        m.grid(lambda u, w, a=a, v=v: P_(a + (u - .5) * .30, v + (w - .5) * d, .020), 2, 2, mul(CR, rn.uniform(.62, .85)), 'cloth', bw)
    # empennage de toile tendue
    for a, n in ((90, 'body'), (210, 'body'), (330, 'body')):
        d = V((math.cos(rad(a)), 0, math.sin(rad(a)))); o = C + V((0, LN, 0))
        pts = [o + d * .30 + V((0, -1.25, 0)) + d * .62, o + d * 1.45 + V((0, -.30, 0)), o + d * 1.30 + V((0, .35, 0)), o + d * .10 + V((0, .10, 0))]
        m.add(pts, [(0, 1, 2, 3)], BLUE if a == 90 else CR, 'team' if a == 90 else 'cloth', bw, False)
        for q, r in zip(pts, pts[1:] + pts[:1]): m.beam(q, r, .045, .045, O, 'woody', up=(0, 0, 1) if a != 90 else (1, 0, 0), w=bw)
    m.add([V((0, 2.80, 2.55)), V((0, 3.85, 2.10)), V((0, 3.95, 3.45)), V((0, 2.95, 3.30))], [(0, 1, 2, 3)], BLUE, 'team', 'rudder', False)
    for q, r in (((0, 2.80, 2.55), (0, 3.85, 2.10)), ((0, 3.85, 2.10), (0, 3.95, 3.45)), ((0, 3.95, 3.45), (0, 2.95, 3.30)), ((0, 3.0, 2.95), (0, 3.92, 2.75))): m.beam(q, r, .04, .04, O, 'woody', up=(1, 0, 0), w='rudder')
    # coque : bordés à clins, étrave en col de dragon
    hull = lambda v: (.10 + .58 * math.sin(math.pi * min(1, .10 + v * .86)) ** .75, .16 + .34 * (2 * abs(v - .52)) ** 2.4)
    for j in range(5):
        z0, z1 = j / 5, (j + 1.12) / 5
        for s in (1, -1): m.grid(lambda u, w, s=s, z0=z0, z1=z1, j=j: V((s * (hull(u)[0] * (.18 + .82 * (z0 + (z1 - z0) * w) ** .55) + .014 * (1 - w)), -1.75 + 3.3 * u, hull(u)[1] + .02 + .62 * (z0 + (z1 - z0) * w))), 14, 1, mul(O, .84 + .10 * (j % 2) + .03 * j), 'woody', bw)
    m.grid(lambda u, w: V(((w - .5) * 2 * hull(.06 + u * .88)[0] * .86, -1.75 + 3.3 * (.06 + u * .88), .36 + (hull(.06 + u * .88)[1] - .16) * .4)), 12, 4, OD, 'woody', bw)
    for s in (1, -1): m.tube([(s * hull(i / 14)[0], -1.75 + 3.3 * i / 14, hull(i / 14)[1] + .66) for i in range(15)], .035, 6, OD, 'woody', bw)
    m.tube([(0, 1.60, .55), (0, .8, .17), (0, -.4, .15), (0, -1.35, .30), (0, -1.78, .62), (0, -2.0, 1.02), (0, -2.02, 1.32), (0, -2.22, 1.50)], .055, 8, OD, 'woody', bw)
    m.loft([((0, -2.05, 1.42), .07, .08, (0, -1, .5)), ((0, -2.20, 1.52), .10, .11, (0, -1, .3)), ((0, -2.42, 1.50), .07, .07, (0, -1, -.1)), ((0, -2.62, 1.44), .045, .04, (0, -1, -.1))], 10, GOLD, 'gold', bw)
    for s in (1, -1): m.sphere((s * .075, -2.27, 1.57), .025, '#c8322a', 'glow', 8, 6, w=bw); m.loft([((s * .05, -2.12, 1.58), .03, .03), ((s * .09, -1.98, 1.72), .018, .018), ((s * .10, -1.86, 1.80), .002, .002)], 7, GOLD, 'gold', bw)
    for i in range(4):      # écus aux flancs
        for s in (1, -1): y = -1.0 + i * .52; u = (y + 1.75) / 3.3; x = s * (hull(u)[0] + .03); m.loft([((x, y, hull(u)[1] + .50), .15, .15, (s, 0, 0)), ((x + s * .03, y, hull(u)[1] + .50), .14, .14, (s, 0, 0)), ((x + s * .05, y, hull(u)[1] + .50), .04, .04, (s, 0, 0))], 14, BLUE if i % 2 else CR, 'team' if i % 2 else 'cloth', bw)
    # suspentes
    for y in (-1.45, -.8, -.1, .6, 1.3):
        u = (y + 1.75) / 3.3; v = (y + .1 + LN) / (2 * LN)
        for s in (1, -1): m.cyl((s * hull(u)[0], y, hull(u)[1] + .66), P_(rad(-28 if s > 0 else 208), v, .02), .012, .012, 5, '#c2a56c', 'cloth', w=bw)
    # brasero et flamme sous le ballon
    m.cyl((0, .15, .38), (0, .15, .95), .05, .05, 8, '#4a4d52', 'iron', w=bw); m.loft([((0, .15, .92), .10, .10), ((0, .15, 1.0), .20, .20), ((0, .15, 1.14), .24, .24), ((0, .15, 1.12), .20, .20), ((0, .15, 1.02), .15, .15)], 12, '#4a4d52', 'iron', bw)
    for i in range(12): a = rn.uniform(0, 6.28); r = rn.uniform(0, .15); m.sphere((r * math.cos(a), .15 + r * math.sin(a), 1.10), .05, '#ff7a22' if i % 3 else '#2b2320', 'glow' if i % 3 else 'rock', 6, 4, w=bw)
    m.loft([((0, .15, 1.10), .15, .15), ((.02, .15, 1.28), .17, .17), ((-.02, .15, 1.50), .09, .09), ((0, .15, 1.74), .004, .004)], 9, '#ff9a38', 'glow', 'flame'); m.loft([((0, .15, 1.10), .09, .09), ((0, .15, 1.26), .09, .09), ((0, .15, 1.50), .003, .003)], 8, '#ffe08a', 'glow', 'flame')
    # ailes de toile nervurées
    for s, n in ((1, 'L'), (-1, 'R')):
        w = 'wing.' + n; root = V((s * .58, -.1, .80)); tips = [V((s * 2.30, -.95, 1.20)), V((s * 2.55, -.30, 1.16)), V((s * 2.35, .35, 1.08)), V((s * 1.75, .85, .98))]
        for q in tips: m.cyl(root, q, .030, .014, 7, O, 'woodx', w=w)
        for q, r in zip(tips, tips[1:]): md = root.lerp((q + r) / 2, .86); m.add([root + V((0, 0, .01)), q, md, r], [(0, 1, 2), (0, 2, 3)], CR, 'cloth', w, False)
        m.beam(root - V((s * .2, 0, 0)), root, .09, .09, OD, 'woodx', w=w)
    # fanions, lest, ancre, lanterne
    for y, z in ((-1.55, 1.45), (1.45, 1.42)): m.cyl((0, y, .7), (0, y, z + .35), .018, .014, 6, OD, 'woodz', w=bw); m.grid(lambda u, v, y=y, z=z: V((.03 * math.sin(u * 7), y + .04 + u * .60, z + .32 - v * .26 * (1 - .6 * u) - .06 * u)), 7, 2, BLUE, 'team', bw)
    for i, y in enumerate((-.9, -.4, .4, .9)):
        for s in (1, -1): u = (y + 1.75) / 3.3; m.sphere((s * (hull(u)[0] + .06), y + .22, hull(u)[1] + .22), (.08, .09, .12), '#b7a27a', 'cloth', 8, 6, w=bw)
    m.tube([(.50, -1.0, .55), (.62, -1.05, .10), (.62, -1.05, -.25)], .010, 5, '#4a4d52', 'iron', bw); m.tube([(.50, -1.05, -.22), (.54, -1.05, -.38), (.62, -1.05, -.44), (.70, -1.05, -.38), (.74, -1.05, -.22)], .022, 6, '#4a4d52', 'iron', bw)
    m.box((0, 1.62, 1.05), (.13, .13, .18), '#ffb347', 'glow', bev=.02, w=bw); m.box((0, 1.62, 1.16), (.17, .17, .04), '#4a4d52', 'iron', w=bw)
    # pilote
    m.xf = base; b.head(SKIN, '#5a3a20', .4); b.torso('#6b4a30', 'leather', 1.10); b.skirt('#6b4a30', 'leather', .66, .21, 9); b.belt(1.035, .160); hood(m, BLUE, 'team', b.w('head'))
    for s in (1, -1): b.arm(s, [(-.03, .068), (.08, .068), (.3, .061), (.5, .056), (.8, .048), (.84, .04)], '#6b4a30', 'leather'); b.fist(s, '#4b3422', 'leather'); b.leg(s, [(.95, .07), (.8, .07), (.62, .064), (.5, .058), (.3, .054), (.1, .04)], '#4f4335', 'cloth'); b.boot(s, cuff=.24)
    m.xf = M.Identity(4)
    m.beam((0, 1.05, 1.15), (0, 1.62, 1.30), .05, .05, OD, 'woody', w=bw); m.beam((-.30, 1.0, 1.30), (.30, 1.0, 1.30), .045, .045, OD, 'woodx', w=bw)

    def pose(t, flap, roll=0, pitch=0, off=(0, 0, 0), fl=1.0, P=None):
        c = V((0, 0, 2.2)); F = T(off) @ T(c) @ R('Y', roll) @ R('X', pitch) @ T(-c); out = {'body': F}
        for s, n in ((1, 'L'), (-1, 'R')): h = rig.head('wing.' + n); out['wing.' + n] = F @ T(h) @ R('Y', -s * flap) @ R('X', 10 * math.cos(6.283 * t) * min(1, abs(flap) / 10 + .2)) @ T(-h)
        h = rig.head('rudder'); out['rudder'] = F @ T(h) @ R('Z', 9 * math.sin(6.283 * t)) @ T(-h)
        h = rig.head('flame'); k = fl * (1 + .16 * math.sin(6.283 * t * 3) + .08 * math.sin(6.283 * t * 5)); out['flame'] = F @ T(h) @ S(1 / max(.4, k) ** .5, 1 / max(.4, k) ** .5, max(.02, k)) @ T(-h)
        Q = {'hip': (0, 0, -.03), 'footL': (.14, -.08, .085), 'footR': (-.14, .08, .085), 'handL': ((.24, -.20, .98), (.8, .4, -.4)), 'handR': ((-.24, -.20, .98), (-.8, .4, -.4)), 'head': (4, 0, 16 * math.sin(6.283 * t))}
        Q.update(P or {}); Q['move'] = F; out.update(hu.pose(Q)); return out
    w = lambda t: math.sin(6.283 * t)
    rig.clips = [('idle', True, cyc(24, lambda t: pose(t, 6 * w(t), 1.2 * w(t), .8 * math.cos(6.283 * t)))), ('run', True, cyc(24, lambda t: pose(t, 26 * w(t), 1.0 * w(t), 3 + .8 * math.cos(6.283 * t)))),
                 ('die', False, once(24, lambda t: pose(t * .5, -30 * t, 24 * smooth(0, 1, t), 14 * smooth(0, 1, t), (0, 0, -.5 * smooth(.6, 1, t)), 1.6 * (1 - .9 * t))))]
    return m, rig


ALL = {'worker': worker, 'soldier': soldier, 'archer': archer, 'knight': knight, 'catapult': catapult, 'monk': monk, 'militia': militia, 'airship': airship}
