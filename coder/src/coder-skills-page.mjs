// CODER'S SKILLS (2026-12-27): the 21 made by Go Farther, there for everybody and on from the start, beside the person's own; and the Skills page's
// addresses, /coder-skills, which answer as the Mates' do (mate-skills.mjs), so one page draws both (public/mate-skills.js).
//
//   GET    /coder-skills                 { skills: [{ id, name, when, by, on, mine, ours?, team?, files, rev, at }], market: [] }
//   POST   /coder-skills                 a new one: { name, when, text, files: [ids] }
//   GET    /coder-skills/<id>            { skill } with its text, its files and `settings`, the names of what its settings block sets
//   PUT    /coder-skills/<id>            the same whole, with the `rev` it was opened with;   DELETE   /coder-skills/<id>
//   POST   /coder-skills/<id>/on         { on }
//   POST   /coder-skills/upload?name=    a file, kept until its skill is saved;   POST /coder-skills/read?name=   a whole skill in a file
//   GET    /coder-skills/<id>/files/<f>  a file
//
// PEOPLE'S SKILLS (2026-12-30, off until SKILL_SUBMIT is "on"): the addresses for sending one's own and for the Marketplace, and what the list says more,
// are those of the Mates' (skill-market-page.mjs). `market` is then what people made for Coder.
//
// An id is gf-<name> (ours), own-<name> (the person's) or team-<name> (the team's).
//
// OURS: the ones built into the agent (BUILTINS, their texts copied here by make-builtin-skills.mjs), the four of SKILL_CATALOG and the seven that
// were plugins (PLUGIN_CATALOG, FROM_PLUGIN). They can only be switched off. What is off is coder/<uid>/skills-off.json, { off: [names] } ("team:<name>" for
// a team's). A person who had installed one of the seven as a plugin keeps that record as it is: its own switch is the skill's, its connectors stay, and it
// shows once, here. Nobody else gets a connector or an automatic command from them.
//
// HOW A SWITCH REACHES THE AGENT: with the owner's skills (coder-plugins.mjs ownerSkills), as { name, off: true } with no text: an agent from before
// leaves out what has no text, today's keeps the name shut, whichever skill has it (container/coder-plugins.mjs withOwnerSkills).
import { sharedFor } from "./team-shared.mjs";
import { getJson, updateJson, StoreError, STORE_TROUBLE } from "./coder-store.mjs";
import { BUILTIN_SKILL_NAMES, splitSkill } from "../container/coder-skill-names.mjs";
import { countAdd, dropFiles, fail, fileIdsIn, fileOut, io, marketFiles, names, readAdds, sendFile, stage, uploadRoute, waitingFiles, unmark } from "./mate-skills.mjs";
import { firstAdd, given, sourceGone, sourceMoved, submitOn } from "./skill-market.mjs";
import { listMore, marketAddresses, openMore, ownAddresses } from "./skill-market-page.mjs";
import { bodyUpTo } from "./host-cloud.mjs";
import { typeOf } from "./mate-skill-read.mjs";
import { PLUGIN_CATALOG, SKILL_CATALOG, SAVED_SKILLS_MAX, cleanSkill, isEnabled, readPlugins, readSavedSkills, removeSkill, saveCopy, saveSkill, setPluginEnabled, skillForForm, skillFileKey, switchSaved, SKILL_FILES } from "./coder-plugins.mjs";
import TEXTS from "./coder-builtin-skills.json" with { type: "json" };

export const GF = "Go Farther";
const offKey = (uid) => "coder/" + uid + "/skills-off.json";
const low = (s) => String(s || "").toLowerCase();
/** The seven that were plugins: the plugin's name → the skill's. */
export const FROM_PLUGIN = Object.freeze({ "code-review": "review-changes", testing: "testing", frontend: "frontend", database: "database", "project-tracking": "project-tracking", monitoring: "monitoring", "docs-writer": "docs-writer" });
/** Whether an installed plugin's record is one of those (one from a marketplace, of the same name, is somebody else's). */
export const isOurs = (p) => !!p && !p.marketplace && Object.hasOwn(FROM_PLUGIN, String(p.name));

