// THE EMAIL ABOUT A SENT REPORT (2026-12-22, src/coder-feedback-mail.mjs, feedback-mail-config.mjs), with a stand-in for Cloudflare's
// binding: no real email is sent. The report is kept first whatever the email does; plain text with no way into the headers; keys
// hidden; a few a day; the addresses only from secrets; the deploy as before without them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, cpSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as M from "../src/coder-feedback-mail.mjs";
import { handlePluginRoutes } from "../src/coder-plugins.mjs";
import { mailConfig, whyNot } from "../feedback-mail-config.mjs";
import { stripJsonc, testConfig, COPIES } from "../test-copy.mjs";

const TO = "makers@example.com", FROM = "coder@alerts.example.com", GH = "ghp_" + "Z9".repeat(18);
/** Storage with versions and conditional writes, as the real bucket has. */
function bucket() {
  const m = new Map(); let v = 0;
  return { m, async get(k) { const o = m.get(k); return o ? { text: async () => o.t, etag: o.e, httpEtag: '"' + o.e + '"' } : null; },
    async put(k, t, o = {}) { const h = o.onlyIf, was = m.get(k); if (h && h.get("if-none-match") === "*" && was) return null; if (h && h.get("if-match") && (!was || h.get("if-match") !== '"' + was.e + '"')) return null; m.set(k, { t: String(t), e: "v" + ++v }); return {}; } };
}
function world({ send = async () => ({ messageId: "1" }), env = {} } = {}) {
  const b = bucket(), mails = [], later = [];
  const e = { FEEDBACK_EMAIL_TO: TO, FEEDBACK_EMAIL_FROM: FROM, FEEDBACK_EMAIL: { send: async (x) => { mails.push(x); return send(x); } }, ...env };
  const write = async (body = {}, uid = "u1", ctx = { waitUntil: (p) => later.push(p) }) => {
    const r = await handlePluginRoutes(new Request("https://x.test/api/coder/feedback/write", { method: "POST", headers: { "user-agent": "UA GoFartherDesktop/0.1.90" }, body: JSON.stringify({ title: "It broke", area: "Chat", details: "First line\nSecond", model: "m1", ...body }) }), b, uid, ["feedback", "write"], { env: e, ctx });
    return { status: r.status, ...(await r.json()) };
  };
  return { b, mails, later, env: e, write, settle: () => Promise.all(later.splice(0)), rec: (r) => JSON.parse(b.m.get("coder-feedback/" + r.receipt + ".json").t), reports: () => [...b.m.keys()].filter((k) => k.startsWith("coder-feedback/")).map((k) => JSON.parse(b.m.get(k).t)) };
}

test("FM1 a report sends one plain-text email with what it names; the record says so", async () => {
  const w = world(), r = await w.write(); await w.settle();
  assert.equal(w.mails.length, 1);
  const { text, ...head } = w.mails[0];
  assert.deepEqual(head, { to: TO, from: { email: FROM, name: "Coder feedback" }, subject: "New Coder feedback: It broke" });
  assert.equal(text, "Title: It broke\nArea: Chat\nDetails: \n    First line\n    Second\n\nApp version: desktop 0.1.90\nSystem: UA GoFartherDesktop/0.1.90\nModel: m1\nAccount id: u1\nTime: " + new Date(w.rec(r).at).toISOString() + "\nReceipt: " + r.receipt + "\nConversation: not added\n");
  assert.equal(w.rec(r).emailed, true);
  assert.doesNotMatch(JSON.stringify(w.rec(r)) + JSON.stringify(r), /example\.com/);
});

