# Animations des quatre personnages sur la Route de Bala

L’état actuel compte **57 clips qui peuvent s’afficher à l’écran**, dont **18 qui utilisent une prise Mixamo**, 1 d’origine Quaternius, 1 d’origine Rokoko et 37 animés dans Blender pour Djinns. Les quatre GLB chargés contiennent 68 clips au total et utilisent des squelettes Mixamo. [Chargement des héros](../../src/engine/DesertScene.ts#L247) · [Chargement des adversaires](../../src/engine/DesertScene.ts#L289)

| Personnage | Squelette actuel | Clips visibles | D’origine Mixamo | Clips dans le GLB |
| --- | --- | ---: | ---: | ---: |
| Cassim | Mixamo | 18 | 3 | 22 |
| Mahdi | Mixamo | 16 | 6 | 16 |
| Chef de l’embuscade d’Al Ras | Mixamo | 13 | 8 | 17 |
| Sbire à la hache | Mixamo | 10 | 1 | 13 |

**Base** indique une prise locale qui peut fournir le geste principal après adaptation. **Partiel** indique qu’elle peut fournir une partie du geste, avec une fin ou une interaction à conserver ou à animer pour la scène. **Aucun** indique qu’aucune prise disponible ne couvre suffisamment l’action. « Lite Sword » désigne *Lite Sword and Shield*, « Axe » désigne *Pro Melee Axe*. Les candidats restent à essayer sur leurs rigs cibles. [Bibliothèque locale](mixamo/README.md)

## Cassim · 18 clips visibles

Le jeu associe `Walk`, `Run`, `Attack` et `Ability` aux quatre prises indiquées ci-dessous. La marche et la course Mixamo incluent le recalage des appuis et de l’orientation des pieds effectué pour Cassim. [Associations dans le moteur](../../src/engine/DesertScene.ts#L39) · [Sources du bake Mixamo](cassim-mixamo-source.md) · [Donneur Rokoko](cassim-retargeted-source.md) · [Actions Blender et Quaternius](../../scripts/blender/hero_battle.py#L540)

| Clip | Usage en jeu | Origine du mouvement | Prise Mixamo déjà disponible |
| --- | --- | --- | --- |
| `Idle` | Repos en exploration | Blender | **Base** · `idle.fbx` (Basic Locomotion). |
| `PilotWalk` | Marche (`Walk`) | **Mixamo** · `walking.fbx` (Action Adventure) | Déjà en jeu. |
| `PilotRun` | Course (`Run`) | **Mixamo** · `running.fbx` (Action Adventure) | Déjà en jeu. |
| `Talk` | Dialogue avec Mahdi ou le chef | Blender | **Aucun** · gestes de dialogue et regards propres aux plans. |
| `Cover` | Se place devant Mahdi et se met en garde | Blender | **Partiel** · `draw sword 1.fbx` (Lite Sword) pour l’amorce. Conserver la protection de Mahdi et le geste au calame. |
| `Support` | Tente de soutenir Mahdi blessé | Blender | **Aucun** · la main et le buste se calent sur Mahdi. |
| `BattleIdle` | Attente armée en combat | Blender | **Base** · `sword and shield idle.fbx` (Lite Sword), avec cimeterre et calame. |
| `BattleAdvance` | Avance d’attaque | Blender | **Base** · `sword and shield run.fbx` (Lite Sword), à raccourcir et à caler sur les appuis du déplacement moteur. |
| `BattleRetreat` | Revient à son emplacement en reculant | Blender | **Base** · `standing walk back.fbx` (Axe) pour les pas, en gardant la posture cimeterre et calame. |
| `PilotSwordAttack` | Coup de cimeterre main droite (`Attack`) | **Mixamo** · `sword and shield attack (4).fbx` (Lite Sword) | Déjà en jeu. |
| `RokokoCalame` | Frappe physique du calame main gauche (`Ability`) | Rokoko · extrait de `Sword_Generic_ue.fbx` adapté à la main gauche | **Aucun** · le pack Magic Spell contient des incantations. Conserver la frappe physique et son point de contact. |
| `Guard` | Tient la garde après la commande Défendre | Blender | **Base** · `sword and shield block idle.fbx` (Lite Sword), avec les deux prises d’arme de Cassim. |
| `Brace` | Se prépare à recevoir le coup | Blender | **Base** · `sword and shield block idle.fbx` (Lite Sword), avec une anticipation plus basse et plus brève. |
| `Block` | Réaction lorsqu’il bloque un coup | Quaternius UAL2 · `Sword_Block`, adapté | **Base** · `sword and shield block.fbx` (Lite Sword), adapter le bras prévu pour le bouclier au calame. |
| `Hit` | Réaction à un coup reçu | Blender | **Base** · `standing react large gut.fbx` (Axe), à raccourcir et à recaler avec les armes en main. |
| `Dodge` | Esquive brève | Blender | **Partiel** · départ de `sword and shield strafe.fbx` (Lite Sword), avec transfert de poids et retour en garde à refaire. |
| `Defeat` | Chute puis reste à genoux | Blender | **Partiel** · amorce de `sword and shield death.fbx` (Lite Sword). Conserver la fin à genoux. |
| `Item` | Utilise un remède | Blender | **Aucun** · geste de soin propre au personnage. |

## Mahdi · 16 clips visibles

Le modèle utilise `dagger.glb` en main droite. Le bake adapte l’allonge et le point d’impact de la prise Mixamo à sa dague. Les gestes de dialogue et de blessure ainsi que les appuis de déplacement reprennent les prises originales sur le nouveau squelette. [Bake Mixamo de Mahdi](mahdi-mixamo-source.md) · [Déclenchement des gestes de scène](../../src/engine/DesertScene.ts#L866)

| Clip | Usage en jeu | Origine du mouvement | Prise Mixamo déjà disponible |
| --- | --- | --- | --- |
| `Idle` | Repos pendant l’exploration et entre les répliques | Blender | **Base** · `idle.fbx` (Basic Locomotion). |
| `Talk` | Répliques à Cassim | Blender | **Aucun** · conserver les gestes et regards du dialogue. |
| `Cover` | Se met en garde derrière Cassim | Blender | **Partiel** · `draw sword 1.fbx` (Lite Sword) pour l’amorce de dégainé, en conservant la garde à la dague et sa place derrière Cassim. |
| `Wound` | Découvre la plaie et porte la main au flanc | Blender | **Partiel** · `standing react large gut.fbx` (Axe) pour le début du recul du torse. Reprendre le regard, la main au flanc et la transition vers `Poisoned`. |
| `Poisoned` | Faiblesse persistante, main au flanc | Blender | **Aucun** · conserver la pose et la respiration liées à la plaie. |
| `BattleIdle` | Attente armée en combat | **Mixamo adapté** · `sword and shield idle.fbx` (Lite Sword) | Déjà en jeu. |
| `BattleAdvance` | Avance d’attaque | Blender | **Base** · `sword and shield run.fbx` (Lite Sword), à raccourcir et à caler sur le déplacement moteur. |
| `BattleRetreat` | Revient à son emplacement en reculant | Blender | **Base** · `standing walk back.fbx` (Axe) pour les pas, en conservant sa posture à la dague. |
| `Attack` | Coup de dague main droite | **Mixamo adapté** · `sword and shield attack (4).fbx` (Lite Sword) | Déjà en jeu. |
| `Guard` | Tient la garde après la commande Défendre | **Mixamo adapté** · `sword and shield block idle.fbx` (Lite Sword) | Déjà en jeu. |
| `Brace` | Se prépare à recevoir le coup | **Mixamo adapté** · `sword and shield block idle.fbx` (Lite Sword) | Déjà en jeu. |
| `Block` | Réaction lorsqu’il bloque un coup | **Mixamo adapté** · `sword and shield block.fbx` (Lite Sword) | Déjà en jeu. |
| `Hit` | Réaction à un coup reçu | **Mixamo adapté** · `standing react large gut.fbx` (Axe) | Déjà en jeu. |
| `Dodge` | Esquive brève | Blender | **Partiel** · départ de `sword and shield strafe.fbx` (Lite Sword), avec retour en garde à refaire. |
| `Defeat` | Chute puis reste à genoux | Blender | **Partiel** · amorce de `sword and shield death.fbx` (Lite Sword). Conserver la fin à genoux. |
| `Item` | Utilise un remède | Blender | **Aucun** · geste de soin propre au personnage. |

## Chef de l’embuscade d’Al Ras · 13 clips visibles

Le chef garde l’épée au fourreau jusqu’à la fin de sa réplique. Il dégaine puis se met en garde à deux mains. Le pack Great Sword fournit son rig Mixamo en pose A et les gestes armés. Le bake fait suivre la seconde main sur la poignée et oriente le tranchant dans le sens de la coupe. [Bake Mixamo du chef](al-ras-leader-mixamo-source.md) · [Great Sword Pack](mixamo/al-ras-leader/Great%20Sword%20Pack.zip) · [Déclenchement du dégainé](../../src/core/exploration/opening.ts#L73)

| Clip | Usage en jeu | Origine du mouvement | Prise Mixamo déjà disponible |
| --- | --- | --- | --- |
| `ApproachSheathed` | Marche décontractée, paume droite posée sur le pommeau et doigts relâchés | **Mixamo adapté** · `walking.fbx` (Action Adventure) | Déjà en jeu. |
| `GuardSheathed` | Arrêt avant la prise de parole | Blender | Pose au fourreau adaptée à la scène. |
| `TalkSheathed` | Adresse son ultimatum, main sur le pommeau | Blender | Geste de dialogue adapté à la scène. |
| `DrawGreatSword` | Dégaine de la main gauche avant la réponse de Cassim | Blender | La droite stabilise le fourreau avancé. La gauche extrait la lame puis redresse la pointe d’un geste continu et la droite rejoint la poignée. |
| `Guard` | Garde après avoir dégainé | **Mixamo adapté** · `great sword idle.fbx` (Great Sword) | Déjà en jeu. |
| `Ride` | Fuite à dos de dromadaire | Blender | **Aucun** · aucune boucle de cavalier archivée. Conserver la pose et le calage sur la selle. |
| `BattleIdle` | Attente armée en combat | **Mixamo adapté** · `great sword idle.fbx` (Great Sword) | Déjà en jeu. |
| `BattleAdvance` | Avance d’attaque | **Mixamo adapté** · `great sword run (2).fbx` (Great Sword) | Déjà en jeu. |
| `BattleRetreat` | Revient à son emplacement en reculant | **Mixamo adapté** · `great sword walk (2).fbx` (Great Sword) | Déjà en jeu. |
| `Attack` | Coupe du chef | **Mixamo adapté** · `great sword attack.fbx` (Great Sword) | Déjà en jeu. |
| `Brace` | Se prépare à recevoir le coup | **Mixamo adapté** · début de `great sword blocking.fbx` (Great Sword) | Déjà en jeu. |
| `Hit` | Réaction à un coup reçu | **Mixamo adapté** · `great sword impact (2).fbx` (Great Sword) | Déjà en jeu. |
| `Defeat` | À genoux à la fin du combat | Blender | **Partiel** · début de `two handed sword death.fbx` (Great Sword) pour le déséquilibre. Conserver la fin à genoux avant la fuite. |

Environ **12 cm d’excursion horizontale du bassin** sur `great sword attack.fbx`, contre **34 cm** sur `great sword slash.fbx`. Les deux reviennent près du point de départ. La prise la plus compacte se raccorde à la phase d’avance pilotée par le jeu. [Séquence d’attaque](../../src/engine/BalaBattleScene.ts#L180)

## Sbire à la hache · 10 clips visibles

La coupe verticale vient de Mixamo. Tous les autres clips reprennent les gestes du sbire d’origine, transférés sur son squelette Mixamo. [Bake de la coupe et reprise des actions](al-ras-axe-mixamo-source.md) · [Création des actions d’origine](../../scripts/blender/rig_al_ras_bala.py#L488)

| Clip | Usage en jeu | Origine du mouvement | Prise Mixamo déjà disponible |
| --- | --- | --- | --- |
| `Walk` | Arrivée pendant l’embuscade | Blender | **Base** · `standing walk forward.fbx` (Axe), caler la cadence et la phase d’appui de l’arrivée. |
| `Guard` | Garde pendant l’embuscade et la confrontation | Blender | **Base** · `standing block idle.fbx` (Axe), en gardant la prise de la hache du personnage. |
| `Ride` | Fuite à dos de dromadaire | Blender | **Aucun** · conserver le mouvement de cavalier calé sur la selle. |
| `BattleIdle` | Attente armée en combat | Blender | **Base** · `standing idle.fbx` (Axe), accorder la pose avec la coupe déjà intégrée. |
| `BattleAdvance` | Avance d’attaque | Blender | **Base** · `standing run forward.fbx` (Axe), à raccourcir et à caler sur le déplacement moteur. |
| `BattleRetreat` | Revient à son emplacement en reculant | Blender | **Base** · `standing walk back.fbx` (Axe), à caler sur le déplacement moteur. |
| `Attack` | Coupe verticale à la hache | **Mixamo** · `standing melee attack downward.fbx` (Axe), avec reprise de la prise, de la garde et du contact | Déjà en jeu. |
| `Brace` | Se prépare à recevoir le coup | Blender | **Base** · `standing block idle.fbx` (Axe), avec une anticipation spécifique à la réception du coup. |
| `Hit` | Réaction à un coup reçu | Blender | **Base** · `standing react large gut.fbx` (Axe), à raccourcir et à garder en prise. |
| `Defeat` | À genoux à la fin du combat | Blender · genou et appui recalés lors du transfert | **Partiel** · `standing react large gut.fbx` (Axe) pour le déséquilibre initial. Conserver la fin à genoux. |

## Les 11 autres clips présents dans les GLB

Les anciens clips de Cassim sont accessibles sous les alias `Original*`. Les deux `Idle` adverses démarrent pendant l’initialisation alors que les personnages sont masqués. Les esquives adverses sont prévues dans la logique du combat, mais inatteignables dans le tutoriel actuel avec ses paramètres et sa graine. [Alias de Cassim](../../src/engine/DesertScene.ts#L39) · [Initialisation des acteurs](../../src/engine/DesertScene.ts#L300) · [Interlocuteur de la confrontation](../../src/engine/DesertScene.ts#L594) · [Règles d’esquive](../../src/core/battle/ambush.ts#L308)

| Personnage | Clip | Origine du mouvement | État et prise Mixamo disponible |
| --- | --- | --- | --- |
| Cassim | `Walk` | Blender | Remplacé en jeu par `PilotWalk`, déjà Mixamo. |
| Cassim | `Run` | Quaternius UAL v3 · `Jog_Fwd_Loop` | Remplacé en jeu par `PilotRun`, déjà Mixamo. |
| Cassim | `Attack` | Blender · ancienne frappe du calame | Remplacé dans le créneau d’attaque normale par `PilotSwordAttack`, déjà Mixamo. Pour le geste physique au calame, conserver `RokokoCalame`. |
| Cassim | `Ability` | Quaternius UAL2 · `Sword_Regular_B_Rec` | Remplacé en jeu par `RokokoCalame`. Le pack Lite Sword propose `sword and shield attack (4).fbx` pour une coupe de lame main droite. |
| Chef | `Idle` | Blender | Initialisation masquée. **Base** · `idle.fbx` (Basic Locomotion) si ce repos devient visible. |
| Chef | `Dodge` | Blender | Dormant. **Partiel** · `great sword strafe.fbx` (Great Sword) pour le pas latéral, avec une accélération et un retour en garde à animer. |
| Chef | `Walk` | Mixamo adapté · `great sword walk.fbx` (Great Sword) | Marche armée disponible. `ApproachSheathed` utilise en introduction la marche Action Adventure. |
| Chef | `Talk` | Blender | Dans l’intro, `TalkSheathed` reprend les gestes de la réplique avec l’épée au fourreau. |
| Sbire | `Idle` | Blender | Initialisation masquée. **Base** · `idle.fbx` (Basic Locomotion) si ce repos devient visible. |
| Sbire | `Talk` | Blender | Dormant. **Aucun** · aucun dialogue correspondant dans les packs. |
| Sbire | `Dodge` | Blender | Dormant. **Partiel** · départ de `standing walk left.fbx` (Axe), avec accélération, inclinaison et retour en garde à animer. |
