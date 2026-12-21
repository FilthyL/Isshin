import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { createStore } from '../js/store.js';

const item = (title, extra = {}) => m.makeItem({ medium: 'game', title, ...extra });
const memory = () => { const log = []; return { log, persist: (ops) => { log.push(ops); return Promise.resolve(); } }; };

test('days held counts the first day as day 1 and survives month ends', () => {
  const g = { startedOn: '2026-11-30' };
  assert.equal(m.daysHeld(g, '2026-11-30'), 1);
  assert.equal(m.daysHeld(g, '2026-12-01'), 2);
  assert.equal(m.daysHeld({ startedOn: '2026-03-28' }, '2026-04-02'), 6); // across a daylight-saving change
});

test('lastDays ends today and has the right length', () => {
  const d = m.lastDays(14, '2026-12-20');
  assert.equal(d.length, 14);
  assert.equal(d[13], '2026-12-20');
  assert.equal(d[0], '2026-12-07');
});

test('makeItem cleans titles and rejects junk', () => {
  assert.equal(m.makeItem({ medium: 'game', title: '   ' }), null);
  assert.equal(m.makeItem({ medium: 'nope', title: 'X' }), null);
  const it = m.makeItem({ medium: 'movie', title: '  Perfect   Days ', year: '2023', creator: 'Wim Wenders' });
  assert.deepEqual(it, { medium: 'movie', title: 'Perfect Days', key: 'movie:perfect days:2023', year: 2023, creator: 'Wim Wenders' });
});

test('mergePile skips duplicates but keeps remakes with different years', () => {
  const a = [m.makeItem({ medium: 'movie', title: 'Dune', year: 1984 })];
  const r = m.mergePile(a, [m.makeItem({ medium: 'movie', title: 'DUNE', year: 1984 }), m.makeItem({ medium: 'movie', title: 'Dune', year: 2021 }), m.makeItem({ medium: 'movie', title: 'dune' })]);
  assert.equal(r.added, 1);
  assert.equal(r.skipped, 2);
  assert.equal(r.pile.length, 2);
});

test('searchPile shows nothing for an empty query and ranks exact matches first', () => {
  const pile = ['Dark Souls III', 'Dark Souls', 'Darkest Dungeon', 'Hollow Knight'].map((t) => item(t));
  assert.deepEqual(m.searchPile(pile, ''), []);
  assert.equal(m.searchPile(pile, 'dark souls')[0].title, 'Dark Souls');
  assert.deepEqual(m.searchPile(pile, 'knight').map((i) => i.title), ['Hollow Knight']);
});

test('letting go needs at least 20 real characters', () => {
  const g = m.startGoal(item('Elden Ring'), new Date(2026, 11, 1));
  assert.throws(() => m.endGoal(g, 'let-go', { reason: 'not feeling it' }));
  assert.throws(() => m.endGoal(g, 'let-go', { reason: '                         ' }));
  assert.equal(m.reasonLength('  two   spaces  '), 10);
  const e = m.endGoal(g, 'let-go', { reason: 'The combat stopped being fun for me', now: new Date(2026, 11, 10) });
  assert.equal(e.outcome, 'let-go');
  assert.equal(e.days, 10);
});

test('store: one thing per medium, finish and let go round trip', async () => {
  const mem = memory();
  const s = createStore(m.emptyState(), mem);
  await s.addToPile('game', [item('Elden Ring'), item('Hollow Knight')]);
  await s.hold({ ...s.state.pile.game[0], fromPile: true });
  assert.equal(s.state.slots.game.title, 'Elden Ring');
  assert.equal(s.state.pile.game.length, 1, 'held item leaves the pile');
  assert.throws(() => s.hold(item('Hollow Knight')), /already have a game going/);

  await s.checkin('game');
  assert.equal(s.state.slots.game.checkins.length, 1);
  await s.checkin('game');
  assert.equal(s.state.slots.game.checkins.length, 0, 'check-in toggles');

  await assert.rejects(async () => s.letGo('game', 'meh'), /20 characters/);
  const e = await s.letGo('game', 'I want to come back with more patience');
  assert.equal(e.outcome, 'let-go');
  assert.equal(s.state.slots.game, undefined);
  assert.equal(s.state.pile.game.length, 2, 'a let-go thing returns to the pile');

  await s.hold(item('Celeste'));
  const f = await s.finish('game', 'Made me cry on the summit');
  assert.equal(f.outcome, 'finished');
  assert.equal(s.state.log.length, 2);
  assert.equal(s.state.log[0].title, 'Celeste');
  assert.ok(mem.log.every((ops) => ops.length > 0));
});

test('stats count outcomes and the longest hold', () => {
  const log = [
    { outcome: 'finished', days: 12 }, { outcome: 'finished', days: 3 }, { outcome: 'let-go', days: 30 },
  ];
  const s = m.stats(log, {}, '2026-12-20');
  assert.equal(s.finished, 2);
  assert.equal(s.letGo, 1);
  assert.equal(s.longest, 12);
  assert.equal(Math.round(s.finishRate * 100), 67);
});

