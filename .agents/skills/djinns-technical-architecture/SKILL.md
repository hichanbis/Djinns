---
name: djinns-technical-architecture
description: Définir les frontières TypeScript, React, Three.js et plateforme de Djinns pour un changement transversal, un contrat de données ou une évolution de dépendances.
---

# Faire évoluer l’architecture de Djinns

1. Avant de modifier l’architecture ou les versions, lire la section architecture du [GDD](../../../references/docs/GDD.md), [package.json](../../../package.json), [le verrou de dépendances](../../../package-lock.json), la configuration [TypeScript](../../../tsconfig.json) ou [Vite](../../../vite.config.ts) selon le changement et les consommateurs affectés. Distinguer une cible de feuille de route du comportement livré. Par exemple, [le stockage actuel](../../../src/platform/storage.ts) a un adaptateur Web. Vérifier sa persistance effective avant de proposer un changement de format.
2. Suivre le cycle de vie depuis [App.tsx](../../../src/App.tsx). Garder les règles déterministes et indépendantes du navigateur dans `src/core/`, les scènes et ressources Three.js dans `src/engine/`, l’interface dans `src/ui/` et les entrées, le stockage et l’audio navigateur dans `src/platform/` selon les usages présents. Réutiliser les interfaces existantes quand elles expriment déjà le bon contrat.
3. Pour chaque frontière modifiée, préciser le propriétaire de l’état, ses types, les unités, les transitions, la compatibilité des données et la conduite à tenir en cas d’erreur. Dans l’embuscade, vérifier séparément l’ordre logique, le signal d’impact et la fin de présentation entre [l’état du combat](../../../src/core/battle/ambush.ts), [la scène](../../../src/engine/BalaBattleScene.ts) et [l’application](../../../src/App.tsx).
4. Garder la modification proportionnée. Pour une interface déjà utilisée, migrer et contrôler ses consommateurs, les données existantes et les réouvertures de scène. Pour une dépendance, vérifier sa version résolue, la cible Node du [workflow](../../../.github/workflows/deploy.yml), les tests et le build de production. Rendre le contrat modifié, les choix et les vérifications reproductibles.

Les repères initiaux du projet étaient TypeScript 5.7.x, Vite 6.x, Three.js 0.174.x, React 19.x, Vitest 3.x, Node.js 22 et Blender 5.3.1. Pour toute décision actuelle, vérifier les versions résolues dans le dépôt et celles des outils utilisés.

Pour une optimisation, relever les coûts de géométrie, textures, draw calls, shaders, chargement et mémoire pertinents sur la scène cible. Mesurer sur du matériel représentatif et comparer la qualité visuelle après changement. Chercher une autre approche si le gain implique une perte de fidélité visible au concept ou au rendu cible.
