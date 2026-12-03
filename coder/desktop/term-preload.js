// A TERMINAL POPPED OUT INTO ITS OWN WINDOW (2026-12-03; the reference app's desktop docs: "pop a pane such as the diff or
// terminal out into its own window, and dock it back when you're done"). This window may reach only its own terminal (main.js
// checks the sender), and closing it docks the terminal back into the chat.
"use strict";
const { contextBridge, ipcRenderer } = require("electron");

const id = String(new URLSearchParams(location.search).get("id") || "");
contextBridge.exposeInMainWorld("coderTerm", {
  id,
  buffer: () => ipcRenderer.invoke("termwin:buffer", id),
  input: (data) => ipcRenderer.invoke("termwin:input", { id, data: String(data || "") }),
  resize: (cols, rows) => ipcRenderer.invoke("termwin:resize", { id, cols: Number(cols) || 80, rows: Number(rows) || 24 }),
  onData: (fn) => { if (typeof fn === "function") ipcRenderer.on("termwin:data", (_e, m) => { if (m && m.id === id) fn({ data: typeof m.data === "string" ? m.data : "", exit: typeof m.exit === "number" ? m.exit : null }); }); },
});
