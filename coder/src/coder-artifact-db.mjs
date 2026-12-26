/**
 * A PAGE'S DATABASE: QUERY AND BATCH (2026-11-30, group A; Claude Code's ArtifactData: "query (collection, optional query)
 * the matching documents" and "batch applies several writes under one approval"; the page runtime's where / orderBy / limit:
 * "Operators: ==, !=, <, <=, >, >=, in, not-in (value arrays of at most 30), and array-contains", "at most one orderBy",
 * "At most n documents (1-1000)", "Without orderBy, results are ordered by document id"). Pure: src/gloopy-pages.mjs dbChange
 * reads and writes the store.
 */
export const QUERY_OPS = Object.freeze(["==", "!=", "<", "<=", ">", ">=", "in", "not-in", "array-contains"]);
export const BATCH_MAX = 100;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cmp = (a, b) => (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a < typeof b ? -1 : 1);

/** A query { where: [[field, op, value], ...], orderBy: { field, dir } | [field, dir], limit } checked: → an error line, or "". */
export function queryProblem(q) {
  if (q === undefined || q === null) return "";
  if (typeof q !== "object" || Array.isArray(q)) return "query must be an object: { where: [[field, op, value]], orderBy: { field, dir }, limit }";
  const where = q.where === undefined ? [] : q.where;
  if (!Array.isArray(where) || where.length > 10) return "query.where is a list of at most 10 [field, op, value] filters";
  for (const w of where) {
    if (!Array.isArray(w) || w.length !== 3 || typeof w[0] !== "string" || !w[0]) return "each filter is [field, op, value]";
    if (!QUERY_OPS.includes(w[1])) return "a filter's op is one of " + QUERY_OPS.join(", ");
    if ((w[1] === "in" || w[1] === "not-in") && !(Array.isArray(w[2]) && w[2].length <= 30)) return "in and not-in take a list of at most 30 values";
  }
  if (q.orderBy !== undefined) {
    const o = Array.isArray(q.orderBy) ? { field: q.orderBy[0], dir: q.orderBy[1] } : q.orderBy;
    if (!o || typeof o.field !== "string" || !o.field || (o.dir !== undefined && o.dir !== "asc" && o.dir !== "desc")) return "query.orderBy is { field, dir: 'asc' | 'desc' } (one field)";
  }
  if (q.limit !== undefined && !(Number.isInteger(q.limit) && q.limit >= 1 && q.limit <= 1000)) return "query.limit is a whole number from 1 to 1000";
  if (q.cursor !== undefined && !(typeof q.cursor === "string" && q.cursor.length >= 1 && q.cursor.length <= 200)) return "query.cursor is the next_cursor a result gave";
  return "";
}
function match(data, [field, op, v]) {
  const has = data && typeof data === "object" && Object.prototype.hasOwnProperty.call(data, field);
  const x = has ? data[field] : undefined;
  if (op === "==") return has && eq(x, v);
  if (op === "!=") return has && !eq(x, v);
  if (op === "in") return has && v.some((y) => eq(x, y));
  if (op === "not-in") return has && !v.some((y) => eq(x, y));
  if (op === "array-contains") return Array.isArray(x) && x.some((y) => eq(y, v));
  if (!has || x === null || typeof x !== typeof v) return false;
  const c = cmp(x, v);
  return op === "<" ? c < 0 : op === "<=" ? c <= 0 : op === ">" ? c > 0 : c >= 0;
}
/** The documents of one collection that match, in query order: [{ id, data }]. */
export function runQuery(col, q = {}) {
  let docs = Object.entries(col || {}).map(([id, data]) => ({ id, data })).sort((a, b) => cmp(a.id, b.id));
  for (const w of (q && q.where) || []) docs = docs.filter((d) => match(d.data, w));
  if (q && q.orderBy) {
    const o = Array.isArray(q.orderBy) ? { field: q.orderBy[0], dir: q.orderBy[1] } : q.orderBy, s = o.dir === "desc" ? -1 : 1;
    docs.sort((a, b) => {
      const ha = a.data && o.field in a.data, hb = b.data && o.field in b.data;
      if (!ha || !hb) return ha === hb ? 0 : ha ? -1 : 1;
      return s * cmp(a.data[o.field], b.data[o.field]) || cmp(a.id, b.id);
    });
  }
  return q && q.limit ? docs.slice(0, q.limit) : docs;
}
/**
 * One page of results (round 3, 2026-11-30; Claude Code's ArtifactData: "`limit` (1-1000, default 100) and `cursor` (from a
 * prior result's `next_cursor`) page through a collection"; "A query with `order_by` is a single page: it returns at most
 * `limit` documents in that order and never a `next_cursor`"). Without orderBy documents are in id order, so the cursor is
 * the last id returned. -> { docs, next_cursor? }.
 */
