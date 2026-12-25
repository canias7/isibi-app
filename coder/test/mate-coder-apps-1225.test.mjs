// AN APP MATE HANDS TO CODER, FROM THE ASK TO THE CHANGE (2026-12-25; container/gloopy-coder.mjs, src/gloopy-coder.mjs), in the cloud: the
// real Worker, host door, pool and machine services, with a stand-in model. Coder's cards reach the person in Mate's chat and only the
// person answers them; what they gave Mate goes along; the page Coder publishes keeps its address and its data through a change.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { rig, say, sleep } from "./fixtures/cloud-rig.mjs";
import { handedKey } from "../src/gloopy-coder.mjs";
import { keepFile } from "../src/gloopy-files.mjs";
import { coderAsk, coderTool, coderReport, openCard, nowOf, resultOf, filesFor, CODER_LINE, FILES_MAX } from "../container/gloopy-coder.mjs";

const G = "gloopy-main", PIC = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const tool = (name, args) => say("", [{ id: "g" + Math.random().toString(36).slice(2), type: "function", function: { name, arguments: JSON.stringify(args) } }]);
const START = { op: "start", title: "Workout tracker", task: "Make a workout tracker: log sets, keep them, show this week." };
async function both(o = {}) {
  const r = await rig(o);
  Object.assign(r.env, { GLOOPY_ON: "on", GLOOPY_USERS: "me@x.y, two@x.y" });
  r.g = []; r.gloopy = []; r.coder = () => say("Built.");
  r.answer = async (q, id) => { if (id !== "gloopy") return r.coder(q, id); r.g.push(q); const a = r.gloopy.shift(); return typeof a === "function" ? a(q) : a || say("All right."); };
  r.hand = async (text, answers, body) => { r.gloopy.push(...answers); const s = await r.send(G, text, { body }); assert.equal(s.status, 200, JSON.stringify(s)); return r.until(G); };
  r.items = () => (r.bucket.read(handedKey("u1")) || { items: [] }).items;
  r.told = () => r.g.at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content)).at(-1);
  r.one = async (id, user) => ((await r.json("gloopy/coder?chats=" + id, { user })).chats || {})[id];
  r.needs = async (id) => { let s; for (let i = 0; i < 300; i++) { s = await r.one(id); if (s.state === "needs") return s; await sleep(20); } assert.fail("never asked: " + JSON.stringify(s)); };
  await r.json("gloopy");
  return r;
}

test("MA1 Coder's question shows in Mate's chat with its choices; the person's answer there goes to it, nobody else's does", async () => {
  const r = await both();
  try {
    let picked = "";
    r.coder = (q) => { const t = q.messages.filter((m) => m.role === "tool").at(-1); if (t) { picked = String(t.content); return say("Built in blue."); } return tool("ask_user", { questions: [{ question: "Which colour?", header: "Colour", multiSelect: false, options: [{ label: "Blue", description: "b" }, { label: "Red", description: "r" }] }] }); };
    await r.hand("Make me a workout tracker", [tool("coder", START), say("Coder is building it.")]); const id = r.items()[0].chat, s = await r.needs(id);
    assert.equal(s.kind, "question"); assert.equal(s.card.type, "question"); assert.match(JSON.stringify(s.card), /Which colour\?.*Blue.*Red/);
    // (Mate can't answer, and is told where the card is; another account gets nothing and answers nothing.)
    await r.hand("Tell it blue", [() => tool("coder", { op: "send", chat: id, message: "Blue." }), say("Answer it here.")]); assert.match(r.told(), /only they can give it: its card is in this chat/);
    assert.equal(await r.one(id, "u2"), undefined); const a = { pid: s.card.pid, choice: "answers", answers: [{ options: [0], other: "" }] };
    assert.equal((await r.json("projects/" + id + "/answer", { method: "POST", user: "u2", body: a })).status, 404); assert.equal((await r.one(id)).state, "needs");
    assert.equal((await r.json("projects/" + id + "/answer", { method: "POST", body: a })).status, 200);
    await r.until(id); assert.match(picked, /Blue/); assert.equal((await r.one(id)).state, "done");
    assert.equal((await r.json("projects/" + id + "/answer", { method: "POST", body: a })).status, 409, "a second tap, or another device, is told");
  } finally { r.stop(); }
});

