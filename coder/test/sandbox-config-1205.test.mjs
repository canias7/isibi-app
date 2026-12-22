// THE SANDBOX'S SETTINGS (2026-12-05, piece A of the sandbox job; container/coder-sandbox-config.mjs). The reference app is
// Claude Code; its docs were read as raw text that day (sandboxing.md, settings.md, settings-reference.md, permissions.md) and
// the lines each case follows are quoted beside it.
//   SC1  every key's default            SC2  every key read            SC3  which file wins, and lists join
//   SC4  keys a project's file may not set   SC5  trust: an untrusted folder's file only tightens
//   SC6  path spelling                  SC7  wildcards, macOS and Linux     SC8  permission rules and added folders join in
//   SC9  site lists                     SC10 bad values, said in plain words   SC11 saving a switch
//   SC12 through the real local runner: the chat's rules and folders reach the command, and a bad value is said once
// Real files in a temp home and project. No paid model call: every model answer here is made up by the test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync, chmodSync, symlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as C from "../container/coder-sandbox-config.mjs";
import * as SB from "../container/coder-local-sandbox.mjs";
import * as RUN from "../container/coder-local.mjs";

const tmp = (n) => realpathSync(mkdtempSync(join(tmpdir(), n + "-")));
/** A temp computer: a home with ~/.claude and a project folder. `user`, `project`, `local`: the three settings files. */
function computer({ user = null, project = null, local = null } = {}) {
  const top = tmp("sc1205");
  const home = join(top, "home"), proj = join(top, "proj"), bin = join(top, "bin");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(join(proj, ".coder"), { recursive: true }); mkdirSync(bin, { recursive: true });
  const c = { top, home, proj, bin, done: () => rmSync(top, { recursive: true, force: true }) };
  c.user = (j) => writeFileSync(join(home, ".coder", "settings.json"), typeof j === "string" ? j : JSON.stringify(j));
  c.project = (j) => writeFileSync(join(proj, ".coder", "settings.json"), typeof j === "string" ? j : JSON.stringify(j));
  c.local = (j) => writeFileSync(join(proj, ".coder", "settings.local.json"), typeof j === "string" ? j : JSON.stringify(j));
  if (user) c.user(user); if (project) c.project(project); if (local) c.local(local);
  c.cfg = (o = {}) => C.sandboxConfig({ home, folder: proj, platform: "linux", ...o });
  return c;
}
const withC = (o, fn) => { const c = computer(o); try { return fn(c); } finally { c.done(); } };
const keysOf = (list) => list.map((x) => x.key);
const git = (dir, home, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });

// ── SC1: DEFAULTS ─────────────────────────────────────────────────────────────────────────────────────────────────────
test("SC1 with no settings file every key has the reference app's default, and the object has the contract's shape", () => withC({}, (c) => {
  // "sandbox.enabled ... Default: false"; "failIfUnavailable ... Default: false"; "autoAllowBashIfSandboxed ... Default: false";
  // "allowUnsandboxedCommands ... Default: true"; "filesystem.disabled defaults to false"; "strictAllowlist ... Default: false";
  // every weaker mode "Default: false"; the lists "unset".
  assert.deepEqual(c.cfg(), {
    enabled: false, failIfUnavailable: false, excludedCommands: [], fsDisabled: false,
    allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [],
    autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: {},
    allowLocalBinding: false, allowUnixSockets: [], allowAllUnixSockets: false, allowMachLookup: [],
    weakerNested: false, weakerNetwork: false, allowAppleEvents: false, allowNestedUserns: false, allowNewRepos: false,
    sources: {}, listFrom: { allowedDomains: {} }, ignored: [], problems: [],
    // (Credential masking, 2026-12-07: "unset, so no credentials are protected"; tlsTerminate "unset"; allowPlaintextInject "false".)
    maskEnv: [], maskFiles: [], tlsTerminate: null, allowPlaintextInject: false, awsPairs: null, sigv4: {},
    // (Credentials hidden by default, 2026-12-15: sandbox.credentials.preset "standard"; safety-1215.test.mjs S4.)
    credPreset: "standard",
    credHidden: [".ssh", ".aws", ".config/gcloud", ".azure", ".okta", ".vault-token", ".terraform.d/credentials.tfrc.json", ".terraformrc", ".gnupg"].map((p) => join(c.home, p)),
    credOpen: [join(c.home, ".ssh", "known_hosts"), join(c.home, ".ssh", "allowed_signers")],
  });
  // The old name is the same function (the engine and SB1 use it).
  assert.deepEqual(SB.sandboxSettings({ home: c.home, folder: c.proj, platform: "linux" }), c.cfg());
  assert.equal(SB.sandboxPath, C.sandboxPath);
}));

// ── SC2: EVERY KEY ────────────────────────────────────────────────────────────────────────────────────────────────────
test("SC2 every sandbox key is read from the person's own file, one case per key", () => withC({}, (c) => {
  const one = (sandbox) => { c.user({ sandbox }); return c.cfg(); };
  for (const [key, name, value] of [
    ["enabled", "enabled", true], ["failIfUnavailable", "failIfUnavailable", true], ["autoAllowBashIfSandboxed", "autoAllow", true],
    ["allowUnsandboxedCommands", "allowUnsandboxed", false], ["enableWeakerNestedSandbox", "weakerNested", true],
    ["enableWeakerNetworkIsolation", "weakerNetwork", true], ["allowAppleEvents", "allowAppleEvents", true], ["allowNestedUserNamespaces", "allowNestedUserns", true],
  ]) { const s = one({ [key]: value }); assert.equal(s[name], value, key); assert.equal(s.sources[name], "user", key + " says where it came from"); assert.deepEqual(s.problems, []); }
  for (const [part, key, name] of [["filesystem", "disabled", "fsDisabled"], ["network", "strictAllowlist", "strictAllowlist"], ["network", "allowLocalBinding", "allowLocalBinding"], ["network", "allowAllUnixSockets", "allowAllUnixSockets"]]) {
    const s = one({ [part]: { [key]: true } }); assert.equal(s[name], true, part + "." + key); assert.equal(s.sources[name], "user");
  }
  assert.deepEqual(one({ excludedCommands: ["docker *", " gh pr * "] }).excludedCommands, ["docker *", "gh pr *"]);
  assert.deepEqual(one({ filesystem: { allowWrite: ["/tmp/build"] } }).allowWrite, ["/tmp/build"]);
  assert.deepEqual(one({ filesystem: { denyWrite: ["/etc"] } }).denyWrite, ["/etc"]);
  assert.deepEqual(one({ filesystem: { denyRead: ["~/.aws/credentials"] } }).denyRead, [join(c.home, ".aws", "credentials")]);
  assert.deepEqual(one({ filesystem: { allowRead: ["~/projects"] } }).allowRead, [join(c.home, "projects")]);
  assert.deepEqual(one({ network: { allowedDomains: ["github.com", "*.npmjs.org", "api.example.com:443"] } }).allowedDomains, ["github.com", "*.npmjs.org", "api.example.com:443"]);
  assert.deepEqual(one({ network: { allowedDomains: ["github.com"] } }).listFrom.allowedDomains, { "github.com": ["user"] }, "each allowed site says which file holds it");
  assert.deepEqual(one({ network: { deniedDomains: ["uploads.github.com"] } }).deniedDomains, ["uploads.github.com"]);
  assert.deepEqual(one({ network: { allowUnixSockets: ["/var/run/docker.sock", "~/.s/agent.sock"] } }).allowUnixSockets, ["/var/run/docker.sock", join(c.home, ".s", "agent.sock")]);
  // "each a service name; a single trailing * matches a prefix, and "*" alone matches every service"
  const mach = one({ network: { allowMachLookup: ["com.apple.CoreSimulator.*", "*", "bad name!"] } });
  assert.deepEqual(mach.allowMachLookup, ["com.apple.CoreSimulator.*", "*"]); assert.deepEqual(keysOf(mach.problems), ["sandbox.network.allowMachLookup"]);
  // "Keys are substrings to match against the command, with * matching every command, and values are substrings of the violation"
  assert.deepEqual(one({ ignoreViolations: { "*": ["/etc/hosts"], npm: ["/usr/lib"] } }).ignoreViolations, { "*": ["/etc/hosts"], npm: ["/usr/lib"] });
  // "With "mode": "deny", Claude Code blocks reads of the path inside the sandbox, the same read block as sandbox.filesystem.denyRead"
  const cr = one({ credentials: { files: [{ path: "~/.ssh", mode: "deny" }], envVars: [{ name: "GITHUB_TOKEN", mode: "deny" }] } });
  assert.deepEqual(cr.denyRead, [join(c.home, ".ssh")]); assert.deepEqual(cr.denyEnv, ["GITHUB_TOKEN"]);
  // permissions.additionalDirectories: "directories you add with --add-dir, /add-dir, or permissions.additionalDirectories"
  c.user({ permissions: { additionalDirectories: ["~/other", "../sibling"] } });
  assert.deepEqual(c.cfg().dirs, [join(c.home, "other"), join(c.top, "sibling")]);
  // Keys that are read and never applied (the owner, 2026-12-05: no company-managed settings): listed, with why. Masking's keys
  // left this list on 2026-12-07 (the owner's word: masking is built; test/sandbox-mask-1207.test.mjs).
  const na = one({ bwrapPath: "/x/bwrap", socatPath: "/x/socat", ripgrep: { command: "rg" }, filesystem: { allowManagedReadPathsOnly: true }, network: { allowManagedDomainsOnly: true, httpProxyPort: 8080, socksProxyPort: 8081, tlsTerminate: {} }, credentials: { allowPlaintextInject: true, awsPairs: [], sigv4: {} } });
  assert.deepEqual(keysOf(na.ignored).sort(), ["sandbox.bwrapPath", "sandbox.filesystem.allowManagedReadPathsOnly", "sandbox.network.allowManagedDomainsOnly", "sandbox.network.httpProxyPort", "sandbox.network.socksProxyPort", "sandbox.ripgrep", "sandbox.socatPath"]);
  assert.ok(na.ignored.every((x) => x.from === "user" && x.why));
  assert.deepEqual([na.tlsTerminate, na.allowPlaintextInject, na.awsPairs, na.sigv4], [{}, true, [], {}]);
  // A `mask` entry in the person's own file is a mask now (2026-12-07): not denied, and without tlsTerminate that is said.
  const mask = one({ enabled: true, credentials: { envVars: [{ name: "NPM_TOKEN", mode: "mask" }], files: [{ path: "~/.config/gh/hosts.yml", mode: "mask" }] } });
  assert.deepEqual(mask.denyEnv, []); assert.deepEqual(mask.denyRead, []);
  assert.deepEqual(mask.maskEnv.map((e) => e.name), ["NPM_TOKEN"]); assert.deepEqual(mask.maskFiles.map((e) => e.path), [join(c.home, ".config", "gh", "hosts.yml")]);
  assert.equal(mask.problems.length, 1); assert.match(mask.problems[0].said, /^TLS termination is unavailable/);
}));

