// A RUNNER THAT NEVER SAYS IT IS READY (the audit, 2026-12-13): nothing limited its start, so a chat's first message and every
// later call waited for ever. Now it is ended after START_MS, whoever waits is told why in plain words, and the next message
// starts a fresh one.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const { makeLocal, START_MS } = require("../local.js");
const { makeFolders } = require("../folders.js");
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "coder-" + n + "-")));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const waitFor = async (f, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };

function setup(script, startMs) {
  const d = tmp("desk"), home = tmp("home"), folder = join(home, "proj");
  mkdirSync(folder);
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  folders.add(folder); folders.trust(folder);
  let pid = 0;
  const { spawn } = require("node:child_process");
  const local = makeLocal({ server: "https://gofarther.dev", script: join(here, "fixtures", script), execPath: process.execPath, folders, installFile: join(d, "i.json"), startMs, spawn: (...a) => { const c = spawn(...a); pid = c.pid; return c; }, fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
  return { folder, local, pid: () => pid };
}

test("ST1 a runner that never says ready is ended after the limit, with a plain reason; calls say it is not running; the next start is a fresh one", async () => {
  assert.equal(START_MS, 120_000);
  const { folder, local, pid } = setup("runner-silent.mjs", 400);
  await local.signin({ token: "t", proof: "p" });
  const t0 = Date.now();
  await assert.rejects(local.start({ chat: "loc-slow1", folder }), /Coder took too long to start on this computer\. Send your message again\./);
  assert.ok(Date.now() - t0 < 5000);
  assert.deepEqual(local.running(), [], "forgotten");
  assert.ok(await waitFor(() => !alive(pid())), "and its process is ended");
  const r = await local.call({ chat: "loc-slow1", method: "GET", path: "/state" });
  assert.equal(r.status, 404); assert.equal(r.body.notRunning, true);
  assert.match(r.body.error, /took too long to start/);
  assert.doesNotMatch(r.body.error, /Claude|Anthropic/);
  // (A second start is a new process, not the old wait.)
  const first = pid();
  const again = local.start({ chat: "loc-slow1", folder });
  assert.notEqual(pid(), first);
  await assert.rejects(again, /took too long/);
  local.stopAll();
});

test("ST2 a runner that is ready in time is left alone after the limit has passed", async () => {
  const { folder, local, pid } = setup("runner.mjs", 1500);
  await local.signin({ token: "t", proof: "p" });
  const st = await local.start({ chat: "loc-fine1", folder });
  assert.equal(st.ok, true);
  await new Promise((r) => setTimeout(r, 1800));
  assert.deepEqual(local.running(), ["loc-fine1"]);
  assert.ok(alive(pid()));
  local.stopAll();
  assert.ok(await waitFor(() => !alive(pid())));
});
