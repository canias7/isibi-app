// TWO ACCOUNTS ON ONE COMPUTER (2026-12-22; docs/features/settings-accounts-updates.md; account-data.js, account.js, chat-retention.js):
// what is one person's is never seen, run or deleted for another. Stand-in accounts, temp folders, no network.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { makeAccountData, OWN_FILES, nameOf } = require("../account-data.js");
const { makeAccount } = require("../account.js");
const { makeChatRetention, DAY_MS } = require("../chat-retention.js");
const { makeScheduled } = require("../scheduled.js");
const { wipePlan, runWipe } = require("../wipe.js");
const temp = () => fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "acct-")));
const rd = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } };

test("AC1 another account signs in: the first one's voice talk, tasks and lists are put aside, and are back when they sign in again", () => {
  const d = temp(), a = makeAccountData({ dir: d });
  assert.equal(a.use("ana"), false, "the first account keeps what is here (also what was here before this version)");
  for (const f of OWN_FILES) fs.writeFileSync(join(d, f), "ANA " + f);
  fs.writeFileSync(join(d, "local-folders.json"), "the computer's");
  assert.equal(a.use("ana"), false); assert.equal(a.isOther("ana"), false); assert.equal(a.isOther("ben"), true);
  assert.equal(a.use("ben"), true);
  for (const f of OWN_FILES) assert.equal(rd(join(d, f)), null, f);
  assert.equal(rd(join(d, "local-folders.json")), "the computer's");
  fs.writeFileSync(join(d, "voice-past.json"), "BEN");
  assert.equal(makeAccountData({ dir: d }).use("ana"), true, "after a restart too");
  for (const f of OWN_FILES) assert.equal(rd(join(d, f)), "ANA " + f, f);
  assert.equal(a.use("ben"), true); assert.equal(rd(join(d, "voice-past.json")), "BEN"); assert.equal(rd(join(d, "scheduled-tasks.json")), null);
  assert.equal(a.shared(), true);
  assert.ok(!JSON.stringify(fs.readdirSync(d, { recursive: true })).includes("ana") && !rd(join(d, "account-data.json")).includes("ana"), "the account's id is written nowhere");
  assert.equal(a.use(""), false, "signed out: nothing moves");
});

test("AC1b what Coder did in one account's chats (the Activity page's list, in ~/.coder) isn't shown to another, and is back when the first signs in again (2026-12-31)", () => {
  const d = temp(), home = temp(), log = join(home, ".coder", "activity.jsonl"), a = makeAccountData({ dir: d, also: { "activity.jsonl": log } });
  fs.mkdirSync(join(home, ".coder")); a.use("ana"); fs.writeFileSync(log, "ANA");
  a.use("ben"); assert.equal(rd(log), null); fs.writeFileSync(log, "BEN");
  a.use("ana"); assert.equal(rd(log), "ANA"); a.use("ben"); assert.equal(rd(log), "BEN");
  // (Two disks: copied. Held by another program: it stays, whole, and the rest is changed over all the same.)
  for (const code of ["EXDEV", "EBUSY"]) {
    const d2 = temp(), h2 = temp(), l2 = join(h2, "activity.jsonl"), fsx = { ...fs, renameSync: (x, y) => { if (x === l2 || y === l2) throw Object.assign(new Error(code), { code }); return fs.renameSync(x, y); } };
    const b = makeAccountData({ dir: d2, also: { "activity.jsonl": l2 }, fsx }); b.use("ana"); fs.writeFileSync(l2, "ANA"); fs.writeFileSync(join(d2, "voice-past.json"), "ANA");
    assert.equal(b.use("ben"), true); assert.equal(rd(join(d2, "voice-past.json")), null);
    assert.equal(rd(l2), code === "EXDEV" ? null : "ANA"); b.use("ana"); assert.equal(rd(l2), "ANA"); assert.equal(rd(join(d2, "voice-past.json")), "ANA");
  }
  const main = fs.readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /also: \{ "activity\.jsonl": path\.join\(os\.homedir\(\), "\.coder", "activity\.jsonl"\) \}/);
});

test("AC2 the computer stops in the middle of the change: the next start finishes it, and nothing is mixed or lost", () => {
  for (let at = 0; at < 14; at++) {
    const d = temp(); let n = 0, armed = false;
    const fsx = { ...fs, renameSync: (x, y) => { if (armed && n++ === at) throw new Error("power cut"); return fs.renameSync(x, y); } };
    const a = makeAccountData({ dir: d, fsx }); a.use("ana"); for (const f of OWN_FILES) fs.writeFileSync(join(d, f), "ANA");
    a.use("ben"); for (const f of OWN_FILES) fs.writeFileSync(join(d, f), "BEN");
    armed = true; let cut = false; try { a.use("ana"); } catch { cut = true; } armed = false;
    assert.equal(cut, at < 16);
    const b = makeAccountData({ dir: d }); b.use("ana");
    for (const f of OWN_FILES) { assert.equal(rd(join(d, f)), "ANA", f + " cut at " + at); assert.equal(rd(join(d, "accounts", nameOf("ben"), f)), "BEN"); }
    // (And when it is the other one who signs in after the cut.)
    b.use("ben"); for (const f of OWN_FILES) assert.equal(rd(join(d, f)), "BEN");
  }
});

