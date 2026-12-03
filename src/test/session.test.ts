import { describe, expect, it } from "vitest";
import { asksForACast, spreadSuggestionFor } from "../domain/castCue";
import { applyDistillation, closeLoop, describeKnown, pruned, shouldDistill } from "../domain/attunement";
import { emptyAttunement, type Thread, type Turn } from "../domain/models";
import { talkBeforeCast } from "../state/threads";
import { spreadSuggestionFromWire } from "../cloud/spreadWire";
import { SpreadChoice } from "../session/spreadChoice";
import { spreadPreference } from "../data/spreads";

const t = (kind: string, text: string, at: number, extra: Partial<Turn> = {}): Turn => ({
  id: `${kind}-${at}`,
  at,
  kind,
  text,
  readingId: null,
  aboutReadingId: null,
  safety: null,
  help: null,
  suggested: false,
  ...extra,
});

describe("cast cues", () => {
  it("hears a question about the seeker's own future as asking for a cast", () => {
    expect(asksForACast("Should I take the new job?")).toBe(true);
    expect(asksForACast("What will happen with my sister next month?")).toBe(true);
  });
  it("does not hear questions about the reading or the app", () => {
    expect(asksForACast("What does the Tower card mean?")).toBe(false);
    expect(asksForACast("Who are you?")).toBe(false);
    expect(asksForACast("ok")).toBe(false);
  });
  it("suggests Two Paths with the seeker's own words for the options", () => {
    expect(spreadSuggestionFor("Should I stay in Berlin or move to Lisbon?")).toEqual({
      spreadId: "two_paths",
      reason: "Your question compares two options.",
      options: ["Stay in Berlin", "Move to Lisbon"],
    });
    expect(spreadSuggestionFor("Should I go or not?").spreadId).not.toBe("two_paths");
  });
  it("matches spreads by subject, falling back to the default", () => {
    expect(spreadSuggestionFor("How do I talk to my mother?").spreadId).toBe("your_relationship");
    expect(spreadSuggestionFor("Can I afford the flat?").spreadId).toBe("financial_situation");
    expect(spreadSuggestionFor("What is going on?").spreadId).toBe("situation_action_outcome");
  });
  it("accepts a suggested spread from the Sages only when it is valid", () => {
    expect(spreadSuggestionFromWire({ id: "career_direction", reason: "Work." })).toEqual({ spreadId: "career_direction", reason: "Work." });
    expect(spreadSuggestionFromWire({ id: "no_such_spread", reason: "x" })).toBeNull();
    expect(spreadSuggestionFromWire({ id: "two_paths", reason: "x", options: ["A"] })).toBeNull();
  });
});

describe("spread choice", () => {
  it("follows the suggestion when Settings says suggest, and needs both paths named", () => {
    const c = new SpreadChoice(spreadPreference("suggest"));
    c.suggest({ spreadId: "two_paths", reason: "r", options: ["Stay", "Go"] });
    expect(c.spread.id).toBe("two_paths");
    expect(c.options).toEqual(["Stay", "Go"]);
    expect(c.readyToCast).toBe(true);
    c.setOptions("Stay", " ");
    expect(c.readyToCast).toBe(false);
  });
  it("keeps a pinned spread and asks first when Settings says ask", () => {
    expect(new SpreadChoice(spreadPreference("one_card")).spread.id).toBe("one_card");
    const ask = new SpreadChoice(spreadPreference("ask"));
    expect(ask.needsPick).toBe(true);
    ask.choose("past_present_future");
    expect(ask.needsPick).toBe(false);
  });
});

describe("attunement", () => {
  const d = { themes: ["Change at work"], tensions: [], values: ["Honesty"], avoidances: [], toneNotes: [], reinforced: [] };

  it("adds new observations with the session they came from, and opens the practice", () => {
    const a = applyDistillation(emptyAttunement(), d, { readingId: "r1", practice: "Write daily", depth: "DEEP", threadId: "th1", now: 1000 });
    expect(a.themes[0]).toMatchObject({ text: "Change at work", timesSeen: 1, sourceThreads: ["th1"] });
    expect(a.openLoops).toEqual([{ readingId: "r1", practice: "Write daily", issuedAt: 1000, checkInAfter: 1000 + 7 * 86_400_000, closedAt: null }]);
    expect(a.readingsSeen).toBe(1);
    expect(shouldDistill(a, "r1")).toBe(false);
  });
  it("counts an observation seen again instead of duplicating it", () => {
    const once = applyDistillation(emptyAttunement(), d, { readingId: "r1", practice: "", depth: "DEEP", now: 1 });
    const twice = applyDistillation(once, { ...d, themes: ["change at work"] }, { readingId: "r2", practice: "", depth: "DEEP", now: 2 });
    expect(twice.themes).toHaveLength(1);
    expect(twice.themes[0]!.timesSeen).toBe(2);
  });
  it("never re-adds something the seeker dismissed", () => {
    const a = applyDistillation({ ...emptyAttunement(), dismissed: ["honesty"] }, d, { readingId: "r", practice: "", depth: "DEEP" });
    expect(a.values).toHaveLength(0);
  });
  it("closes a loop once and lets stale observations go", () => {
    const a = applyDistillation(emptyAttunement(), d, { readingId: "r1", practice: "Walk", depth: "QUICK", now: 0 });
    expect(closeLoop(a, "r1", 5).openLoops[0]!.closedAt).toBe(5);
    expect(pruned(a, 121 * 86_400_000).themes).toHaveLength(0);
    expect(describeKnown(a)).toBe("themes: Change at work\nvalues: Honesty\n");
  });
});

describe("sessions", () => {
  it("tells the Sages only what was said since the last cast, notes left out", () => {
    const thread: Thread = {
      id: "th",
      createdAt: 0,
      updatedAt: 0,
      deleted: false,
      title: "",
      status: "Open",
      lastTouched: 0,
      intention: "",
      turns: [
        t("Seeker", "before", 1),
        t("Reading", "", 2, { readingId: "r" }),
        t("Sage", "after the reading", 3),
        t("Note", "private", 4),
        t("Seeker", "and now", 5),
      ],
    };
    expect(talkBeforeCast(thread)).toEqual([
      ["sage", "after the reading"],
      ["seeker", "and now"],
    ]);
  });
});
