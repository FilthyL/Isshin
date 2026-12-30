<p align="center">
  <img src="docs/banner.png" alt="Isshin" width="100%">
</p>

<p align="center">
  <a href="https://filthyl.github.io/isshin/"><b>Open the web app</b></a> ·
  <a href="https://github.com/FilthyL/isshin/releases/latest/download/isshin.apk"><b>Download for Android</b></a>
</p>

<p align="center">
  <a href="https://github.com/FilthyL/isshin/actions/workflows/pages.yml"><img alt="Website" src="https://github.com/FilthyL/isshin/actions/workflows/pages.yml/badge.svg"></a>
  <a href="https://github.com/FilthyL/isshin/actions/workflows/android.yml"><img alt="Android build" src="https://github.com/FilthyL/isshin/actions/workflows/android.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-161514"></a>
</p>

**Isshin** (一心, “one heart, one mind”) is a focus tracker for the things you watch, play and read. You keep one game, one series, one movie, one book, one anime and one manga going at a time, and nothing else. Finish it, or write down why you're letting it go.

Your backlog stays out of sight, and nothing is ever recommended.

<p align="center">
  <img src="docs/now-desktop.jpg" alt="The Now page on a desktop browser" width="100%">
</p>

<p align="center">
  <img src="docs/now-phone.jpg" alt="A series on the Android app" width="32%">
  <img src="docs/manga-phone.jpg" alt="A manga with its chapter progress" width="32%">
  <img src="docs/progress-phone.jpg" alt="Updating the chapter you're on" width="32%">
</p>

## Features

- **One at a time, per category.** Game, series, movie, book, anime and manga. Each sits inside an ensō that closes a little more for every day you keep at it.
- **Search with covers.** Type a title and pick from a dropdown with covers and a suggested completion.
- **Progress.** Season and episode for series, episode for anime, and chapter for manga and books. "Mark today" asks where you are.
- **Leaving takes a reason.** Letting something go needs at least 20 characters, so quitting is a decision, not a drift.
- **Log.** Everything you finished, stamped 済, and everything you let go, with the reason you gave.
- **Activity.** A month heat map of the days you showed up, plus what you were most into in each category.
- **Import your lists.** Letterboxd, Goodreads, StoryGraph, IMDb, Steam, Trakt, MyAnimeList, or pasted titles.

<p align="center">
  <img src="docs/activity-desktop.jpg" alt="Activity: a month heat map" width="49%">
  <img src="docs/log-desktop.jpg" alt="Log: what you finished and let go" width="49%">
</p>

## Install

| Where | How |
| --- | --- |
| **Android** | Download [isshin.apk](https://github.com/FilthyL/isshin/releases/latest/download/isshin.apk) on your phone and open it. Android asks once to allow installs from your browser. The app tells you when there's a new version. |
| **Any browser** | Open [filthyl.github.io/isshin](https://filthyl.github.io/isshin/). In Chrome or Edge, choose *Install app* to add it to your home screen or desktop. It works offline. |

## Privacy

Everything you add is stored on your device: in the app's own storage on Android, or in your browser's storage on the web. There are no accounts, no analytics and no server.

When you search for a title, the text you type goes to the public catalogues that provide covers: Wikipedia, TVMaze, Open Library, AniList and MyAnimeList (through Jikan). Once a day, the Android app asks GitHub if there's a new version; nothing you've written is sent. To move your data between devices, use **Lists → Backup**.

## Development

Plain ES modules, with no framework, no build step and no runtime dependencies.

```sh
npm run serve   # http://localhost:8080
npm test        # node --test
```

| Path | What's there |
| --- | --- |
| `js/config.js` | The categories and rules. Add a category here. |
| `js/model.js`, `js/store.js` | Logic and state |
| `js/importers/` | One entry per import source |
| `js/covers.js` | Cover and title search |
| `js/views/` | Now, Lists, Log, Activity, and the dialogs |
| `js/ui/ink.js` | The generated ensō, brushstrokes and seals |

Every push to `main` deploys the website (`.github/workflows/pages.yml`) and builds the Android app with Capacitor (`.github/workflows/android.yml`). 

**To release a new version of the app:** write what's new at the top of `CHANGELOG.md`, change the number in `package.json` and `js/version.js`, and push to `main`. It becomes a [release](https://github.com/FilthyL/isshin/releases), and phones with Isshin hear about it within a day (`js/update.js`). The key in `tools/isshin.keystore` is public on purpose: it only gives every build the same signature, so updates install over each other.

## Credits

Typefaces: Shippori Mincho B1 and Zen Kaku Gothic New. Import icons: [Simple Icons](https://simpleicons.org) (CC0); the brands are their owners' trademarks. Covers come from the catalogues listed under Privacy.

## License

[MIT](LICENSE)
