// DuoSages Web — a hexagram's card from an I Ching deck (HexagramCardView.kt).
//
// The plate is the whole face: it carries its own figure, name and number, so nothing is
// added on it. Which lines moved in this cast is said beside the card, never on it. Until
// the plate arrives (or if it fails) the drawn six lines stand in on a plain card.

import { useState } from "react";
import { plateUrl, hexagramStem, type DeckTheme } from "../decks/decks";
import { HexagramLines } from "../reading/HexagramLines";
import s from "./hexagramCard.module.css";

export function HexagramCard(props: {
  number: number;
  /** Bottom first; drawn without moving marks while the plate is missing, as the plate's own figure is. */
  lines: number[];
  deck: DeckTheme;
  /** In px; leave out to fill the container's width. */
  width?: number;
  name?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const w = props.width;
  const tier = w !== undefined && w <= 130 ? "thumb" : "card";
  const radius = w === undefined ? 12 : Math.min(13, Math.max(5, w * 0.1));
  return (
    <span
      className={`${s.card} ${props.className ?? ""}`}
      style={{ width: w ?? "100%", borderRadius: radius }}
      role="img"
      aria-label={props.name || `Hexagram ${props.number}`}
    >
      {!loaded || failed ? (
        <span className={s.figure}>
          <HexagramLines lines={props.lines.map((v) => (v === 7 || v === 9 ? 7 : 8))} size={Math.round((w ?? 140) * 0.5)} />
        </span>
      ) : null}
      {failed ? null : (
        <img
          src={plateUrl(props.deck, hexagramStem(props.number), tier)}
          srcSet={tier === "thumb" ? `${plateUrl(props.deck, hexagramStem(props.number), "thumb")} 1x, ${plateUrl(props.deck, hexagramStem(props.number), "card")} 2x` : undefined}
          alt=""
          loading="lazy"
          decoding="async"
          className={loaded ? s.in : undefined}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
