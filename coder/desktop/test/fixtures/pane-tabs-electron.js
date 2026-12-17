// THE BROWSER PANE'S TABS, IN A REAL ELECTRON (2026-12-17; browser-tabs-1217.test). Run by the test as Electron's main script:
// the pane of browser-pane.js with two tabs of one chat (a red page and a blue page with a password field), switching,
// closing, another chat's tabs, the cap, and pictures of a tab that is not on screen. Prints one JSON line.
"use strict";
const { app, BrowserWindow, WebContentsView, nativeImage } = require("electron");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { makePane, TABS_MAX } = require(path.join(__dirname, "..", "..", "browser-pane.js"));

const PAGES = {
  "/red": `<!doctype html><title>Red page</title><body style="margin:0;background:#f00;height:100vh"></body>`,
  "/red2": `<!doctype html><title>Red two</title><body style="margin:0;background:#c00;height:100vh"></body>`,
  "/blue": `<!doctype html><title>Blue page</title><body style="margin:0;background:#00f;height:100vh"><input id=pw type=password value="hunter22" style="position:absolute;left:40px;top:40px;width:200px;height:40px;box-sizing:border-box;background:#fff;border:0"></body>`,
};
const done = (x) => { process.stdout.write("PANE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
const tryIt = async (f) => { try { return await f(); } catch (e) { return { error: String((e && e.message) || e) }; } };
const pixel = (data, x, y, frame) => {
  const img = nativeImage.createFromBuffer(Buffer.from(data, "base64")), s = img.getSize(), b = img.toBitmap();
  const px = Math.floor(((x - frame.x) * s.width) / frame.w), py = Math.floor(((y - frame.y) * s.height) / frame.h);
  const i = (py * s.width + px) * 4;
  return [b[i + 2], b[i + 1], b[i]];
};

app.whenReady().then(async () => {
  try {
    const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(PAGES[q.url] || "<title>none</title>"); }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const A = "http://127.0.0.1:" + srv.address().port;
    const win = new BrowserWindow({ width: 1200, height: 800, show: true });
    await win.loadURL("data:text/html,<body></body>");
    const sent = [];
    const pane = makePane({ View: WebContentsView, win: () => win, desk: { configFor: () => null }, send: (ch, m) => sent.push([ch, m]), upDir: fs.mkdtempSync(path.join(os.tmpdir(), "pane-up-")) });
    const out = { max: TABS_MAX };
    const PANE = { x: 0, y: 0, width: 800, height: 600 }, full = { x: 0, y: 0, w: 800, h: 600 };
    pane.setBounds({ folder: "/a", chat: "c1", ...PANE });
    const ask = (op, args = {}, lane = 0, chat = "c1") => pane.forAgent({ chat, folder: "/a", op, args, lane });
    const viewsIn = () => win.contentView.children.filter((v) => v instanceof WebContentsView);
    const boundsOf = (url) => { const v = viewsIn().find((x) => x.webContents.getURL() === url); return v ? v.getBounds() : null; };

    // 1. no tabs at first; Coder's first step opens tab 1
    out.empty = await ask("tabs");
    out.running0 = await ask("running");
    await ask("act", { action: "open", url: A + "/red" });
    out.one = await ask("tabs");
    // 2. a second tab, selected; its own page
    out.made = await ask("newTab");
    await ask("act", { action: "open", url: A + "/blue" }, 1);
    await ask("act", { action: "open", url: A + "/red2" }, 0);
    out.two = await ask("tabs");
    out.d1 = await ask("describe", { ref: "" }, 0);
    out.d2 = await ask("describe", { ref: "" }, 1);
    // (Each tab's own history: tab 1 went red → red2, tab 2 has only blue.)
    const views = viewsIn();
    out.viewCount = views.length;
    const wcOf = (u) => views.find((v) => v.webContents.getURL() === u).webContents;
    out.hist = { one: wcOf(A + "/red2").navigationHistory.canGoBack(), two: wcOf(A + "/blue").navigationHistory.canGoBack() };
    // 3. which is shown: the selected tab (2) where the pane is, tab 1 parked
    out.shownSel2 = { blue: boundsOf(A + "/blue"), red2: boundsOf(A + "/red2") };
    pane.tab({ folder: "/a", chat: "c1", action: "select", id: 1 });
    out.shownSel1 = { blue: boundsOf(A + "/blue"), red2: boundsOf(A + "/red2") };
    out.selAfter = (await ask("tabs")).sel;
    // 4. pictures: tab 2 is hidden now; its picture is its own page (blue, password grey), never tab 1's; tab 1's is red
    await new Promise((r) => setTimeout(r, 400));
    const s2 = await ask("act", { action: "screenshot" }, 1);
    const s1 = await ask("act", { action: "screenshot" }, 0);
    out.shot2 = s2.shot ? { bg: pixel(s2.shot, 600, 400, full), pw: pixel(s2.shot, 140, 60, full) } : null;
    out.shot1 = s1.shot ? { bg: pixel(s1.shot, 600, 400, full), at: pixel(s1.shot, 140, 60, full) } : null;
    out.text2 = s2.text.split("\n").slice(0, 3);
    const g2 = await ask("cc", { op: "gifShot" }, 1);
    out.gif2 = g2.png ? { pw: pixel(g2.png, 140, 60, full), bg: pixel(g2.png, 600, 400, full) } : null;
    const z2 = await tryIt(() => ask("cc", { op: "zoom", region: [20, 20, 300, 100] }, 1));
    out.zoom2 = z2 && z2.picture ? pixel(z2.picture.data, 140, 60, { x: 20, y: 20, w: 280, h: 80 }) : z2;
    // 5. another chat in the same folder has its own tabs (none yet)
    out.otherChat = await ask("tabs", {}, 0, "c2");
    // 6. closing a tab: the selected one (1) closes, tab 2 is selected and shown, its view gone from the window
    const r = pane.tab({ folder: "/a", chat: "c1", action: "close", id: 1 });
    out.afterClose = { tabs: r.tabs.map((t) => t.id), sel: r.sel, url: r.url, views: viewsIn().length, blue: boundsOf(A + "/blue") };
    out.noTab3 = await tryIt(() => ask("act", { action: "look" }, 2));
    // 7. the cap
    for (let i = 0; i < TABS_MAX + 2; i++) { const x = await tryIt(() => ask("newTab")); if (x.error) { out.capError = x.error; break; } }
    out.capCount = (await ask("tabs")).tabs.length;
    // 8. closing every tab leaves the pane empty
    for (const t of (await ask("tabs")).tabs) pane.tab({ folder: "/a", chat: "c1", action: "close", id: t.id });
    out.allClosed = { tabs: await ask("tabs"), running: await ask("running"), views: viewsIn().length };
    out.events = sent.filter(([ch, m]) => ch === "desk:browser" && Array.isArray(m.tabs)).length;
    out.chatOnEvents = sent.every(([, m]) => !m || !m.chat || m.chat === "c1");
    srv.close();
    done(out);
  } catch (e) { done({ error: String((e && e.stack) || e) }); }
});
