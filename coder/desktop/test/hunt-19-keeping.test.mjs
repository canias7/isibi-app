// What the app keeps on this computer, when it stops in the middle of writing, when a settings file is a link or begins with a mark
// some Windows programs put there, and when the sign-in server never answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { makeAccount } = require("../account.js"), { makePluginSync } = require("../plugin-sync.js"), { makeConnectorSecrets } = require("../connector-secrets.js"), { makeAwake } = require("../awake.js"), { makeLook } = require("../look.js"), { folderGrants } = require("../folders.js");
const room = (t) => { const d = fs.realpathSync.native(fs.mkdtempSync(join(tmpdir(), "h19-keep-"))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
/** Runs `fn` with a disk that takes only half of the next file written, as when the computer stops then. */
function cut(fn) {
  const was = fs.writeFileSync;
  fs.writeFileSync = (f, x, o) => { was(f, Buffer.from(x).subarray(0, Math.floor(Buffer.from(x).length / 2)), o); throw Object.assign(new Error("no space left"), { code: "ENOSPC" }); };
  try { return fn(); } catch { return undefined; } finally { fs.writeFileSync = was; }
}
const seal = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString("utf8") };
const sess = (n, ms = 3600e3) => ({ access_token: "a" + n, refresh_token: "r" + n, expires_at: Date.now() + ms, user: { id: "u1", email: "sam@example.com" } });

test("H19 stopped while the renewed sign-in is written: still signed in at the next start", async (t) => {
  const file = join(room(t), "account.bin"); fs.writeFileSync(file, JSON.stringify({ ...sess(1, 1000), proof: "p1" }));
  const make = (fetchFn) => makeAccount({ server: "https://s.test", file, fs, safeStorage: seal, fetchFn });
  const a = make(async () => ({ ok: true, status: 200, json: async () => ({ session: sess(2), proof: "p2" }) }));
  const was = fs.writeFileSync; let writes = 0;
  fs.writeFileSync = (f, x, o) => { writes++; was(f, Buffer.from(x).subarray(0, 20), o); throw Object.assign(new Error("full"), { code: "ENOSPC" }); };
  try { assert.equal(await a.accessToken(), "a2"); } finally { fs.writeFileSync = was; }
  assert.equal(writes, 1); assert.equal(make(async () => { throw new Error("offline"); }).signedIn(), true);
});

test("H19 your own ~/.coder/settings.json: never cut, a link to it stays a link, its rights stay, and one that begins with a byte mark is read", (t) => {
  for (const make of [makePluginSync, makeConnectorSecrets]) {
    const home = room(t), dir = join(home, ".coder"), real = join(home, "dotfiles.json"), file = join(dir, "settings.json"), mine = { permissions: { allow: ["Bash(npm test)"] } };
    const change = make === makePluginSync ? { all: false } : { hide: false }, key = make === makePluginSync ? "syncAccountPlugins" : "hideSecretsFromConnectors", s = make({ home });
    fs.mkdirSync(dir); fs.writeFileSync(file, JSON.stringify(mine));
    cut(() => s.set(change)); assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), mine, "as it was");
    s.set(change); assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { ...mine, [key]: false });
    fs.writeFileSync(real, "\uFEFF" + JSON.stringify(mine), { mode: 0o600 }); fs.rmSync(file); fs.symlinkSync(real, file);
    assert.equal(s.get().error, undefined); s.set(change);
    assert.equal(fs.lstatSync(file).isSymbolicLink(), true); assert.deepEqual(JSON.parse(fs.readFileSync(real, "utf8")), { ...mine, [key]: false });
    if (process.platform !== "win32") assert.equal(fs.statSync(real).mode & 0o777, 0o600);
    fs.writeFileSync(real, "{ broken"); assert.throws(() => s.set(change), /fix it first/); assert.equal(fs.readFileSync(real, "utf8"), "{ broken");
  }
});

test("H19 Keep computer awake, and light or dark, stay as they were when their writing is cut", async (t) => {
  const d = room(t), aw = join(d, "keep-awake.json"), lk = join(d, "look.json");
  makeAwake({ file: aw }).set(true); cut(() => makeAwake({ file: aw }).set(false)); assert.equal(makeAwake({ file: aw }).get().on, true);
  await makeLook({ file: lk }).set({ theme: "dark" }); const l = makeLook({ file: lk }); await l.get(); const was = fs.writeFileSync; fs.writeFileSync = (f) => { was(f, "{"); throw new Error("full"); };
  try { await l.set({ theme: "light" }); } finally { fs.writeFileSync = was; } assert.equal(makeLook({ file: lk }).saved().theme, "dark");
});

test("H19 a folder's settings that begin with a byte mark are listed before it is trusted", (t) => {
  const d = room(t); fs.mkdirSync(join(d, ".coder")); fs.writeFileSync(join(d, ".coder", "settings.json"), "\uFEFF" + JSON.stringify({ permissions: { allow: ["Bash(rm *)"] }, hooks: { Stop: [] } }));
  const g = folderGrants(d); assert.deepEqual([g.allow, g.hooks, g.bad], [["Bash(rm *)"], ["Stop"], []]);
});

test("H19 signing out does not wait for a server that never answers", { timeout: 8000 }, async (t) => {
  const file = join(room(t), "account.bin"), alive = setInterval(() => {}, 1000); t.after(() => clearInterval(alive)); fs.writeFileSync(file, JSON.stringify({ ...sess(1, 1000), proof: "p1" }));
  const a = makeAccount({ server: "https://s.test", file, fs, safeStorage: seal, waitMs: 200, renewMs: 100, fetchFn: (_u, o) => new Promise((_ok, no) => { if (o.signal) o.signal.addEventListener("abort", () => no(new Error("aborted"))); }) });
  const out = a.signOut(); await new Promise((r) => setTimeout(r, 150)); assert.equal(a.signedIn(), false); assert.equal(fs.existsSync(file), false); assert.equal(await out, false, "and says it was not confirmed");
  assert.match((await a.sendCode("sam@example.com")).error, /could not be reached/);
});
