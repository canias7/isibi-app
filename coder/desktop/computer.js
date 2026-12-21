// COMPUTER CONTROL (owner, 2026-12-17; docs/future-changes.md "Computer control", the approved plan).
// The voice can see the screen and use the mouse and keyboard in the person's apps. (Since 2026-12-19 the voice only, the owner:
// "Computer use (the screen) belongs to the voice only": Coder's chats have no screen tools, and main.js refuses a chat's step.
// The holders below are "voice", and other names only in the tests and the real-screen drivers.)
// It is the last resort: the chats first (connectors, commands, the Browser pane); this for native apps and things nothing
// else reaches (the voice's instructions say so).
//
// This file is the logic, with no Electron in it (so the tests can run it):
//   - The setting (App access): None (off), Limited (the default since 2026-12-19: a list of apps; those are used freely, any
//     other app asks first) or Full (any app). Exactly one is always set: anything else reads as Limited. A blocked list
//     (password managers, banking, payment, investing and crypto apps, Keychain Access) stays blocked in Limited and Full
//     unless the person removes them. Kept with the account's settings
//     (src/coder-routes.mjs prefs.computer); the page hands it to this app, which keeps a copy and enforces it.
//   - The Limited question, "Coder wants to use Excel. Allow?": Allow once (until that chat's turn ends, or the voice bubble
//     closes; it asks again next time) or Always in this chat (no more asking about that app in that chat), or Deny. Neither
//     changes the Limited list.
//   - One chat at a time: the first to act holds the computer; another waits in line, and goes when the first is done (its
//     turn ended, the voice closed, or it stayed idle for IDLE_MS).
//   - The Skydive rules (owner-approved): the person clicking the real mouse takes over at once (actions pause until they say
//     go on; since 2026-12-21 a click, not a move); a few seconds' pause with a chance to stop before a step that sends a message or deletes for good; Esc twice,
//     the voice key, or the tag's Stop stops it.
//   - A frame's size (about 1372x887, aspect kept) and the mapping between its pixels and the screen's points.
// computer-native.js does the clicks and keys on each system; main.js wires the overlay (computer-overlay.html) and the screen feed (computer-feed.js).
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MODES = Object.freeze(["none", "limited", "full"]);
/** Blocked unless the person removes them (owner, 2026-12-17: password managers, banking apps and Keychain Access). */
// TERMINALS AND SCRIPT RUNNERS (audit 2026-12-18): typing into one runs commands, and nothing here can check what is typed (the
// command rules of Manual and Auto never see keystrokes). So computer control asks about every typed text and key press there,
// even on Full and on the Limited list, showing what would be typed. Never "always".
// (2026-12-19: Windows' Linux shells (WSL and its distributions), bash, Windows Terminal by its process names, the console
//  host, and the Mac's Shortcuts app too.)
const SHELL_APPS = Object.freeze(["Terminal", "iTerm", "iTerm2", "Warp", "Ghostty", "Alacritty", "kitty", "WezTerm", "Hyper", "Tabby", "Windows Terminal", "WindowsTerminal", "wt", "OpenConsole", "conhost", "Console Window Host", "Command Prompt", "cmd", "cmd.exe", "PowerShell", "pwsh", "Windows PowerShell", "Git Bash", "bash", "zsh", "fish", "mintty", "ConEmu", "Cmder", "WSL", "wslhost", "Ubuntu", "Debian", "openSUSE", "Kali", "Script Editor", "Automator", "Shortcuts", "xterm", "gnome-terminal", "konsole"]);
/**
 * TYPED TEXT RUNS PROGRAMS HERE TOO (2026-12-19): Windows Explorer (its Run box, win+r's, and its address bar run what is typed
 * in them) and Windows' Search and Start menu (typing a name and Return opens it). Clicking there follows the setting as in any
 * app; each typed text or key press asks, as in a terminal.
 */
const TYPE_ASK_APPS = Object.freeze(["Windows Explorer", "File Explorer", "explorer", "SearchHost", "SearchApp", "SearchUI", "StartMenuExperienceHost", "ShellExperienceHost"]);
/**
 * THE MAC'S OWN PARTS ON THE SCREEN (2026-12-19): the menu bar (drawn by the Window Server), the Dock and the menu bar's icons
 * (Control Center, the clock). A click there is not a click in the app in front: they ask first, on Full too, unless the
 * Limited list names them. The menu bar is called "the menu bar".
 */
