# Djinns — Dossier de suivi de la Refonte Visuelle & Animation

Ce dossier centralise l’audit, le plan directeur validé et l’état d’avancement de la refonte majeure (*Visual & Animation Overhaul*) de la vertical slice de Djinns (**Chapitre 1, Actes 2 et 3** : Route de Bala, Scène 1.1, marche jouable + menus de gestion, combat Focus Time Battle, Scène 1.2).

Il est conçu pour permettre de **reprendre le travail proprement dans une nouvelle conversation** (ou après `/compact`) sans perte de contexte.

## Fichiers du dossier

- [AUDIT.md](AUDIT.md) — Diagnostic technique, artistique et vidéo complet des 8 domaines (causes racines, défauts visuels observés, inventaire des assets, ressources locales disponibles).
- [PLAN.md](PLAN.md) — Plan directeur priorisé en 6 phases (`0` à `5`), décisions utilisateur confirmées, pièges techniques (Blender 5.3, Three.js, PowerShell 5.1, capture vidéo sans `ffmpeg`) et critères de validation multimodale.
- [PROGRESS.md](PROGRESS.md) — Journal d’avancement vivant : tâches cochées, dernière étape terminée, prochaine étape exacte à exécuter, résultats des tests, inspections statiques et revues vidéo.

## Comment reprendre dans une nouvelle session

Il suffit de donner une consigne courte :

> « Lis `refactoring/README.md` et exécute la prochaine phase. »

## Protocole d’exécution pour l’agent

1. Lire [AGENTS.md](../AGENTS.md), [PROGRESS.md](PROGRESS.md) et la phase active dans [PLAN.md](PLAN.md) (consulter [AUDIT.md](AUDIT.md) seulement si besoin d’un détail sur les causes racines ou les ressources locales).
2. Exécuter **une phase** (celle indiquée dans « Prochaine étape exacte » de [PROGRESS.md](PROGRESS.md)), en respectant strictement les décisions confirmées et contraintes techniques de [PLAN.md](PLAN.md).
3. Déléguer les sous-tâches indépendantes sur des fichiers disjoints à des sous-agents lorsque c’est pertinent.
4. Vérifier la phase avant de la clôturer : tests (`npm.cmd test`), build si pertinent, et contrôle visuel/vidéo multimodal via `read_file` dès que des assets, shaders ou animations sont modifiés ; corriger tout défaut visible.
5. Mettre à jour [PROGRESS.md](PROGRESS.md) (cases cochées, tableau de bord, journal de session distinguant **Tests automatisés**, **Inspection statique** et **Revue vidéo**, fichiers modifiés, et prochaine étape exacte), démarrer ou vérifier un serveur local accessible depuis le navigateur de l’utilisateur (ex. `npm.cmd run dev` hors sandbox sur `http://localhost:5173/`), présenter un bilan concis avec **le lien cliquable pour tester le jeu en local**, et **demander explicitement à l’utilisateur s’il valide** avant de committer/pousser ou d’entamer la phase suivante.
6. Dès validation explicite de l’utilisateur, créer un commit descriptif (`feat:` / `fix:`) avec l’identité Git locale du dépôt (`hichanbis`), pousser sur `origin`, et vérifier la réussite du workflow GitHub Pages et de la page publique.
