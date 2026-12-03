import { describe, expect, it } from "vitest";
import type { Versioned } from "../cloud/types";
import { defaultSettings, emptyAttunement, type Note, type SavedReading, type Thread, type Turn } from "../domain/models";
import {
  AttunementMerger,
  DailyMerger,
  ReadingMerger,
  SettingsMerger,
  ThreadMerger,
  lastWriteWins,
  mergeNotes,
  mergeTurns,
  sameJson,
} from "../sync/mergers";

const v = <T>(key: string, version: number, value: T | null): Versioned<T> => ({
  key,
  version,
  deleted: value === null,
  value,
});

const note = (at: number, text: string, editedAt = 0, deleted = false): Note => ({ at, label: "", text, editedAt, deleted });

const reading = (id: string, notes: Note[] = []): SavedReading => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  deleted: false,
  depth: "",
  system: "",
  question: "q",
  excerpt: "",
  cardCodes: [],
  hex: 1,
  changedHex: null,
  voiceId: null,
  threadId: null,
  threadTitle: null,
  threadPosition: null,
  isFollowUp: false,
  notes,
  payload: {},
});

const turn = (id: string, at: number, text = id): Turn => ({
  id,
  at,
  kind: "Seeker",
  text,
  readingId: null,
  aboutReadingId: null,
  safety: null,
  help: null,
  suggested: false,
});

describe("lastWriteWins", () => {
  it("lets a delete beat a newer edit, and pushes it", () => {
    const out = lastWriteWins(v("a", 1, null), v("a", 9, { x: 1 }));
    expect(out.record.deleted).toBe(true);
    expect(out.pendingPush).toBe(true);
  });
  it("gives ties to the server so devices converge", () => {
    const out = lastWriteWins(v("a", 5, "local"), v("a", 5, "remote"));
    expect(out.record.value).toBe("remote");
    expect(out.pendingPush).toBe(false);
  });
  it("keeps a newer local edit and pushes it", () => {
    const out = lastWriteWins(v("a", 6, "local"), v("a", 5, "remote"));
    expect(out.record.value).toBe("local");
    expect(out.pendingPush).toBe(true);
  });
});

describe("notes", () => {
  it("unions notes from both sides, oldest first", () => {
    expect(mergeNotes([note(2, "b")], [note(1, "a")]).map((n) => n.text)).toEqual(["a", "b"]);
  });
  it("lets the latest edit win, a deletion included", () => {
    const merged = mergeNotes([note(1, "edited", 10)], [note(1, "orig"), note(1, "gone", 20, true)]);
    expect(merged).toEqual([note(1, "gone", 20, true)]);
  });
  it("keeps two unedited notes that only share a timestamp", () => {
    expect(mergeNotes([note(1, "x")], [note(1, "y")]).length).toBe(2);
  });
  it("pushes a reading when the server lacked a note", () => {
    const out = ReadingMerger(v("r", 1, reading("r", [note(1, "a"), note(2, "b")])), v("r", 5, reading("r", [note(1, "a")])));
    expect(out.record.value?.notes.length).toBe(2);
    expect(out.pendingPush).toBe(true);
  });
});

describe("threads", () => {
  it("unions turns by id and sorts by time", () => {
    expect(mergeTurns([turn("b", 2), turn("a", 1)], [turn("a", 1), turn("c", 3)]).map((t) => t.id)).toEqual(["a", "b", "c"]);
  });
  it("raises lastTouched to the newest turn from either side", () => {
    const base: Thread = { id: "t", createdAt: 0, updatedAt: 0, deleted: false, title: "", status: "Open", lastTouched: 1, intention: "", turns: [] };
    const out = ThreadMerger(v("t", 9, { ...base, turns: [turn("a", 1)] }), v("t", 1, { ...base, turns: [turn("z", 50)] }));
    expect(out.record.value?.lastTouched).toBe(50);
    expect(out.pendingPush).toBe(true);
  });
});

describe("settings", () => {
  it("keeps device-only choices whichever side wins", () => {
    const local = { ...defaultSettings(), castingMotion: "none", vibration: false, updatedAt: 1 };
    const remote = { ...defaultSettings(), soundEffects: false, deckId: "", updatedAt: 9 };
    const out = SettingsMerger(v("self", 1, local), v("u", 9, remote)).record.value!;
    expect(out.soundEffects).toBe(false);
    expect(out.castingMotion).toBe("none");
    expect(out.vibration).toBe(false);
    expect(out.deckId).toBe(local.deckId);
  });
});

describe("attunement", () => {
  it("unions observations and drops dismissed ones unless pinned", () => {
    const obs = (text: string, pinned = false) => ({ text, firstSeen: 1, lastSeen: 1, timesSeen: 1, pinned, sourceThreads: [] });
    const local = { ...emptyAttunement(), themes: [obs("work"), obs("rest", true)], dismissed: ["rest", "work"] };
    const remote = { ...emptyAttunement(), themes: [obs("Home")] };
    const out = AttunementMerger(v("self", 5, local), v("u", 1, remote)).record.value!;
    expect(out.themes.map((o) => o.text).sort()).toEqual(["Home", "rest"]);
  });
});

describe("daily", () => {
  it("keeps the earliest cast for a day: no re-rolls", () => {
    const day = (version: number, a: number) => ({ day: "d", deleted: false, data: { a }, updatedAt: version });
    const out = DailyMerger(v("d", 2, day(2, 1)), v("d", 8, day(8, 2)));
    expect(out.record.value?.data).toEqual({ a: 1 });
    expect(out.pendingPush).toBe(true);
  });
});

describe("sameJson", () => {
  it("ignores key order, like a data class ==", () => {
    expect(sameJson({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
  });
});
