---
name: djinns-qa-playtesting
description: Reproduire un défaut ou vérifier un changement dans Djinns avec Vitest, les parcours réels au navigateur et l’inspection des assets dans leur scène de jeu.
---

# Tester et inspecter Djinns

Consigner séparément les tests automatisés, l’inspection des poses et la revue du mouvement continu. Toute modification qui affecte le mouvement exige une vidéo capturée en jeu et effectivement revue à vitesse réelle avant clôture.

## Tests automatisés et build

1. Identifier le point d’entrée, la scène et la règle attendue d’après le [GDD](../../../references/docs/GDD.md) et [AGENTS.md](../../../AGENTS.md). Ajouter ou adapter les tests ciblés (`src/core`, `src/platform`, `src/engine`) avant ou pendant la correction.
2. Exécuter la suite complète avec `npm.cmd test` sous Windows (`npm test` ailleurs), puis le build de production avec `npm.cmd run build` (voir [Intégration et build](../djinns-game-integration/SKILL.md#construire-et-prévisualiser)).
3. Vérifier que `dist/models/` ne contient que les GLB actifs du jeu (aucun brut Meshy ni archive obsolète).

## Capturer une vidéo en jeu

Déclencher les actions à vérifier depuis les points d’entrée habituels du jeu et enregistrer les passages concernés dans leur scène. Pour une livraison, capturer la version du build à livrer. Choisir un cadrage et une cadence auxquels les gestes restent lisibles. Garder les sorties temporaires hors dépôt.

`node scripts/project/Inspect-Visuals.mjs` peut produire des PNG et des WebM depuis le serveur de développement. Utiliser un autre outil de capture vidéo si le script ne couvre pas le parcours ou le build à examiner.

- `--mode showroom` aide à isoler les poses, les matériaux et des extraits de clips. Comparer les clips prévus à `showroomRecordedClips` et à ce que montre la vidéo. Un extrait est limité à 2,1 s. Le parcours `--animator` exerce le premier bipède sélectionné et suit ses propres transitions.
- `--mode playthrough` tente les séquences demandées et relève les erreurs navigateur et les collisions instrumentées. Vérifier les fichiers produits et le début et la fin des actions effectivement déclenchées. Les WebM capturent le canvas 3D. Pour une transition d’interface, le HUD ou la synchronisation audio, utiliser une capture vidéo qui inclut ces éléments.

`report.ok` indique le résultat des contrôles techniques du script. Confirmer la couverture en examinant la séquence réelle. Pour un défaut bref, vérifier la cadence à la lecture quand elle est incertaine.

## Inspection des poses et du rendu

1. Examiner la scène et les captures disponibles en les comparant aux [concept arts et storyboards approuvés](../../../references/concept-art/).
2. Vérifier : silhouettes, proportions, outlines (personnages et décor, zéro fantôme décalé), normal maps et ombres faciales, lisibilité des menus/HUD sur la scène 3D (focus visible, repli de colonne, ciblage), cadrage cinématique (`50–70 mm` sur les gros plans) et continuité des axes entre plans.

## Revue du mouvement continu

1. Revoir l’enregistrement à vitesse réelle avec un outil vidéo ou un lecteur dont le rendu en mouvement est effectivement accessible à l’agent. Découper ou revoir un passage si la lecture masque les détails pertinents.
2. Vérifier la continuité et la cadence que la session présente effectivement à l’agent. En cas de doute, utiliser un court passage témoin avec un changement bref de taille et de durée comparables aux défauts recherchés. Comparer l’ordre des gestes et le moment relevé au repère attendu, gardé hors de la consigne de revue. Essayer un autre moyen de lecture vidéo si la session ne reçoit que des images isolées ou si le mouvement utile manque.
3. Vérifier les acteurs et transitions touchés du début à la récupération, ou sur un cycle complet avec son raccord. Contrôler les retours inattendus en T-pose ou en pose de repos, les bras et poignets, les rotations tête-cou, les appuis et le rythme. Selon le passage, vérifier les expressions, les contacts ou traversées d’armes, de vêtements et de décor, la synchronisation avec les dialogues et les impacts ainsi que le mouvement de caméra. Enregistrer avec un cadrage plus proche ou un autre angle si un acteur est masqué. Après correction, capturer et revoir le même passage à vitesse réelle.
4. Consigner la version examinée, le fichier vidéo, les scènes, acteurs et actions réellement vus, la méthode et les observations. Pour un défaut, joindre le timecode ou le repère de scène et le résultat de la nouvelle revue. Les vues en direct, images fixes, planches, mesures et rapports de parcours servent au diagnostic. Si l’agent ne peut pas visionner l’enregistrement en mouvement à vitesse réelle ou si la couverture est incomplète, laisser la revue **en attente** pour les passages concernés et garder la validation visuelle ouverte.