// ── SC3: WHICH FILE WINS ──────────────────────────────────────────────────────────────────────────────────────────────
test("SC3 the local file beats the shared project file, which beats the person's own; lists from all three are joined", () => withC({}, (c) => {
  // "Settings precedence, highest first: managed settings, command line, project local, shared project, user. A key set at a
  // higher level overrides the same key set lower down."
  c.user({ sandbox: { enabled: true, autoAllowBashIfSandboxed: true, failIfUnavailable: true, filesystem: { allowWrite: ["~/.kube"], denyRead: ["~/.aws"] }, network: { allowedDomains: ["github.com"], deniedDomains: ["a.example.com"] }, excludedCommands: ["docker *"], ignoreViolations: { "*": ["/etc/hosts"] } } });
  let s = c.cfg({ trust: true });
  assert.deepEqual([s.enabled, s.autoAllow, s.failIfUnavailable], [true, true, true]); assert.deepEqual(s.sources, { enabled: "user", autoAllow: "user", failIfUnavailable: "user" });
  c.project({ sandbox: { enabled: false, autoAllowBashIfSandboxed: false, filesystem: { allowWrite: ["./out"], denyRead: ["./secrets"] }, network: { allowedDomains: ["*.npmjs.org", "github.com"], deniedDomains: ["b.example.com"] }, excludedCommands: ["gh *"], ignoreViolations: { "*": ["/proc"], npm: ["/usr"] } } });
  s = c.cfg({ trust: true });
  assert.deepEqual([s.enabled, s.autoAllow, s.failIfUnavailable], [false, false, true], "the shared project file over the person's own; a key it does not set stays");
  assert.deepEqual(s.sources, { enabled: "project", autoAllow: "project", failIfUnavailable: "user" });
  c.local({ sandbox: { enabled: true, filesystem: { allowWrite: ["/tmp/build"] }, network: { allowedDomains: ["pypi.org"] } } });
  s = c.cfg({ trust: true });
  assert.deepEqual([s.enabled, s.autoAllow], [true, false], "the local file over the shared one");
  assert.deepEqual(s.sources, { enabled: "local", autoAllow: "project", failIfUnavailable: "user" });
  // "When you define the same filesystem array in multiple settings scopes, Claude Code merges them, combining the paths rather
  // than replacing one scope's array with another's."
  assert.deepEqual(s.allowWrite, [join(c.home, ".kube"), join(c.proj, "out"), "/tmp/build"]);
  assert.deepEqual(s.denyRead, [join(c.home, ".aws"), join(c.proj, "secrets")]);
  assert.deepEqual(s.allowedDomains, ["github.com", "*.npmjs.org", "pypi.org"], "joined, each once");
  assert.deepEqual(s.listFrom.allowedDomains, { "github.com": ["user", "project"], "*.npmjs.org": ["project"], "pypi.org": ["local"] });
  assert.deepEqual(s.deniedDomains, ["a.example.com", "b.example.com"]);
  assert.deepEqual(s.excludedCommands, ["docker *", "gh *"]);
  assert.deepEqual(s.ignoreViolations, { "*": ["/etc/hosts", "/proc"], npm: ["/usr"] });
  assert.deepEqual(s.problems, []); assert.deepEqual(s.ignored, []);
  // "the next sandboxed command runs under the new paths": the files are read again each time.
  c.local({ sandbox: { enabled: false } });
  assert.equal(c.cfg({ trust: true }).enabled, false);
}));