export const PAGE_DEFAULT = 100;
export function pageOf(col, q = {}) {
  const limit = (q && q.limit) || PAGE_DEFAULT;
  if (q && q.orderBy) return { docs: runQuery(col, { ...q, limit }) };
  let docs = runQuery(col, { ...q, limit: undefined });
  if (q && typeof q.cursor === "string") docs = docs.filter((d) => cmp(d.id, q.cursor) > 0);
  return docs.length > limit ? { docs: docs.slice(0, limit), next_cursor: docs[limit - 1].id } : { docs };
}
/** A batch's writes checked: [{ op: set | update | delete, collection, doc, data? }]. → an error line, or "". */
export function batchProblem(writes) {
  if (!Array.isArray(writes) || !writes.length || writes.length > BATCH_MAX) return "a batch is a list of 1 to " + BATCH_MAX + " writes";
  for (const [i, w] of writes.entries()) if (!w || !["set", "update", "delete"].includes(w.op)) return "write " + (i + 1) + ": op is set, update or delete";
  return "";
}

/**
 * EACH VIEWER'S PRIVATE ROWS (2026-12-02; Claude Code's ArtifactData: "The exception to sharing is the `data/users/` prefix:
 * each viewer's subtree under it is private to that viewer, and the segment `me` there ("data/users/me", or deeper) resolves
 * to the current user's own id when the published version declares the `user` capability alongside `db`"; "Per-user data:
 * "data/users/<id>" (3 segments) is the collection holding that user's documents"). Coder keeps such a collection under its
 * whole path. A path under someone else's id reads as empty and a write to it as not found ("At a lowered level a write the
 * rules refuse reads as not found and a refused read as empty").
 */
export const USERS_PREFIX = "data/users/";
const SEG = /^[A-Za-z0-9_\-.~:@+]{1,80}$/;
export const isPrivatePath = (c) => String(c || "").startsWith(USERS_PREFIX);
/** A collection name the store keeps: a plain one, or one under data/users/<id>. */
export function collectionOk(c) {
  const s = String(c || "");
  if (s === "__proto__") return false; // (in a plain object that is no name of its own: every object's prototype. 2026-12-26)
  if (/^[\w.-]{1,64}$/.test(s)) return true;
  if (!isPrivatePath(s)) return false;
  const parts = s.split("/");
  return parts.length >= 3 && parts.length <= 7 && parts.slice(2).every((x) => SEG.test(x) && x !== "." && x !== "..");
}
/**
 * A collection resolved for whoever is asking: -> { collection } | { hidden: true } (someone else's) | { error }.
 * `me`: the asker's own id ("" when nobody is signed in); `userCap`: the page declares the user capability.
 */
export function resolveCollection(collection, me, userCap) {
  const c = String(collection || "");
  if (!isPrivatePath(c)) return { collection: c };
  const parts = c.split("/");
  if (parts.length < 3 || !parts[2]) return { error: "data/users/<id> names one person's private collection" };
  if (parts[2] === "me") {
    if (!userCap) return { error: "data/users/me resolves to the viewer's own id only when the page declares the user capability alongside db: publish it with capabilities { db: {}, user: {} }" };
    if (!me) return { error: "data/users/me needs a signed-in viewer" };
    parts[2] = me;
  }
  return me && parts[2] === me ? { collection: parts.join("/") } : { hidden: true };
}
/** Who sees a write (Claude Code 2.1.284 fixed write results "telling Claude that every viewer sees a write to a viewer's private `data/users/` subtree"). */
export const seenBy = (collection) => (isPrivatePath(collection) ? "Only that person sees this write: it is in their private data/users/ part of the database." : "Everyone who can open the page sees this write.");
/** The note on an ordered query that filled its page (Claude Code 2.1.321: "it now says to read the collection page by page and sort the results"). */
export function orderedPageNote(q, n) {
  const limit = (q && q.limit) || PAGE_DEFAULT;
  if (!q || !(q.orderBy || q.order_by) || n < limit) return "";
  return "This is one page: a query with orderBy returns at most limit (" + limit + ") documents in that order and never a next_cursor. To read the rest, pass a larger limit (up to 1000), or drop orderBy, read the collection page by page with cursor and sort the results.";
}

