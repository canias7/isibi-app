// THE CLOUD MACHINES' NEWEST CODE (2026-12-24): host/image/guest/code-updates.mjs with the hub (container/coder-hub.mjs), a website that
// answers what a test puts there, and keys made here. A whole run with the real code and the walls: host/trial-coder.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeHub, MACHINE_LEVEL, WALLS } from "../container/coder-hub.mjs";
import { codeUpdates, imageCode, EVERY_MS, AFTER_FAIL_MS, AFTER_WAKE_MS } from "../host/image/guest/code-updates.mjs";
import { collect, makeBundle, signManifest } from "../make-agent-bundle.mjs";
import { createArgs } from "../host/driver-container.mjs";
import { settingsPage } from "../host/driver-microvm.mjs";
import { makePool } from "../host/pool.mjs";
import { memoryStore } from "../host/store.mjs";
import { checkConfig } from "../host/config.mjs";

const pair = () => { const { publicKey, privateKey } = generateKeyPairSync("ed25519"); return { pub: publicKey.export({ type: "spki", format: "pem" }), priv: privateKey.export({ type: "pkcs8", format: "pem" }) }; };
const K = pair(), OTHER = pair(), KEY = "machine-key-0123456789", T0 = 1_800_000_000_000;
const temp = (t) => mkdtempSync(join(tmpdir(), "code-" + t + "-")), file = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
/** A chat's service that says which code it is. */
const service = (name, first = "") => `${first}
import http from "node:http"; let busy = 0;
const s = http.createServer(async (q, r) => { let b = ""; for await (const c of q) b += c; const p = q.url.split("?")[0]; const out = (x, st = 200) => { r.writeHead(st, { "content-type": "application/json", "x-coder-machine": "1" }); r.end(JSON.stringify(x)); };
  if (q.headers["x-coder-key"] !== process.env.CODER_CONTROL_KEY) return out({}, 403);
  if (p === "/busy") return out({ busy: busy > 0, working: busy, workingMs: busy ? 5 : 0 });
  if (p === "/work") { busy = Number(b); return out({ ok: true }); }
  out({ code: ${JSON.stringify(name)}, pid: process.pid, at: process.env.CODER_CODE_AT }); });
s.listen(Number(process.env.CODER_PORT), "127.0.0.1"); process.on("SIGTERM", () => process.exit(0));`;
/** One version for the website: { gz, manifest }. */
function version(v, { made = T0, first = "", level = MACHINE_LEVEL, priv = K.priv, pub = K.pub } = {}) {
  const d = temp("src");
  writeFileSync(join(d, "coder-local.mjs"), "1"); writeFileSync(join(d, "server.mjs"), service(v, first)); writeFileSync(join(d, "coder-hub.mjs"), "export const MACHINE_LEVEL = " + level + ";\n");
  mkdirSync(join(d, "tools")); writeFileSync(join(d, "tools", "x.sh"), "echo");
  const { gz, manifest } = makeBundle(d, v, { made }); rmSync(d, { recursive: true });
  return { gz, manifest: signManifest(manifest, priv, pub) };
}
let port = 31000 + (process.pid % 200) * 40;
/** A machine: its hub, its updater and the website it asks. */
async function machine({ image = { version: "img", made: 1 }, dir = join(temp("store"), "code"), base = temp("data"), publicKey = K.pub, startMs = 8000 } = {}) {
  const m = { log: [], skew: 0, site: null, asked: [], dir, base };
  const fetchFn = async (url) => { m.asked.push(String(url)); if (!m.site) throw new Error("offline"); const b = /manifest\.json/.test(url) ? Buffer.from(JSON.stringify(m.site.manifest)) : m.site.gz; return { ok: true, status: 200, arrayBuffer: async () => b }; };
  const own = join(temp("image"), "server.mjs"); writeFileSync(own, service("img")); m.own = own;
  const now = () => T0 + m.skew, log = (s) => m.log.push(s);
  m.code = codeUpdates({ dir, site: "https://site.example", level: MACHINE_LEVEL, image, publicKey, fetchFn, now, log });
  m.hub = makeHub({ key: KEY, base, server: own, env: { PATH: process.env.PATH }, root: false, firstPort: (port += 40), diskFree: () => ({ free: 9e9, total: 5e10 }), now, log, startMs, code: m.code });
  const srv = http.createServer(m.hub.handle); await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  m.ask = async (method, path, body) => { const r = await fetch("http://127.0.0.1:" + srv.address().port + path, { method, headers: { "x-coder-key": KEY }, body }); return { status: r.status, ...(await r.json()) }; };
  m.say = (chat) => m.ask("POST", "/c/" + chat + "/say", ""); m.busy = async () => (await m.ask("GET", "/busy")).code;
  m.stop = async () => { await m.hub.stop(); srv.closeAllConnections(); srv.close(); };
  return m;
}
const using = async (o, f) => { const m = await machine(o); try { await f(m); } finally { await m.stop(); } };

