// A local chat's cron_create jobs kept across a restart of the app (the owner's call O1, 2026-12-21; session-crons.js). The
// page's side (what comes back and when it runs) is coder/test/sched-limits-1221.test.mjs SL2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const { makeSessionCrons, cleanJob } = createRequire(import.meta.url)("../session-crons.js");

test("kept per chat, checked on the way in and out; an empty list forgets the chat; a broken file reads as none", () => {
  const top = mkdtempSync(join(tmpdir(), "sc-keep-"));
  try {
    const file = join(top, "d", "session-crons.json"), s = makeSessionCrons({ file });
    assert.deepEqual(s.load(), {});
    const job = { id: "a1b2c3d4", cron: "7  * * * *", prompt: "check", recurring: true, durable: false, at: 1, next: 2, expires: 3, loop: "/loop 1h check", junk: "x" };
    assert.deepEqual(s.save("local-1", [job, { id: "BAD", cron: "* * * * *", prompt: "p", next: 1 }, { id: "deadbeef", cron: "* * *", prompt: "p", next: 1 }, { id: "feedface", cron: "* * * * *", prompt: " ", next: 1 }]), { ok: true, kept: 1 });
    assert.deepEqual(s.load(), { "local-1": [{ id: "a1b2c3d4", cron: "7 * * * *", prompt: "check", recurring: true, durable: false, at: 1, next: 2, expires: 3, loop: "/loop 1h check" }] });
    assert.equal(s.save("../x", [job]).error, "not a chat id");
    s.save("local-2", Array.from({ length: 70 }, (_, k) => ({ ...job, id: (0xa0000000 + k).toString(16) })));
    assert.equal(s.load()["local-2"].length, 50, "50 at most, as a chat holds");
    s.save("local-1", []);
    assert.deepEqual(Object.keys(s.load()), ["local-2"]);
    // (A private chat leaves nothing on the disk: local.js's own ids for one. 2026-12-22.)
    assert.deepEqual(s.save("priv-0123456789abcdef", [job]), { ok: true, kept: 0 });
    assert.deepEqual(Object.keys(s.load()), ["local-2"]);
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
    writeFileSync(file, "{not json");
    assert.deepEqual(s.load(), {});
    assert.equal(cleanJob({ id: "a1b2c3d4", cron: "* * * * *", prompt: "p".repeat(5000), next: 1 }).prompt.length, 4000);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("main.js and preload.js wire it: two calls, the app's data folder, packaged", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8"), pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8"), pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(main, /ipcMain\.handle\("local:cronsLoad", allowed\(/);
  assert.match(main, /ipcMain\.handle\("local:cronsSave", allowed\(/);
  assert.match(main, /path\.join\(app\.getPath\("userData"\), "session-crons\.json"\)/);
  assert.match(pre, /cronsLoad: \(\) => ipcRenderer\.invoke\("local:cronsLoad"\)/);
  assert.ok(pkg.build.files.includes("session-crons.js"));
});
