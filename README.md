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

## Android-App (APK)

Bei jedem Push auf `main` baut GitHub Actions automatisch eine APK und veröffentlicht sie unter **Releases**:

1. Auf dem Handy die neueste Release-Seite öffnen: `https://github.com/JonnyThe22nd/jnotes/releases/latest`
2. `jnotes.apk` herunterladen und öffnen
3. Beim ersten Mal „Installation aus unbekannten Quellen“ für den Browser erlauben

Neue Versionen installieren sich über die alte, die Notizen bleiben erhalten. Exportierte PNGs und PDFs öffnen das Android-Teilen-Menü (z. B. „In Dateien speichern“ oder Drive). Die Zurück-Taste schließt Dialoge und führt zur Bibliothek.

Die App wird mit [Capacitor](https://capacitorjs.com) gebaut. Die Web-App wird dafür nach `www/` kopiert (`npm run build`) und in das Android-Projekt unter `android/` übernommen (`npx cap sync android`). Lokal bauen (Android Studio oder Android SDK + JDK 21 nötig):

```sh
npm ci
npm run sync
cd android && ./gradlew assembleRelease
```

**Signatur:** Der Schlüssel `android/app/jnotes.keystore` liegt bewusst im Repo, damit jeder Build gleich signiert ist und Updates sich installieren lassen. Er ist damit öffentlich – das reicht für die private Nutzung. Für eine Veröffentlichung (z. B. Play Store) einen eigenen Schlüssel erzeugen und als Repository-Secrets hinterlegen: `JNOTES_KEYSTORE_BASE64` (Keystore als Base64), `JNOTES_KEYSTORE_PASSWORD`, `JNOTES_KEY_ALIAS`, `JNOTES_KEY_PASSWORD`. Der Workflow nimmt dann automatisch diesen. Achtung: Ein Wechsel des Schlüssels erfordert einmal Deinstallieren – vorher Notizbücher als PDF sichern.

## Speicherung

Notizen werden im Browser gespeichert (`localStorage`) – also pro Gerät und Browser. Browserdaten löschen entfernt auch die Notizen; für Sicherungen das Notizbuch als PDF exportieren.

## Aufbau

| Datei | Zweck |
| --- | --- |
| `index.html` | Die komplette App (HTML, CSS, JavaScript) |
| `manifest.webmanifest` | App-Name, Farben und Icons für die Installation |
| `sw.js` | Service Worker für den Offline-Betrieb |
| `icon*.png`, `icon.svg` | App-Icons |
| `vendor/jspdf.umd.min.js` | jsPDF für den PDF-Export (funktioniert so auch offline) |
| `android/` | Android-Projekt (Capacitor) |
| `assets/logo.png` | Vorlage für Android-Icons und Startbildschirm |
| `.github/workflows/android.yml` | Baut die APK und veröffentlicht sie als Release |

Seiten sind 1000 × 1414 Einheiten groß (A4-Verhältnis). Striche werden als Punktlisten `[x, y, Druck, …]` gespeichert und bei jeder Bildschirmgröße scharf neu gezeichnet. Der PDF-Export lädt [jsPDF](https://github.com/parallax/jsPDF) erst beim ersten Export.

## Speicherung in der Android-App

Wie im Browser: lokal auf dem Gerät, in der App selbst. Deinstallieren löscht die Notizen.
