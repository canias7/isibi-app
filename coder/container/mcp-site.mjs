// WHOSE SITE A HOST IS: whether two addresses are one company's. Read by the Worker (src/connector-logo.mjs, src/coder-mcp.mjs) and by
// the sign-ins from the person's own computer (local-mcp-oauth.mjs), so both go by one rule. No node: modules here.
const TWO_PART = /^(?:co|com|net|org|gov|edu|ac|gob|gouv|go|or|ne|me|ltd|plc|sch|info|asn|id|web|nom|biz)\.[a-z]{2}$/;
/** Hosts under which everybody has a name of their own: what is one step up is the hosting company's, never the tool's. */
const SHARED = ("workers.dev pages.dev trycloudflare.com cloudflareaccess.com vercel.app now.sh vercel.dev herokuapp.com netlify.app netlify.com ngrok.app ngrok.dev ngrok.io ngrok.com ngrok-free.app ngrok-free.dev ngrok.pizza " +
  "onrender.com fly.dev railway.app run.app web.app firebaseapp.com appspot.com cloudfunctions.net googleusercontent.com hosted.app github.io github.dev githubpreview.dev gitlab.io bitbucket.io azurewebsites.net azurecontainerapps.io " +
  "azure-api.net azurestaticapps.net azurefd.net azureedge.net azure.com windows.net amazonaws.com on.aws awsapprunner.com cloudfront.net elasticbeanstalk.com amplifyapp.com aliyuncs.com edgeone.app supabase.co supabase.red " +
  "convex.site convex.cloud modal.run hf.space replit.app replit.dev repl.co lovable.app lovable.dev lovableproject.com base44.app bolt.host v0.app v0.dev loca.lt localtunnel.me serveo.net localhost.run lhr.life pinggy.link pinggy.io tunnelmole.net " +
  "devtunnels.ms ts.net duckdns.org nip.io sslip.io dyndns.org no-ip.org ddns.net deno.dev deno.net val.run surge.sh koyeb.app zeabur.app northflank.app code.run gitpod.io glitch.me codesandbox.io csb.app stackblitz.io webcontainer.io " +
  "digitaloceanspaces.com ondigitalocean.app myshopify.com wixsite.com wixstudio.com wordpress.com blogspot.com square.site webflow.io framer.app framer.website framer.ai bubbleapps.io pythonanywhere.com streamlit.app gradio.live " +
  "beam.cloud leapcell.app leapcell.dev sevalla.app kinsta.app hostingersite.com fastmcp.app fastmcp.cloud alpic.live n8n.cloud app.n8n.cloud deta.app cyclic.app stormkit.dev e2b.app daytona.work sprites.app oraclecloud.com " +
  "gofarther.app gofarther.dev retool.com cleverapps.io scalingo.io platform.sh platformsh.site upsun.app clever-cloud.com zapier.app notion.site carrd.co").split(" ");
/** One address for everybody's tools, told apart by the path only: no website of the tool's own to look at. */
const GATEWAYS = "smithery.ai composio.dev pipedream.net pipedream.com glama.ai klavis.ai mcp.run arcade.dev apify.com script.google.com googleapis.com metorial.com mcphosting.io".split(" ");
const under = (h, list) => list.some((s) => h === s || h.endsWith("." + s));
export const isIp = (h) => /^[\d.]+$|:/.test(h);
/** { host, site, shared, gateway }: `site` is what mcp.acme.co.uk and www.acme.co.uk have in common; a shared host is its own. */
export function siteOfHost(raw) {
  const host = String(raw || "").toLowerCase().replace(/\.$/, ""), p = host.split("."), shared = under(host, SHARED), gateway = under(host, GATEWAYS);
  return { host, site: shared || isIp(host) ? host : p.slice(-(TWO_PART.test(p.slice(-2).join(".")) ? 3 : 2)).join("."), shared, gateway };
}
const siteOf = (u) => { try { return siteOfHost(new URL(u).hostname).site; } catch { return ""; } };
/** Whether two addresses are one company's. */
export const sameSite = (a, b) => { const x = siteOf(a); return !!x && x === siteOf(b); };

/**
 * THE NAME A SIGN-IN'S ANSWER MUST GIVE (RFC 9207 `iss`): the one the sign-in server's settings give for themselves, when their token
 * address is on that name's own site; else the one the settings were looked up under (`asked`), as RFC 8414 wants the two to be the same.
 * (Google's name and its token address are on two sites of its own.)
 */
export function issuerOf(settings, asked) {
  const named = settings && typeof settings.issuer === "string" ? settings.issuer : "";
  const token = String((settings && settings.token_endpoint) || "");
  const own = !token || sameSite(named, token) || (named === "https://accounts.google.com" && token.startsWith("https://oauth2.googleapis.com/"));
  return named && (named === asked || own) ? named : asked;
}

/**
 * A SIGN-IN THAT LASTS (2027-01-01): what a sign-in page must be asked, beside the scope, for one that can be renewed. → { google, consent }
 * OpenID Connect 1.0, 11: `offline_access` is ignored "unless the prompt parameter value contains consent", so services that follow it gave one that ended, often after an hour. Every MCP client
 * made with the official library asks so. Not where the page's own list of prompts (`prompts`) lacks it, and not at Microsoft, which needs none: in a company where only an administrator may
 * approve apps, asking for the yes again stops everybody, though it was given.
 * GOOGLE (its own servers, with an app the person registered there) has a way of its own and no scope for it: `access_type` "'online' (default) or 'offline' (gets refresh_token)", and again only with a new yes.
 */
const MICROSOFT = /(?:^|\.)(?:microsoftonline\.(?:com|us|cn)|windows\.net|ciamlogin\.com)$/i;
export function lasting(authorize, scopes, prompts) {
  let host = ""; try { host = new URL(String(authorize)).hostname; } catch { /* no address */ }
  const google = host === "accounts.google.com";
  return { google, consent: (google || scopes.includes("offline_access")) && !MICROSOFT.test(host) && (!Array.isArray(prompts) || prompts.includes("consent")) };
}
