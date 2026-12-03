// DuoSages Web — the cast as the tradition reads it. Rule for rule with
// domain/ClassicalReading.kt; read that file for the full reasoning.
//
// Derived here, all of it computable from the six lines and therefore checkable: each
// line's value, whether and which way it moves, position doctrine (centrality at 2 and 5,
// correctness where an odd place holds yang and an even place holds yin), the inner and
// outer trigrams, the nuclear hexagram, and which line or judgment governs by Zhu Xi's
// rules.
//
// NOT here: the Judgment and line statements. Those are scripture, and this file will not
// carry an approximation of them. The prompt names the hexagram, the line and the rule, and
// leaves the model to supply the text it actually knows.
//
// Zhu Xi's rules (Yixue Qimeng / Zhouyi Benyi, 1186): which text you read depends on how
// many lines move, and at four moving lines you stop reading the moving lines at all and
// read the two that stayed still, in the *resulting* hexagram.

import {
  changedLines,
  coinsForValue,
  hexagramFromLines,
  lowerTrigram,
  nuclearLines,
  upperTrigram,
  type CoinFace,
  type HexagramCast,
  type Trigram,
} from "./iching";

/** One line of the cast, with everything the tradition reads off its position. */
export interface CastLine {
  /** 1 at the bottom, 6 at the top: the order they were thrown and drawn. */
  readonly position: number;
  /** 6 old yin, 7 young yang, 8 young yin, 9 old yang. */
  readonly value: number;
  /** The three coin faces that produced it. */
  readonly coins: readonly CoinFace[];
}

export function lineIsYang(line: CastLine): boolean {
  return line.value === 7 || line.value === 9;
}

export function lineMoving(line: CastLine): boolean {
  return line.value === 6 || line.value === 9;
}

/** "old yin", "young yang", … the name the value actually has. */
export function lineLabel(line: CastLine): string {
  switch (line.value) {
    case 6:
      return "old yin";
    case 7:
      return "young yang";
    case 8:
      return "young yin";
    default:
      return "old yang";
  }
}

/** Which way a moving line moves: a 6 and a 9 in the same place are opposite events. */
export function lineMovesTo(line: CastLine): string | null {
  switch (line.value) {
    case 6:
      return "yin becoming yang";
    case 9:
      return "yang becoming yin";
    default:
      return null;
  }
}

/** Lines 2 and 5 are central (中): the middle of their trigram. */
export function lineCentral(line: CastLine): boolean {
  return line.position === 2 || line.position === 5;
}

/** Correct (當位) when an odd place holds yang and an even place holds yin. */
export function lineCorrect(line: CastLine): boolean {
  return (line.position % 2 === 1) === lineIsYang(line);
}

/** Line 5 is the ruler's own place. */
export function lineRulerPlace(line: CastLine): boolean {
  return line.position === 5;
}

/** What Zhu Xi's rules say to read for this cast. */
export interface GoverningRule {
  /** The rule in one line, as it applies here. */
  readonly instruction: string;
  /** The line positions whose statements are read, if any. */
  readonly linesRead: readonly number[];
  /** Which of those governs, if more than one. */
  readonly ruler: number | null;
}

/**
 * Zhu Xi's rules of interpretation, applied to a given cast. Stated as an instruction
 * rather than a code, so the prompt can hand it over verbatim.
 */
