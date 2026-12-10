// DuoSages Web — the reveal (RevealPager + FlipRevealCard in RitualScreen.kt).
//
// The cards fill the stage with a little of each neighbour showing; the neighbours sit
// smaller and quieter and grow as they slide into place, all read from the scroll position
// in one frame callback. Each card is dealt from the stack on a spring. A tap turns only the
// card in front: the flip, a swell forward, a glow that blooms and relaxes to an ember that
// stays lit. Nothing moves the pager but the seeker. Swipe up on a turned card for its
// meaning.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CARD_STEM_BY_CODE, type DrawnCard } from "../data/tarot";
import { plateUrl, type DeckTheme } from "../decks/decks";
import { openStage, originOf, tarotPages } from "../stage/store";
import { EASE_IN_OUT, prefersReducedMotion, springEasing } from "../stage/motion";
import { useDragPager } from "../ui/motion";
import s from "./reveal.module.css";

const ASPECT = 1080 / 1740;
const GAP = 16;
const FLIP_EASE = "cubic-bezier(0.35, 0, 0.15, 1)";
const EASE_OUT_CUBIC = "cubic-bezier(0.33, 1, 0.68, 1)";
const ease = (f: (t: number) => number) => `linear(${Array.from({ length: 21 }, (_, i) => f(i / 20).toFixed(4)).join(", ")})`;

