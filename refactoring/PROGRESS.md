# Journal d’Avancement — Refonte Visuelle & Animation de Djinns

> **Phase en cours :** `Phase 3 (PRIORITÉ #1A) — Rigs Standardisés, Morphs Faciaux & Bakes Animations Blender`  
> **Dernière étape achevée :** **Phase 2 complète (`2.1` à `2.5`)** — Cimeterre court courbe de Mahdi (`sources/3d/mahdi-scimitar.glb`, 42 cm) + décimation propre avec normal maps de `Calame` (2 600 tris) et `Cassim-sword` (3 000 tris), dromadaire v2 (palette cel-friendly, paquetages caravaniers plaqués BVH, clips `CrouchDown`/`CrouchIdle`/`StandUp` cuits dans Blender 5.3 + `CrouchingDromedary.ts` piloté par clip), décor Route de Bala v3 (`bala-road.glb` 120 m 3 zones avec textures packées `1024×1024` + normal maps, borne de Bala, piquet caravanier, arche amont, `desertColliders.ts` à 0 collision), ciel azur → or, éclairage contrasté, `BalaVistaTerrain.ts` & `BalaSkyline.ts` cel-shadés, et validation multimodale PNG + WebM.  
> **Prochaine étape exacte à exécuter :** **Phase 3.1** (`scripts/blender/opening_export.py` préservant `Normal`/`Metallic`/`Roughness` 1024 px + `scripts/blender/djinns_rig_pipeline.py` avec `ForeArmTwist.L/R`, manteau 4-os `CoatFront/Back.L/R`, shape keys faciaux, calibration 3-axes et Foot-Lock IK), puis **3.2** (`bake_cassim.py`), **3.3** (`bake_mahdi.py`), **3.4** (`bake_al_ras_leader.py` / `bake_al_ras_axe.py`) et **3.5** (revue vidéo showroom Phase 3).

---

## Tableau de bord global

| Phase | Intitulé | Statut | Progression |
|---|---|---|---|
| **Préambule** | Audit technique/visuel/vidéo + Plan validé + Dossier `refactoring/` | Terminé | `100 %` |
| **Phase 0** | Hygiène assets, Inspecteur Multimodal (`Inspect-Visuals.mjs`) & Skills | Terminé | `100 %` |
| **Phase 1** | Rendu Cel-Shading moderne (`DjinnsCelMaterial`, `SkinnedOutline`, `DjinnsPostPipeline`) | Terminé | `100 %` |
| **Phase 2** | Environnement Route de Bala v3, Cimeterre Mahdi, Dromadaire (`CrouchDown`) & Ciel/Horizon | Terminé | `100 %` |
| **Phase 3** | **PRIORITÉ #1A** — Rigs standardisés, Twist/Manteau 4-os, Morphs faciaux & Bakes Animations Blender | À faire | `0 %` |
| **Phase 4** | **PRIORITÉ #1B** — Moteur d’animation Three.js (`CharacterAnimator`, `FootPlacementIK`, `LookAtController`) | À faire | `0 %` |
| **Phase 5** | Marche jouable, Menus de gestion (`PauseMenu`), Caméra Combat GDD & Refonte Scènes 1.1 / 1.2 | À faire | `0 %` |
| **Clôture** | Suite complète Vitest, Build de production & Revue vidéo multimodale finale | À faire | `0 %` |

---

## Checklist détaillée par phase

### Phase 0 — Hygiène des assets, Inspecteur Multimodal & Skills
- [x] **0.1** Déplacer les 13 GLB Meshy bruts vers `sources/3d/meshy-originals/` et les 6 GLB obsolètes/doublons (`ifrit.glb`, `*-opening.glb`, `*-retargeted.glb`, `*-bala.glb`) vers `sources/3d/archives/` ; vérifier que `public/models/` ne contient plus que les 6 GLB actifs ; mettre à jour les chemins dans les scripts Blender.
- [x] **0.2** Créer `scripts/project/Inspect-Visuals.mjs` (`--mode showroom` et `--mode playthrough`, capture PNG + WebM 30 fps via Chrome `MediaRecorder` sans `ffmpeg`, logs console & contrôle anti-collision rochers).
- [x] **0.3** Mettre à jour les skills `.agents/skills/*/SKILL.md` (`djinns-animation-retargeting`, `djinns-rigging-animation`, `djinns-rigging-skinning`, `djinns-blender-threejs`, `djinns-environment-creation`, `djinns-qa-playtesting`, `djinns-gameplay`, `djinns-menu-ui`, `djinns-game-design`).
- [x] **0.4** Vérification Phase 0 (`Inspect-Visuals.mjs --mode showroom` fonctionnel + `PROGRESS.md` mis à jour).

