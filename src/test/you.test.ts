import { describe, expect, it } from "vitest";
import { FREE, opensDeck, deckInPlus, dailyFreeAvailable } from "../state/entitlement";
import { PLACEHOLDER_DECK, type DeckTheme } from "../decks/decks";
import { cleared, editObservation, pinObservation, removeObservation, applyDistillation } from "../domain/attunement";
import { emptyAttunement } from "../domain/models";

const deck = (id: string, extra: Partial<DeckTheme> = {}): DeckTheme => ({ ...PLACEHOLDER_DECK, id, slug: id, premium: true, ...extra });

describe("deck access (Entitlement.opensDeck)", () => {
  it("always opens free decks", () => {
    expect(opensDeck(FREE, { ...PLACEHOLDER_DECK })).toBe(true);
  });
  it("opens a premium deck that is owned, whatever the membership", () => {
    expect(opensDeck({ ...FREE, ownedDecks: ["baroque"] }, deck("baroque"))).toBe(true);
    expect(opensDeck(FREE, deck("baroque"))).toBe(false);
  });
  it("opens a Plus deck only while Plus is active", () => {
    const plus = { ...FREE, membership: "plus" as const, plusDecks: ["kawaii"] };
    expect(opensDeck(plus, deck("kawaii"))).toBe(true);
    expect(opensDeck({ ...plus, membership: "free" }, deck("kawaii"))).toBe(false);
    expect(deckInPlus({ ...plus, membership: "free" }, deck("kawaii"))).toBe(true);
  });
  it("falls back to premiumDecks on accounts from before per-deck Plus", () => {
    expect(opensDeck({ ...FREE, premiumDecks: true }, deck("herbarium"))).toBe(true);
  });
  it("never opens a bought I Ching deck through Plus", () => {
    const plus = { ...FREE, membership: "plus" as const, premiumDecks: true, plusDecks: ["iching_peony"] };
    expect(opensDeck(plus, deck("iching_peony", { kind: "iching" }))).toBe(false);
    expect(opensDeck(FREE, deck("iching_classical", { kind: "iching" }))).toBe(true);
  });
  it("knows when today's free reading is used", () => {
    expect(dailyFreeAvailable({ ...FREE, dailyFreeUsed: true, dailyFreeDate: "2026-12-01" }, "2026-12-01")).toBe(false);
    expect(dailyFreeAvailable({ ...FREE, dailyFreeUsed: true, dailyFreeDate: "2026-11-30" }, "2026-12-01")).toBe(true);
  });
});

describe("correcting what the Sages notice", () => {
  const base = applyDistillation(emptyAttunement(), { themes: ["Work change"], tensions: [], values: [], avoidances: [], toneNotes: [], reinforced: [] }, { readingId: "r", practice: "Walk", depth: "DEEP" });

  it("pins with 'This is right' and unpins again", () => {
    const pinned = pinObservation(base, "themes", "work change", true);
    expect(pinned.themes[0]!.pinned).toBe(true);
    expect(pinObservation(pinned, "themes", "Work change", false).themes[0]!.pinned).toBe(false);
  });
  it("rewording makes it the seeker's own, and empty removes it for good", () => {
    const reworded = editObservation(base, "themes", "Work change", "Leaving the agency");
    expect(reworded.themes[0]).toMatchObject({ text: "Leaving the agency", pinned: true });
    const removed = editObservation(base, "themes", "Work change", "  ");
    expect(removed.themes).toHaveLength(0);
    expect(removed.dismissed).toContain("work change");
  });
  it("'This is wrong' removes and remembers the dismissal", () => {
    const r = removeObservation(base, "themes", "Work change");
    expect(r.themes).toHaveLength(0);
    expect(r.dismissed).toEqual(["work change"]);
  });
  it("forgetting clears observations and practices but keeps the count", () => {
    const c = cleared(base);
    expect(c.themes).toHaveLength(0);
    expect(c.openLoops).toHaveLength(0);
    expect(c.readingsSeen).toBe(base.readingsSeen);
  });
});
