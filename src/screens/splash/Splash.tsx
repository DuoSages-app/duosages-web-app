// DuoSages Web — the opening (the twin of onboarding/SplashScreen.kt).
//
// The almanac's page turns onto the room: at night a candle is lit and its light finds
// the table and the two who wait; in the morning the day comes in over the ridge and finds
// them the same way.
//
//    0ms  the page — the theme's own page colour, as the document underneath it
//  260    the page lifts at its right edge and turns over, with the weight of paper
// 1300    a wick takes (night) · the sky begins to pale (morning)
// 1400    the light travels: brass, wood, coins, cards…
// 2200    …and finds the two who wait
// 3050    the name is written in ink
// 4000    settled — the gate may hand over
//
// The room is one <canvas> drawn by one requestAnimationFrame loop from one clock; the
// name is real text whose reveal and rise are transforms and opacity written by the same
// loop. React renders this component a handful of times in its life (night/morning, the
// Plus mark, leaving), never per frame.
//
// Plays once per page load (intro.ts). Later mounts, and prefers-reduced-motion, open on
// the settled picture.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { settings } from "../../state/app";
import { entitlement, isPlus } from "../../state/entitlement";
import { observable, useObservable } from "../../state/observable";
import { prefersReducedMotion } from "../../stage/motion";
import { introSettled, settleIntro } from "./intro";
import { Beats, MORNING, NIGHT, PARKED_MS, SETTLE_MS, Stage, drawRoom, emph, seg, type Paintings } from "./room";
import s from "./splash.module.css";

// ─── The paintings ─────────────────────────────────────────────────────────────────────

const PAINTINGS = {
  night: { sages: "/img/splash/sages.webp", table: "/img/splash/table.webp", ground: "/img/splash/ground.webp" },
  morning: {
    sages: "/img/splash/sages_morning.webp",
    table: "/img/splash/table_morning.webp",
    ground: "/img/splash/ground_morning.webp",
  },
} as const;
const CARD_BACK = "/img/splash/card_back.webp";

/** Settled loads: the image, or null if it failed (then it simply isn't drawn). */
const loaded = new Map<string, HTMLImageElement | null>();
const loading = new Map<string, Promise<void>>();

function load(src: string): Promise<void> {
  let p = loading.get(src);
  if (!p) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    p = img.decode().then(
      () => void loaded.set(src, img),
      () => void loaded.set(src, img.complete && img.naturalWidth > 0 ? img : null),
    );
    loading.set(src, p);
  }
  return p;
}

function loadPaintings(night: boolean): Promise<void> {
  const v = night ? PAINTINGS.night : PAINTINGS.morning;
  return Promise.all([load(v.sages), load(v.table), load(v.ground), load(CARD_BACK)]).then(() => undefined);
}

function paintings(night: boolean): Paintings {
  const v = night ? PAINTINGS.night : PAINTINGS.morning;
  return { sages: loaded.get(v.sages), table: loaded.get(v.table), ground: loaded.get(v.ground), cardBack: loaded.get(CARD_BACK) };
}

// ─── Night or morning ──────────────────────────────────────────────────────────────────
//
// Chosen exactly as the app chooses dark mode: the seeker's appearance setting, and the
// system's when that is null. Until the settings have been read from this browser, the
// choice main.tsx applied before the first paint stands in for them.

function storedChoice(): boolean | null {
  try {
    const t = localStorage.getItem("duosages.theme");
    return t === "dark" ? true : t === "light" ? false : null;
  } catch {
    return null;
  }
}

/** Read before the app's first effect can rewrite it. */
const bootChoice = storedChoice();
const settingsRead = observable(false);

const darkQuery = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
const systemDark = () => darkQuery?.matches ?? false;
const watchSystem = (onChange: () => void) => {
  darkQuery?.addEventListener("change", onChange);
  return () => darkQuery?.removeEventListener("change", onChange);
};

// The splash is the first thing on screen: start fetching its paintings now.
void loadPaintings(bootChoice ?? systemDark());

function useNight(): boolean {
  const chosen = useObservable(settings.value, (v) => v.themeIsDark);
  const read = useObservable(settingsRead);
  const system = useSyncExternalStore(watchSystem, systemDark, systemDark);
  useEffect(() => {
    if (read) return;
    // Idempotent: boot() awaits the same load.
    const done = () => settingsRead.set(true);
    void settings.load().then(done, done);
  }, [read]);
  if (chosen !== null) return chosen;
  if (!read && bootChoice !== null) return bootChoice;
  return system;
}

// ─── The opening ───────────────────────────────────────────────────────────────────────

/** How long the clock may wait for the paintings before it starts without them. */
const PAINTINGS_WAIT_MS = 2500;
/** The gate never waits on the opening longer than this, whatever the frames do (a tab
 *  opened in the background gets no animation frames at all). */
const HANDOVER_DEADLINE_MS = SETTLE_MS + 3000;

