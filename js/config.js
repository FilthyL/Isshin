// Everything the app needs to know about what it tracks.
// Adding a medium (say, "album" or "podcast") is one entry here.

export const MEDIA = [
  { id: 'game', label: 'Game', plural: 'games', a: 'a game', doing: 'Playing' },
  { id: 'series', label: 'Series', plural: 'series', a: 'a series', doing: 'Watching' },
  { id: 'movie', label: 'Movie', plural: 'movies', a: 'a movie', doing: 'Watching' },
  { id: 'book', label: 'Book', plural: 'books', a: 'a book', doing: 'Reading' },
];

export const MEDIA_BY_ID = Object.fromEntries(MEDIA.map((m) => [m.id, m]));

export const RULES = {
  minReason: 20, // characters needed to let something go
  stripDays: 14, // how many recent days the "showed up" strip shows
  heatDays: 40, // days of holding until a card's glow is at full strength
};

export const SCHEMA = 1;
export const CACHE_KEY = 'one-thing-at-a-time:v1';
