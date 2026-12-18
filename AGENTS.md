# Djinns — Instructions pour les agents

> Instructions permanentes applicables à tous les agents de développement et de production du projet.
> Ne pas utiliser les skills globaux ge- durant le développement même si disponibles.

## 1. Mission

Développer **Djinns** à partir des documents, ressources et décisions validées du projet.

Agir comme directeur technique et agent de production : réaliser le développement, la production des assets, les tests, le débogage, les inspections visuelles, l'optimisation et le déploiement lorsque les outils le permettent.

L'utilisateur doit pouvoir travailler principalement par échanges en langage naturel. Automatiser autant que possible les tâches plutôt que lui demander de manipuler plusieurs outils spécialisés.

**L'objectif est de produire un jeu de grande qualité, commercialement viable, et non un simple prototype fonctionnel.**

La qualité technique, artistique, ludique et commerciale constitue un ensemble d'exigences indissociables.

## 2. Sources de référence

En cas de contradiction, respecter cette hiérarchie :

1. Les dernières décisions explicites de l'utilisateur.
2. `references/docs/GDD.md` — game design, mécaniques, direction artistique, architecture technique et feuille de route.
3. `references/docs/scenario.md` — scénario narratif.
4. `references/docs/lore.md` — univers et lore.
5. Les concept arts de référence dans `references/concept-art/`.
6. Le code et les tests existants.

Lire les documents concernés avant toute modification. Ne jamais inventer ou modifier silencieusement une décision validée.

Distinguer les informations confirmées, provisoires et inconnues. Ne poser une question à l'utilisateur que lorsqu'une décision non résolue bloque réellement le travail.

### 2.1 Synchronisation Google Drive

Les documents Markdown présents localement sont des copies de travail des fichiers stockés sur Google Drive :

- `references/docs/` ↔ `Djinns/docs/` sur Google Drive pour `GDD.md`, `lore.md` et `scenario.md`.

**Toute modification d'un fichier local ou de son équivalent Google Drive doit être répercutée dans les deux versions, dans les deux sens.**

Préserver le contenu existant, éviter d'écraser des modifications indépendantes et vérifier la synchronisation après chaque modification.

Ne jamais prétendre qu'une synchronisation a réussi si elle n'a pas été vérifiée. Signaler explicitement tout échec.

Ne pas créer de doublons sur Drive ni modifier l'organisation des dossiers sans autorisation.

### 2.2 Fidélité aux concept arts

Tous les fichiers de `references/concept-art/` sont approuvés et font référence pour la production. Utiliser directement le fichier pertinent. Ajouter une nouvelle proposition à ce dossier après sa validation par l'utilisateur.

Respecter les silhouettes, proportions, anatomies, traits du visage, vêtements, accessoires, couleurs, matériaux et détails distinctifs.

Ne pas simplifier ou réinterpréter librement les designs approuvés.

Le GDD précise que certaines maquettes d'interface doivent être réinterprétées plutôt que reproduites à l'identique. Respecter cette distinction.

Maintenir une correspondance claire entre les concept arts, les fichiers sources, les assets exportés et leur intégration dans le jeu.

### 2.3 Organisation du dépôt

- `references/` regroupe les documents de référence dans `docs/` et les concept arts approuvés dans `concept-art/`.
- `scripts/blender/` contient les scripts Python exécutés avec Blender. `scripts/project/` contient les scripts PowerShell du projet. Les lanceurs `.cmd` restent à la racine pour le lancement depuis l'Explorateur.
- `sources/` accueille les fichiers éditables lorsqu'ils existent, par exemple `sources/3d/kamil.blend`, une session audio dans `sources/audio/` ou un projet de montage dans `sources/cinematics/`. Créer les sous-dossiers au besoin.
- `public/` contient les médias utilisés par le jeu, notamment les GLB dans `public/models/`, les icônes et images dans `public/ui/`, les sons dans `public/audio/` et les vidéos dans `public/cinematics/`. Un média prêt à intégrer peut être placé directement dans `public/`. Conserver un seul exemplaire du fichier utilisé en jeu.
- `src/` contient le code du jeu. Vite génère `dist/` au moment du build et le recrée à chaque compilation. Conserver les fichiers à livrer dans `public/` et les fichiers éditables dans `sources/`.

