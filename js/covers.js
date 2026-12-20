// Covers and posters, looked up online as you type. Every source is free and
// needs no account or key:
//   games, movies  Wikipedia (page images)
//   series         TVMaze
//   books          Open Library
//   anime, manga   AniList, with MyAnimeList (through Jikan) as a fallback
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

// Two Wikipedia lookups merged: a title-prefix search (what makes type-ahead
// feel right: "elden r" → Elden Ring) and a full-text search limited to pages
// with the right infobox (catches words mid-title: "zelda breath").
function wikipedia(template, keep, skip = /\b(series|franchise|board game|character)\b/i) {
  const base = { action: 'query', format: 'json', origin: '*', prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '500', pilicense: 'any' };
  const toItem = (p) => ({
    title: p.title.replace(/\s*\([^)]*\)$/, ''),
    year: yearOf(p.description),
    creator: ((p.description || '').match(/\bby (.+)$/) || [])[1] || '',
    cover: https(p.thumbnail?.source),
  });
  const pages = (j) => Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index);
  const words = (q) => q.trim().split(/\s+/).map((w) => w.replace(/["*]/g, '')).filter(Boolean).map((w) => w + '*').join(' ');
  return async (q, signal) => {
    const [a, b] = await Promise.allSettled([
      getJSON('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ ...base, generator: 'prefixsearch', gpssearch: q, gpslimit: '40' }), signal),
      getJSON('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ ...base, generator: 'search', gsrsearch: `${words(q)} hastemplate:"${template}"`, gsrlimit: '10' }), signal),
    ]);
    if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
    const prefix = a.value || {}, full = b.value || {};
    const seen = new Set(), out = [];
    for (const p of [...pages(prefix).filter((p) => keep.test(p.description || '')), ...pages(full)]) {
      if (seen.has(p.pageid) || skip.test(p.description || '')) continue;
      seen.add(p.pageid);
      out.push(toItem(p));
    }
    return out;
  };
}

const jikan = (kind) => async (q, signal) => {
  const j = await getJSON(`https://api.jikan.moe/v4/${kind}?` + new URLSearchParams({ q, limit: '10', sfw: 'true' }), signal);
  return (j.data || []).map((a) => ({
    title: a.title_english || a.title,
    year: String(a.year || a.published?.prop?.from?.year || a.aired?.prop?.from?.year || ''),
    creator: (a.studios || a.authors || []).map((x) => x.name).slice(0, 2).join(', '),
    cover: https(a.images?.webp?.large_image_url || a.images?.jpg?.large_image_url),
    total: (kind === 'anime' ? a.episodes : a.chapters) || undefined,
  }));
};

const ANILIST_Q = 'query($q:String,$t:MediaType){Page(perPage:10){media(search:$q,type:$t,isAdult:false,sort:SEARCH_MATCH){title{english romaji} startDate{year} coverImage{large} episodes chapters studios(isMain:true){nodes{name}} staff(perPage:1){nodes{name{full}}}}}}';
const anilist = (type) => async (q, signal) => {
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_Q, variables: { q, t: type } }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return (j.data?.Page?.media || []).map((a) => ({
    title: a.title?.english || a.title?.romaji || '',
    year: String(a.startDate?.year || ''),
    creator: type === 'ANIME' ? a.studios?.nodes?.[0]?.name || '' : a.staff?.nodes?.[0]?.name?.full || '',
    cover: https(a.coverImage?.large),
    total: (type === 'ANIME' ? a.episodes : a.chapters) || undefined,
  }));
};
// All sources at once, results joined; fails only if every source fails.
const merge = (...sources) => async (q, signal) => {
  const got = await Promise.allSettled(sources.map((src) => src(q, signal)));
  if (got.every((g) => g.status === 'rejected')) throw got[0].reason;
  const seen = new Set();
  return got.flatMap((g) => g.value || []).filter((r) => { const k = normTitle(r.title) + '|' + (r.year || ''); if (seen.has(k)) return false; seen.add(k); return true; });
};
const tvmaze = async (q, signal) => (await getJSON(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, signal)).map(({ show: s }) => ({
  title: s.name, year: yearOf(s.premiered), creator: s.network?.name || s.webChannel?.name || '', cover: https(s.image?.original || s.image?.medium),
}));

// First source with results wins; a failing one hands over to the next.
const firstOf = (...sources) => async (q, signal) => {
  let lastError = null;
  for (const src of sources) {
    try { const r = await src(q, signal); if (r.length) return r; } catch (e) { if (e.name === 'AbortError') throw e; lastError = e; }
  }
  if (lastError) throw lastError;
  return [];
};

const PROVIDERS = {
  game: wikipedia('Infobox video game', /\bgame\b/i),
  movie: wikipedia('Infobox film', /\bfilm\b/i),
  series: merge(wikipedia('Infobox television', /\b(television|TV|web|streaming|drama|comedy|anime)\b.*\bseries\b|miniseries|sitcom/i, /\b(franchise|character|episode|season|film|game)\b/i), tvmaze),
  book: async (q, signal) => (await getJSON('https://openlibrary.org/search.json?' + new URLSearchParams({ q: q.trim().replace(/[*"]/g, '') + '*', limit: '10', fields: 'title,author_name,first_publish_year,cover_i' }), signal)).docs.map((d) => ({
    title: d.title, year: String(d.first_publish_year || ''), creator: (d.author_name || [])[0] || '', cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '',
  })),
  anime: firstOf(anilist('ANIME'), jikan('anime')),
  manga: firstOf(anilist('MANGA'), jikan('manga')),
};

// Up to 8 results with covers for a typed query.
export async function searchOnline(medium, query, signal) {
  const q = query.trim();
  if (q.length < 2 || !PROVIDERS[medium]) return [];
  const key = medium + '|' + normTitle(q);
  // Titles that start with what was typed come first, then any word that does.
  const n = normTitle(q), first = n.split(' ')[0];
  const rank = (r) => { const t = normTitle(r.title); return t.startsWith(n) ? 0 : t.split(' ').some((w) => w.startsWith(first)) ? 1 : 2; };
  if (!cache.has(key)) cache.set(key, PROVIDERS[medium](q, signal)
    .then((r) => r.filter((x) => x.title).map((r, i) => [rank(r), i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]).slice(0, 8))
    .catch((e) => { cache.delete(key); throw e; }));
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
