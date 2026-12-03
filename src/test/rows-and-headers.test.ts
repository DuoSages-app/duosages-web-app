import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "../../security/headers";
import { isoToMillis, readingFromRow, readingUpsert, settingsFromRow, settingsUpsert, threadFromRow, threadUpsert } from "../cloud/rows";
import { trimTrailingTimestampGroup } from "../cloud/mirrors";

describe("wire rows", () => {
  it("floors microsecond timestamps instead of rounding up", () => {
    expect(isoToMillis("2026-10-01T12:00:00.123999+00:00")).toBe(Date.parse("2026-10-01T12:00:00.123Z"));
  });

  it("round-trips a reading payload it does not understand, untouched", () => {
    const row = {
      id: "r1",
      created_at: 5,
      question: "q",
      payload: { cards: [{ code: "major-10", reversed: true, futureField: 1 }], synthesis: { both: "x" } },
      notes: [{ at: 1, text: "n" }],
      client_updated_at: 9,
      updated_at: "2026-10-01T00:00:00Z",
    };
    const up = readingUpsert("u", readingFromRow(row));
    expect(up.payload).toEqual(row.payload);
    expect(up.client_updated_at).toBe(9);
    expect(up.notes[0]).toEqual({ at: 1, label: "", text: "n", editedAt: 0, deleted: false });
  });

  it("fills Kotlin's omitted defaults on thread turns and keeps extra fields", () => {
    const t = threadFromRow({ id: "t", status: "resting", payload: { turns: [{ id: "a", text: "hi", extra: 7 }] } });
    expect(t.status).toBe("Resting");
    expect(t.turns[0]?.kind).toBe("Seeker");
    expect(t.turns[0]?.extra).toBe(7);
    expect(threadUpsert("u", t).status).toBe("resting");
  });

  it("maps theme and blank deck the way the phones do", () => {
    const s = settingsFromRow({ theme: "dark", deck_id: null });
    expect(s.themeIsDark).toBe(true);
    expect(settingsUpsert("u", { ...s, deckId: "  " }).deck_id).toBeNull();
    expect(settingsUpsert("u", { ...s, themeIsDark: null }).theme).toBeNull();
  });

  it("leaves a same-timestamp group for the next page", () => {
    const rows = ["1", "2", "3", "3"];
    expect(trimTrailingTimestampGroup(rows, true, (r) => r)).toEqual(["1", "2"]);
    expect(trimTrailingTimestampGroup(rows, false, (r) => r)).toEqual(rows);
    expect(trimTrailingTimestampGroup(["3", "3"], true, (r) => r)).toEqual(["3", "3"]);
  });
});

describe("security headers", () => {
  it("vercel.json carries exactly the headers the build emits", () => {
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    const all = vercel.headers.find((h) => h.source === "/(.*)")!;
    expect(Object.fromEntries(all.headers.map((h) => [h.key, h.value]))).toEqual(SECURITY_HEADERS);
  });

  it("allows no inline script, no eval and no third-party script host", () => {
    const csp = SECURITY_HEADERS["Content-Security-Policy"]!;
    const script = csp.split(";").find((d) => d.trim().startsWith("script-src"))!;
    expect(script.trim()).toBe("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("require-trusted-types-for 'script'");
  });
});
