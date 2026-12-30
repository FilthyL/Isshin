// Boot: paint from the device cache at once, then connect the account
// store (or stay on this device), route between pages, and wire actions.
import { MEDIA, MEDIA_BY_ID } from './config.js';
import { emptyState } from './model.js';
import { createStore } from './store.js';
import { readCache, writeCache, localAdapter } from './persist/local.js';
import { connectCloud } from './persist/cloud.js';
import { renderFocus, flipped } from './views/focus.js';
import { findCover } from './covers.js';
import { renderLists, bindLists } from './views/lists.js';
import { renderLedger } from './views/ledger.js';
import { renderActivity, bindActivity } from './views/activity.js';
import { openPicker, openLetGo, openFinish, openProgress, openUpdate, ceremony } from './views/dialogs.js';
import { findUpdate, markSeen } from './update.js';
import { dayKey } from './model.js';
import { $, plural, toast } from './ui/dom.js';
import { ichi, enso } from './ui/ink.js';

const PAGES = ['focus', 'lists', 'ledger', 'activity'];
const STATUS = {
  connecting: 'Connecting…',
  cloud: 'Saved to your account',
  local: 'Saved on this device',
  waiting: 'Can’t reach your saved data yet',
};

// Every save repaints the logo's ensō in one red stroke that fades to ink.
let saveTimer = 0;
function painted() {
  const el = document.querySelector('.brand-enso');
  if (!el) return;
  el.classList.remove('saving');
  void el.offsetWidth;
  el.classList.add('saving');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => el.classList.remove('saving'), 1100);
}
const withPaint = (adapter) => ({ ...adapter, persist: (ops, state) => { painted(); return adapter.persist(ops, state); } });

const store = createStore(readCache() || emptyState(), { kind: 'none', persist: () => Promise.resolve() });
let mode = 'connecting';
let ready = false;
let ledgerFilter = 'all';
const TAB_KEY = 'one-thing-at-a-time:tab';
let current = (() => { try { return localStorage.getItem(TAB_KEY); } catch { return null; } })();
if (!MEDIA.some((m) => m.id === current)) current = MEDIA[0].id;


function render() {
  const s = store.state;
  renderFocus($('#page-focus'), s, { ready, current });
  fillCovers();
  renderLists(s);
  renderLedger(s, ledgerFilter);
  renderActivity(s);
  $('#status').textContent = STATUS[mode];
  $('#status').dataset.mode = mode;
}

