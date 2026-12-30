// A MATE'S TOOLS FOR FILES, COMMANDS, THE WEB, KEYS, THE VAULT AND NOTES TO THE PHONE, TRIED AT THEIR LIMITS (2026-12-28): what was found is
// kept right here. The first part is what comes back to the Mate and the steps it leaves; the second is the real page. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
import { pw } from "./fixtures/mate-sure-page.mjs";
import { turn, call, say } from "./fixtures/mate-cards.mjs";
import { rig } from "./fixtures/mate-rig.mjs";
import { mkdtempSync, writeFileSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { readMonitor, MONITOR_READ } from "../container/server.mjs";
import { ALL_KEYS } from "../container/gloopy-permissions.mjs";
import { mateFetched, aboutToAct, bgEndNotice, stallNotice } from "../container/coder-agent.mjs";
import { editWords } from "../container/mate-cards.mjs";

const ALLOW = Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"])), G = "gloopy-main";
const steps = (t) => t.events.filter((e) => e.type === "bash");
/** One turn of the real Mate in the cloud's own program: `list` is what it does, one answer after another. */
const live = async (list, f, perms = {}) => {
  const r = await rig(); let i = 0;
  try {
    await r.go("gloopy"); await r.json("projects/" + G + "/permissions", { method: "POST", body: { set: { t_write: "allow", t_edit: "allow", ...perms } } });
    r.answer = async (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); const s = list[Math.min(i++, list.length - 1)]; return typeof s === "string" ? say(s) : say("", s); };
    const q = await r.send(G, "go"); assert.equal(q.status, 200, q.error); await r.until(G);
    await f({ r, events: r.events(G), told: r.seen.filter((x) => (x.tools || []).length).at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content)) });
  } finally { r.stop(); }
};

