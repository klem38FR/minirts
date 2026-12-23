"""Outils communs : construction de maillages, squelettes, cuisson de l'AO, export.

Convention Blender : Z vers le haut, 1 unité = 1 mètre, l'avant regarde -Y.
Une case du jeu mesure 2 m. À l'export : (x, y, z) -> (x, z, -y).
"""
import bpy, math, random, struct, json, gzip, os
from mathutils import Vector as V, Matrix as M
from mathutils.bvhtree import BVHTree

# L'ordre de cette liste est partagé avec src/render/shaders.js
MATS = ['matte', 'skin', 'cloth', 'team', 'herald', 'steel', 'mail', 'leather', 'woodz', 'woodx', 'woody',
        'block', 'rock', 'roof', 'thatch', 'plaster', 'leaf', 'glow', 'gold', 'hay', 'hair', 'coat', 'eye',
        'flag', 'iron', 'shield', 'armor', 'weapon']      # armor et weapon : teintes selon le niveau de la Forge
MI = {n: i for i, n in enumerate(MATS)}
BLUE = '#2b4fa8'      # référence des surfaces d'équipe, remplacée par le rouge dans le jeu
rad = math.radians


def hexc(h):
    if not isinstance(h, str):
        return tuple(h)
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mul(c, k):
    return tuple(max(0, min(1, x * k)) for x in hexc(c))


