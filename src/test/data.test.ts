import { describe, expect, it } from "vitest";
import { classical, governingRule } from "../data/classicalReading";
import { helpLinesFor, regionHelp } from "../data/helpLines";
import {
  HEXAGRAMS,
  castChangedSource,
  castSource,
  changedLines,
  coinsForValue,
  hexagramByNumber,
  hexagramFromLines,
  hexagramFromTosses,
  lineFromCoins,
  type HexagramCast,
} from "../data/iching";
import { safetyFromWire, safetyRaised, helpKindFromWire } from "../data/safety";
import {
  RETIRED_SPREADS,
  SPREADS,
  showPosition,
  snapshot,
  spreadById,
  spreadPreference,
  startingSpreadId,
} from "../data/spreads";
import { CARD_STEM_BY_CODE, FULL_TAROT_DECK, TAROT_DECK, drawnCardFrom, glyphFromString, tarotByCode } from "../data/tarot";
import { cardStructure, spreadNotes, spreadStructure } from "../data/tarotReading";
import { foldTarotCards, parseTarotCards } from "../data/tarotStructure";
import { DEFAULT_VOICE_ID, voiceById, voiceForPreference } from "../data/voices";
import { ICHING_FOCUS } from "../data/reference/ichingFocusText";
import { ICHING_TEXT, ichingTextByNumber } from "../data/reference/ichingText";
import { cardReference } from "../data/reference/symbolReference";
import { TAROT_FOCUS } from "../data/reference/tarotFocusText";
import { TAROT_TEXT } from "../data/reference/tarotText";

const cast = (lines: number[]): HexagramCast => ({
  lines,
  coinTosses: lines.map(coinsForValue) as HexagramCast["coinTosses"],
  changing: lines.flatMap((v, i) => (v === 6 || v === 9 ? [i] : [])),
});

describe("tarot", () => {
  it("has 78 cards with unique codes, majors first", () => {
    expect(FULL_TAROT_DECK).toHaveLength(78);
    expect(TAROT_DECK).toHaveLength(22);
    expect(new Set(FULL_TAROT_DECK.map((c) => c.code)).size).toBe(78);
    expect(FULL_TAROT_DECK[0]).toEqual({ code: "0", name: "The Fool", glyph: "FOOL", meta: "BEGINNINGS · LEAP" });
    expect(FULL_TAROT_DECK[77]).toEqual({ code: "PENTACLES-14", name: "King of Pentacles", glyph: "PENTACLES", meta: "MASTERY · MATTER" });
    expect(tarotByCode("CUPS-01")?.meta).toBe("SEED · FEELING");
  });

  it("builds image stems and glyphs as the Kotlin does", () => {
    expect(CARD_STEM_BY_CODE.get("X")).toBe("Major_10_The_Wheel_of_Fortune");
    expect(CARD_STEM_BY_CODE.get("SWORDS-12")).toBe("Swords_12_Knight_of_Swords");
    expect(CARD_STEM_BY_CODE.size).toBe(78);
    expect(glyphFromString("star")).toBe("STAR");
    expect(glyphFromString("nope")).toBe("WORLD");
  });

  it("reads structure off the code", () => {
    const wheel = cardStructure(drawnCardFrom(tarotByCode("X")!, false, "Past"));
    expect(wheel).toMatchObject({ isMajor: true, majorNumber: 10, suit: null });
    const knight = cardStructure(drawnCardFrom(tarotByCode("SWORDS-12")!, true, "Present"));
    expect(knight).toMatchObject({ isMajor: false, suit: "Swords", element: "Air", rank: 12, isCourt: true });
    expect(cardStructure(drawnCardFrom(tarotByCode("XIX")!, false, "")).majorNumber).toBe(19);
    expect(cardStructure(drawnCardFrom(tarotByCode("XIV")!, false, "")).majorNumber).toBe(14);

    const s = spreadStructure([
      drawnCardFrom(tarotByCode("SWORDS-01")!, false, "A"),
      drawnCardFrom(tarotByCode("SWORDS-04")!, true, "B"),
      drawnCardFrom(tarotByCode("CUPS-02")!, false, "C"),
    ]);
    expect(spreadNotes(s)).toEqual([
      "No Major Arcana: this reads as ordinary life, and as movable.",
      "Swords dominates the spread (2 of 3). The weight is in air.",
      "1 of 3 fell reversed.",
      "Ace of Swords and Four of Swords are neighbours: air and air, so they strengthen each other.",
      "Four of Swords and Two of Cups are neighbours: air and water, so they neither strengthen nor weaken each other.",
    ]);
  });

  it("folds tarotCards only when the set is complete", () => {
    expect(parseTarotCards([{ number: 1, text: "a\n\nb" }, { number: 0, text: "x" }, "bad"])).toEqual([{ number: 1, text: "a b" }]);
    const [tarot, cards] = foldTarotCards("closing", [{ number: 2, text: "two" }, { number: 1, text: "one" }], 2);
    expect(tarot).toBe("one\n\ntwo\n\nclosing");
    expect(cards).toHaveLength(2);
    expect(foldTarotCards("x", [{ number: 1, text: "one" }], 2)).toEqual(["x", []]);
  });
});

