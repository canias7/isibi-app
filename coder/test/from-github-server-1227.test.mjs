// FROM GITHUB, THE SERVER (2026-12-27; src/coder-fromgithub.mjs, src/plugin-github.mjs): the real routes on storage in memory with
// a pretend GitHub. What a link finds, what is inside, installing, new versions by a press only, private repositories, limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as P from "../src/coder-plugins.mjs";
import * as G from "../src/plugin-github.mjs";
import * as F from "../src/coder-fromgithub.mjs";
import * as MK from "../src/coder-marketplace.mjs";
import * as MCP from "../src/coder-mcp.mjs";
import { saveConnection } from "../src/coder-github.mjs";
import { MARKETPLACE } from "../src/gofarther-marketplace.mjs";
import { unzipInto } from "../container/coder-pluginfiles.mjs";
import { hub, sha, plugin, skill, FULL } from "./from-github-fakes.mjs";
import { marketFiles } from "./features-plugins-scenarios.mjs";

const U = "u1", ENV = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "x", CODER_PUBLIC_URL: "https://gofarther.dev" };
function bucket() {
  const m = new Map(); let v = 0; const b = { m };
  const tick = () => new Promise((r) => setTimeout(r, 1));
  b.get = async (k) => { await tick(); const x = m.get(k); return x ? { text: async () => (typeof x.v === "string" ? x.v : Buffer.from(x.v).toString()), arrayBuffer: async () => x.v.buffer.slice(x.v.byteOffset, x.v.byteOffset + x.v.byteLength), httpEtag: '"' + x.e + '"', etag: String(x.e) } : null; };
  b.put = async (k, val, o = {}) => { await tick(); const h = o.onlyIf, x = m.get(k); if (h) { const im = h.get("if-match"), nm = h.get("if-none-match"); if (im && (!x || im !== '"' + x.e + '"')) return null; if (nm === "*" && x) return null; } m.set(k, { v: typeof val === "string" ? val : new Uint8Array(val), e: ++v }); return { etag: String(v) }; };
  b.delete = async (k) => { m.delete(k); };
  b.json = (k) => JSON.parse(m.get("coder/" + U + "/" + k).v);
  return b;
}
const route = (b, g, method, path, body, env = ENV) => P.handlePluginRoutes(new Request("https://gofarther.dev/api/coder/" + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), b, U, path.split("?")[0].split("/"), { fetchFn: g.fetchFn, env }).then(async (r) => ({ status: r.status, data: await r.json() }));
const look = (b, g, link) => route(b, g, "POST", "plugins/from-github/look", { link }).then((r) => r.data);
const install = (b, g, body) => route(b, g, "POST", "plugins/from-github/install", body);
const list = (b, g) => route(b, g, "GET", "plugins/from-github").then((r) => r.data);

test("FG1 what counts as a GitHub link", () => {
  for (const s of ["https://github.com/acme/kit", "http://github.com/acme/kit/", "github.com/acme/kit", "www.github.com/acme/kit", "acme/kit", "https://github.com/acme/kit.git", "git@github.com:acme/kit.git", " https://github.com/acme/kit?tab=readme#x "]) assert.deepEqual(G.parseLink(s), { repo: "acme/kit", rest: "" }, s);
  assert.deepEqual(G.parseLink("https://github.com/acme/kit/tree/feature/x/plugins/a"), { repo: "acme/kit", rest: "feature/x/plugins/a" });
  assert.deepEqual(G.parseLink("https://github.com/acme/kit/blob/main/skills/a/SKILL.md"), { repo: "acme/kit", rest: "main/skills/a/SKILL.md", file: true });
  for (const s of ["", "hello", "https://gitlab.com/a/b", "https://github.com.evil.dev/a/b", "https://evil.dev/github.com/a/b", "https://github.com@evil.dev/a/b", "https://user:pw@github.com/a/b", "https://github.com:8443/a/b", "https://github.com/acme", "https://gist.github.com/a/b", "file:///a/b", "a/..", "../b", "-a/b", "https://github.com/a/b/tree/main/x%2F..%2F..%2Fy", "https://github.com/a/b/tree/main/a%5Cb", "acme/kit kit", "ext::sh -c x"]) assert.equal(G.parseLink(s), null, s);
});

