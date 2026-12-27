# Galaxy Store: what to type and upload

Everything here is ready to paste into the Galaxy Store Seller Portal
(seller.samsungapps.com, "Add New App", Android). The steps, and the signing key,
are in `../README.md`, "The Galaxy Store". The limits beside each text are
Samsung's; `../test/store.test.mjs` checks them.

## App information

Default language: **English**.

App name (150 bytes)

```name
Go Farther
```

Short description (40 bytes)

```short
AI that does your tasks and codes
```

App description (4000 bytes)

```description
Go Farther gives you two AI helpers in one app: Mate for everyday tasks, and Coder for your code. Tell them what you want in plain words. They work in the cloud, so you can put your phone away and come back when it is done.

MATE
• Give it a task, like finding flights, comparing prices, sorting out information or preparing a file.
• It has its own computer in the cloud. Watch it work live, take control whenever you want, or stop it.
• You choose what it may do by itself, what it must ask about first, and what it may never do.
• When you ask, it can use your phone's calendar, contacts, location and alarms, or get a call or message ready for you to send. Your phone asks you first, and you can switch each one off.
• Make more than one Mate, each with its own name and job, and give them schedules.

CODER
• Connect your code repository, pick a branch, and say what to build or fix.
• Coder reads the project, makes the changes, runs the tests and shows you each file it changed.
• Open a pull request from your phone when you are happy with it.
• Ask it to plan first, to check with you before each change, or to work by itself.

IN BOTH
• Attach photos and files, or speak instead of typing.
• Light and dark look.
• The same chats on the website and in the desktop app.
• Connect other services you already use, only when you choose to.

GOOD TO KNOW
• You need a free account. Sign in with your email address and a code we send you.
• What you write, and the files needed for it, are sent to an outside AI service to make the answers. The Privacy Policy explains it.
• AI can make mistakes. Check important work before you rely on it, and report a bad answer with the flag under it.
• You can delete your account in the app: Settings, Profile, Delete account.
```

What's new (4000 bytes)

```new
The first version here: Mate and Coder in one app, with their cloud chats, live screen, schedules, permissions and settings.
```

| Box | What to put |
|---|---|
| Category | Productivity (or the nearest one offered) |
| Tags (up to 5) | `AI assistant`, `coding`, `productivity`, `automation`, `developer tools` |
| Age | 16+ (it answers in free text and can visit websites; nothing in it is made for children) |
| Customer support URL | `https://gofarther.dev/docs` |
| Customer support email | `support@gofarther.dev` (check first that mail sent there arrives) |
| Copyright holder | the name on the seller account |
| Privacy policy URL | `https://gofarther.dev/privacy` |
| Open source URL | `https://gofarther.dev/third-party-notices.txt` |
| Price, countries | Free. China left out (it wants texts in Chinese, and no Google parts in the app) |

## Pictures (this folder)

| Box | File |
|---|---|
| Icon, 512 by 512 | `icon-512.png` |
| Screenshots, 4 to 8 | `shot-1-mates.png` to `shot-6-dark.png`, 1080 by 2160 |
| Hero image, only shown for some apps | `hero-1200x675.png` |

## Binary

- Upload `GoFarther-galaxy-store.apk` and choose **Upload APK binary** (not
  AAB: an app that was once an AAB there can never go back to an APK, and
  Samsung then has to hold the key).
- "Google Mobile Service": **Yes** when the build has the Firebase settings for
  notifications, **No** when it hasn't. The app works the same on phones without
  Google's services; only its notifications are missing there.
- Devices: all phones and tablets, Android 7 and newer.

## Data safety

The app collects data: **Yes**. It shares data with others: **Yes** (the outside
AI service answers what is written; sign-in, storage and notifications run on
other companies' systems, named in the Privacy Policy). Tick these, and nothing
else:

| Data | Why |
|---|---|
| Name, email address, user ID | signing in, the account |
| Other in-app messages (what is typed to Mate and Coder) | the app's work; shared with the AI service |
| Photos; files and documents (only what the person attaches) | the app's work; shared with the AI service |
| Contacts (only the person looked up, added, changed or deleted) | what the person asked Mate for; shared with the AI service |
| Calendar events (only the days asked about) | what the person asked Mate for; shared with the AI service |
| Approximate and precise location (once each time, never in the background) | what the person asked Mate for; shared with the AI service |
| Voice recordings (only while voice typing is on) | the app's work; shared with the AI service |
| Other info: code from a repository the person connects | the app's work; shared with the AI service |
| Device or other IDs (only if notifications are on) | sending notifications |

When Mate's phone calls and meetings are switched on, add phone number and voice
files for them (the Privacy Policy already describes both).

Not for ads, not for tracking, not sold. People can delete it: a chat at any
time, the whole account in Settings, Profile.

## For the review team

Paste this in "Comments to the review team", with the two lines filled in there
(never here: this file is public).

```review
Go Farther is an AI assistant (Mate) and an AI coding helper (Coder). Both work in the cloud.

Signing in uses a code sent by email, not a password:
Test email address: [the test address]
How to read the code: [the test mailbox's address and password, or "see the attached video"]

To try it:
1. Open the app, type the test email address, then the code.
2. Press Mate, open the first chat and write: Find three quiet cafes in Paris and list them.
3. The small picture at the top of the chat shows its cloud computer at work. Tap it for full screen, Take control and Stop.
4. Press Coder, then +, choose "Start from scratch" and write: Make a small to-do page.
5. Back in Mate, write: What is on my calendar this week? The phone asks for the calendar then, and only then. Contacts, location and alarms work the same way; Mate's Settings, This phone, has a switch for each.
6. Settings, Profile has the Privacy Policy, the Terms of Service and Delete account.
7. The flag under an answer reports it to us.

The app has no ads and sells nothing inside it. It works without Google Mobile Services; notifications are then simply not offered.
```
