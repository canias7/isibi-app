// GLOOPY'S FOLDER, ITS ALLOWED FOLDERS, ITS SCHEDULED TASKS AND WHICH GLOOPY A CHAT IS WITH (2026-12-24; gloopy-home.js, scheduled.js,
// chat-store.js). Real files in temp folders; Windows' paths on a made-up disk.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { localChatMeta } from "../../src/coder-local.mjs";

const require = createRequire(import.meta.url);
const { isOn, makeGloopyHome, MARK } = require("../gloopy-home.js"), { makeScheduled } = require("../scheduled.js"), { makeChatStore } = require("../chat-store.js"), { newPassword } = require("../gloopy-pane.js");
const room = () => { const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gl-home-"))), docs = path.join(home, "Documents"); fs.mkdirSync(docs); return { home, docs, file: path.join(home, "gloopy-folders.json"), done: () => fs.rmSync(home, { recursive: true, force: true }) }; };
const make = (r, more = {}) => makeGloopyHome({ file: r.file, home: r.home, documents: () => r.docs, ...more });

test("GF1 off unless turned on: the variable wins over the file, and a broken file is off", () => {
  const r = room(), f = path.join(r.home, "sw.json");
  try {
    assert.equal(isOn({ file: f }), false); fs.writeFileSync(f, "{"); assert.equal(isOn({ file: f }), false); fs.writeFileSync(f, '{"on":true}'); assert.equal(isOn({ file: f }), true);
    assert.equal(isOn({ file: f, env: { GOFARTHER_GLOOPY_LOCAL: "0" } }), false); assert.equal(isOn({ env: { GOFARTHER_GLOOPY_LOCAL: "1" } }), true);
    assert.equal(make(r, { on: false }).ensure(), ""); assert.deepEqual(fs.readdirSync(r.docs), []);
  } finally { r.done(); }
});
test("GF2 a folder named Gloopy that is already there is left alone; its own is made again where it was, and kept when Documents is gone", () => {
  const r = room();
  try {
    fs.mkdirSync(path.join(r.docs, "Gloopy")); fs.writeFileSync(path.join(r.docs, "Gloopy", "mine.txt"), "x");
    const g = make(r), f = g.ensure();
    assert.equal(f, path.join(r.docs, "Gloopy 2")); assert.ok(fs.existsSync(path.join(f, MARK))); assert.deepEqual(fs.readdirSync(path.join(r.docs, "Gloopy")), ["mine.txt"]);
    assert.equal(make(r).ensure(), f, "the same one at the next start"); assert.equal(g.is(f), true); assert.equal(g.is(path.join(r.docs, "Gloopy")), false); assert.equal(g.is(path.join(f, "sub")), false);
    fs.rmSync(f, { recursive: true }); assert.equal(g.ensure(), f);
    fs.rmSync(f, { recursive: true }); assert.equal(make(r, { documents: () => "" }).ensure(), f, "where it was, first");
  } finally { r.done(); }
  const n = room(); try { assert.equal(make(n, { documents: () => "" }).ensure(), path.join(n.home, "Gloopy")); } finally { n.done(); }
});
test("GF3 allowed for good: never a disk, the home folder or one refused by the check; listed, kept, and taken back, also when it is gone", async () => {
  const r = room(), t = path.join(r.docs, "Taxes"), no = path.join(r.home, "secret"); fs.mkdirSync(t); fs.mkdirSync(no);
  try {
    const g = make(r, { check: async (d) => d !== no }); g.ensure();
    for (const d of [r.home, path.dirname(r.home), path.parse(r.home).root, no, "Documents", path.join(r.docs, "not-there")]) assert.equal(await g.allow(d), false, d);
    assert.equal(await g.allow(t), true); assert.equal(await g.allow(t + path.sep), true); assert.deepEqual(make(r).allowed(), [t]);
    fs.rmSync(t, { recursive: true }); assert.deepEqual(g.allowed(), []); assert.deepEqual(g.view().allowed.map((x) => [x.label, x.missing]), [["~" + path.sep + path.join("Documents", "Taxes"), true]]);
    assert.equal(g.remove(t), true); assert.deepEqual(g.view().allowed, []);
  } finally { r.done(); }
});
test("GF3b the home folder told by another name (a link, a short name) is refused all the same, and so is what holds it", async () => {
  const r = room(), link = r.home + "-link"; fs.symlinkSync(r.home, link, "junction");
  try {
    const g = make(r, { home: link });
    for (const d of [link, r.home, path.dirname(r.home)]) assert.equal(await g.allow(d), false, d);
    assert.equal(await g.allow(r.docs), true); assert.equal(g.view().allowed[0].label, "~" + path.sep + "Documents");
  } finally { fs.unlinkSync(link); r.done(); }
});
test("GF4 Windows: letters' case and a slash at the end make no second folder; a disk and the home folder are refused", async () => {
  const dirs = new Set(["c:\\", "c:\\users", "c:\\users\\ana", "d:\\", "d:\\onedrive\\documents", "d:\\photos"]), files = new Map(), k = (p) => (String(p).length > 3 ? String(p).replace(/\\+$/, "") : String(p)).toLowerCase(), miss = () => Object.assign(new Error("x"), { code: "ENOENT" });
  const st = (p) => { if (dirs.has(k(p))) return { isDirectory: () => true, isFile: () => false, isSymbolicLink: () => false }; if (files.has(k(p))) return { isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false }; throw miss(); };
  const r = room();
  const fake = { ...fs, statSync: st, lstatSync: st, realpathSync: (p) => p, mkdirSync: (p) => { if (dirs.has(k(p))) throw Object.assign(new Error("x"), { code: "EEXIST" }); dirs.add(k(p)); }, writeFileSync: (p, t) => { files.set(k(p), t); } };
  try {
    const g = makeGloopyHome({ file: r.file, home: "C:\\Users\\Ana", documents: () => "D:\\OneDrive\\Documents", paths: path.win32, fs: fake }), f = g.ensure();
    assert.equal(f, "D:\\OneDrive\\Documents\\Gloopy"); assert.ok(g.is("d:\\onedrive\\documents\\GLOOPY\\"));
    assert.equal(await g.allow("D:\\Photos"), true); assert.equal(await g.allow("d:\\photos\\"), true); assert.equal(g.view().allowed.length, 1);
    for (const d of ["D:\\", "C:\\Users\\Ana", "c:\\users\\ANA\\", "C:\\Users"]) assert.equal(await g.allow(d), false, d);
  } finally { r.done(); }
});
test("GF5 its scheduled tasks stay in its folder and are its own; Coder's chats neither see, change nor make one there", () => {
  const r = room(), g = path.join(r.docs, "Gloopy"), shop = path.join(r.docs, "shop"); fs.mkdirSync(g); fs.mkdirSync(shop);
  try {
    const s = makeScheduled({ dataFile: path.join(r.home, "tasks.json"), home: r.home }), is = (f) => f === g;
    const ask = (only, op, args) => s.fromChat({ op, folder: only ? g : shop, args, only, gloopy: is });
    let a = ask(true, "create", { taskId: "mail", prompt: "Look", cronExpression: "0 9 * * *", folder: shop, worktree: true, mode: "plan" }); assert.ok(!a.error, a.error);
    const t = s.list().tasks ? s.list().tasks[0] : s.list()[0]; assert.equal(t.folder, g); assert.notEqual(t.mode, "plan"); assert.ok(!t.worktree);
    a = ask(false, "create", { taskId: "build", prompt: "Build", cronExpression: "0 9 * * *" }); assert.ok(!a.error, a.error);
    assert.match(ask(true, "list").text, /mail/); assert.doesNotMatch(ask(true, "list").text, /build/i); assert.doesNotMatch(ask(false, "list").text, /mail/);
    assert.match(ask(false, "update", { taskId: "mail", prompt: "Other" }).error, /No scheduled task/); assert.match(ask(true, "update", { taskId: "build", prompt: "Other" }).error, /No scheduled task/);
    assert.match(ask(false, "create", { taskId: "x", prompt: "x", cronExpression: "0 9 * * *", folder: g }).error, /Gloopy's/); assert.ok(ask(false, "update", { taskId: "build", folder: g }).error);
  } finally { r.done(); }
});
test("GF6 which Gloopy a kept chat is with: cleaned, changed later, and its own memory goes with it", async () => {
  const r = room(), g = path.join(r.docs, "Gloopy"); fs.mkdirSync(g);
  try {
    const s = makeChatStore({ home: r.home, owner: () => "a".repeat(24) }), meta = { ...localChatMeta("local-g1", { folder: g, computer: "Mac", computerId: "c".repeat(32) }), kept: "computer" };
    let x = await s.run({ op: "create", id: "local-g1", project: meta, gloopy: { name: " Rosa\n", job: "Orders", look: { shape: "<b>", color: "red" }, extra: 1 } });
    { const { made, ...g1 } = x.project.gloopy; assert.ok(made > 0); assert.deepEqual(g1, { name: "Rosa", job: "Orders", look: { shape: "round", color: "red" } }); } assert.equal(x.project.title, "Rosa");
    x = await s.run({ op: "gloopy", id: "local-g1", set: { name: "Max" } }); assert.deepEqual([x.project.title, x.project.gloopy.job], ["Max", "Orders"]);
    assert.equal((await s.run({ op: "gloopy", id: "local-g1", set: { name: " " } })).ok, false);
    x = await s.run({ op: "list" }); assert.equal(x.chats[0].gloopy.name, "Max");
    const root = path.join(r.home, ".coder", "projects"), own = path.join(root, fs.readdirSync(root)[0], "memory", "mine-local-g1.md"); fs.mkdirSync(path.dirname(own), { recursive: true }); fs.writeFileSync(own, "- likes tea");
    { const gone = await s.run({ op: "remove", id: "local-g1" }); assert.deepEqual([gone.ok, gone.gloopy], [true, true], "the app removes the rest of its files at once"); } assert.equal(fs.existsSync(own), false);
    await s.run({ op: "create", id: "local-c1", project: { ...meta, id: "local-c1" } }); assert.equal((await s.run({ op: "gloopy", id: "local-c1", set: { name: "A" } })).ok, false);
  } finally { r.done(); }
});
test("GF8 it greets first: its first messages are kept with it from the start, the last one is its line in the list, and Keep chats for never takes it", async () => {
  const r = room(), g = path.join(r.docs, "Gloopy"); fs.mkdirSync(g);
  try {
    let t = 1e12; const s = makeChatStore({ home: r.home, owner: () => "a".repeat(24), now: () => t }), meta = (id) => ({ ...localChatMeta(id, { folder: g, computer: "Mac", computerId: "c".repeat(32) }), kept: "computer", at: t });
    let x = await s.run({ op: "create", id: "local-g1", project: meta("local-g1"), gloopy: { name: "Money" }, events: [{ at: t, type: "text", text: "Hi! I'm **Money**", hello: true }, { no: "type" }], messages: [{ role: "user", appNote: true, content: "(Note)" }, { content: "x" }] }); assert.equal(x.ok, true, x.error);
    x = await s.run({ op: "read", id: "local-g1" }); assert.deepEqual([x.events.map((e) => e.type), x.messages.map((m) => m.role)], [["text"], ["user"]]);
    x = await s.run({ op: "list" }); assert.match(x.chats[0].last, /Hi! I'm/);
    await s.run({ op: "create", id: "local-c1", project: meta("local-c1") }); t += 400 * 864e5;
    await s.sweep({ keep: 7, asked: true }); assert.deepEqual((await s.run({ op: "list" })).chats.map((c) => c.id), ["local-g1"]);
  } finally { r.done(); }
});
test("GF9 a scheduled job belongs to one Gloopy: the run names its chat, another Gloopy neither sees nor changes it, and Coder's chats never do", () => {
  const r = room(), g = path.join(r.docs, "Gloopy"); fs.mkdirSync(g);
  try {
    const runs = [], s = makeScheduled({ dataFile: path.join(r.home, "tasks.json"), home: r.home, deliver: (x) => { runs.push(x); return true; } }), is = (f) => f === g, ask = (chat, op, args) => s.fromChat({ op, folder: g, args, only: true, gloopy: is, chat });
    assert.ok(!s.create({ name: "mail", description: "Mail", prompt: "Look at my mail", folder: g, schedule: { kind: "daily", time: "08:00" }, gloopy: "local-money" }).error);
    assert.equal(s.list()[0].gloopy, "local-money"); assert.match(ask("local-money", "list").text, /mail/i); assert.doesNotMatch(ask("local-other", "list").text, /mail/i); assert.ok(ask("local-other", "update", { taskId: "mail", prompt: "x" }).error);
    s.runNow("mail"); assert.equal(runs[0] && runs[0].gloopy, "local-money"); assert.ok(!ask("local-other", "create", { taskId: "post", prompt: "Look", cronExpression: "0 9 * * *" }).error); assert.equal(s.list().find((t) => t.name === "post").gloopy, "local-other");
  } finally { r.done(); }
});
test("GF7 a new account's password is strong and new each time", () => {
  const all = new Set(); for (let i = 0; i < 50; i++) { const p = newPassword(20, true); assert.equal(p.length, 20); for (const k of [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/]) assert.match(p, k); all.add(p); } assert.equal(all.size, 50);
  assert.match(newPassword(8, false), /^[A-Za-z0-9]{12}$/);
});
