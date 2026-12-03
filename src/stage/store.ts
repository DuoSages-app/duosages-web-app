// DuoSages Web — what the card stage is asked to show (CardStageRequest), and the page
// builders every screen uses to open it.

import type { ReactNode } from "react";
import { observable } from "../state/observable";
import { CARD_STEM_BY_CODE, type DrawnCard } from "../data/tarot";
import { castChangedSource, castSource, type HexagramCast } from "../data/iching";
import { plateUrl, type DeckTheme } from "../decks/decks";

export interface StagePage {
  /** Card code, "HEX-42" for an I Ching card, "FIG-42" for a drawn figure. */
  code: string;
  name: string;
  reversed: boolean;
  /** The spread position ("Past"), or a role ("The hexagram cast"). */
  position: string;
  meta: string;
  plate: { thumb: string; card: string; full: string } | null;
  /** A hexagram page's lines, bottom first (6/7/8/9), drawn when there is no plate. */
  lines?: number[];
  /** The hexagram this page shows, for its meaning. */
  hexagram?: number;
}

export interface StageRequest {
  id: number;
  pages: StagePage[];
  index: number;
  /** Where the tapped card sits on screen. Null grows from a little below centre. */
  origin: DOMRect | null;
  /** Arrive with the meaning up (a card tapped in a reading). */
  openSheet: boolean;
  /** The header: the deck's name, or "I Ching". */
  title: string;
  /** Under the card in place of the swipe hint (a deck's own actions). */
  footer?: ReactNode;
  /** The cast the I Ching pages come from: its moving lines. */
  cast?: HexagramCast | null;
}

export const stageRequest = observable<StageRequest | null>(null);
let serial = 0;

export function openStage(r: Omit<StageRequest, "id" | "openSheet" | "title"> & { openSheet?: boolean; title?: string }) {
  if (r.pages.length === 0) return;
  stageRequest.set({
    ...r,
    id: ++serial,
    index: Math.min(Math.max(0, r.index), r.pages.length - 1),
    openSheet: r.openSheet ?? false,
    title: r.title ?? "",
  });
}

export const closeStage = () => stageRequest.set(null);

/** The element's box, for the hero to lift from. */
export const originOf = (el: Element | null | undefined) => el?.getBoundingClientRect() ?? null;

const tiers = (deck: DeckTheme, stem: string) => ({
  thumb: plateUrl(deck, stem, "thumb"),
  card: plateUrl(deck, stem, "card"),
  full: plateUrl(deck, stem, "full"),
});

export function tarotPages(cards: DrawnCard[], deck: DeckTheme): StagePage[] {
  return cards.map((c) => {
    const stem = CARD_STEM_BY_CODE.get(c.code);
    return { code: c.code, name: c.name, reversed: c.reversed, position: c.position, meta: c.meta, plate: stem ? tiers(deck, stem) : null };
  });
}

const two = (n: number) => String(n).padStart(2, "0");
export const hexStem = (n: number) => `Hexagram_${two(n)}`;

/**
 * A cast as stage pages, in the order a reading reads them: its card (when there is an I
 * Ching deck), its drawn figure with the moving lines, then the same two for the hexagram
 * it becomes (HexagramStage.kt).
 */
export function hexagramPages(cast: HexagramCast, deck: DeckTheme | null): StagePage[] {
  const out: StagePage[] = [];
  const add = (n: number, name: string, lines: number[], role: string) => {
    if (deck) out.push({ code: `HEX-${two(n)}`, name, reversed: false, position: role, meta: `Hexagram ${n}`, plate: tiers(deck, hexStem(n)), lines, hexagram: n });
    out.push({ code: `FIG-${two(n)}`, name, reversed: false, position: role, meta: `Hexagram ${n}`, plate: null, lines, hexagram: n });
  };
  const src = castSource(cast);
  add(src.number, src.name, cast.lines, "The hexagram cast");
  if (cast.changing.length > 0) {
    const changed = castChangedSource(cast);
    add(changed.number, changed.name, [...changed.lines], "Resulting hexagram");
  }
  return out;
}

/** Every card of a deck, for its preview. */
export function deckPages(deck: DeckTheme, cards: { code: string; name: string; meta: string }[]): StagePage[] {
  return cards.flatMap((c) => {
    if (deck.kind === "iching") {
      const n = Number(c.code.slice(4));
      return [{ code: c.code, name: c.name, reversed: false, position: "", meta: c.meta, plate: tiers(deck, hexStem(n)), hexagram: n }];
    }
    const stem = CARD_STEM_BY_CODE.get(c.code);
    return stem ? [{ code: c.code, name: c.name, reversed: false, position: "", meta: c.meta, plate: tiers(deck, stem) }] : [];
  });
}
