"""Construit toute la bibliothèque 3D du jeu.

Dans Blender (onglet Scripting) : ouvrir ce fichier puis Exécuter.
En ligne de commande : blender --background --python blender/build.py
Produit : minirts.blend (source éditable) et models.bin.gz (chargé par le jeu) à côté de ce script,
ou dans le dossier donné par la variable d'environnement MINIRTS_OUT.
"""
import sys, os, time, importlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib, chars, world, preview
for q in (lib, chars, world, preview):
    importlib.reload(q)
from lib import *

LOD_CHAR, LOD_BUILD = (1, .30, .11), (1, .5)


def collection(n):
    c = bpy.data.collections.new(n); bpy.context.scene.collection.children.link(c); return c


def main(out=HERE, actions=True, blend=True):
    t0 = time.time(); purge(); ex = Exporter(); rep = {}; rigs = []
    bpy.context.scene.render.fps = 24
    cc, cb, cn, cp = (collection(n) for n in ('Personnages', 'Bâtiments', 'Nature', 'Accessoires'))
    for i, (n, f) in enumerate(chars.ALL.items()):
        mb, rig = f(); ob = mb.to_object(n, cc, ao_dist=.45, ground=False, rays=20)
        ob.vertex_groups.get('root') and ob.vertex_groups.remove(ob.vertex_groups['root'])
        arm = rig.to_armature(cc); arm.name = n + '_squelette'; ob.parent = arm
        ob.modifiers.new('Squelette', 'ARMATURE').object = arm
        rep[n] = ex.mesh(n, ob, rig.order, LOD_CHAR); ex.rig(rig); rigs.append(rig); arm.location.x = i * 3.2
    ce = collection('Niveaux de la Forge')
    for j, (n, r) in enumerate(zip(chars.ALL, list(rigs))):
        if n in ('soldier', 'archer', 'knight'): preview.tiers(bpy.data.objects[n], r, n, 0, -20 - j * 3.5, ce, dx=2.2)
    x = 0
    for n, f in world.BUILD.items():
        ob = f().to_object(n, cb, rays=20); rep[n] = ex.mesh(n, ob, (), (1,) if n == 'mine' else LOD_BUILD); ob.location = (x, 14, 0); x += 9
    for i, (n, f) in enumerate(world.PROPS.items()):
        ob = f().to_object(n, cp, rays=12, ao_dist=.6); rep[n] = ex.mesh(n, ob, (), (1, .3) if n in ('scaf2', 'scaf3', 'scaf4', 'rubble', 'bush') else (1,)); ob.location = (i * 5, -10, 0)
    for i, (k, s) in enumerate(world.TREES.items()):
        for l in range(3):
            ob = world.tree(k, l, s).to_object(f'{k}{l}', cn, angle=38 if l == 0 else 180, rays=12, ao_dist=1.0); world.leaf_normals(ob.data, world.TH[k]); rep[ob.name] = ex.mesh(ob.name, ob); ob.location = (i * 14 + l * 4, 26, 0)
    rep['taille'] = ex.write(os.path.join(out, 'models.bin.gz')); rep['export_s'] = round(time.time() - t0, 1)
    if actions:
        for r in rigs: r.bake_actions()
        rep['actions_s'] = round(time.time() - t0, 1)
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'minirts.blend'), compress=True); rep['blend'] = os.path.getsize(os.path.join(out, 'minirts.blend'))
    return rep


if __name__ == '__main__':
    print(main(os.environ.get('MINIRTS_OUT', HERE)))