describe("I Ching", () => {
  it("has 64 hexagrams that round-trip through their lines", () => {
    expect(HEXAGRAMS).toHaveLength(64);
    for (const h of HEXAGRAMS) expect(hexagramFromLines(h.lines).number).toBe(h.number);
    expect(new Set(HEXAGRAMS.map((h) => h.lines.join(""))).size).toBe(64);
    expect(hexagramByNumber(46)?.name).toBe("Shēng · Pushing Upward");
  });

  it("puts the doubled trigrams on 1, 2, 29, 30, 51, 52, 57, 58", () => {
    const doubled = HEXAGRAMS.filter((h) => h.lines.slice(0, 3).join("") === h.lines.slice(3).join("")).map((h) => h.number);
    expect(doubled.sort((a, b) => a - b)).toEqual([1, 2, 29, 30, 51, 52, 57, 58]);
  });

  it("keeps the King Wen pairs: each odd/even pair is inverted, or complemented when self-inverse", () => {
    for (let n = 1; n <= 64; n += 2) {
      const a = hexagramByNumber(n)!.lines;
      const b = hexagramByNumber(n + 1)!.lines;
      const inverted = [...a].reverse();
      const expected = inverted.join("") === a.join("") ? a.map((v) => (v === 7 ? 8 : 7)) : inverted;
      expect(b, `pair ${n}/${n + 1}`).toEqual(expected);
    }
  });

  it("applies the coin rules and changes", () => {
    expect([lineFromCoins(["H", "H", "H"]), lineFromCoins(["H", "H", "T"]), lineFromCoins(["T", "H", "T"]), lineFromCoins(["T", "T", "T"])]).toEqual([9, 7, 8, 6]);
    for (const v of [6, 7, 8, 9]) expect(lineFromCoins(coinsForValue(v))).toBe(v);
    const c = hexagramFromTosses([["H", "H", "H"], ["T", "T", "T"], ["H", "H", "T"], ["H", "T", "T"], ["H", "H", "T"], ["H", "H", "T"]]);
    expect(c.lines).toEqual([9, 6, 7, 8, 7, 7]);
    expect(c.changing).toEqual([0, 1]);
    expect(changedLines(c.lines)).toEqual([8, 7, 7, 8, 7, 7]);
    expect(castSource(c).number).toBe(hexagramFromLines([7, 8, 7, 8, 7, 7]).number);
    expect(castChangedSource(c).number).toBe(hexagramFromLines([8, 7, 7, 8, 7, 7]).number);
    expect(Object.keys(c).sort()).toEqual(["changing", "coinTosses", "lines"]);
  });

  it("reads a still cast by the Judgment", () => {
    const r = classical(cast([7, 7, 7, 7, 7, 7]));
    expect(r.primaryNumber).toBe(1);
    expect(r.primaryName).toBe("Qián · The Creative");
    expect(r.movingPositions).toEqual([]);
    expect(r.resultingNumber).toBeNull();
    expect(r.resultingName).toBeNull();
    expect(r.nuclearNumber).toBe(1);
    expect(r.lowerTrigram.name).toBe("Qian");
    expect(r.rule.instruction).toBe(
      "No lines move. Read the Judgment of the primary hexagram. The inner trigram is the situation as it stands, the outer as it meets the world.",
    );
    expect(r.lines[0]?.coins).toEqual(["H", "H", "T"]);
  });

  it("reads six moving lines on Hexagram 1 by the Use of Nines", () => {
    const r = classical(cast([9, 9, 9, 9, 9, 9]));
    expect(r.primaryNumber).toBe(1);
    expect(r.resultingNumber).toBe(2);
    expect(r.resultingName).toBe("Kūn · The Receptive");
    expect(r.movingPositions).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r.resultingLowerTrigram?.name).toBe("Kun");
    expect(r.rule.instruction).toBe(
      "All six lines move on Hexagram 1. Read its own text for all six lines changing (the Use of Nines) in place of the resulting hexagram's Judgment.",
    );
    expect(governingRule([6, 9, 6, 9, 6, 9]).instruction).toBe("All six lines move. Read the Judgment of the resulting hexagram.");
  });

  it("reads four moving lines by the two still ones", () => {
    const rule = governingRule([9, 7, 9, 8, 6, 6]);
    expect(rule.linesRead).toEqual([2, 4]);
    expect(rule.ruler).toBe(2);
    expect(rule.instruction).toBe(
      "Four lines move. Do not read the moving lines. Read the two lines that stayed still, 2 and 4. As they stand in the RESULTING hexagram, and let the lower of them, line 2, rule.",
    );
  });
});

