// THE BROWSER PANE IN A REAL ELECTRON (2026-12-16; browser-pane.test). Run by the test as Electron's main script:
// a window with a message box, the pane of browser-pane.js, and a small local site. Prints one JSON line of what it saw.
"use strict";
const { app, BrowserWindow, WebContentsView, nativeImage } = require("electron");
const http = require("http");
const path = require("path");
const { makePane } = require(path.join(__dirname, "..", "..", "browser-pane.js"));

const COLORS = { one: "#0088cc", two: "#cc0000", raf: "#00aa44" };
const page = (name) => "<!doctype html><title>" + name + "</title><body style='margin:0;background:" + (name === "raf" ? "#888" : COLORS[name]) + "'><h1>Page " + name + "</h1><a href='/two'>Two</a>" +
  (name === "raf" ? "<script>requestAnimationFrame(() => { document.body.style.background = '" + COLORS.raf + "'; document.title = 'raf ran'; })</script>" : "") + "</body>";
const out = {};
const done = (x) => { process.stdout.write("PANE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };

app.whenReady().then(async () => {
  try {
    const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(page(q.url.replace(/^\//, "") || "one")); }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const port = srv.address().port, A = "http://127.0.0.1:" + port, B = "http://localhost:" + port; // (two sites)
    const win = new BrowserWindow({ width: 1200, height: 800, show: true });
    await win.loadURL("data:text/html,<body style='background:%23f4f3ee'><textarea id=msg></textarea></body>");
    win.focus(); win.webContents.focus();
    await win.webContents.executeJavaScript("document.getElementById('msg').focus()");
    const told = [];
    const pane = makePane({ View: WebContentsView, win: () => win, desk: { configFor: () => null }, send: (ch, m) => told.push(m) });
    const pix = (shot) => { if (!shot) return null; const img = nativeImage.createFromBuffer(Buffer.from(shot, "base64")); const s = img.getSize(); const b = img.toBitmap(); return { w: s.width, h: s.height, rgb: [b[2], b[1], b[0]] }; };
    const step = async (folder, args) => { const r = await pane.forAgent({ folder, op: "act", args }); return { pix: pix(r.shot), text: r.text }; };
    const focus = async () => ({ page: win.webContents.isFocused(), active: await win.webContents.executeJavaScript("document.activeElement && document.activeElement.id") });
    const viewOf = (i) => win.contentView.children[i];

    // 1. The pane was never opened: Coder's steps still see the page, with a picture.
    out.closedOpen = await step("/a", { action: "open", url: A + "/one" });
    out.parked = viewOf(0).getBounds();
    out.content = win.getContentSize();
    out.closedRaf = await step("/a", { action: "open", url: A + "/raf" });
    out.closedOtherSite = await step("/a", { action: "open", url: B + "/two" });
    out.focusAfterSteps = await focus();
    // 2. The pane opens: the same view, on the page Coder is on, where the page says.
    pane.setBounds({ folder: "/a", x: 600, y: 60, width: 580, height: 700 });
    await new Promise((r) => setTimeout(r, 400));
    out.shownBounds = viewOf(0).getBounds();
    out.shownShot = pix((await viewOf(0).webContents.capturePage()).toJPEG(80).toString("base64"));
    out.focusAfterOpen = await focus();
    // 3. Another chat's folder, not on screen, while /a is shown.
    out.otherChat = await step("/b", { action: "open", url: A + "/one" });
    out.otherParked = viewOf(1).getBounds();
    // 4. The pane closed: /a is parked at the pane's size, and still answers with a picture.
    pane.setBounds({ folder: "" });
    out.closedAgain = await step("/a", { action: "open", url: A + "/one" });
    out.reparked = viewOf(0).getBounds();
    out.views = win.contentView.children.length;
    out.told = told.filter((m) => m.open).length;
    if (process.env.PANE_SHOT) { pane.setBounds({ folder: "/a", x: 600, y: 60, width: 580, height: 700 }); await new Promise((r) => setTimeout(r, 400)); out.shotFile = process.env.PANE_SHOT; }
    done(out);
  } catch (e) { done({ error: String((e && e.stack) || e) }); }
});
