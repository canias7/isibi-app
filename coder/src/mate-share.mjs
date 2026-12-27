// SHARING A MATE (2026-12-25): a link that gives another person a COPY of how a Mate is set up: its name, icon and job, and the skills
// and schedules its owner picked. Never its chats, memory, files, sign-ins or keys: they are not read here at all. Nothing is added to
// the other person's account until they press Add, and its schedules arrive paused.
//
//   coder-shared/mate-<22>.json        { uid, id, chat, mate: { name, look, job, skills, schedules }, at, updated }   (deleted with the account)
//   coder/<uid>/gloopy/shares.json     { <chat id>: <link id> }
//
// GET    /gloopy/share?chat=<id>     what could go along, and the link there is
// POST   /gloopy/share               { chat, skills: [names], schedules: [ids], mate? } makes the link, or updates it. (`mate`: a Mate on the
//                                    person's computer, whose name, job and schedules only the page has.)
// DELETE /gloopy/share?chat=<id>     the link stops working
// GET    /gloopy/share/<link>        what it holds, for whoever opens it (signed in)
// POST   /gloopy/share/<link>/add    { tz, person, extras? } a copy of it in their account; `extras: true`: only its skills (the page made the Mate here)
import { getJson, putJson, updateJson } from "./coder-store.mjs";
import { readSchedules, changeSchedules, addSchedule, setPaused } from "./gloopy-schedules.mjs";
import { cleanSchedule, okZone, whenWords } from "../container/gloopy-schedule.mjs";
import { GLOOPY_ID, cleanLook, gloopyFields } from "../container/gloopy-chats.mjs";
import { ownSkills, saveSkill, addFromMarket } from "./mate-skills.mjs";
import { cleanFields, nameKey, WHEN_MAX } from "./mate-skill-read.mjs";
import { marketSkill } from "./mate-market.mjs";
import { splitSkill } from "../container/coder-skill-names.mjs";
import { looksSecret } from "../container/mate-core.mjs";

export const LINK_ID = /^mate-[A-Za-z0-9]{22}$/;
export const LINK_GONE = "This link doesn’t work any more: whoever made it deleted it.";
const LINKS_MAX = 50, SKILLS_MAX = 10, PLANS_MAX = 10;
const linkKey = (id) => "coder-shared/" + id + ".json", mineKey = (uid) => "coder/" + uid + "/gloopy/shares.json";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
/** 22 letters nobody can guess (over 125 bits; each byte that would favour some letters is drawn again). */
function newLink() { let s = ""; while (s.length < 22) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 224 && s.length < 22) s += ABC[b % 56]; return "mate-" + s; }

