/**
 * PLUGIN MARKETPLACES, AS CLAUDE CODE HAS THEM (2026-11-23; its plugins docs: plugin-marketplaces.md, plugins/host-marketplace.md
 * "Stay within the download limits for hosted files", plugins/marketplace-reference.md).
 *
 * The owner adds a marketplace by its Git URL (a GitHub repository: "owner/repo", https://github.com/owner/repo(.git), with
 * #ref for a branch or tag), whose .claude-plugin/marketplace.json lists its plugins, or by a bare marketplace.json URL. Each
 * plugin entry's `source` is one of Claude Code's: a relative path ("./plugins/x", inside a Git-hosted marketplace only), a
 * `github` repository ({ source: "github", repo, ref?, path? }) or an `archive` zip ({ source: "archive", url, sha256? }).
 * Installing one downloads its files (a GitHub repository as GitHub's own zip of it) and keeps the plugin's skills, commands,
 * agents and hooks for the owner, as a catalog plugin is kept (src/coder-plugins.mjs), named plugin@marketplace on the page.
 *
 * Claude Code's limits, the same here:
 *   - marketplace.json: at most 5 MiB, 10 seconds for the server; a redirect to another origin must be https:// and not to a
 *     loopback, link-local or cloud-metadata host.
 *   - an archive zip: at most 256 MiB, 120 seconds, at most five redirects, each to such an https:// address.
 *   - after download the zip fails past 100,000 entries, 512 MiB for one file unpacked, 1 GiB unpacked in all, or unpacking to
 *     more than 50 times the zip's size (read from the zip's own directory, before anything is unpacked).
 * Coder runs on Cloudflare, which cannot run git: another Git host than GitHub is refused, with the reason.
 */
import { frontmatterOf } from "../container/coder-yaml.mjs";
import { nameOk } from "../container/coder-skill-names.mjs";
import { gitUrlError } from "../container/plugin-git-safety.mjs";
import { entryPartsOf, manifestWithEntry, marketplaceNameError, serverNameOk } from "../container/plugin-rules.mjs";

export const MARKETPLACE_JSON_MAX = 5 * 1024 * 1024, MARKETPLACE_JSON_MS = 10_000;
export const ARCHIVE_MAX = 256 * 1024 * 1024, ARCHIVE_MS = 120_000, ARCHIVE_REDIRECTS = 5;
export const ZIP_ENTRIES_MAX = 100_000, ZIP_FILE_MAX = 512 * 1024 * 1024, ZIP_TOTAL_MAX = 1024 * 1024 * 1024, ZIP_RATIO_MAX = 50;
export const MARKETPLACES_MAX = 20;
const NAME_RE = /^[a-z0-9][a-z0-9_.-]{0,63}$/i;
const clip = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, "").slice(0, n);

/** A host Claude Code never follows a redirect to: loopback, link-local, private and cloud metadata. */
export function blockedHost(host) {
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h === "metadata.google.internal" || h === "metadata" || h.endsWith(".internal")) return true;
  if (/^127\./.test(h) || /^169\.254\./.test(h) || h === "0.0.0.0" || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === "100.100.100.200") return true;
  if (h === "::1" || /^fe[89ab][0-9a-f]:/.test(h) || /^f[cd][0-9a-f]{2}:/.test(h) || h.startsWith("::ffff:")) return true;
  return false;
}
/** A URL Coder may fetch: https:// and not a blocked host. → a URL or null. */
export function safeUrl(u) {
  let x; try { x = new URL(String(u)); } catch { return null; }
  return x.protocol === "https:" && !x.username && !x.password && !blockedHost(x.hostname) ? x : null;
}

/**
 * A download within limits: { maxBytes, timeoutMs, maxRedirects } (redirects followed here, each checked). → { bytes, url }
 * or { error, status? }. `hosts`: the only hosts it may be redirected to. `auth` { host, value }: a sign-in sent to that host alone,
 * never to another one it is redirected to.
 */
export async function fetchLimited(url, { maxBytes, timeoutMs, maxRedirects = ARCHIVE_REDIRECTS, what = "the file", fetchFn = fetch, hosts = null, auth = null } = {}) {
  let at = safeUrl(url);
  if (!at) return { error: what + " must be an https:// address that isn't loopback, link-local or cloud metadata" };
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    for (let hops = 0; ; hops++) {
      const r = await fetchFn(at.href, { redirect: "manual", signal, headers: { "user-agent": "gofarther-coder", ...(auth && at.hostname === auth.host ? { authorization: auth.value } : {}) } });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
        if (hops >= maxRedirects) return { error: what + " was redirected more than " + maxRedirects + " times" };
        const next = safeUrl(new URL(r.headers.get("location"), at.href).href);
        if (next && hosts && !(hosts.includes(next.hostname) && !next.port)) return { error: what + " was redirected away from GitHub", status: 403 };
        if (!next) return { error: what + " was redirected to an address that isn't https:// or points at a loopback, link-local or cloud-metadata host" };
        at = next;
        continue;
      }
      if (!r.ok) return { error: what + " could not be downloaded (" + r.status + ")", status: r.status };
      const len = Number(r.headers.get("content-length"));
      if (len > maxBytes) return { error: what + " is over " + Math.round(maxBytes / 1048576) + " MiB" };
      const parts = [];
      let n = 0;
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        n += value.length;
        if (n > maxBytes) { try { await reader.cancel(); } catch { /* gone */ } return { error: what + " is over " + Math.round(maxBytes / 1048576) + " MiB" }; }
        parts.push(value);
      }
      const bytes = new Uint8Array(n);
      let o = 0;
      for (const p of parts) { bytes.set(p, o); o += p.length; }
      return { bytes, url: at.href };
    }
  } catch (e) {
    return { error: e && (e.name === "TimeoutError" || e.name === "AbortError") ? what + " took longer than " + timeoutMs / 1000 + " seconds" : what + " could not be downloaded" };
  }
}