### Phase 1 — Rendu Cel-Shading Moderne & Post-Processing
- [x] **1.1** Créer `src/engine/rendering/DjinnsCelMaterial.ts` (3 paliers anti-aliasés `fwidth`, ombre chromatique avec plancher de luminance, adoucissement normales faciales, rim light Fresnel directionnel, spéculaire toon).
- [x] **1.2** Créer `src/engine/rendering/SkinnedOutline.ts` (`computeSmoothNormals` → `aSmoothNormal`, coque `SkinnedMesh` liée au même `skeleton` extrudée en vertex shader compensé écran, zéro `scale()` uniforme).
- [x] **1.3** Créer `src/engine/rendering/DjinnsPostPipeline.ts` (`EffectComposer`, passe Depth/Normal Crease Outlines décor + Contact AO, `UnrealBloomPass` sélectif HDR, color grading chaud, mode mobile `compactRendering`).
- [x] **1.4** Intégrer dans `src/engine/modelLoader.ts`, `src/engine/celShader.ts` et `src/engine/DesertScene.ts` ; ajouter `src/engine/rendering/rendering.test.ts`.
- [x] **1.5** Contrôle visuel Phase 1 : capture showroom + jeu via `Inspect-Visuals.mjs` et inspection `read_file` (vérifier disparition des fantômes noirs des selles, apparition des outlines sur personnages, absence de double pointe sur les armes).

### Phase 2 — Environnement Route de Bala v3, Armes & Dromadaire
- [x] **2.1** Créer `scripts/blender/build_mahdi_scimitar.py` (`sources/3d/mahdi-scimitar.glb` ~42 cm courbe) + décimation propre avec normal maps de `Calame` (~2,6k tris) et `Cassim-sword` (~3k tris).
- [x] **2.2** Mettre à jour `scripts/blender/build_bala_camel.py` → `public/models/bala-camel.glb` (couleurs cuir/laine cel-friendly, paquetages caravaniers, clips `CrouchDown` / `CrouchIdle` / `StandUp` cuits dans Blender).
- [x] **2.3** Refondre `scripts/blender/build_bala_road.py` → `public/models/bala-road.glb` + manifeste `src/core/exploration/desertColliders.ts` (piste 120 m en 3 zones, textures `1024×1024` sable/piste/grès + normal maps, alcôve rocheuse, végétation aride, borne de Bala, couloir d’embuscade garanti hors collision).
- [x] **2.4** Mettre à jour ciel azur/or, éclairage contrasté, `BalaVistaTerrain.ts` et `BalaSkyline.ts`.
- [x] **2.5** Contrôle visuel Phase 2 : capture décor + dromadaire + cimeterre Mahdi et inspection `read_file`.

### Phase 3 (PRIORITÉ #1A) — Rigs Standardisés, Morphs Faciaux & Bakes Animations Blender
- [ ] **3.1** Mettre à jour `scripts/blender/opening_export.py` (conserver `Normal`, `Metallic`, `Roughness`, cap 1024px) et créer `scripts/blender/djinns_rig_pipeline.py` (re-liaison textures Meshy, `ForeArmTwist.L/R`, manteau 4-os `CoatFront/Back.L/R` sur Cassim, shape keys faciaux `blink`/`mouth_talk`/`expr_serious`/`expr_pain`/`expr_smile`, calibration 3-axes T/A-pose, lissage bassin + Foot-Lock IK).
- [ ] **3.2** Créer et exécuter `scripts/blender/bake_cassim.py` → `public/models/cassim-mixamo.glb` (catalogue complet locomotion, transitions, dialogues Rokoko, combat avec `LeapBack`/`Dodge`/`FocusLoop`, monte/soutien/protection).
- [ ] **3.3** Créer et exécuter `scripts/blender/bake_mahdi.py` → `public/models/mahdi-mixamo.glb` (cimeterre court courbe, `BattleWound` lisible, expressions faciales, catalogue complet locomotion/dialogues/combat/blessure/monte).
- [ ] **3.4** Créer et exécuter `scripts/blender/bake_al_ras_leader.py` et `scripts/blender/bake_al_ras_axe.py` → `public/models/al-ras-leader-mixamo.glb` & `al-ras-axe-mixamo.glb` (100 % mocap dynamique, hache lourde 42 frames, `DrawGreatSword` lissé, fuite & monte).
- [ ] **3.5** **Revue vidéo multimodale Phase 3** (`Inspect-Visuals.mjs --mode showroom`, inspection `.webm` via `read_file`) : valider fluidité, poids, appuis, zéro explosion de manteau, morphs faciaux ; corriger tout défaut avant Phase 4.

