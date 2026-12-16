# Djinns — Game Design Document (GDD)

> **Statut :** Version 0.1 (Phase 0 — Cadrage)  
> **Document compagnon :** *Djinns - Lore & Scénario* (bible narrative)  
> **Approche de production :** Itérative, chapitre par chapitre. Priorité absolue à la validation du cœur de jeu sur les **Chapitres 1 à 3** (Arc de Damas → Bala) avant d'écrire et de produire les Chapitres 4 à 8.

---

## 1. Vision & Piliers du Projet

- **Genre :** JRPG tactique au tour par tour en 3D, inspiré de *Shin Megami Tensei V*.
- **Univers :** Fantasy inspirée de la civilisation arabe médiévale et des *Mille et Une Nuits*.
- **Rendu visuel :** 3D en **cel-shading** moderne (références : *Shin Megami Tensei V*, *Persona 5*, *Trails of Cold Steel IV*), fidèle aux concept arts de [concept-art/](../concept-art/).
- **Distribution cible :**
  1. **Web (prioritaire)** : jouable directement dans un navigateur moderne via une simple URL.
  2. **PC / Steam (ultérieur)** : encapsulation desktop (Tauri / Electron) sans réécriture du jeu.

---

## 2. Système de Combat : Focus Time Battle

Le **Focus Time Battle** est un système de combat au tour par tour dynamique centré sur la manipulation permanente d'une **timeline** visible à l'écran.

### 2.1 Timeline et État « Focus »
1. **Ordre initial :** Au début du combat, les unités (alliés et ennemis) sont placées sur la timeline selon leur **Agilité** (et en supposant une attaque simple de coût `0` pour les héros au départ).
2. **Coût des commandes (délai) :** Chaque action possède un coût en unités de timeline qui détermine quand l'unité agira à nouveau :
   - **Garde (Défense) :** `0`
   - **Attaque simple / Objet :** `0`
   - **Divination :** `0`
   - **Magie Niveau 1 (faible) :** `+2`
   - **Magie Niveau 2 (moyenne) :** `+3`
   - **Magie Niveau 3 (forte) :** `+4`
3. **Passage en mode Focus :** Dès qu'un combattant valide sa commande, son coût est appliqué, sa nouvelle position sur la timeline est recalculée et il passe en état **Focus** jusqu'à l'arrivée de son tour.

### 2.2 Break (Rupture)
- Chaque ennemi possède un **compteur de Break** propre.
- Toucher une **faiblesse élémentaire** (ou activer une opportunité *Break*) réduit ce compteur.
- Lorsque le compteur atteint 0, l'ennemi subit un **Break** :
  - Son prochain tour est **retardé sur la timeline**.
  - Sa **défense est réduite pendant 1 tour**.
  - S'il était en état *Enhance*, celui-ci est annulé.

