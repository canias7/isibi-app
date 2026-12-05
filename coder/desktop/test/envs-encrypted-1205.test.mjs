// SAVED ENVIRONMENTS' VARIABLES ARE KEPT ENCRYPTED (2026-12-05; the desktop docs: "Variables you save here are stored encrypted
// on your machine"). envs.js with a stand-in for Electron's safeStorage (the system's keychain); every value here is made up.
// EN1 a saved environment's variables are not in the file as plain text; the runner's start still gets them
// EN2 a file from before is rewritten encrypted the first time it is read: nothing in plain text, nothing lost
// EN3 the page's list carries names only; the values come through the form's own call
// EN4 no keychain the app can use (none, or Linux's "basic_text"): kept as plain text as before, and said so; encrypted once
//     there is one
// EN5 an edit that never opened the variables leaves them as they are; clearing them removes them
// EN6 variables this computer can't unlock: never lost, never started without, replaced when typed again
// EN7 the app's wiring: safeStorage in the main process, the form's call on the bridge, nothing printed
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { makeEnvs } = require("../envs.js");
const { makeFolders } = require("../folders.js");
const { makeLocal } = require("../local.js");

const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "enc1205-" + n + "-")));
/** A keychain stand-in: XOR with a key, behind a magic prefix (so plain text never "decrypts"). `on`: whether it is there. */
function fakeSafe({ on = true, backend = "gnome_libsecret", key = 0x5a } = {}) {
  const st = { on, backend, key, enc: 0, dec: 0 };
  return {
    st,
    isEncryptionAvailable: () => st.on,
    getSelectedStorageBackend: () => st.backend,
    encryptString(s) { if (!st.on) throw new Error("no keychain"); st.enc++; return Buffer.concat([Buffer.from("v10"), Buffer.from(String(s), "utf8").map((b) => b ^ st.key)]); },
    decryptString(b) { if (!st.on) throw new Error("no keychain"); st.dec++; if (b.subarray(0, 3).toString() !== "v10") throw new Error("not ours"); const t = Buffer.from(b.subarray(3)).map((x) => x ^ st.key).toString("utf8"); if (!/^[\x09\x0a\x0d\x20-\x7e]*$/.test(t)) throw new Error("wrong key"); return t; },
  };
}
function box(n = 2) {
  const d = tmp("d"), home = tmp("home");
  const dirs = Array.from({ length: n }, (_, i) => { const p = join(home, "p" + i); mkdirSync(p); return p; });
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  for (const p of dirs) { folders.add(p); folders.trust(p); }
  return { d, home, dirs, folders, file: join(d, "local-envs.json") };
}
const VARS = "API_TOKEN=made-up-value-123\nAPI_URL=http://localhost:3000\n# a note\nDEBUG=1";
const SECRETS = ["made-up-value-123", "localhost:3000", "API_TOKEN=", "DEBUG=1"];
const noPlain = (file) => { const t = readFileSync(file, "utf8"); for (const s of SECRETS) assert.equal(t.includes(s), false, "the file must not hold " + JSON.stringify(s)); return JSON.parse(t); };

test("EN1 a saved environment's variables are encrypted in the file; the runner's start still gets them", () => {
  const { dirs, folders, file } = box();
  const safe = fakeSafe();
  const envs = makeEnvs({ file, folders, safe });
  const e = envs.save({ name: "Shop", folders: [dirs[0]], vars: VARS, worktree: false });
  const j = noPlain(file);
  const rec = j.envs.find((x) => x.id === e.id);
  assert.equal("vars" in rec, false, "no plain `vars` on the record");
  assert.equal(typeof rec.varsEnc, "string");
  assert.deepEqual(rec.varNames, ["API_TOKEN", "API_URL", "DEBUG"], "only the names are readable");
  assert.equal(envs.raw(e.id).vars, VARS, "decrypted for the runner's start");
  assert.equal("varsEnc" in envs.raw(e.id), false);
  assert.equal(existsSync(file + ".tmp"), false, "written beside and moved over");
});

