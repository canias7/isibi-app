// A SAVED ENVIRONMENT'S DESCRIPTION AND NETWORK ACCESS (the owner, 2026-12-14). Full / Limited (its sites) / None, kept by the
// desktop app (desktop/envs.js), sent to the runner (desktop/local.js), enforced there (container/coder-envnet.mjs): the
// sandbox on with exactly the sites, strict, no way outside; web_fetch only to the sites; web_search off; /sandbox can't turn
// it off; on Windows commands are not fenced and the chat is told so once. The form, the menu and the chat card in Chromium.
//
//   ENVNET_SHOTS=<folder> node --test test/envnet-1214.test.mjs   saves the 2x screenshots, light and dark
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import * as N from "../container/coder-envnet.mjs";
import * as SBX from "../container/coder-local-sandbox.mjs";
import * as RUN from "../container/coder-local.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const { makeEnvs, siteProblem, cleanNetwork } = require("../desktop/envs.js");
const { makeFolders } = require("../desktop/folders.js");
const { makeLocal } = require("../desktop/local.js");
const A = await import("../container/coder-agent.mjs");

const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "envnet-" + n + "-")));
function box(n = 2) {
  const d = tmp("d"), home = tmp("home");
  const dirs = Array.from({ length: n }, (_, i) => { const p = join(home, "p" + i); mkdirSync(p); return p; });
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  for (const p of dirs) { folders.add(p); folders.trust(p); }
  return { d, home, dirs, folders };
}

test("N1 envs.js: description and network saved and listed; an environment saved before loads as Full; an edit without them keeps them", () => {
  const { d, dirs, folders } = box();
  const file = join(d, "local-envs.json");
  // Saved before 2026-12-14: no description, no network.
  writeFileSync(file, JSON.stringify({ seeded: true, envs: [{ id: "env-aaaaaaaaaaaa", name: "Old", folders: [dirs[0]], vars: "", worktree: false, auto: false }], uses: [], chats: {}, settings: {} }));
  const envs = makeEnvs({ file, folders });
  const old = envs.get("env-aaaaaaaaaaaa");
  assert.equal(old.description, "");
  assert.deepEqual(old.network, { mode: "full", sites: [] }, "old environments are Full: nothing changes for them");
  assert.deepEqual(envs.raw("env-aaaaaaaaaaaa").network, { mode: "full", sites: [] });
  const e = envs.save({ name: "Shop", folders: [dirs[0]], vars: "", description: "  The payments API\nand its   database ", network: { mode: "limited", sites: "API.stripe.com\n\n github.com \n*.npmjs.org\ngithub.com" } });
  assert.equal(e.description, "The payments API and its database", "one line");
  assert.deepEqual(e.network, { mode: "limited", sites: ["api.stripe.com", "github.com", "*.npmjs.org"] });
  assert.deepEqual(envs.raw(e.id).network, e.network);
  // An edit from an older page (no description, no network): both kept.
  const e2 = envs.save({ id: e.id, name: "Shop 2", folders: [dirs[0]] });
  assert.equal(e2.description, "The payments API and its database");
  assert.deepEqual(e2.network, e.network);
  // None keeps no sites; Full again.
  assert.deepEqual(envs.save({ id: e.id, name: "Shop", folders: [dirs[0]], network: { mode: "none", sites: ["x.com"] } }).network, { mode: "none", sites: [] });
  assert.deepEqual(envs.save({ id: e.id, name: "Shop", folders: [dirs[0]], network: { mode: "full" } }).network, { mode: "full", sites: [] });
  assert.ok(envs.save({ name: "Long", folders: [dirs[1]], description: "x".repeat(500) }).description.length === 200);
  // Kept in the file as given, on this computer.
  const stored = JSON.parse(readFileSync(file, "utf8")).envs.find((x) => x.id === e.id);
  assert.deepEqual(stored.network, { mode: "full", sites: [] });
});

