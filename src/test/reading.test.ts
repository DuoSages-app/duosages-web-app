import { describe, expect, it } from "vitest";
import { FULL_TAROT_DECK } from "../data/tarot";
import { castSource } from "../data/iching";
import { cardsFromPicks, castRandom, deckOrderForCast, EntropyPool, hexagramFromTosses, lineFromCoins, RitualCast, shuffled } from "../domain/casting";
import { emptySynthesis, isSafetyReply, synthesisFromJson, synthesisToJson } from "../domain/synthesis";
import { firstSentence, recentRecasts, sameQuestionKey, titleFromQuestion, withParagraphBreaks } from "../domain/text";
import { assembleContext } from "../domain/oracleContext";
import { emptyAttunement, emptyProfile, type SavedReading } from "../domain/models";
import { readingTurnId, unresolvedRedWithin, withTurnIfAbsent } from "../domain/thread";
import { castingToReading } from "../state/reading";

describe("casting", () => {
  it("reads three coins the classical way", () => {
    expect(lineFromCoins(["H", "H", "H"])).toBe(9);
    expect(lineFromCoins(["H", "H", "T"])).toBe(7);
    expect(lineFromCoins(["H", "T", "T"])).toBe(8);
    expect(lineFromCoins(["T", "T", "T"])).toBe(6);
  });

  it("marks old lines as changing", () => {
    const cast = hexagramFromTosses([["H", "H", "H"], ["H", "H", "T"], ["T", "T", "T"], ["H", "T", "T"], ["H", "H", "T"], ["H", "T", "T"]]);
    expect(cast.lines).toEqual([9, 7, 6, 8, 7, 8]);
    expect(cast.changing).toEqual([0, 2]);
  });

  it("draws uniform values in [0, 1) from the secure source", () => {
    const rand = castRandom(new EntropyPool());
    const xs = Array.from({ length: 20000 }, rand);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.02);
  });

  it("shuffles without losing or duplicating a card", () => {
    const s = shuffled(FULL_TAROT_DECK, castRandom());
    expect(new Set(s.map((c) => c.code)).size).toBe(78);
  });

  it("cuts the shuffled deck at the hexagram's number", () => {
    const cast = hexagramFromTosses(Array.from({ length: 6 }, () => ["H", "H", "T"] as ("H" | "T")[]));
    const seq = [0.1, 0.9, 0.4, 0.7, 0.2, 0.6, 0.3, 0.8, 0.5];
    let i = 0;
    const rand = () => seq[i++ % seq.length]!;
    const order = deckOrderForCast(FULL_TAROT_DECK, cast, rand);
    i = 0;
    const plain = shuffled(FULL_TAROT_DECK, rand);
    const cut = castSource(cast).number % 78;
    expect(order[0]!.card.code).toBe(plain[cut]!.code);
  });

  it("never re-rolls: the same ritual gives the same deck order", () => {
    const r = new RitualCast();
    for (let line = 0; line < 6; line++) r.tossFor(line);
    const a = r.deckOrder(FULL_TAROT_DECK).map((o) => o.card.code);
    const b = r.deckOrder(FULL_TAROT_DECK).map((o) => o.card.code);
    expect(a).toEqual(b);
    expect(r.tossFor(2)).toBe(r.tossFor(2));
  });

  it("keeps a card upright when reversals are off", () => {
    const order = FULL_TAROT_DECK.slice(0, 3).map((card) => ({ card, reversed: true }));
    const drawn = cardsFromPicks(order, [0, 1, 2], ["A", "B", "C"], false);
    expect(drawn.every((c) => !c.reversed)).toBe(true);
    expect(drawn.map((c) => c.position)).toEqual(["A", "B", "C"]);
  });
});

describe("synthesis", () => {
  it("round-trips through the stored form, leaving empty fields out like kotlinx", () => {
    const x = { ...emptySynthesis(), answer: "Yes.", explore: ["Why?"], keyInsights: [{ title: "T", body: "" }] };
    const json = synthesisToJson(x) as Record<string, unknown>;
    expect(json).toEqual({ answer: "Yes.", explore: ["Why?"], keyInsights: [{ title: "T", body: "" }] });
    expect(synthesisFromJson(json)).toEqual(x);
  });

  it("recognises a safety reply", () => {
    expect(isSafetyReply({ ...emptySynthesis(), safety: "red" })).toBe(true);
    expect(isSafetyReply({ ...emptySynthesis(), takeaway: "This is not the moment for a reading." })).toBe(true);
    expect(isSafetyReply({ ...emptySynthesis(), tarot: "x", takeaway: "Go gently." })).toBe(false);
  });
});

