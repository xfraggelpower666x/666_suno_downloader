# Suno Downloader – Web Edition

Eigenständige Website-Fassung des Suno Downloaders (666SOUNDsDESIGn).
Vollständige HTML-Struktur mit getrennten CSS- und JS-Dateien – **kein One-File-HTML**.
Zum Hochladen auf eine eigene Domain gedacht.

- Kein Login, kein Konto, keine Tokens – öffentliche Endpunkte wie im Browser.
- Nur öffentliche Songs, die man behalten darf.
- Farbcode der Fortschrittsbalken: **Download = pink**, **Konvertierung = cyan**, **fertig = cyan/grün**.

---

## Ordnerstruktur

```
suno-downloader-web/
├── index.html            Seitengerüst (Header, Main, Footer, Overlays)
├── .htaccess             hübsche URLs, Caching, Sicherheit
├── assets/               Banner + Logos
├── css/
│   ├── base.css          Design-Tokens, Reset, Typografie
│   ├── layout.css        Hero, Raster, Aktionsleiste, Footer
│   ├── components.css    Buttons, Karte, Fortschritt, Queue, Overlays
│   └── background.css    Artwork-Bühne, Banner-Fenster, Glas-Flächen
├── js/
│   ├── i18n.js           Sprachschicht (EN Standard, DE wählbar)
│   ├── api.js            Backend-Zugriff (Basis konfigurierbar)
│   ├── progress.js       Fortschritt, Balkenfarben, Abschluss-Sound
│   ├── track.js          Link auflösen, Vorschau, Download
│   ├── queue.js          Warteschlange
│   ├── overlays.js       Optionen, Hilfe, Copyright-Karte
│   └── app.js            Start und Verdrahtung
├── data/
│   ├── i18n.json         Texte (EN/DE)
│   └── copyright-card.json
└── api/
    └── index.php         Weiterleitung an das Backend (Shared Hosting)
```

## Hochladen auf die Domain

1. Den kompletten Ordnerinhalt per FTP/SFTP in das Webroot legen
   (z. B. `/httpdocs/` oder `/public_html/`).
2. **Backend erreichbar machen.** Die Seite ist reines Frontend und spricht
   `/api/...` an. Zwei Wege:
   - **A – Gleiche Domain, PHP-Hosting:** `api/index.php` ist der Router.
     Datei `config/backend.json` (eine Ebene über `api/`) anlegen:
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

## Zuständigkeiten

| Datei | Aufgabe |
|---|---|
| `index.html` | Struktur und semantische Abschnitte |
| `css/base.css` | Farbvariablen, Abstände, Typografie |
| `css/layout.css` | Seitengerüst und Raster |
| `css/components.css` | alle Bedienelemente |
| `css/background.css` | Hintergrund-Artwork, Banner, Glasflächen |
| `js/i18n.js` | Texte, Sprache wechseln, localStorage |
| `js/api.js` | Fetch-Kapsel, Basis-URL |
| `js/progress.js` | Balken, Phasen, Ton |
| `js/track.js` | Vorschau und Einzel-Download |
| `js/queue.js` | Warteschlange und Meldungen |
| `js/overlays.js` | Optionen, Hilfe, Copyright |
| `js/app.js` | Initialisierung |

## Version

1.1.0 – Web Edition (Portierung der Desktop-App v1.5.1) · Artwork-Hintergrund + Banner-Fenster

### Hintergrund und Banner

- `assets/artwork-1920.jpg` / `-2560.jpg` – das 666SOUNDsDESIGn-Artwork als fixierte Bühne
  (`body::before`), darüber ein Neon-Schleier (`body::after`) für Lesbarkeit.
- `assets/banner-artwork-1920x420.jpg` – Ausschnitt aus dem Artwork als Kopf-Banner.
- Karten, Leisten und Kopf liegen als leichtes Glas (backdrop-filter) darüber.
- Mobil (≤ 760 px): Logo + Buttons in einer Zeile, Titel darunter in voller Breite.

© 2026 FRAGGELPOWER666 · 666SOUNDsDESIGn
