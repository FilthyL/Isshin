// The three moments that change what you hold: choosing, finishing and
// letting go. Each uses a native <dialog> defined in index.html.
import { MEDIA_BY_ID, RULES } from '../config.js';
import { makeItem, normTitle, reasonLength, searchPile } from '../model.js';
import { $, html, plural, toast } from '../ui/dom.js';
import { enso, seal, hash } from '../ui/ink.js';
import { searchOnline, findCover } from '../covers.js';
import { downloadUrl } from '../update.js';

const close = (dlg) => { if (dlg.open) dlg.close(); };
for (const dlg of document.querySelectorAll('dialog')) {
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) close(dlg); });
}

/* ---------- choosing ---------- */

// Type-ahead like a good search box: a dropdown of the closest matches with
// covers, and the rest of the best guess written in grey inside the field.
// ↑ ↓ move, Enter picks, Tab or → accepts the grey guess.
export function openPicker(store, medium, { onHeld }) {
  const m = MEDIA_BY_ID[medium], dlg = $('#dlg-pick'), q = $('#pick-q'), list = $('#pick-list'), ghost = $('#pick-ghost');
  const pile = store.state.pile[medium];
  let mine = [], online = [], rows = [], active = 0, timer = 0, ctrl = null, status = '';
  $('#pick-kicker').textContent = m.label;
  $('#pick-h').textContent = `Your next ${m.label.toLowerCase()}`;
  $('#pick-search').hidden = false;
  $('#pick-confirm').hidden = true;
  q.value = '';

  const guess = () => {
    const typed = q.value;
    if (!typed.trim()) return '';
    const hit = rows.find((r) => !r.typed && r.title.toLowerCase().startsWith(typed.toLowerCase()));
    return hit ? hit.title : '';
  };
  const paint = () => {
    const typed = q.value.trim();
    rows = [...mine, ...online.filter((o) => !mine.some((p) => normTitle(p.title) === normTitle(o.title)))].slice(0, 9);
    if (typed && !rows.some((r) => normTitle(r.title) === normTitle(typed))) rows.push({ ...makeItem({ medium, title: typed, source: 'typed' }), typed: true });
    active = Math.min(active, Math.max(0, rows.length - 1));
    const n = typed.length;
    list.innerHTML = rows.map((it, i) => {
      const lead = !it.typed && it.title.toLowerCase().startsWith(typed.toLowerCase());
      return html`
      <li role="option" id="pick-opt-${i}" aria-selected="${i === active}">
        <button type="button" class="ac-row${i === active ? ' on' : ''}" data-i="${i}" tabindex="-1">
          <span class="ac-cover">${it.cover ? html`<img src="${it.cover}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<i>${it.typed ? '+' : it.title.slice(0, 1)}</i>`}</span>
          <span class="ac-text">
            <span class="ac-title">${it.typed ? `Use “${it.title}” as typed` : lead ? html`<b>${it.title.slice(0, n)}</b>${it.title.slice(n)}` : it.title}</span>
            <span class="ac-meta">${it.typed ? '' : [it.fromPile ? 'Your list' : '', it.year, it.creator].filter(Boolean).join(' · ')}</span>
          </span>
        </button>
      </li>`;
    }).join('');
    list.dataset.status = typed.length >= 2 ? status : '';
    list.hidden = !typed;
    q.setAttribute('aria-expanded', String(!!typed));
    q.setAttribute('aria-activedescendant', rows.length ? `pick-opt-${active}` : '');
    const g = guess();
    ghost.innerHTML = g ? html`<span class="typed">${q.value}</span>${g.slice(q.value.length)}` : '';
  };
  const lookOnline = (typed) => {
    clearTimeout(timer);
    if (ctrl) ctrl.abort();
    if (typed.length < 2) { online = []; status = ''; return; }
    // While the new search runs, keep the earlier results that still match.
    const words = normTitle(typed).split(' ');
    online = online.filter((o) => { const t = normTitle(o.title); return words.every((w) => t.includes(w)); });
    status = online.length ? '' : 'loading';
    timer = setTimeout(async () => {
      ctrl = new AbortController();
      try {
        const found = await searchOnline(medium, typed, ctrl.signal);
        if (q.value.trim() !== typed) return;
        online = found.map((r) => ({ ...makeItem({ medium, ...r, source: 'search' }), fromPile: false })).filter((x) => x.title);
        status = online.length ? '' : 'none';
      } catch (err) {
        if (err.name === 'AbortError') return;
        status = online.length ? '' : 'offline';
      }
      paint();
    }, 180);
  };
  const onType = () => {
    const typed = q.value.trim();
    mine = searchPile(pile, typed, 3).map((it) => ({ ...it, fromPile: true }));
    active = 0;
    lookOnline(typed);
    paint();
  };
  const confirm = (it) => {
    if (!it) return;
    clearTimeout(timer);
    $('#pick-search').hidden = true;
    $('#pick-confirm').hidden = false;
    $('#pick-title').textContent = it.title;
    $('#pick-meta').textContent = [it.year, it.creator].filter(Boolean).join(' · ');
    $('#pick-rule').textContent = `Your only ${m.label.toLowerCase()} until it’s done.`;
    const cover = $('#pick-cover');
    cover.innerHTML = it.cover ? html`<img src="${it.cover}" alt="" referrerpolicy="no-referrer">` : '';
    cover.hidden = !it.cover;
    // Series, anime, manga and books: ask where you are before holding.
    $('#pick-where').hidden = !m.progress.length;
    $('#pick-steps').innerHTML = steppers(m, {}, it.total, 'pick');
    $('#pick-steps').onclick = stepClick('pick');
    $('#pick-hold').onclick = async () => {
      try {
        await store.hold(it);
        if (m.progress.length) await store.updateProgress(medium, readSteps(m, 'pick'));
        close(dlg);
        onHeld(it);
        if (!it.cover) findCover(medium, it.title, it.year).then((c) => c && store.state.slots[medium]?.key === it.key && store.setCover(medium, c));
      } catch (err) { toast(err.message || 'That didn’t save. Try again.'); }
    };
    $('#pick-hold').focus();
  };

  q.oninput = onType;
  q.onkeydown = (e) => {
    const g = guess();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length) { active = (active + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; paint(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      confirm(rows[active]);
    } else if ((e.key === 'Tab' && !e.shiftKey || (e.key === 'ArrowRight' && q.selectionStart === q.value.length)) && g && g.length > q.value.length) {
      e.preventDefault();
      q.value = g;
      onType();
    }
  };
  list.onpointermove = (e) => { const b = e.target.closest('[data-i]'); if (b && Number(b.dataset.i) !== active) { active = Number(b.dataset.i); paint(); } };
  list.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) confirm(rows[Number(b.dataset.i)]); };
  $('#pick-back').onclick = () => { $('#pick-confirm').hidden = true; $('#pick-search').hidden = false; q.focus(); };
  online = []; status = '';
  onType();
  dlg.showModal();
  q.focus();
}

/* ---------- where you are ---------- */

// − / + number fields for season, episode or chapter.
function steppers(m, cur, total, prefix) {
  const last = m.progress[m.progress.length - 1];
  return m.progress.map((f) => html`
    <div class="stepper">
      <label for="${prefix}-${f.key}">${f.label}</label>
      <div class="step-row">
        <button type="button" class="step" data-k="${f.key}" data-d="-1" aria-label="${`One ${f.label.toLowerCase()} back`}">−</button>
        <input id="${prefix}-${f.key}" type="number" inputmode="numeric" min="0" max="99999" value="${cur[f.key] ?? f.start}">
        <button type="button" class="step" data-k="${f.key}" data-d="1" aria-label="${`One ${f.label.toLowerCase()} on`}">+</button>
        ${f === last && total ? html`<span class="of">of ${total}</span>` : ''}
      </div>
    </div>`).join('');
}
const stepClick = (prefix) => (e) => {
  const b = e.target.closest('[data-k]');
  if (!b) return;
  const input = $(`#${prefix}-${b.dataset.k}`);
  input.value = Math.max(0, (Number(input.value) || 0) + Number(b.dataset.d));
  // A new season starts again from episode 1.
  if (b.dataset.k === 'season' && b.dataset.d === '1' && $(`#${prefix}-episode`)) $(`#${prefix}-episode`).value = 1;
};
const readSteps = (m, prefix) => Object.fromEntries(m.progress.map((f) => [f.key, Number($(`#${prefix}-${f.key}`).value)]));

// Season and episode, or chapter. When marking today, the last number is
// already moved on by one, so most days it is a single tap.
export function openProgress(store, medium, { mark = false, onDone } = {}) {
  const m = MEDIA_BY_ID[medium], g = store.state.slots[medium], dlg = $('#dlg-progress'), box = $('#progress-fields');
  const cur = { ...(g.progress || {}) };
  const last = m.progress[m.progress.length - 1];
  for (const f of m.progress) if (cur[f.key] == null) cur[f.key] = Math.max(f.start, f === last && mark ? 0 : f.start);
  if (mark) cur[last.key] = (g.progress?.[last.key] ?? 0) + 1;
  $('#progress-title').textContent = g.title;
  box.innerHTML = steppers(m, cur, g.total, 'prog');
  box.onclick = stepClick('prog');
  $('#progress-save').textContent = mark ? 'Save and mark today' : 'Save';
  $('#progress-form').onsubmit = async (e) => {
    e.preventDefault();
    const p = readSteps(m, 'prog');
    try {
      await store.updateProgress(medium, p, mark);
      close(dlg);
      if (onDone) onDone();
    } catch (err) { toast(err.message || 'That didn’t save. Try again.'); }
  };
  dlg.showModal();
  $(`#prog-${last.key}`).select();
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
    $('#letgo-note').textContent = n > 0 && left > 0 ? `${left} more ${left === 1 ? 'character' : 'characters'}` : '';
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
    } catch (err) { toast(err.message || 'That didn’t save. Try again.'); }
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
    } catch (err) { toast(err.message || 'That didn’t save. Try again.'); }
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
  $('#c-word').textContent = done ? 'Finished.' : 'Begun.';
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
  ceremonyTimer = setTimeout(end, done ? 2600 : 1600);
}

// ---------- a new version ----------
export function openUpdate({ version, notes }) {
  $('#update-kicker').textContent = `Version ${version}`;
  $('#update-notes').innerHTML = html`${notes.map((n) => html`<li>${n}</li>`)}`;
  $('#update-get').href = downloadUrl(version);
  $('#dlg-update').showModal();
}
