/**
 * When may a follow-up text go out? In the customer's own local time, with the stricter states' limits. Not for answers:
 * those go out at any hour. The place comes from the phone's area code plus the ZIP and state on the lead; when in doubt
 * it returns more places, not fewer, and the hours must suit all of them.
 */

/** One possible location. `state` is a US state/territory or Canadian province; "??" means it could be anywhere. */
export type Spot = { state: string; tz: string };
/** `sure` is true when a ZIP code confirms the area code's state. People keep their number when they move. */
export type Place = { spots: Spot[]; sure: boolean };

const E = "America/New_York", C = "America/Chicago", M = "America/Denver", P = "America/Los_Angeles";

const AREA_CODES: Record<string, string> = {
  AL: "205 251 256 334 659 938", AK: "907", AZ: "480 520 602 623 928", AR: "327 479 501 870",
  CA: "209 213 279 310 323 341 350 369 408 415 424 442 510 530 559 562 619 626 628 650 657 661 669 707 714 738 747 760 805 818 820 831 840 858 909 916 925 949 951",
  CO: "303 719 720 748 970 983", CT: "203 475 860 959", DE: "302", DC: "202 771",
  FL: "239 305 321 324 352 386 407 448 561 645 656 689 727 728 754 772 786 813 850 863 904 941 954",
  GA: "229 404 470 478 678 706 762 770 912 943", HI: "808", ID: "208 986",
  IL: "217 224 309 312 331 447 464 618 630 708 730 773 779 815 847 872", IN: "219 260 317 463 574 765 812 930",
  IA: "319 515 563 641 712", KS: "316 620 785 913", KY: "270 364 502 606 859", LA: "225 318 337 504 985",
  ME: "207", MD: "227 240 301 410 443 667", MA: "339 351 413 508 617 774 781 857 978",
  MI: "231 248 269 313 517 586 616 734 810 906 947 989", MN: "218 320 507 612 651 763 952", MS: "228 601 662 769",
  MO: "235 314 417 557 573 636 660 816 975", MT: "406", NE: "308 402 531", NV: "702 725 775", NH: "603",
  NJ: "201 551 609 640 732 848 856 862 908 973", NM: "505 575",
  NY: "212 315 329 332 347 363 516 518 585 607 631 646 680 716 718 838 845 914 917 929 934",
  NC: "252 336 472 704 743 828 910 919 980 984", ND: "701", OH: "216 220 234 283 326 330 380 419 440 513 567 614 740 937",
  OK: "405 539 572 580 918", OR: "458 503 541 971", PA: "215 223 267 272 412 445 484 570 582 610 717 724 814 835 878",
  RI: "401", SC: "803 821 839 843 854 864", SD: "605", TN: "423 615 629 731 865 901 931",
  TX: "210 214 254 281 325 346 361 409 430 432 469 512 682 713 726 737 806 817 830 832 903 915 936 940 945 956 972 979",
  UT: "385 435 801", VT: "802", VA: "276 434 540 571 686 703 757 804 826 948", WA: "206 253 360 425 509 564",
  WV: "304 681", WI: "262 274 353 414 534 608 715 920", WY: "307",
  PR: "787 939", VI: "340", GU: "671", MP: "670", AS: "684",
  AB: "368 403 587 780 825", BC: "236 250 257 604 672 778", MB: "204 431 584", NB: "428 506", NL: "709 879", NS: "782 902",
  ON: "226 249 289 343 365 382 416 437 519 548 613 647 683 705 742 753 807 905 942",
  QC: "263 273 354 367 418 438 450 468 514 579 581 819 873", SK: "306 474 639", YT: "867",
};

