# jnotes

Handschriftliche Notizen nach dem Vorbild von GoodNotes – als Web-App und als Android-App. Kein Konto, kein Server: Alles bleibt auf dem Gerät.

## Whiteboard (Freeform)

Die unendliche Fläche für Mindmaps, Diagramme und Brainstorming:

- **Unendlich in alle Richtungen**, Zoom von 5 % bis 400 %
- **Punktraster, das mitzoomt** – beim Herauszoomen blenden feinere Punktlagen weich aus (alternativ Raster, Linien oder leer)
- **Minikarte** unten rechts mit Ausschnittsrahmen: antippen oder ziehen springt dorthin
- **Zoomanzeige** mit „Alles anzeigen“, 100 %, Vergrößern/Verkleinern
- **Vorlagen**: Mindmap, Kanban, SWOT, Meeting-Notizen, Retrospektive, Flussdiagramm – beim Anlegen oder später über „+ → Vorlage einfügen“
- **Formen mit Beschriftung** und **Verbinder**, die an Formkanten einrasten (Seitenmitten rasten zusätzlich ein) und beim Verschieben mitwandern – gerade, gebogen oder im Winkel, mit oder ohne Pfeilspitzen, gestrichelt
- **Haftnotizen** in sechs Farben; die Schrift passt sich automatisch an
- **Notizbuch in Whiteboard umwandeln**: alle Seiten landen nebeneinander auf einer Fläche

## Schrifterkennung und Formen begradigen

