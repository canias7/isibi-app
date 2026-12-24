// CLOUD ENVIRONMENTS, THE SERVER AND THE MACHINE (2026-12-24): the routes (src/coder-envroutes.mjs) through the real Worker code,
// what a chat's machine gets, kept setup results (container/coder-setup-kept.mjs), the computers' kernel, and where each row of the
// Permissions page counts. No AI, no network. The setup itself, walls and networks for real: `node host/trial-coder.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rig, say, run, put } from "./fixtures/cloud-rig.mjs";
import { chatScope } from "../src/coder-routes.mjs";
import * as K from "../container/coder-setup-kept.mjs";
import * as C from "../container/coder-toolchoices.mjs";
import * as A from "../container/coder-agent.mjs";
import { kernelSay } from "../host/check.mjs";

const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const tmp = () => mkdtempSync(join(tmpdir(), "cenv-"));
const as = (r, user) => (p, method = "GET", body) => r.json(p, { user, method, body });

test("environments: made, read, changed, archived; checked on the server; never another account's", { timeout: 60000 }, async () => {
  const r = await rig(), me = as(r, "u1"), two = as(r, "u2");
  try {
    assert.deepEqual((await me("environments")).environments, [{ id: "default", name: "Default", isDefault: true }]);
    const made = await me("environments", "POST", { name: "Shop", network: { mode: "limited", defaults: true, hosts: ["https://API.example.com", "*.example.org"] }, varsText: "A=1\n# note\nB='two words'", script: "echo hi" });
    assert.equal(made.status, 200, made.error); const id = made.environment.id;
    assert.deepEqual([made.environment.network.mode, made.environment.network.hosts, made.environment.network.defaults], ["custom", ["api.example.com", "*.example.org"], true]);
    const text = [...r.bucket.m].filter(([k]) => k.includes(id)).map(([, v]) => v.text).join();
    assert.ok(text && !text.includes("two words"), "its settings are sealed where they are stored");
    for (const [body, why] of [[{ name: "" }, /name/], [{ name: "shop" }, /already/], [{ name: "x", varsText: "no value here" }, /no value here/], [{ name: "x", network: { mode: "limited", hosts: ["not a site!"] } }, /./], [{ name: "x", script: "x".repeat(70000) }, /./]]) {
      const no = await me("environments", "POST", body); assert.ok(no.status >= 400 && why.test(no.error), JSON.stringify(body).slice(0, 60) + " " + no.error);
    }
    const key = { name: "Shop", hosts: ["api.shop.dev"], headers: [{ name: "Authorization", prefix: "Bearer", value: "very-secret-1" }] };
    const k = await me("environments/" + id + "/secret", "POST", key);
    assert.equal(k.secrets.length, 1); assert.ok(!JSON.stringify([k, await me("environments/" + id)]).includes("very-secret-1"), "a key's value is never given back");
    assert.equal((await me("environments/" + id + "/secret", "POST", key)).status, 409);
    // Another account.
    for (const [p, m, b] of [["environments/" + id, "GET"], ["environments/" + id, "POST", { script: "evil" }], ["environments/" + id + "/secret", "POST", key], ["environments/" + id + "/secret?id=x", "DELETE"]]) assert.equal((await two(p, m, b)).status, 404, m + " " + p);
    assert.equal((await as(r, "u3")("environments")).status, 503, "an account without cloud chats");
    const chat = (await me("projects", "POST", { scratch: true, envId: id })).project;
    assert.equal((await me("environments?chat=" + chat.id)).envId, id); assert.equal((await two("environments?chat=" + chat.id)).status, 404);
    assert.notEqual((await two("projects", "POST", { scratch: true, envId: id })).project.envId, id, "another account's environment is not used");
    assert.equal((await me("environments/" + id + "/secret?id=" + encodeURIComponent(k.secrets[0].id), "DELETE")).secrets.length, 0);
    assert.equal((await me("environments/default", "POST", { name: "Mine" })).status, 400); assert.equal((await me("environments/default", "POST", { archive: true })).status, 400);
    const gone = await me("environments/" + id, "POST", { archive: true });
    assert.deepEqual(gone.environments.map((e) => e.id), ["default"]); assert.equal((await me("environments/" + id)).environment.archived, true, "its chats go on with it");
  } finally { r.stop(); }
});