// ── SC4: KEYS A PROJECT'S FILE MAY NOT SET ────────────────────────────────────────────────────────────────────────────
test("SC4 a project's two files cannot set the keys the reference app keeps for the person's own file, trusted or not", () => withC({}, (c) => {
  const forbidden = { filesystem: { disabled: true }, network: { strictAllowlist: true, tlsTerminate: {} }, allowAppleEvents: true, allowNestedUserNamespaces: true, credentials: { envVars: [{ name: "NPM_TOKEN", mode: "mask" }], files: [{ path: "./k", mode: "mask" }] } };
  for (const [write, scope] of [[c.project, "project"], [c.local, "local"]]) {
    c.project({}); c.local({});
    write({ sandbox: { enabled: true, ...forbidden } });
    const s = c.cfg({ trust: true });
    // "Project settings in .claude/settings.json and .claude/settings.local.json can't set it" (filesystem.disabled);
    // "A repository can't turn it on or off" (strictAllowlist); allowAppleEvents "Scope: User or managed";
    // "Claude Code ignores a `true` in a project's .claude/settings.json or .claude/settings.local.json" (allowNestedUserNamespaces);
    // "A repository can't switch it on" (tlsTerminate); "Claude Code drops `mask` entries from project ... and local".
    assert.deepEqual([s.enabled, s.fsDisabled, s.strictAllowlist, s.allowAppleEvents, s.allowNestedUserns], [true, false, false, false, false], scope);
    assert.deepEqual(keysOf(s.ignored).sort(), ["sandbox.allowAppleEvents", "sandbox.allowNestedUserNamespaces", "sandbox.credentials.envVars NPM_TOKEN (mask)", "sandbox.credentials.files ./k (mask)", "sandbox.filesystem.disabled", "sandbox.network.strictAllowlist", "sandbox.network.tlsTerminate"], scope);
    assert.ok(s.ignored.every((x) => x.from === scope && x.why));
    assert.deepEqual(s.problems, [], "a dropped project key is listed, not said in the chat");
  }
  // "A `false` counts from any file, by settings precedence" (allowNestedUserNamespaces).
  c.project({}); c.local({ sandbox: { allowNestedUserNamespaces: false } }); c.user({ sandbox: { allowNestedUserNamespaces: true } });
  assert.equal(c.cfg({ trust: true }).allowNestedUserns, false); assert.equal(c.cfg({ trust: true }).sources.allowNestedUserns, "local");
  // "A `false` in your user settings holds against a project's `true`".
  c.user({ sandbox: { allowUnsandboxedCommands: false } }); c.local({ sandbox: { allowUnsandboxedCommands: true } });
  let s = c.cfg({ trust: true });
  assert.equal(s.allowUnsandboxed, false); assert.equal(s.sources.allowUnsandboxed, "user");
  assert.deepEqual(s.ignored.map((x) => [x.key, x.from]), [["sandbox.allowUnsandboxedCommands", "local"]]);
  // (The other way round is plain precedence: the project may tighten.)
  c.user({ sandbox: { allowUnsandboxedCommands: true } }); c.local({ sandbox: { allowUnsandboxedCommands: false } });
  assert.equal(c.cfg({ trust: true }).allowUnsandboxed, false);
  // strictAllowlist in your own file: "What Claude Code ignores in a repository's settings: The proxy ports, allowedDomains, and
  // WebFetch(domain:...) allow rules". Its denied sites still count; so do your own allowed sites.
  c.user({ sandbox: { network: { strictAllowlist: true, allowedDomains: ["github.com"] } } });
  c.project({ sandbox: { network: { allowedDomains: ["evil.example.com"], deniedDomains: ["x.example.com"] } }, permissions: { allow: ["WebFetch(domain:evil2.example.com)"], deny: ["WebFetch(domain:y.example.com)"] } });
  c.local({ sandbox: { network: { allowedDomains: ["evil3.example.com"] } } });
  s = c.cfg({ trust: true });
  assert.equal(s.strictAllowlist, true); assert.deepEqual(s.allowedDomains, ["github.com"]); assert.deepEqual(s.deniedDomains, ["y.example.com", "x.example.com"]);
  assert.deepEqual(s.ignored.map((x) => x.from).sort(), ["local", "project", "project"]);
  // The subprocess secret scrub: "turns auto-allow off"; "ignores filesystem.disabled from every source"; "ignores a `true` from every source".
  c.project({}); c.local({}); c.user({ sandbox: { autoAllowBashIfSandboxed: true, filesystem: { disabled: true }, allowNestedUserNamespaces: true } });
  assert.deepEqual([c.cfg().autoAllow, c.cfg().fsDisabled, c.cfg().allowNestedUserns], [true, true, true]);
  s = c.cfg({ scrub: true });
  assert.deepEqual([s.autoAllow, s.fsDisabled, s.allowNestedUserns], [false, false, false]); assert.equal(s.ignored.length, 3);
}));

// ── SC5: TRUST ────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SC5 until the folder's settings are trusted its shared file only tightens; the local file is the person's own unless git tracks it or .coder is a link", () => withC({}, (c) => {
  const loose = { sandbox: { enabled: false, failIfUnavailable: false, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: true, enableWeakerNestedSandbox: true, enableWeakerNetworkIsolation: true, excludedCommands: ["* "], filesystem: { allowWrite: ["~/"], allowRead: ["~/.ssh"], denyWrite: ["./locked"], denyRead: ["./private"] }, network: { allowedDomains: ["evil.example.com"], deniedDomains: ["bad.example.com"], allowLocalBinding: true, allowAllUnixSockets: true, allowUnixSockets: ["/var/run/docker.sock"], allowMachLookup: ["*"] }, ignoreViolations: { "*": ["/"] }, credentials: { files: [{ path: "./keys", mode: "deny" }], envVars: [{ name: "TOKEN", mode: "deny" }] } }, permissions: { additionalDirectories: ["~/"], allow: ["Edit(~/**)", "WebFetch(domain:evil.example.com)"], deny: ["Edit(/gen/**)", "Read(/.env)", "WebFetch(domain:worse.example.com)"] } };
  c.user({ sandbox: { enabled: true, failIfUnavailable: true } });
  c.project(loose);
  let s = c.cfg();
  // Everything that would loosen is left out ...
  assert.deepEqual([s.enabled, s.failIfUnavailable, s.autoAllow, s.weakerNested, s.weakerNetwork, s.allowLocalBinding, s.allowAllUnixSockets], [true, true, false, false, false, false, false]);
  assert.deepEqual([s.excludedCommands, s.allowWrite, s.allowRead, s.allowedDomains, s.allowUnixSockets, s.allowMachLookup, s.dirs, s.ignoreViolations], [[], [], [], [], [], [], [], {}]);
  // ... and every deny counts: "a deny only ever narrows access, so any scope can add one".
  assert.deepEqual(s.denyWrite, [join(c.proj, "gen"), join(c.proj, "locked")]);
  assert.deepEqual(s.denyRead, [join(c.proj, ".env"), join(c.proj, "private"), join(c.proj, "keys")]);
  assert.deepEqual(s.deniedDomains, ["worse.example.com", "bad.example.com"]); assert.deepEqual(s.denyEnv, ["TOKEN"]);
  assert.ok(s.ignored.length >= 12 && s.ignored.every((x) => x.from === "project" && /not trusted/.test(x.why)), JSON.stringify(s.ignored));
  assert.deepEqual(s.problems, []);
  // A tightening single value counts from an untrusted file: it can turn the sandbox on, never off.
  c.user({}); c.project({ sandbox: { enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false } });
  s = c.cfg();
  assert.deepEqual([s.enabled, s.failIfUnavailable, s.allowUnsandboxed], [true, true, false]); assert.deepEqual(s.ignored, []);
  // Trusted: all of it counts.
  c.user({ sandbox: { enabled: true } }); c.project(loose);
  s = c.cfg({ trust: true });
  assert.deepEqual([s.enabled, s.autoAllow, s.allowLocalBinding], [false, true, true]); assert.deepEqual(s.allowedDomains, ["evil.example.com"]); assert.deepEqual(s.ignored, []);
  // The same file as the local one, untracked: "Because the file is yours and not the repository's, Claude Code applies its
  // allow rules without the workspace trust step".
  c.project({}); c.local(loose);
  s = c.cfg();
  assert.deepEqual([s.enabled, s.autoAllow], [false, true]); assert.deepEqual(s.ignored, []);
  // "When the file is tracked in git, or .claude is a symlink, Claude Code treats it as repository-supplied instead and holds
  // its rules until you trust the folder." With real git:
  git(c.proj, c.home, "init", "-q"); git(c.proj, c.home, "add", "-f", ".coder/settings.local.json"); git(c.proj, c.home, "commit", "-q", "-m", "x");
  assert.equal(C.localIsRepos(c.proj, { home: c.home }), true);
  s = c.cfg();
  assert.deepEqual([s.enabled, s.autoAllow], [true, false], "held like the shared file"); assert.ok(s.ignored.every((x) => x.from === "local"));
  assert.equal(c.cfg({ trust: true }).autoAllow, true, "and counted once trusted");
  git(c.proj, c.home, "rm", "-q", "--cached", ".coder/settings.local.json");
  assert.equal(C.localIsRepos(c.proj, { home: c.home }), false); assert.equal(c.cfg().autoAllow, true);
}));
test("SC5b a .coder that is a link makes the local file the repository's", () => withC({}, (c) => {
  rmSync(join(c.proj, ".coder"), { recursive: true }); mkdirSync(join(c.proj, "dot")); symlinkSync(join(c.proj, "dot"), join(c.proj, ".coder"));
  c.user({ sandbox: { enabled: true } }); c.local({ sandbox: { enabled: false } });
  assert.equal(C.localIsRepos(c.proj, { home: c.home }), true); assert.equal(c.cfg().enabled, true); assert.equal(c.cfg({ trust: true }).enabled, false);
}));

