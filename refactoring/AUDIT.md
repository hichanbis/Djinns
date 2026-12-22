# Audit Technique & Artistique — Djinns (Vertical Slice Route de Bala)

> **Date de l’audit :** 21 décembre 2026  
> **Périmètre inspecté :** `AGENTS.md`, `references/docs/{GDD,scenario,lore}.md`, 14 skills `.agents/skills/*/SKILL.md`, concept arts & storyboards (`references/concept-art/`), ensemble du code `src/` et scripts `scripts/blender/`, métadonnées binaires des 25 GLB de `public/models/`, suite Vitest (`15 fichiers / 139 tests`), et **exécution réelle du jeu avec captures PNG + vidéos WebM** (Scène 1.1, Combat, Scène 1.2, et showroom individuel des clips).

*(Note de nomenclature : la vertical slice jouable implémente le **Chapitre 1, Actes 2 et 3** — Scène 1.1 « La pause sur la route de Bala », combat tutoriel contre les deux hommes d’Al Ras et Scène 1.2 « La lame empoisonnée » — appelée « Acte 1 chapitres 2 et 3 » en tête du GDD et « Chapitre 1 actes 2 et 3 » au §7.)*

---

## Synthèse exécutive

Malgré 139 tests Vitest verts, l’inspection vidéo et visuelle en jeu révèle un écart majeur avec le niveau JRPG 3D commercial visé (*Shin Megami Tensei V*, *Persona 5*) :
- **Workflow précédent aveugle au mouvement vidéo** : la cécité des anciens skills a favorisé la sur-ingénierie métrique (`balaRigs.test.mjs`, 50 Ko) au détriment de défauts visuels évidents à l’écran.
- **65 % des animations visibles (37 clips sur 57)** sont des poses mathématiques Python à 3–5 clés Euler interpolées en mode `LINEAR` (`rig_cassim_opening.py`, `hero_battle.py`, `rig_mahdi_opening.py`, `rig_al_ras_bala.py`).
- **100 % des personnages et montures n’ont aucun outline** et **perdent leurs normal maps Meshy à l’export**, tandis que les selles de chameaux affichent des **fantômes noirs flottant à ~8 cm au-dessus d’elles**.
- **Collisions et défauts scéniques graves** : chef d’Al Ras traversant un rocher et dégainant le bras amputé dans la paroi ; cimeterre de Cassim traversant sa propre tête ; Mahdi plié à 90° la tête dans les genoux ; lévitation verticale à la montée en selle ; manteau de Cassim explosé en triangles noirs sur le dromadaire.

**Acquis solides à conserver :**
- Les maillages et textures de base Meshy des personnages principaux (`Cassim`, `Mahdi`, `Chef Al Ras`, `Sbire`, ainsi que `Lina` et `Karb` pour plus tard) sont fidèles aux concepts et n’ont pas besoin d’être reconstruits.
- Le cœur logique pur du combat (`src/core/battle/timeline.ts`, `ambush.ts`) est propre et déterministe.
- Une riche bibliothèque locale de mocap commerciale/CC0 est déjà disponible sur le poste (160 FBX Mixamo + 263 FBX Rokoko dont variantes `*_mixamo.fbx` + extraits Quaternius CC0).

---

## 1. Rendu, shaders, matériaux et éclairage

### Symptômes observés en jeu
- **Aucun outline sur les `SkinnedMesh`** (Cassim, Mahdi, Al Ras, dromadaires), alors que les armes statiques ont un contour épais décalé à la pointe et que les selles/licols de chameaux projettent des silhouettes noires flottantes 5 à 8 cm au-dessus d’eux.
- **Surfaces lisses/plastiques** : perte des plis, coutures et gravures sculptés ; terminateurs d’ombre en escalier polygonal sur le visage de Cassim en gros plan ; cuirs sombres écrasés en noir pur.
- **Matériaux hétérogènes** : personnages en `MeshToonMaterial` 3 bandes, mais `bala-road.glb`, arbre, bourse, longes et remparts en `MeshStandardMaterial` PBR non-toon et `BalaVistaTerrain` en `MeshBasicMaterial` non éclairé.
- **Palette monochrome beige-sur-beige** (ciel `0xe5c099`, brouillard `0xdfb88e`, sable `0xe0bc93`, rochers `0xcc9565`), loin du ciel bleu azur/ceruléen et des contrastes chaud/froid des storyboards approuvés.
- **Zéro rim lighting, zéro contact shadows / AO, zéro bloom sélectif, zéro post-processing**.

