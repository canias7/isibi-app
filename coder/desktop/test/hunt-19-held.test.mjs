// On Windows another program (a virus scanner) may hold a file for a moment, so it can't be replaced: what a chat needs after a restart is
// kept all the same. And a list of timed prompts that can't be read is put aside, never written over.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url), { makeEnvs } = require("../envs.js"), { makeSessionCrons } = require("../session-crons.js");
const room = (t) => { const d = fs.realpathSync.native(fs.mkdtempSync(join(tmpdir(), "h19-held-"))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const held = (fn) => { const was = fs.renameSync; fs.renameSync = () => { throw Object.assign(new Error("held"), { code: "EPERM" }); }; try { return fn(); } finally { fs.renameSync = was; } };
const job = { id: "0000000a", cron: "0 9 * * *", prompt: "Read the news", next: 5, at: 1 };

test("H19 a held file: an environment is saved, a chat keeps its environment, and its timed prompts are kept", (t) => {
  const d = room(t), make = () => makeEnvs({ file: join(d, "e.json"), folders: { isTrusted: () => true, show: (p) => p } }), e = make();
  const id = e.save({ name: "n", folders: [d] }).id;
  held(() => { assert.equal(e.save({ id, name: "new name", folders: [d], network: { mode: "none" } }).name, "new name"); e.remember("chat-a", { env: id }); });
  assert.deepEqual([make().get(id).name, make().get(id).network.mode, make().chat("chat-a").env], ["new name", "none", id]);
  const c = makeSessionCrons({ file: join(d, "c.json") }); c.save("chat-a", [job]); held(() => c.save("chat-b", [job])); assert.deepEqual(Object.keys(c.load()), ["chat-a", "chat-b"]);
  if (process.platform !== "win32") for (const f of ["e.json", "c.json"]) assert.equal(fs.statSync(join(d, f)).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(d).sort(), ["c.json", "e.json"]);
});

test("H19 timed prompts that can't be read are put aside before new ones are kept", (t) => {
  const d = room(t), file = join(d, "c.json"); fs.writeFileSync(file, '{"chats":{"chat-a":[{"id":"0000'); const c = makeSessionCrons({ file }); assert.deepEqual(c.load(), {}); c.save("chat-b", [job]);
  assert.match(fs.readFileSync(file + ".damaged", "utf8"), /chat-a/); assert.deepEqual(Object.keys(c.load()), ["chat-b"]);
});
