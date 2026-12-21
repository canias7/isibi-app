// THE APPS ON THIS COMPUTER, WITH THEIR REAL ICONS (owner, 2026-12-19: Screen control's App access shows Limited's apps and the
// never-these apps as their icons, and "+ Add an app" lists the computer's apps). For the voice view only (main.js hands it to
// the voice overlay, guarded like its other calls).
//   - Mac: the .app bundles in /Applications (and its Utilities), /System/Applications (and its Utilities) and ~/Applications,
//     one folder deep too (Adobe's apps sit in their own folders), named by the bundle's name without ".app".
//   - Windows: the Start menu's shortcuts (*.lnk) for everyone (%ProgramData%) and for this person (%AppData%), a few folders
//     deep, named by the shortcut; uninstallers, help files and web links are left out.
// De-duplicated by name (case does not matter; the first found wins), sorted by name. Read again at most once a minute.
// An icon is a data: URL (the voice overlay's page allows img-src data:), kept for the app's run, at most ICON_JOBS made at once.
//   - Mac (2026-12-21, the owner's app crashed and restarted again and again on opening Full's "never these" box): NEVER
//     Electron's app.getFileIcon. Asked for many apps at once it brought the whole app down (a hard crash on a thread-pool
//     thread, no JS error to catch). The icon is read in child processes instead, so the worst a bad app can do is give no
//     icon: the bundle's Info.plist (plutil) names its .icns (CFBundleIconFile, else Resources/AppIcon.icns), and sips turns
//     it into a 64-pixel PNG; when there is no .icns (the icon lives only in Assets.car, as Calendar's), the system draws it
//     in an osascript child, else Quick Look (qlmanage) does. Any
//     failure or a step over ICON_MS: no icon (the panel shows the app's first letter).
//   - Windows: Electron's app.getFileIcon on the shortcut, one at a time.
// `running()` (optional): the names of the apps with windows open now, to mark them.
// No Electron in this file: getFileIcon, the child-process runner, the file system and the folders are handed in, so the tests run it.
"use strict";

const fs = require("node:fs");
const { execFile } = require("node:child_process");
const path = require("node:path");
const os = require("node:os");
const C = require("./computer");

