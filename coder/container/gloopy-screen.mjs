// GLOOPY'S WHOLE SCREEN (2026-12-24): a light Linux desktop on a virtual screen, on the machines made for it (GLOOPY_SCREEN=on:
// coder/host/image/Dockerfile). Gloopy's browser is a window on it; files, a terminal, a text editor, an office suite, a PDF
// and a picture viewer are its other programs. Gloopy uses it with the `screen` tool, the last way it tries (gloopy-agent.mjs);
// the owner watches the whole screen live and can take the mouse and keyboard (server.mjs /gloopy/screen, view=screen).
//
// THREE USERS, SO THE SCREEN IS NO WAY AROUND THE BROWSER'S PROTECTIONS:
//   - the X server, the window manager, the panel and the browser run as the browser's own user (gloopyweb), whose cookie for
//     the X server only that user can read; no port is open (-nolisten tcp);
//   - the programs run as the AI's own user (dev), with an UNTRUSTED cookie (X's SECURITY extension): X itself refuses them
//     pictures of other windows, typing into them, and listening to their keys;
//   - this service runs the steps, and the AI's steps never act on a browser window (its own tool does that, with its checks),
//     which is always grey in the pictures the AI gets. A window that can't be told is treated as the browser's.
// The window manager and the panel start no program themselves (they would run as the browser's user): their menus are empty,
// and the panel's buttons only leave a name from APPS in a folder this service reads.
//
// THE OWNER'S HANDS: what they type goes to xdotool on its standard input (never on a command line, which other programs can
// read), and is written nowhere.
import net from "node:net";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, chownSync, existsSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, rmSync, watch, writeFileSync, lstatSync } from "node:fs";
import { join, resolve } from "node:path";

/** The screen, in its own pixels (a wide monitor's 16:10), and the smaller picture the AI gets and gives its points in. */
export const SCREEN = Object.freeze({ width: 1600, height: 1000 }), AI_VIEW = Object.freeze({ width: 1280, height: 800 });
export const SCREEN_ACTIONS = Object.freeze(["look", "windows", "open", "focus", "move", "click", "double_click", "right_click", "drag", "scroll", "type", "key", "wait"]);
/** The programs, by the names the AI, the panel and the owner use. */
export const APPS = Object.freeze({
  files: { name: "Files", cmd: "pcmanfm", icon: "system-file-manager" },
  terminal: { name: "Terminal", cmd: "lxterminal", icon: "utilities-terminal", noFile: true },
  editor: { name: "Text editor", cmd: "mousepad", icon: "accessories-text-editor" },
  writer: { name: "Writer", cmd: "libreoffice", args: ["--writer", "--norestore"], icon: "libreoffice-writer" },
  calc: { name: "Calc", cmd: "libreoffice", args: ["--calc", "--norestore"], icon: "libreoffice-calc" },
  impress: { name: "Impress", cmd: "libreoffice", args: ["--impress", "--norestore"], icon: "libreoffice-impress" },
  pdf: { name: "PDF viewer", cmd: "mupdf", needsFile: true },
  pictures: { name: "Picture viewer", cmd: "gpicview", needsFile: true },
});
export const BROWSER_ONLY = "that is your browser's window: use the browser tool for it (it shows you the page; on the screen's pictures it is grey)";
export const SCREEN_MOVED = "the screen has changed since the owner was asked, so nothing was done: look again";
const KEYS = { Enter: "Return", Escape: "Escape", Tab: "Tab", Backspace: "BackSpace", Delete: "Delete", Space: "space", Home: "Home", End: "End", PageUp: "Prior", PageDown: "Next", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Insert: "Insert" };
const MODS = { Control: "ctrl", Ctrl: "ctrl", Shift: "shift", Alt: "alt" };

/** A key as the AI and the page name it ("Enter", "Control+S", "a") → xdotool's name, or "" when it can't be pressed. */
export function xKey(raw) {
  const s = String(raw == null ? "" : raw);
  const parts = s === "+" ? ["+"] : s.endsWith("++") ? [...s.slice(0, -2).split("+"), "+"] : s.split("+");
  const last = parts.pop(), mods = parts.map((m) => MODS[m]);
  if (mods.some((m) => !m) || new Set(mods).size !== mods.length || !last) return "";
  const key = KEYS[last] || (/^F([1-9]|1[0-2])$/.test(last) ? last : /^[a-zA-Z0-9]$/.test(last) ? (mods.length ? last.toLowerCase() : last) : [...last].length === 1 && last > " " ? "U" + last.codePointAt(0).toString(16).toUpperCase().padStart(4, "0") : "");
  return key ? [...mods, key].join("+") : "";
}

const point = (x, y, view, what = "") => {
  const px = Number(x), py = Number(y);
  if (x === undefined || x === null || y === undefined || y === null || !Number.isFinite(px) || !Number.isFinite(py) || px < 0 || py < 0 || px >= view.width || py >= view.height) throw new Error("give " + (what || "x and y") + ": a point inside the screen (" + view.width + "×" + view.height + ")");
  return [Math.min(SCREEN.width - 1, Math.round((px * SCREEN.width) / view.width)), Math.min(SCREEN.height - 1, Math.round((py * SCREEN.height) / view.height))];
};

