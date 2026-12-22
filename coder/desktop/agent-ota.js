// THE AGENT'S CODE OVER THE AIR (2026-12-03; coder/make-agent-bundle.mjs makes it on each deploy). Before a local chat's
// runner starts, the app asks gofarther.dev (the same site it already opens, over HTTPS) for public/agent/manifest.json.
// When it names a version this computer doesn't have, the bundle is downloaded, its size and SHA-256 checked against the
// manifest, unpacked into a new folder beside the app's data, and only then made current. Anything off (offline, a bad
// hash, a path that would leave the folder, no coder-local.mjs) keeps the version already here, or the copy packed with
// the app. The two newest versions are kept, and every version a running chat was started from (hold(): a chat opened on an
// older version kept its tools only until the second deploy after it, the audit of 2026-12-04); the rest are removed once
// nothing runs from them. A version's name is letters, digits, "." and "-", starting with a letter or digit and never with
// "..": nothing else is ever unpacked, made current or deleted.
//
// SIGNED UPDATES (2026-12-19; agent-signing-key.js). Once the app carries our public key, the manifest must also carry a
// signature ("sig") made with our private key over its version, file name, SHA-256 and size. It is checked before the
// bundle is even downloaded; no signature or a wrong one keeps the agent already here and logs one line. A version that
// was installed before the key was in the app is not trusted either: the packed copy runs until a signed one is installed.
// While the key is empty, updates work as before.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { AGENT_PUBLIC_KEY, signedText } = require("./agent-signing-key");

const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/;
/** A version's name: never ".", ".." or a hidden name (".." named the app's own data folder: the audit, 2026-12-04). */
const VERSION = { test: (v) => typeof v === "string" && VERSION_RE.test(v) && !v.includes("..") };
const MAX_BYTES = 30 * 1024 * 1024;
const WAIT_MS = 8000;

/** A rename, tried again for a second: on Windows a virus scanner may still hold what was just written (EPERM, EBUSY). */
async function renameSoon(from, to) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to); }
    catch (e) { if (i >= 5 || !/^(EPERM|EBUSY|EACCES)$/.test(String(e && e.code))) throw e; await new Promise((r) => setTimeout(r, 200)); }
  }
}
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } }

/**
 * `dir`: where versions are kept (the app's data folder/agent). `bundled`: the packed coder-local.mjs. `server`: the site.
 * Returns { script, version, from: "ota" | "bundled" }.
 */
