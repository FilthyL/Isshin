# One Pill

**Live:** https://filthyl.github.io/onepill/

Deploys to GitHub Pages on every push to `main`. Your data is saved in your browser.

**Android:** download [onepill.apk](https://github.com/FilthyL/onepill/releases/download/android/onepill.apk) from the [Android release](https://github.com/FilthyL/onepill/releases/tag/android), or open the site in Chrome and choose *Install app*.

Hold one game, one series, one movie, one book, one anime and one manga. Series, anime, manga and books track season, episode or chapter. Finish it, or write down why you're letting it go (20 characters minimum). Your backlogs stay hidden and nothing is ever recommended.

**Imports:** Letterboxd, Steam, Goodreads, StoryGraph, IMDb, Trakt, MyAnimeList, or pasted titles.

## Code

Plain ES modules, no build step, no dependencies.

- `js/config.js`: media and rules. Add a medium here.
- `js/importers/`: one entry per import source.
- `js/model.js`, `js/store.js`: logic and state.
- `js/persist/`: account storage on claude.ai, browser storage elsewhere.
- `js/ui/ink.js`: the generated ensō, brushstrokes and seals.

```sh
python3 -m http.server 8080   # run locally
npm test                      # 22 tests
```

Brand icons come from [Simple Icons](https://simpleicons.org) (CC0).
