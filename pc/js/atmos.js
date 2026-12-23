/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   atmos.js  –  dezentes Signal-Feld hinter der Oberfläche

   Ein leichtes Canvas-Netz aus verbundenen Punkten in Cyan/Pink/Violett.
   Keine Abhängigkeiten, pausiert bei reduzierter Bewegung und in getabten Tabs.
   ========================================================================== */
(function (global) {
  "use strict";

  var canvas = document.getElementById("signal");
  if (!canvas || !global.CanvasRenderingContext2D) return;

  var ctx = canvas.getContext("2d");
  var w = 0, h = 0, dpr = 1;
  var dots = [];
  var raf = null;
  var reduced = global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var CYAN = "56,241,255";
  var PINK = "255,61,139";
  var VIOLET = "139,92,255";

  function rnd(min, max) { return min + Math.random() * (max - min); }

  function buildDots() {
    var count = Math.max(28, Math.min(86, Math.round((w * h) / 22000)));
    dots = [];
    for (var i = 0; i < count; i++) {
      var hue = Math.random();
      dots.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: rnd(-0.16, 0.16),
        vy: rnd(-0.12, 0.12),
        r: rnd(0.6, 1.9),
        c: hue < 0.48 ? CYAN : (hue < 0.82 ? PINK : VIOLET),
        a: rnd(0.25, 0.75)
      });
    }
  }

  function resize() {
    dpr = Math.min(2, global.devicePixelRatio || 1);
    w = global.innerWidth;
    h = global.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildDots();
  }
  function frame() {
    ctx.clearRect(0, 0, w, h);

    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      d.x += d.vx;
      d.y += d.vy;
      if (d.x < -20) d.x = w + 20;
      if (d.x > w + 20) d.x = -20;
      if (d.y < -20) d.y = h + 20;
      if (d.y > h + 20) d.y = -20;

      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(" + d.c + "," + d.a + ")";
      ctx.fill();
    }

    var links = 0;
    for (var j = 0; j < dots.length; j++) {
      var a = dots[j];
      for (var k = j + 1; k < dots.length; k++) {
        var b = dots[k];
        var dx = a.x - b.x;
        var dy = a.y - b.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 132) {
          var alpha = (1 - dist / 132) * 0.16;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = "rgba(120,220,255," + alpha.toFixed(3) + ")";
          ctx.lineWidth = 0.6;
          ctx.stroke();
          links++;
        }
      }
    }

    /* Ein dezenter Bogen im Zentrum verleiht Tiefe ohne Streuung */
    if (links > 0) {
      var cx = w * 0.5, cy = h * 0.42;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(w, h) * 0.42, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(139,92,255,0.035)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
    resize();
    if (reduced) { drawStatic(); return; }
    raf = requestAnimationFrame(frame);
  }

  function drawStatic() {
    ctx.clearRect(0, 0, w, h);
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(" + d.c + "," + (d.a * 0.6).toFixed(2) + ")";
      ctx.fill();
    }
  }

  var resizeTimer = null;
  global.addEventListener("resize", function () {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (reduced) { resize(); drawStatic(); }
      else { start(); }
    }, 150);
  });

  global.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      if (raf) { cancelAnimationFrame(raf); raf = null; }
    } else if (reduced) {
      resize();
      drawStatic();
    } else if (!raf) {
      start();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})(window);