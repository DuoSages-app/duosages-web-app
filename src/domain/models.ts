// DuoSages Web — the synced records, shaped exactly as the phone apps keep them.
//
// These mirror the Kotlin data classes in DuoSagesApp/shared/.../domain. The phones and
// the web write the same rows in the same account, so a field here that drifts from its
// Kotlin twin is a field one of them silently drops. Keep the names, the defaults and the
// enum spellings identical.
//
// Payloads that are fixed at cast time and only ever displayed (the drawn cards, the
// hexagram cast, the generated synthesis) are kept as the JSON the server sent. Nothing
// on the web rewrites them, so a field this file has never heard of survives the round
// trip instead of being dropped by a stricter type.

/** JSON the web passes through untouched. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface Syncable {
  /** The device clock at the last edit. The only input to conflict resolution. */
  updatedAt: number;
}

// ── Profile ──────────────────────────────────────────────────────────────────

export const PROFILE_CURRENT_VERSION = 1;
export const DEFAULT_VOICE_ID = "natural";

export interface Profile extends Syncable {
  displayName: string;
  email: string;
  birthDate: string | null;
  statedAge: number | null;
  intents: string[];
  readingDepth: string;
  preferredVoice: string;
  profileVersion: number;
}

export const emptyProfile = (): Profile => ({
  displayName: "",
  email: "",
  birthDate: null,
  statedAge: null,
  intents: [],
  readingDepth: "DEEP",
  preferredVoice: DEFAULT_VOICE_ID,
  profileVersion: 0,
  updatedAt: 0,
});

export const profileIsComplete = (p: Profile) => p.profileVersion >= PROFILE_CURRENT_VERSION;
export const greetingName = (p: Profile) => p.displayName.trim() || "Seeker";
export const firstName = (p: Profile) => p.displayName.trim().split(" ")[0] ?? "";

// ── Settings ─────────────────────────────────────────────────────────────────

export const SPREAD_SETTING_SUGGEST = "suggest";
export const CASTING_MOTION_ALL = "all";
export const DEFAULT_DECK_ID = "artnouveaudaydream";

export interface Settings extends Syncable {
  defaultSpread: string;
  deckId: string;
  // Device-local: never sent to the server, kept across every merge.
  ichingDeckId: string;
  reversedCards: boolean;
  autoDraw: boolean;
  coinGuideSeen: boolean;
  castingMotion: string;
  soundEffects: boolean;
  vibration: boolean;
  dailyEnabled: boolean;
  dailyEmail: boolean;
  /** null follows the system. */
  themeIsDark: boolean | null;
}

export const defaultSettings = (): Settings => ({
  defaultSpread: SPREAD_SETTING_SUGGEST,
  deckId: DEFAULT_DECK_ID,
  ichingDeckId: "",
  reversedCards: true,
  autoDraw: false,
  coinGuideSeen: false,
  castingMotion: CASTING_MOTION_ALL,
  soundEffects: true,
  vibration: true,
  dailyEnabled: false,
  dailyEmail: false,
  themeIsDark: null,
  updatedAt: 0,
});

/**
 * Takes a server copy of the settings while keeping what only this device decides.
 * Same rule as SettingsRepository.adopt in Kotlin.
 */
export function adoptSettings(incoming: Settings, current: Settings): Settings {
  return {
    ...incoming,
    deckId: incoming.deckId.trim() ? incoming.deckId : current.deckId,
    ichingDeckId: current.ichingDeckId,
    autoDraw: current.autoDraw,
    castingMotion: current.castingMotion,
    coinGuideSeen: current.coinGuideSeen,
    vibration: current.vibration,
  };
}

// ── Readings ─────────────────────────────────────────────────────────────────

export interface Note {
  at: number;
  label: string;
  text: string;
  editedAt: number;
  deleted: boolean;
}

export interface SavedReading extends Syncable {
  id: string;
  createdAt: number;
  deleted: boolean;
  depth: string;
  system: string;
  question: string;
  excerpt: string;
  cardCodes: string[];
  hex: number;
  changedHex: number | null;
  voiceId: string | null;
  threadId: string | null;
  threadTitle: string | null;
  threadPosition: number | null;
  isFollowUp: boolean;
  notes: Note[];
  /** The `payload` column as the server holds it: cards, hexagram, synthesis, spread… */
  payload: { [key: string]: Json };
}

// ── Threads ──────────────────────────────────────────────────────────────────

export type ThreadStatus = "Open" | "Resting" | "Closed";
export type TurnKind = "Sage" | "Seeker" | "Reading" | "Note" | "CheckIn" | string;

export const THREAD_MAX_TURNS = 500;

export interface Turn {
  id: string;
  at: number;
  kind: TurnKind;
  text: string;
  readingId: string | null;
  aboutReadingId: string | null;
  safety: string | null;
  help: string | null;
  suggested: boolean;
  /** Anything a newer app version added. Kept, never interpreted. */
  [extra: string]: Json | undefined;
}

export interface Thread extends Syncable {
  id: string;
  createdAt: number;
  deleted: boolean;
  title: string;
  status: ThreadStatus;
  lastTouched: number;
  intention: string;
  turns: Turn[];
}

// ── Attunement ───────────────────────────────────────────────────────────────

export const ATTUNEMENT_MAX_PER_LIST = 8;
export const ATTUNEMENT_MAX_LOOPS = 40;
export const MAX_RAISED = 60;

export interface Observation {
  text: string;
  firstSeen: number;
  lastSeen: number;
  timesSeen: number;
  pinned: boolean;
  sourceThreads: string[];
}

export interface OpenLoop {
  readingId: string;
  practice: string;
  issuedAt: number;
  checkInAfter: number;
  closedAt: number | null;
}

export interface RaisedNudge {
  key: string;
  kind: string;
  raisedAt: number;
  threadId: string;
}

export interface Attunement extends Syncable {
  themes: Observation[];
  tensions: Observation[];
  values: Observation[];
  avoidances: Observation[];
  toneNotes: Observation[];
  openLoops: OpenLoop[];
  dismissed: string[];
  raised: RaisedNudge[];
  lastDistilledReadingId: string | null;
  lastDistilledAt: number;
  readingsSeen: number;
}

export const emptyAttunement = (): Attunement => ({
  themes: [],
  tensions: [],
  values: [],
  avoidances: [],
  toneNotes: [],
  openLoops: [],
  dismissed: [],
  raised: [],
  lastDistilledReadingId: null,
  lastDistilledAt: 0,
  readingsSeen: 0,
  updatedAt: 0,
});

// ── Daily ────────────────────────────────────────────────────────────────────

export interface DailyRecord extends Syncable {
  /** yyyy-MM-dd in the seeker's local calendar. */
  day: string;
  deleted: boolean;
  /** { card, hexagram, insight } exactly as the server holds it. */
  data: { [key: string]: Json };
}
