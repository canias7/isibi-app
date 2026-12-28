// THE THREE PHONES OF A TRIAL RUN (2026-12-28), each with the same few abilities: tap, hold, swipe, type, keysUp, keysDown, back, turn, dark,
// shot. iphone(): Apple's simulator; touches through WebDriverAgent (Apple's own test tool behind a small web door on this machine), pictures and
// video through simctl. android(): the emulator, through adb alone. browser(): Chromium at a phone's size, to try the walk before a run.
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { shell, IOS_UA, ANDROID_UA } from "../../test/fixtures/phone-shell.mjs";
import { phonePlugin } from "../../test/fixtures/phone-tools.mjs";
const run = promisify(execFile), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
import { PORT } from "./server.mjs";
export const APP = "dev.gofarther.app";
/** Where the page is on the glass: two touches that press nothing, and where the page felt them. */
async function measure(h, touch, a, b) {
  const feel = async (at) => { for (let i = 0; i < 5; i++) { await h.js("window.__trial.listen()"); await touch(...at); for (let k = 0; k < 15; k++) { const p = await h.js("window.__trial.heard()"); if (p) { await sleep(500); return p; } await sleep(100); } } throw new Error("a touch does not reach the page"); };
  const p = await feel(a), r = await feel(b), kx = (b[0] - a[0]) / (r[0] - p[0]), ky = (b[1] - a[1]) / (r[1] - p[1]);
  return (x, y) => [Math.round(a[0] + (x - p[0]) * kx), Math.round(a[1] + (y - p[1]) * ky)];
}
const typing = "document.documentElement.classList.contains('ph-keys') || (visualViewport.height < screen.height * 0.8 && innerWidth < 600)";
const keys = (h, up) => h.until((up ? "" : "!") + "(" + typing + ")", up ? "the keyboard is up" : "the keyboard is gone", 12000);

export async function browser(pw, { kind = "ios", width = 390, height = 844, top = 47, bottom = 34, port, keyboard = 336 } = {}) {
  const ios = kind === "ios", b = await pw.chromium.launch(), ctx = await b.newContext({ viewport: { width, height }, screen: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, serviceWorkers: "block", timezoneId: "America/New_York", userAgent: (ios ? IOS_UA : ANDROID_UA).replace(/GoFartherApp\/[\d.]+/, "GoFartherApp/1.2.0") });
  await ctx.route((u) => u.hostname !== "localhost", (r) => r.abort()); await ctx.addInitScript(shell({ push: false }) + phonePlugin());
  const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p); let up = false, land = false;
  const bars = () => cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: land ? { top: 0, bottom: ios ? 21 : 0, left: ios ? top : 0, right: ios ? top : 0 } : { top, bottom: up ? 0 : bottom } });
  const size = () => p.setViewportSize(land ? { width: height, height: width } : { width, height: up ? height - keyboard : height }).then(bars);
  // (A real phone's keyboard comes with the cursor and takes its room: so does this one.)
  const board = async () => { const on = await p.evaluate(() => { const a = document.activeElement; return !!a && a.matches("textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]), [contenteditable=true]"); }); if (on !== up && !land) { up = on; await size(); await sleep(150); if (on) await p.evaluate(() => { const a = document.activeElement; if (a && a.getBoundingClientRect().bottom > innerHeight) a.scrollIntoView({ block: "center" }); }); await sleep(150); } };
  await bars(); await p.goto("http://localhost:" + port + "/");
  const touch = async (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  const swipe = async (a, z) => { await touch("touchStart", [a]); for (let i = 1; i <= 8; i++) { await touch("touchMove", [[a[0] + (z[0] - a[0]) * i / 8, a[1] + (z[1] - a[1]) * i / 8]]); await sleep(20); } await touch("touchEnd", []); await sleep(250); };
  return {
    name: ios ? "iphone" : "android", kind, about: "a browser of " + width + " by " + height, page: p, ready: async () => {}, tap: async (x, y) => { await p.touchscreen.tap(x, y); await sleep(120); await board(); }, swipe,
    hold: async (at) => { await touch("touchStart", [at]); await sleep(750); await touch("touchEnd", []); }, type: async (t) => { await p.keyboard.type(t, { delay: 5 }); }, keysUp: board, keysDown: async () => { await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await board(); },
    back: async () => { if (ios) await swipe([4, 420], [240, 425]); else await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); }, turn: async (on) => { land = on; await size(); }, dark: async () => {},
    shot: (f) => p.screenshot({ path: f }), close: () => b.close(),
  };
}

