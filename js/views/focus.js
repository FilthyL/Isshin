// The main screen: one card per medium. A card either holds one thing or
// stands empty. It never shows what else is waiting.
import { MEDIA, RULES } from '../config.js';
import { dayKey, daysHeld, lastDays, stats } from '../model.js';
import { $, html, raw, shortDate, todayLine, plural } from '../ui/dom.js';

function heldCard(m, g, today, ready) {
  const days = daysHeld(g, today);
  const heat = Math.min(1, days / RULES.heatDays).toFixed(3);
  const shown = new Set(g.checkins);
  const strip = lastDays(RULES.stripDays, today);
  const showedToday = shown.has(today);
  const meta = [g.year, g.creator].filter(Boolean).join(' · ');
  return html`
  <article class="altar held" style="--heat:${heat}" data-medium="${m.id}">
    <div class="halo" aria-hidden="true"></div>
    <header class="altar-head"><h2 class="medium">${m.label}</h2><span class="day">Day ${days.toLocaleString()}</span></header>
    <div class="altar-body">
      <p class="since">${m.doing} since ${shortDate(g.startedOn)}</p>
      <h3 class="title">${g.title}</h3>
      ${meta ? html`<p class="meta">${meta}</p>` : ''}
    </div>
    <div class="strip" role="img" aria-label="${`Showed up on ${g.checkins.filter((d) => strip.includes(d)).length} of the last ${RULES.stripDays} days`}">
      ${strip.map((d) => html`<i class="${shown.has(d) ? 'on' : ''}${d === today ? ' today' : ''}"></i>`)}
    </div>
    <div class="actions">
      <button class="btn glow" data-act="finish" data-medium="${m.id}" ${ready ? '' : raw('disabled')}>I finished it</button>
      <button class="btn" data-act="checkin" data-medium="${m.id}" aria-pressed="${showedToday}" ${ready ? '' : raw('disabled')}>${showedToday ? 'Showed up today' : 'I showed up today'}</button>
      <button class="link" data-act="letgo" data-medium="${m.id}" ${ready ? '' : raw('disabled')}>Let it go</button>
    </div>
  </article>`;
}

function emptyCard(m, waiting, ready) {
  return html`
  <article class="altar empty" data-medium="${m.id}">
    <div class="fog" aria-hidden="true"><i></i><i></i></div>
    <header class="altar-head"><h2 class="medium">${m.label}</h2><span class="day">open</span></header>
    <div class="altar-body">
      <p class="none">Nothing held</p>
      <p class="meta">${waiting ? `${plural(waiting, m.label.toLowerCase(), m.plural)} waiting, out of sight` : 'Your pile is empty'}</p>
    </div>
    <div class="actions">
      <button class="btn glow" data-act="choose" data-medium="${m.id}" ${ready ? '' : raw('disabled')}>Choose ${m.a}</button>
    </div>
  </article>`;
}

export function renderFocus(root, state, { ready }) {
  const today = dayKey();
  const s = stats(state.log, state.slots, today);
  $('[data-slot="today"]', root).textContent = todayLine();
  $('[data-slot="summary"]', root).textContent = s.held
    ? `${s.held} of ${MEDIA.length} held. ${s.finished ? `${plural(s.finished, 'thing', 'things')} finished so far.` : 'Nothing finished yet. That changes.'}`
    : 'Nothing held yet. Pick one of each, and only one.';
  $('.altars', root).innerHTML = MEDIA.map((m) => (state.slots[m.id]
    ? heldCard(m, state.slots[m.id], today, ready)
    : emptyCard(m, state.pile[m.id].length, ready))).join('');
}
