// THE SUGGESTED PLUGINS CARD AND ITS INSTALL FLOW (2026-12-09, the owner: "match the reference app"): Add, then Manage; the
// card says a plugin turns on for the account, in every chat, and stays on, and warns that plugins run code with access to
// files and shell; a marketplace plugin opens its details with the trust warning before it installs (accepted: true); a failed
// install says "Couldn't install: <plugin> (<reason>)" with a way to its details; installing one already installed says to use
// Update; a stale marketplace is read again before "not found"; descriptions prefer the marketplace entry; /plugin typed in a
// chat; the Skills page warns of two skills with one name and of a plugin that failed to load. No paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { deflateRawSync } from "node:zlib";
import path from "node:path";

const PL = await import("../src/coder-plugins.mjs");
const MK = await import("../src/coder-marketplace.mjs");
const UI = readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
const PUBLIC = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const TOOLS = readFileSync(new URL("../container/coder-plugins.mjs", import.meta.url), "utf8");

const bucket = () => { const m = new Map(); return { m, async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : Buffer.from(v).toString("utf8")), body: typeof v === "string" ? v : new Blob([v]).stream() }; }, async put(k, v) { m.set(k, typeof v === "string" ? v : new Uint8Array(v)); }, async delete(k) { m.delete(k); } }; };
function zip(files, comment = "") {
  const enc = new TextEncoder(), local = [], central = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(enc.encode(text)), comp = deflateRawSync(raw), nb = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, nb, comp); central.push(c, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22), cm = Buffer.from(comment);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); e.writeUInt16LE(cm.length, 20);
  return new Uint8Array(Buffer.concat([...local, cd, e, cm]));
}
/** A marketplace (acme/tools) whose listing can change: `state.plugins` is what its marketplace.json lists now. */
function market(state) {
  const files = { "tools-main/.claude-plugin/marketplace.json": "{}" };
  for (const n of ["deploy", "lint"]) files["tools-main/plugins/" + n + "/.claude-plugin/plugin.json"] = JSON.stringify({ name: n, description: "From plugin.json: " + n + "." });
  const repoZip = zip(files, "a".repeat(40));
  return async (url) => url === "https://raw.githubusercontent.com/acme/tools/HEAD/.claude-plugin/marketplace.json" ? new Response(JSON.stringify({ name: "acme-tools", owner: { name: "Acme" }, plugins: state.plugins }))
    : url === "https://codeload.github.com/acme/tools/zip/HEAD" ? new Response(repoZip) : new Response("", { status: 404 });
}

