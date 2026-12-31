// PLUGINS FROM A GITHUB LINK (2026-12-27; the Plugins page's From GitHub): what a link names, what a repository's branches are
// now, the plugins and skills in it, and what is inside one. No storage here (coder-fromgithub.mjs has the routes).
//
// SAFETY: only github.com, and its own two download hosts, are ever asked, redirects included. A person's GitHub sign-in is sent
// to github.com and api.github.com alone and is dropped on the way to the download host. A plugin comes from a branch or a tag
// of the repository the link names, at one exact version; the files kept are its own folder's, without links or odd paths.
import { fetchLimited, zipEntries, zipRead, zipCommit, pluginFromZip, readMarketplace, computeVersion, ghRepoOf, frontmatter } from "./coder-marketplace.mjs";
import { startText } from "../container/plugin-rules.mjs";

/** The biggest repository a link may name, packed; one with more is refused in words. */
export const LINK_ZIP_MAX = 50 * 1024 * 1024, LINK_ZIP_MS = 60_000, REFS_MAX = 8 * 1024 * 1024, REFS_MS = 10_000;
/** The most plugins shown from one link. */
export const FOUND_MAX = 100;
export const SAY = Object.freeze({
  none: "No plugins found at this link. Check the link, or try another one.",
  link: "This isn't a GitHub link.",
  closed: "We can't open this repository. It may be private, or the link may be wrong.",
  down: "GitHub isn't answering right now. Try again in a minute.",
  big: "This repository is too big to add.",
});
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, REPO = /^(?!\.{1,2}$)[\w.-]{1,100}$/, SHA = /^[0-9a-f]{40}$/;
/** owner/name, checked, or "". */
export const cleanRepo = (r) => { const m = /^([^/]+)\/([^/]+?)(?:\.git)?$/.exec(String(r || "")); return m && OWNER.test(m[1]) && REPO.test(m[2]) ? m[1] + "/" + m[2] : ""; };
/** A folder inside a repository, checked: "" for the top, null for one that leaves it or has odd characters. */
export function cleanFolder(p) {
  const s = String(p || "").replace(/^\/+|\/+$/g, "");
  // eslint-disable-next-line no-control-regex
  if (s.length > 400 || /[\\\u0000-\u001f\u007f]/.test(s) || (s && s.split("/").some((x) => !x || x === "." || x === ".."))) return null;
  return s;
}
/** What was pasted: { repo, rest } (`rest`: what follows /tree/ or /blob/, a branch and perhaps a folder), or null when it is no GitHub link. */
export function parseLink(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length > 600 || /\s/.test(s)) return null;
  let path = "";
  const ssh = /^git@github\.com:(.+)$/i.exec(s);
  if (ssh) path = ssh[1];
  else if (/^[^/:@]+\/[^/:@?#]+$/.test(s) && !/^(?:www\.)?github\.com\//i.test(s)) path = s;
  else {
    let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : "https://" + s); } catch { return null; }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port || !/^(?:www\.)?github\.com$/i.test(u.hostname)) return null;
    try { path = decodeURIComponent(u.pathname); } catch { return null; }
  }
  const parts = path.replace(/^\/+|\/+$/g, "").split("/"), repo = cleanRepo(parts.slice(0, 2).join("/"));
  if (parts.length < 2 || !repo) return null;
  const at = parts[2] === "tree" || parts[2] === "blob" ? cleanFolder(parts.slice(3).join("/")) : "";
  if (at === null) return null;
  return { repo, rest: at, ...(parts[2] === "blob" ? { file: true } : {}) };
}

