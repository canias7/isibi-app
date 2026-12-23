// SIGNING THE REAL APP IN AND OUT, for the live scripts (gap-app-live, tools-app-live, gap-terminal, updating-live). Since 2026-12-23
// the new layout's card is in the window's own page; older versions, and the layout before, have it in the voice view.
const page = (x) => /^https:\/\/gofarther\.dev\//.test(x.url) && x.type !== "iframe" && !/\/page\//.test(x.url), voice = (x) => /voice\.html/.test(x.url);
const HAS = "return !!(window.gofartherDesktop && gofartherDesktop.one && gofartherDesktop.one.signin && window.Auth && window.Auth.appSignin);";
const CARD = "const f = document.getElementById('gfForm'); return !!f && f.getClientRects().length > 0;";
const quietly = (t, code) => t.run(code).catch(() => false);

/** Whether nobody is signed in on screen: no window of Coder's, or its page shows the sign-in card. */
export async function signedOut({ targets, tabOf }) {
  return !(await targets()).some(page) || (await quietly(await tabOf(page), CARD)) === true;
}
/** Email and code, as a person's card does → { a, b } (the answers to each). */
export async function signInApp({ targets, tabOf, email }) {
  const w = (await targets()).some(page) ? await tabOf(page) : null, own = !!w && (await quietly(w, HAS)) === true;
  const t = own ? w : await tabOf(voice), at = own ? "gofartherDesktop.one.signin" : "";
  if (!own) return t.run("const a = await voiceApp.account.sendCode(" + JSON.stringify(email) + "); return { a, b: a.ok ? await voiceApp.account.verify('123456') : null };");
  const a = await t.run("return await " + at + "('sendCode', { email: " + JSON.stringify(email) + " });");
  // (The right code loads the page again, so its answer may be lost with it: signed in is seen on the page.)
  const b = a.ok ? await t.run("return await " + at + "('verify', { code: '123456' });").catch(() => null) : null;
  for (let i = 0; i < 100 && a.ok && !(b && b.error); i++) { if (!(await signedOut({ targets, tabOf }).catch(() => true))) return { a, b: { ok: true } }; await new Promise((ok) => setTimeout(ok, 200)); }
  return { a, b };
}
