// DuoSages Web — the room behind a card (StageBackdrop in CardStageScenery.kt): the plate's
// colour field drifting on a 40 s breath, out-of-focus lights in its colours, a slow sweep
// of light, gold dust rising. The field and the sweep are compositor animations; the
// lights and dust are one small canvas. Crossing to another card fades the field across.

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "./motion";
import { rgba, STAGE_GOLD, type RGB, type StageScene } from "./scene";
import s from "./stage.module.css";

const TAU = Math.PI * 2;

function seeded(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

const ORBS = (() => {
  const r = seeded(1909);
  return Array.from({ length: 6 }, (_, i) => ({
    x: 0.1 + r() * 0.8,
    y: 0.08 + r() * 0.84,
    radius: 0.22 + r() * 0.2,
    sx: 0.05 + r() * 0.06,
    sy: 0.04 + r() * 0.05,
    phase: r() * TAU,
    tone: i,
  }));
})();

const MOTES = (() => {
  const r = seeded(64);
  return Array.from({ length: 40 }, () => ({
    x: r(),
    y: r(),
    radius: 0.6 + r() * 1.6,
    speed: 0.008 + r() * 0.018,
    sway: r() * TAU,
    twinkle: r() * TAU,
  }));
})();

const PLUM: RGB = [122, 74, 110];
const FOREST: RGB = [47, 90, 64];

/**
 * [alpha] is read every frame: the hero's progress times the dismiss pull. The living
 * layers come in only once it passes 0.7, as on the phones, so the entrance stays light.
 */
export function StageBackdrop(props: { scene: StageScene | null; alpha: () => number; className?: string; /** How long the room takes to cross to another card's colours. */ fadeMs?: number }) {
  const [layers, setLayers] = useState<{ key: number; url: string; scene: StageScene }[]>([]);
  const keyRef = useRef(0);
  const urls = useRef(new WeakMap<StageScene, string>());
  const live = useRef<StageScene | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLCanvasElement>(null);
  const alphaRef = useRef(props.alpha);
  alphaRef.current = props.alpha;

  useEffect(() => {
    const sc = props.scene;
    if (!sc) return;
    live.current = sc;
    let url = urls.current.get(sc);
    if (!url) {
      url = sc.cloud.toDataURL("image/png");
      urls.current.set(sc, url);
    }
    const key = ++keyRef.current;
    const u = url;
    setLayers((cur) => [...cur.slice(-1), { key, url: u, scene: sc }]);
  }, [props.scene]);

  useEffect(() => {
    const c = dots.current;
    const el = root.current;
    if (!c || !el) return;
    const g = c.getContext("2d");
    if (!g) return;
    const still = prefersReducedMotion();
    let frame = 0;
    const start = performance.now();
    const size = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      c.width = Math.round(el.clientWidth * dpr);
      c.height = Math.round(el.clientHeight * dpr);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const a = alphaRef.current();
      el.style.opacity = String(a);
      const settled = Math.min(1, Math.max(0, (a - 0.7) / 0.3));
      el.style.setProperty("--settled", String(settled));
      g.clearRect(0, 0, c.width, c.height);
      if (settled <= 0) return;
      const t = still ? 0 : (now - start) / 1000;
      const W = c.width;
      const H = c.height;
      const sc = live.current;
      const tones = sc?.veils ?? [PLUM, STAGE_GOLD, FOREST];
      const ambient = sc?.ambient ?? STAGE_GOLD;
      g.globalCompositeOperation = "screen";
      for (const o of ORBS) {
        const colour = o.tone % 3 === 2 ? ambient : (tones[o.tone % tones.length] ?? STAGE_GOLD);
        const cx = (o.x + 0.1 * Math.sin(t * o.sx + o.phase)) * W;
        const cy = (o.y + 0.07 * Math.cos(t * o.sy + o.phase * 1.3)) * H;
        const r = o.radius * W * (0.88 + 0.12 * Math.sin(t * 0.27 + o.phase));
        const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, rgba(colour, 0.22 * settled));
        grad.addColorStop(0.5, rgba(colour, 0.07 * settled));
        grad.addColorStop(1, rgba(colour, 0));
        g.fillStyle = grad;
        g.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      g.globalCompositeOperation = "source-over";
      const unit = W / (el.clientWidth || 1);
      for (const m of MOTES) {
        const y = (((m.y - t * m.speed) % 1) + 1) % 1;
        const x = m.x + Math.sin(t * 0.3 + m.sway) * 0.02;
        const glint = 0.3 + 0.7 * ((Math.sin(t * 1.4 + m.twinkle) + 1) / 2);
        const r = m.radius * unit;
        g.fillStyle = rgba(STAGE_GOLD, settled * 0.1 * glint);
        g.beginPath();
        g.arc(x * W, y * H, r * 3.2, 0, TAU);
        g.fill();
        g.fillStyle = rgba(STAGE_GOLD, settled * 0.7 * glint);
        g.beginPath();
        g.arc(x * W, y * H, r, 0, TAU);
        g.fill();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={root} className={`${s.backdrop} ${props.className ?? ""}`} aria-hidden style={{ opacity: 0 }}>
      {layers.map((l, i) => (
        <img
          key={l.key}
          src={l.url}
          alt=""
          // The newest fades in over the one before; the one before then leaves.
          className={`${s.cloud} ${i === layers.length - 1 && layers.length > 1 ? s.crossIn : ""}`}
          style={{ "--fade": `${props.fadeMs ?? 520}ms` } as React.CSSProperties}
          onAnimationEnd={() => setLayers((cur) => cur.filter((x) => x.key >= l.key))}
        />
      ))}
      <div className={s.sweep} />
      <canvas ref={dots} className={s.motes} />
    </div>
  );
}
