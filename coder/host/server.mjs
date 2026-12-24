// GLOOPY'S HOST: ITS DOOR (2026-12-24). It listens on this machine only; the Cloudflare tunnel brings Coder's Worker to it.
// Every request must carry the Worker's signature (src/gloopy-link.mjs); one that does not is answered 401 and nothing
// else happens. What it can be asked:
//
//   any  /v1/gloopy/box/<path>   passed to the account's computer (its own key is added here), which is woken for it
//   GET  /v1/gloopy/status       whether that computer is awake, asleep or in line; never wakes it
//   POST /v1/gloopy/renew        { do: "update" | "recover" | "reset" }
//   POST /v1/erase               the account is gone: its computers, of every kind, and their disks go too
//
// ("gloopy" is the kind of computer: config.machines.)
//
// A look never wakes a computer: QUIET below is answered from here when it sleeps.
import http from "node:http";
import { checkAsk, signAnswer, noncesSeen, TO_HOST } from "../src/gloopy-link.mjs";

export const BODY_MAX = 48 * 1024 * 1024;
/** What is asked often, or only to look: when the computer sleeps, this is the answer; it stays asleep. */
export const QUIET = Object.freeze({
  "GET /state": (u) => ({ running: false, events: [], next: Math.max(0, Number(u.searchParams.get("since")) || 0), asleep: true }),
  "GET /busy": () => ({ busy: false, working: 0, unsaved: 0, asleep: true }),
  "GET /bgstate": () => ({ running: false, background: [], asleep: true }),
  "GET /gloopy/screen": () => ({ asleep: true }),
  "POST /stop": () => ({ ok: true, running: false, asleep: true }),
  "POST /claim": () => ({ ok: false, asleep: true }),
  "POST /queue": () => ({ ok: false, asleep: true }),
  "POST /network": () => ({ ok: true, applied: false, asleep: true }),
  "POST /gloopy/route": () => ({ ok: true, route: false, asleep: true }),
});
/** What the Worker is told when a computer can't be had now. (It has its own words for people.) */
const WAITING = { full: "every computer is in use", starting: "the computer is starting", disk: "the host's disk is nearly full", accounts: "the host keeps no more computers", "not-allowed": "the host does not serve this account", error: "the computer did not start" };

export async function readBody(req, max = BODY_MAX) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) return null; parts.push(c); }
  return Buffer.concat(parts);
}

export function makeServer({ pool, secret, now = Date.now, started = Date.now(), log = () => {}, fetchFn = fetch, boxMs = 95_000 }) {
  const seen = noncesSeen();
  return http.createServer(async (req, res) => {
    let nonce = "";
    const plain = (status, obj) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
    const say = async (status, obj, state = "host") => { const body = Buffer.from(JSON.stringify(obj)); res.writeHead(status, { "content-type": "application/json", ...(await signAnswer(secret, TO_HOST, { nonce, status, state, body })) }); res.end(body); };
    try {
      if (req.method === "GET" && req.url === "/health") return plain(200, { ok: true });
      const body = await readBody(req);
      if (!body) { plain(413, { error: "too large" }); return req.destroy(); }
      const c = await checkAsk(secret, TO_HOST, { method: req.method, path: req.url, headers: req.headers, body }, { now: now(), seen, notBefore: started });
      if (!c.ok) { log("refused a request (" + c.why + ")"); return plain(401, { error: "not allowed", why: c.why === "clock" ? "clock" : "signature", ...(c.why === "clock" ? { now: now() } : {}) }); }
      nonce = c.nonce;
      if (!c.account) return await say(400, { error: "no account" });
      const u = new URL(req.url, "http://host");
      if (u.pathname === "/v1/erase" && req.method === "POST") { let r = { ok: true }; for (const id of pool.idsOf(c.account)) { const one = await pool.erase(id); if (!one.ok) r = one; } log("an account's computers were erased: " + r.ok); return await say(r.ok ? 200 : 409, r); }
      const at = /^\/v1\/([a-z]{2,20})\/(status|renew|box)(\/.*)?$/.exec(u.pathname);
      if (!at || (at[2] === "box") !== !!at[3]) return await say(404, { error: "not found" });
      const id = at[1] === "gloopy" ? c.account : c.account + ":" + at[1];
      if (at[2] === "status" && req.method === "GET") return await say(200, { ok: true, ...pool.look(id) });
      if (at[2] === "renew" && req.method === "POST") { const how = String((JSON.parse(body.toString() || "{}") || {}).do || ""); log(how + " asked for a computer"); const r = await pool.renew(id, how); return await say(r.ok ? 200 : 409, r); }
      if (at[2] !== "box") return await say(404, { error: "not found" });

      const path = at[3], quiet = QUIET[req.method + " " + path];
      let box = quiet ? pool.peek(id) : await pool.get(id);
      if (quiet && !box) return await say(200, quiet(u), "asleep");
      if (!quiet && !box.ok) { if (box.say) log("a computer could not be given: " + box.say); return await say(503, { waiting: true, why: box.why, ...(box.place ? { place: box.place } : {}), error: WAITING[box.why] || "no computer" }, "waiting"); }
      try {
        const headers = { "x-coder-key": box.key };
        for (const k of ["content-type", "accept"]) if (req.headers[k]) headers[k] = req.headers[k];
        const gone = new AbortController(); res.on("close", () => gone.abort());
        let r;
        try { r = await fetchFn(box.url + path + u.search, { method: req.method, headers, body: req.method === "GET" || req.method === "HEAD" ? undefined : body, redirect: "manual", signal: AbortSignal.any([gone.signal, AbortSignal.timeout(boxMs)]) }); }
        catch (e) {
          pool.sweep().catch(() => {}); // (is it still there?)
          if (quiet) return await say(200, quiet(u), "asleep");
          return await say(502, { error: "the computer did not answer" + (e.name === "TimeoutError" ? " in time" : "") });
        }
        const type = r.headers.get("content-type") || "application/octet-stream";
        if (/^text\/event-stream/.test(type)) {
          res.writeHead(r.status, { "content-type": type, "cache-control": "no-cache, no-transform", "x-accel-buffering": "no", ...(await signAnswer(secret, TO_HOST, { nonce, status: r.status, state: "stream", body: null })) });
          for await (const part of r.body) if (!res.write(part)) await new Promise((ok) => { res.once("drain", ok); res.once("close", ok); });
          return res.end();
        }
        const out = Buffer.from(await r.arrayBuffer());
        res.writeHead(r.status, { "content-type": type, ...(await signAnswer(secret, TO_HOST, { nonce, status: r.status, state: "box", body: out })) });
        return res.end(out);
      } finally { if (box.end) box.end(); }
    } catch (e) {
      log("a request failed: " + String((e && e.message) || e).slice(0, 200));
      if (!res.headersSent) { if (nonce) await say(500, { error: "the host had a problem" }).catch(() => {}); else plain(500, { error: "the host had a problem" }); } else res.end();
    }
  });
}
