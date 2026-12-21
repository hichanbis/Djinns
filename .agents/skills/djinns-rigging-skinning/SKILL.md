---
name: djinns-rigging-skinning
description: Créer, auditer ou corriger les armatures, poids de skinning et attaches des personnages ou créatures de Djinns dans Blender.
---

# Rigger et pondérer un personnage de Djinns

## Squelette humanoïde standardisé (Mixamo + extensions Djinns)

1. Partir du maillage brut approuvé conservé dans `sources/3d/meshy-originals/` (jamais modifier l’original en place ; travailler dans `sources/3d/`). Vérifier visuellement l’orientation (avant `-Y` dans Blender, `+Z` dans Three.js), la hauteur réelle et l’appui des semelles à `z = 0` avant tout auto-rig.
2. Utiliser un unique auto-rig Mixamo (`mixamorig*`) conservé en FBX avec peau comme référence de squelette, puis enrichir l’armature de façon reproductible via script Blender (`scripts/blender/`) :
   - **Os de torsion avant-bras (`ForeArmTwist.L/R`)** : répartir ~50 % de la pronation/supination du poignet afin d’éliminer l’effet « papier de bonbon » au-delà de 55°.
   - **Tunique / manteau articulé 4-os (`CoatFront.L/R`, `CoatBack.L/R`)** : séparer explicitement les pans avant et arrière avec pondération douce par cuisse et dégagement selle/fente (ne jamais lier toute une tunique longue à 2 os rigides).
   - **Shape Keys faciaux** : créer et vérifier `blink`, `mouth_talk`, `expr_serious`, `expr_pain` et `expr_smile` sur les personnages parlants ou expressifs pour supprimer tout visage figé.
3. **Préservation des UV et textures Meshy** : conserver une correspondance UV 1:1 avec le GLB brut de `sources/3d/meshy-originals/` et re-lier les cartes `Base Color`, `Normal`, `Metallic` et `Roughness` (redimensionnées à `1024×1024` max à l’export).

## Contrôle des poids, attaches et déformations

1. Relever les os, sockets (`RiderSocket`, prises d’armes, marqueurs `*Contact`) et objets consommés par `src/engine/` avant de renommer ou déplacer une attache.
2. Normaliser les poids à 4 influences max par sommet (`sum = 1.0`) et éprouver le skin sur des poses extrêmes : épaules levées, garde à deux mains, pronation poignet > 70°, genou fléchi en fente, assise en selle et fermeture des doigts autour de la poignée.
3. Exporter le GLB actif exclusivement dans `public/models/` (les anciens exports vont dans `sources/3d/archives/`), conserver le `.blend` dans `sources/3d/` et le script reproductible dans `scripts/blender/`.
4. Valider les déformations en mouvement multi-angles (Face 3/4 + Profil + gros plan matériaux/visage) avec `node scripts/project/Inspect-Visuals.mjs --mode showroom --actors <personnage>` puis inspecter les captures PNG et la vidéo `.webm` (< 16 Mo, une seule vidéo par tour) via `read_file`. Poursuivre avec [Blender–Three.js](../djinns-blender-threejs/SKILL.md) et [Animation et retargeting](../djinns-animation-retargeting/SKILL.md).
