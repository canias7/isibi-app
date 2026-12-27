// Mate's real browser on small pages of a test's own server (2026-12-26): mate-tools-B-1226 and mate-tools-B2-1226.
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeBrowserHub } from "../../container/gloopy-browser.mjs";

const PAGES = {
  "/long": "<title>Long</title><header style='position:sticky;top:0'><button>Menu</button></header>" + Array.from({ length: 1500 }, (_, i) => "<p style='height:60px'>Row " + i + " <button onclick=\"document.title='hit " + i + "'\">Pick " + i + "</button></p>").join(""),
  "/hang": "<title>Hang</title><button onclick='setTimeout(() => { for (;;); }, 50)'>Freeze</button>",
  "/form": "<title>Form</title><label>Country <select><option value=fr>France<option value=pt>Portugal<option disabled>Mars</select></label><label>Many <select multiple><option>A<option>B<option>C</select></label><label>Max <input maxlength=5></label><label>Off <input disabled></label><label>Day <input type=date></label><label>Num <input type=number></label>",
  "/opener": "<title>Opener</title><a href=/file target=_blank>Paper</a><button onclick=\"window.open('/pop')\">Open window</button>",
  "/openers": "<title>Openers</title><button onclick=\"window.open('/pop0')\">w0</button><button onclick=\"window.open('/pop40')\">w40</button><button onclick=\"window.open('/pop700')\">w700</button><button onclick=\"window.open('/pop1100')\">w1100</button>",
  ...Object.fromEntries([0, 40, 700, 1100].map((n) => ["/pop" + n, "<title>Pop</title><button onmousedown='setTimeout(() => window.close(), " + n + ")'>Close me</button>"])),
  "/pop": "<title>Pop</title><button onclick='window.close()'>Close me</button>",
  "/app": "<title>App</title><style>body{margin:0;overflow:hidden}nav{height:60px}main{height:700px;overflow:auto}</style><nav>Bar <button>Home</button></nav><main>" + "<p>line</p>".repeat(200) + "</main>",
  "/away": "<title>Away</title><button onclick=\"location.href='/never'\">Go</button>",
  "/alerts": "<title>Alerts</title><button onclick='for (let i = 0; i < 30; i++) alert(\"n\" + i)'>Storm</button>",
};
export async function withBrowser(fn, pages = {}) {
  const srv = http.createServer((q, s) => {
    if (q.url === "/file") { s.writeHead(200, { "content-disposition": "attachment; filename=paper.pdf" }); return s.end("PDF"); }
    if (q.url === "/gone") { s.writeHead(404, { "content-type": "text/html" }); return s.end(""); }
    if (q.url === "/never") return; // (no answer, ever)
    if (q.url === "/reset") return q.socket.destroy();
    s.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (q.url === "/half") return s.write("<title>Half</title><button>Already here</button>" + " ".repeat(2000)); // (and never the rest)
    s.end(pages[q.url.split("?")[0]] || PAGES[q.url] || "<title>None</title>");
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = "http://127.0.0.1:" + srv.address().port, root = mkdtempSync(join(tmpdir(), "mtb-")), dir = join(root, "browser"), hub = makeBrowserHub({ dir });
  let last = "";
  const act = async (a, lane = 0, o) => { const r = await hub.act(a, lane, o); last = r.text; return r; };
  const ref = (n) => { const m = new RegExp('"' + n + '"[^\\n]*\\[ref=([a-z0-9]+)\\]').exec(last); assert.ok(m, "no " + n + " in:\n" + last.slice(0, 800)); return m[1]; };
  try { await fn({ act, ref, hub, dir, base, open: (p, lane) => act({ action: "open", url: base + p }, lane) }); }
  finally { srv.closeAllConnections(); srv.close(); spawnSync("pkill", ["-9", "-f", dir]); try { rmSync(root, { recursive: true, force: true }); } catch { /* the browser is still closing: a temp folder */ } }
}