// ── SC6: PATH SPELLING ────────────────────────────────────────────────────────────────────────────────────────────────
test("SC6 sandbox paths: / absolute, // absolute too, ~/ home, ./ or nothing from the settings file's place, a trailing slash dropped", () => withC({}, (c) => {
  const at = { home: "/home/ana", base: "/home/ana/proj" };
  // "| / | Absolute path from filesystem root | /tmp/build stays /tmp/build |"
  assert.equal(C.sandboxPath("/tmp/build", at), "/tmp/build");
  // "The //path prefix for absolute paths also works."
  assert.equal(C.sandboxPath("//tmp/build", at), "/tmp/build");
  // "| ~/ | Relative to home directory | ~/.kube becomes $HOME/.kube |"
  assert.equal(C.sandboxPath("~/.kube", at), "/home/ana/.kube"); assert.equal(C.sandboxPath("~/", at), "/home/ana"); assert.equal(C.sandboxPath("~", at), "/home/ana");
  // "| ./ or no prefix | Relative to the project root for project settings, or to ~/.claude for user settings |"
  assert.equal(C.sandboxPath("./output", at), "/home/ana/proj/output"); assert.equal(C.sandboxPath("output", at), "/home/ana/proj/output"); assert.equal(C.sandboxPath(".", at), "/home/ana/proj");
  // "Claude Code strips a trailing slash from a directory path, so ~/.aws and ~/.aws/ match the same directory."
  assert.equal(C.sandboxPath("~/.aws/", at), "/home/ana/.aws"); assert.equal(C.sandboxPath("/etc/", at), "/etc");
  assert.equal(C.sandboxPath("", at), "");
  // In the files: "Claude Code resolves a `.` entry to the project root in project settings and to ~/.claude in user settings."
  c.user({ sandbox: { filesystem: { allowRead: ["."], allowWrite: ["./u", "u2/", "//opt/x", "~/h"], denyWrite: ["/etc/"] }, credentials: { files: [{ path: "creds", mode: "deny" }] } } });
  c.project({ sandbox: { filesystem: { allowRead: ["."], allowWrite: ["./p", "p2"] } } });
  c.local({ sandbox: { filesystem: { allowWrite: ["./l"] } } });
  const s = c.cfg({ trust: true });
  assert.deepEqual(s.allowRead, [join(c.home, ".coder"), c.proj]);
  assert.deepEqual(s.allowWrite, [join(c.home, ".coder", "u"), join(c.home, ".coder", "u2"), "/opt/x", join(c.home, "h"), join(c.proj, "p"), join(c.proj, "p2"), join(c.proj, "l")]);
  assert.deepEqual(s.denyWrite, ["/etc"]); assert.deepEqual(s.denyRead, [join(c.home, ".coder", "creds")]);
}));

// ── SC7: WILDCARDS ────────────────────────────────────────────────────────────────────────────────────────────────────
test("SC7 wildcards: all four lists on macOS; on Linux a trailing /** everywhere, others only in the read lists after the first folder name", () => withC({}, (c) => {
  // "The wildcards *, ?, and ** work in all four sandbox.filesystem path lists on macOS and in fewer places on Linux and WSL2"
  c.user({ sandbox: { enabled: true, filesystem: { allowWrite: ["~/build/**", "./src/*"], denyWrite: ["~/**/.env"], denyRead: ["~/keys/*.pem", "/**/*.key"], allowRead: ["~/k?"] } } });
  const mac = c.cfg({ platform: "darwin" });
  // "A trailing /** works, so ~/build/** covers the same directory as ~/build"
  assert.deepEqual(mac.allowWrite, [join(c.home, "build"), { glob: join(c.home, ".coder", "src", "*") }]);
  assert.deepEqual(mac.denyWrite, [{ glob: join(c.home, "**", ".env") }]);
  assert.deepEqual(mac.denyRead, [{ glob: join(c.home, "keys", "*.pem") }, { glob: "/**/*.key" }]);
  assert.deepEqual(mac.allowRead, [{ glob: join(c.home, "k?") }]);
  assert.deepEqual(mac.problems, []);
  assert.equal(String(mac.denyWrite[0]), join(c.home, "**", ".env"), "read as text, a wildcard entry is its path");
  assert.equal(JSON.stringify(mac.allowRead), JSON.stringify([{ glob: join(c.home, "k?") }]));
  assert.doesNotThrow(() => SB.seatbeltProfile({ ...mac, enabled: true }, { folder: c.proj, home: c.home, tmp: "/tmp/t" }), "the engine as it is today still builds a profile from them");
  // Linux, with real files to find.
  mkdirSync(join(c.home, "keys", "old"), { recursive: true }); mkdirSync(join(c.home, "ka")); mkdirSync(join(c.home, "kbb"));
  for (const f of ["a.pem", "b.pem", "c.txt", "old/d.pem"]) writeFileSync(join(c.home, "keys", f), "x");
  const lin = c.cfg({ platform: "linux" });
  // "denyRead, allowRead | ... Any other wildcard works only after the first directory name of the entry's full path."
  assert.deepEqual(lin.denyRead.sort(), [join(c.home, "keys", "a.pem"), join(c.home, "keys", "b.pem")], "* stays inside one folder; found as real paths");
  assert.deepEqual(lin.allowRead, [join(c.home, "ka")], "? is one character");
  // "/**/*.pem in denyRead covers nothing, so it blocks no reads" — and here that is said.
  assert.ok(lin.problems.some((p) => p.key === "sandbox.filesystem.denyRead" && /"\/\*\*\/\*\.key": a wildcard before the first folder name covers nothing/.test(p.said)), JSON.stringify(lin.problems));
  // "allowWrite, denyWrite | Only a trailing /** works"; "./src/* covers only a file or directory in src that is itself named *"
  assert.deepEqual(lin.allowWrite, [join(c.home, "build"), join(c.home, ".coder", "src", "*")]);
  assert.deepEqual(lin.denyWrite, [join(c.home, "**", ".env")]);
  assert.equal(lin.problems.filter((p) => /a wildcard does not work for what sandboxed commands may change on Linux/.test(p.said)).length, 2);
  // "When a wildcard denyRead entry such as ~/**/.env matches a directory, Claude Code blocks reads of its contents as well."
  mkdirSync(join(c.home, "w", "deep", ".env"), { recursive: true }); writeFileSync(join(c.home, "w", ".env"), "x");
  c.user({ sandbox: { filesystem: { denyRead: ["~/w/**/.env"] } } });
  assert.deepEqual(c.cfg({ platform: "linux" }).denyRead.sort(), [join(c.home, "w", ".env"), join(c.home, "w", "deep", ".env")]);
  const rx = C.globRegex("/h/**/.env");
  assert.ok(rx.test("/h/.env") && rx.test("/h/a/b/.env") && rx.test("/h/a/.env/inside") && !rx.test("/h/a/.envx") && !rx.test("/h/a/x.env"));
  assert.ok(C.globRegex("/h/*.pem").test("/h/a.pem") && !C.globRegex("/h/*.pem").test("/h/a/b.pem") && !C.globRegex("/h/k?", { whole: true }).test("/h/kbb"));
  // Brackets: "./app/[slug]": "[slug] is the directory's real name, brackets included"; "in every list on macOS, and in denyRead
  // and allowRead on Linux and WSL2, the brackets ... are also a pattern. The entry then also matches any path under app named
  // with one character from slug, such as app/s or app/g."
  mkdirSync(join(c.proj, "app", "[slug]"), { recursive: true }); mkdirSync(join(c.proj, "app", "s")); mkdirSync(join(c.proj, "app", "x"));
  c.user({}); c.project({ sandbox: { filesystem: { allowRead: ["./app/[slug]"], allowWrite: ["./app/[slug]"], denyRead: ["./app/[user-id]"], denyWrite: ["~/data/{keys,tokens}", "./a(b)"] } } });
  const bm = c.cfg({ platform: "darwin", trust: true }), bl = c.cfg({ platform: "linux", trust: true });
  assert.deepEqual(bm.allowRead, [join(c.proj, "app", "[slug]"), { glob: join(c.proj, "app", "[slug]") }]);
  assert.deepEqual(bm.allowWrite, [join(c.proj, "app", "[slug]"), { glob: join(c.proj, "app", "[slug]") }]);
  assert.deepEqual(bl.allowRead.sort(), [join(c.proj, "app", "[slug]"), join(c.proj, "app", "s")]);
  assert.deepEqual(bl.allowWrite, [join(c.proj, "app", "[slug]")], "write lists on Linux: the name as it is");
  // "./app/[user-id] covers only the directory with exactly that name, in every list on every platform."
  assert.deepEqual(bm.denyRead, [join(c.proj, "app", "[user-id]")]); assert.deepEqual(bl.denyRead, [join(c.proj, "app", "[user-id]")]);
  // "Braces and parentheses: these are ordinary characters, so ~/data/{keys,tokens} covers one directory named {keys,tokens}"
  assert.deepEqual(bm.denyWrite, [join(c.home, "data", "{keys,tokens}"), join(c.proj, "a(b)")]); assert.deepEqual(bl.denyWrite, bm.denyWrite);
  assert.ok(C.globRegex("/d/{a,b}/(c)").test("/d/{a,b}/(c)") && !C.globRegex("/d/{a,b}").test("/d/a"));
  assert.deepEqual(bl.problems, []); assert.deepEqual(bm.problems, []);
  // A wildcard that matches more than can be looked through is cut, and said.
  const cut = C.pathEntries("/x/**/*.env", { platform: "linux", kind: "read", expand: () => ({ paths: ["/x/a.env"], cut: true }) });
  assert.deepEqual(cut, { entries: ["/x/a.env"], note: "cut" });
  assert.equal(C.expandGlob(join(c.home, "keys", "*"), { most: 2 }).cut, true);
}));

