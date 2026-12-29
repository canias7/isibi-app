# Future changes

Ideas the owner wants kept for later, in plain English. Newest first. An entry that has since been built says so
under "Built".

## Screen control on a live-video model (owner, 2026-12-21)

**Status:** on hold. Screen control waits; the owner plans to move it to an OpenAI model later (like ChatGPT's Skydive:
one model that hears the voice and watches a live video of the screen while it acts).

- Why: Grok takes still pictures only, so the screen helper works step by step (act, look, think) and is slow; it got lost
  in an app's sidebar for minutes in the owner's test. The app already watches the screen like a video (3 times a second,
  computer-feed.js) and has a "live-video" slot for a model that takes a stream; no model we use has it yet.
- Found in testing on 2026-12-21 and left for then: spoken "still clicking" chatter (Skydive shows short text on the
  screen instead), no way to add to a running task, "what do you see" refused while a task waits, the helper's report
  mixed into the person's words in the transcript, the voice reading its own guidance aloud, a "menu bar" permission
  question, starting before the person finished, app names misheard ("Cloud" for "Claude").
- Done before the hold: click to take over (not mouse moves), the Effort row, the Full crash fix, the Dock icon.

## SSO (single sign-on) for teams (owner, 2026-12-20)

**Status:** later, when Go Farther is sold to companies and teams.

- A company's staff sign in through the company's own login system (Okta, Microsoft Entra, Google Workspace) with
  "Sign in with SSO", instead of their own email, Google or GitHub.
- The company adds and removes people in one place, and its own rules (like two-factor) apply.
- Usually part of a business plan, as Claude, Slack and Notion do it. Not needed for personal accounts today.

## Fully remove a deleted account's sign-in (owner, 2026-12-19)

**Status:** later, before the app opens to the public (owner agreed to leave it for now).

- Delete account removes the account's data and blocks its sign-in, but the email stays in Supabase's sign-in list
  (the Worker has no Supabase admin key, on purpose).
- Plan: a daily GitHub job, which already has the admin key, removes the emails of accounts marked deleted
  (`coder/deleted/<uid>.json`), so the live Worker never holds that key. Then the person can sign up again later.

## A "Stable" choice for Coder's updates (owner, 2026-12-19)

**Status:** later (owner, 2026-12-19: "Ok next", after hearing the trade-offs).

- Like Claude Code's release channels: Latest (today), Stable (only updates out for a week), or stay on a version.
- Kept forced for now: few testers, frequent deploys, and updates are signed. Add it when there are real users or teams.

## Trusted devices for Remote Control (owner, 2026-12-19)

**Status:** skipped for now (owner, 2026-12-19: "Skip remote control for now").

- Like Claude Code's trusted devices: a new phone must be allowed on the computer before it can steer a local chat;
  a Devices list (last used, remove one) and "Log out of all devices". Today any device signed in to the account can.

## Safe mode (owner, 2026-12-19)

**Status:** not now (owner, 2026-12-19: "Nah no rn").

- Like Claude Code's safe mode: start with plugins, connectors, hooks and custom settings off, to get out of a broken
  add-on. A "Start in safe mode" item in the tray menu and a "Safe mode" label at the top of Coder.

## A way to report security problems (owner, 2026-12-19)

**Status:** on hold (owner, 2026-12-19: "Hold this for now").

- Like Claude Code's security page: say where to report a security problem privately.
- A standard security file in the repo (GitHub then offers private reporting to the owner), and a "Report a security
  problem" line with a contact email on the Privacy page and in the guide. Needs the owner's choice of email, or
  GitHub's private reporting only.

## A fuller Privacy page (owner, 2026-12-19)

**Status:** not built; kept for later (owner, 2026-12-19: "No rn, note it for the future").

- Name the AI provider (xAI, Grok), and say that the voice (audio) and screen control (pictures of the screen) go to it.
- Say who else gets what: Supabase (sign-in), Cloudflare (storage).
- Say how long chats' records, settings and account data are kept, and whether xAI trains on what is sent (check
  xAI's current terms first).
- Like Claude Code's data-usage and privacy pages. Have someone check it before the app opens to the public.

## Run everything in a container (owner, 2026-12-19)

**Status:** not built; kept for later (owner, 2026-12-19: "Yes do that").

- **What it is:** like Claude Code's dev container option, a setting that runs a whole local chat, its plugins,
  connectors and hooks included, inside a container that sees only the project folder.
- **Today:** Coder's sandbox (`/sandbox`) fences only the commands Coder runs, as Claude Code's sandbox does by
  default. Plugins, connectors and hooks run as normal programs on the computer, and folder trust asks first.
- **Why later:** it needs Docker on the person's computer (a big install) and is mostly used by teams.

## Computer control (owner, 2026-12-17)

**Status:** built on the branch `helper-computer-1217` (2026-12-17, made from `helper-voice-1217`), not merged or deployed. It needs a real test on a Mac and on Windows (the clicks, keys and button lists go through each system's own helper), then a live test with Grok. See owner-notes 2026-12-17 "Computer control". The owner wants it for Coder's chats and for the voice command center.

- **Like Claude Code's computer use** (docs read first): the last resort after connectors, terminal commands and the
  Browser pane; for native apps, settings panels and tools with no API. Browsers view only, terminals and code editors
  click only through it.
- **Our own tools**, because xAI's API has no built-in computer tool (as far as known): screenshot (shrunk to about
  1372x887), click / double_click / right_click, type, key, scroll, drag, open_app, wait. Voice versions follow the "2"
  naming rule. Later, other models get their own picker (owner: "it wont be an issue").
