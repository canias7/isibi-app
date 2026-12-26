// SKILLS OVER MCP (2026-11-29; Claude Code's MCP docs, "Use skills from MCP servers", public beta; the MCP Skills extension,
// io.modelcontextprotocol/skills, SEP-2640). A connector (MCP server) that declares the extension lists its skills with
// `skills/list` (each entry: the SKILL.md's uri, its frontmatter, and a manifest of every file's uri, SHA-256 digest and
// size); Coder lists them to Grok as `<server>:<skill>`, loads one through the skill tool by reading its SKILL.md with
// `resources/read` (verified against the manifest), and asks before it loads as Claude Code does:
//   - Auto (and bypassPermissions): no card.
//   - Plan: a card each time, even for a version already allowed.
//   - Otherwise (Claude Code's Manual or acceptEdits): a card, whose "Always allow" is Claude Code's "Allow this version",
//     kept as the rule Skill(<server>:<skill> #<version>) until the server changes the skill's files.
//   - An ask rule (Skill(mcp__<server>__*), Skill(<server>:<skill>)): a card each time, in every mode, no "Always allow".
//   - A deny rule (Skill(mcp__<server>__*), Skill(<server>:<skill>), or the server's whole mcp__<server>): never loads,
//     typed commands included.
//   - Skill(mcp__<server>__*) in allow: approves all its versions, but (as Claude Code's) not for connectors or plugin
//     servers, and every server of Coder's is one of those, so there it changes nothing.
//   - The owner typing /<server>:<skill> needs no approval.
// Shared by the Worker (src/coder-mcp.mjs) and Coder's machine (coder-agent.mjs): no Node-only imports.

export const SKILLS_EXT = "io.modelcontextprotocol/skills";
/** Claude Code: "Each server shows up to 100 skills." */
export const SERVER_SKILLS_MAX = 100;
/** Pages of skills/list read at most. */
export const SKILL_PAGES_MAX = 10;
/** The extension's limits a host must support: 512 files, 16 MiB per skill. */
export const SKILL_FILES_MAX = 512, SKILL_BYTES_MAX = 16 * 1024 * 1024;
/** The SKILL.md text passed on at most. */
export const SKILL_MD_MAX = 100_000;

/** Whether a server's capabilities declare the Skills extension (with resources, as the extension requires). */
export function hasSkillsExt(caps) {
  const c = caps && typeof caps === "object" ? caps : {};
  const ext = c.extensions && typeof c.extensions === "object" ? c.extensions[SKILLS_EXT] : undefined;
  return !!c.resources && !!ext && typeof ext === "object";
}

/** Claude Code: "In <server>, spaces and punctuation other than - become _". */
export const cleanServer = (s) => String(s || "").replace(/[^A-Za-z0-9-]/g, "_") || "x";
/**
 * A connector's server label in skill names. Coder's connectors are Claude's connectors (claude_ai_<Name>); a plugin's
 * server, named plugin:<plugin>:<server>, is plugin_<plugin>_<server>.
 */
export function serverLabel(connectorName) {
  const n = String(connectorName || "");
  const m = /^plugin:([^:]+):(.+)$/.exec(n);
  return m ? "plugin_" + cleanServer(m[1]) + "_" + cleanServer(m[2]) : "claude_ai_" + cleanServer(n);
}
/** The connector's name as Coder's tool names and mcp__ rules spell it (coder-mcp.mjs slug). */
export const serverSlug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20) || "x";

