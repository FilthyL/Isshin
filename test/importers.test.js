import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCSV, toRecords } from '../js/importers/csv.js';
import { readText, readFile, linesToTitles } from '../js/importers/index.js';

const fileOf = (name, content) => ({ name, arrayBuffer: async () => (typeof content === 'string' ? new TextEncoder().encode(content).buffer : content) });

test('CSV parser handles quotes, commas, newlines and BOM', () => {
  const rows = parseCSV('\uFEFFName,Note\r\n"Crouching Tiger, Hidden Dragon","He said ""hi""\nthen left"\r\n');
  assert.deepEqual(rows, [['Name', 'Note'], ['Crouching Tiger, Hidden Dragon', 'He said "hi"\nthen left']]);
});

test('toRecords skips a preamble above the real header', () => {
  const rows = parseCSV('Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2024-03-01,My list,,u,\n\nPosition,Name,Year,URL,Description\n1,Stalker,1979,u,\n');
  const { records } = toRecords(rows);
  assert.equal(records.length, 1);
  assert.equal(records[0].Name, 'Stalker');
});

test('Letterboxd export ZIP: watchlist selected, lists offered, diary and profile ignored', async () => {
  const buf = readFileSync(new URL('./fixtures/letterboxd.zip', import.meta.url));
  const r = await readFile(fileOf('letterboxd-me-2026.zip', buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
  assert.equal(r.source, 'Letterboxd');
  const watch = r.groups.find((g) => /watchlist/i.test(g.label));
  assert.ok(watch && watch.selected && watch.medium === 'movie');
  assert.deepEqual(watch.entries.map((e) => e.title), ['Perfect Days', 'Crouching Tiger, Hidden Dragon']);
  const list = r.groups.find((g) => /slow cinema/i.test(g.label));
  assert.ok(list && !list.selected);
  assert.equal(list.entries.length, 2);
  assert.ok(!r.groups.some((g) => g.entries.some((e) => e.title === 'Heat')), 'watched.csv is not imported');
});

test('Goodreads keeps only want-to-read and currently-reading', async () => {
  const csv = 'Book Id,Title,Author,Original Publication Year,Exclusive Shelf\n1,Piranesi,Susanna Clarke,2020,to-read\n2,Dune,Frank Herbert,1965,read\n3,The Dispossessed,Ursula K. Le Guin,1974,currently-reading\n';
  const r = await readFile(fileOf('goodreads_library_export.csv', csv));
  assert.equal(r.source, 'Goodreads');
  assert.equal(r.groups[0].medium, 'book');
  assert.deepEqual(r.groups[0].entries.map((e) => e.title), ['Piranesi', 'The Dispossessed']);
  assert.equal(r.groups[0].entries[0].creator, 'Susanna Clarke');
  assert.equal(r.groups[0].entries[0].year, '2020');
});

test('IMDb splits films and series', async () => {
  const csv = 'Position,Const,Created,Modified,Description,Title,Title Type,Year,Directors\n1,tt1,,,,Severance,TV Series,2022,\n2,tt2,,,,Past Lives,Movie,2023,Celine Song\n3,tt3,,,,Some Episode,TV Episode,2020,\n';
  const r = await readFile(fileOf('WATCHLIST.csv', csv));
  assert.equal(r.source, 'IMDb');
  const by = Object.fromEntries(r.groups.map((g) => [g.medium, g.entries.map((e) => e.title)]));
  assert.deepEqual(by, { movie: ['Past Lives'], series: ['Severance'] });
});

test('Steam owned-games JSON', async () => {
  const json = JSON.stringify({ response: { game_count: 2, games: [{ appid: 1, name: 'Sekiro: Shadows Die Twice' }, { appid: 2, name: 'Hades' }] } });
  const r = await readFile(fileOf('owned.json', json));
  assert.equal(r.source, 'Steam');
  assert.equal(r.groups[0].medium, 'game');
  assert.equal(r.groups[0].entries.length, 2);
});

test('Trakt-style JSON splits shows and movies', async () => {
  const json = JSON.stringify([{ type: 'show', show: { title: 'Shogun', year: 2024 } }, { type: 'movie', movie: { title: 'Arrival', year: 2016 } }]);
  const r = await readFile(fileOf('watchlist.json', json));
  assert.equal(r.groups.find((g) => g.medium === 'series').entries[0].title, 'Shogun');
  assert.equal(r.groups.find((g) => g.medium === 'movie').entries[0].year, '2016');
});

test('pasted lines lose bullets, numbering and playtime noise', () => {
  assert.deepEqual(linesToTitles('1. Elden Ring\n- Hollow Knight — 32.5 hrs\n• Outer Wilds\nLast played 3 days ago\n\nCeleste 12 hrs on record'), ['Elden Ring', 'Hollow Knight', 'Outer Wilds', 'Celeste']);
  const r = readText('Disco Elysium\nPentiment');
  assert.equal(r.groups[0].medium, null);
  assert.equal(r.groups[0].entries.length, 2);
});

test('generic CSV with a Title column', async () => {
  const r = await readFile(fileOf('books.csv', 'title,author\nThe Left Hand of Darkness,Le Guin\n'));
  assert.equal(r.groups[0].medium, null);
  assert.equal(r.groups[0].entries[0].creator, 'Le Guin');
});

test('MyAnimeList XML, plain and gzipped, keeps planned and in-progress titles', async () => {
  const { gzipSync } = await import('node:zlib');
  const xml = '<?xml version="1.0"?><myanimelist><anime><series_title><![CDATA[Frieren]]></series_title><my_status>Plan to Watch</my_status></anime><anime><series_title><![CDATA[Naruto]]></series_title><my_status>Completed</my_status></anime><manga><manga_title><![CDATA[Vagabond]]></manga_title><my_status>Reading</my_status></manga></myanimelist>';
  for (const buf of [new TextEncoder().encode(xml).buffer, (() => { const z = gzipSync(xml); return z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength); })()]) {
    const r = await readFile(fileOf('animelist.xml.gz', buf));
    assert.equal(r.source, 'MyAnimeList');
    const by = Object.fromEntries(r.groups.map((g) => [g.medium, g.entries.map((e) => e.title)]));
    assert.deepEqual(by, { anime: ['Frieren'], manga: ['Vagabond'] });
  }
});