test("PC1 a stale marketplace is read again before \"not found\"; descriptions prefer the marketplace entry, else plugin.json", async () => {
  const b = bucket(), state = { plugins: [{ name: "deploy", description: "Deploys from the marketplace.", source: "./plugins/deploy" }] };
  const fetchFn = market(state);
  assert.equal((await PL.addMarketplace(b, "u1", "acme/tools", { fetchFn })).ok, true);
  state.plugins.push({ name: "lint", source: "./plugins/lint" }); // listed after the marketplace was read
  const r = await PL.installFromMarketplace(b, "u1", "lint", "acme-tools", { fetchFn, accepted: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.plugin.description, "From plugin.json: lint.", "no entry description: plugin.json's");
  const d = await PL.installFromMarketplace(b, "u1", "deploy", "acme-tools", { fetchFn, accepted: true });
  assert.equal(d.plugin.description, "Deploys from the marketplace.", "the entry's first");
  const nf = await PL.installFromMarketplace(b, "u1", "nope", "acme-tools", { fetchFn, accepted: true });
  assert.match(nf.error, /has no plugin called "nope"/);
  // Discover: an installed plugin with no entry description shows its plugin.json's.
  const res = await PL.handlePluginRoutes(new Request("https://x/api/coder/plugins"), b, "u1", ["plugins"], { fetchFn });
  const mk = (await res.json()).marketplaces[0];
  assert.equal(mk.plugins.find((p) => p.name === "lint").description, "From plugin.json: lint.");
});

test("PC2 installing one already installed downloads nothing and says to use Update (a newer listed version is named); no trust needed to say so", async () => {
  const b = bucket(), state = { plugins: [{ name: "deploy", description: "D.", version: "1.0.0", source: "./plugins/deploy" }] };
  let fetches = 0; const f0 = market(state); const fetchFn = async (u) => { fetches++; return f0(u); };
  await PL.addMarketplace(b, "u1", "acme/tools", { fetchFn });
  assert.equal((await PL.installFromMarketplace(b, "u1", "deploy", "acme-tools", { fetchFn, accepted: true })).ok, true);
  const before = fetches;
  let r = await PL.installFromMarketplace(b, "u1", "deploy", "acme-tools", { fetchFn, accepted: false });
  assert.equal(r.already, true); assert.equal(fetches, before, "nothing downloaded");
  assert.match(r.note, /already installed \(version 1\.0\.0\)\. To get a newer version, use Update\./);
  state.plugins[0].version = "1.1.0"; await PL.refreshMarketplace(b, "u1", "acme-tools", { fetchFn });
  r = await PL.installFromMarketplace(b, "u1", "deploy", "acme-tools", { fetchFn, accepted: true });
  assert.match(r.note, /A newer version \(1\.1\.0\) exists: use Update to get it\./);
  const u = await PL.updatePlugin(b, "u1", "deploy@acme-tools", { fetchFn });
  assert.equal(u.ok, true); assert.equal(u.updated, true, "Update still installs the new version");
  const cat = await PL.installPlugin(b, "u1", "code-review"); const again = await PL.installPlugin(b, "u1", "code-review");
  assert.equal(cat.ok, true); assert.match(again.note, /already installed/);
});

test("PC3 a failed install leaves nothing installed or turned on", async () => {
  const b = bucket(), state = { plugins: [{ name: "deploy", source: "./plugins/deploy" }] };
  const good = market(state);
  await PL.addMarketplace(b, "u1", "acme/tools", { fetchFn: good });
  const bad = async (u) => (u.includes("codeload") ? new Response("", { status: 500 }) : good(u));
  const r = await PL.installFromMarketplace(b, "u1", "deploy", "acme-tools", { fetchFn: bad, accepted: true });
  assert.ok(r.error);
  assert.deepEqual(await PL.readPlugins(b, "u1"), []);
});

test("PC4 the Skills list names the skills of a plugin that failed to load; the tools say Add", async () => {
  const b = bucket();
  await PL.installPlugin(b, "u1", "code-review");
  const list = await PL.readPlugins(b, "u1");
  list[0].notLoaded = "its hooks file is not valid JSON";
  await b.put("coder/u1/plugins.json", JSON.stringify(list));
  const res = await PL.handlePluginRoutes(new Request("https://x/api/coder/owner-skills"), b, "u1", ["owner-skills"], {});
  const j = await res.json();
  assert.equal(j.failed.length, 1); assert.match(j.failed[0].reason, /not valid JSON/); assert.ok(j.failed[0].skills.some((n) => n.startsWith("code-review:")));
  assert.match(TOOLS, /\(Add, Not now; a marketplace plugin shows its trust warning first\)/);
  assert.match(PUBLIC, /\/\^\\\/plugins\?\(\?:\\s\|\$\)\/i\.test\(text\)/, "/plugin in a cloud chat");
  assert.match(PUBLIC, /sandbox\|plugin\|plugins\|mcp\|/, "/plugin in a local chat");
  assert.ok(!/Claude|Anthropic/.test(UI.match(/CARD_WARN = '[^']*'/)[0]));
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOTS = process.env.PLUGINS_SHOTS || "";
test("PC5 page: Add then Manage; the card's words and warning; a marketplace plugin's trust view sends accepted; a failure says Couldn't install with See details; /plugin install", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", PUB = new URL("../public/", import.meta.url).pathname;
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {}, init: async () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const posts = [];
  const proj = { id: "a", title: "Chat a", repo: "ana/a", base: "main", branch: "coder/a", status: "idle", mode: "default", turn: 1, at: Date.now() };
  const card = { type: "plugins_suggest", id: "t1", reason: "These help with reviews and release notes.", plugins: [
    { name: "change-check", description: "A careful review of the chat's changes before they are pushed.", skills: ["review-changes"], commands: [], connectors: [] },
    { name: "release-notes@acme-tools", description: "Write release notes from merged PRs.", skills: [], commands: [], connectors: [] },
    { name: "broken", description: "A plugin whose install fails.", skills: [], commands: [], connectors: [] }] };
  const events = [{ type: "user", text: "help me review", at: Date.now() }, card, { type: "text", text: "I suggested two plugins.", at: Date.now() }];
  const installed = [];
  const markets = [{ name: "acme-tools", owner: "Acme", tier: "third-party", autoUpdate: false, source: { kind: "github", repo: "acme/tools", ref: "" }, plugins: [{ name: "release-notes", description: "Write release notes from merged PRs.", version: "1.0.0", installed: false }] }];
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        let body = {}, status = 200;
        if (u.pathname === "/api/coder/plugins" && m === "POST") {
          const b = JSON.parse(route.request().postData() || "{}"); posts.push(b);
          if (b.name === "broken") { status = 400; body = { error: "No plugin called \"broken\" is in the catalog." }; }
          else { const id = b.marketplace ? b.name + "@" + b.marketplace : b.name; installed.push({ id, name: b.name.split("@")[0], installed: true, enabled: true, description: "x", skills: [], commands: [], connectors: [], ...(b.marketplace ? { marketplace: b.marketplace } : {}) }); if (b.marketplace) markets[0].plugins[0].installed = true; body = { ok: true, added: [] }; }
        }
        else if (u.pathname.startsWith("/api/coder/plugins/from-github")) {
          const it = { id: "release-notes@acme-tools", name: "release-notes", title: "release-notes", by: "Acme", description: "Write release notes from merged PRs." };
          if (/\/install$/.test(u.pathname)) { posts.push(JSON.parse(route.request().postData() || "{}")); markets[0].plugins[0].installed = true; installed.push({ ...it, installed: true, enabled: true, marketplace: "acme-tools", skills: [], commands: [], connectors: [] }); body = { ok: true, id: it.id }; }
          else if (/\/inside$/.test(u.pathname)) body = { ok: true, plugin: { ...it, runs: true, inside: [{ kind: "command", name: "/notes", description: "Notes", text: "Do it" }] } };
          else if (/\/check$/.test(u.pathname)) body = { newer: [] };
          else body = { installed: installed.filter((x) => x.marketplace).map(() => ({ ...it, enabled: true })), list: [] };
        }
        else if (u.pathname.startsWith("/api/coder/coder-skills")) body = { ok: true, skills: [], market: [] };
        else if (u.pathname === "/api/coder/plugins") body = { ok: true, trustWarning: MK.TRUST_WARNING, installed, catalog: [], marketplaces: markets };
        else if (u.pathname === "/api/coder/owner-skills") body = { ok: true, saved: [{ name: "review", description: "My saved review." }], plugin: [], catalog: [], failed: [{ plugin: "lint@acme-tools", reason: "its hooks file is not valid JSON", skills: ["lint:check"] }] };
        else if (u.pathname === "/api/coder/github") body = { connected: true, login: "ana" };
        else if (u.pathname === "/api/coder/projects") body = { projects: [proj] };
        else if (u.pathname === "/api/coder/projects/a" && m === "GET") body = { project: proj, events, queue: [] };
        else if (/\/state$/.test(u.pathname)) body = { running: false, events, next: events.length, project: proj };
        else if (u.pathname === "/api/coder/settings") body = { prefs: {} };
        return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/?p=a", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#cdIn", { timeout: 15000 });
    if (!(await page.$('[data-cpx-card="t1"]'))) { await page.evaluate(() => { const a = [...document.querySelectorAll("a, button, [data-id]")].find((x) => /Chat a/.test(x.textContent || "")); if (a) a.click(); }); }
    await page.waitForSelector('[data-cpx-card="t1"]', { timeout: 10000 });
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    const cardText = await page.textContent('[data-cpx-card="t1"]');
    assert.match(cardText, /Once added, it is on for your account, in every chat, until you turn it off\./);
    assert.match(cardText, /can run programs on your computer and open your files\. Add only ones you trust\./);
    // (One of ours is a skill everybody has since 2026-12-27: the card says Added, plugins-limits-1222.)
    assert.equal(await page.textContent('[data-cpx="install"][data-cpx-name="change-check"]'), "Add");
    if (SHOTS) await page.locator('[data-cpx-card="t1"]').screenshot({ path: path.join(SHOTS, "plugins-card-1209-card.png") });
    // Add a catalog plugin → Manage, which for a plugin from before, without a marketplace, is Skills.
    await page.click('[data-cpx="install"][data-cpx-name="change-check"]');
    await page.waitForSelector('[data-cpx="manage"][data-cpx-name="change-check"]');
    assert.deepEqual(posts[0], { name: "change-check" });
    // A failed install.
    await page.click('[data-cpx="install"][data-cpx-name="broken"]');
    await page.waitForSelector('[data-cpx="details"][data-cpx-name="broken"]');
    assert.match(await page.textContent('[data-cpx-card="t1"] .cpx-note'), /Couldn’t install: broken \(No plugin called "broken" is in the catalog\)/);
    if (SHOTS) await page.locator('[data-cpx-card="t1"]').screenshot({ path: path.join(SHOTS, "plugins-card-1209-after.png") });
    await page.click('[data-cpx="manage"][data-cpx-name="change-check"]');
    await page.waitForSelector('[data-mks-top="skills"][aria-selected="true"]');
    await page.click(".cd-page-back"); await page.waitForSelector(".cd-page", { state: "detached" });
    // A GitHub plugin's Add opens its page in From GitHub.
    await page.click('[data-cpx="install"][data-cpx-name="release-notes@acme-tools"]');
    await page.waitForSelector(".fg-in");
    assert.equal(await page.textContent(".fg-warn"), "This plugin can run code on your computer. Go Farther doesn’t check it.");
    assert.equal(posts.length, 2, "nothing before Install is pressed");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "plugins-card-1209-trust.png") });
    await page.click('[data-fg="install"]');
    await page.waitForSelector('[data-fg="remove"]');
    assert.deepEqual(posts.at(-1), { id: "release-notes@acme-tools" });
    await page.click(".cd-page-back"); await page.click(".cd-page-back");
    await page.waitForSelector('[data-cpx="manage"][data-cpx-name="release-notes@acme-tools"]');
    // /plugin install name@marketplace of one already installed: its page, with Remove and no Install.
    await page.evaluate(() => window.CoderPluginsUI.command("install release-notes@acme-tools", () => {}));
    await page.waitForSelector('[data-fg="remove"]'); assert.equal(await page.locator('[data-fg="install"]').count(), 0);
    const said = await page.evaluate(async () => { let t = ""; await window.CoderPluginsUI.command("frob", (x) => { t = x; }); return t; });
    assert.match(said, /\/plugin install with a GitHub link or a name from Discover/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