def mix(a, b, t):
    a, b = hexc(a), hexc(b)
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def smooth(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def T(x, y=None, z=None):
    return M.Translation(V((x, y, z)) if y is not None else V(x))


def R(ax, deg):
    return M.Rotation(rad(deg), 4, ax)


def S(x, y, z):
    return M.Diagonal((x, y, z, 1))


class MB:
    """Constructeur de maillage : sommets colorés, matières par face, poids par sommet."""

    def __init__(self, seed=1):
        self.v, self.c, self.w = [], [], []
        self.f, self.fm, self.fp, self.fs = [], [], [], []
        self.xf = M.Identity(4)
        self.part = 0
        self.wt = 'root'
        self.rnd = random.Random(seed)

    def add(self, vs, fs, col, mat, w=None, smooth=True, var=0.0):
        n0 = len(self.v)
        k = 1 + (self.rnd.random() - .5) * 2 * var
        cl = col if isinstance(col, list) else None
        base = None if cl else mul(col, k)
        w = w or self.wt
        for i, p in enumerate(vs):
            p = V(p)
            self.v.append(self.xf @ p)
            self.c.append(mul(cl[i], k) if cl else base)
            ww = w[i] if isinstance(w, list) else (w(p) if callable(w) else w)
            self.w.append({ww: 1.0} if isinstance(ww, str) else ww)
        for f in fs:
            self.f.append([n0 + i for i in f])
            self.fm.append(MI[mat])
            self.fp.append(self.part)
            self.fs.append(smooth)

    # -- primitives -------------------------------------------------------
    def box(self, c, s, col, mat='woodz', rot=None, bev=0.0, var=.06, w=None, taper=1.0):
        c = V(c)
        hx, hy, hz = s[0] / 2, s[1] / 2, s[2] / 2
        rm = rot.to_3x3() if rot else M.Identity(3)
        if bev <= 0:
            vs = [c + rm @ V((x * hx * (taper if z > 0 else 1), y * hy * (taper if z > 0 else 1), z * hz))
                  for z in (-1, 1) for y in (-1, 1) for x in (-1, 1)]
            fs = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
            return self.add(vs, fs, col, mat, w, False, var)
        b = min(bev, hx * .9, hy * .9, hz * .9)
        vs, idx = [], {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    tp = taper if sz > 0 else 1
                    for ax in range(3):
                        o = [hx - b, hy - b, hz - b]
                        o[ax] = [hx, hy, hz][ax]
                        idx[(sx, sy, sz, ax)] = len(vs)
                        vs.append(c + rm @ V((sx * o[0] * tp, sy * o[1] * tp, sz * o[2])))
        fs = []
        for ax in range(3):
            a, d = [(1, 2), (2, 0), (0, 1)][ax]
            for s0 in (-1, 1):
                q = []
                for sa, sd in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    k = [0, 0, 0]; k[ax] = s0; k[a] = sa; k[d] = sd
                    q.append(idx[(*k, ax)])
                fs.append(q if s0 > 0 else q[::-1])
        for ax in range(3):
            a, d = [(1, 2), (2, 0), (0, 1)][ax]
            for sa in (-1, 1):
                for sd in (-1, 1):
                    q = []
                    for s0, m in ((-1, a), (1, a), (1, d), (-1, d)):
                        k = [0, 0, 0]; k[ax] = s0; k[a] = sa; k[d] = sd
                        q.append(idx[(*k, m)])
                    fs.append(q)
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    fs.append([idx[(sx, sy, sz, i)] for i in range(3)])
        self.add(vs, fs, col, mat, w, False, var)

    def beam(self, p0, p1, sx, sy, col, mat='woodz', bev=0.0, up=(0, 0, 1), var=.08, w=None):
        """Poutre à section rectangulaire de p0 à p1."""
        p0, p1 = V(p0), V(p1)
        d = p1 - p0
        z = d.normalized()
        x = V(up).cross(z)
        if x.length < 1e-3:
            x = V((1, 0, 0))
        x.normalize()
        y = z.cross(x)
        rm = M((x, y, z)).transposed()
        self.box((p0 + p1) / 2, (sx, sy, d.length), col, mat, rm, bev, var, w)

    def loft(self, rings, seg, col, mat, w=None, caps=(True, True), smooth=True, var=0.0, expo=1.0):
        """rings : (centre, rx, ry[, axe[, couleur[, poids]]]) ; axe = direction de la section."""
        vs, cs, ws = [], [], []
        ref = None
        for rg in rings:
            c, rx, ry = V(rg[0]), rg[1], rg[2]
            ax = V(rg[3]).normalized() if len(rg) > 3 and rg[3] is not None else V((0, 0, 1))
            cc = rg[4] if len(rg) > 4 and rg[4] is not None else col
            ww = rg[5] if len(rg) > 5 and rg[5] is not None else (w or self.wt)
            x = V((1, 0, 0)) if ref is None else ref
            x = (x - ax * x.dot(ax))
            if x.length < 1e-4:
                x = V((0, 1, 0)) - ax * ax.y
            x.normalize()
            ref = x
            y = ax.cross(x)
            for i in range(seg):
                a = 2 * math.pi * i / seg
                ca, sa = math.cos(a), math.sin(a)
                if expo != 1.0:
                    ca = math.copysign(abs(ca) ** expo, ca); sa = math.copysign(abs(sa) ** expo, sa)
                p = c + x * (ca * rx) + y * (sa * ry)
                vs.append(p); cs.append(hexc(cc)); ws.append(ww(p) if callable(ww) else ww)
        fs = []
        n = len(rings)
        for j in range(n - 1):
            for i in range(seg):
                a, b = j * seg + i, j * seg + (i + 1) % seg
                fs.append((a, b, b + seg, a + seg))
        if caps[0]:
            fs.append(tuple(range(seg))[::-1])
        if caps[1]:
            fs.append(tuple(range((n - 1) * seg, n * seg)))
        self.add(vs, fs, cs, mat, ws, smooth, var)

    def cyl(self, p0, p1, r0, r1=None, seg=10, col='#888888', mat='woodz', caps=(True, True), w=None, var=.05, sm=True):
        p0, p1 = V(p0), V(p1)
        r1 = r0 if r1 is None else r1
        ax = p1 - p0
        self.loft([(p0, r0, r0, ax), (p1, max(r1, 1e-4), max(r1, 1e-4), ax)], seg, col, mat, w, caps, sm, var)

    def tube(self, pts, r, seg=6, col='#888888', mat='leather', w=None, taper=None):
        pts = [V(p) for p in pts]
        rg = []
        for i, p in enumerate(pts):
            d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            k = r if taper is None else r * (1 + (taper - 1) * i / (len(pts) - 1))
            rg.append((p, k, k, d, None, w[i]) if isinstance(w, list) else (p, k, k, d))
        self.loft(rg, seg, col, mat, None if isinstance(w, list) else w)

    def sphere(self, c, r, col, mat, nu=12, nv=8, fn=None, w=None, colf=None, var=0.0):
        c = V(c)
        r = (r, r, r) if not hasattr(r, '__len__') else r
        vs, cs = [], []
        for j in range(nv + 1):
            ph = math.pi * j / nv
            for i in range(nu):
                th = 2 * math.pi * i / nu
                n = V((math.sin(ph) * math.cos(th), math.sin(ph) * math.sin(th), math.cos(ph)))
                p = V((n.x * r[0], n.y * r[1], n.z * r[2]))
                if fn:
                    p = fn(p, n)
                vs.append(c + p)
                cs.append(colf(c + p, n) if colf else hexc(col))
        fs = []
        for j in range(nv):
            for i in range(nu):
                a, b = j * nu + i, j * nu + (i + 1) % nu
                fs.append((a, a + nu, b + nu, b))
        self.add(vs, fs, cs, mat, w, True, var)

    def prism(self, poly, d, mtx, col, mat, bev=0, var=.05, w=None, smooth=False):
        """Polygone 2D (x, y) extrudé de 0 à d selon z, puis transformé."""
        n = len(poly)
        vs = [mtx @ V((x, y, 0)) for x, y in poly] + [mtx @ V((x, y, d)) for x, y in poly]
        fs = [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
        fs += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
        self.add(vs, fs, col, mat, w, smooth, var)

    def grid(self, fn, nu, nv, col, mat, w=None, colf=None):
        vs = [V(fn(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]
        cs = [colf(p) for p in vs] if colf else col
        fs = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i)
              for j in range(nv) for i in range(nu)]
        self.add(vs, fs, cs, mat, w, True)

    # -- sortie -----------------------------------------------------------
    def to_object(self, name, coll=None, angle=38, ao=True, ao_dist=1.2, ground=True, rays=20):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        for n in MATS:
            me.materials.append(material(n))
        me.polygons.foreach_set('material_index', self.fm)
        me.polygons.foreach_set('use_smooth', self.fs)
        a = me.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', self.fp)
        me.update()
        import bmesh
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        me.set_sharp_from_angle(angle=rad(angle))
        occ = bake_ao(me, ao_dist, ground, rays) if ao else [1.0] * len(self.v)
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
        ca.data.foreach_set('color_srgb', [x for c, o in zip(self.c, occ) for x in (*c, o)])
        ob = bpy.data.objects.new(name, me)
        (coll or bpy.context.scene.collection).objects.link(ob)
        names = sorted({k for w in self.w for k in w})
        if names != ['root']:
            vg = {n: ob.vertex_groups.new(name=n) for n in names}
            for i, w in enumerate(self.w):
                t = sum(w.values()) or 1
                for k, x in w.items():
                    if x > 0:
                        vg[k].add([i], x / t, 'REPLACE')
        return ob


_dirs = {}


def bake_ao(me, dist, ground, rays):
    vs = [v.co.copy() for v in me.vertices]
    bvh = BVHTree.FromPolygons(vs, [tuple(p.vertices) for p in me.polygons])
    if rays not in _dirs:
        out = []
        for i in range(rays):
            z = math.sqrt((i + .5) / rays); a = i * 2.399963
            r = math.sqrt(1 - z * z)
            out.append(V((r * math.cos(a), r * math.sin(a), z)))
        _dirs[rays] = out
    res = []
    for i, v in enumerate(me.vertices):
        best = 0
        for sgn in (1, -1):
            n = v.normal * sgn
            if n.length < .5:
                best = 1; break
            t = n.orthogonal().normalized(); b = n.cross(t)
            o = vs[i] + n * .012
            acc = 0
            for d in _dirs[rays]:
                dd = t * d.x + b * d.y + n * d.z
                hit = bvh.ray_cast(o, dd, dist)
                k = 1.0
                if hit[0] is not None:
                    k = min(1, hit[3] / dist) ** .8
                elif ground and dd.z < 0 and o.z > -.05:
                    k = min(1, .35 + .65 * min(1, (o.z / -dd.z) / (dist * 1.5)))
                acc += k
            best = max(best, acc / rays)
        res.append(min(1, best * 1.12))
    return res


_mats = {}
ROUGH = {'steel': .32, 'armor': .32, 'weapon': .3, 'gold': .3, 'mail': .45, 'iron': .55, 'eye': .15, 'skin': .55, 'leather': .6}


def material(n):
    m = bpy.data.materials.get('MR_' + n)
    if m:
        return m
    m = bpy.data.materials.new('MR_' + n)
    if not m.node_tree:
        m.use_nodes = True
    nt = m.node_tree
    bs = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
    at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'Col'
    nt.links.new(at.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = ROUGH.get(n, .85)
    if n in ('steel', 'mail', 'gold', 'iron', 'armor', 'weapon'):
        bs.inputs['Metallic'].default_value = .85
    if n == 'glow':
        nt.links.new(at.outputs['Color'], bs.inputs['Emission Color'])
        bs.inputs['Emission Strength'].default_value = 3
    return m


# ---------------------------------------------------------------- squelette
class Rig:
    def __init__(self, name):
        self.name = name
        self.b = {}         # nom -> (parent, tête, queue)
        self.order = []
        self.clips = []     # (nom, boucle, [ {os: Matrix4 de peau} ])

    def bone(self, n, parent, head, tail):
        self.b[n] = (parent, V(head), V(tail)); self.order.append(n)

    def head(self, n):
        return self.b[n][1]

    def to_armature(self, coll):
        ad = bpy.data.armatures.new(self.name)
        ob = bpy.data.objects.new(self.name, ad)
        coll.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode='EDIT')
        for n in self.order:
            p, h, t = self.b[n]
            e = ad.edit_bones.new(n)
            e.head, e.tail = h, t
            if p:
                e.parent = ad.edit_bones[p]
        bpy.ops.object.mode_set(mode='OBJECT')
        ad.display_type = 'STICK'
        self.ob = ob
        return ob

    def bake_actions(self):
        """Écrit chaque clip comme une Action Blender (clés par image)."""
        ob = self.ob
        ob.animation_data_create()
        rest = {n: ob.data.bones[n].matrix_local.copy() for n in self.order}
        inv = {n: rest[n].inverted() for n in self.order}
        for pb in ob.pose.bones:
            pb.rotation_mode = 'QUATERNION'
        for cname, loop, frames in self.clips:
            act = bpy.data.actions.new(f'{self.name}|{cname}')
            act.use_fake_user = True
            ob.animation_data.action = act
            for fi, fr in enumerate(frames):
                for n in self.order:
                    par = self.b[n][0]
                    wm = fr[n] @ rest[n]
                    if par:
                        loc = inv[n] @ rest[par] @ (fr[par] @ rest[par]).inverted() @ wm
                    else:
                        loc = inv[n] @ wm
                    pb = ob.pose.bones[n]
                    pb.matrix_basis = loc
                    pb.keyframe_insert('rotation_quaternion', frame=fi + 1)
                    pb.keyframe_insert('location', frame=fi + 1)


def rot3(rx=0, ry=0, rz=0):
    return (R('Z', rz) @ R('X', rx) @ R('Y', ry)).to_3x3()


def frame_from(x, z):
    z = V(z).normalized(); x = V(x); x = (x - z * x.dot(z)).normalized()
    y = z.cross(x)
    return M((x, y, z)).transposed()


def to_down(d):
    """Rotation qui amène la direction d'un membre au repos sur -Z."""
    return V(d).normalized().rotation_difference(V((0, 0, -1))).to_matrix()


def two_bone(s, t, l1, l2, pole, knee=False):
    d = t - s
    L = min(max(d.length, abs(l1 - l2) + .01), (l1 + l2) * .999)
    u = d.normalized()
    pole = V(pole); pole = (pole - u * pole.dot(u))
    pole = pole.normalized() if pole.length > 1e-4 else V((0, 1, 0))
    a = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    h = math.sqrt(max(0, l1 * l1 - a * a))
    e = s + u * a + pole * h
    w = s + u * L
    d1, d2 = (e - s).normalized(), (w - e).normalized()
    x = d1.cross(pole).normalized() * (-1 if knee else 1)
    return frame_from(x, -d1), frame_from(x, -d2), e, w


# ---------------------------------------------------------------- export
def purge():
    for c in (bpy.data.objects, bpy.data.meshes, bpy.data.armatures, bpy.data.actions, bpy.data.materials,
              bpy.data.cameras, bpy.data.lights):
        for x in list(c):
            c.remove(x)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)


def lod_copy(ob, ratio):
    c = ob.copy(); c.data = ob.data.copy()
    for m in list(c.modifiers):
        c.modifiers.remove(m)
    bpy.context.scene.collection.objects.link(c)
    md = c.modifiers.new('d', 'DECIMATE'); md.ratio = ratio
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(c.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    gn = [g.name for g in c.vertex_groups]
    bpy.data.objects.remove(c)
    return me, gn


def pack_mesh(me, groups, bones, far=False):
    """Retourne (sommets, indices, bbox). 24 octets par sommet, voir README.

    far : modèle très simplifié. La décimation y garde des sommets internes à l'ombre : on relève l'occlusion.
    """
    me.calc_loop_triangles()
    lo = [min(v.co[i] for v in me.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
    ctr = [(a + b) / 2 for a, b in zip(lo, hi)]
    ext = max(max(b - a for a, b in zip(lo, hi)) / 2, 1e-3)
    col = me.color_attributes['Col'].data
    part = me.attributes['part'].data
    cn = me.corner_normals
    bi = {n: i for i, n in enumerate(bones)}
    vw = []
    sway = groups.index('sway') if not bones and 'sway' in groups else -1
    for v in me.vertices:
        if not bones:      # maillage fixe : le 1er poids porte l'amplitude au vent
            x = next((round(g.weight * 255) for g in v.groups if g.group == sway), 0)
            vw.append(((0, 0, 0), (x, 0, 0))); continue
        g = sorted(((x.weight, bi.get(groups[x.group], 0)) for x in v.groups), reverse=True)[:3] if groups else []
        if not g:
            g = [(1.0, 0)]
        t = sum(x[0] for x in g) or 1
        ws = [round(x[0] / t * 255) for x in g]; ws[0] += 255 - sum(ws)
        ids = [x[1] for x in g]
        while len(ws) < 3:
            ws.append(0); ids.append(0)
        vw.append((ids, ws))
    q = lambda x: max(-32767, min(32767, round(x * 32767)))
    pc = [struct.pack('<4h', q((v.co.x - ctr[0]) / ext), q((v.co.z - ctr[2]) / ext), q(-(v.co.y - ctr[1]) / ext), 0)
          for v in me.vertices]
    lift = (lambda c: (*c[:3], .5 + .5 * c[3])) if far else (lambda c: c)
    cc = [bytes(max(0, min(255, round(x * 255))) for x in lift(tuple(c.color_srgb))) for c in col]
    seen, vb, ib = {}, bytearray(), []
    for t in me.loop_triangles:
        mat = t.material_index; pt = part[t.polygon_index].value
        # La décimation laisse des triangles plats et des normales nulles, qui rendraient des pixels noirs.
        a, b, c = (me.vertices[i].co for i in t.vertices); fn = (b - a).cross(c - a)
        if fn.length < 1e-10:
            continue
        fn.normalize()
        for li, vi in zip(t.loops, t.vertices):
            n = cn[li].vector
            if n.length < .5:
                n = fn
            nb = (round(n.x * 127), round(n.z * 127), round(-n.y * 127))
            k = (vi, nb, mat, pt)
            j = seen.get(k)
            if j is None:
                j = seen[k] = len(seen)
                ids, ws = vw[vi]
                vb += pc[vi] + struct.pack('<4b', *nb, 0) + cc[vi] + bytes((*ids, pt)) + bytes((*ws, mat))
            ib.append(j)
    return bytes(vb), ib, len(seen), [ctr[0], ctr[2], -ctr[1]], ext


def half(x):
    return struct.pack('<e', x)


CONV = M(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


class Exporter:
    def __init__(self):
        self.vb, self.ib, self.an = bytearray(), bytearray(), bytearray()
        self.meta = {'meshes': {}, 'rigs': {}, 'mats': MATS}
        self.row = 0

    def mesh(self, name, ob, bones=(), lods=(1,)):
        out = []
        for k, r in enumerate(lods):
            if r >= 1:
                me, gn = ob.data, [g.name for g in ob.vertex_groups]
            else:
                me, gn = lod_copy(ob, r)
            vb, ib, n, ctr, ext = pack_mesh(me, gn, list(bones), far=bool(bones) and k == 2)
            base = len(self.vb) // 24
            out.append({'base': base, 'first': len(self.ib) // 4, 'count': len(ib), 'c': [round(x, 5) for x in ctr],
                        's': round(ext, 5), 'nv': n})
            self.vb += vb
            self.ib += struct.pack(f'<{len(ib)}I', *[base + i for i in ib])
            if r < 1:
                bpy.data.meshes.remove(me)
        self.meta['meshes'][name] = out
        return [o['count'] // 3 for o in out]

    def rig(self, rig):
        clips = {}
        nb = len(rig.order)
        first = self.row
        for name, loop, frames in rig.clips:
            clips[name] = {'f': self.row, 'n': len(frames), 'loop': loop}
            for fr in frames:
                for n in rig.order:
                    m = CONV @ fr[n] @ CONV.inverted()
                    for i in range(3):
                        self.an += b''.join(half(m[i][j]) for j in range(4))
                self.an += b'\0' * (8 * 3 * (64 - nb))
                self.row += 1
        self.meta['rigs'][rig.name] = {'bones': rig.order, 'clips': clips, 'first': first,
                                       'heads': [[round(x, 4) for x in (rig.head(n).x, rig.head(n).z, -rig.head(n).y)] for n in rig.order]}

    def write(self, path):
        self.meta['animRows'] = self.row
        self.meta['nv'] = len(self.vb) // 24
        self.meta['ni'] = len(self.ib) // 4
        h = json.dumps(self.meta, separators=(',', ':')).encode()
        h += b' ' * (-len(h) % 4)
        raw = struct.pack('<4sIIII', b'TDB1', len(h), len(self.vb), len(self.ib), len(self.an)) + h + self.vb + self.ib + self.an
        with open(path, 'wb') as f:
            f.write(gzip.compress(raw, 9, mtime=0))
        return len(raw), os.path.getsize(path)
