// DuoSages Web — the shuffle storm: twelve card backs burst into a ring, orbit, collapse,
// split in a riffle and slam back into one pile (ShuffleStorm in RitualScreen.kt).
//
// One requestAnimationFrame loop computes the same formula as the app and writes twelve
// transforms. No React state per frame; the browser composites the layers.

import { useEffect, useRef } from "react";
import s from "./ritual.module.css";

const STORM_CARDS = 12;
const BURST_END = 0.16;
const CYCLONE_END = 0.62;
const COLLAPSE_END = 0.78;
const SPLIT_END = 0.86;
const FLIP_STAGGER = 0.4;
const DEG = Math.PI / 180;

const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

/** The storm's timeline in ms, with the easing of each act, as the app runs it. */
const ACTS: { until: number; to: number; ease: (x: number) => number }[] = [
  { until: 950, to: BURST_END, ease: (x) => 1 - (1 - x) ** 3 },
  { until: 3650, to: CYCLONE_END, ease: (x) => x },
  { until: 4500, to: COLLAPSE_END, ease: (x) => x ** 3 },
  { until: 4980, to: SPLIT_END, ease: (x) => 1 - (1 - x) ** 3 },
  { until: 5120, to: SPLIT_END, ease: (x) => x },
  // The slam overshoots and settles, like the app's CubicBezier(0.2, 1.35, 0.45, 1).
  { until: 5740, to: 1, ease: (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2 },
];
export const STORM_MS = 5740;

function clockAt(ms: number): number {
  let from = 0;
  let start = 0;
  for (const act of ACTS) {
    if (ms <= act.until) return from + (act.to - from) * act.ease((ms - start) / (act.until - start));
    from = act.to;
    start = act.until;
  }
  return 1;
}

function transformFor(index: number, t: number, breathe: number): string {
  const n = STORM_CARDS;
  const dir = index % 2 === 0 ? 1 : -1;
  const stackX = (index - n / 2) * 0.5;
  const stackY = (index - n / 2) * -1.1;
  const stackRot = (index - n / 2) * 1.3;
  const base = (index / n) * 360 - 90;
  const burst = seg(t, 0, BURST_END);
  const cyc = seg(t, BURST_END, CYCLONE_END);
  const col = seg(t, CYCLONE_END, COLLAPSE_END);
  const split = seg(t, COLLAPSE_END, SPLIT_END);
  const slam = seg(t, SPLIT_END, 1);
  const ringR = 118;
  const breatheR = 1 + 0.17 * Math.sin(cyc * 3 * 2 * Math.PI + index * 0.8);
  const radius =
    t <= 0 ? 0 : t < BURST_END ? ringR * burst : t < CYCLONE_END ? ringR * breatheR : t < COLLAPSE_END ? ringR * breatheR * (1 - col) : 0;
  const orbit = base + 55 * burst + 460 * cyc + 140 * col;
  const rad = orbit * DEG;
  const cx = Math.cos(rad) * radius;
  const cy = Math.sin(rad) * radius * 0.86; // a table, not a wall
  const riffleX = dir * 52 * (split - slam * split);
  const riffleY = -10 * Math.sin(split * Math.PI) + -6 * Math.sin(slam * Math.PI) * dir;
  const x = cx + stackX * (1 - cyc) + riffleX;
  const y = cy + stackY + riffleY + (breathe - 0.5) * 2 * (1 - t);
  const stormRot = dir * (200 * burst + 360 * cyc);
  const rotZ = t < COLLAPSE_END ? stormRot * (1 - col * col) + stackRot * col : stackRot + dir * 9 * (split - slam * split);
  const start = (index / n) * FLIP_STAGGER;
  const rotY = 720 * seg(cyc, start, start + 1 - FLIP_STAGGER);
  const scale = 1 + 0.1 * Math.sin(rad) * (radius > 0 ? 1 : 0);
  return `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotateZ(${rotZ.toFixed(2)}deg) rotateY(${rotY.toFixed(1)}deg) scale(${scale.toFixed(4)})`;
}

/**
 * Runs while `running` is true. Calls `onBeat` at the moments the app plays a haptic or
 * sound, and `onDone` when the pile has slammed square.
 */
export function Storm(props: { running: boolean; onBeat?: (beat: "burst" | "collapse" | "slam") => void; onDone?: () => void }) {
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const beatRef = useRef(props.onBeat);
  const doneRef = useRef(props.onDone);
  beatRef.current = props.onBeat;
  doneRef.current = props.onDone;

  // The resting pile, before and after.
  useEffect(() => {
    cards.current.forEach((el, i) => el && (el.style.transform = transformFor(i, 0, 0.5)));
  }, []);

  useEffect(() => {
    if (!props.running) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      cards.current.forEach((el, i) => el && (el.style.transform = transformFor(i, 1, 0.5)));
      const t = setTimeout(() => doneRef.current?.(), 600);
      return () => clearTimeout(t);
    }
    let frame = 0;
    const t0 = performance.now();
    const fired = new Set<string>();
    const tick = (now: number) => {
      const ms = now - t0;
      const t = clockAt(ms);
      const breathe = 0.5 + 0.5 * Math.sin((ms / 2400) * Math.PI * 2);
      for (let i = 0; i < STORM_CARDS; i++) {
        const el = cards.current[i];
        if (el) el.style.transform = transformFor(i, t, breathe);
      }
      const beat = (name: "burst" | "collapse" | "slam", at: number) => {
        if (ms >= at && !fired.has(name)) {
          fired.add(name);
          beatRef.current?.(name);
        }
      };
      beat("burst", 950);
      beat("collapse", 4500);
      beat("slam", 5740);
      if (ms < STORM_MS + 120) frame = requestAnimationFrame(tick);
      else doneRef.current?.();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [props.running]);

  return (
    <div className={s.storm} aria-hidden>
      {Array.from({ length: STORM_CARDS }, (_, i) => (
        <div key={i} ref={(el) => void (cards.current[i] = el)} className={s.stormCard}>
          <div className={s.cardBack} />
        </div>
      ))}
    </div>
  );
}
