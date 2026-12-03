// DuoSages Web — tarot spreads, and the record a reading keeps of the one it was cast in.
// Value for value with data/Spreads.kt.
//
// The twelve offered spreads are the Tarot Spreads Canonical Reference v1, copied exactly:
// names, menu descriptions, position labels, scopes and coordinates. Edit them only
// against that document (and the Kotlin), and give a spread a new version when a change
// would alter how an old reading is interpreted.

import { SPREAD_SETTING_SUGGEST } from "../domain/models";

export { SPREAD_SETTING_SUGGEST };

/** Where a spread is browsed. A location in the menu, never a change in meaning. */
export type SpreadCategory = "General" | "Love" | "Work" | "Money" | "Choices" | "LifeChanges" | "PersonalGrowth";

/** Menu order and labels, as the Kotlin enum declares them. */
export const SPREAD_CATEGORIES: ReadonlyArray<{ readonly id: SpreadCategory; readonly label: string }> = [
  { id: "General", label: "General" },
  { id: "Love", label: "Love & Relationships" },
  { id: "Work", label: "Work & Career" },
  { id: "Money", label: "Money" },
  { id: "Choices", label: "Choices" },
  { id: "LifeChanges", label: "Life Changes" },
  { id: "PersonalGrowth", label: "Personal Growth" },
];

export function spreadCategoryLabel(c: SpreadCategory): string {
  return SPREAD_CATEGORIES.find((x) => x.id === c)?.label ?? c;
}

/**
 * One place in a spread. `number` is the draw order and the position's permanent
 * identity; `row` and `column` are display placement only, 1-based.
 */
export interface SpreadSlot {
  readonly number: number;
  readonly key: string;
  readonly label: string;
  /** What the card in this place is read for. Given to the interpreter, never shown as a label. */
  readonly scope: string;
  readonly row: number;
  readonly column: number;
}

export interface Spread {
  readonly id: string;
  readonly name: string;
  readonly slots: readonly SpreadSlot[];
  /** The one-line menu description. */
  readonly blurb: string;
  readonly category: SpreadCategory;
  readonly version: number;
  /** Whether the question can have this spread suggested for it. */
  readonly autoEligible: boolean;
  /** Listed under "More depth" within its category rather than with the rest. */
  readonly moreDepth: boolean;
  /** What a reading in this spread must not claim. Given to the interpreter. */
  readonly boundary: string;
}

/** The position labels in draw order. */
export function spreadPositions(s: Spread): string[] {
  return s.slots.map((x) => x.label);
}

export function spreadRows(s: Spread): number {
  return Math.max(...s.slots.map((x) => x.row));
}

export function spreadColumns(s: Spread): number {
  return Math.max(...s.slots.map((x) => x.column));
}

type SpreadInit = Pick<Spread, "id" | "name" | "slots" | "blurb"> & Partial<Omit<Spread, "id" | "name" | "slots" | "blurb">>;

/** The Kotlin constructor's defaults. */
function spread(init: SpreadInit): Spread {
  return {
    category: "General",
    version: 1,
    autoEligible: true,
    moreDepth: false,
    boundary: "",
    ...init,
  };
}

