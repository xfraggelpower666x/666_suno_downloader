#!/usr/bin/env python3
"""Suno Downloader – Web-Edition mit lokalem Python-Backend.

Start:
    python server/server.py --port 8777
Oeffnet:
    http://127.0.0.1:8777

Der Server liefert die statische Web-Edition aus dem Projekt-Root aus
(index.html, css/, js/, data/, assets/) und die API unter /api/*.
Zusaetzlich kann er das Backend per /api/backend/* melden (Status) und –
im Desktop-Build (--managed) – beenden. Start/Stop im reinen Web-Modus ist
bewusst gesetzt: der Server ist sein eigenes Backend.

Kein Login, kein Konto, keine Tokens: öffentliche Suno-Songs, die man
behalten darf. Auth-Strings (falls doch nötig) werden nur an die Quelle
gesendet und nie geloggt.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

SERVER_DIR = Path(__file__).resolve().parent
ROOT = SERVER_DIR.parent
sys.path.insert(0, str(SERVER_DIR))

import config as cfgmod  # noqa: E402
import queue_manager as qm  # noqa: E402
import suno_core as sc  # noqa: E402

DEFAULT_OUT = ROOT / "downloads"
INDEX = ROOT / "index.html"

MANAGED = False
PORT = 0
HOST = "127.0.0.1"

# Fortschritt des aktuellen Einzel-Downloads (für die UI-Prozentanzeige)
DL_PROGRESS = {"percent": -1, "bytes": 0, "total": 0, "phase": "", "ts": 0.0}
_DL_LOCK = threading.Lock()
_DL_ACTIVE = {"on": False}

BOOT_CFG = cfgmod.load()
QUEUE = qm.QueueManager(cfgmod.out_dir_path(BOOT_CFG),
                        pause_seconds=float(BOOT_CFG.get("pause_seconds", 4.0)))

MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
}

# Nur diese Ordner werden statisch ausgeliefert (server/, desktop/, tools/ bleiben unsichtbar).
STATIC_DIRS = {"css", "js", "data", "assets", "config"}


def _track_json(t: sc.Track) -> dict:
    return {
        "id": t.id,
        "title": t.title,
        "artist": t.artist,
        "handle": t.handle,
        "model": t.model,
        "tags": t.tags,
        "duration": t.duration,
        "image_url": t.image_url,
        "audio_format": t.audio_format,
        "is_public": t.is_public,
        "created_at": t.created_at,
        "lyrics": t.lyrics,
        "has_stem": t.has_stem,
    }


def _auth_for(cfg: dict, source_pref: str) -> str:
    """Auth der ausgewählten Quelle; sonst die globale source_auth."""
    for s in cfg.get("sources") or []:
        if isinstance(s, dict) and str(s.get("id")) == str(source_pref):
            return str(s.get("auth") or "")
    return str(cfg.get("source_auth") or "")


def _backend_status() -> dict:
    return {
        "ok": True,
        "running": True,
        "self": True,
        "managed": bool(MANAGED),
        "pid": os.getpid(),
        "port": PORT,
        "version": sc.APP_VERSION,
        "ffmpeg": bool(sc.ffmpeg_path()),
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "SunoDownloader/1.6"

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))

    # ---------- Antworten ----------
    def _send_json(self, code: int, obj: dict) -> None:
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")

    def _read_body(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0:
            return {}
        raw = self.rfile.read(n)
        try:
            return json.loads(raw.decode("utf-8", "replace"))
        except Exception:
            return {}

    def _send_file(self, path: Path, ctype: str | None = None) -> None:
        try:
            data = path.read_bytes()
        except OSError:
            self._send_json(404, {"ok": False, "error": "datei nicht gefunden"})
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype or MIME.get(path.suffix.lower(), "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    # ---------- Statische Web-Edition ----------
    def _serve_static(self, path: str) -> bool:
        if path in ("/", "/index.html"):
            if INDEX.is_file():
                self._send_file(INDEX)
                return True
            self._send_json(404, {"ok": False, "error": "index.html nicht gefunden"})
            return True
        if path == "/favicon.ico":
            self._send_file(ROOT / "assets" / "icon-512.png", "image/x-icon")
            return True

        rel = path.lstrip("/")
        parts = rel.split("/", 1)
        if len(parts) != 2 or parts[0] not in STATIC_DIRS:
            return False
        sub = parts[1]
        if ".." in sub.split("/") or sub.startswith("/"):
            return False
        target = (ROOT / rel).resolve()
        try:
            target.relative_to(ROOT.resolve())
        except ValueError:
            return False
        if not target.is_file():
            return False
        self._send_file(target)
        return True

    # ---------- GET ----------
    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            self._api_get(path)
            return
        if self._serve_static(path):
            return
        self._send_json(404, {"ok": False, "error": "not found"})

    def _api_get(self, path: str) -> None:
        if path == "/api/health":
            cfg = cfgmod.load()
            self._send_json(200, {
                "ok": True,
                "version": sc.APP_VERSION,
                "ffmpeg": bool(sc.ffmpeg_path()),
                "sources": [s.get("id") for s in cfgmod.public_sources()],
                "backend": _backend_status(),
                "source_auth_set": bool(cfg.get("source_auth")),
            })
            return
        if path == "/api/probe":
            self._send_json(200, {"ok": True, "ffmpeg": bool(sc.ffmpeg_path())})
            return
        if path == "/api/queue":
            self._send_json(200, {"ok": True, **QUEUE.snapshot()})
            return
        if path == "/api/version":
            self._send_json(200, {"ok": True, "version": sc.APP_VERSION})
            return
        if path == "/api/config":
            self._send_json(200, {"ok": True, **cfgmod.api_payload()})
            return
        if path == "/api/dlprogress":
            with _DL_LOCK:
                snap = dict(DL_PROGRESS)
            self._send_json(200, {"ok": True, **snap})
            return
        if path == "/api/file":
            qs = parse_qs(urlparse(self.path).query)
            want = (qs.get("path") or [""])[0]
            try:
                base = cfgmod.out_dir_path(cfgmod.load())
                target = (base / want).resolve() if not os.path.isabs(want) else Path(want).resolve()
                if base.resolve() != target and base.resolve() not in target.parents:
                    raise ValueError("outside")
                self._send_file(target)
            except Exception:
                self._send_json(404, {"ok": False, "error": "datei nicht gefunden"})
            return
        if path == "/api/fs/list":
            qs = parse_qs(urlparse(self.path).query)
            raw = (qs.get("path") or [""])[0]
            try:
                base = Path(raw).expanduser() if raw else Path.home()
                if not base.is_absolute():
                    base = Path.cwd() / base
                base = base.resolve()
                if not base.exists():
                    raise ValueError("Ordner existiert nicht")
                if not base.is_dir():
                    raise ValueError("Kein Ordner")
                parent = base.parent if base.parent != base else None
                dirs = []
                for entry in sorted(base.iterdir(), key=lambda p: p.name.lower()):
                    if entry.is_dir():
                        dirs.append({"name": entry.name, "path": str(entry)})
                self._send_json(200, {
                    "ok": True,
                    "path": str(base),
                    "parent": str(parent) if parent else None,
                    "dirs": dirs,
                })
            except Exception as e:  # noqa: BLE001
                self._send_json(400, {"ok": False, "error": str(e) or "Ordner nicht lesbar"})
            return
        if path == "/api/backend/status":
            self._send_json(200, _backend_status())
            return
        self._send_json(404, {"ok": False, "error": "not found"})

    # ---------- POST ----------
    def do_POST(self) -> None:
        path = urlparse(self.path).path
        body = self._read_body()
        try:
            if path == "/api/config":
                cur = cfgmod.load()
                incoming = body.get("config") if isinstance(body.get("config"), dict) else body
                cur.update({k: v for k, v in incoming.items() if k in cfgmod.DEFAULTS})
                saved = cfgmod.save(cur)
                QUEUE.pause_seconds = float(saved.get("pause_seconds", QUEUE.pause_seconds))
                try:
                    QUEUE.out_dir = cfgmod.out_dir_path(saved)
                except Exception:
                    pass
                self._send_json(200, {"ok": True, **cfgmod.api_payload()})
                return
            if path == "/api/resolve":
                link = str(body.get("link") or "")
                cfg = cfgmod.load()
                source = str(body.get("source") or cfg.get("source") or cfgmod.DEFAULTS["source"])
                auth = _auth_for(cfg, source)
                track = sc.fetch_track(link, auth=auth)
                self._send_json(200, {"ok": True, "track": _track_json(track)})
                return
            if path == "/api/download":
                link = str(body.get("link") or "")
                fmt = str(body.get("format") or "original").lower()
                if fmt not in ("original", "mp3", "wav", "mp4"):
                    self._send_json(400, {"ok": False, "error": "Format: original|mp3|wav|mp4"})
                    return
                cfg = cfgmod.load()
                out_dir = Path(body.get("out_dir") or cfgmod.out_dir_path(cfg)).expanduser()
                source = str(body.get("source") or cfg.get("source") or cfgmod.DEFAULTS["source"])
                auth = str(body.get("source_auth") or _auth_for(cfg, source))
                with _DL_LOCK:
                    DL_PROGRESS.update({"percent": 0, "bytes": 0, "total": 0,
                                        "phase": "download", "ts": __import__("time").time()})
                    _DL_ACTIVE["on"] = True

                def on_prog(done: int, total: int) -> None:
                    with _DL_LOCK:
                        if done == -2 and total == -2:
                            DL_PROGRESS["phase"] = "convert"
                            DL_PROGRESS["percent"] = 0
                            DL_PROGRESS["ts"] = __import__("time").time()
                            return
                        if DL_PROGRESS.get("phase") == "convert":
                            DL_PROGRESS["percent"] = max(0, min(100, int(done * 100 / max(total, 1))))
                            DL_PROGRESS["ts"] = __import__("time").time()
                            return
                        DL_PROGRESS["bytes"] = done
                        DL_PROGRESS["total"] = total
                        if total > 0:
                            DL_PROGRESS["percent"] = int(done * 60 / total)
                        DL_PROGRESS["ts"] = __import__("time").time()

                track = sc.fetch_track(link, auth=auth)
                res = sc.save_track(
                    track, out_dir, fmt=fmt,
                    with_cover=bool(body.get("cover", cfg.get("cover_tags"))) and bool(body.get("with_cover", True)),
                    mp3_bitrate=int(body.get("mp3_bitrate") or cfg.get("mp3_bitrate", 320)),
                    source_pref=source,
                    custom_source=str(cfg.get("custom_source") or ""),
                    with_lyrics=bool(body.get("with_lyrics", True)),
                    auth=auth,
                )
                with _DL_LOCK:
                    DL_PROGRESS["percent"] = 100
                    DL_PROGRESS["phase"] = "done"
                    _DL_ACTIVE["on"] = False
                self._send_json(200, {"ok": True, "track": _track_json(track), "result": res})
                return
            if path == "/api/queue/add":
                links = body.get("links")
                if isinstance(links, str):
                    links = [x.strip() for x in links.splitlines() if x.strip()]
                if not links:
                    one = str(body.get("link") or "")
                    links = [one] if one else []
                fmt = str(body.get("format") or "original").lower()
                if fmt not in ("original", "mp3", "wav", "mp4"):
                    self._send_json(400, {"ok": False, "error": "Format: original|mp3|wav|mp4"})
                    return
                if not links:
                    self._send_json(400, {"ok": False, "error": "Keine Links übergeben."})
                    return
                cfg = cfgmod.load()
                source = str(body.get("source") or cfg.get("source") or cfgmod.DEFAULTS["source"])
                auth = str(body.get("source_auth") or _auth_for(cfg, source))
                expanded: dict[str, int] = {}
                expanded_links = list(links)
                for ln in list(links):
                    low = ln.lower()
                    if "/playlist/" in low or "/@" in low:
                        ids = sc.expand_playlist(ln)
                        if not ids:
                            self._send_json(400, {"ok": False,
                                                 "error": f"Keine Songs in dieser Playlist/Profil-Seite gefunden: {ln}"})
                            return
                        expanded[ln] = len(ids)
                        expanded_links = [x for x in expanded_links if x != ln]
                        expanded_links.extend(f"https://suno.com/song/{i}" for i in ids)
                for ln in expanded_links:
                    try:
                        sc.normalize_link(ln)
                    except sc.SunoError as e:
                        self._send_json(400, {"ok": False, "error": str(e)})
                        return
                added = []
                for ln in expanded_links:
                    job = QUEUE.add(
                        ln, fmt=fmt,
                        with_cover=bool(body.get("cover", cfg.get("cover_tags"))) and bool(body.get("with_cover", True)),
                        mp3_bitrate=int(body.get("mp3_bitrate") or cfg.get("mp3_bitrate", 320)),
                        source_pref=source,
                        custom_source=str(cfg.get("custom_source") or ""),
                        with_lyrics=bool(body.get("with_lyrics", True)),
                        max_attempts=int(body.get("max_attempts") or 3),
                        auth=auth,
                    )
                    added.append(job.id)
                self._send_json(200, {"ok": True, "added": added, "expanded": expanded,
                                     "queue": QUEUE.snapshot()})
                return
            if path == "/api/queue/cancel":
                n = QUEUE.cancel(body.get("id"))
                self._send_json(200, {"ok": True, "cancelled": n, "queue": QUEUE.snapshot()})
                return
            if path == "/api/queue/clear":
                n = QUEUE.clear_finished()
                self._send_json(200, {"ok": True, "removed": n, "queue": QUEUE.snapshot()})
                return
            if path == "/api/backend/start":
                # Im reinen Web-Modus ist dieser Server bereits das Backend.
                # Im Desktop-Build uebernehmen start/stop den IPC-Weg (Electron).
                self._send_json(200, {
                    "ok": True,
                    "already": True,
                    "supported": True,
                    "message": "Backend läuft bereits (dieser Server).",
                    "backend": _backend_status(),
                })
                return
            if path == "/api/backend/stop":
                if MANAGED:
                    def _bye() -> None:
                        import time as _t
                        _t.sleep(0.25)
                        os._exit(0)
                    threading.Thread(target=_bye, daemon=True).start()
                    self._send_json(200, {"ok": True, "stopped": True,
                                         "message": "Backend wird beendet."})
                    return
                self._send_json(200, {
                    "ok": False,
                    "supported": False,
                    "error": "Der Web-Server kann sich nicht selbst beenden. "
                             "Im Desktop-Build ist Stopp über die Oberfläche verfügbar.",
                })
                return
            self._send_json(404, {"ok": False, "error": "not found"})
        except sc.SunoError as e:
            self._send_json(400, {"ok": False, "error": str(e)})
        except Exception as e:  # unerwartet
            traceback.print_exc()
            self._send_json(500, {"ok": False, "error": f"Interner Fehler: {e}"})

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()


def main() -> None:
    global MANAGED, PORT, HOST
    ap = argparse.ArgumentParser(description="Suno Downloader – Web-Edition + Backend")
    ap.add_argument("--port", type=int, default=8777)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--managed", action="store_true",
                    help="Als vom Desktop gemanagtes Backend betreiben (Stop erlaubt).")
    args = ap.parse_args()
    MANAGED = bool(args.managed)
    HOST = args.host
    PORT = args.port

    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    print(f"Suno Downloader {sc.APP_VERSION} läuft auf http://{HOST}:{srv.server_port}")
    print(f"Web-Edition: {ROOT}")
    print(f"Downloads:   {cfgmod.out_dir_path(cfgmod.load())}")
    print(f"ffmpeg:      {'gefunden' if sc.ffmpeg_path() else 'NICHT gefunden (MP3/WAV deaktiviert)'}")
    print("Beenden mit Strg+C.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nbeendet.")
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()