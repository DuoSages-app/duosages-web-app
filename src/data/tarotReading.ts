// DuoSages Web — the spread as a tarot reader reads it. Rule for rule with
// domain/TarotReading.kt; read that file for the full reasoning.
//
// None of this is interpretation. All of it is derivable from which cards fell:
//   - Arcana: 22 Major and 56 Minor. A spread heavy in Majors is conventionally a matter
//     larger than day-to-day choice; one with none is ordinary life, movable.
//   - Suits and elements (Golden Dawn): Wands fire, Cups water, Swords air, Pentacles earth.
//   - Elemental dignities between adjacent cards: the same element doubles down; fire with
//     air and water with earth strengthen; fire against water and air against earth weaken;
//     fire with earth and water with air are neutral.
//   - Rank: Ace through Ten is a progression; Page/Knight/Queen/King are the court.
// Card meanings are NOT here: they live in the deck's own text and the model's knowledge.

import type { DrawnCard } from "./tarot";

export type Element = "Fire" | "Water" | "Air" | "Earth";

export const ELEMENT_LABEL: Readonly<Record<Element, string>> = {
  Fire: "fire",
  Water: "water",
  Air: "air",
  Earth: "earth",
};

/** How two cards sit against each other, by element. */
export type Dignity = "Strengthen" | "Weaken" | "Neutral";

export const DIGNITY_LABEL: Readonly<Record<Dignity, string>> = {
  Strengthen: "strengthen each other",
  Weaken: "weaken each other",
  Neutral: "neither strengthen nor weaken each other",
};

export function dignityBetween(a: Element | null, b: Element | null): Dignity | null {
  if (a === null || b === null) return null; // a Major has no suit; it is not dignified
  if (a === b) return "Strengthen";
  const pair = (x: Element, y: Element): boolean => (a === x && b === y) || (a === y && b === x);
  if (pair("Fire", "Air")) return "Strengthen";
  if (pair("Water", "Earth")) return "Strengthen";
  if (pair("Fire", "Water")) return "Weaken";
  if (pair("Air", "Earth")) return "Weaken";
  return "Neutral";
}

/** One drawn card, with the structure the deck gives it. */
export interface CardStructure {
  readonly position: string;
  readonly name: string;
  readonly reversed: boolean;
  readonly isMajor: boolean;
  /** 0-21 for a Major; null for a Minor. */
  readonly majorNumber: number | null;
  readonly suit: string | null;
  readonly element: Element | null;
  /** 1-14 for a Minor (11-14 are the court); null for a Major. */
  readonly rank: number | null;
  readonly isCourt: boolean;
}

/** "Major Arcana 10", "Cups 4 (water)", "Swords court, rank 12 (air)". */
export function cardDescriptor(c: CardStructure): string {
  // Kotlin interpolates a null element label as "null"; kept identical.
  const label = c.element === null ? "null" : ELEMENT_LABEL[c.element];
  if (c.isMajor) return `Major Arcana${c.majorNumber !== null ? ` ${c.majorNumber}` : ""}`;
  if (c.isCourt) return `${c.suit} court, rank ${c.rank} (${label})`;
  return `${c.suit} ${c.rank} (${label})`;
}

/** A pair of neighbouring cards and how they sit together. */
export interface DignityPair {
  readonly first: string;
  readonly second: string;
  readonly dignity: Dignity;
  /** Null when either card is a Major, which stands outside the elemental scheme. */
  readonly elements: readonly [Element, Element] | null;
}

/** The whole spread, as structure. */
export interface SpreadStructure {
  readonly cards: readonly CardStructure[];
  readonly majorCount: number;
  readonly courtCount: number;
  readonly reversedCount: number;
  /** Suit name to how many of them fell, largest first. Empty when all cards are Majors. */
  readonly suitCounts: ReadonlyArray<readonly [string, number]>;
  /** Adjacent pairs, in spread order. */
  readonly dignities: readonly DignityPair[];
}

const SUIT_ELEMENTS: ReadonlyMap<string, Element> = new Map<string, Element>([
  ["Wands", "Fire"],
  ["Cups", "Water"],
  ["Swords", "Air"],
  ["Pentacles", "Earth"],
]);

/** Kotlin `String.toIntOrNull()`: an optional sign and decimal digits only. */
function toIntOrNull(s: string): number | null {
  return /^[+-]?\d+$/.test(s) ? Number.parseInt(s, 10) : null;
}

