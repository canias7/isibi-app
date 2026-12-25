// ONE CHAT'S MACHINE SERVICE WITH ITS FOLDER, for the terminal's tests: `read` is the stream, read for a while: what each terminal said.
import http from "node:http";
import { mkdtempSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../../container/server.mjs";

export async function machine(t, chats = ["chat-one"]) {
  const d = () => realpathSync(mkdtempSync(join(tmpdir(), "ct-")));
  const root = d(); for (const c of chats) mkdirSync(join(root, c));
  const app = createApp({ root, gitRoot: d(), memRoot: d(), bgRoot: d(), proxyDir: d(), send: async () => { throw new Error("no model"); } });
  const s = http.createServer(app); await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  t.after(() => { app.closeAll(); s.closeAllConnections(); s.close(); });
  const url = "http://127.0.0.1:" + s.address().port;
  const post = (p, body) => fetch(url + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "chat-one", ...body }) }).then((r) => r.json());
  /** The stream, read for a while: what each terminal said. */
  const read = async (at = "", ms = 400, project = "chat-one") => {
    const r = await fetch(url + "/term/stream?project=" + project + "&ms=" + ms + "&at=" + at); const out = { text: {}, at: {}, list: null, all: [] };
    for (const l of (await r.text()).split("\n\n")) { if (!l.startsWith("data: ")) continue; const e = JSON.parse(l.slice(6)); out.all.push(e); if (e.list) out.list = e.list; if (e.id) { out.text[e.id] = (e.fresh ? "" : out.text[e.id] || "") + e.data; out.at[e.id] = e.at; } }
    return out;
  };
  return { root, url, post, read, get: (p) => fetch(url + p).then((r) => r.json()) };
}