test("AC3 a damaged record of whose data is here counts as none; an unreadable one never throws away anything", () => {
  for (const bad of ["", "null", "[]", "{\"now\":5}", "{\"now\":\"../../etc\",\"seen\":\"x\"}", "{\"from\":\"..\",\"to\":\"..\",\"step\":\"out\"}"]) {
    const d = temp(); fs.writeFileSync(join(d, "account-data.json"), bad); fs.writeFileSync(join(d, "voice-past.json"), "KEEP");
    const a = makeAccountData({ dir: d }); assert.equal(a.use("ana"), false, bad); assert.equal(rd(join(d, "voice-past.json")), "KEEP");
    assert.equal(a.use("ben"), true); assert.equal(rd(join(d, "voice-past.json")), null);
  }
});

test("AC4 the first account's scheduled tasks don't run, or show, for the second", () => {
  const d = temp(), home = temp(), a = makeAccountData({ dir: d }); a.use("ana");
  const mk = () => makeScheduled({ dataFile: join(d, "scheduled-tasks.json"), home });
  const t = mk().create({ name: "Send report", prompt: "Do it", folder: home, schedule: { kind: "manual" } });
  assert.ok(!t.error, t.error); assert.equal(mk().list().length, 1);
  a.use("ben"); assert.deepEqual(mk().list(), []);
  a.use("ana"); assert.equal(mk().list()[0].prompt, "Do it");
});

function chats(home, ids, ageDays) {
  const p = join(home, ".coder", "projects", "app-1"); fs.mkdirSync(p, { recursive: true });
  for (const id of ids) { const f = join(p, id + ".earlier.json"); fs.writeFileSync(f, "x"); const t = (Date.now() - ageDays * DAY_MS) / 1000; fs.utimesSync(f, t, t); }
  return (id) => fs.existsSync(join(p, id + ".earlier.json"));
}
test("AC5 Keep chats for: the second account's list never deletes the first account's old chats; each one's own still go", () => {
  const d = temp(), home = temp(), has = chats(home, ["ana-old", "ana-kept", "ben-old", "orphan"], 60), a = makeAccountData({ dir: d }); a.use("ana");
  const mk = () => makeChatRetention({ file: join(d, "chat-retention.json"), home, scratchRoot: "", shared: () => a.shared() });
  mk().apply({ keep: 90, asked: true, known: ["ana-old", "ana-kept"] });
  a.use("ben");
  assert.deepEqual(mk().sweep().forgot, [], "nothing by the first one's list");
  mk().apply({ keep: 90, asked: true, known: ["ben-old"] });
  const r = mk().apply({ keep: 7, asked: true, known: [] });
  assert.deepEqual(r.forgot, ["ben-old"]); assert.ok(has("ana-old") && has("ana-kept") && has("orphan"));
  a.use("ana"); assert.deepEqual(mk().apply({ keep: 30, asked: true, known: ["ana-kept"] }).forgot, ["ana-old"]);
  assert.ok(has("ana-kept") && has("orphan"));
});

test("AC6 one account only: as before, a chat that left the list and its old files go; a setting this version doesn't know deletes nothing", () => {
  const d = temp(), home = temp(), has = chats(home, ["gone-chat", "here-chat"], 60);
  const r = makeChatRetention({ file: join(d, "r.json"), home, scratchRoot: "" });
  for (const keep of ["7", 5, 0, null, undefined, "Forever", NaN]) assert.deepEqual(r.apply({ keep, asked: true, known: ["here-chat"] }).forgot, [], String(keep));
  assert.ok(has("gone-chat")); assert.deepEqual(r.apply({ keep: 30, asked: true, known: ["here-chat"] }).forgot, ["gone-chat"]);
});

test("AC11 a record from the released version (no `ever`): the app's first start and every one after leave a chat it doesn't name, which may be another account's; this account's own still go", () => {
  const d = temp(), home = temp(), has = chats(home, ["ana-kept", "ana-old", "ben-old"], 60), a = makeAccountData({ dir: d }), file = join(d, "chat-retention.json");
  fs.writeFileSync(file, JSON.stringify({ keep: 30, asked: true, pinned: [], at: 1, known: ["ana-kept", "ana-old"] }));
  const mk = () => makeChatRetention({ file, home, scratchRoot: "", shared: () => a.shared() });
  assert.deepEqual(mk().sweep().forgot, [], "the first start, before anyone's list came"); a.use("ana");
  assert.deepEqual(mk().apply({ keep: 30, asked: true, known: ["ana-kept"] }).forgot, ["ana-old"]);
  assert.deepEqual(mk().apply({ keep: 7, asked: true, known: ["ana-kept"] }).forgot, []); assert.deepEqual(mk().sweep().forgot, []);
  assert.ok(has("ben-old") && has("ana-kept"));
});

