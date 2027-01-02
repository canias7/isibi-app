// A MATE THAT GIVES A TRIP TO THREE HELPERS, FROM THE REAL LOOP (2027-01-02), for the page's tests and for a look at it: its chat and each helper's own, while they
// work (`open()` lets them finish) and after, when one left the booking to the Mate, which asks on its own card. A scripted AI and a made-up hotel page; no network.
import { runCoder } from "../../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, MATE_HELPER_TOOLS, MATE_HELPER_BROWSER_TOOL } from "../../container/gloopy-agent.mjs";
import { MATE_HELPER_SYSTEM } from "../../container/mate-helper.mjs";
import { CHECK_SYSTEM, MONITOR_SYSTEM } from "../../container/gloopy-check.mjs";
import { makeHelperBook, helperChat } from "../../container/coder-helperlog.mjs";

const say = (content, ...tool_calls) => ({ message: { role: "assistant", content, ...(tool_calls.length ? { tool_calls } : {}) }, usage: { in: 900, out: 120 } });
let n = 0; const call = (name, args) => ({ id: "t" + (++n), type: "function", function: { name, arguments: JSON.stringify(args) } });
export const ASK = "Plan a long weekend in Lisbon for two, 12 to 15 March, leaving from Madrid. Find a hotel near Alfama under €150 a night and get it ready to book.";
const PAGES = { "https://casa-do-fado.example/rooms": ["Casa do Fado · Rooms", "Double room with breakfast, €128 a night. Free cancellation until 10 March."], "https://casa-do-fado.example/booking": ["Casa do Fado · Your booking", "Double room, 12 to 15 March, 2 guests. Total €384."] };

