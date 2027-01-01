// CODER'S BROWSER IN A CLOUD CHAT, WATCHED AND TAKEN OVER (2027-01-01): the machine's and the Worker's side. A real browser on a small site of
// this test's own, behind the real Worker, host door and machine service (fixtures/cloud-rig.mjs), with a stand-in model that is a list of
// answers. The view itself is the page's: cloud-browser-page-0101.test.mjs.
//   CB1-CB7   looking, taking over, working in it, handing back; whose turn hands it back; a sleeping computer
//   CB8-CB14  browser_handoff: a step the owner does, and every way it can be answered
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { hasBrowser, LOGIN_NOTE, CAPTCHA_NOTE } from "../container/gloopy-browser.mjs";
import { refusedText } from "../container/coder-browser-safety.mjs";
import { CODER_HOLD_MS } from "../container/server.mjs";
import * as CH from "../container/coder-chrome.mjs";
import { rig, say, sleep } from "./fixtures/cloud-rig.mjs";

const real = hasBrowser() ? {} : { skip: "no browser here" };
// (CODER_NO_MACHINE_BROWSER: the deploy's test run has a browser for the pages only, and these skip there.)
if (process.env.CODER_TESTS_NEED_BROWSER && process.env.CODER_NO_MACHINE_BROWSER !== "1" && !hasBrowser()) throw new Error("a browser is needed");

