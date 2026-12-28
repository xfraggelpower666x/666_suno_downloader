/* ============================================================================
   666SOUNDsDESIGn · Suno Downloader – Desktop-Preload
   Sichere Bridge zwischen Renderer (Web-UI) und Electron-Main-Process.
   ============================================================================ */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sunoDesktop", {
  appInfo: () => ipcRenderer.invoke("desktop:appInfo"),
  backendStatus: () => ipcRenderer.invoke("desktop:backendStatus"),
  backendStart: () => ipcRenderer.invoke("desktop:backendStart"),
  backendStop: () => ipcRenderer.invoke("desktop:backendStop"),
  pickFolder: () => ipcRenderer.invoke("desktop:pickFolder"),
  openDownloads: (target) => ipcRenderer.invoke("desktop:openDownloads", target),
  quit: () => ipcRenderer.invoke("desktop:quit"),
  onBackendExit: (cb) => ipcRenderer.on("desktop:backend-exit", (_event, code) => cb(code)),
});