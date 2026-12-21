---
name: djinns-menu-ui
description: Concevoir, implémenter ou corriger les menus et HUD React de Djinns, avec maquettes approuvées, parcours du Lien d’âme, ciblage, focus et navigation clavier, manette et tactile.
---

# Menus et interface jouable de Djinns

## Partir du parcours et de ses données

1. Lire les sections interface et ciblage du [GDD](../../../references/docs/GDD.md) et la maquette concernée, par exemple [Menu principal](<../../../references/concept-art/Menu - principal.jpeg>), [Lien d’âme](<../../../references/concept-art/Menu - lien d'âme.jpeg>) ou [Commandes de combat](<../../../references/concept-art/Combat - Commandes.jpeg>). Appliquer les adaptations prévues par le GDD et conserver la lisibilité au-dessus de la scène Three.js. Pour ajouter une nouvelle maquette comme référence, suivre [la procédure de validation](../djinns-game-integration/SKILL.md#références-et-fichiers-sources).
2. Identifier l’écran parent, la sélection active, le menu ou tiroir ouvert, les actions indisponibles, les valeurs prévisualisées et les états de fermeture. Utiliser React pour l’interaction, `src/core/` pour calculer les règles et valeurs affichées et Three.js pour les éléments de décor ou de personnage en temps réel. Suivre les passerelles dans [App.tsx](../../../src/App.tsx) et les styles de [theme.css](../../../src/styles/theme.css) ou [battleHUD.css](../../../src/ui/battleHUD.css).

## Navigation et validation

- Définir quel élément reçoit le focus à l’ouverture, après confirmation et au retour. Pour les sous-menus qui le demandent, replier la colonne du menu parent et rendre le focus à l’élément d’origine. Vérifier la navigation au clavier et à la manette avec une option désactivée, une liste vide, un bouton maintenu et une annulation. Vérifier aussi les cibles tactiles et l’absence de conflit avec les commandes de jeu.
- En combat, réutiliser [les raccourcis et entrées](../../../src/platform/battleControls.ts) et [le HUD](../../../src/ui/BattleHUD.tsx). Mettre en cohérence la cible du menu, celle cadrée par la caméra et celle confirmée. L’attaque directe reprend cette cible. Les objets et aptitudes ciblés ouvrent leur sélection. Afficher les raccourcis du périphérique détecté et vérifier la bascule avec une manette standard réelle si disponible.
- Pour le Lien d’âme, quand l’écran est développé, vérifier la pile verticale des emplacements, l’ouverture de la liste filtrée, les changements de menu et de personnage et la fermeture du tiroir avant le retour au parent. Dans le navigateur, ouvrir, choisir un héros, prévisualiser une essence, l’équiper, revenir au jeu et rouvrir le menu pour vérifier la persistance.
- Contrôler la lisibilité sur la scène réelle, le focus visible et le cadrage aux tailles d’écran concernées. Exercer les transitions depuis le point d’entrée normal. Adapter un [test de commandes](../../../src/platform/battleControls.test.ts) si les entrées changent et utiliser le [playtest](../djinns-qa-playtesting/SKILL.md) pour le rapport de vérification.
