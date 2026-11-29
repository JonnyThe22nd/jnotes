# jnotes

Handschriftliche Notizbücher im Browser – inspiriert von GoodNotes. Läuft auf iPad, Handy und Computer, ohne Installation und ohne Build-Schritt.

## Funktionen

- **Bibliothek** mit Notizbüchern: Name, Umschlagfarbe und Papier (blanko, liniert, kariert, gepunktet)
- **Stift** mit Druckstärke (Apple Pencil / Tablet-Stift), **Textmarker** (liegt immer unter der Schrift), **Radierer** (ganze Striche, auch über die Radiertaste am Stift), **Text** (antippen zum Bearbeiten)
- Fünf Farben pro Werkzeug, eigene Farbe, drei Strichstärken
- Seiten hinzufügen, löschen, blättern, Seitenübersicht; Papier pro Seite änderbar
- Rückgängig / Wiederholen (auch Strg/⌘ + Z), Pfeiltasten zum Blättern
- **Handballen-Schutz:** Sobald ein Stift erkannt wird, zeichnen Finger nicht mehr (umschaltbar unter „Mehr“)
- **Export:** Seite als PNG, ganzes Notizbuch als PDF (A4)
- Installierbar als App (PWA) und offline nutzbar

## Starten

Alles steckt in `index.html` – einfach im Browser öffnen. Für Installation und Offline-Betrieb über HTTPS ausliefern, z. B. mit **GitHub Pages**:

1. Repo → *Settings* → *Pages*
2. *Source:* „Deploy from a branch“, Branch `main`, Ordner `/ (root)`
3. Nach kurzer Zeit läuft die App unter `https://<benutzer>.github.io/jnotes/`

Auf dem iPad in Safari: *Teilen* → *Zum Home-Bildschirm*.

Lokal testen:

```sh
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

## Speicherung

Notizen werden im Browser gespeichert (`localStorage`) – also pro Gerät und Browser. Browserdaten löschen entfernt auch die Notizen; für Sicherungen das Notizbuch als PDF exportieren.

## Aufbau

| Datei | Zweck |
| --- | --- |
| `index.html` | Die komplette App (HTML, CSS, JavaScript) |
| `manifest.webmanifest` | App-Name, Farben und Icons für die Installation |
| `sw.js` | Service Worker für den Offline-Betrieb |
| `icon*.png`, `icon.svg` | App-Icons |

Seiten sind 1000 × 1414 Einheiten groß (A4-Verhältnis). Striche werden als Punktlisten `[x, y, Druck, …]` gespeichert und bei jeder Bildschirmgröße scharf neu gezeichnet. Der PDF-Export lädt [jsPDF](https://github.com/parallax/jsPDF) erst beim ersten Export.
