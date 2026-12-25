/**
 * THE PRIVACY POLICY AND TERMS OF SERVICE (2026-12-13): two plain public pages, /privacy and /terms, that Google's
 * sign-in consent screen links to. No sign-in, no scripts, the app's light look with system fonts.
 */
export const LEGAL_PATHS = Object.freeze({ "/privacy": "privacy", "/terms": "terms" });
export const isLegalPath = (p) => Object.hasOwn(LEGAL_PATHS, p);

/** When each page last changed (2026-12-24: chats kept on the person's computer, and cloud chats; 2026-12-25: what Mate uses on a phone). */
const UPDATED = { privacy: "Last updated: 2026-12-25", terms: "Last updated: 2026-12-24" };
const CONTACT = "Contact: see the support email on gofarther.dev";

function page(title, body, updated) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} - Go Farther</title>
<style>body{margin:0;background:#faf9f7;color:#1f1e1d;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:680px;margin:0 auto;padding:40px 16px 64px}h1{font-size:28px;font-weight:600;margin:0 0 4px}
h2{font-size:18px;font-weight:600;margin:28px 0 6px}p,li{color:#3d3c3a}.upd{color:#6b7280;font-size:14px;margin:0 0 24px}
a{color:#1f1e1d}.back{display:inline-block;margin-bottom:24px;font-size:14px;color:#6b7280}ul{padding-left:20px}</style></head>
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
<p>Cloud chats are turned on account by account; if yours doesn't have them yet, nothing here applies to you. A cloud chat runs on a computer we run for your account, separate from other accounts' computers. The files it works on, a copy of the GitHub project you chose or files made in the chat, are kept on that computer until you delete the chat. Its history is stored with your account, so you can open it on the website, in the phone app and in the desktop app. What Mate remembers, its files and its schedules are kept the same way when it runs in the cloud.</p>
<h2>Your phone</h2>
<p>If you use Go Farther's phone app, Mate can use your phone's calendar, reminders, contacts, alarms, location and photos, and open a map, a call or a message ready for you to send. It does so only when a job you gave it needs it, only after your phone has asked you, and never to follow you: your location is read once each time. What it reads (such as the events or the person it looked up, or a photo you pick) goes into that chat, is stored with it, and is sent to the AI model that answers there. We also keep the phone's name and which of these are on, until you sign out on it or remove it. A request that could not reach your phone is kept for an hour. You can switch each one off in Mate's Settings, This phone, or in your phone's own settings.</p>
<h2>Connectors</h2>
<p>Your connectors' sign-ins are kept with your account, encrypted. The questions Coder and Mate send to a connector, and its answers, pass through our server, for chats on your computer and in the cloud. A connector you set up to run on your own computer talks to its service from there.</p>
<h2>How long we keep chats</h2>
<p>You choose in Settings, General, Keep chats for. It starts at 30 days without activity. Older chats are deleted when you open the app, once you have answered the question it asks the first time. You can also delete a chat yourself at any time. A private chat's words and steps are not saved on our servers.</p>
<h2>Feedback reports</h2>
<p>A feedback report is sent only when you press Send. We then store what you wrote, your account id, the time, your app version, system and AI model, and the conversation if you chose to add it; the Go Farther team may also get the report by email, without the conversation. Deleting your account deletes the stored report, but not an email already sent.</p>
<h2>The AI model</h2>
<p>What you type to Coder or Mate, and the files and context they need, are sent through our server to a third-party AI model provider to produce answers.</p>
<h2>Mate's phone calls and meetings</h2>
<p>These are turned on account by account; if yours doesn't have them, nothing here applies to you. When Mate makes a phone call for you, the number and the sound of the call pass through a phone company (Twilio) and our AI model provider, and the call says at its start that it is an AI assistant and that it takes notes. When Mate joins a meeting, a meeting service (Recall.ai) joins as a guest whose name says it is taking notes, and turns what is said into text. We don't record the sound. What was said is kept as text with that chat, and is deleted with it.</p>
<h2>GitHub</h2>
<p>Coder reaches your GitHub account only if you choose to connect it, and only to do what you ask, such as reading a repository or opening a pull request. In a cloud chat your GitHub sign-in stays on our server and is never put on the computer the chat runs on. You can disconnect it at any time.</p>
<h2>The phone app</h2>
<p>The phone app asks for the microphone the first time you use voice typing, and takes a photo or a file only when you attach one. What Mate may use on it is under Your phone, above; apart from that, it doesn't read your contacts or your location, and it never reads your other apps. If you turn on notifications, we keep the address your phone gives us for them, and each notice passes through Apple's or Google's notification service with a short title and line about the chat. It stops when you turn notifications off or sign out, and the address is deleted then or with your account.</p>
<h2>What we don't do</h2>
<p>We do not sell your data. We do not show ads, and we do not use your data for advertising.</p>
<h2>Deleting your account</h2>
<p>You can delete your account yourself: in the Go Farther app, open Profile, then Delete account, and type DELETE to confirm. This removes what your account has on Go Farther: settings, connectors, plugins, pages, chat records and cloud chats with their files, and the account can't be signed in to again. Chats, memory and files on your computer aren't touched; Delete data on this computer, in Profile, removes the chats and memory there. You can also email us (see Contact below) from the email you sign in with.</p>
<h2>Changes</h2>
<p>If this policy changes, the date at the top changes too.</p>`, UPDATED.privacy);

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
export function handleLegal(request, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const html = PAGES[LEGAL_PATHS[pathname]];
  return new Response(request.method === "HEAD" ? null : html, { status: 200, headers: {
    "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
  } });
}
