// A LOCAL CHAT'S HISTORY KEPT ON THIS COMPUTER (2026-12-24; desktop/chat-store.js): the files, a crash between two of them, a damaged
// one, bad ids and links, another account, Windows' ways, the same saves as the server's (src/coder-local.mjs), and Keep chats for.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import * as L from "../../src/coder-local.mjs";
import * as RUN from "../../container/coder-local.mjs";
import { parseAutoCompact } from "../../src/coder-routes.mjs";

const require = createRequire(import.meta.url);
const CS = require("../chat-store.js"), { makeChatRetention } = require("../chat-retention.js");
const ME = "a".repeat(24), OTHER = "b".repeat(24), PC = "c".repeat(32), DAY = 86_400_000;
const posix = process.platform !== "win32";
function room(more = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "chat-store-"))), folder = path.join(home, "shop");
  fs.mkdirSync(folder);
  const w = { home, folder, owner: ME, now: Date.UTC(2026, 11, 24) };
  w.store = (x = {}) => CS.makeChatStore({ home, owner: () => w.owner, now: () => w.now, waits: [1, 1], ...more, ...x });
  w.s = w.store();
  w.meta = (id, m = {}) => ({ ...L.localChatMeta(id, { folder, computer: "Mac", computerId: PC, kind: "folder" }, w.now), kept: "computer", ...m });
  w.new = async (id, m) => { const r = await w.s.run({ op: "create", id, project: w.meta(id, m) }); assert.equal(r.ok, true, JSON.stringify(r)); return r; };
  w.dir = () => { const root = path.join(home, ".coder", "projects"); return path.join(root, fs.readdirSync(root)[0]); };
  w.f = (id, k) => path.join(w.dir(), id + "." + k);
  return w;
}
const user = (t) => ({ type: "user", text: t }), said = (t) => ({ type: "done", text: t });

test("CS1 made, saved, read back: plain files in the project's lasting folder, 0600 in 0700, with the runner's own place", async () => {
  const w = room(); await w.new("local-aaaa0001");
  await w.s.run({ op: "save", id: "local-aaaa0001", body: { events: [user("hello"), said("hi")], messages: [{ role: "user", content: "hello" }], title: "Say hello", saveId: "save-0001" } });
  // (A new store, as after a restart.)
  const r = await w.store().run({ op: "read", id: "local-aaaa0001" });
  assert.deepEqual([r.events.length, r.messages.length, r.project.title, r.project.turn], [2, 1, "Say hello", 1]);
  assert.deepEqual(fs.readdirSync(w.dir()).filter((n) => n.startsWith("local-")).sort(), ["local-aaaa0001.chat.json", "local-aaaa0001.messages.jsonl", "local-aaaa0001.steps.jsonl"]);
  assert.match(fs.readFileSync(w.f("local-aaaa0001", "steps.jsonl"), "utf8"), /"text":"hello"/, "plain text, one step a line");
  if (posix) {
    for (const k of ["chat.json", "steps.jsonl", "messages.jsonl"]) assert.equal(fs.statSync(w.f("local-aaaa0001", k)).mode & 0o777, 0o600, k);
    assert.equal(fs.statSync(w.dir()).mode & 0o777, 0o700);
  }
  assert.equal(typeof RUN.localDataRoots, "function");
  const { projectBase, mainCheckout } = require("../memory.js");
  assert.equal(w.dir(), projectBase(w.home, mainCheckout(w.folder)).base);
});

