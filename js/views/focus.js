// The main screen shows one thing at a time: each medium fills the screen
// on its own, and you scroll from one to the next. A held thing sits inside
// its ensō, which closes a little more each day; only finishing closes it.
import { MEDIA, RULES } from '../config.js';
import { dayKey, daysHeld, lastDays, stats, progressText } from '../model.js';
import { $, html, raw, shortDate, todayLine, plural } from '../ui/dom.js';
import { enso, seal, hash } from '../ui/ink.js';

const off = (ready) => (ready ? '' : raw('disabled'));

// Which day cards are turned over to their poster. Kept across re-renders.
export const flipped = new Set();

function spine(m) {
  return html`<div class="spine" aria-hidden="true"><span class="jp">${m.jp}</span></div>`;
}

function heldSlot(m, g, today, ready) {
  const days = daysHeld(g, today);
  const seed = hash(g.id + g.title);
  const progress = Math.min(0.93, days / RULES.closeDays);
  const strip = lastDays(RULES.stripDays, today);
  const shown = new Set(g.checkins);
  const showedToday = shown.has(today);
  const count = g.checkins.filter((d) => strip.includes(d)).length;
  const meta = [g.year, g.creator].filter(Boolean).join(' · ');
  let nowText = progressText(m.id, g.progress);
  const last = m.progress[m.progress.length - 1];
  if (nowText && g.total && last && g.progress?.[last.key] != null) nowText += ` of ${g.total}`;
  return html`
  <section class="slot held" id="slot-${m.id}" data-medium="${m.id}" aria-label="${m.label}: ${g.title}">
    ${spine(m)}
    <div class="stage">
      <p class="kind">${m.label}</p>
      <div class="enso-box">
        ${raw(enso(seed, progress))}
        ${g.cover
          ? html`<button type="button" class="flip${flipped.has(m.id) ? ' on' : ''}" data-flip="${m.id}" aria-pressed="${flipped.has(m.id)}" aria-label="Flip to see the ${m.id === 'book' || m.id === 'manga' ? 'cover' : 'poster'}">
              <span class="face front"><b class="days">${days.toLocaleString()}</b><span>${days === 1 ? 'day held' : 'days held'}</span></span>
              <span class="face back"><img src="${g.cover}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>
            </button>`
          : html`<div class="enso-in"><b class="days">${days.toLocaleString()}</b><span>${days === 1 ? 'day held' : 'days held'}</span></div>`}
        <div class="enso-seal">${raw(seal('誓', seed, { label: 'Committed' }))}</div>
      </div>
      <h2 class="slot-title">${g.title}</h2>
      <p class="slot-meta">${meta ? `${meta} · ` : ''}since ${shortDate(g.startedOn)}</p>
      <p class="now">Currently ${m.doing.toLowerCase()}${nowText ? html`<b>${nowText}</b>` : ''}${m.progress.length ? html`<button type="button" class="link" data-act="progress" data-medium="${m.id}" ${off(ready)}>${nowText ? 'Update' : 'Add where you are'}</button>` : ''}</p>
      <div class="days-row">
        <div class="dots" role="img" aria-label="${`Showed up on ${count} of the last ${RULES.stripDays} days`}">
          ${strip.map((d) => html`<i class="${shown.has(d) ? 'on' : ''}${d === today ? ' today' : ''}"></i>`)}
        </div>
        <button class="mark" data-act="${m.progress.length && !showedToday ? 'progress-mark' : 'checkin'}" data-medium="${m.id}" aria-pressed="${showedToday}" ${off(ready)}>${showedToday ? 'Showed up today' : 'Mark today'}</button>
      </div>
      <div class="slot-actions">
        <button class="btn ink" data-act="finish" data-medium="${m.id}" ${off(ready)}>I finished it</button>
        <button class="link" data-act="letgo" data-medium="${m.id}" ${off(ready)}>Let it go</button>
      </div>
    </div>
  </section>`;
}

function emptySlot(m, waiting, ready) {
  return html`
  <section class="slot empty" id="slot-${m.id}" data-medium="${m.id}" aria-label="${m.label}: nothing held">
    ${spine(m)}
    <div class="stage">
      <p class="kind">${m.label}</p>
      <div class="enso-box ghost">
        ${raw(enso(hash('empty' + m.id), 1))}
        <div class="enso-in"><span class="none">Nothing held</span></div>
      </div>
      ${waiting ? html`<p class="slot-meta">${waiting.toLocaleString()} waiting</p>` : ''}
      <div class="slot-actions">
        <button class="btn ink" data-act="choose" data-medium="${m.id}" ${off(ready)}>Choose ${m.a}</button>
      </div>
    </div>
  </section>`;
}

// One slot on screen at a time; the tabs (side index on wide screens, a
// bottom bar on phones) switch between them.
export function renderFocus(root, state, { ready, current }) {
  const today = dayKey();
  const s = stats(state.log, state.slots, today);
  $('#today-line').textContent = `${todayLine()} · ${s.held} of ${MEDIA.length} held`;
  $('#rail').innerHTML = MEDIA.map((m) => html`
    <button type="button" data-goto="${m.id}" class="${state.slots[m.id] ? 'is-held' : ''}" ${m.id === current ? raw('aria-current="true"') : ''} aria-label="${`${m.label}: ${state.slots[m.id] ? state.slots[m.id].title : 'nothing held'}`}">
      <span class="r-jp">${m.jp}</span><span class="r-en">${m.label}</span>
    </button>`).join('');
  const m = MEDIA.find((x) => x.id === current) || MEDIA[0];
  $('#slots', root).innerHTML = state.slots[m.id]
    ? heldSlot(m, state.slots[m.id], today, ready)
    : emptySlot(m, state.pile[m.id].length, ready);
}