/** One of the AI's steps, checked: its points in the screen's own pixels. Throws with what to fix. */
export function checkScreenAsk(a) {
  const x = a && typeof a === "object" ? a : {}, action = String(x.action || "");
  if (!SCREEN_ACTIONS.includes(action)) throw new Error("action is one of: " + SCREEN_ACTIONS.join(", "));
  const out = { action };
  if (["move", "click", "double_click", "right_click", "drag", "scroll"].includes(action)) out.at = point(x.x, x.y, AI_VIEW);
  if (action === "drag") out.to = point(x.to_x, x.to_y, AI_VIEW, "to_x and to_y");
  if (action === "scroll") { out.up = x.direction === "up"; out.n = Math.max(1, Math.min(20, Math.round(Number(x.amount) || 5))); }
  if (action === "type") { if (typeof x.text !== "string" || !x.text) throw new Error("give text: what to type"); out.text = x.text.replace(/\r\n?/g, "\n"); if (out.text.length > 5000) throw new Error("the text is over 5,000 characters: nothing was typed. Type it in parts, or make it a file and open that"); }
  if (action === "key") { out.key = String(x.key || ""); out.x = xKey(out.key); if (!out.x) throw new Error("give key: one key like Enter, Escape, Tab, ArrowDown, or a shortcut like Control+S"); }
  if (action === "wait") out.ms = Math.round(1000 * Math.max(0.2, Math.min(15, Number(x.seconds) || 2)));
  if (action === "open") {
    out.app = String(x.app || "");
    if (out.app !== "browser" && !Object.hasOwn(APPS, out.app)) throw new Error("give app: browser, " + Object.keys(APPS).join(", "));
    if (typeof x.path === "string" && x.path.trim()) { if (out.app === "browser" || APPS[out.app].noFile) throw new Error(out.app + " opens without a file"); out.path = x.path.trim().slice(0, 1000); }
    else if (out.app !== "browser" && APPS[out.app].needsFile) throw new Error("give path: the file to open, in your work folder");
  }
  if (action === "focus") { out.window = String(x.window || "").trim().slice(0, 200); if (!out.window) throw new Error("give window: part of its title, as windows lists it"); }
  return out;
}

/** What is checked before it is done: whatever could change something. Looking, moving, scrolling, opening a program, moving with the keys and typing without Enter are not. */
export function screenNeedsCheck(a) {
  const x = a || {};
  if (["click", "double_click", "right_click", "drag"].includes(x.action)) return true;
  if (x.action === "type") return /[\n\t]/.test(String(x.text || ""));
  if (x.action === "key") return !/^(Escape|Tab|Shift\+Tab|Backspace|Home|End|PageUp|PageDown|Arrow(Up|Down|Left|Right)|Control\+(Home|End)|(Shift\+)?Arrow(Up|Down|Left|Right))$/.test(String(x.key || "").trim());
  return false;
}

/** The owner's own input on the screen, checked, in the screen's own pixels. (An address, tabs and files stay the browser's: gloopy-browser.mjs checkInput.) */
export const HAND_KINDS = Object.freeze(["click", "drag", "move", "type", "key", "scroll"]);
export function checkHand(a) {
  const x = a && typeof a === "object" ? a : {}, kind = String(x.kind || "");
  if (kind === "click") return { kind, at: point(x.x, x.y, SCREEN), button: x.button === 3 ? 3 : 1, n: x.double === true ? 2 : 1 };
  if (kind === "move") return { kind, at: point(x.x, x.y, SCREEN) };
  if (kind === "drag") return { kind, at: point(x.x, x.y, SCREEN), to: point(x.x2, x.y2, SCREEN) };
  if (kind === "type") { if (typeof x.text !== "string" || !x.text || x.text.length > 1000) throw new Error("type 1 to 1000 characters"); return { kind, text: x.text }; }
  if (kind === "key") { const k = xKey(x.key); if (!k) throw new Error("that key cannot be pressed"); return { kind, x: k }; }
  if (kind === "scroll") { const dy = Math.round(Number(x.dy)); if (!Number.isFinite(dy) || !dy) throw new Error("scroll up or down"); return { kind, up: dy < 0, n: Math.max(1, Math.min(20, Math.round(Math.abs(dy) / 100))), ...(x.x !== undefined && x.y !== undefined ? { at: point(x.x, x.y, SCREEN) } : {}) }; }
  throw new Error("kind is one of: " + HAND_KINDS.join(", "));
}

/**
 * THE WINDOWS ON THE SCREEN, front first, from `xwininfo -root -tree` and the ids X says are visible:
 * [{ id, ids, title, cls, kind: "app" | "browser" | "panel" | "unknown", x, y, w, h }]. `id`: the window itself (its frame is
 * the window manager's). One with no name of a program is "unknown", and is treated as the browser's.
 */
export function readWindows(tree, visible) {
  const seen = new Set((Array.isArray(visible) ? visible : String(visible || "").split(/\s+/)).filter(Boolean).map(Number)), out = [];
  let top = null;
  for (const line of String(tree || "").split("\n")) {
    const m = /^(\s+)(0x[0-9a-f]+) (\(has no name\)|"(.*)"): \((?:"(.*?)" "(.*?)")?[^)]*\)\s+(\d+)x(\d+)\+-?\d+\+-?\d+\s+\+(-?\d+)\+(-?\d+)\s*$/.exec(line);
    if (!m) continue;
    const id = parseInt(m[2], 16), w = { id, title: m[4] || "", cls: m[6] || "", w: Number(m[7]), h: Number(m[8]), x: Number(m[9]), y: Number(m[10]) };
    if (m[1].length <= 5) { top = { ...w, ids: new Set([id]), parts: [w] }; if (seen.has(id) && w.w > 10 && w.h > 10) out.push(top); }
    else if (top) { top.ids.add(id); top.parts.push(w); }
  }
  return out.map(({ parts, ...t }) => {
    const named = parts.filter((p) => p.cls && !/openbox/i.test(p.cls));
    const kind = named.some((p) => /chrom/i.test(p.cls)) ? "browser" : !named.length ? "unknown" : /^tint2$/i.test(named[0].cls) ? "panel" : "app";
    const main = named[0] || t;
    return { ...t, id: main.id, title: main.title, cls: main.cls, kind };
  });
}
export const windowAt = (list, [x, y]) => list.find((w) => x >= w.x && y >= w.y && x < w.x + w.w && y < w.y + w.h) || null;
const hidden = (w) => w.kind === "browser" || w.kind === "unknown";

