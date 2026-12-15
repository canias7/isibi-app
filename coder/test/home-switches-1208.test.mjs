// The person's own ~/.coder/settings.json block, deny and checkpoint switches in a local chat (owner, 2026-12-08: match Claude Code).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";

const SRC = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");

test("userTurnSettings passes the three permission switches (only true) and fileCheckpointingEnabled", () => {
  const u = RUN.userTurnSettings({ permissions: { blockReadsOutsideWorkingDirectories: true, blockWritesOutsideWorkingDirectories: false, denyInsteadOfPrompting: true, allow: ["Bash"] }, fileCheckpointingEnabled: false });
  assert.deepEqual(u.permissions, { blockReadsOutsideWorkingDirectories: true, denyInsteadOfPrompting: true });
  assert.equal(u.fileCheckpointingEnabled, false);
  assert.equal("permissions" in RUN.userTurnSettings({ permissions: { blockReadsOutsideWorkingDirectories: "true" } }), false);
});

test("homeSwitches: a true turns each on; false or missing is unset", () => {
  assert.deepEqual(S.homeSwitches({ permissions: { blockReadsOutsideWorkingDirectories: true, blockWritesOutsideWorkingDirectories: true, denyInsteadOfPrompting: true } }), { blockReads: true, blockWrites: true, denyInstead: true });
  assert.deepEqual(S.homeSwitches({ permissions: { blockReadsOutsideWorkingDirectories: false, denyInsteadOfPrompting: "yes" } }), { blockReads: false, blockWrites: false, denyInstead: false });
  assert.deepEqual(S.homeSwitches(null), { blockReads: false, blockWrites: false, denyInstead: false });
});

test("a repository can't set denyInsteadOfPrompting", () => {
  const i = SRC.indexOf("export function repoSettings");
  assert.ok(i > 0);
  assert.doesNotMatch(SRC.slice(i, SRC.indexOf("\n}\n", i)), /denyInsteadOfPrompting/);
});

test("fileCheckpointingEnabled from the home file: launch, then repository, then home (personOwn)", () => {
  const mine = S.personOwn({ env: {}, launch: new Set(), settings: RUN.userTurnSettings({ fileCheckpointingEnabled: false }) });
  assert.equal(mine.user.CODER_FILE_CHECKPOINTING_ENABLED, "false");
  assert.equal(S.checkpointsOn(S.withRepoOwn({}, S.withRepoOwn({}, mine.user))), false);
  assert.equal(S.checkpointsOn(S.withRepoOwn({}, S.withRepoOwn({ CODER_FILE_CHECKPOINTING_ENABLED: "true" }, mine.user))), true, "the project's file is above the user's");
  assert.equal(S.checkpointsOn({ ...mine.user, CODER_DISABLE_FILE_CHECKPOINTING: "1", CODER_FILE_CHECKPOINTING_ENABLED: "true" }), false);
});

// (Settings' "Refuse instead of asking" was removed on 2026-12-15: a saved denyInstead is not read; the computer's settings file
// still counts.)
test("the turn folds the home switches into the blocks and denyInstead", () => {
  assert.match(SRC, /ownWriteBlock = varOn\(rawVars\.CODER_BLOCK_WRITES_OUTSIDE_WORKING_DIRECTORIES\) \|\| homeSw\.blockWrites/);
  assert.match(SRC, /ownReadBlock = varOn\(rawVars\.CODER_BLOCK_READS_OUTSIDE_WORKING_DIRECTORIES\) \|\| homeSw\.blockReads/);
  assert.match(SRC, /readBlock: ownReadBlock \|\| repoSet\.blockReads, writeBlock: ownWriteBlock \|\| repoSet\.blockWrites/);
  assert.match(SRC, /denyInstead: homeSw\.denyInstead/);
  assert.doesNotMatch(SRC, /PREFS\.denyInstead/);
});
