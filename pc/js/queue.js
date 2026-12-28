/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   queue.js  –  Warteschlange: hinzufügen, anzeigen, abbrechen, leeren

   Balkenfarbe wie überall: Download pink, Konvertierung cyan, fertig cyan/grün.
   Abschluss-Sound, sobald der letzte Auftrag durch ist.
   ========================================================================== */
(function (global) {
  "use strict";

  var timer = null;
  var prev = { active: 0, done: 0 };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return global.SunoTrack.esc(s); }
  function T(key, vars) { return global.SunoI18n.t(key, vars); }

  function render(q) {
    var jobs = q.jobs || [];
    var c = q.counts || {};

    $("qCounts").textContent =
      T("q.counts", { done: c.done || 0, queued: c.queued || 0, running: c.running || 0 }) +
      (c.error ? T("q.error", { err: c.error }) : "");

    $("qList").innerHTML = jobs.map(function (j) {
      var name = j.title
        ? esc(j.title) + (j.artist ? " – " + esc(j.artist) : "")
        : esc(j.link);

      var st = "";
      var pct = -1;
      if (j.status === "queued") st = T("q.waiting");
      else if (j.status === "running") {
        pct = typeof j.percent === "number" ? j.percent : 0;
        st = j.phase === "convert"
          ? T("q.converting", { pct: pct })
          : T("q.loading") + (j.progress ? " (" + esc(j.progress) + ")" : "");
      } else if (j.status === "done") {
        st = "✓ " + (j.bytes / 1048576).toFixed(2) + " MB" + (j.source ? " · " + j.source : "");
        pct = 100;
      } else if (j.status === "error") st = "✗ " + (j.error || T("q.errorState"));
      else if (j.status === "cancelled") st = T("q.cancelled");

      var att = Number(j.attempts || 1), mx = Number(j.max_attempts || 3);
      if (att > 1) st += " · " + T("q.attempt", { n: att, max: mx });

      var barCls = j.status === "done" ? "q-bar done"
        : j.status === "error" ? "q-bar error"
        : (j.phase === "convert" ? "q-bar convert" : "q-bar download");

      var barHtml = (j.status === "running" || j.status === "done" || j.status === "error")
        ? '<div class="' + barCls + '"><i style="width:' +
          Math.max(0, Math.min(100, pct)) + '%"></i></div>'
        : "";

      return '<div class="q-item">' +
        '<span class="q-dot ' + esc(j.status) + '"></span>' +
        '<span class="q-name">' + name + '</span>' + barHtml +
        '<span class="q-status ' + (j.status === "done" ? "ok" : j.status === "error" ? "err" : "") + '">' +
        esc(st) + '</span></div>';
    }).join("");

    var active = (c.queued || 0) + (c.running || 0);
    if (prev.active > 0 && active === 0 && (c.done || 0) > prev.done) {
      global.SunoProgress.sound();
      showReport(jobs, c);
    }
    prev = { active: active, done: c.done || 0 };

    if (active > 0 && !timer) timer = setInterval(load, 600);
    if (active === 0 && timer) { clearInterval(timer); timer = null; }
  }

  function load() {
    return global.SunoApi.queueState()
      .then(render)
      .catch(function () { /* still */ });
  }

  function add(cfg) {
    var raw = $("links").value.trim();
    if (!raw) { global.SunoTrack.setStatus(T("status.needLinks"), "err"); return; }
    var links = raw.split(/\r?\n/).map(function (x) { return x.trim(); })
      .filter(function (x) { return !!x; });

    global.SunoApi.queueAdd({
      links: links,
      format: $("qFormat").value,
      cover: $("qCover").checked,
      with_cover: cfg ? cfg.auto_cover !== false : true,
      with_lyrics: cfg ? cfg.auto_lyrics !== false : true,
      mp3_bitrate: cfg ? cfg.mp3_bitrate : 320,
            source: cfg ? cfg.source : "mureka",
            source_auth: cfg ? (cfg.source_auth || "") : ""
          }).then(function (j) {
      $("links").value = "";
      render(j.queue);
      toast(T("toast.added", { n: j.added.length }), "ok");
    }).catch(function (e) {
      global.SunoTrack.setStatus("❌ " + esc(e.message), "err");
    });
  }

  function cancel() {
    global.SunoApi.queueCancel().then(function (j) {
      render(j.queue);
      toast(T("toast.cancelled", { n: j.cancelled }));
    }).catch(function () { /* still */ });
  }

  function clear() {
    global.SunoApi.queueClear().then(function (j) { render(j.queue); })
      .catch(function () { /* still */ });
  }

  /* ---------- Abschlussbericht (v1.2.0) ---------- */
  function showReport(jobs, counts) {
    var ov = $("reportOverlay");
    if (!ov) return;
    var done = jobs.filter(function (j) { return j.status === "done"; });
    var errs = jobs.filter(function (j) { return j.status === "error"; });
    var canc = jobs.filter(function (j) { return j.status === "cancelled"; });

    var html = '<p class="rep-sum">' + esc(T("report.summary", {
      done: counts.done || 0, error: counts.error || 0, cancelled: counts.cancelled || 0
    })) + '</p>';

    if (done.length) {
      html += '<h4>' + esc(T("report.files")) + '</h4><ul class="rep-list">';
      done.forEach(function (j) {
        var nm = j.title ? esc(j.title) : esc(j.link || "");
        var mb = (Number(j.bytes || 0) / 1048576).toFixed(2);
        html += '<li>' + nm + ' — ' + mb + ' MB' +
          (j.format ? ' · ' + esc(String(j.format).toUpperCase()) : '') +
          (j.source ? ' · ' + esc(j.source) : '') + '</li>';
      });
      html += '</ul>';
    }
    if (errs.length) {
      html += '<h4>' + esc(T("report.errors")) + '</h4><ul class="rep-list err">';
      errs.forEach(function (j) {
        html += '<li>' + (j.title ? esc(j.title) : esc(j.link || "")) + ' — ' +
          esc(String(j.error || "").slice(0, 200)) + '</li>';
      });
      html += '</ul>';
    }
    if (canc.length && !done.length && !errs.length) {
      html += '<p class="rep-sum">' + esc(T("q.cancelled")) + ': ' + canc.length + '</p>';
    }
    $("reportBody").innerHTML = html;
    ov.classList.add("show");
    ov.setAttribute("aria-hidden", "false");
    document.body.classList.add("overlay-open");
    var first = ov.querySelector("button,[href],input,select,textarea,[tabindex]:not([tabindex=\"-1\"])");
    if (first) { try { first.focus(); } catch (e) { /* ignore */ } }
    // Auto-Scroll: der Bericht endet mit den neuesten Meldungen.
    // Ein rAF allein reicht manchmal nicht, wenn der Overlay gerade gezeichnet
    // wird; daher ein zweiter Frame plus ein kurzer Timeout als Sicherheit.
    function scrollReportToBottom() {
      var body = $("reportBody");
      if (!body) return;
      try {
        body.scrollTop = body.scrollHeight;
        requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; });
        setTimeout(function () { body.scrollTop = body.scrollHeight; }, 120);
      } catch (e) { /* ignore */ }
    }
    scrollReportToBottom();
  }

  function closeReport() {
    var ov = $("reportOverlay");
    if (!ov) return;
    ov.classList.remove("show");
    ov.setAttribute("aria-hidden", "true");
    document.body.classList.remove("overlay-open");
  }

  function wireReport() {
    var ov = $("reportOverlay");
    if (!ov) return;
    if ($("reportClose")) $("reportClose").onclick = closeReport;
    if ($("reportOk")) $("reportOk").onclick = closeReport;
    if ($("reportOk2")) $("reportOk2").onclick = closeReport;
    ov.addEventListener("click", function (e) { if (e.target === ov) closeReport(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && ov.classList.contains("show")) closeReport();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireReport);
  else wireReport();

  function toast(msg, kind) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.className = "toast show" + (kind ? " " + kind : "");
    setTimeout(function () { el.className = "toast"; }, 2600);
  }

  global.SunoQueue = {
    render: render,
    load: load,
    add: add,
    cancel: cancel,
    clear: clear,
    toast: toast,
    showReport: showReport,
    closeReport: closeReport
  };
})(window);
