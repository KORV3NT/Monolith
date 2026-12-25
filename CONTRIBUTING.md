# Contribuer à Monolith

Merci de ton intérêt. Les rapports de bug, les idées et les corrections sont bienvenus.

## Signaler un problème

Passe par les [formulaires](../../issues/new/choose). Pour un jeu mal détecté, joins sa ligne dans le résultat de `npm run scan`, en retirant ce que tu ne veux pas rendre public. Pour une faille de sécurité, suis plutôt [SECURITY.md](SECURITY.md).

## Proposer une modification

1. Crée une branche à partir de `main`.
2. Fais ta modification, avec un test quand elle touche à la détection, au lancement ou au temps de jeu.
3. Vérifie que `npm run lint` et `npm test` passent.
4. Ajoute une ligne sous « À venir » dans [CHANGELOG.md](CHANGELOG.md) si le changement est visible.
5. Ouvre une pull request qui explique le problème résolu.

Pour essayer sans toucher à ta propre bibliothèque, lance l'application avec un dossier de données séparé :

```powershell
$env:MONOLITH_DATA = "$env:TEMP\monolith-essai"; npm start
```

## Organisation du code

| Fichier                   | Rôle                                                             |
| ------------------------- | ---------------------------------------------------------------- |
| `src/main/main.js`        | Fenêtre, communication avec l'interface, enchaînement des tâches |
| `src/main/scanner.js`     | Détection : catalogues des launchers, puis parcours des disques  |
| `src/main/system-info.js` | Lecture du registre et des disques par PowerShell                |
| `src/main/exe-picker.js`  | Choix du bon exécutable                                          |
| `src/main/launcher.js`    | Lancement et suivi des parties                                   |
| `src/main/battlenet.js`   | Jeux Blizzard                                                    |
| `src/main/history.js`     | Temps de jeu enregistré par les launchers                        |
| `src/main/library.js`     | Jeux possédés, installés ou non                                  |
| `src/main/art.js`         | Images, genres, dates et notes                                   |
| `src/main/sizes.js`       | Taille des jeux sur le disque                                    |
| `src/main/store.js`       | Sauvegarde. Un scan ne modifie jamais les choix de l'utilisateur |
| `src/ui/`                 | Interface, sans dépendance. Les designs sont dans `themes.js`    |

## Règles du projet

- Les fichiers des launchers sont lus, jamais modifiés.
- Aucun jeton ni mot de passe n'est extrait, même quand un journal en contient.
- Aucune protection de jeu n'est contournée.
- Une donnée incertaine est laissée vide plutôt que devinée.

## Publier une version

1. Dans [CHANGELOG.md](CHANGELOG.md), renomme « À venir » avec le numéro et la date.
2. Mets à jour `version` avec `npm version 1.1.0 --no-git-tag-version`, puis committe.
3. Crée et envoie l'étiquette : `git tag v1.1.0`, puis `git push origin main v1.1.0`.

GitHub teste le code, fabrique l'installeur et l'archive portable, puis publie la version avec les notes du changelog. Les numéros suivent le [versionnage sémantique](https://semver.org/lang/fr/).
