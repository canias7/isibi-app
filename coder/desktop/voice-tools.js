// THE VOICE'S TOOLS (owner, 2026-12-17: "give it some tools, not all of them").
// THE VOICE IS THE MIDDLEMAN (owner, 2026-12-20): it does two jobs only. It passes work to Coder and reports back, and it passes
// screen work to the screen Model (screen-agent.js, do_on_screen) and reports back. It does no screen steps and reads no files
// itself: those tools went (its own file reads, git looks and the eleven screen steps), and "open an app" is do_on_screen.
// ONE CHAT AT A TIME (owner, 2026-12-17, like Grok Bot's voice chat): the voice talks in the chat picked above the wave, or
// New chat. Its tools:
//   - The picked chat (done by the page, which holds the chats; main.js passes the call on with the picked chat filled in):
//     start_chat (only while the pick is New chat), send_to_chat, stop_chat2, rename_chat2, answer_approval, approve_plan,
//     change_settings (the picked chat's own model, effort and mode). None of them takes another chat.
//   - open_coder: Coder's window, on the chat you are talking in (2026-12-20: open_chat and open_coder became one). While
//     Coder is off (closed with its ✕), it opens it again after the person's yes, and every tool that needs Coder answers
//     "Coder is off. Ask the person if they want it opened."
//   - switch_chat (matched on the titles; "new" is New chat).
//   - stop_updates: no more spoken progress updates for the task Coder is working on (done in the overlay); with a chat, that
//     chat's "needs you" stays quiet until the voice closes (2026-12-20: mute_chat and stop_updates became one).
//   - Looks at any chat, read-only: list_chats, read_chat2.
//   - Coder's memory notes (the Memory page's), for a trusted folder: memory_read, memory_save (owner, 2026-12-17).
//   - The screen: do_on_screen, continue_screen_task, stop_screen_task (screen-agent.js), and the person's answers for it,
//     allow_app and resume_computer (computer-tools.js).
//   - xAI's own web_search and x_search, run on xAI's side (their names are xAI's: they are tool types, not functions).
// NAMING RULE (owner, 2026-12-17: "if there's any tools that are repeated ... name the voice one stop_chat2"): a voice tool
// with the same name as one of Coder's own tools gets a 2. Coder has stop_chat, read_chat and rename_chat (coder/container), so
// the voice's are stop_chat2, read_chat2, rename_chat2. A test checks the rule against Coder's real tool names.
"use strict";

const path = require("node:path");
const { VOICE_COMPUTER_NAMES, VOICE_COMPUTER_DEFS } = require("./computer-tools");
const { SCREEN_TOOL_NAMES, SCREEN_TOOL_DEFS } = require("./screen-agent");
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

