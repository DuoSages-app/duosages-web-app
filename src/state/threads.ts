// DuoSages Web — sessions: the conversation with the Sages (the thread half of AppStore.kt
// and IntakeViewModel).
//
// What the seeker says is written to the thread before the network call and never rolled
// back: it is theirs whether or not a reply arrives. Turn ids, kinds and the order of
// writes match the phones, so a session continued on another device reads as one.

import { observable, type Observable } from "./observable";
import { attunement, profile, readings, threads } from "./app";
import { journal } from "./selectors";
import { patchSession, session, startSession } from "./reading";
import { OracleError, ensureConsent } from "../cloud/oracleTransport";
import { readingDigest, requestConverse, requestIntake, requestPrecast, type CastRefusal, type SessionTurn } from "../cloud/oracle";
import { assembleContext, type ContextScope } from "../domain/oracleContext";
import { closeLoop, pruned } from "../domain/attunement";
import { readingIds, unresolvedRedWithin, withTurn, withTurnIfAbsent, safetyFromWire } from "../domain/thread";
import { titleFromQuestion } from "../domain/text";
import { newReadingId, newThreadId } from "../domain/casting";
import type { SpreadSuggestion } from "../domain/castCue";
import { synthesisFromJson, essence } from "../domain/synthesis";
import type { SavedReading, Thread, ThreadStatus, Turn } from "../domain/models";
import { voiceForPreference } from "../data/voices";
import { daily } from "./app";
import { castSource, type HexagramCast } from "../data/iching";

const SESSION_TURNS = 24;
const SESSION_READINGS = 3;

// ── Reading threads ──────────────────────────────────────────────────────────

export function threadById(id: string): Thread | null {
  const r = threads.entries.get().get(id);
  return r?.value && !r.deleted ? r.value : null;
}

const liveThreads = () => [...threads.entries.get().values()].flatMap((r) => (r.value && !r.deleted ? [r.value] : []));

export async function updateThread(id: string, fn: (t: Thread) => Thread) {
  const t = threadById(id);
  if (t) await threads.put(id, fn(t));
}

const appendTurn = (id: string, turn: Turn) => updateThread(id, (t) => withTurn(t, turn));

function context(scope: ContextScope, threadId: string | null) {
  const t = threadId ? threadById(threadId) : null;
  return assembleContext({
    profile: profile.value.get(),
    attunement: attunement.value.get(),
    readings: journal(readings.entries.get()),
    scope,
    threadId,
    threadReadingIds: new Set(t ? readingIds(t) : []),
    safetyCarry: unresolvedRedWithin(liveThreads(), Date.now(), threadId),
  });
}

const voiceDirective = () => voiceForPreference(profile.value.get().preferredVoice).directive;

const turn = (fields: Partial<Turn> & Pick<Turn, "id" | "at" | "kind">): Turn => ({
  text: "",
  readingId: null,
  aboutReadingId: null,
  safety: null,
  help: null,
  suggested: false,
  ...fields,
});

/** The conversation since the last cast, as the Sages hear it (Thread.talkBeforeCast). */
export function talkBeforeCast(t: Thread, limit = SESSION_TURNS): [string, string][] {
  const ordered = [...t.turns].sort((a, b) => a.at - b.at);
  let since = -1;
  ordered.forEach((x, i) => x.kind === "Reading" && (since = i));
  return ordered
    .slice(since + 1)
    .filter((x) => x.text.trim() && x.kind !== "Note")
    .slice(-limit)
    .map((x) => [x.kind === "Sage" || x.kind === "CheckIn" ? "sage" : "seeker", x.text]);
}

/** The whole conversation, newest last (Thread.sessionTranscript). */
function sessionTranscript(t: Thread, limit = SESSION_TURNS): SessionTurn[] {
  return t.turns
    .filter((x) => x.text.trim())
    .slice(-limit)
    .map((x) => ({ speaker: x.kind === "Sage" || x.kind === "CheckIn" ? "sage" : "seeker", text: x.text }));
}

export function threadSafety(t: Thread) {
  for (let i = t.turns.length - 1; i >= 0; i--) {
    const s = t.turns[i]!.safety;
    if (s !== null && s !== undefined) return safetyFromWire(s);
  }
  return "none" as const;
}