test('backups round trip and refuse foreign data', () => {
  const st = m.emptyState();
  st.pile.book.push(m.makeItem({ medium: 'book', title: 'Piranesi', creator: 'Susanna Clarke' }));
  st.slots.movie = m.startGoal(m.makeItem({ medium: 'movie', title: 'Stalker', year: 1979 }));
  const back = m.fromBackup(JSON.stringify(m.toBackup(st)));
  assert.equal(back.pile.book[0].title, 'Piranesi');
  assert.equal(back.slots.movie.title, 'Stalker');
  assert.throws(() => m.fromBackup('{"hello":1}'), /not an Isshin/);
});

test('normalize repairs partial state', () => {
  const s = m.normalize({ slots: { game: { title: 'X', startedOn: '2026-12-01' } }, log: [{ id: 'a', title: 'B', endedAt: '1' }, { id: 'c', title: 'D', endedAt: '2' }] });
  assert.deepEqual(s.slots.game.checkins, []);
  assert.deepEqual(Object.keys(s.pile), ['game', 'series', 'movie', 'book', 'anime', 'manga']);
  assert.equal(s.log[0].id, 'c', 'newest first');
});

test('progress keeps only the fields a medium tracks, as whole numbers', () => {
  assert.deepEqual(m.cleanProgress('series', { season: '2', episode: 5.7, chapter: 9 }), { season: 2, episode: 5 });
  assert.deepEqual(m.cleanProgress('manga', { chapter: 112 }), { chapter: 112 });
  assert.deepEqual(m.cleanProgress('game', { episode: 3 }), {});
  assert.deepEqual(m.cleanProgress('anime', { episode: -1 }), {});
  assert.equal(m.progressText('series', { season: 2, episode: 5 }), 'Season 2 · Episode 5');
  assert.equal(m.progressText('series', { season: 2, episode: 5 }, true), 'S2 E5');
});

test('store: updating progress can mark today, and the ledger keeps where you stopped', async () => {
  const s = createStore(m.emptyState(), memory());
  await s.hold(m.makeItem({ medium: 'series', title: 'Severance' }));
  await s.updateProgress('series', { season: 1, episode: 3 });
  assert.equal(s.state.slots.series.checkins.length, 0);
  await s.updateProgress('series', { season: 1, episode: 4 }, true);
  assert.equal(s.state.slots.series.checkins.length, 1);
  await s.updateProgress('series', { season: 1, episode: 5 }, true);
  assert.equal(s.state.slots.series.checkins.length, 1, 'marking twice in a day does not unmark');
  const e = await s.letGo('series', 'Season two lost me completely, honestly');
  assert.deepEqual(e.progress, { season: 1, episode: 5 });
});

test('activity collects starts, showed-up days and endings for a month', () => {
  const s = m.emptyState();
  s.slots.game = { ...m.startGoal(m.makeItem({ medium: 'game', title: 'Sekiro' }), new Date(2026, 11, 3)), checkins: ['2026-12-04', '2026-12-05', '2026-11-30'] };
  s.log = [{ id: 'l1', outcome: 'finished', medium: 'book', title: 'Piranesi', startedOn: '2026-11-20', endedOn: '2026-12-02', checkins: ['2026-12-01'] }];
  const a = m.activity(s, '2026-12');
  assert.deepEqual(Object.keys(a.days).sort(), ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  const sek = a.perItem.find((x) => x.title === 'Sekiro');
  assert.equal(sek.marks, 2);
  assert.equal(sek.touched, 3);
  assert.equal(a.perItem.find((x) => x.title === 'Piranesi').last, '2026-12-02');
});

test('activity filters by medium, spans a year, and never looks ahead for "last"', () => {
  const s = m.emptyState();
  s.slots.game = { ...m.startGoal(m.makeItem({ medium: 'game', title: 'Sekiro' }), new Date(2026, 11, 3)), checkins: ['2026-12-04'] };
  s.log = [{ id: 'l1', outcome: 'finished', medium: 'book', title: 'Piranesi', startedOn: '2026-03-20', endedOn: '2026-04-02', checkins: ['2026-03-21'] }];
  assert.deepEqual(Object.keys(m.activity(s, '2026').days).sort(), ['2026-03-20', '2026-03-21', '2026-04-02', '2026-12-03', '2026-12-04']);
  assert.deepEqual(Object.keys(m.activity(s, '2026', 'book').days).sort(), ['2026-03-20', '2026-03-21', '2026-04-02']);
  const june = m.activity(s, '2026-06');
  assert.equal(june.perItem.find((x) => x.title === 'Piranesi').last, '2026-04-02');
  assert.equal(june.perItem.find((x) => x.title === 'Sekiro').last, null);
  assert.equal(m.firstActive(s), '2026-03-20');
  assert.equal(m.firstActive(m.emptyState()), null);
});

test('dayItems reads one line per title', () => {
  const ev = [
    { id: 'a', medium: 'movie', title: 'Perfect Days', kind: 'showed-up' },
    { id: 'a', medium: 'movie', title: 'Perfect Days', kind: 'started' },
    { id: 'a', medium: 'movie', title: 'Perfect Days', kind: 'finished' },
    { id: 'b', medium: 'game', title: 'Sekiro', kind: 'showed-up' },
  ];
  assert.deepEqual(m.dayItems(ev).map((p) => [p.title, p.kinds]), [['Perfect Days', ['started', 'finished']], ['Sekiro', ['showed-up']]]);
});