test("EN2 a plain file from before is rewritten encrypted on first read, with nothing lost", () => {
  const { dirs, folders, file } = box();
  const old = { seeded: true, envs: [{ id: "env-aaaaaaaaaaaa", name: "Old", folders: [dirs[0]], vars: VARS, worktree: true, auto: false }, { id: "env-bbbbbbbbbbbb", name: "Empty", folders: [dirs[1]], vars: "", worktree: false, auto: true }], uses: [{ path: dirs[0], at: 5 }], chats: { "loc-chat1": { env: "env-aaaaaaaaaaaa", worktree: true } }, settings: { worktreeLocation: "", branchPrefix: "me/" } };
  writeFileSync(file, JSON.stringify(old));
  const safe = fakeSafe();
  const envs = makeEnvs({ file, folders, safe });
  const list = envs.list();
  const j = noPlain(file);
  assert.deepEqual(list.map((x) => [x.id, x.name, x.worktree, x.auto]), [["env-aaaaaaaaaaaa", "Old", true, false], ["env-bbbbbbbbbbbb", "Empty", false, true]]);
  assert.equal(envs.raw("env-aaaaaaaaaaaa").vars, VARS, "the same text, byte for byte");
  assert.equal(envs.raw("env-bbbbbbbbbbbb").vars, "");
  assert.deepEqual(j.uses, old.uses); assert.deepEqual(j.chats, old.chats); assert.deepEqual(j.settings, old.settings);
  // Read again: nothing more to move.
  const n = safe.st.enc; envs.list(); envs.get("env-aaaaaaaaaaaa");
  assert.equal(safe.st.enc, n);
});

test("EN3 the page's list has names only; the values come through the form's own call", () => {
  const { dirs, folders, file } = box();
  const envs = makeEnvs({ file, folders, safe: fakeSafe() });
  const e = envs.save({ name: "Shop", folders: [dirs[0]], vars: VARS });
  for (const v of [e, envs.get(e.id), ...envs.list()]) {
    const t = JSON.stringify(v);
    for (const s of ["made-up-value-123", "localhost:3000"]) assert.equal(t.includes(s), false);
    assert.equal("vars" in v, false);
  }
  assert.deepEqual(envs.get(e.id).varNames, ["API_TOKEN", "API_URL", "DEBUG"]);
  assert.deepEqual(envs.vars(e.id), { vars: VARS, encrypted: true });
  assert.deepEqual(envs.vars(""), { vars: "", encrypted: true }, "a new environment: only how they will be kept");
  assert.deepEqual(envs.vars("env-000000000000"), { vars: "", encrypted: true });
});

test("EN4 no keychain the app can use: plain text as before, said so, and encrypted once there is one", () => {
  for (const safe of [null, fakeSafe({ on: false }), fakeSafe({ backend: "basic_text" })]) {
    const { dirs, folders, file } = box();
    const envs = makeEnvs({ file, folders, safe });
    const e = envs.save({ name: "Shop", folders: [dirs[0]], vars: VARS });
    assert.equal(JSON.parse(readFileSync(file, "utf8")).envs[0].vars, VARS, "kept as before");
    assert.deepEqual(envs.vars(e.id), { vars: VARS, encrypted: false }, "the form is told");
    assert.equal(envs.raw(e.id).vars, VARS);
    assert.deepEqual(envs.get(e.id).varNames, ["API_TOKEN", "API_URL", "DEBUG"]);
    if (safe) {
      // The keychain appears (a secret store installed): the next read moves them.
      safe.st.on = true; safe.st.backend = "kwallet6";
      assert.equal(envs.vars(e.id).encrypted, true);
      noPlain(file);
      assert.equal(envs.raw(e.id).vars, VARS);
    }
  }
});

