"""Warteschlange fuer Suno-Downloads: mehrere Links nacheinander, mit Pause.

- Ein Worker-Thread arbeitet die Queue sequenziell ab (kein paralleles Hämmern).
- Pause zwischen den Jobs (Default 4 s) wegen des Proxy-Rate-Limits.
- Fortschritt/Status pro Job abfragbar.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import suno_core as sc

STATUS_QUEUED = "queued"
STATUS_RUNNING = "running"
STATUS_DONE = "done"
STATUS_ERROR = "error"
STATUS_CANCELLED = "cancelled"


@dataclass
class Job:
    id: int
    link: str
    fmt: str = "original"
    with_cover: bool = True
    with_lyrics: bool = True
    attempts: int = 0
    max_attempts: int = 3
    status: str = STATUS_QUEUED
    title: str = ""
    artist: str = ""
    file: str = ""
    bytes: int = 0
    error: str = ""
    source: str = ""
    tagged: bool = False
    metadata: str = ""
    progress: str = ""
    phase: str = ""
    percent: int = -1
    mp3_bitrate: int = 320
    source_pref: str = "auto"
    custom_source: str = ""
    auth: str = ""
    started_at: float = 0.0
    finished_at: float = 0.0

    def to_json(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "link": self.link,
            "format": self.fmt,
            "status": self.status,
            "title": self.title,
            "artist": self.artist,
            "file": self.file,
            "bytes": self.bytes,
            "error": self.error,
            "source": self.source,
            "tagged": self.tagged,
            "attempts": self.attempts,
            "max_attempts": self.max_attempts,
            "with_lyrics": self.with_lyrics,
            "metadata": self.metadata,
            "progress": self.progress,
            "phase": self.phase,
            "percent": self.percent,
            "mp3_bitrate": self.mp3_bitrate,
            "source_pref": self.source_pref,
            "has_auth": bool(self.auth),
            "started_at": self.started_at,
            "finished_at": self.finished_at,
        }


class QueueManager:
    def __init__(self, out_dir: Path, pause_seconds: float = 4.0):
        self.out_dir = Path(out_dir)
        self.pause_seconds = float(pause_seconds)
        self._lock = threading.Lock()
        self._wake = threading.Event()
        self._jobs: list[Job] = []
        self._next_id = 1
        self._worker: threading.Thread | None = None
        self._running = False

    # ---------- Steuerung ----------
    def start(self) -> None:
        with self._lock:
            if self._running:
                return
            self._running = True
            self._worker = threading.Thread(target=self._loop, name="suno-queue", daemon=True)
            self._worker.start()

    def stop(self) -> None:
        with self._lock:
            self._running = False
            self._wake.set()

    def add(self, link: str, fmt: str = "original", with_cover: bool = True,
            mp3_bitrate: int = 320, source_pref: str = "auto",
            custom_source: str = "", with_lyrics: bool = True,
            max_attempts: int = 3, auth: str = "") -> Job:
        with self._lock:
            job = Job(id=self._next_id, link=link, fmt=fmt, with_cover=with_cover,
                      mp3_bitrate=int(mp3_bitrate), source_pref=source_pref,
                      custom_source=custom_source, with_lyrics=bool(with_lyrics),
                      max_attempts=max(1, int(max_attempts)), auth=auth or "")
            self._next_id += 1
            self._jobs.append(job)
        self._wake.set()
        self.start()
        return job

    def cancel(self, job_id: int | None = None) -> int:
        """Bricht wartende Jobs ab (job_id=None: alle wartenden). Laufende bleiben."""
        with self._lock:
            n = 0
            for j in self._jobs:
                if j.status == STATUS_QUEUED and (job_id is None or j.id == job_id):
                    j.status = STATUS_CANCELLED
                    n += 1
            return n

    def clear_finished(self) -> int:
        with self._lock:
            before = len(self._jobs)
            self._jobs = [
                j for j in self._jobs
                if j.status in (STATUS_QUEUED, STATUS_RUNNING)
            ]
            return before - len(self._jobs)

    # ---------- Abfrage ----------
    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            jobs = [j.to_json() for j in self._jobs]
        return {
            "jobs": jobs,
            "counts": {
                "queued": sum(1 for j in jobs if j["status"] == STATUS_QUEUED),
                "running": sum(1 for j in jobs if j["status"] == STATUS_RUNNING),
                "done": sum(1 for j in jobs if j["status"] == STATUS_DONE),
                "error": sum(1 for j in jobs if j["status"] == STATUS_ERROR),
                "cancelled": sum(1 for j in jobs if j["status"] == STATUS_CANCELLED),
            },
            "pause_seconds": self.pause_seconds,
            "running": self._running,
        }

    # ---------- Worker ----------
    def _next_queued(self) -> Job | None:
        with self._lock:
            for j in self._jobs:
                if j.status == STATUS_QUEUED:
                    return j
        return None

    def _loop(self) -> None:
        while True:
            with self._lock:
                if not self._running:
                    return
            job = self._next_queued()
            if job is None:
                self._wake.wait(timeout=1.0)
                self._wake.clear()
                continue
            self._run_job(job)
            # Pause zwischen Jobs (nur wenn noch etwas wartet)
            if self._next_queued() is not None:
                time.sleep(self.pause_seconds)

    def _run_job(self, job: Job) -> None:
        """Job ausfuehren, bei Fehlern bis zu max_attempts Mal wiederholen."""
        with self._lock:
            job.status = STATUS_RUNNING
            job.started_at = time.time()
            job.phase = ""
            job.percent = 0

        def on_progress(done: int, total: int) -> None:
            with self._lock:
                # Phase-Signale: -2 = Konvertierung startet, -1 = Download ohne Laengenangabe
                if done == -2 and total == -2:
                    job.phase = "convert"
                    job.percent = 0
                    job.progress = "convert"
                    return
                if job.phase == "convert":
                    # Konvertierung: 0..1000 -> 0..100
                    job.percent = max(0, min(100, int(done * 100 / max(total, 1))))
                    job.progress = "convert"
                    return
                job.progress = f"{done / 1048576:.2f} MB"
                if total > 0:
                    # Download zaehlt bis 60 % (Rest = Konvertierung/Tags)
                    job.percent = int(done * 60 / total)
                elif job.percent < 0:
                    job.percent = 0

        attempt = 0
        while True:
            attempt += 1
            with self._lock:
                job.attempts = attempt
                job.error = ""
                job.phase = ""
                job.percent = 0
            try:
                with self._lock:
                    job.progress = "Metadaten"
                    job.percent = -1
                track = sc.fetch_track(job.link, auth=job.auth)
                with self._lock:
                    job.title = track.title
                    job.artist = track.artist
                    job.progress = "Audio"
                res = sc.save_track(
                    track, self.out_dir, fmt=job.fmt, with_cover=job.with_cover,
                    progress=on_progress, mp3_bitrate=job.mp3_bitrate,
                    source_pref=job.source_pref, custom_source=job.custom_source,
                    with_lyrics=job.with_lyrics, auth=job.auth,
                )
                with self._lock:
                    job.status = STATUS_DONE
                    job.file = res.get("file", "")
                    job.bytes = int(res.get("bytes") or 0)
                    job.source = res.get("source", "")
                    job.tagged = bool(res.get("tagged"))
                    job.metadata = res.get("metadata") or ""
                    job.progress = ""
                    job.percent = 100
                    job.finished_at = time.time()
                return
            except Exception as e:  # noqa: BLE001
                with self._lock:
                    job.error = str(e)
                if attempt < job.max_attempts:
                    # Retry: kurz warten (Rate-Limit / Netzwerk), dann erneut versuchen
                    time.sleep(self.pause_seconds)
                    continue
                with self._lock:
                    job.status = STATUS_ERROR
                    job.finished_at = time.time()
                return
