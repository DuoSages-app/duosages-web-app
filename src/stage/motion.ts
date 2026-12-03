// DuoSages Web — the motion primitives behind the card stage and the reveal (the phones'
// Compose springs and tweens, outside React).
//
// A Driven value is either dragged by a finger (snap) or driven to a target by a spring or
// a tween, and a snap always cancels whatever was running, so the two never fight. Every
// Driven in a Ticker is stepped on one requestAnimationFrame, and the ticker calls one
// render function that writes styles straight onto elements. Nothing re-renders React per
// frame.

export type Spring = { kind: "spring"; damping: number; stiffness: number };
export type Tween = { kind: "tween"; ms: number; ease: (t: number) => number };
export type Spec = Spring | Tween;

export const spring = (damping: number, stiffness: number): Spring => ({ kind: "spring", damping, stiffness });
export const tween = (ms: number, ease: (t: number) => number = EMPHASISED): Tween => ({ kind: "tween", ms, ease });

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of 0..1. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const bx = (t: number) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const by = (t: number) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  const dx = (t: number) => 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= (bx(t) - x) / d;
    }
    t = Math.min(1, Math.max(0, t));
    return by(t);
  };
}

/** Material's emphasised curve, the phones' `Emphasised`. */
export const EMPHASISED = cubicBezier(0.2, 0, 0, 1);
export const FAST_OUT_LINEAR_IN = cubicBezier(0.4, 0, 1, 1);
export const EASE_IN_OUT = cubicBezier(0.42, 0, 0.58, 1);

export class Driven {
  value: number;
  velocity = 0;
  private anim: null | { spec: Spec; from: number; target: number; start: number; done: () => void } = null;

  constructor(
    initial: number,
    /** How close counts as arrived, in this value's own units. */
    private readonly epsilon = 0.001,
    private readonly ticker?: Ticker,
  ) {
    this.value = initial;
    ticker?.add(this);
  }

  get running() {
    return this.anim !== null;
  }

  snap(v: number) {
    this.finish();
    this.value = v;
    this.velocity = 0;
    this.ticker?.wake();
  }

  /** Drives to [target]; resolves when it arrives or is interrupted. */
  to(target: number, spec: Spec, velocity = this.velocity): Promise<void> {
    this.finish();
    this.velocity = velocity;
    return new Promise((resolve) => {
      this.anim = { spec, from: this.value, target, start: -1, done: resolve };
      this.ticker?.wake();
    });
  }

  private finish() {
    const a = this.anim;
    this.anim = null;
    a?.done();
  }

  /** Advances by dt seconds at time now (ms). True while still moving. */
  step(dt: number, now: number): boolean {
    const a = this.anim;
    if (!a) return false;
    if (a.spec.kind === "tween") {
      if (a.start < 0) a.start = now;
      const t = Math.min(1, (now - a.start) / a.spec.ms);
      this.value = a.from + (a.target - a.from) * a.spec.ease(t);
      if (t >= 1) {
        this.value = a.target;
        this.velocity = 0;
        this.finish();
        return false;
      }
      return true;
    }
    // A damped spring, unit mass, integrated in small steps so a long frame stays stable.
    const k = a.spec.stiffness;
    const c = 2 * a.spec.damping * Math.sqrt(k);
    let x = this.value;
    let v = this.velocity;
    let left = Math.min(dt, 0.064);
    while (left > 0) {
      const h = Math.min(left, 1 / 240);
      const acc = -k * (x - a.target) - c * v;
      v += acc * h;
      x += v * h;
      left -= h;
    }
    this.value = x;
    this.velocity = v;
    if (Math.abs(x - a.target) < this.epsilon && Math.abs(v) < this.epsilon * 10) {
      this.value = a.target;
      this.velocity = 0;
      this.finish();
      return false;
    }
    return true;
  }
}

/** One requestAnimationFrame for many values, and one render call per frame. */
export class Ticker {
  private values: Driven[] = [];
  private frame = 0;
  private last = 0;
  /** Keep ticking even with nothing moving (a living backdrop). */
  continuous = false;

  constructor(private readonly render: (now: number) => void) {}

  add(d: Driven) {
    this.values.push(d);
  }

  wake() {
    if (this.frame) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.frame = 0;
    const dt = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    let moving = false;
    for (const v of this.values) if (v.step(dt, now)) moving = true;
    this.render(now);
    if (moving || this.continuous) this.frame = requestAnimationFrame(this.tick);
  };

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.continuous = false;
  }
}

/** Tracks a pointer's velocity in px/s over the last ~100 ms, as a VelocityTracker does. */
export class VelocityTracker {
  private points: { t: number; x: number; y: number }[] = [];
  add(t: number, x: number, y: number) {
    this.points.push({ t, x, y });
    const cut = t - 100;
    while (this.points.length > 2 && (this.points[0]?.t ?? t) < cut) this.points.shift();
  }
  velocity(): { x: number; y: number } {
    const a = this.points[0];
    const b = this.points[this.points.length - 1];
    if (!a || !b || b.t - a.t < 8) return { x: 0, y: 0 };
    const s = (b.t - a.t) / 1000;
    return { x: (b.x - a.x) / s, y: (b.y - a.y) / s };
  }
}

export const prefersReducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A short buzz where the browser allows it (Android Chrome); silent elsewhere. */
export function haptic(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not allowed here */
  }
}

/**
 * A Compose spring as a CSS easing: the step response sampled into `linear()`, with the
 * time it takes to settle. Lets CSS transitions and the Web Animations API move with the
 * phones' springs (overshoot included) without a frame loop.
 */
export function springEasing(damping: number, stiffness: number): { easing: string; ms: number } {
  const key = `${damping}/${stiffness}`;
  const hit = springCache.get(key);
  if (hit) return hit;
  const c = 2 * damping * Math.sqrt(stiffness);
  let x = 0;
  let v = 0;
  const h = 1 / 600;
  const samples: number[] = [0];
  let t = 0;
  let still = 0;
  while (t < 3) {
    for (let i = 0; i < 10; i++) {
      v += (-stiffness * (x - 1) - c * v) * h;
      x += v * h;
    }
    t += 10 * h;
    samples.push(x);
    if (Math.abs(x - 1) < 0.002 && Math.abs(v) < 0.02) {
      if (++still > 3) break;
    } else still = 0;
  }
  samples[samples.length - 1] = 1;
  const ms = Math.round(t * 1000);
  // Thin to at most ~60 stops; linear() interpolates between them.
  const step = Math.max(1, Math.ceil(samples.length / 60));
  const pts = samples.filter((_, i) => i % step === 0 || i === samples.length - 1).map((p) => +p.toFixed(4));
  const supported = typeof CSS !== "undefined" && CSS.supports?.("transition-timing-function", "linear(0, 1)");
  const out = { easing: supported ? `linear(${pts.join(", ")})` : damping < 0.8 ? "cubic-bezier(0.34, 1.4, 0.5, 1)" : "cubic-bezier(0.2, 0, 0, 1)", ms };
  springCache.set(key, out);
  return out;
}
const springCache = new Map<string, { easing: string; ms: number }>();
