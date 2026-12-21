// Versioned local save with a backup copy. A damaged or half-written save
// falls back to the last good copy instead of wiping settings and best scores.
export const VERSION = 2;
const KEY = 'flightio', BACKUP = 'flightio.backup';

function read(store, key) {
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch { return null; }
}
// Version 1 stored the settings object itself.
export function migrate(data) {
  if (!data) return null;
  if (data.v === VERSION && data.cfg && typeof data.cfg === 'object') return { v: VERSION, cfg: data.cfg, best: data.best && typeof data.best === 'object' ? data.best : {},
    career: data.career && typeof data.career === 'object' ? data.career : {} };
  if (data.v == null) return { v: VERSION, cfg: data, best: {}, career: {} };
  return null; // from a newer build: do not guess
}
export function load(store = globalThis.localStorage) {
  let recovered = false, data = null;
  try {
    data = migrate(read(store, KEY));
    if (!data) { data = migrate(read(store, BACKUP)); recovered = !!data && !!store.getItem(KEY); }
  } catch { /* storage blocked */ }
  return { ...(data || { v: VERSION, cfg: {}, best: {}, career: {} }), recovered };
}
export function store(data, storage = globalThis.localStorage) {
  try {
    const text = JSON.stringify({ v: VERSION, cfg: data.cfg, best: data.best, career: data.career });
    // keep the previous good copy until the new one is written and reads back
    const prev = storage.getItem(KEY);
    if (prev && migrate(read(storage, KEY))) storage.setItem(BACKUP, prev);
    storage.setItem(KEY, text);
    if (storage.getItem(KEY) !== text) throw new Error('write check failed');
    return true;
  } catch { return false; }
}
