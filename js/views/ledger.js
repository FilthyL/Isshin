// The register: everything finished (stamped 済, "done") and everything let
// go (marked 放, "release"), with the reason given at the time.
import { MEDIA, MEDIA_BY_ID } from '../config.js';
import { stats, progressText } from '../model.js';
import { $, html, raw, plural, shortDate } from '../ui/dom.js';
import { seal, hash } from '../ui/ink.js';

const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

export function renderLedger(state, filter) {
  const s = stats(state.log, state.slots);
  $('#totals').innerHTML = html`
    <div><b>${s.finished}</b><span>finished</span></div>
    <div><b>${s.letGo}</b><span>let go</span></div>
    <div><b>${s.longest}</b><span>longest run, in days</span></div>
    <div><b>${s.finishRate == null ? '–' : Math.round(s.finishRate * 100) + '%'}</b><span>finish rate</span></div>`;
  for (const b of document.querySelectorAll('#ledger-filter button')) b.setAttribute('aria-pressed', String(b.dataset.f === filter));

  const entries = state.log.filter((e) => filter === 'all' || e.medium === filter);
  if (!entries.length) {
    $('#entries').innerHTML = html`<li class="e-empty">Nothing yet.</li>`;
    return;
  }
  let lastMonth = '';
  $('#entries').innerHTML = entries.map((e) => {
    const [y, mo] = e.endedOn.split('-').map(Number);
    const month = monthFmt.format(new Date(y, mo - 1, 1));
    const head = month !== lastMonth ? html`<li class="e-month">${month}</li>` : '';
    lastMonth = month;
    const m = MEDIA_BY_ID[e.medium] || MEDIA[0];
    const done = e.outcome === 'finished';
    return html`${head}
    <li class="entry ${done ? 'finished' : 'let-go'}">
      <span class="e-date">${shortDate(e.endedOn)}</span>
      <span class="e-poster">
        ${e.cover ? html`<img src="${e.cover}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<i>${e.title.slice(0, 1)}</i>`}
        <span class="e-seal">${raw(done ? seal('済', hash(e.id), { label: 'Finished' }) : seal('放', hash(e.id), { round: true, inked: false, label: 'Let go' }))}</span>
      </span>
      <div class="e-main">
        <p class="e-kind">${m.label} · ${plural(e.days, 'day', 'days')}${!done && progressText(e.medium, e.progress) ? ` · stopped at ${progressText(e.medium, e.progress, true)}` : ''}</p>
        <h3 class="e-title">${e.title}</h3>
        ${[e.year, e.creator].filter(Boolean).length ? html`<p class="e-by">${[e.year, e.creator].filter(Boolean).join(' · ')}</p>` : ''}
        ${e.reason ? html`<blockquote>${e.reason}</blockquote>` : ''}
        ${e.note ? html`<p class="e-note">${e.note}</p>` : ''}
      </div>
    </li>`;
  }).join('');
}
