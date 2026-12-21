---
name: djinns-qa-playtesting
description: Reproduire un défaut ou vérifier un changement dans Djinns avec Vitest, les parcours réels au navigateur et l’inspection des assets dans leur scène de jeu.
---

# Tester et inspecter Djinns (Tests, PNG & Vidéo)

Toute validation importante distingue obligatoirement **trois volets complémentaires** : les tests automatisés, l’inspection statique multimodale et la revue vidéo du mouvement continu. Les tests verts seuls ne suffisent jamais à valider un rendu, une animation ou une mise en scène.

## 1. Tests automatisés & Build

1. Identifier le point d’entrée, la scène et la règle attendue d’après le [GDD](../../../references/docs/GDD.md) et [AGENTS.md](../../../AGENTS.md). Ajouter ou adapter les tests ciblés (`src/core`, `src/platform`, `src/engine`) avant ou pendant la correction.
2. Exécuter la suite complète avec `npm.cmd test` sous Windows (`npm test` ailleurs), puis le build de production avec `npm.cmd run build` (voir [Intégration et build](../djinns-game-integration/SKILL.md#construire-et-prévisualiser)).
3. Vérifier que `dist/models/` ne contient que les GLB actifs du jeu (aucun brut Meshy ni archive obsolète).

## 2. Capture automatisée (`Inspect-Visuals.mjs`)

Utiliser `node scripts/project/Inspect-Visuals.mjs` (Vite embarqué + Chrome headless WebGL D3D11 + `MediaRecorder` VP9 30 fps sans `ffmpeg`, sorties stockées dans un dossier temporaire ou scratch hors dépôt) :
- `--mode showroom` : contrôle des 4 personnages + dromadaire chargés via `modelLoader.ts` (lineup face/dos, gros plans matériaux/visage/selle, vidéo double-angle Face 3/4 + Profil `showroom-motion.webm`, inventaire GLB).
- `--mode playthrough` : parcours complet en jeu (`exploration-menu`, `scene11`, `battle`, `scene12`), captures PNG par plan/menu/combat, vidéos `.webm` par séquence, télémétrie console/HTTP (`0` erreur attendue) et **contrôle anti-collision rochers** (`0` pénétration et marge `> 0,35 m` vérifiée dans `report.json`).

## 3. Inspection statique multimodale (PNG)

1. Ouvrir les captures PNG générées via `read_file` et les comparer directement aux [concept arts et storyboards approuvés](../../../references/concept-art/).
2. Vérifier : silhouettes, proportions, outlines (personnages et décor, zéro fantôme décalé), normal maps et ombres faciales, lisibilité des menus/HUD sur la scène 3D (focus visible, repli de colonne, ciblage), cadrage cinématique (`50–70 mm` sur les gros plans) et continuité des axes entre plans.

## 4. Revue vidéo multimodale du mouvement continu (WebM)

1. Ouvrir chaque vidéo `.webm` (< 16 Mo) via `read_file` en **ne lisant qu’une seule vidéo `.webm` par tour** afin d’éviter toute omission de frames.
2. Contrôler à vitesse réelle : rythme, poids et inertie des attaques/locomotions, appuis des semelles, fluidité des transitions et de la caméra, expressions faciales, absence d’interpénétration d’arme/vêtement/rocher et synchronisation avec les dialogues et la timeline de combat.
3. Si une anomalie visuelle ou de mouvement est observée, la corriger puis re-capturer et ré-inspecter avant de conclure. Consigner séparément dans le bilan et dans `refactoring/PROGRESS.md` : **Tests automatisés**, **Inspection statique** et **Revue vidéo**, en ne rapportant que les vérifications réellement exécutées.