export async function android({ out }) {
  const adb = async (...a) => (await run("adb", a, { maxBuffer: 64e6, timeout: 120000 })).stdout, sh = (...a) => adb("shell", ...a); let h = null, map = (x, y) => [x, y], film = null, parts = 0;
  const [w, hh] = /(\d+)x(\d+)\s*$/.exec((await sh("wm", "size")).trim()).slice(1).map(Number);
  // (Android records three minutes at most: one piece after the other, put together at the end.)
  const reel = async () => { while (film && !film.over) { film.now = spawn("adb", ["shell", "screenrecord", "--bit-rate", "3000000", "--time-limit", "170", "/sdcard/trial-" + String(++parts).padStart(2, "0") + ".mp4"], { stdio: "ignore" }); const t = Date.now(); await new Promise((r) => film.now.on("exit", r)); if (Date.now() - t < 2000) await sleep(2000); } };
  const up = async () => / mInputShown=true| mImeWindowVis=[^0]/.test(" " + (await sh("dumpsys", "input_method")).split("\n").filter((l) => /mInputShown=|mImeWindowVis=/.test(l)).map((l) => l.trim()).join(" "));
  const tap = async (x, y) => { await sh("input", "tap", ...map(x, y).map(String)); };
  // (The page's own address on the phone is this machine's.)
  await adb("reverse", "tcp:" + PORT, "tcp:" + PORT); await sh("am", "force-stop", APP); await sh("am", "start", "-W", "-n", APP + "/.MainActivity");
  const me = {
    name: "android", kind: "android", about: "Android " + (await sh("getprop", "ro.build.version.release")).trim() + ", " + w + " by " + hh, tap,
    ready: async (x) => { h = x; map = await measure(h, (a, b) => sh("input", "tap", String(a), String(b)), [Math.round(w * 0.3), Math.round(hh * 0.35)], [Math.round(w * 0.7), Math.round(hh * 0.65)]); },
    swipe: async (a, b) => { await sh("input", "swipe", ...map(...a).map(String), ...map(...b).map(String), "300"); }, hold: async (at) => { const p = map(...at).map(String); await sh("input", "swipe", ...p, ...p, "800"); },
    type: async (t) => { for (const word of t.split(/(?<= )/)) await sh("input text '" + word.replace(/ /g, "%s").replace(/[^\w@.,?!%-]/g, "") + "'"); }, keysUp: () => keys(h, true), keysDown: async () => { if (!(await up())) return; await sleep(1200); /* already closing by itself after a send: Back would leave the chat */ if (await up()) await sh("input", "keyevent", "4"); await keys(h, false); },
    back: async () => { await sh("input", "keyevent", "4"); }, turn: async (on) => { await sh("settings", "put", "system", "accelerometer_rotation", "0"); await sh("settings", "put", "system", "user_rotation", on ? "1" : "0"); },
    dark: async (on) => { await sh("cmd", "uimode", "night", on ? "yes" : "no"); }, bigText: async (on) => { await sh("settings", "put", "system", "font_scale", on ? "1.3" : "1.0"); },
    shot: async (f) => { const { stdout } = await run("adb", ["exec-out", "screencap", "-p"], { encoding: "buffer", maxBuffer: 64e6, timeout: 60000 }); if (stdout.length < 1000) throw new Error("an empty picture"); writeFileSync(f, stdout); },
    film: () => { film = { over: false, now: null }; film.done = reel(); },
    cut: async () => {
      if (!film) return; film.over = true; await sh("pkill", "-INT", "screenrecord").catch(() => {}); await Promise.race([film.done, sleep(15000)]); await sleep(1500); const got = [];
      for (let i = 1; i <= parts; i++) { const f = "trial-" + String(i).padStart(2, "0") + ".mp4"; await adb("pull", "/sdcard/" + f, path.join(out, f)).then(() => got.push(f), () => {}); }
      if (!got.length) return; writeFileSync(path.join(out, "parts.txt"), got.map((f) => "file '" + f + "'\n").join(""));
      await run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(out, "parts.txt"), "-c", "copy", path.join(out, "android.mp4")]).then(() => { for (const f of got) rmSync(path.join(out, f), { force: true }); }, (e) => console.log("The video stays in pieces: " + String(e.message).slice(0, 200))); rmSync(path.join(out, "parts.txt"), { force: true });
    },
    close: async () => {},
  };
  return me;
}

