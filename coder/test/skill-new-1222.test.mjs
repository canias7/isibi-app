// MAKING, CHANGING AND DELETING A SKILL (2026-12-22, the New skill screen; docs/features/plugins-skills.md "Making a skill"): what
// Coder's server keeps and refuses, the names that are taken, and the propose_skills and list_skills tools. No AI call. The page is
// in skill-new-page-1222.test.mjs, a real local chat in features-plugins-scenarios.mjs (fp-make).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as W from "../src/coder-plugins.mjs";
import * as C from "../container/coder-plugins.mjs";
import { COMMAND_NAMES, BUILTIN_SKILL_NAMES, skillNameTaken, splitSkill } from "../container/coder-skill-names.mjs";
import { WORKFLOW_SKILLS } from "../container/coder-workflow-skills.mjs";
import { RUN_SKILLS } from "../container/coder-run-skills.mjs";
import { MORE_SKILLS } from "../container/coder-more-skills.mjs";
import { PAGE_SKILLS } from "../container/coder-page-skills.mjs";
import { SEARCH_HINTS } from "../container/coder-toolsearch.mjs";
import { memBucket } from "./plugins-page-open.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const bucket = async (...skills) => { const b = memBucket(); for (const s of skills) { const r = await W.saveSkill(b, "u1", s); assert.ok(r.ok, JSON.stringify(r)); } return b; };
const all = (b) => W.readSavedSkills(b, "u1");
const of = async (b, n) => W.skillForForm((await all(b)).find((s) => s.name === n));
const post = async (b, method, path, body) => { const r = await W.handlePluginRoutes(new Request("https://x.test/api/coder/" + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), b, "u1", path.split("/"), { fetchFn: async () => { throw new Error("no network"); }, env: {} }); return [r.status, await r.json()]; };

