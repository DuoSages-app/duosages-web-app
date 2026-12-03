// DuoSages Web — the reading the Sages write (ReadingSynthesis in GeminiClient.kt).
//
// Stored inside a reading's payload as `synthesis`. Written with Kotlin's field names and
// with empty fields left out, as kotlinx does, so a phone reads a web reading exactly as
// it reads its own.

import type { Json } from "./models";

export interface KeyInsight {
  title: string;
  body: string;
}

export interface TarotCardText {
  number: number;
  text: string;
}

export interface ReadingSynthesis {
  reading: string;
  keyInsights: KeyInsight[];
  answer: string;
  trajectory: string;
  tarot: string;
  tarotCards: TarotCardText[];
  iching: string;
  convergence: string;
  jungian: string;
  takeaway: string;
  keepInMind: string;
  explore: string[];
  practice: string;
  /** Legacy single-block readings from before the sectioned format. */
  cards: string;
  synthesis: string;
  safety: string;
  help: string;
}

const STRING_FIELDS = [
  "reading", "answer", "trajectory", "tarot", "iching", "convergence", "jungian",
  "takeaway", "keepInMind", "practice", "cards", "synthesis", "safety", "help",
] as const;

export function emptySynthesis(): ReadingSynthesis {
  return {
    reading: "", keyInsights: [], answer: "", trajectory: "", tarot: "", tarotCards: [], iching: "",
    convergence: "", jungian: "", takeaway: "", keepInMind: "", explore: [], practice: "",
    cards: "", synthesis: "", safety: "", help: "",
  };
}

const s = (v: unknown) => (typeof v === "string" ? v : "");

/** From a stored payload or a server response; anything missing takes its default. */
export function synthesisFromJson(raw: unknown): ReadingSynthesis | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const out = emptySynthesis();
  for (const k of STRING_FIELDS) out[k] = s(o[k]);
  out.keyInsights = Array.isArray(o.keyInsights)
    ? o.keyInsights.flatMap((x) => {
        const i = (x ?? {}) as Record<string, unknown>;
        const title = s(i.title);
        const body = s(i.body);
        return title.trim() || body.trim() ? [{ title, body }] : [];
      })
    : [];
  out.tarotCards = Array.isArray(o.tarotCards)
    ? o.tarotCards.flatMap((x) => {
        const c = (x ?? {}) as Record<string, unknown>;
        const n = typeof c.number === "number" ? c.number : 0;
        const text = s(c.text);
        return n >= 1 && text ? [{ number: n, text }] : [];
      })
    : [];
  out.explore = Array.isArray(o.explore) ? o.explore.map((e) => s(e).trim()).filter(Boolean) : [];
  return out;
}

/** The stored form: Kotlin's names, defaults omitted. */
export function synthesisToJson(x: ReadingSynthesis): Json {
  const o: { [k: string]: Json } = {};
  for (const k of STRING_FIELDS) if (x[k]) o[k] = x[k];
  if (x.keyInsights.length) o.keyInsights = x.keyInsights.map((i) => ({ title: i.title, body: i.body }));
  if (x.tarotCards.length) o.tarotCards = x.tarotCards.map((c) => ({ number: c.number, text: c.text }));
  if (x.explore.length) o.explore = [...x.explore];
  return o;
}

export const isLegacy = (x: ReadingSynthesis) => !x.reading.trim() && !!x.synthesis.trim();

const raisedWire = (w: string) => {
  const v = w.trim().toLowerCase();
  return v === "ask_first" || v === "red";
};

/** A reading the Sages replaced with a check on the seeker's safety. */
export const isSafetyReply = (x: ReadingSynthesis) =>
  raisedWire(x.safety) ||
  (!x.tarot.trim() && !x.iching.trim() && x.takeaway.toLowerCase().includes("not the moment for a reading"));

/** What the journal shows as the excerpt. */
export const essence = (x: ReadingSynthesis) => x.answer.trim() || x.synthesis.trim() || x.reading;
