# Suno Downloader – Web + Desktop (666SOUNDsDESIGn)

Eine Anwendung aus drei Teilen: **Web-UI** (`index.html` + CSS/JS), **Python-Backend**
(`server/server.py`) und **Desktop-Fenster** (Electron, nutzt die Web-UI). Es wurde
kein neues Design gebaut – das bestehende Cyber-Design bleibt erhalten. Neu sind
additive Funktionen (Tooltips, Overlay-Dialoge, Backend-Steuerung, Auth-Rundweg,
eigene Quellen).

**Kurz gesagt:** Link oder Song-ID einfügen, auflösen, Download starten oder mehrere
Links in die Warteschlange geben. Der Server kann im Desktop mit „Starten/Beenden“
gestartet/beendet werden; im reinen Web-Modus ist „Beenden“ deaktiviert, weil der
Web-Server seine eigene Oberfläche mitbringt.

## Kurzstart

### Web (lokal)

```bat
cd /d "F:\HERMES AGENT - PROJECTS\666_suno_downloader"
python server/server.py --port 8777
```

Dann im Browser: `http://127.0.0.1:8777/`
(Der Start ist auch über `start-web.bat` möglich, sofern vorhanden.)

### Desktop (Electron)

```bat
cd /d "F:\HERMES AGENT - PROJECTS\666_suno_downloader\desktop"
npm install
npm start
```

Oder doppelklick auf `desktop\start.bat`: prüft Node, installiert Electron beim
ersten Start einmalig (~115 MB), startet das Backend auf einem freien Port und
öffnet das Fenster. Die Web-UI läuft im Fenster; Start/Stop des Backends läuft
über IPC, damit das Fenster offen bleibt.

**Voraussetzungen:** Windows 10/11, Node.js LTS (ab 18), Python 3.9+ (wird zur
Laufzeit gesucht), ffmpeg für MP3/WAV-Konvertierung (empfohlen, optional für
Original-Downloads).

## Design und Farben (erhalten)

Die Design-Basis ist `suno-downloader-web (2).zip`. Verglichen nach dem Bau:

| Datei | Zustand |
|---|---|
| `css/base.css` | byte-identisch zur Web-Vorlage |
| `css/layout.css` | byte-identisch |
| `css/background.css` | byte-identisch |
| `js/i18n.js` | byte-identisch |
| `js/progress.js` | byte-identisch |
| `js/atmos.js` | byte-identisch |
| `js/app.js` | byte-identisch |
| `data/copyright-card.json` | byte-identisch |

`index.html`, `css/components.css`, `js/api.js`, `js/track.js`, `js/queue.js` und
`data/i18n.json` enthalten **nur additive** Änderungen (Tooltips, Overlay-Skalierung,
Backend-Bereich, Auth-Parameter, neue Texte). Farben und das bestehende Layout
wurden nicht umgebaut.

Farbkante der Vorlage: Hintergrund `#05060a`, Cyan `#38f1ff`, Pink `#ff3d8b`,
Violett `#8b5cff`, Lime `#7dff9b`; Fortschritt = pink, Konvertierung = cyan,
fertig = cyan/grün.

Die `-cyan`-Vorlage (`suno-downloader-web-cyan (2).zip`) ist eine ältere Variante
mit anderem CSS-Inhalt; sie wurde **nicht** in das Projekt gemischt. Die aktuelle
Farbzusammenstellung bleibt so wie sie ist.

Das referenzierte Bild `banner-gui-1500.png` ist ein Neon-Logo/Banner
„SUNO DOWNLOADER“ – kein UI-Screenshot und kein Layout-Mockup. Das Projekt nutzt
die passenden Banner-/Logo-Assets (`banner-neon-1400.png`, `banner-wide-1400.png`,
`logo-dj-emblem-*.png`, `logo-icon-256.png`); ein Bild-IN-in-Layout wurde nicht
erzwungen. Falls ein anderes Bild gemeint war, bitte anhängen – dann prüfe ich es
gegen das bestehende Design.

