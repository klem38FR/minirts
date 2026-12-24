# Terres de Braise

Jeu de stratégie en temps réel dans une France médiévale, bleu contre rouge. Le zoom va d'une vue isométrique à une caméra à hauteur de tête, sans coupure.

![Vue isométrique](docs/iso.png)
![Hauteur de tête](docs/hauteur-de-tete.png)

## Jouer

- **Seul** : ouvrir `index.html` dans un navigateur récent avec WebGL2. La page est autonome. Seules les polices viennent de Google Fonts, avec un repli hors ligne.
- **À deux** : passer par la version en ligne servie par le Worker Cloudflare `minirts`.

## Commandes

Clavier AZERTY par défaut. **Tout se change** dans « Raccourcis clavier » (menu, salon ou pause), y compris les groupes, la validation, l'annulation et les touches à maintenir. Une touche déjà prise est libérée et signalée. Profils AZERTY, QWERTY et Flèches.

| Action | Par défaut |
|---|---|
| Déplacer la vue | ZQSD, flèches, bords d'écran, Maj + clic molette |
| Pivoter et incliner, à toute hauteur | Clic molette + glisser, I / O et K / L, boutons de la mini-carte, deux doigts |
| Zoomer, de l'isométrie à la hauteur de tête | Molette, Pg préc. / Pg suiv. |
| Hauteur de tête, derrière l'unité choisie | W |
| Construire et former | Touches à droite de ZQSD : E R T Y, F G H J, C V B |
| Unités | M déplacer, A attaquer, X stop, H tenir, R récolter, B bâtir, T rapporter, G soigner, C convertir, V réparer, F tir au sol |
| Un paysan par bâtiment | Plusieurs paysans choisis, puis Maj + clic pour chaque bâtiment |
| Reprendre un plan ou un chantier, réparer | Clic droit dessus avec n'importe quel paysan |
| Tracer un pont | Choisir Pont, puis cliquer ou glisser sur l'eau depuis la rive |
| Armée, paysan inactif, hôtel de ville | Tab, point, N |
| Groupes | Ctrl + 1 à 9 pour créer, 1 à 9 pour rappeler |
| Pause | F10 |

Une unité cachée derrière un bâtiment apparaît en silhouette, à la couleur de son camp. Les unités ennemies hors de vue ne sont pas révélées.

**APM** (actions par minute) : ordres, sélections et groupes de la dernière minute de jeu. Les mouvements de caméra ne comptent pas. La moyenne et la pointe figurent dans le bilan.

## Bâtiments et recherches

