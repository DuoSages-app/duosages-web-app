// DuoSages Web — the daily draw (DailyViewModel + DailyRepository).
//
// One card and one hexagram a day, cast once and never re-rolled: the first device to
// draw for a day wins on every device (DailyMerger), and this one never overwrites a day
// it already holds.

import { observable } from "./observable";
import { attunement, daily, profile, readings } from "./app";
import { journal } from "./selectors";
import { requestDaily, type DailyInsight } from "../cloud/oracle";
import { OracleError } from "../cloud/oracleTransport";
import { authState } from "../cloud/auth";
import { userOf } from "../cloud/types";
import { assembleContext } from "../domain/oracleContext";
import { castRandom, deckOrderForCast, hexagramFromTosses, tossCoin } from "../domain/casting";
import { localDayKey } from "../domain/dates";
import { castSource, type HexagramCast } from "../data/iching";
import { FULL_TAROT_DECK, drawnCardFrom, type DrawnCard } from "../data/tarot";
import type { Json } from "../domain/models";

export interface DailyData {
  card: DrawnCard;
  hexagram: HexagramCast;
  insight: DailyInsight;
}

export type DailyState =
  | { kind: "loading" }
  | { kind: "ready"; day: string; data: DailyData }
  | { kind: "guest"; day: string; card: DrawnCard; hexagram: HexagramCast }
  | { kind: "failed"; message: string; signIn: boolean };

export const dailyState = observable<DailyState>({ kind: "loading" });

/** The draw waiting for its insight, kept so a retry reads the same card. */
let pending: { day: string; card: DrawnCard; hexagram: HexagramCast } | null = null;

function draw(day: string) {
  if (pending?.day === day) return pending;
  const rand = castRandom();
  const hexagram = hexagramFromTosses(Array.from({ length: 6 }, () => [tossCoin(rand), tossCoin(rand), tossCoin(rand)]));
  const top = deckOrderForCast(FULL_TAROT_DECK, hexagram, rand)[0]!;
  // As DailyViewModel: the deck as the cast ordered it, its top card, fallen as it fell.
  const card = drawnCardFrom(top.card, top.reversed, "TODAY");
  pending = { day, card, hexagram };
  return pending;
}

export function dailyFor(day: string): DailyData | null {
  const r = daily.entries.get().get(day);
  return r?.value && !r.deleted && r.value.data.card && r.value.data.insight ? (r.value.data as unknown as DailyData) : null;
}

let loading: string | null = null;

export async function loadDaily(force = false) {
  const day = localDayKey();
  const held = dailyFor(day);
  if (held) return dailyState.set({ kind: "ready", day, data: held });
  if (!userOf(authState.get())) {
    const { card, hexagram } = draw(day);
    return dailyState.set({ kind: "guest", day, card, hexagram });
  }
  if (loading === day && !force) return;
  loading = day;
  dailyState.set({ kind: "loading" });
  try {
    const { card, hexagram } = draw(day);
    const recent = [...daily.entries.get().values()]
      .flatMap((r) => (r.value && !r.deleted && r.key < day && r.value.data.card ? [r.value] : []))
      .sort((a, b) => (a.day < b.day ? 1 : -1))
      .slice(0, 7)
      .map((r) => {
        const d = r.data as unknown as DailyData;
        const hex = castSource(d.hexagram);
        return { day: r.day, card: `${d.card.name}${d.card.reversed ? " (Reversed)" : ""}`, hexagram: `${hex.number} ${hex.name}`, practice: d.insight?.practice ?? "" };
      });
    const insight = await requestDaily({
      card,
      hexagram,
      context: assembleContext({ profile: profile.value.get(), attunement: attunement.value.get(), readings: journal(readings.entries.get()) }),
      recent,
    });
    const data: DailyData = { card, hexagram, insight };
    // Another device may have drawn first while this one waited: theirs stands.
    if (!dailyFor(day)) {
      const insightJson: Json = {};
      for (const [k, v] of Object.entries(insight)) if (v) insightJson[k] = v;
      await daily.put(day, {
        day,
        deleted: false,
        updatedAt: Date.now(),
        data: { card: card as unknown as Json, hexagram: hexagram as unknown as Json, insight: insightJson },
      });
      pending = null;
    }
    dailyState.set({ kind: "ready", day, data: dailyFor(day) ?? data });
  } catch (e) {
    const err = e instanceof OracleError ? e : null;
    dailyState.set({ kind: "failed", message: err?.message ?? "Couldn't draw today's card.", signIn: err?.kind === "signIn" });
  } finally {
    loading = null;
  }
}

/** "Save to journal": the whole draw as a reading, so it reopens as itself. */
export async function saveDailyToJournal(day: string, data: DailyData) {
  const id = `daily-${day}`;
  if (readings.entries.get().get(id)?.value) return;
  const now = Date.now();
  const i = data.insight;
  const synthesis: Json = {};
  const reading = [i.oracle, i.seer, i.both].filter((x) => x.trim()).join("\n\n");
  if (reading) synthesis.reading = reading;
  if (i.both) synthesis.answer = i.both;
  if (i.oracle) synthesis.tarot = i.oracle;
  if (i.seer) synthesis.iching = i.seer;
  if (i.practice) synthesis.practice = i.practice;
  await readings.put(id, {
    id,
    createdAt: now,
    updatedAt: now,
    deleted: false,
    depth: "DAILY",
    system: "BOTH",
    question: "Daily Ritual",
    excerpt: i.both,
    cardCodes: [data.card.code],
    hex: castSource(data.hexagram).number,
    changedHex: null,
    voiceId: null,
    threadId: null,
    threadTitle: null,
    threadPosition: null,
    isFollowUp: false,
    notes: [],
    payload: { cards: [data.card] as unknown as Json, hexagram: data.hexagram as unknown as Json, synthesis },
  });
}