function route() {
  const id = location.hash.slice(1);
  const page = PAGES.includes(id) ? id : 'focus';
  for (const p of PAGES) $(`#page-${p}`).hidden = p !== page;
  document.documentElement.classList.toggle('on-focus', page === 'focus');
  for (const a of document.querySelectorAll('.nav a')) {
    if (a.getAttribute('href') === `#${page}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.title = page === 'focus' ? 'Isshin' : `${{ lists: 'Lists', ledger: 'Log', activity: 'Activity' }[page]} · Isshin`;
}

store.subscribe(() => {
  render();
  if (mode === 'cloud') writeCache(store.state);
});

// Card actions
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const medium = b.dataset.medium;
  const act = b.dataset.act;
  if (act === 'choose') {
    openPicker(store, medium, {
      onHeld: (it) => {
        const g = store.state.slots[medium];
        ceremony({ kind: 'held', title: it.title, seedKey: g ? g.id + g.title : it.title, line: 'Day 1' });
      },
    });
  } else if (act === 'finish') {
    openFinish(store, medium, {
      onDone: (entry) => ceremony({ kind: 'finished', title: entry.title, seedKey: entry.id, line: plural(entry.days, 'day', 'days') }),
    });
  } else if (act === 'letgo') {
    openLetGo(store, medium, {
      onDone: (entry) => toast(`Let go of ${entry.title}.`),
    });
  } else if (act === 'progress' || act === 'progress-mark') {
    openProgress(store, medium, { mark: act === 'progress-mark' });
  } else if (act === 'checkin') {
    store.checkin(medium).catch((err) => toast(err.message));
  }
});

// Day cards: tap or swipe sideways to turn over to the poster.
let swiped = false, startX = 0;
const turn = (card) => {
  const id = card.dataset.flip, on = !flipped.has(id);
  if (on) flipped.add(id); else flipped.delete(id);
  card.classList.toggle('on', on);
  card.setAttribute('aria-pressed', String(on));
};
document.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-flip]')) { startX = e.clientX; swiped = false; } });
document.addEventListener('pointerup', (e) => {
  const card = e.target.closest('[data-flip]');
  if (card && Math.abs(e.clientX - startX) > 30) { swiped = true; turn(card); }
});
document.addEventListener('click', (e) => {
  const card = e.target.closest('[data-flip]');
  if (!card) return;
  if (swiped) { swiped = false; return; }
  turn(card);
});

// Held things without a cover get one looked up once, in the background.
const coverTried = new Set();
function fillCovers() {
  if (!ready) return;
  for (const [medium, g] of Object.entries(store.state.slots)) {
    if (!g || g.cover || coverTried.has(g.id)) continue;
    coverTried.add(g.id);
    findCover(medium, g.title, g.year).then((c) => { if (c && store.state.slots[medium]?.id === g.id) store.setCover(medium, c); });
  }
  // A few ledger entries per visit, newest first.
  let budget = 6;
  for (const e of store.state.log) {
    if (budget <= 0) break;
    if (e.cover || coverTried.has(e.id)) continue;
    coverTried.add(e.id); budget--;
    findCover(e.medium, e.title, e.year).then((c) => c && store.setEntryCover(e.id, c));
  }
}

// Tabs: tap a kind to see its slot. The choice is remembered.
$('#rail').addEventListener('click', (e) => {
  const b = e.target.closest('[data-goto]');
  if (!b || b.dataset.goto === current) return;
  current = b.dataset.goto;
  try { localStorage.setItem(TAB_KEY, current); } catch { /* optional */ }
  render();
});

// Brushwork that never changes: the 一 mark and the essay's stroke.
for (const el of document.querySelectorAll('[data-ichi]')) el.innerHTML = ichi(Number(el.dataset.ichi) || 7, Number(el.dataset.w) || 1000, Number(el.dataset.h) || 100);
for (const el of document.querySelectorAll('[data-enso]')) el.innerHTML = enso(Number(el.dataset.enso), 1);

$('#ledger-filter').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  ledgerFilter = b.dataset.f;
  renderLedger(store.state, ledgerFilter);
});

bindLists(store, () => ready);
bindActivity(store);
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
route();
render();

// Opening: let the ensō finish painting, then fade the app in.
const splash = document.getElementById('splash');
if (splash) {
  const opened = performance.now();
  const lift = () => { splash.classList.add('done'); setTimeout(() => splash.remove(), 600); };
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 1500))])
    .then(() => setTimeout(lift, Math.max(0, 1000 - (performance.now() - opened))));
}

// Storage: the account store when this page runs inside claude.ai and the
// viewer is signed in; otherwise this device.
(async () => {
  const cloud = await connectCloud({
    onData(state, confirmed) {
      store.replace(state);
      if (confirmed && !ready) { ready = true; mode = 'cloud'; render(); }
    },
    onError(err) {
      const code = err && err.code;
      if (code === 'quota_exceeded') toast('Storage is full. Remove some titles from Lists.');
      else if (code === 'revoked' || code === 'not_granted') toast('Can’t reach your saved data right now.');
      else if (code) toast('That didn’t save. Try again.');
    },
  }).catch(() => null);
  if (!cloud) {
    store.use(withPaint(localAdapter));
    mode = 'local';
    ready = true;
    render();
    return;
  }
  store.use(withPaint(cloud));
  setTimeout(() => { if (!ready) { mode = 'waiting'; render(); } }, 10000);
})();

// The Android app mentions a new version once. After that the link stays at the
// foot of the page.
let update = null;
async function lookForUpdate() {
  update = await findUpdate(dayKey());
  $('#foot-update').hidden = !update;
  if (update?.first && !document.querySelector('dialog[open]') && $('#ceremony').hidden) { markSeen(update.version); openUpdate(update); }
}
$('#foot-update').addEventListener('click', () => openUpdate(update));
document.addEventListener('visibilitychange', () => { if (!document.hidden) lookForUpdate(); });
setTimeout(lookForUpdate, 2500); // after the opening

// Installable app: works offline once opened. (Skipped where the host forbids it.)
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
