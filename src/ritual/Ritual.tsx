// DuoSages Web — the casting ritual (RitualScreen.kt), in the traditional order:
//
//   CHOOSE   by your own hand, or cast for you
//   COINS    three coins, six tosses, the hexagram builds line by line
//   SHUFFLE  the coins fade; the deck storms, gathers and slams square
//   SELECT   (by hand) the shuffled deck is laid out and the seeker picks each card
//   REVEAL   the drawn cards arrive face down in a darkened room and are turned one by one
//
// The reading is requested the moment the cards are known (end of the coins for "cast
// for me", the last pick by hand), so it is written while the cards are being turned.
//
// Timing is one async script per act, like the app's LaunchedEffect; motion inside each
// act is CSS / Web Animations / one rAF loop. React renders only when an act changes.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { FULL_TAROT_DECK, CARD_STEM_BY_CODE, type DrawnCard } from "../data/tarot";
import { showPosition, snapshot, spreadById, spreadPositions } from "../data/spreads";
import { cardsFromPicks, isOpenReading, RitualCast, type Casting, type CoinFace } from "../domain/casting";
import { settings } from "../state/app";
import { completeRitual, session, type Session } from "../state/reading";
import { useObservable } from "../state/observable";
import { tarotDeckFor, plateUrl, prefetchPlates, loadCatalog } from "../decks/decks";
import { entitlement, opensDeck } from "../state/entitlement";
import { BuildingHex, TossedCoin } from "./Coins";
import { Storm } from "./Storm";
import { haptic, play, unlockAudio } from "./sounds";
import { Button } from "../ui/components/ui";
import s from "./ritual.module.css";

type Phase = "choose" | "coins" | "shuffle" | "select" | "reveal" | "complete";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The /cast route: a cast with no session around it (a direct cast). */
export default function Ritual() {
  const current = useObservable(session);
  const navigate = useNavigate();
  useEffect(() => {
    if (!current) void navigate({ to: "/session", replace: true });
  }, [current, navigate]);
  if (!current) return null;
  return (
    <RitualStage
      key={current.ritualId}
      session={current}
      onComplete={(id) => void navigate({ to: "/reading/$id", params: { id }, replace: true })}
      onAbandon={() => void navigate({ to: "/" })}
    />
  );
}

