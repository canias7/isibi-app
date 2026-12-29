// A MATE'S COMPUTER (2026-12-26): the laptop in its chat's bar, on and off; the panel beside the chat, alone and with the voice; on a phone the
// window, the pill and what _ and ✕ do; taking control and handing it back, after which a job that was stopped goes on. In a real
// browser with a made-up site, and the Worker's part with a made-up machine: no network, no model, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
import { voice } from "./fixtures/fake-voice.mjs";
import { handleCoder, GLOOPY_ID } from "../src/coder-routes.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
test.after(async () => { if (browser) await browser.close(); });
const IN = "gloopy-chat-inbox0000001", PIC = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCABkAKADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDJooorpOcKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//9k=";
const STEP = { type: "bash", id: "s1", tool: "browser", verb: "Open", command: "https://www.shop.example/cart" };
/** `work`: its turn is running and used the browser. g.look: how many looks at its screen; g.sent: what was posted to it. */
async function open(o = {}) {
  browser = browser || await require(pw).chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const phone = o.phone, g = gloopys({ pic: PIC }), x = await oneSite(browser, { dark: false, gloopy: {}, ...(phone ? { on: false, web: true, width: 390, height: 844, touch: true } : { width: 1440, height: 900 }) }), { p } = x; p.setDefaultTimeout(15_000);
  const c = g.chats.find((y) => y.id === IN), ev = (e) => g.events[IN].push({ at: Date.now(), ...e }); g.events[IN] = []; ev({ type: "user", text: "Find me shoes" }); ev({ type: "text", text: "Two pairs fit." });
  Object.assign(g, { looks: 0, sent: [], stops: 0, control: false, said: [] });
  const work = () => { ev({ type: "user", text: "Buy the red ones" }); ev(STEP); c.status = "running"; c.turn++; };
  await voice(p, g, { look: 150 }); const theirs = g.answer;
  g.answer = (m, path, b) => {
    const [, root, id, act] = path.split("/"), say = (body, status = 200) => ({ body, status }); if (root !== "projects" || id !== IN) return theirs(m, path, b);
    if (!act && m === "GET") return say({ project: c, events: g.events[IN], queue: [], running: c.status === "running" });
    if (act === "state") return say({ ok: true, events: g.events[IN], next: 0, running: c.status === "running", project: c });
    if (act === "stop") { g.stops++; c.status = "idle"; ev({ type: "stopped" }); return say({ ok: true, project: c }); }
    if (act === "message") { g.said.push(b); ev({ type: "user", text: b.text, ...(b.card ? { card: true } : {}) }); c.status = "running"; c.turn++; return say({ ok: true, project: c }); }
    if (act !== "screen") return theirs(m, path, b);
    if (m === "GET") { g.looks++; return say({ ok: true, shot: PIC, view: "screen", hash: "h" + g.looks, control: g.control, working: c.status === "running" }); }
    g.sent.push(b); if ("take" in b) { g.control = b.take; if (b.take) g.cut = !!b.stopped; else if (g.cut) { g.cut = false; if (!b.off) return say({ ok: true, control: false, said: "I’m done with your computer. Go on.", project: c }); } } return say({ ok: true, shot: PIC, view: "screen", hash: "c", control: g.control });
  };
  await g.route(p);
  if (o.work) work();
  await p.evaluate(() => window.GloopyView.attention());
  if (phone) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector('[data-gl="' + IN + '"]', { state: "attached" }); await p.evaluate((i) => document.querySelector('[data-gl="' + i + '"]').click(), IN); await p.waitForFunction(() => /Two pairs fit/.test(document.querySelector("#gfGloopyApp .cd-log")?.innerText || ""));
  const until = async (f, what) => { for (let i = 0; i < 160; i++) { if (await f()) return; await p.waitForTimeout(50); } assert.fail(what); };
  const pc = () => p.$eval("#cdPc", (e) => ({ on: e.classList.contains("is-on"), label: e.getAttribute("aria-label"), tip: e.dataset.tip, pressed: e.getAttribute("aria-pressed"), bg: getComputedStyle(e).backgroundColor, cross: !!e.querySelector(".gls-cross") }));
  return { ...x, g, c, ev, work, until, pc, box: (s) => p.locator(s).first().boundingBox(), end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}

test("MC1 on a computer the laptop says whether this Mate uses its computer; it opens and hides the panel, which stops nothing; the chat keeps its room with the voice, the computer, or both", { skip }, async () => {
  const { p, g, c, work, pc, until, box, end } = await open();
  let b = await pc(); assert.deepEqual([b.on, b.cross, b.label, b.tip, b.pressed], [false, true, "Inbox’s computer: off", "Inbox’s computer: off", "false"]);
  await p.click("#cdPc"); await p.waitForSelector("#cdScr img"); assert.equal((await pc()).pressed, "true");
  assert.match(await p.innerText("#cdScr"), /Inbox’s computer\s+Live/); assert.equal(await p.locator("#cdScr #cdWebClose").count(), 0, "no ✕ in the panel"); assert.equal(await p.innerText("#cdWebTake"), "Take control");
  const scr = await box("#cdScr"), chat = await box("#gfGloopyApp .cd-compose"); assert.equal(scr.width, 420); const pic = await box("#cdWebScreen"); assert.ok(Math.abs(pic.width / pic.height - 1.6) < .03, "the whole screen's shape");
  await p.click("#gfGloopyApp #cdVoiceMode"); await p.waitForFunction(() => document.querySelector(".mv.is-row .mv-st")?.textContent === "Listening");
  const up = await box("#cdScr"), v = await box(".mv"); assert.deepEqual([v.width, v.x, (await box("#gfGloopyApp .cd-compose")).width], [420, scr.x, chat.width]); assert.ok(up.height < scr.height && v.y >= up.y + up.height && Math.abs(v.y + v.height - scr.y - scr.height) < 2, "the voice fills the rest");
  assert.equal(await p.locator("#gfGloopyApp :is(#cdMic, #cdVoiceMode):visible").count(), 0); assert.equal(await p.locator("#gfGloopyApp .cd-main-send").isVisible(), true);
  await p.click("#cdPc"); await p.waitForSelector("#cdScr", { state: "detached" }); await p.waitForSelector(".mv:not(.is-row)"); assert.deepEqual([(await box(".mv")).width, (await box("#gfGloopyApp .cd-compose")).width], [420, chat.width]);
  await p.click("#cdPc"); await p.waitForSelector(".mv.is-row"); await p.click('[data-mv="end"]'); await p.waitForSelector(".mv", { state: "detached" }); assert.equal(await p.locator("#cdScr").count(), 1, "✕ on the voice ends only the talk"); await p.waitForSelector("#gfGloopyApp #cdVoiceMode");
  await p.click("#cdScrFull"); await p.waitForSelector("#cdScr.is-full"); await p.click("#cdScrFull"); await p.waitForSelector("#cdScr:not(.is-full)");
  await end();
  // (At work with the browser: black, and hiding the panel stops nothing.)
  const w = await open({ work: true }); await w.until(async () => (await w.pc()).on, "on"); b = await w.pc(); assert.deepEqual([b.cross, b.label], [false, "Inbox’s computer: on"]); assert.match(b.bg, /rgb\((\d|[12]\d|30), /);
  await w.p.click("#cdPc"); await w.p.waitForSelector("#cdScr img"); await w.p.click("#cdPc"); await w.p.waitForSelector("#cdScr", { state: "detached" }); await w.p.waitForTimeout(300); assert.deepEqual([w.g.stops, w.c.status], [0, "running"]);
  w.c.status = "idle"; await w.until(async () => !(await w.pc()).on, "off once its turn is over"); await w.end();
});

test("MC1b taking over or opening the computer closes the small page window that lay over it", { skip }, async () => {
  const { p, ev, end } = await open({ work: true }), page = async (id, l) => { ev({ type: "page", id, artifact: true, version: 1, title: "Snack list", pageLink: "https://gofarther.test/page/" + l.repeat(22) }); await p.waitForSelector("#cdPageWin"); };
  await page("pabcdefghij", "a"); await p.click("#cdPc"); await p.waitForSelector("#cdScr img"); assert.equal(await p.locator("#cdPageWin").count(), 0, "opened");
  await page("pabcdefghik", "b"); assert.equal(await p.locator("#cdScr").count(), 1); await p.evaluate(() => document.querySelector("#cdWebTake").click()); await p.waitForSelector("#cdWebGive"); assert.equal(await p.locator("#cdPageWin").count(), 0, "taken over");
  await p.click("#cdWebGive"); await p.waitForSelector("#cdWebTake"); await end();
});
test("MC2 on a phone: the pill while it works, a look every few seconds; the window under the bar; _ hides it and the Mate goes on; ✕ stops this Mate and the pill stays away; its next job shows it again", { skip }, async () => {
  const { p, g, c, work, pc, until, box, end } = await open({ phone: true, work: true });
  await p.waitForSelector("#cdMini"); assert.match(await p.innerText("#cdMini"), /Inbox’s computer\s+Live/); assert.equal((await pc()).on, true); assert.equal(await p.locator("#cdPhMore").count(), 0);
  const n = g.looks; await p.waitForTimeout(2600); assert.ok(g.looks - n <= 2, "single looks: " + (g.looks - n));
  await p.click("#cdMini"); await p.waitForSelector(".ph-win img"); assert.equal(await p.locator("#cdMini").count(), 0); assert.match(await p.innerText(".ph-win-top"), /Inbox’s computer\s+Live/); assert.equal(await p.innerText(".ph-win-a"), "shop.example"); assert.equal(await p.innerText(".ph-win-bar #cdWebTake"), "Take control");
  const win = await box(".ph-win"), head = await box("#gfGloopyApp .gls-head"); assert.ok(win.y >= head.y + head.height && win.x === 16 && win.width === 358, JSON.stringify(win)); assert.equal(await p.locator("#gfGloopyApp .cd-compose").isVisible(), true); assert.equal(await p.evaluate(() => { const r = document.querySelector("#gfGloopyApp #cdIn").getBoundingClientRect(); return !!document.elementFromPoint(r.left + 20, r.top + 8).closest(".cd-compose"); }), true, "the box can be typed in");
  await p.click("#cdPcMin"); await p.waitForSelector("#cdMini"); assert.deepEqual([g.stops, c.status], [0, "running"]);
  await p.click("#cdPc"); await p.waitForSelector(".ph-win"); await p.click("#cdPcOff"); await until(() => g.stops === 1, "stopped"); assert.equal((await pc()).on, false); assert.equal((await pc()).cross, true);
  await p.waitForTimeout(700); assert.equal(await p.locator("#cdMini, .ph-win").count(), 0); assert.ok(!g.sent.some((b) => b.off || "take" in b), "nothing was asked of the machine");
  // (Pressed while off: it says so, takes no look, and wakes by itself with the Mate's next step there.)
  const m = g.looks; await p.click("#cdPc"); await p.waitForSelector(".ph-win"); assert.match(await p.innerText(".ph-win"), /Off[\s\S]*Inbox’s computer is off\. It comes on when Inbox uses it, or when you take control\./); assert.equal(await p.locator("#cdWebTake").isEnabled(), true); await p.waitForTimeout(800); assert.equal(g.looks, m, "no look at a computer that is off");
  await p.fill("#gfGloopyApp #cdIn", "Try the blue ones"); await p.click("#gfGloopyApp .cd-main-send"); await until(() => g.said.length === 1, "sent"); g.events[IN].push({ ...STEP, id: "s2", at: Date.now() }); await p.waitForSelector(".ph-win .is-on"); assert.equal((await pc()).on, true); await end();
});

test("MC3 Take control stops the job, and Hand it back lets it go on by itself, shown as an answered card; on a phone in the whole screen, then the chat again; with no job stopped nothing starts", { skip }, async () => {
  for (const phone of [false, true]) {
    const { p, g, c, work, pc, until, end } = await open({ phone, work: true });
    if (phone) { await p.waitForSelector("#cdMini"); await p.click("#cdMini"); } else await p.click("#cdPc");
    await p.waitForSelector("#cdWebTake"); await p.click("#cdWebTake"); await p.waitForSelector("#cdWebGive"); assert.equal(g.stops, 1); assert.deepEqual([g.sent[0].take, g.sent[0].stopped], [true, true]); if (phone) assert.equal(await p.locator("#cdScr.ph-scr").count(), 1); else assert.equal((await pc()).on, true, "you have control");
    await p.click("#cdWebGive"); await until(() => g.said.length === 1, "goes on"); assert.equal(g.said[0].text, "I’m done with your computer. Go on."); assert.equal(g.said[0].card, true); assert.equal(c.status, "running"); if (phone) await p.waitForSelector("#cdScr", { state: "detached" });
    // (Idle when taken over: handed back, and nothing starts.)
    c.status = "idle"; await p.waitForSelector("#gfGloopyApp #cdVoiceMode"); if (phone) await p.click("#cdPc"); await p.click("#cdWebTake"); await p.waitForSelector("#cdWebGive"); assert.equal("stopped" in g.sent.at(-1), false); await p.click("#cdWebGive"); await p.waitForTimeout(500); assert.equal(g.said.length, 1); assert.equal(c.status, "idle"); await end();
  }
});

test("MC4 the Worker: a job stopped by taking over goes on when the computer is given back, once, and is told so; put away, or with none stopped, nothing is started", async () => {
  const m = new Map(), bucket = { m, get: async (k) => (m.has(k) ? { etag: "e", text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null), head: async (k) => (m.has(k) ? { etag: "e" } : null), put: async (k, v) => { m.set(k, String(v)); return { etag: "e" }; }, delete: async (k) => { for (const x of [].concat(k)) m.delete(x); }, list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false, delimitedPrefixes: [] }) };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket }, machine = [];
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: "u1", email: "me@x.y" }), awake: async () => true, container: () => ({ fetch: async (req) => { const b = req.method === "POST" ? await req.json() : null, u = new URL(req.url); machine.push([u.pathname, b]); return Response.json(u.pathname === "/gloopy/control" ? { control: b.take, had: !b.take } : { ok: true }); } }) };
  const go = (path, body) => handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps), act = async (b) => (await go("projects/" + GLOOPY_ID + "/screen", b)).json();
  await go("gloopy"); const key = "coder/u1/" + GLOOPY_ID + "/meta.json", meta = () => JSON.parse(m.get(key));
  await act({ take: true }); assert.deepEqual([meta().used, meta().cut], [true, undefined]); let r = await act({ take: false }); assert.equal("said" in r, false); assert.equal(meta().used, true, "told with the next message, as before");
  await act({ take: true, stopped: true }); assert.equal(meta().cut, true); assert.equal("stopped" in machine.at(-1)[1], false, "the machine gets only its own fields");
  r = await act({ take: false }); assert.equal(r.said, "I’m done with your computer. Go on."); assert.deepEqual([meta().cut, meta().used], [false, false]); assert.match(meta().note, /has now given it back\. Look at the screen first/); assert.equal("said" in (await act({ take: false })), false, "once");
  await go("projects/" + GLOOPY_ID + "/message", { text: r.said, card: true }); const turn = machine.filter((x) => x[0] === "/turn").at(-1)[1]; assert.match(JSON.stringify(turn.messages), /has now given it back/); assert.equal(meta().note, "");
  m.set(key, JSON.stringify({ ...meta(), status: "idle" })); await act({ take: true, stopped: true }); r = await act({ take: false, off: true }); assert.equal("said" in r, false); assert.deepEqual([meta().cut, meta().used, meta().note], [false, true, ""]);
});
