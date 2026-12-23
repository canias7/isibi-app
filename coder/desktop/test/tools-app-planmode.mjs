// MANUAL PICKED AFTER A PLAN WAS APPROVED WITH AUTO (2026-12-23): it stays Manual for every message after, and a command asks. The
// real model's test found the chat back on Auto from the second message on, and a file deleted with no question.
import { writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
export default async function planMode(T) {
  const { part, check, sleep, until, proj, newChat, type, idle, st, setMode, MODEL } = T, p = () => T.p();
  await part("planmode", "Manual picked after a plan approved with Auto stays Manual", async () => {
    const u = { input_tokens: 10, output_tokens: 1, input_tokens_details: { cached_tokens: 0 } }, rid = () => "x" + Math.random().toString(36).slice(2), had = MODEL.hook;
    const J = (out) => new Response(JSON.stringify({ id: "r", status: "completed", output: [out], usage: u }), { headers: { "content-type": "application/json" } });
    const planAt = (it) => { const m = [...JSON.stringify(it).matchAll(/create your plan at (.+?) using the write tool|plan file (?:already )?exists at (.+?)\. /g)].at(-1); let v = m[1] || m[2]; for (let k = 0; k < 2; k++) { try { v = JSON.parse('"' + v + '"'); } catch { break; } } return v; };
    const seq = [], f = join(proj, "planmode.txt"), chip = () => p().run("return (document.querySelector('#cdPlanSw') || { dataset: {} }).dataset.cur || '';");
    MODEL.hook = async (req, { chat }) => { if (!chat) return null; const n = seq.shift(); if (n) return J({ type: "function_call", id: rid(), call_id: rid(), name: n[0], arguments: JSON.stringify(typeof n[1] === "function" ? n[1](req.input) : n[1]) }); await sleep(1500); return J({ type: "message", role: "assistant", id: rid(), content: [{ type: "output_text", text: "end" }] }); };
    try {
      await newChat(p(), "PLANMODE hello"); await idle(p()); await setMode(p(), "plan");
      seq.push(["write", (it) => ({ file_path: planAt(it), content: "# Plan\n\n1. Say hello\n" })], ["exit_plan_mode", {}]); await type(p(), "Plan it");
      check("the plan's card", await until(() => p().run("return !!document.querySelector('[data-perm-choice=\"auto\"]:not(:disabled)');"), 30000)); await sleep(800);
      await p().click('[data-perm-choice="auto"]:not(:disabled)'); await sleep(2000); await idle(p()); check("approved with Auto: Auto", (await chip()) === "auto", await chip());
      await setMode(p(), "default"); const seen = [];
      for (const t of ["one", "two", "three"]) { await type(p(), t); await until(() => st(p(), "return !!S.running;"), 8000, 50); await sleep(500); seen.push(await chip()); await idle(p()); seen.push(await chip()); }
      check("Manual at every message after", seen.every((x) => x === "default"), seen.join(" "));
      writeFileSync(f, "x\n"); seq.push(["bash", { command: "rm planmode.txt", description: "Delete it" }]); await type(p(), "delete planmode.txt");
      check("deleting asks", await until(() => p().run("return !!document.querySelector('[data-perm-choice=\"no\"]:not(:disabled)');"), 20000)); await sleep(800); await p().click('[data-perm-choice="no"]:not(:disabled)').catch(() => {}); await sleep(2500);
      check("No: the file stays", existsSync(f));
    } finally { MODEL.hook = had; }
  });
}
