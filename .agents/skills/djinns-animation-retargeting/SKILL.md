---
name: djinns-animation-retargeting
description: Produire ou retargeter des clips d’animation de Djinns dans Blender, notamment la locomotion, une attaque, les transitions, les appuis et les contacts d’arme.
---

# Produire et retargeter les clips de Djinns

## Principes de production (Blender 5.3)

1. Partir du mouvement observé en jeu, du clip consommé, du rig éditable (`sources/3d/`) et des références approuvées. Privilégier les prises mocap commerciales ou CC0 vérifiées (bibliothèques locales Mixamo `sources/3d/mixamo/`, Rokoko `*_mixamo.fbx`, Quaternius CC0) plutôt que des poses mathématiques Python. Proscrire l’interpolation `LINEAR` sur 3 à 5 poses clés : utiliser `BEZIER` (`AUTO_CLAMPED`) pour les animations clés et réserver `LINEAR` aux bakes denses à 30/60 i/s.
2. Respecter l’API *Slotted Actions* de Blender 5.3 : accéder aux courbes via `action.layers[0].strips[0].channelbag(slot).fcurves` (et non `action.fcurves`). Travailler en secondes à partir de `scene.render.fps / scene.render.fps_base`.
3. Préserver le poids, l’anticipation, l’inertie et la récupération de la prise donneuse (ne pas compresser artificiellement une attaque lourde ni diluer une garde mocap avec une pose figée). Appliquer les règles de calibration 3-axes, d’appuis et d’armes du [guide Rigging et animation](../djinns-rigging-animation/SKILL.md).
4. Pour la locomotion pilotée par le moteur, exporter les cycles sur place (`Walk`, `Run`, `WalkStart/Stop`, `RunStart/Stop`, `TurnLeft90/Right90`), relever la vitesse nominale et les phases de contact, puis vérifier la dérive des semelles lors du déplacement réel dans Three.js. Pour les attaques et aptitudes, caler le contact sur la partie active de l’arme et la bonne main, sans traverser le corps ni la tête.
5. Vérifier les noms de pistes NLA, les durées, les raccords de boucle et les marqueurs attendus par [DesertScene](../../../src/engine/DesertScene.ts) et [BalaBattleScene](../../../src/engine/BalaBattleScene.ts), puis exécuter systématiquement la boucle de revue multimodale ci-dessous avant de valider.

## Boucle multimodale de revue du mouvement

Exécuter la boucle complète **Produire → Capturer → Inspecter (`read_file`) → Diagnostiquer → Corriger → Re-vérifier** jusqu’à zéro anomalie visible :

1. **Capturer en vidéo 30 fps et en PNG** depuis le GLB réellement chargé en jeu avec `node scripts/project/Inspect-Visuals.mjs` (WebM VP9 natif via Chrome `MediaRecorder`, sans `ffmpeg`, sorties stockées hors dépôt dans un dossier temporaire ou scratch) :
   - `--mode showroom --actors <acteur>` pour isoler chaque clip en vue simultanée **Face 3/4 + Profil** (`showroom-motion.webm`) et vérifier poses/matériaux (`showroom-*.png`).
   - `--mode playthrough` pour contrôler le geste dans sa scène réelle avec déplacement moteur, armes, terrain, transitions et caméra du jeu (`scene11.webm`, `exploration-menu.webm`, `battle.webm`, `scene12.webm`).
2. **Inspecter réellement les rendus via `read_file`** :
   - Lire les captures PNG (poses clés, contacts, silhouettes, comparaison aux concept arts/storyboards) et lire la vidéo `.webm` (< 16 Mo) à vitesse réelle en **ne lisant qu’une seule vidéo `.webm` par tour** afin d’éviter toute omission d’images.
   - Évaluer le rythme, le poids, les appuis au sol, l’inertie du bassin, les transitions, la chaîne épaule → coude → poignet → doigts, les pans de vêtement et l’absence d’interpénétration d’arme ou de décor.
3. **Corriger et re-vérifier** : si un défaut apparaît (glissement de pied, micro-saccade verticale du bassin, poignet tordu, vêtement étiré, arme coupant le corps), localiser sa cause racine dans le bake Blender ou le pilote Three.js, corriger, re-capturer au même cadrage et ré-inspecter.
4. **Rendre compte distinctement** dans le bilan et dans `refactoring/PROGRESS.md` de trois volets séparés : **Tests automatisés**, **Inspection statique des poses** et **Revue du mouvement continu (vidéo WebM)**. N’inscrire « revue du mouvement en attente » que si la capture ou la lecture vidéo a réellement été impossible.