/** The function tools for Coder's chats, in the order the voice sees them (the screen's and xAI's come after: voiceToolDefs). */
const TOOL_DEFS = [
  // (A MODE ASKED FOR BEFORE A NEW CHAT, live test 2026-12-20: "Switch to Plan mode, then start a new chat ..." changed the old
  //  chat's mode, and the new chat started in Manual. start_chat takes the mode, model and effort itself.)
  fn("start_chat", "While you are talking in New chat, ALWAYS use this for the person's request (never send_to_chat): it starts the chat with New chat's model, effort and mode, and from then on you are talking in it. When the person wants the new chat in a mode, model or effort (\"start a new chat in Plan mode\"), pass it here: mode, model and effort set New chat's own settings first. The answer's where says where it works; it is a new scratch folder only when the answer has scratch: true. Never add words asking Coder to skip its questions or approvals: only the chat's mode decides that; if the person wants fewer questions, offer to switch the chat to Auto with change_settings.", { request: str("What Coder should do, in the person's words."), folder: str("A folder's name or path the person named; leave out for the folder used last (a new scratch folder only when none is trusted yet)."), mode: str("The mode the new chat starts in, only when the person said one.", { enum: MODES }), model: str("The model's name, only when the person said one."), effort: str("The effort, only when the person said one.", { enum: EFFORTS }) }, ["request"]),
  fn("send_to_chat", "Only for a chat that already exists (never while you are talking in New chat: use start_chat there). Send your message to the chat you are talking in: what the person wants Coder to do, in clear words. It shows in the chat as a message from Voice; your talk with the person stays between you. Coder's answer comes back to you to retell. It waits in the queue if the chat is busy. Never add words asking Coder to skip its questions or approvals: only the chat's mode decides that; if the person wants fewer questions, offer to switch the chat to Auto with change_settings.", { text: str("Your message to Coder.") }, ["text"]),
  fn("switch_chat", "Talk in another chat: the one the person named, or New chat. Use it before doing anything in another chat.", { chat: str("The chat's name as the person said it, or \"new\" for New chat.") }, ["chat"]),
  // (SPOKEN PROGRESS, 2026-12-18: the app's short "still on it" updates while Coder works; done by the overlay. With a chat, the
  //  old mute_chat: that chat's "needs you" stays quiet. 2026-12-20.)
  fn("stop_updates", "Only when the person asks you to stop telling them something. Without chat: stop the short progress updates while Coder works on what you sent it, until the next thing you send (\"stop updating me\"). With chat: stop announcing that that other chat needs the person, until the voice is closed.", { chat: str("Only to quiet another chat: its name as the person said it, or its id from list_chats.") }),
  fn("stop_chat", "Stop what the chat you are talking in is doing now. Its answer says what was done before the stop (done_before_stop): say only that, never a guess."),
  fn("rename_chat", "Rename the chat you are talking in.", { title: str("The new name.") }, ["title"]),
  fn("list_chats", "List the person's chats on this computer and how each is doing: running, waiting for the person, done or failed (read-only).", { filter: str("Only these.", { enum: ["all", "running", "waiting", "done", "failed"] }) }),
  fn("read_chat", "Read a chat as a short summary (read-only): its state, what it was asked and the start of its last answer. Leave chat out for the one you are talking in. whole: true gives the whole last answer, only when the person asks for it.", { chat: CHAT, whole: { type: "boolean", description: "The whole last answer." } }),
  // (owner, 2026-12-17: "is yes and no and tell coder what to do different": no "always" by voice.)
  fn("answer_approval", "Answer the waiting approval of the chat you are talking in (asked out loud, in your own short words), only as the person said: yes is allow_once, no is deny, and anything else they say about it is deny_with_instruction with their words as the instruction. There is no always-allow by voice: for \"don't ask me again\", answer this one and offer to switch the chat to Auto with change_settings.", { choice: str("The person's answer.", { enum: ["allow_once", "deny", "deny_with_instruction"] }), instruction: str("With deny_with_instruction: what Coder should do instead, in the person's words.") }, ["choice"]),
  fn("approve_plan", "Accept or reject the plan of the chat you are talking in, only as the person said.", { accept: { type: "boolean", description: "true accepts the plan, false rejects it." }, note: str("Words to send with a rejection.") }, ["accept"]),
  // (ONLY CODER'S WINDOW, live test 2026-12-20: with App access None, "open the calculator" made the voice call open_chat twice.
  //  CODER OFF, owner 2026-12-19: the person closed Coder with its ✕; the voice asks, and opens it only on their yes.)
  fn("open_coder", "Bring Go Farther's own Coder window to the front, on the chat you are talking in. When Coder is off (closed), call it only once the person said yes to opening it. It opens nothing else: never use it to open another app (that is do_on_screen)."),
  fn("change_settings", "Change the model, effort or mode of the chat you are talking in only (for New chat: what it will start with); the answer's changed says which. Other chats and the message box keep theirs. To start a new chat in a mode, pass the mode to start_chat, or switch_chat to New chat first and then change_settings; changing it here first changes the chat you are in, not the new one.", { model: str("The model's name."), effort: str("The effort.", { enum: EFFORTS }), mode: str("The mode.", { enum: MODES }) }),
  fn("memory_read", "Read Coder's memory notes for a folder (the Memory page's notes).", { folder: str("A folder's name or path; leave out for the folder used last."), name: str("One note's file name, like MEMORY.md; leave out for the list and MEMORY.md.") }),
  fn("memory_save", "Save a note in Coder's memory for a folder, only when the person asks you to remember something. It shows on the Memory page.", { text: str("What to remember, in a sentence or two."), name: str("A short file name for the note, like voice-notes.md; leave out to add to voice-notes.md."), folder: str("A folder's name or path; leave out for the folder used last.") }, ["text"]),
];
/** xAI's own server-side tools (they run on xAI's side; names fixed by xAI). */
const XAI_TOOLS = [{ type: "web_search" }, { type: "x_search" }];
const PAGE_TOOLS = new Set(["start_chat", "send_to_chat", "stop_chat2", "rename_chat2", "list_chats", "read_chat2", "answer_approval", "approve_plan"]);
const MEMORY_TOOLS = new Set(["memory_read", "memory_save"]);
/** The tools that act, always on the picked chat (never a chat the voice names): main.js fills it in. */
const TARGET_TOOLS = new Set(["send_to_chat", "stop_chat2", "rename_chat2", "answer_approval", "approve_plan"]);
/** The app's own tools (switching, quieting another chat, the picked chat's settings, Coder's window). mute_chat is the app's
 *  name for stop_updates with a chat. */
