# Djinns — Game Design Document (GDD)

> **Documents compagnons :** [lore.md](lore.md), [scenario.md](scenario.md) & [balancing.md](balancing.md)  
> **Approche de production :** Vertical slice Acte 1 chapitres 2 et 3\. Puis approche itérative, chapitre par chapitre.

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

## 1\. Vision & Piliers du Projet

- **Genre :** JRPG tactique au tour par tour en 3D, inspiré de *Shin Megami Tensei V*.  
- **Univers :** Fantasy inspirée de la civilisation arabe médiévale et des *Mille et Une Nuits*.  
- **Rendu visuel :** 3D en **cel-shading** moderne (références : *Shin Megami Tensei V*, *Persona 5*, *Trails of Cold Steel IV*), fidèle aux concept arts de [concept-art/](../concept-art/) avec une production value, un rendu et un niveau de détail similaire à ces références. L’objectif est la production d’un jeu commercialement viable et non un prototype.  
- **Distribution cible :**  
  1. **Web (prioritaire)** : jouable directement dans un navigateur moderne via une simple URL.  
  2. **PC / Steam (ultérieur)** : encapsulation desktop (Tauri / Electron) sans réécriture du jeu.

---

## 2\. Règles du jeu

### 2.1 Typologie du jeu

#### 2.1.1 Commandes de combat et délais

