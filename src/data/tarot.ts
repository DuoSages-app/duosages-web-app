// DuoSages Web — the tarot deck, value for value with data/Tarot.kt.
//
// Codes, names and meta are written into saved readings and sent to the oracle, and the
// phones read them back, so every string here must match the Kotlin exactly.

export const GLYPHS = [
  "FOOL", "MAGICIAN", "PRIESTESS", "EMPRESS", "EMPEROR", "HIEROPHANT",
  "LOVERS", "CHARIOT", "STRENGTH", "HERMIT", "WHEEL", "JUSTICE",
  "HANGED", "DEATH", "TEMPERANCE", "DEVIL", "TOWER", "STAR",
  "MOON", "SUN", "JUDGEMENT", "WORLD",
  "CUPS", "SWORDS", "WANDS", "PENTACLES",
] as const;

/** The Kotlin `Glyph` enum, by name: the value kotlinx writes into JSON. */
export type Glyph = (typeof GLYPHS)[number];

/** Case-insensitive; anything unknown is WORLD, as in the Kotlin. */
export function glyphFromString(s: string): Glyph {
  const upper = s.toUpperCase();
  return GLYPHS.find((g) => g === upper) ?? "WORLD";
}

export interface TarotCardData {
  readonly code: string;
  readonly name: string;
  readonly glyph: Glyph;
  readonly meta: string;
}

/**
 * A card as it was actually drawn: the deck entry plus its orientation and the spread
 * position it landed in. Flat (rather than wrapping TarotCardData) so the persisted JSON
 * matches the shape the Flutter build wrote. Kotlin defaults: reversed false, position "".
 */
export interface DrawnCard {
  code: string;
  name: string;
  glyph: Glyph;
  meta: string;
  reversed: boolean;
  position: string;
}

/** `DrawnCard.from(c, reversed, position)`. */
export function drawnCardFrom(card: TarotCardData, reversed: boolean, position: string): DrawnCard {
  return {
    code: card.code,
    name: card.name,
    glyph: card.glyph,
    meta: card.meta,
    reversed,
    position,
  };
}

/** `DrawnCard.card`: the deck entry without the draw. */
export function cardOf(drawn: DrawnCard): TarotCardData {
  return { code: drawn.code, name: drawn.name, glyph: drawn.glyph, meta: drawn.meta };
}

const card = (code: string, name: string, glyph: Glyph, meta: string): TarotCardData => ({ code, name, glyph, meta });

/** The 22 Major Arcana (the Kotlin `TAROT_DECK`). */
export const TAROT_DECK: readonly TarotCardData[] = [
  card("0", "The Fool", "FOOL", "BEGINNINGS · LEAP"),
  card("I", "The Magician", "MAGICIAN", "WILL · CRAFT"),
  card("II", "The High Priestess", "PRIESTESS", "INTUITION · VEIL"),
  card("III", "The Empress", "EMPRESS", "ABUNDANCE · CARE"),
  card("IV", "The Emperor", "EMPEROR", "STRUCTURE · ORDER"),
  card("V", "The Hierophant", "HIEROPHANT", "TRADITION · TEACHING"),
  card("VI", "The Lovers", "LOVERS", "CHOICE · UNION"),
  card("VII", "The Chariot", "CHARIOT", "WILL · DIRECTION"),
  card("VIII", "Strength", "STRENGTH", "COURAGE · INNER POWER"),
  card("IX", "The Hermit", "HERMIT", "SOLITUDE · INQUIRY"),
  card("X", "Wheel of Fortune", "WHEEL", "CYCLES · FATE"),
  card("XI", "Justice", "JUSTICE", "BALANCE · CAUSE"),
  card("XII", "The Hanged Man", "HANGED", "PAUSE · INVERSION"),
  card("XIII", "Death", "DEATH", "ENDING · TRANSITION"),
  card("XIV", "Temperance", "TEMPERANCE", "ALCHEMY · PATIENCE"),
  card("XV", "The Devil", "DEVIL", "ATTACHMENT · SHADOW"),
  card("XVI", "The Tower", "TOWER", "RUPTURE · REVEAL"),
  card("XVII", "The Star", "STAR", "HOPE · CLARITY"),
  card("XVIII", "The Moon", "MOON", "DREAM · UNCERTAINTY"),
  card("XIX", "The Sun", "SUN", "JOY · VITALITY"),
  card("XX", "Judgement", "JUDGEMENT", "CALLING · RECKONING"),
  card("XXI", "The World", "WORLD", "WHOLENESS · ARRIVAL"),
];

