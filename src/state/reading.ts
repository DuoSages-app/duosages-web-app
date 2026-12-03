// DuoSages Web — one reading, from question to journal (the reading half of AppStore.kt).
//
//   startSession(question)  →  precast safety check  →  ritual  →  completeRitual(casting)
//   →  oracle "reading"  →  saved to the journal and filed in a thread, as on the phones.
//
// The oracle call starts the moment the cards are known, so it generates while the seeker
// is still turning cards over.

import { observable } from "./observable";
import { attunement, profile, readings, settings, threads } from "./app";
import { callOracle, OracleError } from "../cloud/oracleTransport";
import { requestReading, requestPrecast, requestDistill, type PrecastCheck } from "../cloud/oracle";
import { applyDistillation, pruned, shouldDistill } from "../domain/attunement";
import type { Casting } from "../domain/casting";
import { changedNumber, newReadingId, primaryNumber } from "../domain/casting";
import { assembleContext, type ContextScope } from "../domain/oracleContext";
import { cardStreaks, recentRecasts, titleFromQuestion } from "../domain/text";
import { fmtFullDate, fmtShortDate } from "../domain/dates";
import { journal } from "./selectors";
import type { Json, SavedReading, Thread, Turn } from "../domain/models";
import { readingTurnId, withTurnIfAbsent, unresolvedRedWithin } from "../domain/thread";
import { deckCards, tarotDeckFor } from "../decks/decks";
import { essence, isSafetyReply, synthesisToJson, type ReadingSynthesis } from "../domain/synthesis";
import { spreadPreference, startingSpreadId, spreadById } from "../data/spreads";
import { DEFAULT_VOICE_ID, voiceById } from "../data/voices";

export interface Session {
  ritualId: string;
  question: string;
  depth: string;
  system: string;
  spreadId: string;
  spreadOptions: string[] | null;
  threadId: string | null;
  /** A concern with nothing behind it yet: the Sages are told nothing old about it. */
  newConcern: boolean;
  /** What was said before this cast, oldest first, as (speaker, text). */
  talkBeforeCast: [string, string][];
  casting: Casting | null;
}

export type ReadingGeneration =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "success"; synthesis: ReadingSynthesis }
  | { kind: "failure"; message: string; signIn: boolean }
  | { kind: "refused"; reason: string; message: string };

export const session = observable<Session | null>(null);
export const generation = observable<ReadingGeneration>({ kind: "idle" });

let job: AbortController | null = null;

export function startSession(question: string, overrides: Partial<Session> = {}): Session {
  job?.abort();
  generation.set({ kind: "idle" });
  const s: Session = {
    ritualId: newReadingId(),
    question: question.trim(),
    depth: profile.value.get().readingDepth || "DEEP",
    system: "BOTH",
    spreadId: startingSpreadId(spreadPreference(settings.value.get().defaultSpread)),
    spreadOptions: null,
    threadId: null,
    newConcern: true,
    talkBeforeCast: [],
    casting: null,
    ...overrides,
  };
  session.set(s);
  return s;
}

export function patchSession(fn: (s: Session) => Session) {
  session.set((s) => (s ? fn(s) : s));
}

/** What the oracle knows about this seeker, assembled fresh at each call. */
function context(scope: ContextScope, threadId: string | null) {
  const all = journal(readings.entries.get());
  const threadList = [...threads.entries.get().values()].flatMap((r) => (r.value && !r.deleted ? [r.value] : []));
  const thread = threadId ? threadList.find((t) => t.id === threadId) : undefined;
  return assembleContext({
    profile: profile.value.get(),
    attunement: attunement.value.get(),
    readings: all,
    scope,
    threadId,
    threadReadingIds: new Set(thread ? readingIdsOf(thread) : []),
    safetyCarry: unresolvedRedWithin(threadList, Date.now(), threadId),
  });
}

const readingIdsOf = (t: Thread) => t.turns.flatMap((x) => (x.kind === "Reading" && x.readingId ? [x.readingId] : []));

