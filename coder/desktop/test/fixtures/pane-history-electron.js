// BACK AND FORWARD IN THE BROWSER PANE, IN A REAL ELECTRON (2026-12-22; browser-history-1222.test). Run by the test as Electron's
// main script: the real browser-pane.js, pages this script serves (every *.test name is mapped to it), and real keys and mouse buttons
// where the system can send them (xdotool). Prints one JSON line.
"use strict";
const { app, BrowserWindow, WebContentsView, Menu } = require("electron");
const http = require("http");
const { spawnSync } = require("child_process");
const path = require("path");
const { makePane } = require(path.join(__dirname, "..", "..", "browser-pane.js"));
app.commandLine.appendSwitch("host-resolver-rules", "MAP *.test 127.0.0.1");
const done = (x) => { process.stdout.write("PANE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    const srv = http.createServer((q, r) => {
      const u = new URL(q.url, "http://x");
      if (u.pathname === "/moved") { r.writeHead(302, { location: "/landed" }); return r.end(); }
      r.setHeader("content-type", "text/html");
      r.end("<!doctype html><title>" + u.pathname + "</title><body style='margin:0;height:3000px'>" + (u.pathname === "/sendson" ? "<script>setTimeout(() => { location.href = '/sent'; }, 100)</script>" : "") + "<input id=i autofocus>");
    }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const P = srv.address().port, A = "http://localhost:" + P;
    let menuBack = 0;
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: "History", submenu: [{ label: "Back", accelerator: process.platform === "darwin" ? "Cmd+[" : "Alt+Left", click: () => { menuBack++; } }] }]));
    const win = new BrowserWindow({ width: 1000, height: 700, x: 0, y: 0, show: true });
    await win.loadURL("data:text/html,<body></body>");
    const sent = [], asked = []; let answer = true;
    const pane = makePane({ View: WebContentsView, win: () => win, desk: { configFor: () => null }, send: (ch, m) => sent.push(m), askSite: async (h) => { asked.push(h); return answer; } });
    const PANE = { folder: "/a", chat: "c1", x: 0, y: 0, width: 800, height: 600 }, me = { folder: "/a", chat: "c1" };
    pane.setBounds(PANE);
    const wcs = () => win.contentView.children.filter((v) => v instanceof WebContentsView).map((v) => v.webContents);
    const wcAt = (re) => wcs().find((w) => re.test(w.getURL()));
    // What the page was last told of the tab on screen, once it settles.
    const now = async () => {
      await sleep(450);
      // (A slow machine still opens the page then, after a crash above all: waited for, 15 seconds at most.)
      const busy = () => wcs().some((w) => { try { return w.isLoading(); } catch { return false; } });
      for (let i = 0; i < 150 && busy(); i++) { await sleep(100); if (!busy()) await sleep(100); }
      const m = sent.at(-1); return [String(m.url).replace(/^https?:\/\//, "").replace(":" + P, ""), m.back, m.forward].join(" ");
    };
    const go = async (u) => { await pane.load("/a", u, "c1"); return now(); };
    const nav = async (action) => { await pane.nav({ ...me, action }); return now(); };
    const out = new Proxy({}, { set: (o, k, v) => { o[k] = v; if (process.env.PH_LOG) process.stderr.write("PH " + k + " " + JSON.stringify(v) + "\n"); return true; } });
    // 1. An empty tab, then pages, back and forward, a reload, a new page after going back.
    pane.tab({ ...me, action: "new" }); out.empty = await now();
    out.first = await go(A + "/one"); out.second = await go(A + "/two");
    out.back = await nav("back"); out.nowhere = await nav("back"); out.forward = await nav("forward");
    out.reloadAtTwo = await nav("reload"); await nav("back"); out.reloadAtOne = await nav("reload");
    out.newAfterBack = await go(A + "/three");
    // 2. Twice fast goes back two pages.
    await go(A + "/four"); pane.nav({ ...me, action: "back" }); pane.nav({ ...me, action: "back" }); out.twice = await now(); await nav("forward"); await nav("forward");
    // 3. The page changes its own address; a redirect by the server; a page that sends you on by itself.
    const wc = wcAt(/four/);
    await wc.executeJavaScript("history.pushState({}, '', '/pushed')", true); out.pushed = await now(); out.pushedBack = await nav("back");
    out.moved = await go(A + "/moved"); out.movedBack = await nav("back");
    await go(A + "/sendson"); await sleep(500); out.sent = await now(); out.sentBack = await nav("back");
    // 4. Each tab on its own.
    pane.tab({ ...me, action: "new" }); out.tab2 = await now(); pane.tab({ ...me, action: "select", id: 1 }); out.tab1 = await now(); pane.tab({ ...me, action: "close", id: 2 });
    // 5. A page that crashed: back works.
    await go(A + "/five"); wcAt(/five/).forcefullyCrashRenderer(); await sleep(500); out.crashed = !!sent.at(-1).broken; out.crashedWays = await now(); out.crashedBack = await nav("back"); out.crashedGone = !sent.at(-1).broken;
    // 6. The site's approval: one the person opened just shows; one Coder's step led to is asked about before anything is loaded.
    await go("http://mine.test:" + P + "/m"); await go(A + "/six"); out.mine = await nav("back"); out.askedMine = asked.length;
    const coder = (op, args) => pane.forAgent({ chat: "c1", folder: "/a", op, args, lane: 0 });
    await coder("act", { action: "open", url: A + "/seven" });
    await coder("evaluate", { code: "location.href = 'http://other.test:" + P + "/o'; 1" }); await sleep(600); out.led = await now();
    await coder("act", { action: "open", url: A + "/eight" });
    out.whereTo = String((await coder("cc", { op: "historyUrl", way: "back" })).url).replace(":" + P, "");
    answer = false; out.no = await nav("back"); out.askedNo = asked.slice(); answer = true; out.yes = await nav("back"); out.askedYes = asked.length; await nav("forward"); out.again = await nav("back"); out.askedAgain = asked.length;
    // 7. The keys and the mouse's side buttons in the page itself, and never the app's own Back.
    await go(A + "/k1"); await go(A + "/k2"); let k = wcAt(/k2/); k.focus(); await sleep(200);
    const mac = process.platform === "darwin", key = (code) => { for (const type of ["keyDown", "keyUp"]) k.sendInputEvent({ type, keyCode: code, modifiers: [mac ? "meta" : "alt"] }); };
    key(mac ? "[" : "Left"); out.keyBack = await now(); key(mac ? "]" : "Right"); out.keyForward = await now();
    const mouse = async (button) => { k.debugger.isAttached() || k.debugger.attach("1.3"); for (const type of ["mousePressed", "mouseReleased"]) await k.debugger.sendCommand("Input.dispatchMouseEvent", { type, x: 300, y: 300, button, buttons: button === "back" ? 8 : 16, clickCount: 1 }); };
    await mouse("back"); out.mouseBack = await now(); await mouse("forward"); out.mouseForward = await now();
    if (process.env.REAL_INPUT === "1") {
      const x = (...a) => spawnSync("xdotool", a, { timeout: 5000 });
      await go(A + "/k3"); win.focus(); wcAt(/k3/).focus(); await sleep(300); const b = win.getContentBounds();
      x("key", "alt+Left"); out.realKeyBack = await now(); x("key", "alt+Right"); out.realKeyForward = await now();
      x("mousemove", String(b.x + 300), String(b.y + 300)); x("click", "8"); out.realMouseBack = await now(); x("click", "9"); out.realMouseForward = await now();
    }
    out.menuBack = menuBack;
    srv.close(); done(out);
  } catch (e) { done({ error: String((e && e.stack) || e) }); }
});
