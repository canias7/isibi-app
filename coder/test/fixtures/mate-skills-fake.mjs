// MATES' SKILLS, made up: what the server answers under /mate-skills, kept in memory and changed by the page's own requests, by the
// agreed shapes. No network, no model. `on(key, body, url, raw)` first asks the test: a [status, body] of its own, or undefined.
//
// PEOPLE'S SKILLS IN THE MARKETPLACE (2026-12-30; the addresses and shapes are at the top of src/skill-market-page.mjs): with `send: true` it answers as the
// Worker does with SKILL_SUBMIT "on". Three of one's own were sent already: "Trip planner" is in review, "Budget check" is in the Marketplace, "Reply in my
// style" needs changes. `why`: the words why this person can't send now. g.decide("s1", "market" | "changes" | "refused" | "down", reason) is our answer;
// g.found["s1"] = [{ says, part, line, from, to }] is what looking through finds. test/skill-market-fake-1230.test.mjs holds it to the real shapes.
const KIND = { py: "Script", xlsx: "Excel", pdf: "PDF", txt: "Text", md: "Text", docx: "Word", png: "Picture", html: "Script", zip: "Zip" };
const kind = (n) => KIND[n.split(".").pop().toLowerCase()] || "File";
const CATEGORIES = [["everyday", "Everyday"], ["money", "Money"], ["travel", "Travel"], ["food", "Food"], ["work", "Work"], ["school", "School"], ["shopping", "Shopping"]].map(([id, name]) => ({ id, name }));
export function mateSkills({ now = Date.now(), on = null, skills, market, send = false, why = "" } = {}) {
  const D = 864e5, f = (id, name, size = 2100) => ({ id, name, size, kind: kind(name), type: "application/octet-stream" });
  const mine = (id, name, days, o = {}) => ({ id, name, when: "", by: "Ana Silva", mine: true, reviewed: false, edited: false, on: true, at: now - days * D, editedAt: 0, usedAt: 0, uses: 0, rev: 1, text: "Do it.", files: [], ...o });
  const g = {
    skills: skills || [
      mine("s1", "Trip planner", 1, { when: "When I ask to plan a trip" }),
      mine("s2", "Budget check", 2, { when: "When I ask where my money goes", text: "1. Read the bank file I send.\n2. Run add_up.py to get the totals.\n3. Fill in the budget template.\n4. Tell me the three biggest costs.", files: [f("f1", "Budget template.xlsx", 18000), f("f2", "Add up.py"), f("f3", "Example report.pdf", 90000)], uses: 9, usedAt: now - D }),
      mine("s3", "Weekly report", 3, { by: "Go Farther", mine: false, from: "m9", reviewed: true, uses: 2, usedAt: now - 1000 }),
      mine("s4", "Reply in my style", 4, { on: false }),
      mine("s5", "Meal plan", 5, { by: "Mia Chen", mine: false, from: "m7", reviewed: true, when: "When I ask what to cook this week", text: "Ask me how many people are eating and what we don’t like. Plan dinner for seven days, then make one shopping list for all of it.", files: [f("f4", "Easy recipes.txt"), f("f5", "Example week.pdf")] }),
      mine("s6", "Meeting notes", 6, { by: "Go Farther", mine: false, from: "m8", reviewed: true, edited: true }),
    ],
    market: market || [["m1", "Best price", "Go Farther", 90, 1, 9, 3], ["m2", "Study buddy", "Mia Chen", 80, 9, 8, 9], ["m3", "Gift finder", "Go Farther", 70, 5, 1, 1], ["m4", "Home repair", "Leo Park", 60, 2, 3, 2], ["m5", "Workout plan", "Go Farther", 50, 3, 4, 4], ["m6", "Recipe scaler", "Sam Reed", 40, 4, 5, 5]]
      .map(([id, name, by, adds, week, at, up]) => ({ id, name, by, adds, week, at: now - at * D, updatedAt: now - up * D, added: false, when: "When I need " + name.toLowerCase(), text: "Find the lowest price for what I name.\nCheck three shops.", files: [f("mf1", "Shops.txt")] })),
    staged: {}, posts: [], n: 0, bytes: { f4: "Rice and beans\n<b>not bold</b>", mf1: "Shop one", f2: "print(1)" },
  };
  /** What was sent, by the skill's id: `sent` as the list has it, and `form` as it was filled in. */
  const cs = (n) => "cs-" + String(n).padStart(16, "0"), sentOf = (id) => { const x = g.sent[id]; return x ? { sent: { ...x.sent } } : {}; }, put = (id, state, o = {}) => { g.sent[id] = { sent: { id: cs(id.replace(/\D/g, "") || g.n), state, reason: "", live: state === "market", adds: 0, sentAt: now - D, changed: false, ...o }, form: { name: (g.skills.find((s) => s.id === id) || {}).name || "", about: "What it does, in a line.", by: "Ana Silva", category: "everyday" } }; };
  g.sent = {}; g.found = {}; g.reported = [];
  if (send) {
    g.market = g.market.map((m, i) => ({ ...m, category: CATEGORIES[i % CATEGORIES.length].id, ...(m.by === "Go Farther" ? {} : { about: "Helps with " + m.name.toLowerCase() + ".", featured: false, mine: false, reviewed: true }) }));
    if (!skills) { put("s1", "review"); put("s2", "market", { adds: 128, sentAt: now - 3 * D }); put("s4", "changes", { reason: "Say which kind of reply it is for." }); g.skills.find((s) => s.id === "s5").update = true; }
  }
  g.decide = (id, state, reason = "") => { const x = g.sent[id]; Object.assign(x.sent, { state, reason, live: state === "market" || (x.sent.live && state !== "down") }); };
  /** The addresses under one's own skill, and "Report this skill" and "Update". undefined: not one of these. */
  const sending = (m, p, body) => {
    const r = /^\/market\/([^/]+)\/report$/.exec(p); if (r) { if (!body.why && !body.details) return [400, { error: "Say what is wrong with it.", field: "details" }]; const twice = g.reported.includes(r[1]); g.reported.push(r[1]); return ok(twice ? { already: true } : {}); }
    const o = /^\/(sent\/)?([^/]+)\/(check|submit|take-back|unlist|update)$/.exec(p); if (!o) return undefined; const lost = o[1] ? Object.keys(g.sent).find((k) => g.sent[k].sent.id === o[2]) : "", id = o[1] ? lost : o[2], s = g.skills.find((x) => x.id === id), was = g.sent[id]; if (o[1] ? !was : !s) return [404, { error: "That skill isn’t there any more." }];
    if (o[3] === "update") { if (s.edited && body.over !== true) return [409, { error: "You changed this skill. The new version would replace your changes.", edited: true }]; delete s.update; Object.assign(s, { text: s.text + "\nThe newer version.", edited: false, reviewed: true, rev: s.rev + 1 }); return ok({ skill: S(s) }); }
    if (o[3] === "take-back") { if (!was) return [404, { error: "That skill isn’t there any more." }]; if (was.sent.live) { Object.assign(was.sent, { state: "market", reason: "" }); return ok({ sent: { ...was.sent } }); } delete g.sent[id]; return ok({ sent: null }); }
    if (o[3] === "unlist") { if (!was) return [404, { error: "That skill isn’t there any more." }]; delete g.sent[id]; return ok({ sent: null }); }
    if (!s.mine) return [409, { error: "Only a skill you made yourself can be sent. This one was made by somebody else." }]; if (why) return [403, { error: why }]; const run = s.files.find((x) => x.kind === "Script"); if (run) return [400, { error: "“" + run.name + "” is a file that can run on a computer. For now a skill in the Marketplace can only have words, sheets, PDFs and pictures. Take the file off, then send it.", field: "files" }];
    if (o[3] === "check") return ok({ found: g.found[id] || [] });
    const no = body.mine !== true ? ["mine", "Say that you made this skill and that anyone can use it."] : !body.name ? ["name", "Give the skill a name."] : !body.about ? ["about", "Say in one or two lines what it does."] : !body.by ? ["by", "Give the name to show as its maker."] : /@/.test(body.by) ? ["by", "The name shown can’t be an email or an address. Use a name."] : !CATEGORIES.some((c) => c.id === body.category) ? ["category", "Pick a category."] : null; if (no) return [400, { error: no[1], field: no[0] }];
    put(id, "review", { live: !!(was && was.sent.live), adds: was ? was.sent.adds : 0, sentAt: Date.now(), ...(was ? { id: was.sent.id } : {}) }); g.sent[id].form = { name: body.name, about: body.about, by: body.by, category: body.category }; return ok({ sent: { ...g.sent[id].sent } });
  };
  const S = ({ text, files, ...s }) => ({ ...s, files: files.length, ...sentOf(s.id) }), M = ({ text, files, when, ...m }) => (send ? { ...m, when } : m), ok = (x) => ({ ok: true, ...x }), all = () => Object.fromEntries(g.skills.flatMap((s) => s.files).map((x) => [x.id, x]));
  /** For phone-site.mjs's `api`, or a route of one's own: undefined when it is not about skills. */
  g.api = async (key, body, u, raw) => {
    const [m, p0] = key.split(" "), at = p0.indexOf("/mate-skills"); if (at < 0) return undefined;
    const p = p0.slice(at + 12), q = u.searchParams.get("name") || ""; if (m !== "GET") g.posts.push([m, p + (q ? "?" + q : ""), body]);
    if (on) { const a = await on(m + " " + p, body, u, raw); if (a !== undefined) return a; }
    if (send) { const a = sending(m, p, body); if (a !== undefined) return a; }
    if (p === "" && m === "GET") return ok({ upload: false, skills: g.skills.map(S), market: g.market.map(M), ...(send ? { categories: CATEGORIES, submit: { can: !why, why, by: "Ana Silva" }, sent: Object.entries(g.sent).filter(([id, x]) => x.sent.live && !g.skills.some((s) => s.id === id)).map(([, x]) => ({ name: x.form.name, ...x.sent })) } : {}) });
    if (p === "" && m === "POST") { if (g.skills.some((s) => s.name.toLowerCase() === body.name.toLowerCase())) return [409, { error: "You have a skill with that name already." }]; const s = mine("n" + ++g.n, body.name, 0, { at: Date.now(), when: body.when, text: body.text, files: body.files.map((x) => g.staged[x]) }); g.skills.push(s); return ok({ skill: S(s) }); }
    if (p === "/upload") { const x = f("u" + ++g.n, q, 5); g.staged[x.id] = x; return ok({ file: x }); }
    if (p === "/read") return ok({ notSkill: true });
    const mk = /^\/market\/([^/]+)(?:\/(add|files)(?:\/(.+))?)?$/.exec(p);
    if (mk) { const x = g.market.find((y) => y.id === mk[1]); if (!x) return [404, { error: "This skill isn’t in the Marketplace any more." }]; if (mk[2] === "files") return { bytes: g.bytes[mk[3]] || "bytes" }; if (!mk[2]) return ok({ skill: x }); if (x.added) return ok({ skill: S(g.skills.find((s) => s.from === x.id)), already: true }); x.added = true; const s = mine("a" + ++g.n, x.name, 0, { at: Date.now(), by: x.by, mine: false, from: x.id, reviewed: true, when: x.when, text: x.text, files: x.files }); g.skills.push(s); return ok({ skill: S(s) }); }
    const o = /^\/([^/]+)(?:\/(on|files)(?:\/(.+))?)?$/.exec(p), s = o && g.skills.find((y) => y.id === o[1]); if (!s) return [404, { error: "This skill was deleted." }];
    if (o[2] === "on") { s.on = body.on; return ok({ on: s.on }); }
    if (o[2] === "files") return { bytes: g.bytes[o[3]] || "bytes" };
    if (m === "DELETE") { g.skills = g.skills.filter((y) => y !== s); const x = g.market.find((y) => y.id === s.from); if (x) x.added = false; return ok({}); }
    if (m === "PUT") { if (body.rev !== s.rev) return [409, { error: "This skill was changed somewhere else.", changed: true }]; const l = { ...g.staged, ...all() }; Object.assign(s, { name: body.name, when: body.when, text: body.text, files: body.files.map((x) => l[x]), rev: s.rev + 1, edited: !s.mine, reviewed: false, editedAt: Date.now() }); return ok({ skill: S(s) }); }
    return ok({ skill: { ...s, ...(g.sent[s.id] ? { sent: { ...g.sent[s.id].sent, ...g.sent[s.id].form } } : {}) } });
  };
  return g;
}
