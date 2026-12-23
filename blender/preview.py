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