const HOSTS = ["github.com", "api.github.com", "codeload.github.com"];
const whyOf = (r) => (r.status === 429 || !r.status || r.status >= 500 ? (/ is over /.test(r.error || "") ? "big" : "down") : "closed");
/** What a repository's branches and tags are now: { head, refs: Map(name → version), open } or { why }. `token`: a function, asked only when it isn't public. */
export async function refsOf(repo, { fetchFn = fetch, token = null } = {}) {
  const url = "https://github.com/" + repo + ".git/info/refs?service=git-upload-pack";
  const ask = (t) => fetchLimited(url, { maxBytes: REFS_MAX, timeoutMs: REFS_MS, hosts: HOSTS, what: "the list", fetchFn, ...(t ? { auth: { host: "github.com", value: "Basic " + btoa("x-access-token:" + t) } } : {}) });
  let r = await ask(""), used = "";
  if (r.error && whyOf(r) === "closed" && token) { const t = await token(); if (t) { used = t; r = await ask(t); } }
  if (r.error) return { why: whyOf(r) };
  const text = new TextDecoder().decode(r.bytes), refs = new Map();
  if (!text.includes("service=git-upload-pack")) return { why: "closed" };
  let head = "";
  for (const m of text.matchAll(/[0-9a-f]{4}([0-9a-f]{40}) ([^\n\0]+)/g)) {
    if (m[2] === "HEAD") head = m[1];
    else if (m[2].startsWith("refs/heads/")) refs.set(m[2].slice(11), m[1]);
    // (A tag that has a note of its own is listed twice; the second, "^{}", is the version it names.)
    else if (m[2].startsWith("refs/tags/")) { const n = m[2].slice(10).replace(/\^\{\}$/, ""); if (!refs.has(n) || m[2].endsWith("^{}")) refs.set(n, m[1]); }
  }
  return head || refs.size ? { head, refs, token: used } : { why: "none" };
}
/** The branch and folder in what follows /tree/, the longest branch name that fits: { ref, path } or null. */
export function splitRest(refs, rest) {
  if (!rest) return { ref: "", path: "" };
  const w = rest.split("/");
  for (let i = w.length; i > 0; i--) { const ref = w.slice(0, i).join("/"); if (refs.has(ref)) return { ref, path: w.slice(i).join("/") }; }
  return null;
}
/** The version a branch is at now ("" for the main one). */
export const shaAt = (r, ref) => (ref ? r.refs.get(ref) || "" : r.head);
/** The repository's files at one exact version: { bytes } or { why }. */
export async function repoZip(repo, sha, { fetchFn = fetch, token = "", maxBytes = LINK_ZIP_MAX } = {}) {
  const opt = { maxBytes, timeoutMs: LINK_ZIP_MS, hosts: HOSTS, what: "the repository", fetchFn };
  let r = token ? await fetchLimited("https://api.github.com/repos/" + repo + "/zipball/" + sha, { ...opt, auth: { host: "api.github.com", value: "Bearer " + token } }) : await fetchLimited("https://codeload.github.com/" + repo + "/zip/" + sha, opt);
  // (A repository that moved: its old address leads to the new one from github.com.)
  if (!token && r.status === 404) r = await fetchLimited("https://github.com/" + repo + "/archive/" + sha + ".zip", opt);
  if (r.error) return { why: whyOf(r) };
  const c = zipCommit(r.bytes);
  return c && c !== sha ? { why: "none" } : { bytes: r.bytes };
}

