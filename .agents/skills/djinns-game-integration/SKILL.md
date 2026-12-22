---
name: djinns-game-integration
description: Intégrer code et contenus de Djinns dans leurs points d’entrée de production, construire le jeu Web et vérifier les fichiers d’un déploiement GitHub Pages autorisé.
---

# Intégrer et construire Djinns

## Références et fichiers sources

- Faire valider par l’utilisateur toute nouvelle proposition visuelle avant de l’ajouter à [references/concept-art](../../../references/concept-art/).
- Pour un asset visuel, consigner le concept approuvé, la source éditable lorsqu’elle existe, l’export livré et la scène ou le composant qui l’utilise. Mettre à jour cette correspondance lors du remplacement d’un export.

## Vérifier l’intégration

Relever le diff, les usages des fichiers touchés et leurs dépendances. Vérifier depuis [App.tsx](../../../src/App.tsx) ou la scène concernée les références, les événements, la casse des noms et les chemins d’assets. Conserver l’asset consommé dans `public/` et sa source éditable dans `sources/`. Vérifier les chemins d’assets avec la [configuration Vite](../../../vite.config.ts) pour GitHub Pages.

## Construire et prévisualiser

1. Depuis la racine, utiliser les dépendances du verrou selon [le README](../../../README.md). Pour une livraison de code, attendre la réussite de [la suite complète](../djinns-qa-playtesting/SKILL.md#tests-automatisés-et-build), puis exécuter `npm run build`, ou `npm.cmd run build` sous Windows. [Build.ps1](../../../scripts/project/Build.ps1) exécute la suite puis le build et peut ouvrir la prévisualisation.
2. Vite recrée `dist/` à chaque build. Vérifier que les fichiers attendus sont recopiés depuis `public/`. Utiliser `npm run dev` pendant le développement et `npm run preview` pour servir le build. Ouvrir le point d’entrée normal et vérifier le comportement qui dépend du build. Pour un asset remplacé, vérifier la requête réellement servie et sa correspondance avec l’export livré. Pour un problème de GLB, suivre [Blender–Three.js](../djinns-blender-threejs/SKILL.md).
3. Si la livraison modifie un mouvement, effectuer la [revue du mouvement continu](../djinns-qa-playtesting/SKILL.md#revue-du-mouvement-continu) sur le build. Consigner les passages vus et garder la validation ouverte pour les cas en attente.

## Vérifier la publication GitHub Pages

1. Si la livraison autorise une publication, respecter la séparation des identités dans [AGENTS.md](../../../AGENTS.md) et relever le commit destiné à être publié. Vérifier le [workflow de déploiement](../../../.github/workflows/deploy.yml) et la configuration GitHub Pages indiquée dans [le README](../../../README.md).
2. Si un push déclenche la publication, suivre l’exécution associée à ce commit jusqu’à la réussite des étapes de build et de déploiement. Ouvrir l’URL publiée, entrer dans le parcours concerné et vérifier que les requêtes servent les fichiers attendus pour ce commit. Pour chaque asset remplacé, comparer l’empreinte du fichier public avec celle de l’export livré.
3. Rendre le résultat de la suite et du build, les vérifications de parcours effectivement menées et, lorsque la publication est concernée, le commit, l’URL contrôlée et le résultat du workflow.
