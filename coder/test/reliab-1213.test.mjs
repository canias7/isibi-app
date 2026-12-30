// THE RELIABILITY FIXES (owner, 2026-12-13): what the real desktop app showed that day with the network cut and the app
// killed, and the reliability audit's findings.
//   A1  a message that could not be sent is given back to the box (text, pasted texts, files), never shown as delivered
//   A2  a chat that could not be opened says so; the old cloud welcome never shows for it
//   A3  your message is saved as soon as the turn is accepted; a turn with no end says "This turn was cut off"
//   A4  "The last answer in this chat is not saved yet" shows from the first failed try, with the network really down
//   R1  a message that waited is not lost when another chat is on screen at the turn's end
//   R2  a message sent for you does not empty the box
//   R3  a file and a "Pasted text" chip stay with their chat
//   R4  after Stop, Coder still knows your message and what it did
//   R5  no setup from Coder's server, no turn
//   C   storage: the plain-write fallback only for "no conditional writes"; a 3-second save sent again is stored once;
//       Rename, Archive, /goal and /autocompact keep a turn's last save
//   D   a failed chat list says so; a reload mid-turn does not double a message with a paste; a 413 save says so
// No model call: storage, the runner and Coder's server are faked here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import * as S from "../src/coder-store.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import { site, CHATS } from "./audit-lost-harness.mjs";

const require = createRequire(import.meta.url);
const uid = "user-1234567890abcdef";
const INSTALL = "0123456789abcdef0123456789abcdef";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ── C. Storage ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A bucket as R2 behaves (versions, conditional writes). `throwCond`: that many conditional writes throw, as a network error does. */
function mkBucket() {
  const m = new Map(); let n = 0;
  const b = { m, beforePut: null, hookKey: null, throwCond: 0, throwWith: "R2: network connection lost", puts: [],
    async get(k) { const x = m.get(k); return x ? { text: async () => x.v, etag: x.etag, httpEtag: '"' + x.etag + '"' } : null; },
    async put(k, v, o = {}) {
      if (b.beforePut && (!b.hookKey || b.hookKey.test(k))) { const f = b.beforePut; b.beforePut = null; await f(k); }
      const cur = m.get(k);
      if (o.onlyIf) {
        if (b.throwCond > 0) { b.throwCond--; throw new Error(b.throwWith); }
        const match = o.onlyIf.get("if-match");
        if (match !== null && !(cur && '"' + cur.etag + '"' === match)) return null;
        if (o.onlyIf.get("if-none-match") === "*" && cur) return null;
      }
      const etag = "e" + ++n; m.set(k, { v: String(v), etag }); b.puts.push(k); return { key: k, etag };
    },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
    read: (k) => (m.has(k) ? JSON.parse(m.get(k).v) : undefined) };
  return b;
}
const mkEnv = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-key", CODER_BUCKET: bucket, GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y", GITHUB_APP_SLUG: "z" });
const me = { id: uid, email: "me@x.y" };
const k = (id, f) => "coder/" + uid + "/" + id + "/" + f;
const step = (i) => ({ type: "text", text: "step " + i, at: 1000 + i });
const go = (env, path, init = {}) => R.handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me });
const post = (env, path, body) => go(env, path, { method: "POST", body: JSON.stringify(body) });
async function localChat(bucket, id = "local-abc1") {
  await bucket.put(k(id, "meta.json"), JSON.stringify(L.localChatMeta(id, { folder: "/Users/ana/shop", computer: "Mac", computerId: INSTALL })));
  return id;
}

test("RC1 updateJson: a conditional write that fails with a network error is NOT made again as a plain write (another writer's change stays); only 'no conditional writes' gets the plain write", async () => {
  const b = mkBucket();
  await S.putJson(b, "list.json", ["a"]);
  b.beforePut = async () => { await S.putJson(b, "list.json", ["a", "other-writer"]); }; // lands between the read and the write
  b.throwCond = 1;
  await assert.rejects(S.updateJson(b, "list.json", (v) => [...v, "mine"], { pause: 0 }), (e) => e instanceof S.StoreError && e.code === "write");
  assert.deepEqual(b.read("list.json"), ["a", "other-writer"], "the other writer's entry is kept (before: it was written over with [a, mine])");
  // (The same change made again, as the page's retry does, lands on the newer file.)
  await S.updateJson(b, "list.json", (v) => [...v, "mine"], { pause: 0 });
  assert.deepEqual(b.read("list.json"), ["a", "other-writer", "mine"]);
  // (A bucket that says it has no conditional writes still gets the write: the read was good.)
  for (const why of ["unsupported", "onlyIf is not supported", "conditional put not implemented"]) {
    const p = mkBucket(); await S.putJson(p, "x.json", [1]); p.throwCond = 1; p.throwWith = why;
    await S.updateJson(p, "x.json", (v) => [...v, 2]);
    assert.deepEqual(p.read("x.json"), [1, 2], why);
  }
  assert.equal(S.condUnsupported(new Error("R2: internal error (10001)")), false);
  assert.equal(S.condUnsupported(new Error("fetch failed")), false);
  // (Through the route: the save answers 503 "try again", and the stored steps are whole.)
  const bucket = mkBucket(), env = mkEnv(bucket), id = await localChat(bucket);
  await bucket.put(k(id, "events.json"), JSON.stringify([step(1)]));
  bucket.throwCond = 1;
  const r = await post(env, "projects/" + id + "/local-save", { partial: true, events: [step(2)] });
  assert.equal(r.status, 503);
  assert.deepEqual(bucket.read(k(id, "events.json")), [step(1)]);
  assert.equal((await post(env, "projects/" + id + "/local-save", { partial: true, events: [step(2)], again: true })).status, 200);
  assert.deepEqual(bucket.read(k(id, "events.json")), [step(1), step(2)]);
});