// ── THE FILES ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
let CRC = null;
function crc32(b) {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const oddName = (n) => n.startsWith("/") || /[\\\0]/.test(n) || /^[a-z]:/i.test(n) || n.split("/").some((x) => x === ".." || x === "." || x === "");
/**
 * One folder of a zip as a zip of its own, under `to`: ordinary files only (no links, no path that leaves it), their modes kept,
 * with `extra` files { name: text } added. Its note is `comment`, the version it came from.
 */
export function carve(bytes, base, { to = "plugin/", extra = {}, comment = "" } = {}) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), enc = new TextEncoder(), dec = new TextDecoder();
  let eocd = bytes.length - 22; while (eocd >= 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  const out = [], dir = []; let off = 0, count = 0;
  const add = (name, data, h) => {
    const nb = enc.encode(name), l = new Uint8Array(30), ld = new DataView(l.buffer), c = new Uint8Array(46), cd = new DataView(c.buffer);
    ld.setUint32(0, 0x04034b50, true); ld.setUint16(4, 20, true); ld.setUint16(6, 0x800, true); ld.setUint16(8, h.method, true); ld.setUint32(14, h.crc, true); ld.setUint32(18, data.length, true); ld.setUint32(22, h.usize, true); ld.setUint16(26, nb.length, true);
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 0x0314, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x800, true); cd.setUint16(10, h.method, true); cd.setUint32(16, h.crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, h.usize, true); cd.setUint16(28, nb.length, true); cd.setUint32(38, h.attr, true); cd.setUint32(42, off, true);
    out.push(l, nb, data); dir.push(c, nb); off += 30 + nb.length + data.length; count++;
  };
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  for (let k = 0; k < n && p + 46 <= bytes.length; k++) {
    const nl = dv.getUint16(p + 28, true), skip = 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true), name = dec.decode(bytes.subarray(p + 46, p + 46 + nl)), attr = dv.getUint32(p + 38, true), at = dv.getUint32(p + 42, true), size = dv.getUint32(p + 20, true);
    const rel = name.startsWith(base) ? name.slice(base.length) : "", link = ((attr >>> 16) & 0o170000) === 0o120000;
    if (rel && !rel.endsWith("/") && !link && !oddName(rel) && !(to + rel in extra) && dv.getUint32(at, true) === 0x04034b50) {
      const s = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true);
      add(to + rel, bytes.subarray(s, s + size), { method: dv.getUint16(p + 10, true), crc: dv.getUint32(p + 16, true), usize: dv.getUint32(p + 24, true), attr });
    }
    p += skip;
  }
  for (const [name, text] of Object.entries(extra)) { const b = enc.encode(text); add(name, b, { method: 0, crc: crc32(b), usize: b.length, attr: (0o100644 << 16) >>> 0 }); }
  const cm = enc.encode(comment), e = new Uint8Array(22), ed = new DataView(e.buffer), dl = dir.reduce((a, b) => a + b.length, 0);
  ed.setUint32(0, 0x06054b50, true); ed.setUint16(8, count, true); ed.setUint16(10, count, true); ed.setUint32(12, dl, true); ed.setUint32(16, off, true); ed.setUint16(20, cm.length, true);
  const all = [...out, ...dir, e, cm], zip = new Uint8Array(off + dl + 22 + cm.length); let o = 0;
  for (const x of all) { zip.set(x, o); o += x.length; }
  return zip;
}

/** The name a repository's plugins are kept under: its own for every repository, so one can't take another's place. */
export async function marketOfRepo(repo) {
  const low = repo.toLowerCase(), h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(low)));
  return "gh-" + low.replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/-+$/, "") + "-" + Array.from(h.slice(0, 4), (b) => b.toString(16).padStart(2, "0")).join("");
}
export const LINK_MARKET = /^gh-.*-[0-9a-f]{8}$/;
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "").slice(0, 64);

/**
 * THE PLUGINS IN A REPOSITORY'S FILES, under `scope` ("" for all of it): the ones its own list names; else its plugin file's; else
 * every plugin file below; else each skill on its own (a SKILL.md with no plugin file), as a plugin with that one skill.
 * → [{ name, path, skill?, entry?, plugin, bytes, base, version } | { name, description, away: { repo, ref, path } }].
 */
