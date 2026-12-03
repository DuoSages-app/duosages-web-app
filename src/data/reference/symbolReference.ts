// DuoSages Web — the Symbol Reference: what a card or a hexagram means in the tradition.
// Types and lookups for data/reference/SymbolReference.kt.
//
// Two layers, keyed differently. The Symbolic Reference is here: the canonical meaning of
// each of the 78 cards and 64 hexagrams, the same whichever deck is in hand. The Artistic
// Reference, what a particular deck's picture is doing, is per deck and per card and lives
// with the deck in its deck.json. The two are shown in visibly separate panels, because
// they describe different pictures and will sometimes disagree. Nothing about a reading
// (the question, the voice, the synthesis) ever rewrites this text.
//
// The data modules (tarotText, ichingText, tarotFocusText, ichingFocusText) import only
// types from here, and the lookups below load them with dynamic import(), so each is its
// own chunk and is fetched the first time it is needed.

/**
 * One card, both ways up. Both orientations are always shown, whichever way the card fell:
 * the reference is the card, not this reading's use of it.
 */
export interface CardReference {
  /** The app's own card code: `0`, `XVIII`, `PENTACLES-12`. */
  readonly code: string;
  readonly symbolism: string;
  readonly upright: string;
  readonly reversed: string;
}

/**
 * One hexagram: its core definition and its six line notes. There is no reversed meaning;
 * a transformed hexagram is a different hexagram with its own definition.
 */
export interface HexagramReference {
  readonly number: number;
  readonly name: string;
  readonly chinese: string;
  readonly pinyin: string;
  readonly upperTrigram: string;
  readonly lowerTrigram: string;
  /** Bottom to top, 1 = yang. Shape only: says nothing about what is changing. */
  readonly linePattern: string;
  readonly symbolism: string;
  readonly meaning: string;
  /** Line 1 (bottom) to line 6 (top). Never a seventh. */
  readonly lines: readonly string[];
  /** Hexagrams 1 and 2 only: the statement for all six lines changing. Not a line 7. */
  readonly allLinesChanging: string | null;
}

/**
 * The label the tarot reference always carries. Every deck the app ships is its own
 * artwork, so the reference must say which pictures it describes, and never imply a custom
 * card contains an object only the classic 1909 card has.
 */
export const TAROT_REFERENCE_LABEL = "Traditional symbolism";

// ── The focus page ───────────────────────────────────────────────────────────
//
// The richer reference the focus page shows: a heart paragraph, the meaning in paragraphs,
// eight life-area perspectives and a Jungian reading.

/** The Kotlin enum names, in the order every entry shows them. */
export type PerspectiveArea = "LOVE" | "FAMILY" | "FRIENDSHIP" | "WORK" | "MONEY" | "LEARNING" | "INNER" | "SPIRITUAL";

/**
 * The eight areas a perspective applies a card or hexagram to. `key` is the stable key
 * from the Tarot brief; `label` is what the selector shows. "Choose a perspective" is a
 * selection state, not a ninth area.
 */
export const PERSPECTIVE_AREAS: ReadonlyArray<{ readonly area: PerspectiveArea; readonly key: string; readonly label: string }> = [
  { area: "LOVE", key: "love_intimacy", label: "Love & intimacy" },
  { area: "FAMILY", key: "family_belonging", label: "Family & belonging" },
  { area: "FRIENDSHIP", key: "friendship_community", label: "Friendship & community" },
  { area: "WORK", key: "work_direction", label: "Work & direction" },
  { area: "MONEY", key: "money_resources", label: "Money & resources" },
  { area: "LEARNING", key: "learning_creativity", label: "Learning & creativity" },
  { area: "INNER", key: "inner_life", label: "Inner life" },
  { area: "SPIRITUAL", key: "spiritual_life", label: "Spiritual life" },
];

export function perspectiveAreaInfo(area: PerspectiveArea): { readonly key: string; readonly label: string } {
  return PERSPECTIVE_AREAS.find((a) => a.area === area) ?? { key: area, label: area };
}

/** A card applied to one area of life: the upright reading, and the reversed nuance. */
export interface CardPerspective {
  readonly area: PerspectiveArea;
  readonly upright: string;
  readonly reversed: string;
}

/** A card's focus-page reference. Paragraph lists keep the author's paragraph breaks. */
export interface CardFocus {
  readonly code: string;
  readonly keywords: readonly string[];
  /** "The heart of the card": two or three sentences, the card's central tension. */
  readonly heart: string;
  readonly upright: readonly string[];
  readonly reversed: readonly string[];
  /** All eight areas, in PerspectiveArea order. */
  readonly perspectives: readonly CardPerspective[];
  /** Traditional Tarot imagery, shared across decks. */
  readonly symbolism: readonly string[];
  /** "A Jungian perspective": a DuoSages application of a psychological lens. */
  readonly jungian: readonly string[];
}

/** A hexagram applied to one area of life. No upright or reversed: two paragraphs. */
export interface HexagramPerspective {
  readonly area: PerspectiveArea;
  readonly paragraphs: readonly string[];
}

/**
 * A hexagram's focus-page reference. Identity, line notes and the all-six statement stay
 * on HexagramReference; this adds what the focus page shows around them.
 */
export interface HexagramFocus {
  readonly number: number;
  readonly keywords: readonly string[];
  /** "The heart of the hexagram". */
  readonly heart: string;
  readonly meaning: readonly string[];
  readonly symbolism: readonly string[];
  /** "Change & timing": why the six positions differ, for this hexagram. */
  readonly timing: string;
  /** Only the areas with authored copy; a missing one is absent, never filled. */
  readonly perspectives: readonly HexagramPerspective[];
  /** Present for ten hexagrams; otherwise null and the row is left out. */
  readonly jungian: readonly string[] | null;
}

// ── Lookups (`object SymbolReference`), each loading its data chunk on first use ────────

/** The reference for a card by the app's card code, or undefined for one it does not cover. */
export async function cardReference(code: string): Promise<CardReference | undefined> {
  const m = await import("./tarotText");
  return m.tarotTextByCode(code);
}

export async function hexagramReference(n: number): Promise<HexagramReference | undefined> {
  const m = await import("./ichingText");
  return m.ichingTextByNumber(n);
}

/** The focus page's reference for a card, by the app's card code. */
export async function cardFocus(code: string): Promise<CardFocus | undefined> {
  const m = await import("./tarotFocusText");
  return m.tarotFocusByCode(code);
}

export async function hexagramFocus(n: number): Promise<HexagramFocus | undefined> {
  const m = await import("./ichingFocusText");
  return m.ichingFocusByNumber(n);
}
