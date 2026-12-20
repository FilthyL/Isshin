// Everything the app needs to know about what it tracks.
// Adding a medium (say, "album" or "podcast") is one entry here.

export const MEDIA = [
  { id: 'game', label: 'Game', plural: 'games', a: 'a game', doing: 'Playing', jp: 'ゲーム' },
  { id: 'series', label: 'Series', plural: 'series', a: 'a series', doing: 'Watching', jp: 'シリーズ' },
  { id: 'movie', label: 'Movie', plural: 'movies', a: 'a movie', doing: 'Watching', jp: '映画' },
  { id: 'book', label: 'Book', plural: 'books', a: 'a book', doing: 'Reading', jp: '本' },
  { id: 'anime', label: 'Anime', plural: 'anime', a: 'an anime', doing: 'Watching', jp: 'アニメ' },
  { id: 'manga', label: 'Manga', plural: 'manga', a: 'a manga', doing: 'Reading', jp: '漫画' },
];

export const MEDIA_BY_ID = Object.fromEntries(MEDIA.map((m) => [m.id, m]));

export const RULES = {
  minReason: 20, // characters needed to let something go
  stripDays: 14, // how many recent days the "showed up" strip shows
  closeDays: 40, // days of holding until the ensō is nearly closed (only finishing closes it)
};

export const SCHEMA = 1;
export const CACHE_KEY = 'one-thing-at-a-time:v1';
