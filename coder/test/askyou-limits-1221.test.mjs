// ASK_USER, REQUEST_SECRET, NOTIFY AND SEND_USER_FILE AT EVERY PARAMETER AND LIMIT, NO AI CALL (2026-12-21; group 4 of the
// tool-by-tool tests, "Asking you"). Runs test/askyou-ai-live.mjs with its scripted model (ASKAI_DRY=1): Coder's real local
// runner, each scenario's tool calls made exactly as written, the page's answers played by the script, every check read from
// what the tool returned, the chat's steps and the disk.
// The checks that fail today are the findings in docs/tool-by-tool.md (the "Asking you" section, AY…), left for the owner to
// decide: they are listed here so a change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of today's findings; AY = the finding's number in docs/tool-by-tool.md.
const KNOWN = new Set([
  "notify|notify: status outside its one value ('proactive'): refused as Claude Code's schema refuses it", // AY1
  "notify|notify: an unknown parameter (title): refused as Claude Code's schema refuses it", // AY1
  "notify|notify: message not a string: refused as Claude Code's schema refuses it", // AY1
  "send-file|send_user_file: files as one string, not a list: refused as Claude Code's schema refuses it", // AY2
  "send-file|send_user_file: no status (required in Claude Code's schema): refused", // AY2
  "send-file|send_user_file: status outside normal/proactive: refused", // AY2
  "send-file|send_user_file: display outside render/attach: refused as Claude Code's schema refuses it", // AY2
]);

test("AY1221: ask_user, request_secret, notify and send_user_file at every parameter and limit, through the real runner (scripted model)", { timeout: 600_000, skip: process.platform === "win32" ? "the Windows button runs it (suite askyou-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "askyou-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "askyou-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, ASKAI_DRY: "1", ASKAI_QUIET: "1", ASKAI_OUT: out }, encoding: "utf8", timeout: 580_000 });
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    const set = process.platform === "darwin" ? "mac-dry" : "linux-dry";
    const res = JSON.parse(readFileSync(join(out, "results-" + set + ".json"), "utf8"));
    const errors = res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]);
    assert.deepEqual(errors, []);
    const failing = [], fixedNow = [];
    let n = 0;
    for (const s of res.results) for (const c of s.checks) {
      n++;
      const key = s.id + "|" + c.name;
      if (!c.pass && !KNOWN.has(key)) failing.push(key + " — " + c.detail.slice(0, 200));
      if (c.pass && KNOWN.has(key)) fixedNow.push(key);
    }
    assert.ok(n >= 80, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});
