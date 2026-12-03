// DuoSages Web — the oracle operations, shaped exactly as ServerOracle.kt sends them.
//
// The server's prompts were written against these field names and this level of detail
// (the cast's classical reading, each card's structure, the spread's scopes), so every
// field here mirrors the Kotlin builder line for line.

import { callOracle, int, str, type Json } from "./oracleTransport";
import type { DrawnCard } from "../data/tarot";
import type { HexagramCast } from "../data/iching";
import { castChangedSource } from "../data/iching";
import { classical, lineCentral, lineCorrect, lineLabel, lineMovesTo, lineMoving } from "../data/classicalReading";
import { cardDescriptor, cardStructure, spreadNotes, spreadStructure } from "../data/tarotReading";
import { spreadOrNull, type SpreadSnapshot } from "../data/spreads";
import { helpKindFromWire, helpKindWire, safetyFromWire, safetyRaised, safetyWire } from "../data/safety";
import { foldTarotCards, parseTarotCards } from "../data/tarotStructure";
import type { OracleContext } from "../domain/oracleContext";
import { newConcern } from "../domain/oracleContext";
import type { CardStreak } from "../domain/text";
import { synthesisFromJson, type ReadingSynthesis } from "../domain/synthesis";
import { spreadSuggestionFromWire } from "./spreadWire";
import { describeKnown, type Distillation } from "../domain/attunement";
import type { Attunement, SavedReading } from "../domain/models";
import type { SpreadSuggestion } from "../domain/castCue";
import { castDigest } from "../domain/castDigest";
import { fmtShortDateApp } from "../domain/dates";

export interface SessionTurn {
  speaker: string;
  text: string;
}

const transcriptJson = (t: SessionTurn[]) => t.map((x) => ({ speaker: x.speaker, text: x.text }));

function cardFields(card: DrawnCard): Json {
  return {
    name: card.name,
    reversed: card.reversed,
    position: card.position,
    meta: card.meta,
    structure: cardDescriptor(cardStructure(card)),
  };
}

function cardsJson(cards: DrawnCard[], notes: { summary: string; lookFor: string[] }[] = []): Json[] {
  return cards.map((card, i) => {
    const o: Json = { ...cardFields(card), number: i + 1 };
    const note = notes[i];
    if (note?.summary.trim()) o.summary = note.summary;
    if (note?.lookFor.length) o.lookFor = note.lookFor;
    return o;
  });
}

/** SpreadSnapshot.brief(): the spread with each position's scope, when this version still exists. */
function spreadJson(snap: SpreadSnapshot): Json {
  const def = spreadOrNull(snap.id);
  const current = def && def.version === snap.version ? def : null;
  const o: Json = { id: snap.id, name: snap.name, version: snap.version };
  if (current?.boundary.trim()) o.boundary = current.boundary;
  if (snap.options && snap.options.length === 2) o.options = [...snap.options];
  o.positions = snap.positions.map((p) => {
    const scope = current?.slots.find((s) => s.number === p.number)?.scope ?? "";
    const x: Json = { number: p.number, label: p.label };
    if (scope.trim()) x.scope = scope;
    return x;
  });
  return o;
}

const trigramText = (t: { name: string; image: string; attribute: string }) => `${t.name} (${t.image}), ${t.attribute}`;

function hexagramJson(hexagram: HexagramCast): Json {
  const cast = classical(hexagram);
  const changed = castChangedSource(hexagram);
  const trigrams: Json = { lower: trigramText(cast.lowerTrigram), upper: trigramText(cast.upperTrigram) };
  if (cast.resultingLowerTrigram) trigrams.resultingLower = trigramText(cast.resultingLowerTrigram);
  if (cast.resultingUpperTrigram) trigrams.resultingUpper = trigramText(cast.resultingUpperTrigram);
  return {
    number: cast.primaryNumber,
    name: cast.primaryName,
    meta: cast.primaryMeta,
    changing: [...hexagram.changing],
    changedNumber: changed.number,
    changedName: changed.name,
    lines: cast.lines.map((line) => {
      const o: Json = {
        position: line.position,
        value: line.value,
        label: lineLabel(line),
        coins: line.coins.join(""),
        moving: lineMoving(line),
      };
      const to = lineMovesTo(line);
      if (to !== null && to !== undefined) o.movesTo = to;
      o.central = lineCentral(line);
      o.correct = lineCorrect(line);
      return o;
    }),
    trigrams,
    nuclearNumber: cast.nuclearNumber,
    nuclearName: cast.nuclearName,
    rule: cast.rule.instruction,
  };
}

