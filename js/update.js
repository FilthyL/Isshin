// Tells people with the Android app when there's a new release on GitHub. The
// website is always the newest version, so it never asks. It asks GitHub one
// question, at most once a day, and sends nothing you've written.
import { VERSION } from './version.js';

const REPO = 'FilthyL/Isshin';
const KEY = 'isshin.update'; // { checked: day, version, notes, seen: version }

const parts = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v || '')?.slice(1).map(Number);
export function isNewer(a, b) {
  const x = parts(a), y = parts(b);
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

// What we need from GitHub's answer, or null if it isn't a release we know how to offer.
export function readRelease(r) {
  if (!parts(r?.tag_name) || !r.assets?.some((a) => a.name === 'isshin.apk')) return null;
  const notes = String(r.body || '').split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim().slice(0, 120)).slice(0, 6);
  return { version: parts(r.tag_name).join('.'), notes };
}
export const downloadUrl = (version) => `https://github.com/${REPO}/releases/download/v${version}/isshin.apk`;

const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (patch) => localStorage.setItem(KEY, JSON.stringify({ ...saved(), ...patch }));

// The new version, if there is one: { version, notes, first } where `first` is
// true until it has been shown once. Offline or on the website it's null.
export async function findUpdate(today, mine = VERSION) {
  if (!globalThis.Capacitor?.isNativePlatform?.()) return null;
  if (saved().checked !== today) {
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      const found = res.ok && readRelease(await res.json());
      if (res.ok) save({ checked: today, ...(found || {}) });
    } catch { /* offline: try again next time */ }
  }
  const { version, notes = [], seen } = saved();
  return isNewer(version, mine) ? { version, notes, first: seen !== version } : null;
}
export const markSeen = (version) => save({ seen: version });
