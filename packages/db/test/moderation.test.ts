import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanText, hasOffensiveWords } from "@connect/shared/moderation";

test("ordinary work messages pass unchanged", () => {
  for (const s of [
    "Call Sarah @Ravi tomorrow 10am",
    "Scunthorpe office, class of 2026, assessment due, Dickens, cocktail party, passing the bass",
    "Please send the GST invoice to accounts@jdfusion.in by Friday!",
    "The engine is a 2.4L, price $1,200. ok?",
    "<@abc123fuckxyz> see https://example.com/shit-report and `fuck()`",
    "```\nconst shit = 1\n```",
    "Grand total: ₹4,500 — मैं कल आऊँगा",
    "",
  ]) {
    assert.equal(cleanText(s), s, s);
  }
});

test("offensive words are hidden, the rest of the message stays", () => {
  assert.equal(cleanText("this is fucking great"), "this is f****** great");
  assert.equal(cleanText("Shit!"), "S***!");
  assert.equal(cleanText("you are an ASSHOLE."), "you are an A******.");
  assert.equal(cleanText("what a madarchod"), "what a m********");
  assert.equal(cleanText("bhenchod kya hai"), "b******* kya hai");
  const hi = cleanText("तू चूतिया है");
  assert.ok(hi.startsWith("तू च*") && hi.endsWith(" है") && !hi.includes("चूतिया"), hi);
});

test("look-alike spellings are caught", () => {
  for (const s of ["fuuuuck", "f*ck", "sh1t", "$hit", "b1tch", "fuckwit", "shitshow", "f.u.c.k", "MOTHERFUCKER"]) {
    assert.ok(hasOffensiveWords(s), s);
  }
});

test("mentions and links next to a bad word survive", () => {
  assert.equal(cleanText("<@u1> shit happened, see https://x.io/a"), "<@u1> s*** happened, see https://x.io/a");
});
