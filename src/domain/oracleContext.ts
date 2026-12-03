// DuoSages Web — what the Sages are told about the seeker (OracleContext.kt).
//
// Same sections, same wording, same budget, same order as the phones: the prompts on the
// server were tuned against this exact text.

import type { Attunement, Observation, OpenLoop, Profile, SavedReading } from "./models";
import { fmtShortDateApp } from "./dates";

export type ContextScope = "NewConcern" | "Continuing" | "Unprompted" | "FreshCast";

export interface OracleContext {
  block: string;
  dueLoops: OpenLoop[];
  scope: ContextScope;
}

export const newConcern = (c: OracleContext) => c.scope === "NewConcern";

const BUDGET_CHARS = 4000;
const RECENT_READINGS = 8;
const RECURRENCE_THRESHOLD = 3;
const QUOTED_QUESTIONS = 3;
const CORROBORATION_THRESHOLD = 2;
const MILLIS_PER_DAY = 24 * 60 * 60 * 1000;

const trims = (s: ContextScope) => s !== "Continuing";

/** Age on a date from yyyy-MM-dd, or null. */
export function ageOn(birthIso: string | null, now = Date.now()): number | null {
  const parts = birthIso?.trim().split("-");
  if (!parts || parts.length !== 3) return null;
  const [y, m, d] = parts.map((p) => Number.parseInt(p, 10));
  if (!y || !m || !d) return null;
  const today = new Date(now);
  const month = today.getMonth() + 1;
  const age = today.getFullYear() - y - (month < m || (month === m && today.getDate() < d) ? 1 : 0);
  return age >= 0 && age <= 130 ? age : null;
}

function renderSafetyFacts(profile: Profile, now: number, safetyCarry: boolean): string | null {
  const lines: string[] = [];
  const fromBirth = ageOn(profile.birthDate, now);
  const age = fromBirth ?? profile.statedAge;
  if (age !== null && age < 18) {
    lines.push(
      fromBirth !== null
        ? `They are aged ${age} (from the birth date in their profile).`
        : `They are aged ${age} (they said so in an earlier conversation).`,
    );
  }
  if (safetyCarry) {
    lines.push(
      "Earlier today, in another conversation, they said something that led the Sages to " +
        "ask whether they were safe, and they have not said since that they are safe.",
    );
  }
  return lines.length ? lines.join(" ") : null;
}

function renderIdentity(profile: Profile): string | null {
  const parts: string[] = [];
  const name = profile.displayName.trim();
  if (name) parts.push(`They go by ${name}.`);
  if (profile.intents.length) parts.push(`They came to the app for: ${profile.intents.join(", ").toLowerCase()}.`);
  return parts.length ? parts.join(" ") : null;
}

const transfersTo = (o: Observation, threadId: string | null) =>
  o.pinned || o.sourceThreads.length === 0 || o.sourceThreads.length > 1 || o.sourceThreads[0] === threadId;

const attunementEmpty = (a: Attunement) =>
  !a.themes.length && !a.tensions.length && !a.values.length && !a.avoidances.length && !a.toneNotes.length;

function renderAttunement(a: Attunement, scope: ContextScope, threadId: string | null): string | null {
  if (attunementEmpty(a)) return null;
  const lines: string[] = [];
  const section = (label: string, obs: Observation[]) => {
    if (!obs.length) return;
    lines.push(label);
    for (const o of obs) lines.push(`- ${o.text}${o.timesSeen > 1 ? ` (seen ${o.timesSeen} times)` : ""}`);
  };
  const graded = (obs: Observation[]) => [
    obs.filter((o) => o.timesSeen >= CORROBORATION_THRESHOLD),
    obs.filter((o) => o.timesSeen < CORROBORATION_THRESHOLD),
  ] as const;
  const kept = (obs: Observation[]) => obs.filter((o) => transfersTo(o, threadId));
  const themes = kept(a.themes);
  const tensions = kept(a.tensions);
  const avoidances = kept(a.avoidances);
  if (trims(scope)) {
    const any = themes.length || tensions.length || avoidances.length || a.values.length || a.toneNotes.length;
    if (!any) return null;
    lines.push(
      "BACKGROUND: what earlier conversations suggest about this person. " +
        "They have NOT raised any of it today, and none of it is the subject. " +
        "Use it to know who you are talking to, never to decide what they are asking:",
    );
  }
  const [recurringThemes, onceThemes] = graded(themes);
  section("Recurring themes:", recurringThemes);
  section("Noticed once, in a single reading, not established:", onceThemes);
  const [recurringTensions, onceTensions] = graded(tensions);
  section("Live tensions:", recurringTensions);
  section("Noticed once: a tension from one reading, not established:", onceTensions);
  section("What they have said matters to them:", a.values);
  if (avoidances.length) section("What they tend to steer around; name it gently, never as an accusation:", avoidances);
  section("What lands with them:", a.toneNotes);
  return lines.length ? lines.join("\n") : null;
}

