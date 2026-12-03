// DuoSages Web — rows on the wire (the twin of cloud/supabase/Rows.kt).
//
// Column names, defaults and the tombstone shape match Kotlin exactly: the phones read
// what the web writes. Every decoder fills Kotlin's defaults, because kotlinx omits a
// field whose value is its default, so "missing" on the wire means "the default".

import type {
  Attunement,
  DailyRecord,
  Json,
  Note,
  Observation,
  OpenLoop,
  Profile,
  RaisedNudge,
  SavedReading,
  Settings,
  Thread,
  ThreadStatus,
  Turn,
} from "../domain/models";
import { DEFAULT_VOICE_ID, SPREAD_SETTING_SUGGEST, defaultSettings } from "../domain/models";

type Obj = { [key: string]: Json };
type Row = Record<string, unknown>;

const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const bool = (v: unknown, d = false): boolean => (typeof v === "boolean" ? v : d);
const nstr = (v: unknown): string | null => (typeof v === "string" ? v : null);
const nnum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = <T>(v: unknown, f: (x: unknown) => T): T[] => (Array.isArray(v) ? v.map(f) : []);
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

/** The server's microsecond timestamp, floored to whole milliseconds. */
export function isoToMillis(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  // Cut the fraction to milliseconds by truncation (never rounding up): a row may then be
  // pulled twice, which is harmless, but never skipped.
  const t = Date.parse(iso.replace(/(\.\d{3})\d+/, "$1"));
  return Number.isNaN(t) ? null : t;
}

export const millisToIso = (ms: number) => new Date(ms).toISOString();

// ── Readings ─────────────────────────────────────────────────────────────────

export const decodeNote = (v: unknown): Note => {
  const o = obj(v);
  return {
    at: num(o.at),
    label: str(o.label),
    text: str(o.text),
    editedAt: num(o.editedAt),
    deleted: bool(o.deleted),
  };
};

export function readingFromRow(r: Row): SavedReading {
  return {
    id: str(r.id),
    createdAt: num(r.created_at),
    updatedAt: num(r.client_updated_at),
    deleted: bool(r.deleted),
    question: str(r.question),
    excerpt: str(r.excerpt),
    depth: str(r.depth),
    system: str(r.system),
    cardCodes: arr(r.card_codes, (x) => str(x)),
    hex: num(r.hex, 1),
    changedHex: nnum(r.changed_hex),
    voiceId: nstr(r.voice_id),
    threadId: nstr(r.thread_id),
    threadTitle: nstr(r.thread_title),
    threadPosition: nnum(r.thread_position),
    isFollowUp: bool(r.is_follow_up),
    payload: obj(r.payload),
    notes: arr(r.notes, decodeNote),
  };
}

export function readingUpsert(userId: string, rec: SavedReading) {
  return {
    user_id: userId,
    id: rec.id,
    created_at: rec.createdAt,
    question: rec.question,
    excerpt: rec.excerpt,
    depth: rec.depth,
    system: rec.system,
    card_codes: rec.cardCodes,
    hex: rec.hex,
    changed_hex: rec.changedHex,
    voice_id: rec.voiceId,
    thread_id: rec.threadId,
    thread_title: rec.threadTitle,
    thread_position: rec.threadPosition,
    is_follow_up: rec.isFollowUp,
    payload: rec.payload,
    notes: rec.notes,
    deleted: rec.deleted,
    client_updated_at: rec.updatedAt,
  };
}

/** A tombstone carries identity and nothing more. */
export function deletedReadingUpsert(userId: string, id: string, version: number) {
  return {
    user_id: userId,
    id,
    created_at: 0,
    question: "",
    excerpt: "",
    depth: "",
    system: "",
    card_codes: [],
    hex: 1,
    changed_hex: null,
    voice_id: null,
    thread_id: null,
    thread_title: null,
    thread_position: null,
    is_follow_up: false,
    payload: {},
    notes: [],
    deleted: true,
    client_updated_at: version,
  };
}

// ── Settings ─────────────────────────────────────────────────────────────────

export function settingsFromRow(r: Row): Settings {
  const d = defaultSettings();
  return {
    ...d,
    deckId: str(r.deck_id),
    defaultSpread: str(r.default_spread, SPREAD_SETTING_SUGGEST),
    reversedCards: bool(r.reversed_cards, true),
    soundEffects: bool(r.sound_effects, true),
    dailyEnabled: bool(r.daily_enabled),
    dailyEmail: bool(r.daily_email),
    themeIsDark: r.theme === "dark" ? true : r.theme === "light" ? false : null,
    updatedAt: num(r.client_updated_at),
  };
}

export function settingsUpsert(userId: string, s: Settings) {
  return {
    user_id: userId,
    default_spread: s.defaultSpread,
    reversed_cards: s.reversedCards,
    sound_effects: s.soundEffects,
    daily_enabled: s.dailyEnabled,
    daily_email: s.dailyEmail,
    theme: s.themeIsDark === null ? null : s.themeIsDark ? "dark" : "light",
    deck_id: s.deckId.trim() ? s.deckId : null,
    client_updated_at: s.updatedAt,
  };
}

// ── Profile ──────────────────────────────────────────────────────────────────

