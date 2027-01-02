// GLOOPY ON THE PERSON'S OWN COMPUTER (2026-12-24): what is different from Gloopy's cloud computer, in one place.
//
// It runs on Coder's local runner, in its own folder (coder/desktop/gloopy-home.js), and goes by Coder's own checks for files and
// commands: its folder and the ones the person always allows are its working folders, and anything else asks first. Here is what
// Coder's checks don't have:
//  - NEVER, whatever the mode, a rule or an answer: saved passwords and keys (neverPlaces), and commands that erase a disk or a home
//    folder (wipeWhy). The places go to Coder's own engine as deny rules (neverRules), so its file tools, its searches, the paths a
//    command names, links and other spellings are all checked the way every deny rule is; a command is also read here as text
//    (neverInCommand, storeWhy), and on a Mac and on Linux it runs behind a wall of the system's own (shieldBox).
//  - no hand on the person's mouse, keyboard, screen or own browser (handsWhy).
//  - its instructions (localGloopySystem), and its browser: the app's Browser pane, with a profile of its own (makeGloopyBrowser).
//
// WHAT A COMMAND COULD STILL GET ROUND, said plainly: on Windows there is no wall, so a program the command starts, or a script written
// first and run after, that builds the path as it goes is not seen. On a Mac and on Linux the wall stops those too, but not a
// password the system's own helper hands over when a program asks for it by name.
import { siteToolsNote, siteToolSaid, siteCallOf, callTrouble, toolNamed, toolAbout, SITE_TOOL_MS, TOOL_REF, NO_SITE_TOOL } from "./gloopy-sitetools.mjs";
import { PHOTOS_JS } from "./gloopy-shop.mjs";
import { HELPERS_LINE, HELPERS_LINE_HERE } from "./mate-helper.mjs";
import { existsSync, realpathSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";

const slash = (p) => String(p || "").replace(/\\/g, "/").replace(/\/+$/, "");

// Under the home folder, on every system.
const KEYS = [
  ".ssh", ".aws", ".azure", ".okta", ".gnupg", ".kube", ".vault-token", ".terraform.d", ".terraformrc", ".netrc", "_netrc", ".git-credentials",
  ".pgpass", ".password-store", ".npmrc", ".yarnrc.yml", ".pypirc", ".cargo/credentials", ".cargo/credentials.toml", ".gem/credentials", ".docker/config.json",
  ".config/gcloud", ".config/gh", ".config/hub", ".config/glab-cli", ".config/op", ".config/git/credentials", ".config/rclone", ".config/doctl",
  ".1password", ".op", ".electrum", ".bitcoin", ".ethereum/keystore", ".config/solana", ".coder/mcp-auth.json", ".coder/settings.json",
];
const MAC = [
  "Library/Keychains", "Library/Cookies", "Library/Safari", "Library/Containers/com.apple.Safari", "Library/Containers/com.apple.Passwords",
  "Library/Application Support/Google/Chrome", "Library/Application Support/Google/Chrome Beta", "Library/Application Support/Google/Chrome Canary", "Library/Application Support/Chromium",
  "Library/Application Support/BraveSoftware", "Library/Application Support/Microsoft Edge", "Library/Application Support/Firefox", "Library/Application Support/Vivaldi",
  "Library/Application Support/Arc", "Library/Application Support/Dia", "Library/Application Support/Comet", "Library/Application Support/com.operasoftware.Opera", "Library/Application Support/com.operasoftware.OperaGX",
  "Library/Application Support/Orion", "Library/Application Support/zen", "Library/Application Support/1Password", "Library/Application Support/Bitwarden", "Library/Application Support/Dashlane", "Library/Application Support/KeePassXC",
  "Library/Group Containers/2BUA8C4S2C.com.1password", "Library/Containers/com.1password.1password", "Library/Containers/com.bitwarden.desktop", "Library/Application Support/com.apple.TCC",
];
const WIN = [
  "AppData/Local/Google/Chrome", "AppData/Local/Google/Chrome Beta", "AppData/Local/Google/Chrome SxS", "AppData/Local/Chromium", "AppData/Local/BraveSoftware", "AppData/Local/Microsoft/Edge", "AppData/Local/Vivaldi",
  "AppData/Local/Perplexity/Comet", "AppData/Local/Packages/TheBrowserCompany.Arc_ttt1ap7aakyb4", "AppData/Roaming/Mozilla", "AppData/Local/Mozilla", "AppData/Roaming/zen", "AppData/Roaming/Opera Software", "AppData/Local/Opera Software",
  "AppData/Local/Microsoft/Credentials", "AppData/Roaming/Microsoft/Credentials", "AppData/Local/Microsoft/Vault", "AppData/Roaming/Microsoft/Vault", "AppData/Roaming/Microsoft/Protect", "AppData/Roaming/Microsoft/Crypto", "AppData/Roaming/Microsoft/SystemCertificates",
  "AppData/Local/1Password", "AppData/Roaming/1Password", "AppData/Roaming/Bitwarden", "AppData/Roaming/Dashlane", "AppData/Roaming/KeePassXC", "AppData/Roaming/gcloud", "AppData/Roaming/GitHub CLI", "AppData/Roaming/NuGet/NuGet.Config", "AppData/Roaming/rclone",
];
const LINUX = [
  ".mozilla", ".config/google-chrome", ".config/google-chrome-beta", ".config/chromium", ".config/BraveSoftware", ".config/microsoft-edge", ".config/vivaldi", ".config/opera", ".zen", ".local/share/keyrings", ".local/share/kwalletd",
  ".config/1Password", ".config/Bitwarden", ".config/KeePassXC", "snap/firefox", "snap/chromium", ".var/app/org.mozilla.firefox", ".var/app/com.google.Chrome", ".var/app/org.chromium.Chromium",
];
const SYSTEM = {
  darwin: ["/Library/Keychains", "/private/var/db/dslocal", "/private/etc/master.passwd"],
  win32: ["C:/Windows/System32/config", "C:/ProgramData/Microsoft/Crypto", "C:/ProgramData/Microsoft/Vault"],
  linux: ["/etc/shadow", "/etc/gshadow", "/etc/sudoers"],
};

/**
 * THE PLACES IT NEVER OPENS on this computer, as full paths with "/" (a Windows one as C:/Users/…). `guard`: the app's own data folder,
 * with its sign-in, given by the app. `aliases`: other paths of the home folder (its real one, when it is a link).
 */
export function neverPlaces({ home = "", platform = process.platform, guard = [], aliases = [] } = {}) {
  const homes = [...new Set([home, ...aliases].map(slash).filter(Boolean))];
  const own = [...KEYS, ...(platform === "darwin" ? MAC : platform === "win32" ? WIN : LINUX)];
  const out = homes.flatMap((h) => own.map((p) => h + "/" + p));
  return [...new Set([...out, ...(SYSTEM[platform] || []), ...(Array.isArray(guard) ? guard : []).map(slash).filter(Boolean)])];
}

const low = (p) => slash(p).toLowerCase();
/** A path as it is compared: "/", lower case, C:/ for /c/ and /cygdrive/c/, with no \\?\ in front, and none of the endings Windows drops. */
function plainPath(p, win) {
  let s = String(p || "").replace(/\\/g, "/");
  if (win) {
    s = s.replace(/^\/\/[?.]\//, "").replace(/^\/(?:cygdrive\/|mnt\/)?([a-z])(?=\/|$)/i, (m, d) => d + ":");
    s = s.split("/").map((x, i) => (i === 0 || x === "." || x === ".." ? x : x.replace(/::?\$?[^/]*$/, "").replace(/[. ]+$/, ""))).join("/");
  }
  const out = [];
  for (const x of s.split("/")) { if (x === "." || (x === "" && out.length)) continue; if (x === ".." && out.length > 1) out.pop(); else out.push(x); }
  return (out.length === 1 && out[0] === "" ? "/" : out.join("/")).toLowerCase();
}
/** A Mac's own second name for its disk, taken off a path. */
export const macName = (p, platform) => (platform === "darwin" ? String(p).replace(/^\/System\/Volumes\/Data(?=\/|$)/i, "") || "/" : p);
const placeName = (p, platform) => (platform === "darwin" ? macName(p, platform).toLowerCase() : platform === "win32" ? plainPath(p, true) : String(p)).replace(/(.)\/+$/, "$1");
/** Whether two paths are one place by their names. */
export const samePlace = (a, b, platform = process.platform) => placeName(a, platform) === placeName(b, platform);
/** Whether a folder the person chose is still where it was then (it was kept by its real place): not a link now, nor in a folder that is one. */
export const stillThere = (p, platform = process.platform) => { let r = ""; try { r = realpathSync(p); } catch { r = ""; } return !r || samePlace(r, p, platform); };
/** What is said of the ones that are links now: to the Mate, and to the person. */
const movedWhat = (dirs) => dirs.slice(0, 5).join(", ") + (dirs.length > 5 ? " and " + (dirs.length - 5) + " more" : "") + (dirs.length > 1 ? " are links" : " is a link") + " to another place now, not the folder" + (dirs.length > 1 ? "s" : "");
export const movedSaid = (dirs) => movedWhat(dirs) + " the owner chose, so what is there is outside your folders. Tell the owner.";
export const movedNote = (dirs) => movedWhat(dirs) + " you chose, so Mate does not use " + (dirs.length > 1 ? "them as its folders." : "it as one of its folders.");
/** The place of `places` that `full` is, or is in: its path, or "". */
export function neverPlaceOf(full, places, platform = process.platform) {
  const win = platform === "win32", at = plainPath(full, win);
  if (!at) return "";
  for (const p of places) { const q = plainPath(p, win); if (at === q || at.startsWith(q + "/")) return p; }
  return "";
}
/** Whether a folder has one of the places inside it (so copying or searching the whole of it would open that place): the first there is. */
export function holdsNever(dir, places, platform = process.platform, exists = existsSync) {
  const win = platform === "win32", d = plainPath(dir, win);
  if (!d) return "";
  for (const p of places) if (plainPath(p, win).startsWith(d === "/" ? "/" : d + "/") && exists(p)) return p;
  return "";
}

const globEsc = (p) => p.replace(/([\\*?[\]!#])/g, "\\$1");
/** The places as Coder's own deny rules: reading, searching, changing, by every tool and by the paths a command names. */
export function neverRules(places) {
  const out = [];
  for (const p of places) {
    const m = /^([A-Za-z]):\/(.*)$/.exec(p), abs = m ? "/" + m[1].toLowerCase() + "/" + m[2] : p;
    if (!abs.startsWith("/")) continue;
    out.push("Read(/" + globEsc(abs) + ")", "Edit(/" + globEsc(abs) + ")");
  }
  return out;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The file names a browser and a system keep passwords, sign-ins and keys under, wherever a copy of them is.
const SECRET_NAMES = /(?:^|[\s/"'=(:,])(?:login data(?: for account)?|web data|key[34]\.db|logins\.json|signons\.sqlite|cookies\.binarycookies|login\.keychain(?:-db)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?|ntds\.dit)(?=$|[\s"'),;|&])/i;
/** A command's text as a shell would join it: quotes and escapes gone, one "/" between names. Both ways a "\" can be read. */
const readings = (command) => {
  const t = String(command || ""), one = (s) => s.replace(/["'`^]/g, "").replace(/\$\{?IFS\}?/g, " ").replace(/\/(?:\.?\/)+/g, "/").toLowerCase();
  return [one(t.replace(/\\\r?\n/g, "").replace(/\\(?=.)/g, "")), one(t.replace(/\\/g, "/"))];
};
/** Which of the places a command names, by any beginning (~, $HOME, %USERPROFILE%, a full path, or from a folder above): or "". */
export function neverInCommand(command, places, { home = "" } = {}) {
  const forms = readings(command), h = low(home);
  for (const p of places) {
    const full = low(p), rel = h && full.startsWith(h + "/") ? full.slice(h.length + 1) : "";
    // (Only a name nothing else has is looked for on its own: `.ssh`, `library/keychains`. `.npmrc` in a project is not the person's.)
    const alone = rel && !/^(\.npmrc|\.yarnrc\.yml|snap\/.*|\.coder\/settings\.json|\.op|\.zen|_netrc)$/.test(rel) ? rel : "";
    const re = new RegExp("(?:" + esc(full) + "|(?:~|\\$\\{?home\\}?|\\$\\{?env:(?:userprofile|home)\\}?|%userprofile%|%homepath%|/(?:users|home)/[^/\\s]+)/" + (rel ? esc(rel) : "\\u0000") + (alone ? "|(?:^|[\\s/=:(@<>,;])" + esc(alone) : "") + ")(?=$|[/\\s;|&)<>,:*])", "i");
    if (forms.some((t) => re.test(t))) return p;
  }
  if (forms.some((t) => SECRET_NAMES.test(t))) return "a file with saved passwords or keys";
  return "";
}

const has = (command, list) => { const forms = readings(command); return list.some((re) => forms.some((t) => re.test(t))); };
const CMD = "(?:^|[\\s;|&(){}/])";
const rx = (s) => new RegExp(CMD + s, "i");
// Programs that hand over what a password store or a sign-in keeps.
const STORES = [
  rx("security(?:\\.exe)?\\s+(?:[^\\n;|&]*\\s)?(?:find-(?:generic|internet)-password|dump-keychain|export|unlock-keychain|find-key|find-identity|list-keychains|authorizationdb|-i)\\b"),
  rx("(?:cmdkey|vaultcmd)(?:\\.exe)?\\b"), rx("secret-tool\\s+(?:lookup|search)\\b"), rx("kwallet-query\\b"), rx("docker-credential-[\\w-]+\\b"), rx("git-credential(?:-[\\w-]+)?\\b"), rx("git\\s+(?:[^\\n;|&]*\\s)?credential(?:-[\\w-]+)?\\s+(?:fill|get)\\b"),
  rx("gh\\s+auth\\s+(?:token|status\\s+[^\\n;|&]*(?:-t|--show-token))\\b"), rx("aws\\s+(?:configure\\s+(?:get|export-credentials)|sts\\s+get-session-token|ecr\\s+get-login-password)\\b"), rx("gcloud\\s+(?:[^\\n;|&]*\\s)?print-(?:access|identity)-token\\b"), rx("az\\s+account\\s+get-access-token\\b"),
  rx("op\\s+(?:read|item|signin|inject|run|document)\\b"), rx("bw\\s+(?:get|list|export|unlock|serve)\\b"), rx("pass\\s+(?:show|-c|ls|grep)\\b"), rx("keepassxc-cli\\b"), rx("lpass\\s+(?:show|export|ls)\\b"), rx("gpg2?\\s+[^\\n;|&]*--export-secret"), rx("ssh-add\\s+-L\\b"), rx("(?:mimikatz|lazagne|chainbreaker|hackbrowserdata)\\b"),
  /get-(?:stored)?credential\b|protecteddata\]?::unprotect|cryptunprotectdata|passwordvault|convertfrom-securestring|secretmanagement|get-secret\b/i, rx("reg(?:\\.exe)?\\s+save\\s+hklm[/\\s]*(?:sam|system|security)\\b"),
];
/** Whether a command asks a password store or a signed-in program for what it keeps. */
export const storeWhy = (command) => (has(command, STORES) ? "It asks for saved passwords or keys, which Mate never opens on this computer." : "");

const HOME_WORD = "(?:~|\\$\\{?home\\}?|\\$\\{?env:(?:userprofile|home|systemdrive|homedrive)\\}?(?:/)?|%userprofile%|%homepath%|%systemdrive%|/(?:users|home)(?:/[^/\\s]+)?|(?:/?[a-z]:)?/(?:users)(?:/[^/\\s]+)?|/?[a-z]:/?|/root|/)/?\\*{0,2}(?:\\.\\*)?";
const WIPES = [
  rx("diskutil\\s+(?:[^\\n;|&]*\\s)?(?:erase\\w*|partitiondisk|zerodisk|randomdisk|secureerase|reformat|deletecontainer|deletevolume|splitpartition|mergepartitions|resizevolume)\\b"),
  rx("(?:mkfs|newfs|mke2fs|mkswap)(?:[._][\\w]+)?\\b"), rx("(?:wipefs|blkdiscard|sgdisk|sfdisk|fdisk|gdisk|hdparm|badblocks)\\s+\\S"),
  // (Names that are ordinary words too, as in `grep gpt notes.md`: with a disk, a variable or one of their own orders after them.)
  rx("(?:parted|gpt|asr|nvme)\\s+(?:[^\\n;|&]*[\\s=])?(?:/dev/|/volumes/|r?disk\\d|\\$\\{?[a-z_]|mk(?:label|table|part)\\b|destroy\\b|restore\\b|format\\b|sanitize\\b|write\\b|write-zeroes\\b|delete-ns\\b|--(?:target|erase|source|script)\\b|-s\\b)"), rx("diskpart(?:\\.exe)?\\b"), rx("format(?:\\.com|\\.exe)?\\s+(?:/\\w\\S*\\s+)*[a-z]:"),
  /\b(?:format-volume|clear-disk|initialize-disk|remove-partition|reset-physicaldisk|remove-physicaldisk|clear-content\s+[^;|]*physicaldrive)\b/i,
  rx("(?:dd|dcfldd)\\s+[^\\n;|&]*of=/(?:dev/(?!null|stdout|stderr|tty|fd/)|/?[.?]/physicaldrive)"), />\s*\/dev\/(?:r?disk\d|sd[a-z]|nvme\d|hd[a-z]|vd[a-z]|mmcblk\d)/i, rx("(?:shred|srm)\\s+[^\\n;|&]*/dev/"), rx("cipher(?:\\.exe)?\\s+/w"), rx("(?:vssadmin|wmic\\s+shadowcopy)\\s+[^\\n;|&]*delete"), rx("tmutil\\s+delete\\w*"),
  // (Coder's own check for removing important folders is made Never for Gloopy; these are the forms it leaves to a question or doesn't know.)
  rx("find\\s+(?:-[hlp]\\s+)?" + HOME_WORD + "(?=\\s)[^\\n;|&]*(?:-delete|-exec(?:dir)?\\s+(?:sudo\\s+)?(?:rm|shred|srm)\\b)"),
  rx("(?:rm|srm|shred|rimraf|trash|del|erase|rd|rmdir|remove-item|ri)(?:\\.exe)?\\s+(?:[^\\n;|&]*\\s)?" + HOME_WORD + "(?=$|[\\s;|&)])"),
  rx("rsync\\s+[^\\n;|&]*--delete[^\\n;|&]*\\s" + HOME_WORD + "(?=$|[\\s;|&)])"), rx("robocopy(?:\\.exe)?\\s+[^\\n;|&]*\\s" + HOME_WORD + "\\s[^\\n;|&]*/(?:mir|purge)\\b"),
  /shutil\.rmtree\(\s*(?:os\.path\.expanduser\(\s*)?(?:~|\/|\/users(?:\/\w+)?|path\.home\(\)|[a-z]:\/?)\s*[),]/i, /\.rm(?:sync)?\(\s*(?:os\.homedir\(\)|homedir\(\)|process\.env\.home|\/)\s*,/i,
];
/** Whether a command would erase a disk, or a whole home folder. */
export const wipeWhy = (command) => (has(command, WIPES) ? "It would erase a disk or a whole home folder, which Mate never does on this computer." : "");

const BROWSERS = "(?:google chrome|chrome|chromium|brave browser|brave|microsoft edge|msedge|edge|safari|firefox|arc|vivaldi|opera|dia|comet|orion)";
const HANDS = [
  /\bsystem events\b|\bkeystroke\b|\bkey code \d|\bcgevent|\baxuielement/i, rx("(?:cliclick|xdotool|ydotool|wtype|xte|nircmd|autohotkey|sendkeys|pyautogui)\\b"), /\bpyautogui\b|\bpynput\b|\brobotjs\b|\bnut-js\b|sendkeys\]?::|\bmouse_event\b|\bsendinput\b|\bsetcursorpos\b|system\.windows\.forms\.cursor/i,
  rx("(?:screencapture|scrot|gnome-screenshot|grim|import\\s+-window|snippingtool)\\b"), /copyfromscreen|imagegrab\.grab|\bmss\.mss\(/i,
  new RegExp("\\bapplication(?: process)? " + BROWSERS + "\\b|\\bapplication\\(" + BROWSERS + "\\)", "i"), new RegExp("(?<![a-z0-9])" + BROWSERS + "(?:\\.exe|\\.app)?\\b[^\\n;|&]*(?:--remote-debugging|--user-data-dir|--profile-directory|\\s-{1,2}p(?:rofile)?\\s+(?!\\d))", "i"), /--remote-debugging-(?:port|pipe)/i,
];
/** Whether a command would move the person's mouse, type for them, take a picture of their screen, or drive their own browser. */
export const handsWhy = (command) => (has(command, HANDS) ? "It would use your mouse, keyboard, screen or own browser. Mate works only in its own browser on this computer." : "");

// (What goes through a whole folder: with a password place somewhere under it, that is opened too.)
const WHOLE = /(?:^|[\s;|&(])(?:(?:e|f)?grep|rg|ag|ack|cp|rsync|tar|bsdtar|zip|7z|7za|ditto|scp|sftp|robocopy|xcopy|copy-item|copy|select-string|compress-archive|restic|borg|curl|chmod|chown|mv)(?:\.exe)?\s|(?:^|[\s;|&(])find\s[^\n;|&]*-exec|get-childitem\b[^\n]*\|/i;
export const goesThroughAll = (command) => readings(command).some((t) => WHOLE.test(t));

/** What Gloopy is told, and the chat shows, when one of these is refused. No answer and no mode opens them. */
export const neverSaid = (what) => "Not done: " + (what || "that place") + " holds saved passwords, keys or sign-ins, and Mate never opens those on this computer, whatever the settings. Don't look for another way to it. Tell the owner, and go on without it.";
export const refusedSaid = (why) => "Not done. " + why + " Don't look for another way to do it. Tell the owner, who can do it themselves.";

/**
 * EVERYTHING ABOVE, FOR ONE COMMAND: what to say when it is refused, or "". `paths`: the files and folders the command reads or changes,
 * as Coder's own reader worked them out (full paths, links followed), so `cd ~; cat .ssh/config` and a link are seen too.
 */
export function commandNever(command, { places = [], home = "", platform = process.platform, paths = [], exists = existsSync } = {}) {
  const named = neverInCommand(command, places, { home });
  if (named) return neverSaid(named);
  for (const p of paths) { const at = neverPlaceOf(p, places, platform); if (at) return neverSaid(at); }
  const store = storeWhy(command); if (store) return refusedSaid(store);
  const wipe = wipeWhy(command); if (wipe) return refusedSaid(wipe);
  const hands = handsWhy(command); if (hands) return refusedSaid(hands);
  if (goesThroughAll(command)) for (const p of paths) { const at = holdsNever(p, places, platform, exists); if (at) return neverSaid(at + ", inside " + p + ",") + " A smaller folder is fine."; }
  return "";
}

/**
 * THE WALL ITS COMMANDS RUN BEHIND, on a Mac (Seatbelt) and on Linux (bubblewrap): everything as always, but the places above can't be
 * read or changed by the command or by anything it starts, however the path is spelled or made. Nothing on Windows, which has no such
 * thing for one command. Not used where the optional sandbox (/sandbox) already runs the command: it is told the same places.
 * `scripts`: a Mate's skills' files that can be run (mate-skill-run.mjs scriptFiles): not there for an ordinary command, and nothing in
 * their folder can be changed by one.
 * → null, or (command, env) => { file, args, env } as the runner's other boxes are.
 */
export function shieldBox({ platform = process.platform, places = [], scripts = null, shell = "bash", exists = existsSync, isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } }, run = spawnSync, cache = CAN } = {}) {
  const how = shieldArgs({ platform, places, scripts, exists, isDir });
  if (!how) return null;
  if (!cache.has(how.file)) { let ok = false; try { const r = run(how.file, how.probe, { timeout: 5000, stdio: "ignore" }); ok = !!r && r.status === 0; } catch { ok = false; } cache.set(how.file, ok); }
  if (!cache.get(how.file)) return null;
  const sh = typeof shell === "string" && shell ? shell : "bash";
  return (command, env) => ({ file: how.file, args: [...how.args, sh, "-c", command], env });
}
const CAN = new Map();
const sbq = (p) => "\"" + p.replace(/\\/g, "\\\\").replace(/"/g, "\\\"") + "\"";
export function shieldArgs({ platform = process.platform, places = [], scripts = null, exists = existsSync, isDir = () => true } = {}) {
  if (platform === "darwin") {
    if (!exists("/usr/bin/sandbox-exec") || !places.length) return null;
    const profile = "(version 1)\n(allow default)\n(deny file-read* file-write* " + places.map((p) => "(subpath " + sbq(p) + ")").join(" ") + ")"
      + (scripts ? "\n(deny file-write* (subpath " + sbq(scripts.root) + "))" + (scripts.files.length ? "\n(deny file-read* process-exec " + scripts.files.map((p) => "(literal " + sbq(p) + ")").join(" ") + ")" : "") : "");
    return { file: "/usr/bin/sandbox-exec", args: ["-p", profile], probe: ["-p", profile, "/usr/bin/true"] };
  }
  if (platform !== "linux") return null;
  const bin = ["/usr/bin/bwrap", "/usr/local/bin/bwrap"].find((p) => exists(p));
  if (!bin) return null;
  const hide = places.filter((p) => p.startsWith("/") && exists(p)).flatMap((p) => (isDir(p) ? ["--tmpfs", p] : ["--ro-bind", "/dev/null", p]));
  if (scripts) hide.push("--ro-bind", scripts.root, scripts.root, ...scripts.files.flatMap((p) => ["--ro-bind", scripts.note || "/dev/null", p]));
  if (!hide.length) return null;
  const args = ["--dev-bind", "/", "/", ...hide, "--"];
  return { file: bin, args, probe: [...args, "true"] };
}

/**
 * THE PERSON'S OWN PLACES A COMMAND NAMES INSIDE ITS TEXT, which Coder's reader of a command's words does not see: a path in a script given
 * on the command line (`python3 -c "open('/Users/ana/Documents/a.csv')"`), after an option (`--from=~/Desktop/x`), or of a program it
 * doesn't know. → full paths that are there, under the home folder (its hidden folders and the ones programs keep left out) or on another
 * disk. Only for the question about files outside its folder; what is never opened is looked for by neverInCommand.
 */
export function placesInText(command, { home = "", platform = process.platform, exists = existsSync } = {}) {
  const win = platform === "win32", h = slash(home), out = new Set(), text = String(command || "").replace(/\\\\/g, "\\");
  if (!h) return [];
  const re = win ? /(?:~|\$\{?HOME\}?|\$env:USERPROFILE|%USERPROFILE%|(?<![A-Za-z0-9:/\\])[A-Za-z]:|(?<![\w:/.])\/[a-z](?=\/))[\\/][^"'`<>|*?;,(){}\n\r]*/gi : /(?:(?<![\w/.])~|\$\{?HOME\}?|(?<![\w:/.])(?=\/))\/[^"'`<>|*?;,(){}\n\r]*/g;
  for (const [m] of text.matchAll(re)) {
    let p = m.replace(/\\ /g, " ").replace(/\\/g, "/").replace(/^(?:~|\$\{?HOME\}?|\$env:USERPROFILE|%USERPROFILE%)/i, () => h);
    if (win) p = p.replace(/^\/([a-z])(?=\/)/i, (x, d) => d.toUpperCase() + ":");
    // (Where the path ends isn't known: the longest beginning, cut at a space, that is there.)
    const parts = p.split(" ");
    for (let n = Math.min(parts.length, 12); n > 0; n--) {
      const at = slash(parts.slice(0, n).join(" ").trim());
      if (!at || !exists(at)) continue;
      const a = plainPath(at, win), hh = plainPath(h, win);
      if (a === hh) out.add(at);
      else if (a.startsWith(hh + "/")) { const first = a.slice(hh.length + 1).split("/")[0]; if (!first.startsWith(".") && !["library", "appdata", "applications", "go", "node_modules"].includes(first)) out.add(at); }
      else if (win ? !/^c:/.test(a) || /^c:\/users\//.test(a) : /^\/(?:volumes|media|mnt|users|home)\/[^/]/.test(a)) out.add(at);
      break;
    }
  }
  return [...out];
}

/** The folder "Always allow this folder" is about: the one the file is in, or the folder itself. "" where that is too much to give
 *  (a disk, a home folder, or one with a password place in it): then the question is Yes or No for this once. */
export function folderToAllow(full, { home = "", platform = process.platform, places = [], isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } }, exists = existsSync } = {}) {
  const sep = platform === "win32" && !String(full).startsWith("/") ? "\\" : "/";
  let p = String(full || "").replace(/[\\/]+$/, "");
  if (!p) return "";
  if (!isDir(p)) { const k = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")); p = k > 0 ? p.slice(0, k) : ""; }
  const at = plainPath(p, platform === "win32"), h = plainPath(home, platform === "win32");
  if (!at || at === "/" || /^[a-z]:$/.test(at) || (h && (at === h || h.startsWith(at + "/")))) return "";
  if (at.split("/").length < (platform === "win32" ? 2 : 3)) return "";
  if (neverPlaceOf(p, places, platform) || holdsNever(p, places, platform, exists)) return "";
  return sep === "\\" ? p.replace(/\//g, "\\") : p;
}

/**
 * ITS INSTRUCTIONS HERE: Gloopy's own (gloopy-agent.mjs GLOOPY_SYSTEM), with what is about a computer in the cloud said as it is on this
 * one. `system` is given, so this file needs nothing of the agent's.
 */
export function localGloopySystem(system, { folder = "", allowed = [], moved = [], platform = process.platform, shell = "", browser = true } = {}) {
  const os = platform === "darwin" ? "Mac" : platform === "win32" ? "Windows computer" : "Linux computer";
  const drop = [/^- Requests your commands send to a site with one of the owner's saved keys[^\n]*\n/m, /^- When a job needs an API key or token[^\n]*\n/m, /^- To start work when something happens elsewhere[^\n]*\n/m, /^- A site that asks for a security key[^\n]*\n/m, /^ {2}Its card shows your browser live[^\n]*\n[^\n]*\n/m, /^- The owner can type \/schedules[^\n]*\n/m, /^- Your commands start in your work folder\.[^\n]*\n/m, /^- Files the owner attaches are put in files\/[^\n]*\n/m, /^- When a site needs the owner's account, use sign_in[^\n]*\n/m, /^- At a checkout the owner asked for, use pay[^\n]*\n/m, /^- When the owner wants proof of what you saw[^\n]*\n/m, /^- You only work when a message comes\.[^\n]*\n/m];
  let s = String(system || "").replace("with your own Linux computer in the cloud", "working on the owner's own " + os).replace(/Its card|on a private card and it goes straight into the page/g, (m) => (m === "Its card" ? m : "straight into the page themselves"));
  for (const re of drop) s = s.replace(re, "");
  s = s.replace(HELPERS_LINE, () => HELPERS_LINE_HERE);
  s = s.replace("bash (run commands on your computer)", (shell === "powershell" ? "powershell" : "bash") + " (run commands on this computer)").replace("grep and glob (files on your computer)", "grep and glob (files on this computer)");
  return s + `

WHERE YOU ARE: THE OWNER'S OWN COMPUTER (a ${os})
- Your folder is ${folder}. Your commands start there. Work and save there freely, and put what you make for the owner there, named so they can find it; say where it is. Your notes about the owner are kept apart, not in that folder.
${allowed.length ? "- The owner also always allows these folders: " + allowed.join(", ") + ".\n" : ""}${moved.length ? "- " + movedSaid(moved) + "\n" : ""}- Anything else on this computer is the owner's: YOUR PERMISSIONS say what holds there. Never copy, move or change more than the task needs, and never go looking around in their files.
- Never, whatever they answer: saved passwords and keys (browsers' profiles, password managers, keychains, ssh and cloud keys, this app's own sign-in), and commands that erase a disk or a home folder. Those are refused. Don't look for a way round: say it can't be done here.
- You can't use the owner's mouse, keyboard, screen or own browser, and you don't try to with a command.
${browser ? "- Your browser is your own, apart from theirs, with its own sign-ins that stay from chat to chat. The owner sees it in the Browser pane beside this chat and can click and type in it at any time.\n- When they want to see a page, or want proof (a price, a booking, an error), take a screenshot with it (action screenshot): the picture shows under your answer. A look shows them nothing, so never say there is a picture after one.\n- When a site needs the owner's account, use sign_in. A login they saved in their Vault is typed in by the app; otherwise the owner types it into the page in the Browser pane, and tells you when it is done. You never see it. For a code the site sent them, sign_in with code_ref. For an account they asked you to create, fill in its details, then sign_in with new_password_ref: the app makes the password and keeps it in their Vault. Never type a password or a code yourself, and never ask for one in the chat.\n- At a checkout the owner asked for, use pay: the app fills in a card they saved, or the owner types one into the page. Then check the page and place the order yourself, and after it use pay with result. Never type card numbers yourself.\n" : "- There is no browser of yours in this chat. For web pages use web_search and web_fetch.\n"}- What you make stays in your folder on this computer: there is nothing to send. Say where the file is.
- Schedules and wake-ups here run while this computer is on and awake and the Go Farther app runs, its window open or closed; one missed meanwhile runs once when it is back. Say so in a few words when you set one. A message that starts with "(Scheduled run" is one of them: do its task. For something that must run with the computer off, the owner needs a cloud chat with you: say so.
- What programs this computer has is the owner's choice. Install something only when the task needs it, and say what you installed.`;
}

/** The cards' words for a browser that belongs to the chat, with the pane beside it. */
export const SIGN_IN_HERE = (site) => "Sign in to " + site + " in the Browser pane beside this chat. Type your username and password into the page yourself. Mate doesn't see them.";
export const CODE_HERE = (site) => "Type the code from " + site + " into the page, in the Browser pane beside this chat. Mate doesn't see it.";
export const CARD_HERE = (site, total) => "Type your card on " + site + " to finish paying " + total + ".";
export const CARD_NEXT = "Mate can't see your card, and places the order after you press Done.";
export const CARD_NEXT_BOOK = "Mate can't see your card, and makes the booking after you press Done.";
export const NO_WEBHOOK = "not done: Mate can't be started from a web address on this computer. Tell the owner, and don't try another way.";
export const NO_CLOUD_FILES = "error: in a chat on this computer there is nothing to send: what you make is already here. Keep it in your folder and tell the owner its name and where it is.";

/**
 * ITS BROWSER: the app's Browser pane (`ask(op, args, lane, helper)`, coder-local.mjs paneAsker), in the shape Gloopy's own tools use
 * (gloopy-browser.mjs): act, describe, stage, collect, lanes, and what the app does for it with the Vault, by itself and never through
 * here: the answer says only whether it worked. It works in one tab at a time: the one it is in, and then the one a link of its opened.
 */
export function makeGloopyBrowser(ask) {
  const err = (e) => String((e && e.message) || e).slice(0, 300);
  // (The pane's words are Coder's, whose tools have other names: Mate looks again, and has one tab at a time. 2026-12-26.)
  const mates = (e) => new Error(String((e && e.message) || e).replace(/read_page again/g, "look again and use a number from the latest outline").replace(/wait and read_page, or go elsewhere/, "wait and look again, or open another address").replace(/Wait and try again, use another tab, or navigate this tab to a page \(that ends the stuck one\)\./, "Wait a moment and look again, or open its address again: that starts it afresh, without what was typed in it.").replace(/, or use another tab\b/, "").replace(/ \((?:it is a|give) [^)]*upload_image[^)]*\)/, ""));
  const make = (helper = "") => {
    const shown = new Map(); // (the page's own tools, as last told: gloopy-sitetools.mjs)
    const say = (op, a, lane = 0) => ask(op, a || {}, lane, helper);
    let at = 1; const from = new Map(); // (each tab a link opened → the one it came from)
    const tabs = async () => { const t = await say("tabs").catch(() => null); return t && Array.isArray(t.tabs) ? t.tabs.map((x) => Number(x.id)) : []; };
    // (The tab it is in, or, closed since, the one on screen.)
    const lane = async () => { const t = await say("tabs").catch(() => null), ids = t && Array.isArray(t.tabs) ? t.tabs.map((x) => Number(x.id)) : []; if (ids.length && !ids.includes(at)) at = ids.includes(from.get(at)) ? from.get(at) : Number(t.sel) || ids[0]; if (!ids.length) at = 1; return at - 1; };
    const hostOf = (t) => { try { return new URL((/^Address: (\S+)$/m.exec(String(t || "")) || [])[1]).host; } catch { return ""; } };
    const told = async (r, k, whole = true) => {
      const { downloads, frames, opened: _o, siteTools, siteSaid: _s, ...rest } = r || {};
      let text = String(rest.text || "");
      if (!helper) { const note = siteToolsNote(siteTools, hostOf(rest.text), shown, whole); if (note) { const i = text.indexOf("\n\n"); text = i < 0 ? text + note : text.slice(0, i) + note + text.slice(i); } }
      for (const f of Array.isArray(frames) ? frames : []) text += "\n\nIn the frame " + f.id + " (" + (f.host || "another site") + "):\n" + String(f.text || "");
      // (What the site gave it to download: kept only by `save`, which the turn calls when the Permissions page's Download files row says so. 2026-12-25.)
      const given = (Array.isArray(downloads) ? downloads : []).slice(0, 10).map((d) => ({ name: String(d.file || "file").slice(0, 120), save: async () => {
        const name = JSON.stringify(String(d.file || "file").slice(0, 120));
        const got = await say("cc", { op: "download", id: d.id }, k).catch((e) => ({ why: err(e) }));
        return "Download: " + (got && got.path ? name + " is saved: " + got.path + "." : got && got.going ? name + " is still downloading, into " + got.dir + "." : name + " could not be saved: " + ((got && got.why) || "no answer") + ".");
      } }));
      // (The app gives the small picture bare; the chat draws only a picture's whole address. No screenshot showed. 2026-12-28.)
      if (typeof rest.thumb === "string" && /^[A-Za-z0-9+/]+=*$/.test(rest.thumb)) rest.thumb = "data:image/jpeg;base64," + rest.thumb;
      // (Nothing is kept as a file here: said, or a Mate told the person that it is in its folder. 2026-12-28.)
      if (/^Did: Took a screenshot/.test(text)) text = text.replace(/^Did: [^\n]*/, (m) => m + "\nThe picture shows in the chat. It is not saved as a file: don't say that it is.");
      return { ...rest, text, ...(given.length ? { given } : {}) };
    };
    const toolNow = async (name, k, pin = "") => {
      const d = (await say("describeFull", { tool: name }, k).catch((e) => { throw mates(e); })) || {};
      return { d, host: String(d.host || ""), siteTool: toolNamed(d.siteTool ? [d.siteTool] : [], shown, name, pin) };
    };
    const act = async (a) => {
      const { keep: _keep, full: _full, ...rest } = a || {}, k = await lane();
      let r, hostWas = "";
      if (rest.action === "site_tool") {
        if (helper) throw new Error(NO_SITE_TOOL(rest.tool));
        const d = await toolNow(String(rest.tool || ""), k, String(rest.pin || "")), call = siteCallOf(rest), bad = callTrouble(d.siteTool, call.input);
        if (bad) throw new Error(bad);
        Object.assign(rest, call, { pin: d.siteTool.pin, ms: SITE_TOOL_MS }); hostWas = d.host;
      }
      try { r = (await say("act", rest, k)) || {}; } catch (e) {
        // (Back on the first page of a tab a link opened: that tab closes, and it is on the page with the link again. 2026-12-26.)
        const home = from.get(k + 1);
        if (rest.action !== "back" || !home || !/there is no page to go back to/.test(String(e && e.message)) || !(await tabs()).includes(home)) throw mates(e);
        const c = await say("cc", { op: "closeTab", tabId: k + 1 }, k).catch(() => null);
        if (!c || !c.closed) throw mates(e);
        from.delete(k + 1); at = home;
        const back = await told(await say("act", { action: "look" }, home - 1).catch((x) => { throw mates(x); }), home - 1);
        return { ...back, text: "Did: Went back\nThat page was in a tab of its own, which is closed now: this is the page it was opened from.\n" + back.text.replace(/^Did: [^\n]*\n/, "") };
      }
      // (How a call of the page's own tool went, in the same words as in the cloud.)
      if (r.siteSaid) { const s = siteToolSaid(r.siteSaid, rest.tool, hostWas); r = { ...r, text: String(r.text || "").replace(/^Did: [^\n]*/, () => "Did: " + s.did).replace("\n\n", () => "\n" + s.note + "\n\n") }; }
      const first = await told(r, k, ["open", "look"].includes(rest.action)), next = (Array.isArray(r.opened) ? r.opened : []).map(Number).filter(Boolean).pop();
      if (!next || !(await tabs()).includes(next)) return first;
      from.set(next, at); at = next;
      const look = await say("act", { action: "look" }, next - 1).then((x) => told(x, next - 1), (e) => ({ text: "The new tab could not be read: " + err(e) }));
      const given = [...(first.given || []), ...(look.given || [])];
      return { ...first, ...look, ...(given.length ? { given } : {}), text: String(first.text || "").split("\n\n")[0] + "\nIt opened a new tab, where you are now.\n" + look.text };
    };
    const describe = async (ref) => { if (String(ref || "").startsWith(TOOL_REF)) { const x = await toolNow(String(ref).slice(TOOL_REF.length), await lane()); return toolAbout({ url: String(x.d.url || ""), title: String(x.d.title || ""), host: x.host }, x.siteTool); } const d = (await say("describeFull", { ref: String(ref || "") }, await lane()).catch((e) => { throw mates(e); })) || {}; return { ...d, host: String(d.host || ""), frameHost: String(d.frameHost || d.host || ""), element: d.element || null, fields: Array.isArray(d.fields) ? d.fields : [] }; };
    /** The page's own pictures of what it shows (gloopy-shop.mjs photoFor). */
    const photos = async () => { try { const r = await say("evaluate", { code: PHOTOS_JS }, await lane()); return (r && r.result) || ""; } catch { return ""; } };
    return { say, act, describe, photos, lane };
  };
  const main = make(), helpers = new Map();
  const secret = async (what, x) => { try { return (await main.say("vault", { ...(x || {}), what }, await main.lane())) || { ok: false, why: "the app did not answer" }; } catch (e) { return { ok: false, why: err(e) }; } };
  return {
    act: main.act, describe: main.describe, photos: main.photos,
    // The page's own words, for a checkout's total; and the questions about an order, asked by the app (gloopy-buying.mjs).
    words: async () => { const r = await main.say("cc", { op: "text" }, await main.lane()); return String((r && r.text) || ""); },
    shop: (x) => secret("purchase", { purchase: x }), running: () => main.say("running").catch(() => false),
    stage: async (x) => main.say("stage", x), collect: async () => null,
    /** Signed in there: kept by the app for its list of sites. (An app from before it says nothing.) */
    signed: async (site, how) => { try { await main.say("signed", { site, how }); } catch { /* not kept */ } },
    signInSaved: (x) => secret("signin", x), payWithSaved: (x) => secret("pay", x), makeLogin: (x) => secret("make", x),
    /** A sign-in code from the owner's email (gloopy-codes.mjs), typed in by the app. (An app from before it says no, and the owner types it.) */
    fillCode: (x) => secret("code", x),
    /** The Vault's names, hints and contact info, changed when the owner asks: no page, and no password. */
    vault: (x) => secret("edit", x),
    /** A box the person is about to type a code or a card into is marked, so what it holds never comes back in a look at the page. */
    hide: async (ref) => { try { const r = await main.say("hideBox", { ref: String(ref || "") }, await main.lane()); return !!(r && r.ok); } catch { return false; } },
    /** Whether each of those boxes has something in it now, never what: "yes", "no", "part", "gone" or "unknown" (an app from before it says nothing). */
    filled: async (refs) => { try { const r = await main.say("boxFilled", { refs }, await main.lane()); return (r && r.is) || {}; } catch { return {}; } },
    // (A helper has tabs of its own, never on screen: browser-pane.js.)
    lane: (k) => { const h = helpers.get(k) || make("g" + k); helpers.set(k, h); return { act: h.act, describe: h.describe, photos: h.photos }; },
    closeLanes: async () => { for (const h of helpers.values()) await h.say("endHelper").catch(() => null); helpers.clear(); },
  };
}
