// CODER'S SAFETY CHECKS (2026-11-05, the owner: "make sure u do everything in a
// different files, dont mix with the sites agent"). Plain functions, no I/O.
//
// Coder works like a developer at a terminal: one `bash` command at a time,
// inside its own container, in its project's folder. These checks are what
// stands between the model's command and the shell:
//
//   commandProblem  a command that could break the sandbox, read its secrets,
//                   or never end is refused before it runs, with the reason.
//   cleanEnv        every command runs with a bare environment: the container's
//                   own keys (the model key) are never visible to a command.
//   capOutput       what a command printed is cut to a bounded head and tail,
//                   the cut said in words, never silent.
//   scrub           anything shaped like a key is blanked before the model or
//                   the owner sees it.
import { inputErrorText, customIssue } from "./coder-zodtext.mjs";
/** Claude Code's words for a find with both -prune and -delete (as coder-bashcheck.mjs FIND_PRUNE_DELETE). */
const FIND_PRUNE_DELETE_TEXT = "find: -prune does nothing with -delete, because -delete visits each folder's contents first. Nothing was deleted. Use -exec rm {} + in place of -delete.";
// (This file is also bundled into the Worker, which has no process: the pid exists only on Coder's machine.)
const SELF_PID = typeof process !== "undefined" && process && process.pid ? process.pid : 0;


export const PROJECT_ROOT = "/work";
/**
 * A COMMAND OVER 10,000 CHARACTERS IS ASKED ABOUT (Claude Code's permissions docs: "Commands longer than 10,000 characters
 * always prompt because they exceed what the analysis parses"; Coder refused any over 8,000), on a card; one past
 * COMMAND_HARD_MAX is never run (write long files with the write tool).
 */
export const MAX_COMMAND_CHARS = 10_000;
export const COMMAND_HARD_MAX = 100_000;
export const MAX_OUTPUT_CHARS = 12000;
export const DEFAULT_TIMEOUT_S = 120;
export const MAX_TIMEOUT_S = 600;
/**
 * THE SETUP SCRIPT'S LIMIT, 64 KB (like Claude Code's): what Environment takes is all that runs.
 * (Live comparison, 2026-11-07: settings took 64 KB, but the machine ran only the first 20,000 characters.)
 */
export const SETUP_SCRIPT_MAX = 65536;

