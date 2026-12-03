import { describe, expect, it } from "vitest";
import {
  ARCHIVE_FORMAT,
  buildArchive,
  describeOutcome,
  fromArchiveReading,
  mergedAttunement,
  newerThan,
  parseArchive,
  summarise,
  toArchiveReading,
} from "../domain/archive";
import { deleteConfirmation } from "../cloud/account";
import { defaultSettings, emptyAttunement, emptyProfile, type SavedReading, type Thread } from "../domain/models";
import type { StoredRecord } from "../store/db";

const reading = (id: string, extra: Partial<SavedReading> = {}): SavedReading => ({
  id,
  createdAt: Date.parse("2026-11-02T09:00:00Z"),
  updatedAt: 0,
  deleted: false,
  depth: "DEEP",
  system: "both",
  question: "Should I move?",
  excerpt: "Yes, slowly.",
  cardCodes: ["m00"],
  hex: 11,
  changedHex: null,
  voiceId: null,
  threadId: "th-1",
  threadTitle: "Moving",
  threadPosition: 0,
  isFollowUp: false,
  notes: [{ at: 5, label: "NOTE", text: "Went to see it", editedAt: 0, deleted: false }],
  payload: { cards: [{ code: "m00" }], synthesis: { answer: "Yes" }, deckId: "baroque", futureField: "kept" },
  ...extra,
});

const stored = <T,>(key: string, value: T | null, version: number): StoredRecord<T> => ({
  collection: "readings",
  key,
  version,
  deleted: value === null,
  value,
  pending: 0,
});

const thread = (id: string, updatedAt: number): Thread => ({
  id,
  createdAt: 1,
  updatedAt,
  deleted: false,
  title: "Moving",
  status: "Open",
  lastTouched: 1,
  intention: "",
  turns: [],
});

