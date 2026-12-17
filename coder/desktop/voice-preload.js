// WHAT THE VOICE OVERLAY MAY ASK OF THE APP (2026-12-17; voice.js, voice.html). Only this window (the app's own file,
// voice.html) gets it: its settings, a short-lived voice token, its tool calls and reports, the chats' cards, and whether
// its clicks go through to the app behind it.
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const on = (ch) => (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, v) => fn(JSON.parse(JSON.stringify(v == null ? null : v))); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };
contextBridge.exposeInMainWorld("voiceApp", {
  state: () => ipcRenderer.invoke("voice:state"),
  set: (patch) => ipcRenderer.invoke("voice:set", patch && typeof patch === "object" ? { ...patch } : {}),
  token: (history) => ipcRenderer.invoke("voice:token", { history: Array.isArray(history) ? history.slice(-200) : [] }),
  tool: (name, args) => ipcRenderer.invoke("voice:tool", { name: String(name || ""), args: typeof args === "string" ? args : JSON.stringify(args || {}) }),
  tts: (text) => ipcRenderer.invoke("voice:tts", { text: String(text || "").slice(0, 600) }),
  sample: (voice) => ipcRenderer.invoke("voice:sample", { voice: String(voice || "") }),
  setPick: (o) => ipcRenderer.invoke("voice:setPick", o && typeof o === "object" ? { ...o } : {}),
  answerCard: (o) => ipcRenderer.invoke("voice:answerCard", { chat: String((o && o.chat) || ""), pid: String((o && o.pid) || ""), choice: String((o && o.choice) || "") }),
  history: () => ipcRenderer.invoke("voice:history"),
  saveHistory: (h) => ipcRenderer.invoke("voice:saveHistory", Array.isArray(h) ? h.slice(-200) : []),
  reports: () => ipcRenderer.invoke("voice:reports"),
  interactive: (yes) => ipcRenderer.send("voice:interactive", !!yes),
  close: () => ipcRenderer.send("voice:close"),
  onOpen: on("voice:opened"),
  onClosing: on("voice:closing"),
  onPick: on("voice:pick"),
  onCards: on("voice:cards"),
  onReport: on("voice:report"),
  onSettings: on("voice:settings"),
});