// Each: [pattern, why]. Read against the command as typed.
const REFUSED = [
  // (No single word refuses a command any more: shutdown, reboot, mkfs, su and the like, even in a grep or a commit message,
  // were refused before. Run for real, they go the normal way: a card, or the checker in Auto, as in Claude Code.)
  // Removals are read as Claude Code reads them (coder-bashcheck.mjs, dangerousRm), with its words.
  [/:\(\)\s*\{\s*:\|:&\s*\};:/, "it is a fork bomb"],
  [/\bdd\s+[^|;&]*of=\/dev\/(?!(?:null|zero|stdout|stderr|tty)(?:[\s;&|)"']|$))/, "it writes straight to a device"],
  [/\/proc\/[0-9a-z]+\/environ\b/, "it reads another process's secrets"],
  // (`pkill node` was refused here too, from before the commands' own sandbox: they can't see Coder's service, and Claude
  // Code refuses only a pkill pattern that matches its own process. Bash docs pass 5.)
  [/\bkill\s+-9\s+1\b|\bkill\s+(?:-[sn]\s+\w+\s+|-\w+\s+|--\s+)+-1(?![\w-])/, "it would stop Coder itself"],
  [/\b(chmod|chown)\s+(-R\s+)?[^ ]*\s+\/(\s|$)/, "it changes the whole machine's permissions"],
];

/** Why this command may not run ("" when it may). */
/**
 * A RAW CONTROL CHARACTER IN A COMMAND (Claude Code: its Bash tool refuses "a raw control character other than a tab or
 * newline"). In Coder the owner reads the command in the chat and on its card, where such a character would hide part of it.
 * (Claude Code 2.1.325's raw program: the check is a refinement of the `command` input of Bash, PowerShell and Monitor, "command
 * contains control characters that would be hidden in the approval dialog", so the model is told it as any input its schema
 * refuses: "InputValidationError: " and, with no missing, unexpected or wrongly typed parameter, zod's own message, the issue as
 * JSON (its w0). 2026-11-14, round 3; before, Coder's own capitalized sentence with two of its own.)
 */
export const CONTROL_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/;
export const CONTROL_MESSAGE = "command contains control characters that would be hidden in the approval dialog";
export const CONTROL_REFUSED = inputErrorText("Bash", [customIssue(CONTROL_MESSAGE, ["command"])]);
/**
 * TWO INVISIBLE CHARACTERS THE POWERSHELL TOOL REFUSES too (Claude Code's errors reference: "PowerShell tool: also U+FEFF or
 * U+180E"; Bash docs pass 9), in its words.
 */
export const PS_INVISIBLE = /[\uFEFF\u180E]/;
export const PS_INVISIBLE_REFUSED = "command contains the invisible character U+FEFF (byte order mark) or U+180E (Mongolian vowel separator), and was not run. Remove the character, keep the text that needs it in a file that the command reads, or write it as $([char]0xFEFF) or $([char]0x180E) inside a double-quoted string";
export function commandProblem(command, { powershell = false } = {}) {
  const c = typeof command === "string" ? command : "";
  if (!c.trim()) return "the command is empty";
  if (c.length > COMMAND_HARD_MAX) return "the command is over " + COMMAND_HARD_MAX.toLocaleString("en-US") + " characters; write long files with the write tool, in several steps";
  if (CONTROL_CHARS.test(c)) return CONTROL_REFUSED;
  if (powershell && PS_INVISIBLE.test(c)) return PS_INVISIBLE_REFUSED;
  for (const [re, why] of REFUSED) if (re.test(c)) return "refused: " + why;
  return "";
}

/** Root's own folders: the only ones on the PATH of a command run as root. */
export const SYSTEM_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
/** The AI's home on Coder's machine, unless the service is given another (one on the chat's own disk, when it has one). */
export const DEV_HOME = "/home/dev";

/**
 * The environment a command runs with: nothing from the container's own, so no
 * key is ever in reach.
 *
 * ALL OF CLAUDE CODE'S TOOLS (owner, 2026-11-07: "can we install all the tools
 * we need?"): the AI's commands find every tool on the machine (Node 22 first,
 * like Claude Code's machine; Ruby through rbenv; Go; Rust; Java; Chrome;
 * Docker without admin rights), and what they install for themselves (npm -g,
 * pip, gem, cargo install, go install) and every download cache go in their
 * own home, never in the project. The home was the project folder itself, so a
 * cache could have been saved to the branch.
 *
 * A command run as root (`root: true`: the setup script's apt lines) gets
 * root's own folders only, never a folder the AI's user can write to, where it
 * could leave a program for root to run.
 */
export function cleanEnv(home, { root = false } = {}) {
  // (What Claude Code's cloud machine gives its commands, seen on one, 2026-11-11: TERM=linux, no LANG, CI or NO_COLOR, which
  // change what tools do (with CI=1 pnpm won't update a lockfile, Jest won't write a new snapshot), and its
  // DEBIAN_FRONTEND, PYTHONUNBUFFERED and IS_SANDBOX: Bash docs pass 9.)
  const base = {
    TERM: "linux",
    DEBIAN_FRONTEND: "noninteractive",
    PYTHONUNBUFFERED: "1",
    IS_SANDBOX: "1",
    npm_config_update_notifier: "false",
    npm_config_fund: "false",
    npm_config_audit: "false",
  };
  if (root) return { PATH: SYSTEM_PATH, HOME: "/root", ...base };
  const h = home || DEV_HOME;
  return {
    // Ubuntu's own end of a user's PATH too (live test, 2026-11-08: cowsay, installed with apt-get, is in /usr/games).
    PATH: [h + "/.local/bin", h + "/.npm-global/bin", h + "/.cargo/bin", h + "/go/bin", "/opt/rbenv/shims", "/opt/node22/bin", "/opt/cargo/bin", "/usr/local/go/bin", SYSTEM_PATH, "/usr/games", "/usr/local/games"].join(":"),
    HOME: h,
    ...base,
    npm_config_prefix: h + "/.npm-global",
    PIP_BREAK_SYSTEM_PACKAGES: "1",
    RBENV_ROOT: "/opt/rbenv",
    RUSTUP_HOME: "/opt/rustup",
    CARGO_HOME: h + "/.cargo",
    GOPATH: h + "/go",
    JAVA_HOME: "/usr/lib/jvm/java-21-openjdk-amd64",
    CHROME_PATH: "/usr/bin/google-chrome",
    // require("playwright") from any folder, with the browsers the image installed (like Claude Code's machine).
    NODE_PATH: "/opt/node22/lib/node_modules",
    PLAYWRIGHT_BROWSERS_PATH: "/opt/pw-browsers",
    NVM_DIR: h + "/.nvm",
    XDG_RUNTIME_DIR: h + "/.docker-run",
    DOCKER_HOST: "unix://" + h + "/.docker-run/docker.sock",
    // GIT AND GH NEVER WAIT FOR A TYPED LOGIN, AND git@github.com: ADDRESSES GO BY HTTPS (Claude Code's cloud machine's own
    // settings, seen 2026-11-11; Bash docs pass 9).
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: "",
    GCM_INTERACTIVE: "never",
    GH_NO_UPDATE_NOTIFIER: "1",
    GIT_CONFIG_COUNT: "3",
    GIT_CONFIG_KEY_0: "credential.interactive", GIT_CONFIG_VALUE_0: "false",
    GIT_CONFIG_KEY_1: "url.https://github.com/.insteadOf", GIT_CONFIG_VALUE_1: "git@github.com:",
    GIT_CONFIG_KEY_2: "url.https://github.com/.insteadOf", GIT_CONFIG_VALUE_2: "ssh://git@github.com/",
    // (The AWS and Google tools' placeholder logins, as Claude Code's machine has: the gate signs a request with a saved key
    // of that kind, so the tools run without one of their own.)
    AWS_ACCESS_KEY_ID: "proxy-injected",
    AWS_SECRET_ACCESS_KEY: "proxy-injected",
    CLOUDSDK_AUTH_ACCESS_TOKEN: "proxy-injected",
  };
}

/**
 * PGREP, PKILL AND PIDWAIT LEAVE THE COMMAND'S OWN SHELLS OUT (Bash docs pass 5; Claude Code 2.1.321: "Fixed `pkill`,
 * `pgrep` and `pidwait` in cloud sessions matching the session's own parent processes"; its shell snapshot shadows them
 * with functions that add procps' --ignore-ancestors when the installed one knows it). Each command runs as
 * `bash -c "<the command>"`, so before this `pgrep -f vite` always found its own shell, and `pkill -f "npm run dev"` ended the
 * very command that ran it. (Here, not in server.mjs, whose root never runs these: a root-safety test keeps it so.)
 */
/**
 * A PKILL WHOSE PATTERN MATCHES CODER'S OWN SERVICE IS REFUSED (Claude Code on Linux, v2.1.214: "tests the pattern with pgrep
 * first and refuses when its own process ID is in the result"), in Claude Code's words, word for word. The pattern is tried
 * with pgrep (the signal options left out); where the commands cannot see the service, pgrep never finds it and pkill runs.
 */
export const pkillRefusal = (pid) => "pkill: refusing to run — this pattern matches Coder's own process (PID " + pid + "). Narrow the pattern, or target your own children with `pkill -P $$ ...`.";
/**
 * THE NAMES CODER'S OWN SERVICE RUNS UNDER (its machine runs `node server.mjs`; its Worker is gofarther-coder). A pkill
 * pattern is tried against these itself, since the commands cannot see the service's process, so pgrep alone never found
 * it and `pkill -f coder` ran (live test of the parameters tab, 2026-11-24).
 */
export const SELF_NAMES = ["node server.mjs", "node", "server.mjs", "gofarther-coder", "coder"];
const shq = (t) => "'" + String(t).replace(/'/g, "'\\''") + "'";
export const PKILL_GUARD = [
  "    local __a=() __x __s= __p= __n",
  '    for __x in ${1+"$@"}; do',
  '      if [ -n "$__s" ]; then __s=; continue; fi',
  '      case "$__x" in --signal) __s=1 ;; --signal=*|-[0-9]*|-SIG*|-KILL|-TERM|-HUP|-INT|-QUIT|-USR1|-USR2|-STOP|-CONT|-e|--echo|-c|--count) ;; *) __a+=("$__x") ;; esac',
  "    done",
  '    for __x in "${__a[@]}"; do case "$__x" in -*) ;; *) __p="$__x" ;; esac; done',
  '    if [ -n "$__p" ]; then for __n in ' + SELF_NAMES.map(shq).join(" ") + "; do",
  '      if [[ "$__n" =~ $__p ]] 2>/dev/null; then printf \'%s\\n\' ' + shq(pkillRefusal(SELF_PID)) + " >&2; return 1; fi",
  "    done; fi",
  '    if \\builtin command pgrep "${__a[@]}" 2>/dev/null | grep -qx "' + SELF_PID + '"; then',
  "      printf '%s\\n' " + "'" + pkillRefusal(SELF_PID).replace(/'/g, "'\\''") + "' >&2",
  "      return 1",
  "    fi",
];
/**
 * find WITH BOTH -prune AND -delete, REFUSED WHEN IT RUNS TOO (Claude Code 2.1.353's own find wrapper in its shell: a word
 * that is exactly -prune and one that is exactly -delete; "Nothing was deleted", exit 2). Coder's loop refuses the plain ones
 * before they run (coder-bashcheck.mjs findPruneDelete); this catches one built when it runs (eval, a variable). 2026-12-19.
 */
export const FIND_GUARD = [
  "\\builtin unalias find 2>/dev/null || true",
  "function find {",
  "  if [[ \" ${1+$*} \" == *' -prune '* && \" ${1+$*} \" == *' -delete '* ]]; then",
  "    printf '%s\\n' " + "'" + FIND_PRUNE_DELETE_TEXT.replace(/'/g, "'\\''") + "' >&2; return 2",
  "  fi",
  '  \\builtin command find ${1+"$@"}',
  "}",
].join("\n") + "\n";
export const PROC_WRAPPERS = ["pkill", "pgrep", "pidwait"].map((n) => [
  "\\builtin unalias " + n + " 2>/dev/null || true",
  "if \\builtin command -v " + n + " >/dev/null 2>&1; then",
  "  function " + n + " {",
  ...(n === "pkill" ? PKILL_GUARD : []),
  '    case "$(\\builtin command ' + n + ' --help 2>&1)" in',
  '      *--ignore-ancestors*) set -- --ignore-ancestors ${1+"$@"} ;;',
  "    esac",
  "    \\builtin command " + n + ' ${1+"$@"}',
  "  }",
  "fi",
].join("\n")).join("\n") + "\n" + FIND_GUARD;
/** A timeout in seconds the model asked for, bounded. */
export function readTimeout(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_TIMEOUT_S;
  return Math.min(Math.round(n), MAX_TIMEOUT_S);
}

export const KEYISH = [
  /\b(?:sk|pk|rk|whsec)_(?:live|test)_[A-Za-z0-9]{6,}\b/g,
  /\b(?:xai|sk-ant|sk-proj|sk)-[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/g,
];
/**
 * A VARIABLE OF THE OWNER'S WHOSE VALUE IS HIDDEN IN THE CHAT (round 5 of the live test, 2026-11-12, the owner: "fix all 10"):
 * its name says it holds a secret (a part of it is KEY, TOKEN, SECRET, PASSWORD, AUTH, CREDENTIALS, …, or ends in one, as
 * APIKEY), or its value looks like one (a known key's shape, a web address with a login in it, or 16 or more characters
 * of letters and digits mixed, with no spaces, not a path or a plain web address). Plain words, numbers, paths and settings
 * (`false`, `bash`, `/opt/tools`) are not: Grok sees them anyway, and blanking them blanked the same words all through the chat.
 * The same check says which values Grok is told never to print (varsNote, Coder's machine).
 */
const SECRET_NAME_PARTS = new Set(["KEY", "KEYS", "TOKEN", "TOKENS", "SECRET", "SECRETS", "PASSWORD", "PASSWORDS", "PASSWD", "PASS", "PWD", "PASSPHRASE", "AUTH", "AUTHORIZATION", "CREDENTIAL", "CREDENTIALS", "CREDS", "PRIVATE", "SESSION", "COOKIE", "SIGNATURE", "CERT", "PAT", "DSN", "SALT", "OTP"]);
export function secretVar(name, value) {
  const v = String(value ?? "");
  if (v.length < 4) return false;
  if (String(name || "").toUpperCase().split(/[^A-Z0-9]+/).some((p) => SECRET_NAME_PARTS.has(p) || /.(?:KEY|TOKEN|SECRET|PASSWORD)$/.test(p))) return true;
  if (KEYISH.some((re) => v.search(re) >= 0)) return true;
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/\s@]+@/i.test(v)) return true;
  return v.length >= 16 && !/\s/.test(v) && /[A-Za-z]/.test(v) && /\d/.test(v) && !v.startsWith("/") && !/^[a-z][a-z0-9+.-]*:\/\//i.test(v);
}
/**
 * THE SECRET VALUES OF A LOCAL CHAT'S OWN ENVIRONMENT, HIDDEN IN WHAT IT GIVES (2026-12-22): a command, a file or a hook that printed
 * DB_PASSWORD's value showed it in the chat, sent it to the model and saved it with the chat; only key-shaped values were hidden.
 *
 * Which values: those of the variables that look secret (secretVar), as the Background window's, less the ones that are plain
 * words or settings all the same (AUTH=basic, SESSION_TIMEOUT=3600, a path, a plain web address): hiding those would blank
 * ordinary text all through the chat.
 *
 * The model gets a mark with the variable's name, [hidden:DB_PASSWORD], so that a file it writes back gets the real value again
 * (`realValues`), never the mark; the page, the saved steps and other chats get "[hidden]" (`hideForPage`).
 * A runner has one environment, so the list is this process's own (setLocalEnv sets it).
 */
const PLAIN_VALUES = new Set("true false none null undefined yes no on off auto basic bearer digest token tokens secret secrets password passwords passwd pass key keys auth admin administrator root user users username guest test tests testing demo example sample default changeme local localhost development dev production prod staging postgres postgresql mysql mariadb mongo mongodb redis sqlite rabbitmq oauth oauth2 jwt hs256 hs512 rs256 es256 sha256 sha512 session sessions cookie cookies memory file files database lax strict enabled disabled required optional public private".split(" "));
const PLACE_NAME = /(?:PATH|FILE|DIR|FOLDER|HOME|SOCK|SOCKET|URL|URI|HOST|HOSTNAME|DOMAIN|ENDPOINT|ISSUER|AUDIENCE)$/;
// (What every computer sets itself: the folder it is in, the desktop's session.)
const SYSTEM_NAME = /^(?:PWD|OLDPWD|INIT_CWD|LS_COLORS|DESKTOP_SESSION|GNUPGHOME|SESSIONNAME)$|^(?:XDG_|DBUS_|LC_|LANG|TERM)/;
const plainValue = (name, v) => {
  const n = String(name || "").toUpperCase();
  if (SYSTEM_NAME.test(n) || PLAIN_VALUES.has(v.toLowerCase()) || /^\d{1,5}$/.test(v)) return true;
  // (A path of this computer, whatever the name: a key's file is not the key, and paths stand all through a chat.)
  if (/^(?:~|\.{1,2})?\/(?:home|Users|etc|usr|var|opt|tmp|dev|run|root|private|mnt|srv|Volumes|Library|Applications|bin|lib|proc|snap)\/|^~\/|^\.{1,2}\/|^[A-Za-z]:[\\/]/.test(v)) return true;
  return PLACE_NAME.test(n) && !/^[a-z][a-z0-9+.-]*:\/\/[^/\s@]+@|[?&=]/i.test(v) && !KEYISH.some((re) => v.search(re) >= 0) && /^(?:https?:\/\/|\/)|^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?::\d+)?(?:$|\/)/i.test(v);
};
let HIDDEN = [];
/** The environment whose secret values are hidden from now on (null: none). */
export function setHiddenValues(env) {
  const list = [];
  const add = (value, mark, more = {}) => { if (value && !list.some((x) => x.value === value)) list.push({ value, mark, ...more }); };
  for (const [name, v] of Object.entries(env && typeof env === "object" ? env : {})) {
    if (typeof v !== "string" || !secretVar(name, v) || plainValue(name, v)) continue;
    const mark = "[hidden:" + name + "]", lines = v.split(/\r?\n/);
    // (A value of several lines, a private key: line by line, as a file is read and a command printed.)
    if (lines.length > 1) { lines.forEach((l, k) => { if (l.trim().length >= 12) add(l, "[hidden:" + name + ":L" + (k + 1) + "]"); }); }
    else add(v, mark, { short: v.length < 8 && /^[A-Za-z0-9_]+$/.test(v) });
    // (As it stands inside JSON text: a quote or a backslash in it is written with one more.)
    const j = JSON.stringify(v).slice(1, -1);
    if (j !== v) add(j, "[hidden:" + name + ":json]");
  }
  HIDDEN = list.sort((a, b) => b.value.length - a.value.length);
}
/** Whether this chat has any value to hide. */
export const hidesValues = () => HIDDEN.length > 0;
const reText = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** How much of a value (4 characters or more, not all) `text` ends with (`end`) or starts with. */
function pieceAt(text, value, end) {
  for (let k = Math.min(value.length - 1, text.length); k >= 4; k--) if (end ? text.endsWith(value.slice(0, k)) : text.startsWith(value.slice(-k))) return k;
  return 0;
}
/**
 * `text` with the values as their marks. `start`, `end`: it was cut there, so a piece of a value at that edge is hidden too.
 * `wrapped`: what a command printed, where a long value may be broken over lines (fold, base64 -w, a narrow table).
 */
export function hideValues(text, { start = false, end = false, wrapped = false } = {}) {
  let t = String(text == null ? "" : text);
  if (!HIDDEN.length || !t) return t;
  const flat = wrapped && t.includes("\n") ? t.replace(/\r?\n/g, "") : "";
  for (const h of HIDDEN) {
    // (A short one only as a word of its own: "hunter" is not taken out of "hunters".)
    if (t.includes(h.value)) t = h.short ? t.replace(new RegExp("(?<![A-Za-z0-9_])" + reText(h.value) + "(?![A-Za-z0-9_])", "g"), () => h.mark) : t.split(h.value).join(h.mark);
    if (flat && h.value.length >= 12 && h.value.length <= 4000 && flat.includes(h.value)) t = t.replace(new RegExp([...h.value].map(reText).join("(?:\\r?\\n)?"), "gu"), () => h.mark);
    if (end) { const k = pieceAt(t, h.value, true); if (k) t = t.slice(0, -k) + h.mark; }
    if (start) { const k = pieceAt(t, h.value, false); if (k) t = h.mark + t.slice(k); }
  }
  return t;
}
const MARK_RE = /\[hidden:[A-Za-z_][A-Za-z0-9_]*(?::json|:L\d+)?\]/g;
const ownMark = (m) => HIDDEN.some((h) => h.mark === m);
/** For people and what is saved of the steps: the values, and the model's marks for them, as "[hidden]". */
export const hideForPage = (text, o) => (HIDDEN.length ? hideValues(text, o).replace(MARK_RE, (m) => (ownMark(m) ? "[hidden]" : m)) : String(text == null ? "" : text));
/** Every string inside `v`, through `fn`; pictures and files carried as data are left. The same object when nothing changed. */
export function mapStrings(v, fn, skip = null) {
  if (typeof v === "string") return v.startsWith("data:") ? v : fn(v);
  if (!v || typeof v !== "object" || ArrayBuffer.isView(v)) return v;
  if (skip && skip(v)) return v;
  let out = null;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const x = mapStrings(v[i], fn, skip); if (x !== v[i]) { out = out || v.slice(); out[i] = x; } } return out || v; }
  for (const k of Object.keys(v)) { const x = mapStrings(v[k], fn, skip); if (x !== v[k]) { out = out || { ...v }; out[k] = x; } }
  return out || v;
}
/**
 * A LIST OF VALUES HIDDEN IN SAVED TEXT (2026-12-30; the Worker's, for a cloud chat's steps: coder-routes.mjs hideIn). `hiddenForms`:
 * each value, the longest first, as it stands and as it stands inside JSON; one of several lines, line by line too. `hideForms`:
 * `text` without them, also one broken over lines, and the piece of one left where a long text was cut.
 */
export function hiddenForms(values) {
  const out = new Set();
  for (const v0 of Array.isArray(values) ? values : []) {
    const v = String(v0 == null ? "" : v0);
    if (!v) continue;
    out.add(v);
    if (/\n/.test(v)) for (const l of v.split(/\r?\n/)) if (l.trim().length >= 12) out.add(l);
    const j = JSON.stringify(v).slice(1, -1);
    if (j !== v) { out.add(j); out.add(JSON.stringify(j).slice(1, -1)); }
  }
  return [...out].sort((a, b) => b.length - a.length);
}
const CUT_PIECE = 8, CUT_TEXT = 100;
export function hideForms(text, forms) {
  let t = String(text == null ? "" : text);
  if (!t || !forms.length) return t;
  const flat = t.includes("\n") ? t.replace(/\r?\n/g, "") : "";
  for (const v of forms) {
    if (t.includes(v)) t = t.split(v).join("[hidden]");
    if (flat && v.length >= 12 && v.length <= 4000 && flat.includes(v)) t = t.replace(new RegExp([...v].map(reText).join("(?:\\r?\\n)?"), "gu"), () => "[hidden]");
  }
  if (t.length < CUT_TEXT) return t;
  // (Where it was cut: at its end, and on both sides of "… [N characters not shown] …".)
  const parts = t.split(/(\n?… \[[^\]\n]*\](?: …)?\n?)/);
  for (let i = 0; i < parts.length; i += 2) for (const v of forms) {
    const end = pieceAt(parts[i], v, true); if (end >= CUT_PIECE) parts[i] = parts[i].slice(0, -end) + "[hidden]";
    const start = i ? pieceAt(parts[i], v, false) : 0; if (start >= CUT_PIECE) parts[i] = "[hidden]" + parts[i].slice(start);
  }
  return parts.join("");
}
/** The marks in a file tool's input as the real values again: what is written is never a mark. */
export const realValues = (v) => (HIDDEN.length ? mapStrings(v, (s) => s.replace(MARK_RE, (m) => { const h = HIDDEN.find((x) => x.mark === m); return h ? h.value : m; })) : v);
/** The variables whose marks are in a command or code, which would be run as the marks' own letters. */
export const marksIn = (v) => { const names = new Set(); if (HIDDEN.length) mapStrings(v, (s) => { for (const m of s.match(MARK_RE) || []) if (ownMark(m)) names.add(m.slice(8, -1).split(":")[0]); return s; }); return [...names]; };
/** Said to the model once, with its tools, in a chat that has values to hide. */
export const HIDDEN_VALUES_NOTE = "\n\nHIDDEN VALUES: a secret value of this chat's environment shows to you as a mark with its variable's name, [hidden:NAME]. In write, edit and notebook_edit, use the mark exactly as you see it where the real value stands: the app puts the real value in the file. In a command or code, use the variable itself, for example \"$NAME\".";

/** Anything shaped like a key, blanked; and the secret values of the chat's own environment (hideValues). */
export function scrub(text) {
  let t = hideValues(text, { wrapped: true });
  for (const re of KEYISH) t = t.replace(re, "[hidden]");
  return t;
}

/**
 * A COMMAND'S RESULT, AS CLAUDE CODE GIVES IT (its tools reference, Output limits, and Claude Code 2.1.319 itself, tried
 * on 2026-11-09): a command that worked comes back inline up to 30,000 characters ("(Bash completed with no output)"
 * when it printed nothing); past that, "<persisted-output>\nOutput too large (38KB). Full output saved to: <file>\n\n
 * Preview (first 2KB):\n…\n...\n</persisted-output>". A failure is "Exit code N" and its output, up to 10,000
 * characters; past that the first and last 5,000 of the first 30,000 read back, "... [N characters truncated] ...",
 * with no file. `isError`: from exitMeaning (grep's exit 1 is no failure).
 */
export const BASH_INLINE_MAX = 30_000, BASH_FAIL_MAX = 10_000, BASH_READ_BACK = 30_000, BASH_PREVIEW = 2_000;
export function kbSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  const one = (x) => x.toFixed(1).replace(/\.0$/, "");
  return n < 1024 ? n + " bytes" : n < 1024 * 1024 ? one(n / 1024) + "KB" : n < 1024 ** 3 ? one(n / 1024 / 1024) + "MB" : one(n / 1024 ** 3) + "GB";
}
/**
 * `inlineMax` and `readBack`: the environment's sizes (Coder's machine, bashOutputLimits; Claude Code's bashOutputMaxChars and
 * BASH_MAX_OUTPUT_LENGTH), 30,000 each by default.
 *
 * A COMMAND THAT WORKED AND PRINTED MORE THAN `readBack` IS SAVED, NEVER CUT (Claude Code 2.1.325, its raw program, read on
 * 2026-11-14, round 4; the owner: yes): its shell keeps the command's output file once the output passes
 * BASH_MAX_OUTPUT_LENGTH, reads that much of it back, and the model gets the file and a preview in its <persisted-output>
 * words. In a cloud session (its tengu_quiet_pike, on there) the preview is the first 500 characters and the last 1,500, from
 * the file's end ("Preview (start and end):\n…\n[… 45.3KB omitted …]\n…"), once the output passes `readBack` by more than
 * 1,500 bytes and is under 64 MB; otherwise its first 2,000 ("Preview (first 2KB):"). A PowerShell command, and one the owner
 * typed with ! (`ends` false), get only the first 2,000. Output past `inlineMax` but within `readBack` is saved as Claude Code
 * saves any long result, named by the result's own length. A failure is never saved (its tengu_parallel_sunrise is off).
 * With no file (one could not be made), what passes `readBack` is cut, said with Claude Code's "... [N lines truncated] ...".
 * `end`: the last bashEndBytes(readBack) bytes of the output file, as Coder's machine read them (outputEnd); `endAt`: how
 * many bytes come before them.
 */
