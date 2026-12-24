// GLOOPY ON THIS COMPUTER IN THE REAL APP (2026-12-24; gloopy-app-1224.test): the app's own main.js in a real Electron with a home of its
// own, the page from coder/public, Gloopy's switch on, the real runner in its own process, and a scripted AI and a scripted Vault on this
// machine only. The shop's pages are answered in Gloopy's own browser profile. Nothing goes to the network. Prints one JSON line.
"use strict";
const path = require("path"), fs = require("fs"), http = require("http"), os = require("os");
const { app, session, webContents, BaseWindow, BrowserWindow, dialog } = require("electron");
const D = path.join(__dirname, "..", ".."), PUB = path.join(D, "..", "public"), HOME = process.env.HOME, SHOTS = process.env.GLOOPY_SHOTS || "", THEME = process.env.GLOOPY_THEME || "light", OFF = process.env.GOFARTHER_GLOOPY_LOCAL !== "1";
if (process.env.GLOOPY_SCALE) app.commandLine.appendSwitch("force-device-scale-factor", process.env.GLOOPY_SCALE);
const out = { asked: [], vault: [], sent: [] };
let said = false;
const done = (x) => { if (said) return; said = true; process.stdout.write("GLOOPY-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.on("uncaughtException", (e) => done({ ...out, error: "uncaught: " + ((e && e.stack) || e) }));
process.on("unhandledRejection", () => { /* a refused request */ });
dialog.showMessageBox = async () => ({ response: 0 });
const USER = { id: "u1", email: "sam@example.com", name: "Sam" };
const account = new Proxy({ signedIn: () => true, view: () => ({ signedIn: true, email: USER.email, name: USER.name }), oauthWaiting: () => false, pageSession: () => ({ access_token: "t", expires_at: 4e9, user: USER, proof: "p" }), accessToken: async () => "t", loadName: async () => null, call: async () => ({ ok: false }) }, { get: (o, k) => (k in o ? o[k] : k === "then" ? undefined : async () => ({ ok: false })) });
const real = require(path.join(D, "account.js")); require.cache[require.resolve(path.join(D, "account.js"))].exports = { ...real, makeAccount: () => account };

// ── THE SCRIPTED AI AND CODER'S SERVER, on this machine ──
const PASSWORD = "Zebra-88-stripes", script = JSON.parse(process.env.GLOOPY_SCRIPT || "[]");
let step = 0;
const reply = (body) => {
  const all = JSON.stringify(body);
  if (!(body.tools || []).length) return { text: '{"decision":"allow","kind":"none","why":"","real":"yes"}' };
  out.sent.push(all.includes(PASSWORD) || all.includes("TOP-SECRET") ? "LEAK" : "ok"); out.system = out.system || String(body.instructions || "").slice(0, 200); out.outputs = (body.input || []).filter((x) => x.type === "function_call_output").map((x) => String(typeof x.output === "string" ? x.output : JSON.stringify(x.output)).slice(0, 700));
  return script[Math.min(step++, script.length - 1)] || { text: "Done." };
};
const srv = http.createServer((q, r) => {
  let t = ""; q.on("data", (c) => { t += c; }); q.on("end", () => {
    let b = {}; try { b = JSON.parse(t); } catch { b = {}; }
    const json = (x) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(x)); };
    if (q.url === "/api/coder/desktop/register") return json({ credential: "cred" });
    if (q.url === "/api/coder/desktop/gloopy-vault") { out.vault.push(Object.keys(b)); return json({ ok: true, username: "sam@example.com", password: PASSWORD }); }
    if (q.url !== "/api/coder/model") return json({});
    const s = reply(b), items = [...(s.text ? [{ type: "message", id: "m" + step, role: "assistant", status: "completed", content: [{ type: "output_text", text: s.text, annotations: [] }] }] : []), ...(s.call ? [{ type: "function_call", id: "f" + step, call_id: "c" + step, name: s.call[0], arguments: JSON.stringify(s.call[1]).split("$HOME").join(HOME), status: "completed" }] : [])];
    const full = { id: "r" + step, object: "response", status: "completed", model: "scripted", output: items, usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } };
    if (!b.stream) return json(full);
    r.setHeader("content-type", "text/event-stream");
    const ev = (x) => r.write("event: " + x.type + "\ndata: " + JSON.stringify(x) + "\n\n");
    if (s.text) ev({ type: "response.output_text.delta", delta: s.text });
    ev({ type: "response.completed", response: full }); r.end("data: [DONE]\n\n");
  });
});
// (The runner calls the server of this machine: local.js's `server`, changed here only.)
const L = require(path.join(D, "local.js")), makeLocal0 = L.makeLocal;
const localFetch = global.fetch;
global.fetch = async (u, i) => (String(u).startsWith("http://127.0.0.1") ? localFetch(u, i) : new Response("{}", { status: 503, headers: { "content-type": "application/json" } }));
require.cache[require.resolve(path.join(D, "local.js"))].exports = { ...L, makeLocal: (o) => makeLocal0({ ...o, server: "http://127.0.0.1:" + srv.address().port }) };
process.env.CODER_LOCAL_TEST = "1"; process.env.CODER_ENABLE_PROMPT_SUGGESTION = "false";