test("RC2 a 3-second save that was stored but whose answer was lost, sent again marked `again`: its steps are stored once", async () => {
  const b = mkBucket(), env = mkEnv(b), id = await localChat(b);
  assert.equal((await post(env, "projects/" + id + "/local-save", { partial: true, events: [step(1), step(2)] })).status, 200);
  assert.equal((await post(env, "projects/" + id + "/local-save", { partial: true, again: true, events: [step(1), step(2), step(3)] })).status, 200);
  assert.deepEqual(b.read(k(id, "events.json")).map((e) => e.text), ["step 1", "step 2", "step 3"]);
  // (The turn's last save, carrying them again in front: the same.)
  assert.equal((await post(env, "projects/" + id + "/local-save", { again: true, saveId: "end-123456", events: [step(2), step(3), step(4)], messages: [] })).status, 200);
  assert.deepEqual(b.read(k(id, "events.json")).map((e) => e.text), ["step 1", "step 2", "step 3", "step 4"]);
});

test("RC3 Rename, Archive, /goal and /autocompact change the record as it is NOW: a turn's last save that lands in between is kept (turn count, title, its saved mark)", async () => {
  const calls = [
    ["archive", { archived: true }, (m) => assert.ok(m.archived > 0)],
    ["", { title: "Named by hand" }, (m) => { assert.equal(m.title, "Named by hand"); assert.equal(m.titleCustom, true); }],
    ["goal", { condition: "all tests pass" }, (m) => assert.equal(m.goal.condition, "all tests pass")],
    ["goal", { clear: true }, (m) => assert.equal(m.goal, null)],
    ["autocompact", { value: "400k" }, (m) => assert.ok(m.autoCompactWindow > 0)],
  ];
  for (const [action, body, check] of calls) {
    const b = mkBucket(), env = mkEnv(b), id = await localChat(b);
    b.hookKey = /meta\.json$/;
    // (The route has read the record; before it writes it back, the turn's last save lands.)
    b.beforePut = async () => { await post(env, "projects/" + id + "/local-save", { events: [step(1)], messages: [{ role: "user", content: "hi" }], saveId: "save-123456", turnAt: 777, title: "My chat" }); };
    const r = await post(env, "projects/" + id + (action ? "/" + action : ""), body);
    assert.equal(r.status, 200, action || "rename");
    const meta = b.read(k(id, "meta.json"));
    assert.equal(meta.turn, 1, (action || "rename") + ": the turn is still counted (before: 0)");
    assert.equal(meta.lastSave, "save-123456", (action || "rename") + ": the save's mark is kept");
    assert.equal(meta.localTurnAt, 777);
    if (action) assert.equal(meta.title, "My chat", action + ": the title is kept");
    check(meta);
    assert.deepEqual((await r.json()).project.turn, 1, "and the page is given the record as it is now");
  }
  // (Storage in trouble: 503 "try again", nothing written.)
  const b = mkBucket(), env = mkEnv(b), id = await localChat(b);
  b.throwCond = 1;
  const r = await post(env, "projects/" + id + "/archive", { archived: true });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, S.STORE_TROUBLE);
  assert.equal(b.read(k(id, "meta.json")).archived, undefined);
});

test("RC4 the chat's record keeps a mark while a turn has steps saved and no end (`turnOpen`); the turn's last save drops it", async () => {
  const b = mkBucket(), env = mkEnv(b), id = await localChat(b);
  await post(env, "projects/" + id + "/local-save", { partial: true, events: [{ type: "user", text: "long job", at: 5 }] });
  const open = b.read(k(id, "meta.json")).turnOpen;
  assert.ok(open > 0);
  await post(env, "projects/" + id + "/local-save", { partial: true, events: [step(1)] });
  assert.equal(b.read(k(id, "meta.json")).turnOpen, open, "kept from the turn's first save");
  assert.equal((await (await go(env, "projects/" + id)).json()).project.turnOpen, open, "the page is told");
  await post(env, "projects/" + id + "/local-save", { events: [step(2)], messages: [] });
  assert.equal(b.read(k(id, "meta.json")).turnOpen, undefined);
});

