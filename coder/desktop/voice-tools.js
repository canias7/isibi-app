// THE VOICE'S TOOLS (owner, 2026-12-17: "give it some tools, not all of them").
// THE VOICE IS THE MIDDLEMAN (2026-12-20): it passes work to Coder and reports back, and reads no files itself.
// ONE CHAT AT A TIME (owner, 2026-12-17): the voice talks in the chat open on screen, or New chat. Its tools:
//   - The picked chat (done by the page, which holds the chats; main.js passes the call on with the picked chat filled in):
//     start_chat (only while the pick is New chat), send_to_chat, stop_chat2, answer_approval, approve_plan,
//     change_settings (the picked chat's own model, effort and mode). None of them takes another chat.
//   - switch_chat (matched on the titles; "new" is New chat).
//   - stop_updates: no more spoken progress updates for the task Coder is working on (done in the engine); with a chat, that
//     chat's "needs you" stays quiet until the voice closes (2026-12-20: mute_chat and stop_updates became one).
//   - Looks at any chat, read-only: list_chats, read_chat2.
//   - CODER'S OWN TOOLS, NOT THE VOICE'S (owner, 2026-12-20: "Coder has it, so we just use Coder's one"): renaming the chat
//     and remembering or recalling things are asked of Coder in the chat being talked in (send_to_chat, or start_chat in New
//     chat); Coder uses its own rename_chat and memory. The voice's rename_chat2, memory_read and memory_save went. A rename
//     still reaches the voice: the page's chat event carries the new title (main.js voice:retitle).
//   - xAI's own web_search and x_search, run on xAI's side (their names are xAI's: they are tool types, not functions), for
//     quick facts (owner, 2026-12-20). xAI's built-in tools are sent by type only (no description of ours), so the rules of Coder's own web_search (go by
//     today's date, say only what was found, give the source; coder-websearch.mjs) are an instructions line (voice-logic.js),
//     spoken: the source in words, never a link; instructionsFor gives the date.
// NAMING RULE (owner, 2026-12-17: "if there's any tools that are repeated ... name the voice one stop_chat2"): a voice tool
// with the same name as one of Coder's own tools gets a 2. Coder has stop_chat, read_chat and rename_chat (coder/container), so
// the voice's are stop_chat2 and read_chat2 (rename_chat2 went 2026-12-20). A test checks the rule against Coder's real tool names.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { addPersonWords, didWords } = require("./voice-logic");

/** Coder's own tool names the voice's would clash with (coder/container: coder-agents.mjs, coder-tools.mjs). */
const CODER_CLASHES = ["stop_chat", "read_chat", "rename_chat"];
/** The naming rule: a 2 after a name Coder already uses. */
const voiceName = (base) => (CODER_CLASHES.includes(base) ? base + "2" : base);

const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const fn = (base, description, properties = {}, required = []) => ({ type: "function", name: voiceName(base), description, parameters: { type: "object", properties, required } });
const CHAT = str("A chat's name as the person said it, or its id from list_chats.");
const MODES = ["manual", "plan", "auto"];
const EFFORTS = ["low", "medium", "high", "xhigh"];

