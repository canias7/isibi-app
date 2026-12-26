// PLUGINS INSTALLED ON THIS COMPUTER (2026-12-09; owner: "match the reference app"). The desktop app adds marketplaces and
// installs, updates and removes plugins here, on the person's own computer (git and downloads from the computer), not through
// the Worker; the account's plugins still sync as before (local-plugins.mjs, `<name>@synced`). What it keeps, under ~/.coder:
//   plugins/known_marketplaces.json   { name: { source, installLocation, lastUpdated, declaredBy? } }
//   plugins/marketplaces/<name>/      a git or directory marketplace's copy (a url / file / settings one keeps its JSON there)
//   plugins/cache/<mk>/<plugin>/<ver>/ each installed plugin's files
//   plugins/installed_plugins.json    { version: 2, plugins: { "<name>@<mk>": [{ scope, installPath, version, gitCommitSha?,
//                                       installedAt, autoInstalled?, requiredBy? }] } } (local-plugins.mjs installedFor reads it)
//   settings.json enabledPlugins       { "<name>@<mk>": true|false }
// The rules follow the reference app's marketplace and dependency docs (plugins/marketplace-reference.md, dependencies.md,
// security.md, troubleshooting.md): reserved and look-alike names (refused when added and on every load), sources of every
// kind, entry paths that must stay inside, symlinks that leave a plugin skipped, commit pins, submodules, engines,
// dependencies (auto-installed, listed, pruned, never disabled while needed), renames and validation.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, lstatSync, statSync, realpathSync, rmSync, copyFileSync, readlinkSync, renameSync, cpSync } from "node:fs";
import { join, resolve, isAbsolute, relative, sep, dirname, basename } from "node:path";
import { execFile } from "node:child_process";
import { gitUrlError, gitRefError, gitSafetyArgs, gitSafeEnv } from "./plugin-git-safety.mjs";
import { homedir } from "node:os";
import { MARKET_NAME_RE, entryPartsOf, manifestWithEntry, marketplaceNameError, parseV, satisfies, validRange } from "./plugin-rules.mjs";
export { MARKET_NAME_RE };

const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const readJson = (f) => { try { const j = JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "")); return j && typeof j === "object" ? j : null; } catch { return null; } };
const writeJson = (f, j) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(j, null, 2) + "\n"); };
const seg = (x) => String(x || "").replace(/[^A-Za-z0-9_.-]/g, "-").replace(/^\.+/, "_").slice(0, 80) || "_";
export const PLUGIN_NAME_RE = /^[a-z0-9][a-z0-9_.-]{0,63}$/i;

// ── NAMES ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export { RESERVED_NAMES, INTERNAL_NAMES, officialSource, marketplaceNameError } from "./plugin-rules.mjs";
/**
 * Whether a marketplace on this computer still loads: its name (above), then its recorded git address, checked again on every
 * load like the reference app ("Marketplace <name> is added but ignored. Its git URL can't be used: <reason>"). → null or why.
 */
export function marketplaceLoadError(name, src = null) {
  const ne = marketplaceNameError(name, src);
  if (ne) return ne;
  const s = obj(src);
  const bad = s.source === "git" ? gitUrlError(String(s.url || "")) || gitRefError(s.ref) : s.source === "github" ? gitRefError(s.ref) : null;
  return bad ? "Marketplace " + name + " is added but ignored. Its git URL can't be used: " + bad + ". Remove it and add it again from a supported address." : null;
}
/** The same marketplace name from a different source (troubleshooting.md wording). */
export const sameNameError = (name, had, now) => "Marketplace '" + name + "' is already installed from a different source (" + sourceLabel(had) + "). Remove it first to add it from " + sourceLabel(now) + ".";
export function sourceLabel(src) {
  const s = obj(src);
  if (s.source === "github") return s.repo + (s.ref ? "#" + s.ref : "");
  if (s.source === "git" || s.source === "url") return String(s.url || "") + (s.ref ? "#" + s.ref : "");
  if (s.source === "file" || s.source === "directory") return String(s.path || "");
  if (s.source === "settings") return "settings (" + String(s.name || "") + ")";
  return "?";
}
const sameSource = (a, b) => sourceLabel(a) === sourceLabel(b) && obj(a).source === obj(b).source;

// ── SOURCES ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * What the person typed, or an extraKnownMarketplaces `source` object, as a marketplace source: { source: "github", repo,
 * ref?, path? } | { source: "git", url, ref? } | { source: "url", url, headers?, headersHelper? } | { source: "file", path } |
 * { source: "directory", path } | { source: "settings", name, plugins } | { error }.
 */
