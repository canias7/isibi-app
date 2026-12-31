// THE APP'S PAGE (2026-11-05: gofarther.dev is now only Coder): public/ served
// by Coder's own Worker. Any path that is not a file gets the page.
// The page's safety headers: scripts only from here, calls only to here and to
// sign-in (Supabase), fonts from here and Google (the code font), never inside another site's frame.
import { FONT, FONT_FACE } from "./page-font.mjs";
import { homePage, landingFile, LANDING_FILE } from "./coder-landing.mjs";
import { previewHost } from "./coder-apppreview.mjs";
import { paysHere, payCsp } from "./pay-form.mjs";
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  // (A video Mate made on this computer is read by the desktop app as a data: address. 2026-12-25.)
  "media-src 'self' data:",
  // The page talks only to its own address (sign-in goes through the Worker).
  // (And, for a Mate's voice chat, straight to Grok's live voice with a pass from the Worker: public/mate-voice.js.)
  "connect-src 'self' wss://api.x.ai",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");
export function withPageHeaders(res, opts = {}) {
  const out = new Response(res.body, res);
  // A page's own link (/page/<link>) may sit in a frame on gofarther.dev itself: the Pages cards' previews and the
  // Open in chat window (live check 2026-12-01: both were blank, "frame-ancestors 'none'"). Never on another site.
  out.headers.set("content-security-policy", opts.frameSelf ? CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'") : CSP);
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  out.headers.set("x-frame-options", opts.frameSelf ? "SAMEORIGIN" : "DENY");
  out.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return out;
}

/**
 * THE APP'S OWN PAGES' ADDRESSES (the owner, 2026-11-29: each sidebar page its own address, gofarther.dev/tools): the app's
 * page is served at each, in Coder's tab and in Gloopy's (/gloopy/settings), so a reload or a link opens that page.
 */
export const APP_PATHS = ["/tools", "/permissions", "/vault", "/storage", "/settings", "/notifications", "/pages", "/schedule", "/plugins", "/plugins/skills", "/plugins/connectors", "/plugins/commands", "/plugins/helpers", "/plugins/hooks", "/plugins/installed", "/plugins/discover", "/plugins/marketplaces", "/plugins/github", "/memory", "/connectors", "/permission-rules", "/settings/profile", "/settings/notifications", "/settings/general", "/settings/activity", "/settings/billing", "/settings/plan", "/plans", "/plans/pay", "/team", "/team/people", "/team/person", "/team/usage", "/team/shared", "/team/billing", "/team/settings", "/team/new", "/team/you", "/team-invite", "/messages", "/settings/appearance", "/settings/tools", "/settings/permissions", "/settings/memory", "/settings/github", "/settings/connectors", "/settings/coder", "/settings/messages", "/settings/voice", "/settings/help", "/settings/team", "/settings/mate", "/settings/two-step", "/settings/delete-account", "/settings/report", "/team/permissions", "/team/security", "/team/activity"];
export const isAppPath = (p) => { const x = String(p || "").replace(/\/+$/, "") || "/"; return x === "/" || x === "/gloopy" || APP_PATHS.includes(x) || APP_PATHS.some((a) => x === "/gloopy" + a); };

/**
 * A PAGE'S OWN LINK (owner, 2026-11-30): gofarther.dev/page/<link> opens one of Coder's pages full screen in its own tab, with
 * no chat around it. This is only the thin wrapper (a title bar and Copy link) with the app's own rules; its script
 * (public/page-view.js) asks what the link shows, with the sign-in when this browser has one, and loads the page itself into
 * a sandboxed frame (no allow-same-origin) from /page/<link>/content, so the page never runs as gofarther.dev.
 */
export const PAGE_LINK_PATH = /^\/page\/([A-Za-z0-9]{22})\/?$/;
export const PAGE_CONTENT_PATH = /^\/page\/([A-Za-z0-9]{22})\/content$/;
export const PAGE_FRAME_SANDBOX = "allow-scripts allow-forms allow-popups allow-modals allow-downloads";
export function pageWrapperHtml() {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="referrer" content="no-referrer">' +
    '<title>Page · Go Farther</title><link rel="icon" href="/icons/icon-192.png"><script src="/page-frame.js"></script><link rel="stylesheet" href="/phone-app.css"><script src="/phone-app.js"></script>' +
    '<style>' + FONT_FACE + ':root{--bg:#fff;--bar:#f7f7f7;--line:#ebebeb;--ink:#1f1f1f;--soft:#6b6b6b;--btn:#fff;--sw:#d5d5d5}' +
    '@media (prefers-color-scheme:dark){:root{--bg:#1b1b1b;--bar:#262626;--line:#333333;--ink:#f2f2f2;--soft:#a4a4a4;--btn:#2d2d2d;--sw:#6c6c6c}}' +
    'html,body{margin:0;height:100%;background:var(--bg);color:var(--ink);font:14px/1.4 ' + FONT + '}' +
    'body{display:flex;flex-direction:column}' +
    'html.pv-in .pv-bar{display:none!important}' +
    '.pv-by{color:var(--soft);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}' +
    '.pv-bar{display:flex;align-items:center;gap:10px;padding:calc(8px + env(safe-area-inset-top,0px)) calc(14px + env(safe-area-inset-right,0px)) 8px calc(14px + env(safe-area-inset-left,0px));background:var(--bar);border-bottom:1px solid var(--line);min-height:28px}' +
    '.pv-home{color:var(--ink);text-decoration:none;font-weight:700;white-space:nowrap}' +
    '.pv-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}' +
    '.pv-tag{font-size:12px;color:var(--soft);border:1px solid var(--line);border-radius:999px;padding:1px 8px}' +
    '.pv-copy{font:inherit;color:var(--ink);background:var(--btn);border:1px solid var(--line);border-radius:8px;padding:5px 12px;cursor:pointer}' +
    '.pv-copy:hover{border-color:var(--soft)}' +
    // (Live test 6, 2026-12-01: at 390px the bar cut off Copy link. On a phone the buttons go to a second line, whole.)
    '.pv-copy{white-space:nowrap;flex:0 0 auto}' +
    '@media (max-width:560px){.pv-bar{flex-wrap:wrap;row-gap:8px;padding:calc(8px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) 8px calc(12px + env(safe-area-inset-left,0px))}.pv-t{flex:1 1 55%}.pv-by{display:none}.pv-copy{padding:5px 10px}}' +
    '.pv-frame{flex:1;width:100%;border:0;background:#fff}' +
    '.pv-none{margin:18vh auto 0;max-width:420px;padding:0 16px;text-align:center;color:var(--soft);font-size:16px}.pv-again{margin-top:14px;font-size:14px}' +
    // (Group B, 2026-11-30: the Comments side panel, the Share box, and the page's ask-first prompts.)
    '.pv-body{flex:1;display:flex;min-height:0}.pv-body main{min-width:0}' +
    '.pv-side{width:340px;max-width:100%;border-left:1px solid var(--line);background:var(--bar);display:flex;flex-direction:column;min-height:0}' +
    '.pv-side[hidden]{display:none}.pv-side-h{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line)}.pv-side-h b{flex:1}' +
    '.pv-list{flex:1;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px}' +
    '.pv-th{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px}.pv-th.is-done{opacity:.65}' +
    '.pv-q{font-size:12px;color:var(--soft);border-left:3px solid #d97706;padding-left:6px;margin-bottom:6px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.pv-c{margin:4px 0}.pv-c b{font-size:13px}.pv-c .pv-at{font-size:11px;color:var(--soft);margin-left:6px}.pv-c p{margin:2px 0 0;white-space:pre-wrap;word-wrap:break-word}' +
    '.pv-c.is-coder b{color:#c2410c}.pv-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}' +
    '.pv-new{border-top:1px solid var(--line);padding:10px 12px;display:flex;flex-direction:column;gap:6px}' +
    '.pv-ta{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px;resize:vertical;min-height:54px}' +
    '.pv-anchor{font-size:12px;color:var(--soft)}.pv-row{display:flex;gap:6px;flex-wrap:wrap}.pv-sm{font-size:12px;padding:3px 9px}' +
    '.pv-go{background:var(--ink);color:var(--bg);border-color:var(--ink)}.pv-err{color:#b42318;font-size:13px;margin:0}' +
    '.pv-ask{position:fixed;inset:0;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;z-index:20;padding:16px}' +
    '.pv-ask-box{background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:18px;max-width:380px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.2)}' +
    '.pv-ask-box p{margin:0 0 14px}.pv-ask-box .pv-row{justify-content:flex-end}' +
    '.gfs-wrap{position:fixed;inset:0;background:rgba(0,0,0,.35);display:flex;align-items:flex-start;justify-content:center;z-index:30;padding:10vh 16px 16px;overflow:auto}' +
    '.gfs-box{background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:14px;padding:16px;box-sizing:border-box;width:100%;max-width:492px;box-shadow:0 10px 40px rgba(0,0,0,.2)}' +
    '.gfs-head{display:flex;align-items:center;margin-bottom:12px}.gfs-title{flex:1;font-size:16px}.gfs-x{border:0;background:none;color:var(--soft);font-size:22px;cursor:pointer}' +
    '.gfs-invite{display:flex;gap:6px}.gfs-who{flex:1;min-width:0;font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 9px}' +
    '.gfs-role{font:inherit;color:var(--ink);background:var(--btn);border:1px solid var(--line);border-radius:8px;padding:5px 6px}' +
    '.gfs-btn{font:inherit;color:var(--ink);background:var(--btn);border:1px solid var(--line);border-radius:8px;padding:5px 12px;cursor:pointer}' +
    '.gfs-go{background:var(--ink);color:var(--bg);border-color:var(--ink)}.gfs-err{color:#b42318;font-size:13px;margin:8px 0 0}.gfs-none{color:var(--soft)}' +
    '.gfs-people{margin:12px 0;display:flex;flex-direction:column;gap:8px}.gfs-person{display:flex;align-items:center;gap:8px}' +
    '.gfs-av{width:28px;height:28px;border-radius:50%;background:var(--line);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;flex:none}' +
    '.gfs-main{flex:1;min-width:0;display:flex;flex-direction:column}.gfs-main span{font-size:12px;color:var(--soft);overflow:hidden;text-overflow:ellipsis}' +
    '.gfs-rm{font-size:12px;padding:3px 8px}.gfs-pub{display:flex;gap:8px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}' +
    '.gfs-foot{display:flex;justify-content:flex-end;gap:8px}' +
    '.gfs-ver{display:flex;flex-direction:column;gap:8px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line)}.gfs-ver label{display:flex;gap:8px;align-items:center}' +
    // (Switches, never tick boxes, owner 2026-12-15: the share box's on/off settings are sliding toggles, in the page's colours.)
    'input.cd-switch{-webkit-appearance:none;appearance:none;flex:none;position:relative;width:36px;height:20px;margin:0;border-radius:10px;background:var(--sw);cursor:pointer;transition:background .15s}' +
    'input.cd-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:left .15s}' +
    'input.cd-switch:checked{background:var(--ink)}input.cd-switch:checked::after{left:18px;background:var(--bg)}input.cd-switch:focus-visible{outline:2px solid #1680f3;outline-offset:2px}' +
    '.gfs-invites{display:flex;flex-direction:column;gap:8px;padding:10px 0;border-top:1px solid var(--line)}.gfs-inv-make,.gfs-inv{display:flex;gap:6px;align-items:center}.gfs-inv-url{font-size:12px}.gfs-inv-role{font-size:12px;color:var(--soft);white-space:nowrap}' +
    '@media (max-width:700px){.pv-body{flex-direction:column}.pv-side{width:auto;border-left:0;border-top:1px solid var(--line);max-height:55vh}}' +
    '</style><link rel="stylesheet" href="/mate-live.css"></head><body>' +
    '<header class="pv-bar"><a class="pv-home" href="/">Go Farther</a><span class="pv-t" id="pvTitle"></span><span class="pv-tag" id="pvTag" hidden></span><span class="pv-by" id="pvBy" hidden></span>' +
    '<button type="button" class="pv-copy" id="pvComments" hidden>Comments</button><button type="button" class="pv-copy" id="pvShare" hidden>Share</button>' +
    '<button type="button" class="pv-copy" id="pvCopy" hidden>Copy link</button></header>' +
    '<div class="pv-body"><main id="pvMain" style="flex:1;display:flex;flex-direction:column"></main><aside class="pv-side" id="pvSide" hidden aria-label="Comments"></aside></div>' +
    '<script src="/auth.js"></script><script src="/page-share.js"></script><script src="/mate-live.js"></script><script src="/page-view.js"></script></body></html>';
}
/**
 * AN INVITE LINK'S PAGE (2026-12-07): gofarther.dev/invite/<token>. public/invite-view.js asks what it invites to, with this
 * browser's sign-in, and shows "Accept invite"; accepting is the person's own click, never automatic.
 */
export const INVITE_PATH = /^\/invite\/([A-Za-z0-9]{22})\/?$/;
export function inviteHtml() {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="referrer" content="no-referrer">' +
    '<title>Invite · Go Farther</title><link rel="icon" href="/icons/icon-192.png">' +
    '<style>' + FONT_FACE + ':root{--bg:#fff;--bar:#f7f7f7;--line:#ebebeb;--ink:#1f1f1f;--soft:#6b6b6b;--btn:#fff;--sw:#d5d5d5}' +
    '@media (prefers-color-scheme:dark){:root{--bg:#1b1b1b;--bar:#262626;--line:#333333;--ink:#f2f2f2;--soft:#a4a4a4;--btn:#2d2d2d;--sw:#6c6c6c}}' +
    'html,body{margin:0;min-height:100%;background:var(--bg);color:var(--ink);font:14px/1.4 ' + FONT + '}' +
    '.pv-bar{display:flex;align-items:center;gap:10px;padding:8px 14px;background:var(--bar);border-bottom:1px solid var(--line);min-height:28px}' +
    '.pv-home{color:var(--ink);text-decoration:none;font-weight:700}' +
    '.iv-box{margin:14vh auto 0;max-width:400px;padding:22px;border:1px solid var(--line);border-radius:14px;text-align:center;box-sizing:border-box;width:calc(100% - 32px)}' +
    '.iv-box h1{font-size:18px;margin:0 0 6px}.iv-box p{margin:0 0 16px;color:var(--soft)}' +
    '.iv-btn{font:inherit;color:var(--ink);background:var(--btn);border:1px solid var(--line);border-radius:8px;padding:7px 16px;cursor:pointer;text-decoration:none;display:inline-block}' +
    '.iv-go{background:var(--ink);color:var(--bg);border-color:var(--ink)}.iv-err{color:#b42318}' +
    '</style></head><body>' +
    '<header class="pv-bar"><a class="pv-home" href="/">Go Farther</a></header>' +
    '<main class="iv-box" id="ivBox"><p>Loading…</p></main>' +
    '<script src="/auth.js"></script><script src="/invite-view.js"></script></body></html>';
}
export function serveInvite() {
  return withPageHeaders(new Response(inviteHtml(), { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
}
/** The plain answer for a link that is not one, or not yours. */
export function pageNotThere() {
  return withPageHeaders(new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page · Go Farther</title></head><style>' + FONT_FACE + '</style><body style="font:16px DM Sans,system-ui,sans-serif;text-align:center;margin-top:18vh;color:#6b6b6b">This page is private or does not exist.</body></html>', { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
}
export function servePageWrapper() {
  return withPageHeaders(new Response(pageWrapperHtml(), { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }), { frameSelf: true });
}

export const SPLIT_PANE_PATH = "/pane";
/** The page or one of its files, with the safety headers. */
export async function servePage(request, env) {
  // (THE APP PREVIEW, 2026-12-25, src/coder-apppreview.mjs: with its own domain set, the page may show those addresses in a frame.)
  const res = await servedPage(request, env), host = previewHost(env);
  let csp = res.headers.get("content-security-policy");
  // (OUR OWN PAYMENT PAGE, 2026-12-29, src/pay-form.mjs: Stripe's script and frames, at its two addresses only.)
  if (csp && paysHere(request, env)) { csp = payCsp(csp); res.headers.set("content-security-policy", csp); if (host) res.headers.set("content-security-policy", csp.replace("frame-src 'self'", "frame-src 'self' https://*." + host)); return res; }
  if (host && csp) res.headers.set("content-security-policy", csp + "; frame-src 'self' https://*." + host);
  return res;
}
async function servedPage(request, env) {
  const path = new URL(request.url).pathname;
  if (isAppPath(path)) return withPageHeaders(await homePage(request, env));
  if (LANDING_FILE.test(path)) return withPageHeaders(await landingFile(request, env));
  // SPLIT VIEW'S SECOND PANE (2026-12-15): the app's page at /pane, which only gofarther.dev's own page may show in a frame.
  if (path === SPLIT_PANE_PATH) return withPageHeaders(await homePage(request, env), { frameSelf: true });
  let res = await env.ASSETS.fetch(request);
  if (res.status === 404) res = await homePage(request, env);
  // A module script (pdf.js for the PDF preview, public/vendor/pdfjs) must say it is JavaScript, or the browser (nosniff) refuses it.
  else if (path.endsWith(".mjs") && res.status === 200) { const out = withPageHeaders(res); out.headers.set("content-type", "text/javascript; charset=utf-8"); return out; }
  return withPageHeaders(res);
}
