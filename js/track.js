/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   track.js  –  Vorschau: Link auflösen, Track-Karte füllen, Download starten
   ========================================================================== */
(function (global) {
  "use strict";

  var current = null;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }

  function setStatus(html, cls) {
    var s = $("status");
    if (!s) return;
    s.className = "status" + (cls ? " " + cls : "");
    s.innerHTML = html || "";
  }

  function render(t) {
    current = t;
    var es = document.getElementById("emptyState");
    if (es) es.style.display = "none";
    $("card").classList.add("show");
    $("cover").src = t.image_url || "";
    $("title").textContent = t.title || global.SunoI18n.t("track.untitled") || "Untitled";
    $("artist").textContent = t.artist || t.handle || "";
    var parts = [];
    if (t.model) parts.push(t.model);
    if (t.duration) {
      var m = Math.floor(t.duration / 60);
      var sec = Math.round(t.duration % 60);
      parts.push(m + ":" + String(sec).padStart(2, "0"));
    }
    if (t.audio_format) parts.push(t.audio_format.toUpperCase());
    if (t.is_public === false) parts.push(global.SunoI18n.t("policy.private_short"));
    else parts.push(global.SunoI18n.t("policy.public_short"));
    $("meta").textContent = parts.join(" · ");
    $("tags").textContent = t.tags || "";
    var lw = $("lyrWrap");
    if (t.lyrics) {
      lw.style.display = "block";
      $("lyrics").textContent = t.lyrics;
    } else {
      lw.style.display = "none";
    }
  }

  function resolveLink() {
    var T = global.SunoI18n.t;
    var link = $("link").value.trim();
    if (!link) { setStatus(T("status.needLink"), "err"); return; }
    var es = document.getElementById("emptyState");
    if (es) es.style.display = "";
    $("btnResolve").disabled = true;
    $("card").classList.remove("show");
    setStatus('<span class="spin"></span> ' + esc(T("status.resolving")));
    global.SunoApi.resolve(link).then(function (j) {
      render(j.track);
      setStatus(
        '<span class="policy-badge public">🔓 ' + esc(T("policy.public")) + '</span> · ' +
        esc(j.track.title || "") + " · " + esc(j.track.artist || j.track.handle || ""),
        "ok"
      );
    }).catch(function (e) {
      setStatus("❌ " + esc(e.message), "err");
    }).finally(function () {
      $("btnResolve").disabled = false;
    });
  }

  function download(fmt, cfg) {
    var T = global.SunoI18n.t;
    if (!current) { setStatus(T("status.resolveFirst"), "err"); return; }
      if (current.is_public === false) { setStatus(T("policy.private"), "err"); return; }
var btns = [$("btnDl"), $("btnMp3"), $("btnWav"), $("btnMp4")];
    btns.forEach(function (b) { if (b) b.disabled = true; });
    setStatus('<span class="spin"></span> ' + esc(T("status.saving")));
    global.SunoProgress.start("dlPct", "dlBar");

    var payload = {
      link: $("link").value.trim(),
      format: fmt,
      cover: $("coverChk").checked,
      with_cover: cfg ? cfg.auto_cover !== false : true,
      with_lyrics: cfg ? cfg.auto_lyrics !== false : true,
      mp3_bitrate: cfg ? cfg.mp3_bitrate : 320,
      source: cfg ? cfg.source : "auto"
    };

    global.SunoApi.download(payload).then(function (j) {
      var r = j.result || {};
      global.SunoProgress.finish("dlPct", "dlBar", "done");
      setStatus(
        "✅ " + esc(r.file || "") + " · " + (r.bytes / 1048576).toFixed(2) + " MB" +
        (r.tagged ? " · tags" : "") + (r.source ? " · " + esc(r.source) : ""),
        "ok"
      );
      global.SunoProgress.sound();
    }).catch(function (e) {
      global.SunoProgress.stop();
      global.SunoProgress.setBar($("dlBar"), 0, "error");
      setStatus("❌ " + esc(e.message), "err");
    }).finally(function () {
      btns.forEach(function (b) { if (b) b.disabled = false; });
    });
  }

  function getCurrent() { return current; }

  global.SunoTrack = {
    esc: esc,
    setStatus: setStatus,
    render: render,
    resolveLink: resolveLink,
    download: download,
    getCurrent: getCurrent
  };
})(window);
