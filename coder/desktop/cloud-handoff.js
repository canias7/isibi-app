// CONTINUE IN CLOUD, THE COMPUTER'S PART (2026-12-25; the page's: public/cloud-continue.js): what of a local chat's folder would go to
// the cloud, and, once the person said yes on that screen, those same files as one packed piece. Nothing is sent from here: the page
// sends it to the person's own cloud chat. Only for a trusted folder.
//
// NEVER SENT: .env files, key files and folders (container/coder-keyfiles.mjs), a file with something in it that looks like a key
// (container/coder-secretscan.mjs), links, git's own folder, installed packages and build output, what .gitignore leaves out, and a
// file over the limit. Each that a person may miss is named on the screen, with why.
"use strict";
const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib"), { promisify } = require("node:util"), { randomBytes } = require("node:crypto");
const { gitRun, statusList, repoOf } = require("./desk-files");

const SKIP = new Set([".git", "node_modules", ".next", ".nuxt", ".svelte-kit", ".turbo", ".cache", ".venv", "venv", "__pycache__", ".gradle", ".DS_Store", "bower_components"]);
// (Build output, only where there is no .gitignore to say so.)
const BUILT = new Set(["dist", "build", "target", "out"]);
const FILES_MAX = 5000, TOTAL_MAX = 40 * 1024 * 1024, FILE_MAX = 10 * 1024 * 1024, PART = 4 * 1024 * 1024, HELD_MS = 30 * 60 * 1000;

/** Why a file's name can't go to the cloud computer (Linux: 255 bytes a name; what it takes: okPath in container/coder-handoff.mjs), or "". */
const nameWhy = (rel) => (rel.length >= 1000 || rel.split("/").some((x) => Buffer.byteLength(x) > 255) ? "has a name too long for the cloud computer" : /[\\\0]/.test(rel) || rel.split("/").some((x) => x.toLowerCase() === ".git") ? "has a name the cloud computer can’t use" : "");

