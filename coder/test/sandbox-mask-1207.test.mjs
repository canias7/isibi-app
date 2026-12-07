// SANDBOX CREDENTIAL MASKING (2026-12-07, the owner's word, reversing the 2026-12-05 "not here"; Claude Code's sandboxing.md
// "Mask credentials" and settings-reference.md `sandbox.credentials.*`, `sandbox.network.tlsTerminate`):
//   SM1  settings: mask entries, tlsTerminate, allowPlaintextInject, awsPairs and sigv4 only from the person's own file; an
//        invalid mask entry falls back to deny; deny wins; "TLS termination is unavailable"; injectHosts that can never match.
//   SM2  the masks themselves: whole value, extract, decode jwt with maskClaims, files (copy, extract, fallbacks, no-match),
//        the AWS trio.
//   SM3  the proxy, end to end over a Unix socket and a local HTTPS server: the allowed host receives the real value, a host
//        that is not in injectHosts or not on the list receives the placeholder, an upstream that does not verify gets nothing.
//   SM4  SigV4: AWS's own example signature; re-signing with the real pair; streaming / presigned / SigV4A refused or passed.
//   SM5  the real engine with REAL bubblewrap (skipped where it cannot start): the variable and the file hold placeholders
//        inside the sandbox, and curl through the proxy delivers the real value to the allowed host only.
//   SM6  nothing secret in what is logged or written.
// Only made-up keys are used. No model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, realpathSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { connect as netConnect } from "node:net";
import { connect as tlsConnect, createServer as tlsServer } from "node:tls";
import { sandboxConfig } from "../container/coder-sandbox-config.mjs";
import * as M from "../container/coder-sandbox-mask.mjs";
import { makeAuthority } from "../container/coder-sandbox-certs.mjs";
import * as SB from "../container/coder-local-sandbox.mjs";
import { runBuilt } from "../container/coder-sandbox-selftest.mjs";

const tmp = (n) => realpathSync(mkdtempSync(join(tmpdir(), n + "-")));
const which = (name) => { for (const d of String(process.env.PATH || "").split(delimiter).filter(Boolean)) if (existsSync(join(d, name))) return join(d, name); return ""; };
const FAKE_REAL = "ghp_TESTONLYnotarealtoken0000000000001";
const FAKE_REAL2 = "npm_TESTONLYnotarealtoken000000000002";
const HOME = "/h", PROJ = "/p";
const files = (user, project = null) => (f) => (f === join(HOME, ".claude", "settings.json") ? user : f === join(PROJ, ".claude", "settings.json") ? project : null);
const cfgOf = (user, project) => sandboxConfig({ home: HOME, folder: PROJ, read: files(user, project), trust: true, rules: null, extraDirs: [], platform: "linux" });
const said = (cfg) => cfg.problems.map((p) => p.said).join("\n");

// ── SM1 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SM1a mask entries and the masking keys are read from the person's own file", () => {
  const c = cfgOf({ sandbox: { enabled: true, network: { tlsTerminate: {}, allowedDomains: ["*.github.com", "registry.npmjs.org"] }, credentials: {
    envVars: [{ name: "GH_TOKEN", mode: "mask", injectHosts: ["api.github.com"] }, { name: "NPM_TOKEN", mode: "mask" }, { name: "DATABASE_URL", mode: "mask", extract: "://[^:]+:([^@]+)@", onExtractNoMatch: "deny" }, { name: "SERVICE_JWT", mode: "mask", decode: "jwt", maskClaims: ["api_key"] }],
    files: [{ path: "~/.config/gh/hosts.yml", mode: "mask", extract: "oauth_token:\\s*(\\S+)", maskDuplicates: true, onExtractNoMatch: "deny", injectHosts: ["api.github.com"] }],
    allowPlaintextInject: false, sigv4: { streaming: "passthrough" }, awsPairs: [] } } });
  assert.deepEqual(c.maskEnv.map((e) => e.name), ["GH_TOKEN", "NPM_TOKEN", "DATABASE_URL", "SERVICE_JWT"]);
  assert.deepEqual(c.maskEnv[0].injectHosts, ["api.github.com"]);
  assert.equal(c.maskEnv[1].injectHosts, null, "no injectHosts: every allowed host");
  assert.equal(c.maskFiles[0].path, join(HOME, ".config/gh/hosts.yml"));
  assert.equal(c.maskFiles[0].maskDuplicates, true);
  assert.deepEqual(c.tlsTerminate, {});
  assert.deepEqual(c.sigv4, { streaming: "passthrough" });
  assert.equal(c.denyEnv.length, 0);
  assert.equal(said(c), "", "nothing wrong said");
});

