// GLOOPY HANDS CODING TO CODER, IN THE CLOUD (2026-12-24): the Worker's side. Gloopy's computer and Coder's never meet: the tool
// (container/gloopy-coder.mjs) asks here with the running Gloopy job's own pass, and here it becomes ordinary requests of that
// person's to Coder's own API, so Coder's switch, limits, GitHub access, mode and permissions all count as they do for them.
// CODER'S CARDS (2026-12-25): the page shows the one that waits in Gloopy's chat (`card`, handedStates) and sends the person's answer to
// Coder's own /answer route, signed in as them. Gloopy itself has no way to answer one: nothing here takes an answer.
//
//   coder/<uid>/gloopy/coder.json    { items: [{ chat, gloopy, title, at, on, open, turn, hold?, told?, from?, news?, end? }] }  what was handed over
//   coder/gloopy-coder/<uid>.json    { uid, email }  there while something is still open: the tick's list
//
// `hold`: { text, mid, files? } a task or follow-up not taken yet (no machine, or Coder still at work), tried at each tick.
// `from`: what set going the turns whose words Coder's last message carries (a Mate's own `root`); `news`: each outcome it was told of:
// { in: its turn that heard it, said: the line that turn opens with, from, own: the person wrote to Coder there themselves, pages }.
// With these a team's chat knows whose ask an outcome belongs to (messages-ai.mjs). `end`: how it ended, "told" or without a word.
// `on`: Gloopy's turn that asked (for CHAIN_MAX). A chat Gloopy started is the person's own: deleting that Gloopy leaves it.
import { getJson, putJson, updateJson } from "./coder-store.mjs";
import { readJson, keysUnder, some } from "./host-cloud.mjs";
import { parkedOf } from "../container/coder-park.mjs";
import { HANDED_MAX, CHAIN_MAX, TASK_MAX, FILES_MAX, coderAsk, coderReport, reportShown, isOpen, REPORT_MAX, openCard, nowOf, resultOf, stoppedWords } from "../container/gloopy-coder.mjs";
import { fileOf } from "./gloopy-files.mjs";
import { keepAttach } from "./coder-attach.mjs";

export const HANDED_PREFIX = "coder/gloopy-coder/";
export const handedKey = (uid) => "coder/" + uid + "/gloopy/coder.json";
const KEEP = 60, HOLD_MAX_MS = 24 * 60 * 60 * 1000, TELL_MAX_MS = 7 * 24 * 60 * 60 * 1000;
const metaKeyOf = (uid, id) => "coder/" + uid + "/" + id + "/meta.json";
const listOf = (d) => (d && Array.isArray(d.items) ? d.items.filter((x) => x && typeof x.chat === "string") : []);
export const readHanded = async (bucket, uid) => listOf(await getJson(bucket, handedKey(uid), null));
const change = (bucket, uid, fn) => updateJson(bucket, handedKey(uid), (d) => ({ items: fn(listOf(d)).slice(-KEEP) }));
const patch = (bucket, uid, chat, set) => change(bucket, uid, (l) => l.map((x) => (x.chat === chat ? { ...x, ...set } : x)));

/** Coder's own API, as this person. → { status, ...body } */
async function ask(coder, who, path, body, method = "") {
  const res = await coder(new Request("https://gofarther.dev/api/coder/projects" + path, method ? { method } : body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}), who).catch(() => null);
  return { ...((res && (await res.json().catch(() => null))) || {}), status: res ? res.status : 0 };
}

/**
 * HOW ONE OF THEM IS DOING: { state, title, turn, kind?, text? }. A running chat is asked through Coder's own route (which also
 * saves it when it has ended); `kind`: what it needs the person for; `text`: what Coder wrote last, once it is done.
 */
