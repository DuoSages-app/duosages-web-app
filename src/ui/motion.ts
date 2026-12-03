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