test("MA2 a step Coder must ask for: the whole step is on the card, its No and its Yes count, and Coder's own mode decides whether it asks", async () => {
  const r = await both();
  try {
    let n = 0; const cmd = "npm test -- --all\nrm -rf ./old";
    r.coder = () => (++n % 2 ? tool("bash", { command: cmd, description: "Clears the old files" }) : say("Done."));
    await r.json("settings", { method: "POST", body: { mode: "default" } });
    await r.hand("Make me a workout tracker", [tool("coder", START), say("Given.")]); const id = r.items()[0].chat, s = await r.needs(id);
    assert.equal(s.card.type, "permission"); assert.deepEqual(s.card.lines, cmd.split("\n"));
    assert.equal((await r.json("projects/" + id + "/answer", { method: "POST", body: { pid: s.card.pid, choice: "no" } })).status, 200); await r.until(id);
    assert.ok(!r.events(id).some((e) => e.type === "result" && e.code === 0 && /old/.test(e.output || "")));
  } finally { r.stop(); }
});

test("MA3 what the person gave goes along: a file by its name and their pictures, as that Coder chat's own; a wrong name starts nothing", async () => {
  const r = await both();
  try {
    const f = await keepFile(r.bucket, "u1", { name: "plan.txt", bytes: new TextEncoder().encode("Mon legs"), dir: "in" }); assert.ok(f.id, f.error);
    await r.hand("Use my plan", [tool("coder", { ...START, files: ["nothing-here.txt"] }), say("Hm.")]); assert.match(r.told(), /nothing-here\.txt” could not be read/); assert.equal(r.items().length, 0);
    let seen = "";
    r.coder = (q) => { seen = JSON.stringify(q.messages); return say("Built."); };
    await r.hand("Use my plan and this picture", [tool("coder", { ...START, files: ["plan.txt", "pictures"] }), say("Given.")], { images: [{ type: "image/png", data: PIC }], files: [f.id] });
    const id = r.items()[0].chat; await r.until(id);
    assert.deepEqual((r.bucket.read("coder/u1/" + id + "/files.json") || r.bucket.read(r.keys(id).find((k) => /file|attach/.test(k) && k.endsWith(".json")))).map((x) => x.name), ["plan.txt", "picture-1.png"]);
    assert.match(seen, /plan\.txt/); assert.match(seen, /picture-1\.png/); assert.equal(r.items()[0].hold, null);
    assert.ok(!JSON.stringify(r.events(G)).includes(PIC), "not kept again in Mate's steps");
  } finally { r.stop(); }
});

test("MA4 one app, one chat: a second start by the same name is sent to the first; stop stops it, once, with no news of it; a stranger's chat is not stopped", async () => {
  const r = await both();
  try {
    await r.hand("Make it", [tool("coder", START), say("Given.")]); const id = r.items()[0].chat; await r.until(id); await r.settle();
    await r.hand("Make it blue", [tool("coder", { ...START, title: "workout Tracker", task: "Blue" }), () => tool("coder", { op: "send", chat: id, message: "Make it blue." }), say("Sent.")]);
    assert.ok(r.g.some((q) => q.messages.some((m) => m.role === "tool" && String(m.content).includes("you already have a chat") && String(m.content).includes(id)))); assert.equal(r.items().length, 1); await r.until(id);
    assert.deepEqual(r.events(id).filter((e) => e.type === "chatmsg").map((e) => e.text), [START.task, "Make it blue."]); await r.settle();
    r.hold = (c) => c === id; await r.hand("Add a timer", [() => tool("coder", { op: "send", chat: id, message: "A timer." }), say("Sent.")]); await r.gate(); assert.equal((await r.one(id)).state, "working");
    await r.hand("Stop it", [() => tool("coder", { op: "stop", chat: id }), say("Stopped.")]); assert.match(r.told(), /^Coder stopped working on/); r.open(); await r.until(id);
    assert.equal((await r.one(id)).state, "stopped"); const n = r.g.length; await r.settle(); assert.equal(r.g.length, n, "the person asked for it: not told as news");
    await r.hand("x", [tool("coder", { op: "stop", chat: "chat-other1" }), say("No.")]); assert.match(r.told(), /you started no chat with that id/);
  } finally { r.stop(); }
});