export default function Splash(props: {
  /** The gate has handed over: the room lifts away, then [onLeft]. */
  leaving?: boolean;
  onLeft?: () => void;
}) {
  const { leaving = false, onLeft } = props;
  const night = useNight();
  const plus = useObservable(entitlement, isPlus);
  const [play] = useState(() => !introSettled.get() && !prefersReducedMotion());

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);
  const wipeRef = useRef<HTMLSpanElement>(null);
  const inkRef = useRef<HTMLSpanElement>(null);
  const subRef = useRef<HTMLDivElement>(null);

  /** What the loop reads each frame, written outside React's render. */
  const live = useRef({ night, redraw: () => {} });

  useLayoutEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const title = titleRef.current;
    const wipe = wipeRef.current;
    const ink = inkRef.current;
    const sub = subRef.current;
    const ctx = canvas?.getContext("2d");
    if (!root || !canvas || !title || !wipe || !ink || !sub || !ctx) {
      settleIntro();
      return;
    }

    let w = 0;
    let h = 0;
    let dpr = 1;
    let stage: Stage | null = null;
    let stageNight: boolean | null = null;
    let clock = play ? 0 : PARKED_MS;
    let ready = !play;
    let running = false;
    let steady = 0;
    let prev = -1;
    let raf = 0;
    let fired = false;
    let lastTi = -1;
    let lastSu = -1;

    // The name, written in ink: a soft-edged wipe from the left (a clip moving right while
    // the text inside moves left by the same amount), rising 10px; the subtitle fades in
    // and rises 6px.
    const writeName = (t: number) => {
      const ti = emph(seg(t, Beats.TITLE0, Beats.TITLE1));
      if (ti !== lastTi) {
        lastTi = ti;
        title.style.transform = `translate3d(0,${(1 - ti) * 10}px,0)`;
        wipe.style.transform = `translate3d(${(ti - 1) * 100}%,0,0)`;
        ink.style.transform = `translate3d(${(1 - ti) * 125}%,0,0)`;
      }
      const su = emph(seg(t, Beats.SUB0, Beats.SUB1));
      if (su !== lastSu) {
        lastSu = su;
        sub.style.opacity = String(su);
        sub.style.transform = `translate3d(0,${(1 - su) * 6}px,0)`;
      }
    };

    const draw = () => {
      if (w < 1 || h < 1) return;
      const isNight = live.current.night;
      const light = isNight ? NIGHT : MORNING;
      if (!stage || stageNight !== isNight) {
        stage = new Stage(w, h, light.tableAspect);
        stageNight = isNight;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawRoom(ctx, clock, paintings(isNight), stage, light);
      writeName(clock);
    };

    const resize = () => {
      const r = root.getBoundingClientRect();
      w = r.width;
      h = r.height;
      // Capped at 2: the room is soft paintings and gradients, and a 3x full-screen canvas
      // costs more per frame than it shows.
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      stage = null;
      draw();
    };

    // The wipe's clip is the text's width plus a quarter, the soft edge's run.
    const fit = () => {
      const tw = ink.offsetWidth;
      wipe.style.width = `${tw * 1.25}px`;
      wipe.style.marginRight = `${-tw * 0.25}px`;
    };

    const sizes = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.target === root) resize();
        else fit();
      }
    });
    sizes.observe(root);
    sizes.observe(ink);
    fit();
    resize();

    const timers: ReturnType<typeof setTimeout>[] = [];

    if (play) {
      // The first frames of a cold start are heavy (the paintings decode). A clock started
      // on frame one would leap past the page turn before anyone saw it, so it waits for
      // the paintings and two frames that arrive on time, and thereafter no single frame
      // may advance it more than 80ms.
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        if (prev >= 0) {
          const dt = now - prev;
          if (!running) {
            if (ready) {
              steady = dt <= 40 ? steady + 1 : 0;
              if (steady >= 2) running = true;
            }
          } else {
            clock += Math.min(dt, 80);
          }
        }
        prev = now;
        draw();
        if (!fired && clock >= SETTLE_MS) {
          fired = true;
          settleIntro();
        }
      };
      void loadPaintings(live.current.night).then(() => {
        ready = true;
      });
      timers.push(setTimeout(() => (ready = true), PAINTINGS_WAIT_MS));
      timers.push(setTimeout(settleIntro, HANDOVER_DEADLINE_MS));
      raf = requestAnimationFrame(frame);
    } else {
      // The settled picture: drawn when something changes, otherwise still.
      live.current.redraw = draw;
      settleIntro();
    }

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      sizes.disconnect();
      live.current.redraw = () => {};
    };
  }, [play]);

  // Night or morning: the loop picks it up on its next frame; the settled picture redraws.
  useEffect(() => {
    live.current.night = night;
    live.current.redraw();
    let current = true;
    void loadPaintings(night).then(() => current && live.current.redraw());
    return () => {
      current = false;
    };
  }, [night]);

  // The room lifts away; if the end of the animation is never reported, go anyway.
  useEffect(() => {
    if (!leaving || !onLeft) return;
    const t = setTimeout(onLeft, 700);
    return () => clearTimeout(t);
  }, [leaving, onLeft]);

  return (
    <div
      ref={rootRef}
      className={`${s.splash} ${night ? s.night : s.morning} ${leaving ? s.leaving : ""}`}
      aria-busy={!leaving}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onLeft?.();
      }}
    >
      <canvas ref={canvasRef} className={s.canvas} aria-hidden="true" />
      <div className={s.name}>
        <p ref={titleRef} className={s.title}>
          <span ref={wipeRef} className={s.wipe}>
            <span ref={inkRef} className={s.ink}>
              DuoSages
            </span>
          </span>
        </p>
        <div ref={subRef} className={s.subGroup}>
          <p className={s.sub}>Tarot · I Ching</p>
          {/* A member's opening says so, under the name. */}
          {plus ? (
            <span className={s.plus}>
              <svg viewBox="0 0 8 8" width="8" height="8" aria-hidden="true">
                <path d="M4 0Q5.44 2.56 8 4Q5.44 5.44 4 8Q2.56 5.44 0 4Q2.56 2.56 4 0Z" fill="currentColor" />
              </svg>
              Plus
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
