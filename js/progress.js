/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   progress.js  –  Fortschritt, Farben, Abschluss-Sound

   Balkenfarben je Phase (gilt für alle Balken):
     Download      -> pink
     Konvertierung -> cyan
     fertig        -> cyan/grün
   ========================================================================== */
(function (global) {
  "use strict";

  var timer = null;

  /* ---------- Balken setzen ---------- */
  function setBar(el, pct, phase) {
    if (!el) return;
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    el.style.width = p + "%";
    el.classList.remove("convert", "done", "error");
    if (phase === "convert") el.classList.add("convert");
    else if (phase === "done") el.classList.add("done");
    else if (phase === "error") el.classList.add("error");
  }

  /* ---------- Einzel-Download: Polling ---------- */
  function start(pctEl, barEl, onTick) {
    var pct = document.getElementById(pctEl);
    var bar = document.getElementById(barEl);
    setBar(bar, 0, "download");
    if (pct) pct.textContent = "0%";
    stop();
    timer = setInterval(function () {
      global.SunoApi.dlProgress().then(function (j) {
        var p = j.percent;
        if (typeof p === "number" && p >= 0) {
          var phase = j.phase === "convert" ? "convert" : (j.phase === "done" ? "done" : "download");
          setBar(bar, p, phase);
          if (pct) pct.textContent = Math.round(p) + "%";
        }
        if (onTick) onTick(j);
      }).catch(function () { /* still */ });
    }, 120);
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function finish(pctEl, barEl, phase) {
    stop();
    var pct = document.getElementById(pctEl);
    var bar = document.getElementById(barEl);
    setBar(bar, 100, phase || "done");
    if (pct) pct.textContent = "100%";
  }

  function reset(pctEl, barEl) {
    stop();
    var pct = document.getElementById(pctEl);
    var bar = document.getElementById(barEl);
    setBar(bar, 0, "download");
    if (pct) pct.textContent = "–";
  }

  /* ---------- Abschluss-Sound (WebAudio, kein Download) ---------- */
  function sound() {
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      var t0 = ctx.currentTime;
      [880, 1320].forEach(function (f, i) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = f;
        var at = t0 + i * 0.12;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
        o.connect(g).connect(ctx.destination);
        o.start(at);
        o.stop(at + 0.32);
      });
      setTimeout(function () { try { ctx.close(); } catch (_) {} }, 900);
    } catch (_) { /* kein Ton möglich */ }
  }

  global.SunoProgress = {
    setBar: setBar,
    start: start,
    stop: stop,
    finish: finish,
    reset: reset,
    sound: sound
  };
})(window);
