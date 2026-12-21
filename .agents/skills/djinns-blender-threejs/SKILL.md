---
name: djinns-blender-threejs
description: Préparer, exporter, réimporter et intégrer un GLB animé de Djinns dans Three.js, puis contrôler son rendu et sa lecture dans le jeu.
---

# Préparer et intégrer un GLB cel-shadé pour Djinns

Lire le [GDD §5.1](../../../references/docs/GDD.md) et les concept arts approuvés concernés. Suivre les conventions de [AGENTS.md](../../../AGENTS.md). Pour le rig, le skinning ou les animations, utiliser [Rigging et animation](../djinns-rigging-animation/SKILL.md).

## Hygiène des GLB et export Blender 5.3

- Ne conserver dans `public/models/` **que les GLB activement chargés au runtime** (Vite copie tout `public/` dans `dist/`). Ranger les maillages bruts Meshy dans `sources/3d/meshy-originals/`, les `.blend` éditables dans `sources/3d/` et les anciens exports dans `sources/3d/archives/`.
- **Conserver impérativement les cartes `Normal`, `Metallic` et `Roughness`** lors de l’export glTF (`scripts/blender/opening_export.py`), re-liées depuis `sources/3d/meshy-originals/` et plafonnées à `1024×1024` pixels. Ne jamais déconnecter ces entrées du Principled BSDF (cela détruit les plis, coutures et reliefs sculptés).
- Contrôler la densité géométrique des accessoires tenus en main (décimation propre conservant les normal maps : ~1,2k–3k tris pour une arme ou le Calame) et l’orientation d’export (`-Y` avant dans Blender → `+Z` dans Three.js, semelles à `z = 0`).
- Réimporter chaque GLB dans Blender après export pour contrôler armature, pistes NLA, durées, shape keys, textures et points d’attache.

## Pipeline Cel-Shading moderne dans Three.js (*SMT V* / *Persona 5*)

- Passer par [modelLoader.ts](../../../src/engine/modelLoader.ts) et le pipeline de rendu (`src/engine/rendering/`) :
  - **Matériau toon moderne (`DjinnsCelMaterial`)** : rampe 3 paliers anti-aliasée (`fwidth`), plancher d’ombre chromatique chaud/indigo (jamais de noir pur écrasé sur les cuirs ou cheveux), adoucissement des normales faciales, rim light Fresnel directionnel chaud et spéculaire toon piloté par la roughness, tout en préservant `skinning`, `morphTargets`, `normalMap`, `roughnessMap`, `shadowMap` et `fog`.
  - **Outlines skinnés par normales soudées (`SkinnedOutline`)** : **ne jamais créer d’outline par `scale.setScalar()` uniforme** (cela déplace la coque noire hors du maillage dès que le pivot est excentré — ex. selles flottantes et doubles pointes d’armes). Calculer des normales soudées moyennées (`aSmoothNormal`) et extruder en vertex shader après `#include <skinning_vertex>` sur un `THREE.SkinnedMesh` lié au même `skeleton`, avec compensation en espace écran.
  - **Post-processing (`DjinnsPostPipeline`)** : `EffectComposer` combinant outlines de crêtes Depth/Normal pour le décor, Contact AO, `UnrealBloomPass` sélectif HDR (Calame, étincelles, Focus), color grading chaud et mode mobile adaptatif (`compactRendering`).
- Lier l’`AnimationMixer` à la racine glTF et mettre à jour le paramètre de version de l’URL (`?v=...`) lorsqu’un GLB est remplacé.

## Contrôle multimodal en jeu

- Exécuter `node scripts/project/Inspect-Visuals.mjs --mode showroom` (lineup face/dos, gros plans matériaux/visage/selle et vidéo multi-angles `showroom-motion.webm`) puis `--mode playthrough` pour contrôler l’asset dans son éclairage et son cadrage réels.
- Ouvrir les captures PNG et la vidéo `.webm` (< 16 Mo, une seule vidéo par tour) via `read_file` pour vérifier : absence de fantômes d’outline, lisibilité des normal maps et des ombres faciales, appuis au sol, transitions et absence d’erreur console/404.
- Suivre la [boucle multimodale de revue du mouvement](../djinns-animation-retargeting/SKILL.md#boucle-multimodale-de-revue-du-mouvement) dès qu’un clip change.