// ── The page ───────────────────────────────────────────────────────────────────────────────────────────────────────────

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const [A, B] = CHATS;
const SHOTS = process.env.RELIAB_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (H, name) => { if (SHOTS) await H.p.screenshot({ path: SHOTS + "/" + name + ".png" }); };
const send = async (H, t) => { await H.p.fill("#cdIn", t); await H.p.press("#cdIn", "Enter"); };
const until = async (fn, ms = 15000) => { for (let i = 0; i < ms / 25; i++) { if (await fn()) return true; await wait(25); } return false; };
const FILE_CHIP = ".cd-file-chip:not(.cd-paste-chip)";
const drawn = (H) => H.p.evaluate(() => document.querySelector("#cdLog").textContent.replace(/\s+/g, " "));
const errbar = (H) => H.p.evaluate(() => [...document.querySelectorAll(".cd-errbar:not(.cd-unsaved)")].map((x) => x.textContent).join(" | "));
const run = (name, fn, o = {}) => test(name, skip, async () => { const H = await site(chromium, { scale: 2, ...o }); try { await fn(H); } finally { await H.browser.close(); } });
const attach = (H, name, text) => H.p.evaluate(([n, t]) => {
  const dt = new DataTransfer(); dt.items.add(new File([t], n, { type: "text/plain" }));
  document.querySelector("#cdIn").closest("form").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
}, [name, text]);
const paste = (H, lines = 40) => H.p.evaluate((n) => {
  const dt = new DataTransfer(); dt.setData("text/plain", Array.from({ length: n }, (_, i) => "pasted line " + i).join("\n"));
  document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, lines);

run("RA1 the network is down when a message is sent in a chat: nothing is handed to Coder, the message is not shown as sent, and its text, its pasted text and its file are back in the box under a line that says why", async (H) => {
  await H.p.focus("#cdIn");
  await paste(H);
  await H.p.waitForSelector(".cd-paste-chip", { timeout: 10000 });
  await attach(H, "notes.txt", "some notes");
  await H.p.waitForSelector(".cd-file-chip:not(.is-up)", { timeout: 10000 });
  H.knobs.offline = true;
  await send(H, "please read these");
  assert.ok(await until(async () => /back in the box/.test(await errbar(H)), 12000), "a line says the message was not sent");
  assert.match(await errbar(H), /could not be reached.*Your message is back in the box\./);
  assert.doesNotMatch(await errbar(H), /Claude|Anthropic/);
  assert.equal(await H.p.inputValue("#cdIn"), "please read these", "the text is back in the box (before: the box was empty)");
  assert.equal(await H.p.locator(".cd-paste-chip").count(), 1, "with its pasted text");
  assert.equal(await H.p.locator(FILE_CHIP).count(), 1, "and its file");
  assert.equal(H.R[A].turns.length, 0, "nothing was handed to Coder (before: the turn ran with no permission rules)");
  assert.equal(await H.p.locator("#cdLog .cd-user", { hasText: "please read these" }).count(), 0, "the message is not in the chat as if it was sent");
  assert.equal(await H.p.locator("#cdStop, .cd-stop").count(), 0, "not working");
  assert.equal(H.saves.filter((s) => s.id === A).length, 0, "and nothing was saved as sent");
  await shot(H, "send-failed-text-back");
  // (Back online: the same Enter sends it, once, with what it carried.)
  H.knobs.offline = false;
  await H.p.press("#cdIn", "Enter");
  assert.ok(await until(() => H.R[A].turns.length === 1));
  assert.equal(H.R[A].turns[0].localFiles.length, 1);
  assert.match(H.R[A].turns[0].text, /^please read these\n\npasted line 0/);
  assert.equal(await H.p.inputValue("#cdIn"), "");
  assert.equal(await errbar(H), "");
  assert.deepEqual(H.errors, []);
});

run("RA1b a NEW chat whose first message meets a dead network right after Enter: the new-chat screen comes back with the message in its box and the reason under it; the old cloud welcome never shows", async (H) => {
  await H.p.evaluate(() => { window.gofartherDesktop.local.scratch = async () => ({ path: "/w/scratch" }); });
  const NEW = "local-c3";
  // (The network is gone, so the chat cannot be made. Once made it is not asked for again, 2026-12-26: it was, and that could fail.)
  let dead = true;
  await H.p.route(/\/api\/coder\/projects$/, (route) => (route.request().method() === "POST" && dead ? route.abort("internetdisconnected") : route.request().method() === "POST" ? route.fulfill({ contentType: "application/json", body: JSON.stringify({ project: { id: NEW, name: NEW, repo: "", title: "", where: "local", computer: "vm", computerId: "0123456789abcdef0123456789abcdef", folder: "/w/scratch", mode: "default", turn: 0, at: Date.now(), status: "idle" } }) }) : route.fallback()));
  await H.p.click("#cdSideNew");
  await H.p.waitForSelector("#cdNlIn", { timeout: 15000 });
  await H.p.fill("#cdNlIn", "build me a landing page");
  await H.p.press("#cdNlIn", "Enter");
  await H.p.waitForSelector("#cdNlErr", { timeout: 15000 });
  assert.match(await H.p.locator("#cdNlErr").textContent(), /Coder could not be reached\. Check your connection\. Your message is back in the box\./);
  assert.equal(await H.p.inputValue("#cdNlIn"), "build me a landing page", "the message is back in the new chat's box (before: empty)");
  const page = await H.p.evaluate(() => document.body.textContent);
  assert.equal(/its own Linux machine|saves its work to its own branch|Ask it for a pull request/.test(page), false, "no cloud welcome (before: it showed)");
  assert.equal(await H.p.locator(".cd-start[data-answer]").count(), 0, "and none of its suggestion chips");
  assert.equal(await H.p.locator("#cdLog .cd-user").count(), 0, "nothing is shown as sent");
  await shot(H, "new-chat-failed-text-back");
  // (Sent again once the network is back: the chat opens and the message goes out, once.)
  dead = false;
  await H.p.route(new RegExp("/api/coder/projects/" + NEW + "(/local-setup|/local-save)?$"), (route) => { const u = route.request().url(); return route.fulfill({ contentType: "application/json", body: JSON.stringify(/local-setup$/.test(u) ? { ok: true, toolsPage: {}, rules: { allow: [] } } : /local-save$/.test(u) ? { ok: true } : { project: { id: NEW, name: NEW, repo: "", title: "", where: "local", computer: "vm", computerId: "0123456789abcdef0123456789abcdef", folder: "/w/scratch", mode: "default", turn: 0, at: Date.now(), status: "idle" }, events: [], messages: [], queue: [] }) }); });
  const turns = [];
  await H.p.exposeFunction("__newTurn", (b) => { turns.push(JSON.parse(b)); });
  await H.p.evaluate((id) => { const c = window.gofartherDesktop.local.call; let on = false; window.gofartherDesktop.local.call = async (q) => { if (q.chat === id && q.path === "/turn") { on = true; window.__newTurn(JSON.stringify(q.body)); return { status: 200, body: { ok: true } }; } if (q.chat === id) return { status: 200, body: on ? { running: true, started: 1, events: [], next: 0 } : { notRunning: true } }; return c(q); }; }, NEW);
  await H.p.press("#cdNlIn", "Enter");
  assert.ok(await until(() => turns.length === 1), "the first message reached the new chat's runner");
  assert.equal(turns[0].text, "build me a landing page");
  // (And the chat that was open before did not get it as its draft.)
  await H.open(A);
  assert.equal(await H.p.inputValue("#cdIn"), "");
  assert.deepEqual(H.errors, []);
});

run("RA2 a local chat that cannot be opened says 'This chat could not be opened.' with Try again: never the cloud welcome and its chips; Try again opens it", async (H) => {
  let down = true;
  await H.p.route(new RegExp("/api/coder/projects/" + B + "$"), (route) => (down ? route.abort("internetdisconnected") : route.fallback()));
  await H.p.click('.gf-item[data-chat="' + B + '"]');
  await H.p.waitForSelector("#cdOpenFail", { timeout: 15000 });
  const text = (await H.p.locator("#cdOpenFail").textContent()).replace(/\s+/g, " ");
  assert.match(text, /This chat could not be opened\. ?Check your connection, then try again\./);
  const page = await H.p.evaluate(() => document.body.textContent);
  assert.equal(/What should we work on|its own Linux machine|Ask it for a pull request/.test(page), false, "the cloud welcome is not shown (before: it was)");
  assert.equal(await H.p.locator(".cd-start[data-answer]").count(), 0);
  assert.doesNotMatch(page, /Claude|Anthropic/);
  await shot(H, "chat-could-not-open");
  down = false;
  await H.p.click("#cdOpenRetry");
  await H.p.waitForFunction((x) => [...document.querySelectorAll(".cd-ai")].some((a) => a.textContent.includes("Hi from " + x)), B, { timeout: 15000 });
  assert.equal(await H.p.locator("#cdOpenFail").count(), 0);
  assert.equal(await errbar(H), "");
  assert.deepEqual(H.errors, []);
});

run("RA3 your message is saved as soon as the turn is accepted, once; the app is closed mid-turn and opened again: the question and the saved steps are there, with one line 'This turn was cut off', and Coder is told", async (H) => {
  H.knobs.messages[A] = [{ role: "user", content: "earlier question" }, { role: "assistant", content: "earlier answer" }];
  await H.reload(); await H.open(A);
  await wait(1500); // (the chat's own first look at its runner is over)
  await send(H, "long job please");
  assert.ok(await until(() => H.R[A].turns.length === 1));
  const t0 = Date.now();
  assert.ok(await until(() => H.saves.some((s) => s.id === A && s.partial && s.events.some((e) => e.type === "user" && e.text === "long job please")), 1800), "the message was saved within 2 seconds of the send (before: only after 3 seconds, so an app closed early lost it)");
  assert.ok(Date.now() - t0 < 2000);
  H.R[A].ev.push({ at: Date.now(), type: "bash", id: "openstep", command: "npm run build" });
  H.text(A, 1);
  assert.ok(await until(() => H.saves.some((s) => s.id === A && s.partial && s.events.some((e) => e.n === "T1")), 10000));
  assert.equal(H.saved[A].filter((e) => e.type === "user" && e.text === "long job please").length, 1, "saved once");
  // (The app quits: the page goes and every runner is ended.)
  H.R[A].running = false; H.R[A].started = 0; H.R[A].ev = []; H.R[A].result = null;
  await H.reload(true); await H.open(A);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("This turn was cut off"), null, { timeout: 15000 });
  const txt = await drawn(H);
  assert.ok(txt.includes("long job please"), "the question is there (before: gone)");
  assert.ok(txt.includes("Note T-1."), "and the steps that were saved");
  assert.match(txt, /This turn was cut off: the app was closed or Coder stopped before it finished\./);
  assert.doesNotMatch(txt, /Claude|Anthropic/);
  assert.equal(await H.p.locator("#cdStop, .cd-stop").count(), 0, "not shown as working");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial && s.events.some((e) => e.cut === true))), "the line is saved as the turn's end");
  await shot(H, "turn-cut-off");
  const end = H.saves.find((s) => s.id === A && !s.partial);
  assert.deepEqual(end.messages.slice(0, 3), [{ role: "user", content: "earlier question" }, { role: "assistant", content: "earlier answer" }, { role: "user", content: "long job please" }]);
  assert.match(end.messages[3].content, /cut off before it finished/);
  // (The step that was running has an end that says so, not "done": 2026-12-30.)
  assert.deepEqual(end.events.filter((e) => e.type === "result").map((e) => [e.id, e.code, e.output]), [["openstep", -1, "Cut off before it finished: it may have done part of its work."]]);
  // (Opened again: said once, not again.)
  await H.open(B); await H.open(A); await wait(1200);
  assert.equal((await drawn(H)).split("This turn was cut off").length - 1, 1);
  await H.reload(); await H.open(A); await wait(1200);
  assert.equal((await drawn(H)).split("This turn was cut off").length - 1, 1);
  assert.equal(H.saves.filter((s) => s.id === A && !s.partial).length, 1);
  // (The next message goes with the question in the conversation.)
  await send(H, "continue");
  assert.ok(await until(() => H.R[A].turns.length === 2));
  assert.ok(H.R[A].turns[1].messages.some((m) => m.role === "user" && m.content === "long job please"), "Coder is given the question that was cut off (before: only the conversation from before it)");
  assert.deepEqual(H.errors, []);
});