### 2.3 Enhance *(nom provisoire)*
- Avant de choisir sa commande, un héros peut sacrifier **`N%` de ses HP max** (le pourcentage et les bonus dépendent du **Djinn équipé** via le Lien d'âme).
- **Effets de l'Enhance :**
  - Réduit la durée de **Focus** (permet d'agir plus vite sur la timeline).
  - Augmente la **Défense** et booste la puissance de la commande (**+10 %** pour un djinn faible jusqu'à **+30 %** pour un djinn fort, hors objets).
  - Restaure **50 % des HP sacrifiés** si une faiblesse ennemie est touchée.
- **Durée :** Reste actif jusqu'au prochain tour du personnage ou jusqu'à ce qu'il soit **Broken**.

### 2.4 Cases d'Opportunité sur la Timeline *(optionnel — à tester en prototype)*
Inspirées de *Trails of Cold Steel*, des cases bonus peuvent apparaître sur certains crans de la timeline :
- **HP Heal 10% / 50%** : restaure 10 % ou 50 % des HP max.
- **Dmg Up 10% / 50%** : augmente les dégâts de l'action de 10 % ou 50 %.
- **Critical** : toutes les actions (attaques, aptitudes, soins — hors objets) deviennent critiques.
- **Steal** : vole un objet à la cible si elle est touchée.
- **Break** : déclenche directement un *Break* sur la cible si elle est touchée.

*(Implémenté derrière un interrupteur de configuration afin d'évaluer en jeu si cela enrichit la tactique sans alourdir la lecture.)*

---

## 3. Boucle de Bannissement & Lien d'âme

### 3.1 Les 3 étapes du Bannissement (héritage Banou Sharif)
Vaincre un djinn uniquement par les dégâts ne fait que le repousser temporairement. Pour le bannir définitivement :
1. **Divination :** Commande de combat permettant de percer les apparences du djinn pour révéler son **élément**, son **rang** et son **Nom véritable** (ainsi que ses faiblesses).
2. **Domination :** Affaiblir le djinn / briser sa garde en combat.
3. **Rituel du Calame (Bannissement) :** Bouton dédié en combat — débloqué dès que la **Divination est effectuée** et que le djinn est **affaibli** (`HP ≤ 25 %` ou en état `Break`) — déclenchant une **mini-cutscene non jouable** : le bannisseur calligraphie le Nom du djinn dans les airs en traits de lumière avec son calame et prononce *« Ilā mārij min nār »*, dissolvant le djinn en **essence primordiale**.

### 3.2 Éléments & Lien d'âme *(débloqué au Chapitre 3)*
- **Les 4 éléments (cycle de faiblesses) :** **Eau > Feu > Vent > Terre > Eau**
  - *Eau* bat *Feu*
  - *Feu* bat *Vent*
  - *Vent* bat *Terre*
  - *Terre* bat *Eau*
- **Lien d'âme :** Menu permettant d'équiper l'essence primordiale des djinns bannis sur un personnage (1 **Slot Actif** + **Slots Passifs** selon les maquettes), conférant des bonus de stats, des affinités élémentaires, des aptitudes magiques et le coût `N%` de son *Enhance*.

---

## 4. Fiches des Héros (Chapitres 1 à 3)

| Personnage | Rôle narratif | Arme & style initial | Passif / Particularité de combat |
| :--- | :--- | :--- | :--- |
| **Cassim** (18 ans) | Protagoniste, grand frère | Vieux calame d'Hichem (dégâts physiques équivalents à une épée au début) + cimeterre | Maîtrise le véritable rituel de bannissement dès le Chapitre 3 |
| **Mahdi** (14 ans) | Petit frère, bricoleur | Épée (cimeterre) | **+20 % d'efficacité** sur les **objets offensifs** |
| **Lina** | Apothicaire & maraboute blanche (invitée Ch. 2, permanente fin Ch. 3) | Dague + herbes / maraboutisme sobre | Possède des **aptitudes magiques dès le départ** ; **+20 % d'efficacité** sur les **objets défensifs et de soin** |
| **Heider** *(temporaire Ch. 3)* | Mentor itinérant (identité secrète : Dajjal) | Cimeterre + calame ancien | 3e personnage jouable temporaire durant la remontée des catacombes et le boss de Bala |

---

## 5. Direction Artistique 3D & Interface (UI)

### 5.1 Rendu 3D Cel-Shading
- **Style :** Shaders *Toon* à paliers d'ombre nets, *rim lighting* chaud (soleil du désert / braises nocturnes), contours *outlines* fins, *bloom* sélectif sur les traits lumineux du calame, les failles dimensionnelles et les djinns.
- **Environnements cibles (Arc 1–3) :** Ruelle/cour de Damas (nuit), route désertique rocailleuse, cité marchande de Bala (jour & nuit du Festival du Feu), échoppe de Lina, oasis verdoyante, cachots & catacombes embrasées, grand-place de Bala.

### 5.2 Refonte de l'UI (à faire par rapport aux maquettes)
Les maquettes actuelles (`Combat.jpeg`, `Exploration.jpeg`, `Soul link menu.jpeg`) servent de référence de cadrage 3D, mais l'UI doit être **refondue** :
- Abandonner les bannières modernes/anguleuses et icônes PlayStation fixes.
- Créer une **charte UI « Enluminure & Astrolabe »** : or brossé, lapis-lazuli, parchemin sombre, ornements géométriques arabes discrets.
- Mettre en avant la **timeline Focus Time Battle** (icônes d'unités, états *Focus / Break / Enhance*, prévisualisation du déplacement sur la timeline avant validation de la commande).

---

## 6. Architecture Technique & Pipeline

- **Stack cœur :** TypeScript + Vite + Three.js + React (UI superposée au canvas) + Vitest.
- **Structure modulaire (prête pour Steam) :**
  - `src/core/` : logique pure (Focus Time Battle, timeline, Break, Enhance, Lien d'âme, dialogues, quêtes) — 0 dépendance navigateur.
  - `src/engine/` : moteur Three.js (cel-shading, outlines, particules, chargement `.glb`, audio).
  - `src/ui/` : composants React (HUD combat, timeline, menus, dialogues).
  - `src/platform/` : abstraction sauvegardes/contrôles (Web `IndexedDB` vs Desktop Tauri/Steamworks).
- **Pipeline 3D :** Blender piloté par scripts Python (`--background --python`) pour modélisation architecturale, props, optimisation, rigging et export `.glb`.

---

## 7. Feuille de route (Approche par Chapitre)

- **Phase 0 — Fondations :** GDD initial, récupération des 13 concept arts, installation Blender, initialisation du repo TypeScript/Three.js + tests unitaires du *Focus Time Battle*.
- **Phase 1 — Vertical Slice :** Scène désertique test + Cassim + 1 djinn mineur + boucle complète (Timeline, Break, Enhance, Divination, Cutscene Bannissement, Lien d'âme).
- **Phase 2 — Chapitre 1 (*La route de Bala*) :** Cinématique Damas, désert, combat tutoriel contre les 3 hommes d'Al Ras, scène du poison.
- **Phase 3 — Chapitres 2 & 3 (*L'arc de Bala — Démo jouable URL*) :** Bala, échoppe de Lina, oasis, défaite face à Amir, cachots, Heider, catacombes, boss Kamil & Karb, recrutement de Lina.
- **Phase 4 — Chapitres 4 à 8 :** Écriture détaillée puis production chapitre par chapitre après validation des Chapitres 1–3.
- **Phase 5 — Polish, Audio & Portage Steam.**
