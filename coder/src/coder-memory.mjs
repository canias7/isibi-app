// THE OWNER'S PERSONAL INSTRUCTIONS AND THE /memory SCREEN (2026-12-01; Claude Code's memory docs,
// https://code.claude.com/docs/en/memory).
//
// - Personal instructions for all repositories, Claude Code's `~/.claude/CLAUDE.md` ("User instructions … Personal
//   preferences for all projects … Only you (all projects)"): one file per account, kept here and sent with each message;
//   the machine loads it before the repository's own files ("The table below lists them in load order, from broadest scope
//   to most specific, so a project instruction appears in context after a user instruction").
// - /memory ("The `/memory` command lists your CLAUDE.md, CLAUDE.local.md, and other memory file locations across user and
//   project scopes … The command also lets you toggle auto memory on or off and provides an option to open the auto memory
//   folder. Select any file to open it in your editor"): this route reads and saves the personal file and a repository's
//   auto memory (its MEMORY.md index and topic files); the toggle is the account's autoMemoryEnabled setting (/settings).
import { cleanMemoryFiles, memorySlug, memoryTopicName, MEMORY_INDEX, MEMORY_FILE_MAX, utf8Cut, utf8Size, MEMORY_TYPES, memoryFields, memoryText, memoryFileName, memoryIndexLine, indexWithLine, indexFits, stampModified } from "../container/memory-files.mjs";

// - Personal rules for all repositories (2026-12-01), Claude Code's `~/.claude/rules/` ("Personal rules in `~/.claude/rules/`
//   apply to every project on your machine"): kept per account as one set of named .md files (the same names and caps as auto
//   memory's topic files: at most 50, 40,000 characters each, 500,000 in all), sent with the personal file; the machine loads
//   them before the repository's rules ("Claude Code loads user-level rules before project rules").

/** Where the personal instructions are kept: one file per account. */
export const personalKey = (uid) => ["coder", uid, "instructions", "CODER.md"].join("/");
/** The Memory page's limits (owner, 2026-12-01), the same on the page and here: every text box 40,000 characters (personal
 *  instructions too), a rule's or memory's name 60, a rule's "Applies to" 500 in all, a memory's description 200, 50 rules. */
export const PERSONAL_MAX = MEMORY_FILE_MAX;
export const NAME_MAX = 60, APPLIES_MAX = 500, DESC_MAX = 200, RULES_MAX = 50, TREE_MAX = 5000;
/** A rule's `paths:` from its front matter (one pattern, a [list], comma-separated, or "- " lines), as the machine reads them. */
export function rulePathsOf(t) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(String(t || ""));
  if (!m) return [];
  const out = [], lines = m[1].split(/\r?\n/);
  const add = (x) => { const v = String(x).trim().replace(/^["']|["']$/g, "").trim(); if (v) out.push(v); };
  for (let i = 0; i < lines.length; i++) {
    const kv = /^paths\s*:\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const rest = kv[1].trim();
    if (rest) rest.replace(/^\[|\]$/g, "").split(/,(?![^{]*\})/).forEach(add);
    else for (let j = i + 1; j < lines.length && /^\s*-\s+/.test(lines[j]); j++) add(lines[j].replace(/^\s*-\s+/, ""));
  }
  return out;
}
/** The text after a rule's front matter. */
export const ruleBodyOf = (t) => { const s = String(t || ""); const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(s); return m ? s.slice(m[0].length).replace(/^\r?\n/, "") : s; };
/** A repository's files and folders for the rule file picker: paths only, at most TREE_MAX. */
export function treePaths(tree) {
  const out = [];
  for (const e of Array.isArray(tree) ? tree : []) {
    if (out.length >= TREE_MAX) break;
    if (e && typeof e.path === "string" && (e.type === "blob" || e.type === "tree")) out.push({ path: e.path, dir: e.type === "tree" });
  }
  return out;
}
/** Where the personal rules are kept: `{ "name.md": text }`, one set per account. */
export const personalRulesKey = (uid) => ["coder", uid, "instructions", "rules.json"].join("/");
// (MEMORY.md's 25KB, in bytes of UTF-8 as the docs measure it: utf8Size and utf8Cut. 2026-12-01.)
const MEMORY_INDEX_MAX = 25000;
const memKey = (uid, repo) => ["coder", uid, "memory", memorySlug(repo) + ".md"].join("/");
const memFilesKey = (uid, repo) => memKey(uid, repo).replace(/\.md$/, ".files.json");
const getText = async (bucket, key) => { const o = await bucket.get(key); return o ? await o.text() : ""; };
const getJson = async (bucket, key, d) => { try { const o = await bucket.get(key); return o ? JSON.parse(await o.text()) : d; } catch { return d; } };
const okRepo = (r) => typeof r === "string" && /^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(r);

/** The personal instructions as sent to the machine: the stored text, or "" (none over PERSONAL_MAX is ever stored). */
export async function readPersonal(bucket, uid) {
  try { return await getText(bucket, personalKey(uid)); } catch { return ""; }
}

/** The personal rules as sent to the machine: `{ name: text }` (cleanMemoryFiles: good names, within the caps). */
export async function readPersonalRules(bucket, uid) {
  try { return cleanMemoryFiles(await getJson(bucket, personalRulesKey(uid), {})); } catch { return {}; }
}

/**
 * GET ?repo=owner/name → { ok, personal, personalRules, memory?, memoryFiles? }; POST { personal } saves the personal file ("" removes it);
 * POST { rule, text } saves one personal rule ("" removes it);
 * POST { repo, name, text } saves the repository's MEMORY.md (name "MEMORY.md") or one topic file ("" removes a topic file).
 */
/** GET /memory/tree?repo=owner/name → { ok, repo, paths: [{ path, dir }] } for a repository the user can see on GitHub. */
export async function memoryTreeRoute(ghFn, repo) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (!okRepo(repo) || repo.split("/").some((x) => x.startsWith("."))) return json({ error: "Which repository?" }, 400);
  const info = await ghFn("/repos/" + repo);
  if (!info || !info.ok || !info.data || typeof info.data !== "object") return json({ error: "That repository isn't one you can open." }, 404);
  const ref = String(info.data.default_branch || "main");
  const tree = await ghFn("/repos/" + repo + "/git/trees/" + encodeURIComponent(ref) + "?recursive=1");
  if (!tree || !tree.ok || !tree.data) return json({ error: "GitHub didn't list the repository's files. Try again." }, 502);
  const paths = treePaths(tree.data.tree);
  return json({ ok: true, repo, paths, cut: paths.length >= TREE_MAX || tree.data.truncated === true });
}

/**
 * GET /memory/repofile?repo=owner/name → { ok, repo, branch, file }: the instructions file Coder uses in that repository
 * (CODER.md, else AGENTS.md, else ""), on its default branch, for the read-only line on the Auto memory tab.
 */
export async function repoFileRoute(ghFn, repo) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (!okRepo(repo) || repo.split("/").some((x) => x.startsWith("."))) return json({ error: "Which repository?" }, 400);
  const info = await ghFn("/repos/" + repo);
  if (!info || !info.ok || !info.data || typeof info.data !== "object") return json({ error: "That repository isn't one you can open." }, 404);
  const branch = String(info.data.default_branch || "main");
  let file = "";
  for (const f of ["CODER.md", "AGENTS.md"]) { const r = await ghFn("/repos/" + repo + "/contents/" + f + "?ref=" + encodeURIComponent(branch)); if (r && r.ok && r.data && r.data.type === "file") { file = f; break; } }
  return json({ ok: true, repo, branch, file });
}