### Phase 4 (PRIORITÉ #1B) — Moteur d’Animation Three.js
- [ ] **4.1** Créer `src/engine/animation/CharacterAnimator.ts` (machine à états, crossfades S-curve, sync `Walk↔Run`, `TurnLeft90/TurnRight90`, banking, blink/lip-sync/expressions faciales, hit-stop, événements de phase).
- [ ] **4.2** Créer `src/engine/animation/FootPlacementIK.ts` & `src/engine/animation/LookAtController.ts`.
- [ ] **4.3** Ajouter `src/engine/animation/CharacterAnimator.test.ts` et vérifier `npm.cmd test`.

### Phase 5 — Marche Jouable, Menus de Gestion, Combat GDD & Refonte Scènes 1.1 / 1.2
- [ ] **5.1** Créer le modèle de gestion & l’UI (`src/core/party/management.ts`, `management.test.ts`, `src/ui/PauseMenu.tsx`, `src/ui/pauseMenu.css`) fidèles à `Menu - principal.jpeg`, `Menu - lien d'âme.jpeg` et `GDD.md §5.2` (repli de colonne gauche, navigation clavier/manette/souris, mode Aperçu Prototype Ch. 3 pour Lien d’âme & Djinns).
- [ ] **5.2** Créer `src/engine/BalaExplorationPhase.ts` (marche jouable canyon avec suivi caméra, Mahdi compagnon, borne examinable, `PauseMenu`), mettre à jour `src/core/exploration/opening.ts`, `src/ui/TitleScreen.tsx` (accès directs) et `src/App.tsx`.
- [ ] **5.3** Refondre `src/engine/BalaBattleCamera.ts` (caméra derrière l’épaule du combattant actif selon `GDD §5.3` & `Combat - Commandes.jpeg`, anti-occlusion premier plan), `src/engine/BalaBattleScene.ts` (`DashIn`, `LeapBack`, hit-stop, `SlashTrail.ts`, `DefeatLoop`) et `src/ui/BattleSmoke.tsx`.
- [ ] **5.4** Refondre la mise en scène de Scène 1.1 (`BalaOpeningScene.ts`, `BalaOpeningCamera.ts`) et Scène 1.2 (`BalaWoundScene.ts`, `BalaWoundCamera.ts`) avec zéro collision rocher, focales cinématographiques, gros plan `entaille` lisible, et clips Blender dédiés.
- [ ] **5.5** Mettre à jour la suite de tests (`opening.test.ts`, `BalaBattleCamera.test.ts`, `BalaBattleScene.test.ts`, `BalaCinematicProps.test.mjs`, `balaRigs.test.mjs`, remplacement des tests legacy `cassimRun.test.mjs` / `cassimRetargeted.test.mjs`) → `npm.cmd test` 100 % verts & `npm.cmd run build` réussi (6 GLB seulement dans `dist/models/`).
- [ ] **5.6** **Revue vidéo multimodale finale complète** (`Inspect-Visuals.mjs --mode playthrough` : `scene11.webm`, `exploration-menu.webm`, `battle.webm`, `scene12.webm` + PNGs inspectés via `read_file`) et boucle de correction jusqu’à zéro anomalie visible.

---

## Journal des sessions

### Session 1 — 21 décembre 2026 (Audit, Plan & Initialisation `refactoring/`)
- **Réalisé :**
  - Lecture complète des documents de référence, 14 skills, code moteur/UI/Blender et inspection binaire des 25 GLB.
  - Capture et visionnage multimodal de 4 vidéos WebM et 53 captures PNG du jeu réel + comparaison avec les concept arts & storyboards.
  - Rédaction et validation par l’utilisateur de l’audit et du plan en 6 phases (arbitrages 1–4 confirmés).
  - Création du dossier `refactoring/` (`README.md`, `AUDIT.md`, `PLAN.md`, `PROGRESS.md`).