// ── Conversation inside a session ────────────────────────────────────────────

export const thinking = observable<ReadonlySet<string>>(new Set());
export const preparingCast = observable<ReadonlySet<string>>(new Set());
export const castSuggested = observable<ReadonlySet<string>>(new Set());
export const castQuestions = observable<ReadonlyMap<string, string>>(new Map());
export const sessionError = observable<{ threadId: string; message: string; signIn: boolean; paywall: boolean } | null>(null);

const add = <T,>(o: Observable<ReadonlySet<T>>, v: T) => o.set((s) => new Set([...s, v]));
const remove = <T,>(o: Observable<ReadonlySet<T>>, v: T) =>
  o.set((s) => {
    const n = new Set(s);
    n.delete(v);
    return n;
  });

function noteStatedAge(age: number | null) {
  if (age === null || profile.value.get().statedAge === age) return;
  void profile.update((p) => ({ ...p, statedAge: age }));
}

/** A check-in the Sages asked is answered by anything the seeker says next. */
async function answerOpenCheckIns(threadId: string, now: number) {
  const t = threadById(threadId);
  if (!t) return;
  const asked = [...new Set(t.turns.filter((x) => x.kind === "CheckIn" && x.at < now).flatMap((x) => (x.aboutReadingId ? [x.aboutReadingId] : [])))];
  const open = attunement.value.get().openLoops.filter((l) => l.closedAt === null && asked.includes(l.readingId)).map((l) => l.readingId);
  if (!open.length) return;
  await attunement.update((a) => pruned(open.reduce((acc, id) => closeLoop(acc, id, now), a), now));
}

function readingFor(id: string): SavedReading | null {
  const r = readings.entries.get().get(id);
  return r?.value && !r.deleted ? r.value : null;
}

async function digestsFor(t: Thread) {
  const list = readingIds(t)
    .map(readingFor)
    .filter((r): r is SavedReading => r !== null)
    .slice(-SESSION_READINGS);
  return Promise.all(
    list.map((r) => {
      const s = synthesisFromJson(r.payload.synthesis);
      return readingDigest(r, s ? essence(s) : r.excerpt, s?.practice ?? "");
    }),
  );
}

/** The seeker says something into a session, and the Sages answer. */
export async function converseInThread(threadId: string, text: string, opts: { aboutReadingId?: string | null; suggested?: boolean } = {}) {
  const said = text.trim();
  if (!said || thinking.get().has(threadId)) return;
  const before = threadById(threadId);
  const now = Date.now();
  await appendTurn(threadId, turn({ id: `t-${now}-q`, at: now, kind: "Seeker", text: said, aboutReadingId: opts.aboutReadingId ?? null, suggested: !!opts.suggested }));
  await answerOpenCheckIns(threadId, now);
  sessionError.set(null);
  remove(castSuggested, threadId);
  castQuestions.set((m) => {
    const n = new Map(m);
    n.delete(threadId);
    return n;
  });
  add(thinking, threadId);
  try {
    const aboutId = opts.aboutReadingId ?? (before ? readingIds(before).at(-1) : undefined) ?? null;
    const reply = await requestConverse({
      threadTitle: before?.title ?? "",
      intention: before?.intention ?? "",
      transcript: before ? sessionTranscript(before) : [],
      readings: before ? await digestsFor(before) : [],
      latest: said,
      voiceDirective: voiceDirective(),
      context: context("Continuing", threadId),
      latestSuggested: !!opts.suggested,
      about: aboutId ? readingFor(aboutId) : null,
    });
    const answer = reply.reply.trim();
    const raised = reply.safety !== "none";
    if (answer) {
      await appendTurn(
        threadId,
        turn({ id: `t-${now}-a`, at: now + 1, kind: "Sage", text: answer, aboutReadingId: opts.aboutReadingId ?? null, safety: reply.safety, help: raised ? reply.help : null }),
      );
    }
    noteStatedAge(reply.age);
    if (reply.intention) await updateThread(threadId, (t) => ({ ...t, intention: reply.intention! }));
    if (reply.suggestCast && !raised) {
      add(castSuggested, threadId);
      if (reply.question) castQuestions.set((m) => new Map(m).set(threadId, reply.question!));
    }
  } catch (e) {
    const err = e instanceof OracleError ? e : null;
    sessionError.set({
      threadId,
      message: err?.message ?? "Couldn't reach the Sages. What you said is saved. Try again.",
      signIn: err?.kind === "signIn",
      paywall: err?.kind === "paywall",
    });
  } finally {
    remove(thinking, threadId);
  }
}

