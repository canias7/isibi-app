// A PHONE'S LIST WITH THINGS IN IT (2026-12-25): Mates, a group and Coder's chats, answered by a stand-in. Used by phone-list-1225.test.mjs.
const M = 60e3, H = 3600e3, D = 24 * H;
export const SCREEN_JPEG = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";
export const MATES = (now = Date.now()) => [
  { id: "gloopy-travel", name: "Travel", look: { shape: "bunny" }, status: "running", at: now - 20e3, last: "" },
  { id: "gloopy-rosa", name: "Rosa", look: { shape: "cat" }, status: "idle", at: now - 3 * H, last: "Your order arrives Friday" },
  { id: "gloopy-inbox", name: "Inbox", look: { shape: "owl" }, status: "idle", at: now - 4 * H, last: "3 emails need you today" },
  { id: "gloopy-money", name: "Money", look: { shape: "robot" }, status: "idle", at: now - D - H, last: "You spent $42 less this week" },
  { id: "gloopy-main", name: "Mate", look: { shape: "drip" }, status: "idle", at: now - 4 * D, last: "Done. The file is in this chat." },
];
export const CHATS = (now = Date.now()) => [
  { id: "c1", title: "Fix the login page", repo: "ana/my-shop", branch: "main", base: "main", status: "running", turn: 2, at: now - 10e3 },
  { id: "c2", title: "Add dark mode", repo: "ana/my-shop", branch: "dark-mode", base: "main", status: "idle", turn: 1, at: now - 61 * M },
  { id: "c3", title: "Make the contact form send email", repo: "ana/portfolio", branch: "contact", base: "main", status: "idle", turn: 1, at: now - 3 * D },
  { id: "c4", title: "Speed up the home page", repo: "ana/my-shop", branch: "speed", base: "main", status: "idle", turn: 1, at: now - 4 * D },
  { id: "c5", title: "Write tests for checkout", repo: "ana/my-shop", branch: "main", base: "main", status: "idle", turn: 1, at: now - 20 * D },
];
/** A group of Mates: `api: { groups: GROUPS }`. */
export const GROUPS = (now = Date.now()) => [{ id: "group-0123456789ab", group: true, name: "Miami trip", at: now - 2 * M, status: "idle", members: [{ id: "gloopy-rosa", name: "Rosa", look: { shape: "cat" } }, { id: "gloopy-travel", name: "Travel", look: { shape: "bunny" } }], working: "", needs: "", last: "Rosa: I found a hotel near the beach" }];
/** The stand-in's answers. `o.mates`, `o.chats`, `o.groups` (functions or lists); `state` keeps the Travel Mate's job and what was asked of its screen. */
export function phoneApi(o = {}) {
  const st = { running: true, control: false, looks: [], picture: o.picture || SCREEN_JPEG, seq: 0, ...(o.state || {}) }, get = (x, f) => (typeof x === "function" ? x() : x || f());
  const ev = [
    { type: "user", text: "Find me 3 cheap flights to Miami next Friday", at: Date.now() - 60e3 }, { type: "text", text: "On it. I'm checking a few sites.", at: Date.now() - 50e3 },
    { type: "bash", id: "s0", tool: "web_search", verb: "Searched", command: "the web", at: Date.now() - 45e3 }, { type: "result", id: "s0", code: 0, output: "10 results", at: Date.now() - 40e3 },
    { type: "bash", id: "s1", tool: "browser", verb: "Open", command: "flights.example/miami", at: Date.now() - 20e3 },
  ];
  const api = (key, body, u) => {
    const mates = get(o.mates, MATES), chats = get(o.chats, CHATS), k = key.replace(/^(\S+) \/api\/coder/, "$1 "), id = decodeURIComponent((/\/projects\/([^/]+)/.exec(k) || [])[1] || "");
    if (o.answer) { const a = o.answer(k, body, u, st); if (a !== undefined) return a; }
    if (k === "GET /gloopy") return { ok: true, gloopy: { ...mates[mates.length - 1], kind: "gloopy", turn: 1 }, chats: mates.map((g) => (g.id === "gloopy-travel" ? { ...g, status: st.running ? "running" : "idle", last: st.running ? "" : "I found three flights" } : g)), browser: true, screen: true, cards: [], logins: [] };
    if (k === "GET /gloopy/chats") return { ok: true, chats: mates.map((g) => (g.id === "gloopy-travel" ? { ...g, status: st.running ? "running" : "idle", last: st.running ? "" : "I found three flights" } : g)) };
    const groups = o.groups ? get(o.groups, GROUPS) : [];
    if (k === "GET /gloopy/groups") return { ok: true, groups };
    if (k.startsWith("GET /gloopy/groups/")) { const w = groups.find((x) => k.endsWith("/" + x.id)); return w && { ok: true, group: { ...w, queue: [], now: null, events: [{ type: "said", by: "gloopy-rosa", at: w.at, text: "I found a hotel near the beach" }] } }; }
    if (k === "GET /projects") return { projects: chats, cloud: true };
    const g = mates.find((x) => x.id === id), c = chats.find((x) => x.id === id), run = id === "gloopy-travel" ? st.running : false;
    if (g && /\/screen$/.test(k)) {
      if (k.startsWith("POST")) { if (typeof body.take === "boolean") st.control = body.take; } else st.looks.push({ stream: u.searchParams.has("stream"), at: Date.now() });
      return { ok: true, view: "screen", shot: st.picture, hash: "h" + (++st.seq), w: 1280, h: 800, url: "https://flights.example/miami", title: "Flights", control: st.control, working: st.running };
    }
    if (g && /\/stop$/.test(k)) { st.running = false; return { ok: true, project: { ...g, kind: "gloopy", status: "idle", turn: 1 } }; }
    if (g && k === "GET /projects/" + id) return { project: { ...g, title: g.name, kind: "gloopy", agent: "gloopy", turn: 1, status: run ? "running" : "idle" }, events: id === "gloopy-travel" ? ev : [{ type: "user", text: "How is my order?", at: g.at - 9000 }, { type: "done", text: g.last, at: g.at }], messages: [], queue: [] };
    if (g && /\/state$/.test(k)) return { running: run, events: [], next: 5, project: { ...g, title: g.name, kind: "gloopy", agent: "gloopy", turn: 1, status: run ? "running" : "idle" } };
    if (c && k === "GET /projects/" + id) return { project: { ...c, mode: "default" }, events: [{ type: "user", text: "Please do it: " + c.title, at: c.at - 9000 }, { type: "done", text: "Done. All tests pass.", at: c.at }], messages: [], queue: [] };
    if (c && /\/state$/.test(k)) return { running: c.status === "running", events: [], next: 2, project: c };
    return undefined;
  };
  return { api, st };
}
