// A MATE'S OWN TOOLS, TRIED AT THEIR EDGES (2026-12-26): its checklist, notify, files, notes, and what it runs in the background, in the
// cloud (the real Worker, host and machine service: fixtures/mate-rig.mjs) and on the person's computer. A stand-in model, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rig, say, sleep } from "./fixtures/mate-rig.mjs";
import { walk, call as pageCall, DESK } from "./fixtures/mate-page-walk.mjs";
import { checklistFrom } from "../container/coder-text.mjs";
import { gloopyContext, GLOOPY_TOOLS, hereTools } from "../container/gloopy-agent.mjs";
import { readMemory } from "../container/server.mjs";
import { memoryNote } from "../container/coder-tools.mjs";

const G = "gloopy-main"; let n = 0;
const call = (name, args) => ({ id: "a" + ++n, type: "function", function: { name, arguments: JSON.stringify(args) } });
const asked = (q) => (q.tools || []).length > 0;
/** The answers, one for each of Mate's calls to the model: words, or tool calls. */
const steps = (r, list) => { let i = 0; r.answer = async (q) => { if (!asked(q)) return say('{"decision":"allow","kind":"none","why":""}'); const s = list[Math.min(i++, list.length - 1)], v = typeof s === "function" ? await s(q) : s; return typeof v === "string" ? say(v) : say("", v); }; };
const told = (r) => r.seen.filter(asked).at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content));
const withRig = async (f) => { const r = await rig(); try { await r.go("gloopy"); await r.json("projects/" + G + "/permissions", { method: "POST", body: { set: { t_write: "allow" } } }); await f(r); } finally { r.stop(); } };
const turn = async (r, list, text = "go", id = G) => { steps(r, list); const q = await r.send(id, text); assert.equal(q.status, 200, q.error); return r.until(id); };
const notesAt = (q) => /kept between conversations, in (\S+MEMORY\.md)/.exec(JSON.stringify(q.messages))[1], ownAt = (q) => /which only you have, in (\S+MINE\.md)/.exec(JSON.stringify(q.messages))[1];

test("A1 the checklist: one item, its words under another name and other words for done are read; one that can't be read leaves it as it was and says so; what is left out is said", async () => {
  const one = { text: "Look", status: "done" }, of = (items) => checklistFrom({ items });
  assert.deepEqual(of(one).items, [one]); assert.deepEqual(of(JSON.stringify([one])).items, [one]); assert.deepEqual(of(["Look"]).items, [{ text: "Look", status: "pending" }]);
  assert.deepEqual(of([{ content: "Look", status: "completed" }, { title: "Go", status: "In progress" }]).items, [one, { text: "Go", status: "in_progress" }]);
  for (const bad of [undefined, null, 5, [{}], [{ text: "" }]]) assert.match(of(bad).error, /^error: .*as it was/);
  assert.match(of([]).said, /empty now/); const many = of(Array.from({ length: 31 }, (_, i) => ({ text: "s" + i, status: "pending" }))); assert.equal(many.items.length, 30); assert.match(many.said, /only the first 30 of 31/);
  const long = of([{ text: "😀".repeat(201), status: "pending" }]); assert.equal([...long.items[0].text].length, 200); assert.doesNotMatch(long.items[0].text, /[\ud800-\udbff]$/); assert.match(long.said, /cut/);
  await withRig(async (r) => { await turn(r, [[call("todo", { items: one })], [call("todo", {})], "ok"]); assert.equal(r.events(G).filter((e) => e.type === "todo").length, 1, "the unreadable one did not empty it"); assert.match(told(r)[1], /^error: give items/); });
});

test("A2 a notification over 200 characters: cut between letters, and Mate is told; its description says where it goes, in the cloud and here", async () => {
  await withRig(async (r) => {
    await turn(r, [[call("notify", { message: "a".repeat(199) + "😀😀" })], [call("notify", { message: "short" })], "ok"]);
    const [e] = r.events(G).filter((x) => x.type === "notify"); assert.equal([...e.text].length, 200); assert.ok(e.text.endsWith("a😀")); assert.match(told(r)[0], /^ok: .*over 200 characters/); assert.doesNotMatch(told(r)[1], /200/);
  });
  const d = (l) => l.find((t) => t.function.name === "notify").function.description; assert.match(d(GLOOPY_TOOLS), /phone and computers/); assert.doesNotMatch(d(GLOOPY_TOOLS) + d(hereTools()), /Coder/); assert.match(d(hereTools()), /on this computer/);
});