export async function chatState(bucket, coder, who, id, { hold = null, words = false, show = false } = {}) {
  let live = null, meta = await getJson(bucket, metaKeyOf(who.id, id), null), asking = false;
  if (!meta) return { state: "deleted", title: "" };
  if (meta.status === "running") {
    const s = await ask(coder, who, "/" + id + "/state?since=1000000000");
    asking = s.asking === true;
    // (For its bubble: the last steps, with the card that waits; the whole turn when that card is further back.)
    if (show && s.running !== false) {
      const steps = async (since) => (await ask(coder, who, "/" + id + "/state?since=" + since)).events || [], n = Number(s.next) || 0;
      live = await steps(Math.max(0, n - 60));
      if (asking && n > 60 && !openCard(live)) live = await steps(0);
    }
    if (!asking) meta = (await getJson(bucket, metaKeyOf(who.id, id), null)) || meta;
  }
  const out = { title: String(meta.title || meta.name || "").slice(0, 200), turn: Number(meta.turn) || 0 }, parked = parkedOf(meta);
  if (asking || parked || (meta.status !== "running" && meta.waiting)) {
    const card = show ? openCard(live && !parked ? live : await getJson(bucket, "coder/" + who.id + "/" + id + "/events.json", []), parked ? parked.pid : "") : null;
    return { ...out, state: "needs", kind: String((parked && parked.kind) || (card && card.type) || meta.waiting || "permission"), ...(card ? { card } : {}) };
  }
  if (meta.status === "running" || meta.starting) { const now = nowOf(live); return { ...out, state: "working", ...(now ? { now } : {}) }; }
  if (hold) return { ...out, state: "waiting" };
  const evs = await getJson(bucket, "coder/" + who.id + "/" + id + "/events.json", []), list = Array.isArray(evs) ? evs : [];
  let from = list.length - 1;
  while (from > 0 && !(list[from] && ["user", "chatmsg"].includes(list[from].type))) from--;
  const turn = list.slice(from), bad = turn.filter((e) => e && (e.type === "stopped" || e.type === "error")).at(-1), done = turn.filter((e) => e && e.type === "done" && e.text).at(-1);
  // (`own`: the person's own words opened, or came into, what Coder did last.)
  return { ...out, state: bad || !done ? "stopped" : "done", ...(words && turn[0] && turn[0].type === "user" ? { own: true } : {}), ...(words ? { text: String((done && done.text) || [bad && bad.text, stoppedWords(turn)].filter(Boolean).join("\n") || "").slice(0, REPORT_MAX) } : {}), ...(words || show ? resultOf(list) : {}) };
}

/** What is held goes to its chat: "sent", "held", or { error } when that chat will never take it. */
async function deliver(bucket, coder, who, item, name) {
  const st = await chatState(bucket, coder, who, item.chat);
  if (st.state === "deleted") return { error: "that chat was deleted" };
  if (st.state === "needs" || st.state === "working") return "held";
  const r = await ask(coder, who, "/" + item.chat + "/message", { text: item.hold.text, mid: item.hold.mid, fromGloopy: name, ...(item.hold.files ? { files: item.hold.files } : {}) });
  if (r.status === 200) { await patch(bucket, who.id, item.chat, { hold: null, turn: Number(r.project && r.project.turn) || st.turn + 1 }); return "sent"; }
  if (r.waiting === true || [0, 409, 429, 502, 503].includes(r.status)) return "held";
  return { error: String(r.error || "Coder did not take it").slice(0, 300) };
}

/** The files that go with a task, kept with Coder's chat as the person's own attachments there. → { ids } or { error }. */
async function passFiles(bucket, uid, chat, attach) {
  const ids = [];
  for (const f of attach) {
    let name = f.name, bytes = null;
    if (f.id) { const got = await fileOf(bucket, uid, f.id); if (!got) return { error: "one of those files is gone: ask the owner to attach it again" }; name = got.item.name; bytes = await new Response(got.body).arrayBuffer(); }
    else try { bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)); } catch { return { error: "“" + name + "” could not be read" }; }
    const kept = await keepAttach(bucket, uid, chat, { name, bytes });
    if (kept.error) return { error: "“" + name + "”: " + kept.error };
    ids.push(kept.id);
  }
  return { ids };
}

