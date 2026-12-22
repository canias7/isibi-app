// WHAT THE VOICE OVERLAY MAY ASK OF THE APP (2026-12-17; voice.js, voice.html). Only this window (the app's own file,
// voice.html) gets it: its settings, the sign-in card's steps (2026-12-19), quitting, Coder's logo and the app's updates (2026-12-19), a short-lived voice token, its tool calls and reports, the chat picker (one chat at a
// time, 2026-12-17), and whether its clicks go through to the app behind it.
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const on = (ch) => (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, v) => fn(JSON.parse(JSON.stringify(v == null ? null : v))); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };
contextBridge.exposeInMainWorld("voiceApp", {
  state: () => ipcRenderer.invoke("voice:state"),
  set: (patch) => ipcRenderer.invoke("voice:set", patch && typeof patch === "object" ? { ...patch } : {}),
  token: (history, resume) => ipcRenderer.invoke("voice:token", { history: Array.isArray(history) ? history.slice(-200) : [], resume: resume === true }),
  // (words: the person's own words since the voice last sent to the chat, with send_to_chat and start_chat; 2026-12-19.)
  tool: (name, args, heardAt, words) => ipcRenderer.invoke("voice:tool", { name: String(name || ""), args: typeof args === "string" ? args : JSON.stringify(args || {}), heardAt: Number(heardAt) || 0, ...(words ? { words: String(words).slice(0, 2100) } : {}) }),
  sample: (voice) => ipcRenderer.invoke("voice:sample", { voice: String(voice || "") }),
  setPick: (o) => ipcRenderer.invoke("voice:setPick", o && typeof o === "object" ? { ...o } : {}),
  chats: () => ipcRenderer.invoke("voice:chats"),
  switchTo: (chat) => ipcRenderer.invoke("voice:switch", { chat: String(chat || "") }),
  history: () => ipcRenderer.invoke("voice:history"),
  saveHistory: (h, place) => ipcRenderer.invoke("voice:saveHistory", Array.isArray(h) ? h.slice(-200) : [], String(place || "")),
  reports: () => ipcRenderer.invoke("voice:reports"),
  // (SCREEN CONTROL'S PANEL, 2026-12-19: App access (None, Limited, Full: exactly one), the apps and the blocked apps, a change
  //  being a patch; the computer's apps (`running` marks those open now) and an app's real icon as a data: URL, "" if none.)
  computerSettings: () => ipcRenderer.invoke("voice:computerSettings"),
  computerSave: (patch) => ipcRenderer.invoke("voice:computerSave", JSON.parse(JSON.stringify(patch && typeof patch === "object" ? { ...patch } : {}))),
  computerAskAccess: () => ipcRenderer.invoke("voice:computerAskAccess"),
  computerApps: () => ipcRenderer.invoke("voice:computerApps"),
  computerIcon: (name) => ipcRenderer.invoke("voice:computerIcon", { name: String(name || "").slice(0, 80) }),
  // ("Choose from the Applications folder…" and Permissions' "Open System Settings", 2026-12-19.)
  computerPickApp: () => ipcRenderer.invoke("voice:computerPickApp"),
  computerOpenSettings: (which) => ipcRenderer.invoke("voice:computerOpenSettings", { which: String(which || "") }),
  // (THE PROFILE PANEL, 2026-12-19: { name, email, photo (a data: URL or ""), plan, letter }; the name, the photo as base64 with
  //  its type, removing it. Signing out is account.signOut, stage 2's.)
  profile: () => ipcRenderer.invoke("voice:profile"),
  profileSetName: (name) => ipcRenderer.invoke("voice:profileSetName", { name: String(name == null ? "" : name).slice(0, 80) }),
  profileSetPhoto: (o) => ipcRenderer.invoke("voice:profileSetPhoto", { data: String((o && o.data) || ""), type: String((o && o.type) || "") }),
  profileRemovePhoto: () => ipcRenderer.invoke("voice:profileRemovePhoto"),
  // (THE SETTINGS PANEL, 2026-12-20: { theme, language, themes, langs }; a change is { theme } or { language }; look.js.)
  look: () => ipcRenderer.invoke("voice:look"),
  setLook: (o) => ipcRenderer.invoke("voice:setLook", { ...(o && o.theme !== undefined ? { theme: String(o.theme) } : {}), ...(o && o.language !== undefined ? { language: String(o.language) } : {}) }),
  // (PROFILE → DELETE DATA ON THIS COMPUTER, 2026-12-20: only with DELETE typed, checked again by the app, which then restarts and
  //  deletes; wipe.js.)
  wipe: (confirm) => ipcRenderer.invoke("voice:wipe", { confirm: String(confirm || "").slice(0, 20) }),
  // (PROFILE → TWO-FACTOR, 2026-12-19: { on }; a new authenticator { factorId, qr, secret }; its first code; a current code to
  //  turn it off. Never a token here.)
  twoFactor: () => ipcRenderer.invoke("voice:twoFactor"),
  twoFactorEnroll: () => ipcRenderer.invoke("voice:twoFactorEnroll"),
  twoFactorEnable: (factorId, code) => ipcRenderer.invoke("voice:twoFactorEnable", { factorId: String(factorId || "").slice(0, 100), code: String(code || "").slice(0, 20) }),
  twoFactorDisable: (code) => ipcRenderer.invoke("voice:twoFactorDisable", { code: String(code || "").slice(0, 20) }),
  // (The screen helper's model and effort, 2026-12-19: screen-agent.js; for the Model tab of Screen control's panel.)
  screenHelper: () => ipcRenderer.invoke("voice:screenHelper"),
  setScreenHelper: (o) => ipcRenderer.invoke("voice:setScreenHelper", o && typeof o === "object" ? { ...(o.model !== undefined ? { model: String(o.model) } : {}), ...(o.effort !== undefined ? { effort: String(o.effort) } : {}) } : {}),
  interactive: (yes) => ipcRenderer.send("voice:interactive", !!yes),
  // (The voice view's ✕ quits Go Farther; Coder's logo opens Coder or is moved; updates, 2026-12-19.)
  quit: () => ipcRenderer.send("voice:quit"),
  // (Coder's voice, whose window never shows: its state for the message box, and mute from there. The new layout, one-view.js.)
  live: (v) => ipcRenderer.send("voice:live", JSON.parse(JSON.stringify(v || {}))),
  onMute: on("voice:mute"),
  onPlaySample: on("voice:playSample"),
  // (Another place picked.)
  go: (to) => ipcRenderer.send("voice:go", String(to || "")),
  // (The voice's line closed: the app lets go of the computer, so the "using your computer" tag and edge go. 2026-12-20.)
  lineClosed: () => ipcRenderer.send("voice:lineClosed"),
  coderOpen: (p) => ipcRenderer.send("voice:coderOpen", { x: Number(p && p.x), y: Number(p && p.y) }),
  coderLogo: (p) => ipcRenderer.send("voice:coderLogo", { x: Number(p && p.x), y: Number(p && p.y) }),
  coderEye: (hide) => ipcRenderer.send("voice:coderEye", hide === true),
  updateInstall: () => ipcRenderer.invoke("voice:updateInstall"),
  // (What's new in Go Farther, 2026-12-20: opened by itself once, Got it, See all updates.)
  newsOpened: () => ipcRenderer.invoke("voice:newsOpened"),
  newsSeen: () => ipcRenderer.invoke("voice:newsSeen"),
  newsAll: () => ipcRenderer.invoke("voice:newsAll"),
  // (SIGN-IN IN THE VOICE VIEW, stage 2 2026-12-19: the card's steps, done by the main process, account.js; never a token here.)
  account: {
    sendCode: (email) => ipcRenderer.invoke("account:sendCode", { email: String(email || "").slice(0, 300) }),
    resend: () => ipcRenderer.invoke("account:resend"),
    back: () => ipcRenderer.invoke("account:back"),
    verify: (code) => ipcRenderer.invoke("account:verify", { code: String(code || "").slice(0, 20) }),
    oauth: (provider) => ipcRenderer.invoke("account:oauth", { provider: String(provider || "") }),
    cancel: () => ipcRenderer.invoke("account:cancel"),
    // (Two-factor's step on the card, 2026-12-19.)
    mfaVerify: (code, trust) => ipcRenderer.invoke("account:mfaVerify", { code: String(code || "").slice(0, 20), trust: trust === true }),
    mfaCancel: () => ipcRenderer.invoke("account:mfaCancel"),
    signOut: () => ipcRenderer.invoke("account:signOut"),
    // (Profile → Delete account, 2026-12-19: only with DELETE typed; account.js deleteAccount.)
    deleteAccount: (confirm) => ipcRenderer.invoke("account:delete", { confirm: String(confirm || "").slice(0, 20) }),
    legal: (which) => ipcRenderer.send("account:legal", which === "privacy" ? "privacy" : which === "contact" ? "contact" : "terms"),
    focus: () => ipcRenderer.send("account:focus"),
  },
  onAccount: on("voice:account"),
  onCoder: on("voice:coder"),
  onUpdate: on("voice:update"),
  onOpen: on("voice:opened"),
  onClosing: on("voice:closing"),
  onPick: on("voice:pick"),
  onReport: on("voice:report"),
  onTarget: on("voice:target"),
  onAlert: on("voice:alert"),
  onRetitle: on("voice:retitle"),
  onSettings: on("voice:settings"),
  onScreenChanged: on("voice:screenChanged"),
});