const SYSTEM_PARTS = Object.freeze(["Window Server", "Dock", "Control Center", "ControlCenter", "SystemUIServer", "Notification Center", "NotificationCenter", "Spotlight"]);
const DEFAULT_BLOCKED_V1 = Object.freeze(["1Password", "Bitwarden", "LastPass", "Dashlane", "KeePassXC", "Keychain Access", "Passwords", "Credential Manager", "PayPal", "Venmo", "Cash App", "Chase", "Bank of America", "Wells Fargo", "Capital One", "Revolut", "Monzo"]);
/** INVESTING, TRADING AND CRYPTO APPS (owner, 2026-12-19: "password managers, banking, payment, investing and crypto apps"). */
const BLOCKED_ADDED_V2 = Object.freeze(["Robinhood", "Coinbase", "Kraken", "Binance", "eToro", "Webull", "Interactive Brokers", "IBKR", "Trader Workstation", "Fidelity", "Schwab", "E*TRADE", "TD Ameritrade", "thinkorswim", "Ledger Live", "Exodus", "MetaMask"]);
const DEFAULT_BLOCKED = Object.freeze([...DEFAULT_BLOCKED_V1, ...BLOCKED_ADDED_V2]);
/**
 * WHICH DEFAULTS A SAVED SETTING HAS SEEN (`v`): a blocked list saved before version 2 gets BLOCKED_ADDED_V2 added once (the
 * ones it lacks); from then on it is kept as saved, so an app the person removed later isn't added again.
 */
const DEFAULTS_VERSION = 2;
/** The default mode for someone who never chose (and for anything that isn't one of MODES). */
const DEFAULT_MODE = "limited";
const MAX_APPS = 100;
const APP_NAME_MAX = 80;
/** A frame of the feed fits inside this, aspect kept, never larger than the screen (the reference's 3456x2234 → about 1372x887). */
const SHOT_MAX_W = 1372, SHOT_MAX_H = 887;
/** A holder that has done nothing for this long lets the next one in line go. */
const IDLE_MS = 120_000;
/** How long a chat waits in line before it gives up for this step. */
const WAIT_MS = 10 * 60_000;
/** The pause before a step that sends or deletes. */
const RISKY_PAUSE_MS = 3000;
/** Esc pressed twice within this. */
const ESC_GAP_MS = 800;

/** An app's name as typed in a list: trimmed, one line, not too long. */
const cleanApp = (s) => String(s == null ? "" : s).replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, APP_NAME_MAX);
/** A list of app names: cleaned, no empties, no duplicates (case does not matter), at most MAX_APPS. */
function cleanApps(list) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(list) ? list : typeof list === "string" ? list.split(/\r?\n/) : []) {
    const a = cleanApp(x);
    if (!a || seen.has(a.toLowerCase())) continue;
    seen.add(a.toLowerCase()); out.push(a);
    if (out.length >= MAX_APPS) break;
  }
  return out;
}
/**
 * The setting, checked: { mode, apps, blocked, v }. Exactly one mode: none, limited or full (anything else is Limited). A missing
 * blocked list is the default one; an empty one stays empty (the person removed them all).
 */
function cleanSettings(o) {
  const s = o && typeof o === "object" ? o : {};
  return { mode: MODES.includes(s.mode) ? s.mode : DEFAULT_MODE, apps: cleanApps(s.apps), blocked: Array.isArray(s.blocked) ? cleanApps(s.blocked) : [...DEFAULT_BLOCKED], v: DEFAULTS_VERSION };
}
/**
 * A SAVED SETTING FROM BEFORE DEFAULTS_VERSION (a file written by an older app, or the account's copy from an older page): its
 * blocked list gets the newer defaults it lacks, once (BLOCKED_ADDED_V2). One with `v` 2 or more is kept as it is, so an app
 * the person removed after that isn't added back. → the setting, checked.
 */