// ── THE PAGE: published from a chat with no repository, opened on a phone, used, changed. ──
let chromium = null; try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url)), TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const ASSETS = { fetch: async (q) => { const p = new URL(q.url).pathname, f = join(PUBLIC, p === "/" ? "index.html" : p); return !existsSync(f) || !statSync(f).isFile() ? new Response("", { status: 404 }) : new Response(readFileSync(f), { headers: { "content-type": TYPES[extname(f)] || "application/octet-stream" } }); } };
/** Storage as the Worker's own is: types kept, both kinds of condition. */
function richBucket() {
  const m = new Map(); let n = 0;
  const head = (k, x) => ({ key: k, size: x.v.length, etag: x.e, httpEtag: '"' + x.e + '"', uploaded: new Date(), httpMetadata: x.h || {}, customMetadata: x.c || {}, writeHttpMetadata(h) { if (x.h && x.h.contentType) h.set("content-type", x.h.contentType); } });
  return { m, read: (k) => (m.has(k) ? JSON.parse(new TextDecoder().decode(m.get(k).v)) : null),
    async get(k) { const x = m.get(k); return x ? { ...head(k, x), text: async () => new TextDecoder().decode(x.v), json: async () => JSON.parse(new TextDecoder().decode(x.v)), arrayBuffer: async () => x.v.slice().buffer, get body() { return new Blob([x.v]).stream(); } } : null; },
    async head(k) { const x = m.get(k); return x ? head(k, x) : null; },
    async put(k, v, o = {}) { const at = m.get(k), c = o.onlyIf || {}, h = c instanceof Headers ? c : null, is = h ? h.get("if-match") : c.etagMatches && '"' + c.etagMatches + '"', none = h ? h.get("if-none-match") : c.etagDoesNotMatch; if (is && (!at || '"' + at.e + '"' !== is)) return null; if (none === "*" && at) return null; const x = { v: new Uint8Array(await new Response(v).arrayBuffer()), e: "e" + ++n, h: o.httpMetadata, c: o.customMetadata }; m.set(k, x); return head(k, x); },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((k) => head(k, m.get(k))), truncated: false, delimitedPrefixes: [] }; } };
}
const page = (h1) => "<!doctype html><html><head><title>Workout tracker</title><meta name=viewport content='width=device-width,initial-scale=1'></head><body><h1>" + h1 + "</h1><button id=add>Add a set</button><p id=n>…</p><script>(async()=>{const db=await claude.use('db');const show=async()=>{const l=await db.list('sets');document.getElementById('n').textContent=(l.docs||l).length+' sets'};document.getElementById('add').onclick=async()=>{await db.set('sets','s'+Date.now(),{reps:5});await show()};await show()})().catch(e=>{document.getElementById('n').textContent='error: '+e.message})</script></body></html>";
const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });

