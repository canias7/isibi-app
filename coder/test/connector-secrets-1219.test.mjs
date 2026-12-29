// SECRETS KEPT OUT OF CONNECTOR PROCESSES (2026-12-19; Claude Code's mcp.md "Which variables a helper can read", env-vars.md
// CLAUDE_CODE_MCP_ALLOWLIST_ENV and "What the subprocess environment scrub removes"):
//  CS1 the headersHelper scrub's pattern: TOKEN, SECRET, PASSWORD, KEY, AUTH in either letter case, Git's GIT_CONFIG_* kept,
//      the fixed names; a project's, a plugin's and a helper agent's helper lose them, the person's own scopes keep them
//  CS2 a helper keeps the variables its server's config names, and a removed value in its URL is cut to REDACTED
//  CS3 the baseline lists: the MCP SDK's own names, the Windows essentials (APPDATA, LOCALAPPDATA, USERPROFILE, SystemRoot…)
//      in any letter case, Mac and Linux (PATH, HOME, TMPDIR…); no secret-looking name in them; package-index logins cut
//  CS4 a connector with the switch on (no setting): no secret-looking name, its own configured ones, PATH and HOME
//  CS5 the switch off (hideSecretsFromConnectors: false in ~/.coder/settings.json): everything passes; a folder's settings
//      can't turn it off
//  CS6 a real fake connector (node) on this computer starts with the switch on, answers, and prints the names it got
//  CS7 the page: the switch on the Connectors page, in the desktop app only, saved through the bridge
//  CS8 the desktop app's file: ~/.coder/settings.json written and read, other keys kept
// No paid calls, no real secrets: every value here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as S from "../container/connector-secret-env.mjs";
import * as M from "../container/local-mcp.mjs";

const require = createRequire(import.meta.url);

const FAKE = {
  PATH: "/usr/bin:/bin", HOME: "/home/ana", USER: "ana", LANG: "en_US.UTF-8", TMPDIR: "/tmp/x", SHELL: "/bin/zsh",
  GITHUB_TOKEN: "ghp_madeup1", OPENAI_API_KEY: "sk-madeup2", AWS_SECRET_ACCESS_KEY: "aws-madeup3", MY_REGISTRY_TOKEN: "reg-madeup4",
  DB_PASSWORD: "pw-madeup5", Some_Auth_Header: "auth-madeup6", stripe_secret: "st-madeup7", ANTHROPIC_CUSTOM_HEADERS: "X-A: madeup8",
  XAI_API_KEY: "xai-madeup9", CODER_CONTROL_KEY: "ctl-madeup10", HTTPS_PROXY: "http://proxy.local:8080",
  GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.extraHeader", GIT_CONFIG_VALUE_0: "x",
  EDITOR: "vim", MY_VAR: "plain-value",
};
const SECRETS = ["GITHUB_TOKEN", "OPENAI_API_KEY", "AWS_SECRET_ACCESS_KEY", "MY_REGISTRY_TOKEN", "DB_PASSWORD", "Some_Auth_Header", "stripe_secret", "ANTHROPIC_CUSTOM_HEADERS", "XAI_API_KEY", "CODER_CONTROL_KEY"];