export function profileFromRow(r: Row, email: string): Profile {
  return {
    displayName: str(r.display_name),
    email,
    birthDate: nstr(r.birth_date),
    statedAge: nnum(r.stated_age),
    intents: arr(r.intents, (x) => str(x)),
    readingDepth: str(r.reading_depth, "DEEP"),
    preferredVoice: str(r.preferred_voice, DEFAULT_VOICE_ID),
    profileVersion: num(r.profile_version),
    updatedAt: num(r.client_updated_at),
  };
}

export function profileUpsert(userId: string, p: Profile) {
  return {
    user_id: userId,
    display_name: p.displayName,
    birth_date: p.birthDate?.trim() ? p.birthDate : null,
    stated_age: p.statedAge,
    intents: p.intents,
    reading_depth: p.readingDepth,
    preferred_voice: p.preferredVoice,
    profile_version: p.profileVersion,
    client_updated_at: p.updatedAt,
  };
}

// ── Threads ──────────────────────────────────────────────────────────────────

const STATUS: Record<string, ThreadStatus> = { open: "Open", resting: "Resting", closed: "Closed" };

export function decodeTurn(v: unknown): Turn {
  const o = obj(v);
  return {
    ...o,
    id: str(o.id),
    at: num(o.at),
    kind: str(o.kind, "Seeker"),
    text: str(o.text),
    readingId: nstr(o.readingId),
    aboutReadingId: nstr(o.aboutReadingId),
    safety: nstr(o.safety),
    help: nstr(o.help),
    suggested: bool(o.suggested),
  };
}

export function threadFromRow(r: Row): Thread {
  return {
    id: str(r.id),
    createdAt: num(r.created_at),
    updatedAt: num(r.client_updated_at),
    deleted: bool(r.deleted),
    title: str(r.title),
    status: STATUS[str(r.status, "open").toLowerCase()] ?? "Open",
    lastTouched: num(r.last_touched),
    intention: str(r.intention),
    turns: arr(obj(r.payload).turns, decodeTurn),
  };
}

export function threadUpsert(userId: string, t: Thread) {
  return {
    user_id: userId,
    id: t.id,
    created_at: t.createdAt,
    title: t.title,
    status: t.status.toLowerCase(),
    last_touched: t.lastTouched,
    intention: t.intention,
    payload: { turns: t.turns },
    deleted: t.deleted,
    client_updated_at: t.updatedAt,
  };
}

export function deletedThreadUpsert(userId: string, id: string, version: number) {
  return {
    user_id: userId,
    id,
    created_at: 0,
    title: "",
    status: "open",
    last_touched: 0,
    intention: "",
    payload: { turns: [] },
    deleted: true,
    client_updated_at: version,
  };
}

// ── Attunement ───────────────────────────────────────────────────────────────

const decodeObservation = (v: unknown): Observation => {
  const o = obj(v);
  return {
    text: str(o.text),
    firstSeen: num(o.firstSeen),
    lastSeen: num(o.lastSeen),
    timesSeen: num(o.timesSeen, 1),
    pinned: bool(o.pinned),
    sourceThreads: arr(o.sourceThreads, (x) => str(x)),
  };
};

const decodeLoop = (v: unknown): OpenLoop => {
  const o = obj(v);
  return {
    readingId: str(o.readingId),
    practice: str(o.practice),
    issuedAt: num(o.issuedAt),
    checkInAfter: num(o.checkInAfter),
    closedAt: nnum(o.closedAt),
  };
};

const decodeRaised = (v: unknown): RaisedNudge => {
  const o = obj(v);
  return { key: str(o.key), kind: str(o.kind, "LoopCheckIn"), raisedAt: num(o.raisedAt), threadId: str(o.threadId) };
};

export function attunementFromRow(r: Row): Attunement {
  const p = obj(r.payload);
  return {
    themes: arr(p.themes, decodeObservation),
    tensions: arr(p.tensions, decodeObservation),
    values: arr(p.values, decodeObservation),
    avoidances: arr(p.avoidances, decodeObservation),
    toneNotes: arr(p.toneNotes, decodeObservation),
    openLoops: arr(p.openLoops, decodeLoop),
    dismissed: arr(p.dismissed, (x) => str(x)),
    raised: arr(p.raised, decodeRaised),
    lastDistilledReadingId: nstr(r.last_distilled_reading_id),
    lastDistilledAt: num(r.last_distilled_at),
    readingsSeen: num(r.readings_seen),
    updatedAt: num(r.client_updated_at),
  };
}

export function attunementUpsert(userId: string, a: Attunement) {
  return {
    user_id: userId,
    payload: {
      themes: a.themes,
      tensions: a.tensions,
      values: a.values,
      avoidances: a.avoidances,
      toneNotes: a.toneNotes,
      openLoops: a.openLoops,
      dismissed: a.dismissed,
      raised: a.raised,
    },
    last_distilled_reading_id: a.lastDistilledReadingId,
    last_distilled_at: a.lastDistilledAt,
    readings_seen: a.readingsSeen,
    client_updated_at: a.updatedAt,
  };
}

// ── Daily ────────────────────────────────────────────────────────────────────

export function dailyFromRow(r: Row): DailyRecord {
  return {
    day: str(r.day),
    data: obj(r.payload),
    deleted: bool(r.deleted),
    updatedAt: num(r.client_updated_at),
  };
}

export function dailyUpsert(userId: string, d: DailyRecord) {
  return {
    user_id: userId,
    day: d.day,
    payload: d.data,
    deleted: d.deleted,
    client_updated_at: d.updatedAt,
  };
}
