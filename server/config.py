"""Konfiguration fuer den Suno Downloader (config.json neben der App).

Alles, was der Nutzer im Options-Overlay einstellt, landet hier und gilt
sowohl fuer Einzel-Downloads als auch fuer die Warteschlange:

    mp3_bitrate     128 | 192 | 256 | 320 (kbps)
    cover_tags      Cover + Tags einbetten (bool)
    source          "mureka" (Standard) | "auto" | "sunodownload" | "custom"
    custom_source   eigene Basis-URL (z.B. https://mein-proxy.example/api/suno)
    pause_seconds   Pause zwischen Queue-Jobs
    out_dir         Zielordner fuer Downloads (leer = Standard "downloads" neben der App)
    SUNO_CONFIG     optional: Pfad fuer config.json (gepackte Desktop-Apps: userData)
    SUNO_OUT_DIR    optional: Download-Ordner (gepackte Desktop-Apps: Benutzer-Downloads)
    language        "de" (Standard) | "en"

Die Datei wird beim ersten Start mit Defaults angelegt. Fehlerhafte oder
fehlende Felder fallen still auf die Defaults zurueck (nie ein Absturz).
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import sys as _sys


def _base_dir() -> Path:
    """Ordner fuer config.json: in der Exe neben der Exe, sonst neben config.py."""
    if getattr(_sys, "frozen", False):
        return Path(_sys.executable).resolve().parent
    return Path(__file__).resolve().parent


APP_DIR = _base_dir()
CONFIG_PATH = Path(os.environ.get("SUNO_CONFIG") or (APP_DIR / "config.json"))

# --- feste Auswahllisten (werden auch von der UI gelesen) -------------------
MP3_BITRATES = [128, 192, 256, 320]

# Quellen: id -> {label, description, kind}
SOURCES = [
    {
        "id": "mureka",
        "label": "murekadownloader.com",
        "desc": "Öffentlicher Proxy, Standard; kein Konto, keine Credits",
    },
    {
        "id": "auto",
        "label": "Automatisch",
        "desc": "mureka → sunodownload.io (erste brauchbare öffentliche Quelle gewinnt)",
    },
    {
        "id": "sunodownload",
        "label": "sunodownload.io",
        "desc": "Öffentlicher Proxy, Fallback; Rate-Limit 16/min",
    },
    {
        "id": "custom",
        "label": "Eigene Quelle (URL)",
        "desc": "Eigener Proxy/Endpunkt; unten die Basis-URL eintragen",
    },
]

LANGUAGES = ["en", "de"]

DEFAULTS = {
    "mp3_bitrate": 320,
    "cover_tags": True,
    "auto_lyrics": True,
    "auto_cover": True,
    "source": "mureka",
    "sources": [],
    "local_backend": "",
    "local_port": 0,
    "custom_source": "",
    "source_auth": "",
    "pause_seconds": 4.0,
    "out_dir": "",
    "language": "de",
}


def _clean(cfg: dict, existing_sources=None, existing_auth: str = "") -> dict:
    out = dict(DEFAULTS)
    if not isinstance(cfg, dict):
        return out

    try:
        br = int(cfg.get("mp3_bitrate", DEFAULTS["mp3_bitrate"]))
        out["mp3_bitrate"] = br if br in MP3_BITRATES else DEFAULTS["mp3_bitrate"]
    except (TypeError, ValueError):
        pass

    out["cover_tags"] = bool(cfg.get("cover_tags", DEFAULTS["cover_tags"]))
    out["auto_lyrics"] = bool(cfg.get("auto_lyrics", DEFAULTS["auto_lyrics"]))
    out["auto_cover"] = bool(cfg.get("auto_cover", DEFAULTS["auto_cover"]))

    src = str(cfg.get("source") or DEFAULTS["source"]).strip().lower()
    valid = {s["id"] for s in SOURCES}
    # Eigene Quellen-ids sind ebenfalls gueltig
    for own in (cfg.get("sources") or []):
        if isinstance(own, dict) and own.get("id"):
            valid.add(str(own["id"]).lower())
    out["source"] = src if src in valid else DEFAULTS["source"]

    custom = str(cfg.get("custom_source") or "").strip()
    if custom and not custom.startswith(("http://", "https://")):
        custom = "https://" + custom
    out["custom_source"] = custom

    # Auth der ausgewählten Quelle (Cookie / Authorization / X-API-Key).
    # Nie geloggt, nur beim Request an die Quelle verwendet.
    # Fehlt der Schlüssel in der Anfrage, bleibt der gespeicherte Wert erhalten:
    # so überschreibt ein Client, der die Auth nicht anfasst, sie nicht.
    if "source_auth" in cfg:
        auth = str(cfg.get("source_auth") or "").strip()
    else:
        auth = str(existing_auth or "").strip()
    out["source_auth"] = auth[:4000]

    try:
        p = float(cfg.get("pause_seconds", DEFAULTS["pause_seconds"]))
        out["pause_seconds"] = max(0.0, min(p, 60.0))
    except (TypeError, ValueError):
        pass

    lang = str(cfg.get("language") or DEFAULTS["language"]).strip().lower()
    out["language"] = lang if lang in LANGUAGES else DEFAULTS["language"]

    # Zielordner: leer = Standard; sonst als Pfad uebernehmen (nicht erzwungen existierend)
    out_dir = str(cfg.get("out_dir") or "").strip()
    out["out_dir"] = out_dir

    # Eigene Quellen (Liste von {id,label,url,kind}) bereinigen.
    # existing_sources erlaubt, beim Speichern ein nicht gesendetes Auth-Feld
    # zu erhalten (siehe _clean_sources).
    out["sources"] = _clean_sources(cfg.get("sources"), existing_sources)

    # Lokales eigenes Backend (optional): Basis-URL + Port
    lb = str(cfg.get("local_backend") or "").strip()
    if lb and not lb.startswith(("http://", "https://")):
        lb = "http://" + lb
    out["local_backend"] = lb
    try:
        lp = int(cfg.get("local_port") or 0)
        out["local_port"] = lp if 0 <= lp <= 65535 else 0
    except (TypeError, ValueError):
        out["local_port"] = 0

    return out


def _clean_sources(raw, existing_sources=None) -> list[dict]:
    """Eigene Quellen pruefen: nur http(s)-URLs, eindeutige ids, max 20 Eintraege.

    Enthaelt ein Eintrag keinen "auth"-Schluessel, wird das gespeicherte Auth
    derselben id uebernommen (falls vorhanden). So kann die UI Einstellungen
    speichern, ohne eine bereits gespeicherte Auth erneut senden zu muessen -
    und ohne sie an den Client zu geben.
    """
    res: list[dict] = []
    if not isinstance(raw, list):
        return res
    for item in raw:
        if not isinstance(item, dict):
            continue
        url = str(item.get("url") or "").strip()
        if not url:
            continue
        if not url.startswith(("http://", "https://")):
            url = "https://" + url
        label = str(item.get("label") or "").strip() or url.split("/")[2][:40]
        sid = str(item.get("id") or "").strip().lower()
        if not sid:
            sid = "own-" + str(abs(hash(url)) % 100000)
        kind = str(item.get("kind") or "custom").strip().lower()
        if kind not in ("custom", "sunodownload", "localbackend"):
            kind = "custom"
        if any(x["id"] == sid for x in res):
            continue
        if "auth" in item:
            auth = str(item.get("auth") or "").strip()[:4000]
        elif existing_sources:
            match = None
            for old in existing_sources:
                if isinstance(old, dict) and str(old.get("id", "")).lower() == sid:
                    match = old
                    break
            auth = str(match.get("auth") or "").strip()[:4000] if match else ""
        else:
            auth = ""
        res.append({
            "id": sid,
            "label": label[:60],
            "url": url,
            "kind": kind,
            "auth": auth,
        })
        if len(res) >= 20:
            break
    return res


def all_sources(cfg: dict | None = None) -> list[dict]:
    """Fest eingebaute Quellen + eigene Quellen + lokales Backend (falls gesetzt)."""
    c = cfg if isinstance(cfg, dict) else load()
    out = []
    for s in SOURCES:
        d = dict(s)
        d.setdefault("auth", "")
        out.append(d)
    for own in c.get("sources") or []:
        out.append({
            "id": own.get("id", ""),
            "label": own.get("label", own.get("url", "")),
            "desc": own.get("url", ""),
            "url": own.get("url", ""),
            "kind": own.get("kind", "custom"),
            "auth": str(own.get("auth") or ""),
            "own": True,
        })
    lb = str(c.get("local_backend") or "").strip()
    if lb:
        out.append({
            "id": "localbackend",
            "label": "Lokales Backend (eigener Server)",
            "desc": lb,
            "url": lb,
            "kind": "localbackend",
            "own": False,
        })
    return out


def out_dir_path(cfg: dict | None = None) -> Path:
    """Liefert den effektiven Download-Ordner (config out_dir oder Standard downloads/)."""
    c = cfg if isinstance(cfg, dict) else load()
    env_out = str(os.environ.get("SUNO_OUT_DIR") or "").strip()
    if env_out:
        try:
            return Path(env_out).expanduser()
        except Exception:  # noqa: BLE001
            pass
    raw = str(c.get("out_dir") or "").strip()
    if raw:
        try:
            return Path(raw).expanduser()
        except Exception:  # noqa: BLE001
            pass
    return APP_DIR / "downloads"


def load() -> dict:
    """Liest config.json (oder Defaults)."""
    try:
        raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raw = {}
    return _clean(raw)


def _stored_sources() -> list:
    """Liest die gespeicherten Eigenen Quellen (fuer Auth-Erhalt bei Teilsaves)."""
    try:
        raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if isinstance(raw, dict) and isinstance(raw.get("sources"), list):
        return raw["sources"]
    return []


def _stored_global_auth() -> str:
    """Liest den gespeicherten globalen Auth-Wert (fuer Teilsaves)."""
    try:
        raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    if isinstance(raw, dict):
        return str(raw.get("source_auth") or "").strip()[:4000]
    return ""


def save(cfg: dict) -> dict:
    """Schreibt config.json und gibt die bereinigte Fassung zurueck."""
    clean = _clean(cfg, _stored_sources(), _stored_global_auth())
    try:
        CONFIG_PATH.write_text(
            json.dumps(clean, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    except OSError:
        pass
    return clean


def public_config(cfg: dict | None = None) -> dict:
    """Konfiguration fuer die UI - ohne Auth-Strings, aber mit vorhanden-Flag."""
    c = _clean(cfg) if cfg is not None else load()
    out = dict(c)
    # Den Wert gar nicht liefern: Clients, die die Config unveraendert
    # zurueckspeichern, wuerden sonst eine leere Auth als "leeren" interpretieren.
    # Das Flag genuegt, ob eine Auth gespeichert ist.
    out.pop("source_auth", None)
    out["source_auth_set"] = bool(c.get("source_auth"))
    sources = []
    for s in (c.get("sources") or []):
        d = dict(s)
        d["auth_set"] = bool(d.get("auth"))
        # Auth nicht senden und beim Rueckspeichern nicht als "leer" wuerfen.
        d.pop("auth", None)
        sources.append(d)
    out["sources"] = sources
    return out


def public_sources(cfg: dict | None = None) -> list[dict]:
    """Quellenliste fuer die UI - ohne Auth-Strings, mit auth_set-Flag."""
    c = cfg if isinstance(cfg, dict) else load()
    out = []
    for s in all_sources(c):
        d = dict(s)
        if d.get("own"):
            d["auth_set"] = bool(d.get("auth"))
        # Auth weder senden noch als "leer" zurueckspiellen.
        d.pop("auth", None)
        out.append(d)
    return out


def api_payload() -> dict:
    """Alles, was die UI braucht: aktueller Stand + Auswahllisten (ohne Secrets)."""
    return {
        "config": public_config(),
        "mp3_bitrates": MP3_BITRATES,
        "languages": LANGUAGES,
        "sources": public_sources(),
        "config_path": str(CONFIG_PATH),
    }
