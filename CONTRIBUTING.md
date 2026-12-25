# Contributing to Monolith

Thanks for your interest. Bug reports, ideas, fixes and translations are welcome, in English or French.

## Reporting a problem

Use the [forms](../../issues/new/choose). For a game that is detected incorrectly, include its line from `npm run scan`, without anything you would rather keep private. For a security issue, follow [SECURITY.md](SECURITY.md) instead.

## Proposing a change

1. Create a branch from `main`.
2. Make your change, with a test when it touches detection, launching or playtime.
3. Check that `npm run lint` and `npm test` pass.
4. Add a line under "Unreleased" in [CHANGELOG.md](CHANGELOG.md) if the change is visible.
5. Open a pull request explaining the problem it solves.

To try things without touching your own library, start the application with a separate data folder:

```powershell
$env:MONOLITH_DATA = "$env:TEMP\monolith-test"; npm start
```

## Translations

The English text in the code is the key: `t('New folder')`. Each other language has its file in `src/locales/`.

- **Fix a translation:** edit its file. Keep the `{name}` variables.
- **Plurals:** a text containing `{n}` can have several forms (`one`, `few`, `many`, `other`), following the rules of the language.
- **Same English word, two meanings:** add a context after a bar, as in `Hidden|menu`.
- **Add a language:** declare it in `src/ui/i18n.js`, then create its file. `npm run lint` lists what is missing.

## Code layout

| File                      | Role                                                        |
| ------------------------- | ----------------------------------------------------------- |
| `src/main/main.js`        | Window, communication with the interface, task sequence     |
| `src/main/scanner.js`     | Detection: launcher catalogs, then drives                   |
| `src/main/system-info.js` | Reads the registry and drives through PowerShell            |
| `src/main/exe-picker.js`  | Picks the right executable                                  |
| `src/main/launcher.js`    | Starts games and tracks sessions                            |
| `src/main/battlenet.js`   | Blizzard games                                              |
| `src/main/history.js`     | Playtime recorded by launchers                              |
| `src/main/library.js`     | Owned games, installed or not                               |
| `src/main/art.js`         | Images, genres, dates and scores                            |
| `src/main/sizes.js`       | Size of games on disk                                       |
| `src/main/store.js`       | Saved data. A scan never changes the user's choices         |
| `src/locales/`            | Translations                                                |
| `src/ui/`                 | Interface, without dependencies. Designs are in `themes.js` |

## Project rules

- Launcher files are read, never modified.
- No token or password is ever extracted, even when a log contains one.
- No game protection is bypassed.
- Uncertain data is left empty rather than guessed.

## Publishing a release

1. In [CHANGELOG.md](CHANGELOG.md), rename "Unreleased" with the number and date.
2. Update the version with `npm version 1.1.0 --no-git-tag-version`, then commit.
3. Create and push the tag: `git tag v1.1.0`, then `git push origin main v1.1.0`.

GitHub tests the code, builds the installer and the portable archive, then publishes the release with the changelog notes. Numbers follow [semantic versioning](https://semver.org).
