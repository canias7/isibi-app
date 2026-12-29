// GLOOPY'S HOST: ITS DOOR (2026-12-24). It listens on this machine only; the Cloudflare tunnel brings Coder's Worker to it.
// Every request must carry the Worker's signature (src/gloopy-link.mjs); one that does not is answered 401 and nothing
// else happens. What it can be asked:
//
//   any  /v1/<kind>/box/<path>   passed to the account's computer (its own key is added here), which is woken for it
//   GET  /v1/<kind>/status       whether that computer is awake, asleep or in line; never wakes it
//   POST /v1/<kind>/renew        { do: "update" | "recover" | "reset" | "rest" (asleep at once, everything on it kept) }
//   POST /v1/erase               the account is gone: its computers, of every kind, their disks and every copy of them go too
//
// (<kind>: "gloopy" or "coder", config.machines. In a Coder computer's paths the chat comes first: /c/<chat>/state.)
//
// A look never wakes a computer: what container/machine-quiet.mjs lists is answered from here when it sleeps.
import http from "node:http";
import { quietOf } from "../container/machine-quiet.mjs";
import { readUpTo } from "./run.mjs";
import { checkAsk, checkAskHead, signAnswer, noncesSeen, TO_HOST } from "../src/gloopy-link.mjs";

export const BODY_MAX = 48 * 1024 * 1024;
// NO ACCOUNT TAKES THE WHOLE DOOR (2026-12-24): what is held in memory for requests and their answers, of one account and of all
// together, and how many requests an account has open. Over it, a request is told to come back; nothing is lost by that.
export const ACCOUNT_HELD = 160 * 1024 * 1024, ALL_HELD = 384 * 1024 * 1024, ACCOUNT_OPEN = 64;
/** What the Worker is told when a computer can't be had now. (It has its own words for people.) */
const WAITING = { full: "every computer is in use", starting: "the computer is starting", back: "the computer is on its way back", disk: "the host's disk is nearly full", accounts: "the host keeps no more computers", "not-allowed": "the host does not serve this account", error: "the computer did not start" };

/** What follows a computer that was just asked for (/health), as one step: its turn doesn't end between the two. */
const BEGUN = /\/(turn|warm)$/;
/** …and what asks for one, for a new job: a Mate's own /health, or that of one of Coder's chats. */
const forJob = (kind, path) => (kind === "gloopy" ? path === "/health" : /^\/c\/[a-z0-9-]+\/health$/.test(path));

/** The bytes held and requests open now, by account. */
function doorRoom() {
  const of = new Map(); let all = 0;
  return {
    enter(who) {
      const a = of.get(who) || { open: 0, held: 0 }; if (a.open >= ACCOUNT_OPEN) return null;
      a.open++; of.set(who, a);
      let mine = 0, over = false;
      return {
        take(n) { if (a.held + n > ACCOUNT_HELD || all + n > ALL_HELD) return false; a.held += n; all += n; mine += n; return true; },
        leave() { if (over) return; over = true; a.held -= mine; all -= mine; if (!--a.open) of.delete(who); },
      };
    },
  };
}

