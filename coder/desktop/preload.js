// WHAT THE PAGE MAY ASK OF THE APP (2026-11-11: routing Gloopy's browser through this computer; your security key). Only
// this: start, stop or nudge the link, read how it is doing, and have your key sign a sign-in a page in Gloopy's browser
// asked for. The app answers only gofarther.dev's own pages (main.js checks).
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// (The main frame only: frames inside the page never get the bridge. Electron runs preload only there unless
// nodeIntegrationInSubFrames is on, which this app never sets; this says so again. 2026-11-30.)
if (process.isMainFrame !== false) contextBridge.exposeInMainWorld("gofartherDesktop", {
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
  // UPDATES (2026-12-03; updater.js): { state: none | available | downloading (percent) | ready, version, manual };
  // install() downloads and restarts (on an unsigned Mac it opens the download page); onStatus(fn) hears each change.
  update: {
    status: () => ipcRenderer.invoke("update:status"),
    install: () => ipcRenderer.invoke("update:install"),
    onStatus: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, s) => fn(JSON.parse(JSON.stringify(s))); ipcRenderer.on("update:status", h); return () => ipcRenderer.removeListener("update:status", h); },
  },
  // LOCAL MODE, PHASE 1 (2026-11-30): which computer, the folders chosen on it, the system folder dialog, trusting one.
  local: {
    info: () => ipcRenderer.invoke("local:info"),
    recent: () => ipcRenderer.invoke("local:recent"),
    choose: () => ipcRenderer.invoke("local:choose"),
    trust: (p) => ipcRenderer.invoke("local:trust", String(p || "")),
    forget: (p) => ipcRenderer.invoke("local:forget", String(p || "")),
    inspect: (p) => ipcRenderer.invoke("local:inspect", String(p || "")),
    // PHASE 2 (2026-11-30): sign the app in for Local (the credential stays in the app), start a chat's runner in a trusted
    // folder, talk to it (a turn, its steps, answers, the mode), and stop it (its whole process tree).
    signin: (o) => ipcRenderer.invoke("local:signin", { token: String((o && o.token) || ""), proof: String((o && o.proof) || "") }),
    start: (o) => ipcRenderer.invoke("local:start", { chat: String((o && o.chat) || ""), folder: String((o && o.folder) || ""), token: String((o && o.token) || ""), proof: String((o && o.proof) || "") }),
    call: (o) => ipcRenderer.invoke("local:call", { chat: String((o && o.chat) || ""), method: (o && o.method) === "POST" ? "POST" : "GET", path: String((o && o.path) || ""), body: o && o.body && typeof o.body === "object" ? JSON.parse(JSON.stringify(o.body)) : null, token: String((o && o.token) || ""), proof: String((o && o.proof) || "") }),
    stop: (o) => ipcRenderer.invoke("local:stop", { chat: String((o && o.chat) || "") }),
    // (A chat's runner has news for an idle chat, a background command or helper that ended: the page starts the turn that
    // tells Coder. 2026-12-03.)
    onWake: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ chat: String((m && m.chat) || "") }); ipcRenderer.on("local:wake", h); return () => ipcRenderer.removeListener("local:wake", h); },
  },
  // THE DESKTOP APP'S OWN TOOLS FOR A LOCAL CHAT (2026-12-02; desk.js): Open in, the terminal pane, Preview.
  desk: {
    apps: () => ipcRenderer.invoke("desk:apps"),
    open: (o) => ipcRenderer.invoke("desk:open", { folder: String((o && o.folder) || ""), app: String((o && o.app) || "") }),
    termStart: (o) => ipcRenderer.invoke("desk:termStart", { id: String((o && o.id) || ""), folder: String((o && o.folder) || "") }),
    termInput: (o) => ipcRenderer.invoke("desk:termInput", { id: String((o && o.id) || ""), data: String((o && o.data) || "") }),
    termStop: (o) => ipcRenderer.invoke("desk:termStop", { id: String((o && o.id) || "") }),
    onTerm: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ id: String((m && m.id) || ""), data: m && typeof m.data === "string" ? m.data : "", exit: m && typeof m.exit === "number" ? m.exit : null }); ipcRenderer.on("desk:term", h); return () => ipcRenderer.removeListener("desk:term", h); },
    previewList: (o) => ipcRenderer.invoke("desk:previewList", { folder: String((o && o.folder) || "") }),
    previewStart: (o) => ipcRenderer.invoke("desk:previewStart", { folder: String((o && o.folder) || ""), name: String((o && o.name) || "") }),
    previewStop: (o) => ipcRenderer.invoke("desk:previewStop", { folder: String((o && o.folder) || ""), name: String((o && o.name) || "") }),
    previewLog: (o) => ipcRenderer.invoke("desk:previewLog", { folder: String((o && o.folder) || ""), name: String((o && o.name) || "") }),
    onPreview: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ name: String((m && m.name) || ""), running: !!(m && m.running) }); ipcRenderer.on("desk:preview", h); return () => ipcRenderer.removeListener("desk:preview", h); },
    focus: () => ipcRenderer.invoke("desk:focus"),
  },
});
