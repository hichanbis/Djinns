---
name: djinns-gameplay
description: Analyser ou implémenter les règles jouables de Djinns, dont locomotion, exploration, contrôles du personnage, déclencheurs, cinématiques en jeu et Focus Time Battle.
---

# Développer le gameplay de Djinns

1. Relever le comportement demandé, la règle validée dans le [GDD](../../../references/docs/GDD.md) et le [scénario](../../../references/docs/scenario.md). Suivre le point d’entrée réel dans [App.tsx](../../../src/App.tsx), garder la logique déterministe dans `src/core/` et le rendu/pilotage Three.js dans `src/engine/`. Si la demande touche un menu ou le HUD, charger [Menus et interface](../djinns-menu-ui/SKILL.md).
2. **Exploration, locomotion & accès rapides (`GDD §6`).**
   - Maintenir un parcours d’exploration jouable (`BalaExplorationPhase`, suivi compagnon de Mahdi, points examinables, ouverture du `PauseMenu`) intégré au flux *Nouvelle Partie*, complété par les accès directs de test sur `TitleScreen` (`Exploration & Menus`, `Combat — Focus Time Battle`, `Cinématiques`).
   - Piloter la locomotion depuis [locomotion.ts](../../../src/core/exploration/locomotion.ts) et [touchMovement.ts](../../../src/platform/touchMovement.ts) en vérifiant entrées faibles, diagonales, demi-tours, freinage, collisions (`desertColliders.ts`) et sons de pas.
3. **Moteur d’animation unifié (`src/engine/animation/`).**
   - Centraliser la lecture des clips sur une machine à états partagée (`CharacterAnimator`, `FootPlacementIK`, `LookAtController`) : crossfades en courbe S (`0,16–0,28 s`), synchronisation de phase `Walk ↔ Run`, déclenchement automatique `TurnLeft90/TurnRight90` à l’arrêt, inclinaison en virage, clignements/lip-sync/expressions faciales, *hit-stop* (`48–78 ms`) et événements de phase typés.
   - Ne pas multiplier des pilotes ad hoc (`timeScale = 0` stop-motion ou pliages d’os codés en dur dans les scènes).
4. **Combat (*Focus Time Battle*, `GDD §2.2 & §2.2.5`).**
   - Partir de [timeline.ts](../../../src/core/battle/timeline.ts) et [ambush.ts](../../../src/core/battle/ambush.ts) ; l’aperçu de timeline doit toujours dériver de la même règle que la résolution (délai `+N`, Focus, débit des AP à l’exécution, annulation sur K.O.).
   - En commande, placer la caméra **derrière l’épaule du combattant actif en cadrant la cible sélectionnée** (fidèle à [Combat - Commandes.jpeg](<../../../references/concept-art/Combat - Commandes.jpeg>)), avec pivot fluide sur `Gauche/Droite`. En action, appliquer l’anti-occlusion premier plan, `DashIn`, `LeapBack`, *hit-stop*, traînées cel-shadées et poses `DefeatLoop` basses hors axe.
5. **Cinématiques en jeu (`GDD` & `scenario.md`).**
   - S’appuyer sur [opening.ts](../../../src/core/exploration/opening.ts) et sur de vrais clips cuits dans Blender (pas de chorégraphies fabriquées par offsets IK TypeScript). Privilégier des **cuts francs** et des plans cadrés plutôt que de longs déplacements ou transitions continues qui exposent les limites d’animation ; ne jamais empiler d’IK bras procédural par-dessus un clip déjà auteurisé (ex. `CatchShoulders`), au risque de replier les coudes à travers le torse. Garantir `> 0,35 m` de dégagement vis-à-vis de tout `RockCollider`, des focales `50–70 mm` sur les gros plans et des expressions faciales synchronisées par réplique.
6. **Vérification.** Ajouter ou mettre à jour les tests Vitest ciblés. Valider le gameplay par son parcours normal et vérifier les mouvements touchés selon la [procédure QA](../djinns-qa-playtesting/SKILL.md#revue-du-mouvement-continu).