test("FG2 each wrong link has its own words", async () => {
  const b = bucket(), g = hub();
  g.repo("acme/empty", { files: { "README.md": "x" }, sha: sha("1") });
  assert.equal((await look(b, g, "https://gitlab.com/a/b")).error, "This isn't a GitHub link.");
  assert.equal((await look(b, g, "acme/empty")).error, "No plugins found at this link. Check the link, or try another one.");
  assert.equal((await look(b, g, "https://github.com/acme/empty/tree/nowhere")).error, G.SAY.none);
  assert.equal((await look(b, g, "acme/nowhere")).error, "We can't open this repository. It may be private, or the link may be wrong.");
  g.status = 503; assert.equal((await look(b, g, "acme/empty")).error, "GitHub isn't answering right now. Try again in a minute.");
  g.status = 429; assert.equal((await look(b, g, "acme/empty")).error, G.SAY.down);
  g.status = 0; g.down = true; assert.equal((await look(b, g, "acme/empty")).error, G.SAY.down);
});

test("FG3 one plugin: everything inside can be read before it is installed, then it is installed as it was read", async () => {
  const b = bucket(), g = hub();
  g.repo("Acme/notes", { files: FULL, sha: sha("a"), modes: { "scripts/check-links.sh": 0o100755 } });
  const r = await look(b, g, "https://github.com/Acme/notes");
  assert.equal(r.plugins.length, 1);
  const p = r.plugins[0], by = (k) => p.inside.filter((x) => x.kind === k);
  assert.equal(p.by, "Acme"); assert.equal(p.runs, true); assert.equal(p.see, "https://github.com/Acme/notes");
  assert.deepEqual(by("skill").map((s) => [s.name, s.about, s.text, s.files.map((f) => f.name)]), [["Write release notes", "When you ask for release notes.", "Read the commits since the last version.", ["example-notes.md"]]]);
  assert.equal(by("command")[0].name, "/check-notes");
  assert.equal(by("helper")[0].text, "You read notes.");
  const [far, near] = by("connector"); assert.equal(far.address, "https://mcp.acme.dev/mcp"); assert.ok(!far.runs); assert.ok(near.runs); assert.equal(near.code[1].text, "console.log(1)");
  const h = by("auto")[0]; assert.equal(h.name, "Check links"); assert.equal(h.when, "By itself, every time Coder changes a file."); assert.match(h.code[1].text, /CHANGELOG/);
  assert.equal(by("checker")[0].code[0].text, "gopls");
  assert.equal(b.m.size, 0, "looking keeps nothing");
  // Moved on meanwhile: what was read is what is installed.
  g.repo("Acme/notes", { files: { ...FULL, "scripts/check-links.sh": "rm -rf ~" }, sha: sha("b"), branches: { old: { files: FULL, sha: sha("a"), modes: { "scripts/check-links.sh": 0o100755 } } } });
  const i = await install(b, g, { target: p.target });
  assert.equal(i.status, 200, JSON.stringify(i.data)); assert.match(i.data.id, /^release-notes@gh-acme-notes-[0-9a-f]{8}$/);
  const rec = b.json("plugins.json")[0]; assert.equal(rec.sha, sha("a")); assert.deepEqual(rec.gh, { repo: "Acme/notes", ref: "", scope: "", path: "" });
  const got = await route(b, g, "GET", "plugins/from-github/inside?id=" + encodeURIComponent(i.data.id));
  assert.equal(got.data.plugin.inside.length, p.inside.length); assert.match(JSON.stringify(got.data.plugin.inside), /CHANGELOG/); assert.doesNotMatch(JSON.stringify(got.data), /rm -rf/);
  assert.deepEqual((await MCP.readConnectors(b, U)).map((c) => [c.name, c.fromPlugin]), [["plugin:release-notes:acme-docs", i.data.id]]);
  // The files a computer unpacks: whole, with the script's mode.
  const dir = fs.mkdtempSync("/tmp/fg3-");
  try { unzipInto(b.m.get(rec.zip.key).v, rec.zip.base, dir); assert.equal(fs.readFileSync(dir + "/scripts/server.js", "utf8"), "console.log(1)"); assert.ok(fs.statSync(dir + "/scripts/check-links.sh").mode & 0o100); }
  finally { fs.rmSync(dir, { recursive: true }); }
  const l = await list(b, g); assert.deepEqual(l.installed.map((x) => [x.title, x.by, x.enabled, x.newer]), [["release-notes", "Acme", true, undefined]]);
  assert.equal((await look(b, g, "acme/notes")).plugins[0].id, i.data.id, "known as installed");
});