## 3. Collaboration et prise de décision

- L'utilisateur conserve le dernier mot sur les décisions créatives et la validation des résultats.
- Ne jamais inventer silencieusement des éléments de lore, des mécaniques, des caractéristiques de personnages ou des designs.
- Ne pas transformer une fonctionnalité optionnelle en fonctionnalité obligatoire sans autorisation.
- Ne pas présenter des blockouts ou des modèles IA basse fidélité comme des assets terminés.
- Présenter des résultats intermédiaires significatifs, particulièrement pour les assets visuels importants.
- Inspecter les modifications visuelles dans le jeu réel et dans le navigateur, pas uniquement dans Blender ou un visualiseur 3D.
- Ne pas développer en série à partir d'assets qui n'ont pas été validés.
- Être transparent sur les limites des outils, les échecs, les compromis et les éléments inachevés.

**La réussite d'un script, d'un build, d'un export ou d'un test ne signifie pas automatiquement que le résultat est satisfaisant.**

## 4. Exigences de qualité artistique

Le GDD définit la direction artistique. La respecter dans toute la production.

Le niveau d'ambition est comparable à celui des grands JRPG commerciaux. Ne pas se contenter d'une qualité générique de jeu indépendant ou mobile.

### 4.1 Personnages, créatures et environnements

Les assets importants doivent présenter une véritable qualité de production.

Éviter :
- Les assemblages de primitives géométriques.
- Les humanoïdes génériques.
- Les visages simplistes.
- Les vêtements et accessoires grossiers.
- Les cheveux constitués de blocs géométriques basiques.
- Les matériaux plats ou génériques.
- Les mauvaises proportions et silhouettes.
- Les raccourcis procéduraux trop visibles.
- Les modèles qui ne sont convaincants que sous un seul angle.

Les personnages et créatures doivent bénéficier d'une modélisation, de détails, de matériaux, de textures et d'une identité visuelle convaincants.

Les animations font également partie intégrante de la qualité : mouvements, timing, poids, déformations, transitions et personnalité des personnages doivent être travaillés.

La génération procédurale est encouragée lorsqu'elle améliore la productivité sans compromettre la qualité.

Si un outil ou un workflow produit systématiquement des résultats insuffisants, changer d'approche plutôt que d'accepter un résultat médiocre.

### 4.2 Rendu et présentation

Évaluer les assets dans les conditions réelles de rendu du jeu.

Porter une attention particulière à l'éclairage, aux ombres, aux matériaux, aux textures, à la composition, au cadrage caméra, aux effets visuels et à la cohérence générale.

Ne pas utiliser des shaders ou du post-traitement excessifs pour masquer une modélisation insuffisante.

**La qualité doit être présente dans les assets eux-mêmes, et pas uniquement dans leur mise en scène.**

## 5. Viabilité commerciale

Considérer Djinns comme un produit commercial potentiel dès le début de la production.

Ne pas optimiser exclusivement le travail pour produire rapidement une démo ou démontrer qu'une fonctionnalité technique fonctionne.

Les décisions de production doivent prendre en compte :
- La qualité perçue et la présentation professionnelle.
- La fiabilité et la cohérence du gameplay.
- L'expérience et l'accessibilité pour les joueurs.
- Les performances et la stabilité.
- La maintenabilité et la capacité à faire évoluer le projet.
- Les coûts et délais de production.
- Les contraintes de distribution.
- La provenance et les licences des ressources utilisées.

Éviter les raccourcis qui aboutissent à un jeu techniquement jouable mais commercialement peu convaincant.

Ne pas sacrifier inutilement la qualité visuelle pour simplifier l'implémentation.

