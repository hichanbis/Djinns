# Djinns — Équilibrage & Tables chiffrées

> **Document compagnon :** [GDD.md](GDD.md) (règles du jeu et principes d’étalonnage)  
> **Source directe du jeu :** lu automatiquement par [balancing.ts](../../src/core/balancing.ts) (utilisé par [ambush.ts](../../src/core/battle/ambush.ts) et [catalog.ts](../../src/core/party/catalog.ts)).

Ce document est la **source directe** des valeurs chiffrées du jeu pour les personnages, ennemis et objets consommables : toute modification des colonnes sources ci-dessous est prise en compte automatiquement par le jeu (en dev via Vite et au build).

- **Colonnes lues directement par le jeu :**
  - *Protagonistes* : `VIT`, `FOR`, `AGI`, `INT`, `VOL`
  - *Ennemis* : `VIT`, `FOR`, `AGI`, `INT`, `VOL`, `Rupture`, `Faiblesses` (`Aucune`, ou combinaisons de `Feu`, `Eau`, `Vent`, `Terre`)
  - *Objets* : `Pile max`, `Stock initial`, `Puissance de base`
- **Colonnes informatives (recalculées automatiquement par le jeu) :** `PV max`, `AP max`, `Tick initial`, `Attaque`, `Amplifié`.

---

## 1. Formules de combat (implémentées)

### Ressources
- **PV max** : `Vitalité × 6`
- **AP max** : `Volonté × 3`

### Timeline (Focus Time Battle)
- **Intervalle de base** : `max(2, arrondi(20 − Agilité × 0,4))`
- **Ordre de résolution** : tri par `timelineTick` croissant, puis par **Agilité** décroissante en cas d’égalité.
- **Délais de commande** : `0` (Attaque, Garde, Objet, Divination, Bannissement), `+2` (Rang 1), `+3` (Rang 2), `+4` (Rang 3). **Bravoure** réduit de `1` le délai des aptitudes.
- **Rupture** : retarde le prochain tour de `+2` ticks et augmente les dégâts reçus (`× 1,25`) pendant `1` tour.

### Dégâts et esquive
- **Attaque / aptitude physique** :
  `max(1, arrondi(Force × 2 × multAptitude × multArme × multRupture × multGarde))`
  - Attaque normale : `multAptitude = 1,00`
  - *Frappe du calame* (Rang 1) : `multAptitude = 1,55`
  - Calame de Cassim (attaque normale uniquement) : `multArme = 1,10`
  - Cible en **Garde** : `multGarde = 0,50`
  - Cible en **Rupture** : `multRupture = 1,25`
- **Objet offensif élémentaire** :
  `max(1, arrondi(puissance × multFaiblesse × multRupture × multGarde))`
  - Faiblesse élémentaire : `multFaiblesse = 1,25`
  - *Objet amplifié* (Mahdi) : `arrondi(puissance × 1,20)` sur les valeurs numériques uniquement.
- **Esquive physique** :
  `clamp(0 %, 25 %, 5 % + (Agilité cible − Agilité attaquant) × 2 %)`

---

## 2. Protagonistes (niveau 1)

**Référence d’étalonnage :** Cassim vaut **`10` partout** au niveau 1.

| Personnage | Statut | VIT | FOR | AGI | INT | VOL | PV max | AP max | Tick initial | Attaque normale |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Cassim** *(réf.)* | Implémenté | 10 | 10 | 10 | 10 | 10 | 60 | 30 | 16 | 22 *(+10 % calame)* |
| **Mahdi** | Implémenté | 9 | 8 | 12 | 10 | 9 | 54 | 27 | 15 | 16 |
| **Lina** | À définir | — | — | — | — | — | — | — | — | — |
| **Heider** *(temp. Ch. 3)* | À définir | — | — | — | — | — | — | — | — | — |
| **Yassine** | À définir | — | — | — | — | — | — | — | — | — |
| **Badr** | À définir | — | — | — | — | — | — | — | — | — |
| **Karim** | À définir | — | — | — | — | — | — | — | — | — |

---

## 3. Bestiaire — Ennemis et Boss

### Acte 1 · Chapitre 2 — Embuscade sur la route de Bala *(implémenté)*

| Ennemi | Rang | VIT | FOR | AGI | INT | VOL | PV max | Tick initial | Attaque | Rupture | Faiblesses |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **Homme d’Al Ras** | Ennemi | 8 | 8 | 9 | 4 | 0 | 48 | 16 | 16 | 1 | Aucune |
| **Sbire d’Al Ras** | Ennemi | 7 | 7 | 7 | 3 | 0 | 42 | 17 | 14 | 1 | Aucune |

### Prochains chapitres & Boss *(à compléter)*

*Les ennemis des chapitres suivants (catacombes de Bala, djinns sauvages, boss) seront ajoutés ici au fur et à mesure de leur intégration.*

---

## 4. Objets consommables (implémentés)

| Objet | Catégorie | Pile max | Stock initial | Puissance de base | Amplifié (Mahdi, +20 %) | Effet / notes |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| **Remède faible** | Soins *(hors combat)* | 10 | 3 | 30 PV | 36 PV | Soigne 1 allié blessé |
| **Fiole de Feu** | Combat (Feu) | 10 | 2 | 15 dégâts | 18 dégâts | `19` dégâts sur faiblesse Feu + entame la Rupture |
| **Sablier de stase** | Combat (Timeline) | 5 | 5 | +2 tours | Non amplifiable | Retarde le prochain tour ou Focus d’1 ennemi (non cumulable) |

---

## 5. Djinns liés *(aperçu prototype Ch. 3 — provisoire)*

> Ces valeurs servent uniquement à l’aperçu du menu *Lien d’âme* ([management.ts](../../src/core/party/management.ts)) et ne sont pas encore appliquées en combat. Elles devront être calibrées sur la base niveau 1 lors de l’implémentation du Chapitre 3.

| Djinn | Élément | Rang | Coût Bravoure | Bonus affiché (prototype) | Passif |
| :--- | :--- | :--- | ---: | :--- | :--- |
| **Ifrit** | Feu | Mineur | 12 % PV | ATQ +8 | Ardeur (Attaque +5 %) |
| **Marid** | Eau | Mineur | 10 % PV | INT +6 | Immunité au poison |
| **Nasnas** | Terre | Mineur | 10 % PV | VIT +5 | Peau de pierre (Défense +5 %) |
| **Sila’t** | Vent | Majeur | 15 % PV | ATQ +12, INT +8 | Esprit léger (Esquive +5 %, vitesse accrue) |

---

## 6. Courbes de progression *(à définir)*

- Gains de statistiques par niveau et par protagoniste.
- Paliers d’expérience et d’or par chapitre.
- Échelle des bonus de Djinns (Mineur / Majeur / Légendaire) et de l’équipement.
