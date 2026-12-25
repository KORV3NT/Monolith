# Monolith

Tous tes jeux PC dans une seule application : elle scanne les disques, retrouve les jeux et les lance directement.

## Utiliser

Ouvre `dist/Monolith-win32-x64/Monolith.exe`. Le dossier entier est nécessaire : pour le déplacer, déplace tout le dossier.

## Développer

| Commande            | Effet                                                              |
| ------------------- | ------------------------------------------------------------------ |
| `npm install`       | Installe Electron                                                  |
| `npm start`         | Lance l'application                                                |
| `npm test`          | Lance les tests                                                    |
| `npm run scan`      | Affiche le résultat de la détection, sans interface                |
| `npm run build`     | Refabrique l'exécutable dans `dist/` (ferme Monolith avant)        |
| `npm run installer` | Refabrique l'exécutable, puis l'installeur dans `dist/installeur/` |

## Partager

Envoie `dist/installeur/Monolith-Installation-<version>.exe`. Il s'installe sans droits administrateur, sur Windows 10 ou 11 (64 bits).
L'installeur n'est pas signé : Windows affiche un avertissement, à passer avec « Informations complémentaires », puis « Exécuter quand même ».
Pour publier une mise à jour, augmente `version` dans `package.json`, puis relance `npm run installer`. Les réglages des utilisateurs sont conservés.

## Organisation du code

- `src/main/scanner.js` : détection (catalogues des lanceurs, puis parcours des disques)
- `src/main/exe-picker.js` : choix du bon `.exe`
- `src/main/launcher.js` : lancement et temps de jeu
- `src/main/art.js` : jaquettes manquantes
- `src/main/store.js` : sauvegarde. Un scan ne modifie jamais les choix de l'utilisateur
- `src/ui/` : interface. Les thèmes sont dans `themes.js`

Les données sont dans `%APPDATA%\Monolith\monolith.json`.

## Limites

Monolith ne contourne aucune protection. Un jeu dont le DRM, l'anti-triche ou le mode en ligne exige Steam, Epic ou un autre client le démarrera lui-même.
