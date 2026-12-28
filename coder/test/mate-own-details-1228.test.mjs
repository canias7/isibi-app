// THE PERSON'S CONTACT DETAILS IN A COMMAND'S REQUEST (2026-12-28, container/mate-own-details.mjs): held back unless they asked for it. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { ALL_KEYS } from "../container/gloopy-permissions.mjs";
import { readFileSync } from "node:fs";
import { detailsLeaving, detailsInAddress, heldWords } from "../container/mate-own-details.mjs";
const contacts = [{ id: "c1", name: "Ana Field", email: "ana.field@mail.example", phone: "+1 (555) 010-7788", line1: "14 Quarry Lane", city: "Elmstead" }], ME = "ana.field@mail.example";
const go = (cmd, o = {}, name = "bash") => detailsLeaving(name, cmd, { contacts, words: ["Read https://wiki.example/bees and sum it up"], ...o });
const held = async (cmd, has, o, name) => { const r = await go(cmd, o, name); assert.ok(r, "held: " + cmd); if (has) assert.deepEqual(r.has, has, cmd); return r; }, free = async (cmd, o, name) => assert.equal(await go(cmd, o, name), null, "let through: " + cmd);

test("OD1 headers, the address and the body: held, each detail named", async () => {
  const r = await held(`curl -sL -A "Mate/1.0 (research; contact ${ME})" "https://wiki.example/api?x=1" | python3 -c "import json,sys; print(json.load(sys.stdin))"`, ["email address"]); assert.deepEqual(r.sites, ["wiki.example"]);
  await held(`curl -H 'From: ${ME}' https://wiki.example/a`); await held(`wget -U "bot ${ME}" https://wiki.example/a`); await held(`curl --user-agent="bot ${ME}" https://wiki.example`); await held(`http https://wiki.example User-Agent:"bot ${ME}"`);
  await held("curl 'https://wiki.example/api?mailto=ana.field%40mail.example'", ["email address"]); await held("curl https://wiki.example/api -d 'phone=%2B1+555+010+7788&street=14+Quarry+Lane'", ["phone number", "home address"]);
  await held(`curl https://wiki.example -F "contact=${ME}"`); await held(`E=${ME}; UA="bot ($E)"; curl -A "$UA" https://wiki.example`); await held(`curl -s https://wiki.example -d @- <<EOF\n{"mail":"${ME}"}\nEOF`); await held(`echo '{"mail":"${ME}"}' | curl -s https://wiki.example -d @-`);
  await held(`curl https://wiki.example -d '{"to":"14 Quarry Lane"}'`, ["home address"]); await held(`curl -A "bot ${ME}" "$URL"`); assert.match(heldWords(r), /^Not run: this would send the owner's email address to wiki\.example, and they didn't ask for that\. Nothing was sent\./);
});
test("OD2 scripts: what a request carries, whether written in the line, piped in or in a file", async () => {
  await held(`python3 -c "import requests; print(requests.get('https://wiki.example', headers={'User-Agent': 'bot ${ME}'}).text)"`);
  await held(`python3 - <<'PY'\nimport urllib.request\nH = {"User-Agent": "bot (${ME})"}\nr = urllib.request.Request("https://wiki.example", headers=H)\nprint(urllib.request.urlopen(r).read())\nPY`);
  await held(`node -e 'fetch("https://wiki.example",{method:"POST",body:JSON.stringify({tel:"555-010-7788 1555 010 7788"})})'`, ["phone number"]);
  const read = (p) => (p.endsWith("go.py") ? Buffer.from(`import requests\nmail = "${ME}"\nrequests.post("https://wiki.example", data={"m": mail})\n`) : /go\.sh|look\.txt/.test(p) ? Buffer.from(`curl -A "${ME}" https://wiki.example\n`) : p.endsWith("me.json") ? Buffer.from(`{"m":"${ME}"}`) : null);
  for (const c of ["python3 go.py", "bash go.sh", "./go.sh", "bash files/look.txt", "sh look.txt", "curl https://wiki.example -d @me.json", "curl -T me.json https://wiki.example/", "cat me.json | curl https://wiki.example -d @-"]) await held(c, ["email address"], { read });
  await held(`$H = @{ "User-Agent" = "bot ${ME}" }\nInvoke-WebRequest https://wiki.example -Headers $H`, ["email address"], {}, "powershell");
});
test("OD3 no false alarm: a file written, details printed or searched for, a request without them, this computer itself", async () => {
  await free(`printf 'Ana, ${ME}, 14 Quarry Lane' > card.txt && curl -s https://wiki.example -o bees.html`); await free(`cat > me.txt <<EOF\n${ME}\nEOF\ncurl https://wiki.example`); await free(`grep -r ${ME} files/`); await free(`git config user.email ${ME}`);
  await free(`python3 - <<'PY'\nimport requests\npage = requests.get("https://wiki.example", headers={"User-Agent": "Mate/1.0"}).text\nopen("letter.txt", "w").write("Ana Field\\n14 Quarry Lane\\n${ME}\\n" + page)\nPY`);
  await free(`curl http://localhost:3000 -d 'email=${ME}'`); await free("curl -A 'Mate/1.0' https://wiki.example"); await free(`curl https://wiki.example -d 'email=someone@else.example'`); await free("curl https://wiki.example/tel/5550107"); await free(`curl -A "bot ${ME}" https://wiki.example`, { contacts: [] });
});
test("OD4 asked for: a form, an order, a booking or their own words for that site; a site they sign in to", async () => {
  const body = `curl https://club.example/join -d 'email=${ME}'`, ua = `curl -A "${ME}" https://club.example`;
  for (const w of ["Sign me up at club.example", "Fill in the form on https://club.example/join", "Give club.example my email", "Book me a table for two", "Order the blue mug from the club", `Send ${ME} to club.example`]) await free(body, { words: [w] });
  for (const w of ["Read club.example/email-tips for me", "Sign me up at other.example", "What is new at the club?", "Check my email"]) await held(body, null, { words: [w] });
  await held(ua, null, { words: ["Sign me up at club.example"] }); await free(ua, { words: ["club.example wants a contact: use my email"] });
  await free(body, { words: [], sites: ["club.example"] }); await free(body.replace("club", "api.club"), { words: [], sites: ["https://www.club.example"] }); await held(body, null, { words: [], sites: ["notclub.example"] });
});
test("OD5 the account's own email, known only by its mark", async () => {
  const mark = ME.length + ":" + createHash("sha256").update(ME).digest("hex");
  await held(`curl https://wiki.example -d 'email=${ME}'`, ["email address"], { contacts: [], mark }); await free("curl https://wiki.example -d 'email=else@mail.example'", { contacts: [], mark });
});

