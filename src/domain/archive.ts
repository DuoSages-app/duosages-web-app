// DuoSages Web — taking your things out and putting them back (domain/Archive.kt).
//
// The file is the phones' archive exactly: format "duosages.archive", version 1, readings in
// Kotlin's SavedReading shape (the payload fields at the top level), threads as they are.
// An export from the web opens on a phone and the other way round.
//
// The daily draw is left out on purpose, as on the phones: nobody wants last month's daily
// card back, and the first draw of a day is fixed.

import type { StoredRecord } from "../store/db";
import { mergeObservations, sameJson } from "../sync/mergers";
import { decodeTurn } from "../cloud/rows";
import { fmtFullDateApp, fmtShortDateApp } from "./dates";
import type { Attunement, Json, Profile, SavedReading, Settings, Thread } from "./models";

export const ARCHIVE_FORMAT = "duosages.archive";
export const ARCHIVE_VERSION = 1;

type Obj = { [key: string]: Json };

export interface DuoSagesArchive {
  format: string;
  version: number;
  exportedAt: number;
  profile: Profile | null;
  settings: Settings | null;
  attunement: Attunement | null;
  /** Kotlin SavedReading objects, tombstones included. */
  readings: Obj[];
  threads: Thread[];
}

export type ArchivePart = "Readings" | "Threads" | "Observations" | "Preferences";

export const ARCHIVE_PARTS: { part: ArchivePart; label: string; sub?: string }[] = [
  { part: "Readings", label: "Readings" },
  { part: "Threads", label: "Sessions" },
  { part: "Observations", label: "What the Sages notice" },
  { part: "Preferences", label: "Profile & preferences", sub: "Your name, voice, spread and reading settings" },
];

// ── Reading shape: the web keeps payload fields in `payload`, the archive keeps them on top ──

/** SavedReading's own fields; anything else on an archived reading belongs to the payload. */
const READING_FIELDS = new Set([
  "id", "createdAt", "updatedAt", "deleted", "date", "fullDate", "depth", "system", "question", "excerpt",
  "cardCodes", "hex", "changedHex", "voiceId", "threadId", "threadTitle", "threadPosition", "isFollowUp", "notes",
]);

export function toArchiveReading(rec: StoredRecord<SavedReading>): Obj {
  const r = rec.value;
  if (rec.deleted || !r) return { id: rec.key, createdAt: 0, updatedAt: rec.version, deleted: true };
  return {
    ...r.payload,
    id: r.id,
    createdAt: r.createdAt,
    updatedAt: rec.version,
    deleted: false,
    date: fmtShortDateApp(r.createdAt),
    fullDate: fmtFullDateApp(r.createdAt),
    depth: r.depth,
    system: r.system,
    question: r.question,
    excerpt: r.excerpt,
    cardCodes: r.cardCodes,
    hex: r.hex,
    changedHex: r.changedHex,
    voiceId: r.voiceId,
    threadId: r.threadId,
    threadTitle: r.threadTitle,
    threadPosition: r.threadPosition,
    isFollowUp: r.isFollowUp,
    notes: r.notes as unknown as Json,
  };
}

