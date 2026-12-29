# Go Farther for iPhone and Android

The phone app. Like the desktop app, it is gofarther.dev in its own app
(Capacitor), so everything built on the site is in the app at once. It offers
cloud chats only, for Coder and for Mate. The page knows it is in the app (its
browser name ends in `GoFartherApp/…`), and what it then does with the phone is
in one file, `coder/public/phone-app.js` (look: `phone-app.css`; tests:
`coder/test/phone-app-page-1225.test.mjs`, `phone-app-server-1225.test.mjs`).

| Path | What it is |
|---|---|
| `capacitor.config.json` | The app: its name and ID (`dev.gofarther.app`), the site it opens, the offline page. No other site loads inside the app |
| `www/` | The offline page ("Can't reach Go Farther") and the third-party notices |
| `android/`, `ios/` | The Android and iPhone projects. `GoFartherPlugin.java` saves a file into Downloads and says whether this build has its Firebase settings. Mate's phone tools: `PhoneToolsPlugin.java`, and on the iPhone `App/PhoneTools.swift`, `App/Intake.swift` (Siri, Shortcuts, the icon's menu) and `ShareToMate/` (its place in the Share sheet) |
| `scripts/apple-check.mjs` | Before the iPhone build: the app ID at Apple, its notifications, and whether the app is in App Store Connect |
| `test/` | `npm test` |

After changing `capacitor.config.json` or the plugins: `npm install`, then
`npx cap sync`, then `node make-notices.mjs` from `coder/`.

**A new version:** the number is in `package.json`, `capacitor.config.json`
(`GoFartherApp/…`), `android/app/build.gradle` and the iPhone project
(`MARKETING_VERSION`); `npm test` checks they agree. The build number is the
build button's run number. Deploy the site before giving people a new app.

## What the app does with the phone (from 1.1)

- **Links.** This site's pages stay in the app. Other sites, and Terms and
  Privacy, open in the browser sheet on top of it (Safari / Chrome).
- **Signing in** with Google, GitHub or Apple, **Connect GitHub** and a
  connector's sign-in open in that sheet and come back through
  `gofarther://`. Only the account that started one can finish it
  (`coder/src/coder-appback.mjs`).
- **Files a chat made.** iPhone: the share sheet (Save to Files, Save Image).
  Android: into Downloads, with Share; before Android 10, the share sheet.
- **Attaching.** Android asks "Take photo" or "Photos and files"; the iPhone's
  own menu already has both.
- **Android's back button** closes what is open, one thing at a time, then puts
  the app in the background. It never stops a job.
- **The status bar** follows the light or dark look.
- **Small vibrations** (`@capacitor/haptics`, in every build made after
  2026-12-29): a light one for a tab, a sent message, a held row and a switch,
  another for an answered card or something deleted. The page asks for them
  (`window.gfHaptic` in `coder/public/phone-motion.js`) only if the installed app
  has the plugin; an older app stays silent. Android's permission for it
  (`VIBRATE`) comes with the plugin and asks nobody anything.
- **Back after a while** in the background or without a connection: the open
  chat is looked at again at once.
- **Report** (the flag under an answer) sends that answer to Go Farther.

## What a Mate can do on the phone (from 1.2)

Mate runs in the cloud, so it asks the phone and waits. The tools are in
`coder/container/gloopy-phonetools.mjs`, the request's way there and back in
`coder/src/gloopy-phonetools.mjs`, the page's part in `coder/public/phone-tools.js`,
and the plugin `PhoneTools` in each app does the one thing it is given.

