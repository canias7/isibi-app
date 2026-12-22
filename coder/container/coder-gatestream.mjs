// TLS over a connection through Coder's network gate (web_fetch, http hooks, a page's title): coder-webfetch.mjs, coder-tools.mjs.
import { Duplex } from "node:stream";

/**
 * THE GATE'S CONNECTION, FOR TLS OVER IT: a stream around it, not the connection itself. Node 22.24 and 24.24 end a request
 * with "socket hang up" when its connection already has something to read before the request is on it (their guard for
 * connections used again); here that is only the site's part of the TLS handshake, come early: one fetch in four, 2026-12-22.
 */
export function gateStream(sock) {
  let ended = false;
  const over = () => { if (!ended) { ended = true; d.push(null); } };
  const d = new Duplex({
    read() { sock.resume(); },
    write(chunk, enc, cb) { sock.write(chunk, enc, cb); },
    final(cb) { sock.end(() => cb()); },
    destroy(e, cb) { ended = true; sock.destroy(); cb(e); },
  });
  sock.on("data", (chunk) => { if (!ended && !d.push(chunk)) sock.pause(); });
  // (A connection that closes ends the stream after what already came, as the connection itself would: Duplex.from ends it with
  // "The operation was aborted" instead, and what came is lost.)
  sock.on("end", over); sock.on("close", over);
  sock.on("error", (e) => d.destroy(e));
  return d;
}
