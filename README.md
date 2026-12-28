# Suno Downloader – Web Edition (Cyber Design)

Eigenständige Website-Fassung des Suno Downloaders (666SOUNDsDESIGn).
Vollständige HTML-Struktur mit getrennten CSS- und JS-Dateien – **kein One-File-HTML**.
Zum Hochladen auf eine eigene Domain gedacht.

- Kein Login, kein Konto, keine Tokens – öffentliche Endpunkte wie im Browser.
- Nur öffentliche Songs, die man behalten darf.
- Farbcode der Fortschrittsbalken: **Download = pink**, **Konvertierung = cyan**, **fertig = cyan/grün**.

## Cyber Design (v2.0.0)

Die Seite ist als „Cyberstream Cockpit" gestaltet:

- Neon-Cyber-Look mit Cyan/Pink/Violett, Glasflächen, Scanlines, Grid und Canvas-Signal-Feld.
- HUD-Kopf mit Systemstatus (ffmpeg, Backend, Zugriffsmodus, Build), Ticker und Navigation.
- Zwei-Spalten-Workspace: **01 Linkauflösung** (Vorschau-Karte, Cover, Lyrics, Download-Formate) und **02 Warteschlange** (Batch-Input, Format, Jobs, Fortschritt).
- Große, sticky START-/Beenden-Leiste; auf Mobilgeräten als normaler Fluss (kein Overlay über den Knöpfen).
- Responsiv bis 360 px, `prefers-reduced-motion` unterstützt, Tastatur-Fokus sichtbar.
- Deutsches Standard-Layout, Englisch über die Optionen (⚙) wählbar.

### v1.2.0 – Quellen, lokales Backend, Bericht
- Quellen: automatisch, sunodownload.io, murekadownloader.com, nur Suno, eigene URL und lokales Backend.
- Eigene Quellen hinzufügen/bearbeiten/löschen; lokales Backend und Port konfigurierbar.
- Optionen: Auto-Cover, Auto-Lyrics, MP3-Bitrate, Sprache und Ausgabeordner (Desktop).
- Warteschlange: `with_cover`/`with_lyrics`, Versuchszähler und Abschlussbericht mit Dateien/Fehlern.
- Backend v1.5.3 liefert `auto_cover`, `auto_lyrics`, `local_backend`, `local_port` und `sources`; `api/queue/add` akzeptiert `with_cover`/`with_lyrics`.
- Cloudflare Pages: `BACKEND_URL` ohne `/api`-Suffix; der Proxy hängt `/api/*` daran an.

### Verlinkung

Die Seiten des Universums verlinken auf die vollständigen Domain-URLs:

| Bereich | URL |
|---|---|
| Webradio | https://webradio.666soundsdesign-broadcaster.com/ |
| WEBLYVRA | https://weblyvra.666soundsdesign-broadcaster.com/ |
| Artist Discovery | https://weblyvra.666soundsdesign-broadcaster.com/artist-discovery/ |
| PSY-ENGINE | https://weblyvra.666soundsdesign-broadcaster.com/psy-engine/ |

Die Links öffnen sich in einem neuen Tab (`rel="noopener noreferrer"`). Die eigene Site
nutzt relative Assets/Pfade und kann daher in jedem Subdirectory der Domain liegen.

## GitHub & Cloudflare Pages (Auto-Deploy)

Das Projekt liegt im GitHub-Repo `xfraggelpower666x/666_suno_downloader` auf dem
Branch `666SOUNDsDESIGn`. Cloudflare Pages kann diesen Repo verbinden und bei jedem
Push automatisch ausrollen:

1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** →
   **Connect to Git**.
2. Repository `xfraggelpower666x/666_suno_downloader` wählen und Branch
   `666SOUNDsDESIGn` als Production-Branch setzen.
3. Build-Setup:
   - Framework Preset: **None**
   - Build Command: `none`
   - Build Output Directory: `/`
   - Root Directory: `/` (leer lassen, wenn das Repo-Wurzelverzeichnis die Site enthält)
4. Environment Variable (Secret): `BACKEND_URL` = direkte Backend-URL,
   z. B. `https://api.dein-backend.tld` **ohne** `/api`-Suffix.
5. **Save and Deploy**. Ab jetzt deployt Cloudflare bei jedem Push auf
   `666SOUNDsDESIGn` automatisch; PRs/Branches erhalten Preview-Deployments.

Wichtig: Cloudflare Pages kann PHP nicht ausführen. `api/index.php` ist für
Shared Hosting gedacht. Auf Pages übernimmt `functions/api/[[path]].js` die
Routierung und proxied `/api/*` an `BACKEND_URL`. `BACKEND_URL` darf nicht der
selbe `/api`-Router sein (sonst Loop). Wenn das Backend bleibt, weil du PHP-
Hosting nutzt, dann den Frontend-Teil statisch auf die PHP-Domain legen bzw.
`data-api` auf die Backend-URL setzen – oder Pages ganz weglassen.

## Ordnerstruktur

