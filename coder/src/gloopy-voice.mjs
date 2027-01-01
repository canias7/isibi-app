// TALKING WITH A MATE (2026-12-25): the server's part of the voice chat (public/mate-voice.js). The voice is light: it talks, and hands
// real work to the Mate as an ordinary message in the Mate's own chat, so that work has the Mate's memory, tools and Permissions.
//
// THE LINE: the page talks to Grok's live voice straight from the person's device, with a pass that lives two minutes and opens one line
// (voicePass, coder-voice-live.mjs); the key itself never leaves this server. The sound never comes here and is never kept.
//
// ONE TALK FOR AN ACCOUNT, and never one without an end: coder/<uid>/mate-voice/talk.json says which talk is on, since when, and when it
// was last heard of. Another window is told so and may take over (the first one's next word here is answered "moved"). A talk past
// TALK_MAX_MS gets no new line, whatever the page says.
//   POST /voice/mate { op: "start", talk, mate, name, take? } → { limits } or 409 { busy, name }
//                    { op: "line", talk }                     → { token, url, maxSeconds? } or 410 { over: "moved" | "long" }
//                    { op: "beat", talk } and { op: "end", talk }
//   POST /projects/<mate>/voice { lines } → what was said, as ordinary messages (a cloud Mate's; the desktop app keeps a local one's)
import { getJson, updateJson, StoreError, STORE_TROUBLE } from "./coder-store.mjs";
import { voicePass } from "./coder-voice-live.mjs";
import { gate } from "./plan-meter.mjs";
import { plansOn } from "./plan-config.mjs";
import { lastLine } from "../container/gloopy-chats.mjs";
import { oneLine } from "../container/mate-core.mjs";

/** The longest one talk may be, how long nothing may happen in it before it ends by itself, and when one not heard of is taken as gone. */
export const TALK_MAX_MS = 60 * 60_000, TALK_QUIET_MS = 10 * 60_000, TALK_GONE_MS = 90_000;
export const LINES_MAX = 40, LINE_CHARS = 4000;
const TALK = /^t[a-z0-9]{8,40}$/, LID = /^[a-z0-9]{6,40}$/, MATE = /^(?:gloopy-(?:main|chat-[0-9a-f]{12})|local-[a-z0-9]{4,40})$/;
export const talkKey = (uid) => "coder/" + uid + "/mate-voice/talk.json";
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const bodyOf = async (request) => { try { const b = await request.json(); return b && typeof b === "object" ? b : {}; } catch { return {}; } };
/** Whether voice chat is on here: the voice's key is set, and the variable MATE_VOICE is not "off". */
export const mateVoiceOn = (env) => !!(env && env.XAI_API_KEY) && String(env.MATE_VOICE || "").toLowerCase() !== "off";
const OFF = "Voice chat isn’t set up yet.";
const OVER = { moved: "This voice chat moved to another window.", long: "A voice chat can last an hour. Start a new one to go on." };