// ── ZIP ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A zip's directory: [{ name, method, csize, usize, offset }] or { error }. Checked against Claude Code's extraction limits. */
export function zipEntries(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return { error: "the download is not a zip archive" };
  let count = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
  // ZIP64 (2026-11-27): a zip of more than 65,535 entries keeps its real count in the Zip64 end record, found through the
  // locator just before the end record; read only from the 16-bit count, the 100,000-entry limit could never be reached.
  if ((count === 0xffff || cdOff === 0xffffffff) && eocd >= 20 && dv.getUint32(eocd - 20, true) === 0x07064b50) {
    const z = Number(dv.getBigUint64(eocd - 20 + 8, true));
    if (z + 56 > bytes.length || dv.getUint32(z, true) !== 0x06064b50) return { error: "the zip archive's directory is damaged" };
    const n64 = dv.getBigUint64(z + 32, true), off64 = dv.getBigUint64(z + 48, true);
    if (n64 > BigInt(ZIP_ENTRIES_MAX)) return { error: "the archive has more than 100,000 files and folders" };
    count = Number(n64); cdOff = Number(off64);
  }
  if (count > ZIP_ENTRIES_MAX) return { error: "the archive has more than 100,000 files and folders" };
  const out = [];
  let p = cdOff, total = 0;
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) return { error: "the zip archive's directory is damaged" };
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), offset = dv.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nl));
    if (usize > ZIP_FILE_MAX || usize === 0xffffffff) return { error: "a file in the archive is over 512 MiB unpacked (" + clip(name, 120) + ")" };
    total += usize;
    if (total > ZIP_TOTAL_MAX) return { error: "the archive unpacks to more than 1 GiB" };
    out.push({ name, method, csize, usize, offset });
    p += 46 + nl + xl + cl;
  }
  if (total > ZIP_RATIO_MAX * bytes.length) return { error: "the archive unpacks to more than 50 times its size" };
  return out;
}
/** One entry's bytes (stored or deflated). */
export async function zipRead(bytes, e) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(e.offset, true) !== 0x04034b50) throw new Error("damaged zip entry");
  const start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);
  const data = bytes.subarray(start, start + e.csize);
  if (e.method === 0) return data;
  if (e.method !== 8) throw new Error("unsupported zip compression");
  const s = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** The frontmatter fields and body of a Markdown file. */
export function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { fields: {}, body: text };
  // (Read as YAML, as every skill file is: a description over several lines showed as ">-". PS9, 2026-12-22. Text values as
  // text; the others kept for asksOf, which only looks at which fields are there.)
  const got = frontmatterOf(text) || {}, fields = {};
  for (const [k, v] of Object.entries(got)) fields[k] = typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim() : k === "name" || k === "description" ? "" : v;
  return { fields, body: m[2] };
}

/**
 * The frontmatter fields that make loading a skill ask first, as Claude Code's Skill tool does ("Using a skill that sets
 * allowed-tools, disallowed-tools or hooks can bring a permission prompt"): "" when none. 2026-11-24.
 */
export const asksOf = (fields) => ["allowed-tools", "disallowed-tools", "hooks"].filter((k) => fields && Object.prototype.hasOwnProperty.call(fields, k)).join(", ");

/**
 * WHERE A PLUGIN LIVES ON CODER'S MACHINE (2026-11-28, Claude Code's plugins/loading.md "Find plugins on disk": the plugin's
 * files at cache/<marketplace>/<plugin>/<version>/, which ${CLAUDE_PLUGIN_ROOT} points at, and its own lasting folder at
 * data/<plugin-id>/, ${CLAUDE_PLUGIN_DATA}, kept across updates; "<id> is the plugin identifier with every character other
 * than a letter, digit, _ or - replaced by -"). Coder's plugins root is /opt/coder-plugins (container/coder-pluginfiles.mjs
 * keeps the same paths).
 */
export const PLUGIN_HOME = "/opt/coder-plugins";
const seg = (x) => String(x || "").replace(/[^\w.-]/g, "-").replace(/^\.+/, "-").slice(0, 100) || "unknown";
export const pluginRootOf = (market, name, version) => PLUGIN_HOME + "/cache/" + seg(market) + "/" + seg(name) + "/" + seg(version);
export const pluginDataOf = (id) => PLUGIN_HOME + "/data/" + String(id || "").replace(/[^A-Za-z0-9_-]/g, "-");

/**
 * Claude Code's path rules for a component path (plugins-reference "Path rules", loading.md "Paths that escape the plugin
 * directory"): relative to the plugin root, with or without "./"; one that leaves the root, or holds a backslash (on Linux), is
 * refused. → the clean relative path ("" for the root itself) or null.
 */
export function insidePath(p) {
  if (typeof p !== "string" || p.includes("\\") || p.startsWith("/") || /^[a-z]:/i.test(p)) return null;
  const out = [];
  for (const x of p.split("/")) { if (x === "" || x === ".") continue; if (x === "..") return null; out.push(x); }
  return out.join("/");
}
const asList = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

/** userConfig as kept: { key: { type, title, description, sensitive, required, default, multiple, options, min, max } }. */
export function cleanUserConfig(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, o] of Object.entries(raw).slice(0, 30)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k) || !o || typeof o !== "object") continue;
    const type = ["string", "number", "boolean", "directory", "file"].includes(o.type) ? o.type : "string";
    out[k] = { type, title: clip(o.title || k, 80), description: clip(o.description, 300), sensitive: o.sensitive === true, required: o.required === true,
      ...(o.default !== undefined && o.sensitive !== true && ["string", "number", "boolean"].includes(typeof o.default) ? { default: o.default } : {}),
      // (A list of strings as the default, and a number's bounds: plugins-reference.md "User configuration". Both were dropped. 2026-12-22.)
      ...(type === "string" && o.multiple === true && o.sensitive !== true && Array.isArray(o.default) ? { default: o.default.filter((x) => typeof x === "string").slice(0, 50).map((x) => clip(x, 500)) } : {}),
      ...(type === "number" && Number.isFinite(o.min) ? { min: o.min } : {}), ...(type === "number" && Number.isFinite(o.max) ? { max: o.max } : {}),
      ...(o.multiple === true ? { multiple: true } : {}),
      ...(Array.isArray(o.options) && type === "string" && o.multiple !== true && o.sensitive !== true ? { options: o.options.filter((x) => typeof x === "string" && x.length >= 1 && x.length <= 64).slice(0, 50) } : {}) };
  }
  return out;
}

