// Signed agent updates (agent-signing-key.js, agent-ota.js, make-agent-bundle.mjs, make-signing-key.yml), 2026-12-19.
// Every key here is made inside the test; the real private key is only ever the GitHub secret AGENT_SIGNING_KEY.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { generateKeyPairSync, sign } from "node:crypto";
import { makeBundle, signManifest, writeBundle } from "../../make-agent-bundle.mjs";

const require = createRequire(import.meta.url);
const { makeAgentOta } = require("../agent-ota.js");
const { AGENT_PUBLIC_KEY, signedText } = require("../agent-signing-key.js");

const pair = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { pub: publicKey.export({ type: "spki", format: "pem" }), priv: privateKey.export({ type: "pkcs8", format: "pem" }) };
};
const K = pair(), OTHER = pair();

function src(tag) {
  const d = mkdtempSync(join(tmpdir(), "sig-src-"));
  writeFileSync(join(d, "coder-local.mjs"), "export const v = '" + tag + "';\n");
  return d;
}
function site(entries) {
  let current = null; const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    const name = url.split("/agent/")[1].split("?")[0];
    const body = name === "manifest.json" ? (current ? Buffer.from(JSON.stringify(current.manifest)) : null) : (Object.values(entries).find((b) => b.manifest.file === name) || {}).gz;
    if (!body) return { ok: false, status: 404 };
    return { ok: true, status: 200, arrayBuffer: async () => body };
  };
  return { fetchFn, calls, use: (v) => { current = entries[v]; } };
}
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "sig-dir-"));
  const bundled = join(mkdtempSync(join(tmpdir(), "sig-packed-")), "coder-local.mjs");
  writeFileSync(bundled, "packed");
  return { dir, bundled };
}
function signed(tag, v, priv = K.priv) {
  const b = makeBundle(src(tag), v);
  return { gz: b.gz, manifest: signManifest(b.manifest, priv, "") };
}
function ota(s, opts = {}) {
  const { dir, bundled } = opts.at || setup();
  const lines = [];
  const o = makeAgentOta({ dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn, publicKey: K.pub, log: (l) => lines.push(l), ...opts });
  return { o, lines, dir, bundled };
}

test("SIG1 the key starts empty, and the signed text names the version, file, hash and size", () => {
  assert.equal(AGENT_PUBLIC_KEY, "", "empty until the owner has made the key; then the public half goes here");
  const t = signedText({ version: "v1", file: "agent-v1.json.gz", sha256: "a".repeat(64), size: 5, count: 9 });
  assert.equal(t, "gofarther-agent-v1\nv1\nagent-v1.json.gz\n" + "a".repeat(64) + "\n5");
});

test("SIG2 a good signature is accepted, installed and run", async () => {
  const b = { v1: signed("one", "v1") };
  assert.match(b.v1.manifest.sig, /^[A-Za-z0-9+/]{86}==$/);
  const s = site(b); s.use("v1");
  const { o, lines, dir } = ota(s);
  assert.deepEqual(await o.check(), { updated: true, version: "v1" });
  assert.equal(o.script().script, join(dir, "v1", "coder-local.mjs"));
  assert.equal(JSON.parse(readFileSync(join(dir, "current.json"), "utf8")).signed, true);
  assert.deepEqual(lines, []);
  assert.deepEqual(await o.check(), { updated: false, version: "v1" }, "the same signed version is not fetched again");
});

