// A month at a glance: a heat map of the days something happened (like
// GitHub's contribution graph), and the most active pill in each category.
import { MEDIA, MEDIA_BY_ID } from '../config.js';
import { activity, dayKey, fromDayKey, progressText } from '../model.js';
import { $, html, plural } from '../ui/dom.js';

const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const KIND = { 'showed-up': 'showed up for', started: 'started', finished: 'finished', 'let-go': 'let go of' };
const STATUS = { going: 'going', finished: 'finished', 'let-go': 'let go' };

let month = dayKey().slice(0, 7);
let picked = null;

const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const level = (n) => (n === 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);

function dayLine(day, events) {
  const what = events && events.length ? events.map((e) => `${KIND[e.kind]} ${e.title}`).join(', ') : 'nothing';
  return html`<b>${dayFmt.format(fromDayKey(day))}</b> · ${what}`;
}

export function renderActivity(state) {
  const today = dayKey();
  const { days, perItem } = activity(state, month);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1), count = new Date(y, m, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday first

  $('#act-month').textContent = monthFmt.format(first);
  $('#act-next').disabled = month >= today.slice(0, 7);
  const active = Object.keys(days).length;
  $('#act-sum').textContent = active ? `${plural(active, 'active day', 'active days')} this month` : 'No activity this month yet';

  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(html`<span class="hc pad"></span>`);
  for (let d = 1; d <= count; d++) {
    const key = `${month}-${String(d).padStart(2, '0')}`;
    const ev = days[key] || [];
    const future = key > today;
    cells.push(html`<button type="button" class="hc l${future ? 'x' : level(ev.length)}${key === today ? ' today' : ''}${key === picked ? ' picked' : ''}" data-day="${key}" ${future ? 'disabled' : ''} aria-label="${`${key}: ${ev.length ? ev.map((e) => `${KIND[e.kind]} ${e.title}`).join(', ') : 'nothing'}`}"><span>${d}</span></button>`);
  }
  $('#heat').innerHTML = WEEK.map((w) => html`<span class="hw">${w}</span>`).join('') + cells.join('');
  $('#heat-day').innerHTML = picked && picked.startsWith(month) ? dayLine(picked, days[picked]) : '';

  // The busiest pill in each category this month; or, if the month is
  // empty, the pill you were on most recently.
  const top = MEDIA.map((md) => perItem.filter((p) => p.medium === md.id && p.touched > 0)
    .sort((a, b) => b.marks - a.marks || String(b.last).localeCompare(String(a.last)))[0]).filter(Boolean);
  const recent = top.length ? [] : perItem.filter((p) => p.last).sort((a, b) => String(b.last).localeCompare(String(a.last))).slice(0, 1);
  $('#act-top-h').textContent = top.length ? 'Most active this month' : recent.length ? 'Your most recent pill' : '';
  $('#act-top').innerHTML = [...top, ...recent].map((p) => {
    const md = MEDIA_BY_ID[p.medium];
    const where = progressText(p.medium, p.progress, true);
    return html`
    <li class="act-item ${p.status}">
      <span class="act-cover">${p.cover ? html`<img src="${p.cover}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<i>${p.title.slice(0, 1)}</i>`}</span>
      <span class="act-text">
        <span class="act-kind">${md.jp} · ${md.label}</span>
        <span class="act-title">${p.title}</span>
        <span class="act-meta">${[top.length ? plural(p.marks, 'day', 'days') + ' this month' : '', STATUS[p.status], where].filter(Boolean).join(' · ')}</span>
      </span>
    </li>`;
  }).join('') || html`<li class="act-empty">Nothing yet. Start something on Now.</li>`;
}

export function bindActivity(store) {
  $('#act-prev').addEventListener('click', () => { month = shift(month, -1); picked = null; renderActivity(store.state); });
  $('#act-next').addEventListener('click', () => { month = shift(month, 1); picked = null; renderActivity(store.state); });
  $('#heat').addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    picked = picked === b.dataset.day ? null : b.dataset.day;
    renderActivity(store.state);
  });
}
