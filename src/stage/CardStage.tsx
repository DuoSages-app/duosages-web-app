// DuoSages Web — the card stage (stage/CardStage.kt): one card, the whole screen, in a room
// lit by its own colours.
//
// The card lifts off the spot it was tapped and grows to centre stage over a room made of
// its own artwork. It tilts toward the finger and catches the light. Swipe sideways to page
// through the spread, pull up (or scroll, or tap the card) for the meaning, pull down to send
// it back where it came from, hold it to turn it over, pinch to look closer.
//
// Mounted once beside the router. Every frame is written straight onto the elements by one
// ticker; React renders only when the card or the request changes.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useObservable } from "../state/observable";
import { HexagramLines } from "../reading/HexagramLines";
import { StageBackdrop } from "./Backdrop";
import { StageMeaning } from "./Meaning";
import { Driven, EMPHASISED, FAST_OUT_LINEAR_IN, Ticker, VelocityTracker, haptic, prefersReducedMotion, spring, tween } from "./motion";
import { inkOver, rgba, sceneFor, type StageScene } from "./scene";
import { closeStage, stageRequest, type StagePage, type StageRequest } from "./store";
import s from "./stage.module.css";

const TILT_DEGREES = 13;
const EXIT_MS = 460;
const heroEnter = spring(0.82, 170);
const sheetSettle = spring(0.86, 380);
const tiltRelease = spring(0.42, 260);
const flipSpec = tween(560, (t) => FLIP(t));
const FLIP = (() => {
  // cubic-bezier(0.35, 0, 0.15, 1)
  const f = (x1: number, y1: number, x2: number, y2: number) => {
    const bx = (t: number) => 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3;
    const by = (t: number) => 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3;
    return (x: number) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 20; i++) {
        const m = (lo + hi) / 2;
        if (bx(m) < x) lo = m;
        else hi = m;
      }
      return by((lo + hi) / 2);
    };
  };
  return f(0.35, 0, 0.15, 1);
})();

type Rect = { x: number; y: number; w: number; h: number };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpRect = (a: Rect, b: Rect, t: number): Rect => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const centred = (cx: number, cy: number, w: number, h: number): Rect => ({ x: cx - w / 2, y: cy - h / 2, w, h });
const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

function geometry(w: number, h: number, aspect: number) {
  const centreY = h * 0.44;
  const cardH = Math.min(Math.min(h * 0.58, (w * 0.82) / aspect), Math.max(h * 0.4, 2 * (h - 180 - centreY)));
  const cardW = cardH * aspect;
  const target = centred(w / 2, centreY, cardW, cardH);
  const sheetH = h * 0.62;
  const top = 18;
  const bottom = h - sheetH - 26;
  const dockH = Math.min(bottom - top, h * 0.36);
  const dock = centred(w / 2, top + (bottom - top) / 2, dockH * aspect, dockH);
  const fallback = centred(w / 2, target.y + cardH / 2 + 90, cardW * 0.55, cardH * 0.55);
  return { w, h, cardW, cardH, target, sheetH, dock, fallback };
}

/** Mount once, above everything. Keeps the last request alive while its exit runs. */
export function CardStageHost() {
  const request = useObservable(stageRequest);
  const [shown, setShown] = useState<StageRequest | null>(null);
  useEffect(() => {
    if (request) setShown(request);
  }, [request]);
  if (!shown) return null;
  return (
    <CardStage
      key={shown.id}
      request={shown}
      dismissRequested={request?.id !== shown.id}
      onGone={() => {
        setShown((cur) => (cur?.id === shown.id ? null : cur));
        if (stageRequest.get()?.id === shown.id) closeStage();
      }}
    />
  );
}

