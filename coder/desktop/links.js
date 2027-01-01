// WHICH LINKS STAY IN THE APP (owner, 2026-11-06: "start making the desktop
// apps"). The app is gofarther.dev in its own window; anything else opens in
// the computer's browser, except the GitHub pages of "Connect GitHub" (they
// must come back to the app, which holds the sign-in).
"use strict";

// The test copy for trying the app (2026-11-11): GOFARTHER_HOME=https://test.gofarther.dev/ (only a gofarther.dev address).
const HOME = /^https:\/\/([a-z0-9-]+\.)?gofarther\.dev\/$/.test(process.env.GOFARTHER_HOME || "") ? process.env.GOFARTHER_HOME : "https://gofarther.dev/";
const APP_HOSTS = new Set(["gofarther.dev", "www.gofarther.dev", new URL(HOME).hostname]);
// GitHub's sign-in, two-step check, and app-install pages (Connect GitHub).
const GITHUB_INSIDE = [/^\/login(\/|$|\?)/, /^\/session(s)?(\/|$|\?)/, /^\/apps\/[\w.-]+\/installations(\/|$|\?)/, /^\/settings\/installations(\/|$|\?)/, /^\/sessions\/two-factor/];

// THE SIGN-IN RETURNS (owner, 2026-12-10: Connect GitHub stuck on GitHub's "You are being redirected" page): GitHub sends the
// user back to the Worker's public address, coder.gofarther.dev/api/coder/... (CODER_PUBLIC_URL), not gofarther.dev. That host
// was not the app's, so the return was stopped and handed to the computer's browser, which is not signed in. Only those
// return addresses stay inside; coder.gofarther.dev is never one of the app's own pages (isAppPage).
const RETURN_HOSTS = new Set(["coder.gofarther.dev"]);
const RETURN_PATHS = /^\/api\/coder\/(github|connectors|gloopy-pay)\/callback\/?$/;

// THE APP'S OWN PAGES, BY NAME (the safety audit, 2026-12-13). gofarther.dev also serves pages the AI wrote, under
// /api/coder/artifact-page/, /artifact-files/, /artifact/, /gloopy-page/ and /page/<link>/content. Being on gofarther.dev is
// therefore not enough to be "the app": only these addresses are (the same list the Worker serves the app's page at,
// src/coder-page.mjs APP_PATHS and isAppPath; a test keeps the two, and preload.js's copy, the same). Anything not on the
// list is not the app: it gets no bridge and is never loaded in the app's window.
const APP_PATHS = ["/tools", "/permissions", "/vault", "/storage", "/settings", "/notifications", "/pages", "/schedule", "/plugins", "/plugins/skills", "/plugins/connectors", "/plugins/commands", "/plugins/helpers", "/plugins/hooks", "/plugins/installed", "/plugins/discover", "/plugins/marketplaces", "/plugins/github", "/memory", "/connectors", "/permission-rules", "/settings/profile", "/settings/notifications", "/settings/general", "/settings/activity", "/settings/billing", "/settings/plan", "/plans", "/plans/pay", "/team", "/team/people", "/team/person", "/team/usage", "/team/shared", "/team/billing", "/team/settings", "/team/new", "/team/you", "/team-invite", "/messages", "/settings/appearance", "/settings/tools", "/settings/permissions", "/settings/memory", "/settings/github", "/settings/connectors", "/settings/coder", "/settings/messages", "/settings/voice", "/settings/help", "/settings/team", "/settings/mate", "/settings/two-step", "/settings/delete-account", "/settings/report", "/team/permissions", "/team/security", "/team/activity"];
// (And the pages the app's page opens at an address of its own that the Worker serves without naming it: Remote Control,
// the feedback report, Gloopy's profile. public/coder.js PAGE.mount: '/' + the page's key. The test lists them from the page.)
const MORE_PATHS = ["/remote", "/feedback-write", "/profile"];
const isAppPath = (p) => { const x = String(p || "").replace(/\/+$/, "") || "/"; const all = [...APP_PATHS, ...MORE_PATHS]; return x === "/" || x === "/gloopy" || all.includes(x) || all.some((a) => x === "/gloopy" + a); };
// (An invite link's own small page, gofarther.dev/invite/<token>: the app's own HTML, so it may show in the window; it is
// not on the list above, so it gets no bridge.)
const INVITE_PATH = /^\/invite\/[A-Za-z0-9]{22}\/?$/;

