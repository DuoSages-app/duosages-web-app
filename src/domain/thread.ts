// DuoSages Web — thread rules shared with the phones (Thread.kt, Safety.kt).

import { THREAD_MAX_TURNS, type Thread, type Turn } from "./models";

export const readingTurnId = (readingId: string) => `${readingId}-cast`;

export function withTurn(t: Thread, turn: Turn): Thread {
  const unprompted = turn.kind === "CheckIn";
  return {
    ...t,
    turns: [...t.turns, turn].slice(-THREAD_MAX_TURNS),
    lastTouched: unprompted ? t.lastTouched : Math.max(t.lastTouched, turn.at),
    status: t.status === "Resting" && !unprompted ? "Open" : t.status,
  };
}

export const withTurnIfAbsent = (t: Thread, turn: Turn): Thread =>
  t.turns.some((x) => x.id === turn.id) ? t : withTurn(t, turn);

export const readingIds = (t: Thread) => t.turns.flatMap((x) => (x.kind === "Reading" && x.readingId ? [x.readingId] : []));

// ── Safety ───────────────────────────────────────────────────────────────────

export type SafetyWire = "none" | "ask_first" | "red";
export const safetyFromWire = (v: string | null | undefined): SafetyWire => {
  const w = (v ?? "").trim().toLowerCase();
  return w === "ask_first" || w === "red" ? w : "none";
};

export const SAFETY_CARRY_MILLIS = 12 * 60 * 60 * 1000;

export function threadSafety(t: Thread): SafetyWire {
  for (let i = t.turns.length - 1; i >= 0; i--) {
    const s = t.turns[i]!.safety;
    if (s !== null && s !== undefined) return safetyFromWire(s);
  }
  return "none";
}

export function lastRedAt(t: Thread): number | null {
  for (let i = t.turns.length - 1; i >= 0; i--) if (safetyFromWire(t.turns[i]!.safety) === "red") return t.turns[i]!.at;
  return null;
}

/** Another conversation in the last 12 hours raised a safety question that is unresolved. */
export function unresolvedRedWithin(list: Thread[], now: number, exceptId: string | null, window = SAFETY_CARRY_MILLIS): boolean {
  return list.some((t) => {
    if (t.id === exceptId || t.deleted || threadSafety(t) === "none") return false;
    const at = lastRedAt(t);
    return at !== null && now - at < window;
  });
}
