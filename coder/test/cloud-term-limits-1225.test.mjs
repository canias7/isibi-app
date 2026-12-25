// A CLOUD CHAT'S TERMINAL AT ITS LIMITS (2026-12-25): how many, how big, what is typed at once and what is printed without end, through
// real shells (container/coder-term.mjs) and the Worker's routes. No AI, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { machine } from "./fixtures/term-machine.mjs";
import { rig } from "./fixtures/cloud-rig.mjs";
import { TERM_MAX, TERM_KEEP, INPUT_MAX } from "../container/coder-term.mjs";
import { TERM_INPUT_MAX } from "../src/coder-cloudterm.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(40)) { const v = await f(); if (v) return v; } assert.fail("never came: " + f); };
const open = (m, id, more = {}) => m.post("/term/open", { id, cols: 80, rows: 24, setup: { vars: {}, network: { mode: "full" } }, ...more });

test("six terminals, not seven, also when two devices open them at once; one closed makes room; the numbers are used again", async (t) => {
  const m = await machine(t), all = await Promise.all(Array.from({ length: TERM_MAX + 2 }, (_, i) => open(m, "term-m" + i + "aaa")));
  assert.equal(all.filter((x) => x.ok).length, TERM_MAX); for (const x of all.filter((y) => !y.ok)) { assert.equal(x.full, true); assert.match(x.why, /6 terminals open\. Close one/); }
  const on = all.filter((x) => x.ok); assert.deepEqual(on.map((x) => x.n).sort(), [1, 2, 3, 4, 5, 6]);
  const third = on.find((x) => x.n === 3); await m.post("/term/close", { id: third.id }); assert.equal((await m.post("/term/close", { id: third.id })).stopped, false, "closed twice");
  const again = await open(m, "term-again"); assert.equal(again.n, 3); assert.equal((await open(m, "term-again")).again, true);
  // One whose shell ended makes room too.
  await m.post("/term/input", { id: "term-again", data: "exit\r" }); await until(async () => (await m.get("/term?project=chat-one")).terms.find((x) => x.id === "term-again").end);
  assert.equal((await open(m, "term-after1")).ok, true); assert.equal((await open(m, "term-after2")).full, true);
});

test("names and sizes: only what a terminal can be; a wrong size is the nearest one that works", async (t) => {
  const m = await machine(t);
  for (const id of ["", "short", "a".repeat(61), "UPPERCASE", "has space", "../../etc", "term_under", null, 5, "متجر-متجر"]) assert.equal((await open(m, id)).ok, false, String(id));
  assert.equal((await open(m, "a".repeat(60), { cols: 501, rows: 301 })).ok, true);
  const size = async () => { const id = "a".repeat(60), mark = "s" + Math.random().toString(36).slice(2, 8); await m.post("/term/input", { id, data: "echo " + mark + "$(stty size | tr ' ' x)e\r" }); return until(async () => (new RegExp(mark + "(\\d+x\\d+)e").exec((await m.read("", 150)).text[id] || "") || [])[1]); };
  assert.equal(await size(), "300x500");
  for (const [b, is] of [[{ cols: 10, rows: 4 }, "4x10"], [{ cols: 9, rows: 3 }, "4x10"], [{ cols: 120, rows: 40 }, "40x120"], [{ cols: "x", rows: null }, "40x120"], [{ cols: -5, rows: 0 }, "40x120"], [{ cols: 1e9, rows: 1e9 }, "300x500"]]) { assert.equal((await m.post("/term/resize", { id: "a".repeat(60), ...b })).ok, true); assert.equal(await size(), is, JSON.stringify(b)); }
});

test("a huge text pasted, in the page's pieces, arrives whole and once, also when pieces are sent again", { timeout: 90000 }, async (t) => {
  const m = await machine(t), id = "term-paste"; await open(m, id);
  await m.post("/term/input", { id, from: "p", seq: 1, data: "stty raw -echo; head -c 2000000 | sha256sum; stty sane\r" }); await sleep(600);
  const text = ("0123456789 متجر 🚀 abc\n".repeat(80000)), bytes = Buffer.from(text).subarray(0, 2000000); let seq = 1;
  for (let i = 0; i < text.length && Buffer.byteLength(text.slice(0, i)) < 2000000; ) {
    let n = 16000; const c = text.charCodeAt(i + n - 1); if (c >= 0xd800 && c < 0xdc00) n--;
    const b = { id, from: "p", seq: ++seq, data: text.slice(i, i + n) }; i += n; assert.equal((await m.post("/term/input", b)).ok, true); if (seq % 7 === 0) assert.equal((await m.post("/term/input", b)).again, true);
  }
  const want = createHash("sha256").update(bytes).digest("hex");
  await until(async () => ((await m.read("", 200)).text[id] || "").includes(want), 40000);
  assert.equal((await m.post("/term/input", { id, data: "x".repeat(INPUT_MAX + 1) })).ok, false); assert.equal((await m.post("/term/input", { id, data: "" })).ok, true); assert.equal((await m.post("/term/input", { id })).ok, true);
});