export async function memoryRoute(request, bucket, uid, url) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (request.method === "GET") {
    const repo = url.searchParams.get("repo") || "";
    const out = { ok: true, personal: await readPersonal(bucket, uid), personalRules: await readPersonalRules(bucket, uid) };
    // (How many memories each listed repository has, for the Auto memory tab's repository menu: ?counts=a/b,c/d, at most 100.)
    const counts = (url.searchParams.get("counts") || "").split(",").filter(okRepo).slice(0, 100);
    if (counts.length) { out.counts = {}; await Promise.all(counts.map(async (r) => { out.counts[r] = Object.keys(cleanMemoryFiles(await getJson(bucket, memFilesKey(uid, r), {}))).length; })); }
    if (okRepo(repo)) { out.memory = utf8Cut(await getText(bucket, memKey(uid, repo)), MEMORY_INDEX_MAX); out.memoryFiles = cleanMemoryFiles(await getJson(bucket, memFilesKey(uid, repo), {})); }
    return json(out);
  }
  if (request.method !== "POST") return json({ error: "Memory takes GET or POST" }, 405);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return json({ error: "Send JSON." }, 400);
  if ("personal" in b) {
    if (typeof b.personal !== "string") return json({ error: "The personal instructions are text." }, 400);
    if (b.personal.length > PERSONAL_MAX) return json({ error: "Personal instructions can be up to 40,000 characters. Make them shorter or move part into a rule." }, 400);
    if (b.personal.trim()) await bucket.put(personalKey(uid), b.personal, { httpMetadata: { contentType: "text/markdown" } });
    else await bucket.delete(personalKey(uid));
    return json({ ok: true, personal: b.personal.trim() ? b.personal : "" });
  }
  if ("rule" in b) {
    if (!memoryTopicName(b.rule)) return json({ error: "A rule's name is letters, digits, _ - . and ends in .md." }, 400);
    if (typeof b.text !== "string") return json({ error: "A rule is text." }, 400);
    if (b.rule.replace(/\.md$/, "").length > NAME_MAX) return json({ error: "A rule's name can be up to 60 characters." }, 400);
    if (ruleBodyOf(b.text).length > MEMORY_FILE_MAX) return json({ error: "A personal rule can be up to " + MEMORY_FILE_MAX.toLocaleString("en-US") + " characters." }, 400);
    if (rulePathsOf(b.text).join("").length > APPLIES_MAX) return json({ error: "A rule's \"Applies to\" can be up to 500 characters in all." }, 400);
    const rules = await readPersonalRules(bucket, uid);
    if (b.text.trim() !== "" && !(b.rule in rules) && Object.keys(rules).length >= RULES_MAX) return json({ error: "You can have up to 50 personal rules. Delete one first." }, 400);
    if (b.text.trim() === "") delete rules[b.rule]; else rules[b.rule] = b.text;
    const kept = cleanMemoryFiles(rules);
    if (b.text.trim() !== "" && kept[b.rule] !== b.text) return json({ error: "Your personal rules are full (at most 50 files, 500,000 characters in all)." }, 400);
    if (Object.keys(kept).length) await bucket.put(personalRulesKey(uid), JSON.stringify(kept), { httpMetadata: { contentType: "application/json" } });
    else await bucket.delete(personalRulesKey(uid));
    return json({ ok: true, personalRules: kept });
  }
  if (!okRepo(b.repo)) return json({ error: "Which repository's memory?" }, 400);
  const files = cleanMemoryFiles(await getJson(bucket, memFilesKey(uid, b.repo), {}));
  // A MEMORY FROM THE FORM (owner, 2026-12-01): { memory: { file?, name, description, type, text } }. A new one gets its file
  // name from its type and name (memoryFileName); its text is the front matter Coder writes itself, then the memory.
  if (b.memory && typeof b.memory === "object") {
    const f = b.memory;
    if (typeof f.name !== "string" || !f.name.trim()) return json({ error: "Give the memory a name." }, 400);
    if (f.name.length > NAME_MAX) return json({ error: "A memory's name can be up to 60 characters." }, 400);
    if (typeof f.description === "string" && f.description.length > DESC_MAX) return json({ error: "A memory's description can be up to 200 characters." }, 400);
    if (typeof f.text === "string" && f.text.length > MEMORY_FILE_MAX) return json({ error: "A memory can be up to 40,000 characters." }, 400);
    if (!MEMORY_TYPES.includes(f.type)) return json({ error: "Pick the memory's type: feedback, user, project or reference." }, 400);
    if (typeof f.text !== "string" || !f.text.trim()) return json({ error: "Write the memory itself." }, 400);
    if (f.file !== undefined && f.file !== "" && !(memoryTopicName(f.file) && f.file in files)) return json({ error: "That memory is no longer there. Open the list again." }, 400);
    const file = f.file || memoryFileName(f.type, f.name, files);
    b.name = file; b.text = memoryText({ name: f.name, description: typeof f.description === "string" ? f.description : "", type: f.type, text: f.text });
  }
  if (typeof b.name !== "string" || typeof b.text !== "string") return json({ error: "Send the file's name and text." }, 400);
  if (b.name === MEMORY_INDEX) {
    if (utf8Size(b.text) > MEMORY_INDEX_MAX) return json({ error: "MEMORY.md can be up to 25,000 bytes (25KB)." }, 400);
    await bucket.put(memKey(uid, b.repo), b.text, { httpMetadata: { contentType: "text/markdown" } });
    return json({ ok: true, memory: b.text, memoryFiles: files });
  }
  if (!memoryTopicName(b.name)) return json({ error: "A memory file's name is letters, digits, _ - . and ends in .md." }, 400);
  if (b.text.length > MEMORY_FILE_MAX) return json({ error: "A memory file can be up to " + MEMORY_FILE_MAX.toLocaleString("en-US") + " characters." }, 400);
  // (A raw save of a file with front matter is stamped too, as Coder's own writes are.)
  if (b.text !== "" && !(b.memory && typeof b.memory === "object")) b.text = stampModified(b.text);
  const had = files[b.name];
  if (b.text === "") delete files[b.name]; else files[b.name] = b.text;
  const kept = cleanMemoryFiles(files);
  if (b.text !== "" && kept[b.name] !== b.text) return json({ error: "The memory folder is full (at most 50 files, 500,000 characters in all)." }, 400);
  // THE INDEX KEPT IN STEP, HERE ON THE WORKER (2026-12-01): a new memory adds its line, a changed name or description
  // changes its line (found by its "(file.md)" link), a deleted one loses its line. Lines of other files stay as they are.
  const index0 = await getText(bucket, memKey(uid, b.repo));
  let index = index0;
  if (b.text === "") index = indexWithLine(index0, b.name, null);
  else {
    const now = memoryFields(b.text), old = had === undefined ? null : memoryFields(had);
    const name = now.name || b.name.replace(/\.md$/, "");
    const listed = index0.includes("](" + b.name + ")");
    if (old === null ? !(listed && !now.front) : now.name !== old.name || now.description !== old.description) index = indexWithLine(index0, b.name, memoryIndexLine(b.name, name, now.description));
  }
  if (index !== index0 && b.text !== "" && !indexFits(index)) return json({ error: "MEMORY.md is full (it loads its first 200 lines or 25KB). Remove a line or a memory first, then save again." }, 400);
  await bucket.put(memFilesKey(uid, b.repo), JSON.stringify(kept), { httpMetadata: { contentType: "application/json" } });
  if (index !== index0) await bucket.put(memKey(uid, b.repo), index, { httpMetadata: { contentType: "text/markdown" } });
  return json({ ok: true, file: b.name, memory: index, memoryFiles: kept });
}
