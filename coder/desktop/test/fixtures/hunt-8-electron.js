// hunt-8-pane.test: the pane of browser-pane.js on small local pages. Prints one JSON line of what it saw.
"use strict";
const { app, BrowserWindow, WebContentsView } = require("electron");
const http = require("http"), path = require("path"), os = require("os"), fs = require("fs");
const { makePane } = require(path.join(__dirname, "..", "..", "browser-pane.js"));
const PAGES = {
  "/form": "<select id=s><option value=''>Pick<option value=a>Texas<option value=b>New  South   Wales</select>",
  "/posts": "<article><h2>First post</h2></article><article><h2>Second post</h2></article>",
  "/main": "<article>Side</article><main>Only main</main>",
  "/one": "<nav>Menu</nav><article>The story</article>",
};
const done = (x) => { process.stdout.write("PANE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
app.whenReady().then(async () => {
  const o = {};
  try {
    const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end("<!doctype html><title>t</title><body>" + PAGES[q.url]); }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const A = "http://127.0.0.1:" + srv.address().port;
    const win = new BrowserWindow({ width: 1000, height: 700, show: true });
    await win.loadURL("data:text/html,<body></body>");
    const pane = makePane({ View: WebContentsView, win: () => win, desk: { configFor: () => null }, send: () => {}, upDir: fs.mkdtempSync(path.join(os.tmpdir(), "h8-up-")) });
    pane.setBounds({ folder: "/a", x: 0, y: 0, width: 800, height: 600 });
    const ask = (op, args) => pane.forAgent({ folder: "/a", op, args });
    const open = (p) => ask("act", { action: "open", url: A + p });
    const js = async (code) => String((await ask("evaluate", { code })).result);
    await open("/form");
    const ref = await js("document.getElementById('s').dataset.cdref");
    const pick = async (value) => { try { o.said = (await ask("cc", { op: "formInput", ref, value })).text; } catch (e) { o.said = String(e.message); } return js("document.getElementById('s').value"); };
    o.exact = await pick("Texas");
    o.spaces = await pick("new south wales");
    for (const p of ["posts", "main", "one"]) { await open("/" + p); o[p] = JSON.stringify(await ask("cc", { op: "text" })); }
  } catch (e) { o.error = String((e && e.stack) || e); }
  done(o);
});
