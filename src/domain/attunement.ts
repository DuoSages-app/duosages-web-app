// DuoSages Web — what the Sages learn about a seeker over time (Attunement.kt).
//
// After each reading the oracle "distils" it: themes, tensions, values, what they steer
// around, what lands. Folded in here with the same rules as the phones, so the record
// grows the same way whichever device the reading was made on.

import { ATTUNEMENT_MAX_LOOPS, MAX_RAISED, type Attunement, type Observation, type OpenLoop } from "./models";
import { mergeOpenLoops, rankObservations } from "../sync/mergers";

const STALE_AFTER_MILLIS = 120 * 24 * 60 * 60 * 1000;
const MAX_DISMISSED = 30;
const MILLIS_PER_DAY = 24 * 60 * 60 * 1000;

export interface Distillation {
  themes: string[];
  tensions: string[];
  values: string[];
  avoidances: string[];
  toneNotes: string[];
  reinforced: string[];
}

const key = (s: string) => s.trim().toLowerCase();
const isStale = (o: Observation, now: number) => !o.pinned && now - o.lastSeen > STALE_AFTER_MILLIS;

/** Every write of the attunement goes through this (AttunementRepository's stamp). */
export function pruned(a: Attunement, now: number): Attunement {
  const p = (list: Observation[]) => rankObservations(list.filter((o) => !isStale(o, now)));
  return {
    ...a,
    themes: p(a.themes),
    tensions: p(a.tensions),
    values: p(a.values),
    avoidances: p(a.avoidances),
    toneNotes: p(a.toneNotes),
    openLoops: a.openLoops.slice(-ATTUNEMENT_MAX_LOOPS),
    dismissed: a.dismissed.slice(-MAX_DISMISSED),
    raised: a.raised.slice(-MAX_RAISED),
  };
}

export const shouldDistill = (a: Attunement, readingId: string) => !!readingId && a.lastDistilledReadingId !== readingId;

export function checkInDelayFor(depth: string): number {
  return depth === "QUICK" ? 2 * MILLIS_PER_DAY : depth === "DEEP" ? 7 * MILLIS_PER_DAY : 4 * MILLIS_PER_DAY;
}

export function applyDistillation(
  a: Attunement,
  d: Distillation,
  opts: { readingId: string; practice: string; depth: string; threadId?: string; now?: number; newReading?: boolean },
): Attunement {
  const now = opts.now ?? Date.now();
  const reinforced = new Set(d.reinforced.map(key));
  const dismissed = new Set(a.dismissed);
  const origin = (opts.threadId ?? "").trim();
  const withOrigin = (o: Observation): Observation =>
    !origin || o.sourceThreads.includes(origin) ? o : { ...o, sourceThreads: [...o.sourceThreads, origin] };

  const fold = (list: Observation[], additions: string[]): Observation[] => {
    const byKey = new Map<string, Observation>();
    for (const existing of list) {
      const k = key(existing.text);
      byKey.set(k, reinforced.has(k) ? withOrigin({ ...existing, lastSeen: now, timesSeen: existing.timesSeen + 1 }) : existing);
    }
    for (const text of additions) {
      const k = key(text);
      if (!k || dismissed.has(k)) continue;
      const existing = byKey.get(k);
      byKey.set(
        k,
        existing
          ? withOrigin({ ...existing, lastSeen: now, timesSeen: reinforced.has(k) ? existing.timesSeen : existing.timesSeen + 1 })
          : { text, firstSeen: now, lastSeen: now, timesSeen: 1, pinned: false, sourceThreads: origin ? [origin] : [] },
      );
    }
    return rankObservations([...byKey.values()]);
  };

  const practice = opts.practice.trim();
  const loop: OpenLoop | null =
    practice && opts.readingId
      ? { readingId: opts.readingId, practice, issuedAt: now, checkInAfter: now + checkInDelayFor(opts.depth), closedAt: null }
      : null;

  return {
    ...a,
    themes: fold(a.themes, d.themes),
    tensions: fold(a.tensions, d.tensions),
    values: fold(a.values, d.values),
    avoidances: fold(a.avoidances, d.avoidances),
    toneNotes: fold(a.toneNotes, d.toneNotes),
    openLoops: mergeOpenLoops(a.openLoops, loop ? [loop] : []),
    lastDistilledReadingId: opts.readingId,
    lastDistilledAt: now,
    readingsSeen: opts.newReading === false ? a.readingsSeen : a.readingsSeen + 1,
  };
}

export function closeLoop(a: Attunement, readingId: string, now = Date.now()): Attunement {
  return {
    ...a,
    openLoops: a.openLoops.map((l) => (l.readingId === readingId && l.closedAt === null ? { ...l, closedAt: now } : l)),
  };
}

/** What the oracle is told it already knows, so a distillation reinforces instead of repeating. */
export function describeKnown(a: Attunement): string {
  let out = "";
  const list = (label: string, obs: Observation[]) => {
    if (!obs.length) return;
    out += `${label}: ${obs.map((o) => o.text).join("; ")}\n`;
  };
  list("themes", a.themes);
  list("tensions", a.tensions);
  list("values", a.values);
  list("avoidances", a.avoidances);
  list("tone", a.toneNotes);
  return out;
}

// ── The seeker correcting the record (Attunement.kt: edit / pin / remove / cleared) ──

export type AttunementCategory = "themes" | "tensions" | "values" | "avoidances" | "toneNotes";
export const CATEGORIES: { key: AttunementCategory; heading: string }[] = [
  { key: "themes", heading: "Themes" },
  { key: "tensions", heading: "Tensions" },
  { key: "values", heading: "What matters to them" },
  { key: "avoidances", heading: "What they steer around" },
  { key: "toneNotes", heading: "What lands" },
];

const mapIn = (a: Attunement, c: AttunementCategory, text: string, f: (o: Observation) => Observation): Attunement => ({
  ...a,
  [c]: a[c].map((o) => (key(o.text) === key(text) ? f(o) : o)),
});

/** "This is right" / "Unconfirm". A pinned observation is never dropped or reworded by the Sages. */
export const pinObservation = (a: Attunement, c: AttunementCategory, text: string, pinned: boolean, now = Date.now()) =>
  mapIn(a, c, text, (o) => ({ ...o, pinned, lastSeen: now }));

/** "This is wrong": gone, and remembered as dismissed so a later reading cannot bring it back. */
export function removeObservation(a: Attunement, c: AttunementCategory, text: string): Attunement {
  const k = key(text);
  if (!k) return a;
  return {
    ...a,
    [c]: a[c].filter((o) => key(o.text) !== k),
    dismissed: [...new Set([...a.dismissed, k])].slice(-MAX_DISMISSED),
  };
}

/** Rewording in the seeker's own words marks it as theirs (pinned). Empty removes it. */
export function editObservation(a: Attunement, c: AttunementCategory, original: string, text: string, now = Date.now()): Attunement {
  const trimmed = text.trim();
  if (!trimmed) return removeObservation(a, c, original);
  return mapIn(a, c, original, (o) => ({ ...o, text: trimmed, pinned: true, lastSeen: now }));
}

/** "Forget": every observation and open practice goes; the bookkeeping stays. */
export const cleared = (a: Attunement): Attunement => ({
  themes: [],
  tensions: [],
  values: [],
  avoidances: [],
  toneNotes: [],
  openLoops: [],
  dismissed: [],
  raised: [],
  readingsSeen: a.readingsSeen,
  lastDistilledReadingId: a.lastDistilledReadingId,
  lastDistilledAt: a.lastDistilledAt,
  updatedAt: a.updatedAt,
});