test("FA1 a page a Mate could not get: a step that failed, and advice it can follow (its browser, a connected app; no `gh`, no network settings)", () => {
  const http = mateFetched({ out: "The server returned HTTP 404 Not Found.\n\nIf this URL requires authentication, use an authenticated tool (e.g. `gh` for GitHub) instead of web_fetch." });
  assert.equal(http.code, 1); assert.match(http.out, /^The server returned HTTP 404[\s\S]*open it with your browser, or use a connected app's tool\.$/); assert.doesNotMatch(http.out, /gh\b/);
  const none = mateFetched({ code: 1, out: "error: Failed to establish tunnel to nosuch.example:443 via proxy: HTTP/1.1 502 Bad Gateway" });
  assert.equal(none.code, 1); assert.match(none.out, /^error: No website answers at nosuch\.example: the address may be mistyped/);
  const ok = { code: 0, out: "# Hours\nOpen at 9" }; assert.deepEqual(mateFetched(ok), ok);
});

test("FA2 what is said about something running in the background: its description, in everyday words, with no exit code; the Mate's own copy keeps them", () => {
  const of = (o) => bgEndNotice({ id: "3", desc: "Counting", command: "sleep 9", log: "/tmp/x.log", ...o });
  assert.match(of({ code: 0 }).plain, /^“Counting” finished$/); const bad = of({ code: 2 }); assert.match(bad.plain, /^“Counting” /); assert.doesNotMatch(bad.plain, /exit|code|2/); assert.match(bad.said, /exit code 2/);
  assert.match(of({ why: "limit" }).plain, /reached its time limit and was stopped$/); assert.match(of({ why: "owner" }).plain, /was stopped$/);
  assert.match(stallNotice({ id: "3", desc: "Counting", tail: "Go on? [y/n]" }).plain, /^“Counting” looks stuck/);
});

test("FA3 how a thing stands now is an answer, not a step to come: it is not sent back to do it again", () => {
  for (const s of ["Done: it says 3 eggs now.", "The door stays open now.", "It costs $5 now."]) assert.equal(aboutToAct(s), "", s);
  assert.notEqual(aboutToAct("Opening the page now."), "");
});

test("FA4 the words for a very small change have the word beside it", () => {
  assert.match(editWords("2 eggs", "3 eggs"), /“2 eggs” to “3 eggs”/); assert.match(editWords("eggs: 2", "eggs: 3"), /“eggs: 2” to “eggs: 3”/); assert.match(editWords("red paint", "blue paint"), /“red” to “blue”|“red paint” to “blue paint”/);
});

test("FA5 a loop that writes files shows no card of Coder's; what is stopped is said by its description; one that isn't running too", async () => {
  await live([[call("bash", { command: "for i in 1 2; do echo hi > note-$i.txt; done; ls note-*", description: "Write two notes" }, "a1")], [call("bash", { command: "sleep 30", description: "A long wait", run_in_background: true }, "a2")], [call("stop_job", { job: "job1" }, "a3")], "ok"], ({ events, told }) => {
    assert.equal(events.find((e) => e.verb === "Stopped").command, "A long wait", told.join(" | "));
    assert.equal(events.filter((e) => e.type === "approval").length, 0); assert.match(told[0], /note-1\.txt\s+note-2\.txt/);
  });
  const t = await turn([say("", [call("stop_job", { job: "77" })]), say("ok")], { permissions: ALLOW }); assert.equal(steps(t)[0].command, "something that isn’t running");
});

test("FA6 a file sent: its step has the file's name, not where it is kept; reading a file from line 0 is reading it", async () => {
  const t = await turn([say("", [call("files", { action: "send", path: "deep/folder/Letter.pdf" })]), say("ok")], { permissions: ALLOW, files: { "deep/folder/Letter.pdf": 5 } });
  assert.equal(steps(t).find((e) => e.tool === "files").command, "Letter.pdf");
  const r = await turn([say("", [call("read", { path: "list.txt", offset: 0 })]), say("ok")], { permissions: ALLOW }); assert.equal(steps(r)[0].command, "list.txt");
});

test("FA7 with changing files on Ask first, a change that can't be made is told to the Mate and not asked about; one that can is, by the file's short name", async () => {
  await live([[call("write", { path: "a.md", content: "2 eggs\n" }, "a1")], [call("edit", { path: "a.md", old_string: "no such words", new_string: "x" }, "a2")], [call("edit", { path: "a.md", old_string: "2 eggs", new_string: "3 eggs" }, "a3")], "ok"], ({ events, told }) => {
    const asked = events.filter((e) => e.type === "approval"); assert.equal(asked.length, 1); assert.match(JSON.stringify(asked[0].card), /“2 eggs” to “3 eggs”/); assert.match(told[1], /String to replace not found/);
    assert.ok(events.some((e) => /^Asked you first: .*: a\.md$/.test(e.label || "")));
  }, { t_edit: "ask" });
});

test("FA8 a key asked for with a header that can't be used: the Mate isn't told to send the person to settings they don't have", async () => {
  const t = await turn([say("", [call("request_secret", { host: "api.weather.example", name: "Weather", reason: "To read it", header_name: "Cookie" })]), say("ok")], { permissions: ALLOW });
  assert.equal(t.asked.length, 0); assert.match(t.reply(), /^error:/); assert.doesNotMatch(t.reply(), /environment's settings/);
});

test("FA9 a watch that ended with far more printed than was read: it is caught up in one look, from its last part, not page after page for minutes", () => {
  const dir = mkdtempSync(join(tmpdir(), "fa9-")), log = join(dir, "bg-1.log");
  try {
    writeFileSync(log, "old line\n".repeat(Math.ceil(80 * MONITOR_READ / 9)) + "the last line\n"); const size = statSync(log).size;
    const j = { monitor: true, log, readAt: 0, part: "", pending: [], dropped: 0, end: { code: 0 } }; readMonitor(j);
    assert.equal(j.readAt, size); assert.equal(j.pending.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- the page

const need = process.env.CODER_TESTS_NEED_BROWSER === "1", skip = pw || need ? false : "no browser here", TR = "gloopy-chat-travel000001", A = "#gfGloopyApp ", SHOTS = process.env.FULLA_SHOTS || "";
let browser; test.before(async () => { if (pw) browser = await createRequire(import.meta.url)(pw).chromium.launch(); }); test.after(() => browser && browser.close());
const chat = async (events, fn, { running = false, waiting = null, name = "" } = {}) => {
  const g = gloopys(), c = g.chats.find((x) => x.id === TR), t0 = Date.now() - 9e4; g.events[TR] = [{ type: "user", at: t0, text: "Please do it." }, { type: "text", text: "I’m on it.", at: t0 + 1 }, ...events.map((e, i) => ({ at: t0 + 2 + i, ...e }))];
  if (running) c.status = "running"; if (waiting) { c.pending = { id: waiting, kind: "secret", step: "" }; c.waiting = "secret"; }
  const x = await oneSite(browser, { gloopy: {}, width: 1280, height: 800 }), { p } = x; p.setDefaultTimeout(15_000);
  try {
    await g.route(p); await p.evaluate(() => window.GloopyView.attention()); await p.click('.gf-place[data-place="assistant"]'); await p.waitForSelector(A + "#cdForm", { state: "attached" });
    await p.evaluate((id) => window.GloopyView.show(id), TR); await p.waitForFunction(() => /on it\./.test(document.querySelector("#gfGloopyApp").innerText)); await p.waitForTimeout(500);
    if (SHOTS && name) await p.screenshot({ path: join(SHOTS, name + ".png") });
    await fn(p, g); assert.deepEqual(x.errors, []);
  } finally { await x.ctx.close(); }
};
const step = (id, more, result) => [{ type: "bash", id, ...more }, ...(result ? [{ type: "result", id, code: 0, output: "", ...result }] : [])];

test("FAP1 watching: each line under its description, in everyday words; a job's number used again does not give the running one an old end", { skip, timeout: 120_000 }, async () => {
  const start = (id, desc, job) => step(id, { monitor: true, desc, command: "sh watch.sh" }, { background: true, job, output: "started" });
  await chat([...start("m1", "Oven", "1"), { type: "note", text: "“Oven” reached its time limit", job: "1", end: { ok: false, label: "deadline" } }, { type: "note", text: "Oven", monitor: { desc: "Oven", lines: ["Oven at 180", "[7 events suppressed — output rate too high.]"], end: { why: "limit" } } }, ...start("m2", "Garden gate", "1")], async (p) => {
    const t = await p.innerText(A); assert.match(t, /time is up/); assert.doesNotMatch(t, /deadline|Monitor event|suppressed|exit \d/); assert.match(t, /Oven · Oven at 180/); assert.match(t, /7 more left out/); assert.match(t, /Oven · reached its time limit/);
    assert.equal((t.match(/time is up/g) || []).length, 1, "only the first");
  }, { name: "watching" });
});

test("FAP2 a page not got, and one stopped by the person", { skip, timeout: 120_000 }, async () => {
  await chat([...step("w1", { tool: "web_fetch", verb: "Fetched", command: "https://library.example/gone" }, { code: 1, output: "The server returned HTTP 404 Not Found." }), ...step("w2", { tool: "web_fetch", verb: "Fetched", command: "https://library.example/slow" }, { code: 137, output: "error: the tool could not be run" })], async (p) => {
    assert.match(await p.innerText(A + ".tl"), /Used 2 tools \(1 failed\)/); await p.click(A + ".tl button"); await p.waitForSelector(".tl-list .tl-rh"); const t = await p.locator(".tl-list").first().innerText(); assert.match(t, /Tried to open a web page\s+library\.example\/gone/); assert.doesNotMatch(t, /Opened a web page\s+library\.example\/gone/);
    await p.locator(".tl-list .tl-rh").nth(1).click(); await p.waitForFunction(() => /Stopped/.test(document.querySelector(".tl-list").innerText));
  }, { name: "fetching" });
});

test("FAP3 the line under the chat while it works: what it does now, not “Wrote”", { skip, timeout: 120_000 }, async () => {
  await chat(step("r1", { tool: "write", verb: "Wrote", command: "list.md" }), async (p) => { const t = await p.innerText(A); assert.match(t, /Creating a file\s+list\.md/); assert.doesNotMatch(t, /Wrote/); }, { running: true, name: "writing" });
});

test("FAP4 a login asked for is called a login; “Not now” says so in plain words", { skip, timeout: 120_000 }, async () => {
  await chat([{ type: "secret", id: "k1", host: "api.post.example", kind: "basic", reason: "To print your labels." }], async (p) => {
    assert.match(await p.innerText(A), /Your login for api\.post\.example/); await p.click(A + 'button:has-text("Not now")'); await p.waitForFunction(() => /I didn’t give you a key for api\.post\.example\./.test(document.querySelector("#gfGloopyApp").innerText));
  }, { waiting: "k1", name: "login" });
});