export async function mateVoiceRoute(request, env, bucket, uid, now = Date.now(), fetchFn = fetch, email = undefined) {
  if (request.method === "GET") return json({ ok: true, on: mateVoiceOn(env) });
  if (request.method !== "POST") return json({ error: "method" }, 405);
  const b = await bodyOf(request), key = talkKey(uid);
  if (!["start", "line", "beat", "end"].includes(b.op) || !TALK.test(String(b.talk || ""))) return json({ error: "Say which voice chat." }, 400);
  if (b.op !== "end" && !mateVoiceOn(env)) return json({ error: OFF, off: true }, 503);
  // (A talk is work with the AI: with plans on, none starts and no new line opens past the plan. Ending one always works.)
  if (b.op === "start" || b.op === "line") { const stop = await gate(env, uid, email); if (stop) return stop; }
  try {
    if (b.op === "start") {
      if (!MATE.test(String(b.mate || ""))) return json({ error: "Say which Mate." }, 400);
      let busy = null;
      const name = oneLine(b.name, 40);
      await updateJson(bucket, key, (t) => {
        const on = t && t.id && t.id !== b.talk && now - Number(t.beat) < TALK_GONE_MS && now - Number(t.at) < TALK_MAX_MS;
        busy = on && b.take !== true ? t : null;
        return busy ? undefined : t && t.id === b.talk ? { ...t, beat: now } : { id: b.talk, mate: b.mate, name, at: now, beat: now };
      });
      if (busy) return json({ error: "You are in a voice chat in another window.", busy: true, name: busy.name || "Mate", mate: busy.mate }, 409);
      return json({ ok: true, limits: { max: TALK_MAX_MS, quiet: TALK_QUIET_MS } });
    }
    if (b.op === "end") { await updateJson(bucket, key, (t) => (t && t.id === b.talk ? {} : undefined)); return json({ ok: true }); }
    let over = "";
    await updateJson(bucket, key, (t) => {
      over = !t || t.id !== b.talk ? "moved" : now - Number(t.at) >= TALK_MAX_MS ? "long" : "";
      return over ? undefined : { ...t, beat: now };
    });
    if (over) return json({ error: OVER[over], over }, 410);
  } catch (e) { if (e instanceof StoreError) return json({ error: STORE_TROUBLE, retry: true }, 503); throw e; }
  if (b.op === "beat") return json({ ok: true });
  // (With plans on the line goes through this server, which counts it: at the page's own address, the only one of ours it may reach.)
  const r = await voicePass(env, bucket, uid, { line: true }, now, fetchFn);
  if (!plansOn(env) || !r.ok) return r;
  const p = await r.json(), at = new URL(request.url), to = new URL(p.url);
  return json({ ...p, url: at.origin.replace(/^http/, "ws") + to.pathname + to.search });
}

// ── WHAT WAS SAID, IN THE MATE'S CHAT ──
/** Lines as the page sends them, checked: { lid, who: "you" | "mate", text, at }. */
export function cleanLines(list, now = Date.now()) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(list) ? list.slice(0, LINES_MAX) : []) {
    const text = x && typeof x.text === "string" ? x.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, " ").trim().slice(0, LINE_CHARS) : "", lid = x && String(x.lid || "");
    if (!text || !LID.test(lid) || seen.has(lid)) continue;
    seen.add(lid);
    const at = Number(x.at); out.push({ lid, who: x.who === "mate" ? "mate" : "you", text, at: at > now - TALK_MAX_MS * 2 && at <= now + 60_000 ? Math.round(at) : now });
  }
  return out;
}
export const lineEvent = (l) => ({ at: l.at, type: l.who === "mate" ? "text" : "user", text: l.text, voice: true, lid: l.lid });
export const lineMessage = (l) => ({ role: l.who === "mate" ? "assistant" : "user", content: l.text });
const waitKey = (uid, id) => ["coder", uid, id, "voice-lines.json"].join("/");
/**
 * Lines added to a cloud Mate's chat. While a job runs its end writes the whole chat, so they wait beside it (landLines puts them in
 * once it is over, and before the next one reads the chat). `free`: whether the chat is idle now.
 */
export async function keepLines(bucket, uid, id, lines, { free, max }) {
  await updateJson(bucket, waitKey(uid, id), (was) => { const l = Array.isArray(was) ? was : [], have = new Set(l.map((x) => x.lid)), add = lines.filter((x) => !have.has(x.lid)); return add.length ? [...l, ...add].slice(-400) : undefined; });
  return free ? landLines(bucket, uid, id, max) : 0;
}
export async function landLines(bucket, uid, id, max) {
  const key = waitKey(uid, id), wait = await getJson(bucket, key, null);
  if (!Array.isArray(wait) || !wait.length) return 0;
  const at = (f) => ["coder", uid, id, f].join("/");
  let add = [];
  await updateJson(bucket, at("events.json"), (was) => {
    const l = Array.isArray(was) ? was : [], have = new Set(l.slice(-800).map((e) => e && e.lid).filter(Boolean));
    add = wait.filter((x) => !have.has(x.lid));
    return add.length ? [...l, ...add.map(lineEvent)].slice(-max) : undefined;
  });
  if (add.length) {
    await updateJson(bucket, at("messages.json"), (was) => [...(Array.isArray(was) ? was : []), ...add.map(lineMessage)]);
    const last = [...add].reverse().find((x) => x.who === "mate");
    await updateJson(bucket, at("meta.json"), (m) => (m && m.id ? { ...m, turn: Math.max(1, Number(m.turn) || 0), saved: Math.max(Number(m.saved) || 0, Number(m.turn) > 0 ? 0 : 1), at: Date.now(), ...(last ? { last: lastLine(last.text) } : {}) } : undefined));
  }
  const landed = new Set(wait.map((x) => x.lid));
  await updateJson(bucket, key, (l) => (Array.isArray(l) ? l.filter((x) => !landed.has(x.lid)) : undefined));
  return add.length;
}