/** Every time zone used in a state. */
const STATE_ZONES: Record<string, string[]> = {
  ...Object.fromEntries("CT DE DC GA ME MD MA NH NJ NY NC OH PA RI SC VT VA WV".split(" ").map((s) => [s, [E]])),
  ...Object.fromEntries("AL AR IL IA LA MN MS MO OK WI".split(" ").map((s) => [s, [C]])),
  ...Object.fromEntries("CO MT NM UT WY".split(" ").map((s) => [s, [M]])),
  CA: [P], WA: [P], AK: ["America/Anchorage", "America/Adak"], AZ: ["America/Phoenix", M], HI: ["Pacific/Honolulu"],
  FL: [E, C], IN: [E, C], KY: [E, C], MI: [E, C], TN: [E, C],
  KS: [C, M], NE: [C, M], ND: [C, M], SD: [C, M], TX: [C, M], ID: [M, P], NV: [M, P], OR: [M, P],
  PR: ["America/Puerto_Rico"], VI: ["America/Puerto_Rico"], GU: ["Pacific/Guam"], MP: ["Pacific/Guam"], AS: ["Pacific/Pago_Pago"],
  AB: ["America/Edmonton"], BC: ["America/Vancouver", "America/Edmonton"], MB: ["America/Winnipeg"], NB: ["America/Halifax"], NS: ["America/Halifax"],
  NL: ["America/St_Johns", "America/Halifax"], ON: ["America/Toronto", "America/Winnipeg"], QC: ["America/Toronto"], SK: ["America/Regina"],
  YT: ["America/Whitehorse", "America/Edmonton", "America/Winnipeg", "America/Toronto"],
};

/** Area codes that lie in one zone of a state that has two. The rest of those states get both zones. */
const ONE_ZONE: [string, string][] = [
  ["239 305 321 324 352 386 407 561 645 656 689 727 728 754 772 786 813 863 904 941 954", E], // Florida outside the Panhandle
  ["260 317 463 765 502 606 859 865 231 248 269 313 517 586 616 734 810 947 989", E],
  ["615 629 731 901 316 913 402 531 204 431 584", C],
  ["210 214 254 281 325 346 361 409 430 432 469 512 682 713 726 737 806 817 830 832 903 936 940 945 956 972 979", C],
  ["915", M],
  ["480 520 602 623", "America/Phoenix"],
  ["503 971 702 725 257 604", P],
  ["226 249 289 343 365 382 416 437 519 548 613 647 683 705 742 753 905 942", "America/Toronto"],
];

const spotsByArea = new Map<string, Spot[]>();
for (const [state, codes] of Object.entries(AREA_CODES)) {
  for (const code of codes.split(" ")) spotsByArea.set(code, STATE_ZONES[state]!.map((tz) => ({ state, tz })));
}
for (const [codes, tz] of ONE_ZONE) {
  for (const code of codes.split(" ")) spotsByArea.set(code, [{ state: spotsByArea.get(code)![0]!.state, tz }]);
}

/** First three ZIP digits → state. */
const ZIP_RANGES =
  "005 NY,006-007 PR,008 VI,009 PR,010-027 MA,028-029 RI,030-038 NH,039-049 ME,050-054 VT,055 MA,056-059 VT,060-069 CT,070-089 NJ,100-149 NY,150-196 PA,197-199 DE," +
  "200 DC,201 VA,202-205 DC,206-219 MD,220-246 VA,247-268 WV,270-289 NC,290-299 SC,300-319 GA,320-339 FL,341-349 FL,350-369 AL,370-385 TN,386-397 MS,398-399 GA," +
  "400-427 KY,430-459 OH,460-479 IN,480-499 MI,500-528 IA,530-549 WI,550-567 MN,570-577 SD,580-588 ND,590-599 MT,600-629 IL,630-658 MO,660-679 KS,680-693 NE," +
  "700-714 LA,716-729 AR,730-732 OK,733 TX,734-749 OK,750-799 TX,800-816 CO,820-831 WY,832-838 ID,840-847 UT,850-865 AZ,870-884 NM,885 TX,889-898 NV," +
  "900-961 CA,967-968 HI,969 GU,970-979 OR,980-994 WA,995-999 AK";
const zipStates = new Map<string, string>();
for (const part of ZIP_RANGES.split(",")) {
  const [range, state] = part.split(" ") as [string, string];
  const [from, to = from] = range.split("-") as [string, string?];
  for (let n = +from; n <= +to; n++) zipStates.set(String(n).padStart(3, "0"), state);
}

