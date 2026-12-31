// PLUGINS INSTALLED ON THIS COMPUTER (2026-12-09; owner: "match the reference app"): marketplaces of every source kind,
// reserved and look-alike names (refused when added and on every load), the same name from another source, entry paths,
// symlinks, commit pins, submodules, engines, dependencies (auto-installed, never disabled while needed, pruned), renames,
// validation and the account-skills switch. Real git repositories in a temporary folder; nothing leaves this computer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import * as I from "../container/local-plugin-install.mjs";
import * as P from "../container/local-plugins.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "plug-core-"));
const put = (f, s) => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, typeof s === "string" ? s : JSON.stringify(s)); };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_ALLOW_PROTOCOL: "file" } }).toString().trim();
const repo = (dir) => { git(dir, "init", "-q", "-b", "main"); git(dir, "add", "-A"); git(dir, "commit", "-q", "-m", "x"); return git(dir, "rev-parse", "HEAD"); };
const plugin = (dir, name, extra = {}) => { put(join(dir, ".coder-plugin", "plugin.json"), { name, version: "1.0.0", ...extra }); put(join(dir, "skills", "hi", "SKILL.md"), "---\nname: hi\ndescription: says hi\n---\nhi"); };

test("reserved and look-alike marketplace names are refused with the reference wording", () => {
  assert.match(I.marketplaceNameError("claude-plugins-official", { source: "github", repo: "someone/x" }), /untrusted source/);
  assert.equal(I.marketplaceNameError("claude-plugins-official", { source: "github", repo: "anthropics/claude-plugins-official" }), null);
  assert.equal(I.marketplaceNameError("claude-plugins-official", { source: "git", url: "https://github.com/anthropics/x.git" }), null);
  assert.match(I.marketplaceNameError("claude.code.plugins"), /another spelling of "claude-code-plugins"/);
  assert.match(I.marketplaceNameError("official-claude-plugins"), /impersonates/);
  assert.match(I.marketplaceNameError("claude-plugins-v2"), /impersonates/);
  assert.match(I.marketplaceNameError("clаude-tools"), /impersonates/); // (a Cyrillic а)
  assert.match(I.marketplaceNameError("x\u202ey"), /control or bidirectional/);
  assert.match(I.marketplaceNameError("synced"), /reserved for plugins synced/);
  assert.match(I.marketplaceNameError("claudeai-team"), /claudeai-/);
  assert.equal(I.marketplaceNameError("acme-tools"), null);
  assert.equal(I.marketplaceNameError("my-claude-helpers"), null);
});

test("marketplace sources: github, git on any host, url, file, directory, settings; headersHelper may not use user_config", () => {
  const d = tmp();
  assert.deepEqual(I.parseMarketplaceSource("acme/tools#v1", { cwd: d }), { source: "github", repo: "acme/tools", ref: "v1" });
  assert.deepEqual(I.parseMarketplaceSource("https://gitlab.com/acme/tools.git"), { source: "git", url: "https://gitlab.com/acme/tools.git" });
  assert.deepEqual(I.parseMarketplaceSource("git@bitbucket.org:acme/tools.git#main"), { source: "git", url: "git@bitbucket.org:acme/tools.git", ref: "main" });
  assert.deepEqual(I.parseMarketplaceSource("https://example.com/marketplace.json"), { source: "url", url: "https://example.com/marketplace.json" });
  assert.equal(I.parseMarketplaceSource("./m.json", { cwd: d }).source, "file");
  assert.equal(I.parseMarketplaceSource("./mk", { cwd: d }).source, "directory");
  assert.equal(I.parseMarketplaceSource({ source: "settings", name: "team", plugins: [] }).source, "settings");
  assert.match(I.parseMarketplaceSource({ source: "url", url: "https://e.com/m.json", headersHelper: "echo ${user_config.token}" }).error, /user_config/);
});

test("entry paths: absolute, backslash, network and .. are refused", () => {
  assert.match(I.entryPathError("/etc/x"), /absolute/);
  assert.match(I.entryPathError("C:/x"), /absolute/);
  assert.match(I.entryPathError("./plugins\\x"), /backslash/);
  assert.match(I.entryPathError("//server/share"), /network/);
  assert.match(I.entryPathError("https://e.com/x"), /network/);
  assert.match(I.entryPathError("./../x"), /leaves/);
  assert.equal(I.entryPathError("./plugins/x"), null);
});