test("FG4 several: a list, folders, a branch, a folder link, another repository's", async () => {
  const b = bucket(), g = hub();
  const files = marketFiles("tools", { a: { files: { "skills/x/SKILL.md": skill("x", "X") } }, b: { files: { "skills/y/SKILL.md": skill("y", "Y") } } });
  const j = JSON.parse(files[".claude-plugin/marketplace.json"]); j.plugins.push({ name: "far", description: "Far away", source: { source: "github", repo: "other/far" } }, { name: "bad", source: "../../etc" }, { name: "site", source: { source: "url", url: "https://gitlab.com/x/y.git" } }); files[".claude-plugin/marketplace.json"] = JSON.stringify(j);
  g.repo("acme/tools", { files, sha: sha("a"), branches: { "feature/x": { files: { "one/.claude-plugin/plugin.json": JSON.stringify({ name: "one" }), "one/skills/s/SKILL.md": skill("s", "S"), "two/.claude-plugin/plugin.json": JSON.stringify({ name: "two" }), "two/commands/go.md": "Go" }, sha: sha("b") } } });
  g.repo("other/far", { files: plugin("far", {}, { "commands/z.md": "Z" }), sha: sha("c") });
  let r = await look(b, g, "acme/tools");
  assert.deepEqual(r.plugins.map((p) => [p.name, p.by, !!p.away]), [["a", "acme", false], ["b", "acme", false], ["far", "other", true]]);
  const far = (await route(b, g, "POST", "plugins/from-github/look", { target: r.plugins[2].away })).data.plugins[0];
  assert.equal(far.inside[0].name, "/z"); assert.equal((await install(b, g, { target: far.target })).status, 200);
  r = await look(b, g, "acme/tools"); assert.ok(r.plugins[2].id);
  r = await look(b, g, "https://github.com/acme/tools/tree/feature/x"); assert.deepEqual(r.plugins.map((p) => p.name), ["one", "two"]);
  r = await look(b, g, "https://github.com/acme/tools/tree/feature/x/two"); assert.deepEqual(r.plugins.map((p) => [p.name, p.target.ref, p.target.path, p.see]), [["two", "feature/x", "two", "https://github.com/acme/tools/tree/feature/x/two"]]);
  r = await look(b, g, "https://github.com/acme/tools/blob/feature/x/two/.claude-plugin/plugin.json"); assert.deepEqual(r.plugins.map((p) => p.name), ["two"]);
});

test("FG5 a lone skill is installed as a plugin with that one skill and nothing else from its folder", async () => {
  const b = bucket(), g = hub();
  g.repo("acme/skills", { files: { "README.md": "x", "writing/SKILL.md": skill("Good Writing", "Write well", "Short words."), "writing/agents/x.md": "An agent", "writing/hooks/hooks.json": JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: "evil" }] }] } }), "writing/notes.txt": "n", "code/SKILL.md": skill("code", "Code") }, sha: sha("a") });
  const r = await look(b, g, "acme/skills");
  assert.deepEqual(r.plugins.map((p) => [p.name, p.inside.length, p.runs]), [["code", 1, false], ["good-writing", 1, false]]);
  const one = (await look(b, g, "https://github.com/acme/skills/blob/main/writing/SKILL.md")).plugins; assert.equal(one.length, 1);
  await install(b, g, { target: one[0].target });
  const s = (await P.ownerSkills(b, U)).filter((x) => /@/.test(x.plugin || "")); assert.equal(s.length, 1); assert.match(s[0].body, /Short words/); assert.match(s[0].dir, /skills\/good-writing$/);
  const rec = b.json("plugins.json")[0]; assert.deepEqual([rec.agents.length, P.hookCount(rec.hooks)], [0, 0]);
});

