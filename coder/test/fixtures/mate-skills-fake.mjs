// MATES' SKILLS, made up: what the server answers under /mate-skills, kept in memory and changed by the page's own requests, by the
// agreed shapes. No network, no model. `on(key, body, url, raw)` first asks the test: a [status, body] of its own, or undefined.
const KIND = { py: "Script", xlsx: "Excel", pdf: "PDF", txt: "Text", md: "Text", docx: "Word", png: "Picture", html: "Script", zip: "Zip" };
const kind = (n) => KIND[n.split(".").pop().toLowerCase()] || "File";
export function mateSkills({ now = Date.now(), on = null, skills, market } = {}) {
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
  const S = ({ text, files, ...s }) => ({ ...s, files: files.length }), M = ({ text, files, when, ...m }) => m, ok = (x) => ({ ok: true, ...x }), all = () => Object.fromEntries(g.skills.flatMap((s) => s.files).map((x) => [x.id, x]));
  /** For phone-site.mjs's `api`, or a route of one's own: undefined when it is not about skills. */
  g.api = async (key, body, u, raw) => {
    const [m, p0] = key.split(" "), at = p0.indexOf("/mate-skills"); if (at < 0) return undefined;
    const p = p0.slice(at + 12), q = u.searchParams.get("name") || ""; if (m !== "GET") g.posts.push([m, p + (q ? "?" + q : ""), body]);
    if (on) { const a = await on(m + " " + p, body, u, raw); if (a !== undefined) return a; }
    if (p === "" && m === "GET") return ok({ upload: false, skills: g.skills.map(S), market: g.market.map(M) });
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
    return ok({ skill: s });
  };
  return g;
}
