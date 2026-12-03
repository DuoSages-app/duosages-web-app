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
import { plateUrl, tarotDeckFor, loadCatalog } from "../../decks/decks";
import { settings } from "../../state/app";
import { HexagramLines } from "../../reading/HexagramLines";
import { Body, Button, Label, Muted } from "../../ui/components/ui";
import s from "../../app/shell.module.css";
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

  return (
    <main className={`${s.content} ds-fade`}>
      <Label>{fmtFullDate(Date.now())}</Label>
      <h1 className={s.sectionTitle}>Today's Draw</h1>

      {card && hexagram && hex ? (
        <section className={d.draw} aria-label="Today's card and hexagram">
          <figure className={d.cardFig}>
            <div className={d.card}>{stem ? <img src={plateUrl(deck, stem, "card")} alt="" className={card.reversed ? d.rev : undefined} decoding="async" /> : null}</div>
            <figcaption>
              <span className={d.name}>{card.name}</span>
              {card.reversed ? <span className={d.revLabel}>Reversed</span> : null}
            </figcaption>
          </figure>
          <figure className={d.hexFig}>
            <HexagramLines lines={hexagram.lines} moving size={72} />
            <figcaption>
              <span className={d.hexNumber}>Hexagram {hex.number}</span>
              <span className={d.name}>{hex.name}</span>
            </figcaption>
          </figure>
        </section>
      ) : null}

      {state.kind === "loading" ? (
        <div className={d.drawing} aria-busy="true">
          <img src="/img/mascot_meditate.webp" alt="" width={96} height={96} />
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