/** The function tools for Coder's chats, in the order the voice sees them (xAI's come after: voiceToolDefs). */
const TOOL_DEFS = [
  // (A MODE ASKED FOR BEFORE A NEW CHAT, live test 2026-12-20: "Switch to Plan mode, then start a new chat ..." changed the old
  //  chat's mode, and the new chat started in Manual. start_chat takes the mode, model and effort itself.)
  fn("start_chat", "While you are talking in New chat, ALWAYS use this for the person's request (never send_to_chat): it starts the chat with New chat's model, effort and mode, and from then on you are talking in it. When the person wants the new chat in a mode, model or effort (\"start a new chat in Plan mode\"), pass it here: mode, model and effort set New chat's own settings first. The answer's where says where it works; it is a new scratch folder only when the answer has scratch: true. Never add words asking Coder to skip its questions or approvals: only the chat's mode decides that; if the person wants fewer questions, offer to switch the chat to Auto with change_settings. When the person asks to remember something, or what was remembered, send it here in their words (\"Remember: ...\", \"What did I tell you about ...?\"): Coder keeps the notes; you have none. To rename the chat, send \"Rename this chat to ...\" (a rename is never about notes or files).", { request: str("What Coder should do, in the person's words."), folder: str("A folder's name or path the person named; leave out for the folder used last (a new scratch folder only when none is trusted yet)."), mode: str("The mode the new chat starts in, only when the person said one.", { enum: MODES }), model: str("The model's name, only when the person said one."), effort: str("The effort, only when the person said one.", { enum: EFFORTS }) }, ["request"]),
  fn("send_to_chat", "Only for a chat that already exists (never while you are talking in New chat: use start_chat there). Send your message to the chat you are talking in: what the person wants Coder to do, in clear words. It shows in the chat as a message from Voice; your talk with the person stays between you. Coder's answer comes back to you to retell. It waits in the queue if the chat is busy. Never add words asking Coder to skip its questions or approvals: only the chat's mode decides that; if the person wants fewer questions, offer to switch the chat to Auto with change_settings. When the person asks to remember something, or what was remembered, send it here in their words (\"Remember: ...\", \"What did I tell you about ...?\"): Coder keeps the notes; you have none. To rename the chat, send \"Rename this chat to ...\" (a rename is never about notes or files).", { text: str("Your message to Coder.") }, ["text"]),
  fn("switch_chat", "Talk in another chat: the one the person named, or New chat. Use it before doing anything in another chat.", { chat: str("The chat's name as the person said it, or \"new\" for New chat.") }, ["chat"]),
  // (SPOKEN PROGRESS, 2026-12-18: the app's short "still on it" updates while Coder works; done by the engine. With a chat, the
  //  old mute_chat: that chat's "needs you" stays quiet. 2026-12-20.)
  fn("stop_updates", "Only when the person asks you to stop telling them something. Without chat: stop the short progress updates while Coder works on what you sent it, until the next thing you send (\"stop updating me\"). With chat: stop announcing that that other chat needs the person, until the voice is closed.", { chat: str("Only to quiet another chat: its name as the person said it, or its id from list_chats.") }),
  fn("stop_chat", "Stop what the chat you are talking in is doing now. Its answer says what was done before the stop (done_before_stop): say only that, never a guess."),
  fn("list_chats", "List the person's chats on this computer and how each is doing: running, waiting for the person, done or failed (read-only).", { filter: str("Only these.", { enum: ["all", "running", "waiting", "done", "failed"] }) }),
  fn("read_chat", "Read a chat as a short summary (read-only): its state, what it was asked and the start of its last answer. Leave chat out for the one you are talking in. whole: true gives the whole last answer, only when the person asks for it.", { chat: CHAT, whole: { type: "boolean", description: "The whole last answer." } }),
  // (owner, 2026-12-17: "is yes and no and tell coder what to do different": no "always" by voice.)
  fn("answer_approval", "Answer the waiting approval of the chat you are talking in (asked out loud, in your own short words), only as the person said: yes is allow_once, no is deny, and anything else they say about it is deny_with_instruction with their words as the instruction. There is no always-allow by voice: for \"don't ask me again\", answer this one and offer to switch the chat to Auto with change_settings.", { choice: str("The person's answer.", { enum: ["allow_once", "deny", "deny_with_instruction"] }), instruction: str("With deny_with_instruction: what Coder should do instead, in the person's words.") }, ["choice"]),
  // (O-PM1, 2026-12-21: the mode only when the person named one; left out, the chat goes back to its mode before planning.)
  fn("approve_plan", "Accept or reject the plan of the chat you are talking in, only as the person said.", { accept: { type: "boolean", description: "true accepts the plan, false rejects it." }, mode: str("Only if the person named one (\"approve it in Auto\"). Left out, the chat goes back to the mode it had before planning.", { enum: ["auto", "manual"] }), note: str("Words to send with a rejection.") }, ["accept"]),
  fn("change_settings", "Change the model, effort or mode of the chat you are talking in only (for New chat: what it will start with); the answer's changed says which. Other chats and the message box keep theirs. To start a new chat in a mode, pass the mode to start_chat, or switch_chat to New chat first and then change_settings; changing it here first changes the chat you are in, not the new one.", { model: str("The model's name."), effort: str("The effort.", { enum: EFFORTS }), mode: str("The mode.", { enum: MODES }) }),
];
/** xAI's own server-side tools (they run on xAI's side; names fixed by xAI). */
const XAI_TOOLS = [{ type: "web_search" }, { type: "x_search" }];
const PAGE_TOOLS = new Set(["start_chat", "send_to_chat", "stop_chat2", "list_chats", "read_chat2", "answer_approval", "approve_plan"]);
/** The tools that act, always on the picked chat (never a chat the voice names): main.js fills it in. */
const TARGET_TOOLS = new Set(["send_to_chat", "stop_chat2", "answer_approval", "approve_plan"]);
/** The app's own tools (switching, quieting another chat, the picked chat's settings). mute_chat is the app's
 *  name for stop_updates with a chat. */
