---
name: djinns-blender-threejs
description: Inspecter ou adapter un modèle GLB existant pour Djinns dans Blender, créer son rig et ses animations, puis vérifier leur intégration dans Three.js.
---

# Préparer un GLB animé pour Djinns

Lire le GDD et les concept arts approuvés qui concernent l'asset. Suivre les conventions de production 3D d'[AGENTS.md](../../../AGENTS.md).

## Inspecter le modèle avant de choisir la méthode

- Vérifier quel GLB la scène charge réellement. Inspecter ses nœuds, ses maillages, ses matériaux, la présence d'un skin et les noms et durées des clips. Deux noms de fichiers différents peuvent désigner le même modèle. Comparer les empreintes des fichiers en cas de doute.
- Examiner la pose, la silhouette et les accessoires de face, de profil et de dos. Mesurer la hauteur ainsi que le niveau réel des points d'appui après application des transformations. Un humain dont l'origine est au milieu de la boîte englobante peut s'enfoncer jusqu'à la taille si la scène place cette origine au niveau du sol.
- Pour diagnostiquer un défaut d'appui, mesurer la racine, les articulations et les sommets déformés du GLB animé par rapport au terrain. Échantillonner plusieurs instants du clip, dont la pose finale si elle est tenue. Dans Three.js, `SkinnedMesh.getVertexPosition()` suivi de la transformation `matrixWorld` donne la position du sommet déformé dans la scène.
- Vérifier l'avant et la verticale dans l'export. Pour Cassim et Mahdi, l'avant visuel est `-Y` dans Blender et `+Z` dans Three.js. Vérifier la convention du modèle et de la scène pour chaque nouvel asset.

## Rigger et animer dans Blender

- Garder le GLB d'origine et travailler sur une copie. Pour un maillage statique, corriger l'échelle, l'orientation et l'appui au sol avant la liaison à l'armature. Placer les articulations d'après le maillage. Contrôler les poids autour des manches, des poignets, des bottes et des pans de vêtement. Tester les poses extrêmes pour détecter les sommets entraînés par le mauvais membre.
- Relever les noms de clips attendus et leur mode de lecture dans le code. L'ouverture consomme notamment `Idle`, `Walk` et `Talk`. Vérifier le raccord des poses aux limites d'une boucle et le retour à une pose compatible avec la transition pour un geste joué une fois.
- Si le code déplace le personnage, animer la marche sur place. Mesurer le recul du pied d'appui par rapport au corps pendant sa phase au sol. La distance parcourue divisée par la durée de l'appui donne la vitesse de référence du clip. Régler la vitesse de lecture sur le rapport entre vitesse de déplacement et vitesse de référence, puis vérifier le contact du pied en jeu.
- Conserver le `.blend` éditable dans `sources/3d/`, le script reproductible dans `scripts/blender/` et le GLB utilisé par le jeu dans `public/models/`. Réimporter le GLB pour contrôler l'armature, la durée et les noms des clips, les textures et les éventuels points d'attache. Les scripts de [Cassim](../../../scripts/blender/rig_cassim_opening.py) et [Mahdi](../../../scripts/blender/rig_mahdi_opening.py) montrent comment exporter des pistes NLA nommées pour cette scène.

## Vérifier dans Three.js

- Passer par le [chargeur de modèles](../../../src/engine/modelLoader.ts) et la scène qui consomme l'asset. Lier l'`AnimationMixer` à la racine glTF qui contient les cibles des pistes. Observer les clips et leurs transitions réellement déclenchés en jeu.
- Sur un `SkinnedMesh`, un contour constitué d'un simple `Mesh` reste en pose de repos. Si un contour est nécessaire, utiliser une coque qui suit le même skin. Contrôler aussi les textures après la conversion vers le matériau toon du jeu.
- Ouvrir le jeu dans le navigateur par son point d'entrée normal et déclencher l'animation dans son contexte. Observer les appuis, la silhouette, les déformations et les accessoires depuis plusieurs cadrages utiles, jusqu'à la pose tenue pour un clip joué une fois. Pour une locomotion, vérifier le pied d'appui au démarrage, en marche et à l'arrêt. Si l'URL du GLB contient un paramètre de version, le mettre à jour au nouvel export. Vérifier dans le navigateur que le jeu charge le GLB attendu. Consigner les vérifications effectuées et les défauts visuels encore visibles.
