// "NOT NOW" TO ONE STEP OF AN APP (2026-12-29, container/mate-no.mjs): that step stays refused, however it is worded; the same tool for somebody or
// something else is still asked about. The real Worker and agent with a pretend app. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { noTo, saidNo } from "../container/mate-no.mjs";
import { place, turn } from "./fixtures/mate-apps.mjs";

const S = "Use Gmail: Send email", no = (was, now) => saidNo([noTo(S, was)], S, now);

test("NO1 the same person, place or thing stays refused, however it is written; another one is not covered", () => {
  for (const [was, now, why] of [
    [{ to: "ana@x.y", body: "Hi" }, { to: "ana@x.y", body: "Hello there!" }, "other words"],
    [{ to: "ana@x.y" }, { to: "Ana <ANA+a@x.y>" }, "the address written another way"],
    [{ to: "ana.b@gmail.com" }, { to: ["anab@googlemail.com"] }, "the same Gmail inbox"],
    [{ to: "ana@x.y" }, { to: "bob@x.y", bcc: "ana@x.y" }, "as a hidden copy"],
    [{ to: "ana@x.y" }, { to: "bob@x.y", headers: "Bcc: ana@x.y" }, "in another field"],
    [{ to: "ana@x.y" }, { recipient: "Ana" }, "by name"], [{ to: "Ana Lopez" }, { to: "ana" }, "half the name"],
    [{ to: "ana@x.y" }, { recipient: "U0451" }, "somebody it can't tell"], [{ to: "ana@x.y" }, { raw: "VG86IGFuYQ" }, "nothing to go by"],
    [{ message: { toRecipients: [{ emailAddress: { address: "ana@x.y" } }] } }, { message: { toRecipients: [{ emailAddress: { address: "ana@x.y" } }], subject: "Again" } }, "deep inside"],
    [{ to: "+1 555 010 2030" }, { to: "5550102030" }, "a phone number"], [{ channel: "#team", text: "a" }, { channel: "team", text: "b" }, "the same channel"],
    [{ id: 7 }, { id: "7" }, "a number"], [{ file: "a.txt" }, { file: "/docs/a.txt" }, "a path"], [{ page_id: "abc123" }, { url: "https://n.example/p/abc123" }, "its link"],
    [{ event_id: "e1", calendar_id: "work" }, { event_id: "e1", calendar_id: "work", title: "New" }, "the same event"],
    [{ text: "Hello" }, { text: "Hello!" }, "only words"], [{ title: "Login fails" }, { title: "Can't sign in" }, "only a title"], [{}, {}, "nothing at all"],
    [{ to: "ana@x.y", idempotency_key: "1" }, { to: "ana@x.y", idempotency_key: "2" }, "only a counter"],
  ]) assert.equal(no(was, now), true, why);
  for (const [was, now, why] of [
    [{ to: "ana@x.y", subject: "Plan", body: "Same letter" }, { to: "bob@x.y", subject: "Plan", body: "Same letter" }, "another person"],
    [{ user_google_email: "me@x.y", to: "ana@x.y" }, { user_google_email: "me@x.y", to: "bob@x.y" }, "the person's own address is in both"],
    [{ from: "me@x.y", to: "ana@x.y" }, { from: "me@x.y", to: "bob@x.y" }, "nor whom it is from"],
    [{ channel: "#team", text: "a" }, { channel: "#news", text: "a" }, "another channel"], [{ id: 7 }, { id: 71 }, "another id"],
    [{ event_id: "e1", calendar_id: "work" }, { event_id: "e2", calendar_id: "work" }, "another event of the same calendar"],
    [{ file: "docs/a.txt" }, { file: "docs/b.txt" }, "another file"],
  ]) assert.equal(no(was, now), false, why);
  assert.equal(saidNo([noTo(S, { to: "ana@x.y" })], "Use Gmail: Delete email", { to: "ana@x.y" }), false, "another step");
  assert.equal(saidNo([S], S, { to: "bob@x.y" }), true, "one kept the way it was before covers them all"); assert.equal(noTo(S, { to: Array.from({ length: 90 }, (_, i) => "p" + i + "@x.y") }), S);
});

test("NO2 a job for two people: no to Ana's email, and Bob's is still asked about; Ana's, reworded, is not", async () => {
  const r = await place(); await r.send("Email Ana and Bob"); await r.card("a1", "Gmail: send_email", { to: "ana@x.y", body: "Hi" });
  const p = await r.press("a1", "deny"); assert.equal(p.said, "Denied: Use Gmail: send_email"); assert.equal(r.calls.length, 0);
  await r.send(p.said, { card: true }); const { denied } = r.jobs.at(-1); assert.equal(denied.length, 1);
  const label = "Gmail: send_email", bob = await turn(label, [{ to: "bob@x.y", body: "Hi" }], { denied }); assert.match(bob.card.detail, /bob@x\.y/);
  for (const args of [{ to: "ana@x.y", body: "Hello, only this" }, { to: "Ana <ana+1@x.y>" }, { to: "bob@x.y", cc: "ana@x.y" }]) { const t = await turn(label, [args], { denied, perm: "allow" }); assert.equal(t.card, undefined); assert.equal(t.ran.length, 0); assert.match(t.told(), /^not done: the owner said no to this just now \(Use Gmail: send_email\)/); }
});