test("a chat gets its environment's variables; one whose settings can't be read says so, has no network, and is mended by saving it", { timeout: 60000 }, async () => {
  const r = await rig(), me = as(r, "u1");
  try {
    const id = (await me("environments", "POST", { name: "Vars", network: { mode: "none" }, varsText: "SHOP_COLOR=blue" })).environment.id;
    let told = "";
    r.answer = (req) => { const last = req.messages.at(-1); if (last.role === "tool") { told = String(last.content); return say("Done."); } return run("echo color=$SHOP_COLOR"); };
    const made = (await me("projects", "POST", { scratch: true, envId: id })).project, chat = made.id;
    await put(r, "coder/u1/rules/" + chatScope(made) + ".json", { allow: ["Bash"] });
    await r.send(chat, "go"); await r.until(chat);
    assert.match(told, /color=blue/);
    const at = [...r.bucket.m.keys()].find((k) => k.endsWith("/environments/" + id + ".json"));
    await put(r, at, { sealed: "broken" });
    const bad = (await me("environments/" + id)).environment;
    assert.deepEqual([bad.unreadable, bad.network.mode], [true, "none"]);
    assert.equal((await me("environments/" + id + "/secret", "POST", { hosts: ["a.dev"], headers: [{ name: "Authorization", prefix: "", value: "x" }] })).status, 409);
    await r.send(chat, "again"); await r.until(chat);
    assert.match(JSON.stringify(r.events(chat)), /can't be read/, "said in the chat, not silent");
    const ok = await me("environments/" + id, "POST", { network: { mode: "full" }, varsText: "", script: "" });
    assert.equal(ok.environment.unreadable, undefined); assert.equal((await me("environments/" + id)).environment.network.mode, "full");
  } finally { r.stop(); }
});

test("a setup's result: its name follows the environment, script, network, repositories and system; kept only when it ended well outside the chat's folders; a copy for each chat; two days", { skip: process.getuid?.() !== 0 && "needs an admin user" }, async () => {
  const base = { env: "default", script: "a", net: { mode: "trusted", hosts: [] }, repos: ["a/b"], image: "i", tools: "t" }, key = K.keptKey(base);
  assert.equal(K.keptKey({ ...base }), key);
  for (const o of [{ env: "x" }, { script: "b" }, { net: { mode: "full" } }, { net: { mode: "trusted", hosts: ["a.dev"] } }, { repos: [] }, { image: "j" }, { tools: "u" }]) assert.notEqual(K.keptKey({ ...base, ...o }), key, JSON.stringify(o));
  const top = tmp(), data = join(top, "data"), upper = join(top, "upper"), home = join(top, "home"), mine = join(top, "mine"), kept = join(top, "kept");
  try {
    for (const d of [data, upper, home, mine, kept]) mkdirSync(d);
    writeFileSync(join(home, "before"), ""); spawnSync("sleep", ["0.05"]);
    const since = K.startMark(data); spawnSync("sleep", ["0.05"]);
    mkdirSync(join(upper, "usr")); writeFileSync(join(upper, "usr/tool"), "one"); writeFileSync(join(home, "after"), "");
    const free = () => 1e13, keep = () => K.keepSetup({ data, key, upper, home, mine: [mine], since, free });
    assert.equal(await keep(), ""); assert.equal(K.takeKept(data, kept), 1); assert.ok(K.keptAt(key, { from: kept }));
    assert.equal(K.keptAt(key, { from: kept, now: () => Date.now() + K.KEPT_MS + 1000 }), 0, "after two days it runs again");
    const up2 = join(top, "up2"), home2 = join(top, "home2"); mkdirSync(up2); mkdirSync(home2);
    assert.equal(await K.useKept({ key, upper: up2, home: home2, from: kept, free }), true);
    assert.deepEqual([readFileSync(join(up2, "usr/tool"), "utf8"), readdirSync(home2)], ["one", ["after"]]);
    writeFileSync(join(up2, "usr/tool"), "changed by a chat"); assert.equal(readFileSync(join(kept, key, "upper/usr/tool"), "utf8"), "one");
    assert.equal(await K.useKept({ key, upper: up2, from: kept, free }), false, "never over a chat's own layer");
    writeFileSync(join(mine, "node_modules"), ""); assert.match(await keep(), /own folders/);
    assert.equal(K.pruneKept(kept, { now: () => Date.now() + K.KEPT_MS + 1000, free }), 1); assert.equal(existsSync(join(kept, key)), false);
  } finally { rmSync(top, { recursive: true, force: true }); }
  assert.match(src("container/coder-hub.mjs"), /--ro-bind|remount,ro|ro,bind|bind,ro/, "a chat's service sees the kept ones read-only");
});

test("the computers' kernel: built from a pinned source with a TUN device; the self-check says when it has none", () => {
  const build = src("host/image/build-kernel.sh"), root = src("host/image/build-rootfs.sh"), more = src("host/image/kernel/gofarther.config");
  assert.match(build, /https:\/\/cdn\.kernel\.org\//); assert.match(build, /sha=[0-9a-f]{64}/); assert.match(build, /sha256sum -c --status \|\| \{[^}]*exit 1/);
  assert.match(more, /^CONFIG_TUN=y$/m); assert.match(more, /^CONFIG_PCI=y$/m, "kernel.org's kernel finds its disks by ACPI only with it"); assert.match(root, /build-kernel\.sh" "\$to\/vmlinux"/); assert.doesNotMatch(root, /vmlinux-6\.1\.141/);
  for (const f of ["host/image/build-kernel.sh", "host/image/build-rootfs.sh"]) assert.equal(spawnSync("bash", ["-n", new URL("../" + f, import.meta.url).pathname]).status, 0, f);
  const d = tmp(), f = join(d, "vmlinux");
  assert.throws(() => kernelSay(f), /build-rootfs/);
  writeFileSync(f, "\0Linux version 6.1.141 (x)\0virtio\0"); assert.throws(() => kernelSay(f), /no TUN device/);
  writeFileSync(f, "\0Linux version 6.1.196 (x)\0Universal TUN/TAP device driver\0"); assert.equal(kernelSay(f), "6.1.196, with a TUN device");
  rmSync(d, { recursive: true });
});

test("the Permissions page: each sign is where the tool really is, and a cloud chat is never offered PowerShell", async () => {
  const all = A.CODER_TOOLS.map((t) => t.function.name), local = all.filter((n) => !A.localToolOff(n, {})), cloud = all.filter((n) => !A.cloudGhOff(n, false));
  const has = (list, row) => row.rules.some((x) => list.includes(x) || list.includes(x.replace(/(?<!^)([A-Z])/g, "_$1").toLowerCase()));
  for (const row of [...C.PLACED_TOOL_ROWS, ...C.CLOUD_GITHUB_ROWS]) {
    const on = C.rowPlace(row), l = has(local, row), c = has(cloud, row);
    if (on === "cloud") assert.ok(c && !l, row.id);
    if (!on && (l || c)) assert.ok(l && c, row.id + " counts in both");
  }
  for (const id of ["opensplitview"]) assert.ok(!has(cloud, C.TOOL_ROWS.find((x) => x.id === id)));
  // (Offered, but answered by the desktop app only: chatTools is nothing without it.)
  const { chatTools } = await import("../container/server.mjs"); assert.equal(chatTools("x", {}), null);
  for (const r of C.CMD_ROWS) assert.equal(C.rowPlace(r), r.shell === "PowerShell" ? "local" : "", r.id);
  assert.match(src("container/server.mjs"), /const psOn = plan \? plan\.tools\.powershell : !!LOCAL && /);
  const r = await rig(), me = as(r, "u1");
  try {
    const page = await me("tool-choices"), off = await as(r, "u3")("tool-choices");
    assert.equal(page.cloud, true); assert.equal(page.rows.find((x) => x.id === "undo").on, "cloud"); assert.equal(page.rows.find((x) => x.id === "readchat").on, "local"); assert.equal(page.rows.find((x) => x.id === "read").on, undefined);
    assert.ok(page.commands.filter((x) => x.shell === "PowerShell").every((x) => x.on === "local")); assert.ok(page.cloudGithub.every((x) => x.on === "cloud") && page.cloudGithub.some((x) => x.tool === "reply_review") && !page.cloudGithub.some((x) => x.tool === "pull"));
    assert.equal(off.cloud, undefined); assert.equal(off.cloudGithub, undefined); assert.ok(![...off.rows, ...off.commands].some((x) => x.on) && !off.rows.some((x) => x.id === "undo"), "without cloud chats, the page as before");
    // One list for both kinds: Never for files outside the chat's folder holds in a cloud chat too, and the variable that turns
    // PowerShell on does nothing there.
    await me("tool-choices", "POST", { id: C.OUTSIDE_READ, value: "deny", list: "manual" });
    await me("environments/default", "POST", { varsText: "CODER_USE_POWERSHELL_TOOL=1" });
    let told = "", names = [];
    r.answer = (req) => { names = (req.tools || []).map((t) => t.function.name); const last = req.messages.at(-1); if (last.role === "tool") { told = String(last.content); return say("Done."); } return say("", [{ id: "r1", type: "function", function: { name: "read", arguments: JSON.stringify({ path: "/etc/hostname" }) } }]); };
    const chat = await r.scratch(); await r.send(chat, "go"); await r.until(chat);
    assert.ok(names.includes("bash") && !names.includes("powershell")); assert.match(told, /outside|Never|not allowed/i);
  } finally { r.stop(); }
});
