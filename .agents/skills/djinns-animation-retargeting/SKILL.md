---
name: djinns-animation-retargeting
description: Produire ou retargeter des clips d’animation de Djinns dans Blender, notamment la locomotion, une attaque, les transitions, les appuis et les contacts d’arme.
---

# Produire et retargeter les clips de Djinns

1. Partir du mouvement observé en jeu, du clip consommé, du rig éditable et du cadrage. Pour une nouvelle prise, préciser la silhouette, la durée et les poses d’entrée, de contact et de sortie. Pour un retargeting, noter la provenance, la licence, le clip ou slot donneur, la plage et la cadence. Appliquer les sections sur les donneurs, les appuis et les armes du [guide Rigging et animation](../djinns-rigging-animation/SKILL.md).
2. Tester un geste candidat à la vitesse du jeu. Pour le transfert, définir le mappage donneur–cible, calibrer les axes et les poses de repos, et vérifier les prises et appuis avec les longueurs de la cible. Reprendre les [procédures Cassim](../../../sources/3d/cassim-retargeted-source.md) ou [dromadaire](../../../sources/3d/bala-camel-source.md) si le profil correspond. Conserver l’armature et les poids existants sur un changement de clip.
3. Pour la locomotion pilotée par la scène, travailler sur place, relever la vitesse nominale et les phases de contact, puis mesurer la dérive des semelles lorsque le moteur déplace réellement l’acteur. Pour les attaques, fixer le contact sur la bonne main et la partie active de l’arme. Vérifier l’anticipation, la trajectoire, l’impact, la récupération et le retour à l’état jouable. Contrôler la pose tenue et le sol pour un clip de défaite.
4. Comparer le bake au GLB réimporté avec [le contrôle Cassim](../../../scripts/blender/verify_retarget_pilot.py) comme exemple. Vérifier les noms NLA, les durées, les raccords et les marqueurs attendus dans [la scène d’exploration](../../../src/engine/DesertScene.ts) ou [la scène de combat](../../../src/engine/BalaBattleScene.ts). Joindre la provenance, les vitesses ou phases modifiées et les observations en jeu à la livraison.