describe("archive (Archive.kt)", () => {
  it("writes a reading in the phones' shape: payload fields on top, dates filled in", () => {
    const out = toArchiveReading(stored("r-1", reading("r-1"), 42));
    expect(out.cards).toEqual([{ code: "m00" }]);
    expect(out.deckId).toBe("baroque");
    expect(out.updatedAt).toBe(42);
    expect(out.payload).toBeUndefined();
    expect(typeof out.date).toBe("string");
    expect(typeof out.fullDate).toBe("string");
  });

  it("round-trips a reading exactly, including fields it doesn't know", () => {
    const back = fromArchiveReading(toArchiveReading(stored("r-1", reading("r-1"), 42)));
    expect(back).toEqual({ ...reading("r-1"), updatedAt: 42 });
  });

  it("keeps deletions as tombstones, so an old backup can't resurrect them", () => {
    const out = toArchiveReading(stored<SavedReading>("r-9", null, 77));
    expect(out).toEqual({ id: "r-9", createdAt: 0, updatedAt: 77, deleted: true });
    expect(fromArchiveReading(out).deleted).toBe(true);
  });

  it("opens its own export and summarises it", () => {
    const a = buildArchive({
      profile: { ...emptyProfile(), displayName: "Kai", updatedAt: 3 },
      settings: defaultSettings(),
      attunement: { ...emptyAttunement(), themes: [{ text: "home", firstSeen: 1, lastSeen: 1, timesSeen: 2, pinned: false, sourceThreads: [] }] },
      readings: [stored("r-1", reading("r-1"), 10), stored<SavedReading>("r-2", null, 11)],
      threads: [stored("th-1", thread("th-1", 5), 5)],
      now: 1000,
    });
    const parsed = parseArchive(JSON.stringify(a));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const sum = summarise(parsed.archive);
    expect(sum).toMatchObject({ exportedAt: 1000, readings: 1, notes: 1, threads: 1, observations: 1, hasPreferences: true });
    expect(sum.available).toEqual(["Readings", "Threads", "Observations", "Preferences"]);
  });

  it("refuses a file that isn't ours, even one that is valid JSON", () => {
    expect(parseArchive("not json")).toEqual({ ok: false, message: "That file isn't a DuoSages export." });
    expect(parseArchive('{"hello":"world"}')).toEqual({ ok: false, message: "That file isn't a DuoSages export." });
  });

  it("refuses an export from a newer app rather than drop what it can't read", () => {
    const r = parseArchive(JSON.stringify({ format: ARCHIVE_FORMAT, version: 2 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/newer version/);
  });

  it("newer wins per record; unknown records are added", () => {
    const here = new Map([
      ["a", 10],
      ["b", 50],
    ]);
    const m = newerThan(
      [
        { id: "a", updatedAt: 20 },
        { id: "b", updatedAt: 40 },
        { id: "c", updatedAt: 1 },
      ],
      (id) => here.get(id),
    );
    expect(m.write.map((x) => x.id)).toEqual(["a", "c"]);
    expect(m.added).toBe(1);
    expect(m.updated).toBe(1);
  });

  it("unions observations, and re-importing your own export changes nothing", () => {
    const o = (text: string, pinned = false) => ({ text, firstSeen: 1, lastSeen: 1, timesSeen: 1, pinned, sourceThreads: [] });
    const current = { ...emptyAttunement(), themes: [o("work")] };
    const merged = mergedAttunement(current, { ...emptyAttunement(), themes: [o("Home", true)] });
    expect(merged?.themes.map((x) => x.text).sort()).toEqual(["Home", "work"]);
    expect(mergedAttunement(current, current)).toBeNull();
  });

  it("says what happened, in the phones' words", () => {
    const none = { readingsAdded: 0, readingsUpdated: 0, threadsAdded: 0, threadsUpdated: 0, observationsImported: false, preferencesImported: false };
    expect(describeOutcome(none, true)).toMatch(/already here/);
    expect(describeOutcome({ ...none, readingsAdded: 2, threadsUpdated: 1, observationsImported: true }, true)).toBe(
      "2 new readings, 1 session updated and what the Sages had noticed. It's syncing to your account now, so it'll reach your other devices too.",
    );
  });
});

describe("delete confirmation (DeleteConfirmation.kt)", () => {
  it("asks for the email, matched without regard to case or spaces", () => {
    const c = deleteConfirmation("Kai@Example.com");
    expect(c.matches(" kai@example.com ")).toBe(true);
    expect(c.matches("kai@example.co")).toBe(false);
    expect(c.instruction).toContain("Kai@Example.com");
  });
  it("asks for DELETE when the email is a hidden Apple address", () => {
    const c = deleteConfirmation("x1@privaterelay.appleid.com");
    expect(c.phrase).toBe("DELETE");
    expect(c.matches("delete")).toBe(true);
  });
  it("never matches an empty phrase", () => {
    expect(deleteConfirmation("").matches("")).toBe(false);
  });
});

describe("bulk local writes (putAll)", () => {
  it("stamps every record newer than the one it replaces, queues it, and leaves tombstones", async () => {
    const { IDBFactory } = await import("fake-indexeddb");
    globalThis.indexedDB = new IDBFactory();
    const { KeyedCollection } = await import("../store/collection");
    let writes = 0;
    const c = new KeyedCollection<{ id: string; updatedAt: number }>("bulk-test", () => writes++);
    await c.put("a", { id: "a", updatedAt: Date.now() + 60_000 });
    const before = c.entries.get().get("a")?.version ?? 0;
    await c.putAll([
      { key: "a", value: null },
      { key: "b", value: { id: "b", updatedAt: 1 } },
    ]);
    const a = c.entries.get().get("a");
    const b = c.entries.get().get("b");
    expect(a?.deleted).toBe(true);
    expect(a?.version).toBeGreaterThan(before);
    expect(b?.pending).toBe(1);
    expect(b?.value?.updatedAt).toBe(b?.version);
    expect(writes).toBe(2);
  });
});
