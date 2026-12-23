/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   i18n.js  –  Sprachschicht (Englisch = Standard, Deutsch wählbar)

   Die Texte liegen in data/i18n.json (Schlüssel -> Text, Platzhalter {x}).
   Sprache wird in localStorage gehalten, damit die Wahl nach dem Neuladen bleibt.
   ========================================================================== */
(function (global) {
  "use strict";

  var I18N = { en: {}, de: {} };
  var LANG = "en";
  var STORAGE_KEY = "suno.lang.v2";

  function normalizeLang(l) {
    l = String(l || "").toLowerCase();
    return (l === "de" || l === "en") ? l : "en";
  }

  function t(key, vars) {
    var dict = I18N[LANG] || I18N.en || {};
    var s = dict[key];
    if (s == null) s = (I18N.en || {})[key];
    if (s == null) return key;
    if (vars) {
      for (var k in vars) {
        if (Object.prototype.hasOwnProperty.call(vars, k)) {
          s = s.split("{" + k + "}").join(String(vars[k]));
        }
      }
    }
    return s;
  }

  function applyI18n() {
    document.documentElement.lang = LANG;

    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var v = t(el.getAttribute("data-i18n"));
      if (v) el.innerHTML = v;
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (el) {
      var v = t(el.getAttribute("data-i18n-placeholder"));
      if (v) el.setAttribute("placeholder", v);
    });
    document.querySelectorAll("[data-i18n-title]").forEach(function (el) {
      var v = t(el.getAttribute("data-i18n-title"));
      if (v) el.setAttribute("title", v);
    });

    var hb = document.getElementById("helpBody");
    if (hb) hb.innerHTML = t("help.body");

    var b = document.getElementById("ffmpegBadge");
    if (b && b.classList.contains("on")) b.textContent = t("badge.ffmpeg_on");
    if (b && b.classList.contains("off")) b.textContent = t("badge.ffmpeg_off");

    var nb = document.getElementById("netBadge");
    var nbh = document.getElementById("netBadgeHud");
    if (nb) {
      if (nb.classList.contains("on")) nb.textContent = t("badge.online");
      else if (nb.classList.contains("off")) nb.textContent = t("badge.offline");
    }
    if (nbh) {
      if (nbh.classList.contains("on")) nbh.textContent = t("badge.online");
      else if (nbh.classList.contains("off")) nbh.textContent = t("badge.offline");
    }

    var note = document.getElementById("note");
    if (note) note.textContent = t("note.text");
  }

  function loadI18n(url) {
    return fetch(url, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j) I18N = j; })
      .catch(function () { /* Fallback: Schlüssel als Text */ });
  }

  function setLang(l) {
    LANG = normalizeLang(l);
    try { localStorage.setItem(STORAGE_KEY, LANG); } catch (_) {}
    applyI18n();
  }

  function getLang() { return LANG; }

  function initLang() {
    var stored = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch (_) {}
    LANG = normalizeLang(stored || document.documentElement.lang || "en");
  }

  global.SunoI18n = {
    t: t,
    applyI18n: applyI18n,
    loadI18n: loadI18n,
    setLang: setLang,
    getLang: getLang,
    initLang: initLang,
    normalizeLang: normalizeLang,
    data: function () { return I18N; }
  };
})(window);
