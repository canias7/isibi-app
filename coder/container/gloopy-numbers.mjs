// WHICH PHONE NUMBERS MATE MAY CALL (2026-12-25), and what time it is there. Shared by Mate's machine and Coder's Worker; no Node APIs.
//
// Each country lists its ORDINARY lines (landline, mobile, and free ones where they can be reached): anything else, so every
// emergency, short, premium, shared-cost, personal and satellite number, is refused without having to be known. A country that is not
// here, or not on the Worker's own list (CALL_COUNTRIES), is refused too.

/** The +1 countries besides the United States and Canada, and the US territories: calls there cost many times more. */
const ISLANDS = "242 246 264 268 284 340 345 441 473 649 658 664 670 671 684 721 758 767 784 787 809 829 849 868 869 876 939".split(" ");
const CANADA = "204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 450 460 468 474 506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942".split(" ");
const FREE = "800 833 844 855 866 877 888".split(" ");
/** +1 area codes that are not a place: personal, data, government and carrier services. */
const NOT_A_PLACE = /^(456|5(00|2[1-9]|33|44|66|77|88)|600|622|700|710|900)$/;
const US_ZONES = {
  "America/Los_Angeles": "206 209 213 253 279 310 323 341 350 360 369 408 415 424 425 442 503 509 510 530 541 559 562 564 619 626 628 650 657 661 669 702 707 714 725 747 760 775 805 818 820 831 840 858 909 916 925 949 951 971",
  "America/Denver": "303 307 385 406 435 505 575 719 720 801 970 983",
  "America/Phoenix": "480 520 602 623 928",
  "America/Chicago": "205 210 214 217 218 224 225 228 251 254 256 262 281 308 309 312 314 316 318 319 320 325 331 334 337 346 361 402 405 409 414 417 430 432 447 464 469 479 501 504 507 512 515 531 539 557 563 572 573 580 601 605 608 612 615 618 620 629 630 636 641 651 659 660 662 682 701 708 712 713 715 726 730 731 737 763 769 773 779 785 806 815 816 817 830 832 847 861 870 872 901 903 931 913 918 920 936 938 940 945 952 956 972 975 979 985",
  "America/New_York": "201 202 203 207 212 215 216 220 223 227 229 234 239 240 248 252 267 269 272 276 283 301 302 304 305 313 315 317 321 324 326 329 330 332 335 336 339 347 351 352 380 386 401 404 407 410 412 413 419 423 434 436 440 443 445 463 470 472 475 478 484 502 508 513 516 517 518 540 551 561 567 570 571 582 585 586 603 606 607 609 610 614 616 617 631 640 645 646 656 667 678 680 681 686 689 703 704 706 716 717 718 724 727 732 734 740 743 754 757 762 765 770 771 772 774 781 786 802 803 804 810 813 814 821 826 828 835 838 839 843 845 848 854 856 857 859 862 863 864 865 878 904 906 908 910 912 914 917 919 929 930 934 937 941 947 948 954 959 973 978 980 984 989",
  "America/Anchorage": "907", "Pacific/Honolulu": "808",
};
const CA_ZONES = {
  "America/Vancouver": "236 250 257 604 672 778", "America/Edmonton": "368 403 587 780 825", "America/Regina": "306 474 639", "America/Winnipeg": "204 431 584",
  "America/Toronto": "226 249 263 289 343 354 365 367 382 416 418 437 438 450 468 514 519 548 579 581 613 647 683 705 742 753 819 873 905 942", "America/Halifax": "506 782 902", "America/St_Johns": "709",
};
const zonesBy = (t) => Object.fromEntries(Object.entries(t).flatMap(([z, l]) => l.split(" ").map((a) => [a, z])));
const US_BY = zonesBy(US_ZONES), CA_BY = zonesBy(CA_ZONES);
const US_ALL = ["America/New_York", "America/Los_Angeles"], CA_ALL = ["America/Halifax", "America/Vancouver"];
const one = (zone) => () => [zone];

