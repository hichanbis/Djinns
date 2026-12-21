# Djinns — Game Design Document (GDD)

> **Documents compagnons :** *Lore.md & Scénario.md*  
> **Approche de production :** Vertical slice Acte 1 chapitres 2 et 3. Puis approche itérative, chapitre par chapitre. 

---

## 1\. Vision & Piliers du Projet

- **Genre :** JRPG tactique au tour par tour en 3D, inspiré de *Shin Megami Tensei V*.  
- **Univers :** Fantasy inspirée de la civilisation arabe médiévale et des *Mille et Une Nuits*.  
- **Rendu visuel :** 3D en **cel-shading** moderne (références : *Shin Megami Tensei V*, *Persona 5*, *Trails of Cold Steel IV*), fidèle aux concept arts de [concept-art/](../concept-art/) avec une production value, un rendu et un niveau de détail similaire à ces références. L’objectif est la production d’un jeu commercialement viable et non un prototype.  
- **Distribution cible :**  
  1. **Web (prioritaire)** : jouable directement dans un navigateur moderne via une simple URL.  
  2. **PC / Steam (ultérieur)** : encapsulation desktop (Tauri / Electron) sans réécriture du jeu.

---

## 2\. Système de Combat : Focus Time Battle

Le **Focus Time Battle** est un système de combat au tour par tour dynamique centré sur la manipulation permanente d'une **timeline** visible à l'écran.
Les combats ont lieu en environnement "instancié" après application d'une transition (effet de fumée/déflagration pour Djinns) avec une musique dédiée dans la grande tradition des JRPG.

### 2.1 Timeline et État « Focus »

1. **Ordre initial.** Les alliés et ennemis entrent dans la frise selon leur **Agilité**. La frise affiche les prochains tours et répète le portrait d’un combattant s’il doit jouer plusieurs fois dans cet intervalle.
2. **Délai d’une commande.** Un délai `+N` fait attendre `N` tours résolus par d’autres combattants. Un tour compte si l’action est esquivée ou consiste à se mettre en garde. En duel, `+2` laisse donc l’adversaire agir deux fois avant le déclenchement de l’aptitude.
   - **Garde :** `0`  
   - **Attaque simple / Objet :** `0`  
   - **Divination :** `0`  
   - **Aptitude Niveau 1 (faible) :** `+2`  
   - **Aptitude Niveau 2 (moyenne) :** `+3`  
   - **Aptitude Niveau 3 (forte) :** `+4`  
3. **Préparation et Focus.** Avant validation, la frise marque le créneau d’exécution prévu. Confirmer une aptitude retardée fixe sa cible et place le lanceur en **Focus**. La frise actualise la prévision à mesure que le combat évolue.
4. **Exécution et AP.** Après le dernier tour d’attente, l’aptitude se déclenche automatiquement sur la cible choisie. Les AP disponibles sont vérifiés au choix et dépensés à l’exécution. Si le lanceur est mis K.O. pendant le Focus, l’aptitude est annulée et ses AP restent disponibles.
5. **Retour à l’état Prêt.** Après l’exécution, le prochain tour normal est calculé à partir du moment de l’action selon l’**Agilité**. Le menu s’ouvre à ce tour normal. Un combattant quitte aussi l’état **Prêt** quand il entre en **Garde**, en **Rupture** ou tombe **K.O.** (`0 HP`).

### 2.2 Rupture

- Chaque ennemi possède un **compteur de Rupture** propre.  
- Toucher une **faiblesse élémentaire** (ou activer une opportunité *Rupture*) réduit ce compteur.  
- Lorsque le compteur atteint `0`, l'ennemi subit une **Rupture** :  
  - Son prochain tour est **retardé de `2` sur la timeline**.  
  - Sa **défense est réduite pendant `1` tour**.  
  - S'il était en état *Bravoure*, celui-ci est annulé.  
- Le joueur est en **Rupture** à la première faiblesse élémentaire touchée.

### 2.3 Bravoure

