// App state plus the actions that change it. Every action computes the
// next state with the pure model, shows it at once, then hands a short
// list of changed parts ("ops") to whichever storage is active.
import { MEDIA_BY_ID } from './config.js';
import * as m from './model.js';

export function createStore(initial, adapter) {
  let state = m.normalize(initial);
  let storage = adapter;
  const subs = new Set();
  const emit = () => subs.forEach((f) => f(state));
  const commit = (next, ops) => {
    state = next;
    emit();
    return storage.persist(ops, state);
  };
  const slotOf = (medium) => {
    const g = state.slots[medium];
    if (!g) throw new Error(`No ${MEDIA_BY_ID[medium].label.toLowerCase()} is going right now.`);
    return g;
  };

  return {
    get state() { return state; },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    use(next) { storage = next; },
    replace(next) { state = m.normalize(next); emit(); },

    // Commit to one thing. Only possible when nothing of that medium is held.
    hold(item) {
      if (state.slots[item.medium]) throw new Error(`You already have ${MEDIA_BY_ID[item.medium].a} going. Finish it or let it go first.`);
      const goal = m.startGoal(item);
      const pile = goal.fromPile ? m.withoutKey(state.pile[item.medium], item.key) : state.pile[item.medium];
      return commit({ ...state, slots: { ...state.slots, [item.medium]: goal }, pile: { ...state.pile, [item.medium]: pile } },
        [{ t: 'slot', medium: item.medium }, ...(goal.fromPile ? [{ t: 'pile', medium: item.medium }] : [])]);
    },

    // Remember a cover found online for the thing being held.
    setCover(medium, cover) {
      const g = slotOf(medium);
      if (!cover || g.cover === cover || !cover.startsWith('https://')) return Promise.resolve();
      return commit({ ...state, slots: { ...state.slots, [medium]: { ...g, cover } } }, [{ t: 'slot', medium }]);
    },

    // Where you are now (season, episode, chapter); marking today at the same time is optional.
    updateProgress(medium, progress, markToday = false) {
      let g = m.setProgress(slotOf(medium), progress);
      if (markToday && !g.checkins.includes(m.dayKey())) g = m.toggleCheckin(g);
      return commit({ ...state, slots: { ...state.slots, [medium]: g } }, [{ t: 'slot', medium }]);
    },

    // Add a cover to a ledger entry that was closed without one.
    setEntryCover(id, cover) {
      const entry = state.log.find((e) => e.id === id);
      if (!entry || entry.cover || !cover || !cover.startsWith('https://')) return Promise.resolve();
      const next = { ...entry, cover };
      return commit({ ...state, log: state.log.map((e) => (e.id === id ? next : e)) }, [{ t: 'log', entry: next }]);
    },

    checkin(medium) {
      const g = m.toggleCheckin(slotOf(medium));
      return commit({ ...state, slots: { ...state.slots, [medium]: g } }, [{ t: 'slot', medium }]);
    },

    finish(medium, note) {
      const entry = m.endGoal(slotOf(medium), 'finished', { note });
      const slots = { ...state.slots };
      delete slots[medium];
      return commit({ ...state, slots, log: [entry, ...state.log] }, [{ t: 'log', entry }, { t: 'slot', medium }]).then(() => entry);
    },

    // Let go, with a reason. A thing that came from the pile goes back to it.
    letGo(medium, reason) {
      const g = slotOf(medium);
      const entry = m.endGoal(g, 'let-go', { reason });
      const slots = { ...state.slots };
      delete slots[medium];
      const back = g.fromPile ? m.mergePile(state.pile[medium], [m.goalToItem(g)]).pile : state.pile[medium];
      const ops = [{ t: 'log', entry }, { t: 'slot', medium }];
      if (g.fromPile) ops.push({ t: 'pile', medium });
      return commit({ ...state, slots, log: [entry, ...state.log], pile: { ...state.pile, [medium]: back } }, ops).then(() => entry);
    },

    addToPile(medium, items) {
      const r = m.mergePile(state.pile[medium], items);
      if (!r.added) return Promise.resolve(r);
      return commit({ ...state, pile: { ...state.pile, [medium]: r.pile } }, [{ t: 'pile', medium }]).then(() => r);
    },

    removeFromPile(medium, key) {
      return commit({ ...state, pile: { ...state.pile, [medium]: m.withoutKey(state.pile[medium], key) } }, [{ t: 'pile', medium }]);
    },

    restore(next) {
      return commit(m.normalize(next), [{ t: 'all' }]);
    },
  };
}
