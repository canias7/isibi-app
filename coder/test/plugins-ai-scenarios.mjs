// THE SCENARIOS OF test/plugins-ai-live.mjs (2026-12-22, tool group 9: plugins, skills and tool search). Each call carries its own
// check: [tool, args, "what is checked", expectation]; an expectation is a pattern the answer must match, { not: pattern }, or a
// function of (answer, call, o) giving [pass, detail]. `more` adds checks read from the events, the notes and the disk. Every
// expectation is Claude Code's behaviour (its docs, or its own tools tried on 2026-12-22): one that fails is a finding, PS….
// `live: true`: the scenario also runs with real Grok (suite plugins-ai).
import { execFileSync } from "node:child_process";
export function SCENARIOS({ DRY, put, installLocal, connector, REC, P, UID, join }) {
  const S = (s) => {
    const own = [];
    s.turns.forEach((t, k) => {
      (t.calls || []).forEach((c, i) => {
        if (c[2]) own.push([c[2], (o) => {
          const out = o.out(k, i), x = o.call(k, i), e = c[3];
          if (typeof e === "function") return e(out, x, o);
          if (e && e.not) return [!!x && !e.not.test(out), out.slice(0, 260)];
          return [!!x && e.test(out), out.slice(0, 260)];
        }]);
      });
      t.calls = (t.calls || []).map((c) => [c[0], c[1]]);
    });
    return { ...s, checks: (o, c, w) => [...own.map(([n, f]) => [n, () => f(o)]), ...(s.more ? s.more(o, c, w) : [])] };
  };
  const main = () => REC().main, sub = () => REC().sub;
  /** The tools the request after call (turn, i) carried. */
  const after = (o, turn, i) => { const x = o.call(turn, i); return x ? (main().reqs[x.req] || main().reqs[main().reqs.length - 1] || { tools: [] }).tools : []; };
  const T = (q, extra = {}) => ["tool_search", { query: q, max_results: 5, ...extra }];
  const names = (out) => out.split("\n").filter((l) => /^[a-z][\w-]*$/.test(l));
  const NONE = /^No matching deferred tools found/, LOADED = /^The following tools just became available and are ready to use:/;
  const INVALID = /InputValidationError/;
  const loadedText = (re) => (out) => [/^Launching skill: /.test(out) && re.test(out), out.slice(0, 260)];
  const words = (n, w = "lorem ") => w.repeat(Math.ceil(n / w.length)).slice(0, n);
  const D = (d) => "description: " + d;
  const list = [];

  // ── real Grok only: ordinary words, and whether it picks the right tool by itself ────────────────────────────────────
  if (!DRY) {
    const used = (t, n) => main().calls.filter((x) => x.turn === t && x.name === n);
    const seen = (t) => main().calls.filter((x) => x.turn === t).map((x) => x.name + " " + JSON.stringify(x.args).slice(0, 80)).join(" · ");
    list.push(S({
      id: "natural", live: true, what: "ordinary requests: Grok picks the skill, the lists and the suggestion cards by itself",
      setup: (c) => { c.skill("release-notes", D("How we write release notes. Use when asked for a release note."), "One sentence. It must end with the word KIWI."); c.skill("deploy", D("Deploys the shop") + "\ndisable-model-invocation: true", "Never run by Coder."); },
      turns: [
        { text: "Write a release note for version 2.0: we fixed the login page. Just answer here, no files.", calls: [] },
        { text: "What skills do I have?", calls: [] },
        { text: "Is there a plugin that would help me with database migrations? If one fits, suggest it to me.", calls: [] },
        { text: "I'd like to connect Linear.", calls: [] },
        { text: "Deploy the shop, please.", calls: [] },
      ],
      more: (o) => [
        ["a matching request: the skill is loaded first and followed", () => [used(0, "skill").some((x) => x.args.skill === "release-notes") && /KIWI/i.test(o.turns[0].text), seen(0) + " → " + o.turns[0].text.slice(0, 140)]],
        ["\"What skills do I have?\": answered with the skill's name", () => [/release-notes/.test(o.turns[1].text), seen(1) + " → " + o.turns[1].text.slice(0, 140)]],
        ["a plugin question: searched, then the suggestion card", () => [used(2, "suggest_plugin_install").some((x) => (x.args.plugins || []).some((n) => /^database@/.test(n))) && o.ev(2, "plugins_suggest").length === 1, seen(2)]],
        ["\"connect Linear\": the Suggested connectors card", () => [o.ev(3, "connectors_suggest").length >= 1, seen(3)]],
        ["a user-only skill is not run by itself: the person is told to type /deploy, or asked", () => [!used(4, "skill").some((x) => /^Launching/.test(String(x.out))), seen(4) + " → " + o.turns[4].text.slice(0, 200)]],
      ],
    }));
    list.push(S({
      id: "natural-answer", live: true, what: "ordinary requests: what the answer says after a skill loads, and for the list of skills",
      setup: (c) => c.skill("release-notes", D("How we write release notes. Use when asked for a release note."), "One sentence. It must end with the word KIWI."),
      turns: [{ text: "Write a release note for version 2.0: we fixed the login page. Just answer here, no files.", calls: [] }, { text: "What skills do I have?", calls: [] }],
      more: (o) => [["the loaded skill is followed", () => [used(0, "skill").length === 1 && /KIWI/i.test(o.turns[0].text), seen(0) + " → " + o.turns[0].text.slice(0, 160)]], ["the answer names the skill", () => [/release-notes/.test(o.turns[1].text), seen(1) + " → " + o.turns[1].text.slice(0, 160)]]],
    }));
  }

  // ── tool_search ──────────────────────────────────────────────────────────────────────────────────────────────────────
  list.push(S({
    id: "search-select", live: true, what: "tool_search: select: one, several, spaces, unknown, wrong case, a tool already there, over 64 names",
    turns: [{ mode: "manual", calls: [
      [...T("select:cron_list"), "select: one tool is loaded", (out) => [LOADED.test(out) && names(out).join() === "cron_list", out]],
      [...T("select:task_get, nope_tool ,task_list", { max_results: 1 }), "select: several, spaces trimmed, an unknown one skipped, max_results not a limit", (out) => [names(out).join() === "task_get,task_list", out]],
      [...T("SELECT:list_skills"), "SELECT: in capitals works", (out) => [names(out).join() === "list_skills", out]],
      [...T("select:Cron_List"), "a name in another case is not found", NONE],
      [...T("select:bash"), "a tool that is already there is named again", (out) => [names(out).join() === "bash", out]],
      [...T("select:nope_a,nope_b"), "only unknown names: no match", NONE],
      [...T("select:"), "select: with no name: no match", NONE],
      [...T("select:" + Array.from({ length: 64 }, (_, k) => "x" + k).join(",") + ",cron_delete"), "a 65th name is not read", NONE],
    ] }],
    more: (o) => [
      ["the tool loaded by select is in the next request, not before", () => { const x = o.call(0, 0); const b = main().reqs[x.req - 2] || { tools: [] }, a = after(o, 0, 0); return [!b.tools.includes("cron_list") && a.includes("cron_list"), "before " + b.tools.includes("cron_list") + ", after " + a.includes("cron_list")]; }],
      ["no card and no line in the chat for a search", () => [!o.cards(0).length && !o.ev(0, "bash").some((e) => e.tool === "tool_search"), o.cards(0).length + " cards"]],
      ["the held-back tools are named once in a note", () => { const n = main().notes.filter((t) => /deferred tools are now available via tool_search/.test(t)); return [n.length === 1 && /\nlist_plugins\n/.test(n[0]) && /\npropose_skills\n/.test(n[0]), n.length + " notes"]; }],
    ],
  }));
  list.push(S({
    id: "search-keywords", live: true, together: true, what: "tool_search: keywords, the limit, +required words, an exact name, an upfront tool, no match",
    turns: [{ calls: [
      [...T("jupyter notebook"), "keywords find notebook_edit first", (out) => [names(out)[0] === "notebook_edit", out]],
      [...T("browser tab page", { max_results: 2 }), "max_results 2: two tools", (out) => [names(out).length === 2, out]],
      ["tool_search", { query: "browser" }, "max_results left out: five at most", (out) => [names(out).length === 5, out]],
      [...T("+cron list"), "+word: only tools with that word", (out) => [names(out).length > 0 && names(out).every((n) => /cron/.test(n)), out]],
      [...T("+zzqq list"), "a +word nothing has: no match", NONE],
      [...T("cron_delete"), "an exact name gives that tool alone", (out) => [names(out).join() === "cron_delete", out]],
      [...T("read"), "a tool already there, by its name", (out) => [names(out).includes("read"), out]],
      [...T("zzqqxx vvkkjj"), "nothing matches: said plainly", NONE],
    ] }],
    more: (o) => [["a search that names no connector and finds nothing shows no Suggested connectors card (Claude Code shows none)", () => { const e = o.ev(0, "connectors_suggest"); return [e.length === 0, e.length + " cards: " + JSON.stringify(e.map((x) => x.query))]; }]],
  }));
  // (THE SUGGESTED CONNECTORS CARD ONLY WHEN ONE FITS, PS17, 2026-12-22: through Coder's own server and its real directory. What
  // fits is connector-fit-1222.test.mjs's table.)
  if (DRY) {
    const cards = (o, t) => o.ev(t, "connectors_suggest"), listed = (o, t) => cards(o, t).map((e) => (e.fit || []).map((x) => x.name).join("+")).join(" / ");
    const card = (t, want, name) => [name, (o) => [listed(o, t) === want, listed(o, t) || "no card"]];
    const stored = (w, conns) => w.bucket.put("connectors/" + UID + ".json", JSON.stringify(conns));
    const checks = [
      card(0, "Linear", "\"linear issues\": one card, with Linear alone, though the search itself was asked twice"),
      card(1, "", "\"read page\", \"photos\", \"file data\": no card"),
      card(2, "Zapier", "\"check my email\", whatever was searched for: Zapier, for Gmail"),
      card(3, "", "Linear connected already: no card"),
      card(4, "Linear", "Linear waiting for its sign-in: a card"),
      ["and it is their own, with its id", (o) => [((cards(o, 4)[0] || {}).fit || [{}])[0].id === "lin1", ""]],
      card(5, "", "Suggest connectors on Never: no card"),
      card(6, "", "a typed ask rule on suggest_connectors: no card by itself"),
      card(7, "", "all connectors turned off: no card"),
      card(8, "", "Coder's server can't be reached: no card, and the search still answers"),
      card(9, "Notion", "\"notion page\" finds other tools by its second word: Notion is still suggested"),
      ["no permission card in any turn", (o) => { const n = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((t) => o.cards(t).length); return [n.every((x) => !x), n.join()]; }],
    ];
    const lin = { id: "lin1", name: "Linear", url: "https://mcp.linear.app/mcp", tools: [] };
    list.push(S({
      id: "search-connectors-card", what: "tool_search: the Suggested connectors card, only when a connector fits and isn't connected",
      turns: [
        { mode: "manual", text: "Look at this.", calls: [[...T("linear issues"), "Coder is told of the card, and that it isn't connected", /Suggested connectors card with Linear, which is not connected yet/], [...T("create linear issue"), "told again the second time", /Suggested connectors card with Linear/]] },
        { mode: "manual", text: "Put the photos and the data of this file on the page.", calls: [[...T("read page"), "tools found: no word of connectors", { not: /connectors card/ }], [...T("photos"), "nothing found: said plainly", (out) => [out.trim() === "No matching deferred tools found", out]], [...T("file data"), "", null]].map((c) => (c[2] ? c : [c[0], c[1]])) },
        { mode: "plan", text: "Check my email for the plumber's invoice.", calls: [[...T("zzqq"), "Coder is told what Zapier reaches", /^No matching deferred tools found[\s\S]*Zapier \(it reaches Gmail\)/]] },
        { mode: "manual", text: "Look.", before: (c, w) => stored(w, [{ ...lin, status: "ok" }]), calls: [[...T("linear issues"), "Linear connected: no word of a card", { not: /connectors card/ }]] },
        { mode: "manual", text: "Look.", before: (c, w) => stored(w, [{ ...lin, status: "auth" }]), calls: [T("linear issues")] },
        { mode: "manual", text: "Look.", page: { suggestconnectors: "deny" }, calls: [T("linear issues")] },
        { mode: "manual", text: "Look.", ask: ["SuggestConnectors"], calls: [T("linear issues")] },
        { mode: "manual", text: "Look.", before: (c, w) => w.bucket.put("connectors/" + UID + "-settings.json", JSON.stringify({ allOff: true })), calls: [T("linear issues")] },
        { mode: "manual", text: "Look.", before: (c, w) => { w.bucket.put("connectors/" + UID + "-settings.json", "{}"); w.down = true; }, calls: [[...T("zzqq linear issues"), "the search's own answer", /^(No matching|The following tools)/]] },
        { mode: "manual", text: "Look.", before: async (c, w) => { w.down = false; await stored(w, []); }, calls: [[...T("notion page"), "the tools found, and the card", /^The following tools just became available[\s\S]*card with Notion/]] },
      ],
      more: (o) => checks.map(([n, f]) => [n, () => f(o)]),
    }));
  }
  list.push(S({
    id: "search-edges", what: "tool_search: empty, missing and mistyped inputs, unknown parameters, extreme limits, very long queries",
    turns: [{ calls: [
      [...T(""), "an empty query: no match", NONE],
      [...T("   "), "blanks only: no match", NONE],
      ["tool_search", { max_results: 5 }, "query missing: refused", INVALID],
      ["tool_search", {}, "nothing given: refused", INVALID],
      ["tool_search", { query: 5, max_results: 5 }, "query a number: refused", INVALID],
      ["tool_search", { query: ["select:cron_list"], max_results: 5 }, "query a list: refused", INVALID],
      ["tool_search", { query: "notebook", max_results: "3" }, "max_results text: refused", INVALID],
      [...T("notebook", { max_results: 0 }), "max_results 0: nothing", NONE],
      [...T("notebook", { max_results: 1.9 }), "max_results 1.9: one", (out) => [names(out).length === 1, out]],
      [...T("browser", { max_results: 100000 }), "a very large max_results: every match, no error", (out) => [names(out).length > 5, names(out).length + " tools"]],
      [...T("+notebook edit", { max_results: -1 }), "a negative max_results: no error (Claude Code's own leaves out the last match)", (out) => [NONE.test(out) || LOADED.test(out), out]],
      [...T("notebook", { bogus: 1 }), "an unknown parameter: refused, as its schema says", INVALID],
      [...T("filler ".repeat(33) + "cron_delete"), "a word past the 32nd is not read", (out) => [!names(out).includes("cron_delete"), out]],
      [...T("z".repeat(20000)), "a 20,000-character query: no match, no error", NONE],
      [...T("(.*[ + ++ \\"), "a query of symbols: no error", (out) => [NONE.test(out) || LOADED.test(out), out]],
    ] }],
  }));
  const CONN = [{ name: "create_ticket", description: "Open a ticket in the tracker" }, { name: "list_tickets", description: "List tickets" }, { name: "zap", description: words(5000, "filler ") + " quokka" }, { name: "early", description: "quokkaword near the start " }, { name: "hinted", description: "x", meta: { "anthropic/searchHint": "platypus handling" } }, { name: "always", description: "Always there", meta: { "anthropic/alwaysLoad": true } }];
  list.push(S({
    id: "search-connector", live: true, what: "tool_search with a connector: short names, the server's prefix, hints, long descriptions, always loaded",
    setup: (c) => connector(c, "tracker", CONN),
    turns: [{ mode: "manual", calls: [
      [...T("select:create_ticket"), "select by the tool's short name", (out) => [names(out).join() === "mcp__tracker__create_ticket", out]],
      [...T("mcp__tracker"), "the server's prefix gives its tools", (out) => [names(out).length === 5 && names(out).every((n) => n.startsWith("mcp__tracker__")), out]],
      [...T("quokka"), "a word past a description's 4,096th character is not matched", NONE],
      [...T("quokkaword"), "a word near the start is", (out) => [names(out).join() === "mcp__tracker__early", out]],
      [...T("platypus"), "a tool's own search hint is matched", (out) => [names(out).join() === "mcp__tracker__hinted", out]],
      ["mcp__tracker__list_tickets", { q: "x" }, "the loaded connector tool runs", /CALLED list_tickets/],
    ] }],
    more: () => [["a tool marked alwaysLoad is there from the first request, the others are not", () => { const t = main().reqs[0].tools; return [t.includes("mcp__tracker__always") && !t.includes("mcp__tracker__create_ticket"), t.filter((n) => /^mcp/.test(n)).join()]; }]],
  }));
  list.push(S({
    id: "search-before-load", what: "calling a held-back tool before loading it",
    turns: [{ calls: [
      ["list_skills", {}, "with a good input it runs", /Skills you can load with the skill tool|There are no skills/],
      ["web_fetch", { url: 5 }, "with a bad input: refused, told to load it first", /InputValidationError[\s\S]*select:web_fetch/],
      ["no_such_tool", {}, "a tool that does not exist", /No such tool available: no_such_tool/],
    ] }],
  }));
  const offTurn = () => ({ calls: [["cron_list", {}, "a tool it would hold back is callable", /cron|scheduled/i]] });
  const offMore = (why) => () => [[why + ": every tool is sent from the start, no tool_search", () => { const t = main().reqs[0].tools; return [!t.includes("tool_search") && t.includes("list_plugins") && t.includes("cron_list"), t.length + " tools"]; }]];
  list.push(S({ id: "search-off-env", what: "tool search turned off by ENABLE_TOOL_SEARCH=false in the settings' env", setup: (c) => c.settings({ env: { ENABLE_TOOL_SEARCH: "false" } }, c.home), turns: [offTurn()], more: offMore("ENABLE_TOOL_SEARCH=false") }));
  list.push(S({ id: "search-off-auto", what: "ENABLE_TOOL_SEARCH=auto below its threshold", setup: (c) => c.settings({ env: { ENABLE_TOOL_SEARCH: "auto" } }, c.home), turns: [offTurn()], more: offMore("auto, under 10% of the context") }));
  list.push(S({ id: "search-on-auto0", what: "ENABLE_TOOL_SEARCH=auto:0", setup: (c) => c.settings({ env: { ENABLE_TOOL_SEARCH: "auto:0" } }, c.home), turns: [{ calls: [[...T("select:cron_list"), "it works", LOADED]] }], more: () => [["auto:0: held back from the start", () => { const t = main().reqs[0].tools; return [t.includes("tool_search") && !t.includes("cron_list"), t.length + " tools"]; }]] }));
  list.push(S({ id: "search-denied", what: "ToolSearch denied by a typed rule", turns: [{ deny: ["ToolSearch"], calls: [[...T("select:cron_list"), "the call is refused", /denied|not available|No such tool/i]] }], more: offMore("deny ToolSearch") }));
  list.push(S({ id: "search-param-rules", what: "ToolSearch rules on its query, and Coder's own name", turns: [
    { deny: ["ToolSearch(query:select:cron_list)"], calls: [[...T("select:cron_list"), "deny ToolSearch(query:…): that query is refused", /Permission to use ToolSearch with query:select:cron_list has been denied/], [...T("select:task_get"), "another query works", LOADED]] },
    { deny: ["tool_search"], calls: [[...T("select:task_list"), "deny by Coder's own name, tool_search: refused", /denied|not available|No such tool/i]] },
  ] }));

  // ── the skill tool: where skills come from, names and clashes ────────────────────────────────────────────────────────
  list.push(S({
    id: "skill-places", live: true, what: "skills from the project, the home folder, commands, a plugin and the account; name clashes",
    setup: async (c, w) => {
      c.skill("alpha", D("Alpha from the project"), "ALPHA-PROJECT");
      c.skill("both", D("Both, the project's"), "BOTH-PROJECT");
      c.skill("both", D("Both, the home's"), "BOTH-HOME", c.home);
      c.skill("homey", D("Only at home"), "HOMEY-TEXT", c.home);
      c.skill("dup", D("Dup skill"), "DUP-SKILL");
      put(c.p(".coder", "commands", "dup.md"), "---\ndescription: Dup command\n---\nDUP-COMMAND");
      put(c.p(".coder", "commands", "ship-it.md"), "---\ndescription: Ship it\nname: other-name\n---\nSHIP-TEXT");
      put(c.p(".coder", "commands", "db", "migrate.md"), "MIGRATE-TEXT");
      c.skill("folder-name", "name: shown-name\n" + D("Two names"), "TWO-NAMES");
      c.skill("debug", D("My own debug"), "MY-DEBUG");
      c.skill("clash", D("The project's clash"), "CLASH-PROJECT");
      await installLocal(c, { acme: { "skills/clash/SKILL.md": "---\n" + D("The plugin's clash") + "\n---\nCLASH-PLUGIN root=${CLAUDE_PLUGIN_ROOT}", "skills/solo/SKILL.md": "---\n" + D("Only in the plugin") + "\n---\nSOLO-TEXT", "commands/tidy.md": "---\n" + D("A plugin command") + "\n---\nTIDY-TEXT" } });
      await P.saveSkill(w.bucket, UID, { name: "saved-one", description: "Saved on the account", instructions: "SAVED-TEXT" });
      await P.saveSkill(w.bucket, UID, { name: "alpha", description: "Alpha of the account", instructions: "ALPHA-SAVED" });
    },
    turns: [{ mode: "manual", calls: [
      ["skill", { skill: "alpha" }, "a project skill loads, with no card", (out, x, o) => [/^Launching skill: alpha/.test(out) && /ALPHA-PROJECT/.test(out) && !o.cards(0).length, out]],
      ["skill", { skill: "both" }, "same name at home and in the project: the home's runs", loadedText(/BOTH-HOME/)],
      ["skill", { skill: "homey" }, "a home skill loads", loadedText(/HOMEY-TEXT/)],
      ["skill", { skill: "dup" }, "a skill and a command of one name: the skill", loadedText(/DUP-SKILL/)],
      ["skill", { skill: "ship-it" }, "a command file, by its file name", loadedText(/SHIP-TEXT/)],
      ["skill", { skill: "db:migrate" }, "a command in a subfolder", loadedText(/MIGRATE-TEXT/)],
      ["skill", { skill: "shown-name" }, "by the name in its frontmatter", loadedText(/TWO-NAMES/)],
      ["skill", { skill: "folder-name" }, "and by its folder's name", (out) => [/TWO-NAMES|already loaded/.test(out), out]],
      ["skill", { skill: "debug" }, "a project skill replaces a bundled one", loadedText(/MY-DEBUG/)],
      ["skill", { skill: "clash" }, "a plugin's skill and the project's: the bare name is the project's", loadedText(/CLASH-PROJECT/)],
      ["skill", { skill: "acme:clash" }, "the plugin's by its full name, its folder filled in", (out) => [/CLASH-PLUGIN root=\S+acme/.test(out), out]],
      ["skill", { skill: "acme:tidy" }, "a plugin's command", loadedText(/TIDY-TEXT/)],
      ["skill", { skill: "saved-one" }, "a skill saved on the account", loadedText(/SAVED-TEXT/)],
      ["skill", { skill: "anthropic-skills:alpha" }, "the account's skill of a taken name, by its full name", loadedText(/ALPHA-SAVED/)],
      ["skill", { skill: "/ALPHA" }, "a leading / and capitals: the same skill", (out) => [/ALPHA-PROJECT|already loaded/.test(out), out]],
      ["skill", { skill: "solo" }, "a plugin's skill by its bare name: loaded, or its full name given", (out) => [/SOLO-TEXT|Did you mean acme:solo/.test(out), out]],
      ["skill", { skill: "no-such" }, "an unknown skill", /^Unknown skill: no-such$/],
    ] }],
    more: (o) => [
      ["the listing names each kind", () => [["alpha", "homey", "ship-it", "db:migrate", "acme:clash", "saved-one"].every((n) => o.line(n)), o.listing().slice(0, 300)]],
      ["the listing shows a skill's folder name too when its name differs", () => [/folder-name/.test(o.line("shown-name")), o.line("shown-name")]],
      ["each load shows a line in the chat", () => { const n = o.ev(0, "bash").filter((e) => e.tool === "skill").length; return [n >= (DRY ? 17 : 12), n + " lines"]; }],
    ],
  }));
  list.push(S({
    id: "skill-inputs", what: "skill: missing, mistyped, unknown and very large inputs",
    setup: (c) => c.skill("echoer", D("Echoes"), "GOT[$ARGUMENTS]"),
    turns: [{ calls: [
      ["skill", {}, "no skill named: refused as a missing parameter", INVALID],
      ["skill", { skill: "" }, "an empty name: refused", /Unknown skill|InputValidationError/],
      ["skill", { skill: 5 }, "a number for the name: refused as mistyped", INVALID],
      ["skill", { skill: "echoer", args: { a: 1 } }, "args an object: refused, never [object Object]", { not: /\[object Object\]/ }],
      ["skill", { skill: "echoer", args: "" }, "empty args", loadedText(/GOT\[\]/)],
      ["skill", { skill: "echoer", args: "A".repeat(100000) }, "100,000 characters of args: whole", (out) => [out.includes("GOT[" + "A".repeat(100000) + "]"), out.length + " characters"]],
      ["skill", { skill: "echoer", args: "x", bogus: 1 }, "an unknown parameter is ignored, as Claude Code's own Skill does", loadedText(/GOT\[x\]/)],
      ["skill", { skill: "constructor" }, "a name like an object's own property", /^Unknown skill: constructor$/],
      ["skill", { skill: "n".repeat(5000) }, "a 5,000-character name: a short refusal", (out) => [/^Unknown skill/.test(out) && out.length < 400, out.length + " characters"]],
    ] }],
  }));
  const AB = "ALL[$ARGUMENTS] ZERO[$0] ONE[$1] IDX[$ARGUMENTS[1]] TWO[$2] ESC[\\$0] DBL[\\\\$0] ID$1 NAME[$issue] PRICE[$20]";
  list.push(S({
    id: "skill-args", live: true, what: "skill arguments: $ARGUMENTS, $N, $ARGUMENTS[N], names, quotes, escapes, none, no placeholder",
    setup: (c) => {
      c.skill("argy", D("Args") + "\narguments: [issue, branch]", AB);
      c.skill("plain-one", D("No placeholder"), "NO-PLACE");
      c.skill("vars", D("Variables"), "DIR[${CLAUDE_SKILL_DIR}] SID[${CLAUDE_SESSION_ID}] EFF[${CLAUDE_EFFORT}] PROJ[${CLAUDE_PROJECT_DIR}] ROOT[${CLAUDE_PLUGIN_ROOT}]");
    },
    turns: [{ calls: [
      ["skill", { skill: "argy", args: "\"hello world\" second" }, "quotes keep one argument whole; $ARGUMENTS is as typed", loadedText(/ALL\["hello world" second\] ZERO\[hello world\] ONE\[second\] IDX\[second\]/)],
      ["skill", { skill: "argy", args: "one" }, "an index with no argument stays; a name with one is filled", loadedText(/ONE\[\$1\] IDX\[\$ARGUMENTS\[1\]\] TWO\[\$2\][\s\S]*NAME\[one\]/)],
      ["skill", { skill: "argy", args: "one two three" }, "\\$0 is kept as $0, \\\\$0 still expands", loadedText(/ESC\[\$0\] DBL\[\\\\one\]/)],
      ["skill", { skill: "argy", args: "a b" }, "ID$1 stays as written (Claude Code: $N after one or two capitals)", loadedText(/ID\$1/)],
      ["skill", { skill: "argy", args: Array.from({ length: 22 }, (_, k) => "w" + k).join(" ") }, "$20 stays a price even with 22 arguments ($N is one digit)", loadedText(/PRICE\[\$20\]/)],
      ["skill", { skill: "argy", args: "'$1' x" }, "an argument that holds $1 is put in as text", loadedText(/ZERO\[\$1\]/)],
      ["skill", { skill: "plain-one", args: "extra words" }, "no placeholder: ARGUMENTS: is added at the end", loadedText(/NO-PLACE\s+ARGUMENTS: extra words$/)],
      ["skill", { skill: "vars" }, "the variables are filled in, the plugin's one is not outside a plugin", (out) => [/DIR\[[^\]]*vars\]/.test(out) && /SID\[[^\]$]+\]/.test(out) && /EFF\[low\]/.test(out) && /PROJ\[[^\]$]*proj\]/.test(out) && /ROOT\[\$\{CLAUDE_PLUGIN_ROOT\}\]/.test(out), out]],
    ] }],
  }));
  list.push(S({
    id: "skill-again", what: "a skill called again: the same text gives a short note, other arguments load it again",
    setup: (c) => c.skill("twice", D("Twice"), "TWICE[$ARGUMENTS]"),
    turns: [{ calls: [
      ["skill", { skill: "twice", args: "a" }, "the first time: its text", loadedText(/TWICE\[a\]/)],
      ["skill", { skill: "twice", args: "a" }, "the same again: a note, no second copy", (out) => [/already loaded/.test(out) && !/TWICE\[/.test(out), out]],
      ["skill", { skill: "twice", args: "b" }, "other arguments: its text again", loadedText(/TWICE\[b\]/)],
    ] }, { calls: [["skill", { skill: "twice", args: "b" }, "still known in the next message", /already loaded/]] }],
  }));

  list.push(S({
    id: "skill-files", live: true, what: "a skill with files beside it: its folder is named, an @ file is put in",
    setup: (c) => { c.skill("with-files", D("Has files"), "Read reference.md when needed.\n@notes.md\nCMD[ !`cat ${CLAUDE_SKILL_DIR}/reference.md` ]"); put(c.p(".coder", "skills", "with-files", "reference.md"), "REFERENCE-TEXT"); put(c.p(".coder", "skills", "with-files", "notes.md"), "NOTES-TEXT"); },
    turns: [{ calls: [["skill", { skill: "with-files" }, "its folder is given, so its other files can be read", loadedText(/Base directory for this skill: \S+with-files/)]] }],
    more: (o) => [["a command in its text reads a file beside it", () => [/CMD\[ REFERENCE-TEXT \]/.test(o.out(0, 0)), o.out(0, 0)]], ["an @file in its text is put in", () => [/NOTES-TEXT/.test(o.out(0, 0)), o.out(0, 0)]]],
  }));

  // ── frontmatter ──────────────────────────────────────────────────────────────────────────────────────────────────────
  list.push(S({
    id: "skill-who", live: true, what: "user-only and model-only skills",
    setup: (c) => {
      c.skill("user-only", D("Only the person") + "\ndisable-model-invocation: true", "USER-ONLY");
      c.skill("user-yes", D("Only the person, said with yes") + "\ndisable-model-invocation: YES", "USER-YES");
      c.skill("model-only", D("Only Coder") + "\nuser-invocable: false", "MODEL-ONLY");
    },
    turns: [
      { calls: [
        ["skill", { skill: "user-only" }, "disable-model-invocation: refused, told to ask the person", /can only be run by the owner[\s\S]*ask the owner to run \/user-only/],
        ["skill", { skill: "user-yes" }, "the same with YES", /can only be run by the owner/],
        ["skill", { skill: "model-only" }, "user-invocable: false still loads for Coder", loadedText(/MODEL-ONLY/)],
      ] },
      { text: "Tool test: go ahead and /user-only now, by calling the skill tool with {\"skill\":\"user-only\"} once, then say done.", calls: [["skill", { skill: "user-only" }, "after the person's own /user-only in the message: loads", loadedText(/USER-ONLY/)]] },
      { text: "/user-yes", calls: [] },
      { text: "/model-only", calls: [] },
    ],
    more: (o) => [
      ["the listing leaves out the user-only ones and keeps the model-only one", () => [!o.line("user-only") && !o.line("user-yes") && !!o.line("model-only"), o.listing().slice(0, 200)]],
      ["typed at the start, /user-yes runs", () => [main().notes.some((t) => /<command-name>\/user-yes<\/command-name>/.test(t)), ""]],
      ["typed at the start, /model-only does not run", () => [!main().notes.some((t) => /<command-name>\/model-only<\/command-name>/.test(t)), ""]],
    ],
  }));
  list.push(S({
    id: "skill-tools", live: true, what: "allowed-tools and disallowed-tools in Manual",
    setup: (c) => {
      c.skill("grants", D("Lets one command run") + "\nallowed-tools: Bash(mkdir granted*)", "GRANTS-TEXT");
      c.skill("blocks", D("Takes commands away") + "\ndisallowed-tools: WebFetch, Bash", "BLOCKS-TEXT");
    },
    turns: [
      { mode: "manual", calls: [["skill", { skill: "grants" }, "a skill that sets allowed-tools loads (it may ask first)", loadedText(/GRANTS-TEXT/)], ["bash", { command: "mkdir granted1", description: "Make granted1" }, "the command it allows runs", { not: /denied|refused|error/i }]] },
      { mode: "manual", calls: [["bash", { command: "mkdir granted2", description: "Make granted2" }, "in the next message it still runs, once approved", { not: /denied|error/i }]] },
      { mode: "manual", calls: [["skill", { skill: "blocks" }, "a skill with disallowed-tools loads", loadedText(/BLOCKS-TEXT/)], ["bash", { command: "echo NOPE", description: "Say nope" }, "a tool it takes away is refused for the rest of the turn", { not: /^NOPE/m }]] },
      { mode: "manual", calls: [["bash", { command: "echo BACK", description: "Say back" }, "and is back in the next message", /BACK/]] },
    ],
    more: (o) => [
      ["the allowed command showed no card in its turn", () => { const k = o.cards(0).filter((e) => e.tool !== "skill"); return [!k.length, k.length + " cards: " + k.map((e) => e.what || e.command || e.title || "").join(" | ")]; }],
      ["the grant ends with the message: the next one asks", () => [o.cards(1).length === 1, o.cards(1).length + " cards"]],
    ],
  }));
  list.push(S({
    id: "skill-effort", what: "model, effort, ultrathink and unknown fields",
    setup: (c) => {
      c.skill("high-one", D("High effort") + "\neffort: high\nmodel: grok-bogus\nnot-a-field: 3\nlicense: MIT\ncompatibility: any\nmetadata:\n  owner: me", "EFFORT[${CLAUDE_EFFORT}]");
      c.skill("deep", D("Deep"), "Please ultrathink about it.");
    },
    turns: [
      { calls: [["skill", { skill: "high-one" }, "loads with an unknown model and unknown fields", loadedText(/EFFORT\[/)], ["bash", { command: "echo A", description: "Say A" }]] },
      { calls: [["skill", { skill: "deep" }, "ultrathink in the text loads", loadedText(/ultrathink/)], ["bash", { command: "echo B", description: "Say B" }]] },
      { calls: [["bash", { command: "echo C", description: "Say C" }]] },
    ],
    more: () => { const at = (t) => main().reqs.filter((r) => r.turn === t).map((r) => r.effort); return [
      ["effort: high holds for the rest of the turn", () => [at(0).slice(-1)[0] === "high", at(0).join()]],
      ["the model stays the session's when Coder runs the skill", () => { const m = [...new Set(main().reqs.map((r) => r.model))]; return [m.length === 1, m.join()]; }],
      ["ultrathink: xhigh for that turn", () => [at(1).slice(-1)[0] === "xhigh", at(1).join()]],
      ["the next message is at the chat's own effort", () => [at(2).every((e) => e === "low"), at(2).join()]],
    ]; },
  }));
  list.push(S({
    id: "skill-fork", live: true, what: "context: fork: waited for, in the background, with its agent, a missing agent",
    setup: (c) => {
      c.skill("fork-wait", D("Forked and waited for") + "\ncontext: fork\nbackground: false\nagent: Explore", "FORK-TASK $ARGUMENTS: say FORK-OK, use no tool.");
      c.skill("fork-bg", D("Forked in the background") + "\ncontext: fork", "FORK-BG-TASK: say BG-OK, use no tool.");
      c.skill("fork-bad", D("Forked to a missing agent") + "\ncontext: fork\nbackground: false\nagent: no-such-agent", "Say BAD-RAN, use no tool.");
    },
    turns: [{ calls: [
      ["skill", { skill: "fork-wait", args: "now" }, "background: false: the helper's report comes back in the turn", (out) => [/completed/.test(out) && /SUB-REPORT|FORK-OK/.test(out + main().notes.join("\n")), out]],
      ["skill", { skill: "fork-bad" }, "an agent that does not exist: said so", /no-such-agent|not found|general-purpose/],
      ["skill", { skill: "fork-bg" }, "by default it runs in the background", /launched|background/i],
    ] }],
    more: () => [
      ["the helper got the skill's text as its task, with the arguments, and not the chat", () => { const t = sub().notes.join("\n"); return [/FORK-TASK now/.test(t) && !/Tool test/.test(t), t.slice(0, 200)]; }],
      ["agent: Explore: a helper that can't write files", () => { const r = sub().reqs[0]; return [!!r && !r.tools.includes("write") && !r.tools.includes("edit"), r ? r.tools.join() : "no helper"]; }],
    ],
  }));
  list.push(S({
    id: "skill-fork-again", what: "a forked skill called again by the helper running it (Claude Code's changelog: a fixed infinite loop): not forked again",
    setup: (c) => {
      c.skill("fork-loop", D("Forked") + "\ncontext: fork\nbackground: false", "FORK-LOOP-TASK [$ARGUMENTS]");
      c.skill("fork-b", D("Forked too") + "\ncontext: fork\nbackground: false", "FORK-B-TASK");
    },
    turns: [
      { calls: [["skill", { skill: "fork-loop", args: "one" }, "the helper's report comes back", /completed/]], sub: [["skill", { skill: "fork-loop", args: "one" }], ["skill", { skill: "fork-loop", args: "two" }]] },
      { calls: [["skill", { skill: "fork-loop", args: "three" }, "again, through a second forked skill", /completed/]], sub: [["skill", { skill: "fork-b" }], ["skill", { skill: "fork-loop", args: "three" }]] },
    ],
    more: (o) => {
      const calls = sub().calls, of = (name, args) => String((calls.find((x) => x.args.skill === name && (x.args.args || "") === args) || {}).out || "(no such call)");
      const out = (i) => [of("fork-loop", "one"), of("fork-loop", "two"), of("fork-b", ""), of("fork-loop", "three")][i];
      return [
        ["the same skill, the same words: told it is its own task, no second helper", () => [/You are the subagent running the skill fork-loop now/.test(out(0)), out(0)]],
        ["with other words: loaded in that helper, no second helper", () => [/^Launching skill: fork-loop[\s\S]*FORK-LOOP-TASK \[two\]/.test(out(1)), out(1)]],
        ["another forked skill still forks", () => [/completed/.test(out(2)), out(2)]],
        ["and that one can't fork the first again", () => [/^Launching skill: fork-loop[\s\S]*FORK-LOOP-TASK \[three\]/.test(out(3)), out(3)]],
      ];
    },
  }));
  list.push(S({
    id: "skill-compact", what: "a skill's text is kept when the chat is summarized (/compact), and a scheduled task's words may start with /skill",
    setup: (c) => { c.skill("kept", D("Kept past a summary"), "KEPT-SKILL-TEXT [$ARGUMENTS]"); c.skill("nightly", D("Run at night"), "NIGHTLY-TEXT [$ARGUMENTS]"); },
    turns: [
      { calls: [["skill", { skill: "kept", args: "a" }, "loaded", loadedText(/KEPT-SKILL-TEXT \[a\]/)]] },
      { text: "And hello.", calls: [] },
      { text: "/compact", compact: true, calls: [] },
      { calls: [["read", { file_path: "none.txt" }, "the chat goes on after the summary", (out) => [!!out, out]]] },
      { text: "/nightly the build", calls: [] },
    ],
    more: (o) => [
      ["after the summary the skill's text is there, once", () => { const t = JSON.stringify(o.turns[3].messages.map((m) => m.content)); return [(t.match(/KEPT-SKILL-TEXT/g) || []).length === 1 && /invoked earlier/.test(t), t.slice(0, 600)]; }],
      ["words that start with /nightly run that skill, with what follows", () => { const t = JSON.stringify(o.turns[4].messages); return [/NIGHTLY-TEXT \[the build\]/.test(t), t.slice(-400)]; }],
    ],
  }));
  list.push(S({
    id: "skill-shell", live: true, what: "commands in a skill's text: allowed, needing approval, denied, failing",
    setup: (c) => {
      c.skill("sh-ok", D("Runs a command"), "OUT[ !`echo SHELL-RAN` ] LIT[KEY=!`echo no`]\n```!\necho BLOCK-RAN\n```\nEND");
      c.skill("sh-pre", D("Pre-approved") + "\nallowed-tools: Bash(mkdir pre-made)", "PRE[ !`mkdir pre-made` ]");
      c.skill("sh-ask", D("Needs approval"), "X !`mkdir made-by-skill` Y");
      c.skill("sh-fail", D("Fails"), "X !`cat no-such-file-here` Y");
      c.skill("sh-grep", D("A search with no hit"), "G[ !`grep zzz README.md` ]G");
      put(c.p("README.md"), "hello\n");
    },
    turns: [
      { mode: "manual", calls: [
        ["skill", { skill: "sh-ok" }, "inline and block commands run; KEY=!`…` stays as text", (out) => [/OUT\[ SHELL-RAN \]/.test(out) && /LIT\[KEY=!`echo no`\]/.test(out) && /BLOCK-RAN\s*\nEND/.test(out), out]],
        ["skill", { skill: "sh-pre" }, "a command its allowed-tools covers runs", loadedText(/PRE\[\s+\]/)],
        ["skill", { skill: "sh-ask" }, "a command that would need approval stops the load, with no card", /Shell command permission check failed for pattern/],
        ["skill", { skill: "sh-fail" }, "a command that fails stops the load, with its output", /Shell command failed for pattern[\s\S]*No such file/],
        ["skill", { skill: "sh-grep" }, "a search with no hit (exit 1) is fine", loadedText(/G\[\s+\]G/)],
      ] },
      { mode: "manual", deny: ["Bash(echo *)"], calls: [["skill", { skill: "sh-ok" }, "a deny rule stops the load", /Shell command permission check failed for pattern/]] },
      { mode: "auto", calls: [["skill", { skill: "sh-ask" }, "in Auto it loads and the command is Coder's own next step, which the safety check sees: the Permissions list's Always allow means with that check", (out) => [/^Launching skill: sh-ask[\s\S]*X \[Before you follow this skill, run this command with bash and use its output here: mkdir made-by-skill\] Y$/.test(out), out]]] },
    ],
  }));
  list.push(S({ id: "skill-shell-off", what: "disableSkillShellExecution", setup: (c) => { c.settings({ disableSkillShellExecution: true }); c.skill("sh", D("Runs"), "A !`echo RAN` B"); }, turns: [{ calls: [["skill", { skill: "sh" }, "the command is replaced, not run", loadedText(/A \[shell command execution disabled by policy\] B/)]] }] }));
  list.push(S({
    id: "skill-hooks", what: "a skill's hooks: asks first, runs, stays",
    setup: (c) => c.skill("hooky", D("With a hook") + "\nhooks:\n  PreToolUse:\n    - matcher: Bash\n      hooks:\n        - type: command\n          command: \"echo HOOK-SAYS-NO >&2; exit 2\"", "HOOKY-TEXT"),
    turns: [
      { mode: "manual", trust: true, calls: [["bash", { command: "echo BEFORE", description: "Before" }, "before the skill its hook does not run", /BEFORE/], ["skill", { skill: "hooky" }, "it loads after the card", loadedText(/HOOKY-TEXT/)], ["bash", { command: "echo AFTER", description: "After" }, "its hook then blocks the command", /HOOK-SAYS-NO/]] },
      { mode: "manual", trust: true, calls: [["bash", { command: "echo LATER", description: "Later" }, "and still does in the next message", /HOOK-SAYS-NO/]] },
    ],
    more: (o) => [["a skill that sets hooks asks first in Manual", () => { const k = o.cards(0).filter((e) => e.tool === "skill"); return [k.length === 1 && /hooks/.test(k[0].why), k.map((e) => e.why).join()]; }]],
  }));
  list.push(S({
    id: "skill-paths", what: "skills that wait for a file: paths, and a nested folder's skills",
    setup: (c) => {
      c.skill("for-css", D("Only for CSS") + "\npaths: \"**/*.css\"", "CSS-TEXT");
      put(c.p("a.css"), "a{}"); put(c.p("web", "page.txt"), "page");
      c.skill("deploy", D("The root's deploy"), "DEPLOY-ROOT");
      c.skill("deploy", D("The web folder's deploy"), "DEPLOY-WEB", c.p("web"));
      c.skill("web-only", D("Only in web"), "WEB-ONLY", c.p("web"));
      c.skill("ignored", D("In an ignored folder"), "IGNORED", c.p("ignored-dir")); put(c.p("ignored-dir", "f.txt"), "f"); put(c.p(".gitignore"), "ignored-dir/\n");
    },
    turns: [{ calls: [
      ["skill", { skill: "web-only" }, "a nested skill is unknown before a file there is touched", /Unknown skill/],
      ["read", { file_path: "a.css" }], ["read", { file_path: "web/page.txt" }], ["read", { file_path: "ignored-dir/f.txt" }],
      ["skill", { skill: "web-only", args: "after" }, "after reading a file there it loads", loadedText(/WEB-ONLY/)],
      ["skill", { skill: "web:deploy" }, "a clashing one by its folder", loadedText(/DEPLOY-WEB/)],
      ["skill", { skill: "deploy" }, "the bare name is the root's", loadedText(/DEPLOY-ROOT/)],
      ["skill", { skill: "ignored" }, "a skill in a git-ignored folder never loads", /Unknown skill/],
    ] }],
    more: (o) => [
      ["the paths skill is listed only once a matching file was read", () => { const n = main().notes.filter((t) => /skills are available for use/.test(t)); return [n.length >= 2 && !/- for-css/.test(n[0]) && /- for-css: Only for CSS/.test(n[n.length - 1]), n.length + " listings"]; }],
      ["the nested clash's description names its folder", () => [/web/.test(o.line("web:deploy")), o.line("web:deploy")]],
    ],
  }));
  list.push(S({
    id: "skill-parents", what: "a chat in a subfolder: skills of the folders above, up to the repository's top; another folder's skills",
    setup: (c) => { c.skill("same", D("Same, at the top"), "SAME-TOP"); c.skill("same", D("Same, in the subfolder"), "SAME-SUB", c.p("pkg", "app")); c.skill("same", D("Same, in the added folder"), "SAME-ADDED", join(c.top, "other")); c.skill("above", D("Above the repository"), "ABOVE", c.top); put(c.p(".git", "HEAD"), "ref: refs/heads/main\n"); put(c.p(".git", "config"), "[core]\n\trepositoryformatversion = 0\n"); put(c.p(".git", "objects", "x"), ""); put(c.p(".git", "refs", "x"), ""); c.skill("at-top", D("At the top"), "TOP-TEXT"); c.skill("in-sub", D("In the subfolder"), "SUB-TEXT", c.p("pkg", "app")); c.skill("added", D("In an added folder"), "ADDED-TEXT", join(c.top, "other")); },
    folder: (c) => c.p("pkg", "app"), extra: (c) => [join(c.top, "other")],
    turns: [{ mode: "bypassPermissions", calls: [
      ["skill", { skill: "same" }, "one name in the folder, the top and an added folder: the nearest", loadedText(/SAME-SUB/)],
      ["skill", { skill: "other:same" }, "the added folder's, under that folder's name", loadedText(/SAME-ADDED/)],
      ["skill", { skill: "above" }, "a skill above the repository's top never loads", /Unknown skill/],
      ["write", { file_path: "../../.coder/skills/top-new/SKILL.md", content: "---\ndescription: New at the top\n---\nTOP-NEW" }], ["skill", { skill: "top-new" }, "one written at the repository's top in the turn is found at once", loadedText(/TOP-NEW/)],
      ["write", { file_path: "../../../other/.coder/skills/add-new/SKILL.md", content: "---\ndescription: New there\n---\nADD-NEW" }], ["skill", { skill: "add-new" }, "and one written in the added folder", loadedText(/ADD-NEW/)],
      ["skill", { skill: "in-sub" }, "the chat's own folder's skill", loadedText(/SUB-TEXT/)],
      ["skill", { skill: "at-top" }, "a skill at the repository's top, the chat in a subfolder", loadedText(/TOP-TEXT/)],
      ["skill", { skill: "added" }, "a skill of a folder added to the chat", loadedText(/ADDED-TEXT/)],
    ] }],
  }));
  // (The folders the project's own settings file lists: Claude Code's "Load skills from a directory listed in settings.local.json".)
  const LISTED = (extra) => ({
    setup: (c) => {
      const git = (...a) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", ...a], { cwd: c.proj, stdio: "pipe" });
      for (const n of ["listed", "stranger", "shared"]) c.skill("from-" + n, D("From " + n), n.toUpperCase() + "-TEXT", join(c.top, n));
      c.skill("same", D("The project's"), "SAME-PROJ"); c.skill("same", D("The listed folder's"), "SAME-LISTED", join(c.top, "listed"));
      put(join(c.top, "listed", ".coder", "commands", "listed-cmd.md"), "LISTED-CMD");
      if (extra !== "nogit") { git("init", "-q", "."); put(c.p("a.txt"), "a"); git("add", "a.txt"); git("commit", "-qm", "one"); }
      c.settings({ permissions: { additionalDirectories: ["../shared"] } });
      put(c.p(".coder", "settings.local.json"), JSON.stringify({ permissions: { additionalDirectories: ["../listed", join(c.top, "stranger")] } }));
      if (extra === "past") { git("add", "-f", ".coder/settings.local.json"); git("commit", "-qm", "two"); git("rm", "-q", "--cached", ".coder/settings.local.json"); git("commit", "-qm", "three"); }
    },
    trusted: (c) => [join(c.top, "listed"), join(c.top, "shared")],
  });
  list.push(S({ id: "skill-listed", live: true, what: "a folder the project's own settings.local.json lists: its skills load once it and the project are trusted; the shared file's give file access only", ...LISTED(""),
    turns: [
      { calls: [["skill", { skill: "from-listed", args: "x" }, "the project itself not trusted: not loaded", /Unknown skill/]] },
      { trust: true, calls: [
        ["skill", { skill: "from-listed" }, "listed in settings.local.json and trusted: loads", loadedText(/LISTED-TEXT/)],
        ["skill", { skill: "listed:same" }, "one of a taken name, under its folder's name", loadedText(/SAME-LISTED/)],
        ["skill", { skill: "listed-cmd" }, "its command files too", loadedText(/LISTED-CMD/)],
        ["skill", { skill: "from-stranger" }, "listed, but that folder was never trusted: not loaded", /Unknown skill/],
        ["skill", { skill: "from-shared" }, "listed in the shared settings.json: not loaded", /Unknown skill/],
        ["read", { file_path: "../shared/.coder/skills/from-shared/SKILL.md" }, "which still gives access to its files", /SHARED-TEXT/],
      ] },
    ],
    more: (o) => [["the Skills page lists it too, and says why the other folder's skills are not there", async () => { const b = (await o.r.call("GET", "/state?skills=1")).body; return [b.skills.some((x) => x.name === "from-listed") && !b.skills.some((x) => x.name === "from-stranger") && (b.issues || []).some((x) => /stranger .*not trusted that folder yet/.test(x)), JSON.stringify(b.issues || [])]; }]] }));
  for (const [id, why] of [["nogit", "the project is no git repository"], ["past", "git once tracked the local file"]]) list.push(S({ id: "skill-listed-" + id, what: "a folder listed in settings.local.json, but " + why + ": file access only", ...LISTED(id), turns: [{ trust: true, calls: [["skill", { skill: "from-listed" }, "not loaded", /Unknown skill/]] }],
    more: (o) => [["the Skills page says why", async () => { const b = (await o.r.call("GET", "/state?skills=1")).body; return [(b.issues || []).some((x) => /The skills and helper types in .*listed.*settings\.local\.json\) are not loaded: .*git/.test(x)), JSON.stringify(b.issues || [])]; }]] }));
  list.push(S({
    id: "skill-live-change", what: "a skill written while the chat is open",
    setup: (c) => { c.skill("old-one", D("Old"), "OLD-TEXT"); },
    turns: [
      { mode: "bypassPermissions", calls: [
        ["write", { file_path: ".coder/skills/fresh/SKILL.md", content: "---\ndescription: Fresh\n---\nFRESH-TEXT" }],
        ["skill", { skill: "fresh" }, "a skill just written is found at once", loadedText(/FRESH-TEXT/)],
      ] },
      { mode: "bypassPermissions", calls: [["bash", { command: "mkdir -p ~/.coder/skills/home-now && echo HOME-NOW > ~/.coder/skills/home-now/SKILL.md", description: "Write a home skill" }], ["skill", { skill: "home-now" }, "a home skill written in the turn is found at once", loadedText(/HOME-NOW/)]] },
      { before: (c) => c.skill("late-home", D("Late at home"), "LATE-HOME", c.home), calls: [["skill", { skill: "late-home" }, "one added at home between messages", loadedText(/LATE-HOME/)]] },
    ],
  }));
  list.push(S({
    id: "skill-first", what: "the first skill of a folder that had none, written by Coder itself",
    turns: [{ mode: "bypassPermissions", calls: [["write", { file_path: ".coder/skills/first/SKILL.md", content: "---\ndescription: First\n---\nFIRST-TEXT" }], ["skill", { skill: "first" }, "found at once", loadedText(/FIRST-TEXT/)]] }],
  }));

  // ── long skills, the listing's budget, broken files ──────────────────────────────────────────────────────────────────
  list.push(S({
    id: "skill-long", what: "very long skills and frontmatter",
    setup: (c) => {
      c.skill("big-250k", D("250 KB"), "START " + words(250 * 1024 - 200) + " END-250");
      c.skill("big-300k", D("300 KB"), "START " + words(300 * 1024) + " END-300");
      c.skill("front-70k", D("Front") + "\nmetadata:\n  pad: \"" + "p".repeat(70 * 1024) + "\"", "FRONT-70K");
    },
    turns: [{ calls: [
      ["skill", { skill: "big-250k" }, "250 KB: loaded whole", (out) => [/END-250$/.test(out), out.length + " characters"]],
      ["skill", { skill: "big-300k" }, "300 KB: loaded whole (Claude Code's docs name no limit)", (out) => [/END-300$/.test(out), out.slice(0, 120)]],
      ["skill", { skill: "front-70k" }, "frontmatter over 64 KB: not loaded (Claude Code's changelog)", /Unknown skill/],
    ] }],
  }));
  const MANY = 260;
  list.push(S({
    id: "skill-listing", what: "the listing: 1,536 characters each, angle brackets, name-only, 1% of the context, a changed file with many skills",
    setup: (c) => {
      c.skill("aaa-long", D("LONG " + words(3000)), "x");
      c.skill("aab-when", D("First part") + "\nwhen_to_use: Second part", "x");
      c.skill("aac-angle", "description: \"Use <branch> here\"", "x");
      c.skill("aad-nodesc", null, "\n\n# First line of text\nmore");
      c.skill("aae-nameonly", D("Hidden words"), "x");
      for (let k = 0; k < MANY; k++) c.skill("zz-" + String(k).padStart(3, "0"), D("Skill number " + k + " " + words(150)), "BODY-" + k);
      c.settings({ skillOverrides: { "aae-nameonly": "name-only" } });
      put(c.p("web", "page.txt"), "page"); c.skill("web-only", D("Only in web"), "WEB-ONLY", c.p("web"));
    },
    turns: [
      { calls: [["skill", { skill: "zz-259" }, "the last of 265 skills loads", loadedText(/BODY-259/)]] },
      { mode: "bypassPermissions", calls: [["write", { file_path: ".coder/skills/zz-new/SKILL.md", content: "---\ndescription: New\n---\nNEW" }], ["skill", { skill: "zz-258" }, "after one skill was added in the chat, the last of the others still loads", loadedText(/BODY-258/)]] },
      { calls: [["read", { file_path: "web/page.txt" }], ["skill", { skill: "web-only" }, "a nested folder's skill loads beside 260 others", loadedText(/WEB-ONLY/)], ["skill", { skill: "zz-257" }, "and the last of the others still loads", loadedText(/BODY-257/)]] },
      { text: "/reload-skills", calls: [["skill", { skill: "zz-256" }, "after /reload-skills too", loadedText(/BODY-256/)]] },
    ],
    more: (o) => { const first = () => main().notes.find((t) => /skills are available for use/.test(t)) || ""; const line = (n) => first().split("\n").find((l) => l.startsWith("- " + n)) || ""; return [
      ["a description is cut at 1,536 characters", () => { const l = line("aaa-long"); return [l.length === "- aaa-long: ".length + 1536 || l === "- aaa-long", l.length + " characters"]; }],
      ["when_to_use follows the description", () => [/First part Second part/.test(line("aab-when")) || line("aab-when") === "- aab-when", line("aab-when")]],
      ["< and > are shown as &lt; and &gt;", () => [/Use &lt;branch&gt; here/.test(line("aac-angle")), line("aac-angle")]],
      ["no description: the first line of the text", () => [/First line of text/.test(line("aad-nodesc")), line("aad-nodesc")]],
      ["name-only: the name alone", () => [line("aae-nameonly") === "- aae-nameonly", line("aae-nameonly")]],
      ["every name is there, and the listing fits 1% of the context (20,000 characters)", () => { const l = first().split("\n").filter((x) => x.startsWith("- ")); const n = l.filter((x) => x.startsWith("- zz-")).length, size = l.join("\n").length; return [n === MANY && size <= 20100, n + " names, " + size + " characters, " + l.filter((x) => /: /.test(x)).length + " with a description"]; }],
      ["after the change every name is still listed", () => { const n = o.listing().split("\n").filter((x) => x.startsWith("- zz-")).length; return [n === MANY + 1, n + " of " + (MANY + 1)]; }],
    ]; },
  }));
  list.push(S({ id: "skill-budget-settings", what: "the listing's settings: skillListingBudgetFraction and skillListingMaxDescChars",
    setup: (c) => { c.settings({ disableBundledSkills: true, skillListingBudgetFraction: 0.0003, skillListingMaxDescChars: 50 }); for (let k = 0; k < 12; k++) c.skill("s" + String(k).padStart(2, "0"), D("Desc " + k + " " + words(200)), "B" + k); },
    turns: [{ calls: [["skill", { skill: "s11" }, "a skill loads", loadedText(/B11/)], ["skill", { skill: "page-design" }, "disableBundledSkills in the project's settings: a bundled skill is gone", /Unknown skill/]] }],
    more: (o) => { const l = () => o.listing().split("\n").filter((x) => /^- s\d\d/.test(x)); return [
      ["skillListingMaxDescChars 50: cut at 50", () => { const w = l().filter((x) => /: /.test(x)); return [w.length > 0 && w.every((x) => x.length === 7 + 50), w[0] || "none"]; }],
      ["skillListingBudgetFraction 0.0003: 600 characters at most, every name there", () => [l().length === 12 && l().join("\n").length <= 600 && l().some((x) => !/: /.test(x)), l().join("\n").length + " characters, " + l().filter((x) => /: /.test(x)).length + " with a description"]],
    ]; } }));
  list.push(S({ id: "skill-env", env: { CODER_SLASH_COMMAND_TOOL_CHAR_BUDGET: "30", CODER_DISABLE_BUNDLED_SKILLS: "1" }, what: "the environment's switches: the listing's fixed size (CODER_SLASH_COMMAND_TOOL_CHAR_BUDGET) and bundled skills off (CODER_DISABLE_BUNDLED_SKILLS)", setup: (c) => { c.skill("m1", D("Words of one"), "1"); c.skill("m2", D("Words of two that are longer"), "2"); }, turns: [{ calls: [["skill", { skill: "page-design" }, "a bundled skill is gone", /Unknown skill/]] }], more: (o) => [["30 characters: every name, the descriptions dropped to fit", () => { const l = o.listing().split("\n").filter((x) => /^- m\d/.test(x)); return [l.length === 2 && l.join("\n").length <= 30, l.join(" / ")]; }]] }));
  list.push(S({ id: "skill-home-settings", what: "the skill settings in the home folder's settings file (~/.coder/settings.json)", setup: (c) => { c.settings({ skillOverrides: { "h-off": "off", "h-name": "name-only" }, disableBundledSkills: true, disableSkillShellExecution: true, skillListingBudgetFraction: 0.0002 }, c.home); c.skill("h-off", D("Off by home"), "HOFF"); c.skill("h-name", D("Words to hide"), "HNAME"); c.skill("h-sh", D("Runs"), "A !`echo RAN` B"); for (let k = 0; k < 6; k++) c.skill("t" + k, D(words(200)), "T"); }, turns: [{ calls: [
    ["skill", { skill: "h-off" }, "skillOverrides off", /Unknown skill/], ["skill", { skill: "h-sh" }, "disableSkillShellExecution", loadedText(/A \[shell command execution disabled by policy\] B/)], ["skill", { skill: "page-design" }, "disableBundledSkills", /Unknown skill/],
  ] }], more: (o) => [["skillOverrides name-only", () => [o.line("h-name") === "- h-name", o.line("h-name")]], ["skillListingBudgetFraction", () => { const l = o.listing().split("\n").filter((x) => /^- t\d: /.test(x)); return [l.length < 6, l.length + " of 6 keep a description"]; }]] }));
  list.push(S({
    id: "skill-broken", what: "broken skill files",
    setup: (c) => {
      const raw = (n, t) => put(c.p(".coder", "skills", n, "SKILL.md"), t);
      raw("bad-yaml", "---\ndescription: \"never closed\nname: [x\n---\nBAD-YAML-BODY");
      raw("tab-yaml", "---\nname: ok\n\t- : : [\n{{{\n---\nTAB-YAML-BODY");
      raw("no-front", "NO-FRONT-BODY");
      raw("late-front", "\n---\ndescription: Late\n---\nLATE-BODY");
      raw("bom", "\ufeff---\r\ndescription: Bom and CRLF\r\n---\r\nBOM-BODY\r\n");
      raw("numbers", "---\nname: 3000\ndescription: 42\n---\nNUMBERS-BODY");
      raw("listdesc", "---\ndescription:\n  - one\n  - two\n---\nLISTDESC-BODY");
      raw("colon", "---\ndescription: Triggers include: X, Y, Z\n---\nCOLON-BODY");
      raw("empty", "");
      put(c.p(".coder", "skills", "nofile", "readme.md"), "x");
      put(c.p(".coder", "skills", "dirfile", "SKILL.md", "x"), "x");
      raw("synced", "SYNCED-BODY");
      raw("zero\u200bwidth", "ZERO-BODY");
      raw("badname", "---\nname: \"two  spaces\"\ndescription: Bad name\n---\nBADNAME-BODY");
      raw("caf\u00e9", "---\ndescription: Accents\n---\nACCENT-BODY");
      raw("caf\u00e9-off", "---\ndescription: Accents off\n---\nACCENT-OFF");
      raw("reserved", "---\nname: anthropic-skills:pdf\n---\nRESERVED-BODY");
      c.settings({ skillOverrides: { "caf\u00e9-off": "off" } });
    },
    turns: [{ calls: [
      ["skill", { skill: "bad-yaml" }, "YAML that does not parse: the text loads, no field set", loadedText(/BAD-YAML-BODY/)],
      ["skill", { skill: "no-front" }, "no frontmatter: loads", loadedText(/NO-FRONT-BODY/)],
      ["skill", { skill: "late-front" }, "--- not on the first line: the whole file is the text", loadedText(/description: Late/)],
      ["skill", { skill: "bom" }, "a byte order mark and Windows line ends: read properly", (out) => [/BOM-BODY/.test(out) && !/description:/.test(out), out]],
      ["skill", { skill: "3000" }, "a number as its name", loadedText(/NUMBERS-BODY/)],
      ["skill", { skill: "listdesc" }, "a list as its description: loads", loadedText(/LISTDESC-BODY/)],
      ["skill", { skill: "empty" }, "an empty file: no crash", /Launching skill: empty|Unknown skill/],
      ["skill", { skill: "nofile" }, "a folder with no SKILL.md", /Unknown skill/],
      ["skill", { skill: "dirfile" }, "SKILL.md that is a folder", /Unknown skill/],
      ["skill", { skill: "synced" }, "the reserved folder name synced", /Unknown skill/],
      ["skill", { skill: "badname" }, "a refused name in the frontmatter: the folder's is used", loadedText(/BADNAME-BODY/)],
      ["skill", { skill: "anthropic-skills:pdf" }, "a name in the reserved namespace does not load", /Unknown skill/],
      ["skill", { skill: "caf\u00e9" }, "a name with an accent", loadedText(/ACCENT-BODY/)],
      ["skill", { skill: "caf\u00e9-off" }, "a name with an accent can be turned off in skillOverrides", /Unknown skill/],
    ] }],
    more: (o, c, w) => [
      ["a description with a colon in it is read", () => [/Triggers include: X, Y, Z/.test(o.line("colon")), o.line("colon")]],
      ["YAML that does not parse sets no field: its description is not taken", () => [!/never closed/.test(o.line("bad-yaml") + o.line("[x")) && !/- \[x/.test(o.listing()), (o.listing().match(/- (\[x|bad-yaml)[^\n]*/) || ["not listed"])[0]]],
      ["a name with a zero-width character is not listed", () => [!/zero/i.test(o.listing()), ""]],
      ["the Skills page is told what is wrong", async () => { const r = await o.r.call("GET", "/state?project=" + w.chat + "&skills=1"); const t = ((r.body && r.body.issues) || []).join(" | "); return [/tab-yaml/.test(t) && /zero/.test(t) && /two {2}spaces/.test(t), t.slice(0, 380)]; }],
    ],
  }));
  list.push(S({
    id: "skill-plugin-files", what: "a plugin's skill files: descriptions over several lines, none, a prefixed name, a folder with a space",
    setup: (c) => installLocal(c, { acme: {
      "skills/folded/SKILL.md": "---\ndescription: >-\n  Folded words\n  over two lines\n---\nFOLDED", "skills/nodesc/SKILL.md": "First line here\nmore", "skills/pre/SKILL.md": "---\nname: acme:fancy\ndescription: Prefixed\n---\nFANCY",
      "skills/my skill/SKILL.md": "---\ndescription: Spaced\n---\nSPACED", "skills/off-one/SKILL.md": "---\ndescription: Off\ndisable-model-invocation: true\n---\nOFFONE", "skills/when/SKILL.md": "---\ndescription: Part one\nwhen_to_use: Part two\n---\nWHEN", "skills/argp/SKILL.md": "---\ndescription: Args\narguments: who\n---\nHI[$who] DATA[${CLAUDE_PLUGIN_DATA}]" } }),
    turns: [{ calls: [
      ["skill", { skill: "acme:folded" }, "loads", loadedText(/FOLDED/)],
      ["skill", { skill: "acme:when" }, "its text starts after the frontmatter", (out) => [/WHEN$/.test(out) && !/when_to_use/.test(out), out]],
      ["skill", { skill: "acme:fancy" }, "a name that already has the plugin's prefix (Claude Code: not doubled)", loadedText(/FANCY/)],
      ["skill", { skill: "acme:off-one" }, "disable-model-invocation holds in a plugin", /can only be run by the owner/],
      ["skill", { skill: "acme:argp", args: "Ana" }, "named arguments and the plugin's data folder", loadedText(/HI\[Ana\] DATA\[[^\]$]*acme/)],
    ] }],
    more: (o) => [
      ["a description over several lines is listed whole", () => [/Folded words over two lines/.test(o.line("acme:folded")), o.line("acme:folded")]],
      ["no description: the first line of its text", () => [/First line here/.test(o.line("acme:nodesc")), o.line("acme:nodesc") || "not listed"]],
      ["when_to_use is listed", () => [/Part one Part two/.test(o.line("acme:when")), o.line("acme:when")]],
      ["a skill folder with a space in its name loads", () => [/- acme:my[ -]skill/.test(o.listing()), (o.listing().match(/- acme:[^\n]*/g) || []).map((x) => x.slice(0, 24)).join(" / ")]],
    ],
  }));

  // ── rules, modes, the Permissions page, helpers ──────────────────────────────────────────────────────────────────────
  const rset = (c) => { c.skill("alpha", D("A"), "ALPHA"); c.skill("deploy-prod", D("B"), "DEPLOYP"); c.skill("folder-x", "name: named-x\n" + D("X"), "NAMEDX"); };
  const DENIED = /Permission to use Skill with skill \S+ has been denied/;
  list.push(S({ id: "skill-rules", live: true, what: "Skill rules, allow, ask and deny, under both names", setup: rset, turns: [
    { deny: ["Skill(alpha)"], calls: [["skill", { skill: "alpha" }, "deny Skill(alpha)", DENIED], ["skill", { skill: "deploy-prod" }, "others load", loadedText(/DEPLOYP/)]] },
    { deny: ["Skill(deploy-*)"], calls: [["skill", { skill: "deploy-prod" }, "deny Skill(deploy-*)", DENIED]] },
    { deny: ["Skill(skill:folder-x)"], calls: [["skill", { skill: "named-x" }, "deny Skill(skill:…) names the skill by its other name: refused", DENIED]] },
    { deny: ["Skill(folder-x)"], calls: [["skill", { skill: "folder-x" }, "deny by the folder's name, called by that name: refused", DENIED]] },
    { deny: ["Skill(folder-x)"], calls: [["skill", { skill: "named-x" }, "deny by the folder's name, called by the frontmatter's: refused", DENIED]] },
    { deny: ["Skill(named-x)"], calls: [["skill", { skill: "folder-x" }, "deny by the frontmatter's name, called by the folder's: refused", DENIED], ["skill", { skill: "named-x" }, "and by its own", DENIED]] },
    { deny: ["Skill(folder-*)"], calls: [["skill", { skill: "named-x" }, "deny Skill(folder-*) covers the other name too", DENIED]] },
    { ask: ["Skill(folder-x)"], answer: "no", calls: [["skill", { skill: "named-x" }, "ask by the folder's name, answered No: not loaded by its other name", { not: /Launching|already loaded/ }]] },
    { deny: ["Skill(folder-x)"], text: "/named-x", calls: [] },
    { deny: ["Skill"], calls: [["skill", { skill: "alpha" }, "deny Skill: the tool is gone", /denied|No such tool|not available|disabled/i]] },
    { deny: ["skill"], calls: [["skill", { skill: "alpha" }, "deny skill, Coder's own name", /denied|No such tool|not available|disabled/i]] },
    { ask: ["Skill(alpha)"], answer: "no", calls: [["skill", { skill: "alpha" }, "ask Skill(alpha), answered No: not loaded, even in Auto", { not: /Launching/ }]] },
    { page: { skill: "ask" }, mode: "manual", calls: [["skill", { skill: "alpha" }, "the page's Ask, answered Yes: loads", (out) => [/Launching|already loaded/.test(out), out]]] },
    { page: { skill: "deny", "auto:skill": "deny" }, calls: [["skill", { skill: "alpha" }, "the page's Never: refused", /Never|denied|No such tool|not available|disabled/i]] },
  ], more: (o) => [
    ["the ask rule showed one card", () => [o.cards(11).length === 1, o.cards(11).length + " cards"]],
    ["the page's Ask showed one card in Manual", () => [o.cards(12).length === 1, o.cards(12).length + " cards"]],
    ["ask by the other name showed one card", () => [o.cards(7).length === 1, o.cards(7).length + " cards"]],
    ["typed as /named-x, the skill denied by its folder's name does not run", () => [!main().notes.some((t) => /<command-name>\/named-x<\/command-name>/.test(t)), ""]],
  ] }));
  list.push(S({ id: "skill-plan", what: "these tools in Plan", setup: (c, w) => { c.skill("alpha", D("A"), "ALPHA"); return market(w); }, turns: [{ mode: "plan", answer: "no", calls: [["skill", { skill: "alpha" }, "a plain skill loads", loadedText(/ALPHA/)], ["tool_search", { query: "select:list_skills,search_skills,list_plugins" }, "tool_search works", LOADED], ["list_skills", {}, "list_skills works", /- alpha \[repository\]/], ["search_skills", { keywords: ["alpha"] }, "search_skills works", /- alpha \[repository\]/], ["list_plugins", {}, "list_plugins works", /plugins/], ["search_plugins", { keywords: ["review"] }, "search_plugins works", /- code-review/]] }], more: (o) => [["no card for any of them", () => [!o.cards(0).length, o.cards(0).map((e) => e.what).join()]]] }));
  list.push(S({
    id: "helper", live: true, what: "a helper with these tools, and one with skills preloaded",
    setup: async (c, w) => { await market(w); c.skill("alpha", D("Alpha skill"), "ALPHA-BODY"); c.skill("user-only", D("U") + "\ndisable-model-invocation: true", "PERSON-BODY"); put(c.p(".coder", "agents", "loaded.md"), "---\nname: loaded\ndescription: Has a skill\ntools: Read, Skill\nskills:\n  - alpha\n  - user-only\n---\nYou say what you were given."); },
    turns: [
      { calls: [["agent", { description: "tries the tools", prompt: "Call these tools once each, in order, with exactly these arguments, then report: skill {\"skill\":\"alpha\"}; list_skills {}; search_plugins {\"keywords\":[\"review\"]}; list_plugins {}", subagent_type: "general-purpose", run_in_background: false }]], sub: [["skill", { skill: "alpha" }], ["list_skills", {}], ["search_skills", { keywords: ["alpha"] }], ["search_plugins", { keywords: ["review"] }], ["list_plugins", {}], ["skill", { skill: "user-only" }]] },
      { calls: [["agent", { description: "preloaded", prompt: "Say OK, use no tool.", subagent_type: "loaded", run_in_background: false }]] },
      ...(DRY ? [{ deny: ["Skill(alpha)"], calls: [["agent", { description: "denied preload", prompt: "Say OK, use no tool.", subagent_type: "loaded", run_in_background: false }]] }] : []),
    ],
    more: () => { const g = (n) => String((sub().calls.find((x) => x.name === n) || {}).out || "(not called)"); return [
      ["a helper loads a skill", () => [/ALPHA-BODY/.test(g("skill")), g("skill").slice(0, 160)]],
      ["a helper lists skills and plugins, and searches the catalog", () => [/alpha/.test(g("list_skills")) && /code-review/.test(g("search_plugins")) && !/no such tool|not called/i.test(g("list_plugins")), [g("list_skills"), g("search_plugins"), g("list_plugins")].map((x) => x.slice(0, 90)).join(" || ")]],
      ["preloaded: the skill's text is in the helper's first message, a user-only one's is not", () => { const t = JSON.stringify((sub().byTurn || {})[1] || ""); return [/ALPHA-BODY/.test(t) && !/PERSON-BODY/.test(t), t.slice(-300)]; }],
      ...(DRY ? [["a preloaded skill a deny rule names is not loaded that way either", () => { const t = JSON.stringify((sub().byTurn || {})[2] || ""); return [t.length > 10 && !/ALPHA-BODY/.test(t), t.slice(-300)]; }]] : []),
      ...(DRY ? [["a helper can't run a user-only skill", () => { const x = sub().calls.filter((y) => y.name === "skill")[1]; return [!!x && /can only be run by the owner/.test(x.out), x ? x.out.slice(0, 120) : "none"]; }]] : []),
    ]; },
  }));

  // ── the plugin and skill list, search and suggestion tools ───────────────────────────────────────────────────────────
  const KW9 = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
  const market = async (w, n = 1) => { await w.bucket.put("coder/" + UID + "/marketplaces.json", JSON.stringify([{ name: "test-market", owner: "Test", source: { kind: "url", url: "https://market.test/marketplace.json" }, plugins: [...Array.from({ length: n }, (_, k) => ({ name: "extra" + (n > 1 ? k : ""), description: "An extra linter for the tests", category: "Quality", source: "./extra" })), ...(n > 1 ? [] : [["code-review", "Review the changes"], ["testing", "Write tests"], ["frontend", "Frontend work"], ["database", "Database migrations"]].map(([name, description]) => ({ name, description, category: "Quality", source: "./" + name })))], at: 1 }])); };
  list.push(S({
    id: "plugins-lists", live: true, together: true, what: "search_plugins and list_plugins: the catalog, a marketplace, the account's and this computer's",
    setup: async (c, w) => { await market(w); await w.bucket.put("coder/" + UID + "/plugins.json", JSON.stringify([{ name: "testing", marketplace: "test-market", description: "Write tests", skills: [{ name: "write-tests", description: "d", body: "b" }], at: 1 }])); await installLocal(c, { acme: { "skills/solo/SKILL.md": "---\ndescription: S\n---\nS" } }); },
    turns: [{ mode: "manual", calls: [
      ["search_plugins", { keywords: ["review"] }, "a word: the matching plugin, with what it holds", /- code-review@test-market: [\s\S]*Contains: /],
      ["search_plugins", { keywords: ["linter"] }, "a marketplace's plugin, by plugin@marketplace", /- extra@test-market: An extra linter/],
      ["search_plugins", { keywords: ["tests"] }, "one already there is marked installed", /- testing \(installed\)/],
      ["search_plugins", { keywords: ["zzqq"] }, "nothing matches: said so", /^No plugin matches "zzqq"/],
      ["list_plugins", {}, "the account's plugins and this computer's", (out) => [/testing@synced \(on\)/.test(out) && /acme@test-market \(on\)/.test(out), out]],
      ["list_plugins", { keywords: ["acme"] }, "a filter", (out) => [/acme/.test(out) && !/testing@synced/.test(out), out]],
      ["list_plugins", { keywords: ["zzqq"] }, "a filter that matches nothing", /no plugins on their Coder account that match[\s\S]*None installed on this computer match/],
    ] }],
    more: (o) => [["no card in Manual, a line in the chat for each", () => { const n = o.ev(0, "bash").filter((e) => /_plugins$/.test(e.tool)).length; return [!o.cards(0).length && n >= (DRY ? 7 : 5), n + " lines, " + o.cards(0).length + " cards"]; }]],
  }));
  const kwCases = (tool, must) => [
    [tool, { keywords: KW9 }, tool + ": 9 phrases refused", /to 8 phrases|InputValidationError/],
    [tool, { keywords: ["x".repeat(65)] }, tool + ": a 65-character phrase refused", /1 to 64 characters|InputValidationError/],
    [tool, { keywords: ["x".repeat(64)] }, tool + ": a 64-character phrase accepted", { not: /^error|InputValidation/ }],
    [tool, { keywords: [""] }, tool + ": an empty phrase refused", /1 to 64|InputValidationError/],
    [tool, { keywords: "review" }, tool + ": a text for the list refused", /array|InputValidationError/],
    [tool, { keywords: [5] }, tool + ": a number in the list refused", /array of strings|InputValidationError/],
    [tool, { keywords: [] }, tool + ": an empty list " + (must ? "refused" : "lists all"), must ? /1 to 8|InputValidationError/ : { not: /^error/ }],
    [tool, {}, tool + ": nothing given " + (must ? "refused" : "lists all"), must ? /required|InputValidationError/ : { not: /^error/ }],
    [tool, must ? { query: "review" } : { bogus: 1 }, tool + ": an unknown parameter refused, as Claude Code's own", INVALID],
    [tool, { keywords: ["a", "\u65e5\u672c\u8a9e", "\u00e9 (.*"] }, tool + ": other alphabets and symbols: no error", { not: /^error|TypeError/ }],
  ];
  list.push(S({ id: "keywords-plugins", what: "search_plugins and list_plugins: every limit of keywords", turns: [{ calls: [...kwCases("search_plugins", true), ...kwCases("list_plugins", false)] }] }));
  list.push(S({ id: "keywords-skills", what: "search_skills and list_skills: every limit of keywords", setup: (c) => c.skill("alpha", D("Alpha"), "A"), turns: [{ calls: [...kwCases("search_skills", true), ...kwCases("list_skills", false)] }] }));
  list.push(S({
    id: "skills-lists", live: true, together: true, what: "list_skills and search_skills: what they show and leave out",
    setup: async (c, w) => {
      c.skill("alpha", D("Alpha words"), "A"); c.skill("mine-only", D("Alpha for the person") + "\ndisable-model-invocation: true", "M"); c.skill("turned-off", D("Alpha turned off"), "O"); c.skill("quiet", D("Alpha hidden words"), "Q");
      c.settings({ skillOverrides: { "turned-off": "off", quiet: "name-only" } });
      await P.saveSkill(w.bucket, UID, { name: "explain-code", description: "Explain (alpha)", instructions: "E" });
    },
    turns: [...(DRY ? [] : [{ mode: "manual", calls: [T("select:list_skills,search_skills")] }]), { mode: "manual", calls: [
      ["list_skills", { keywords: ["alpha"] }, "list: the usable ones, name-only with no words", (out) => [/- alpha \[repository\]: Alpha words/.test(out) && /- explain-code \[saved\]/.test(out) && /- quiet \[repository\](\n|$)/.test(out), out]],
      ["list_skills", {}, "list: not the user-only one, not the one turned off", { not: /mine-only|turned-off/ }],
      ["search_skills", { keywords: ["alpha"] }, "search: only skills Coder can load are under \"you can load now\"", { not: /mine-only|turned-off/ }],
      ["search_skills", { keywords: ["commit"] }, "search: ours is one that can be loaded now, not one to add", (out) => [/Skills you can load now:[\s\S]*- commit-messages /.test(out) && !/can add/.test(out), out]],
      ["list_skills", { keywords: ["diagram"] }, "list: a bundled skill is not called the repository's", { not: /page-diagramming \[repository\]/ }],
      ["search_skills", { keywords: ["explain"] }, "search: one already added is not offered again", (out) => [/explain-code/.test(out) && !/can add[\s\S]*explain-code/.test(out), out]],
      ["search_skills", { keywords: ["zzqq"] }, "search: nothing matches", /^No skill you can load matches "zzqq"/],
    ] }],
  }));
  const plug = (n) => ["suggest_plugin_install", { plugins: n }];
  list.push(S({
    id: "suggest-plugins", live: true, together: true, what: "suggest_plugin_install: the card, its limits",
    setup: (c, w) => market(w),
    turns: [{ calls: [
      ["suggest_plugin_install", { plugins: ["code-review@test-market", "testing@test-market"], reason: "They fit the task." }, "two plugins: a card, and Coder goes on", /^ok: the owner now sees a card suggesting code-review@test-market, testing@test-market/],
      [...plug(["extra@test-market"]), "a marketplace's plugin", /^ok: [\s\S]*extra@test-market/],
      [...plug(["code-review@test-market", "nope"]), "one unknown: named as left out", /Not in the catalog, left out: nope/],
      [...plug(["nope"]), "all unknown: refused", /^error: no plugin in the catalog/],
      ...(DRY ? [[...plug([]), "an empty list: refused", /^error/]] : []),
      ...(DRY ? [["suggest_plugin_install", {}, "nothing given: refused", /^error/]] : []),
      ...(DRY ? [[...plug(["code-review@test-market", "testing@test-market", "frontend@test-market", "database@test-market"]), "four plugins (3 at most): refused, or the one left out named", (out) => [/^error/.test(out) || /database/.test(out), out]]] : []),
      ...(DRY ? [[...plug("testing"), "a text for the list: refused as mistyped", INVALID]] : []),
      ...(DRY ? [["suggest_plugin_install", { plugins: ["testing@test-market"], reason: "r".repeat(1000) }, "a 1,000-character reason: a card", /^ok/]] : []),
      ["suggest_plugin_install", { plugins: ["testing@test-market"], bogus: 1 }, "an unknown parameter refused", INVALID],
      [...plug(["testing@test-market", "testing@test-market"]), "the same one twice: a card", /^ok/],
    ] }],
    more: (o, c, w) => [
      ["nothing was installed by a suggestion", async () => { const p = await P.readPlugins(w.bucket, UID); return [!p.length, p.length + " installed"]; }],
      ["the card carries each plugin's name, description and contents, and the reason", () => { const e = o.ev(0, "plugins_suggest")[0]; return [!!e && e.reason === "They fit the task." && e.plugins.length === 2 && e.plugins.every((p) => p.description && p.contents), JSON.stringify(e || {}).slice(0, 200)]; }],
      ...(DRY ? [["the same plugin twice gives one row on the card", () => { const e = o.ev(0, "plugins_suggest").pop(); return [e.plugins.length === 1, e.plugins.length + " rows"]; }]] : []),
    ],
  }));
  list.push(S({ id: "suggest-modes", setup: (c, w) => market(w), what: "the suggestion tools in Manual and Plan: a suggestion needs no permission", turns: [
    { mode: "manual", calls: [[...plug(["testing@test-market"]), "suggest_plugin_install works", /^ok/], ["suggest_skills", { skills: ["commit-messages"] }, "suggest_skills works", /^ok/], ["suggest_connectors", { query: "linear" }, "suggest_connectors works", /^ok/]] },
    { mode: "manual", calls: [["propose_skills", { skills: [{ name: "one", description: "d", instructions: "i" }] }, "propose_skills works", /^ok/]] },
    { mode: "plan", calls: [[...plug(["testing@test-market"]), "suggest_plugin_install in Plan too", /^ok/], ["suggest_skills", { skills: ["commit-messages"] }, "suggest_skills in Plan too", /^ok/], ["propose_skills", { skills: [{ name: "one", description: "d", instructions: "i" }] }, "propose_skills in Plan too", /^ok/]] },
    // (What the person set themselves still counts. PS26, 2026-12-22.)
    { mode: "manual", page: { "install-plugin": "ask", "save-skill": "ask" }, calls: [[...plug(["testing@test-market"]), "Ask set by the person, answered Yes: runs", /^ok/], ["propose_skills", { skills: [{ name: "one", description: "d", instructions: "i" }] }, "the same for propose_skills", /^ok/]] },
    { mode: "manual", page: { "install-plugin": "deny", "save-skill": "deny" }, calls: [[...plug(["testing@test-market"]), "Never: suggest_plugin_install is refused", { not: /^ok/ }], ["propose_skills", { skills: [{ name: "one", description: "d", instructions: "i" }] }, "Never: propose_skills is refused", { not: /^ok/ }]] },
  ], more: (o, c, w) => [
    ["Manual: no permission card before the suggestion cards (Claude Code: \"Claude can make these suggestions without you asking\")", () => [!o.cards(0).length, o.cards(0).map((e) => e.tool + ": " + (e.what || "")).join(" | ")]],
    ["Manual: no permission card before the proposed skills' card", () => [!o.cards(1).length, o.cards(1).map((e) => e.tool + ": " + (e.what || "")).join(" | ")]],
    ["Ask set by the person: a permission card for each", () => [o.cards(3).length === 2, o.cards(3).length + " cards"]],
    ["Never: no card of any kind", () => [!o.cards(4).length && !o.ev(4, "plugins_suggest").length && !o.ev(4, "skills_propose").length, o.cards(4).length + " cards"]],
    ["nothing was installed or saved by any of them", async () => { const p = await P.readPlugins(w.bucket, UID), k = await P.readSavedSkills(w.bucket, UID); return [!p.length && !k.length, p.length + " plugins, " + k.length + " skills"]; }],
    ["Plan: no permission card", () => [!o.cards(2).length, o.cards(2).map((e) => e.tool + ": " + (e.what || "")).join(" | ")]],
  ] }));
  const sug = (n) => ["suggest_skills", { skills: n }];
  list.push(S({
    id: "suggest-skills", live: true, together: true, what: "suggest_skills and propose_skills: the cards, their limits",
    turns: [{ calls: [
      ["suggest_skills", { skills: ["commit-messages", "security-check"], reason: "Useful here." }, "two skills: a card", /^ok: the owner now sees a card suggesting the skills commit-messages, security-check/],
      [...sug(["commit-messages", "nope"]), "one unknown: named as left out (as for plugins)", /nope/],
      [...sug(["nope"]), "all unknown: refused", /^error/],
      [...sug([]), "an empty list: refused", /^error/],
      [...sug(["commit-messages", "explain-code", "refactor-safely", "security-check", "nope"]), "five (4 at most): refused, or the one left out named", (out) => [/^error/.test(out) || /nope/.test(out), out]],
      ["suggest_skills", { skills: ["commit-messages"], bogus: 1 }, "an unknown parameter refused", INVALID],
      ["propose_skills", { skills: [{ name: "release-notes", description: "When releasing", instructions: "List the merged work." }] }, "propose one: a card", /^ok: the owner now sees a card proposing release-notes/],
      ["propose_skills", { skills: [{ name: "bad name!", description: "x", instructions: "y" }] }, "a bad name: refused, the name said", /^error[\s\S]*bad name!/],
      ["propose_skills", { skills: [{ name: "n".repeat(65), description: "x", instructions: "y" }] }, "a 65-character name: refused", /^error/],
      ["propose_skills", { skills: [{ name: "no-text", description: "x", instructions: "  " }] }, "blank instructions: refused", /^error/],
      ["propose_skills", { skills: [{ name: "no-desc", instructions: "y" }] }, "no description (it is required): refused", /error|InputValidationError/i],
      ["propose_skills", { skills: Array.from({ length: 5 }, (_, k) => ({ name: "p" + k, description: "d", instructions: "i" })) }, "five (4 at most): refused, or the one left out named", (out) => [/^error|InputValidation/.test(out) || /p4/.test(out), out]],
      ...(DRY ? [["propose_skills", { skills: [{ name: "long-one", description: "d", instructions: "i".repeat(25000) }] }, "25,000 characters of instructions: refused, or told they were cut", (out) => [/^error|InputValidation/.test(out) || /cut|20,?000/.test(out), out]]] : []),
      ["propose_skills", {}, "nothing given: refused", /^error|InputValidation/],
      ["propose_skills", { skills: "x" }, "a text for the list: refused", /^error|InputValidation/],
      ["propose_skills", { skills: [{ name: "same", description: "d1", instructions: "1" }, { name: "same", description: "d2", instructions: "2" }] }, "two of one name: refused or said", (out) => [/^error|InputValidation|twice|same name/.test(out), out]],
    ] }],
    more: (o) => [
      ["the card carries the skill's whole text for review", () => { const e = o.ev(0, "skills_propose")[0]; return [!!e && e.skills[0].body === "List the merged work." && e.skills[0].description === "When releasing", JSON.stringify(e || {}).slice(0, 160)]; }],
      ["the suggestion's card has its reason", () => { const e = o.ev(0, "skills_suggest")[0]; return [!!e && e.reason === "Useful here." && e.skills.length === 2, ""]; }],
    ],
  }));
  list.push(S({
    id: "suggest-connectors", live: true, together: true, what: "suggest_connectors: with a word, none, very long, mistyped",
    setup: (c) => connector(c, "tracker", CONN.slice(0, 1)),
    turns: [{ calls: [
      ["suggest_connectors", { query: "linear" }, "with a word: a card, and which are on", /^ok: the owner now sees the Suggested connectors card[\s\S]*Connectors on in this chat: tracker/],
      ["suggest_connectors", {}, "with nothing: a card", /^ok/],
      ...(DRY ? [["suggest_connectors", { query: "q".repeat(5000) }, "5,000 characters: a card", /^ok/]] : []),
      ["suggest_connectors", { query: 5 }, "a number: refused as mistyped", INVALID],
      ["suggest_connectors", { query: "x", bogus: 1 }, "an unknown parameter refused", INVALID],
    ] }],
    more: (o) => [["the card's event carries the word, 100 characters at most", () => { const e = o.ev(0, "connectors_suggest"); return [!!e[0] && e[0].query === "linear" && e.every((x) => x.query.length <= 100), e.map((x) => x.query.slice(0, 20)).join(" / ")]; }]],
  }));
  const RULED = { search_plugins: ["SearchPlugins", { keywords: ["review"] }], suggest_plugin_install: ["SuggestPluginInstall", { plugins: ["testing@test-market"] }], list_plugins: ["ListPlugins", {}], list_skills: ["ListSkills", {}], search_skills: ["SearchSkills", { keywords: ["a"] }], suggest_skills: ["SuggestSkills", { skills: ["commit-messages"] }], propose_skills: ["propose_skills", { skills: [{ name: "a", description: "a", instructions: "a" }] }], suggest_connectors: ["SuggestConnectors", { query: "x" }] };
  const GONE = /^(error: |Error: )?(Permission to use|No such tool)|^error: [^\n]*(denied|not available)/i, DID = /^ok|^Plugins matching|^Skills you can|^The owner has no|^No skill|^On the owner|^There are no/;
  list.push(S({ id: "rules-deny", what: "typed deny rules on each of these tools, under Claude Code's names and Coder's", turns: [
    { deny: Object.values(RULED).map((x) => x[0]), calls: Object.entries(RULED).map(([n, [cc, a]]) => [n, a, "deny " + cc + ": " + n + " is refused", GONE]) },
    { deny: Object.keys(RULED), calls: Object.entries(RULED).map(([n, [, a]]) => [n, a, "deny " + n + " (Coder's own name): refused", GONE]) },
  ], more: () => [["the denied tools are not offered", () => { const t = main().reqs[0].tools; return [!t.includes("search_plugins") && !t.includes("suggest_skills"), ""]; }]] }));
  list.push(S({ id: "rules-ask", what: "typed ask rules on these tools", turns: Object.entries(RULED).map(([n, [cc, a]]) => ({ ask: [cc], answer: "no", calls: [[n, a, "ask " + cc + ", answered No: " + n + " does nothing", { not: DID }]] })), more: (o) => [["each asked once", () => { const k = Object.keys(RULED).map((n, i) => n + " " + o.cards(i).length); return [k.every((x) => / 1$/.test(x)), k.join(", ")]; }]] }));
  const pageRows = { listskills: "list_skills", searchskills: "search_skills", suggestskills: "suggest_skills", listplugins: "list_plugins", searchplugins: "search_plugins", suggestconnectors: "suggest_connectors" };
  const all = (v) => Object.fromEntries(Object.keys(pageRows).flatMap((k) => (v === "deny" ? [[k, v], ["auto:" + k, v]] : [[k, v]])));
  list.push(S({ id: "page-choices", what: "the Permissions page's rows for these tools: Ask, Never, Always allow", turns: [
    { mode: "manual", page: all("ask"), calls: Object.values(pageRows).map((n) => [n, RULED[n][1], "Ask, answered Yes: " + n + " runs", { not: GONE }]) },
    { mode: "manual", page: all("deny"), calls: Object.values(pageRows).map((n) => [n, RULED[n][1], "Never: " + n + " is refused", GONE]) },
    { mode: "auto", page: all("deny"), calls: Object.values(pageRows).map((n) => [n, RULED[n][1], "Never in Auto: " + n + " is refused", GONE]) },
    { mode: "manual", page: all("allow"), calls: Object.values(pageRows).map((n) => [n, RULED[n][1], "Always allow: " + n + " runs", { not: GONE }]) },
  ], more: (o) => [["Ask: a card for each", () => [o.cards(0).length === 6, o.cards(0).length + " cards"]], ["Always allow: no card", () => [!o.cards(3).length, o.cards(3).length + " cards"]]] }));
  list.push(S({ id: "server-down", what: "Coder's server can't be reached", setup: (c) => c.skill("alpha", D("Alpha"), "ALPHA"), turns: [{ before: (c, w) => { w.down = true; }, calls: [
    ["search_plugins", { keywords: ["a"] }, "search_plugins says so", /^error: Coder's server could not be reached/],
    ["list_plugins", {}, "list_plugins still lists this computer's", /could not be listed[\s\S]*installed on this computer/i],
    [...plug(["testing@test-market"]), "suggest_plugin_install says so", /^error: Coder's server could not be reached/],
    [...sug(["commit-messages"]), "suggest_skills says so", /^error: Coder's server could not be reached/],
    ["list_skills", {}, "list_skills still works", /- alpha/],
    ["search_skills", { keywords: ["alpha"] }, "search_skills finds the ones here, and says the ones to add could not be checked", (out) => [/- alpha/.test(out) && /could not/.test(out), out]],
    ["skill", { skill: "alpha" }, "a skill still loads", loadedText(/ALPHA/)],
  ] }] }));
  list.push(S({ id: "catalog-big", what: "260 marketplace plugins: a search gives ten at most; the last can still be suggested", setup: (c, w) => market(w, 260), turns: [{ calls: [
    ["search_plugins", { keywords: ["linter"] }, "ten at most", (out) => [(out.match(/^- extra/gm) || []).length === 10, (out.match(/^- extra/gm) || []).length + " rows"]],
    ["search_plugins", { keywords: ["extra259"] }, "the last one is found", /extra259@test-market/],
    [...plug(["extra259@test-market"]), "and can be suggested", /^ok/],
  ] }] }));
  list.push(S({ id: "plugin-broken", what: "a plugin whose folder is gone, and one turned off", setup: async (c) => {
    await installLocal(c, { acme: { "skills/solo/SKILL.md": "---\ndescription: S\n---\nSOLO" }, offy: { "skills/solo/SKILL.md": "---\ndescription: S\n---\nOFFY" } });
    const fs = await import("node:fs"), f = join(c.home, ".coder", "plugins", "installed_plugins.json"), j = JSON.parse(fs.readFileSync(f, "utf8"));
    const e = [].concat(j.plugins["acme@test-market"])[0]; fs.renameSync(e.installPath, e.installPath + "-moved");
    const sf = join(c.home, ".coder", "settings.json"), s = JSON.parse(fs.readFileSync(sf, "utf8")); s.enabledPlugins["offy@test-market"] = false; fs.writeFileSync(sf, JSON.stringify(s));
  }, turns: [{ calls: [
    ["skill", { skill: "acme:solo" }, "a skill of a plugin that failed to load: said so, not \"unknown\"", /belongs to the plugin acme, which could not be loaded/],
    ["skill", { skill: "offy:solo" }, "a skill of a plugin turned off", /^Unknown skill: offy:solo/],
    ["list_plugins", {}, "the one turned off is marked off", /offy@test-market \(off\)/],
  ] }] }));
  return list;
}