test("CS2 a save cut off between its files, or at the rename, leaves the old file or the new one, never half; a full disk is an error", async () => {
  const w = room(), id = "local-aaaa0001"; await w.new(id);
  await w.s.run({ op: "save", id, body: { events: [user("one")], messages: [{ role: "user", content: "one" }], saveId: "save-0001" } });
  const before = fs.readFileSync(w.f(id, "steps.jsonl"), "utf8");
  for (const code of ["ENOSPC", "EPERM"]) {
    const P = { ...fs.promises, rename: async () => { throw Object.assign(new Error(code), { code }); } }, s = w.store({ fsx: { ...fs, promises: P } });
    const r = await s.run({ op: "save", id, body: { events: [user("two")], messages: [], saveId: "save-0002" } });
    assert.equal(r.ok, false); assert.equal(r.code, "write");
    assert.equal(fs.readFileSync(w.f(id, "steps.jsonl"), "utf8"), before, code + ": the old file stays whole");
    assert.deepEqual(fs.readdirSync(w.dir()).filter((n) => n.endsWith(".part")), []);
  }
  // (A new folder's chat on a full disk: its folder can't be made, and that is said as what it is.)
  const full = room({ fsx: { ...fs, mkdirSync: () => { throw Object.assign(new Error("x"), { code: "ENOSPC" }); } } }), r0 = await full.s.run({ op: "create", id, project: full.meta(id) });
  assert.deepEqual([r0.ok, r0.code, r0.error], [false, "write", "This chat could not be saved on this computer: its disk is full."]);
  // (Killed after the steps were written, before the record: the same save again adds nothing twice.)
  let n = 0;
  const cut = w.store({ fsx: { ...fs, promises: { ...fs.promises, rename: async (a, b) => { if (++n > 1) throw Object.assign(new Error("x"), { code: "EIO" }); return fs.promises.rename(a, b); } } } });
  const body = { events: [user("two"), said("2")], messages: [{ role: "user", content: "two" }], saveId: "save-0002" };
  assert.equal((await cut.run({ op: "save", id, body })).ok, false);
  assert.equal((await w.s.run({ op: "save", id, body: { ...body, again: true } })).ok, true);
  const r = await w.s.run({ op: "read", id });
  assert.deepEqual(r.events.map((e) => e.text), ["one", "two", "2"]); assert.equal(r.project.turn, 2);
  // (Windows: the file is held for a moment; the rename is tried again.)
  let held = 1;
  const win = w.store({ fsx: { ...fs, promises: { ...fs.promises, rename: async (a, b) => { if (held-- > 0) throw Object.assign(new Error("x"), { code: "EBUSY" }); return fs.promises.rename(a, b); } } } });
  assert.equal((await win.run({ op: "rename", id, title: "Kept" })).project.title, "Kept");
});

test("CS3 a damaged or unreadable file is an error, never empty and never written over; the other chats go on", async () => {
  const w = room(), id = "local-aaaa0001", ok = "local-aaaa0002"; await w.new(id); await w.new(ok);
  await w.s.run({ op: "save", id, body: { events: [user("one"), said("1")], messages: [{ role: "user", content: "one" }], saveId: "save-0001" } });
  for (const [k, bad] of [["steps.jsonl", ""], ["steps.jsonl", '{"v":1,"count":2}\n{"type":"user"'], ["steps.jsonl", '{"v":1,"count":2}\n{"type":"user","text":"one"}\n'], ["chat.json", "{"], ["chat.json", "null"]]) {
    const good = fs.readFileSync(w.f(id, k)); fs.writeFileSync(w.f(id, k), bad);
    const s = w.store();
    assert.equal((await s.run({ op: "read", id })).code, "damaged", k + " " + bad);
    const r = await s.run({ op: "save", id, body: { events: [user("two")], messages: [], saveId: "save-0002" } });
    assert.equal(r.code, "damaged"); assert.match(r.error, /could not be read, so nothing was changed/);
    assert.equal(fs.readFileSync(w.f(id, k), "utf8"), bad, "left as it is");
    const l = await s.run({ op: "list" });
    assert.ok(l.chats.some((c) => c.id === ok));
    if (k === "chat.json") { assert.deepEqual(l.damaged, [id]); assert.equal((await s.run({ op: "state", id })).state, "damaged"); assert.equal((await s.run({ op: "create", id, project: w.meta(id) })).ok, false); }
    fs.writeFileSync(w.f(id, k), good);
  }
  fs.rmSync(w.f(id, "messages.jsonl"));
  assert.equal((await w.s.run({ op: "read", id })).code, "damaged", "a missing file of a chat that has a record");
  // (The person deletes it all the same.)
  assert.equal((await w.s.run({ op: "remove", id })).ok, true);
  assert.equal((await w.s.run({ op: "state", id })).state, "none");
});

