// The desktop app's own limits, each at its edge: below, at, over and far over, missing, empty and of the wrong kind.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { makeChatStore, keptSteps, keptMessages } = require("../chat-store.js"), { makeSessionCrons } = require("../session-crons.js"), { makeSentFiles } = require("../sent-files.js"), { makeEnvs, siteProblem } = require("../envs.js"), { makeFolders } = require("../folders.js");
const { makeChatRetention } = require("../chat-retention.js"), { windowBounds } = require("../window-state.js"), { makeGloopyHome } = require("../gloopy-home.js"), { makeSignins } = require("../gloopy-signins.js"), { makeLocal } = require("../local.js"), { keyAskOf } = require("../key.js"), { readLaunch, checkConfig } = require("../desk.js"), { makeHandoff } = require("../cloud-handoff.js");
const room = (t) => { const d = fs.realpathSync.native(fs.mkdtempSync(join(tmpdir(), "h19-lim-"))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const ODD = [undefined, null, "", 0, -1, NaN, true, {}, [], "\0"];
const ID = "local-abcd1234", OWNER = "a".repeat(24);
async function chat(t) { const home = room(t), folder = join(home, "work"); fs.mkdirSync(folder); const s = makeChatStore({ home, owner: () => OWNER }), run = (op, o = {}) => s.run({ op, id: ID, ...o }); assert.equal((await run("create", { project: { id: ID, where: "local", folder, at: 1 } })).ok, true); return { home, folder, run, s }; }

test("H19 limits: a chat's id, name, goal and auto-compact size", async (t) => {
  const { run, folder, s } = await chat(t);
  for (const [id, ok] of [["abc", true], ["ab", false], ["a".repeat(41), true], ["a".repeat(42), false], ["A-bc", false], ["-abc", false], ["../abc", false], ["priv-" + "a".repeat(16), false]]) assert.equal((await s.run({ op: "create", id, project: { id, where: "local", folder } })).ok, ok, id);
  for (const id of ODD) { const r = await s.run({ op: "read", id }); assert.equal(r.ok, false); assert.ok(r.error); }
  for (const op of [undefined, "", "constructor", "__proto__", {}, "nope"]) assert.equal((await s.run({ op, id: ID })).ok, false);
  for (const [n, ok] of [[0, false], [1, true], [79, true], [80, true], [81, false], [5000, false]]) assert.equal((await run("rename", { title: "😀".repeat(n) })).ok, ok, "name of " + n);
  for (const x of ODD.filter((v) => typeof v !== "string" || !v.trim())) { const r = await run("rename", { title: x }); if (r.ok) assert.fail("a name from " + String(x)); }
  for (const [n, ok] of [[1, true], [3999, true], [4000, true], [4001, false], [1e6, false]]) { const r = await run("goal", { condition: "g".repeat(n) }); assert.equal(r.ok, ok, "goal " + n); if (!ok) assert.match(r.error, /up to 4,000 characters/); }
  assert.equal((await run("goal", { condition: "   " })).ok, false);
  for (const [v, ok] of [[99999, false], [100000, true], [100001, true], [1000000, true], [1000001, true], ["100k", true], ["1m", true], ["1.1m", true], ["auto", true], [-5, false], ["lots", false]]) { const r = await run("autocompact", { value: v }); assert.equal(r.ok, ok, String(v) + " " + r.error); if (!ok) assert.ok(r.error.length > 10); }
  assert.equal((await run("autocompact", { value: 5e6 })).project.autoCompactWindow, 1000000, "more than the largest is the largest, and the answer says so");
});

test("H19 limits: a chat's kept steps and messages, side questions and cards", async (t) => {
  const st = (n) => Array.from({ length: n }, (_, i) => ({ type: "text", text: String(i) }));
  for (const [n, len, said] of [[3999, 3999, false], [4000, 4000, false], [4001, 4000, true], [9000, 4000, true]]) { const k = keptSteps(st(n - 1), st(1)); assert.equal(k.length, len); assert.equal(k[0].trimmed === true, said); if (said) assert.match(k[0].text, /last 4,000 steps/); }
  const m = (n) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: String(i) }));
  assert.equal(keptMessages(m(6000)).length, 6000); const cut = keptMessages(m(6001)); assert.equal(cut[0].role, "user"); assert.equal(cut.at(-1).content, "6000"); assert.ok(cut.length >= 5999);
  const { run } = await chat(t);
  for (let i = 0; i < 21; i++) assert.equal((await run("btw", { row: { q: "q" + i, a: "a" } })).ok, true);
  const th = (await run("btw")).thread; assert.equal(th.length, 20); assert.equal(th.at(-1).q, "q20");
  for (const row of [{ q: 1, a: "a" }, { q: "q" }, "x", []]) assert.equal((await run("btw", { row })).ok, false, JSON.stringify(row));
  for (const [card, ok] of [["c", true], ["c".repeat(120), true], ["c".repeat(121), false], ["", false], ["__proto__", false], ["a b", false]]) assert.equal((await run("card", { card, want: { added: ["x"] } })).ok, ok, card);
  assert.equal((await run("save", { body: { events: "x", messages: 4 } })).ok, true); assert.equal((await run("save", {})).ok, true);
  assert.equal((await run("lines", { list: Array.from({ length: 101 }, (_, i) => ({ type: "note", nid: "n" + i })) })).added.length, 100);
  const big = await run("save", { body: { events: [{ type: "text", text: "x".repeat(5e6) }], messages: m(3) } }); assert.equal(big.ok, true); assert.equal((await run("read")).events.at(-1).text.length, 5e6);
});