// ── Minor arcana ─────────────────────────────────────────────────────────────
//
// Generated rather than hand-listed: 4 suits × 14 ranks with standard keyword pairs.
// Codes are "CUPS-01".."PENTACLES-14". Majors keep their Roman numerals, so the two
// ranges can never collide in persisted journal entries.

const RANK_NAMES = [
  "Ace", "Two", "Three", "Four", "Five", "Six", "Seven",
  "Eight", "Nine", "Ten", "Page", "Knight", "Queen", "King",
] as const;

const RANK_KEYWORDS = [
  "SEED", "BALANCE", "GROWTH", "STABILITY", "CONFLICT", "HARMONY", "ASSESSMENT",
  "MOVEMENT", "FRUITION", "COMPLETION", "STUDY", "PURSUIT", "NURTURE", "MASTERY",
] as const;

interface SuitSpec {
  readonly name: string;
  readonly glyph: Glyph;
  readonly keyword: string;
}

const SUITS: readonly SuitSpec[] = [
  { name: "Cups", glyph: "CUPS", keyword: "FEELING" },
  { name: "Swords", glyph: "SWORDS", keyword: "MIND" },
  { name: "Wands", glyph: "WANDS", keyword: "WILL" },
  { name: "Pentacles", glyph: "PENTACLES", keyword: "MATTER" },
];

export const MINOR_ARCANA: readonly TarotCardData[] = SUITS.flatMap((suit) =>
  RANK_NAMES.map((rank, i) =>
    card(
      `${suit.name.toUpperCase()}-${String(i + 1).padStart(2, "0")}`,
      `${rank} of ${suit.name}`,
      suit.glyph,
      `${RANK_KEYWORDS[i]} · ${suit.keyword}`,
    ),
  ),
);

/** The complete 78-card deck. A theme may carry images for only a subset. */
export const FULL_TAROT_DECK: readonly TarotCardData[] = [...TAROT_DECK, ...MINOR_ARCANA];

// ── Image stems ──────────────────────────────────────────────────────────────
//
// The file stem is the deck-asset naming contract, shared by the local bundle and the
// CDN: "<Suit> <NN> <Card Name>" with spaces replaced by underscores. Majors are listed
// explicitly because the printed titles differ slightly from the data names
// ("Wheel of Fortune" data vs "The Wheel of Fortune" on the plate).

const MAJOR_STEMS = [
  "Major_00_The_Fool", "Major_01_The_Magician", "Major_02_The_High_Priestess",
  "Major_03_The_Empress", "Major_04_The_Emperor", "Major_05_The_Hierophant",
  "Major_06_The_Lovers", "Major_07_The_Chariot", "Major_08_Strength",
  "Major_09_The_Hermit", "Major_10_The_Wheel_of_Fortune", "Major_11_Justice",
  "Major_12_The_Hanged_Man", "Major_13_Death", "Major_14_Temperance",
  "Major_15_The_Devil", "Major_16_The_Tower", "Major_17_The_Star",
  "Major_18_The_Moon", "Major_19_The_Sun", "Major_20_Judgement", "Major_21_The_World",
] as const;

/** Card code → image file stem, for every card in the full deck. */
export const CARD_STEM_BY_CODE: ReadonlyMap<string, string> = new Map<string, string>([
  ...TAROT_DECK.map((c, i): [string, string] => [c.code, MAJOR_STEMS[i] ?? ""]),
  ...MINOR_ARCANA.map((c): [string, string] => {
    const [suit = "", num = ""] = c.code.split("-");
    const lower = suit.toLowerCase();
    const suitName = lower.charAt(0).toUpperCase() + lower.slice(1);
    return [c.code, `${suitName}_${num}_${c.name.replaceAll(" ", "_")}`];
  }),
]);

/** Lookup by code: used to rehydrate journal entries that store only codes. */
export const TAROT_BY_CODE: ReadonlyMap<string, TarotCardData> = new Map(
  FULL_TAROT_DECK.map((c) => [c.code, c] as const),
);

/** The card with this code, or undefined for one no build has heard of. */
export function tarotByCode(code: string): TarotCardData | undefined {
  return TAROT_BY_CODE.get(code);
}
