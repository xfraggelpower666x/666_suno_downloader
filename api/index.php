<?php
/* ==========================================================================
   666SOUNDsDESIGn · Suno Downloader – Web Edition
   api/index.php  –  schlanker Router für Shared Hosting (PHP)

   Aufruf:  https://deine-domain.tld/api/index.php?r=health
   Die Seite ruft  /api/health  auf -> per .htaccess auf diese Datei umgeschrieben.

   Voraussetzung: PHP 7.4+, allow_url_fopen = On (oder cURL).
   Konfiguration: ../config/backend.json  (nicht im Webroot ablegen, siehe README)
   ========================================================================== */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$CFG_FILE = __DIR__ . '/../config/backend.json';
$cfg = is_file($CFG_FILE) ? json_decode((string)file_get_contents($CFG_FILE), true) : null;
if (!is_array($cfg) || empty($cfg['backend'])) {
    http_response_code(503);
    echo json_encode(['ok' => false, 'error' => 'backend not configured'], JSON_UNESCAPED_UNICODE);
    exit;
}

$BACKEND = rtrim((string)$cfg['backend'], '/');

/* ---------- Route bestimmen: ?r=… oder PATH_INFO ---------- */
$route = $_GET['r'] ?? '';
if ($route === '') {
    $route = trim((string)($_SERVER['PATH_INFO'] ?? ''), '/');
}
if ($route === '') {
    $uri  = (string)($_SERVER['REQUEST_URI'] ?? '');
    $path = (string)parse_url($uri, PHP_URL_PATH);
    $route = preg_replace('#^.*?/api/#', '', $path);
    $route = trim((string)$route, '/');
}
$route = preg_replace('#[^a-zA-Z0-9_\-/]#', '', $route);

$ALLOWED_GET  = ['health', 'version', 'config', 'queue', 'dlprogress', 'probe', 'backend/status'];
$ALLOWED_POST = ['config', 'resolve', 'download', 'queue/add', 'queue/cancel', 'queue/clear', 'backend/start', 'backend/stop'];

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    if (!in_array($route, $ALLOWED_GET, true)) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'not found'], JSON_UNESCAPED_UNICODE);
        exit;
    }
} else {
    if (!in_array($route, $ALLOWED_POST, true)) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'not found'], JSON_UNESCAPED_UNICODE);
        exit;
    }
}

$url = $BACKEND . '/' . $route;
$body = null;
if ($method !== 'GET') {
    $raw = file_get_contents('php://input');
    $body = ($raw === false || $raw === '') ? '{}' : $raw;
}

/* ---------- Weiterleitung an das Backend ---------- */
$ctx = stream_context_create([
    'http' => [
        'method'        => $method,
        'header'        => "Content-Type: application/json\r\n" . "Accept: application/json\r\n",
        'content'       => $body ?? '',
        'timeout'       => 600,
        'ignore_errors' => true,
    ],
]);

$resp = @file_get_contents($url, false, $ctx);
if ($resp === false) {
    http_response_code(502);
    echo json_encode(['ok' => false, 'error' => 'backend unreachable'], JSON_UNESCAPED_UNICODE);
    exit;
}

$code = 200;
if (isset($http_response_header[0]) && preg_match('#\s(\d{3})\s#', $http_response_header[0], $m)) {
    $code = (int)$m[1];
}
http_response_code($code);
echo $resp;
