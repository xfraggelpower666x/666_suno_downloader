# Suno Downloader – PC-Paket (666SOUNDsDESIGn)

Selbstständiges PC-Paket mit der aktuellen Web-UI, dem Python-Backend und dem
Electron-Desktop. Es liegt als Ordner `pc/` im Online-Repo; die Web-Root bleibt
die Online-Web-Version. Das Design ist die Vorlage `suno-downloader-web (2).zip`;
die ältere `-cyan`-Variante wurde nicht gemischt.

## Starten (Windows)

### Desktop (empfohlen)

Doppelklick auf `pc\desktop\start.bat`:

1. Prüft Node.js und installiert Electron beim ersten Start einmalig (~115 MB).
2. Startet `pc\server\server.py` auf einem freien Port.
3. Startet einen statischen Server für die Web-UI in `pc\`.
4. Öffnet das Fenster; Start/Stop des Backends läuft über Electron-IPC.

Manuell:

```bat
cd /d "…\pc\desktop"
npm install
npm start
```

### Nur Web (lokal)

```bat
cd /d "…\pc"
python server/server.py --port 8777
```

Dann `http://127.0.0.1:8777/`. Der Python-Server liefert die Web-UI aus `pc\`
und die API aus demselben Ordner.

**Voraussetzungen:** Windows 10/11, Node.js LTS (ab 18), Python 3.9+,
ffmpeg für MP3/WAV-Konvertierung (empfohlen).

## Enthalten

- `index.html`, `css\`, `js\`, `assets\`, `data\` – aktuelle Web-UI (Tooltips,
  Overlay-Dialoge, Backend-Bereich, Auth-Felder, Quellen-Auswahl).
- `server\` – Python-Backend mit `server.py`, `suno_core.py`,
  `queue_manager.py`, `config.py`; Quellen inkl. eigener Quellen mit Auth.
- `desktop\` – Electron-Fenster (`electron\main.js`, `preload.js`,
  `package.json`, `start.bat`, `README.md`); Start/Stop des Backends per IPC.
- `README.md` / `.gitignore` – Paketinformationen und Laufzeit-Ausnahmen.

## Features / Design

- Link auflösen, Vorschau, Download, Batch-Queue und Bericht.
- Eigene Quellen mit Cookie/Authorization/X-API-Key; Auth wird gespeichert,
  ausgeliefert und pro Queue-Job verwendet.
- Tooltips bei Mausover/Fokus; Overlay-Dialoge mit ✕/OK/Abbrechen, Fokus-Falle,
  Scrollbalken und Auto-Scroll im Bericht (neueste Meldungen).
- Server/Backend-Bereich: URL, Test, Starten, Beenden, Übernehmen.
- Deutsch als Standard, Englisch wählbar.
- Farbkante: `#05060a`, Cyan `#38f1ff`, Pink `#ff3d8b`, Violett `#8b5cff`,
  Lime `#7dff9b`; Fortschritt pink, Konvertierung cyan, fertig cyan/grün.

## Laufzeit / Ignorieren

`pc\server\config.json`, `pc\server\__pycache__\`, `pc\downloads\` und
`pc\desktop\node_modules\` sind Laufzeit-/Cache-Reste und nicht Teil des Repos
(`pc\.gitignore`). Es sind keine Tokens/Secrets eingeckt.

## Deployment / Push

Dieses Paket ist der Quellcode für den PC-Betrieb. Der Stand ist auf
`666SOUNDsDESIGn` gepusht (`f4e82ba` und `2ef4a5c`). Ein Deploy auf
`666-suno-downloader.666soundsdesign-broadcaster.com` wurde nicht ausgeführt;
die Web-Root bleibt die alte Online-Web-Version. Für die aktuelle UI muss die
Cloudflare-Pages-Root-Verzeichnis auf `pc/` zeigen (oder der Root aktualisiert
werden). Für einen Deploy statisches Frontend + erreichbares Backend, CORS
und die Backend-URL im UI einsetzen.