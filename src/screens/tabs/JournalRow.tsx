// DuoSages Web — one reading in the Journal (ReadingRow in JournalScreen.kt).
//
// Both halves of the cast as pictures: the cards in the deck they were drawn from, and the
// hexagram, and what it becomes, as cards of the same size (the reading's I Ching deck, or
// the drawn tile). The hexagrams never give way; past four cards a count says how many more.

import { Link } from "@tanstack/react-router";
import { CARD_STEM_BY_CODE, TAROT_BY_CODE, type DrawnCard } from "../../data/tarot";
import { castChangedSource, castSource, hexagramByNumber, type HexagramCast } from "../../data/iching";
import { plateUrl, readingIChingDeck, tarotDeckFor, type DeckTheme } from "../../decks/decks";
import { HexagramCard } from "../../iching/HexagramCard";
import { HexagramLines } from "../../reading/HexagramLines";
import { OPEN_READING_TITLE } from "../../domain/text";
import type { SavedReading } from "../../domain/models";
import j from "./journalRow.module.css";

const MAX_ROW_CARDS = 4;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n: number) => String(n).padStart(2, "0");
/** "Oct 05, 16:20" (fmtShortDateTime). */
const shortDateTime = (ms: number) => {
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${p2(d.getDate())}, ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

function drawnCards(r: SavedReading): { code: string; name: string; reversed: boolean }[] {
  const cards = Array.isArray(r.payload.cards) ? (r.payload.cards as unknown as DrawnCard[]) : [];
  if (cards.length) return cards.map((c) => ({ code: c.code, name: c.name, reversed: !!c.reversed }));
  return r.cardCodes.map((code) => ({ code, name: TAROT_BY_CODE.get(code)?.name ?? code, reversed: false }));
}

function castOf(r: SavedReading): HexagramCast | null {
  const h = r.payload.hexagram as unknown as HexagramCast | undefined;
  return h && Array.isArray(h.lines) && h.lines.length === 6 ? { ...h, changing: Array.isArray(h.changing) ? h.changing : [] } : null;
}

export function JournalRow(props: { reading: SavedReading; session: string | null; decks: DeckTheme[]; chosenIChing: DeckTheme | null; width: number }) {
  const r = props.reading;
  const deck = tarotDeckFor(typeof r.payload.deckId === "string" ? r.payload.deckId : "");
  const deckNamed = typeof r.payload.deckId === "string" && r.payload.deckId ? deck.name : null;
  const ichingDeck = readingIChingDeck(typeof r.payload.ichingDeckId === "string" ? r.payload.ichingDeckId : "", props.decks, props.chosenIChing);
  const cast = castOf(r);
  const primary = cast ? castSource(cast) : hexagramByNumber(r.hex);
  const castLines = cast?.lines ?? (primary ? [...primary.lines] : null);
  const becomes = cast && cast.changing.length > 0 ? castChangedSource(cast) : null;
  const hexName = primary?.name.split(" · ").pop() ?? `Hexagram ${r.hex}`;

  const cards = drawnCards(r);
  const tiles = (castLines ? 1 : 0) + (becomes ? 1 : 0);
  const tilesWidth = tiles === 0 ? 0 : 10 + 52 * tiles + (tiles === 2 ? 16 : 0);
  const fitting = Math.floor((props.width - 32 - tilesWidth + 6) / 58);
  const shown = cards.length <= Math.min(fitting, MAX_ROW_CARDS) ? cards.length : Math.max(1, Math.min(fitting, MAX_ROW_CARDS + 1) - 1);
  const notes = r.notes.filter((n) => !n.deleted && n.text.trim()).length;

  const hexTile = (number: number, lines: number[], changing: number[], name: string) =>
    ichingDeck ? (
      <HexagramCard number={number} lines={lines} deck={ichingDeck} width={52} name={name} />
    ) : (
      <span className={j.tile} role="img" aria-label={`Hexagram ${number}, ${name}`}>
        <span className={j.tileFigure}>
          <HexagramLines lines={changing.length ? lines : lines.map((v) => (v === 7 || v === 9 ? 7 : 8))} moving={changing.length > 0} size={26} />
        </span>
        <span className={j.tileNumber}>{p2(number)}</span>
      </span>
    );

  return (
    <Link to="/reading/$id" params={{ id: r.id }} className={j.row} preload="intent">
      <div className={j.head}>
        <span className={j.when}>
          {shortDateTime(r.createdAt)}
          <span className={j.depth}>{r.depth}</span>
        </span>
        <span className={j.hexName}>{hexName}</span>
      </div>

      {props.session ? (
        <span className={j.session}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 6h14M5 12h10M5 18h7" />
          </svg>
          {props.session}
        </span>
      ) : null}

      <div className={j.cast}>
        <div className={j.cards}>
          {cards.slice(0, shown).map((c, i) => {
            const stem = CARD_STEM_BY_CODE.get(c.code);
            return (
              <span key={`${c.code}-${i}`} className={j.card} role="img" aria-label={`${c.name}${c.reversed ? ", reversed" : ""}`}>
                {stem ? <img src={plateUrl(deck, stem, "thumb")} alt="" loading="lazy" decoding="async" className={c.reversed ? j.rev : undefined} /> : null}
              </span>
            );
          })}
          {cards.length > shown ? <span className={j.more}>+{cards.length - shown}</span> : null}
        </div>
        {castLines && primary ? (
          <div className={j.hexes}>
            {hexTile(primary.number, castLines, cast?.changing ?? [], primary.name)}
            {becomes ? (
              <>
                <span className={j.arrow} aria-hidden>
                  →
                </span>
                {hexTile(becomes.number, [...becomes.lines], [], becomes.name)}
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className={j.question}>{r.question.trim() || OPEN_READING_TITLE}</p>
      {r.excerpt ? <p className={j.excerpt}>{r.excerpt}</p> : null}
      {notes || deckNamed ? (
        <p className={j.foot}>
          {notes ? <span className={j.notes}>{`${notes} note${notes === 1 ? "" : "s"}`}</span> : null}
          {notes && deckNamed ? " · " : null}
          {deckNamed ? <span>{deckNamed}</span> : null}
        </p>
      ) : null}
    </Link>
  );
}