### Causes racines
1. `scripts/blender/opening_export.py` (lignes 17–20) déconnecte explicitement `Normal`, `Metallic` et `Roughness` avant l’export glTF, détruisant les normal maps présentes dans les GLB Meshy originaux.
2. `src/engine/modelLoader.ts` (lignes 47–49) exclut tous les `THREE.SkinnedMesh` de `addInkOutline`.
3. `src/engine/celShader.ts` (lignes 34–42) crée les outlines par `outline.scale.setScalar(1.035)` autour du pivot `(0,0,0)` : sur un arçon de selle à `z = 2,24 m`, cela déplace la coque noire de `+7,8 cm`.
4. `celShader.ts` utilise une `DataTexture` 3×1 `[75, 165, 255]` en `NearestFilter` sans lissage dérivé (`fwidth`), ni plancher chromatique d’ombre, ni adoucissement des normales faciales.
5. `modelLoader.ts::loadEnvironment` ne convertit aucun matériau de décor vers le cel-shading.
6. `DesertScene.ts` rend directement via `renderer.render(scene, camera)` sans `EffectComposer`.

---

## 2. Animations, rigs et squelettes (Priorité absolue)

### Symptômes observés en vidéo (`video-1` à `video-4`)
- **Raideur mécanique sur les 37 clips procéduraux** : `Idle` statue (`0,7°` de balancement thoracique, doigts ouverts figés), `BattleAdvance` incliné à `18°` fixe, `BattleRetreat` en marche arrière glissée sur 3 m, `Dodge` qui penche le buste de `-22°` en arrière sans bouger les pieds, `Hit` / `Item` / `Cover` / `Talk` anguleux en `LINEAR`.
- **Poids et inertie écrasés sur les prises Mixamo** : hache lourde du sbire compressée de 68 à 29 frames (`0,96 s`) et ramenée de force vers la garde figée ; `BattleIdle` de Mahdi dilué à 40 % Mixamo / 60 % procédural ; `PilotRun` de Cassim trop étroit et mécanique vue de face avec micro-saccades verticales du bassin.
- **Explosions de skinning & rigging** :
  - `Coat.L` / `Coat.R` de Cassim s’étirent en grands triangles noirs sur la selle (`Scène 1.2`) et en fente (`RokokoCalame`).
  - Torsion « papier de bonbon » aux poignets au-delà de 55° (absence d’os `ForeArmTwist`).
  - Pattes des dromadaires tordues en origami par `CrouchingDromedary.ts`.
  - Poses de repos incohérentes : Cassim en T-pose (67 os), Mahdi / Chef / Sbire en 3 A-poses différentes (65 os), `Lina.glb` non riggée à échelle `1,0 m`, `Karb.glb` non riggé.
  - **Arme de Mahdi non conforme** : `dagger.glb` mis à l’échelle `0,63 m` (gros couteau Bowie occidental) au lieu du **cimeterre court courbe arabe** des concept arts et du GDD §2.6.2.
  - **Visages totalement figés** : sourire permanent de Mahdi durant l’embuscade et l’empoisonnement.

### Causes racines
1. 37/57 clips générés par formules Python + `key.interpolation = "LINEAR"`.
2. `calibrated_rest()` (`retarget_al_ras_axe_mixamo.py`) aligne seulement l’axe longitudinal `Y` sans calibrer le roulis (`roll`/twist) ni les clavicules.
3. `ground_pose()` (`retarget_cassim_mixamo.py`) décale `Hips.location.z` image par image selon `min(vertex.z)` non filtré temporellement.
4. `RunFit` (`locomotion_run_fit.py`) impose un pôle de genou purement sagittal `self.forward` et un couloir rigide de chevilles.
5. Poids de manteau de Cassim hybrides (boîte géométrique plaquée sur skin Mixamo) sur 2 os rigides sans séparation avant/arrière.

---

## 3. Système d’animation Three.js

- **4 pilotes incompatibles** : `DesertScene.playMotion` (fondu ultra-sec ~50 ms, zéro Start/Stop/TurnInPlace), `BalaBattleScene.updateTraversal` (scrubbing manuel `paused = true` indexé sur courbe sinusoïdale), `BalaWoundActing.sample` (stop-motion `timeScale = 0` + pliage d’un seul os `mixamorigSpine` à `1,58 rad` + `plantWalk` en 7 pas robotiques), et `BalaOpeningScene.adapt` (`SkeletonUtils.retargetClip` au runtime).
- **3 solveurs IK 2-os analytiques dupliqués** (`BalaCinematicActing.ts`, `BalaGroundContact.ts`, `BalaWoundJourney.ts`) détournés pour fabriquer des chorégraphies complètes en TypeScript à coups d’offsets codés en dur (causant la lévitation en selle, l’avant-bras vibrant à 19 rad/s, le cimeterre dans le crâne et les mains qui s’interpénètrent).

---

## 4. Environnements et assets 3D