test("semver ranges and engines", () => {
  assert.ok(I.satisfies("2.1.3", "~2.1.0") && !I.satisfies("2.2.0", "~2.1.0"));
  assert.ok(I.satisfies("1.9.0", "^1.2") && !I.satisfies("2.0.0", "^1.2"));
  assert.ok(I.satisfies("1.4.0", ">=1.4") && !I.satisfies("2.0.0-beta.1", "^2.0"));
  assert.ok(I.satisfies("3.0.0", "^1 || ^3"));
  assert.equal(I.enginesError({ name: "x", engines: { coder: ">=0.1.0" } }, "0.2.0"), null);
  assert.match(I.enginesError({ name: "x", engines: { coder: ">=1.0.0" } }, "0.2.0"), /needs Coder >=1.0.0/);
});

test("renames resolve through a chain, to null, or report a broken chain", () => {
  const mk = { plugins: [{ name: "c" }], renames: { a: "b", b: "c", gone: null, bad: "nowhere" } };
  assert.deepEqual(I.resolveRename(mk, "a"), { name: "c" });
  assert.deepEqual(I.resolveRename(mk, "gone"), { removed: true });
  assert.match(I.resolveRename(mk, "bad").error, /chain does not resolve/);
  assert.equal(I.resolveRename(mk, "c"), null);
});

test("submodules: only those that hold the plugin's files", () => {
  const gm = "[submodule \"a\"]\n\tpath = vendor/tool\n[submodule \"b\"]\n\tpath = plugins/fmt/lib\n[submodule \"c\"]\n\tpath = plugins\n";
  assert.deepEqual(I.submodulesFor(gm, "plugins/fmt"), ["plugins/fmt/lib", "plugins"]);
  assert.deepEqual(I.submodulesFor(gm, ""), ["vendor/tool", "plugins/fmt/lib", "plugins"]);
});