export function parseMarketplaceSource(raw, opts = {}) {
  const src = parseSource0(raw, opts);
  // (A branch or tag after "#" is never an option or a path trick: "owner/repo#--upload-pack=..." is refused.)
  const re = src && !src.error && (src.source === "github" || src.source === "git") ? gitRefError(src.ref) : null;
  return re ? { error: re } : src;
}
function parseSource0(raw, { cwd = process.cwd() } = {}) {
  if (raw && typeof raw === "object") {
    const s = obj(raw), kind = String(s.source || "");
    if (kind === "github" && /^[\w-]{1,39}\/[\w.-]{1,100}$/.test(String(s.repo || ""))) return gitRefError(s.ref) ? { error: gitRefError(s.ref) } : { source: "github", repo: s.repo, ...(s.ref ? { ref: String(s.ref) } : {}), ...(s.path ? { path: String(s.path) } : {}) };
    if (kind === "git") {
      const ue = gitUrlError(String(s.url || "")) || gitRefError(s.ref);
      if (ue) return { error: ue };
      return { source: "git", url: s.url, ...(s.ref ? { ref: String(s.ref) } : {}) };
    }
    if (kind === "url" && /^https?:\/\/\S+$/.test(String(s.url || ""))) {
      const helper = typeof s.headersHelper === "string" ? s.headersHelper : "";
      if (/\$\{user_config/.test(helper)) return { error: "headersHelper can't use ${user_config...}: a marketplace's helper runs before any plugin's options exist" };
      return { source: "url", url: s.url, ...(s.headers && typeof s.headers === "object" ? { headers: Object.fromEntries(Object.entries(s.headers).filter(([, v]) => typeof v === "string")) } : {}), ...(helper ? { headersHelper: helper } : {}) };
    }
    if ((kind === "file" || kind === "directory") && typeof s.path === "string" && s.path) return { source: kind, path: resolve(cwd, s.path) };
    if (kind === "settings" && typeof s.name === "string" && Array.isArray(s.plugins)) return { source: "settings", name: s.name, plugins: s.plugins };
    return { error: "That marketplace source is not one Coder knows: github, git, url, file, directory or settings" };
  }
  const t = String(raw || "").trim();
  let m = /^([A-Za-z0-9-]{1,39})\/([\w.-]{1,100}?)(?:[#@]([\w./-]{1,200}))?$/.exec(t);
  if (m && !existsSync(resolve(cwd, t))) return { source: "github", repo: m[1] + "/" + m[2].replace(/\.git$/, ""), ...(m[3] ? { ref: m[3] } : {}) };
  m = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?\/?(?:#([\w./-]{1,200}))?$/.exec(t);
  if (m) return { source: "github", repo: m[1] + "/" + m[2], ...(m[3] ? { ref: m[3] } : {}) };
  // (The forms the reference names: user@host:path, an address ending in .git, one holding /_git/ (Azure DevOps), and a
  // repository on gitlab.com. 2026-12-26.)
  m = /^((?:https?:\/\/|ssh:\/\/|[\w.-]+@[\w.-]+:(?!\/\/))\S+?)(?:#([\w./-]{1,200}))?$/.exec(t);
  if (m && (/\.git$/.test(m[1]) || /^(ssh:\/\/|[\w.-]+@)/.test(m[1]) || /\/_git\//.test(m[1]) || (/^https?:\/\/gitlab\.com(\/[\w.-]+){2,}\/?$/.test(m[1]) && !/\.json$/i.test(m[1])))) {
    const ue = gitUrlError(m[1]) || gitRefError(m[2]);
    if (ue) return { error: ue };
    return { source: "git", url: m[1], ...(m[2] ? { ref: m[2] } : {}) };
  }
  // (Any other address git could be pointed at, such as ext::, fd:: or one starting with "-", is refused with the reason.)
  if (/^[A-Za-z][A-Za-z0-9+.-]*::/.test(t) || t.startsWith("-") || /^[^@/:\s]+@[^:/\s]+:/.test(t)) return { error: gitUrlError(t) || "Invalid git URL" };
  if (/^https?:\/\/\S+$/.test(t)) return { source: "url", url: t };
  if (t && (t.startsWith("/") || t.startsWith("./") || t.startsWith("../") || t.startsWith("~") || /^[A-Za-z]:[\\/]/.test(t) || existsSync(resolve(cwd, t)))) {
    const p = resolve(cwd, t.replace(/^~(?=$|[\\/])/, homedir()));
    if (/\.json$/i.test(p)) return { source: "file", path: p };
    return { source: "directory", path: p };
  }
  return { error: "Give owner/repo, a git URL, a marketplace.json URL, or a folder or marketplace.json file on this computer" };
}

/** An entry's relative path: refused when absolute, with a backslash, on the network, or leaving the marketplace. */
export function entryPathError(p) {
  const s = String(p || "");
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || s.startsWith("//") || s.startsWith("\\\\")) return "Plugin source \"" + s + "\" is a network path: write a relative path such as ./plugins/name";
  if (isAbsolute(s) || /^[A-Za-z]:/.test(s)) return "Plugin source \"" + s + "\" is an absolute path: write a relative path such as ./plugins/name";
  if (s.replace(/^\.\//, "").includes("\\")) return "Plugin source \"" + s + "\" contains a backslash: write the path with forward slashes";
  if (s.split("/").includes("..")) return "Plugin source \"" + s + "\" leaves the marketplace directory (it contains ..)";
  return null;
}

// ── VERSIONS ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
export { satisfies, validRange } from "./plugin-rules.mjs";
/** The engines check: an entry's `engines.coder` range against Coder's version → null or the reason. */
export function enginesError(entry, coderVersion) {
  const e = entry && entry.engines;
  if (e === undefined) return null;
  if (!e || typeof e !== "object" || Array.isArray(e)) return null; // (ignored at load time)
  const r = e.coder;
  if (r === undefined || !validRange(r)) return null;
  return satisfies(coderVersion, r) ? null : "Plugin \"" + entry.name + "\" needs Coder " + r + "; this is Coder " + coderVersion;
}

// ── RENAMES ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A former name through the marketplace's `renames` map: → { name } (current), { removed: true }, { error }, or null (not renamed). */
export function resolveRename(mk, name) {
  const renames = obj(mk && mk.renames), names = new Set((Array.isArray(mk && mk.plugins) ? mk.plugins : []).map((p) => String(p && p.name)));
  if (!Object.prototype.hasOwnProperty.call(renames, name)) return null;
  const seen = new Set([name]);
  let cur = name;
  for (;;) {
    const t = renames[cur];
    if (t === null) return { removed: true };
    if (typeof t !== "string" || !PLUGIN_NAME_RE.test(t)) return { error: "target \"" + t + "\" is not a valid plugin name (PluginIdSchema)" };
    if (seen.has(t)) return { error: "chain does not resolve (cycle) — target must be a name in plugins[], a key in renames, or null" };
    seen.add(t);
    if (names.has(t)) return { name: t };
    if (!Object.prototype.hasOwnProperty.call(renames, t)) return { error: "chain does not resolve (\"" + t + "\" not found) — target must be a name in plugins[], a key in renames, or null" };
    cur = t;
  }
}

// ── FILES ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Copies a plugin folder, skipping what isn't safe: a symlink whose target leaves the folder, and anything that isn't a plain
 * file or folder. → { skipped: [relative paths with the reason] }.
 */
export function copyPluginTree(src, dst) {
  const top = realpathSync(src), skipped = [];
  const walk = (from, to, depth) => {
    if (depth > 30) { skipped.push(relative(top, from) + " (too deep)"); return; }
    mkdirSync(to, { recursive: true });
    for (const n of readdirSync(from).sort()) {
      if (n === ".git") continue;
      const f = join(from, n), t = join(to, n), rel = relative(top, f);
      let st = lstatSync(f);
      if (st.isSymbolicLink()) {
        let real;
        try { real = realpathSync(f); } catch { skipped.push(rel + " (broken symlink)"); continue; }
        if (real !== top && !real.startsWith(top + sep)) { skipped.push(rel + " (symlink outside the plugin: " + String(readlinkSync(f)).slice(0, 200) + ")"); continue; }
        st = statSync(real);
        if (st.isDirectory()) { walk(real, t, depth + 1); continue; }
        if (st.isFile()) { copyFileSync(real, t); continue; }
        skipped.push(rel + " (not a file or folder)");
        continue;
      }
      if (st.isDirectory()) walk(f, t, depth + 1);
      else if (st.isFile()) copyFileSync(f, t);
      else skipped.push(rel + " (not a file or folder)");
    }
  };
  walk(top, dst, 0);
  return { skipped };
}

// ── GIT ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const GIT_MS = 120_000;
// (Every git run here gets the locked-down environment: GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", no askpass, ssh in
// batch mode with strict host keys; plugin-git-safety.mjs. A command that isn't git, such as a headersHelper, keeps the app's.)
const defaultRun = (cmd, args, opts = {}) => new Promise((ok) => execFile(cmd, args, { timeout: GIT_MS, maxBuffer: 4 << 20, env: cmd === "git" ? gitSafeEnv(process.env) : { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" }, ...opts }, (err, stdout, stderr) => ok({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, stdout: String(stdout || ""), stderr: String(stderr || (err && err.message) || "") })));
const ghUrl = (repo) => "https://github.com/" + repo + ".git";
const SHA_RE = /^[0-9a-f]{40}$/;
/** git's failure in plain words: a host key not yet accepted or changed, a sign-in it couldn't ask for, a timeout. */
export function gitCloneError(stderr) {
  const e = String(stderr || "").trim(), tail = ": " + e.slice(0, 300);
  if (/timed out|ETIMEDOUT|SIGTERM/.test(e)) return "Git clone timed out after 120s" + tail;
  if (/REMOTE HOST IDENTIFICATION HAS CHANGED|Host key verification failed[\s\S]*(changed|Offending)|Offending .* key/i.test(e)) return "SSH host key has changed (server key rotation or possible man-in-the-middle). Remove the old entry with ssh-keygen -R <host>, check the new fingerprint, then try again" + tail;
  if (/No (?:RSA|ECDSA|ED25519|[A-Z0-9]+ )?host key is known|Host key verification failed/i.test(e)) return "SSH host key is not in your known_hosts file. Connect once yourself (ssh -T git@<host>) to check and accept its fingerprint, or use the https:// address" + tail;
  if (/terminal prompts disabled|could not read Username|could not read Password|Cannot prompt because user interactivity has been disabled|unable to get password from user/i.test(e)) return "HTTPS authentication failed. Coder runs this clone with git's prompts and askpass programs turned off, so git needs a credential it can get without asking, such as one your credential helper already holds" + tail;
  if (/Permission denied \(publickey|Could not read from remote repository/i.test(e)) return "SSH authentication failed. Your SSH key must work without a passphrase prompt (ssh -T git@<host>), or use the https:// address" + tail;
  return "git clone failed" + tail;
}
/** The submodules a plugin at `sub` (relative, "" for the root) needs: those it is inside, or that are inside it. */
export function submodulesFor(gitmodules, sub) {
  const paths = [...String(gitmodules || "").matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)].map((m) => m[1].replace(/\/+$/, ""));
  const p = String(sub || "").replace(/^\.\/|\/+$/g, "");
  if (!p) return paths;
  return paths.filter((s) => s === p || p.startsWith(s + "/") || s.startsWith(p + "/"));
}
/** Clones `url` at `ref` (or pins `sha`) into `dir`, with the submodules `sub` needs. → { ok, commit } or { error }. */
export async function gitFetch(url, dir, { ref = "", sha = "", sub = "", run = defaultRun } = {}) {
  if (sha && !SHA_RE.test(sha)) return { error: "sha must be a full 40-character lowercase commit SHA" };
  // (Checked before git runs, whatever asked for it: a marketplace, a plugin entry's url or git-subdir, an update.)
  const bad = gitUrlError(String(url || "")) || gitRefError(ref);
  if (bad) return { error: bad };
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const env = gitSafeEnv(process.env), safe = gitSafetyArgs(url);
  const g = (args, cwd = dir) => run("git", [...safe, ...args], { cwd, env });
  let r;
  if (sha || (ref && SHA_RE.test(ref))) {
    const want = sha || ref;
    for (const a of [["init", "-q"], ["remote", "add", "--", "origin", url]]) { r = await g(a); if (r.code) return { error: "git: " + r.stderr.trim().slice(0, 300) }; }
    r = await g(["fetch", "-q", "--depth", "1", "--", "origin", want]);
    if (r.code && ref && sha) r = await g(["fetch", "-q", "--", "origin", ref]);
    if (r.code) return { error: "Could not fetch commit " + want + ": " + r.stderr.trim().slice(0, 300) };
    r = await g(["checkout", "-q", want]);
    if (r.code) return { error: "Could not check out commit " + want + ": " + r.stderr.trim().slice(0, 300) };
  } else {
    r = await g(["clone", "-q", "--depth", "1", "--no-local", ...(ref ? ["--branch", ref] : []), "--", url, dir]);
    if (r.code) return { error: gitCloneError(r.stderr) };
  }
  let gm = null;
  try { gm = readFileSync(join(dir, ".gitmodules"), "utf8"); } catch { gm = null; }
  const subs = gm ? submodulesFor(gm, sub) : [];
  if (subs.length) {
    r = await g(["submodule", "update", "-q", "--init", "--recursive", "--depth", "1", "--", ...subs]);
    if (r.code) return { error: "Could not fetch the plugin's git submodules: " + r.stderr.trim().slice(0, 300) };
  }
  r = await g(["rev-parse", "HEAD"]);
  const commit = r.code ? "" : r.stdout.trim();
  if (sha && commit && commit !== sha) return { error: "The checked-out commit " + commit + " is not the pinned " + sha };
  return { ok: true, commit, submodules: subs };
}

// ── HEADERS ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A url marketplace's request headers: `headers`, then what `headersHelper` prints (one JSON object). */
export async function headersFor(src, { run = defaultRun, home = process.env.HOME || "" } = {}) {
  const out = { ...obj(src.headers) };
  if (src.headersHelper) {
    if (/\$\{user_config/.test(src.headersHelper)) return { error: "headersHelper can't use ${user_config...}" };
    const r = process.platform === "win32" ? await run("cmd.exe", ["/d", "/s", "/c", src.headersHelper], { cwd: home, timeout: 30_000 }) : await run("sh", ["-c", src.headersHelper], { cwd: home, timeout: 30_000 });
    if (r.code) return { error: "headersHelper failed: " + r.stderr.trim().slice(0, 200) };
    let j; try { j = JSON.parse(r.stdout); } catch { return { error: "headersHelper must print one JSON object of headers" }; }
    for (const [k, v] of Object.entries(obj(j))) if (typeof v === "string") out[k] = v;
  }
  return { headers: out };
}

// ── THE STORE ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Everything the installer keeps on this computer, for one home folder. */
export function makeLocalPlugins({ home, coderVersion = "0.0.0", run = defaultRun, fetchFn = fetch, now = () => Date.now() } = {}) {
  const base = join(home, ".coder", "plugins");
  const knownF = join(base, "known_marketplaces.json"), installedF = join(base, "installed_plugins.json"), settingsF = join(home, ".coder", "settings.json");
  const known = () => obj(readJson(knownF));
  const installed = () => { const j = readJson(installedF) || {}; return { version: 2, plugins: obj(j.plugins) }; };
  const settings = () => { if (!existsSync(settingsF)) return {}; const j = readJson(settingsF); if (!j || Array.isArray(j)) throw new Error("~/.coder/settings.json could not be read as settings: fix it first, so nothing in it is lost."); return j; };
  const setEnabled = (id, on) => { const j = settings(); const e = { ...obj(j.enabledPlugins) }; if (on === null) delete e[id]; else e[id] = on; j.enabledPlugins = e; writeJson(settingsF, j); };
  const enabledMap = () => obj(settings().enabledPlugins);
  const mkDir = (name) => join(base, "marketplaces", seg(name));

  /** Reads a marketplace's catalog from its copy on this computer → { name, plugins, renames, dir? } or { error }. */
  const readCatalog = (name, rec) => {
    const s = obj(rec.source), subPath = s.source === "github" && s.path ? [s.path] : [];
    if (s.source === "settings") return { name: s.name, plugins: s.plugins, renames: {} };
    const f = s.source === "file" ? s.path : s.source === "url" ? join(mkDir(name), "marketplace.json") : [".coder-plugin", ".claude-plugin"].map((d) => join(rec.installLocation, ...subPath, d, "marketplace.json")).find((x) => existsSync(x));
    const j = f && readJson(f);
    if (!j) return { error: "Marketplace file not found or not valid JSON" + (f ? ": " + f : "") };
    if (!Array.isArray(j.plugins)) return { error: "marketplace.json needs a plugins list" };
    return { name: String(j.name || ""), plugins: j.plugins, renames: obj(j.renames), dir: s.source === "file" ? (/^\.(?:coder|claude)-plugin$/.test(basename(dirname(f))) ? dirname(dirname(f)) : dirname(f)) : s.source === "url" ? null : join(rec.installLocation, ...subPath), metadata: obj(j.metadata) };
  };

  /** Fetches a source's copy into place. → { ok, installLocation, catalog } or { error }. */
  const fetchSource = async (src, tmpName) => {
    const dir = mkDir(tmpName);
    if (src.source === "github" || src.source === "git") {
      const r = await gitFetch(src.source === "github" ? ghUrl(src.repo) : src.url, dir, { ref: src.ref || "", run });
      if (r.error) return r;
      return { ok: true, installLocation: dir };
    }
    if (src.source === "url") {
      const h = await headersFor(src, { run, home });
      if (h.error) return h;
      let res;
      try { res = await fetchFn(src.url, { headers: h.headers, redirect: "follow", signal: AbortSignal.timeout(10_000) }); } catch (e) { return { error: "Could not download " + src.url + ": " + String(e && e.message || e).slice(0, 200) }; }
      if (!res.ok) return { error: "Could not download " + src.url + ": HTTP " + res.status };
      const text = await res.text();
      if (text.length > 5 * 1024 * 1024) return { error: "marketplace.json is larger than 5 MiB" };
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "marketplace.json"), text);
      return { ok: true, installLocation: dir };
    }
    if (src.source === "file") return existsSync(src.path) ? { ok: true, installLocation: dirname(src.path) } : { error: "No marketplace.json at " + src.path };
    if (src.source === "directory") return existsSync(src.path) ? { ok: true, installLocation: src.path } : { error: "No folder at " + src.path };
    if (src.source === "settings") return { ok: true, installLocation: "" };
    return { error: "Unknown source" };
  };

  const api = {
    paths: { base, knownF, installedF, settingsF },
    /** Adds a marketplace from what was typed or a source object. → { ok, name, plugins } or { error }. */
    async addMarketplace(raw, { cwd = home, declaredBy = "" } = {}) {
      const src = parseMarketplaceSource(raw, { cwd });
      if (src.error) return src;
      const tmp = "_adding-" + now();
      const got = await fetchSource(src, tmp);
      if (got.error) { rmSync(mkDir(tmp), { recursive: true, force: true }); return got; }
      const cat = readCatalog(tmp, { source: src, installLocation: got.installLocation });
      const done = (x) => { rmSync(mkDir(tmp), { recursive: true, force: true }); return x; };
      if (cat.error) return done(cat);
      const err = marketplaceNameError(cat.name, src);
      if (err) return done({ error: err });
      if (src.source === "settings" && cat.name !== src.name) return done({ error: "A settings marketplace's name must equal its extraKnownMarketplaces key" });
      const k = known(), had = k[cat.name];
      if (had && !sameSource(had.source, src)) return done({ error: sameNameError(cat.name, had.source, src) });
      let loc = got.installLocation;
      if (src.source === "github" || src.source === "git" || src.source === "url") { rmSync(mkDir(cat.name), { recursive: true, force: true }); mkdirSync(join(base, "marketplaces"), { recursive: true }); require_rename(mkDir(tmp), mkDir(cat.name)); loc = mkDir(cat.name); }
      else rmSync(mkDir(tmp), { recursive: true, force: true });
      k[cat.name] = { source: src, installLocation: loc, lastUpdated: new Date(now()).toISOString(), ...(declaredBy ? { declaredBy } : (had && had.declaredBy ? { declaredBy: had.declaredBy } : {})) };
      writeJson(knownF, k);
      return { ok: true, name: cat.name, plugins: cat.plugins.map((p) => String(p && p.name)) };
    },
    /** Every marketplace on this computer, each with `error` when it no longer loads (checked again on every load). */
    listMarketplaces() {
      return Object.entries(known()).map(([name, rec]) => {
        const nameErr = marketplaceLoadError(name, rec.source);
        const cat = nameErr ? null : readCatalog(name, rec);
        return { name, source: rec.source, label: sourceLabel(rec.source), lastUpdated: rec.lastUpdated, ...(rec.declaredBy ? { declaredBy: rec.declaredBy } : {}), ...(nameErr ? { error: nameErr, stopped: true } : cat.error ? { error: cat.error } : { plugins: cat.plugins.filter((p) => p && PLUGIN_NAME_RE.test(String(p.name))).map((p) => ({ name: String(p.name), description: String(p.description || "").slice(0, 300), version: typeof p.version === "string" ? p.version : "", ...(enginesError(p, coderVersion) ? { engines: enginesError(p, coderVersion) } : {}) })) }) };
      });
    },
    /** Marketplaces whose names fail the checks now: their plugins don't load. */
    stoppedMarketplaces() { return Object.entries(known()).map(([n, r]) => [n, marketplaceLoadError(n, r.source)]).filter(([, e]) => e).map(([name, error]) => ({ name, error })); },
    async refreshMarketplace(name) {
      const rec = known()[name];
      if (!rec) return { error: "Marketplace \"" + name + "\" not found" };
      const err = marketplaceLoadError(name, rec.source);
      if (err) return { error: err };
      return api.addMarketplace(rec.source, { declaredBy: rec.declaredBy || "" });
    },
    removeMarketplace(name) {
      const k = known(), rec = k[name];
      if (!rec) return { error: "Marketplace \"" + name + "\" not found" };
      for (const id of Object.keys(installed().plugins)) if (id.endsWith("@" + name)) api.removePlugin(id, { force: true });
      delete k[name];
      writeJson(knownF, k);
      if (rec.installLocation && rec.installLocation.startsWith(join(base, "marketplaces") + sep)) rmSync(rec.installLocation, { recursive: true, force: true });
      return { ok: true };
    },
    /**
     * A trusted folder's extraKnownMarketplaces (.coder/settings.json and settings.local.json), added once each. Only call it
     * once the folder is trusted. → { added: [names], errors: [{ name, error }] }.
     */
    async projectMarketplaces(folder) {
      const out = { added: [], errors: [] }, k = known();
      for (const f of [join(folder, ".coder", "settings.json"), join(folder, ".coder", "settings.local.json")]) {
        for (const [key, v] of Object.entries(obj((readJson(f) || {}).extraKnownMarketplaces))) {
          if (k[key] || out.added.includes(key)) continue;
          const src = obj(obj(v).source);
          const r = await api.addMarketplace(src.source === "settings" ? { ...src, name: src.name || key } : src, { cwd: folder, declaredBy: f });
          if (r.error) out.errors.push({ name: key, error: r.error }); else out.added.push(r.name);
        }
      }
      return out;
    },

    /** The installs on this computer, with what was installed for another plugin. */
    listInstalled() {
      const on = enabledMap(), stopped = new Set(api.stoppedMarketplaces().map((m) => m.name));
      return Object.entries(installed().plugins).map(([id, v]) => { const e = (Array.isArray(v) ? v : [v])[0] || {}; const mk = id.split("@")[1] || ""; return { id, version: e.version || "", installPath: e.installPath || "", enabled: on[id] === true, ...(e.autoInstalled ? { autoInstalled: true, requiredBy: e.requiredBy || [] } : {}), ...(e.gitCommitSha ? { commit: e.gitCommitSha } : {}), ...(e.skipped && e.skipped.length ? { skipped: e.skipped } : {}), ...(stopped.has(mk) ? { stopped: true } : {}) }; });
    },
    /**
     * Installs `<name>@<marketplace>` and the plugins it depends on (`dependencies`, then `optionalDependencies`, which may
     * fail). → { ok, id, version, autoInstalled: [ids], skipped, warnings } or { error }.
     */
    async installPlugin(id, { requiredBy = "", range = "", optional = false, parentOn = true, keepSwitch = false, _seen = [], _from = null } = {}) {
      const [name0, mkName] = String(id).split("@");
      if (!mkName) return { error: "Name the marketplace: <plugin>@<marketplace>" };
      // (The plugins this one is being installed for, not every one seen: two that need the same third are no cycle. 2026-12-26.)
      if (_seen.includes(id)) return { error: "Dependency cycle at " + id };
      const rec = known()[mkName];
      if (!rec) return { error: "Marketplace \"" + mkName + "\" not found" };
      const nameErr = marketplaceLoadError(mkName, rec.source);
      if (nameErr) return { error: nameErr };
      const cat = readCatalog(mkName, rec);
      if (cat.error) return cat;
      let name = name0;
      const rn = resolveRename(cat, name0);
      if (rn && rn.removed) return { error: "Plugin \"" + name0 + "\" was removed from " + mkName };
      if (rn && rn.error) return { error: rn.error };
      if (rn && rn.name) name = rn.name;
      const entry = cat.plugins.find((p) => p && String(p.name) === name);
      if (!entry) return { error: "Plugin \"" + name + "\" not found in marketplace \"" + mkName + "\"" };
      const eng = enginesError(entry, coderVersion);
      if (eng) return { error: eng };
      if (typeof entry.headersHelper === "string" && /\$\{user_config/.test(entry.headersHelper)) return { error: "Plugin \"" + name + "\": headersHelper can't use ${user_config...}" };
      const fullId = name + "@" + mkName;
      // (Already here: a dependency's range is checked against what is installed.)
      const have = installed().plugins[fullId];
      if (have && requiredBy && !_from) {
        const e = (Array.isArray(have) ? have : [have])[0] || {};
        if (range && !satisfies(e.version, range)) return { error: "Requires \"" + fullId + "\" " + range + ", installed " + (e.version || "unknown") };
        const all = installed(); const ent = (Array.isArray(all.plugins[fullId]) ? all.plugins[fullId] : [all.plugins[fullId]])[0];
        if (ent.autoInstalled && !(ent.requiredBy || []).includes(requiredBy)) { ent.requiredBy = [...(ent.requiredBy || []), requiredBy]; all.plugins[fullId] = [ent]; writeJson(installedF, all); }
        if (parentOn && enabledMap()[fullId] !== true) setEnabled(fullId, true);
        return { ok: true, id: fullId, version: e.version, autoInstalled: [], already: true };
      }
      // (Fetch the plugin's files.)
      const src = entry.source, work = join(base, "tmp", seg(fullId) + "-" + now());
      let from, commit = "", warnings = [];
      if (typeof src === "string") {
        const pe = entryPathError(src);
        if (pe) return { error: pe };
        if (!cat.dir) return { error: "Plugin \"" + name + "\": a marketplace added by URL can't use a relative path" };
        const root = cat.metadata && typeof cat.metadata.pluginRoot === "string" && !src.startsWith("./") ? join(cat.dir, cat.metadata.pluginRoot) : cat.dir;
        from = resolve(root, src);
        const top = realpathSync(cat.dir);
        let real; try { real = realpathSync(from); } catch { return { error: "Plugin \"" + name + "\": no folder at " + src }; }
        if (real !== top && !real.startsWith(top + sep)) return { error: "Local source \"" + src + "\" is or traverses a symlink, so " + from + " was not read" };
      } else if (src && typeof src === "object") {
        const s = obj(src);
        const url = s.source === "github" ? (/^[\w-]{1,39}\/[\w.-]{1,100}$/.test(String(s.repo || "")) ? ghUrl(s.repo) : "") : (s.source === "url" || s.source === "git-subdir") ? String(s.url || "") : "";
        if (!url) return { error: "Plugin \"" + name + "\": its source (" + String(s.source || "?").slice(0, 20) + ") is not one Coder installs on this computer yet: a relative path, github, url or git-subdir" };
        const sub = s.source === "git-subdir" || s.path ? String(s.path || "").replace(/^\.?\/+|\/+$/g, "") : "";
        if (sub) { const pe = entryPathError("./" + sub); if (pe) return { error: pe }; }
        const r = await gitFetch(url, work, { ref: String(s.ref || ""), sha: String(s.sha || ""), sub, run });
        if (r.error) { rmSync(work, { recursive: true, force: true }); return { error: "Plugin \"" + name + "\": " + r.error }; }
        commit = r.commit;
        from = sub ? join(work, sub) : work;
      } else return { error: "Plugin \"" + name + "\" has no source" };
      const own = readJson(join(from, ".coder-plugin", "plugin.json")) || readJson(join(from, ".claude-plugin", "plugin.json"));
      // (The entry's own parts, kept with the install: plugin-rules.mjs. 2026-12-26.)
      const parts = entryPartsOf(entry), merged = parts.error ? { error: "Plugin \"" + name + "\": " + parts.error } : manifestWithEntry(own || {}, !!own, parts, name);
      if (merged.error) { rmSync(work, { recursive: true, force: true }); return merged; }
      const manifest = merged.manifest;
      const meng = enginesError({ name, engines: manifest.engines }, coderVersion);
      if (meng) { rmSync(work, { recursive: true, force: true }); return { error: meng }; }
      const version = String(manifest.version || entry.version || (commit ? commit.slice(0, 12) : "") || "unknown");
      if (range && !satisfies(version, range)) { rmSync(work, { recursive: true, force: true }); return { error: "Requires \"" + fullId + "\" " + range + ", found " + version }; }
      // (An update keeps within what the plugins here that need this one ask for: the reference's "skips the update when that
      // copy's version falls outside any installed plugin's range". 2026-12-26.)
      const held = _from ? api.rangesOn(_from.id).find((x) => !satisfies(version, x.range)) : null;
      if (held) { rmSync(work, { recursive: true, force: true }); return { error: "Not updated: " + held.by + " needs \"" + fullId + "\" " + held.range + ", and the newest version is " + version }; }
      const dest = join(base, "cache", seg(mkName), seg(name), seg(version));
      // (WHAT WAS HERE IS KEPT UNTIL THE NEW COPY IS IN, and put back when it can't be: its files, its record and its switch were
      // lost by an update that failed. 2026-12-26.)
      const before = installed().plugins[fullId] ? { rec: installed().plugins[fullId], on: enabledMap()[fullId] } : null, aside = existsSync(dest) ? join(base, "tmp", seg(fullId) + "-was-" + now()) : "";
      if (aside) { rmSync(aside, { recursive: true, force: true }); mkdirSync(dirname(aside), { recursive: true }); require_rename(dest, aside); }
      const putBack = () => {
        if (aside) { rmSync(dest, { recursive: true, force: true }); require_rename(aside, dest); }
        if (before) { const a = installed(); a.plugins[fullId] = before.rec; writeJson(installedF, a); setEnabled(fullId, typeof before.on === "boolean" ? before.on : null); }
      };
      let copied;
      try { copied = copyPluginTree(from, dest); } catch (e) { rmSync(work, { recursive: true, force: true }); rmSync(dest, { recursive: true, force: true }); putBack(); return { error: "Plugin \"" + name + "\": could not copy its files: " + String(e.message || e).slice(0, 200) }; }
      rmSync(work, { recursive: true, force: true });
      const all = installed();
      all.plugins[fullId] = [{ scope: "user", installPath: dest, version, installedAt: new Date(now()).toISOString(), ...(commit ? { gitCommitSha: commit } : {}), ...(_from ? (_from.rec.autoInstalled ? { autoInstalled: true, requiredBy: _from.rec.requiredBy || [] } : {}) : requiredBy ? { autoInstalled: true, requiredBy: [requiredBy] } : {}), ...(Object.keys(parts).length ? { entry: parts } : {}), ...(copied.skipped.length ? { skipped: copied.skipped } : {}), ...(entry.lspServers !== undefined ? { lspServers: entry.lspServers } : {}) }];
      writeJson(installedF, all);
      // (defaultEnabled, manifest-reference.md "defaultEnabled", 2026-12-15: "Whether the plugin starts enabled when the user
      // hasn't set it in enabledPlugins. Defaults to true. The same field in the marketplace entry overrides this one"; "When a
      // user installs a marketplace plugin and it starts enabled, the marketplace plugins it depends on also start enabled, even
      // when those plugins set this field to false"; "Once a user's enabledPlugins entry is written, it persists across plugin
      // updates". Off by default means no entry is written: the plugin is installed and stays off until it is turned on.)
      const defOn = typeof entry.defaultEnabled === "boolean" ? entry.defaultEnabled : manifest.defaultEnabled !== false;
      const was = enabledMap()[_from ? _from.id : fullId];
      const startsOn = keepSwitch && typeof was === "boolean" ? was : (requiredBy && parentOn) || defOn || was === true;
      if (startsOn && (was !== true || enabledMap()[fullId] !== true)) setEnabled(fullId, true);
      else if (!startsOn && was === false && enabledMap()[fullId] !== false) setEnabled(fullId, false);
      if (name !== name0) warnings.push("\"" + name0 + "\" is now \"" + name + "\"");
      // (Dependencies: the same marketplace unless named; a needed one that fails undoes this install.)
      const auto = [];
      const undo = () => { for (const x of [fullId, ...auto]) api.removePlugin(x, { force: true, keepData: true }); putBack(); };
      for (const [list, opt] of [[manifest.dependencies, false], [manifest.optionalDependencies, true]]) {
        for (const d of Array.isArray(list) ? list : []) {
          const dn = typeof d === "string" ? d : obj(d).name;
          if (typeof dn !== "string") continue;
          const [dName, dMk0] = dn.split("@"), dMk = dMk0 || obj(d).marketplace || mkName;
          if (dMk !== mkName && !installed().plugins[dName + "@" + dMk]) {
            const msg = "Dependency \"" + dName + "@" + dMk + "\" (required by " + fullId + ") is in marketplace \"" + dMk + "\", which is not in the allowlist: install it first";
            if (opt) { warnings.push(msg); continue; }
            undo();
            return { error: msg };
          }
          const r = await api.installPlugin(dName + "@" + dMk, { requiredBy: fullId, range: typeof d === "object" ? String(obj(d).version || "") : "", optional: opt, parentOn: startsOn, _seen: [..._seen, id] });
          if (r.error) { if (opt) { warnings.push("Optional dependency " + dName + ": " + r.error); continue; } undo(); return { error: "Dependency " + dName + "@" + dMk + ": " + r.error }; }
          if (!r.already) auto.push(r.id, ...(r.autoInstalled || []));
        }
      }
      if (aside) rmSync(aside, { recursive: true, force: true });
      return { ok: true, id: fullId, version, autoInstalled: auto, skipped: copied.skipped, warnings, ...(optional ? { optional: true } : {}), ...(startsOn ? {} : { enabled: false }) };
    },
    /** The version ranges the installed plugins ask of `id`: [{ by, range }]. */
    rangesOn(id) { return api.dependentsOf(id, true); },
    /** Which installed plugins need `id` (their dependencies name it). */
    dependentsOf(id, ranges = false) {
      const [n, mk] = id.split("@"), out = [];
      for (const [other, v] of Object.entries(installed().plugins)) {
        if (other === id) continue;
        const e = (Array.isArray(v) ? v : [v])[0] || {};
        const own = readJson(join(String(e.installPath || ""), ".coder-plugin", "plugin.json")) || readJson(join(String(e.installPath || ""), ".claude-plugin", "plugin.json"));
        const m = obj(manifestWithEntry(own || {}, !!own, e.entry).manifest);
        const deps = (Array.isArray(m.dependencies) ? m.dependencies : []).map((d) => (typeof d === "string" ? { name: d } : obj(d))).filter((x) => typeof x.name === "string");
        const hit = deps.filter((d) => { const [dn, dm] = d.name.split("@"); return dn === n && (dm || d.marketplace || other.split("@")[1]) === mk; });
        if (ranges) { for (const d of hit) if (typeof d.version === "string" && d.version) out.push({ by: other, range: d.version }); } else if (hit.length) out.push(other);
      }
      return out;
    },
    /** Turns a plugin on or off; off is refused while an enabled plugin needs it. */
    setPluginEnabled(id, on) {
      if (!installed().plugins[id]) return { error: "Plugin \"" + id + "\" is not installed" };
      if (!on) {
        const need = api.dependentsOf(id).filter((x) => enabledMap()[x] === true);
        if (need.length) return { error: "Can't disable \"" + id + "\": " + need.join(", ") + " depend" + (need.length === 1 ? "s" : "") + " on it. Disable " + (need.length === 1 ? "it" : "them") + " first." };
      }
      setEnabled(id, !!on);
      return { ok: true };
    },
    /** Removes a plugin (refused while another needs it, unless forced), its files and its switch. */
    removePlugin(id, { force = false, keepData = false } = {}) {
      const all = installed(), v = all.plugins[id];
      if (!v) return { error: "Plugin \"" + id + "\" is not installed" };
      if (!force) { const need = api.dependentsOf(id); if (need.length) return { error: "Can't remove \"" + id + "\": " + need.join(", ") + " depend" + (need.length === 1 ? "s" : "") + " on it." }; }
      const e = (Array.isArray(v) ? v : [v])[0] || {};
      if (e.installPath && String(e.installPath).startsWith(join(base, "cache") + sep)) rmSync(e.installPath, { recursive: true, force: true });
      delete all.plugins[id];
      writeJson(installedF, all);
      // (Its data folder goes with it, plugins-reference.md "Persistent data directory", 2026-12-22: it stayed for good.)
      if (!keepData) rmSync(join(base, "data", String(id).replace(/[^A-Za-z0-9_-]/g, "-")), { recursive: true, force: true });
      try { setEnabled(id, null); } catch { /* settings unreadable: left as is */ }
      return { ok: true };
    },
    /** Removes auto-installed plugins no installed plugin needs any more. → { removed: [ids] }. */
    prune() {
      const removed = [];
      for (let again = true; again;) {
        again = false;
        for (const [id, v] of Object.entries(installed().plugins)) {
          const e = (Array.isArray(v) ? v : [v])[0] || {};
          if (e.autoInstalled && !api.dependentsOf(id).length) { api.removePlugin(id, { force: true }); removed.push(id); again = true; }
        }
      }
      return { removed };
    },
    /** Updates a plugin: refreshes its marketplace, follows a rename, installs the newest copy. */
    async updatePlugin(id) {
      const [n, mk] = id.split("@");
      const had = installed().plugins[id];
      if (!had) return { error: "Plugin \"" + id + "\" is not installed" };
      const e = (Array.isArray(had) ? had : [had])[0] || {};
      const ref = await api.refreshMarketplace(mk);
      if (ref.error) return ref;
      const rec = known()[mk], cat = readCatalog(mk, rec);
      const rn = cat.error ? null : resolveRename(cat, n);
      if (rn && rn.removed) return { error: "Plugin \"" + n + "\" was removed from " + mk + "; remove it here too" };
      const r = await api.installPlugin((rn && rn.name ? rn.name : n) + "@" + mk, { keepSwitch: true, _from: { id, rec: e } });
      if (r.error) return r;
      if (r.id !== id) { const was = installed(); delete was.plugins[id]; writeJson(installedF, was); setEnabled(id, null); }
      if (e.installPath && e.installPath !== installed().plugins[r.id][0].installPath && String(e.installPath).startsWith(join(base, "cache") + sep)) rmSync(e.installPath, { recursive: true, force: true });
      return { ...r, from: e.version || "" };
    },
  };
  return api;
}
// (A rename that also works across disks.)
function require_rename(a, b) { try { renameSync(a, b); } catch { cpSync(a, b, { recursive: true }); rmSync(a, { recursive: true, force: true }); } }

// ── VALIDATE ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * /plugin validate <folder>: a marketplace (.coder-plugin/marketplace.json) or a plugin (.coder-plugin/plugin.json) checked
 * the way the reference app's validator does. → { kind, errors: [{ path, message }], warnings: [...] }.
 */
export function validateFolder(folder) {
  const errors = [], warnings = [];
  const pick = (f) => [".coder-plugin", ".claude-plugin"].map((d) => join(folder, d, f)).find((x) => existsSync(x));
  const mf = existsSync(folder) && statSync(folder).isFile() ? folder : pick("marketplace.json");
  if (mf && /marketplace\.json$/.test(mf)) {
    const j = readJson(mf);
    if (!j) return { kind: "marketplace", errors: [{ path: mf, message: "Not valid JSON" }], warnings };
    const ne = marketplaceNameError(j.name, null);
    if (ne && !/untrusted source/.test(ne)) errors.push({ path: "name", message: ne });
    if (!Array.isArray(j.plugins)) errors.push({ path: "plugins", message: "Must be a list" });
    const names = new Set();
    for (const [i, p] of (Array.isArray(j.plugins) ? j.plugins : []).entries()) {
      const at = "plugins[" + i + "]";
      if (!p || !PLUGIN_NAME_RE.test(String(p.name || ""))) { errors.push({ path: at + ".name", message: "Plugin name must be letters, digits, ., _ and -" }); continue; }
      if (names.has(p.name)) errors.push({ path: at + ".name", message: "Duplicate plugin name \"" + p.name + "\"" });
      names.add(p.name);
      if (typeof p.source === "string") { const pe = entryPathError(p.source); if (pe) errors.push({ path: at + ".source", message: pe }); }
      else if (!p.source || typeof p.source !== "object") errors.push({ path: at + ".source", message: "Missing source" });
      else if (p.source.sha !== undefined && !SHA_RE.test(String(p.source.sha))) errors.push({ path: at + ".source.sha", message: "sha must be a full 40-character lowercase commit SHA" });
      if (p.engines !== undefined) {
        if (!p.engines || typeof p.engines !== "object" || Array.isArray(p.engines)) warnings.push({ path: at + ".engines", message: "'engines' must be an object such as { \"coder\": \">=0.1.0\" }; got " + (Array.isArray(p.engines) ? "array" : typeof p.engines) + ". It will be ignored at load time." });
        else for (const k of ["coder", "claude-code"]) if (p.engines[k] !== undefined && !validRange(p.engines[k])) errors.push({ path: at + ".engines." + k, message: "Must be a version range such as \">=2.1.0\"; got \"" + String(p.engines[k]).slice(0, 60) + "\". It will be ignored at load time." });
      }
      const archive = p.source && typeof p.source === "object" && p.source.source === "archive";
      if ((p.headers || p.headersHelper) && !archive) warnings.push({ path: at + ".headers", message: "Plugin \"" + p.name + "\" sets headers/headersHelper, which only apply to \"archive\" sources; they have no effect on this entry." });
      if (p.headersHelper && archive && p.strict !== false) errors.push({ path: at + ".headersHelper", message: "Plugin \"" + p.name + "\" sets headersHelper but is not \"strict\": false" });
      if (p.headersHelper && archive && !p.source.sha256) warnings.push({ path: at + ".source.sha256", message: "Plugin \"" + p.name + "\" fetches its archive with a headersHelper but sets no sha256 pin" });
      if (typeof p.headersHelper === "string" && /\$\{user_config/.test(p.headersHelper)) errors.push({ path: at + ".headersHelper", message: "headersHelper can't use ${user_config...}" });
    }
    for (const old of Object.keys(obj(j.renames))) { const r = resolveRename(j, old); if (r && r.error) errors.push({ path: "renames." + old, message: r.error }); }
    return { kind: "marketplace", file: mf, errors, warnings };
  }
  const pf = pick("plugin.json");
  if (!pf) return { kind: "unknown", errors: [{ path: folder, message: "No .coder-plugin/marketplace.json or .coder-plugin/plugin.json here" }], warnings };
  const m = readJson(pf);
  if (!m) return { kind: "plugin", file: pf, errors: [{ path: pf, message: "Not valid JSON" }], warnings };
  if (!PLUGIN_NAME_RE.test(String(m.name || ""))) errors.push({ path: "name", message: "Plugin name must be letters, digits, ., _ and -" });
  if (m.version !== undefined && !parseV(m.version)) warnings.push({ path: "version", message: "version should be semantic, such as 1.2.0" });
  for (const k of ["dependencies", "optionalDependencies"]) for (const [i, d] of (Array.isArray(m[k]) ? m[k] : []).entries()) {
    const dn = typeof d === "string" ? d : obj(d).name;
    if (typeof dn !== "string" || !/^[a-z0-9][a-z0-9_.-]{0,63}(@[a-z0-9][a-z0-9_.-]{0,63})?$/i.test(dn)) errors.push({ path: k + "[" + i + "]", message: "Not a plugin name" });
    if (d && typeof d === "object" && d.version !== undefined && !validRange(d.version)) errors.push({ path: k + "[" + i + "].version", message: "Must be a version range such as \"^1.2\"" });
  }
  for (const k of ["commands", "agents", "skills", "hooks", "mcpServers"]) for (const x of (Array.isArray(m[k]) ? m[k] : typeof m[k] === "string" ? [m[k]] : [])) { const pe = entryPathError(x); if (pe) errors.push({ path: k, message: pe.replace(/^Plugin source/, "Path") }); }
  return { kind: "plugin", file: pf, errors, warnings };
}