/** The tool's call, from the running job `gloopy` of `who` ({ id, email }). → { ok, … } or { error }. */
export async function askedOfCoder({ bucket, coder, who, gloopy, args, now = Date.now() }) {
  const a = coderAsk(args), uid = who.id;
  if (a.error) return a;
  const all = await readHanded(bucket, uid), mine = all.filter((x) => x.gloopy === gloopy);
  const look = (x, words) => chatState(bucket, coder, who, x.chat, { hold: x.hold, words });
  if (a.op === "state") {
    const want = a.chat ? mine.filter((x) => x.chat === a.chat) : mine.slice(-10);
    if (a.chat && !want.length) return { error: "you started no chat with that id" };
    return { ok: true, chats: await Promise.all(want.map(async (x) => { const s = await look(x, true); return { chat: x.chat, title: s.title || x.title, state: s.state, ...(s.text ? { text: s.text } : {}) }; })) };
  }
  if (a.op === "stop") {
    const had = mine.find((x) => x.chat === a.chat);
    if (!had) return { error: "you started no chat with that id" };
    // (What was not taken yet is taken back; the end is not told as news: the owner asked for it.)
    await patch(bucket, uid, a.chat, { hold: null, open: false, end: "stopped" });
    const s = await chatState(bucket, coder, who, a.chat);
    if (s.state === "deleted") return { error: "the owner deleted that chat" };
    if (isOpen(s.state)) { const r = await ask(coder, who, "/" + a.chat + "/stop", {}); if (r.status !== 200) { await patch(bucket, uid, a.chat, { open: true, end: "" }); return { error: "Coder could not be stopped just now: " + String(r.error || "try again").slice(0, 200) }; } }
    // (With what it had done by then, once its last step is written down: a message it already sent is not sent again. 2026-12-30.)
    let end = s;
    if (isOpen(s.state)) for (let i = 0; i < 6; i++) { end = await chatState(bucket, coder, who, a.chat, { words: true }); if (!isOpen(end.state)) break; await new Promise((r) => setTimeout(r, 400)); }
    return { ok: true, chat: a.chat, title: s.title || had.title, state: "stopped", ...(isOpen(s.state) && end.state === "stopped" && end.text ? { text: end.text } : {}) };
  }
  // NO ENDLESS BACK AND FORTH: what was asked since the person last wrote (or a schedule of theirs ran).
  const gm = (await getJson(bucket, metaKeyOf(uid, gloopy), null)) || {}, turn = Number(gm.turn) || 0;
  const root = String(gm.root || gloopy + ":" + turn);
  const asked = mine.flatMap((x) => (Array.isArray(x.on) ? x.on : [])).filter((n) => n >= (Number(gm.chainFrom) || 0)).length;
  if (asked >= CHAIN_MAX) return { error: "you have asked Coder " + CHAIN_MAX + " times since the owner last wrote: say where things stand and wait for them" };
  const hold = (text, files) => ({ text, mid: "gloopy-" + crypto.randomUUID().slice(0, 18), at: now, ...(files.length ? { files } : {}) });
  let item;
  if (a.op === "start") {
    // (ONE APP, ONE CHAT: a second start under the same name is a change to the first.)
    const same = a.repo ? null : mine.filter((x) => String(x.title).toLowerCase() === a.title.toLowerCase()).at(-1);
    if (same && (await look(same)).state !== "deleted") return { error: "you already have a chat “" + same.title + "” (" + same.chat + "): a change to it goes there with op send. For something new, give it another title" };
    const open = (await Promise.all(all.filter((x) => x.open).map(async (x) => ({ ...x, now: (await look(x)).state })))).filter((x) => isOpen(x.now));
    if (open.length >= HANDED_MAX) return { error: "Coder has " + HANDED_MAX + " of these open already (" + open.map((x) => "“" + x.title + "”").join(", ") + "): wait until one is done, or tell the owner" };
    const made = await ask(coder, who, "", { ...(a.repo ? { repo: a.repo, needPush: true } : { scratch: true }) });
    if (made.status !== 200 || !made.project) return { error: String(made.error || "Coder could not be reached").slice(0, 300) + (made.connect ? ": the owner connects GitHub in Coder" : "") };
    // (Named before its first message, so it is in Coder's list while it waits, and never swept away as an empty chat.)
    const chat = made.project.id;
    await updateJson(bucket, metaKeyOf(uid, chat), (m) => (m ? { ...m, title: a.title, at: now } : undefined));
    const files = await passFiles(bucket, uid, chat, a.attach);
    if (files.error) { await ask(coder, who, "/" + chat, null, "DELETE"); return files; }
    item = { chat, gloopy, title: a.title, at: now, on: [turn], open: true, turn: 1, from: [root], hold: hold(a.task, files.ids) };
    await change(bucket, uid, (l) => [...l, item]);
  } else {
    const had = mine.find((x) => x.chat === a.chat);
    if (!had) return { error: "you started no chat with that id" };
    const s = await look(had);
    if (s.state === "deleted") return { error: "the owner deleted that chat: start a new one if it is still wanted" };
    if (s.state === "needs") return { error: "Coder waits for the owner's own answer in that chat, and only they can give it: its card is in this chat, ask them to answer it there" };
    if (!isOpen(s.state) && (await Promise.all(all.filter((x) => x.open && x.chat !== had.chat).map(look))).filter((x) => isOpen(x.state)).length >= HANDED_MAX) return { error: "Coder has " + HANDED_MAX + " of these open already: wait until one is done" };
    // (What waits goes as one message: past what one may hold, Coder would refuse it all.)
    if (had.hold && had.hold.text.length + 2 + a.message.length > TASK_MAX) return { error: "what already waits for Coder there and this are over " + TASK_MAX + " characters together: say it shorter, or send it once Coder has begun on the rest" };
    if (had.hold && (had.hold.files || []).length + a.attach.length > FILES_MAX) return { error: "what already waits for Coder there and this have over " + FILES_MAX + " files together: send these once Coder has begun on the rest" };
    const files = await passFiles(bucket, uid, had.chat, a.attach);
    if (files.error) return files;
    item = { ...had, title: s.title || had.title, at: now, on: [...(had.on || []), turn].slice(-20), open: true, end: "", turn: s.turn + 1, from: [...new Set([...(had.hold ? had.from || [""] : []), root])], hold: had.hold ? { ...had.hold, text: had.hold.text + "\n\n" + a.message, ...(had.hold.files || files.ids.length ? { files: [...(had.hold.files || []), ...files.ids] } : {}) } : hold(a.message, files.ids) };
    await change(bucket, uid, (l) => [...l.filter((x) => x.chat !== had.chat), item]);
  }
  await putJson(bucket, HANDED_PREFIX + uid + ".json", { uid, email: who.email });
  const d = await deliver(bucket, coder, who, item, String(gm.name || "Mate"));
  if (d.error) { await patch(bucket, uid, item.chat, { open: false, hold: null, end: "failed" }); return { error: d.error }; }
  return { ok: true, chat: item.chat, title: item.title, state: d === "sent" ? "working" : "waiting" };
}

