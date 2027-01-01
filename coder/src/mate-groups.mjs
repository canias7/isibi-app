// MATES TOGETHER, IN THE CLOUD (2026-12-25): the Worker's side of group chats and of work one Mate hands another. The rules are
// container/mate-core.mjs's; here they are kept, and turned into ordinary messages to each Mate's own chat, so its computer, cards,
// permissions, waiting line and limits all count as they always do.
//
//   coder/<uid>/gloopy/groups/<group id>.json   a group (mate-core.mjs)
//   coder/<uid>/gloopy/hands.json               { items: [{ id, from, name, to, ask, root, at, tried? }], roots: { root: { n, at } } } hand-overs not taken yet
//   coder/gloopy-mates/<uid>.json               { uid, email } there while something waits to go out: the tick's list
import { getJson, putJson, updateJson } from "./coder-store.mjs";
import { readJson, keysUnder, some } from "./host-cloud.mjs";
import * as M from "../container/mate-core.mjs";
import { noteInChat } from "./gloopy-schedules.mjs";

export const MATES_PREFIX = "coder/gloopy-mates/";
const HOLD_MS = 24 * 60 * 60 * 1000;
/** How long work handed over waits for a Mate that is busy or waits for the person, and how much of it at once. */
const HELD_MS = 30 * HOLD_MS, HANDS_KEPT = 50;
const groupKey = (uid, id) => "coder/" + uid + "/gloopy/groups/" + id + ".json";
const handsKey = (uid) => "coder/" + uid + "/gloopy/hands.json";
const metaKeyOf = (uid, id) => "coder/" + uid + "/" + id + "/meta.json";
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
const change = (bucket, uid, id, fn) => updateJson(bucket, groupKey(uid, id), (g) => { if (!g) return undefined; const n = fn(g); return n === g || !n ? undefined : n; }, { tries: 12 }).then((r) => r.value);
const works = (m) => !!m && (m.status === "running" || !!m.starting);
/** What a chat waits for the person with, or "". */
const needOf = (m) => (m && m.pending ? String(m.pending.kind || "approval") : m && m.waiting ? String(m.waiting) : "");
const LATER = [0, 409, 429, 502, 503];

/** Mate's own API, as this person: → { status, ...body }. `coder(request, who)`. */
async function ask(coder, who, path, body) {
  const res = await coder(new Request("https://gofarther.dev/api/coder/projects/" + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}), who).catch(() => null);
  return { ...((res && (await res.json().catch(() => null))) || {}), status: res ? res.status : 0 };
}
const watch = (bucket, who) => putJson(bucket, MATES_PREFIX + who.id + ".json", { uid: who.id, email: who.email });
export async function readGroups(bucket, uid) {
  return (await Promise.all((await keysUnder(bucket, "coder/" + uid + "/gloopy/groups/")).map((o) => getJson(bucket, o.key, null)))).filter((g) => g && M.GROUP_ID.test(String(g.id))).sort((a, b) => (b.at || 0) - (a.at || 0));
}

/** How a member's turn went, from its own chat's record: what mate-core's memberDone takes. */
const doneOf = (m, name, hands = []) => ({ who: m.id, name, turn: Number(m.turn) || 0, state: m.status === "stopped" ? "stopped" : m.status === "idle" ? "done" : "failed", text: String(m.summary || ""), need: needOf(m), hands });

/**
 * THE GROUP GOES ON: whoever is to speak begins, once whoever speaks has ended. Asked for at each look of the page, at each turn's end
 * and every minute by the host's tick; any number of these at once do no harm (each turn has one `mid`, taken once). Answers the
 * group as it is then, with `held`: why the next one can't begin yet.
 */
