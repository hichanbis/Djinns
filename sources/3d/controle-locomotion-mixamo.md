# Contrôler la locomotion Mixamo

## Préparer le personnage avant le rig

1. **Fixe les appuis dans la référence.** Pour un humanoïde qui doit marcher et courir droit, montre le corps entier en vue orthographique avec le bassin de face, les genoux dans le même axe que les pieds, les jambes espacées naturellement et les chaussures visibles. Les pointes suivent la direction du corps et les semelles reposent sur le même plan. Si tu fournis des vues supplémentaires, garde la même pose et les mêmes proportions de face, de profil et de dos. [Références multi-vues Meshy](https://help.meshy.ai/en/articles/16102789-meshy-multi-view-best-practices-angles-and-images)
2. **Choisis la T-pose directement dans Meshy Image to 3D pour un nouveau personnage destiné à Mixamo.** C’est la convention Djinns pour éviter une conversion des bras après génération. Une A-pose déjà satisfaisante peut servir de pose neutre si les membres sont bien séparés et la posture symétrique. Le préréglage organise la pose générale. La direction des chaussures reste à spécifier dans la référence et à vérifier sur le 3D. [Réglage de pose Meshy](https://help.meshy.ai/en/articles/10255659-how-to-generate-3d-models-with-a-pose-t-pose-or-custom-poses) · [Critères de l’auto-rig Adobe](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)
3. **Prépare le maillage sur une copie avant de lancer le rig.** Archive l’export Meshy brut. Dans Blender, vérifie talons, pointes et genoux de dessus, de face et de profil. Si l’écart est local, redresse le pied et sa chaussure ensemble autour de la cheville et refais la transition avec la jambe. Si tout l’appui ou la forme de la jambe est tordu, reprends la référence ou régénère. Contrôle les semelles au sol et la silhouette après retouche. Si tu adaptes ensuite une A-pose vers une T-pose, limite cette opération aux bras et compare les pieds au maillage préparé.

Exemple de consigne pour la référence d’un personnage humanoïde jouable.

> Personnage en pied en pose neutre symétrique, bras horizontaux dégagés, bassin et genoux orientés de face, pieds près de la largeur des hanches, pointes des bottes vers l’avant, talons alignés et semelles à plat sur le même plan. Bottes et chevilles entièrement visibles. Costume et proportions du concept approuvé.

## Essayer la foulée après l’auto-rig

Après l’inspection visuelle du maillage statique, envoie-le sans armature à Mixamo. Le FBX avec peau obtenu lors de cet auto-rig sert de source au retargeting.

Vérifie le GLB chargé dans le jeu sur une boucle complète de chaque allure utilisée, de face, de dos et de profil à la cadence de jeu. Observe l’entrée et la sortie du cycle, les contacts, le pivot de la chaussure et le déplacement réel. Regarde aussi l’écartement des chevilles et des genoux pendant le retour du pied. Une ouverture latérale en vol peut changer la silhouette même quand l’appui est correct. [Procédure de revue du mouvement](../../.agents/skills/djinns-animation-retargeting/SKILL.md#revue-du-mouvement)

## Diagnostiquer un défaut observé

Pour localiser un défaut, compare le maillage envoyé, le FBX dans sa pose de repos et le cycle retargeté. Utilise `--neutral` sur l’OBJ et le FBX si tu dois mesurer l’ouverture des chaussures au repos par rapport à `forward`, l’axe de déplacement. Ce mode applique `neutral_max_abs_yaw_deg`. Si l’écart est déjà présent sur l’OBJ, reviens au maillage et à sa pose. S’il apparaît sur le FBX au repos, vérifie les axes et le placement de l’armature. Si l’écart apparaît dans le cycle animé, examine le transfert et les appuis du clip concerné.

Depuis la racine du dépôt, indique le chemin de ton OBJ ou FBX dans `$djinnsNeutralPose` et utilise le profil du personnage.

```powershell
$djinnsProfile = 'sources/3d/cassim-locomotion-qa.json'
$djinnsNeutralPose = 'C:\chemin\Cassim-Mixamo-T-pose.obj'
blender --background --factory-startup --disable-autoexec --python-exit-code 1 `
  --python scripts/blender/verify_locomotion.py -- "$djinnsNeutralPose" --profile $djinnsProfile --neutral
```

Le profil indique l’échelle d’import FBX dans `fbx_import_scale` lorsque le fichier l’exige. Le réglage de Cassim convertit son FBX d’auto-rig à la même taille que l’OBJ. Les hauteurs du rapport supposent une scène en mètres. Utilise `--mesh` si l’asset contient plusieurs maillages candidats. Si la forme de la chaussure empêche la détection automatique, renseigne `feet.left` et `feet.right` avec les indices `sole_indices`, `heel_indices` et `toe_indices` propres au maillage contrôlé. Vérifie ces indices après un export qui réordonne les sommets.

### Régler les mesures d’appui

Définis `forward` et `sole_band_m` dans le profil du personnage pour repérer l’axe de marche et la bande de semelle à mesurer. Dans `clips.<name>.stance`, délimite pour `left` et `right` la phase stable de chaque appui entre 0 et 1. Choisis ces bornes en observant la semelle au sol dans le cycle, entre la prise d’appui et la poussée qui relève le talon. Pour chaque clip, règle `max_abs_yaw_deg` pour l’ouverture du pied, `max_ground_gap_m` pour son décollement et `max_sink_m` pour l’enfoncement.

### Adapter une course en ligne droite

À partir d’une foulée approuvée pour le personnage, règle `run_fit` dans la prise. `ankle_width_ratio` fixe l’écartement des chevilles en proportion de la largeur du bassin au repos, `swing_width_ratio` règle son augmentation au retour et `sole_yaw_degrees` règle l’ouverture voulue. Le solveur mesure le bassin du rig. Le champ facultatif `reference_hip_width` reprend une largeur de calibration connue, comme celle utilisée pour reproduire exactement la foulée de Cassim. Les phases `run_fit.contacts.left.phase` et `run_fit.contacts.right.phase` correspondent au premier contact de chaque pied. Les paramètres de transition par côté permettent d’adapter l’appui, la poussée et le début du retour à la prise.

Le bake crée un `RunFit` pour chaque prise déclarée dans `run_fit` et l’applique après la pose retargetée, avant le calage final et l’écriture des clés. Les jambes se replient vers l’avant et les chevilles suivent des trajectoires adaptées au bassin. Le solveur utilise la portée avant-arrière, la levée et le déroulé de la prise donneuse. Il s’applique aux courses droites sur place. Les pivots, esquives et déplacements latéraux ont leurs propres repères d’appui. [Solveur Blender réutilisable](../../scripts/blender/locomotion_run_fit.py)

Chaque prise avec `run_fit` déclare aussi un bloc `cycle`. `max_ankle_to_hip_ratio` et `max_knee_to_hip_ratio` bornent les écartements latéraux dans le repère du personnage. `max_sagittal_deviation_deg` borne l’écart de l’axe réel talon–pointe par rapport au plan vertical du déplacement, même quand la botte remonte. Le rapport donne les phases et le côté de l’écart maximal. Règle ces valeurs sur l’allure et la morphologie approuvées pour ce personnage. Les seuils de Cassim servent à son profil. [Profil de course de Cassim](cassim-locomotion-qa.json)

### Mesurer un cycle retargeté

Utilise le GLB destiné au jeu. Un fichier `.blend` permet de vérifier le bake en amont. Sans `--clip`, l’outil contrôle les cycles déclarés dans le profil. L’exemple isole la course de Cassim et conserve le diagnostic JSON dans le dossier temporaire du processus.

```powershell
$djinnsProfile = 'sources/3d/cassim-locomotion-qa.json'
$djinnsReport = Join-Path ([System.IO.Path]::GetTempPath()) 'cassim-locomotion.json'
blender --background --factory-startup --disable-autoexec --python-exit-code 1 `
  --python scripts/blender/verify_locomotion.py -- public/models/cassim-mixamo.glb `
  --profile $djinnsProfile --clip PilotRun --report $djinnsReport
```

Un dépassement apparaît dans `issues` et entraîne un code d’erreur. Le bake de Cassim utilise déjà le même contrôle avant d’écrire ses sorties. Avec `--measure-only`, l’outil écrit le diagnostic sans bloquer sur les dépassements. Une entrée ou une évaluation invalide reste une erreur. Si un clip ouvre ou fait glisser un pied pendant son appui, corrige les poses d’appui et stabilise au besoin la semelle par IK en conservant la levée au retour du pied. Réexporte et relance le contrôle. [Bake Cassim](../../scripts/blender/retarget_cassim_mixamo.py)
