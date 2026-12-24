// THE AGENT'S CODE OVER THE AIR (2026-12-03; owner: "can we do ota ? so we dont have to make a new build all the time").
// The desktop app runs Coder's agent (coder/container) for local chats. Before, that code was only the copy packed in the
// app, so each change needed a new desktop build (and on a Mac, unsigned, a manual download). Now each deploy also puts
// the agent's code on gofarther.dev: public/agent/manifest.json names the newest bundle, its SHA-256 and size, and
// public/agent/agent-<version>.json.gz holds the files. The app (desktop/agent-ota.js) fetches it, checks the hash and
// size, and runs it; it falls back to the packed copy whenever anything is off.
//
// SIGNED (2026-12-19): when the deploy has the secret AGENT_SIGNING_KEY (an Ed25519 private key, PEM), the manifest also
// gets "sig", our signature over its version, file name, SHA-256 and size (desktop/agent-signing-key.js says the exact
// text). Apps that carry the public key install only signed updates. Without the secret the bundle is made unsigned, with
// a warning, so a deploy never fails for it. A key that doesn't match the public key in the app stops the deploy.
//
//   node make-agent-bundle.mjs [version]     (from coder/; the deploy button runs it before wrangler deploy)
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const { AGENT_PUBLIC_KEY, signedText } = createRequire(import.meta.url)("./desktop/agent-signing-key.js");

/** All of container/ but these. */
export const SKIP = new Set(["Dockerfile"]);
// (coder-sandbox-init.sh goes along since 2026-12-24: the app doesn't use it, but the cloud machines, which take this same
// bundle, start their commands' sandbox with it.)
/** Which machine this code needs (container/coder-hub.mjs MACHINE_LEVEL); 0 when the folder has no hub. */
const levelOf = (files) => Number((/^export const MACHINE_LEVEL = (\d+);/m.exec(Buffer.from(files["coder-hub.mjs"] || "", "base64").toString("utf8")) || [])[1]) || 0;

/** { files: { "rel/path": base64 } } of a folder, in a fixed order. */
export function collect(dir) {
  const files = {};
  const walk = (d) => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { if (n !== "node_modules" && !n.startsWith(".")) walk(p); continue; }
      const rel = relative(dir, p).split(sep).join("/");
      if (SKIP.has(rel)) continue;
      files[rel] = readFileSync(p).toString("base64");
    }
  };
  walk(dir);
  return files;
}

/**
 * The bundle (gzipped JSON) and its manifest. `version`: letters, digits, dots and dashes. `made`: when (ms). It is inside
 * the bundle, so the signature covers it, and it is how a cloud machine tells an older version from a newer one (a
 * version's name has no order); the manifest's copies of `made` and `level` only save a download.
 */
export function makeBundle(dir, version, { made = Date.now() } = {}) {
  const v = String(version || "").trim();
  if (!/^[A-Za-z0-9.-]{1,64}$/.test(v)) throw new Error("bad version: " + v);
  const files = collect(dir);
  if (!files["coder-local.mjs"]) throw new Error("no coder-local.mjs in " + dir);
  const level = levelOf(files);
  const gz = gzipSync(Buffer.from(JSON.stringify({ version: v, made, level, files })), { level: 9 });
  const manifest = { version: v, file: "agent-" + v + ".json.gz", sha256: createHash("sha256").update(gz).digest("hex"), size: gz.length, count: Object.keys(files).length, made, level };
  return { gz, manifest };
}

/**
 * The manifest with "sig" added: an Ed25519 signature, base64, made with `privatePem`. Throws (without the key's text)
 * when the key can't be read, isn't Ed25519, or doesn't match `publicPem` (the app's key) when that is filled in.
 */
export function signManifest(manifest, privatePem, publicPem = AGENT_PUBLIC_KEY) {
  let key;
  try { key = createPrivateKey(String(privatePem)); } catch { throw new Error("AGENT_SIGNING_KEY can't be read as a private key (PEM)"); }
  if (key.asymmetricKeyType !== "ed25519") throw new Error("AGENT_SIGNING_KEY is not an Ed25519 key");
  const text = Buffer.from(signedText(manifest), "utf8");
  const sig = sign(null, text, key);
  if (String(publicPem || "").trim() && !verify(null, text, createPublicKey(String(publicPem)), sig)) {
    throw new Error("AGENT_SIGNING_KEY does not match the public key in desktop/agent-signing-key.js: the apps would refuse this update");
  }
  return { ...manifest, sig: sig.toString("base64") };
}

/** Makes the bundle and its manifest in `out`, signed when env.AGENT_SIGNING_KEY is set. Returns the manifest. */
export function writeBundle({ dir, out, version, env = process.env, log = console.log, publicPem = AGENT_PUBLIC_KEY }) {
  const made = makeBundle(dir, version);
  let manifest = made.manifest;
  const pem = String(env.AGENT_SIGNING_KEY || "").trim();
  if (pem) manifest = signManifest(manifest, pem, publicPem);
  else log("::warning::AGENT_SIGNING_KEY is not set: the agent's code goes out UNSIGNED. Apps that carry the public key will refuse it and keep the agent they have. See \"Signed agent updates\" in coder/README.md.");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, manifest.file), made.gz);
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest));
  log("agent bundle " + manifest.version + ": " + manifest.count + " files, " + manifest.size + " bytes, " + (manifest.sig ? "signed" : "not signed"));
  return manifest;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const here = fileURLToPath(new URL(".", import.meta.url));
  let version = process.argv[2];
  if (!version) { try { version = execSync("git rev-parse --short=12 HEAD", { cwd: here }).toString().trim(); } catch { version = String(Date.now()); } }
  try {
    writeBundle({ dir: join(here, "container"), out: join(here, "public", "agent"), version });
  } catch (e) {
    console.error("::error::" + String((e && e.message) || e));
    process.exit(1);
  }
}
