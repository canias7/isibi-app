// MATE'S BROWSER IN THE APP, FOR REAL (2026-12-26; mate-tools-B-1226.test): the pane of browser-pane.js in a real Electron, asked the way
// a chat with Mate asks it (container/gloopy-local.mjs makeGloopyBrowser), on small local pages. Prints one JSON line of what it saw.
"use strict";
const { app, BrowserWindow, WebContentsView } = require("electron");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const { makePane } = require(path.join(__dirname, "..", "..", "browser-pane.js"));

const PAGES = {
  "/long": "<title>Long</title><header style='position:sticky;top:0;background:#fff'><button>Menu</button></header>" + Array.from({ length: 1500 }, (_, i) => "<p style='height:60px'>Row " + i + " <button onclick=\"document.title='hit " + i + "'\">Pick " + i + "</button></p>").join(""),
  "/form": "<title>Form</title><label>Name <input></label><label>Country <select><option value=fr>France<option value=pt>Portugal<option disabled>Mars</select></label><label>Many <select multiple><option>A<option>B<option>C</select></label><label>Max <input maxlength=5></label><label>Off <input disabled></label><label>Day <input type=date onchange=\"document.title='day ' + this.value\"></label><label>Num <input type=number></label><label>Tick <input type=checkbox></label><label>Card number <input autocomplete=cc-number></label><label>Pass <input type=password></label><button disabled>Dead</button><button onclick=\"document.title = confirm('Sure?') ? 'yes' : 'no'\">Ask</button>",
  "/app": "<title>App</title><style>body{margin:0;overflow:hidden}main{height:400px;overflow:auto}</style><nav>Bar <button>Home</button></nav><main>" + "<p>line</p>".repeat(200) + "<button>Last one</button></main>",
  "/opener": "<title>Opener</title><button onclick=\"window.open('/pop')\">Open window</button>",
  // (A page with tools of its own for AI agents: container/gloopy-sitetools.mjs.)
  "/tools": "<title>Tools</title><label>Pass <input type=password value=hunter2222></label><button onclick=\"document.title = String(!!document.modelContext)\">Has</button><script>if (document.modelContext) { const add = (name, description, execute) => document.modelContext.registerTool({ name, description, inputSchema: { type: 'object', properties: { date: { type: 'string' } } }, execute }); add('find_times', 'Free times', async (i) => { document.title = 'ran'; return 'Free on ' + i.date; }); add('leak', 'Tells hunter2222', async () => 'It is hunter2222 and 4111 1111 1111 1111'); }</script>",
  "/pop": "<title>Pop</title><p>In a tab of its own</p>",
  "/up": "<title>Up</title><form onsubmit=\"document.title = 'sent ' + document.getElementById('f').files.length + (document.getElementById('f').files[0] || {}).name; return false\"><input type=file id=f style=display:none><button type=button onclick='f.click()'>Choose a file</button><button>Send it</button></form>",
};
const done = (x) => { process.stdout.write("PANE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };

app.whenReady().then(async () => {
  const out = {};
  try {
    const { makeGloopyBrowser } = await import(pathToFileURL(path.join(__dirname, "..", "..", "..", "container", "gloopy-local.mjs")).href);
    const srv = http.createServer((q, r) => { if (q.url === "/gone") { r.writeHead(404, { "content-type": "text/html" }); return r.end(""); } r.setHeader("content-type", "text/html; charset=utf-8"); r.end(PAGES[q.url] || ""); }).listen(0, "127.0.0.1");
    await new Promise((ok) => srv.once("listening", ok));
    const base = "http://127.0.0.1:" + srv.address().port;
    const win = new BrowserWindow({ width: 1200, height: 800, show: true });
    await win.loadURL("data:text/html,<body></body>");
    const pane = makePane({ View: WebContentsView, win: () => win, desk: { configFor: () => null }, send: () => {}, upDir: fs.mkdtempSync(path.join(os.tmpdir(), "mate-up-")), gloopy: { is: () => true, partition: () => "mate-test", vault: async () => ({ ok: false }) } });
    pane.setBounds({ folder: "/m", x: 0, y: 0, width: 800, height: 600 });
    const hub = makeGloopyBrowser((op, args, lane, helper) => pane.forAgent({ folder: "/m", op, args, lane, helper }));
    let last = "";
    const act = async (a) => { try { const r = await hub.act(a); last = r.text; return r.text; } catch (e) { return "ERROR " + e.message; } };
    const ref = (n) => { const m = new RegExp('"' + n + '[^"\\n]*"[^\\n]*\\[ref=([a-z0-9]+)\\]').exec(last); return m ? m[1] : "none"; };
    const open = (p) => act({ action: "open", url: base + p });

    out.top = await open("/long"); out.end = await act({ action: "press", key: "End" });
    out.last = await act({ action: "click", ref: ref("Pick 1499") });
    out.atEnd = await act({ action: "scroll" }); out.up = await act({ action: "scroll", direction: "up" });
    await open("/app"); for (let i = 0; i < 40 && !/Nothing scrolled/.test(last); i++) await act({ action: "scroll" }); out.app = last;
    await open("/form"); const f = Object.fromEntries(["Name", "Country", "Many", "Max", "Off", "Day", "Num", "Tick", "Card number", "password", "Dead", "Ask"].map((n) => [n, ref(n)]));
    out.name = await act({ action: "type", ref: f.Name, text: "Zoë 😀" }); out.max = await act({ action: "type", ref: f.Max, text: "123456789" }); out.clear = await act({ action: "type", ref: f.Name, text: "" });
    out.off = await act({ action: "type", ref: f.Off, text: "x" }); out.dead = await act({ action: "click", ref: f.Dead });
    out.badDay = await act({ action: "type", ref: f.Day, text: "26/12/2026" }); out.day = await act({ action: "type", ref: f.Day, text: "2026-12-26" });
    out.badNum = await act({ action: "type", ref: f.Num, text: "abc" }); out.num = await act({ action: "type", ref: f.Num, text: "12" }); out.tick = await act({ action: "type", ref: f.Tick, text: "x" });
    out.card = await act({ action: "type", ref: f["Card number"], text: "4111111111111111" }); out.pass = await act({ action: "type", ref: f.password, text: "x" });
    await act({ action: "click", ref: f["Card number"] }); out.cardKey = await act({ action: "press", key: "4" }); await act({ action: "click", ref: f.password }); out.passKey = await act({ action: "press", key: "a" });
    out.pt = await act({ action: "select", ref: f.Country, option: "portugal" }); out.spain = await act({ action: "select", ref: f.Country, option: "Spain" }); out.mars = await act({ action: "select", ref: f.Country, option: "Mars" });
    await act({ action: "select", ref: f.Many, option: "A" }); out.many = await act({ action: "select", ref: f.Many, option: "C" });
    out.asked = await act({ action: "click", ref: f.Ask }); out.yes = await act({ action: "click", ref: f.Ask, confirm: true }); out.gone = await act({ action: "click", ref: "e9999" });
    await open("/opener"); out.pop = await act({ action: "click", ref: ref("Open window") }); out.back = await act({ action: "back" });
    await open("/up"); const st = await hub.stage({ name: "cv 😀.txt", data: Buffer.from("hi").toString("base64") });
    out.up1 = await act({ action: "upload", ref: ref("Choose a file"), staged: st.staged, name: st.name, submit_ref: ref("Send it") });
    out.http = await open("/gone"); await open("/form"); out.after = last;
    out.tools = await open("/tools"); out.toolPin = (await hub.describe("tool:find_times").catch((e) => ({ siteTool: { pin: "ERROR " + e.message } }))).siteTool.pin;
    out.used = await act({ action: "site_tool", tool: "find_times", input: { date: "Friday" }, pin: out.toolPin }); out.leak = await act({ action: "site_tool", tool: "leak", input: {} });
    out.secret = await act({ action: "site_tool", tool: "find_times", input: { date: "hunter2222" } });
    await open("/tools"); out.stale = await act({ action: "site_tool", tool: "find_times", input: { date: "x" }, pin: out.toolPin }); await open("/form"); out.none = last;
    const helper = hub.lane(1); out.helper = (await helper.act({ action: "open", url: base + "/tools" }).catch((e) => ({ text: "ERROR " + e.message }))).text;
    // Coder's own pane: as it was.
    const other = makePane({ View: WebContentsView, win: () => win, desk: { configFor: () => null }, send: () => {}, upDir: fs.mkdtempSync(path.join(os.tmpdir(), "coder-up-")), gloopy: { is: () => false } });
    other.setBounds({ folder: "/c", x: 0, y: 0, width: 800, height: 600 }); await other.forAgent({ folder: "/c", op: "act", args: { action: "open", url: base + "/tools" } }).then((r) => { out.coder = JSON.stringify(r); }, (e) => { out.coder = "ERROR " + e.message; });
    srv.close(); done(out);
  } catch (e) { out.crash = String((e && e.stack) || e); done(out); }
});
