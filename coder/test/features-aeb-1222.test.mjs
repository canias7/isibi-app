// ACTIVITY, ENVIRONMENTS AND THE BACKGROUND WINDOW AT THEIR LIMITS, behind the page (2026-12-22; the page's own side is
// features-aeb-page-1222.test.mjs). No AI call, no network; every secret value here is made up.
// AEB1 environments: nothing dropped without a word: the limits of the variables box and the folders, each at and past its edge;
//      a reason never holds a word of the line
// AEB2 the environments' file: a write that fails is said; a damaged file is put aside, not written over; an unreadable one is
//      never replaced
// AEB3 a chat already started keeps its folders and network access through an edit, a delete and a restart; its variables follow
//      the environment; a new chat of a deleted one is refused
// AEB4 over 1,000 chats: one with an environment is not forgotten before the plain ones
// AEB5 a finished command's output is still there after its job is forgotten (3 hours), and goes with its row past 50
// AEB6 the environment's secret values never show in an output; plain values do
// AEB7 activity past the newest 2,000: the older blocked and asked lines are given too; nothing extra under the limit
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createServer } from "node:http";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { makeEnvs } = require("../desktop/envs.js");
const { makeFolders } = require("../desktop/folders.js");
const { makeLocal } = require("../desktop/local.js");
const AC = await import("../container/coder-activity.mjs");
const S = await import("../container/server.mjs");

const box = (n = 3) => {
  const top = realpathSync.native(mkdtempSync(join(tmpdir(), "aeb-"))), home = join(top, "home"); mkdirSync(home);
  const dirs = Array.from({ length: n }, (_, i) => { const p = join(home, "p" + i); mkdirSync(p); return p; });
  const folders = makeFolders({ file: join(top, "local-folders.json"), home });
  for (const p of dirs) { folders.add(p); folders.trust(p); }
  const file = join(top, "local-envs.json");
  return { top, dirs, folders, file, envs: () => makeEnvs({ file, folders }) };
};

test("AEB1 the variables box and the folders: at the limit saved whole, past it refused with a reason that never repeats the line", () => {
  const { dirs, envs } = box(21), E = envs();
  const save = (vars, folders = [dirs[0]]) => E.save({ name: "A", folders, vars });
  const no = (vars, re, folders) => { let why = ""; try { save(vars, folders); } catch (e) { why = e.message; } assert.match(why, re); assert.doesNotMatch(why, /s3cret/); };
  assert.equal(save("# note\n\nA=1\n  B = x=y \nEMPTY=\nPATH=/mine\n_x9=“é”").varNames.join(), "A,B,EMPTY,_x9");
  no("A=1\n\ns3cret-only", /^Line 3 of the variables is not KEY=value/);
  no("export TOKEN=s3cret", /^Line 1 of the variables: leave out “export”/);
  no("9A=s3cret", /^Line 1/); no("MY-KEY=s3cret", /^Line 1/); no("=s3cret", /^Line 1/);
  assert.equal(save("A=" + "v".repeat(32_000)).varNames.length, 1);
  no("OK=1\nA=" + "v".repeat(32_001), /^Line 2 of the variables is too long: .*32,000/);
  assert.equal(save(Array.from({ length: 500 }, (_, i) => "K" + i + "=1").join("\n") + "\n").varNames.length, 500);
  no(Array.from({ length: 501 }, (_, i) => "K" + i + "=1").join("\n"), /500 lines at most/);
  no(Array.from({ length: 3 }, (_, i) => "K" + i + "=" + "v".repeat(22_000)).join("\n"), /64,000 characters at most/);
  assert.equal(save("", dirs.slice(0, 20)).folders.length, 20);
  no("", /20 folders at most/, dirs);
  while (E.list().length < 50) save("");
  no("", /too many environments/);
});

