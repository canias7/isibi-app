// Fakes for the memberships' tests: the accounts' Durable Objects in memory, and the AI's address answering with made-up costs.
import { PlanAccount, account } from "../src/plan-ledger.mjs";

/** env.PLAN_ACCOUNT: one real PlanAccount for each name, its storage a Map. `ns.fail = true`: it can't be reached. */
export function planSpace() {
  const all = new Map();
  const ns = {
    fail: false, calls: 0, all,
    idFromName: (name) => name,
    get(name) {
      if (!all.has(name)) { const kept = new Map(); all.set(name, { kept, it: new PlanAccount({ storage: { get: async (k) => structuredClone(kept.get(k)), put: async (k, v) => { kept.set(k, structuredClone(v)); }, deleteAll: async () => { kept.clear(); } } }) }); }
      return { fetch: async (url, init) => { ns.calls++; if (ns.fail) throw new Error("unreachable"); return all.get(name).it.fetch(new Request(url, init)); } };
    },
    /** What is kept for an account, as stored. */
    of: (uid) => all.get(uid) && all.get(uid).kept.get("s"),
  };
  return ns;
}
export const KEYS = { STRIPE_SECRET_KEY: "sk_test_fake", STRIPE_WEBHOOK_SECRET: "whsec_fake", STRIPE_PRICES: ["pro", "max", "ultra", "ultramax"].flatMap((p) => ["month", "year"].map((e) => p + "_" + e + "=price_" + p + "_" + e)).join(", ") + ", pack=price_pack" };
export const planEnv = (mode = "on", more = {}) => ({ CODER_ON: "on", CODER_PLANS: mode, CODER_USERS: "owner@x.test,everyone", XAI_API_KEY: "k", PLAN_ACCOUNT: planSpace(), ...KEYS, ...more });

/** An account with a running plan. */
export async function member(env, uid = "u1", status = "active", now = Date.now(), plan = "pro") {
  const ask = (op, args) => account(env, uid, op, args, now);
  await ask("customer", { id: "cus_" + uid });
  const { seq } = await ask("seq");
  await ask("apply", { seq, customer: "cus_" + uid, sub: { id: "sub_" + uid, status, plan, every: "month", start: now - 1000, end: now + 30 * 86400000 } });
  return env;
}

const enc = new TextEncoder();
/** A streamed answer: `words` pieces, then its cost. `cut`: ends (or hangs, "hang") before its last event. */
export function sse({ words = 3, ticks = 5e8, cut = "" } = {}) {
  const lines = [];
  for (let i = 0; i < words; i++) lines.push('event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"hello there "}\n\n');
  if (!cut) lines.push('data: ' + JSON.stringify({ type: "response.completed", response: { model: "grok-4.7", status: "completed", output: [], usage: { input_tokens: 100, output_tokens: 9, cost_in_usd_ticks: ticks } } }) + "\n\n");
  let i = 0;
  const body = new ReadableStream({ pull(c) { if (i < lines.length) { const b = enc.encode(lines[i++]); const m = b.length >> 1; c.enqueue(b.slice(0, m)); c.enqueue(b.slice(m)); } else if (cut !== "hang") c.close(); else return new Promise(() => {}); } });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}
export const callBody = (text = "hi", model = "grok-4.7") => JSON.stringify({ model, input: [{ role: "user", content: text }], stream: true });
export const AI_URL = "https://api.x.ai/v1/responses";