function migrateSettings(o) {
  const s = o && typeof o === "object" ? o : {};
  if (!Array.isArray(s.blocked) || Number(s.v) >= DEFAULTS_VERSION) return cleanSettings(s);
  return cleanSettings({ ...s, blocked: [...s.blocked, ...BLOCKED_ADDED_V2] });
}
/** This computer's copy of the setting (userData/computer.json), as the page last gave it. */
function makeSettingsStore(file, fsx = fs) {
  let cur = null;
  const write = () => { try { fsx.mkdirSync(path.dirname(file), { recursive: true }); fsx.writeFileSync(file, JSON.stringify(cur)); } catch { /* this run only */ } };
  const read = () => {
    if (cur) return cur;
    let saved = null;
    try { saved = JSON.parse(fsx.readFileSync(file, "utf8")); } catch { saved = null; }
    cur = migrateSettings(saved);
    // (A file saved before DEFAULTS_VERSION: its newer defaults added once, and written back so they are added only this once.)
    if (saved && typeof saved === "object" && !(Number(saved.v) >= DEFAULTS_VERSION)) write();
    return cur;
  };
  return {
    get: () => ({ ...read(), apps: [...read().apps], blocked: [...read().blocked] }),
    set(v) {
      // (What the page hands over is the account's copy: from an older page it is migrated the same way.)
      cur = migrateSettings(v);
      write();
      return { ...cur, apps: [...cur.apps], blocked: [...cur.blocked] };
    },
  };
}

// ── WHICH APP ──
/** An app's name as words: "Microsoft Excel.app" → ["microsoft", "excel"]. */
const words = (s) => String(s || "").toLowerCase().replace(/\.(app|exe)$/i, "").split(/[^a-z0-9]+/).filter(Boolean);
/** Whether a listed name means this app: its words appear, in order and together, in one of the app's names. "Excel" means
 *  "Microsoft Excel"; "Keychain Access" never means "Access". */
function appMatches(listed, names) {
  const want = words(listed);
  if (!want.length) return false;
  // (Written without spaces too, audit 2026-12-18: "com.apple.keychainaccess" or "KeychainAccess" is "Keychain Access", so an
  //  app named by its bundle id isn't let through a blocked list. Only a whole word of the name, never part of one.)
  const squashed = want.join("");
  for (const n of Array.isArray(names) ? names : [names]) {
    const have = words(n);
    for (let i = 0; i + want.length <= have.length; i++) if (want.every((w, k) => have[i + k] === w)) return true;
    if (want.length > 1 && (have.includes(squashed) || have.join("") === squashed)) return true;
  }
  return false;
}
/** The names an app goes by (what the system helper gave: its name, its process name, its bundle's last part, and its window's
 *  title). The title counts only for the blocked list (and covers): a window can be titled anything. */
const namesOf = (app) => (!app ? [] : typeof app === "string" ? [app] : [...appNames(app), app.title].filter(Boolean).map(String));
/** The app's own names, never its window's title (2026-12-19: on Windows a file named "Excel.txt" open in Notepad made Notepad
 *  count as Excel for the Limited list and the answers given). For the Limited list, answers, terminals and the name shown. */
const appNames = (app) => (!app ? [] : typeof app === "string" ? [app] : [app.name, app.process, app.bundle && String(app.bundle).split(".").pop()].filter(Boolean).map(String));
/** Whether the app is a terminal or script runner, by its own names (never its window title: a web page about a terminal is not one). */
const isShell = (app) => !!app && SHELL_APPS.some((a) => appMatches(a, appNames(app)));
/** Whether typed text there can run programs though it is no terminal (TYPE_ASK_APPS). */
const typeAsks = (app) => !!app && TYPE_ASK_APPS.some((a) => appMatches(a, appNames(app)));
/**
 * A NEVER-THESE APP'S NAME TYPED WHERE TEXT STARTS PROGRAMS (2026-12-20): into Windows' Search, Start, Run box or address bar
 * (TYPE_ASK_APPS), a terminal or the Mac's Spotlight. → the blocked name as listed, or "". Elsewhere (a document, a message)
 * a blocked app's name is only words.
 */
function launcherBlockedName(app, text, settings) {
  if (!app || !(typeAsks(app) || isShell(app) || appNames(app).some((n) => appMatches("Spotlight", [n])))) return "";
  const t = String(text == null ? "" : text);
  if (!t.trim()) return "";
  return cleanSettings(settings).blocked.find((b) => appMatches(b, [t])) || "";
}
/** Whether it is one of the Mac's own parts on the screen (SYSTEM_PARTS). */
const isSystemPart = (app) => !!app && SYSTEM_PARTS.some((a) => appMatches(a, appNames(app)));
/** The name to show and ask about. */
const shownName = (app) => (appNames(app).some((n) => appMatches("Window Server", [n])) ? "the menu bar" : cleanApp(appNames(app)[0] || (app && app.title) || "this app"));

