// THE TERMINAL OF A CLOUD CHAT (2026-12-25): a real shell in the chat's own folder on the cloud computer, for the person, as the
// desktop app's Terminal pane is for a local chat (desktop/desk.js). It runs exactly where Coder's commands run: as the same user, in
// the same admin sandbox and sealed network room, with the same variables (server.mjs termWalls); nothing here is any wall of its own.
//
//   open    a shell (one id from the page, so a second press of the same tab finds the first); at most TERM_MAX at a time
//   input   what was typed, once each (`from`, `seq`: sent again after a lost answer, it is not typed twice)
//   resize, close, list
//   stream  what the shells print, as server-sent events, each from the place the page has (`at`), so a page that was reloaded or lost
//           its line gets what it missed. It ends after a while and the page asks again: no request to a computer lasts for ever.
//
// WHAT IS TYPED IS NEVER WRITTEN DOWN: not in a log, not in a file, not in an error.
//
// AN OPEN TERMINAL DOESN'T KEEP THE COMPUTER AWAKE FOR EVER: one where nothing runs is closed after half an hour without typing, and one
// where something runs after two hours without typing. (Time the computer slept is not counted.)
import { randomBytes } from "node:crypto";
import { StringDecoder } from "node:string_decoder";

export const TERM_ID = /^[a-z0-9-]{6,60}$/;
export const TERM_MAX = 6, TERM_KEEP = 400_000, INPUT_MAX = 256 * 1024;
export const TERM_IDLE_MS = 30 * 60 * 1000, TERM_LONG_MS = 2 * 60 * 60 * 1000, STREAM_MS = 75_000;
const SWEEP_MS = 15_000, FLOOD = 2_000_000;

/** Every terminal of this service's, by id. Read by server.mjs too: they are kept at a turn's end, and paused with everything else. */
export const TERMS = new Map();
export const termsOn = (terms = TERMS) => [...terms.values()].filter((x) => !x.end);

/**
 * THE TERMINAL ITSELF: python opens it and starts the shell in it, as the AI's user, inside the walls. What goes in and out is in frames,
 * a letter and a length each: in, `i` typed and `r` a new size; out, `o` printed, `b` whether something runs in it, `x` its exit code.
 * With its input closed (this service ended), the shell gets a hang-up.
 */
export const PTY = `
import os,sys,pty,fcntl,termios,struct,select,signal
cols,rows=int(sys.argv[1]),int(sys.argv[2]); shell=sys.argv[3]
def size(fd,c,r): fcntl.ioctl(fd,termios.TIOCSWINSZ,struct.pack('HHHH',r,c,0,0))
m,s=pty.openpty(); size(s,cols,rows)
pid=os.fork()
if pid==0:
  os.setsid(); fcntl.ioctl(s,termios.TIOCSCTTY,0)
  for f in (0,1,2): os.dup2(s,f)
  os.closerange(3,256)
  for g in (signal.SIGPIPE,signal.SIGINT,signal.SIGQUIT,signal.SIGTERM,signal.SIGHUP): signal.signal(g,signal.SIG_DFL)
  try: os.execvp(shell,[shell,'-i'])
  except OSError as e: os.write(2,('The shell could not start: '+str(e)+'\\r\\n').encode()); os._exit(127)
os.close(s); os.set_blocking(m,False)
def put(k,d):
  d=k+struct.pack('>I',len(d))+d
  while d: d=d[os.write(1,d):]
buf=b''; todo=b''; busy=None; open_=True
while True:
  r,w,_=select.select([m]+([0] if open_ and len(todo)<1<<20 else []),[m] if todo else [],[],1)
  if m in r:
    try: d=os.read(m,65536)
    except BlockingIOError: d=None
    except OSError: d=b''
    if d==b'': break
    if d: put(b'o',d)
  if m in w:
    try: todo=todo[os.write(m,todo[:4096]):]
    except BlockingIOError: pass
    except OSError: break
  if 0 in r:
    d=os.read(0,65536)
    if not d:
      open_=False
      try: os.killpg(os.tcgetpgrp(m),signal.SIGHUP)
      except OSError: pass
      try: os.killpg(pid,signal.SIGHUP)
      except OSError: pass
    buf+=d
    while len(buf)>=5:
      n=struct.unpack('>I',buf[1:5])[0]
      if len(buf)<5+n: break
      k,v,buf=buf[:1],buf[5:5+n],buf[5+n:]
      if k==b'i': todo+=v
      elif k==b'r': size(m,*struct.unpack('>HH',v))
  try: b=os.tcgetpgrp(m)!=pid
  except OSError: b=False
  if b!=busy: busy=b; put(b'b',b'1' if b else b'0')
code=0
try:
  _,st=os.waitpid(pid,0); code=os.waitstatus_to_exitcode(st)
except OSError: pass
put(b'x',str(code).encode())
`;
const quote = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
/** The command line that is run inside the walls. */
export const ptyCommand = (cols, rows, shell) => "exec /usr/bin/python3 -I -S -c " + quote(PTY) + " " + cols + " " + rows + " " + quote(shell);