const PAY_INSIDE = new Set(["login.link.com", "accounts.shop.app"]);

const parse = (raw) => { try { const u = new URL(String(raw)); return u.protocol === "https:" && !u.username && !u.password && !u.port ? u : null; } catch { return null; } };

/** Does this address open inside the app's window? Only the app's own pages by name, an invite's page, the sign-in
 *  returns and GitHub's sign-in pages. Never /api/... (but the two sign-in returns), never a page the AI wrote. */
function isInsideApp(raw) {
  const u = parse(raw);
  if (!u) return false;
  if (APP_HOSTS.has(u.hostname)) return isAppPath(u.pathname) || INVITE_PATH.test(u.pathname) || RETURN_PATHS.test(u.pathname);
  if (RETURN_HOSTS.has(u.hostname)) return RETURN_PATHS.test(u.pathname);
  // (A payment account's sign-in, 2026-12-25: it must come back to the app, which holds this browser's half of it. src/gloopy-wallets.mjs)
  if (PAY_INSIDE.has(u.hostname)) return true;
  if (u.hostname === "github.com") return GITHUB_INSIDE.some((re) => re.test(u.pathname));
  return false;
}

/** A frame INSIDE the page (not the window itself) may be redirected anywhere on the app's hosts, as before: the page view's
 *  frame is where the AI's pages are meant to run, sandboxed. This is never used for the window's own address. */
function isInsideFrame(raw) {
  const u = parse(raw);
  if (!u) return false;
  return APP_HOSTS.has(u.hostname) || isInsideApp(raw);
}

/** WHAT THE WINDOW DOES WITH AN ADDRESS (main.js): "inside" = load it in the app's window; "outside" = hand it to the
 *  computer's browser (which has no bridge). how: "open" (window.open or a new-tab link), "navigate" (the window's own
 *  address is about to change), "redirect" (a server redirect; mainFrame false = a frame inside the page). */
function whereTo(raw, how, mainFrame) {
  if (how === "redirect" && mainFrame === false) return isInsideFrame(raw) ? "inside" : "outside";
  // (The sign-in start, /api/auth/oauth/start, and a page's own link, /page/<link>, are not on the list either: outside.)
  return isInsideApp(raw) ? "inside" : "outside";
}

