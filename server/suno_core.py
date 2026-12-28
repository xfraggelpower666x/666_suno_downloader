"""Suno Downloader — Kernlogik (nur Standardbibliothek).

Kette:
  1. Geteilten Link normalisieren (/s/..., /song/<id>, /playlist/<id>, /hook/<id>)
  2. Metadaten holen (Suno-Clip-API, oeffentlich, KEIN Konto/Token)
  3. Audio nur über die gewählte öffentliche Quelle/Proxy (kein Direktdownload)
  4. Optional ffmpeg: MP3 320 / WAV + Tags + Cover
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlparse


# --- unsichtbare Subprozesse (Windows): kein schwarzes Konsolenfenster -------
def _hidden_kwargs() -> dict:
    """Zusatzargumente fuer subprocess, damit kein Fenster aufblitzt (Windows)."""
    if os.name != "nt":
        return {}
    kw: dict = {}
    try:
        kw["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    except Exception:  # noqa: BLE001
        pass
    try:
        si = subprocess.STARTUPINFO()
        si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        si.wShowWindow = 0  # SW_HIDE
        kw["startupinfo"] = si
    except Exception:  # noqa: BLE001
        pass
    return kw


def _run_hidden(args, **kwargs):
    """subprocess.run ohne Konsolenfenster."""
    kwargs.update(_hidden_kwargs())
    return subprocess.run(args, **kwargs)


def _popen_hidden(args, **kwargs):
    """subprocess.Popen ohne Konsolenfenster."""
    kwargs.update(_hidden_kwargs())
    return subprocess.Popen(args, **kwargs)

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"
)
CLIP_API = "https://studio-api.prod.suno.com/api/clip/{cid}"
MUREKA_RESOLVE = "https://murekadownloader.com/api/suno/download?url={url}"
MUREKA_SOURCE = "https://murekadownloader.com/api/suno/source?songId={sid}&filename={fn}"
# Zweite oeffentliche Quelle (kein Login/Konto): liefert das MP4/Opus direkt per POST.
SUNODL_RESOLVE = "https://sunodownload.io/api/suno/download/?url={url}&format={fmt}"
SUNODL_POST = "https://sunodownload.io/api/suno/download/"
SUNODL_VIDEO_POST = "https://sunodownload.io/api/suno/download-video/"
SUNODL_SOURCE = "https://sunodownload.io/api/suno/source/?songId={sid}&filename={fn}"

APP_VERSION = "1.5.4"
TIMEOUT = 30
DOWNLOAD_TIMEOUT = 300

SUNO_HOSTS = {"suno.com", "www.suno.com", "suno.ai", "www.suno.ai"}
UUID_RE = re.compile(
    r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.IGNORECASE
)


class SunoError(Exception):
    """Benutzerfreundlicher Fehler mit klarer Ursache."""


# Optionaler Fortschritts-Callback: (geladene Bytes, erwartete Bytes oder 0)
ProgressFn = "Callable[[int, int], None]"


@dataclass
class Track:
    id: str
    title: str = ""
    artist: str = ""
    handle: str = ""
    model: str = ""
    tags: str = ""
    duration: float | None = None
    image_url: str = ""
    audio_url: str = ""
    audio_format: str = "m4a"
    is_public: bool = True
    created_at: str = ""
    lyrics: str = ""
    prompt: str = ""
    has_stem: bool = False
    raw: dict = field(default_factory=dict, repr=False)


# --- Auth fuer Quellen (Cookie / Authorization / X-API-Key) --------------------
# Die Auth-Strings kommen aus der UI ("Cookie: ... | Authorization: ...") und
# werden pro Thread gesetzt. Kein Logging, keine Persongeschichte.
_AUTH = threading.local()


def _parse_auth(auth: str) -> dict:
    headers: dict[str, str] = {}
    if not auth:
        return headers
    for line in str(auth).splitlines():
        line = line.strip()
        if not line or ":" not in line:
            continue
        key, value = line.split(":", 1)
        key = key.strip().lower()
        value = value.strip()
        if not key or not value:
            continue
        if key == "cookie":
            headers["cookie"] = value
        elif key in ("authorization", "x-api-key", "x-auth-token", "api-key"):
            headers[key] = value
    return headers


def set_auth(auth: str) -> None:
    _AUTH.headers = _parse_auth(auth)


def clear_auth() -> None:
    _AUTH.headers = {}


def _auth_headers() -> dict:
    return dict(getattr(_AUTH, "headers", {}) or {})


def _req(url: str, method: str = "GET", headers: dict | None = None, timeout: int = TIMEOUT):
    h = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    h.update(_auth_headers())
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, method=method, headers=h)
    try:
        return urllib.request.urlopen(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        raise SunoError(f"HTTP {e.code} bei {url.split('?')[0]}") from e
    except urllib.error.URLError as e:
        raise SunoError(f"Netzwerkfehler: {e.reason}") from e


def _get_json(url: str) -> dict:
    with _req(url) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


SHARED_LINK_PATH_RE = re.compile(r"^/(?:s|song|playlist|hook)(?:/|$)", re.I)


def normalize_link(raw: str) -> str:
    """Akzeptiert nur geteilte Suno-Links (/s/, /song/, /playlist/, /hook/)."""
    s = (raw or "").strip().strip('"\'<>')
    if not s:
        raise SunoError("Bitte einen geteilten Suno-Link eingeben.")
    if not s.startswith("http"):
        if re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", s, re.I):
            raise SunoError(
                "Reine Song-IDs werden nicht mehr unterstützt. "
                "Nutze einen geteilten Link (/s/, /song/, /playlist/, /hook/)."
            )
        s = "https://" + s
    u = urlparse(s)
    host = u.netloc.lower()
    if host not in SUNO_HOSTS:
        raise SunoError(f"Nur Suno-Links werden unterstützt (erkannt: {host or 'kein Host'}).")
    if not SHARED_LINK_PATH_RE.match(u.path or ""):
        raise SunoError(
            "Nur geteilte Links (/s/…, /song/…, /playlist/…, /hook/…) werden unterstützt. "
            "Reine Song-IDs und Nicht-Song-Pfade sind ausgeschlossen."
        )
    return s


UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)


def extract_song_ids_from_html(html: str) -> list[str]:
    """Sammelt Song-UUIDs aus einer oeffentlichen Suno-Seite (Profil/Playlist).

    Filtert Nicht-Song-UUIDs (User-IDs, Playlist-IDs) heraus, indem nur UUIDs
    akzeptiert werden, die als Clip existieren (Clip-API 200).
    Kandidaten: /song/<uuid>-Links und rohe UUIDs (max. 60 Kandidaten).
    """
    cands: list[str] = []
    for m in re.finditer(r"/song/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})", html, re.I):
        cands.append(m.group(1).lower())
    for m in UUID_RE.finditer(html):
        cands.append(m.group(0).lower())
    seen: list[str] = []
    for v in cands:
        if v in seen:
            continue
        if len(seen) >= 60:
            break
        try:
            _get_json(f"https://studio-api.prod.suno.com/api/clip/{v}")
            seen.append(v)
        except SunoError:
            continue
    return seen


def expand_playlist(link: str) -> list[str]:
    """Gewinnt aus einer oeffentlichen Playlist-/Profil-URL alle Song-IDs.

    Zwei Wege, beide rein oeffentlich (kein Login, kein Konto, kein Token):
    1. Playlist-API  studio-api.prod.suno.com/api/playlist/<id>  -> liefert alle
       Clips inkl. Paginierung (num_total_results) - der zuverlaessige Weg.
    2. Fallback: HTML der Seite laden und UUIDs sammeln (bisheriges Verhalten).
    """
    pid = extract_id_from_url(link)
    if pid and "/playlist/" in link.lower():
        ids = _playlist_ids_via_api(pid)
        if ids:
            return ids
    try:
        req = urllib.request.Request(link, headers={"User-Agent": USER_AGENT, "Accept": "text/html"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            html = r.read().decode("utf-8", "replace")
    except Exception:  # noqa: BLE001
        return []
    return extract_song_ids_from_html(html)


def _playlist_ids_via_api(playlist_id: str) -> list[str]:
    """Alle Clip-IDs einer oeffentlichen Playlist ueber die oeffentliche API holen.

    Kein Token: der Endpunkt antwortet fuer oeffentliche Playlists mit 200.
    Gibt [] zurueck, wenn die Playlist privat/nicht vorhanden ist.
    """
    out: list[str] = []
    seen: set[str] = set()
    base = f"https://studio-api.prod.suno.com/api/playlist/{playlist_id}"
    page = 1
    total = None
    while page <= 40:  # Sicherheitsgrenze
        url = base if page == 1 else f"{base}?page={page}"
        try:
            j = _get_json(url)
        except SunoError:
            break
        clips = j.get("playlist_clips") or []
        if total is None:
            total = int(j.get("num_total_results") or 0)
        if not clips:
            break
        for entry in clips:
            clip = entry.get("clip") if isinstance(entry, dict) else None
            cid = (clip or {}).get("id") or (entry.get("id") if isinstance(entry, dict) else None)
            if cid and cid not in seen:
                seen.add(cid)
                out.append(cid)
        if total and len(out) >= total:
            break
        page += 1
    return out


def extract_id_from_url(url: str) -> str | None:
    m = UUID_RE.search(url)
    return m.group(0) if m else None


def resolve_song_id(link: str) -> str:
    """Geteilten Link -> Song-ID. Folgt Redirects (Kurzlink /s/... -> /song/<id>)."""
    url = normalize_link(link)
    cid = extract_id_from_url(url)
    if cid:
        return cid
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            final = r.geturl()
    except urllib.error.HTTPError as e:
        final = getattr(e, "url", "") or ""
        if e.code in (404, 410):
            raise SunoError(
                "Link nicht auflösbar (404/410). Song gelöscht, privat oder Link abgelaufen."
            ) from e
        raise SunoError(f"Link konnte nicht aufgelöst werden (HTTP {e.code}).") from e
    except urllib.error.URLError as e:
        raise SunoError(f"Netzwerkfehler beim Auflösen: {e.reason}") from e
    cid = extract_id_from_url(final)
    if not cid:
        raise SunoError(
            "In der Ziel-URL steckt keine Song-ID. Ist das ein Song-Link (kein Profil/Playlist)?"
        )
    return cid


def _pick_audio(clip: dict) -> tuple[str, str]:
    media = clip.get("media_urls") or []
    for m in media:
        u = (m or {}).get("url") or ""
        if u:
            ext = Path(u.split("?")[0]).suffix.lower().lstrip(".")
            return u, (ext or "m4a")
    au = clip.get("audio_url") or ""
    if au and "forbidden" not in au:
        ext = Path(au.split("?")[0]).suffix.lower().lstrip(".")
        return au, (ext or "mp3")
    return "", ""


def _fetch_track_impl(link: str) -> Track:
    cid = resolve_song_id(link)
    clip = _get_json(CLIP_API.format(cid=cid))
    if not isinstance(clip, dict) or not clip.get("id"):
        raise SunoError("Clip-API lieferte keine verwertbaren Daten.")
    if clip.get("is_trashed"):
        raise SunoError("Dieser Song ist gelöscht (trashed).")
    # Geteilte Links sind auch privat erlaubt: keine öffentlich-only-Prufung.
    audio_url, fmt = _pick_audio(clip)
    meta = clip.get("metadata") or {}
    dur = clip.get("duration") or meta.get("duration")
    return Track(
        id=clip["id"],
        title=(clip.get("title") or "Unbenannt").strip(),
        artist=(clip.get("display_name") or "").strip(),
        handle=(clip.get("handle") or "").strip(),
        model=(clip.get("model_name") or clip.get("major_model_version") or "").strip(),
        tags=(meta.get("tags") or "").strip(),
        duration=float(dur) if dur else None,
        image_url=clip.get("image_large_url") or clip.get("image_url") or "",
        audio_url=audio_url,
        audio_format=fmt or "m4a",
        is_public=bool(clip.get("is_public", True)),
        created_at=clip.get("created_at") or "",
        lyrics=(meta.get("prompt") or "").strip(),
        prompt=(meta.get("prompt") or "").strip(),
        has_stem=bool(meta.get("has_stem")),
        raw=clip,
    )


def fetch_track(link: str, auth: str = "") -> Track:
    """Track aufloesen mit optionaler Auth fuer die Quelle."""
    set_auth(auth)
    try:
        return _fetch_track_impl(link)
    finally:
        clear_auth()


def safe_name(s: str, maxlen: int = 120) -> str:
    s = (s or "").strip()
    s = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", s)
    s = re.sub(r"\s+", " ", s).strip(" .")
    return s[:maxlen] or "Suno song"


def ffmpeg_path() -> str | None:
    return shutil.which("ffmpeg")


def ffprobe_path() -> str | None:
    return shutil.which("ffprobe")


def is_readable_audio(path: Path) -> bool:
    """True, wenn ffprobe die Datei als Audio mit Dauer lesen kann."""
    exe = ffprobe_path()
    if not exe:
        return True
    try:
        r = _run_hidden(
            [exe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
            capture_output=True, text=True, timeout=120,
        )
    except Exception:
        return False
    out = (r.stdout or "").strip()
    try:
        return r.returncode == 0 and float(out) > 0
    except ValueError:
        return False


def _req_retry(url: str, timeout: int = DOWNLOAD_TIMEOUT, tries: int = 6) -> urllib.request.addinfourl:
    """GET mit Backoff bei 429 (Proxy hat ein Rate-Limit)."""
    import time

    last: SunoError | None = None
    for i in range(tries):
        try:
            return _req(url, timeout=timeout)
        except SunoError as e:
            last = e
            msg = str(e)
            if "429" not in msg:
                raise
            time.sleep(min(2 * (i + 1), 15))
    raise last  # type: ignore[misc]


def download_file(url: str, dest: Path, progress: "ProgressFn | None" = None) -> int:
    """Laedt eine URL in eine Datei. progress(done_bytes, total_bytes|0) optional."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    total = 0
    with _req_retry(url, timeout=DOWNLOAD_TIMEOUT) as r, open(tmp, "wb") as f:
        try:
            expected = int(r.headers.get("Content-Length") or 0)
        except ValueError:
            expected = 0
        while True:
            chunk = r.read(256 * 1024)
            if not chunk:
                break
            f.write(chunk)
            total += len(chunk)
            if progress:
                progress(total, expected)
    if total == 0:
        tmp.unlink(missing_ok=True)
        raise SunoError("Download lieferte 0 Bytes.")
    os.replace(tmp, dest)
    return total


