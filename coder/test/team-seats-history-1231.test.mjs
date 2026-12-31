// A TEAM'S SEATS, MANY MONTHS OF THEM (2026-12-31): people invited, joining, leaving and changing seats, seats bought, taken off and kept after all, cards
// refused, days going by and renewals, in an order nobody would think of (the same one each time: the numbers begin at a fixed seed). After every step:
//   the next bill is for the seats the admin chose, whether somebody sits in them or not
//   what was charged is the price of what was bought, for the days left of it; nobody's coming or going costs anything
//   everybody in the team, and every invite, has a seat that is paid for
//   all the use given in a month is never more than what was paid for it
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { KINDS, ONE, SOLD, counts, covers, sum, teamCents } from "../src/team-config.mjs";
import { seatMonthOf } from "../src/plan-config.mjs";
import { account } from "../src/plan-ledger.mjs";

const DAY = 86400000, STEPS = 90, NAMES = ["leo", "mia", "sam", "zoe", "kim", "bob", "eva", "max", "ivy", "tom"];
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) test("a team's history, seed " + seed, async () => {
  const w = world(), r = dice(seed * 7919), any = (l) => l[Math.floor(r() * l.length)], did = [];
  try {
    const ana = w.as("ana"), who = Object.fromEntries(NAMES.map((n) => [n, w.as(n)])), every = seed % 3 ? "month" : "year", links = new Map();
    const begin = seed % 2 ? {} : { seats: { standard: 1 + Math.floor(r() * 4), premium: 1 + Math.floor(r() * 2) } }, t = await w.team(ana, "Shop", { every, ...begin }), url = "/team/" + t.id;
    const S = () => w.env.TEAM.all.get(t.id).it.s, view = async () => (await ana.get(url)).d;
    // WHAT A MONTH'S USE MAY COME TO: whole seats as it starts, and of one bought in the middle the days left of it.
    let may = 0, month = 0, v = await view();
    const share = () => { const m = S().month; return (m.end - Date.now()) / (m.end - m.start); }, worth = (c) => KINDS.reduce((a, k) => a + c[k] * seatMonthOf(k), 0);
    const given = () => { const m = S().month; let n = Object.values(m.spare).flat().reduce((a, b) => a + b, 0); for (const p of Object.values(S().people)) { const a = w.env.PLAN_ACCOUNT.of(p.place); if (a && a.month && a.month.start === m.start) n += a.month.max; } return n; };
    const right = async (was, charged, note) => {
      v = await view(); const { have, next, spare, least } = v.seats, f = counts((k) => v.people.filter((p) => p.kind === k).length + v.invites.filter((i) => !i.seatless && i.kind === k).length), say = did.slice(-6).join(" | ") + " → " + note;
      assert.equal(w.stripe.bill(), teamCents(next, v.bill.every), "the next bill is for the seats chosen: " + say);
      assert.ok(covers(have, f), "everybody has a paid seat: " + say); assert.deepEqual(spare, counts((k) => have[k] - f[k]), say);
      assert.ok(covers(next, least) && sum(next) >= sum(ONE) && teamCents(next) >= teamCents(ONE), say);
      assert.ok(Math.abs(w.stripe.total() - was - charged) <= 2, "charged " + (w.stripe.total() - was) + ", not " + charged + ": " + say);
      if (S().month.start !== month) { month = S().month.start; may = worth(have); }
      assert.ok(given() <= may * (1 + 1e-6), "use given " + given() + " of " + may + " paid for: " + say);
    };
    await right(w.stripe.total(), 0, "made");
    for (let i = 0; i < STEPS; i++) {
      const had = v.seats, was = w.stripe.total(), people = v.people.filter((p) => p.role !== "owner"), out = NAMES.filter((n) => !v.people.some((p) => p.uid === who[n].id)), step = r(), left = v.bill.left, e = v.bill.every; w.stripe.refuse = r() < 0.15;
      const cost = (n) => (v.state === "active" || v.state === "ending" ? Math.max(0, Math.round((teamCents(n, e) - teamCents(had.have, e)) * left)) : 0);
      // (`on`: who goes to the other kind at the next bill; `kept`: the empty seats that are on that bill too.)
      const onOf = (x) => counts((k) => x.people.filter((p) => p.next && p.next.kind === k).length - x.people.filter((p) => p.next && p.kind === k).length), on = onOf(v), full = counts((k) => had.have[k] - had.spare[k]), kept = (k) => had.next[k] - on[k] > full[k];
      let paid = 0, note = "";
      // (Something that may cost: refused with its price first, then said yes to. A card refused: all is as it was.)
      const buys = async (path, body, n) => {
        const more = counts((k) => Math.max(had.have[k], n[k])), c = cost(more), q = await ana.post(url + path, body); let a = q;
        if (q.status === 409 && q.d.why === "pay") {
          assert.ok(Math.abs(q.d.most - c) <= 2, did.at(-1) + ": said " + q.d.most + ", not " + c); assert.equal(w.stripe.total(), was); assert.deepEqual((await view()).seats, had, "asking changes nothing");
          a = await ana.post(url + path, { ...body, pay: true, most: q.d.most });
          if (a.status === 200) { paid = c; may += KINDS.reduce((x, k) => x + (more[k] - had.have[k]) * seatMonthOf(k), 0) * share(); }
          else { assert.equal(a.d.why, "card"); const x = await view(); assert.deepEqual(x.seats, had, "a card refused changes nothing"); assert.equal(x.invites.length, v.invites.length); }
        }
        return a;
      };
      if (step < 0.22 && out.length) {
        const n = any(out), kind = r() < 0.7 ? "standard" : "premium", again = v.invites.find((x) => x.email === who[n].email); note = "invite " + n + " " + kind; did.push(note);
        const f = counts((k) => full[k] + (k === kind) - (again && !again.seatless && again.kind === k ? 1 : 0)), a = await buys("/invite", { emails: [who[n].email], kind }, f);
        if (a.status === 200) { links.set(n, a.d.sent[0].link.split(".").at(-1)); assert.deepEqual(a.d.seats.next, counts((k) => Math.max(had.next[k], f[k] + on[k])), note + ": the bill is for it from now on"); }
      } else if (step < 0.4 && links.size) {
        const n = any([...links.keys()]), had1 = v.invites.some((x) => x.email === who[n].email); note = n + " joins"; did.push(note);
        const a = await who[n].post("/team/join", { team: t.id, secret: links.get(n) }); if (had1) assert.equal(a.status, 200, note + ": the seat was held: " + JSON.stringify(a.d)); links.delete(n);
      } else if (step < 0.46 && people.length) {
        const p = any(people), n = NAMES.find((x) => who[x].id === p.uid), them = r() < 0.5; note = n + (them ? " leaves" : " is removed"); did.push(note);
        const place = S().people[p.uid].place, a = w.env.PLAN_ACCOUNT.of(place); if (r() < 0.5 && a.month) { const id = "u" + i; await account(w.env, place, "open", { id, est: 1 }); await account(w.env, place, "close", { id, ticks: Math.floor(a.month.max * r()) }); }
        assert.equal((await (them ? who[n].post(url + "/leave") : ana.post(url + "/remove", { uid: p.uid }))).status, 200);
        v = await view(); assert.deepEqual([v.seats.have, sum(v.seats.next)], [had.have, sum(had.next)], "their seat stays, empty");
      } else if (step < 0.49 && v.invites.length) {
        const x = any(v.invites); note = "take back " + x.email; did.push(note); assert.equal((await ana.post(url + "/uninvite", { id: x.id })).status, 200); links.delete(NAMES.find((n) => who[n].email === x.email));
        assert.deepEqual((await view()).seats.next, had.next);
      } else if (step < 0.62) {
        // (Mostly close to the fewest there can be, so that seats run out.)
        const T = Object.fromEntries(SOLD.map((k) => [k, Math.max(0, had.least[k] + (r() < 0.6 ? 0 : Math.floor(r() * 4) - 1))])); note = "seats " + JSON.stringify(T); did.push(note);
        const a = await buys("/seats", { seats: T }, counts((k) => (T[k] || 0) - on[k]));
        if (a.status === 200) assert.deepEqual(a.d.seats.next, { ...T, premium_plus: 0 }); else if (a.d.why === "used") assert.ok(SOLD.some((k) => T[k] < had.least[k])); else assert.ok(["seats", "card", "owed"].includes(a.d.why), JSON.stringify(a.d));
      } else if (step < 0.66 && had.keep) {
        note = "keep them"; did.push(note); assert.equal((await ana.post(url + "/seats", { seats: { standard: had.keep.standard, premium: had.keep.premium } })).status, 200); assert.equal(sum((await view()).seats.next), sum(had.have));
      } else if (step < 0.86 && people.length) {
        const p = any(people), kind = p.kind === "standard" ? "premium" : "standard"; note = (p.next ? "keep " : "") + p.name + " " + kind; did.push(note);
        const to = p.next ? p.kind : kind, up = counts((k) => had.have[k] + (k === to) - (k === p.kind)), c = cost(up), q = await ana.post(url + "/seat", { uid: p.uid, kind: to });
        if (q.status === 409) { assert.equal(q.d.why, "pay"); assert.equal(had.spare.premium, 0); assert.ok(Math.abs(q.d.most - c) <= 2); const a = await ana.post(url + "/seat", { uid: p.uid, kind: to, pay: true, most: q.d.most }); if (a.status === 200) { paid = c; may += (seatMonthOf("premium") - seatMonthOf("standard")) * share(); } else assert.deepEqual((await view()).seats, had); }
        else assert.equal(q.status, 200);
        // (An empty seat that stays: they take it and leave theirs. Else their own seat changes, and there are as many as before.)
        const x = await view(), done = (paid || q.status === 200) && !p.next && !(kept(to) && full[to] < had.have[to]); assert.deepEqual(x.seats.next, counts((k) => had.next[k] + (done ? (k === to) - (k === p.kind) : p.next ? (k === p.kind) - (k === p.next.kind) : 0)), note);
      } else if (step < 0.88 && e === "month" && seed % 4 === 0) {
        note = "by the year"; did.push(note); const c = teamCents(had.next, "year") - Math.round(teamCents(had.have) * left), a = await ana.post(url + "/yearly"); if (a.status === 200) paid = c; else assert.ok(a.d.why === "card" || (a.d.why === "spent" && SOLD.some((k) => had.next[k] < had.have[k])), a.d.why); // (Seats that end with this month, their usage used.)
      } else {
        const d = e === "year" ? any([5, 20, 40, 100]) : any([1, 3, 9, 16]); note = "+" + d + " days"; did.push(note);
        const end = v.bill.end; w.forward(d * DAY);
        if (Date.now() >= end) { w.forward(Math.max(0, end + 1000 - Date.now())); w.stripe.refuse = false; paid = w.stripe.renew(); assert.equal(paid, teamCents(had.next, e), "renewed for the seats chosen"); await ana.get(url + "?fresh=1"); const x = await view(); assert.deepEqual(x.seats.have, had.next, "and those are the seats"); }
      }
      await right(was, paid, note);
    }
  } finally { w.end(); }
});
