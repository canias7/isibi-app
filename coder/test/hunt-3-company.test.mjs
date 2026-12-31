// Coming into a paid team through the company's own sign-in: the bill and the shared pages, as when an invite is accepted. The real
// Worker and a pretend Stripe (team-fakes.mjs), with the sign-in service's few answers made up here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { shutKey } from "../src/team-shared.mjs";
import { team } from "../src/team-ledger.mjs";

const P = "11111111-2222-4333-8444-555555555555";
test("in through the company, in a seat somebody left: nothing more is charged, and what they shared before is open; a seat is bought only for who joins by themselves", async () => {
  const w = world({ more: { SUPABASE_SERVICE_KEY: "k" } });
  try {
    const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, w.as("leo")); const quick = globalThis.fetch, cid = "99999999-0000-4000-8000-000000000001";
    const token = "h." + Buffer.from(JSON.stringify({ session_id: "c1", sub: cid, amr: [{ method: "sso/saml", provider: P }] })).toString("base64url") + ".s";
    const user = { id: cid, email: "mia@shop.test", app_metadata: { provider: "sso:" + P }, identities: [{ provider: "sso:" + P, identity_data: { sub: "m1", email: "mia@shop.test" } }] };
    globalThis.fetch = async (u, i) => { const a = String((u && u.url) || u); return a.includes("/auth/v1/token") ? Response.json({ access_token: token, refresh_token: "r", expires_in: 3600, user }) : a.endsWith("/auth/v1/user") && new Headers(i.headers).get("authorization") === "Bearer " + token ? Response.json(user) : a.includes("/logout") ? new Response(null, { status: 204 }) : quick(u, i); };
    await team(w.env, t.id, "who"); w.env.TEAM.all.get(t.id).it.s.sec = { mfa: {}, sso: { on: true, join: true, provider: P, ver: 1 }, domains: [{ name: "shop.test", ok: 1 }], events: [], resets: {} };
    const come = async () => { const s = "s".repeat(43); await w.bucket.put("coder/oauth/flow/" + s + ".json", JSON.stringify({ sso: true, h: "h".repeat(43), from: "web", team: t.id, provider: P, ver: 1, verifier: "v", x: w.clock() + 60000 })); return (await w.fetch(new Request("https://coder.test/api/auth/sso/callback?s=" + s + "&code=c"))).headers.get("location"); };
    assert.match(await come(), /gf_oauth=/); assert.equal(w.stripe.bill(), 17500, "no seat was empty: one more is paid for, which the admin turned on"); assert.equal(w.stripe.total(), 17500); const place = w.env.TEAM.of(t.id).people[cid].place;
    await ana.post(url + "/remove", { uid: cid }); assert.equal(w.stripe.bill(), 17500, "her seat stays, empty"); assert.ok(w.bucket.m.has(shutKey(place)));
    assert.equal((await ana.post(url + "/invite", { emails: ["mia@shop.test"], kind: "standard", pay: true })).status, 200);
    assert.match(await come(), /gf_oauth=/); const p = w.env.TEAM.of(t.id).people[cid]; assert.equal(p.place, place); assert.equal(p.removed, 0);
    assert.equal(w.stripe.bill(), 17500); assert.equal(w.stripe.total(), 17500, "the seat her invite held");
    assert.ok(!w.bucket.m.has(shutKey(place)), "their shared pages are not shut any more");
    // "New people join by themselves" off, and an invite from before that holds no seat, none empty: not let in, and nothing bought.
    const S = w.env.TEAM.all.get(t.id).it.s, sso = S.sec.sso; await ana.post(url + "/remove", { uid: cid }); assert.equal((await ana.post(url + "/invite", { emails: ["mia@shop.test"], kind: "standard" })).status, 200);
    delete S.invites.at(-1).seat; assert.equal((await ana.post(url + "/invite", { emails: ["kim@shop.test"], kind: "standard" })).status, 200, "the seat is empty again, and Kim's invite holds it"); sso.join = false; const paid = w.stripe.total();
    assert.doesNotMatch(await come(), /gf_oauth=/); assert.equal(w.stripe.total(), paid); assert.ok(S.people[cid].removed);
    sso.join = true; assert.match(await come(), /gf_oauth=/); assert.equal(w.stripe.total(), paid + 2500); assert.deepEqual(S.chosen, { standard: 3, premium: 1, premium_plus: 0 });
  } finally { w.end(); }
});