def mureka_resolve(link: str) -> dict:
    """Oeffentlicher Proxy: Link -> songId + title (kein Konto, kein Token)."""
    from urllib.parse import quote

    url = MUREKA_RESOLVE.format(url=quote(link, safe=""))
    return _get_json(url)


def mureka_download(song_id: str, filename: str, dest: Path) -> int:
    """Oeffentlicher Proxy liefert das MP4/M4A (Opus) - ohne Login, ohne Konto."""
    from urllib.parse import quote

    url = MUREKA_SOURCE.format(sid=quote(song_id, safe=""), fn=quote(filename, safe=""))
    return download_file(url, dest)


def sdl_resolve(link: str, fmt: str = "mp3") -> dict:
    """sunodownload.io: Link -> songId/title (oeffentlich, kein Konto)."""
    from urllib.parse import quote

    url = SUNODL_RESOLVE.format(url=quote(link, safe=""), fmt=fmt)
    return _get_json(url)


def sdl_download(link: str, fmt: str, filename: str, dest: Path, _tries: int = 3,
                 progress: "ProgressFn | None" = None) -> int:
    """sunodownload.io: POST liefert den MP4/Opus-Container (Stream) -> Datei.

    Bei 429 wird nach dem Reset-Fenster erneut versucht (max. 3 Versuche).
    """
    try:
        return _sdl_download_once(link, fmt, filename, dest, progress=progress)
    except SunoError as e:
        if "429" in str(e) and _tries > 1:
            import time

            time.sleep(3.0)
            return sdl_download(link, fmt, filename, dest, _tries - 1, progress=progress)
        raise