## Was neu ist (2.2.0)

- **Eigene Quellen mit Auth:** Der Auth-Wert einer eigenen Quelle wird in der
  Konfiguration gespeichert, über `/api/config` ausgeliefert und bei Auflösung,
  Download und Queue-Job verwendet. Der Rundweg ist geprüft (UI hinzufügen →
  auswählen → speichern → Backend zeigt den Auth-Wert).
- **Tooltips:** Bei Mausover und Tastaturfokus, per `data-tip-key`/`data-tip`,
  ohne die Klickfläche zu blocken. Der fehlende Schlüssel `tip.ok` ist auf
  `ov.ok` korrigiert; der Tooltip zeigt also „OK“ statt des technischen Schlüssels.
- **Overlay-Fenster:** Alle Dialoge haben ✕ und OK/Abbrechen, Fokus-Falle,
  Body-Scroll und einen Scrollbalken. Der Abschlussbericht scrollt beim Öffnen
  automatisch nach unten (neueste Meldungen) und hat bei viel Inhalt einen
  Bedienungs-Scrollbalken.
- **Server / Backend:** Bereich mit Backend-URL, „Verbinden / Testen“, „Starten“,
  „Beenden“ und „Übernehmen“ (Konfiguration aus dem Backend in die Felder). Im
  Desktop startet/stoppt der Electron-Main-Process das Python-Backend; im reinen
  Web-Modus sind Start/Stop nicht selbstständig möglich (Status wird angezeigt).
- **Sprache:** Deutsch ist Standard, Englisch über die Optionen wählbar.
- **Queue/Auth:** Der Queue-Worker überträgt die Auth pro Job; die Quelle und der
  Auth-Wert werden beim Add mitgegeben.

## Backend, Start/Stop und Auth

Backend-Endpunkte (optional für Start/Stop):

```
GET  /api/backend/status
POST /api/backend/start
POST /api/backend/stop
GET  /api/health
GET/POST /api/config
POST /api/resolve
POST /api/download
POST /api/queue/add
POST /api/queue/cancel
POST /api/queue/clear
GET  /api/queue
```

- Der Web-Server kann sich nicht selbst beenden; „Beenden“ zeigt das klar.
  Im Desktop gibt es den IPC-Weg „Beenden“.
- Auth ist optional: `Cookie: …`, `Authorization: Bearer …` oder `X-API-Key: …`.
  Sie wird nicht geloggt und nur an die gewählte Quelle weitergegeben.
- Eingebaute Quellen: `suno` (direkt), `sunodownload.io`, `murekadownloader.com`,
  `auto`, `custom`/eigene Quellen und (optional) ein lokales Backend.
- Der Auth-Rundweg wurde mit einem lokalen Testserver geprüft: Header wurden
  angekommen, die eigene Quelle lieferte eine Audiodatei, zwei Queue-Jobs liefen
  mit jeweils eigenem Auth durch.

## Domain

Die Domain `666-suno-downloader.666soundsdesign-broadcaster.com` ist die vorgesehene
Öffentlichkeits-Domain. Es ist eine **Deployment-Notiz**, kein Deploy durch mich:
Frontend statisch bereitstellen, Backend auf einer erreichbaren Host platziern,
CORS für die Domain erlauben und im UI die Backend-URL (ohne `/api`-Suffix, je nach
Setup) eintragen. Bei Cloudflare Pages/Function-Proxy ist `BACKEND_URL` ohne
`/api` zu setzen; die Funktion proxied `/api/*`. Ein Push/Deploy wurde nicht
ausgeführt (Remote-Schreibvorgang).

## Prüfung / Evidenz

Durchgeführt in diesem Projekt:

- `python -m py_compile server/*.py` – OK.
- `node --check` für alle `js/*.js` und `desktop/electron/*.js` – OK.
- JSON-Parse für `data/i18n.json`, `data/copyright-card.json`,
  `desktop/package.json` – OK.
