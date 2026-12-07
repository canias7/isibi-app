/**
 * AN INVITE LINK'S CALLS (2026-12-07; Claude Code's artifact sharing: an invite link carries a role, and the person who opens
 * it accepts it). GET /api/coder/invite/<token>: the page's title, its owner's name and the role, for a signed-in Coder account
 * (CODER_USERS); POST accepts it: the account joins the page's people with that role, and the page shows on its Pages page.
 * Nobody signed out, and no account outside CODER_USERS, learns anything from a link: they get the plain "sign in" or 404.
 * Never accepted on anyone's behalf: only this POST, from the person's own signed-in page, accepts.
 */
import { findInvite, acceptInvite, nameOf, roleOf } from "./coder-artifact-share.mjs";
import { rawList, pageLinkUrl } from "./coder-artifacts.mjs";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const INVITE_GONE = "This invite link is turned off or does not exist.";
async function profileName(bucket, uid) {
  const o = await bucket.get("coder/" + uid + "/profile.json");
  try { return nameOf(o ? JSON.parse(await o.text()).email : ""); } catch { return nameOf(""); }
}
export async function inviteRoute(request, env, bucket, token, who) {
  const user = await who();
  if (!user) return json({ ok: false, code: "sign_in", error: "Sign in to Coder to open this invite." }, 401);
  const v = await findInvite(bucket, token);
  const page = v ? (await rawList(bucket, v.owner)).find((x) => x.id === v.id) : null;
  if (!v || !page) return json({ ok: false, code: "not_found", error: INVITE_GONE }, 404);
  const facts = { title: String(page.title || "Page").slice(0, 80), owner: await profileName(bucket, v.owner), role: v.role };
  if (request.method === "GET") {
    const has = await roleOf(bucket, v.owner, v.id, user.id);
    return json({ ok: true, ...facts, ...(has ? { has, link: pageLinkUrl(env, page.link) } : {}) });
  }
  const r = await acceptInvite(bucket, token, user);
  if (r.error) return json({ ok: false, code: "invite", error: r.error }, 400);
  return json({ ok: true, ...facts, accepted: true, has: r.role, ...(r.already ? { already: true } : {}), link: pageLinkUrl(env, page.link) });
}
