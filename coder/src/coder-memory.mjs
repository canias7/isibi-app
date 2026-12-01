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
/** At most 4 MiB, the size Claude Code loads a CLAUDE.md whole up to ("as long as the file is 4 MiB or smaller"). */
export const PERSONAL_MAX = 4 * 1024 * 1024;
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
export async function memoryRoute(request, bucket, uid, url) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (request.method === "GET") {
    const repo = url.searchParams.get("repo") || "";
    const out = { ok: true, personal: await readPersonal(bucket, uid), personalRules: await readPersonalRules(bucket, uid) };
    if (okRepo(repo)) { out.memory = utf8Cut(await getText(bucket, memKey(uid, repo)), MEMORY_INDEX_MAX); out.memoryFiles = cleanMemoryFiles(await getJson(bucket, memFilesKey(uid, repo), {})); }
    return json(out);
  }
  if (request.method !== "POST") return json({ error: "Memory takes GET or POST" }, 405);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return json({ error: "Send JSON." }, 400);
  if ("personal" in b) {
    if (typeof b.personal !== "string") return json({ error: "The personal instructions are text." }, 400);
    const size = new TextEncoder().encode(b.personal).length;
    if (size > PERSONAL_MAX) return json({ error: "Personal instructions can be up to 4 MiB; a larger file is not loaded at all." }, 400);
    if (b.personal.trim()) await bucket.put(personalKey(uid), b.personal, { httpMetadata: { contentType: "text/markdown" } });
    else await bucket.delete(personalKey(uid));
    return json({ ok: true, personal: b.personal.trim() ? b.personal : "" });
  }
  if ("rule" in b) {
    if (!memoryTopicName(b.rule)) return json({ error: "A rule's name is letters, digits, _ - . and ends in .md." }, 400);
    if (typeof b.text !== "string") return json({ error: "A rule is text." }, 400);
    if (b.text.length > MEMORY_FILE_MAX) return json({ error: "A personal rule can be up to " + MEMORY_FILE_MAX.toLocaleString("en-US") + " characters." }, 400);
    const rules = await readPersonalRules(bucket, uid);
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
    if (f.name.length > 200 || (typeof f.description === "string" && f.description.length > 1000)) return json({ error: "Keep the name and description short (one line each)." }, 400);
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
