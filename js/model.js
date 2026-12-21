// Pure domain logic: no DOM, no storage. Every function returns new data.
import { MEDIA, MEDIA_BY_ID, RULES, SCHEMA } from './config.js';

export function emptyState() {
  return { schema: SCHEMA, slots: {}, log: [], pile: Object.fromEntries(MEDIA.map((m) => [m.id, []])) };
}

/* ---------- dates (always the viewer's local calendar day) ---------- */

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function fromDayKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function daysBetween(a, b) {
  return Math.round((fromDayKey(b) - fromDayKey(a)) / 86400000);
}
export function daysHeld(goal, today = dayKey()) {
  return Math.max(1, daysBetween(goal.startedOn, today) + 1);
}
export function lastDays(n, today = dayKey()) {
  const t = fromDayKey(today);
  return Array.from({ length: n }, (_, i) => dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - (n - 1 - i))));
}

/* ---------- titles and pile items ---------- */

export function cleanText(s, max = 200) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}
export function normTitle(t) {
  return String(t ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}
export function itemKey(medium, title, year) {
  return `${medium}:${normTitle(title)}${year ? ':' + year : ''}`;
}
export function makeItem({ medium, title, year, creator, source, cover, total }) {
  const t = cleanText(title);
  if (!t || !MEDIA_BY_ID[medium]) return null;
  const ys = String(year ?? '').trim();
  const y = /^\d{4}$/.test(ys) ? Number(ys) : null;
  const item = { medium, title: t, key: itemKey(medium, t, y) };
  if (y) item.year = y;
  const c = cleanText(creator, 120);
  if (c) item.creator = c;
  if (source) item.source = cleanText(source, 40);
  if (typeof cover === 'string' && cover.startsWith('https://') && cover.length < 600) item.cover = cover;
  const n = Number(total);
  if (Number.isInteger(n) && n > 0 && n < 100000) item.total = n;
  return item;
}

// Add incoming items to a pile. Same title counts as a duplicate unless
// both copies carry different years (remakes, re-releases).
export function mergePile(existing, incoming) {
  const seen = new Map();
  const note = (it) => {
    const k = normTitle(it.title);
    if (!seen.has(k)) seen.set(k, []);
    seen.get(k).push(it.year || 0);
  };
  existing.forEach(note);
  const pile = existing.slice();
  let added = 0, skipped = 0;
  for (const it of incoming) {
    if (!it) continue;
    const years = seen.get(normTitle(it.title));
    if (years && years.some((y) => !y || !it.year || y === it.year)) { skipped++; continue; }
    pile.push(it); note(it); added++;
  }
  return { pile, added, skipped };
}
export function withoutKey(pile, key) {
  return pile.filter((it) => it.key !== key);
}

// Find pile items for a typed query. Nothing is shown for an empty query:
// the pile never suggests anything on its own.
export function searchPile(pile, query, limit = 6) {
  const q = normTitle(query);
  if (!q) return [];
  const words = q.split(' ');
  const scored = [];
  for (const it of pile) {
    const t = normTitle(it.title);
    if (!words.every((w) => t.includes(w))) continue;
    scored.push([t === q ? 0 : t.startsWith(q) ? 1 : t.split(' ').some((w) => w.startsWith(words[0])) ? 2 : 3, t.length, it]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return scored.slice(0, limit).map((s) => s[2]);
}

/* ---------- goals ---------- */

export function newId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
export function reasonLength(text) {
  return cleanText(text, 5000).length;
}
export function reasonOk(text) {
  return reasonLength(text) >= RULES.minReason;
}

export function startGoal(item, now = new Date()) {
  const g = { id: newId('g'), medium: item.medium, title: item.title, key: item.key, startedAt: now.toISOString(), startedOn: dayKey(now), checkins: [], fromPile: !!item.fromPile };
  if (item.year) g.year = item.year;
  if (item.creator) g.creator = item.creator;
  if (item.source) g.source = item.source;
  if (item.cover) g.cover = item.cover;
  if (item.total) g.total = item.total;
  return g;
}

export function toggleCheckin(goal, day = dayKey()) {
  const on = goal.checkins.includes(day);
  return { ...goal, checkins: on ? goal.checkins.filter((d) => d !== day) : [...goal.checkins, day].sort() };
}

// Close a goal. Letting go needs a real reason; finishing may carry a note.
export function endGoal(goal, outcome, { reason, note, now = new Date() } = {}) {
  if (outcome !== 'finished' && outcome !== 'let-go') throw new Error('Unknown outcome');
  if (outcome === 'let-go' && !reasonOk(reason)) throw new Error(`A reason needs at least ${RULES.minReason} characters.`);
  const endedOn = dayKey(now);
  const e = {
    id: newId('l'), outcome, medium: goal.medium, title: goal.title, key: goal.key,
    startedOn: goal.startedOn, endedOn, endedAt: now.toISOString(),
    days: Math.max(1, daysBetween(goal.startedOn, endedOn) + 1), showedUp: goal.checkins.length, checkins: goal.checkins.slice(-400),
  };
  if (goal.year) e.year = goal.year;
  if (goal.creator) e.creator = goal.creator;
  if (goal.cover) e.cover = goal.cover;
  if (goal.progress && Object.keys(goal.progress).length) e.progress = goal.progress;
  if (outcome === 'let-go') e.reason = cleanText(reason, 2000);
  const n = cleanText(note, 300);
  if (n) e.note = n;
  return e;
}

// The pile item a goal came from, to put back if it is let go.
export function goalToItem(goal) {
  return makeItem({ medium: goal.medium, title: goal.title, year: goal.year, creator: goal.creator, source: goal.source, cover: goal.cover });
}

/* ---------- progress: season, episode, chapter ---------- */

// Keep only the fields this medium tracks, as whole numbers.
export function cleanProgress(medium, p) {
  const out = {};
  for (const f of MEDIA_BY_ID[medium]?.progress || []) {
    const v = Math.floor(Number(p && p[f.key]));
    if (Number.isFinite(v) && v >= 0 && v < 100000) out[f.key] = v;
  }
  return out;
}
// "Season 2 · Episode 5", or "S2 E5" when short.
export function progressText(medium, p, short = false) {
  const fields = MEDIA_BY_ID[medium]?.progress || [];
  const parts = fields.filter((f) => p && p[f.key] != null).map((f) => (short ? `${f.short}${p[f.key]}` : `${f.label} ${p[f.key]}`));
  return parts.join(short ? ' ' : ' · ');
}
export function setProgress(goal, p) {
  return { ...goal, progress: cleanProgress(goal.medium, p) };
}

/* ---------- activity: what happened on which day ---------- */

// Every pill, going or closed.
const allPills = (state) => [
  ...Object.values(state.slots).filter(Boolean).map((g) => ({ ...g, status: 'going', endedOn: null })),
  ...state.log.map((e) => ({ ...e, status: e.outcome })),
];

// What happened in a period ('YYYY' or 'YYYY-MM'), optionally for one medium:
// the day each pill started, each day you showed up, and the day it ended.
// `last` is the latest day touched up to the end of the period, so an empty
// month can point back at the pill you were on, never at a later one.
export function activity(state, period, medium = 'all') {
  const within = (d) => !!d && d.startsWith(period);
  const upTo = (d) => !!d && d.slice(0, period.length) <= period;
  const days = {};
  const add = (day, it, kind) => {
    if (within(day)) (days[day] ||= []).push({ medium: it.medium, id: it.id, title: it.title, kind });
  };
  const perItem = [];
  for (const it of allPills(state)) {
    if (medium !== 'all' && it.medium !== medium) continue;
    const checkins = it.checkins || [];
    const marks = checkins.filter(within);
    marks.forEach((d) => add(d, it, 'showed-up'));
    add(it.startedOn, it, 'started');
    if (it.endedOn) add(it.endedOn, it, it.status);
    const touched = marks.length + (within(it.startedOn) ? 1 : 0) + (within(it.endedOn) ? 1 : 0);
    const last = [it.endedOn, ...checkins, it.startedOn].filter(upTo).sort().pop() || null;
    const active = new Set([...marks, it.startedOn, it.endedOn].filter(within)).size; // distinct days
    perItem.push({ id: it.id, medium: it.medium, title: it.title, cover: it.cover, status: it.status, marks: marks.length, touched, active, last, progress: it.progress });
  }
  return { days, perItem };
}

// The earliest day anything happened, or null with no history.
export function firstActive(state) {
  let first = null;
  for (const it of allPills(state)) {
    for (const d of [it.startedOn, ...(it.checkins || [])]) if (d && (!first || d < first)) first = d;
  }
  return first;
}

// A day's events, one line per pill: started and finished the same day
// reads once, and showing up only counts when nothing else happened.
export function dayPills(events = []) {
  const byPill = new Map();
  for (const e of events) {
    const k = e.id || e.medium + e.title;
    if (!byPill.has(k)) byPill.set(k, { medium: e.medium, title: e.title, kinds: new Set() });
    byPill.get(k).kinds.add(e.kind);
  }
  return [...byPill.values()].map((p) => {
    const kinds = ['started', 'finished', 'let-go'].filter((k) => p.kinds.has(k));
    return { medium: p.medium, title: p.title, kinds: kinds.length ? kinds : ['showed-up'] };
  });
}

/* ---------- reading the ledger ---------- */

export function stats(log, slots = {}, today = dayKey()) {
  const finished = log.filter((e) => e.outcome === 'finished');
  const letGo = log.filter((e) => e.outcome === 'let-go');
  const held = Object.values(slots).filter(Boolean);
  const longest = Math.max(0, ...finished.map((e) => e.days), ...held.map((g) => daysHeld(g, today)));
  const closed = finished.length + letGo.length;
  return {
    finished: finished.length,
    letGo: letGo.length,
    held: held.length,
    daysFinished: finished.reduce((s, e) => s + e.days, 0),
    longest,
    finishRate: closed ? finished.length / closed : null,
  };
}

/* ---------- backups ---------- */

export function toBackup(state) {
  return { app: 'one-thing-at-a-time', schema: SCHEMA, exportedAt: new Date().toISOString(), slots: state.slots, log: state.log, pile: state.pile };
}
export function fromBackup(json) {
  const b = typeof json === 'string' ? JSON.parse(json) : json;
  if (!b || b.app !== 'one-thing-at-a-time') throw new Error('This is not a One Pill backup.');
  const s = emptyState();
  for (const m of MEDIA) {
    const g = b.slots && b.slots[m.id];
    if (g && g.title && g.startedOn) s.slots[m.id] = { ...g, medium: m.id, checkins: Array.isArray(g.checkins) ? g.checkins : [] };
    s.pile[m.id] = (b.pile && Array.isArray(b.pile[m.id]) ? b.pile[m.id] : []).map((it) => makeItem({ ...it, medium: m.id })).filter(Boolean);
  }
  s.log = (Array.isArray(b.log) ? b.log : []).filter((e) => e && e.id && e.title && MEDIA_BY_ID[e.medium]);
  return s;
}

// Plain JSON only: drop undefined values before anything is stored.
export function plain(v) {
  return JSON.parse(JSON.stringify(v));
}

// Make any stored or cached state safe to use (missing parts filled in).
export function normalize(s) {
  const out = emptyState();
  if (!s || typeof s !== 'object') return out;
  for (const m of MEDIA) {
    const g = s.slots && s.slots[m.id];
    if (g && g.title && g.startedOn) out.slots[m.id] = { ...g, checkins: Array.isArray(g.checkins) ? g.checkins : [] };
    if (s.pile && Array.isArray(s.pile[m.id])) out.pile[m.id] = s.pile[m.id].filter((it) => it && it.title && it.key);
  }
  out.log = (Array.isArray(s.log) ? s.log : []).filter((e) => e && e.id && e.title)
    .sort((a, b) => String(b.endedAt).localeCompare(String(a.endedAt)));
  return out;
}
