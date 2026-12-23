# Plan Directeur de Refonte — Djinns (Visual, Animation & Staging Overhaul)

> **Statut :** Phases 0 à 5 validées le 21 décembre 2026. Audit 6.1 demandé le 22 décembre 2026. Étapes 6.2 et 6.3 demandées le 22 décembre. Étapes 6.4 à 6.8 demandées le 23 décembre. Phase 6 réalisée et contrôlée par l’agent. La validation visuelle finale revient à l’utilisateur.
> **Référence d’audit :** Voir [AUDIT.md](AUDIT.md) pour le détail des causes racines et de l’inventaire.  
> **Suivi d’exécution :** Voir [PROGRESS.md](PROGRESS.md) pour l’état exact étape par étape.

---

## Décisions utilisateur confirmées

1. **Skills et revue visuelle.** Capturer et examiner les mouvements en jeu selon la [procédure QA](../.agents/skills/djinns-qa-playtesting/SKILL.md#revue-du-mouvement-continu). Répéter ce contrôle après correction. L’examen des vidéos par images suffit pour clôturer la revue de l’agent. L’utilisateur assure la validation visuelle finale. La synchronisation automatique remplace la procédure manuelle Google Drive dans `djinns-game-design`.
2. **Arme de Mahdi** : Validé — remplacer le Bowie occidental de 63 cm (`dagger.glb`) par un **cimeterre court courbe arabe** (~42 cm) fidèle à `references/concept-art/Character - Art - Mahdi.jpeg`, `Menu - principal.jpeg` et `GDD.md §2.6.2`.
3. **Périmètre personnages** : Concentrer 100 % du rigging et des animations sur les **personnages vus dans la vertical slice** (`Cassim`, `Mahdi`, `Chef d’Al Ras`, `Sbire à la hache` + `Dromadaire`). Ne **pas** rigger `Lina` ni `Karb` maintenant (archiver leurs GLB bruts dans `sources/3d/meshy-originals/` pour plus tard).
4. **Marche jouable & menus de gestion** : Intégrer une **courte marche jouable** dans *Nouvelle Partie* (permettant de tester locomotion + **menus de gestion** fidèles à `Menu - principal.jpeg`, `Menu - lien d'âme.jpeg` et `GDD.md §4.1.2`), plus des accès rapides de test sur l’écran titre (`Exploration & Menus`, `Combat — Focus Time Battle`, `Cinématiques`).

---

## Contraintes techniques & pièges critiques

1. **Windows PowerShell 5.1** : Ne pas utiliser `&&` ou `||` (utiliser `;` et vérifier `$LASTEXITCODE`). Utiliser `npm.cmd` et `"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --disable-autoexec --python-exit-code 1 --python <script> -- <args>`.
2. **API Actions Blender 5.3** : Blender 5.3 utilise les *Slotted Actions* : les courbes sont dans `action.layers[0].strips[0].channelbag(slot).fcurves` (pas `action.fcurves`). Utiliser `BEZIER` (`AUTO_CLAMPED`) pour les animations clés et `LINEAR` uniquement sur les bakes denses 30/60 i/s.
3. **Préserver les Normal & Roughness Maps Meshy avant d’archiver les GLB bruts** :
   - Déplacer les bruts Meshy (`cassim.glb`, `mahdi.glb`, `al-ras-man1.glb`, `al-ras-man2.glb`, `Calame.glb`, `Cassim-sword.glb`, `al-ras-sword.glb`, `al-ras-scabbard.glb`, `al-ras-stiletto.glb`, `hache.glb`, `dagger.glb`, `Lina.glb`, `Karb.glb`) vers `sources/3d/meshy-originals/` et les exports obsolètes/doublons (`ifrit.glb`, `*-opening.glb`, `*-retargeted.glb`, `*-bala.glb`) vers `sources/3d/archives/`.
   - Ne conserver dans `public/models/` que les **6 GLB actifs** (`cassim-mixamo.glb`, `mahdi-mixamo.glb`, `al-ras-leader-mixamo.glb`, `al-ras-axe-mixamo.glb`, `bala-camel.glb`, `bala-road.glb`).
   - Re-lier les normal maps et metallic/roughness maps depuis `sources/3d/meshy-originals/` (UV identiques 1:1) et mettre à jour `scripts/blender/opening_export.py` pour **conserver** `Normal`, `Metallic` et `Roughness` (redimensionnés à `1024×1024` max).
4. **Outlines sans `scale()` uniforme** : Ne jamais utiliser `outline.scale.setScalar()`. Calculer des normales soudées moyennées (`aSmoothNormal`, tolérance position `1e-4`) dans `SkinnedOutline.ts` au chargement et extruder dans le vertex shader après `#include <skinning_vertex>` sur un `THREE.SkinnedMesh` lié au même `skeleton`.
5. **Vidéo en jeu.** Enregistrer les passages à valider avec `Inspect-Visuals.mjs` ou un autre outil de capture vidéo. Choisir le cadrage, la cadence et le découpage selon le mouvement à examiner et les capacités du lecteur. Stocker les captures temporaires hors dépôt.
6. **Tests & build** : Mettre à jour les tests qui dépendaient des anciens GLB/caméras (`cassimRun.test.mjs`, `cassimRetargeted.test.mjs`, `balaRigs.test.mjs`, `BalaCinematicProps.test.mjs`, `BalaBattleCamera.test.ts`, `BalaBattleScene.test.ts`, `opening.test.ts`). `npm.cmd test` et `npm.cmd run build` doivent passer à 100 % à chaque phase intégrée.

---

## Architecture des phases

### Phase 0 — Hygiène des assets, Inspecteur Multimodal & Évolution des Skills
- **0.1 Hygiène `public/models/` → `sources/3d/`** : Archivage des bruts Meshy (`sources/3d/meshy-originals/`) et exports obsolètes/doublons (`sources/3d/archives/`), mise à jour des chemins dans les scripts Blender existants.
- **0.2 Script `scripts/project/Inspect-Visuals.mjs`** :
  - Mode `--mode showroom` — vues des modèles chargés et extraits multi-angles de clips pour isoler les poses et les déformations.
  - Mode `--mode playthrough` — captures des séquences atteintes dans le jeu, avec les erreurs navigateur et les collisions relevées. Confirmer les actions effectivement jouées avant de compter une séquence dans la revue.
- **0.3 Refonte des skills `.agents/skills/*/SKILL.md`** :
  - `djinns-animation-retargeting`, `djinns-rigging-animation`, `djinns-rigging-skinning`, `djinns-blender-threejs`, `djinns-environment-creation`, `djinns-qa-playtesting`, `djinns-gameplay`, `djinns-menu-ui`, `djinns-game-design`.

### Phase 1 — Rendu Cel-Shading Moderne & Post-Processing (*SMT V* / *Persona 5*)
- **1.1 `src/engine/rendering/DjinnsCelMaterial.ts`** :
  - Enhancement `onBeforeCompile` (compatible skinning, morphTargets, normalMap, roughnessMap, vertexColors, shadowMap, fog) : rampe toon 3 paliers anti-aliasée (`fwidth`), plancher d’ombre chromatique chaud/indigo (fini le noir bouché sur cuirs/cheveux), adoucissement des normales faciales (proxy sphérique tête), rim light Fresnel directionnel chaud (modulable Focus/Calame), spéculaire toon franc piloté par roughness.
- **1.2 `src/engine/rendering/SkinnedOutline.ts`** :
  - `computeSmoothNormals(geometry)` → attribut `aSmoothNormal`.
  - `attachCelOutline(mesh, options)` fonctionnant sur `THREE.SkinnedMesh` (lié au même `skeleton`) et `THREE.Mesh`, extrusion en vertex shader compensée en espace écran (`uOutlineWidth`) et teintée par l’albédo assombri (encre sépia/nuit fine).
- **1.3 `src/engine/rendering/DjinnsPostPipeline.ts`** :
  - `EffectComposer` + `RenderPass` + passe combinée **Depth/Normal Crease Outlines (décor) + Contact AO** + **`UnrealBloomPass` sélectif HDR** (seuil `0.92`, uniquement sur Calame, étincelles, Focus) + color grading chaud + `OutputPass` (adaptatif mobile `compactRendering`).
- **1.4 Intégration `modelLoader.ts` / `celShader.ts` / `DesertScene.ts`** et tests `src/engine/rendering/rendering.test.ts`. Vérifier le rendu dans la scène de jeu et utiliser le showroom pour isoler les défauts de matériaux ou de contours.

### Phase 2 — Environnement Route de Bala, Cimeterre de Mahdi & Dromadaire
- **2.1 `scripts/blender/build_mahdi_scimitar.py`** → `sources/3d/mahdi-scimitar.glb` (cimeterre court courbe arabe ~42 cm, ~1 200 tris, UV + normal/roughness) + helper de décimation propre avec conservation des normal maps pour `Calame.glb` (`~2,6k tris`) et `Cassim-sword.glb` (`~3k tris`).
- **2.2 `scripts/blender/build_bala_camel.py`** → `public/models/bala-camel.glb` :
  - Palette cuir/laine/laiton lisible en cel-shading, ajout des sacoches/paquetages caravaniers derrière la selle (sans bloquer la double monte), et **bake des clips `CrouchDown` / `CrouchIdle` / `StandUp`** sur l’armature du dromadaire (suppression des pattes tordues de `CrouchingDromedary.ts`).
- **2.3 `scripts/blender/build_bala_road.py`** → `public/models/bala-road.glb` + manifeste de collisions `src/core/exploration/desertColliders.ts` :
  - Route canyon de ~120 m structurée en 3 zones : piste d’exploration (`z = +30..0`, falaises stratifiées, arches/rochers, borne milliaire de Bala, arbustes & herbes sèches), halte ombragée (`z = -2..-17`, alcôve rocheuse, bosquet d’acacias, piquet caravanier, couloir d’embuscade dégagé sans aucune collision rocher), et arène de combat plane dégagée.
  - Textures stylisées `1024×1024` générées et packées dans Blender (`Albedo` + `Normal` sable ridé, piste battue, grès stratifié).
- **2.4 Ciel azur → or, brouillard bicolore & horizon de Bala** (`DesertScene.ts`, `BalaSkyline.ts`, `BalaVistaTerrain.ts`) + **vérification visuelle en jeu**.

### Phase 3 (PRIORITÉ ABSOLUE #1A) — Rigging, Skinning, Morphs Faciaux & Pipeline d’Animations Blender
- **3.1 `scripts/blender/opening_export.py` & `scripts/blender/djinns_rig_pipeline.py`** :
  - Restauration des normal/roughness maps Meshy (1024px) sur les 4 personnages et leurs armes.
  - Os `ForeArmTwist.L/R` (suppression du candy-wrapper twist).
  - Refonte tunique de Cassim : **4 os articulés `CoatFront.L/R` + `CoatBack.L/R`** pilotés avec dégagement cuisses/selle (zéro triangle étiré en selle ou en fente).
  - **Shape Keys faciaux** (`blink`, `mouth_talk`, `expr_serious`, `expr_pain`, `expr_smile`) sur Cassim, Mahdi et le Chef (neutralisant le sourire figé de Mahdi en danger/douleur !).
  - Retargeteur 3-axes complet (Swing + Twist + Clavicle droop) pour transférer proprement Mixamo + Rokoko `*_mixamo.fbx` sur T-pose et A-poses.
  - Lissage temporel du bassin + Foot-Lock IK au bake (remplaçant le `ground_pose` saccadé et le `RunFit` trop rigide).
- **3.2 Bakes complets des 4 personnages** (`bake_cassim.py`, `bake_mahdi.py`, `bake_al_ras_leader.py`, `bake_al_ras_axe.py`) remplaçant les 37 clips procéduraux `LINEAR` :
  - **Locomotion & Transitions** : `Idle`, `IdleVariant`, `WalkStart`, `Walk`, `WalkStop`, `RunStart`, `Run`, `RunStop`, `TurnLeft90`, `TurnRight90`.
  - **Dialogues (Rokoko `*_mixamo.fbx`)** : `TalkCalm`, `TalkEmphatic`, `TalkArmsCrossed` (Cassim), `TalkUpbeat`, `TalkShrug` (Mahdi).
  - **Combat complet** : `DrawWeapon`, `BattleIdle` (100 % mocap dynamique), `FocusLoop`, `DashIn`, **`LeapBack`** (remplaçant la marche arrière glissée), `Attack` (poids et récupération préservés, hache lourde 42 frames), `Ability` (`RokokoCalame` nettoyé sans épée derrière l’oreille), `Guard`, `Brace`, `Block`, `Dodge` (vrai pas latéral avec appuis), `Hit`, `Defeat` + `DefeatLoop` bas au sol, `Item`, `Victory`.
  - **Cinématiques & Montures co-animées dans Blender** : `RideIdle/Trot/Gallop` (amortissement synchronisé au dromadaire), `MountCamel*` / `DismountCamel`, `ProtectMahdi` / `ProtectedStepBack` (lame basse dégagée de la tête), `WoundStumbleKneel` / `WoundRevealFlank` / `WoundArmGiveOut` + `CrouchInspectWound` / `CatchShoulders` / `SupportedWalkLoop` + `BattleWound` élargie et lisible sur le flanc de Mahdi.
- **3.5 Revue du mouvement.** Enregistrer les clips en jeu et examiner les vidéos, avec plusieurs angles quand le geste le demande. Vérifier leurs raccords, le skinning et les contacts. Capturer et revoir les corrections selon la procédure QA.

### Phase 4 (PRIORITÉ ABSOLUE #1B) — Moteur d’Animation Three.js (`src/engine/animation/`)
- **4.1 `src/engine/animation/CharacterAnimator.ts`** :
  - Machine à états hiérarchique, crossfades en courbe S (`0.16s–0.28s`), synchronisation de phase `Walk ↔ Run`, déclenchement automatique `TurnLeft90/TurnRight90` à l’arrêt si écart > `50°`, inclinaison en virage, clignements automatiques, morphs faciaux (`setExpression`, `setSpeaking`), *hit-stop* (`freeze(durationSec)`) et événements de phase typés.
- **4.2 `src/engine/animation/FootPlacementIK.ts` & `LookAtController.ts`** :
  - Foot-IK sur relief `WalkableGround` + foot-pinning à l’arrêt ; regard multi-articulations étagé (Tête 55 % → Cou 25 % → Torse 20 %).
- **4.3 Tests unitaires** `src/engine/animation/CharacterAnimator.test.ts`.
- **4.4 Revue du moteur intégré.** Capturer en jeu et examiner sur vidéo les raccords repos, marche et course, les pivots, le regard et les gestes affectés dans les scènes 1.1, combat et 1.2. Vérifier les retours indésirables en pose de repos, les bras et les rotations tête-cou. Capturer et revoir les passages corrigés, puis consigner la couverture réelle avant de clôturer la phase.

### Phase 5 — Marche Jouable, Menus de Gestion, Caméra Combat GDD & Refonte Cinématiques
- **5.1 Menus de Gestion (`src/core/party/management.ts`, `src/ui/PauseMenu.tsx`, `pauseMenu.css`)** :
  - Fidèle à `Menu - principal.jpeg`, `Menu - lien d'âme.jpeg` et `GDD.md §4.1.2` : colonne gauche arabesque lapis/or à 6 onglets (`Aptitudes`, `Items`, `Lien d'âme`, `Djinns`, `Charger/Sauvegarder`, `Paramètres`) qui **se replie complètement** dans les sous-menus, barre supérieure `[L1/Q] Titre [R1/E]` + sélecteur héros `[CASSIM] [MAHDI]` (`L2/R2` ou `1/2`), pile verticale 4 emplacements du Lien d’âme avec tiroir filtré (avec mode Aperçu Prototype Ch. 3 activable / actif par défaut en mode Exploration & Menus) + sauvegarde `platformStorage` + tests `management.test.ts`.
- **5.2 Marche jouable & Écran Titre (`src/core/exploration/opening.ts`, `src/engine/BalaExplorationPhase.ts`, `TitleScreen.tsx`, `App.tsx`)** :
  - Flux `Nouvelle Partie` : courte intro arrivée → **Marche jouable dans le canyon (`z ≈ +22 → -7.5`) avec Mahdi compagnon qui suit Cassim**, borne de Bala examinable, `PauseMenu` ouvrable (`Tab`/`M`/`Start`/bouton) → Scène 1.1 à la halte (dialogues intacts) → Combat → Scène 1.2 → Fin.
  - Écran titre avec `Nouvelle Partie` + accès directs : `Exploration & Menus`, `Combat — Focus Time Battle`, `Cinématiques`.
- **5.3 Combat : Caméra Épaule GDD, Anti-Occlusion & VFX (`BalaBattleCamera.ts`, `BalaBattleScene.ts`, `SlashTrail.ts`, `BattleSmoke.tsx`)** :
  - Caméra de commande derrière l’épaule du combattant actif cadrant la cible (`GDD §2.2.5` / `Combat - Commandes.jpeg`), pivot fluide sur `Gauche/Droite`.
  - Caméra d’action avec anti-occlusion premier plan, *hit-stop* `48–78 ms`, micro-shake, traînées cel-shadées d’épée/Calame, `DashIn` + `LeapBack`, poses `DefeatLoop` basses hors axe.
- **5.4 Refonte Scènes 1.1 & 1.2 (`BalaOpeningScene.ts`, `BalaOpeningCamera.ts`, `BalaWoundScene.ts`, `BalaWoundCamera.ts`)** :
  - Trajectoires validées à `> 0,35 m` de tout `RockCollider`, longes fines naturelles, focales cinématographiques `50–70 mm` sur les gros plans, expressions faciales synchronisées par réplique, gros plan `entaille` lisible (Storyboard Acte 3 Panel 3), soutien/montée en selle/main retenue sur clips Blender propres.
- **5.5 Tests et build.** Mettre à jour la suite, exécuter `npm.cmd test` et `npm.cmd run build` et vérifier les six GLB dans `dist/models/`.
- **5.6 Revue finale du mouvement.** Capturer sur le build la marche et les menus, les scènes 1.1 et 1.2 et le combat. Examiner la vidéo selon la procédure QA. Examiner les transitions et les plans concernés, capturer et revoir les corrections, puis consigner la couverture dans `PROGRESS.md`.

### Phase 6 — Finition des animations et validation cinématographique

- **6.1 Audit à 30 images/s.** Établir un [état initial illustré](ANIMATION_AUDIT.md) avec les temps locaux, les mesures, la gravité et les critères de reprise. Distinguer les défauts visibles des hypothèses.
- **6.2 Locomotion et transitions.** Reprendre la mise en marche des frères et le pivot du soutien (A05, A06). Comparer les trajectoires des avant-pieds au sol sur le départ, les arrêts et les changements de direction.
- **6.3 Regards et expressions.** Isoler les retournements de tête (A01, A02) en comparant les mêmes images avec et sans guidage du regard. Préserver la réaction à la menace et la fatigue.
- **6.4 Scène 1.1.** Raccorder le dégainé, la prise de longe et la protection de Mahdi (A04, A07, A08).
- **6.5 Combat.** Conserver les silhouettes au premier plan et dégager les impacts (A03). Examiner la frappe du calame de côté (V03).
- **6.6 Scène 1.2.** Rejouer le soutien après 6.2 et 6.3, puis rendre la poussée vers la selle lisible (A02, A06, A09). Contrôler la main et la découverte de la blessure (V01, V02).
- **6.7 Caméra et interface.** Revoir le fondu de prise de contrôle et le cadrage avec sous-titres (A10, A11).
- **6.8 Validation.** Rejouer les parcours sur le build, vérifier les tests, les performances en temps réel et les vidéos des mouvements. Consigner la couverture de 4.4 et 5.6 et les éventuels écarts restants.

Pour chaque correction, comparer les prises avant et après à 30 images/s au même instant du geste, puis examiner le plan avec ses raccords. Conserver les preuves initiales.
