// The Mates' Vault and Storage with made-up things in them (2026-12-28), for mate-more-page-1228.test.mjs: the page's real code over a stand-in
// server that keeps what is changed. `vault`, `files`, `space`: other things to start with. `on(key, body, url)`: an answer of the test's own first.
import { site, chromium } from "../phone-site.mjs";
import { phoneApi } from "./phone-list.mjs";
import { IOS_UA } from "./phone-shell.mjs";
let browser = null;
export const done = async () => { if (browser) await browser.close(); browser = null; };
const H = 3600e3, D = 24 * H, GB = 1073741824;
export const PIC = (a, b) => "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient></defs><rect width="80" height="80" fill="url(#g)"/><circle cx="58" cy="22" r="9" fill="#fff" opacity=".8"/><path d="M0 62l24-22 20 16 14-10 22 18v16H0z" fill="#fff" opacity=".35"/></svg>');
export const VAULT = () => ({
  logins: [{ id: "l1", site: "cityelectric.com", username: "ana@example.com" }, { id: "l2", site: "github.com", username: "ana-example", nickname: "Work GitHub", hint: "For work" }, { id: "l3", site: "notion.so", username: "ana@example.com", made: true }, { id: "l4", site: "bluebirdtravel.com", username: "ana@example.com" }],
  cards: [{ id: "c1", brand: "Visa", last4: "4242", month: 8, year: 2029, name: "Ana Example", nickname: "", hint: "", default: true, code: true }, { id: "c2", brand: "Mastercard", last4: "4444", month: 11, year: 2028, name: "Ana Example", nickname: "Work card", hint: "", default: false, code: false }],
  contacts: [{ id: "a1", name: "Ana Example", line1: "12 Oak Street", city: "Springfield", region: "IL", postal: "62701", country: "United States", phone: "555 0100", email: "ana@example.com", nickname: "Home" }],
  secrets: [{ id: "k1", name: "Weather key", hosts: ["api.weather.example"] }],
});
export const FILES = (now = Date.now()) => [
  { id: "f1", name: "Beach hotel.png", size: 1843200, at: now - 20 * 60e3, kind: "pictures", chat: "gloopy-travel", view: PIC("#f7a072", "#7a5cff") }, { id: "p1", name: "Miami trip plan", size: 48200, at: now - 2 * H, kind: "pages", chat: "gloopy-travel" },
  { id: "c:reports/Spending December.xlsx", name: "Spending December.xlsx", size: 88064, at: now - 3 * H, kind: "documents", on: "computer" }, { id: "f2", name: "Welcome video.mp4", size: 14889779, at: now - D, kind: "videos", chat: "gloopy-rosa", view: "/none.mp4" },
  { id: "f3", name: "Electric bill.pdf", size: 214016, at: now - D - 3 * H, kind: "documents", chat: "gloopy-inbox", view: "/none.pdf" }, { id: "f4", name: "Living room idea.jpg", size: 982016, at: now - 3 * D, kind: "pictures", chat: "gloopy-rosa", view: PIC("#5cc2a8", "#2b59c3") },
  { id: "f5", name: "Packing list.docx", size: 31744, at: now - 5 * D, kind: "documents", chat: "gloopy-travel" }, { id: "f6", name: "Interview.mp3", size: 5242880, at: now - 9 * D, kind: "documents" },
];
export async function open({ phone = false, at = "/gloopy", vault = VAULT(), files = FILES(), space = { used: 12.4 * GB, total: 50 * GB, at: Date.now() }, chats = { used: 44040192, max: 314572800, near: false }, size = 60, on = null, answer = null, wait = "[data-gl], .mks-body", ...o } = {}) {
  browser = browser || await chromium.launch(); const g = { vault, files, space, chats, posts: [], gets: [], n: 0 }, base = phoneApi({ answer, ...(o.mates ? { mates: o.mates } : {}) }).api;
  const L = { logins: "logins", cards: "cards", contacts: "contacts" };
  const api = async (key, body, u) => {
    const [m, p] = key.replace(" /api/coder", " ").split(" "); if (m === "GET") g.gets.push(p + u.search); else if (/^\/projects\/gloopy-/.test(p)) g.posts.push([p + u.search, body, m]);
    if (on) { const a = await on(m + " " + p + u.search, body, u); if (a !== undefined) return a; }
    const at1 = /^\/projects\/(gloopy-[\w-]+)\/(\w+)(?:\/(\w+))?$/.exec(p), what = at1 && at1[2]; if (!at1) return base(key, body, u);
    if (what === "signins") return { ok: true, sites: [], saved: vault.logins };
    if (what === "secret") { if (m === "DELETE") vault.secrets = vault.secrets.filter((x) => x.id !== u.searchParams.get("id")); return { ok: true, secrets: vault.secrets }; }
    if (L[what] && m === "GET") return { ok: true, [what]: vault[what] };
    if (L[what]) {
      const hide = ({ password, number, cvc, expiry, forgetCode, ...x }) => ({ ...x, ...(number ? { brand: "Visa", last4: number.replace(/\D/g, "").slice(-4) } : {}), ...(expiry ? { month: Number(expiry.slice(0, 2)), year: 2000 + Number(expiry.slice(-2)) } : {}), ...(what === "cards" ? (forgetCode ? { code: false } : cvc ? { code: true } : {}) : {}) });
      if (body.scan) return { ok: true, number: "4242 4242 4242 4242", expiry: "08/29", name: "Ana Example" };
      if (body.add) vault[what].push({ id: "n" + ++g.n, ...hide(body.add) }); if (body.edit) Object.assign(vault[what].find((x) => x.id === body.edit.id), hide(body.edit)); if (body.remove) vault[what] = vault[what].filter((x) => x.id !== body.remove);
      if (body.import) for (const x of body.import) vault[what].push({ id: "n" + ++g.n, ...hide(x) });
      return { ok: true, [what]: vault[what], ...(body.import ? { imported: { added: body.import.length, over: 0 } } : {}) };
    }
    if (what === "wallets") return { ok: true, wallets: [] };
    if (what === "purchases") return { ok: true, month: { total: "$84.20", all: true, left: "" }, purchases: [{ id: "b1", what: "Desk lamp", site: "cityelectric.com", total: "$34.20", at: Date.now() - D, status: "paid", items: [{ name: "Desk lamp", quantity: 1, price: "$34.20" }] }], limits: { each: { on: false, amount: "" }, month: { on: false, amount: "" }, currency: "USD" }, currencies: ["USD"] };
    if (what === "storage" && m === "GET") {
      if (at1[3]) return { bytes: Buffer.from("file") }; if (u.searchParams.has("look")) return { ok: true, space: g.space, changed: false };
      const k = u.searchParams.get("kind"), q = (u.searchParams.get("q") || "").toLowerCase(), after = Number(u.searchParams.get("after")) || 0, l = g.files.filter((x) => (k === "all" || x.kind === k) && (!q || x.name.toLowerCase().includes(q)));
      return { ok: true, items: l.slice(after, after + size), next: l.length > after + size ? after + size : 0, space: g.space, chats: g.chats };
    }
    if (what === "storage") { if (!g.files.some((x) => x.id === body.remove)) return [404, { error: "That file is not there any more." }]; g.files = g.files.filter((x) => x.id !== body.remove); return { ok: true, chats: g.chats }; }
    if (what === "files" && at1[3]) return { bytes: Buffer.from("file") };
    return base(key, body, u);
  };
  const x = await site(browser, { ...(phone ? { width: 390, height: 844, ua: IOS_UA } : { width: 1280, height: 800, touch: false }), start: at, ready: false, who: "u1", ...o, api }), p = x.page; p.setDefaultTimeout(8000);
  await p.waitForSelector(wait, { state: "attached" });
  return { ...x, p, g, names: () => p.$$eval(".mks-row b", (l) => l.map((e) => e.textContent)), end: () => x.ctx.close() };
}
