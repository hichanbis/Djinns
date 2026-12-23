# Journal d’Avancement — Refonte Visuelle & Animation de Djinns

> **Phase 6 terminée** — [Corrections 6.7](ANIMATION_AUDIT.md#corrections-67) et [bilan 6.8](ANIMATION_AUDIT.md#bilan-68). Contrôles vidéo réalisés en paysage et en portrait. Réserve V01 levée sur les poses vérifiées.
>
> **Validation visuelle finale** — L’utilisateur examine les prises à vitesse réelle. Les cases cochées indiquent le travail effectué par l’agent.
>
> **Suivi technique proposé** — Profiler les ralentissements en combat, dans le menu et au retour à la halte. Les mesures à 720p dépassent 30 images/s en moyenne avec des pointes à 300 ms par image.

---

## Tableau de bord global

| Phase | Intitulé | Statut | Progression |
|---|---|---|---|
| **Préambule** | Audit technique/visuel/vidéo + Plan validé + Dossier `refactoring/` | Terminé | `100 %` |
| **Phase 0** | Hygiène assets, Inspecteur Multimodal (`Inspect-Visuals.mjs`) & Skills | Terminé | `100 %` |
| **Phase 1** | Rendu Cel-Shading moderne (`DjinnsCelMaterial`, `SkinnedOutline`, `DjinnsPostPipeline`) | Terminé | `100 %` |
| **Phase 2** | Environnement Route de Bala v3, Cimeterre Mahdi, Dromadaire (`CrouchDown`) & Ciel/Horizon | Terminé | `100 %` |
| **Phase 3** | **PRIORITÉ #1A** — Rigs standardisés, Twist/Manteau 4-os, Morphs faciaux & Bakes Animations Blender | Intégré, couverture de revue à confirmer | 3.1 à 3.4 réalisées, extraits revus |
| **Phase 4** | **PRIORITÉ #1B** — Moteur d’animation Three.js (`CharacterAnimator`, `FootPlacementIK`, `LookAtController`) | Terminée | 4.1 à 4.4 vérifiées |
| **Phase 5** | Marche jouable, Menus de gestion (`PauseMenu`), Caméra Combat GDD & Refonte Scènes 1.1 / 1.2 | Terminée | 5.1 à 5.6 réalisées |
| **Phase 6** | Finition des animations et validation cinématographique | Terminée | 6.1 à 6.8 réalisées, pics de temps de rendu documentés |
| **Clôture** | Suite complète Vitest, build de production et revue finale du mouvement | En cours | Tests et build vérifiés, validation finale par l’utilisateur |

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
- [x] **1.5** Contrôle visuel de la phase 1 au showroom et en jeu. Vérifier les selles, les contours des personnages et les pointes des armes.

### Phase 2 — Environnement Route de Bala v3, Armes & Dromadaire
- [x] **2.1** Créer `scripts/blender/build_mahdi_scimitar.py` (`sources/3d/mahdi-scimitar.glb` ~42 cm courbe) + décimation propre avec normal maps de `Calame` (~2,6k tris) et `Cassim-sword` (~3k tris).
- [x] **2.2** Mettre à jour `scripts/blender/build_bala_camel.py` → `public/models/bala-camel.glb` (couleurs cuir/laine cel-friendly, paquetages caravaniers, clips `CrouchDown` / `CrouchIdle` / `StandUp` cuits dans Blender).
- [x] **2.3** Refondre `scripts/blender/build_bala_road.py` → `public/models/bala-road.glb` + manifeste `src/core/exploration/desertColliders.ts` (piste 120 m en 3 zones, textures `1024×1024` sable/piste/grès + normal maps, alcôve rocheuse, végétation aride, borne de Bala, couloir d’embuscade garanti hors collision).
- [x] **2.4** Mettre à jour ciel azur/or, éclairage contrasté, `BalaVistaTerrain.ts` et `BalaSkyline.ts`.
- [x] **2.5** Contrôle visuel de la phase 2 sur le décor, le dromadaire et le cimeterre de Mahdi.

### Phase 3 (PRIORITÉ #1A) — Rigs Standardisés, Morphs Faciaux & Bakes Animations Blender
- [x] **3.1** Mettre à jour `scripts/blender/opening_export.py` (conserver `Normal`, `Metallic`, `Roughness`, cap 1024px) et créer `scripts/blender/djinns_rig_pipeline.py` (re-liaison textures Meshy, `ForeArmTwist.L/R`, manteau 4-os `CoatFront/Back.L/R` sur Cassim, shape keys faciaux `blink`/`mouth_talk`/`expr_serious`/`expr_pain`/`expr_smile`, calibration 3-axes T/A-pose, lissage bassin + Foot-Lock IK).
- [x] **3.2** Créer et exécuter `scripts/blender/bake_cassim.py` → `public/models/cassim-mixamo.glb` (catalogue complet locomotion, transitions, dialogues Rokoko, combat avec `LeapBack`/`Dodge`/`FocusLoop`, monte/soutien/protection).
- [x] **3.3** Créer et exécuter `scripts/blender/bake_mahdi.py` → `public/models/mahdi-mixamo.glb` (cimeterre court courbe, `BattleWound` lisible, expressions faciales, catalogue complet locomotion/dialogues/combat/blessure/monte).
- [x] **3.4** Créer et exécuter `scripts/blender/bake_al_ras_leader.py` et `scripts/blender/bake_al_ras_axe.py` → `public/models/al-ras-leader-mixamo.glb` & `al-ras-axe-mixamo.glb` (100 % mocap dynamique, hache lourde 42 frames, `DrawGreatSword` lissé, fuite & monte).
- [ ] **3.5** Confirmer la couverture de la revue intégrale des clips produits. La session 5 documente l’inspection d’extraits et de parcours en jeu.

### Phase 4 (PRIORITÉ #1B) — Moteur d’Animation Three.js
- [x] **4.1** Créer `src/engine/animation/CharacterAnimator.ts` (machine à états, crossfades S-curve, sync `Walk↔Run`, `TurnLeft90/TurnRight90`, banking, blink/lip-sync/expressions faciales, hit-stop, événements de phase).
- [x] **4.2** Créer `src/engine/animation/FootPlacementIK.ts` & `src/engine/animation/LookAtController.ts`.
- [x] **4.3** Ajouter `src/engine/animation/CharacterAnimator.test.ts` et vérifier `npm.cmd test`.
- [x] **4.4** Contrôle vidéo du moteur intégré, de la locomotion, des pivots, du regard et des gestes en scène.

### Phase 5 — Marche Jouable, Menus de Gestion, Combat GDD & Refonte Scènes 1.1 / 1.2
- [x] **5.1** Créer le modèle de gestion & l’UI (`src/core/party/management.ts`, `management.test.ts`, `src/ui/PauseMenu.tsx`, `src/ui/pauseMenu.css`) fidèles à `Menu - principal.jpeg`, `Menu - lien d'âme.jpeg` et `GDD.md §4.1.2` (repli de colonne gauche, navigation clavier/manette/souris, mode Aperçu Prototype Ch. 3 pour Lien d’âme & Djinns).
- [x] **5.2** Créer `src/engine/BalaExplorationPhase.ts` (marche jouable canyon avec suivi caméra, Mahdi compagnon, borne examinable, `PauseMenu`), mettre à jour `src/core/exploration/opening.ts`, `src/ui/TitleScreen.tsx` (accès directs) et `src/App.tsx`.
- [x] **5.3** Refondre `src/engine/BalaBattleCamera.ts` (caméra derrière l’épaule du combattant actif selon `GDD §2.2.5` & `Combat - Commandes.jpeg`, anti-occlusion premier plan), `src/engine/BalaBattleScene.ts` (`DashIn`, `LeapBack`, hit-stop, `SlashTrail.ts`, `DefeatLoop`) et `src/ui/BattleSmoke.tsx`.
- [x] **5.4** Refondre la mise en scène de Scène 1.1 (`BalaOpeningScene.ts`, `BalaOpeningCamera.ts`) et Scène 1.2 (`BalaWoundScene.ts`, `BalaWoundCamera.ts`) avec zéro collision rocher, focales cinématographiques, gros plan `entaille` lisible, et clips Blender dédiés.
- [x] **5.5** Mettre à jour la suite de tests (`opening.test.ts`, `BalaBattleCamera.test.ts`, `BalaBattleScene.test.ts`, `BalaCinematicProps.test.mjs`, `balaRigs.test.mjs`, remplacement des tests legacy `cassimRun.test.mjs` / `cassimRetargeted.test.mjs`) → `npm.cmd test` 100 % verts & `npm.cmd run build` réussi (6 GLB seulement dans `dist/models/`).
- [x] **5.6** Contrôle vidéo du parcours de production, de l’exploration avec menus, des scènes 1.1 et 1.2 et du combat.

### Phase 6 — Finition des animations et validation cinématographique

- [x] **6.1** [Audit à 30 images/s](ANIMATION_AUDIT.md), planches et mesures initiales.
- [x] **6.2** Locomotion et transitions (A05, A06). Contrôle vidéo effectué.
- [x] **6.3** Regards et expressions (A01, A02). Contrôle vidéo effectué.
- [x] **6.4** Scène 1.1 (A04, A07, A08). Contrôle vidéo effectué.
- [x] **6.5** Combat (A03, V03). Contrôle vidéo effectué.
- [x] **6.6** Scène 1.2 (A02, A06, A09, V01, V02). Contrôle vidéo effectué. V01 repris en 6.7.
- [x] **6.7** Caméra et interface (A10, A11).
- [x] **6.8** Tests, build, performances et contrôle vidéo des parcours corrigés.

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

### Session 5 — 22 décembre 2026 (Phase 3 : Rigs Standardisés, Morphs Faciaux & Bakes Animations Blender)
- **Réalisé :**
  - **3.1 Export PBR + Pipeline Rig/Retargeting (`opening_export.py`, `djinns_rig_pipeline.py`)** : mise à jour de `opening_export.py` pour préserver les cartes `Base Color`, `Normal`, `Metallic`, `Roughness` plafonnées à `1024×1024` avec espaces colorimétriques `sRGB`/`Non-Color`, export du skinning et des shape keys (`export_morph=True`, `export_morph_normal=True`, `export_morph_animation=False` afin que `AnimationMixer` n’écrase jamais les morphs faciaux pilotés par Three.js). Création de `djinns_rig_pipeline.py` regroupant : restauration PBR depuis `sources/3d/meshy-originals/`, ajout de `ForeArmTwist.L/R` (frères de `Hand`, préservant les chemins de hiérarchie Mixamo), manteau 4-os `CoatFront/Back.L/R` sur Cassim (purge des poids jambe/pied sur les pans), 5 shape keys faciaux (`blink`, `mouth_talk`, `expr_serious`, `expr_pain`, `expr_smile`) avec masquage cheveux/lunettes/turban et neutralisation du sourire sculpté de Mahdi, calibration 3-axes T/A-pose, chargeur unifié Mixamo 30 fps (`scale=100`) / Rokoko 24 fps (`scale=1.0`, unyaw, troncature frame ≥ 2), lissage temporel du bassin + Foot-Lock IK et validateur automatique au réimport GLB.
  - **3.2 Cassim (`bake_cassim.py` → `cassim-mixamo.blend` & `public/models/cassim-mixamo.glb`, `13,86 Mo`)** : 71 os (65 Mixamo + `ForeArmTwist.L/R` + `CoatFront/Back.L/R`), 5 shape keys faciaux, 9 textures `1024×1024` (corps + `BattleSword` + `BattleCalame` PBR décimés Phase 2), 49 clips (38 primaires + 11 alias hérités), alignement des semelles `Run`/`PilotRun` contrôlé directement sur le maillage déformé (`< 5°`), garde basse du cimeterre dans `RokokoCalame` et `ProtectMahdi` (`> 0,22 m` de la tête), et flexion douce du bassin sur `Walk` (`bounce_scale=0,42`, `drop=0,024`).
  - **3.3 Mahdi (`bake_mahdi.py` → `mahdi-mixamo.blend` & `public/models/mahdi-mixamo.glb`, `9,95 Mo`)** : 67 os (+ `ForeArmTwist.L/R`), 5 shape keys faciaux, `MahdiEyes`/`MahdiGlassRims` préservés (`5,85 mm` de jeu), 6 textures `1024×1024`, remplacement de la dague par le cimeterre court courbe arabe de 42 cm (`sources/3d/mahdi-scimitar.glb`) avec `AttackContact` calibré sur le tranchant (`surf_dist = 0,0000 m`), reconstruction de `BattleWound` (105 sommets / 80 quads, 5 rangées, décalage `3,2 mm` vers l’extérieur), et 47 clips (41 primaires + 6 alias) incluant dialogues Rokoko debout, combat dynamique et séquence blessure/monte.
  - **3.4 Al Ras Leader & Axe (`bake_al_ras_leader.py`, `bake_al_ras_axe.py` → `al-ras-leader-mixamo.glb` `10,59 Mo` & `al-ras-axe-mixamo.glb` `8,57 Mo`)** : 67 os (+ `ForeArmTwist.L/R`), 5 shape keys faciaux et PBR `1024×1024` sur les deux ennemis ; préservation des 5 accessoires et 15 marqueurs du chef (`DrawGreatSword` lissé à 60 Hz avec erreur de relais `0,000000 m`, 33 clips) ; 100 % mocap `Pro Melee Axe Pack` sur le sbire à hache (31 clips, `Attack` lourd sur 42 intervalles / `1,40 s` avec levée verticale `1,569 m` et impact à l’intervalle `19/42`).
  - **3.5 Intégration, Tests & Polish Multimodal** : mise à jour des URLs de cache-busting dans `DesertScene.ts` (`?v=5`, `?v=2`, `?v=8`, `?v=3`), ajout des gros plans visages (`showroom-closeup-faces.png`) et monte (`showroom-closeup-mounted.png`) dans `Inspect-Visuals.mjs`, mise à jour de `cassimRetargeted.test.mjs` et `balaRigs.test.mjs`. La première inspection multimodale a relevé un évasement trop horizontal de la tunique 4-os de Cassim sur la selle (`RideIdle`) ; corrigé dans `compute_cassim_coat_rotations` (`djinns_rig_pipeline.py`), rebaké, retesté et revalidé sur `heroes-v2`.
- **Fichiers créés / modifiés :**
  - Créés : `scripts/blender/djinns_rig_pipeline.py`, `scripts/blender/bake_cassim.py`, `scripts/blender/bake_mahdi.py`, `scripts/blender/bake_al_ras_leader.py`, `scripts/blender/bake_al_ras_axe.py`.
  - Modifiés : `scripts/blender/opening_export.py`, `sources/3d/{cassim,mahdi,al-ras-leader,al-ras-axe}-mixamo.blend`, `public/models/{cassim,mahdi,al-ras-leader,al-ras-axe}-mixamo.glb`, `src/engine/DesertScene.ts`, `scripts/project/Inspect-Visuals.mjs`, `src/engine/cassimRetargeted.test.mjs`, `src/engine/balaRigs.test.mjs`, `refactoring/PROGRESS.md`.
- **Tests automatisés :**
  - `npm.cmd test` → **17 fichiers, 159 tests verts** (100 %, incluant les nouvelles assertions PBR/morphs/twist/manteau 4-os/cimeterre 42 cm/`BattleWound`/hache 42 frames/dégagement cimeterre).
  - `npm.cmd run build` → **succès** (`tsc && vite build`, 0 erreur) ; `public/models/` et `dist/models/` contiennent **exactement 6 GLB actifs**, tous `<= 13,86 Mo` (`cassim` `13,86`, `al-ras-leader` `10,59`, `mahdi` `9,95`, `al-ras-axe` `8,57`, `bala-road` `8,11`, `bala-camel` `6,33`).
  - `Inspect-Visuals.mjs --mode showroom` (héros v1 & v2, ennemis) → code `0`, `0 consoleErrors`, `0 pageErrors`, `0 httpErrors`.
  - `Inspect-Visuals.mjs --mode playthrough --sequences scene11,battle,scene12 --fail-on-collision` → code `0`, `41 PNG`, `3 WebM`, `0 consoleErrors`, `0 pageErrors`, `0 httpErrors`, **`rockCollisions` : `2 524` échantillons, `0` collision, `0` near-miss (`< 0,35 m`)**.
- **Inspection statique (captures PNG lues via `read_file`) :**
  - Showroom héros (`showroom-lineup-front/back.png`, `showroom-closeup-{cassim,mahdi,faces,mounted}.png`, puis `heroes-v2/showroom-closeup-mounted.png`) : détails PBR `1024×1024` nets sous l’éclairage cel-shading, lunettes/yeux de Mahdi propres, cimeterre court courbe 42 cm fidèle au concept art, expressions faciales lisibles (sourire de Mahdi neutralisé), et après polish v2 tunique 4-os de Cassim drapée naturellement sur la selle sans triangle noir étiré ni évasement horizontal excessif.
  - Showroom ennemis (`showroom-lineup-front.png`, `showroom-closeup-enemies.png`) : cuirs sombres, normal maps, prise à deux mains du chef et hache lourde du sbire nets et lisibles.
  - Playthrough (`scene11-16-captain-draw.png`, `scene11-18-protect.png`, `battle-action.png`, `scene12-24-reveal.png`, `scene12-30-support.png`, `scene12-33-departure.png`) : cadrages propres, entaille lisible en Scène 1.2, zéro collision rocher.
- **Revue vidéo (vidéos `.webm` lues via `read_file`, une par tour) :**
  - `heroes/showroom-motion.webm` (`10,03 Mo`, 30 fps) & `heroes-v2/showroom-motion.webm` (`5,48 Mo`, 30 fps) : locomotion ancrée sans dérive des pieds, dialogues Rokoko expressifs, garde basse du cimeterre dans `RokokoCalame`/`ProtectMahdi`, tunique 4-os propre en combat et en monte.
  - `enemies/showroom-motion.webm` (`5,77 Mo`, 30 fps) : `ApproachSheathed`, `DrawGreatSword`, `Attack`, `LeapBack`, `Dodge`, `Hit` et `Defeat` (genou au sol) fluides et lisibles sur les deux ennemis.
  - `playthrough/battle.webm` (`6,37 Mo`, 30 fps) : enchaînement complet du combat Focus Time Battle avec levée verticale lourde de la hache (`00:17`), frappes ancrées, cimeterres courbes et `Defeat` propre.
- **Prochaine action :** Démarrer **Phase 4 (PRIORITÉ #1B)** — `4.1` (`src/engine/animation/CharacterAnimator.ts`), `4.2` (`FootPlacementIK.ts` & `LookAtController.ts`), `4.3` (`CharacterAnimator.test.ts`).

### Session 6 — 22 décembre 2026 (Phase 4, moteur d’animation Three.js)

- **4.1** — `src/engine/animation/CharacterAnimator.ts` pilote les modes locomotion, combat et cinématique, les fondus en S de 160 à 280 ms, la phase commune des foulées, les événements de pas, de contact et de fin, l’inclinaison en virage et `freeze(durationSec)`. `TurnClips.ts` transfère le pivot du bassin à l’acteur au-delà de 50° à l’arrêt. Les deux prises inversées du chef sont réorientées d’après leur rotation mesurée, sans modifier les GLB. `FacialAnimation.ts` gère les clignements décalés, les expressions et la bouche. La durée de parole est estimée à 16 caractères par seconde, sans synchronisation phonétique audio.
- **4.2** — `FootPlacementIK.ts` réutilise `BalaGroundContact` pour adapter les pieds au maillage `WalkableGround` et conserver les appuis au repos. `LookAtController.ts` répartit le regard entre tête, cou et torse (55/25/20 %). Les corrections sont restaurées avant le mixage suivant. Les contacts scénarisés et la monte gardent leurs propres contraintes.
- **Intégration** — `DesertScene.ts`, `BalaOpeningScene.ts`, `BalaBattleScene.ts`, `BalaWoundActing.ts`, `BalaWoundJourney.ts` et `BalaWoundRetreat.ts` utilisent le moteur commun. Le regard suit la cible en commande. Le combat conserve son horloge d’impact. `index.html` déclare une icône vide après deux 404 sur `/favicon.ico` confirmées sur la prévisualisation de production.
- **4.3 et tests automatisés** — Trois suites dans `src/engine/animation/` et adaptation de `BalaBattleScene.test.ts`, `BalaCinematicProps.test.mjs`, `balaRigs.test.mjs`. Les pivots dans les deux sens sont contrôlés sur les quatre GLB humains. `npm.cmd test` réussit avec 177 tests dans 20 fichiers. `npm.cmd run build` réussit. Les six GLB de `dist/models/` ont les mêmes empreintes que les exports de `public/models/`. Avertissements non bloquants sur la taille du JS et le shader WebGL X3595.
- **Parcours** — `Inspect-Visuals.mjs --mode playthrough --sequences scene11,battle,scene12 --fail-on-collision` a relevé 2 595 mesures sans pénétration ni marge inférieure à 35 cm sur le serveur de développement. Un second parcours via Vite preview sur le build a produit 41 PNG et 3 WebM sans erreur console, page ou HTTP après correction de l’icône. La sonde de collision dépend de l’instrumentation du serveur de développement, elle ne mesure rien sur le build.
- **Inspection statique** — Contrôle des captures de la halte, du dégainé, de la protection, du combat, du soutien et de la main sur la selle. Comparaison avec les concepts des personnages et les storyboards des actes 2 et 3. La caméra actuelle laisse parfois un combattant au premier plan et le plan de la blessure reste à resserrer en phase 5.
- **Revue vidéo** — Ajout du parcours reproductible `node scripts/project/Inspect-Visuals.mjs --mode showroom --animator --actors cassim --clips Walk,Run`. La pose initiale est maintenue 2 s pour absorber le retard de démarrage de l’encodeur. Les horodatages du dernier WebM ne présentent plus d’intervalle supérieur à 100 ms pendant le mouvement. Inspection de face et de profil des passages repos → marche → course → marche → repos et des deux pivots. Les vidéos du showroom et des scènes 1.1, combat et 1.2 ont été décodées localement dans Chrome et examinées par planches chronologiques. L’outil `read_file` n’était pas disponible. La revue visuelle continue à vitesse réelle reste à confirmer. Captures temporaires sous `%TEMP%/djinns-p4-review/` (dossiers `locomotion` et `production`).
- **Suite** — Commencer par 5.1. Brancher `locomote(speed, heading)` sur la marche jouable en 5.2 et synchroniser le gel à l’impact avec l’horloge du combat en 5.3. Les chorégraphies de monte et de blessure restent à reprendre en 5.4.

### Session 7 — 22 décembre 2026 (Phase 5, route de Bala et gestion de l’équipe)

- **5.1** — `src/core/party/management.ts`, `PauseMenu.tsx` et `pauseMenu.css` gèrent les six entrées, la sélection des frères, les quatre emplacements et le filtrage des liens. L’aperçu du chapitre 3 utilise un inventaire de démonstration isolé du combat. Il est actif par défaut dans l’accès direct à l’exploration. Les personnages commencent à pleine santé, les remèdes et les aptitudes de combat sont consultables. La sauvegarde locale conserve la position de Cassim, les liens des deux frères et le mode aperçu. Vite autorise le chemin réel des concepts lorsque le dossier miroir est une jonction.
- **5.2** — `App.tsx`, `TitleScreen.tsx`, `RoadHUD.tsx`, `theme.css`, `opening.ts`, `road.ts`, `desertColliders.ts`, `DesertScene.ts` et `BalaExplorationPhase.ts` relient l’arrivée à pied, la marche libre, Mahdi, la borne, la halte et l’embuscade. L’accès Cinématiques conserve l’arrivée à dos de dromadaire et enchaîne les scènes sans combat.
- **5.3** — `BalaBattleCamera.ts`, `BalaBattleScene.ts`, `SlashTrail.ts` et `BattleSmoke.tsx` cadrent le combattant actif et sa cible, limitent les occultations et pilotent les impacts de 48 à 78 ms, les traînées, les approches et les replis.
- **5.4** — `BalaCinematicProps.ts`, `BalaOpeningScene.ts`, `BalaOpeningCamera.ts`, `BalaWoundActing.ts`, `BalaWoundJourney.ts` et `BalaWoundCamera.ts` ajustent les longes, les expressions, les focales, le soutien et la monte. Réutilisation des clips Blender de phase 3 et des contraintes de contact pour la main retenue. Aucun GLB modifié.
- **5.5 et tests automatisés** — Suites de gestion, route, ouverture, caméra et scène de bataille, accessoires et rigs. Les contrôles de course, de retargeting et de squelettes lisent directement les GLB livrés. Quatre cas redondants sur archives ont été retirés. `npm.cmd test` réussit avec 186 tests dans 22 fichiers. `npm.cmd run build` réussit avec six GLB identiques octet pour octet à ceux de `public/models/`. Avertissements de taille du bundle et de shader WebGL X3595.
- **Parcours** — En développement, `Inspect-Visuals.mjs --mode playthrough --fail-on-collision` relève 3 029 échantillons sans pénétration ni marge sous 35 cm. La sonde ne collecte pas de positions en production. Le parcours de Nouvelle Partie à la fin de la scène 1.2 sur Vite preview a produit 42 PNG, quatre WebM du canvas et une capture Playwright avec interface, sans erreur console, page ou HTTP. L’accès Cinématiques a produit 37 PNG et deux WebM du canvas après correction du cadrage. Dans Exploration & Menus, contrôle clavier et souris du tiroir, changement de héros, sauvegarde puis chargement avec coordonnées de test près de la borne, examen et retour à la route. L’accès direct au combat atteint la victoire sans erreur navigateur. Pas d’essai sur manette physique.
- **Inspection des poses** — Contrôle des captures du showroom et du jeu. Recul de la caméra en course pour garder les pieds de Mahdi visibles. Correction du cadrage sur sa tête à `fresh-start` et `offscreen` confirmée par projection dans le test de rig et nouvelles captures. Entaille lisible sur `scene12-24-reveal.png`. Vérification des poses de protection, de combat, de soutien et de monte et de la main sur la selle. En portrait 390 × 844, correction du visage tronqué de Cassim et du sélecteur des héros, puis nouvelle capture.
- **5.6 en attente** — Les quatre vidéos du premier parcours de production ont été décodées localement dans Chrome et examinées par images espacées de 1,65 s. La session ne restitue que des images fixes. La cadence, les raccords, les contacts brefs et le mouvement à vitesse réelle restent à vérifier. Captures temporaires sous `%TEMP%` dans `djinns-p5-built` (parcours complet avant recadrage), `djinns-p5-cinema` (plans corrigés), `djinns-p5-portrait` (menus corrigés), `djinns-p5-battle` (combat direct) et `djinns-p5-show` (showroom). Les fichiers `page@*.webm` des parcours de production incluent l’interface. Rejouer chaque correction avant de cocher 4.4 et 5.6.

### Complément de revue du 22 décembre 2026 — Video Understanding

- Six WebM examinés par échantillonnage horodaté. Dans `djinns-p5-cinema/scene11.webm`, les mains se rejoignent sur la longe vers 21,6 s alors que Mahdi regarde déjà vers la route. Entre 26,35 et 26,95 s, il relève et tourne rapidement la tête dans le cadre. Dans `scene12.webm`, contrôle de la montée entre 18 et 22 s puis de la main qui glisse et que Cassim retient entre 33 et 34,33 s. Aperçus de la marche, du menu avec interface, de la borne et des pivots en showroom.
- Dans `djinns-p5-battle/battle.webm`, une demande à 30 images/s de 2,35 à 2,85 s fournit 15 échantillons dont 4 images distinctes. Les horodatages du fichier confirment un écart de 256 ms entre 2,635 et 2,891 s. Le fichier du showroom `djinns-p5-show/showroom-animator.webm` présente un trou de 5,255 s après 0,392 s. Ces lacunes ne permettent pas de conclure sur la fluidité du jeu lui-même.
- **4.4 et 5.6 ouvertes.** Refaire en priorité les captures du showroom et des impacts avec contrôle de la cadence enregistrée, puis revoir le mouvement en lecture continue. L’outil livre des images horodatées et les six vidéos sont muettes.

### Session 8 — 22 décembre 2026 (capture à 30 images/s)

- **Outil** — `scripts/project/Inspect-Visuals.mjs` utilise par défaut `--capture deterministic`. `frameCapture.mjs` avance les horloges du navigateur, les appels de rendu et les temporisations du jeu par pas de 1/30 s. FFmpeg reçoit chaque image dans l’ordre. Le mode `--preview` filme le build avec l’interface et sans son. Le jeu et les GLB restent inchangés.
- **Validation** — `webmTiming.mjs` lit les blocs vidéo et contrôle le nombre d’images, la durée et les horodatages. Avec `DJINNS_CAPTURE_TEST=1`, 195 tests réussis dans 24 fichiers, dont l’encodage et le décodage de 300 images numérotées en 10 s sans omission ni répétition. Build réussi. Le mode `--capture realtime` reste disponible pour observer les ralentissements pendant l’enregistrement.
- **Résultats** — Sous `%TEMP%/djinns30-build/`, parcours de production à 768 × 432, 43 PNG, aucune erreur console, page ou HTTP. Les quatre WebM contiennent 2 847 images sur 2 847 attendues, avec un intervalle maximal de 34 ms. Exploration et menus 329 images, scène 1.1 830, combat 618, scène 1.2 1 070. Dans `%TEMP%/djinns30-show/showroom-animator.webm`, Cassim à 1280 × 720 sur 270 images en 9 s. Le test comparatif en temps réel présente un trou de 5,211 s.
- **Inspection** — Video Understanding indique 30 images/s sur les cinq vidéos. Échantillonnage des déplacements, menus, dialogues, pivots, soutien et départ. Les 15 images extraites de `battle.webm` entre 1,77 et 2,27 s sont distinctes. Ces relevés ne mesurent pas les performances en temps réel. Les revues continues 4.4 et 5.6 restent ouvertes.

### Session 9 — 22 décembre 2026 (6.1 · Diagnostic des animations)

- **Captures** — Huit WebM à 30 images/s sous `%TEMP%` dans `djinns30-build`, `djinns30-show`, `djinns30-arrival` et `djinns30-alt`. Les deux prises complémentaires couvrent l’arrivée montée et un combat avec changement de cible, aptitude, garde et remède.
- **Tests** — 195 tests réussis dans 24 fichiers avec `DJINNS_CAPTURE_TEST=1`, dont le contrôle du compteur d’images dans Chrome. Build de la session 8 réutilisé. Aucun changement de code en 6.1.
- **Inspection des poses** — Video Understanding et extraction des images ciblées du build. Deux parcours instrumentés de 2 847 images chacun en développement. [Douze planches et diagnostic](ANIMATION_AUDIT.md) et [mesures par image](animation-audit/mesures.csv) conservés. Les ruptures prioritaires concernent les retournements de tête, la disparition de Mahdi en combat et le dégainé de Cassim.
- **Mouvement continu** — Examen par échantillons, avec des séquences image par image. La lecture à vitesse normale reste à effectuer.

### Session 10 — 22 et 23 décembre 2026 (6.2 et 6.3)

- **6.2** — Cycle de marche initial dans `BalaExplorationPhase`, reprise après arrêt bref dans `CharacterAnimator`, appuis alternés à l’arrêt dans `FootPlacementIK` et pivot soutenu dans `BalaGroundContact` et `BalaWoundActing`.
- **6.3** — Variante de repos des frères et orientation relative au torse dans `BalaCinematicActing`. Sourire et réaction à la voix dans `BalaOpeningScene`. Regard vers la selle et maintien de la pose jusqu’à la coupe dans `BalaWoundActing` et `BalaWoundScene`. GLB et clips sources inchangés.
- **Tests** — 199 tests réussis dans 24 fichiers avec `DJINNS_CAPTURE_TEST=1`. Tests ajoutés ou complétés dans `balaRigs.test.mjs`, `CharacterAnimator.test.ts` et `FootPlacementIK.test.ts`. Build de production `index-rpupRSxD.js` réussi avec avertissement de taille du bundle. Les six GLB de production correspondent aux fichiers publics par SHA-256.
- **Inspection des poses** — [Cinq planches et mesures](ANIMATION_AUDIT.md#corrections-62-et-63). Prises à 30 images/s sous `%TEMP%/djinns30-validated63` (parcours de 2 847 images) et `%TEMP%/djinns30-turn63` (arrêts et changement de direction, 218 images). Aucune erreur de console, de page ou HTTP. Comparaison avec le regard désactivé sur le code initial, puis mesure des corrections dans le navigateur.
- **Mouvement continu** — Video Understanding et extractions ciblées fournissent des images fixes. Revoir à vitesse normale le départ, les arrêts, le virage, la plaisanterie, la menace, le pivot et le soutien jusqu’à la coupe avant de cocher 6.2 et 6.3.

### Session 11 — 23 décembre 2026 (6.4 et 6.5)

- **6.4** — Mahdi suit la longe avant de relever la tête. Cassim tire Mahdi à couvert et dégaine pendant la traction. La caméra suit leur déplacement.
- **6.5** — La caméra conserve les combattants au premier plan et cadre le calame de côté hors mode de réduction des mouvements. Ajustement de la portée, des étincelles et du recul sur les deux cibles.
- **Vérifications** — 203 tests sur 24 fichiers avec capture activée. Build de production réussi (index-fLZX40Hl.js), avertissement de taille du JavaScript. Les six GLB livrés correspondent aux fichiers publics.
- **Poses** — [Cinq planches et relevés](ANIMATION_AUDIT.md#corrections-64-et-65). Parcours complet à 30 images/s puis nouvelles prises sur les deux cibles après ajustement du recul.
- **Mouvement continu** — Aucun passage visionné en continu à vitesse réelle. Revoir la remise de longe, la traction et le dégainé, les changements de caméra en combat et les deux frappes avant de clôturer.

### Session 12 — 23 décembre 2026 (6.6)

- **Scène 1.2** — [Relevés et vues comparatives](ANIMATION_AUDIT.md#corrections-66). Conservation de la pose à la coupe, appui à l’étrier, déplacement de Cassim, transfert sur la selle, découverte de l’entaille et rattrapage du poignet.
- **Capture** — Le test de compteur a observé l’image 189 à la place de 190 pendant deux parcours concurrents. Le script redemande une fois une capture identique sans avancer le temps simulé. Un test couvre la répétition accidentelle et la pause volontaire.
- **Vérifications** — 204 tests réussis, contrôle de 300 images inclus. Build de production index-Cg475PAe.js réussi avec avertissement de taille du JavaScript. Les six GLB du build sont identiques aux sources publiques.
- **Inspection** — Extraction de poses et échantillons de Video Understanding. Aucun passage visionné en continu à vitesse réelle. Vérifier en particulier le contact de la main sur la manche et l’appui du pied à la montée avant clôture.

### Décision du 23 décembre 2026 — Validation des mouvements

L’utilisateur prend en charge la validation visuelle finale. Les contrôles vidéo documentés suffisent pour clôturer 4.4, 5.6 et 6.2 à 6.6 côté agent. Cette décision remplace les mentions antérieures de lecture continue obligatoire. Les observations et réserves techniques restent consignées.

### Session 13 — 23 décembre 2026 (6.7 et 6.8)

- **6.7** — Fondu limité au retour à la halte dans `theme.css`. Dans `BalaWoundCamera`, cadrage de la prise au-dessus du dialogue et correction du masquage par le second chameau en portrait. Dans `BalaWoundJourney`, trajectoires des mains et orientation du poignet corrigées. Les huit contrôles des surfaces en scène ne détectent plus les intersections de V01.
- **6.8** — Ajout du mode `--capture benchmark` à `Inspect-Visuals.mjs` et du relevé par phase dans `frameMonitor.mjs`. Deux parcours du build final à 1280 × 720, sans enregistrement. [Résultats et limites](ANIMATION_AUDIT.md#performances-à-720p).
- **Tests et build** — 206 tests réussis dans 25 fichiers, dont les contrôles Chrome du fondu et des 300 images numérotées. Build de production `index-BGkwEYT4.js` réussi avec avertissement de taille du JavaScript. Six GLB vérifiés.
- **Vidéos et poses** — Quatre WebM en paysage et une reprise de la scène 1.2 en portrait, 30 images/s. Vérification par échantillons de Video Understanding, planches et mesures. Couverture de 4.4 et 5.6 détaillée dans [le bilan](ANIMATION_AUDIT.md#bilan-68). Validation finale à vitesse réelle par l’utilisateur.

### Session 14 — 23 décembre 2026 (mains)

Correction de la flexion des doigts dans les quatre sources Blender, leurs scripts de génération et leurs GLB. Ajustement des poignées, du dégainé, de la remise de la rêne et du rattrapage du poignet. [Mesures et comparatifs](ANIMATION_AUDIT.md#prises-et-doigts-après-la-phase-6). Les 210 tests passent et le build de production `index-CIbPaOtj.js` réussit avec l’avertissement de taille du JavaScript.