- **Tests automatisés (état initial avant refonte) :** `npm.cmd test` → 15 fichiers, 139 tests verts.
- **Inspection statique & revue vidéo (état initial) :** Consignées en détail dans [AUDIT.md](AUDIT.md).
- **Prochaine action :** Démarrer **Phase 0** (`0.1` hygiène `public/models/`, `0.2` `Inspect-Visuals.mjs`, `0.3` mise à jour des skills).

### Session 2 — 21 décembre 2026 (Phase 0 : Hygiène des assets, Inspecteur Multimodal & Skills)
- **Réalisé :**
  - **0.1 Hygiène `public/models/`** : déplacement des 13 GLB Meshy bruts (`cassim.glb`, `mahdi.glb`, `al-ras-man1/2.glb`, `Calame.glb`, `Cassim-sword.glb`, `al-ras-sword.glb`, `al-ras-scabbard.glb`, `al-ras-stiletto.glb`, `hache.glb`, `dagger.glb`, `Lina.glb`, `Karb.glb`) vers `sources/3d/meshy-originals/` et des 6 GLB obsolètes/doublons (`ifrit.glb`, `cassim-opening.glb`, `cassim-retargeted.glb`, `mahdi-opening.glb`, `al-ras-leader-bala.glb`, `al-ras-axe-bala.glb`) vers `sources/3d/archives/`. `public/models/` ne contient plus que les **6 GLB actifs**. Chemins mis à jour dans 12 scripts Blender (`scripts/blender/*.py`), 2 notes sources (`sources/3d/*.md`) et les 3 tests legacy (`cassimRun.test.mjs`, `cassimRetargeted.test.mjs`, `balaRigs.test.mjs`).
  - **0.2 Inspecteur Multimodal** : création de `scripts/project/Inspect-Visuals.mjs` (Vite embarqué sur port libre + Chrome headless WebGL D3D11 + `MediaRecorder` VP9 30 fps sans `ffmpeg`, modes `--mode showroom`, `--mode playthrough` et `--mode all`, sorties par défaut hors dépôt, inventaire GLB, télémétrie console/HTTP et sonde anti-collision rochers à 30 Hz).
  - **0.3 Mise à jour des 9 skills** : `djinns-animation-retargeting`, `djinns-rigging-animation`, `djinns-rigging-skinning`, `djinns-blender-threejs`, `djinns-environment-creation`, `djinns-qa-playtesting`, `djinns-gameplay`, `djinns-menu-ui`, `djinns-game-design` (boucle multimodale complète `Inspect-Visuals.mjs` + `read_file`, standards Cel-Shading/rigging Blender 5.3, et suppression de la synchronisation manuelle Google Drive obsolète).
- **Tests automatisés :**
  - `npm.cmd test` → **15 fichiers, 139 tests verts** (100 %).
  - `npm.cmd run build` → **succès** (`tsc && vite build`), `dist/models/` contient **exactement 6 GLB actifs**.
  - `Inspect-Visuals.mjs --mode showroom` → code `0`, `6 PNG`, `1 WebM` (`6,55 Mo`, `24,3 s`), `0 consoleErrors`, `0 pageErrors`, `0 httpErrors`.
  - `Inspect-Visuals.mjs --mode playthrough --sequences scene11` → code `0`, `21 PNG`, `1 WebM` (`9,54 Mo`, `33,5 s`), `0 consoleErrors`, `0 pageErrors`, `0 httpErrors`, détection automatique confirmée des 6 pénétrations de référence `al-ras-leader vs cover-main` (`-0,395 m`, à corriger en Phase 5.4).
- **Inspection statique (captures PNG lues via `read_file`) :**
  - `showroom-lineup-front.png`, `showroom-lineup-back.png`, `showroom-closeup-{cassim,mahdi,enemies,camel}.png` : cadrage propre, grille sol lisible, état initial avant Phase 1 clairement documenté (fantômes noirs décalés sur selle/licol du dromadaire, absence d’outlines sur `SkinnedMesh`, double pointe d’outline sur armes, sourire figé et dague Bowie de Mahdi).
  - `playthrough-title.png`, `scene11-16-captain-draw.png` : captures en jeu nettes confirmant la proximité/collision rocher du chef d’Al Ras.