def _sdl_download_once(link: str, fmt: str, filename: str, dest: Path,
                       progress: "ProgressFn | None" = None) -> int:
    """Ein einzelner sunodownload.io-POST."""
    body = json.dumps({"url": link, "format": fmt, "filename": filename}).encode("utf-8")
    req = urllib.request.Request(
        SUNODL_POST,
        data=body,
        method="POST",
        headers={
            "User-Agent": USER_AGENT,
            "Content-Type": "application/json",
            "Accept": "*/*",
        },
    )
    for _k, _v in _auth_headers().items():
        req.add_header(_k, _v)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    total = 0
    try:
        with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT) as r, open(tmp, "wb") as f:
            try:
                expected = int(r.headers.get("Content-Length") or 0)
            except ValueError:
                expected = 0
            while True:
                chunk = r.read(256 * 1024)
                if not chunk:
                    break
                f.write(chunk)
                total += len(chunk)
                if progress:
                    progress(total, expected)
    except urllib.error.HTTPError as e:
        tmp.unlink(missing_ok=True)
        if e.code == 429:
            reset = e.headers.get("x-ratelimit-reset") if e.headers else None
            wait = 2.0
            if reset:
                try:
                    wait = max(1.0, (int(reset) / 1000.0) - __import__("time").time())
                except ValueError:
                    pass
            __import__("time").sleep(min(wait, 30.0))
            raise SunoError("HTTP 429 (Rate-Limit) bei sunodownload.io – bitte kurz warten.") from e
        raise SunoError(f"HTTP {e.code} bei {SUNODL_POST}") from e
    except urllib.error.URLError as e:
        tmp.unlink(missing_ok=True)
        raise SunoError(f"Netzwerkfehler: {e.reason}") from e
    if total == 0:
        tmp.unlink(missing_ok=True)
        raise SunoError("Download lieferte 0 Bytes.")
    os.replace(tmp, dest)
    return total


