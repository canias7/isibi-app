// A NEW CLOUD CHAT'S FIRST MESSAGE (2026-12-26), on the website and on a phone: the message, its pictures and files and the working
// line are on screen in the moment Send is pressed, however long Coder's server and the cloud computer take, and stay in place; a
// failure or Stop gives it back; what is typed meanwhile waits in line; New chat or another chat pressed meanwhile stays, and the
// first one runs. The real page in a real browser; Coder's server is a stand-in here; no AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { oneSite } from "./fixtures/one-site.mjs";
import { createRequire } from "node:module";
let chromium = null; try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
let B = null; test.after(async () => { if (B) await B.close(); });

/** `o.phone`; `x.slow` and `x.bad`: ms and a refusal by step (make, get, files, message); `o.first` off: a server that does not tell the new chat. */
async function run(o, f) {
  B = B || await chromium.launch();
  const s = await oneSite(B, { on: false, web: true, dark: false, width: o.phone ? 390 : 1280, height: o.phone ? 844 : 860, touch: !!o.phone }), { p } = s;
  const x = { ...s, slow: {}, bad: {}, chats: new Map(), asked: [], said: [], cids: new Map() };
  await s.ctx.route(/\/api\/coder\/(projects|plans|github\/branches|settings)([/?]|$)/, async (r) => {
    const q = r.request(), m = q.method(), path = new URL(q.url()).pathname.slice("/api/coder".length); let b = {}; try { b = q.postDataJSON() || {}; } catch { /* a file */ }
    const j = (body, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    if (path === "/settings") return j({ prefs: {} });
    if (path === "/github/branches") return j({ ok: true, base: "main", branches: ["main"] });
    if (path === "/projects" && m === "GET") return j({ ok: true, cloud: true, projects: [{ id: "c1", title: "Fix login page", repo: "sam/my-shop", at: 1, turn: 1, status: "idle" }, ...[...x.chats.values()].filter((c) => c.meta.turn).map((c) => c.meta)] });
    const [, , id, act] = path.split("/"), k = path === "/projects" ? "make" : m === "PUT" ? "files" : act === "message" ? "message" : m === "GET" && !act ? "get" : "";
    x.asked.push([m, path, b]);
    if (k) await sleep(x.slow[k] || 0);
    if (k && x.bad[k]) return j({ error: "The stand-in said no to " + k + "." }, 400);
    if (k === "make") {
      const id = x.cids.get(b.cid) || "chat-new" + (x.chats.size + 1), again = x.cids.has(b.cid); x.cids.set(b.cid, id);
      if (!again) x.chats.set(id, { meta: { id, name: b.repo || "Start from scratch", repo: b.repo || "", scratch: !b.repo, title: "", branch: "", turn: 0, at: Date.now(), status: "idle", mode: b.mode }, events: [], queue: [] });
      const c = x.chats.get(id); return j({ ok: true, project: c.meta, ...(again ? { again: true } : {}), ...(o.first === false || again ? {} : { first: { ok: true, project: c.meta, events: [], queue: [] } }) });
    }
    const c = x.chats.get(id); if (!c) return r.fallback();
    if (k === "files") return j({ ok: true, file: { id: "f1", name: "notes.txt", size: 5 } });
    if (k === "message") {
      x.said.push([id, b]);
      if (c.meta.status === "running") { c.queue.push({ qid: "q" + c.queue.length, text: b.text }); return j({ ok: true, queued: true, queue: c.queue }); }
      c.meta = { ...c.meta, turn: 1, title: b.text.slice(0, 40), status: "running" }; c.events = [{ at: Date.now(), type: "user", text: b.text, ...(b.images && b.images.length ? { images: b.images.length } : {}), ...(b.files ? { files: [{ id: "f1", name: "notes.txt", size: 5 }] } : {}) }];
      return j({ ok: true, project: c.meta });
    }
    if (act === "stop") { c.meta.status = "idle"; return j({ ok: true, project: c.meta }); }
    if (act === "state") return j({ ok: true, project: c.meta, running: c.meta.status === "running", events: c.events, next: c.events.length, queue: c.queue });
    return j({ ok: true, project: c.meta, events: c.events, messages: [], queue: c.queue, rules: { allow: [] } });
  });
  x.newChat = async () => { await p.evaluate(() => { window.CoderView._state.cloudOn = true; document.querySelector("#cdSideNew").click(); }); await p.waitForSelector("#cdNlForm"); await p.waitForFunction(() => window.CoderView._state.cloudOn); };
  x.press = (t) => p.evaluate((t) => {
    const box = document.querySelector("#cdNlIn"); box.focus(); box.value = t; box.dispatchEvent(new Event("input", { bubbles: true })); box.form.requestSubmit(); box.isConnected && box.form && box.form.requestSubmit();
    const log = document.querySelector("#cdLog"), i = document.querySelector("#cdIn"), b = log && log.querySelector(".cd-user .cd-bubble");
    return { bubble: b ? b.textContent : "", pics: log ? log.querySelectorAll(".cd-user img").length : 0, thinking: !!(log && log.querySelector(".cd-thinkline")), box: i ? i.value : null, form: !!document.querySelector("#cdNlForm") };
  }, t);
  x.mine = () => p.$$eval("#cdLog .cd-user:not(.cd-queued) .cd-bubble", (l) => l.map((e) => e.textContent.trim()));
  x.queued = () => p.$$eval("#cdLog .cd-queued .cd-bubble", (l) => l.map((e) => e.textContent.trim()));
  x.watch = () => p.evaluate(() => { const o = window.__f = { n: new Set(), think: 0, nodes: new Set(), tops: new Set(), empty: 0, on: true }; const f = () => { const l = [...document.querySelectorAll("#cdLog .cd-user:not(.cd-queued)")]; o.n.add(l.length); if (l[0]) { o.nodes.add(l[0]); o.tops.add(Math.round(l[0].getBoundingClientRect().top)); } if (!document.querySelector("#cdLog .cd-thinkline, #cdLog .cd-sf-live")) o.think++; if (document.querySelector("#cdLog .cd-empty, #cdLog .cd-loading-chat, #cdNlForm")) o.empty++; if (o.on) requestAnimationFrame(f); }; f(); });
  x.watched = () => p.evaluate(() => { const o = window.__f; o.on = false; return { n: [...o.n], noThink: o.think, nodes: o.nodes.size, tops: [...o.tops], empty: o.empty }; });
  x.until = async (f, what) => { for (let i = 0; i < 400; i++) { if (await f()) return; await sleep(50); } assert.fail("waited in vain: " + what); };
  try { await f(x); assert.deepEqual(s.errors, []); assert.ok(!x.asked.some(([, u]) => u.includes("/projects//"))); } finally { await s.ctx.close(); }
}

for (const phone of [false, true]) test("H21-C1 " + (phone ? "a phone" : "the website") + ": message, picture, file and working line in the same moment, with every answer 3 s late; the chat takes over in place", skip, () => run({ phone, first: !phone }, async (x) => {
  const { p } = x;
  await x.newChat(); Object.assign(x.slow, { make: 3000, get: 3000, files: 3000, message: 3000 });
  await p.setInputFiles("#cdFile", [{ name: "dot.png", mimeType: "image/png", buffer: PNG }, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") }]);
  await p.waitForFunction(() => { const S = window.CoderView._state; return S.pics.length === 1 && S.attach.length === 1 && !S.attach[0].up; });
  assert.deepEqual(await x.press("Make a shop"), { bubble: "Make a shop", pics: 1, thinking: true, box: "", form: false });
  assert.match(await p.innerText("#cdLog"), /notes\.txt/); await x.watch(); await p.fill("#cdIn", "typing on");
  await x.until(() => x.said.length === 1, "the message"); await sleep(3600);
  const w = await x.watched(); assert.deepEqual([w.n, w.noThink, w.nodes, w.empty], [[1], 0, 1, 0]); assert.ok(Math.max(...w.tops) - Math.min(...w.tops) <= 1, "it never moved: " + w.tops);
  assert.equal(await p.inputValue("#cdIn"), "typing on"); const b = x.said[0][1]; assert.equal(b.text, "Make a shop"); assert.equal(b.images.length, 1); assert.deepEqual(b.files, ["f1"]);
  assert.equal(x.asked.filter(([m, u]) => m === "POST" && u === "/projects").length, 1, "Enter twice is one chat");
  // (A server that tells the new chat with its answer is not asked for it again.)
  assert.equal(x.asked.slice(0, x.asked.findIndex(([, u]) => u.endsWith("/message"))).filter(([m, u]) => m === "GET" && /^\/projects\/chat-new1$/.test(u)).length, phone ? 1 : 0);
}));

test("H21-C2 refused, its message or its picture not taken, or stopped: all of it is back in the box, and sent again it is the same one chat", skip, () => run({}, async (x) => {
  const { p } = x;
  await x.newChat(); Object.assign(x.slow, { make: 400 }); x.bad.make = true; await x.press("Words one"); await p.fill("#cdIn", "more"); await p.waitForSelector("#cdNlForm");
  assert.equal(await p.inputValue("#cdNlIn"), "Words one\n\nmore"); assert.match(await p.innerText("#gfApp"), /said no to make\. Your message is back in the box/);
  x.bad.make = false; x.slow.make = 1200; await x.press("Words two"); await p.fill("#cdIn", "Behind it"); await p.press("#cdIn", "Enter"); assert.deepEqual(await x.queued(), ["Behind it"]);
  await p.click("#cdStop"); await p.waitForSelector("#cdNlForm"); assert.equal(await p.inputValue("#cdNlIn"), "Words two\n\nBehind it"); await sleep(1500);
  assert.equal(x.said.length, 0); assert.equal(await p.locator("#cdNlForm").count(), 1);
  x.slow.make = 0; x.bad.message = true; await x.press("Words three"); await p.waitForFunction(() => /said no to message/.test(document.querySelector("#gfApp").innerText));
  assert.equal(await p.inputValue("#cdIn"), "Words three"); assert.deepEqual(await x.mine(), []); assert.equal(x.chats.size, 1, "the one made before Stop is used");
  x.bad.message = false; await p.press("#cdIn", "Enter"); await x.until(() => x.said.length === 1, "sent again"); await p.waitForTimeout(300); assert.deepEqual(await x.mine(), ["Words three"]);
}));

test("H21-C3 typed while it starts: shown waiting, one taken back, then sent in their order behind the first; a picture then is refused with a word", skip, () => run({}, async (x) => {
  const { p } = x;
  await x.newChat(); Object.assign(x.slow, { make: 900, message: 500 }); await x.press("First");
  for (const t of ["Second", "Oops", "Third"]) { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); }
  assert.deepEqual(await x.queued(), ["Second", "Oops", "Third"]); await p.locator(".cd-queued", { hasText: "Oops" }).locator(".cd-queued-x").click(); assert.equal(await p.inputValue("#cdIn"), "Oops");
  await p.setInputFiles("#cdFile", [{ name: "dot.png", mimeType: "image/png", buffer: PNG }]); await p.waitForFunction(() => window.CoderView._state.pics.length === 1); await p.press("#cdIn", "Enter");
  assert.match(await p.innerText("#gfApp"), /Coder is still starting: send pictures once it has started\./); assert.equal(await p.inputValue("#cdIn"), "Oops");
  await x.until(() => x.said.length === 3, "all three"); assert.deepEqual(x.said.map((s) => s[1].text), ["First", "Second", "Third"]); await p.waitForTimeout(700);
  assert.deepEqual(await x.mine(), ["First"]); assert.deepEqual(await x.queued(), ["Second", "Third"]); assert.equal(await p.inputValue("#cdIn"), "Oops");
}));

test("H21-C4 New chat and another chat pressed meanwhile stay; both first messages run in chats of their own and show in Recents; a refusal then is in that chat's box", skip, () => run({}, async (x) => {
  const { p } = x;
  await x.newChat(); x.slow.make = 1200; await x.press("Number one"); await p.fill("#cdIn", "half"); await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); assert.equal(await p.inputValue("#cdNlIn"), "");
  await x.press("Number two"); await p.click(".gf-item[data-chat='c1']"); await p.waitForFunction(() => /login page jumps/.test(document.querySelector("#cdLog").textContent));
  await x.until(() => x.said.length === 2, "both"); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => window.CoderView._state.project.id), "c1");
  assert.equal(x.chats.size, 2); for (const [id, b] of x.said) { await p.click(`.gf-item[data-chat="${id}"]`); await p.waitForFunction((t) => document.querySelector("#cdLog").textContent.includes(t), b.text); assert.deepEqual(await x.mine(), [b.text]); assert.equal(await p.inputValue("#cdIn"), b.text === "Number one" ? "half" : ""); }
  await x.newChat(); x.bad.message = true; await x.press("Number three"); await p.click(".gf-item[data-chat='c1']"); await p.waitForSelector('.gf-item[data-chat="chat-new3"]'); await p.waitForTimeout(400); assert.equal(await p.inputValue("#cdIn"), "");
  await p.click('.gf-item[data-chat="chat-new3"]'); await p.waitForFunction(() => document.querySelector("#cdIn") && document.querySelector("#cdIn").value === "Number three"); assert.match(await p.innerText("#gfApp"), /said no to message/);
}));
