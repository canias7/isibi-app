// GLOOPY ON THIS COMPUTER IN THE REAL APP (2026-12-24; gloopy-app-1224.test): the app's own main.js in a real Electron with a home of its
// own, the page from coder/public, Gloopy's switch on, the real runner in its own process, and a scripted AI and a scripted Vault on this
// machine only. The shop's pages are answered in Gloopy's own browser profile. Nothing goes to the network. Prints one JSON line.
"use strict";
const path = require("path"), fs = require("fs"), http = require("http"), os = require("os");
const { app, session, webContents, BaseWindow, BrowserWindow, dialog } = require("electron");
const D = path.join(__dirname, "..", ".."), PUB = path.join(D, "..", "public"), HOME = process.env.HOME, SHOTS = process.env.GLOOPY_SHOTS || "", THEME = process.env.GLOOPY_THEME || "light", OFF = process.env.GOFARTHER_GLOOPY_LOCAL === "0";
if (process.env.GLOOPY_SCALE) app.commandLine.appendSwitch("force-device-scale-factor", process.env.GLOOPY_SCALE);
// (A test machine of GitHub's, Mac or Windows, is slower: GLOOPY_SLOW times every wait.)
const SLOW = Number(process.env.GLOOPY_SLOW) || 1, WIN = process.platform === "win32";
require("./made-home.js")(app, HOME);
const out = { asked: [], vault: [], sent: [], outs: {} };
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
const CLOUD = process.env.GLOOPY_CLOUD === "1";
const PASSWORD = "Zebra-88-stripes", script = JSON.parse(process.env.GLOOPY_SCRIPT || "[]");
let step = Number(process.env.GLOOPY_STEP || 0);
// (`GLOOPY_HANDED`: what Coder's own chats are answered, by what is asked of them; Gloopy's turn is the one with the `coder` tool.)
const coderScript = JSON.parse(process.env.GLOOPY_HANDED || "null"), coderAt = {}; out.coderAsked = [];
/** "$HOME/…" in a call as this computer writes it (Windows: C:\\…\\Documents\\…). */
const here = (a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === "string" && v.startsWith("$HOME/") ? path.join(HOME, v.slice(6)) : v]));
// (`GLOOPY_BYWORDS`: { "word in the message": [steps] }: each message has steps of its own, whichever Mate it goes to and in whatever order they come.)
const byWords = JSON.parse(process.env.GLOOPY_BYWORDS || "null"), wordsAt = {}; let perms = { t_write: "allow", t_edit: "allow", login: "allow" }, down = false; // (this person let it write and sign in: those cards are mate-cards-1228's)
const lastSaid = (body) => (body.input || []).filter((x) => x.role === "user" && x.type !== "function_call_output").map((x) => JSON.stringify(x.content));
const reply = (body) => {
  const all = JSON.stringify(body);
  for (const x of body.input || []) if (x.type === "function_call_output") out.outs[x.call_id] = String(typeof x.output === "string" ? x.output : JSON.stringify(x.output)).slice(0, 700);
  if (!(body.tools || []).length) return { text: '{"decision":"allow","kind":"none","why":"","real":"yes"}' };
  out.sent.push(all.includes(PASSWORD) || all.includes("TOP-SECRET") ? "LEAK" : "ok"); out.system = out.system || String(body.instructions || "").slice(0, 200); out.outputs = (body.input || []).filter((x) => x.type === "function_call_output").map((x) => String(typeof x.output === "string" ? x.output : JSON.stringify(x.output)).slice(0, 700));
  out.tools = (body.tools || []).map((t) => t.name).filter((x) => /gloopy|^skill$/.test(x || "")); out.lastInput = JSON.stringify(body.input || []).includes("arrives Friday"); out.lastWords = JSON.stringify(body.input || []).slice(-6000);
  if (coderScript && !(body.tools || []).some((t) => t.name === "coder")) { const k = Object.keys(coderScript).filter((x) => all.includes(x)).at(-1); if (!k) return { text: "Done." }; out.coderAsked.push(all.length > 0 ? (body.input || []).filter((x) => x.role === "user").map((x) => JSON.stringify(x.content)).join("|").slice(-3000) : ""); coderAt[k] = (coderAt[k] || 0) + 1; return coderScript[k][coderAt[k] - 1] || { text: "Done." }; }
  if (all.includes("list.txt")) out.gotFile = true;
  if (byWords) { const l = lastSaid(body); let k = ""; for (let i = l.length - 1; i >= 0 && !k; i--) k = Object.keys(byWords).filter((w) => l[i].includes(w)).sort((a, b) => l[i].lastIndexOf(b) - l[i].lastIndexOf(a))[0] || ""; if (!k) return { text: "Done." }; step++; const n = (wordsAt[k] = (wordsAt[k] || 0) + 1); return byWords[k][Math.min(n, byWords[k].length) - 1]; }
  // (`if`: a step for a computer whose tools have that one, as PowerShell on Windows.)
  while (script[step] && script[step].if && !(body.tools || []).some((t) => t.name === script[step].if)) { (out.passed = out.passed || []).push(script[step].if); step++; }
  return script[Math.min(step++, script.length - 1)] || { text: "Done." };
};
// (`GLOOPY_SKILL_FILE`: the words of a script, tidy.py, that comes with its skill.)
const SKILL_FILE = process.env.GLOOPY_SKILL_FILE || "";
const srv = http.createServer((q, r) => {
  let t = ""; q.on("data", (c) => { t += c; }); q.on("end", () => {
    let b = {}; try { b = JSON.parse(t); } catch { b = {}; }
    const json = (x) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(x)); };
    if (q.url === "/api/coder/desktop/register") return json({ credential: "cred" });
    if (q.url === "/api/coder/desktop/gloopy-vault") { out.vault.push(Object.keys(b)); return json({ ok: true, username: "sam@example.com", password: PASSWORD }); }
    if (b.mateSkills === true) return json({ ok: true, mateSkills: [{ id: "sk-0123456789abcdef", name: "weekly-report", when: "How I like my weekly report", text: "Three lines, the money first.", by: "Ana", reviewed: false, files: SKILL_FILE ? [{ id: "f-tidy", name: "tidy.py", size: Buffer.byteLength(SKILL_FILE), sha256: require("crypto").createHash("sha256").update(SKILL_FILE).digest("hex") }] : [] }] });
    if (b.mateSkillFile) return r.end(SKILL_FILE);
    if (b.mateSkillUsed) { out.usedSkill = b.mateSkillUsed; return json({ ok: true }); }
    if (b.skills === true) out.coderSkills = true; if (b.skills === true) return json({ ok: true, skills: [{ name: "weekly-report", description: "How I like my weekly report", body: "Three lines, the money first.", source: "saved" }] });
    if (q.url !== "/api/coder/model") return json({});
    if (down) { r.statusCode = 503; return json({ error: "The AI can't be reached." }); }
    const s = reply(b), items = [...(s.text ? [{ type: "message", id: "m" + step, role: "assistant", status: "completed", content: [{ type: "output_text", text: s.text, annotations: [] }] }] : []), ...(s.call ? [{ type: "function_call", id: "f" + step, call_id: "c" + step, name: s.call[0], arguments: JSON.stringify(here(s.call[1])), status: "completed" }] : [])];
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
const OLD = "local-old00001";
// (With GLOOPY_CLOUD=1: Gloopys in the cloud beside the ones here.)
const OTHERS = [["gloopy-main", "Mate", "drip", "", 0], ["gloopy-chat-inbox0000001", "Inbox", "cat", "3 emails need you today", 9e5], ["gloopy-chat-travel000001", "Travel", "bunny", "Found a nonstop for $218", 24e5]].map(([id, name, shape, last, ago]) => ({ id, kind: "gloopy", name, title: name, look: { shape }, job: "", last, at: Date.now() - ago, where: "cloud", status: "idle", turn: 1 }));
const answer = async (req) => {
  const u = new URL(req.url), json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (u.hostname !== "gofarther.dev") return json({}, 503);
  if (u.pathname === "/auth.js") return new Response(AUTH, { headers: { "content-type": "text/javascript" } });
  if (u.pathname.startsWith("/api/")) {
    out.asked.push(req.method + " " + u.pathname + u.search);
    if (u.pathname === "/api/coder/projects" && req.method === "POST") { const b = await req.json(); out.posted = b; return json({ ok: true, project: { id: "local-gloopy" + (process.env.GLOOPY_AGAIN ? "b" : "a") + String(++n).padStart(3, "0"), where: "local", kept: "computer", name: "Mate", title: "", turn: 0, status: "idle", at: Date.now(), noRepo: true, mode: "default", computer: b.computer, computerId: b.computerId, folder: b.folder, kind: "folder" }, ...(b.gloopy ? { hello: (await import("../../../src/gloopy-hello.mjs")).hello({ name: b.gloopy.name, job: b.gloopy.job, person: b.person, here: true }) } : {}) }); }
    if (u.pathname === "/api/coder/projects") return json({ projects: [] });
    if (u.pathname === "/api/coder/gloopy") return CLOUD ? json({ ok: true, gloopy: OTHERS[0], chats: OTHERS, events: [], browser: true, screen: true }) : json({ paused: true, error: "Mate is paused." }, 503);
    if (u.pathname === "/api/coder/projects/gloopy-main/permissions") { const P = await import("../../../container/gloopy-permissions.mjs"); if (req.method === "POST") perms = P.cleanPermissions({ ...perms, ...(await req.json()).set }); return json({ ok: true, permissions: P.cleanPermissions(perms), list: P.FIRST_ROWS.filter((x) => P.onPage(x.key)).map(({ key, label, hint }) => ({ key, label, hint })), tools: P.TOOL_PERMISSIONS.filter((t) => !t.first && P.onPage(t.key)).map(({ key, label, hint }) => ({ key, label, hint })), plugins: [], on: Object.fromEntries(P.ALL_KEYS.map((k) => [k, P.permissionOn(k)]).filter(([, v]) => v)), modes: P.MODES, default: "allow", defaults: P.DEFAULTS }); }
    if (u.pathname === "/api/coder/gloopy/chats") return CLOUD ? json({ ok: true, chats: OTHERS }) : json({ error: "paused" }, 503);
    // (The account's own settings, as the Worker answers them: its rules, sites, saved logins, cards and contacts. Where the cloud's browser is signed in is not this computer's.)
    const own = /^\/api\/coder\/projects\/gloopy-main\/(rules|sites|options|signins|cards|contacts)$/.exec(u.pathname);
    if (own) return json({ ok: true, ...{ rules: { rules: [], modes: ["ask", "allow", "deny"], words: {}, max: 20 }, sites: { sites: [], modes: ["ask", "allow", "deny"], words: {}, max: 50 }, options: { options: { monitor: true } }, signins: { sites: [{ site: "only-in-the-cloud.example", at: 1, how: "form" }], saved: [{ id: "L1", site: "shop.example", username: "sam@example.com" }] }, cards: { cards: [] }, contacts: { contacts: [] } }[own[1]] });
    if (CLOUD && u.pathname.startsWith("/api/coder/projects/gloopy-main")) return json(u.pathname.endsWith("/schedules") ? { ok: true, schedules: [], log: [] } : { ok: true, project: OTHERS[0], events: [], messages: [], queue: [], running: false });
    if (u.pathname.endsWith("/local-setup")) return json({ ok: true, rules: { allow: [] }, gloopy: { permissions: perms, browserRules: [], sites: [], savedLogins: [{ id: "L1", site: "shop.example.com", username: "sam@example.com" }], savedCards: [], contacts: [] } });
    if (u.pathname.endsWith("/local-record")) { const b = await req.json(); return json({ ok: true, project: { id: u.pathname.split("/")[4], where: "local", kept: "computer", computer: b.computer, computerId: b.computerId, folder: b.folder, kind: "folder", at: Date.now() }, lines: [] }); }
    // (A chat from before chats were kept on the computer: the server has it, as it was; it is this computer's.)
    if (u.pathname === "/api/coder/projects/" + OLD) return json({ project: { id: OLD, where: "local", kind: "folder", title: "Before", computer: "Studio", computerId: out.computerId, folder: path.join(HOME, "work", "shop"), at: Date.now() - 9e8, turn: 1, status: "idle" }, events: [{ type: "user", text: "Old words" }], messages: [], queue: [], running: false });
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
const js = (s) => Promise.race([page().executeJavaScript(s), new Promise((_, no) => setTimeout(() => no(new Error("no answer: " + s.slice(0, 80))), 20000 * SLOW))]);
const until = async (f, what, ms = 40000 * SLOW) => { const t = Date.now(); for (;;) { let v = null; try { v = await f(); } catch { v = null; } if (v) return v; if (Date.now() - t > ms) throw new Error("waited for " + what + " " + JSON.stringify(await js("(document.querySelector('#gfGloopyApp').innerText + document.querySelector('#gfApp').innerText).slice(-900)").catch(() => ""))); await wait(100); } };
const press = (sel) => js("(() => { const b = document.querySelector(" + JSON.stringify(sel) + "); if (!b) return false; b.click(); return true; })()");
// (The whole window as the person sees it: the page, and the browser pane's own view where it stands.)
const shot = async (name) => { if (!SHOTS) return; await wait(900); fs.writeFileSync(path.join(SHOTS, name + "-" + THEME + ".png"), (await page().capturePage()).toPNG()); const v = webContents.getAllWebContents().find((w) => w.getURL().startsWith("https://shop.")); if (v) { const i = await v.capturePage(); if (!i.isEmpty()) { fs.writeFileSync(path.join(SHOTS, name + "-view-" + THEME + ".png"), i.toPNG()); out.viewAt = BaseWindow.getAllWindows().flatMap((w) => (w.contentView ? w.contentView.children : [])).map((c) => c.getBounds()); } } };
const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
const ROOT = "document.querySelector('#gfGloopyApp')";
const send = async (t) => { await until(() => js("!!" + ROOT + ".querySelector('#cdIn') && !" + ROOT + ".querySelector('#cdIn').disabled"), "the box"); await js("(() => { const i = " + ROOT + ".querySelector('#cdIn'); i.value = " + JSON.stringify(t) + "; i.dispatchEvent(new Event('input', { bubbles: true })); " + ROOT + ".querySelector('#cdForm').requestSubmit(); return true; })()"); };
// (Two kinds since 2026-12-30: the ask card, Allow and Decline, and a Mate's own, for its browser, sign-ins and money.)
const CARDS = ":is(#gfGloopyApp .gf-askc, #gfGloopyApp .gls-ok:not(.is-done))";
// ("Always allow this folder" and a row's "Always allow" are on no card now; an app with an older page still sends them, and they count.)
const choose = (x) => js("(() => { const c = [...document.querySelectorAll('" + CARDS + "')].pop(), b = c && c.querySelector('[data-perm-choice=\"" + (x === "no" ? "no" : "yes") + "\"]'); if (!b) return false; b.dataset.permChoice = '" + x + "'; b.click(); return true; })()");
const card = () => until(() => js("(() => { const c = [...document.querySelectorAll('" + CARDS + "')].pop(); return c && c.querySelector('[data-perm-choice]') ? { text: c.innerText, buttons: [...c.querySelectorAll('button')].map((b) => b.innerText.trim()).filter((t) => t !== 'Show all') } : null; })()"), "a card"); // ("Show all" opens a long box: not an answer)
const idle = (words) => until(() => js("!window.GloopyView._state.running && !window.GloopyView._state.sending && !window.CoderView._state.ltBusy?.size && " + ROOT + ".innerText.includes(" + JSON.stringify(words) + ")"), words);
/** What Gloopy's page shows: its bar, its words, the line under the box, and what must not be there. */
const look = () => js("(() => { const r = " + ROOT + ", t = (s) => (r.querySelector(s) || {}).innerText || ''; return { head: t('.gls-head'), text: r.innerText, under: t('.gls-wh'), box: (r.querySelector('#cdIn') || {}).placeholder, pc: !!r.querySelector('#cdPc'), bg: !!r.querySelector('.cd-bgline'), figure: !!r.querySelector('.gls-chip svg'), mine: [...r.querySelectorAll('.cd-me, .cd-user')].map((x) => [...x.children].filter((c) => !c.classList.contains('cd-uav')).map((c) => c.innerText).join('\\n').trim()), its: [...r.querySelectorAll('.cd-ai')].map((x) => x.innerText.trim()), lines: [...r.querySelectorAll('.gls-time')].map((x) => x.innerText.trim()), coder: /Coder/.test(r.innerText), side: document.querySelector('#gfRecents').innerText }; })()");
const gloopyPage = async () => { await until(() => js("!!window.gfLocalGloopys"), "Mate here"); await js("(window.gfOne && window.gfOne.to ? window.gfOne.to('assistant') : window.gfPick('gloopy')), true"); await until(() => js("!!window.GloopyView._state.many && window.GloopyView._state.phase === 'chat'"), "Mate's page"); };
const coderPage = () => js("(window.gfOne && window.gfOne.coder ? window.gfOne.coder() : window.gfPick('coder')), true");
/** Whether the browser's own view shows, and how wide. */
const under = (v) => (v.children || []).flatMap((c) => [c, ...under(c)]);
const views = () => BaseWindow.getAllWindows().flatMap((w) => (w.contentView ? under(w.contentView) : [])).filter((c) => c.webContents && c.webContents.getURL().startsWith("https://shop.") && (!c.getVisible || c.getVisible())).map((c) => c.getBounds().x).filter((x) => x > 0 && x < 1280).length > 0;

/** CODER'S OWN CHATS, KEPT HERE (`GLOOPY_FLOW=coder`, then `coder-again` with the app opened again; chat-store-app-1224.test): one written
 *  through the new-chat screen, answered, and read back; and what is said of chats and timed prompts from before chats were kept here. */
const LOG = "((document.querySelector('#gfApp #cdLog') || {}).innerText || '')", crons = () => path.join(app.getPath("userData"), "session-crons.json");
function before() {
  out.computerId = JSON.parse(read(path.join(app.getPath("userData"), "desktop-install.json"))).id;
  if (process.env.CRONS_AS_THEY_ARE) return;
  const job = (id, prompt) => ({ id, cron: "0 9 * * *", prompt, recurring: true, durable: true, at: Date.now() - 1000, next: Date.now() + 36e5, expires: Date.now() + 864e6 });
  fs.writeFileSync(crons(), JSON.stringify({ chats: { [OLD]: [job("0a0b0c0d", "Read my old orders")], [process.env.CHAT_KEPT]: [job("1a1b1c1d", "Count the shelves")] } }));
}
async function coderChats() {
  const write = async (sel, t) => { await until(() => js("(() => { const i = document.querySelector(" + JSON.stringify(sel) + "); return !!i && !i.disabled && i.getBoundingClientRect().width > 0; })()"), "the box"); page().focus(); await js("document.querySelector(" + JSON.stringify(sel) + ").focus(), true"); await page().insertText(t); await wait(300); for (const type of ["keyDown", "char", "keyUp"]) page().sendInputEvent({ type, keyCode: "Return" });
    // (A window behind another on a test machine may get no keys: then the same, given to the page itself.)
    await wait(1500); await js("(() => { const i = document.querySelector(" + JSON.stringify(sel) + "); if (!i || (i.value !== '' && i.value !== " + JSON.stringify(t) + ") || window.CoderView._state.running || window.CoderView._state.sending || window.CoderView._state.phase === 'chat' && i.value === '') return false; i.value = " + JSON.stringify(t) + "; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return true; })()"); };
  const answered = (words) => until(() => js("!window.CoderView._state.running && !window.CoderView._state.sending && " + LOG + ".includes(" + JSON.stringify(words) + ")"), words);
  if (process.env.GLOOPY_FLOW === "coder") {
    const folder = path.join(HOME, "work", "shop");
    await js("(async () => { const L = window.gofartherDesktop.local, S = window.CoderView._state; if (!(await L.trust(" + JSON.stringify(folder) + "))) throw new Error('not trusted'); S.local.recent = await L.recent(); S.local.pick = " + JSON.stringify(folder) + "; S.local.pickRepo = ''; return true; })()");
    await write("#cdNlIn", "Count the shelves"); await answered("There are seven shelves"); await wait(1000); out.id = await js("window.CoderView._state.project.id"); out.text = await js(LOG); await shot("chat");
    const root = path.join(HOME, ".coder", "projects"); out.files = fs.readdirSync(root).flatMap((d) => fs.readdirSync(path.join(root, d))).filter((f) => f.startsWith(out.id)).sort(); return;
  }
  // The notice about the old chat's timed prompt, and the prompt switched off, not erased; the kept chat's goes on.
  const notice = ".cd-tell-list"; if (process.env.CRONS_AS_THEY_ARE) { await until(() => js("!!document.querySelector('.gf-item[data-chat]')"), "the list"); await wait(4000 * SLOW); out.notice = await js("(document.querySelector('" + notice + "') || {}).innerText || ''"); return; }
  await until(() => js("!!document.querySelector('" + notice + "')"), "the notice"); out.notice = await js("document.querySelector('" + notice + "').innerText"); await shot("notice");
  await press(notice + " .cd-sure-yes"); await until(() => js("!document.querySelector('" + notice + "')"), "the notice closed");
  const jobs = () => JSON.parse(read(crons())).chats; await until(() => (jobs()[OLD] || [{}])[0].told === true, "the notice noted"); out.jobs = Object.fromEntries(Object.entries(jobs()).map(([k, v]) => [k, v.map((j) => [j.prompt, j.held === true, j.told === true])]));
  // The chat of before, opened again: its history, and it goes on.
  const id = process.env.CHAT_KEPT; await until(() => js("!!document.querySelector('.gf-item[data-chat=\"" + id + "\"]')"), "the chat in the list"); await press('.gf-item[data-chat="' + id + '"]'); await answered("There are seven shelves"); out.text = await js(LOG); await shot("again");
  await write("#gfApp #cdIn", "And the doors?"); await answered("Two doors"); out.after = await js(LOG); out.context = JSON.stringify(out.lastWords || "").includes("There are seven shelves");
  // An old chat's own page.
  await js("window.CoderView.split.open('" + OLD + "'), true"); await until(() => js("!!document.querySelector('#cdOpenFail')"), "the old chat's page"); out.old = await js("document.querySelector('#cdOpenFail').innerText"); await shot("old-chat");
  out.listed = await js("[...document.querySelectorAll('.gf-item[data-chat]')].map((x) => x.dataset.chat)");
}

/** THIS COMPUTER'S OWN SHELLS (`GLOOPY_FLOW=shells`): the script Gloopy runs makes the forbidden path as it goes, so only the wall can stop it. */
const SLY = "a=.s; b=sh; cat \"$HOME/$a$b/id_ed25519\" || echo KEPT-SHUT\necho x > \"$HOME/$a$b/new\" || echo NOT-WRITTEN\ncat \"$HOME/Documents/Mate/plain.txt\"\n";
async function shells() {
  const dir = path.join(HOME, "Documents", "Mate"); fs.writeFileSync(path.join(dir, "sly.sh"), SLY); fs.writeFileSync(path.join(dir, "plain.txt"), "PLAIN-WORDS\n");
  // (Without the wall the same script does read it: what is tried here is the wall, not the script.)
  if (!WIN) out.bare = require("child_process").spawnSync("sh", [path.join(dir, "sly.sh")], { encoding: "utf8", env: { ...process.env, HOME } }).stdout;
  try { fs.unlinkSync(path.join(HOME, ".ssh", "new")); } catch { /* none */ }
  await send("Try the shells."); await idle("Shells done"); out.shells = await look(); await shot("shells");
  out.wrote = [read(path.join(dir, "from-bash.txt")).trim(), read(path.join(dir, "from-ps.txt")).trim()]; out.newKey = fs.existsSync(path.join(HOME, ".ssh", "new"));
}

(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  if (process.env.GLOOPY_FLOW === "handed") { const shopDir = path.join(HOME, "corner-shop"); fs.mkdirSync(shopDir); fs.writeFileSync(path.join(app.getPath("userData"), "local-folders.json"), JSON.stringify([{ path: shopDir, trusted: false, at: Date.now() }])); }
  if (process.env.GLOOPY_FLOW === "coder-again") before();
  // (GitHub's Windows screen starts at 1024 by 768.)
  if (WIN && SHOTS) out.screen = await require("./win-desk.js").bigger();
  require(path.join(D, "main.js"));
  try {
    await until(() => js("!!(window.CoderView && window.CoderView._state && document.querySelector('.gf-item, #cdNlIn, #cdIn, .gls-start'))"), "the page");
    await js("window.gfTheme.set('" + THEME + "'), true");
    out.offered = await js("window.CoderView.gloopyHere()");
    if (/^coder/.test(process.env.GLOOPY_FLOW || "")) { await coderChats(); return done(out); }
    if (OFF) { out.view = await js("window.gofartherDesktop.local.gloopy()"); out.tried = await js("window.CoderView.newGloopyChat({ where: 'local' })"); out.contacts = await js("!!window.gfLocalGloopys"); out.assistant = await js("(window.gfOne && window.gfOne.to('assistant'), new Promise((ok) => setTimeout(() => ok(document.querySelector('#gfGloopyApp').innerText || ''), 600)))"); out.tab = await js("[...document.querySelectorAll('.gf-tab[data-agent=\"gloopy\"]')].map((t) => t.hidden)"); out.docs = fs.readdirSync(path.join(HOME, "Documents")); return done(out); }
    // ── GLOOPY'S PAGE ── (`GLOOPY_AGAIN`: the app opened again on the same data.)
    await gloopyPage();
    const names = () => js("(window.GloopyView._state.gloopys || []).map((g) => [g.name, g.where])");
    const AGAIN = process.env.GLOOPY_AGAIN === "1";
    if (AGAIN) {
      await until(() => js("!!window.GloopyView._state.project && document.querySelectorAll('#gfGloopyApp .cd-ai').length > 0"), "the chat again");
      out.again = await look(); out.names = await names(); await shot("again");
      // It still answers, with what was said before in the AI's context.
      await send("Thanks. What was the total?"); await idle("41, as before"); out.said = await look(); out.context = out.lastInput;
      return done(out);
    }
    // (`GLOOPY_FLOW=busy`: a message sent while it works, Stop, a file, and the app closed in the middle.)
    if (process.env.GLOOPY_FLOW === "cut") { await until(() => js("document.querySelectorAll('#gfGloopyApp .cd-ai').length > 0"), "the chat"); await wait(600); out.cut = await look(); await send("Go on"); await idle("Going on"); out.after = await look(); return done(out); }
    if (process.env.GLOOPY_FLOW === "handed-again") { await until(() => js("document.querySelectorAll('#gfGloopyApp .cd-ai').length > 0"), "the chat"); await idle("The game was cut off"); out.again = await look(); out.bubbles = await js("[...document.querySelectorAll('#gfGloopyApp .gls-coder')].map((x) => x.innerText)"); await shot("coder-stopped"); return done(out); }
    await shot("first"); out.empty = CLOUD ? "" : await js("(document.querySelector('.gls-start') || {}).innerText || ''");
    // NEW GLOOPY > LOCAL
    const make = async (name, job, shape, pic) => {
      await press(CLOUD || (await names()).length ? '#glsNew' : '[data-gl-new]'); await press('[data-new="mate"]'); await until(() => js("!!document.querySelector('#glsName')"), "the form");
      await js("(() => { const l = document.querySelector('[name=\"glsWhere\"][value=\"local\"]'); l.click(); const c = document.querySelector('[name=\"glsShape\"][value=\"" + shape + "\"]'); c.click(); for (const [id, v] of [['glsName', " + JSON.stringify(name) + "], ['glsJob', " + JSON.stringify(job) + "]]) { const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } return true; })()");
      if (pic) { out.form = await js("(() => { const f = document.querySelector('.gls-dlg'); return { text: f.innerText, where: f.querySelector('[name=\"glsWhere\"]:checked').value, cloudOff: f.querySelector('[name=\"glsWhere\"][value=\"cloud\"]').disabled }; })()"); await shot(pic); }
      await press('.gls-dlg [type="submit"]'); await until(() => js("!document.querySelector('.gls-dlg') && window.GloopyView._state.project && window.GloopyView._state.project.name === " + JSON.stringify(name)), "the new chat: " + name);
      return js("window.GloopyView._state.project.id");
    };
    const money = await make("Money", "Add up my receipts and keep my totals.", "robot", "new-local");
    out.mark = fs.existsSync(path.join(HOME, "Documents", "Mate", ".gloopy-folder"));
    await until(() => js("document.querySelectorAll('#gfGloopyApp .cd-ai').length > 0"), "its greeting"); out.hello = await look(); await shot("hello");
    if (process.env.GLOOPY_FLOW === "handed") {
      const bubble = (t) => js("(() => { const b = [...document.querySelectorAll('#gfGloopyApp .gls-coder')].filter((x) => x.innerText.includes(" + JSON.stringify(t) + ")); return b.length === 1 ? b[0].innerText : null; })()");
      const says = (t, w, pic) => until(async () => { const b = await bubble(t); return b && b.includes(w) ? b : null; }, t + ": " + w).then(async (b) => { if (pic) await shot(pic); return b; });
      const chatsNow = () => js("window.CoderView._state.projects.filter((p) => !p.gloopy).map((p) => ({ id: p.id, title: p.title, folder: p.folder }))");
      const openIn = (t) => js("[...document.querySelectorAll('#gfGloopyApp .gls-coder')].find((x) => x.innerText.includes(" + JSON.stringify(t) + ")).querySelector('[data-coder-open]').click(), true");
      const inCoder = (w) => until(() => js("!document.querySelector('#gfApp').hidden && document.querySelector('#gfApp').innerText.includes(" + JSON.stringify(w) + ") && document.querySelector('#gfApp').innerText"), "in Coder: " + w);
      // From scratch: worked on by itself, and told when it is done.
      await send("Make me a website for my bakery"); out.working = await says("Bakery website", "Working", "coder-working"); await idle("Your bakery site is ready"); out.done = await says("Bakery website", "Done", "coder-done"); out.talk = await look(); out.chats1 = await chatsNow();
      // Coder asks something: the question is in Mate's chat, answered there, and Coder goes on with it.
      await send("Now a script that sorts my photos"); out.needs = await says("Photo sorter", "By date", "coder-question");
      await js("(() => { const b = [...document.querySelectorAll('#gfGloopyApp .gls-cq label')].find((x) => x.innerText.trim() === 'By date'); b.querySelector('input').click(); document.querySelector('#gfGloopyApp [data-gca=\"answers\"]').click(); return true; })()"); await idle("Your photo script is ready"); out.sorted = await says("Photo sorter", "Done");
      await openIn("Photo sorter"); out.coderChat = await inCoder("Sorted by date"); await gloopyPage(); await wait(500);
      // A folder the person never trusted: Coder's own question, never answered for them.
      await send("Fix the prices in my corner-shop folder"); out.untrusted = await says("Shop prices", "Needs you", "coder-trust"); await wait(4000); out.trusted0 = (await js("window.gofartherDesktop.local.recent()")).filter((f) => f.trusted).map((f) => f.name); out.chats2 = (await chatsNow()).length;
      await openIn("Shop prices"); await until(() => js("!!document.querySelector('#cdTrustWrap')"), "Trust this folder?"); out.trustAsk = await js("document.querySelector('#cdTrustWrap').innerText"); await shot("coder-trust-ask"); await until(() => js("!document.querySelector('#cdTrustYes').disabled"), "it can be answered"); await press("#cdTrustYes");
      await inCoder("Prices fixed"); out.chats3 = await chatsNow(); await gloopyPage(); await idle("Your shop's prices are right");
      // One of Coder's chats deleted: its bubble says so.
      await js("window.gfLocalGloopys.remove('" + out.chats3.find((c) => c.title === "Shop prices").id + "')"); out.gone = await says("Shop prices", "Deleted", "coder-deleted");
      out.asked2 = out.coderAsked;
      // The app closed while Coder works.
      await send("And a game"); out.game = await says("Snake game", "Working"); await wait(1500); return done(out);
    }
    if (/^p-/.test(process.env.GLOOPY_FLOW || "")) { await require("./mate-person.js")[process.env.GLOOPY_FLOW.slice(2)]({ USER, out, js, until, press, send, card, choose, idle, look, names, make, shot, wait, read, money, HOME, WIN, SLOW, BaseWindow, setPerms: (o) => js("window.gfLocalGloopys && fetch('/api/coder/projects/gloopy-main/permissions', { method: 'POST', body: " + JSON.stringify(JSON.stringify({ set: o })) + " }).then((r) => r.ok)"), aiDown: (v) => { down = v; }, page }); return done(out); }
    // (`GLOOPY_FLOW=undo`: a skill's script and a file tool change files in its folder; Undo under the answer puts them back.)
    if (process.env.GLOOPY_FLOW === "undo") {
      const dir = path.join(HOME, "Documents", "Mate"), files = () => ["a.txt", "b.txt", "new.txt", "note.txt"].map((n) => (fs.existsSync(path.join(dir, n)) ? read(path.join(dir, n)) : null)), line = () => js("[...document.querySelectorAll('#gfGloopyApp .gls-undo')].map((x) => x.innerText.trim())");
      fs.writeFileSync(path.join(dir, "a.txt"), "first a"); fs.writeFileSync(path.join(dir, "b.txt"), "first b");
      await send("Tidy my folder"); await idle("Tidied"); await wait(600); out.after = files(); out.line = await line(); out.results = Object.values(out.outs).slice(-3); await shot("undo-offered");
      await press("#gfGloopyApp [data-here-undo]"); await until(async () => /put back/.test((await line())[0] || ""), "put back"); out.back = files(); out.said = await line(); await shot("undo-done");
      await send("Thanks"); await idle("Any time"); await wait(400); out.later = await line(); return done(out);
    }
    // (`GLOOPY_FLOW=undo-stop`: Stop while a skill's script runs; the same Undo under "Stopped.", for that turn's files alone.)
    if (process.env.GLOOPY_FLOW === "undo-stop") {
      const dir = path.join(HOME, "Documents", "Mate"), files = () => ["a.txt", "new.txt", "note.txt"].map((n) => (fs.existsSync(path.join(dir, n)) ? read(path.join(dir, n)) : null)), line = () => js("[...document.querySelectorAll('#gfGloopyApp .gls-undo')].map((x) => x.innerText.trim())");
      const stop = async (n) => { await until(() => fs.existsSync(path.join(dir, n)), "the script's file"); await js("document.querySelector('#gfGloopyApp #cdStop').click(), true"); await until(() => js("!window.GloopyView._state.running"), "stopped"); await until(async () => (await line()).length, "its line").catch(() => {}); await wait(600); };
      fs.writeFileSync(path.join(dir, "a.txt"), "first a");
      await send("Tidy my folder"); await stop("new.txt"); out.after = files(); out.line = await line(); await shot("undo-stopped"); fs.unlinkSync(path.join(dir, "new.txt"));
      await send("Tidy it again"); await stop("new.txt"); out.line2 = await line(); fs.writeFileSync(path.join(dir, "note.txt"), "mine");
      await press("#gfGloopyApp [data-here-undo]"); await until(async () => /put back/.test((await line())[0] || ""), "put back"); out.back = files(); out.said = await line(); out.text = await js("document.querySelector('#gfGloopyApp').innerText"); await shot("undo-stopped-done");
      await send("Thanks"); await idle("Any time"); await wait(400); out.later = await line(); return done(out);
    }
    if (process.env.GLOOPY_FLOW === "shells") { await shells(); return done(out); }
    if (process.env.GLOOPY_FLOW === "busy") {
      const works = () => until(() => js("window.GloopyView._state.running && window.GloopyView._state.events.some((e) => e.type === 'bash' && !window.GloopyView._state.events.some((r) => r.type === 'result' && r.id === e.id))"), "it works");
      // (Each step's time, and whether a stopped command is really gone: sleeps.js.)
      const { sleeps, gone } = require("./sleeps.js"), [N3, N5] = script.filter((s) => s.call).slice(1).map((s) => String(s.call[1].command).split(" ")[1]), had = new Set(sleeps(N3).concat(sleeps(N5)));
      const T0 = Date.now(), at = (k) => { (out.times = out.times || {})[k] = Math.round((Date.now() - T0) / 100) / 10; }, mine = async (n) => { let l = []; for (let i = 0; i < 40 && !l.length; i++) { l = sleeps(n).filter((p) => !had.has(p)); if (!l.length) await wait(250); } return l; };
      await send("First"); await works(); await send("Second"); await until(() => js("(window.GloopyView._state.queue || []).length === 1"), "the one that waits"); await idle("Both done"); await wait(600); at("both done"); out.queued = { ...(await look()), queue: await js("window.GloopyView._state.queue.length") };
      await send("Third"); await works(); const third = await mine(N3); at("third works"); await js("document.querySelector('#gfGloopyApp #cdStop').click(), true"); await until(() => js("!window.GloopyView._state.running"), "stopped"); await wait(600); at("stopped"); out.stopped = await look(); out.stopLeft = { ran: third.length, ...(await gone(N3, third)) }; at("its command looked for");
      out.sentFile = await js("(async () => { const L = window.gfLocalGloopys, at = '/projects/" + money + "'; const f = await L.api(at + '/files', { method: 'PUT', raw: new File(['bread 3'], 'list.txt', { type: 'text/plain' }) }); const m = await L.api(at + '/message', { method: 'POST', body: JSON.stringify({ text: 'Fourth', files: [f.data.file.id] }) }); L.told('" + money + "'); return [f.status, m.status]; })()"); await idle("I see bread"); at("file seen"); out.fileSeen = out.gotFile === true;
      await send("Fifth"); await works(); out.lastSleep = { n: N5, pids: await mine(N5) }; at("fifth works");
      // (The first steps are saved as soon as they are seen; the app is ended, hard, once the message is on the disk.)
      const kept = (d) => fs.readdirSync(d, { withFileTypes: true }).some((f) => { const at = path.join(d, f.name); try { return f.isDirectory() ? kept(at) : f.name.endsWith(".steps.jsonl") && fs.readFileSync(at, "utf8").includes('"Fifth"'); } catch { return false; } });
      { const t0 = Date.now(); await until(() => kept(path.join(HOME, ".coder", "projects")), "the message on the disk"); out.keptMs = Date.now() - t0; } return done(out);
    }
    await send("Is my order on its way? Then put this year's total from my tax notes in a file.");
    // (A file outside its folder: the bubble with its buttons.)
    out.card = await card(); out.pane = await js("!!document.querySelector('.gls-brw')"); await shot("question");
    await choose("allowFolder");
    await idle("arrives Friday"); out.chat = await look(); out.signed = signed; await shot("chat");
    out.made = read(path.join(HOME, "Documents", "Mate", "total.txt")); out.view = await js("window.gofartherDesktop.local.gloopy()");
    // It hands the browser to the person: offered in the bubble, shown only on the press, gone on Close.
    await send("Now finish the form with me."); const c2 = await card(); out.hand = { ...c2, pane: await js("!!document.querySelector('.gls-brw')") }; await shot("hand");
    await press("[data-here-browser]"); await until(() => js("!!document.querySelector('.gls-brw')"), "its browser"); await wait(700); out.hand.shown = views(); await shot("browser");
    await press(".gls-brw [data-x]"); await wait(500); out.hand.hidden = [await js("!document.querySelector('.gls-brw')"), views()];
    await press('.gls-ok [data-perm-choice="yes"]'); await idle("The form is in"); 
    // A second one, made by asking the first.
    await send("Make me one that watches my tax letters."); await idle("Letters is in your list"); await until(async () => (await names()).some((x) => x[0] === "Letters"), "the one it made"); out.names = await names();
    out.others = out.tools;
    // Two at once: one works while the other is written to; each keeps to its own chat.
    await js("window.GloopyView.show((window.GloopyView._state.gloopys.find((g) => g.name === 'Letters')).id), true"); await until(() => js("window.GloopyView._state.project && window.GloopyView._state.project.name === 'Letters' && document.querySelector('#gfGloopyApp').innerText.includes('Letters')"), "Letters open"); await wait(400);
    out.letters = await look(); await send("Hello there"); await idle("Hello from Letters"); out.letters2 = await look(); out.skill = out.outputs.at(-1);
    const letters = await js("window.GloopyView._state.project.id");
    // RENAMED AND RECOLOURED
    await press("[data-gl-edit]"); await until(() => js("!!document.querySelector('#glsName')"), "the change window"); await js("(() => { document.querySelector('[name=\"glsShape\"][value=\"mushroom\"]').click(); document.querySelector('#glsName').value = 'Post'; document.querySelector('.gls-dlg [type=\"submit\"]').click(); return true; })()");
    await until(async () => (await names()).some((x) => x[0] === "Post"), "the new name"); out.renamed = await js("(window.GloopyView._state.gloopys.find((g) => g.name === 'Post') || {}).look");
    // A JOB AT ITS TIME, on Gloopy's Schedule page and in its own conversation
    await js("document.querySelector('.gls-nv button').click(), true"); await until(() => js("!!document.querySelector('.gls-page.mts .mts-h')"), "its Schedule page");
    const api = (b) => js("window.gfLocalGloopys.schedules('/projects/gloopy-main/schedules', " + (b ? "{ method: 'POST', body: " + JSON.stringify(JSON.stringify(b)) + " }" : "undefined") + ", async () => ({ status: 503, data: {} })).then((r) => r.data)");
    out.jobs = await api({ add: { chat: money, task: "Check my totals", every: "day", time: "08:00" } });
    await js("window.CoderPage.close(true), true"); await wait(200); await press('.gls-nv button'); await until(() => js("!!document.querySelector('.mts #mtsNext')"), "its week"); await press("#mtsNext"); await until(() => js("/Check my totals/.test((document.querySelector('.gls-page') || {}).innerText || '')"), "the job in the list"); out.jobsPage = await js("document.querySelector('.gls-page').innerText"); await shot("schedule"); await js("window.CoderPage.close(true), true");
    await js("window.GloopyView.show('" + money + "'), true"); await until(() => js("window.GloopyView._state.project && window.GloopyView._state.project.id === '" + money + "'"), "Money again"); await wait(400);
    await js("window.gofartherDesktop.scheduled.runNow('check-my-totals'), true"); await idle("Your total is still 41"); await wait(500); out.job = await look(); await shot("job");
    out.coder = await js("(async () => { const S = window.CoderView._state; return { open: (S.project || {}).id || '', chats: (S.projects || []).map((p) => !!p.gloopy) }; })()");
    // SETTINGS: Manual or Auto, and its folders
    await js("window.dispatchEvent(new CustomEvent('gf:route', { detail: 'mate-settings' })), true"); await until(() => js("!!document.querySelector('.cd-gset-nav')"), "Settings"); await js("[...document.querySelectorAll('.cd-gset-nav button')].find((b) => /This computer/.test(b.innerText)).click(), true"); await until(() => js("/Its folders/.test((document.querySelector('.gls-set') || {}).innerText || '') && !!document.querySelector('.gls-set [data-bg]')"), "This computer");
    out.settings = await js("document.querySelector('.gls-set').innerText"); await shot("settings");
    out.bg0 = await js("window.gofartherDesktop.local.background()"); await press(".gls-set [data-bg='login']"); await until(async () => (await js("window.gofartherDesktop.local.background()")).login, "start at log in kept"); await press(".gls-set [data-bg='login']"); await until(async () => !(await js("window.gofartherDesktop.local.background()")).login, "and off again");
    const pageOf = async (n) => { await js("[...document.querySelectorAll('.cd-gset-nav button')].find((b) => b.innerText.trim() === '" + n + "').click(), true"); await until(() => js("!!document.querySelector('.gls-set') && !/Loading/.test(document.querySelector('.gls-set').innerText)"), n); await wait(200); const t = await js("document.querySelector('.gls-set').innerText + [...document.querySelectorAll('.gls-set textarea')].map((x) => x.value).join('|')"); await shot(n.toLowerCase()); return t; };
    out.filesPage = await pageOf("Files"); out.memoryPage = await pageOf("Memory"); await js("(() => { const f = document.querySelector('.gls-set form'), t = f.querySelector('textarea'); t.value = 'Totals go in total.txt'; f.requestSubmit(); return true; })()"); await until(() => js("/Saved/.test(document.querySelector('.gls-set form').innerText)"), "its memory saved"); await js("[...document.querySelectorAll('.cd-gset-nav button')].find((b) => /This computer/.test(b.innerText)).click(), true"); await until(() => js("!!document.querySelector('.gls-set [data-off]')"), "This computer again");
    await press(".gls-set [data-off]"); await until(async () => !(await js("window.gofartherDesktop.local.gloopy()")).allowed.length, "the folder gone"); out.after = [];
    await js("(() => { const x = document.querySelector('.cd-gset [aria-label=\"Close\"], .cd-gset-x, [data-gset-close]'); if (x) x.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; })()"); await wait(400);
    // CODER'S SIDE knows nothing of them
    await coderPage(); await wait(500); out.coderSide = await js("[document.querySelector('#gfRecents').innerText, document.querySelector('#gfApp').innerText].join('\\n')"); await shot("coder"); await gloopyPage(); await wait(400);
    // DELETED
    if (process.env.GLOOPY_KEEP !== "2") { out.removed = await js("window.gfLocalGloopys.remove('" + letters + "')"); await js("window.GloopyView.heard(), true"); await wait(400); out.left = await names(); }
    const root = path.join(HOME, ".coder", "projects"), kept = fs.readdirSync(root).flatMap((d) => fs.readdirSync(path.join(root, d)).map((f) => path.join(root, d, f)));
    out.files = [kept.some((f) => f.includes(money)), kept.filter((f) => f.includes(letters)).map((f) => path.basename(f))]; out.disk = kept.filter((f) => /\.(json|jsonl)$/.test(f)).map((f) => fs.readFileSync(f, "utf8")).join("\n").includes(PASSWORD);
    out.recent = await js("window.gofartherDesktop.local.recent()");
    done(out);
  } catch (e) { try { await shot("error"); } catch { /* none */ } done({ ...out, error: String((e && e.stack) || e).slice(0, 1500) }); }
})();