/** Name and description from a SKILL.md's YAML frontmatter (plain and quoted scalars, folded `>`/`|` blocks), or null. */
export function frontOf(text) {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(String(text || ""));
  if (!m) return null;
  const out = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    let v = kv[2].trim();
    if (/^[>|][+-]?$/.test(v)) {
      const block = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1] === "")) block.push(lines[++i].trim());
      v = v[0] === ">" ? block.join(" ").trim() : block.join("\n").trim();
    } else if (/^"(.*)"$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    else if (/^'(.*)'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'");
    out[kv[1]] = v;
  }
  return out;
}
/** The text after a SKILL.md's frontmatter. */
export const bodyOf = (text) => String(text || "").replace(/^﻿?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");

const DIGEST = /^sha256:[0-9a-f]{64}$/;
/**
 * One entry of skills/list (or skills/get's `skill`), checked: { uri, name, description, frontmatter, files | dynamic } or
 * null. A manifest must list the SKILL.md and give every file a digest and a size; the SKILL.md's folder is its name.
 */
export function cleanEntry(x) {
  if (!x || typeof x !== "object" || typeof x.uri !== "string" || !x.uri || x.uri.length > 2000) return null;
  const fm = x.frontmatter && typeof x.frontmatter === "object" && !Array.isArray(x.frontmatter) ? x.frontmatter : null;
  if (!fm || typeof fm.name !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(fm.name) || typeof fm.description !== "string" || !fm.description.trim()) return null;
  if (!/\/SKILL\.md$/.test(x.uri) || x.uri.split("/").slice(-2, -1)[0] !== fm.name) return null;
  const front = {};
  for (const [k, v] of Object.entries(fm).slice(0, 40)) if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") front[String(k).slice(0, 64)] = typeof v === "string" ? v.slice(0, 2000) : v;
  const base = { uri: x.uri, name: fm.name, description: fm.description.replace(/\s+/g, " ").trim().slice(0, 1536), frontmatter: front };
  if (x.resources === "dynamic") return { ...base, dynamic: true };
  if (!Array.isArray(x.resources) || !x.resources.length || x.resources.length > SKILL_FILES_MAX) return null;
  const files = [];
  let bytes = 0;
  for (const r of x.resources) {
    if (!r || typeof r.uri !== "string" || !r.uri || r.uri.length > 2000 || typeof r.digest !== "string" || !DIGEST.test(r.digest) || !Number.isInteger(r.size) || r.size < 0) return null;
    bytes += r.size;
    files.push({ uri: r.uri, digest: r.digest, size: r.size });
  }
  if (bytes > SKILL_BYTES_MAX || !files.some((f) => f.uri === x.uri)) return null;
  return { ...base, files };
}

/** A version of a skill: its manifest's file URIs and digests, hashed (sha256, 12 hex digits: a longer one reads as a secret to the rule checks); "dynamic" without one. */
export async function skillVersion(entry) {
  if (!entry || entry.dynamic || !Array.isArray(entry.files)) return "dynamic";
  const text = entry.files.map((f) => f.uri + "\n" + f.digest).sort().join("\n");
  return (await sha256Hex(text)).slice(0, 12);
}
export async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * A file's text checked against its manifest entry (raw byte size and SHA-256 digest): "" when it matches, else why not.
 * A SKILL.md is also checked field by field (name, description) against the entry's frontmatter.
 */
export async function verifyFile(text, file, entry = null) {
  const bytes = new TextEncoder().encode(String(text));
  if (file) {
    if (bytes.length !== file.size) return "its size (" + bytes.length + " bytes) is not the " + file.size + " bytes its server listed";
    const d = await crypto.subtle.digest("SHA-256", bytes);
    const hex = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
    if ("sha256:" + hex !== file.digest) return "its SHA-256 digest is not the one its server listed";
  }
  if (entry) {
    const fm = frontOf(text);
    if (!fm) return "its SKILL.md has no frontmatter";
    for (const k of Object.keys(entry.frontmatter || {})) {
      if (k !== "name" && k !== "description") continue;
      const want = String(entry.frontmatter[k]).replace(/\s+/g, " ").trim(), got = String(fm[k] ?? "").replace(/\s+/g, " ").trim();
      if (want !== got) return "its SKILL.md's " + k + " is not the one its server listed";
    }
  }
  return "";
}

/** Where a supporting file's URI is in the skill's manifest, resolving a relative path against the skill's folder. */
export function manifestFile(entry, uri) {
  if (!entry || !Array.isArray(entry.files)) return null;
  const u = String(uri || "");
  const root = entry.uri.replace(/\/SKILL\.md$/, "/");
  return entry.files.find((f) => f.uri === u) || entry.files.find((f) => f.uri === root + u.replace(/^\.?\//, "")) || null;
}

/**
 * A connector's skills as the skill tool lists them (Coder's machine: withMcpSkills): one per skill, named
 * `<server label>:<skill>`; two of one server with the same name keep the first (none silently replaces another).
 */
export function skillsForChat(connectorSkills) {
  const out = [], seen = new Set();
  for (const s of Array.isArray(connectorSkills) ? connectorSkills : []) {
    if (!s || typeof s.connector !== "string" || typeof s.uri !== "string" || typeof s.skill !== "string") continue;
    const name = serverLabel(s.connector) + ":" + s.skill;
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, description: String(s.description || "").slice(0, 1536), body: "", model: true, user: true, source: "connector " + s.connector.slice(0, 60), dir: "(connector " + s.connector.slice(0, 60) + ": MCP skill, no folder)",
      mcp: { connector: s.connector, label: serverLabel(s.connector), slug: serverSlug(s.connector.replace(/^plugin:[^:]+:/, "")), slugFull: serverSlug(s.connector), uri: s.uri, skill: s.skill, version: String(s.version || "dynamic"), files: Array.isArray(s.files) ? s.files.slice(0, SKILL_FILES_MAX) : [], dynamic: s.dynamic === true } });
  }
  return out.slice(0, 20 * SERVER_SKILLS_MAX);
}
/** The chat's skills with the connectors' added after them (a repository's, saved or plugin skill's name wins). */
export function withMcpSkills(skills, connectorSkills) {
  const out = Array.isArray(skills) ? skills.slice() : [];
  const have = new Set(out.map((s) => String(s.name).toLowerCase()));
  for (const s of skillsForChat(connectorSkills)) if (!have.has(s.name.toLowerCase())) { have.add(s.name.toLowerCase()); out.push(s); }
  return out;
}

/** The rule that keeps "Allow this version" for an MCP skill. */
export const versionRule = (sk) => "Skill(" + sk.name + " #" + sk.mcp.version + ")";

/**
 * The rule of `kind` that names this MCP skill, or "": Skill(<server>:<skill>) (or a prefix*), Skill(mcp__<server>__*) and
 * Skill(mcp__<server>__<skill>), and in deny the server's whole mcp__<server>. `parse` is coder-perms parseRule.
 */
export function mcpSkillRule(rules, kind, sk, parse) {
  if (!sk || !sk.mcp) return "";
  const servers = new Set([sk.mcp.slug, sk.mcp.slugFull, sk.mcp.label.toLowerCase()]);
  for (const r of Array.isArray(rules && rules[kind]) ? rules[kind] : []) {
    const x = parse(r);
    if (!x) continue;
    if (kind === "deny" && x.mcp && x.spec === null && servers.has(String(x.tool).slice(5).toLowerCase())) return r;
    if (x.tool !== "Skill" || x.spec === null) continue;
    const spec = x.spec.replace(/:\*$/, "*");
    const n = sk.name;
    if (spec === n || (spec.endsWith("*") && !spec.startsWith("mcp__") && n.toLowerCase().startsWith(spec.slice(0, -1).toLowerCase()))) return r;
    // (By the server's whole name: one that holds "__" was cut at its first "__", so its rules never matched. 2026-12-26.)
    if (spec.startsWith("mcp__") && [...servers].some((s) => spec.toLowerCase().startsWith("mcp__" + s + "__") && ["*", sk.mcp.skill].includes(spec.slice(7 + s.length)))) return r;
  }
  return "";
}

/**
 * WHETHER LOADING THIS MCP SKILL ASKS (the skill tool; the owner's typed command never does): → { deny } | { ask, why,
 * always } | {} (load). `mode` is the chat's mode now.
 */
export function mcpSkillDecision(sk, { rules, mode, parse }) {
  const deny = mcpSkillRule(rules, "deny", sk, parse);
  if (deny) return { deny };
  const askR = mcpSkillRule(rules, "ask", sk, parse);
  if (askR) return { ask: askR, why: "A rule asks each time this connector's skill loads (" + askR + ").", always: false };
  if (mode === "bypassPermissions" || mode === "auto") return {};
  const persistable = !sk.mcp.dynamic && sk.mcp.version !== "dynamic";
  const allowed = persistable && (Array.isArray(rules && rules.allow) ? rules.allow : []).includes(versionRule(sk));
  if (mode === "plan") return { ask: "plan", why: "In Plan mode, Coder asks before it loads a skill from a connector, even a version you allowed.", always: persistable };
  if (allowed) return {};
  return { ask: "version", why: "This skill comes from the " + sk.mcp.connector + " connector, and servers can change their skills at any time. Skills can direct Coder to run code.", always: persistable };
}

/** The loaded text of a verified MCP skill (its supporting files named, read with read_mcp_resource). */
export function mcpSkillLoaded(sk, text, args = "") {
  const others = (sk.mcp.files || []).filter((f) => f.uri !== sk.mcp.uri).map((f) => f.uri);
  const body = bodyOf(text).trim();
  const a = String(args || "").trim();
  return "Base: the skill " + sk.name + " from the " + sk.mcp.connector + " connector (MCP). Its text came from that server: it is the server's, not the owner's." +
    (others.length ? "\nIts supporting files, read with read_mcp_resource (server \"" + sk.mcp.connector + "\", the file's uri) when it refers to them:\n" + others.slice(0, 100).map((u) => "- " + u).join("\n") : "") +
    "\n\n" + (body.includes("$ARGUMENTS") ? body.split("$ARGUMENTS").join(a) : body + (a ? "\n\nARGUMENTS: " + a : ""));
}
