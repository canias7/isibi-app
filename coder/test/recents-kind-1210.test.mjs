// WHICH KIND OF CHAT IN RECENTS (owner, 2026-12-10: "ADD ON THE SIDE WHICH ON A FOLDER WHICH ONE ON GITHUB"): each row in the
// sidebar's Recents shows a small grey GitHub icon (a GitHub chat) or folder icon (a folder chat) at its right end; a chat with
// no folder shows none. The tooltip names the repository (owner/name) or the folder. Older chats without a stored kind: a
// repository, or a copy cloned under ~/.coder/repos, means GitHub. The pull request number still shows.
// RECENTS_SHOT=<file> saves a 2x screenshot of the list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");

test("RK1 the code: the list route and the page's entry carry kind and folder", () => {
  assert.match(ROUTES, /kind: meta\.kind \|\| "", folder: meta\.folder \|\| ""/);
  assert.match(PAGE, /kind: m\.kind \|\| '', folder: m\.folder \|\| ''/);
  assert.match(PAGE, /kindIcon\(x\) \+/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.RECENTS_SHOT || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const L = { where: "local", computer: "vm", computerId: "0123456789abcdef0123456789abcdef", status: "idle", at: 1 };
const PROJECTS = [
  { ...L, id: "c1", repo: "", title: "Fix the cart", kind: "github", folder: "/home/ana/.coder/repos/ana__shop", pr: 12 },
  { ...L, id: "c2", repo: "", title: "Tidy my notes", kind: "folder", folder: "/home/ana/notes" },
  { ...L, id: "c3", repo: "", title: "Quick question", kind: "folder", folder: "" },
  { ...L, id: "c4", repo: "", title: "Old GitHub chat", kind: "", folder: "/home/ana/.coder/repos/ana__blog" },
  { ...L, id: "c5", repo: "", title: "Old folder chat", kind: "", folder: "/home/ana/work/site/" },
  // (A no-folder chat really runs in a scratch folder under ~/.coder/chats/, stored as kind "folder": still no icon.)
  { ...L, id: "c6", repo: "", title: "Scratch chat", kind: "folder", folder: "/home/ana/.coder/chats/2026-12-10-254bcce9" },
  { ...L, id: "c7", repo: "", title: "Old scratch chat", kind: "", folder: "C:\\Users\\ana\\.coder\\chats\\2026-12-09-a1b2c3d4" },
];

// (A local chat is listed only in the desktop app on its own computer, since 2026-12-24: a small stand-in of that app.)
const DESK = (id, folder) => `window.gofartherDesktop = { local: { info: async () => ({ computer: "vm", computerId: "${id}", platform: "linux", signedIn: true }), recent: async () => [{ path: "${folder}", label: "${folder}", name: "app", trusted: true }], choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: "" }), signin: async () => ({ ok: true, computerId: "${id}" }), start: async () => ({ ok: false, error: "none" }), stop: async () => true, call: async () => ({ status: 404, data: {} }), onDone: () => () => {} } };`;
async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/github") return j({ ok: true, connected: true, login: "ana" });
      if (u.pathname === "/api/coder/projects") return j({ projects: PROJECTS });
      if (u.pathname.startsWith("/api/coder/projects/")) return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
      return j({});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await ctx.addInitScript(DESK(L.computerId, "/home/ana/notes"));
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e.stack || e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector('.gf-item[data-chat="c5"]', { timeout: 15000 });
  return { p, errors };
}

test("RK2 browser: GitHub rows show their pull request status icon, folder and no-folder rows none (2026-12-11); tooltips name them", skip, async () => {
  const b = await chromium.launch();
  try {
    const { p, errors } = await site(b);
    const kindOf = (id) => p.$eval('.gf-item[data-chat="' + id + '"]', (r) => { const k = r.querySelector(".gf-kind"); return k ? { cls: k.className, tip: k.dataset.tip, svg: !!k.querySelector("svg"), last: [...r.children].filter((c) => getComputedStyle(c).display !== "none").pop() === k, color: getComputedStyle(k).color } : null; });
    const gh = await kindOf("c1");
    assert.match(gh.cls, /gf-kind-github/); assert.equal(gh.tip, "ana/shop · No pull request"); // (the pull request status icon in its place, 2026-12-11) assert.ok(gh.svg); assert.ok(gh.last, "at the row's right end");
    assert.notEqual(gh.color, "rgb(0, 0, 0)");
    const fo = await kindOf("c2");
    assert.equal(fo, null, "folder chats show no icon (owner, 2026-12-11)");
    assert.equal(await kindOf("c3"), null, "no-folder chat: no icon");
    // (The icon hides on hover, so the row's tooltip names the repository or folder.)
    const rowTip = (id) => p.getAttribute('.gf-item[data-chat="' + id + '"]', "data-tip");
    assert.equal(await rowTip("c1"), "Fix the cart · ana/shop");
    assert.equal(await rowTip("c2"), "Tidy my notes · notes");
    assert.equal(await rowTip("c6"), "Scratch chat");
    assert.equal(await kindOf("c6"), null, "no-folder chat in its scratch folder: no icon");
    assert.equal(await kindOf("c7"), null, "older no-folder chat (Windows scratch path): no icon");
    const oldGh = await kindOf("c4");
    assert.match(oldGh.cls, /gf-kind-github/); assert.match(oldGh.tip, /^ana\/blog( · [^·]+)? · No pull request$/);
    const oldFo = await kindOf("c5");
    assert.equal(oldFo, null, "folder chats show no icon (owner, 2026-12-11)");
    // (The pull request number still shows.)
    // (No "#12" on the row any more: owner, 2026-12-11.)
    assert.equal(await p.$('.gf-item[data-chat="c1"] .gf-prn'), null);
    if (SHOT) { mkdirSync(dirname(SHOT), { recursive: true }); await (await p.$("#gfApp .gf-side, #gfApp aside, #gfApp nav") || p).screenshot({ path: SHOT }); }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
