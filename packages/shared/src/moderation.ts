/**
 * Offensive-word filter (App Store guideline 1.2: "a method for filtering objectionable material from being posted").
 * Applied on the server to everything people post — messages, edits, polls, channel names and topics — so the website,
 * desktop and phone apps all get it. A bad word is hidden behind stars ("f***"), the rest of the message goes through
 * unchanged. Whole words only, so ordinary words that merely contain one ("Scunthorpe", "class") are left alone.
 * Mentions (<@id>), links and code are never touched.
 */

/** Words that are always hidden (matched after lower-casing, 0→o 1→i 3→e 4→a 5→s 7→t @→a $→s, and squeezing repeats). */
const EXACT = [
  // English
  "fuck", "fucks", "fucked", "fucker", "fuckers", "fucking", "fuckin", "fuckoff", "fuk", "fck", "fcking", "wtf", "stfu",
  "motherfucker", "motherfuckers", "motherfucking",
  "shit", "shits", "shitty", "shitting", "bullshit", "horseshit", "dipshit", "shithead",
  "bitch", "bitches", "bitchy", "sonofabitch",
  "cunt", "cunts", "asshole", "assholes", "arsehole", "arseholes", "dickhead", "dickheads",
  "bastard", "bastards", "whore", "whores", "slut", "sluts", "wanker", "wankers", "twat", "twats", "jackass", "dumbass",
  "nigger", "niggers", "nigga", "niggas", "faggot", "faggots", "fag", "fags", "retard", "retards", "retarded",
  "spic", "spics", "kike", "kikes", "tranny", "trannies",
  // Hindi / Hinglish (romanised)
  "chutiya", "chutiye", "chutia", "chutiyapa", "madarchod", "maderchod", "madarchot", "behenchod", "bhenchod", "behanchod",
  "bhanchod", "bhosdike", "bhosdi", "bhosda", "bhosdiwale", "gandu", "gaandu", "randi", "randwa", "lund", "lauda", "lavda",
  "lawda", "chut", "bsdk", "mkc", "bkl", "jhatu", "jhaat", "harami", "haramkhor", "kamina", "kamine",
  // Devanagari
  "चूतिया", "मादरचोद", "बहनचोद", "भोसड़ी", "भोसडी", "गांडू", "रंडी", "लौड़ा", "लंड", "हरामी", "कमीना",
];

/** Roots that are hidden however they end ("fuckwit", "shitshow", "motherfuckin"). Kept short and unambiguous. */
const ROOTS = ["fuck", "motherfuck", "shit", "cunt", "nigger", "faggot", "madarchod", "behenchod", "bhenchod", "bhosd", "chutiy"];

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i" };

/** lower-case, undo look-alike characters, squeeze repeated letters ("fuuuuck" → "fuck"). */
function key(word: string): string {
  const low = word.toLowerCase().normalize("NFC");
  let out = "";
  for (const ch of low) {
    const c = LEET[ch] ?? ch;
    if (c === "*" || c === "." || c === "_" || c === "-") continue;
    if (out.endsWith(c)) continue;
    out += c;
  }
  return out;
}

const EXACT_KEYS = new Set(EXACT.map(key));
const ROOT_KEYS = ROOTS.map(key);

function isBad(word: string): boolean {
  if (!/[\p{L}]/u.test(word)) return false;
  const k = key(word);
  if (k.length < 2) return false;
  if (EXACT_KEYS.has(k)) return true;
  return ROOT_KEYS.some((r) => k.startsWith(r));
}

/** Parts never filtered: mentions and other <…> markup, links, code. */
const PROTECTED = /(<[^>\n]*>|https?:\/\/[^\s<>]+|```[\s\S]*?```|`[^`\n]*`)/g;
/** A "word": letters and digits plus the look-alike symbols people use to dodge filters (f*ck, sh1t, @ss). */
const WORD = /[\p{L}\p{M}\p{N}@$*!._-]*[\p{L}\p{N}][\p{L}\p{M}\p{N}@$*!._-]*/gu;

function maskWord(w: string): string {
  // keep surrounding punctuation ("shit!" → "s***!")
  const m = w.match(/^([._!-]*)(.*?)([._!-]*)$/su);
  const [lead, core, tail] = m ? [m[1]!, m[2]!, m[3]!] : ["", w, ""];
  const chars = [...core];
  return `${lead}${chars[0] ?? ""}${"*".repeat(Math.max(chars.length - 1, 1))}${tail}`;
}

function cleanPlain(text: string): string {
  return text.replace(WORD, (w) => {
    if (isBad(w)) return maskWord(w);
    // "f*ck.you" or "shit-show": check the pieces too
    if (/[._-]/.test(w)) {
      const parts = w.split(/([._-]+)/);
      if (parts.some((p, i) => i % 2 === 0 && isBad(p))) return parts.map((p, i) => (i % 2 === 0 && isBad(p) ? maskWord(p) : p)).join("");
    }
    return w;
  });
}

/** The text with offensive words hidden. Returns the same string when there is nothing to hide. */
export function cleanText(text: string): string {
  if (!text) return text;
  return text
    .split(PROTECTED)
    .map((part, i) => (i % 2 === 1 ? part : cleanPlain(part)))
    .join("");
}

/** True when cleanText would change something (for tests and for flagging). */
export const hasOffensiveWords = (text: string) => cleanText(text) !== text;