test("MA5 an app that keeps data, from a chat with no repository: its address reaches Mate's chat, it opens and saves on a phone, and a change keeps both", { skip: !chromium && "playwright not installed", timeout: 180_000 }, async () => {
  const uid = "11111111-1111-4111-8111-111111111111", email = "me@x.y", b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const r = await rig({ users: { u1: email }, app: { modelVia: true } }); let browser = null;
  try {
    // (The same person on both sides: the machine's rig and the Worker's own page.)
    r.bucket = richBucket(); Object.assign(r.env, { CODER_BUCKET: r.bucket, GLOOPY_ON: "on", GLOOPY_USERS: email, ASSETS, SUPABASE_URL: "https://auth.test.invalid", SUPABASE_ANON_KEY: "anon", APP_ORIGIN: "https://gofarther.dev", CODER_PUBLIC_URL: "https://gofarther.dev" });
    r.deps.authUser = async () => ({ id: uid, email });
    // (The machine's own calls to Coder's server reach the real Worker; the sign-in service is made up.)
    const WORKER = (await import("../worker.js")).default, { proofFor } = await import("../src/coder-auth.mjs"), proof = await proofFor(r.env, "s-" + uid);
    const token = b64({ alg: "none" }) + "." + b64({ sub: uid, session_id: "s-" + uid, exp: Math.floor(Date.now() / 1000) + 86400 }) + ".x", ctxOf = { waitUntil: (x) => { Promise.resolve(x).catch(() => {}); }, passThroughOnException() {} };
    globalThis.fetch = async (u, o = {}) => {
      const at = String(u && u.url ? u.url : u);
      if (at.startsWith("https://auth.test.invalid/auth/v1/user")) return new Headers(o.headers).get("authorization") === "Bearer " + token ? Response.json({ id: uid, email }) : Response.json({}, { status: 401 });
      return at.startsWith("https://gofarther.dev/") ? WORKER.fetch(new Request(u, o), r.env, ctxOf) : realFetch(u, o);
    };
    const gl = []; let h1 = "Workouts", step = 0, url = "";
    r.answer = async (q, id) => {
      if (id === "gloopy") { gl.push(q); return r.gloopy.shift() || say("All right."); }
      const last = q.messages.filter((m) => m.role === "tool").at(-1); step++;
      if (step === 1) return tool("write", { path: "tracker.html", content: page(h1) });
      if (step === 2) return tool("artifact", { file_path: "tracker.html", icon: "chart", capabilities: url ? undefined : { db: {} }, ...(url ? { url } : {}) });
      url = url || (/https:\/\/gofarther\.dev\/page\/[A-Za-z0-9]{22}/.exec(String(last && last.content)) || [""])[0]; return say("It is at its address." + String(last && last.content).slice(0, 400));
    };
    r.gloopy = [tool("coder", START), say("Coder is building it.")]; await r.json("gloopy"); await r.send(G, "Make me a workout tracker I can use on my phone"); await r.until(G);
    const id = (r.bucket.read(handedKey(uid)) || { items: [] }).items[0].chat;
    const finish = async () => { for (let i = 0; i < 300; i++) { const s = ((await r.json("gloopy/coder?chats=" + id)).chats || {})[id] || {}; if (s.state === "needs" && s.card) await r.json("projects/" + id + "/answer", { method: "POST", body: { pid: s.card.pid, choice: "yes" } }); if (s.state === "done") return s; await sleep(30); } assert.fail("not done"); };
    const s = await finish(); assert.equal((s.pages || []).length, 1, JSON.stringify(r.bucket.read("coder/" + uid + "/" + id + "/events.json")).slice(-1500)); assert.equal(s.pages[0].title, "Workout tracker"); assert.equal(s.pages[0].shared, false);
    const link = s.pages[0].link; assert.match(link, /^https:\/\/gofarther\.dev\/page\/[A-Za-z0-9]{22}$/);
    await r.settle(); assert.ok(gl.some((q) => q.messages.some((m) => String(m.content).startsWith("(From Coder: ") && String(m.content).includes(link) && /private to them/.test(String(m.content)))), "Mate is given the address");
    browser = await chromium.launch();
    const phone = async (signedIn) => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
      await ctx.route("**/*", async (route) => {
        const q = route.request(), u = new URL(q.url()); if (u.hostname !== "gofarther.dev") return route.abort();
        if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: "window.Auth={isSignedIn:()=>" + signedIn + ",accessToken:async()=>" + JSON.stringify(signedIn ? token : null) + ",proof:()=>" + JSON.stringify(signedIn ? proof : "") + ",email:()=>" + JSON.stringify(signedIn ? email : "") + ",ready:Promise.resolve(),refresh:async()=>null,end(){},signOut:async()=>{}};" });
        const h = await q.allHeaders(); for (const k of Object.keys(h)) if (k.startsWith(":")) delete h[k];
        const a = await WORKER.fetch(new Request(q.url(), { method: q.method(), headers: h, ...(["GET", "HEAD"].includes(q.method()) ? {} : { body: q.postDataBuffer() || "" }) }), r.env, ctxOf);
        return route.fulfill({ status: a.status, headers: Object.fromEntries(a.headers), body: Buffer.from(await a.arrayBuffer()) });
      });
      const p = await ctx.newPage(); await p.goto(link); return p;
    };
    const p = await phone(true); const inside = async () => { await p.waitForSelector("#pvFrame"); return (await p.$("#pvFrame")).contentFrame(); };
    let f = await inside(); await f.waitForFunction(() => /sets|error/.test(document.getElementById("n").textContent)); assert.equal(await f.textContent("#n"), "0 sets");
    await f.click("#add"); await f.waitForFunction(() => document.getElementById("n").textContent === "1 sets");
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits a phone");
    const other = await phone(false); await other.waitForFunction(() => document.querySelector("#pvFrame") || /sign in|not found|private|isn.t/i.test(document.body.innerText)); assert.equal(await other.$("#pvFrame"), null, "private until shared");
    // The change, from Mate, in the same chat: the same address, the new version, the data still there.
    h1 = "Blue workouts"; step = 0; r.gloopy = [tool("coder", { op: "send", chat: id, message: "Make it blue." }), say("Sent.")]; await r.send(G, "Make it blue"); await r.until(G); const again = await finish();
    assert.deepEqual(again.pages.map((x) => [x.link, x.version]), [[link, 2]]); await p.goto(link + "?v=2"); f = await inside(); await f.waitForFunction(() => /sets|error/.test(document.getElementById("n").textContent));
    assert.equal(await f.textContent("h1"), "Blue workouts"); assert.equal(await f.textContent("#n"), "1 sets");
  } finally { if (browser) await browser.close(); r.stop(); }
});