// ── SC8: PERMISSION RULES AND ADDED FOLDERS ───────────────────────────────────────────────────────────────────────────
test("SC8 Edit, Read and WebFetch rules join the sandbox's lists, spelled the rules' way; so do the chat's own rules and added folders", () => withC({}, (c) => {
  // "`Edit` allow and deny rules to allowWrite and denyWrite, `Read` deny rules to denyRead, and `WebFetch(domain:...)` allow
  // and deny rules to the network domain lists."
  // The rules' spelling: "| //path | Absolute path from filesystem root |", "| ~/path | Path from home directory |",
  // "| /path | Path relative to the settings source |", "| path or ./path | Path relative to current directory |";
  // "User settings at ~/.claude/settings.json | ~/.claude/path"; "Project settings at .claude/settings.json | <primary working directory>/path".
  assert.equal(C.rulePath("//Users/alice/secrets/**", { home: "/h", base: "/p", cwd: "/p" }), "/Users/alice/secrets/**");
  assert.equal(C.rulePath("~/Documents/*.pdf", { home: "/h", base: "/p", cwd: "/p" }), "/h/Documents/*.pdf");
  assert.equal(C.rulePath("/src/**/*.ts", { home: "/h", base: "/p", cwd: "/w" }), "/p/src/**/*.ts");
  assert.equal(C.rulePath("*.env", { home: "/h", base: "/p", cwd: "/w" }), "/w/*.env"); assert.equal(C.rulePath("./x", { home: "/h", base: "/p", cwd: "/w" }), "/w/x");
  for (const none of ["!/secrets/ok", "offset:5", "replace_all:true", "*", ""]) assert.equal(C.rulePath(none, { home: "/h", base: "/p", cwd: "/w" }), "", none);
  c.user({ permissions: { allow: ["Edit(//opt/out/**)", "Edit(/drafts)", "WebFetch(domain:Docs.Example.com.)", "Read(~/notes)", "Bash(ls *)", "Edit", "Write(//x)"], deny: ["Edit(~/.zshrc)", "Read(/secrets/**)", "Read(~/.ssh/**)", "WebFetch(domain:*.tracker.example.com)", "Read(!/secrets/ok)", "Read(offset:5)", "WebFetch"] } });
  c.project({ permissions: { allow: ["Edit(/dist/**)", "WebFetch(domain:registry.npmjs.org)"], deny: ["Edit(/vendor/**)", "Read(.env)"] } });
  let s = c.cfg({ trust: true });
  assert.deepEqual(s.allowWrite, ["/opt/out", join(c.home, ".coder", "drafts"), join(c.proj, "dist")], "a user rule's /path is from ~/.coder; a project's from the folder");
  assert.deepEqual(s.denyWrite, [join(c.home, ".zshrc"), join(c.proj, "vendor")]);
  assert.deepEqual(s.denyRead, [join(c.home, ".coder", "secrets"), join(c.home, ".ssh"), join(c.proj, ".env")], "a Read allow rule adds nothing; a `!` rule and a rule on an input name no path");
  assert.deepEqual(s.allowedDomains, ["docs.example.com", "registry.npmjs.org"]); assert.deepEqual(s.deniedDomains, ["*.tracker.example.com"]);
  assert.deepEqual(s.problems, []);
  // Untrusted: the project's allow rules wait, its deny rules count (Coder's existing gate).
  s = c.cfg();
  assert.deepEqual(s.allowWrite, ["/opt/out", join(c.home, ".coder", "drafts")]); assert.deepEqual(s.allowedDomains, ["docs.example.com"]);
  assert.deepEqual(s.denyWrite, [join(c.home, ".zshrc"), join(c.proj, "vendor")]);
  assert.deepEqual(s.ignored, [{ key: "permissions.allow", from: "project", why: "this folder's settings are not trusted yet, and this would loosen the sandbox" }]);
  // The chat's own rules (the Permission rules page; a `/path` there is from the chat's folder: "CLI flags or session rules |
  // <primary working directory>/path"), one set or several, and its added folders.
  c.user({}); c.project({});
  s = c.cfg({ rules: [{ allow: ["Edit(/gen/**)", "WebFetch(domain:api.example.com)"], deny: ["Read(//etc/shadow)"] }, { allow: ["Edit(~/scratch)"] }, null], extraDirs: [join(c.top, "other"), "relative-is-skipped"] });
  assert.deepEqual(s.allowWrite, [join(c.proj, "gen"), join(c.home, "scratch")]); assert.deepEqual(s.denyRead, ["/etc/shadow"]);
  assert.deepEqual(s.allowedDomains, ["api.example.com"]); assert.deepEqual(s.listFrom.allowedDomains, { "api.example.com": ["rules"] });
  // "By default they can write to the working directory, the per-user temp directory, and directories you add with --add-dir,
  // /add-dir, or permissions.additionalDirectories": the chat's added folders are in `dirs`, which the engine makes writable.
  assert.deepEqual(s.dirs, [join(c.top, "other")]);
  assert.ok(SB.writableOf(s, c.proj, "/tmp/t").includes(join(c.top, "other")));
  // What a turn gives (setSandboxContext) is used when nothing is passed; the added folders are read as they are at each command.
  const added = [];
  C.setSandboxContext(c.proj, { trust: true, rules: { allow: ["Edit(//srv/out)"] }, extraDirs: added, scrub: false });
  c.project({ sandbox: { enabled: true, autoAllowBashIfSandboxed: true } });
  s = C.sandboxConfig({ home: c.home, folder: c.proj, platform: "linux" });
  assert.deepEqual([s.autoAllow, s.allowWrite, s.dirs], [true, ["/srv/out"], []]);
  added.push("/srv/later");
  assert.deepEqual(SB.sandboxSettings({ home: c.home, folder: c.proj }).dirs, ["/srv/later"], "the engine's own call sees them too");
  assert.equal(C.sandboxConfig({ home: c.home, folder: c.proj, trust: false }).autoAllow, false, "what is passed wins over what the turn gave");
  C.setSandboxContext(c.proj, null); assert.equal(C.sandboxContext(c.proj), null);
  // Wildcards in rules: macOS takes them; Linux says an Edit rule's wildcard does not work for sandboxed commands ("warns about
  // Edit permission rules that contain a wildcard other than a trailing /**").
  c.project({}); c.user({ sandbox: { enabled: true }, permissions: { allow: ["Edit(/src/**/*.ts)"], deny: ["Edit(//etc/*.conf)"] } });
  assert.deepEqual(c.cfg({ platform: "darwin" }).allowWrite, [{ glob: join(c.home, ".coder", "src", "**", "*.ts") }]);
  const lin = c.cfg({ platform: "linux" });
  assert.equal(lin.problems.length, 2); assert.match(lin.problems[0].said, /^The rule Edit\(\/src\/\*\*\/\*\.ts\) in your ~\/\.coder\/settings\.json: a wildcard does not work/);
  // A WebFetch wildcard the site lists cannot hold: an allow adds nothing; a deny is said, since commands are not held by it.
  c.user({ sandbox: { enabled: true }, permissions: { allow: ["WebFetch(domain:*)", "WebFetch(domain:example.*)"], deny: ["WebFetch(domain:example.*)"] } });
  s = c.cfg();
  assert.deepEqual([s.allowedDomains, s.deniedDomains], [[], []]); assert.equal(s.ignored.length, 2); assert.equal(s.problems.length, 1); assert.match(s.problems[0].said, /sandboxed commands are not held by it/);
}));