test("AEB2 a write that fails is said; a damaged file is put aside; one that can't be read is never replaced", () => {
  const { dirs, envs, file } = box();
  const e = envs().save({ name: "Shop", folders: [dirs[0]], vars: "A=1" });
  mkdirSync(file + ".part"); // (no write works)
  assert.throws(() => envs().save({ name: "New", folders: [dirs[0]] }), /could not be saved/);
  assert.throws(() => envs().save({ id: e.id, name: "Renamed", folders: [dirs[0]] }), /could not be saved/);
  assert.throws(() => envs().remove(e.id), /could not be deleted/);
  assert.equal(envs().list()[0].name, "Shop");
  rmSync(file + ".part", { recursive: true });
  const cut = readFileSync(file, "utf8").slice(0, -20); writeFileSync(file, cut);
  assert.deepEqual(envs().list(), []);
  envs().save({ name: "After", folders: [dirs[0]] });
  assert.equal(readFileSync(file + ".damaged", "utf8"), cut, "what was there is kept beside it");
  assert.deepEqual(envs().list().map((x) => x.name), ["After"]);
  rmSync(file); mkdirSync(file); // (there, and can't be read)
  assert.throws(() => envs().save({ name: "X", folders: [dirs[0]] }), /could not be saved/);
  assert.equal(envs().remove.length, 1); assert.throws(() => envs().remove(e.id), /could not be deleted/);
});

test("AEB3 a chat already started keeps its folders and network through an edit, a delete and a restart; the variables follow; a new chat of a deleted one is refused", async () => {
  const { top, dirs, folders, envs } = box(3), E = envs(), inits = [];
  const spawn = () => { const c = new EventEmitter(); c.pid = 0; c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => {}; c.disconnect = () => {}; c.send = (m) => { if (m.type === "init") { inits.push(m); setImmediate(() => c.emit("message", { type: "ready", folder: m.folder, shell: "bash", ...(m.network ? { net: m.network.mode } : {}) })); } return true; }; return c; };
  const app = async () => { const l = makeLocal({ server: "https://gofarther.test", script: "/x.mjs", folders, envs: envs(), installFile: join(top, "i.json"), spawn, platform: "linux", fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { headers: { "content-type": "application/json" } }) }); await l.signin({ token: "t" }); return l; };
  const e = E.save({ name: "Shop", folders: [dirs[0], dirs[1]], vars: "K=one", network: { mode: "limited", sites: ["example.com"] } });
  await (await app()).start({ chat: "loc-a1", folder: dirs[0], env: e.id });
  E.save({ id: e.id, name: "Shop 2", folders: [dirs[2]], vars: "K=two", network: { mode: "full" } });
  E.save({ id: e.id, name: "Shop 3", folders: [dirs[1]], vars: "K=three", network: { mode: "none" } });
  let l = await app(); // (the app opened again)
  await l.start({ chat: "loc-a1", folder: dirs[0] }); await l.start({ chat: "loc-b1", folder: "", env: e.id });
  const pick = (m) => [m.folder, m.extra, m.vars, m.network && m.network.mode, m.network && m.network.sites];
  assert.deepEqual(pick(inits[1]), [dirs[0], [dirs[1]], { K: "three" }, "limited", ["example.com"]], "as it was started; the variables as they are now");
  assert.deepEqual(pick(inits[2]), [dirs[1], [], { K: "three" }, "none", []], "a new chat has the changes");
  E.remove(e.id); assert.equal(E.remove(e.id), false, "twice: nothing more");
  l = await app(); await l.start({ chat: "loc-a1", folder: dirs[0] }); await l.start({ chat: "loc-b1", folder: dirs[1] });
  assert.deepEqual(pick(inits[3]), [dirs[0], [dirs[1]], {}, "limited", ["example.com"]], "goes on, still limited, without the variables");
  assert.deepEqual(pick(inits[4]), [dirs[1], [], {}, "none", []]);
  assert.throws(() => l.start({ chat: "loc-c1", folder: "", env: e.id }), /gone/);
  assert.doesNotMatch(readFileSync(join(top, "local-envs.json"), "utf8"), /three/, "no copy of a deleted environment's values");
});

test("AEB4 over 1,000 chats: the plain ones are forgotten first", () => {
  const { dirs, envs, file } = box(), E = envs(), e = E.save({ name: "Shop", folders: [dirs[0]], network: { mode: "none" } });
  E.remember("loc-first", { env: e.id });
  const s = JSON.parse(readFileSync(file, "utf8")); for (let i = 0; i < 999; i++) s.chats["loc-n" + i] = { env: "", worktree: false }; writeFileSync(file, JSON.stringify(s));
  E.remember("loc-last", { env: "" });
  assert.equal(E.chat("loc-first") && E.chat("loc-first").env, e.id); assert.ok(E.chat("loc-last")); assert.equal(E.chat("loc-n0"), null);
});

