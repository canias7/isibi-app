// THE OWNER'S PERSONAL INSTRUCTIONS AND THE /memory SCREEN (2026-12-01; Claude Code's memory docs,
// https://code.claude.com/docs/en/memory).
//
// - Personal instructions for all repositories, Claude Code's `~/.claude/CLAUDE.md` ("User instructions … Personal
//   preferences for all projects … Only you (all projects)"): one file per account, kept here and sent with each message;
//   the machine loads it before the repository's own files ("The table below lists them in load order, from broadest scope
//   to most specific, so a project instruction appears in context after a user instruction").
// - /memory ("The `/memory` command lists your CLAUDE.md, CLAUDE.local.md, and other memory file locations across user and
//   project scopes … The command also lets you toggle auto memory on or off and provides an option to open the auto memory
//   folder. Select any file to open it in your editor"): this route reads (view only since 2026-12-02) the personal file and a repository's
//   auto memory (its MEMORY.md index and topic files); the toggle is the account's autoMemoryEnabled setting (/settings).
import { cleanMemoryFiles, memorySlug, memoryTopicName, MEMORY_FILE_MAX, MEMORY_FILES_TOTAL, utf8Cut, utf8Size, memoryFields, stampModified } from "../container/memory-files.mjs";
import { updateJson, condUnsupported, StoreError, STORE_TROUBLE } from "./coder-store.mjs";

// - Personal rules for all repositories (2026-12-01), Claude Code's `~/.claude/rules/` ("Personal rules in `~/.claude/rules/`
//   apply to every project on your machine"): kept per account as one set of named .md files (the same names and caps as auto
//   memory's topic files: at most 50, 40,000 characters each, 500,000 in all), sent with the personal file; the machine loads
//   them before the repository's rules ("Claude Code loads user-level rules before project rules").

/** Where the personal instructions are kept: one file per account. */
export const personalKey = (uid) => ["coder", uid, "instructions", "CODER.md"].join("/");
/** The personal files' limits (owner, 2026-12-01/02), checked when Coder's changes are saved: each file 40,000 characters,
 *  a rule's name 60, a rule's `paths:` 500 in all, 50 rules. */
export const PERSONAL_MAX = MEMORY_FILE_MAX;
export const NAME_MAX = 60, APPLIES_MAX = 500, RULES_MAX = 50;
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
/** Where the personal rules are kept: `{ "name.md": text }`, one set per account. */
export const personalRulesKey = (uid) => ["coder", uid, "instructions", "rules.json"].join("/");
// (MEMORY.md's 25KB, in bytes of UTF-8 as the docs measure it: utf8Size and utf8Cut. 2026-12-01.)
const MEMORY_INDEX_MAX = 25000;
const memKey = (uid, repo) => ["coder", uid, "memory", memorySlug(repo) + ".md"].join("/");
const memFilesKey = (uid, repo) => memKey(uid, repo).replace(/\.md$/, ".files.json");
const getText = async (bucket, key) => { const o = await bucket.get(key); return o ? await o.text() : ""; };
const getJson = async (bucket, key, d) => { try { const o = await bucket.get(key); return o ? JSON.parse(await o.text()) : d; } catch { return d; } };
const okRepo = (r) => typeof r === "string" && /^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(r);

/** A chat started from scratch has a memory of its own, "scratch-<its id>" (coder-routes.mjs chatScope), only while the chat is there. */
const SCRATCH = /^scratch-([\w-]{1,80})$/;
async function okScope(bucket, uid, scope) {
  if (okRepo(scope)) return true;
  const m = SCRATCH.exec(scope || ""); if (!m) return false;
  const meta = await getJson(bucket, ["coder", uid, m[1], "meta.json"].join("/"), null);
  return !!meta && meta.scratch === true;
}

/** The personal instructions as sent to the machine: the stored text, or "" (none over PERSONAL_MAX is ever stored). */
export async function readPersonal(bucket, uid) {
  try { return await getText(bucket, personalKey(uid)); } catch { return ""; }
}

/** The personal rules as sent to the machine: `{ name: text }` (cleanMemoryFiles: good names, within the caps). */
export async function readPersonalRules(bucket, uid) {
  try { return cleanMemoryFiles(await getJson(bucket, personalRulesKey(uid), {})); } catch { return {}; }
}