/** What to make grey in the AI's pictures: every part of the browser's windows (or of one that can't be told) that shows. */
export function coverOf(list) {
  const out = [];
  list.forEach((w, i) => {
    if (!hidden(w)) return;
    let rects = [{ x: Math.max(0, w.x), y: Math.max(0, w.y), x2: Math.min(SCREEN.width, w.x + w.w), y2: Math.min(SCREEN.height, w.y + w.h) }].filter((r) => r.x2 > r.x && r.y2 > r.y);
    // (Less what is in front of it; the programs' windows are never see-through: there is no compositor, and X gives them no shapes.)
    for (const f of list.slice(0, i)) if (!hidden(f)) rects = rects.flatMap((r) => {
      const a = { x: Math.max(r.x, f.x), y: Math.max(r.y, f.y), x2: Math.min(r.x2, f.x + f.w), y2: Math.min(r.y2, f.y + f.h) };
      if (a.x2 <= a.x || a.y2 <= a.y) return [r];
      return [{ ...r, y2: a.y }, { ...r, y: a.y2 }, { x: r.x, y: a.y, x2: a.x, y2: a.y2 }, { x: a.x2, y: a.y, x2: r.x2, y2: a.y2 }].filter((q) => q.x2 > q.x && q.y2 > q.y);
    });
    out.push(...rects);
  });
  return out.length > 60 ? [{ x: 0, y: 0, x2: SCREEN.width, y2: SCREEN.height }] : out;
}
const layout = (list) => list.map((w) => [w.id, w.kind, w.x, w.y, w.w, w.h].join(",")).join(";");
const toAi = (v, axis) => Math.round((v * AI_VIEW[axis]) / SCREEN[axis]);
const said = (t, n = 80) => "“" + String(t || "").replace(/\s+/g, " ").replace(/[\p{Cf}\p{Cc}]/gu, "").trim().slice(0, n) + "”";

/** The step in words, for the check, the owner's card and the chat. `what`: Gloopy's own words for what is there, said to be its. */
export function screenWords(a, win = null) {
  const where = win ? " in " + (win.title ? said(win.title) : "a window") : "", what = a.what ? " on what Mate calls " + said(a.what) : "";
  if (a.action === "click") return "Click" + what + where;
  if (a.action === "double_click") return "Double-click" + what + where;
  if (a.action === "right_click") return "Right-click" + what + where;
  if (a.action === "drag") return "Drag" + (a.what ? " " + said(a.what) : "") + where;
  if (a.action === "type") return "Type " + said(a.text, 300) + (/\n/.test(String(a.text || "")) ? " and press Enter" : "") + where;
  if (a.action === "key") return "Press " + String(a.key || "").slice(0, 40) + (a.what ? " (" + said(a.what) + ")" : "") + where;
  return { look: "Look at the screen", windows: "List the windows", open: "Open " + (a.app === "browser" ? "the browser" : (APPS[a.app] || {}).name || "a program") + (a.path ? " with " + said(a.path) : ""), focus: "Bring " + said(a.window) + " to the front", move: "Move the mouse", scroll: "Scroll " + (a.direction === "up" ? "up" : "down") + where, wait: "Wait" }[a.action] || "Use the screen";
}