const statesGiven = (zip?: string | null, state?: string | null) =>
  [zipStates.get(zip?.trim().match(/^(\d{3})\d{2}(?:-\d{4})?$/)?.[1] ?? ""), state?.trim().toUpperCase()].filter((s): s is string => !!s && s in STATE_ZONES);

/** `phone` is E.164 (+13105550123). */
export function customerPlace(phone: string, zip?: string | null, state?: string | null): Place {
  const spots = spotsByArea.get(phone.match(/^\+?1?(\d{3})\d{7}$/)?.[1] ?? "");
  // Toll-free, foreign or brand-new area code: only hours that suit the whole country, from the East Coast to Hawaii
  if (!spots) return { spots: [{ state: "??", tz: E }, { state: "??", tz: "Pacific/Honolulu" }], sure: false };

  const known = statesGiven(zip, state);
  const home = spots[0]!.state;
  const others = [...new Set(known)].filter((s) => s !== home);
  return {
    spots: [...spots, ...others.flatMap((s) => STATE_ZONES[s]!.map((tz) => ({ state: s, tz })))],
    sure: known.includes(home) && !others.length,
  };
}

/**
 * States where she says in her first text that an AI is writing (checked 2026-12-31, not legal advice). Maine: any text
 * chat in trade that could pass for a person (10 MRSA 1500-DD). New Jersey: a sales bot must say so at the start, but the
 * law speaks of "online" accounts, so texts may be outside (56:18-1, 56:18-2). California: only forbids hiding it to
 * deceive, online; saying it is the safe side (B&P 17940, 17941). Everywhere else, unknown places included: only when the
 * customer asks, which she always answers honestly.
 */
const SAY_AI_FIRST = new Set(["ME", "NJ", "CA"]);
/** The ZIP or state they gave says where they live; the area code only when they gave neither (people keep numbers when they move). */
export function mustSayAi(phone: string, zip?: string | null, state?: string | null) {
  const given = statesGiven(zip, state);
  return (given.length ? given : customerPlace(phone).spots.map((s) => s.state)).some((s) => SAY_AI_FIRST.has(s));
}

/**
 * Our own hours: 10 AM to 8 PM where the customer is, any day. That is inside the federal limit (8 AM–9 PM local time,
 * 47 CFR 64.1200(c)(1)) and every state's daily hours except those in STATE_LIMITS. Checked December 2026.
 */
export const TEXT_HOURS = { start: 10, end: 20 };

type Limit = { end?: number; saturdayEnd?: number; noSaturday?: boolean; noSunday?: boolean; sundayStart?: number; sundayEnd?: number; noHolidays?: boolean };
const NO_SUNDAY_OR_HOLIDAY: Limit = { noSunday: true, noHolidays: true };
const CANADA: Limit = { saturdayEnd: 18, sundayEnd: 18 };
/** States stricter than TEXT_HOURS. Some exempt customers who asked to be contacted; we keep to the hours anyway. */
const STATE_LIMITS: Record<string, Limit> = {
  AL: NO_SUNDAY_OR_HOLIDAY, // Ala. Admin. Code 770-X-5-.17
  LA: NO_SUNDAY_OR_HOLIDAY, // La. R.S. 45:811
  UT: NO_SUNDAY_OR_HOLIDAY, // Utah Code 13-25a-103
  MS: { noSunday: true }, // Miss. Code 77-3-723
  PA: { ...NO_SUNDAY_OR_HOLIDAY, end: 19 }, // 73 P.S. 2241 et seq., as amended by Act 47 of 2026 (covers texts since Oct 18, 2026)
  RI: { ...NO_SUNDAY_OR_HOLIDAY, end: 18, saturdayEnd: 17 }, // R.I. Gen. Laws 5-61-2(2), 5-61-3.6
  SD: { noSaturday: true, noSunday: true }, // SDCL 37-30-28
  TX: { sundayStart: 12 }, // Tex. Bus. & Com. Code 301.051
  ...Object.fromEntries("AB BC MB NB NL NS ON QC SK YT".split(" ").map((p) => [p, CANADA])),
  "??": { ...NO_SUNDAY_OR_HOLIDAY, noSaturday: true, end: 18 }, // unknown place: all of the above at once
};