test("copying a plugin skips symlinks that leave it", () => {
  const d = tmp(), src = join(d, "p"), out = join(d, "out");
  plugin(src, "p");
  put(join(d, "secret.txt"), "s");
  symlinkSync(join(d, "secret.txt"), join(src, "leak.txt"));
  symlinkSync(join(src, "skills"), join(src, "skills-link"));
  const r = I.copyPluginTree(src, out);
  assert.ok(!existsSync(join(out, "leak.txt")));
  assert.ok(existsSync(join(out, "skills-link", "hi", "SKILL.md")));
  assert.match(r.skipped.join(), /leak\.txt \(symlink outside/);
});

test("installing locally from a git marketplace: dependencies, refusing to disable a needed one, prune, pins, renames, stops on load", async () => {
  const d = tmp(), home = join(d, "home"), mkRepo = join(d, "mk");
  plugin(join(mkRepo, "plugins", "base"), "base", { version: "2.1.0" });
  plugin(join(mkRepo, "plugins", "kit"), "kit", { dependencies: [{ name: "base", version: "~2.1.0" }], optionalDependencies: ["missing-one"] });
  put(join(mkRepo, ".coder-plugin", "marketplace.json"), { name: "acme", plugins: [{ name: "base", source: "./plugins/base" }, { name: "kit", source: "./plugins/kit" }, { name: "evil", source: "/etc" }, { name: "future", source: "./plugins/base", engines: { coder: ">=9.0.0" } }], renames: { "old-kit": "kit" } });
  const sha = repo(mkRepo);
  const L = I.makeLocalPlugins({ home, coderVersion: "0.1.0" });
  const add = await L.addMarketplace({ source: "git", url: "file://" + mkRepo });
  assert.ok(add.ok, add.error);
  assert.equal(add.name, "acme");
  // (The same name from another source is refused.)
  const other = join(d, "other"); put(join(other, ".coder-plugin", "marketplace.json"), { name: "acme", plugins: [] });
  assert.match((await L.addMarketplace(other)).error, /already installed from a different source/);

  const r = await L.installPlugin("old-kit@acme");
  assert.ok(r.ok, r.error);
  assert.equal(r.id, "kit@acme");
  assert.deepEqual(r.autoInstalled, ["base@acme"]);
  assert.match(r.warnings.join(), /missing-one/);
  const inst = L.listInstalled();
  assert.deepEqual(inst.find((x) => x.id === "base@acme").requiredBy, ["kit@acme"]);
  assert.ok(existsSync(join(inst.find((x) => x.id === "kit@acme").installPath, "skills", "hi", "SKILL.md")));
  assert.match(L.setPluginEnabled("base@acme", false).error, /kit@acme depends on it/);
  // (The local chat loads both.)
  assert.deepEqual(P.localPlugins(home, d).plugins.map((p) => p.id).sort(), ["base@acme", "kit@acme"]);
  assert.match((await L.installPlugin("evil@acme")).error, /absolute path/);
  assert.match((await L.installPlugin("future@acme")).error, /needs Coder/);
  // (Remove the dependent, then prune the dependency it brought.)
  assert.ok(L.removePlugin("kit@acme").ok);
  assert.deepEqual(L.prune().removed, ["base@acme"]);

  // (A plugin pinned to a commit, from its own git repository, with a submodule it needs.)
  const subRepo = join(d, "sub"); put(join(subRepo, "lib.txt"), "lib"); repo(subRepo);
  const pRepo = join(d, "pinned"); plugin(pRepo, "pinned");
  git(pRepo, "init", "-q", "-b", "main");
  execFileSync("git", ["-c", "protocol.file.allow=always", "submodule", "add", "-q", "file://" + subRepo, "lib"], { cwd: pRepo, stdio: "ignore" });
  const pSha = repo(pRepo);
  // (2026-12-19: plugin git runs are locked down like the reference app's, protocol.file.allow is never for a submodule, so a
  // file:// submodule is refused, even with the person's own git setting saying always; the pin itself still works.)
  const pRepo2 = join(d, "pinned2"); plugin(pRepo2, "pinned2"); const pSha2 = repo(pRepo2);
  const mk2 = join(d, "mk2"); put(join(mk2, ".coder-plugin", "marketplace.json"), { name: "pins", plugins: [{ name: "pinned", source: { source: "url", url: "file://" + pRepo, sha: pSha } }, { name: "pinned2", source: { source: "url", url: "file://" + pRepo2, sha: pSha2 } }] });
  assert.ok((await L.addMarketplace(mk2)).ok);
  process.env.GIT_CONFIG_COUNT = "1"; process.env.GIT_CONFIG_KEY_0 = "protocol.file.allow"; process.env.GIT_CONFIG_VALUE_0 = "always";
  const pBad = await L.installPlugin("pinned@pins");
  delete process.env.GIT_CONFIG_COUNT; delete process.env.GIT_CONFIG_KEY_0; delete process.env.GIT_CONFIG_VALUE_0;
  assert.match(pBad.error, /git submodules/);
  const pr = await L.installPlugin("pinned2@pins");
  assert.ok(pr.ok, pr.error);
  const pi = L.listInstalled().find((x) => x.id === "pinned2@pins");
  assert.equal(pi.commit, pSha2);

  // (A marketplace registered under a name that now fails stops loading, with its plugins.)
  const known = JSON.parse(readFileSync(join(home, ".coder", "plugins", "known_marketplaces.json"), "utf8"));
  known["claude-plugins-v2"] = known.pins; delete known.pins;
  writeFileSync(join(home, ".coder", "plugins", "known_marketplaces.json"), JSON.stringify(known));
  const ip = JSON.parse(readFileSync(join(home, ".coder", "plugins", "installed_plugins.json"), "utf8"));
  ip.plugins["pinned2@claude-plugins-v2"] = ip.plugins["pinned2@pins"];
  writeFileSync(join(home, ".coder", "plugins", "installed_plugins.json"), JSON.stringify(ip));
  const st = JSON.parse(readFileSync(join(home, ".coder", "settings.json"), "utf8")); st.enabledPlugins["pinned2@claude-plugins-v2"] = true; writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify(st));
  assert.ok(L.listMarketplaces().find((m) => m.name === "claude-plugins-v2").stopped);
  assert.ok(!P.localPlugins(home, d).plugins.some((p) => p.id === "pinned2@claude-plugins-v2"));
  assert.ok(sha);
});