/** Whose name a question is asked in: the voice is Go Farther's own (owner, 2026-12-20); a chat is Coder. */
const askerName = (who) => (who === "voice" ? "Go Farther" : "Coder");

/**
 * WHETHER AN APP MAY BE USED: { verdict: "off" | "self" | "blocked" | "allow" | "ask", app, why }.
 * `self`: Coder's own windows are never touched (a click there could answer its own cards). `grants`: this chat's answers.
 * `who`: who is asking ("voice" is Go Farther's voice, so its questions say "Go Farther wants to use Calculator. Allow?";
 * a chat's say "Coder wants…". Live voice test 2026-12-20: the voice asked in Coder's name).
 */
function decide({ settings, app, grants = null, self = false, step = "", who = "" }) {
  const s = cleanSettings(settings);
  const asker = askerName(who);
  const name = shownName(app);
  if (s.mode === "none") return { verdict: "off", app: name, why: "App access is set to None. You can change it in Screen control → App access." };
  if (self) return { verdict: "self", app: name, why: "That is Go Farther's own window: computer control never uses it." };
  const hit = s.blocked.find((b) => appMatches(b, namesOf(app)));
  // (The blocked name said as listed when the app goes by another name too: Windows' Credential Manager is a window of "Windows
  // Explorer", which isn't blocked itself. 2026-12-18.)
  if (hit) return { verdict: "blocked", app: name, why: (appMatches(hit, [name]) ? name : hit) + " is on the never-these list (Screen control → App access), so Go Farther never uses it." };
  // (A terminal or script runner: never allowed by the mode or the list. Looking and clicking need this turn's answer; typed text
  //  and key presses need an answer for that one step.)
  if (isShell(app)) {
    if (step === "type" || step === "key") {
      if (grants && grants.useStep && grants.useStep(name)) return { verdict: "allow", app: name, why: "" };
      return { verdict: "ask", shell: true, app: name, why: asker + " wants to type into " + name + ". Typing there runs commands, and nothing can check what is typed, so you are asked every time. Allow?" };
    }
    if (grants && grants.has(name)) return { verdict: "allow", app: name, why: "" };
    return { verdict: "ask", shell: true, app: name, why: asker + " wants to use " + name + ". Typing there runs commands, so computer control asks before each typed text. Allow?" };
  }
  // (Windows Explorer's Run box and address bar, Search and Start: each typed text or key press asks, as in a terminal.)
  if (typeAsks(app) && (step === "type" || step === "key")) {
    if (grants && grants.useStep && grants.useStep(name)) return { verdict: "allow", app: name, why: "" };
    return { verdict: "ask", shell: true, app: name, why: asker + " wants to type into " + name + ". Text typed there can start programs (the Run box, the address bar, Search), so you are asked every time. Allow?" };
  }
  // (The Mac's menu bar, Dock and menu bar icons: asked first, on Full too, unless the Limited list names them.)
  if (isSystemPart(app) && !s.apps.some((a) => appMatches(a, appNames(app)))) {
    if (grants && grants.has(name)) return { verdict: "allow", app: name, why: "" };
    return { verdict: "ask", app: name, why: asker + " wants to use " + name + ". It is part of the Mac itself, not an app's window, so you are asked first. Allow?" };
  }
  if (s.mode === "full") return { verdict: "allow", app: name, why: "" };
  if (s.apps.some((a) => appMatches(a, appNames(app)))) return { verdict: "allow", app: name, why: "" };
  if (grants && grants.has(name)) return { verdict: "allow", app: name, why: "" };
  return { verdict: "ask", app: name, why: asker + " wants to use " + name + ". Allow?" };
}

/**
 * ONE CHAT'S ANSWERS TO THE LIMITED QUESTION (owner, 2026-12-17): "once" lasts until that chat's turn ends (or the voice bubble
 * closes): `endTurn()` forgets them; "chat" lasts as long as the chat. Neither touches the Limited list.
 */
