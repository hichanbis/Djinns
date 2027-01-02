# Bibliothèque Ajian Motion de Djinns

[Ajian Motion](https://github.com/Ajian-Motion/ajian-motion) (version 6.5, licence **MIT** pour le moteur, les 500 animations pré-calculées BVH/JSON et les pistes générées) complète les bibliothèques locales Mixamo (`sources/3d/mixamo/`) et Rokoko (`ROKOKO_ROOT`).

Elle couvre particulièrement bien :
- **500 animations prêtes à l’emploi** (BVH 51 os à 60 i/s + JSON), dont **180 actions de vie PNJ** (marché, boutique, maison, jardin, atelier, lecture, gestes du quotidien),
- **locomotion et parcours complets** (escaliers, pentes, franchissements, demi-tours, changements d’allure, ouverture de portes, équilibre, assise/lever),
- **génération procédurale hors ligne** via `motion.py` (marche/course/sprint courbes, trajets multi-allures, gestes minutés, variations de graine/tempo).

## Emplacement et organisation

Pour éviter d’alourdir le dépôt Git (~670 Mo pour la bibliothèque complète), le clone local vit dans `%LOCALAPPDATA%\Djinns\AjianMotion` (surchargeable via la variable d’environnement `AJIAN_MOTION_ROOT`), sur le même modèle que le cache Mixamo (`%LOCALAPPDATA%\Djinns\Mixamo`) et la bibliothèque locale Rokoko.

Ce dossier `sources/3d/ajian-motion/` ne reçoit que les pistes `.bvh` (licence MIT) explicitement figées pour un personnage du jeu si nécessaire. **Ne jamais ajouter** les fichiers de personnage `Ajian-AC02.ajian` ou `Start.html` du Full Kit (soumis à une licence personnage non commerciale distincte).

## Synchroniser, chercher et générer

```powershell
# Cloner ou mettre à jour Ajian Motion dans %LOCALAPPDATA%\Djinns\AjianMotion + installer .venv (numpy, scipy)
npm.cmd run ajian:sync

# Chercher dans les 500 animations locales (sans Python requis)
npm.cmd run ajian:find -- door
npm.cmd run ajian:find -- --npc market
npm.cmd run ajian:find -- --featured

# Générer une variation procédurale en BVH via motion.py (.venv isolé)
npm.cmd run ajian:generate -- --example walk --speed 1.2 --seconds 3 --out sources/3d/ajian-motion/walk-custom.bvh
npm.cmd run ajian:generate -- --preset shop/WrapGift --set tempo=1.1 --out sources/3d/ajian-motion/wrap-gift.bvh

# Copier et vérifier (SHA-256) un preset du catalogue dans sources/3d/ajian-motion/
node scripts/project/Sync-AjianMotion.mjs --copy door/Palm
```

## Réutiliser dans Blender 5.3

Le [pipeline de rig Djinns](../../../scripts/blender/djinns_rig_pipeline.py) charge directement les presets Ajian Motion et les fichiers `.bvh` générés via `load_ajian_take(...)` ou le chargeur unifié `load_mocap_take(...)` :

```python
from djinns_rig_pipeline import (
    bake_poses_to_nla,
    find_sole_vertices,
    load_mocap_take,
    stabilize_pelvis_and_feet,
)

# Par identifiant de preset (résolu dans sources/3d/ajian-motion/ puis %LOCALAPPDATA%/Djinns/AjianMotion/Motions/BVH/)
samples = load_mocap_take("door/Palm", rig, fps=30, in_place=True, unyaw=True)

# Ou depuis un fichier .bvh généré
samples = load_mocap_take("sources/3d/ajian-motion/walk-custom.bvh", rig, fps=30, in_place=True, close_seam=True)

# Stabilisation bassin/appuis + bake NLA Slotted Actions Blender 5.3 (avec ForeArmTwist et manteau 4-os)
stabilized = stabilize_pelvis_and_feet(rig, body, samples, find_sole_vertices(body, rig))
bake_poses_to_nla(rig, "OpenDoor", stabilized, is_cassim=True)
```

Le chargeur gère automatiquement :
- la conversion du repère main gauche Ajian (`+X` droite acteur, `+Y` haut, `+Z` avant, en cm) vers le repère main droite Blender des rigs Mixamo (`+X` gauche, `-Y` avant, `+Z` haut, en m),
- le mapping des 51 os Ajian vers `mixamorig:*` (y compris les 30 phalanges et l’interpolation `Spine1` entre `spine` et `chest`),
- la calibration 3-axes (clavicules, bras/avant-bras, repère palmaire, jambes/pieds) et la mise à l’échelle du bassin depuis la hauteur de repos Ajian (`0,91 m`).

## Licence et attribution

Moteur, exemples et pistes BVH/JSON autonomes d’Ajian Motion : **MIT License**, Copyright (c) 2026 Ajian Motion contributors ([dépôt officiel](https://github.com/Ajian-Motion/ajian-motion)). Les assets du personnage Ajian AC02 ne sont ni inclus ni redistribués dans Djinns.