```
suno-downloader-web/
├── index.html            Seitengerüst (Header, Hero, Main, Footer, Overlays)
├── .htaccess             hübsche URLs, Caching, Sicherheit
├── assets/               Banner + Logos + Artwork
├── css/
│   ├── base.css          Design-Tokens, Reset, Typografie, Basis-Komponenten
│   ├── layout.css        Hero, Nav, Ticker, Raster, Aktionsleiste, Footer
│   ├── components.css    Buttons, Karte, Fortschritt, Queue, Overlays
│   └── background.css    Artwork-Bühne, Scanlines, Canvas-Fläche
├── js/
│   ├── i18n.js           Sprachschicht (DE Standard, EN wählbar)
│   ├── api.js            Backend-Zugriff (Basis konfigurierbar)
│   ├── progress.js       Fortschritt, Balkenfarben, Abschluss-Sound
│   ├── track.js          Link auflösen, Vorschau, Download
│   ├── queue.js          Warteschlange und Meldungen
│   ├── overlays.js       Optionen, Hilfe, Copyright-Karte
│   ├── app.js            Start und Verdrahtung (inkl. Backend-Status)
│   └── atmos.js          dezentes Canvas-Signal-Feld
├── data/
│   ├── i18n.json         Texte (DE/EN)
│   └── copyright-card.json
├── config/
│   └── backend.example.json   Beispiel für Shared Hosting (PHP)
├── functions/
│   └── api/
│       └── [[path]].js    Cloudflare Pages Proxy nach BACKEND_URL
└── api/
    └── index.php         Weiterleitung an das Backend (Shared Hosting/PHP)
```

## Hochladen auf die Domain

1. Den kompletten Ordnerinhalt per FTP/SFTP in das Webroot legen
   (z. B. `/httpdocs/` oder `/public_html/`).
2. **Backend erreichbar machen.** Die Seite ist reines Frontend und spricht
   `/api/...` an. Zwei Wege:
   - **A – Gleiche Domain, PHP-Hosting:** `api/index.php` ist der Router.
     Lege `config/backend.json` (eine Ebene über `api/`) an:
     ```json
     { "backend": "https://dein-backend.tld" }
     ```
     Die `.htaccess` schreibt `/api/health` auf `api/index.php?r=health` um.
     Voraussetzung: PHP 7.4+ und `allow_url_fopen = On`.
   - **B – Eigenes Backend (Node/Python):** dann zeigt die Seite direkt auf die
     Backend-Adresse. Setzbar per `<body data-api="https://api.dein-backend.tld">`
     oder ad hoc über die URL: `?api=https://api.dein-backend.tld`.
3. Backend muss CORS für die Domain erlauben (`Access-Control-Allow-Origin`).

## Seite im Browser prüfen

```
python -m http.server 8899      (in diesem Ordner)
http://127.0.0.1:8899/
```

Ohne Backend sind die Status-Badges „offline"; Auflösen/Downloads brauchen das
Backend. Für eine reine Frontend-Anzeige genügt der statische Server.

## Zuständigkeiten

| Datei | Aufgabe |
|---|---|
| `index.html` | Struktur und semantische Abschnitte |
| `css/base.css` | Farbvariablen, Abstände, Typografie |
| `css/layout.css` | Seitengerüst, Hero, Nav, Raster, Footer |
| `css/components.css` | alle Bedienelemente und Queue |
| `css/background.css` | Hintergrund-Artwork, Scanlines, Canvas |
| `js/i18n.js` | Texte, Sprache wechseln, localStorage |
| `js/api.js` | Fetch-Kapsel, Basis-URL |
| `js/progress.js` | Balken, Phasen, Ton |
| `js/track.js` | Vorschau und Einzel-Download |
| `js/queue.js` | Warteschlange und Meldungen |
| `js/overlays.js` | Optionen, Hilfe, Copyright-Karte |
| `js/app.js` | Initialisierung und Backend-Status |
| `js/atmos.js` | Canvas-Hintergrund (reduzierte Bewegung respektiert) |

## Version

2.0.0 – Cyber Design-Overhaul der Web-Edition (von 1.1.0). Artwork-Hintergrund,
Banner-Fenster und Funktionalität der Desktop-App 1.5.6 bleiben erhalten.

### Hintergrund und Banner

- `assets/artwork-1920.jpg` / `-2560.jpg` – das 666SOUNDsDESIGn-Artwork als fixierte Bühne
  (`body::before`), darüber Neon-Schleier, Scanlines und Canvas-Signal-Feld.
- `assets/banner-artwork-1920x420.jpg` – Ausschnitt aus dem Artwork als Kopf-Banner.
- Karten, Leisten und Kopf liegen als leichtes Glas (backdrop-filter) darüber.
- Mobil (≤ 820 px): HUD wird ausgeblendet, Navigationslinks stapeln sich in eine
  2×2-Grid-Ansicht, die Aktionsleiste wird nicht mehr fixiert, damit sie die
  Eingabe- und Download-Buttons nicht verdeckt.

## PC-Paket

Das eigenständige PC-Paket (Web-UI + Python-Backend + Electron) liegt in
`pc/`. Start: `pc\desktop\start.bat` bzw. `cd pc\desktop` -> `npm install` ->
`npm start`. Die Web-Root bleibt die Online-Web-Version; `pc\README.md` beschreibt
das Paket.

© 2026 FRAGGELPOWER666 · 666SOUNDsDESIGn
## Stand / Sync (2026-12-28)

- Web-UI: 2.0.0; Root- und pc-Web-Root sind byte-identisch (index.html 28414 Bytes).
- Desktop: 1.5.6 in desktop/ und pc/desktop/; Backend build/backend/SunoBackend.exe (7978836 Bytes).
- Backend: 1.5.4 in server/ und pc/server/ (identische Quelldateien).
- pc/ ist das selbstständige Paket; desktop/ ist der Root-Build-Target. Beide nutzen dieselben Web-/Backend-Versionen.
- Der alte Root-Desktop 1.5.4 und der alte Root-Server 1.5.4 wurden durch 1.5.6/1.5.4 ersetzt.
- Build aus desktop/: npm install und npm run build; Ausgabe in desktop/dist/. Der Root-build/backend wird als Backend-Payload verwendet.