export async function story() {
  const T = Date.now() - 95_000, events = [], book = makeHelperBook(), handed = []; let t = T, open, at = ""; const gate = new Promise((ok) => { open = ok; });
  const now = () => (t += 700), emit = (e) => events.push({ ...e, at: e.at || now() });
  // (What each helper does: its steps before the gate, the rest after it.)
  const PARTS = {
    Hotel: [() => say("", call("web_search", { query: "hotels near Alfama Lisbon under 150 euros March" })), () => say("Casa do Fado looks best. I'll check its rooms.", call("browser", { action: "open", url: "https://casa-do-fado.example/rooms" })), () => say("", call("browser", { action: "open", url: "https://casa-do-fado.example/booking" })), "gate", () => say("", call("browser", { action: "select", ref: "e4", option: "2 guests" })), () => say("", call("browser", { action: "click", ref: "e9" })),
      () => say("**Casa do Fado**, 6 minutes on foot from Alfama: double room with breakfast, €128 a night, €384 for the three nights, free cancellation until 10 March.\n\nThe booking form is filled in (12 to 15 March, 2 guests). Still needed: press “Book now” on casa-do-fado.example/booking. I did not press it, as that is for Mate to do.")],
    Flights: [() => say("", call("web_search", { query: "Madrid to Lisbon flights 12 March return 15 March" })), () => say("", call("bash", { command: "python3 - <<'X'\nfares = {'08:10': 41, '11:35': 58, '18:20': 37}\nprint(sorted(fares.items(), key=lambda f: f[1]))\nX", description: "Sort the fares by price" })), "gate", () => say("Cheapest good times: out Thursday 18:20 (€37), back Sunday 19:05 (€44). Both are direct, 1 h 20 min.")],
    "Places to eat": [() => say("", call("web_search", { query: "where to eat in Alfama small restaurants" })), "gate", () => say("Three near the hotel: Taberna da Rua (fish, about €25), Mesa Pequena (petiscos, €18), Forno Velho (bakery, opens at 7).")],
  };
  const step = {};
  const send = async (q) => {
    const sys = String(q.messages[0].content), last = q.messages.slice(q.messages.findLastIndex((m) => m.role === "assistant") + 1);
    if (sys.startsWith(CHECK_SYSTEM)) return say(JSON.stringify(/Book now/.test(q.messages[1].content) ? { kind: "book", decision: "ask", costs: true, why: "This books the room." } : { kind: "none", decision: "allow", why: "x" }));
    if (sys === MONITOR_SYSTEM) return say('{"verdict":"ok"}');
    if (q.webSearch) return { ...say("Results"), searches: 1, sources: [] };
    if (sys.startsWith("You are one of Mate's helpers")) {
      const name = Object.keys(PARTS).find((k) => q.messages.some((m) => m.role === "user" && String(m.content).includes(k === "Hotel" ? "a hotel near Alfama" : k === "Flights" ? "flights from Madrid" : "places to eat"))), i = (step[name] = (step[name] ?? -1) + 1);
      if (PARTS[name][i] === "gate") { await gate; step[name]++; } return PARTS[name][step[name]]();
    }
    if (!(q.tools || []).length) return say("Working on it");
    if (last.some((m) => /helpers? (?:is|are) done/.test(String(m.content)))) return say("All three are back. The hotel form is filled in up to its last step, so I'll take it from there.", call("browser", { action: "open", url: "https://casa-do-fado.example/booking" }));
    if (last.some((m) => m.role === "tool" && /^Started 3 helpers/.test(String(m.content)))) return say("I gave this to three helpers: one finds the hotel and fills in its booking form, one looks at flights, one at places to eat. You can keep writing to me; I'll put it together when they're done.");
    if (last.some((m) => m.role === "tool")) return say("", call("browser", { action: "click", ref: "e9" }));
    return say("", call("helpers", { tasks: [{ name: "Hotel", task: "Find a hotel near Alfama in Lisbon for 2 adults, 12 to 15 March, under €150 a night. Choose the best one and fill in its booking form up to the last step. Report the name, the price and what is still needed." }, { name: "Flights", task: "Find flights from Madrid to Lisbon on 12 March and back on 15 March for 2 adults. Report the best times and prices." }, { name: "Places to eat", task: "Find three good places to eat near Alfama, with what they cost." }] }));
  };
  const page = (of) => ({ act: async (a) => { if (a.url) at = of.at = a.url; const [title, text] = PAGES[of.at] || ["Page", ""]; return { text: "Did: " + a.action + "\nPage: " + title + "\nAddress: " + of.at + "\n\n" + text, shot: "", thumb: "" }; },
    describe: async (ref) => ({ element: ref === "e9" ? { tag: "button", role: "button", name: "Book now", form: true } : ref ? { tag: "select", role: "combobox", name: "Guests", form: true } : null, url: of.at, host: "casa-do-fado.example", frameHost: "casa-do-fado.example", title: (PAGES[of.at] || ["Page"])[0], sends: ref === "e9" }), end: async () => {} });
  const mine = page({ at: "" }), deps = { send, now, root: "/work", home: "/home/dev", here: () => "/work", where: (p) => p, exec: async (o) => (o.tool ? { code: 0, output: "" } : { code: 0, output: "[('18:20', 37), ('08:10', 41), ('11:35', 58)]" }), emit, helpersAfter: (l) => handed.push(...l), helperSeen: (e) => book.seen("p", e), browser: { ...mine, forHelper: () => page({ at: "" }) } };
  const opts = { system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, model: "", effort: "", helper: { engine: true, system: MATE_HELPER_SYSTEM, tools: MATE_HELPER_TOOLS, browserTool: MATE_HELPER_BROWSER_TOOL, folder: "/work/helpers", context: "" } };
  const first = await runCoder(deps, { text: ASK, ...opts });
  // (Each has come as far as the gate.)
  for (let i = 0; i < 200 && !Object.keys(PARTS).every((k) => PARTS[k][step[k]] === "gate"); i++) await new Promise((ok) => setTimeout(ok, 10));
  const rows = handed.map((h, i) => ({ id: "h" + (i + 1), desc: h.b.entry.description, command: "", at: T + 3000 + i * 400, deadline: 0, helper: "agent", agentId: h.id, agentType: h.b.entry.type }));
  const chatOf = (id) => helperChat(book.get("p", id), { live: book.live(book.get("p", id)), open: book.open(book.get("p", id)) });
  const outs = () => Object.fromEntries(rows.flatMap((r) => [r.id, r.agentId].map((k) => [k, () => { const c = chatOf(r.agentId); return { helper: "agent", prompt: "", steps: [], chat: { ...c, ...(c.state === "running" ? { startedAt: r.at } : {}) } }; }])));
  return { during: [...events], rows, outs, messages: first.messages, async finish() {
    open(); await Promise.all(handed.map((h) => h.b.promise)); const notes = handed.map((h) => h.note()), seen = events.length;
    const { helperLateSteps } = await import("../../container/server.mjs");
    for (const h of handed) for (const e of helperLateSteps({ id: h.id, kind: "agent", events })) emit({ ...e, at: undefined });
    const second = await runCoder(deps, { ...opts, text: "", messages: first.messages, helperNotes: notes }); void seen;
    return { after: [...events], result: second };
  } };
}
