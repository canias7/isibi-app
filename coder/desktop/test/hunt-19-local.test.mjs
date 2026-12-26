// A local chat's runner stopped and started again at once, and the desktop sign-in while Coder's server has trouble.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
const { makeLocal } = createRequire(import.meta.url)("../local.js");
const tick = () => new Promise((r) => setTimeout(r, 5));

function room(t, more = {}) {
  const d = mkdtempSync(join(tmpdir(), "h19-local-")), kids = [], asked = [], server = { status: 200, credential: "made-up-1", fail: false };
  t.after(() => rmSync(d, { recursive: true, force: true }));
  const spawn = () => { const c = new EventEmitter(); Object.assign(c, { pid: 0, connected: true, sent: [], stdout: new EventEmitter(), stderr: new EventEmitter(), send: (m) => { c.sent.push(m); if (m.type === "init") setImmediate(() => c.emit("message", { type: "ready", folder: m.folder, shell: "sh" })); }, end: () => { c.connected = false; c.emit("exit", 0, null); } }); kids.push(c); return c; };
  const local = makeLocal({ server: "https://gofarther.dev", script: "x.mjs", folders: { isTrusted: () => true }, installFile: join(d, "i.json"), platform: "linux", spawn, gitChoice: () => null, fetchFn: async () => { if (server.fail) throw new Error("offline"); return new Response(JSON.stringify({ credential: server.credential }), { status: server.status }); },
    onComputer: (o) => { asked.push([o.op, o.chat, kids.length]); }, onBrowser: (o) => { asked.push([o.op, o.chat, kids.length]); }, ...more });
  return { d, kids, asked, server, local };
}

test("H19 a chat's old runner that ends late takes nothing from the new one", async (t) => {
  const r = room(t); await r.local.signin({ token: "t", proof: "p" });
  await r.local.start({ chat: "loc-aaa1", folder: r.d }); r.local.stop({ chat: "loc-aaa1" }); await tick();
  assert.deepEqual(r.asked, [["forget", "loc-aaa1", 1], ["endHelpers", "loc-aaa1", 1]], "put away when it is stopped");
  await r.local.start({ chat: "loc-aaa1", folder: r.d }); r.kids[0].end(); await tick();
  assert.equal(r.asked.length, 2, "the new runner's hold on the computer and its helpers' tabs stay"); assert.deepEqual(r.local.running(), ["loc-aaa1"]);
  r.kids[1].end(); await tick(); assert.equal(r.asked.length, 4, "one that ends by itself puts its own away"); assert.deepEqual(r.local.running(), []);
});

test("H19 Coder's server failing for a moment does not take the desktop sign-in away; being refused does, and so does signing out", async (t) => {
  const r = room(t), ask = () => r.local.signin({ token: "t", proof: "p" });
  r.server.status = 503; assert.equal((await ask()).ok, false, "none yet");
  r.server.status = 200; assert.equal((await ask()).ok, true);
  for (const s of [500, 502, 503, 504, 429]) { r.server.status = s; assert.equal((await ask()).ok, true, String(s)); assert.equal(r.local.credential(), "made-up-1"); }
  for (const s of [401, 403]) { r.server.status = 200; await ask(); r.server.status = s; assert.equal((await ask()).ok, false, String(s)); assert.equal(r.local.hasCredential(), false); }
  r.server.status = 200; await ask(); r.local.signedOut(); r.server.status = 503; assert.equal((await ask()).ok, false);
});