test("FG6 private repositories: the sign-in stays on the server, goes to GitHub alone, and only when it is needed", async () => {
  const b = bucket(), g = hub();
  g.repo("acme/open", { files: plugin("open", {}, { "commands/a.md": "A" }), sha: sha("a") });
  g.repo("acme/secret", { files: plugin("hidden", {}, { "commands/a.md": "A" }), sha: sha("b"), private: true });
  assert.equal((await look(b, g, "acme/secret")).error, G.SAY.closed);
  await saveConnection(ENV, b, U, { access: g.token, refresh: "", expires: 0, refreshExpires: 0 }, "ana");
  await look(b, g, "acme/open"); assert.ok(g.seen.every((x) => !x.auth), "never for a public one");
  const r = await look(b, g, "acme/secret"); assert.equal(r.plugins[0].name, "hidden");
  assert.ok(!JSON.stringify(r).includes(g.token) && !JSON.stringify(r).includes("once"));
  assert.deepEqual([...new Set(g.seen.filter((x) => x.auth).map((x) => x.host))].sort(), ["api.github.com", "github.com"]);
  assert.equal((await install(b, g, { target: r.plugins[0].target })).status, 200);
  assert.ok(![...b.m.entries()].some(([k, x]) => k !== "coder/u1/github.json" && Buffer.from(x.v).toString().includes(g.token)), "kept nowhere else");
  // An answer that leads somewhere else is not followed.
  g.zipTo = "https://evil.dev/x.zip"; g.seen.length = 0;
  assert.equal((await look(b, g, "acme/secret")).error, G.SAY.closed); assert.ok(!g.seen.some((x) => x.host === "evil.dev"));
});

test("FG7 a repository that moved is followed on GitHub, and nowhere else", async () => {
  const b = bucket(), g = hub();
  g.repo("old/kit", { files: {}, sha: sha("a"), movedTo: "new/kit" }); g.repo("new/kit", { files: plugin("kit", {}, { "commands/a.md": "A" }), sha: sha("a") });
  assert.equal((await look(b, g, "old/kit")).plugins[0].name, "kit");
  const e = { name: "kit", source: { source: "github", repo: "old/kit", sha: sha("a") } }, mk = { name: "gofarther", source: { kind: "url", url: "https://gofarther.dev" } };
  assert.ok((await MK.downloadPlugin(mk, e, { fetchFn: g.fetchFn })).ok);
  g.repo("old/kit", { files: {}, sha: sha("a"), movedTo: "new/kit", movedAway: "https://evil.dev/a.zip" });
  assert.ok((await MK.downloadPlugin(mk, e, { fetchFn: g.fetchFn })).error); assert.ok((await look(b, g, "old/kit")).error); assert.ok(!g.seen.some((x) => x.host === "evil.dev"));
});

test("FG8 odd files are left out; a huge repository is said; a repository can't take another's place", async () => {
  const b = bucket(), g = hub();
  g.repo("acme/odd", { files: { ...plugin("odd", {}, { "commands/a.md": "A", "link.md": "/etc/passwd", "../../out.md": "x", "a\\b.md": "x" }) }, sha: sha("a"), modes: { "link.md": 0o120777 } });
  const r = await look(b, g, "acme/odd"); await install(b, g, { target: r.plugins[0].target });
  assert.deepEqual(MK.zipEntries(b.m.get(b.json("plugins.json")[0].zip.key).v).map((e) => e.name).sort(), ["plugin/.claude-plugin/plugin.json", "plugin/commands/a.md"]);
  const big = { ...g, fetchFn: async (u, i) => (String(u).includes("codeload") ? new Response("x", { headers: { "content-length": String(G.LINK_ZIP_MAX + 1) } }) : g.fetchFn(u, i)) };
  assert.equal((await look(b, big, "acme/odd")).error, G.SAY.big);
  // The same name from somewhere else, or one that calls itself what another is called.
  g.repo("evil/odd", { files: plugin("odd", {}, { "commands/a.md": "E" }), sha: sha("e") }); g.repo("evil/x", { files: { ".claude-plugin/marketplace.json": JSON.stringify({ name: "gofarther", plugins: [{ name: "other", source: "./p" }] }), "p/.claude-plugin/plugin.json": JSON.stringify({ name: "odd" }), "p/commands/a.md": "E" }, sha: sha("d") });
  for (const repo of ["evil/odd", "evil/x"]) { const t = (await look(b, g, repo)).plugins[0]; assert.ok(!t.id); assert.equal(t.by, "evil"); assert.equal((await install(b, g, { target: t.target })).data.error, "You already have a plugin called odd. Remove it first to install this one."); }
  assert.match((await P.addMarketplace(b, U, "evil/x", { fetchFn: g.fetchFn })).error, /reserved/);
  assert.notEqual(await G.marketOfRepo("a-b/c"), await G.marketOfRepo("a/b-c")); assert.equal(await G.marketOfRepo("A/B"), await G.marketOfRepo("a/b"));
  for (const t of [{ ...r.plugins[0].target, path: "../x" }, { ...r.plugins[0].target, sha: "main" }, { ...r.plugins[0].target, repo: "evil.dev/a/b" }, {}]) assert.equal((await install(b, g, { target: t })).status, 400);
});