run("RA3b a turn that is still running after a reload is NOT called cut off; neither is one whose end is saved", async (H) => {
  await send(H, "still going"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  assert.ok(await until(() => H.saves.some((s) => s.id === A && s.partial && s.events.some((e) => e.n === "T1")), 10000));
  await H.reload(); await H.open(A); await wait(1500);
  assert.equal((await drawn(H)).includes("This turn was cut off"), false, "the runner still works: taken up, not cut off");
  H.finish(A, "All done.");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial)));
  await H.reload(); await H.open(A); await wait(1500);
  const txt = await drawn(H);
  assert.ok(txt.includes("All done."));
  assert.equal(txt.includes("This turn was cut off"), false);
  assert.deepEqual(H.errors, []);
});

run("RA4 the network goes down as the answer finishes (the save's fetch itself fails): the 'not saved yet' line shows within seconds, stays with Save now once the tries are over, and the answer is saved once when the network is back", async (H) => {
  await send(H, "keep me"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  await wait(300);
  H.knobs.offline = true;
  H.finish(A, "An answer worth keeping.");
  const t0 = Date.now();
  await H.p.waitForSelector(".cd-unsaved", { timeout: 6000 });
  assert.ok(Date.now() - t0 < 6000, "shown within seconds of the first failed try (before: only after all four tries, 12 seconds and more)");
  assert.equal((await H.p.locator(".cd-unsaved span").textContent()).trim(), "The last answer in this chat is not saved yet. It could be missing if you reload or close the app now.");
  assert.ok((await drawn(H)).includes("An answer worth keeping."));
  assert.equal((await H.p.locator("#cdSaveRetry").textContent()).trim(), "Save now");
  // (Every try failed with the network down: the line is still there.)
  await H.p.waitForSelector(".cd-unsaved:not(.is-trying)", { timeout: 30000 });
  assert.equal(await H.p.locator(".cd-unsaved").count(), 1);
  assert.equal(H.saves.filter((s) => s.id === A && !s.partial).length, 0);
  await H.p.click("#cdSaveRetry"); await wait(500);
  assert.equal(await H.p.locator(".cd-unsaved").count(), 1, "still down: it stays");
  // (The network is back.)
  H.knobs.offline = false;
  await H.p.evaluate(() => window.dispatchEvent(new Event("online")));
  await H.p.waitForFunction(() => !document.querySelector(".cd-unsaved"), null, { timeout: 15000 });
  const ends = H.saves.filter((s) => s.id === A && !s.partial);
  assert.equal(ends.length, 1, "saved once");
  assert.ok(ends[0].events.some((e) => e.type === "done" && e.text === "An answer worth keeping."));
  assert.equal(H.saved[A].filter((e) => e.type === "done" && e.text === "An answer worth keeping.").length, 1);
  assert.deepEqual(H.errors, []);
});

run("RR1 a message sent while Coder works, then another chat opened before the turn ends: it is sent as the next turn all the same (before: gone, with no word)", async (H) => {
  await H.open(B); await H.open(A);
  await send(H, "first message"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Note T-1."));
  await send(H, "also do this please");
  assert.ok(await until(() => H.R[A].queued.length === 1), "handed to the running turn");
  await H.open(B);
  await wait(400);
  H.finish(A, "Answer one.");
  assert.ok(await until(() => H.R[A].turns.length === 2, 12000), "the waiting message went out as chat A's next turn");
  assert.equal(H.R[A].turns[1].text, "also do this please");
  assert.equal(H.R[B].turns.length, 0, "not in the chat on screen");
  H.finish(A, "Answer two.");
  assert.ok(await until(() => H.saves.filter((x) => x.id === A && !x.partial).length === 2), "the second turn's end was saved");
  await H.open(A);
  // (The chat may be read once more as its turn's end lands: what counts is what it shows once that is over.)
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Answer two."), null, { timeout: 15000 });
  await wait(600);
  const txt = await drawn(H);
  assert.equal(txt.split("also do this please").length - 1, 1, "shown once in chat A");
  assert.deepEqual(H.errors, []);
});

run("RR1c a message sent in the moment its chat was opened is never offered to a turn that isn't there: it goes out as the next message, once", async (H) => {
  await H.open(B);
  // (Opened and sent in one go, before the look at the chat's runner has answered.)
  await H.p.evaluate(() => { const l = window.gofartherDesktop.local, c = l.call, until = Date.now() + 1500; l.call = async (o) => { if (/^\/state/.test(o.path) && Date.now() < until) await new Promise((ok) => setTimeout(ok, 700)); return c.call(l, o); }; });
  await H.p.click('.gf-item[data-chat="' + A + '"]');
  await H.p.waitForFunction((id) => { const S = window.CoderView._state; return S.project && S.project.id === id && !S.opening && !!document.querySelector("#cdIn"); }, A, { polling: 5 });
  await H.p.evaluate(() => { const b = document.querySelector("#cdIn"); b.value = "sent at once"; b.dispatchEvent(new Event("input", { bubbles: true })); b.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
  assert.ok(await until(() => H.R[A].turns.length === 1), "it went out");
  assert.equal(H.R[A].turns[0].text, "sent at once");
  assert.deepEqual(H.R[A].queued.map((x) => x.text), [], "never offered to a turn that isn't running");
  H.finish(A, "Done with it.");
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Done with it."));
  await wait(600);
  assert.equal(H.R[A].turns.length, 1, "once");
  assert.equal((await drawn(H)).split("sent at once").length - 1, 1, "shown once");
  assert.deepEqual(H.errors, []);
});

run("RR1b a waiting message Coder already read in the turn is not sent again; one whose turn cannot start off screen stays waiting and goes out when its chat is opened", async (H) => {
  await H.open(B); await H.open(A);
  await send(H, "first message"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Note T-1."));
  await send(H, "read during the turn");
  assert.ok(await until(() => H.R[A].queued.length === 1));
  const q = H.R[A].queued[0];
  await H.open(B);
  H.push(A, [{ type: "user", text: q.text, qid: q.qid, n: "UQ" }]);
  await wait(900);
  H.finish(A, "Answer covering both.");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial)));
  await wait(2500);
  assert.equal(H.R[A].turns.length, 1, "not sent a second time");
  // (Now one that the runner does not take, with Coder's server down when the turn ends.)
  await H.open(A);
  await H.p.waitForFunction(() => !document.querySelector("#cdStop, .cd-stop"), null, { timeout: 15000 });
  await wait(1500);
  await send(H, "second message"); assert.ok(await until(() => H.R[A].turns.length === 2));
  H.text(A, 2);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Note T-2."));
  await send(H, "must not be lost");
  assert.ok(await until(() => H.R[A].queued.some((x) => x.text === "must not be lost")));
  await H.open(B);
  await wait(300);
  await H.p.route(/\/local-setup/, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "trouble" }) }));
  H.finish(A, "Answer two.");
  assert.ok(await until(() => H.saves.filter((s) => s.id === A && !s.partial).length === 2));
  await wait(4000);
  assert.equal(H.R[A].turns.length, 2, "its turn could not start: no setup from Coder's server");
  await H.p.unroute(/\/local-setup/);
  await H.open(A);
  assert.ok(await until(() => H.R[A].turns.length === 3, 12000), "it goes out when the chat is opened (before: it was already gone)");
  assert.equal(H.R[A].turns[2].text, "must not be lost");
  assert.deepEqual(H.errors, []);
});