test("CS4 bad ids, private chats, ways out of the folder and links are refused", async () => {
  const w = room(); await w.new("local-aaaa0001");
  for (const id of ["../x", "..", "a/b", "a\\b", "C:\\x", "", null, 5, "A-UPPER", "x".repeat(60), "priv-0a1b2c3d4e5f6g7h", "local-a\0b", "con.txt"]) {
    for (const op of ["read", "save", "create", "remove", "state"]) assert.equal((await w.s.run({ op, id, project: { ...w.meta("local-aaaa0001"), id }, body: {} })).code, "bad", op + " " + id);
  }
  for (const op of ["constructor", "__proto__", "", undefined]) assert.equal((await w.s.run({ op, id: "local-aaaa0001" })).code, "bad");
  assert.equal((await w.s.run(null)).ok, false);
  if (!posix) return;
  const secret = path.join(w.home, "secret.json"); fs.writeFileSync(secret, "{}");
  fs.symlinkSync(secret, path.join(w.dir(), "local-link0001.chat.json"));
  assert.equal((await w.s.run({ op: "read", id: "local-link0001" })).code, "damaged");
  // (A link left where the new file is written is replaced, never written through.)
  fs.symlinkSync(secret, w.f("local-aaaa0001", "chat.json.part"));
  await w.s.run({ op: "rename", id: "local-aaaa0001", title: "x" });
  assert.equal(fs.readFileSync(secret, "utf8"), "{}");
  // (A project folder that is a link is not looked into.)
  const away = path.join(w.home, "away"); fs.mkdirSync(away); fs.writeFileSync(path.join(away, "local-away0001.chat.json"), "{}");
  fs.symlinkSync(away, path.join(w.home, ".coder", "projects", "linked"));
  assert.equal((await w.store().run({ op: "state", id: "local-away0001" })).state, "none");
});