test("H19 limits: timed prompts kept for 500 chats and 50 in each, and the chat in use is never the one let go", (t) => {
  const file = join(room(t), "c.json"), c = makeSessionCrons({ file }), job = (i, more = {}) => ({ id: i.toString(16).padStart(8, "0"), cron: "0 9 * * *", prompt: "p" + i, next: 5, at: 1, ...more });
  for (const [n, k] of [[0, 0], [49, 49], [50, 50], [51, 50]]) assert.equal(c.save("chat-x", Array.from({ length: n }, (_, i) => job(i))).kept, k);
  for (const x of ODD) { assert.equal(c.save("chat-x", x).kept, 0); assert.equal(c.save("chat-x", [x]).kept, 0); }
  assert.equal(c.save("chat-x", [job(1, { prompt: "p".repeat(4000) })]).kept, 1); assert.equal(c.load()["chat-x"][0].prompt.length, 4000);
  for (const bad of [{ id: "x" }, { cron: "* * *" }, { prompt: " " }, { next: "soon" }]) assert.equal(c.save("chat-x", [job(1, bad)]).kept, 0, JSON.stringify(bad));
  for (const id of ["", "a b", "x".repeat(121), "../x"]) assert.ok(c.save(id, [job(1)]).error, id); assert.equal(c.save("x".repeat(120), []).ok, true);
  for (let i = 0; i < 500; i++) c.save("chat-" + i, [job(i)]);
  c.save("chat-0", [job(0), job(7)]); c.save("chat-new", [job(1)]);
  const all = c.load(); assert.equal(Object.keys(all).length, 500); assert.equal((all["chat-0"] || []).length, 2, "changed a moment ago"); assert.ok(all["chat-new"]); assert.equal(all["chat-1"], undefined);
});

test("H19 limits: files a chat sent: 500 a chat, 2,000 chats, 20 MB shown, 100 looked at, paths of 4,096", (t) => {
  const d = room(t), f = makeSentFiles({ file: join(d, "s.json") }), at = (n) => join(d, "f" + n + ".png");
  f.add("chat-a", Array.from({ length: 501 }, (_, i) => at(i))); assert.equal(f.allowed({ chat: "chat-a", path: at(0) }), ""); assert.equal(f.allowed({ chat: "chat-a", path: at(500) }), at(500));
  for (const [n, ok] of [[4096, true], [4097, false]]) assert.equal(f.add("chat-b", ["/" + "p".repeat(n - 1)]), ok || process.platform === "win32");
  for (const x of ODD) assert.equal(f.add("chat-b", [x]), false); assert.equal(f.add("chat-b", ["rel.png"]), false);
  for (const [n, ok] of [[20 * 1048576, true], [20 * 1048576 + 1, false]]) { fs.writeFileSync(at("big"), ""); fs.truncateSync(at("big"), n); f.add("chat-c", [at("big")]); const r = f.read({ chat: "chat-c", path: at("big") }); assert.equal(r.ok, ok); if (!ok) assert.match(r.error, /over 20 MB/); }
  assert.equal(Object.keys(f.check({ chat: "chat-a", paths: Array.from({ length: 200 }, (_, i) => at(i + 300)) }).paths).length, 100);
  const g = makeSentFiles({}); for (let i = 0; i < 2000; i++) g.add("chat-" + i, [at(i)]); g.add("chat-0", [at("x")]); g.add("chat-new", [at("y")]);
  assert.ok(g.allowed({ chat: "chat-0", path: at("x") }), "the chat that sent one a moment ago"); assert.equal(g.allowed({ chat: "chat-1", path: at(1) }), "");
});