run("RR2 a waiting message going out by itself leaves the box alone: what you were typing meanwhile is still there", async (H) => {
  await send(H, "first message"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Note T-1."));
  await send(H, "queued while working");
  await wait(400);
  await H.p.fill("#cdIn", "a long thought I am still typing");
  H.finish(A, "Answer one.");
  assert.ok(await until(() => H.R[A].turns.length === 2), "the waiting message went out as the next turn");
  await wait(600);
  assert.equal(await H.p.inputValue("#cdIn"), "a long thought I am still typing", "the box was not emptied (before: it was)");
  // (Your own send still empties it.)
  H.finish(A, "Answer two.");
  assert.ok(await until(() => H.saves.filter((s) => s.id === A && !s.partial).length === 2));
  await H.p.waitForFunction(() => !document.querySelector("#cdStop, .cd-stop"), null, { timeout: 15000 });
  await H.p.press("#cdIn", "Enter");
  assert.ok(await until(() => H.R[A].turns.length === 3));
  assert.equal(H.R[A].turns[2].text, "a long thought I am still typing");
  assert.equal(await H.p.inputValue("#cdIn"), "");
  assert.deepEqual(H.errors, []);
});

run("RR3 a file and a 'Pasted text' chip attached in one chat stay there: not in the next chat's box, not sent with its message, and still in the first chat's box after", async (H) => {
  await H.open(B); await H.open(A);
  await H.p.fill("#cdIn", "draft for A");
  await attach(H, "notes-for-A.txt", "secret notes for chat A");
  await H.p.waitForSelector(".cd-file-chip:not(.is-up)", { timeout: 10000 });
  await H.p.focus("#cdIn");
  await paste(H);
  await H.p.waitForSelector(".cd-paste-chip", { timeout: 10000 });
  await H.open(B);
  assert.equal(await H.p.locator(FILE_CHIP).count(), 0, "no file chip in chat B's box (before: 1)");
  assert.equal(await H.p.locator(".cd-paste-chip").count(), 0, "no pasted-text chip either (before: 1)");
  assert.equal(await H.p.inputValue("#cdIn"), "");
  await send(H, "message for B");
  assert.ok(await until(() => H.R[B].turns.length === 1));
  assert.equal((H.R[B].turns[0].localFiles || []).length, 0, "chat B's Coder was not given chat A's file");
  assert.equal(H.R[B].turns[0].text, "message for B", "nor its pasted text");
  await H.open(A);
  assert.equal(await H.p.locator(FILE_CHIP).count(), 1, "back in chat A: its file is still in the box (before: gone)");
  assert.equal(await H.p.locator(".cd-paste-chip").count(), 1);
  assert.equal(await H.p.inputValue("#cdIn"), "draft for A");
  await shot(H, "file-stays-with-its-chat");
  assert.deepEqual(H.errors, []);
});

run("RR4 Stop: the conversation so far is read from the runner before it is ended and saved with the turn, so the next message meets a Coder that knows what you asked and what it did", async (H) => {
  H.knobs.messages[A] = [{ role: "user", content: "earlier question" }, { role: "assistant", content: "earlier answer" }];
  await H.reload(); await H.open(A);
  await wait(1200);
  await send(H, "refactor the login module"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.step(A, 1); H.R[A].ev.push({ at: Date.now(), type: "bash", id: "openstep", command: "npm run build" }); H.text(A, 1);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Note T-1."));
  // (What the runner's turn hands back once it has stopped: the conversation as far as it got.)
  const sofar = [...H.knobs.messages[A], { role: "user", content: "refactor the login module" }, { role: "assistant", content: "I moved login.js into auth/ and was about to fix the imports." }];
  H.R[A].stopResult = { status: "stopped", messages: sofar };
  await H.p.click("#cdStop, .cd-stop");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial)));
  const end = H.saves.find((s) => s.id === A && !s.partial);
  assert.deepEqual(end.messages, sofar, "saved with the turn (before: the conversation from before the turn)");
  assert.ok(end.events.some((e) => e.type === "note" && e.text === "Stopped."));
  assert.deepEqual(end.events.filter((e) => e.type === "result" && e.id === "openstep").map((e) => [e.code, e.output]), [[-1, "(stopped by the owner while it ran)"]], "the step that was running says it was stopped");
  await H.p.waitForFunction(() => !document.querySelector("#cdStop, .cd-stop"), null, { timeout: 15000 });
  await send(H, "continue"); assert.ok(await until(() => H.R[A].turns.length === 2));
  assert.deepEqual(H.R[A].turns[1].messages, sofar, "and sent with the next message");
  // (After a reload too: it is what Coder's server keeps.)
  assert.deepEqual(H.knobs.messages[A], sofar);
  assert.deepEqual(H.errors, []);
});

