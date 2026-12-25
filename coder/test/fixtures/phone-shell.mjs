// THE PHONE APP AROUND THE PAGE, FOR TESTS (2026-12-25): a stand-in for what the app (coder/mobile) puts in it: the plugins, each call
// noted in window.__native.calls, and window.__native.fire(plugin, event, data) for what the phone would say.
export const IOS_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 GoFartherApp/1.1.0";
export const ANDROID_UA = "Mozilla/5.0 (Linux; Android 16; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 GoFartherApp/1.1.0";
/** `refuse`: the phone's own words when it can't get an address for notifications. */
/** `launch`: the link the app was opened with. `push`: this build has its Firebase settings. `allow`: what the phone says to notifications. */
export const shell = ({ launch = "", push = true, allow = "granted", save = true, refuse = "" } = {}) => `(() => {
  const calls = [], on = {}; let perm = 'prompt';
  const say = (p, m, answer) => [m, async (o) => { calls.push([p + '.' + m, o]); return typeof answer === 'function' ? answer(o) : answer; }];
  const plugin = (p, ...ms) => ({ addListener: (e, f) => { (on[p + '.' + e] = on[p + '.' + e] || []).push(f); return Promise.resolve({ remove: () => {} }); }, ...Object.fromEntries(ms.map((m) => say(p, ...[].concat(m)))) });
  const token = /Android/.test(navigator.userAgent) ? 'fGx1:' + 'APA91b'.repeat(20) : 'a1'.repeat(32);
  window.__native = { calls, token, names: () => calls.map((c) => c[0]), of: (n) => calls.filter((c) => c[0] === n).map((c) => c[1]), allow: ${JSON.stringify(allow)}, fire: (p, e, d) => (on[p + '.' + e] || []).forEach((f) => f(d)) };
  window.Capacitor = { isNativePlatform: () => true, Plugins: {
    App: plugin('App', ['getLaunchUrl', ${launch ? `{ url: ${JSON.stringify(launch)} }` : "undefined"}], 'minimizeApp'),
    Browser: plugin('Browser', 'open', 'close'), SystemBars: plugin('SystemBars', 'setStyle'), Share: plugin('Share', 'share'),
    Filesystem: plugin('Filesystem', 'rmdir', ['writeFile', (o) => ({ uri: 'file:///cache/' + o.path })]),
    PushNotifications: plugin('PushNotifications', ['checkPermissions', () => ({ receive: perm })], ['requestPermissions', () => { perm = window.__native.allow; return { receive: perm }; }], ['register', () => { setTimeout(() => (${JSON.stringify(refuse)} ? window.__native.fire('PushNotifications', 'registrationError', { error: ${JSON.stringify(refuse)} }) : window.__native.fire('PushNotifications', 'registration', { value: window.__native.token })), 20); }], 'unregister', 'createChannel'),
    ...(/Android/.test(navigator.userAgent) ? { GoFarther: plugin('GoFarther', ['info', { push: ${push}, save: ${save} }], ['save', () => { if (!${save}) throw new Error('not on this Android'); }]) } : {}) } };
})();`;
