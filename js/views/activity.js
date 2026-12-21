// The heat map: a month as a calendar or a year as twelve small ones, for
// everything or one category. Its ink (shu, sumi, ai, koke) is read from the
// saved prefs; there is no picker yet, that is for a settings page. Beside it, the busiest
// pill in each category; or, when nothing happened, the last one you were on.
import { MEDIA, MEDIA_BY_ID } from '../config.js';
import { activity, dayKey, dayPills, firstActive, fromDayKey, progressText } from '../model.js';
import { $, html, raw, plural } from '../ui/dom.js';

const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });
const monthShort = new Intl.DateTimeFormat(undefined, { month: 'short' });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const VERB = { 'showed-up': 'showed up for', started: 'started', finished: 'finished', 'let-go': 'let go of' };
const STATUS = { going: 'going', finished: 'finished', 'let-go': 'let go' };

const PREFS_KEY = 'one-thing-at-a-time:heat';
const RANGES = ['month', 'year'];
const HUES = ['shu', 'sumi', 'ai', 'koke'];
const SHOWS = ['all', ...MEDIA.map((m) => m.id)];

const prefs = (() => {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { /* first visit */ }
  return {
    range: RANGES.includes(p.range) ? p.range : 'month',
    show: SHOWS.includes(p.show) ? p.show : 'all',
    hue: HUES.includes(p.hue) ? p.hue : 'shu',
  };
})();
const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };

let month = dayKey().slice(0, 7); // the month shown, or the month whose year is shown
let picked = null;

const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const shift = (m, n) => { const [y, mo] = m.split('-').map(Number); return ym(new Date(y, mo - 1 + n, 1)); };
// One pill that day is the lightest shade, four or more the darkest.
const level = (events) => Math.min(4, dayPills(events).length);

function bounds(state) {
  const last = dayKey().slice(0, 7);
  const first = (firstActive(state) || dayKey()).slice(0, 7);
  return { first: first < last ? first : last, last };
}
const clamp = (m, { first, last }) => (m < first ? first : m > last ? last : m);

function phrase(events) {
  const pills = dayPills(events);
  return pills.length ? pills.map((p) => `${p.kinds.map((k) => VERB[k]).join(' and ')} ${p.title}`).join(', ') : 'nothing';
}

function cell(key, days, today, withNumber) {
  const ev = days[key] || [];
  const future = key > today;
  const cls = `hc l${future ? 'x' : level(ev)}${key === today ? ' today' : ''}${key === picked ? ' picked' : ''}`;
  const label = `${dayFmt.format(fromDayKey(key))}: ${future ? 'not yet' : phrase(ev)}`;
  return html`<button type="button" class="${cls}" data-day="${key}" ${future ? 'disabled' : ''} aria-label="${label}"${withNumber ? '' : html` title="${label}"`}>${withNumber ? html`<span>${Number(key.slice(8))}</span>` : ''}</button>`;
}

function monthCells(m, days, today, withNumber) {
  const [y, mo] = m.split('-').map(Number);
  const count = new Date(y, mo, 0).getDate();
  const lead = (new Date(y, mo - 1, 1).getDay() + 6) % 7; // Monday first
  const out = [];
  for (let i = 0; i < lead; i++) out.push(html`<span class="hc pad"></span>`);
  for (let d = 1; d <= count; d++) out.push(cell(`${m}-${String(d).padStart(2, '0')}`, days, today, withNumber));
  return raw(out.join(''));
}

function syncControls() {
  for (const b of document.querySelectorAll('#act-range [data-range]')) b.setAttribute('aria-pressed', String(b.dataset.range === prefs.range));
  for (const b of document.querySelectorAll('#act-show [data-show]')) b.setAttribute('aria-pressed', String(b.dataset.show === prefs.show));
  $('#page-activity').dataset.hue = prefs.hue;
  $('#page-activity').dataset.range = prefs.range;
}

