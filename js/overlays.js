/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   overlays.js  –  Optionen, Hilfe, Copyright-Karte, Quellenformular, Backend

   Optionen und Formulare laufen immer als Overlay (Modal) mit Schließen
   und OK/Abbrechen. Der Körper scrollt bei Bedarf; das Overlay skaliert
   responsiv. Tooltips werden von tooltip.js über data-tip/data-tip-key
   bedient.
   ========================================================================== */
(function (global) {
  "use strict";

  var cfg = null;
  var sourcesMeta = [];
  var pending = null;
  var cardData = null;
  var formMode = null;   // "new" | "edit"
  var lastFocus = null;
  var authTouched = false;
  var srcAuthTouched = false;
  var srcAuthPreserved = false;
  var srcAuthOriginal = "";

  function $(id) { return document.getElementById(id); }
  function esc(s) { return global.SunoTrack.esc(s); }
  function T(key, vars) { return global.SunoI18n.t(key, vars); }

  function isShown(id) {
    var el = $(id);
    return !!(el && el.classList.contains("show"));
  }

  function anyOverlayShown() {
    return document.querySelectorAll(".overlay.show").length > 0;
  }

  function lockScroll(lock) {
    document.body.classList.toggle("overlay-open", !!lock);
  }

  function showOverlay(el) {
    if (!el) return;
    lastFocus = document.activeElement;
    el.classList.add("show");
    el.setAttribute("aria-hidden", "false");
    lockScroll(anyOverlayShown());
    var f = el.querySelector('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])');
    if (f) { try { f.focus(); } catch (e) { /* ignore */ } }
  }

  function hideOverlay(el) {
    if (!el) return;
    el.classList.remove("show");
    el.setAttribute("aria-hidden", "true");
    lockScroll(anyOverlayShown());
    if (lastFocus && document.contains(lastFocus)) {
      try { lastFocus.focus(); } catch (e) { /* ignore */ }
    }
    lastFocus = null;
  }

  function trapFocus(e) {
      if (e.key !== "Tab") return;
      var overlays = document.querySelectorAll(".overlay.show");
      if (!overlays.length) return;
      // Bei einem geschachtelten Dialog (Quellenformular in den Optionen)
      // gilt das zuletzt geöffnete Overlay als Fokus-Containter.
      var ov = overlays[overlays.length - 1];
    var nodes = ov.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])');
    var list = Array.prototype.filter.call(nodes, function (el) {
      return !el.disabled && el.offsetParent !== null;
    });
    if (!list.length) return;
    var first = list[0];
    var last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ---------- Quellen: Auswahl, Beschreibung, Auth ---------- */
  function findSource(id) {
    for (var i = 0; i < sourcesMeta.length; i++) {
      if (sourcesMeta[i].id === id) return sourcesMeta[i];
    }
    return null;
  }

  function updateSourceDesc() {
      if (!pending) return;

      var custom = $("customRow");
      if (custom) custom.classList.toggle("show", pending.source === "custom");
    }

    function selectSource(id) {
      pending.source = id;
      var s = findSource(id);
      authTouched = false;
      pending.source_auth = (s && s.own && s.auth) ? s.auth : "";
      updateSourceDesc();
      syncOptions();
    }

    function buildSourceList() {
      var list = $("sourceList");
      if (!list) return;
      list.innerHTML = ""; // Werte werden vorher mit esc() escaped; Markup ist statisch.
      sourcesMeta.forEach(function (s) {
        var el = document.createElement("label");
        el.className = "src-opt" + (s.own ? " own" : "");
        el.dataset.id = s.id;
        el.innerHTML = '<input type="radio" name="src" value="' + esc(s.id) + '">' +
          '<span><span class="src-label">' + esc(s.label || s.id) + '</span>' +
          '<span class="src-desc">' + esc(s.desc || s.url || "") + '</span></span>';
        el.addEventListener("click", function () { selectSource(s.id); });
        list.appendChild(el);
      });
      updateSourceDesc();
    }

    function syncSourceCards() {
      document.querySelectorAll(".src-opt").forEach(function (el) {
        var on = el.dataset.id === pending.source;
        el.classList.toggle("active", on);
        var inp = el.querySelector("input");
        if (inp) inp.checked = on;
      });
    }

  function rebuildSourcesFromPending() {
    var base = sourcesMeta.filter(function (s) { return !s.own && s.id !== "localbackend"; });
    var own = (pending.sources || []).map(function (x) {
      return { id: x.id, label: x.label, desc: x.url, url: x.url, kind: x.kind, own: true, auth: x.auth || "", auth_set: !!x.auth_set };
    });
    var lb = (pending.local_backend || "").trim();
    var extra = lb ? [{
      id: "localbackend",
      label: T("ov.local_backend"),
      desc: lb,
      url: lb,
      kind: "localbackend",
      own: false
    }] : [];
    sourcesMeta = base.concat(own, extra);
    buildSourceList();
  }

  function ownList() {
    if (!Array.isArray(pending.sources)) pending.sources = [];
    return pending.sources;
  }

  /* ---------- Ordner-Browser ---------- */
  var dirState = { path: "", parent: "" };

  function dirEsc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function dirItem(label, sub, path, up) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "dir-item" + (up ? " is-up" : "");
    b.innerHTML = '<span class="dir-icon">' + (up ? "↑" : "▸") + '</span>' +
      '<span class="dir-name">' + dirEsc(label) + '</span>' +
      '<span class="dir-sub">' + dirEsc(sub || "") + '</span>';
    b.addEventListener("click", function () { dirLoad(path); });
    return b;
  }

  async function dirLoad(path) {
    var p = (path || "").trim();
    var status = $("#dirStatus");
    try {
      // Desktop lädt die UI von file://; ein relativer /api/...-Pfad wäre dann
      // file:///api/... und würde schlagen. Immer die konfigurierte API-Basis nutzen.
      var apiBase = (global.SunoApi && global.SunoApi.base ? global.SunoApi.base() : "")
        .replace(/\/+$/, "");
      var r = await fetch(apiBase + "/api/fs/list?path=" + encodeURIComponent(p), { cache: "no-store" });
      var d = await r.json();
      if (!d.ok) {
        $("#dirList").innerHTML = "";
        $("#dirCurrent").textContent = p || "";
        if (status) status.textContent = d.error || "Ordner nicht gefunden.";
        return;
      }
      dirState.path = d.path || "";
      dirState.parent = d.parent || "";
      $("#dirPath").value = d.path || "";
      $("#dirCurrent").textContent = d.path || "";
      if (status) status.textContent = "";
      var list = $("#dirList");
      list.innerHTML = "";
      if (d.parent) list.appendChild(dirItem("Zurück", d.parent, d.parent, true));
      (d.dirs || []).forEach(function (x) {
        list.appendChild(dirItem(x.name || x.path, x.path, x.path, false));
      });
      if (!(d.dirs || []).length && !d.parent) {
        var empty = document.createElement("div");
        empty.className = "dir-browser-status";
        empty.textContent = "Keine Unterordner.";
        list.appendChild(empty);
      }
    } catch (e) {
      if (status) status.textContent = "Ordner konnte nicht gelesen werden: " + (e && e.message ? e.message : e);
    }
  }

  function openDirBrowser() {
    if (!pending) return;
    var m = $("#dirBrowser");
    if (!m) return;
    m.classList.add("show");
    m.setAttribute("aria-hidden", "false");
    if ($("#dirStatus")) $("#dirStatus").textContent = "";
    dirLoad((pending.out_dir || (cfg && cfg.out_dir) || "").trim());
  }

  function closeDirBrowser() {
    var m = $("#dirBrowser");
    if (!m) return;
    m.classList.remove("show");
    m.setAttribute("aria-hidden", "true");
  }

  function chooseDir() {
    if (!dirState.path) return;
    pending.out_dir = dirState.path;
    if ($("#ovOutDir")) $("#ovOutDir").value = dirState.path;
    closeDirBrowser();
    saveOptions();
  }

  function wireDirBrowser() {
    if ($("dirBrowserClose")) $("dirBrowserClose").onclick = closeDirBrowser;
    if ($("dirCancel")) $("dirCancel").onclick = closeDirBrowser;
    if ($("dirChoose")) $("dirChoose").onclick = chooseDir;
    if ($("dirUp")) $("dirUp").onclick = function () { if (dirState.parent) dirLoad(dirState.parent); };
    if ($("dirGo")) $("dirGo").onclick = function () { dirLoad($("dirPath").value); };
    if ($("dirPath")) $("dirPath").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); dirLoad(this.value); }
    });
    if ($("dirBrowser")) $("dirBrowser").addEventListener("click", function (e) {
      if (e.target === this) closeDirBrowser();
    });
  }

  /* ---------- Optionen: öffnen / schließen ---------- */
  function openOptions() {
    authTouched = false;
    pending = Object.assign({}, cfg || {});
    if (!sourcesMeta.length && cfg && cfg.source) {
      // Notnagel, falls die Quellenliste noch nicht geladen wurde
      sourcesMeta = [{ id: cfg.source, label: cfg.source, desc: "" }];
    }
    rebuildSourcesFromPending();
    syncOptions();
    if ($("beApi")) $("beApi").value = global.SunoApi.base();
    if ($("beStatus")) {
      $("beStatus").textContent = "Bereit …";
      $("beStatus").className = "be-status";
    }
    showOverlay($("overlay"));
    scrollOverlayBody("overlay", true);
  }

  function closeOptions() {
    hideOverlay($("overlay"));
  }

  function syncOptions() {
    if (!pending) return;

    document.querySelectorAll("#brSeg button").forEach(function (b) {
      b.classList.toggle("active", Number(b.dataset.br) === Number(pending.mp3_bitrate));
    });
    document.querySelectorAll("#langSeg button").forEach(function (b) {
      b.classList.toggle("active", (b.dataset.lang || "en") === (pending.language || "en"));
    });

    syncSourceCards();
        updateSourceDesc();

    $("customSource").value = pending.custom_source || "";
    if ($("ovAutoCover")) $("ovAutoCover").checked = pending.auto_cover !== false;
    if ($("ovAutoLyrics")) $("ovAutoLyrics").checked = pending.auto_lyrics !== false;
    if ($("ovLocalBackend")) $("ovLocalBackend").value = pending.local_backend || "";
    if ($("ovLocalPort")) $("ovLocalPort").value = pending.local_port || "";
    if ($("ovCover")) $("ovCover").checked = !!pending.cover_tags;
    if ($("ovPause")) $("ovPause").value = pending.pause_seconds != null ? pending.pause_seconds : 4;
    if ($("ovOutDir")) $("ovOutDir").value = pending.out_dir || "";
    var selSource = findSource(pending.source) || {};
    var authStored = typeof pending.source_auth_set === "boolean"
      ? pending.source_auth_set
      : !!pending.source_auth;
    if (!authStored) authStored = !!(selSource.auth_set || selSource.auth);
    var authValue = "";
    if (authTouched) authValue = pending.source_auth || "";
    else if (!authStored) authValue = pending.source_auth || "";
    if ($("ovSourceAuth")) {
      $("ovSourceAuth").value = authValue;
      $("ovSourceAuth").placeholder = (authTouched || !authStored)
        ? ""
        : "gespeichert – zum Ändern neu eingeben";
    }
    if ($("ovPath")) $("ovPath").textContent = "config: " + (cfg ? "config.json" : "");
  }

  function scrollOverlayBody(id, top) {
    var ov = $(id);
    var body = ov ? ov.querySelector(".ov-body") : null;
    if (!body) return;
    try { body.scrollTop = top ? 0 : body.scrollHeight; } catch (e) { /* ignore */ }
  }

  /* ---------- Eigene Quellen verwalten ---------- */
  function openSrcForm(mode) {
    formMode = mode;
    var ov = $("srcFormOverlay");
    if (!ov) return;

    $("srcFormTitle").textContent = T(mode === "edit" ? "ov.source_edit" : "ov.source_add");

    if (mode === "edit") {
      var sid = pending.source;
      var own = ownList().filter(function (x) { return x.id === sid; })[0];
      if (!own) {
        global.SunoQueue.toast(T("ov.source_only_own"), "err");
        return;
      }
      $("srcUrl").value = own.url || "";
      $("srcName").value = own.label || "";
      $("srcKind").value = own.kind || "custom";
      srcAuthPreserved = !!(own.auth_set || own.auth) && !own.auth;
      srcAuthTouched = false;
      srcAuthOriginal = own.auth || "";
      $("srcAuth").value = own.auth || "";
    } else {
      $("srcUrl").value = "";
      $("srcName").value = "";
      $("srcKind").value = "custom";
      srcAuthPreserved = false;
      srcAuthTouched = false;
      srcAuthOriginal = "";
      $("srcAuth").value = "";
    }

    if ($("srcAuth")) {
      $("srcAuth").placeholder = srcAuthPreserved
        ? "gespeichert – leer lassen, um sie zu behalten"
        : "";
    }
    showOverlay(ov);
    $("srcUrl").focus();
  }

  function closeSrcForm() {
    formMode = null;
    hideOverlay($("srcFormOverlay"));
  }

  function saveSrcForm() {
    var url = ($("srcUrl").value || "").trim();
    if (!url) {
      global.SunoQueue.toast(T("ov.source_need_url"), "err");
      return;
    }
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    var label = ($("srcName").value || "").trim() || url.split("/")[2];
    var kind = $("srcKind").value || "custom";
    var auth = ($("srcAuth").value || "").trim();
    var list = ownList();
    var srcNow = ($("srcAuth").value || "").trim();
    srcAuthTouched = srcNow !== srcAuthOriginal;
    var preserveAuth = srcAuthPreserved && !srcAuthTouched;

    if (formMode === "edit") {
      var sid = pending.source;
      var found = false;
      list.forEach(function (x) {
        if (x.id === sid) {
          x.url = url;
          x.label = label;
          x.kind = kind;
          if (preserveAuth) delete x.auth;
          else x.auth = auth;
          found = true;
        }
      });
      if (!found) {
        global.SunoQueue.toast(T("ov.source_only_own"), "err");
        return;
      }
      pending.source = sid;
      if (preserveAuth) delete pending.source_auth;
      else pending.source_auth = auth;
    } else {
      var id = "own-" + Math.abs(hashStr(url)) % 100000;
      if (list.some(function (x) { return x.id === id; })) id = id + "-" + list.length;
      list.push({ id: id, label: label, url: url, kind: kind, auth: auth });
      pending.source = id;
      if (auth) pending.source_auth = auth;
      else delete pending.source_auth;
    }

    global.SunoApi.saveConfig(pending).then(function (j) {
      cfg = j.config;
      sourcesMeta = j.sources || sourcesMeta;
      pending = Object.assign({}, cfg);
      syncOptions();
      closeSrcForm();
      global.SunoQueue.toast(T("toast.added", { n: 1 }), "ok");
    }).catch(function (e) {
      global.SunoQueue.toast(T("toast.error", { msg: e.message }), "err");
    });
  }

  function hashStr(t) {
    var h = 0, i;
    for (i = 0; i < t.length; i++) { h = ((h << 5) - h + t.charCodeAt(i)) | 0; }
    return h;
  }

  function delSource() {
    var sid = pending.source;
    var own = ownList().filter(function (x) { return x.id === sid; })[0];
    if (!own) {
      global.SunoQueue.toast(T("ov.source_only_own_del"), "err");
      return;
    }
    if (!global.confirm(T("ov.source_del_confirm", { label: own.label || sid }))) return;
    pending.sources = ownList().filter(function (x) { return x.id !== sid; });
    if (pending.source === sid) pending.source = "mureka";
    rebuildSourcesFromPending();
    syncOptions();
  }

  function saveOptions(keepOpen) {
    pending.sources = (pending.sources || []).filter(function (x) { return x && x.url; });

    // Auth nur senden/ändern, wenn das Feld tatsächlich bearbeitet wurde.
    // Sonst Schlüssel weglassen, damit der gespeicherte Wert erhalten bleibt
    // (und nicht erneut an den Client gesendet wird).
    var sel = (pending.sources || []).filter(function (x) { return x && x.id === pending.source; })[0];
    var metaSel = ownList().filter(function (x) { return x.id === pending.source; })[0];

    if (authTouched) {
      var a = pending.source_auth || "";
      (pending.sources || []).forEach(function (x) {
        if (!x) return;
        if (x.id === pending.source) x.auth = a;
        else delete x.auth;
      });
      if (sel) sel.auth = a;
      if (metaSel) metaSel.auth = a;
      pending.source_auth = a;
    } else {
      // Nicht bearbeitet: keine Auth-Schluessel senden. Der Server behaelt
      // die gespeicherten Werte; nur ein echtes Leeren (Feld bearbeitet)
      // loescht sie.
      delete pending.source_auth;
      (pending.sources || []).forEach(function (x) {
        if (x) delete x.auth;
      });
      if (sel) delete sel.auth;
      if (metaSel) delete metaSel.auth;
    }

    global.SunoApi.saveConfig(pending).then(function (j) {
      cfg = j.config;
      sourcesMeta = j.sources || sourcesMeta;
      pending = Object.assign({}, cfg);
      global.SunoI18n.setLang(cfg.language || "en");
      if (global.SunoApp && global.SunoApp.applyConfig) global.SunoApp.applyConfig(cfg);
      if (!keepOpen) closeOptions();
      global.SunoQueue.toast(T("toast.settingsSaved"), "ok");
    }).catch(function (e) {
      global.SunoQueue.toast(T("toast.error", { msg: e.message }), "err");
    });
  }

  /* ---------- Backend / Server ---------- */
  function setBackendStatus(text, kind) {
    var el = $("beStatus");
    if (!el) return;
    el.textContent = text;
    el.className = "be-status" + (kind ? " " + kind : "");
  }

  function currentApiBase() {
    var v = $("beApi");
    var raw = v && v.value.trim() ? v.value.trim() : global.SunoApi.base();
    return global.SunoApi.setBase(raw.replace(/\/+$/, ""));
  }

  function refreshBackend() {
    currentApiBase();
    return global.SunoApi.health().then(function (h) {
      setBackendStatus(
        "Backend: online\n" +
        "ffmpeg: " + (h.ffmpeg ? "ja" : "nein") + "\n" +
        "Version: " + (h.version || "—") + "\n" +
        "API: " + global.SunoApi.base(),
        "ok"
      );
    }).catch(function (e) {
      setBackendStatus("Backend: offline\n" + e.message, "err");
    });
  }

  function backendControl(action) {
    currentApiBase();
    var fn = action === "start" ? global.SunoApi.backendStart : global.SunoApi.backendStop;
    var label = action === "start" ? "Start" : "Stop";
    return fn().then(function (j) {
      if (action === "start" && j && j.port) {
        var base = "http://127.0.0.1:" + j.port + "/api";
        global.SunoApi.setBase(base);
        if ($("beApi")) $("beApi").value = base;
      }
      if (action === "start" && j && j.ok) {
        // Wenn eine lokale Backend-Quelle konfiguriert ist, wird sie beim
        // Starten automatisch als Quelle ausgewaehlt und gespeichert.
        var lb = (pending.local_backend || "").trim();
        if (lb) {
          pending.source = "localbackend";
          rebuildSourcesFromPending();
          syncOptions();
          saveOptions(true);
        }
      }
      var bits = ["Backend: " + label];
      bits.push(j.ok ? "ok" : (j.error || "unbekannt"));
      if (j.port) bits.push("Port " + j.port);
      if (j.already) bits.push("bereits gestartet");
      setBackendStatus(bits.join(" | "), j.ok ? "ok" : "err");
      if (j.ok) refreshBackend();
    }).catch(function (e) {
      setBackendStatus("Backend " + label + " fehlgeschlagen: " + e.message, "err");
    });
  }

  function transferConfig() {
  authTouched = false;
    currentApiBase();
    return global.SunoApi.getConfig().then(function (j) {
      cfg = j.config;
      sourcesMeta = j.sources || sourcesMeta;
      pending = Object.assign({}, cfg);
      syncOptions();
      if (global.SunoApp && global.SunoApp.applyConfig) global.SunoApp.applyConfig(cfg);
      setBackendStatus(
        "Konfiguration übernommen\n" +
        "Quelle: " + (pending.source || "—") + "\n" +
        "Backend: " + global.SunoApi.base(),
        "ok"
      );
    }).catch(function (e) {
      setBackendStatus("Übernehmen fehlgeschlagen:\n" + e.message, "err");
    });
  }

  /* ---------- Hilfe ---------- */
  function openHelp() {
    $("helpBody").innerHTML = T("help.body");
    showOverlay($("helpOverlay"));
    scrollOverlayBody("helpOverlay", true);
  }
  function closeHelp() {
    hideOverlay($("helpOverlay"));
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

    // Alle dynamischen Werte in dieser Karte werden vorher escaped (e2/list).
    // Der restliche Aufbau ist statisches Markup.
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
      showOverlay($("copyOverlay"));
      scrollOverlayBody("copyOverlay", true);
    }).catch(function (e) {
      global.SunoQueue.toast(T("toast.error", { msg: e.message }), "err");
    });
  }

  function closeCopy() {
    hideOverlay($("copyOverlay"));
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
    if ($("srcFormClose")) $("srcFormClose").onclick = closeSrcForm;
    if ($("srcFormOverlay")) {
      $("srcFormOverlay").addEventListener("click", function (e) {
        if (e.target === $("srcFormOverlay")) closeSrcForm();
      });
    }

    $("ovPause").addEventListener("change", function (e) {
      pending.pause_seconds = Number(e.target.value) || 0;
    });
    if ($("customSource")) $("customSource").addEventListener("input", function (e) {
      pending.custom_source = e.target.value.trim();
    });
    if ($("ovSourceAuth")) $("ovSourceAuth").addEventListener("input", function (e) {
      authTouched = true;
      pending.source_auth = e.target.value;
      var s = findSource(pending.source);
      if (s && s.own) s.auth = pending.source_auth;
    });
    $("ovOutDir").addEventListener("input", function (e) {
      pending.out_dir = e.target.value.trim();
    });
    if ($("ovPickDir")) $("ovPickDir").onclick = openDirBrowser;
    wireDirBrowser();

    $("ovOk").onclick = saveOptions;

    if ($("beTest")) $("beTest").onclick = refreshBackend;
    if ($("beStart")) $("beStart").onclick = function () { backendControl("start"); };
    if ($("beStop")) $("beStop").onclick = function () { backendControl("stop"); };
    if ($("beTransfer")) $("beTransfer").onclick = transferConfig;
    if ($("beApi")) {
      $("beApi").addEventListener("keydown", function (e) {
        if (e.key === "Enter") refreshBackend();
      });
    }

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
      if (e.key === "Tab") { trapFocus(e); return; }
      if (e.key !== "Escape") return;
      if (isShown("srcFormOverlay")) { closeSrcForm(); return; }
      if (isShown("overlay")) { closeOptions(); return; }
      if (isShown("helpOverlay")) { closeHelp(); return; }
      if (isShown("copyOverlay")) { closeCopy(); return; }
      if (isShown("reportOverlay") && global.SunoQueue) global.SunoQueue.closeReport();
          });
        }

        global.SunoOverlays = {
    wire: wire,
    setConfig: function (c, s) {
      cfg = c;
      sourcesMeta = s || [];
      if (sourcesMeta.length) buildSourceList();
    },
    getConfig: function () { return cfg; },
    getSources: function () { return sourcesMeta; },
    openOptions: openOptions,
    openHelp: openHelp,
    openCopy: openCopy,
    refreshBackend: refreshBackend,
    transferConfig: transferConfig
  };
})(window);