/** Where the time each personal item was last saved is kept: `{ "personal" | "rule:<name>.md": ISO time }`. */
export const personalEditedKey = (uid) => ["coder", uid, "instructions", "edited.json"].join("/");

/**
 * THE MEMORY PAGE. Its Edit (2026-12-24, as the desktop app's page has for this computer) is the POST: memoryEdit. GET ?repo=owner/name → { ok, personal, personalRules, edited, memory?, memoryFiles? };
 * ?counts=a/b,c/d adds how many memories each has. `repo` can be "scratch-<chat>" for a chat started from scratch. Coder's own
 * changes are saved at the end of its job (savePersonalFromJob, and the auto memory's merge in coder-routes.mjs).
 */
export async function memoryRoute(request, bucket, uid, url) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (request.method === "POST") return memoryEdit(request, bucket, uid, json);
  if (request.method !== "GET") return json({ error: "method" }, 405);
  const repo = url.searchParams.get("repo") || "";
  const out = { ok: true, personal: await readPersonal(bucket, uid), personalRules: await readPersonalRules(bucket, uid), edited: await getJson(bucket, personalEditedKey(uid), {}) };
  // (How many memories each listed repository has, for the Auto memory tab's repository menu: ?counts=a/b,c/d, at most 100.)
  const counts = (url.searchParams.get("counts") || "").split(",").filter((r) => okRepo(r) || SCRATCH.test(r)).slice(0, 100);
  if (counts.length) { out.counts = {}; await Promise.all(counts.map(async (r) => { const n = Object.keys(cleanMemoryFiles(await getJson(bucket, memFilesKey(uid, r), {}))).length; out.counts[r] = n || (SCRATCH.test(r) && (await getText(bucket, memKey(uid, r))).trim() ? 1 : 0); })); }
  if (repo && await okScope(bucket, uid, repo)) { out.memory = utf8Cut(await getText(bucket, memKey(uid, repo)), MEMORY_INDEX_MAX); out.memoryFiles = cleanMemoryFiles(await getJson(bucket, memFilesKey(uid, repo), {})); }
  return json(out);
}

/** One text file changed from `was` (null: not there) to `text`, only if it is still `was`: { ok } or { now }. */
async function swapText(bucket, key, was, text) {
  let o; try { o = await bucket.get(key); } catch (e) { throw new StoreError("read", key, e); }
  const now = o ? await o.text() : null;
  if ((now || null) !== (was || null)) return { now };
  const tag = o ? o.httpEtag || (o.etag ? '"' + o.etag + '"' : "") : "", type = { httpMetadata: { contentType: "text/markdown" } };
  const onlyIf = o ? (tag ? new Headers({ "if-match": tag }) : null) : new Headers({ "if-none-match": "*" });
  let put; try { put = await bucket.put(key, text, onlyIf ? { ...type, onlyIf } : type); }
  catch (e) { if (!onlyIf || !condUnsupported(e)) throw new StoreError("write", key, e); put = await bucket.put(key, text, type); }
  if (put === null) { const n = await bucket.get(key); return { now: n ? await n.text() : null }; }
  return { ok: true };
}
/**
 * EDIT ON THE MEMORY PAGE (2026-12-24): { item, repo?, was, text }. `item`: "personal", "rule:<name>.md" or, with `repo`, "mem:<name>.md"
 * (MEMORY.md is the index). Only a file that is there can be changed, except the personal instructions, and only while it is still what
 * was opened (`was`): else 409 with { changed: true, now }, the newer text (null: deleted). The same limits as Coder's own changes.
 */
