// Start: Speicher laden, Bibliothek zeigen, Zurück-Taste und Lebenszyklus.
import { loadLibrary, migrateV1, saveLibrary, flushAll, collectGarbage, flushPages, lib, getPage } from './store.js';
import { boardThumb } from './export.js';
import { bumpFonts } from './items.js';
import { initEditor, editorOpen, editorBack, closeEditor } from './editor.js';
import { initLibrary, renderLibrary, createSamples } from './library.js';
import { closeTopModal, closePopover, isNative, toast, capPlugin } from './util.js';

async function fonts() {
  if (!document.fonts || !document.fonts.load) return;
  const t = new Promise(r => setTimeout(r, 2000));
  await Promise.race([Promise.all(['500 20px Figtree', '700 20px Figtree', '400 20px Caveat', '700 20px Caveat'].map(f => document.fonts.load(f).catch(() => {}))), t]);
}

async function boot() {
  await fonts();
  const first = await loadLibrary();
  if (!lib.settings.v3) { lib.settings.v3 = 1; lib.settings.tools.shape.kind = 'free'; saveLibrary(); }
  if (first) {
    const n = await migrateV1();
    createSamples();
    await saveLibrary(true);
    await flushPages();
    if (n) setTimeout(() => toast(`${n} Notizbuch/Notizbücher aus der alten Version übernommen`), 600);
  }
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => { bumpFonts(); const E = window.__jnotes && window.__jnotes.E; if (E) { E.invalidate(); E.invalidateLive(); } });
  initEditor(renderLibrary);
  initLibrary();
  renderLibrary();
  setTimeout(collectGarbage, 8000);
  // fehlende Whiteboard-Vorschauen nachholen
  (async () => {
    let n = 0;
    for (const d of lib.docs) {
      if (d.type !== 'board' || d.thumb) continue;
      const p = await getPage(d.pages[0]);
      if (p && p.items.length) { d.thumb = await boardThumb(p.items, d.bg).catch(() => null); n++; }
    }
    if (n) { saveLibrary(); if (!editorOpen()) renderLibrary(); }
  })();

  const App = capPlugin('App');
  if (isNative && App) {
    App.addListener('backButton', () => {
      if (closePopover() || closeTopModal()) return;
      if (editorOpen()) { editorBack(); return; }
      App.exitApp();
    });
    App.addListener('pause', () => flushAll());
  } else {
    window.addEventListener('popstate', () => {
      if (closePopover() || closeTopModal()) { if (editorOpen()) try { history.pushState({ jnotes: 'ed' }, ''); } catch (_) { /* ok */ } return; }
      if (editorOpen()) closeEditor({ fromHistory: true });
    });
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });
  window.addEventListener('pagehide', () => flushAll());
  document.documentElement.classList.add('ready');
}

boot().catch(e => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', '<p style="padding:24px;font:16px system-ui">jnotes konnte nicht starten. Bitte lade die Seite neu.</p>');
});
