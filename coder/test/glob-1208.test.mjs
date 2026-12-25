// Glob, 2026-12-08 (owner approved): newest first, the WSL search time limit, network paths ask first, and Glob back in a
// local chat on Mac/Linux by the Tools page's switch (search-switch-1208) (or a helper agent lists it without Bash).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";

const S = await import("../container/coder-search.mjs");
const A = await import("../container/coder-agent.mjs");
const hasRg = spawnSync("rg", ["--version"]).status === 0;
const insideOf = (root) => async (p) => {
  const rel = p === root ? "" : p.startsWith(root + "/") ? p.slice(root.length + 1) : null;
  if (rel === null) throw new Error("that path is outside the project");
  return { abs: p, rel };
};

test("G1 Glob lists the oldest files first (2026-12-17; newest first from 2026-12-08), and the 100 cap and its note still hold", { skip: !hasRg }, async () => {
  const d = mkdtempSync(join(tmpdir(), "g1208-"));
  mkdirSync(join(d, "src"));
  const put = (p, month) => { writeFileSync(join(d, p), "x"); const t = new Date(Date.UTC(2026, month, 1)); utimesSync(join(d, p), t, t); };
  put("old.js", 0); put("src/mid.js", 4); put("new.js", 9);
  const r = await S.globTool({ pattern: "**/*.js" }, { base: d, inside: insideOf(d) });
  assert.deepEqual(r.facts.filenames, ["old.js", "src/mid.js", "new.js"], "oldest first");
  for (let k = 0; k < 105; k++) put("f" + String(k).padStart(3, "0") + ".txt", k % 12);
  const many = await S.globTool({ pattern: "*.txt" }, { base: d, inside: insideOf(d) });
  assert.equal(many.facts.filenames.length, S.GLOB_LIMIT);
  assert.equal(many.facts.truncated, true);
  assert.equal(many.facts.totalMatches, 105);
  assert.match(many.text, /Showing 100 of 105 matching files; 5 more are not listed/);
  const first = many.facts.filenames[0], last = many.facts.filenames[99];
  const mt = (n) => Number(spawnSync("stat", ["-c", "%Y", join(d, n)]).stdout.toString().trim());
  assert.ok(mt(first) <= mt(last), "the oldest are the ones kept");
  assert.ok(readFileSync(new URL("../container/coder-search.mjs", import.meta.url), "utf8").includes('"--sort=modified"'));
});

test("G2 the search time limit: 60 s on WSL (/proc/version or WSL_DISTRO_NAME), 20 s elsewhere; CODER_GLOB_TIMEOUT_SECONDS overrides", () => {
  assert.equal(S.isWsl({ procVersion: "Linux version 5.15.153.1-microsoft-standard-WSL2", vars: {} }), true);
  assert.equal(S.isWsl({ procVersion: "Linux version 6.1.0 (Debian)", vars: { WSL_DISTRO_NAME: "Ubuntu" } }), true);
  assert.equal(S.isWsl({ procVersion: "Linux version 6.1.0 (Debian)", vars: {} }), false);
  assert.equal(S.defaultSearchTimeoutMs({ procVersion: "Microsoft", vars: {} }), 60_000);
  assert.equal(S.defaultSearchTimeoutMs({ procVersion: "plain linux", vars: {} }), 20_000);
  assert.equal(S.searchSettingsFrom({}, { procVersion: "4.4.0-19041-Microsoft" }).timeoutMs, 60_000);
  assert.equal(S.searchSettingsFrom({}, { procVersion: "plain" }).timeoutMs, 20_000);
  assert.equal(S.searchSettingsFrom({ WSL_DISTRO_NAME: "Ubuntu" }, { procVersion: "plain" }).timeoutMs, 60_000);
  assert.equal(S.searchSettingsFrom({ CODER_GLOB_TIMEOUT_SECONDS: "5", WSL_DISTRO_NAME: "Ubuntu" }).timeoutMs, 5_000, "the setting wins");
  assert.equal(S.searchSettingsFrom({ CODER_GLOB_TIMEOUT_SECONDS: "7" }, { procVersion: "microsoft" }).timeoutMs, 7_000);
  assert.ok(S.SEARCH_TIMEOUT_MS === 20_000 || S.SEARCH_TIMEOUT_MS === 60_000);
});

