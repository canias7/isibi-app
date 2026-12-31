// PLUGINS OF THE ACCOUNT AND SKILLS, AS THE PERSON USES THEM (2026-12-22; docs/features/plugins-skills.md): scenarios for
// test/plugins-ai-live.mjs with its scripted model, run through Coder's real server code, marketplace downloads (from a stand-in
// GitHub made here) and real local runner; on Linux in features-plugins-live-1222.test.mjs, on a real Windows and Mac by the test
// buttons (suite plugins-dry, scenarios fp-all or their ids). No AI call, nothing from a real marketplace. Each check expects
// Claude Code's documented behaviour (plugins/loading.md "Plugins synced", plugins/install.md, skills.md "Frontmatter reference").
import { deflateRawSync } from "node:zlib";
import { existsSync, readFileSync, readdirSync } from "node:fs";

/** A zip of { name: text | Buffer }, as GitHub's archives are. `modes`: { name: unix mode } (a link: 0o120777). */
export function zipOf(files, { comment = "", modes = {} } = {}) {
  const local = [], central = [];
  let off = 0;
  for (const [name, v] of Object.entries(files)) {
    const raw = Buffer.isBuffer(v) ? v : Buffer.from(v), comp = deflateRawSync(raw), nb = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(((modes[name] || 0o100644) << 16) >>> 0, 38); c.writeUInt32LE(off, 42);
    local.push(h, nb, comp); central.push(c, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22), cm = Buffer.from(comment), n = Object.keys(files).length;
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(n, 8); e.writeUInt16LE(n, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); e.writeUInt16LE(cm.length, 20);
  return new Uint8Array(Buffer.concat([...local, cd, e, cm]));
}
/**
 * A stand-in GitHub: `g.repo("acme/tools", { files, sha, modes })`, its raw files and its archive; anything else is not found.
 * `g.down`: nobody answers. `g.seen`: what was asked.
 */
export function github() {
  const repos = new Map(), g = { down: false, seen: [] };
  g.repo = (name, { files, sha = "a".repeat(40), modes = {} }) => { const top = name.split("/")[1] + "-main/"; repos.set(name.toLowerCase(), { files, zip: zipOf(Object.fromEntries(Object.entries(files).map(([k, v]) => [top + k, v])), { comment: sha, modes: Object.fromEntries(Object.entries(modes).map(([k, v]) => [top + k, v])) }) }); };
  g.fetchFn = async (url) => {
    const u = new URL(String(url)); g.seen.push(u.href);
    if (g.down) throw new Error("fetch failed");
    let m = /^\/([^/]+\/[^/]+)\/[^/]+\/(.+)$/.exec(u.pathname);
    if (u.hostname === "raw.githubusercontent.com" && m) { const r = repos.get(m[1].toLowerCase()), f = r && r.files[m[2]]; return f === undefined || f === null || !r ? new Response("", { status: 404 }) : new Response(f); }
    m = /^\/([^/]+\/[^/]+)\/zip\//.exec(u.pathname);
    if (u.hostname === "codeload.github.com" && m) { const r = repos.get(m[1].toLowerCase()); return r ? new Response(r.zip) : new Response("", { status: 404 }); }
    return new Response("", { status: 404 });
  };
  return g;
}
/** A marketplace's files: `plugins` = { name: { files, manifest?, entry? } } under plugins/<name>/. */
export function marketFiles(name, plugins, more = {}) {
  const out = { ".claude-plugin/marketplace.json": JSON.stringify({ name, owner: { name: "Acme" }, plugins: Object.entries(plugins).map(([n, p]) => ({ name: n, source: "./plugins/" + n, description: "The " + n + " plugin (test)", ...(p.entry || {}) })), ...more }) };
  for (const [n, p] of Object.entries(plugins)) { out["plugins/" + n + "/.claude-plugin/plugin.json"] = JSON.stringify({ name: n, description: "The " + n + " plugin (test)", version: "1.0.0", ...(p.manifest || {}) }); for (const [f, t] of Object.entries(p.files || {})) out["plugins/" + n + "/" + f] = t; }
  return out;
}
/** A connector program with one tool, `say`: answers with its first word on the command line and its KEY. */
export const SERVER = `let b="";const out=(o)=>process.stdout.write(JSON.stringify(o)+"\\n");process.stdin.on("data",(d)=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){const l=b.slice(0,i).trim();b=b.slice(i+1);if(!l)continue;const m=JSON.parse(l);if(m.id===undefined)continue;if(m.method==="initialize")out({jsonrpc:"2.0",id:m.id,result:{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"kit",version:"1"}}});else if(m.method==="tools/list")out({jsonrpc:"2.0",id:m.id,result:{tools:[{name:"say",description:"Says",inputSchema:{type:"object"},annotations:{readOnlyHint:true}}]}});else if(m.method==="tools/call")out({jsonrpc:"2.0",id:m.id,result:{content:[{type:"text",text:"arg="+process.argv[2]+" key="+process.env.KEY}]}});else out({jsonrpc:"2.0",id:m.id,result:{}})}});process.stdin.on("end",()=>process.exit(0));`;

export function PLUGIN_FEATURES({ WIN, put, REC, P, UID, join, sleep }) {
  const sl = (p) => String(p).replace(/\\/g, "/");
  const call = (list) => list;
  const has = (re) => (out) => [re.test(out), out.slice(0, 300)];
  const node = "\"" + sl(process.execPath) + "\"";
  /** The account's folder of an unpacked plugin on this computer. */
  const root = (c, mk, n, v) => sl(join(c.home, ".coder", "plugins", "synced", "cache", mk, n, v));
  const dataOf = (c, n, mk) => join(c.home, ".coder", "plugins", "synced", "data", n + "-" + mk);
  /** The page changed something on the account: the desktop app tells the running chat (/state?reload=1). */
  const reload = async (o) => { await o.r.call("GET", "/state?reload=1"); await sleep(50); };
  const list = [];
  const S = (s) => ({ live: false, ...s, checks: (o, c, w) => { const out = []; s.turns.forEach((t, k) => (t.calls || []).forEach((x, i) => { if (x[2]) out.push([x[2], () => { const got = o.out(k, i); return typeof x[3] === "function" ? x[3](got, o, c) : x[3].not ? [!x[3].not.test(got) && got !== "(no such call)", got.slice(0, 300)] : [x[3].test(got), got.slice(0, 300)]; }]); })); return [...out, ...(s.more ? s.more(o, c, w) : [])]; } });

  // ── AN ACCOUNT PLUGIN WITH EVERY PART, THROUGH ITS WHOLE LIFE, IN ONE CHAT ──
  const LONG = "---\ndescription: Long\n---\n" + "Line of the long skill.\n".repeat(1200) + "THE-LAST-LINE";
  const kit = (v) => ({ manifest: { version: v, userConfig: { REGION: { type: "string", title: "Region", default: "eu" }, TOKEN: { type: "string", title: "Token", sensitive: true } } }, files: {
    "skills/run/SKILL.md": "---\ndescription: Runs its script\narguments: [who]\nallowed-tools: Bash(node *)\n---\nRun ${CLAUDE_SKILL_DIR}/go.mjs for $who. Root ${CLAUDE_PLUGIN_ROOT} data ${CLAUDE_PLUGIN_DATA} region ${user_config.REGION} token ${user_config.TOKEN} version " + v,
    "skills/run/go.mjs": "console.log('SCRIPT-RAN " + v + "')",
    "skills/quiet/SKILL.md": "---\ndescription: Only when typed\ndisable-model-invocation: true\n---\nQUIET-TEXT",
    "skills/hidden/SKILL.md": "---\ndescription: Only for the model\nuser-invocable: false\n---\nHIDDEN-TEXT",
    "skills/long/SKILL.md": LONG,
    "commands/ops/check.md": "---\ndescription: Checks\n---\nCOMMAND-TEXT $0",
    "agents/helper.md": "---\nname: helper\ndescription: Helps\n---\nYou are HELPER-WORDS.",
    "hook.mjs": "import { appendFileSync } from 'node:fs'; appendFileSync(process.env.CLAUDE_PLUGIN_DATA + '/log.txt', '" + v + "\\n');",
    "hooks/hooks.json": JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: node + " \"${CLAUDE_PLUGIN_ROOT}/hook.mjs\"" }] }] } }),
    ".mcp.json": JSON.stringify({ mcpServers: { talk: { command: process.execPath, args: ["${CLAUDE_PLUGIN_ROOT}/server.mjs", "${user_config.REGION}"], env: { KEY: "${user_config.TOKEN}" } } } }),
    "server.mjs": SERVER,
  } });
  const g = github();
  const put1 = (v) => g.repo("acme/tools", { files: marketFiles("acme", { kit: kit(v) }) });
  /** What its hook wrote; when it wrote nothing, what the chat says of its hooks and what is in the plugins' folder. */
  const hookLog = (c, o) => { try { return readFileSync(join(dataOf(c, "kit", "acme"), "log.txt"), "utf8"); } catch (e) { const d = join(c.home, ".coder", "plugins", "synced"); const say = "NOTHING WRITTEN. Folder: " + readdirSync(d, { recursive: true }).filter((f) => /data|hook/.test(f)).join(" ") + " Hook lines: " + JSON.stringify(o.turns.flatMap((t) => t.ev.filter((x) => x.type !== "skills" && /hook/i.test(JSON.stringify(x))))).slice(0, 3000); console.log(say); return say; } };
  const has1 = (c) => existsSync(dataOf(c, "kit", "acme"));
  list.push(S({
    id: "fp-life", what: "an account plugin with every part: works whole in a chat; off, updated, on and removed while the chat is open",
    setup: async (c, w) => {
      put1("1.0.0");
      const a = await P.addMarketplace(w.bucket, UID, "acme/tools", { fetchFn: g.fetchFn }); if (a.error) throw new Error(a.error);
      const i = await P.installFromMarketplace(w.bucket, UID, "kit", "acme", { fetchFn: g.fetchFn }); if (i.error) throw new Error(i.error);
      const s = await P.setPluginConfig(w.env, w.bucket, UID, "kit@acme", { REGION: "us", TOKEN: "s3cret-word" }); if (s.error) throw new Error(s.error);
    },
    turns: [
      { calls: call([
        ["skill", { skill: "kit:run", args: "Ana" }, "its skill names its own files where they are on this computer", (out, o, c) => { const r = root(c, "acme", "kit", "1.0.0"); return [sl(out).includes(r + "/skills/run/go.mjs for Ana") && sl(out).includes("Root " + r) && /region us token \[sensitive/.test(out) && !/opt\/coder-plugins|s3cret/.test(out), out.slice(0, 500)]; }],
        ["bash", { command: "cat log-none 2>/dev/null; echo HOOKED" }, "a command runs with its hook", /HOOKED/],
        ["skill", { skill: "kit:quiet" }, "disable-model-invocation in a plugin's skill is kept", (out) => [!/QUIET-TEXT/.test(out), out.slice(0, 200)]],
        ["skill", { skill: "kit:hidden" }, "user-invocable: false is still the model's", /HIDDEN-TEXT/],
        ["skill", { skill: "kit:long" }, "a skill over 20,000 characters comes whole", /THE-LAST-LINE/],
        ["skill", { skill: "kit:ops:check", args: "now" }, "its command, with its argument", /COMMAND-TEXT now/],
        ["mcp__plugin_kit_talk__say", {}, "its connector got the saved settings", /arg=us key=s3cret-word/],
        ["agent", { description: "help", prompt: "help", subagent_type: "kit:helper" }, "its helper starts", (out) => [!/not found|unknown/i.test(out), out.slice(0, 200)]],
      ]) },
      { before: async (c, w, o) => { o.data1 = hookLog(c, o); await P.setPluginEnabled(w.bucket, UID, "kit@acme", false); await reload(o); },
        calls: call([["skill", { skill: "kit:run" }, "turned off: its skill is gone from the next message", { not: /SCRIPT|go\.mjs/ }], ["bash", { command: "echo OFF" }, "turned off: commands go on", /OFF/], ["mcp__plugin_kit_talk__say", {}, "turned off: its connector is gone", { not: /arg=/ }]]) },
      { before: async (c, w, o) => { o.dataOff = has1(c) && hookLog(c, o); put1("2.0.0"); const u = await P.updatePlugin(w.bucket, UID, "kit@acme", { fetchFn: g.fetchFn }); if (u.error) throw new Error(u.error); await P.setPluginEnabled(w.bucket, UID, "kit@acme", true); await reload(o); },
        calls: call([["skill", { skill: "kit:run", args: "Bo" }, "updated and on: the new version's text", /go\.mjs for Bo[\s\S]*version 2\.0\.0/], ["bash", { command: "echo NEW" }, "and its hook runs", /NEW/], ["mcp__plugin_kit_talk__say", {}, "and its connector is back, its settings kept", /arg=us key=s3cret-word/]]) },
      { before: async (c, w, o) => { o.dataNew = hookLog(c, o); await P.removePlugin(w.bucket, UID, "kit@acme", w.env); await reload(o); },
        calls: call([["skill", { skill: "kit:run" }, "removed: no skill", { not: /go\.mjs/ }], ["mcp__plugin_kit_talk__say", {}, "removed: no connector", { not: /arg=/ }]]) },
    ],
    more: (o, c) => [
      ["its hook wrote in its data folder", () => [o.data1.trim() === "1.0.0", o.data1]],
      ["turned off: its hook didn't run, and its data folder is kept", () => [o.dataOff === o.data1, String(o.dataOff)]],
      ["the new version's hook wrote in the same data folder", () => [/^1\.0\.0\s+2\.0\.0\s*$/.test(o.dataNew), o.dataNew]],
      ["removed with its data: the last plugin's data folder goes too", () => [!has1(c), String(has1(c))]],
      ["the listing names what the model may use, not the quiet one", () => { const t = REC().main.notes.concat(REC().main.convo.map((m) => typeof m.content === "string" ? m.content : "")).join("\n"); return [/- kit:run: Runs its script/.test(t) && !/- kit:quiet/.test(t), (t.match(/- kit:.*/g) || []).join(" | ").slice(0, 300)]; }],
    ],
  }));

  // ── WHAT CAN GO WRONG: NO SERVER, FILES THAT CAN'T BE FETCHED, FILES THAT LEAVE THE FOLDER ──
  const g2 = github();
  list.push(S({
    id: "fp-trouble", what: "a plugin whose files try to leave its folder, one whose files can't be fetched, storage that fails and a server that is down",
    setup: async (c, w) => {
      const plugins = { sly: { manifest: { skills: ["../../../outside/"], commands: undefined }, files: { "skills/ok/SKILL.md": "---\ndescription: Ok\n---\nSLY-OK", "../../../../../../evil.txt": "EVIL", "a\\..\\..\\evil2.txt": "EVIL", "skills/link/SKILL.md": "/etc/passwd" } }, lost: { files: { "skills/x/SKILL.md": "---\ndescription: X\n---\nLOST-TEXT", "skills/x/more.txt": "more" } } };
      g2.repo("acme/odd", { files: marketFiles("odd", plugins), modes: { "plugins/sly/skills/link/SKILL.md": 0o120777 } });
      const a = await P.addMarketplace(w.bucket, UID, "acme/odd", { fetchFn: g2.fetchFn }); if (a.error) throw new Error(a.error);
      for (const n of ["sly", "lost"]) { const i = await P.installFromMarketplace(w.bucket, UID, n, "odd", { fetchFn: g2.fetchFn }); if (i.error) throw new Error(i.error); }
      for (const k of [...w.bucket.m.keys()]) if (/plugin-zips\/lost@/.test(k)) w.bucket.m.delete(k);
    },
    turns: [
      { calls: call([["skill", { skill: "sly:ok" }, "its good skill works", /SLY-OK/], ["skill", { skill: "lost:x" }, "a plugin whose files are gone still gives its skill's text", /LOST-TEXT/], ["skill", { skill: "sly:link" }, "a link in place of a skill's file is not followed", { not: /root:/ }]]) },
      { before: async (c, w, o) => { o.page = (await o.r.call("GET", "/state?skills=1")).body; w.keep = w.bucket.get; w.bucket.get = async (k) => { if (/plugins\.json|skills\.json/.test(k)) throw new Error("storage down (test)"); return w.keep(k); }; await reload(o); },
        calls: call([["skill", { skill: "sly:ok", args: "two" }, "storage fails: the chat keeps its plugins", /SLY-OK/]]) },
      { before: async (c, w, o) => { w.bucket.get = w.keep; w.down = true; await reload(o); }, calls: call([["skill", { skill: "sly:ok", args: "three" }, "no server: the chat keeps its plugins", /SLY-OK/]]) },
    ],
    more: (o, c) => [
      ["nothing was written outside its folder", () => { const all = []; const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(join(d, e.name)); else if (/evil/.test(e.name)) all.push(join(d, e.name)); } }; walk(c.top); return [all.length === 0, all.join(" ")]; }],
      ["the Skills page says whose files could not be fetched", () => [(o.page.issues || []).some((x) => /^Plugin lost: its files could not be put on this computer/.test(x)), JSON.stringify(o.page.issues || [])]],
    ],
  }));

  // ── HUNDREDS OF SKILLS, NAMES THAT CLASH, AND EVERY FIELD OF A SKILL'S HEADER ──
  const g3 = github();
  const field = (c, n, front) => c.skill("h-" + n, "description: H " + n + "\n" + front, "TEXT-" + n + " $ARGUMENTS");
  list.push(S({
    id: "fp-many", what: "300 skills in the folder, 130 in one plugin, two with one name, names of built-in commands, and wrong values in a skill's header",
    setup: async (c, w) => {
      for (let i = 0; i < 300; i++) c.skill("s" + String(i).padStart(3, "0"), "description: Number " + i, "MANY-" + i);
      const files = {}; for (let i = 0; i < 130; i++) files["skills/p" + String(i).padStart(3, "0") + "/SKILL.md"] = "---\ndescription: P " + i + "\n---\nPLUGIN-" + i;
      g3.repo("acme/big", { files: marketFiles("big", { big: { files } }) });
      const a = await P.addMarketplace(w.bucket, UID, "acme/big", { fetchFn: g3.fetchFn }); if (a.error) throw new Error(a.error);
      const i = await P.installFromMarketplace(w.bucket, UID, "big", "big", { fetchFn: g3.fetchFn }); if (i.error) throw new Error(i.error);
      c.skill("twin", "description: The folder's", "TWIN-FOLDER"); c.skill("twin", "description: The person's", "TWIN-PERSON", c.home);
      c.skill("clear", "description: Named like a command", "MY-CLEAR");
      const r = await P.saveSkill(w.bucket, UID, { name: "twin", description: "The account's", body: "TWIN-ACCOUNT" }); if (r.error) throw new Error(r.error);
      field(c, "badbool", "disable-model-invocation: maybe"); field(c, "yes", "disable-model-invocation: YES"); field(c, "one", "disable-model-invocation: 1");
      field(c, "unknown", "some-new-field: 3\nmetadata:\n  a: 1\nlicense: MIT\ncompatibility: " + "x".repeat(600));
      field(c, "badmodel", "model: no-such-model\neffort: enormous"); field(c, "badcontext", "context: spoon\nagent: nobody\nbackground: perhaps");
      field(c, "badtools", "allowed-tools: 7\ndisallowed-tools: {a: 1}"); field(c, "badargs", "arguments: {a: 1}\nargument-hint: [a, b]"); field(c, "badshell", "shell: fish"); field(c, "badpaths", "paths: 9");
      put(join(c.proj, ".coder", "skills", "h-yaml", "SKILL.md"), "---\ndescription: [open\nx: : :\n---\nTEXT-yaml");
      put(join(c.proj, ".coder", "skills", "h-late", "SKILL.md"), "\n---\ndescription: late\n---\nTEXT-late");
      put(join(c.proj, ".coder", "skills", "h-max", "SKILL.md"), "---\ndescription: Max\n---\n" + "m".repeat(256 * 1024 - 40) + "END-OF-MAX");
      put(join(c.proj, ".coder", "skills", "h-over", "SKILL.md"), "---\ndescription: Over\n---\n" + "m".repeat(256 * 1024) + "END-OF-OVER");
    },
    turns: [{ calls: call([
      ["skill", { skill: "s299" }, "the 300th skill of the folder", /MANY-299/],
      ["skill", { skill: "big:p129" }, "the 130th skill of the plugin", /PLUGIN-129/],
      ["skill", { skill: "twin" }, "one name in three places: the person's own first", /TWIN-PERSON/],
      ["skill", { skill: "anthropic-skills:twin" }, "the account's by its full name", /TWIN-ACCOUNT/],
      ["skill", { skill: "h-badbool" }, "a yes/no field with another word: as if not set", /TEXT-badbool/],
      ["skill", { skill: "h-yes" }, "YES is a yes", { not: /TEXT-yes/ }],
      ["skill", { skill: "h-one" }, "1 is a yes", { not: /TEXT-one/ }],
      ["skill", { skill: "h-unknown" }, "unknown fields are passed over", /TEXT-unknown/],
      ["skill", { skill: "h-badmodel" }, "an unknown model and effort", /TEXT-badmodel/],
      ["skill", { skill: "h-badcontext" }, "an unknown context: in the chat itself", /TEXT-badcontext/],
      ["skill", { skill: "h-badtools" }, "tools that are no list", /TEXT-badtools/],
      ["skill", { skill: "h-badargs", args: "q" }, "arguments that are no list", /TEXT-badargs q/],
      ["skill", { skill: "h-badshell" }, "an unknown shell", /TEXT-badshell/],
      ["skill", { skill: "h-badpaths" }, "paths that are no list", /TEXT-badpaths/],
      ["skill", { skill: "h-yaml" }, "a header that can't be read: the skill still loads", /TEXT-yaml/],
      ["skill", { skill: "h-late" }, "a header not on the first line is text", /TEXT-late/],
      ["skill", { skill: "h-max" }, "a skill just under 256 KB", /m{100}/],
      ["skill", { skill: "h-over" }, "one past 256 KB doesn't load, and says so", { not: /m{100}/ }],
    ]) }],
    more: (o, c) => [["the Skills page's list has all of them", async () => { const b = (await o.r.call("GET", "/state?skills=1")).body, n = (re) => b.skills.filter((x) => re.test(x.name)).length; o.page = b; return [n(/^s\d{3}$/) === 300 && n(/^big:p\d{3}$/) === 130, n(/^s\d{3}$/) + " of the folder, " + n(/^big:/) + " of the plugin, " + b.skills.length + " in all"]; }],
      ["and names the broken files", async () => { const t = ((await o.r.call("GET", "/state?skills=1")).body.issues || []).join("\n"); return [/h-yaml/.test(t) && /h-over/.test(t), t.slice(0, 500)]; }]],
  }));

  // ── TWO COMPUTERS ON ONE ACCOUNT: the other one changes something, and this one is told nothing ──
  const g4 = github();
  const two = (v) => g4.repo("acme/pair", { files: marketFiles("pair", { duo: { manifest: { version: v }, files: { "skills/hi/SKILL.md": "---\ndescription: Hi\n---\nDUO " + v } } }) });
  list.push(S({
    id: "fp-sync", what: "two computers on one account: what the other installs, updates, saves and removes is here after the next message; and a chat's plugin turned off on this computer only",
    setup: async (c, w) => { two("1.0.0"); const a = await P.addMarketplace(w.bucket, UID, "acme/pair", { fetchFn: g4.fetchFn }); if (a.error) throw new Error(a.error); },
    turns: [
      { calls: [["skill", { skill: "duo:hi" }, "not there yet", /Unknown skill/]] },
      { before: async (c, w) => { await P.installFromMarketplace(w.bucket, UID, "duo", "pair", { fetchFn: g4.fetchFn }); await P.saveSkill(w.bucket, UID, { name: "from-other", body: "OTHER-ONE" }); }, calls: [["bash", { command: "echo BETWEEN" }, "the next message goes on", /BETWEEN/]] },
      { before: async () => { await sleep(1500); }, calls: [["skill", { skill: "duo:hi" }, "installed on the other computer: here", /DUO 1\.0\.0/], ["skill", { skill: "from-other" }, "saved on the other computer: here", /OTHER-ONE/]] },
      { before: async (c, w) => { two("2.0.0"); await P.updatePlugin(w.bucket, UID, "duo@pair", { fetchFn: g4.fetchFn }); await P.removeSkill(w.bucket, UID, "from-other"); }, calls: [["bash", { command: "echo AGAIN" }, "and again", /AGAIN/]] },
      { before: async () => { await sleep(1500); }, calls: [["skill", { skill: "duo:hi", args: "x" }, "updated there: the new text here", /DUO 2\.0\.0/], ["skill", { skill: "from-other", args: "x" }, "removed there: gone here", /Unknown skill/]] },
      { before: async (c, w, o) => { const f = join(c.home, ".coder", "settings.json"); let j = {}; try { j = JSON.parse(readFileSync(f, "utf8")); } catch { /* none */ } put(f, JSON.stringify({ ...j, enabledPlugins: { ...(j.enabledPlugins || {}), "duo@synced": false } })); await reload(o); }, calls: [["skill", { skill: "duo:hi", args: "y" }, "turned off for this computer: gone here", /Unknown skill/]] },
    ],
    more: (o, c, w) => [["and still on for the account", async () => { const p = (await P.readPlugins(w.bucket, UID)).find((x) => x.name === "duo"); return [P.isEnabled(p), String(p && p.enabled)]; }]],
  }));

  // ── A SKILL MADE, CHANGED, RENAMED AND DELETED BY ASKING IN THE CHAT (the New skill screen, 2026-12-22), in every mode ──
  // The person's press on the card is made as the page makes it (public/coder-plugins.js saveForm): the event's own words, and for a
  // change the skill it was compared with.
  const mk = (name, instructions, more = {}) => ({ skills: [{ name, description: "When asked for the week's report", instructions, ...more }] });
  const events = (w, o) => o.r.call("GET", "/state?project=" + w.chat + "&since=0").then((r) => ((r.body && r.body.events) || []).filter((e) => e.type === "skills_propose"));
  const press = async (w, o, pick = (l) => l.pop()) => {
    const e = pick((await events(w, o)));
    for (const x of e.skills) {
      const was = (await P.readSavedSkills(w.bucket, UID)).find((y) => y.name === (x.replaces || x.name));
      const r = await P.saveSkill(w.bucket, UID, { name: x.name, description: x.description, body: x.body, ...(was ? { edit: { name: was.name, rev: P.skillForForm(was).rev } } : {}) });
      if (r.error) throw new Error("the press on Save failed: " + r.error);
    }
    for (const x of e.remove || []) await P.removeSkill(w.bucket, UID, x.name);
    await reload(o); // (As the page tells this computer's chats after a save: public/coder.js localAccountChanged.)
    o.after.push((await P.readSavedSkills(w.bucket, UID)).map((y) => y.name + "=" + y.body).join(" | "));
  };
  const saved = async (w, o) => { (o.before ||= []).push((await P.readSavedSkills(w.bucket, UID)).map((y) => y.name + "=" + y.body).join(" | ")); };
  list.push(S({
    id: "fp-make", what: "propose_skills: a new skill, a change, a new name and a delete, in every permission mode; nothing without the press; the next message uses it",
    setup: async (c) => { c.skill("of-folder", "description: F", "FOLDER-TEXT"); },
    turns: [
      { mode: "manual", calls: [["tool_search", { query: "save this as a skill" }, "looking for a way to save a skill finds propose_skills", /propose_skills/], ["propose_skills", mk("weekly-report", "Report v1 for $ARGUMENTS\nsecond line  "), "Manual: a new one", /^ok: the owner now sees a card proposing weekly-report\. Nothing is saved, changed or deleted until they press/], ["skill", { skill: "weekly-report" }, "not there before the press", /Unknown skill/]] },
      { mode: "plan", before: async (c, w, o) => { o.after = []; await saved(w, o); await press(w, o); }, calls: [["skill", { skill: "weekly-report", args: "Ana" }, "saved: the next message has it", /Report v1 for Ana/], ["list_skills", { read: "weekly-report" }, "its text as it is kept, not filled in", /Report v1 for \$ARGUMENTS\nsecond line/], ["propose_skills", mk("weekly-report", "Report v2, with a chart"), "Plan: a change says it replaces theirs", /^ok: the owner now sees a card[\s\S]*to change weekly-report[\s\S]*shows what changes/]] },
      { mode: "auto", before: async (c, w, o) => { await saved(w, o); await press(w, o); }, calls: [["skill", { skill: "weekly-report" }, "changed: the next message has the new text", /Report v2, with a chart/], ["propose_skills", mk("week", "Report v2, with a chart", { replaces: "weekly-report" }), "Auto: a new name", /to rename weekly-report to week/]] },
      { mode: "acceptEdits", before: async (c, w, o) => { await saved(w, o); await press(w, o); }, calls: [["skill", { skill: "week" }, "renamed: the new name works", /Report v2, with a chart/], ["skill", { skill: "weekly-report", args: "x" }, "and the old one is gone", /Unknown skill/], ["propose_skills", { delete: ["week"] }, "Accept edits: a delete", /to delete week\. Nothing is saved, changed or deleted until/]] },
      { mode: "bypassPermissions", before: async (c, w, o) => { await saved(w, o); }, calls: [["skill", { skill: "week", args: "again" }, "a delete they didn't press: still there", /Report v2|already/], ["propose_skills", { delete: ["week"] }, "Bypass: still only a card", /to delete week/],
        ["propose_skills", { delete: ["of-folder"] }, "a folder's skill is a file: refused, and where it is said", /^error: of-folder is a file/], ["propose_skills", { delete: ["batch"] }, "a built-in one: refused", /^error[\s\S]*(Go Farther's skills|no saved skill)/], ["propose_skills", mk("review", "x"), "a command's name: refused", /^error: \/review is one of Coder's own commands/], ["propose_skills", mk("Weekly report", "x"), "a name with a space: refused", /^error[\s\S]*Weekly report/],
        ["write", { file_path: ".coder/skills/only-here/SKILL.md", content: "---\ndescription: Only this project\n---\nONLY-HERE" }, "one only for this project is a file in its folder", { not: /error/i }], ["skill", { skill: "only-here" }, "and works at once", /ONLY-HERE/]] },
      { mode: "manual", before: async (c, w, o) => { await saved(w, o); await press(w, o, (l) => l.filter((e) => (e.remove || []).length).pop()); }, calls: [["skill", { skill: "week", args: "gone" }, "deleted with the press: gone from the next message", /Unknown skill/]] },
    ],
    more: (o) => [
      ["nothing was saved, changed or deleted before a press, in any mode", () => [JSON.stringify(o.before) === JSON.stringify(["", "weekly-report=Report v1 for $ARGUMENTS\nsecond line", "weekly-report=Report v2, with a chart", "week=Report v2, with a chart", "week=Report v2, with a chart"]), JSON.stringify(o.before)]],
      ["what was pressed is exactly what is saved, and no copy is left", () => [JSON.stringify(o.after) === JSON.stringify(["weekly-report=Report v1 for $ARGUMENTS\nsecond line", "weekly-report=Report v2, with a chart", "week=Report v2, with a chart", ""]), JSON.stringify(o.after)]],
      ["no permission card for any of it", () => { const n = o.turns.map((t, k) => o.cards(k).filter((e) => /skill/i.test(JSON.stringify(e.tool || e.name || ""))).length); return [n.every((x) => !x), n.join()]; }],
    ],
  }));
  return list;
}
