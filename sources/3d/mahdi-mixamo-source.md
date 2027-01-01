# Mahdi Mixamo sur la Route de Bala

Le [bake Blender](../../scripts/blender/retarget_mahdi_mixamo.py) prend les 65 os et les poids du [FBX Mixamo de Mahdi](mixamo/mahdi/Standing%20Idle%20To%20Fight%20Idle%20%281%29.fbx), ses UV et textures de `mahdi-opening.blend` et la pose A de `Mahdi-Mixamo-A-pose.obj`. Il recalcule les poids de la plaie sur le tissu animé et reprend les lunettes, les yeux et la dague. La prise de combat armée vient des packs Lite Sword and Shield et Pro Melee Axe.

| Actions | Prise donneuse | Adaptation |
| --- | --- | --- |
| `FastThrow` | [Lancer Rokoko](fast-throw.md) | Fiole de Feu en main gauche, avec aura pour Objet amplifié. |
| `BattleIdle` | `sword and shield idle.fbx` | Mouvement du buste et de la garde intégré à la posture de Mahdi. |
| `Guard`, `Brace` | `sword and shield block idle.fbx` | Amplitude adaptée à la dague et à la main libre. |
| `Block` | `sword and shield block.fbx` | Mouvement du buste et de la main armée, avec retour en garde. |
| `Attack` | `sword and shield attack (4).fbx` | Coupe main droite adaptée à la portée de la dague. `AttackContact` repère le contact de lame à 14 intervalles sur 29. |
| `Hit` | `standing react large gut.fbx` | Réaction superposée à la posture du jeu. |

Les autres clips sont transférés depuis le modèle de Bala d’origine. Les déplacements de combat conservent leurs appuis et leurs durées pour les avances et les reculs pilotés par le moteur. `Wound` et `Poisoned` conservent le geste de la main au flanc. Le modèle garde les 16 noms d’animations de la Route de Bala.

## Refaire l’export

Depuis la racine du dépôt, avec Blender 5.3. Les prises donneuses sont extraites automatiquement dans le dossier Temp du processus.

```powershell
blender --background --factory-startup --disable-autoexec --python-exit-code 1 `
  --python scripts/blender/retarget_mahdi_mixamo.py -- `
  --blend sources/3d/mahdi-mixamo.blend --glb public/models/mahdi-mixamo.glb
```

[Fichier Blender de Mahdi](mahdi-mixamo.blend) · [GLB du jeu](../../public/models/mahdi-mixamo.glb) · [Sources Mixamo](mixamo/README.md)