test("printed without end: the newest is kept, letters whole; Ctrl+C still stops it", { timeout: 60000 }, async (t) => {
  const m = await machine(t), id = "term-flood"; await open(m, id); await m.post("/term/input", { id, data: "yes 'متجر 🚀 ok'\r" });
  await until(async () => ((await m.get("/term?project=chat-one")).terms[0].at > TERM_KEEP * 5));
  // (Before the Ctrl+C: that throws away what is half printed, as in any terminal.)
  assert.ok(!(await m.read("", 300)).text[id].includes("\ufffd"), "no letter cut in half");
  await m.post("/term/input", { id, data: "\x03" }); await until(async () => !(await m.get("/term?project=chat-one")).terms[0].busy);
  await m.post("/term/input", { id, data: "echo still-$((40+2))\r" }); const r = await until(async () => { const x = await m.read("", 200); return /still-42/.test(x.text[id]) && x; });
  const one = r.all.find((e) => e.id === id); assert.ok(one.data.length <= TERM_KEEP && one.data.length > TERM_KEEP / 2); assert.ok(one.fresh, "the page draws it afresh");
});

test("a page that asks again is never given an ended shell's words twice, and knows a closed terminal from a computer that started again", async (t) => {
  const m = await machine(t); await open(m, "term-ended"); await open(m, "term-other"); await m.post("/term/input", { id: "term-ended", data: "echo bye; exit\r" });
  await until(async () => (await m.get("/term?project=chat-one")).terms.find((x) => x.id === "term-ended").end);
  const a = await m.read("", 200), has = Object.entries(a.at).map(([id, n]) => id + "." + n).join(","); assert.equal((await m.read(has, 200)).all.some((e) => e.id), false, "nothing new");
  assert.ok((await m.read("", 200)).all.filter((e) => e.id).every((e) => e.fresh), "to a page that doesn't say what it has: drawn afresh");
  const run = a.all.find((e) => e.list).run; assert.ok(run); await m.post("/term/close", { id: "term-other" });
  assert.equal((await m.post("/term/input", { id: "term-other", data: "x" })).run, run, "closed, on the same computer"); assert.equal((await m.read("", 100)).all.find((e) => e.list).run, run);
  assert.notEqual((await (await machine(t)).get("/term?project=chat-one")).run, run, "another start of it");
});

test("through the Worker: 64 KB at once and no more, wrong kinds refused, another account and an archived chat", { timeout: 60000 }, async () => {
  const r = await rig(); try {
    const id = await r.scratch(), T = (what, body, user) => r.json("projects/" + id + "/term/" + what, { method: "POST", body, user });
    await r.send(id, "hello"); await r.until(id);
    assert.equal((await T("open", { id: "term-aaaa", cols: "wide", rows: {} })).ok, true);
    assert.equal((await T("input", { id: "term-aaaa", data: "#" + "x".repeat(TERM_INPUT_MAX - 1) })).ok, true); const over = await T("input", { id: "term-aaaa", data: "x".repeat(TERM_INPUT_MAX + 1) }); assert.equal(over.status, 413); assert.match(over.error, /too much to paste/);
    for (const data of [null, 5, {}, undefined]) assert.equal((await T("input", { id: "term-aaaa", data })).status, 413);
    for (const x of [{}, null, { id: "x" }, { id: "../../../x" }]) assert.equal((await T("open", x)).status, 400);
    assert.equal((await T("nothing", { id: "term-aaaa" })).status, 404); assert.equal((await T("open", { id: "term-bbbb" }, "u2")).status, 404); assert.equal((await T("input", { id: "term-aaaa", data: "x" }, "u2")).status, 404);
    await r.json("projects/" + id + "/archive", { method: "POST", body: { archived: true } }); const no = await T("open", { id: "term-cccc" }); assert.equal(no.status, 409); assert.match(no.error, /Unarchive/);
  } finally { r.stop(); }
});