export function renderActivity(state) {
  syncControls();
  const today = dayKey();
  const lim = bounds(state);
  month = clamp(month, lim);
  const isYear = prefs.range === 'year';
  const period = isYear ? month.slice(0, 4) : month;
  const isNow = today.startsWith(period);
  const { days, perItem } = activity(state, period, prefs.show);
  const unit = isYear ? 'year' : 'month';

  const first = fromDayKey(`${month}-01`);
  $('#act-month').textContent = isYear ? period : monthFmt.format(first);
  $('#act-prev').disabled = isYear ? period <= lim.first.slice(0, 4) : month <= lim.first;
  $('#act-next').disabled = isYear ? period >= lim.last.slice(0, 4) : month >= lim.last;
  $('#act-prev').setAttribute('aria-label', `Previous ${unit}`);
  $('#act-next').setAttribute('aria-label', `Next ${unit}`);

  const active = Object.keys(days).length;
  $('#act-sum').textContent = active ? plural(active, 'active day', 'active days') : isNow ? `Nothing yet this ${unit}` : `Nothing this ${unit}`;

  if (isYear) {
    const months = Array.from({ length: 12 }, (_, i) => `${period}-${String(i + 1).padStart(2, '0')}`);
    $('#heat').innerHTML = months.map((m) => html`
      <div class="hm${m === today.slice(0, 7) ? ' this' : ''}">
        <button type="button" class="hm-name" data-month="${m}" ${m > lim.last ? 'disabled' : ''} aria-label="${`Open ${monthFmt.format(fromDayKey(`${m}-01`))}`}">${monthShort.format(fromDayKey(`${m}-01`))}</button>
        <div class="hm-grid">${monthCells(m, days, today, false)}</div>
      </div>`).join('');
  } else {
    $('#heat').innerHTML = WEEK.map((w) => html`<span class="hw">${w}</span>`).join('') + monthCells(month, days, today, true);
  }
  $('#heat').setAttribute('aria-label', isYear ? `Days in ${period}` : `Days in ${monthFmt.format(first)}`);
  $('#heat-day').innerHTML = picked && picked.startsWith(period)
    ? html`<b>${dayFmt.format(fromDayKey(picked))}</b> · ${phrase(days[picked])}`
    : '';

  // The busiest pill in each category in this period; or, if it was empty,
  // the last pill you were on up to then.
  const top = MEDIA.map((md) => perItem.filter((p) => p.medium === md.id && p.active > 0)
    .sort((a, b) => b.active - a.active || String(b.last).localeCompare(String(a.last)))[0]).filter(Boolean);
  const recent = top.length ? [] : perItem.filter((p) => p.last).sort((a, b) => b.last.localeCompare(a.last)).slice(0, 1);
  const when = isYear ? period : first.getFullYear() === new Date().getFullYear() ? monthName.format(first) : monthFmt.format(first);
  $('#act-top-h').textContent = top.length
    ? (isNow ? `Most active this ${unit}` : `Most active in ${when}`)
    : recent.length ? (isNow ? 'Your most recent pill' : `Your last pill before ${when}`) : '';
  const none = prefs.show === 'all' ? 'Nothing yet. Start something on Now.' : `No ${MEDIA_BY_ID[prefs.show].plural} yet.`;
  $('#act-top').innerHTML = [...top, ...recent].map((p) => {
    const md = MEDIA_BY_ID[p.medium];
    const where = progressText(p.medium, p.progress, true);
    return html`
    <li class="act-item ${p.status}">
      <span class="act-cover">${p.cover ? html`<img src="${p.cover}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<i>${p.title.slice(0, 1)}</i>`}</span>
      <span class="act-text">
        <span class="act-kind">${md.jp} · ${md.label}</span>
        <span class="act-title">${p.title}</span>
        <span class="act-meta">${[top.length ? plural(p.active, 'day', 'days') : '', STATUS[p.status], where].filter(Boolean).join(' · ')}</span>
      </span>
    </li>`;
  }).join('') || html`<li class="act-empty">${none}</li>`;
}

export function bindActivity(store) {
  const redraw = () => renderActivity(store.state);
  const step = (n) => {
    month = clamp(shift(month, prefs.range === 'year' ? 12 * n : n), bounds(store.state));
    picked = null;
    redraw();
  };
  $('#act-prev').addEventListener('click', () => step(-1));
  $('#act-next').addEventListener('click', () => step(1));
  $('#act-range').addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]');
    if (!b || b.dataset.range === prefs.range) return;
    prefs.range = b.dataset.range;
    if (prefs.range === 'month' && picked) month = picked.slice(0, 7); // open the month of the day you picked
    savePrefs(); redraw();
  });
  $('#act-show').addEventListener('click', (e) => {
    const b = e.target.closest('[data-show]');
    if (!b) return;
    prefs.show = b.dataset.show; savePrefs(); redraw();
  });
  $('#heat').addEventListener('click', (e) => {
    const m = e.target.closest('[data-month]');
    if (m) { month = m.dataset.month; prefs.range = 'month'; picked = null; savePrefs(); redraw(); return; }
    const b = e.target.closest('[data-day]');
    if (!b) return;
    picked = picked === b.dataset.day ? null : b.dataset.day;
    redraw();
    $(`#heat [data-day="${b.dataset.day}"]`)?.focus(); // the redraw replaced the button
  });
}