/** When to use each, in the page's words. */
const WHEN = {
  batch: "When one change has to be made in many places at once.", simplify: "When the code works and you want it simpler.", run: "When you want to see the app running, or a picture of it.",
  verify: "When you want to be sure a change works in the real app.", "run-skill-generator": "When /run and /verify should remember how your app starts.", "fewer-permission-prompts": "When Coder asks you about the same safe commands again and again.",
  "update-config": "When you want to change Coder’s settings files by saying what you want.", debug: "When something in the chat isn’t working and you want to know why.", dataviz: "When you want a chart, a graph or a dashboard.",
  "workflow-authoring": "When you want a workflow written or changed.", "commit-messages": "When you want a clear message for the changes you’re about to save.", "explain-code": "When you want to understand how a part of the code works.",
  "refactor-safely": "When you want to tidy code without changing what it does.", "security-check": "When you want the changes checked for common security problems.", "review-changes": "When you want the changes reviewed before they are pushed.",
  testing: "When a change needs tests.", frontend: "When a page needs to look right and work for everyone, on phones too.", database: "When the database has to change without losing data.",
  "project-tracking": "When you want an issue from Linear turned into a finished change.", monitoring: "When Sentry shows an error you want fixed.", "docs-writer": "When you want a README, a guide or other documentation.",
};
let ALL = null;
/**
 * Ours, each { name, when, text, builtin? , description, body, plugin?, aliases, commands: [{ name, description, body, aliases }], agents }. The seven's old
 * names, plugin:skill and plugin:command, go on working as other names.
 */
export function ours() {
  if (ALL) return ALL;
  const text = new Map(TEXTS.map((t) => [t.name, t.text])), of = (name, more) => ({ name, when: WHEN[name], aliases: [], commands: [], agents: [], ...more });
  ALL = Object.freeze([
    ...BUILTIN_SKILL_NAMES.filter((n) => text.has(n)).map((n) => of(n, { builtin: true, text: text.get(n) })),
    ...SKILL_CATALOG.map((s) => of(s.name, { text: s.body, description: s.description, body: s.body })),
    ...PLUGIN_CATALOG.map((p) => { const s = p.skills[0]; return of(FROM_PLUGIN[p.name], { text: s.body, description: s.description, body: s.body, plugin: p.name, aliases: [p.name + ":" + s.name], commands: p.commands.map((c) => ({ name: c.name, description: c.description, body: c.body, aliases: [p.name + ":" + c.name] })), agents: p.agents }); }),
  ]);
  return ALL;
}
const one = (name) => ours().find((s) => s.name === low(name)) || null;

/** What is off, as it was chosen: names, and "team:<name>". */
export async function readOff(bucket, uid) { const v = await getJson(bucket, offKey(uid), null); return new Set((v && Array.isArray(v.off) ? v.off : []).filter((x) => typeof x === "string")); }
const writeOff = (bucket, uid, name, off) => updateJson(bucket, offKey(uid), (v) => { const l = v && Array.isArray(v.off) ? v.off : []; return l.includes(name) === off ? undefined : { ...(v || {}), off: off ? [...l, name].slice(-500) : l.filter((x) => x !== name) }; }, { fallback: null, tries: 12 });
/** Whether one of ours is on: the switch of the plugin it was, when that is still installed, else what was chosen here. */
const isOn = (s, off, plugins) => { const p = s.plugin && plugins.find((x) => isOurs(x) && x.name === s.plugin); return p ? isEnabled(p) : !off.has(s.name); };
/** One of ours switched. → { ok, on } or { error }. */
export async function setOurs(bucket, uid, name, on) {
  const s = one(name); if (!s) return { error: "No skill has that name." };
  if (s.plugin && (await readPlugins(bucket, uid)).some((p) => isOurs(p) && p.name === s.plugin)) { const r = await setPluginEnabled(bucket, uid, s.plugin, on); if (r.error) return r; }
  await writeOff(bucket, uid, s.name, !on);
  return { ok: true, on };
}
/**
 * Ours as they go to the agent: `skills`, the ones that are on whose text it doesn't have (with their commands), and { name, off: true } for each that is off;
 * `agents`, their helpers. `taken`: the names of the person's own and the team's skills, which come first.
 */