const APP_TOOLS = new Set(["switch_chat", "mute_chat", "change_settings", "open_coder"]);
/** What needs Coder running (its page holds the chats): refused while Coder is off. */
const NEEDS_CODER = new Set([...PAGE_TOOLS, "switch_chat", "change_settings"]);
/** The answer while Coder is off (coder-window.js CODER_OFF). */
const CODER_OFF = "Coder is off. Ask the person if they want it opened.";
/** Kept for the board's name matching (read_chat2 may name any chat; stop_updates with a chat names another chat). */
const CHAT_TOOLS = new Set(["read_chat2", "stop_updates"]);
const toolNames = () => TOOL_DEFS.map((t) => t.name);

/**
 * CODER'S MEMORY NOTES FOR THE VOICE (owner, 2026-12-17): the same notes the Memory page shows (memory.js: ~/.coder/projects/
 * <project>/memory/), for a trusted folder. Reading gives the list and MEMORY.md (or one note); saving adds to a note
 * (voice-notes.md unless named) and lists it in MEMORY.md, as Coder's own notes are.
 */
function makeMemoryTools({ memo, trusted, lastFolder = () => "", now = () => new Date() }) {
  const NAME = /^[A-Za-z0-9_][\w.-]{0,60}\.md$/;
  function folderOf(f) {
    const list = trusted() || [];
    const q = String(f || "").trim();
    if (!q) return lastFolder() || list[0] || "";
    const hit = list.find((x) => x === q) || list.find((x) => path.basename(x).toLowerCase() === q.toLowerCase()) || list.find((x) => path.basename(x).toLowerCase().includes(q.toLowerCase()));
    return hit || "";
  }
  return {
    memory_read({ folder, name }) {
      const f = folderOf(folder);
      if (!f) return { error: "No trusted folder by that name." };
      const r = memo.list(f);
      if (!r || !r.ok) return { error: (r && r.why) || "The notes couldn't be read." };
      const names = Object.keys(r.files || {});
      if (name) { const t = r.files[String(name)]; return t == null ? { error: "There is no note called " + String(name).slice(0, 60) + ".", notes: names } : { folder: path.basename(f), name, text: t.slice(0, 6000) }; }
      return { folder: path.basename(f), notes: names, ...(r.files["MEMORY.md"] ? { "MEMORY.md": r.files["MEMORY.md"].slice(0, 4000) } : {}) };
    },
    memory_save({ text, name, folder }) {
      const f = folderOf(folder);
      if (!f) return { error: "No trusted folder by that name." };
      const t = String(text || "").trim();
      if (!t) return { error: "Nothing to save." };
      const n = name && NAME.test(String(name)) ? String(name) : "voice-notes.md";
      if (n === "MEMORY.md") return { error: "Save it in its own note; MEMORY.md is the list." };
      const r = memo.list(f);
      if (!r || !r.ok) return { error: (r && r.why) || "The notes couldn't be read." };
      const before = r.files[n] || "---\nname: " + n.replace(/\.md$/, "") + "\ndescription: Things the person asked voice mode to remember\ntype: user\n---\n";
      const day = now().toISOString().slice(0, 10);
      const saved = memo.save(f, n, before.replace(/\s*$/, "\n") + "- " + day + ": " + t.slice(0, 1000) + "\n");
      if (!saved || !saved.ok) return { error: (saved && saved.why) || "It couldn't be saved." };
      const index = r.files["MEMORY.md"] || "";
      if (!index.includes("(" + n + ")")) memo.save(f, "MEMORY.md", index.replace(/\s*$/, index ? "\n" : "") + "- [" + n.replace(/\.md$/, "") + "](" + n + ") - what the person asked voice mode to remember\n");
      return { ok: true, folder: path.basename(f), name: n };
    },
  };
}

