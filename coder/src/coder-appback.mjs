// BACK TO THE PHONE APP FROM A SIGN-IN (2026-12-25). The app shows GitHub's and a connector's sign-in in its browser sheet, which
// shares no cookies with it, so the cookie check the website uses can't work there. A sign-in the app starts is marked in its random
// value instead; its return goes to the app (gofarther://back), and the app's page finishes it with the person's own sign-in: the
// Worker takes it only for the account that started it.
import { notePage } from "./coder-oauth.mjs";

/** What the app's own random values start with, and how long such a value is. */
export const APP_NONCE = "app_";
export const isAppNonce = (n) => /^app_[A-Za-z0-9_-]{24}$/.test(String(n || ""));
/** The random value in a GitHub state (<account>.<time>.<random>.<signature>), signature not checked here. */
export const stateNonce = (state) => (/^[A-Za-z0-9-]{1,64}\.\d{10,16}\.([A-Za-z0-9_-]{16,40})\.[A-Za-z0-9_-]{20,}$/.exec(String(state || "")) || [])[1] || "";
/**
 * BACK TO THE ADDRESS IT WAS BEGUN AT (2027-01-01). The site answers at its www address too, and a browser keeps who is signed in for each address by itself:
 * somebody there who signed in to a connector came back to the other one, and was asked to sign in to Go Farther again. Marked in the random value, as above.
 */
const WWW_NONCE = "www_", siteOf = (env) => String(env.APP_ORIGIN || "https://gofarther.dev").replace(/\/+$/, "");
export const begunAt = (env, request) => (new URL(request.url).host === "www." + new URL(siteOf(env)).host ? WWW_NONCE : "");
export const backTo = (env, nonce) => { const site = siteOf(env); return /^www_[A-Za-z0-9_-]{24}$/.test(String(nonce || "")) ? site.replace("://", "://www.") : site; };
export function backToApp(q) {
  const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
  const link = "gofarther://back?" + p.toString(), res = notePage("Almost done", "Go back to the Go Farther app. If it didn't open, press the button.", link);
  return new Response(res.body, { status: 302, headers: { ...Object.fromEntries(res.headers), location: link } });
}