run("RR4b Stop with a runner that hands nothing back: the stop is not held up for long, and the conversation stays as it was", async (H) => {
  H.knobs.messages[A] = [{ role: "user", content: "earlier question" }];
  await H.reload(); await H.open(A);
  await wait(1200);
  await send(H, "do something"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  await H.p.waitForFunction(() => document.querySelector("#cdLog").textContent.includes("Note T-1."));
  const t0 = Date.now();
  await H.p.click("#cdStop, .cd-stop");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial), 10000));
  assert.ok(Date.now() - t0 < 8000);
  assert.deepEqual(H.saves.find((s) => s.id === A && !s.partial).messages, [{ role: "user", content: "earlier question" }]);
  assert.deepEqual(H.errors, []);
});

run("RR5 Coder's server does not answer the chat's setup: it is asked three times, then nothing is sent, the reason is said and the text is back in the box; once it answers, the turn goes with your rules and Permissions page", async (H) => {
  H.knobs.setupFail = 99;
  await send(H, "delete the build folder");
  assert.ok(await until(async () => /back in the box/.test(await errbar(H)), 12000));
  assert.equal(H.knobs.setupTries, 3, "asked three times");
  assert.equal(H.R[A].turns.length, 0, "the turn was NOT sent (before: sent with rules {allow: []} and no Permissions page)");
  assert.match(await errbar(H), /Coder’s server is having trouble, so nothing was sent\. Send your message again in a moment\. Your message is back in the box\./);
  assert.equal(await H.p.inputValue("#cdIn"), "delete the build folder");
  assert.equal(await H.p.locator("#cdLog .cd-user", { hasText: "delete the build folder" }).count(), 0);
  await shot(H, "setup-failed-nothing-sent");
  // (One hiccup only: asked again, and the turn goes with what the setup carries.)
  H.knobs.setupFail = 1; H.knobs.setupTries = 0;
  await H.p.press("#cdIn", "Enter");
  assert.ok(await until(() => H.R[A].turns.length === 1));
  assert.equal(H.knobs.setupTries, 2);
  assert.deepEqual(H.R[A].turns[0].rules, { allow: [], deny: ["Bash(rm -rf *)"] });
  assert.deepEqual(H.R[A].turns[0].toolsPage, { bash: "ask" });
  assert.equal(await errbar(H), "");
  assert.deepEqual(H.errors, []);
});