export function RevealPager(props: {
  cards: DrawnCard[];
  positions: string[];
  deck: DeckTheme;
  revealed: boolean[];
  /** The header's ink over the room behind it. */
  ink: string;
  onTurn: (i: number) => void;
  onPage: (i: number) => void;
}) {
  const { cards } = props;
  const stage = useRef<HTMLDivElement>(null);
  const pager = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 360, h: 520 });
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // As wide as the width allows with a little of each neighbour showing, or as tall as the
  // height allows under the counter.
  // A desktop window shows the cards larger; the height still decides.
  const cap = typeof matchMedia === "function" && matchMedia("(min-width: 1024px)").matches ? 480 : 360;
  const cardW = Math.max(132, Math.min(box.w - 64, (box.h - 190) * ASPECT, cap));
  const side = Math.max(0, (box.w - cardW) / 2);

  // Neighbours smaller and quieter, live with the scroll.
  useEffect(() => {
    const el = pager.current;
    if (!el) return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      const span = cardW + GAP;
      const pos = el.scrollLeft / span;
      const current = Math.round(pos);
      if (current !== pageRef.current) {
        pageRef.current = current;
        setPage(current);
        props.onPage(current);
      }
      el.querySelectorAll<HTMLElement>("[data-peek]").forEach((p) => {
        const i = Number(p.dataset.peek);
        const away = Math.min(1, Math.abs(pos - i));
        p.style.transform = `scale(${1 - 0.1 * away})`;
        p.style.opacity = String(1 - 0.35 * away);
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardW]);

  useDragPager(pager, () => cardW + GAP);

  const go = (i: number) => {
    const el = pager.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, Math.min(cards.length - 1, i)) * (cardW + GAP), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(pageRef.current + 1);
      else if (e.key === "ArrowLeft") go(pageRef.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardW]);

  const openMeaning = (i: number, el: Element) =>
    openStage({
      pages: tarotPages(cards.map((c, j) => ({ ...c, position: props.positions[j] ?? c.position })), props.deck),
      index: i,
      origin: originOf(el),
      openSheet: true,
      title: props.deck.name,
    });

  return (
    <div ref={stage} className={s.reveal}>
      <div className={s.counter} style={{ color: props.ink }}>
        <button className={s.arrow} onClick={() => go(page - 1)} disabled={page <= 0} aria-label="Previous card">
          ←
        </button>
        <div className={s.counterText}>
          <span className={s.counterLabel}>
            Card {page + 1} / {cards.length}
          </span>
          {props.positions[page] ? <span className={s.counterPos}>{props.positions[page]}</span> : null}
        </div>
        <button className={s.arrow} onClick={() => go(page + 1)} disabled={page >= cards.length - 1} aria-label="Next card">
          →
        </button>
      </div>
      <div
        ref={pager}
        className={s.pager}
        style={{ paddingInline: side, gap: GAP, scrollPaddingInline: side }}
        aria-roledescription="carousel"
        aria-label="Your cards"
      >
        {cards.map((c, i) => (
          <section key={c.code} className={s.page} style={{ width: cardW }} aria-roledescription="slide" aria-label={`${i + 1} of ${cards.length}`}>
            <Dealt index={i}>
              <div data-peek={i} className={s.peek}>
                <FlipCard
                  card={c}
                  width={cardW}
                  src={(() => {
                    const stem = CARD_STEM_BY_CODE.get(c.code);
                    return stem ? plateUrl(props.deck, stem, "card") : null;
                  })()}
                  position={props.positions[i] ?? c.position}
                  turned={props.revealed[i] ?? false}
                  current={i === page}
                  onTap={() => (i === page ? props.onTurn(i) : go(i))}
                  onMeaning={(el) => openMeaning(i, el)}
                />
              </div>
            </Dealt>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Dealt from the stack: each card in turn, on a loose spring (0.72, 200). */
function Dealt(props: { index: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const sp = springEasing(0.72, 200);
    const rot = props.index % 2 === 0 ? -7 : 7;
    el.animate(
      [
        { opacity: 0, transform: `translateY(90px) scale(0.7) rotate(${rot}deg)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: sp.ms, delay: props.index * 120, easing: sp.easing, fill: "backwards" },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className={s.dealt}>
      {props.children}
    </div>
  );
}

function FlipCard(props: {
  card: DrawnCard;
  width: number;
  src: string | null;
  position: string;
  turned: boolean;
  current: boolean;
  onTap: () => void;
  onMeaning: (el: Element) => void;
}) {
  const flipper = useRef<HTMLDivElement>(null);
  const swell = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const [initiallyTurned] = useState(props.turned);
  const wasTurned = useRef(props.turned);

  useEffect(() => {
    if (!props.turned || wasTurned.current) return;
    wasTurned.current = true;
    const f = flipper.current;
    const sw = swell.current;
    const g = glow.current;
    if (!f || !sw || !g) return;
    if (prefersReducedMotion()) {
      f.style.transform = "rotateY(180deg)";
      g.style.opacity = "0.45";
      sw.style.transform = "scale(1.021)";
      return;
    }
    let live = true;
    void (async () => {
      const flip = f.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(180deg)" }], { duration: 620, easing: FLIP_EASE, fill: "forwards" });
      await flip.finished;
      const sp = springEasing(0.5, 400);
      await sw.animate([{ transform: "scale(1)" }, { transform: "scale(1.06)" }], { duration: sp.ms, easing: sp.easing, fill: "forwards" }).finished;
      await g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, easing: EASE_OUT_CUBIC, fill: "forwards" }).finished;
      await new Promise((r) => setTimeout(r, 650));
      if (!live) return;
      await g.animate([{ opacity: 1 }, { opacity: 0.45 }], { duration: 700, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" }).finished;
      sw.animate([{ transform: "scale(1.06)" }, { transform: "scale(1.021)" }], { duration: 600, easing: ease(EASE_IN_OUT), fill: "forwards" });
    })().catch(() => {});
    return () => void (live = false);
  }, [props.turned]);

  // Swipe up on a turned card for its meaning (vertical, so the pager's sideways swipe is untouched).
  const start = useRef<{ x: number; y: number } | null>(null);
  const h = props.width / ASPECT;

  return (
    <div className={s.flipCol}>
      <div className={s.cardZone} style={{ width: props.width, height: h }}>
        <div ref={glow} className={s.glow} style={initiallyTurned ? { opacity: 0.45 } : undefined} />
        <div ref={swell} className={s.swell} style={initiallyTurned ? { transform: "scale(1.021)" } : undefined}>
          <div className={`${s.bob} ${props.turned ? "" : s.bobbing}`}>
            <div
              ref={flipper}
              className={s.flipper}
              style={initiallyTurned ? { transform: "rotateY(180deg)" } : undefined}
              role="button"
              tabIndex={props.current ? 0 : -1}
              aria-label={props.turned ? `${props.card.name}${props.card.reversed ? ", reversed" : ""}. Swipe up for its meaning` : props.current ? "Turn this card" : `Card: ${props.position}`}
              onClick={(e) => {
                if (props.turned) props.onMeaning(e.currentTarget);
                else props.onTap();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (props.turned) props.onMeaning(e.currentTarget);
                  else props.onTap();
                } else if (e.key === "ArrowUp" && props.turned) props.onMeaning(e.currentTarget);
              }}
              onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
              onPointerUp={(e) => {
                const st = start.current;
                start.current = null;
                if (!st || !props.turned) return;
                const dy = e.clientY - st.y;
                if (dy < -56 && Math.abs(e.clientX - st.x) < Math.abs(dy)) props.onMeaning(e.currentTarget);
              }}
            >
              <div className={s.back}>
                <img src="/img/card_back-360.webp" alt="" draggable={false} />
              </div>
              <div className={s.face}>
                {props.src ? <img src={props.src} alt="" draggable={false} style={props.card.reversed ? { transform: "rotate(180deg)" } : undefined} /> : null}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className={s.caption}>
        {props.turned ? (
          <div className={s.named}>
            <span className={s.capPos}>{props.position}</span>
            <span className={s.capName}>
              {props.card.name}
              {props.card.reversed ? " · Reversed" : ""}
            </span>
          </div>
        ) : (
          <span className={s.pulse}>{props.current ? "Tap to turn" : props.position}</span>
        )}
      </div>
    </div>
  );
}

/** "Continue to the reading": enters on a spring, a halo breathing behind it. */
export function ContinueButton(props: { onClick: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const sp = springEasing(0.55, 240);
    el.animate(
      [
        { opacity: 0, transform: "translateY(18px) scale(0.85)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: sp.ms, easing: sp.easing, fill: "backwards" },
    );
  }, []);
  return (
    <div ref={ref} className={s.continueWrap}>
      <span className={s.halo} aria-hidden />
      <button className={s.continue} onClick={props.onClick}>
        Continue to the reading
      </button>
    </div>
  );
}
