/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   api.js  –  Backend-Zugriff (Konfiguration, Zustand, Anfragen)

   Die Seite läuft auf der Domain und spricht ein Backend unter /api an.
   Der Pfad ist konfigurierbar über <body data-api="…">, ?api=… in der URL
   oder über den Backend-URL-Feld in den Optionen (SunoApi.setBase).
   ========================================================================== */
(function (global) {
  "use strict";

  var API_BASE = "/api";

  function setBase(base) {
    API_BASE = String(base || "/api").replace(/\/+$/, "") || "/api";
    return API_BASE;
  }

  function detectBase() {
    var params = new URLSearchParams(location.search);
    var fromQuery = params.get("api");
    if (fromQuery) {
      API_BASE = fromQuery.replace(/\/+$/, "");
      return;
    }
    var attr = document.body.getAttribute("data-api");
    if (attr) API_BASE = attr.replace(/\/+$/, "");
  }

  function url(path) {
    // path beginnt mit "/" -> direkt an die Basis hängen
    return API_BASE + path;
  }

  function handle(res) {
    return res.json()
      .catch(function () { return { ok: false, error: "Invalid response (HTTP " + res.status + ")" }; })
      .then(function (j) {
        if (!res.ok || !j.ok) throw new Error(j.error || ("HTTP " + res.status));
        return j;
      });
  }

  function get(path) {
    return fetch(url(path), { cache: "no-store" }).then(handle);
  }

  function post(path, body) {
    return fetch(url(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    }).then(handle);
  }

  /* ---------- Fachliche Aufrufe ---------- */
  function health()        { return get("/health"); }
  function getConfig()     { return get("/config"); }
  function saveConfig(cfg) { return post("/config", { config: cfg }); }
  function resolve(link)   { return post("/resolve", { link: link }); }
  function download(payload) { return post("/download", payload); }
  function dlProgress()    { return get("/dlprogress"); }
  function queueState()    { return get("/queue"); }
  function queueAdd(payload) { return post("/queue/add", payload); }
  function queueCancel()   { return post("/queue/cancel", {}); }
  function queueClear()    { return post("/queue/clear", {}); }

  /* ---------- Backend-Steuerung (optional, vom Backend mitgeliefert) ---------- */
  function backendStatus() {
    if (global.sunoDesktop && global.sunoDesktop.backendStatus) return global.sunoDesktop.backendStatus();
    return get("/backend/status");
  }
  function backendStart() {
    if (global.sunoDesktop && global.sunoDesktop.backendStart) return global.sunoDesktop.backendStart();
    return post("/backend/start", {});
  }
  function backendStop() {
    if (global.sunoDesktop && global.sunoDesktop.backendStop) return global.sunoDesktop.backendStop();
    return post("/backend/stop", {});
  }

  global.SunoApi = {
    detectBase: detectBase,
    setBase: setBase,
    base: function () { return API_BASE; },
    url: url,
    get: get,
    post: post,
    health: health,
    getConfig: getConfig,
    saveConfig: saveConfig,
    resolve: resolve,
    download: download,
    dlProgress: dlProgress,
    queueState: queueState,
    queueAdd: queueAdd,
    queueCancel: queueCancel,
    queueClear: queueClear,
    backendStatus: backendStatus,
    backendStart: backendStart,
    backendStop: backendStop
  };
})(window);