- **Accuracy:** use the screen's accessibility list of buttons ("button Save at 512,300") so Grok clicks by name; a grid
  on the screenshot as backup; check after every action and retry.
- **Ideas taken from OpenAI's Skydive** (launched 2026-12-14; owner: "all of those"):
  1. Moving the mouse takes over at once; the person always wins.
  2. A few seconds' pause, with a chance to stop, before sending a message or permanently deleting.
  3. Drawing on the dark overlay: circle or point at things on the screen.
  4. Start on the first step while the person is still talking.
  5. The same key that starts it (double Shift) stops it; Esc twice too.
  6. A live video feed of the screen, not screenshots (owner, 2026-12-17: "add it with the video only, not the
     screenshots"). See Video below.
- **What it adds** (explained to the owner): today Coder works behind the screen (files, commands, opening an app by
  command, its own Browser pane, connectors). Computer control lets it work on the screen: see any app, move the mouse,
  click, type, use shortcuts, drag and scroll inside real apps.
- **Turning it on (owner, 2026-12-17: "lets do it like that, with how our permission work"):** no separate switch. A
  "Computer control" row on the Permissions page, with its own Manual and Auto choice like every row: Never (the default,
  off), Ask (the first time Coder needs an app, a card: Allow for this chat / Deny), Always allow. Whatever the row says:
  risky apps (terminals, Finder / File Explorer, System Settings, password managers) still ask; denied apps are never
  touched; the Skydive rules stay on. On a Mac the first Ask or Always allow asks for Accessibility and Screen Recording.
  A difference from Claude Code, which always asks per app.
- **Video only (owner, 2026-12-17: "the code is built just different model will handel it differently"; "add it with
  the video only, not the screenshots"):** one screen feed, built once: while computer control runs, the app records the
  screen as a live video stream. The model in the picker decides how it is used. A model that takes live video (like
  Google's Astra / Gemini Live, OpenAI's for Skydive) gets the stream itself: fast and smooth. Grok takes no video
  (xAI's voice line is sound only; its chat models take still pictures), so for Grok the feed hands over its newest
  frames, only when the screen changed: slower and rougher, but the same feature and the same code. No separate
  screenshot tool. The button list stays for accuracy. The tools stay the same.
- **App levels (owner, 2026-12-17: "full"):** no view-only or click-only levels, unlike Claude Code: every allowed app
  gets full control (click, type, drag, shortcuts). The risky apps still always ask first.
- **Denied apps (owner, 2026-12-17: "yes, like the environment for sites"):** a list of apps computer control never
  touches, shown and edited like the environment's list of sites (+ Add, x to remove). It starts with password managers
  (1Password, Bitwarden), banking apps and Keychain Access, which the person can remove.
- **While it works (owner, 2026-12-17: "ours"):** a thin glowing border around the whole screen and a small "Coder is
  using your computer · Esc to stop" tag at the top. Other apps are not hidden (unlike Claude Code). Coder's own window
  is left out of its screenshots.
- **One chat at a time (owner, 2026-12-17: "lets leave it at 1 for now"):** only one chat controls the computer; a second
  one waits in line and goes when the first is done; the tag says which chat is in control. Later idea: background control
  (the screen-reader controls on Mac and Windows press buttons without the real mouse) on Coder's own Space / virtual
  desktop, so several chats could work at once and only real-mouse jobs wait.
- **CHANGED (owner, 2026-12-17): a switch in Settings, not a Permissions row.** One on/off switch for the whole app,
  like Remote Control's, in Settings; off by default. No Ask cards per app (so no question of how long an Allow lasts).
  The apps list sits with it and works like the environment's list of sites. Supersedes the Permissions-row and
  per-app-card bullets above.
- **Both can use it:** Coder's chats and the voice command center. The voice's copies follow the "2" naming rule.
- **Apps (owner, 2026-12-17: "full, limited and none"), like the environment's network access:** Computer control in
  Settings has three choices instead of a bare switch: None (the default: off), Limited (a list of apps, one per line;
  listed apps are used freely, any other app asks first: "Coder wants to use Excel. Allow?"), Full (any app). Password
  managers, banking apps and Keychain Access stay blocked in Full and Limited unless the person removes them.
- **The Limited question (owner, 2026-12-17):** "Coder wants to use Excel. Allow?" has two answers, both for that chat
  only: Allow once (this time; it asks again next time) and Always in this chat (no more asking about that app in that
  chat). Neither adds the app to the Limited list; a new chat asks again. Plus Deny.
- **Typing by paste (2026-12-18, owner: "paste instead of key by key"):** the type step pastes the text and puts the
  person's clipboard back, instead of pressing keys one by one: on GitHub's real Mac the keystrokes were changed by the
  Mac's auto-capitalization ("hello" became "Hello"), and smart quotes and autocorrect would change code the same way
  (Open Interpreter and Agent S paste for this reason). Keys stay for shortcuts and as the fallback for a field that refuses
  paste. The field is read back after (as browser-use and Microsoft UFO do) and the model is told plainly when it shows
  something else. An optional clear empties the field first. Built on `helper-ccpaste-1218`.
- Still to decide: nothing; ready to build when the owner says.
- (old list of open items, now settled):, the glowing border while it works, one chat at
  a time.

## Voice mode from anywhere on the computer (owner, 2026-12-17)

**For later (owner, 2026-12-18: "note it for later on"): ignoring background speech.** Gemini Live's "proactive audio" lets
the model stay quiet on speech not meant for it; Grok Voice has no such feature. Later: a prompt rule to ignore speech that
clearly isn't for it (TV, someone talking to another person) and ask briefly when unsure. The mic mute button and the mic's
noise suppression and echo cancellation are already in.

**Status:** built on the branch `helper-voice-1217` (2026-12-17); the owner's one-chat-at-a-time design built on
`helper-voicechat-1217` (2026-12-17). Not merged or deployed; needs a live paid test with the owner. See owner-notes
2026-12-17 "Voice mode from anywhere" and "Voice mode talks in one chat at a time".

- A person with the desktop app presses a shortcut anywhere on the computer (a key combination such as Option+Space; a single
  key like Command or Fn alone needs a low-level key hook and, on a Mac, Input Monitoring permission). The app keeps running in
  the menu bar or tray for this.
- **Voice mode, not dictation:** they talk, Coder works in a chat and answers out loud, and they can talk back; Esc or the key
  ends it. (Dictation in the message box, `/voice`, already exists.)
- **The look the owner picked** (mockup "1", docs/screens/voice-mode-bar-1217.png): no bar or box, only a black sound wave
  floating above the Dock at the bottom centre, and the screen going dark from the bottom up, fading out about halfway up
  ("like if the computer was possessed"). The wave has a thin light edge so it shows on the dark. It moves with the voice.
- **Decided (owner, 2026-12-17), and built:**
  1. On by default. On a Mac, the Accessibility prompt comes the first time double Shift is needed, after a short explanation.
  2. The voice talks in ONE chat at a time: the chat open on screen, or "New chat". Everything said goes there; the voice reads
     back that chat's answers and approvals. No running or reporting on several chats. Acting on another chat means switching.
  3. A picker pill above the wave, "Talking in <chat> ▾": New chat (⌘N), then Recent, the 5 newest local chats (⌘1–⌘5), ✓ on
     the current one, dim "working" / "needs you". Switching by voice too (the app matches the title). On a switch the voice
     gets the chat's recent messages and new instructions.
  4. The model, effort and mode pills are the picked chat's own (for New chat, what the new chat will use). Nothing shared.
  5. Other chats: only "needs you" is announced, as a small line above the bubble ("<chat> needs you · Switch ⌘N", amber dot),
     said once. Finished and failed chats elsewhere stay quiet. "Stop telling me about X" mutes X until the bubble closes.
  6. The picked chat shows "Voice chat in progress" in the sidebar. The talk is not added to the chat (owner, 2026-12-17: "keep
     the transcript but that doesn't go into the actual chat"): when the person wants something done, the voice sends the chat
     its own message, shown like a message from another chat (purple bubble named "Voice", the voice's badge), and Coder's
     answer comes back to the voice; the transcript stays in voice mode (the Transcript pill, kept on the computer).
  7. xAI: pinned to grok-voice-3.0; chat titles, "Coder" and folder and repo names sent as key terms; resumption within 30
     minutes, otherwise our own summary; approvals stay spoken.
  8. Natural talk (owner, 2026-12-17: "instead of the ai just reading it, talking naturally like summarizing"): the voice
     retells Coder's answers, approvals, problems and plans in its own words, 1–3 short sentences with the result first, no
     code, paths, lists or formatting unless asked; "read it exactly" reads it word for word. Coder's answers reach the
     voice as a marked report to retell, never as its own words.
- The "Transcript" pill stays (owner, 2026-12-17: "keep the transcript"), and it is the only place the talk is shown.
- **Added 2026-12-18 (branch `helper-voiceidle-1218`, not merged or deployed):**
  - The one check-in, with Grok's built-in idle timer (owner's decision): about 10 s of quiet after the voice is done, it
    checks in once in its own words; 7 s more of quiet and the paid line closes (the bubble stays). Only one per quiet stretch;
    none while Coder works on what the voice sent it, while muted, or after a "needs you" line. "Always connected" unchanged.
  - Spoken progress (owner-approved): one short line before handing work over; then, if Coder is still working, a short
    update of what it is doing every 30 s (the first at 30 s), at most 4; never over the person; "stop updating me" stops them.
  - Saying developer words right (owner-approved): codes and versions character by character, code summed up, not read out;
    a pronunciation table sent as xAI's `replace`.
  - **To check live:** that xAI sends `input_audio_buffer.timeout_triggered` (its API reference names it) and how long after
    the answer it fires (if it counts from when xAI finished sending, not from when the sound finished playing, a long answer
    could be followed by the check-in too soon; then raise `IDLE_MS` or turn the timer on at the end of playback); that
    `idle_timeout_ms: null` really turns it off; that `replace` keys with a dot (".md") match inside a file name like
    "notes.md"; and how the progress lines sound.

**The plan as written before the owner's decisions above** (kept from main; where it differs, the decisions win:
one chat at a time, the picked chat's own settings, approvals spoken, not shown):

**Status then:** being built (owner, 2026-12-17: "u can start building it already").

- **What it is: a command center, not dictation.** The person talks; it hands the work to Coder's chats, watches them and
  reports back out loud when they finish or need the person ("a quicker way to use coder"). It does not write code itself.
  (Dictation in the message box, `/voice`, already exists. Claude's desktop app has a voice call inside one chat, "Talk to
  Claude"; ours works from anywhere and oversees every chat.)
- **How it talks: speech to speech**, xAI's Grok Voice (`grok-voice-latest`, WebSocket `wss://api.x.ai/v1/realtime`), with
  function tools such as start a chat, send to a chat, what is running, stop a chat, read a result. $0.08 a minute while the
  wave is up; the chats it starts cost tokens as usual. Any paid test needs the owner's approval first.
- **The look** (mockup "1", docs/screens/voice-mode-bar-1217.png): only a black sound wave with a thin light edge floating
  above the Dock, the screen going dark from the bottom up and fading out about halfway ("like if the computer was possessed").
- **Controls beside the wave** (docs/screens/voice-mode-controls-1217.png):
  - Left, the voice only: voice model (Grok Voice), the voice (all 26 of xAI's voices, Eve by default, each with a play-a-sample
    button; docs/screens/voice-mode-voices-1217.png), and a small "1.0x" pill that opens a speed slider from 0.7x to 1.5x
    (docs/screens/voice-mode-speed-1217.png). No effort setting on this side.
  - Right, Coder's chat: model (Grok now; GPT models later), effort, and Manual / Plan / Auto. These are the same setting as
    the message box's, not a copy: changing either changes both.
  - In Manual, an approval card pops up just above the wave and can also be answered by voice ("yes, allow it").
  - xAI's voices: Eve, Ara, Rex, Leo, Sal, Carina, Zagan, Helix, Orion, Luna, Iris, Altair, Zenith, Perseus, Helios, Lux,
    Kepler, Rigel, Cosmo, Celeste, Ursa, Sirius, Lumen, Castor, Naksh, Atlas. Every voice speaks all 20+ languages. Custom
    (cloned) voices exist (US only, not Illinois; 30 free made in xAI's console) and could be a later extra.
- **The key: double Shift by default, changeable in Settings.**
  - Only a clean double tap counts: Shift pressed and released twice within about a third of a second, with no other key in
    between, so typing capitals or ALL CAPS never fires it. Press once more, or Esc, to close.
  - It needs a low-level key hook. On a Mac the first use asks for Input Monitoring; if the person says no, the app falls back
    to Option+Space and says so once. On Windows there is no prompt; the app must never record anything but that tap.
  - Settings offers: Double Shift (default), Option+Space on Mac / Ctrl+Space on Windows, hold a key to talk, or record your
    own shortcut.
  - The app keeps running in the menu bar or tray for this.
- **Mute and volume** (owner, 2026-12-17): a mic button (red with a slash when muted; the wave goes flat) and a speaker
  button that opens a volume slider for the AI's voice only; both on the left, after the speed pill.
- **Transcript** (owner, 2026-12-17, docs/screens/voice-mode-transcript-1217.png): a "Transcript" pill at the end of the
  right side, off by default. Open, there is no box: the bottom darkness rises much higher and the conversation floats on it
  above the wave, the AI on the left and the person on the right, older lines fading. While it is open the wave turns white
  so it shows on the dark.
- **Context:** the voice remembers while connected; the app keeps the transcript and sends a short summary plus the last
  few exchanges each time the line reconnects. Chats keep their own context; the voice reads them only as summaries.
- **Memory** (owner, 2026-12-17: "this is important"): it reads Coder's Memory notes when it connects, can save to them
  by voice ("remember that ..."; they show on the Memory page), and keeps a short summary of each closed voice conversation
  so it can recall past ones.
- **Which chats it reads and talks about:** a status board in the order of Claude Code's agents view: needs you first,
  then just finished or failed, then working, then done earlier (only if asked). "This chat" is the one open in the app;
  others are found by title (it asks if two match). It reports unasked only on needs-you, finished and failed, bundled
  into one sentence when several happen together; never progress chatter.
- **Status (2026-12-17):** the owner said to start building; a helper is building it on a branch. Computer control is planned
  separately.
- Open questions for later: which chat a request goes to (a new one or the last used), and whether the wave also shows text.

## The 25 connectors taken out on 2026-12-29

Tried up to the sign-in page. To bring one back: its line in `coder/src/coder-catalog.mjs` and its logo are in git history (the commit "Connectors: 25 taken out").

| Connector | Address | Why |
|---|---|---|
| Affinity | `https://mcp.affinity.co/mcp` | its sign-in does not know Go Farther |
| Autodesk Help | `https://api.aps.autodesk.com/knowledge/public/v1/mcp` | its sign-in does not know Go Farther |
| BioRender | `https://mcp.services.biorender.com/mcp` | does not allow our return address |
| Canva | `https://mcp.canva.com/mcp` | does not allow our return address; has a form to apply: https://www.canva.dev/docs/apps/mcp/access/ |
| Cortex | `https://mcp.cortex.io/mcp` | needs the customer's own address: `https://mcp.cortex.io/t/<tenant code>/mcp` |
| Expensify | `https://www.expensify.com/mcp` | does not allow our return address |
| Hygraph | `https://mcp.hygraph.com/mcp` | its sign-in page shows an error |
| Leonardo.Ai | `https://mcp.leonardo.ai/v2/mcp` | its sign-in does not know Go Farther |
| Lovable | `https://mcp.lovable.dev` | takes only apps registered with it: https://docs.lovable.dev/features/oauth-clients |
| MYOB | `https://mcp.myob.com/mcp` | its sign-in page shows an error |
| New Relic | `https://mcp.newrelic.com/mcp` | does not take our return address, though it registers us |
| PagerDuty | `https://mcp.pagerduty.com/mcp` | takes only apps registered with it: https://support.pagerduty.com/main/docs/pagerduty-mcp-server-integration-guide |
| RingCentral Team Chat | `https://mcp.labs.ringcentral.com/ringex/v1.1.0/team-chat` | does not take our return address, though it registers us |
| Shopify | `https://setup.shopify.com/mcp` | its sign-in does not know Go Farther |
| Squarespace | `https://mcp.squarespace.com/mcp` | says it could not check our client document |
| Storyblok | `https://mcp.storyblok.com/mcp` | registers only known apps |
| SurveyMonkey | `https://mcp.surveymonkey.com/mcp` | does not allow our return address |
| Vimeo | `https://mcp.vimeo.com/mcp` | does not allow our return address |
| Xero | `https://mcp.xero.com/mcp` | does not allow our return address |
| Zendesk | `https://mcp.zendesk.com/mcp` | its sign-in page is gone; probably needs the customer's own address |
| Namecheap | `https://mcp.namecheap.com/mcp` | not sure: went to an error page |
| Read AI | `https://api.read.ai/mcp` | not sure: its sign-in page did not answer |
| Crunchbase | `https://mcp.crunchbase.com/` | not sure: blocked the test browser |
| Product Hunt | `https://mcp.producthunt.com/mcp` | not sure: robot check before the sign-in page |
| WordPress.com | `https://public-api.wordpress.com/wpcom/v2/mcp/v1` | not sure: robot check before the sign-in page |

## The 33 connectors taken off Discover (owner, 2026-12-15: "dont put those 24 on the frontend, delete them for now")

**Status:** removed from the page, the connectors API and the catalog; their logo files deleted. Kept here so they can come back.

They were the owner's catalog servers whose sign-in refused to register Go Farther when tried on 2026-12-15 with Coder's own
sign-in code, and showed in Settings, Connectors, Discover under "Coming later" with the reason. A person can still add any of
them by its address with + Add, but the sign-in will refuse the same way.

**Sign-in only lets in apps on your computer (24):** their sign-in accepts only an app that signs in on the computer itself (a
loopback address such as http://127.0.0.1), not gofarther.dev's sign-in page.

| Company | Name | Group | Address |
|---|---|---|---|
| Plane | Plane | Project management | `https://mcp.plane.so/http/mcp` |
| Raindrop.io | Raindrop.io | Docs | `https://api.raindrop.io/rest/v2/ai/mcp` |
| Gamma | Gamma | Design | `https://mcp.gamma.app/mcp` |
| Dropbox | Dropbox | Storage | `https://mcp.dropbox.com/mcp` |
| Alpha Vantage | Alpha Vantage | Finance | `https://mcp.alphavantage.co/mcp` |
| Airwallex | Airwallex | Payments | `https://mcp.airwallex.com/mcp` |
| Mercado Pago | Mercado Pago | Payments | `https://mcp.mercadopago.com/mcp` |
| Square | Square | Payments | `https://mcp.squareup.com/mcp` |
| Lusha | Lusha | Sales and CRM | `https://mcp.lusha.com/mcp` |
| Intercom | Intercom | Support | `https://mcp.intercom.com/mcp` |
| Buffer | Buffer | Marketing | `https://mcp.buffer.com/mcp` |
| Postiz | Postiz | Marketing | `https://mcp.postiz.com/mcp-oauth-dynamic` |
| Semrush | Semrush | Marketing | `https://mcp.semrush.com/v1/mcp` |
| LinearB | LinearB | Analytics | `https://mcp.linearb.io/mcp` |
| RudderStack | RudderStack | Analytics | `https://mcp.rudderstack.com/mcp` |
| Adalo | Adalo | Developer tools | `https://mcp.adalo.com/mcp` |
| BrowserStack | BrowserStack | Developer tools | `https://mcp.browserstack.com/mcp` |
| CircleCI | CircleCI | Developer tools | `https://mcp.circleci.com/v1/mcp` |
| Emergent | Emergent | Developer tools | `https://mcp.emergent.sh` |
| Qase | Qase | Developer tools | `https://mcp.qase.io/mcp` |
| IFTTT | IFTTT | Automation | `https://ifttt.com/mcp` |
| Browserless | Browserless | AI | `https://mcp.browserless.io/mcp` |
| Nimble | Nimble | AI | `https://mcp.nimbleway.com/mcp` |
| ScrapingBee | ScrapingBee | AI | `https://mcp.scrapingbee.com/mcp` |

**Sign-in doesn't let new apps register (9):** their sign-in lets no new app register on its own.

| Company | Name | Group | Address |
|---|---|---|---|
| Figma | Figma | Design | `https://mcp.figma.com/mcp` |
| LSEG | LSEG Analytics | Finance | `https://api.analytics.lseg.com/lfa/mcp` |
| PitchBook | PitchBook | Finance | `https://mcp.pitchbook.com/mcp` |
| Gong | Gong | Sales and CRM | `https://mcp.gong.io/mcp` |
| Salesforce | Salesforce | Sales and CRM | `https://api.salesforce.com/platform/mcp/v1/platform/headless-360` |
| Salesloft | Salesloft | Sales and CRM | `https://mcp.salesloft.com/mcp` |
| ZoomInfo | ZoomInfo | Sales and CRM | `https://mcp.zoominfo.com/mcp` |
| Sprout Social | Sprout Social | Marketing | `https://mcp.sproutsocial.com/mcp` |
| Harness | Harness | Developer tools | `https://mcp.harness.io/mcp` |

Note: Claude's own Dropbox connector uses a partner address, `https://mcp.dropbox.com/claude_app_mcp`, not the public
`https://mcp.dropbox.com/mcp`, so Dropbox let Claude in as a registered partner.

Options for later:
- **Connect from this computer in the desktop app:** the desktop app would do the sign-in on the computer itself (a loopback
  address), which the 24 accept.
- **Ask each company to register Go Farther** as an app (as Dropbox did for Claude), which the 9 need and would also fix the 24.

## Manual mode back, and Auto that doesn't ask (owner, 2026-12-15: "put it on the list for after today's live testing")

**Built** (2026-12-15, branch `helper-perms-1215`, not deployed): the owner's design became Settings, Permissions with a
Manual list and an Auto list, per-command Bash and PowerShell rows, Connectors per tool, Special permissions, and the
Manual / Plan / Auto menu. See the owner-notes entry of 2026-12-15 "Permissions page and Manual mode" and
`coder/test/permissions-1215.test.mjs`. What follows is the original note.

- Why: in Auto today every tool on "Ask" still asks, so a scheduled task left overnight stops at the first Ask and waits; and
  there is no one-click "ask me before every change, just for this chat" now that Manual was dropped (2026-12-11).
- What, matching Claude Code's permission-modes docs ("Actions no mode auto-approves"; "How the classifier evaluates actions"):
  - The mode menu is Manual, Plan, Auto again (chat box, Schedule page, phone). Auto stays the default.
  - Manual: asks before edits and commands, except tools on "Always allow" and allow rules.
  - Auto: the starting-choice "Ask"s don't ask; the safety checker decides instead. A tool the owner set to "Ask" on purpose,
    and an Ask rule they wrote, still ask in Auto (Claude Code: an explicit ask rule prompts in every mode). "Never" and
    Block rules block in every mode. The always-ask exceptions stay: questions to the owner, connector tools marked
    always-ask (trades), outside-folder reads when that switch is on, critical removals, hook-script edits.
  - The Tools page has to tell the owner's own "Ask" from the starting choice, and show it on each row.
  - Schedule: the AI may set a task's mode when it creates one (shown on its Ask card), never Bypass; Manual on a schedule
    shows a note that the task waits for you on each change.
- Cost: in Auto the checker reviews many more actions, each a small Grok call; fewer clicks, slightly slower and dearer steps.
- Size: about a helper's day, plus updating the tests that pin "Auto follows the Tools page exactly", and a full live test.

## Agent teams — parked (owner, 2026-12-15: 'note it for now')

**Status:** parked; nothing built.

Claude Code's agent teams: one chat leads, and starts several teammates that each run as their own full session.
They share a task list, claim tasks from it, and message each other directly (not only through the lead); the lead
puts the results together. It suits work that splits into parts that can be done at the same time (review from
several angles, a bug with competing guesses). Unlike helpers, each teammate keeps its own whole conversation, so
**each teammate costs extra Grok calls** on top of the lead's, for every turn it takes. Coder has helpers and
chat-to-chat messages already; a team would need the owner's word on spending first.

## Full check of Claude Code's docs: what Coder is missing (2026-12-14, overnight)

**Status:** the owner asked for a check of "the entire docs" (plugins, skills, all of it) before going to sleep on
2026-12-14. Four read-only checks ran; nothing is built. Next step: go through them one at a time with the owner
("Claude Code's way / our way"), safety items first. Connectors are in the entry below this one.

### Safety (permissions, hooks, sandbox)
**Built (2026-12-15):** items 1 to 5 below, Claude Code's way (branch `helper-safety-1215`,
`coder/test/safety-1215.test.mjs`). The smaller ones after them are not built.

1. **Built.** **Auto and the sandbox.** Claude Code (2.1.345): in auto mode `sandbox.autoAllowBashIfSandboxed` no longer approves
   commands, and an ask rule on Bash still asks. Coder: in Auto, the sandbox switch turns the Tools page's Ask for
   Bash into an allow (`coder-perms.mjs` `sandboxAutoAllow`; `coder-agent.mjs` `sbxAuto`). This also goes against the
   owner's rule "Auto follows your Tools page exactly".
2. **Built.** **Hook approvals in Auto.** Claude Code (2.1.345): an "allow" from a hook declared in a skill, command or agent's
   frontmatter is ignored in auto mode; the checker still looks. Coder obeys any hook's allow.
3. **Built.** **Edits to permission-hook scripts.** Claude Code (2.1.346) sends them to the checker in auto mode. Coder: none.
4. **Built.** **Credential folders hidden in the sandbox by default** (`~/.ssh` except public files, `~/.aws`, `~/.config/gcloud`,
   `~/.azure`, `~/.gnupg` and more; opt-out `sandbox.credentials.preset: "none"`). Coder: no default list. The sandbox
   is off by default in Coder.
5. **Built.** **A hook with a broken pattern.** Claude Code (2.1.288) blocks the call. Coder treats it as "no match", so the
   guard never runs, and nothing tells the person (`coder-hooks.mjs` around line 241). Related: a matcher written as a
   list matches every tool.

Smaller ones: the Interrupt hook event; `model` in hook input; InstructionsLoaded missing `include`,
`parent_file_path`, `globs`, `User` and AGENTS.md; StopFailure never says `max_output_tokens`; a strict switch for
inline `-c` scripts; model-made security reviews of the turn and of commits (paid Grok calls, owner's word first).
**Built 2026-12-19: the review after each turn** (Settings, General, "Security review after each turn", off by default;
`container/coder-secreview.mjs`). The review on each commit is still not built.

### Plugins
1. **Built 2026-12-15.** **Most of our own marketplace can't be installed.** 261 of its 316 plugins are `url` or `git-subdir` sources,
   which the account installer doesn't take (`src/coder-marketplace.mjs` `entryDownload`), and `github` ones ignore
   their pinned commit.
2. **Built 2026-12-15.** **`defaultEnabled: false` is ignored** on the computer (the plugin is switched on anyway).
3. **Built 2026-12-15.** **Manifest rules differ:** `commands`/`agents` keys should replace the default folders, subfolders should give
   `plugin:folder:name`, inline commands in `plugin.json` should be read, and a folder for `agents` should be refused.
4. **Built 2026-12-15.** **Dependencies aren't checked when plugins load:** a plugin whose dependency is missing or off still loads.
5. **Built 2026-12-15.** **Bug:** a mod's `hooks.json` (`{"modules": [...]}`) is read as a hook event named "modules".
Open question for the owner: should `/plugin install` in the desktop app use the computer's own installer (it already
handles `url` and `git-subdir`, but nothing on the page calls it)?
Smaller ones: cross-marketplace dependency allowlist, version tags, `engines` fallback, `/reload-plugins`, clearer
error rows, cache clean-up and updates, npm sources.

### Skills, commands and helpers
Coder is very complete here. Missing: `/btw` can't hand its answer to a helper (`f`) or answer about a helper's
transcript; a helper's name can't be reused after it finishes (Coder refuses the duplicate, which is safe). Smaller:
built-in `/debug`, `/fewer-permission-prompts`, `/update-config`, `/dataviz`; a `/list-agents` command.
**Two questions open since 2026-11-20:** output styles (`/output-style`) and agent teams.

### Everything else
1. ~~The AI can't list, create, edit or pause Schedule-page tasks from a chat.~~ **Built (2026-12-15):**
   `list_scheduled_tasks`, `create_scheduled_task` and `update_scheduled_task` (create and change ask first, on the
   Tools page's Scheduling rows).
2. ~~Schedule tasks: no Worktree option, no "Keep computer awake", no panel of each task's saved approvals, no "Include
   completed" view.~~ **Built (2026-12-15):** all four (Keep computer awake is in Settings, General, Desktop app).
3. ~~"Chat finished" notifications fire only for jobs of 3 minutes or more; Claude Code notifies whenever you aren't
   looking at that chat.~~ **Built (2026-12-15):** the desktop app now tells you every time (browser push still keeps
   the 3-minute rule).
4. Missing desktop shortcuts: Cmd+/, Cmd+W, Ctrl+Tab, Cmd+Shift+] and [, Cmd+;, Ctrl+O, Cmd+Shift+I, Cmd+Shift+E,
   Cmd+Shift+S, Cmd+Ctrl+W.
5. No Normal/Verbose view modes (Ctrl+O). A "Thinking" view would have nothing to show: Coder never gets Grok's
   reasoning text.
6. `/code-review` doesn't follow `REVIEW.md` files.
7. Typing "ultrathink" in a message doesn't raise that turn's effort (it works only inside skills).
8. `/clear` doesn't take a name for the old chat.
Smaller: split view and chats in their own window; suggested tasks; computer use; deep links with a prompt; a
"Draft for me" button when a folder has no instructions; refusing messages from other chats; Help > Show Logs; a
Stable/Latest update channel; an on/off switch for Pages; /usage warnings; idle compaction (paid, owner's call).
Noted for the owner: Claude Code lets a chat send 100,000 messages to other chats before asking; Coder's default is 100.
**Built (2026-12-15):** items 4 to 8. The shortcuts are in (Cmd+Ctrl+W left out: Coder has no split view); Ctrl+O
switches Normal and Verbose (no Thinking view); `/code-review` reads the default branch's `REVIEW.md` files;
"ultrathink" runs that one turn at Extra high; `/clear <name>` names the conversation before it.

**How much was read:** every area's main pages end to end (three checks were sent back once to finish pages they had
skimmed). Not read one by one: about 3,000 older changelog bug-fix lines, and the enterprise, SSH and cloud pages,
which don't apply to Coder.

## Local connectors: 13 gaps found against Claude Code's docs (2026-12-14)

**Status:** found by a full check of Claude Code's connector docs and changelog on 2026-12-14. The owner said "note it"
before going to sleep. **Built on 2026-12-15 (branch `helper-lmcp-1215`, not yet merged or live): 1, 2, 3, 4, 10, 11,
12 and 13.** The sign-in items 5 to 9 are a separate change. Left as Claude Code differs: a finished MCP task is told
before the chat's turn ends (Coder's background connector calls), not by waking an idle chat; a server's own request
on a 2026-07-28 web stream is dropped, as the account's connectors do; a plugin's sensitive option is read from
`pluginConfigs` in settings.json (Coder has no keychain store for it). Web (account) connectors already match closely; these are all about local
connectors (the ones on the person's computer: `coder/container/coder-agentmcp.mjs`, `local-mcp.mjs`,
`local-mcp-oauth.mjs`, `local-mcp-manage.mjs`). Suggested order: 4 first (safety).

1. **Questions mid-task (elicitation).** Claude Code: a server can show a form or a sign-in link mid-task. Coder: local
   servers get "Method not found" (`coder-agentmcp.mjs` sends empty capabilities).
2. **Folders and ping.** Claude Code answers `roots/list` and `ping`. Coder: an error to both.
3. **Resources.** Claude Code: @-mention them; list and read tools. Coder: web connectors' resources only.
4. **"Always ask" flag and result size.** Claude Code honours `_meta["anthropic/requiresUserInteraction"]` and
   `_meta["anthropic/maxResultSizeChars"]`. Coder drops both for local tools, so a tool meant to always ask can be
   allowed without asking. Safety.
5. **Own OAuth client** (servers without registration, e.g. Slack). Claude Code: `--client-id`/`--client-secret`.
   Coder: web connectors only; local sign-in stops.
6. **Fixed callback port.** Claude Code: `--callback-port`, `http://localhost:PORT/callback`. Coder: random port on
   127.0.0.1.
7. **Staying signed in.** Claude Code: refresh and retry on 401, adds `offline_access`, re-sign-in prompt on
   `insufficient_scope`. Coder: refresh only on expiry.
8. **Sign-in discovery from `WWW-Authenticate`.** Claude Code follows it. Coder only tries the well-known addresses.
9. **Paste the callback address** when the browser redirect fails. Claude Code has it; Coder doesn't.
10. **Old SSE-only servers set as `http`.** Claude Code falls back to SSE. Coder never connects.
11. **Plugin servers' `${user_config.*}`.** Claude Code fills them in. Coder starts the server without them.
12. **Newer protocol (2026-07-28) and MCP tasks.** Claude Code has both. Coder's local side is fixed at 2025-06-18.
13. **Tool names keep their case.** Coder lowercases local tool names.

**Built (2026-12-15): items 5 to 9.** Own OAuth client (Client ID and secret under Advanced, `/mcp add --client-id
--client-secret`; the secret in `~/.coder/mcp-auth.json` only), fixed sign-in port (`http://localhost:PORT/callback`,
`--callback-port`), refresh-and-retry on a 401 plus `offline_access` plus the "needs additional permissions" message on a 403
`insufficient_scope`, discovery from `WWW-Authenticate`'s `resource_metadata`, and the paste-the-address box on the new
sign-in pop-up; also pinned Scopes (Claude Code's `oauth.scopes`) for local and web connectors (`local-mcp-oauth.mjs`, `local-mcp.mjs`, `local-mcp-manage.mjs`, `coder.js`; tests
`coder/test/loauth-1215.test.mjs`). Items 1 to 4 and 10 to 13 are a separate job.

Smaller ones also seen: no GET notification stream, no `add-json` or `ws` in `/mcp add`, no timeout field in the local
form, tokens revoked on removal (Claude Code only deletes them), no "needs sign-in" startup notice, no "Server message"
row, no `.mcpb` bundles, no channels, no skills from local servers, pictures PNG/JPEG only (done 2026-12-15: GIF and WebP too, and the original saved to a file), local prompts not in the
command list (waiting on the owner's design call).

Also seen while testing on 2026-12-14: a web-address local connector shows "Connected" and a command one "Running";
and adding a local connector from the Connectors page picks the most recent chat's folder without asking.

## Remote Control (2026-12-07)

**What it is (Claude Code):** control a session running on one computer from another device, such as your phone; pages
and the rest work through it.

**Coder today:** none; Coder is a local-only desktop app used on the computer it runs on.

**Status:** the owner said "remote control will come in the future" during the Artifact (Pages) tool review on
2026-12-07 (different on purpose 2). A big separate feature.

**Built (2026-12-10):** phase 1 is in. A chat running in the desktop app can be watched and driven from the phone
app; the switch is in the chat's header and its settings are in Settings, General (`coder/desktop/remote.js`,
`coder/src/coder-remote.mjs`). So "Coder today: none" above is no longer true.

## A Motion page type and /motion (2026-12-07)

**What it is (Claude Code):** a page type for animations: moving graphics, animated explainers, short animated scenes
made from code. `/motion` starts one.

**Coder today:** no Motion type and no `/motion`; the AI can still write an animated page by hand as a normal page.

**Status:** the owner put it here during the Artifact (Pages) tool review on 2026-12-07 (missing item 13). A whole new
page type, so a bigger job.

**Update, same day:** the owner moved it to the Artifact fix list ("add it and also the motion thing too"), to be built
with the Data page type.

**Built:** the Motion page type and `/motion` are in the code now (`coder/src/coder-page-types/motion.mjs`, `coder/container/coder-page-skills.mjs`).

## Mods for Coder: dropped (2026-12-07; dropped 2026-12-15)

**Decision (owner, 2026-12-15):** Coder will not have mods (plugins that run their own code inside the app to change how
it looks or behaves). The owner: "I don't really like the mods thing that you can mod the app ... I don't like it."
This is a deliberate difference from Claude Code. A plugin that contains a mod still installs; Coder uses its normal
parts (skills, helpers, hooks, connectors) and ignores the mod part.

## Rewind: undo a helper's changes one by one (2026-12-07)

**Today:** Rewind follows Claude Code: it undoes the main AI's file changes, not the changes a helper made.

**The idea (owner, 2026-12-07):** a helper can change many files at once (say 20), while a normal chat step usually
changes one. So instead of all-or-nothing, keep track of every single change a helper makes, and when rewinding show a
list of them, so the owner picks which to undo and which to keep. For example:

> **Rewind: the helper "Fix the payment bug" changed 20 files**
> - [x] checkout.js: added a price check
> - [x] cart.js: fixed rounding
> - [ ] README.md: updated notes (keep)
>
> **Undo selected**

**Starting point:** Coder already saves a copy of each file before every edit, helpers' edits included (the
checkpoints that Rewind uses), so the per-change history mostly exists; what is missing is recording which helper made
each change and the list to pick from. A bigger job; not started.