test("N2 the sites: host names or *.domain only; no scheme, no path; the save is refused with the reason", () => {
  for (const ok of ["github.com", "api.stripe.com", "*.example.com", "localhost", "registry.npmjs.org", "a-b.c-d.io"]) assert.equal(siteProblem(ok), "", ok);
  assert.match(siteProblem("https://github.com"), /leave out https:\/\//);
  assert.match(siteProblem("github.com/anthropics"), /leave out the path/);
  for (const bad of ["*.com", "bad_host", "a..b", "*.*.x.com", "-x.com", "x.com:443", "exa mple.com"]) assert.match(siteProblem(bad), /is not a site/, bad);
  // The page's and the runner's copies say the same.
  for (const x of ["https://x.com", "x.com/a", "*.com", "github.com", "localhost"]) assert.equal(N.siteProblem(x), siteProblem(x), x);
  const { d, dirs, folders } = box(1);
  const envs = makeEnvs({ file: join(d, "e.json"), folders });
  assert.throws(() => envs.save({ name: "x", folders: [dirs[0]], network: { mode: "limited", sites: "github.com\nhttps://evil.com" } }), /leave out https:\/\//);
  assert.throws(() => envs.save({ name: "x", folders: [dirs[0]], network: { mode: "limited", sites: "" } }), /at least one site, or choose None/);
  assert.equal(envs.list().length, 0, "nothing saved");
  assert.deepEqual(cleanNetwork({ mode: "weird" }), { mode: "full", sites: [] });
});

function fakeSpawn(seen, { net = "auto" } = {}) {
  return (exe, args, opts) => {
    const c = new EventEmitter();
    c.pid = 0; c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
    c.send = (m) => { seen.push({ m, cwd: opts.cwd }); if (m.type === "init") setImmediate(() => c.emit("message", { type: "ready", folder: m.folder, shell: "bash", ...(net === "auto" ? { net: m.network ? m.network.mode : "full" } : net === "old" ? {} : { net }) })); };
    c.kill = () => { c.killed = true; };
    return c;
  };
}

test("N3 local.js: a chat from a Limited or None environment sends its network to the runner; a runner that can't limit it is ended with the reason", async () => {
  const { d, dirs, folders } = box(2);
  const envs = makeEnvs({ file: join(d, "local-envs.json"), folders });
  const lim = envs.save({ name: "Shop", folders: [dirs[0]], network: { mode: "limited", sites: "api.stripe.com\n*.npmjs.org" } });
  const none = envs.save({ name: "Offline", folders: [dirs[1]], network: { mode: "none" } });
  const full = envs.save({ name: "Open", folders: [dirs[1]] });
  const seen = [];
  const mk = (sp) => makeLocal({ server: "https://gofarther.dev", script: "/x.mjs", folders, envs, installFile: join(d, "i.json"), spawn: sp, platform: "linux", fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
  const local = mk(fakeSpawn(seen));
  await local.signin({ token: "t" });
  await local.start({ chat: "loc-net1", folder: "", env: lim.id });
  assert.deepEqual(seen.filter((x) => x.m.type === "init").pop().m.network, { mode: "limited", sites: ["api.stripe.com", "*.npmjs.org"], name: "Shop" });
  await local.start({ chat: "loc-net2", folder: "", env: none.id });
  assert.deepEqual(seen.filter((x) => x.m.type === "init").pop().m.network, { mode: "none", sites: [], name: "Offline" });
  await local.start({ chat: "loc-net3", folder: "", env: full.id });
  assert.equal("network" in seen.filter((x) => x.m.type === "init").pop().m, false, "Full: as before");
  await local.start({ chat: "loc-net4", folder: dirs[0] });
  assert.equal("network" in seen.filter((x) => x.m.type === "init").pop().m, false, "This computer: as before");
  // An older runner (its ready says nothing of the network): never runs a Limited chat.
  const oldLocal = mk(fakeSpawn([], { net: "old" }));
  await oldLocal.signin({ token: "t" });
  await assert.rejects(oldLocal.start({ chat: "loc-net5", folder: "", env: lim.id }), /can't limit network access/);
  // …but a Full one, as before.
  assert.equal((await oldLocal.start({ chat: "loc-net6", folder: "", env: full.id })).ok, true);
});

test("N4 the runner's rules: None refuses fetch and search; Limited asks for an unlisted site (unless an allow rule names it) and before any search; Full asks nothing", () => {
  const lim = N.cleanEnvNet({ mode: "limited", sites: ["docs.example.com", "*.npmjs.org", "https://bad.com"], name: "Shop" });
  assert.deepEqual(lim.sites, ["docs.example.com", "*.npmjs.org"], "a bad site never gets in");
  assert.equal(N.webRefusal("web_fetch", { url: "https://evil.example.org/x" }, lim), "", "Limited never refuses outright: it asks");
  assert.equal(N.webRefusal("web_search", { query: "x" }, lim), "");
  assert.equal(N.fetchAsk({ url: "https://docs.example.com/a" }, null, lim), null);
  assert.equal(N.fetchAsk({ url: "https://registry.npmjs.org/x" }, null, lim), null);
  assert.equal(N.fetchAsk({ url: "https://npmjs.org/" }, null, lim).host, "npmjs.org", "*.npmjs.org covers subdomains only, as the sandbox");
  const q = N.fetchAsk({ url: "https://evil.example.org/x" }, { allow: ["WebFetch"] }, lim);
  assert.equal(q.why, "This chat's environment, Shop, sets Network access to Limited, and evil.example.org is not one of its sites. Coder wants to fetch content from evil.example.org");
  assert.deepEqual(q.suggest, ["WebFetch(domain:evil.example.org)"], "its \"always\" saves a rule for that site");
  assert.equal(N.fetchAsk({ url: "https://evil.example.org/x" }, { allow: ["WebFetch(domain:evil.example.org)"] }, lim), null, "allowed always before: no question");
  assert.equal(N.fetchAsk({ url: "https://a.evil.example.org/x" }, { allow: ["WebFetch(domain:*.example.org)"] }, lim), null);
  assert.match(N.searchAsk(lim), /a web search can reach any site, so Coder asks first/);
  const none = N.cleanEnvNet({ mode: "none", sites: ["x.com"] });
  assert.deepEqual(none.sites, []);
  assert.match(N.webRefusal("web_fetch", { url: "https://docs.example.com" }, none), /None, so web pages can't be fetched/);
  assert.match(N.webRefusal("web_search", { query: "x" }, none), /None, so web search is turned off/);
  assert.equal(N.fetchAsk({ url: "https://x.com" }, null, none), null);
  assert.equal(N.searchAsk(none), "");
  assert.equal(N.cleanEnvNet({ mode: "full", sites: ["x.com"] }), null);
  assert.equal(N.cleanEnvNet(null), null);
  assert.equal(N.webRefusal("web_fetch", { url: "https://evil.com" }, null), "");
  assert.equal(N.fetchAsk({ url: "https://evil.com" }, null, null), null);
  assert.equal(N.searchAsk(null), "");
  // The sandbox settings: on, exactly the sites; another site asks (Limited) unless the person's own settings are strict;
  // none for None; nothing outside; failing to start stops commands except on Windows.
  const base = SBX.fullConfig({ enabled: false, allowedDomains: ["mine.com"], excludedCommands: ["docker *"], allowUnsandboxed: true });
  const c = N.withEnvNet(base, lim, "linux");
  assert.equal(c.enabled, true);
  assert.deepEqual(c.allowedDomains, ["docs.example.com", "*.npmjs.org"], "exactly the environment's sites; the folder's own don't add");
  assert.equal(c.strictAllowlist, false, "Limited: another site gets the Allow this site? card");
  assert.equal(N.withEnvNet({ ...base, strictAllowlist: true }, lim, "linux").strictAllowlist, true, "the person's own strictAllowlist still refuses");
  assert.equal(N.withEnvNet(base, none, "linux").strictAllowlist, true, "None: no question");
  assert.equal(c.allowUnsandboxed, false);
  assert.deepEqual(c.excludedCommands, []);
  assert.equal(c.failIfUnavailable, true);
  assert.equal(N.withEnvNet(base, lim, "win32").failIfUnavailable, false, "Windows: commands run, not fenced, and the chat is told");
  assert.deepEqual(N.withEnvNet(base, none, "darwin").allowedDomains, []);
  assert.equal(N.withEnvNet(base, null, "linux"), base, "Full: the person's own settings, unchanged");
  assert.match(N.envNetNote(lim), /commands and web_fetch reach these sites without asking: docs\.example\.com, \*\.npmjs\.org\. Any other site, and every web_search, asks the user first/);
  assert.match(N.envNetNote(lim, { fenced: false }), /commands are not fenced/);
  assert.equal(N.notFencedNote(lim), "This chat's environment, Shop, sets Network access to Limited, but commands can't be fenced on this computer: only Coder's web tools are limited here; commands are not.");
});

test("N5 the sandbox engine in a Limited chat: on with the sites whatever the folder's settings say; another site is asked about; no retry outside", async () => {
  const { home, dirs } = box(1);
  const folder = dirs[0];
  mkdirSync(join(folder, ".coder"));
  writeFileSync(join(folder, ".coder", "settings.local.json"), JSON.stringify({ sandbox: { enabled: false, allowUnsandboxedCommands: true, excludedCommands: ["curl *"], network: { allowedDomains: ["mine.com"] } } }));
  let net = N.cleanEnvNet({ mode: "limited", sites: ["api.example.com"] });
  const b = SBX.makeLocalSandbox({ folder, home, platform: "linux", env: { PATH: process.env.PATH }, net: () => net });
  try {
    const st = b.status();
    assert.equal(st.enabled, true, "on although the folder's own settings say off");
    assert.deepEqual(st.cfg.allowedDomains, ["api.example.com"]);
    assert.equal(st.cfg.strictAllowlist, false);
    assert.deepEqual(st.cfg.envNet, { mode: "limited", sites: ["api.example.com"], name: "" });
    assert.equal(SBX.hostAllowed("api.example.com", 443, st.cfg), true);
    assert.equal(SBX.hostAllowed("mine.com", 443, st.cfg), false, "the folder's own allowed sites don't count");
    // The proxy: a listed site passes, another is asked about (Allow: passes; Deny or no one to ask: refused).
    const asked = [];
    const proxyCfg = st.cfg;
    const px = SBX.startProxy(() => proxyCfg, { dir: tmp("px"), ask: async (q) => { asked.push(q.host); return q.host === "ok.example.org" ? "allow" : "deny"; }, lookupFn: async () => [{ address: "93.184.216.34", family: 4 }] });
    await px.ready;
    const ask = (host) => new Promise((ok) => { const s = require("node:net").connect(px.socket); s.on("error", () => ok("error")); s.on("data", (d) => { ok(String(d).split("\r\n")[0]); s.destroy(); }); s.write("CONNECT " + host + ":443 HTTP/1.1\r\nHost: " + host + ":443\r\n\r\n"); });
    assert.match(await ask("other.example.net"), / 403 /, "not on the list and the person said no");
    assert.deepEqual(asked, ["other.example.net"], "asked, not silently refused");
    px.close();
    const out = await b.wrap("curl https://other.com", { outside: true });
    assert.match(String(out.refused || ""), /environment limits network access/, "an approved retry outside can't escape it");
    const ex = await b.wrap("curl https://x.com");
    assert.notEqual(ex.why, "excluded", "the folder's excludedCommands don't take a command out");
    // None: no site, nothing asked; Full: the folder's own settings again.
    net = N.cleanEnvNet({ mode: "none" });
    assert.deepEqual(b.status().cfg.allowedDomains, []);
    assert.equal(b.status().cfg.strictAllowlist, true);
    net = null;
    assert.equal(b.status().enabled, false);
  } finally { b.close(); }
});

test("N6 /sandbox in such a chat: turning it off, letting commands outside or changing its sites is refused with the reason; the panel says why", async () => {
  const net = N.cleanEnvNet({ mode: "limited", sites: ["api.example.com"], name: "Shop" });
  const saved = [];
  const config = { saveSandboxChoice: async (o) => { saved.push(o.choice); return { ok: true }; } };
  const fake = { status: () => ({ enabled: true, kind: "bwrap", why: "", cfg: N.withEnvNet(SBX.fullConfig({}), net, "linux") }) };
  for (const body of [{ enabled: false }, { allowUnsandboxed: true }, { allowedDomains: ["x.com"] }]) {
    const r = await RUN.sandboxCall({ box: fake, folder: "/w", home: "/h", platform: "linux", config, net }, "POST", "/sandbox", body);
    assert.equal(r.body.ok, false, JSON.stringify(body));
    assert.equal(r.body.said, "This chat's environment, Shop, sets Network access to Limited, so the sandbox stays on in this chat and its sites come from the environment. To change that, edit the environment and start a new chat.");
  }
  assert.deepEqual(saved, [], "nothing written");
  // Tightening is still saved (Run without asking, Strict).
  assert.equal((await RUN.sandboxCall({ box: fake, folder: "/w", home: "/h", platform: "linux", config, net }, "POST", "/sandbox", { autoAllow: true })).body.ok, true);
  const g = await RUN.sandboxCall({ box: fake, folder: "/w", home: "/h", platform: "linux", config, net }, "GET", "/sandbox");
  assert.equal(g.body.envNet.mode, "limited");
  assert.match(g.body.envNet.said, /stays on in this chat/);
  // Full: as before.
  assert.equal((await RUN.sandboxCall({ box: fake, folder: "/w", home: "/h", platform: "linux", config }, "POST", "/sandbox", { enabled: false })).body.ok, true);
});

// ── Coder's loop with a scripted Grok (no model call) ─────────────────────────────────────────────────────────────────────
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
async function loop(steps, { rules = null, mode = "default", answer = () => ({ choice: "yes" }), nobody = false } = {}) {
  const events = [], seen = [], fetched = [], searches = [], cards = [];
  let n = 0;
  const r = await A.runCoder({
    send: async (req) => { if (req.webSearch) { searches.push(req); return say("nothing"); } if (Array.isArray(req.messages) && req.messages[0] && req.messages[0].content === A.PAGE_READER) return say("read"); seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => { const tm = /coder-tools\.mjs (\S+)$/.exec(String(x.command)); if (tm) { const q = JSON.parse(Buffer.from(tm[1], "base64").toString("utf8")); fetched.push(q.args && q.args.url); return { code: 0, output: "" }; } return { code: 0, output: "ok\n" }; },
    emit: (e) => { events.push(e); if (e && e.type === "ask") cards.push(e); },
    here: () => "/work/shop", root: "/work/shop", chatId: "envnet-" + Math.random().toString(36).slice(2, 8), where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ...(nobody ? {} : { ask: async (pid) => answer(pid) }),
  }, { text: "go", mode, messages: [], ...(rules ? { rules } : {}) });
  const told = (id) => (r.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "";
  const card = (id) => events.find((e) => e && e.type === "ask" && (e.id === id || (e.card && e.card.id === id))) || null;
  return { r, events, seen, fetched, searches, cards, told, card };
}
const FETCH2 = [say("", [call("web_fetch", { url: "https://evil.example.org/x", prompt: "p" }, "f1"), call("web_fetch", { url: "https://docs.example.com/a", prompt: "p" }, "f2")]), say("done")];
const SEARCH1 = [say("", [call("web_search", { query: "latest node" }, "s1")]), say("done")];
const ALWAYS = { allow: ["WebFetch", "WebSearch"] };
const withNet = async (n, fn) => { N.setEnvNet(n); try { return await fn(); } finally { N.setEnvNet(null); } };
const LIM = { mode: "limited", sites: ["docs.example.com"], name: "Shop" };

test("N7 Limited + WebFetch Always allow: a listed site runs with no question; an unlisted one asks (Yes fetches it, No doesn't); the system prompt says so", async () => {
  await withNet(LIM, async () => {
    const asked = [];
    const t = await loop(FETCH2, { rules: ALWAYS, answer: (pid) => { asked.push(pid); return { choice: "yes" }; } });
    assert.equal(asked.length, 1, "one question, for the unlisted site only");
    assert.deepEqual(t.fetched.sort(), ["https://docs.example.com/a", "https://evil.example.org/x"]);
    assert.match(JSON.stringify(t.events.filter((e) => e && /evil\.example\.org is not one of its sites/.test(JSON.stringify(e)))), /Coder wants to fetch content from evil\.example\.org/, "the card says why it asks");
    assert.match(String(t.seen[0].messages[0].content), /Network access\. This chat's saved environment gives it a limited network/);
    const no = await loop(FETCH2, { rules: ALWAYS, answer: () => ({ choice: "no" }) });
    assert.equal(no.fetched.includes("https://evil.example.org/x"), false);
    // Auto mode too: an unlisted site asks (the checker is not asked instead).
    const auto = await loop(FETCH2, { mode: "auto", answer: () => ({ choice: "yes" }) });
    assert.ok(auto.fetched.includes("https://evil.example.org/x"));
    // "Always for this site" before: an allow rule for it, no question.
    const kept = [];
    const t2 = await loop(FETCH2, { rules: { allow: ["WebFetch", "WebFetch(domain:evil.example.org)"] }, answer: (pid) => { kept.push(pid); return { choice: "yes" }; } });
    assert.equal(kept.length, 0);
    assert.equal(t2.fetched.length, 2);
    // No one to answer (a scheduled or remote run): the unlisted site is refused, the listed one runs.
    const t3 = await loop(FETCH2, { rules: ALWAYS, nobody: true });
    assert.deepEqual(t3.fetched, ["https://docs.example.com/a"]);
    assert.match(t3.told("f1"), /haven't granted it yet/);
  });
});

test("N7b Limited + the WebFetch row's Ask: every site asks, listed too; Never: nothing is fetched and nothing asked", async () => {
  await withNet(LIM, async () => {
    const asked = [];
    const t = await loop(FETCH2, { rules: { ask: ["WebFetch"] }, answer: (pid) => { asked.push(pid); return { choice: "yes" }; } });
    assert.equal(asked.length, 2, "both sites asked about");
    const asked2 = [];
    const t2 = await loop(FETCH2, { rules: { deny: ["WebFetch"] }, answer: (pid) => { asked2.push(pid); return { choice: "yes" }; } });
    assert.deepEqual(t2.fetched, []);
    assert.equal(asked2.length, 0);
    assert.match(t2.told("f2"), /denied/);
    void t;
  });
});

test("N7c web search: Limited asks first every time (Yes searches, No doesn't), even with WebSearch allowed; None refuses with no question; Never still refuses", async () => {
  await withNet(LIM, async () => {
    const asked = [];
    const y = await loop(SEARCH1, { rules: ALWAYS, answer: (pid) => { asked.push(pid); return { choice: "yes" }; } });
    assert.equal(asked.length, 1);
    assert.equal(y.searches.length, 1);
    const n2 = await loop(SEARCH1, { rules: ALWAYS, answer: () => ({ choice: "no" }) });
    assert.equal(n2.searches.length, 0);
    const d = await loop(SEARCH1, { rules: { deny: ["WebSearch"] } });
    assert.equal(d.searches.length, 0);
  });
});

test("N8 None refuses every fetch and search with no question; Full (no environment network) is unchanged", async () => {
  await withNet({ mode: "none" }, async () => {
    const asked = [];
    const t = await loop([say("", [...FETCH2[0].message.tool_calls, ...SEARCH1[0].message.tool_calls]), say("done")], { rules: ALWAYS, answer: (pid) => { asked.push(pid); return { choice: "yes" }; } });
    assert.match(t.told("f1"), /None, so web pages can't be fetched/);
    assert.match(t.told("f2"), /None, so web pages can't be fetched/);
    assert.match(t.told("s1"), /web search is turned off/);
    assert.deepEqual(t.fetched, []);
    assert.equal(t.searches.length, 0);
    assert.equal(asked.length, 0);
  });
  const asked = [];
  const f = await loop([say("", [...FETCH2[0].message.tool_calls, ...SEARCH1[0].message.tool_calls]), say("done")], { rules: ALWAYS, answer: (pid) => { asked.push(pid); return { choice: "yes" }; } });
  assert.deepEqual(f.fetched.sort(), ["https://docs.example.com/a", "https://evil.example.org/x"]);
  assert.equal(f.searches.length, 1);
  assert.equal(asked.length, 0, "Full + Always allow: no question, as today");
  assert.doesNotMatch(String(f.seen[0].messages[0].content), /Network access\. This chat's saved environment/);
});

test("N9 the runner: init's network turns the sandbox on with the sites, says so in /sandbox, and the ready message carries the mode", async () => {
  const { home, dirs } = box(1);
  const r = await RUN.makeLocalRunner({ folder: dirs[0], network: { mode: "limited", sites: ["api.example.com"], name: "Shop" }, chat: "loc-n9", send: async () => say("ok"), home, login: {}, env: { PATH: "/usr/bin:/bin", SHELL: "/bin/bash" }, platform: "linux" });
  try {
    assert.equal(r.net, "limited");
    assert.deepEqual(N.envNet(), { mode: "limited", sites: ["api.example.com"], name: "Shop" });
    const st = r.sandbox.status();
    assert.equal(st.enabled, true);
    assert.deepEqual(st.cfg.allowedDomains, ["api.example.com"]);
    const g = await r.call("GET", "/sandbox");
    assert.equal(g.body.envNet.mode, "limited");
    const off = await r.call("POST", "/sandbox", { enabled: false });
    assert.match(off.body.said, /sandbox stays on in this chat/);
  } finally { r.close(); N.setEnvNet(null); }
  const r2 = await RUN.makeLocalRunner({ folder: dirs[0], chat: "loc-n9b", send: async () => say("ok"), home, login: {}, env: { PATH: "/usr/bin:/bin" }, platform: "linux" });
  try { assert.equal(r2.net, "full"); assert.equal(N.envNet(), null); assert.equal(r2.sandbox.status().enabled, false); } finally { r2.close(); }
  // The desktop app's main process and bridge carry the two fields; the runner's own entry reads init's network.
  const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8"), PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8"), LOCALRUN = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
  assert.match(MAIN, /envNet: true \}\)\)\);/);
  assert.match(PRELOAD, /description: o\.description\.slice/);
  assert.match(PRELOAD, /network: \{ mode: String\(o\.network\.mode/);
  assert.match(LOCALRUN, /network: m\.network && typeof m\.network === "object" \? m\.network : null/);
  assert.match(LOCALRUN, /net: runner\.net/);
});

test("N10 Windows: commands can't be fenced, so the chat is told once, in grey; Mac and Linux get no such note", () => {
  const S = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(S, /if \(LOCAL && LOCAL\.platform === "win32" && envNet\(\) && !netSaid\) \{ netSaid = true; t\.events\.push\(\{ at: Date\.now\(\), type: "note", text: notFencedNote\(\) \}\); \}/);
  assert.match(S, /LOCAL\.platform === "win32" && !envNet\(\) && LOCAL_SANDBOX/, "not the general Windows sandbox note as well");
  const lim = N.cleanEnvNet({ mode: "limited", sites: ["a.com"] });
  // On Windows the engine reports it can't start and runs the command unfenced, never refusing or pretending.
  const st = N.withEnvNet(SBX.fullConfig({}), lim, "win32");
  assert.equal(st.enabled, true);
  assert.equal(st.failIfUnavailable, false);
  const k = SBX.sandboxKind({ platform: "win32", env: {} });
  assert.notEqual(k.kind, "bwrap");
});

// ── IN CHROMIUM, the desktop bridge stubbed ──────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.ENVNET_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/work/shop-api", WEB = "/Users/ana/work/web";
const BRIDGE = (platform) => `(() => { const F = [{ path: '${SHOP}', label: '~/work/shop-api', name: 'shop-api', trusted: true }, { path: '${WEB}', label: '~/work/web', name: 'web', trusted: true }];
  let E = [{ id: 'env-aaaaaaaaaaaa', name: 'Shop backend', description: 'The payments API and its Postgres database', folders: [{ path: '${SHOP}', label: '~/work/shop-api', trusted: true }], varNames: ['API_URL'], worktree: false, auto: false, network: { mode: 'limited', sites: ['api.stripe.com', 'github.com', 'registry.npmjs.org'] } },
    { id: 'env-bbbbbbbbbbbb', name: 'Web', description: '', folders: [{ path: '${WEB}', label: '~/work/web', trusted: true }], varNames: [], worktree: false, auto: false, network: { mode: 'full', sites: [] } }];
  window.__calls = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: '${platform}', home: '/Users/ana', envNet: true }), recent: async () => F.map((x) => ({ ...x })),
    envs: async () => JSON.parse(JSON.stringify(E)),
    envVars: async () => ({ vars: 'API_URL=http://localhost:3000', encrypted: true }),
    envSave: async (o) => { window.__calls.push(['envSave', JSON.stringify(o)]); const view = { id: o.id || 'env-cccccccccccc', name: o.name, description: o.description || '', folders: o.folders.map((p) => ({ path: p, label: p.replace('/Users/ana', '~'), trusted: true })), varNames: [], worktree: false, auto: false, network: o.network || { mode: 'full', sites: [] } }; E = o.id ? E.map((x) => (x.id === o.id ? view : x)) : [...E, view]; return view; },
    settings: async () => ({ worktreeLocation: '', branchPrefix: '' }), setSettings: async (o) => o,
    envDelete: async () => true, choose: async () => null, trust: async () => true, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async () => ({ status: 200, body: { ok: true } }) } }; })();`;

async function site(browser, { platform = "darwin", dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  await ctx.addInitScript(BRIDGE(platform));
  if (dark) await ctx.addInitScript("try { localStorage.setItem('gf_theme', 'dark'); } catch {}");
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const A2 = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [] }, "GET /api/coder/settings": { prefs: dark ? { theme: "dark" } : {} }, "GET /api/coder/connectors": { connectors: [] } };
      return j(A2[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click("#cdSideNew");
  await p.waitForSelector("#cdNlForm");
  await p.waitForSelector(".cd-local-conn:has-text('Connected')");
  return { ctx, p, errors };
}
const shot = async (p, name, sel = ".cd-env-box") => { if (!SHOTS) return; const el = await p.$(sel); if (el) await el.screenshot({ path: path.join(SHOTS, name + ".png") }); else await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };
const isDark = (p) => p.evaluate(() => { const c = getComputedStyle(document.body).backgroundColor; const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(c); return m ? (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3 < 100 : false; });

test("N11 the form: Description under Name, Network access Full | Limited | None with its sites box and help line; a bad site is named; the save sends both", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdNlEnv"); await p.click("#cdNlNewEnv");
    await p.waitForSelector("#cdEnvDlg");
    // The order: Name, Description, Folders, Network access, Environment variables.
    const labels = await p.$$eval("#cdEnvDlg .cd-envdlg-lbl", (l) => l.map((x) => x.textContent));
    assert.deepEqual(labels, ["Name", "Description", "Folders", "Network access", "Environment variables"]);
    assert.equal(/Instructions|Permissions|Connectors|· new/.test(await p.textContent("#cdEnvDlg")), false, "only the two additions");
    assert.deepEqual(await p.$$eval("[data-env-net]", (l) => l.map((x) => x.textContent + (x.getAttribute("aria-checked") === "true" ? "*" : ""))), ["Full*", "Limited", "None"], "Full by default");
    assert.equal(await p.$("#cdEnvSites"), null);
    assert.match(await p.textContent("#cdEnvNetHelp"), /can reach any site/);
    await p.fill("#cdEnvName", "Shop backend");
    await p.fill("#cdEnvDesc", "The payments API and its Postgres database");
    await shot(p, "01-new-full-light");
    await p.click("[data-env-net='limited']");
    await p.waitForSelector("#cdEnvSites");
    assert.match(await p.textContent("#cdEnvNetHelp"), /^One site per line\. Coder’s commands and web fetches reach these without asking; other sites ask first, and so does web search\. Add the package registries you need too, like registry\.npmjs\.org\. Connectors are not affected\.$/);
    assert.equal(await p.$("#cdEnvNetWin"), null, "a Mac: commands are fenced, no warning");
    await p.fill("#cdEnvSites", "api.stripe.com\nhttps://github.com\nregistry.npmjs.org");
    await p.click("#cdEnvSave");
    // No folder yet: that comes first.
    assert.match(await p.textContent("#cdEnvErr"), /Add a folder/);
    await p.evaluate(() => { window.gofartherDesktop.local.choose = async () => ({ path: '/Users/ana/work/shop-api', label: '~/work/shop-api', name: 'shop-api', trusted: true }); });
    await p.click("#cdEnvAddFolder");
    await p.waitForSelector(".cd-envdlg-folder");
    await p.click("#cdEnvSave");
    await p.waitForSelector("#cdEnvSiteErr");
    assert.equal(await p.textContent("#cdEnvSiteErr"), "“https://github.com”: leave out https://. Write only the site, like example.com.");
    assert.equal((await p.evaluate(() => window.__calls)).filter((c) => c[0] === "envSave").length, 0, "nothing saved");
    await p.fill("#cdEnvSites", "api.stripe.com\ngithub.com\nregistry.npmjs.org");
    await shot(p, "02-new-limited-light");
    await p.click("#cdEnvSave");
    await p.waitForSelector("#cdEnvDlg", { state: "detached" });
    const saved = JSON.parse((await p.evaluate(() => window.__calls)).find((c) => c[0] === "envSave")[1]);
    assert.equal(saved.description, "The payments API and its Postgres database");
    assert.deepEqual(saved.network, { mode: "limited", sites: ["api.stripe.com", "github.com", "registry.npmjs.org"] });
    // None: no box, its own help line.
    await p.click("#cdNlEnv"); await p.click("#cdNlNewEnv");
    await p.click("[data-env-net='none']");
    assert.equal(await p.$("#cdEnvSites"), null);
    assert.match(await p.textContent("#cdEnvNetHelp"), /can’t reach any site, and web search is off/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("N12 Edit environment shows its saved description and sites; the menu shows the description under the name; the chat card too", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdNlEnv");
    await p.waitForSelector("#cdNlEnvMenu");
    assert.equal(await p.textContent("[data-nl-env='env-aaaaaaaaaaaa'] .cd-env-desc"), "The payments API and its Postgres database");
    assert.match(await p.getAttribute("[data-nl-env='env-aaaaaaaaaaaa']", "data-tip"), /^The payments API and its Postgres database\n~\/work\/shop-api$/);
    assert.equal(await p.$("[data-nl-env='env-bbbbbbbbbbbb'] .cd-env-desc"), null, "no description: one line, as before");
    assert.deepEqual(await p.$$eval("#cdNlEnvMenu .cd-nl-item span", (l) => l.map((x) => x.textContent)), ["This computer", "Shop backend", "Web", "New environment"]);
    await p.hover("[data-nl-env='env-aaaaaaaaaaaa']");
    await shot(p, "05-menu-light", "#cdNlEnvMenu");
    await p.click("[data-nl-envgear='env-aaaaaaaaaaaa']");
    await p.waitForSelector("#cdEnvDlg");
    assert.equal(await p.inputValue("#cdEnvDesc"), "The payments API and its Postgres database");
    assert.equal(await p.getAttribute("[data-env-net='limited']", "aria-checked"), "true");
    assert.equal(await p.inputValue("#cdEnvSites"), "api.stripe.com\ngithub.com\nregistry.npmjs.org");
    await p.waitForSelector("#cdEnvVars:not([disabled])");
    await shot(p, "03-edit-limited-light");
    await p.click("[data-env-net='full']");
    await shot(p, "04-edit-full-light");
    await p.click("#cdEnvSave");
    await p.waitForSelector("#cdEnvDlg", { state: "detached" });
    const saved = JSON.parse((await p.evaluate(() => window.__calls)).find((c) => c[0] === "envSave")[1]);
    assert.deepEqual([saved.id, saved.network], ["env-aaaaaaaaaaaa", { mode: "full", sites: [] }]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  // The chat card (its HTML, as drawn for a chat started from the environment).
  const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(PAGE, /\(e\.description \? '<div class="cd-envc-desc">' \+ esc\(e\.description\) \+ '<\/div>' : ''\)/);
});

test("N13 on Windows the form says plainly that commands are not limited there", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { platform: "win32" });
    await p.click("#cdNlEnv"); await p.click("#cdNlNewEnv");
    await p.waitForSelector("#cdEnvDlg");
    assert.equal(await p.$("#cdEnvNetWin"), null, "Full: nothing to say");
    await p.click("[data-env-net='limited']");
    assert.equal(await p.textContent("#cdEnvNetWin"), "On this computer only Coder’s web tools are limited; commands are not.");
    await p.click("[data-env-net='none']");
    assert.ok(await p.$("#cdEnvNetWin"));
    await p.click("[data-env-net='limited']");
    await p.fill("#cdEnvName", "Shop backend");
    await p.fill("#cdEnvSites", "api.stripe.com");
    await shot(p, "06-new-limited-windows-light");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("N14 dark: the same dialogs and menu (screenshots only when ENVNET_SHOTS is set)", { skip: (!chromium && "playwright not installed") || (!SHOTS && "ENVNET_SHOTS not set") }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { dark: true });
    await p.click("#cdNlEnv");
    await p.hover("[data-nl-env='env-aaaaaaaaaaaa']");
    await shot(p, "15-menu-dark", "#cdNlEnvMenu");
    await p.click("#cdNlNewEnv");
    await p.waitForSelector("#cdEnvDlg");
    await p.fill("#cdEnvName", "Shop backend");
    await p.fill("#cdEnvDesc", "The payments API and its Postgres database");
    await shot(p, "11-new-full-dark");
    await p.click("[data-env-net='limited']");
    await p.fill("#cdEnvSites", "api.stripe.com\ngithub.com\nregistry.npmjs.org");
    await shot(p, "12-new-limited-dark");
    await p.click("#cdEnvCancel");
    await p.click("#cdNlEnv");
    await p.hover("[data-nl-env='env-aaaaaaaaaaaa']");
    await p.click("[data-nl-envgear='env-aaaaaaaaaaaa']");
    await p.waitForSelector("#cdEnvVars:not([disabled])");
    await shot(p, "13-edit-limited-dark");
    await p.click("[data-env-net='full']");
    await shot(p, "14-edit-full-dark");
    assert.equal(await isDark(p), true, "the dark theme is on");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
