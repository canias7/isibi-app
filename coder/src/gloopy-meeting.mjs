// MATE IN A MEETING (2026-12-25): the service that puts a guest in a Google Meet, Zoom or Teams meeting and writes down what is said
// (Recall.ai). src/gloopy-lines.mjs keeps the record of each one; this file only talks to the service.
//
// The guest has a name that says whose assistant it is, says in the meeting's chat that it takes notes, has no camera and no voice, and
// waits until somebody lets it in. No sound or picture is kept, there or here (`retention: null`): only the words, sent here as they
// are said. A meeting can refuse it: WHY_NOT says it in plain words.
import { line } from "../container/gloopy-lines.mjs";
import { sameText } from "./gloopy-phone.mjs";

export const REGIONS = Object.freeze(["us-east-1", "us-west-2", "eu-central-1", "ap-northeast-1"]);
async function recall(m, fetchFn, method, path, body) {
  const r = await fetchFn("https://" + m.region + ".recall.ai/api/v1/bot" + path, { method, headers: { authorization: m.key, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  return { ok: !!r && r.ok, status: r ? r.status : 0, data: (r && (await r.json().catch(() => null))) || {} };
}
export const guestName = (person) => (line(person, 40) ? line(person, 40) + "’s Mate, taking notes" : "Mate, taking notes");
/** The guest is sent, or booked for `at`: { bot }, { busy: true } (none is free this minute) or { error }. */
export async function sendGuest(m, fetchFn, { link, person, at, words, lang, seconds, id }, now = Date.now()) {
  const r = await recall(m, fetchFn, "POST", "/", {
    meeting_url: link, bot_name: guestName(person), metadata: { line: id }, ...(at > now ? { join_at: new Date(at).toISOString() } : {}),
    chat: { on_bot_join: { send_to: "everyone", message: "Hi, I'm the AI assistant of " + (line(person, 40) || "one of your guests") + ". I'm taking notes and won't speak. To have me leave, remove me from the meeting." } },
    automatic_leave: { waiting_room_timeout: 1200, noone_joined_timeout: 1200, everyone_left_timeout: { timeout: 30 }, in_call_recording_timeout: seconds },
    recording_config: { retention: null, video_mixed_mp4: null, transcript: { provider: { recallai_streaming: lang ? { mode: "prioritize_accuracy", language_code: lang.slice(0, 2).toLowerCase() } : { mode: "prioritize_low_latency", language_code: "en" } } }, realtime_endpoints: [{ type: "webhook", url: words, events: ["transcript.data"] }] },
  });
  if (r.ok && /^[\w-]{8,80}$/.test(String(r.data.id))) return { bot: r.data.id };
  if (r.status === 507) return { busy: true };
  return { error: "the meeting service did not take it" + (r.status ? " (" + r.status + ")" : "") };
}
/** It leaves; one that hasn't gone yet is called off. */
export async function guestLeaves(m, fetchFn, bot, planned) { const r = planned ? await recall(m, fetchFn, "DELETE", "/" + bot + "/") : { ok: false }; return r.ok || (await recall(m, fetchFn, "POST", "/" + bot + "/leave_call/")).ok; }

export const WHY_NOT = Object.freeze({
  call_ended_by_platform_waiting_room_timeout: "Nobody let it in.", timeout_exceeded_waiting_room: "Nobody let it in.", bot_kicked_from_waiting_room: "It was not let in.",
  bot_kicked_from_call: "Somebody removed it from the meeting.", timeout_exceeded_noone_joined: "Nobody came to the meeting.", timeout_exceeded_in_call_recording: "It reached the longest time it stays in a meeting.",
  meeting_not_found: "No meeting was found at that link.", meeting_link_invalid: "No meeting was found at that link.", meeting_link_expired: "That meeting link has run out.", meeting_not_started: "The meeting had not started.", meeting_ended: "The meeting was over already.",
  meeting_requires_registration: "That meeting needs everybody to register first.", meeting_requires_sign_in: "That meeting lets in only people who are signed in.", microsoft_teams_sign_in_credentials_missing: "That meeting lets in only people who are signed in.", google_meet_organisation_restricted: "That meeting is only for people of the host's organization.",
  meeting_password_incorrect: "The meeting's password in the link is not right.", meeting_locked: "The meeting is locked.", meeting_full: "The meeting is full.", google_meet_bot_blocked: "Google Meet did not let it in.", google_meet_knocking_disabled: "The host doesn't let guests ask to join.", microsoft_teams_captcha_error: "That meeting asks guests to prove they are a person.",
  microsoft_teams_bot_not_invited: "Only people who were invited can join that meeting.", microsoft_teams_townhall_meeting_not_supported: "It can't join a Teams town hall.", microsoft_teams_event_not_started_for_external: "The meeting had not started for guests.", recording_permission_denied: "The host did not allow notes to be taken.", timeout_exceeded_recording_permission_denied: "The host did not allow notes to be taken.",
});
const IN = ["in_call_not_recording", "recording_permission_allowed", "in_call_recording"];
/** Where it is now: { state, why?, from?, to? } or null when the service can't say. state: planned, joining, waiting, on, over, failed. */
export async function guestState(m, fetchFn, bot) {
  const r = await recall(m, fetchFn, "GET", "/" + bot + "/");
  if (r.status === 404) return { state: "failed", why: "The meeting service has no such guest any more." };
  if (!r.ok || !Array.isArray(r.data.status_changes)) return null;
  const l = r.data.status_changes.filter((x) => x && typeof x.code === "string"), last = l.at(-1), at = (x) => Date.parse(x && x.created_at) || 0;
  if (!last) return { state: "planned" };
  const went = l.find((x) => IN.includes(x.code)), end = l.find((x) => ["call_ended", "fatal", "done"].includes(x.code)), sub = l.map((x) => x.sub_code).filter(Boolean).at(-1), denied = l.some((x) => x.code === "recording_permission_denied") && !l.some((x) => x.code === "in_call_recording");
  const times = { ...(went ? { from: at(went) } : {}), ...(end ? { to: at(end) } : {}) };
  if (end) { const why = denied ? WHY_NOT.recording_permission_denied : WHY_NOT[sub] || ""; return went && last.code !== "fatal" && !denied ? { state: "over", ...times, ...(why ? { why } : {}) } : { state: "failed", ...times, why: why || "It could not join the meeting." }; }
  return { state: went ? "on" : last.code === "in_waiting_room" ? "waiting" : last.code === "ready" ? "planned" : "joining", ...times };
}

/** Whether what came is the service's: its signature (webhook-* or svix-*) over the id, the time and the body, at most 5 minutes old. */
export async function recallSigned(secret, headers, body, now = Date.now()) {
  const h = (n) => headers.get("webhook-" + n) || headers.get("svix-" + n) || "", id = h("id"), at = h("timestamp");
  if (!id || !/^\d{9,11}$/.test(at) || Math.abs(now / 1000 - Number(at)) > 300) return "";
  let raw; try { raw = Uint8Array.from(atob(String(secret).replace(/^whsec_/, "")), (c) => c.charCodeAt(0)); } catch { return ""; }
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(id + "." + at + "." + body)))));
  return h("signature").split(" ").some((s) => s.startsWith("v1,") && sameText(s.slice(3), want)) ? id : "";
}
/** What was said, from one of its messages: { who, text, t, bot } or null. */
export function wordsOf(d) {
  const x = d && d.event === "transcript.data" && d.data && d.data.data; if (!x || !Array.isArray(x.words)) return null;
  const text = line(x.words.map((w) => (w && typeof w.text === "string" ? w.text : "")).join(" "), 4000); if (!text) return null;
  const t = Number(x.words[0] && x.words[0].start_timestamp && x.words[0].start_timestamp.relative);
  return { who: line(x.participant && x.participant.name, 60) || "Somebody", text, t: Number.isFinite(t) ? t : 0, bot: String((d.data.bot && d.data.bot.id) || "") };
}
