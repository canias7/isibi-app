// The popped-out terminal (term.html): the same terminal as the chat's pane, drawn with xterm.js. Dock closes the window.
"use strict";
(async () => {
  const T = window.coderTerm;
  const term = new window.Terminal({ cursorBlink: true, fontSize: 13, fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", theme: { background: "#1a1a1a", foreground: "#e9e9e9" } });
  const fit = new window.FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(document.getElementById("t"));
  // The same actions as the chat's pane: Cmd/Ctrl-click a link; copy, paste, clear, select all (keys and right-click).
  try { term.loadAddon(new window.WebLinksAddon.WebLinksAddon((e, url) => { if (e.metaKey || e.ctrlKey) window.open(url, "_blank"); })); } catch { /* no links */ }
  const MAC = /Mac/.test(navigator.platform || "");
  const act = async (a) => {
    if (a === "copy") { const t = term.getSelection(); if (t) try { await navigator.clipboard.writeText(t); } catch { /* not allowed */ } }
    else if (a === "paste") { try { const t = await navigator.clipboard.readText(); if (t) term.paste(t); } catch { /* not allowed */ } }
    else if (a === "all") term.selectAll(); else if (a === "clear") term.clear();
    term.focus();
  };
  term.attachCustomKeyEventHandler((ev) => {
    if (ev.type !== "keydown" || ev.altKey) return true;
    const k = (ev.key || "").toLowerCase(), mod = MAC ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && ev.shiftKey && !ev.metaKey;
    const a = mod ? { c: "copy", v: "paste", k: "clear", a: "all" }[k] : !MAC && ev.ctrlKey && !ev.shiftKey && !ev.metaKey ? (k === "c" && term.hasSelection() ? "copy" : k === "v" ? "paste" : "") : "";
    if (!a || (a === "copy" && !term.hasSelection())) return !(mod && k === "c");
    ev.preventDefault(); act(a); if (a === "copy" && !mod) term.clearSelection(); return false;
  });
  document.getElementById("t").addEventListener("contextmenu", (e) => { e.preventDefault(); act(term.hasSelection() ? "copy" : "paste"); });
  // (What the shell says while its text so far is being read is in that text already; from then on it is written here. Before,
  //  what came between the two was lost. 2026-12-22.)
  let ready = false;
  const over = () => term.write("\r\n[The shell ended.]\r\n");
  T.onData((m) => { if (!ready) return; if (m.data) term.write(m.data); if (m.exit !== null) over(); });
  const b = await T.buffer();
  ready = true;
  if (b && b.buffer) term.write(b.buffer);
  if (b && b.ended) over();
  const size = () => { try { fit.fit(); T.resize(term.cols, term.rows); } catch { /* not drawn yet */ } };
  size();
  window.addEventListener("resize", size);
  term.onData((d) => T.input(d));
  document.getElementById("dock").onclick = () => window.close();
  term.focus();
})();