export const BASH_CUT_MARK = "\n[… output cut here; the full output was saved to a file …]\n";
export const BASH_END_SHOWN = 1500, BASH_PERSIST_MAX = 64 * 1024 * 1024;
/** How many bytes of a long output's end are read back from its file (0: none): Claude Code's min(1,500, `readBack` - 500 - its cut mark), and one more. */
export function bashEndBytes(readBack = BASH_READ_BACK) {
  const k = Math.min(BASH_END_SHOWN, (Number(readBack) || 0) - (BASH_PREVIEW - BASH_END_SHOWN) - BASH_CUT_MARK.length);
  return k > 0 ? k + 1 : 0;
}
// (A text's first or last `n` characters, a letter of two halves never split: Claude Code's own cuts.)
const headChars = (s, n) => { if (n <= 0) return ""; if (s.length <= n) return s; const c = s.charCodeAt(n - 1); return s.slice(0, c >= 0xd800 && c <= 0xdbff ? n - 1 : n); };
const tailChars = (s, n) => { if (n <= 0) return ""; if (s.length <= n) return s; const t = s.slice(s.length - n); const c = t.charCodeAt(0); return c >= 0xdc00 && c <= 0xdfff ? t.slice(1) : t; };
/** A preview's start, by Claude Code's rule: all of it up to `n` characters; past that, to its last line break in the first `n` when that is past the half, else `n` characters. */
function previewOf(s, n) {
  if (s.length <= n) return { preview: s, more: false };
  const at = s.slice(0, n).lastIndexOf("\n");
  return { preview: headChars(s, at > n * 0.5 ? at : n), more: true };
}
/** A preview never opens or closes the block it is in (Claude Code: "<\" for an opening angle bracket before persisted-output). */
const untagged = (s) => s.replace(/<(?!\\)(?=[^A-Za-z0-9_\-<>]*?persisted[_-]output(?:[^A-Za-z0-9_-]|$))/giu, "<\\");
/** The end Claude Code shows of a long output: from its file's last bytes, from a line start when one is in their first half. */
function outputTail(end, endAt, total, back, hide = scrub) {
  const k = bashEndBytes(back) - 1;
  if (typeof end !== "string" || !end || k <= 0 || total >= BASH_PERSIST_MAX || total <= back + k) return "";
  let buf = Buffer.from(end), at = Number(endAt) || 0;
  if (buf.length > k + 1) { let i = buf.length - (k + 1); while (i < buf.length && (buf[i] & 0xc0) === 0x80) i++; at += i; buf = buf.subarray(i); }
  if (at < back) return "";
  const got = buf.toString("utf8"), nl = got.indexOf("\n");
  const whole = nl !== -1 && nl < got.length / 2;
  return hide(whole ? got.slice(nl + 1) : hideValues(got, { start: true })).replace(/^(\s*\n)+/, "").trimEnd();
}
/** How far past 10,000 characters a failure goes before it is cut (Claude Code 2.1.322: cut only past 11,024). */
export const BASH_FAIL_SLACK = 1024;
export function bashResultText({ output = "", isError = false, code = 0, size = null, file = "", inlineMax = BASH_INLINE_MAX, readBack = BASH_READ_BACK, truncatedAt = 0, tool = "Bash", end = "", endAt = 0, ends = true, hide = scrub }) {
  // The output's last line break is no part of what is shown (Claude Code, tried: "2c2\n< b\n---\n> c" from diff), nor any
  // white space at its end; and from a command that worked, nor blank lines at its start (Claude Code 2.1.322: its Bash result
  // drops /^(\s*\n)+/ and trims the end; Bash docs pass 9).
  const text = isError ? hide(output).trimEnd() : hide(output).replace(/^(\s*\n)+/, "").trimEnd();
  const total = Number.isFinite(size) && size !== null ? size : Buffer.byteLength(text);
  const inline = Number.isInteger(inlineMax) && inlineMax > 0 ? inlineMax : BASH_INLINE_MAX;
  const back = Number.isInteger(readBack) && readBack > 0 ? readBack : BASH_READ_BACK;
  if (!isError) {
    // ("(PowerShell completed with no output)" for a PowerShell command: Claude Code names its tool; Bash docs pass 9. One
    // that printed only white space past the window is saved all the same, its preview empty, as Claude Code's.)
    if (!text.length && !(file && total > back)) return "(" + (tool === "PowerShell" ? "PowerShell" : "Bash") + " completed with no output)";
    // (A file cut at its limit says so, in Claude Code 2.1.322's words: "Output exceeded the 64MB persist limit; only the
    // first 64MB were saved to: …"; Bash docs pass 8.)
    const saved = (n, cut) => (cut > 0
      ? "Output exceeded the " + kbSize(cut) + " persist limit; only the first " + kbSize(cut) + " were saved to: " + file
      : "Output too large (" + kbSize(n) + "). Full output saved to: " + file);
    // (The first 2,000 characters, to the last line break in them when that is past the first 1,000: Claude Code 2.1.322.)
    const firstPart = (s, n, cut) => { const p = previewOf(s, BASH_PREVIEW); return "<persisted-output>\n" + saved(n, cut) + "\n\nPreview (first 2KB):\n" + untagged(p.preview) + (p.more ? "\n...\n" : "\n") + "</persisted-output>"; };
    if (file && total > back) {
      // ITS FILE KEPT: what Claude Code reads back (the first `readBack` characters), and in a cloud session its end too.
      const head = hide(output).slice(0, back).replace(/^(\s*\n)+/, "").trimEnd();
      const tail = ends && tool !== "PowerShell" ? outputTail(end, endAt, total, back, hide) : "";
      if (!tail) return firstPart(head, total, Number(truncatedAt) || 0);
      const start = previewOf(headChars(head, back - BASH_CUT_MARK.length - tail.length), BASH_PREVIEW - BASH_END_SHOWN).preview;
      const last = tailChars(tail, BASH_END_SHOWN);
      const omitted = Math.max(0, total - Buffer.byteLength(start) - Buffer.byteLength(last));
      return "<persisted-output>\n" + saved(total, Number(truncatedAt) || 0) + "\n\nPreview (start and end):\n" + untagged(start) + "\n[… " + kbSize(omitted) + " omitted …]\n" + untagged(last) + "\n</persisted-output>";
    }
    if (text.length <= inline) {
      if (text.length <= back) return text;
      const rest = text.slice(back).split("\n").length;
      return text.slice(0, back) + "\n\n... [" + rest + " lines truncated] ...";
    }
    return file ? firstPart(text, text.length, 0) : capText(text, inline);
  }
  const full = ("Exit code " + code + "\n" + text.slice(0, back)).trimEnd();
  if (full.length <= BASH_FAIL_MAX + BASH_FAIL_SLACK) return full;
  return full.slice(0, BASH_FAIL_MAX / 2) + "\n\n... [" + (full.length - BASH_FAIL_MAX) + " characters truncated] ...\n\n" + full.slice(-BASH_FAIL_MAX / 2);
}
/**
 * A TIME AS CLAUDE CODE WRITES IT (2.1.322's own function: "45s", "2m 0s", "1h 0m 0s", "1d 2h 0m"), as in "Command timed out
 * after 2m 0s" (Bash docs pass 9).
 */