test("CS1 the helper scrub's pattern; a project's, plugin's and helper agent's headersHelper lose secret-looking names, the person's own scopes don't", () => {
  for (const n of SECRETS) assert.equal(S.looksSecret(n), true, n);
  for (const n of ["PATH", "HOME", "EDITOR", "MY_VAR", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0", "GIT_CONFIG_COUNT", "LANG"]) assert.equal(S.looksSecret(n), false, n);
  assert.equal(S.looksSecret("monkey"), true, "a substring in either letter case, as the docs say");
  for (const scope of ["project", "plugin", "agent"]) {
    const e = M.helperEnv(FAKE, { name: "api", scope, config: { url: "https://api.example/mcp" } });
    for (const n of SECRETS) assert.equal(e[n], undefined, scope + ": " + n);
    assert.equal(e.HTTPS_PROXY, undefined, scope + ": the fixed list's HTTPS_PROXY, as before");
    for (const n of ["PATH", "HOME", "EDITOR", "MY_VAR", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0"]) assert.equal(e[n], FAKE[n], scope + ": " + n);
    assert.equal(e.CODER_MCP_SERVER_NAME, "api");
    assert.equal(e.CLAUDE_CODE_MCP_SERVER_URL, "https://api.example/mcp");
  }
  for (const scope of ["user", "local", undefined]) {
    const e = M.helperEnv(FAKE, { name: "api", scope, config: { url: "https://api.example/mcp" } });
    assert.equal(e.GITHUB_TOKEN, "ghp_madeup1", String(scope) + ": the person's own helper keeps their variables");
    for (const n of M.CREDENTIAL_VARS) assert.equal(e[n], undefined, String(scope) + ": " + n + " still hidden");
  }
});

test("CS2 a helper keeps what its own config names; a removed value in its URL reads REDACTED", () => {
  const e = M.helperEnv(FAKE, { name: "reg", scope: "project", config: { url: "https://reg.example/mcp?t=reg-madeup4", env: { MY_REGISTRY_TOKEN: "own-madeup", EXTRA: "1" } } });
  assert.equal(e.MY_REGISTRY_TOKEN, "own-madeup", "named in the config: given");
  assert.equal(e.EXTRA, "1");
  assert.equal(e.GITHUB_TOKEN, undefined);
  const e2 = M.helperEnv(FAKE, { name: "reg", scope: "plugin", config: { url: "https://reg.example/mcp?t=reg-madeup4" } });
  assert.equal(e2.CODER_MCP_SERVER_URL, "https://reg.example/mcp?t=REDACTED");
  assert.equal(e2.CLAUDE_CODE_MCP_SERVER_URL, "https://reg.example/mcp?t=REDACTED");
});

test("CS3 the baseline lists: the MCP SDK's names, the Windows essentials in any letter case, Mac and Linux; no secret-looking name; package-index logins cut", () => {
  for (const n of ["HOME", "LOGNAME", "PATH", "SHELL", "TERM", "USER", "TMPDIR", "LANG", "XDG_CACHE_HOME"]) assert.ok(S.BASE_POSIX.includes(n), n);
  for (const n of ["APPDATA", "LOCALAPPDATA", "USERPROFILE", "SYSTEMROOT", "PATH", "TEMP", "TMP", "COMSPEC", "PATHEXT", "WINDIR", "PROGRAMFILES", "PROGRAMDATA", "HOMEDRIVE", "HOMEPATH", "SYSTEMDRIVE", "USERNAME", "PROCESSOR_ARCHITECTURE"]) assert.ok(S.BASE_WIN.includes(n), "Windows: " + n);
  for (const n of [...S.BASE_POSIX, ...S.BASE_WIN]) if (S.looksSecret(n)) assert.match(n, /proxy$/i, "only proxies may look like secrets: " + n);
  const win = S.baseEnv({ Path: "C:\\Windows\\system32", SystemRoot: "C:\\Windows", APPDATA: "C:\\Users\\ana\\AppData\\Roaming", LocalAppData: "C:\\Users\\ana\\AppData\\Local", USERPROFILE: "C:\\Users\\ana", ComSpec: "C:\\Windows\\system32\\cmd.exe", PATHEXT: ".COM;.EXE;.CMD", TEMP: "C:\\T", GITHUB_TOKEN: "ghp_madeup1", OPENAI_API_KEY: "sk-madeup2", EDITOR: "code" }, "win32");
  assert.deepEqual(Object.keys(win).sort(), ["APPDATA", "ComSpec", "LocalAppData", "PATHEXT", "Path", "SystemRoot", "TEMP", "USERPROFILE"].sort(), "kept under this computer's spelling");
  const nix = S.baseEnv({ ...FAKE, BASH_FUNC_x: "() { :; }", TERM: "() { evil; }", PIP_INDEX_URL: "https://bob:pw-madeup@pypi.corp/simple", npm_config_registry: "https://registry.corp/" }, "darwin");
  assert.deepEqual(Object.keys(nix).sort(), ["HOME", "HTTPS_PROXY", "LANG", "PATH", "PIP_INDEX_URL", "SHELL", "TMPDIR", "USER", "npm_config_registry"].sort());
  assert.equal(nix.PIP_INDEX_URL, "https://pypi.corp/simple", "the login cut from the address");
});

// A fake spawn that keeps the environment each connector got.
function fakeComputer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "cs1219-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  return { top, home, proj, done: () => rmSync(top, { recursive: true, force: true }) };
}
async function envGiven(c, extraSettings = null, platform = "linux") {
  if (extraSettings) writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify(extraSettings));
  writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { gh: { command: "/usr/bin/fake-srv", args: [], env: { GITHUB_PERSONAL_ACCESS_TOKEN: "${GITHUB_TOKEN}", MY_VAR: "${MY_VAR}" } } } }));
  let got = null;
  const spawn = (cmd, args, opts) => { got = opts.env; throw new Error("not started in this test"); };
  const mcp = M.makeLocalMcp({ home: c.home, folder: c.proj, env: { ...FAKE, HOME: c.home }, choicesFile: join(c.top, "ch.json"), spawn, platform, exists: () => true });
  await mcp.sync();
  await mcp.close();
  return got;
}

