<div align="center">

<img src="src/ui/icon.png" width="96" alt="">

# Monolith

**Tous tes jeux PC, un seul bloc.**

Monolith retrouve les jeux de Steam, Epic Games, GOG, Battle.net, Xbox, Riot, Ubisoft, EA et Rockstar, ainsi que ceux sans launcher, et les réunit dans une bibliothèque que tu personnalises de fond en comble.

[![Tests](../../actions/workflows/tests.yml/badge.svg)](../../actions/workflows/tests.yml)
![Windows 10 et 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-2ea44f)](LICENSE)

[English](README.md) · [**Télécharger**](../../releases/latest) · [Nouveautés](CHANGELOG.md) · [Signaler un problème](../../issues/new/choose) · [Contribuer](CONTRIBUTING.md)

![La bibliothèque de Monolith, design Verre](docs/verre.webp)

</div>

## Fonctionnalités

- **Détection automatique.** Les catalogues des launchers sont lus en quelques secondes, puis les disques sont parcourus pour trouver le reste.
- **Lancement direct.** Le jeu démarre sans passer par son launcher quand c'est possible, et par lui quand il est nécessaire pour te connecter.
- **Temps de jeu réuni.** Le total de Steam et de GOG, les parties récentes d'Epic et de Rockstar, et tout ce qui est lancé depuis Monolith.
- **Jeux non installés.** Ta bibliothèque Epic, GOG et Steam complète, avec un bouton pour installer.
- **Pages de boutique.** Un clic ouvre la page d'un jeu directement dans Steam, Epic Games, GOG, Xbox ou Battle.net.
- **Désinstallation.** Ouvre le désinstalleur prévu par le launcher du jeu. Monolith n'efface jamais tes jeux lui-même.
- **Lecteur de musique.** Commande la musique qui passe sur ton PC, depuis Spotify, un navigateur ou la plupart des lecteurs, directement dans la barre du haut.
- **Rangement.** Dossiers, sous-dossiers, favoris, tags, huit critères de tri et six regroupements.
- **Personnalisation.** Trois designs, huit palettes, polices, images de fond, jaquettes, format des cartes et CSS libre.
- **Six langues.** Anglais, français, espagnol, allemand, russe et chinois simplifié, modifiables à tout moment.

| Cinéma                             | Galerie                              |
| ---------------------------------- | ------------------------------------ |
| ![Design Cinéma](docs/cinema.webp) | ![Design Galerie](docs/galerie.webp) |

## Installation

1. Télécharge `Monolith-Setup-x.y.z.exe` depuis la [dernière version](../../releases/latest).
2. Lance-le. Aucun droit administrateur n'est nécessaire.
3. Laisse-toi guider par l'assistant de premier lancement.

L'installeur n'est pas signé : Windows peut afficher « Windows a protégé votre ordinateur ». Clique sur **Informations complémentaires**, puis sur **Exécuter quand même**. Chaque version est accompagnée d'un fichier `SHA256SUMS.txt` pour vérifier ton téléchargement.

Une archive `Monolith-Portable-x.y.z.zip` est aussi disponible, à extraire entièrement avant de lancer `Monolith.exe`.

Ensuite, Monolith te prévient quand une nouvelle version sort et l'installe en un clic, jamais sans ton accord. Jusqu'à la version 1.0.2, lance plutôt le nouvel installeur par-dessus l'ancienne version : inutile de désinstaller, tes réglages sont gardés. La version portable ouvre la page de téléchargement.

## Vie privée

- Aucun compte, aucun mot de passe, aucune statistique d'utilisation.
- Tes données restent dans `%APPDATA%\Monolith`.
- Pour les images, les genres, les dates et les notes, Monolith envoie le nom ou l'identifiant de tes jeux à Steam, Epic et GOG. Rien ne part avant la fin de l'assistant, et l'option se désactive.
- Ouvrir une page de boutique peut envoyer le nom ou l'identifiant du jeu à sa boutique, ou à Steam pour les jeux sans launcher. Cela n'arrive que si tu cliques.
- Une fois par jour, Monolith demande à GitHub si une nouvelle version existe. L'option se désactive dans **Réglages > Mises à jour**.
- Le lecteur de musique lit le titre en cours auprès de Windows. Rien n'est enregistré ni envoyé.
- La clé Steam est facultative. Elle est chiffrée par Windows et n'est transmise qu'à Steam.

## Limites connues

- Monolith ne contourne aucune protection. Un jeu dont le DRM, l'anti-triche ou le mode en ligne exige son launcher l'ouvrira.
- Epic et Rockstar ne gardent sur le PC que les parties récentes. Le vrai total peut être saisi dans la fiche du jeu.

## Développement

Il faut Windows et [Node.js](https://nodejs.org) 24 ou plus récent.

```powershell
npm install
npm start
```

| Commande            | Effet                                               |
| ------------------- | --------------------------------------------------- |
| `npm test`          | Lance les tests                                     |
| `npm run lint`      | Vérifie le code et sa mise en forme                 |
| `npm run format`    | Remet le code en forme                              |
| `npm run scan`      | Affiche le résultat de la détection, sans interface |
| `npm run build`     | Fabrique l'application dans `dist/`                 |
| `npm run installer` | Fabrique l'application, puis son installeur         |

L'organisation du code et la publication d'une version sont décrites dans [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Les polices Onest, Unbounded et Bricolage Grotesque sont distribuées sous licence SIL OFL, jointe dans [src/ui/fonts](src/ui/fonts).

Monolith est un projet indépendant, sans lien avec Valve, Epic Games, GOG, Blizzard, Microsoft, Riot Games, Ubisoft, Electronic Arts ou Rockstar Games. Les noms, logos et jaquettes appartiennent à leurs propriétaires.