async function memoryEdit(request, bucket, uid, json) {
  let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
  const item = String(b.item || ""), repo = String(b.repo || ""), was = typeof b.was === "string" ? b.was : null;
  if (typeof b.text !== "string") return json({ error: "Send the file's text." }, 400);
  let text = b.text;
  const moved = (now) => json({ error: now === null ? "This was deleted while you were editing." : "This was changed while you were editing.", changed: true, now }, 409);
  const inSet = async (key, name) => {
    let now = null, bad = "";
    const r = await updateJson(bucket, key, (cur) => {
      const f = cleanMemoryFiles(cur); now = name in f ? f[name] : null; bad = "";
      if (now === null || now !== was) return undefined;
      const next = { ...f, [name]: text };
      if (Object.values(next).reduce((n, t) => n + t.length, 0) > MEMORY_FILES_TOTAL) { bad = "There is no room for that: these files can hold 500,000 characters in all."; return undefined; }
      return next;
    }, { fallback: {} });
    return bad ? json({ error: bad }, 400) : r.wrote ? null : moved(now);
  };
  try {
    let no = null;
    if (item === "personal" || item.startsWith("rule:")) {
      const rule = item.slice(5);
      const why = personalProblem(item === "personal" ? "CODER.md" : "rules/" + rule, text, 1); if (why) return json({ error: why }, 400);
      if (item !== "personal" && !text.trim()) return json({ error: "Write the rule. To delete it, ask Coder in a cloud chat." }, 400);
      if (item === "personal") { const r = await swapText(bucket, personalKey(uid), was, text); if (!r.ok) no = moved(r.now); }
      else no = await inSet(personalRulesKey(uid), rule);
      if (!no) await updateJson(bucket, personalEditedKey(uid), (cur) => ({ ...(cur || {}), [item]: new Date().toISOString() }), { fallback: {} }).catch(() => {});
    } else if (item.startsWith("mem:")) {
      const name = item.slice(4);
      if (!(await okScope(bucket, uid, repo)) || !(name === "MEMORY.md" || memoryTopicName(name))) return json({ error: "That memory is not here." }, 404);
      if (!text.trim()) return json({ error: "Write the memory. To delete it, ask Coder in a cloud chat." }, 400);
      if (name === "MEMORY.md" ? utf8Size(text) > MEMORY_INDEX_MAX : text.length > MEMORY_FILE_MAX) return json({ error: name === "MEMORY.md" ? "The memory index can be up to 25 KB." : "Each file can be up to 40,000 characters." }, 400);
      if (name !== "MEMORY.md") { text = stampModified(text); if (text.length > MEMORY_FILE_MAX) return json({ error: "Each file can be up to 40,000 characters." }, 400); no = await inSet(memFilesKey(uid, repo), name); }
      else if (was === null) return moved((await getText(bucket, memKey(uid, repo))) || null);
      else { const r = await swapText(bucket, memKey(uid, repo), was, text); if (!r.ok) no = moved(r.now); }
    } else return json({ error: "That can't be changed here." }, 400);
    return no || json({ ok: true, text });
  } catch (e) {
    if (e instanceof StoreError) return json({ error: STORE_TROUBLE, retry: true }, 503);
    throw e;
  }
}