export function governingRule(lines: readonly number[]): GoverningRule {
  const moving: number[] = [];
  const still: number[] = [];
  lines.forEach((v, i) => (v === 6 || v === 9 ? moving : still).push(i + 1));
  const m = (i: number): number => moving[i] ?? 0;
  const s = (i: number): number => still[i] ?? 0;

  switch (moving.length) {
    case 0:
      return {
        instruction:
          "No lines move. Read the Judgment of the primary hexagram. " +
          "The inner trigram is the situation as it stands, the outer as it meets the world.",
        linesRead: [],
        ruler: null,
      };
    case 1:
      return {
        instruction: `One line moves. Read the statement of line ${m(0)} of the ` + "primary hexagram; it carries the reading.",
        linesRead: moving,
        ruler: m(0),
      };
    case 2:
      return {
        instruction:
          "Two lines move. Read both line statements of the primary " +
          `hexagram, and let the upper of the two (line ${m(1)}) rule.`,
        linesRead: moving,
        ruler: m(1),
      };
    case 3: {
      const firstMoves = moving.includes(1);
      return {
        // Zhu Xi's rule for three moving lines, as set out in the Yixue Qimeng.
        instruction:
          "Three lines move. Read the Judgment of both hexagrams (Zhu Xi, Yixue Qimeng). " +
          (firstMoves
            ? "Line 1 is among those moving, so the primary hexagram rules."
            : "Line 1 is not moving, so the resulting hexagram rules."),
        linesRead: [],
        ruler: null,
      };
    }
    case 4:
      return {
        instruction:
          "Four lines move. Do not read the moving lines. Read the two " +
          `lines that stayed still, ${still.join(" and ")}. As they stand ` +
          `in the RESULTING hexagram, and let the lower of them, line ${s(0)}, rule.`,
        linesRead: still,
        ruler: s(0),
      };
    case 5:
      return {
        instruction: "Five lines move. Read the one line that stayed still, line " + `${s(0)}, as it stands in the RESULTING hexagram.`,
        linesRead: still,
        ruler: s(0),
      };
    default: {
      // On Hexagrams 1 and 2 the six-line case has its own text, which governs in place of
      // the resulting Judgment. The server's selection (oracle/interp/snapshot.ts) agrees.
      let instruction: string;
      switch (hexagramFromLines(lines).number) {
        case 1:
          instruction =
            "All six lines move on Hexagram 1. Read its own text for all six lines " +
            "changing (the Use of Nines) in place of the resulting hexagram's Judgment.";
          break;
        case 2:
          instruction =
            "All six lines move on Hexagram 2. Read its own text for all six lines " +
            "changing (the Use of Sixes) in place of the resulting hexagram's Judgment.";
          break;
        default:
          instruction = "All six lines move. Read the Judgment of the resulting hexagram.";
      }
      return { instruction, linesRead: [], ruler: null };
    }
  }
}

/** The whole cast, assembled the way a reading should receive it. */
export interface ClassicalCast {
  readonly lines: readonly CastLine[];
  readonly primaryNumber: number;
  readonly primaryName: string;
  readonly primaryMeta: string;
  readonly lowerTrigram: Trigram;
  readonly upperTrigram: Trigram;
  readonly nuclearNumber: number;
  readonly nuclearName: string;
  readonly movingPositions: readonly number[];
  readonly resultingNumber: number | null;
  readonly resultingName: string | null;
  readonly resultingLowerTrigram: Trigram | null;
  readonly resultingUpperTrigram: Trigram | null;
  readonly rule: GoverningRule;
}

/** `HexagramCast.classical()`. */
export function classical(cast: HexagramCast): ClassicalCast {
  const { lines, coinTosses } = cast;
  const primary = hexagramFromLines(lines);
  const moving = lines.flatMap((v, i) => (v === 6 || v === 9 ? [i + 1] : []));
  const changed = moving.length === 0 ? null : hexagramFromLines(changedLines(lines));
  const nuclear = hexagramFromLines(nuclearLines(lines));

  return {
    lines: lines.map((value, i) => ({
      position: i + 1,
      value,
      coins: coinTosses[i] ?? coinsForValue(value),
    })),
    primaryNumber: primary.number,
    primaryName: primary.name,
    primaryMeta: primary.meta,
    lowerTrigram: lowerTrigram(lines),
    upperTrigram: upperTrigram(lines),
    nuclearNumber: nuclear.number,
    nuclearName: nuclear.name,
    movingPositions: moving,
    resultingNumber: changed?.number ?? null,
    resultingName: changed?.name ?? null,
    resultingLowerTrigram: changed ? lowerTrigram(changedLines(lines)) : null,
    resultingUpperTrigram: changed ? upperTrigram(changedLines(lines)) : null,
    rule: governingRule(lines),
  };
}
