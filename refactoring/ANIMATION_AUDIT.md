# Djinns · Audit des animations de Bala · 6.1

**22 décembre 2026 · État initial avant correction**
[Comparaison 6.2 et 6.3](#corrections-62-et-63) · [Comparaison 6.4 et 6.5](#corrections-64-et-65) · [Comparaison 6.6](#corrections-66) · [6.7](#corrections-67) · [6.8](#bilan-68) · [Plan](PLAN.md) · [Avancement](PROGRESS.md) · [Relevés par image](animation-audit/mesures.csv)

Les quatre défauts les plus gênants concernent **la tête des deux frères**, **la disparition de Mahdi en combat** et **le dégainé instantané de Cassim**. Ils subsistent sur des captures régulières à 30 images/s. Le problème de tête apparaît dans plusieurs clips et dans les deux scènes. Comparer les poses avant et après le calcul du regard avant de modifier les animations Blender.

| Priorité proposée | Constat | Étape | Preuve |
|---|---|---|---|
| P1 · Anatomie | A01 · Mahdi bascule la tête au moment de la menace | 6.3 | [Scène 1.1 · 14,70–16,20 s](animation-audit/regard.jpg) |
| P1 · Anatomie | A02 · Mahdi retourne la tête deux fois devant la selle | 6.3 et 6.6 | [Scène 1.2 · 18,90–19,33 s](animation-audit/support.jpg) |
| P1 · Continuité | A03 · Mahdi disparaît au premier plan | 6.5 | [Combat · 0,93–2,73 s](animation-audit/combat.jpg) |
| P1 · Continuité | A04 · Le cimeterre apparaît déjà sorti | 6.4 | [Scène 1.1 · 23,47–23,50 s](animation-audit/lame.jpg) |

**P1** désigne une rupture de pose ou de continuité visible sur le plan livré. **P2** désigne un défaut de poids, de raccord ou de lisibilité. **À vérifier** conserve une hypothèse sans conclure à un défaut. Les critères de reprise proposés ci-dessous restent à valider sur la nouvelle prise.

## 1. Tête et regard

### A01 · P1 · La réaction à la voix

Sur `fresh-start`, Mahdi passe du sourire au menton baissé. Sur `offscreen`, la tête roule sur le côté au point que le visage disparaît sous les cheveux. L’axe haut de l’os de tête passe sous l’horizontale des images **470 à 479**, puis revient. Le plan coupe une partie du visage, mais le retournement existe aussi dans le squelette. Le [scénario, acte 2](../references/docs/scenario.md#L66) demande que le sourire tombe et que Mahdi suive le regard de Cassim.

Cassim montre un symptôme voisin [pendant la plaisanterie, de 4,20 à 5,10 s](animation-audit/cassim.jpg). Sa tête tombe dans le col alors qu’il tient les longes. À l’image 478, le saut de 110,8° mesuré sur Cassim se produit **hors champ**. Le visage à l’écran à cet instant est celui de Mahdi.

**Reprise.** Conserver la ligne d’épaule et vérifier les axes du visage de face et de profil. Rendre lisibles le sourire, sa disparition et la fixation de la menace. Comparer le geste avec le regard procédural activé puis désactivé.

### A02 · P1 · Fin du soutien

À l’image **570** de `scene12.webm`, Mahdi replie brutalement la tête contre son épaule. Le saut entre 569 et 570 atteint **135,0° dans le monde, 113,2° localement**. Son corps garde le même cap. La tête repart de l’autre côté à 577 puis 578, avec des variations de **111,5° et 152,3°**. Le changement de plan n’intervient qu’à 579. La main de Cassim masque brièvement le visage.

![Fin du soutien, images extraites de la scène 1.2](animation-audit/support.jpg)

**Piste commune à A01 et A02.** [BalaCinematicActing.aimHead](../src/engine/BalaCinematicActing.ts#L198) amortit la direction, puis applique la rotation entre deux vecteurs au cou et à la tête. Une direction stable ne garantit pas un roulis stable. Comparer les axes avant et après chaque correction, notamment avec deux directions presque opposées. Examiner les cibles de [BalaOpeningScene](../src/engine/BalaOpeningScene.ts#L261) et de [BalaWoundActing](../src/engine/BalaWoundActing.ts#L301). L’origine exacte du retournement reste à isoler.

**Reprise.** Garder l’inclinaison due à la fatigue et une orientation continue quand Cassim prend le poids de son frère. Rejouer aussi `purse → stumble` à 6,00 s. Un écart de 166,8° y coïncide avec [une coupe entre deux sujets](../src/engine/BalaWoundCamera.ts), ce qui ne suffit pas à établir un défaut visible.

## 2. Combat et dégainé

### A03 · P1 · Disparition au premier plan

Dans `battle.webm`, Mahdi est encore visible en bas de l’écran à 0,967 s. À 1,000 s, il disparaît pendant dix images. Il revient à 1,333 s puis disparaît à nouveau à 2,700 s. Les bascules de `root.visible` reproduisent ces instants. [BalaBattleScene.update](../src/engine/BalaBattleScene.ts#L460) masque les personnages que la caméra considère comme gênants. Le premier plan se vide alors que Mahdi ne sort pas naturellement du cadre.

![Approche et repli de Cassim. Comparer les images 29 et 30, 39 et 40, 80 et 81](animation-audit/combat.jpg)

**Reprise.** Maintenir les silhouettes secondaires jusqu’à leur sortie du champ et garder le point d’impact dégagé. Revoir aussi les images 308–327 et 522–537. Comparer les deux cibles, le commandement de Mahdi et les deux adversaires à genoux.

### A04 · P1 · Le cimeterre de Cassim

Entre les images **704 et 705**, la lame passe d’une orientation verticale à la ceinture à une position quasi horizontale dans la main droite. Le bras ne décrit pas l’extraction. [BalaOpeningScene](../src/engine/BalaOpeningScene.ts#L159) échange les deux objets à 59 % de `protect`. Ce seuil explique le changement d’objet.

[Voir les douze images du dégainé](animation-audit/lame.jpg) · [Voir la protection dans son ensemble](animation-audit/protection.jpg)

**Reprise.** Montrer la prise du pommeau, la sortie de la pointe et l’arrivée en garde. Vérifier la continuité de la garde de l’arme sur deux images consécutives, sans couper le bras de Mahdi ni la longe. Le dégainé du chef, de 19,53 à 21,10 s, fournit un repère de lecture pour le geste.

## 3. Appuis, contacts et cadrage

| ID | Passage et preuve | Constat | Critère pour la reprise |
|---|---|---|---|
| A05 · P2 · 6.2 | [Départ à pied](animation-audit/depart.jpg), 0–0,20 s | La base des orteils droits de Cassim se déplace horizontalement de 46 cm et celle de Mahdi de 49 cm, à moins de 2,5 cm du sol. Les racines parcourent 20 et 8 cm. Ce glissement se concentre sur le passage de la pose initiale à la marche. | Initialiser le bon pied d’appui avant la première image. Comparer le démarrage avec la foulée stabilisée et contrôler les semelles de profil. |
| A06 · P2 · 6.2 / 6.6 | [Redressement](animation-audit/appui.jpg), 16,33–17,00 s | Pendant le pivot à deux, les quatre repères d’avant-pied parcourent 24 à 34 cm tout près du sol. Les deux racines ne se déplacent que d’environ 7 cm. Les frères pivotent ensemble sur des pieds qui glissent. | Faire porter le poids à une jambe pendant que l’autre se replace. Revoir le premier pas soutenu puis le raccord à la marche. |
| A07 · P2 · 6.4 | [Remise de la longe](animation-audit/regard.jpg), 11,17–11,73 s | Mahdi vise déjà la crête pendant que sa main cherche celle de Cassim. Les paumes approchent à environ 5 cm à l’image 342. Le script vise Bala dès le début de `ridge`, avant le transfert progressif du point d’attache. | Faire lire la prise puis le regard vers la crête, dans [l’ordre du scénario](../references/docs/scenario.md#L56). Garder la corde au contact pendant le relâchement. |
| A08 · P2 · 6.4 | [Protection](animation-audit/protection.jpg), 22,83–24,80 s | La main de Cassim rejoint l’avant-bras de Mahdi vers 23,0 s. Dès 23,7 s, Mahdi se superpose au sbire à la hache et le masque. Au début de la réplique, Cassim reste à gauche, Mahdi à droite et le sbire presque dans son dos. La mise à l’abri se lit mal. | Séparer les trois silhouettes et montrer Cassim interposé entre le danger et Mahdi au terme de la traction. |
| A09 · P2 · 6.6 | [Montée](animation-audit/monte.jpg), 20,53–21,90 s | La position de la cheville est compatible avec un appui. Entre 619 et 631, la cheville gauche reste à environ 8 cm du centre de l’étrier. Entre 620 et 634, le bassin monte de 1,05 m pour 20 cm de déplacement horizontal, puis redescend. Cassim cache le départ de la poussée. La montée paraît verticale et la bascule est peu lisible. | Voir l’appui, la flexion, la poussée puis le transfert sur la selle sous un second angle. Comparer le clip avec le guidage du bassin dans [mountRider](../src/engine/BalaWoundJourney.ts#L419). |
| A10 · P2 · 6.7 | [Prise de contrôle](animation-audit/depart.jpg), 2,37–2,87 s | L’image 72 devient sombre derrière le HUD, au milieu du même trajet. Le [fondu CSS](../src/styles/theme.css#L555) redémarre quand la phase passe à l’exploration. | Garder la piste visible pendant l’arrivée des commandes. Vérifier séparément le fondu de la halte, où le lieu et l’axe changent. |
| A11 · P2 · 6.7 | [Après la monte](animation-audit/bala.jpg), 24,90–26,57 s | Le bandeau de dialogue couvre les bras des deux cavaliers au moment où Mahdi doit serrer celui de Cassim avant le départ. La prise attendue est difficile à contrôler à cette échelle. | Réserver une zone visible aux mains avec les sous-titres actifs. Garder les remparts identifiables après le départ. |

### Hypothèses encore ouvertes

- **V01 · Main retenue, 33,73–35,60 s.** Sur la [dernière rangée de la planche](animation-audit/monte.jpg), les doigts s’ouvrent, la main descend et Cassim la rattrape. Les doigts se superposent à l’écran. Une traversée de la géométrie n’est pas démontrée. Contrôler le profil opposé et les surfaces de contact à 34,60 et 35,10 s avant de retoucher les doigts.
- **V02 · Entaille, 8,13–9,00 s.** La [blessure est lisible](animation-audit/blessure.jpg), mais l’insert commence avec la plaie déjà découverte en partie. Vérifier si le tissu qui s’assombrit et la main qui se retire doivent être mieux séparés. Le scénario distingue ces deux temps.
- **V03 · Calame, 6,00–6,67 s du combat complémentaire.** La [main d’attaque se confond avec le torse adverse](animation-audit/variante.jpg) pendant que le cimeterre reste bien visible. Vérifier la pointe du calame et sa traînée de côté avant de conclure à un mauvais contact.

## 4. Couverture et reproduction

Les temps sont **locaux à chaque fichier**, en secondes. L’image 0 est la première, l’image 570 correspond à 19,000 s. Les planches sont des extraits fixes numérotés du build, parfois recadrés. Les huit WebM sont muets. Les vidéos complètes sont temporaires sous `%TEMP%`.

| Source | Images | Portée de l’inspection |
|---|---:|---|
| `djinns30-build/exploration-menu.webm` | 329 | Arrivée, marche, course, ouverture et fermeture du menu et approche de la halte. |
| `djinns30-build/scene11.webm` | 830 | Retour de Mahdi, regard, bourse, longes, oreille, menace, encerclement, deux dégainés, protection et recadrage. |
| `djinns30-build/battle.webm` | 618 | Commandes, huit attaques, impacts, replis, deux défaites et victoire. Les 15 échantillons entre 1,77 et 2,27 s sont distincts. |
| `djinns30-build/scene12.webm` | 1 070 | Fuite, bourse, agenouillement, entaille, soutien, cordon, deux montées, départ, crête et main. |
| `djinns30-show/showroom-animator.webm` et `showroom-motion.webm` | 270 + 76 | Cassim de face et de profil, repos, marche, course, arrêt, deux quarts de tour et extraits Walk et Run. Aucun retour évident en T-pose dans les images inspectées. |
| `djinns30-arrival/scene11.webm` | 258 | Accès Cinématiques, arrivée montée, arrêt, souffle et retour à l’arbre. Le parcours Nouvelle Partie commence à pied. |
| `djinns30-alt/battle.webm` | 651 | Accès Combat, cible droite puis gauche, Frappe du calame, garde de Mahdi, remède sur Cassim, attaques puis victoire. |

**Références.** [GDD, cadrage du combat](../references/docs/GDD.md#L146), [scénario des actes 2 et 3](../references/docs/scenario.md#L36), [storyboard de la halte](<../references/concept-art/Storyboard - Chapitre 1 - Acte 2.jpeg>), [storyboard de la blessure](<../references/concept-art/Storyboard - Chapitre 1 - Acte 3.jpeg>) et [maquette des commandes](<../references/concept-art/Combat - Commandes.jpeg>).

**Version.** Base Git `e95069a`, build `index-DJkBdOyZ.js`, outils de capture de la session 8 dans l’espace de travail. Parcours en 768 × 432, showroom en 1280 × 720. Pour retrouver les prises principales après un build, exécuter depuis la racine du dépôt sous PowerShell.

```powershell
node scripts/project/Inspect-Visuals.mjs --mode playthrough --preview --capture deterministic --width 768 --height 432
node scripts/project/Inspect-Visuals.mjs --mode showroom --animator --actors cassim --clips Walk,Run
```

**Mesures.** Deux parcours de développement instrumentés temporairement ont reproduit les quatre longueurs du build. Chacun a fourni 2 847 poses horodatées et 2 875 échantillons de la sonde de collision, sans pénétration ni marge signalée sous 35 cm. La sonde concerne les obstacles du décor. Les contacts entre corps, armes et vêtements nécessitent d’autres contrôles.

Le [CSV](animation-audit/mesures.csv) conserve les fenêtres utiles du second parcours. Les écarts de tête en degrés sont les angles courts entre quaternions successifs de `mixamorigHead` dans le monde et relativement à son parent. `headUpY` mesure la composante verticale de l’axe local +Y transformé dans le monde. Une valeur négative sert à retrouver une pose à examiner. La caméra et la posture du corps déterminent si elle est gênante. Le relevé de Mahdi varie de moins de 0,05° entre les deux parcours. Les distances utilisent les coordonnées mondiales en mètres. Les bases des orteils sont des repères osseux comparés au terrain par rayon vertical. Elles ne décrivent pas toute la semelle. La distance à l’étrier utilise son centre géométrique. Une case de clip vide signifie que le nom n’était pas exposé.

**Limites.** Video Understanding a fourni des vues réparties sur les huit fichiers et des séries rapprochées, jusqu’à 30 images/s sur les passages ciblés. Les mesures couvrent chaque pas du parcours principal. La revue visuelle reste un examen par échantillons. Les phases 4.4 et 5.6 restent ouvertes pour la lecture continue à vitesse normale. L’audio, le mode portrait, les variantes de défaite du joueur et la performance en temps réel ne sont pas évalués ici. Aucun changement de mouvement n’a été effectué en 6.1.

## Corrections 6.2 et 6.3

**23 décembre 2026.** Les planches initiales et [mesures de 6.1](animation-audit/mesures.csv) restent la référence. Les [nouveaux relevés](animation-audit/mesures-62-63.csv) utilisent les mêmes unités et des numéros d’image locaux à partir de zéro. Les distances ci-dessous sont les écarts horizontaux entre la première et la dernière position du repère osseux.

| Passage | Avant | Après |
|---|---|---|
| A05 · [Départ](animation-audit/depart62.jpg), images 0–6 | Avant-pied droit de Cassim déplacé de 45,76 cm et de Mahdi de 48,80 cm | 0,17 cm et 0,29 cm. Le pied gauche avance en l’air. |
| [Retour du menu et arrêt prolongé](animation-audit/arret62.jpg) | Avant-pied droit de Cassim déplacé de 47,34 cm sur 133–137 | 1,12 cm. À l’arrêt prolongé, le gauche dérive de 0,06 cm sur 164–170 et le droit de 0,01 cm sur 170–176. |
| A06 · [Pivot puis premier pas](animation-audit/appui62.jpg) | Les deux pieds tournent au sol. Sur 487–503, le droit se déplace de 26,03 cm pour Cassim et de 39,34 cm pour Mahdi. | Le gauche reste fixe sur 465–484 puis le droit sur 487–503, à moins de 1 mm près. Les avant-pieds gauches se lèvent à 7,1 et 8,9 cm du terrain. |
| A01 · [Plaisanterie et menace](animation-audit/regard63.jpg) | Mahdi présente le sommet du crâne sur 470–479. Cassim baisse la tête dans son col sur 126–153. | Les visages restent lisibles. Sur 441–486, la composante verticale minimale de l’axe haut de Mahdi passe de −0,59 à +0,92. Le sourire s’efface à la réplique adverse. |
| A02 · [Arrivée à la selle](animation-audit/soutien63.jpg) | Rotation de la tête de Mahdi de 135,0° sur 569–570 et de 152,3° sur 577–578 | 2,16° sur 569–570. Maximum de 3,33° par image sur 566–578. La coupe à 579 change l’axe de caméra et la pose de montée. |

### Appuis

L’introduction commence dans le cycle de marche, au contact du pied droit. La vitesse réelle pilote la lecture de chacun, y compris le temps que Mahdi rattrape Cassim. Une interruption de moins de 0,18 s préserve la phase de foulée. Le déplacement s’arrête immédiatement. Lors d’un arrêt prolongé, les pieds rejoignent la pose de repos en deux temps de 0,20 s. Pour le soutien, les chevilles conservent leurs positions et orientations mondiales jusqu’au moment où chaque pied se lève. Les genoux suivent le bassin pendant le pivot.

La prise complémentaire `arret` reprend le parcours Nouvelle Partie jusqu’à la fermeture du menu, puis avance 600 ms, relâche 800 ms, va à droite 380 ms et relâche 900 ms. Le relevé instrumenté couvre les 211 premières images de cette prise de 218 images. La dérive des pieds de Mahdi pendant qu’il rejoint Cassim ne se compare pas directement à celle de Cassim déjà arrêté.

### Regard

Le clip `Idle` tourne fortement la tête. L’ancien guidage recalait la direction depuis la pose active à la création du contrôleur et pouvait provoquer un roulis lorsque les deux directions s’opposaient. Sur 569–570, neutraliser uniquement `aimHead` sur l’ancienne version ramène le saut à 17,4° (colonne `originalWithoutAim_deg`). Les corrections combinent une variante de repos plus calme pour les frères, un regard limité par rapport au torse et une répartition de la rotation entre cou et tête. Mahdi vise désormais la selle pendant la marche soutenue. La pose finale est conservée jusqu’au rendu du nouveau plan.

### Couverture restante

Les mesures viennent de parcours de développement instrumentés. Les planches viennent du build `index-rpupRSxD.js`. Les échantillons de Video Understanding et les extractions numérotées permettent de contrôler les poses. La validation finale revient à l’utilisateur. En 6.6, revoir le passage de la main devant le visage de Cassim vers 17,2 s et le raccord sur la montée à 19,30 s, où la tête de Mahdi change de 68° entre deux plans.

## Corrections 6.4 et 6.5

**23 décembre 2026 · [Relevés à 30 images/s](animation-audit/mesures-64-65.csv)**

### Scène 1.1

- **A07 · [Longe](animation-audit/longe64.jpg)** — À l’image 342, les repères des paumes sont distants de 5,34 cm. Mahdi regarde la remise de longe jusqu’à l’image 350 puis relève la tête vers la crête.
- **A08 · [Protection](animation-audit/protection64.jpg)** — Mahdi recule en marchant. Entre les images 688 et 706, la paume gauche de Cassim reste à moins de 4 cm du milieu de l’avant-bras gauche de Mahdi. Cassim finit entre Mahdi et l’adversaire à l’écran. Le bras masque parfois la prise, le contact des doigts reste à vérifier.
- **A04 · Dégainé** — Le poignet droit suit la poignée avant le transfert de l’arme. Entre les images 698 et 699, la poignée se déplace de 0,94 cm et la pointe estimée de 2,18 cm. Ces mesures utilisent l’origine de l’objet et un repère local de lame.

### Combat

- **A03 · [Premier plan](animation-audit/combat65.jpg)** — La caméra prend de la hauteur selon la position des obstacles. Les quatre combattants gardent leur visibilité activée sur les 618 images du combat. Ils peuvent sortir du cadre ou se masquer naturellement.
- **V03 · [Chef](animation-audit/chef65.jpg) et [sbire à la hache](animation-audit/hache65.jpg)** — Le plan latéral montre la frappe de la main gauche sauf en mode de réduction des mouvements. Les étincelles suivent l’extrémité positive de l’axe Y du calame. Cassim s’arrête respectivement 5,5 et 2,5 cm plus loin de la cible. Aux images 200–201 et 204–205, le repère de pointe dépasse la première surface rencontrée le long de la frappe d’environ 0 à 1 cm, contre environ 6 et 3 cm auparavant. Ce contrôle ponctuel ne couvre pas toutes les intersections. Sur une frappe non bloquée, le recul commence trois images plus tard pour laisser Cassim retirer sa main avant que la cible se penche. Le moment des dégâts reste inchangé pour cet ajustement.

### Couverture

Le parcours de production (index-W_ZcxQCC.js) comprend exploration et menu, scène 1.1, combat et scène 1.2, soit 2 847 images. Après le dernier réglage du recul, les deux combats avec calame ont été recapturés sur index-fLZX40Hl.js (651 et 875 images). Les six WebM en 768 × 432 à 30 images/s présentent un intervalle maximal de 34 ms. Video Understanding et les planches permettent de comparer des poses. La validation finale revient à l’utilisateur.

## Corrections 6.6

**23 décembre 2026 · [Relevés de la scène 1.2](animation-audit/mesures-66.csv)**

- **V02 · [Découverte de la blessure](animation-audit/entaille66.jpg)** — La paume couvre d’abord la ceinture. La partie visible de l’entaille s’assombrit de 46 à 65 % du temps de révélation. La main s’écarte à partir de 66 %. L’effet utilise le matériau existant de l’entaille. Il ne simule pas la diffusion du sang dans le tissu.
- **A06 · [Pivot et soutien](animation-audit/soutien66.jpg)** — Le repère de l’avant-pied gauche reste fixe à moins de 1 mm sur 465–484 puis le droit sur 487–503 pour chacun des frères.
- **A02 · Raccord à la selle** — L’orientation du haut du corps est conservée à la coupe puis fondue vers la pose de montée pendant 0,9 s. Entre 578 et 579, la tête de Mahdi tourne de 0,21° contre 68° avant correction. Le clip de montée commence à sa pose initiale pour éviter une seconde rupture à l’image 600.
- **A09 · [Montée](animation-audit/montee66.jpg) et [angle de contrôle](animation-audit/contrechamp66.jpg)** — Cassim avance le pied droit en accompagnant Mahdi. Sur 620–634, le bassin de Mahdi monte de 78 cm en avançant de 29 cm, contre 105 et 20 cm. À 639, le déplacement horizontal atteint 48 cm. La cheville gauche reste à environ 8 cm du centre de l’étrier sur 619–631. La jambe masque une partie de l’appui, la distance entre repères ne prouve pas le contact de la semelle.
- **V01 · [Glissement et rattrapage](animation-audit/main66.jpg) et [vue de face](animation-audit/profil66.jpg)** — Cassim retourne sa paume vers la manche et suit le poignet de Mahdi. Le contrôle des triangles des maillages déformés, dans un rayon de 24 cm autour du poignet, ne détecte plus d’intersection à 34,60 s. Il en reste à 33,87, 35,10 et 35,60 s. La prise est lisible sur les poses mais il faut encore affiner le contact des doigts et de la manche.

La vidéo de production scene12.webm (index-Cg475PAe.js, 768 × 432, 1 070 images à 30 images/s) présente un écart maximal de 34 ms. Les angles de contrôle et le CSV proviennent d’un parcours instrumenté distinct avec les mêmes sources. L’analyse par images ne permet pas de valider la continuité à vitesse réelle. Le contrôle vidéo de 6.6 est terminé avec une réserve sur V01. La validation finale revient à l’utilisateur.

## Corrections 6.7

**23 décembre 2026 · [Relevés caméra et mains](animation-audit/mesures-67.csv)**

- **A10 · [Prise de contrôle](animation-audit/controle67.jpg)** — La piste reste visible quand le HUD apparaît à l’image 72. Le fondu de 0,48 s ne joue qu’au [retour à la halte](animation-audit/halte67.jpg). Il est désactivé si la réduction des mouvements est demandée.
- **A11 · [Dialogue et départ](animation-audit/bala67.jpg)** — La caméra se place du côté droit des cavaliers. Sur les images 748 à 801 du parcours instrumenté à 768 × 432, les repères des poignets et des mains restent au moins 82 px au-dessus du bandeau. En [portrait](animation-audit/portrait67.jpg), le recul de la caméra plaçait le second chameau devant les frères. Le nouvel axe avance vers la tête de la monture et dégage le geste. Après le départ, les remparts restent visibles à l’horizon.
- **V01 · [Glissement et rattrapage](animation-audit/main67.jpg)** — Mahdi passe la main autour du pouce de Cassim. Cassim relève le poignet avant de retourner la paume vers la manche. Les triangles des deux maillages déformés dans un rayon de 24 cm autour du poignet ne se coupent plus sur les huit poses contrôlées en scène, dont 34,60 et 35,10 s. Le CSV laisse vides les images sans contrôle des surfaces. Ces mesures locales et les vues de face ne garantissent pas le contact exact de chaque doigt sur toute la séquence.

## Bilan 6.8

Le build final `index-BGkwEYT4.js` a été parcouru à 768 × 432 et la scène 1.2 a aussi été enregistrée à 390 × 844. Les quatre vidéos paysage totalisent 2 847 images et la vidéo portrait 1 070 images. Les cinq WebM muets sont à 30 images/s, avec un écart maximal de 34 ms et aucune erreur de page, de console ou HTTP signalée. Le parcours instrumenté distinct a analysé 2 875 positions sans collision ni passage à moins de 35 cm des rochers.

**Couverture 4.4 et 5.6.** Les planches et les échantillons de Video Understanding couvrent la marche, la prise de contrôle, le retour à la halte, la longe, la réaction à la menace, la protection, le dégainé, les changements de caméra et les impacts en [combat](animation-audit/combat68.jpg), la blessure, le soutien, la montée, le dialogue en selle et le rattrapage. Les menus de gestion et du Lien d’âme ont été inspectés sur les images 109 et 117. Les essais spécifiques du calame sont consignés en 6.5. La validation finale à vitesse réelle revient à l’utilisateur.

Les prises locales sont sous `%TEMP%/djinns30-full68b/` et `%TEMP%/djinns30-portrait68b/`. Pour reproduire le contrôle, exécuter après le build les commandes suivantes.

```powershell
node scripts/project/Inspect-Visuals.mjs --mode playthrough --preview --width 768 --height 432
node scripts/project/Inspect-Visuals.mjs --mode playthrough --preview --sequences scene12 --width 390 --height 844
node scripts/project/Inspect-Visuals.mjs --mode playthrough --preview --capture benchmark --width 1280 --height 720
```

### Performances à 720p

[Deux parcours du build final](animation-audit/performances-68.csv) sous Chrome sans interface, Intel Graphics, ANGLE et Direct3D 11. Le mode benchmark exclut captures et encodage. Il mesure les intervalles entre rappels du navigateur avec `requestAnimationFrame`. Les valeurs indiquent la cadence observée sur cette machine. Elles ne mesurent ni le temps GPU seul ni les images effectivement présentées par l’écran.

| Phase | Images/s moyennes, essais 1 et 2 | 95ᵉ percentile en ms | Maximum en ms | Intervalles > 50 ms |
|---|---:|---:|---:|---:|
| Exploration | 74,46 / 60,96 | 17,1 / 24,9 | 25,5 / 32,9 | 0 / 0 |
| Menu | 97,51 / 87,28 | 8,6 / 8,6 | 166,8 / 233,3 | 1 / 2 |
| Scène 1.1 | 70,46 / 63,12 | 17,1 / 24,8 | 133,4 / 149,5 | 3 / 3 |
| Combat | 39,99 / 59,98 | 50,4 / 25,0 | 300,2 / 275,0 | 62 / 4 |
| Scène 1.2 | 41,45 / 53,78 | 50,0 / 25,3 | 91,6 / 74,7 | 65 / 1 |

La cible de 30 images/s correspond à 33,33 ms par image. Toutes les moyennes la dépassent mais le combat présente des pauses de plus d’un quart de seconde sur les deux parcours. Des pics se répètent aussi dans le menu et au retour à la halte. La fréquence des intervalles longs varie fortement entre les essais. Leur cause reste à isoler par profilage. La capture déterministe à 30 images/s ne reproduit pas ces variations de temps réel.

## Prises et doigts après la phase 6

Le 23 décembre 2026, le contrôle des GLB a confirmé une inversion du sens de flexion dans les poses communes générées par Blender. La prise à deux mains du chef, réglée séparément, fonctionnait déjà. Mesure sur le majeur droit au milieu de `BattleIdle`, en degrés depuis le plan de la paume vers sa face intérieure. Les deux valeurs donnent la direction des deux premières phalanges.

| Personnage | Avant | Après |
|---|---:|---:|
| Cassim | −45 / −92 | 57 / 123 |
| Mahdi | −50 / −95 | 58 / 122 |
| Porteur de hache | −52 / −97 | 43 / 104 |
| Chef | 49 / 117 | 49 / 117 |

Les sources Blender et leurs exports reprennent les actions existantes avec les rotations corrigées. Les poignées de Cassim et Mahdi et leurs repères de frappe ont été recalés. Le dégainé utilise les rotations de la prise de combat. Les poses montées laissent les doigts libres pour les gestes dirigés par le moteur.

- [Avant et après en combat](animation-audit/prises.jpg). Même image et mêmes points de vue rapprochés dans la scène.
- [Remise de la rêne et dégainé](animation-audit/rene.jpg). Les deux mains se placent à des hauteurs différentes. Aucune intersection entre les deux personnages détectée près du poignet de Mahdi aux images 337 à 357 dans le rendu de développement.
- [Rattrapage du poignet](animation-audit/poignet.jpg). Aucune intersection détectée dans la même zone aux images 775, 795, 1013, 1016, 1038, 1053, 1058 et 1068 de la scène 1.2.

Les tests contrôlent le sens de flexion à mi-parcours des 160 clips des quatre GLB, la proximité des phalanges avec les armes en garde et la transition vers la prise de combat. Les mesures de distance aux os ne garantissent pas le contact exact de la peau avec chaque accessoire.

Revue par échantillons avec Video Understanding sur les vidéos du build à 30 images/s. Exploration de 0,5 à 2,5 s, scène 1.1 de 11,1 à 11,86 s puis de 22,95 à 24,5 s, combat de 0,25 à 2,1 s, scène 1.2 de 25 à 26,8 s puis de 33,8 s à la fin. La scène 1.1 a été recapturée après la dernière correction de la rêne. La validation continue à vitesse réelle reste à l’utilisateur.

## Mains des deux fuyards en scène 1.2

[Appuis et prises avant et après correction](animation-audit/prises-al-ras.jpg). Gros plans de diagnostic dans la scène de jeu aux images 106, 117 et 155 de la capture à 30 images/s. La caméra suit chaque main.

Après la correction des phalanges, les poignets des deux hommes restaient fléchis en selle. À l’image 155, l’angle entre le segment coude–poignet et le segment poignet–base du majeur atteignait 45° à droite et 39° à gauche pour le chef, 53° et 49° pour son compagnon. Les quatre angles sont désormais inférieurs à 1° sur cette pose. Cette mesure décrit l’alignement des os, sans garantir le contact exact de la peau avec le cuir.

Les deux mains prennent appui sur les arceaux avant et arrière. La main arrière se dégage la première. Le chef répartit les rênes entre ses mains, le garde les rassemble à droite pour présenter la bourse à gauche. Le plan de la bourse est pris légèrement de l’avant pour séparer les mains à l’écran. Le test de montée contrôle les appuis, la flexion, les extrémités des rênes et la proximité de la bourse avec les doigts.

Build de production `index-Dt-5iYna.js`, 210 tests réussis. Capture de la scène 1.2 à 960 × 540, 1 070 images à 30 images/s. Revue par échantillons avec Video Understanding de 2,90 à 6,45 s, de l’approche des selles au départ. Le cadrage de jeu masque en partie les mains pendant la montée. Les gros plans complètent la revue des poses. Validation finale à vitesse réelle par l’utilisateur.