const formats = new Map<string, Intl.DateTimeFormat>();
function localTime(d: Date, tz: string) {
  let f = formats.get(tz);
  if (!f) formats.set(tz, (f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23" })));
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, +x.value]));
  return { y: p.year!, m: p.month!, d: p.day!, h: p.hour!, weekday: new Date(Date.UTC(p.year!, p.month! - 1, p.day!)).getUTCDay() };
}

const holidaysByYear = new Map<number, Set<string>>();
/** Federal holidays (and the weekday they're observed), plus the state holidays of the states above. */
function isHoliday(y: number, m: number, d: number) {
  let days = holidaysByYear.get(y);
  if (!days) {
    days = new Set<string>();
    const key = (x: Date) => `${x.getUTCMonth() + 1}/${x.getUTCDate()}`;
    const add = (month: number, day: number) => days!.add(key(new Date(Date.UTC(y, month - 1, day))));
    /** nth weekday of a month; n = 0 is the last one of the month before. */
    const nth = (month: number, weekday: number, n: number) => 1 + ((weekday - new Date(Date.UTC(y, month - 1, 1)).getUTCDay() + 7) % 7) + (n - 1) * 7;
    for (const [month, day] of [[1, 1], [6, 14], [6, 19], [7, 4], [7, 24], [11, 11], [12, 25]] as [number, number][]) {
      add(month, day);
      const w = new Date(Date.UTC(y, month - 1, day)).getUTCDay();
      if (w === 6) add(month, day - 1);
      if (w === 0) add(month, day + 1);
    }
    if (new Date(Date.UTC(y + 1, 0, 1)).getUTCDay() === 6) add(12, 31); // next New Year's Day, observed on Friday
    add(1, nth(1, 1, 3)); // Martin Luther King Jr. Day
    add(2, nth(2, 1, 3)); // Presidents' Day
    add(4, nth(4, 1, 4)); // Alabama: Confederate Memorial Day
    add(6, nth(6, 1, 0)); // Memorial Day
    add(6, nth(6, 1, 1)); // Alabama: Jefferson Davis' birthday
    add(8, nth(8, 1, 2)); // Rhode Island: Victory Day
    add(9, nth(9, 1, 1)); // Labor Day
    add(10, nth(10, 1, 2)); // Columbus Day
    add(11, nth(11, 1, 1) + 1); // Election Day
    add(11, nth(11, 4, 4)); // Thanksgiving
    add(11, nth(11, 4, 4) + 1);
    // Easter Sunday (Gregorian), for Good Friday and Mardi Gras
    const a = y % 19, b = Math.floor(y / 100), c = y % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
    const easter = [Math.floor(n / 31), (n % 31) + 1];
    add(easter[0]!, easter[1]! - 2);
    add(easter[0]!, easter[1]! - 47);
    holidaysByYear.set(y, days);
  }
  return days.has(`${m}/${d}`);
}

function allowedIn(state: string, tz: string, d: Date) {
  const t = localTime(d, tz);
  const s = STATE_LIMITS[state] ?? {};
  let { start, end } = TEXT_HOURS;
  end = Math.min(end, s.end ?? 24);
  if (t.weekday === 6) {
    if (s.noSaturday) return false;
    end = Math.min(end, s.saturdayEnd ?? 24);
  }
  if (t.weekday === 0) {
    if (s.noSunday) return false;
    start = Math.max(start, s.sundayStart ?? 0);
    end = Math.min(end, s.sundayEnd ?? 24);
  }
  return t.h >= start && t.h < end && !(s.noHolidays && isHoliday(t.y, t.m, t.d));
}

const COASTS = ["America/New_York", "America/Los_Angeles"];

/** May an automatic text go to this customer at `d`? It has to be allowed in every place they might be. */
export function canTextAt(place: Place, d = new Date()): boolean {
  // Known only from the area code: they may have moved, so also keep the federal 8 AM–9 PM on both coasts
  if (!place.sure && COASTS.some((tz) => { const { h } = localTime(d, tz); return h < 8 || h >= 21; })) return false;
  return place.spots.every((s) => allowedIn(s.state, s.tz, d));
}