function makeGrants() {
  const once = new Set(), chat = new Set(), step = new Set();
  const key = (a) => cleanApp(a).toLowerCase();
  return {
    give(app, scope) { const k = key(app); if (!k) return false; if (scope === "chat") chat.add(k); else if (scope === "once") once.add(k); else if (scope === "step") step.add(k); else return false; return true; },
    // (One typed text or key press in a terminal: used up by the step it was given for.)
    useStep(app) { const k = key(app); return step.delete(k); },
    has: (app) => once.has(key(app)) || chat.has(key(app)),
    scope: (app) => (chat.has(key(app)) ? "chat" : once.has(key(app)) ? "once" : ""),
    endTurn() { once.clear(); step.clear(); },
    clear() { once.clear(); chat.clear(); step.clear(); },
  };
}

// ── ONE CHAT AT A TIME ──
/**
 * The computer's line (owner, 2026-12-17: "lets leave it at 1 for now"). `take(who, label)` → a promise of true when it is
 * this one's turn (false when it gave up: `cancel(who)`, or WAIT_MS); the holder keeps it until `release(who)` or it stays idle
 * for IDLE_MS (`touch(who)` on each action). `onChange()` after every change, for the tag.
 */
function makeLine({ now = () => Date.now(), idleMs = IDLE_MS, waitMs = WAIT_MS, onChange = () => {}, setT = setTimeout, clearT = clearTimeout } = {}) {
  let holder = null; // { who, label, at }
  const queue = []; // { who, label, ok, timer }
  const change = () => { try { onChange(); } catch { /* the tag */ } };
  // (A REAL IDLE TIMER, 2026-12-19: an idle holder was let go only when something asked about the line, so a chat waiting in
  //  line could wait the full ten minutes behind one that had stopped working. Now a timer lets it go after idleMs.)
  let idleT = null;
  function arm() {
    if (idleT !== null) { clearT(idleT); idleT = null; }
    if (!holder || !queue.length) return;
    idleT = setT(() => { idleT = null; idleCheck(); arm(); }, Math.max(1, holder.at + idleMs - now()));
    if (idleT && typeof idleT.unref === "function") idleT.unref();
  }
  function next() {
    while (queue.length) {
      const q = queue.shift();
      clearT(q.timer);
      holder = { who: q.who, label: q.label, at: now() };
      q.ok(true); arm(); change(); return;
    }
    holder = null; arm(); change();
  }
  function idleCheck() { if (holder && now() - holder.at >= idleMs) next(); }
  return {
    take(who, label = "") {
      idleCheck();
      if (!holder || holder.who === who) { holder = { who, label: label || (holder && holder.label) || "", at: now() }; arm(); change(); return Promise.resolve(true); }
      const had = queue.find((q) => q.who === who);
      if (had) return had.p;
      const q = { who, label };
      q.p = new Promise((ok) => { q.ok = ok; });
      q.timer = setT(() => { const i = queue.indexOf(q); if (i >= 0) { queue.splice(i, 1); q.ok(false); change(); } }, waitMs);
      if (q.timer && typeof q.timer.unref === "function") q.timer.unref();
      queue.push(q); arm(); change();
      return q.p;
    },
    touch(who) { if (holder && holder.who === who) { holder.at = now(); arm(); } },
    release(who) {
      const i = queue.findIndex((q) => q.who === who);
      if (i >= 0) { const [q] = queue.splice(i, 1); clearT(q.timer); q.ok(false); change(); }
      if (holder && holder.who === who) next();
    },
    cancel(who) { this.release(who); },
    holder: () => { idleCheck(); return holder ? { who: holder.who, label: holder.label } : null; },
    waiting: () => queue.map((q) => ({ who: q.who, label: q.label })),
    position: (who) => queue.findIndex((q) => q.who === who) + 1,
  };
}

// ── THE PERSON TAKES OVER ──
/**
 * A CLICK takes over (Skydive rule 1; owner, 2026-12-21: "the mouse is too sensitive ... taking over is clicking on the screen
 * instead of just moving the mouse"). Any mouse button pressed by the person pauses the work at once; moving the mouse, scrolling
 * and typing don't (the reference app pauses on none of them: Esc stops it). The app's own steps are told first
 * (`ours(x, y, until)`): a click from then until a moment after is the app's. → `click(at)` true when it is the person's;
 * `move()` is never the person taking over.
 */