/** What a settings block sets that a line somebody wrote for their own page does not: what may run, and when. */
const SETS = /^[ \t]*["']?(?:(?:dis)?allowed[-_]?tools|hooks|disable[-_]?model[-_]?invocation|user[-_]?invocable|argument[-_]?hint|when[-_]to[-_]use)["']?[ \t]*:/im;
const isSettings = (head) => SETS.test(head) || /[{,][ \t]*["']?(?:(?:dis)?allowed[-_]?tools|hooks)["']?[ \t]*:/i.test(head) || (/^name[ \t]*:/m.test(head) && /^description[ \t]*:/m.test(head));
/** Instructions without the settings blocks at their top. Any other part between two --- lines there (a page to fill in, say) is the person's text and stays. */
function withoutSettings(text) { for (let t = text; ;) { const { head, text: rest } = splitSkill(t); if (!head || !isSettings(head)) return t; t = rest; } }
/**
 * A skill's words without a settings block, which is never passed on nor taken from a link. Its files stay with its owner; one that is as the
 * Marketplace has it says so (`from`), and is added from there with its files. (A link from before 2026-12-26 may hold a longer description.)
 */
function bareSkill(s) {
  if (!s) return null;
  const d = [...String(s.description || "")], when = d.length > WHEN_MAX ? d.slice(0, WHEN_MAX - 1).join("") + "…" : d.join("");
  // (Looked at again once it is clean: a block that hid behind a space or a letter nobody sees goes too.)
  let c; for (let text = withoutSettings(String(s.body || "")), had = null; text !== had; text = withoutSettings(c.text)) { c = cleanFields({ name: s.name, when, text }); if (c.error) return null; had = c.text; }
  const m = marketSkill(s.from), same = m && m.name === c.name && m.when === c.when && m.text === c.text;
  return { name: c.name, description: c.when, body: c.text, ...(same ? { from: m.id } : {}) };
}
/** A schedule as a link holds it: what and when, with no zone, owner or history. */
function barePlan(x) {
  const c = cleanSchedule({ ...x, tz: "UTC", until: undefined, ...(x && x.every === "hours" ? { anchor: 0 } : {}) });
  if (!c || !c.every) return null;
  const { tz: _t, anchor: _a, ...rest } = c; return { ...rest, when: whenWords(c) };
}
/** What a link may hold, from anything: { mate } or { error }. */
export function cleanMate(raw) {
  const x = raw && typeof raw === "object" ? raw : {}, f = gloopyFields({ name: x.name, job: x.job || "" });
  if (f.error || !f.set.name) return { error: f.error || "It needs a name." };
  const look = cleanLook(x.look), skills = (Array.isArray(x.skills) ? x.skills : []).slice(0, SKILLS_MAX).map(bareSkill).filter(Boolean), schedules = (Array.isArray(x.schedules) ? x.schedules : []).slice(0, PLANS_MAX).map(barePlan).filter(Boolean);
  // (A key or a password in the words themselves: the link is not made, and it says where.)
  const bad = looksSecret(f.set.name + "\n" + (f.set.job || "")) ? "Its job" : (skills.find((s) => looksSecret(s.description + "\n" + s.body)) || {}).name || (schedules.find((s) => looksSecret(s.name + "\n" + s.task)) || {}).name;
  if (bad) return { error: (bad === "Its job" ? bad : "“" + bad + "”") + " looks like it holds a password or a key. Take it out first, or leave that part off." };
  return { mate: { name: f.set.name, look, job: f.set.job || "", skills, schedules } };
}

/** `chats`: the account's Mates' records; `coder(request, who)`: the API as this person; `shut(uid)`: what was shared from there is over (a team that is gone, or whose owner stopped it). */
export async function shareRoutes({ request, parts, bucket, user, chats, coder, origin, shut = async () => false }) {
  const uid = user.id, method = request.method, url = new URL(request.url), id = parts[2] || "";
  const b = method === "POST" ? await request.json().then((x) => (x && typeof x === "object" ? x : {})).catch(() => ({})) : {};
  const out = (rec) => (rec ? { id: rec.id, url: origin + "/?mate=" + rec.id, at: rec.at, updated: rec.updated, mate: rec.mate } : null);
  if (!id) {
    const chat = String((method === "POST" ? b.chat : url.searchParams.get("chat")) || "").slice(0, 80), here = /^local-[\w-]{1,70}$/.test(chat), g = here ? null : chats.find((c) => c.id === chat);
    if (!here && !g) return json({ error: "That Mate was deleted." }, 404);
    const mine = (await getJson(bucket, mineKey(uid), null)) || {}, was = mine[chat] ? await getJson(bucket, linkKey(mine[chat]), null) : null;
    if (method === "DELETE") { await dropLink(bucket, uid, chat); return json({ ok: true, link: null }); }
    const saved = (await ownSkills(bucket, uid)).map((s) => ({ name: s.name, description: s.when, body: s.text, from: s.from, files: s.files.length })), plans = here ? [] : (await readSchedules(bucket, uid)).items.filter((x) => (x.chat || GLOOPY_ID) === chat && x.every);
    if (method === "GET") {
      // (Turned on at first: what its job names, or what it has used in this chat.)
      const seen = new Set(here ? [] : (await getJson(bucket, "coder/" + uid + "/" + chat + "/events.json", [])).filter((e) => e && e.type === "bash" && e.tool === "skill").map((e) => nameKey(e.command))), job = String((g && g.job) || "").toLowerCase();
      return json({ ok: true, skills: saved.map((s) => { const c = bareSkill(s); return c && { ...c, ...(s.files && !c.from ? { files: s.files } : {}) }; }).filter(Boolean).map((s) => ({ ...s, used: seen.has(nameKey(s.name)) || job.includes(s.name.toLowerCase()) })), schedules: plans.map((x) => ({ id: x.id, ...barePlan(x) })).filter((x) => x.name), link: out(was) });
    }
    if (method !== "POST") return json({ error: "method" }, 405);
    const wants = (l) => (Array.isArray(l) ? l.map(String) : []), from = here ? (b.mate && typeof b.mate === "object" ? b.mate : {}) : g;
    const c = cleanMate({ name: from.name === "Gloopy" && chat === GLOOPY_ID ? "Mate" : from.name, look: from.look, job: from.job, skills: saved.filter((s) => wants(b.skills).includes(s.name)), schedules: here ? from.schedules : plans.filter((x) => wants(b.schedules).includes(x.id)) });
    if (c.error) return json({ error: c.error }, 400);
    // (Said, never cut off the end.)
    if (new Set(wants(b.skills)).size > SKILLS_MAX || new Set(wants(b.schedules)).size > PLANS_MAX) return json({ error: "A link holds at most " + PLANS_MAX + " schedules and " + SKILLS_MAX + " skills. Switch some off." }, 400);
    if (!was && Object.keys(mine).length >= LINKS_MAX) return json({ error: "You share " + LINKS_MAX + " Mates already: delete a link first." }, 409);
    // (The link's name is taken first, by one writer: pressed twice at once, both make the same link, and none is left that nobody can stop.)
    let link = was ? was.id : ""; if (!was) { const mint = newLink(); await updateJson(bucket, mineKey(uid), (m) => { const had = m && m[chat]; if (had && had !== mine[chat]) { link = had; return undefined; } link = mint; return { ...(m || {}), [chat]: mint }; }); }
    const now = Date.now(), rec = { uid, id: link, chat, mate: c.mate, at: was ? was.at : now, updated: now };
    await putJson(bucket, linkKey(rec.id), rec);
    return json({ ok: true, link: out(rec) });
  }
  const rec = LINK_ID.test(id) ? await getJson(bucket, linkKey(id), null) : null, c = rec && rec.id === id && !(await shut(rec.uid)) ? cleanMate(rec.mate) : null;
  if (!c || !c.mate) return json({ error: LINK_GONE }, 404);
  if (parts.length === 3 && method === "GET") return json({ ok: true, mate: c.mate, mine: rec.uid === uid });
  if (parts.length !== 4 || parts[3] !== "add" || method !== "POST") return json({ error: "not found" }, 404);
  let project = null;
  if (b.extras !== true) {
    const res = await coder(new Request("https://gofarther.dev/api/coder/gloopy/chats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: c.mate.name, job: c.mate.job, look: c.mate.look, person: typeof b.person === "string" ? b.person : "" }) }), user), d = await res.json().catch(() => ({}));
    if (res.status !== 200 || !d.project) return json({ error: d.error || "It could not be added. Try again." }, res.status === 200 ? 500 : res.status);
    project = d.project;
  }
  // (A skill of the person's own by the same name stays as it is.)
  const kept = [], full = []; for (const s of c.mate.skills) { const r = await (s.from ? addFromMarket(bucket, uid, s.from) : saveSkill(bucket, uid, "", { name: s.name, when: s.description, text: s.body })).catch(() => ({ error: "storage" })); if (r.error || r.already) (r.exists || r.already ? kept : full).push(s.name); }
  let late = 0;
  if (project && c.mate.schedules.length) {
    const tz = okZone(b.tz) ? b.tz : "UTC";
    await changeSchedules(bucket, uid, user.email, (data) => { late = 0; for (const s of c.mate.schedules) try { setPaused(data, addSchedule(data, { ...s, tz, ...(s.every === "hours" ? { anchor: Date.now() } : {}) }, Date.now(), project.id).id, true); } catch { late++; } });
  }
  return json({ ok: true, project, kept, full, late });
}
/** A Mate's link stops working: pressed, or the Mate deleted. */
export async function dropLink(bucket, uid, chat) {
  const id = ((await getJson(bucket, mineKey(uid), null)) || {})[chat]; if (!id) return;
  const rec = await getJson(bucket, linkKey(id), null); if (rec && rec.uid === uid) await bucket.delete(linkKey(id));
  await updateJson(bucket, mineKey(uid), (m) => { if (!m || !m[chat]) return undefined; const n = { ...m }; delete n[chat]; return n; });
}
