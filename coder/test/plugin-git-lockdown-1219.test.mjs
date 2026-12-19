// Plugin and marketplace git runs locked down like the reference app's (2026-12-19, owner approved): no prompts or askpass
// programs, ssh in batch mode with strict host keys, only https/http/ssh (and a file:/// source's own top level), "--" before
// every address, and the git addresses it refuses (ext::, fd::, a leading "-", blanks, control characters, userinfo and
// bracket tricks, ...). No network: git is faked, except for one real git run that must not start ext::'s command.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import * as S from "../container/plugin-git-safety.mjs";
import * as I from "../container/local-plugin-install.mjs";
import { ghRepoOf } from "../src/coder-marketplace.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "plug-lock-"));
const put = (f, s) => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, typeof s === "string" ? s : JSON.stringify(s)); };

const BAD = {
  "ext:: transport": "ext::sh -c touch% /tmp/x",
  "ext:: without spaces": "ext::sh",
  "fd:: transport": "fd::17",
  "other helper transport": "foo::https://github.com/a/b",
  "leading dash (option)": "--upload-pack=touch /tmp/x",
  "leading dash, no blank": "-uhttps://github.com/a/b",
  "space": "https://github.com/a/b c.git",
  "tab": "https://github.com/a/b\t.git",
  "newline": "https://github.com/a/b\n.git",
  "NUL": "https://github.com/a/b\u0000.git",
  "%00": "https://github.com/a/b%00.git",
  "broken percent-encoding": "https://github.com/a/b%zz.git",
  "backslash in the server part": "https://evil.example\\@github.com/a/b.git",
  "two @ before the host": "https://a@b@github.com/a/b.git",
  "brackets around a name": "https://[evil.example]/a/b.git",
  "ssh host that is an option": "ssh://-oProxyCommand=touch/a/b",
  "ssh user that is an option": "ssh://-oProxyCommand=x@github.com/a/b",
  "ssh with ?": "ssh://git@github.com/a/b?x=1",
  "scp-like with #": "git@github.com:a/b#x",
  "scp-like with ://": "git@github.com:https://evil.example/x.git",
  "scp-like host that is an option": "git@-oProxyCommand=x:a/b",
  "scheme without //": "https:github.com/a/b.git",
  "git:// protocol": "git://github.com/a/b.git",
  "ftp:// protocol": "ftp://example.com/a.git",
  "file: with a host": "file://server/share/a.git",
  "file: network path": "file:////server/share/a.git",
  "no repository": "https://github.com",
  "plain words": "not a url",
};
const GOOD = ["https://github.com/a/b.git", "https://github.com/a/b", "http://git.example.com/a/b.git", "https://user:token@gitlab.com/g/s/p.git", "ssh://git@github.com/a/b.git", "ssh://git@github.com:2222/a/b.git", "git@github.com:a/b.git", "git@ssh.bitbucket.org:team/repo.git", "https://[::1]:8443/a.git", "file:///tmp/market"];

test("PGL1 every refused git address form is refused, with a reason", () => {
  for (const [what, u] of Object.entries(BAD)) assert.ok(S.gitUrlError(u), what + " should be refused: " + JSON.stringify(u));
  assert.match(S.gitUrlError(BAD["ext:: transport"]), /ext::/);
  assert.match(S.gitUrlError(BAD["fd:: transport"]), /fd::/);
  assert.match(S.gitUrlError(BAD["leading dash (option)"]), /start with "-"/);
  assert.match(S.gitUrlError(BAD.space), /blank/);
  assert.match(S.gitUrlError(BAD.newline), /control characters/);
  assert.match(S.gitUrlError(BAD["backslash in the server part"]), /different server/);
  assert.match(S.gitUrlError(BAD["git:// protocol"]), /protocol/);
});

test("PGL2 ordinary https, ssh and scp-like addresses still work", () => {
  for (const u of GOOD) assert.equal(S.gitUrlError(u), null, u);
  assert.deepEqual(I.parseMarketplaceSource("git@github.com:a/b.git"), { source: "git", url: "git@github.com:a/b.git" });
  assert.deepEqual(I.parseMarketplaceSource("https://github.com/a/b.git"), { source: "github", repo: "a/b" });
  assert.deepEqual(I.parseMarketplaceSource("ssh://git@github.com/a/b.git#v1.2"), { source: "git", url: "ssh://git@github.com/a/b.git", ref: "v1.2" });
});