/**
 * For the bubbles in Gloopy's chat: the chats asked about, each { title, state, kind, card, now, pages, pic }. Only this person's own;
 * one that is not there any more is left out (its bubble says it was deleted).
 */
export async function handedStates(bucket, coder, who, ids) {
  const held = new Map((await readHanded(bucket, who.id)).map((x) => [x.chat, x]));
  const want = [...new Set(ids)].filter((x) => /^[a-z0-9][a-z0-9-]{2,40}$/.test(x)).slice(0, 20);
  const got = await Promise.all(want.map(async (id) => {
    const x = held.get(id) || {}, { turn: _turn, ...s } = await chatState(bucket, coder, who, id, { hold: x.hold, show: true });
    return s.state === "deleted" && !held.has(id) ? null : [id, { ...s, title: s.title || x.title || "" }];
  }));
  return Object.fromEntries(got.filter(Boolean));
}

/**
 * EVERY MINUTE, FROM THE HOST'S TICK, with every tab closed: what is held is tried again, and an outcome is given to the Gloopy that
 * asked, as a turn of its own in which it tells the person. A Gloopy that is busy, or waits for the person, gets it later.
 * `free(meta)`: whether that Gloopy can take it now.
 */
export async function handedTick(bucket, coder, { only, free = () => true }, now = Date.now()) {
  const out = { sent: 0, told: 0 };
  await some(await keysUnder(bucket, HANDED_PREFIX), async ({ key }) => {
    const rec = await readJson(bucket, key);
    if (!rec || typeof rec.uid !== "string") { await bucket.delete(key); return; }
    if (!only(rec)) return;
    const who = { id: rec.uid, email: rec.email };
    for (const x of (await readHanded(bucket, who.id)).filter((y) => y.open)) {
      const gone = async (set) => { await patch(bucket, who.id, x.chat, { open: false, hold: null, ...set }); };
      const gm = await getJson(bucket, metaKeyOf(who.id, x.gloopy), null);
      // (That Gloopy was deleted: its Coder chat goes on as the person's own.)
      if (!gm) { await change(bucket, who.id, (l) => l.filter((y) => y.chat !== x.chat)); continue; }
      let s = await chatState(bucket, coder, who, x.chat, { hold: x.hold, words: true });
      if (s.state === "deleted") { await gone({ end: "deleted" }); continue; }
      if (x.hold) {
        const d = await deliver(bucket, coder, who, x, String(gm.name || "Mate"));
        if (d === "sent") { out.sent++; continue; }
        if (!d.error && now - Number(x.hold.at) < HOLD_MAX_MS) continue;
        s = { ...s, state: "failed", own: false, text: d.error || "There was no computer for it for a day." };
      }
      if (isOpen(s.state)) continue;
      if (s.state !== "failed" && s.turn < Number(x.turn)) continue;
      if (now - Number(x.at) > TELL_MAX_MS) { await gone({ end: "late" }); continue; }
      if (!free(gm)) continue;
      const what = { chat: x.chat, title: s.title || x.title, state: s.state };
      const r = await ask(coder, who, "/" + x.gloopy + "/message", { text: coderReport({ ...what, text: s.text, pages: s.pages }), mid: ("coder-" + x.chat + "-" + s.turn + "-" + s.state).slice(0, 64), fromCoder: what });
      if (r.status === 200) {
        const heard = { in: Number(r.project && r.project.turn) || 0, said: reportShown(what), from: x.from || [""], ...(s.own ? { own: true } : {}), pages: (s.pages || []).map((p) => ({ title: p.title, link: p.link, shared: p.shared })) };
        await gone({ told: s.state, end: "told", news: [...(Array.isArray(x.news) ? x.news : []), heard].slice(-5) }); out.told++;
      }
    }
    if (!(await readHanded(bucket, who.id)).some((y) => y.open)) await bucket.delete(key);
  });
  return out;
}