- **Revue vidéo (vidéo `.webm` lue via `read_file`) :**
  - `showroom-motion.webm` (`6,55 Mo`, 30 fps) : flux fluide sans saccade ni écran noir, double viewport simultané Face 3/4 + Profil et bandeau d’identification `Acteur · Clip · t=...` parfaitement lisibles ; bascule fourreau/lame de `DrawGreatSword` affinée ensuite dans `Inspect-Visuals.mjs` (`10/48` → `47/48`).
- **Prochaine action :** Démarrer **Phase 1** (`1.1` `DjinnsCelMaterial.ts`, `1.2` `SkinnedOutline.ts`, `1.3` `DjinnsPostPipeline.ts`, `1.4` intégration + `rendering.test.ts`, `1.5` contrôle visuel showroom/jeu).

### Session 3 — 21 décembre 2026 (Phase 1 : Rendu Cel-Shading Moderne & Post-Processing)
- **Réalisé :**
  - **1.1 `src/engine/rendering/DjinnsCelMaterial.ts`** : matériau toon moderne (`DjinnsCelMaterial extends THREE.MeshToonMaterial`) avec rampe 3 paliers anti-aliasée par dérivées écran (`fwidth`), plancher d’ombre chromatique chaud/indigo (`uShadowTint`/`uShadowFloor`), épaule rationnelle pré-bloom maintenant la diffuse en plein soleil `< 0,89` (sous le seuil bloom `0,92`), adoucissement des normales faciales par proxy crânien en espace vue (`mixamorigHead`/`Head` uniquement, excluant `head` du dromadaire), rim light Fresnel directionnel + aura Focus HDR (`setFocusRimBoost`/`setActorFocusGlow`), et spéculaire toon piloté par `roughness`/`roughnessMap`/`metalness`.
  - **1.2 `src/engine/rendering/SkinnedOutline.ts`** : `computeSmoothNormals` pondéré par angle de coin (`aSmoothNormal` unitaire soudé à tolérance `1e-4` + `aOutlineWeight` atténuant les pointes de lames aiguës), `CelOutlineMaterial` compensé en pixels écran via `renderer.getCurrentViewport` et teinté par l’albédo assombri, sous-classes `CelOutlineSkinnedMesh` / `CelOutlineMesh` liées au même `skeleton` sans aucun `scale()` uniforme, inertes au raycast et compatibles `SkeletonUtils.clone()` / `.clone()`.
  - **1.3 `src/engine/rendering/DjinnsPostPipeline.ts`** : `EffectComposer` WebGL2 avec cible `HalfFloatType` + `DepthTexture` `FloatType` (MSAA 4× desktop, 0× en mode `compactRendering`), passe combinée `DjinnsCreaseAoPass` (crêtes Depth/Normal du décor en mode assombrissement pur + Contact AO chaud Vogel 8/4 taps), `UnrealBloomPass` sélectif HDR (`threshold = 0,92`), `WarmColorGradeShader` et `OutputPass` (`ACESFilmicToneMapping` + sRGB).
  - **1.4 Intégration & Tests** : mise à jour de `src/engine/celShader.ts`, `src/engine/modelLoader.ts` (`convertObjectToCelShading` appliqué à `loadCelModel` et `loadEnvironment`, filtrage fin des micro-détails `MahdiEyes`/`MahdiGlassRims`/`BattleWound`/`*seam*`/`*piping*` et traits fins `1,25 px` sur armes/sangles) et `src/engine/DesertScene.ts` ; création de `src/engine/rendering/rendering.test.ts` (9 tests AAA).
  - **1.5 Correctif visuel itératif** : l’inspection de la première capture en jeu a détecté un éclaircissement brun sur les plis très sombres (manteau noir du chef d’Al Ras, cheveux de Cassim) et une fine ligne à l’horizon lointain ; corrigé dans `DjinnsPostPipeline.ts` par encre de crête en assombrissement pur (`min(color, uCreaseInkColor)`) et fondu de distance resserré (`68 m → 14 m`), puis re-capturé et re-validé.