// ── precast ──────────────────────────────────────────────────────────────────

export interface CastRefusal {
  reason: string;
  message: string;
  openAt: number | null;
}

export interface PrecastCheck {
  safety: string;
  reply: string | null;
  age: number | null;
  help: string;
  refusal: CastRefusal | null;
  /** The Sages want to talk before anything is cast. */
  holds: boolean;
}

export async function requestPrecast(args: {
  question: string;
  transcript: SessionTurn[];
  voiceDirective: string;
  context: OracleContext;
}): Promise<PrecastCheck> {
  const data = await callOracle("precast", {
    question: args.question,
    transcript: transcriptJson(args.transcript),
    voiceDirective: args.voiceDirective,
    context: args.context.block,
    newConcern: newConcern(args.context),
  });
  const safety = safetyFromWire(str(data, "safety"));
  const reply = str(data, "reply").trim() || null;
  const r = data.refused && typeof data.refused === "object" ? (data.refused as Json) : null;
  const openAtIso = r ? str(r, "openAt") : "";
  const openAt = openAtIso ? Date.parse(openAtIso) : NaN;
  return {
    safety: safetyWire(safety),
    reply,
    age: int(data, "age"),
    help: helpKindWire(helpKindFromWire(str(data, "help"))),
    refusal: r ? { reason: str(r, "reason") || "paywall", message: str(r, "message"), openAt: Number.isNaN(openAt) ? null : openAt } : null,
    holds: safetyRaised(safety) && !!reply,
  };
}

// ── reading ──────────────────────────────────────────────────────────────────

export async function requestReading(
  args: {
    castingId: string;
    question: string;
    cards: DrawnCard[];
    cardNotes: { summary: string; lookFor: string[] }[];
    hexagram: HexagramCast;
    spread: SpreadSnapshot | null;
    deckName: string;
    drawnByHand: boolean;
    voiceDirective: string;
    depth: string;
    system: string;
    context: OracleContext;
    transcript: SessionTurn[];
    streaks: CardStreak[];
    recasts: number;
  },
  signal?: AbortSignal,
): Promise<ReadingSynthesis> {
  const body: Json = {
    castingId: args.castingId,
    question: args.question,
    cards: cardsJson(args.cards, args.cardNotes),
    spreadNotes: spreadNotes(spreadStructure(args.cards)),
  };
  if (args.spread) body.spread = spreadJson(args.spread);
  Object.assign(body, {
    hexagram: hexagramJson(args.hexagram),
    deckName: args.deckName,
    drawnByHand: args.drawnByHand,
    voiceDirective: args.voiceDirective,
    depth: args.depth,
    system: args.system,
    context: args.context.block,
    newConcern: newConcern(args.context),
    transcript: transcriptJson(args.transcript),
  });
  if (args.streaks.length) body.streaks = args.streaks.map((s) => ({ card: s.card, times: s.times, of: s.of }));
  if (args.recasts > 0) body.recasts = args.recasts;

  const data = await callOracle("reading", body, signal);
  const synthesis = synthesisFromJson(data);
  if (!synthesis) throw new Error("empty reading");
  // Each card's own paragraph, joined the way the phones join it.
  synthesis.tarotCards = parseTarotCards(data.tarotCards).map((c) => ({ number: c.number, text: c.text }));
  return synthesis;
}

export { foldTarotCards };

// ── intake: the conversation before a session exists ─────────────────────────


export interface Intake {
  reply: string;
  question: string | null;
  spread: SpreadSuggestion | null;
  safety: string;
  help: string;
  age: number | null;
}

export async function requestIntake(args: {
  exchanges: { seeker: string; sage: string }[];
  latest: string;
  voiceDirective: string;
  context: OracleContext;
}): Promise<Intake> {
  const data = await callOracle("intake", {
    exchanges: args.exchanges.map((e) => ({ seeker: e.seeker, sage: e.sage })),
    latest: args.latest,
    voiceDirective: args.voiceDirective,
    context: args.context.block,
    newConcern: newConcern(args.context),
  });
  const question = str(data, "question").trim() || null;
  return {
    reply: str(data, "reply"),
    question,
    spread: question ? spreadSuggestionFromWire(data.spread) : null,
    safety: safetyWire(safetyFromWire(str(data, "safety"))),
    help: helpKindWire(helpKindFromWire(str(data, "help"))),
    age: int(data, "age"),
  };
}

// ── converse: a reply inside a session ───────────────────────────────────────

