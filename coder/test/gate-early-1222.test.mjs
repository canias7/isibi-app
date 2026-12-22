// A FETCH THROUGH CODER'S NETWORK GATE WHOSE TLS ANSWER COMES EARLY (2026-12-22). Node 22.24 and 24.24 end a request with
// "socket hang up" when its connection already has something to read before the request is on it; the site's part of the TLS
// handshake did that to about one web_fetch in four. Here the timing is forced: this process does nothing for a moment right
// after TLS starts, so the answer is always there first. The site and the gate run in a process of their own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import tls from "node:tls";
import net from "node:net";
import { gateStream } from "../container/coder-gatestream.mjs";
import { requestOnce } from "../container/coder-webfetch.mjs";

const FIX = new URL("./fixtures/web-ai/", import.meta.url);
const SITE = `
const https = require("node:https"), http = require("node:http"), net = require("node:net"), fs = require("node:fs");
const [key, cert] = process.argv.slice(1).map((f) => fs.readFileSync(f));
const site = https.createServer({ key, cert }, (q, r) => { r.writeHead(200, { "content-type": "text/plain" }); r.end("PAGE " + q.url); });
site.listen(0, "127.0.0.1", () => {
  const gate = http.createServer();
  gate.on("connect", (q, s, h) => { const up = net.connect(site.address().port, "127.0.0.1", () => { s.write("HTTP/1.1 200 Connection Established\\r\\n\\r\\n"); up.write(h); up.pipe(s); s.pipe(up); }); up.on("error", () => s.destroy()); s.on("error", () => up.destroy()); });
  gate.listen(0, "127.0.0.1", () => console.log(gate.address().port));
});`;

test("GE1 web_fetch through the gate: the site's TLS answer already there before the request is on the connection is no 'socket hang up'", { timeout: 60_000 }, async () => {
  const path = (f) => new URL(f, FIX);
  const { fileURLToPath } = await import("node:url");
  const kid = spawn(process.execPath, ["-e", SITE, fileURLToPath(path("site.key")), fileURLToPath(path("site.pem"))], { stdio: ["ignore", "pipe", "inherit"] });
  const connect = tls.connect;
  try {
    const port = await new Promise((ok, no) => { kid.stdout.once("data", (d) => ok(Number(String(d).trim()))); kid.once("exit", () => no(new Error("the test's site ended"))); });
    let waits = 0;
    tls.connect = (o, ...rest) => {
      const t = connect({ ...o, ca: readFileSync(path("ca.pem")) }, ...rest);
      waits++;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60);
      return t;
    };
    for (let i = 0; i < 8; i++) {
      const r = await requestOnce("https://webtest.example/p" + i, { proxy: "http://127.0.0.1:" + port });
      assert.equal(r.status, 200);
      assert.equal(String(r.body), "PAGE /p" + i);
    }
    assert.equal(waits, 8, "each went over TLS through the gate");
  } finally { tls.connect = connect; kid.kill(); }
});

test("GE2 no request in Coder's agent puts TLS straight on a gate's connection (http hooks go the same way as web_fetch)", () => {
  for (const f of ["coder-webfetch.mjs", "coder-tools.mjs"]) assert.doesNotMatch(readFileSync(new URL("../container/" + f, import.meta.url), "utf8"), /tls\.connect\(\{ socket: sock,/, f);
});

test("GE3 a connection that closes right after its answer: all of the answer is read, then the end; no 'operation was aborted'", { timeout: 60_000 }, async () => {
  const SIZE = 5_000_000;
  const srv = net.createServer((s) => { s.on("error", () => {}); s.once("data", () => { s.write(Buffer.alloc(SIZE, 97)); s.end(); }); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    for (let i = 0; i < 10; i++) {
      const n = await new Promise((ok, no) => {
        const s = net.connect(srv.address().port, "127.0.0.1", () => { const d = gateStream(s); let got = 0; d.on("data", (c) => { got += c.length; }); d.on("error", no); d.on("end", () => ok(got)); d.write("x"); });
        s.on("error", no);
      });
      assert.equal(n, SIZE);
    }
  } finally { srv.close(); }
});
