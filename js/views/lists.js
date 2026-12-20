// Bringing lists in, and (only when asked) looking at the pile.
import { MEDIA, MEDIA_BY_ID } from '../config.js';
import { makeItem, normTitle, toBackup, fromBackup } from '../model.js';
import { readFile, readText } from '../importers/index.js';
import { $, html, raw, plural, toast } from '../ui/dom.js';

let pending = null; // what the last file or paste contained, waiting for "Add"
let pileMedium = 'game';

export function renderLists(state) {
  $('#piles').innerHTML = MEDIA.map((m) => html`
    <div class="pile-tile"><b>${state.pile[m.id].length.toLocaleString()}</b><span>${m.plural} waiting</span></div>`).join('');
  const total = MEDIA.reduce((s, m) => s + state.pile[m.id].length, 0);
  $('#pile-total').textContent = total ? `Look at the pile (${total.toLocaleString()})` : 'Look at the pile';
  if ($('#pile-details').open) renderPile(state);
}

function renderPreview() {
  const box = $('#import-result');
  if (!pending) { box.innerHTML = ''; return; }
  if (!pending.groups.length) {
    box.innerHTML = html`<p class="warn">No titles found there. Try a CSV with a Title or Name column, or paste one title per line.</p>`;
    return;
  }
  box.innerHTML = html`
    <p class="found">From ${pending.source}:</p>
    <ul class="groups">${pending.groups.map((g, i) => html`
      <li><label class="check"><input type="checkbox" data-g="${i}" ${g.selected ? raw('checked') : ''}>
        <span class="g-label">${g.label}</span><span class="g-n">${plural(g.entries.length, 'title', 'titles')}</span></label>
        ${g.medium
          ? html`<span class="g-as">as ${MEDIA_BY_ID[g.medium].plural}</span>`
          : html`<label class="g-as">as <select data-m="${i}" aria-label="What kind of list is this?">${MEDIA.map((m) => html`<option value="${m.id}" ${m.id === pending.guess ? raw('selected') : ''}>${m.plural}</option>`)}</select></label>`}
      </li>`)}</ul>
    <div class="row"><button type="button" class="btn glow" id="import-go">Add to the pile</button><button type="button" class="link" id="import-cancel">Cancel</button></div>`;
}

function renderPile(state) {
  const q = normTitle($('#pile-q').value);
  const items = state.pile[pileMedium].filter((it) => !q || normTitle(it.title).includes(q));
  const shown = items.slice(0, 300);
  for (const b of document.querySelectorAll('#pile-medium button')) b.setAttribute('aria-pressed', String(b.dataset.m === pileMedium));
  $('#pile-list').innerHTML = shown.length
    ? shown.map((it) => html`<li><span class="p-title">${it.title}</span><span class="p-meta">${[it.year, it.creator].filter(Boolean).join(' · ')}</span><button type="button" class="x" data-key="${it.key}" aria-label="${`Remove ${it.title} from the pile`}">Remove</button></li>`).join('')
    : html`<li class="p-empty">${q ? 'Nothing matches.' : `No ${MEDIA_BY_ID[pileMedium].plural} in the pile.`}</li>`;
  $('#pile-more').textContent = items.length > shown.length ? `Showing ${shown.length} of ${items.length.toLocaleString()}. Search to narrow it down.` : '';
}

export function bindLists(store, isReady) {
  const accept = (result, guess) => { pending = { ...result, guess }; renderPreview(); };
  const fail = (err) => { pending = null; renderPreview(); toast(err?.message || 'That file could not be read.'); };

  const takeFile = async (file) => {
    if (!file) return;
    $('#import-result').innerHTML = html`<p class="found">Reading ${file.name}…</p>`;
    try { accept(await readFile(file), 'game'); } catch (err) { fail(err); }
  };
  $('#file').addEventListener('change', (e) => { takeFile(e.target.files[0]); e.target.value = ''; });
  const drop = $('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); takeFile(e.dataTransfer.files[0]); });
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file').click(); } });

  $('#paste-go').addEventListener('click', () => {
    const text = $('#paste').value;
    if (!text.trim()) { toast('Paste some titles first, one per line.'); return; }
    const medium = $('#paste-form').elements.pasteMedium.value;
    const r = readText(text);
    for (const g of r.groups) if (!g.medium) g.medium = medium;
    accept(r, medium);
  });

  $('#import-result').addEventListener('click', async (e) => {
    if (e.target.id === 'import-cancel') { pending = null; renderPreview(); return; }
    if (e.target.id !== 'import-go' || !pending) return;
    if (!isReady()) { toast('Still connecting to your saved data. Try again in a moment.'); return; }
    let added = 0, skipped = 0;
    const box = $('#import-result');
    for (const [i, g] of pending.groups.entries()) {
      if (!box.querySelector(`[data-g="${i}"]`)?.checked) continue;
      const medium = g.medium || box.querySelector(`[data-m="${i}"]`).value;
      const items = g.entries.map((en) => makeItem({ medium, ...en, source: pending.source })).filter(Boolean);
      const r = await store.addToPile(medium, items);
      added += r.added; skipped += r.skipped;
    }
    pending = null;
    renderPreview();
    if ($('#paste').value) $('#paste').value = '';
    toast(added ? `Added ${plural(added, 'title', 'titles')} to the pile${skipped ? `. ${skipped} ${skipped === 1 ? 'was' : 'were'} already there` : ''}.` : 'Everything there was already in the pile.');
  });

  $('#pile-details').addEventListener('toggle', () => { if ($('#pile-details').open) renderPile(store.state); });
  $('#pile-q').addEventListener('input', () => renderPile(store.state));
  $('#pile-medium').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) { pileMedium = b.dataset.m; renderPile(store.state); } });
  $('#pile-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-key]');
    if (b && isReady()) store.removeFromPile(pileMedium, b.dataset.key);
  });

  $('#backup-copy').addEventListener('click', async () => {
    const text = JSON.stringify(toBackup(store.state));
    try { await navigator.clipboard.writeText(text); toast('Backup copied. Paste it somewhere safe.'); } catch {
      $('#backup-text').value = text;
      $('#backup-text').select();
      toast('Copy the backup from the box below.');
    }
  });
  let armed = false;
  $('#backup-restore').addEventListener('click', async () => {
    let next;
    try { next = fromBackup($('#backup-text').value); } catch (err) { toast(err.message); return; }
    if (!armed) { armed = true; $('#backup-restore').textContent = 'Replace everything? Click again'; setTimeout(() => { armed = false; $('#backup-restore').textContent = 'Restore this backup'; }, 5000); return; }
    armed = false;
    $('#backup-restore').textContent = 'Restore this backup';
    await store.restore(next);
    $('#backup-text').value = '';
    toast('Backup restored.');
  });
}