test("G3 network paths (\\\\server\\share, //server/share, /net/host) are spotted in a read, grep or glob call; ordinary paths are not", () => {
  for (const p of ["\\\\srv\\share\\notes.txt", "//srv/share", "//srv/share/**/*.md", "/net/fileserver/notes.txt", "\\\\srv"]) assert.equal(A.networkPath(p), true, p);
  for (const p of ["/home/me/x", "src/a.js", "**/*.js", "/", "//", "C:\\x", "\\\\?\\C:\\x", "/netx/a"]) assert.equal(A.networkPath(p), false, p);
  // (A device path that is not a drive path, \\.\pipe\x, is asked first since 2026-12-19: test/winpath-1219.test.mjs.)
  assert.equal(A.networkPath("\\\\.\\pipe\\x"), true);
  assert.equal(A.networkPathOf("glob", { pattern: "//srv/share/*.md" }), "//srv/share/*.md");
  assert.equal(A.networkPathOf("grep", { pattern: "//srv", path: "\\\\srv\\s" }), "\\\\srv\\s", "grep's pattern is text, its path is checked");
  assert.equal(A.networkPathOf("grep", { pattern: "//srv/share" }), "", "a grep pattern is not a path");
  assert.equal(A.networkPathOf("read", { file_path: "/net/h/f" }), "/net/h/f");
  assert.equal(A.networkPathOf("write", { path: "//srv/share/f" }), "", "only read, grep and glob");
  assert.match(A.networkWhy("glob", "//srv/share"), /search \/\/srv\/share, which is a network path/);
});

test("G3b a network path asks the owner on the outside card before the search runs, even with an allow rule; no = never searched", async () => {
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  const i = src.indexOf("A NETWORK PATH ASKS FIRST");
  assert.ok(i > 0);
  const block = src.slice(i, i + 2500);
  assert.match(block, /askOwner\(card\)/);
  assert.match(block, /networkWhy\(c\.name, where\)/);
  assert.match(block, /if \(m0 !== "bypassPermissions" && !netReadsOk && !\(localGloopy && perms\.t_outside === "allow"\)\) \{/);
  assert.match(src, /const localGloopy = isLocal && !!offered && !!gloopyHere && /);
  assert.match(src, /const hereOn = !!gloopyHere && [^\n]*;/);
  assert.match(src, /const hereHelper = hereOn && asHelper === true;/);
  assert.match(block, /m0 === "dontAsk"/, "dontAsk refuses");
  assert.match(block, /bypassPermissions/, "bypass runs it");
  assert.ok(i < src.indexOf("try { r = (await early.take(c.id"), "asked before the tool runs");
  assert.match(src, /if \(networkPathOf\(x\.name, args\) \|\| networkPath\(targetFor\(x\.name, args\)\)\) return;/, "never started early");
  // (A network path was already asked above, so its read is not asked twice: `netOk`. Since 2026-12-14 a read outside the
  // working folders asks again when Settings, General's switch is on (from 2026-12-09 it did not): fetchask-1214.test.mjs,
  // outsideread-1214.test.mjs.)
  // (Since 2026-12-14 the outside card's choice lives in `outsidePlan`, shared by the before-the-run and after-the-run
  // paths: one-card-1214.test.mjs. The network path's earlier Yes is handed to it as `netOk`.)
  // (Since 2026-12-15 the Permissions page's Folders row decides a read outside, `orv`, and its Never refuses: `never`.)
  // (Mate on this computer goes by its own page's row, 2026-12-25: its Always allow is the one more way past, and only for Mate.)
  assert.match(src, /const ok = !never && \(m1 === "bypassPermissions" \|\| \(\(localGloopy \|\| hereHelper\) && perms\.t_outside === "allow"\) \|\| netOk0 \|\| ruleOk \|\| \(isRead && \(orv === "allow" \|\| \(!orv && \(outsideReadsAsk === false \|\| m1 === "auto"\)\) \|\| readOpen\(\)\)\)\);/, "one card, not two");
  assert.match(src, /outsidePlan\(outErr\[1\], netOk\)/, "the network path's Yes reaches the outside card's choice");
});

test("G4 the allow-rule way back is gone (automatic since 2026-12-15; the Tools page switch before); a helper agent keeps them when its tools list names them without Bash", () => {
  assert.equal(A.searchAllowed, undefined);
  assert.equal(A.helperKeepsSearch("glob", { toolNames: ["read", "glob"] }), true);
  assert.equal(A.helperKeepsSearch("glob", { toolNames: ["Read", "Glob"] }), true);
  assert.equal(A.helperKeepsSearch("glob", { toolNames: ["read", "glob", "bash"] }), false, "with Bash it stays off");
  assert.equal(A.helperKeepsSearch("grep", { toolNames: ["read", "glob"] }), false, "only the listed one");
  assert.equal(A.helperKeepsSearch("glob", { toolNames: null }), false, "a built-in helper on Mac/Linux");
  assert.equal(A.helperKeepsSearch("glob", { chatHas: true }), true, "the chat has it");
  assert.equal(A.helperKeepsSearch("read", {}), true, "other tools untouched");
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  // (Automatic since 2026-12-15, no switch: Windows, or Bash can't run. search-switch-1208.test.mjs.)
  assert.match(src, /\(winSearch \|\| otherNeverBash \|\| !!wholeRule\(ownRules, "deny", "Bash"\)\)/);
});
