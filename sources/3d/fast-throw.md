# Lancer tendu de la Fiole de Feu

Le [GDD](../../references/docs/GDD.md) prévoit un lancer tendu sur une cible. Le GIF fourni pour la Fiole de Feu sert de référence pour le flacon et les flammes. Le [concept de combat](<../../references/concept-art/Combat - Aptitude In progress.jpeg>) montre le cadrage de l’impact.

Le [script Blender](../../scripts/blender/bake_fast_throw.py) applique la prise locale `Sports/Baseball_Pitcher_mixamo.fbx` du [pack Rokoko](https://www.rokoko.com/resources/download-263-rokoko-motion-capture-assets) aux rigs de [Cassim](cassim-mixamo.blend) et [Mahdi](mahdi-mixamo.blend). Le FBX reste hors du dépôt selon les [conditions Rokoko](https://www.rokoko.com/terms-of-use-update). La plage source va de 451 à 536 à 24 i/s. La symétrie échange les appuis et les bras. La main droite conserve l’arme et la main gauche s’ouvre au lâcher.

Après une réexportation des personnages, relancer cette commande à la racine avec Blender 5.3 et le pack dans le dossier `ROKOKO_ROOT` du [pipeline](../../scripts/blender/djinns_rig_pipeline.py).

```powershell
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/blender/bake_fast_throw.py
```

Le script ajoute la piste NLA `FastThrow` en mémoire et réexporte [Cassim](../../public/models/cassim-mixamo.glb) et [Mahdi](../../public/models/mahdi-mixamo.glb) sans modifier les fichiers Blender de base. Le script est la source éditable du geste.

La courbe `WINDUP` sépare les mains dès la montée du genou. Le coude gauche part en arrière, puis la main monte pendant la foulée. Le test des deux GLB contrôle que le centre du flacon reste au moins 20 cm derrière l’épaule gauche de l’image 10 à la pose du pied droit.

Les [filaments de vitesse](../../src/engine/rendering/VialWake.ts) suivent les dernières positions de la paume puis la courbe du projectile. Les [shaders](../../src/engine/rendering/VialFire.ts) dessinent le verre, le liquide, les reflets et la combustion. La [distorsion thermique](../../src/engine/rendering/DjinnsPostPipeline.ts) suit le vol puis remonte à l’impact.

Les [projections](../../src/engine/rendering/VialSplash.ts) réunissent dans un même maillage instancié les volumes de feu, les gouttes et les dernières flammes. Les gouttes et les [éclats](../../src/engine/rendering/VialFragments.ts) se déplacent dans le monde tandis que les flammes résiduelles suivent le torse animé de la cible. La réduction des mouvements conserve la fiole et un impact plus petit, sans filaments, gouttes projetées, distorsion, débris, éclairage mobile ni mouvement de caméra.

Dans [BalaBattleScene](../../src/engine/BalaBattleScene.ts), les repères à 30 i/s sont comptés depuis zéro. Le pied droit se pose à 26, la fiole quitte la main à 32, l’impact survient à 39 et la garde revient à 55. [FireVial](../../src/engine/FireVial.ts) définit ces temps, la géométrie du flacon, la trajectoire et les effets.