test("MA6 what its bubble reads from Coder's steps, and what goes along, are checked", async () => {
  const card = { type: "permission", pid: "p1abc", tool: "bash", lines: ["ls"] }, L = "https://gofarther.dev/page/" + "a".repeat(22);
  assert.equal(openCard([card]), card); assert.equal(openCard([card, { type: "permanswer", pid: "p1abc" }]), null); assert.equal(openCard([card], "p2abc"), null); assert.equal(openCard([{ ...card, lines: ["x".repeat(70_000)] }]), null, "too big: answered in Coder");
  assert.equal(nowOf([{ type: "chatmsg" }, { type: "bash", verb: "Wrote", command: "/w/app/index.html" }, { type: "result" }]), "Wrote index.html"); assert.equal(nowOf([{ type: "bash", desc: "Runs the tests", command: "npm test" }]), "Runs the tests"); assert.equal(nowOf([{ type: "bash", verb: "x" }, { type: "chatmsg" }]), "");
  const res = resultOf([{ type: "page", id: "a", title: "T", version: 1, pageLink: L }, { type: "page", id: "a", title: "T", version: 2, pageLink: L }, { type: "page", id: "b", title: "Bad", pageLink: "https://evil.example/page/x" }]);
  assert.deepEqual(res.pages.map((p) => [p.id, p.version, p.link]), [["b", 1, ""], ["a", 2, L]]);
  assert.equal(resultOf([{ type: "result", thumbs: ["data:image/jpeg;base64,AAAA", "javascript:1"] }]).pic, "data:image/jpeg;base64,AAAA");
  const rep = coderReport({ chat: "c", title: "T", state: "done", text: "see https://evil.example", pages: [{ title: "T", link: L }, { title: "x", link: "https://evil.example" }] }).split("WHAT CODER WROTE")[0]; assert.ok(rep.includes(L) && !rep.includes("evil"));
  // (Only names from the model; the bytes are what the turn read.)
  const read = async (p) => (p === "a.txt" ? { name: "a.txt", data: "QQ==" } : { error: "no such file" });
  assert.deepEqual((await filesFor(["a.txt", "a.txt", "files/kept.pdf"], { kept: [{ id: "f1", name: "kept.pdf", size: 3 }], read })).attach, [{ name: "a.txt", data: "QQ==" }, { id: "f1" }]);
  assert.match((await filesFor(["../../etc/passwd"], { read })).error, /no such file/); assert.match((await filesFor(["pictures"], { read })).error, /no pictures/);
  assert.match((await filesFor(Array.from({ length: FILES_MAX + 1 }, (_, i) => "f" + i), { read: async (n) => ({ name: n, data: "QQ==" }) })).error, /at most/); assert.match((await filesFor(["big"], { read: async () => ({ name: "big", data: "A".repeat(30_000_000) }) })).error, /over 20 MB/);
  assert.ok(coderAsk({ op: "stop" }).error); assert.equal(coderAsk({ op: "start", title: "a", task: "b", attach: [{ id: "f1" }, { name: "x" }, "y"] }).attach.length, 1);
  assert.match(coderTool().function.description, /you never build those yourself/); assert.match(CODER_LINE, /You never build one yourself/);
});