export async function appendNote(threadId: string, text: string) {
  const now = Date.now();
  await appendTurn(threadId, turn({ id: `n-${now}`, at: now, kind: "Note", text }));
  await answerOpenCheckIns(threadId, now);
}

export const setThreadStatus = (id: string, status: ThreadStatus) => updateThread(id, (t) => ({ ...t, status }));
export const renameThread = (id: string, title: string) => updateThread(id, (t) => ({ ...t, title: title.trim() || t.title }));
export const deleteThread = (id: string) => threads.remove(id);

/** A session with nothing said and no reading in it is not kept. */
export function discardIfEmpty(id: string): boolean {
  const t = threadById(id);
  const empty = !t || !t.turns.some((x) => x.kind === "Reading" || x.text.trim());
  if (!empty) return false;
  if (t) void threads.remove(id);
  if (session.get()?.threadId === id) patchSession((s) => ({ ...s, threadId: null }));
  return true;
}

/** Precast inside a session: the Sages may want to talk before anything is cast. */
export async function checkBeforeCastInThread(threadId: string, question: string): Promise<{ proceed: boolean; refusal: CastRefusal | null }> {
  const t = threadById(threadId);
  if (t && threadSafety(t) !== "none") return { proceed: false, refusal: null };
  if (thinking.get().has(threadId) || preparingCast.get().has(threadId)) return { proceed: false, refusal: null };
  add(preparingCast, threadId);
  let check;
  try {
    await ensureConsent();
    check = await requestPrecast({
      question,
      transcript: (t ? talkBeforeCast(t) : []).map(([speaker, text]) => ({ speaker, text })),
      voiceDirective: voiceDirective(),
      context: context("Continuing", threadId),
    });
  } catch (e) {
    if (e instanceof OracleError && (e.kind === "declined" || e.kind === "signIn")) {
      sessionError.set({ threadId, message: e.message, signIn: e.kind === "signIn", paywall: false });
      return { proceed: false, refusal: null };
    }
    check = null; // the reading carries its own safety rules
  } finally {
    remove(preparingCast, threadId);
  }
  if (!check) return { proceed: true, refusal: null };
  if (check.refusal) return { proceed: false, refusal: check.refusal };
  if (!check.holds) return { proceed: true, refusal: null };
  const now = Date.now();
  const said = question.trim();
  const lastSaid = t?.turns.filter((x) => x.kind === "Seeker").at(-1)?.text.trim();
  if (said && said !== lastSaid) await appendTurn(threadId, turn({ id: `t-${now}-q`, at: now, kind: "Seeker", text: said }));
  await appendTurn(threadId, turn({ id: `t-${now}-a`, at: now + 1, kind: "Sage", text: check.reply ?? "", safety: check.safety, help: check.help }));
  remove(castSuggested, threadId);
  noteStatedAge(check.age);
  return { proceed: false, refusal: null };
}

/** Sets up the session for a cast inside an existing thread (AppStore.prepareThreadCast). */
export async function prepareThreadCast(
  threadId: string,
  question: string,
  spreadId: string,
  options: string[] | null,
  aboutReadingId: string | null = null,
  recordQuestion = false,
) {
  const t = threadById(threadId);
  const s = startSession(question, {
    threadId,
    newConcern: false,
    spreadId,
    spreadOptions: options,
    talkBeforeCast: t ? talkBeforeCast(t) : [],
  });
  if (recordQuestion && question.trim()) {
    await updateThread(threadId, (x) =>
      withTurnIfAbsent(x, turn({ id: `${s.ritualId}-question`, at: Date.now(), kind: "Seeker", text: question, aboutReadingId })),
    );
  }
}

