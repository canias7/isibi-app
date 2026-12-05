// A PROJECT'S OWN `env` IN A LOCAL CHAT (2026-12-05). The reference app's settings docs: "Settings precedence … Project local
// settings, Shared project settings, User settings"; "An `env` block inside a settings file is an ordinary key and follows the
// levels above"; "most `env` values apply only after each teammate trusts the folder"; its desktop docs: "Claude Code ignores
// the value if that variable is already in the environment Desktop starts the session with". Tried with the REAL local runner
// (coder-local.mjs) and a scripted model (local-bugs-harness.mjs); no model is called.
//
// PE1 a trusted folder's .claude/settings.json and .claude/settings.local.json `env` reach a bash command, local over shared
//     over the person's own ~/.claude/settings.json
// PE2 never over what the chat started with: the app's own environment, or a saved environment's variables (failed before:
//     the project's value replaced both)
// PE3 the names a folder's settings may not set stay refused (HOME, PATH, proxies, Coder's own)
// PE4 a folder that is not trusted starts no runner at all, so nothing of its settings applies (the same gate as its hooks)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { repoSettings } from "../container/server.mjs";

const require = createRequire(import.meta.url);
const { makeFolders } = require("../desktop/folders.js");
const { makeLocal } = require("../desktop/local.js");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HARNESS = join(HERE, "local-bugs-harness.mjs");
const CONTAINER = join(HERE, "..", "container");
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "pe1205-" + n + "-")));

function turn(spec) {
  const file = join(tmp("spec"), "spec.json");
  writeFileSync(file, JSON.stringify({ agent: CONTAINER, ...spec }));
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [HARNESS, file], { env: { ...process.env, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => p.kill("SIGKILL"), 110_000);
    p.on("error", (e) => { clearTimeout(t); no(e); });
    p.on("close", () => {
      clearTimeout(t);
      let j = null; try { j = JSON.parse(out.trim().split("\n").pop()); } catch { j = null; }
      if (!j) return no(new Error("the harness printed no result: " + err.slice(-600)));
      if (j.error) return no(new Error("the harness failed: " + j.error));
      ok(j);
    });
  });
}
function project({ shared = null, local = null, user = null } = {}) {
  const folder = tmp("proj"), home = tmp("home");
  mkdirSync(join(folder, ".claude")); mkdirSync(join(home, ".claude"));
  if (shared) writeFileSync(join(folder, ".claude", "settings.json"), JSON.stringify({ env: shared }));
  if (local) writeFileSync(join(folder, ".claude", "settings.local.json"), JSON.stringify({ env: local }));
  if (user) writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ env: user }));
  return { folder, home };
}
// (Each word is quoted: zsh, the shell a Mac picks, reads bare square brackets as a file pattern.)
const ECHO = (names) => ({ name: "bash", args: { command: "echo " + names.map((n) => '"' + n + "=[$" + n + ']"').join(" ") } });

test("PE1 a trusted folder's project env reaches a bash command: local project over shared project over the person's own", async () => {
  const { folder, home } = project({
    shared: { PE_SHARED: "shared", PE_BOTH: "shared", PE_ALL: "shared", PE_NUM: 7 },
    local: { PE_LOCAL: "local", PE_BOTH: "local", PE_ALL: "local" },
    user: { PE_USER: "user", PE_ALL: "user" },
  });
  const r = await turn({ folder, home, calls: [ECHO(["PE_SHARED", "PE_LOCAL", "PE_USER", "PE_BOTH", "PE_ALL", "PE_NUM"])] });
  assert.match(r.replies[0].output, /PE_SHARED=\[shared\] PE_LOCAL=\[local\] PE_USER=\[user\] PE_BOTH=\[local\] PE_ALL=\[local\] PE_NUM=\[7\]/);
});

test("PE2 never over what the chat started with: the app's environment and a saved environment's variables win", async () => {
  const { folder, home } = project({
    shared: { PE_LAUNCH: "project", PE_SAVED: "project", PE_FREE: "project" },
    local: { PE_SAVED: "project-local" },
    user: { PE_LAUNCH: "user", PE_FREE: "user" },
  });
  const r = await turn({ folder, home, env: { PE_LAUNCH: "launch" }, vars: { PE_SAVED: "saved" }, calls: [ECHO(["PE_LAUNCH", "PE_SAVED", "PE_FREE"])] });
  assert.match(r.replies[0].output, /PE_LAUNCH=\[launch\] PE_SAVED=\[saved\] PE_FREE=\[project\]/);
  // (The rule itself: a name the chat started with is left out of what the project's files give.)
  assert.deepEqual(repoSettings(folder, { launch: new Set(["PE_LAUNCH", "PE_SAVED"]) }).env, { PE_FREE: "project" });
  assert.deepEqual(repoSettings(folder, {}).env, { PE_LAUNCH: "project", PE_SAVED: "project-local", PE_FREE: "project" }, "a cloud machine's, as before");
});

test("PE3 the names a folder's settings may not set stay refused", async () => {
  const { folder, home } = project({ shared: { HOME: "/nope", PATH: "/nope", HTTPS_PROXY: "http://nope:1", CODER_LOCAL: "0", NODE_OPTIONS: "--nope", PE_OK: "ok" } });
  const r = await turn({ folder, home, calls: [ECHO(["HOME", "HTTPS_PROXY", "CODER_LOCAL", "NODE_OPTIONS", "PE_OK"]), { name: "bash", args: { command: "case \"$PATH\" in /nope) echo PATH-TAKEN;; *) echo PATH-KEPT;; esac" } }] });
  const out = r.replies[0].output;
  assert.ok(out.includes("HOME=[" + home + "]") && out.includes("CODER_LOCAL=[1]") && out.includes("PE_OK=[ok]"), out);
  assert.doesNotMatch(out, /nope/, "none of the refused values got in");
  assert.match(r.replies[1].output, /PATH-KEPT/);
});

test("PE4 a folder that is not trusted starts no runner, so none of its settings apply (the gate its hooks have)", async () => {
  const d = tmp("d"), { folder, home } = project({ shared: { PE_SHARED: "shared" } });
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  folders.add(folder);
  const seen = [];
  const local = makeLocal({ server: "https://gofarther.dev", script: "/x.mjs", folders, installFile: join(d, "i.json"), spawn: () => { seen.push(1); throw new Error("no runner in this test"); }, platform: "linux", fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
  await local.signin({ token: "t" });
  assert.throws(() => local.start({ chat: "loc-pe4", folder }), /trusted/);
  assert.equal(seen.length, 0, "nothing was started in it");
});
