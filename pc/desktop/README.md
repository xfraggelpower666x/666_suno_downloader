# Suno Downloader – Desktop (Electron)

Der Desktop-Start nutzt die Web-Edition als Oberfläche und das Python-Backend
`server/server.py`. Start/Stop des Backends läuft über den Electron-Main-
Process (IPC), damit das Fenster offen bleibt.

## Voraussetzungen

- Windows 10/11
- Node.js LTS (ab 18) und npm
- Python 3.9+ (wird zur Laufzeit gesucht; `py -3` oder `python`)
- ffmpeg für MP3/WAV-Konvertierung (optional, aber empfohlen)

## Start

Doppelklick auf `start.bat`:

1. Prüft/node/installiert Electron beim ersten Start (einmalig ~115 MB).
2. Startet das Python-Backend auf einem freien Port.
3. Startet einen statischen Server für die Web-UI.
4. Öffnet das Fenster mit `?api=http://127.0.0.1:<backend>/api`.

Manuell:

```bat
cd desktop
npm install
npm start
```

## Optionen im UI

Unter **⚙ → Server / Backend**:

- Backend-URL anzeigen/ändern (im Desktop meist automatisch).
- **Verbinden / Testen** prüft `/api/health`.
- **Starten** startet das Backend (falls es läuft: „bereits gestartet“).
- **Beenden** stoppt das Backend; das UI bleibt offen.
- **Übernehmen** lädt die Konfiguration aus dem Backend in die Felder.

Der Desktop wechselt automatisch auf IPC, solange `window.sunoDesktop`
vorhanden ist. Im reinen Web-Modus werden die Backend-Endpunkte verwendet;
dort ist „Beenden“ deaktiviert, weil der Server sein eigenes UI mitbringt.

## Builds

Ein installer/exe-Build ist nicht enthalten. Für eine verteilbare Version
stattdessen `electron-builder` oder NSIS verwenden – bitte vorher prüfen,
welche Signatur- und Lizenzpflichten gelten. Der Quellcode bleibt die
Vorlage; dieses Projekt baut nicht selbst.