function makeAgentOta({ dir, bundled, server, fetchFn = fetch, now = Date.now, publicKey = AGENT_PUBLIC_KEY, log = (l) => console.warn(l) }) {
  const currentFile = path.join(dir, "current.json");
  // (A key that is there but can't be read refuses every update: never back to unsigned.)
  const signing = String(publicKey || "").trim() !== "";
  let key = null;
  if (signing) { try { key = crypto.createPublicKey(String(publicKey)); if (key.asymmetricKeyType !== "ed25519") key = null; } catch { key = null; } }

  /** Throws unless the manifest is signed with our key. Nothing to check while the app has no key. */
  function checkSignature(m) {
    if (!signing) return;
    if (!key) throw new Error("signature: the app's key can't be read");
    if (typeof m.sig !== "string" || !m.sig) throw new Error("signature: none");
    const sig = Buffer.from(m.sig, "base64");
    let ok = false;
    try { ok = sig.length === 64 && crypto.verify(null, Buffer.from(signedText(m), "utf8"), key, sig); } catch { ok = false; }
    if (!ok) throw new Error("signature: does not match");
  }
  let checking = null;
  const held = new Map(); // version -> how many running runners were started from it

  /** The script to run now: the current downloaded version's when it is whole, else the packed one. */
  function script() {
    const c = readJson(currentFile);
    if (c && VERSION.test(c.version) && (!signing || c.signed === true)) {
      const s = path.join(dir, c.version, "coder-local.mjs");
      if (fs.existsSync(s)) return { script: s, version: c.version, from: "ota" };
    }
    return { script: bundled, version: "bundled", from: "bundled" };
  }

  async function get(url, kind) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), WAIT_MS * (kind === "bundle" ? 4 : 1));
    try {
      const r = await fetchFn(url, { signal: ac.signal, cache: "no-store" });
      if (!r.ok) throw new Error(kind + " " + r.status);
      return Buffer.from(await r.arrayBuffer());
    } finally { clearTimeout(t); }
  }

  /** Unpacks a checked bundle into dir/<version>, through a temporary folder, refusing any path that leaves it. */
  async function unpack(version, gz) {
    const data = JSON.parse(zlib.gunzipSync(gz, { maxOutputLength: MAX_BYTES * 4 }).toString("utf8"));
    if (!data || data.version !== version || !data.files || typeof data.files !== "object") throw new Error("bundle shape");
    if (typeof data.files["coder-local.mjs"] !== "string") throw new Error("no coder-local.mjs");
    if (!VERSION.test(version)) throw new Error("bad version");
    const final = path.join(dir, version);
    const tmp = path.join(dir, "." + version + "-" + crypto.randomBytes(4).toString("hex"));
    fs.mkdirSync(tmp, { recursive: true });
    try {
      for (const [rel, b64] of Object.entries(data.files)) {
        const p = path.resolve(tmp, rel);
        if (!p.startsWith(tmp + path.sep) || rel.includes("\0")) throw new Error("bad path " + rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, Buffer.from(String(b64), "base64"));
      }
      fs.rmSync(final, { recursive: true, force: true, maxRetries: 3 });
      await renameSoon(tmp, final);
    } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
  }

  /** Removes old versions: never the current one, the two newest, `keep`, or one a running runner was started from. */
  function prune(keep = []) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return; }
    const cur = readJson(currentFile);
    const safe = new Set([...keep, cur && cur.version, ...held.keys()].filter(Boolean));
    const isDir = (n) => { try { return fs.lstatSync(path.join(dir, n)).isDirectory(); } catch { return false; } };
    const vers = names.filter((n) => VERSION.test(n) && isDir(n))
      .map((n) => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs })).sort((x, y) => y.t - x.t);
    for (const [i, v] of vers.entries()) if (i >= 2 && !safe.has(v.n)) fs.rmSync(path.join(dir, v.n), { recursive: true, force: true });
    // (Half-made folders of an unpack that was cut short, ".<version>-<8 hex>": nothing else that starts with a dot.)
    for (const n of names) if (/^\.[A-Za-z0-9][A-Za-z0-9.-]{0,63}-[a-f0-9]{8}$/.test(n) && isDir(n)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  }

  /**
   * A RUNNER WAS STARTED FROM THIS SCRIPT: its version is kept until the returned function is called (the runner ended).
   * A script that is not a downloaded version's (the packed copy) holds nothing.
   */
  function hold(scriptFile) {
    const rel = path.relative(dir, String(scriptFile || ""));
    const v = rel.split(path.sep)[0];
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || !VERSION.test(v)) return () => {};
    held.set(v, (held.get(v) || 0) + 1);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const n = (held.get(v) || 1) - 1;
      if (n > 0) held.set(v, n); else { held.delete(v); try { prune(); } catch { /* at the next update */ } }
    };
  }

  /** Checks the site for a newer version and installs it. Never throws: { updated, version, error }. */
  function check() {
    if (checking) return checking;
    checking = (async () => {
      const before = script();
      try {
        const base = String(server || "").replace(/\/+$/, "") + "/agent/";
        const m = JSON.parse((await get(base + "manifest.json?t=" + now(), "manifest")).toString("utf8"));
        const v = String((m && m.version) || "");
        if (!VERSION.test(v) || m.file !== "agent-" + v + ".json.gz" || !/^[a-f0-9]{64}$/.test(String(m.sha256)) || !(m.size > 0 && m.size <= MAX_BYTES)) throw new Error("bad manifest");
        checkSignature(m);
        if (v === before.version && before.from === "ota") return { updated: false, version: v };
        const gz = await get(base + m.file, "bundle");
        if (gz.length !== m.size) throw new Error("size differs");
        if (crypto.createHash("sha256").update(gz).digest("hex") !== m.sha256) throw new Error("hash differs");
        fs.mkdirSync(dir, { recursive: true });
        // (A version a running chat was started from, named again by the site: used as it is, never unpacked over.)
        if (!(held.has(v) && fs.existsSync(path.join(dir, v, "coder-local.mjs")))) await unpack(v, gz);
        try { fs.writeFileSync(currentFile + ".tmp", JSON.stringify({ version: v, at: new Date(now()).toISOString(), ...(signing ? { signed: true } : {}) }));
        await renameSoon(currentFile + ".tmp", currentFile); } catch (e) { fs.rmSync(currentFile + ".tmp", { force: true }); throw e; }
        prune([v, before.version]);
        return { updated: true, version: v };
      } catch (e) {
        const error = String((e && e.message) || e);
        if (error.startsWith("signature:")) { try { log("Coder: refused an agent update from the site (" + error.replace("signature: ", "signature ") + "); keeping " + before.version + "."); } catch { /* logging only */ } }
        return { updated: false, version: before.version, error };
      } finally { checking = null; }
    })();
    return checking;
  }

  return { script, check, hold, prune, inUse: () => [...held.keys()] };
}

module.exports = { makeAgentOta, okVersion: (v) => VERSION.test(v) };