- **Schrift → Text**: Schalter in der Stift-Leiste. Einfach schreiben – nach einer kurzen Pause wird die Handschrift zu getipptem Text an derselben Stelle, in passender Größe und Farbe. Wer auf derselben Zeile weiterschreibt, ergänzt den vorhandenen Text. Rückgängig holt die Handschrift zurück.
- **Lasso → „In Text“** wandelt eine Auswahl um, mit Vorschau, Alternativen zum Antippen und „Kopieren“. Mehrere Zeilen werden automatisch getrennt erkannt.
- **Erkennung auf dem Gerät**: In der Android-App erkennt [ML Kit Digital Ink Recognition](https://developers.google.com/ml-kit/vision/digital-ink-recognition) offline. Das Sprachmodell (ca. 20 MB) wird beim ersten Gebrauch einmalig geladen; Sprache wählbar in den Einstellungen.
- **Im Browser** gibt es keine Erkennung auf dem Gerät; dort kann jnotes nach ausdrücklicher Zustimmung Googles Handschrift-Dienst nutzen.
- **Formen begradigen**: Im Formen-Werkzeug ist „Freihand“ voreingestellt – Form grob zeichnen, beim Loslassen wird sie sauber. Erkannt werden Linien (rasten bei 0°/45°/90° ein), Pfeile in einem Zug, Pfeilspitzen, die nachträglich als „V“ an ein Linienende gezeichnet werden, Rechtecke und Quadrate (auch gedreht), Kreise und Ellipsen, Dreiecke, Rauten, Vielecke und eckige Linienzüge.
- Mit dem Stift: Form zeichnen und am Ende kurz halten. Bereits Gezeichnetes: Lasso → „Begradigen“.

## Werkzeuge

| Werkzeug | Was es kann |
| --- | --- |
| Lasso | Umkreisen oder antippen; verschieben, skalieren, drehen (rastet in 15°-Schritten), Farbe, Füllung, Ausschneiden, Kopieren, Duplizieren, Ebenen, als Element speichern, als Bild teilen. Endpunkte von Verbindern lassen sich neu andocken. Ausgewählten Text erneut antippen = bearbeiten |
| Stift | Füller, Kugelschreiber, Pinsel – mit Druckstärke (Stylus) oder simuliertem Druck (Finger/Maus) |
| Bleistift | mit Papierkörnung |
| Textmarker | liegt optisch unter der Schrift; „Gerade Linie“ oder Halten macht den Strich gerade |
| Radierer | ganzer Strich, teilweise (pixelgenau) oder nur Textmarker; Radiertaste am Stift wird erkannt |
| Formen | Rechteck, abgerundet, Ellipse, Dreieck, Raute, Sechseck, Parallelogramm, Stern, Linie, Pfeil; ohne/helle/volle Füllung |
| Formerkennung | Mit dem Stift zeichnen und am Ende kurz halten: Linie, Rechteck (auch gedreht), Dreieck, Vieleck oder Ellipse |
| Wegkritzeln | Hin und her über Geschriebenes kritzeln löscht es |
| Verbinder | von Form zu Form ziehen |
| Text | Sans, Serif, Mono, Handschrift; vier Größen, fett, Farben |
| Haftnotiz | antippen, losschreiben |
| Tape | verdeckt Inhalte zum Lernen; antippen deckt auf/zu, „Alle aufdecken/verdecken“ |
| Laserpointer | Spur oder Punkt, wird nicht gespeichert |
| Bild | aus Dateien oder Kamera, auch per Einfügen aus der Zwischenablage |
| Elemente | mitgelieferte Sticker und eigene, aus Lasso-Auswahlen gespeicherte Elemente |
| Pipette | übernimmt jede Farbe von der Fläche |

**Gesten:** Zwei Finger verschieben und zoomen · Zwei-Finger-Tipp = Rückgängig · Drei-Finger-Tipp = Wiederholen. Sobald ein Stift erkannt wird, zeichnen Finger nicht mehr (Handballen-Schutz, abschaltbar).

**Tastatur:** Strg+Z/Y, Strg+C/X/V/D, Strg+A, Entf, Pfeiltasten (verschieben bzw. blättern), Strg+Mausrad (Zoom), Leertaste+Ziehen (verschieben), Strg+0 (einpassen), V P B H E S C T N K L (Werkzeuge).

## Notizbücher

- Seiten fortlaufend untereinander (oder nebeneinander), mit Pinch-Zoom
- Papiervorlagen: Blanko, Liniert, Eng liniert, Kariert, Fein kariert, Punktiert, Cornell, To-do, Wochenplan, Notenlinien
- Papierfarben: Weiß, Creme, Gelb, Grau, Blau, Dunkel · Formate: A4 hoch, A4 quer, Quadrat
- Seitenübersicht mit Vorschaubildern: springen, duplizieren, umsortieren, Papier ändern, löschen
- Lesezeichen mit eigenem Titel
- **PDF importieren** und beschriften (als neues Notizbuch oder an ein bestehendes anhängen)

## Bibliothek

Ordner (auch verschachtelt, farbig), Favoriten, Filter (Notizbücher/Whiteboards), Sortierung, Suche in Namen **und Inhalten** (Text, Haftnotizen, Formbeschriftungen), Duplizieren, Verschieben, Umschläge.

## Export und Sicherung

- PDF (ganzes Notizbuch oder Whiteboard), PNG (Seite, Whiteboard, Auswahl)
- **Sicherung**: Einstellungen → „Sicherung erstellen“ speichert alles (inkl. Bilder und Elemente) als eine JSON-Datei; „Sicherung wiederherstellen“ spielt sie wieder ein – auch auf einem anderen Gerät
- In der Android-App öffnet sich beim Export das Teilen-Menü (z. B. „In Dateien speichern“, Drive)

Nicht enthalten sind die Cloud-Funktionen von GoodNotes: KI-Assistent, Zusammenarbeit in Echtzeit und Synchronisierung zwischen Geräten.

## Android-App (APK)

Bei jedem Push auf `main` baut GitHub Actions eine APK und veröffentlicht sie unter **Releases**:

1. Auf dem Handy `https://github.com/JonnyThe22nd/jnotes/releases/latest` öffnen
2. `jnotes.apk` herunterladen und öffnen
3. Beim ersten Mal die Installation aus dieser Quelle erlauben

Neue Versionen installieren sich über die alte, die Notizen bleiben erhalten.

**Signatur:** Der Schlüssel `android/app/jnotes.keystore` liegt bewusst im Repo, damit jeder Build gleich signiert ist. Für eine Veröffentlichung (z. B. Play Store) einen eigenen Schlüssel als Repository-Secrets hinterlegen: `JNOTES_KEYSTORE_BASE64`, `JNOTES_KEYSTORE_PASSWORD`, `JNOTES_KEY_ALIAS`, `JNOTES_KEY_PASSWORD`. Ein Schlüsselwechsel erfordert einmal Deinstallieren – vorher eine Sicherung erstellen.

## Web-App

Alles läuft direkt im Browser, ohne Build-Schritt. Für Installation und Offline-Betrieb über HTTPS ausliefern, z. B. mit GitHub Pages (Settings → Pages → Branch `main`, Ordner `/`). Lokal:

```sh
python3 -m http.server 8000   # dann http://localhost:8000
```

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `index.html`, `css/app.css` | Oberfläche |
| `js/engine.js` | Zeichenfläche: Kamera, Gesten, Rendering mit Culling, Schnappschuss beim Zoomen, Auswahl, Rückgängig |
| `js/items.js` | Objektmodell: Striche, Text, Haftnotizen, Formen, Verbinder, Bilder, Tape – Zeichnen, Treffer, Transformationen, Formerkennung |
| `js/tools.js` | Werkzeuge |
| `js/editor.js` | Editor-Oberfläche, Menüs, Minikarte, Seitenverwaltung |
| `js/library.js` | Bibliothek |
| `js/store.js` | IndexedDB-Speicher, Bilder, Elemente, Sicherung, Übernahme aus Version 1 |
| `js/templates.js` | Papiervorlagen, Whiteboard-Hintergründe und -Vorlagen, Elemente |
| `js/recognize.js` | Handschrift → Text: Zeilen bilden, erkennen, Textobjekte setzen |
| `js/export.js`, `js/pdfimport.js` | PDF/PNG-Export, PDF-Import |
| `android/app/src/main/java/…/InkPlugin.java` | natives Plugin für ML Kit Digital Ink |
| `vendor/` | [perfect-freehand](https://github.com/steveruizok/perfect-freehand) (Strichform), [pdf.js](https://mozilla.github.io/pdf.js/), [jsPDF](https://github.com/parallax/jsPDF) |
| `fonts/` | Figtree und Caveat (lokal, damit alles offline funktioniert) |
| `android/`, `capacitor.config.json` | Android-Projekt ([Capacitor](https://capacitorjs.com)) |
| `.github/workflows/android.yml` | baut die APK und veröffentlicht sie als Release |

Seiten sind 1000 Einheiten breit (A4-Verhältnis), Whiteboards sind eine Seite ohne Grenzen. Gespeichert wird in IndexedDB; Notizen aus Version 1 werden beim ersten Start übernommen.
