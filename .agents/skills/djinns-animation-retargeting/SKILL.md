---
name: djinns-animation-retargeting
description: Produire ou retargeter des clips d’animation de Djinns dans Blender, notamment la locomotion, une attaque, les transitions, les appuis et les contacts d’arme.
---

# Produire et retargeter les clips de Djinns

## Principes de production (Blender 5.3)

1. Partir du mouvement observé en jeu, du clip consommé, du rig éditable (`sources/3d/`) et des références approuvées. Privilégier les prises mocap commerciales ou CC0 vérifiées (bibliothèques locales Mixamo `sources/3d/mixamo/`, Rokoko `*_mixamo.fbx`, Quaternius CC0) plutôt que des poses mathématiques Python — ne jamais corriger un `Idle` ou une posture en injectant des offsets Euler manuels sur les os de bras dans les fcurves. Avant le bake d’un clip candidat, mesurer la hauteur du bassin (`hips_z`, pour ne pas confondre un `idle` accroupi et un `idle` debout) ainsi que l’amplitude de rotation de tête (`head_span`, pour éviter les balayages frénétiques). Proscrire l’interpolation `LINEAR` sur 3 à 5 poses clés : utiliser `BEZIER` (`AUTO_CLAMPED`) pour les animations clés et réserver `LINEAR` aux bakes denses à 30/60 i/s.
2. Respecter l’API *Slotted Actions* de Blender 5.3 : accéder aux courbes via `action.layers[0].strips[0].channelbag(slot).fcurves` (et non `action.fcurves`). Travailler en secondes à partir de `scene.render.fps / scene.render.fps_base`.
3. Préserver le poids, l’anticipation, l’inertie et la récupération de la prise donneuse (ne pas compresser artificiellement une attaque lourde ni diluer une garde mocap avec une pose figée). Appliquer les règles de calibration 3-axes, d’appuis et d’armes du [guide Rigging et animation](../djinns-rigging-animation/SKILL.md).
4. Pour la locomotion pilotée par le moteur, exporter les cycles sur place (`Walk`, `Run`, `WalkStart/Stop`, `RunStart/Stop`, `TurnLeft90/Right90`), relever la vitesse nominale et les phases de contact, puis vérifier la dérive des semelles lors du déplacement réel dans Three.js. Pour les attaques et aptitudes, caler le contact sur la partie active de l’arme et la bonne main, sans traverser le corps ni la tête.
5. Vérifier les noms de pistes NLA, les durées, les raccords de boucle et les marqueurs attendus par [DesertScene](../../../src/engine/DesertScene.ts) et [BalaBattleScene](../../../src/engine/BalaBattleScene.ts), puis effectuer la revue du mouvement avant de valider.

## Revue du mouvement

1. Suivre la [procédure QA de revue du mouvement continu](../djinns-qa-playtesting/SKILL.md#revue-du-mouvement-continu) sur le GLB réellement chargé dans le jeu. Vérifier le geste dans son contexte avec le déplacement moteur, le terrain, les armes, la caméra et les transitions. Isoler le clip de face et de profil quand un défaut est masqué ou qu’il faut distinguer le bake du rendu final.
2. Examiner le clip entier et ses raccords. Évaluer le poids, l’inertie du bassin et les appuis. Suivre la chaîne épaule, coude, poignet et doigts, le rapport tête-torse, les pans de vêtement et les contacts avec les armes, le corps et le décor.
3. Localiser toute anomalie dans le bake Blender, le GLB réimporté ou le pilotage Three.js. Corriger puis revoir le même passage à vitesse normale au même cadrage. Consigner séparément les tests, les poses et le mouvement continu effectivement observé.
