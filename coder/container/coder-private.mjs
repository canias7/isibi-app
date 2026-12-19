// PRIVATE CHATS (owner-approved, 2026-12-19; Claude Code's CLAUDE_CODE_SKIP_PROMPT_HISTORY: "Set to `1` to skip writing prompt
// history and session transcripts to disk in an interactive, `-p`, or Agent SDK session. Useful for ephemeral scripted
// sessions"). A private chat is started from the new-chat screen's switch "Private: don't save this chat":
//   - it has no record on Coder's server: the page keeps it in memory, and the Worker answers its AI calls, its connectors and
//     its turn setup with a record made up for the request (privateMeta), never read from or written to the bucket;
//   - its runner on the computer writes no transcript, and keeps the working files a turn needs (plans, to-dos, long output,
//     attached pictures, undo snapshots) in a temporary folder of its own, deleted when the chat is closed or the app starts;
//   - auto memory is off in it (nothing written to memory unless the person asks for it in words);
//   - it is not offered to Remote Control, to the voice, or to the other chats' tools.
// Its messages still go to the AI (xAI) through Coder's Worker to get answers: that is the one thing that leaves the computer.
//
// The id says a chat is private: "priv-" and 16 letters or digits. Coder's server makes every other chat's id, always with 8
// random characters at the end (coder-routes.mjs projectIdFor), so no other chat can look like one.
import { join } from "node:path";

export const PRIVATE_CHAT = /^priv-[a-z0-9]{16}$/;
export const isPrivateChat = (id) => PRIVATE_CHAT.test(String(id || ""));
/** The temporary folder a private chat's runner keeps its working files in: `<tmp>/coder-private-<chat>`; '' for any other chat. */
export const PRIVATE_DIR_PREFIX = "coder-private-";
export const privateDirFor = (tmp, chat) => (isPrivateChat(chat) && typeof tmp === "string" && tmp ? join(tmp, PRIVATE_DIR_PREFIX + chat) : "");
/** What the Worker tells a person who asks it for something a private chat does not have (it keeps nothing there). */
export const PRIVATE_NOT_KEPT = "This is a private chat: nothing of it is kept on Go Farther's servers.";
/**
 * The record the Worker uses for one request of a private chat, made from what the request says (`folder`, `computerId`,
 * the computer's own folder and install, for its permission rules: coder-routes.mjs rulesScope). Never saved.
 */
export function privateMeta(id, { folder = "", computerId = "" } = {}) {
  const f = typeof folder === "string" ? folder.slice(0, 1000) : "";
  const c = typeof computerId === "string" && /^[a-f0-9]{32}$/.test(computerId) ? computerId : "";
  return { id: String(id), where: "local", private: true, mode: "default", turn: 0, title: "", repo: "", noRepo: true, ...(f ? { folder: f } : {}), ...(c ? { computerId: c } : {}) };
}
