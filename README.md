# Djinns

Le [GDD](references/docs/GDD.md), le [lore](references/docs/lore.md), le [scénario](references/docs/scenario.md) et les [concept arts approuvés](references/concept-art/) se trouvent dans `references/`. Les [conventions du dépôt](AGENTS.md#23-organisation-du-dépôt) décrivent où ranger les scripts, les sources éditables et les médias du jeu.

## Préparer le projet sous Windows

Installe Git et Node.js 22, la version utilisée par GitHub Actions. Ouvre PowerShell puis, depuis le dossier du projet, installe les dépendances définies dans `package-lock.json`.

```powershell
Set-Location C:\Djinns
node --version
npm.cmd ci
```

`npm.cmd` permet d’utiliser npm même si PowerShell bloque l’exécution de `npm.ps1`. Relance `npm.cmd ci` quand le fichier `package-lock.json` change.

## Lancer le jeu en développement

Dans l’Explorateur Windows, double-clique sur [Jouer.cmd](Jouer.cmd). Vite démarre et ouvre le jeu dans le navigateur par défaut. Depuis un terminal, tu peux aussi lancer le serveur avec cette commande.

```powershell
.\scripts\project\Dev.ps1
```

Ouvre [le jeu en local](http://localhost:5173/). Si le port est occupé, utilise l’adresse affichée par Vite. Les modifications du code se reflètent dans le navigateur pendant que le serveur tourne. Arrête-le avec `Ctrl+C`.

## Compiler et servir le build en local

**Le build vide puis recrée `dist/`.** Place le GLB destiné au jeu dans `public/models/` et conserve sa source éditable, si elle existe, dans `sources/3d/`. Vite copie le GLB dans `dist/models/`. Respecte la casse du nom utilisé par le code, notamment pour la publication sur GitHub Pages.

Double-clique sur [Build.cmd](Build.cmd) pour lancer les tests et compiler. Double-clique sur [Previsualiser.cmd](Previsualiser.cmd) pour compiler puis ouvrir le build dans ton navigateur. Pour lancer la prévisualisation depuis le terminal, utilise cette commande.

```powershell
.\scripts\project\Build.ps1 -Preview
```

Le script lance les tests, compile le TypeScript et génère le site statique dans `dist/`. Après un build réussi, il démarre la prévisualisation. Ouvre [le build en local](http://localhost:4173/) ou l’adresse affichée dans le terminal. Utilise `Ctrl+C` pour arrêter le serveur. Lance `.\scripts\project\Build.ps1` sans option si tu veux seulement compiler.

Pour héberger ce build sur un autre serveur statique, sers le contenu de `dist/` comme racine du site.

## Pousser des changements sur GitHub

Dans le clone local, `origin` pointe sur le dépôt personnel `git@github-hichanbis:hichanbis/Djinns.git`. L’alias SSH `github-hichanbis` doit être configuré avec une clé autorisée sur ce compte. Ces commandes permettent de vérifier le dépôt distant et de tester l’accès SSH.

```powershell
git remote -v
ssh -T git@github-hichanbis
```

GitHub confirme l’authentification avec un message qui commence par `Hi hichanbis!`. Une erreur de résolution de `github-hichanbis` indique que l’alias SSH doit être configuré sur la machine. Si GitHub répond `Permission denied (publickey)`, vérifie la clé associée à cet alias et son enregistrement sur le compte personnel.

Double-clique sur [Push.cmd](Push.cmd) pour créer un commit et le pousser sur la branche du même nom sur `origin`. Le script affiche les changements et te demande le message du commit. Il exécute ensuite `git add -A` pour inclure tous les changements, y compris les nouveaux fichiers et les suppressions. Les règles de `.gitignore` s'appliquent aux fichiers que Git ne suit pas encore. Laisse le message vide pour annuler. Si ton dossier de travail est propre, le script pousse les commits existants directement.

Pour committer et pousser tous les changements depuis PowerShell sur une branche dédiée, indique le message à `Push.ps1`.

```powershell
git status --short --branch
git switch -c codex/mes-changements
.\scripts\project\Push.ps1 -Message "chore: mettre à jour le projet"
```

Utilise `.\scripts\project\Push.ps1 -DryRun` pour simuler le push des commits déjà créés, sans préparer ni créer de commit. Si un push échoue après le commit, celui-ci reste dans ta branche locale. Tu peux ensuite ouvrir une pull request vers `main` depuis le dépôt. [Dépôt Djinns sur GitHub](https://github.com/hichanbis/Djinns)

## Publier sur GitHub Pages

Quand un commit arrive sur `main`, par exemple à la fusion d’une pull request, le workflow [Deploy Djinns Web Build](.github/workflows/deploy.yml) installe les dépendances, lance les tests et compile le projet. Si ces étapes réussissent, il publie `dist/` sur GitHub Pages. Dans **Settings → Pages**, la source de publication doit être **GitHub Actions**. L’onglet **Actions** affiche le résultat du workflow et l’URL du déploiement.