function makeTakeover({ graceMs = 350 } = {}) {
  let quietUntil = 0, pressing = 0;
  return {
    ours(x, y, until) { quietUntil = Math.max(quietUntil, Number(until) || 0); },
    /** A step that presses a mouse button itself (click, drag): `press(true)` before, `press(false, at)` when it ended. Every
     *  click in between is the app's, however long the step takes; the grace runs on from its end. */
    press(on, at) { if (on) pressing++; else { pressing = Math.max(0, pressing - 1); quietUntil = Math.max(quietUntil, Number(at) || 0); } },
    move() { return false; },
    click(at) { return !pressing && at > quietUntil + graceMs; },
    reset() { quietUntil = 0; },
  };
}
/** Esc twice within ESC_GAP_MS stops computer control (Skydive rule 5). `down(at)` → true on the second. */
function makeEscTwice(gapMs = ESC_GAP_MS) {
  let last = null;
  return { down(at) { if (last !== null && at - last <= gapMs) { last = null; return true; } last = at; return false; } };
}

// ── A STEP THAT SENDS OR DELETES ──
const SEND_WORDS = /^(send|send now|send message|send email|reply|reply all|post|tweet|publish|submit|share)\b/i;
const DELETE_WORDS = /^(delete|delete permanently|permanently delete|empty trash|empty bin|empty recycle bin|erase|remove permanently|delete forever|delete account)\b/i;
/**
 * Whether a step sends a message or deletes for good (Skydive rule 2): the model says so (`risky: "send" | "delete"`), or the
 * button it clicks by name is one. → "send" | "delete" | "".
 */
function riskyStep(name, args = {}, element = null) {
  const a = args && typeof args === "object" ? args : {};
  if (a.risky === "send" || a.risky === "delete") return a.risky;
  if (returnSends(name, a)) return "send";
  if (!/^(click|double_click)$/.test(String(name || "").replace(/2$/, ""))) return "";
  const label = String((element && element.name) || "").trim();
  if (SEND_WORDS.test(label)) return "send";
  if (DELETE_WORDS.test(label)) return "delete";
  return "";
}

/**
 * RETURN SENDS (2026-12-19): in a chat app or a form, Return (or cmd+Return, ctrl+Return) sends what was typed, the same as a
 * Send button. So a key step pressing it, and a typed text ending with a newline (it presses Return after), counts as one that
 * sends and gets the countdown. computer-run.js leaves out terminals (each typed text there is asked about already).
 */
function returnSends(name, a = {}) {
  const n = String(name || "").replace(/2$/, "");
  if (n === "type") return /\n\s*$/.test(String(a.text == null ? "" : a.text).replace(/\r/g, "\n"));
  if (n !== "key") return false;
  const k = parseKeys(a.keys || a.key);
  return !k.error && k.key === "return" && k.mods.every((m) => m === "cmd" || m === "ctrl");
}

/**
 * KEYS COMPUTER CONTROL DOESN'T PRESS (2026-12-19). On Windows, the Windows key's shortcuts open the Run box (win+r), Search,
 * Settings, the power menu with its terminals (win+x) and more: any of them can start a program the setting never saw. On a
 * Mac, cmd+space (Spotlight) opens any app or file by its typed name, scripts included. → why not, or "".
 */
function keyRefused(k, platform = process.platform) {
  if (!k || k.error) return "";
  if (platform === "win32" && k.mods.includes("cmd")) return "Computer control doesn't press the Windows key: its shortcuts open the Run box, Search and system menus, which can start any program. Open an app with open_app, or click.";
  if (platform === "darwin" && k.key === "space" && k.mods.includes("cmd")) return "Computer control doesn't press cmd+space: Spotlight opens any app or file by its typed name. Open an app with open_app, or click.";
  return "";
}

/**
 * OPEN_APP TAKES AN INSTALLED APP'S NAME ONLY (2026-12-19). Windows' Start-Process and the Mac's launcher also open a file, a
 * script or a web address given in its place, so a path (/ \\ :), a web address or other scheme, a file's ending such as .bat or
 * .command, and characters no app name has are refused. → why not, or "".
 */