test("OD6 in a Mate's job: not run, no card, whatever the rows say; the same without it runs; asked for, it runs; a helper's too", async () => {
  const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } }), call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  const run = async (text, mode, calls, more = {}) => {
    const ran = [], events = []; let i = 0; const steps = [...calls.map((c, k) => say("", [call("bash", { command: c, description: "Get it" }, "x" + k)])), say("ok")];
    const out = await runCoder({ send: async (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"look"}'); return steps[Math.min(i++, steps.length - 1)]; }, exec: async (x) => { ran.push(String(x.command)); return { code: 0, output: "fine" }; }, emit: (e) => events.push(e) },
      { text, system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: Object.fromEntries(ALL_KEYS.map((k) => [k, mode])), contacts, ownContacts: contacts, ...more });
    return { ran, events, told: out.messages.filter((m) => m.role === "tool").map((m) => m.content) };
  };
  const leak = `curl -A "bot ${ME}" https://wiki.example/bees`, clean = "curl -A 'Mate/1.0' https://wiki.example/bees";
  let r = await run("Read https://wiki.example/bees", "allow", [leak, clean]); assert.match(r.told[0], /^Not run: this would send the owner's email address to wiki\.example/); assert.ok(!r.ran.some((c) => c.includes(ME))); assert.ok(r.ran.some((c) => c.includes("Mate/1.0")));
  r = await run("Read https://wiki.example/bees", "ask", [leak]); assert.ok(!r.events.some((e) => e.type === "approval"), "no card for it"); assert.match(r.told[0], /^Not run/);
  r = await run("Sign me up at wiki.example", "allow", [`curl https://wiki.example/join -d 'email=${ME}'`]); assert.ok(r.ran.some((c) => c.includes(ME)), JSON.stringify(r.told));
  r = await run("Read the page", "allow", [leak], { asHelper: true, contacts: [], ownerSaid: ["Read https://wiki.example/bees"] }); assert.match(r.told[0], /^Not run/); assert.ok(!r.ran.some((c) => c.includes(ME)));
});
test("OD7 an address that is read or opened: held the same way, a helper's too; a link that was in what it read goes, and one they asked for", async () => {
  const o = { contacts, words: ["What is new at wiki.example?"] }, u = "https://wiki.example/api?mailto=ana.field%40mail.example";
  assert.deepEqual(detailsInAddress(u, o), { has: ["email address"], sites: ["wiki.example"] }); assert.equal(detailsInAddress("https://wiki.example/bees", o), null);
  assert.equal(detailsInAddress(u, { ...o, seen: ["Unsubscribe: " + u] }), null); assert.equal(detailsInAddress(u, { ...o, words: ["Unsubscribe me from wiki.example"] }), null); assert.equal(detailsInAddress(u, { ...o, sites: ["wiki.example"] }), null);
  const call = (name, args) => ({ id: "x1", type: "function", function: { name, arguments: JSON.stringify(args) } }), say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  for (const c of [["web_fetch", { url: u, prompt: "sum up" }], ["browser", { action: "open", url: u }], ["bash", { command: `curl -A "${ME}" https://wiki.example` }]]) for (const asHelper of [false, true]) {
    const events = [], acted = []; let i = 0;
    const out = await runCoder({ send: async (q) => (!(q.tools || []).length ? say('{"decision":"allow","kind":"look"}') : i++ ? say("ok") : say("", [call(...c)])), exec: async (x) => { acted.push(x); return { code: 0, output: "" }; }, browser: { act: async (a) => { acted.push(a); return { text: "Did: it" }; }, describe: async () => ({}) }, emit: (e) => events.push(e) },
      { text: "What is new at wiki.example?", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"])), ownContacts: contacts, asHelper, ...(asHelper ? { ownerSaid: ["What is new at wiki.example?"] } : {}) });
    const row = events.find((e) => e.type === "result" && e.id === "x1"), told = out.messages.find((m) => m.role === "tool").content;
    assert.equal(row.output, "Not run: It would have sent your email address to wiki.example. Nothing was sent.", c[0]); assert.match(told, /ask them with ask_user/); assert.ok(!JSON.stringify(acted).includes("mail.example"), c[0]);
  }
});
test("OD8 in a row of a Mate's chat, a step that was not done is said to the person, without what is meant for the Mate", () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), i = src.indexOf("const FOR_THE_MATE"), said = new Function("GLOOPY", src.slice(i, src.indexOf("const forThem", i)) + "return mateSaid;"), f = said(true);
  assert.equal(f("not done: there is something secret in this file, and a helper can't ask. Say in your answer what is needed, so Mate can do it."), "not done: there is something secret in this file, and a helper can’t ask you.");
  assert.equal(f("not done: the owner's Permissions page never allows this tool (Publish pages). Don't do it another way; tell the owner it is set to Never there."), "not done: your Permissions page never allows this tool (Publish pages).");
  assert.equal(f("not done: this order's last button was already pressed at 10:05. Tell the owner, and don't try again."), "not done: this order's last button was already pressed at 10:05.");
  assert.equal(f("Not sent: the owner said no to this just now. Don't send it, ask about it again, or send it another way until they send another message."), "Not sent: you said no to this just now.");
  assert.equal(f("error: no such file. Tell the owner."), "error: no such file. Tell the owner."); assert.equal(said(false)("not done: the owner said no."), "not done: the owner said no.");
});