// ── THE PERSONAL FILES CODER CHANGED IN A CHAT (owner, 2026-12-02: the Memory page is view only; all adding, changing and
// deleting happens through Coder in a chat). The machine sends back its home's `.coder/CODER.md` and `.coder/rules/*.md` as
// `{ "CODER.md": text, "rules/<name>.md": text }` (`personalFiles`) and what it started with for the ones it changed
// (`personalBase`, `{ name: text | null }`, memoryFilesBase). Only those changes are saved over the stored copy, the job's
// winning (mergeMemoryFiles' pattern), each one within the limits; one over a limit is refused and said, to the chat and to
// Coder on the next message. Each change saved gives a card in the chat: savedCard.
/** A chat card: "✓ Saved personal rule · api-errors · Applies to src/api/**" (or ✗ … for one refused). */
export function savedCard({ ok = true, verb, what, name = "", applies = null, why = "" }) {
  const text = (ok ? "✓ " : "✗ Not saved · ") + (ok ? verb + " " : "") + what + (name ? " · " + name : "") + (applies && applies.length ? " · Applies to " + applies.join(", ") : "") + (why ? " · " + why : "");
  return { type: "note", saved: { ok, verb: ok ? verb : "Refused", what, name, ...(applies && applies.length ? { applies } : {}) }, text };
}
const PNAME = /^rules\/([A-Za-z0-9_][\w.-]{0,99}\.md)$/;
/** Why one personal file can't be saved, or "". `count`: how many rules there would be with it. */
export function personalProblem(name, text, count) {
  if (name !== "CODER.md") {
    const m = PNAME.exec(name);
    if (!m || !memoryTopicName(m[1])) return "A rule's file name is letters, digits, _ - . and ends in .md.";
    if (m[1].replace(/\.md$/, "").length > NAME_MAX) return "A rule's name can be up to 60 characters.";
  }
  if (text === null) return "";
  if (text.length > PERSONAL_MAX) return "Each file can be up to 40,000 characters.";
  if (name !== "CODER.md" && rulePathsOf(text).join("").length > APPLIES_MAX) return "A rule's paths can be up to 500 characters in all.";
  if (name !== "CODER.md" && count > RULES_MAX) return "You can have up to 50 personal rules.";
  return "";
}
/** Saves what a job changed in the personal files; answers { cards, refused } (refused: one line for Coder, or ""). */
export async function savePersonalFromJob(bucket, uid, files, base) {
  const out = { cards: [], refused: "" };
  if (!files || typeof files !== "object" || Array.isArray(files) || !base || typeof base !== "object" || Array.isArray(base)) return out;
  const personal = await readPersonal(bucket, uid), rules = await readPersonalRules(bucket, uid);
  let p = personal; const r = { ...rules };
  const why = [];
  for (const name of Object.keys(base).sort().slice(0, 200)) {
    const was = typeof base[name] === "string" ? base[name] : null;
    const job = typeof files[name] === "string" && files[name].trim() ? files[name] : null;
    if (job === was) continue;
    const isRule = name !== "CODER.md", rn = isRule && PNAME.exec(name) ? PNAME.exec(name)[1] : "";
    const label = isRule ? rn.replace(/\.md$/, "") || name : "";
    const what = isRule ? "personal rule" : "personal instructions";
    const bad = personalProblem(name, job, Object.keys(r).length + (isRule && rn && !(rn in r) && job !== null ? 1 : 0));
    if (bad) { out.cards.push(savedCard({ ok: false, what, name: label, why: bad })); why.push((isRule ? "personal rule " + label : "personal instructions") + ": " + bad); continue; }
    const now = isRule ? (rn in r ? r[rn] : null) : (p.trim() ? p : null);
    if (job === null && now !== was) continue; // removed by the job, changed elsewhere meanwhile: the change stays
    if (isRule) { if (job === null) delete r[rn]; else r[rn] = job; } else p = job === null ? "" : job;
    out.cards.push(savedCard({ verb: job === null ? "Deleted" : "Saved", what, name: label, applies: isRule && job !== null ? rulePathsOf(job) : null }));
  }
  const changed = out.cards.filter((c) => c.saved.ok).map((c) => (c.saved.what === "memory" ? "" : c.saved.what === "personal rule" ? "rule:" + c.saved.name + ".md" : "personal")).filter(Boolean);
  if (changed.length) { const ed = await getJson(bucket, personalEditedKey(uid), {}); const at = new Date().toISOString(); for (const k of changed) ed[k] = at; await bucket.put(personalEditedKey(uid), JSON.stringify(ed), { httpMetadata: { contentType: "application/json" } }); }
  if (p !== personal) { if (p.trim()) await bucket.put(personalKey(uid), p, { httpMetadata: { contentType: "text/markdown" } }); else await bucket.delete(personalKey(uid)); }
  const kept = cleanMemoryFiles(r);
  if (JSON.stringify(kept) !== JSON.stringify(rules)) { if (Object.keys(kept).length) await bucket.put(personalRulesKey(uid), JSON.stringify(kept), { httpMetadata: { contentType: "application/json" } }); else await bucket.delete(personalRulesKey(uid)); }
  out.refused = why.join(" ");
  return out;
}
/** Cards for what a job changed in a repository's auto memory: "✓ Saved memory · Package manager" / "✓ Deleted memory · …". */
export function memoryCards(before, after, base) {
  const cards = [];
  for (const n of Object.keys(base || {}).sort()) {
    const b = (before || {})[n], a = (after || {})[n];
    if (a === b) continue;
    const name = memoryFields(a ?? b ?? "").name || n.replace(/\.md$/, "");
    cards.push(savedCard({ verb: a === undefined ? "Deleted" : "Saved", what: "memory", name }));
  }
  return cards;
}
