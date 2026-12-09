// DuoSages Web — the app's shared motion (components/Motion.kt, Press.kt, TopBar.kt).
//
// The phones' named springs are published once as CSS variables (an easing and its
// duration), so any stylesheet can move with them: `transition: transform
// var(--spring-snappy-ms) var(--spring-snappy)`.

import { useEffect, useRef } from "react";
import { springEasing } from "../stage/motion";

const SPRINGS: Record<string, [number, number]> = {
  snappy: [0.85, 439],
  standard: [0.82, 247],
  soft: [0.9, 130],
  bouncy: [0.68, 158],
  /** Press.kt's release: overshoots a touch. */
  release: [0.55, 400],
  "title-show": [0.52, 420],
  "title-hide": [1, 650],
  /** A picked card landing in its slot (RitualScreen.kt). */
  land: [0.55, 1500],
};

export function installSprings() {
  const root = document.documentElement.style;
  for (const [name, [d, k]] of Object.entries(SPRINGS)) {
    const sp = springEasing(d, k);
    root.setProperty(`--spring-${name}`, sp.easing);
    root.setProperty(`--spring-${name}-ms`, `${sp.ms}ms`);
  }
}

/**
 * A glass top bar whose [data-title] tucks away after 28px of scrolling down and comes
 * back after 10px up (TitleScrollFollower). Returns the ref for the bar.
 */
export function useGlassBar<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let anchor = window.scrollY;
    let hidden = false;
    let frame = 0;
    const check = () => {
      frame = 0;
      const y = window.scrollY;
      if (y <= 4) {
        anchor = y;
        if (hidden) (hidden = false), el.removeAttribute("data-hidden");
        return;
      }
      if (!hidden && y - anchor > 28) {
        hidden = true;
        anchor = y;
        el.setAttribute("data-hidden", "");
      } else if (hidden && anchor - y > 10) {
        hidden = false;
        anchor = y;
        el.removeAttribute("data-hidden");
      } else if ((!hidden && y < anchor) || (hidden && y > anchor)) {
        anchor = y;
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return ref;
}

/**
 * Lets a mouse (or pen) drag a horizontal scroll-snap pager the way a finger does, and fling
 * it a page at a time. Touch and trackpads already scroll it natively and are left alone. A
 * drag never ends in a click on whatever it started over.
 */
export function useDragPager(ref: React.RefObject<HTMLElement | null>, pageSpan: () => number) {
  const spanRef = useRef(pageSpan);
  spanRef.current = pageSpan;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let drag: { id: number; x0: number; left0: number; t0: number; moved: boolean; lastX: number; lastT: number; v: number } | null = null;
    let suppressClick = false;
    let restore = 0;

    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, a[href]")) return;
      drag = { id: e.pointerId, x0: e.clientX, left0: el.scrollLeft, t0: e.timeStamp, moved: false, lastX: e.clientX, lastT: e.timeStamp, v: 0 };
    };
    const move = (e: PointerEvent) => {
      const d = drag;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x0;
      if (!d.moved) {
        if (Math.abs(dx) < 6) return;
        d.moved = true;
        el.setPointerCapture(e.pointerId);
        window.clearTimeout(restore);
        el.style.scrollSnapType = "none";
        el.style.scrollBehavior = "auto";
        el.style.cursor = "grabbing";
      }
      e.preventDefault();
      const dt = Math.max(1, e.timeStamp - d.lastT);
      d.v = 0.7 * d.v + 0.3 * ((e.clientX - d.lastX) / dt);
      d.lastX = e.clientX;
      d.lastT = e.timeStamp;
      el.scrollLeft = d.left0 - dx;
    };
    const up = (e: PointerEvent) => {
      const d = drag;
      drag = null;
      if (!d || e.pointerId !== d.id || !d.moved) return;
      suppressClick = true;
      el.style.cursor = "";
      const span = Math.max(1, spanRef.current());
      const from = Math.round(d.left0 / span);
      const dx = e.clientX - d.x0;
      const fling = Math.abs(d.v) > 0.45 || Math.abs(dx) > span * 0.2;
      const dir = dx < 0 ? 1 : -1;
      const max = Math.round((el.scrollWidth - el.clientWidth) / span);
      const to = Math.max(0, Math.min(max, fling ? from + dir : Math.round(el.scrollLeft / span)));
      el.scrollTo({ left: to * span, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      restore = window.setTimeout(() => {
        el.style.scrollSnapType = "";
        el.style.scrollBehavior = "";
      }, 450);
    };
    const click = (e: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const dragstart = (e: DragEvent) => e.preventDefault();
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    el.addEventListener("dragstart", dragstart);
    return () => {
      window.clearTimeout(restore);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("dragstart", dragstart);
    };
  }, [ref]);
}