test("a trusted folder's extraKnownMarketplaces are added once, including an inline settings catalog", async () => {
  const d = tmp(), home = join(d, "home"), proj = join(d, "proj");
  put(join(proj, ".coder", "settings.json"), { extraKnownMarketplaces: { team: { source: { source: "settings", name: "team", plugins: [{ name: "x", source: { source: "github", repo: "a/b" } }] } }, fake: { source: { source: "settings", name: "claude-community", plugins: [] } } } });
  const L = I.makeLocalPlugins({ home });
  const r = await L.projectMarketplaces(proj);
  assert.deepEqual(r.added, ["team"]);
  assert.match(r.errors[0].error, /untrusted source/);
  assert.deepEqual((await L.projectMarketplaces(proj)).added, []);
});

test("/plugin validate reports the reference app's errors and warnings", () => {
  const d = tmp();
  put(join(d, ".coder-plugin", "marketplace.json"), { name: "acme", plugins: [{ name: "a", source: "./x\\y" }, { name: "b", source: { source: "github", repo: "a/b", sha: "short" }, engines: { coder: "soon" } }, { name: "c", source: "./c", headers: { a: "b" } }], renames: { old: "nowhere" } });
  const v = I.validateFolder(d);
  assert.equal(v.kind, "marketplace");
  const all = v.errors.map((e) => e.message).join("\n");
  assert.match(all, /backslash/); assert.match(all, /40-character/); assert.match(all, /version range/); assert.match(all, /chain does not resolve/);
  assert.match(v.warnings[0].message, /only apply to "archive"/);
  const p = tmp(); put(join(p, ".coder-plugin", "plugin.json"), { name: "ok", dependencies: [{ name: "x", version: "nope" }] });
  assert.match(I.validateFolder(p).errors[0].message, /version range/);
});

test("a plugin connector that failed is skipped for 15 minutes in every chat; Reconnect tries it now", async () => {
  const { makeLocalMcp } = await import("../container/local-mcp.mjs");
  const home = tmp(), folder = tmp();
  let t = 1_000_000, spawns = 0;
  const plugins = () => [{ plugin: "p", id: "p@acme", root: folder, data: folder, servers: { s: { command: "/no/such/command-xyz" } } }];
  const spawn = () => { spawns++; throw new Error("ENOENT"); };
  const mk = () => makeLocalMcp({ home, folder, env: { PATH: "" }, plugins, spawn, now: () => t });
  const a = mk(); await a.sync();
  const failedAt = spawns;
  assert.ok(failedAt >= 1);
  assert.ok(existsSync(join(home, ".coder", "plugins", "connector-failures.json")));
  const b = mk(); await b.sync();
  assert.equal(spawns, failedAt, "not tried again within 15 minutes");
  assert.match(JSON.stringify(b.status()), /not tried again for 15 minutes/);
  t += 16 * 60 * 1000;
  const c = mk(); await c.sync();
  assert.ok(spawns > failedAt, "tried again after 15 minutes");
  // (The clock ran three hours ahead when it failed, and is put right: it isn't left alone for three hours.)
  const then = spawns; t -= 3 * 60 * 60 * 1000;
  const d = mk(); await d.sync();
  assert.ok(spawns > then, "tried again once the clock is right");
  const after = spawns, e = mk(); await e.sync();
  assert.equal(spawns, after, "and then the 15 minutes count as ever");
  await a.close(); await b.close(); await c.close(); await d.close(); await e.close();
});

test("this computer can stop syncing the account's saved skills", () => {
  const home = tmp();
  P.setPluginSync(home, { skills: false });
  const sync = P.pluginSyncFor(home);
  assert.equal(sync.skills, false);
  const kept = P.syncedSkills([{ name: "mine" }, { name: "p:s", plugin: "p@acme" }], sync);
  assert.deepEqual(kept.map((s) => s.name), ["p:s"]);
  P.setPluginSync(home, { skills: true });
  assert.equal(P.pluginSyncFor(home).skills, true);
});