- `scripts/blender/build_bala_road.py` produit `bala-road.glb` avec **0 image / 0 normal map** (couleurs de sommets uniquement, sol lisse, rochers en anneaux polaires empilés, clonés 5 fois à l’exécution par `BalaCinematicProps.ts::placeSandstone`).
- Un seul arbre procédural, aucun buisson/herbe sèche, aucun détail narratif (borne, traces caravanières, paquetages sur les dromadaires), skyline de Bala en primitives géométriques beiges.
- **`public/models/` encombré : 25 GLB pour 178,16 Mo** (tous copiés dans `dist/models/` !), alors que seuls **6 GLB (32,60 Mo)** sont chargés :
  - Doublon binaire exact : `ifrit.glb` == `Karb.glb` (SHA-256 `D234E1D75B70D021`, 10,78 Mo × 2).
  - Bruts Meshy non riggés présents dans `public/models/` (`cassim.glb`, `mahdi.glb`, `al-ras-man1/2.glb`, `Lina.glb`, `Karb.glb`, `Calame.glb` 81 718 tris / 11,17 Mo, `Cassim-sword.glb` 61 234 tris / 11,45 Mo).
  - Exports obsolètes (`*-opening.glb`, `*-retargeted.glb`, `*-bala.glb`).
  - Zéro compression `meshopt` / Draco.

---

## 5. Mise en scène, caméras et cinématiques

- **Traversées de rochers** : le chef d’Al Ras marche de `(2.03, -13.45)` à `(2.26, -11.76)` à travers le rocher `placeSandstone` centré en `(3.8, -12.5)` de `3,7 × 3,2 × 3,6 m`, puis retraverse le roc lors de sa fuite en Scène 1.2.
- **Téléportation selle → sol** à `4.49 s` dans `arrival` ; longes rigides en X devant tout le cadre.
- **Plaie illisible** en Scène 1.2 (`entaille`) : cadre un torse sans tête où `BattleWound` est caché en ombre.
- **Combat non conforme au GDD §2.2.5** : `BalaBattleCamera.ts` reste en plan oblique lointain (`angle = -0.60`, `distance = 5.7 m`) au lieu de se placer **derrière l’épaule du combattant actif** (`Combat - Commandes.jpeg`) ; le sbire inactif bouche 40 % de l’image pendant l’attaque de Mahdi ; les ennemis K.O. restent accroupis debout au milieu de l’arène.

---

## 6. Architecture, parcours jouables et performances

- **Exploration libre déconnectée** depuis `6ffe14f` (`locomotion.ts` et `TouchMovement.tsx` orphelins, aucun accès direct de test sur `TitleScreen.tsx`, aucun menu de gestion en jeu).
- **Non-scalabilité** : > 2 800 lignes de chorégraphie impérative pour 2 cinématiques ; besoin d’un `CinematicDirector` déclaratif + `CharacterAnimator` réutilisable pour les chapitres 2–3.
- **Poids réseau initial** : 32,6 Mo de GLB non compressés pour la seule scène d’ouverture.

---

## 7. Outils et ressources locales vérifiés

- **Node.js `v26.15.1`**, **Blender `5.3`** (`C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`), **Chrome & Edge** avec WebGL D3D11 + `playwright-core 1.66.1`.
- **Capture vidéo WebM native opérationnelle sans `ffmpeg`** via Chrome `canvas.captureStream(30)` + `MediaRecorder` (`video/webm;codecs=vp9`).
- **Bibliothèque Mixamo locale** (`sources/3d/mixamo/` : **160 FBX** dans 6 packs + `Download-Mixamo.mjs` + `C:\Users\hichem.hocine\Downloads\Cassim-Mixamo-T-pose.fbx`).
- **Bibliothèque Rokoko locale** (`C:\Users\hichem.hocine\Downloads\Rokoko_Free_Mocap_FBX_263\Rokoko Studio (Mocap)\` : **263 FBX** licence commerciale autorisée, incluant les variantes `*_mixamo.fbx` pour idles, combat, dialogues `TalkingHead_Intv_mixamo.fbx`, `Shrugging_mixamo.fbx`, douleur `StomacheIssue_mixamo.fbx`, secours `RescuingDeadFriend_mixamo.fbx`, guet `WatchOverCity_mixamo.fbx`, magie `WandSpells_mixamo.fbx`).
- **Quaternius UAL 1 & 2** (CC0 1.0) et **dromadaire Grab3D** (CC0 1.0).
- **Three.js `0.174.0`** inclut déjà `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `ShaderPass`, `GTAOPass`, `SMAAPass`, `OutputPass`.

---

## 8. Audit des skills `.agents/skills/`

- Au moment de cet audit, `djinns-animation-retargeting/SKILL.md` demandait de confier la revue continue à un outil ou à une personne lorsque l’agent recevait uniquement des images fixes. La [procédure actuelle](../.agents/skills/djinns-qa-playtesting/SKILL.md#revue-du-mouvement-continu) définit les deux voies de revue selon les capacités disponibles.
- Absence d’outil de capture vidéo multi-angles et de comparaison concept art dans les procédures.
- `djinns-blender-threejs/SKILL.md` ne formalise pas le cel-shading moderne (préservation des normal maps, outlines skinnés par normales lissées, normales faciales adoucies).
- `djinns-game-design/SKILL.md` (lignes 13–17) conserve une procédure manuelle obsolète de synchronisation Google Drive contredite par `AGENTS.md §2.1`.