test("H19 limits: environments: 50 of them, 20 folders, 500 lines, 64,000 characters, a value of 32,000, 200 sites, a site of 253", (t) => {
  const d = room(t), fo = Array.from({ length: 21 }, (_, i) => join(d, "f" + i)), e = makeEnvs({ file: join(d, "e.json"), folders: { isTrusted: (p) => fo.includes(p), show: (p) => p } }), one = { name: "n", folders: [fo[0]] }, no = (o, re) => assert.throws(() => e.save({ ...one, ...o }), re);
  const id = e.save(one).id, ok = (o) => e.save({ ...one, id, ...o });
  no({ name: "" }, /name/); no({ name: "  " }, /name/); no({ folders: [] }, /folder/); no({ folders: "x" }, /folder/); ok({ folders: fo.slice(0, 20) }); no({ folders: fo }, /20 folders at most/); no({ folders: ["/etc"] }, /trusted/);
  ok({ vars: Array(500).fill("A=1").join("\n") }); no({ vars: Array(501).fill("A=1").join("\n") }, /500 lines at most/);
  ok({ vars: "A=" + "v".repeat(32000) }); no({ vars: "A=" + "v".repeat(32001) }, /32,000 characters/);
  const wide = (n) => "A=" + "v".repeat(31997) + "\nB=" + "v".repeat(n - 32002); assert.equal(wide(64000).length, 64000); ok({ vars: wide(64000) }); no({ vars: wide(64001) }, /64,000 characters/);
  ok({ vars: "K".repeat(200) + "=1" }); no({ vars: "K".repeat(201) + "=1" }, /not KEY=value/); no({ vars: "nothing" }, /Line 1/); ok({ vars: "" });
  const sites = (n) => ({ network: { mode: "limited", sites: Array.from({ length: n }, (_, i) => "s" + i + ".example.com") } }); ok(sites(200)); no(sites(201), /200 sites/); no(sites(0), /at least one site/);
  const host = (n) => { let s = ("a".repeat(63) + ".").repeat(4).slice(0, n); return s.replace(/\.$/, "a"); }; assert.equal(siteProblem(host(253)), ""); assert.match(siteProblem(host(254)), /not a site/); assert.match(siteProblem("a".repeat(64) + ".com"), /not a site/);
  for (let i = 1; i < 50; i++) e.save({ ...one, name: "n" + i }); no({}, /too many environments/); assert.equal(e.list().length, 50); assert.equal(ok({ name: "again" }).name, "again", "one that is there can still be changed");
  // The worktree settings.
  const st = (o) => e.setSettings(o); assert.throws(() => st({ worktreeLocation: "rel" }), /full folder path/); assert.equal(st({ branchPrefix: "p".repeat(60) }).branchPrefix.length, 60); assert.throws(() => st({ branchPrefix: "p".repeat(61) }), /60/);
  assert.equal(st({ worktreeLocation: "/" + "w".repeat(999) }).worktreeLocation.length, 1000); assert.throws(() => st({ worktreeLocation: "/" + "w".repeat(1000) }), /1,000/);
});

test("H19 limits: chats an environment is remembered for: 1,000, those with one last to go", (t) => {
  const d = room(t), e = makeEnvs({ file: join(d, "e.json"), folders: { isTrusted: () => true, show: (p) => p } });
  e.remember("chat-first", { worktree: true }); for (let i = 0; i < 1000; i++) e.remember("chat-" + i, {}); assert.equal(e.chat("chat-first").worktree, true); assert.equal(e.chat("chat-0"), null); assert.ok(e.chat("chat-999"));
});