test("CS5 a Windows folder's chat; a folder that is gone", async () => {
  const w = room();
  for (const [id, folder] of [["local-win00001", "C:\\Users\\Ana\\My shop"], ["local-win00002", "D:\\"], ["local-gone0001", path.join(w.home, "gone")]]) {
    assert.equal((await w.s.run({ op: "create", id, project: { ...w.meta(id), folder } })).ok, true, folder);
    assert.equal((await w.store().run({ op: "read", id })).project.folder, folder);
  }
  for (const d of fs.readdirSync(path.join(w.home, ".coder", "projects"))) assert.match(d, /^[^\\/:*?"<>|]+$/, "a name Windows takes");
});

test("CS6 another account's chats are never listed, read or changed; nobody signed in has none", async () => {
  const w = room(), id = "local-aaaa0001"; await w.new(id);
  w.owner = OTHER;
  assert.deepEqual((await w.s.run({ op: "list" })).chats, []);
  assert.equal((await w.s.run({ op: "state", id })).state, "other");
  for (const op of ["read", "save", "remove", "rename", "archive"]) assert.equal((await w.s.run({ op, id, title: "x", body: {} })).code, "other", op);
  assert.deepEqual((await w.s.sweep({ keep: 7, asked: true })).forgot, []);
  w.owner = "";
  assert.equal((await w.s.run({ op: "list" })).code, "signedout");
  w.owner = ME;
  assert.equal((await w.s.run({ op: "read", id })).ok, true);
});

test("CS7 the same saves leave the same chat as on the server: partial, end, again, note, after, replace, clear, titles, cwd, long ones", async () => {
  const w = room(), id = "local-aaaa0001"; await w.new(id);
  const m = new Map(), k = (f) => "coder/u/" + id + "/" + f;
  const bucket = { async get(x) { return m.has(x) ? { text: async () => m.get(x), etag: "e", httpEtag: '"e"' } : null; }, async put(x, v) { m.set(x, String(v)); return { etag: "e" }; } };
  let meta = w.meta(id);
  const long = Array.from({ length: 3990 }, (_, i) => ({ type: "text", text: "s" + i }));
  const saves = [
    { partial: true, events: [user("a")], title: "First words of it" }, { partial: true, events: [user("a"), said("b")], again: true },
    { events: [said("c")], messages: [{ role: "user", content: "a" }], saveId: "save-0001", turnAt: 5.4, cwd: "/tmp/x", context: { used: 5 } },
    { events: [said("c")], messages: [{ role: "user", content: "a" }], saveId: "save-0001", again: true },
    { note: true, events: [user("nothing")] }, { after: true, events: Array.from({ length: 25 }, (_, i) => said("late" + i)) }, { after: true, events: [] },
    { events: [{ no: "type" }, null, said("d")], planTitle: "  A   plan  ", saveId: "save-0002", cwd: null, context: null },
    { events: [], sessionTitle: "Hook title", saveId: "bad id!" }, { events: [], planTitle: "Ignored" },
    { events: long, messages: [{ role: "assistant", content: "x" }, ...Array.from({ length: 6100 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "m" + i }))] },
    { events: [said("more")] }, { replace: true, events: [user("back")], messages: [{ role: "user", content: "back" }] },
    { events: [{ type: "note", text: "cleared", cleared: true }], messages: [], context: null, cleared: true }, { goal: { state: "met", turns: 1 }, events: [] },
  ];
  for (const [i, b] of saves.entries()) {
    w.now += 1000;
    await L.saveLocalTurn(bucket, "u", meta, structuredClone(b), { maxEvents: 4000, now: w.now }); meta = L.localTurnMeta(meta, structuredClone(b), w.now);
    const r = await w.s.run({ op: "save", id, body: structuredClone(b) }); assert.equal(r.ok, true, i + " " + r.error);
    const got = await w.s.run({ op: "read", id }), plain = (v) => JSON.parse(JSON.stringify(v));
    assert.deepEqual(plain(got.project), plain(meta), "record after save " + i);
    assert.deepEqual(got.events, JSON.parse(m.get(k("events.json")) || "[]"), "steps after save " + i);
    assert.deepEqual(got.messages, JSON.parse(m.get(k("messages.json")) || "[]"), "messages after save " + i);
  }
  for (const v of ["auto", "500k", "1M", "200", "99999", "x", "", "200000", "9M"]) assert.deepEqual(CS.parseAutoCompact(v), parseAutoCompact(v), v);
});

test("CS8 name, archive, goal, window, side questions, cards, the server's small fields, page lines once each; saves in a row", async () => {
  const w = room(), id = "local-aaaa0001"; await w.new(id);
  const run = (o) => w.s.run({ id, ...o });
  assert.equal((await run({ op: "rename", title: "  My \n chat " })).project.title, "My chat");
  assert.equal((await run({ op: "rename", title: " " })).ok, false);
  assert.ok((await run({ op: "archive", archived: true })).project.archived); assert.equal((await run({ op: "archive", archived: false })).project.archived, undefined);
  assert.equal((await run({ op: "goal", condition: "tests pass" })).project.goal.condition, "tests pass");
  assert.equal((await w.s.run({ op: "list" })).chats[0].goal.condition, "tests pass");
  assert.equal((await run({ op: "goal", clear: true })).cleared, "tests pass");
  assert.equal((await run({ op: "autocompact", value: "500k" })).project.autoCompactWindow, 500000); assert.equal((await run({ op: "autocompact", value: "auto" })).project.autoCompactWindow, undefined);
  for (let i = 0; i < 25; i++) await run({ op: "btw", row: { q: "q" + i, a: "a" } });
  assert.equal((await run({ op: "btw", helper: "job1", row: { q: "h", a: "a" } })).thread.length, 1);
  const t = (await run({ op: "btw" })).thread; assert.equal(t.length, 20); assert.equal(t[19].q, "q24");
  assert.deepEqual((await run({ op: "card", card: "c1", want: { added: ["x"] } })).state.added, ["x"]);
  assert.equal((await run({ op: "card", card: "__proto__", want: {} })).ok, false);
  const small = await run({ op: "small", set: { pr: { number: 7 }, prRepo: "o/r", title: "from the server", turn: 99 } });
  assert.deepEqual([small.project.pr.number, small.project.title, small.project.turn], [7, "My chat", 0]);
  assert.equal((await run({ op: "small", set: { pr: null } })).project.pr, null);
  const line = { type: "note", text: "Comments wait", nid: "n1" };
  assert.equal((await run({ op: "lines", list: [line] })).added.length, 1); assert.equal((await run({ op: "lines", list: [line] })).added.length, 0);
  await Promise.all(Array.from({ length: 12 }, (_, i) => run({ op: "save", body: { partial: true, events: [said("p" + i)] } })));
  assert.equal((await run({ op: "read" })).events.length, 13, "none lost to another");
});

test("CS9 Keep chats for on this computer: counted before the answer, then the old ones go; pinned, in use, running, a turn open, Forever stay", async () => {
  const w = room(), t0 = w.now, ids = ["local-old00001", "local-pin00001", "local-use00001", "local-run00001", "local-open0001"];
  for (const id of ids) { await w.new(id); await w.s.run({ op: "save", id, body: id === "local-open0001" ? { partial: true, title: "t", events: [user("x")] } : { title: "t", events: [user("x")], messages: [], saveId: "save-0001" } }); }
  await w.new("local-empty001");
  w.now = t0 + 40 * DAY; await w.new("local-new00001"); await w.s.run({ op: "save", id: "local-new00001", body: { title: "t", events: [user("x")] } });
  const o = { pinned: ["local-pin00001"], inUse: ["local-use00001"], running: ["local-run00001"] }, left = async () => (await w.s.run({ op: "list" })).chats.map((c) => c.id).sort();
  assert.deepEqual(await w.s.sweep({ ...o, keep: 30, asked: false }), { pending: 1, forgot: [] });
  assert.ok(!(await left()).includes("local-empty001"), "never used, over an hour old");
  assert.deepEqual(await w.s.sweep({ ...o, keep: "forever", asked: true }), { pending: 0, forgot: [] });
  assert.deepEqual(await w.s.sweep({ ...o, keep: 0, asked: true }), { pending: 0, forgot: [] });
  assert.deepEqual(await w.s.sweep({ ...o, keep: 90, asked: true }), { pending: 0, forgot: [] });
  assert.deepEqual(await w.s.sweep({ ...o, keep: 30, asked: true }), { pending: 0, forgot: ["local-old00001"] });
  assert.deepEqual(await left(), ["local-new00001", "local-open0001", "local-pin00001", "local-run00001", "local-use00001"]);
  assert.ok(!fs.readdirSync(w.dir()).some((n) => n.startsWith("local-old00001")));
});

test("CS10 the old files' sweep (chat-retention.js) never deletes a chat kept here, whatever the server's list says; a cut-off chat's leftovers go", async () => {
  const w = room(), id = "local-aaaa0001"; await w.new(id);
  const old = new Date(Date.now() - 60 * DAY), own = path.join(w.dir(), id + ".earlier.json"), left = path.join(w.dir(), "local-half0001.steps.jsonl"), mem = path.join(w.dir(), "memory");
  fs.writeFileSync(own, "{}"); fs.writeFileSync(left, "x"); fs.mkdirSync(mem); fs.writeFileSync(path.join(mem, "MEMORY.md"), "m");
  for (const n of fs.readdirSync(w.dir())) fs.utimesSync(path.join(w.dir(), n), old, old);
  const r = makeChatRetention({ file: path.join(w.home, "ret.json"), home: w.home, scratchRoot: "" });
  const got = r.apply({ keep: 30, asked: true, known: ["local-half0001"], deleted: [id] });
  assert.deepEqual(got.forgot, []);
  assert.deepEqual(r.apply({ keep: 30, asked: true, known: [], deleted: [id] }).forgot, ["local-half0001"]);
  assert.ok(fs.existsSync(own)); assert.equal((await w.s.run({ op: "read", id })).ok, true);
  assert.ok(fs.existsSync(path.join(mem, "MEMORY.md")));
});

test("a folder of chats that can't be opened is passed over: the rest are listed, it is named, a chat not found is never called gone, new chats are made; opened again, all is as before", async () => {
  const w = room(), id = "local-aaaa0001", other = "local-aaaa0002"; await w.new(id);
  const folder2 = path.join(w.home, "books"); fs.mkdirSync(folder2);
  assert.equal((await w.s.run({ op: "create", id: other, project: { ...w.meta(other), folder: folder2 } })).ok, true);
  const root = path.join(w.home, ".coder", "projects"), shut = fs.readdirSync(root).find((d) => fs.existsSync(path.join(root, d, other + ".chat.json")));
  for (const code of ["EACCES", "EPERM", "EIO"]) {
    let on = true;
    const s = w.store({ fsx: { ...fs, promises: { ...fs.promises, readdir: async (d, o) => { if (on && String(d) === path.join(root, shut)) throw Object.assign(new Error(code), { code }); return fs.promises.readdir(d, o); } } } });
    const l = await s.run({ op: "list" });
    assert.deepEqual([l.ok, l.chats.map((c) => c.id), l.unread, l.damaged], [true, [id], [shut], []], code);
    const st = await s.run({ op: "state", id: other }); assert.equal(st.ok, false); assert.equal(st.code, "read"); assert.match(st.error, /could not be read/);
    assert.equal((await s.run({ op: "state", id })).state, "kept");
    const made = "local-" + code.toLowerCase().padEnd(8, "0"); assert.equal((await s.run({ op: "create", id: made, project: w.meta(made) })).ok, true); await s.run({ op: "remove", id: made });
    on = false; const again = await s.run({ op: "list" }); assert.equal(again.chats.length, 2); assert.equal(again.unread, undefined); assert.equal((await s.run({ op: "state", id: "local-none0000" })).state, "none");
  }
});