export function ccDuration(ms, { hideTrailingZeros = false } = {}) {
  const e = Number(ms) || 0;
  if (e < 60000) return e === 0 ? "0s" : e < 1 ? (e / 1000).toFixed(1) + "s" : Math.floor(e / 1000) + "s";
  let d = Math.floor(e / 86400000), h = Math.floor(e % 86400000 / 3600000), m = Math.floor(e % 3600000 / 60000), s = Math.round(e % 60000 / 1000);
  if (s === 60) { s = 0; m++; }
  if (m === 60) { m = 0; h++; }
  if (h === 24) { h = 0; d++; }
  // (`hideTrailingZeros`, as Claude Code's own option: "5m", "1h", "1h 30m".)
  const z = hideTrailingZeros;
  if (d > 0) return z && h === 0 && m === 0 ? d + "d" : z && m === 0 ? d + "d " + h + "h" : d + "d " + h + "h " + m + "m";
  if (h > 0) return z && m === 0 && s === 0 ? h + "h" : z && s === 0 ? h + "h " + m + "m" : h + "h " + m + "m " + s + "s";
  if (m > 0) return z && s === 0 ? m + "m" : m + "m " + s + "s";
  return s + "s";
}
/**
 * WHAT A COMMAND MOVED TO THE BACKGROUND AT ITS TIMEOUT HAD PRINTED, as Claude Code 2.1.322 shows it (Bash docs pass 9): the
 * last 2,000 bytes of its output, from the start of a line when earlier output was left out, under "[… earlier output
 * omitted; full output: <file>]"; no blank lines at the start, no white space at the end. `tail`: the last bytes it printed
 * (at least 2,000 when it printed that much); `total`: all it printed, in bytes.
 */
