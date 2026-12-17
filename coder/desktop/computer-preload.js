// COMPUTER CONTROL'S OVERLAY, ITS BRIDGE (2026-12-17): only what computer-overlay.js needs: what to show, and the tag's buttons.
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
const CH = { show: "computer:show", hide: "computer:hide", countdown: "computer:countdown", cancel: "computer:cancel", draw: "computer:draw" };
contextBridge.exposeInMainWorld("gfComputer", {
  on: (name, fn) => { const ch = CH[name]; if (!ch || typeof fn !== "function") return; ipcRenderer.on(ch, (_e, v) => fn(JSON.parse(JSON.stringify(v || {})))); },
  stop: () => ipcRenderer.send("computer:stop"),
  resume: () => ipcRenderer.send("computer:resume"),
  interactive: (yes) => ipcRenderer.send("computer:interactive", yes === true),
  countdownDone: (id, go) => ipcRenderer.send("computer:countdownDone", { id: String(id || ""), go: go === true }),
});
