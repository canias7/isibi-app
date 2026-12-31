// MESSAGES (2026-12-25): the people of a team write to each other, with Coder and Mate in the room. ITS OWN SWITCH, CODER_MESSAGES
// ("on" or "off"), beside the teams' own: off, every address of it answers "not found" and the page shows nothing of it, and
// nothing else changes. All of it is in files of its own: src/messages-*.mjs, public/messages*.js, public/messages.css.
import { teamsOn } from "./plan-config.mjs";

export const messagesOn = (env) => !!env && String(env.CODER_MESSAGES || "").trim() === "on" && !!env.TEAM_ROOM && teamsOn(env);

export const M = Object.freeze({
  /** The longest thing a Mate's chat is sent: a little under what it takes (MAX_TEXT, coder-routes.mjs). */
  askMax: 19_500,
  textMax: 8000, nameMax: 60, filesPer: 10, chain: 20,
  /** One file, and everything a team keeps in Messages. */
  fileMax: 25 * 1024 * 1024, teamBytes: 20 * 1024 * 1024 * 1024,
  picMax: 200 * 1024,
  groups: 500, sockets: 8,
  /** A line carries nothing after this long: its page asks for a new one, and so passes the teams' check again. */
  lineMs: 10 * 60_000,
  /** An open page says something every 25 seconds. After this long without a word it is not in front of anybody: a laptop that was shut, a network that went. */
  heardMs: 75_000,
  /** How many messages one answer holds, and how far behind a page may be before it starts again. */
  page: 40, behind: 300,
  /** How long who is in the team is trusted before it is asked again (every change also tells the room at once). */
  fresh: 60_000, day: 86_400_000,
  /** An ask of Coder or Mate is tried, then followed, for this long. */
  askMs: 24 * 60 * 60 * 1000,
  shareMax: 2 * 1024 * 1024,
});
/** For each person: how many, in how long. */
export const RATES = Object.freeze({ send: [40, 60_000], file: [40, 600_000], ask: [12, 300_000], find: [40, 60_000], react: [60, 60_000], group: [20, 3_600_000], change: [60, 60_000], ticket: [40, 60_000], share: [20, 600_000], look: [300, 60_000],
  // (Files and pictures, and what an open line says, are counted apart: a chat full of pictures, scrolled through, never stops the reading or cuts the line.)
  bytes: [1500, 60_000], line: [300, 60_000] });

/** Everything kept of a team's Messages outside its room: files, groups' pictures, shared copies. (Nobody's own account id is in the name.) */
export const roomDir = (teamId) => "coder/teamroom-" + teamId + "/";
export const fileKey = (teamId, id) => roomDir(teamId) + "files/" + id;
export const picKey = (teamId, chat) => roomDir(teamId) + "pics/" + chat;
export const shareKey = (teamId, id) => roomDir(teamId) + "shares/" + id + ".json";

/** What somebody wrote, as kept: line breaks stay; characters that can't be seen, or that turn the line around, go. */
export const cleanText = (s) => String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\n{4,}/g, "\n\n\n").trim();
export const cleanGroup = (s) => cleanText(s).replace(/\s+/g, " ").slice(0, M.nameMax).trim();

/** The room of a team, asked. Throws when it can't be reached. */
export async function room(env, teamId, op, args = {}, who = null) {
  const r = await env.TEAM_ROOM.get(env.TEAM_ROOM.idFromName(teamId)).fetch("https://room/", { method: "POST", body: JSON.stringify({ op, args, who, team: teamId }) });
  if (!r.ok) throw new Error("room: " + r.status);
  return r.json();
}
/** How a team's people must sign in changed, or somebody's way in ended: every open line is closed, and each comes back only through the teams' one check. */
export async function renewLines(env, teamId) {
  if (!env.TEAM_ROOM || !messagesOn(env)) return;
  try { await room(env, teamId, "renew"); } catch (e) { console.log("messages: " + String((e && e.message) || e).slice(0, 120)); }
}
/** Something changed in who is in a team (joined, left, renamed, deleted…): its room hears of it now. Never in the way of that change. */
export async function tellRoom(env, teamId) {
  if (!env.TEAM_ROOM || !messagesOn(env)) return;
  try { await room(env, teamId, "sync"); } catch (e) { console.log("messages: " + String((e && e.message) || e).slice(0, 120)); }
}