- **Fichiers créés / modifiés :**
  - Créés : `src/engine/rendering/DjinnsCelMaterial.ts`, `src/engine/rendering/SkinnedOutline.ts`, `src/engine/rendering/DjinnsPostPipeline.ts`, `src/engine/rendering/rendering.test.ts`.
  - Modifiés : `src/engine/celShader.ts`, `src/engine/modelLoader.ts`, `src/engine/DesertScene.ts`, `refactoring/PROGRESS.md`.
- **Tests automatisés :**
  - `npm.cmd test` → **16 fichiers, 148 tests verts** (100 %, incluant les 9 nouveaux tests `rendering.test.ts`).
  - `npm.cmd run build` → **succès** (`tsc && vite build`, 0 erreur), `dist/models/` contient **exactement 6 GLB actifs**.
  - `Inspect-Visuals.mjs --mode showroom` → code `0`, `6 PNG`, `1 WebM` (`6,84 Mo`, `24,3 s`), `0 consoleErrors`, `0 pageErrors`, `0 httpErrors`.
  - `Inspect-Visuals.mjs --mode playthrough --sequences scene11,battle` (post-correctif) → code `0`, `25 PNG`, `2 WebM` (`scene11.webm` `9,22 Mo`, `battle.webm` `5,41 Mo`), `0 consoleErrors`, `0 pageErrors`, `0 httpErrors` (les collisions rocher préexistantes `al-ras-leader vs cover-main` à `-0,395 m` relèvent de la Phase 5.4).
- **Inspection statique (captures PNG lues via `read_file`) :**
  - Showroom (`showroom-lineup-front.png`, `showroom-lineup-back.png`, `showroom-closeup-{cassim,mahdi,enemies,camel}.png`) : disparition complète des fantômes noirs au-dessus des selles/licols, outlines fins et continus sur les 4 personnages et le dromadaire, zéro double pointe sur les armes, yeux et montures de lunettes de Mahdi propres, cuirs sombres et armures Al Ras lisibles.
  - En jeu (`scene11-01-arrival.png`, `scene11-03-relief.png`, `scene11-11-new-city.png`, `scene11-13-fresh-start.png`, `scene11-16-captain-draw.png`, `battle-command.png`, `battle-action.png`) : crêtes encrées propres sur les strates rocheuses, Contact AO ancrant sabots/bottes/rochers, visage de Cassim lisse sans escalier polygonal, manteau noir du chef et cheveux sombres sans artefact clair après correctif, aucun bloom baveux sur le sable ni sur les manches blanches.
- **Revue vidéo (vidéos `.webm` lues via `read_file`, une par tour) :**
  - `showroom-motion.webm` (`6,84 Mo`, 30 fps) : suivi exact des outlines skinnés en double viewport (`Face 3/4` + `Profil`), zéro dérive ni rupture aux coutures, zéro fantôme sur la selle du dromadaire en marche/course.
  - `scene11.webm` (`9,0 Mo`, 30 fps) : fluidité constante du pipeline `EffectComposer`, ombres faciales douces sur les gros plans, transition propre vers l’embuscade.
  - `battle.webm` (`5,41 Mo`, 30 fps, post-correctif) : outlines nets et stables pendant toutes les attaques, esquives et coups d’armes, zéro double pointe, rendu cohérent sur toute la durée du combat.
- **Validation utilisateur :** Phase 1 testée en local et validée par l’utilisateur le 21 décembre 2026.
- **Prochaine action :** Démarrer **Phase 2** (`2.1` `build_mahdi_scimitar.py` + décimation `Calame`/`Cassim-sword`, `2.2` `build_bala_camel.py`, `2.3` `build_bala_road.py` + `desertColliders.ts`, `2.4` ciel azur/or & horizon, `2.5` contrôle visuel).

