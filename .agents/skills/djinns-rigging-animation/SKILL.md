---
name: djinns-rigging-animation
description: Auditer, créer ou corriger les armatures et les animations corporelles de Djinns dans Blender. Utiliser ce skill pour le skinning, le retargeting de mocap, les appuis, les prises d’armes et le calage des impacts.
---

# Rigging et animation de Djinns

Suivre [AGENTS.md](../../../AGENTS.md), le [GDD](../../../references/docs/GDD.md) et les références approuvées du personnage. Automatiser les opérations reproductibles dans Blender 5.3 avec `bpy` (`--background --factory-startup --disable-autoexec --python-exit-code 1`). Pour l’export cel-shading et le contrôle dans le jeu, suivre [Blender → GLB → Three.js](../djinns-blender-threejs/SKILL.md).

## Organisation des sources et préparation du rig

- Respecter strictement la séparation des fichiers 3D :
  - `sources/3d/meshy-originals/` : maillages et accessoires bruts Meshy (sources des normal/metallic/roughness maps à UV 1:1).
  - `sources/3d/` : fichiers `.blend` éditables, bibliothèque Mixamo (`sources/3d/mixamo/`), documentation/pistes figées Ajian Motion (`sources/3d/ajian-motion/`) et accessoires modélisés sous Blender.
  - `sources/3d/archives/` : anciens exports GLB archivés (jamais livrés au jeu).
  - `public/models/` : **uniquement** les GLB actifs chargés au runtime par le jeu.
- Partir du `.blend` éditable et du GLB chargé par la scène. Identifier l’armature standardisée (`mixamorig*`), les os déformants additionnels (`ForeArmTwist.L/R`, pans de tunique 4-os `CoatFront.L/R` et `CoatBack.L/R`), les shape keys faciaux (`blink`, `mouth_talk`, `expr_serious`, `expr_pain`, `expr_smile`), les attaches d’armes et la liste exacte des clips attendus.
- Ne jamais détourner des solveurs IK analytiques TypeScript ni un scrubbing `timeScale = 0` pour fabriquer des chorégraphies complètes hors Blender : toute pose dramatique, interaction de contact ou co-animation monture/cavalier (`RideIdle/Trot/Gallop`, `MountCamel*`, `CrouchDown`, blessure/soutien) doit être cuite dans Blender puis pilotée proprement par le moteur d’animation.

## Choisir et transférer une prise mocap

- Sélectionner une prise mocap ou procédurale vérifiée (Mixamo, Rokoko `*_mixamo.fbx`, Ajian Motion MIT via `npm.cmd run ajian:find` / `load_ajian_take` / `load_mocap_take`, Quaternius CC0) fidèle à l’intention du geste. Noter provenance, licence, plage temporelle, cadence et slot d’Action (`action.layers[0].strips[0].channelbag(slot).fcurves` sous Blender 5.3). Pour Ajian Motion, n’utiliser que les pistes BVH/JSON MIT (jamais le personnage `Ajian-AC02.ajian`).
- Utiliser une **calibration 3-axes complète** entre donneur et cible (Swing + Twist/Roll + inclinaison des clavicules) afin d’absorber proprement les écarts entre T-pose et A-poses sans épaules rentrées ni poignets tordus.
- Pour la stabilité au sol au bake, appliquer un **lissage temporel du bassin + Foot-Lock IK** (ne jamais décaler brutalement `Hips.location.z` image par image selon `min(vertex.z)` brut, ce qui provoque des micro-saccades verticales).
- Retirer la trajectoire horizontale du donneur sur les boucles de locomotion pilotées par Three.js tout en conservant le rebond naturel et le déhanché.
- Lorsqu’aucune prise mocap ou animation existante ne peut être réutilisée et que le clip doit être animé directement dans Blender, suivre les [règles de création sans mocap](../djinns-animation-retargeting/SKILL.md#création-de-clips-sans-mocap-réutilisable).

## Contrôler les appuis, déformations et armes

- **Appuis et sol.** Vérifier la pose du pied, le roulé vers l’avant-pied, le dégagement en phase aérienne et les raccords de boucle, puis mesurer la dérive réelle en jeu avec le déplacement moteur.
- **Vêtements et torsion.** Vérifier l’absence de torsion « papier de bonbon » aux poignets (`ForeArmTwist.L/R`) et l’absence de triangles étirés sur les pans de tunique/manteau (`CoatFront/Back.L/R`) en course, fente et monte en selle.
- **Armes et visages.** Caler la prise et le marqueur d’impact sur la partie active de l’arme, échantillonner entre les poses clés pour vérifier qu’aucune lame ne traverse le corps ou la tête, et vérifier les expressions faciales (shape keys) sur les scènes de danger, combat et blessure.

## Vérification multimodale obligatoire

- Réimporter le GLB exporté dans Blender pour vérifier la structure, les clips et les textures.
- Appliquer la [revue du mouvement](../djinns-animation-retargeting/SKILL.md#revue-du-mouvement) en jeu. Corriger toute anomalie visible et rejouer le passage avant de clôturer.