def sdl_video_download(link: str, filename: str, dest: Path,
                       progress: "ProgressFn | None" = None) -> int:
    """sunodownload.io: Video/MP4-Download (POST -> downloadUrl -> source)."""
    body = json.dumps({"url": link, "filename": filename}).encode("utf-8")
    req = urllib.request.Request(
        SUNODL_VIDEO_POST, data=body, method="POST",
        headers={"User-Agent": USER_AGENT, "Content-Type": "application/json", "Accept": "*/*"},
    )
    for _k, _v in _auth_headers().items():
        req.add_header(_k, _v)
    try:
        with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT) as r:
            j = json.loads(r.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        raise SunoError(f"HTTP {e.code} bei Video-Auflösung") from e
    dl = j.get("downloadUrl") or ""
    if not dl:
        raise SunoError("Video-Auflösung lieferte keine downloadUrl.")
    return download_file(dl, dest, progress=progress)


def convert_audio(src: Path, dest: Path, fmt: str, mp3_bitrate: int = 320,
                  progress: "Callable[[float], None] | None" = None) -> None:
    """Konvertiert mit ffmpeg. progress(frac 0..1) wird waehrend der Konvertierung
    aus `-progress pipe:1` gespeist (echter Fortschritt, keine Schaetzung)."""
    exe = ffmpeg_path()
    if not exe:
        raise SunoError(
            "ffmpeg nicht gefunden. Bitte ffmpeg installieren oder Original-Format wählen."
        )
    dest.parent.mkdir(parents=True, exist_ok=True)
    if fmt == "mp3":
        br = int(mp3_bitrate) if int(mp3_bitrate) in (128, 192, 256, 320) else 320
        args = [exe, "-y", "-i", str(src), "-vn", "-c:a", "libmp3lame", "-b:a", f"{br}k", str(dest)]
    elif fmt == "wav":
        args = [exe, "-y", "-i", str(src), "-vn", "-c:a", "pcm_s16le", str(dest)]
    else:
        shutil.copy2(src, dest)
        if progress:
            progress(1.0)
        return
    # Gesamtdauer der Quelldatei fuer die Prozentrechnung (ffprobe-frei: aus ffmpeg-Output)
    dur = _audio_duration(src)
    args += ["-progress", "pipe:1", "-nostats"]
    # WICHTIG: stderr in eine Datei umleiten (nicht PIPE) - sonst Deadlock, weil
    # ffmpeg den Pipe-Puffer fuellt, waehrend wir auf stdout warten.
    with tempfile.TemporaryDirectory(prefix="ffm_") as _td:
        err_path = Path(_td) / "stderr.txt"
        with open(err_path, "w", encoding="utf-8", errors="replace") as _errf:
            proc = _popen_hidden(args, stdout=subprocess.PIPE, stderr=_errf,
                                 text=True, bufsize=1)
            last_frac = 0.0
            assert proc.stdout is not None
            for line in proc.stdout:
                line = line.strip()
                if line.startswith("out_time_ms=") and dur > 0:
                    try:
                        ms = int(line.split("=", 1)[1] or 0)
                    except ValueError:
                        continue
                    frac = max(0.0, min(1.0, (ms / 1000.0) / dur))
                    if frac > last_frac:
                        last_frac = frac
                        if progress:
                            progress(frac)
                elif line == "progress=end":
                    break
            proc.wait(timeout=600)
        err = err_path.read_text(encoding="utf-8", errors="replace") if err_path.exists() else ""
    if proc.returncode != 0:
        raise SunoError(
            "ffmpeg-Fehler: "
            + (err.strip().splitlines()[-1] if err.strip() else "unbekannt")
        )
    if progress:
        progress(1.0)


def _audio_duration(path: Path) -> float:
    """Dauer in Sekunden ueber ffprobe ermitteln (0.0 wenn nicht verfuegbar)."""
    exe = ffmpeg_path()
    if not exe:
        return 0.0
    probe = str(Path(exe).with_name("ffprobe.exe")) if os.name == "nt" else str(Path(exe).with_name("ffprobe"))
    if not Path(probe).exists():
        probe = "ffprobe"
    try:
        out = _run_hidden(
            [probe, "-v", "error", "-show_entries", "format=duration",
             "-of", "default=nw=1:nk=1", str(path)],
            capture_output=True, text=True, timeout=30,
        )
        return float((out.stdout or "0").strip() or 0)
    except Exception:  # noqa: BLE001
        return 0.0


def embed_tags(audio: Path, track: Track, cover: Path | None = None) -> bool:
    exe = ffmpeg_path()
    if not exe:
        return False
    suffix = audio.suffix.lower()
    tmp = audio.with_name(audio.stem + "__tag" + suffix)
    args = [exe, "-y", "-i", str(audio)]
    if cover and cover.exists():
        args += ["-i", str(cover)]
    args += ["-map", "0:a"]
    if cover and cover.exists():
        args += ["-map", "1:v"]
    args += ["-c:a", "copy"]
    if cover and cover.exists():
        args += ["-c:v", "mjpeg", "-disposition:v:0", "attached_pic"]
    for k, v in (
        ("title", track.title),
        ("artist", track.artist or track.handle),
        ("album", "Suno"),
        ("comment", track.tags[:500]),
    ):
        if v:
            args += ["-metadata", f"{k}={v}"]
    args += [str(tmp)]
    proc = _run_hidden(args, capture_output=True, text=True, timeout=600)
    if proc.returncode == 0 and tmp.exists() and tmp.stat().st_size > 0:
        os.replace(tmp, audio)
        return True
    tmp.unlink(missing_ok=True)
    return False


def track_filename(track, number: int | None = None, ext: str = "mp3") -> str:
    """Dateiname nach 666SOUNDsDESIGn-Schema:

        NEON GRAVITY PRAYER - _ - 1 - _ - FRAGGEL © 666SOUNDsDESIGn 2026.mp3

    Aufbau:  <Titel> - _ - <Nummer> - _ - <Artist>
    Die Nummer ist der laufende Zaehler pro Titel (1, 2, 3 ...) und macht
    mehrfache Downloads derselben Nummer unterscheidbar.
    """
    title = safe_name(getattr(track, "title", "") or "Suno song", maxlen=90)
    artist = safe_name(getattr(track, "artist", "") or getattr(track, "handle", "") or "", maxlen=60)
    n = 1 if number is None else max(1, int(number))
    if artist:
        return f"{title} - _ - {n} - _ - {artist}.{ext}"
    return f"{title} - _ - {n}.{ext}"


def next_number(out_dir: Path, track) -> int:
    """Naechste freie Nummer fuer diesen Titel im Zielordner (1, 2, 3 ...)."""
    title = safe_name(getattr(track, "title", "") or "Suno song", maxlen=90)
    artist = safe_name(getattr(track, "artist", "") or getattr(track, "handle", "") or "", maxlen=60)
    try:
        names = [f.name for f in Path(out_dir).iterdir() if f.is_file()]
    except OSError:
        return 1
    n = 1
    prefix = f"{title} - _ - "
    for name in names:
        if not name.startswith(prefix):
            continue
        rest = name[len(prefix):]
        num = rest.split(" - _ - ")[0].strip()
        if num.isdigit():
            n = max(n, int(num) + 1)
    return n


def _unique(dest: Path) -> Path:
    if not dest.exists():
        return dest
    n = 1
    while True:
        cand = dest.with_name(f"{dest.stem} ({n}){dest.suffix}")
        if not cand.exists():
            return cand
        n += 1



def direct_download(track: Track, dest: Path,
                     progress: "ProgressFn | None" = None) -> int:
    """Laedt die Clip-Audiodatei direkt von Suno (ohne Konto/Login).

    Wird fuer private geteilte Links als erste Quelle versucht; die oeffentlichen
    Proxys bleiben als Fallback.
    """
    url = getattr(track, "audio_url", "") or ""
    if not url:
        raise SunoError("Direkte Suno-URL fehlt fuer die Quelle.")
    if "forbidden" in url.lower():
        raise SunoError("Direkte Suno-URL ist gesperrt.")
    return download_file(url, dest, progress=progress)


def _source_chain(track: Track, link: str, src: Path,
                  progress: "ProgressFn | None",
                  source_pref: str = "auto",
                  custom_source: str = "") -> list[tuple[str, object]]:
    """Liefert die abzuarbeitende Quellenliste gemaess Einstellung.

    Jeder Eintrag: (Anzeigename, aufrufbare Funktion ohne Argumente).
    """
    sunodl = ("sunodownload.io",
              lambda: sdl_download(link, "mp3", track.title or "Suno song", src, progress=progress))
    mureka = ("mureka-proxy",
              lambda: mureka_download(track.id, track.title or "Suno song", src))
    direct = ("suno-direct", lambda: direct_download(track, src, progress=progress))

    pref = (source_pref or "auto").strip().lower()
    if not bool(getattr(track, "is_public", True)):
        # Private geteilte Links: zuerst die direkt gelieferte Audiodatei,
        # dann die öffentlichen Proxys. Kein Konto, kein Login.
        if pref == "sunodownload":
            return [direct, sunodl, mureka]
        if pref == "mureka":
            return [direct, mureka, sunodl]
        return [direct, mureka, sunodl]
    if pref == "sunodownload":
        return [sunodl, mureka]
    if pref == "mureka":
        return [mureka, sunodl]
    if pref == "suno":
        raise SunoError(
            "Der direkte Download über Suno ist deaktiviert. "
            "Wähle sunodownload.io, mureka oder eine öffentliche eigene Quelle."
        )
    if pref == "custom" and custom_source:
        base = custom_source.rstrip("/")
        return [(f"custom ({base})",
                 lambda: custom_download(base, link, track.title or "Suno song", src, progress=progress)),
                sunodl, mureka]

    # Eigene Quelle aus der Konfiguration (sources-Liste): id -> {url, kind}
    own = _own_source(pref)
    if own:
        url = str(own.get("url") or "").rstrip("/")
        kind = str(own.get("kind") or "custom")
        label = str(own.get("label") or url)
        if kind == "sunodownload" and url:
            # Eigener sunodownload.io-kompatibler Endpunkt (POST {url})
            return [(label, lambda: _sdl_post(url, link, "mp3", track.title or "Suno song",
                                              src, progress=progress)),
                    sunodl, mureka]
        if kind == "localbackend" and url:
            # Eigenes lokales Backend (Suno-Downloader-Server): /api/download -> Datei
            return [(label, lambda: local_backend_download(url, link, track.title or "Suno song",
                                                           src, progress=progress)),
                    sunodl, mureka]
        if url:
            return [(label, lambda: custom_download(url, link, track.title or "Suno song",
                                                    src, progress=progress)),
                    sunodl, mureka]

    # auto: mureka -> sunodownload
    return [mureka, sunodl]


def _own_source(sid: str) -> dict | None:
    """Eigene Quelle aus config.json anhand der id holen (None, wenn nicht da)."""
    if not sid or sid in ("auto", "sunodownload", "mureka", "suno", "custom"):
        return None
    try:
        import config as _cfgmod
        c = _cfgmod.load()
        if sid == "localbackend":
            lb = str(c.get("local_backend") or "").strip()
            if lb:
                return {"id": "localbackend", "label": "Lokales Backend (eigener Server)",
                        "url": lb, "kind": "localbackend"}
            return None
        for src in c.get("sources") or []:
            if str(src.get("id", "")).lower() == sid:
                return src
    except Exception:  # noqa: BLE001
        return None
    return None


def local_backend_download(base: str, link: str, filename: str, dest: Path,
                           progress: "ProgressFn | None" = None) -> int:
    """Eigenes lokales Backend (Suno-Downloader-Server, z.B. http://127.0.0.1:8777).

    POST {base}/api/download mit {link, format, filename}; erwartet JSON mit
    "file" (Pfad) oder "url" (Download-Adresse) oder direkt Binaerdaten.
    """
    base = base.rstrip("/")
    if base.endswith("/api/download"):
        url = base
    elif base.endswith("/api"):
        url = base + "/download"
    else:
        url = base + "/api/download"
    # Endlosschleife verhindern: nie das eigene laufende Backend fragen
    _self_hosts = ("127.0.0.1", "localhost", "::1")
    try:
        _host = url.split("//", 1)[1].split("/", 1)[0].split(":")[0]
    except IndexError:
        _host = ""
    if _host in _self_hosts:
        try:
            import config as _cfgmod
            _lb = str(_cfgmod.load().get("local_backend") or "").rstrip("/")
            _target = url.split("//", 1)[1].split("/", 1)[0]      # host:port
            _lb_host = _lb.split("//", 1)[1].split("/", 1)[0] if "//" in _lb else _lb
            if _lb_host and _lb_host == _target:
                raise SunoError("Lokales Backend zeigt auf sich selbst (Endlosschleife verhindert).")
        except SunoError:
            raise
        except Exception:  # noqa: BLE001
            pass
    body = json.dumps({"link": link, "format": "mp3", "filename": filename}).encode("utf-8")
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"User-Agent": USER_AGENT, "Content-Type": "application/json", "Accept": "*/*"},
    )
    for _k, _v in _auth_headers().items():
        req.add_header(_k, _v)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    total = 0
    try:
        with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT) as r:
            ctype = (r.headers.get("Content-Type") or "").lower()
            if "json" in ctype:
                j = json.loads(r.read().decode("utf-8", "replace"))
                dl = j.get("url") or j.get("audioUrl") or j.get("downloadUrl") or ""
                if dl:
                    return download_file(dl, dest, progress=progress)
                # Server kann die Datei selbst gespeichert haben
                fp = j.get("file") or ""
                if fp and Path(fp).exists():
                    shutil.copy2(fp, dest)
                    return dest.stat().st_size
                raise SunoError("Lokales Backend lieferte weder Datei noch Download-URL.")
            try:
                expected = int(r.headers.get("Content-Length") or 0)
            except ValueError:
                expected = 0
            with open(tmp, "wb") as f:
                while True:
                    chunk = r.read(256 * 1024)
                    if not chunk:
                        break
                    f.write(chunk)
                    total += len(chunk)
                    if progress:
                        progress(total, expected)
    except urllib.error.HTTPError as e:
        tmp.unlink(missing_ok=True)
        raise SunoError(f"HTTP {e.code} bei lokalem Backend {url}") from e
    except urllib.error.URLError as e:
        tmp.unlink(missing_ok=True)
        raise SunoError(f"Lokales Backend nicht erreichbar ({url}): {e.reason}") from e
    if total == 0:
        tmp.unlink(missing_ok=True)
        raise SunoError("Lokales Backend lieferte 0 Bytes.")
    os.replace(tmp, dest)
    return total


