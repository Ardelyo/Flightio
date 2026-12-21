// Languages. The game thinks in English everywhere: commands, warnings and labels are matched
// and tested in English. tr() turns a finished line into the chosen language just before it is
// shown. Numbers and runway names are placeholders, so one entry covers every value:
//   'WAIT FOR 60 KT': 'TUNGGU 60 KT'  also translates  'WAIT FOR 135 KT'
// Anything without an entry stays in English and is noted in `missing`, which the tests read.
import { ID, ID_RULES, ID_HELP } from './id.js';

export const LANGS = [['en', 'English'], ['id', 'Bahasa Indonesia']];
export const missing = new Set();
export let lang = 'en';

const TOKEN = /ALFA|BRAVO|[-−]?\d+(?:[.,]\d+)*/g;
const key = s => s.replace(TOKEN, '#');
// Units, codes and signs read the same in every language.
const CODES = /\b(KT|FT|KM|M|S|G|FPM|N1|RPM|SOS|FPS|AGL)\b/gi;
const wordless = s => !/\p{L}/u.test(s.replace(TOKEN, '').replace(CODES, ''));

// '… 1820 … 60' in both languages: remember which number goes where, even if the order differs.
export function compile(dict) {
  const out = new Map();
  for (const [en, to] of Object.entries(dict)) {
    const from = en.match(TOKEN) || [], parts = [];
    let at = 0;
    for (const m of to.matchAll(TOKEN)) {
      const i = from.indexOf(m[0]);
      if (i < 0) continue;
      from[i] = null; parts.push(to.slice(at, m.index), i); at = m.index + m[0].length;
    }
    out.set(key(en), [...parts, to.slice(at)]);
  }
  return out;
}
const TABLES = { id: { words: compile(ID), rules: ID_RULES, help: ID_HELP } };

function find(s, T) {
  const hit = T.words.get(key(s));
  if (hit) { const n = s.match(TOKEN) || []; return hit.map(p => typeof p === 'number' ? n[p] : p).join(''); }
  if (wordless(s)) return s;
  for (const [re, fn] of T.rules) { const m = s.match(re); if (m) return fn(m, tr); }
  const parts = s.split(' · ');
  if (parts.length > 1) return parts.map(tr).join(' · ');
  missing.add(s);
  return s;
}
export function tr(s) {
  const T = TABLES[lang];
  if (!T || !s) return s;
  const [, a, body, b] = String(s).match(/^(\s*)([\s\S]*?)(\s*)$/);
  return body ? a + find(body, T) + b : s;
}

// ---- the fixed text of the page: found once, before anything else writes to it
let page = null;
function collect(root) {
  const list = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.nodeType === 1 && (n.matches('script,style,[translate=no]')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let n = walk.currentNode; n; n = walk.nextNode()) {
    if (n.nodeType === 3) {
      if (n.data.trim() && !n.parentElement.closest('[data-help]')) { const en = n.data; list.push(() => { n.data = tr(en); }); }
      continue;
    }
    if (n.dataset?.help) { const en = n.innerHTML, id = n.dataset.help; list.push(() => { n.innerHTML = TABLES[lang]?.help[id] ?? en; }); }
    for (const a of ['aria-label', 'title']) if (n.hasAttribute?.(a)) { const en = n.getAttribute(a); list.push(() => n.setAttribute(a, tr(en))); }
  }
  return list;
}
export function setLang(id) {
  lang = LANGS.some(l => l[0] === id) ? id : 'en';
  if (typeof document === 'undefined') return;
  page ??= collect(document.body);
  document.documentElement.lang = lang;
  for (const apply of page) apply();
}
// The device's own language, if the game speaks it.
export const deviceLang = (list = globalThis.navigator?.languages ?? []) =>
  list.map(l => /^(id|in|jv|su)\b/i.test(l) ? 'id' : /^en\b/i.test(l) ? 'en' : null).find(Boolean) ?? 'en';
