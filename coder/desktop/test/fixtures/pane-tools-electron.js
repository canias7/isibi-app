// CODER'S BROWSER TOOLS THROUGH THE BROWSER PANE, END TO END IN A REAL ELECTRON (2026-12-17; browser-pane-1217.test BG4):
// coder-chrome.mjs's tools (form_input, computer left_click_drag and zoom, file_upload, upload_image, gif_creator) asked
// through coder-local.mjs's pane hub, answered by browser-pane.js, on a local test page. Prints one JSON line.
"use strict";
const { app, BrowserWindow, WebContentsView } = require("electron");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const { makePane } = require(path.join(__dirname, "..", "..", "browser-pane.js"));
const C = path.join(__dirname, "..", "..", "..", "container");

const PAGE = `<!doctype html><title>Tools</title><body style="margin:0;font:14px sans-serif;background:#fff">
<form style="padding:8px"><label>Name <input id=name></label> <label><input id=agree type=checkbox> I agree</label> <input id=file type=file></form>
<div id=src draggable=true style="position:absolute;left:20px;top:200px;width:80px;height:60px;background:#f00">drag me</div>
<div id=dst style="position:absolute;left:300px;top:200px;width:120px;height:90px;background:#00f;color:#fff">drop here</div>
<div id=zone style="position:absolute;left:300px;top:320px;width:120px;height:80px;background:#0a0">files</div>
<script>
window.ev = {};
document.getElementById('src').addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', 'moved'));
const dst = document.getElementById('dst'); dst.addEventListener('dragover', (e) => e.preventDefault());
dst.addEventListener('drop', (e) => { e.preventDefault(); ev.dropped = e.dataTransfer.getData('text/plain'); dst.style.background = '#fa0'; });
const zone = document.getElementById('zone'); zone.addEventListener('dragover', (e) => e.preventDefault());
zone.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; ev.zone = f ? f.name + ':' + f.type : 'none'; });
document.getElementById('file').addEventListener('change', (e) => { ev.file = [...e.target.files].map((f) => f.name + ':' + f.size).join(','); });
</script></body>`;

const out = {};
const done = (x) => { process.stdout.write("PANE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };

app.whenReady().then(async () => {
  try {
    const { chromeTool } = await import(pathToFileURL(path.join(C, "coder-chrome.mjs")).href);
    const { makePaneHub } = await import(pathToFileURL(path.join(C, "coder-local.mjs")).href);
    const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(PAGE); }).listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const A = "http://localhost:" + srv.address().port + "/";
    const win = new BrowserWindow({ width: 1200, height: 800, show: true });
    await win.loadURL("data:text/html,<body></body>");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pane-root-"));
    fs.writeFileSync(path.join(root, "notes.txt"), "some notes");
    const pane = makePane({ View: WebContentsView, win: () => win, desk: { configFor: () => null }, send: () => {}, upDir: fs.mkdtempSync(path.join(os.tmpdir(), "pane-up-")) });
    pane.setBounds({ folder: root, x: 0, y: 0, width: 800, height: 600 });
    const hub = makePaneHub((op, args, lane) => pane.forAgent({ folder: root, op, args, lane }), { gifTick: 0 });
    const cards = [], notes = [];
    const call = async (name, args) => {
      let said = "", code = null;
      await chromeTool(name, { args, id: "t" + Math.random(), deps: { chrome: hub }, root, emit: (e) => { if (e.type === "result") code = e.code; if (e.type === "note") notes.push(e.text); }, reply: (t) => { said = String(t); }, askOwner: async (c) => { cards.push(c.tool); return { choice: "yes" }; }, canAsk: () => true, answerOutcome: () => "go", auto: false, siteRule: () => ({ verdict: "", rule: "" }) });
      return { code, said };
    };
    const js = async (code) => JSON.parse((await pane.forAgent({ folder: root, op: "evaluate", args: { code: "JSON.stringify(" + code + ")" } })).result);
    const ref = (id) => js("document.getElementById('" + id + "').dataset.cdref");
    out.nav = (await call("navigate", { url: A })).code;
    out.gifStart = await call("gif_creator", { action: "start_recording" });
    out.form = await call("form_input", { ref: await ref("agree"), value: true });
    out.formName = await call("form_input", { ref: await ref("name"), value: "Ada" });
    out.drag = await call("computer", { action: "left_click_drag", start_coordinate: [60, 230], coordinate: [360, 245] });
    out.shot = await call("computer", { action: "screenshot" });
    out.zoom = await call("computer", { action: "zoom", region: [300, 200, 420, 290] });
    out.upload = await call("file_upload", { paths: ["notes.txt"], ref: await ref("file") });
    const id = (/image id: (ss_\d+)/.exec(out.zoom.said) || [])[1];
    out.image = await call("upload_image", { imageId: id, coordinate: [360, 360], filename: "zoom.png" });
    out.gifStop = await call("gif_creator", { action: "stop_recording" });
    out.gifExport = await call("gif_creator", { action: "export", download: true, filename: "demo.gif" });
    const gif = path.join(root, "demo.gif");
    out.gifFile = fs.existsSync(gif) ? { head: fs.readFileSync(gif).subarray(0, 6).toString("latin1"), size: fs.statSync(gif).size } : null;
    out.page = await js("({ agree: agree.checked, name: document.getElementById('name').value, ev })");
    out.cards = cards; out.notes = notes;
    done(out);
  } catch (e) { done({ error: String((e && e.stack) || e) }); }
});