def _sdl_post(post_url: str, link: str, fmt: str, filename: str, dest: Path,
              progress: "ProgressFn | None" = None) -> int:
    """POST an einen sunodownload.io-kompatiblen Endpunkt (eigene Quelle, kind=sunodownload)."""
    body = json.dumps({"url": link, "format": fmt, "filename": filename}).encode("utf-8")
    req = urllib.request.Request(
        post_url, data=body, method="POST",
        headers={"User-Agent": USER_AGENT, "Content-Type": "application/json", "Accept": "*/*"},
    )
    for _k, _v in _auth_headers().items():
        req.add_header(_k, _v)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    total = 0
    try:
        with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT) as r, open(tmp, "wb") as f:
            try:
                expected = int(r.headers.get("Content-Length") or 0)
            except ValueError:
                expected = 0
            while True:
                chunk = r.read(256 * 1024)
                if not chunk:
                    break
                f.write(chunk)
                total += len(chunk)
                if progress:
                    progress(total, expected)
    except urllib.error.HTTPError as e:
        tmp.unlink(missing_ok=True)
        raise SunoError(f"HTTP {e.code} bei eigener Quelle {post_url}") from e
    except urllib.error.URLError as e:
        tmp.unlink(missing_ok=True)
        raise SunoError(f"Netzwerkfehler bei eigener Quelle: {e.reason}") from e
    if total == 0:
        tmp.unlink(missing_ok=True)
        raise SunoError("Eigene Quelle lieferte 0 Bytes.")
    os.replace(tmp, dest)
    return total