export async function oursForAgent(bucket, uid, { plugins, taken = new Set(), commands = true }) {
  const off = await readOff(bucket, uid), skills = [], agents = [];
  for (const s of ours()) {
    const on = isOn(s, off, plugins), parts = [s, ...(commands ? s.commands : [])].filter((x) => !taken.has(x.name));
    for (const x of parts) { if (!on) skills.push({ name: x.name, off: true, ours: true, ...(x === s ? {} : { of: s.name }), ...(x.aliases.length ? { aliases: x.aliases } : {}) }); else if (x.body) skills.push({ name: x.name, description: x.description, body: x.body, source: "plugin go-farther", ours: true, ...(s.plugin ? { was: s.plugin } : {}), ...(x.aliases.length ? { aliases: x.aliases } : {}), ...(x === s ? {} : { command: true }) }); }
    for (const a of s.agents) agents.push({ plugin: s.plugin, id: s.plugin, enabled: on, file: a.file, text: a.text });
  }
  return { skills, agents, off };
}
export const teamSkillOff = (off, name) => off.has("team:" + low(name));

// ── THE PAGE'S ──
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const GONE = "That skill isn’t there any more.", full = () => "You have " + SAVED_SKILLS_MAX + " skills of your own, the most there can be. Delete one first.";
const oursOut = (s, on) => ({ id: "gf-" + s.name, name: s.name, when: s.when, by: GF, mine: false, ours: true, on, at: 0, files: 0, rev: "" });
const ownOut = (s, who) => ({ id: "own-" + low(s.name), name: s.name, when: s.description, by: s.by || who.me, mine: !s.from, ...(s.from ? { from: s.from, reviewed: s.edited !== true, edited: s.edited === true } : {}), on: s.off !== true, at: s.at || 0, files: (s.files || []).length, rev: skillForForm(s).rev });
const teamOut = (s, off, who) => ({ id: "team-" + low(s.name), name: s.name, when: s.description, by: who.team, mine: false, team: true, on: !teamSkillOff(off, s.name), at: 0, files: 0, rev: "" });
async function teamSkills(bucket, uid) { const s = await sharedFor(bucket, uid); return s ? s.skills.filter((x) => x && x.on !== false).map(cleanSkill).filter(Boolean) : []; }