### Session 4 — 21 décembre 2026 (Phase 2 : Environnement Route de Bala v3, Armes & Dromadaire)
- **Réalisé :**
  - **2.1 Armes (`prop_decimate.py`, `build_mahdi_scimitar.py`)** : modélisation du cimeterre court courbe arabe de Mahdi (`sources/3d/mahdi-scimitar.glb`, `0,42 m`, `972 tris`, UV propres + textures `1024×1024` `Albedo`/`ORM`/`Normal` packées, garde laiton, poignée cuir tressé, gorge et yelman) ; décimation propre préservant les UV et cartes `Normal`/`Metallic`/`Roughness` `1024×1024` de `sources/3d/Calame.glb` (`81 718 → 2 600 tris`) et `sources/3d/Cassim-sword.glb` (`61 234 → 3 000 tris`), tout en laissant `sources/3d/meshy-originals/` intacts et `public/models/` strictement à 6 GLB actifs.
  - **2.2 Dromadaire v2 (`build_bala_camel.py`, `CrouchingDromedary.ts`)** : script rendu idempotent sur `sources/3d/bala-camel.blend` en préservant `rig_normal` et `rig_metallic-rig_roughness` de `Dromedary`, palette laine/cuir/laiton lisible en cel-shading, paquetages caravaniers (sacoches latérales, gourde et couchage fermé) plaqués au corps par raycast BVH derrière la selle (zéro gêne en double monte), et bake Blender 5.3 de `CrouchDown` (`1,20 s`, abaissement `RiderSocket = 0,720 m`, `|ΔfrontFoot.L| = 0,042 m`), `CrouchIdle` (`1,60 s`) et `StandUp` (`1,20 s`). Suppression du solveur IK 2-os procédural de `CrouchingDromedary.ts`, remplacé par l’échantillonnage direct du clip `CrouchDown` cuit (branché dans `BalaCinematicProps.ts` et `BalaWoundRetreat.ts`).
  - **2.3 Route de Bala v3 & Collisions (`build_bala_road.py`, `desertColliders.ts`, `desertColliders.test.ts`, `BalaCinematicProps.ts`, `BalaWoundRetreat.ts`)** : route canyon ~120 m en 3 zones (`WalkableGround` mono-mesh avec texture unifiée sans couture `1024×1024` `sol_bala_{albedo,normal}` piste battue + sable ridé, `SandstoneOutcrops` avec `gres_stratifie_{albedo,normal}` `1024×1024`, arche naturelle amont en `z = +19,5 m`, `BalaMilestone` en `(-3,15, +6,5)`, `CaravanPost` en `(4,35, -8,1)`, végétation aride ancrée), manifeste unique `src/core/exploration/desertColliders.ts` (5 tests AAA) recalant les 5 rochers `LAYBY_COVER_ROCKS` hors trajectoire d’embuscade, et unification des matériaux procéduraux (`BalaCinematicProps`, `BalaWoundRetreat`) sur `DjinnsCelMaterial`.
  - **2.4 Ciel, Éclairage & Horizon (`DesertScene.ts`, `BalaVistaTerrain.ts`, `BalaSkyline.ts`)** : dôme ciel `3200 m` dégradé azur → bleu clair → or avec cirrus peints (plafonné `< 0,84` linéaire sous le seuil bloom `0,92`), brouillard `FogExp2` allégé (`0,0082`), éclairage contrasté (`HemisphereLight` lavande-azur / terre cuite + soleil `2,62` à frustum d’ombres étendu `±32/±34 m`), dunes lointaines `BalaVistaTerrain.ts` à 3 paliers chaud/froid, et remparts `BalaSkyline.ts` en `DjinnsCelMaterial` (coupoles turquoise/or et palmiers d’oasis). Correctif mineur d’import dans `src/ui/BattleHUD.tsx` suite au renommage Google Drive de `storyboard-scene1.1-panel - Chapitre 1 Acte  2.jpeg`, et chargement géométrique sans décodage PNG dans `BalaSkyline.test.mjs`.
  - **2.5 Boucle de polish multimodal (v1 → v2)** : la première inspection visuelle a identifié et corrigé avant clôture : un pincement de pointe sur le cimeterre de Mahdi, des sacoches flottantes et un couchage non bouché sur le dromadaire, un motif de craquelures en grille sur la piste, des disques d’acacias secondaires coupant la falaise, un rocher sur pente à base exposée et une dominante verdâtre sur le sable à l’ombre.