def custom_download(base: str, link: str, filename: str, dest: Path,
                    progress: "ProgressFn | None" = None) -> int:
    """Eigene Proxy-Quelle: POST {base}/download mit {url, format, filename}.

    Erwartet entweder direkt Binaerdaten oder JSON mit einem Feld
    audioUrl / downloadUrl / url, das dann heruntergeladen wird.
    """
    url = base.rstrip("/") + "/download"
    body = json.dumps({"url": link, "format": "mp3", "filename": filename}).encode("utf-8")
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"User-Agent": USER_AGENT, "Content-Type": "application/json", "Accept": "*/*"},
    )
    for _k, _v in _auth_headers().items():
        req.add_header(_k, _v)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    total = 0
    try:
        with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT) as r:
            ctype = (r.headers.get("Content-Type") or "").lower()
            if "json" in ctype:
                j = json.loads(r.read().decode("utf-8", "replace"))
                dl = j.get("audioUrl") or j.get("downloadUrl") or j.get("url") or ""
                if not dl:
                    raise SunoError("Eigene Quelle lieferte keine Download-URL.")
                return download_file(dl, dest, progress=progress)
            try:
                expected = int(r.headers.get("Content-Length") or 0)
            except ValueError:
                expected = 0
            with open(tmp, "wb") as f:
                while True:
                    chunk = r.read(256 * 1024)
                    if not chunk:
                        break
                    f.write(chunk)
                    total += len(chunk)
                    if progress:
                        progress(total, expected)
    except urllib.error.HTTPError as e:
        tmp.unlink(missing_ok=True)
        raise SunoError(f"HTTP {e.code} bei eigener Quelle {url}") from e
    except urllib.error.URLError as e:
        tmp.unlink(missing_ok=True)
        raise SunoError(f"Netzwerkfehler bei eigener Quelle: {e.reason}") from e
    if total == 0:
        tmp.unlink(missing_ok=True)
        raise SunoError("Eigene Quelle lieferte 0 Bytes.")
    os.replace(tmp, dest)
    return total


