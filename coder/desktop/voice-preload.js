// WHAT CODER'S VOICE MAY ASK OF THE APP (2026-12-17; voice.js, voice.html). Only its window (the app's own file, voice.html,
// never shown) gets it: its settings, a short-lived voice token, its tool calls, the talk kept on this computer, the chats' news.
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const on = (ch) => (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, v) => fn(JSON.parse(JSON.stringify(v == null ? null : v))); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };
contextBridge.exposeInMainWorld("voiceApp", {
  state: () => ipcRenderer.invoke("voice:state"),
  token: (history, resume) => ipcRenderer.invoke("voice:token", { history: Array.isArray(history) ? history.slice(-200) : [], resume: resume === true }),
  // (words: the person's own words since the voice last sent to the chat, with send_to_chat and start_chat; 2026-12-19.)
  tool: (name, args, words) => ipcRenderer.invoke("voice:tool", { name: String(name || ""), args: typeof args === "string" ? args : JSON.stringify(args || {}), ...(words ? { words: String(words).slice(0, 2100) } : {}) }),
  sample: (voice) => ipcRenderer.invoke("voice:sample", { voice: String(voice || "") }),
  history: () => ipcRenderer.invoke("voice:history"),
  saveHistory: (h) => ipcRenderer.invoke("voice:saveHistory", Array.isArray(h) ? h.slice(-200) : []),
  reports: () => ipcRenderer.invoke("voice:reports"),
  // (Its state for the message box, which draws it.)
  live: (v) => ipcRenderer.send("voice:live", JSON.parse(JSON.stringify(v || {}))),
  onOpen: on("voice:opened"),
  onClosing: on("voice:closing"),
  onMute: on("voice:mute"),
  onPlaySample: on("voice:playSample"),
  onPick: on("voice:pick"),
  onReport: on("voice:report"),
  onTarget: on("voice:target"),
  onAlert: on("voice:alert"),
  onRetitle: on("voice:retitle"),
  onSettings: on("voice:settings"),
});