test("EN5 an edit that never opened the variables leaves them as they are; clearing them removes them", () => {
  const { dirs, folders, file } = box();
  const envs = makeEnvs({ file, folders, safe: fakeSafe() });
  const e = envs.save({ name: "Shop", folders: [dirs[0]], vars: VARS });
  envs.save({ id: e.id, name: "Shop 2", folders: [dirs[1]], vars: null, worktree: true });
  assert.equal(envs.raw(e.id).vars, VARS);
  assert.equal(envs.get(e.id).name, "Shop 2");
  envs.save({ id: e.id, name: "Shop 2", folders: [dirs[1]], worktree: true });
  assert.equal(envs.raw(e.id).vars, VARS, "left out counts the same");
  envs.save({ id: e.id, name: "Shop 2", folders: [dirs[1]], vars: "ONLY=one" });
  assert.equal(envs.raw(e.id).vars, "ONLY=one");
  assert.deepEqual(envs.get(e.id).varNames, ["ONLY"]);
  envs.save({ id: e.id, name: "Shop 2", folders: [dirs[1]], vars: "" });
  const rec = JSON.parse(readFileSync(file, "utf8")).envs[0];
  assert.equal("vars" in rec || "varsEnc" in rec || "varNames" in rec, false, "nothing kept for none");
  assert.deepEqual(envs.get(e.id).varNames, []);
});

test("EN6 variables this computer can't unlock are never lost, a chat never starts without them, and typing them again replaces them", async () => {
  const { d, dirs, folders, file } = box();
  const safe = fakeSafe();
  const envs = makeEnvs({ file, folders, safe });
  const e = envs.save({ name: "Shop", folders: [dirs[0]], vars: VARS });
  const kept = JSON.parse(readFileSync(file, "utf8")).envs[0].varsEnc;
  safe.st.on = false; // the keychain is gone
  assert.deepEqual(envs.vars(e.id), { vars: "", encrypted: false, locked: true });
  assert.equal(envs.raw(e.id).locked, true);
  assert.deepEqual(envs.get(e.id).varNames, ["API_TOKEN", "API_URL", "DEBUG"], "the names still show");
  envs.save({ id: e.id, name: "Renamed", folders: [dirs[0]], vars: null });
  assert.equal(JSON.parse(readFileSync(file, "utf8")).envs[0].varsEnc, kept, "an edit of the name keeps them");
  const seen = [];
  const local = makeLocal({ server: "https://gofarther.dev", script: "/x.mjs", folders, envs, installFile: join(d, "i.json"), spawn: () => { seen.push(1); throw new Error("no runner in this test"); }, platform: "linux", fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
  await local.signin({ token: "t" });
  assert.throws(() => local.start({ chat: "loc-enc6", folder: "", env: e.id }), /could not be unlocked/);
  assert.equal(seen.length, 0);
  safe.st.on = true; // back again: all there
  assert.equal(envs.raw(e.id).vars, VARS);
  safe.st.key = 0x11; // another keychain: can't be opened, typed again
  assert.equal(envs.vars(e.id).locked, true);
  envs.save({ id: e.id, name: "Renamed", folders: [dirs[0]], vars: "NEW=typed-again" });
  assert.deepEqual(envs.vars(e.id), { vars: "NEW=typed-again", encrypted: true });
});

test("EN7 the app's wiring: safeStorage in the main process only, the form's call on the bridge, no value printed", () => {
  const MAIN = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  const PRELOAD = readFileSync(new URL("../preload.js", import.meta.url), "utf8");
  const ENVS = readFileSync(new URL("../envs.js", import.meta.url), "utf8");
  const LOCAL = readFileSync(new URL("../local.js", import.meta.url), "utf8");
  assert.match(MAIN, /makeEnvs\(\{[^}]*safe: require\("electron"\)\.safeStorage/);
  assert.match(MAIN, /ipcMain\.handle\("local:envVars", allowed\(/, "behind the same origin check as the rest");
  assert.match(PRELOAD, /envVars: \(id\) => ipcRenderer\.invoke\("local:envVars"/);
  assert.equal(/safeStorage/.test(PRELOAD), false, "never in the page's side");
  assert.equal(/console\.\w+\(/.test(ENVS), false, "envs.js prints nothing");
  for (const line of LOCAL.split("\n")) if (/console\.\w+\(/.test(line)) assert.equal(/\bvars\b/.test(line), false, "no variables in a log line: " + line.slice(0, 80));
});