test("SIG3 refused, the agent here kept, one line logged: no signature, a changed bundle, a changed manifest, a swapped version, another key", async () => {
  const good = signed("ok", "v1"), two = signed("two", "v2");
  const cases = {
    "no signature": { v1: { ...good, manifest: { ...good.manifest, sig: undefined } } },
    "empty signature": { v1: { ...good, manifest: { ...good.manifest, sig: "" } } },
    "junk signature": { v1: { ...good, manifest: { ...good.manifest, sig: "bm90IGEgc2ln" } } },
    // The bundle changed and the hash with it (someone made their own): the signature no longer fits.
    "changed bundle": (() => { const evil = makeBundle(src("evil"), "v1"); return { v1: { gz: evil.gz, manifest: { ...evil.manifest, sig: good.manifest.sig } } }; })(),
    "changed size": { v1: { ...good, manifest: { ...good.manifest, size: good.manifest.size + 1 } } },
    "changed hash": { v1: { ...good, manifest: { ...good.manifest, sha256: two.manifest.sha256 } } },
    // v2's signed manifest under v1's name and file, and the other way: the signature is for the other version.
    "swapped version": { v1: { gz: two.gz, manifest: { ...two.manifest, version: "v1", file: "agent-v1.json.gz" } } },
    "another key": { v1: signed("ok", "v1", OTHER.priv) },
  };
  for (const [name, entries] of Object.entries(cases)) {
    const s = site(entries); s.use("v1");
    const { o, lines } = ota(s);
    const r = await o.check();
    assert.equal(r.updated, false, name);
    assert.match(r.error, /^signature: (none|does not match)$/, name + ": " + r.error);
    assert.equal(o.script().from, "bundled", name + ": the packed copy still runs");
    assert.equal(lines.length, 1, name);
    assert.match(lines[0], /^Coder: refused an agent update from the site \(signature (none|does not match)\); keeping bundled\.$/, name);
    assert.ok(!s.calls.some((u) => u.includes(".json.gz")), name + ": the bundle is not even downloaded");
  }
});

test("SIG4 a refused update keeps the signed version already installed", async () => {
  const b = { v1: signed("one", "v1"), v2: { ...signed("two", "v2") } };
  b.v2.manifest = { ...b.v2.manifest, sig: undefined };
  const s = site(b); s.use("v1");
  const { o, lines, dir } = ota(s);
  await o.check();
  s.use("v2");
  const r = await o.check();
  assert.equal(r.updated, false); assert.equal(r.version, "v1");
  assert.equal(o.script().version, "v1");
  assert.equal(existsSync(join(dir, "v2")), false, "nothing of v2 saved");
  assert.match(lines[0], /keeping v1\.$/);
});

test("SIG5 the empty key keeps the old way: unsigned updates install (hash and size still checked)", async () => {
  const b = { v1: makeBundle(src("one"), "v1") };
  const s = site(b); s.use("v1");
  const { o, lines, dir } = ota(s, { publicKey: "" });
  assert.deepEqual(await o.check(), { updated: true, version: "v1" });
  assert.equal(o.script().version, "v1");
  assert.equal("signed" in JSON.parse(readFileSync(join(dir, "current.json"), "utf8")), false);
  assert.deepEqual(lines, []);
  // A signed manifest is fine there too.
  const s2 = site({ v2: signed("two", "v2") }); s2.use("v2");
  assert.equal((await ota(s2, { publicKey: "" }).o.check()).updated, true);
});

test("SIG6 once the app has the key, a version installed unsigned before is not run; the next signed check installs it again", async () => {
  const at = setup();
  const plain = makeBundle(src("old"), "v1");
  const s = site({ v1: plain }); s.use("v1");
  await makeAgentOta({ ...at, server: "https://x.dev", fetchFn: s.fetchFn, publicKey: "" }).check();
  const { o } = ota(s, { at });
  assert.equal(o.script().from, "bundled", "unsigned install not trusted once the key is there");
  const s2 = site({ v1: signed("new", "v1") }); s2.use("v1");
  const { o: o2 } = ota(s2, { at });
  assert.deepEqual(await o2.check(), { updated: true, version: "v1" });
  assert.equal(o2.script().from, "ota");
  assert.match(readFileSync(o2.script().script, "utf8"), /new/);
});

test("SIG7 a key that can't be read refuses every update (never back to unsigned)", async () => {
  for (const bad of ["not a key", generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ type: "spki", format: "pem" })]) {
    const s = site({ v1: signed("one", "v1") }); s.use("v1");
    const { o, lines } = ota(s, { publicKey: bad });
    const r = await o.check();
    assert.equal(r.updated, false); assert.match(r.error, /signature: the app's key can't be read/);
    assert.equal(lines.length, 1);
  }
});

