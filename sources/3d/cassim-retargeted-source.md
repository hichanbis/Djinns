# Animations retargetées de Cassim

Le travail part de `cassim-opening.blend` et conserve son armature, ses poids et ses dix-huit actions. Les clips Quaternius sont sous [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Rokoko autorise l’usage de sa capture dans un jeu commercial. Le FBX donneur reste dans le dossier source local. [Pack Rokoko](https://www.rokoko.com/resources/download-263-rokoko-motion-capture-assets) · [Conditions Rokoko](https://www.rokoko.com/terms-of-use-update)

| Animation | Clip dans le GLB | Source |
|---|---|---|
| Marche | `PilotWalk` | `Walk_Loop`, [Universal Animation Library v3 Standard](https://quaternius.itch.io/universal-animation-library) |
| Course | `PilotRun` | `Sprint_Loop`, [Universal Animation Library v3 Standard](https://quaternius.itch.io/universal-animation-library) |
| Frappe du calame | `RokokoCalame` | `Sword_Generic_ue.fbx` dans `Rokoko Studio (Mocap)/RokokoTVContest_MocapAssets/COMBAT/UNREAL ENGINE`, isolé de 11,533 s à 12,600 s puis retargeté sur la main gauche |
| Coupe au cimeterre conservée dans l’asset | `PilotSwordAttack` | `Sword_Regular_A` suivi de `Sword_Regular_A_Rec`, [Universal Animation Library 2 v2.2 Standard](https://quaternius.itch.io/universal-animation-library-2) |

Les scripts vérifient les empreintes des fichiers donneurs. Ils retirent la trajectoire horizontale, transfèrent les poses à 30 images/s et recalculent les appuis sur Cassim. Three.js pilote le déplacement et adapte la cadence aux vitesses nominales de 0,85 m/s en marche et de 4,1 m/s en course. Les contacts alternent aux phases 0 et 0,5. L’impact de la Frappe du calame se produit à 19/31 du clip et utilise `RokokoCalameContact`. Le jogging Rokoko a été comparé au sprint sur Cassim à 4,1 m/s. Le sprint Quaternius a été retenu pour sa silhouette de course vers l’avant et ses bras plus symétriques.

Depuis la racine du dépôt, indiquer les chemins des GLB avec Root Motion et du FBX. Le premier bake produit une copie intermédiaire dans le dossier temporaire. Le second écrit les deux sorties utilisées par le projet.

```powershell
$djinnsScratch = Join-Path ([System.IO.Path]::GetTempPath()) 'djinns-cassim-retarget'
New-Item -ItemType Directory -Force -Path $djinnsScratch | Out-Null
blender --background --factory-startup --python-exit-code 1 --python scripts/blender/retarget_cassim_pilot.py -- UAL1_Standard_RM.glb --sword-source UAL2_Standard_RM.glb --blend "$djinnsScratch/cassim-quaternius.blend" --glb "$djinnsScratch/cassim-quaternius.glb"
blender --background --factory-startup --python-exit-code 1 --python scripts/blender/retarget_cassim_calame.py -- Sword_Generic_ue.fbx --input "$djinnsScratch/cassim-quaternius.blend" --blend sources/3d/cassim-retargeted.blend --glb public/models/cassim-retargeted.glb
blender --background --python-exit-code 1 --python scripts/blender/verify_retarget_pilot.py
```

Le contrôle réimporte le GLB, compare le rig et les actions au modèle d’origine, mesure les semelles et vérifie le passage de la lame pendant la frappe. Le chargement normal associe ces trois clips à Cassim sur la Route de Bala. [Chargement et locomotion](../../src/engine/DesertScene.ts) · [Contact de combat](../../src/engine/BalaBattleScene.ts)