export async function moveGroup(bucket, coder, who, id, mates) {
  const uid = who.id, nameOf = (x) => (mates.find((m) => m.id === x) || { name: "A Mate that was deleted" }).name;
  const still = (mid, fn) => change(bucket, uid, id, (x) => (x.now && x.now.mid === mid ? fn(x) : x));
  let g = await getJson(bucket, groupKey(uid, id), null), held = "", looked = false;
  for (let i = 0; g && i < 12; i++) {
    if (!g.now) {
      if (!g.queue.length) break;
      g = await change(bucket, uid, id, (x) => M.takeNext(x, "group-" + crypto.randomUUID().slice(0, 18)));
      continue;
    }
    const at = g.now, m = await getJson(bucket, metaKeyOf(uid, at.to), null), mine = !!m && !!m.group && m.group.mid === at.mid;
    if (!m) { g = await still(at.mid, (x) => M.passOver(x, at.to, "That Mate was deleted.")); continue; }
    if (works(m) && (mine || at.turn)) {
      // (Asking for its own state is what saves its end, which tells the group.)
      if (looked) break;
      looked = true;
      await ask(coder, who, at.to + "/state?since=1000000000");
      g = await getJson(bucket, groupKey(uid, id), null);
      continue;
    }
    if (at.turn) { g = await still(at.mid, (x) => M.memberDone(x, doneOf(m, nameOf(at.to)))); continue; }
    if (!works(m) && needOf(m)) { g = await still(at.mid, (x) => M.passOver(x, at.to, nameOf(at.to) + " still waits for your answer in its own chat.")); continue; }
    const upTo = Number((g.events.at(-1) || {}).at) || 0, files = M.unread(g, at.to).flatMap((e) => e.files || []).map((f) => f.id).slice(-4);
    const r = await ask(coder, who, at.to + "/message", { text: M.groupWords(g, mates.filter((x) => g.members.includes(x.id)), at.to), mid: at.mid, ...(files.length ? { files } : {}), fromGroup: { id, name: g.name, mid: at.mid, by: at.by || "", used: g.used } });
    if (r.status === 200 && r.project && !r.queued) {
      g = await change(bucket, uid, id, (x) => M.begun(x, at.mid, Number(r.project.turn) || 0, upTo));
      // (Stopped, or the group deleted, while it was starting.)
      if (!g || !g.now || g.now.mid !== at.mid) { const cur = await getJson(bucket, metaKeyOf(uid, at.to), null); if (works(cur) && cur.group && cur.group.mid === at.mid) await ask(coder, who, at.to + "/stop", {}); }
      break;
    }
    if (r.waiting === true || LATER.includes(r.status)) { held = works(m) ? "busy" : String(r.why || "offline"); break; }
    g = await still(at.mid, (x) => M.passOver(x, at.to, String(r.error || nameOf(at.to) + " could not begin.").slice(0, 300)));
  }
  return { group: g, held };
}

/** A member's turn ended (its own chat's state just saved it): `meta` as saved, with the group it spoke in; `result` its machine's. */
export async function groupTold(bucket, uid, meta, at, name, result) {
  if (!at || !M.GROUP_ID.test(String(at.id))) return;
  const hands = (result && Array.isArray(result.handOvers) ? result.handOvers : []).filter((h) => h && typeof h.to === "string").slice(0, M.MEMBERS_MAX), emoji = M.oneEmoji(result && result.reacted);
  await change(bucket, uid, at.id, (g) => {
    if (!g.members.includes(meta.id)) return { ...g, now: g.now && g.now.to === meta.id ? null : g.now };
    // (Its turn there, or the end of one that waited for the person; not one the person stopped in the group.)
    if (!(g.now && g.now.mid === at.mid) && !(g.waits || {})[meta.id]) return g;
    return M.memberDone(emoji ? M.reactIn(g, { by: meta.id, emoji }) : g, doneOf(meta, name, hands));
  }).catch(() => {});
}

