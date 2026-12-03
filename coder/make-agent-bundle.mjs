// THE AGENT'S CODE OVER THE AIR (2026-12-03; owner: "can we do ota ? so we dont have to make a new build all the time").
// The desktop app runs Coder's agent (coder/container) for local chats. Before, that code was only the copy packed in the
// app, so each change needed a new desktop build (and on a Mac, unsigned, a manual download). Now each deploy also puts
// the agent's code on gofarther.dev: public/agent/manifest.json names the newest bundle, its SHA-256 and size, and
// public/agent/agent-<version>.json.gz holds the files. The app (desktop/agent-ota.js) fetches it, checks the hash and
// size, and runs it; it falls back to the packed copy whenever anything is off.
//
//   node make-agent-bundle.mjs [version]     (from coder/; the deploy button runs it before wrangler deploy)
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** The files the app packs (desktop/package.json extraResources: all of container/ but these). */
export const SKIP = new Set(["Dockerfile", "coder-sandbox-init.sh"]);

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

/** The bundle (gzipped JSON) and its manifest. `version`: letters, digits, dots and dashes. */
export function makeBundle(dir, version) {
  const v = String(version || "").trim();
  if (!/^[A-Za-z0-9.-]{1,64}$/.test(v)) throw new Error("bad version: " + v);
  const files = collect(dir);
  if (!files["coder-local.mjs"]) throw new Error("no coder-local.mjs in " + dir);
  const gz = gzipSync(Buffer.from(JSON.stringify({ version: v, files })), { level: 9 });
  const manifest = { version: v, file: "agent-" + v + ".json.gz", sha256: createHash("sha256").update(gz).digest("hex"), size: gz.length, count: Object.keys(files).length };
  return { gz, manifest };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const here = fileURLToPath(new URL(".", import.meta.url));
  let version = process.argv[2];
  if (!version) { try { version = execSync("git rev-parse --short=12 HEAD", { cwd: here }).toString().trim(); } catch { version = String(Date.now()); } }
  const out = join(here, "public", "agent");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const { gz, manifest } = makeBundle(join(here, "container"), version);
  writeFileSync(join(out, manifest.file), gz);
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest));
  console.log("agent bundle " + manifest.version + ": " + manifest.count + " files, " + manifest.size + " bytes");
}