test("PGL3 a typed or declared marketplace with a refused address or ref never reaches git", async () => {
  for (const t of ["ext::sh", "fd::3", "-oProxyCommand=x", "git@github.com:https://x.git", "https://evil\\@github.com/a/b.git", "owner/repo#--upload-pack=x"]) assert.ok(I.parseMarketplaceSource(t).error, t);
  assert.match(I.parseMarketplaceSource({ source: "git", url: "ext::sh -c touch% /tmp/x" }).error, /ext::/);
  assert.match(I.parseMarketplaceSource({ source: "git", url: "https://x.example/a.git", ref: "--upload-pack=x" }).error, /start with "-"/);
  assert.match(I.parseMarketplaceSource({ source: "github", repo: "a/b", ref: "-x" }).error, /start with "-"/);
  const calls = [];
  const L = I.makeLocalPlugins({ home: tmp(), run: async (...a) => { calls.push(a); return { code: 0, stdout: "", stderr: "" }; } });
  assert.match((await L.addMarketplace({ source: "git", url: "ext::sh" })).error, /ext::/);
  // (Directly too: gitFetch checks before any git run, for a plugin entry's url or git-subdir.)
  const r = await I.gitFetch("fd::3", join(tmp(), "x"), { run: async (...a) => { calls.push(a); return { code: 0, stdout: "", stderr: "" }; } });
  assert.match(r.error, /fd::/);
  assert.match((await I.gitFetch("https://github.com/a/b.git", join(tmp(), "y"), { ref: "--upload-pack=x", run: async (...a) => { calls.push(a); return { code: 0 }; } })).error, /start with "-"/);
  assert.equal(calls.length, 0);
});

test("PGL4 a plugin entry whose url is refused fails cleanly at install, with no git run", async () => {
  const home = tmp(), mk = join(tmp(), "mk"), calls = [];
  put(join(mk, ".coder-plugin", "marketplace.json"), { name: "acme", plugins: [{ name: "x", source: { source: "url", url: "ext::sh -c touch% /tmp/pwned" } }, { name: "y", source: { source: "git-subdir", url: "-uhttps://github.com/a/b", path: "p" } }] });
  const L = I.makeLocalPlugins({ home, run: async (...a) => { calls.push(a); return { code: 0, stdout: "", stderr: "" }; } });
  assert.ok((await L.addMarketplace(mk)).ok);
  assert.match((await L.installPlugin("x@acme")).error, /Plugin "x": Invalid git URL protocol/);
  assert.match((await L.installPlugin("y@acme")).error, /Plugin "y": .*start with "-"/);
  assert.equal(calls.length, 0);
});