| Commande | Délai de base |
| :---- | ----: |
| Garde | 0 |
| Attaque simple | 0 |
| Objet | 0 |
| Divination | 0 |
| Aptitude de rang 1 (faible) | \+2 |
| Aptitude de rang 2 (moyenne) | \+3 |
| Aptitude de rang 3 (forte) | \+4 |
| [Rituel du Calame (Bannissement)](#23-bannissement) | 0 |

Le [fonctionnement de la timeline](#221-timeline-et-état--focus-) définit le décompte des tours d’attente. La [Bravoure](#223-bravoure) modifie le délai des aptitudes.

#### 2.1.2 Types et liste des aptitudes

**Principes communs**

- **Types d’aptitudes :**  
  - **Physique :** techniques martiales ou de terrain (non magiques, calculées sur la **Force**, sans faiblesse élémentaire).  
  - **Eau, Feu, Vent, Terre :** aptitudes magiques (calculées sur l’**Intelligence**). Lorsqu’elles infligent des dégâts, elles suivent le [cycle de faiblesses](#214-éléments-et-faiblesses) et réduisent le compteur de [Rupture](#222-rupture).  
- **Catégorie d’effet :** chaque aptitude relève d’une ou plusieurs catégories parmi **Damage** (dégâts), **Heal** (soin / purification / réanimation), **Buff** (bonus allié) et **Nerf** (malus ou altération ennemie).  
- **Vocabulaire de puissance :** les dégâts s’expriment selon trois paliers fixes : **Dégâts \[élément\] faibles / modérés / lourds**.  
- **Rangs, délais et AP :** Toutes les aptitudes consomment des **AP** et possèdent un **rang (1, 2 ou 3\)** fixant leur délai de base (`+2`, `+3` ou `+4`, cf. [Commandes de combat et délais](#211-commandes-de-combat-et-délais)). Coûts de référence : **Rang 1** `5–6 AP`, **Rang 2** `12 AP`, **Rang 3** `20 AP`.  
- **Obtention :**  
  - **Protagonistes :** chaque personnage permanent dispose de **3 aptitudes propres** : une aptitude **innée** de rang 1, puis une de rang 2 et une de rang 3 débloquées par **niveau** (exception : **Heider**, personnage temporaire).  
  - [**Lien d’âme**](#24-lien-dâme) **:** chaque Djinn lié confère **1 aptitude dès le lien**, puis **1 seconde aptitude d’un rang supérieur à 100 % de maîtrise** (Mineur : rang 1 → 2 ; Majeur et Légendaire : rang 2 → 3 ; cf. [Maîtrise des Djinns](#241-maîtrise-des-djinns)).  
- **Hors combat :** Les aptitudes portant la mention *(hors combat)* sont utilisables depuis le menu *Aptitudes* ([Menus de gestion](#412-menus-de-gestion)), sans délai ni Focus, avec dépense immédiate d’AP.

**Aptitudes des protagonistes**

| Perso | Aptitude | Type | Catégorie | Rang / AP | Effet |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **Cassim** *(innée)* | **Frappe du calame** | Physique | Damage | 1 · 6 AP | Dégâts physiques faibles sur 1 ennemi. |
| ↳ *Niveau* | **Entaille brisante** | Physique | Damage / Nerf | 2 · 12 AP | Dégâts physiques modérés sur 1 ennemi ; réduit sa Défense (2 tours). |
| ↳ *Niveau* | **Jugement des Banou Sharif** | Physique | Damage | 3 · 20 AP | Dégâts physiques lourds sur 1 ennemi (bonus si cible en **Rupture**). |
| **Mahdi** *(innée)* | **Objet amplifié** | Physique | Buff | 1 · 5 AP | Utilise un objet en améliorant son efficacité de 20 %. |
| ↳ *Niveau* | **Poudre aveuglante** | Physique | Nerf | 2 · 12 AP | Réduit la Précision d’1 ennemi (2 tours). |
| ↳ *Niveau* | **Danse des lames** | Physique | Nerf | 3 · 20 AP | Réduit la Précision de tous les ennemis (2 tours). |
| **Lina** *(innée)* | **Onguent apaisant** | Eau | Heal | 1 · 5 AP | Restaure des HP faibles à 1 allié et dissipe le Poison *(hors combat)*. |
| ↳ *Niveau* | **Épine toxique** | Terre | Damage / Nerf | 2 · 12 AP | Dégâts de Terre modérés sur 1 ennemi et applique **Poison**. |
| ↳ *Niveau* | **Grâce de l’oasis** | Eau | Heal | 3 · 20 AP | Restaure des HP lourds à toute l’équipe *(hors combat)*. |
| **Heider** *(temp., innée)* | **Onde de clarté** | Vent | Damage / Nerf | 1 · 6 AP | Dégâts de Vent faibles sur 1 ennemi ; retarde son tour de `+1`. |
| ↳ *Innée* | **Lame ancienne** | Physique | Damage | 2 · 12 AP | Dégâts physiques modérés sur 1 ennemi. |
| **Yassine** *(innée)* | **Mauvais augure** | Vent | Nerf | 1 · 6 AP | Réduit Défense et Esquive d’1 ennemi (3 tours). |
| ↳ *Niveau* | **Cadran céleste** | Vent | Buff | 2 · 12 AP | Augmente l’Agilité de toute l’équipe (3 tours). |
| ↳ *Niveau* | **Alignement astral** | Vent | Buff | 3 · 20 AP | Augmente Force et Intelligence de toute l’équipe (3 tours). |
| **Badr** *(innée)* | **Main leste** | Physique | Damage | 1 · 5 AP | Dégâts physiques faibles sur 1 ennemi \+ chance de voler un objet. |
| ↳ *Niveau* | **Frappe des failles** | Physique | Damage | 2 · 12 AP | Dégâts physiques modérés sur 1 ennemi (taux critique élevé). |
| ↳ *Niveau* | **Assaut du pisteur** | Physique | Damage | 3 · 20 AP | Dégâts physiques lourds sur 1 ennemi ; ignore la Garde. |
| **Karim** *(innée)* | **Rempart de la Shurta** | Physique | Buff | 1 · 6 AP | Attire les attaques mono-cibles (**Provocation**) et réduit les dégâts subis (2 tours). |
| ↳ *Niveau* | **Coup de pavois** | Physique | Damage / Nerf | 2 · 12 AP | Dégâts physiques modérés sur 1 ennemi ; réduit sa Force (2 tours). |
| ↳ *Niveau* | **Bouclier fraternel** | Physique | Buff | 3 · 20 AP | Augmente la Défense de toute l’équipe (3 tours). |

**Aptitudes des Djinns**

| Djinn | Aptitude | Type | Catégorie | Rang / AP | Effet |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **Ifrit** *(Mineur)* | **Braise** | Feu | Damage | 1 · 6 AP | Dégâts de Feu faibles sur 1 ennemi. |
| ↳ *100 %* | **Ardeur d’Ifrit** | Feu | Buff | 2 · 12 AP | Augmente la Force de toute l’équipe (3 tours). |
| **Afrit** *(Majeur)* | **Colonne de braises** | Feu | Damage | 2 · 12 AP | Dégâts de Feu modérés sur tous les ennemis. |
| ↳ *100 %* | **Souffle ardent** | Feu | Nerf | 3 · 20 AP | Applique **Brûlure** et réduit la Défense de tous les ennemis (3 tours). |
| **Karb** *(Légendaire)* | **Embrasement** | Feu | Buff | 2 · 12 AP | Augmente Force et Intelligence de toute l’équipe (3 tours). |
| ↳ *100 %* | **Fournaise de Karb** | Feu | Damage / Nerf | 3 · 20 AP | Dégâts de Feu lourds sur tous les ennemis \+ applique **Brûlure**. |
| **Marid** *(Mineur)* | **Source vive** | Eau | Heal | 1 · 5 AP | Restaure des HP faibles à 1 allié *(hors combat)*. |
| ↳ *100 %* | **Éclat d’eau** | Eau | Damage | 2 · 12 AP | Dégâts d’Eau modérés sur 1 ennemi. |
| **Mared** *(Majeur)* | **Vague purifiante** | Eau | Damage | 2 · 12 AP | Dégâts d’Eau modérés sur tous les ennemis. |
| ↳ *100 %* | **Pluie salvatrice** | Eau | Heal | 3 · 20 AP | Restaure des HP lourds à toute l’équipe et dissipe toutes les altérations *(hors combat)*. |
| **Dandan** *(Légendaire)* | **Déluge primordial** | Eau | Damage / Nerf | 2 · 12 AP | Dégâts d’Eau modérés sur tous les ennemis ; dissipe leurs buffs. |
| ↳ *100 %* | **Renaissance des flots** | Eau | Heal | 3 · 20 AP | Ranime 1 allié K.O. avec 100 % de ses HP et dissipe ses altérations *(hors combat)*. |
| **Sila** *(Mineur)* | **Rafale** | Vent | Damage | 1 · 6 AP | Dégâts de Vent faibles sur 1 ennemi. |
| ↳ *100 %* | **Vent portant** | Vent | Buff | 2 · 12 AP | Augmente l’Agilité de toute l’équipe (3 tours). |
| **Sila’t** *(Majeur)* | **Souffle du désert** | Vent | Damage / Nerf | 2 · 12 AP | Dégâts de Vent modérés sur tous les ennemis ; retarde leur tour de `+1`. |
| ↳ *100 %* | **Mirage** | Vent | Buff | 3 · 20 AP | Augmente fortement l’Esquive et l’Agilité de toute l’équipe (3 tours). |
| **Vetala** *(Légendaire)* | **Alizé souverain** | Vent | Buff | 2 · 12 AP | Avance le prochain tour de toute l’équipe sur la timeline. |
| ↳ *100 %* | **Tempête de Vetala** | Vent | Damage / Nerf | 3 · 20 AP | Dégâts de Vent lourds sur tous les ennemis ; réduit leur Agilité (3 tours). |
| **Nasnas** *(Mineur)* | **Onde de choc** | Terre | Damage | 1 · 6 AP | Dégâts de Terre faibles sur 1 ennemi. |
| ↳ *100 %* | **Rempart d’argile** | Terre | Buff | 2 · 12 AP | Augmente la Défense et réduit les dégâts subis d’1 allié (3 tours). |
| **Nassar** *(Majeur)* | **Faille tellurique** | Terre | Damage / Nerf | 2 · 12 AP | Dégâts de Terre modérés sur tous les ennemis ; réduit leur Défense (2 tours). |
| ↳ *100 %* | **Bastion tellurique** | Terre | Buff | 3 · 20 AP | Augmente la Défense et réduit les dégâts subis par toute l’équipe (3 tours). |
| **Zahar** *(Légendaire)* | **Égide de pierre** | Terre | Buff | 2 · 12 AP | Immunise toute l’équipe à la **Rupture** (2 tours). |
| ↳ *100 %* | **Séisme du sanctuaire** | Terre | Damage | 3 · 20 AP | Dégâts de Terre lourds sur tous les ennemis \+ double impact **Rupture**. |

&nbsp;

Les règles communes de délai, de Focus et de dépense des AP figurent dans [Timeline et État « Focus »](#221-timeline-et-état--focus-).

#### 2.1.3 Types d’objets

**Principes communs**

- **Rôle tactique :** En combat, la commande **Objet** s’exécute avec un **délai de `0`** (immédiat, sans état *Focus* ni coût d’AP ; cf. [Commandes de combat et délais](#211-commandes-de-combat-et-délais)). Les objets ne bénéficient ni de **Bravoure**, ni de l’opportunité **Critical**.  
- **Nomenclature unifiée :** Chaque famille utilise un **nom unique** décliné par palier (`faible / modéré / lourd`) ou par effet afin de garder une lecture rapide en combat et dans les menus.  
- **Puissance des fioles élémentaires :** Les objets offensifs élémentaires infligent des **dégâts très faibles** (strictement inférieurs au palier *faible* des aptitudes de rang 1). Ils suivent le [cycle de faiblesses](#214-éléments-et-faiblesses) et réduisent le compteur de [Rupture](#222-rupture), offrant un levier tactique immédiat sans remplacer les aptitudes des Djinns.  
- **Hors combat :** Les objets portant la mention *(hors combat)* sont utilisables depuis le menu *Items* ([Menus de gestion](#412-menus-de-gestion)). Les conditions d’obtention, de stockage et de plafonds figurent dans [Inventaire](#27-inventaire).

**Types d’animations en combat**

Afin de distinguer immédiatement l’intention de l’action (offensive, soutien, fuite, bénédiction) tout en mutualisant les animations corporelles entre personnages, chaque consommable relève d’un type d’animation générique :

| Type d’animation | Geste & trajectoire | Familles associées |
| :---- | :---- | :---- |
| **Lancer tendu** | Envoi agressif et tendu façon *baseball* en direction d’1 ennemi. | **Fiole**, **Maléfice**, **Sablier** |
| **Envoi en cloche** *(ou **Envoi vertical**)* | Lancer doux en cloche vers 1 allié ; remplacé par un **Envoi vertical** doux vers le haut au-dessus du lanceur en cas d’auto-ciblage (ou d’effet de groupe). | **Remède**, **Infusion**, **Sels d’éveil** *(cloche uniquement)*, **Cataplasme** |
| **Jet au sol** | Lancer vertical appuyé vers le sol devant le lanceur. | **Fumigène** |
| **Élévation** | Objet brandi au ciel bras tendu (pose héroïque), identique en auto-ciblage ou sur un autre allié ; un effet lumineux matérialise l’application sur la cible. | **Talisman** |

L’aptitude innée **Objet amplifié** de Mahdi réutilise le même type d’animation que l’objet sélectionné, enrichi d’un surcroît visuel (aura/éclat d’amplification).

**Consommables de soin et de récupération**

| Famille | Objet | Usage | Animation | Pile max | Effet |
| :---- | :---- | :---- | :---- | ----: | :---- |
| **Remède** *(HP)* | **Remède faible** | Combat *(hors combat)* | Envoi en cloche / vertical | 10 | Restaure des HP faibles à 1 allié (`30 HP` de référence au départ). |
| ↳ | **Remède modéré** | Combat *(hors combat)* | ↳ | 10 | Restaure des HP modérés à 1 allié. |
| ↳ | **Remède lourd** | Combat *(hors combat)* | ↳ | 5 | Restaure des HP lourds à 1 allié. |
| ↳ | **Remède de groupe** | Combat *(hors combat)* | Envoi vertical | 5 | Restaure des HP modérés à toute l’équipe. |
| **Infusion** *(AP)* | **Infusion faible** | Combat *(hors combat)* | Envoi en cloche / vertical | 5 | Restaure des AP faibles à 1 allié. |
| ↳ | **Infusion modérée** | Combat *(hors combat)* | ↳ | 5 | Restaure des AP modérés à 1 allié. |
| ↳ | **Infusion lourde** | Combat *(hors combat)* | ↳ | 5 | Restaure des AP lourds à 1 allié. |
| **Sels d’éveil** *(K.O.)* | **Sels d’éveil faibles** | Combat *(hors combat)* | Envoi en cloche | 5 | Ranime 1 allié K.O. avec `30 %` de ses HP max. |
| ↳ | **Sels d’éveil lourds** | Combat *(hors combat)* | ↳ | 5 | Ranime 1 allié K.O. avec `100 %` de ses HP max. |
| **Cataplasme** *(Statuts)* | **Cataplasme anti-poison** | Combat *(hors combat)* | Envoi en cloche / vertical | 10 | Dissipe **Poison** sur 1 allié. |
| ↳ | **Cataplasme anti-brûlure** | Combat *(hors combat)* | ↳ | 10 | Dissipe **Brûlure** sur 1 allié. |
| ↳ | **Cataplasme purifiant** | Combat *(hors combat)* | ↳ | 5 | Dissipe toutes les altérations d’état sur 1 allié. |

**Consommables de combat (offensifs, buffs, debuffs et utilitaires)**

| Famille | Objet | Catégorie | Animation | Pile max | Effet |
| :---- | :---- | :---- | :---- | ----: | :---- |
| **Fiole** *(Élément)* | **Fiole de Feu** | Damage (Feu) | Lancer tendu | 10 | Dégâts de Feu **très faibles** sur 1 ennemi ; entame la **Rupture** si faiblesse. |
| ↳ | **Fiole d’Eau** | Damage (Eau) | ↳ | 10 | Dégâts d’Eau **très faibles** sur 1 ennemi ; entame la **Rupture** si faiblesse. |
| ↳ | **Fiole de Vent** | Damage (Vent) | ↳ | 10 | Dégâts de Vent **très faibles** sur 1 ennemi ; entame la **Rupture** si faiblesse. |
| ↳ | **Fiole de Terre** | Damage (Terre) | ↳ | 10 | Dégâts de Terre **très faibles** sur 1 ennemi ; entame la **Rupture** si faiblesse. |
| **Talisman** *(Buff)* | **Talisman de Force** | Buff | Élévation | 10 | Augmente la Force d’1 allié (3 tours). |
| ↳ | **Talisman d’Intelligence** | Buff | ↳ | 10 | Augmente l’Intelligence d’1 allié (3 tours). |
| ↳ | **Talisman de Défense** | Buff | ↳ | 10 | Augmente la Défense d’1 allié (3 tours). |
| ↳ | **Talisman d’Agilité** | Buff | ↳ | 10 | Augmente l’Agilité d’1 allié (3 tours). |
| **Maléfice** *(Debuff)* | **Maléfice de faiblesse** | Nerf | Lancer tendu | 10 | Réduit la Force d’1 ennemi (2 tours). |
| ↳ | **Maléfice d’oubli** | Nerf | ↳ | 10 | Réduit l’Intelligence d’1 ennemi (2 tours). |
| ↳ | **Maléfice de faille** | Nerf | ↳ | 10 | Réduit la Défense d’1 ennemi (2 tours). |
| ↳ | **Maléfice d’entrave** | Nerf | ↳ | 10 | Réduit l’Agilité d’1 ennemi (2 tours). |
| **Sablier** *(Timeline)* | **Sablier de stase** | Nerf | Lancer tendu | 5 | Retarde le prochain tour d’1 ennemi de `+2` (repousse aussi un *Focus* sans l’annuler ; non cumulable avant son prochain tour). |
| **Utilitaire** | **Fumigène** | Utilitaire | Jet au sol | 10 | Permet de fuir un combat ordinaire (sans effet contre les boss). |

**Objets clés**

Les **objets clés** regroupent les reliques et objets narratifs liés à la progression des chapitres et des donjons (ex. *Vieux calame d’Hichem*, *Feuilles de sauge amère*, *Clés des cachots*, *Registres des archives*, *Bague d’Elia*). Ils ne sont pas utilisables depuis la commande **Objet** en combat et ne peuvent être ni vendus ni jetés.

#### 2.1.4 Éléments et faiblesses

Le cycle de faiblesses relie les quatre éléments **Eau → Feu → Vent → Terre → Eau**.

- *Eau* bat *Feu*  
- *Feu* bat *Vent*  
- *Vent* bat *Terre*  
- *Terre* bat *Eau*

#### 2.1.5 Rangs et races de Djinns *(débloqué au Chapitre 3\)*

- Les djinns possèdent également des rangs hiérarchiques:  
  - Mineur  
  - Majeur  
  - Légendaire

| Élément | Rang mineur | Rang majeur | Rang légendaire |
| :---- | :---- | :---- | :---- |
| Feu | Ifrit | Afrit | Karb |
| Eau | Marid | Mared | Dandan |
| Vent | Sila | Sila't | Vetala |
| Terre | Nasnas | Nassar | Zahar |

Si un djinn n'est pas identifié (avant divination) alors on affiche juste sa classification comme djinn de feu mineur, ou djinn de vent majeur, etc.

### 2.2 Système de Combat : Focus Time Battle

Le **Focus Time Battle** est un système de combat au tour par tour dynamique centré sur la manipulation permanente d'une **timeline** visible à l'écran. Les combats ont lieu en environnement "instancié" après application d'une transition (effet de fumée/déflagration pour Djinns) avec une musique dédiée dans la grande tradition des JRPG.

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
  - Booste la puissance de la commande (**\+10 %** pour un djinn faible jusqu'à **\+30 %** pour un djinn fort, hors objets).  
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
- Les commandes se répartissent autour du combattant selon la [maquette Combat-Commandes](../concept-art/Combat%20-%20Commandes.jpeg).  
- Chaque commande dispose d’un raccourci direct. L’interface affiche les touches clavier en l’absence de manette standard et les boutons de la manette lorsqu’elle est détectée.  
- Gauche et droite changent de cible depuis le menu de commandes. **Attaque** frappe directement la cible affichée.  
- Gauche et droite changent de cible également après avoir sélectionné une aptitude ou commande demandant de choisir une cible.  
- Le choix de cible se fait directement en jeu via un curseur et non un menu.

### 2.3 Bannissement

#### 2.3.1 Étapes du bannissement en combat

1. **Divination.** Révèle l’élément, le rang, le Nom véritable et les faiblesses du djinn. Heider enseigne cette commande dans les catacombes au chapitre 3, à la [scène 3.3 du scénario](http://scenario.md). Elle devient disponible à partir de cet apprentissage.  
2. **Domination.** Affaiblir le djinn.  
3. **Rituel du Calame.** La commande s’active si la Divination a été effectuée. Elle se déclenche avec un [délai de 0](#211-commandes-de-combat-et-délais). Une courte cinématique montre le bannisseur calligraphier le Nom du djinn dans les airs en traits de lumière avec son calame et prononcer *« Ilā mārij min nār »*.

#### 2.3.2 Chances de réussite

La probabilité de réussite dépend des HP restants du djinn.

| HP restants | Chance de réussite |
| :---- | ----: |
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

Le Lien d’âme se débloque au chapitre 3\.

- ***1 seul djinn lié à la fois** : confère des bonus de stats, des affinités élémentaires, des aptitudes magiques, **1 bonus passif lié** et le coût `N%` de sa **Bravoure**.*  
- **3 passifs équipables maximum** avec le passif du djinn actuellement lié et **0 à 2 passifs maîtrisés**.  
- ***Représentation visuelle du lien :** la partie inférieure éthérée du djinn lié s'enroule autour de la taille du porteur comme une ceinture lumineuse (ex. Marid des Vents pour l'élément Vent, et non Marid des Sables, le sable relevant de la Terre).*

Les djinns légendaires ne peuvent pas être liés avant le chapitre 6\.

La typologie du jeu présente le [cycle de faiblesses élémentaires](#214-éléments-et-faiblesses) et le [tableau des rangs et races de Djinns](#215-rangs-et-races-de-djinns-débloqué-au-chapitre-3).

#### 2.4.1 Maîtrise des Djinns

Gagner de l’expérience avec un djinn lié fait progresser sa maîtrise. Une fois le djinn maîtrisé (`100 %`), son passif est débloqué définitivement (équipable comme passif maîtrisé quel que soit le djinn actuellement lié) et sa **seconde aptitude (de rang supérieur)** est débloquée (disponible tant que ce djinn est lié, cf. [Types et liste des aptitudes](#212-types-et-liste-des-aptitudes)).

### 2.5 Statistiques

Chaque personnage a les statistiques suivantes :

- **Vitalité :** Détermine les HP (`PV max = Vitalité × 6`).  
- **Force :** Détermine la puissance d’attaque et d’aptitude physique.  
- **Agilité :** Détermine la rapidité sur la timeline, la précision et la probabilité d’esquiver les attaques/aptitudes.  
- **Intelligence :** Détermine la puissance d’aptitude magique.  
- **Volonté :** Détermine les AP (`AP max = Volonté × 3`).

**Étalonnage de référence (niveau 1) :** **Cassim** sert de gabarit équilibré avec **`10` dans chaque statistique** (`VIT 10 · FOR 10 · AGI 10 · INT 10 · VOL 10`, soit `60 PV` et `30 AP`). Les autres protagonistes et les ennemis s’écartent de cette base selon leur rôle (par ex. **Mahdi** plus agile mais un peu moins fort et robuste). L’ensemble des tables chiffrées (personnages, ennemis, boss, objets et formules détaillées) est regroupé dans [balancing.md](balancing.md).

### 2.6 Équipe

#### 2.6.1 Gestion des membres de l’équipe

Cette rubrique accueille les règles de composition de l’équipe, de présence en combat et de changement de membres. Les règles de navigation figurent dans [Menus de gestion](#412-menus-de-gestion).

#### 2.6.2 Spécificités des protagonistes en combat

| Personnage | Arme & style initial | Passif / Particularité de combat |
| :---- | :---- | :---- |
| **Cassim** (18 ans) | Vieux calame d'Hichem (dégâts physiques) \+ cimeterre | Maîtrise le véritable rituel de bannissement dès le Chapitre 3\. Possède une aptitude physique dès le départ. Attaque du calame (`+10 %` de dégâts par rapport à une attaque normale). |
| **Mahdi** (14 ans) | Épée (cimeterre) | Dispose dès le départ de l’aptitude innée **Objet amplifié** (`+20 %` d’efficacité sur un objet, cf. [Aptitudes](#212-types-et-liste-des-aptitudes)). |
| **Lina** | Dague \+ herbes / maraboutisme sobre | Possède des **aptitudes magiques de soin dès le départ**. |
| **Heider** *(temporaire Ch. 3\)* | Cimeterre \+ calame ancien | 3e personnage jouable temporaire durant la remontée des catacombes et le boss de Bala. |

### 2.7 Inventaire

- **Inventaire partagé :** L’inventaire est commun à toute l’équipe et consultable depuis le menu **Items** ([Menus de gestion](#412-menus-de-gestion)), regroupé par catégories (*Soins*, *Combat*, *Objets clés*).  
- **Piles limitées :** Sur le modèle de *Shin Megami Tensei V*, chaque consommable possède un plafond de stockage strict (`10` pour les objets courants, `5` pour les objets puissants ou rares ; cf. [Types d’objets](#213-types-dobjets)). Ce plafond évite l’abus des actions à délai `0` et valorise l’exploration, le vol et le bannissement. L’achat en boutique est bloqué lorsqu’une pile est pleine ; un objet trouvé au-delà du plafond ne s’ajoute pas à la pile.  
- **Obtention :** L’économie d’objets reste volontairement simple (pas d’artisanat à ce stade). Les consommables s’obtiennent par :  
  - **Échoppes et souks** (Bala, Bassora, Qadira) contre des pièces d’or.  
  - **Exploration** : coffres et découvertes sur le terrain.  
  - **Combat** : butin de fin de combat, vol (**Main leste** de Badr et case d’opportunité **Steal**) et **bannissement d’un Djinn déjà banni** ([Effets du bannissement](#233-effets-du-bannissement)).  
- **Utilisation en combat :** La commande **Objet** se déclenche avec un [délai de `0`](#211-commandes-de-combat-et-délais), sans coût d’AP et sans état *Focus*. Elle n’est affectée ni par **Bravoure**, ni par l’opportunité **Critical**. L’objet est retiré de l’inventaire à son déclenchement.  
- **Amplification (Mahdi) :** Le bonus de `+20 %` passe uniquement par l’aptitude innée **Objet amplifié** (`Rang 1 · 5 AP`, délai `+2`). Il s’applique aux valeurs numériques (soins HP/AP et dégâts des fioles), pas aux effets binaires ni discrets (dissipation d’altération, Divination, fuite, délai de timeline ou durée des buffs/debuffs).  
- **Utilisation hors combat :** Seuls les objets portant la mention *(hors combat)* sont utilisables depuis le menu **Items**, sans délai ni dépense d’AP.

---

## 3\. Direction artistique

### 3.1 Rendu 3D Cel-Shading

- **Style :** Shaders *Toon* à paliers d'ombre nets, *rim lighting* chaud (soleil du désert / braises nocturnes), contours *outlines* fins, *bloom* sélectif sur les traits lumineux du calame, les failles dimensionnelles et les djinns.  
- **Environnements cibles (Arc 1–3) :** Ruelle/cour de Damas (nuit), route désertique rocailleuse, cité marchande de Bala (jour & nuit du Festival du Feu), échoppe de Lina, oasis verdoyante, cachots & catacombes embrasées, grand-place de Bala.

---

## 4\. Interface utilisateur

La présentation des actions en combat figure dans [Commandes et ciblage en combat](#225-commandes-et-ciblage-en-combat).

### 4.1 Menus du jeu

#### 4.1.1 Écran titre

L’écran titre suit la [maquette Title-screen.jpg](../concept-art/Title-screen.jpg).

**Entrées du menu**

| Entrée | Fonction |
| :---- | :---- |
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

L’accueil du menu de pause suit la [maquette Menu \- principal](../concept-art/Menu%20-%20principal.jpeg).

- **À gauche**, une colonne verticale présente six entrées dans l’ordre de la maquette. Chaque entrée associe un pictogramme à son nom. Un contour lumineux distingue l’entrée qui a le focus.  
- **Au centre et à droite**, les membres de l’équipe apparaissent en pied devant le décor illustré. Un cartouche sous chaque héros affiche son nom, ses jauges de HP et d’AP et un pictogramme d’élément. Cassim, Mahdi et Lina illustrent la composition de la maquette. L’écran affiche les membres présents à ce stade de l’aventure.  
- **En haut à droite**, un bandeau rappelle l’objectif en cours. « Se rendre à la porte ouest » est l’exemple visible sur la maquette.

**Entrées du menu**

| Entrée | Fonction |
| :---- | :---- |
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

## 5\. Architecture Technique

- **Stack cœur :** TypeScript \+ Vite \+ Three.js \+ React (UI superposée au canvas) \+ Vitest.  
- **Plateforme cibles :** Jeu à destination de navigateur sur desktop, tablette ou mobile. Portage steam éventuel possible à terme.

---

## 6\. Feuille de route

- **Phase 0 — Fondations :** GDD initial, récupération des concept arts, installation Blender, initialisation du repo TypeScript/Three.js \+ tests unitaires du *Focus Time Battle*.  
- **Phase 1 — Vertical Slice :** Chapitre 1 actes 2 et 3\. Ajouter des séquences jouables de test directement accessibles depuis le menu principal pour le combat et l'exploration/menu de gestion.  
- **Phase 2 — Chapitres 2 & 3:** Bala, échoppe de Lina, oasis, défaite face à Amir, cachots, Heider, catacombes, boss Kamil & Karb, recrutement de Lina.  
- **Phase 3 — Chapitres 4 à 8 :** Écriture détaillée puis production chapitre par chapitre après validation des Chapitres 1–3.  
- \*\*Phase 4 — Polish global \*\*  
- **Phase 5 à confirmer — Portage Steam.**