# Cassim Mixamo sur la Route de Bala

Le [bake Blender](../../scripts/blender/retarget_cassim_mixamo.py) prend le Cassim retargeté comme référence. Le [module de rigging](../../scripts/blender/cassim_mixamo_rig.py) transfère les poids du FBX Mixamo sur le maillage texturé dans la pose utilisée pour l’envoi. Les 65 os Mixamo couvrent le corps, les doigts et les avant-pieds. Deux os supplémentaires pilotent les pans du manteau. Le skin contient quatre influences par sommet au maximum.

| Action en jeu | Clip GLB | Prise donneuse | Adaptation |
|---|---|---|---|
| Fiole de Feu | `FastThrow` | [Lancer Rokoko](fast-throw.md) | Lancer de la main gauche, calame masqué pendant le geste. |
| Marche | `PilotWalk` | Action Adventure Pack, `Walking` | 31 intervalles à 30 i/s. Vitesse nominale de 1,518 m/s. Contacts à 0 et 15/31. Appui et dégagement de la semelle au retour du pied. |
| Course | `PilotRun` | Action Adventure Pack, `Running` | 21 intervalles à 30 i/s. Vitesse nominale de 4,038 m/s. Contacts à 0 et 10/21. Trajectoires des genoux et des chevilles reprises sur le cycle complet. |
| Cimeterre | `PilotSwordAttack` | Lite Sword and Shield Pack, `Sword And Shield Attack 4` | Coupe main droite avec retour en garde. Bras gauche adapté au calame. Impact à 11/29 sur le marqueur `PilotSwordAttackContact`. |
| Frappe du calame | `RokokoCalame` | [Prise Rokoko déjà adaptée](cassim-retargeted-source.md) | Transférée au nouveau squelette. Impact à 19/31. |

La marche et la course proviennent de boucles du même pack. La trajectoire horizontale du donneur est retirée au bake afin que Three.js pilote le déplacement. La coupe retenue privilégie la main droite et revient vers sa garde, avec un déplacement du bassin plus court que les autres attaques à l’épée comparées. Les autres actions de la scène restent disponibles sous leurs noms d’origine, après transfert des poses sur Mixamo.

Le bake ajuste l’orientation des semelles autour des appuis de marche. Pour la course, le solveur réutilisable reprend l’écartement de l’ancienne foulée de Cassim et oriente la flexion des genoux vers l’avant pendant l’appui et le retour. Le trajet avant-arrière, la cadence et le déroulé du pied partent de la prise Mixamo. Dans le GLB v4, la distance latérale entre chevilles reste entre 16,3 et 17,0 cm sur la boucle, contre 25,4 à 30,5 cm en v3. Le contrôle Blender et les tests Three.js évaluent la largeur des jambes et l’orientation des semelles sur le cycle complet. [Profil de locomotion](cassim-locomotion-qa.json)

## Contrôler et refaire l’export

Le bake vérifie les appuis avant d’écrire le `.blend` et le GLB. Il utilise par défaut le [profil de locomotion de Cassim](cassim-locomotion-qa.json). Le [contrôle de locomotion](controle-locomotion-mixamo.md) permet aussi de vérifier la T-pose et de réimporter le GLB candidat.

Les prises donneuses sont dans les [packs archivés](mixamo/README.md). Cette commande les extrait et reconstruit les fichiers dans un dossier temporaire à partir du FBX de Cassim en T-pose. Vérifie le GLB candidat avant de le mettre en jeu.

```powershell
$djinnsScratch = Join-Path ([System.IO.Path]::GetTempPath()) ('djinns-cassim-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $djinnsScratch | Out-Null
$djinnsAdventure = Join-Path $djinnsScratch 'action-adventure'
$djinnsSword = Join-Path $djinnsScratch 'lite-sword-and-shield'
Expand-Archive -LiteralPath 'sources/3d/mixamo/cassim/Action Adventure Pack.zip' -DestinationPath $djinnsAdventure
Expand-Archive -LiteralPath 'sources/3d/mixamo/cassim/Lite Sword and Shield Pack.zip' -DestinationPath $djinnsSword
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/blender/retarget_cassim_mixamo.py -- `
  --rig "$env:USERPROFILE/Downloads/Cassim-Mixamo-T-pose.fbx" `
  --walk "$djinnsAdventure/walking.fbx" `
  --run "$djinnsAdventure/running.fbx" `
  --sword "$djinnsSword/sword and shield attack (4).fbx" `
  --blend "$djinnsScratch/cassim-mixamo.blend" --glb "$djinnsScratch/cassim-mixamo.glb"
```

| FBX | SHA-256 |
|---|---|
| Rig Cassim en T-pose | `5f6b0bcd3d7dfb575ec2d6c3b42ebbf93f63d500f19990897d94e616c4bff2da` |
| Walking | `2adc62b64ea6ebd6170460f215502f81b9e8e149cfb29782550d4ed9b6eee3cd` |
| Running | `4873a9334ee2da80a1d86bd3f8884110dfbcd04d95f8dbcdfe98dd691c95154b` |
| Sword And Shield Attack 4 | `f12a83909b8145d46ec22141eba40fd89c1ae10f70ddf3fafb190cd4e3980bf4` |

Le chargement de la Route de Bala utilise [cassim-mixamo.glb](../../public/models/cassim-mixamo.glb). Le [fichier Blender éditable](cassim-mixamo.blend) contient l’armature, le costume, les accessoires et les actions transférées. [Locomotion et associations de clips](../../src/engine/DesertScene.ts) · [Contacts de combat](../../src/engine/BalaBattleScene.ts)
