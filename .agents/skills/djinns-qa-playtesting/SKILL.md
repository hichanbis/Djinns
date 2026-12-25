---
name: djinns-qa-playtesting
description: Reproduire un défaut ou vérifier un changement dans Djinns avec Vitest, les parcours réels au navigateur et l’inspection des assets dans leur scène de jeu.
---

# Tester et inspecter Djinns

Consigner séparément les tests automatisés, les contrôles vidéo de l’agent et la validation visuelle finale de l’utilisateur.

## Tests automatisés et build

1. Identifier le point d’entrée, la scène et la règle attendue d’après le [GDD](../../../references/docs/GDD.md) et [AGENTS.md](../../../AGENTS.md). Ajouter ou adapter les tests ciblés (`src/core`, `src/platform`, `src/engine`) avant ou pendant la correction. Dans les assertions Vitest sur des nœuds Three.js (`Object3D`, `Scene`), éviter `expect(node.parent).toBe(scene)` qui sérialise tout le graphe 3D en cas d’échec et peut bloquer le runner ; préférer `expect(node.parent === scene).toBe(true)`.
2. Exécuter la suite complète avec `npm.cmd test` sous Windows (`npm test` ailleurs), puis le build de production avec `npm.cmd run build` (voir [Intégration et build](../djinns-game-integration/SKILL.md#construire-et-prévisualiser)).
3. Vérifier que `dist/models/` ne contient que les GLB actifs du jeu (aucun brut Meshy ni archive obsolète).

## Capturer une vidéo en jeu

Déclencher les actions à vérifier depuis les points d’entrée habituels du jeu et enregistrer les passages concernés dans leur scène. Pour une livraison, capturer la version du build à livrer. Choisir un cadrage et une cadence auxquels les gestes restent lisibles. Garder les sorties temporaires hors dépôt.

L’inspecteur produit des PNG et des WebM muets à 30 images/s par défaut. Installer le binaire fourni par Playwright avec `node node_modules/playwright-core/cli.js install ffmpeg` si nécessaire, ou définir `FFMPEG_PATH`.

- `node scripts/project/Inspect-Visuals.mjs --mode playthrough --preview` enregistre le build de `dist/`, interface et dialogues compris. Omettre `--preview` pour activer la sonde de collisions sur le serveur de développement. Vérifier la liste des séquences et le début et la fin des actions effectivement déclenchées.
- `--capture deterministic` avance la simulation par pas de 1/30 s. Le rapport contrôle le nombre d’images, la durée et chaque horodatage du WebM. Pour contrôler également le contenu de 300 images numérotées sur dix secondes, lancer `npm.cmd test -- frameCapture.test.mjs` avec la variable d’environnement `DJINNS_CAPTURE_TEST=1` et Chrome installé.
- `--capture realtime` conserve le temps réel et filme le canvas 3D seul. Comparer les tentatives de copie (`submittedFrames`) aux images inscrites dans le fichier (`frames`) et examiner `timing.maxGapMs`. Les irrégularités peuvent provenir du rendu ou de l’enregistrement. Pour la synchronisation audio, utiliser un enregistreur avec son.
- `--mode showroom` aide à isoler les poses, les matériaux et des extraits de clips. Comparer les clips prévus à `showroomRecordedClips` et à ce que montre la vidéo. Un extrait est limité à 2,1 s. Le parcours `--animator` exerce le premier bipède sélectionné et suit ses propres transitions.

`report.ok` indique le résultat des contrôles techniques du script. Confirmer la couverture en examinant la séquence réelle. Pour un défaut bref, vérifier la cadence à la lecture quand elle est incertaine.

## Inspection des poses et du rendu

1. Examiner la scène et les captures disponibles en les comparant aux [concept arts et storyboards approuvés](../../../references/concept-art/). Après toute modification d’animation ou de cadrage, ouvrir systématiquement les captures showroom ou playthrough des personnages concernés avant de conclure (ne pas se fier uniquement aux tests unitaires).
2. Vérifier : silhouettes, proportions, outlines (personnages et décor, zéro fantôme décalé), normal maps et ombres faciales, lisibilité des menus/HUD sur la scène 3D (focus visible, repli de colonne, ciblage), cadrage cinématique (`50–70 mm` sur les gros plans) et continuité des axes entre plans.

## Revue du mouvement continu

1. Examiner les passages concernés de la vidéo capturée en jeu. Utiliser Video Understanding ou des extractions chronologiques. La lecture continue à vitesse réelle est facultative pour l’agent.
2. Contrôler la cadence enregistrée et resserrer l’échantillonnage autour des raccords, impacts et gestes courts. Distinguer cette mesure des performances réelles du jeu.
3. Vérifier les acteurs et transitions touchés du début à la récupération, ou sur un cycle complet avec son raccord. Contrôler les retours inattendus en T-pose ou en pose de repos, les bras et poignets, les rotations tête-cou, les appuis et le rythme. Selon le passage, vérifier les expressions, les contacts ou traversées d’armes, de vêtements et de décor, la synchronisation avec les dialogues et les impacts ainsi que le mouvement de caméra. Enregistrer avec un cadrage plus proche ou un autre angle si un acteur est masqué. Après correction, capturer et examiner de nouveau le même passage.
4. Consigner la version, le fichier, les passages examinés, la méthode et les défauts avec leurs repères temporels. Signaler toute couverture incomplète. Une fois les passages contrôlés, clôturer la revue de l’agent et suivre les défauts restants séparément. L’utilisateur assure la validation visuelle finale à vitesse réelle.
