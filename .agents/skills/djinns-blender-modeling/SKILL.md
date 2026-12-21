---
name: djinns-blender-modeling
description: Choisir le réemploi, Blender ou Meshy pour un asset 3D de Djinns. Modéliser ou adapter les accessoires et pièces géométriques dans Blender, avec les pivots, UV et matériaux adaptés au jeu.
---

# Modéliser les accessoires de Djinns dans Blender

## Choisir la méthode de production

1. Avant toute création 3D, rechercher un asset compatible dans [les sources 3D](../../../sources/3d/) et [les modèles du jeu](../../../public/models/). Vérifier sa provenance, sa licence, sa silhouette et sa fonction. Si une adaptation suffit, conserver l’original et effectuer les modifications dans une copie Blender.
2. Pour un nouvel asset, chercher d’abord dans [les concepts approuvés](../../../references/concept-art/). En l’absence de référence exploitable, produire une image de concept, la soumettre à l’utilisateur selon [la procédure de validation](../djinns-game-integration/SKILL.md#références-et-fichiers-sources) et attendre son accord avant de modéliser.
3. Privilégier la modélisation directe dans Blender pour les terrains jouables, les bâtiments et intérieurs modulaires et les accessoires aux contours ou attaches précis. Envisager Meshy pour un élément organique ou sculpté isolé quand le gain couvre aussi les retouches de géométrie, de topologie et de textures. Pour un animal ou un personnage à animer, évaluer d’abord la topologie nécessaire aux déformations.

## Générer un nouveau modèle avec Meshy

- Réserver Meshy à un nouveau modèle texturé issu d’un concept approuvé. Utiliser le MCP ou l’API disponible. Signaler l’absence d’accès. Si Meshy a été retenu et que les crédits sont insuffisants, proposer Blender et obtenir l’accord de l’utilisateur avant de commencer l’alternative.
- Si l’accès et les crédits le permettent, envoyer le concept approuvé et générer un modèle low poly texturé, sans rig, fidèle au concept et compatible avec les performances du jeu. Importer le résultat dans Blender pour les retouches, le rigging et l’animation.

## Produire et contrôler dans Blender

1. Identifier l’usage réel de l’objet et les vues qui l’exposent. Pour une arme ou le [Calame](<../../../references/concept-art/Prop - Calame.png>), relever dans la scène la main, l’orientation, la position de prise et les repères de contact attendus avant de modifier le pivot. Pour un accessoire de décor, établir l’échelle dans sa scène et les surfaces de contact avec le sol ou le support.
2. Choisir les étapes utiles parmi modélisation, sculpture, retopologie, UV, textures et matériaux. Employer la génération procédurale lorsqu’elle accélère le travail en préservant la qualité. Contrôler la silhouette sous plusieurs angles, l’échelle, les transformations, les normales et la topologie visible. Employer une densité adaptée au cadrage. Automatiser les étapes reproductibles avec `bpy`, par exemple `blender --background --python <script>`. Garder le fichier éditable dans `sources/3d/`, le script dans `scripts/blender/` et l’export `.glb` dans `public/models/`.
3. Réimporter l’export avant de le remplacer dans le jeu. Vérifier la lisibilité et les attaches sur le modèle chargé dans son contexte, avec [l’intégration Blender–Three.js](../djinns-blender-threejs/SKILL.md). Renseigner la [correspondance entre la référence, la source et l’export livré](../djinns-game-integration/SKILL.md#références-et-fichiers-sources). Pour une prise animée, partager le pivot et l’arme finale avec le [rigging](../djinns-rigging-skinning/SKILL.md) et contrôler la trajectoire dans la scène de combat.
4. Présenter à l’utilisateur les étapes visuelles importantes. Pour une série d’assets, obtenir sa validation des assets de référence avant de lancer la production des déclinaisons.
