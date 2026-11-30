// WHAT THE PAGE MAY ASK OF THE APP (2026-11-11: routing Gloopy's browser through this computer; your security key). Only
// this: start, stop or nudge the link, read how it is doing, and have your key sign a sign-in a page in Gloopy's browser
// asked for. The app answers only gofarther.dev's own pages (main.js checks).
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("gofartherDesktop", {
  route: {
    start: (o) => ipcRenderer.invoke("route:start", { url: String((o && o.url) || ""), ticket: String((o && o.ticket) || "") }),
    stop: () => ipcRenderer.invoke("route:stop"),
    kick: () => ipcRenderer.invoke("route:kick"),
    status: () => ipcRenderer.invoke("route:status"),
  },
  // YOUR SECURITY KEY (2026-11-11): sign a page's request in Gloopy's browser, for that page's site (key.js).
  securityKey: {
    get: (o) => ipcRenderer.invoke("key:get", { origin: String((o && o.origin) || ""), request: o && typeof o.request === "object" ? o.request : {} }),
  },
  // LOCAL MODE, PHASE 1 (2026-11-30): which computer, the folders chosen on it, the system folder dialog, trusting one.
  local: {
    info: () => ipcRenderer.invoke("local:info"),
    recent: () => ipcRenderer.invoke("local:recent"),
    choose: () => ipcRenderer.invoke("local:choose"),
    trust: (p) => ipcRenderer.invoke("local:trust", String(p || "")),
    forget: (p) => ipcRenderer.invoke("local:forget", String(p || "")),
  },
});