export const COUNTRIES = Object.freeze({
  US: { name: "the United States", cc: "1", zones: (n) => (US_BY[n.slice(0, 3)] ? [US_BY[n.slice(0, 3)]] : US_ALL) },
  CA: { name: "Canada", cc: "1", zones: (n) => (CA_BY[n.slice(0, 3)] ? [CA_BY[n.slice(0, 3)]] : CA_ALL) },
  GB: { name: "the United Kingdom", cc: "44", ok: /^(1(?!481|534|624)\d{8,9}|2\d{9}|3\d{9}|7[1-57-9]\d{8}|80[08]\d{6,7})$/, zones: one("Europe/London") },
  IE: { name: "Ireland", cc: "353", ok: /^(1\d{7}|8[35-9]\d{7}|[24-6]\d{6,8}|7[1-9]\d{5,7}|9\d{6,8})$/, zones: one("Europe/Dublin") },
  AU: { name: "Australia", cc: "61", ok: /^[23478]\d{8}$/, zones: (n) => (n[0] === "8" ? ["Australia/Adelaide", "Australia/Perth"] : n[0] === "4" ? ["Australia/Sydney", "Australia/Perth"] : ["Australia/Sydney"]) },
  NZ: { name: "New Zealand", cc: "64", ok: /^([3467]\d{7}|9(?!00)\d{7}|2\d{7,9})$/, zones: one("Pacific/Auckland") },
  DE: { name: "Germany", cc: "49", ok: /^((?!900|700|800)[2-9]\d{6,10}|1(5\d|6[023]|7\d)\d{7,8})$/, zones: one("Europe/Berlin") },
  FR: { name: "France", cc: "33", ok: /^[1-79]\d{8}$/, zones: one("Europe/Paris") },
  ES: { name: "Spain", cc: "34", ok: /^(6\d{8}|7[1-9]\d{7}|[89][1-8]\d{7})$/, zones: one("Europe/Madrid") },
  IT: { name: "Italy", cc: "39", ok: /^(0\d{5,10}|3\d{8,9})$/, zones: one("Europe/Rome") },
  NL: { name: "the Netherlands", cc: "31", ok: /^([1-57]\d{8}|6[1-58]\d{7})$/, zones: one("Europe/Amsterdam") },
  BE: { name: "Belgium", cc: "32", ok: /^((?!90|70|80|78)[1-9]\d{7}|4[5-9]\d{7})$/, zones: one("Europe/Brussels") },
  AT: { name: "Austria", cc: "43", ok: /^(1(?!18)\d{4,10}|[2-5]\d{5,11}|6\d{6,11}|7[2-9]\d{5,10})$/, zones: one("Europe/Vienna") },
  CH: { name: "Switzerland", cc: "41", ok: /^([2-6]\d{8}|7[15-9]\d{7}|[89]1\d{7})$/, zones: one("Europe/Zurich") },
  SE: { name: "Sweden", cc: "46", ok: /^(?!900|939|944|99|77|20)[1-9]\d{6,8}$/, zones: one("Europe/Stockholm") },
  NO: { name: "Norway", cc: "47", ok: /^[2-79]\d{7}$/, zones: one("Europe/Oslo") },
  DK: { name: "Denmark", cc: "45", ok: /^(?!90|80)[2-9]\d{7}$/, zones: one("Europe/Copenhagen") },
  PT: { name: "Portugal", cc: "351", ok: /^(2\d{8}|9[1236]\d{7})$/, zones: one("Europe/Lisbon") },
});
/** Where calls may go until the Worker says otherwise (CALL_COUNTRIES, comma-separated). */
export const DEFAULT_COUNTRIES = Object.freeze(["US", "CA"]);
export const cleanCountries = (s) => { const l = String(s || "").toUpperCase().split(/[\s,]+/).filter((c) => Object.hasOwn(COUNTRIES, c)); return l.length ? [...new Set(l)] : [...DEFAULT_COUNTRIES]; };
const EMERGENCY = new Set("000 08 100 101 102 103 104 108 110 111 112 113 115 117 118 119 120 122 123 129 133 144 190 191 192 193 194 199 911 922 933 988 997 998 999 15 17 18 061".split(" "));

