// Checkpoint snapshot cleanup (2026-12-08): dropped checkpoints' unused snapshots go (each file's first stays), and the
// retention sweep removes a chat's snapshots after 30 days or cleanupPeriodDays.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readdirSync, existsSync, mkdirSync, utimesSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeCheckpoints, sweepOldCheckpoints, cleanupDaysFrom, CHECKPOINT_KEEP_DAYS } from "../container/local-checkpoints.mjs";

const sha = (t) => createHash("sha256").update(t).digest("hex");
const tmp = () => mkdtempSync(join(tmpdir(), "coder-ckpt-clean-"));

test("dropping old checkpoints deletes unreferenced snapshots but keeps first snapshots and referenced ones", () => {
  const root = tmp(), folder = tmp();
  try {
    const cp = makeCheckpoints({ root, folder, chat: "chat-one", max: 3 });
    const put = (t) => writeFileSync(join(folder, "a.txt"), t);
    put("v0"); cp.begin({ text: "1" }); cp.beforeEdit("a.txt"); put("v1");
    for (let i = 2; i <= 6; i++) { cp.begin({ text: String(i) }); put("v" + i); }
    const blobs = readdirSync(join(cp.dir, "blobs"));
    assert.ok(blobs.includes(sha("v0")), "first snapshot kept");
    for (const e of cp.entries) for (const s of Object.values(e.files)) if (s.blob) assert.ok(blobs.includes(s.blob), "referenced blob kept");
    assert.ok(!blobs.includes(sha("v1")) && !blobs.includes(sha("v2")), "dropped-only snapshots removed");
    // Restoring to the oldest remaining checkpoint still works.
    const r = cp.restore(cp.entries[0].id);
    assert.equal(r.ok, true); assert.deepEqual(r.skipped, []);
    // Reopened, the first snapshot is still remembered.
    const again = makeCheckpoints({ root, folder, chat: "chat-one", max: 3 });
    again.begin({ text: "7" });
    assert.ok(readdirSync(join(cp.dir, "blobs")).includes(sha("v0")));
  } finally { rmSync(root, { recursive: true, force: true }); rmSync(folder, { recursive: true, force: true }); }
});

test("the retention sweep removes chats untouched past the period and keeps recent and open ones", () => {
  const root = tmp(), folder = tmp();
  try {
    writeFileSync(join(folder, "a.txt"), "x");
    for (const c of ["old-chat", "new-chat", "open-chat"]) { const cp = makeCheckpoints({ root, folder, chat: c }); cp.begin({}); cp.beforeEdit("a.txt"); }
    const age = (c, days) => {
      const d = join(root, "checkpoints", c), t = (Date.now() - days * 86_400_000) / 1000;
      for (const n of readdirSync(join(d, "blobs"))) utimesSync(join(d, "blobs", n), t, t);
      utimesSync(join(d, "index.json"), t, t);
    };
    age("old-chat", CHECKPOINT_KEEP_DAYS + 1); age("open-chat", 100); age("new-chat", 10);
    assert.deepEqual(sweepOldCheckpoints({ root, skip: ["open-chat"] }), ["old-chat"]);
    assert.ok(existsSync(join(root, "checkpoints", "new-chat")) && existsSync(join(root, "checkpoints", "open-chat")));
    assert.deepEqual(sweepOldCheckpoints({ root, days: 5 }).sort(), ["new-chat", "open-chat"]);
    assert.deepEqual(sweepOldCheckpoints({ root: join(root, "none") }), []);
  } finally { rmSync(root, { recursive: true, force: true }); rmSync(folder, { recursive: true, force: true }); }
});

test("cleanupPeriodDays is read from the person's and the folder's settings, later wins, bad values ignored", () => {
  const home = tmp(), folder = tmp();
  try {
    assert.equal(cleanupDaysFrom({ home, folder }), null);
    mkdirSync(join(home, ".claude")); writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ cleanupPeriodDays: 90 }));
    assert.equal(cleanupDaysFrom({ home, folder }), 90);
    mkdirSync(join(folder, ".claude")); writeFileSync(join(folder, ".claude", "settings.local.json"), JSON.stringify({ cleanupPeriodDays: 7 }));
    assert.equal(cleanupDaysFrom({ home, folder }), 7);
    writeFileSync(join(folder, ".claude", "settings.local.json"), JSON.stringify({ cleanupPeriodDays: 0 }));
    assert.equal(cleanupDaysFrom({ home, folder }), 90);
  } finally { rmSync(home, { recursive: true, force: true }); rmSync(folder, { recursive: true, force: true }); }
});
