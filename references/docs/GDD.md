# Djinns — Game Design Document (GDD)

> **Documents compagnons :** *Lore.md & Scénario.md*  
> **Approche de production :** Vertical slice Acte 1 chapitres 2 et 3. Puis approche itérative, chapitre par chapitre. 

**Sommaire**

1. [Vision et piliers du projet](#1-vision--piliers-du-projet)
2. [Règles du jeu](#2-règles-du-jeu)
   - [Typologie du jeu](#21-typologie-du-jeu)
     - [Commandes de combat et délais](#211-commandes-de-combat-et-délais)
     - [Types et liste des aptitudes](#212-types-et-liste-des-aptitudes)
     - [Types d’objets](#213-types-dobjets)
     - [Éléments et faiblesses](#214-éléments-et-faiblesses)
     - [Rangs et races de Djinns](#215-rangs-et-races-de-djinns-débloqué-au-chapitre-3)
   - [Combat — Focus Time Battle](#22-système-de-combat--focus-time-battle)
     - [Commandes et ciblage en combat](#225-commandes-et-ciblage-en-combat)
   - [Bannissement](#23-bannissement)
   - [Lien d’âme](#24-lien-dâme)
     - [Maîtrise des Djinns](#241-maîtrise-des-djinns)
   - [Statistiques](#25-statistiques)
   - [Équipe](#26-équipe)
   - [Inventaire](#27-inventaire)
3. [Direction artistique](#3-direction-artistique)
4. [Interface utilisateur](#4-interface-utilisateur)
   - [Menus du jeu](#41-menus-du-jeu)
     - [Écran titre](#411-écran-titre)
     - [Menus de gestion](#412-menus-de-gestion)
5. [Architecture technique](#5-architecture-technique)
6. [Feuille de route](#6-feuille-de-route)

---

## 1. Vision & Piliers du Projet

- **Genre :** JRPG tactique au tour par tour en 3D, inspiré de *Shin Megami Tensei V*.  
- **Univers :** Fantasy inspirée de la civilisation arabe médiévale et des *Mille et Une Nuits*.  
- **Rendu visuel :** 3D en **cel-shading** moderne (références : *Shin Megami Tensei V*, *Persona 5*, *Trails of Cold Steel IV*), fidèle aux concept arts de [concept-art/](../concept-art/) avec une production value, un rendu et un niveau de détail similaire à ces références. L’objectif est la production d’un jeu commercialement viable et non un prototype.  
- **Distribution cible :**  
  1. **Web (prioritaire)** : jouable directement dans un navigateur moderne via une simple URL.  
  2. **PC / Steam (ultérieur)** : encapsulation desktop (Tauri / Electron) sans réécriture du jeu.

---

## 2. Règles du jeu

### 2.1 Typologie du jeu

#### 2.1.1 Commandes de combat et délais

| Commande | Délai de base |
|---|---:|
| Garde | 0 |
| Attaque simple | 0 |
| Objet | 0 |
| Divination | 0 |
| Aptitude de rang 1 (faible) | +2 |
| Aptitude de rang 2 (moyenne) | +3 |
| Aptitude de rang 3 (forte) | +4 |
| [Rituel du Calame (Bannissement)](#23-bannissement) | 0 |

Le [fonctionnement de la timeline](#221-timeline-et-état--focus-) définit le décompte des tours d’attente. La [Bravoure](#223-bravoure) modifie le délai des aptitudes.

#### 2.1.2 Types et liste des aptitudes

Cette rubrique accueille les familles d’aptitudes et la liste des aptitudes individuelles. Pour chacune, indiquer son type, son rang, son effet et comment elle s’obtient. Toutes les aptitudes consomment des AP.

Les règles communes de délai, de Focus et de dépense des AP figurent dans [Timeline et État « Focus »](#221-timeline-et-état--focus-). Les aptitudes propres aux héros figurent dans [Spécificités des protagonistes en combat](#262-spécificités-des-protagonistes-en-combat) et les aptitudes conférées par les Djinns dans [Lien d’âme](#24-lien-dâme).

#### 2.1.3 Types d’objets

Cette rubrique accueille les catégories d’objets et leurs effets. Les conditions d’obtention, de stockage et d’utilisation figurent dans [Inventaire](#27-inventaire).

#### 2.1.4 Éléments et faiblesses

Le cycle de faiblesses relie les quatre éléments **Eau → Feu → Vent → Terre → Eau**.

- *Eau* bat *Feu*
- *Feu* bat *Vent*
- *Vent* bat *Terre*
- *Terre* bat *Eau*

#### 2.1.5 Rangs et races de Djinns *(débloqué au Chapitre 3)*

- Les djinns possèdent également des rangs hiérarchiques:
	- Mineur
	- Majeur
	- Légendaire
	
| Élément | Rang mineur | Rang majeur | Rang légendaire |
|---|---|---|---|
| Feu | Ifrit | Afrit | Karb |
| Eau | Marid | Mared | Dandan |
| Vent | Sila | Sila't | Vetala |
| Terre | Nasnas | Nassar | Zahar |

Si un djinn n'est pas identifié (avant divination) alors on affiche juste sa classification comme djinn de feu mineur, ou djinn de vent majeur, etc.

### 2.2 Système de Combat : Focus Time Battle

Le **Focus Time Battle** est un système de combat au tour par tour dynamique centré sur la manipulation permanente d'une **timeline** visible à l'écran.
Les combats ont lieu en environnement "instancié" après application d'une transition (effet de fumée/déflagration pour Djinns) avec une musique dédiée dans la grande tradition des JRPG.

#### 2.2.1 Timeline et État « Focus »

1. **Ordre initial.** Les alliés et ennemis entrent dans la frise selon leur **Agilité**. La frise affiche les prochains tours et répète le portrait d’un combattant s’il doit jouer plusieurs fois dans cet intervalle.
2. **Délai d’une commande.** Un délai `+N` fait attendre `N` tours résolus par d’autres combattants. Un tour compte si l’action est esquivée ou consiste à se mettre en garde. En duel, `+2` laisse donc l’adversaire agir deux fois avant le déclenchement de l’aptitude. Les valeurs de base figurent dans [Commandes de combat et délais](#211-commandes-de-combat-et-délais).
3. **Préparation et Focus.** Avant validation, la frise marque le créneau d’exécution prévu. Confirmer une aptitude retardée fixe sa cible et place le lanceur en **Focus**. La frise actualise la prévision à mesure que le combat évolue.
4. **Exécution et AP.** Après le dernier tour d’attente, l’aptitude se déclenche automatiquement sur la cible choisie. Les AP disponibles sont vérifiés au choix et dépensés à l’exécution. Si le lanceur est mis K.O. pendant le Focus, l’aptitude est annulée et ses AP restent disponibles.
5. **Retour à l’état Prêt.** Après l’exécution, le prochain tour normal est calculé à partir du moment de l’action selon l’**Agilité**. Le menu s’ouvre à ce tour normal. Un combattant quitte aussi l’état **Prêt** quand il entre en **Garde**, en **Rupture** ou tombe **K.O.** (`0 HP`).

#### 2.2.2 Rupture

- Chaque ennemi possède un **compteur de Rupture** propre.  
- Toucher une **faiblesse élémentaire** (ou activer une opportunité *Rupture*) réduit ce compteur.  
- Lorsque le compteur atteint `0`, l'ennemi subit une **Rupture** :  
  - Son prochain tour est **retardé de `2` sur la timeline**.  
  - Sa **défense est réduite pendant `1` tour**.  
  - S'il était en état *Bravoure*, celui-ci est annulé.  
- Le joueur est en **Rupture** à la première faiblesse élémentaire touchée.

#### 2.2.3 Bravoure

- Avant de choisir sa commande, un héros peut sacrifier **`N%` de ses HP max** (le pourcentage et les bonus dépendent du **Djinn équipé** via le Lien d'âme).  
- **Effets de Bravoure :**  
  - Réduit le **délai des aptitudes d’un tour**.
  - Booste la puissance de la commande (**+10 %** pour un djinn faible jusqu'à **+30 %** pour un djinn fort, hors objets).  
  - Restaure **50 % des HP sacrifiés** si une faiblesse ennemie est touchée.  
- **Durée :** Reste actif jusqu'au prochain tour du personnage ou jusqu'à ce qu'il soit **Broken**.
- Bravoure n'est disponible qu'après le premier lien d'âme effectué.

#### 2.2.4 Cases d'Opportunité sur la Timeline *(optionnel — à tester en prototype)*

Inspirées de *Trails of Cold Steel*, des cases bonus peuvent apparaître sur certains crans de la timeline :

- **HP Heal 10% / 50%** : restaure `10 %` ou `50 %` des HP max.  
- **Dmg Up 10% / 50%** : augmente les dégâts de l'action de `10 %` ou `50 %`.  
- **Critical** : toutes les actions (attaques, aptitudes, soins — hors objets) deviennent critiques.  
- **Steal** : vole un objet à la cible si elle est touchée.  
- **Rupture** : déclenche directement un *Rupture* sur la cible si elle est touchée.

*(Implémenté derrière un interrupteur de configuration afin d'évaluer en jeu si cela enrichit la tactique sans alourdir la lecture.)*

#### 2.2.5 Commandes et ciblage en combat

- Pendant le choix d’une commande, la caméra se place derrière le combattant actif et cadre la cible sélectionnée. 
- Les commandes se répartissent autour du combattant selon la [maquette Combat-Commandes](<../concept-art/Combat - Commandes.jpeg>).
- Chaque commande dispose d’un raccourci direct. L’interface affiche les touches clavier en l’absence de manette standard et les boutons de la manette lorsqu’elle est détectée.
- Gauche et droite changent de cible depuis le menu de commandes. **Attaque** frappe directement la cible affichée. 
- Gauche et droite changent de cible également après avoir sélectionné une aptitude ou commande demandant de choisir une cible.
- Le choix de cible se fait directement en jeu via un curseur et non un menu.

### 2.3 Bannissement

#### 2.3.1 Étapes du bannissement en combat

1. **Divination.** Révèle l’élément, le rang, le Nom véritable et les faiblesses du djinn. Heider enseigne cette commande dans les catacombes au chapitre 3, à la [scène 3.3 du scénario](scenario.md). Elle devient disponible à partir de cet apprentissage.
2. **Domination.** Affaiblir le djinn.
3. **Rituel du Calame.** La commande s’active si la Divination a été effectuée. Elle se déclenche avec un [délai de 0](#211-commandes-de-combat-et-délais). Une courte cinématique montre le bannisseur calligraphier le Nom du djinn dans les airs en traits de lumière avec son calame et prononcer *« Ilā mārij min nār »*.

#### 2.3.2 Chances de réussite

La probabilité de réussite dépend des HP restants du djinn.

| HP restants | Chance de réussite |
|---|---:|
| Plus de 40 % | 0 % |
| Entre 30 % et 40 % | 50 % |
| Entre 20 % et 30 % | 60 % |
| Entre 10 % et 20 % | 70 % |
| Moins de 10 % | 80 % |


#### 2.3.3 Effets du bannissement

- **Réussite.** Le djinn se dissout en essence primordiale et disparaît de la zone de combat dans un éclat de lumière. Le bannissement équivaut à un K.O. pour cet ennemi.
- **Échec.** Le djinn attaque le bannisseur.
- **Djinn déjà banni.** Une nouvelle réussite permet, selon le hasard, d’obtenir un objet consommable ou de récupérer des HP ou des AP. Réussir à bannir un djinn déjà banni booste sa jauge de maitrîse de 10%.

### 2.4 Lien d’âme

Le Lien d’âme se débloque au chapitre 3.

- ***1 seul djinn lié à la fois** : confère des bonus de stats, des affinités élémentaires, des aptitudes magiques, **1 bonus passif lié** et le coût `N%` de sa **Bravoure**.*  
- **3 passifs équipables maximum** avec le passif du djinn actuellement lié et **0 à 2 passifs maîtrisés**.
- ***Représentation visuelle du lien :** la partie inférieure éthérée du djinn lié s'enroule autour de la taille du porteur comme une ceinture lumineuse (ex. Marid des Vents pour l'élément Vent, et non Marid des Sables, le sable relevant de la Terre).*

Les djinns légendaires ne peuvent pas être liés avant le chapitre 6.

La typologie du jeu présente le [cycle de faiblesses élémentaires](#214-éléments-et-faiblesses) et le [tableau des rangs et races de Djinns](#215-rangs-et-races-de-djinns-débloqué-au-chapitre-3).

#### 2.4.1 Maîtrise des Djinns

Gagner de l’expérience avec un djinn lié fait progresser sa maîtrise. Une fois le djinn maîtrisé, son passif est débloqué définitivement. Le joueur peut alors l’équiper comme passif maîtrisé, quel que soit le djinn actuellement lié.

### 2.5 Statistiques

Chaque personnage a les statistiques suivantes :

- **Vitalité :** Détermine les HP.  
- **Force :** Détermine la puissance d’attaque et d’aptitude physique.  
- **Agilité :** Détermine la rapidité, la précision et la probabilité d’esquiver les attaques/aptitudes.  
- **Intelligence :** Détermine la puissance d’aptitude magique.  
- **Volonté :** Détermine les AP.

### 2.6 Équipe

#### 2.6.1 Gestion des membres de l’équipe

Cette rubrique accueille les règles de composition de l’équipe, de présence en combat et de changement de membres. Les règles de navigation figurent dans [Menus de gestion](#412-menus-de-gestion).

#### 2.6.2 Spécificités des protagonistes en combat

| Personnage | Arme & style initial | Passif / Particularité de combat |
| :---- | :---- | :---- |
| **Cassim** (18 ans) | Vieux calame d'Hichem (dégâts physiques) + cimeterre | Maîtrise le véritable rituel de bannissement dès le Chapitre 3. Possède une aptitude physique dès le départ. Attaque du calame (`+10 %` de dégâts par rapport à une attaque normale). |
| **Mahdi** (14 ans) | Épée (cimeterre) | **`+20 %` d'efficacité** sur les **objets**. |
| **Lina** | Dague + herbes / maraboutisme sobre | Possède des **aptitudes magiques de soin dès le départ**. |
| **Heider** *(temporaire Ch. 3)* | Cimeterre + calame ancien | 3e personnage jouable temporaire durant la remontée des catacombes et le boss de Bala. |

### 2.7 Inventaire

Cette rubrique accueille les règles d’obtention, de stockage et d’utilisation des objets, en exploration et en combat. Le délai de la commande **Objet** figure dans [Commandes de combat et délais](#211-commandes-de-combat-et-délais).

---

## 3. Direction artistique

### 3.1 Rendu 3D Cel-Shading

- **Style :** Shaders *Toon* à paliers d'ombre nets, *rim lighting* chaud (soleil du désert / braises nocturnes), contours *outlines* fins, *bloom* sélectif sur les traits lumineux du calame, les failles dimensionnelles et les djinns.  
- **Environnements cibles (Arc 1–3) :** Ruelle/cour de Damas (nuit), route désertique rocailleuse, cité marchande de Bala (jour & nuit du Festival du Feu), échoppe de Lina, oasis verdoyante, cachots & catacombes embrasées, grand-place de Bala.

---

## 4. Interface utilisateur

La présentation des actions en combat figure dans [Commandes et ciblage en combat](#225-commandes-et-ciblage-en-combat).

### 4.1 Menus du jeu

#### 4.1.1 Écran titre

L’écran titre suit la [maquette Title-screen.jpg](../concept-art/Title-screen.jpg).

**Entrées du menu**

| Entrée | Fonction |
|---|---|
| **Continuer** | Reprendre directement depuis la sauvegarde valide la plus récente. |
| **Nouvelle partie** | Démarrer l’aventure depuis le prologue. |
| **Charger** | Ouvrir la liste des sauvegardes pour choisir celle à reprendre. |
| **Paramètres** | Ouvrir les réglages du jeu depuis l’écran titre. |

**Navigation**

- **Haut / Bas** parcourt les entrées disponibles. **A / Croix** ou **Entrée** valide la sélection. Un clic ou un toucher active directement l’entrée.
- Avec une sauvegarde disponible, le focus initial est sur **Continuer**. En l’absence de sauvegarde valide, **Continuer** et **Charger** sont grisés et le focus initial est sur **Nouvelle partie**.
- **Rond / B / Échap** ramène à l’écran titre depuis les écrans **Charger** et **Paramètres**, avec le focus sur l’entrée d’origine.

**Accès directs de la vertical slice**

Le prototype présente un groupe séparé **Accès directs** avec **Exploration & Menus**, **Combat — Focus Time Battle** et **Cinématiques**. Ces entrées ouvrent les séquences de test prévues dans la [feuille de route](#6-feuille-de-route).

#### 4.1.2 Menus de gestion

L’accueil du menu de pause suit la [maquette Menu - principal](<../concept-art/Menu - principal.jpeg>).

- **À gauche**, une colonne verticale présente six entrées dans l’ordre de la maquette. Chaque entrée associe un pictogramme à son nom. Un contour lumineux distingue l’entrée qui a le focus.
- **Au centre et à droite**, les membres de l’équipe apparaissent en pied devant le décor illustré. Un cartouche sous chaque héros affiche son nom, ses jauges de HP et d’AP et un pictogramme d’élément. Cassim, Mahdi et Lina illustrent la composition de la maquette. L’écran affiche les membres présents à ce stade de l’aventure.
- **En haut à droite**, un bandeau rappelle l’objectif en cours. « Se rendre à la porte ouest » est l’exemple visible sur la maquette.

**Entrées du menu**

| Entrée | Fonction |
|---|---|
| **Aptitudes** | Utiliser les aptitudes accessibles hors combat. |
| **Items** | Utiliser les consommable et Consulter les objets et les quantités disponibles dans l’[inventaire](#27-inventaire). |
| **Lien d’âme** | Gérer le Djinn lié et les passifs équipés du héros sélectionné. Les règles de lien et de maîtrise figurent dans [Lien d’âme](#24-lien-dâme). |
| **Djinns** | Consulter les Djinns disponibles, leur élément et leur rang. |
| **Charger/Sauvegarder** | Sauvegarder la partie ou charger une sauvegarde disponible. |
| **Paramètres** | Accéder aux réglages du jeu, dont le son. |

**Navigation**

- Sur l’accueil, **Haut / Bas** déplace le focus dans la colonne et **A / Croix** ou **Entrée** ouvre l’entrée sélectionnée. L’ouverture d’un sous-menu replie complètement la colonne de gauche pour laisser la place au contenu actif.
- Dans un sous-menu, la barre supérieure affiche son nom et permet de passer au précédent ou au suivant avec **L1 / R1** ou **Q / E**. Dans les écrans propres à un héros, **L2 / R2** ou le sélecteur en haut permet de changer de membre.
- Dans **Lien d’âme**, **Haut / Bas** parcourt les quatre emplacements dans l’ordre *Djinn lié* → *Passif lié* → *Passif maîtrisé 1* → *Passif maîtrisé 2*. Valider ouvre le tiroir filtré pour cet emplacement. **Haut / Bas** parcourt alors les choix du tiroir.
- **Rond / B / Échap** ferme d’abord le tiroir s’il est ouvert. Depuis un sous-menu, cette commande ramène à l’accueil avec le focus sur l’entrée active. Depuis l’accueil, elle ferme le menu de pause et reprend l’exploration.

---

## 5. Architecture Technique

- **Stack cœur :** TypeScript + Vite + Three.js + React (UI superposée au canvas) + Vitest. 
- **Plateforme cibles :** Jeu à destination de navigateur sur desktop, tablette ou mobile. Portage steam éventuel possible à terme.

---

## 6. Feuille de route

- **Phase 0 — Fondations :** GDD initial, récupération des concept arts, installation Blender, initialisation du repo TypeScript/Three.js + tests unitaires du *Focus Time Battle*.  
- **Phase 1 — Vertical Slice :** Chapitre 1 actes 2 et 3. Ajouter des séquences jouables de test directement accessibles depuis le menu principal pour le combat et l'exploration/menu de gestion.   
- **Phase 2 — Chapitres 2 & 3:** Bala, échoppe de Lina, oasis, défaite face à Amir, cachots, Heider, catacombes, boss Kamil & Karb, recrutement de Lina.  
- **Phase 3 — Chapitres 4 à 8 :** Écriture détaillée puis production chapitre par chapitre après validation des Chapitres 1–3.  
- **Phase 4 — Polish global **
- **Phase 5 à confirmer — Portage Steam.**