/**
 * A PLUGIN FROM A ZIP (2026-11-28: the whole plugin, as Claude Code keeps it). Its folder is `root` (or, left out, the folder
 * holding .claude-plugin/plugin.json, else the zip's own top folder). The zip itself is kept (coder-plugins.mjs), so every
 * file of the plugin reaches Coder's machine: scripts, bin/, and the files beside each SKILL.md. What is read here, as Claude
 * Code's plugins reference ("Standard layout", "Component path forms") says:
 *   - skills: skills/<name>/SKILL.md, plus each folder the manifest's `skills` names (a folder of <name>/SKILL.md folders, or
 *     one holding SKILL.md itself); "adds to the default skills/ scan";
 *   - commands: commands/**.md (a subfolder adds a segment: commands/db/migrate.md is db:migrate), or, when the manifest sets
 *     `commands` (a path, a list of paths, or a map of name → { source | content, description }), only those;
 *   - agents: agents/**.md (subfolders are part of the name: agents/review/security.md is plugin:review:security), or, when
 *     the manifest sets `agents` (files only), only those, named without subfolders;
 *   - hooks: hooks/hooks.json together with the manifest's `hooks` (a path, an object, or a list of either);
 *   - MCP servers: .mcp.json together with the manifest's `mcpServers` (a path, an object, or a list); a later name replaces
 *     an earlier one;
 *   - userConfig, version, defaultEnabled, displayName, homepage.
 * A component path that leaves the plugin folder is left out (Claude Code's "path escapes plugin directory").
 */