const SCRIPT_ENDINGS = /\.(app|exe|bat|cmd|com|ps1|psm1|psd1|vbs|vbe|js|jse|mjs|wsf|wsh|hta|msc|msi|msp|lnk|url|scr|pif|cpl|reg|inf|jar|py|pyw|pl|rb|sh|bash|zsh|command|tool|scpt|scptd|applescript|workflow|terminal|webloc|inetloc|desktop|appref-ms|settingcontent-ms|library-ms|search-ms)$/i;
function appNameRefused(name) {
  const n = cleanApp(name);
  if (!n) return "Give the app's name.";
  const no = "Give an installed app's name, like Excel or Notes: open_app doesn't open files, scripts or web addresses.";
  if (/[\\/:]/.test(n) || /^[a-z][a-z0-9+.-]*:/i.test(n)) return no;
  if (/[~%$`"<>|;*?\u0000-\u001f]/.test(n) || /^[.-]/.test(n)) return no;
  if (SCRIPT_ENDINGS.test(n)) return no;
  return "";
}

// ── THE SCREENSHOT'S SIZE AND ITS COORDINATES ──
/** A frame's size for a screen of w x h points (or pixels): inside SHOT_MAX_W x SHOT_MAX_H, aspect kept, never larger. */
function shotSize(w, h, maxW = SHOT_MAX_W, maxH = SHOT_MAX_H) {
  const W = Math.max(1, Math.round(Number(w) || 1)), H = Math.max(1, Math.round(Number(h) || 1));
  const s = Math.min(1, maxW / W, maxH / H);
  return { width: Math.max(1, Math.round(W * s)), height: Math.max(1, Math.round(H * s)), scale: s };
}
/** A point in a frame → the screen's point (display bounds { x, y, width, height } in points). Clamped inside it. */
function toScreen(px, py, shot, bounds) {
  const sx = bounds.width / shot.width, sy = bounds.height / shot.height;
  const x = Math.min(bounds.x + bounds.width - 1, Math.max(bounds.x, Math.round(bounds.x + Number(px) * sx)));
  const y = Math.min(bounds.y + bounds.height - 1, Math.max(bounds.y, Math.round(bounds.y + Number(py) * sy)));
  return { x, y };
}
/** A screen point → the frame's pixel (or null when it is off this screen). */
function toShot(x, y, shot, bounds) {
  if (x < bounds.x || y < bounds.y || x >= bounds.x + bounds.width || y >= bounds.y + bounds.height) return null;
  return { x: Math.round((x - bounds.x) * shot.width / bounds.width), y: Math.round((y - bounds.y) * shot.height / bounds.height) };
}
/** A screen rectangle → the frame's (clipped), or null when none of it shows. */
function rectToShot(r, shot, bounds) {
  const x0 = Math.max(bounds.x, r.x), y0 = Math.max(bounds.y, r.y), x1 = Math.min(bounds.x + bounds.width, r.x + r.width), y1 = Math.min(bounds.y + bounds.height, r.y + r.height);
  if (x1 <= x0 || y1 <= y0) return null;
  const kx = shot.width / bounds.width, ky = shot.height / bounds.height;
  return { x: Math.round((x0 - bounds.x) * kx), y: Math.round((y0 - bounds.y) * ky), width: Math.max(1, Math.round((x1 - x0) * kx)), height: Math.max(1, Math.round((y1 - y0) * ky)) };
}

// ── KEYS ──
const MOD_NAMES = { cmd: "cmd", command: "cmd", meta: "cmd", super: "cmd", win: "cmd", windows: "cmd", ctrl: "ctrl", control: "ctrl", alt: "alt", option: "alt", opt: "alt", shift: "shift", fn: "fn" };
const KEY_NAMES = { enter: "return", return: "return", esc: "escape", escape: "escape", tab: "tab", space: "space", backspace: "backspace", delete: "delete", del: "delete", up: "up", down: "down", left: "left", right: "right", home: "home", end: "end", pageup: "pageup", pagedown: "pagedown", page_up: "pageup", page_down: "pagedown", arrowup: "up", arrowdown: "down", arrowleft: "left", arrowright: "right", insert: "insert" };
/** "cmd+shift+s", "Return", "ctrl+Page_Down" → { mods: ["cmd", "shift"], key: "s" }, or { error }. */
function parseKeys(text) {
  const parts = String(text || "").split("+").map((x) => x.trim()).filter(Boolean);
  if (!parts.length || parts.length > 5) return { error: "Give one key, maybe with modifiers, like cmd+s or Return." };
  const mods = [];
  for (const p of parts.slice(0, -1)) { const m = MOD_NAMES[p.toLowerCase()]; if (!m) return { error: "\"" + p.slice(0, 20) + "\" is not a modifier (cmd, ctrl, alt, shift)." }; if (!mods.includes(m)) mods.push(m); }
  const raw = parts[parts.length - 1], low = raw.toLowerCase().replace(/[\s-]/g, "");
  const key = KEY_NAMES[low] || (/^f([1-9]|1[0-9]|20)$/.test(low) ? low : raw.length === 1 ? raw.toLowerCase() : "");
  if (!key) return { error: "\"" + raw.slice(0, 20) + "\" is not a key I know. Use a letter, a digit, F1–F20, Return, Escape, Tab, Space, Backspace, Delete, arrows, Home, End, PageUp or PageDown." };
  return { mods, key };
}

// ── TYPING, READ BACK (2026-12-18) ──
const FIELD_SHOWN_MAX = 400;
const plainText = (s) => String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
/**
 * What the type step adds to its answer, from the helper's { method, field } (computer-native.js type). Nothing when the field
 * couldn't be read or holds the text as typed; otherwise the field's text, plainly, so the model sees a change made by the
 * app (autocorrect, a capital letter, a length limit, a mask). A note too when pasting didn't work and it was typed key by key.
 */
function typedCheck(text, r) {
  const keys = r && r.method === "keys" ? " (The field took no paste, so it was typed key by key.)" : "";
  if (!r || typeof r.field !== "string") return keys;
  const want = plainText(text).replace(/\n+$/, "");
  const field = plainText(r.field);
  if (!want || field.includes(want)) return keys;
  const shown = field.length > FIELD_SHOWN_MAX ? field.slice(0, FIELD_SHOWN_MAX) + "…" : field;
  return keys + " The text isn't in the field as typed: the field now shows: " + JSON.stringify(shown) + ".";
}

// ── THE TOOLS' NAMES ──
/** The steps' own names (a chat's tools once, gone from the chats since 2026-12-19); the voice's tools are these with a 2. */
// (No screenshot tool: the screen is seen through the feed, computer-feed.js; look waits for it to change. Owner, 2026-12-17.)
const CHAT_TOOL_NAMES = Object.freeze(["look", "list_elements", "click", "double_click", "right_click", "type", "key", "scroll", "drag", "open_app", "show_on_screen"]);
/**
 * THE STEPS THAT ACT (2026-12-18): clicking, typing, keys, dragging and opening an app. A chat's permission mode can hold them
 * at the gate (computer-run.js act, `ctx.gate`): "manual" asks the person once per app each turn, "auto" has each one judged
 * by the chat's safety check. Looking, listing, scrolling and pointing never wait there.
 */
const ACTING_STEPS = Object.freeze(["click", "double_click", "right_click", "type", "key", "drag", "open_app"]);
const VOICE_EXTRA = Object.freeze(["resume_computer"]);
const base = (n) => String(n || "").replace(/2$/, "");

module.exports = { MODES, DEFAULT_MODE, DEFAULTS_VERSION, DEFAULT_BLOCKED_V1, BLOCKED_ADDED_V2, ACTING_STEPS, SHELL_APPS, TYPE_ASK_APPS, SYSTEM_PARTS, isShell, typeAsks, launcherBlockedName, isSystemPart, appNames, returnSends, keyRefused, appNameRefused, DEFAULT_BLOCKED, MAX_APPS, SHOT_MAX_W, SHOT_MAX_H, IDLE_MS, WAIT_MS, RISKY_PAUSE_MS, ESC_GAP_MS, cleanApp, cleanApps, cleanSettings, migrateSettings, makeSettingsStore, words, appMatches, namesOf, shownName, decide, makeGrants, makeLine, makeTakeover, makeEscTwice, riskyStep, shotSize, toScreen, toShot, rectToShot, parseKeys, typedCheck, FIELD_SHOWN_MAX, CHAT_TOOL_NAMES, VOICE_EXTRA, base };
