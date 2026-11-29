// Einstellungen und Sicherung.
import { lib, saveLibrary, exportBackup, importBackup, usingMemory } from './store.js';
import { modal, toast, pickFile, ic } from './util.js';
import { saveBlob } from './export.js';

const TOGGLES = [
  ['penOnly', 'Nur mit Stift zeichnen', 'Finger verschieben und zoomen nur noch. Schaltet sich ein, sobald ein Stift erkannt wird.'],
  ['shapeHold', 'Formen durch Halten erkennen', 'Linie, Rechteck, Dreieck oder Kreis zeichnen und am Ende kurz halten.'],
  ['scribble', 'Wegkritzeln löscht', 'Mit dem Stift hin und her über Geschriebenes kritzeln, um es zu löschen.'],
];

export function settingsModal({ withBackup = true, onRestore } = {}) {
  modal(`<h2>Einstellungen</h2>
    <p class="lab">Eingabe</p>
    <div class="list">${TOGGLES.map(([k, t, d]) => `<label class="tg"><span>${t}<small>${d}</small></span><input type="checkbox" data-k="${k}"${lib.settings[k] ? ' checked' : ''}></label>`).join('')}</div>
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
