// The popped-out terminal (term.html): the same terminal as the chat's pane, drawn with xterm.js. Dock closes the window.
"use strict";
(async () => {
  const T = window.coderTerm;
  const term = new window.Terminal({ cursorBlink: true, fontSize: 13, fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", theme: { background: "#1b1a18", foreground: "#e8e4dc" } });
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
  const b = await T.buffer();
  if (b && b.buffer) term.write(b.buffer);
  const size = () => { try { fit.fit(); T.resize(term.cols, term.rows); } catch { /* not drawn yet */ } };
  size();
  window.addEventListener("resize", size);
  term.onData((d) => T.input(d));
  T.onData((m) => { if (m.data) term.write(m.data); if (m.exit !== null) term.write("\r\n[The shell ended.]\r\n"); });
  document.getElementById("dock").onclick = () => window.close();
  term.focus();
})();
