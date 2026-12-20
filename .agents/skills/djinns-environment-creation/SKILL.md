---
name: djinns-environment-creation
description: Créer ou modifier un terrain jouable, un décor modulaire ou un lieu de Djinns dans Blender, en contrôlant les parcours, le sol, les collisions et les cadrages.
---

# Construire un environnement de Djinns

1. Situer le lieu dans le [scénario](../../../references/docs/scenario.md) et relever les contraintes du [GDD](../../../references/docs/GDD.md) et des [concepts approuvés](../../../references/concept-art/). Fixer les itinéraires et les limites, les zones de dialogue ou de combat, les lignes de vue et l’échelle des acteurs avant le détail visuel. Suivre [la procédure 3D commune](../djinns-blender-modeling/SKILL.md) pour le réemploi et la validation des modules avant de les décliner.
2. Relever dans la scène le contrat entre GLB et code. Sur la route de Bala, le [script Blender](../../../scripts/blender/build_bala_road.py) exporte `WalkableGround`, et [DesertScene](../../../src/engine/DesertScene.ts) l’utilise pour poser les acteurs sur le relief. Vérifier dans le code les limites de déplacement, points de mise en scène et sondages de sol avant de déplacer le décor. Conserver l’accord entre surface visible et surface praticable.
3. Modéliser le terrain et l’architecture dans Blender avec une source éditable ou un script reproductible. Éprouver le passage à l’échelle de Cassim, les diagonales aux limites et la lisibilité du point d’intérêt avant de densifier les formes. Contrôler les matériaux, les raccords et les coûts de rendu dans les cadrages réellement utilisés.
4. Charger l’export par le point d’entrée normal. Parcourir les zones accessibles, les pentes et les limites, puis déclencher le dialogue ou le combat associé. Vérifier le niveau des pieds, les masquages caméra et la cohérence de la composition. Pour les contrôles d’export, suivre [Blender–Three.js](../djinns-blender-threejs/SKILL.md).