/** A number as typed → { number: "+14155550132", country: "US", zones } or { error }: only an ordinary line in one of `countries`. */
export function checkNumber(raw, countries = DEFAULT_COUNTRIES) {
  const s = String(raw ?? "").trim();
  if (!s) return { error: "give the phone number" };
  if (s.length > 40 || !/^(tel:)?[+\d\s().\-–/]+$/i.test(s)) return { error: "that is not a phone number: give it with its country code, like +1 415 555 0132" };
  let d = s.replace(/\D/g, "");
  if (EMERGENCY.has(d)) return { error: "emergency and crisis numbers are never called. If somebody is in danger, tell the owner to call it themselves, now" };
  if (/^tel:\+|^\+/i.test(s)) { /* its country code is there */ }
  else if (d.startsWith("00") && d.length > 9) d = d.slice(2);
  else if (countries.some((c) => c === "US" || c === "CA") && (d.length === 10 || (d.length === 11 && d[0] === "1"))) d = d.length === 10 ? "1" + d : d;
  else return { error: d.length < 7 ? "short numbers are never called" : "give the number with its country code, like +1 415 555 0132" };
  const no = (why) => ({ error: why + ". Calls go only to ordinary lines in " + countries.map((c) => COUNTRIES[c].name).join(", ") });
  if (d[0] === "1") {
    const n = d.slice(1), area = n.slice(0, 3);
    if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(n) || /^.11/.test(n)) return { error: "that is not a complete phone number" };
    if (ISLANDS.includes(area)) return no("that number is in another country, though it starts with +1");
    if (NOT_A_PLACE.test(area) || /^(976|950)$/.test(n.slice(3, 6)) || /^.11$/.test(n.slice(3, 6))) return no("that is a premium or special number");
    const country = CANADA.includes(area) ? "CA" : "US", free = FREE.includes(area);
    if (free ? !countries.some((c) => c === "US" || c === "CA") : !countries.includes(country)) return no("that number is in " + COUNTRIES[country].name);
    return { number: "+" + d, country: free && !countries.includes("US") ? "CA" : country, zones: free ? [] : COUNTRIES[country].zones(n) }; // (a free line has no place, so no night)
  }
  const country = Object.keys(COUNTRIES).find((c) => COUNTRIES[c].cc !== "1" && d.startsWith(COUNTRIES[c].cc));
  if (!country || !countries.includes(country)) return no(country ? "that number is in " + COUNTRIES[country].name : "that country is not one Mate calls");
  // (The 0 people write inside: +44 (0)20 …. Italy's is part of the number.)
  const c = COUNTRIES[country], n = country === "IT" ? d.slice(c.cc.length) : d.slice(c.cc.length).replace(/^0/, "");
  if (!c.ok.test(n)) return no("that is a premium or special number, or it is not complete");
  return { number: "+" + c.cc + n, country, zones: c.zones(n) };
}

/** The hours calls are made in, there: from 8 in the morning to 9 at night. */
export const DAY_FROM = 8, DAY_TO = 21;
const clock = (zone, at) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at)).map((x) => [x.type, x.value])); return { h: Number(p.hour), said: p.hour + ":" + p.minute }; };
/** Whether it is night there now: "" or what time it is. A number whose place can't be told has to be in the day everywhere it may be. */
export function nightThere(zones, at = Date.now()) {
  for (const z of zones) { const t = clock(z, at); if (t.h < DAY_FROM || t.h >= DAY_TO) return t.said + " (" + z.split("/").pop().replace(/_/g, " ") + " time)"; }
  return "";
}
/** "+14155550132" → "+1 415 555 0132", to read. */
export const niceNumber = (n) => { const s = String(n || ""); const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(s); if (m) return "+1 " + m[1] + " " + m[2] + " " + m[3]; const c = Object.values(COUNTRIES).find((x) => x.cc !== "1" && s.startsWith("+" + x.cc)); return c ? "+" + c.cc + " " + s.slice(1 + c.cc.length).replace(/(\d{3})(?=\d{3})/g, "$1 ") : s; };
