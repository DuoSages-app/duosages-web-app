// DuoSages Web — when a sentence is asking for a cast, and which spread fits it
// (CastCue.kt, word for word).

import { DEFAULT_SPREAD_ID } from "../data/spreads";

export interface SpreadSuggestion {
  spreadId: string;
  reason: string;
  options?: string[] | null;
}

const CUE_WORD = /[a-z]+(?:'[a-z]+)?/g;
const plain = (text: string) => text.trim().toLowerCase().replace(/’/g, "'");
const wordsOf = (lowered: string) => lowered.match(CUE_WORD) ?? [];

const ASKING_OPENERS = new Set([
  "what", "how", "will", "would", "should", "shall", "can", "could", "is", "are", "am",
  "do", "does", "did", "when", "where", "which", "who", "why", "may", "might",
]);
const FORWARD_OPENERS = new Set(["will", "would", "should", "shall", "when"]);
const FIRST_PERSON = new Set(["i", "i'm", "i'll", "i've", "i'd", "me", "my", "mine", "myself", "we", "we're", "us", "our"]);
const TIME_WORDS = new Set(["today", "tonight", "tomorrow", "week", "month", "year", "future", "soon", "next", "ahead", "time"]);
const ASKING_PHRASES = ["what if", "i wonder", "i want to know", "i need to know", "tell me"];
const ABOUT_THE_SITTING_WORDS = new Set([
  "card", "cards", "reading", "readings", "spread", "spreads", "hexagram", "hexagrams",
  "cast", "casting", "coins", "tarot", "reversed", "upright", "arcana", "trigram", "trigrams",
  "cups", "wands", "swords", "pentacles",
]);
const ABOUT_THE_SITTING_PHRASES = [
  "you said", "you say", "you mean", "you meant", "did you", "are you", "who are you",
  "what are you", "this app", "the app", "i ching", "repeating", "the fool", "the magician",
  "high priestess", "the empress", "the emperor", "the hierophant", "the lovers",
  "the chariot", "the hermit", "wheel of fortune", "hanged man", "the devil", "the tower",
  "the star", "the moon", "the sun", "judgement",
];

/** True when the seeker's own words are a question the cards could take. */
export function asksForACast(text: string): boolean {
  const lowered = plain(text);
  const words = wordsOf(lowered);
  if (words.length < 3) return false;
  if (words.some((w) => ABOUT_THE_SITTING_WORDS.has(w))) return false;
  if (ABOUT_THE_SITTING_PHRASES.some((p) => lowered.includes(p))) return false;
  const asking =
    lowered.includes("?") || ASKING_OPENERS.has(words[0]!) || ASKING_PHRASES.some((p) => lowered.includes(p)) || lowered.includes("should i ");
  if (!asking) return false;
  return words.some((w) => FIRST_PERSON.has(w)) || words.some((w) => TIME_WORDS.has(w)) || FORWARD_OPENERS.has(words[0]!);
}

interface SpreadRule {
  spreadId: string;
  reason: string;
  words?: Set<string>;
  phrases?: string[];
}

const SPREAD_RULES: SpreadRule[] = [
  {
    spreadId: "a_new_chapter",
    reason: "Your question is about settling into a change already under way.",
    phrases: ["i've accepted", "i have accepted", "i accepted", "now that i", "i've just started", "i just started", "how do i adjust", "adjust to", "adapt to", "settle in", "settling in"],
  },
  {
    spreadId: "finding_love",
    reason: "Your question is about finding love.",
    words: new Set(["dating", "soulmate"]),
    phrases: ["find love", "finding love", "date again", "meet someone", "find someone", "find a partner"],
  },
  {
    spreadId: "your_relationship",
    reason: "Your question is about a relationship that matters to you.",
    words: new Set([
      "partner", "boyfriend", "girlfriend", "husband", "wife", "fiance", "fiancee", "ex",
      "relationship", "marriage", "sister", "brother", "mother", "father", "mum", "mom", "dad",
      "parents", "son", "daughter", "friend", "friendship", "family",
    ]),
  },
  {
    spreadId: "career_direction",
    reason: "Your question is about where your work goes next.",
    words: new Set(["career", "profession"]),
    phrases: ["next job", "new job", "change jobs", "switch jobs", "what work", "kind of work", "quit my job", "leave my job"],
  },
  {
    spreadId: "growing_at_work",
    reason: "Your question is about growing in the work you have.",
    words: new Set(["promotion", "colleague", "colleagues", "coworker", "coworkers", "boss", "manager"]),
    phrases: ["my role", "my job", "at work", "my team"],
  },
  {
    spreadId: "financial_situation",
    reason: "Your question is about your money.",
    words: new Set(["money", "finances", "financial", "debt", "debts", "savings", "salary", "income", "invest", "investment", "loan", "mortgage", "budget", "afford"]),
  },
  { spreadId: "mind_body_spirit", reason: "You asked for a whole-person check-in.", phrases: ["mind, body", "mind body and spirit", "mind body spirit"] },
  {
    spreadId: "past_present_future",
    reason: "Your question asks how you got here and where it is heading.",
    phrases: ["how did i get here", "where is this heading", "where this is heading", "where is it heading", "past present future", "past, present"],
  },
  { spreadId: "one_card", reason: "You asked for a single quick card.", phrases: ["one card", "single card", "quick card"] },
];

const TWO_OPTIONS =
  /(?:should i|shall i|do i|whether to|whether i should|is it better to|would it be better to)\s+(.+?)\s+or\s+(.+)/d;
const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function twoOptions(question: string): string[] | null {
  const said = question.trim().replace(/’/g, "'").replace(/[?.! ]+$/, "");
  const text = said.toLowerCase().length === said.length ? said : said.toLowerCase();
  const match = TWO_OPTIONS.exec(text.toLowerCase());
  const ia = match?.indices?.[1];
  const ib = match?.indices?.[2];
  if (!ia || !ib) return null;
  // Take the spans from the original text so the seeker's own capitals survive.
  const a = text.slice(ia[0], ia[1]).trim();
  const b = text.slice(ib[0], ib[1]).trim();
  const bLower = b.toLowerCase();
  if (bLower === "not" || bLower.startsWith("not ") || bLower.startsWith("something else")) return null;
  if (a.includes(",") || b.includes(",") || bLower.includes(" or ")) return null;
  if (a.split(" ").length > 8 || b.split(" ").length > 8) return null;
  return [capitalised(a), capitalised(b)];
}

export function spreadSuggestionFor(question: string): SpreadSuggestion {
  const two = twoOptions(question);
  if (two) return { spreadId: "two_paths", reason: "Your question compares two options.", options: two };
  const lowered = plain(question);
  const words = wordsOf(lowered);
  const rule = SPREAD_RULES.find((r) => words.some((w) => r.words?.has(w)) || (r.phrases ?? []).some((p) => lowered.includes(p)));
  if (rule) return { spreadId: rule.spreadId, reason: rule.reason };
  return { spreadId: DEFAULT_SPREAD_ID, reason: "A clear way to explore what is happening and what you can do." };
}
