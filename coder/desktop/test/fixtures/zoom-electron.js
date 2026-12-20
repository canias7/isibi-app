// CODER ZOOMED OUT IN A REAL ELECTRON (2026-12-20; zoom-1220.test). Run by the test as Electron's main script: Coder's window as
// main.js makes it (a frameless window, the bar on top, the page under it), its page zoomed by coder-window.js pageZoom for the
// window's width, on a small local site with the page's own desktop breakpoint. Prints one JSON line of what the page saw.
"use strict";
const { app, BaseWindow, WebContentsView, View } = require("electron");
const http = require("http");
const path = require("path");
const CW = require(path.join(__dirname, "..", "..", "coder-window.js"));

const PAGE = "<!doctype html><style>body{margin:0} #side{display:none} @media (min-width: 761px) { #side{display:block} }</style><div id=side>sidebar</div>";
const done = (x) => { process.stdout.write("ZOOM-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  try {
    const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(PAGE); }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const w = new BaseWindow({ x: 40, y: 40, width: CW.DEFAULT_W, height: CW.DEFAULT_H, minWidth: CW.MIN_W, minHeight: CW.MIN_H, frame: false, show: true });
    const bar = new WebContentsView(), page = new WebContentsView(), box = new View();
    box.addChildView(page); w.contentView.addChildView(bar); w.contentView.addChildView(box);
    const layout = () => {
      const [cw, ch] = w.getContentSize();
      bar.setBounds({ x: 0, y: 0, width: cw, height: CW.BAR_H });
      box.setBounds({ x: 0, y: CW.BAR_H, width: cw, height: ch - CW.BAR_H });
      page.setBounds({ x: 0, y: 0, width: cw, height: ch - CW.BAR_H });
      page.webContents.setZoomFactor(CW.pageZoom(cw, 0, w.isMaximized()));
    };
    await bar.webContents.loadURL("data:text/html,<body>bar</body>");
    await page.webContents.loadURL("http://127.0.0.1:" + srv.address().port + "/");
    const look = async () => {
      layout();
      const cw = w.getContentSize()[0], zoom = page.webContents.getZoomFactor();
      // (The page lays out again a moment after its zoom changes: waited for, up to 5 s.)
      let seen = null;
      for (let i = 0; i < 50; i++) {
        await wait(100);
        seen = await page.webContents.executeJavaScript("({ innerWidth, dpr: devicePixelRatio, side: getComputedStyle(document.getElementById('side')).display })");
        if (Math.abs(seen.innerWidth - cw / zoom) <= 2) break;
      }
      return { content: cw, zoom, barZoom: bar.webContents.getZoomFactor(), ...seen };
    };
    const out = {};
    out.small = await look();
    w.setSize(CW.MIN_W, CW.DEFAULT_H); out.least = await look();
    w.setSize(760, 600); out.medium = await look();
    w.setSize(1200, 800); out.big = await look();
    done(out);
  } catch (e) { done({ error: String(e && e.stack || e) }); }
});