describe("text rules shared with the phones", () => {
  it("titles a thread from the question", () => {
    expect(titleFromQuestion("Should I take the new role? I have been thinking for weeks.")).toBe("Take the new role");
    expect(titleFromQuestion("   ")).toBe("Open reading");
    expect(titleFromQuestion("x ".repeat(60)).endsWith("…")).toBe(true);
  });

  it("breaks long answers into paragraphs of four sentences", () => {
    const text = "One is here. Two is here. Three is here. Four is here. Five is here.";
    expect(withParagraphBreaks(text)).toBe("One is here. Two is here. Three is here. Four is here.\n\nFive is here.");
    expect(withParagraphBreaks("Short. Text.")).toBe("Short. Text.");
  });

  it("takes the first sentence after the first 24 characters", () => {
    expect(firstSentence("The ground is ready for you. Wait for the sign.")).toBe("The ground is ready for you.");
  });

  it("counts recasts of the same question within the hour", () => {
    const now = 10_000_000;
    const r = (q: string, at: number) => ({ question: q, createdAt: at, deleted: false }) as SavedReading;
    expect(sameQuestionKey("Should I go?!")).toBe("should i go");
    expect(recentRecasts("should I go", [r("Should I go?", now - 1000), r("Other", now - 1000), r("Should I go", now - 7_200_000)], now)).toBe(1);
  });
});

describe("oracle context", () => {
  it("tells a fresh cast only the safety facts", () => {
    const profile = { ...emptyProfile(), displayName: "Ana", birthDate: "2012-05-01" };
    const c = assembleContext({ profile, attunement: emptyAttunement(), readings: [], scope: "FreshCast", now: Date.parse("2026-12-01") });
    expect(c.block).toBe("They are aged 14 (from the birth date in their profile).");
  });

  it("introduces the seeker by name and intents when continuing", () => {
    const profile = { ...emptyProfile(), displayName: "Ana", intents: ["Clarity", "Work"] };
    const c = assembleContext({ profile, attunement: emptyAttunement(), readings: [] });
    expect(c.block).toBe("They go by Ana. They came to the app for: clarity, work.");
  });
});

describe("filing a reading", () => {
  it("adds the cast turn once, however often the reading is saved", () => {
    const thread = { id: "t", createdAt: 0, updatedAt: 0, deleted: false, title: "", status: "Resting" as const, lastTouched: 0, intention: "", turns: [] };
    const turn = { id: readingTurnId("r1"), at: 5, kind: "Reading", text: "", readingId: "r1", aboutReadingId: null, safety: null, help: null, suggested: false };
    const once = withTurnIfAbsent(thread, turn);
    expect(withTurnIfAbsent(once, turn).turns.length).toBe(1);
    expect(once.status).toBe("Open");
    expect(once.lastTouched).toBe(5);
  });

  it("carries a red safety flag across conversations for 12 hours", () => {
    const red = { id: "a", createdAt: 0, updatedAt: 0, deleted: false, title: "", status: "Open" as const, lastTouched: 0, intention: "", turns: [{ id: "x", at: 1000, kind: "Sage", text: "", readingId: null, aboutReadingId: null, safety: "red", help: null, suggested: false }] };
    expect(unresolvedRedWithin([red], 1000 + 3_600_000, "b")).toBe(true);
    expect(unresolvedRedWithin([red], 1000 + 13 * 3_600_000, "b")).toBe(false);
    expect(unresolvedRedWithin([red], 2000, "a")).toBe(false);
  });

  it("writes the journal record the phones expect", () => {
    const r = new RitualCast();
    for (let line = 0; line < 6; line++) r.tossFor(line);
    const cards = cardsFromPicks(r.deckOrder(FULL_TAROT_DECK), [0, 1, 2], ["Situation", "Action", "Outcome"], true);
    const reading = castingToReading(
      {
        id: "r-1", question: "Q?", spreadName: "S", depth: "DEEP", system: "BOTH", cards, hexagram: r.hexagram,
        createdAt: 42, drawnByHand: true, deckName: "D", deckId: "artnouveaudaydream", ichingDeckId: "", spread: null,
      },
      { ...emptySynthesis(), answer: "Yes.", reading: "Long." },
      "natural",
    );
    expect(reading.cardCodes).toEqual(cards.map((c) => c.code));
    expect(reading.hex).toBe(castSource(r.hexagram).number);
    expect(reading.excerpt).toBe("Yes.");
    expect(reading.payload.synthesis).toEqual({ answer: "Yes.", reading: "Long." });
    expect(reading.payload.deckId).toBe("artnouveaudaydream");
    expect("ichingDeckId" in reading.payload).toBe(false);
    expect(reading.updatedAt).toBe(42);
  });
});
