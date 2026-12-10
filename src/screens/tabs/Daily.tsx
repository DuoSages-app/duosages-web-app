// DuoSages Web — Daily: today's card and hexagram, and what the Sages make of them
// (DailyScreen.kt).

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { readings } from "../../state/app";
import { useObservable } from "../../state/observable";
import { dailyState, loadDaily, saveDailyToJournal } from "../../state/daily";
import { authState } from "../../cloud/auth";
import { userOf } from "../../cloud/types";
import { goToAuth } from "../../state/launch";
import { fmtFullDate } from "../../domain/dates";
import { castSource } from "../../data/iching";
import { CARD_STEM_BY_CODE } from "../../data/tarot";
import { catalog, plateUrl, resolveIChingDeck, tarotDeckFor, loadCatalog } from "../../decks/decks";
import { entitlement, opensDeck } from "../../state/entitlement";
import { HexagramCard } from "../../iching/HexagramCard";
import { hexagramPages, openStage, originOf, tarotPages } from "../../stage/store";
import { localDayKey } from "../../domain/dates";
import { settings } from "../../state/app";
import { HexagramLines } from "../../reading/HexagramLines";
import { Body, Button, Label, Muted } from "../../ui/components/ui";
import s from "../../app/shell.module.css";

let turnedOn = "";
import d from "./daily.module.css";

type Lens = "both" | "oracle" | "seer";

export default function Daily() {
  const state = useObservable(dailyState);
  const signedIn = useObservable(authState, (a) => !!userOf(a));
  const deckId = useObservable(settings.value, (v) => v.deckId);
  const [lens, setLens] = useState<Lens>("both");
  const savedToday = useObservable(readings.entries, (e) => (state.kind === "ready" ? !!e.get(`daily-${state.day}`)?.value : false));

  useEffect(() => {
    void loadCatalog();
    void loadDaily();
    // A new day while the tab stays open gets a new draw.
    const onVisible = () => document.visibilityState === "visible" && void loadDaily();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [signedIn]);

  const card = state.kind === "ready" ? state.data.card : state.kind === "guest" ? state.card : null;
  const hexagram = state.kind === "ready" ? state.data.hexagram : state.kind === "guest" ? state.hexagram : null;
  const deck = tarotDeckFor(deckId);
  const stem = card ? CARD_STEM_BY_CODE.get(card.code) : undefined;
  const hex = hexagram ? castSource(hexagram) : null;
  const ichingDeckId = useObservable(settings.value, (v) => v.ichingDeckId);
  const decks = useObservable(catalog);
  const ent = useObservable(entitlement);
  // With an I Ching deck chosen, the day's hexagram is its card, the size of the day's Tarot card.
  const ichingDeck = resolveIChingDeck(ichingDeckId, decks, (x) => opensDeck(ent, x));
  // The day's card turns over by itself, once per visit per day (DailyScreen.kt).
  const [turnNow] = useState(() => {
    const today = localDayKey();
    if (turnedOn === today) return false;
    turnedOn = today;
    return true;
  });

  return (
    <main className={`${s.content} ${d.page} ds-fade`}>
      <header className={d.head}>
        <Label>{fmtFullDate(Date.now())}</Label>
        <h1 className={s.sectionTitle}>Today's Draw</h1>
      </header>

      {card && hexagram && hex ? (
        <section className={`${d.draw} ${ichingDeck ? d.drawCards : ""}`} aria-label="Today's card and hexagram">
          <figure className={d.cardFig}>
            <button
              className={`${d.card} ${turnNow ? d.turning : ""}`}
              aria-label={`${card.name}${card.reversed ? ", reversed" : ""}. Open`}
              onClick={(e) => openStage({ pages: tarotPages([card], deck), index: 0, origin: originOf(e.currentTarget), openSheet: true, title: deck.name })}
            >
              <span className={d.cardFace}>{stem ? <img src={plateUrl(deck, stem, "card")} alt="" className={card.reversed ? d.rev : undefined} decoding="async" /> : null}</span>
              <span className={d.cardBack}>
                <img src="/img/card_back-360.webp" alt="" />
              </span>
            </button>
            <figcaption>
              <span className={d.name}>{card.name}</span>
              {card.reversed ? <span className={d.revLabel}>Reversed</span> : null}
            </figcaption>
          </figure>
          <figure
            className={`${d.hexFig} ${ichingDeck ? d.hexCardFig : ""}`}
            role="button"
            tabIndex={0}
            aria-label={`${hex.name}. Open`}
            onClick={(e) => openStage({ pages: hexagramPages(hexagram, ichingDeck), index: 0, origin: originOf(e.currentTarget), openSheet: true, title: ichingDeck?.name ?? "I Ching", cast: hexagram })}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), e.currentTarget.click())}
          >
            {ichingDeck ? (
              <HexagramCard number={hex.number} lines={hexagram.lines} deck={ichingDeck} name={hex.name} className={turnNow ? d.dealIn : undefined} />
            ) : (
              <HexagramLines lines={hexagram.lines} moving size={72} />
            )}
            <figcaption>
              <span className={d.hexNumber}>Hexagram {hex.number}</span>
              <span className={d.name}>{hex.name}</span>
            </figcaption>
          </figure>
        </section>
      ) : null}

      {state.kind === "loading" ? (
        <div className={d.drawing} aria-busy="true">
          <img className="ds-mascot" src="/img/mascot_meditate.webp" alt="" width={96} height={96} />
          <Muted>The Sages are drawing the day…</Muted>
        </div>
      ) : null}

      {state.kind === "failed" ? (
        <div className={d.failed} role="alert">
          <Muted>{state.message}</Muted>
          {state.signIn ? <Button onClick={goToAuth}>Sign in</Button> : <Button onClick={() => void loadDaily(true)}>Try again</Button>}
        </div>
      ) : null}

      {state.kind === "guest" ? (
        <div className={d.failed}>
          <Muted>Sign in to hear what the Sages make of today's card.</Muted>
          <Button onClick={goToAuth}>Sign in or create an account</Button>
        </div>
      ) : null}

      {state.kind === "ready" ? (
        <section className={d.insight}>
          <h2 className={d.insightTitle}>Today's Insight</h2>
          <div className={d.lenses} role="tablist" aria-label="Whose view">
            {(
              [
                ["both", "Both"],
                ["oracle", "Tarot"],
                ["seer", "I-Ching"],
              ] as const
            ).map(([v, label]) => (
              <button key={v} role="tab" aria-selected={lens === v} className={d.lens} onClick={() => setLens(v)}>
                {label}
              </button>
            ))}
          </div>
          <div className={d.lensBody} key={lens}>
            <Body size={17}>{state.data.insight[lens] || state.data.insight.both}</Body>
          </div>
          {state.data.insight.practice.trim() ? (
            <div className={d.practice}>
              <p className={d.practiceLabel}>Today's practice</p>
              <Body size={16}>{state.data.insight.practice}</Body>
            </div>
          ) : null}
          <div className={d.actions}>
            <Button variant="outline" onClick={() => void saveDailyToJournal(state.day, state.data)} disabled={savedToday}>
              {savedToday ? "Saved to journal" : "Save to journal"}
            </Button>
            <Link to="/session" search={{ daily: state.day }} className={d.talk}>
              Talk it through with the Sages
            </Link>
          </div>
          <p className={d.footnote}>This draw is yours for today only. Tomorrow brings a new card and a new line.</p>
        </section>
      ) : null}
    </main>
  );
}
