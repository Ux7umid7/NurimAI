// ux7umid7.github.io/NurimAI is only for testing now: a visitor is sent to the same page on the real site, ai.ustozimnurim.uz.
// It stays open for the app's own pages (the desktop app's live window, ?from=desktop, and Telegram's live mini app,
// #tgWebApp…) and for a tester: a page opened once with ?test keeps this browser on the test site (?test=0 ends it).
// Loaded first in <head>, before anything else runs; on any other host (the real site, the Android app, localhost) it does nothing.
(function (root) {
  'use strict';
  const TEST_HOST = 'ux7umid7.github.io', REAL = 'https://ai.ustozimnurim.uz', KEY = 'nurim.test';
  // Where a visitor of `loc` should go instead, or '' when the page may stay (store: localStorage).
  function target(loc, store) {
    if (loc.hostname !== TEST_HOST) return '';
    const query = new URLSearchParams(loc.search);
    try {
      if (query.has('test')) { if (query.get('test') === '0') store.removeItem(KEY); else store.setItem(KEY, '1'); }
      if (store.getItem(KEY) === '1') return '';
    } catch {}
    if (query.get('from') === 'desktop' || /tgWebApp/.test(loc.hash)) return '';
    return REAL + (loc.pathname.replace(/^\/NurimAI(?=\/|$)/, '') || '/') + loc.search + loc.hash;
  }
  const api = { target, TEST_HOST, REAL, KEY };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  let store = null; try { store = root.localStorage; } catch {}
  const next = target(root.location, store || { getItem: () => null, setItem() {}, removeItem() {} });
  if (next) { root.location.replace(next); return; }
  // Only a tester sees the 🧪 TEST mark (not the desktop app's live window or Telegram's mini app).
  let tester = false; try { tester = Boolean(store) && store.getItem(KEY) === '1'; } catch {}
  if (root.location.hostname === TEST_HOST && tester) root.addEventListener('DOMContentLoaded', () => { if (!/^🧪/.test(root.document.title)) root.document.title = `🧪 TEST · ${root.document.title}`; });
})(typeof window !== 'undefined' ? window : globalThis);
