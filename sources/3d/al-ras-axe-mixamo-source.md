# Sbire à la hache sur la Route de Bala

Le [bake Blender](../../scripts/blender/retarget_al_ras_axe_mixamo.py) prend le sbire de Bala et sa hache comme références. Le [module de skinning](../../scripts/blender/al_ras_mixamo_rig.py) réunit les coordonnées de l’OBJ préparé en pose A, les poids du FBX Mixamo et les UV et matériaux du jeu. Le corps possède 65 os Mixamo et au plus quatre influences normalisées par sommet. La hache reprend son point de prise dans la main droite.

La prise `standing melee attack downward.fbx` du *Pro Melee Axe Pack* remplace `Attack`. Le bake calibre virtuellement les bras entre la référence en T de la prise et la pose A du personnage. Il part de la garde du sbire, y revient en fin de geste, conserve la fermeture des doigts et adapte la trajectoire du fer près du corps. Le clip est livré en 29 intervalles à 30 i/s. La coupe source vise l’impact à l’intervalle 26 sur 68 et le bake place le contact à 13/29 sur le bord du fer. Les douze autres actions de la scène conservent leurs noms et leurs durées après transfert sur le nouveau squelette. En fin de `Defeat`, le bake abaisse le genou arrière et conserve l’appui du pied avant.

Le [GLB du jeu](../../public/models/al-ras-axe-mixamo.glb) expose `AlRasWeapon` et `AttackContact`, utilisés par la [scène de combat](../../src/engine/BalaBattleScene.ts). Le [fichier Blender éditable](al-ras-axe-mixamo.blend) contient la peau, l’arme et les actions transférées.

## Visage et réplique à cheval

Les lèvres utilisent `mouth_talk` et `mouth_round`. Leur bord suit la tête avec l’arcade dentaire `DentalArch`. Les deux replis internes sont distingués par leur profondeur. Pour régénérer uniquement le visage du sbire à partir du fichier éditable actuel, la commande suivante réécrit le `.blend` et le `.glb` du projet.

```powershell
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/blender/update_facial_shapekeys.py -- --axe-only
```

## Refaire l’export dans le dossier temporaire

```powershell
$djinnsAxeTemp = Join-Path ([System.IO.Path]::GetTempPath()) ('djinns-axe-' + [guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath 'sources/3d/mixamo/al-ras-axe/Pro Melee Axe Pack.zip' -DestinationPath $djinnsAxeTemp
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/blender/retarget_al_ras_axe_mixamo.py -- `
  --rig "$djinnsAxeTemp/Al-Ras-Homme-Hache-Mixamo-A-pose.fbx" `
  --obj sources/3d/mixamo-upload/Al-Ras-Homme-Hache-Mixamo-A-pose.obj `
  --attack "$djinnsAxeTemp/standing melee attack downward.fbx" `
  --blend "$djinnsAxeTemp/al-ras-axe-mixamo.blend" --glb "$djinnsAxeTemp/al-ras-axe-mixamo.glb"
```

| Source | SHA-256 |
|---|---|
| Pro Melee Axe Pack.zip | `b4b65022e0c3b7fa754ebacba16974c9c3ca0fc413d2985a456610e626540767` |
| Al-Ras-Homme-Hache-Mixamo-A-pose.fbx | `324afbb55bf038a1c417b03b1a42fdd2b5d1789696b82f918654c77ce8b6be3e` |
| standing melee attack downward.fbx | `9977dc2b94c6a76eb4920b79ce2d90fca328a4c33d056c4b37df31d1d7919ccc` |
| Al-Ras-Homme-Hache-Mixamo-A-pose.obj | `a11886b35d55e955a0dab2d636ee586e4d83dd3341129` |