// ── ITS LOOK AND ITS RULES, written when it starts ──
const RC = `<?xml version="1.0" encoding="UTF-8"?>
<openbox_config xmlns="http://openbox.org/3.4/rc"><focus><focusNew>yes</focusNew><followMouse>no</followMouse></focus>
<placement><policy>Smart</policy><center>yes</center></placement><theme><name>Clearlooks</name><titleLayout>NLIMC</titleLayout></theme>
<desktops><number>1</number><popupTime>0</popupTime></desktops><keyboard></keyboard>
<mouse><dragThreshold>4</dragThreshold><doubleClickTime>400</doubleClickTime>
<context name="Titlebar"><mousebind button="Left" action="Press"><action name="Focus"/><action name="Raise"/></mousebind><mousebind button="Left" action="Drag"><action name="Move"/></mousebind><mousebind button="Left" action="DoubleClick"><action name="ToggleMaximize"/></mousebind></context>
${[["Top", "top"], ["Bottom", "bottom"], ["Left", "left"], ["Right", "right"]].map(([n, e]) => `<context name="${n}"><mousebind button="Left" action="Drag"><action name="Resize"><edge>${e}</edge></action></mousebind></context>`).join("\n")}
${["TLCorner", "TRCorner", "BLCorner", "BRCorner"].map((n) => `<context name="${n}"><mousebind button="Left" action="Drag"><action name="Resize"/></mousebind></context>`).join("\n")}
<context name="Client">${["Left", "Middle", "Right"].map((b) => `<mousebind button="${b}" action="Press"><action name="Focus"/><action name="Raise"/></mousebind>`).join("")}</context>
<context name="Close"><mousebind button="Left" action="Click"><action name="Close"/></mousebind></context>
<context name="Maximize"><mousebind button="Left" action="Click"><action name="ToggleMaximize"/></mousebind></context>
<context name="Iconify"><mousebind button="Left" action="Click"><action name="Iconify"/></mousebind></context>
</mouse><menu></menu><applications></applications></openbox_config>
`;
const PANEL = (apps) => `rounded = 0
border_width = 0
background_color = #1f2430 100
border_color = #1f2430 100
rounded = 4
border_width = 0
background_color = #3a4256 100
border_color = #3a4256 100
panel_items = LTC
panel_size = 100% 40
panel_position = bottom center horizontal
panel_background_id = 1
panel_layer = top
panel_window_name = panel
wm_menu = 0
panel_dock = 0
taskbar_mode = single_desktop
taskbar_name = 0
task_text = 1
task_icon = 1
task_maximum_size = 220 32
task_padding = 6 3 6
task_font = DejaVu Sans 9
task_font_color = #e8eaf0 100
task_active_background_id = 2
task_background_id = 0
mouse_left = toggle_iconify
mouse_middle = none
mouse_right = none
mouse_scroll_up = none
mouse_scroll_down = none
launcher_icon_size = 24
launcher_padding = 8 4 8
launcher_tooltip = 1
startup_notifications = 0
${apps.map((f) => "launcher_item_app = " + f).join("\n")}
time1_format = %H:%M
clock_font_color = #e8eaf0 100
clock_padding = 10 0
clock_lclick_command =
clock_rclick_command =
`;
/** LibreOffice without its first-run tips (its settings file, written once, as the AI's user). */
const OFFICE = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Misc"><prop oor:name="ShowTipOfTheDay" oor:op="fuse"><value>false</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Misc"><prop oor:name="FirstRun" oor:op="fuse"><value>false</value></prop></item>
<item oor:path="/org.openoffice.Setup/Product"><prop oor:name="LastTimeGetInvolvedShown" oor:op="fuse"><value>4000000000</value></prop></item>
<item oor:path="/org.openoffice.Setup/Product"><prop oor:name="LastTimeDonateShown" oor:op="fuse"><value>4000000000</value></prop></item>
<item oor:path="/org.openoffice.Setup/Product"><prop oor:name="ooSetupLastVersion" oor:op="fuse"><value>24.2</value></prop></item>
</oor:items>
`;

/** Keeps a program open when X refuses it something (host/image/guest/x-quiet.c). */
const QUIET = "/usr/local/lib/gloopy-x-quiet.so";
/** Whether this machine has a screen of its own. */
export const hasScreen = (env = process.env) => env.GLOOPY_SCREEN === "on" && existsSync("/usr/bin/Xvfb");

/** How often the live view looks (a changed picture only is sent), how long it goes on after the last look, and a look's longest wait. */
export const LIVE_FPS = 6, LIVE_IDLE_MS = 5000, LIVE_WAIT_MS = 8000;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** ffmpeg's JPEGs, one after another, out of its output: calls `each` with every whole one; answers what is left. */
export function cutJpegs(buf, each) {
  for (;;) {
    const a = buf.indexOf(Buffer.from([0xff, 0xd8]));
    if (a < 0) return Buffer.alloc(0);
    const b = buf.indexOf(Buffer.from([0xff, 0xd9]), a + 2);
    if (b < 0) return a ? buf.subarray(a) : buf;
    each(buf.subarray(a, b + 2));
    buf = buf.subarray(b + 2);
  }
}

/**
 * THE SCREEN, AS THIS SERVICE DRIVES IT. `dir`: only the browser's user's (`web`: { uid, gid }); `appDir`: where the AI's user
 * (`dev`) finds its untrusted cookie; `home`: that user's home; `browser`: raises the browser (its hub's wake); `mark`: what the
 * programs carry so the service lets them live between turns (server.mjs quietly). `run` and `start` are given by the tests.
 */
export function makeScreenHub({ dir = "/run/gloopy-screen", appDir = "/run/gloopy-screen-app", display = 1, web = {}, dev = {}, home = "/home/dev", browser = null, mark = {}, onApps = () => {}, run = null, start = null } = {}) {
  const D = ":" + display, cookie = join(dir, "cookie"), devCookie = join(appDir, "cookie"), asks = join(dir, "ask"), pidFile = join(dir, "x.pid");
  const PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
  const own = Number.isInteger(web.uid) ? { uid: web.uid, gid: web.gid ?? web.uid } : {}, its = Number.isInteger(dev.uid) ? { uid: dev.uid, gid: dev.gid ?? dev.uid } : {};
  const webEnv = { HOME: dir, PATH, LANG: "C.UTF-8", DISPLAY: D, XAUTHORITY: cookie, XDG_CONFIG_HOME: join(dir, "config"), XDG_CACHE_HOME: join(dir, "cache") };
  /** One short command as the browser's user; what it needs that is private goes on its standard input. */
  const cmd = run || ((bin, args, { input = "", timeoutMs = 10_000, env = webEnv } = {}) => new Promise((ok, no) => {
    const p = spawn(bin, args, { ...own, env, cwd: "/", stdio: ["pipe", "pipe", "pipe"] }), out = [], err = [];
    const t = setTimeout(() => { p.kill("SIGKILL"); no(new Error(bin + " took too long")); }, timeoutMs);
    p.stdout.on("data", (c) => out.push(c)); p.stderr.on("data", (c) => err.push(c)); p.stdin.on("error", () => {});
    p.on("error", (e) => { clearTimeout(t); no(e); });
    p.on("close", (code) => { clearTimeout(t); ok({ code, out: Buffer.concat(out), err: Buffer.concat(err).toString("utf8").slice(-400) }); });
    p.stdin.end(input);
  }));
  const long = (bin, args, { as = own, env = webEnv, cwd = "/", log = join(dir, "log") } = {}) => {
    const fd = openSync(log, "a", 0o600);
    const p = spawn(bin, args, { ...as, env, cwd, detached: true, stdio: ["ignore", fd, fd] });
    closeSync(fd); p.on("error", () => {}); p.unref();
    return p;
  };
  const running = () => {
    if (run) return true;
    try { const pid = Number(readFileSync(pidFile, "utf8")); return pid > 1 && /^Xvfb/.test(readFileSync("/proc/" + pid + "/comm", "utf8")); } catch { return false; }
  };
  const mkdirFor = (path, who, mode = 0o700) => { mkdirSync(path, { recursive: true, mode }); if (Number.isInteger(who.uid)) chownSync(path, who.uid, who.gid); chmodSync(path, mode); };
  const put = (path, text, who, mode = 0o600) => { rmSync(path, { force: true }); writeFileSync(path, text, { mode, flag: "wx" }); if (Number.isInteger(who.uid)) chownSync(path, who.uid, who.gid); };
  let up = null, watching = null;
  const listen = () => {
    if (watching) return;
    // THE PANEL'S BUTTONS: a name from APPS left in the folder; nothing else is read of it.
    // (Nobody waits for this: what goes wrong here, the folder gone or a program that can't start, must never end the service.)
    const pressed = async (f) => { rmSync(join(asks, f), { force: true, recursive: true }); if (f === "browser") await (browser && browser()); else if (Object.hasOwn(APPS, f) && !APPS[f].needsFile) launch(f); };
    watching = watch(asks, () => { let names = []; try { names = readdirSync(asks); } catch { /* the screen starts again */ } for (const f of names) pressed(f).catch(() => {}); });
    watching.on("error", () => { watching = null; }); watching.unref();
  };
  async function begin() {
    rmSync(dir, { recursive: true, force: true });
    if (watching) { watching.close(); watching = null; }
    for (const p of [dir, asks, join(dir, "config"), join(dir, "config", "openbox"), join(dir, "config", "tint2"), join(dir, "apps"), join(dir, "cache")]) mkdirFor(p, own);
    mkdirFor(appDir, its);
    // THE PLACE X LISTENS IN, the browser's user's alone (/tmp is everyone's), and nothing left of a screen that was cut off: after
    // a sleep its lock was still there, and the new one refused to start (found in the whole run, 2026-12-24).
    const dirX = "/tmp/.X11-unix", at = lstatSync(dirX, { throwIfNoEntry: false });
    if (!at || !at.isDirectory() || at.uid !== (own.uid ?? at.uid)) { rmSync(dirX, { recursive: true, force: true }); mkdirSync(dirX, { mode: 0o755 }); if (own.uid !== undefined) chownSync(dirX, own.uid, own.gid); }
    chmodSync(dirX, 0o755);
    for (const f of [dirX + "/X" + display, "/tmp/.X" + display + "-lock"]) rmSync(f, { force: true, recursive: true });
    put(cookie, "", own);
    const made = await cmd("xauth", ["-q", "-f", cookie, "source", "-"], { input: "add " + D + " . " + randomBytes(16).toString("hex") + "\n" });
    if (made.code) throw new Error("the screen's cookie could not be made (" + made.err + ")");
    put(join(dir, "config", "openbox", "rc.xml"), RC, own);
    const items = [["browser", { name: "Browser", icon: "web-browser" }], ...Object.entries(APPS).filter(([, a]) => !a.needsFile)].map(([k, a]) => { const f = join(dir, "apps", k + ".desktop"); put(f, "[Desktop Entry]\nType=Application\nName=" + a.name + "\nIcon=" + a.icon + "\nExec=touch " + join(asks, k) + "\n", own); return f; });
    put(join(dir, "config", "tint2", "tint2rc"), PANEL(items), own);
    const x = long("Xvfb", [D, "-screen", "0", SCREEN.width + "x" + SCREEN.height + "x24", "-nolisten", "tcp", "-auth", cookie, "-noreset", "+extension", "SECURITY"]);
    writeFileSync(pidFile, String(x.pid));
    const ready = () => new Promise((ok) => { const s = net.connect("/tmp/.X11-unix/X" + display, () => { s.destroy(); ok(true); }); s.on("error", () => ok(false)); });
    for (let i = 0; !(await ready()); i++) { if (i > 100 || !running()) throw new Error("the screen could not be started (" + readFileSync(join(dir, "log"), "utf8").slice(-300) + ")"); await sleep(50); }
    // (And it is X that listens there, by name and by path: a program that took the place first would be handed the cookie.)
    // (Asked as the browser's user, whose process it is: in a container the service may not look.)
    const fds = String((await cmd("ls", ["-l", "/proc/" + x.pid + "/fd"])).out);
    const mineOnly = () => readFileSync("/proc/net/unix", "utf8").split("\n").map((l) => l.trim().split(/\s+/)).filter((l) => l[3] === "00010000" && String(l[7] || "").replace(/^@/, "") === dirX + "/X" + display).every((l) => fds.includes("socket:[" + l[6] + "]"));
    if (!mineOnly()) { try { process.kill(x.pid, "SIGKILL"); } catch { /* gone */ } throw new Error("another program has taken the screen's place, so it is not used"); }
    // THE PROGRAMS' COOKIE: untrusted, so X keeps them to their own windows. No screen without it.
    const u = join(dir, "untrusted"); put(u, "", own);
    await cmd("xauth", ["-q", "-f", u, "generate", D, ".", "untrusted", "timeout", "0"]);
    const its2 = readFileSync(u);
    if (its2.length < 20) throw new Error("this machine's screen can't keep programs apart, so it is not used");
    put(devCookie, its2, its);
    // (Started again if it ends, while this screen runs.)
    const keep = (bin, n = 0) => long(bin, []).on("exit", () => { if (n < 5 && running()) setTimeout(() => { try { keep(bin, n + 1); } catch { /* the screen has gone */ } }, 1000).unref(); });
    await cmd("xsetroot", ["-solid", "#2b3345"]).catch(() => {});
    keep("openbox"); keep("tint2");
    for (let i = 0; i < 40 && !(await windows()).some((w) => w.kind === "panel"); i++) await sleep(100);
  }
  const ensure = start || (async () => {
    if (running()) { if (existsSync(asks)) listen(); return; }
    up ||= begin().then(listen).finally(() => { up = null; });
    await up;
  });

  const windows = async () => {
    const [tree, vis] = await Promise.all([cmd("xwininfo", ["-root", "-tree"]), cmd("xdotool", ["search", "--onlyvisible", "--maxdepth", "1", ""])]);
    if (tree.code || !String(tree.out)) throw new Error("the screen did not answer");
    return readWindows(String(tree.out), String(vis.out));
  };
  const focused = async (list) => { const id = Number(String((await cmd("xdotool", ["getwindowfocus"])).out).trim()); return list.find((w) => w.ids.has(id)) || null; };
  const grab = async (filters, out, mouse = 1) => { const r = await cmd("ffmpeg", ["-loglevel", "error", "-f", "x11grab", "-draw_mouse", String(mouse), "-video_size", SCREEN.width + "x" + SCREEN.height, "-i", D, "-frames:v", "1", "-vf", filters.join(",") || "null", "-f", "image2pipe", ...out, "pipe:1"]); if (r.code || !r.out.length) throw new Error("the screen's picture could not be taken"); return r.out; };
  const JPEG = ["-c:v", "mjpeg", "-pix_fmt", "yuvj420p", "-q:v", "5"];
  const grey = (list) => coverOf(list).map((r) => "drawbox=x=" + r.x + ":y=" + r.y + ":w=" + (r.x2 - r.x) + ":h=" + (r.y2 - r.y) + ":color=0x9ca3af:t=fill");
  /** The AI's picture: the browser's windows grey; taken only between two looks that agree on where every window is, else all grey. */
  const covered = async (take) => {
    for (let i = 0; i < 4; i++) { const a = await windows(), pic = await take(grey(a)), b = await windows(); if (layout(a) === layout(b)) return { list: b, pic }; await sleep(150); }
    return { list: await windows(), pic: await take(["drawbox=x=0:y=0:w=iw:h=ih:color=0x9ca3af:t=fill"]) };
  };
  const picture = () => covered((g) => grab([...g, "scale=" + AI_VIEW.width + ":" + AI_VIEW.height], JPEG));
  /** Around a point, for the check, with a mark on it; and a tiny grey copy to tell later whether it still looks the same. */
  const around = async ([x, y]) => {
    const w = 480, h = 300, cx = Math.max(0, Math.min(SCREEN.width - w, x - w / 2)), cy = Math.max(0, Math.min(SCREEN.height - h, y - h / 2)), mx = x - cx, my = y - cy;
    const { pic } = await covered((g) => grab([...g, "crop=" + [w, h, cx, cy].join(":"), "drawbox=x=" + (mx - 12) + ":y=" + (my - 12) + ":w=24:h=24:color=red:t=2"], JPEG));
    return pic.toString("base64");
  };
  const sigOf = async ([x, y]) => { const w = 160, h = 80, cx = Math.max(0, Math.min(SCREEN.width - w, x - w / 2)), cy = Math.max(0, Math.min(SCREEN.height - h, y - h / 2)); return [...(await covered((g) => grab([...g, "crop=" + [w, h, cx, cy].join(":"), "scale=32:16", "format=gray"], ["-c:v", "rawvideo"], 0))).pic]; };
  const alike = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length < 14;

  function launch(name, path = "", cwd = home) {
    const a = APPS[name], conf = join(home, ".config", "libreoffice", "4", "user");
    const env = { HOME: home, USER: "dev", SHELL: "/bin/bash", PATH, LANG: "C.UTF-8", DISPLAY: D, XAUTHORITY: devCookie, NO_AT_BRIDGE: "1", SAL_USE_VCLPLUGIN: "gtk3", LIBGL_ALWAYS_SOFTWARE: "1", ...(existsSync(QUIET) ? { LD_PRELOAD: QUIET } : {}), ...mark };
    // (The settings file is written as that user, so a link it left can't lead this service elsewhere.)
    const first = a.cmd === "libreoffice" ? 'f="$1/registrymodifications.xcu"; [ -e "$f" ] || { mkdir -p "$1" && printf %s "$2" > "$f"; }; shift 2; exec "$@"' : 'shift 2; exec "$@"';
    onApps();
    return long("/bin/sh", ["-c", first, "sh", conf, OFFICE, a.cmd, ...(a.args || []), ...(path ? [path] : [])], { as: its, env, cwd: existsSync(cwd) ? cwd : "/", log: "/dev/null" });
  }
  const xdo = async (lines) => { const r = await cmd("xdotool", ["-"], { input: lines.join("\n") + "\n" }); if (r.code) throw new Error("the screen did not take that (" + r.err.split("\n")[0].slice(0, 160) + ")"); };
  const typed = async (all) => { for (const text of String(all).split(/(\n)/).filter(Boolean)) { if (text === "\n") { await xdo(["key Return"]); continue; } const r = await cmd("xdotool", ["type", "--delay", "8", "--file", "-"], { input: text, timeoutMs: 60_000 }); if (r.code) throw new Error("the text could not be typed"); } };
  const drag = ([x, y], [x2, y2]) => ["mousemove " + x + " " + y, "mousedown 1", ...[0.1, 0.4, 0.7, 1].flatMap((k) => ["sleep 0.05", "mousemove " + Math.round(x + (x2 - x) * k) + " " + Math.round(y + (y2 - y) * k)]), "sleep 0.05", "mouseup 1"];

  /** The window a step would act on, when the AI may: never the browser's, never one that can't be told. */
  const target = async (a, list) => {
    if (a.at) { for (const p of [a.at, a.to].filter(Boolean)) { const w = windowAt(list, p); if (w && hidden(w)) throw new Error(BROWSER_ONLY); } return windowAt(list, a.at); }
    const w = await focused(list);
    if (!w || w.kind === "panel") throw new Error("no window has the keyboard: click in one, or focus it, first");
    if (hidden(w)) throw new Error(BROWSER_ONLY);
    return w;
  };
  const describeWindows = (list, front) => { const l = list.filter((w) => w.kind !== "panel"); return l.length ? l.map((w) => "- " + (w.kind === "app" ? said(w.title || w.cls) : "your browser" + (w.kind === "browser" ? "" : " (or a box of its own)") + ", grey here: use the browser tool") + " at " + toAi(w.x, "width") + "," + toAi(w.y, "height") + ", " + toAi(w.w, "width") + "×" + toAi(w.h, "height") + (front && front.id === w.id ? " (has the keyboard)" : "")).join("\n") : "- none is open"; };

  let busy = Promise.resolve();
  const inTurn = (fn) => { const p = busy.then(fn); busy = p.catch(() => {}); return p; };

  /** One of the AI's steps. `expect` (from `describe`, for a step the owner allowed later): only if it is still what they were asked about. */
  const act = (args, { cwd = home, expect = null } = {}) => inTurn(async () => {
    const a = checkScreenAsk(args);
    await ensure();
    let list = await windows(), win = null;
    if (["move", "click", "double_click", "right_click", "drag", "scroll", "type", "key"].includes(a.action)) win = await target(a, list);
    if (expect) {
      if ((win ? win.id : 0) !== expect.id || (win && [win.x, win.y, win.w, win.h].join() !== expect.box) || (a.at && expect.sig && !alike(expect.sig, await sigOf(a.at)))) throw new Error(SCREEN_MOVED);
    }
    const go = a.at ? "mousemove " + a.at.join(" ") : "";
    if (a.action === "move") await xdo([go]);
    if (a.action === "click") await xdo([go, "click 1"]);
    if (a.action === "double_click") await xdo([go, "click --repeat 2 --delay 120 1"]);
    if (a.action === "right_click") await xdo([go, "click 3"]);
    if (a.action === "drag") await xdo(drag(a.at, a.to));
    if (a.action === "scroll") await xdo([go, "click --repeat " + a.n + " --delay 30 " + (a.up ? 4 : 5)]);
    if (a.action === "key") await xdo(["key " + a.x]);
    // (In small pieces, looking before each where it goes: a window that closes must not hand the rest to the browser.)
    if (a.action === "type") for (const part of a.text.match(/[^\n]{1,40}\n?|\n/g) || []) { const l = await windows(), w = await focused(l); if (!w || w.id !== win.id) throw new Error("another window took the keyboard while typing, so the rest was not typed: look again"); await typed(part); }
    if (a.action === "wait") await sleep(a.ms);
    if (a.action === "focus") {
      const want = a.window.toLowerCase(), w = list.filter((x) => x.kind !== "panel").find((x) => (x.title + " " + x.cls).toLowerCase().includes(want));
      const all = w ? [] : String((await cmd("wmctrl", ["-lx"])).out).split("\n"), id = w ? w.id : parseInt((all.find((l) => l.toLowerCase().includes(want)) || "").split(" ")[0], 16);
      if (!id) throw new Error("no window has that in its title. Open now:\n" + describeWindows(list));
      await cmd("wmctrl", ["-ia", "0x" + id.toString(16)]);
    }
    if (a.action === "open") {
      const before = new Set(list.map((w) => w.id));
      if (a.app === "browser") { if (browser) await browser(); await cmd("wmctrl", ["-xa", "chrom"]); }
      else { launch(a.app, a.path ? resolve(cwd, a.path) : "", cwd); for (let i = 0; i < 75; i++) { await sleep(200); list = await windows(); if (list.some((w) => !before.has(w.id) && w.kind === "app")) { await sleep(700); break; } if (i === 74) throw new Error((APPS[a.app].name) + " did not open a window (is the file there?)"); } }
    }
    if (!["look", "windows", "wait"].includes(a.action)) await sleep(400);
    const text = (now, front) => "Did: " + screenWords({ ...args, action: a.action }, win) + "\nScreen: " + AI_VIEW.width + "×" + AI_VIEW.height + ", points from its top left corner\nWindows, front first:\n" + describeWindows(now, front);
    if (a.action === "windows") { list = await windows(); return { text: text(list, await focused(list)), shot: "", did: screenWords(a) }; }
    const p = await picture();
    return { text: text(p.list, await focused(p.list)), shot: p.pic.toString("base64"), did: screenWords({ ...args, action: a.action }, win) };
  });

  /** What a step is about, for the check and the owner's card: the window, a picture of the place, and what must still be so later. */
  const describe = (args) => inTurn(async () => {
    const a = checkScreenAsk(args);
    await ensure();
    const list = await windows(), win = await target(a, list);
    let at = a.at;
    if (!at) at = [Math.round(win.x + win.w / 2), Math.round(win.y + win.h / 2)].map((v, i) => Math.max(0, Math.min(v, (i ? SCREEN.height : SCREEN.width) - 1)));
    return { step: screenWords({ ...args, action: a.action }, win), window: win ? win.title || win.cls : "the desktop", crop: await around(at), expect: { id: win ? win.id : 0, ...(win ? { box: [win.x, win.y, win.w, win.h].join() } : {}), ...(a.at ? { sig: await sigOf(a.at) } : {}) } };
  });

  // ── THE OWNER'S LIVE VIEW: one ffmpeg while somebody watches, which gives a picture only when the screen changed ──
  const live = { p: null, last: 0, timer: null, hash: "", shot: "", waiters: [] };
  const wake = () => { for (const w of live.waiters.splice(0)) w(); };
  const liveStop = () => { const p = live.p; live.p = null; live.hash = live.shot = ""; if (live.timer) clearInterval(live.timer); live.timer = null; if (p) p.kill("SIGTERM"); wake(); };
  const liveOn = () => {
    live.last = Date.now();
    if (live.p) return;
    const p = spawn("ffmpeg", ["-loglevel", "error", "-f", "x11grab", "-framerate", String(LIVE_FPS), "-video_size", SCREEN.width + "x" + SCREEN.height, "-i", D, "-vf", "mpdecimate=hi=300:lo=150:frac=0.0002", "-fps_mode", "vfr", "-threads", "1", ...JPEG.slice(0, -1), "7", "-flush_packets", "1", "-f", "image2pipe", "pipe:1"], { ...own, env: webEnv, cwd: "/", stdio: ["ignore", "pipe", "ignore"] });
    let buf = Buffer.alloc(0);
    live.p = p;
    p.stdout.on("data", (c) => { if (live.p !== p) return; buf = cutJpegs(Buffer.concat([buf, c]), (j) => { live.shot = j.toString("base64"); live.hash = createHash("sha1").update(j).digest("hex").slice(0, 16); wake(); }); });
    p.on("error", () => { if (live.p === p) liveStop(); }); p.on("close", () => { if (live.p === p) liveStop(); });
    live.timer = setInterval(() => { if (Date.now() - live.last > LIVE_IDLE_MS && !live.waiters.length) liveStop(); }, 1000); live.timer.unref();
  };
  /** { shot, hash, w, h }, { same: true } or { off: true } (a look never starts the screen). The owner's own: nothing is grey. */
  const screen = async ({ since = "", wait = 0 } = {}) => {
    if (!running()) return { off: true };
    liveOn();
    const until = Date.now() + Math.max(live.hash ? 0 : 3000, Math.min(LIVE_WAIT_MS, Number(wait) || 0));
    while ((!live.hash || live.hash === since) && Date.now() < until && live.p) await new Promise((ok) => { const t = setTimeout(ok, until - Date.now()); live.waiters.push(() => { clearTimeout(t); ok(); }); });
    live.last = Date.now();
    return !live.hash || live.hash === since ? { same: true, ...(live.hash ? { hash: live.hash } : {}) } : { hash: live.hash, shot: live.shot, w: SCREEN.width, h: SCREEN.height };
  };
  /** The owner's own mouse and keyboard, while they have control: any window, the browser's too. */
  const hand = (x) => inTurn(async () => {
    const i = checkHand(x);
    await ensure();
    const go = i.at ? ["mousemove " + i.at.join(" ")] : [];
    if (i.kind === "move") await xdo(go);
    if (i.kind === "click") await xdo([...go, "click --repeat " + i.n + " --delay 120 " + i.button]);
    if (i.kind === "drag") await xdo(drag(i.at, i.to));
    if (i.kind === "scroll") await xdo([...go, "click --repeat " + i.n + " --delay 20 " + (i.up ? 4 : 5)]);
    if (i.kind === "key") await xdo(["key " + i.x]);
    if (i.kind === "type") await typed(i.text);
  });
  /** What the owner copied while they had control is not left for the programs (X lets them paste it). */
  const forget = async () => { if (running()) for (const k of ["-b", "-p", "-s"]) await cmd("xsel", [k, "-c"]).catch(() => {}); };
  /** The browser window's title: which tab the owner left in front. */
  const browserTitle = async () => { try { return ((await windows()).find((w) => w.kind === "browser") || {}).title || ""; } catch { return ""; } };
  return { ensure, running, act, describe, screen, hand, forget, windows, browserTitle, env: { DISPLAY: D, XAUTHORITY: cookie, GLOOPY_HEADED: "1" }, watched: () => !!live.p, stop: liveStop };
}
