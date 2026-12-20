// CODER'S BAR (owner, 2026-12-19; coder-bar.html): only its three buttons reach the app, and the window's maximized state comes back.
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("coderBar", {
  act: (a) => { if (a === "min" || a === "max" || a === "close") ipcRenderer.send("coderbar:" + a); },
  // (The focus came to a button with no Tab in the bar: was Tab pressed in the page just before? And: give the page the keyboard.)
  tabbed: () => ipcRenderer.sendSync("coderbar:tabbed") === true,
  away: () => ipcRenderer.send("coderbar:away"),
  onState: (fn) => { if (typeof fn !== "function") return; ipcRenderer.on("coderbar:state", (_e, s) => fn({ maximized: !!(s && s.maximized) })); },
});