const serve = async (fn) => { const top = mkdtempSync(join(tmpdir(), "aeb-s-")), d = (n) => { const p = join(top, n); mkdirSync(p); return p; }; const s = createServer(S.createApp({ root: d("w"), stateRoot: d("s"), bgRoot: d("b"), outRoot: d("o"), memRoot: d("m") })); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); try { return await fn(async (p) => (await fetch("http://127.0.0.1:" + s.address().port + p)).json(), top); } finally { s.closeAllConnections(); await new Promise((ok) => s.close(ok)); } };
const PID = 2_100_000_000;
const jobIn = (top, n, text) => { const log = join(top, "bg-" + n + ".log"); writeFileSync(log, text); const j = { project: "aeb-1", id: "job" + n, pid: PID + n, log, command: "npm test", desc: "Tests " + n, cwd: top, at: Date.now(), moved: false, deadline: Infinity, box: false, end: null, told: true, stopping: "" }; S.JOBS.set(j.pid, j); return j; };
test("AEB5 a finished command's output is still there after its job is forgotten, and goes with its row past 50; never another chat's", () => serve(async (get, top) => {
  jobIn(top, 1, "all 12 passed\n"); S.jobEnded(PID + 1, 0);
  S.checkJobs(Date.now() + 25 * 3600_000); assert.equal(S.JOBS.has(PID + 1), false, "forgotten");
  assert.equal((await get("/bgstate?project=aeb-1")).finished.length, 1, "its row stays");
  const o = await get("/bgout?project=aeb-1&id=job1");
  assert.deepEqual([o.ok, o.lines, o.ended && o.ended.code], [true, ["all 12 passed"], 0], JSON.stringify(o));
  assert.equal((await get("/bgout?project=aeb-2&id=job1")).ok, false);
  for (let n = 2; n <= 51; n++) { jobIn(top, n, "x\n"); S.jobEnded(PID + n, 1); }
  assert.equal((await get("/bgstate?project=aeb-1")).finished.length, 50);
  assert.equal((await get("/bgout?project=aeb-1&id=job1")).ok, false, "with its row");
  for (let n = 2; n <= 51; n++) S.JOBS.delete(PID + n);
}));

test("AEB6 the environment's secret values never show in a running or finished command's output; plain values do", () => serve(async (get, top) => {
  S.setLocalEnv({ DB_PASSWORD: "tr0ub4dor-horse", API_URL: "http://localhost:3000", PIN_TOKEN: "7" });
  try {
    jobIn(top, 60, "DB_PASSWORD=tr0ub4dor-horse\nAPI_URL=http://localhost:3000\n7 tests\n");
    const o = await get("/bgout?project=aeb-1&id=job60");
    assert.deepEqual(o.lines, ["DB_PASSWORD=[hidden]", "API_URL=http://localhost:3000", "7 tests"]);
    S.jobEnded(PID + 60, 0); S.JOBS.delete(PID + 60);
    assert.deepEqual((await get("/bgout?project=aeb-1&id=job60")).lines, o.lines);
  } finally { S.setLocalEnv(null); S.JOBS.delete(PID + 60); }
}));

test("AEB7 activity past the limit: older blocked and asked lines come too, and `more`; under it, nothing extra", () => {
  const top = mkdtempSync(join(tmpdir(), "aeb-a-")), file = join(top, "activity.jsonl"), at = (i) => new Date(Date.now() - (5000 - i) * 1000).toISOString();
  AC.appendActivity(file, Array.from({ length: 2500 }, (_, i) => ({ at: at(i), chat: "c1", kind: "command", what: 'say "decision":"blocked" ' + i, decision: i === 3 ? "blocked" : i === 9 ? "asked" : "allowed", by: "rule" })));
  const r = AC.readActivity(file, { limit: 2000 });
  assert.equal(r.items.length, 2000); assert.equal(r.more, true); assert.deepEqual(r.older.map((x) => x.decision), ["asked", "blocked"]);
  const all = AC.readActivity(file, { limit: 2500 }); assert.equal(all.items.length, 2500); assert.equal("more" in all, false);
  assert.ok(existsSync(file)); rmSync(top, { recursive: true, force: true }); void path;
});