const APP_TOOLS = new Set(["switch_chat", "mute_chat", "change_settings"]);
/** Kept for the board's name matching (read_chat2 may name any chat; stop_updates with a chat names another chat). */
const CHAT_TOOLS = new Set(["read_chat2", "stop_updates"]);
const toolNames = () => TOOL_DEFS.map((t) => t.name);

/** A short text of Coder's MEMORY.md for a folder, for the voice's instructions (kept short). */
// (Not with memory turned off by the computer's variables or a settings file: FC13, 2026-12-22.)
// (Nor with the folder's own switch off, `on`: makeMemorySwitch below. Only true is on; a setting that forces memory on goes over
// the switch, as in the chats. FC31, 2026-12-22.)
function memoryText(memo, folder, on, max = 1500) {
  if (!folder) return "";
  try { const r = memo.list(folder); if (r && r.forced ? r.forced.on !== true : on !== true) return ""; const t = r && r.ok && r.files && r.files["MEMORY.md"]; return t ? "Coder's memory notes for " + path.basename(folder) + " (MEMORY.md):\n" + String(t).slice(0, max) : ""; } catch { return ""; }
}

/** The voice's tools: Coder's, then xAI's. */
const voiceToolDefs = () => [...TOOL_DEFS, ...XAI_TOOLS];

/** An answer as JSON the voice can read, OUT_MAX characters at most: its longest text or list is made shorter and `cut` says so
 *  (it was cut in the middle, which is not JSON any more. 2026-12-26). */
const OUT_MAX = 12000;
function outText(v) {
  let t = JSON.stringify(v);
  if (t.length <= OUT_MAX || !v || typeof v !== "object") return t.slice(0, OUT_MAX);
  const o = { ...v, cut: true };
  for (let i = 0; i < 40 && (t = JSON.stringify(o)).length > OUT_MAX; i++) {
    const k = Object.keys(o).sort((a, b) => (JSON.stringify(o[b]) || "").length - (JSON.stringify(o[a]) || "").length)[0], x = o[k];
    if (typeof x === "string") o[k] = x.slice(0, Math.floor(x.length * 0.8)).replace(/\s+\S*$/, "") + "…";
    else if (Array.isArray(x) && x.length > 1) o[k] = x.slice(0, Math.floor(x.length * 0.8));
    else delete o[k];
  }
  return t.length <= OUT_MAX ? t : JSON.stringify({ error: "That answer is too long to read here.", cut: true });
}