export interface ReadingDigest {
  date: string;
  question: string;
  synthesis: string;
  practice: string;
  cast: string;
}

export interface SessionReply {
  reply: string;
  intention: string | null;
  suggestCast: boolean;
  question: string | null;
  safety: string;
  help: string;
  age: number | null;
}

/** The reading a turn is about, sent whole so the Sages can speak to its cards. */
function targetJson(r: SavedReading): Json | null {
  const p = r.payload;
  if (!Array.isArray(p.cards) || !p.hexagram || typeof p.hexagram !== "object") return null;
  const o: Json = {
    castingId: r.id,
    date: fmtShortDateApp(r.createdAt),
    question: r.question,
    cards: cardsJson(p.cards as unknown as DrawnCard[]),
    hexagram: hexagramJson(p.hexagram as unknown as HexagramCast),
  };
  if (p.spread && typeof p.spread === "object") o.spread = spreadJson(p.spread as unknown as SpreadSnapshot);
  return o;
}

export async function requestConverse(args: {
  threadTitle: string;
  intention: string;
  transcript: SessionTurn[];
  readings: ReadingDigest[];
  latest: string;
  voiceDirective: string;
  context: OracleContext;
  latestSuggested: boolean;
  about: SavedReading | null;
}): Promise<SessionReply> {
  const body: Json = {
    threadTitle: args.threadTitle,
    intention: args.intention,
    transcript: transcriptJson(args.transcript),
    readings: args.readings.map((r) => {
      const o: Json = { date: r.date, question: r.question, synthesis: r.synthesis, practice: r.practice };
      if (r.cast.trim()) o.cast = r.cast;
      return o;
    }),
    latest: args.latest,
  };
  if (args.latestSuggested) body.suggested = true;
  const target = args.about ? targetJson(args.about) : null;
  if (target) body.target = target;
  Object.assign(body, {
    voiceDirective: args.voiceDirective,
    context: args.context.block,
    newConcern: newConcern(args.context),
  });
  const data = await callOracle("converse", body);
  return {
    reply: str(data, "reply"),
    intention: str(data, "intention").trim() || null,
    suggestCast: data.suggestCast === true,
    question: str(data, "question").trim() || null,
    safety: safetyWire(safetyFromWire(str(data, "safety"))),
    help: helpKindWire(helpKindFromWire(str(data, "help"))),
    age: int(data, "age"),
  };
}

export async function readingDigest(r: SavedReading, essence: string, practice: string): Promise<ReadingDigest> {
  return {
    date: fmtShortDateApp(r.createdAt),
    question: r.question,
    synthesis: essence || r.excerpt,
    practice,
    cast: await castDigest(r),
  };
}

// ── daily ────────────────────────────────────────────────────────────────────

export interface DailyInsight {
  oracle: string;
  seer: string;
  both: string;
  practice: string;
}

export async function requestDaily(args: {
  card: DrawnCard;
  hexagram: HexagramCast;
  context: OracleContext;
  recent: { day: string; card: string; hexagram: string; practice: string }[];
}): Promise<DailyInsight> {
  const data = await callOracle("daily", {
    card: cardFields(args.card),
    hexagram: hexagramJson(args.hexagram),
    context: args.context.block,
    recent: args.recent.map((r) => ({ day: r.day, card: r.card, hexagram: r.hexagram, practice: r.practice })),
  });
  return { oracle: str(data, "oracle"), seer: str(data, "seer"), both: str(data, "both"), practice: str(data, "practice") };
}

// ── distill: what this reading adds to what the Sages know ───────────────────

export async function requestDistill(args: {
  question: string;
  synthesis: ReadingSynthesis;
  noteTexts: string[];
  current: Attunement;
}): Promise<Distillation> {
  const data = await callOracle("distill", {
    question: args.question,
    synthesis: {
      reading: args.synthesis.reading.trim() ? args.synthesis.reading : args.synthesis.synthesis,
      answer: args.synthesis.answer,
      practice: args.synthesis.practice,
    },
    noteTexts: args.noteTexts,
    known: describeKnown(args.current),
    dismissed: args.current.dismissed,
  });
  const strings = (k: string) =>
    Array.isArray(data[k]) ? (data[k] as unknown[]).flatMap((x) => (typeof x === "string" && x.trim() ? [x.trim()] : [])) : [];
  return {
    themes: strings("themes"),
    tensions: strings("tensions"),
    values: strings("values"),
    avoidances: strings("avoidances"),
    toneNotes: strings("toneNotes"),
    reinforced: strings("reinforced"),
  };
}