/** How long the list is kept before the folders are read again. */
const LIST_MS = 60_000;
/** At most this many apps in the list, and icons kept. */
const MAX_APPS = 1000, MAX_ICONS = 500;
/** How long the list waits for the apps running now before it is given without them. */
const RUNNING_MS = 2000;
/** At most this many icons made at once (child processes on a Mac; one at a time with Electron on Windows). */
const ICON_JOBS = 3;
/** How long one step of making a Mac icon may take. */
const ICON_MS = 8000;
/** The icon's size, in pixels. */
const ICON_PX = 64;
/** How deep the Start menu's folders are read on Windows. */
const WIN_DEPTH = 3;
/** Start menu shortcuts that aren't apps. */
const NOT_AN_APP = /^(uninstall|remove|readme|read me|license|licence|release notes|what'?s new)\b|\b(uninstall(er)?|help|documentation|manual|website|on the web|support)$/i;

/** The folders to read, by system. */
function appRoots({ platform = process.platform, home = os.homedir(), env = process.env } = {}) {
  if (platform === "darwin") return ["/Applications", "/Applications/Utilities", "/System/Applications", "/System/Applications/Utilities", path.posix.join(String(home || "/"), "Applications")];
  if (platform === "win32") {
    const sm = ["Microsoft", "Windows", "Start Menu", "Programs"];
    return [env.ProgramData || env.PROGRAMDATA ? path.win32.join(env.ProgramData || env.PROGRAMDATA, ...sm) : "", env.APPDATA ? path.win32.join(env.APPDATA, ...sm) : ""].filter(Boolean);
  }
  return [];
}

/** A folder's entries, or none when it can't be read. */
const entries = (fsx, dir) => { try { return fsx.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
const isDir = (e) => !!e && typeof e.isDirectory === "function" && e.isDirectory();

/** The apps in the folders, read now: [{ name, path }]. */
function readApps({ platform = process.platform, roots = null, fsx = fs, home, env } = {}) {
  const P = platform === "win32" ? path.win32 : path.posix;
  const out = [], seen = new Set();
  const add = (name, p) => {
    const n = C.cleanApp(name);
    if (!n || seen.has(n.toLowerCase()) || out.length >= MAX_APPS) return;
    seen.add(n.toLowerCase()); out.push({ name: n, path: p });
  };
  const list = Array.isArray(roots) ? roots : appRoots({ platform, home, env });
  if (platform === "darwin") {
    for (const root of list) {
      for (const e of entries(fsx, root)) {
        const name = String(e.name || "");
        if (name.startsWith(".")) continue;
        if (/\.app$/i.test(name)) { add(name.replace(/\.app$/i, ""), P.join(root, name)); continue; }
        // (One folder deep: /Applications/Adobe Photoshop 2025/Adobe Photoshop 2025.app. Utilities is read as a root itself.)
        if (isDir(e) && name !== "Utilities") for (const f of entries(fsx, P.join(root, name))) if (/\.app$/i.test(String(f.name || "")) && !String(f.name).startsWith(".")) add(String(f.name).replace(/\.app$/i, ""), P.join(root, name, String(f.name)));
      }
    }
  } else if (platform === "win32") {
    const walk = (dir, depth) => {
      for (const e of entries(fsx, dir)) {
        const name = String(e.name || "");
        if (isDir(e)) { if (depth < WIN_DEPTH) walk(P.join(dir, name), depth + 1); continue; }
        if (!/\.lnk$/i.test(name)) continue;
        const base = name.replace(/\.lnk$/i, "");
        if (NOT_AN_APP.test(base)) continue;
        add(base, P.join(dir, name));
      }
    };
    for (const root of list) walk(root, 1);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/**
 * The list and the icons, kept. `getFileIcon(path, { size })` → a nativeImage (Electron's app.getFileIcon; Windows only); `macIcon(path)` → a
 * data: URL (a Mac; macIconURL by default); `running()` → names.
 * → { list() → [{ name, running? }], icon(name) → a data: URL or "", forget() }.
 */
function makeAppList({ platform = process.platform, roots = null, fsx = fs, home = os.homedir(), env = process.env, getFileIcon = null, macIcon = null, running = null, now = () => Date.now(), listMs = LIST_MS, runningMs = RUNNING_MS } = {}) {
  let cache = null, at = 0;
  const icons = new Map(), making = new Map();
  const queue = makeQueue(platform === "darwin" ? ICON_JOBS : 1);
  // (The picture of one app, as a data: URL or "". A Mac never uses getFileIcon: see the top of this file.)
  const makeIcon = platform === "darwin"
    ? async (p) => String((await (typeof macIcon === "function" ? macIcon : macIconURL)(p)) || "")
    : async (p) => {
      if (typeof getFileIcon !== "function") return "";
      const img = await getFileIcon(p, { size: "large" });
      return img && !(typeof img.isEmpty === "function" && img.isEmpty()) && typeof img.toDataURL === "function" ? String(img.toDataURL() || "") : "";
    };
  const apps = () => { if (!cache || now() - at > listMs) { cache = readApps({ platform, roots, fsx, home, env }); at = now(); } return cache; };
  /** An app of the list by its name: the same name first, else the listed name that means it ("Excel" → "Microsoft Excel"). */
  const find = (name) => {
    const n = C.cleanApp(name).toLowerCase();
    if (!n) return null;
    const all = apps();
    return all.find((a) => a.name.toLowerCase() === n) || all.find((a) => C.appMatches(name, [a.name])) || null;
  };
  return {
    async list() {
      const all = apps();
      let on = [];
      if (typeof running === "function") {
        let t = null;
        try { on = (await Promise.race([Promise.resolve().then(running), new Promise((ok) => { t = setTimeout(() => ok([]), runningMs); })])) || []; } catch { on = []; }
        clearTimeout(t);
      }
      const names = (Array.isArray(on) ? on : []).map(String).filter(Boolean);
      return all.map((a) => ({ name: a.name, ...(names.length && names.some((r) => C.appMatches(a.name, [r]) || C.appMatches(r, [a.name])) ? { running: true } : {}) }));
    },
    async icon(name) {
      const a = find(name);
      if (!a || (platform !== "darwin" && typeof getFileIcon !== "function")) return "";
      if (icons.has(a.path)) return icons.get(a.path);
      // (The same app asked twice at once is made once.)
      if (making.has(a.path)) return making.get(a.path);
      const job = queue(async () => {
        let url = "";
        try { url = await makeIcon(a.path); if (!/^data:image\//.test(url)) url = ""; } catch { url = ""; }
        if (icons.size >= MAX_ICONS) icons.delete(icons.keys().next().value);
        icons.set(a.path, url);
        return url;
      }).finally(() => making.delete(a.path));
      making.set(a.path, job);
      return job;
    },
    /** Read the folders again next time (an app was installed). */
    forget() { cache = null; },
  };
}

/** At most `n` jobs running at once; the rest wait their turn. → run(fn) → fn's promise. */
function makeQueue(n) {
  let on = 0;
  const waiting = [];
  const next = () => { if (on >= n || !waiting.length) return; on++; const { fn, ok, no } = waiting.shift(); Promise.resolve().then(fn).then(ok, no).finally(() => { on--; next(); }); };
  return (fn) => new Promise((ok, no) => { waiting.push({ fn, ok, no }); next(); });
}

/** A program run as a child process: → its stdout as a Buffer, or null when it failed, was killed or ran over `ms`. */
function runChild(file, args, { ms = ICON_MS, run = execFile } = {}) {
  return new Promise((ok) => {
    try {
      run(file, args, { timeout: ms, maxBuffer: 4 * 1024 * 1024, encoding: "buffer", windowsHide: true }, (err, out) => ok(err ? null : Buffer.isBuffer(out) ? out : Buffer.from(String(out || ""))));
    } catch { ok(null); }
  });
}

/** The .icns file an app bundle names in its Info.plist (XML from plutil, which also reads binary plists), or "". */
function macIconFile(appPath, plistXML, { fsx = fs } = {}) {
  const res = path.posix.join(appPath, "Contents", "Resources");
  const m = /<key>CFBundleIconFile<\/key>\s*<string>([^<]{1,200})<\/string>/.exec(String(plistXML || ""));
  const tries = [];
  if (m) { const n = path.posix.basename(m[1].trim()); if (n && !n.startsWith(".")) tries.push(/\.icns$/i.test(n) ? n : n + ".icns"); }
  tries.push("AppIcon.icns");
  for (const n of tries) { const f = path.posix.join(res, n); try { if (fsx.statSync(f).isFile()) return f; } catch { /* not there */ } }
  return "";
}

/** Run by osascript (a child process): the system's icon of the app (argv[0]) drawn at 128 points, written as a TIFF to argv[1]. */
const MAC_ICON_JXA = 'ObjC.import("AppKit"); function run(a) { var i = $.NSWorkspace.sharedWorkspace.iconForFile(a[0]); ' +
  'var n = $.NSImage.alloc.initWithSize($.NSMakeSize(128, 128)); n.lockFocus; ' +
  'i.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, 128, 128), $.NSZeroRect, 2, 1); n.unlockFocus; ' +
  'n.TIFFRepresentation.writeToFileAtomically(a[1], true); return "ok"; }';

/**
 * A Mac app's icon as a 64-pixel PNG data: URL, made in child processes only (never AppKit in this process): plutil reads the
 * Info.plist, sips turns its .icns into a PNG; with no .icns, the system draws the icon in an osascript child (MAC_ICON_JXA),
 * else qlmanage (Quick Look) does. "" when none works.
 */
async function macIconURL(appPath, { run = execFile, fsx = fs, tmp = os.tmpdir(), ms = ICON_MS } = {}) {
  const p = String(appPath || "");
  if (!/\.app$/i.test(p) || !path.posix.isAbsolute(p)) return "";
  let dir = "";
  try {
    dir = fsx.mkdtempSync(path.join(tmp, "gofarther-icon-"));
    const png = path.join(dir, "icon.png");
    const plist = await runChild("/usr/bin/plutil", ["-convert", "xml1", "-o", "-", path.posix.join(p, "Contents", "Info.plist")], { ms, run });
    const icns = macIconFile(p, plist ? plist.toString("utf8") : "", { fsx });
    if (icns) await runChild("/usr/bin/sips", ["-s", "format", "png", "--resampleHeightWidthMax", String(ICON_PX), icns, "--out", png], { ms, run });
    let made = "";
    try { if (fsx.statSync(png).size > 0) made = png; } catch { /* sips made nothing */ }
    if (!made) {
      // (No .icns: the icon is only in Assets.car. The system draws it in an osascript child, then sips makes it 64 pixels.)
      const tif = path.join(dir, "icon.tiff");
      await runChild("/usr/bin/osascript", ["-l", "JavaScript", "-e", MAC_ICON_JXA, p, tif], { ms, run });
      let drawn = false;
      try { drawn = fsx.statSync(tif).size > 0; } catch { /* nothing drawn */ }
      if (drawn) await runChild("/usr/bin/sips", ["-s", "format", "png", "--resampleHeightWidthMax", String(ICON_PX), tif, "--out", png], { ms, run });
      try { if (fsx.statSync(png).size > 0) made = png; } catch { /* sips made nothing */ }
    }
    if (!made) {
      await runChild("/usr/bin/qlmanage", ["-t", "-s", String(ICON_PX), "-o", dir, p], { ms, run });
      const ql = path.join(dir, path.posix.basename(p) + ".png");
      try { if (fsx.statSync(ql).size > 0) made = ql; } catch { /* Quick Look made nothing */ }
    }
    if (!made) return "";
    const buf = fsx.readFileSync(made);
    // (A PNG starts with these eight bytes; anything else is no icon.)
    if (buf.length < 8 || buf.length > 2 * 1024 * 1024 || buf.readUInt32BE(0) !== 0x89504e47) return "";
    return "data:image/png;base64," + buf.toString("base64");
  } catch {
    return "";
  } finally {
    if (dir) { try { fsx.rmSync(dir, { recursive: true, force: true }); } catch { /* left in the temp folder */ } }
  }
}

// "CHOOSE FROM THE APPLICATIONS FOLDER…" (owner, 2026-12-19: at the bottom of Screen control's + list): the system's own file
// picker, opened where the apps are; the app picked is named as the list names it.
/** The picker's options: on a Mac the Applications folder, apps only; on Windows the Start menu's programs, shortcuts and programs. */
function pickAppOptions({ platform = process.platform, env = process.env } = {}) {
  if (platform === "darwin") return { title: "Choose an app", defaultPath: "/Applications", buttonLabel: "Add", properties: ["openFile"], filters: [{ name: "Apps", extensions: ["app"] }] };
  const roots = appRoots({ platform, env });
  return { title: "Choose a program", ...(roots[0] ? { defaultPath: roots[0] } : {}), buttonLabel: "Add", properties: ["openFile"], filters: [{ name: "Programs", extensions: ["lnk", "exe"] }] };
}
/** The app's name from the path picked ("/Applications/Figma.app" → "Figma", "…\\Slack.lnk" → "Slack"); "" when it isn't an app. */
function appNameOfPath(p, platform = process.platform) {
  const P = platform === "win32" ? path.win32 : path.posix;
  const base = P.basename(String(p || "").replace(/[\\/]+$/, ""));
  const re = platform === "darwin" ? /\.app$/i : platform === "win32" ? /\.(lnk|exe)$/i : /$^/;
  if (!re.test(base)) return "";
  return C.cleanApp(base.replace(re, "")) || "";
}

module.exports = { appRoots, readApps, makeAppList, makeQueue, runChild, macIconFile, macIconURL, MAC_ICON_JXA, pickAppOptions, appNameOfPath, LIST_MS, RUNNING_MS, MAX_APPS, MAX_ICONS, ICON_JOBS, ICON_MS, ICON_PX, WIN_DEPTH, NOT_AN_APP };
