/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   tooltip.js  –  Tooltips bei Mausover und Tastaturfokus

   Nutzung: Element mit data-tip="Text" oder data-tip-key="i18n.key".
   Der Tooltip ist rein dekorativ, hat pointer-events:none und bleibt
   außerhalb der Klickfläche.
   ========================================================================== */
(function (global) {
  "use strict";

  var tip = null;

  function ensure() {
    if (tip && tip.isConnected) return tip;
    tip = document.createElement("div");
    tip.className = "tooltip";
    tip.setAttribute("role", "tooltip");
    tip.setAttribute("aria-hidden", "true");
    document.body.appendChild(tip);
    return tip;
  }

  function textFor(el) {
    var key = el.getAttribute("data-tip-key");
    if (key) {
      var t = "";
      try {
        if (global.SunoI18n && global.SunoI18n.t) t = global.SunoI18n.t(key);
      } catch (e) { /* ignore */ }
      if (t) return t;
    }
    return el.getAttribute("data-tip") || "";
  }

  function place(el) {
    var t = ensure();
    var r = el.getBoundingClientRect();
    var b = t.getBoundingClientRect();
    var gap = 10;
    var left = r.left + (r.width - b.width) / 2;
    var top = r.top - b.height - gap;

    if (top < 8) top = r.bottom + gap;
    if (top + b.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - b.height - 8);

    left = Math.max(8, Math.min(left, window.innerWidth - b.width - 8));

    t.style.left = Math.round(left) + "px";
    t.style.top = Math.round(top) + "px";
  }

  function show(el) {
    var text = textFor(el);
    if (!text) return;
    var t = ensure();
    t.textContent = text;
    t.classList.add("show");
    t.setAttribute("aria-hidden", "false");
    place(el);
  }

  function hide() {
    if (!tip) return;
    tip.classList.remove("show");
    tip.setAttribute("aria-hidden", "true");
  }

  function target(e) {
    var el = e.target;
    if (!el || !el.closest) return null;
    return el.closest("[data-tip],[data-tip-key]");
  }

  document.addEventListener("mouseover", function (e) {
    var el = target(e);
    if (el) show(el);
  }, true);

  document.addEventListener("mouseout", function (e) {
    var from = target(e);
    var to = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest("[data-tip],[data-tip-key]") : null;
    if (from && from !== to) hide();
  }, true);

  document.addEventListener("focusin", function (e) {
    var el = target(e);
    if (el) show(el);
  }, true);

  document.addEventListener("focusout", function (e) {
    var el = target(e);
    if (el) hide();
  }, true);

  window.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);

  global.SunoTooltip = { show: show, hide: hide };
})(window);