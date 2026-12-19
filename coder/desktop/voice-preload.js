// WHAT THE VOICE OVERLAY MAY ASK OF THE APP (2026-12-17; voice.js, voice.html). Only this window (the app's own file,
// voice.html) gets it: its settings, a short-lived voice token, its tool calls and reports, the chat picker (one chat at a
// time, 2026-12-17), and whether its clicks go through to the app behind it.
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const on = (ch) => (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, v) => fn(JSON.parse(JSON.stringify(v == null ? null : v))); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };
contextBridge.exposeInMainWorld("voiceApp", {
  state: () => ipcRenderer.invoke("voice:state"),
  set: (patch) => ipcRenderer.invoke("voice:set", patch && typeof patch === "object" ? { ...patch } : {}),
  token: (history, resume) => ipcRenderer.invoke("voice:token", { history: Array.isArray(history) ? history.slice(-200) : [], resume: resume === true }),
  tool: (name, args, heardAt) => ipcRenderer.invoke("voice:tool", { name: String(name || ""), args: typeof args === "string" ? args : JSON.stringify(args || {}), heardAt: Number(heardAt) || 0 }),
  tts: (text) => ipcRenderer.invoke("voice:tts", { text: String(text || "").slice(0, 600) }),
  sample: (voice) => ipcRenderer.invoke("voice:sample", { voice: String(voice || "") }),
  setPick: (o) => ipcRenderer.invoke("voice:setPick", o && typeof o === "object" ? { ...o } : {}),
  chats: () => ipcRenderer.invoke("voice:chats"),
  switchTo: (chat) => ipcRenderer.invoke("voice:switch", { chat: String(chat || "") }),
  accessAnswer: (allow) => ipcRenderer.invoke("voice:accessAnswer", { allow: allow === true }),
  history: () => ipcRenderer.invoke("voice:history"),
  saveHistory: (h) => ipcRenderer.invoke("voice:saveHistory", Array.isArray(h) ? h.slice(-200) : []),
  reports: () => ipcRenderer.invoke("voice:reports"),
  // (The screen helper's model and effort, 2026-12-19: screen-agent.js; for the Model tab of Screen control's panel.)
  screenHelper: () => ipcRenderer.invoke("voice:screenHelper"),
  setScreenHelper: (o) => ipcRenderer.invoke("voice:setScreenHelper", o && typeof o === "object" ? { ...(o.model !== undefined ? { model: String(o.model) } : {}), ...(o.effort !== undefined ? { effort: String(o.effort) } : {}) } : {}),
  interactive: (yes) => ipcRenderer.send("voice:interactive", !!yes),
  close: () => ipcRenderer.send("voice:close"),
  onOpen: on("voice:opened"),
  onClosing: on("voice:closing"),
  onPick: on("voice:pick"),
  onReport: on("voice:report"),
  onTarget: on("voice:target"),
  onAlert: on("voice:alert"),
  onSettings: on("voice:settings"),
});