/**
 * Reads the structure off a card's code (`DrawnCard.structure()`).
 *
 * Majors carry Roman numerals ("0", "I".."XXI"); Minors carry "SUIT-NN". That split is the
 * codes' own contract (see tarot.ts), which is why nothing here guesses from a name.
 */
export function cardStructure(card: DrawnCard): CardStructure {
  const parts = card.code.split("-");
  const rankPart = parts.length === 2 ? toIntOrNull(parts[1] ?? "") : null;
  if (parts.length === 2 && rankPart !== null) {
    const lower = (parts[0] ?? "").toLowerCase();
    const suit = lower.charAt(0).toUpperCase() + lower.slice(1);
    return {
      position: card.position,
      name: card.name,
      reversed: card.reversed,
      isMajor: false,
      majorNumber: null,
      suit,
      element: SUIT_ELEMENTS.get(suit) ?? null,
      rank: rankPart,
      isCourt: rankPart >= 11,
    };
  }
  return {
    position: card.position,
    name: card.name,
    reversed: card.reversed,
    isMajor: true,
    majorNumber: romanToInt(card.code),
    suit: null,
    element: null,
    rank: null,
    isCourt: false,
  };
}

function romanToInt(code: string): number | null {
  if (code === "0") return 0;
  const values: Readonly<Record<string, number>> = { I: 1, V: 5, X: 10 };
  let total = 0;
  let previous = 0;
  for (const ch of [...code].reverse()) {
    const value = values[ch];
    if (value === undefined) return null;
    total += value < previous ? -value : value;
    previous = Math.max(previous, value);
  }
  return total >= 0 && total <= 21 ? total : null;
}

/** `List<DrawnCard>.spreadStructure()`. */
export function spreadStructure(cards: readonly DrawnCard[]): SpreadStructure {
  const structures = cards.map(cardStructure);

  // Insertion-ordered counts, then a stable sort largest first, as groupingBy/sortedBy.
  const counts = new Map<string, number>();
  for (const s of structures) if (s.suit !== null) counts.set(s.suit, (counts.get(s.suit) ?? 0) + 1);
  const suitCounts = [...counts.entries()].sort((x, y) => y[1] - x[1]);

  const dignities: DignityPair[] = [];
  for (let i = 0; i + 1 < structures.length; i++) {
    const a = structures[i];
    const b = structures[i + 1];
    if (!a || !b) continue;
    const dignity = dignityBetween(a.element, b.element);
    if (dignity === null || a.element === null || b.element === null) continue;
    dignities.push({ first: a.name, second: b.name, dignity, elements: [a.element, b.element] });
  }

  return {
    cards: structures,
    majorCount: structures.filter((s) => s.isMajor).length,
    courtCount: structures.filter((s) => s.isCourt).length,
    reversedCount: structures.filter((s) => s.reversed).length,
    suitCounts,
    dignities,
  };
}

/** `SpreadStructure.notes()`: the spread's shape in words, for the prompt. */
export function spreadNotes(s: SpreadStructure): string[] {
  const out: string[] = [];
  const total = s.cards.length;
  if (s.majorCount === 0) {
    if (total > 1) out.push("No Major Arcana: this reads as ordinary life, and as movable.");
  } else if (s.majorCount === total) {
    out.push("Every card is a Major Arcana, traditionally a matter larger than day-to-day choice.");
  } else {
    out.push(`${s.majorCount} of ${total} cards are Major Arcana.`);
  }
  const top = s.suitCounts[0];
  if (top) {
    const [suit, count] = top;
    if (count > 1) {
      const element = SUIT_ELEMENTS.get(suit);
      // Kotlin interpolates a missing label as "null"; kept identical.
      const label = element === undefined ? "null" : ELEMENT_LABEL[element];
      out.push(`${suit} dominates the spread (${count} of ${total}). The weight is in ${label}.`);
    }
  }
  if (s.courtCount > 0) {
    out.push(`${s.courtCount} court card${s.courtCount === 1 ? "" : "s"}: people, or stances being taken.`);
  }
  if (s.reversedCount > 0) {
    out.push(`${s.reversedCount} of ${total} fell reversed.`);
  }
  for (const pair of s.dignities) {
    if (pair.elements) {
      const [a, b] = pair.elements;
      out.push(
        `${pair.first} and ${pair.second} are neighbours: ${ELEMENT_LABEL[a]} and ${ELEMENT_LABEL[b]}, ` +
          `so they ${DIGNITY_LABEL[pair.dignity]}.`,
      );
    }
  }
  return out;
}