/** A short text of Coder's MEMORY.md for a folder, for the voice's instructions (kept short). */
function memoryText(memo, folder, max = 1500) {
  if (!folder) return "";
  try { const r = memo.list(folder); const t = r && r.ok && r.files && r.files["MEMORY.md"]; return t ? "Coder's memory notes for " + path.basename(folder) + " (MEMORY.md):\n" + String(t).slice(0, max) : ""; } catch { return ""; }
}

// ── WHEN THE SCREEN CAN'T BE USED (live tests 2026-12-20) ──
// With App access None the voice had no screen tools, so "open the calculator" went to Coder's window and then a suggestion to
// have Coder launch it from the command line. On Linux do_on_screen started, then said it couldn't read the screen, and the
// voice offered a retry. Now the voice keeps do_on_screen alone, which refuses at once with the reason.
/** The one place to change App access (the voice view's menu: Screen control, then App access). */
const SCREEN_PLACE = "Screen control → App access";
const SCREEN_UNSUPPORTED = "Screen control works on Mac and Windows only.";
const SCREEN_NONE = "App access is set to None. You can change it in " + SCREEN_PLACE + ".";
/** Why the voice can't use the screen now, or "" when it can. An unsupported computer first: nothing there can change it. */
function screenRefusal({ mode, supported } = {}) {
  if (supported === false) return SCREEN_UNSUPPORTED;
  if (mode === "none") return SCREEN_NONE;
  return "";
}
/** The voice's screen tools while they can't be used: do_on_screen only, saying it only answers why. */
function screenOffDefs(why) {
  const lead = "Screen control can't be used now (" + String(why || SCREEN_NONE) + "). Calling this only answers why: tell the person that reason plainly, as given, and never suggest another way to open or use the app (not Coder, not a command). ";
  return SCREEN_TOOL_DEFS.filter((t) => t.name === "do_on_screen").map((t) => ({ ...t, description: lead + t.description }));
}
/** The screen's tools for the voice: the screen Model's three, then the person's answers for it (allow_app, resume_computer). */
const SCREEN_DEFS = [...SCREEN_TOOL_DEFS, ...VOICE_COMPUTER_DEFS];
/** The voice's tools: Coder's, the screen's (screenOffDefs while `why` says it can't be used), then xAI's. */
function voiceToolDefs(why) { return [...TOOL_DEFS, ...(why ? screenOffDefs(why) : SCREEN_DEFS), ...XAI_TOOLS]; }
/** Every name the voice can be offered (its tool list with the screen on). */
const voiceToolNames = () => voiceToolDefs("").map((t) => t.name || t.type);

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
const KNOWN = new Set(voiceToolDefs("").filter((t) => t.type === "function").map((t) => t.name));
function makeVoiceTools({ page, memory = null, match = null, computer = null, screen = null, target = () => "", app = null, coderOff = () => false, screenGate = () => "" }) {
  const OPS = { start_chat: "start", send_to_chat: "send", stop_chat2: "stop", rename_chat2: "rename", list_chats: "list", read_chat2: "read", answer_approval: "answer", approve_plan: "plan" };
  return {
    /** `extra.words`: the person's own words since the voice last sent to the chat (the overlay's), for send_to_chat and start_chat. */
    async run(name, argsText, extra = {}) {
      let args = {};
      try { args = typeof argsText === "string" && argsText ? JSON.parse(argsText) : argsText && typeof argsText === "object" ? argsText : {}; } catch { return JSON.stringify({ error: "The tool's arguments weren't valid JSON." }); }
      if (!args || typeof args !== "object" || Array.isArray(args)) args = {};
      try {
        // (ONLY THE TOOLS IT IS OFFERED: a name it no longer has is refused, never done another way.)
        if (!KNOWN.has(name)) return JSON.stringify({ error: "There is no tool named " + String(name).slice(0, 60) + "." });
        // (stop_updates is done by the overlay; answered here too, in case a call reaches the app. With a chat it quiets that
        //  chat: the app's mute_chat, 2026-12-20.)
        if (name === "stop_updates") { if (!String(args.chat || "").trim()) return JSON.stringify({ ok: true }); name = "mute_chat"; }
        // (THE SCREEN MODEL, 2026-12-19: screen-agent.js, a model that sees the screen, working through computer control; the
        //  person's answers for it, allow_app and resume_computer, computer-tools.js.)
        // (REFUSED AT ONCE when the screen can't be used: App access None, or a computer screen control doesn't run on. Before the
        //  helper starts and before any "Allow?" is asked. screenRefusal.)
        if (SCREEN_TOOL_NAMES.includes(name) || VOICE_COMPUTER_NAMES.includes(name)) { const why = String((typeof screenGate === "function" && screenGate()) || ""); if (why) return JSON.stringify({ ok: false, error: why }); }
        if (SCREEN_TOOL_NAMES.includes(name)) return typeof screen === "function" ? String(await screen(name, args)) : JSON.stringify({ ok: false, error: SCREEN_NONE });
        if (VOICE_COMPUTER_NAMES.includes(name)) return typeof computer === "function" ? String(await computer(name, args)) : JSON.stringify({ ok: false, error: SCREEN_NONE });
        if (MEMORY_TOOLS.has(name)) return JSON.stringify(memory ? memory[name](args) : { error: "Memory isn't available." }).slice(0, 12000);
        if (NEEDS_CODER.has(name) && coderOff()) return JSON.stringify({ error: CODER_OFF, coderOff: true });
        const cur = String(target() || "");
        // (CODER'S WINDOW, 2026-12-20: open_chat and open_coder are one. Coder open and a chat picked: the page shows that chat
        //  and brings the window up, as open_chat did; otherwise the app opens (or brings up) Coder's window, as open_coder did.)
        if (name === "open_coder" && cur && !coderOff()) { const r = await page("open", { chat: cur }); return JSON.stringify(r == null ? { error: "Go Farther's window didn't answer. Open the app and try again." } : r).slice(0, 12000); }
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
        if (APP_TOOLS.has(name)) return JSON.stringify(app ? (await app(name, args)) || { error: "That didn't work." } : { error: "That isn't available." }).slice(0, 12000);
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
          return JSON.stringify(r == null ? { error: "Go Farther's window didn't answer. Open the app and try again." } : r).slice(0, 12000);
        }
      } catch (e) { return JSON.stringify({ error: String((e && e.message) || e).slice(0, 300) }); }
      return JSON.stringify({ error: "There is no tool named " + String(name).slice(0, 60) + "." });
    },
  };
}


module.exports = { SCREEN_PLACE, SCREEN_UNSUPPORTED, SCREEN_NONE, screenRefusal, screenOffDefs, SCREEN_DEFS, voiceToolDefs, voiceToolNames, TOOL_DEFS, XAI_TOOLS, CODER_CLASHES, voiceName, toolNames, PAGE_TOOLS, MEMORY_TOOLS, CHAT_TOOLS, TARGET_TOOLS, APP_TOOLS, NEEDS_CODER, CODER_OFF, makeMemoryTools, memoryText, makeVoiceTools, whereWords };