- **Fichiers créés / modifiés :**
  - Créés : `scripts/blender/prop_decimate.py`, `scripts/blender/build_mahdi_scimitar.py`, `src/core/exploration/desertColliders.ts`, `src/core/exploration/desertColliders.test.ts`, `sources/3d/mahdi-scimitar.glb`, `sources/3d/Calame.glb`, `sources/3d/Cassim-sword.glb`.
  - Modifiés : `scripts/blender/build_bala_camel.py`, `scripts/blender/build_bala_road.py`, `sources/3d/bala-camel.blend`, `public/models/bala-camel.glb`, `public/models/bala-road.glb`, `src/engine/CrouchingDromedary.ts`, `src/engine/BalaCinematicProps.ts`, `src/engine/BalaWoundRetreat.ts`, `src/engine/DesertScene.ts`, `src/engine/BalaVistaTerrain.ts`, `src/engine/BalaSkyline.ts`, `src/engine/BalaSkyline.test.mjs`, `src/ui/BattleHUD.tsx`, `scripts/project/Inspect-Visuals.mjs`, `refactoring/PROGRESS.md`.
- **Tests automatisés :**
  - `npm.cmd test` → **17 fichiers, 153 tests verts** (100 %, incluant les 5 nouveaux tests `desertColliders.test.ts`, `BalaSkyline.test.mjs`, `BalaCinematicProps.test.mjs` et `balaRigs.test.mjs`).
  - `npm.cmd run build` → **succès** (`tsc && vite build`, 0 erreur), `public/models/` et `dist/models/` contiennent **exactement 6 GLB actifs**.
  - `Inspect-Visuals.mjs --mode showroom --actors camel,cassim,mahdi` (v2) → code `0`, `6 PNG` (dont `showroom-closeup-weapons.png` et `showroom-closeup-camel.png`), `1 WebM` (`4,21 Mo`, `16,3 s`), `0 consoleErrors`, `0 pageErrors`, `0 httpErrors`.
  - `Inspect-Visuals.mjs --mode playthrough --sequences scene11,battle,scene12` (v2) → code `0`, `41 PNG`, `3 WebM` (`scene11.webm` `8,40 Mo`, `battle.webm` `6,28 Mo`, `scene12.webm` `8,34 Mo`), `0 consoleErrors`, `0 pageErrors`, `0 httpErrors`, **`rockCollisions` : `2 581` échantillons, `0` pénétration, `0` near-miss (`< 0,35 m`)**.
- **Inspection statique (captures PNG v2 lues via `read_file`) :**
  - Showroom (`showroom-closeup-weapons.png`, `showroom-closeup-camel.png`) : cimeterre court courbe de Mahdi fidèle aux concept arts sans pincement de pointe, `Cassim-sword` (3k tris) et `Calame` (2,6k tris) nets avec normal maps conservées, sacoches plaquées contre la couverture et couchage bouché sur le dromadaire.
  - En jeu (`scene11-01-arrival.png`, `scene11-11-new-city.png`, `scene11-16-captain-draw.png`, `battle-command.png`, `scene12-31-mount.png`, `scene12-34-crest.png`) : piste battue organique sans quadrillage, sable ridé aux ombres chaudes sans dérive verte, falaises stratifiées nettes sans acacias en intersection, blocs sur pente ancrés, borne de Bala et piquet caravanier lisibles, ciel azur → or et remparts/coupoles de Bala nets à l’horizon, chef d’Al Ras dégagé du rocher `cover-main` et paquetages dégagés en double monte.
- **Revue vidéo (vidéos `.webm` lues via `read_file`, une par tour) :**
  - `showroom-motion.webm` (`3,79 Mo`, 30 fps) : cycles `Idle`, `Walk`, `Run` et repli en Z naturel `CrouchDown` du dromadaire sans torsion des membres.
  - `scene11.webm` (`7,43 Mo`, 30 fps) : fluidité du canyon et de l’arrivée, apparition de la borne de Bala en arrière-plan, approche et dégainage du chef d’Al Ras sans pénétration rocher.
  - `scene12.webm` (`8,34 Mo`, 30 fps, post-polish v2) : agenouillement propre des montures fuyardes (`00:01–00:03`) et de la monture de Cassim (`00:21–00:25`) via `CrouchDown` cuit, double monte sans collision avec les paquetages (`00:25–00:32`), départ vers les remparts de Bala dégagé à l’horizon (`00:33–00:34`).
- **Prochaine action :** Démarrer **Phase 3 (PRIORITÉ #1A)** — `3.1` (`opening_export.py` préservant `Normal`/`Metallic`/`Roughness` 1024 px + `djinns_rig_pipeline.py`).