- Avant de choisir sa commande, un héros peut sacrifier **`N%` de ses HP max** (le pourcentage et les bonus dépendent du **Djinn équipé** via le Lien d'âme).  
- **Effets de Bravoure :**  
  - Réduit le **délai des aptitudes d’un tour**.
  - Booste la puissance de la commande (**\+10 %** pour un djinn faible jusqu'à **\+30 %** pour un djinn fort, hors objets).  
  - Restaure **50 % des HP sacrifiés** si une faiblesse ennemie est touchée.  
- **Durée :** Reste actif jusqu'au prochain tour du personnage ou jusqu'à ce qu'il soit **Broken**.
- Bravoure n'est disponible qu'après le premier lien d'âme effectué.

### 2.4 Cases d'Opportunité sur la Timeline *(optionnel — à tester en prototype)*

Inspirées de *Trails of Cold Steel*, des cases bonus peuvent apparaître sur certains crans de la timeline :

- **HP Heal 10% / 50%** : restaure `10 %` ou `50 %` des HP max.  
- **Dmg Up 10% / 50%** : augmente les dégâts de l'action de `10 %` ou `50 %`.  
- **Critical** : toutes les actions (attaques, aptitudes, soins — hors objets) deviennent critiques.  
- **Steal** : vole un objet à la cible si elle est touchée.  
- **Rupture** : déclenche directement un *Rupture* sur la cible si elle est touchée.

*(Implémenté derrière un interrupteur de configuration afin d'évaluer en jeu si cela enrichit la tactique sans alourdir la lecture.)*

### 2.5 Statistiques

Chaque personnage a les statistiques suivantes :

- **Vitalité :** Détermine les HP.  
- **Force :** Détermine la puissance d’attaque et d’aptitude physique.  
- **Agilité :** Détermine la rapidité, la précision et la probabilité d’esquiver les attaques/aptitudes.  
- **Intelligence :** Détermine la puissance d’aptitude magique.  
- **Volonté :** Détermine les AP. Toutes les aptitudes consomment des AP.

---

## 3\. Boucle de Bannissement & Lien d'âme

### 3.1 Les 3 étapes du Bannissement (héritage Banou Sharif)

Vaincre un djinn uniquement par les dégâts ne fait que le repousser temporairement. Pour le bannir définitivement :

1. **Divination.** Commande de combat permettant de percer les apparences du djinn pour révéler son **élément**, son **rang** et son **Nom véritable**, ainsi que ses faiblesses. Heider l’enseigne dans les catacombes au chapitre 3, à la [scène 3.3 du scénario](scenario.md). La commande est disponible à partir de cet apprentissage.
2. **Domination :** Affaiblir le djinn / briser sa garde en combat.  
3. **Rituel du Calame (Bannissement) :** Bouton dédié en combat — débloqué dès que la **Divination est effectuée** et que le djinn est **affaibli** (`HP ≤ 25 %` ou en état `Rupture`) — déclenchant une **mini-cutscene non jouable** : le bannisseur calligraphie le Nom du djinn dans les airs en traits de lumière avec son calame et prononce *« Ilā mārij min nār »*, dissolvant le djinn en **essence primordiale**.

### 3.2 Éléments & Lien d'âme *(débloqué au Chapitre 3\)*

- **Les 4 éléments (cycle de faiblesses) :** **Eau \> Feu \> Vent \> Terre \> Eau**  
  - *Eau* bat *Feu*  
  - *Feu* bat *Vent*  
  - *Vent* bat *Terre*  
  - *Terre* bat *Eau*  
- ***1 seul djinn lié à la fois** (pour le moment) : confère des bonus de stats, des affinités élémentaires, des aptitudes magiques, **1 bonus passif lié** et le coût `N%` de sa **Bravoure**.*  
- ***3 passifs équipables maximum** : le passif du djinn actuellement lié \+ **0 à 2 passifs maîtrisés** (débloqués une fois suffisamment d'expérience/maîtrise acquise avec un djinn, puis réutilisables même sans l'avoir équipé).*  
- ***Représentation visuelle du lien :** la partie inférieure éthérée du djinn lié s'enroule autour de la taille du porteur comme une ceinture lumineuse (ex. Marid des Vents pour l'élément Vent, et non Marid des Sables, le sable relevant de la Terre).*

### 3.3 Rangs et races de Djinns *(débloqué au Chapitre 3\)*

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
Les djinns légendaires ne peuvent pas être liés avant le chapitre 6.
---

## 4\. Spécificités des protagonistes en combat

| Personnage | Arme & style initial | Passif / Particularité de combat |
| :---- | :---- | :---- |
| **Cassim** (18 ans) | Vieux calame d'Hichem (dégâts physiques) \+ cimeterre | Maîtrise le véritable rituel de bannissement dès le Chapitre 3\. Possède une aptitude physique dès le départ. Attaque du calame (`+10 %` de dégâts par rapport à une attaque normale). |
| **Mahdi** (14 ans) | Épée (cimeterre) | **`+20 %` d'efficacité** sur les **objets**. |
| **Lina** | Dague \+ herbes / maraboutisme sobre | Possède des **aptitudes magiques de soin dès le départ**. |
| **Heider** *(temporaire Ch. 3\)* | Cimeterre \+ calame ancien | 3e personnage jouable temporaire durant la remontée des catacombes et le boss de Bala. |

---

## 5\. Direction Artistique 3D & Interface (UI)

### 5.1 Rendu 3D Cel-Shading

- **Style :** Shaders *Toon* à paliers d'ombre nets, *rim lighting* chaud (soleil du désert / braises nocturnes), contours *outlines* fins, *bloom* sélectif sur les traits lumineux du calame, les failles dimensionnelles et les djinns.  
- **Environnements cibles (Arc 1–3) :** Ruelle/cour de Damas (nuit), route désertique rocailleuse, cité marchande de Bala (jour & nuit du Festival du Feu), échoppe de Lina, oasis verdoyante, cachots & catacombes embrasées, grand-place de Bala.

### 5.2 Refonte de l'UI & Ergonomie manette *(à ajouter à la section existante)*

* **Repli du menu principal :** lorsqu'on entre dans un sous-menu (*Aptitudes*, *Items*, *Lien d'âme*, *Djinns*, etc.), la colonne verticale de gauche se replie / disparaît complètement pour laisser tout l'écran au sous-menu actif et éviter tout conflit de focus.  
* **Navigation manette déterministe (ex. écran *Lien d'âme*) :**  
  * **Haut / Bas :** parcourt uniquement la pile verticale d'emplacements (`Djinn lié` → `Passif lié` → `Passif maîtrisé 1` → `Passif maîtrisé 2`), puis la liste filtrée après validation (`A` / `Croix`).  
  * **L1 / R1 :** passe directement au menu principal précédent / suivant.  
  * **Onglets dédiés en haut (`L2 / R2` ou sélecteur dédié) :** bascule entre les héros (*Cassim*, *Mahdi*, *Lina*).  
  * **Rond / Cercle / Échap :** ferme le tiroir de sélection si ouvert, sinon ramène au menu principal.

&nbsp;

### 5.3 Commandes et ciblage en combat

- Pendant le choix d’une commande, la caméra se place derrière le combattant actif et cadre la cible sélectionnée. 
- Les commandes se répartissent autour du combattant selon la [maquette Combat-Commandes](<../concept-art/Combat - Commandes.jpeg>).
- Chaque commande dispose d’un raccourci direct. L’interface affiche les touches clavier en l’absence de manette standard et les boutons de la manette lorsqu’elle est détectée.
- Gauche et droite changent de cible depuis le menu de commandes. **Attaque** frappe directement la cible affichée. 
- Gauche et droite changent de cible également après avoir sélectionné une aptitude ou commande demandant de choisir une cible.
- Le choix de cible se fait directement en jeu via un curseur et non un menu.

---

## 6\. Architecture Technique

- **Stack cœur :** TypeScript \+ Vite \+ Three.js \+ React (UI superposée au canvas) \+ Vitest. 
- **Plateforme cibles :** Jeu à destination de navigateur sur desktop, tablette ou mobile. Portage steam éventuel possible à terme.
---

## 7\. Feuille de route

- **Phase 0 — Fondations :** GDD initial, récupération des concept arts, installation Blender, initialisation du repo TypeScript/Three.js \+ tests unitaires du *Focus Time Battle*.  
- **Phase 1 — Vertical Slice :** Chapitre 1 actes 2 et 3. Ajouter des séquences jouables de test directement accessibles depuis le menu principal pour le combat et l'exploration/menu de gestion.   
- **Phase 2 — Chapitres 2 & 3:** Bala, échoppe de Lina, oasis, défaite face à Amir, cachots, Heider, catacombes, boss Kamil & Karb, recrutement de Lina.  
- **Phase 3 — Chapitres 4 à 8 :** Écriture détaillée puis production chapitre par chapitre après validation des Chapitres 1–3.  
- **Phase 4 — Polish global **
- **Phase 5 à confirmer — Portage Steam.**
