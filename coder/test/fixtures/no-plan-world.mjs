// AN ACCOUNT THAT HAS SOMETHING EVERYWHERE (2026-12-31; plan-lock-page and plan-lock-walk tests): the whole Worker (joined.mjs) with one
// person who has two Mates and a chat with each side, a schedule, a skill, a connector, a page, a memory and a saved login. Made while the
// plan runs; `end(J)` ends it, so everything is there to look at and nothing may be done.
import { joined } from "./joined.mjs";
import { member } from "../plan-fakes.mjs";
import { account } from "../../src/plan-ledger.mjs";

export { chromium, HOME, sleep } from "./joined.mjs";
export const WHO = "ana@shop.example.com";

export async function filled({ plans = true } = {}) {
  const J = await joined({ plans }), ana = J.person(WHO), id = ana.id; J.ana = ana;
  if (plans) await member(J.w.env, id);
  J.ai.answer = () => "Done, all good.";
  const must = async (at, body) => { const r = await ana.call("POST", at, body); if (r.status >= 300) throw new Error(at + ": " + r.status + " " + JSON.stringify(r.d).slice(0, 200)); return r.d; };
  await ana.get("/gloopy"); await ana.get("/gloopy/chats");
  J.mate = (await must("/gloopy/chats", { name: "Rosa", job: "Orders" })).project; await must("/gloopy/chats", { name: "Tom", job: "Email" });
  J.chat = (await must("/projects", { scratch: true })).project;
  await must("/projects/" + J.chat.id + "/message", { text: "Make a list", mode: "auto" });
  await must("/projects/" + J.mate.id + "/message", { text: "Hello Rosa" });
  await must("/projects/gloopy-main/schedules", { add: { chat: J.mate.id, name: "Morning news", task: "Read the news", every: "day", time: "09:00", time_zone: "UTC" } });
  await must("/schedules", { create: { name: "Daily check", prompt: "Look", cron_expression: "0 9 * * *" } });
  await must("/mate-skills", { name: "tidy-mail", when: "When mail comes", text: "Be tidy" });
  await must("/pages", { create: "docs" });
  await must("/memory", { item: "personal", was: null, text: "I like tea" });
  await must("/projects/gloopy-main/logins", { add: { site: "example.com", username: "ana", password: "pw" } });
  const tools = [{ name: "look", description: "Looks", readOnly: true }, { name: "write", description: "Writes" }], one = (id, name) => JSON.stringify([{ id, name, url: "https://mcp." + name.toLowerCase() + ".test/mcp", status: "ok", auth: "none", tools }]);
  await J.w.bucket.put("connectors/" + id + ".json", one("cabcdefg", "Notes")); await J.w.bucket.put("connectors/" + id + "/mates.json", one("cabcdefh", "Mail"));
  await J.settle(250);
  return J;
}
/** The plan as the payment company says it is now: "ended", or running again (a new one: an ended one never comes back). */
export async function plan(J, status = "active") {
  const id = J.ana.id, { seq, customer } = await account(J.w.env, id, "seq"), day = 864e5, on = status === "active";
  if (on === (J.runs !== false)) return; J.runs = on; if (on) J.nth = (J.nth || 0) + 1;
  const r = await account(J.w.env, id, "apply", { seq, customer, sub: { id: "sub_" + id + (J.nth || ""), status, plan: "pro", every: "month", start: Date.now() - (on ? 1 : 40) * day, end: Date.now() + (on ? 29 : -10) * day } }); if (!r.ok) throw new Error("the plan was not taken: " + r.why);
}
export const end = (J) => plan(J, "ended");
