// DuoSages Web — the Tarot section card by card (network/TarotCards.kt), and the card
// structure helpers the oracle request is built from (domain/TarotReading.kt, re-exported).
//
// The oracle returns "tarotCards": each card's paragraph keyed by its draw number (from 1),
// alongside "tarot", the whole section as prose (the cards' paragraphs, then the closing
// one). The screen lays the section out from the cards, so a reading in any language keeps
// its card headings; without them it falls back to finding each card by its name. The
// server's rules are in supabase/functions/oracle/tarot-cards.ts; direct mode applies the
// same ones here.

export {
  cardDescriptor,
  cardStructure,
  dignityBetween,
  spreadNotes,
  spreadStructure,
  type CardStructure,
  type Dignity,
  type DignityPair,
  type Element,
  type SpreadStructure,
} from "./tarotReading";

/** One card's paragraph of the Tarot section, by draw number (from 1). Kotlin defaults 0 / "". */
export interface TarotCardText {
  number: number;
  text: string;
}

/** The two fields of a ReadingSynthesis that resplitTarot reads. */
export interface TarotSection {
  readonly tarot: string;
  readonly tarotCards: readonly TarotCardText[];
}

const PARAGRAPH_BREAK = /\r?\n\s*\r?\n/;

export function tarotParagraphs(s: string): string[] {
  return s
    .split(PARAGRAPH_BREAK)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

const INT_MIN = -2147483648;
const INT_MAX = 2147483647;

/** kotlinx `JsonPrimitive.intOrNull`, as near as parsed JSON allows. */
function intOrNull(v: unknown): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v >= INT_MIN && v <= INT_MAX ? v : null;
  if (typeof v === "string" && /^[+-]?\d+$/.test(v)) {
    const n = Number.parseInt(v, 10);
    return n >= INT_MIN && n <= INT_MAX ? n : null;
  }
  return null;
}

/** kotlinx `JsonPrimitive.contentOrNull.orEmpty()`. */
function contentOf(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

function cardEntry(el: unknown): [number | null, string] {
  if (el === null || typeof el !== "object" || Array.isArray(el)) return [null, ""];
  const o = el as Record<string, unknown>;
  return [intOrNull(o["number"]), tarotParagraphs(contentOf(o["text"])).join(" ")];
}

/** The server's "tarotCards", or empty when absent or malformed. */
export function parseTarotCards(raw: unknown): TarotCardText[] {
  if (!Array.isArray(raw)) return [];
  const out: TarotCardText[] = [];
  for (const el of raw) {
    const [n, text] = cardEntry(el);
    if (n === null || n < 1 || text.length === 0) continue;
    out.push({ number: n, text });
  }
  return out;
}

/**
 * Direct mode: the model's "tarotCards" folded into "tarot", and the cards that came of it.
 * The same rules as the server's fold: a complete set, numbered 1..cardCount once each,
 * with "tarot" holding less than a paragraph per card. Otherwise "tarot" stays as written.
 */
export function foldTarotCards(tarot: string, raw: unknown, cardCount: number): [string, TarotCardText[]] {
  const entries = Array.isArray(raw) ? raw.map(cardEntry) : [];
  const byNumber = new Map<number, string>();
  for (const [n, text] of entries) {
    if (n === null || n < 1 || n > cardCount || text.length === 0 || byNumber.has(n)) return [tarot, []];
    byNumber.set(n, text);
  }
  const close = tarotParagraphs(tarot);
  if (cardCount < 1 || byNumber.size !== cardCount || close.length >= cardCount) return [tarot, []];
  const cards: TarotCardText[] = [];
  for (let i = 1; i <= cardCount; i++) cards.push({ number: i, text: byNumber.get(i) ?? "" });
  return [[...cards.map((c) => c.text), ...close].join("\n\n"), cards];
}

/**
 * After a voice pass: the restyled "tarot" split by the original's cards, when it kept the
 * original's paragraphs one for one. Otherwise none, and the screen finds cards by name.
 */
export function resplitTarot(voiced: string, frozen: TarotSection): TarotCardText[] {
  if (frozen.tarotCards.length === 0) return [];
  const ps = tarotParagraphs(voiced);
  if (ps.length !== tarotParagraphs(frozen.tarot).length || ps.length < frozen.tarotCards.length) return [];
  return frozen.tarotCards.map((c, i) => ({ ...c, text: ps[i] ?? "" }));
}