test("FM2 the answer never waits for the email: slow, failing or not set up, it is 'sent' and the report is kept, marked not emailed", async () => {
  let go; const slow = world({ send: () => new Promise((ok) => { go = ok; }) });
  const s = await slow.write();
  assert.deepEqual([s.status, s.sent, slow.rec(s).emailed], [200, true, false]);
  await new Promise((r) => setTimeout(r, 20)); go({}); await slow.settle(); assert.equal(slow.rec(s).emailed, true);
  const bad = world({ send: async () => { throw Object.assign(new Error("no " + TO), { code: "E_SENDER_DOMAIN_NOT_AVAILABLE" }); } });
  const f = await bad.write(); await bad.settle();
  assert.deepEqual([f.status, f.sent, bad.rec(f).emailed, bad.rec(f).emailWhy], [200, true, false, "E_SENDER_DOMAIN_NOT_AVAILABLE"]);
  assert.doesNotMatch(JSON.stringify(bad.rec(f)), /example\.com/);
  for (const env of [{ FEEDBACK_EMAIL: undefined }, { FEEDBACK_EMAIL_TO: "" }, { FEEDBACK_EMAIL_FROM: undefined }, { FEEDBACK_EMAIL_TO: "a@b.co, c@d.co" }, { FEEDBACK_EMAIL_FROM: "x@b.co\r\nBcc: y@z.co" }]) {
    const n = world({ env }), r = await n.write(); await n.settle();
    assert.deepEqual([r.status, r.sent, n.rec(r).emailed, n.mails.length], [200, true, false, 0], JSON.stringify(Object.keys(env)));
  }
  // (No waitUntil, or no settings at all: still kept.)
  const none = world(); assert.equal((await none.write({}, "u1", null)).sent, true);
});

test("FM3 no answer in time: given up, not counted back; a refused send gives its place back, so a wrong set-up doesn't use up the day", async () => {
  const w = world({ send: () => new Promise(() => {}) }), r = await w.write({}, "u1", { waitUntil() {} });
  const x = world(); await x.b.put("coder-feedback/a.json", JSON.stringify(w.rec(r)));
  x.env.FEEDBACK_EMAIL.send = () => new Promise(() => {});
  assert.equal(await M.mailReport(x.env, x.b, "a", { timeoutMs: 20 }), "failed");
  assert.equal(JSON.parse(x.b.m.get("coder-feedback/a.json").t).emailWhy, "no answer in time");
  assert.equal(JSON.parse(x.b.m.get("coder/feedback-mail.json").t).n, 1);
  let broken = true; const y = world({ send: async () => { if (broken) throw new Error("x"); } });
  for (let i = 0; i < 12; i++) { await y.write(); await y.settle(); }
  broken = false; const ok = await y.write(); await y.settle();
  assert.equal(y.rec(ok).emailed, true);
});

test("FM4 nothing gets into the headers, half a character or a hidden key either; no HTML part; safe lengths; the conversation is only named", async () => {
  const w = world();
  const r = await w.write({ title: "Hi\r\nBcc: x@evil.test\u2028\u202e\u0000 " + GH + " " + "👩".repeat(300), area: "a\nReceipt: fake", details: "<b>hi</b>\r\nReceipt: fake " + GH + "\n" + "d".repeat(9000) });
  await w.settle();
  const m = w.mails[0];
  assert.deepEqual(Object.keys(m).sort(), ["from", "subject", "text", "to"]);
  assert.doesNotMatch(m.subject, /[\u0000-\u001f\u2028\u202e]/);
  assert.match(m.subject, /^New Coder feedback: Hi Bcc: x@evil\.test \[hidden\] /);
  assert.ok(m.subject.isWellFormed() && m.subject.length < 400 && m.text.length < 9500);
  assert.doesNotMatch(m.subject + m.text, /ghp_/);
  assert.deepEqual(m.text.split("\n").filter((l) => l.startsWith("Receipt: ")), ["Receipt: " + r.receipt]);
  const said = M.reportMail({ ...w.rec(r), transcript: [{ type: "user", text: "PRIVATE WORDS" }] }).text;
  assert.match(said, /\nConversation: added; /); assert.doesNotMatch(said, /PRIVATE/);
  assert.match(M.reportMail({ ...w.rec(r), transcriptDropped: true }).text, /\nConversation: asked for, but too big/);
});

test("FM5 floods: a few from one account, a few a day in all, then one 'waiting' email; every report is kept; the next day starts again", async () => {
  const one = world();
  for (let i = 0; i < M.REPORTS_PER_ACCOUNT + 4; i++) { await one.write(); await one.settle(); }
  assert.equal(one.mails.length, M.REPORTS_PER_ACCOUNT + 1);
  assert.match(one.mails.at(-1).subject, /more reports are waiting/);
  await one.write({}, "u2"); await one.settle(); assert.equal(one.mails.length, M.REPORTS_PER_ACCOUNT + 2, "another account is still emailed");
  assert.equal(one.reports().length, M.REPORTS_PER_ACCOUNT + 5);
  assert.equal(one.reports().filter((x) => x.emailWhy === "over the day's limit" && x.emailed === false).length, 4);
  // (All at the same moment, from many accounts.)
  const many = world(); await Promise.all(Array.from({ length: 8 }, (_, i) => many.write({}, "acc" + i))); await many.settle();
  for (let i = 8; i < 40; i++) { await many.write({}, "acc" + i); await many.settle(); }
  assert.ok(many.mails.length <= M.REPORTS_PER_DAY + 1); assert.equal(many.mails.filter((x) => /waiting/.test(x.subject)).length, 1);
  assert.equal(many.reports().length, 40);
  assert.doesNotMatch(many.b.m.get("coder/feedback-mail.json").t, /acc/, "the day's count names nobody");
  const last = many.reports().at(-1); assert.equal(await M.mailReport(many.env, many.b, last.receipt, { now: Date.now() + 86_400_000 }), "sent");
});

