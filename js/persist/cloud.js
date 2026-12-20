// Account storage through the artifact platform's private per-person
// database (data/users/<id>/...). Nobody else, the page's owner included,
// can read it. Layout:
//   data/users/<id>/slot-<medium>        the one thing held, per medium
//   data/users/<id>/lists/log/<entryId>  one document per finished or let-go thing
//   data/users/<id>/lists/pile/<m>-<n>   the pile, in chunks of CHUNK items
import { MEDIA } from '../config.js';
import { emptyState, normalize, plain } from '../model.js';

const CHUNK = 300;

export async function connectCloud({ onData, onError, timeoutMs = 12000 }) {
  const api = globalThis.claude;
  if (!api || typeof api.use !== 'function') return null;
  const timer = new Promise((r) => setTimeout(() => r(null), timeoutMs));
  const caps = await Promise.race([Promise.all([api.use('db'), api.use('user')]), timer]).catch(() => null);
  if (!caps) return null;
  const [db, user] = caps;
  if (!db || !user) return null;
  const uid = await user.id().catch(() => null);
  if (!uid) return null;

  const base = `data/users/${uid}`;
  const slotsCol = db.collection(base);
  const lists = db.doc(`${base}/lists`);
  const logCol = lists.collection('log');
  const pileCol = lists.collection('pile');

  const cur = { slots: {}, log: [], chunks: {} };
  const known = {}; // last body written or seen, per pile chunk
  const confirmed = { slots: false, log: false, pile: false };

  const build = () => {
    const s = emptyState();
    s.slots = { ...cur.slots };
    s.log = cur.log.slice();
    for (const m of MEDIA) {
      s.pile[m.id] = Object.keys(cur.chunks)
        .filter((id) => id.startsWith(m.id + '-'))
        .sort((a, b) => Number(a.split('-').pop()) - Number(b.split('-').pop()))
        .flatMap((id) => cur.chunks[id].items || []);
    }
    return normalize(s);
  };
  const push = () => onData(build(), confirmed.slots && confirmed.log && confirmed.pile);
  const listen = (ref, part, apply) => ref.onSnapshot((snap) => {
    apply(snap.docs);
    if (!snap.metadata.fromCache) confirmed[part] = true;
    push();
  }, onError);

  const unsubs = [
    listen(slotsCol, 'slots', (docs) => {
      cur.slots = {};
      for (const d of docs) if (d.id.startsWith('slot-')) cur.slots[d.id.slice(5)] = d.data();
    }),
    listen(logCol, 'log', (docs) => { cur.log = docs.map((d) => d.data()); }),
    listen(pileCol, 'pile', (docs) => {
      cur.chunks = {};
      for (const d of docs) { cur.chunks[d.id] = d.data(); known[d.id] = JSON.stringify(d.data()); }
    }),
  ];

  // One write at a time, in order.
  let queue = Promise.resolve();
  const run = (fn) => { queue = queue.then(fn).catch(onError); return queue; };

  function writePile(medium, items) {
    const chunks = [];
    for (let i = 0; i < items.length; i += CHUNK) chunks.push(items.slice(i, i + CHUNK));
    chunks.forEach((part, i) => {
      const id = `${medium}-${i}`, body = plain({ medium, index: i, items: part }), json = JSON.stringify(body);
      if (known[id] === json) return;
      known[id] = json;
      run(() => pileCol.doc(id).set(body));
    });
    for (const id of Object.keys(known)) {
      if (id.startsWith(medium + '-') && Number(id.split('-').pop()) >= chunks.length && known[id] !== null) {
        known[id] = null;
        run(() => pileCol.doc(id).delete());
      }
    }
  }

  return {
    kind: 'cloud',
    persist(ops, state) {
      for (const op of ops) {
        if (op.t === 'slot') {
          const g = state.slots[op.medium], ref = slotsCol.doc('slot-' + op.medium);
          run(() => (g ? ref.set(plain(g)) : ref.delete()));
        } else if (op.t === 'log') {
          run(() => logCol.doc(op.entry.id).set(plain(op.entry)));
        } else if (op.t === 'pile') {
          writePile(op.medium, state.pile[op.medium]);
        } else if (op.t === 'all') {
          for (const m of MEDIA) {
            const g = state.slots[m.id], ref = slotsCol.doc('slot-' + m.id);
            run(() => (g ? ref.set(plain(g)) : ref.delete()));
            writePile(m.id, state.pile[m.id]);
          }
          const keep = new Set(state.log.map((e) => e.id));
          for (const e of cur.log) if (!keep.has(e.id)) run(() => logCol.doc(e.id).delete());
          for (const e of state.log) run(() => logCol.doc(e.id).set(plain(e)));
        }
      }
      return queue;
    },
    stop() { unsubs.forEach((u) => u()); },
  };
}