test("H19 limits: the folder list keeps 2,000, and Keep chats for never takes a chat because the list was cut", (t) => {
  const d = room(t), home = join(d, "home"); fs.mkdirSync(home); const f = makeFolders({ file: join(d, "l.json"), home, isDir: () => true });
  for (let i = 0; i < 6; i++) f.add("/w/" + i); for (const x of ODD) { assert.equal(f.add(x), null); assert.equal(f.trust(x), false); }
  fs.writeFileSync(join(d, "l.json"), JSON.stringify(Array.from({ length: 2000 }, (_, i) => ({ path: "/w/" + i, trusted: true })))); f.add("/w/new"); const kept = JSON.parse(fs.readFileSync(join(d, "l.json"), "utf8")); assert.equal(kept.length, 2000); assert.equal(kept[0].path, "/w/new");
  // 501 pinned; and an account's list longer than the app reads.
  const p = join(home, ".coder", "projects", "x"); fs.mkdirSync(p, { recursive: true }); const old = (id) => { fs.writeFileSync(join(p, id + ".out"), "x"); fs.utimesSync(join(p, id + ".out"), 1, 1); }, pins = Array.from({ length: 501 }, (_, i) => "chat-p" + i);
  old("chat-p500"); const r = makeChatRetention({ file: join(d, "r.json"), home, scratchRoot: "" });
  assert.deepEqual(r.apply({ keep: 30, asked: true, known: [], pinned: pins, deleted: ["chat-p500"] }).forgot, []);
  const long = Array.from({ length: 20001 }, (_, i) => "chat-k" + i); old("chat-k20000"); r.apply({ keep: 30, asked: true, known: long, pinned: [] }); assert.ok(fs.existsSync(join(p, "chat-k20000.out")));
  for (const k of [undefined, 0, 8, "30", null, -7]) assert.equal(r.apply({ keep: k, asked: true, known: [], deleted: [] }).keep, 30);
});

test("H19 limits: the window opens at 960 by 600 or more, on a screen that is there", () => {
  const A = [{ x: 0, y: 0, width: 1920, height: 1080 }], b = (o, a = A) => windowBounds(o, a);
  assert.equal(b({ width: 960, height: 600, x: 0, y: 0 }).width, 960); assert.equal(b({ width: 959, height: 600 }).width, 1280); assert.equal(b({ width: 960, height: 599 }).height, 800); assert.equal(b({ width: 1e9, height: 1e9 }).width, 1920);
  assert.equal(b({ width: 1000, height: 700, x: 1819, y: 0 }).x, 1819); assert.equal(b({ width: 1000, height: 700, x: 99999, y: 0 }).x, undefined);
  for (const o of ODD) assert.deepEqual([b(o).width, b(o).height], [1280, 800]); assert.deepEqual([b({}, [{ x: 0, y: 0, width: 800, height: 500 }]).minWidth, b({}, [{ x: 0, y: 0, width: 800, height: 500 }]).minHeight], [800, 500]); assert.equal(b({}, null).width, 1280);
});

test("H19 limits: Mate's folders always allowed: 200; the sites it is signed in to: 50", async (t) => {
  const d = room(t), home = join(d, "home"), docs = join(home, "Documents"); fs.mkdirSync(docs, { recursive: true }); const g = makeGloopyHome({ on: true, file: join(d, "g.json"), home, documents: () => docs }), dirs = Array.from({ length: 201 }, (_, i) => join(d, "w" + i)); dirs.forEach((x) => fs.mkdirSync(x));
  for (let i = 0; i < 200; i++) assert.equal(await g.allow(dirs[i]), true, String(i)); assert.equal(await g.allow(dirs[200]), false); assert.equal(await g.allow(dirs[0]), true); g.remove(dirs[1]); assert.equal(await g.allow(dirs[200]), true);
  for (const x of [...ODD, home, d, "/"]) assert.equal(await g.allow(x), false, String(x));
  const s = makeSignins({ file: join(d, "s.json"), session: () => null }); for (let i = 0; i < 51; i++) assert.equal(s.note("p", "s" + i + ".example.com", "form"), true); assert.equal(s.list("p").length, 50); assert.equal(s.list("p")[0].site, "s50.example.com"); for (const x of ODD.filter((v) => v !== true && v !== 0 && v !== -1)) assert.equal(s.note("p", x, "form"), false, String(x));
});