describe("spreads", () => {
  it("gives every spread positions", () => {
    for (const s of [...SPREADS, ...RETIRED_SPREADS]) {
      expect(s.slots.length, s.id).toBeGreaterThan(0);
      s.slots.forEach((slot, i) => expect(slot.number).toBe(i + 1));
    }
    expect(SPREADS).toHaveLength(12);
    expect(spreadById("ppf").slots.map((s) => s.key)).toEqual(["past", "present", "future"]);
    expect(spreadById("finding_love").slots[2]?.key).toBe("where_to_open_up");
    expect(spreadById("nope").id).toBe("situation_action_outcome");
    expect(SPREADS.find((s) => s.id === "celtic_cross")?.autoEligible).toBe(false);
  });

  it("reads the stored preference", () => {
    expect(spreadPreference("ppf")).toEqual({ kind: "Suggest" });
    expect(spreadPreference("ask")).toEqual({ kind: "AlwaysAsk" });
    expect(startingSpreadId(spreadPreference("single"))).toBe("one_card");
    expect(startingSpreadId(spreadPreference("two_paths"))).toBe("two_paths");
    expect(startingSpreadId(spreadPreference("suggest"))).toBe("situation_action_outcome");
  });

  it("snapshots and shows positions", () => {
    const snap = snapshot(spreadById("two_paths"), ["Stay", "Go"]);
    expect(snap.positions[1]).toEqual({ number: 2, key: "a_benefit", label: "Path A: potential benefit", row: 2, column: 1 });
    expect(snap.options).toEqual(["Stay", "Go"]);
    expect("options" in snapshot(spreadById("one_card"))).toBe(false);
    expect(showPosition("Path A: potential benefit", ["Stay", "Go"])).toBe("Stay: potential benefit");
    expect(showPosition("Path B: potential cost", ["Stay", " "])).toBe("Path B: potential cost");
  });
});

describe("voices, safety, help", () => {
  it("matches the Kotlin voice text", () => {
    expect(DEFAULT_VOICE_ID).toBe("natural");
    expect(voiceById("gentle").directive.startsWith("Gentle: compassionate, calm and emotionally considerate; soften ")).toBe(true);
    expect(voiceById("direct").prompt.startsWith("\nVOICE: DIRECT\n\nRewrite the frozen reading")).toBe(true);
    expect(voiceById("poet").name).toBe("The Poet");
    expect(voiceForPreference("mentor").id).toBe("direct");
    expect(voiceForPreference("poet").id).toBe("natural");
  });

  it("reads the wire", () => {
    expect(safetyFromWire(" RED ")).toBe("Red");
    expect(safetyFromWire("ask_first")).toBe("AskFirst");
    expect(safetyFromWire("weird")).toBe("None");
    expect(safetyRaised("AskFirst")).toBe(true);
    expect(helpKindFromWire("abuse")).toBe("Abuse");
    expect(helpLinesFor(regionHelp("uk"), "Child").map((l) => l.name)).toEqual(["Childline", "Samaritans"]);
    expect(helpLinesFor(regionHelp("US"), "Medical")).toEqual([]);
    expect(regionHelp("FR")).toBeNull();
  });
});

describe("symbol reference", () => {
  it("covers every card and hexagram", async () => {
    expect(TAROT_TEXT).toHaveLength(78);
    expect(ICHING_TEXT).toHaveLength(64);
    expect(TAROT_FOCUS).toHaveLength(78);
    expect(ICHING_FOCUS).toHaveLength(64);
    expect(new Set(TAROT_TEXT.map((c) => c.code))).toEqual(new Set(FULL_TAROT_DECK.map((c) => c.code)));
    for (const f of TAROT_FOCUS) expect(f.perspectives).toHaveLength(8);
    expect(ICHING_FOCUS.filter((f) => f.jungian !== null)).toHaveLength(10);
    expect((await cardReference("0"))?.symbolism.startsWith("A traveller stands near a cliff")).toBe(true);
  });

  it("matches the Kotlin I Ching text", () => {
    const one = ichingTextByNumber(1)!;
    expect(one.pinyin).toBe("Qián");
    expect(one.linePattern).toBe("111111");
    expect(one.lines).toHaveLength(6);
    expect(one.lines[0]).toBe(
      "The concealed dragon represents potential still developing. Premature exposure can waste strength that needs preparation.",
    );
    expect(ichingTextByNumber(3)?.allLinesChanging).toBeNull();
    for (const h of ICHING_TEXT) {
      const bits = h.linePattern;
      expect(hexagramFromLines([...bits].map((b) => (b === "1" ? 7 : 8))).number).toBe(h.number);
    }
  });
});