/** Every /coder-skills address, signed in; null when the path is not one. */
export async function handleCoderSkills(request, bucket, user, parts, { now = Date.now(), env = null, check } = {}) {
  if (parts[0] !== "coder-skills") return null;
  if (!bucket) return json({ error: "storage is not available" }, 503);
  try { return await routes(request, bucket, user, parts, now, env, check); } catch (e) { if (e instanceof StoreError) return json({ error: STORE_TROUBLE, retry: true }, 503); throw e; }
}
async function routes(request, bucket, user, parts, now, env, check) {
  const m = request.method, uid = user.id, what = parts[2] || "", none = () => json({ error: "not found" }, 404), method = () => json({ error: "method" }, 405);
  let id = ""; try { id = low(decodeURIComponent(parts[1] || "")); } catch { return none(); }
  const say = (r, more = {}) => { const { status = 400, ...rest } = r; return r.error ? json(rest, status) : json({ ok: true, ...more }); };
  const body = async () => { const b = await bodyUpTo(request, 1_000_000); if (!b) return fail("That is too much for one skill. Shorten the instructions.", 413); try { const v = JSON.parse(new TextDecoder().decode(b)); if (v && typeof v === "object" && !Array.isArray(v)) return { v }; } catch { /* said below */ } return fail("That could not be read. Try again."); };
  if (id === "upload" || id === "read") { if (parts.length !== 2) return none(); if (m !== "POST") return method(); return uploadRoute(request, bucket, uid, id, now, SKILL_FILES, true); }

  const who = () => names(bucket, uid, user);
  /** Saved: a new one, or `was` changed. */
  const save = async (was) => {
    const b = await body(); if (b.error) return say(b); const v = b.v, ids = fileIdsIn(v); if (ids.error) return say(ids);
    if (["name", "when", "text"].some((k) => v[k] !== undefined && typeof v[k] !== "string")) return say(fail("That could not be read. Try again."));
    const text = String(v.text || "").trim(), name = String(v.name || "").trim().replace(/^\//, ""); if (!name) return say(fail("Give it a name.", 400, { field: "name" })); if (!text) return say(fail("Write the instructions.", 400, { field: "text" }));
    const waiting = await waitingFiles(bucket, uid, ids.ids || [], now, SKILL_FILES), description = String(v.when || "").trim();
    const r = await saveSkill(bucket, uid, { name, description, body: text, fresh: !was, ...(ids.ids ? { files: ids.ids, waiting } : {}), ...(was ? { edit: { name: was, rev: String(v.rev || "") } } : {}) }, now);
    if (!r.ok) return say({ ...r, was: undefined, now: undefined, status: r.gone ? 404 : r.exists || r.changed || r.taken ? 409 : r.status || 400, ...(/the most there can be/.test(r.error) ? { error: full() } : r.exists ? { error: "You already have a skill called " + name + ". Pick another name." } : {}) });
    await unmark(bucket, uid, waiting.keys(), SKILL_FILES);
    // (Its id is its name: one that was sent to the Marketplace is found by the new one.)
    if (was && low(was) !== low(r.skill.name) && !user.place) await sourceMoved(bucket, "coder", uid, "own-" + low(was), "own-" + low(r.skill.name), now).catch(() => {});
    return json({ ok: true, skill: ownOut(r.skill, await who()) });
  };
  /** A copy of a person's skill put in the list, or a copy made its newer version (`over`). */
  const copy = async (g, o) => {
    const files = await marketFiles(bucket, g); if (!files) return say(fail("This skill can’t be added just now. Try again later.", 409)); const put = await stage(bucket, uid, files, now, SKILL_FILES); if (put.error) return say(put);
    // (Not known whether it was kept: its files stay, and are cleaned in a day if no skill has them.)
    const r = await saveCopy(bucket, uid, g, put.files, o, now); if (!r.ok || r.already) await dropFiles(bucket, uid, put.files, now, SKILL_FILES); if (!r.ok) return say({ ...r, status: r.gone ? 404 : 409 }); await unmark(bucket, uid, put.files.map((f) => f.id), SKILL_FILES);
    if (!r.already && !o.over && (await firstAdd(bucket, user.person || uid, g).catch(() => false))) await countAdd(bucket, g.id, now);
    return json({ ok: true, skill: ownOut(r.skill, await who()), ...(r.already ? { already: true } : {}) });
  };
  if (!id) {
    if (m === "POST") return save(""); if (m !== "GET") return method();
    const [saved, team, off, plugins, w] = await Promise.all([readSavedSkills(bucket, uid), teamSkills(bucket, uid), readOff(bucket, uid), readPlugins(bucket, uid), who()]);
    const have = new Set(saved.map((s) => low(s.name))), theirs = team.filter((s) => !have.has(low(s.name))); for (const s of theirs) have.add(low(s.name));
    const adds = submitOn(env) ? await readAdds(bucket, now) : {}, sid = (s) => "own-" + low(s.name), more = await listMore(env, bucket, user, "coder", { has: saved.filter((s) => s.from).map((s) => ({ ...s, id: sid(s) })), adds, own: new Map(saved.filter((s) => !s.from).map((s) => [sid(s), s.at])), who: w, now }), also = (s) => { const sent = more && more.sent(sid(s)); return { ...(sent ? { sent } : {}), ...(more && more.update(sid(s)) ? { update: true } : {}) }; };
    return json({ ok: true, upload: true, skills: [...saved.map((s) => ({ ...ownOut(s, w), ...also(s) })), ...theirs.map((s) => teamOut(s, off, w)), ...ours().filter((s) => !have.has(s.name)).map((s) => oursOut(s, isOn(s, off, plugins)))], market: more ? more.market : [], ...(more ? more.more : {}) });
  }
  if (id === "market") {
    const p = await marketAddresses({ request, env, bucket, user, side: "coder", parts, now, added: async () => new Set((await readSavedSkills(bucket, uid)).map((s) => s.from)), add: async (g) => copy(g, {}) }); return p || none();
  }
  // (Sent to the Marketplace, taken back, removed from it: skill-market-page.mjs.)
  const whose = async () => { const s = id.startsWith("own-") ? (await readSavedSkills(bucket, uid)).find((x) => "own-" + low(x.name) === id) : null; return s ? { source: id, name: s.name, when: s.description, text: s.body, files: s.files || [], theirs: !!s.from } : null; };
  { const p = await ownAddresses({ request, env, bucket, user, side: "coder", parts, now, own: whose, bytes: async (f) => { const o = await io("read", f.id, bucket.get(skillFileKey(uid, f.id))); return o ? new Uint8Array(await io("read", f.id, o.arrayBuffer())) : null; }, check }); if (p) return p; }
  if (parts.length === 3 && what === "update" && submitOn(env)) {
    if (m !== "POST") return method(); const b = await body(); if (b.error) return say(b); const s = (await readSavedSkills(bucket, uid)).find((x) => x.from && "own-" + low(x.name) === id), g = s ? await given(bucket, s.from, "coder") : null; if (!s) return json({ error: GONE }, 404);
    return g ? copy(g, { over: s.name, evenEdited: b.v.over === true }) : json({ error: "That skill isn’t in the Marketplace any more. Your copy stays as it is." }, 404);
  }
  const k = /^(gf|own|team)-(.+)$/.exec(id), name = k ? k[2] : ""; if (!k) return json({ error: GONE }, 404);
  const own = k[1] === "own" ? (await readSavedSkills(bucket, uid)).find((s) => low(s.name) === name) : null, team = k[1] === "team" ? (await teamSkills(bucket, uid)).find((s) => low(s.name) === name) : null, our = k[1] === "gf" ? one(name) : null;
  if (!own && !team && !our && !(k[1] === "own" && m === "PUT")) return json({ error: GONE }, 404);
  if (parts.length === 3 && what === "on") {
    if (m !== "POST") return method(); const b = await body(); if (b.error) return say(b); const on = b.v.on; if (typeof on !== "boolean") return json({ error: "Say on or off." }, 400);
    if (our) { const r = await setOurs(bucket, uid, name, on); return r.error ? json({ error: r.error }, 409) : json({ ok: true, on }); }
    if (team) { await writeOff(bucket, uid, "team:" + name, !on); return json({ ok: true, on }); }
    const r = await switchSaved(bucket, uid, name, on); return r ? json({ ok: true, on }) : json({ error: GONE }, 404);
  }
  if (parts.length === 4 && what === "files") {
    if (m !== "GET") return method(); const f = own && (own.files || []).find((x) => x.id === parts[3]), o = f ? await io("read", f.id, bucket.get(skillFileKey(uid, f.id))) : null;
    return o ? sendFile(f.name, typeOf(f.name), await io("read", f.id, o.arrayBuffer())) : json({ error: "That file isn’t there any more." }, 404);
  }
  if (parts.length !== 2) return none();
  if (m === "GET") {
    if (own) { const f = skillForForm(own); return json({ ok: true, skill: { ...ownOut(own, await who()), text: f.text, settings: f.settings, files: (own.files || []).map(fileOut), ...(own.from ? {} : await openMore(env, bucket, user, "coder", { source: id, name: own.name, when: own.description, text: own.body, files: own.files || [] }, now)) } }); }
    if (team) return json({ ok: true, skill: { ...teamOut(team, await readOff(bucket, uid), await who()), text: splitSkill(team.body).text, settings: [], files: [] } });
    return json({ ok: true, skill: { ...oursOut(our, isOn(our, await readOff(bucket, uid), await readPlugins(bucket, uid))), text: our.text, settings: [], files: [] } });
  }
  if (m !== "PUT" && m !== "DELETE") return method();
  if (our) return json({ error: "This skill is made by Go Farther. You can switch it off." }, 409);
  if (team) return json({ error: "Your team’s admin looks after this skill." }, 409);
  if (m === "PUT") return save(name);
  const r = await removeSkill(bucket, uid, own.name); if (r.ok && !own.from && !user.place) await sourceGone(bucket, "coder", uid, id, now).catch(() => {}); return r.ok ? json({ ok: true }) : json({ error: GONE }, 404);
}
/** One file's bytes for Coder's agent, which loaded its skill: only of a skill of this account's that is on. */
export async function coderSkillFile(bucket, uid, ask) {
  const a = ask && typeof ask === "object" ? ask : {};
  try {
    const s = (await readSavedSkills(bucket, uid)).find((x) => "own-" + low(x.name) === a.skill && x.off !== true), f = s && (s.files || []).find((x) => x.id === a.file), o = f && (await io("read", f.id, bucket.get(skillFileKey(uid, f.id))));
    return o ? new Response(await io("read", f.id, o.arrayBuffer()), { status: 200, headers: { "content-type": "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" } }) : json({ error: "error: that file is not in one of the owner's skills that are on" }, 404);
  } catch (e) { if (e instanceof StoreError) return json({ error: STORE_TROUBLE, retry: true }, 503); throw e; }
}
