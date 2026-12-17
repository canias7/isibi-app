// THE BROWSER PANE'S MISSING STEPS IN A REAL ELECTRON (2026-12-17; browser-pane-1217.test). Run by the test as Electron's
// main script: the pane of browser-pane.js on a small local test page with a form, an HTML drag and drop, a plain mouse
// drag, a file field and a drop zone. Prints one JSON line of what it saw.
"use strict";
const { app, BrowserWindow, WebContentsView, nativeImage } = require("electron");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { makePane } = require(path.join(__dirname, "..", "..", "browser-pane.js"));

const PAGE = `<!doctype html><title>Gaps</title><body style="margin:0;font:14px sans-serif">
<form id=f style="padding:8px">
  <label>Name <input id=name name=name></label>
  <label><input id=agree type=checkbox> I agree</label>
  <label><input id=r1 type=radio name=size value=s> Small</label><label><input id=r2 type=radio name=size value=l> Large</label>
  <select id=color><option value="">Pick</option><option value="r">Red</option><option value="g">Green</option></select>
  <input id=qty type=number><input id=day type=date>
  <input id=pw type=password>
  <input id=file type=file multiple>
</form>
<div id=src draggable=true style="position:absolute;left:20px;top:200px;width:80px;height:60px;background:#f00">drag me</div>
<div id=dst style="position:absolute;left:300px;top:200px;width:120px;height:90px;background:#00f;color:#fff">drop here</div>
<div id=pad style="position:absolute;left:20px;top:320px;width:200px;height:80px;background:#ddd"></div>
<div id=zone style="position:absolute;left:300px;top:320px;width:120px;height:80px;background:#0a0">files</div>
<div id=zoomme style="position:absolute;left:500px;top:200px;width:40px;height:40px;background:#c0c"></div>
<script>
window.ev = { change: {}, input: {} };
for (const id of ['name', 'agree', 'r1', 'r2', 'color', 'qty', 'day', 'file']) { const n = document.getElementById(id); n.addEventListener('change', () => { ev.change[id] = (ev.change[id] || 0) + 1; }); n.addEventListener('input', () => { ev.input[id] = (ev.input[id] || 0) + 1; }); }
document.getElementById('src').addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', 'moved'); ev.dragstart = true; });
const dst = document.getElementById('dst');
dst.addEventListener('dragover', (e) => e.preventDefault());
dst.addEventListener('drop', (e) => { e.preventDefault(); ev.dropped = e.dataTransfer.getData('text/plain'); dst.textContent = 'got ' + ev.dropped; });
const pad = document.getElementById('pad'); ev.moves = 0;
pad.addEventListener('mousedown', (e) => { ev.down = [e.clientX, e.clientY]; });
pad.addEventListener('mousemove', (e) => { if (e.buttons & 1) ev.moves++; });
window.addEventListener('mouseup', (e) => { ev.up = [e.clientX, e.clientY]; });
const zone = document.getElementById('zone');
zone.addEventListener('dragover', (e) => e.preventDefault());
zone.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; ev.zoneFile = f ? f.name + ':' + f.size : 'none'; ev.zoneTrusted = e.isTrusted; });
</script></body>`;

