// PASSWORD AND CARD FIELDS COVERED IN THE BROWSER PANE'S PICTURES, IN A REAL ELECTRON (2026-12-17; browser-mask-1217.test).
// Run by the test as Electron's main script: the pane of browser-pane.js on a local checkout page with an email field, a
// password, a card's number, expiry and security code, a card number in the page's text (whole, and split over several
// elements), a hidden card field, a [data-gloopy-secret] box and a same-origin frame with a password. Prints one JSON line.
"use strict";
const { app, BrowserWindow, WebContentsView, nativeImage } = require("electron");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { makePane, MASK_JS } = require(path.join(__dirname, "..", "..", "browser-pane.js"));

const box = (l, t, w, h) => `position:absolute;left:${l}px;top:${t}px;width:${w}px;height:${h}px;box-sizing:border-box;margin:0`;
const PAGE = `<!doctype html><title>Checkout</title><body style="margin:0;font:16px sans-serif;background:#fff;overflow:hidden">
<input id=email type=email aria-label="Email" style="${box(20, 20, 200, 30)};background:#fff;border:1px solid #000">
<input id=pw type=password aria-label="Password" style="${box(20, 70, 200, 30)};background:#fff;border:1px solid #000">
<input id=cc autocomplete=cc-number aria-label="Card number" style="${box(20, 120, 200, 30)};background:#fff;border:1px solid #000">
<input id=exp autocomplete=cc-exp aria-label="Expiry" style="${box(20, 170, 200, 30)};background:#fff;border:1px solid #000">
<input id=cvc name=cvc aria-label="Security code" style="${box(20, 220, 200, 30)};background:#fff;border:1px solid #000">
<input id=hiddencc autocomplete=cc-number style="display:none">
<p id=plain style="${box(300, 20, 400, 30)};font-size:20px">Card on file: 4242 4242 4242 4242</p>
<div id=split style="${box(300, 80, 300, 30)};font-size:20px"><span>4111</span> <span>1111</span> <span>1111</span> <span>1111</span></div>
<div id=secret data-gloopy-secret style="${box(300, 140, 100, 30)};background:#0f0"></div>
<iframe id=fr srcdoc="<body style='margin:0;background:#fff'><input id=ipw type=password style='position:absolute;left:10px;top:10px;width:100px;height:30px;box-sizing:border-box;background:#fff'></body>" style="${box(300, 200, 200, 100)};border:0"></iframe>
<div id=red style="${box(600, 300, 50, 50)};background:#f00"></div>
</body>`;

const out = {};
const done = (x) => { process.stdout.write("PANE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
const tryIt = async (f) => { try { return await f(); } catch (e) { return { error: String((e && e.message) || e) }; } };
// A pixel of a picture (PNG or JPEG data) at CSS point (x, y) of a picture showing `frame` ({ x, y, w, h }).
const pixel = (data, x, y, frame) => {
  const img = nativeImage.createFromBuffer(Buffer.from(data, "base64")), s = img.getSize(), b = img.toBitmap();
  const px = Math.floor(((x - frame.x) * s.width) / frame.w), py = Math.floor(((y - frame.y) * s.height) / frame.h);
  const i = (py * s.width + px) * 4;
  return [b[i + 2], b[i + 1], b[i]];
};

app.whenReady().then(async () => {
  try {
    const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(PAGE); }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const A = "http://127.0.0.1:" + srv.address().port + "/";
    const win = new BrowserWindow({ width: 1200, height: 800, show: true });
    await win.loadURL("data:text/html,<body></body>");
    const made = [];
    class View extends WebContentsView { constructor(o) { super(o); made.push(this); } }
    const pane = makePane({ View, win: () => win, desk: { configFor: () => null }, send: () => {}, upDir: fs.mkdtempSync(path.join(os.tmpdir(), "pane-up-")) });
    pane.setBounds({ folder: "/a", x: 0, y: 0, width: 800, height: 600 });
    const F = "/a";
    const act = (args) => pane.forAgent({ folder: F, op: "act", args });
    const cc = (args) => pane.forAgent({ folder: F, op: "cc", args });
    // (The person's own typing, and the test's look at the page: straight in the page. A script of Coder's may not fill these: BR12.)
    const js = async (code) => JSON.parse(await made[made.length - 1].webContents.executeJavaScript("JSON.stringify(" + code + ")"));
    await act({ action: "open", url: A });
    await js("(() => { email.value = 'ada@example.com'; pw.value = 'hunter22'; cc.value = '4242 4242 4242 4242'; exp.value = '12/30'; cvc.value = '123'; hiddencc.value = '4242424242424242'; return 1; })()");
    await new Promise((r) => setTimeout(r, 300));
    const elsBefore = await js("document.querySelectorAll('*').length");

    // 1. where the secrets are
    out.mask = await js(MASK_JS);
    out.rects = await js("Object.fromEntries(['email', 'pw', 'cc', 'exp', 'cvc', 'plain', 'split', 'secret', 'red', 'fr'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, { x: r.left, y: r.top, w: r.width, h: r.height }]; }))");

    // 2. the screenshot Coder gets
    const look = await act({ action: "screenshot" });
    out.outline = look.text;
    const full = { x: 0, y: 0, w: 800, h: 600 };
    const at = (data, frame) => ({ email: pixel(data, 205, 35, frame), pw: pixel(data, 120, 85, frame), cc: pixel(data, 120, 135, frame), exp: pixel(data, 120, 185, frame), cvc: pixel(data, 120, 235, frame), secret: pixel(data, 350, 155, frame), iframePw: pixel(data, 360, 225, frame), red: pixel(data, 625, 325, frame), blank: pixel(data, 700, 500, frame) });
    out.shot = look.shot ? at(look.shot, full) : null;
    // (The card number in the text: the middle of its own box.)
    const txt = out.mask.boxes.find((b) => b.x >= 300 && b.y >= 20 && b.y < 50);
    out.textPixel = txt && look.shot ? pixel(look.shot, txt.x + txt.w / 2, txt.y + txt.h / 2, full) : null;

    // 3. the person's own view: the page itself is not changed (no element added, the card field still white in a raw capture)
    out.elsAfter = await js("document.querySelectorAll('*').length");
    out.elsBefore = elsBefore;
    const raw = await made[0].webContents.capturePage();
    out.raw = { cc: pixel(raw.toPNG().toString("base64"), 120, 135, full) };

    // 4. zoom: a region with the card number field, and one with only the email field
    const z = await tryIt(() => cc({ op: "zoom", region: [10, 110, 230, 160] }));
    out.zoomCard = z && z.picture ? { mid: pixel(z.picture.data, 120, 135, { x: 10, y: 110, w: 220, h: 50 }), edge: pixel(z.picture.data, 12, 112, { x: 10, y: 110, w: 220, h: 50 }) } : z;
    const ze = await tryIt(() => cc({ op: "zoom", region: [10, 10, 230, 60] }));
    out.zoomEmail = ze && ze.picture ? pixel(ze.picture.data, 205, 35, { x: 10, y: 10, w: 220, h: 50 }) : ze;

    // 5. a GIF frame
    const g = await cc({ op: "gifShot" });
    out.gif = g.png ? at(g.png, full) : null;

    // 6. the words Coder reads
    out.text = (await cc({ op: "text" })).text;
    out.info = await cc({ op: "elInfo", ref: await js("(() => { " + "return document.getElementById('cc').dataset.cdref; })()") });
    done(out);
  } catch (e) { done({ error: String((e && e.stack) || e) }); }
});