export async function iphone({ out, udid, wda = "http://127.0.0.1:8100" }) {
  const sim = (...a) => run("xcrun", ["simctl", ...a], { maxBuffer: 16e6, timeout: 120000 }); let h = null, sid = "", map = (x, y) => [x, y], film = null, land = false;
  const ask = async (p, body, method = "POST") => { const r = await fetch(wda + p, { method, headers: { "content-type": "application/json" }, ...(method === "GET" ? {} : { body: JSON.stringify(body || {}) }), signal: AbortSignal.timeout(60000) }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error("the phone refused " + p + ": " + String((d.value && d.value.message) || r.status).slice(0, 200)); return d; };
  const act = (p, body) => ask("/session/" + sid + p, body);
  await sim("launch", "--terminate-running-process", udid, APP);
  // (The app is open: it is joined, not started again. A question of the phone's own, notifications for one, is answered No.)
  const s = await ask("/session", { capabilities: { alwaysMatch: { bundleId: APP, forceAppLaunch: false, shouldTerminateApp: false, shouldWaitForQuiescence: false } } }); sid = s.sessionId || s.value.sessionId;
  await act("/appium/settings", { settings: { waitForIdleTimeout: 0, animationCoolOffTimeout: 0, defaultAlertAction: "dismiss", keyboardAutocorrection: false, keyboardPrediction: false } }).catch(() => {});
  const size = (await ask("/session/" + sid + "/window/size", null, "GET")).value, touch = (x, y) => act("/wda/tap", { x, y });
  const drag = (a, b, d) => act("/wda/dragfromtoforduration", { fromX: a[0], fromY: a[1], toX: b[0], toY: b[1], duration: d });
  return {
    name: "iphone", kind: "ios", about: size.width + " by " + size.height, ready: async (x) => { h = x; map = await measure(h, touch, [Math.round(size.width * 0.3), Math.round(size.height * 0.35)], [Math.round(size.width * 0.7), Math.round(size.height * 0.65)]); },
    tap: (x, y) => touch(...map(x, y)), swipe: (a, b) => drag(map(...a), map(...b), 0.05), hold: (at) => act("/wda/touchAndHold", { x: map(...at)[0], y: map(...at)[1], duration: 0.8 }), type: (t) => act("/wda/keys", { value: [...t] }), keysUp: () => keys(h, true),
    // (An iPhone's keyboard has no key that closes it in a box of several lines: the page lets go of the cursor, as a tap beside the box does.)
    keysDown: async () => { if (!h || !(await h.js(typing))) return; await h.js("(document.activeElement && document.activeElement.blur(), 1)"); await keys(h, false); },
    back: async () => { await drag([2, Math.round(size.height / 2)], [Math.round(size.width * 0.7), Math.round(size.height / 2)], 0.05); }, turn: async (on) => { if (on === land) return; land = on; await act("/orientation", { orientation: on ? "LANDSCAPE" : "PORTRAIT" }); }, dark: async (on) => { await sim("ui", udid, "appearance", on ? "dark" : "light"); },
    shot: async (f) => { await sim("io", udid, "screenshot", "--type=png", f); },
    film: () => { film = spawn("xcrun", ["simctl", "io", udid, "recordVideo", "--codec=h264", "--force", path.join(out, "iphone.mp4")], { stdio: "ignore" }); },
    cut: async () => { if (!film) return; const end = new Promise((r) => film.on("exit", r)); film.kill("SIGINT"); await Promise.race([end, sleep(60000)]); }, close: async () => {},
  };
}
