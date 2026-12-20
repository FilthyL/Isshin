# One thing at a time

**Live:** https://claude.ai/artifact/9kafPQzizxL7gmwuktcQzN

The link is private: it opens only for the owner's Claude account, and saves to that account. To run your own copy anywhere else, see [Run it](#run-it).

A personal focus tracker for games, series, movies and books. You hold **one of each, and only one**, until you finish it or write down why you're letting it go.

It's built for one person. There are no recommendations, no feed and no streak to lose.

## The rules

- **One per medium.** One game, one series, one movie, one book.
- **Your backlogs come in once and stay hidden.** When a slot opens, you type what you already want. Nothing is suggested.
- **Letting go takes a reason of at least 20 characters.** The reason is kept in the ledger.
- **Finishing closes the ensō** and stamps the thing *済* ("done") in the ledger for good.

## Where the design comes from

The site is built on FromSoftware's one-problem-at-a-time design, on how dopamine drives wanting rather than finishing, on attention residue and on choice overload. The full essay is on the site's *Why* page.

Visually, it's ink on paper with one red:

- **The mark is 一**, the Japanese character for "one". It is written as a single brushstroke.
- **Each held thing sits in an ensō**, the Zen circle painted in one movement. It closes as the days pass, but only finishing closes it fully.
- **Committing is stamped 誓** ("vow"). Finishing is stamped **済** ("done"). Letting go is marked **放** ("release").
- **All brushwork is generated as plain SVG shapes**, seeded per title, with no images or filters.
- **Type:** Shippori Mincho and Zen Kaku Gothic.
- **Themes:** sumi ink on paper by day, the reverse at night.

## Imports

| Source | What to drop in | What comes in |
| --- | --- | --- |
| Letterboxd | The export ZIP (or `watchlist.csv`) | Your watchlist; your own lists are offered too |
| Goodreads | Library export CSV | Want-to-read and currently-reading books |
| StoryGraph | Library export CSV | To-read and currently-reading books |
| IMDb | Watchlist or list CSV | Films and series, split automatically |
| Steam | Owned-games JSON (Web API `GetOwnedGames` with `include_appinfo=1`), wishlist JSON, or pasted names | Games |
| Trakt-style JSON | Watchlist JSON | Movies and shows |
| Anything else | A CSV with a Title or Name column, a JSON list, or pasted lines | Whatever you tell it |

## How the code is laid out

There's no framework, no build step and no dependencies. It's plain ES modules.

```
index.html            static pages, dialogs, essay
css/app.css           tokens, themes and every component
js/config.js          the media (add one here) and the rules
js/model.js           pure domain logic: goals, piles, ledger, stats, backups
js/store.js           state plus actions; hands changed parts ("ops") to storage
js/persist/cloud.js   private per-person database (data/users/<id>/...) on claude.ai
js/persist/local.js   this-device storage and the instant-paint cache
js/importers/         one registry entry per service, plus CSV and ZIP readers
js/views/             holding screen, dialogs and ceremonies, lists, ledger
js/ui/ink.js          generative ensō, 一 stroke and hanko seals
js/ui/dom.js          escaping html`` templates and small helpers
```

### Extending it

- **New medium:** add one entry to `MEDIA` in `js/config.js`.
- **New import source:** add one entry to `SOURCES` in `js/importers/index.js`.
- **New storage backend:** implement `persist(ops, state)` and hand it to `store.use()`.

## Run it

```sh
python3 -m http.server 8080   # then open http://localhost:8080
npm test                      # node --test, no install needed
```

Outside claude.ai the app saves to the browser's local storage. Inside claude.ai, as an artifact, it saves to a private per-person database that only its owner can read.
