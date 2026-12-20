// Boot: paint from the device cache at once, then connect the account
// store (or stay on this device), route between pages, and wire actions.
import { MEDIA, MEDIA_BY_ID } from './config.js';
import { emptyState } from './model.js';
import { createStore } from './store.js';
import { readCache, writeCache, localAdapter } from './persist/local.js';
import { connectCloud } from './persist/cloud.js';
import { renderFocus } from './views/focus.js';
import { renderLists, bindLists } from './views/lists.js';
import { renderLedger } from './views/ledger.js';
import { openPicker, openLetGo, openFinish, ceremony } from './views/dialogs.js';
import { $, plural, toast } from './ui/dom.js';
import { ichi, enso } from './ui/ink.js';

const PAGES = ['focus', 'lists', 'ledger', 'why'];
const STATUS = {
  connecting: 'Connecting…',
  cloud: 'Saved to your account',
  local: 'Saved on this device',
  waiting: 'Can’t reach your saved data yet',
};

const store = createStore(readCache() || emptyState(), { kind: 'none', persist: () => Promise.resolve() });
let mode = 'connecting';
let ready = false;
let ledgerFilter = 'all';

function render() {
  const s = store.state;
  renderFocus($('#page-focus'), s, { ready });
  watchSlots();
  renderLists(s);
  renderLedger(s, ledgerFilter);
  $('#status').textContent = STATUS[mode];
  $('#status').dataset.mode = mode;
}

function route() {
  const id = location.hash.slice(1);
  const page = PAGES.includes(id) ? id : 'focus';
  for (const p of PAGES) $(`#page-${p}`).hidden = p !== page;
  document.documentElement.classList.toggle('snap', page === 'focus');
  for (const a of document.querySelectorAll('.nav a')) {
    if (a.getAttribute('href') === `#${page}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.title = page === 'focus' ? 'One thing at a time' : `${{ lists: 'Lists', ledger: 'Ledger', why: 'Why' }[page]} · One thing at a time`;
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
        ceremony({ kind: 'held', title: it.title, seedKey: g ? g.id + g.title : it.title, line: 'Until it is finished, or until you say why.' });
      },
    });
  } else if (act === 'finish') {
    openFinish(store, medium, {
      onDone: (entry) => ceremony({ kind: 'finished', title: entry.title, seedKey: entry.id, line: `Held for ${plural(entry.days, 'day', 'days')}. Stamped in the ledger for good.` }),
    });
  } else if (act === 'letgo') {
    openLetGo(store, medium, {
      onDone: (entry) => toast(`You let go of ${entry.title}. Your reason is in the ledger. The ${MEDIA_BY_ID[medium].label.toLowerCase()} slot is open.`),
    });
  } else if (act === 'checkin') {
    store.checkin(medium).catch((err) => toast(err.message));
  }
});

$('#rail').addEventListener('click', (e) => {
  const b = e.target.closest('[data-goto]');
  if (b) document.getElementById(`slot-${b.dataset.goto}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
});

// Highlight the slot in view on the rail.
const inView = new Map();
const railSpy = new IntersectionObserver((entries) => {
  for (const en of entries) inView.set(en.target.dataset.medium, en.isIntersecting);
  const id = MEDIA.map((m) => m.id).find((k) => inView.get(k));
  if (id) for (const b of document.querySelectorAll('#rail [data-goto]')) b.toggleAttribute('aria-current', b.dataset.goto === id);
}, { rootMargin: '-45% 0px -45% 0px' });
const watchSlots = () => { railSpy.disconnect(); inView.clear(); document.querySelectorAll('#slots .slot').forEach((el) => railSpy.observe(el)); };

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
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
route();
render();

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
      if (code === 'quota_exceeded') toast('Storage is full. Remove some of the pile to save more.');
      else if (code === 'revoked' || code === 'not_granted') toast('Your saved data can’t be reached right now.');
      else if (code) toast('That did not save. Try again in a moment.');
    },
  }).catch(() => null);
  if (!cloud) {
    store.use(localAdapter);
    mode = 'local';
    ready = true;
    render();
    return;
  }
  store.use(cloud);
  setTimeout(() => { if (!ready) { mode = 'waiting'; render(); } }, 10000);
})();
