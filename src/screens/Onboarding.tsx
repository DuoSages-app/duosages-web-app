// DuoSages Web — the three-page introduction (the twin of OnboardingScreen.kt).

import { useEffect, useRef, useState } from "react";
import { Body, Button, Display, Label, PageDots, QuietAction } from "../ui/components/ui";
import { completeOnboarding, launchState, setOnboardingPage } from "../state/launch";
import { useDragPager } from "../ui/motion";
import s from "./launch.module.css";

const PAGES = [
  {
    kicker: "TWO TRADITIONS, ONE CONVERSATION",
    title: "See your questions in a new light.",
    body:
      "Bring a question about relationships, work or whatever's on your mind. DuoSages combines Tarot and I Ching insights into guidance you can explore through conversation. Share your story, ask follow-up questions and talk through what comes next.",
    art: { src: "/img/hero_lantern.webp", srcSet: "/img/hero_lantern-800.webp 800w, /img/hero_lantern.webp 1600w", mascot: false },
  },
  {
    kicker: "ASK WITH CONFIDENCE",
    title: "Thoughtful questions invite deeper insights.",
    body:
      "Start with what's on your mind. Sharing a little context and what you hope to understand helps DuoSages offer more meaningful guidance. We can help you refine your question while keeping your original intent. You choose the wording that feels right.",
    art: { src: "/img/mascot_cards.webp", mascot: true },
  },
  {
    kicker: "THE JOURNAL",
    title: "Everything stays\nyours",
    body:
      "Your readings live in your account and on this device, so they follow you to your next phone and open even when you're offline.",
    art: { src: "/img/mascot_book.webp", mascot: true },
  },
];

export default function Onboarding() {
  const pager = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(() => Math.min(Math.max(launchState.get().onboardingPage, 0), PAGES.length - 1));
  const pageRef = useRef(page);
  const last = page === PAGES.length - 1;

  // Resume on the page they left, without an animated scroll on first paint.
  useEffect(() => {
    const el = pager.current;
    if (el) el.scrollLeft = page * el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track the snapped page from the scroll position. One rAF per scroll burst, so a
  // swipe never re-renders more than once a frame.
  useEffect(() => {
    const el = pager.current;
    if (!el) return;
    let frame = 0;
    // Each page's words and picture slide a little and fade as it moves off and on, as the
    // phones' pages do (±w/8, fading), here tied to the swipe itself.
    const slide = () => {
      const w = Math.max(1, el.clientWidth);
      const pos = el.scrollLeft / w;
      el.querySelectorAll<HTMLElement>("[data-slide]").forEach((node) => {
        const d = pos - Number(node.dataset.slide);
        const a = Math.min(1, Math.abs(d));
        node.style.transform = `translate3d(${d * w * 0.125}px, 0, 0)`;
        node.style.opacity = String(1 - a * 0.9);
      });
    };
    slide();
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        slide();
        const next = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
        if (next !== pageRef.current) {
          pageRef.current = next;
          setPage(next);
          setOnboardingPage(next);
        }
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  useDragPager(pager, () => pager.current?.clientWidth ?? 1);

  const goTo = (next: number) => {
    const el = pager.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: next * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <main className={s.screen}>
      <div className={s.column}>
        <header className={s.topBar}>
          <p className={s.brand}>DuoSages</p>
          <QuietAction onClick={completeOnboarding}>Skip</QuietAction>
        </header>

        <div
          ref={pager}
          className={s.pager}
          role="region"
          aria-roledescription="carousel"
          aria-label="Introduction"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" && page < PAGES.length - 1) goTo(page + 1);
            if (e.key === "ArrowLeft" && page > 0) goTo(page - 1);
          }}
        >
          {PAGES.map((p, i) => (
            <section
              key={p.kicker}
              className={s.page}
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${PAGES.length}`}
              aria-hidden={i !== page}
            >
              <div data-slide={i} className={s.slide}>
              <div className={s.art}>
                <img
                  src={p.art.src}
                  srcSet={"srcSet" in p.art ? p.art.srcSet : undefined}
                  sizes="(max-width: 560px) 100vw, 520px"
                  alt=""
                  className={p.art.mascot ? s.mascot : undefined}
                  decoding="async"
                  loading={i === 0 ? "eager" : "lazy"}
                  fetchPriority={i === 0 ? "high" : "low"}
                />
              </div>
              <Label>{p.kicker}</Label>
              <Display size={30} as="h2">
                {p.title}
              </Display>
              <Body>{p.body}</Body>
              </div>
            </section>
          ))}
        </div>

        <footer className={s.footer}>
          <PageDots count={PAGES.length} current={page} />
          <Button block onClick={() => (last ? completeOnboarding() : goTo(page + 1))}>
            {last ? "Begin" : "Next"}
          </Button>
        </footer>
      </div>
    </main>
  );
}