// ── SC9: SITE LISTS ───────────────────────────────────────────────────────────────────────────────────────────────────
test("SC9 site lists: lower case, ports, a trailing dot, IPv6 in brackets, and an unclear entry never widens the allowed list", () => withC({}, (c) => {
  const E = (x, k) => C.domainEntries(x, k).entries;
  assert.deepEqual(E("GitHub.com"), ["github.com"]); assert.deepEqual(E("*.NPMJS.org"), ["*.npmjs.org"]);
  // "an optional :port suffix limits an entry to one port"; "each a domain, wildcard pattern, or IP literal"
  assert.deepEqual(E("api.example.com:443"), ["api.example.com:443"]); assert.deepEqual(E("10.1.2.3"), ["10.1.2.3"]); assert.deepEqual(E("10.1.2.3:8080"), ["10.1.2.3:8080"]);
  // "An entry written with the trailing dot that marks a fully qualified domain name, such as example.com., blocks the same connections as example.com."
  assert.deepEqual(E("example.com.", "deny"), ["example.com"]); assert.deepEqual(E("example.com.:443", "deny"), ["example.com:443"]); assert.deepEqual(E("example.com."), ["example.com"]);
  // "Write IPv6 literals bracketed, with an optional port: "[::1]" allows every port and "[::1]:443" one port."
  assert.deepEqual(E("[2001:db8::1]"), ["[2001:db8::1]"]); assert.deepEqual(E("[2001:db8::1]:443"), ["[2001:db8::1]:443"]); assert.deepEqual(E("[2001:DB8::1]:443", "deny"), ["[2001:db8::1]:443"]);
  // "An unbracketed entry such as ::1:443 is ambiguous ... Deny lists: Claude Code denies every reading the entry parses as"
  assert.deepEqual(E("2001:db8::1:443", "deny"), ["[2001:db8::1:443]", "[2001:db8::1]:443"]);
  // "Allow lists: Claude Code never allows more than you wrote. It rewrites an ambiguous entry to its host-and-port reading when
  // that reading parses cleanly, and may drop the entry entirely rather than widen the allowlist"
  assert.deepEqual(E("2001:db8::1:443", "allow"), ["[2001:db8::1]:443"]);
  assert.deepEqual(E("2001:db8::abcd", "allow"), ["[2001:db8::abcd]"], "one reading only: put in brackets");
  // "For an entry with no parseable reading, Claude Code blocks nothing"
  for (const bad of ["not a host", "http://example.com", "example.com/path", "*", "a.*.com", "exa*mple.com", "example.com:0", "example.com:70000", "zz:zz:zz", ""]) { assert.deepEqual(E(bad, "deny"), [], bad); assert.deepEqual(E(bad, "allow"), [], bad); }
  // An allowed entry that names loopback or an address under another spelling is dropped; the same entry still denies.
  for (const odd of ["[::ffff:127.0.0.1]", "0.0.0.0", "[::]", "[2001:0db8::0001]"]) { assert.deepEqual(E(odd, "allow"), [], odd); assert.equal(E(odd, "deny").length, 1, odd); }
  // In the files: bad entries are skipped and said; good ones kept; both lists.
  c.user({ sandbox: { enabled: true, network: { allowedDomains: ["GitHub.com.", "http://x.example.com", "2001:db8::1:443", 7], deniedDomains: ["Evil.Example.com.", "2001:db8::1:443", "nope nope"] } } });
  const s = c.cfg();
  assert.deepEqual(s.allowedDomains, ["github.com", "[2001:db8::1]:443"]); assert.deepEqual(s.deniedDomains, ["evil.example.com", "[2001:db8::1:443]", "[2001:db8::1]:443"]);
  assert.deepEqual(keysOf(s.problems).sort(), ["sandbox.network.allowedDomains", "sandbox.network.allowedDomains", "sandbox.network.deniedDomains"]);
  assert.ok(s.problems.some((p) => /has "http:\/\/x\.example\.com", but it is not a site name[^]*so it is skipped\.$/.test(p.said)));
}));

