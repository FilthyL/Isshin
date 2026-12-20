// The three moments that change what you hold: choosing, finishing and
// letting go. Each uses a native <dialog> defined in index.html.
import { MEDIA_BY_ID, RULES } from '../config.js';
import { makeItem, normTitle, reasonLength, searchPile } from '../model.js';
import { $, html, plural, toast } from '../ui/dom.js';
import { enso, seal, hash } from '../ui/ink.js';
import { searchOnline, findCover } from '../covers.js';

const close = (dlg) => { if (dlg.open) dlg.close(); };
for (const dlg of document.querySelectorAll('dialog')) {
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) close(dlg); });
}

/* ---------- choosing ---------- */

export function openPicker(store, medium, { onHeld }) {
  const m = MEDIA_BY_ID[medium], dlg = $('#dlg-pick'), q = $('#pick-q'), list = $('#pick-results'), grid = $('#pick-online');
  const pile = store.state.pile[medium];
  let options = [], online = [], timer = 0, ctrl = null;
  $('#pick-kicker').textContent = m.label;
  $('#pick-h').textContent = `Your next ${m.label.toLowerCase()}`;
  $('#pick-search').hidden = false;
  $('#pick-confirm').hidden = true;
  q.value = '';
  grid.innerHTML = '';

  const renderOnline = (state) => {
    grid.dataset.state = state;
    grid.innerHTML = online.map((it, i) => html`
      <li><button type="button" class="cover-card" data-o="${i}">
        <span class="cc-img">${it.cover ? html`<img src="${it.cover}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<i>${it.title.slice(0, 1)}</i>`}</span>
        <span class="cc-title">${it.title}</span>
        <span class="cc-meta">${[it.year, it.creator].filter(Boolean).join(' · ')}</span>
      </button></li>`).join('');
  };
  const lookOnline = (typed) => {
    clearTimeout(timer);
    if (ctrl) ctrl.abort();
    online = [];
    if (typed.length < 2) { renderOnline(''); return; }
    renderOnline('loading');
    timer = setTimeout(async () => {
      ctrl = new AbortController();
      try {
        const found = await searchOnline(medium, typed, ctrl.signal);
        if (q.value.trim() !== typed) return;
        online = found.map((r) => ({ ...makeItem({ medium, ...r, source: 'search' }), fromPile: false })).filter((x) => x.title);
        renderOnline(online.length ? 'done' : 'none');
      } catch (err) {
        if (err.name !== 'AbortError') renderOnline('offline');
      }
    }, 280);
  };
  const render = () => {
    const typed = q.value.trim();
    const found = searchPile(pile, typed).map((it) => ({ ...it, fromPile: true }));
    options = found.slice();
    if (typed && !found.some((it) => normTitle(it.title) === normTitle(typed))) options.push({ ...makeItem({ medium, title: typed, source: 'typed' }), typed: true });
    list.innerHTML = options.map((it, i) => html`
      <li><button type="button" class="option" data-i="${i}">
        <span class="o-title">${it.typed ? `“${it.title}”` : it.title}</span>
        <span class="o-meta">${it.typed ? 'As typed' : ['Your list', it.year, it.creator].filter(Boolean).join(' · ')}</span>
      </button></li>`).join('');
    lookOnline(typed);
  };
  const confirm = (it) => {
    $('#pick-search').hidden = true;
    $('#pick-confirm').hidden = false;
    $('#pick-title').textContent = it.title;
    $('#pick-meta').textContent = [it.year, it.creator].filter(Boolean).join(' · ');
    $('#pick-rule').textContent = `Your only ${m.label.toLowerCase()} until it’s done.`;
    const cover = $('#pick-cover');
    cover.innerHTML = it.cover ? html`<img src="${it.cover}" alt="" referrerpolicy="no-referrer">` : '';
    cover.hidden = !it.cover;
    $('#pick-hold').onclick = async () => {
      try {
        await store.hold(it);
        close(dlg);
        onHeld(it);
        if (!it.cover) findCover(medium, it.title, it.year).then((c) => c && store.state.slots[medium]?.key === it.key && store.setCover(medium, c));
      } catch (err) { toast(err.message || 'That did not save.'); }
    };
    $('#pick-hold').focus();
  };

  q.oninput = render;
  q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const first = options.find((o) => !o.typed) || online[0] || options[0]; if (first) confirm(first); } };
  list.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) confirm(options[Number(b.dataset.i)]); };
  grid.onclick = (e) => { const b = e.target.closest('[data-o]'); if (b) confirm(online[Number(b.dataset.o)]); };
  $('#pick-back').onclick = () => { $('#pick-confirm').hidden = true; $('#pick-search').hidden = false; q.focus(); };
  render();
  dlg.showModal();
  q.focus();
}

/* ---------- letting go ---------- */

export function openLetGo(store, medium, { onDone }) {
  const g = store.state.slots[medium], dlg = $('#dlg-letgo'), ta = $('#letgo-reason'), go = $('#letgo-go');
  $('#letgo-title').textContent = g.title;
  ta.value = '';
  const update = () => {
    const n = reasonLength(ta.value), left = RULES.minReason - n;
    $('#letgo-count').textContent = `${n} / ${RULES.minReason}`;
    $('#letgo-meter').style.setProperty('--p', Math.min(1, n / RULES.minReason).toFixed(3));
    $('#letgo-meter').classList.toggle('full', left <= 0);
    $('#letgo-note').textContent = n > 0 && left > 0 ? `${left} to go` : '';
    go.disabled = left > 0;
  };
  ta.oninput = update;
  $('#letgo-form').onsubmit = async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    try {
      const entry = await store.letGo(medium, ta.value);
      close(dlg);
      onDone(entry);
    } catch (err) { toast(err.message || 'That did not save.'); }
  };
  update();
  dlg.showModal();
  ta.focus();
}

/* ---------- finishing ---------- */

export function openFinish(store, medium, { onDone }) {
  const g = store.state.slots[medium], dlg = $('#dlg-finish'), note = $('#finish-note');
  $('#finish-title').textContent = g.title;
  note.value = '';
  $('#finish-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const entry = await store.finish(medium, note.value);
      close(dlg);
      onDone(entry);
    } catch (err) { toast(err.message || 'That did not save.'); }
  };
  dlg.showModal();
  note.focus();
}

/* ---------- the moment itself ---------- */

// Committing draws the first stroke of an ensō and stamps 誓, "vow".
// Finishing closes the ensō and stamps 済, "done".
let ceremonyTimer = 0;
export function ceremony({ kind, title, line, seedKey }) {
  const el = $('#ceremony'), done = kind === 'finished', seed = hash(seedKey || title);
  $('#toast').hidden = true;
  $('#c-enso').innerHTML = enso(seed, done ? 1 : 0.06, 'enso');
  $('#c-seal').innerHTML = seal(done ? '済' : '誓', seed, { label: done ? 'Finished' : 'Committed' });
  $('#c-title').textContent = title;
  $('#c-word').textContent = done ? 'Finished.' : 'Held.';
  $('#c-line').textContent = line;
  el.hidden = false;
  el.classList.remove('play');
  void el.offsetWidth;
  el.classList.add('play');
  const end = () => { el.hidden = true; clearTimeout(ceremonyTimer); };
  el.onclick = end;
  el.onkeydown = (e) => { if (e.key === 'Escape' || e.key === 'Enter') end(); };
  el.focus();
  clearTimeout(ceremonyTimer);
  ceremonyTimer = setTimeout(end, done ? 5200 : 3200);
}