export async function pluginFromZip(bytes, { root, name: wantName = "", parts = null } = {}) {
  const entries = zipEntries(bytes);
  if (entries.error) return entries;
  const files = entries.filter((e) => !e.name.endsWith("/"));
  let base = typeof root === "string" ? root : null;
  if (base === null) {
    const man = files.filter((e) => /(^|\/)\.(?:coder|claude)-plugin\/plugin\.json$/.test(e.name)).sort((a, b) => a.name.split("/").length - b.name.split("/").length)[0];
    if (man) base = man.name.replace(/\.(?:coder|claude)-plugin\/plugin\.json$/, "");
    else { const tops = new Set(files.map((e) => e.name.split("/")[0])); base = tops.size === 1 && files.every((e) => e.name.includes("/")) ? [...tops][0] + "/" : ""; }
  }
  if (base && !base.endsWith("/")) base += "/";
  const all = files.filter((e) => e.name.startsWith(base));
  const under = all.filter((e) => e.usize <= 256 * 1024);
  const text = async (e) => new TextDecoder().decode(await zipRead(bytes, e));
  const find = (rel) => under.find((e) => e.name === base + rel);
  const relOf = (e) => e.name.slice(base.length);
  let manifest = {};
  // (Coder's own folder name first, as on this computer: local-plugins.mjs readPlugin. 2026-12-22.)
  const mf = find(".coder-plugin/plugin.json") || find(".claude-plugin/plugin.json");
  if (mf) { try { manifest = JSON.parse(noBom(await text(mf))); } catch { return { error: "the plugin's manifest (plugin.json) is not valid JSON" }; } }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) manifest = {};
  // (Its marketplace entry's own parts: plugin-rules.mjs manifestWithEntry. 2026-12-26.)
  const merged = manifestWithEntry(manifest, !!mf, parts, wantName);
  if (merged.error) return merged;
  manifest = merged.manifest;
  const name = String(manifest.name || wantName || "").trim().toLowerCase();
  if (!NAME_RE.test(name)) return { error: "the plugin has no valid name (its manifest's name)" };
  const skipped = merged.issues.map((x) => clip(x, 160));
  const plugin = { name, manifestName: name, description: clip(manifest.description, 300), category: clip(manifest.category, 40), skills: [], commands: [], agents: [], connectors: [], files: all.length,
    ...(typeof manifest.version === "string" && manifest.version.trim() ? { manifestVersion: clip(manifest.version.trim(), 64) } : {}),
    ...(typeof manifest.defaultEnabled === "boolean" ? { defaultEnabled: manifest.defaultEnabled } : {}),
    ...(typeof manifest.displayName === "string" && manifest.displayName.trim() ? { displayName: clip(manifest.displayName.trim(), 80) } : {}),
    ...(typeof manifest.homepage === "string" && /^https?:\/\//.test(manifest.homepage) ? { homepage: clip(manifest.homepage, 300) } : {}),
    ...(manifest.author && typeof manifest.author === "object" && manifest.author.name ? { author: clip(manifest.author.name, 100) } : {}) };
  const deps = dependenciesIn(manifest);
  if (deps.length) plugin.dependencies = deps;
  const uc = cleanUserConfig(manifest.userConfig);
  if (Object.keys(uc).length) plugin.userConfig = uc;
  // (Named by the rules a chat reads them with, container/local-plugins.mjs readPlugin: one called café or two words was in the chats and not
  // in what the page says is inside. 2026-12-31.)
  const okName = (n) => n.split(":").every((x) => /^[a-z0-9][\w.-]{0,63}$/i.test(x)) && n.length <= 128, okSkill = (n) => nameOk(n) && !n.includes(":");
  // (WHAT IS OVER THE MOST A PLUGIN MAY HAVE IS SAID, not dropped or cut without a word. 2026-12-26.)
  const PART_CHARS = 20_000, over = {}, more = (k, n) => { over[k] = over[k] || { n, left: 0 }; over[k].left++; };
  const whole = (t, what) => { if (t.length > PART_CHARS) skipped.push(clip(what, 80) + ": only its first " + PART_CHARS.toLocaleString("en-US") + " of " + t.length.toLocaleString("en-US") + " characters"); return clip(t, PART_CHARS); };
  // (Where the whole of a longer one is, for the plugin's page: a chat reads it whole. 2026-12-31.)
  const cutAt = (t, e) => (e && t.trim().length > PART_CHARS ? { at: relOf(e) } : {});
  const addSkill = async (e, nm, dir) => {
    if (!okSkill(nm)) return;
    const f = frontmatter(await text(e));
    const own = String(f.fields.name || "").trim(), short = own.toLowerCase().startsWith(name.toLowerCase() + ":") ? own.slice(name.length + 1) : own, called = okSkill(short) ? short : nm;
    if (plugin.skills.some((s) => s.name.toLowerCase() === called.toLowerCase())) return;
    if (plugin.skills.length >= 50) return more("skills", 50);
    plugin.skills.push({ name: called, description: clip(f.fields.description, 250), body: whole(f.body.trim(), "skill " + nm), ...cutAt(f.body, e), dir, ...(asksOf(f.fields) ? { asks: asksOf(f.fields) } : {}) });
  };
  const addCommand = async (nm, body, description, e = null) => {
    if (plugin.commands.some((s) => s.name === nm)) return;
    if (plugin.commands.length >= 50) return more("commands", 50);
    const f = frontmatter(body);
    plugin.commands.push({ name: clip(nm, 128), description: clip(description || f.fields.description, 250), body: whole(f.body.trim(), "command " + nm), ...cutAt(f.body, e), ...(asksOf(f.fields) ? { asks: asksOf(f.fields) } : {}) });
  };
  const below = (dir) => under.filter((e) => { const r = relOf(e); return dir === "" ? true : r.startsWith(dir + "/"); });
  // SKILLS: the default skills/ folder, then each folder the manifest adds.
  const skillDirs = [...(merged.onlySkills ? [] : ["skills"]), ...[...asList(manifest.skills), ...asList(merged.extra.skills)].map((p) => { const q = insidePath(p); if (q === null) skipped.push("skills: " + clip(p, 80)); return q; }).filter((q) => q !== null)];
  // (One skill at the plugin's own root, when it has no skills/ and names no others: the plugin's one skill. 2026-12-31.)
  if (skillDirs.length === 1 && skillDirs[0] === "skills" && !asList(manifest.skills).length && !asList(merged.extra.skills).length && !all.some((e) => relOf(e).startsWith("skills/"))) skillDirs.push("");
  for (const d of skillDirs) {
    const own = find((d ? d + "/" : "") + "SKILL.md");
    if (own && (d !== "skills" || !below(d).some((e) => /^skills\/[^/]+\/SKILL\.md$/.test(relOf(e))))) { await addSkill(own, d.split("/").pop() || name, d); continue; }
    for (const e of below(d)) { const r = relOf(e).slice(d ? d.length + 1 : 0); const m = /^([^/]+)\/SKILL\.md$/.exec(r); if (m) await addSkill(e, m[1], (d ? d + "/" : "") + m[1]); }
  }
  // COMMANDS: the manifest's (which replace the default scan), else commands/**.md.
  const cmdName = (rel, dir) => rel.slice(dir ? dir.length + 1 : 0).replace(/\.md$/, "").split("/").join(":");
  const readCommands = async (mc) => {
  if (mc && typeof mc === "object" && !Array.isArray(mc)) {
    for (const [k, v] of Object.entries(mc)) {
      if (!v || typeof v !== "object" || !okName(k)) continue;
      if (typeof v.content === "string" && typeof v.source !== "string") await addCommand(k, v.content, v.description);
      else if (typeof v.source === "string" && typeof v.content !== "string") { const q = insidePath(v.source); const e = q && find(q); if (e) await addCommand(k, await text(e), v.description, e); else skipped.push("commands: " + clip(v.source, 80)); }
    }
  } else if (mc !== undefined) {
    for (const p of asList(mc)) {
      const q = insidePath(p);
      if (q === null) { skipped.push("commands: " + clip(p, 80)); continue; }
      const one = find(q);
      if (one && q.endsWith(".md")) await addCommand(q.split("/").pop().replace(/\.md$/, ""), await text(one), "", one);
      else for (const e of below(q)) if (relOf(e).endsWith(".md")) await addCommand(cmdName(relOf(e), q), await text(e), "", e);
    }
  } else for (const e of below("commands")) if (relOf(e).endsWith(".md")) await addCommand(cmdName(relOf(e), "commands"), await text(e), "", e);
  };
  await readCommands(manifest.commands);
  if (merged.extra.commands !== undefined) await readCommands(merged.extra.commands);
  // AGENTS: the manifest's files (named without subfolders), else agents/**.md (subfolders part of the name).
  const readAgents = async (ma) => {
  if (ma !== undefined) {
    for (const p of asList(ma)) { const q = insidePath(p); const e = q && q.endsWith(".md") && find(q); if (e && plugin.agents.length >= 30) more("agents", 30); else if (e) plugin.agents.push({ file: clip(q.split("/").pop(), 120), text: whole(await text(e), "agent " + q.split("/").pop()) }); else skipped.push("agents: " + clip(p, 80)); }
  } else for (const e of below("agents")) {
    const r = relOf(e).slice("agents/".length);
    if (!r.endsWith(".md")) continue;
    if (plugin.agents.length >= 30) { more("agents", 30); continue; }
    const sub = r.split("/").slice(0, -1).join(":");
    plugin.agents.push({ file: clip(r.split("/").pop(), 120), text: whole(await text(e), "agent " + r), ...(sub ? { sub: clip(sub, 120) } : {}) });
  }
  };
  await readAgents(manifest.agents);
  if (merged.extra.agents !== undefined) await readAgents(merged.extra.agents);
  // HOOKS: hooks/hooks.json, then the manifest's, merged event by event. A hooks FILE wraps its events in a top-level
  // "hooks" key ("a file that contains only the event map, without that wrapper, fails to load"); an inline object is the
  // event map itself (manifest-reference.md "hooks"). So a mod's hooks.json, { "modules": [...] }, gives only what it has
  // under "hooks": Coder runs no mods (owner, 2026-12-15). 2026-12-15.
  const hookParts = [];
  const fromFile = (j, label) => { if (j && typeof j.hooks === "object" && j.hooks && !Array.isArray(j.hooks)) hookParts.push(j.hooks); else if (!(j && Array.isArray(j.modules))) skipped.push(label); };
  const hf = find("hooks/hooks.json");
  if (hf) { try { fromFile(JSON.parse(await text(hf)), "hooks/hooks.json"); } catch { skipped.push("hooks/hooks.json"); } }
  for (const h of asList(manifest.hooks)) {
    if (typeof h === "string") { const q = insidePath(h); const e = q && find(q); if (!e) { skipped.push("hooks: " + clip(h, 80)); continue; } if (q === "hooks/hooks.json") continue; try { fromFile(JSON.parse(await text(e)), "hooks: " + clip(h, 80)); } catch { skipped.push("hooks: " + clip(h, 80)); } }
    else if (h && typeof h === "object") hookParts.push(h.hooks && typeof h.hooks === "object" && !Array.isArray(h.hooks) ? h.hooks : h);
  }
  const hooks = {};
  for (const m of hookParts) { for (const [ev, groups] of Object.entries(m || {})) if (Array.isArray(groups)) hooks[ev] = [...(hooks[ev] || []), ...groups]; }
  for (const [ev, groups] of Object.entries(merged.hooks || {})) if (Array.isArray(groups)) hooks[ev] = groups;
  if (Object.keys(hooks).length) plugin.hooks = hooks;
  // MCP SERVERS: .mcp.json, then the manifest's; a later name replaces an earlier one.
  const servers = {};
  const addServers = (m) => { const map = m && typeof m.mcpServers === "object" && m.mcpServers ? m.mcpServers : m; for (const [k, v] of Object.entries(map || {})) if (serverNameOk(k) && v && typeof v === "object" && !Array.isArray(v)) if (!Object.hasOwn(servers, k) && Object.keys(servers).length >= 20) more("connectors", 20); else servers[k] = JSON.parse(JSON.stringify(v)); };
  const mj = find(".mcp.json");
  if (mj) { try { addServers(JSON.parse(await text(mj))); } catch { skipped.push(".mcp.json"); } }
  for (const m of asList(manifest.mcpServers)) {
    if (typeof m === "string") { const q = insidePath(m); const e = q && q.endsWith(".json") && find(q); if (!e) { skipped.push("mcpServers: " + clip(m, 80)); continue; } try { addServers(JSON.parse(await text(e))); } catch { skipped.push("mcpServers: " + clip(m, 80)); } }
    else if (m && typeof m === "object") addServers(m);
  }
  if (Object.keys(servers).length) plugin.mcpServers = servers;
  // LSP SERVERS (names only, for its details: the reference's "details pane ... now show LSP servers a plugin provides"):
  // .lsp.json, then the manifest's; a later name replaces an earlier one. 2026-12-09.
  const lsp = new Set();
  const addLsp = (m) => { for (const k of Object.keys(m && typeof m === "object" && !Array.isArray(m) ? m : {}).slice(0, 30)) if (/^[\w.-]{1,64}$/.test(k)) lsp.add(k); };
  const lj = find(".lsp.json");
  if (lj) { try { addLsp(JSON.parse(await text(lj))); } catch { skipped.push(".lsp.json"); } }
  for (const m of asList(manifest.lspServers)) {
    if (typeof m === "string") { const q = insidePath(m); const e = q && q.endsWith(".json") && find(q); if (!e) { skipped.push("lspServers: " + clip(m, 80)); continue; } try { addLsp(JSON.parse(await text(e))); } catch { skipped.push("lspServers: " + clip(m, 80)); } }
    else addLsp(m);
  }
  if (lsp.size) plugin.lspServers = [...lsp].slice(0, 30);
  plugin.skills = plugin.skills.filter((s) => s.body);
  plugin.commands = plugin.commands.filter((s) => s.body && okName(s.name));
  for (const [k, v] of Object.entries(over)) skipped.unshift(k + ": the first " + v.n + " of " + (v.n + v.left));
  if (skipped.length) plugin.skipped = skipped.slice(0, 20);
  if (!plugin.description) plugin.description = "Plugin " + name;
  return { ok: true, plugin, base };
}