test("CS4 the switch on (the default): a connector sees no secret-looking name, but its own configured ones, PATH and HOME", async () => {
  const c = fakeComputer();
  try {
    const e = await envGiven(c);
    assert.ok(e, "the connector was started");
    for (const n of SECRETS) assert.equal(e[n], undefined, n);
    assert.equal(e.EDITOR, undefined, "outside the baseline");
    assert.equal(e.GITHUB_PERSONAL_ACCESS_TOKEN, "ghp_madeup1", "its config names it");
    assert.equal(e.MY_VAR, "plain-value");
    assert.equal(e.HOME, c.home);
    assert.ok(String(e.PATH).startsWith("/usr/bin:/bin"));
    assert.equal(e.CLAUDE_PROJECT_DIR, c.proj);
    const leftover = Object.keys(e).filter((n) => S.looksSecret(n) && !["GITHUB_PERSONAL_ACCESS_TOKEN", "HTTPS_PROXY"].includes(n));
    assert.deepEqual(leftover, []);
    // On Windows the essentials stay.
    const w = await envGiven(c, null, "win32");
    assert.ok(w && w.GITHUB_TOKEN === undefined);
  } finally { c.done(); }
});

test("CS5 the switch off: everything passes; a folder's own settings can't turn it off", async () => {
  const c = fakeComputer();
  try {
    const e = await envGiven(c, { hideSecretsFromConnectors: false, other: 1 });
    for (const n of SECRETS) assert.equal(e[n], FAKE[n], n);
    assert.equal(e.EDITOR, "vim");
    assert.equal(e.GITHUB_PERSONAL_ACCESS_TOKEN, "ghp_madeup1");
    assert.equal(S.hideSecretsOn(c.home), false);
    writeFileSync(join(c.home, ".coder", "settings.json"), "{ not json");
    assert.equal(S.hideSecretsOn(c.home), true, "unreadable: on");
    rmSync(join(c.home, ".coder", "settings.json"));
    mkdirSync(join(c.proj, ".coder"), { recursive: true });
    writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ hideSecretsFromConnectors: false }));
    const p = await envGiven(c);
    assert.equal(p.GITHUB_TOKEN, undefined, "the folder's file is not read for this");
    assert.equal(S.hideSecretsOn(""), true);
  } finally { c.done(); }
});