test("CU1 a good version is taken, tried, and used by the next service; its files are root-style: nobody else may write them", () => using({}, async (m) => {
  assert.equal((await m.say("chat-a")).code, "img");
  m.site = version("v2"); await m.code.look();
  assert.equal((await m.say("chat-a")).code, "img", "a service that runs keeps its code");
  const b = await m.say("chat-b"); assert.deepEqual([b.code, b.at], ["v2", join(m.dir, "v2")]);
  assert.deepEqual(await m.busy(), { version: "v2", image: "img", running: { img: 1, v2: 1 } });
  assert.deepEqual(readdirSync(join(m.base, "chats")).sort(), ["chat-a", "chat-b"], "the practice service left nothing");
  for (const f of readdirSync(m.dir, { recursive: true })) assert.equal(statSync(join(m.dir, f)).mode & 0o022, 0, f);
  const n = m.asked.length; await m.code.look(); assert.equal(m.asked.length, n + 1, "the same version again: only its manifest is fetched");
}));

test("CU2 a job is never cut short: a working chat stays on its code, and moves once it is idle", () => using({}, async (m) => {
  await m.ask("POST", "/c/chat-a/work", "1"); await m.say("chat-b"); const pid = (await m.say("chat-a")).pid;
  m.site = version("v2"); await m.code.look();
  m.skew = 20_000; await m.hub.sweep(); assert.equal(m.hub.live.size, 2, "not at once: something may just be coming");
  m.skew = 40_000; await m.hub.sweep(); assert.deepEqual([...m.hub.live.keys()], ["chat-a"], "the idle one made way");
  const a = await m.say("chat-a"); assert.deepEqual([a.code, a.pid], ["img", pid]);
  await m.ask("POST", "/c/chat-a/work", "0"); m.skew = 80_000; await m.hub.sweep();
  assert.equal((await m.say("chat-a")).code, "v2");
  m.skew = 120_000; await m.hub.sweep(); assert.equal(m.hub.live.size, 1, "on the newest, it stays its usual five minutes");
}));

test("CU3 tampered, wrongly signed, unsigned, or no key in the image: nothing is taken, and it says so", async () => {
  await using({}, async (m) => {
    const bad = async (site, why) => { m.site = site; await m.code.look(); assert.match(m.code.status().note, why); assert.equal(m.code.version, "img"); assert.equal((await m.say("chat-" + m.asked.length)).code, "img"); };
    const good = version("v2"), flipped = Buffer.from(good.gz); flipped[100] ^= 1;
    await bad({ ...good, gz: flipped }, /hash differs/);
    await bad({ ...good, manifest: { ...good.manifest, sha256: "0".repeat(64) } }, /signature does not match/);
    await bad(version("v3", { priv: OTHER.priv, pub: OTHER.pub }), /signature does not match/);
    const n = m.asked.length; await bad({ ...good, manifest: { ...good.manifest, sig: undefined } }, /signature none/); assert.equal(m.asked.length, n + 1, "not even downloaded");
    assert.deepEqual(readdirSync(m.dir), [], "nothing was written");
    m.site = good; await m.code.look(); assert.equal(m.code.version, "v2", "and the true one is still taken after that"); assert.equal(m.code.status().note, undefined);
  });
  await using({ publicKey: "" }, async (m) => { m.site = version("v2"); await m.code.look(); assert.match(m.code.status().note, /no key/); assert.equal(m.code.version, "img"); });
});