test("AC12 the record of who uses this computer half written: it still counts as shared, so nobody else's chats go", () => {
  const d = temp(), a = makeAccountData({ dir: d }); a.use("ana"); fs.writeFileSync(join(d, "scheduled-tasks.json"), "{}"); a.use("ben");
  fs.writeFileSync(join(d, "account-data.json"), '{"now":"ab');
  assert.equal(makeAccountData({ dir: d }).shared(), true); a.use("ben"); assert.equal(a.shared(), true); a.use("ana"); assert.ok(fs.existsSync(join(d, "scheduled-tasks.json")));
  assert.deepEqual(fs.readdirSync(d).filter((n) => n.endsWith(".part")), []);
});

test("AC7 Delete data on this computer takes the other accounts' things too", () => {
  const d = temp(), a = makeAccountData({ dir: d }); a.use("ana"); fs.writeFileSync(join(d, "voice-past.json"), "ANA"); a.use("ben");
  runWipe(wipePlan({ userData: d, home: temp() })); assert.equal(fs.existsSync(join(d, "accounts")), false);
});

// ── account.js: a call for one account, answered after another signed in ──
const tok = (sid) => "h." + Buffer.from(JSON.stringify({ session_id: sid })).toString("base64url") + ".s";
const sess = (id, sid = id) => ({ access_token: tok(sid), refresh_token: "r-" + sid, expires_at: Date.now() + 3600e3, user: { id, email: id + "@test.dev" } });
const seal = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString("utf8") };
function make(answer) {
  const d = temp(), seen = [];
  const acc = makeAccount({ server: "https://s.test", file: join(d, "account.bin"), fs, safeStorage: seal, fetchFn: async (u, o) => { const path = new URL(u).pathname, body = o.body ? JSON.parse(o.body) : {}; seen.push({ path, auth: o.headers.authorization || "", body }); const [status, j] = await answer(path, body, o.headers.authorization || ""); return new Response(JSON.stringify(j), { status }); } });
  const signIn = async (id) => { await acc.sendCode(id + "@test.dev"); const r = await acc.verify("123456"); assert.ok(r.ok, JSON.stringify(r)); };
  return { acc, seen, signIn };
}
const base = (path, body) => path === "/api/auth/signin" ? [200, { ok: true, ticket: "t" }] : path === "/api/auth/verify" ? [200, { ok: true, session: sess(body.email.split("@")[0]), proof: "p-" + body.email.split("@")[0] }] : path === "/api/auth/mfa/status" ? [200, { needed: false }] : path === "/api/auth/logout" ? [200, { ok: true }] : null;

test("AC8 a call made for the first account is never repeated, and never signs out, for the second", async () => {
  for (const no of [{ error: "sign in first" }, { error: "Sign in again.", signin: true }]) {
    let go; const held = new Promise((r) => { go = r; });
    const { acc, seen, signIn } = make(async (path, body) => base(path, body) || (path === "/api/coder/voice/session" ? (await held, [401, no]) : [200, { ok: true, session: sess("ana"), proof: "p-ana" }]));
    await signIn("ana"); const call = acc.call("/api/coder/voice/session", {}); await new Promise((r) => setTimeout(r, 20));
    await acc.signOut(); await signIn("ben"); go();
    assert.ok((await call).error);
    assert.equal(seen.filter((x) => x.path === "/api/coder/voice/session").length, 1);
    assert.equal(acc.signedIn(), true, "the second is still signed in"); assert.equal(acc.pageSession().user.id, "ben");
  }
});

test("AC10 the app: the change happens before anything of the new account opens, and the credential is let go at sign-out", () => {
  const main = fs.readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /function accountChanged\(kind\) \{\n  if \(kind === "in" \|\| kind === "mfa"\) \{ ownDataFor\(\);/);
  assert.match(main, /ownDataFor\(\);\n[^\n]*\n  createWindow\(\);/);
  for (const v of ["voiceTxStore", "voicePastStore", "voicePicksStore", "voiceTermStore", "sentStore", "sessionCronStore", "retainCtl", "sched"]) assert.match(main, new RegExp("\\b" + v + " = null;"), v);
  const files = [...main.matchAll(/getPath\("userData"\), "([\w-]+\.json)"/g)].map((m) => m[1]);
  // (The voice's talk and past talks: voiceFile. The other two names of each are what older versions of the app kept.)
  assert.match(main, /const voiceFile = \(n\) => path\.join\(app\.getPath\("userData"\), n \+ "-coder\.json"\);/);
  for (const n of ["voice-transcript", "voice-past"]) { assert.ok(main.includes('voiceFile("' + n + '")'), n); for (const p of ["", "-screen", "-coder"]) { assert.ok(OWN_FILES.includes(n + p + ".json"), n + p); files.push(n + p + ".json"); } }
  for (const f of OWN_FILES) assert.ok(files.includes(f.replace(/\.damaged$/, "")), f); // (and one put aside as damaged)
  assert.match(main, /coderStop\(\);\n  if \(localRun\) localRun\.signedOut\(\);/);
  assert.ok(JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).build.files.includes("account-data.js"));
});