function keyOf(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** A plain row of positions, left to right: most spreads, and every retired one. */
function row(...positions: ReadonlyArray<readonly [label: string, scope: string]>): SpreadSlot[] {
  return positions.map(([label, scope], i) => ({ number: i + 1, key: keyOf(label), label, scope, row: 1, column: i + 1 }));
}

function slot(number: number, key: string, label: string, scope: string, row: number, column: number): SpreadSlot {
  return { number, key, label, scope, row, column };
}

/** Cast with when nothing more specific fits, and what an unknown id stands in for. */
export const DEFAULT_SPREAD_ID = "situation_action_outcome";

/** The spreads a seeker can choose, in menu order. Only these are ever offered. */
export const SPREADS: readonly Spread[] = [
  // ── General ──────────────────────────────────────────────────────────────
  spread({
    id: "one_card",
    name: "One Card",
    blurb: "One idea to sit with.",
    slots: row(["Focus", "A theme worth considering in light of the question."]),
    boundary: "Do not turn one card into a definite yes/no verdict or a detailed forecast.",
  }),
  spread({
    id: "past_present_future",
    name: "Past, Present, Future",
    blurb: "See what shaped this moment and where the current path may lead.",
    slots: row(
      ["Past", "A past influence the card suggests, offered as a theme, not as their history."],
      ["Present", "The pattern the card shows now in the situation they described."],
      ["Future", "A possible direction if the pattern continues."],
    ),
    boundary:
      "\"Future\" is the conventional name of the layout. Describe the third card " +
      "conditionally, with a time horizon only when the seeker supplies one.",
  }),
  spread({
    id: "situation_action_outcome",
    name: "Situation, Action, Outcome",
    blurb: "Explore what is happening and what an action might change.",
    slots: row(
      ["Situation", "What the card points to in the situation they described."],
      ["Action", "An action or stance to consider."],
      ["Outcome", "What might change if the seeker takes that approach."],
    ),
    boundary:
      "The third card depends on the second. Do not read the outcome as fate or " +
      "predict the result of an action the seeker has not chosen.",
  }),
  // ── Love & Relationships ─────────────────────────────────────────────────
  spread({
    id: "your_relationship",
    name: "Your Relationship",
    blurb: "Look at the dynamic in a connection that matters to you.",
    category: "Love",
    // The connection is drawn third and shown in the centre.
    slots: [
      slot(1, "your_part", "Your part", "What this card brings to the seeker's side of the connection, read as the card's theme, never as a description of them.", 1, 1),
      slot(
        2,
        "their_part",
        "Their part",
        "What this card brings to the other person's side as the seeker sees it, read as the card's theme, never as that person's feelings or intentions.",
        1,
        3,
      ),
      slot(3, "the_connection", "The connection", "The pattern the cards show between them.", 1, 2),
    ],
    boundary:
      "No claim about the other person's unspoken feelings, motives, consent, or " +
      "future action. Invite the seeker to verify an assumption through conversation.",
  }),
  spread({
    id: "finding_love",
    name: "Finding Love",
    blurb: "Explore what you seek and how to welcome a new connection.",
    category: "Love",
    slots: row(
      ["What you seek", "Qualities or needs that matter."],
      ["What you bring", "Qualities the card suggests the seeker could bring to a connection, offered to check, not stated as fact."],
      ["Where to open up", "An approach the seeker could try."],
    ),
    boundary: "Do not promise a partner, date, or time of meeting.",
  }),
  // ── Work & Career ────────────────────────────────────────────────────────
  spread({
    id: "career_direction",
    name: "Career Direction",
    blurb: "Consider the work you want and a step toward it.",
    category: "Work",
    slots: row(
      ["What you want", "The work or qualities the seeker seeks."],
      ["What you bring", "Relevant strengths, experience, or resources to examine."],
      ["A next step", "One grounded way to explore the direction."],
    ),
    boundary: "Do not infer hiring prospects, salary, or professional suitability from " + "cards alone.",
  }),
  spread({
    id: "growing_at_work",
    name: "Growing at Work",
    blurb: "Explore growth within your current role.",
    category: "Work",
    slots: row(
      ["A current strength", "Something the seeker can draw on."],
      ["An area to develop", "A skill, habit, or relationship worth attention."],
      ["An action at work", "A step the seeker can test in the present role."],
    ),
    boundary:
      "This is about growth within the current role, not a new career direction " +
      "or a choice between staying and leaving.",
  }),
  // ── Money ────────────────────────────────────────────────────────────────
  spread({
    id: "financial_situation",
    name: "Financial Situation",
    blurb: "Reflect on your money concerns, options, and next step.",
    category: "Money",
    slots: [
      slot(1, "current_concern", "Current concern", "What the card points to as pressing, offered to check.", 1, 1),
      slot(2, "opportunity", "An opportunity to examine", "A possible resource, question, or opening to verify.", 1, 2),
      slot(3, "risk", "A risk to examine", "An assumption, trade-off, or exposure to verify.", 2, 1),
      slot(4, "next_step", "A next step", "A practical check, conversation, or source of qualified advice.", 2, 2),
    ],
    boundary:
      "The cards cannot establish actual income, debt, affordability, investment " +
      "returns, or the existence of a specific opportunity or risk. Treat every card " +
      "as a reflective prompt, never as financial data or advice.",
  }),
  // ── Choices ──────────────────────────────────────────────────────────────
  spread({
    id: "two_paths",
    name: "Two Paths",
    blurb: "Compare what matters across two named options.",
    category: "Choices",
    slots: [
      slot(1, "criterion", "What matters most", "What the card suggests matters most in the decision, offered to check.", 1, 2),
      slot(2, "a_benefit", "Path A: potential benefit", "What Path A may offer.", 2, 1),
      slot(3, "a_cost", "Path A: potential cost", "What Path A may cost.", 3, 1),
      slot(4, "b_benefit", "Path B: potential benefit", "What Path B may offer.", 2, 3),
      slot(5, "b_cost", "Path B: potential cost", "What Path B may cost.", 3, 3),
    ],
    boundary:
      "Present each path symmetrically. Do not turn card 1 into a deciding vote or " +
      "announce that the cards chose a path.",
  }),
  // ── Life Changes ─────────────────────────────────────────────────────────
  spread({
    id: "a_new_chapter",
    name: "A New Chapter",
    blurb: "Find your footing as a change unfolds.",
    category: "LifeChanges",
    slots: row(
      ["What is changing", "The transition at hand."],
      ["What to carry forward", "A valued strength, relationship, or lesson."],
      ["A first step", "A useful action as the seeker adapts."],
    ),
    boundary:
      "This spread is about adapting to a change already happening or decided, not " +
      "about whether to make it.",
  }),
  // ── Personal Growth ──────────────────────────────────────────────────────
  spread({
    id: "mind_body_spirit",
    name: "Mind, Body, Spirit",
    blurb: "Check in with three parts of your experience.",
    category: "PersonalGrowth",
    slots: row(
      ["Mind", "What the card suggests about thoughts and attention, offered to check."],
      ["Body", "What the card suggests about energy and care, offered to check, never a statement about their body."],
      ["Spirit", "Meaning, values, or sense of connection, interpreted in the seeker's own terms."],
    ),
    boundary: "Do not diagnose physical or mental health, assume spiritual beliefs, or " + "prescribe treatment.",
  }),
  // ── General → More depth ─────────────────────────────────────────────────
  spread({
    id: "celtic_cross",
    name: "Celtic Cross",
    blurb: "Take a fuller look at a complex situation.",
    autoEligible: false,
    moreDepth: true,
    slots: [
      slot(1, "present", "Present", "The central situation.", 3, 2),
      // Card 2 lies across card 1. The crossing is drawn, and is not a reversal.
      slot(2, "challenge", "Challenge", "The immediate tension or crossing influence.", 3, 2),
      slot(3, "past", "Past", "A relevant influence that led here.", 3, 1),
      slot(4, "near_future", "Near future", "A possible near-term development.", 3, 3),
      slot(5, "conscious_aim", "Conscious aim", "What the card suggests they consciously want, offered to check.", 1, 2),
      slot(6, "underlying_influence", "Underlying influence", "A possible less obvious feeling or assumption to explore.", 5, 2),
      slot(7, "advice", "Advice", "An approach worth considering.", 5, 5),
      slot(8, "external_influences", "External influences", "People or circumstances beyond the seeker's full control.", 4, 5),
      slot(9, "hopes_or_fears", "Hopes or fears", "An expectation or concern the card suggests, offered to check.", 2, 5),
      slot(10, "current_direction", "Current direction", "Where the situation could head if its present course continues.", 1, 5),
    ],
    boundary:
      "Read related positions together where useful, especially 1 with 2 and 5 " +
      "with 6, while keeping each card's own position. The near-future and final cards " +
      "remain conditional. Card 2's crossing has nothing to do with whether it is reversed.",
  }),
];

/**
 * Spreads no longer offered, kept so that anything cast under them still resolves. A
 * spread leaves the menu by moving here, never by being deleted, and is never relabelled
 * as its nearest canonical spread: a reading keeps the spread it was actually cast in.
 */
export const RETIRED_SPREADS: readonly Spread[] = [
  spread({ id: "ppf", name: "Three Card", slots: row(["PAST", ""], ["PRESENT", ""], ["FUTURE", ""]), blurb: "Past, present, future: the classic arc." }),
  spread({ id: "single", name: "Single Draw", slots: row(["THE MATTER", ""]), blurb: "One card. One question. No hedging." }),
  spread({
    id: "situation",
    name: "Situation / Action / Outcome",
    slots: row(["SITUATION", ""], ["ACTION", ""], ["OUTCOME", ""]),
    blurb: "Where you are, what to do, where it leads.",
  }),
  spread({ id: "relationship", name: "Relationship", slots: row(["YOU", ""], ["THE OTHER", ""], ["THE BOND", ""]), blurb: "Two people and the field between them." }),
  spread({ id: "decision", name: "Decision", slots: row(["PATH A", ""], ["PATH B", ""], ["WHAT YOU CARRY", ""]), blurb: "Two roads and what travels with you." }),
  spread({
    id: "shadow",
    name: "Shadow Work",
    slots: row(["THE MASK", ""], ["THE SHADOW", ""], ["THE INTEGRATION", ""]),
    blurb: "What you show, hide, and might reclaim.",
  }),
];

/** The spread with this id, offered or retired, or null when no build has heard of it. */
export function spreadOrNull(id: string | null | undefined): Spread | null {
  return SPREADS.find((s) => s.id === id) ?? RETIRED_SPREADS.find((s) => s.id === id) ?? null;
}

const reportedUnknownSpreads = new Set<string>();
const DEFAULT_SPREAD = SPREADS.find((s) => s.id === DEFAULT_SPREAD_ID) as Spread;

/**
 * The spread to cast with for this id. For choosing a spread, not for reading an old cast
 * back (an old reading carries its own SpreadSnapshot). An unknown id becomes the default,
 * and says so once in the log rather than passing silently.
 */
export function spreadById(id: string | null | undefined): Spread {
  const found = spreadOrNull(id);
  if (found) return found;
  if (id != null && !reportedUnknownSpreads.has(id)) {
    reportedUnknownSpreads.add(id);
    console.warn(`[spreads] unknown spread id '${id}'; casting with '${DEFAULT_SPREAD_ID}'`);
  }
  return DEFAULT_SPREAD;
}

// ── The Settings default ─────────────────────────────────────────────────────

/** Stored in Settings.defaultSpread: no suggestion, open the menu before every cast. */
export const SPREAD_SETTING_ASK = "ask";

/** What the seeker asked for in Settings, read from its stored string. */
export type SpreadPreference =
  /** Suggest a spread from the question. */
  | { readonly kind: "Suggest" }
  /** Open the menu before every cast. */
  | { readonly kind: "AlwaysAsk" }
  /** Always start from this spread. The suggestion is still offered beside it. */
  | { readonly kind: "Pinned"; readonly spread: Spread };

const SUGGEST: SpreadPreference = { kind: "Suggest" };

/**
 * The stored setting, as a preference. Old builds stored a spread id here, and "ppf" was
 * the default everyone had without choosing it, so it reads as Suggest rather than as a
 * pin. The other old ids map to the spread that replaced them; Decision and Shadow Work,
 * with no faithful successor, become Suggest.
 */
export function spreadPreference(stored: string | null | undefined): SpreadPreference {
  switch (stored) {
    case null:
    case undefined:
    case "":
    case SPREAD_SETTING_SUGGEST:
    case "ppf":
    case "decision":
    case "shadow":
      return SUGGEST;
    case SPREAD_SETTING_ASK:
      return { kind: "AlwaysAsk" };
    case "single":
      return { kind: "Pinned", spread: spreadById("one_card") };
    case "situation":
      return { kind: "Pinned", spread: spreadById("situation_action_outcome") };
    case "relationship":
      return { kind: "Pinned", spread: spreadById("your_relationship") };
    default: {
      const s = SPREADS.find((x) => x.id === stored);
      return s ? { kind: "Pinned", spread: s } : SUGGEST;
    }
  }
}

/** The spread a new sitting starts from, before its question has suggested one. */
export function startingSpreadId(pref: SpreadPreference): string {
  return pref.kind === "Pinned" ? pref.spread.id : DEFAULT_SPREAD_ID;
}

// ── What a reading keeps ─────────────────────────────────────────────────────

/** One place in a spread as it was when the cards were drawn (`@Serializable SpreadPosition`). */
export interface SpreadPosition {
  number: number;
  key: string;
  label: string;
  row: number;
  column: number;
}

/**
 * The spread a reading was cast in, copied onto the reading itself (`@Serializable
 * SpreadSnapshot`). A copy rather than an id, so renaming a spread or changing what a
 * position means can never reinterpret a reading already written.
 *
 * `options` defaults to null in Kotlin; the phones' local and oracle encoders omit it
 * when null (explicitNulls = false), and their decoders accept it missing or null.
 */
export interface SpreadSnapshot {
  id: string;
  version: number;
  name: string;
  positions: SpreadPosition[];
  /** The seeker's own names for the options, for a spread that compares them. */
  options?: string[] | null;
}

/** `Spread.snapshot(options)`: this spread as a reading should remember it. */
export function snapshot(s: Spread, options?: readonly string[] | null): SpreadSnapshot {
  const out: SpreadSnapshot = {
    id: s.id,
    version: s.version,
    name: s.name,
    positions: s.slots.map((x) => ({ number: x.number, key: x.key, label: x.label, row: x.row, column: x.column })),
  };
  if (options != null) out.options = [...options];
  return out;
}

/**
 * A position as the seeker reads it. Two Paths stores and sends "Path A: potential
 * benefit", and the oracle is told which option Path A is; on screen the position wears
 * the name the seeker gave it, "Stay: potential benefit". Unchanged without both names.
 */
export function showPosition(position: string, options: readonly string[] | null | undefined): string {
  const a = options?.[0]?.trim() ?? "";
  const b = options?.[1]?.trim() ?? "";
  if (a.length === 0 || b.length === 0) return position;
  if (position.startsWith("Path A")) return a + position.slice("Path A".length);
  if (position.startsWith("Path B")) return b + position.slice("Path B".length);
  return position;
}
