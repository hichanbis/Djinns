---
name: djinns-qa-playtesting
description: Reproduire un défaut ou vérifier un changement dans Djinns avec Vitest, les parcours réels au navigateur et l’inspection des assets dans leur scène de jeu.
---

# Tester Djinns sur ses parcours jouables

## Tests automatisés

1. Identifier la version, le point d’entrée, les entrées, la scène et la règle attendue d’après [le GDD](../../../references/docs/GDD.md) et [AGENTS.md](../../../AGENTS.md). Définir un cas normal et un cas limite qui départage les interprétations. Pour un défaut, relever les étapes et la première différence observable avant de changer le code.
2. Ajouter ou adapter le test près du comportement modifié, notamment dans `src/core`, `src/platform` ou `src/engine`. Pendant la correction, lancer le fichier ciblé depuis la racine, par exemple `npm.cmd test -- src/core/exploration/locomotion.test.ts` sous Windows.
3. Avant de livrer une modification du code, lancer la suite complète avec `npm test`, ou `npm.cmd test` sous Windows. Relever les échecs et relancer la suite après correction. Après la réussite de la suite, suivre [la procédure de build](../djinns-game-integration/SKILL.md#construire-et-prévisualiser).

## Vérification en jeu

1. Suivre [le README](../../../README.md) pour lancer le jeu. Prévisualiser le build lorsque le contrôle dépend des fichiers générés ou de la distribution. Dans le navigateur, entrer dans la scène par le parcours normal et inspecter le changement.
2. En combat, comparer l’aperçu, l’attente, l’exécution et la ressource débitée. Pour un menu, vérifier l’ouverture, la navigation et la reprise des contrôles. Adapter les périphériques et tailles d’écran au changement. Pour une mesure de performance, utiliser du matériel représentatif de la cible et relever le scénario, la qualité visuelle et la stabilité observées.
3. Donner les étapes, l’attendu, l’observé et les éléments de preuve utiles, comme le nom d’un test, une capture de la scène ou la requête d’un GLB. Distinguer une validation observée d’un contrôle encore à réaliser si le navigateur, le périphérique ou l’asset nécessaire manque.

## Inspection d’un asset important

- Comparer silhouette, proportions, détails, textures et matériaux au concept approuvé. Vérifier plusieurs angles, l’échelle, l’orientation, les normales, la topologie, les UV, les déformations et, selon l’asset, le rig et les clips. Contrôler les appuis, le poids, les transitions et les poses tenues s’ils font partie du résultat.
- Relever l’URL du fichier réellement chargé. Contrôler la finition du modèle indépendamment des shaders et du post-traitement. Observer ensuite en jeu les ombres, l’éclairage, les matériaux, la composition, le cadrage, les effets et la cohérence avec la scène. Vérifier les performances et la consommation mémoire avec des conditions représentatives quand elles sont affectées. Comparer les résultats au niveau de finition du GDD et signaler les éléments provisoires, les défauts visibles et les validations utilisateur requises.
- Lorsqu’un mouvement change, suivre la [revue du mouvement](../djinns-animation-retargeting/SKILL.md#revue-du-mouvement). Indiquer dans le bilan les contrôles techniques réussis, les observations en lecture réelle et les validations encore en attente.