const str = (v: Json | undefined, d = "") => (typeof v === "string" ? v : d);
const nstr = (v: Json | undefined) => (typeof v === "string" ? v : null);
const num = (v: Json | undefined, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const nnum = (v: Json | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export function fromArchiveReading(o: Obj): SavedReading {
  const payload: Obj = {};
  for (const [k, v] of Object.entries(o)) if (!READING_FIELDS.has(k) && v !== null) payload[k] = v;
  return {
    id: str(o.id),
    createdAt: num(o.createdAt),
    updatedAt: num(o.updatedAt),
    deleted: o.deleted === true,
    depth: str(o.depth),
    system: str(o.system),
    question: str(o.question),
    excerpt: str(o.excerpt),
    cardCodes: Array.isArray(o.cardCodes) ? o.cardCodes.filter((c): c is string => typeof c === "string") : [],
    hex: num(o.hex, 1),
    changedHex: nnum(o.changedHex),
    voiceId: nstr(o.voiceId),
    threadId: nstr(o.threadId),
    threadTitle: nstr(o.threadTitle),
    threadPosition: nnum(o.threadPosition),
    isFollowUp: o.isFollowUp === true,
    notes: (Array.isArray(o.notes) ? o.notes.filter(isObj) : []).map((n) => ({
      at: num(n.at),
      label: str(n.label),
      text: str(n.text),
      editedAt: num(n.editedAt),
      deleted: n.deleted === true,
    })),
    payload,
  };
}

function threadFromArchive(o: Obj): Thread {
  const status = str(o.status, "Open");
  return {
    id: str(o.id),
    createdAt: num(o.createdAt),
    updatedAt: num(o.updatedAt),
    deleted: o.deleted === true,
    title: str(o.title),
    status: status === "Resting" || status === "Closed" ? status : "Open",
    lastTouched: num(o.lastTouched),
    intention: str(o.intention),
    turns: Array.isArray(o.turns) ? o.turns.map(decodeTurn) : [],
  };
}

// ── Reading and writing the file ────────────────────────────────────────────

export function buildArchive(parts: {
  profile: Profile;
  settings: Settings;
  attunement: Attunement;
  readings: Iterable<StoredRecord<SavedReading>>;
  threads: Iterable<StoredRecord<Thread>>;
  now?: number;
}): DuoSagesArchive {
  return {
    format: ARCHIVE_FORMAT,
    version: ARCHIVE_VERSION,
    exportedAt: parts.now ?? Date.now(),
    profile: parts.profile,
    settings: parts.settings,
    attunement: parts.attunement,
    readings: [...parts.readings].map(toArchiveReading),
    threads: [...parts.threads].map((rec) =>
      rec.deleted || !rec.value
        ? ({ id: rec.key, createdAt: 0, updatedAt: rec.version, deleted: true, title: "", status: "Open", lastTouched: 0, intention: "", turns: [] } satisfies Thread)
        : { ...rec.value, updatedAt: rec.version },
    ),
  };
}

export const archiveFileName = (at = Date.now()) => {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, "0");
  return `duosages-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
};

export type ParsedArchive = { ok: true; archive: DuoSagesArchive } | { ok: false; message: string };

const NOT_OURS = "That file isn't a DuoSages export.";

/** Refuses what isn't ours, and what a newer app wrote (it may hold fields we'd drop). */
export function parseArchive(text: string): ParsedArchive {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, message: NOT_OURS };
  }
  if (!isObj(raw) || raw.format !== ARCHIVE_FORMAT) return { ok: false, message: NOT_OURS };
  const version = num(raw.version, ARCHIVE_VERSION);
  if (version > ARCHIVE_VERSION)
    return { ok: false, message: "That export was made by a newer version of DuoSages. Update the app, then try again." };
  return {
    ok: true,
    archive: {
      format: ARCHIVE_FORMAT,
      version,
      exportedAt: num(raw.exportedAt),
      profile: isObj(raw.profile) ? (raw.profile as unknown as Profile) : null,
      settings: isObj(raw.settings) ? (raw.settings as unknown as Settings) : null,
      attunement: isObj(raw.attunement) ? (raw.attunement as unknown as Attunement) : null,
      readings: Array.isArray(raw.readings) ? raw.readings.filter(isObj).filter((r) => typeof r.id === "string" && r.id) : [],
      threads: Array.isArray(raw.threads)
        ? raw.threads.filter(isObj).filter((t) => typeof t.id === "string" && t.id).map(threadFromArchive)
        : [],
    },
  };
}

const OBS_KEYS = ["themes", "tensions", "values", "avoidances", "toneNotes"] as const;

export interface ArchiveSummary {
  exportedAt: number;
  readings: number;
  notes: number;
  threads: number;
  observations: number;
  hasPreferences: boolean;
  available: ArchivePart[];
}

export function summarise(a: DuoSagesArchive): ArchiveSummary {
  const readings = a.readings.filter((r) => r.deleted !== true).length;
  const notes = a.readings.reduce(
    (n, r) => n + (r.deleted === true || !Array.isArray(r.notes) ? 0 : r.notes.filter((x) => isObj(x) && x.deleted !== true).length),
    0,
  );
  const threads = a.threads.filter((t) => !t.deleted).length;
  const observations = a.attunement ? OBS_KEYS.reduce((n, k) => n + (Array.isArray(a.attunement?.[k]) ? a.attunement[k].length : 0), 0) : 0;
  const hasPreferences = a.profile !== null || a.settings !== null;
  const available: ArchivePart[] = [];
  if (readings > 0) available.push("Readings");
  if (threads > 0) available.push("Threads");
  if (observations > 0) available.push("Observations");
  if (hasPreferences) available.push("Preferences");
  return { exportedAt: a.exportedAt, readings, notes, threads, observations, hasPreferences, available };
}

// ── Merging an archive into what is here ────────────────────────────────────

/**
 * Newer wins, per record: a record this device has never seen is added; one it has is
 * replaced only by a newer copy, so yesterday's note survives last week's backup.
 */
export function newerThan<T extends { id: string; updatedAt: number }>(
  incoming: T[],
  versionHere: (id: string) => number | undefined,
): { write: T[]; added: number; updated: number } {
  const write = incoming.filter((c) => {
    const v = versionHere(c.id);
    return v === undefined || c.updatedAt > v;
  });
  const added = write.filter((c) => versionHere(c.id) === undefined).length;
  return { write, added, updated: write.length - added };
}

/** Observations are unioned, as sync unions them, never replaced. Null when nothing changes. */
export function mergedAttunement(current: Attunement, incoming: Attunement): Attunement | null {
  const merged: Attunement = { ...current };
  for (const k of OBS_KEYS) merged[k] = mergeObservations(current[k], Array.isArray(incoming[k]) ? incoming[k] : []);
  merged.dismissed = [...new Set([...current.dismissed, ...(Array.isArray(incoming.dismissed) ? incoming.dismissed : [])])];
  return sameJson(merged, current) ? null : merged;
}

export interface ImportOutcome {
  readingsAdded: number;
  readingsUpdated: number;
  threadsAdded: number;
  threadsUpdated: number;
  observationsImported: boolean;
  preferencesImported: boolean;
}

export const changedAnything = (o: ImportOutcome) =>
  o.readingsAdded + o.readingsUpdated + o.threadsAdded + o.threadsUpdated > 0 || o.observationsImported || o.preferencesImported;

const plural = (n: number) => (n === 1 ? "" : "s");

/** Says what actually happened, in the order someone cares about it (DataTransferScreen.kt). */
export function describeOutcome(o: ImportOutcome, signedIn: boolean): string {
  if (!changedAnything(o)) return "Everything in that file was already here, and nothing in it was newer than what's on this device.";
  const parts: string[] = [];
  if (o.readingsAdded > 0) parts.push(`${o.readingsAdded} new reading${plural(o.readingsAdded)}`);
  if (o.readingsUpdated > 0) parts.push(`${o.readingsUpdated} reading${plural(o.readingsUpdated)} updated`);
  if (o.threadsAdded > 0) parts.push(`${o.threadsAdded} new session${plural(o.threadsAdded)}`);
  if (o.threadsUpdated > 0) parts.push(`${o.threadsUpdated} session${plural(o.threadsUpdated)} updated`);
  if (o.observationsImported) parts.push("what the Sages had noticed");
  if (o.preferencesImported) parts.push("your profile and preferences");
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : (parts[0] ?? "");
  const after = signedIn
    ? " It's syncing to your account now, so it'll reach your other devices too."
    : " It's on this device. Sign in and it will sync to your account.";
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}.${after}`;
}

/** The line under each part when choosing what to bring in. */
export function partDetail(part: ArchivePart, s: ArchiveSummary): string {
  switch (part) {
    case "Readings":
      return `${s.readings} reading${plural(s.readings)}${s.notes > 0 ? `, ${s.notes} note${plural(s.notes)}` : ""}`;
    case "Threads":
      return `${s.threads} session${plural(s.threads)}, with everything said in them`;
    case "Observations":
      return `${s.observations} observation${plural(s.observations)}`;
    case "Preferences":
      return "Your name, voice, spread and reading settings";
  }
}