/**
 * A PAGE'S DATABASE RULES (2026-12-07; Claude Code's db capability: "`rules` set per-path minimums, `view`<`interact`<`admin`
 * (Editor, granted Owner)<`owner`"; "all read, each writes own": db:{rules:[{path:"votes",read:"view",write:"owner"},
 * {path:"votes/{self}",write:"interact"}]}"; "`self` is a level nobody holds, not even the owner ... It goes only on a `{self}`
 * rule's prefix rule; the `{self}` rule sets both levels"). Declared as capabilities { db: { rules: [...] } }.
 *
 * A rule's path is a collection path, or a collection path then "{self}" (the document whose id is the viewer's own id). For
 * one document or collection the longest matching rule that sets the level wins; with none, reading needs "view" and writing
 * "owner" (owner, 2026-12-07: "match Claude Code's default": people a page is shared with only read, unless the owner's rules
 * grant write). Who holds which level in Coder: the owner "owner", an editor "admin", anyone else signed in "interact", a
 * public-link visitor "view"; a page calling its own signed database address (no sign-in, no wrapper) counts as "view".
 */
export const DB_LEVELS = Object.freeze(["view", "interact", "admin", "owner", "self"]);
const RANK = { view: 1, interact: 2, admin: 3, owner: 4, self: 99 };
export const RULES_MAX = 50;
const SELF = "{self}";
/** A db config checked: {} or { rules: [...] } -> an error line, or "". */
export function dbConfigProblem(cfg) {
  const shape = "the db capability takes {} or { rules: [{ path, read?, write? }] }";
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg) || Object.keys(cfg).some((k) => k !== "rules")) return shape;
  if (cfg.rules === undefined) return "";
  const rules = cfg.rules;
  if (!Array.isArray(rules) || !rules.length || rules.length > RULES_MAX) return "db rules is a list of 1 to " + RULES_MAX + " rules";
  const seen = new Map();
  for (const r of rules) {
    if (!r || typeof r !== "object" || Array.isArray(r) || Object.keys(r).some((k) => !["path", "read", "write"].includes(k))) return "each db rule is { path, read?, write? }";
    const parts = String(r.path || "").split("/");
    if (typeof r.path !== "string" || !r.path || parts.length > 8 || parts.some((x, i) => (x === SELF ? i !== parts.length - 1 || i === 0 : !SEG.test(x) || x === "." || x === ".."))) return "db rule path " + JSON.stringify(String(r.path || "").slice(0, 80)) + " is a collection path, optionally ending in /{self}";
    if (r.read === undefined && r.write === undefined) return "db rule " + r.path + " sets neither read nor write";
    for (const k of ["read", "write"]) if (r[k] !== undefined && !DB_LEVELS.includes(r[k])) return "db rule " + r.path + ": " + k + " is one of " + DB_LEVELS.join(", ");
    if (seen.has(r.path)) return "db rule " + r.path + " is given twice";
    seen.set(r.path, r);
  }
  for (const r of rules) {
    if (r.path.endsWith("/" + SELF)) {
      const prefix = r.path.slice(0, -SELF.length - 1), pre = seen.get(prefix);
      if (r.read === undefined || r.write === undefined) return "db rule " + r.path + " must set both read and write";
      if (r.read === "self" || r.write === "self") return "db rule " + r.path + ": self goes on its prefix rule, not on the {self} rule";
      if (!pre || pre.read === undefined || pre.write === undefined) return "db rule " + r.path + " needs a rule for " + prefix + " that sets both read and write";
    } else if ((r.read === "self" || r.write === "self") && !seen.has(r.path + "/" + SELF)) return "db rule " + r.path + ": the self level goes only on a rule that has a " + r.path + "/{self} rule";
  }
  return "";
}
/** The rules a page holds ([] when none). */
export const rulesOf = (caps) => (caps && caps.db && Array.isArray(caps.db.rules) ? caps.db.rules : []);
/** A document, a sheet and a whiteboard are changed on the page itself, by the owner and the people given edit access; the
 * default (only the owner writes) left everyone else's edits unsaved. 2026-12-26. */