const out = {};
const done = (x) => { process.stdout.write("PANE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
const tryIt = async (f) => { try { return await f(); } catch (e) { return { error: String((e && e.message) || e) }; } };

app.whenReady().then(async () => {
  try {
    const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(PAGE); }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const A = "http://127.0.0.1:" + srv.address().port + "/";
    const win = new BrowserWindow({ width: 1200, height: 800, show: true });
    await win.loadURL("data:text/html,<body></body>");
    const upDir = fs.mkdtempSync(path.join(os.tmpdir(), "pane-up-"));
    const pane = makePane({ View: WebContentsView, win: () => win, desk: { configFor: () => null }, send: () => {}, upDir });
    pane.setBounds({ folder: "/a", x: 0, y: 0, width: 800, height: 600 });
    const F = "/a";
    const act = (args) => pane.forAgent({ folder: F, op: "act", args });
    const cc = (args) => pane.forAgent({ folder: F, op: "cc", args });
    const js = async (code) => JSON.parse((await pane.forAgent({ folder: F, op: "evaluate", args: { code: "JSON.stringify(" + code + ")" } })).result);
    const first = await act({ action: "open", url: A });
    const ref = (id) => js("document.getElementById('" + id + "').dataset.cdref");
    out.outline = first.text;

    // 1. form_input
    out.agree = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("agree"), value: true })).text.split("\n")[0]);
    out.radio = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("r2"), value: "true" })).text.split("\n")[0]);
    out.select = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("color"), value: "Green" })).text.split("\n")[0]);
    out.name = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("name"), value: "Ada" })).text.split("\n")[0]);
    out.qty = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("qty"), value: 7 })).text.split("\n")[0]);
    out.day = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("day"), value: "2026-12-17" })).text.split("\n")[0]);
    out.badDay = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("day"), value: "next week" })).text);
    out.pw = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("pw"), value: "x" })).text);
    out.untick = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("agree"), value: false })).text.split("\n")[0]);
    out.retick = await tryIt(async () => (await cc({ op: "formInput", ref: await ref("agree"), value: true })).text.split("\n")[0]);
    out.form = await js("({ name: document.getElementById('name').value, agree: agree.checked, r2: r2.checked, color: color.value, qty: qty.value, day: day.value, ev })");

    // 2. left_click_drag: HTML drag and drop, and a plain mouse drag
    out.dnd = await tryIt(async () => (await cc({ op: "drag", start_coordinate: [60, 230], coordinate: [360, 245] })).text.split("\n")[0]);
    out.mdrag = await tryIt(async () => (await cc({ op: "drag", start_coordinate: [40, 340], coordinate: [200, 380] })).text.split("\n")[0]);
    out.drag = await js("({ dragstart: ev.dragstart, dropped: ev.dropped, dst: dst.textContent, down: ev.down, up: ev.up, moves: ev.moves })");

    // 3. zoom
    const z = await tryIt(() => cc({ op: "zoom", region: [500, 200, 540, 240] }));
    if (z && z.picture) { const img = nativeImage.createFromBuffer(Buffer.from(z.picture.data, "base64")); const s = img.getSize(); const b = img.toBitmap(); const mid = ((s.height >> 1) * s.width + (s.width >> 1)) * 4; out.zoom = { type: z.picture.type, region: z.region, w: s.width, h: s.height, rgb: [b[mid + 2], b[mid + 1], b[mid]] }; } else out.zoom = z;
    out.zoomBad = await tryIt(() => cc({ op: "zoom", region: [900, 900, 950, 950] }));

    // 4. file_upload: stage, then into the file field (two files at once), and a wrong field
    const s1 = await pane.forAgent({ folder: F, op: "stage", args: { name: "a.txt", data: Buffer.from("hello").toString("base64") } });
    const s2 = await pane.forAgent({ folder: F, op: "stage", args: { name: "b.png", data: Buffer.from("png!").toString("base64") } });
    out.staged = [s1, s2].map((s) => ({ ok: /^u[0-9a-f]{12}$/.test(s.staged), name: s.name, size: s.size }));
    out.upload = await tryIt(async () => (await act({ action: "upload", ref: await ref("file"), staged: s2.staged, stagedAll: [s1.staged, s2.staged] })).text.split("\n")[0]);
    out.uploadWrong = await tryIt(async () => (await act({ action: "upload", ref: await ref("name"), staged: s1.staged })).text);
    out.files = await js("({ names: [...file.files].map((f) => f.name + ':' + f.size), change: ev.change.file || 0, input: ev.input.file || 0 })");

    // 5. upload_image: a file dropped on an element
    const s3 = await pane.forAgent({ folder: F, op: "stage", args: { name: "shot.png", data: Buffer.from("PNGDATA").toString("base64") } });
    out.drop = await tryIt(async () => (await cc({ op: "drop", coordinate: [360, 360], staged: s3.staged })).text.split("\n")[0]);
    out.zone = await js("({ file: ev.zoneFile, trusted: ev.zoneTrusted })");

    // 6. GIF frames: a picture in the screenshot's pixels, and a click's point
    const g = await cc({ op: "gifShot" });
    const gi = nativeImage.createFromBuffer(Buffer.from(g.png, "base64"));
    out.gifShot = gi.getSize();
    out.gifPoint = await cc({ op: "gifPoint", ref: await ref("agree") });
    out.notHere = await tryIt(() => cc({ op: "nothing" }));
    done(out);
  } catch (e) { done({ error: String((e && e.stack) || e) }); }
});