export const MOVED_TAIL = 2000;
export function movedSoFar(tail, total, file) {
  const buf = Buffer.isBuffer(tail) ? tail : Buffer.from(String(tail || ""));
  const last = buf.length > MOVED_TAIL ? buf.subarray(buf.length - MOVED_TAIL) : buf;
  const omitted = Math.max(0, (Number(total) || 0) - last.length) > 0;
  let text = last.toString("utf8");
  if (omitted) text = text.slice(text.indexOf("\n") + 1) || text;
  const shown = text.replace(/^\n+/, "").trimEnd();
  return omitted ? "[… earlier output omitted; full output: " + file + "]\n" + shown : shown;
}
/**
 * HOW MANY BYTES AT THE END OF `buf` BEGIN A LETTER NOT COMPLETE YET (0 to 3): a command's output is read in pieces, and a
 * letter of several bytes split between two pieces is kept for the next one instead of shown as "��" (Bash docs pass 9).
 */
export function utf8Partial(buf) {
  const n = buf.length;
  for (let i = 1; i <= Math.min(3, n); i++) {
    const c = buf[n - i];
    if ((c & 0xc0) === 0x80) continue;
    const need = c >= 0xf0 ? 4 : c >= 0xe0 ? 3 : c >= 0xc0 ? 2 : 1;
    return need > i ? i : 0;
  }
  return 0;
}