- Auth-Forwarding mit lokalem Echo-Server: `sdl_download`, `mureka_download`,
  `custom_download` und `save_track` mit eigener Quelle – PASS (Header im Request
  sichtbar; eigene Quelle lieferte eine Datei).
- Queue-Test mit zwei Jobs und gemocktem Fetch/Save: 2 done, 0 error, 2 Dateien,
  Auth pro Job korrekt – PASS.
- Browser-Test der Web-UI: Optionen (Sprache, Quelle, Auth), Backend-Test,
  „Übernehmen“, eigene Quelle hinzufügen/wählen/speichern/Auth-Rundweg,
  Report mit 120 Einträgen (Auto-Scroll 585/871), OK/✕-Schließen, Hilfe,
  Copyright-Karte, Tooltips („OK“, Resolve) – PASS.
- Design-Vergleich: 8 Dateien byte-identisch zur Web-Vorlage, Rest additive
  Änderungen – bestätigt.

Nicht in dieser letzten Runde ausgeführt (bewusst/offen):

- Vollständiges Electron-Fenster neu gestartet (Syntax und IPC-Struktur geprüft;
  der Desktop war zuvor bereits gestartet/verifiziert; die Änderungen betreffen
  Web-UI/Backend, nicht `desktop/electron/main.js`).
- Echter Live-Download von Suno mit echtem Konto/Link (keine Credentials; externe
  Quellen/AGB können variieren).
- Deploy auf die Domain (Remote-Schreibvorgang).

## Ordnerstruktur (aktuell)

```
666_suno_downloader/
├── index.html                  Seitengerüst, Overlays, Tooltips
├── css/                       base/layout/components/background (Design + Overlay)
├── js/                        i18n, api, track, queue, overlays, progress,
│                              app, atmos, tooltip
├── assets/                    Banner, Logos, Artwork
├── data/                      i18n.json, copyright-card.json
├── server/                    server.py (HTTP/API/Queue), suno_core.py,
│                              queue_manager.py, config.py
├── desktop/                   electron/main.js, preload.js, package.json,
│                              start.bat, README.md
├── api/index.php              PHP-Router (Shared Hosting)
├── functions/api/[[path]].js  Cloudflare-Pages-Proxy
├── config/backend.example.json
├── CNAME                      Domain für Pages/Deploy (falls verwendet)
├── manifest.json              Projekt-/Prüfmanifest (Zahlen aus dem Projekt)
├── README.md                  diese Datei
└── .gitignore
```

`server/config.json`, `server/__pycache__/`, `downloads/` und
`desktop/node_modules/` sind Laufzeit-/Cache-Reste und nicht Teil des Repos
(`.gitignore`). Die `.bak-v120`-Dateien sind alte Web-Vorlagen-Backups und bleiben
als Sicherung erhalten.

## GitHub

Repo: `https://github.com/xfraggelpower666x/666_suno_downloader`
Branch: `666SOUNDsDESIGn` (public).

Das Projektverzeichnis ist jetzt ein lokales Git-Repo mit Commit auf diesem
Branch und Remote `origin`. Der Push wurde **nicht** ausgeführt: Das ist ein
Remote-Schreibvorgang, und der aktive `gh`-Account war noch nicht der Repo-Owner.
Vor dem Push wird der Account gewechselt/geprüft; der Push ist eine klar
bezeichnete nächste Schritt-Frage. Es sind keine Tokens/Secrets im Repo;
`server/config.json` bleibt gitignored.

## Version

2.2.0 – Vereinheitlichung Web/Desktop, Auth-Rundweg, Tooltips, Overlay-Scroll,
Backend-Steuerung. Web-Basis 2.1.0, Desktop/Backend 1.5.4. Artwork/Design bleibt
unverändert.

© 2026 FRAGGELPOWER666 · 666SOUNDsDESIGn