// ── A CARD ANSWERED BY VOICE ──
// Only ordinary things, and only this once. Paying, booking, passwords, deleting and the like are answered on the screen, whatever was
// heard. The page asks the same (public/mate-voice-logic.js mayVoice); a test holds the two to the same answers.
export const BY_HAND = /\b(?:pay(?:s|ing|ment|ments|out)?|paid|buy(?:s|ing)?|purchas\w*|order(?:s|ing)?|check ?out|book(?:s|ing|ings)?|reserv\w*|charg\w*|refund\w*|transfer\w*|donat\w*|invoice\w*|subscri\w*|unsubscri\w*|sign(?:s|ing)? ?(?:up|in)|log(?:s|ging)? ?in|password\w*|passcode\w*|vault|keys?|secrets?|tokens?|delet\w*|remov\w*|eras\w*|wip(?:e|es|ing)|trash\w*|cancel\w*|clear\w*|destroy\w*|drop\w*|empt(?:y|ies|ying)|uninstall\w*|commands?|mouse)\b/i;
const ORDINARY = ["none", "send", "post", "schedule", "wake", "tool"];
export function mayVoice(e) {
  if (!e || e.sure || e.order || e.webhook || e.screen || e.edit) return false;
  // (The app's own cards about an account, a password, a code, someone's details or their file: by hand, whatever their words say, 2026-12-28.)
  if (e.card && !["post", "write", "edit", "download"].includes(e.card.kind)) return false;
  const words = [e.step, e.what, e.detail, e.why, e.connector && e.connector.tool].map((t) => String(t || "").replace(/_+/g, " ")).join(" ") + (e.kind === "connector" ? " " + String(e.step || "").replace(/([a-z\d])([A-Z])/g, "$1 $2") : ""); // (An app's "batchDeleteContacts" deletes too, 2027-01-01.)
  if (BY_HAND.test(words) || (e.tool && ["t_bash", "t_bg", "t_vault", "t_keys", "t_screen", "t_resched", "t_hand"].includes(e.tool.key))) return false;
  if (["tool", "connector", "schedule"].includes(e.kind) && (e.cat === undefined || ORDINARY.includes(e.cat))) return true;
  return ORDINARY.includes(e.cat);
}
/** Why the card waiting in this chat can't be answered by voice, or "". `p`: the chat's own record of it. */
export async function voiceRefusal(bucket, uid, id, p, decision) {
  if (decision === "deny") return "";
  if (decision !== "once") return "Only this once can be said by voice. Use the card for the rest.";
  const evs = await getJson(bucket, ["coder", uid, id, "events.json"].join("/"), []), e = (Array.isArray(evs) ? evs : []).findLast((x) => x && x.type === "approval" && x.id === p.id);
  return e && mayVoice({ ...e, ...(p.connector ? { connector: p.connector } : {}), ...(p.tool ? { tool: p.tool } : {}), ...(p.sure ? { sure: p.sure } : {}), ...(p.order ? { order: p.order } : {}), ...(p.webhook ? { webhook: true } : {}), ...(p.edit ? { edit: true } : {}), ...(p.screen ? { screen: true } : {}) }) ? "" : "Answer this one on the screen.";
}
