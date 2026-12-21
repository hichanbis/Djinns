# Chef d’Al Ras sur la Route de Bala

Le [bake Blender](../../scripts/blender/retarget_al_ras_leader_mixamo.py) prend les textures et l’épée du chef de Bala, puis réassocie le maillage de l’envoi en pose A aux 65 os Mixamo. Le [Great Sword Pack](mixamo/al-ras-leader/Great%20Sword%20Pack.zip) fournit le rig ainsi que les prises du chef. Le script compare le maillage pondéré au maillage envoyé, conserve les UV et normalise au plus quatre poids par sommet.

| Clip | Prise donneuse | Adaptation |
| --- | --- | --- |
| `BattleIdle`, `Guard` | `great sword idle.fbx` | Garde debout à deux mains et boucle raccordée. |
| `Walk` | `great sword walk.fbx` | Marche avant sur place, pilotée par la phase de pas de la scène. |
| `BattleAdvance` | `great sword run (2).fbx` | Course avant sur place en 18 intervalles à 30 images/s. |
| `BattleRetreat` | `great sword walk (2).fbx` | Recul sur place en 20 intervalles à 30 images/s. |
| `Attack` | `great sword attack.fbx` | Coupe de 29/30 s, prise à deux mains calculée à 60 images/s, impact à 13/29. |
| `Brace` | `great sword blocking.fbx` | Anticipation tirée de l’amorce de la descente en garde basse. |
| `Hit` | `great sword impact (2).fbx` | Réaction depuis la posture debout, retour rapide à la garde. |
| `Idle`, `Talk`, `Dodge`, `Defeat`, `Ride` | Poses Blender du chef de Bala | Transfert sur le nouveau squelette. `Defeat` conserve le genou au sol et `Ride` le calage sur le dromadaire. |
| `ApproachSheathed` | `walking.fbx`, Action Adventure Pack | Marche détendue. La main gauche se balance et la droite repose sur le pommeau. Un cycle au pas correspond à 1,83 m de déplacement moteur. |
| `GuardSheathed`, `TalkSheathed` | Repos et gestuelle de Bala | Le chef parle debout, la main gauche libre. |
| `DrawGreatSword` | Mouvement sur mesure, 48 intervalles à 30 images/s | La main gauche saisit le bas de la poignée à l’intervalle 10 pendant que la droite tient le fourreau. La lame sort dans l’axe jusqu’à l’intervalle 30 et se redresse en un seul geste. La droite se retire vers la hanche pour laisser passer la lame, puis rejoint la poignée à partir de l’intervalle 36 pour fermer la garde à 48/48. |

Le fourreau réutilise le [modèle approuvé](../../public/models/al-ras-scabbard.glb). Deux pattes de cuir le fixent à l’avant de la hanche droite. La bouche se trouve au moins 15,8 cm devant le bassin pendant la marche. Le jeu passe de `AlRasSheathedWeapon` à `AlRasDrawWeapon` pour le tirage main gauche à 10/48, puis à `AlRasWeapon` pour la garde de combat à 48/48. Les exemplaires de la lame coïncident aux deux changements. `ScabbardMouth` marque l’ouverture du fourreau, `PommelHandGrip` indique la position de repos du poignet droit et `ScabbardHandGrip` celle du poignet quand il tient le fourreau. Dans Three.js, l’extraction suit le fourreau avec un écart latéral maximal de 2,43 cm. La pointe dépasse l’ouverture de 3,57 cm à l’intervalle 30. Pendant la remontée, la ligne de la lame reste à au moins 24,8 cm de l’os de tête, 10,0 cm du poignet droit et 7,9 cm de l’axe de l’avant-bras droit.

Pendant l’approche et les répliques, la paume droite repose à plat sur le sommet du pommeau et les doigts restent ouverts dans leur courbure naturelle. `PommelTop` marque la surface du pommeau et `RightPalmContact` le point repéré sur la peau. Le calcul du coude suit l’axe de la paume. Dans le GLB réimporté, l’axe du poignet à la base du majeur s’écarte de l’axe de l’avant-bras de 10,3° au maximum en marche et de 0,3° pendant la réplique. La peau passe entre 1,8 et 2,1 mm du sommet du pommeau. Au début du dégainé, la droite se détache du pommeau et passe au fourreau, pendant que la gauche approche de la poignée.

Le point `LeftHandGrip`, enfant de `AlRasWeapon`, est la cible du poignet gauche sur la poignée. La prise de la main droite est tournée autour de l’axe de la poignée, avec le même point de contact dans la paume. Le calcul du coude suit l’axe de la paume et raccorde la fin du dégainé à la garde. En mesurant le GLB tous les quarts d’image à 30 i/s, l’écart maximal entre l’avant-bras et la base du majeur droit est de 54,1° pendant le dégainé, 60,5° en garde et 76,5° pendant l’attaque. Le poignet gauche reste à moins de 13 mm de sa cible pendant l’attaque.

Une courbe d’orientation continue dégage la lame sur le côté droit pendant l’armé et présente le tranchant dans le sens de la coupe. Le bassin avance de 18 cm en gardant les chevilles ancrées. `SwordEdgeContact` suit le tranchant et `SwordSpineContact` marque le dos de la lame au même niveau. `AttackContact` enregistre la position du tranchant dans l’espace du rig à 13/29 pour que le moteur puisse régler la distance et l’orientation avant le coup. Dans les axes Blender, le point de contact se trouve à −0,189 m latéralement, 0,657 m vers l’avant et 0,867 m au-dessus du sol.

Le jeu charge [al-ras-leader-mixamo.glb](../../public/models/al-ras-leader-mixamo.glb). Il pilote chaque boucle par la distance parcourue, à raison de 1,83 m par cycle à l’arrivée, 2,70 m à l’avance en combat et 1,25 m au recul. Le cadrage de trois quarts droit montre le fourreau pendant la marche et conserve le même angle du dialogue à la garde, tenue 0,35 s avant la réponse de Cassim. Le [fichier Blender éditable](al-ras-leader-mixamo.blend) contient l’armature, l’épée et les actions transférées. [Phase de marche](../../src/engine/BalaAmbushApproach.ts) · [Phase de combat](../../src/engine/BalaBattleScene.ts)

## Refaire l’export dans le dossier temporaire

```powershell
$djinnsLeaderPreview = Join-Path ([System.IO.Path]::GetTempPath()) ('djinns-leader-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $djinnsLeaderPreview | Out-Null
blender --background --factory-startup --disable-autoexec --python-exit-code 1 `
  --python scripts/blender/retarget_al_ras_leader_mixamo.py -- `
  --blend "$djinnsLeaderPreview/al-ras-leader-mixamo.blend" `
  --glb "$djinnsLeaderPreview/al-ras-leader-mixamo.glb"
```
