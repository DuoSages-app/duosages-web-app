// DuoSages Web — conflict resolution, rule for rule with sync/Mergers.kt.
//
// Read the Kotlin file for the reasoning behind each rule; the comments here only say
// what each one does. These run on the same rows the phones merge, so a rule that
// differs here makes two devices disagree for ever.

import type { Versioned } from "../cloud/types";
import {
  ATTUNEMENT_MAX_LOOPS,
  ATTUNEMENT_MAX_PER_LIST,
  MAX_RAISED,
  THREAD_MAX_TURNS,
  adoptSettings,
  type Attunement,
  type DailyRecord,
  type Note,
  type Observation,
  type OpenLoop,
  type Profile,
  type RaisedNudge,
  type SavedReading,
  type Settings,
  type Thread,
  type Turn,
} from "../domain/models";

export interface MergeOutcome<T> {
  record: Versioned<T>;
  /** True when the local side won and the server still has to hear about it. */
  pendingPush: boolean;
}

export type Merger<T> = (local: Versioned<T>, remote: Versioned<T>) => MergeOutcome<T>;

/** Last-write-wins on the device clock; a delete beats any edit; ties go to the server. */
export function lastWriteWins<T>(local: Versioned<T>, remote: Versioned<T>): MergeOutcome<T> {
  if (local.deleted) return { record: local, pendingPush: !remote.deleted };
  if (remote.deleted) return { record: remote, pendingPush: false };
  if (local.version > remote.version) return { record: local, pendingPush: true };
  return { record: remote, pendingPush: false };
}

