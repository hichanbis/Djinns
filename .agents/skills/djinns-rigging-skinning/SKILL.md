---
name: djinns-rigging-skinning
description: Créer, auditer ou corriger les armatures, poids de skinning et attaches des personnages ou créatures de Djinns dans Blender.
---

# Rigger et pondérer un personnage de Djinns

## Humanoïde destiné à Mixamo

1. Avant l’envoi, vérifier visuellement l’orientation des pointes et l’appui des semelles sur le maillage statique. Une A-pose neutre avec les membres dégagés convient.
2. Envoyer le maillage sans armature à Mixamo et réaliser un seul auto-rig. Garder le FBX avec peau comme source du rig.
3. Vérifier les boucles de marche et de course utilisées après retargeting, dans le GLB chargé en jeu à vitesse réelle, de face, de dos et de profil. Si un défaut apparaît, comparer le maillage envoyé, la pose de repos du FBX et le clip concerné. [Contrôle de la locomotion Mixamo](../../../sources/3d/controle-locomotion-mixamo.md)

## Création manuelle et retouches de rig

1. Relever le maillage, la pose de repos, l’avant, les unités, l’appui au sol, les accessoires et le GLB chargé par la scène. Suivre la section d’audit du [guide Rigging et animation](../djinns-rigging-animation/SKILL.md). Pour une retouche, effectuer les comparaisons sur la même pose du `.blend`, du GLB réimporté et de la scène en jeu pour localiser le défaut.
2. Placer les articulations d’après l’anatomie et les mouvements à couvrir. Identifier les chaînes déformantes et les parents des attaches. Les scripts de [Cassim](../../../scripts/blender/rig_cassim_opening.py), [Mahdi](../../../scripts/blender/rig_mahdi_opening.py) et [Al Ras](../../../scripts/blender/rig_al_ras_bala.py) donnent les conventions à préserver pour leurs modèles respectifs. Relever les os et objets consommés par le code avant de renommer ou de déplacer une attache.
3. Tester le skin avec un ensemble de poses couvrant les épaules, les mains et prises d’arme, les genoux, les bottes et les vêtements. Inspecter les influences croisées, les pertes de volume et le mouvement de l’accessoire en coordonnées monde. Normaliser les poids affectés et vérifier que les clips existants et les objets liés gardent leur comportement.
4. Conserver le `.blend` et toute correction `bpy` reproductible. Réimporter le GLB et comparer l’armature, les attaches et les déformations sur les mêmes poses. Reprendre le [test des rigs de Bala](../../../src/engine/balaRigs.test.mjs) pour les méthodes de contrôle, puis vérifier en jeu via [Blender–Three.js](../djinns-blender-threejs/SKILL.md). Pour créer ou adapter un clip sur le rig, utiliser [Animation et retargeting](../djinns-animation-retargeting/SKILL.md).