// ── The intake: talking before a session exists ──────────────────────────────

export interface IntakeLine {
  id: string;
  at: number;
  fromSage: boolean;
  text: string;
  safety: string | null;
  help: string;
}

const line = (fromSage: boolean, text: string, safety: string | null = null, help = "none"): IntakeLine => ({
  id: crypto.randomUUID(),
  at: Date.now(),
  fromSage,
  text,
  safety,
  help,
});

function intakeTurns(lines: IntakeLine[], now: number): Turn[] {
  return lines.map((l, i) =>
    turn({
      id: `i-${l.id}`,
      at: l.at > 0 ? l.at : now + i,
      kind: l.fromSage ? "Sage" : "Seeker",
      text: l.text,
      safety: l.safety,
      help: l.safety && l.safety !== "none" ? l.help : null,
    }),
  );
}

/** One sitting's intake. Lives for the session screen; the thread holds what is kept. */
export class Intake {
  readonly lines = observable<IntakeLine[]>([]);
  readonly thinking = observable(false);
  readonly preparing = observable(false);
  readonly error = observable<string | null>(null);
  readonly question = observable<string | null>(null);
  readonly suggestion = observable<SpreadSuggestion | null>(null);
  readonly safety = observable<string>("none");
  readonly signInNeeded = observable(false);
  keptThreadId: string | null = null;
  private exchanges: { seeker: string; sage: string }[] = [];

  async send(text: string) {
    const said = text.trim();
    if (!said || this.thinking.get()) return;
    this.lines.set((l) => [...l, line(false, said)]);
    this.error.set(null);
    this.thinking.set(true);
    try {
      const r = await requestIntake({ exchanges: [...this.exchanges], latest: said, voiceDirective: voiceDirective(), context: context("NewConcern", null) });
      this.exchanges.push({ seeker: said, sage: r.reply });
      this.lines.set((l) => [...l, line(true, r.reply, r.safety, r.help)]);
      this.safety.set(r.safety);
      if (r.safety !== "none") {
        this.question.set(null);
        this.suggestion.set(null);
      } else if (r.question) {
        this.question.set(r.question);
        this.suggestion.set(r.spread);
      }
      noteStatedAge(r.age);
    } catch (e) {
      const err = e instanceof OracleError ? e : null;
      this.signInNeeded.set(err?.kind === "signIn");
      this.error.set(err?.message ?? "The Sages went quiet. Try again.");
    } finally {
      this.thinking.set(false);
    }
    this.keepIfSubstantial();
  }

  /** Precast for a cast straight from the intake. Resolves true when the cast may go ahead. */
  async checkBeforeCast(question: string): Promise<{ proceed: boolean; refusal: CastRefusal | null }> {
    if (this.safety.get() !== "none" || this.thinking.get() || this.preparing.get()) return { proceed: false, refusal: null };
    this.preparing.set(true);
    let check;
    try {
      await ensureConsent();
      check = await requestPrecast({
        question,
        transcript: this.lines.get().map((l) => ({ speaker: l.fromSage ? "sage" : "seeker", text: l.text })),
        voiceDirective: voiceDirective(),
        context: context("NewConcern", null),
      });
    } catch (e) {
      if (e instanceof OracleError && (e.kind === "declined" || e.kind === "signIn")) {
        this.signInNeeded.set(e.kind === "signIn");
        this.error.set(e.message);
        return { proceed: false, refusal: null };
      }
      check = null;
    } finally {
      this.preparing.set(false);
    }
    if (!check) return { proceed: true, refusal: null };
    if (check.refusal) return { proceed: false, refusal: check.refusal };
    if (!check.holds) return { proceed: true, refusal: null };
    const said = question.trim();
    const lastSaid = this.lines.get().filter((l) => !l.fromSage).at(-1)?.text.trim();
    const reply = check.reply ?? "";
    this.lines.set((l) => [...l, ...(said && said !== lastSaid ? [line(false, said)] : []), line(true, reply, check.safety, check.help)]);
    this.exchanges.push({ seeker: said || "Can you just do the cards for me?", sage: reply });
    this.safety.set(check.safety);
    this.question.set(null);
    this.suggestion.set(null);
    noteStatedAge(check.age);
    this.keepIfSubstantial();
    return { proceed: false, refusal: null };
  }