test("SIG8 the deploy's script signs when AGENT_SIGNING_KEY is set and warns (not fails) when it isn't", () => {
  const dir = src("deploy");
  // Set: signed, and the signature checks out with the public half.
  let out = join(mkdtempSync(join(tmpdir(), "sig-out-")), "agent"), log = [];
  let m = writeBundle({ dir, out, version: "v7", env: { AGENT_SIGNING_KEY: K.priv }, log: (l) => log.push(l), publicPem: K.pub });
  assert.match(m.sig, /^[A-Za-z0-9+/]{86}==$/);
  assert.deepEqual(JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")), m);
  assert.ok(existsSync(join(out, "agent-v7.json.gz")));
  assert.ok(!log.some((l) => /warning/.test(l))); assert.match(log.at(-1), /, signed$/);
  assert.ok(!log.join("\n").includes("PRIVATE KEY"), "the key is never printed");
  // Not set: unsigned, with a warning, and no failure.
  out = join(mkdtempSync(join(tmpdir(), "sig-out-")), "agent"); log = [];
  m = writeBundle({ dir, out, version: "v7", env: {}, log: (l) => log.push(l), publicPem: K.pub });
  assert.equal(m.sig, undefined);
  assert.match(log[0], /^::warning::AGENT_SIGNING_KEY is not set/);
  assert.match(log.at(-1), /, not signed$/);
  // A key that doesn't match the app's public key, or isn't a key, stops the deploy without printing it.
  assert.throws(() => writeBundle({ dir, out, version: "v7", env: { AGENT_SIGNING_KEY: OTHER.priv }, log: () => {}, publicPem: K.pub }), (e) => /does not match the public key/.test(e.message) && !e.message.includes("PRIVATE"));
  assert.throws(() => writeBundle({ dir, out, version: "v7", env: { AGENT_SIGNING_KEY: "-----BEGIN PRIVATE KEY-----\nxx\n-----END PRIVATE KEY-----" }, log: () => {} }), (e) => /can't be read/.test(e.message) && !e.message.includes("xx"));
  // While the app's key is empty, any Ed25519 key signs (the secret comes before the public key is put in the app).
  assert.ok(signManifest(makeBundle(dir, "v8").manifest, OTHER.priv, "").sig);
  // What it signs is what the app checks.
  const raw = sign(null, Buffer.from(signedText(m)), K.priv).toString("base64");
  assert.equal(signManifest(m, K.priv, K.pub).sig, raw, "Ed25519 is deterministic: same text, same signature");
});

test("SIG9 the workflows: the deploy hands the secret to the bundle step only; the key workflow never prints or uploads the private key", () => {
  const wf = (n) => readFileSync(new URL("../../../.github/workflows/" + n, import.meta.url), "utf8");
  const d = wf("deploy-coder.yml");
  assert.equal(d.match(/AGENT_SIGNING_KEY/g).length, 3, "the comment and the one step (its name and the secret)");
  assert.match(d, /env:\n\s+AGENT_SIGNING_KEY: \$\{\{ secrets\.AGENT_SIGNING_KEY \}\}\n\s+run: node make-agent-bundle\.mjs/);
  const k = wf("make-signing-key.yml");
  assert.match(k, /workflow_dispatch/);
  assert.match(k, /openssl genpkey -algorithm ed25519/);
  assert.match(k, /gh secret set AGENT_SIGNING_KEY --repo "\$REPO" < "\$d\/private\.pem"/);
  assert.doesNotMatch(k, /upload-artifact/, "a public repository's run downloads are open to anyone signed in");
  assert.doesNotMatch(k, /cat "\$d\/private\.pem"|echo .*private\.pem/);
  assert.match(k, /cat "\$d\/public\.pem"/);
  assert.match(k, /shred -u "\$d\/private\.pem"/);
  assert.match(k, /\[ "\$REPLACE" != "REPLACE" \]/, "an existing key is not replaced by accident");
  assert.match(k, /permissions:\n\s+contents: read/);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.build.files.includes("agent-signing-key.js"), "packed with the app");
});
