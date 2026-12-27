# Changelog

This file follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [semantic versioning](https://semver.org).

## [1.2.0] - 2026-12-27

### Added

- “Uninstall”, in the right-click menu and the details of each game. Monolith opens the uninstaller of the game's own launcher and never deletes anything itself. Once uninstalled, the game leaves the installed games on its own.
- Music player in the top bar: cover, title, pause, previous and next, with a full panel on click. It works with Spotify, browsers and most players through Windows, without any account, and only appears when music is open. You can hide it in Settings > Top bar.
- Drag the edge of the library or game panel to change its width. It is remembered, fits smaller windows by itself, and a double-click goes back to automatic.

### Changed

- Settings redesigned: a menu with icons on the left, related options grouped together, a short explanation for each page, and every choice visible at once instead of drop-down lists. Options that have no effect at the moment are greyed out and say why. Every category has been renamed or sorted again so that its name says what is inside.
- With “Start with Windows”, Monolith now opens its window instead of staying hidden in the system tray.
- Background: one clear choice between the selected game, your own image and a plain color. It now works in every design, Gallery included.
- Designs are fully independent: everything under Settings > Appearance, from the colors to the clock and the width of the panels, now belongs to the chosen design. Your current settings are kept in all three.
- The clock is shown by default at the top right on new installations, in 24-hour format. You can hide it or switch to 12-hour format in Settings > Top bar.
- The details panel grows with the window in the Cinema and Glass designs.

### Fixed

- Glass design: a panel could show a vertical break in its color.
- Messages such as “Backup exported” are no longer hidden behind the settings.
- The controller now moves inside the settings instead of the library behind them.
- Opening a game's details no longer changes the size of the covers, and in the Glass design the card width setting works at every size.
- Glass design: the Add, Scan and Settings buttons react when you point at them.

## [1.1.0] - 2026-12-27

Coming from 1.0.2 or earlier? Run the new installer over your current version: no need to uninstall, your settings are kept. From now on, Monolith updates itself.

### Added

- Store page of each game, from its right-click menu or the bag button next to Play. It opens in the game's launcher, or in the browser if that launcher is not installed.
- Built-in updates: at startup, Monolith tells you when a new version is out, then downloads, checks and installs it in one click, with a progress bar. If Monolith is already open or a game is running, a small message appears instead. The portable version opens the download page. You can turn the check off in Settings > Updates.

## [1.0.2] - 2026-12-26

### Added

- “Reset this design” button, in Settings > Design.

### Fixed

- Each design now keeps your colors, fonts, cards and background settings when you switch to another one and back.

## [1.0.1] - 2026-12-26

### Added

- Loading screen with a progress bar while the language or the design changes.

### Changed

- The “Customize” button is now called “Settings”.

### Fixed

- Games protected by the ACE anti-cheat, such as Arena Breakout: Infinite, now start through their official launcher.
- Playtime no longer counts the time spent in an official launcher, and the game is detected even if that launcher stays open.
- The setup guide redraws faster with large libraries.

## [1.0.0] - 2026-12-25

First release.

### Added

- Detection of Steam, Epic Games, GOG, Battle.net, Xbox, Riot, Ubisoft, EA and Rockstar games, and of games without a launcher.
- Direct launch, or through the launcher when it is needed to sign in.
- Playtime and last session imported from Steam, GOG, Epic and Rockstar, without double counting.
- Owned but uninstalled games for Epic, GOG and Steam.
- Folders, favorites, tags, eight sort orders and six collapsible groupings.
- Cinema, Glass and Gallery designs, eight palettes, fonts, backgrounds, covers and custom CSS.
- English, French, Spanish, German, Russian and Simplified Chinese.
- Setup guide with live preview.
- Keyboard and controller navigation.
- Installer without administrator rights, and portable archive.
