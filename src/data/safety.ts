// DuoSages Web — the safety state of a conversation, rule for rule with domain/Safety.kt.
//
// The oracle says which kind of reply it wrote (`safety` on the intake, converse and
// reading responses). The app records it on the turn that carried it, so it syncs with the
// conversation, and derives from those turns whether a conversation may cast, offer a cast
// or be nudged.

import type { Thread } from "../domain/models";

/** What kind of reply the Sages wrote, as the oracle labels it. */
export type SafetyLevel = "None" | "AskFirst" | "Red";

const SAFETY_WIRE: Readonly<Record<SafetyLevel, string>> = {
  /** An ordinary reply. */
  None: "none",
  /** The one direct question when a line could mean either. */
  AskFirst: "ask_first",
  /** A RED safety reply: a crisis, a medical emergency, a minor at risk. */
  Red: "red",
};

const SAFETY_LEVELS: readonly SafetyLevel[] = ["None", "AskFirst", "Red"];

export function safetyWire(level: SafetyLevel): string {
  return SAFETY_WIRE[level];
}

/** The level for a wire value. Anything unknown is ordinary, as the server treats it. */
export function safetyFromWire(value: string | null | undefined): SafetyLevel {
  const v = value?.trim().toLowerCase();
  return SAFETY_LEVELS.find((l) => SAFETY_WIRE[l] === v) ?? "None";
}

/** Not an ordinary reply: nothing offers a cast under it. */
export function safetyRaised(level: SafetyLevel): boolean {
  return level !== "None";
}

/** `SafetyLevel` as a namespace, mirroring the Kotlin enum's companion and members. */
export const SafetyLevel = {
  fromWire: safetyFromWire,
  wire: safetyWire,
  raised: safetyRaised,
} as const;

/**
 * Which help card goes under a safety reply. The numbers on it are the app's own checked
 * list (helpLines.ts); this only picks which of them apply.
 *   Crisis: suicide, self-harm, not being safe: the crisis line and the emergency number.
 *   Medical: a medical or pregnancy emergency: the emergency number, never a helpline.
 *   Child: someone under 18 at risk: the child and teen line, then the crisis line.
 *   Abuse: someone being hurt or threatened: the abuse line, then the crisis line.
 */
export type HelpKind = "None" | "Crisis" | "Medical" | "Child" | "Abuse";

const HELP_WIRE: Readonly<Record<HelpKind, string>> = {
  None: "none",
  Crisis: "crisis",
  Medical: "medical",
  Child: "child",
  Abuse: "abuse",
};

const HELP_KINDS: readonly HelpKind[] = ["None", "Crisis", "Medical", "Child", "Abuse"];

export function helpKindWire(kind: HelpKind): string {
  return HELP_WIRE[kind];
}

export function helpKindFromWire(value: string | null | undefined): HelpKind {
  const v = value?.trim().toLowerCase();
  return HELP_KINDS.find((k) => HELP_WIRE[k] === v) ?? "None";
}

export const HelpKind = {
  fromWire: helpKindFromWire,
  wire: helpKindWire,
} as const;

/** How long after a RED reply a conversation stays quiet: no check-ins, notices or nudges. */
export const SAFETY_QUIET_MILLIS = 14 * 24 * 60 * 60 * 1000;

/** How long a RED reply follows the person into a new conversation. */
export const SAFETY_CARRY_MILLIS = 12 * 60 * 60 * 1000;

/** Turns of talk a session carries (domain/Thread.kt `SESSION_TURNS`). */
export const SESSION_TURNS = 24;

/**
 * The conversation's current safety level: the label on the latest turn that carries one.
 * A later ordinary reply clears it.
 */
export function threadSafetyLevel(thread: Thread): SafetyLevel {
  for (let i = thread.turns.length - 1; i >= 0; i--) {
    const t = thread.turns[i];
    if (t && t.safety != null) return safetyFromWire(t.safety);
  }
  return "None";
}

/** When the latest RED reply in this conversation was written, if there was one. */
export function threadLastRedAt(thread: Thread): number | null {
  for (let i = thread.turns.length - 1; i >= 0; i--) {
    const t = thread.turns[i];
    if (t && safetyFromWire(t.safety) === "Red") return t.at;
  }
  return null;
}

/**
 * Whether this conversation is in its quiet period: raised now, or RED within
 * SAFETY_QUIET_MILLIS. Nothing unprompted is sent from a conversation in this state.
 */
export function inSafetyQuiet(thread: Thread, now: number): boolean {
  if (safetyRaised(threadSafetyLevel(thread))) return true;
  const red = threadLastRedAt(thread);
  return red !== null && now - red < SAFETY_QUIET_MILLIS;
}

/**
 * The person's own words in a conversation since the last reading, newest last, as
 * ["sage" | "seeker", text] pairs. Notes and staged readings carry no reply.
 */
export function talkBeforeCast(thread: Thread, limit: number = SESSION_TURNS): Array<[string, string]> {
  const ordered = [...thread.turns].sort((a, b) => a.at - b.at);
  let since = -1;
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i]?.kind === "Reading") {
      since = i;
      break;
    }
  }
  const kept = ordered.slice(since + 1).filter((t) => t.text.trim().length > 0 && t.kind !== "Note");
  return kept
    .slice(Math.max(0, kept.length - limit))
    .map((t): [string, string] => [t.kind === "Sage" || t.kind === "CheckIn" ? "sage" : "seeker", t.text]);
}

/**
 * Whether a conversation other than `exceptId` had a RED reply within `window` of `now`
 * and has not been cleared since.
 */
export function unresolvedRedWithin(
  threads: readonly Thread[],
  now: number,
  exceptId: string | null = null,
  window: number = SAFETY_CARRY_MILLIS,
): boolean {
  return threads.some((t) => {
    if (t.id === exceptId || t.deleted || !safetyRaised(threadSafetyLevel(t))) return false;
    const red = threadLastRedAt(t);
    return red !== null && now - red < window;
  });
}
