# Terres de Braise

Jeu de stratégie en temps réel dans une France médiévale, bleu contre rouge. Le zoom va d'une vue isométrique à une caméra à hauteur de tête, sans coupure.

![Vue isométrique](docs/iso.png)
![Hauteur de tête](docs/hauteur-de-tete.png)

## Jouer

Ouvrir `index.html` dans un navigateur récent avec WebGL2. La page est autonome : script, styles et modèles 3D sont inclus. Seules les polices viennent de Google Fonts, avec un repli hors ligne.

## Caméra

| Action | Par défaut |
|---|---|
| Zoom, de l'isométrie à la hauteur de tête | Molette, Pg préc. / Pg suiv. |
| Passer à hauteur de tête, derrière l'unité choisie | V |
| Pivoter | I / O, ou Alt + clic molette |
| Déplacer la vue | Flèches, bords d'écran, clic molette |
| Suivre une unité | G |

## Raccourcis

Menu principal ou pause, puis **Raccourcis clavier**. Chaque action se réaffecte ; une touche déjà prise est libérée et signalée. Quatre profils : AZERTY, QWERTY, et deux profils « Grille » où chaque bouton du panneau prend la touche de sa case. Les réglages sont gardés dans le navigateur.

## Développer

```sh
npm install
npm run build   # assemble index.html
npm test        # simulation et raccourcis
```

`index.html?fps` affiche le compteur d'images, `?debug` expose `window.__tdb`.

| Dossier | Contenu |
|---|---|
| `src/sim` | Règles du jeu, sans DOM ni WebGL |
| `src/render` | Moteur WebGL2, caméra, relief, nuanceurs |
| `src/keys.js` | Table des raccourcis, profils, conflits |
| `blender` | Scripts des modèles et `minirts.blend` |
| `assets/models.bin.gz` | Modèles et animations exportés |

## Modèles 3D

`blender/minirts.blend` contient les personnages avec leur squelette et leurs actions (attente, course, attaque, coupe, chantier, portage, mort), les bâtiments, les arbres et les accessoires.

**Les modèles sont générés par les scripts Python.** Une retouche faite à la main dans le `.blend` n'arrive pas dans le jeu et sera écrasée à la prochaine génération : modifier `chars.py` (personnages) ou `world.py` (bâtiments, nature), puis :

```sh
MINIRTS_OUT=assets blender --background --python blender/build.py
npm run build
```

Cette commande écrit aussi un `.blend` dans `assets` ; le déplacer dans `blender` pour garder la source à jour. Généré avec Blender 5.3.

Voir [AUDIT.md](AUDIT.md) pour les défauts relevés dans la version d'origine.