test("PGL5 every plugin git run carries the -c protocol rules, -- before the address, and the locked-down environment", async () => {
  const calls = [];
  const was = { GIT_ALLOW_PROTOCOL: process.env.GIT_ALLOW_PROTOCOL, GIT_ASKPASS: process.env.GIT_ASKPASS, GIT_SSH: process.env.GIT_SSH };
  process.env.GIT_ALLOW_PROTOCOL = "ext:file:https"; process.env.GIT_ASKPASS = "/bin/my-askpass"; process.env.GIT_SSH = "/bin/my-ssh";
  try {
    const run = async (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { code: 0, stdout: args.includes("rev-parse") ? "b".repeat(40) + "\n" : "", stderr: "" }; };
    const u = "git@github.com:a/b.git";
    assert.ok((await I.gitFetch(u, join(tmp(), "c"), { ref: "main", run })).ok);
    assert.ok((await I.gitFetch(u, join(tmp(), "d"), { sha: "b".repeat(40), run })).ok);
  } finally { for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  assert.ok(calls.length >= 5);
  const safe = S.gitSafetyArgs("git@github.com:a/b.git");
  for (const c of calls) {
    assert.equal(c.cmd, "git");
    assert.deepEqual(c.args.slice(0, safe.length), safe);
    const env = c.opts.env;
    assert.equal(env.GIT_TERMINAL_PROMPT, "0");
    assert.equal(env.GCM_INTERACTIVE, "never");
    assert.equal(env.GIT_ASKPASS, "");
    assert.equal(env.SSH_ASKPASS, "");
    assert.equal(env.GIT_SSH_COMMAND, "ssh -o BatchMode=yes -o StrictHostKeyChecking=yes");
    assert.ok(!("GIT_ALLOW_PROTOCOL" in env) && !("GIT_SSH" in env));
  }
  for (const kv of ["protocol.allow=never", "protocol.ext.allow=never", "protocol.fd.allow=never", "protocol.file.allow=never", "protocol.https.allow=always", "protocol.ssh.allow=always", "core.askPass="]) assert.ok(safe.includes(kv), kv);
  assert.ok(S.gitSafetyArgs("file:///tmp/m").includes("protocol.file.allow=user"));
  const clone = calls.find((c) => c.args.includes("clone")).args;
  assert.equal(clone[clone.indexOf("--") + 1], "git@github.com:a/b.git");
  const remote = calls.find((c) => c.args.includes("remote")).args;
  assert.deepEqual(remote.slice(remote.indexOf("remote")), ["remote", "add", "--", "origin", "git@github.com:a/b.git"]);
  const fetchArgs = calls.find((c) => c.args.includes("fetch")).args;
  assert.deepEqual(fetchArgs.slice(fetchArgs.indexOf("--")), ["--", "origin", "b".repeat(40)]);
});

test("PGL6 a host key that isn't known, or has changed, fails cleanly: nothing recorded, no copy left", async () => {
  for (const [stderr, want] of [
    ["No ED25519 host key is known for git.example.com and you have requested strict checking.\r\nHost key verification failed.\r\nfatal: Could not read from remote repository.", /SSH host key is not in your known_hosts file/],
    ["@@@@@@@@\n@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\nHost key verification failed.\nfatal: Could not read from remote repository.", /SSH host key has changed/],
    ["fatal: could not read Username for 'https://git.example.com': terminal prompts disabled", /HTTPS authentication failed.*prompts and askpass programs turned off/],
  ]) {
    const home = tmp();
    const L = I.makeLocalPlugins({ home, run: async (cmd, args) => (args.includes("clone") ? { code: 128, stdout: "", stderr } : { code: 0, stdout: "", stderr: "" }) });
    const r = await L.addMarketplace("git@git.example.com:team/market.git");
    assert.match(r.error, want);
    assert.ok(!existsSync(join(home, ".coder", "plugins", "known_marketplaces.json")));
    const mks = join(home, ".coder", "plugins", "marketplaces");
    assert.ok(!existsSync(mks) || readdirSync(mks).length === 0);
  }
});

test("PGL7 a marketplace recorded with an address that is refused now stops loading, with its plugins", () => {
  const home = tmp(), base = join(home, ".coder", "plugins");
  put(join(base, "known_marketplaces.json"), { evil: { source: { source: "git", url: "ext::sh -c x" }, installLocation: join(base, "marketplaces", "evil") } });
  const L = I.makeLocalPlugins({ home });
  const m = L.listMarketplaces().find((x) => x.name === "evil");
  assert.ok(m.stopped);
  assert.match(m.error, /is added but ignored\. Its git URL can't be used/);
  assert.deepEqual(L.stoppedMarketplaces().map((x) => x.name), ["evil"]);
  assert.match(I.marketplaceLoadError("ok", { source: "git", url: "https://github.com/a/b.git" }) || "fine", /^fine$/);
});

test("PGL8 the Worker refuses the same forms when it maps a plugin's git URL to GitHub", () => {
  assert.deepEqual(ghRepoOf("https://github.com/a/b.git"), { repo: "a/b" });
  assert.deepEqual(ghRepoOf("git@github.com:a/b.git"), { repo: "a/b" });
  assert.match(ghRepoOf("ext::sh").error, /can't be used: Invalid git URL protocol/);
  assert.match(ghRepoOf("https://evil.example\\@github.com/a/b").error, /different server/);
  assert.match(ghRepoOf("https://github.com/a/b c").error, /blank/);
});

test("PGL9 real git with these settings refuses ext:: even if the address check were skipped (no network)", async () => {
  const d = tmp(), mark = join(d, "ran");
  const r = await new Promise((ok) => execFile("git", [...S.gitSafetyArgs("ext::x"), "ls-remote", "--", "ext::sh -c touch% " + mark], { env: S.gitSafeEnv(process.env), timeout: 20_000 }, (err, so, se) => ok({ code: err ? 1 : 0, stderr: String(se) })));
  assert.equal(r.code, 1);
  assert.match(r.stderr, /transport 'ext' not allowed/);
  assert.ok(!existsSync(mark));
});