const EDITED_IN_PLACE = { docs: "doc", sheets: "sheet", whiteboard: "board" };
export const wholeOf = (page) => (page && EDITED_IN_PLACE[page.type]) || "";
export function rulesOfPage(page) {
  const own = rulesOf(page && page.capabilities), at = page && EDITED_IN_PLACE[page.type];
  return own.length || !at ? own : [{ path: at, read: "view", write: "admin" }];
}
/** The level needed to read or write (`kind`) one target: a collection, or a collection and doc. */
export function levelFor(rules, collection, doc, kind, me) {
  const target = String(collection || "").split("/").concat(doc === undefined || doc === null || doc === "" ? [] : [String(doc)]);
  let best = null, len = -1;
  for (const r of rules || []) {
    if (r[kind] === undefined) continue;
    const parts = r.path.split("/");
    if (parts.length > target.length || parts.length <= len) continue;
    if (parts.every((x, i) => (x === SELF ? !!me && target[i] === me : x === target[i]))) { best = r[kind]; len = parts.length; }
  }
  // (A signed-in viewer's own private part, data/users/<their id>, stays theirs to write.)
  const own = !!me && target[0] === "data" && target[1] === "users" && target[2] === me;
  return best || (kind === "read" || own ? (kind === "read" ? "view" : "interact") : "owner");
}
/** May someone holding `level` (view | interact | admin | owner) do it? */
export const dbAllows = (rules, { collection, doc, kind, level, me }) => (RANK[level] || 0) >= RANK[levelFor(rules, collection, doc, kind, me)];
/** Only the documents of a list or query this level may read. */
export const readableDocs = (rules, collection, docs, level, me) => (rules && rules.length ? docs.filter((d) => dbAllows(rules, { collection, doc: d.id, kind: "read", level, me })) : docs);
/** A Coder role as a database level. */
export const dbLevelOfRole = (role, signedIn) => (role === "owner" ? "owner" : role === "editor" ? "admin" : role || signedIn ? "interact" : "view");
/** The rules as the read result and refusals quote them. */
export const rulesText = (rules) => (rules && rules.length ? rules.map((r) => r.path + ": read " + (r.read || "(not set)") + ", write " + (r.write || "(not set)")).join("; ") : "none (every viewer reads; only the owner writes)");
/**
 * A republish that would drop the stored rules (Claude Code changelog: "Fixed artifact republishes silently resetting stored
 * database access rules ... when that capability was re-sent without them; they are now refused"; "not quoting those rules
 * back when it refuses a republish that would drop them"): -> an error line, or "".
 */
export function rulesDropProblem(storedCaps, newCaps) {
  const had = rulesOf(storedCaps);
  if (!had.length || newCaps === undefined || rulesOf(newCaps).length) return "";
  return "error: this publish would drop the page's database rules (" + rulesText(had) + "). Nothing was published. Send capabilities with db: { rules: [...] } again (these rules, or the new ones you mean), or leave capabilities out to keep what the page has.";
}
/**
 * One database call under the rules: -> { refuse: "line" } (a write the rules refuse), { empty: true } (a read the rules
 * refuse: it reads as empty), or {} (go on; a list or query is then cut with readableDocs).
 */
export function dbRuleGate(rules, { op, collection, doc, writes }, level, me) {
  // (2026-12-07: with no rules the defaults still apply: anyone reads, only the owner writes.)
  rules = rules || [];
  const no = (c, d) => ({ refuse: "not found (the page's database rules let " + level + " not write " + c + (d ? "/" + d : "") + ": " + rulesText(rules) + ")" });
  if (op === "batch") { for (const w of writes || []) if (w && !dbAllows(rules, { collection: w.collection, doc: w.doc, kind: "write", level, me })) return no(w.collection, w.doc); return {}; }
  if (["set", "update", "delete", "str_replace"].includes(op)) return dbAllows(rules, { collection, doc, kind: "write", level, me }) ? {} : no(collection, doc);
  if (op === "get") return dbAllows(rules, { collection, doc, kind: "read", level, me }) ? {} : { empty: true };
  return {};
}
