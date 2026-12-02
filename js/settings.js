// Einstellungen und Sicherung.
import { lib, saveLibrary, exportBackup, importBackup, usingMemory } from './store.js';
import { modal, toast, pickFile, ic } from './util.js';
import { saveBlob } from './export.js';
import { INK_LANGS, hasNativeInk, inkModelStatus, downloadInkModel, inkErrorText } from './recognize.js';
import { esc } from './util.js';

const TOGGLES = [
  ['penOnly', 'Nur mit Stift zeichnen', 'Finger verschieben und zoomen nur noch. Schaltet sich ein, sobald ein Stift erkannt wird.'],
  ['shapeHold', 'Formen durch Halten erkennen', 'Linie, Rechteck, Dreieck oder Kreis zeichnen und am Ende kurz halten.'],
  ['scribble', 'Wegkritzeln löscht', 'Mit dem Stift hin und her über Geschriebenes kritzeln, um es zu löschen.'],
];

export function settingsModal({ withBackup = true, onRestore } = {}) {
  modal(`<h2>Einstellungen</h2>
    <p class="lab">Eingabe</p>
    <div class="list">${TOGGLES.map(([k, t, d]) => `<label class="tg"><span>${t}<small>${d}</small></span><input type="checkbox" data-k="${k}"${lib.settings[k] ? ' checked' : ''}></label>`).join('')}</div>
    <p class="lab">Schrifterkennung</p>
    <div class="list"><label class="tg"><span>Schrift → Text automatisch<small>Nach einer kurzen Schreibpause wird Handschrift zu getipptem Text. Einzeln geht es auch per Lasso → „In Text“.</small></span><input type="checkbox" data-k="autoText"${lib.settings.autoText ? ' checked' : ''}></label></div>
    <label class="fld">Sprache der Handschrift<select data-lang>${Object.entries(INK_LANGS).map(([k, v]) => `<option value="${k}"${(lib.settings.inkLang || 'de-DE') === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
    ${hasNativeInk()
      ? '<div class="inkst"><span data-inkst class="muted small">Sprachmodell wird geprüft …</span><button class="ghost" data-a="dlmodel" hidden>Sprachmodell laden</button></div>'
      : `<div class="list"><label class="tg"><span>Online-Erkennung im Browser<small>Im Browser gibt es keine Erkennung auf dem Gerät. Erlaubt jnotes, die Striche dafür an Googles Handschrift-Dienst zu senden. In der Android-App läuft alles offline.</small></span><input type="checkbox" data-web${lib.settings.webInk === true ? ' checked' : ''}></label></div>`}
    <p class="lab">Gesten</p>
    <p class="muted small">Zwei Finger: verschieben und zoomen · Zwei-Finger-Tipp: Rückgängig · Drei-Finger-Tipp: Wiederholen · Am Computer: Mausrad verschiebt, Strg + Mausrad zoomt, Leertaste + Ziehen verschiebt.</p>
    ${withBackup ? `<p class="lab">Sicherung</p>
    <p class="muted small">Deine Notizen liegen nur auf diesem Gerät${usingMemory() ? ' – <b>dieser Browser speichert gerade nicht dauerhaft</b>' : ''}. Eine Sicherung enthält alle Dokumente, Bilder und Elemente.</p>
    <div class="list">
      <button data-a="backup">${ic('download')}<span>Sicherung erstellen</span></button>
      <button data-a="restore">${ic('upload')}<span>Sicherung wiederherstellen</span></button>
    </div>` : ''}
    <div class="row"><button class="pri" data-close>Fertig</button></div>`,
  (sh, close) => {
    sh.querySelectorAll('[data-k]').forEach(inp => { inp.onchange = () => { lib.settings[inp.dataset.k] = inp.checked; saveLibrary(); }; });
    const web = sh.querySelector('[data-web]');
    if (web) web.onchange = () => { lib.settings.webInk = web.checked; saveLibrary(); };
    const stEl = sh.querySelector('[data-inkst]'), dl = sh.querySelector('[data-a=dlmodel]');
    const refresh = async () => {
      if (!stEl) return;
      const st = await inkModelStatus();
      const name = INK_LANGS[lib.settings.inkLang || 'de-DE'];
      if (st.error) { stEl.textContent = 'Schrifterkennung nicht verfügbar: ' + st.error; dl.hidden = true; }
      else if (st.downloaded) { stEl.textContent = `Sprachmodell ${name} ist geladen – Erkennung läuft offline.`; dl.hidden = true; }
      else { stEl.textContent = `Sprachmodell ${name} noch nicht geladen (einmalig ca. 20 MB).`; dl.hidden = false; }
    };
    refresh();
    if (dl) dl.onclick = async () => { dl.disabled = true; try { await downloadInkModel(); } catch (e) { toast(inkErrorText(e), 4000); } dl.disabled = false; refresh(); };
    const lang = sh.querySelector('[data-lang]');
    lang.onchange = () => { lib.settings.inkLang = lang.value; saveLibrary(); refresh(); };
    const b = sh.querySelector('[data-a=backup]');
    if (b) b.onclick = async () => {
      try {
        toast('Sicherung wird erstellt …');
        const json = await exportBackup();
        const d = new Date().toISOString().slice(0, 10);
        await saveBlob(`jnotes-sicherung-${d}.json`, new Blob([json], { type: 'application/json' }));
        toast('Sicherung erstellt');
      } catch (e) { toast('Sicherung fehlgeschlagen'); }
    };
    const r = sh.querySelector('[data-a=restore]');
    if (r) r.onclick = async () => {
      const f = await pickFile('application/json,.json');
      if (!f) return;
      try {
        const res = await importBackup(await f.text());
        close();
        toast(`Wiederhergestellt: ${res.docs} Dokumente`);
        if (onRestore) onRestore();
      } catch (e) { toast('Diese Datei ist keine jnotes-Sicherung'); }
    };
  });
}
