---
name: djinns-environment-creation
description: Créer ou modifier un terrain jouable, un décor modulaire ou un lieu de Djinns dans Blender, en contrôlant les parcours, le sol, les collisions et les cadrages.
---

# Construire un environnement de Djinns

1. Situer le lieu dans le [scénario](../../../references/docs/scenario.md) et relever les contraintes du [GDD](../../../references/docs/GDD.md) et des [concepts et storyboards approuvés](../../../references/concept-art/). Fixer les itinéraires jouables, zones de halte/dialogue, arène de combat dégagée, lignes de vue et échelle des acteurs avant le détail visuel. Suivre [la procédure 3D commune](../djinns-blender-modeling/SKILL.md) pour le réemploi.
2. **Contrat terrain & collisions.** Maintenir une source unique de vérité entre le GLB de décor (`WalkableGround` exporté par [build_bala_road.py](../../../scripts/blender/build_bala_road.py) et consommé par [DesertScene](../../../src/engine/DesertScene.ts)) et le manifeste explicite d’obstacles (`src/core/exploration/desertColliders.ts` / `RockCollider`). Toute trajectoire jouable, cinématique ou de caméra doit conserver une marge `> 0,35 m` vis-à-vis de chaque rocher/obstacle.
3. **Direction artistique cel-shadée et textures.** Ne jamais livrer un décor uniquement en couleurs de sommets lisses ni en palette monochrome beige-sur-beige :
   - Générer et packer des textures stylisées `1024×1024` (`Albedo` + `Normal` : sable ridé, piste battue, grès stratifié, pierre) compatibles avec le shader cel-shading du jeu (`DjinnsCelMaterial` + outlines de crêtes Depth/Normal).
   - Assurer le contraste chromatique chaud/froid des storyboards approuvés (ciel bleu azur/céruléen vers horizon doré, ombres portées teintées, végétation aride et repères narratifs : bornes, traces caravanières, acacias, paquetages).
4. **Vérification multimodale en jeu.** Charger le décor par le point d’entrée normal, exécuter `node scripts/project/Inspect-Visuals.mjs --mode playthrough`, puis ouvrir les captures PNG et la vidéo `.webm` (< 16 Mo, une seule vidéo par tour) via `read_file` pour comparer au storyboard approuvé et vérifier : niveau des pieds, zéro collision rocher dans `report.json`, lisibilité du ciel/horizon, masquages caméra et performances. Suivre [Blender–Three.js](../djinns-blender-threejs/SKILL.md) pour les contrôles d’export.
