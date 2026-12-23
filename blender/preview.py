"""Planches de contrôle rendues avec EEVEE."""
from lib import *


def stage(res=(1500, 800), cam=(0, -9, 3), look=(0, 0, 1), lens=60, path='x.png', ortho=None):
    sc = bpy.context.scene
    for n in ('PvCam', 'PvSun'):
        if n in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[n])
    cd = bpy.data.cameras.new('PvCam'); co = bpy.data.objects.new('PvCam', cd); sc.collection.objects.link(co)
    co.location = cam; co.rotation_euler = (V(look) - V(cam)).to_track_quat('-Z', 'Y').to_euler(); cd.lens = lens
    if ortho:
        cd.type = 'ORTHO'; cd.ortho_scale = ortho
    ld = bpy.data.lights.new('PvSun', 'SUN'); lo = bpy.data.objects.new('PvSun', ld); sc.collection.objects.link(lo)
    ld.energy = 3.5; ld.angle = .05; lo.rotation_euler = (rad(48), 0, rad(-35))
    if not sc.world:
        sc.world = bpy.data.worlds.new('W')
    w = sc.world
    if not w.node_tree:
        w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.55, .65, .8, 1); bg.inputs[1].default_value = .7
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    for e in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            sc.render.engine = e; break
        except TypeError:
            pass
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def posed(ob, rig, fr, x=0, y=0, rz=0, hide=(), coll=None):
    """Copie du maillage déformée par les matrices de peau (sans modificateur)."""
    me = ob.data.copy(); gn = [g.name for g in ob.vertex_groups]
    pt = [d.value for d in me.attributes['part'].data]
    P = T(x, y, 0) @ R('Z', rz)
    for v in me.vertices:
        p = V((0, 0, 0)); t = 0
        for g in v.groups:
            p += (fr[gn[g.group]] @ v.co) * g.weight; t += g.weight
        v.co = P @ (p / t if t else v.co)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i, q in enumerate(pt) if q in hide], context='FACES')
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('pv', me); bpy.context.scene.collection.objects.link(o); return o


# Niveaux d'équipement : mêmes teintes et mêmes parties que dans le jeu (src/render/shaders.js, renderer.js).
TIERS = ('Toile', 'Cuir', 'Fer', 'Or', 'Obsidienne', 'Obsidienne et cimier')
TINT = (('#a8987a', 0, .9), ('#7a4a28', 0, .5), ('#c3c9d0', .9, .28), ('#e6b84a', .95, .25), ('#1c1526', .35, .10), ('#1c1526', .35, .10))
GEAR = {10: ('a', 1), 11: ('a', 2), 12: ('a', 3), 13: ('a', 4), 14: ('a', 5), 15: ('w', 1), 16: ('w', 2), 17: ('w', 4), 18: ('w', 5)}


def tier_material(kind, t):
    n = f'MR_{kind}_{t}'; m = bpy.data.materials.get(n)
    if not m:
        m = bpy.data.materials.new(n); m.use_nodes = True
        b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); c, me, ro = ('#5a4a3c', .6, .5) if kind == 'weapon' and t < 2 else TINT[t]
        b.inputs['Base Color'].default_value = (*[x ** 2.2 for x in hexc(c)], 1); b.inputs['Metallic'].default_value = me; b.inputs['Roughness'].default_value = ro
    return m


def hidden(name, t, team=8):
    h = {i for i, (_, k) in GEAR.items() if t < k} | {17 - team, 6 if name != 'soldier' else 6}
    return h | {20 if t >= 2 else 19} | ({7} if name == 'archer' else set())


def tiers(ob, rig, name, x=0, y=0, coll=None, rz=25, dx=1.5, clip=0):
    """Une copie posée par niveau, côte à côte."""
    out = []
    for t in range(6):
        o = posed(ob, rig, rig.clips[clip][2][0], x + t * dx, y, rz, hidden(name, t)); o.name = f'{name} {t} {TIERS[t]}'
        for i, m in enumerate(o.data.materials):
            for k in ('armor', 'weapon', 'mail'):
                if m and m.name == 'MR_' + k: o.data.materials[i] = tier_material('armor' if k == 'mail' else k, t)
        if coll: coll.objects.link(o); bpy.context.scene.collection.objects.unlink(o)
        out.append(o)
    return out
