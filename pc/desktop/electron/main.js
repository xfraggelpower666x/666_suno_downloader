/* ============================================================================
   666SOUNDsDESIGn · Suno Downloader – Desktop (Electron)
   ----------------------------------------------------------------------------
   Der Desktop-Start hat zwei Teile:
     1) Ein statischer Server fuer die Web-Edition (/)
     2) Das Python-Backend (server/server.py) auf einem anderen Port

   So bleibt das UI offen, wenn das Backend gestoppt/startet wird, und
   Start/Stop wirken wirklich (IPC im Main-Process, nicht ueber HTTP).

   Kein Login, kein Konto, keine Tokens.
   ============================================================================ */
const { app, BrowserWindow, ipcMain, shell, Menu, dialog } = require("electron");
const { spawn, spawnSync } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");

const isPackaged = app.isPackaged;
const RESOURCES = process.resourcesPath || path.resolve(__dirname, "..", "..");
const ROOT = isPackaged ? path.join(RESOURCES, "ui") : path.resolve(__dirname, "..", "..");
const SERVER = isPackaged
  ? path.join(RESOURCES, "backend", "SunoBackend.exe")
  : path.join(ROOT, "server", "server.py");
const ICON = path.join(ROOT, "assets", "icon-512.png");
const DOWNLOADS = isPackaged
  ? path.join(app.getPath("downloads"), "Suno Downloader")
  : path.join(ROOT, "downloads");

const STATIC_DIRS = new Set(["css", "js", "data", "assets", "config"]);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

let mainWindow = null;
let backendProc = null;
let backendPort = 0;
let uiPort = 0;
let uiServer = null;

/* ---------------- Hilfen ---------------- */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.once("error", reject);
    srv.once("listening", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
    srv.listen(0, "127.0.0.1");
  });
}

function findPython() {
  const candidates = [
    { cmd: "py", args: ["-3"] },
    { cmd: "python", args: [] },
    { cmd: "python3", args: [] },
  ];
  for (const c of candidates) {
    try {
      const r = spawnSync(c.cmd, [...c.args, "--version"], { encoding: "utf8" });
      if (r.status === 0 && /Python 3\./.test((r.stdout || "") + (r.stderr || ""))) {
        return { cmd: c.cmd, args: c.args };
      }
    } catch (_) { /* nächster Kandidat */ }
  }
  return null;
}

function httpGet(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: null }); }
      });
    });
    req.on("error", () => resolve(null));
    req.setTimeout(timeoutMs, () => { req.destroy(); resolve(null); });
  });
}

async function waitForBackend(port, timeoutMs = 40000) {
  const url = `http://127.0.0.1:${port}/api/health`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const r = await httpGet(url, 1200);
    if (r && r.status === 200 && r.body && r.body.ok) return r.body;
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error(`Backend antwortet nicht auf http://127.0.0.1:${port}/api/health`);
}

/* ---------------- Backend ---------------- */
function startBackend() {
  if (backendProc && backendProc.exitCode === null) return Promise.resolve(backendPort);
  return findFreePort().then((port) => {
    backendPort = port;
    const baseEnv = { ...process.env, PYTHONUNBUFFERED: "1" };
    let child;
    if (isPackaged) {
      if (!fs.existsSync(SERVER)) {
        return Promise.reject(new Error("Gebündeltes Backend nicht gefunden: " + SERVER));
      }
      child = spawn(SERVER, ["--port", String(port), "--managed"], {
        cwd: path.join(RESOURCES, "backend"),
        windowsHide: true,
        env: {
          ...baseEnv,
          SUNO_CONFIG: path.join(app.getPath("userData"), "suno-downloader-config.json"),
          SUNO_OUT_DIR: DOWNLOADS,
        },
      });
    } else {
      const py = findPython();
      if (!py) return Promise.reject(new Error("Python 3 wurde nicht gefunden. Bitte setup.ps1 ausführen."));
      child = spawn(py.cmd, [...py.args, "-u", SERVER, "--port", String(port), "--managed"], {
        cwd: ROOT,
        windowsHide: true,
        env: baseEnv,
      });
    }
    backendProc = child;
    child.stdout.on("data", (d) => process.stdout.write("[backend] " + d));
    child.stderr.on("data", (d) => process.stderr.write("[backend] " + d));
    child.on("exit", (code) => {
      backendProc = null;
      if (mainWindow) mainWindow.webContents.send("desktop:backend-exit", code);
    });
    return waitForBackend(port).then((info) => info);
  });
}