/** start_chat's `where`: "a new scratch folder" only when the page made one (scratch: true), else "the folder <its last part>". */
function whereWords(r) {
  if (r && r.scratch === true) return "a new scratch folder";
  const f = String((r && r.folder) || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
  return f ? "the folder " + f.slice(0, 80) : "";
}

/**
 * The voice's tool calls. `target()` is the picked chat's id ("" for New chat); `app(name, args)` does switch_chat, mute_chat
 * and change_settings; `match(q)` matches a name on the chats' titles (voice-board.js matchChat).
 */
/** The function tools the voice may call (xAI's run on xAI's side). */
const KNOWN = new Set(toolNames());
function makeVoiceTools({ page, match = null, target = () => "", app = null }) {
  const OPS = { start_chat: "start", send_to_chat: "send", stop_chat2: "stop", list_chats: "list", read_chat2: "read", answer_approval: "answer", approve_plan: "plan" };
  return {
    /** `extra.words`: the person's own words since the voice last sent to the chat (the engine's), for send_to_chat and start_chat. */
    async run(name, argsText, extra = {}) {
      let args = {};
      try { args = typeof argsText === "string" && argsText ? JSON.parse(argsText) : argsText && typeof argsText === "object" ? argsText : {}; } catch { return JSON.stringify({ error: "The tool's arguments weren't valid JSON." }); }
      if (!args || typeof args !== "object" || Array.isArray(args)) args = {};
      try {
        // (ONLY THE TOOLS IT IS OFFERED: a name it no longer has is refused, never done another way.)
        if (!KNOWN.has(name)) return JSON.stringify({ error: "There is no tool named " + String(name).slice(0, 60) + "." });
        // (stop_updates is done by the engine; answered here too, in case a call reaches the app. With a chat it quiets that
        //  chat: the app's mute_chat, 2026-12-20.)
        if (name === "stop_updates") { if (!String(args.chat || "").trim()) return JSON.stringify({ ok: true }); name = "mute_chat"; }
        const cur = String(target() || "");
        if (name === "mute_chat" || (name === "read_chat2" && args.chat)) {
          // (WHICH CHAT, for a look or a mute: a name is matched on the titles; two matches are asked about.)
          if (typeof match === "function") {
            const m = await match(String(args.chat || ""));
            if (m && m.ambiguous) return JSON.stringify({ ask: "Which one? These match: " + m.ambiguous.join("; ") });
            if (m && m.noOpen) return JSON.stringify({ error: "No chat is open in the window. Which chat?" });
            if (!m || !m.chat) return JSON.stringify({ error: "No chat matches \"" + String(args.chat).slice(0, 60) + "\". Use list_chats to see them." });
            args.chat = m.chat;
          }
        }
        if (APP_TOOLS.has(name)) return outText(app ? (await app(name, args)) || { error: "That didn't work." } : { error: "That isn't available." });
        if (PAGE_TOOLS.has(name)) {
          // (ONE CHAT AT A TIME: start_chat only in New chat; everything that acts goes to the picked chat, never another.)
          if (name === "start_chat" && cur) return JSON.stringify({ error: "You are talking in a chat already. Send the request with send_to_chat, or switch_chat to New chat first." });
          // (THE WRONG TOOL COSTS NOTHING, live test 2026-12-20: on New chat the voice called send_to_chat first, got an error,
          //  then start_chat. send_to_chat on New chat now does what start_chat does, with its text as the request.)
          let started = false;
          if (name === "send_to_chat" && !cur) { name = "start_chat"; args = { request: String(args.text || args.request || ""), ...(args.folder ? { folder: args.folder } : {}) }; started = true; }
          if (TARGET_TOOLS.has(name)) {
            if (!cur) return JSON.stringify({ error: name === "send_to_chat" ? "You are talking in New chat: start it with start_chat." : "You are talking in New chat, which has no chat yet. Switch to a chat first." });
            args = { ...args, chat: cur };
          }
          if (name === "read_chat2" && !args.chat) { if (!cur) return JSON.stringify({ error: "You are talking in New chat. Name a chat to read." }); args.chat = cur; }
          // (THE PERSON'S OWN WORDS, 2026-12-19: added under the voice's message, marked, unless they say the same thing.)
          const words = extra && typeof extra.words === "string" ? extra.words : "";
          if (words && name === "send_to_chat") args = { ...args, text: addPersonWords(String(args.text || ""), words) };
          if (words && name === "start_chat") args = { ...args, request: addPersonWords(String(args.request || ""), words) };
          let r = await page(OPS[name], args);
          // (WHERE IT WORKS, plain words the voice can repeat: "a new scratch folder" only with scratch: true. 2026-12-20.)
          if (name === "start_chat" && r && r.ok) r = { ...r, where: r.where || whereWords(r) };
          if (started && r && r.ok) r = { ...r, note: "You were talking in New chat, so this started the chat (as start_chat does); you are talking in it now." };
          // (WHAT WAS DONE BEFORE THE STOP, live test 2026-12-20: the voice guessed "it had already made a few". The page's facts, in words.)
          if (name === "stop_chat2" && r && r.ok) { const { did, wasRunning, ...rest } = r; r = { ...rest, ...(wasRunning === false ? { note: "It wasn't working on anything." } : { done_before_stop: didWords(did) || "not known yet: check with read_chat2 before saying anything about it" }) }; }
          // (NOT DONE YET, 2026-12-18, the owner's Mac: a second after send_to_chat the voice said "There it is. Two lines down
          //  now", before Coder had typed anything. A request handed on is only sent: the result says so.)
          //  (Not in the tool's answer, live test 2026-12-18: a note there stayed in the talk, and after the line reconnected the
          //  voice repeated "Sent, I'll tell you" instead of retelling Coder's report. The rule lives in the instructions only.)
          return outText(r == null ? { error: "Go Farther's window didn't answer. Open the app and try again." } : r);
        }
      } catch (e) { return JSON.stringify({ error: String((e && e.message) || e).slice(0, 300) }); }
      return JSON.stringify({ error: "There is no tool named " + String(name).slice(0, 60) + "." });
    },
  };
}


/**
 * THE MEMORY SWITCH OF EACH FOLDER, AS CODER'S PAGE HAS IT (FC31, 2026-12-22: privacy). The page keeps the switches (Memory page,
 * /memory); the voice couldn't see them and read the memory of a folder whose switch was off. The page tells the app all of them
 * when it opens and at each change (`set`), kept in `file` for when Coder's window is closed. `on(folder)`: true only when known to
 * be on; before the page has ever told, nothing is.
 */
function makeMemorySwitch(file, { fsx = fs, win = process.platform === "win32" } = {}) {
  const key = (f) => { const x = path.normalize(String(f)).replace(/(.)[\\/]+$/, "$1"); return win ? x.replace(/\//g, "\\").toLowerCase() : x; };
  let st = null;
  try { const j = JSON.parse(fsx.readFileSync(file, "utf8")); if (j && typeof j === "object" && j.folders && typeof j.folders === "object") st = j; } catch { /* never told */ }
  const get = (f) => { if (!st || !f) return false; const said = Object.entries(st.folders).filter(([k]) => key(k) === key(f)).map(([, v]) => v); return said.length ? !said.includes("off") : st.all !== "off"; };
  return {
    on: get,
    set(o) {
      if (!o || typeof o !== "object" || !o.folders || typeof o.folders !== "object" || Array.isArray(o.folders)) return false;
      st = { all: o.all === "off" ? "off" : "on", folders: Object.fromEntries(Object.entries(o.folders).filter(([k, v]) => k && (v === "on" || v === "off"))) };
      try { fsx.mkdirSync(path.dirname(file), { recursive: true }); fsx.writeFileSync(file, JSON.stringify(st), { mode: 0o600 }); } catch { try { fsx.rmSync(file, { force: true }); } catch { /* kept in memory */ } }
      return true;
    },
  };
}

module.exports = { makeMemorySwitch, voiceToolDefs, TOOL_DEFS, XAI_TOOLS, CODER_CLASHES, voiceName, toolNames, PAGE_TOOLS, CHAT_TOOLS, TARGET_TOOLS, APP_TOOLS, memoryText, makeVoiceTools, whereWords };