function makeHandoff({ trusted, tools, git = gitRun, now = Date.now }) {
  const held = new Map(); // what a screen shows now, by its token: { folder, files, gone, at }, then the packed bytes
  const skipped = (rel, built) => rel.split("/").some((x) => SKIP.has(x) || (built && BUILT.has(x)));
  async function listed(folder) {
    const g = (a) => git(folder, a), line = async (a) => { try { return String(await g(a)).trim(); } catch { return ""; } };
    const names = async (a) => String(await g(a)).split("\0").filter(Boolean);
    if ((await line(["rev-parse", "--is-inside-work-tree"])) !== "true") return { all: walk(folder), git: false };
    const all = [...new Set(await names(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]))];
    // Kept from git, yet needed: said on the screen, never sent.
    const ignored = (await names(["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"]).catch(() => [])).filter((x) => !x.endsWith("/"));
    const out = { all, ignored, git: true, repo: "", base: "", changed: null, gone: [] };
    const repo = repoOf(await line(["config", "--get", "remote.origin.url"])), top = !(await line(["rev-parse", "--show-prefix"]));
    // (Its repository on GitHub: only what GitHub's copy hasn't. Only from the repository's top folder.)
    if (repo && top) {
      const cur = await line(["rev-parse", "--abbrev-ref", "HEAD"]), def = (await line(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"])).replace(/^origin\//, "");
      const base = cur && cur !== "HEAD" && (await line(["rev-parse", "--verify", "--quiet", "refs/remotes/origin/" + cur])) ? cur : def, from = base ? await line(["merge-base", "refs/remotes/origin/" + base, "HEAD"]) : "";
      if (from) {
        const st = statusList(await g(["diff", "--no-ext-diff", "--no-renames", "--name-status", "-z", from]));
        const news = await names(["ls-files", "--others", "--exclude-standard", "-z"]);
        Object.assign(out, { repo: typeof repo === "string" ? repo : repo.repo || "", base, changed: [...new Set([...st.filter((x) => x.status !== "D").map((x) => x.path), ...news])], gone: st.filter((x) => x.status === "D").map((x) => x.path) });
      }
    }
    return out;
  }
  function walk(folder) {
    const out = [];
    const go = (dir, pre) => { let l = []; try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const e of l) { if (out.length > FILES_MAX * 4) return; if (e.isSymbolicLink() || SKIP.has(e.name) || (e.isDirectory() && BUILT.has(e.name))) continue; const r = pre + e.name; if (e.isDirectory()) go(path.join(dir, e.name), r + "/"); else if (e.isFile()) out.push(r); } };
    go(folder, ""); return out;
  }
  /** One file as it would go: { p, n, x, m, b } or why it stays: { p, why } (null: not worth a word). */
  async function one(folder, rel, T, built) {
    if (skipped(rel, built)) return null;
    const bad = nameWhy(rel); if (bad) return { p: rel, why: bad };
    if (T.isKeyPath(rel) && !/(^|\/)\.env\.(example|sample|template)$/i.test(rel)) return { p: rel, why: "may hold keys" };
    let at = folder, st; const bits = rel.split("/");
    try { for (const b of bits) { at = path.join(at, b); st = fs.lstatSync(at); if (st.isSymbolicLink()) return { p: rel, why: "is a link" }; } } catch { return null; }
    if (!st.isFile()) return st.isDirectory() ? { p: rel, why: "is another repository" } : null;
    if (st.size > FILE_MAX) return { p: rel, why: "is over " + FILE_MAX / 1048576 + " MB" };
    let b; try { b = await fs.promises.readFile(at); } catch { return { p: rel, why: "couldn’t be read" }; }
    if (b.length > FILE_MAX) return { p: rel, why: "is over " + FILE_MAX / 1048576 + " MB" };
    if (!b.subarray(0, 8000).includes(0) && T.secretsIn(b.toString("utf8")).length) return { p: rel, why: "looks like it has a key in it" };
    return { p: rel, n: b.length, x: (st.mode & 0o100) !== 0, m: st.mtimeMs, b };
  }
  return {
    /** What would go: the whole folder, or with `github` only what the repository on GitHub hasn't. */
    async look({ folder, github }) {
      folder = trusted(folder); const T = await tools(), L = await listed(folder), use = github === true && L.changed ? L.changed : L.all, files = [], left = []; let size = 0;
      if (use.length > FILES_MAX * 4) return { ok: false, error: "This folder has too many files to send." };
      for (const rel of use) { const f = await one(folder, rel, T, !L.git); if (!f) continue; if (f.why) left.push(f); else { size += f.n; files.push({ p: f.p, n: f.n, x: f.x, m: f.m }); } }
      for (const rel of L.ignored || []) if (T.isKeyPath(rel) && !skipped(rel)) left.push({ p: rel, why: "may hold keys" });
      const token = randomBytes(12).toString("hex"); for (const [k, v] of held) if (now() - v.at > HELD_MS || v.folder === folder) held.delete(k);
      const gone = use === L.changed ? L.gone.filter((p) => !skipped(p) && !nameWhy(p)) : [], big = size > TOTAL_MAX || files.length > FILES_MAX;
      if (!big) held.set(token, { folder, files, gone, at: now(), built: !L.git });
      return { ok: true, token, repo: L.repo || "", base: L.base || "", files: files.slice(0, 2000).map((f) => ({ p: f.p, n: f.n })), count: files.length, size, gone: gone.length, left: left.slice(0, 500), leftCount: left.length, ...(big ? { big: true, max: TOTAL_MAX, maxFiles: FILES_MAX } : {}) };
    },
    /** The files of that screen, packed: exactly those, as they were; one changed since, and the person looks again. */
    async pack({ token }) {
      const h = held.get(String(token || "")); if (!h) return { ok: false, again: true }; trusted(h.folder);
      const T = await tools(), bits = [], list = [];
      for (const f of h.files) { const r = await one(h.folder, f.p, T, h.built); if (!r || r.why || r.n !== f.n || r.m !== f.m) { held.delete(token); return { ok: false, again: true }; } list.push({ p: f.p, n: f.n, ...(f.x ? { x: 1 } : {}) }); bits.push(r.b); }
      h.bytes = await promisify(zlib.gzip)(Buffer.concat([Buffer.from(JSON.stringify({ v: 1, files: list, gone: h.gone }) + "\n"), ...bits])); h.at = now();
      return { ok: true, parts: Math.ceil(h.bytes.length / PART), size: h.bytes.length };
    },
    part({ token, n }) { const h = held.get(String(token || "")), i = Number(n); if (!h || !h.bytes || !(i >= 0) || i * PART >= h.bytes.length) return { ok: false }; return { ok: true, data: h.bytes.subarray(i * PART, (i + 1) * PART).toString("base64") }; },
    done({ token }) { held.delete(String(token || "")); return { ok: true }; },
  };
}
module.exports = { makeHandoff, TOTAL_MAX, FILE_MAX, PART };