test("SN1 the names a skill can't take are the page's own commands and the built-in skills, all of them", () => {
  const line = (re) => new Function("return " + re.exec(PAGE)[1])();
  const rows = line(/const SLASH = (\[\[.*\]\]);/), more = line(/const SLASH_MORE = (\[.*?\]);/);
  const want = [...rows.flatMap((r) => [r[0], ...[].concat(r[2] || [])]), ...more].map((n) => String(n).replace(/^\//, "")).filter((n) => /^[a-z]/.test(n));
  const builtin = [...WORKFLOW_SKILLS, ...RUN_SKILLS, ...MORE_SKILLS, ...PAGE_SKILLS].map((s) => s.name);
  for (const n of want) assert.ok(skillNameTaken(n), "/" + n + " runs a command: a skill of that name could never be typed");
  // (One of a built-in skill's name is used in its place since 2026-12-27; those the pages are made with stay taken.)
  for (const n of builtin) assert.equal(!!skillNameTaken(n), PAGE_SKILLS.some((s) => s.name === n), n);
  assert.match(skillNameTaken("page-design"), /built-in/); assert.match(skillNameTaken("CLEAR"), /own commands/);
  for (const n of COMMAND_NAMES) assert.ok(want.includes(n), n + " is on the list, and is no command");
  assert.deepEqual([...BUILTIN_SKILL_NAMES].sort(), [...new Set(builtin)].filter((n) => BUILTIN_SKILL_NAMES.includes(n)).sort());
  assert.equal(skillNameTaken("weekly-report"), "");
});

test("SN2 the server says which field is wrong, never replaces one silently, and keeps one saved before a name was taken", async () => {
  const b = await bucket({ name: "mine", description: "d", body: "ONE" });
  for (const [s, field] of [[{ name: "Weekly report", description: "d", body: "x" }, "name"], [{ name: "", description: "d", body: "x" }, "name"], [{ name: "a".repeat(65), description: "d", body: "x" }, "name"], [{ name: "clear", description: "d", body: "x" }, "name"], [{ name: "Page-Design", description: "d", body: "x" }, "name"],
    [{ name: "ok", description: "d".repeat(251), body: "x" }, "description"], [{ name: "ok", description: "d", body: " " }, "text"], [{ name: "ok", description: "d", body: "x".repeat(20_001) }, "text"]]) {
    const [status, j] = await post(b, "POST", "owner-skills", s); assert.equal(j.field, field, JSON.stringify(j)); assert.ok(status >= 400); assert.ok(j.error.length > 10);
  }
  const [st, j] = await post(b, "POST", "owner-skills", { name: "MINE", description: "x", body: "TWO" });
  assert.equal(st, 409); assert.equal(j.exists, true); assert.equal((await all(b))[0].body, "ONE"); assert.equal((await all(b)).length, 1);
  assert.equal((await post(b, "POST", "owner-skills", { name: "mine", description: "d", body: "ONE" }))[0], 200, "the same again after a lost answer is no error");
});

test("SN3 an edit: moved with no copy, its settings kept and never widened, two editors never write over each other, a repeat is no error", async () => {
  const HEAD = "---\nallowed-tools: Read\nhooks: {}\n---\n", b = await bucket({ name: "rep", description: "old", body: HEAD + "OLD" }, { name: "other", description: "d", body: "O" });
  const was = await of(b, "rep"); assert.deepEqual([was.text, was.settings], ["OLD", ["allowed-tools", "hooks"]]);
  const sent = { name: "week", description: "new", body: "NEW", edit: { name: "rep", rev: was.rev } };
  assert.deepEqual((await post(b, "POST", "owner-skills", sent))[0], 200);
  assert.deepEqual((await all(b)).map((s) => s.name).sort(), ["other", "week"]);
  assert.equal((await all(b)).find((s) => s.name === "week").body, HEAD + "NEW");
  const again = await post(b, "POST", "owner-skills", sent); assert.equal(again[0], 200, "sent twice: " + JSON.stringify(again[1])); assert.equal((await all(b)).length, 2);
  const now = await of(b, "week"), edit = { name: "week", rev: now.rev };
  let [st, j] = await post(b, "POST", "owner-skills", { name: "week", description: "new", body: "---\nallowed-tools: Bash\n---\nX", edit });
  assert.ok(st >= 400); assert.equal(j.field, "text"); assert.match(j.error, /settings/);
  [st, j] = await post(b, "POST", "owner-skills", { name: "other", description: "d", body: "X", edit }); assert.equal(st, 409); assert.equal(j.exists, true);
  [st, j] = await post(b, "POST", "owner-skills", { name: "clear", description: "d", body: "X", edit }); assert.equal(j.field, "name");
  assert.equal((await post(b, "POST", "owner-skills", { name: "week", description: "A", body: "FIRST", edit }))[0], 200);
  [st, j] = await post(b, "POST", "owner-skills", { name: "week", description: "B", body: "SECOND", edit });
  assert.equal(st, 409); assert.equal(j.changed, true); assert.equal(j.now.text, "FIRST"); assert.match((await all(b)).find((s) => s.name === "week").body, /FIRST$/);
  await W.removeSkill(b, "u1", "week");
  [st, j] = await post(b, "POST", "owner-skills", { name: "week", description: "B", body: "SECOND", edit }); assert.equal(st, 409); assert.equal(j.gone, true); assert.equal((await all(b)).length, 1, "a deleted one doesn't come back by itself");
});

test("SN4 two windows saving at the same moment: one wins and the other is told, for an edit and for a new name", async () => {
  const m = new Map(), b = { // (As the real bucket: a write names the version it read.)
    async get(k) { const o = m.get(k); await new Promise((r) => setTimeout(r, 5)); return o ? { httpEtag: '"' + o.n + '"', text: async () => o.v } : null; },
    async put(k, v, o = {}) { const c = m.get(k), w = o.onlyIf && o.onlyIf.get("if-match"); if (o.onlyIf && (w ? !c || w !== '"' + c.n + '"' : c)) return null; m.set(k, { v: String(v), n: (c ? c.n : 0) + 1 }); return { key: k }; }, async delete(k) { m.delete(k); } };
  assert.ok((await W.saveSkill(b, "u1", { name: "w", description: "d", body: "0" })).ok);
  const rev = (await of(b, "w")).rev;
  const two = await Promise.all(["A", "B"].map((x) => post(b, "POST", "owner-skills", { name: "w", description: "d", body: x, edit: { name: "w", rev } })));
  assert.equal(two.filter((r) => r[0] === 200).length, 1); assert.equal(two.filter((r) => r[1].changed).length, 1);
  const news = await Promise.all(["A", "B"].map((x) => post(b, "POST", "owner-skills", { name: "n", description: "d", body: x })));
  assert.equal(news.filter((r) => r[0] === 200).length, 1); assert.equal(news.filter((r) => r[1].exists).length, 1);
});

test("SN5 what was pressed on a card is kept with the chat: saved under which name, and what was deleted", async () => {
  const b = memBucket(); await W.saveSuggestCard(b, "u1", "c1", { card: "p1", saved: [0], savedAs: { 0: "week" } }).catch(() => null);
  await post(b, "POST", "suggest-cards", { project: "c1", card: "p1", saved: [0], savedAs: { 0: "week", 1: "<b>", x: "no" } }); await post(b, "POST", "suggest-cards", { project: "c1", card: "p1", removed: ["old", "bad name"] });
  const k = (await W.readSuggestCards(b, "u1", "c1")).p1; assert.deepEqual([k.saved, k.savedAs, k.removed], [[0], { 0: "week" }, ["old"]]);
});

/** The tool as a turn runs it: `saved` is what the account has now. */
function tool(saved) {
  const events = [], calls = [];
  const say = async (name, args) => { let said = ""; await C.pluginTool(name, { args, id: "t1", root: "/w", skills: [{ name: "of-folder", description: "F", dir: "/w/.coder/skills/of-folder" }], emit: (e) => { if (e.type === "skills_propose") events.push(e); }, reply: (x) => { said = String(x); }, deps: { envApi: async (q) => { calls.push(q.action); return { ok: true, skills: saved.map((s) => ({ ...s, source: "saved" })) }; } }, canAsk: () => true }); return said; };
  return { events, calls, say };
}
test("SN6 the tool's words lead plain requests to the card, and a file only for this project", () => {
  const t = C.PLUGIN_TOOLS.find((x) => x.function.name === "propose_skills").function, l = C.PLUGIN_TOOLS.find((x) => x.function.name === "list_skills").function;
  for (const w of ["save this as a skill", "make a skill that", "change my weekly-report skill", "delete that skill", ".coder/skills", "Nothing is saved, changed or deleted until"]) assert.ok(t.description.includes(w), w);
  assert.ok(t.parameters.properties.delete && t.parameters.properties.skills.items.properties.replaces && l.parameters.properties.read);
  assert.match(SEARCH_HINTS.propose_skills, /save this as a skill/); assert.match(SEARCH_HINTS.propose_skills, /delete/);
  assert.deepEqual(splitSkill("no settings\n---\nx"), { head: "", text: "no settings\n---\nx", keys: [] });
});

test("SN7 the tool: what goes on the card for a new one, a change, a new name and a delete; what is refused, with the reason", async () => {
  const HEAD = "---\nallowed-tools: Read\n---\n", h = tool([{ name: "week", description: "old", body: HEAD + "Do $ARGUMENTS" }]), S = (name, o = {}) => ({ skills: [{ name, description: "d", instructions: "one\r\ntwo\u0000 \n", ...o }] });
  assert.match(await h.say("propose_skills", S("fresh")), /^ok: the owner now sees a card proposing fresh/);
  assert.deepEqual(h.events[0], { type: "skills_propose", id: "t1", skills: [{ name: "fresh", description: "d", body: "one\ntwo" }] }, "what the card shows is what is kept");
  assert.match(await h.say("list_skills", { read: "/week" }), /settings \(allowed-tools\)[\s\S]*Do \$ARGUMENTS$/);
  assert.match(await h.say("propose_skills", S("later", { replaces: "week" })), /to rename week to later/); assert.equal(h.events[1].skills[0].replaces, "week");
  assert.match(await h.say("propose_skills", { delete: ["week"] }), /to delete week/); assert.deepEqual(h.events[2], { type: "skills_propose", id: "t1", skills: [], remove: [{ name: "week", description: "old" }] });
  for (const [args, re] of [[{}, /1 to 4 skills/], [S("clear"), /own commands/], [S("page-design"), /built-in/], [{ delete: ["a", "b", "c", "d", "e"] }, /1 to 4 names; this has 5/], [{ delete: ["nope"] }, /no saved skill called nope/], [{ delete: ["of-folder"] }, /is a file/], [S("x", { replaces: "nope" }), /no saved skill/], [{ ...S("later", { replaces: "week" }), delete: ["week"] }, /both changed and deleted/]]) assert.match(await h.say("propose_skills", args), new RegExp("^error[\\s\\S]*" + re.source), JSON.stringify(args));
  assert.equal(h.events.length, 3, "nothing refused reaches the person");
});