test("A3 files: one just sent is in the list and can be got in the same turn; a name with no ending keeps the file's; a folder and a path outside are said plainly", async () => {
  await withRig(async (r) => {
    const id = () => /id (f[a-z0-9]{12})/.exec(told(r).join("\n"))[1];
    await turn(r, [[call("write", { path: "a.csv", content: "1,2\n" })], [call("files", { action: "send", path: "a.csv", name: "Trip budget" })], [call("files", { action: "list" })], () => [call("files", { action: "get", id: id() })], [call("files", { action: "send", path: "." }), call("files", { action: "send", path: "/etc/passwd" }), call("read", { path: "/etc/passwd" })], "ok"]);
    const [, sent, list, got, dir, out, read] = told(r); assert.match(sent, /“Trip budget\.csv”/); assert.match(list, /Trip budget\.csv/); assert.equal(got, "put in your work folder: files/Trip budget.csv");
    assert.match(dir, /^error: \S+ is not a file but a folder/); for (const x of [out, read]) assert.match(x, /outside your work folder/);
  });
});

test("A4 its notes: its own memory file warns when it is full, as the shared one does; one nearly full is said where it is shown; the page refuses what its computer would cut", async () => {
  await withRig(async (r) => {
    const big = "- a line of notes\n".repeat(1500);
    await turn(r, [(q) => [call("write", { path: ownAt(q), content: big })], (q) => [call("write", { path: notesAt(q), content: big })], "ok"]);
    for (const x of told(r)) assert.match(x, /over its 25,000-byte read limit/);
    const post = (notes) => r.json("gloopy/notes", { method: "POST", body: { notes } });
    assert.equal((await post("記".repeat(8333))).status, 200); const no = await post("記".repeat(8334)); assert.equal(no.status, 400); assert.match(no.error, /more than Mate can remember/); assert.equal((await r.json("gloopy/notes")).notes.length, 8333);
  });
  const near = "x".repeat(23000), self = { name: "Rosa", memFile: "/w/MINE.md" };
  assert.match(gloopyContext({ memFile: "/m", memory: near }), /NEARLY FULL \(23,000 of 25,000/); assert.match(gloopyContext({ memFile: "/m", self: { ...self, memory: near } }), /NEARLY FULL/); assert.doesNotMatch(gloopyContext({ memFile: "/m", memory: "x", self }), /NEARLY FULL/);
  assert.equal(memoryNote(Buffer.from("- x\n")), "");
  const d = mkdtempSync(join(tmpdir(), "mta-")); try { for (const c of ["é", "記", "😀"]) for (let pad = 0; pad < 4; pad++) { writeFileSync(join(d, "m"), "a".repeat(pad) + c.repeat(20)); const t = await readMemory(join(d, "m"), undefined, 21); assert.doesNotMatch(t, /\ufffd/); assert.ok(Buffer.byteLength(t) > 17); } } finally { rmSync(d, { recursive: true }); }
});

test("A5 a Mate on the person's computer is not told of pages, schedules, files or webhooks, which only the cloud has", () => {
  const here = gloopyContext({ memFile: "/m", here: true, schedulesPaused: true }), cloud = gloopyContext({ memFile: "/m" });
  for (const k of ["YOUR PAGES", "YOUR SCHEDULES", "FILES (kept"]) { assert.ok(!here.includes(k), k); assert.ok(cloud.includes(k), k); } assert.ok(!here.includes("YOUR WEBHOOKS")); assert.ok(!cloud.includes("YOUR WEBHOOKS"), "not offered for now"); assert.doesNotMatch(here, /\/resume/);
});

test("A6 a command that ends after the answer: Mate is told by itself, once; not while a card waits or its background work is paused", async () => {
  await withRig(async (r) => {
    const list = () => [...r.bucket.m.keys()].filter((k) => k.startsWith("coder/background-watch/")), told2 = () => r.events(G).filter((e) => /^“Slow” finished$/.test(String(e.text))).length;
    const start = (s) => turn(r, [[call("bash", { command: "sleep " + s + "; echo it-ended", run_in_background: true, description: "Slow" })], "I'll tell you."]);
    await start(3); assert.equal(list().length, 1); steps(r, ["It ended."]); await sleep(3000);
    await r.tick(); await r.until(G); assert.equal(told2(), 1); assert.equal(r.events(G).at(-1).text, "It ended."); assert.equal(r.events(G).filter((e) => e.type === "user").length, 1, "nothing is said in the person's name");
    const seen = r.seen.length; await r.tick(); await r.tick(); assert.equal(list().length, 0); assert.equal(r.seen.length, seen, "told once");
    await start(3); await sleep(3000); await r.send(G, "/pause"); await r.tick(); assert.equal(told2(), 1, "paused"); assert.equal(list().length, 1); await r.send(G, "/resume"); steps(r, ["Again."]); await r.tick(); await r.until(G); assert.equal(told2(), 2);
    assert.equal((await r.json("projects/" + G + "/message", { method: "POST", body: { fromBackground: true } })).status !== 200, true, "nothing to tell, nothing started"); assert.equal((await r.meta(G)).status, "idle");
  });
});

test("A7 its computer's service stops in the middle of a job: what it had just noted is kept, unless the owner changed the notes meanwhile", async () => {
  await withRig(async (r) => {
    const cut = async (words) => { steps(r, [(q) => [call("write", { path: notesAt(q), content: words })], "never"]); let k = 0; r.hold = (q) => asked(q) && ++k === 2; await r.send(G, "note it"); await r.gate(); await r.crash(); await r.until(G); };
    await cut("- Likes window seats\n"); await turn(r, ["ok"]); assert.match((await r.json("gloopy/notes")).notes, /window seats/);
    await cut("- Written by the lost job\n"); assert.equal((await r.json("gloopy/notes", { method: "POST", body: { notes: "- The owner's own\n" } })).status, 200); await turn(r, ["ok"]); assert.equal((await r.json("gloopy/notes")).notes, "- The owner's own\n");
  });
});

test("A9 a command left running is lost with its computer's service: Mate and the person are told with the next message, once", async () => {
  await withRig(async (r) => {
    let pid = 0; await turn(r, [[call("bash", { command: "echo $$ > pid; exec sleep 97", run_in_background: true, description: "Dev server" })], [call("bash", { command: "cat pid" })], "Started."]); pid = Number(told(r)[1]); assert.ok(pid > 1);
    try { await r.crash(); await turn(r, ["Noted."]); assert.equal(r.events(G).filter((e) => e.text === "Mate's computer was restarted before background work reported back: \"Dev server\". It is not running any more.").length, 1); assert.match(JSON.stringify(r.seen.filter(asked).at(-1).messages), /\(task job\d+\)\. That work is lost/); await turn(r, ["Yes."]); assert.equal(r.events(G).filter((e) => /was restarted before/.test(String(e.text))).length, 1); } finally { try { process.kill(pid); } catch { /* ended */ } }
  });
});

walk("A8 the chat's lines: what failed is never said as done, and no inner words are shown", DESK, async (x) => {
  const { p } = x, t = (name, args) => say("", [pageCall(name, args, "p" + ++n)]);
  x.steps([t("tool_search", { query: "select:stop_job" }), t("stop_job", { job: "job99" }), t("stop_job", { job: 4 }), t("files", { action: "send", path: "missing.pdf" }), say("Those did not work.")]);
  await x.send("Try"); await x.see("Those did not work."); await p.click("#gfGloopyApp .tl-done"); await p.waitForSelector("#gfGloopyApp .tl-list"); const said = await p.innerText("#gfGloopyApp .cd-log"); // (the steps are in the tool line, opened)
  assert.match(said, /Tried to stop a background task\s+something that isn’t running/); assert.match(said, /Tried to send you a file\s+missing\.pdf/); assert.doesNotMatch(said, /Stopped|Sent you|InputValidationError|stop_job/);
});
