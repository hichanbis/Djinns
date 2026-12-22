# Djinns — Dossier de suivi de la Refonte Visuelle & Animation

Ce dossier centralise l’audit, le plan directeur validé et l’état d’avancement de la refonte majeure (*Visual & Animation Overhaul*) de la vertical slice de Djinns (**Chapitre 1, Actes 2 et 3** : Route de Bala, Scène 1.1, marche jouable + menus de gestion, combat Focus Time Battle, Scène 1.2).

Il est conçu pour permettre de **reprendre le travail proprement dans une nouvelle conversation** (ou après `/compact`) sans perte de contexte.

## Fichiers du dossier

- [AUDIT.md](AUDIT.md) — Diagnostic technique, artistique et vidéo complet des 8 domaines (causes racines, défauts visuels observés, inventaire des assets, ressources locales disponibles).
- [PLAN.md](PLAN.md) — Plan directeur priorisé en 6 phases (`0` à `5`), décisions utilisateur confirmées, contraintes techniques et critères de revue visuelle.
- [PROGRESS.md](PROGRESS.md) — Journal d’avancement avec l’étape à reprendre, les résultats des tests, les inspections des poses et les revues du mouvement.

## Comment reprendre dans une nouvelle session

Il suffit de donner une consigne courte :

> « Lis `refactoring/README.md` et reprends à la prochaine étape. »

## Protocole d’exécution pour l’agent

1. Lire [AGENTS.md](../AGENTS.md), [PROGRESS.md](PROGRESS.md) et la phase active dans [PLAN.md](PLAN.md) (consulter [AUDIT.md](AUDIT.md) seulement si besoin d’un détail sur les causes racines ou les ressources locales).
2. Reprendre à la **prochaine étape exacte** indiquée dans [PROGRESS.md](PROGRESS.md). Respecter les décisions confirmées et contraintes techniques de [PLAN.md](PLAN.md).
3. Déléguer les sous-tâches indépendantes sur des fichiers disjoints à des sous-agents lorsque c’est pertinent.
4. Vérifier la phase avant de la clôturer. Exécuter `npm.cmd test`, construire le build si pertinent et inspecter les modifications visuelles en jeu. Si le changement affecte le mouvement, effectuer la [revue à vitesse normale](../.agents/skills/djinns-qa-playtesting/SKILL.md#revue-du-mouvement-continu) en jouant avec une vue continue ou en examinant une vidéo du jeu. Corriger puis rejouer les passages concernés.
5. Mettre à jour [PROGRESS.md](PROGRESS.md) avec les fichiers modifiés, la prochaine étape et les résultats des **tests automatisés**, de l’**inspection des poses** et de la **revue du mouvement**. Cocher uniquement les vérifications effectuées. Si une revue nécessaire reste en attente, indiquer ce qui manque et laisser la phase ouverte.