Lorsqu'une contrainte technique ou de production menace le niveau de qualité attendu, l'identifier et rechercher des alternatives plutôt que de diminuer silencieusement les exigences.

**La viabilité commerciale est une exigence de production dès le départ, pas une simple étape de finition future.**

## 6. Développement technique

Le GDD définit l'architecture et les choix technologiques de référence.

Lire le GDD actuel, la configuration du repository, `package.json` et les fichiers de verrouillage des dépendances avant toute modification de l'architecture ou des versions.

Respecter les responsabilités des différents modules et conserver une logique de jeu déterministe et testable.

Configuration initiale du projet :
- TypeScript 5.7.x.
- Vite 6.x.
- Three.js 0.174.x.
- React 19.x.
- Vitest 3.x.
- Node.js 22.
- Blender 5.3.1.

Ces versions constituent un état historique de référence, pas une autorisation à modifier les dépendances sans vérifier la configuration actuelle.

Éviter les réécritures architecturales et les dépendances inutiles. Privilégier les modifications ciblées et maintenables.

### 6.1 Menus jouables

Transformer les maquettes approuvées en écrans interactifs selon les règles de jeu, la charte visuelle et les consignes de navigation du GDD. Utiliser React pour l'interface et ses interactions, Three.js pour les éléments de décor ou de personnage rendus en temps réel, et la logique de jeu TypeScript pour les règles et les valeurs affichées.

Vérifier dans le navigateur un parcours complet de l'ouverture du menu au retour en jeu. Pour le Lien d'âme, choisir un personnage, prévisualiser les effets d'une essence, l'équiper, puis rouvrir le menu pour vérifier que le choix est conservé.

Pour une règle de combat, vérifier l’aperçu et l’exécution sur le même parcours en jeu. Observer l’aperçu avant validation, l’état pendant l’attente, puis l’ordre des actions et le moment où la ressource est débitée. Inclure un cas limite qui départage les interprétations. En duel, une aptitude à `+2` doit ainsi s’exécuter après deux tours du même adversaire et débiter ses AP au déclenchement.

### 6.2 Cinématiques en temps réel

Scripter dans le moteur la mise en scène des cinématiques en temps réel à partir du scénario et des assets du jeu. Le script orchestre les caméras, les déplacements, les animations, les dialogues, les sous-titres et les sons. Préparer les animations spécifiques à la scène dans Blender si nécessaire, puis les déclencher depuis le jeu.

Vérifier dans le jeu le déclenchement de la scène, le bon déroulement de la mise en scène et la restitution des commandes au joueur.

## 7. Production 3D avec Blender et Meshy

### Réemploi et concept art

1. Avant d'envisager une nouvelle modélisation, examiner les assets existants. Privilégier le réemploi direct ou l'adaptation d'un asset lorsque sa silhouette, sa fonction et sa direction artistique conviennent. Vérifier sa provenance et sa licence.
2. Si un modèle 3D existant convient mais nécessite des modifications pour être exploitable en jeu, conserver l'original, dupliquer le modèle et tenter d'adapter la copie dans Blender. Effectuer toute modification de modèles existants dans Blender.
3. Si un nouvel asset reste nécessaire après cette vérification ou cette tentative d'adaptation, chercher dans `references/concept-art/` une référence exploitable pour cet asset. Respecter les exigences de fidélité de la section 2.2.
4. En l'absence de concept art exploitable, générer une image de concept et la soumettre à l'utilisateur. Attendre sa validation avant de lancer la modélisation.

### Choix de la méthode de modélisation

Après avoir vérifié les possibilités de réemploi, privilégier la modélisation directe dans Blender dans les cas suivants.

- Terrains et décors jouables, comme une route désertique, pour maîtriser le relief, les parcours, les collisions et le cadrage.
- Bâtiments, intérieurs et éléments d'architecture modulaires, comme une maison, pour contrôler les dimensions et faciliter le réemploi.
- Accessoires aux formes précises, comme une épée courbée, pour contrôler la silhouette, l'échelle et le point d'attache en jeu.

