# Audit de la version d'origine

Version auditée : `Terres_de_Braise.html`, une page de 1 377 lignes en canvas 2D. Tout ce qui est marqué « corrigé » l'est dans ce dépôt.

## Bugs corrigés

| Gravité | Problème | Effet en jeu | Vérification |
|---|---|---|---|
| Haute | `cancelBuilding` lisait `e.order.t` sur les bâtiments, qui n'ont pas d'ordre | L'annulation d'un chantier plantait **après** le remboursement : le chantier restait et chaque clic rapportait 75 % du coût, à l'infini | Reproduit sur l'original (500 → 659 or en 3 clics), test automatique |
| Haute | Groupes 1 à 9 lus par caractère | Sur un clavier AZERTY, la touche `1` sans Maj donne `&` : ni la création ni le rappel des groupes ne marchaient | Test automatique |
| Moyenne | Mine épuisée pendant l'extraction | Les autres mineurs présents devenaient inactifs au lieu de rejoindre la mine voisine | Test automatique |
| Moyenne | Paysan tué avant d'ouvrir son chantier | Seul le joueur était remboursé, l'IA perdait ses ressources | Test automatique |
| Moyenne | Cadre de sélection mixte | Les deux branches du code étaient identiques : les paysans partaient au combat avec l'armée | Relecture |
| Faible | Coupe d'un arbre presque vide | Le paysan rapportait une charge pleine : bois créé à partir de rien | Test automatique |
| Faible | Évitement entre unités | `ny` était calculé avec la valeur déjà modifiée de `nx` : poussée asymétrique | Relecture |
| Faible | Conseil différé de 9 s | S'affichait dans la partie suivante si l'on relançait vite | Relecture |
| Faible | Molette | Amplitude ignorée : un geste de pavé tactile traversait tout le zoom | Relecture |
| Faible | HTML | `<title>` dans `<body>`, langue non déclarée, messages non annoncés aux lecteurs d'écran | Relecture |

## Performance

- **Recherche de cible, séparation, tours, ripostes** : balayage de toutes les unités remplacé par une grille spatiale en tableaux typés, sans allocation par pas.
- **Simulation** : pas fixe de 1/30 s et rendu interpolé. Le résultat ne dépend plus de la fréquence d'affichage.
- **Recherche de chemin** : tables typées à la place de tableaux décomposés dans la boucle interne ; le budget par pas tourne entre les unités, les plus anciennes ne passent plus toujours en premier.
- **Rendu** : instanciation WebGL2, squelettes cuits en texture, 2 à 3 niveaux de détail, élimination hors champ, résolution adaptative.

Coût d'un pas de simulation, même machine, même navigateur (médiane de 3 relevés) :

| Unités en mêlée | Avant | Après |
|---|---|---|
| 100 | 0,16 ms | 0,15 ms |
| 300 | 0,20 ms | 0,11 ms |
| 600 | 0,40 ms | 0,32 ms |

La simulation n'était donc pas le point faible : l'essentiel du gain est dans la structure du code. Le rendu 3D demande en revanche nettement plus à la carte graphique que l'ancien canvas 2D.

## Structure

Le fichier unique est découpé en modules. `src/sim` ne touche ni au DOM ni à WebGL et tourne sous Node, ce qui permet les tests.

## Limites connues, non modifiées

- L'IA voit toute la carte et choisit ses cibles sans brouillard, comme dans l'original.
- Un bâtiment ennemi déjà découvert disparaît de l'écran s'il est détruit hors de vue.
- Les unités en formation dans un bâtiment détruit ne sont pas remboursées.
- L'équilibrage (coûts, dégâts, vagues) est inchangé.
