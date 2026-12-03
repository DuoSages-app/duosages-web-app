// DuoSages Web — the cast: coins, hexagram, and the deck ordered by them
// (the twin of domain/Casting.kt, CastRandom.kt and RitualViewModel).
//
// Traditional order: the six coin tosses come first and build the hexagram; the cast then
// shuffles and cuts the deck; the cards are drawn from that ordering by the seeker's hand.
// Every random draw comes from the browser's CSPRNG (crypto.getRandomValues), stirred
// with the seeker's own touches, so the cast is never predictable and never re-rolled.

import type { DrawnCard, TarotCardData } from "../data/tarot";
import { drawnCardFrom } from "../data/tarot";
import { castChangedSource, castSource, type HexagramCast } from "../data/iching";
import type { SpreadSnapshot } from "../data/spreads";

// The coin rules live with the hexagram data; re-exported here for the ritual.
import { lineFromCoins, hexagramFromTosses, type CoinFace } from "../data/iching";
export { lineFromCoins, hexagramFromTosses, type CoinFace };

// ── Randomness ───────────────────────────────────────────────────────────────

const fmix32 = (h: number) => {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/**
 * What the seeker's hand put into the cast: pointer positions, timings and motion,
 * folded into four 32-bit lanes. It never replaces the CSPRNG; it is XORed into it, so
 * the hand stirs the cast without any way to steer or weaken it.
 */
export class EntropyPool {
  private readonly lanes = new Uint32Array(4);
  private next = 0;
  samples = 0;

  mix(...values: number[]) {
    for (const v of values) {
      const bits = Math.floor(v * 1000) ^ Math.floor(performance.now() * 1000);
      const lane = this.next;
      this.lanes[lane] = fmix32((this.lanes[lane] ?? 0) ^ bits ^ Math.imul(lane + 1, 0x9e3779b9));
      this.next = (this.next + 1) & 3;
    }
    this.samples++;
  }

  word(counter: number): number {
    const l = this.lanes;
    return fmix32((l[0] ?? 0) ^ fmix32((l[1] ?? 0) ^ fmix32((l[2] ?? 0) ^ fmix32((l[3] ?? 0) ^ counter))));
  }
}

/** A uniform [0, 1) source: CSPRNG words, XORed with the hand's entropy. */
export function castRandom(hand?: EntropyPool): () => number {
  const buffer = new Uint32Array(64);
  let at = buffer.length;
  let counter = 0;
  const word = () => {
    if (at >= buffer.length) {
      crypto.getRandomValues(buffer);
      at = 0;
    }
    let v = buffer[at++] ?? 0;
    if (hand) v = (v ^ hand.word(++counter)) >>> 0;
    return v;
  };
  // 53 bits, so every double in [0, 1) is reachable.
  return () => ((word() >>> 5) * 67108864 + (word() >>> 6)) / 9007199254740992;
}

export const tossCoin = (rand: () => number): CoinFace => (rand() < 0.5 ? "H" : "T");

/** Fisher–Yates with the given source. */
export function shuffled<T>(list: readonly T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const REVERSED_CHANCE = 0.38;

/** Shuffled, then cut at the hexagram's number; each card's fall (upright/reversed) fixed. */
export function deckOrderForCast(
  deck: readonly TarotCardData[],
  cast: HexagramCast,
  rand: () => number,
): { card: TarotCardData; reversed: boolean }[] {
  const s = shuffled(deck, rand);
  const cut = castSource(cast).number % s.length;
  const cutDeck = [...s.slice(cut), ...s.slice(0, cut)];
  return cutDeck.map((card) => ({ card, reversed: rand() < REVERSED_CHANCE }));
}

// ── The ritual's record of one cast ──────────────────────────────────────────

/** Holds the cast while the ritual runs. One per attempt; never re-rolled. */
export class RitualCast {
  readonly entropy = new EntropyPool();
  readonly rand = castRandom(this.entropy);
  private readonly tosses: CoinFace[][] = [];
  private cast: HexagramCast | null = null;
  private order: { card: TarotCardData; reversed: boolean }[] | null = null;

  get coinTosses(): readonly CoinFace[][] {
    return this.tosses;
  }
  get lines(): number[] {
    return this.tosses.map(lineFromCoins);
  }
  get complete() {
    return this.tosses.length === 6;
  }

  /** Records a toss the seeker's hand made (physics decided the faces). */
  land(faces: CoinFace[]) {
    if (this.tosses.length < 6) this.tosses.push([...faces]);
  }

  /** The faces for line `line` (0-based), tossing it now if it has not fallen yet. */
  tossFor(line: number): CoinFace[] {
    while (this.tosses.length <= line) this.tosses.push([tossCoin(this.rand), tossCoin(this.rand), tossCoin(this.rand)]);
    return this.tosses[line]!;
  }

  get hexagram(): HexagramCast {
    this.cast ??= hexagramFromTosses(this.tosses);
    return this.cast;
  }

  /** The deck as the coins and the hand left it. Fixed on first use. */
  deckOrder(deck: readonly TarotCardData[]) {
    this.order ??= deckOrderForCast(deck, this.hexagram, this.rand);
    return this.order;
  }
}

/** Mirrors the Kotlin @Serializable Casting. */
export interface Casting {
  id: string;
  question: string;
  spreadName: string;
  depth: string;
  system: string;
  cards: DrawnCard[];
  hexagram: HexagramCast;
  createdAt: number;
  drawnByHand: boolean;
  deckName: string;
  deckId: string;
  ichingDeckId: string;
  spread: SpreadSnapshot | null;
}

export const isOpenReading = (question: string) => question.trim() === "";

export function cardsFromPicks(
  order: { card: TarotCardData; reversed: boolean }[],
  picks: number[],
  positions: string[],
  allowReversed: boolean,
): DrawnCard[] {
  return picks.map((idx, i) => {
    const o = order[idx]!;
    return drawnCardFrom(o.card, o.reversed && allowReversed, positions[i] ?? "");
  });
}

export const primaryNumber = (cast: HexagramCast) => castSource(cast).number;
export const changedNumber = (cast: HexagramCast) =>
  cast.changing.length > 0 ? castChangedSource(cast).number : null;

export const newReadingId = () => `r-${crypto.randomUUID()}`;
export const newThreadId = () => `th-${crypto.randomUUID()}`;