test("CU4 an older version is refused, though signed: older than the image's, or than one taken before, also after a restart", async () => {
  await using({ image: { version: "img", made: T0 } }, async (m) => {
    m.site = version("old", { made: T0 - 1 }); await m.code.look(); assert.match(m.code.status().note, /older/); assert.equal(m.code.version, "img");
    m.site = version("v3", { made: T0 + 3000 }); await m.code.look(); assert.equal(m.code.version, "v3");
    const v2 = version("v2", { made: T0 + 2000 });
    m.site = v2; await m.code.look(); assert.equal(m.code.version, "v3");
    // (The website's word for its date is not believed: the one inside the signed bundle counts.)
    m.site = { ...v2, manifest: { ...v2.manifest, made: T0 + 9000 } }; await m.code.look(); assert.match(m.code.status().note, /older/); assert.equal(m.code.version, "v3");
    await using({ image: { version: "img", made: T0 }, dir: m.dir }, async (again) => { assert.equal(again.code.version, "v3", "kept"); again.site = v2; await again.code.look(); assert.equal(again.code.version, "v3"); });
  });
  await using({ image: { version: "v2", made: 1 } }, async (m) => { m.site = version("v2"); await m.code.look(); assert.deepEqual([m.code.version, m.asked.length, m.code.status().note], ["v2", 1, undefined], "the image's own is not fetched"); });
});

test("CU5 a download cut short, a site that can't be reached: what works stays, and it is asked again later, not in a loop", () => using({}, async (m) => {
  const v2 = version("v2"); m.site = { ...v2, gz: v2.gz.subarray(0, 200) }; await m.code.look(); assert.match(m.code.status().note, /size differs/);
  m.site = null; await m.code.look(); assert.match(m.code.status().note, /offline/); assert.equal((await m.say("chat-a")).code, "img");
  const asks = async (skew) => { m.skew = skew; const n = m.asked.length; await m.code.tick(); return m.asked.length - n; };
  assert.equal(await asks(30_000), 0); assert.equal(await asks(60_000), 0);
  for (let s = 120_000; s < AFTER_FAIL_MS; s += 60_000) assert.equal(await asks(s), 0);
  m.site = v2; assert.equal(await asks(AFTER_FAIL_MS), 2, "ten minutes after a failure"); assert.equal(m.code.version, "v2");
  const t = AFTER_FAIL_MS; for (let s = 60_000; s < EVERY_MS; s += 60_000) assert.equal(await asks(t + s), 0); assert.equal(await asks(t + EVERY_MS), 1, "then once an hour");
  assert.equal(await asks(t + EVERY_MS + AFTER_WAKE_MS), 1, "and soon after a sleep: the clock jumped");
  assert.deepEqual(m.log.filter((l) => /offline/.test(l)).length, 1, "said once");
}));