const sizeOf = (n, least, most, or) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.min(most, Math.max(least, Math.floor(Number(n)))) : or);
const frame = (k, d) => { const h = Buffer.alloc(5); h.write(k, 0, "latin1"); h.writeUInt32BE(d.length, 1); return Buffer.concat([h, d]); };

/**
 * `start(project, body, command)`: runs the command inside the chat's walls → { child, box, mark } or { why }.
 * `stop(term, hard)`: ends it and all it started.
 */
export function makeTerms({ start, stop, terms = TERMS, now = Date.now, keep = TERM_KEEP, idleMs = TERM_IDLE_MS, longMs = TERM_LONG_MS, sweepMs = SWEEP_MS, streamMs = STREAM_MS }) {
  const me = Symbol("service"); // (more than one service in one program: the tests)
  const run = randomBytes(6).toString("hex"); // (which start of this service it is: a terminal missing from the same one was closed, not lost)
  const hear = new Set(); // (the open streams: called when something is new)
  let told = null;
  const news = () => { if (told) return; told = setTimeout(() => { told = null; for (const f of [...hear]) f(); }, 12); };
  const row = (x) => ({ id: x.id, n: x.n, at: x.off + x.buf.length, busy: x.busy, ...(x.end ? { end: x.end } : {}) });
  const of = (project) => [...terms.values()].filter((x) => x.project === project && x.me === me).sort((a, b) => a.n - b.n);
  const list = (project) => ({ ok: true, run, terms: of(project).map(row) });
  const mine = (project, id) => { const x = terms.get(String(id || "")); return x && x.project === project && x.me === me ? x : null; };

  function ended(x, code, why = "") {
    if (x.end) return;
    x.end = { code, ...(x.why || why ? { why: x.why || why } : {}) }; x.busy = false; x.endedAt = now();
    news();
  }
  function heard(x, k, d) {
    if (k === "o") { const s = x.text.write(d); x.buf += s; if (x.buf.length > keep) { let cut = x.buf.length - keep; const c = x.buf.charCodeAt(cut); if (c >= 0xdc00 && c <= 0xdfff) cut++; x.off += cut; x.buf = x.buf.slice(cut); } news(); }
    else if (k === "b") { x.busy = d.toString() === "1"; news(); }
    else if (k === "x") ended(x, Number(d.toString()) || 0);
  }

  async function open(project, body = {}) {
    const id = String(body.id || "");
    if (!TERM_ID.test(id)) return { ok: false, why: "bad terminal" };
    const cols = sizeOf(body.cols, 10, 500, 80), rows = sizeOf(body.rows, 4, 300, 24);
    const was = terms.get(id);
    if (was) { if (was.project !== project || was.me !== me) return { ok: false, why: "bad terminal" }; if (was.opening) await was.opening; return was.failed ? { ok: false, why: was.failed } : { ok: true, again: true, ...row(was) }; }
    if (of(project).filter((x) => !x.end).length >= TERM_MAX) return { ok: false, full: true, why: "This chat has " + TERM_MAX + " terminals open. Close one first." };
    const used = new Set(of(project).map((x) => x.n)); let n = 1; while (used.has(n)) n++;
    let ready; const x = { id, me, project, n, cols, rows, pid: 0, box: false, mark: "", child: null, buf: "", off: 0, text: new StringDecoder("utf8"), busy: false, idle: 0, at: now(), seqs: new Map(), end: null, opening: new Promise((ok) => { ready = ok; }) };
    terms.set(id, x);
    let got;
    try { got = await start(project, body, (shell) => ptyCommand(cols, rows, shell), x); } catch (e) { got = { why: String((e && e.message) || e).slice(0, 200) }; }
    if (!got || !got.child) { x.failed = (got && got.why) || "it did not start"; x.end = { code: 1 }; terms.delete(id); ready(); return { ok: false, why: x.failed }; }
    const p = got.child; Object.assign(x, { child: p, pid: p.pid || 0, box: !!got.box, mark: got.mark || "" });
    let bits = Buffer.alloc(0), lately = 0, from = now(), wrong = "", first;
    const said = new Promise((ok) => { first = ok; });
    p.stdout.on("data", (d) => {
      bits = bits.length ? Buffer.concat([bits, d]) : d;
      while (bits.length >= 5) { const len = bits.readUInt32BE(1); if (bits.length < 5 + len) break; heard(x, String.fromCharCode(bits[0]), bits.subarray(5, 5 + len)); bits = bits.subarray(5 + len); }
      first(true);
      // (A program that prints without end gets the time to print it, not this service's.)
      if (now() - from > 1000) { from = now(); lately = 0; }
      lately += d.length; if (lately > FLOOD) { lately = 0; p.stdout.pause(); setTimeout(() => p.stdout.resume(), 400); }
    });
    // (Only until it has started: nothing a shell prints goes there. Never logged.)
    p.stderr.on("data", (d) => { if (wrong.length < 400) wrong += d; });
    p.stdin.on("error", () => {}); p.on("error", (e) => { wrong = wrong || String(e.message); first(false); ended(x, 1); });
    p.on("close", (code) => { first(false); ended(x, code === null ? 1 : code, x.why || "stopped"); });
    const up = await Promise.race([said, new Promise((ok) => setTimeout(ok, 20_000, false))]);
    if (!up) { x.failed = wrong.trim().split("\n")[0].slice(0, 200) || "the shell did not answer"; if (!x.end) stop(x, true); terms.delete(id); ready(); return { ok: false, why: x.failed }; }
    x.opening = null; ready(); news();
    return { ok: true, ...row(x) };
  }

  function input(project, body = {}) {
    const x = mine(project, body.id); if (!x || x.end || !x.child) return { ok: false, gone: true, run };
    const from = String(body.from || "").slice(0, 40), seq = Number(body.seq);
    if (from && Number.isInteger(seq)) { if (seq <= (x.seqs.get(from) || 0)) return { ok: true, again: true }; x.seqs.delete(from); x.seqs.set(from, seq); while (x.seqs.size > 20) x.seqs.delete(x.seqs.keys().next().value); }
    const d = Buffer.from(String(body.data ?? ""), "utf8"); if (d.length > INPUT_MAX) return { ok: false, why: "too much at once" };
    x.idle = 0; if (d.length) x.child.stdin.write(frame("i", d));
    return { ok: true };
  }
  function resize(project, body = {}) {
    const x = mine(project, body.id); if (!x || x.end || !x.child) return { ok: false, gone: true };
    const c = sizeOf(body.cols, 10, 500, x.cols), r = sizeOf(body.rows, 4, 300, x.rows);
    if (c !== x.cols || r !== x.rows) { x.cols = c; x.rows = r; const d = Buffer.alloc(4); d.writeUInt16BE(c, 0); d.writeUInt16BE(r, 2); x.child.stdin.write(frame("r", d)); }
    return { ok: true };
  }
  function close(project, body = {}) {
    const x = mine(project, body.id); if (!x) return { ok: true, stopped: false };
    terms.delete(x.id); if (!x.end) { x.why = "closed"; stop(x, false); } news();
    return { ok: true, stopped: true };
  }

  /** What the shells print, to one page. `at`: "<id>.<place>,…" what it has. */
  function stream(project, res, { at = "", ms = streamMs } = {}) {
    const has = new Map(String(at).split(",").map((s) => s.split(".")).filter(([id, n]) => TERM_ID.test(id || "") && /^\d{1,15}$/.test(n || "")).map(([id, n]) => [id, Number(n)]));
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-coder-machine": "1" });
    let rows = "", full = false, over = false;
    const say = (o) => { if (!res.write("data: " + JSON.stringify(o) + "\n\n")) full = true; };
    const flush = () => {
      if (over || full) return;
      const l = of(project).filter((x) => !x.opening), now1 = JSON.stringify(l.map((x) => [x.id, x.n, x.end, x.busy]));
      if (now1 !== rows) { rows = now1; say({ list: l.map(row), run }); }
      for (const x of l) {
        if (full) return;
        let from = has.has(x.id) ? has.get(x.id) : 0; const end = x.off + x.buf.length;
        // (What it has is gone from what is kept, or is another shell's: drawn afresh.)
        // (And one the page has no place for: whatever it shows of it is drawn afresh, never a second time under the first.)
        const again = from < x.off || from > end || !has.has(x.id); if (again) from = x.off;
        if (from === end && !again) continue;
        has.set(x.id, end); say({ id: x.id, at: end, data: x.buf.slice(from - x.off), ...(again ? { fresh: true } : {}) });
      }
    };
    const stopIt = () => { if (over) return; over = true; hear.delete(flush); clearInterval(beat); clearTimeout(until); };
    const beat = setInterval(() => { if (!full) res.write(": .\n\n"); }, 15_000);
    const until = setTimeout(() => { if (over) return; stopIt(); res.end("data: {\"again\":true}\n\n"); }, Math.max(0, Math.min(streamMs, Number(ms) || streamMs)));
    res.on("drain", () => { full = false; flush(); }); res.on("close", stopIt); res.on("error", stopIt);
    hear.add(flush); flush();
  }

  // (By its own clock's steps, so the time a computer slept is not counted.)
  function sweep(step = sweepMs) {
    for (const x of [...terms.values()].filter((y) => y.me === me)) {
      if (x.end) { if (now() - x.endedAt > 60 * 60 * 1000) terms.delete(x.id); continue; }
      if (x.opening) continue;
      x.idle += step;
      if (x.idle >= (x.busy ? longMs : idleMs)) { x.why = "idle"; stop(x, false); }
    }
  }
  const timer = setInterval(sweep, sweepMs); timer.unref?.();
  return { me, open, input, resize, close, list, stream, sweep, any: (project) => of(project).some((x) => !x.end), end: () => { clearInterval(timer); for (const x of [...terms.values()].filter((y) => y.me === me)) { terms.delete(x.id); if (!x.end) stop(x, true); } } };
}