/** The zip's own comment: GitHub's archives carry their commit SHA there. → the 40-hex SHA or "". */
export function zipCommit(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) {
    const n = dv.getUint16(i + 20, true);
    const c = new TextDecoder().decode(bytes.subarray(i + 22, i + 22 + n)).trim();
    return /^[0-9a-f]{40}$/.test(c) ? c : "";
  }
  return "";
}

/**
 * THE VERSION CLAUDE CODE COMPUTES (plugins/loading.md "How Claude Code computes the version"): the manifest's `version`, then
 * the marketplace entry's, then from the source: the commit SHA shortened to 12 for github (and a relative path inside a
 * GitHub-hosted marketplace), the archive's SHA-256 shortened to 12 for an archive.
 */
export function computeVersion({ manifestVersion = "", entryVersion = "", commit = "", sha256 = "" } = {}) {
  if (manifestVersion) return manifestVersion;
  if (entryVersion) return entryVersion;
  if (commit) return commit.slice(0, 12);
  if (sha256) return sha256.slice(0, 12);
  return "unknown";
}

// ── MARKETPLACES ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const noBom = (t) => String(t).replace(/^\uFEFF/, "");
/** The plugins a manifest says it needs: [{ name, marketplace?, version? }] (dependencies.md; optional ones are left out). */
function dependenciesIn(manifest) {
  const out = [];
  for (const d of (Array.isArray(manifest.dependencies) ? manifest.dependencies : []).slice(0, 20)) {
    const o = typeof d === "string" ? { name: d } : d && typeof d === "object" ? d : {};
    const [n, mk] = String(o.name || "").toLowerCase().split("@"), m = mk || (typeof o.marketplace === "string" ? o.marketplace.toLowerCase() : "");
    if (NAME_RE.test(n)) out.push({ name: n, ...(m && NAME_RE.test(m) ? { marketplace: m } : {}), ...(typeof o.version === "string" && o.version.trim() ? { version: clip(o.version.trim(), 64) } : {}) });
  }
  return out;
}
/** What the owner typed, as a marketplace source: { kind: "github", repo, ref } | { kind: "url", url } | { error }. */
export function parseSource(raw) {
  const s = String(raw || "").trim();
  let m = /^([A-Za-z0-9-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?(?:[#@]([\w./-]{1,100}))?$/.exec(s);
  if (m) return { kind: "github", repo: m[1] + "/" + m[2], ref: m[3] || "" };
  m = /^(?:https:\/\/|git@)github\.com[/:]([A-Za-z0-9-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?\/?(?:#([\w./-]{1,100}))?$/.exec(s);
  if (m) return { kind: "github", repo: m[1] + "/" + m[2], ref: m[3] || "" };
  if (/^https:\/\/\S+\.json(\?\S*)?$/.test(s)) return safeUrl(s) ? { kind: "url", url: s } : { error: "the marketplace address must be https:// and not a loopback, link-local or cloud-metadata host" };
  if (/^(https:\/\/|git@|ssh:\/\/)\S+/.test(s)) return { error: "Coder can add a marketplace from a GitHub repository or a marketplace.json URL; it runs on Cloudflare, which cannot run git for other Git hosts" };
  return { error: "give a Git URL (owner/repo or https://github.com/owner/repo) or a marketplace.json URL" };
}
const ghZip = (repo, ref) => "https://codeload.github.com/" + repo + "/zip/" + (ref ? encodeURIComponent(ref).replace(/%2F/g, "/") : "HEAD");
const ghRaw = (repo, ref, path) => "https://raw.githubusercontent.com/" + repo + "/" + (ref || "HEAD") + "/" + path;

/**
 * WHAT A MARKETPLACE ENTRY SAYS IT HOLDS (its commands, agents, skills, hooks, mcpServers and lspServers, as paths or objects):
 * { commands: [names], ... }, for the "Will install" line before the plugin is downloaded. Names only, at most 30 a kind.
 */
export function declaredOf(entry) {
  const out = {};
  const base = (x) => clip(String(x).replace(/\/+$/, "").split("/").pop().replace(/\.(md|json)$/i, ""), 64);
  for (const k of ["commands", "agents", "skills", "hooks", "mcpServers", "lspServers"]) {
    const v = entry && entry[k];
    let names = [];
    if (typeof v === "string" && v.trim()) names = [base(v)];
    else if (Array.isArray(v)) names = v.filter((x) => typeof x === "string" && x.trim()).map(base);
    else if (v && typeof v === "object") names = k === "hooks" ? Object.keys(v.hooks && typeof v.hooks === "object" ? v.hooks : v) : Object.keys(v);
    names = names.filter(Boolean).slice(0, 30);
    if (names.length) out[k] = names;
  }
  return out;
}
/**
 * THE ENTRY'S OWN LANGUAGE SERVERS (2026-12-09): a `"strict": false` entry (the official *-lsp plugins) carries its servers'
 * configs in the entry itself, not in the plugin's files, so they are kept with the entry (an inline map, or an array holding
 * maps and paths), to go with the install. At most 20,000 characters of JSON. -> { lspServers } or {}.
 */
export function entryLspOf(p) {
  const v = p && p.lspServers;
  const okMap = (x) => x && typeof x === "object" && !Array.isArray(x);
  if (!(okMap(v) || (Array.isArray(v) && v.some(okMap)))) return {};
  let t; try { t = JSON.stringify(v); } catch { return {}; }
  return t.length <= 20_000 ? { lspServers: JSON.parse(t) } : {};
}
/** The most plugins one marketplace.json lists that Coder reads (our own lists 316). */
export const MARKETPLACE_PLUGINS_MAX = 1000;
const partsIn = (p) => { const e = entryPartsOf(p); return e.error ? { partsError: e.error } : Object.keys(e).length ? { parts: e } : {}; };
/** A marketplace.json read and checked: { name, owner, plugins: [{ name, description, category, source }] } or { error }. */
export function readMarketplace(text) {
  let j; try { j = JSON.parse(noBom(text)); } catch { return { error: "marketplace.json is not valid JSON" }; }
  if (!j || typeof j !== "object") return { error: "marketplace.json is not an object" };
  const name = String(j.name || "").trim();
  if (!NAME_RE.test(name)) return { error: "marketplace.json needs a name (letters, digits, -, _ and ., at most 64)" };
  if (!Array.isArray(j.plugins)) return { error: "marketplace.json needs a plugins list" };
  // (WHAT IS LEFT OUT IS SAID, 2026-12-22: an entry with no valid name or no source, one whose name the list already has (the
  // first is kept), and those past the most Coder reads. Before, they were missing from the list without a word.)
  const seen = new Set(), leftOut = [];
  const good = [];
  for (const [i, p] of j.plugins.entries()) {
    const n = String((p && p.name) || ""), at = n ? clip(n, 64) : "entry " + (i + 1);
    if (!p || typeof p !== "object" || !NAME_RE.test(n)) leftOut.push(at + ": its name is not valid");
    else if (!(typeof p.source === "string" || (p.source && typeof p.source === "object" && !Array.isArray(p.source)))) leftOut.push(at + ": it has no source");
    else if (seen.has(n.toLowerCase())) leftOut.push(at + ": the list has that name twice, the first is used");
    else if (good.length >= MARKETPLACE_PLUGINS_MAX) leftOut.push(at + ": past the " + MARKETPLACE_PLUGINS_MAX + " plugins Coder reads from one list");
    else { seen.add(n.toLowerCase()); good.push(p); }
  }
  const plugins = good.map((p) => ({ name: String(p.name).toLowerCase(), description: clip(p.description, 300), category: clip(p.category, 40), source: typeof p.source === "string" ? clip(p.source, 300) : JSON.parse(JSON.stringify(p.source)), ...(typeof p.version === "string" && p.version.trim() ? { version: clip(p.version.trim(), 64) } : {}), ...(typeof p.defaultEnabled === "boolean" ? { defaultEnabled: p.defaultEnabled } : {}), ...(typeof p.homepage === "string" && /^https?:\/\//.test(p.homepage) ? { homepage: clip(p.homepage, 300) } : {}),
    ...(typeof p.repository === "string" && /^https:\/\//.test(p.repository) ? { repository: clip(p.repository, 300) } : {}), ...(typeof p.displayName === "string" && p.displayName.trim() ? { displayName: clip(p.displayName.trim(), 80) } : {}),
    ...(typeof p.lastUpdated === "string" && !Number.isNaN(Date.parse(p.lastUpdated)) ? { lastUpdated: clip(p.lastUpdated, 40) } : {}), ...(Object.keys(declaredOf(p)).length ? { declared: declaredOf(p) } : {}), ...entryLspOf(p), ...partsIn(p) }));
  return { name: name.toLowerCase(), owner: clip(j.owner && j.owner.name, 100), plugins, ...(leftOut.length ? { leftOut: { count: leftOut.length, first: leftOut.slice(0, 5) } } : {}) };
}

/** ANTHROPIC'S MARKETPLACE NAMES (plugins/security.md "Identify Anthropic's marketplaces by name"). */
export const OFFICIAL_NAMES = Object.freeze(["claude-plugins-official", "claude-code-marketplace", "claude-code-plugins", "anthropic-marketplace", "anthropic-plugins", "agent-skills", "anthropic-agent-skills", "life-sciences", "knowledge-work-plugins", "claude-for-legal", "claude-for-financial-services", "financial-services-plugins", "first-party-plugins", "claude-tag-plugins"]);
export const COMMUNITY_NAMES = Object.freeze(["claude-community", "claude-plugins-community", "healthcare"]);
export const tierOf = (name) => (OFFICIAL_NAMES.includes(String(name)) ? "official" : COMMUNITY_NAMES.includes(String(name)) ? "community" : "third-party");
/**
 * AUTO-UPDATE'S DEFAULT (plugins/loading.md "Which marketplaces and plugins auto-update"): on for Anthropic's official
 * marketplaces, off for knowledge-work-plugins and first-party-plugins, and off for every other marketplace.
 */
export const autoUpdateDefault = (name) => tierOf(name) === "official" && name !== "knowledge-work-plugins" && name !== "first-party-plugins";
/** Claude Code's trust warning, word for word (plugins/security.md "Trust warning before you install"). */
export const TRUST_WARNING = "Plugins can run code on your computer, with access to your files and shell. Make sure you trust a plugin before installing, updating, or using it. Coder does not control what MCP servers, files, or other software are included in plugins and cannot verify that they will work as intended or that they won't change. See each plugin's homepage for more information.";
/** A marketplace's source as the owner typed it, for a refresh. */
export const sourceText = (src) => (src && src.kind === "github" ? src.repo + (src.ref ? "#" + src.ref : "") : src && src.url ? src.url : "");

/** Adds (or refreshes) a marketplace. → { ok, marketplace } or { error }. */
export async function fetchMarketplace(raw, { fetchFn = fetch } = {}) {
  const src = parseSource(raw);
  if (src.error) return src;
  const url = src.kind === "github" ? ghRaw(src.repo, src.ref, ".claude-plugin/marketplace.json") : src.url;
  const limits = { maxBytes: MARKETPLACE_JSON_MAX, timeoutMs: MARKETPLACE_JSON_MS, maxRedirects: ARCHIVE_REDIRECTS, what: "marketplace.json", fetchFn };
  // (marketplace.json: 5 MiB and 10 seconds; redirects only to https:// addresses that aren't loopback, link-local or metadata.)
  let got = await fetchLimited(url, limits);
  // (A repository that keeps its list in Coder's own folder, .coder-plugin/. 2026-12-22.)
  if (got.error && src.kind === "github" && /\(404\)/.test(got.error)) {
    const own = await fetchLimited(ghRaw(src.repo, src.ref, ".coder-plugin/marketplace.json"), limits);
    if (!own.error) got = own;
    else if (/\(404\)/.test(own.error)) return { error: "No marketplace was found at " + sourceText(src) + ": there is no public repository of that name" + (src.ref ? " with that branch or tag" : "") + ", or it has no .claude-plugin/marketplace.json" };
  }
  if (got.error) return got;
  const mk = readMarketplace(new TextDecoder().decode(got.bytes));
  if (mk.error) return mk;
  // (Claude Code's untrusted-source check, plugins/security.md: an official or community name from outside
  // github.com/anthropics/ is refused, "Marketplace is registered from an untrusted source".)
  if (tierOf(mk.name) !== "third-party" && !(src.kind === "github" && /^anthropics\//i.test(src.repo))) return { error: "Marketplace is registered from an untrusted source: the name " + mk.name + " is reserved for official marketplaces, which come only from their official GitHub organisation" };
  // (The names kept for plugins that come from no marketplace, other spellings of the official names and names that read like
  // one: the same rules as on this computer, plugin-rules.mjs. Before 2026-12-22 the account took them.)
  if (tierOf(mk.name) === "third-party" && marketplaceNameError(mk.name, src.kind === "github" ? { source: "github", repo: src.repo } : { source: "url", url: src.url })) return { error: "The marketplace name " + mk.name + " is reserved, or reads like an official one. Its owner has to give it another name" };
  return { ok: true, marketplace: { ...mk, source: src } };
}

/**
 * A PLUGIN'S GIT REPOSITORY ON GITHUB (plugins/marketplace-reference.md "Plugin sources", 2026-12-15): a `url` or `git-subdir`
 * source names a git URL (`https://`, `http://`, `git@`, `ssh://`; `git-subdir` also takes `owner/repo`). Coder runs on
 * Cloudflare and has no git, so a repository on github.com is fetched as GitHub's archive at the pinned commit (the same files
 * a clone gives); any other host is refused by name. → { repo } or { error }.
 */
export function ghRepoOf(url, { shorthand = false } = {}) {
  const u = String(url || "").trim();
  if (shorthand && /^[\w-]{1,39}\/[\w.-]{1,100}$/.test(u)) return { repo: u.replace(/\.git$/, "") };
  // (The same address check as the desktop app's git runs, container/plugin-git-safety.mjs, 2026-12-19: ext::, fd::, a leading
  // "-", blanks and control characters, a backslash or bracket in the server part and the other forms are refused by name.)
  const bad = gitUrlError(u);
  if (bad && !/could not be read as a URL/.test(bad)) return { error: "its git URL (" + clip(u, 80) + ") can't be used: " + bad };
  const m = /^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/git@|git@)github\.com[/:]([\w-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?\/?$/i.exec(u);
  if (m) return { repo: m[1] + "/" + m[2] };
  const host = (/^(?:[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?|[^@/:]+@)([^/:]+)/i.exec(u) || [])[1] || "";
  if (!host || /^file:/i.test(u) || /^github\.com$/i.test(host)) return { error: "its git URL (" + clip(u, 80) + ") is not a full git URL Coder can download: give https://github.com/owner/repo" + (shorthand ? " or owner/repo" : "") };
  return { error: "its git repository is on " + clip(host, 80) + ", and Coder can download plugins only from github.com (it has no git to clone from other hosts)" };
}
const SHA_RE = /^[0-9a-f]{40}$/;
/** The folder inside a repository a `path` names, or null when it leaves the repository. */
const subPath = (p) => { const r = String(p || "").replace(/^\.?\/+|\/+$/g, ""); return r.split("/").some((x) => x === "..") || r.includes("\\") ? null : r; };

/**
 * The download that holds one marketplace entry's plugin: { url, root?, top?, sha?, sha256? } or { error }. A relative path
 * (in a GitHub-hosted marketplace), `github`, `url` and `git-subdir` on github.com come as GitHub's archive at `sha` when the
 * entry pins one (Claude Code checks out `sha` when both `ref` and `sha` are set), else at `ref`, else the default branch;
 * `archive` comes from its own URL with its `sha256` pin.
 */
export function entryDownload(mk, entry) {
  const s = entry.source;
  if (typeof s === "string") {
    if (mk.source.kind !== "github") return { error: "its marketplace entry path does not stay inside the marketplace directory (a marketplace added by URL can't use a relative path)" };
    const rel = s.replace(/^\.\//, "").replace(/\/+$/, "");
    if (rel.split("/").some((x) => x === "..")) return { error: "its marketplace entry path does not stay inside the marketplace directory" };
    return { url: ghZip(mk.source.repo, mk.source.ref), root: rel, top: true };
  }
  if (s.source === "github" || s.source === "url" || s.source === "git-subdir") {
    const gh = s.source === "github" ? (/^[\w-]{1,39}\/[\w.-]{1,100}$/.test(String(s.repo || "")) ? { repo: String(s.repo) } : { error: "its github source needs repo as owner/repo" }) : ghRepoOf(s.url, { shorthand: s.source === "git-subdir" });
    if (gh.error) return gh;
    if (s.sha !== undefined && !SHA_RE.test(String(s.sha))) return { error: "sha must be a full 40-character lowercase commit SHA" };
    const root = subPath(s.path);
    if (root === null) return { error: "its path does not stay inside the repository" };
    if (s.source === "git-subdir" && !root) return { error: "its git-subdir source needs a path" };
    const sha = s.sha ? String(s.sha) : "";
    return { url: ghZip(gh.repo, sha || String(s.ref || "")), root, top: true, ...(sha ? { sha } : {}) };
  }
  if (s.source === "archive" && typeof s.url === "string") return { url: s.url, ...(typeof s.sha256 === "string" ? { sha256: s.sha256.toLowerCase() } : {}) };
  if (s.source === "command") return { error: "its source (command) runs a command on your computer, which Coder doesn't do for a plugin installed to your account" };
  return { error: "its source (" + clip(s.source, 20) + ") is not one Coder can download: a relative path, github, url, git-subdir or archive" };
}

/**
 * Installs one entry: → { ok, plugin, bytes, base, version } (the plugin to keep, the zip it came in and the plugin's folder in
 * it, and the version Claude Code would compute) or { error }.
 */
export async function downloadPlugin(mk, entry, { fetchFn = fetch } = {}) {
  if (entry.partsError) return { error: "Plugin " + entry.name + ": " + entry.partsError };
  const d = entryDownload(mk, entry);
  if (d.error) return { error: "Plugin " + entry.name + ": " + d.error };
  const limits = { maxBytes: ARCHIVE_MAX, timeoutMs: ARCHIVE_MS, maxRedirects: ARCHIVE_REDIRECTS, what: "the plugin's archive", fetchFn, ...(d.top ? { hosts: ["github.com", "codeload.github.com"] } : {}) };
  let got = await fetchLimited(d.url, limits);
  // (A repository that moved: github.com leads from its old address to the new one, and only on to GitHub's own hosts. 2026-12-27.)
  if (got.status === 404 && d.sha) { const m = /^https:\/\/codeload\.github\.com\/([^/]+\/[^/]+)\/zip\//.exec(d.url), again = m && await fetchLimited("https://github.com/" + m[1] + "/archive/" + d.sha + ".zip", limits); if (again && !again.error) got = again; }
  if (got.error) return { error: "Plugin " + entry.name + ": " + got.error };
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", got.bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  if (d.sha256 && digest !== d.sha256) return { error: "Plugin " + entry.name + ": Plugin archive integrity check failed (the archive does not match its sha256)" };
  let root;
  if (d.top) {
    const entries = zipEntries(got.bytes);
    if (entries.error) return { error: "Plugin " + entry.name + ": " + entries.error };
    const top = (entries[0] && entries[0].name.split("/")[0]) || "";
    const commit = zipCommit(got.bytes);
    if (d.sha && commit && commit !== d.sha) return { error: "Plugin " + entry.name + ": The checked-out commit " + commit + " is not the pinned " + d.sha };
    root = top + "/" + (d.root ? d.root + "/" : "");
  }
  const r = await pluginFromZip(got.bytes, { ...(root !== undefined ? { root } : {}), name: entry.name, parts: entry.parts });
  if (r.error) return { error: "Plugin " + entry.name + ": " + r.error };

  const version = computeVersion({ manifestVersion: r.plugin.manifestVersion, entryVersion: entry.version, commit: d.top ? zipCommit(got.bytes) : "", sha256: d.top ? "" : digest });
  const defaultEnabled = typeof entry.defaultEnabled === "boolean" ? entry.defaultEnabled : r.plugin.defaultEnabled !== false;
  return { ok: true, bytes: got.bytes, base: r.base, version, commit: d.top ? zipCommit(got.bytes) || d.sha || "" : "", plugin: { ...r.plugin, name: entry.name, description: r.plugin.description.startsWith("Plugin ") && entry.description ? entry.description : r.plugin.description, marketplace: mk.name, version, defaultEnabled, ...(entry.homepage && !r.plugin.homepage ? { homepage: entry.homepage } : {}) } };
}