run("RC2p the page: a 3-second save whose answer was lost is sent again marked `again`, and so is the turn's last save that carries its steps", async (H) => {
  let first = true;
  await H.p.route(/\/local-save/, async (route) => {
    const b = JSON.parse(route.request().postData() || "{}");
    // (Stored by the server, but the answer never reaches the page.)
    if (b.partial && first) { first = false; H.saves.push({ id: A, ...b, lostAnswer: true }); return route.abort("connectionreset"); }
    return route.fallback();
  });
  await send(H, "do work"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  assert.ok(await until(() => H.saves.filter((s) => s.id === A && s.partial).length >= 2, 15000));
  const parts = H.saves.filter((s) => s.id === A && s.partial);
  assert.equal(parts[0].again, undefined);
  assert.equal(parts[1].again, true, "the steps sent before go again marked (before: unmarked, so they were stored twice)");
  assert.ok(parts[1].events.some((e) => e.n === "U1"));
  // (A later 3-second save with only new steps is not marked.)
  await wait(3200); H.text(A, 2);
  assert.ok(await until(() => H.saves.filter((s) => s.id === A && s.partial).length >= 3, 15000));
  assert.equal(H.saves.filter((s) => s.id === A && s.partial)[2].again, undefined);
  assert.deepEqual(H.errors, []);
});

run("RD1b while the chats are still on their way the sidebar says it is loading them, never 'No chats yet'", async (H) => {
  await H.p.addInitScript(() => { window.__none = 0; new MutationObserver(() => { if (/No chats yet/.test(document.body ? document.body.textContent : "")) window.__none++; }).observe(document, { childList: true, subtree: true, characterData: true }); });
  await H.p.route(/\/api\/coder\/projects$/, async (route) => { if (route.request().method() === "GET") await wait(1500); return route.fallback(); });
  await H.reload(); await H.p.waitForFunction(() => { const e = document.querySelector(".gf-none"); return e && /^Loading your chats…$/.test(e.textContent.trim()); }, null, { timeout: 15000 });
  await H.p.waitForSelector('.gf-item[data-chat="' + A + '"]', { timeout: 15000 }); assert.equal(await H.p.evaluate(() => window.__none), 0); assert.deepEqual(H.errors, []);
});

run("RD1 the chat list fails at the start: the sidebar says so with Try again (never 'No chats yet'), asks again by itself, and shows the chats once it answers", async (H) => {
  let fail = true, asked = 0;
  await H.p.route(/\/api\/coder\/projects$/, (route) => { if (route.request().method() !== "GET") return route.fallback(); asked++; return fail ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "storage" }) }) : route.fallback(); });
  await H.reload();
  await H.p.waitForSelector("#cdSideListFail", { timeout: 15000 });
  const side = await H.p.evaluate(() => document.querySelector(".gf-none").textContent.replace(/\s+/g, " ").trim());
  assert.equal(side, "Your chats could not be loaded. Try again");
  assert.equal(/No chats yet/.test(await H.p.evaluate(() => document.body.textContent)), false, "not 'No chats yet' (before: it was)");
  await shot(H, "chat-list-failed");
  const before = asked;
  assert.ok(await until(() => asked > before, 6000), "asked again by itself");
  fail = false;
  await H.p.click("#cdSideListRetry");
  await H.p.waitForSelector('.gf-item[data-chat="' + A + '"]', { timeout: 15000 });
  assert.equal(await H.p.locator("#cdSideListFail").count(), 0);
  await H.open(A);
  assert.deepEqual(H.errors, []);
});

