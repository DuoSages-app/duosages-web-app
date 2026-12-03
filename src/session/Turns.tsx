// DuoSages Web — the pieces of a conversation (SessionScreen.kt's turn bodies).
//
// Chat-shaped, not a chat app: only what the seeker says sits in a bubble. The Sages
// speak as prose on the page, and a reading lands as a staged block with its cards.

import { useEffect, useRef, type ReactNode } from "react";
import { CARD_STEM_BY_CODE, type DrawnCard } from "../data/tarot";
import { tarotDeckFor, plateUrl } from "../decks/decks";
import { fmtShortDate } from "../domain/dates";
import { paragraphsOf } from "../domain/text";
import type { SavedReading } from "../domain/models";
import { synthesisFromJson, essence } from "../domain/synthesis";
import { useLongPress } from "./ReportReply";
import s from "./session.module.css";

export const NOT_PEOPLE_LINE = "Readings are computer generated.";

export function NotPeopleLine() {
  return <p className={s.notPeople}>{NOT_PEOPLE_LINE}</p>;
}

export function SageTurn(props: { label?: string; text: string; onReport?: () => void; children?: ReactNode }) {
  const press = useLongPress(props.onReport);
  return (
    <div className={s.turnIn} {...press}>
      <p className={s.sageLabel}>{props.label ?? "The Sages"}</p>
      {paragraphsOf(props.text).map((p, i) => (
        <p key={i} className={s.sageText}>
          {p}
        </p>
      ))}
      {props.children}
    </div>
  );
}

export function SeekerTurn(props: { text: string; fromReading?: boolean }) {
  return (
    <div className={`${s.bubbleRow} ${s.turnIn}`}>
      {props.fromReading ? <span className={s.fromReading}>From the reading</span> : null}
      <div className={s.bubble}>{props.text}</div>
    </div>
  );
}

export function NoteTurn(props: { text: string }) {
  return (
    <div className={`${s.note} ${s.turnIn}`}>
      <p className={s.noteLabel}>Your note</p>
      <p className={s.noteText}>{props.text}</p>
    </div>
  );
}

export function ReadingTurn(props: { reading: SavedReading | null; deleted: boolean; onOpen: () => void }) {
  const r = props.reading;
  if (!r) {
    return (
      <p className={`${s.readingGone} ${s.turnIn}`}>
        {props.deleted ? "You deleted this reading." : "This reading isn't on this device yet."}
      </p>
    );
  }
  const cards = Array.isArray(r.payload.cards) ? (r.payload.cards as unknown as DrawnCard[]) : [];
  const deckId = typeof r.payload.deckId === "string" ? r.payload.deckId : "";
  const deck = tarotDeckFor(deckId);
  const syn = synthesisFromJson(r.payload.synthesis);
  return (
    <button className={`${s.readingCard} ${s.turnIn}`} onClick={props.onOpen}>
      <span className={s.readingHead}>
        <span>A reading</span>
        <span>{fmtShortDate(r.createdAt)}</span>
      </span>
      <p className={s.readingQ}>{r.question.trim() || "An open reading"}</p>
      {cards.length ? (
        <span className={s.thumbs} aria-hidden>
          {cards.slice(0, 7).map((c) => {
            const stem = CARD_STEM_BY_CODE.get(c.code);
            return (
              <span key={c.code} className={s.thumb}>
                {stem ? <img src={plateUrl(deck, stem, "thumb")} alt="" loading="lazy" decoding="async" className={c.reversed ? s.thumbRev : undefined} /> : null}
              </span>
            );
          })}
        </span>
      ) : null}
      {syn ? <p className={s.readingEssence}>{essence(syn)}</p> : null}
    </button>
  );
}

export function Thinking() {
  return (
    <div className={s.thinking} role="status" aria-label="The Sages are thinking">
      <img src="/img/mascot_avatar.webp" alt="" width={26} height={26} className={s.thinkingAvatar} />
      <span className={s.thinkingLabel}>The Sages</span>
      <span className={s.thinkingDots} aria-hidden>
        <span />
        <span />
        <span />
      </span>
    </div>
  );
}

/** Keeps the newest turn in view as the conversation grows, without fighting the reader. */
export function useStickToBottom(dep: unknown) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (!el) return;
    const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 220;
    if (nearBottom || dep) el.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [dep]);
  return end;
}