// ── HAND-OVERS OUTSIDE A GROUP ──
const cleanHands = (d) => ({ items: d && Array.isArray(d.items) ? d.items : [], roots: d && d.roots && typeof d.roots === "object" ? d.roots : {} });
/** How many hand-overs are left for what the person's message (or schedule) `root` set going. */
export async function handsLeft(bucket, uid, root) { const d = cleanHands(await getJson(bucket, handsKey(uid), null)); return Math.max(0, M.HANDS_MAX - (Number((d.roots[root] || {}).n) || 0)); }
/** What a Mate handed over in its turn, kept to be sent; → how many. `mates`: the account's, [{ id, name }]. */
export async function keepHands(bucket, who, meta, name, root, list, mates, now = Date.now()) {
  const l = (Array.isArray(list) ? list : []).filter((h) => h && h.to !== meta.id && mates.some((m) => m.id === h.to) && typeof h.ask === "string" && h.ask.trim());
  if (!l.length) return 0;
  let kept = 0, over = [];
  await updateJson(bucket, handsKey(who.id), (was) => {
    const d = cleanHands(was), roots = Object.fromEntries(Object.entries(d.roots).filter(([, r]) => now - Number(r.at) < 7 * HOLD_MS)), n = Number((roots[root] || {}).n) || 0;
    const all = l.slice(0, Math.max(0, M.HANDS_MAX - n)), add = all.slice(0, Math.max(0, HANDS_KEPT - d.items.length)); kept = add.length; over = all.slice(kept);
    return { items: [...d.items, ...add.map((h) => ({ id: newId(), from: meta.id, name, to: h.to, ask: h.ask.slice(0, M.TEXT_MAX), root, at: now }))], roots: { ...roots, [root]: { n: n + kept, at: now } } };
  });
  if (kept) await watch(bucket, who);
  for (const h of over) await dropped(bucket, who.id, { ...h, from: meta.id, name }, (mates.find((m) => m.id === h.to) || {}).name, "Too much handed over is waiting already.", now);
  return kept;
}
/** Work handed over that will not be done: said in the chat of the one that handed it over, and of the one it was for. */
async function dropped(bucket, uid, h, to, why, now = Date.now()) {
  const text = "What " + M.oneLine(h.name, 40) + " handed to " + M.oneLine(to || "another Mate", 40) + " was not done: “" + M.oneLine(h.ask, 200) + "”. " + why + " Ask again if you still want it.";
  for (const id of new Set([h.from, h.to])) if (await getJson(bucket, metaKeyOf(uid, id), null)) await noteInChat(bucket, uid, text, now, id).catch(() => {});
}
/**
 * What was handed over goes to each one's chat, when that Mate is free. While it works or waits for the person, the work waits too; once it is free
 * and still can't begin (its computer is off, the plan's limit), for a day more. What is let go is said in the chat. (2026-12-29.)
 */
async function sendHands(bucket, coder, who, mates, now = Date.now()) {
  const nameOf = (id) => (mates.find((x) => x.id === id) || {}).name;
  const take = (id) => updateJson(bucket, handsKey(who.id), (d) => { const c = cleanHands(d); return c.items.some((x) => x.id === id) ? { ...c, items: c.items.filter((x) => x.id !== id) } : undefined; });
  for (const h of cleanHands(await getJson(bucket, handsKey(who.id), null)).items) {
    const m = await getJson(bucket, metaKeyOf(who.id, h.to), null);
    const drop = async (why) => { if ((await take(h.id)).wrote) await dropped(bucket, who.id, h, nameOf(h.to), why, now); };
    if (!m) { await drop("That Mate was deleted."); continue; }
    if (works(m) || needOf(m)) { if (now - Number(h.at) > HELD_MS) await drop("It waited 30 days for " + (nameOf(h.to) || "that Mate") + " to be free."); continue; }
    const r = await ask(coder, who, h.to + "/message", { text: M.mateWords(h.name, h.ask), mid: "hand-" + h.id, fromMate: { id: h.from, name: h.name, root: h.root } });
    if (r.status === 200) { await take(h.id); break; } // (One computer: the others wait for it.)
    // (The plan's limit, 402, ends by itself: it waits its day like the others.)
    if (!(r.waiting === true || r.status === 402 || LATER.includes(r.status))) { await drop(String(r.error || "It could not begin.").replace(/([^.!?])$/, "$1.").slice(0, 300)); continue; }
    if (!h.tried) await updateJson(bucket, handsKey(who.id), (d) => { const c = cleanHands(d); return c.items.some((x) => x.id === h.id && !x.tried) ? { ...c, items: c.items.map((x) => (x.id === h.id ? { ...x, tried: now } : x)) } : undefined; });
    else if (now - Number(h.tried) > HOLD_MS) await drop((nameOf(h.to) || "That Mate") + " could not begin for a day" + (r.error ? ": " + String(r.error).replace(/[.\s]*$/, "").slice(0, 300) : "") + ".");
  }
}
/** Everything of this account's that waits goes on; → whether something still does. */
export async function movePerson(bucket, coder, who, mates) {
  if (!(await getJson(bucket, MATES_PREFIX + who.id + ".json", null))) return false;
  await sendHands(bucket, coder, who, mates);
  let open = cleanHands(await getJson(bucket, handsKey(who.id), null)).items.length > 0;
  for (const g of (await readGroups(bucket, who.id)).filter((x) => x.now || x.queue.length)) { const r = await moveGroup(bucket, coder, who, g.id, mates); if (r.group && (r.group.now || r.group.queue.length)) open = true; }
  if (!open) await bucket.delete(MATES_PREFIX + who.id + ".json").catch(() => {});
  return open;
}
/** Every minute, from the host's tick. */
export async function matesTick(bucket, coder, { only }) {
  let n = 0;
  const matesOf = async (who) => { const r = await coder(new Request("https://gofarther.dev/api/coder/gloopy/chats"), who); if (r.status !== 200) throw new Error("no list"); return (await r.json()).chats; };
  await some(await keysUnder(bucket, MATES_PREFIX), async ({ key }) => { const d = await readJson(bucket, key); if (!d || typeof d.uid !== "string") return bucket.delete(key); if (!only(d)) return; n++; const who = { id: d.uid, email: d.email }; await movePerson(bucket, coder, who, await matesOf(who)); });
  return n;
}
/** A deleted Mate leaves its groups, and what was handed to it goes. */
export async function mateGone(bucket, uid, id, name, look = null) {
  for (const g of await readGroups(bucket, uid)) if (g.members.includes(id)) await change(bucket, uid, g.id, (x) => M.changeGroup(x, { members: x.members.filter((m) => m !== id) }, () => name, Date.now(), () => look));
  let lost = []; if (await getJson(bucket, handsKey(uid), null)) await updateJson(bucket, handsKey(uid), (d) => { const c = cleanHands(d); lost = c.items.filter((x) => x.to === id); return { ...c, items: c.items.filter((x) => x.to !== id) }; });
  for (const h of lost) await dropped(bucket, uid, h, name, "You deleted " + M.oneLine(name || "that Mate", 40) + ".");
}