export async function pluginsIn(bytes, { scope = "", sha = "", repo = ""} = {}) {
  const es = zipEntries(bytes);
  if (es.error) return [];
  const top = ((es[0] && es[0].name.split("/")[0]) || "") + "/", at = top + (scope ? scope + "/" : "");
  const files = es.filter((e) => e.name.startsWith(at) && !e.name.endsWith("/") && !/(^|\/)node_modules\//.test(e.name)), get = (n) => files.find((e) => e.name === at + n);
  const read = async (e) => new TextDecoder().decode(await zipRead(bytes, e));
  const market = await marketOfRepo(repo), out = [], seen = new Set(); let itself = "";
  const put = async (name, path, { entry = null, skill = false, description = "" } = {}) => {
    const nm = slug(name);
    if (!nm || seen.has(nm) || out.length >= FOUND_MAX) return;
    const base = top + (path ? path + "/" : "");
    const zip = skill
      ? carve(bytes, base, { to: "plugin/skills/" + nm + "/", extra: { "plugin/.coder-plugin/plugin.json": JSON.stringify({ name: nm, description }) }, comment: sha })
      : carve(bytes, base, { comment: sha });
    const r = await pluginFromZip(zip, { root: "plugin/", name: nm, parts: entry && entry.parts });
    if (r.error || (skill && !r.plugin.skills.length)) return;
    seen.add(nm);
    const version = computeVersion({ manifestVersion: r.plugin.manifestVersion, entryVersion: entry && entry.version, commit: sha });
    const plugin = { ...r.plugin, name: nm, marketplace: market, version, ...(itself && r.plugin.dependencies ? { dependencies: r.plugin.dependencies.map((d) => (d.marketplace === itself ? { ...d, marketplace: undefined } : d)) } : {}), defaultEnabled: entry && typeof entry.defaultEnabled === "boolean" ? entry.defaultEnabled : r.plugin.defaultEnabled !== false };
    if (/^Plugin /.test(plugin.description) && entry && entry.description) plugin.description = entry.description;
    if (entry && entry.displayName && !plugin.displayName) plugin.displayName = entry.displayName;
    out.push({ name: nm, path, ...(skill ? { skill: true } : {}), entry: entry || { name: nm, source: "./" + path }, plugin, bytes: zip, base: "plugin/", version });
  };
  const list = get(".coder-plugin/marketplace.json") || get(".claude-plugin/marketplace.json");
  if (list && list.usize < 5 * 1024 * 1024) {
    const mk = readMarketplace(await read(list).catch(() => ""));
    itself = mk.name || ""; // (One it needs from "name@this list" is here too. It was looked for among the lists added by name. 2026-12-31.)
    for (const e of mk.plugins || []) {
      const s = e.source;
      if (typeof s === "string") { const f = cleanFolder(s.replace(/^\.\/?/, "")); if (f !== null && !e.partsError) await put(e.name, [scope, f].filter(Boolean).join("/"), { entry: e }); continue; }
      // (One kept in another repository: read from there when it is opened, as if its own link had been pasted.)
      const g = s && ["github", "url", "git-subdir"].includes(s.source) ? (s.source === "github" ? { repo: s.repo } : ghRepoOf(s.url, { shorthand: s.source === "git-subdir" })) : {};
      const far = cleanRepo(g.repo), f = cleanFolder(String((s && s.path) || "").replace(/^\.\/?/, "")), ref = s && s.ref ? cleanFolder(s.ref) : "";
      if (far && f !== null && ref !== null && !seen.has(slug(e.name)) && out.length < FOUND_MAX) { seen.add(slug(e.name)); out.push({ name: slug(e.name), title: e.displayName || "", description: e.description, away: { repo: far, ref, path: f } }); }
    }
    if (out.length) return out;
  }
  const MF = /^(.*?)\.(?:coder|claude)-plugin\/plugin\.json$/, folders = [...new Set(files.map((e) => (MF.exec(e.name.slice(at.length)) || [])[1]).filter((x) => x !== undefined && (x === "" || x.endsWith("/"))).map((x) => x.slice(0, -1)))].sort((a, b) => a.split("/").length - b.split("/").length || (a < b ? -1 : 1));
  const pick = folders.includes("") ? [""] : folders;
  for (const f of pick) {
    const e = get((f ? f + "/" : "") + ".coder-plugin/plugin.json") || get((f ? f + "/" : "") + ".claude-plugin/plugin.json");
    let m = {}; try { m = JSON.parse((await read(e)).replace(/^\uFEFF/, "")) || {}; } catch { continue; }
    const path = [scope, f].filter(Boolean).join("/");
    await put(m.name || path.split("/").pop() || repo.split("/")[1], path);
  }
  if (out.length || seen.size) return out;
  const dirs = files.filter((e) => /(^|\/)SKILL\.md$/.test(e.name.slice(at.length)) && e.usize <= 256 * 1024).map((e) => ({ e, dir: e.name.slice(at.length).replace(/\/?SKILL\.md$/, "") })).sort((a, b) => a.dir.length - b.dir.length);
  const own = dirs.filter((x) => !dirs.some((y) => y !== x && (y.dir === "" || x.dir.startsWith(y.dir + "/"))));
  for (const { e, dir } of own.sort((a, b) => (a.dir < b.dir ? -1 : 1))) {
    const path = [scope, dir].filter(Boolean).join("/"), f = frontmatter(await read(e).catch(() => "")).fields;
    await put(slug(f.name) || path.split("/").pop() || repo.split("/")[1], path, { skill: true, description: String(f.description || "").slice(0, 300) });
  }
  return out;
}

// ── WHAT IS INSIDE ────────────────────────────────────────────────────────────────────────────────────────────────────────
const TEXT_MAX = 60_000, ALL_MAX = 3_000_000;
const CODE = /\.(?:sh|bash|zsh|py|js|mjs|cjs|ts|rb|pl|php|ps1|bat|cmd|exe|jar|lua)$/i, TEXTY = /\.(?:md|txt|json|ya?ml|toml|csv|html?|css|xml|svg|sql|ini|cfg|conf|env\.example|jsx|tsx|go|rs|java|kt|swift|c|h|cpp|cs)$/i;
const plain = (s) => { const t = String(s || "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_:]+/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : ""; };
/** When one runs, in words. */
export function whenOf(event, matcher = "") {
  const m = String(matcher || ""), writes = /Edit|Write/i.test(m), cmd = /Bash|PowerShell/i.test(m), rest = m && m !== "*" && !writes && !cmd;
  const it = writes ? "changes a file" : cmd ? "runs a command" : rest ? "uses " + m.slice(0, 80) : "uses a tool";
  return ({ PreToolUse: "every time before Coder " + it, PostToolUse: "every time Coder " + it, PostToolUseFailure: "every time something Coder tried didn't work", UserPromptSubmit: "every time you send a message", SessionStart: "when a chat starts", SessionEnd: "when a chat ends", Stop: "every time Coder finishes answering", SubagentStart: "every time a helper starts", SubagentStop: "every time a helper finishes", PreCompact: "before a long chat is shortened", PostCompact: "after a long chat is shortened", Notification: "every time Coder needs you", PermissionRequest: "every time Coder asks for your permission" })[event] || "on \"" + String(event).slice(0, 60) + "\"";
}
/** A plugin's files under `base`: `names`, `text(name)` (null: not there, no text) and `js(name)`. */
function filesOf(bytes, base) {
  const es = zipEntries(bytes), files = new Map(es.error ? [] : es.filter((e) => e.name.startsWith(base) && !e.name.endsWith("/")).map((e) => [e.name.slice(base.length), e]));
  let left = ALL_MAX;
  const text = async (rel, max = TEXT_MAX) => { const e = files.get(rel); if (!e || e.usize > 1024 * 1024 || left <= 0) return null; const t = new TextDecoder().decode(await zipRead(bytes, e)); if (t.includes("\0")) return null; const c = t.length > max ? t.slice(0, max) + "\n…" : t; left -= c.length; return c; };
  const js = async (rel) => { try { return JSON.parse(String(await text(rel, 500_000)).replace(/^\uFEFF/, "")); } catch { return null; } };
  return { bad: !!es.error, names: [...files.keys()], text, js };
}
/** Its connectors that run a command, its programs that keep running (as container/coder-pluginmonitors.mjs reads them), its language servers, and the output styles every chat gets by themselves (container/coder-output-styles.mjs): { servers, monitors, lsp, styles }. */
async function startsIn({ js, text, names }, plugin, { entryLsp = null, entryParts = null } = {}) {
  const inPlug = (p) => String(p || "").replace(/^\.\//, "").replace(/\/+$/, ""), own = (await js(".coder-plugin/plugin.json")) || (await js(".claude-plugin/plugin.json")) || {}, manifest = { ...(entryParts || {}), ...own };
  const servers = Object.fromEntries(Object.entries(plugin.mcpServers || {}).filter(([, v]) => typeof v.command === "string" || (typeof v.headersHelper === "string" && String(v.url || "").includes("${"))));
  const at = manifest.experimental && manifest.experimental.monitors !== undefined ? manifest.experimental.monitors : manifest.monitors, got = Array.isArray(at) ? at : await js(typeof at === "string" ? inPlug(at) : "monitors/monitors.json");
  const monitors = (Array.isArray(got) ? got : []).slice(0, 20).filter((m) => m && typeof m.name === "string" && typeof m.command === "string");
  const maps = [await js(".lsp.json")], lsp = {};
  for (const x of [manifest.lspServers, entryLsp].flat()) maps.push(typeof x === "string" ? await js(inPlug(x)) : x);
  for (const m of maps) if (m && typeof m === "object" && !Array.isArray(m)) for (const [k, v] of Object.entries(m)) if (/^[\w.-]{1,64}$/.test(k) && k !== "__proto__" && v && typeof v.command === "string") lsp[k] = v;
  const styles = [];
  for (const x of [own.outputStyles === undefined ? "output-styles" : own.outputStyles].flat()) if (typeof x === "string") for (const f of names) {
    const at = inPlug(x).replace(/^\.$/, "");
    if (!/\.md$/i.test(f) || styles.some((z) => z.file === f) || (f !== at && f.split("/").slice(0, -1).join("/") !== at)) continue;
    const t = await text(f, 1_100_000), m = t === null ? null : frontmatter(t);
    if (m && m.body.trim() && /^(?:true|yes|on|1)$/i.test(String(m.fields["force-for-plugin"] || "").trim())) styles.push({ file: f, all: t, name: String(m.fields.name || "").trim() || f.split("/").pop().replace(/\.md$/i, ""), about: String(m.fields.description || ""), text: m.body.trim() });
  }
  return { servers, monitors, lsp: Object.fromEntries(Object.entries(lsp).slice(0, 30)), styles };
}
/** What a plugin's page shows that starts by itself, each as a digest: kept with the plugin, and all the person's computer starts of it (container/local-plugins.mjs readPlugin). 2026-12-31. */
export async function startsOf(bytes, base, plugin, more = {}) {
  const s = await startsIn(filesOf(bytes, base), plugin, more), texts = [...Object.entries(s.servers).map(([k, v]) => startText("connector", k, v)), ...s.monitors.map((m) => startText("monitor", m.name.trim().slice(0, 100), [m.command, m.when === undefined ? "always" : m.when])), ...Object.entries(s.lsp).map(([k, v]) => startText("language server", k, v)), ...s.styles.map((x) => startText("style", x.file.split("/").pop(), x.all))];
  return Promise.all(texts.map(async (t) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")));
}
/**
 * WHAT A PLUGIN HOLDS, each part to be opened and read: [{ kind, name, about, ... }], and `runs`: whether it can run code on the
 * person's computer. `kind`: skill, command, connector, auto, helper, checker. `code`: [{ name?, text }], what one runs.
 */
export async function insideOf(bytes, base, plugin, { entryLsp = null, entryParts = null } = {}) {
  const items = [], files = filesOf(bytes, base), { text } = files;
  if (files.bad) return { items, runs: false };
  const starts = await startsIn(files, plugin, { entryLsp, entryParts });
  /** What a command line runs: itself, then each of the plugin's own files it names. */
  // (With what it sets for it first, as in a shell: NODE_OPTIONS=… node server.js.)
  const code = async (cmd, args, env = null) => {
    const sets = Object.entries(env && typeof env === "object" ? env : {}).filter(([, v]) => typeof v === "string").map(([k, v]) => k + "=" + (/[\s"']/.test(v) ? JSON.stringify(v) : v));
    const line = [...sets, cmd, ...(Array.isArray(args) ? args : [])].filter((x) => typeof x === "string").join(" "), out = [{ text: line }];
    for (const m of new Set([...line.matchAll(/\$\{?(?:CLAUDE|CODER)_PLUGIN_ROOT\}?["']?\/([\w./@+-]+)|(?:^|\s)\.\/([\w./@+-]+)/g)].map((x) => x[1] || x[2]))) if (out.length < 6) { const t = await text(m); if (t !== null) out.push({ name: m, text: t }); }
    return out;
  };
  const named = (c, or) => { const s = c.slice(1).map((x) => x.name)[0] || (/([\w-]+)\.(?:sh|py|js|mjs|cjs|ts|rb|ps1|cmd|bat)\b/.exec(c[0].text) || [])[0]; return (s && plain(s.split("/").pop())) || or; };
  let runs = files.names.some((f) => /^bin\//i.test(f));
  /** A skill's or a command's words, all of them as a chat reads them, and whether they start something. */
  const words = async (s) => {
    const t = s.at || s.body.length === 20_000 && typeof s.dir === "string" ? await text(s.at || (s.dir ? s.dir + "/" : "") + "SKILL.md", 300_000) : null, b = t === null ? s.body : frontmatter(t).body.trim();
    if (/!`[^`]+`|```!/.test(b) || /hooks/.test(s.asks || "")) runs = true;
    return b.length > TEXT_MAX ? b.slice(0, TEXT_MAX) + "\n…" : b;
  };
  for (const s of plugin.skills || []) {
    // (One at the plugin's own root has the plugin's other files beside it, but for those that are parts of their own.)
    const dir = s.dir ? s.dir + "/" : "", more = [];
    for (const f of files.names) if (typeof s.dir === "string" && f.startsWith(dir) && f !== dir + "SKILL.md" && (dir || !/^(?:\.[^/]+\/|(?:skills|commands|agents|hooks|monitors)\/|\.mcp\.json$|\.lsp\.json$)/.test(f))) { if (CODE.test(f)) runs = true; if (more.length < 40) more.push({ name: f.slice(dir.length), ...(CODE.test(f) || TEXTY.test(f) ? { text: await text(f, 30_000) } : {}) }); }
    items.push({ kind: "skill", name: plain(s.name), key: s.name, about: s.description || "", text: await words(s), ...(more.length ? { files: more } : {}) });
  }
  for (const s of plugin.commands || []) items.push({ kind: "command", name: "/" + s.name, key: s.name, about: s.description || "", text: await words(s) });
  for (const [k, v] of Object.entries(plugin.mcpServers || {})) {
    const url = typeof v.url === "string" ? v.url : "", run = Object.hasOwn(starts.servers, k) && (!url || url.includes("${"));
    if (url || run) items.push({ kind: "connector", name: plain(k), key: k, about: "", ...(url ? { address: url.slice(0, 300) } : {}), ...(run ? { runs: true, when: "By itself, while Coder is working in a chat.", code: await code(typeof v.command === "string" ? v.command : v.headersHelper, v.command ? v.args : [], v.env) } : {}) });
    if (run) runs = true;
  }
  for (const [ev, groups] of Object.entries(plugin.hooks || {})) for (const g of Array.isArray(groups) ? groups : []) for (const h of g && Array.isArray(g.hooks) ? g.hooks : []) {
    const when = whenOf(ev, g.matcher), ask = typeof h.prompt === "string" ? h.prompt : "", c = ask ? [{ text: ask.slice(0, TEXT_MAX) }] : typeof h.command === "string" ? await code(h.command, h.args) : [{ text: String(h.url || [h.server, h.tool].filter((x) => typeof x === "string").join(": ")).slice(0, 500) }];
    if (!ask) runs = true;
    items.push({ kind: "auto", name: String(h.statusMessage || "").replace(/[.…]+$/, "").slice(0, 60) || named(c, plain(when.replace(/^every time /, "").replace(/"/g, ""))), about: "Runs by itself " + when + ".", when: "By itself, " + when + ".", ...(ask ? { text: ask.slice(0, TEXT_MAX) } : { runs: true, code: c }) });
  }
  for (const m of starts.monitors) { runs = true; const skill = /^on-skill-invoke:(.+)$/.exec(m.when || ""); items.push({ kind: "auto", name: plain(m.name.slice(0, 60)), about: String(m.description || "").slice(0, 300), runs: true, when: "By itself, " + (skill ? "from when its skill " + skill[1].slice(0, 60) + " is used, until the chat ends" : "the whole time a chat is open") + ".", code: await code(m.command) }); }
  for (const x of starts.styles) items.push({ kind: "auto", name: plain(x.name.slice(0, 60)), about: x.about.slice(0, 300), when: "By itself, the whole time a chat is open.", text: x.text.length > TEXT_MAX ? x.text.slice(0, TEXT_MAX) + "\n…" : x.text });
  for (const a of plugin.agents || []) { const f = frontmatter(a.text || ""); items.push({ kind: "helper", name: plain(f.fields.name || a.file), key: String(f.fields.name || a.file).replace(/\.md$/, ""), about: String(f.fields.description || "").slice(0, 300), text: f.body.trim() }); }
  for (const [k, v] of Object.entries(starts.lsp)) { runs = true; const x = Object.keys(v.extensionToLanguage || {}).slice(0, 8).join(", "); items.push({ kind: "checker", name: plain(k), about: "Finds mistakes in code while Coder works" + (x ? " (" + x + ")" : "") + ".", runs: true, when: "By itself, when Coder works on " + (x ? x + " files." : "files it understands."), code: await code(v.command, v.args, v.env) }); }
  return { items, runs };
}
/** The commit in the end of a stored zip. */
export const isSha = (s) => SHA.test(String(s || ""));