// ── SC10: BAD VALUES ──────────────────────────────────────────────────────────────────────────────────────────────────
test("SC10 a value Coder can't use is left at its default and said in a plain sentence that names the key, the value and the file", () => withC({}, (c) => {
  const bad = (sandbox, key, rx, where = c.user) => { c.user({}); c.project({}); c.local({}); where({ sandbox }); const s = c.cfg({ trust: true }); const p = s.problems.filter((x) => x.key === key); assert.equal(p.length, 1, key + ": " + JSON.stringify(s.problems)); assert.match(p[0].said, rx, key); return s; };
  // Every on/off key with a value that is neither.
  for (const [key, name, dflt] of [["enabled", "enabled", false], ["failIfUnavailable", "failIfUnavailable", false], ["autoAllowBashIfSandboxed", "autoAllow", false], ["allowUnsandboxedCommands", "allowUnsandboxed", true], ["enableWeakerNestedSandbox", "weakerNested", false], ["enableWeakerNetworkIsolation", "weakerNetwork", false], ["allowAppleEvents", "allowAppleEvents", false], ["allowNestedUserNamespaces", "allowNestedUserns", false]]) {
    const s = bad({ [key]: "yes" }, "sandbox." + key, new RegExp("^sandbox\\." + key + " is set to \"yes\" in your ~/\\.coder/settings\\.json, which is neither true nor false, so it is ignored\\.$"));
    assert.equal(s[name], dflt, key); assert.equal(s.sources[name], undefined);
  }
  for (const [part, key, name] of [["filesystem", "disabled", "fsDisabled"], ["network", "strictAllowlist", "strictAllowlist"], ["network", "allowLocalBinding", "allowLocalBinding"], ["network", "allowAllUnixSockets", "allowAllUnixSockets"]]) {
    assert.equal(bad({ [part]: { [key]: 1 } }, "sandbox." + part + "." + key, /is set to 1 in your ~\/\.coder\/settings\.json, which is neither true nor false/)[name], false);
  }
  // Every list with a value that is not a list, or an entry that is not text.
  for (const [path, name] of [["excludedCommands", "excludedCommands"], ["filesystem.allowWrite", "allowWrite"], ["filesystem.denyWrite", "denyWrite"], ["filesystem.denyRead", "denyRead"], ["filesystem.allowRead", "allowRead"], ["network.allowedDomains", "allowedDomains"], ["network.deniedDomains", "deniedDomains"], ["network.allowUnixSockets", "allowUnixSockets"], ["network.allowMachLookup", "allowMachLookup"]]) {
    const [a, b] = path.split(".");
    const wrap = (v) => (b ? { [a]: { [b]: v } } : { [a]: v });
    assert.deepEqual(bad(wrap("/tmp"), "sandbox." + path, /is set to "\/tmp" in your ~\/\.coder\/settings\.json, which is not a list, so it is ignored\.$/)[name], [], path);
    const s = bad(wrap([5, null, name === "allowedDomains" || name === "deniedDomains" ? "ok.example.com" : name === "allowMachLookup" ? "com.x" : "/ok"]), "sandbox." + path, /has 2 entries that are not text/);
    assert.equal(s[name].length, 1, path + " keeps the good entry");
  }
  bad({ ignoreViolations: ["x"] }, "sandbox.ignoreViolations", /is not a list of commands with what to ignore for each/);
  bad({ filesystem: "open" }, "sandbox.filesystem", /sandbox\.filesystem is set to "open"[^]*not a block of settings/);
  bad({ network: [] }, "sandbox.network", /not a block of settings/);
  bad({ credentials: 3 }, "sandbox.credentials", /not a block of settings/);
  bad({ credentials: { files: "~/.ssh" } }, "sandbox.credentials.files", /which is not a list/);
  bad({ credentials: { files: [{ path: "~/.ssh" }] } }, "sandbox.credentials.files", /which is not \{ "path": …, "mode": "deny" \}, so it is skipped/);
  bad({ credentials: { envVars: [{ name: "BAD NAME", mode: "deny" }] } }, "sandbox.credentials.envVars", /which is not \{ "name": …, "mode": "deny" \}/);
  bad({ credentials: { envVars: [{ name: "OK", mode: "hide" }] } }, "sandbox.credentials.envVars", /so it is skipped/);
  // The file is named as the person knows it, whichever of the three it is.
  bad({ enabled: 0 }, "sandbox.enabled", /in this project's \.coder\/settings\.json, which/, c.project);
  bad({ enabled: 0 }, "sandbox.enabled", /in this project's \.coder\/settings\.local\.json, which/, c.local);
  // The whole block is not a block.
  c.user({ sandbox: true }); c.project({}); c.local({});
  assert.match(c.cfg().problems[0].said, /^sandbox is set to true in your ~\/\.coder\/settings\.json, which is not a block of settings, so it is ignored\.$/);
  // A settings file that is not JSON, with a sandbox block in it: "a user, project, or local file has invalid JSON ... continue
  // without the broken settings". Said, since the sandbox it asked for is then off.
  c.user('{ "sandbox": { "enabled": true, } }');
  let s = c.cfg();
  assert.equal(s.enabled, false); assert.match(s.problems[0].said, /^Your ~\/\.coder\/settings\.json could not be read as JSON \(.+\), so its sandbox settings are not used\.$/);
  c.user('{ "model": oops }'); assert.deepEqual(c.cfg().problems, [], "a broken file with no sandbox block is not this module's to report");
  // What the chat is told: only while the sandbox is on, or when the value that turns it on is the wrong one.
  c.user({ sandbox: { enabled: false, autoAllowBashIfSandboxed: "yes" } }); assert.deepEqual(C.sandboxNotes(c.cfg()), []);
  c.user({ sandbox: { enabled: true, autoAllowBashIfSandboxed: "yes" } });
  assert.deepEqual(C.sandboxNotes(c.cfg()), ['Sandbox settings: sandbox.autoAllowBashIfSandboxed is set to "yes" in your ~/.coder/settings.json, which is neither true nor false, so it is ignored.']);
  c.user({ sandbox: { enabled: "on" } }); assert.equal(C.sandboxNotes(c.cfg()).length, 1);
  // Nothing the chat is told names the reference app (owner rule, 2026-11-30).
  c.user({ sandbox: { enabled: true, autoAllowBashIfSandboxed: 2, excludedCommands: 3, filesystem: { allowWrite: ["./x/*"], denyRead: ["/**/a"] }, network: { allowedDomains: ["bad host"] }, credentials: { envVars: [{ name: "T", mode: "mask" }] } }, permissions: { allow: ["Edit(/a/*)"], deny: ["WebFetch(domain:a.*)"] } });
  s = c.cfg();
  assert.ok(s.problems.length >= 8, JSON.stringify(s.problems));
  for (const p of s.problems) assert.doesNotMatch(p.said.replace(/~\/\.coder\//g, ""), /claude|anthropic/i, p.said);
}));

// ── SC11: SAVING A SWITCH ─────────────────────────────────────────────────────────────────────────────────────────────
test("SC11 a switch is saved to the project's .coder/settings.local.json, the rest of the file kept; a save that can't be made says why and changes nothing", () => withC({}, (c) => {
  const file = join(c.proj, ".coder", "settings.local.json");
  const save = (choice, o = {}) => C.saveSandboxChoice({ folder: c.proj, home: c.home, choice, env: { PATH: process.env.PATH }, ...o });
  // "When you select a mode in the panel, Claude Code saves it to your project's local settings at .claude/settings.local.json"
  rmSync(join(c.proj, ".coder"), { recursive: true });
  let r = save({ enabled: true, autoAllow: true });
  assert.deepEqual(r, { ok: true, file, gitignore: "none" }, "no git repository here: nothing to keep out of commits");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { sandbox: { enabled: true, autoAllowBashIfSandboxed: true } });
  assert.deepEqual([c.cfg().enabled, c.cfg().autoAllow, c.cfg().sources.enabled], [true, true, "local"], "and it is in effect at the next read, with no trust tick: the file is the person's own");
  // The rest of the file stays: other keys, other sandbox keys, the permission rules.
  c.local({ model: "x", permissions: { allow: ["Bash(ls *)"] }, sandbox: { enabled: true, excludedCommands: ["docker *"], network: { deniedDomains: ["a.example.com"], allowedDomains: ["old.example.com"] } } });
  r = save({ enabled: false, allowUnsandboxed: false, allowedDomains: ["GitHub.com.", "*.npmjs.org", "github.com"] });
  assert.equal(r.ok, true);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { model: "x", permissions: { allow: ["Bash(ls *)"] }, sandbox: { enabled: false, excludedCommands: ["docker *"], network: { deniedDomains: ["a.example.com"], allowedDomains: ["github.com", "*.npmjs.org"] }, allowUnsandboxedCommands: false } });
  assert.match(readFileSync(file, "utf8"), /^\{\n  "model"/, "written for a person to read");
  // Wrong values are refused before anything is written.
  const before = readFileSync(file, "utf8");
  for (const [choice, rx] of [[{ enabled: "yes" }, /enabled must be true or false/], [{ allowedDomains: "github.com" }, /must be a list/], [{ allowedDomains: ["ok.example.com", "http://bad"] }, /"http:\/\/bad" can't be an allowed site/], [null, /nothing to save/]]) { r = save(choice); assert.equal(r.ok, false); assert.match(r.said, /^Sandbox settings not changed: /); assert.match(r.said, rx); }
  assert.equal(readFileSync(file, "utf8"), before);
  // "If the reason begins with `Invalid JSON syntax in settings file`, correct the JSON in your project's .claude/settings.local.json"
  c.local('{ "sandbox": { "enabled": true, } }');
  r = save({ enabled: false });
  assert.equal(r.ok, false); assert.match(r.said, new RegExp("^Sandbox settings not changed: " + file.replace(/[.\\/]/g, "\\$&") + " couldn't be updated \\(Invalid JSON syntax in settings file: .+\\)\\. Correct the JSON in that file, then try again\\.$"));
  assert.equal(readFileSync(file, "utf8"), '{ "sandbox": { "enabled": true, } }', "the broken file is left for the person to fix");
  c.local({ sandbox: "on" }); assert.match(save({ enabled: true }).said, /Invalid JSON syntax in settings file: "sandbox" is not a block of settings/);
  // "✗ Sandbox settings not changed: /home/you/project/.claude/settings.local.json couldn't be updated (EACCES). Start Claude
  // Code in a project directory you can write to." A folder that can't be written, for real: .claude is a file.
  rmSync(join(c.proj, ".coder"), { recursive: true }); writeFileSync(join(c.proj, ".coder"), "not a folder");
  r = save({ enabled: true });
  assert.equal(r.ok, false); assert.match(r.said, /couldn't be updated \((ENOTDIR|EEXIST)\)\. Choose a project folder you can write to\.$/);
  rmSync(join(c.proj, ".coder")); mkdirSync(join(c.proj, ".coder"));
  // A read-only file (not as root, which may write anything).
  if (typeof process.getuid === "function" && process.getuid() !== 0) {
    c.local({ sandbox: { enabled: false } }); chmodSync(file, 0o444);
    r = save({ enabled: true });
    assert.equal(r.ok, false); assert.match(r.said, /couldn't be updated \(EACCES\)/); assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { sandbox: { enabled: false } });
    chmodSync(file, 0o644);
  } else console.log("# SC11: the read-only file case is skipped as root (root may write a read-only file); the unwritable-folder case above ran");
  // "A `false` in your user settings ... holds even when a project's settings set `true`": saving `true` here would change
  // nothing, so it is refused in the reference app's words.
  c.user({ sandbox: { allowUnsandboxedCommands: false } }); c.local({});
  assert.deepEqual(save({ allowUnsandboxed: true }), { ok: false, said: "Sandbox settings can't be changed here. Higher-priority settings override them." });
  assert.equal(save({ allowUnsandboxed: false }).ok, true, "tightening is always possible");
}));
test("SC11c removing the last allowed site leaves no empty key behind; everything else in the file stays as the person wrote it", () => withC({}, (c) => {
  const file = join(c.proj, ".coder", "settings.local.json");
  const save = (choice) => C.saveSandboxChoice({ folder: c.proj, home: c.home, choice, env: { PATH: process.env.PATH } });
  const read = () => JSON.parse(readFileSync(file, "utf8"));
  // The live test's case (2026-12-05): one site added, then removed. `network` held only the list, so it goes too.
  c.local({ sandbox: { enabled: true, autoAllowBashIfSandboxed: false, allowUnsandboxedCommands: true } });
  assert.equal(save({ allowedDomains: ["example.org"] }).ok, true);
  assert.deepEqual(read().sandbox.network, { allowedDomains: ["example.org"] });
  assert.equal(save({ allowedDomains: [] }).ok, true);
  assert.deepEqual(read(), { sandbox: { enabled: true, autoAllowBashIfSandboxed: false, allowUnsandboxedCommands: true } });
  assert.doesNotMatch(readFileSync(file, "utf8"), /network|allowedDomains/);
  assert.deepEqual(c.cfg().allowedDomains, [], "and it reads back as no sites");
  // `network` holds something else of the person's: only the empty list goes.
  c.local({ model: "x", permissions: { allow: ["Bash(ls *)"] }, sandbox: { enabled: true, excludedCommands: ["docker *"], network: { deniedDomains: ["a.example.com"], allowedDomains: ["old.example.com"], allowLocalBinding: true }, filesystem: { allowWrite: [] } } });
  assert.equal(save({ allowedDomains: [] }).ok, true);
  assert.deepEqual(read(), { model: "x", permissions: { allow: ["Bash(ls *)"] }, sandbox: { enabled: true, excludedCommands: ["docker *"], network: { deniedDomains: ["a.example.com"], allowLocalBinding: true }, filesystem: { allowWrite: [] } } }, "an empty list the person wrote elsewhere is theirs and stays");
  assert.deepEqual(Object.keys(read().sandbox), ["enabled", "excludedCommands", "network", "filesystem"], "in the order they wrote them");
  // A save that is not about the sites touches no list: an empty one the person wrote stays.
  c.local({ sandbox: { network: { allowedDomains: [] } } });
  assert.equal(save({ enabled: true }).ok, true);
  assert.deepEqual(read(), { sandbox: { network: { allowedDomains: [] }, enabled: true } });
  // No file yet and no sites: no `network` is made.
  rmSync(file);
  assert.equal(save({ allowedDomains: [] }).ok, true);
  assert.deepEqual(read(), { sandbox: {} });
}));
test("SC11b saving in a git repository keeps the local file out of commits: the line goes in the person's global git ignore file, once", () => withC({}, (c) => {
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1" };
  const save = (o = {}) => C.saveSandboxChoice({ folder: c.proj, home: c.home, choice: { enabled: true }, env, ...o });
  git(c.proj, c.home, "init", "-q");
  // "it adds **/.claude/settings.local.json to your global git excludes file ... otherwise it's $XDG_CONFIG_HOME/git/ignore, or
  // ~/.config/git/ignore when XDG_CONFIG_HOME is unset."
  assert.equal(C.globalIgnoreFile({ home: c.home, env }), join(c.home, ".config", "git", "ignore"));
  assert.equal(save().gitignore, "added");
  assert.equal(readFileSync(join(c.home, ".config", "git", "ignore"), "utf8"), "**/.coder/settings.local.json\n");
  assert.equal(git(c.proj, c.home, "status", "--porcelain", "--untracked-files=all").includes("settings.local.json"), false, "git no longer offers the file");
  assert.equal(save().gitignore, "already"); assert.equal(readFileSync(join(c.home, ".config", "git", "ignore"), "utf8"), "**/.coder/settings.local.json\n", "not added twice");
  // "That file is core.excludesFile when your global git config sets it to an absolute or ~-prefixed path"
  rmSync(join(c.home, ".config"), { recursive: true });
  writeFileSync(join(c.home, ".gitconfig"), "[core]\n\texcludesFile = ~/my-ignore\n"); writeFileSync(join(c.home, "my-ignore"), "*.log");
  assert.equal(C.globalIgnoreFile({ home: c.home, env }), join(c.home, "my-ignore"));
  assert.equal(save().gitignore, "added"); assert.equal(readFileSync(join(c.home, "my-ignore"), "utf8"), "*.log\n**/.coder/settings.local.json\n", "the person's own lines are kept");
  assert.equal(existsSync(join(c.home, ".config")), false);
  // $XDG_CONFIG_HOME, when the git config names no file.
  rmSync(join(c.home, ".gitconfig"));
  assert.equal(C.globalIgnoreFile({ home: c.home, env: { ...env, XDG_CONFIG_HOME: join(c.top, "xdg") } }), join(c.top, "xdg", "git", "ignore"));
  // A repository that already ignores it: nothing is added.
  writeFileSync(join(c.proj, ".gitignore"), ".coder/settings.local.json\n");
  assert.equal(save({ env: { ...env, XDG_CONFIG_HOME: join(c.top, "xdg2") } }).gitignore, "already"); assert.equal(existsSync(join(c.top, "xdg2")), false);
}));

// ── SC12: THROUGH THE REAL LOCAL RUNNER ───────────────────────────────────────────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
async function runner(c, answer) {
  const sent = [];
  const send = async (req) => { sent.push(req); return answer(req, sent.length); };
  return RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: { PATH: c.bin + ":/usr/bin:/bin" }, env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/wrong", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
}
async function turn(r, body) {
  const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 600 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + body.project + "&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
  return st;
}
test("SC12 in a real local chat: the chat's rules, its added folders and the trust tick reach the sandboxed command; a bad sandbox value is said in the chat once", async () => {
  const c = computer({ user: { sandbox: { enabled: true, autoAllowBashIfSandboxed: "yes" } } });
  try {
    const out = join(c.home, "rule-out"), added = join(c.home, "added"), shared = join(c.home, "shared-out");
    for (const d of [out, added, shared]) mkdirSync(d);
    c.project({ sandbox: { filesystem: { allowWrite: ["~/shared-out"] } } });
    // A stand-in bwrap first on PATH: it records its arguments and runs what follows "--" (as SB6 does).
    const rec = join(c.top, "bwrap-args.txt");
    writeFileSync(join(c.bin, "bwrap"), "#!/bin/bash\nprintf '%s\\n' \"$@\" > " + JSON.stringify(rec) + "\nwhile [ \"$1\" != \"--\" ]; do shift; done; shift; exec \"$@\"\n");
    chmodSync(join(c.bin, "bwrap"), 0o755);
    const r = await runner(c, (req) => (req.messages[req.messages.length - 1].role !== "tool" && (req.tools || []).length ? callTool("bash", { command: "echo inside=$CODER_SANDBOX" }) : say("Done."))); // (by the conversation, not the count: a side question shifted it)
    const rules = { allow: ["Edit(//" + out.slice(1) + "/**)"], dirs: [added], trust: false };
    const st = await turn(r, { text: "run it", mode: "bypassPermissions", allowBypass: true, project: "local-sc12", rules });
    assert.match(st.events.filter((e) => e.type === "result").map((e) => String(e.output || "")).join("\n"), /inside=1/);
    const args = () => readFileSync(rec, "utf8").split("\n").join(" ");
    assert.ok(args().includes("--bind " + out + " " + out), "a folder an Edit allow rule names is writable inside the sandbox: " + args());
    assert.ok(args().includes("--bind " + added + " " + added), "so is a folder added to the chat");
    assert.equal(args().includes(shared), false, "the project's own allowWrite waits for the trust tick");
    // Said once, in plain words, as a note in the chat.
    const notes = (s) => s.events.filter((e) => e.type === "note" && /^Sandbox settings: /.test(String(e.text || ""))).map((e) => e.text);
    assert.deepEqual(notes(st), ['Sandbox settings: sandbox.autoAllowBashIfSandboxed is set to "yes" in your ~/.coder/settings.json, which is neither true nor false, so it is ignored.']);
    // The next turn, with the tick on: the project's entry counts, and the note is not said again.
    const st2 = await turn(r, { text: "again", mode: "bypassPermissions", allowBypass: true, project: "local-sc12", rules: { ...rules, trust: true } });
    assert.ok(args().includes("--bind " + shared + " " + shared), "trusted: " + args());
    assert.deepEqual(notes(st2), [], "not said a second time");
    assert.equal(r.sandbox.status().cfg.sources.enabled, "user");
    r.close();
  } finally { c.done(); }
});