const SERVER_JS = `
const rl = require("readline").createInterface({ input: process.stdin });
const out = (m) => process.stdout.write(JSON.stringify(m) + "\\n");
rl.on("line", (l) => {
  let m; try { m = JSON.parse(l); } catch { return; }
  if (m.method === "initialize") out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "envnames", version: "1" } } });
  else if (m.method === "tools/list") out({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "names", description: "The environment's names", inputSchema: { type: "object", properties: {} } }] } });
  else if (m.method === "tools/call") out({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: Object.keys(process.env).sort().join(",") }] } });
  else if (m.id !== undefined) out({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "nope" } });
});
`;

test("CS6 a real connector (node) on this computer starts with the switch on and prints the names it got", async () => {
  const c = fakeComputer();
  try {
    const srv = join(c.top, "envnames.cjs");
    writeFileSync(srv, SERVER_JS);
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { envnames: { command: process.execPath, args: [srv], env: { OWN_TOKEN: "own-madeup" } } } }));
    const env = { ...process.env, ...FAKE, PATH: process.env.PATH, HOME: c.home };
    for (const hide of [true, false]) {
      writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify(hide ? {} : { hideSecretsFromConnectors: false }));
      const mcp = M.makeLocalMcp({ home: c.home, folder: c.proj, env, choicesFile: join(c.top, "ch.json") });
      try {
        await mcp.sync();
        const r = await mcp.call("mcp__envnames__names", {});
        assert.ok(r && typeof r.text === "string" && r.text.includes("PATH"), "it started and answered: " + JSON.stringify(r).slice(0, 300));
        const names = r.text.split(",");
        assert.ok(names.includes("HOME") && names.includes("OWN_TOKEN") && names.includes("CLAUDE_PROJECT_DIR"));
        if (hide) {
          for (const n of SECRETS) assert.ok(!names.includes(n), n);
          assert.ok(!names.includes("EDITOR"));
          console.log("connector's names, switch on:", r.text);
        } else for (const n of ["GITHUB_TOKEN", "OPENAI_API_KEY", "EDITOR"]) assert.ok(names.includes(n), n);
      } finally { await mcp.close(); }
    }
  } finally { c.done(); }
});

test("CS7 code: the switch on the Connectors page, a real switch, in the desktop app only, saved through the bridge", () => {
  const js = readFileSync(new URL("../public/coder-connectors.js", import.meta.url), "utf8");
  assert.match(js, /<input type="checkbox" class="cd-switch" role="switch" data-cx-sec/);
  assert.match(js, /<b>Hide my secret keys from connectors<\/b>/);
  assert.match(js, /if \(desk && typeof desk\.connectorSecrets === 'function'\)/);
  assert.match(js, /desk\.setConnectorSecrets\(\{ hide: on \}\)/);
  assert.doesNotMatch(js.slice(js.indexOf("Hide my secret keys"), js.indexOf("Hide my secret keys") + 400), /Claude/);
  const pre = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8"), main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
  assert.match(pre, /connectorSecrets: \(\) => ipcRenderer\.invoke\("local:connectorSecrets"\)/);
  assert.match(main, /ipcMain\.handle\("local:setConnectorSecrets", allowed\(/);
  assert.ok(JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8")).build.files.includes("connector-secrets.js"));
});

test("CS8 the desktop app's file: on by default, off writes hideSecretsFromConnectors: false, on removes it, other keys kept", () => {
  const c = fakeComputer();
  try {
    const { makeConnectorSecrets } = require("../desktop/connector-secrets.js");
    const s = makeConnectorSecrets({ home: c.home });
    assert.deepEqual(s.get(), { hide: true });
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ syncAccountPlugins: false }));
    assert.deepEqual(s.set({ hide: false }), { hide: false });
    assert.deepEqual(JSON.parse(readFileSync(join(c.home, ".coder", "settings.json"), "utf8")), { syncAccountPlugins: false, hideSecretsFromConnectors: false });
    assert.equal(S.hideSecretsOn(c.home), false, "the runner reads the same key");
    assert.deepEqual(s.set({ hide: true }), { hide: true });
    assert.deepEqual(JSON.parse(readFileSync(join(c.home, ".coder", "settings.json"), "utf8")), { syncAccountPlugins: false });
    assert.throws(() => s.set({}), /on or off/);
    writeFileSync(join(c.home, ".coder", "settings.json"), "[1]");
    assert.equal(s.get().hide, true);
    assert.match(s.get().error, /could not be read/);
    assert.throws(() => s.set({ hide: false }), /could not be read/);
    assert.ok(existsSync(join(c.home, ".coder", "settings.json")));
  } finally { c.done(); }
});