run("RD2 a reload in the middle of a turn whose message had a long paste: the message is shown and saved once", async (H) => {
  await H.p.focus("#cdIn");
  await paste(H);
  await H.p.waitForSelector(".cd-paste-chip", { timeout: 10000 });
  await H.p.fill("#cdIn", "look at this log"); await H.p.press("#cdIn", "Enter");
  assert.ok(await until(() => H.R[A].turns.length === 1));
  H.text(A, 1);
  assert.ok(await until(() => H.saves.some((s) => s.id === A && s.partial && s.events.some((e) => e.n === "T1")), 10000));
  assert.ok(H.saved[A].some((e) => e.type === "user" && Array.isArray(e.pastes)), "saved with its paste's length");
  await H.reload(); await H.open(A);
  await wait(1500);
  H.text(A, 2); H.finish(A, "Done reading.");
  assert.ok(await until(() => H.saves.some((s) => s.id === A && !s.partial), 15000));
  assert.equal(H.saved[A].filter((e) => e.type === "user").length, 1, "saved once (before: twice)");
  await H.reload(); await H.open(A);
  assert.equal(await H.p.locator("#cdLog .cd-user").count(), 2, "the chat's own first message and this one, once");
  assert.deepEqual(H.errors, []);
});

run("RD3 a turn's last save refused as too large (413) says so in a line (before: dropped with no word)", async (H) => {
  await H.p.route(/\/local-save/, (route) => { const b = JSON.parse(route.request().postData() || "{}"); return b.partial ? route.fallback() : route.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ error: "too large" }) }); });
  await send(H, "big one"); assert.ok(await until(() => H.R[A].turns.length === 1));
  H.finish(A, "A very large answer.");
  assert.ok(await until(async () => /too large to save/.test(await errbar(H)), 12000));
  assert.equal(await errbar(H), "The last answer in this chat is too large to save. It stays on screen now, but it will be missing after a reload or when the app is closed.");
  assert.equal(await H.p.locator(".cd-unsaved").count(), 0, "not the 'try again' notice: trying again would not help");
  assert.ok((await drawn(H)).includes("A very large answer."));
  assert.deepEqual(H.errors, []);
});
