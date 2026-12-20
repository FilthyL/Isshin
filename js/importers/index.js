// Import registry. Each source recognises one export format and returns
// groups of raw entries ({title, year, creator}). A group with medium null
// lets the person say what the list is. To support a new service, add one
// entry to SOURCES.
import { parseCSV, toRecords, pick } from './csv.js';
import { readZipText } from './zip.js';
import { cleanText } from '../model.js';

const yearOf = (s) => (String(s ?? '').match(/\b(1[89]\d\d|20\d\d)\b/) || [])[1] || '';
const hasCols = (header, ...cols) => {
  const l = header.map((h) => h.toLowerCase());
  return cols.every((c) => l.includes(c.toLowerCase()));
};
const entry = (title, year, creator) => ({ title: cleanText(title), year: yearOf(year), creator: cleanText(creator, 120) });
const group = (medium, label, entries, selected = true) => ({ medium, label, selected, entries: entries.filter((e) => e.title) });

const SHELF_OPEN = /^(to-read|currently-reading|want to read|reading)$/i;
const MAL_OPEN = /^(plan to (watch|read)|watching|reading|on-hold)$/i;
const xmlText = (block, tag) => ((block.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`)) || [])[1] || '').trim();
function malEntries(text, kind) {
  const titleTag = kind === 'anime' ? 'series_title' : 'manga_title';
  return (text.match(new RegExp(`<${kind}>[\\s\\S]*?</${kind}>`, 'g')) || [])
    .filter((b) => MAL_OPEN.test(xmlText(b, 'my_status')))
    .map((b) => entry(xmlText(b, titleTag)));
}

export const SOURCES = [
  {
    id: 'myanimelist', name: 'MyAnimeList',
    test: (c) => /<myanimelist>/i.test(c.text.slice(0, 2000)),
    read: (c) => [group('anime', 'MyAnimeList: anime', malEntries(c.text, 'anime')), group('manga', 'MyAnimeList: manga', malEntries(c.text, 'manga'))],
  },
  {
    id: 'letterboxd-list', name: 'Letterboxd',
    test: (c) => /^letterboxd list export/i.test(c.rows?.[0]?.[0] || ''),
    read: (c) => [group('movie', `Letterboxd list${c.file ? ': ' + c.file : ''}`, c.records.map((r) => entry(pick(r, 'Name', 'Title'), pick(r, 'Year'))))],
  },
  {
    id: 'letterboxd', name: 'Letterboxd',
    test: (c) => c.header && hasCols(c.header, 'Name', 'Letterboxd URI'),
    read: (c) => [group('movie', `Letterboxd ${/watched|diary|ratings/i.test(c.file) ? c.file.replace(/\.csv$/i, '') : 'watchlist'}`, c.records.map((r) => entry(pick(r, 'Name'), pick(r, 'Year'))))],
  },
  {
    id: 'goodreads', name: 'Goodreads',
    test: (c) => c.header && hasCols(c.header, 'Title', 'Exclusive Shelf'),
    read: (c) => [group('book', 'Goodreads: want to read and reading', c.records
      .filter((r) => SHELF_OPEN.test(pick(r, 'Exclusive Shelf')))
      .map((r) => entry(pick(r, 'Title'), pick(r, 'Original Publication Year', 'Year Published'), pick(r, 'Author'))))],
  },
  {
    id: 'storygraph', name: 'StoryGraph',
    test: (c) => c.header && hasCols(c.header, 'Title', 'Read Status'),
    read: (c) => [group('book', 'StoryGraph: to read and reading', c.records
      .filter((r) => SHELF_OPEN.test(pick(r, 'Read Status')))
      .map((r) => entry(pick(r, 'Title'), '', pick(r, 'Authors', 'Author'))))],
  },
  {
    id: 'imdb', name: 'IMDb',
    test: (c) => c.header && hasCols(c.header, 'Const', 'Title Type'),
    read: (c) => {
      const series = [], movies = [];
      for (const r of c.records) {
        const t = pick(r, 'Title Type').toLowerCase().replace(/\s+/g, '');
        const e = entry(pick(r, 'Title', 'Original Title'), pick(r, 'Year', 'Release Date'), pick(r, 'Directors'));
        if (/series|miniseries/.test(t)) series.push(e);
        else if (!/episode|podcast|game/.test(t)) movies.push(e);
      }
      return [group('movie', 'IMDb list: movies', movies), group('series', 'IMDb list: series', series)];
    },
  },
  {
    id: 'steam', name: 'Steam',
    test: (c) => Array.isArray(c.json?.response?.games),
    read: (c) => [group('game', 'Steam library', c.json.response.games.map((g) => entry(g.name)))],
  },
  {
    id: 'steam-wishlist', name: 'Steam',
    test: (c) => c.json && !Array.isArray(c.json) && Object.keys(c.json).length > 0 && Object.entries(c.json).every(([k, v]) => /^\d+$/.test(k) && v && typeof v.name === 'string'),
    read: (c) => [group('game', 'Steam wishlist', Object.values(c.json).map((g) => entry(g.name)))],
  },
  {
    id: 'trakt', name: 'Trakt',
    test: (c) => Array.isArray(c.json) && c.json.some((x) => x && (x.show || x.movie)),
    read: (c) => [
      group('movie', 'Trakt: movies', c.json.filter((x) => x?.movie).map((x) => entry(x.movie.title, x.movie.year))),
      group('series', 'Trakt: shows', c.json.filter((x) => x?.show).map((x) => entry(x.show.title, x.show.year))),
    ],
  },
  {
    id: 'json-list', name: 'a list',
    test: (c) => Array.isArray(c.json),
    read: (c) => [group(null, 'Titles from the file', c.json.map((x) => (typeof x === 'string' ? entry(x) : entry(x?.title ?? x?.name, x?.year, x?.author ?? x?.creator))))],
  },
  {
    id: 'csv', name: 'a spreadsheet',
    test: (c) => c.header?.length > 0,
    read: (c) => [group(null, 'Titles from the spreadsheet', c.records.map((r) => entry(
      pick(r, 'Title', 'Name', 'Original Title', 'Game', 'Game Name', 'Series', 'Show', 'Book', 'Movie', 'Film'),
      pick(r, 'Year', 'Release Year', 'Year Published', 'Release Date'),
      pick(r, 'Author', 'Authors', 'Creator', 'Director', 'Directors', 'Developer', 'Studio'))))],
  },
];

// Turn pasted text into titles: one per line, minus list bullets, numbering
// and the playtime or rating noise that copying from a library page brings.
export function linesToTitles(text) {
  return String(text ?? '').split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•·▸>]|\d+[.)\]:])\s+/, '')
      .replace(/\s+[-–—|·•]\s*\d+(?:[.,]\d+)?\s*(?:hrs?|hours?|h)\b.*$/i, '')
      .replace(/\s+\d+(?:[.,]\d+)?\s*hrs? on record.*$/i, '')
      .trim())
    .filter((l) => l && l.length <= 200 && !/^(last played|total played|hours? played|hrs on record|achievements|recent activity|play|install|store page)\b/i.test(l));
}

function context(name, text, extra = {}) {
  const c = { file: name, text, ...extra };
  const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  if (ext === 'json' || /^\s*[[{]/.test(text)) {
    try { c.json = JSON.parse(text); } catch { /* not JSON after all */ }
  }
  if (!c.json && !/^\s*</.test(text) && (ext === 'csv' || ext === 'tsv' || (!ext && /,|\t/.test(text.split('\n')[0] || '')))) {
    c.rows = parseCSV(text, ext === 'tsv' ? '\t' : ',');
    Object.assign(c, toRecords(c.rows));
  }
  return c;
}

function fromContext(c) {
  const src = SOURCES.find((s) => s.test(c));
  if (src) return { source: src.name, groups: src.read(c).filter((g) => g.entries.length) };
  const titles = linesToTitles(c.text);
  return { source: 'a list', groups: titles.length ? [group(null, 'Titles, one per line', titles.map((t) => entry(t)))] : [] };
}

// Read pasted text.
export function readText(text) {
  return fromContext(context('', String(text ?? '')));
}

// Read a dropped or chosen file: ZIP (Letterboxd export), CSV, TSV, JSON or text.
export async function readFile(file) {
  const name = file.name || 'file';
  const buf = await file.arrayBuffer();
  let head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (head[0] === 0x1f && head[1] === 0x8b) { // gzip (MyAnimeList exports)
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return fromContext(context(name.replace(/\.gz$/i, ''), await new Response(stream).text()));
  }
  if (head[0] === 0x50 && head[1] === 0x4b) {
    const files = await readZipText(buf, (n) => /\.csv$/i.test(n) && !/(^|\/)__MACOSX\//.test(n));
    const groups = [];
    let source = 'a ZIP file';
    for (const f of files) {
      const base = f.name.split('/').pop();
      const isList = /(^|\/)lists\//i.test(f.name);
      const c = context(base, f.text);
      const src = SOURCES.find((s) => s.test(c));
      // Only known formats inside archives; from Letterboxd only the
      // watchlist and your own lists (not diary, ratings or watched).
      if (!src || src.id === 'csv' || src.id === 'json-list') continue;
      if (src.id.startsWith('letterboxd') && !isList && !/^watchlist\.csv$/i.test(base)) continue;
      source = src.name;
      for (const g of src.read(c)) {
        if (!g.entries.length) continue;
        groups.push({ ...g, label: isList ? `Letterboxd list: ${base.replace(/\.csv$/i, '').replace(/[-_]+/g, ' ')}` : g.label, selected: !isList });
      }
    }
    return { source, groups };
  }
  return fromContext(context(name, new TextDecoder().decode(buf)));
}
