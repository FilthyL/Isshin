// Device storage: an instant first paint on every visit, and the whole
// store when the page runs outside claude.ai (or signed out).
import { CACHE_KEY } from '../config.js';
import { normalize, plain } from '../model.js';

export function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? normalize(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeCache(state) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(plain(state))); } catch { /* private mode or full: the cache is optional */ }
}

export const localAdapter = {
  kind: 'local',
  async persist(_ops, state) { writeCache(state); },
};