test("CU6 a version that can't start is never given to a chat; one that stops starting is left for the one before it", async () => {
  await using({ startMs: 4000 }, async (m) => {
    m.site = version("v2"); await m.code.look();
    m.site = version("v3", { made: T0 + 1, first: "process.exit(1);" }); await m.code.look();
    assert.equal(m.code.version, "v2"); assert.match(m.code.status().note, /v3 is not used \(it does not start\); using v2/); assert.equal(existsSync(join(m.dir, "v3")), false);
    const n = m.asked.length; await m.code.look(); assert.equal(m.asked.length, n + 1, "not fetched again"); assert.match(m.code.status().note, /not used \(it does not start\)/);
    // It started when it was tried, and no longer does (here: only a practice service has a new folder).
    m.site = version("v4", { made: T0 + 2, first: 'if (!/code-try/.test(process.env.CODER_DATA)) process.exit(1);' }); await m.code.look(); assert.equal(m.code.version, "v4");
    assert.equal((await m.say("chat-a")).code, "v2", "the same request is answered by the one before it");
    assert.equal(m.code.version, "v4", "one chat alone does not decide for the others"); assert.match(m.code.status().note, /one chat stays on older code/);
    const pid = (await m.say("chat-a")).pid; m.skew = 60_000; await m.hub.sweep(); assert.equal((await m.say("chat-a")).pid, pid, "and is not ended early for it again and again");
    assert.equal((await m.say("chat-b")).code, "v2");
    assert.equal(m.code.version, "v2"); assert.ok(m.log.some((l) => /v4 is not used \(two chats' services did not start with it\); using v2/.test(l)));
    await using({ dir: m.dir }, async (again) => { again.site = m.site; await again.code.look(); assert.equal(again.code.version, "v2", "remembered over a restart"); });
  });
  // A machine that can start nothing now, not even the code that works, blames nobody, and tries again.
  await using({ startMs: 700 }, async (m) => {
    writeFileSync(m.own, "process.exit(1);"); m.site = version("v2", { first: 'import { existsSync } from "node:fs"; if (!existsSync(' + JSON.stringify(m.dir + "/../calm") + ")) process.exit(1);" });
    await m.code.look(); assert.equal(m.code.version, "img"); assert.match(m.code.status().note, /could start nothing/); assert.ok(existsSync(join(m.dir, "v2")));
    writeFileSync(join(m.dir, "..", "calm"), ""); await m.code.look(); assert.equal(m.code.version, "v2");
  });
  // A port somebody else holds is not the code's fault.
  await using({}, async (m) => {
    const first = port, held = [0, 1, 2, 3].map((i) => http.createServer().listen(first + i, "127.0.0.1")); await new Promise((ok) => setTimeout(ok, 50));
    try { m.site = version("v2"); await m.code.look(); assert.equal((await m.say("chat-a")).code, "v2"); assert.equal(m.code.status().note, undefined); } finally { for (const h of held) h.close(); }
  });
  // One that says nothing for all its time.
  await using({ startMs: 1500 }, async (m) => { m.site = version("v2", { first: 'if (!/code-try/.test(process.env.CODER_DATA)) await new Promise((ok) => setTimeout(ok, 1e6));' }); await m.code.look(); assert.equal((await m.say("chat-a")).code, "img"); });
});

test("CU7 files changed, added or missing after they were checked: not started, and the image's own is used", async () => {
  for (const spoil of [(d) => appendFileSync(join(d, "server.mjs"), "\n//"), (d) => writeFileSync(join(d, "more.mjs"), ""), (d) => rmSync(join(d, "tools", "x.sh")), (d) => { const f = join(d, ".signed", "bundle.gz"); chmodSync(f, 0o600); writeFileSync(f, "x"); }])
    await using({}, async (m) => { m.site = version("v2"); await m.code.look(); spoil(join(m.dir, "v2")); assert.equal((await m.say("chat-a")).code, "img"); assert.match(m.code.status().note, /not what was signed/); });
});

test("CU8 code that needs a newer image is refused, with what to do", () => using({}, async (m) => {
  m.site = version("v2", { level: MACHINE_LEVEL + 1 }); await m.code.look(); assert.match(m.code.status().note, /build the image again/); assert.equal(m.code.version, "img");
  assert.equal(makeBundle(fileURLToPath(new URL("../container/", import.meta.url)), "x").manifest.level, MACHINE_LEVEL, "the real bundle says this code's");
}));

// ── EVERYTHING THE CLOUD NEEDS IS IN THE BUNDLE ──
const CONTAINER = fileURLToPath(new URL("../container/", import.meta.url));
/** Files the machine's programs name (imports, and files beside them) that are not in `files`. */
function leftOut(files) {
  const go = ["server.mjs", "coder-hub.mjs", "coder-boxcheck.mjs"], seen = new Set(), missing = [];
  while (go.length) {
    const f = go.pop(); if (seen.has(f)) continue; seen.add(f);
    if (files[f] === undefined) { missing.push(f); continue; }
    if (!f.endsWith(".mjs")) continue;
    const text = Buffer.from(files[f], "base64").toString("utf8").replace(/^\s*(\/\/|\*).*$/gm, ""); // (not what a comment names)
    for (const m of text.matchAll(/(?:\bfrom|\bimport|\bimport\()\s*["']\.\/([\w./-]+)["']|new URL\(["']\.\/([\w./-]+)["'],\s*import\.meta\.url\)/g)) go.push(m[1] || m[2]);
  }
  return { missing, seen };
}
test("CU9 the bundle holds every file the cloud's programs use; one left out fails here", async () => {
  const files = collect(CONTAINER), { missing, seen } = leftOut(files);
  assert.deepEqual(missing, []); for (const f of ["coder-sandbox-init.sh", "coder-tools.mjs", "coder-lspd.mjs", "coder-room-forward.mjs", "coder-docs.txt", "gloopy-browser.mjs", "gloopy-screen.mjs", "coder-design-sync.mjs"]) assert.ok(seen.has(f), f + " is looked for");
  for (const f of ["coder-sandbox-init.sh", "gloopy-browser.mjs", "coder-docs.txt"]) { const { [f]: _, ...rest } = files; assert.deepEqual(leftOut(rest).missing, [f]); }
  // (And whole folders: what the image copies into /app beside the modules.)
  const inBundle = (d) => Object.keys(files).filter((f) => f.startsWith(d + "/")).length, onDisk = (d) => readdirSync(join(CONTAINER, d), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;
  for (const m of file("../container/Dockerfile").matchAll(/^COPY (\w+) \.\/\1$/gm)) { assert.ok(onDisk(m[1]) > 0); assert.equal(inBundle(m[1]), onDisk(m[1]), m[1]); }
  for (const f of /^COPY (package\.json server\.mjs .+) \.\/$/m.exec(file("../container/Dockerfile"))[1].split(" ")) assert.ok(files[f] !== undefined, f + " (the image has it in /app)");
});
// (The machine's service runs as root and makes root's own folders. The deploy runs this file as root too, in its "root-only safety tests".)
const asRoot = process.getuid && process.getuid() === 0;
test("CU10 the real server starts from the real bundle, away from the image", { skip: asRoot ? false : "needs root" }, () => using({ startMs: 30_000 }, async (m) => {
  const { gz, manifest } = makeBundle(CONTAINER, "real-1", { made: T0 }); m.site = { gz, manifest: signManifest(manifest, K.priv, K.pub) };
  await m.code.look(); assert.deepEqual(m.code.status(), { version: "real-1", image: "img" }, m.log.join("\n"));
  assert.equal((await m.ask("POST", "/c/chat-a/nothing-here", "")).status, 400, "its own answer"); assert.equal(m.hub.live.get("chat-a").code, "real-1");
  const t = Date.now(); m.code.pick(); assert.ok(Date.now() - t < 3000, "checking every file again is quick");
}));

// ── THE IMAGE AND THE HOST ──
test("CU11 the checks come from the image only, are root's, and know the image's own code", () => {
  const df = file("../host/image/Dockerfile"), sh = file("../host/image/build.sh"), hub = file("../container/coder-hub.mjs"), agent = file("../host/image/guest/agent.mjs");
  assert.match(df, /COPY guest\/agent\.mjs guest\/code-updates\.mjs guest\/mate-code\.mjs \/opt\/gloopy\//); assert.match(df, /COPY --from=desktop agent-ota\.js agent-signing-key\.js \/opt\/gloopy\//);
  assert.match(df, /chown -R root:root \/opt\/gloopy && chmod -R u=rwX,go=rX \/opt\/gloopy/); assert.match(sh, /--build-context desktop="\$here\/\.\.\/\.\.\/desktop"/);
  assert.match(hub, /const updates = "\/opt\/gloopy\/code-updates\.mjs"/); assert.match(agent, /"\/app\/coder-hub\.mjs" : "\/app\/server\.mjs"/);
  assert.match(WALLS, /mount -o remount,bind,ro "\$CODER_CODE_AT"/); assert.match(file("../container/server.mjs"), /src: process\.env\.CODER_CODE_AT, mode: "ro"/);
  const m = { name: "gl-1", slot: 1, key: "K".repeat(64), cpus: 4, memoryMb: 16384, diskGb: 50 }, site = "https://coder.gofarther.dev";
  const page = (kind) => JSON.parse(settingsPage({ ...m, kind }, { system: "s", dns: [], site }).toString().replace(/\0+$/, "")); assert.equal(page("coder").site, site); assert.equal(page("gloopy").site, site, "Mate's too (mate-code.mjs)");
  const args = (kind) => createArgs({ ...m, kind }, { image: "i", dns: ["1.1.1.1"], workerUrl: site }); assert.ok(args("coder").includes("CODER_CODE_FROM=" + site)); assert.ok(!args("gloopy").some((x) => /CODER_CODE/.test(x)));
  // As the image has them: side by side in one folder, with the image's own version.
  const d = temp("opt"); for (const [f, at] of [["../host/image/guest/code-updates.mjs", "code-updates.mjs"], ["../desktop/agent-ota.js", "agent-ota.js"], ["../desktop/agent-signing-key.js", "agent-signing-key.js"]]) cpSync(new URL(f, import.meta.url), join(d, at));
  writeFileSync(join(d, "code.json"), '{"version":"abc","made":5000}');
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify("file://" + join(d, "code-updates.mjs"))}); const c = m.codeUpdates({ dir: ${JSON.stringify(join(d, "store"))}, site: "https://x.example", level: 1 }); console.log(JSON.stringify([m.imageCode(), c.status()]))`], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(r.stdout), [{ version: "abc", made: 5000 }, { version: "abc", image: "abc" }], r.stderr);
  assert.deepEqual(imageCode(join(d, "none.json")), { version: "unknown", made: 0 });
});
test("CU12 the image is told which code it has; without git too", () => {
  const d = temp("build"), log = join(d, "log"); writeFileSync(join(d, "docker"), '#!/bin/sh\necho "$@" >> ' + log + "\n", { mode: 0o755 });
  const go = (path) => { writeFileSync(log, ""); const r = spawnSync("bash", [path], { env: { ...process.env, PATH: d + ":" + process.env.PATH }, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return readFileSync(log, "utf8"); };
  assert.match(go(fileURLToPath(new URL("../host/image/build.sh", import.meta.url))), /CODE_VERSION=([0-9a-f]{12}|unknown) --build-arg CODE_MADE=\d+000 --build-context desktop=/);
  const away = join(d, "coder", "host", "image"); mkdirSync(away, { recursive: true }); mkdirSync(join(d, "coder", "desktop")); cpSync(new URL("../host/image/build.sh", import.meta.url), join(away, "build.sh")); writeFileSync(join(d, "coder", "desktop", "agent-signing-key.js"), 'const AGENT_PUBLIC_KEY = "";\n');
  assert.match(go(join(away, "build.sh")), /CODE_VERSION=unknown --build-arg CODE_MADE=0000 /);
});
test("CU13 `gloopy-host status` shows the image and the code of each computer, and the log says when they change", async () => {
  const log = [], code = { version: "v2", image: "img", running: { v2: 1 } }, driver = { refuse: () => "", image: () => "sha256:" + "a".repeat(64), create: async () => {}, start: async () => ({ url: "http://x" }), sleep: async () => {}, alive: async () => true, list: async () => [] };
  let said = { busy: false, code };
  const pool = makePool({ config: checkConfig({ driver: "container", ownerAccounts: ["ann"] }), driver, store: memoryStore(), freeDiskGb: async () => 500, askBusy: async () => said, log: (s) => log.push(s) });
  await pool.start(); (await pool.get("ann:coder")).end(); await pool.sweep();
  const one = () => pool.status().computers[0]; assert.deepEqual([one().image, one().code], ["a".repeat(16), code]);
  said = { busy: false, code: { version: "img", image: "img", note: "the new code v2 is not used\nx", running: {} } }; await pool.sweep(); await pool.sweep();
  assert.equal(one().code.note, "the new code v2 is not used x"); assert.equal(log.filter((l) => /v2 is not used/.test(l)).length, 1); assert.ok(log.some((l) => /runs the code v2/.test(l)));
  await pool.toSleep("ann:coder"); assert.deepEqual([one().state, one().code.version, one().code.running], ["asleep", "img", undefined]);
  driver.image = () => "sha256:" + "b".repeat(64); assert.equal(one().newerImage, true);
});