// ── A SMALL SITE ──
const at = (css, rest) => "<div style='position:absolute;" + css + "'>" + rest + "</div>";
const SITE = {
  "/one": "<title>One</title><h1>One</h1>",
  "/two": "<title>Two</title><h1>Two</h1>",
  "/form": "<title>Form</title>" + at("left:20px;top:20px", "<input id=name style='width:200px;height:30px' onkeydown=\"if (event.key === 'Enter') document.title = 'sent ' + this.value\">")
    + at("left:20px;top:100px", "<button style='width:200px;height:40px' onclick=\"document.title = 'pressed'\">Press</button>")
    + at("left:20px;top:200px;width:400px;height:40px;background:#eee", "<div id=knob style='position:absolute;left:0;top:0;width:40px;height:40px;background:#06c'></div>")
    + at("left:20px;top:350px", "<a href=/two target=_blank style='display:block;width:200px;height:40px'>Another</a>") + at("left:20px;top:300px", "<input type=file style='width:200px;height:30px' onchange=\"this.files[0].text().then((t) => document.title = 'file ' + this.files[0].name + ' ' + t)\">")
    + "<script>const k = document.getElementById('knob'); let on = null; k.onmousedown = (e) => { on = e.clientX; e.preventDefault(); }; onmousemove = (e) => { if (on !== null) k.style.left = Math.max(0, e.clientX - on) + 'px'; }; onmouseup = () => { if (on !== null) document.title = 'slid ' + parseInt(k.style.left); on = null; };</script>",
};
const srv = http.createServer((q, s) => { const p = q.url.split("?")[0]; s.writeHead(SITE[p] ? 200 : 404, { "content-type": "text/html; charset=utf-8" }); s.end(SITE[p] || "<title>None</title>"); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const base = "http://127.0.0.1:" + srv.address().port, alt = base.replace("127.0.0.1", "localhost");
const clock = Date.now; let skew = 0;
Date.now = () => clock() + skew;
after(() => { Date.now = clock; srv.closeAllConnections(); srv.close(); });

// ── A CHAT WITH ITS BROWSER ──
let n = 0;
const call = (name, args = {}) => say("", [{ id: "k" + ++n, type: "function", function: { name, arguments: JSON.stringify(args) } }]);
const LOAD = call("tool_search", { query: "select:navigate,browser_handoff,read_page,tabs_create_mcp,browser_batch" });
/** `app`: more of the machine's settings. The chat, what its tools answered (`got`), and the steps it is still to do (`steps`). */
async function chat({ app = {} } = {}) {
  const dir = join(mkdtempSync(join(tmpdir(), "cb0101-")), "browser"), r = await rig({ app: { env: { ...process.env, CODER_IMAGE: "full" }, browserRoot: dir, ...app } });
  const c = { r, dir, steps: [], got: [], reqs: [], id: await r.scratch() };
  r.answer = (q) => {
    if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}');
    c.reqs.push(q);
    const l = q.messages.at(-1); if (l && l.role === "tool") c.got.push(String(typeof l.content === "string" ? l.content : JSON.stringify(l.content)));
    const s = c.steps.shift(); return (typeof s === "function" ? s(q) : s) || say("Done.");
  };
  c.look = (q = "", o) => r.json("projects/" + c.id + "/browser" + q, o);
  c.act = (body, o = {}) => r.json("projects/" + c.id + "/browser", { method: "POST", body, ...o });
  c.input = (input) => c.act({ input });
  c.start = async (text, steps, body) => { c.steps.push(...steps); const s = await r.send(c.id, text, { body }); assert.equal(s.status, 200, JSON.stringify(s)); return s; };
  c.turn = async (text, steps, body) => { await c.start(text, steps, body); return r.until(c.id); };
  c.all = () => r.events(c.id);
  /** The newest card shown, once it is. */
  c.card = async (not = "") => { for (let i = 0; i < 400; i++) { const s = await r.state(c.id), e = [...(s.events || []), ...c.all()].filter((x) => x.type === "permission" && x.pid !== not).at(-1); if (e) return e; await sleep(25); } assert.fail("no card came"); };
  c.say = (pid, choice, comment) => r.json("projects/" + c.id + "/answer", { method: "POST", body: { pid, choice, ...(comment ? { comment } : {}) } });
  c.title = async (want, lane = 0) => { let s; for (let i = 0; i < 60; i++) { s = await c.look(lane ? "?lane=" + lane : ""); if (s.title === want) return s; await sleep(50); } assert.fail("the page is “" + s.title + "”, not “" + want + "”"); };
  c.end = () => { skew = 0; r.stop(); spawnSync("pkill", ["-9", "-f", dir]); };
  return c;
}
const withChat = async (o, f) => { const c = await chat(o); try { await f(c); } finally { c.end(); } };
/** The last step of a name on the page's list, with its result. */
const rowOf = (c, name) => { const b = c.all().filter((e) => e.type === "bash" && e.chrome === name).at(-1); return { ...b, result: c.all().find((e) => e.type === "result" && e.id === (b && b.id)) }; };

test("CB1 a look: nothing before Coder opens its browser; then its page, the tab it works in and its tabs; a page that did not change is not sent again; one that waits; a stream", real, () => withChat({}, async (c) => {
  await c.turn("hello", [say("Hi.")]);
  assert.deepEqual(await c.look(), { status: 200, ok: true, closed: true, control: false }, "a look opens nothing");
  await c.turn("open it", [LOAD, call("navigate", { url: base + "/one" }), say("Open.")]);
  const a = await c.look();
  assert.deepEqual([a.url, a.title, a.used, a.control, a.working, a.w > 0 && a.h > 0], [base + "/one", "One", 0, false, false, true]);
  assert.ok(a.shot.length > 1000 && /^[a-f0-9]+$/.test(a.hash));
  assert.deepEqual(a.pages, [{ lane: 0, id: 1, title: "One", url: base + "/one", on: true }]);
  const b = await c.look("?since=" + a.hash); assert.equal(b.shot, undefined); assert.equal(b.same, true);
  // Its second tab: looked at while Coder works in the other, and said to be the one in use.
  await c.turn("a second tab", [LOAD, call("tabs_create_mcp"), call("navigate", { url: base + "/two", tabId: 2 }), say("Open.")]);
  const two = await c.look("?lane=1"); assert.deepEqual([two.title, two.used], ["Two", 1]);
  const one = await c.look(); assert.deepEqual([one.title, one.used], ["One", 1]);
  assert.deepEqual(one.pages.map((p) => [p.lane, p.title]), [[0, "One"], [1, "Two"]]);
  const none = await c.look("?lane=3"); assert.deepEqual([none.off, none.shot], [true, undefined], "a tab that is not open opens nothing"); assert.equal(none.pages.length, 2);
  // One that waits, and a stream: answered when the page changes.
  await c.act({ take: true });
  const from = Date.now(), waits = c.look("?wait=8000&since=" + (await c.look()).hash); await sleep(300); await c.input({ kind: "open", url: base + "/form" });
  const w = await waits; assert.ok(Date.now() - from < 7000, "it came with the change"); assert.ok(w.hash);
  const stop = new AbortController(), s = await c.r.go("projects/" + c.id + "/browser?stream=1"); assert.match(s.headers.get("content-type"), /^text\/event-stream/);
  const reader = s.body.getReader(); let text = ""; while (!/\n\n/.test(text)) text += new TextDecoder().decode((await reader.read()).value);
  const first = JSON.parse(text.slice(text.indexOf("{"), text.indexOf("\n\n"))); await reader.cancel(); stop.abort();
  assert.deepEqual([first.title, first.control, first.working], ["Form", true, false]); assert.ok(first.shot.length > 1000);
}));

test("CB2 taken over while closed: it starts; a click, typing, a key, a drag, a file; Coder's steps are refused until it is handed back, then told once", real, () => withChat({}, async (c) => {
  await c.turn("hello", [say("Hi.")]);
  assert.deepEqual(await c.input({ kind: "click", x: 1, y: 1 }), { status: 409, ok: false, error: "Take control first." });
  const t = await c.act({ take: true }); assert.deepEqual([t.ok, t.control, t.working], [true, true, false]); assert.ok(t.shot, "its first picture at once");
  assert.equal((await c.input({ kind: "open", url: base + "/form" })).title, "Form");
  await c.input({ kind: "click", x: 120, y: 120 }); await c.title("pressed");
  await c.input({ kind: "click", x: 100, y: 35 }); await c.input({ kind: "type", text: "ana" }); await c.input({ kind: "key", key: "Enter" }); await c.title("sent ana");
  await c.input({ kind: "drag", x: 40, y: 220, x2: 190, y2: 222 }); await c.title("slid 150");
  await c.input({ kind: "click", x: 60, y: 315 }); let f; for (let i = 0; i < 40 && !(f && f.chooser); i++) { f = await c.look(); await sleep(50); }
  assert.ok(f.chooser, "the page asks for a file"); await c.input({ kind: "file", name: "note.txt", data: Buffer.from("hello").toString("base64") }); await c.title("file note.txt hello");
  const wrong = await c.input({ kind: "drag", x: 1, y: 1, x2: 9000, y2: 1 }); assert.match(wrong.error, /inside the page/);
  // Coder's turn meanwhile: its step is refused, the turn goes on, and the browser stays the person's. (The message itself would hand it back: taken again at once.)
  await c.start("go on", [LOAD, async () => { assert.equal((await c.act({ take: true })).control, true); return call("navigate", { url: base + "/two" }); }, say("It is yours.")]);
  await c.r.until(c.id); assert.ok(c.got.includes(CH.TAKEN_NOTE), c.got.at(-1)); assert.equal((await c.look()).title, "file note.txt hello");
  assert.deepEqual(await c.act({ take: false }), { status: 200, ok: true, control: false, had: true }); assert.equal((await c.act({ take: false })).had, false);
  assert.equal((await c.input({ kind: "click", x: 1, y: 1 })).status, 409);
  const was = c.got.length; await c.turn("now you", [LOAD, call("read_page"), call("read_page"), say("Read.")]);
  assert.deepEqual(c.got.slice(was).map((x) => x.includes(CH.HANDED_BACK_NOTE)), [false, true, false], "told once");
}));

test("CB3 taken over on the page a step was handed over on: as it is, opened again when it has gone; in another tab; a page the site opened by itself, closed", real, () => withChat({}, async (c) => {
  await c.turn("hello", [say("Hi.")]);
  assert.equal((await c.act({ take: true, url: base + "/one" })).title, "One", "closed: opened on it");
  await c.input({ kind: "open", url: base + "/two" }); await c.act({ take: false });
  assert.equal((await c.act({ take: true, url: base + "/one" })).title, "Two", "the same site: left as it is now");
  await c.input({ kind: "open", url: alt + "/two" }); assert.equal((await c.act({ take: true, url: base + "/one" })).title, "One", "another site now: opened again");
  const t2 = await c.act({ take: true, lane: 1, url: base + "/two" }); assert.equal(t2.title, "Two"); assert.deepEqual(t2.pages.map((p) => p.title), ["One", "Two"]);
  await c.input({ kind: "open", url: base + "/form", lane: 1 }); await c.input({ kind: "click", x: 120, y: 120, lane: 1 }); await c.title("pressed", 1); assert.equal((await c.look()).title, "One", "the other tab is not touched");
  // A page the site opened by itself, in that tab: shown, gone back from, closed. Each of Coder's own tabs keeps its last page.
  await c.input({ kind: "click", x: 120, y: 370, lane: 1 }); await c.title("Two", 1);
  const mine = (await c.look("?lane=1")).pages.filter((p) => p.lane === 1); assert.deepEqual(mine.map((p) => [p.title, !!p.on]), [["pressed", false], ["Two", true]]);
  assert.equal((await c.input({ kind: "tab", id: mine[0].id, lane: 1 })).title, "pressed");
  const left = await c.input({ kind: "closetab", id: mine[1].id, lane: 1 }); assert.deepEqual(left.pages.map((p) => p.title), ["One", "pressed"]);
  assert.match((await c.input({ kind: "closetab", id: mine[0].id, lane: 1 })).error, /last tab stays open/); assert.match((await c.input({ kind: "tab", id: mine[1].id, lane: 1 })).error, /that tab is closed/);
  assert.match((await c.input({ kind: "click", x: 5, y: 5, lane: 3 })).error, /that tab is closed/, "one that was never opened is not opened by a click");
}));

test("CB4 control nobody looks at the browser with is over after a while; a look keeps it", real, () => withChat({}, async (c) => {
  await c.turn("hello", [say("Hi.")]); await c.act({ take: true });
  skew += CODER_HOLD_MS - 60_000; assert.equal((await c.look()).control, true); skew += CODER_HOLD_MS - 60_000; assert.equal((await c.look()).control, true, "the last look was a moment ago");
  skew += CODER_HOLD_MS + 1000; assert.equal((await c.input({ kind: "back" })).status, 409); assert.equal((await c.look()).control, false);
  await c.turn("go on", [LOAD, call("navigate", { url: base + "/one" }), say("Open.")]); assert.ok(c.got.at(-1).startsWith(CH.HANDED_BACK_NOTE), c.got.at(-1).slice(0, 200));
}));

test("CB5 a message of the person's hands it back; a scheduled prompt, an alert's run, a page's comment and a job from GitHub do not", real, () => withChat({}, async (c) => {
  await c.turn("hello", [say("Hi.")]);
  for (const [text, body] of [["(Scheduled task c1, every day at 9:00.)\n\nLook at the site", {}], ["(Self-paced /loop wake-up: looking again)\n\nLook at the site", {}], ["(Cloud scheduled task “Daily”, every day at 9:00: a run in this chat.)\n\nLook at the site", {}], ["Look at the site", { alert: { id: "r1", name: "Watch", on: false, words: "", asked: "x" } }], ["Look at the site", { fromGithub: true }]]) {
    assert.equal((await c.act({ take: true })).control, true);
    await c.turn(text, [say("Looked.")], body); assert.equal((await c.look()).control, true, text.slice(0, 40) + JSON.stringify(body));
  }
  await c.turn("go on", [say("Going on.")]); assert.equal((await c.look()).control, false);
}));

test("CB6 another person's chat is refused; a sleeping computer is not woken by a look nor by handing back, and is by Take control", real, () => withChat({}, async (c) => {
  await c.turn("open it", [LOAD, call("navigate", { url: base + "/one" }), say("Open.")]);
  for (const o of [{ user: "u2" }, { user: "u3" }]) { const l = await c.look("", o), t = await c.act({ take: true }, o); assert.ok(l.status >= 403 && t.status >= 403, l.status + " " + t.status); assert.equal(l.shot, undefined); }
  assert.equal((await c.look()).control, false);
  await c.r.sleepAll(); const log = c.r.driverLog.length;
  assert.deepEqual(await c.look(), { status: 200, ok: true, asleep: true }); assert.deepEqual(await c.look("?stream=1"), { status: 200, ok: true, asleep: true });
  assert.deepEqual(await c.act({ take: false }), { status: 200, ok: true, control: false, asleep: true }); assert.equal((await c.input({ kind: "back" })).status, 409);
  assert.equal(c.r.driverLog.length, log, "nothing started");
  const t = await c.act({ take: true }); assert.equal(t.control, true, JSON.stringify(t).slice(0, 300)); assert.match(c.r.driverLog.slice(log).join(), /start u1 coder/);
}));

// ── A STEP HANDED TO THE OWNER ──
const HAND = (more = {}) => call("browser_handoff", { task: "Sign in to your account", reason: "The orders are behind it.", ...more });

test("CB7 handed over: the card says what, why and where; done and handed back, the turn goes on at the page as it is now, without telling twice", real, () => withChat({}, async (c) => {
  await c.start("get my orders", [LOAD, call("navigate", { url: base + "/one" }), HAND(), call("read_page"), say("There they are.")]);
  const k = await c.card();
  assert.deepEqual([k.tool, k.task, k.reason, k.site, k.url, k.tab, k.what], ["browser_handoff", "Sign in to your account", "The orders are behind it.", "127.0.0.1", base + "/one", 1, "Do this step for me? Sign in to your account"]);
  assert.equal((await c.act({ take: true, url: k.url })).control, true); await c.input({ kind: "open", url: base + "/two" });
  assert.equal((await c.say(k.pid, "yes")).status, 200); await c.r.until(c.id);
  assert.equal(c.got.at(-2), "The owner says it is done and handed the browser back. Tab 1 is on 127.0.0.1 now. Look at the page before you go on.");
  assert.match(c.got.at(-1), /Page: Two/); assert.ok(!c.got.at(-1).includes(CH.HANDED_BACK_NOTE), "it was just told");
  assert.equal((await c.look()).control, false); assert.equal(rowOf(c, "browser_handoff").result.code, 0); assert.equal(c.all().at(-1).type === "tokens" || c.all().some((e) => e.type === "done" && e.text === "There they are."), true);
}));

test("CB8 “Not now”, and the person's own words instead: both give the browser back and neither ends the turn", real, () => withChat({}, async (c) => {
  await c.start("get my orders", [LOAD, call("navigate", { url: base + "/one" }), HAND(), call("read_page"), say("Left for you.")]);
  const k = await c.card(); await c.act({ take: true }); await c.say(k.pid, "no"); await c.r.until(c.id);
  assert.equal(c.got.at(-2), CH.HANDOFF_NOT_NOW); assert.match(c.got.at(-1), /Page: One/, "and its next step works"); assert.ok(c.all().some((e) => e.type === "done" && e.text === "Left for you."));
  assert.deepEqual([rowOf(c, "browser_handoff").result.output, rowOf(c, "browser_handoff").result.ran], ["Not run: you said no.", false]);
  await c.start("again", [LOAD, HAND(), call("read_page"), say("As you said.")]);
  const k2 = await c.card(k.pid); await c.act({ take: true }); await c.say(k2.pid, "no", "use the other account"); await c.r.until(c.id);
  assert.match(c.got.at(-2), /own words instead of handing the browser back: use the other account\nDo what they say/); assert.match(c.got.at(-1), /Page: One/); assert.equal((await c.look()).control, false);
}));

test("CB9 a card answered after its job paused: done, and “Not now”; the same call is answered, never asked again", real, () => withChat({ app: { parkMs: 400 } }, async (c) => {
  for (const [choice, want] of [["yes", /^The owner says it is done and handed the browser back\. Tab 1 is on 127\.0\.0\.1 now/], ["no", CH.HANDOFF_NOT_NOW]]) {
    const cards = () => c.all().filter((e) => e.type === "permission").length, had = cards();
    await c.start("get my orders", [LOAD, call("navigate", { url: base + "/one" }), HAND(), call("read_page"), say("Went on: " + choice)]);
    for (let i = 0; i < 400 && !(c.r.meta(c.id).status === "waiting" || c.r.meta(c.id).parked); i++) { await c.r.state(c.id); await sleep(25); }
    const k = await c.card(); assert.notEqual(c.r.meta(c.id).status, "running", "its job paused");
    assert.equal((await c.act({ take: true, url: k.url })).control, true, "taken while nothing runs"); assert.equal((await c.look()).working, false);
    const s = await c.say(k.pid, choice); assert.equal(s.status, 200, JSON.stringify(s)); await c.r.until(c.id);
    if (want instanceof RegExp) assert.match(c.got.at(-2), want); else assert.equal(c.got.at(-2), want);
    assert.match(c.got.at(-1), /Page: One/); assert.equal((await c.look()).control, false); assert.ok(c.all().some((e) => e.type === "done" && e.text === "Went on: " + choice)); assert.equal(cards(), had + 1);
  }
}));

test("CB10 Stop while it waits ends the turn, and the browser stays the person's until they give it back", real, () => withChat({}, async (c) => {
  await c.start("get my orders", [LOAD, call("navigate", { url: base + "/one" }), HAND(), call("read_page")]);
  await c.card(); await c.act({ take: true });
  assert.equal((await c.r.json("projects/" + c.id + "/stop", { method: "POST", body: {} })).status, 200); await c.r.until(c.id);
  assert.equal(c.steps.length, 1, "nothing after it ran"); assert.equal((await c.look()).control, true); assert.equal((await c.act({ take: false })).had, true); c.steps.length = 0;
}));

test("CB11 nobody there, no page open, no task said: no card, each in its own words, and the turn goes on", real, () => withChat({}, async (c) => {
  await c.turn("do it", [LOAD, HAND(), HAND({ task: "  " }), HAND({ tabId: 3 }), say("No page.")]);
  assert.deepEqual(c.got.slice(-3), ["error: " + CH.HANDOFF_NO_PAGE, "error: give task: what the owner should do in your browser, in a few words", "error: " + CH.HANDOFF_NO_PAGE]);
  await c.turn("(Scheduled task c1, every day at 9:00.)\n\nGet my orders", [LOAD, call("navigate", { url: base + "/one" }), HAND(), call("read_page"), say("Left for the owner.")]);
  assert.equal(c.got.at(-2), CH.HANDOFF_NOBODY); assert.match(c.got.at(-1), /Page: One/); assert.equal(c.all().filter((e) => e.type === "permission").length, 0);
}));

test("CB12 the card's address never carries what a sign-in puts in one", real, () => withChat({}, async (c) => {
  for (const [i, [url, want]] of [[base + "/one?access_token=abcdefghijklmnop1234567890&x=1#id_token=zzzzzzzzzzzzzzzzzzzz", base + "/one"], [base + "/one?page=2", base + "/one?page=2"]].entries()) {
    await c.start("get my orders", [LOAD, call("navigate", { url }), HAND(), say("Done.")]);
    const k = await c.card(i ? c.last : ""); c.last = k.pid; assert.equal(k.url, want); assert.ok(!/abcdefghij|zzzzzz/.test(JSON.stringify(k))); await c.say(k.pid, "no"); await c.r.until(c.id);
  }
}));

test("CB13 offered in a cloud chat of Coder's only: not to a helper or a job from GitHub, not in a local chat, not as a step of a batch", real, () => withChat({}, async (c) => {
  const { LOCAL_BROWSER_OFF, localTools, CODER_TOOLS, NOT_FROM_GITHUB } = await import("../container/coder-agent.mjs");
  assert.ok(LOCAL_BROWSER_OFF.includes("browser_handoff") && !localTools(CODER_TOOLS).some((t) => t.function.name === "browser_handoff")); assert.ok(NOT_FROM_GITHUB.includes("browser_handoff"));
  const names = (q) => (q.tools || []).map((t) => t.function && t.function.name), isHelper = (q) => q.messages.some((m) => m.role === "user" && /Say hi\./.test(JSON.stringify(m.content)));
  let helper = null; const main = c.r.answer;
  c.r.answer = (q) => { if (!(q.tools || []).length || !isHelper(q)) return main(q); helper ||= q; return say("Helped."); };
  await c.turn("use a helper", [LOAD, (q) => { assert.ok(names(q).includes("browser_handoff"), "the chat itself has it"); return call("agent", { description: "a helper", prompt: "Say hi.", run_in_background: false }); }, call("navigate", { url: base + "/one" }), call("browser_batch", { actions: [{ tool: "browser_handoff", input: { task: "Sign in" } }] }), say("Done.")]);
  assert.ok(helper, "the helper ran"); assert.deepEqual(names(helper).filter((x) => x === "browser_handoff" || x === "navigate"), []); assert.ok(!/browser_handoff/.test(JSON.stringify(helper.messages)), "nor named to it");
  assert.match(c.got.at(-1), /^error: step 1: tool is one of (?!.*browser_handoff)/); assert.equal(c.all().filter((e) => e.type === "permission").length, 0);
}));

test("CB14 handOver itself: nobody answering is not a no, and a no that is not the person's does not take the browser from them", async () => {
  const go = async (a, more = {}) => { const out = [], ev = []; let given = 0; const hub = { act: async () => ({}), running: async () => true, describe: async () => ({ url: "https://shop.example/account", title: "x" }) };
    const o = await CH.chromeTool("browser_handoff", { args: { task: "Sign in" }, id: "h", deps: { chrome: hub, chromeGiven: () => { given++; } }, emit: (e) => ev.push(e), reply: (t) => out.push(t), canAsk: () => true, askOwner: async () => a, answerOutcome: (x) => (x.choice === "stop" ? "stop" : x.choice === "none" ? "no" : x.choice === "no" ? (x.comment ? "said" : "no") : "go"), saidReply: (x) => "told: " + x.comment, ...more }); return { o, said: out[0], given, row: ev.filter((e) => e.type === "result").at(-1) }; };
  for (const a of [null, { choice: "none" }]) { const x = await go(a); assert.deepEqual([x.o, x.said, x.given, x.row.output, x.row.ran], ["", CH.HANDOFF_NOBODY, 0, "Not run: nobody answered.", false]); }
  const unseen = await go({ choice: "no", comment: "the turn had ended", unseen: true }); assert.deepEqual([unseen.said, unseen.given], ["told: the turn had ended", 0]);
  assert.deepEqual([(await go({ choice: "no" })).given, (await go({ choice: "yes" })).given, (await go({ choice: "no", comment: "later" })).given], [1, 1, 1]);
  const stop = await go({ choice: "stop" }); assert.deepEqual([stop.o, stop.said, stop.given], ["stop", undefined, 0]);
  const away = await go({ choice: "yes" }, { unattended: true }); assert.equal(away.said, CH.HANDOFF_NOBODY);
});

test("CB15 what Coder is told at a sign-in, a CAPTCHA and a step it may not do names what there is", () => {
  for (const t of [LOGIN_NOTE, CAPTCHA_NOTE]) { assert.match(t, /call browser_handoff/); assert.doesNotMatch(t, /Take over|window/); }
  assert.match(refusedText({ kind: "purchase", what: "Click \"Buy\"" }), /themselves in the browser beside this chat\.$/);
});
