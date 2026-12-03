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
    start: (o) => ipcRenderer.invoke("local:start", { chat: String((o && o.chat) || ""), folder: String((o && o.folder) || ""), token: String((o && o.token) || ""), proof: String((o && o.proof) || ""), env: String((o && o.env) || ""), ...(o && typeof o.worktree === "boolean" ? { worktree: o.worktree } : {}) }),
    // SAVED LOCAL ENVIRONMENTS (2026-12-02; envs.js): the list, create or edit one ({ id?, name, folders, vars, worktree }), delete.
    envs: () => ipcRenderer.invoke("local:envs"),
    envSave: (o) => ipcRenderer.invoke("local:envSave", { id: String((o && o.id) || ""), name: String((o && o.name) || ""), folders: Array.isArray(o && o.folders) ? o.folders.map((x) => String(x)) : [], vars: String((o && o.vars) || ""), worktree: !!(o && o.worktree) }),
    envDelete: (id) => ipcRenderer.invoke("local:envDelete", String(id || "")),
    // WORKTREES (2026-12-02): Settings' Worktree location and Branch prefix; a local chat archived (its worktree kept or removed).
    settings: () => ipcRenderer.invoke("local:settings"),
    setSettings: (o) => ipcRenderer.invoke("local:setSettings", { worktreeLocation: String((o && o.worktreeLocation) || ""), branchPrefix: String((o && o.branchPrefix) || "") }),
    archived: (o) => ipcRenderer.invoke("local:archived", { chat: String((o && o.chat) || ""), archived: !!(o && o.archived) }),
    call: (o) => ipcRenderer.invoke("local:call", { chat: String((o && o.chat) || ""), method: (o && o.method) === "POST" ? "POST" : "GET", path: String((o && o.path) || ""), body: o && o.body && typeof o.body === "object" ? JSON.parse(JSON.stringify(o.body)) : null, token: String((o && o.token) || ""), proof: String((o && o.proof) || "") }),
    stop: (o) => ipcRenderer.invoke("local:stop", { chat: String((o && o.chat) || "") }),
    // (A chat's runner has news for an idle chat, a background command or helper that ended: the page starts the turn that
    // tells Coder. 2026-12-03.)
    onWake: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ chat: String((m && m.chat) || "") }); ipcRenderer.on("local:wake", h); return () => ipcRenderer.removeListener("local:wake", h); },
  },
  // LOCAL SCHEDULED TASKS (2026-12-02; scheduled.js): list, make, edit, pause, delete and run them; the app hands each due run
  // to the page (onRun), which starts it as a new local chat and says so (started, failed), and when its turn ended (ended).
  scheduled: {
    list: () => ipcRenderer.invoke("sched:list"),
    create: (o) => ipcRenderer.invoke("sched:create", JSON.parse(JSON.stringify(o || {}))),
    edit: (o) => ipcRenderer.invoke("sched:edit", JSON.parse(JSON.stringify(o || {}))),
    setEnabled: (o) => ipcRenderer.invoke("sched:enabled", { name: String((o && o.name) || ""), on: !!(o && o.on) }),
    remove: (name) => ipcRenderer.invoke("sched:remove", String(name || "")),
    runNow: (name) => ipcRenderer.invoke("sched:run", String(name || "")),
    started: (o) => ipcRenderer.invoke("sched:started", { id: String((o && o.id) || ""), chat: String((o && o.chat) || "") }),
    failed: (o) => ipcRenderer.invoke("sched:failed", { id: String((o && o.id) || ""), why: String((o && o.why) || "") }),
    ended: (o) => ipcRenderer.invoke("sched:ended", { chat: String((o && o.chat) || "") }),
    ready: () => ipcRenderer.invoke("sched:ready"),
    onRun: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, r) => fn(JSON.parse(JSON.stringify(r))); ipcRenderer.on("sched:due", h); return () => ipcRenderer.removeListener("sched:due", h); },
  },
});