test("SM1b a project's masks, tlsTerminate and the rest are ignored (\"A repository can't switch it on\")", () => {
  const c = cfgOf({ sandbox: { enabled: true } }, { sandbox: { network: { tlsTerminate: {} }, credentials: { envVars: [{ name: "GH_TOKEN", mode: "mask" }], allowPlaintextInject: true, sigv4: { presigned: "passthrough" }, awsPairs: [] } } });
  assert.equal(c.maskEnv.length, 0);
  assert.equal(c.tlsTerminate, null);
  assert.equal(c.allowPlaintextInject, false);
  const keys = c.ignored.map((i) => i.key).join(" ");
  for (const k of ["GH_TOKEN (mask)", "sandbox.network.tlsTerminate", "sandbox.credentials.allowPlaintextInject", "sandbox.credentials.sigv4", "sandbox.credentials.awsPairs"]) assert.ok(keys.includes(k), k);
});

test("SM1c an invalid mask entry is blocked (deny) instead, and each field's rule is said", () => {
  const bad = [
    [{ name: "A", mode: "mask", extract: "no group" }, /no capturing group/],
    [{ name: "B", mode: "mask", extract: "(" }, /not a valid regular expression/],
    [{ name: "C", mode: "mask", maskClaims: ["x"] }, /maskClaims requires decode/],
    [{ name: "D", mode: "mask", decode: "jwt", extract: "(x)" }, /can't be combined/],
    [{ name: "E", mode: "mask", decode: "jwt", onExtractNoMatch: "deny" }, /only onExtractNoMatch "warn"/],
    [{ name: "F", mode: "mask", decode: "base64" }, /decode is not "jwt"/],
    [{ name: "G", mode: "mask", injectHosts: "api.github.com" }, /injectHosts is not a list/],
  ];
  const c = cfgOf({ sandbox: { network: { tlsTerminate: {} }, credentials: { envVars: bad.map((b) => b[0]) } } });
  assert.deepEqual(c.denyEnv, ["A", "B", "C", "D", "E", "F", "G"], "each one denied, not masked");
  assert.equal(c.maskEnv.length, 0);
  for (const [, rx] of bad) assert.match(said(c), rx);
});

test("SM1d deny takes precedence; TLS termination unavailable; injectHosts that never match; pairs checked; sigv4 values", () => {
  const c = cfgOf({ sandbox: { network: { allowedDomains: ["[::1]", "example.com"] }, credentials: { envVars: [{ name: "TOK", mode: "mask", injectHosts: ["[::1]", "elsewhere.com"] }, { name: "X", mode: "mask" }], awsPairs: [{ accessKeyIdVar: "X", secretAccessKeyVar: "NOPE" }], sigv4: { streaming: "allow", bogus: "deny" } } } },
    { sandbox: { credentials: { envVars: [{ name: "X", mode: "deny" }] } } });
  assert.deepEqual(c.maskEnv.map((e) => e.name), ["TOK"], "X is denied by the project, and deny wins");
  assert.ok(c.denyEnv.includes("X"));
  const s = said(c);
  assert.match(s, /TLS termination is unavailable/);
  assert.match(s, /Sandbox credential injectHosts entries can never match their destination: \[::1\]/);
  assert.match(s, /elsewhere\.com in injectHosts, but sandbox\.network\.allowedDomains does not admit it/);
  assert.match(s, /awsPairs has a pair where X is not a whole-value mask entry/);
  assert.match(s, /sigv4\.streaming .* is "allow", which is neither "deny" nor "passthrough"/);
  assert.match(s, /"bogus", which is not streaming, presigned or sigv4a/);
  // (tlsTerminate with only one of its two paths.)
  assert.match(said(cfgOf({ sandbox: { network: { tlsTerminate: { caCertPath: "/x.pem" } } } })), /sets one of caCertPath and caKeyPath without the other/);
  // (The authority's own key is hidden from sandboxed commands.)
  const k = cfgOf({ sandbox: { network: { tlsTerminate: { caCertPath: "/ca/c.pem", caKeyPath: "/ca/k.pem" } } } });
  assert.deepEqual(k.tlsTerminate, { caCertPath: "/ca/c.pem", caKeyPath: "/ca/k.pem" });
  assert.ok(k.denyRead.includes("/ca/k.pem"));
});

// ── SM2 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const jwt = (payload) => "eyJ" + Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url").slice(3) + "." + Buffer.from(JSON.stringify(payload)).toString("base64url") + "." + Buffer.from("TESTONLY-signature-bytes-000").toString("base64url");
const mcfg = (o) => SB.fullConfig({ enabled: true, tlsTerminate: {}, allowedDomains: ["api.github.com"], ...o });

test("SM2a variables: whole value, extract, JWT with maskClaims; one sentinel per session", () => {
  const dir = tmp("sm2a");
  const mk = M.makeMasker({ dataDir: dir, platform: "linux" });
  const token = jwt({ sub: "u1", api_key: "TESTONLY-key", exp: 2000000000 });
  const env = { GH_TOKEN: FAKE_REAL, DATABASE_URL: "postgres://app:TESTONLYpw@db:5432/x", SERVICE_JWT: token, NOMATCH: "plain", OTHER: "kept" };
  const cfg = mcfg({ maskEnv: [{ name: "GH_TOKEN", injectHosts: ["api.github.com"] }, { name: "DATABASE_URL", extract: "://[^:]+:([^@]+)@" }, { name: "SERVICE_JWT", decode: "jwt", maskClaims: ["api_key"] }, { name: "NOMATCH", extract: "x(y)", onExtractNoMatch: "deny" }] });
  const r = mk.prepare(cfg, env);
  assert.match(r.set.GH_TOKEN, /^sbxmask_[0-9a-f]{40}$/);
  assert.match(r.set.DATABASE_URL, /^postgres:\/\/app:sbxmask_[0-9a-f]{40}@db:5432\/x$/);
  const p = M.jwtParts(r.set.SERVICE_JWT);
  assert.ok(p, "still a JWT");
  assert.equal(p.payload.sub, "u1"); assert.equal(p.payload.exp, 2000000000);
  assert.notEqual(p.payload.api_key, "TESTONLY-key");
  assert.deepEqual(r.unset, ["NOMATCH"], "onExtractNoMatch deny unsets it");
  assert.equal(r.set.OTHER, undefined);
  assert.equal(mk.prepare(cfg, env).set.GH_TOKEN, r.set.GH_TOKEN, "the same sentinel for the session");
  const v = mk.view(cfg, () => true);
  assert.deepEqual(v.subs.find((s) => s.real === FAKE_REAL).hosts, ["api.github.com"]);
  // (onExtractNoMatch error stops the sandbox.)
  const e = mk.prepare(mcfg({ maskEnv: [{ name: "NOMATCH", extract: "x(y)", onExtractNoMatch: "error" }] }), env);
  assert.match(e.refuse, /matched nothing \(onExtractNoMatch is "error"\)/);
  // (A decode that does not verify passes through with a warning.)
  const w = mk.prepare(mcfg({ maskEnv: [{ name: "OTHER", decode: "jwt" }] }), env);
  assert.equal(w.set.OTHER, undefined); assert.match(w.notes[0], /OTHER is not a JWT, so it passes through unmasked/);
  mk.close(); rmSync(dir, { recursive: true, force: true });
});

test("SM2b the AWS trio is paired automatically; awsPairs names others; the access key's sentinel looks like a key", () => {
  const dir = tmp("sm2b");
  const mk = M.makeMasker({ dataDir: dir, platform: "linux" });
  const env = { AWS_ACCESS_KEY_ID: "AKIATESTONLY00000001", AWS_SECRET_ACCESS_KEY: "TESTONLYsecretTESTONLYsecretTESTONLYsecr", AWS_SESSION_TOKEN: "TESTONLYsession", MY_ID: "ASIATESTONLY00000002", MY_SECRET: "TESTONLY2" };
  const trio = mk.prepare(mcfg({ maskEnv: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"].map((name) => ({ name, injectHosts: null })) }), env);
  assert.match(trio.set.AWS_ACCESS_KEY_ID, /^AKIA[A-Z2-7]{16}$/);
  assert.equal(trio.set.AWS_SECRET_ACCESS_KEY.length, 40);
  const v = mk.view(mcfg({ maskEnv: [] }), () => true);
  assert.equal(v.aws.length, 1); assert.equal(v.aws[0].akidReal, env.AWS_ACCESS_KEY_ID); assert.equal(v.aws[0].tokenFake, trio.set.AWS_SESSION_TOKEN);
  assert.equal(v.subs.length, 0, "a paired variable is not swapped as text");
  const named = mk.prepare(mcfg({ maskEnv: [{ name: "MY_ID" }, { name: "MY_SECRET" }], awsPairs: [{ accessKeyIdVar: "MY_ID", secretAccessKeyVar: "MY_SECRET" }] }), env);
  assert.match(named.set.MY_ID, /^ASIA[A-Z2-7]{16}$/);
  mk.close(); rmSync(dir, { recursive: true, force: true });
});

test("SM2c files: a sentinel copy on Linux, deny on macOS, and the fallbacks to deny", () => {
  const dir = tmp("sm2c");
  const gh = join(dir, "hosts.yml");
  writeFileSync(gh, "github.com:\n  user: me\n  oauth_token: " + FAKE_REAL + "\n# copy: " + FAKE_REAL + "\n");
  const bare = join(dir, "token"); writeFileSync(bare, FAKE_REAL2 + "\n");
  const bin = join(dir, "bin"); writeFileSync(bin, Buffer.from([0xff, 0xfe, 0x00, 0x80]));
  const folder = join(dir, "folder"); mkdirSync(folder);
  const empty = join(dir, "empty.yml"); writeFileSync(empty, "nothing here\n");
  const f = (path, o = {}) => ({ path, raw: path, injectHosts: null, extract: "", decode: "", maskClaims: null, onExtractNoMatch: "warn", maskDuplicates: false, ...o });
  const mk = M.makeMasker({ dataDir: dir, platform: "linux" });
  const r = mk.prepare(mcfg({ maskFiles: [f(gh, { extract: "oauth_token:\\s*(\\S+)", maskDuplicates: true }), f(bare), f(bin), f(folder), f(join(dir, "*.pem")), f(join(dir, "absent"))] }), {});
  assert.equal(r.binds.length, 2);
  const copy = readFileSync(r.binds[0].copy, "utf8");
  assert.ok(!copy.includes(FAKE_REAL), "the copy holds no real value (maskDuplicates replaced the comment's copy too)");
  assert.match(copy, /user: me\n  oauth_token: sbxmask_[0-9a-f]{40}\n# copy: sbxmask_/);
  assert.match(readFileSync(r.binds[1].copy, "utf8"), /^sbxmask_[0-9a-f]{40}\n$/, "a bare secret: the whole file");
  assert.equal(statSync(r.binds[0].copy).mode & 0o077, 0, "only this user can read a copy");
  assert.equal(statSync(mk.dir).mode & 0o077, 0, "nor open its folder");
  assert.deepEqual(r.deny, [bin, folder, join(dir, "*.pem")], "not UTF-8, a directory, a glob: deny");
  assert.match(r.notes.join("\n"), /is not UTF-8 text, so it is blocked \(deny\)/);
  // (No match: warn reads it as is; deny blocks; deny with filesystem isolation off is an error.)
  assert.match(mk.prepare(mcfg({ maskFiles: [f(empty, { extract: "tok: (\\S+)" })] }), {}).notes[0], /sandboxed commands read it as it is/);
  assert.deepEqual(mk.prepare(mcfg({ maskFiles: [f(empty, { extract: "tok: (\\S+)", onExtractNoMatch: "deny" })] }), {}).deny, [empty]);
  assert.match(mk.prepare(mcfg({ fsDisabled: true, maskFiles: [f(empty, { extract: "tok: (\\S+)", onExtractNoMatch: "deny" })] }), {}).refuse, /its read block wouldn't be enforced/);
  // (macOS: "sandboxed commands can't read the file at all".)
  const mac = M.makeMasker({ dataDir: dir, platform: "darwin" }).prepare(mcfg({ maskFiles: [f(gh, { extract: "oauth_token:\\s*(\\S+)" })] }), {});
  assert.deepEqual(mac.deny, [gh]); assert.equal(mac.binds.length, 0);
  mk.close();
  assert.ok(!existsSync(mk.dir), "close() removes the session's folder");
  rmSync(dir, { recursive: true, force: true });
});

// ── SM3: THE PROXY, END TO END ───────────────────────────────────────────────────────────────────────────────────────────
/** A local HTTPS server for `names`, with its own authority; it records what each request carried. */
async function upstream() {
  const ca = makeAuthority();
  const seen = [];
  const leaf = ca.issue("localhost"), ip = ca.issue("127.0.0.1");
  const srv = tlsServer({ SNICallback: (n, cb) => cb(null, null), cert: leaf.cert, key: leaf.key }, (s) => {
    let b = "";
    s.on("data", (d) => { b += d; const e = b.indexOf("\r\n\r\n"); if (e < 0) return; const len = Number((/content-length: (\d+)/i.exec(b.slice(0, e)) || [])[1] || 0); if (b.length < e + 4 + len) return; seen.push(b); b = ""; s.write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"); });
    s.on("error", () => {});
  });
  // (The same server under 127.0.0.1: its own certificate.)
  const srv2 = tlsServer({ cert: ip.cert, key: ip.key }, (s) => { let b = ""; s.on("data", (d) => { b += d; if (b.includes("\r\n\r\n")) { seen.push(b); b = ""; s.write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"); } }); s.on("error", () => {}); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  await new Promise((ok) => srv2.listen(0, "127.0.0.1", ok));
  return { ca, seen, port: srv.address().port, port2: srv2.address().port, close: () => { srv.close(); srv2.close(); } };
}
/** One HTTPS request through the proxy's Unix socket: CONNECT, then TLS trusting `proxyCa`, then the request. → the response text. */
function viaProxy(socket, host, port, proxyCa, request) {
  return new Promise((ok, no) => {
    const raw = netConnect(socket, () => raw.write("CONNECT " + host + ":" + port + " HTTP/1.1\r\nHost: " + host + ":" + port + "\r\n\r\n"));
    let head = "";
    const onHead = (d) => {
      head += d;
      if (!head.includes("\r\n\r\n")) return;
      raw.removeListener("data", onHead);
      if (!/^HTTP\/1\.1 200/.test(head)) return ok(head);
      const t = tlsConnect({ socket: raw, host, servername: host === "127.0.0.1" ? undefined : host, ca: proxyCa }, () => t.write(request));
      let out = "";
      t.on("data", (d) => { out += d; if (/\r\n\r\n[\s\S]*$/.test(out) && /Content-Length: (\d+)/i.test(out)) { const n = Number(/Content-Length: (\d+)/i.exec(out)[1]); if (out.length >= out.indexOf("\r\n\r\n") + 4 + n) { t.destroy(); ok(out); } } });
      t.on("error", (e) => ok("TLS-ERROR " + e.message));
      t.on("close", () => ok(out));
    };
    raw.on("data", onHead);
    raw.on("error", no);
  });
}

test("SM3 the proxy swaps the sentinel in for the allowed host only; others, and plain bytes, get the placeholder", async () => {
  const dir = tmp("sm3");
  const up = await upstream();
  const mk = M.makeMasker({ dataDir: dir, platform: "linux" });
  const proxyAuth = makeAuthority();
  const env = { GH_TOKEN: FAKE_REAL, NPM_TOKEN: FAKE_REAL2 };
  const cfg = mcfg({ allowedDomains: ["localhost"], maskEnv: [{ name: "GH_TOKEN", injectHosts: ["localhost"] }, { name: "NPM_TOKEN", injectHosts: ["api.github.com"] }] });
  const set = mk.prepare(cfg, env).set;
  const notes = [];
  const px = SB.startProxy(cfg, { dir: join(dir, "p"), allowed: (h) => h === "127.0.0.1", note: (n) => notes.push(n), mask: () => ({ authority: proxyAuth, upstreamCa: up.ca.certPem, view: mk.view(cfg, (h, p) => SB.hostAllowed(h, p, cfg)) }) });
  await px.ready;
  try {
    const body = JSON.stringify({ token: set.GH_TOKEN });
    const r1 = await viaProxy(px.socket, "localhost", up.port, proxyAuth.certPem, "POST /api HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer " + set.GH_TOKEN + "\r\nX-Npm: " + set.NPM_TOKEN + "\r\nContent-Length: " + body.length + "\r\n\r\n" + body);
    assert.match(r1, /200 OK/);
    const got = up.seen.pop();
    assert.ok(got.includes("Authorization: Bearer " + FAKE_REAL), "the allowed host receives the real value");
    assert.ok(got.includes(JSON.stringify({ token: FAKE_REAL })), "in the body too, with its length fixed");
    assert.match(got, new RegExp("Content-Length: " + JSON.stringify({ token: FAKE_REAL }).length));
    assert.ok(got.includes("X-Npm: " + set.NPM_TOKEN) && !got.includes(FAKE_REAL2), "an entry whose injectHosts do not name this host: the placeholder");
    // (A Basic login, as git sends one.)
    await viaProxy(px.socket, "localhost", up.port, proxyAuth.certPem, "GET / HTTP/1.1\r\nHost: localhost\r\nAuthorization: Basic " + Buffer.from("x:" + set.GH_TOKEN).toString("base64") + "\r\n\r\n");
    assert.ok(up.seen.pop().includes("Basic " + Buffer.from("x:" + FAKE_REAL).toString("base64")));
    // A host allowed for this chat but not on the list: "The proxy injects only on connections the domain allowlist admits".
    const r2 = await viaProxy(px.socket, "127.0.0.1", up.port2, proxyAuth.certPem, "GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer " + set.GH_TOKEN + "\r\n\r\n");
    assert.match(r2, /200 OK/);
    const got2 = up.seen.pop();
    assert.ok(got2.includes("Bearer " + set.GH_TOKEN) && !got2.includes(FAKE_REAL), "a host that is not listed receives the placeholder");
    // An upstream whose certificate does not verify gets nothing.
    const px2 = SB.startProxy(cfg, { dir: join(dir, "p2"), mask: () => ({ authority: proxyAuth, upstreamCa: null, view: mk.view(cfg, (h, p) => SB.hostAllowed(h, p, cfg)) }) });
    await px2.ready;
    const before = up.seen.length;
    const r3 = await viaProxy(px2.socket, "localhost", up.port, proxyAuth.certPem, "GET / HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer " + set.GH_TOKEN + "\r\n\r\n");
    assert.ok(!/200 OK/.test(r3));
    assert.equal(up.seen.length, before, "nothing reached a host that did not verify");
    px2.close();
    assert.ok(!JSON.stringify(notes).includes(FAKE_REAL), "SM6: nothing secret in the proxy's notes");
  } finally { px.close(); up.close(); mk.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("SM3b without TLS termination the sentinel goes as it is; allowPlaintextInject swaps it on plain HTTP", async () => {
  const dir = tmp("sm3b");
  const { createServer } = await import("node:http");
  const seen = [];
  const srv = createServer((q, s) => { seen.push(q.headers.authorization); s.end("ok"); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const port = srv.address().port;
  const mk = M.makeMasker({ dataDir: dir, platform: "linux" });
  const ask = (plaintext) => new Promise((ok) => {
    const cfg = mcfg({ tlsTerminate: null, allowPlaintextInject: plaintext, allowedDomains: ["localhost"], maskEnv: [{ name: "T", injectHosts: null }] });
    const set = mk.prepare(cfg, { T: FAKE_REAL }).set;
    const px = SB.startProxy(cfg, { dir: join(dir, "p" + plaintext), mask: () => ({ authority: null, view: mk.view(cfg, (h, p) => SB.hostAllowed(h, p, cfg)) }) });
    px.ready.then(() => {
      const c = netConnect(px.socket, () => c.write("GET http://localhost:" + port + "/x HTTP/1.1\r\nHost: localhost:" + port + "\r\nAuthorization: Bearer " + set.T + "\r\nConnection: close\r\n\r\n"));
      c.on("data", () => {}); c.on("close", () => { px.close(); ok(set.T); });
    });
  });
  const t1 = await ask(false);
  assert.equal(seen.pop(), "Bearer " + t1, "plain HTTP, not allowed: the placeholder");
  await ask(true);
  assert.equal(seen.pop(), "Bearer " + FAKE_REAL, "allowPlaintextInject: the real value");
  srv.close(); mk.close(); rmSync(dir, { recursive: true, force: true });
});

// ── SM4: SIGV4 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SM4a AWS's own example signature (IAM ListUsers, 2015-08-30)", () => {
  assert.equal(M.sigv4Signature({ method: "GET", target: "/?Action=ListUsers&Version=2010-05-08", headers: [["Host", "iam.amazonaws.com"], ["Content-Type", "application/x-www-form-urlencoded; charset=utf-8"], ["X-Amz-Date", "20150830T123600Z"]], signed: "content-type;host;x-amz-date", payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", amzDate: "20150830T123600Z", scope: "20150830/us-east-1/iam/aws4_request", secret: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY" }),
    "5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7");
});

test("SM4b a request signed with the access key's sentinel is re-signed with the real pair; the forms it can't re-sign are refused or passed", () => {
  const pair = { akidFake: "AKIAFAKEFAKEFAKEFAKE", akidReal: "AKIATESTONLY00000001", secretReal: "TESTONLYsecret", tokenFake: "sbxmask_tok", tokenReal: "TESTONLYtoken", hosts: null };
  const view = (sigv4 = {}) => ({ subs: [], aws: [pair], sigv4, listed: () => true });
  const scope = "20261207/us-east-1/s3/aws4_request";
  const body = Buffer.from("hello");
  const req = { method: "PUT", target: "/bucket/key.txt", body, headers: [["Host", "s3.amazonaws.com"], ["X-Amz-Date", "20261207T000000Z"], ["X-Amz-Security-Token", "sbxmask_tok"], ["X-Amz-Content-Sha256", "UNSIGNED-PAYLOAD"], ["Authorization", "AWS4-HMAC-SHA256 Credential=AKIAFAKEFAKEFAKEFAKE/" + scope + ", SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-amz-security-token, Signature=" + "0".repeat(64)]] };
  const out = M.rewriteRequest(req, { host: "s3.amazonaws.com", port: 443, view: view() });
  const auth = out.headers.find(([k]) => k === "Authorization")[1];
  assert.ok(auth.startsWith("AWS4-HMAC-SHA256 Credential=AKIATESTONLY00000001/" + scope));
  const want = M.sigv4Signature({ method: "PUT", target: "/bucket/key.txt", headers: out.headers, signed: "host;x-amz-content-sha256;x-amz-date;x-amz-security-token", payloadHash: "UNSIGNED-PAYLOAD", amzDate: "20261207T000000Z", scope, secret: "TESTONLYsecret" });
  assert.ok(auth.endsWith("Signature=" + want), "signed with the real secret over the real token");
  assert.equal(out.headers.find(([k]) => k === "X-Amz-Security-Token")[1], "TESTONLYtoken");
  // Streaming, presigned, SigV4A: "deny" by default, "passthrough" when set.
  const stream = { ...req, headers: req.headers.map(([k, v]) => (k === "X-Amz-Content-Sha256" ? [k, "STREAMING-AWS4-HMAC-SHA256-PAYLOAD"] : [k, v])) };
  assert.match(M.rewriteRequest(stream, { host: "s3.amazonaws.com", port: 443, view: view() }).refuse, /streaming upload .* sandbox\.credentials\.sigv4\.streaming/);
  assert.equal(M.rewriteRequest(stream, { host: "s3.amazonaws.com", port: 443, view: view({ streaming: "passthrough" }) }).headers.find(([k]) => k === "Authorization")[1], req.headers[4][1], "passed through as it was");
  const pre = { method: "GET", target: "/b/k?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAFAKEFAKEFAKEFAKE%2F20261207%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Signature=00", headers: [["Host", "s3.amazonaws.com"]], body: Buffer.alloc(0) };
  assert.match(M.rewriteRequest(pre, { host: "s3.amazonaws.com", port: 443, view: view() }).refuse, /presigned URL/);
  const v4a = { ...req, headers: req.headers.map(([k, v]) => (k === "Authorization" ? [k, v.replace("AWS4-HMAC-SHA256", "AWS4-ECDSA-P256-SHA256")] : [k, v])) };
  assert.match(M.rewriteRequest(v4a, { host: "s3.amazonaws.com", port: 443, view: view() }).refuse, /SigV4A request/);
  // A request signed with keys that are not masked is not touched.
  const other = { ...req, headers: req.headers.map(([k, v]) => (k === "Authorization" ? [k, v.replace("AKIAFAKEFAKEFAKEFAKE", "AKIAUNMASKED00000000")] : [k, v])) };
  assert.equal(M.rewriteRequest(other, { host: "s3.amazonaws.com", port: 443, view: view() }).headers.find(([k]) => k === "Authorization")[1], other.headers[4][1]);
});

// ── SM5: THE REAL ENGINE, WITH REAL BUBBLEWRAP ───────────────────────────────────────────────────────────────────────────
const BWRAP = process.platform === "linux" ? which("bwrap") : "";
const REAL = (() => {
  if (process.platform !== "linux") return { ok: false, why: "bubblewrap is Linux's; this is " + process.platform };
  if (!BWRAP) return { ok: false, why: "bubblewrap (bwrap) is not installed here" };
  const r = spawnSync(BWRAP, ["--unshare-user", "--unshare-net", "--unshare-pid", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "true"], { encoding: "utf8", timeout: 10_000 });
  return r.status === 0 ? { ok: true, why: "" } : { ok: false, why: "bubblewrap cannot start here: " + String(r.stderr || (r.error && r.error.message) || "").split("\n")[0] };
})();

test("SM5 inside real bubblewrap: placeholders in the variable and the file; curl through the proxy delivers the real value to the allowed host", { skip: REAL.ok ? false : "SKIPPED: " + REAL.why }, async () => {
  const top = tmp("sm5");
  const home = join(top, "home"), proj = join(top, "proj"), data = join(top, "data");
  mkdirSync(join(home, ".config", "gh"), { recursive: true }); mkdirSync(proj);
  const gh = join(home, ".config", "gh", "hosts.yml");
  writeFileSync(gh, "github.com:\n  oauth_token: " + FAKE_REAL + "\n");
  const up = await upstream();
  const cfg = SB.fullConfig({ enabled: true, tlsTerminate: {}, allowedDomains: ["localhost"], maskEnv: [{ name: "GH_TOKEN", injectHosts: ["localhost"] }],
    maskFiles: [{ path: gh, raw: "~/.config/gh/hosts.yml", injectHosts: ["localhost"], extract: "oauth_token:\\s*(\\S+)", decode: "", maskClaims: null, onExtractNoMatch: "deny", maskDuplicates: false }] });
  const cmdEnv = { PATH: process.env.PATH, HOME: home, GH_TOKEN: FAKE_REAL };
  const box = SB.makeLocalSandbox({ folder: proj, home, env: cmdEnv, cmdEnv, dataDir: data, config: () => cfg });
  box.upstreamCa = up.ca.certPem;
  try {
    const run = async (cmd) => { const w = await box.wrap(cmd, { cwd: proj }); assert.ok(w.sandboxed, JSON.stringify(w)); const r = await runBuilt(w.build(cmd, cmdEnv), { cwd: proj, timeoutMs: 30_000 }); await w.after(); return r; };
    const r1 = await run('printf "%s\\n" "$GH_TOKEN"; cat ~/.config/gh/hosts.yml');
    const out1 = String(r1.out) + (r1.err ? "\nERR " + r1.err : "");
    assert.ok(!out1.includes(FAKE_REAL), "no real value inside the sandbox");
    assert.match(out1, /^sbxmask_[0-9a-f]{40}\ngithub\.com:\n  oauth_token: sbxmask_[0-9a-f]{40}\n/);
    if (which("curl")) {
      const r2 = await run('NO_PROXY= no_proxy= curl -sS https://localhost:' + up.port + '/user -H "Authorization: token $GH_TOKEN"');
      assert.match(String(r2.out) + String(r2.err), /ok/, JSON.stringify(r2).slice(0, 400));
      const got = up.seen.pop();
      assert.ok(got.includes("Authorization: token " + FAKE_REAL), "the allowed host received the real value");
    }
    // SM6: nothing real on disk in Coder's data folder, and the authority's key is not there at all.
    const all = [];
    const walk = (d) => { for (const n of readdirSync(d, { withFileTypes: true })) { const p = join(d, n.name); if (n.isDirectory()) walk(p); else if (n.isFile()) all.push(readFileSync(p, "utf8")); } };
    walk(join(data, "sandbox-mask"));
    assert.ok(all.length >= 3, "the copy, the certificate and the bundle");
    assert.ok(!all.some((t) => t.includes(FAKE_REAL)), "no real value written");
    assert.ok(!all.some((t) => t.includes("PRIVATE KEY")), "no private key written");
  } finally { box.close(); up.close(); rmSync(top, { recursive: true, force: true }); }
});
