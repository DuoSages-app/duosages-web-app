// DuoSages Web — text helpers shared with the phones (Paragraphs.kt, Repeats.kt and the
// title rules in Thread.kt). Same rules, so a thread titled on the web reads the same on
// a phone.

import type { SavedReading } from "./models";

// ── Paragraphs ───────────────────────────────────────────────────────────────

export const SENTENCES_PER_PARAGRAPH = 4;

const isUpper = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();
const isDigit = (c: string) => c >= "0" && c <= "9";
const isSpace = (c: string) => /\s/.test(c);
const isLetter = (c: string) => /\p{L}/u.test(c);

function splitSentences(text: string): string[] {
  const out: string[] = [];
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    current += c;
    if (c !== "." && c !== "!" && c !== "?") continue;
    const next = text[i + 1];
    if (next === undefined || !isSpace(next)) continue;
    const after = [...text.slice(i + 1)].find((ch) => !isSpace(ch));
    if (after === undefined) continue;
    if (!isUpper(after) && !isDigit(after) && after !== '"' && after !== "“") continue;
    const body = current.slice(0, -1);
    const token = body.slice(body.search(/\S+$/) === -1 ? body.length : body.search(/\S+$/));
    if (token.length <= 2 && [...token].every(isLetter)) continue;
    out.push(current.trim());
    current = "";
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/** Breaks a wall of model text into paragraphs of four sentences; respects existing breaks. */
export function withParagraphBreaks(text: string, perParagraph = SENTENCES_PER_PARAGRAPH): string {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes("\n")) return trimmed;
  const sentences = splitSentences(trimmed);
  if (sentences.length <= perParagraph) return trimmed;
  const chunks: string[] = [];
  for (let i = 0; i < sentences.length; i += perParagraph) chunks.push(sentences.slice(i, i + perParagraph).join(" "));
  return chunks.join("\n\n");
}

export const paragraphsOf = (text: string) =>
  text
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

export function firstSentence(text: string): string {
  const t = text.trim();
  for (let i = 24; i < t.length - 2; i++) {
    const c = t[i];
    if ((c === "." || c === "?" || c === "!") && t[i + 1] === " " && isUpper(t[i + 2]!)) return t.slice(0, i + 1);
  }
  return t;
}

// ── Thread titles ────────────────────────────────────────────────────────────

export const OPEN_READING_TITLE = "Open reading";
const MAX_TITLE = 80;
const OPENERS = [
  "should i ", "will i ", "what if i ", "what if ", "how do i ", "how can i ",
  "why do i ", "why am i ", "am i ", "do i ", "can i ", "is it ",
];

function firstSentenceOf(text: string): string {
  for (let i = 12; i < text.length - 1; i++) {
    const c = text[i];
    if ((c === "." || c === "?" || c === "!" || c === "…") && text[i + 1] === " ") return text.slice(0, i + 1);
  }
  return text;
}

export function titleFromQuestion(question: string): string {
  const cleaned = firstSentenceOf(question.trim()).replace(/[?.!…]+$/u, "").trim();
  if (!cleaned) return OPEN_READING_TITLE;
  const lowered = cleaned.toLowerCase();
  const opener = OPENERS.find((o) => lowered.startsWith(o));
  const strippedRaw = opener ? cleaned.slice(opener.length).trim() : "";
  const stripped = strippedRaw || cleaned;
  const capitalised = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  if (capitalised.length <= MAX_TITLE) return capitalised;
  const cut = capitalised.slice(0, MAX_TITLE - 1);
  const space = cut.lastIndexOf(" ");
  const atWord = (space >= 0 ? cut.slice(0, space) : cut).replace(/[,;: ]+$/, "");
  return `${atWord}…`;
}

// ── Repeats ──────────────────────────────────────────────────────────────────

export interface CardStreak {
  card: string;
  times: number;
  of: number;
}
const STREAK_WINDOW = 8;
const STREAK_MIN = 3;
const RECAST_WINDOW_MILLIS = 60 * 60 * 1000;

export function cardStreaks(drawn: { code: string; name: string }[], earlier: SavedReading[]): CardStreak[] {
  const window = earlier.filter((r) => !r.deleted).slice(0, STREAK_WINDOW - 1);
  const of = window.length + 1;
  const seen = new Set<string>();
  const out: CardStreak[] = [];
  for (const card of drawn) {
    if (seen.has(card.code)) continue;
    seen.add(card.code);
    const times = 1 + window.filter((r) => r.cardCodes.includes(card.code)).length;
    if (times >= STREAK_MIN) out.push({ card: card.name, times, of });
  }
  return out;
}

export const sameQuestionKey = (q: string) =>
  q
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

export function recentRecasts(question: string, journal: SavedReading[], now = Date.now()): number {
  const key = sameQuestionKey(question);
  if (!key) return 0;
  return journal.filter(
    (r) => !r.deleted && now - r.createdAt >= 0 && now - r.createdAt <= RECAST_WINDOW_MILLIS && sameQuestionKey(r.question) === key,
  ).length;
}
