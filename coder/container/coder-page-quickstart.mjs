/**
 * THE ARTIFACT TOOL'S PAGE TYPES, ON CODER'S MACHINE (2026-11-30, group C of the Pages work; Claude Code's Artifact tool:
 * `quickstart` ("takes `intent` and optionally `design_systems: false`. It is read-only"), `type_url` ("To start from a type,
 * Claude publishes with its type_url, a title and no files"), `list` with scope "types" and its `type` filter, and its design
 * systems ("the design systems that decks and designs are built with")). Coder's own types, by Coder's own ids
 * (coder:type/slides …); the types themselves, their viewers and their instructions are on Coder's server
 * (src/coder-page-types/), which these calls ask. Kept apart from coder-resources.mjs, which only hands these calls here.
 */

/** Coder's page types (src/coder-page-types/index.mjs TYPE_IDS; a test keeps the two the same). */
export const PAGE_TYPE_IDS = Object.freeze(["slides", "docs", "sheets", "dashboard", "whiteboard", "design", "design-system", "data", "motion"]);
export const TYPE_PREFIX = "coder:type/";
export const PAGE_INTENTS = Object.freeze(["document", "slides", "design", "other"]);
/** A type's id from what Coder gave as type_url or type (coder:type/slides, or slides), or "". */
export function pageTypeIdOf(v) {
  const s = String(v == null ? "" : v).trim().toLowerCase();
  const bare = s.startsWith(TYPE_PREFIX) ? s.slice(TYPE_PREFIX.length) : s;
  return PAGE_TYPE_IDS.includes(bare) ? bare : "";
}
const pageLinkOf = (url) => { const m = /\/page\/([A-Za-z0-9]{22})(?=$|[/?#])/.exec(String(url || "").trim()); return m ? m[1] : ""; };
const pageIdOf = (url) => { const m = /(?:^|[/=])(p[a-z0-9]{10})(?=$|[/?#&])/.exec(String(url || "").trim()); return m ? m[1] : ""; };

/** The tool's inputs for page types, by Claude Code's names (design_system is Coder's: a Design System page to attach). */
export const PAGE_TYPE_PROPS = Object.freeze({
  intent: { type: "string", enum: [...PAGE_INTENTS], description: "quickstart only (required): what is being made — 'document' (writing people will keep editing, such as a plan, spec or notes), 'slides' (a deck), 'design' (a visual design of screens or pages), 'other' (anything else: a dashboard, a sheet, a whiteboard, a design system, a table of data, an animation, or unsure)." },
  design_systems: { type: "boolean", description: "quickstart only: false when a design system's url is already in hand or the owner declined one. Omitted or true, the answer lists the owner's design systems (for slides and design)." },
  type_url: { type: "string", description: "publish: the page type to start a new page from (" + PAGE_TYPE_IDS.map((t) => TYPE_PREFIX + t).join(", ") + "). Omit url. With no file_path the page starts with the type's sample content; file_path is then its data file (.json). list: the type whose pages to list (or use type)." },
  type: { type: "string", description: "list only: a page type's name or type_url; the listing then shows the pages made from that type." },
  type_query: { type: "string", maxLength: 200, description: "list with scope 'types' only: limits the listing to the types whose name or description match this text best, ignoring case; a type that matches less well is left out, so a narrowed listing is not the whole catalog." },
  auto_open: { type: "string", enum: ["at_create", "after_first_write"], description: "Only with type_url and no file_path: when the new page opens for the owner (its card in the chat). Pass \"after_first_write\" when you will fill it right after creating it with a publish of its data file to its url, so the owner does not first see it with the sample content: it then opens on that first write. Otherwise omit it, and it opens when created." },
  design_system: { type: "string", description: "publish, for a Slides or Design page: the url of a Design System page whose colors, type and corners the page uses; \"\" takes it off. Left out on an update, the page keeps the one it has." },
});

/** The Artifact description's part on page types. */
export const PAGE_TYPE_DESCRIPTION = [
  "**Page types**: ready-made pages (a slide deck, a document people edit, a sheet with formulas, a dashboard, a whiteboard, a canvas of designs, a design system, a table of data, an animation) that take your content as data. When the owner wants something new made — a deck, a document for others to read (not one that belongs in the repository), a visual design, a design system, a sheet people fill in, a dashboard of numbers, a whiteboard of boxes and arrows, a table of records, an animation, or any other page — your first call is `action: \"quickstart\"` with the fitting `intent`, before writing a file, once per new page. Its answer names the type to start from with its instructions (the data file's shape) and, for slides and designs, the owner's design systems. Then start it: publish with `type_url`, a `title`, and either no file_path (the type's sample content) or `file_path`: your data file (.json). To change it, publish its .json data file with its `url`: a typed page's viewer stays fixed, so you publish data, never HTML, to it. A Design System page attached with `design_system` gives a Slides or Design page its colors, type and corners. `list` with scope \"types\" lists the types; `list` with `type` lists the pages made from one.",
  "",
  "**Before writing a page by hand**, load the page-design skill with your skill tool (the page rules: title, scripts, colors in light and dark, phone width); page-diagramming when the page draws a diagram; page-capabilities when the page must remember things, share them between viewers or save files.",
].join("\n");

/**
 * The inputs of a call about page types, checked: → null (not such a call: the usual checks go on), "" (fine) or an error
 * line.
 */
export function pageTypeInputProblem(args) {
  const action = args.action === undefined ? "publish" : args.action;
  const has = (k) => args[k] !== undefined;
  if (action === "quickstart") {
    const extra = Object.keys(args).filter((k) => !["action", "intent", "design_systems"].includes(k) && args[k] !== undefined);
    if (extra.length) return "error: quickstart takes only intent and design_systems (not " + extra.join(", ") + ")";
    if (!PAGE_INTENTS.includes(args.intent)) return "error: quickstart takes intent: one of " + PAGE_INTENTS.map((x) => "'" + x + "'").join(", ");
    if (has("design_systems") && typeof args.design_systems !== "boolean") return "error: design_systems must be true or false";
    return "";
  }
  if (has("intent") || has("design_systems")) return "error: intent and design_systems are for action quickstart only";
  if (has("type_query") && !(action === "list" && args.scope === "types")) return "error: type_query is for list with scope 'types' only";
  if (has("type_query") && (typeof args.type_query !== "string" || args.type_query.length > 200)) return "error: type_query must be a string of at most 200 characters";
  if (has("auto_open")) {
    if (action !== "publish" || !has("type_url") || has("file_path")) return "error: auto_open is only for a publish with type_url and no file_path";
    if (!["at_create", "after_first_write"].includes(args.auto_open)) return "error: auto_open is 'at_create' or 'after_first_write'";
  }
  if (action === "list" && (args.scope === "types" || has("type") || has("type_url"))) {
    const extra = Object.keys(args).filter((k) => !["action", "limit", "scope", "type", "type_url", "page_token", "type_query", "query"].includes(k) && args[k] !== undefined);
    if (extra.length) return "error: with action list, only limit, scope, type, type_query, query and page_token may be passed (not " + extra.join(", ") + ")";
    // (query searches the pages' titles, 2026-12-21: for the page types it is type_query.)
    if (args.scope === "types" && has("query")) return "error: query searches your pages' titles; to narrow the page types use type_query";
    if (has("query") && !(typeof args.query === "string" && args.query.trim() && args.query.length <= 200)) return "error: query must be the text to search the titles for (1 to 200 characters)";
    const t = has("type") ? args.type : args.type_url;
    if (args.scope === "types" && t !== undefined) return "error: scope \"types\" lists the page types; leave type out (or pass type without scope to list the pages made from it)";
    if (t !== undefined && !pageTypeIdOf(t)) return "error: type must be one of Coder's page types: " + PAGE_TYPE_IDS.map((x) => TYPE_PREFIX + x).join(", ");
    if (args.scope !== undefined && !["mine", "types"].includes(args.scope) && t !== undefined) return "error: type lists the owner's own pages: leave scope out";
    return "";
  }
  if (has("type")) return "error: type is for action list only (to start a page from a type, publish with type_url)";
  const json = typeof args.file_path === "string" && /\.json$/i.test(args.file_path.trim());
  if (action !== "publish") {
    if (has("type_url") || has("design_system")) return "error: type_url and design_system are for action publish (and type_url for list)";
    return null;
  }
  if (!has("type_url") && !has("design_system") && !json) return null;
  if (has("type_url")) {
    if (!pageTypeIdOf(args.type_url)) return "error: type_url must be one of Coder's page types: " + PAGE_TYPE_IDS.map((x) => TYPE_PREFIX + x).join(", ") + " (quickstart names the one to use)";
    if (has("url")) return "error: type_url starts a new page: leave url out. To change a page made from a type, publish its .json data file with its url.";
  } else if (!pageIdOf(args.url) && !pageLinkOf(args.url)) return "error: a .json data file is published to a page made from a type: pass url (that page) to change it, or type_url to start a new one";
  if (has("file_path") && (typeof args.file_path !== "string" || !json)) return "error: file_path for a page made from a type is its data file: a .json file";
  if (!has("type_url") && !has("file_path") && !has("design_system")) return "error: publish takes file_path";
  if (has("design_system") && (typeof args.design_system !== "string" || (args.design_system.trim() && !pageIdOf(args.design_system) && !pageLinkOf(args.design_system)))) return "error: design_system is a Design System page's url (quickstart lists them), or \"\" to take it off";
  if (has("capabilities") || has("contract")) return "error: a page made from a type has the capabilities its type gives it: leave capabilities and contract out";
  if (has("public") && typeof args.public !== "boolean") return "error: public must be true or false";
  return "";
}
/** Whether a call (already checked) is one these handle. */
export function isPageTypeCall(args) {
  const action = args.action === undefined ? "publish" : args.action;
  if (action === "quickstart") return true;
  if (action === "list") return args.scope === "types" || args.type !== undefined || args.type_url !== undefined;
  return action === "publish" && (args.type_url !== undefined || args.design_system !== undefined || (typeof args.file_path === "string" && /\.json$/i.test(args.file_path.trim())));
}

const str = (v, max) => (typeof v === "string" ? v.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const LIMITS = { description: 1000, icon: 40, label: 60 };
/** The biggest data file a typed page takes (its page is at most 32 MiB). */
export const DATA_FILE_MAX = 8 * 1024 * 1024;

/**
 * ONE CALL ABOUT PAGE TYPES (coder-resources.mjs hands these here): `t` gives the artifact call's own pieces: card (the
 * owner's card: → undefined to go on), ask (Coder's server), answerText, decodeSource.
 */
export async function pageTypeCall(c, h, args, done, t) {
  const { emit, deps } = h;
  const action = args.action === undefined ? "publish" : args.action;
  if (action === "quickstart") {
    const r = await t.ask(deps, { action: "artifact", op: "quickstart", intent: args.intent, ...(args.design_systems === false ? { design_systems: false } : {}) });
    if (!r.ok) return done(1, t.answerText(r));
    // (A small card in the chat with the suggested type, pages round 2: informational only.)
    { const a = r.answer || {}; const sf = a.start_from; emit({ type: "quickstart", id: c.id, intent: String(args.intent || ""), ...(sf ? { suggested: String(sf.title || sf.name || sf.id || "").slice(0, 80), ...(sf.description ? { about: String(sf.description).slice(0, 200) } : {}) } : { others: (Array.isArray(a.types) ? a.types : []).map((x) => String(x.title || x.name || x.id || "")).filter(Boolean).slice(0, 6) }) }); }
    return done(0, r.text, { label: "Quickstart: " + args.intent });
  }
  if (action === "list") {
    if (args.scope === "types") {
      const r = await t.ask(deps, { action: "artifact", op: "types", ...(args.limit !== undefined ? { limit: args.limit } : {}), ...(args.page_token !== undefined ? { page_token: args.page_token } : {}), ...(args.type_query !== undefined ? { type_query: args.type_query } : {}) });
      if (!r.ok) return done(1, t.answerText(r));
      return done(0, r.text, { label: "Listed " + (r.types || []).length + " page types" });
    }
    const type = args.type !== undefined ? args.type : args.type_url;
    const r = await t.ask(deps, { action: "artifact", op: "list", type: pageTypeIdOf(type), limit: args.limit === undefined ? 25 : args.limit, ...(args.page_token !== undefined ? { page_token: args.page_token } : {}), ...(typeof args.query === "string" ? { query: args.query.trim() } : {}) });
    if (!r.ok) return done(1, t.answerText(r));
    const out = { artifacts: r.artifacts || [], truncated: !!r.next_page_token, total: r.total || 0, type: r.type, ...(r.next_page_token ? { next_page_token: r.next_page_token } : {}) };
    if (typeof h.facts === "function") h.facts(out);
    return done(0, JSON.stringify(out, null, 2), { label: "Listed " + out.artifacts.length + " " + pageTypeIdOf(type) + " page" + (out.artifacts.length === 1 ? "" : "s") });
  }

  // ── PUBLISH: a new page from a type, or a typed page's data ──
  // (`link`: someone else's page; the owner's own came in as its id, coder-resources.mjs.)
  const link = pageLinkOf(args.url), id = link || pageIdOf(args.url), ref = link ? { link } : { id };
  const type = args.type_url !== undefined ? pageTypeIdOf(args.type_url) : "";
  const path = typeof args.file_path === "string" ? args.file_path.trim() : "";
  let data;
  if (path) {
    const file = await h.readFile(deps, path, { max: DATA_FILE_MAX });
    if (file.error) return done(1, "error: " + file.error);
    const d = t.decodeSource(Buffer.from(String(file.data || ""), "base64"));
    if (d.error) return done(1, d.error);
    try { data = JSON.parse(d.text.replace(/^﻿/, "")); } catch (e) { return done(1, "error: file_path: the data file is not valid JSON (" + String(e.message).slice(0, 200) + "). Nothing was published."); }
  }
  const pub = typeof args.public === "boolean" ? args.public : undefined;
  const title = h.scrub(str(args.title, 80));
  const again = id && h.approved && h.approved.has(id) && pub !== true;
  const firstEach = (typeof h.modeNow === "function" && h.modeNow() === "plan") || h.scheduled === true;
  // (AS ANY PAGE'S PUBLISH, coder-resources.mjs, 2026-12-22: with Pages on Ask on the Permissions page every publish asks (`rowForced`);
  // a change to a page anyone can open asks once in a conversation, an allow rule or not, and in Auto each one goes to the checker.
  // A page made from a type asked neither.)
  // (PG16, 2026-12-22: and a private one asks nothing by itself, new or changed, except its first publish in Plan mode or in a
  // turn a schedule started; until then a new page from a type asked in Manual and Auto, where one from an HTML file did not.)
  const got = id && pub === undefined ? await t.ask(deps, { action: "artifact", op: "get", ...ref }) : null;
  const publicNow = !!(got && got.ok && got.public === true);
  const publicAsk = publicNow && ((typeof h.modeNow === "function" && h.modeNow() === "auto") || !(t.pubOk && t.pubOk.has(id)));
  const ownAsk = pub === true || publicAsk || (!again && firstEach);
  const leaving = h.mate && data !== undefined ? await h.mate.leaving([{ name: path.split(/[\\/]/).pop(), data: Buffer.from(JSON.stringify(data, null, 1)), set: (b) => { data = JSON.parse(b.toString("utf8")); } }], (id ? "Publish a new version of the page " + (title ? "“" + title + "”" : id) : "Publish the page “" + (title || type) + "”") + (pub === true ? " with a public link anyone can open" : publicNow ? " on its public link, so anyone with the link can open it" : "")) : null;
  if (leaving && leaving.end) return leaving;
  if (leaving && leaving.no) return done(1, leaving.no);
  if (!(leaving && leaving.asked) && (t.rowForced || ownAsk)) {
    const name = type ? type.replace(/-/g, " ") : "";
    const what = id ? "Publish a new version of the page " + (title ? "“" + title + "” " : "") + "(" + id + ")" + (path ? " from its data file " + h.plain(path).slice(0, 160) : "") : "Start the " + name + " page “" + (title || name) + "”" + (path ? " from " + h.plain(path).slice(0, 160) : " with the type's sample content");
    const e = await t.card(what + (pub === true ? " with a public link anyone can open" : publicNow ? " on its public link, so anyone with the link can open it" : " as a private page") + (args.force === true ? ", discarding any newer version" : ""), ownAsk ? "Coder wants to publish a page from this chat." : t.rowWhy, { review: !t.rowForced, page: { act: pub === true ? "public" : publicNow ? "change" : "private", title: title || name, force: args.force === true } });
    if (e !== undefined) return e;
  }
  const seen = id && h.seen ? h.seen.get(id) : undefined;
  const r = await t.ask(deps, {
    action: "artifact", op: "publish", ...(type ? { type } : {}), ...(data !== undefined ? { data } : {}), ...(title ? { title } : {}), ...(id ? ref : {}), ...(seen ? { base: seen } : {}),
    ...(args.force === true ? { force: true } : {}), ...(pub === undefined ? {} : { public: pub }), ...(args.design_system !== undefined ? { designSystem: pageIdOf(args.design_system) || pageLinkOf(args.design_system) } : {}),
    ...(args.description !== undefined ? { description: h.scrub(str(args.description, LIMITS.description)) } : {}), ...(args.icon !== undefined ? { icon: str(args.icon, LIMITS.icon) } : {}), ...(args.label !== undefined ? { label: h.scrub(str(args.label, LIMITS.label)) } : {}),
  });
  if (r.stale) { if (h.seen && r.version) h.seen.set(id, r.version); return done(1, t.answerText(r) + "\n" + (r.html || "")); }
  if (!r.ok) return done(1, t.answerText(r));
  if (h.approved) h.approved.add(link || r.id);
  if (t.pubOk && (r.public || publicNow)) t.pubOk.add(link || r.id);
  if (h.seen) h.seen.set(link || r.id, r.version);
  // (auto_open "after_first_write", 2026-12-02: the reference tool's "The Artifact then opens on that first write": no card now;
  // the publish of its data file to its url shows it.)
  if (args.auto_open !== "after_first_write") emit({ type: "page", id: r.id, title: r.title, version: r.version, artifact: true, ...(r.pageType ? { pageType: String(r.pageType).slice(0, 40) } : {}), ...(r.public ? { public: true } : {}), ...(r.link ? { link: r.link } : {}), ...(r.pageLink ? { pageLink: r.pageLink } : {}) });
  const facts = { url: r.url || r.id, path: r.path || r.id, title: r.title, version: r.version, contract: r.contract, capabilities: r.capabilities || {}, warnings: Array.isArray(r.warnings) ? r.warnings : [], updated: r.updated === true, liveSubscription: false, ...(args.auto_open === "after_first_write" ? { opens: "after_first_write" } : {}) };
  if (typeof h.facts === "function") h.facts(facts);
  return done(0, t.answerText(r) + "\n" + JSON.stringify(facts), { label: (r.version > 1 ? "Updated “" : "Published “") + String(r.title || "").slice(0, 60) + "”" });
}
