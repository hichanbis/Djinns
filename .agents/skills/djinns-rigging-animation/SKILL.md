---
name: djinns-rigging-animation
description: Auditer, créer ou corriger les armatures et les animations corporelles de Djinns dans Blender. Utiliser ce skill pour le skinning, le retargeting de mocap, les appuis, les prises d’armes et le calage des impacts.
---

# Rigging et animation de Djinns

Suivre [AGENTS.md](../../../AGENTS.md), le [GDD](../../../references/docs/GDD.md) et les références approuvées du personnage. Automatiser les opérations reproductibles dans Blender avec `bpy`. Pour la livraison et la vérification dans le jeu, suivre le [skill Blender → GLB → Three.js](../djinns-blender-threejs/SKILL.md).

## Auditer ou préparer le rig

- Partir du `.blend` éditable et du GLB que la scène charge réellement. Identifier l’armature liée au corps, les os déformants, les poids, les axes et l’échelle au repos, les pistes actives et les attaches. Relever les noms, durées et usages des clips avant d’en remplacer un.
- Attribuer le défaut au rig, à la pose, à l’export ou au placement en jeu en comparant la même pose aux étapes concernées. Pour un pied enfoncé, mesurer la racine, les articulations et la semelle déformée par rapport au terrain.
- Pour un nouveau rig, établir l’échelle, l’avant et le niveau du sol avant le skinning. Placer les articulations à partir du maillage et tester les zones sensibles du personnage dans des poses représentatives, notamment les manches, les doigts, les bottes et les pans de vêtement.
- Pour retargeter un rig existant, ouvrir une copie de son `.blend` enregistré. Les scripts `rig_cassim_opening.py` et `rig_mahdi_opening.py` servent à générer les rigs et les poids. Quand le périmètre porte sur l’animation, limiter les changements aux actions, aux pistes et aux marqueurs nécessaires. Comparer les matrices de repos, les parents, les poids, les attaches et les actions d’origine après le bake.

## Choisir et transférer une prise

- Comparer les donneurs à l’animation actuelle et à la référence approuvée pour le rôle demandé, au même cadrage et à la même vitesse en jeu. Juger le poids, la silhouette, l’anticipation, l’impact et la récupération. Retenir une prise qui remplit l’intention du geste. Si la prise impose de refaire l’essentiel du mouvement, essayer une autre source ou préparer une animation dédiée. Réserver les séquences de poses de substitution aux prototypes approuvés et étiqueter leur prévisualisation comme provisoire.
- Identifier la prise, sa provenance, sa licence, le preset d’export et la plage utile. Identifier l’Action et le slot qui animent l’armature après import. Mesurer la cadence avec `scene.render.fps / scene.render.fps_base` et travailler en secondes pour découper et rééchantillonner. Vérifier les poses de début et de fin avant de raccorder une attaque à sa récupération. Le [dossier source Cassim](../../../sources/3d/cassim-retargeted-source.md) donne un exemple de provenance et de bake reproductible.
- Définir un profil par couple donneur–cible. Mapper les chaînes par rôle anatomique, tenir compte des matrices d’objet pour convertir axes et unités, calibrer les poses de repos et adapter les appuis et les prises aux longueurs de la cible. Traiter explicitement les clavicules, les orteils, les os de torsion et les os de vêtement selon le rig. Pour le dromadaire, utiliser un profil quadrupède et vérifier ses appuis avec les attaches de monte.
- Identifier la racine Blender, la racine réellement exportée dans le GLB, le porteur de la trajectoire chez le donneur et le groupe qui déplace l’acteur en jeu. Le skin de Cassim commence à `Pelvis`. Chez les Al Ras, `Root` porte aussi les déplacements de pose. Pour une locomotion pilotée par Three.js, retirer la trajectoire horizontale du donneur au bake et conserver les translations de pose utiles.

## Contrôler les appuis et les armes

- **Locomotion.** Mesurer le déplacement du même sommet ou de la même zone de semelle pendant l’appui prévu. Calculer la vitesse nominale à partir du recul du pied d’appui par rapport au corps, puis vérifier sa dérive en coordonnées monde avec le déplacement et la cadence réels du moteur. Examiner séparément la pose du pied, le roulé vers l’avant-pied et le retour en l’air. Contrôler les coutures de boucle, le démarrage, le raccord marche–course et l’arrêt.
- **Sol.** Corriger la pose ou la composante verticale du porteur de mouvement dans les clips touchés. Mesurer aussi les raccords et les poses tenues. Si un décalage d’acteur est envisagé, contrôler ses effets sur les autres animations, notamment la défaite et la monte. La [correction des appuis Al Ras](../../../scripts/blender/rig_al_ras_bala.py) montre un bake vertical limité aux clips concernés.
- **Combat.** Faire correspondre commande, clip, arme, main et marqueur. Caler le contact sur la partie active de l’arme à l’image jouée pour l’impact, puis vérifier la portée, la réaction et le retour en garde dans la scène. Séparer le moment où le coup touche du délai et du coût de la commande.
- **Déformations et trajectoire.** Inspecter le geste sous plusieurs angles, surtout le passage des manches et du vêtement près des membres. Échantillonner aussi entre les images clés pour vérifier le trajet de l’arme face au corps et à l’autre arme. Exclure du contrôle les chevauchements voulus dans la prise. Pour un calame, contrôler ses deux extrémités. Utiliser les déformations mesurées pour choisir les poses à inspecter.

## Vérifier le résultat livré

Comparer le bake et le GLB réimporté sur les mêmes instants. Contrôler la peau, les variantes de clips, les durées, les attaches, la dérive de racine et les événements. Suivre la [revue du mouvement](../djinns-animation-retargeting/SKILL.md#revue-du-mouvement) avec les armes, le terrain et le cadrage du jeu. Documenter les sources retenues, les mesures et les défauts visibles qui subsistent.

Réemployer le [bake Quaternius](../../../scripts/blender/retarget_cassim_pilot.py), le [bake Rokoko pour le calame](../../../scripts/blender/retarget_cassim_calame.py) et le [contrôle de réimport Cassim](../../../scripts/blender/verify_retarget_pilot.py) lorsque leur profil correspond à la tâche. Pour l’évaluation Three.js, le [test des rigs de Bala](../../../src/engine/balaRigs.test.mjs) montre comment contrôler les attaches et la peau animée.
