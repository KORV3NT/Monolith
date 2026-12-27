<div align="center">

<img src="src/ui/icon.png" width="96" alt="">

# Monolith

**All your PC games, in one block.**

Monolith finds your games from Steam, Epic Games, GOG, Battle.net, Xbox, Riot, Ubisoft, EA and Rockstar, plus those without a launcher, and brings them together in a library you can customize from top to bottom.

[![Tests](../../actions/workflows/tests.yml/badge.svg)](../../actions/workflows/tests.yml)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4)
[![MIT license](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)

[Français](README.fr.md) · [**Download**](../../releases/latest) · [Changelog](CHANGELOG.md) · [Report a problem](../../issues/new/choose) · [Contribute](CONTRIBUTING.md)

![The Monolith library, Glass design](docs/verre.webp)

</div>

## Features

- **Automatic detection.** Launcher catalogs are read in seconds, then your drives are scanned for the rest.
- **Direct launch.** Games start without their launcher when possible, and through it when it is needed to sign you in.
- **Playtime in one place.** Totals from Steam and GOG, recent sessions from Epic and Rockstar, and everything started from Monolith.
- **Uninstalled games.** Your full Epic, GOG and Steam library, with an install button.
- **Store pages.** One click opens a game’s page right in Steam, Epic Games, GOG, Xbox or Battle.net.
- **Uninstall.** Opens the uninstaller of the game’s own launcher. Monolith never deletes your games itself.
- **Music player.** Controls the music playing on your PC, from Spotify, a browser or most players, right in the top bar.
- **Organization.** Folders, subfolders, favorites, tags, eight sort orders and six groupings.
- **Customization.** Three designs, eight palettes, fonts, backgrounds, covers, card formats and custom CSS.
- **Six languages.** English, French, Spanish, German, Russian and Simplified Chinese, switchable at any time.

| Cinema                             | Gallery                              |
| ---------------------------------- | ------------------------------------ |
| ![Cinema design](docs/cinema.webp) | ![Gallery design](docs/galerie.webp) |

## Installation

1. Download `Monolith-Setup-x.y.z.exe` from the [latest release](../../releases/latest).
2. Run it. No administrator rights are needed.
3. Follow the setup guide: language, design, colors, and you are done.

The installer is not signed, so Windows may show "Windows protected your PC". Click **More info**, then **Run anyway**. Every release comes with a `SHA256SUMS.txt` file to verify your download.

A `Monolith-Portable-x.y.z.zip` archive is also available. Extract it completely before running `Monolith.exe`.

After that, Monolith tells you when a new version is out and installs it in one click, never without asking. Up to version 1.0.2, run the new installer over the old version instead: no need to uninstall, your settings are kept. The portable version opens the download page.

## Privacy

- No account, no password, no usage statistics.
- Your data stays in `%APPDATA%\Monolith`.
- To get images, genres, dates and scores, Monolith sends the name or ID of your games to Steam, Epic and GOG. Nothing is sent before the setup guide is finished, and you can turn it off.
- Opening a store page may look up the game’s name or ID on its store, or on Steam for games without a launcher. This only happens when you click.
- Once a day, Monolith asks GitHub whether a new version exists. You can turn it off in **Settings > Updates**.
- The music player reads the current track from Windows. Nothing is saved or sent.
- The Steam key is optional. It is encrypted by Windows and only ever sent to Steam.

## Known limits

- Monolith does not bypass any protection. A game whose DRM, anti-cheat or online mode requires its launcher will open it.
- Epic and Rockstar only keep recent sessions on the PC. You can enter the real total in the game details.

## Development

You need Windows and [Node.js](https://nodejs.org) 24 or later.

```powershell
npm install
npm start
```

| Command             | Effect                                      |
| ------------------- | ------------------------------------------- |
| `npm test`          | Runs the tests                              |
| `npm run lint`      | Checks code, formatting and translations    |
| `npm run format`    | Formats the code                            |
| `npm run scan`      | Prints detection results, without interface |
| `npm run build`     | Builds the application in `dist/`           |
| `npm run installer` | Builds the application and its installer    |

The code layout, translations and release process are described in [CONTRIBUTING.md](CONTRIBUTING.md). Code comments are in French.

## License

[MIT](LICENSE). The Onest, Unbounded and Bricolage Grotesque fonts are distributed under the SIL OFL license, included in [src/ui/fonts](src/ui/fonts).

Monolith is an independent project, not affiliated with Valve, Epic Games, GOG, Blizzard, Microsoft, Riot Games, Ubisoft, Electronic Arts or Rockstar Games. Names, logos and covers belong to their owners.