/** May this address be handed to the computer's browser? (web pages and email only) */
function isSafeOutside(raw) {
  try { const u = new URL(String(raw)); return u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:"; } catch { return false; }
}

/** Is this address on one of the app's hosts (gofarther.dev, never GitHub's)? NOT enough to be trusted: see isAppRoute. */
function isAppPage(raw) {
  const u = parse(raw);
  return !!u && APP_HOSTS.has(u.hostname);
}

/** Is this one of the app's own pages by name (gofarther.dev/, /settings/general, /gloopy…), which may ask the app for things? */
function isAppRoute(raw) {
  const u = parse(raw);
  return !!u && APP_HOSTS.has(u.hostname) && isAppPath(u.pathname);
}

/** A page's own link (gofarther.dev/page/<id>, 2026-11-30): opened in a new tab on the web, so in the app it goes to
 *  the computer's browser instead of replacing the chat in the app's window. */
function isPageLink(raw) {
  try { const u = new URL(String(raw)); return isAppPage(raw) && /^\/page\/[A-Za-z0-9]{22}\/?$/.test(u.pathname); } catch { return false; }
}

// THE BRIDGE ANSWERS ONLY THE WINDOW'S OWN TOP FRAME ON GOFARTHER.DEV (2026-11-30): an IPC call from a frame inside the page,
// another window, or any other site is refused (main.js's allowed()). And only at one of the app's own addresses by name
// (2026-12-13, isAppRoute): never /api/..., /page/... or anything else the AI's pages are served from.
function fromAppFrame(e, win) {
  try { return !!e && !!e.senderFrame && !!e.sender && e.senderFrame === e.sender.mainFrame && !!win && e.sender === win.webContents && isAppRoute(e.senderFrame.url); } catch { return false; }
}

/** An IPC handler that answers only when `check(e)` passes, with every argument the page sent (2026-12-18: it passed only
 *  the first, so a picked branch, a GitHub token and a worktree's chat never arrived). */
function guardIpc(check, f) {
  return (e, ...args) => { if (!check(e)) throw new Error("not allowed"); return f(...args); };
}

/** THE MICROPHONE, FOR VOICE DICTATION ONLY (2026-12-01): a "media" request is allowed only for the microphone (never the
 *  camera or the screen), only from gofarther.dev's own top page (never a page's own link /page/..., a frame inside it, or GitHub).
 *  Everything else the site may ask: notifications and copying, as before. */
function mayAllow(permission, details, wc, frameUrl) {
  if (["notifications", "clipboard-sanitized-write"].includes(permission)) return true;
  if (permission !== "media") return false;
  const d = details || {};
  const types = Array.isArray(d.mediaTypes) ? d.mediaTypes : [];
  if (!types.length || types.some((t) => t !== "audio")) return false;
  if (d.isMainFrame === false) return false;
  const url = String(frameUrl || d.requestingUrl || "");
  return isAppRoute(url) && (!wc || typeof wc.getURL !== "function" || isAppRoute(wc.getURL()));
}

/** The permission CHECK for the microphone (2026-12-12): Electron's check often says mediaType "unknown" or nothing at all for a
 *  microphone, which used to be read as "other" and refused. Audio, unknown or missing count as audio; video still never passes;
 *  every other limit of mayAllow (app page only, main frame, never /page/) stays. */
function mayCheckMedia(details, wc, origin) {
  const d = details || {};
  const t = d.mediaType;
  const type = !t || t === "audio" || t === "unknown" ? "audio" : "other";
  return mayAllow("media", { mediaTypes: [type], isMainFrame: d.isMainFrame === false ? false : true }, wc, d.requestingUrl || String(origin || "") + "/");
}

// SIGN IN WITH APPLE, GOOGLE OR GITHUB (2026-12-11): the start opens in the computer's browser (where the user is signed in
// to the provider); the finished sign-in comes back as gofarther://signin?id=<43 characters>.
function isSigninStart(raw) {
  try { const u = new URL(String(raw)); return isAppPage(raw) && u.pathname === "/api/auth/oauth/start"; } catch { return false; }
}
/** The one-time id in a gofarther://signin link, or "" for anything else. */
function signinIdOf(raw) {
  const m = /^gofarther:\/\/signin\/?\?id=([A-Za-z0-9_-]{43})$/.exec(String(raw || ""));
  return m ? m[1] : "";
}

/** A connector's sign-in that comes back from the computer's browser (2026-12-26): what gofarther://back?connector=… says, only the parts the page needs;
 *  null for anything else. The page finishes it, signed in, and only for the account that began it (src/coder-mcp.mjs finishSignIn). */
function connectorBackOf(raw) {
  const m = /^gofarther:\/\/back\/?\?([^#]{1,8000})$/.exec(String(raw || "")); if (!m) return null;
  const q = new URLSearchParams(m[1]), how = q.get("connector"); if (how !== "finish" && how !== "failed") return null;
  const o = { connector: how }; if (q.get("for") === "mates") o.for = "mates";
  for (const k of ["code", "state", "iss"]) { const v = q.get(k); if (v) o[k] = v; } if (how === "failed" && /^[\w.-]{1,40}$/.test(q.get("why") || "")) o.why = q.get("why"); // (why not, in a short code. 2027-01-01)
  return how === "finish" && !(o.code && o.state) ? null : o;
}

module.exports = { connectorBackOf, HOME, APP_PATHS, MORE_PATHS, isAppPath, isAppRoute, isInsideFrame, whereTo, isSigninStart, signinIdOf, isInsideApp, isSafeOutside, isAppPage, isPageLink, fromAppFrame, guardIpc, mayAllow, mayCheckMedia };