/**
 * The safety check before a cast. A failure to check never blocks the cast: the reading
 * carries its own safety rules, as on the phones.
 */
export async function precast(question: string): Promise<PrecastCheck> {
  try {
    const voice = voiceById(profile.value.get().preferredVoice || DEFAULT_VOICE_ID);
    return await requestPrecast({
      question,
      transcript: [],
      voiceDirective: voice.directive,
      context: context("NewConcern", null),
    });
  } catch (e) {
    if (e instanceof OracleError && (e.kind === "declined" || e.kind === "signIn")) throw e;
    console.warn("DuoSages precast failed; casting with the reading's own safety rules", e);
    return { safety: "none", reply: null, age: null, help: "none", refusal: null, holds: false };
  }
}

/** Starts generation for a finished cast. Idempotent per casting id. */
export function completeRitual(casting: Casting): Casting {
  const current = session.get();
  if (!current || casting.id !== current.ritualId) return casting;
  if (current.casting?.id === casting.id) return current.casting;
  patchSession((s) => ({ ...s, casting }));
  void generate(casting);
  return casting;
}

export function retryReading() {
  const c = session.get()?.casting;
  if (c) void generate(c);
}

async function generate(casting: Casting) {
  job?.abort();
  const controller = new AbortController();
  job = controller;
  generation.set({ kind: "loading" });
  try {
    const deck = tarotDeckFor(casting.deckId);
    const info = await deckCards(deck).catch(() => new Map());
    const notes = casting.cards.map((card) => {
      const i = info.get(card.code);
      return {
        summary: i?.summary ?? "",
        lookFor: (i?.lookFor ?? []).map((l: { label: string; meaning: string }) => `${l.label} · ${l.meaning}`),
      };
    });
    const earlier = journal(readings.entries.get()).filter((r) => r.id !== casting.id);
    const s = session.get();
    const synthesis = await requestReading(
      {
        castingId: casting.id,
        question: casting.question,
        cards: casting.cards,
        cardNotes: notes,
        hexagram: casting.hexagram,
        spread: casting.spread,
        deckName: casting.deckName || deck.name,
        drawnByHand: casting.drawnByHand,
        voiceDirective: voiceById(DEFAULT_VOICE_ID).directive,
        depth: casting.depth,
        system: casting.system,
        // As AppStore: a fresh concern gets only the safety facts; a cast inside a session
        // gets what the Sages know about this seeker and this conversation.
        context: context(s?.newConcern === false ? "Continuing" : "FreshCast", s?.threadId ?? null),
        transcript: (s?.talkBeforeCast ?? []).map(([speaker, text]) => ({ speaker, text })),
        streaks: cardStreaks(casting.cards, earlier),
        recasts: recentRecasts(casting.question, earlier),
      },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    generation.set({ kind: "success", synthesis });
    await saveReading(casting, synthesis);
  } catch (e) {
    if (controller.signal.aborted) return;
    if (e instanceof OracleError) {
      if (e.kind === "paywall") generation.set({ kind: "refused", reason: e.reason, message: e.message });
      else generation.set({ kind: "failure", message: e.message, signIn: e.kind === "signIn" });
    } else {
      console.warn("DuoSages reading failed", e);
      generation.set({ kind: "failure", message: "Something went wrong. Please try again after some time.", signIn: false });
    }
  }
}

/** castingToReading in Models.kt: the journal record of a cast and its reading. */
export function castingToReading(casting: Casting, synthesis: ReadingSynthesis, voiceId: string): SavedReading {
  const payload: { [k: string]: Json } = {
    cards: casting.cards as unknown as Json,
    hexagram: casting.hexagram as unknown as Json,
    synthesis: synthesisToJson(synthesis),
  };
  if (casting.spread) payload.spread = casting.spread as unknown as Json;
  if (casting.deckId) payload.deckId = casting.deckId;
  if (casting.ichingDeckId) payload.ichingDeckId = casting.ichingDeckId;
  return {
    id: casting.id,
    createdAt: casting.createdAt,
    updatedAt: casting.createdAt,
    deleted: false,
    depth: casting.depth,
    system: casting.system,
    question: casting.question,
    excerpt: essence(synthesis),
    cardCodes: casting.cards.map((c) => c.code),
    hex: primaryNumber(casting.hexagram),
    changedHex: changedNumber(casting.hexagram),
    voiceId,
    threadId: null,
    threadTitle: null,
    threadPosition: null,
    isFollowUp: false,
    notes: [],
    payload,
  };
}

/**
 * Saves the reading and files it in its thread (AppStore.saveReading). Idempotent: a
 * re-save lands where the reading already is, and the cast turn is never added twice.
 */
async function saveReading(casting: Casting, synthesis: ReadingSynthesis) {
  const reading = castingToReading(casting, synthesis, DEFAULT_VOICE_ID);
  const thread = await resolveThreadFor(reading);
  const filed: SavedReading = {
    ...reading,
    threadId: thread.id,
    threadTitle: thread.title,
    threadPosition: readingIdsOf(thread).length,
  };
  await readings.put(filed.id, filed);
  const turn: Turn = {
    id: readingTurnId(filed.id),
    at: filed.createdAt,
    kind: "Reading",
    text: "",
    readingId: filed.id,
    aboutReadingId: null,
    safety: isSafetyReply(synthesis) ? "red" : null,
    help: isSafetyReply(synthesis) && synthesis.help ? synthesis.help : null,
    suggested: false,
  };
  const latest = threads.entries.get().get(thread.id)?.value ?? thread;
  await threads.put(thread.id, withTurnIfAbsent(latest, turn));
  void distill(filed, synthesis);
}

/**
 * Folds what this reading shows about the seeker into the attunement (AppStore.distill).
 * Quiet by design: a failure here costs nothing the seeker can see, and it never asks
 * for consent itself (it only runs after a reading, which already had it).
 */
export async function distill(reading: SavedReading, synthesis: ReadingSynthesis, force = false) {
  if (!force && !shouldDistill(attunement.value.get(), reading.id)) return;
  try {
    const notes = reading.notes.filter((n) => !n.deleted).map((n) => n.text);
    const d = await requestDistill({ question: reading.question, synthesis, noteTexts: notes, current: attunement.value.get() });
    let threadId = reading.threadId ?? "";
    for (const r of threads.entries.get().values()) {
      if (r.value && !r.deleted && readingIdsOf(r.value).includes(reading.id)) threadId = r.value.id;
    }
    await attunement.update((a) =>
      pruned(
        applyDistillation(a, d, { readingId: reading.id, practice: synthesis.practice, depth: reading.depth, threadId, newReading: !force }),
        Date.now(),
      ),
    );
  } catch (e) {
    console.warn("DuoSages distill skipped", e);
  }
}

async function resolveThreadFor(reading: SavedReading): Promise<Thread> {
  for (const r of threads.entries.get().values()) {
    if (r.value && !r.deleted && readingIdsOf(r.value).includes(reading.id)) return r.value;
  }
  const s = session.get();
  const sessionThreadId = s?.casting?.id === reading.id ? s.threadId : null;
  if (sessionThreadId) {
    const existing = threads.entries.get().get(sessionThreadId)?.value;
    if (existing) return existing;
  }
  const created: Thread = {
    id: sessionThreadId ?? reading.id,
    createdAt: reading.createdAt,
    updatedAt: reading.createdAt,
    deleted: false,
    title: titleFromQuestion(reading.question),
    status: "Open",
    lastTouched: reading.createdAt,
    intention: "",
    turns: [],
  };
  await threads.put(created.id, created);
  if (s?.casting?.id === reading.id) patchSession((x) => ({ ...x, threadId: created.id }));
  return created;
}

export const shortDate = fmtShortDate;
export const fullDate = fmtFullDate;
export { callOracle, spreadById };