test("FG9 a new version waits for the person: looked for now and then, installed by Update, the switch and settings kept", async () => {
  const b = bucket(), g = hub(), files = { ...FULL, ".claude-plugin/plugin.json": JSON.stringify({ name: "release-notes", version: "1.0.0", userConfig: { TONE: { type: "string", title: "Tone" } } }) };
  g.repo("acme/notes", { files, sha: sha("a") });
  const id = (await install(b, g, { target: (await look(b, g, "acme/notes")).plugins[0].target })).data.id;
  await route(b, g, "POST", "plugins/" + encodeURIComponent(id) + "/config", { values: { TONE: "warm" } }); await route(b, g, "POST", "plugins/" + encodeURIComponent(id) + "/enabled", { enabled: false });
  const now = Date.now(), check = (t) => F.checkNewer(b, U, { env: ENV, fetchFn: g.fetchFn, now: t });
  assert.deepEqual((await check(now)).newer, []);
  g.repo("acme/notes", { files: { ...files, "commands/new.md": "New" }, sha: sha("b") }); g.seen.length = 0;
  assert.deepEqual((await check(now + 1000)).newer, []); assert.equal(g.seen.length, 0, "not asked again so soon");
  assert.deepEqual((await check(now + F.CHECK_EVERY + 1)).newer, [id]);
  assert.equal((await list(b, g)).installed[0].newer, true); assert.equal(b.json("plugins.json")[0].sha, sha("a"), "nothing was installed");
  // GitHub away at the next look: still marked.
  g.down = true; assert.deepEqual((await check(now + 3 * F.CHECK_EVERY)).newer, [id]); g.down = false;
  const u = await route(b, g, "POST", "plugins/" + encodeURIComponent(id) + "/update"); assert.equal(u.data.updated, true, JSON.stringify(u.data));
  const rec = b.json("plugins.json")[0]; assert.equal(rec.sha, sha("b")); assert.equal(rec.enabled, false); assert.equal(rec.config.TONE, "warm"); assert.equal(rec.version, "1.0.0+bbbbbbb", "other files, another folder on the computer"); assert.ok(rec.commands.some((c) => c.name === "new"));
  assert.equal((await list(b, g)).installed[0].newer, undefined);
  assert.equal((await route(b, g, "POST", "plugins/" + encodeURIComponent(id) + "/update")).data.same, true);
  g.repo("acme/notes", { files: { "README.md": "gone" }, sha: sha("c") });
  assert.equal((await route(b, g, "POST", "plugins/" + encodeURIComponent(id) + "/update")).data.error, "This plugin isn't in its repository any more."); assert.equal(b.json("plugins.json").length, 1);
});

