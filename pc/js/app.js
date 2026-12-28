/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   app.js  –  Start: Assets, Zustand laden, Oberfläche verdrahten
   ========================================================================== */
(function (global) {
  "use strict";

  var cfg = null;
  var sourcesMeta = [];

  function $(id) { return document.getElementById(id); }
  function T(key, vars) { return global.SunoI18n.t(key, vars); }

  /* ---------- Assets (Banner, Logo) ---------- */
  function initAssets() {
    var banner = $("bannerImg");
    if (banner) {
      banner.src = "assets/banner-artwork-1920x420.jpg";   // Ausschnitt aus dem 666SOUNDsDESIGn-Artwork
    }
    var logo = $("logoImg");
    if (logo) logo.src = "assets/logo-dj-emblem-256.png";
  }

  /* ---------- Konfiguration ---------- */
  function applyConfig(c) {
    cfg = c;
    if (!cfg) return;
    if (cfg.language) global.SunoI18n.setLang(cfg.language);
    var lbl = $("mp3BrLabel");
    if (lbl) lbl.textContent = cfg.mp3_bitrate;
    var cc = $("coverChk");
        if (cc) cc.checked = !!cfg.cover_tags;
        var qc = $("qCover");
        if (qc) qc.checked = !!cfg.cover_tags;
        if ($("ovAutoCover")) $("ovAutoCover").checked = cfg.auto_cover !== false;
        if ($("ovAutoLyrics")) $("ovAutoLyrics").checked = cfg.auto_lyrics !== false;
        if ($("ovLocalBackend")) $("ovLocalBackend").value = cfg.local_backend || "";
        if ($("ovLocalPort")) $("ovLocalPort").value = cfg.local_port || "";
      }

  function loadConfig() {
    return global.SunoApi.getConfig().then(function (j) {
      cfg = j.config;
      sourcesMeta = j.sources || [];
      global.SunoOverlays.setConfig(cfg, sourcesMeta);
      applyConfig(cfg);
    });
  }

  /* ---------- Start-Check (ffmpeg / Backend) ---------- */
    function setNetBadge(ok) {
      var txt = ok ? T("badge.online") : T("badge.offline");
      var b = $("netBadge");
      var bh = $("netBadgeHud");
      if (b) { b.textContent = txt; b.className = "badge " + (ok ? "on" : "off"); }
      if (bh) { bh.textContent = txt; bh.className = "badge " + (ok ? "on" : "off"); }
    }

    function checkHealth() {
      return global.SunoApi.health().then(function (h) {
        setNetBadge(true);
        var b = $("ffmpegBadge");
        var bh = $("ffmpegBadgeHud");
        if (h.ffmpeg) {
          if (b) { b.textContent = T("badge.ffmpeg_on"); b.className = "badge on"; }
          if (bh) { bh.textContent = T("badge.ffmpeg_on"); bh.className = "badge on"; }
        } else {
          if (b) { b.textContent = T("badge.ffmpeg_off"); b.className = "badge off"; }
          if (bh) { bh.textContent = T("badge.ffmpeg_off"); bh.className = "badge off"; }
          $("btnMp3").disabled = true;
          $("btnWav").disabled = true;
        }
      }).catch(function () {
        setNetBadge(false);
        var b = $("ffmpegBadge");
        if (b) { b.textContent = T("badge.offline"); b.className = "badge off"; }
        var bh = $("ffmpegBadgeHud");
        if (bh) { bh.textContent = T("badge.offline"); bh.className = "badge off"; }
      });
    }

  /* ---------- Oberfläche verdrahten ---------- */
  function wire() {
    $("btnResolve").onclick = function () { global.SunoTrack.resolveLink(); };
    $("link").addEventListener("keydown", function (e) {
      if (e.key === "Enter") global.SunoTrack.resolveLink();
    });

    $("btnDl").onclick  = function () { global.SunoTrack.download("original", cfg); };
    $("btnMp3").onclick = function () { global.SunoTrack.download("mp3", cfg); };
    $("btnWav").onclick = function () { global.SunoTrack.download("wav", cfg); };
    $("btnMp4").onclick = function () { global.SunoTrack.download("mp4", cfg); };

    $("btnQueue").onclick  = function () { global.SunoQueue.add(cfg); };
    $("btnCancel").onclick = function () { global.SunoQueue.cancel(); };
    $("btnClear").onclick  = function () { global.SunoQueue.clear(); };
    $("btnOpenFolder").onclick = function () {
      var target = (cfg && cfg.out_dir) ? cfg.out_dir : "";
      if (global.SunoDesktop && global.SunoDesktop.openDownloads) {
        global.SunoDesktop.openDownloads(target).then(function (r) {
          if (!r || !r.ok) {
            global.SunoQueue.toast((r && r.error) || "Ordner konnte nicht geöffnet werden.", "err");
          }
        }, function (e) {
          global.SunoQueue.toast("Ordner konnte nicht geöffnet werden: " + (e && e.message ? e.message : e), "err");
        });
      } else {
        global.SunoQueue.toast(T("toast.folderDesktopOnly"), "err");
      }
    };

    $("btnStart").onclick = function () {
      var link = $("link").value.trim();
      var links = $("links").value.trim();
      if (link) { global.SunoTrack.resolveLink(); return; }
      if (links) { global.SunoQueue.add(cfg); return; }
      global.SunoTrack.setStatus(T("status.needLink"), "err");
      $("link").focus();
    };

    $("btnQuit").onclick = function () {
      global.SunoTrack.setStatus("");
      global.SunoProgress.reset("dlPct", "dlBar");
    };

    global.SunoOverlays.wire({ applyConfig: applyConfig });
  }

  /* ---------- Platzhalter aus i18n auch in Textfeldern setzen ----------
     data-i18n-placeholder deckt Inputs ab; Textareas mit Sonderzeichen
     brauchen die Ersetzung zur Laufzeit (Zeilenumbrüche im Platzhalter). */
  function syncTextFields() {
    var ta = $("links");
    if (ta) ta.setAttribute("placeholder", T("queue.placeholder"));
  }

  /* ---------- Start ---------- */
  function init() {
    global.SunoApi.detectBase();
    global.SunoI18n.initLang();
    initAssets();

    global.SunoI18n.loadI18n("data/i18n.json").then(function () {
      global.SunoI18n.applyI18n();
      syncTextFields();
      return loadConfig();
    }).catch(function (e) {
      global.SunoTrack.setStatus("❌ " + global.SunoTrack.esc(e.message), "err");
    }).then(function () {
      global.SunoI18n.applyI18n();
            wire();
            if (new URLSearchParams(location.search).get("opts") === "1") {
              setTimeout(function () { global.SunoOverlays.openOptions(); }, 600);
            }
            checkHealth();
      global.SunoQueue.load();
      syncTextFields();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  global.SunoApp = {
    applyConfig: applyConfig,
    init: init
  };
})(window);