/**
 * /gloopy/groups: GET lists them; POST { name, members } makes one. …/<id>: GET it; POST { name?, members? } changes it; DELETE.
 * …/<id>/message { text, mid?, reply?, files? } · …/<id>/stop · …/<id>/react { at, emoji }. `filesOf()`: the account's files.
 */
export async function groupRoutes({ request, parts, bucket, user, coder, mates, matesNow, goOn, filesOf }) {
  const uid = user.id, id = parts[2] || "", method = request.method, what = parts[3] || "";
  const b = method === "POST" ? await request.json().then((x) => (x && typeof x === "object" ? x : {})).catch(() => ({})) : {};
  const nameOf = (x) => (mates.find((m) => m.id === x) || { name: "A Mate" }).name;
  const gone = () => json({ error: "That group was deleted." }, 404);
  // (A member whose turn goes on while an app asks the person something in its own chat, 2026-12-30: the group says so and points there, as on a computer.)
  // (WHO STILL WAITS, as each one's own chat is now, 2027-01-01: a card closed there another way, by a new message, a scheduled run or its time, went on
  // as "needs your OK" here.)
  const waits = (g) => Object.fromEntries(Object.entries(g.waits || {}).filter(([m]) => mates.some((x) => x.id === m && x.waitsIn === g.id)));
  const asked = (g0) => { const g = { ...g0, waits: waits(g0) }, m = g.now ? mates.find((x) => x.id === g.now.to && x.asking) : null, at = Math.max(((g.events.at(-1) || {}).at || 0) + 1, m ? g.now.at + 1 : 0); return m ? { ...g, waits: { ...(g.waits || {}), [m.id]: "approval" }, events: [...g.events, { at, type: "need", by: m.id, kind: "approval", text: M.needWords(m.name, "approval") }] } : g; };
  const view = (g0, held = "", g = g0 && asked(g0)) => (g ? json({ ok: true, group: { ...M.groupEntry(g, mates), events: g.events, queue: g.queue.map((q) => q.to), now: g.now ? { to: g.now.to, by: g.now.by || "", at: g.now.at, on: !!g.now.turn } : null, waits: g.waits || {}, held } }) : gone());
  const move = async (gid) => { const r = await moveGroup(bucket, coder, user, gid, mates); if (r.group && Object.keys(r.group.waits || {}).length) mates = await matesNow(); return view(r.group, r.held); };
  if (!id) {
    const all = await readGroups(bucket, uid);
    if (method === "GET") return json({ ok: true, groups: all.map((g) => M.groupEntry(asked(g), mates)) });
    if (method !== "POST") return json({ error: "method" }, 405);
    if (all.length >= M.GROUPS_MAX) return json({ error: "You have " + M.GROUPS_MAX + " groups already: delete one first." }, 409);
    const f = M.groupFields(b, mates);
    if (f.error) return json({ error: f.error }, 400);
    const g = M.newGroup("group-" + newId(), f.set);
    await putJson(bucket, groupKey(uid, g.id), g);
    return view(g);
  }
  const g = M.GROUP_ID.test(id) && parts.length <= 4 ? await getJson(bucket, groupKey(uid, id), null) : null;
  if (!g) return gone();
  const halt = async () => { const at = g.now, m = at && (await getJson(bucket, metaKeyOf(uid, at.to), null)); if (works(m) && m.group && m.group.id === id) await ask(coder, user, at.to + "/stop", {}); };
  if (!what) {
    if (method === "GET") return g.now || g.queue.length ? move(id) : view(g);
    if (method === "DELETE") { await bucket.delete(groupKey(uid, id)); await halt(); return json({ ok: true }); }
    if (method !== "POST") return json({ error: "method" }, 405);
    const f = M.groupFields(b, mates, g);
    if (f.error || !Object.keys(f.set).length) return json({ error: f.error || "Give name or members." }, 400);
    const next = await change(bucket, uid, id, (x) => M.changeGroup(x, f.set, nameOf, Date.now(), (m) => (mates.find((y) => y.id === m) || {}).look));
    if (f.set.members && g.now && !f.set.members.includes(g.now.to)) await halt();
    return view(next);
  }
  if (method !== "POST") return json({ error: "method" }, 405);
  if (what === "stop") { const next = await change(bucket, uid, id, (x) => M.stopGroup(x)); await halt(); return view(next); }
  if (what === "react") {
    const emoji = M.oneEmoji(b.emoji);
    if (b.emoji && !emoji) return json({ error: "One emoji." }, 400);
    return view(await change(bucket, uid, id, (x) => M.reactIn(x, { at: Number(b.at) || -1, emoji })));
  }
  if (what !== "message") return json({ error: "not found" }, 404);
  const mid = typeof b.mid === "string" ? b.mid.replace(/[^\w-]/g, "").slice(0, 64) : "", want = (Array.isArray(b.files) ? b.files : []).filter((x) => typeof x === "string").slice(0, 5);
  if (want.length > 4) return json({ error: "At most 4 files with one message." }, 400);
  const kept = want.length ? await filesOf() : [], files = want.map((x) => kept.find((f) => f.id === x)).filter(Boolean).map((f) => ({ id: f.id, name: f.name }));
  if (files.length !== want.length) return json({ error: "One of those files is gone: attach it again." }, 400);
  const text = (typeof b.text === "string" ? b.text.trim() : "") || (files.length ? "(see the attached file" + (files.length > 1 ? "s" : "") + ")" : "");
  if (!text) return json({ error: "Write something first." }, 400);
  if (text.length > M.SAY_MAX) return json({ error: "That message is over " + M.SAY_MAX.toLocaleString("en-US") + " characters." }, 413);
  const here = mates.filter((m) => g.members.includes(m.id));
  if (!here.length) return json({ error: "Everyone left this group. Add a Mate first." }, 409);
  await watch(bucket, user);
  let fresh = null;
  await change(bucket, uid, id, (x) => { const r = M.personSays(x, { text, mid, reply: M.cleanReply(b.reply), files }, here); fresh = r.same ? null : r.group; return r.same ? undefined : r.group; });
  // (The one at work reads it before its next step: mate-core.mjs groupNote.)
  if (fresh && fresh.now) { const at = fresh.now.to, m = await getJson(bucket, metaKeyOf(uid, at), null); if (works(m) && m.group && m.group.id === id) await ask(coder, user, at + "/queue", { group: M.groupNote(fresh, text) }).catch(() => null); }
  return goOn(move(id));
}