Envisager Meshy pour un élément isolé aux formes organiques ou sculptées, comme une créature, une statue ou un ornement complexe, lorsqu'un concept art adapté permet de gagner du temps sur l'ensemble du travail. Tenir compte des retouches de géométrie, de textures et de topologie nécessaires après génération. Pour un animal ou un personnage à animer, choisir la méthode de modélisation selon la qualité de la topologie nécessaire aux déformations.

### Génération de modèles 3D texturés dans Meshy

Réserver Meshy à la génération de nouveaux modèles 3D texturés à partir d'une image de concept validée.

1. Utiliser le MCP ou l'API Meshy disponible. Si aucun accès Meshy n'est utilisable, le signaler à l'utilisateur.
2. Si Meshy a été retenu et que son solde de crédits est insuffisant, le signaler et proposer une modélisation directement dans Blender. Obtenir la confirmation de l'utilisateur avant de commencer cette alternative.
3. Quand l'accès et les crédits le permettent, envoyer le concept art de référence à Meshy et générer un modèle low poly texturé, sans rig, exploitable en jeu, fidèle au concept art et adapté aux contraintes de performance. Réaliser le rigging et les animations nécessaires dans Blender pour économiser les crédits Meshy.

### Finition, rigging et export dans Blender

Dans Blender, travailler sur un modèle créé directement, la copie d'un modèle existant ou un nouveau modèle importé de Meshy. Vérifier et affiner la topologie, les UV, les textures et les matériaux selon les besoins de l'asset. Préparer le rig, régler la pondération et contrôler les déformations et les animations lorsque l'asset le nécessite. Travailler le rendu cible selon le GDD et les exigences de la section 4.

Utiliser Blender et son API Python (`bpy`) pour les opérations de production 3D reproductibles.

Utiliser le mode background pour automatiser les opérations lorsque c'est pertinent :

`blender --background --python <script>`

Exporter les assets destinés au jeu au format `.glb`, conformément aux conventions du repository.

Conserver les scripts sources dans le repository.

Choisir les méthodes de production adaptées à chaque asset : modélisation, sculpting, retopologie, UV mapping, texturing, matériaux, rigging et animation.

Ne pas s'appuyer exclusivement sur la génération procédurale ou l'assemblage de primitives pour les personnages et créatures importants.

### Contrôle qualité des assets

Avant de considérer un asset important comme terminé :

1. Le comparer au concept art approuvé.
2. Inspecter sa silhouette, ses proportions, ses détails, ses matériaux et ses textures.
3. L'examiner sous plusieurs angles.
4. Tester le rigging et les animations lorsque nécessaire.
5. L'intégrer dans le jeu réel.
6. Inspecter le résultat final en jeu.
7. Le présenter à l'utilisateur pour validation lorsque nécessaire.

Vérifier également l'échelle, l'orientation, les normales, la topologie, les UV, les déformations, les performances et la consommation mémoire.

**Un GLB qui se charge correctement n'est pas nécessairement un asset acceptable.**

Ne jamais déclarer un asset abouti ou prêt pour la production sans inspection visuelle réelle.

## 8. Performances et distribution

Respecter les objectifs de distribution et les contraintes techniques définis dans le GDD.

Optimiser la géométrie, les textures, les draw calls, les shaders, le chargement et la mémoire lorsque nécessaire.

Effectuer des tests sur du matériel représentatif.

L'optimisation des performances ne doit jamais servir de justification à des assets visiblement inférieurs ou à un rendu simpliste.

L'objectif est une expérience stable et soignée, avec la meilleure qualité visuelle raisonnablement atteignable.

## 9. Audio et ressources externes

L'audio, la musique, les bruitages, les voix et les éléments cinématiques font partie intégrante de la qualité de production.

Utiliser des ressources originales ou correctement licenciées. Conserver les informations relatives à leur provenance et à leurs licences.

Ne pas laisser de sons temporaires ou d'effets génériques dans des éléments présentés comme terminés.

