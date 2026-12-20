// Covers and posters, looked up online as you type. Every source is free and
// needs no account or key:
//   games, movies  Wikipedia (page images)
//   series         TVMaze
//   books          Open Library
//   anime, manga   MyAnimeList, through Jikan
// Anything that fails just means no cover; the app works the same without.
import { normTitle } from './model.js';

const cache = new Map();
const https = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : '');
const yearOf = (s) => (String(s ?? '').match(/\b(1[89]\d\d|20\d\d)\b/) || [])[1] || '';

async function getJSON(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function wikipedia(hint, keep) {
  return async (q, signal) => {
    const url = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
      action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${q} ${hint}`, gsrlimit: '12',
      prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '500', pilicense: 'any',
    });
    const j = await getJSON(url, signal);
    return Object.values(j.query?.pages || {})
      .sort((a, b) => a.index - b.index)
      .filter((p) => keep.test(p.description || ''))
      .map((p) => ({
        title: p.title.replace(/\s*\([^)]*\)$/, ''),
        year: yearOf(p.description),
        creator: ((p.description || '').match(/\bby (.+)$/) || [])[1] || '',
        cover: https(p.thumbnail?.source),
      }));
  };
}

const jikan = (kind) => async (q, signal) => {
  const j = await getJSON(`https://api.jikan.moe/v4/${kind}?` + new URLSearchParams({ q, limit: '10', sfw: 'true' }), signal);
  return (j.data || []).map((a) => ({
    title: a.title_english || a.title,
    year: String(a.year || a.published?.prop?.from?.year || a.aired?.prop?.from?.year || ''),
    creator: (a.studios || a.authors || []).map((x) => x.name).slice(0, 2).join(', '),
    cover: https(a.images?.webp?.large_image_url || a.images?.jpg?.large_image_url),
  }));
};

const PROVIDERS = {
  game: wikipedia('video game', /\bgame\b/i),
  movie: wikipedia('film', /\bfilm\b/i),
  series: async (q, signal) => (await getJSON(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, signal)).map(({ show: s }) => ({
    title: s.name, year: yearOf(s.premiered), creator: s.network?.name || s.webChannel?.name || '', cover: https(s.image?.original || s.image?.medium),
  })),
  book: async (q, signal) => (await getJSON('https://openlibrary.org/search.json?' + new URLSearchParams({ q, limit: '10', fields: 'title,author_name,first_publish_year,cover_i' }), signal)).docs.map((d) => ({
    title: d.title, year: String(d.first_publish_year || ''), creator: (d.author_name || [])[0] || '', cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '',
  })),
  anime: jikan('anime'),
  manga: jikan('manga'),
};

// Up to 8 results with covers for a typed query.
export async function searchOnline(medium, query, signal) {
  const q = query.trim();
  if (q.length < 2 || !PROVIDERS[medium]) return [];
  const key = medium + '|' + normTitle(q);
  if (!cache.has(key)) cache.set(key, PROVIDERS[medium](q, signal).then((r) => r.filter((x) => x.title).slice(0, 8)).catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key);
}

// The best cover for a title we already know.
export async function findCover(medium, title, year) {
  try {
    const results = await searchOnline(medium, title);
    const n = normTitle(title);
    const good = results.filter((r) => r.cover);
    const best = good.find((r) => normTitle(r.title) === n && (!year || !r.year || String(r.year) === String(year)))
      || good.find((r) => normTitle(r.title) === n) || good.find((r) => normTitle(r.title).startsWith(n)) || null;
    return best ? best.cover : '';
  } catch {
    return '';
  }
}