| Thing | iPhone | Android |
|---|---|---|
| Calendar | see, add, change, delete | the same |
| Contacts | find, add, change, delete one person; with limited access, only the people the owner shared and the ones added here | the same; written to the account the person is in |
| Reminders | see, add, change, delete | none on Android: an event with an alert instead |
| Alarms, timers | iOS 26 and newer (AlarmKit); lists and cancels its own | handed to the Clock app, which says nothing back; 24 hours ahead at most |
| Location | once | the same |
| Photo | the person takes or picks it, from a card | the same |
| Map, call, message | the screen, filled in; the person presses the last button | the same |
| Shared from other apps | "Mate" in the Share sheet; then open the app | "Mate" in the share list; the app opens |
| Ask Mate | Siri, Shortcuts, Spotlight, the icon's menu | the icon's menu, with up to three Mates by name |

The rules it keeps:

- The phone does something only while the app is open on it. Otherwise Mate is
  told the phone isn't reachable, the person gets a notification (once those
  are set up), and the request waits an hour behind a card.
- The Permissions page decides (a row for each, marked "Phone only"). The
  phone's own question comes the first time a thing is needed, and This phone,
  in Mate's Settings, has a switch for each.
- An event that repeats or has guests is never changed: that would reach other
  people. Nobody is invited, called or texted by the app.
- A contact is changed or deleted one at a time, by the id a look gave, and only
  if the person is still as they were then. A new one who is there already (the
  same name or number) is said, not added.