  /** Starts the conversation from today's draw (IntakeViewModel.seedFromDaily). */
  seedFromDaily(day: string) {
    if (this.lines.get().length) return;
    const d = daily.entries.get().get(day)?.value;
    if (!d) return;
    const card = d.data.card as { name?: string; reversed?: boolean } | undefined;
    const insight = d.data.insight as { both?: string } | undefined;
    const hex = castSource(d.data.hexagram as unknown as HexagramCast);
    const opening = `Today's draw was ${card?.name ?? ""}${card?.reversed ? ", reversed," : ""} with Hexagram ${hex.number}, ${hex.name}. ${(insight?.both ?? "").trim()} What would you like to talk through?`;
    this.exchanges.push({ seeker: "I'd like to talk through today's Daily draw.", sage: opening });
    this.lines.set([line(true, opening)]);
  }

  /**
   * A conversation never cast on is still a session, once there has been one real
   * exchange: something the seeker said and the Sages' reply.
   */
  keepIfSubstantial() {
    const lines = this.lines.get();
    const first = lines.findIndex((l) => !l.fromSage);
    if (first < 0 || !lines.slice(first + 1).some((l) => l.fromSage)) return;
    this.keptThreadId = keepIntakeAsThread(lines, this.keptThreadId);
  }

  /**
   * Starts a cast from the intake at once: the session is set up now, so the ritual can
   * open immediately, and the safety / allowance check runs behind it. The thread is only
   * written once that check lets the cast go ahead. The ritual waits on `gate` before the
   * first coin, so nobody throws coins and is then told they cannot have the reading.
   */
  beginCast(question: string, spreadId: string, options: string[] | null): { threadId: string; gate: Promise<CastGate> } {
    const lines = this.lines.get();
    const threadId = this.keptThreadId ?? newThreadId();
    startSession(question, {
      threadId,
      newConcern: true,
      spreadId,
      spreadOptions: options,
      talkBeforeCast: lines.map((l) => [l.fromSage ? "sage" : "seeker", l.text]),
    });
    const gate = this.checkBeforeCast(question).then((r) => {
      // Only a conversation is worth a session before its reading exists. A cast with
      // nothing said first is filed by the reading itself when it is saved, so backing
      // out of the coins never leaves an empty "Open reading" behind.
      if (r.proceed && lines.length > 0) this.writeThread(question, threadId);
      return r;
    });
    return { threadId, gate };
  }

  private writeThread(question: string, threadId: string) {
    const lines = this.lines.get();
    const now = Date.now();
    const turns = intakeTurns(lines, now);
    const existing = threadById(threadId);
    void threads.put(
      threadId,
      existing
        ? turns.reduce((acc, x) => withTurnIfAbsent(acc, x), existing)
        : turns.reduce(withTurn, {
            id: threadId,
            createdAt: now,
            updatedAt: now,
            deleted: false,
            title: titleFromQuestion(question),
            status: "Open" as const,
            lastTouched: now,
            intention: "",
            turns: [],
          }),
    );
    this.keptThreadId = threadId;
  }
}

export type CastGate = { proceed: boolean; refusal: CastRefusal | null };

/** Writes the intake into a thread (new, or the one it was already kept in). */
function keepIntakeAsThread(lines: IntakeLine[], existingId: string | null): string | null {
  const opening = lines.find((l) => !l.fromSage)?.text;
  if (!opening) return null;
  const id = existingId ?? newThreadId();
  const now = Date.now();
  const turns = intakeTurns(lines, now);
  const existing = existingId ? threadById(existingId) : null;
  void threads.put(
    id,
    existing
      ? turns.reduce((acc, x) => withTurnIfAbsent(acc, x), existing)
      : turns.reduce(withTurn, {
          id,
          createdAt: now,
          updatedAt: now,
          deleted: false,
          title: titleFromQuestion(opening),
          status: "Open" as const,
          lastTouched: now,
          intention: "",
          turns: [],
        }),
  );
  return id;
}

export { newReadingId };