def save_video(track: Track, out_dir: Path, with_cover: bool = True,
               progress: "ProgressFn | None" = None) -> dict:
    """Laedt das Video/MP4 ueber sunodownload.io und speichert es."""
    out_dir = Path(out_dir).expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    link = f"https://suno.com/song/{track.id}"
    number = next_number(out_dir, track)
    base = safe_name(track_filename(track, number, "mp4").rsplit(".", 1)[0])
    dest = out_dir / f"{base}.mp4"
    with tempfile.TemporaryDirectory(prefix="suno_") as td:
        src = Path(td) / "source.mp4"
        sdl_video_download(link, track.title or "Suno song", src, progress=progress)
        if not is_readable_audio(src):
            raise SunoError("Video-Datei ist nicht lesbar (Proxy lieferte kein gültiges MP4).")
        shutil.copy2(src, dest)
    return {
        "file": str(dest),
        "bytes": dest.stat().st_size,
        "format": "mp4",
        "tagged": False,
        "cover": None,
        "metadata": None,
        "source": "sunodownload.io",
    }


def _save_track_impl(track: Track, out_dir: Path, fmt: str = "original", with_cover: bool = True,
               progress: "ProgressFn | None" = None, mp3_bitrate: int = 320,
               source_pref: str = "auto", custom_source: str = "",
               with_lyrics: bool = True) -> dict:
    """Laedt den Track und speichert ihn. fmt: original|mp3|wav|mp4.

    source_pref: auto | sunodownload | mureka | custom
    custom_source: Basis-URL eines eigenen Proxys (nur bei source_pref="custom").
    """
    if fmt == "mp4":
        return save_video(track, out_dir, with_cover=with_cover, progress=progress)
    # Quelle aus der Konfiguration ziehen, wenn der Aufrufer nichts mitgibt
    if not source_pref or source_pref == "auto":
        try:
            import config as _cfgmod
            _c = _cfgmod.load()
            source_pref = str(_c.get("source") or _cfgmod.DEFAULTS["source"])
            if not custom_source:
                custom_source = str(_c.get("custom_source") or "")
        except Exception:  # noqa: BLE001
            pass
    if source_pref == "suno":
        raise SunoError(
            "Der direkte Download über Suno ist deaktiviert. "
            "Wähle sunodownload.io, mureka oder eine öffentliche eigene Quelle."
        )
    out_dir = Path(out_dir).expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    track_id_or_link = f"https://suno.com/song/{track.id}"
    ext = track.audio_format if fmt == "original" else fmt
    # Nummerierung: laufende Nummer pro Titel (NEON GRAVITY PRAYER - _ - 1 - _ - Artist)
    number = next_number(out_dir, track)
    base = safe_name(track_filename(track, number, ext).rsplit(".", 1)[0])
    dest = out_dir / f"{base}.{ext}"

    with tempfile.TemporaryDirectory(prefix="suno_") as td:
        src = Path(td) / f"source.{track.audio_format}"
        source = "public-proxy"
        ok = False
        last_err: Exception | None = None
        # Kein Direktdownload von Suno: nur die gewählte öffentliche Quelle/Proxy.
        chains = _source_chain(track, track_id_or_link, src, progress,
                               source_pref, custom_source)
        if not chains:
            raise SunoError(
                "Keine Download-Quelle verfügbar. "
                "Der direkte Suno-Download ist deaktiviert."
            )
        for src_name, fn in chains:
            try:
                fn()
                if is_readable_audio(src):
                    source = src_name
                    ok = True
                    break
                last_err = SunoError(f"{src_name}: Audiodatei nicht lesbar")
            except Exception as e:  # noqa: BLE001
                last_err = e
        if not ok:
            raise SunoError(
                "Audiodatei konnte von keiner Quelle geladen werden: "
                f"{last_err}. Song eventuell privat/gelöscht."
            )

        if fmt == "original":
            shutil.copy2(src, dest)
        else:
            # Konvertierung: Phase "convert" (0..100) - eigener Fortschritt aus ffmpeg
            if progress:
                progress(-2, -2)  # -2 = Phase-Wechsel: Konvertierung beginnt

            def _cprog(frac: float) -> None:
                if progress:
                    progress(int(frac * 1000), 1000)

            convert_audio(src, dest, fmt, mp3_bitrate=mp3_bitrate, progress=_cprog)

        cover_path = None
        # Cover nur laden, wenn der Schalter das will (auto_cover / embed cover)
        if with_cover and track.image_url:
            try:
                cover_path = out_dir / f"{base}.cover.jpg"
                download_file(track.image_url, cover_path)
            except SunoError:
                cover_path = None

        # Lyrics-Datei (.lrc) nur bei Bedarf (auto_lyrics)
        lyrics_path = None
        if with_lyrics and (track.lyrics or "").strip():
            try:
                lyrics_path = out_dir / f"{base}.lrc"
                lyrics_path.write_text(
                    f"[ti:{track.title}]\n"
                    f"[ar:{track.artist or track.handle}]\n"
                    f"[al:Suno]\n" + track.lyrics.strip() + "\n",
                    encoding="utf-8",
                )
            except OSError:
                lyrics_path = None

        tagged = False
        if fmt in ("original", "mp3") and ffmpeg_path():
            tagged = embed_tags(dest, track, cover_path)

        # Sidecar: alle kuratierten Metadaten (Titel, Artist, Modell, Tags, Lyrics, Prompt, Cover-URL)
        sidecar = out_dir / f"{base}.json"
        try:
            sidecar.write_text(
                json.dumps(
                    {
                        "id": track.id,
                        "title": track.title,
                        "artist": track.artist,
                        "handle": track.handle,
                        "model": track.model,
                        "tags": track.tags,
                        "duration": track.duration,
                        "created_at": track.created_at,
                        "is_public": track.is_public,
                        "image_url": track.image_url,
                        "audio_format": track.audio_format,
                        "lyrics": track.lyrics,
                        "prompt": track.prompt,
                        "has_stem": track.has_stem,
                        "file": dest.name,
                        "source": source,
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )
        except OSError:
            sidecar = None

    return {
        "file": str(dest),
        "bytes": dest.stat().st_size,
        "format": ext,
        "tagged": tagged,
        "cover": str(cover_path) if cover_path else None,
        "lyrics": str(lyrics_path) if lyrics_path else None,
        "metadata": str(sidecar) if sidecar else None,
        "number": number,
        "source": source,
    }


def save_track(track: Track, out_dir: Path, fmt: str = "original", with_cover: bool = True,
               progress: "ProgressFn | None" = None, mp3_bitrate: int = 320,
               source_pref: str = "auto", custom_source: str = "",
               with_lyrics: bool = True, auth: str = "") -> dict:
    """Track speichern mit optionaler Auth (pro Thread gesetzt und wieder entfernt)."""
    set_auth(auth)
    try:
        return _save_track_impl(track, out_dir, fmt=fmt, with_cover=with_cover,
                               progress=progress, mp3_bitrate=mp3_bitrate,
                               source_pref=source_pref, custom_source=custom_source,
                               with_lyrics=with_lyrics)
    finally:
        clear_auth()
