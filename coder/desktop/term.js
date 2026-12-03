// The popped-out terminal (term.html): the same terminal as the chat's pane, drawn with xterm.js. Dock closes the window.
"use strict";
(async () => {
  const T = window.coderTerm;
  const term = new window.Terminal({ cursorBlink: true, fontSize: 13, fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", theme: { background: "#1b1a18", foreground: "#e8e4dc" } });
  const fit = new window.FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(document.getElementById("t"));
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