test("H19 limits: a security key's request: 64 keys, a challenge of 16 to 1,024", () => {
  const O = "https://shop.example.com", c = (n) => "A".repeat(n), ask = (o) => keyAskOf(O, { challenge: c(20), ...o });
  for (const [n, ok] of [[15, false], [16, true], [1024, true], [1025, false]]) (ok ? assert.doesNotThrow : assert.throws)(() => ask({ challenge: c(n) }));
  for (const [n, ok] of [[0, true], [64, true], [65, false]]) (ok ? assert.doesNotThrow : assert.throws)(() => ask({ allowCredentials: Array.from({ length: n }, () => ({ id: "AA" })) }));
  assert.equal(ask({ timeout: 1 }).request.timeout, 30000); assert.equal(ask({ timeout: 9e9 }).request.timeout, 120000); for (const x of ODD) assert.throws(() => keyAskOf(O, x)); for (const x of ODD) assert.throws(() => keyAskOf(x, { challenge: c(20) }));
});

test("H19 limits: a dev server's port is 1 to 65535, and a launch.json that begins with a byte mark is read", (t) => {
  for (const [port, ok] of [[0, false], [1, true], [65535, true], [65536, false], ["3000", true], ["x", false], [3.5, false], [undefined, true]]) { const r = checkConfig({ name: "dev", runtimeExecutable: "npm", port }); assert.equal(!r.error, ok, String(port)); if (!ok) assert.match(r.error, /1 to 65535/); }
  const d = room(t); fs.mkdirSync(join(d, ".coder")); fs.writeFileSync(join(d, ".coder", "launch.json"), "\uFEFF" + JSON.stringify({ configurations: [{ name: "dev", runtimeExecutable: "npm" }] })); const l = readLaunch(d); assert.deepEqual([l.errors, l.configurations.length], [[], 1]);
});

test("H19 limits: a chat's runner: ids of 3 to 41, only its own routes, and one that never starts is ended", async (t) => {
  const d = room(t), { EventEmitter } = await import("node:events"), spawn = () => Object.assign(new EventEmitter(), { pid: 0, connected: true, send() {} }), l = makeLocal({ server: "https://x.example", script: "x", folders: { isTrusted: () => true }, installFile: join(d, "i.json"), platform: "linux", spawn, startMs: 60, gitChoice: () => null, fetchFn: async () => new Response(JSON.stringify({ credential: "c" })) });
  await l.signin({ token: "t" }); for (const x of [...ODD.filter((v) => v !== true), "ab", "a".repeat(42), "../a"]) assert.throws(() => l.start({ chat: x, folder: d }), /bad chat/);
  const alive = setTimeout(() => {}, 5000); await assert.rejects(l.start({ chat: "loc-1", folder: d }), /took too long to start/); clearTimeout(alive); assert.deepEqual(l.running(), []); assert.equal((await l.call({ chat: "loc-1", path: "/state" })).status, 404);
});

test("H19 limits: what goes to the cloud: 10 MB a file, 40 MB and 5,000 files in all, a name of 255", async (t) => {
  const d = room(t), h = makeHandoff({ trusted: (f) => f, tools: async () => ({ isKeyPath: () => false, secretsIn: () => [] }), git: async () => { throw new Error("no git"); } }), put = (n, size) => { fs.writeFileSync(join(d, n), ""); fs.truncateSync(join(d, n), size); }, look = () => h.look({ folder: d });
  put("at", 10 * 1048576); put("over", 10 * 1048576 + 1); let r = await look(); assert.deepEqual(r.files.map((f) => f.p), ["at"]); assert.match(r.left[0].why, /over 10 MB/);
  put("b", 10 * 1048576); put("c", 10 * 1048576); put("d", 10 * 1048576); r = await look(); assert.equal(r.size, 40 * 1048576); assert.equal(r.big, undefined); put("e", 1); r = await look(); assert.equal(r.big, true); assert.equal((await h.pack({ token: r.token })).ok, false);
  for (const x of fs.readdirSync(d)) fs.rmSync(join(d, x)); for (let i = 0; i < 5000; i++) fs.writeFileSync(join(d, "f" + i), ""); r = await look(); assert.deepEqual([r.count, r.big], [5000, undefined]); fs.writeFileSync(join(d, "g"), ""); assert.equal((await look()).big, true);
});