function renderDueLoops(loops: OpenLoop[], now: number): string | null {
  if (!loops.length) return null;
  const lines = ["Practices they were given in this concern and have not reported back on:"];
  for (const loop of loops.slice(0, 3)) {
    const days = Math.trunc((now - loop.issuedAt) / MILLIS_PER_DAY);
    const ago = days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
    lines.push(`- ${ago}: ${loop.practice}`);
  }
  return lines.join("\n");
}

const cardNames = (r: SavedReading): string[] => {
  const cards = r.payload.cards;
  return Array.isArray(cards) ? cards.flatMap((c) => (c && typeof c === "object" && !Array.isArray(c) && typeof c.name === "string" ? [c.name] : [])) : [];
};

const spreadNameOf = (r: SavedReading): string | null => {
  const sp = r.payload.spread;
  return sp && typeof sp === "object" && !Array.isArray(sp) && typeof sp.name === "string" ? sp.name : null;
};

function countBy<T>(items: T[]): Map<T, number> {
  const m = new Map<T, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return m;
}

const recurring = <T,>(m: Map<T, number>) =>
  [...m.entries()].filter(([, n]) => n >= RECURRENCE_THRESHOLD).sort((a, b) => b[1] - a[1]);

function renderPatterns(recent: SavedReading[]): string | null {
  if (recent.length < RECURRENCE_THRESHOLD) return null;
  const lines: string[] = [];
  for (const [name, count] of recurring(countBy(recent.flatMap(cardNames))).slice(0, 3)) {
    lines.push(`- ${name} has appeared in ${count} of their last ${recent.length} readings.`);
  }
  for (const [n, count] of recurring(countBy(recent.map((r) => r.hex))).slice(0, 2)) {
    lines.push(`- Hexagram ${n} has come up ${count} times recently.`);
  }
  for (const [name, count] of recurring(countBy(recent.flatMap((r) => spreadNameOf(r) ?? []))).slice(0, 1)) {
    lines.push(`- They have chosen the ${name} spread ${count} times recently.`);
  }
  if (!lines.length) return null;
  return ["Patterns in their record (counted, not inferred; you may state these as fact):", ...lines].join("\n");
}

function renderRecentQuestions(recent: SavedReading[], shortDate: (ms: number) => string): string | null {
  const qs = recent
    .flatMap((r) => (r.question.trim() ? [`- ${shortDate(r.createdAt)}: "${r.question.trim()}"`] : []))
    .slice(0, QUOTED_QUESTIONS);
  if (!qs.length) return null;
  return [
    "The last few things they asked, newest first, as background for recognising " +
      "where they are, not a list of subjects to return to:",
    ...qs,
  ].join("\n");
}

export function assembleContext(opts: {
  profile: Profile;
  attunement: Attunement;
  /** Newest first. */
  readings: SavedReading[];
  scope?: ContextScope;
  threadId?: string | null;
  threadReadingIds?: Set<string>;
  now?: number;
  safetyCarry?: boolean;
  shortDate?: (ms: number) => string;
}): OracleContext {
  const scope = opts.scope ?? "Continuing";
  const now = opts.now ?? Date.now();
  const threadId = opts.threadId ?? null;
  const ids = opts.threadReadingIds ?? new Set<string>();
  const safetyFacts = renderSafetyFacts(opts.profile, now, opts.safetyCarry ?? false);
  if (scope === "FreshCast") return { block: safetyFacts ?? "", dueLoops: [], scope };

  const recent = (threadId !== null ? opts.readings.filter((r) => ids.has(r.id)) : opts.readings).slice(0, RECENT_READINGS);
  const dueLoops = opts.attunement.openLoops
    .filter((l) => l.closedAt === null && now >= l.checkInAfter && ids.has(l.readingId))
    .sort((a, b) => a.issuedAt - b.issuedAt);

  const sections: string[] = [];
  let spent = 0;
  const offer = (text: string | null) => {
    if (!text || !text.trim()) return;
    if (spent + text.length > BUDGET_CHARS) return;
    sections.push(text);
    spent += text.length + 1;
  };
  offer(safetyFacts);
  offer(renderIdentity(opts.profile));
  offer(renderAttunement(opts.attunement, scope, threadId));
  if (!trims(scope)) {
    offer(renderDueLoops(dueLoops, now));
    offer(renderPatterns(recent));
    offer(renderRecentQuestions(recent, opts.shortDate ?? defaultShortDate));
  }
  return { block: sections.join("\n"), dueLoops, scope };
}

const defaultShortDate = fmtShortDateApp;
