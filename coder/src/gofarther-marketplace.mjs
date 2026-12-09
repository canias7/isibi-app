// CODER'S OWN PLUGIN MARKETPLACE (owner, 2026-12-09): served by the Worker at /plugins/marketplace.json on every copy
// (gofarther.dev, test., jessica.), so the Plugins page's default marketplace is ours, added by that URL. The list is
// static data kept beside this file (gofarther-marketplace.json); each plugin keeps its maker's own source.
import data from "./gofarther-marketplace.json" with { type: "json" };

export const MARKETPLACE_PATH = "/plugins/marketplace.json";
export const MARKETPLACE_NAME = "gofarther";
export const MARKETPLACE = data;

export function serveMarketplace(request) {
  const body = request && request.method === "HEAD" ? null : JSON.stringify(data);
  return new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
}

/**
 * NO SELF-FETCH (live check 2026-12-09: adding https://test.gofarther.dev/plugins/marketplace.json failed with 522, then 523:
 * a Worker can't fetch its own hostname). A fetch for this Worker's own `origin` + MARKETPLACE_PATH is answered here, from the
 * same data the page serves; every other address goes to `fetchFn`.
 */
export function selfMarketplaceFetch(origin, fetchFn = fetch) {
  let own = "";
  try { own = new URL(String(origin)).origin; } catch { return fetchFn; }
  return (input, init) => {
    let u = null;
    try { u = new URL(typeof input === "string" ? input : input && input.url); } catch { u = null; }
    if (u && u.origin === own && u.pathname === MARKETPLACE_PATH && !u.search) return Promise.resolve(serveMarketplace({ method: (init && init.method) || "GET" }));
    return fetchFn(input, init);
  };
}