- What came after 1.2.0's first builds (adding, changing and deleting contacts)
  is asked only of an app that says it can (`acts`, in the plugin's `state`). An
  older one is told apart before anything is sent to it.
- What another app gives is only put in the message box. Only a question from
  the person's own Siri or Shortcuts is sent by itself.
- No packages were added: the calendar and contacts packages for Capacitor 8
  fit, but do not have these guards.

## Build it

The **build phone apps** button in GitHub Actions (free: the repository is
public). Android: `GoFarther-android.apk`, which installs on an Android phone
directly. iPhone: built for the simulator to check it compiles; tick
**testflight** to sign it and send it to TestFlight, with the four Apple
secrets the button's file names.

Tick **store** to also get the two signed Android files, `GoFarther-galaxy-store.apk`
and `GoFarther-google-play.aab` (needs the key below). The ordinary
`GoFarther-android.apk` is a test build, signed with a test key: the stores refuse
it, and a phone that has it must remove it before installing the store's app.

## The trial run

The app itself, run on a simulated iPhone (a GitHub Mac) and an Android emulator (a GitHub Linux machine), walked through by a script
and filmed. It is for looking at the app before a build is sent out. No secret is used, no AI is called and nothing is sent anywhere.

**To press it:** GitHub > Actions > "build phone apps" > Run workflow, choose the branch, set `trial` to `both` (or `iphone`, or `android`)
and leave the other boxes as they are. With it set, only the trial is done. At the end the run keeps `trial-iphone` and `trial-android` for
five days: a picture of every step (`iphone-light-10-mate-chat.png`), one video for each phone, and a report (`iphone-report.md`, also on the
run's own page) that names the steps that failed and lists what does not sit right: words cut off, things outside the screen or under the
status bar, buttons under 44 by 44, controls on each other, pale letters. A failed step does not stop the walk; the run fails at the end.

**What it opens:** a copy of the app, made outside the repository (`trial/copy.mjs`), whose address is this machine's own
(`http://localhost:8137`) in place of gofarther.dev. There `trial/server.mjs` serves this branch's page with a made-up account and made-up
answers. The real app's files are never changed; `test/trial.test.mjs` checks it.

| File in `trial/` | What it does |
|---|---|
| `walk.mjs` | the steps, the same for every phone, in light and then in dark; add a step here |
| `phones.mjs` | how each phone is touched, typed on, turned, pictured and filmed |
| `layout.js` | the list of what does not sit right |
| `server.mjs`, `page.js` | the page with its made-up account; what the page is asked during the walk |
| `android.sh`, `iphone.sh` | what the GitHub machines run |

The iPhone is touched through WebDriverAgent, one exact version whose file is checked first; to move to a newer one, change `WDA` and
`WDA_SUM` in `iphone.sh`. The same walk runs in Chromium at a phone's size, with no phone at all, to try a change to it:
`node trial/run.mjs browser --phone=iphone --look=light --only=sign-in,mate-chat --out=/tmp/trial`.

## The key (once, for ever)

Every Android release is signed with one key. A phone only accepts an update
signed with the same key, so **if this file or its password is lost, the app can
never be updated again**; people would have to install a new app. It is made once,
on the owner's own computer, and never sent to anyone or put in this repository.

1. In a terminal (`keytool` comes with Java and with Android Studio), in a folder
   of your own:

   ```
   keytool -genkeypair -keystore gofarther-release.p12 -storetype PKCS12 -alias gofarther -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Go Farther"
   ```

   It asks for a password twice. Use a long one, from your password manager.
2. Keep `gofarther-release.p12` in two safe places (the password manager and a
   drive that is not this computer), with the password.
3. Turn the file into text. Mac: `base64 -i gofarther-release.p12 | pbcopy`.
   Windows PowerShell:
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\gofarther-release.p12")) | Set-Clipboard`
4. On GitHub: Settings, Secrets and variables, Actions, New repository secret:
   `ANDROID_KEYSTORE_BASE64` (paste), then `ANDROID_KEYSTORE_PASSWORD` (the
   password).
5. Press **build phone apps** with **store** ticked. The run shows the key's public
   fingerprint; it goes into `android/release-key.txt`, and from then on a build
   with any other key is refused.

## Notifications

Built, and off until the keys below exist. Until then the app never asks for
permission and Settings has no switch for the phone. Once they exist: after the
first message the phone asks once, Settings, General, Notifications has **On for
this phone**, and a tap opens the chat. The same rules as in a browser decide
what is sent (`coder/src/coder-push.mjs`; the sending: `coder-push-native.mjs`).

**iPhone**

1. developer.apple.com, Certificates, Identifiers & Profiles, **Keys**, **+**.
   Name it "Go Farther notifications", tick **Apple Push Notifications service
   (APNs)**, choose both Sandbox and Production, and download the `.p8` file (it can be
   downloaded once).
2. In this repository on GitHub: Settings, Secrets and variables, Actions, add
   `APNS_KEY_P8` (the whole file) and `APNS_KEY_ID` (the key's 10 characters).
   The team ID is the `APPLE_TEAM_ID` that is there already.
3. Deploy the site (live), then press **build phone apps** with **testflight**.
   That run also switches notifications on for the app ID.

**Android**

1. console.firebase.google.com: make a project, **Add app**, Android, package
   name `dev.gofarther.app`. Download `google-services.json`.
2. Same project: the gear, Project settings, **Service accounts**, **Generate
   new private key**. That downloads another JSON file.
3. On GitHub, add the secrets `GOOGLE_SERVICES_JSON` (the first file, whole)
   and `FCM_SERVICE_ACCOUNT` (the second file, whole).
4. Deploy the site (live), then press **build phone apps**.

Check it: on the phone, Settings, General, turn on **On for this phone**, start a
job that asks something, and close the app.

## The Galaxy Store (first)

The texts, answers and pictures, ready to paste, are in
[`store/galaxy-store.md`](store/galaxy-store.md). Samsung's rules, read
2026-12-25 in its Seller Portal guide and developer pages:

- **Seller account:** an Android app, free ones too, needs **corporate commercial
  seller** status, which needs a D-U-N-S number (free, a company number) and the
  company's details; Samsung checks it, which can take up to about ten working
  days. There is no yearly fee.
- **File:** a signed `.apk` or `.aab`, not debuggable, made for Android 13 (API 33)
  or newer, with a 64-bit half. Ours is made for API 36. We send the `.apk`: then
  the key stays only with us, and an app once sent as `.aab` can't go back.
- **Key:** the same one for every update, and the same one as in other stores.
- **Pictures:** icon 512 by 512 PNG up to 1 MB; 4 to 8 screenshots, 320 to 3840
  pixels a side (at most twice as tall as wide is accepted everywhere).
- **Privacy:** a policy at a web address and inside the app (Settings, Profile), and
  the Data safety form. Samsung has no separate rule about deleting accounts
  beyond the policy saying how; ours can be deleted in the app.
- **Age:** All, 4+, 12+, 16+ or 18+, chosen by the seller.
- **Review:** a way to sign in is required. Our sign-in is by emailed code, so give a
  test mailbox, or attach a short video of signing in and using it (up to 10 MB,
  or a link). Samsung says up to 2 to 5 working days; some take longer. The app
  goes on sale after the first check; a second one on real phones follows.
- **Not allowed:** test versions, downloads of other apps inside the app (the
  desktop download buttons are hidden in it), and naming other stores or phone
  systems in the texts.
- **Payments:** Samsung's own in-app payment is recommended, not required.

The steps:

1. Seller Portal: sign in, ask for commercial seller status, wait for the yes.
2. Make the key and the two secrets (above). Do it before the first upload.
3. The site is deployed first, then **build phone apps** with **store** ticked.
4. Install `GoFarther-galaxy-store.apk` on a Samsung phone and try signing in, a
   photo, a chat, the back button and turning the phone.
5. Seller Portal, Add New App, Android: fill in from `store/galaxy-store.md`, upload
   the `.apk` as **APK binary**, send it for review.

## Google Play, later

The same build and the same key. Make the app in Play Console, and at **Play App
Signing**, before the first upload, choose to use your own key and send it with
Google's PEPK tool (Play Console shows the exact line). Google then signs the
installs with the same key as the Galaxy Store, and a phone can take updates from
either. If Google makes its own key there instead, the two stores' apps can't
update each other, and that is hard to change later. Then upload
`GoFarther-google-play.aab`. Google suggests another, second key for uploading
after that; the build can go on using this one.

## What the stores ask for

Built: deleting the account inside the app (Settings, Profile), the Privacy Policy
and Terms there too, reporting an answer, the reasons shown before the camera and
microphone, the iPhone privacy file, a build number that goes up, the signed
Android files.

Still needed:

For the phone tools (from 1.2), the reasons the iPhone shows are in
`ios/App/App/Info.plist`: calendar, reminders, contacts, location while in use
and alarms. Android's permissions are in `AndroidManifest.xml`: `READ_CALENDAR`,
`WRITE_CALENDAR`, `READ_CONTACTS`, `WRITE_CONTACTS`, `ACCESS_COARSE_LOCATION`,
`ACCESS_FINE_LOCATION`, `SET_ALARM`. In the stores' forms:

- **App Store, App Privacy:** Contacts, Precise Location, Coarse Location,
  Photos or Videos, Other User Content (calendar and reminders). Each: linked
  to the person, for App Functionality, not for tracking. The same is in
  `PrivacyInfo.xcprivacy`.
- **Google Play, Data safety:** Contacts, Calendar events, Approximate and
  Precise location, Photos. Each: collected, optional, for App functionality,
  encrypted on the way, can be deleted; and say it goes to the outside AI
  service. No form for location in the background: the app never asks for it.
- **Notes for the reviewers:** ask Mate "what is on my calendar this week?" with
  the app open; the phone's question comes then.
- The Share sheet's part has an app ID of its own, `dev.gofarther.app.share`;
  the build button registers it.

The rest:

- **All stores:** a support mailbox that is read (support@gofarther.dev is the address
  the app's notices already give), and an account the reviewers can sign in with.
- **App Store:** Sign in with Apple switched on, because Google's sign-in is
  offered (Supabase, Authentication, Providers, Apple; the app then shows it by
  itself); a clear word to people, with their yes, that what they write goes to an
  outside AI service; the privacy labels, an age rating, and screenshots of an
  iPhone and an iPad.
- **Google Play:** a developer account, the Data safety form, an age rating, tablet
  screenshots, and the web address where an account can be deleted
  (gofarther.dev, Settings, Profile). Google has its own rules for paid plans sold
  inside an app.
