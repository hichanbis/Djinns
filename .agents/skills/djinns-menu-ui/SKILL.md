---
name: djinns-menu-ui
description: Concevoir, implémenter ou corriger les menus et HUD React de Djinns, avec maquettes approuvées, parcours du Lien d’âme, ciblage, focus et navigation clavier, manette et tactile.
---

# Menus et interface jouable de Djinns

## Partir du parcours, du GDD et des maquettes

1. Lire les sections [GDD §5.2 et §5.3](../../../references/docs/GDD.md) ainsi que les maquettes approuvées : [Menu principal](<../../../references/concept-art/Menu - principal.jpeg>), [Lien d’âme](<../../../references/concept-art/Menu - lien d'âme.jpeg>) et [Commandes de combat](<../../../references/concept-art/Combat - Commandes.jpeg>). Conserver la direction artistique arabesque lapis/or et la lisibilité au-dessus du canvas Three.js.
2. Séparer strictement l’état et les règles dans `src/core/` (ex. `src/core/party/management.ts`, `src/core/battle/ambush.ts`), l’affichage et le focus dans `src/ui/` (`PauseMenu.tsx`, `BattleHUD.tsx`, `GameHUD.tsx`, `TitleScreen.tsx`), la persistance dans `src/platform/storage.ts` et les passerelles dans [App.tsx](../../../src/App.tsx).

## Menus de gestion (`PauseMenu`, `GDD §5.2`)

- **Repli complet de la colonne gauche :** dès l’entrée dans un sous-menu (`Aptitudes`, `Items`, `Lien d’âme`, `Djinns`, `Charger/Sauvegarder`, `Paramètres`), replier/masquer entièrement la colonne verticale principale pour libérer tout l’écran et éviter tout conflit de focus. Rendre le focus à l’onglet parent au retour.
- **Navigation déterministe clavier / manette / souris / tactile :**
  - Barre supérieure avec changement direct de sous-menu `[L1/Q] Titre [R1/E]` et bascule de héros `[CASSIM] [MAHDI]` (`L2/R2` ou `1/2`).
  - Dans **Lien d’âme**, `Haut/Bas` parcourt uniquement la pile verticale des 4 emplacements (`Djinn lié` → `Passif lié` → `Passif maîtrisé 1` → `Passif maîtrisé 2`) ; valider ouvre le tiroir de sélection filtré ; `Échap` / `Rond` ferme d’abord le tiroir avant de revenir au menu principal.
  - Tant que le Chapitre 3 n’est pas atteint dans le scénario, signaler explicitement le **mode Aperçu Prototype Ch. 3** lorsqu’il est activé pour tester `Lien d’âme` et `Djinns`.
- Vérifier la persistance réelle après sauvegarde/fermeture/réouverture, ainsi que les listes vides, options désactivées et l’absence de fuite d’entrée vers la scène 3D.

## HUD et ciblage en combat (`GDD §5.3`)

- Réutiliser [battleControls.ts](../../../src/platform/battleControls.ts) et [BattleHUD.tsx](../../../src/ui/BattleHUD.tsx). Disposer les commandes autour du combattant actif selon `Combat - Commandes.jpeg`, avec bascule automatique des légendes clavier / manette standard.
- Maintenir une cohérence absolue entre la cible affichée dans le HUD, la cible cadrée par la caméra derrière l’épaule et la cible confirmée. `Gauche/Droite` change directement de cible en jeu via le curseur (en menu principal de commande comme lors d’une aptitude/objet ciblé), et **Attaque** frappe immédiatement la cible affichée.

## Contrôle visuel et tests

- Adapter les tests unitaires (`management.test.ts`, `battleControls.test.ts`) dès qu’une règle ou un raccourci change.
- Capturer les menus et le HUD superposés à la scène 3D réelle via `node scripts/project/Inspect-Visuals.mjs --mode playthrough` puis inspecter les captures PNG (et vidéos si transition/navigation animée) via `read_file` en comparant aux maquettes approuvées. Suivre [QA & Playtesting](../djinns-qa-playtesting/SKILL.md).