const AUTH = "window.Auth = { inApp: true, ready: Promise.resolve(), isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'sam@example.com', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {} };";
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
let n = 0;
const answer = async (req) => {
  const u = new URL(req.url), json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (u.hostname !== "gofarther.dev") return json({}, 503);
  if (u.pathname === "/auth.js") return new Response(AUTH, { headers: { "content-type": "text/javascript" } });
  if (u.pathname.startsWith("/api/")) {
    out.asked.push(req.method + " " + u.pathname + u.search);
    if (u.pathname === "/api/coder/projects" && req.method === "POST") { const b = await req.json(); out.posted = b; return json({ ok: true, project: { id: "local-gloopy" + String(++n).padStart(3, "0"), where: "local", kept: "computer", name: "Gloopy", title: "", turn: 0, status: "idle", at: Date.now(), noRepo: true, mode: "default", computer: b.computer, computerId: b.computerId, folder: b.folder, kind: "folder" } }); }
    if (u.pathname === "/api/coder/projects") return json({ projects: [] });
    if (u.pathname.endsWith("/local-setup")) return json({ ok: true, rules: { allow: [] }, gloopy: { permissions: null, browserRules: [], sites: [], savedLogins: [{ id: "L1", site: "shop.example.com", username: "sam@example.com" }], savedCards: [], contacts: [] } });
    if (u.pathname.endsWith("/local-record")) { const b = await req.json(); return json({ ok: true, project: { id: u.pathname.split("/")[4], where: "local", kept: "computer", computer: b.computer, computerId: b.computerId, folder: b.folder, kind: "folder", at: Date.now() }, lines: [] }); }
    return json({ "/api/coder/github": { connected: false }, "/api/coder/settings": { prefs: {} } }[u.pathname] || {});
  }
  const f = path.join(PUB, path.extname(u.pathname) ? u.pathname : "index.html");
  if (!f.startsWith(PUB) || !fs.existsSync(f)) return new Response("", { status: 404 });
  return new Response(fs.readFileSync(f), { headers: { "content-type": T[path.extname(f)] || "application/octet-stream" } });
};
const SHOP = (body) => new Response("<!doctype html><title>Corner Shop</title><meta name=viewport content='width=device-width'><style>body{font:16px system-ui;margin:0;background:#fbfaf7;color:#222}main{max-width:380px;margin:60px auto;padding:28px;border:1px solid #ddd;border-radius:12px;background:#fff}input,button{display:block;width:100%;box-sizing:border-box;font:inherit;padding:10px;margin:8px 0 14px;border-radius:8px;border:1px solid #bbb}button{background:#1c6b4a;color:#fff;border:0}</style><main>" + body + "</main>", { headers: { "content-type": "text/html" } });
let signed = "";
const shop = async (req) => { const u = new URL(req.url); if (u.hostname !== "shop.example.com") return new Response("", { status: 404 }); if (u.pathname === "/in") { const f = new URLSearchParams(await req.text()); signed = f.get("u") + "|" + f.get("p"); return SHOP("<h1>Your orders</h1><p>Order 1042: on its way, arrives Friday.</p><p>Order 1038: delivered.</p>"); } return SHOP("<h1>Corner Shop</h1><form method=post action=/in><label>Email<input name=u type=email></label><label>Password<input name=p type=password></label><button>Sign in</button></form>"); };
app.whenReady().then(() => session.defaultSession.protocol.handle("https", answer));
app.on("session-created", (s) => { try { if (s !== session.defaultSession && String(s.storagePath || "").includes("gloopy")) { out.profile = path.basename(s.storagePath); s.protocol.handle("https", shop); } } catch { /* not a profile */ } });

const page = () => webContents.getAllWebContents().find((w) => w.getURL().startsWith("https://gofarther.dev"));
const js = (s) => Promise.race([page().executeJavaScript(s), new Promise((_, no) => setTimeout(() => no(new Error("no answer: " + s.slice(0, 80))), 20000))]);
const until = async (f, what, ms = 40000) => { const t = Date.now(); for (;;) { let v = null; try { v = await f(); } catch { v = null; } if (v) return v; if (Date.now() - t > ms) throw new Error("waited for " + what + " " + JSON.stringify(await js("document.querySelector('#gfApp').innerText.slice(-600)").catch(() => ""))); await wait(100); } };
const press = (sel) => js("(() => { const b = document.querySelector(" + JSON.stringify(sel) + "); if (!b) return false; b.click(); return true; })()");
// (The whole window as the person sees it: the page, and the browser pane's own view where it stands.)
const shot = async (name) => { if (!SHOTS) return; await wait(900); fs.writeFileSync(path.join(SHOTS, name + "-" + THEME + ".png"), (await page().capturePage()).toPNG()); const v = webContents.getAllWebContents().find((w) => w.getURL().startsWith("https://shop.")); if (v) { const i = await v.capturePage(); if (!i.isEmpty()) { fs.writeFileSync(path.join(SHOTS, name + "-view-" + THEME + ".png"), i.toPNG()); out.viewAt = BaseWindow.getAllWindows().flatMap((w) => (w.contentView ? w.contentView.children : [])).map((c) => c.getBounds()); } } };
const send = async (t) => { await until(() => js("!!document.querySelector('#cdIn') && !document.querySelector('#cdIn').disabled"), "the box"); await js("(() => { const i = document.querySelector('#cdIn'); i.value = " + JSON.stringify(t) + "; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#cdForm').requestSubmit(); return true; })()"); };
const card = () => until(() => js("(() => { const c = document.querySelector('.cd-permin'); return c ? { text: c.innerText, buttons: [...c.querySelectorAll('[data-perm-choice]')].map((b) => b.dataset.permChoice + ':' + b.innerText.trim()), bg: getComputedStyle(c.firstElementChild).backgroundColor } : null; })()"), "a card");
const idle = (words) => until(() => js("!window.CoderView._state.running && !window.CoderView._state.sending && document.querySelector('#gfApp').innerText.includes(" + JSON.stringify(words) + ")"), words);

