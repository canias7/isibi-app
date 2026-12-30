// A RUNNER KILLED OUTRIGHT LEAVES NOTHING RUNNING (2026-12-30): its commands, each in a group of its own, end too; nobody else's.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { makeLocal, endLeftOf } = require("../local.js");
const { makeFolders } = require("../folders.js");
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f) => { for (let i = 0; i < 100; i++) { if (await f()) return true; await new Promise((ok) => setTimeout(ok, 50)); } return false; };

test("KR1: a chat's runner killed outright: the server it had started ends too, and another chat's goes on", { skip: process.platform === "win32" }, async (t) => {
  const d = realpathSync.native(mkdtempSync(join(tmpdir(), "coder-kr-"))), home = join(d, "home"), folder = join(home, "shop"); mkdirSync(folder, { recursive: true });
  t.after(() => rmSync(d, { recursive: true, force: true }));
  const script = join(d, "runner.mjs");
  writeFileSync(script, 'import { spawn } from "node:child_process";\nconst c = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: "ignore", env: { ...process.env, GOFARTHER_CODER_PID: String(process.pid) } }); c.unref();\nprocess.on("message", (m) => { if (m.type === "init") process.send({ type: "ready", folder: m.folder, shell: "bash" }); if (m.type === "call") process.send({ type: "reply", id: m.id, status: 200, body: { ok: true, runner: process.pid, left: c.pid } }); });\n');
  const folders = makeFolders({ file: join(d, "f.json"), home }); folders.add(folder); folders.trust(folder);
  const local = makeLocal({ server: "https://gofarther.dev", script, execPath: process.execPath, folders, installFile: join(d, "i.json"), fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
  await local.signin({ token: "t" });
  const of = async (chat) => { await local.start({ chat, folder }); return (await local.call({ chat, method: "GET", path: "/bgstate" })).body; };
  const one = await of("local-kra1"), two = await of("local-krb1");
  t.after(() => { local.stopAll(); for (const x of [one, two]) try { process.kill(-x.left, "SIGKILL"); } catch { /* gone */ } });
  assert.deepEqual([alive(one.left), alive(two.left)], [true, true]);
  process.kill(one.runner, "SIGKILL");
  assert.ok(await until(() => !alive(one.left)), "the killed runner's server went on running");
  assert.equal(alive(two.left), true);
  assert.match((await local.call({ chat: "local-kra1", method: "GET", path: "/bgstate" })).body.error, /Coder stopped on this computer \(SIGKILL\)/);
});

test("KR2: each system's process list is asked its own way, whole numbers only, and Windows is not asked", async () => {
  const seen = [], list = "  10  10 node a GOFARTHER_CODER_PID=77 X=1\n  11  10 sh GOFARTHER_CODER_PID=77\n  12  12 node b GOFARTHER_CODER_PID=770 X=1\n  13   1 init GOFARTHER_CODER_PID=77 \n";
  const run = (file, args, o, cb) => { seen.push(args[0]); cb(null, list); }, killed = [];
  assert.equal(await endLeftOf(77, "darwin", run, (p, s) => killed.push([p, s])), 1);
  assert.equal(await endLeftOf(77, "linux", run, (p, s) => killed.push([p, s])), 1);
  assert.equal(await endLeftOf(77, "win32", run, () => assert.fail()), 0); assert.equal(await endLeftOf(1, "darwin", run, () => assert.fail()), 0);
  assert.deepEqual([seen, killed], [["-axEww", "axeww"], [[-10, "SIGKILL"], [-10, "SIGKILL"]]]);
});