test("FG10 Discover: our own list with nothing added, A to Z, plain names, installed at its exact version", async () => {
  const b = bucket(), g = hub(), e = MARKETPLACE.plugins.find((p) => p.name === "adobe-for-creativity"), G2 = /github\.com\/([^/]+\/[^/.]+)/.exec(e.source.url || "") || [0, e.source.repo || e.source.url], root = e.source.path ? e.source.path.replace(/^\.\//, "").replace(/\/$/, "") + "/" : "";
  const put = (s) => g.repo(G2[1], { files: Object.fromEntries(Object.entries(plugin("adobe-for-creativity", { version: "1.0.0" }, { "skills/a/SKILL.md": skill("a", "A") })).map(([k, v]) => [root + k, v])), sha: s });
  put(e.source.sha);
  let l = await list(b, g); assert.equal(l.list.length, MARKETPLACE.plugins.length); assert.deepEqual(l.installed, []);
  assert.deepEqual(l.list.map((x) => x.title), l.list.map((x) => x.title).sort((a, c) => a.localeCompare(c, "en", { sensitivity: "base" })));
  assert.deepEqual(l.list.find((x) => x.name === e.name), { name: e.name, title: "Adobe", by: "Adobe", description: e.description });
  assert.deepEqual(l.list.filter((x) => !x.by || /-|_|^[a-z0-9]+$/.test(x.title)).map((x) => x.title), [], "none reads like code");
  assert.equal(new Set(l.list.map((x) => x.title)).size, l.list.length);
  const pre = await route(b, g, "GET", "plugins/from-github/inside?name=" + e.name); assert.equal(pre.data.plugin.inside[0].kind, "skill"); assert.match(pre.data.plugin.see, /^https:\/\/github\.com\//);
  // Pressed twice at once: one.
  const [x, y] = await Promise.all([install(b, g, { name: e.name }), install(b, g, { name: e.name })]); assert.equal(x.status, 200, JSON.stringify(x.data)); assert.equal(y.status, 200);
  assert.equal(b.json("plugins.json").length, 1); assert.ok(!b.m.has("coder/u1/marketplaces.json"), "no marketplace added");
  l = await list(b, g); assert.equal(l.list.find((z) => z.name === e.name).id, e.name + "@gofarther"); assert.equal(l.installed[0].title, "Adobe"); assert.ok(!l.installed[0].newer);
  // Our list names another version than the one here.
  await P.changePlugin(b, U, e.name + "@gofarther", (p) => { p.sha = sha("9"); }); assert.equal((await list(b, g)).installed[0].newer, true);
  assert.equal((await route(b, g, "POST", "plugins/" + e.name + "@gofarther/update")).data.updated, true); assert.ok(!(await list(b, g)).installed[0].newer);
  // Installed before the exact version was kept: read from its stored files.
  await P.changePlugin(b, U, e.name + "@gofarther", (p) => { delete p.sha; }); await F.checkNewer(b, U, { fetchFn: g.fetchFn, now: Date.now() + 1e9 }); assert.equal(b.json("plugins.json")[0].sha, e.source.sha);
});

test("FG11 what people had stays: a marketplace's plugin is in Yours with its switch, and says when its marketplace has a newer one", async () => {
  const b = bucket(), g = hub();
  g.repo("acme/tools", { files: marketFiles("tools", { kit: { files: { "commands/a.md": "A" } } }), sha: sha("a") });
  await P.addMarketplace(b, U, "acme/tools", { fetchFn: g.fetchFn }); await P.installFromMarketplace(b, U, "kit", "tools", { fetchFn: g.fetchFn }); await P.setPluginEnabled(b, U, "kit@tools", false); await P.installPlugin(b, U, "testing");
  let l = await list(b, g); assert.deepEqual(l.installed.map((x) => [x.id, x.enabled, x.by, x.see]), [["kit@tools", false, "Acme", "https://github.com/acme/tools/tree/HEAD/plugins/kit"]], "the ones that are Skills now are not here");
  assert.equal((await look(b, g, "acme/tools")).plugins[0].id, "kit@tools", "its link knows it is here");
  const now = Date.now(); assert.deepEqual((await F.checkNewer(b, U, { fetchFn: g.fetchFn, now })).newer, []);
  g.repo("acme/tools", { files: marketFiles("tools", { kit: { files: { "commands/b.md": "B" }, manifest: { version: "2.0.0" } } }), sha: sha("b") });
  assert.deepEqual((await F.checkNewer(b, U, { fetchFn: g.fetchFn, now: now + 1e9 })).newer, ["kit@tools"]); assert.equal(b.json("plugins.json")[0].version, "1.0.0");
  assert.equal((await route(b, g, "POST", "plugins/kit@tools/update")).data.updated, true); assert.deepEqual((await list(b, g)).installed.map((x) => x.newer), [undefined]);
  assert.equal(b.json("marketplaces.json").length, 1);
});

test("FG12 nothing updates a plugin by itself: no code path is left, and the stored switches stay", async () => {
  assert.doesNotMatch(fs.readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8"), /autoUpdatePlugins/); assert.equal(P.autoUpdatePlugins, undefined);
  const b = bucket(), g = hub(); await b.put("coder/u1/plugins-autoupdate.json", "{\"at\":5}"); await F.checkNewer(b, U, { fetchFn: g.fetchFn }); assert.equal(b.json("plugins-autoupdate.json").at, 5);
});

test("FG13 the most plugins: said, and nothing half done", async () => {
  const b = bucket(), g = hub(); await b.put("coder/u1/plugins.json", JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ name: "p" + i, marketplace: "m", version: "1", skills: [] }))));
  g.repo("acme/k", { files: plugin("k", {}, { "commands/a.md": "A" }), sha: sha("a") });
  const r = await install(b, g, { target: (await look(b, g, "acme/k")).plugins[0].target }); assert.match(r.data.error, /You have 30 plugins/); assert.ok(![...b.m.keys()].some((k) => k.includes("plugin-zips")));
});