export function makeServer({ pool, secret, now = Date.now, started = Date.now(), log = () => {}, fetchFn = fetch, boxMs = 95_000 }) {
  const seen = noncesSeen(), room = doorRoom(), born = performance.now();
  // (By a clock nobody sets: when this machine's own was ahead at the start and is put right, `started` would refuse everything for hours.)
  const since = () => Math.min(started, now() - (performance.now() - born));
  return http.createServer(async (req, res) => {
    let nonce = "", mine = null;
    const plain = (status, obj) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
    const say = async (status, obj, state = "host") => { const body = Buffer.from(JSON.stringify(obj)); res.writeHead(status, { "content-type": "application/json", ...(await signAnswer(secret, TO_HOST, { nonce, status, state, body })) }); res.end(body); };
    try {
      if (req.method === "GET" && req.url === "/health") return plain(200, { ok: true });
      // (Whose it is first, from the signed headers alone: a stranger who finds this address can't make the host keep anything.)
      const head = await checkAskHead(secret, TO_HOST, { method: req.method, path: req.url, headers: req.headers });
      if (!head.ok) { log("refused a request (" + head.why + ")"); res.on("finish", () => req.destroy()); return plain(401, { error: "not allowed", why: "signature" }); }
      mine = room.enter(head.account);
      if (!mine) { nonce = head.nonce; res.on("finish", () => req.destroy()); return await say(503, { waiting: true, why: "error", error: "too many requests at once" }, "waiting"); }
      const body = await readUpTo(req, BODY_MAX, mine.take);
      if (!body) { plain(413, { error: "too large" }); return req.destroy(); }
      const c = await checkAsk(secret, TO_HOST, { method: req.method, path: req.url, headers: req.headers, body }, { now: now(), seen, notBefore: since() });
      if (!c.ok) { log("refused a request (" + c.why + ")"); return plain(401, { error: "not allowed", why: c.why === "clock" ? "clock" : "signature", ...(c.why === "clock" ? { now: now() } : {}) }); }
      nonce = c.nonce;
      if (!c.account) return await say(400, { error: "no account" });
      const u = new URL(req.url, "http://host");
      if (u.pathname === "/v1/erase" && req.method === "POST") { const r = await pool.eraseAccount(c.account); log("an account's computers were erased: " + r.ok); return await say(r.ok ? 200 : 409, r); }
      const at = /^\/v1\/([a-z]{2,20})\/(status|renew|box)(\/.*)?$/.exec(u.pathname);
      if (!at || (at[2] === "box") !== !!at[3]) return await say(404, { error: "not found" });
      const id = at[1] === "gloopy" ? c.account : c.account + ":" + at[1];
      if (at[2] === "status" && req.method === "GET") return await say(200, { ok: true, ...pool.look(id) });
      if (at[2] === "renew" && req.method === "POST") { let how = ""; try { how = String(JSON.parse(body.toString()).do || "").slice(0, 20); } catch { /* no such thing to do */ } log((how || "nothing") + " asked for a computer"); const r = await (how === "rest" ? pool.rest(id) : pool.renew(id, how)); return await say(r.ok ? 200 : 409, r); }
      if (at[2] !== "box") return await say(404, { error: "not found" });

      const path = at[3], quiet = quietOf(req.method, path);
      let box = quiet ? pool.peek(id) : await pool.get(id, { begun: BEGUN.test(path), job: forJob(at[1], path) });
      if (quiet && !box) return await say(200, quiet(u), "asleep");
      if (!quiet && !box.ok) { if (box.say) log("a computer could not be given: " + box.say); return await say(503, { waiting: true, why: box.why, ...(box.place ? { place: box.place, of: box.of || box.place } : {}), ...(box.turn ? { turn: true } : {}), error: WAITING[box.why] || "no computer" }, "waiting"); }
      try {
        const headers = { "x-coder-key": box.key };
        for (const k of ["content-type", "accept"]) if (req.headers[k]) headers[k] = req.headers[k];
        const gone = new AbortController(); res.on("close", () => gone.abort()); if (res.destroyed) gone.abort(); // (gone while the computer woke: nothing is begun for nobody)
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
          for await (const part of r.body) { if (res.destroyed) break; if (!res.write(part)) await new Promise((ok) => { res.once("drain", ok); res.once("close", ok); }); }
          return res.end();
        }
        const out = await readUpTo(r.body, BODY_MAX, mine.take);
        if (!out) { log("a computer's answer was too long"); return await say(502, { error: "the computer's answer is too long" }); }
        res.writeHead(r.status, { "content-type": type, ...(await signAnswer(secret, TO_HOST, { nonce, status: r.status, state: "box", body: out })) });
        return res.end(out);
      } finally { if (box.end) box.end(); }
    } catch (e) {
      log("a request failed: " + String((e && e.message) || e).slice(0, 200));
      if (!res.headersSent) { if (nonce) await say(500, { error: "the host had a problem" }).catch(() => {}); else plain(500, { error: "the host had a problem" }); } else res.end();
    } finally { if (mine) mine.leave(); }
  });
}