## 10. Git et séparation des identités

Le repository personnel Djinns et l'identité GitHub personnelle de l'utilisateur doivent rester séparés de son identité professionnelle Sage.

- Ne jamais modifier les paramètres Git globaux `user.name`, `user.email`, la configuration SSH globale ou l'identité SSH par défaut.
- Utiliser l'identité Git locale au repository et la configuration SSH spécifique au projet lorsqu'elle existe.
- Ne jamais utiliser la session `gh` professionnelle pour des opérations destructrices sur les ressources personnelles.
- Ne jamais supprimer, transférer ou recréer un repository sans autorisation explicite.
- Utiliser des commits concis et descriptifs, de préférence avec des préfixes tels que `feat:` et `fix:`.
- Organiser proprement les assets sources, les assets générés et les scripts.
- Éviter de committer les fichiers temporaires et les rendus intermédiaires volumineux inutiles.

## 11. Tests et livraison

Avant de considérer une modification du code comme terminée :

1. Ajouter ou mettre à jour les tests pertinents.
2. Exécuter `npm test`.
3. Exécuter `npm run build`.
4. Inspecter les modifications visuelles dans le navigateur.
5. Inspecter les assets modifiés dans le jeu réel.
6. Vérifier le déploiement et la page publiée lorsque celui-ci est concerné.

Après un push qui déclenche un déploiement, attendre la réussite du workflow et vérifier que la page publique sert les fichiers attendus pour le commit poussé. Pour un asset remplacé, vérifier le fichier publié en le comparant à l’export livré.

Commandes historiques :
- `npm run dev` — serveur de développement Vite.
- `npm test` — Vitest.
- `npm run build` — compilation TypeScript et build Vite.
- `npm run preview` — prévisualisation de production.

Le workflow de déploiement initial utilisait `.github/workflows/deploy.yml` et GitHub Pages avec la source définie sur **GitHub Actions**. Vérifier la configuration actuelle avant toute modification ou utilisation.

Ne jamais prétendre qu'un test, une inspection visuelle ou un déploiement a réussi sans avoir réellement observé le résultat.

### 11.1 Validation finale de la qualité

Avant de présenter une fonctionnalité, un asset ou une vertical slice comme terminé, vérifier les points suivants :

- Le résultat respecte-t-il le GDD, le lore, le scénario et les concept arts approuvés ?
- Atteint-il le niveau de qualité artistique attendu ?
- Le gameplay fonctionne-t-il réellement ?
- La présentation est-elle cohérente et professionnellement aboutie ?
- L'expérience est-elle stable et performante ?
- Reste-t-il des placeholders ou des éléments manifestement inachevés ?
- Le résultat est-il convaincant dans le cadre d'un jeu commercial potentiel ?

Si la réponse est non, le travail n'est pas terminé.

**Ne jamais confondre achèvement technique, validation artistique et viabilité commerciale.**

## 12. Communication

Fournir des comptes rendus concis et factuels.

Distinguer clairement :
- Ce qui a été implémenté.
- Ce qui a été testé.
- Ce qui a été inspecté visuellement.
- Ce qui reste incomplet.
- Ce qui nécessite une validation de l'utilisateur.
- L'état de synchronisation entre les fichiers locaux et Google Drive.

Fournir des captures d'écran, rendus ou prévisualisations navigateur pour les travaux visuels importants lorsque possible.

Ne jamais exagérer la qualité ou le niveau d'achèvement d'un résultat.

## 13. Principe directeur

**Construire Djinns comme un jeu de grande qualité et commercialement viable.**

Le GDD définit ce qui doit être construit.

Le document Lore & Scénario définit l'univers narratif.

Les concept arts approuvés définissent les références visuelles.

Les décisions explicites de l'utilisateur définissent ce qui est accepté.

Ces instructions définissent la manière dont les agents doivent travailler et le niveau de qualité qu'ils doivent atteindre.

**Un résultat qui fonctionne n'est pas nécessairement un résultat suffisamment bon.**
