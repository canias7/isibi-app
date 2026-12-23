// CODER'S BAR, FOCUS ON REOPEN (2026-12-20; test/bar-tips-1220.test.mjs): Coder's window built as main.js builds it (the real
// coder-bar.html, coder-bar.js and coder-bar-preload.js; the same Tab and focus wiring), then opened, hidden and shown (–, then
// the logo), and made again (✕, then the logo). Prints BAR-RESULT {json}.
"use strict";
const { app, BaseWindow, WebContentsView, View, ipcMain } = require("electron");
const path = require("path");
const dir = path.join(__dirname, "..", "..");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let win = null;
// (A Mac in use: another app may be in front, and then no page here has the keyboard. Come to the front, as a click would. 2026-12-23.)
const front = () => { if (process.platform === "darwin") app.focus({ steal: true }); };
const fromBar = (e) => !!win && !win.isDestroyed() && e.sender === win.coderBar.webContents;
ipcMain.on("coderbar:min", () => {}); ipcMain.on("coderbar:max", () => {}); ipcMain.on("coderbar:close", () => {});
ipcMain.on("coderbar:tabbed", (e) => { e.returnValue = fromBar(e) && Date.now() - (win.lastTab || 0) < 1000; });
ipcMain.on("coderbar:away", (e) => { if (fromBar(e)) { try { win.webContents.focus(); } catch { /* gone */ } } });
function make() {
  return new Promise((resolve) => {
    const w = new BaseWindow({ width: 420, height: 400, show: false, frame: false });
    const bar = new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(dir, "coder-bar-preload.js") } });
    const page = new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true } });
    const box = new View(); box.addChildView(page);
    w.contentView.addChildView(bar); w.contentView.addChildView(box);
    bar.setBounds({ x: 0, y: 0, width: 420, height: 32 }); box.setBounds({ x: 0, y: 32, width: 420, height: 368 }); page.setBounds({ x: 0, y: 0, width: 420, height: 368 });
    w.coderBar = bar; w.webContents = page.webContents; win = w;
    page.webContents.loadURL("data:text/html,<textarea id=t></textarea><button>Send</button>");
    page.webContents.on("before-input-event", (_e, i) => { if (i.type === "keyDown" && i.key === "Tab") w.lastTab = Date.now(); });
    w.on("focus", () => setTimeout(() => { try { if (!w.isDestroyed() && bar.webContents.isFocused() && !(Date.now() - (w.lastTab || 0) < 1000)) page.webContents.focus(); } catch { /* gone */ } }, 0));
    bar.webContents.once("did-finish-load", () => { w.show(); front(); try { page.webContents.focus(); } catch { /* gone */ } resolve(w); });
    bar.webContents.loadFile(path.join(dir, "coder-bar.html"));
  });
}
const look = (w) => w.coderBar.webContents.executeJavaScript(`(() => { const a = document.activeElement; const v = document.querySelector(":focus-visible");
  return { active: a && a !== document.body ? a.getAttribute("data-act") || a.tagName : null, ring: v ? v.getAttribute("data-act") : null, shadow: v ? getComputedStyle(v).boxShadow : "none" }; })()`);
// (The window is made again after ✕: the app stays without one in between.)
app.on("window-all-closed", () => {});
app.whenReady().then(async () => {
  const out = {};
  try {
    let w = await make(); await wait(600);
    out.open = await look(w);
    w.coderBar.webContents.focus(); await wait(300);
    out.openBarFocused = await look(w);
    // – then the logo: hidden, then shown again as coderOpen does.
    w.hide(); await wait(300);
    w.show(); front(); w.focus(); try { w.webContents.focus(); } catch { /* not yet */ } await wait(500);
    out.reopenMin = await look(w);
    out.reopenMinPageHasKeys = w.webContents.isFocused();
    w.coderBar.webContents.focus(); await wait(300);
    out.reopenMinBarFocused = await look(w);
    out.reopenMinPageHasKeys2 = w.webContents.isFocused();
    // ✕ then the logo: the window is made again.
    w.destroy(); w = await make(); await wait(600);
    out.reopenOff = await look(w);
    w.coderBar.webContents.focus(); await wait(300);
    out.reopenOffBarFocused = await look(w);
    out.reopenOffPageHasKeys = w.webContents.isFocused();
    // The keyboard: Tab out of the page into the bar reaches – with the bar's own light ring; the next Tab, □.
    w.webContents.focus(); await wait(200);
    w.webContents.sendInputEvent({ type: "keyDown", keyCode: "Tab" });
    w.webContents.sendInputEvent({ type: "keyUp", keyCode: "Tab" });
    w.coderBar.webContents.focus(); await wait(300);
    out.tab = await look(w);
    w.coderBar.webContents.sendInputEvent({ type: "keyDown", keyCode: "Tab" });
    w.coderBar.webContents.sendInputEvent({ type: "keyUp", keyCode: "Tab" });
    await wait(300);
    out.tab2 = await look(w);
  } catch (e) { out.error = String(e && e.stack || e); }
  process.stdout.write("BAR-RESULT " + JSON.stringify(out) + "\n");
  app.exit(0);
});
