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
        rebuildSourcesFromPending();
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
        if ($("ovAutoCover")) $("ovAutoCover").checked = pending.auto_cover !== false;
        if ($("ovAutoLyrics")) $("ovAutoLyrics").checked = pending.auto_lyrics !== false;
        if ($("ovLocalBackend")) $("ovLocalBackend").value = pending.local_backend || "";
        if ($("ovLocalPort")) $("ovLocalPort").value = pending.local_port || "";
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
      if (!list) return;
      list.innerHTML = "";
      sourcesMeta.forEach(function (s) {
        var el = document.createElement("label");
        el.className = "src-opt" + (s.own ? " own" : "") + (s.own ? "" : " locked");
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

    /* ---------- Eigene Quellen verwalten (v1.2.0) ---------- */
    var formMode = null;   // "new" | "edit"

    function ownList() {
      if (!Array.isArray(pending.sources)) pending.sources = [];
      return pending.sources;
    }

    function openSrcForm(mode) {
      formMode = mode;
      var f = $("srcForm");
      if (!f) return;
      f.hidden = false;
      if (mode === "edit") {
        var sid = pending.source;
        var own = ownList().filter(function (x) { return x.id === sid; })[0];
        if (!own) {
          global.SunoQueue.toast(T("ov.source_only_own"), "err");
          f.hidden = true;
          return;
        }
        $("srcUrl").value = own.url || "";
        $("srcName").value = own.label || "";
        $("srcKind").value = own.kind || "custom";
      } else {
        $("srcUrl").value = "";
        $("srcName").value = "";
        $("srcKind").value = "custom";
      }
      $("srcUrl").focus();
    }

    function closeSrcForm() {
      formMode = null;
      var f = $("srcForm");
      if (f) f.hidden = true;
    }

    function saveSrcForm() {
      var url = ($("srcUrl").value || "").trim();
      if (!url) { global.SunoQueue.toast(T("ov.source_need_url"), "err"); return; }
      if (!/^https?:\/\//i.test(url)) url = "https://" + url;
      var label = ($("srcName").value || "").trim() || url.split("/")[2];
      var kind = $("srcKind").value || "custom";
      var list = ownList();
      if (formMode === "edit") {
        var sid = pending.source;
        list.forEach(function (x) {
          if (x.id === sid) { x.url = url; x.label = label; x.kind = kind; }
        });
      } else {
        var id = "own-" + Math.abs(hashStr(url)) % 100000;
        var exists = list.some(function (x) { return x.id === id; });
        if (exists) id = id + "-" + list.length;
        list.push({ id: id, label: label, url: url, kind: kind });
        pending.source = id;
      }
      rebuildSourcesFromPending();
      closeSrcForm();
      syncOptions();
    }

    function hashStr(t) {
      var h = 0, i;
      for (i = 0; i < t.length; i++) { h = ((h << 5) - h + t.charCodeAt(i)) | 0; }
      return h;
    }

    /* Baut die Anzeige-Liste neu: feste Quellen + eigene aus pending.sources */
    function rebuildSourcesFromPending() {
      var base = sourcesMeta.filter(function (s) { return !s.own && s.id !== "localbackend"; });
      var own = (pending.sources || []).map(function (x) {
        return { id: x.id, label: x.label, desc: x.url, url: x.url, kind: x.kind, own: true };
      });
      var lb = (pending.local_backend || "").trim();
      var extra = lb ? [{ id: "localbackend", label: T("ov.local_backend_label"), desc: lb, url: lb, kind: "localbackend", own: false }] : [];
      sourcesMeta = base.concat(own, extra);
      buildSourceList();
    }

    function delSource() {
      var sid = pending.source;
      var list = ownList();
      var own = list.filter(function (x) { return x.id === sid; })[0];
      if (!own) {
        global.SunoQueue.toast(T("ov.source_only_own_del"), "err");
        return;
      }
      if (!global.confirm(T("ov.source_del_confirm", { label: own.label || sid }))) return;
      pending.sources = list.filter(function (x) { return x.id !== sid; });
      if (pending.source === sid) pending.source = "auto";
      rebuildSourcesFromPending();
      syncOptions();
    }

  function saveOptions() {
      // Eigene Quellen + lokales Backend mit in die Konfiguration
      pending.sources = (pending.sources || []).filter(function (x) { return x && x.url; });
      global.SunoApi.saveConfig(pending).then(function (j) {
        cfg = j.config;
        sourcesMeta = j.sources || sourcesMeta;
        pending = Object.assign({}, cfg);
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
        if ($("ovAutoCover")) $("ovAutoCover").addEventListener("change", function (e) {
          pending.auto_cover = e.target.checked;
        });
        if ($("ovAutoLyrics")) $("ovAutoLyrics").addEventListener("change", function (e) {
          pending.auto_lyrics = e.target.checked;
        });
        if ($("ovLocalBackend")) $("ovLocalBackend").addEventListener("input", function (e) {
          pending.local_backend = e.target.value.trim();
          rebuildSourcesFromPending();
          syncOptions();
        });
        if ($("ovLocalPort")) $("ovLocalPort").addEventListener("input", function (e) {
          var v = parseInt(e.target.value, 10);
          pending.local_port = isNaN(v) ? 0 : v;
          var lb = (pending.local_backend || "").trim();
          if (lb && pending.local_port && !/:[0-9]+/.test(lb)) {
            pending.local_backend = lb.replace(/\/+$/, "") + ":" + pending.local_port;
            $("ovLocalBackend").value = pending.local_backend;
          }
          rebuildSourcesFromPending();
          syncOptions();
        });
        if ($("srcAdd")) $("srcAdd").onclick = function () { openSrcForm("new"); };
        if ($("srcEdit")) $("srcEdit").onclick = function () { openSrcForm("edit"); };
        if ($("srcDel")) $("srcDel").onclick = delSource;
        if ($("srcFormSave")) $("srcFormSave").onclick = saveSrcForm;
        if ($("srcFormCancel")) $("srcFormCancel").onclick = closeSrcForm;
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
          if ($("srcForm") && !$("srcForm").hidden) { closeSrcForm(); return; }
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