/** Structural equality, as Kotlin's data-class `==`: key order does not matter. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}
export const sameJson = (a: unknown, b: unknown) => canonical(a) === canonical(b);

// ── Readings ─────────────────────────────────────────────────────────────────

/** Union by `at`; the latest edit (a deletion included) wins; unedited keep (at, text) union. */
export function mergeNotes(local: Note[], remote: Note[]): Note[] {
  if (local.length === 0) return remote;
  if (remote.length === 0) return local;
  const groups = new Map<number, Note[]>();
  for (const n of [...local, ...remote]) {
    const g = groups.get(n.at);
    if (g) g.push(n);
    else groups.set(n.at, [n]);
  }
  const out: Note[] = [];
  for (const group of groups.values()) {
    let latest: Note | null = null;
    for (const n of group) if (n.editedAt > 0 && (!latest || n.editedAt > latest.editedAt)) latest = n;
    if (latest) {
      out.push(latest);
    } else {
      const seen = new Set<string>();
      for (const n of group) if (!seen.has(n.text)) (seen.add(n.text), out.push(n));
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export const ReadingMerger: Merger<SavedReading> = (local, remote) => {
  const base = lastWriteWins(local, remote);
  if (base.record.deleted || !local.value || !remote.value || !base.record.value) return base;
  const notes = mergeNotes(local.value.notes, remote.value.notes);
  return {
    record: { ...base.record, value: { ...base.record.value, notes } },
    pendingPush: base.pendingPush || notes.length > remote.value.notes.length,
  };
};

// ── Settings & profile ───────────────────────────────────────────────────────

export const SettingsMerger: Merger<Settings> = (local, remote) => {
  const outcome = lastWriteWins(local, remote);
  if (!outcome.record.value || !local.value) return outcome;
  return { ...outcome, record: { ...outcome.record, value: adoptSettings(outcome.record.value, local.value) } };
};

export const ProfileMerger: Merger<Profile> = (local, remote) => {
  const outcome = lastWriteWins(local, remote);
  const winner = outcome.record.value;
  if (!winner) return outcome;
  const email = local.value?.email.trim() ? local.value.email : winner.email;
  return { ...outcome, record: { ...outcome.record, value: { ...winner, email } } };
};

// ── Threads ──────────────────────────────────────────────────────────────────

export function mergeTurns(local: Turn[], remote: Turn[]): Turn[] {
  if (local.length === 0) return remote;
  if (remote.length === 0) return local;
  const byId = new Map<string, Turn>();
  for (const t of [...local, ...remote]) {
    const key = t.id || `${t.at}:${t.kind}:${t.text.slice(0, 40)}`;
    if (!byId.has(key)) byId.set(key, t);
  }
  const sorted = [...byId.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sorted.slice(-THREAD_MAX_TURNS);
}

export const ThreadMerger: Merger<Thread> = (local, remote) => {
  const base = lastWriteWins(local, remote);
  const l = local.value;
  const r = remote.value;
  const winner = base.record.value;
  if (base.record.deleted || !l || !r || !winner) return base;
  const turns = mergeTurns(l.turns, r.turns);
  const next: Thread = {
    ...winner,
    turns,
    lastTouched: Math.max(l.lastTouched, r.lastTouched, turns[turns.length - 1]?.at ?? 0),
  };
  return { record: { ...base.record, value: next }, pendingPush: base.pendingPush || !sameJson(next, r) };
};

// ── Attunement ───────────────────────────────────────────────────────────────

const norm = (s: string) => s.trim().toLowerCase();

export function rankObservations(list: Observation[]): Observation[] {
  return [...list]
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        b.timesSeen - a.timesSeen ||
        b.lastSeen - a.lastSeen ||
        (a.text < b.text ? -1 : a.text > b.text ? 1 : 0),
    )
    .slice(0, ATTUNEMENT_MAX_PER_LIST);
}

export function mergeObservations(local: Observation[], remote: Observation[]): Observation[] {
  if (local.length === 0) return rankObservations(remote);
  if (remote.length === 0) return rankObservations(local);
  const byText = new Map<string, Observation>();
  for (const incoming of [...local, ...remote]) {
    const key = norm(incoming.text);
    if (!key) continue;
    const existing = byText.get(key);
    byText.set(
      key,
      existing
        ? {
            ...existing,
            text: incoming.pinned && !existing.pinned ? incoming.text : existing.text,
            firstSeen: Math.min(existing.firstSeen, incoming.firstSeen),
            lastSeen: Math.max(existing.lastSeen, incoming.lastSeen),
            timesSeen: Math.max(existing.timesSeen, incoming.timesSeen),
            pinned: existing.pinned || incoming.pinned,
            sourceThreads: [...new Set([...existing.sourceThreads, ...incoming.sourceThreads])],
          }
        : incoming,
    );
  }
  return rankObservations([...byText.values()]);
}

export function mergeOpenLoops(local: OpenLoop[], remote: OpenLoop[]): OpenLoop[] {
  if (local.length === 0) return remote;
  if (remote.length === 0) return local;
  const byReading = new Map<string, OpenLoop>();
  for (const incoming of [...local, ...remote]) {
    const existing = byReading.get(incoming.readingId);
    byReading.set(
      incoming.readingId,
      existing
        ? {
            ...existing,
            closedAt: existing.closedAt ?? incoming.closedAt,
            checkInAfter: Math.min(existing.checkInAfter, incoming.checkInAfter),
          }
        : incoming,
    );
  }
  return [...byReading.values()].sort((a, b) => a.issuedAt - b.issuedAt).slice(-ATTUNEMENT_MAX_LOOPS);
}

export function mergeRaised(local: RaisedNudge[], remote: RaisedNudge[]): RaisedNudge[] {
  if (local.length === 0) return remote;
  if (remote.length === 0) return local;
  const byKey = new Map<string, RaisedNudge>();
  for (const entry of [...local, ...remote]) {
    if (!entry.key) continue;
    const existing = byKey.get(entry.key);
    if (!existing || entry.raisedAt < existing.raisedAt) byKey.set(entry.key, entry);
  }
  return [...byKey.values()].sort((a, b) => a.raisedAt - b.raisedAt).slice(-MAX_RAISED);
}

export function withoutDismissed(a: Attunement): Attunement {
  if (a.dismissed.length === 0) return a;
  const keys = new Set(a.dismissed);
  const f = (list: Observation[]) => list.filter((o) => o.pinned || !keys.has(norm(o.text)));
  return {
    ...a,
    themes: f(a.themes),
    tensions: f(a.tensions),
    values: f(a.values),
    avoidances: f(a.avoidances),
    toneNotes: f(a.toneNotes),
  };
}

export const AttunementMerger: Merger<Attunement> = (local, remote) => {
  const outcome = lastWriteWins(local, remote);
  const l = local.value;
  const r = remote.value;
  const winner = outcome.record.value;
  if (outcome.record.deleted || !l || !r || !winner) return outcome;
  const merged = withoutDismissed({
    ...winner,
    themes: mergeObservations(l.themes, r.themes),
    tensions: mergeObservations(l.tensions, r.tensions),
    values: mergeObservations(l.values, r.values),
    avoidances: mergeObservations(l.avoidances, r.avoidances),
    toneNotes: mergeObservations(l.toneNotes, r.toneNotes),
    openLoops: mergeOpenLoops(l.openLoops, r.openLoops),
    dismissed: [...new Set([...l.dismissed, ...r.dismissed])],
    raised: mergeRaised(l.raised, r.raised),
    readingsSeen: Math.max(l.readingsSeen, r.readingsSeen),
  });
  return {
    record: { ...outcome.record, value: merged },
    pendingPush: outcome.pendingPush || !sameJson(merged, r),
  };
};

// ── Daily ────────────────────────────────────────────────────────────────────

/** The earliest cast wins: a daily draw is received once, never re-rolled. */
export const DailyMerger: Merger<DailyRecord> = (local, remote) => {
  if (local.deleted) return { record: local, pendingPush: !remote.deleted };
  if (remote.deleted) return { record: remote, pendingPush: false };
  if (local.version < remote.version) return { record: local, pendingPush: true };
  return { record: remote, pendingPush: false };
};