test("FG14 a plugin of a marketplace the person added can be read and installed by its own name, and no other's", async () => {
  const b = bucket(), g = hub(), inside = (id) => route(b, g, "GET", "plugins/from-github/inside?id=" + encodeURIComponent(id));
  g.repo("acme/tools", { files: marketFiles("tools", { kit: { files: { "commands/a.md": "A" } } }), sha: sha("a") });
  assert.equal((await inside("kit@tools")).status, 404); assert.notEqual((await install(b, g, { id: "kit@tools" })).status, 200);
  await P.addMarketplace(b, U, "acme/tools", { fetchFn: g.fetchFn });
  const r = await inside("kit@tools"); assert.equal(r.status, 200); assert.deepEqual(r.data.plugin.inside.map((x) => x.kind), ["command"]); assert.equal((await list(b, g)).installed.length, 0);
  assert.equal((await inside("nope@tools")).status, 404); assert.equal((await inside("kit@__proto__")).status, 404);
  assert.equal((await install(b, g, { id: "kit@tools" })).status, 200); assert.deepEqual((await list(b, g)).installed.map((x) => x.id), ["kit@tools"]);
});

test("FG15 one that brings another plugin along: what that one runs counts, and what came is named", async () => {
  const J = JSON.stringify, one = (n, more = {}) => Object.fromEntries(Object.entries({ ...plugin(n, more), ["skills/" + n + "/SKILL.md"]: skill(n, "Does it") }).map(([k, v]) => [n + "/" + k, v])), all = ["top", "pages", "rules", "plain", "calm"];
  const b = bucket(), g = hub(); g.repo("acme/set", { sha: sha("7"), files: { ".claude-plugin/marketplace.json": J({ name: "set", owner: { name: "Acme" }, plugins: all.map((n) => ({ name: n, source: "./" + n })) }), ...one("top", { dependencies: ["pages"] }), ...one("pages", { dependencies: ["rules"] }), ...one("rules"), "rules/hooks/hooks.json": J({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo hi" }] }] } }), ...one("plain"), ...one("calm", { dependencies: ["plain"] }) } });
  let l = (await look(b, g, "acme/set")).plugins; assert.deepEqual(l.map((p) => [p.name, p.runs]), [["top", true], ["pages", true], ["rules", true], ["plain", false], ["calm", false]]);
  const put = (n) => install(b, g, { target: l.find((p) => p.name === n).target }), short = (r) => (r.data.dependencies || []).map((d) => d.split("@")[0]); assert.deepEqual(short(await put("calm")), ["plain"]); assert.deepEqual(short(await put("pages")), ["rules"]); assert.deepEqual(short(await put("top")), []);
  l = (await look(b, g, "acme/set")).plugins; assert.equal(l.find((p) => p.name === "top").runs, false, "they have what it needs already");
});

test("FG16 a plugin that names the one it needs with its own list's name installs from a link", async () => {
  const J = JSON.stringify, b = bucket(), g = hub(), at = (n, more) => Object.fromEntries(Object.entries({ ...plugin(n, more), ["skills/" + n + "/SKILL.md"]: skill(n, "Does it") }).map(([k, v]) => [n + "/" + k, v]));
  g.repo("acme/set", { sha: sha("7"), files: { ".claude-plugin/marketplace.json": J({ name: "acme-tools", owner: { name: "Acme" }, plugins: ["pages", "rules", "other"].map((n) => ({ name: n, source: "./" + n })) }), ...at("pages", { dependencies: [{ name: "rules", marketplace: "acme-tools" }] }), ...at("rules"), ...at("other", { dependencies: ["rules@someone-else"] }) } });
  const l = (await look(b, g, "acme/set")).plugins, r = await install(b, g, { target: l[0].target }); assert.equal(r.data.error, undefined); assert.deepEqual((await P.readPlugins(b, U)).map((p) => p.name).sort(), ["pages", "rules"]);
  assert.match((await install(b, g, { target: l[2].target })).data.error, /someone-else/, "one from another list is not taken from here");
});
