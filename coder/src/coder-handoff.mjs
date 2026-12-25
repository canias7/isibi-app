// CONTINUE IN CLOUD, THE WORKER'S PART (2026-12-25): /projects/<id>/continue, for a cloud chat that has had no message yet, by its owner.
//
//   POST { part: { id, n, of, data } }      a part of the packed files, passed on to the chat's computer and not kept here
//   POST { words, title, pack, files }      what was said in the local chat (the person's words and Coder's answers, never what commands
//                                           printed or files held), put at the chat's start for the person and for Coder
import { scrub } from "../container/coder-checks.mjs";
import { putJson } from "./coder-store.mjs";

export const WORDS_MAX = 300_000, ONE_MAX = 20_000, PART_MAX = 6 * 1024 * 1024;
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const PACK = /^[a-f0-9]{8,64}$/;

/** The words as kept: newest ones when there are too many, one long one cut, keys hidden. */
export function wordsOf(list) {
  const out = []; let n = 0;
  for (const w of (Array.isArray(list) ? list : []).slice(-1000).reverse()) {
    if (!w || (w.who !== "you" && w.who !== "coder") || typeof w.text !== "string" || !w.text.trim()) continue;
    const t = scrub(w.text.trim()), text = t.length > ONE_MAX ? t.slice(0, ONE_MAX) + "…" : t; if (n + text.length > WORDS_MAX) break;
    n += text.length; out.unshift({ who: w.who, text, at: Number(w.at) > 0 ? Number(w.at) : 0 });
  }
  return out;
}

export async function cloudHandoff({ request, bucket, uid, id, meta, post, save, now = Date.now }) {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (meta.where === "local" || meta.kind === "gloopy" || Number(meta.turn) > 0 || meta.status === "running") return json({ error: "This chat has already begun." }, 409);
  let b; try { b = (await request.json()) || {}; } catch { b = {}; }
  if (b.part && typeof b.part === "object") {
    const p = b.part; if (!PACK.test(String(p.id)) || typeof p.data !== "string" || p.data.length > PART_MAX) return json({ error: "bad request" }, 400);
    const r = await post("/handoff", { project: id, id: p.id, n: Number(p.n), of: Number(p.of), data: p.data }).catch(() => null), d = r ? await r.json().catch(() => null) : null;
    if (d && d.ok === true) return json({ ok: true });
    return json({ error: (d && d.waiting === true && d.error) || (r && r.status === 404 ? "Your cloud computer needs its update for this. It gets it the next time it starts." : "The files didn’t reach your cloud computer. Try again.") }, 502);
  }
  const words = wordsOf(b.words), files = Math.max(0, Math.floor(Number(b.files) || 0)), pack = PACK.test(String(b.pack)) ? b.pack : "", t = now();
  const title = [...scrub(String(b.title || "")).replace(/\s+/g, " ").trim()].slice(0, 80).join("");
  const note = "Continued from a chat on your computer." + (files ? " Its " + (files === 1 ? "file goes" : files.toLocaleString("en-US") + " files go") + " in this chat’s folder with your next message." : "") + " The chat on your computer stays as it was.";
  await putJson(bucket, "coder/" + uid + "/" + id + "/events.json", [...words.map((w) => ({ at: w.at || t, type: w.who === "you" ? "user" : "done", text: w.text })), { at: t, type: "note", text: note }]);
  await putJson(bucket, "coder/" + uid + "/" + id + "/messages.json", [
    { role: "user", appNote: true, content: "(Note from Coder's app: this chat continues one the owner had with you on their own computer. What the two of you said there follows; the commands and files of that chat are not in it. " + (files ? "The folder's files were copied into this chat's folder" + (meta.repo ? ", over the repository's" : "") + "; files that may hold keys, installed packages and build output were left out, so install what the project needs before running it." : "") + " Paths on the owner's computer do not exist here.)" },
    ...words.map((w) => ({ role: w.who === "you" ? "user" : "assistant", content: w.text })),
  ]);
  await save({ ...meta, ...(title ? { title } : {}), at: t, ...(pack ? { handoff: pack } : {}) });
  return json({ ok: true });
}
