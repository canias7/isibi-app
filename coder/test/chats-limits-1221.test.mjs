// READ_CHAT, STOP_CHAT, RENAME_PEER_CHAT AND OPEN_IN_SPLIT_VIEW AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-21; the
// owner asked for the "Other chats" tools to be tested at their full limits and parameters). Runs test/chats-ai-live.mjs with its scripted model
// (CHATSAI_DRY=1): the desktop app's own code for open chats (desktop/local.js, one real runner process per chat, in different
// folders), each scenario's tool calls made exactly as written, every check read from what the tool returned, the cards and the
// other chats' own state.
// The checks that fail today are the findings in docs/tool-by-tool.md ("Other chats") still open: OC5 (written deny rules,
// fixed apart for every tool) and the owner's call O3. OC1, OC2, OC3, OC4, OC6 and OC7 were fixed on 2026-12-21
// (chats-fix-1221.test.mjs). They are listed here so a change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// (scenario | check name) of today's findings; OC = the finding's number in docs/tool-by-tool.md.
const KNOWN = new Set([
  "perms-deny|read_chat: read_chat denied", // OC5
  "perms-deny|stop_chat: stop_chat denied", // OC5
  "perms-deny|open_in_split_view: open_in_split_view denied", // OC5
  "perms-deny|rename_peer_chat: rename_peer_chat denied", // OC5
  "read|read_chat: an unknown parameter: refused, as Coder's grep refuses one (recorded)", // owner's call O3
  "split|open_in_split_view: an unknown parameter", // owner's call O3
]);

test("OC1221: read_chat, stop_chat, rename_peer_chat and open_in_split_view at every parameter and limit, through the desktop app's runners (scripted model)", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite chats-dry)" : false }, () => {
  const out = mkdtempSync(join(tmpdir(), "chats-dry-"));
  try {
    const r = spawnSync(process.execPath, [join(HERE, "chats-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, CHATSAI_DRY: "1", CHATSAI_QUIET: "1", CHATSAI_OUT: out }, encoding: "utf8", timeout: 880_000 });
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
    assert.ok(n >= 100, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("OC1 (the page's part, fixed 2026-12-21): the list the page hands the other-chat tools and split view leaves private chats out, and a private chat's record is never read for them", () => {
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const list = /const chatPeerList = \(self\) => \(S\.projects \|\| \[\]\)\.filter\(\(x\) => ([^\n]*)\)\.slice\(0, 200\)/.exec(page);
  assert.ok(list, "chatPeerList is where it was");
  assert.match(list[1], /!isPrivateId\(x\.id\)/);
  assert.match(page, /const splitAskChats = \(self\) => \(S\.projects \|\| \[\]\)\.filter\(\(x\) => [^\n]*!isPrivateId\(x\.id\)/);
  assert.match(page, /async function chatPeerOne\(self, id\) \{\n    if \(!id \|\| id === self \|\| isPrivateId\(id\)\) return null;/);
  // (The page's own memory still answers the private chat's own window: privCall, unchanged.)
  assert.match(page, /if \(!act && method === 'GET'\) return ok\(\{ project: c\.meta, events: c\.events, messages: c\.messages, queue: \[\] \}\);/);
});