(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  require(path.join(D, "main.js"));
  try {
    await until(() => js("!!(window.CoderView && window.CoderView._state && document.querySelector('.gf-item, #cdNlIn, #cdIn'))"), "the page");
    await js("window.gfTheme.set('" + THEME + "'), true");
    out.offered = await js("window.CoderView.gloopyHere()");
    if (OFF) { out.view = await js("window.gofartherDesktop.local.gloopy()"); out.tried = await js("window.CoderView.newGloopyChat({ where: 'local' })"); out.contacts = await js("!!window.gfLocalGloopys"); out.docs = fs.readdirSync(path.join(HOME, "Documents")); return done(out); }
    out.chat = await js("window.CoderView.newGloopyChat({ where: 'local', name: 'Rosa', job: 'Looks after my orders.' }).then((p) => ({ id: p.id, title: p.title, gloopy: p.gloopy, folder: p.folder, error: p.error }))");
    out.mark = fs.existsSync(path.join(HOME, "Documents", "Gloopy", ".gloopy-folder"));
    await send("Is my order on its way? Then put this year's total from my tax notes in a file.");
    // The first card: a file outside its folder.
    out.card = await card(); await shot("question-folder");
    await press('.cd-permin [data-perm-choice="allowFolder"]');
    await idle("arrives Friday");
    out.text = await js("document.querySelector('#gfApp').innerText"); out.signed = signed;
    out.names = await js("document.querySelector('#cdIn').placeholder"); out.icon = await js("!!document.querySelector('#cdPc')");
    out.made = fs.existsSync(path.join(HOME, "Documents", "Gloopy", "total.txt")) ? fs.readFileSync(path.join(HOME, "Documents", "Gloopy", "total.txt"), "utf8") : "";
    await shot("chat");
    await press("#cdPlanSw"); await wait(200); out.modes = await js("[...document.querySelectorAll('.cd-mdd [data-sw]')].map((b) => b.dataset.sw)"); await press("#cdPlanSw");
    out.view = await js("window.gofartherDesktop.local.gloopy()");
    await js("window.dispatchEvent(new CustomEvent('gf:route', { detail: 'settings' })), true");
    await until(() => js("!!document.querySelector('#cdSetGhHead')"), "Gloopy's part of Settings");
    await js("document.querySelector('#cdSetGhHead').scrollIntoView({ block: 'center' }), true"); out.settings = await js("[document.querySelector('#cdSetGhOwn').innerText, ...[...document.querySelectorAll('.cd-set-ghdir')].map((x) => x.innerText)]"); await shot("settings-folders");
    out.contacts = await js("(async () => { const L = window.gfLocalGloopys; if (!L) return null; const first = await L.list(); const e = await L.edit(first[0].id, { name: 'Rosa Two', job: 'Orders only.' }); const then = await L.list(); return { first, e, then }; })()");
    await press("[data-gh-remove]"); await until(() => js("!!document.querySelector('#cdSetGhNone')"), "the folder gone"); out.after = await js("window.gofartherDesktop.local.gloopy().then((v) => v.allowed)");
    const root = path.join(HOME, ".coder", "projects"); out.files = fs.readdirSync(root).flatMap((d) => fs.readdirSync(path.join(root, d)).map((f) => f));
    out.recent = await js("window.gofartherDesktop.local.recent()");
    out.disk = fs.readdirSync(root).flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => /\.(json|jsonl)$/.test(f)).map((f) => fs.readFileSync(path.join(root, d, f), "utf8"))).join("\n").includes(PASSWORD);
    out.removed = await js("(async () => { const L = window.gfLocalGloopys, r = await L.remove('" + out.chat.id + "'); return [r, (await L.list()).length]; })()"); out.removed.push(fs.existsSync(path.join(HOME, "Documents", "Gloopy", "total.txt")));
    done(out);
  } catch (e) { try { await shot("error"); } catch { /* none */ } done({ ...out, error: String((e && e.stack) || e).slice(0, 1500) }); }
})();
