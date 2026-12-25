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
- **Back after a while** in the background or without a connection: the open
  chat is looked at again at once.
- **Report** (the flag under an answer) sends that answer to Go Farther.

## What a Mate can do on the phone (from 1.2)

Mate runs in the cloud, so it asks the phone and waits. The tools are in
`coder/container/gloopy-phone.mjs`, the request's way there and back in
`coder/src/gloopy-phone.mjs`, the page's part in `coder/public/phone-tools.js`,
and the plugin `PhoneTools` in each app does the one thing it is given.

| Thing | iPhone | Android |
|---|---|---|
| Calendar | see, add, change, delete | the same |
| Contacts | find a person | the same |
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

## What the stores ask for

Built: deleting the account inside the app (Settings, Profile), reporting an
answer, the reasons shown before the camera and microphone, the iPhone privacy
file, a build number that goes up.

Still needed, for both stores: screenshots of a phone and a tablet, a
description, an age rating, the privacy answers (email and name, what is typed
and attached, app activity; nothing for ads or tracking), Privacy Policy and
support addresses, and an account the reviewers can sign in with (sign-in is by
emailed code, so it needs a mailbox they can open or a code that stays the
same).

For the phone tools (from 1.2), the reasons the iPhone shows are in
`ios/App/App/Info.plist`: calendar, reminders, contacts, location while in use
and alarms. Android's permissions are in `AndroidManifest.xml`: `READ_CALENDAR`,
`WRITE_CALENDAR`, `READ_CONTACTS`, `ACCESS_COARSE_LOCATION`,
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

- **App Store:** Sign in with Apple switched on, because Google's sign-in is
  offered (Supabase, Authentication, Providers, Apple; the app then shows it by
  itself), and a clear word to people, with their yes, that what they write goes
  to an outside AI service.
- **Google Play:** a developer account, an upload signing key, a signed `.aab`
  build in place of the test `.apk`, the Data safety form, and a web page where an
  account can be deleted (Settings, Profile on the site does it).