test("FM6 a report deleted meanwhile (its account was) is not written back", async () => {
  const w = world(); let r; w.env.FEEDBACK_EMAIL.send = async () => { w.b.m.delete("coder-feedback/" + r + ".json"); };
  await w.b.put("coder-feedback/z.json", JSON.stringify({ receipt: "z", uid: "u1", title: "t", details: "d", at: 1, emailed: false })); r = "z";
  assert.equal(await M.mailReport(w.env, w.b, "z"), "sent"); assert.ok(!w.b.m.has("coder-feedback/z.json"));
});

test("FM7 the deploy: the binding only with both addresses; otherwise nothing changes and nothing fails; no address in a file or the log; test copies never", () => {
  const live = JSON.parse(stripJsonc(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8")));
  assert.equal(live.send_email, undefined, "not in the settings everyone deploys");
  assert.deepEqual(mailConfig(live, { FEEDBACK_EMAIL_TO: TO, FEEDBACK_EMAIL_FROM: FROM + "\n" }), { ...live, send_email: [{ name: "FEEDBACK_EMAIL" }] });
  for (const env of [{}, { FEEDBACK_EMAIL_TO: TO }, { FEEDBACK_EMAIL_FROM: FROM }, { FEEDBACK_EMAIL_TO: "me", FEEDBACK_EMAIL_FROM: FROM }]) { assert.equal(mailConfig(live, env), null); assert.doesNotMatch(whyNot(env), /example\.com/); }
  for (const c of Object.values(COPIES)) assert.equal(testConfig(live, c).send_email, undefined);
  // (Run as the deploy runs it, on a copy, so nothing is written here.)
  const dir = mkdtempSync(join(tmpdir(), "fbmail-")), here = fileURLToPath(new URL("..", import.meta.url));
  try {
    for (const f of ["feedback-mail-config.mjs", "test-copy.mjs", "wrangler.jsonc"]) cpSync(join(here, f), join(dir, f));
    for (const f of ["src", "container"]) cpSync(join(here, f), join(dir, f), { recursive: true });
    const run = (env) => spawnSync(process.execPath, ["feedback-mail-config.mjs"], { cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
    const on = run({ FEEDBACK_EMAIL_TO: TO, FEEDBACK_EMAIL_FROM: FROM });
    assert.equal(on.status, 0, on.stderr); assert.ok(existsSync(join(dir, "wrangler.live.json")));
    assert.doesNotMatch(on.stdout + on.stderr + readFileSync(join(dir, "wrangler.live.json"), "utf8"), /example\.com/);
    const off = run({}); assert.equal(off.status, 0); assert.ok(!existsSync(join(dir, "wrangler.live.json")), "an old one is taken away");
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const flow = readFileSync(new URL("../../.github/workflows/deploy-coder.yml", import.meta.url), "utf8"), steps = flow.split(/\n {6}- name: /);
  assert.deepEqual(steps.filter((s) => /secrets\.FEEDBACK_EMAIL/.test(s)).map((s) => s.split("\n")[0]), ['"Live: its keys"', "Deploy Coder"]);
  assert.doesNotMatch(steps.find((s) => s.includes("Check the secrets are there")), /FEEDBACK_EMAIL/);
  assert.match(steps.find((s) => s.startsWith("Deploy Coder")), /node feedback-mail-config\.mjs \|\| true\n[\s\S]*deploy --config wrangler\.live\.json; then exit 0; fi\n[\s\S]*fi\n\s+npx --yes wrangler@4\.107\.0 deploy\n/);
  assert.match(readFileSync(new URL("../.gitignore", import.meta.url), "utf8"), /^wrangler\.live\.json$/m);
});
