// THE APPS ON THIS COMPUTER, WITH THEIR REAL ICONS (owner, 2026-12-19: Screen control's App access shows Limited's apps and the
// never-these apps as their icons, and "+ Add an app" lists the computer's apps). For the voice view only (main.js hands it to
// the voice overlay, guarded like its other calls).
//   - Mac: the .app bundles in /Applications (and its Utilities), /System/Applications (and its Utilities) and ~/Applications,
//     one folder deep too (Adobe's apps sit in their own folders), named by the bundle's name without ".app".
//   - Windows: the Start menu's shortcuts (*.lnk) for everyone (%ProgramData%) and for this person (%AppData%), a few folders
//     deep, named by the shortcut; uninstallers, help files and web links are left out.
// De-duplicated by name (case does not matter; the first found wins), sorted by name. Read again at most once a minute.
// An icon is Electron's app.getFileIcon(path, { size: "large" }) as a data: URL (the voice overlay's page allows img-src data:),
// kept for the app's run. `running()` (optional): the names of the apps with windows open now, to mark them.
// No Electron in this file: getFileIcon, the file system and the folders are handed in, so the tests run it.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const C = require("./computer");

/** How long the list is kept before the folders are read again. */
const LIST_MS = 60_000;
/** At most this many apps in the list, and icons kept. */
const MAX_APPS = 1000, MAX_ICONS = 500;
/** How long the list waits for the apps running now before it is given without them. */
const RUNNING_MS = 2000;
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
 * The list and the icons, kept. `getFileIcon(path, { size })` → a nativeImage (Electron's app.getFileIcon); `running()` → names.
 * → { list() → [{ name, running? }], icon(name) → a data: URL or "", forget() }.
 */
function makeAppList({ platform = process.platform, roots = null, fsx = fs, home = os.homedir(), env = process.env, getFileIcon = null, running = null, now = () => Date.now(), listMs = LIST_MS, runningMs = RUNNING_MS } = {}) {
  let cache = null, at = 0;
  const icons = new Map();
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
      if (!a || typeof getFileIcon !== "function") return "";
      if (icons.has(a.path)) return icons.get(a.path);
      let url = "";
      try {
        const img = await getFileIcon(a.path, { size: "large" });
        url = img && !(typeof img.isEmpty === "function" && img.isEmpty()) && typeof img.toDataURL === "function" ? String(img.toDataURL() || "") : "";
        if (!/^data:image\//.test(url)) url = "";
      } catch { url = ""; }
      if (icons.size >= MAX_ICONS) icons.delete(icons.keys().next().value);
      icons.set(a.path, url);
      return url;
    },
    /** Read the folders again next time (an app was installed). */
    forget() { cache = null; },
  };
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

module.exports = { appRoots, readApps, makeAppList, pickAppOptions, appNameOfPath, LIST_MS, RUNNING_MS, MAX_APPS, MAX_ICONS, WIN_DEPTH, NOT_AN_APP };
