/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   functions/api/[[path]].js  –  Cloudflare Pages Proxy

   Leitet /api/* an das konfigurierte Backend weiter.
   Benötigt die Pages-Variable/Secret BACKEND_URL (z. B.
   https://api.dein-backend.tld) – ohne Endpunkt /api.

   Für Shared Hosting mit PHP ist api/index.php der Router; dort wird
   config/backend.json verwendet. Auf Pages läuft PHP nicht, deshalb
   diese Function.
   ========================================================================== */

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const prefix = "/api/";
  let path = url.pathname.startsWith(prefix)
    ? url.pathname.slice(prefix.length)
    : url.pathname.replace(/^\/+/, "");
  path = path.replace(/^\/+/, "");

  const backend = (env.BACKEND_URL || "").replace(/\/+$/, "");
  if (!backend) {
    return json({ ok: false, error: "BACKEND_URL not configured" }, 503);
  }

  const target = `${backend}/api/${path}${url.search}`;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  headers.set("accept", request.headers.get("accept") || "application/json");

  const body = request.method === "GET" || request.method === "HEAD"
    ? undefined
    : await request.text();
  console.log("[proxy]", request.method, url.pathname, "->", target, "bodyLen", body ? body.length : 0);

  let upstream;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: "follow"
    });
    console.log("[upstream]", upstream.status, upstream.headers.get("content-type"));
  } catch (err) {
    console.error("[proxy-error]", err);
    return json({ ok: false, error: "backend unreachable" }, 502);
  }

  const out = new Headers();
  const upType = upstream.headers.get("content-type");
  out.set("content-type", upType || "application/json");
  out.set("cache-control", "no-store");
  const allowOrigin = request.headers.get("origin");
  if (allowOrigin) out.set("access-control-allow-origin", allowOrigin);
  out.set("access-control-allow-methods", "GET,POST,OPTIONS");
  out.set("access-control-allow-headers", "Content-Type, Accept");
  out.set("access-control-max-age", "600");

  return new Response(upstream.body, { status: upstream.status, headers: out });
}

function corsHeaders(request) {
  const headers = {
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "Content-Type, Accept",
    "access-control-max-age": "600"
  };
  const origin = request.headers.get("origin");
  if (origin) headers["access-control-allow-origin"] = origin;
  return headers;
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}