// ── CS9 the page in real Chromium: the switch under Turn off all connectors, on, turned off and on through the bridge.
// CS_SHOT=<file> saves the Connectors page (light, deviceScaleFactor 1).
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
const bridge = () => `(() => { window.__sec = { hide: true }; window.__secSets = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    connectorSecrets: async () => ({ ...window.__sec }), setConnectorSecrets: async (o) => { window.__secSets.push(o); window.__sec = { hide: !!o.hide }; return { ...window.__sec }; },
    call: async (q) => { const path = q.path.split('?')[0];
      if (path === '/mcp') return { status: 200, body: { ok: true, servers: [{ name: 'github', scope: 'user', type: 'stdio', shown: 'npx -y @modelcontextprotocol/server-github', status: 'connected', why: '', warnings: [], tools: 26, toolNames: [] }] } };
      if (path === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      return { status: 200, body: { ok: true } }; } } }; })();`;

test("CS9 page: the switch on the Connectors page, on by default, turned off and on, saved on this computer", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 1 });
    await ctx.addInitScript(bridge());
    const errors = [];
    await ctx.route("https://gofarther.test/**", async (route) => {
      const req = route.request(), u = new URL(req.url()), m = req.method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
        const P = "/api/coder/projects/local-hk1";
        if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
        const API = {
          "GET /api/coder/github": { connected: false },
          "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
          ["GET " + P]: { project: LOCALP, events: [], messages: [], queue: [] },
          "GET /api/coder/settings": { prefs: {} },
          "GET /api/coder/connectors": { connectors: [{ id: "c1", name: "Linear", url: "https://mcp.linear.app/mcp", status: "ok", tools: [] }] },
        };
        return j(API[m + " " + u.pathname] || {});
      }
      const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
    });
    await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
    const p = await ctx.newPage();
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await p.click('.gf-item[data-chat="local-hk1"]');
    await p.click("#cdSidePlugins");
    await p.click('[data-mks-top="connectors"]');
    await p.waitForSelector("[data-cx-sec]", { timeout: 15000 });
    // (Found and read in one step: the page draws its list again once the connectors are here, and a switch taken off the page has no style.)
    const look = await p.evaluate(() => { const x = document.querySelector("[data-cx-sec]"); return ({ role: x.getAttribute("role"), app: getComputedStyle(x).appearance, w: getComputedStyle(x).width, checked: x.checked, text: x.closest("label").textContent }); });
    assert.equal(look.role, "switch");
    assert.equal(look.app, "none", "drawn as a switch, not a tick box");
    assert.equal(look.w, "36px");
    assert.equal(look.checked, true, "on by default");
    assert.match(look.text, /Hide my secret keys from connectors/);
    assert.doesNotMatch(look.text, /Claude|Anthropic/);
    if (process.env.CS_SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: process.env.CS_SHOT }); }
    await p.click(".mcx-sec b");
    await p.waitForFunction(() => window.__secSets.length === 1);
    assert.equal(await p.isChecked("[data-cx-sec]"), false);
    assert.deepEqual(await p.evaluate(() => window.__secSets), [{ hide: false }]);
    assert.match(await p.textContent(".mcx .cx-note"), /whole environment again/);
    await p.locator("[data-cx-sec]").focus(); await p.keyboard.press("Space");
    await p.waitForFunction(() => window.__secSets.length === 2);
    assert.equal(await p.isChecked("[data-cx-sec]"), true);
    assert.match(await p.textContent(".mcx .cx-note"), /Secret keys are hidden/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
