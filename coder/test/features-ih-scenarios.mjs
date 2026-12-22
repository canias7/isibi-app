// THE PERSON'S OWN INSTRUCTIONS AND HELPERS AS THEY USE THEM (2026-12-22; docs/features/instructions-helpers.md): scenarios for
// helpers-ai-live.mjs with its scripted model only (ids "ih-..." or "ih-all"), so the real runner on Linux, a real Mac and a real
// Windows computer reads real files. Each check reads what the model was given, what its tools returned, or the disk.
import { existsSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const IH = ({ put, tag, find, outOf, has, lacks, conv, notesOf, WIN }) => {
  const utf16 = (s) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, "utf16le")]);
  const bin = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 0, 0, 7]);
  const link = (to, at, kind = "file") => { try { symlinkSync(to, at, kind); return true; } catch { return false; } }; // (Windows may not allow a file link.)
  const given = () => notesOf("main") + "\n" + conv("main").system; // everything the chat's model was told
  const saw = (t) => () => [given().includes(t), given().includes(t) ? "" : "not in what the model was given"];
  const never = (t) => () => [!given().includes(t), given().includes(t) ? "it was given" : ""];
  const once = (t) => () => { const n = given().split(t).length - 1; return [n === 1, n + " times"]; };
  const order = (...l) => () => { const at = l.map((t) => given().indexOf(t)); return [at.every((x, i) => x >= 0 && (!i || x > at[i - 1])), at.join(" < ")]; };
  const noted = (o, re) => () => { const l = o.events.filter((e) => e && e.type === "note").map((e) => String(e.text)); return [l.some((t) => re.test(t)), l.join(" | ").slice(0, 300)]; };
  const helper = (name, fm, body) => "---\nname: " + name + "\n" + fm + "\n---\n" + body + "\n";
  return [
    {
      id: "ih-files", what: "instruction files: the home's, those above the folder, the folder's, its rules, in every encoding; imports; links; what is not text; the order",
      setup: (c) => {
        put(join(c.home, ".coder", "CODER.md"), utf16("HOME-UTF16 é\r\n@notes.md\r\n@~/deep.md\r\n"));
        put(join(c.home, ".coder", "notes.md"), "HOME-NOTES\n@more/next.md\n"); put(join(c.home, ".coder", "more", "next.md"), "HOME-NEXT\n"); put(join(c.home, "deep.md"), "HOME-DEEP\n");
        put(join(c.home, ".coder", "rules", "my rule.md"), "RULE-SPACE\n"); put(join(c.home, ".coder", "rules", "règles.md"), "RULE-ACCENT\n");
        put(join(c.top, "CODER.md"), "ABOVE-FOLDER\n@above-import.md\n"); put(join(c.top, "above-import.md"), "ABOVE-IMPORT\n"); put(join(c.top, "AGENTS.md"), "ABOVE-AGENTS\n");
        put(join(c.top, ".coder", "rules", "up.md"), "---\npaths: proj/src/**\n---\nABOVE-PATH-RULE\n"); put(join(c.top, ".coder", "rules", "all.md"), "ABOVE-RULE\n");
        put(join(c.top, "secret.md"), "OUTSIDE-SECRET\n");
        put(c.p("CODER.md"), "\ufeffPROJECT-MAIN\r\n@docs/a.md\r\n@docs/with\\ space.md\r\n@../secret.md\r\n@missing.md\r\n`@docs/literal.md`\r\n<!-- HIDDEN-WORDS -->\r\n<!-- NEVER-CLOSED\r\nAFTER-NEVER-CLOSED\r\n");
        put(c.p("docs", "a.md"), "IMPORT-A\n@b.md\n"); put(c.p("docs", "b.md"), "IMPORT-B\n@a.md\n"); put(c.p("docs", "with space.md"), "IMPORT-SPACE\n"); put(c.p("docs", "literal.md"), "IMPORT-LITERAL\n");
        put(c.p(".coder", "CODER.md"), "PROJECT-DOT\n"); put(c.p("CODER.local.md"), "PROJECT-LOCAL\n"); put(c.p("AGENTS.md"), "PROJECT-AGENTS\n");
        put(c.p(".coder", "rules", "a-list.md"), "\ufeff---\npaths: [\n  \"src/**\", # the code\n  \"lib/**\"\n]\n---\nPATH-RULE-LIST\n");
        put(c.p(".coder", "rules", "b-long.md"), "RULE-LONG\n" + "x".repeat(45_000) + "\nRULE-LONG-END\n");
        put(c.p(".coder", "rules", "c-picture.md"), bin); put(c.p(".coder", "rules", "d-utf16.md"), utf16("RULE-UTF16\r\n")); put(c.p(".coder", "rules", "e-empty.md"), "");
        put(c.p("undefined", "junk.md"), "NOT-A-RULE\n");
        put(c.p("shared", "team.md"), "LINKED-RULE\n"); c.linked = link(c.p("shared", "team.md"), c.p(".coder", "rules", "f-link.md"));
        put(c.p("shared-rules", "g.md"), "LINKED-FOLDER-RULE\n"); c.linkedDir = link(c.p("shared-rules"), c.p(".coder", "rules", "g-folder"), "junction");
        put(c.p("src", "x.ts"), "export const x = 1;\n"); put(c.p("src", "CODER.md"), "SUBFOLDER-OWN\n");
      },
      steps: (c) => [["read", { file_path: c.p("src", "x.ts") }]],
      checks: (o, c) => {
        const rd = find("main", "read");
        return [
          ["the home's CODER.md saved as UTF-16", saw("HOME-UTF16 é")],
          ["its import is found beside it, and that one's own import too", order("HOME-NOTES", "HOME-NEXT")],
          ["its @~/ import", saw("HOME-DEEP")],
          ["a personal rule with a space in its name, and one with an accent", () => [given().includes("RULE-SPACE") && given().includes("RULE-ACCENT"), ""]],
          ["the folder above's CODER.md, its import and its rule", () => [["ABOVE-FOLDER", "ABOVE-IMPORT", "ABOVE-RULE"].every((t) => given().includes(t)), ""]],
          ["the order: home, above, the project's, its .coder one, its local one", order("HOME-UTF16", "ABOVE-FOLDER", "PROJECT-MAIN", "PROJECT-DOT", "PROJECT-LOCAL")],
          ["no AGENTS.md while there is a CODER.md", () => [!/(ABOVE|PROJECT)-AGENTS/.test(given()), ""]],
          ["imports that name each other load once", () => [once("IMPORT-A")()[0] && once("IMPORT-B")()[0], ""]],
          ["an import with a space in its name", saw("IMPORT-SPACE")],
          ["one in code marks stays words", never("IMPORT-LITERAL")],
          ["one that is not there stays words", saw("@missing.md")],
          ["a comment is left out; one never closed hides nothing", () => [!given().includes("HIDDEN-WORDS") && given().includes("AFTER-NEVER-CLOSED"), ""]],
          ["a file outside the folder is not imported until the folder is trusted, and the chat says so", () => [!given().includes("OUTSIDE-SECRET") && noted(o, /^Not imported: .*secret\.md.*Trust this folder/)()[0], noted(o, /./)()[1]]],
          ["a rule of 45,000 characters loads whole", saw("RULE-LONG-END")],
          ["a UTF-16 rule", saw("RULE-UTF16")],
          ["a picture named .md is left out, and the chat says so", noted(o, /^Not loaded: .*c-picture\.md is not a text file\./)],
          ["a folder named undefined is no rules folder", never("NOT-A-RULE")],
          ["a rule that is a link inside the project", () => (c.linked ? saw("LINKED-RULE")() : [true, "this computer makes no file links"])],
          ["a linked rules folder", () => (c.linkedDir ? saw("LINKED-FOLDER-RULE")() : [true, "no folder links here"])],
          ["a rule with paths written over several lines waits for its files", () => [!given().split("THE REPO'S INSTRUCTIONS FOR THIS FILE")[0].includes("PATH-RULE-LIST"), ""]],
          ["and comes with a matching file's read, with the folder's own and the one above's", () => [["PATH-RULE-LIST", "SUBFOLDER-OWN", "ABOVE-PATH-RULE"].every((t) => outOf(rd).includes(t)), outOf(rd).slice(0, 300)]],
        ];
      },
    },
    {
      id: "ih-trusted", trust: true, what: "a trusted folder: its imports from outside load; a Read deny rule still holds one back; a rule linked from outside",
      deny: ["Read(//**/kept-back.md)"],
      setup: (c) => {
        put(join(c.top, "shared.md"), "OUTSIDE-SHARED\n@next.md\n"); put(join(c.top, "next.md"), "OUTSIDE-NEXT\n"); put(join(c.top, "kept-back.md"), "OUTSIDE-DENIED\n"); put(join(c.home, "mine.md"), "OUTSIDE-HOME\n");
        put(c.p("CODER.md"), "MAIN\n@../shared.md\n@~/mine.md\n@../kept-back.md\n@" + join(c.top, "next.md") + "\n"); put(join(c.top, "team.md"), "OUTSIDE-LINKED\n");
        put(c.p(".coder", "rules", "x.md"), "X\n"); c.linked = link(join(c.top, "team.md"), c.p(".coder", "rules", "team.md"));
      },
      steps: () => [],
      checks: (o, c) => [
        ["a file above, its own import, and one in the home", () => [["OUTSIDE-SHARED", "OUTSIDE-NEXT", "OUTSIDE-HOME"].every((t) => given().includes(t)), ""]],
        ["each once", once("OUTSIDE-NEXT")],
        ["one a Read deny rule covers is held back and named", () => [!given().includes("OUTSIDE-DENIED") && noted(o, /Read deny rule covers it[\s\S]*kept-back\.md/)()[0], noted(o, /./)()[1]]],
        ["a rule linked from outside", () => (c.linked ? saw("OUTSIDE-LINKED")() : [true, "this computer makes no file links"])],
      ],
    },
    {
      id: "ih-agents-md", what: "AGENTS.md loads when no CODER.md is in the folder or above it, the ones above first",
      setup: (c) => { put(join(c.top, "AGENTS.md"), "AGENTS-ABOVE\n"); put(c.p("AGENTS.md"), "AGENTS-HERE\n"); },
      steps: () => [], checks: (o) => [["both, the one above first", order("AGENTS-ABOVE", "AGENTS-HERE")], ["and the chat says so", noted(o, /^no CODER\.md found; AGENTS\.md loaded: .*AGENTS\.md, AGENTS\.md/)]],
    },
    {
      id: "ih-changed", what: "files changed in the middle of a chat, then the conversation compacted: what is read again",
      setup: (c) => { put(c.p("CODER.md"), "VERSION-ONE\n@docs/a.md\n"); put(c.p("docs", "a.md"), "IMPORT-ONE\n"); put(c.p(".coder", "CODER.md"), "DOT-ONE\n"); put(c.p(".coder", "rules", "r.md"), "RULE-ONE\n"); },
      steps: () => [],
      more: [(c) => { put(c.p("CODER.md"), "VERSION-TWO\n@docs/a.md\n"); put(c.p("docs", "a.md"), "IMPORT-TWO\n"); put(c.p(".coder", "CODER.md"), "DOT-TWO\n"); put(c.p(".coder", "rules", "r.md"), "RULE-TWO\n"); }, { text: "/compact", compact: {} }, "And now?"],
      checks: () => {
        const last = conv("main").last || "";
        return [["after the summary, all four as they are now", () => [["VERSION-TWO", "IMPORT-TWO", "DOT-TWO", "RULE-TWO"].every((t) => last.includes(t)), last.slice(-600)]], ["and none as they were", () => [!/(VERSION|IMPORT|DOT|RULE)-ONE/.test(last), ""]]];
      },
    },
    {
      id: "ih-helpers", what: "the person's own helpers: where they are read from, which wins a name, encodings, links, a long one, broken ones, and that the model is told of them",
      setup: (c) => {
        const home = (...x) => join(c.home, ".coder", "agents", ...x), here = (...x) => c.p(".coder", "agents", ...x);
        put(home("mine.md"), utf16(helper("mine", "description: Mine for everything", "BODY-MINE"))); put(home("both.md"), helper("both", "description: Both at home", "BODY-BOTH-HOME"));
        put(here("both.md"), helper("both", "description: Both here", "BODY-BOTH-HERE")); put(here("team", "nested.md"), helper("nested", "description: In a sub folder\ncolor: Blue", "BODY-NESTED"));
        put(here("Explore.md"), helper("Explore", "description: My own Explore\ntools: Read", "BODY-MY-EXPLORE")); put(here("long.md"), helper("long", "description: A long one", "BODY-LONG\n" + "y ".repeat(30_000) + "\nBODY-LONG-END"));
        put(here("no-desc.md"), "---\nname: nodesc\n---\nx\n"); put(here("bad.md"), "---\nname: [bad\n---\nx\n"); put(here("pic.md"), bin); put(here("README.md"), "Notes on the helpers.\n"); put(here("empty.md"), "");
        for (let i = 0; i < 120; i++) put(here("many", "h" + String(i).padStart(3, "0") + ".md"), helper("many-" + i, "description: One of many", "BODY-MANY-" + i));
        put(c.p("shared", "linked.md"), helper("linked", "description: Linked", "BODY-LINKED")); c.linked = link(c.p("shared", "linked.md"), here("linked.md"));
        put(here("审查.md"), "\ufeff" + helper("审查", "description: Another alphabet\nmemory: project", "BODY-HAN").replace(/\n/g, "\r\n"));
      },
      steps: (c) => ["mine", "both", "nested", "Explore", "long", "many-119", "审查", ...(c.linked ? ["linked"] : []), "nodesc", "bad"].map((n, i) => ["agent", { description: "run " + n, subagent_type: n, prompt: tag("h" + i, "Report."), run_in_background: false }]),
      after: async (o) => { o.view = ((await o.r.call("GET", "/state?helpers=1&project=" + o.project)) || {}).body || {}; },
      checks: (o, c) => {
        const names = ["mine", "both", "nested", "Explore", "long", "many-119", "审查", ...(c.linked ? ["linked"] : []), "nodesc", "bad"], sys = (n) => conv("h" + names.indexOf(n)).system || "";
        const row = (n) => (o.view.list || []).find((x) => x.name === n) || {}, why = (f) => ((o.view.skipped || []).find((x) => x.file.endsWith(f)) || {}).why || "";
        return [
          ["the person's own, saved as UTF-16", () => [sys("mine").includes("BODY-MINE"), sys("mine").slice(0, 100)]],
          ["the project's wins a name both have", () => [sys("both").includes("BODY-BOTH-HERE"), ""]],
          ["one in a sub folder", () => [sys("nested").includes("BODY-NESTED"), ""]],
          ["one named like a built-in replaces it, with its own tools", () => { const t = (conv("h3").tools || []).filter((n) => n !== "subagent_handback").join(","); return [sys("Explore").includes("BODY-MY-EXPLORE") && t === "read", t]; }],
          ["60,000 characters of instructions, whole", () => [sys("long").includes("BODY-LONG-END"), ""]],
          ["the 120th of a folder of 120", () => [sys("many-119").includes("BODY-MANY-119"), ""]],
          ["a name in another alphabet, with Windows line endings, and its own memory folder", () => [sys("审查").includes("BODY-HAN") && /agent-memory[\\/]审查/.test(sys("审查")), sys("审查").slice(-300)]],
          ["a linked file", () => (c.linked ? [sys("linked").includes("BODY-LINKED"), ""] : [true, "this computer makes no file links"])],
          ["one with no description is refused", () => has(find("main", "agent", { subagent_type: "nodesc" }), /Agent type 'nodesc' not found/)],
          ["the model is told each one's name and description", () => [/THE OWNER'S OWN HELPER TYPES[\s\S]*- nested: In a sub folder/.test(given()) && given().includes("- mine: Mine for everything"), ""]],
          ["/agents: whose each one is", () => [row("mine").from === "user" && row("both").from === "repo" && row("Explore").from === "repo" && row("nested").color === "blue", JSON.stringify([row("mine"), row("both"), row("Explore")]).slice(0, 300)]],
          ["/agents: every file not used says why", () => [/no description/.test(why("no-desc.md")) && /YAML/.test(why("bad.md")) && /not a text file/.test(why("pic.md")) && /does not start with ---/.test(why("README.md")) && /both is the one|is the one used/.test(why("both.md")), JSON.stringify(o.view.skipped).slice(0, 500)]],
        ];
      },
    },
    {
      id: "ih-fields", mode: "default", answer: "yes", what: "a helper's fields: valid, empty, unknown and impossible values, and what it inherits",
      setup: (c) => {
        const here = (n, fm, body = "BODY-" + n) => put(c.p(".coder", "agents", n + ".md"), helper(n, "description: d\n" + fm, body));
        here("t-none", "tools: []"); here("t-star", "tools: \"*\""); here("t-bad", "tools: Nope, AlsoNope"); here("t-gone", "tools: Read, Grep\ndisallowedTools: Read, Grep"); here("t-some", "tools:\n  - Read\n  - Nope\n  - Bash(git *)");
        here("t-less", "disallowedTools: Write, Edit, Bash(rm *)"); here("odd", "model: some-model\neffort: huge\npermissionMode: yolo\nmaxTurns: -4\nmemory: cloud\nisolation: vm\nbackground: maybe\ncolor: beige\nwhat: ever");
        here("turns", "maxTurns: 2"); here("noask", "permissionMode: dontAsk"); here("bypass", "permissionMode: bypassPermissions"); here("edits", "permissionMode: auto"); put(join(c.home, ".coder", "agents", "myedits.md"), helper("myedits", "description: d\npermissionMode: auto", "BODY-myedits")); here("nomd", "omitClaudeMd: true\ninitialPrompt: x");
        put(c.p("CODER.md"), "PROJECT-WORDS\n"); put(c.p("a.txt"), "A\n");
      },
      steps: (c) => [
        ...["t-none", "t-star", "t-bad", "t-gone", "t-some", "t-less", "odd", "nomd"].map((n) => ["agent", { description: "run " + n, subagent_type: n, prompt: tag(n, "Report."), run_in_background: false }]),
        ["agent", { description: "run turns", subagent_type: "turns", prompt: tag("turns", "Read.", [["read", { file_path: c.p("a.txt") }], ["glob", { pattern: "*" }], ["glob", { pattern: "**" }], ["glob", { pattern: "a*" }]]), run_in_background: false }],
        ["agent", { description: "run noask", subagent_type: "noask", prompt: tag("noask", "Write.", [["write", { file_path: c.p("noask.txt"), content: "x\n" }]]), run_in_background: false }],
        ["agent", { description: "run bypass", subagent_type: "bypass", prompt: tag("bypass", "Write.", [["write", { file_path: c.p("bypass.txt"), content: "x\n" }]]), run_in_background: false }],
        ...["edits", "myedits"].map((n) => ["agent", { description: "run " + n, subagent_type: n, prompt: tag(n, "Write.", [["write", { file_path: c.p(n + ".txt"), content: "x\n" }]]), run_in_background: false }]),
      ],
      checks: (o, c) => {
        const ag = (n) => find("main", "agent", { subagent_type: n }), tools = (n) => (conv(n).tools || []).join(",");
        return [
          ["tools: [] is no tools: refused", () => has(ag("t-none"), /zero tools: its tools list is empty/)],
          ["tools: \"*\" is every tool", () => [/write/.test(tools("t-star")) && /bash/.test(tools("t-star")), tools("t-star").slice(0, 200)]],
          ["only names Coder doesn't have: refused, naming them", () => has(ag("t-bad"), /zero tools: no entry of its tools list \(Nope, AlsoNope\)/)],
          ["everything taken away by disallowedTools: refused", () => has(ag("t-gone"), /zero tools: its disallowedTools \(Read, Grep\)/)],
          ["an unknown name among good ones is passed by", () => [tools("t-some").split(",").filter((n) => n !== "subagent_handback").sort().join() === "bash,read", tools("t-some")]],
          ["disallowedTools: the rest stays; Bash(rm *) takes Bash away", () => [!/\b(write|edit|bash)\b/.test(tools("t-less").replace(/notebook_edit/g, "")) && /(^|,)read,/.test(tools("t-less")), tools("t-less").slice(0, 200)]],
          ["values Coder doesn't know are passed by, and it runs on the chat's model", () => [/BODY-odd/.test(conv("odd").system) && conv("odd").model === conv("main").model, conv("odd").model + " / " + conv("main").model]],
          ["omitClaudeMd: without the project's words; another has them", () => [!notesOf("nomd").includes("PROJECT-WORDS") && !conv("nomd").system.includes("PROJECT-WORDS") && (notesOf("odd") + conv("odd").system).includes("PROJECT-WORDS"), ""]],
          ["maxTurns: 2 stops it there and says so", () => [conv("turns").reqs <= 3 && /limit|stopped|partial/i.test(outOf(ag("turns"))), conv("turns").reqs + " requests: " + outOf(ag("turns")).slice(0, 200)]],
          ["dontAsk: refused without a card, nothing written, and it went on", () => [!existsSync(c.p("noask.txt")) && !o.cards.some((x) => /noask/.test(JSON.stringify(x))) && /DONE noask/.test(outOf(ag("noask"))), JSON.stringify(o.cards).slice(0, 200)]],
          ["bypassPermissions in a project's helper doesn't widen Manual: the card still shows", () => [o.cards.filter((x) => /bypass\.txt/.test(JSON.stringify(x))).length === 1, JSON.stringify(o.cards).slice(0, 300)]],
          ["nor does auto in one: the card shows, and the chat says why; in the person's own it counts", () => { const n = (f) => o.cards.filter((x) => x.path === f).length; return [n("edits.txt") === 1 && n("myedits.txt") === 0 && existsSync(c.p("myedits.txt")) && noted(o, /helper edits asks for the permission mode auto, which was not used/)()[0], n("edits.txt") + " and " + n("myedits.txt") + " cards: " + JSON.stringify(o.cards.filter((x) => x.path === "myedits.txt"))]; }],
        ];
      },
    },
    {
      id: "ih-made", what: "a helper written, changed and deleted in the middle of a turn: the next start uses the file as it is",
      setup: (c) => put(c.p("a.txt"), "A\n"),
      steps: (c) => {
        const f = c.p(".coder", "agents", "fresh.md"), start = (l) => ["agent", { description: l, subagent_type: "fresh", prompt: tag(l, "Report."), run_in_background: false }];
        return [start("m0"), () => { put(f, helper("fresh", "description: New", "FRESH-ONE")); return start("m1"); }, () => { put(f, helper("fresh", "description: New", "FRESH-TWO")); return start("m2"); }, () => { writeFileSync(f, ""); return start("m3"); }];
      },
      checks: () => [
        ["before it exists: not found", () => has(find("main", "agent", { description: "m0" }), /not found/)],
        ["made: it starts", () => [/FRESH-ONE/.test(conv("m1").system), ""]], ["changed: the new text", () => [/FRESH-TWO/.test(conv("m2").system), ""]],
        ["emptied: not found again", () => has(find("main", "agent", { description: "m3" }), /not found/)],
      ],
    },
  ];
};
