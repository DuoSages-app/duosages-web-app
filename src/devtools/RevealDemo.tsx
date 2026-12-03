// Development only: the reveal and its room with sample cards, no session and no network.
// Routed at /dev/reveal under `npm run dev`; never part of a production build.

import { useEffect, useMemo, useRef, useState } from "react";
import { FULL_TAROT_DECK, CARD_STEM_BY_CODE, drawnCardFrom } from "../data/tarot";
import { loadCatalog, plateUrl, tarotDeckFor } from "../decks/decks";
import { StageBackdrop } from "../stage/Backdrop";
import { inkOver, sceneFor, type StageScene } from "../stage/scene";
import { EMPHASISED } from "../stage/motion";
import { ContinueButton, RevealPager } from "../ritual/Reveal";
import s from "../ritual/ritual.module.css";

export default function RevealDemo() {
  useEffect(() => void loadCatalog(), []);
  const deck = tarotDeckFor("");
  const cards = useMemo(() => [7, 30, 51].map((i, j) => drawnCardFrom(FULL_TAROT_DECK[i]!, j === 2, ["Situation", "Action", "Outcome"][j]!)), []);
  const [revealed, setRevealed] = useState(cards.map(() => false));
  const [page, setPage] = useState(0);
  const [scenes, setScenes] = useState<(StageScene | null)[]>([]);
  const [back, setBack] = useState<StageScene | null>(null);
  useEffect(() => {
    void sceneFor("/img/card_back-360.webp").then(setBack);
    void Promise.all(cards.map((c) => sceneFor(plateUrl(deck, CARD_STEM_BY_CODE.get(c.code)!, "card")))).then(setScenes);
  }, [cards, deck]);
  const scene = revealed[page] ? (scenes[page] ?? back) : back;
  const start = useRef(performance.now());
  const all = revealed.every(Boolean);
  return (
    <div className={`${s.screen} ${s.room}`} style={{ "--room-ink": inkOver(scene?.topTone) } as React.CSSProperties}>
      <StageBackdrop scene={scene} alpha={() => EMPHASISED(Math.min(1, (performance.now() - start.current) / 1100))} fadeMs={1400} />
      <div className={s.column}>
        <header className={s.header}>
          <span className={s.mono}>Casting</span>
          <span className={s.mono}>03 / 03</span>
        </header>
        <p className={s.question}>“Should I take the new role?”</p>
        <div className={s.stage}>
          <RevealPager cards={cards} positions={["Situation", "Action", "Outcome"]} deck={deck} revealed={revealed} ink={inkOver(scene?.topTone)} onTurn={(i) => setRevealed((r) => r.map((v, j) => v || j === i))} onPage={setPage} />
        </div>
        <footer className={s.footer}>{all ? <ContinueButton onClick={() => setRevealed(cards.map(() => false))} /> : null}</footer>
      </div>
    </div>
  );
}