export function RitualStage({
  session: sess,
  onComplete,
  onAbandon,
  ready = null,
}: {
  session: Session;
  onComplete: (castingId: string) => void;
  onAbandon: () => void;
  /**
   * The safety and allowance check, still running when the ritual opens. Nothing can be
   * thrown until it says yes; a no closes the ritual (the reason is shown by the caller).
   */
  ready?: Promise<boolean> | null;
}) {
  const [gate, setGate] = useState<"pending" | "ok">(ready ? "pending" : "ok");
  const abandonRef = useRef(onAbandon);
  abandonRef.current = onAbandon;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    void ready.then((ok) => {
      if (!live) return;
      if (ok) setGate("ok");
      else abandonRef.current();
    });
    return () => {
      live = false;
    };
  }, [ready]);
  const prefs = useMemo(() => settings.value.get(), []);
  const spread = useMemo(() => spreadById(sess.spreadId), [sess.spreadId]);
  const positions = useMemo(() => spreadPositions(spread), [spread]);
  const shownPositions = useMemo(() => positions.map((p) => showPosition(p, sess.spreadOptions)), [positions, sess.spreadOptions]);
  const ritual = useRef(new RitualCast()).current;
  const alive = useRef(true);
  useEffect(() => {
    // Set on mount, not only at creation: StrictMode mounts, unmounts and mounts again.
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const [phase, setPhase] = useState<Phase>("choose");
  const [soundOn, setSoundOn] = useState(prefs.soundEffects);
  const sound = useRef(soundOn);
  sound.current = soundOn;
  const vibrate = prefs.vibration;

  // Coins
  const [linesDrawn, setLinesDrawn] = useState(0);
  const [castingLine, setCastingLine] = useState(1);
  const [tossing, setTossing] = useState(false);
  const [faces, setFaces] = useState<CoinFace[] | null>(null);
  const [byHand, setByHand] = useState(false);
  const autoCoins = useRef(false);
  const tossBusy = useRef(false);
  const [coinsLeaving, setCoinsLeaving] = useState(false);
  // Shuffle / select / reveal
  const [storming, setStorming] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [cards, setCards] = useState<DrawnCard[] | null>(null);
  const [revealed, setRevealed] = useState<boolean[]>(() => positions.map(() => false));
  const [page, setPage] = useState(0);
  const [continueShown, setContinueShown] = useState(false);
  const castingRef = useRef<Casting | null>(null);
  const [questionWhole, setQuestionWhole] = useState(false);

  // The chosen deck if this account may use it (a lapsed Plus deck falls back to the
  // default rather than casting from artwork that is no longer theirs).
  const deck = useMemo(() => {
    const chosen = tarotDeckFor(prefs.deckId);
    return opensDeck(entitlement.get(), chosen) ? chosen : tarotDeckFor("");
  }, [prefs.deckId]);
  useEffect(() => void loadCatalog(), []);

  // Every touch on the stage stirs the cast's entropy.
  const stir = useCallback(
    (e: { clientX: number; clientY: number; timeStamp: number }) => ritual.entropy.mix(e.clientX, e.clientY, e.timeStamp),
    [ritual],
  );

  /** Fixes the cards and starts the reading. Never twice for one cast. */
  const commit = useCallback(
    (drawn: DrawnCard[], drawnByHand: boolean) => {
      if (castingRef.current) return;
      const casting: Casting = {
        id: sess.ritualId,
        question: sess.question,
        spreadName: spread.name,
        depth: sess.depth,
        system: sess.system,
        cards: drawn,
        hexagram: ritual.hexagram,
        createdAt: Date.now(),
        drawnByHand,
        deckName: deck.name,
        deckId: deck.id,
        ichingDeckId: prefs.ichingDeckId,
        spread: snapshot(spread, sess.spreadOptions),
      };
      castingRef.current = completeRitual(casting);
      setCards(drawn);
      // The plates are needed in a few seconds: start them now.
      prefetchPlates(drawn.flatMap((c) => (CARD_STEM_BY_CODE.get(c.code) ? [plateUrl(deck, CARD_STEM_BY_CODE.get(c.code)!, "card")] : [])));
    },
    [deck, prefs.ichingDeckId, ritual, sess, spread],
  );

  const firstCards = useCallback(
    () => cardsFromPicks(ritual.deckOrder(FULL_TAROT_DECK), positions.map((_, i) => i), positions, prefs.reversedCards),
    [positions, prefs.reversedCards, ritual],
  );

  // ── One toss of three coins ──────────────────────────────────────────────
  const tossLine = useCallback(
    async (line: number) => {
      setCastingLine(line + 1);
      setTossing(true);
      setFaces(null);
      await sleep(850);
      if (!alive.current) return;
      setFaces(ritual.tossFor(line));
      setTossing(false);
      await sleep(520);
      if (!alive.current) return;
      setLinesDrawn(line + 1);
    },
    [ritual],
  );

  /** After the sixth line: the coins leave, the deck storms. */
  const afterCoins = useCallback(
    async (auto: boolean) => {
      await sleep(900);
      if (!alive.current) return;
      if (auto) commit(firstCards(), false);
      setCoinsLeaving(true);
      await sleep(550);
      if (!alive.current) return;
      setPhase("shuffle");
      haptic(30, vibrate);
      setStorming(true);
    },
    [commit, firstCards, vibrate],
  );

  const autoRef = useRef(false);

  async function choose(auto: boolean) {
    unlockAudio();
    autoRef.current = auto;
    setPhase("coins");
    if (auto || reducedMotion()) {
      setByHand(false);
      await sleep(600);
      for (let line = 0; line < 6; line++) {
        if (!alive.current) return;
        await tossLine(line);
        await sleep(430);
      }
      await afterCoins(auto);
    } else {
      setByHand(true);
    }
  }

  // Settings → "Cast for me" by default: no question asked, the cast simply begins.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (gate === "ok" && prefs.autoDraw && phase === "choose" && !autoStarted.current) {
      autoStarted.current = true;
      void choose(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gate]);

  // By hand: a tap (or Space / Enter) throws the next line.
  const handToss = useCallback(async () => {
    if (phase !== "coins" || !byHand || tossBusy.current || autoCoins.current) return;
    const line = ritual.coinTosses.length;
    if (line >= 6) return;
    tossBusy.current = true;
    await tossLine(line);
    tossBusy.current = false;
    if (line === 5) void afterCoins(false);
  }, [afterCoins, byHand, phase, ritual, tossLine]);

  async function finishCoinsAuto() {
    if (autoCoins.current) return;
    autoCoins.current = true;
    while (tossBusy.current) await sleep(50);
    await sleep(250);
    for (let line = ritual.coinTosses.length; line < 6; line++) {
      if (!alive.current) return;
      await tossLine(line);
      await sleep(430);
    }
    await afterCoins(false);
  }

  useEffect(() => {
    if (phase !== "coins" || !byHand) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        ritual.entropy.mix(e.timeStamp, e.key.length);
        void handToss();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [byHand, handToss, phase, ritual]);

  // ── Storm ends: by hand → select; cast for me → the room ───────────────────
  const onStormDone = useCallback(async () => {
    await sleep(420);
    if (!alive.current) return;
    setStorming(false);
    if (autoRef.current) {
      setPhase("reveal");
    } else {
      setPhase("select");
    }
  }, []);

  // ── Select ─────────────────────────────────────────────────────────────────
  const order = phase === "select" ? ritual.deckOrder(FULL_TAROT_DECK) : null;
  const pick = (idx: number) => {
    if (picked.includes(idx) || picked.length >= positions.length) return;
    haptic(12, vibrate);
    play("card_square", { enabled: sound.current, volume: 0.35, pitch: 1.2 });
    setPicked((p) => [...p, idx]);
  };
  const autoPick = () => {
    const free = ritual.deckOrder(FULL_TAROT_DECK).map((_, i) => i).filter((i) => !picked.includes(i));
    setPicked((p) => [...p, ...free.slice(0, positions.length - p.length)]);
  };
  useEffect(() => {
    if (phase !== "select" || picked.length !== positions.length) return;
    commit(cardsFromPicks(ritual.deckOrder(FULL_TAROT_DECK), picked, positions, prefs.reversedCards), true);
    const t = setTimeout(() => alive.current && setPhase("reveal"), 700);
    return () => clearTimeout(t);
  }, [commit, phase, picked, positions, prefs.reversedCards, ritual]);

  // ── Reveal ─────────────────────────────────────────────────────────────────
  const allTurned = phase === "reveal" && revealed.every(Boolean);
  useEffect(() => {
    if (!allTurned) return setContinueShown(false);
    const t = setTimeout(() => setContinueShown(true), 650);
    return () => clearTimeout(t);
  }, [allTurned]);

  const pager = useRef<HTMLDivElement>(null);
  const turn = (i: number) => {
    if (revealed[i]) return;
    haptic(20, vibrate);
    play("card_square", { enabled: sound.current, volume: 0.6 });
    setRevealed((r) => r.map((v, j) => (j === i ? true : v)));
    // Move on to the next face-down card after the flip has been seen.
    const next = revealed.findIndex((v, j) => !v && j !== i);
    if (next >= 0) {
      setTimeout(() => {
        const el = pager.current;
        if (el) el.scrollTo({ left: next * el.clientWidth, behavior: reducedMotion() ? "auto" : "smooth" });
      }, 1100);
    }
  };
  useEffect(() => {
    const el = pager.current;
    if (!el || phase !== "reveal") return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setPage(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [phase]);

  function toReading() {
    if (phase !== "reveal" || !castingRef.current) return;
    setPhase("complete");
    haptic(40, vibrate);
    const id = castingRef.current.id;
    setTimeout(() => onComplete(id), 320);
  }

  // ── Chrome ─────────────────────────────────────────────────────────────────
  const inRoom = phase === "reveal" || phase === "complete";
  const step = phase === "choose" || phase === "coins" ? "01 / 03" : phase === "shuffle" || phase === "select" ? "02 / 03" : "03 / 03";
  const handsOn = !autoRef.current && (phase === "coins" || phase === "select");
  let hint: string | null = null;
  if (phase === "coins" && byHand && linesDrawn === 0 && !tossing && !autoCoins.current) hint = "Tap or press space to cast";
  if (phase === "select") hint = `Choose ${positions.length - picked.length} more`;
  if (phase === "reveal" && !allTurned) hint = "Tap a card to turn it";

  return (
    <div className={`${s.screen} ${inRoom ? s.room : ""}`}>
      <div className={s.column}>
        <header className={s.header}>
          <div className={s.headerLeft}>
            {phase === "choose" ? (
              <button className={s.iconButton} onClick={onAbandon} aria-label="Back">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
            ) : null}
            <span className={s.mono}>Casting</span>
          </div>
          <div className={s.headerRight}>
            {!inRoom ? (
              <button
                className={s.iconButton}
                onClick={() => setSoundOn((v) => !v)}
                aria-label={soundOn ? "Sound on" : "Sound off"}
                aria-pressed={soundOn}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 9h4l5-4v14l-5-4H4z" />
                  {soundOn ? <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="M16 9l5 6M21 9l-5 6" />}
                </svg>
              </button>
            ) : null}
            <span className={s.mono}>{step}</span>
          </div>
        </header>
        <p
          className={`${s.question} ${questionWhole ? s.questionWhole : ""}`}
          onClick={() => setQuestionWhole((w) => !w)}
        >
          {isOpenReading(sess.question) ? "No question. Read what falls." : `“${sess.question}”`}
        </p>

        <div
          className={s.stage}
          onPointerDown={(e) => {
            stir(e);
            if (phase === "coins" && byHand) void handToss();
          }}
          onPointerMove={(e) => e.pressure > 0 && stir(e)}
        >
          {phase === "choose" ? <Choose preset={prefs.autoDraw} waiting={gate === "pending"} onChoose={(a) => void choose(a)} /> : null}

          {phase === "coins" ? (
            <div
              style={{
                opacity: coinsLeaving ? 0 : 1,
                transition: "opacity 550ms cubic-bezier(0.42,0,0.58,1)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
              }}
              role={byHand ? "button" : undefined}
              aria-label={byHand ? "Cast the coins" : undefined}
            >
              <div className={s.coins}>
                {[0, 1, 2].map((i) => (
                  <TossedCoin key={i} index={i} face={faces?.[i] ?? null} tossing={tossing} sound={soundOn} />
                ))}
              </div>
              <span className={`${s.mono} ${s.lineLabel}`} aria-live="polite">
                Line {Math.min(Math.max(castingLine, 1), 6)} of 6
              </span>
              <BuildingHex lines={ritual.lines} drawn={linesDrawn} />
            </div>
          ) : null}

          {phase === "shuffle" ? (
            <div className="ds-fade">
              <Storm
                running={storming}
                onBeat={(b) => {
                  if (b === "burst") haptic([10, 30, 10, 30, 10], vibrate);
                  if (b === "collapse") haptic(20, vibrate);
                  if (b === "slam") {
                    haptic(45, vibrate);
                    play("card_square", { enabled: sound.current, volume: 0.9 });
                  }
                }}
                onDone={() => void onStormDone()}
              />
            </div>
          ) : null}

          {phase === "select" && order ? (
            <SelectDeck
              count={order.length}
              picked={picked}
              slots={spread.slots.map((slot, i) => ({ label: shownPositions[i] ?? slot.label, row: slot.row, column: slot.column }))}
              onPick={pick}
            />
          ) : null}

          {inRoom && cards ? (
            <div ref={pager} className={s.pager} aria-roledescription="carousel" aria-label="Your cards">
              {cards.map((c, i) => {
                const stem = CARD_STEM_BY_CODE.get(c.code);
                return (
                  <section key={c.code} className={s.page} aria-roledescription="slide" aria-label={`${i + 1} of ${cards.length}`}>
                    <div className={s.flipWrap}>
                      <button
                        className={`${s.flipCard} ${revealed[i] ? s.turned : ""} ${c.reversed ? s.reversedCard : ""}`}
                        onClick={() => turn(i)}
                        aria-label={revealed[i] ? `${c.name}${c.reversed ? ", reversed" : ""}` : `Turn card ${i + 1}`}
                      >
                        <span className={`${s.flipSide} ${s.flipBack}`}>
                          <span className={s.cardBack} style={{ display: "block" }} />
                        </span>
                        <span className={`${s.flipSide} ${s.flipFront} ${revealed[i] ? s.glow : ""}`}>
                          {stem ? <img src={plateUrl(deck, stem, "card")} alt="" decoding="async" /> : null}
                        </span>
                      </button>
                    </div>
                    <div className={s.caption}>
                      <p className={s.captionPos}>{shownPositions[i]}</p>
                      <p className={`${s.captionName} ${revealed[i] ? "" : s.captionHidden}`}>{c.name}</p>
                      {revealed[i] && c.reversed ? <p className={s.captionRev}>Reversed</p> : null}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : null}
        </div>

        <footer className={s.footer}>
          {inRoom && cards && cards.length > 1 ? (
            <div className={s.dotsRow} aria-hidden>
              {cards.map((_, i) => (
                <span key={i} className={`${s.dot} ${revealed[i] ? s.dotOn : ""} ${i === page ? s.dotCurrent : ""}`} />
              ))}
            </div>
          ) : null}
          {hint ? <span className={s.hint}>{hint}</span> : null}
          {continueShown ? (
            <Button className="ds-enter" onClick={toReading} block>
              Read the cast
            </Button>
          ) : null}
          {handsOn && !(phase === "coins" && (linesDrawn >= 6 || autoCoins.current)) && !(phase === "select" && picked.length >= positions.length) ? (
            <button
              className={s.autoChip}
              onClick={() => (phase === "coins" ? void finishCoinsAuto() : autoPick())}
              style={{ opacity: phase === "coins" && !byHand ? 0 : 1 }}
            >
              Auto
            </button>
          ) : null}
        </footer>
      </div>
    </div>
  );
}

function Choose(props: { preset: boolean; waiting: boolean; onChoose: (auto: boolean) => void }) {
  const options = [
    { title: "By my own hand", hint: "Toss the coins, then pick your own cards from the shuffled deck", auto: false },
    { title: "Cast for me", hint: "The coins fall and your cards are drawn for you", auto: true },
  ].sort((a, b) => Number(a.auto !== props.preset) - Number(b.auto !== props.preset));
  return (
    <div className={`${s.choose} ds-enter`}>
      <h2 className={s.chooseTitle}>How will you draw?</h2>
      <p className={s.chooseBody}>
        Six coins build your I Ching hexagram, then the deck is shuffled and your cards drawn. Do it with your own hands,
        or have it done for you. By hand, Auto can finish any step for you.
      </p>
      {options.map((o) => (
        <button
          key={o.title}
          className={`${s.option} ${o.auto === props.preset ? s.optionPreset : ""}`}
          onClick={() => props.onChoose(o.auto)}
          disabled={props.waiting}
        >
          <span className={s.optionTitle}>{o.title}</span>
          <span className={s.optionHint}>{o.hint}</span>
        </button>
      ))}
      <p className={`${s.getReady} ${props.waiting ? "" : s.getReadyDone}`} role="status" aria-live="polite">
        <span className={s.spinner} aria-hidden />
        Getting the cast ready
      </p>
    </div>
  );
}

/** The shuffled deck laid out face down; the spread's places fill as cards are picked. */
function SelectDeck(props: {
  count: number;
  picked: number[];
  slots: { label: string; row: number; column: number }[];
  onPick: (i: number) => void;
}) {
  const rows = Math.max(...props.slots.map((x) => x.row));
  const cols = Math.max(...props.slots.map((x) => x.column));
  return (
    <div className={s.select}>
      <div
        className={s.slots}
        style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 58px)`, gridTemplateRows: `repeat(${rows}, auto)`, rowGap: 30, justifyContent: "center" }}
      >
        {props.slots.map((slot, i) => (
          <div
            key={i}
            className={`${s.slot} ${i < props.picked.length ? s.slotFilled : ""}`}
            style={{ gridRow: slot.row, gridColumn: slot.column }}
          >
            {i < props.picked.length ? <div className={s.cardBack} /> : null}
            <span className={s.slotLabel}>{slot.label}</span>
          </div>
        ))}
      </div>
      <div className={s.slotsSpacer} />
      <div className={s.deck} role="group" aria-label="The shuffled deck">
        {Array.from({ length: props.count }, (_, i) => (
          <button
            key={i}
            className={s.deckCard}
            style={{ animationDelay: `${Math.min(i, 40) * 12}ms` }}
            disabled={props.picked.includes(i)}
            onClick={() => props.onPick(i)}
            aria-label={`Card ${i + 1}`}
          >
            <span className={s.cardBack} style={{ display: "block" }} />
          </button>
        ))}
      </div>
    </div>
  );
}
