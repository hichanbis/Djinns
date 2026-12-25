# Djinns — Instructions pour les agents

## 1. Mission

Développer Djinns avec le niveau de finition des grands JRPG 3D commerciaux. Prendre en charge le développement, les assets, le débogage, les essais, les inspections, l’optimisation et la livraison selon la demande et les outils disponibles. Automatiser ce qui permet à l’utilisateur de travailler en langage naturel. Utiliser les skills Djinns pertinents dans `.agents/skills/` et exclure les skills globaux `ge-` pour ce dépôt.

## 2. Sources et décisions

Respecter cet ordre de priorité.

1. Les dernières décisions explicites de l’utilisateur.
2. Le [GDD](references/docs/GDD.md) pour le game design, la direction artistique, l’architecture et la feuille de route.
3. Le [scénario](references/docs/scenario.md) pour le déroulement narratif.
4. Le [lore](references/docs/lore.md) pour l’univers et les personnages.
5. Les [concept arts approuvés](references/concept-art/).
6. Le code et les tests existants.

Lire les références concernées avant de modifier le projet. L’utilisateur valide les choix créatifs et les résultats qui lui sont soumis. Signaler les écarts et distinguer les décisions confirmées, les propositions et les inconnues. Préserver les décisions validées et le caractère optionnel des mécaniques en essai. Poser une question quand une décision non résolue bloque le travail.

### 2.1 Synchronisation Google Drive

Google Drive pour ordinateur synchronise automatiquement les documents de référence dans le dossier miroir. Cette synchronisation automatique remplace les procédures manuelles de synchronisation des skills.

### 2.2 Fidélité aux concept arts

Prendre le fichier approuvé comme référence directe et conserver les silhouettes, proportions, anatomies, traits du visage, vêtements, accessoires, couleurs, matériaux et signes distinctifs. Appliquer les adaptations d’interface prévues par le GDD.

### 2.3 Organisation du dépôt

- `references/docs/` contient les documents de référence et `references/concept-art/` les concepts approuvés.
- `src/` contient le code, `scripts/blender/` les scripts Python exécutés avec Blender, `scripts/project/` les scripts PowerShell. Les lanceurs `.cmd` restent à la racine pour l’Explorateur.
- Les sources éditables vont dans `sources/`, notamment `sources/3d/`, `sources/audio/` et `sources/cinematics/`. Les médias livrés vont dans `public/`, notamment `public/models/`, `public/ui/`, `public/audio/` et `public/cinematics/`. Garder un seul exemplaire du média utilisé par le jeu. `dist/` contient le build généré.

## 3. Développement et qualité

- Suivre l’architecture du GDD et les frontières du code. Garder la logique de jeu déterministe et testable, privilégier les modifications ciblées et justifier toute nouvelle dépendance. Fonder tout changement d’architecture ou de versions sur la configuration effective du dépôt.
- Évaluer la finition dans les conditions réelles du jeu. Viser une présentation professionnelle et une expérience cohérente, accessible, stable et performante. Tenir compte dès la production de la maintenabilité, des coûts, des délais et de la distribution. Les optimisations doivent préserver la qualité visuelle. Changer de méthode si une approche compromet la fidélité ou la finition.
- Vérifier le GDD, le scénario, le lore et les concepts concernés avant de présenter un résultat comme terminé. Un asset important exige une inspection visuelle réelle et, quand nécessaire, une validation utilisateur. Les blockouts, modèles IA basse fidélité, sons temporaires et effets génériques sont possibles mais restent des travaux en cours et doivent être validés par l'utilisateur avant intégration ou création.

## 4. Procédures par skill

- [Game design](.agents/skills/djinns-game-design/SKILL.md), [gameplay et cinématiques](.agents/skills/djinns-gameplay/SKILL.md), [menus et UI](.agents/skills/djinns-menu-ui/SKILL.md) et [architecture et performances](.agents/skills/djinns-technical-architecture/SKILL.md).
- [Réemploi, modélisation et Meshy](.agents/skills/djinns-blender-modeling/SKILL.md), [personnages](.agents/skills/djinns-character-creation/SKILL.md), [environnements](.agents/skills/djinns-environment-creation/SKILL.md), [rigging](.agents/skills/djinns-rigging-skinning/SKILL.md), [animation et retargeting](.agents/skills/djinns-animation-retargeting/SKILL.md) et [export GLB et contrôle Three.js](.agents/skills/djinns-blender-threejs/SKILL.md).
- [Audio](.agents/skills/djinns-audio-production/SKILL.md), [tests et playtesting](.agents/skills/djinns-qa-playtesting/SKILL.md), [intégration, build et publication](.agents/skills/djinns-game-integration/SKILL.md).

## 5. Git, validation et compte rendu

- Si la demande porte uniquement sur un commit, un push ou les deux, se limiter aux opérations Git et aux vérifications Git nécessaires. Ne pas utiliser les skills de QA playtesting ou d’intégration, lancer les tests ou le build, démarrer le jeu, prendre des captures ou suivre un déploiement, sauf demande explicite. Cette règle s’applique aussi si les changements existants touchent le mouvement ou si le push déclenche automatiquement un workflow.
- Séparer l’identité GitHub personnelle Djinns de l’identité professionnelle Sage. Utiliser les réglages Git locaux et, si elle existe, la configuration SSH du projet. Préserver les réglages Git et SSH globaux et l’identité SSH par défaut. Exclure la session `gh` professionnelle des opérations destructrices sur les ressources personnelles. Obtenir une autorisation explicite avant de supprimer, transférer ou recréer un dépôt.
- Lorsqu’un commit est demandé, écrire un message bref et descriptif, par exemple `feat:` ou `fix:`, en écartant les fichiers temporaires et les rendus intermédiaires volumineux inutiles.
- Pour toute modification du code, ajouter ou mettre à jour les tests pertinents. La suite de tests et le build de production doivent réussir avant livraison. Vérifier les modifications visuelles et les assets modifiés dans le rendu de leur scène de jeu.
- Pour tout changement qui affecte le mouvement, capturer une vidéo dans la scène concernée et [examiner les passages modifiés](.agents/skills/djinns-qa-playtesting/SKILL.md#revue-du-mouvement-continu). Après correction, enregistrer et examiner à nouveau le passage. Le contrôle par images extraites de la vidéo suffit pour clôturer le travail de l’agent. Indiquer la méthode, les passages contrôlés et les défauts restants. L’utilisateur assure la validation visuelle finale à vitesse réelle.
- Si la livraison concerne un déploiement, vérifier la réussite du workflow et la page publique. Les fichiers servis doivent correspondre au commit livré, y compris les assets remplacés qui doivent correspondre à leurs exports.
- Rendre compte de ce qui a été implémenté, testé et inspecté, des limites et des validations utilisateur requises. Joindre des captures ou prévisualisations en jeu pour les travaux visuels importants quand possible. Rapporter uniquement les vérifications réellement observées.