/**
 * What a tool gave, bounded: the head and the tail, the cut said, with nothing blanked. This is what Grok gets (audit I11,
 * 2026-11-20: like Claude Code, which hands Claude a tool's result unchanged; key-shaped text is masked only where people see
 * it). Before, Grok got "[hidden]" in place of anything key-shaped, and copied it into files it wrote back whole.
 */
export function capText(text, max = MAX_OUTPUT_CHARS) {
  // (The environment's own secret values first, so that a cut never leaves a piece of one: 2026-12-22.)
  const t = hideValues(text);
  if (t.length <= max) return t;
  const head = Math.floor(max * 0.6), tail = max - head;
  const a = headChars(t, head), b = tailChars(t, tail);
  return a + "\n… [" + (t.length - a.length - b.length) + " characters not shown] …\n" + b;
}
/**
 * A STEP'S INPUT OR ANSWER FOR THE CHAT, BOUNDED (2026-12-30): the cut was not said, and one in the middle of JSON left the page nothing
 * to read (a long text first in it showed as nothing at all). JSON stays JSON: its long texts are shortened, each saying so; only one
 * with too many things in it is cut at its end. Other text keeps its start and its end.
 */
export function capStep(text, max = 4000) {
  const t = String(text == null ? "" : text);
  if (t.length <= max) return t;
  const left = (n) => "… [" + n + " characters not shown]";
  if (/^\s*[[{]/.test(t)) {
    let v; try { v = JSON.parse(t); } catch { v = undefined; }
    if (v !== undefined) for (const n of [2000, 1000, 500, 200, 80]) {
      const s = JSON.stringify(mapStrings(v, (x) => { if (x.length <= n + 40) return x; const a = headChars(x, n); return a + left(x.length - a.length); }));
      if (s.length <= max) return s;
    }
    const a = headChars(t, max - 60);
    return a + "\n" + left(t.length - a.length);
  }
  const head = Math.floor((max - 60) * 0.6), a = headChars(t, head), b = tailChars(t, max - 60 - head);
  return a + "\n" + left(t.length - a.length - b.length) + " …\n" + b;
}
/** What a command printed, bounded and with key-shaped text blanked: for what the page shows and the saved chat. */
export function capOutput(text, max = MAX_OUTPUT_CHARS) {
  const t = scrub(text);
  if (t.length <= max) return t;
  const head = Math.floor(max * 0.6), tail = max - head;
  // (Never through the middle of an emoji: headChars and tailChars keep a letter's two halves together.)
  const a = headChars(t, head), b = tailChars(t, tail);
  return a + "\n… [" + (t.length - a.length - b.length) + " characters not shown] …\n" + b;
}

/** A project id: lowercase letters, digits and dashes. */
export const PROJECT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;

// SYSTEM PACKAGES IN THE SETUP SCRIPT (owner, 2026-11-06: "do the 3 of them";
// like Claude Code, where the setup script runs as root and `apt install`
// works). Coder's setup script runs as `dev`, so that a script can never reach
// the GitHub token or the owner's keys, which live on the same machine as root.
// Instead, its plain package lines are taken out and done by Coder's service
// itself, as root: only checked package names reach apt, never a shell line
// from the script. Everything else in the script still runs as `dev`.
/** A Debian package name (optionally with =version). */
export const APT_NAME_RE = /^[a-z0-9][a-z0-9+.-]{1,99}(?:=[A-Za-z0-9.+~:-]{1,60})?$/;
const APT_FLAG_RE = /^(?:-y|--yes|--assume-yes|-q|-qq|--quiet|--no-install-recommends)$/;
/** One `apt-get update` / `apt-get install -y …` (with sudo or env settings in front), or null. */
function aptPart(part) {
  const w = part.trim().split(/\s+/).filter(Boolean);
  while (w.length && (w[0] === "sudo" || w[0] === "-E" || /^[A-Z_][A-Z0-9_]*=[\w.:/-]*$/.test(w[0]))) w.shift();
  if (w[0] !== "apt-get" && w[0] !== "apt") return null;
  const rest = w.slice(1);
  if (!rest.every((x) => !x.startsWith("-") || APT_FLAG_RE.test(x))) return null;
  const words = rest.filter((x) => !x.startsWith("-"));
  if (words[0] === "update" && words.length === 1) return [];
  if (words[0] === "install" && words.length > 1 && words.slice(1).every((x) => APT_NAME_RE.test(x))) return words.slice(1);
  return null;
}
/** The setup script split in two: the packages its plain apt lines install (done as root by Coder's service) and the rest (run as `dev`). */
export function splitSetup(script) {
  const packages = [], rest = [];
  const lines = String(script == null ? "" : script).replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    // A command over several lines (ending in \) is read as one; anything that
    // is not a package line is kept exactly as written.
    const group = [lines[i]];
    while (/\\$/.test(group[group.length - 1]) && i + 1 < lines.length) group.push(lines[++i]);
    const t = group.map((l) => l.replace(/\\$/, "")).join(" ").replace(/\s+#.*$/, "").trim();
    const parts = t ? t.split(/\s*(?:&&|;)\s*/).filter(Boolean) : [];
    const got = parts.map(aptPart);
    if (parts.length && got.every((x) => x !== null)) { for (const g of got) packages.push(...g); continue; }
    rest.push(...group);
  }
  return { packages: [...new Set(packages)].slice(0, 50), script: rest.join("\n").trim() };
}
