import { FONT, FONT_FACE } from "./page-font.mjs";
import { PLAN, PLANS, TEAM, YEAR_PAYS, money, priceOf, teamStart } from "./plan-config.mjs";
/**
 * THE PRIVACY POLICY AND TERMS OF SERVICE (2026-12-13): two plain public pages, /privacy and /terms, that Google's
 * sign-in consent screen links to. No sign-in, no scripts, the app's light look.
 */
export const LEGAL_PATHS = Object.freeze({ "/privacy": "privacy", "/terms": "terms" });
export const isLegalPath = (p) => Object.hasOwn(LEGAL_PATHS, p);

/** When each page last changed (2026-12-25: the copies of cloud computers, and that they go with the account, what Mate uses on a phone, and a team's Messages; 2026-12-26: what a team's admin can view, and that a plan's use is counted by the month). */
const UPDATED = { privacy: "Last updated: 2026-12-26", terms: "Last updated: 2026-12-31" };
const CONTACT = "Contact: see the support email on gofarther.dev";

function page(title, body, updated) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} - Go Farther</title><link rel="icon" href="/icons/icon-192.png">
<style>${FONT_FACE}body{margin:0;background:#fbfbfb;color:#1e1e1e;font:16px/1.6 ${FONT}}
main{max-width:680px;margin:0 auto;padding:40px 16px 64px}h1{font-size:28px;font-weight:600;margin:0 0 4px}
h2{font-size:18px;font-weight:600;margin:28px 0 6px}p,li{color:#3c3c3c}.upd{color:#727272;font-size:14px;margin:0 0 24px}
a{color:#1e1e1e}.back{display:inline-block;margin-bottom:24px;font-size:14px;color:#727272}ul{padding-left:20px}</style></head>
<body><main><a class="back" href="https://gofarther.dev/">&larr; Back to gofarther.dev</a>
<h1>${title}</h1><p class="upd">${updated}</p>
${body}
<h2 id="contact">Contact</h2><p>${CONTACT}</p>
</main></body></html>`;
}

const PRIVACY = page("Privacy Policy", `
<p>This page explains what Go Farther (gofarther.dev, including its desktop and phone apps) collects and what it does with it.</p>
<h2>Signing in</h2>
<p>You sign in with an emailed code, or with Google, Apple or GitHub. Sign-in is handled by Supabase. From your account we get your name, email address and profile picture. We use them only to sign you in and show your account.</p>
<h2>What we store</h2>
<ul><li>Your account settings and profile.</li>
<li>A small record of each chat on your computer: the computer and folder it runs in, when it was last used, its permission mode, and its repository, branch and pull requests. It has no title and none of what was said.</li>
<li>A cloud chat's history: its title, what was written, and the steps taken, which can include commands, their results, and parts of the files read or changed.</li>
<li>Connectors, plugins, pages you publish, chats you share, and other items you choose to save.</li></ul>
<p>This is stored in Cloudflare R2 storage, and the Go Farther team is technically able to open it.</p>
<h2>Chats on your computer</h2>
<p>A chat that runs on your computer works in the desktop app, and your project folder stays there: we don't copy the whole folder. That chat's history (its title, messages and steps) is kept only on your own computer, in plain files in your user folder. It is copied to us only when you share the chat, add the conversation to a feedback report, or while Remote Control is on for it. Chats from desktop app 0.1.96 and older are stored with your account.</p>
<h2>Cloud chats</h2>
<p>Cloud chats are turned on account by account; if yours doesn't have them yet, nothing here applies to you. A cloud chat runs on a computer we run for your account, separate from other accounts' computers. The files it works on, a copy of the GitHub project you chose or files made in the chat, are kept on that computer until you delete the chat. So that nothing is lost, we may keep encrypted backup copies of that computer, and one that isn't used for a while may be put away as an encrypted copy; a file you delete can stay in older copies until newer ones take their place. Its history is stored with your account, so you can open it on the website, in the phone app and in the desktop app. What Mate remembers, its files and its schedules are kept the same way when it runs in the cloud.</p>
<h2>Your phone</h2>
<p>If you use Go Farther's phone app, Mate can use your phone's calendar, reminders, contacts, alarms, location and photos, and open a map, a call or a message ready for you to send. It does so only when a job you gave it needs it, only after your phone has asked you, and never to follow you: your location is read once each time. What it reads (such as the events or the person it looked up, or a photo you pick) goes into that chat, is stored with it, and is sent to the AI model that answers there. We also keep the phone's name and which of these are on, until you sign out on it or remove it. A request that could not reach your phone is kept for an hour. You can switch each one off in Mate's Settings, This phone, or in your phone's own settings.</p>
<h2>Connectors</h2>
<p>Your connectors' sign-ins are kept with your account, encrypted. The questions Coder and Mate send to a connector, and its answers, pass through our server, for chats on your computer and in the cloud. A connector you set up to run on your own computer talks to its service from there.</p>
<h2>How long we keep chats</h2>
<p>You choose in Settings, General, Coder settings, Keep chats for. It starts at 30 days without activity. Older chats are deleted when you open the app, once you have answered the question it asks the first time. You can also delete a chat yourself at any time. A private chat's words and steps are not saved on our servers.</p>
<h2>Feedback reports</h2>
<p>A feedback report is sent only when you press Send. We then store what you wrote, your account id, the time, your app version, system and AI model, and the conversation if you chose to add it; the Go Farther team may also get the report by email, without the conversation. Deleting your account deletes the stored report, but not an email already sent.</p>
<h2>The AI model</h2>
<p>What you type to Coder or Mate, and the files and context they need, are sent through our server to a third-party AI model provider to produce answers.</p>
<h2>Mate's phone calls and meetings</h2>
<p>These are turned on account by account; if yours doesn't have them, nothing here applies to you. When Mate makes a phone call for you, the number and the sound of the call pass through a phone company (Twilio) and our AI model provider, and the call says at its start that it is an AI assistant and that it takes notes. When Mate joins a meeting, a meeting service (Recall.ai) joins as a guest whose name says it is taking notes, and turns what is said into text. We don't record the sound. What was said is kept as text with that chat, and is deleted with it.</p>
<h2>GitHub</h2>
<p>Coder reaches your GitHub account only if you choose to connect it, and only to do what you ask, such as reading a repository or opening a pull request. In a cloud chat your GitHub sign-in stays on our server and is never put on the computer the chat runs on. You can disconnect it at any time.</p>
<h2>The phone app</h2>
<p>The phone app asks for the microphone the first time you use voice typing or talk with Mate, and takes a photo or a file only when you attach one. What Mate may use on it is under Your phone, above; apart from that, it doesn't read your contacts or your location, and it never reads your other apps. If you turn on notifications, we keep the address your phone gives us for them, and each notice passes through Apple's or Google's notification service with a short title and line about the chat. It stops when you turn notifications off or sign out, and the address is deleted then or with your account.</p>
<h2>What we don't do</h2>
<p>We do not sell your data. We do not show ads, and we do not use your data for advertising.</p>
<h2>Deleting your account</h2>
<p>You can delete your account yourself: in the Go Farther app, open Profile, then Delete account, and type DELETE to confirm. This removes what your account has on Go Farther: settings, connectors, plugins, pages, chat records and cloud chats with their files, and the account can't be signed in to again. The cloud computers we run for your account are deleted too, with every copy of them; a copy on a backup disk that isn't connected at that moment is deleted once it is. Chats, memory and files on your computer aren't touched; Delete data on this computer, in Profile, removes the chats and memory there. You can also email us (see Contact below) from the email you sign in with.</p>
<h2>Your rights</h2>
<p>You can see and change your settings, and delete chats or your whole account, yourself. Depending on where you live, the law may also give you the right to ask for a copy of your data, to have it corrected or deleted, or to object to how it is used. To ask, open a Coder chat, type /feedback, and write what you need.</p>
<h2>Changes</h2>
<p>If this policy changes, the new text is on this page and the date at the top changes too. Look here from time to time.</p>`, UPDATED.privacy);

const TERMS = page("Terms of Service", `
<p>These terms cover your use of Go Farther (gofarther.dev, including its desktop and phone apps). By using it, you agree to them.</p>
<h2>Access</h2>
<p>Go Farther is in testing. Access may be limited to invited accounts, and we may limit or remove access at any time.</p>
<h2>Use at your own risk</h2>
<p>Coder and Mate are AI tools. They can make mistakes, and their answers and code may be wrong or incomplete. Check their work before you rely on it.</p>
<h2>Your code and your changes</h2>
<p>You are responsible for the code changes Coder makes for you, for reviewing them, and for what you run, commit, push or deploy. Keep backups of anything important.</p>
<h2>Cloud chats</h2>
<p>Where cloud chats are on for your account, they run on a computer we run, with a limit on its memory and storage, and it can be busy, stop or be replaced. Keep your own copy of anything important: save code to GitHub, and download files you need.</p>
<h2>Acceptable use</h2>
<p>Don't use Go Farther to break the law, to harm others, or to attack or overload the service or anyone else's.</p>
<h2>Changes to the service</h2>
<p>The service can change or end at any time, with or without notice. These terms can change too; the date at the top shows the latest version.</p>
<h2>No warranty</h2>
<p>Go Farther is provided "as is" and "as available", without warranties of any kind, express or implied, including fitness for a particular purpose and non-infringement. To the extent the law allows, we are not liable for any loss or damage from using it.</p>
<h2>Privacy</h2>
<p>How we handle your data is in the <a href="/privacy">Privacy Policy</a>.</p>`, UPDATED.terms);

const PAGES = { privacy: PRIVACY, terms: TERMS };

/** Answers /privacy and /terms (GET/HEAD). */
/**
 * THE LINES ABOUT PAYING (2026-12-25), put in before a page's "Changes" part only while plans are switched on (`plans`): until then
 * there is nothing to pay for. A draft for a lawyer to read before the switch (README.md, "Memberships").
 */
const PAID = {
  privacy: `<h2 id="payment">Payment</h2>
<p>If you buy a plan, you type your card into Stripe's own form, on our payment page or on a page run by Stripe. Your card number goes to Stripe and never reaches us. Stripe's form also looks at your browser and computer, to tell real payments from fraud. We send Stripe your email address and an account number, and get back what you bought, when it renews and whether it was paid. We keep that, and how much of your plan you have used, while you have an account. We don't keep what you typed as part of this count. Stripe keeps its own records of payments as the law requires; see <a href="https://stripe.com/privacy">Stripe's privacy policy</a>.</p>
`,
  terms: `<h2 id="plans">Plans and payment</h2>
<p>The plans for one person are ${PLANS.map((p) => p.name + " (" + money(p.cents) + " a month, or " + money(priceOf(p.id, "year")) + " a year)").join(", ").replace(/, (?=[^,]*$)/, " and ")}, plus tax where it applies. They have the same features; the amount of use is different. The use is given each month, also when you pay by the year. It is shown in Settings, under Usage. When it is used up, new work waits until it starts again, or until you buy more. We never charge you for going over.</p>
<p><b>Renewal.</b> A plan renews by itself, every month or every year as you chose, and your card is charged its full price plus tax each time, until you cancel. A yearly plan is paid for the whole year at once: ${YEAR_PAYS} months' price for 12 months. You get an email well before a yearly plan renews, with the date, the price and how to cancel.</p>
<p><b>Changing your plan.</b> When you go to a bigger plan, or from paying monthly to yearly, it starts at once: you are shown what it costs first, and what is left of your old plan is taken off it. When you go to a smaller plan, or from yearly to monthly, it starts when what you have paid for ends.</p>
<p><b>Cancelling.</b> You can cancel any time in Settings, under Billing (in the phone app: under Usage), with no call and no questions. The plan then runs to the end of the month or the year you paid for and doesn't renew. Cancelling doesn't by itself pay back what you paid; see Refunds. Deleting your account cancels it at once.</p>
<p><b>Packs.</b> A pack is ${money(PLAN.packCents)} plus tax, paid once. Packs are off until you turn on "Buy more", and never go over the monthly limit you set. A pack is used after the plan's own amount and doesn't run out with the month.</p>
<p><b>Fourteen days to change your mind.</b> If you live in the European Economic Area, the United Kingdom or Switzerland, you can cancel a plan or a pack within 14 days of buying it, without giving a reason, and get your money back. Write to us and say so. By using it in those 14 days you ask us to start at once, and we may keep a fair part of the price for what you used.</p>
<p><b>Refunds.</b> If something went wrong, write to us within 14 days of a payment and we'll look at it fairly. Where the law gives you a right to a refund, you have it. For a yearly plan this counts from the day the year was paid, at the start and at each renewal. When a payment for a plan is refunded in full, the plan ends.</p>
<p><b>If a payment fails.</b> The plan keeps running, with less use, for ${PLAN.graceDays} days while your card is tried again, then pauses until it is paid. Nothing is deleted: your chats, files and settings stay.</p>
<p><b>Price changes.</b> We'll email you at least 30 days before a price change, and you can cancel before it starts.</p>
<p>Payments are handled by Stripe, which may be the seller named on your receipt.</p>
`,
};
/**
 * THE LINES ABOUT TEAMS (2026-12-25), only while teams are switched on. A DRAFT FOR A LAWYER to read before that: who may read whose
 * chats, the yes that is asked for, and the company's own duty to tell the people who work for it (README.md, "Teams").
 */
const TEAMS = {
  privacy: `<h2 id="teams">Teams</h2>
<p>If you join a team, you have a place in it that is apart from your Personal one. The team's work is kept for the team, and its admin, the person who pays for the team, decides about it.</p>
<p><b>Your team's admin can view your work and messages in this team.</b> That is your cloud chats with Coder and with Mates there, and the team's messages you can see yourself. They can only look: nothing can be sent, changed or deleted for you. The admin can also let people with a Premium seat view the same of people with a Standard seat; this is off until the admin turns it on. Nobody can view the admin's. You are told this before you join, nothing is shared before you press "Join" or "I agree", and you are asked again when more people could view it than you agreed to. Each time somebody opens your work it is written down, and you can see when a chat or your messages were opened, and by whom.</p>
<p><b>What is not shown to them:</b> your personal account, your passwords, saved logins and Vault, the sign-ins of your connectors, and chats on your own computer. The team can see that a chat on your computer exists and when, not its words. We hide keys and passwords we recognise in a chat, but don't write one in a chat that others can read.</p>
<p><b>What the team sees about you:</b> the name, picture and "what you do" you choose for the team, your email address, your seat, when you last worked, the names of your chats, and to the admin how much of your use is gone.</p>
<p><b>If you leave or are removed,</b> you lose the team's place at once and the chats made there stay with the team. You can save a copy of your chats before that. If the admin deletes the team, its chats and files are deleted for good after 14 days.</p>
<p><b>If your company runs the team,</b> it decides why and how people's work in it is looked at, and we handle that data for it. It must have a lawful reason, tell the people who work for it before they start, and ask them where the law says so. In parts of the United States an employer must give written notice before it monitors electronic work, for example in New York, Connecticut and Delaware. Our question in the app doesn't take the place of that.</p>
`,
  terms: `<h2 id="teams">Teams</h2>
<p><b>The admin.</b> The person who buys a team is its admin: they pay for it, invite and remove people, choose their seats, and set what the team shares and can use. They can hand it to somebody with a Premium seat, who then has all of that. A person can be in one team at a time, and can have a personal plan beside it, paid for separately.</p>
<p><b>Paying.</b> A team starts at ${money(teamStart("month"))} a month: the admin's Premium seat and one Standard seat. The admin decides how many seats the team has, and each bill is for that number, whether somebody has the seat or it is empty: ${TEAM.seats.map((x, i) => money(x.cents) + " a month for a " + x.name + " seat").join(", ").replace(/, (?=[^,]*$)/, " or ")}. A year costs ${YEAR_PAYS} months' price. Plus tax where it applies. More seats can be added at any time, and are paid for at once for the days that are left. Fewer count from the next bill; only empty seats can be taken off, and nothing is paid back. The seat of somebody who leaves stays in the team, empty, until the admin gives it to somebody else or takes it off. Nobody's joining adds a seat to the bill, unless the admin lets people in through the company's sign-in join by themselves: then each new person can add one. A team is up to ${TEAM.maxPeople} people.</p>
<p><b>Use.</b> Each seat has its own amount of use each month. When it is used up, that person's new work waits. Only the admin can give more, and sees the price first; nothing is charged by itself.</p>
<p><b>If a payment fails or the plan ends.</b> The team works for ${PLAN.graceDays} days more after a failed payment, then it is read only until it is paid. After a cancelled plan's last day it is read only, and people can save a copy of their chats.</p>
<p><b>Work belongs to the team.</b> Between you and the team, what is made in the team's place is the team's, unless you agreed otherwise with it.</p>
<p><b>What the admin can view.</b> The team's admin can view your work and messages in the team, as the <a href="/privacy#teams">Privacy Policy</a> says. By joining, you agree to that.</p>
<p><b>If you are a team's admin,</b> you promise that you may look at what its people write to the AI and to each other there, that you tell them so before they use it, in writing where the law asks for that, and that you ask for their agreement where it is needed. You don't use it to look into things you have no right to know, such as health, a union or private life.</p>
`,
};
/**
 * THE LINES ABOUT A TEAM'S MESSAGES (2026-12-25), only while they are switched on (CODER_MESSAGES, with teams). They say what is so in
 * src/messages-seal.mjs and src/messages-ai.mjs: change them together.
 */
const MESSAGES = {
  privacy: `<h2 id="messages">Messages in a team</h2>
<p>What people in a team write to each other, and the files, pictures and chats they put there, is encrypted before we store it. Who is in a chat, when something was written and how big a file is are stored as they are.</p>
<p><b>Who can read them.</b> The people in that chat, and your team's admin, who can view your messages in this team without being in the chat. If the admin has turned it on, people with a Premium seat can view the messages of people with a Standard seat too, but not a private chat with somebody whose work they may not view. Looking marks nothing as read, and is written down in the team's activity.</p>
<p><b>They are not end-to-end encrypted.</b> We hold the key, so we are technically able to open them. We don't look at them unless the law makes us, or somebody reports abuse.</p>
<p><b>If somebody calls their Mate with @,</b> that message with its files, and the messages it replies to with the names of who wrote them, go to their Mate and to the AI model provider. They are also kept in that person's own chat with the Mate, like anything else asked there. Mates get nothing else from Messages.</p>
<p>What you wrote stays for the others in the chat when you leave the team or delete your account, without your name once the account is deleted. You can delete a message of yours before that.</p>
`,
  terms: "",
};
const paid = (key, plans, teams, messages) => { const at = PAGES[key].indexOf("<h2>Changes"); return PAGES[key].slice(0, at) + (plans ? PAID[key] : "") + (teams ? TEAMS[key] : "") + (messages ? MESSAGES[key] : "") + PAGES[key].slice(at); };

export function handleLegal(request, pathname, { plans = false, teams = false, messages = false } = {}) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const html = plans || teams || messages ? paid(LEGAL_PATHS[pathname], plans, teams, messages) : PAGES[LEGAL_PATHS[pathname]];
  return new Response(request.method === "HEAD" ? null : html, { status: 200, headers: {
    "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300",
    "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
  } });
}
