// Made by make-hidekeys.mjs: don't edit. Hides anything shaped like a key in a text: CoderKeys.hide(text) gives { text, count }.
(function () {
  'use strict';
  window.CoderKeys = { hide: (function keyHider(rules, mark) {
  // (A rule an old browser can't read is left out there; the Worker still has it.)
  const res = rules.map(([source, flags]) => { try { return new RegExp(source, flags); } catch (e) { return null; } }).filter(Boolean);
  const begin = "-----BEGIN[ A-Z0-9_-]{0,100}?PRIVATE KEY(?: BLOCK)?-----", end = "-----END[ A-Z0-9_-]{0,100}?PRIVATE KEY(?: BLOCK)?-----";
  // (A whole key block, or one cut off before its END line: its lines of key letters.)
  const blocks = [new RegExp(begin + "(?=[\\s\\S]{64})(?:(?!-----BEGIN)[\\s\\S])*?" + end, "gi"), new RegExp(begin + "(?:(?:\\s|\\\\n|\\\\r)*[A-Za-z0-9+/=]{20,})+", "gi")];
  const pass = (given) => {
    let text = given, count = 0;
    for (const re of blocks) text = text.replace(re, () => { count++; return mark; });
    // (A rule also takes the quote or line end after its key: only the key itself is replaced. Twice, for two keys with one
    // line end between them.)
    for (const re of res) for (let k = 0; k < 2; k++) text = text.replace(re, (all, key) => { count++; return typeof key === "string" && key ? all.replace(key, () => mark) : mark; });
    return { text, count };
  };
  return (value) => {
    const given = String(value == null ? "" : value), seen = pass(given);
    // (A key split by characters that don't show: looked for again without them, and only then are they dropped.)
    if (!/[^\t\n\r\x20-\x7e]/.test(given)) return seen;
    const bare = given.replace(/[\p{Cf}\p{Co}\p{Cs}\p{DI}\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/gu, "");
    if (bare === given) return seen;
    const again = pass(bare);
    return again.count > seen.count ? again : seen;
  };
})([["\\b(?:sk|pk|rk|whsec)_(?:live|test)_[A-Za-z0-9]{6,}\\b","g"],["\\b(?:xai|sk-ant|sk-proj|sk)-[A-Za-z0-9_-]{16,}\\b","g"],["\\bgh[pousr]_[A-Za-z0-9]{20,}\\b","g"],["\\bAKIA[0-9A-Z]{16}\\b","g"],["\\bBearer\\s+[A-Za-z0-9._~+/=-]{16,}","g"],["\\b((?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16})\\b","g"],["\\b(AIza[\\w-]{35})(?![\\w-])","g"],["\\bGOCSPX-[\\w-]{28}(?![\\w-])","g"],["(?:^|[\\\\'\"\\x60\\s>=:(,)])([a-zA-Z0-9_~.]{3}\\dQ~[a-zA-Z0-9_~.-]{31,34})(?:$|[\\\\'\"\\x60\\s<),])","g"],["\\b(dop_v1_[a-f0-9]{64})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(doo_v1_[a-f0-9]{64})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(sk[-]ant[-]api03-[a-zA-Z0-9_\\-]{93}AA)(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(sk-ant-admin01-[a-zA-Z0-9_\\-]{93}AA)(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["(?:(?<![\\w-])|(?<=\\\\[nr]))(?=[\\w-]+(?:[\\x60'\"\\s;]|\\\\[nr]|$))[\\w-]*?\\b(sk-ant-(?:oat|ort)\\d{2}-[\\w-]{20,})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["sk-[A-Za-z0-9_-]{8,200}T3BlbkFJ[A-Za-z0-9_-]{8,200}","g"],["\\bsk-[a-zA-Z0-9]{48}(?![a-zA-Z0-9])","g"],["\\b(hf_[a-zA-Z]{34})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\bsb_secret_[A-Za-z0-9_-]{20,}","g"],["\\bsbp_[a-z0-9]{40,}","g"],["ghp_[0-9a-zA-Z]{36}","g"],["github_pat_\\w{82}","g"],["(?:ghu|ghs)_[0-9a-zA-Z]{36}","g"],["gho_[0-9a-zA-Z]{36}","g"],["ghr_[0-9a-zA-Z]{36}","g"],["glpat-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["gldt-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["glrt-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["gloas-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["glptt-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["glagent-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["glimt-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["glsoat-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["glcbt-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["glft-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["glffct-[\\w=-]{20,}(?:\\.[0-9a-z]{9})?","g"],["xoxb-[0-9]{10,13}-[0-9]{10,13}[a-zA-Z0-9-]*","g"],["xox[a-z](?:-[0-9]{10,13}){3}-[a-zA-Z0-9-]{28,34}","g"],["xoxe(?:\\.xox[a-z])?-[0-9]-[A-Za-z0-9-]{28,}","g"],["xapp-\\d-[A-Z0-9]+-\\d+-[a-z0-9]+","ig"],["\\bxwfp-[a-zA-Z0-9-]{20,}","g"],["(?:https?:\\/\\/)?hooks\\.slack\\.com\\/(?:services|workflows|triggers)\\/[A-Za-z0-9+/_-]{40,}","ig"],["SK[0-9a-fA-F]{32}","g"],["\\b(SG\\.[a-zA-Z0-9=_\\-.]{66})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(npm_[a-zA-Z0-9]{36})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["pypi-AgEIcHlwaS5vcmc[\\w-]{50,1000}","g"],["\\b(dapi[a-f0-9]{32}(?:-\\d)?)(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["[a-zA-Z0-9]{14}\\.atlasv1\\.[a-zA-Z0-9\\-_=]{60,70}","g"],["\\b(pul-[a-f0-9]{40})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(PMAK-[a-fA-F0-9]{24}-[a-fA-F0-9]{34})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(eyJrIjoi[A-Za-z0-9+/]{70,400}={0,3})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(glc_[A-Za-z0-9+/]{32,400}={0,3})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(glsa_[A-Za-z0-9]{32}_[A-Fa-f0-9]{8})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\b(sntryu_[a-f0-9]{64})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["\\bsntrys_eyJpYXQiO[a-zA-Z0-9+/]{10,200}(?:LCJyZWdpb25fdXJs|InJlZ2lvbl91cmwi|cmVnaW9uX3VybCI6)[a-zA-Z0-9+/]{10,200}={0,2}_[a-zA-Z0-9+/]{43}","g"],["\\b((?:sk|rk)_(?:test|live|prod)_[a-zA-Z0-9]{10,99})(?:[\\x60'\"\\s;]|\\\\[nr]|$)","g"],["shpat_[a-fA-F0-9]{32}","g"],["shpss_[a-fA-F0-9]{32}","g"]], "[hidden]") };
})();