function stopBackend() {
  if (!backendProc) return Promise.resolve(true);
  const proc = backendProc;
  backendProc = null;
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(true); } };
    proc.once("exit", finish);
    try {
      if (process.platform === "win32") {
        spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"]);
      } else {
        proc.kill("SIGTERM");
      }
    } catch (_) { /* ignore */ }
    setTimeout(finish, 3000);
  });
}

/* ---------------- Statischer UI-Server ---------------- */
function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(data);
  });
}

function startUiServer() {
  return findFreePort().then((port) => {
    uiPort = port;
    uiServer = http.createServer((req, res) => {
      let pathname;
      try { pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname); }
      catch { res.writeHead(400); res.end("Bad request"); return; }

      if (pathname === "/" || pathname === "/index.html") {
        sendFile(res, path.join(ROOT, "index.html"));
        return;
      }
      const rel = pathname.replace(/^\/+/, "");
      const parts = rel.split("/");
      if (parts.length !== 2 || !STATIC_DIRS.has(parts[0])) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      const file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT + path.sep) && file !== ROOT) {
        res.writeHead(403); res.end("Forbidden"); return;
      }
      sendFile(res, file);
    });
    return new Promise((resolve, reject) => {
      uiServer.once("error", reject);
      uiServer.listen(uiPort, "127.0.0.1", () => resolve(uiPort));
    });
  });
}

/* ---------------- Fenster ---------------- */
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1520,
    height: 980,
    minWidth: 1100,
    minHeight: 760,
    backgroundColor: "#05060a",
    icon: fs.existsSync(ICON) ? ICON : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  Menu.setApplicationMenu(null);

  const api = `http://127.0.0.1:${backendPort}/api`;
  mainWindow.loadFile(path.join(ROOT, "index.html"), {
    query: { api },
  }).catch((err) => {
    dialog.showErrorBox("Suno Downloader", "UI konnte nicht geladen werden:\n" + err.message);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.on("closed", () => { mainWindow = null; });
}

/* ---------------- IPC ---------------- */
ipcMain.handle("desktop:appInfo", () => ({
  ok: true,
  version: app.getVersion(),
  electron: process.versions.electron,
  node: process.versions.node,
  port: backendPort,
  uiPort,
  root: ROOT,
  downloads: DOWNLOADS,
  managed: true,
}));

ipcMain.handle("desktop:backendStatus", async () => {
  if (!backendProc || backendProc.exitCode !== null) {
    return { ok: false, running: false, managed: true, port: backendPort, error: "Backend nicht gestartet" };
  }
  try {
    const r = await httpGet(`http://127.0.0.1:${backendPort}/api/health`, 1500);
    if (r && r.status === 200 && r.body && r.body.ok) return { ok: true, running: true, ...r.body.backend };
    return { ok: false, running: false, managed: true, port: backendPort, error: "Backend nicht antwortend" };
  } catch (e) {
    return { ok: false, running: false, managed: true, port: backendPort, error: String(e.message || e) };
  }
});

ipcMain.handle("desktop:backendStart", async () => {
  try {
    const info = await startBackend();
    return { ok: true, running: true, port: info.port || backendPort, backend: info };
  } catch (e) {
    return { ok: false, running: false, error: String(e.message || e) };
  }
});

ipcMain.handle("desktop:backendStop", async () => {
  await stopBackend();
  return { ok: true, running: false };
});

ipcMain.handle("desktop:pickFolder", async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: "Zielordner wählen",
    properties: ["openDirectory", "createDirectory"],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle("desktop:openDownloads", async (_event, target) => {
  const dir = (typeof target === "string" && target.trim()) ? target : DOWNLOADS;
  fs.mkdirSync(dir, { recursive: true });
  const err = await shell.openPath(dir);
  if (err) return { ok: false, path: dir, error: err };
  return { ok: true, path: dir };
});

ipcMain.handle("desktop:quit", async () => {
  await stopBackend();
  app.quit();
  return true;
});

/* ---------------- Start ---------------- */
app.whenReady().then(async () => {
  try {
    await startBackend();
    await startUiServer();
  } catch (e) {
    dialog.showErrorBox("Suno Downloader", String(e.message || e));
    app.quit();
    return;
  }
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    stopBackend().then(() => app.quit());
  }
});

app.on("before-quit", () => { stopBackend(); });