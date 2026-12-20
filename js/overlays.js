/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   overlays.js  –  Optionen, Hilfe, Copyright-Karte

   Optionen wirken auf das Backend (config.json) und die Anzeige dieser Seite.
   ========================================================================== */
(function (global) {
  "use strict";

  var cfg = null;
  var sourcesMeta = [];
  var pending = null;
  var cardData = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return global.SunoTrack.esc(s); }
  function T(key, vars) { return global.SunoI18n.t(key, vars); }

  /* ---------- Optionen: öffnen / schließen ---------- */
  function openOptions() {
    pending = Object.assign({}, cfg || {});
    if (!sourcesMeta.length && cfg && cfg.source) {
      // Notnagel, falls die Quellenliste noch nicht geladen wurde
      sourcesMeta = [{ id: cfg.source, label: cfg.source, desc: "" }];
    }
    buildSourceList();
    syncOptions();
    $("overlay").classList.add("show");
    $("overlay").setAttribute("aria-hidden", "false");
  }

  function closeOptions() {
    $("overlay").classList.remove("show");
    $("overlay").setAttribute("aria-hidden", "true");
  }

  function syncOptions() {
    if (!pending) return;
    document.querySelectorAll("#brSeg button").forEach(function (b) {
      b.classList.toggle("active", Number(b.dataset.br) === Number(pending.mp3_bitrate));
    });
    document.querySelectorAll(".src-opt").forEach(function (el) {
      var on = el.dataset.id === pending.source;
      el.classList.toggle("active", on);
      var inp = el.querySelector("input");
      if (inp) inp.checked = on;
    });
    $("customRow").classList.toggle("show", pending.source === "custom");
    $("customSource").value = pending.custom_source || "";
    $("ovCover").checked = !!pending.cover_tags;
    $("ovPause").value = pending.pause_seconds != null ? pending.pause_seconds : 4;
    $("ovOutDir").value = pending.out_dir || "";
    document.querySelectorAll("#langSeg button").forEach(function (b) {
      b.classList.toggle("active", (b.dataset.lang || "en") === (pending.language || "en"));
    });
    $("ovPath").textContent = "config: " + (cfg ? "config.json" : "");
  }

  function buildSourceList() {
    var list = $("sourceList");
    list.innerHTML = "";
    sourcesMeta.forEach(function (s) {
      var el = document.createElement("label");
      el.className = "src-opt";
      el.dataset.id = s.id;
      el.innerHTML = '<input type="radio" name="src" value="' + esc(s.id) + '">' +
        '<span><span class="src-label">' + esc(s.label) + '</span>' +
        '<span class="src-desc">' + esc(s.desc || "") + '</span></span>';
      el.addEventListener("click", function () {
        pending.source = s.id;
        syncOptions();
      });
      list.appendChild(el);
    });
  }

  function saveOptions() {
    global.SunoApi.saveConfig(pending).then(function (j) {
      cfg = j.config;
      sourcesMeta = j.sources || sourcesMeta;
      global.SunoI18n.setLang(cfg.language || "en");
      global.SunoApp.applyConfig(cfg);
      closeOptions();
      global.SunoQueue.toast(T("toast.settingsSaved"), "ok");
    }).catch(function (e) {
      global.SunoQueue.toast(T("toast.error", { msg: e.message }), "err");
    });
  }

  /* ---------- Hilfe ---------- */
  function openHelp() {
    $("helpBody").innerHTML = T("help.body");
    $("helpOverlay").classList.add("show");
    $("helpOverlay").setAttribute("aria-hidden", "false");
  }
  function closeHelp() {
    $("helpOverlay").classList.remove("show");
    $("helpOverlay").setAttribute("aria-hidden", "true");
  }

  /* ---------- Copyright / JSON-Karte ---------- */
  function loadCard() {
    if (cardData) return Promise.resolve(cardData);
    return fetch("data/copyright-card.json", { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("copyright-card.json missing");
        return r.json();
      })
      .then(function (j) { cardData = j; return j; });
  }

  function cardLang(card) {
    var L = global.SunoI18n.getLang();
    return (card.translations && card.translations[L]) ||
           (card.translations && card.translations.en) || {};
  }

  function renderCard(card) {
    var tr = cardLang(card) || {};
    var dev = card.developer || {};
    var rights = card.rights || {};
    var trRights = tr.rights || {};
    var uni = card.universe || {};
    var trUni = tr.universe || {};
    var e2 = function (v) { return esc(String(v == null ? "" : v)); };
    var list = function (arr) {
          return Array.isArray(arr) ? arr.map(function (x) { return "<li>" + e2(x) + "</li>"; }).join("") : "";
        };

        var contact = card.contact || {};
        var linkLabels = {
          web_radio: "Webradio",
          web_lyvra: "WEBLYVRA",
          artist_discovery: "Artist Discovery",
          psy_engine: "PSY-ENGINE",
          soundcloud: "SoundCloud",
                github: "GitHub",
                email: "E-Mail"
              };
              var links = Object.keys(contact).filter(function (k) { return contact[k]; }).map(function (k) {
                var raw = String(contact[k]);
                var href = raw.indexOf("@") > -1 ? "mailto:" + raw : raw;
                var label = linkLabels[k] || (raw.indexOf("@") > -1 ? "E-Mail" : k);
                return '<a href="' + e2(href) + '" target="_blank" rel="noopener noreferrer">' +
                  e2(label) + ' <span aria-hidden="true">↗</span></a>';
              }).join("");
        var networkHtml = links ? '<div class="card-h">Network</div><div class="card-links">' + links + '</div>' : "";

    var systems = (tr.systems || card.systems || []).map(function (s) {
      return '<div class="card-cell"><div class="k">' + e2(s.short_name) + '</div>' +
        '<div class="v">' + e2(s.full_name || "") + '</div>' +
        '<div class="card-note">' + e2(s.focus || "") + '</div>' +
        (Array.isArray(s.capabilities) ? '<ul class="card-list">' + list(s.capabilities) + '</ul>' : "") +
        '</div>';
    }).join("");

    return '<div class="card-grid">' +
      '<div class="card-cell"><div class="k">Name</div><div class="v">' + e2(dev.name) + '</div></div>' +
      '<div class="card-cell"><div class="k">Brand</div><div class="v">' + e2(dev.brand) + '</div></div>' +
      '<div class="card-cell"><div class="k">Role</div><div class="v">' +
        e2(tr.developer && tr.developer.role ? tr.developer.role : dev.role) + '</div></div>' +
      '<div class="card-cell"><div class="k">Signature</div><div class="v">' + e2(dev.signature) + '</div></div>' +
      '</div>' +
      (tr.developer && tr.developer.description
        ? '<p>' + e2(tr.developer.description) + '</p>'
        : (dev.description ? '<p>' + e2(dev.description) + '</p>' : "")) +
      '<div class="card-h">Systems</div><div class="card-grid">' + systems + '</div>' +
      '<div class="card-h">' + e2(uni.name || "") + '</div>' +
      (trUni.motto ? '<p><i>' + e2(trUni.motto) + '</i></p>' : "") +
      (trUni.description
        ? '<p>' + e2(trUni.description) + '</p>'
        : (uni.description ? '<p>' + e2(uni.description) + '</p>' : "")) +
      (Array.isArray(uni.aesthetic) ? '<ul class="card-list">' + list(uni.aesthetic) + '</ul>' : "") +
      '<div class="card-h">Rights</div>' +
      '<p>' + e2(rights.copyright_notice || "") + '<br>' +
        e2(trRights.rights_reserved || rights.rights_reserved || "") + '<br>' +
        e2(trRights.license || rights.license || "") + '</p>' +
      ((trRights.notice || rights.notice)
        ? '<p class="card-note">' + e2(trRights.notice || rights.notice) + '</p>' : "") +
              networkHtml +
              '<div class="card-h">Raw JSON</div>' +
      '<pre class="card-json">' + e2(JSON.stringify(card, null, 2)) + '</pre>';
  }

  function openCopy() {
    loadCard().then(function (card) {
      $("copyBody").innerHTML = renderCard(card);
      $("copyPath").textContent = "666DEVELOPMENT_Creative_System_Designer.json";
      $("copyOverlay").classList.add("show");
      $("copyOverlay").setAttribute("aria-hidden", "false");
    }).catch(function (e) {
      global.SunoQueue.toast(T("toast.error", { msg: e.message }), "err");
    });
  }

  function closeCopy() {
    $("copyOverlay").classList.remove("show");
    $("copyOverlay").setAttribute("aria-hidden", "true");
  }

  /* ---------- Verdrahtung ---------- */
  function wire(app) {
    $("btnOptions").onclick = openOptions;
    $("ovClose").onclick = closeOptions;
    $("ovCancel").onclick = closeOptions;
    $("overlay").addEventListener("click", function (e) {
      if (e.target === $("overlay")) closeOptions();
    });

    $("brSeg").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-br]");
      if (!b) return;
      pending.mp3_bitrate = Number(b.dataset.br);
      syncOptions();
    });

    $("langSeg").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-lang]");
      if (!b) return;
      pending.language = b.dataset.lang;
      global.SunoI18n.setLang(b.dataset.lang);
      syncOptions();
    });

    $("ovCover").addEventListener("change", function (e) { pending.cover_tags = e.target.checked; });
    $("ovPause").addEventListener("change", function (e) {
      pending.pause_seconds = Number(e.target.value) || 0;
    });
    $("customSource").addEventListener("input", function (e) {
      pending.custom_source = e.target.value.trim();
    });
    $("ovOutDir").addEventListener("input", function (e) {
      pending.out_dir = e.target.value.trim();
    });
    $("ovPickDir").onclick = function () {
      global.SunoQueue.toast(T("toast.pickDirDesktopOnly"), "err");
    };

    $("ovOk").onclick = saveOptions;

    $("btnHelp").onclick = openHelp;
    $("helpClose").onclick = closeHelp;
    $("helpOk").onclick = closeHelp;
    $("helpOverlay").addEventListener("click", function (e) {
      if (e.target === $("helpOverlay")) closeHelp();
    });

    $("btnCopyright").onclick = openCopy;
    $("copyClose").onclick = closeCopy;
    $("copyOk").onclick = closeCopy;
    $("copyOverlay").addEventListener("click", function (e) {
      if (e.target === $("copyOverlay")) closeCopy();
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if ($("overlay").classList.contains("show")) closeOptions();
      if ($("helpOverlay").classList.contains("show")) closeHelp();
      if ($("copyOverlay").classList.contains("show")) closeCopy();
    });
  }

  global.SunoOverlays = {
    wire: wire,
    setConfig: function (c, s) {
      cfg = c;
      sourcesMeta = s || [];
      if (sourcesMeta.length) buildSourceList();   // Liste sofort aufbauen
    },
    getConfig: function () { return cfg; },
    getSources: function () { return sourcesMeta; },
    openOptions: openOptions,
    openHelp: openHelp,
    openCopy: openCopy
  };
})(window);