function CardStage(props: { request: StageRequest; dismissRequested: boolean; onGone: () => void }) {
  const { request } = props;
  const pages = request.pages;
  const [index, setIndex] = useState(request.index);
  const indexRef = useRef(index);
  indexRef.current = index;
  const page = pages[index] as StagePage;
  const [scene, setScene] = useState<StageScene | null>(null);
  const [aspect, setAspect] = useState(1080 / 1740);
  const [settled, setSettled] = useState(false);
  const [fullLoaded, setFullLoaded] = useState(false);
  const [hintSeen, setHintSeen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const geom = useMemo(() => geometry(size.w, size.h, aspect), [size, aspect]);
  const geomRef = useRef(geom);
  geomRef.current = geom;
  const reduced = useMemo(prefersReducedMotion, []);

  // ── Elements written every frame ──
  const root = useRef<HTMLDivElement>(null);
  const cardBox = useRef<HTMLDivElement>(null);
  const turn = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const sheen = useRef<HTMLDivElement>(null);
  const reflection = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const topChrome = useRef<HTMLDivElement>(null);
  const nameEl = useRef<HTMLDivElement>(null);
  const bottomChrome = useRef<HTMLDivElement>(null);
  const arrows = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLSpanElement>(null);
  const sheetBody = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  const origin = useMemo<Rect | null>(() => (request.origin ? { x: request.origin.left, y: request.origin.top, w: request.origin.width, h: request.origin.height } : null), [request.origin]);

  const renderRef = useRef<() => void>(() => {});
  const ticker = useMemo(() => new Ticker(() => renderRef.current()), []);
  const m = useMemo(
    () => ({
      open: new Driven(0, 0.001, ticker),
      sheet: new Driven(0, 0.001, ticker),
      dragX: new Driven(0, 0.5, ticker),
      dragY: new Driven(0, 0.5, ticker),
      pageX: new Driven(0, 0.5, ticker),
      tiltX: new Driven(0, 0.002, ticker),
      tiltY: new Driven(0, 0.002, ticker),
      flip: new Driven(0, 0.1, ticker),
      zoom: new Driven(1, 0.001, ticker),
      panX: new Driven(0, 0.5, ticker),
      panY: new Driven(0, 0.5, ticker),
      exiting: false,
    }),
    [ticker],
  );
  const zoomed = () => m.zoom.value > 1.02;
  const dismissProgress = () => clamp01(m.dragY.value / (geomRef.current.h * 0.35));

  const cardRect = useCallback((): Rect => {
    const g = geomRef.current;
    const o = m.open.value;
    const from = origin ?? g.fallback;
    const base = lerpRect(from, g.target, o);
    const docked = lerpRect(base, g.dock, m.sheet.value);
    const k = 1 - 0.12 * dismissProgress();
    const w = docked.w * k;
    const h = docked.h * k;
    const cx = docked.x + docked.w / 2 + m.dragX.value * 0.7 * o;
    const cy = docked.y + docked.h / 2 + m.dragY.value * 0.85 * o;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin, m]);

  const chromeAlpha = () => {
    const o = clamp01((m.open.value - 0.55) / 0.45);
    const sh = clamp01(1 - m.sheet.value * 1.8);
    const d = clamp01(1 - dismissProgress() * 2.2);
    const z = clamp01(1 - (m.zoom.value - 1) * 2.5);
    return o * sh * d * z;
  };

  renderRef.current = () => {
    const g = geomRef.current;
    const r = cardRect();
    const box = cardBox.current;
    if (box) {
      const sc = r.w / g.cardW;
      box.style.transform = `translate3d(${r.x - g.target.x}px, ${r.y - g.target.y}px, 0) scale(${sc})`;
      box.style.opacity = origin ? "1" : String(m.open.value);
    }
    const px = m.pageX.value;
    const z = m.zoom.value;
    if (turn.current) {
      turn.current.style.transform =
        `translate3d(${px + m.panX.value}px, ${(Math.abs(px) / g.w) * 44 + m.panY.value}px, 0) ` +
        `rotateZ(${(px / g.w) * 11}deg) rotateY(${m.tiltX.value * TILT_DEGREES + m.flip.value}deg) rotateX(${-m.tiltY.value * TILT_DEGREES}deg) scale(${z})`;
    }
    const faceUp = m.flip.value <= 90;
    if (face.current) face.current.style.visibility = faceUp ? "visible" : "hidden";
    if (back.current) back.current.style.visibility = faceUp ? "hidden" : "visible";
    if (glow.current) glow.current.style.opacity = String(m.open.value * (1 - 0.45 * m.sheet.value) * clamp01(1 - (z - 1)));
    if (sheen.current) {
      const nx = m.tiltX.value;
      const ny = m.tiltY.value;
      sheen.current.style.opacity = String(clamp01(Math.abs(nx) + Math.abs(ny)));
      sheen.current.style.setProperty("--sx", `${50 + nx * 55}%`);
      sheen.current.style.setProperty("--sy", `${50 + ny * 55}%`);
    }
    if (reflection.current) {
      const landed = clamp01((m.open.value - 0.6) / 0.4);
      const up = clamp01(1 - m.flip.value / 90);
      const unz = clamp01(1 - (z - 1) * 3);
      reflection.current.style.opacity = String(landed * up * unz * 0.26);
    }
    const ca = String(chromeAlpha());
    if (topChrome.current) topChrome.current.style.opacity = ca;
    if (bottomChrome.current) bottomChrome.current.style.opacity = ca;
    if (arrows.current) arrows.current.style.opacity = ca;
    if (nameEl.current) {
      nameEl.current.style.opacity = ca;
      nameEl.current.style.transform = `translate3d(0, ${(1 - m.open.value) * 28}px, 0)`;
    }
    const p = m.sheet.value;
    if (sheet.current) {
      sheet.current.style.transform = `translate3d(0, ${g.sheetH * (1 - p)}px, 0)`;
      sheet.current.style.visibility = p <= 0.001 ? "hidden" : "visible";
    }
    if (handle.current) handle.current.style.transform = `scaleX(${1 + 0.7 * (1 - Math.abs(2 * p - 1))})`;
    // The words bloom in sequence as the sheet's own travel passes their slot.
    sheetBody.current?.querySelectorAll<HTMLElement>("[data-bloom]").forEach((el) => {
      const i = Math.min(8, Number(el.dataset.bloom) || 0);
      const e = EMPHASISED(clamp01((p - (0.3 + i * 0.06)) / 0.34));
      el.style.opacity = String(e);
      el.style.transform = `translate3d(0, ${(1 - e) * 16}px, 0)`;
    });
  };

  // ── The plates and the room ──
  useEffect(() => {
    let live = true;
    setFullLoaded(false);
    const url = page.plate?.card;
    if (!url) {
      setScene(null);
      return;
    }
    void sceneFor(url).then((sc) => live && setScene(sc));
    const img = new Image();
    img.onload = () => live && img.naturalWidth && setAspect(img.naturalWidth / img.naturalHeight);
    img.src = url;
    // Neighbours warmed up, so a swipe lands on a card that is already decoded.
    for (const n of [pages[index + 1], pages[index - 1]]) {
      if (n?.plate) {
        const w = new Image();
        w.src = n.plate.card;
        void sceneFor(n.plate.card);
      }
    }
    return () => void (live = false);
  }, [page, pages, index]);

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useLayoutEffect(() => renderRef.current());

  // ── Opening, settling, sheet ──
  const openSheet = useCallback(() => {
    setHintSeen(true);
    setSheetOpen(true);
    haptic(8);
    if (zoomed()) resetZoom();
    void m.sheet.to(1, sheetSettle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);
  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    haptic(8);
    void m.sheet.to(0, sheetSettle);
  }, [m]);
  function resetZoom() {
    void m.zoom.to(1, spring(0.85, 320));
    void m.panX.to(0, spring(0.85, 320));
    void m.panY.to(0, spring(0.85, 320));
  }

  const exit = useCallback(async () => {
    if (m.exiting) return;
    m.exiting = true;
    haptic(10);
    const t = tween(reduced ? 200 : EXIT_MS, EMPHASISED);
    await Promise.all([
      m.sheet.to(0, tween(220)),
      m.open.to(0, t),
      m.dragX.to(0, t),
      m.dragY.to(0, t),
      m.pageX.to(0, t),
      m.flip.to(0, tween(300)),
      m.zoom.to(1, tween(300)),
      m.panX.to(0, tween(300)),
      m.panY.to(0, tween(300)),
    ]);
    ticker.stop();
    props.onGone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, ticker]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus({ preventScroll: true });
    haptic(10);
    let live = true;
    void m.open.to(1, reduced ? tween(200) : heroEnter);
    const a = window.setTimeout(() => haptic(14), 380);
    const b = window.setTimeout(() => {
      if (!live) return;
      setSettled(true);
      if (request.openSheet) openSheet();
    }, reduced ? 200 : 800);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      live = false;
      clearTimeout(a);
      clearTimeout(b);
      html.style.overflow = prev;
      ticker.stop();
      before?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (props.dismissRequested) void exit();
  }, [props.dismissRequested, exit]);

  const commitPage = useCallback(
    async (dir: number) => {
      const next = indexRef.current + dir;
      if (next < 0 || next >= pages.length) return;
      haptic(8);
      if (zoomed()) resetZoom();
      const w = geomRef.current.w;
      await m.pageX.to(-dir * w * 1.15, tween(230, FAST_OUT_LINEAR_IN));
      setIndex(next);
      m.pageX.snap(dir * w * 1.15);
      await m.pageX.to(0, spring(0.78, 210));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, pages.length],
  );

  const flipOver = () => {
    haptic([6, 30, 10]);
    void m.flip.to(m.flip.value < 90 ? 180 : 0, flipSpec);
  };

  // ── Keys: Esc, arrows, space ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (m.exiting) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (m.sheet.value > 0.5) closeSheet();
        else void exit();
      } else if (e.key === "ArrowRight") void commitPage(1);
      else if (e.key === "ArrowLeft") void commitPage(-1);
      else if (e.key === "ArrowUp" && m.sheet.value < 0.5) openSheet();
      else if (e.key === "ArrowDown" && m.sheet.value > 0.5) closeSheet();
      else if ((e.key === " " || e.key.toLowerCase() === "f") && m.sheet.value < 0.5 && (e.target as HTMLElement)?.tagName !== "BUTTON") {
        e.preventDefault();
        flipOver();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exit, commitPage, openSheet, closeSheet]);

  // ── Pointer: tap, drag (page / sheet / dismiss / pan), hold to turn, pinch ──
  const gesture = useRef<null | {
    id: number;
    type: string;
    x0: number;
    y0: number;
    kind: "none" | "page" | "sheet" | "dismiss" | "pan" | "held";
    sheetStart: number;
    sheetWasOpen: boolean;
    zoomedAtStart: boolean;
    pan0: { x: number; y: number };
    tracker: VelocityTracker;
    hold: number;
  }>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d0: number; z0: number; cx: number; cy: number } | null>(null);

  const tiltTo = (x: number, y: number, k = 1) => {
    if (zoomed()) return;
    const r = cardRect();
    const f = m.sheet.value > 0.5 ? 0.6 : 1;
    m.tiltX.snap(Math.max(-1, Math.min(1, (x - (r.x + r.w / 2)) / (r.w / 2))) * f * k);
    m.tiltY.snap(Math.max(-1, Math.min(1, (y - (r.y + r.h / 2)) / (r.h / 2))) * f * k);
  };
  const releaseTilt = () => {
    void m.tiltX.to(0, tiltRelease);
    void m.tiltY.to(0, tiltRelease);
  };

  const settleSheet = (vy: number) => {
    const cur = m.sheet.value;
    const target = vy < -500 ? 1 : vy > 500 ? 0 : cur > 0.5 ? 1 : 0;
    if (target === 1) setHintSeen(true);
    setSheetOpen(target === 1);
    if ((target === 1 && cur < 0.5) || (target === 0 && cur >= 0.5)) haptic(8);
    void m.sheet.to(target, sheetSettle, -vy / geomRef.current.sheetH);
  };

  const settleZoom = () => {
    const z = m.zoom.value;
    if (z < 1.12) return resetZoom();
    const g = geomRef.current;
    const mx = (g.cardW * (z - 1)) / 2;
    const my = (g.cardH * (z - 1)) / 2;
    void m.panX.to(Math.max(-mx, Math.min(mx, m.panX.value)), spring(0.85, 320));
    void m.panY.to(Math.max(-my, Math.min(my, m.panY.value)), spring(0.85, 320));
  };

  const onSheetArea = (y: number) => y >= geomRef.current.h - geomRef.current.sheetH * m.sheet.value;

  const onPointerDown = (e: React.PointerEvent) => {
    if (m.exiting || m.open.value < 0.9) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select, [data-stage-ignore]")) return;
    // Touch on the meaning's words scrolls them natively; the handle above them drags the sheet.
    if (e.pointerType === "touch" && target.closest("[data-sheet-scroll]")) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      // A second finger: a pinch, unless the meaning is up or the card shows its back.
      const g = gesture.current;
      if (g) clearTimeout(g.hold);
      gesture.current = null;
      releaseTilt();
      if (m.sheet.value > 0.5 || m.flip.value > 90) return;
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { d0: Math.hypot(a.x - b.x, a.y - b.y), z0: m.zoom.value, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    if (pointers.current.size > 2) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    tiltTo(e.clientX, e.clientY);
    const tracker = new VelocityTracker();
    tracker.add(e.timeStamp, e.clientX, e.clientY);
    const sheetStart = m.sheet.value;
    const g = {
      id: e.pointerId,
      type: e.pointerType,
      x0: e.clientX,
      y0: e.clientY,
      kind: "none" as const,
      sheetStart,
      sheetWasOpen: sheetStart > 0.5,
      zoomedAtStart: zoomed(),
      pan0: { x: m.panX.value, y: m.panY.value },
      tracker,
      hold: 0,
    };
    gesture.current = g;
    // Held: the card turns over. Decided by time alone, so a holding finger may drift.
    g.hold = window.setTimeout(() => {
      const cur = gesture.current;
      if (!cur || cur.kind !== "none") return;
      const onCard = inside(cardRect(), cur.x0, cur.y0);
      if (onCard && !cur.zoomedAtStart && !cur.sheetWasOpen) {
        (cur as { kind: string }).kind = "held";
        flipOver();
      }
    }, 500);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pz = pinch.current;
    if (pz && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      m.zoom.snap(Math.max(1, Math.min(4, (pz.z0 * d) / Math.max(1, pz.d0))));
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      m.panX.snap(m.panX.value + cx - pz.cx);
      m.panY.snap(m.panY.value + cy - pz.cy);
      pz.cx = cx;
      pz.cy = cy;
      return;
    }
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) {
      // A mouse resting on the card leans it a little toward the pointer.
      if (e.pointerType === "mouse" && !gesture.current && m.open.value >= 0.9 && !m.exiting && inside(cardRect(), e.clientX, e.clientY)) tiltTo(e.clientX, e.clientY, 0.5);
      return;
    }
    g.tracker.add(e.timeStamp, e.clientX, e.clientY);
    if (g.kind === "held") return;
    tiltTo(e.clientX, e.clientY);
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (g.kind === "none") {
      const slop = g.type === "touch" ? 16 : 8;
      if (Math.hypot(dx, dy) <= slop) return;
      clearTimeout(g.hold);
      (g as { kind: string }).kind = g.zoomedAtStart
        ? "pan"
        : Math.abs(dx) > Math.abs(dy)
          ? !g.sheetWasOpen && pages.length > 1
            ? "page"
            : "none-locked"
          : dy < 0 || g.sheetWasOpen
            ? "sheet"
            : "dismiss";
    }
    const i = indexRef.current;
    switch (g.kind as string) {
      case "page": {
        const towardMissing = (dx < 0 && i >= pages.length - 1) || (dx > 0 && i <= 0);
        m.pageX.snap(towardMissing ? dx * 0.28 : dx);
        break;
      }
      case "sheet":
        m.sheet.snap(clamp01(g.sheetStart - dy / geomRef.current.sheetH));
        break;
      case "dismiss":
        m.dragY.snap(Math.max(0, dy));
        m.dragX.snap(dx);
        break;
      case "pan":
        m.panX.snap(g.pan0.x + dx);
        m.panY.snap(g.pan0.y + dy);
        break;
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) {
        pinch.current = null;
        settleZoom();
      }
      return;
    }
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    clearTimeout(g.hold);
    releaseTilt();
    const v = g.tracker.velocity();
    const dx = e.clientX - g.x0;
    switch (g.kind as string) {
      case "none":
        if (e.type === "pointerup") tap(g.x0, g.y0);
        return;
      case "page": {
        const dir = dx < 0 ? 1 : -1;
        const next = indexRef.current + dir;
        if ((Math.abs(dx) > geomRef.current.w * 0.22 || Math.abs(v.x) > 900) && next >= 0 && next < pages.length) void commitPage(dir);
        else void m.pageX.to(0, spring(0.7, 320), v.x);
        return;
      }
      case "sheet":
        return settleSheet(v.y);
      case "dismiss": {
        if (m.dragY.value > geomRef.current.h * 0.16 || v.y > 1400) void exit();
        else {
          void m.dragX.to(0, spring(0.7, 300), v.x);
          void m.dragY.to(0, spring(0.62, 300), v.y);
        }
        return;
      }
      case "pan":
        return settleZoom();
    }
  };

  const tap = (x: number, y: number) => {
    if (m.exiting || m.open.value < 0.9) return;
    const onCard = inside(cardRect(), x, y);
    if (onSheetArea(y)) return;
    if (m.sheet.value > 0.5) return closeSheet();
    if (zoomed()) {
      haptic(8);
      return resetZoom();
    }
    if (onCard && m.flip.value > 90) return flipOver();
    if (onCard) return openSheet();
    void exit();
  };

  // ── Wheel: scroll for the meaning, sideways to page, ctrl/pinch to zoom ──
  const wheelX = useRef(0);
  const wheelLock = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    if (m.exiting || m.open.value < 0.9) return;
    if (e.ctrlKey) {
      if (m.sheet.value > 0.5 || m.flip.value > 90) return;
      m.zoom.snap(Math.max(1, Math.min(4, m.zoom.value * Math.exp(-e.deltaY / 200))));
      window.clearTimeout(wheelLock.current);
      wheelLock.current = window.setTimeout(settleZoom, 160);
      return;
    }
    const inScroll = (e.target as HTMLElement).closest("[data-sheet-scroll]") as HTMLElement | null;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      if (m.sheet.value > 0.5) return;
      wheelX.current += e.deltaX;
      if (Math.abs(wheelX.current) > 80 && !m.pageX.running) {
        void commitPage(wheelX.current > 0 ? 1 : -1);
        wheelX.current = 0;
      }
      window.clearTimeout(wheelLock.current);
      wheelLock.current = window.setTimeout(() => (wheelX.current = 0), 200);
      return;
    }
    if (e.deltaY > 12 && m.sheet.value < 0.5) openSheet();
    else if (e.deltaY < -12 && m.sheet.value > 0.5 && (!inScroll || inScroll.scrollTop <= 0)) closeSheet();
  };

  const ink = inkOver(scene?.topTone);
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const g = geom;
  const plate = page.plate;
  const showHint = !hintSeen && !request.footer;

  return (
    <div
      ref={root}
      className={s.stage}
      role="dialog"
      aria-modal="true"
      aria-label={`${page.name}${page.reversed ? ", reversed" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={(e) => e.pointerType === "mouse" && !gesture.current && releaseTilt()}
      onWheel={onWheel}
    >
      <StageBackdrop scene={scene} alpha={() => m.open.value * (1 - 0.55 * dismissProgress())} />

      <div
        ref={topChrome}
        className={s.top}
        // A soft halo of the opposite tone keeps the chrome legible over a busy patch of the room.
        style={{ color: ink, opacity: 0, "--halo": ink === "#f0e8d4" ? "rgba(0,0,0,0.42)" : "rgba(255,255,255,0.5)" } as React.CSSProperties}
      >
        <button ref={closeBtn} className={s.close} style={{ color: ink }} onClick={() => void exit()} aria-label="Close">
          <svg viewBox="0 0 12 12" aria-hidden>
            <path d="M0 0L12 12M12 0L0 12" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
        <span className={s.deckName}>{request.title}</span>
        <span className={s.count}>{pages.length > 1 ? `${index + 1}/${pages.length}` : ""}</span>
      </div>

      <div ref={nameEl} className={s.name} style={{ top: g.target.y + g.cardH + 26, opacity: 0 }}>
        {page.position ? <span className={s.position}>{page.position}</span> : null}
        <h2 className={s.cardName}>
          {page.name}
          {page.reversed ? " · Reversed" : ""}
        </h2>
        <span className={s.meta}>{page.meta}</span>
      </div>

      {/* A mouse pages with arrows beside the card; a finger swipes. */}
      {pages.length > 1 ? (
        <div ref={arrows} className={s.arrows} style={{ opacity: 0, color: ink }}>
          <button className={s.arrowBtn} onClick={() => void commitPage(-1)} disabled={index <= 0} aria-label="Previous card">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button className={s.arrowBtn} onClick={() => void commitPage(1)} disabled={index >= pages.length - 1} aria-label="Next card">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      ) : null}

      <div ref={bottomChrome} className={s.bottom} style={{ opacity: 0 }}>
        {pages.length > 1 && pages.length <= 12 ? (
          <div className={s.pageDots}>
            {pages.map((_, i) => (
              <span key={i} className={i === index ? s.dotOn : undefined} />
            ))}
          </div>
        ) : pages.length > 12 ? (
          <span className={s.counter}>
            {index + 1} / {pages.length}
          </span>
        ) : null}
        {request.footer ? (
          <div className={s.footer} data-stage-ignore>
            {request.footer}
          </div>
        ) : (
          <div className={`${s.hint} ${showHint ? "" : s.hintGone}`} style={{ color: inkOver(scene?.bottomTone) }}>
            <svg viewBox="0 0 18 9" aria-hidden>
              <path d="M0 9L9 0L18 9" />
            </svg>
            {coarse ? "Swipe up for the meaning" : "Scroll or tap the card for the meaning"}
          </div>
        )}
      </div>

      <div ref={cardBox} className={s.cardBox} style={{ left: g.target.x, top: g.target.y, width: g.cardW, height: g.cardH, opacity: 0 }}>
        <div ref={glow} className={s.glow} style={{ background: `radial-gradient(closest-side, ${rgba(scene?.ambient ?? [201, 164, 92], 0.58)}, ${rgba(scene?.ambient ?? [201, 164, 92], 0.18)} 45%, transparent)` }} />
        <div ref={turn} className={s.turn}>
          {plate ? (
            <div ref={reflection} className={s.reflection} style={{ top: g.cardH + 10, height: g.cardH * 0.18 }}>
              <img src={plate.card} alt="" style={{ height: g.cardH, transform: page.reversed ? "scaleX(-1)" : "scaleY(-1)" }} />
            </div>
          ) : null}
          <div className={s.card}>
            <div ref={face} className={s.face}>
              {plate ? (
                <div className={s.plate} style={page.reversed ? { transform: "rotate(180deg)" } : undefined}>
                  <img src={plate.card} alt={page.name} draggable={false} />
                  {settled ? (
                    <img
                      src={plate.full}
                      alt=""
                      draggable={false}
                      className={`${s.full} ${fullLoaded ? s.fullIn : ""}`}
                      onLoad={() => setFullLoaded(true)}
                    />
                  ) : null}
                </div>
              ) : page.lines ? (
                <div className={s.figure}>
                  <HexagramLines lines={page.lines} moving size={Math.round(g.cardW * 0.56)} />
                  <span className={s.figureNumber}>{page.hexagram}</span>
                </div>
              ) : (
                <div className={s.figure}>
                  <span className={s.cardName}>{page.name}</span>
                </div>
              )}
              <div ref={sheen} className={s.sheen} />
            </div>
            <div ref={back} className={s.back} style={{ visibility: "hidden" }}>
              <img src="/img/card_back-360.webp" alt="" draggable={false} />
            </div>
            <div className={s.edge} />
          </div>
        </div>
      </div>

      <div ref={sheet} className={s.sheet} style={{ height: g.sheetH, visibility: "hidden" }} aria-hidden={!sheetOpen}>
        <div className={s.gild} />
        <div className={s.handleRow}>
          <span ref={handle} className={s.handle} />
          <button className={s.sheetClose} onClick={closeSheet} tabIndex={sheetOpen ? 0 : -1}>
            Close
          </button>
        </div>
        <div ref={sheetBody} className={s.sheetScroll} data-sheet-scroll>
          <StageMeaning page={page} cast={request.cast ?? null} />
        </div>
      </div>
    </div>
  );
}