- **Plans.** Un bâtiment posé est d'abord un plan : payé, sans collision et invisible pour l'adversaire. Il devient un chantier au premier coup de marteau. Retirer un plan rembourse tout, annuler un chantier rembourse 75 %.
- **Forge.** Armes et Boucliers et armures, 5 niveaux chacun (+1 par niveau). L'aspect des lanciers, archers et cavaliers suit : toile au départ, puis cuir, fer, or, obsidienne, obsidienne à cimier. Les armes et les armures changent séparément.
- **Réparation.** Un paysan répare au rythme d'une construction. Une réparation complète coûte la moitié du prix, au prorata des dégâts.
- **Tour.** Lève des miliciens (15 or, sans coût en population), 5 au plus à la fois par tour. Ils rentrent chez eux au bout de 30 s.
- **Pont.** Travées d'une case, 20 bois chacune, sur l'eau seulement. Demande un dépôt. Tout le monde peut y passer. Une travée détruite noie ceux qu'elle porte.
- **Atelier.** La catapulte blesse tout ce qui se trouve à moins d'une case de l'impact, amis compris : 100 % au centre, 0 % à une case. Elle peut pilonner un point du sol. Le dirigeable (académie requise) explore en survolant tout, sans arme ; seuls archers, tours et catapultes l'atteignent.
- **Survie.** Un camp perd quand il n'a plus de bâtiment. Les ponts et les dirigeables ne comptent pas.
- **Église** (dépôt et forge requis). Forme les moines (150 or, 2 de population). Au repos ou en marche d'attaque, ils soignent les alliés blessés (4 PV/s). La recherche Conversion (1000 or) leur permet de convertir une unité : 4 s cumulées à moins de 6 m, jauge en attente entre 6 et 12 m, perdue au-delà, puis 2 min de repos. Une case mesure 2 m.
- **Académie** (dépôt et forge requis). Trois recherches uniques : Vigueur (+20 % de vie des unités, 350 or et 200 bois), Traits enflammés (+20 % d'attaque des archers, tours et catapultes, 400 et 300), Architecture (+20 % de vie des bâtiments, 300 et 400).

![Église, académie et plan en attente](docs/eglise-academie.jpg)
![Pont, miliciens, dirigeable](docs/pont-dirigeable.jpg)
![Niveaux d'équipement](docs/equipements.jpg)

## Sons et musique

Tout est synthétisé, sans fichier audio. Un son ne se joue que dans quatre cas : une sélection, un ordre au clic droit, l'alerte « Vous êtes attaqué », qui ne sonne qu'après 10 secondes sans dégâts reçus, et l'incantation du moine : une syllabe chantée toutes les 0,5 s pendant la conversion, plus forte que tous les autres sons, entendue par les deux joueurs où que soit leur caméra.

La musique est une pièce originale en mode de ré (luth, harpe, flûte, vielle, bourdon). Pendant les combats, tambours, cordes et cors s'ajoutent et la cadence monte. Volumes séparés dans le menu pause.

## Bilan de fin de partie

![Bilan de fin de partie](docs/bilan.png)

Six onglets comparent les deux camps, une couleur par camp :

| Onglet | Contenu |
|---|---|
| Résumé | Face à face, ratio, APM, courbes d'armée et de richesse |
| Économie | Or et bois récoltés et en réserve, dépenses par poste, inactivité des paysans |
| Population | Civils et militaires dans le temps, formés, perdus et tués par type |
| Combats | Tués par tranche de temps, pertes, dégâts, soins, tirs amis, conversions |
| Bâtiments | Bâtiments debout, bâtis, perdus et détruits par type |
| Chronologie | Premiers bâtiments et unités, recherches, destructions, conversions |

« Courbes en tableaux » remplace chaque graphique par ses valeurs. Les civils sont les paysans, les moines et les dirigeables. Une conversion ne compte pas comme une mort. Les compteurs sont dans `src/sim/stats.js`, l'affichage dans `src/statsview.js`.

## Partie à deux

1. Un joueur crée un salon et envoie le lien ou le code à 6 lettres. Il joue bleu, l'invité joue rouge.
2. L'invité choisit son pseudo et ses touches, puis se déclare prêt. L'hôte lance la partie.
3. Chacun peut mettre en pause et reprendre : les deux jeux s'arrêtent ensemble. Masquer ou fermer l'onglet met aussi en pause.

Fonctionnement, sur le modèle de `puzzle-multi` :

- Le salon est un Durable Object qui relaie des messages en WebSocket. Il ne connaît pas les règles et ne stocke aucune partie.
- **Le navigateur de l'hôte simule la partie.** L'invité envoie ses ordres et reçoit 10 fois par seconde les changements de ce que son camp voit. L'hôte vérifie chaque ordre reçu.
- Connexion coupée : la partie est suspendue et la place gardée 2 minutes. L'invité peut même recharger sa page.
- Si l'hôte ferme ou recharge sa page, la partie est perdue : elle n'existe que chez lui.
- L'hôte n'a pas de délai réseau, l'invité en a un. Les données complètes de la partie sont dans le navigateur de l'hôte : le jeu suppose que l'hôte est de bonne foi.

## Développer

```sh
npm install
npm run build       # assemble index.html, à versionner
npm test            # règles, salon, synchronisation, raccourcis
npm run dev:multi   # jeu à deux en local, sans Cloudflare : http://localhost:8787
```

Chaque push sur `main` redéploie le Worker (Workers Builds). Il faut pour cela que l'application GitHub « Cloudflare Workers and Pages » ait accès au dépôt `minirts`. Seuls `index.html` et `_headers` sont publiés. `?fps` affiche le compteur d'images, `?debug` expose `window.__tdb`.

| Dossier | Contenu |
|---|---|
| `src/sim` | Règles du jeu, sans DOM ni WebGL. Les ordres passent par `exec()` dans `commands.js` |
| `src/net`, `src/multi.js` | Connexion au salon, synchronisation, écrans de la partie à deux |
| `worker` | Worker et salon Cloudflare |
| `src/render` | Moteur WebGL2, caméra, relief, nuanceurs |
| `src/audio.js`, `src/music.js` | Sons, partition et orchestre |
| `src/keys.js` | Table des raccourcis, profils, conflits |
| `blender` | Scripts des modèles et `minirts.blend` |
| `assets/models.bin.gz` | Modèles et animations exportés |

## Modèles 3D

`blender/minirts.blend` contient les personnages avec leur squelette et leurs actions (attente, course, attaque, coupe, chantier, portage, bénédiction, mort), une planche des niveaux d'équipement, les bâtiments, les arbres et les accessoires.

**Les modèles sont générés par les scripts Python.** Une retouche faite à la main dans le `.blend` n'arrive pas dans le jeu et sera écrasée à la prochaine génération : modifier `chars.py` (personnages) ou `world.py` (bâtiments, nature), puis :

```sh
MINIRTS_OUT=assets blender --background --python blender/build.py
npm run build
```

Cette commande écrit aussi un `.blend` dans `assets` ; le déplacer dans `blender` pour garder la source à jour. Généré avec Blender 5.3.

Les matières `armor` et `weapon` prennent leur teinte dans le nuanceur selon le niveau de la Forge. Les pièces propres à un niveau (spallières, pointes, cimier…) sont des parties numérotées 10 à 20, affichées par `gearOf()` dans `src/render/renderer.js`.

Voir [AUDIT.md](AUDIT.md) pour les défauts relevés dans la version d'origine.
