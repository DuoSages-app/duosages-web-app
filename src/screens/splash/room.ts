// DuoSages Web — the opening's room, drawn as a function of one clock (the twin of
// drawRoom in onboarding/SplashScreen.kt; read that file for the why of each layer).
//
// Everything here is plain canvas drawing in CSS pixels: the caller scales the context by
// the device pixel ratio. Nothing allocates per frame except the canvas gradients, which
// the browser needs fresh anyway.

export const SETTLE_MS = 4000;

/** The beats, in ms (Beats in SplashScreen.kt). */
export const Beats = {
  PAGE0: 260,
  PAGE1: 1380,
  CATCH0: 1300,
  CATCH1: 1800,
  LIGHT0: 1400,
  LIGHT1: 2900,
  APPROACH0: 1200,
  APPROACH1: 4800,
  TITLE0: 3050,
  TITLE1: 3700,
  SUB0: 3400,
  SUB1: 3950,
} as const;

/** Where the clock is parked for the settled picture (SETTLE_MS + 10 s, as on the phones). */
export const PARKED_MS = SETTLE_MS + 10_000;

type Rgb = readonly [number, number, number];

const hex = (h: number): Rgb => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

/** The light of a room: the night or the morning (Light in SplashScreen.kt). */
export interface Light {
  skyTop0: Rgb; skyTop1: Rgb;
  sky0: Rgb; sky1: Rgb;
  skyLow0: Rgb; skyLow1: Rgb;
  groundDeep0: Rgb; groundDeep1: Rgb;
  groundBottom0: Rgb; groundBottom1: Rgb;
  shadow: Rgb; shadowAlpha: number; shadowSlide: number;
  starColor: Rgb; starsGoOut: boolean;
  pageShade: number; pageShadow: number;
  /** The candle, or the dawn. */
  flame: boolean;
  veil: Rgb; veilAlpha: number; dawnGlow: Rgb;
  /** The almanac's page: the theme's own page colour (colors.page on the phones). */
  page: string;
  /** Height of the table painting over its width. */
  tableAspect: number;
}

export const NIGHT: Light = {
  skyTop0: hex(0x060c1e), skyTop1: hex(0x060c1e),
  sky0: hex(0x0b1a33), sky1: hex(0x0b1a33),
  skyLow0: hex(0x15254a), skyLow1: hex(0x15254a),
  groundDeep0: hex(0x1a1930), groundDeep1: hex(0x1a1930),
  groundBottom0: hex(0x07091a), groundBottom1: hex(0x07091a),
  shadow: hex(0x03060f), shadowAlpha: 0.66, shadowSlide: 0.47,
  starColor: hex(0xc9a45c), starsGoOut: false,
  pageShade: 0.35, pageShadow: 0.55,
  flame: true,
  veil: hex(0x04081a), veilAlpha: 0.86, dawnGlow: hex(0xf0c070),
  page: "#0e1912",
  tableAspect: 854 / 1600,
};

export const MORNING: Light = {
  skyTop0: hex(0x7e7c9a), skyTop1: hex(0xe7dfcf),
  sky0: hex(0xa9a2b8), sky1: hex(0xf2ebda),
  skyLow0: hex(0xcbbdb3), skyLow1: hex(0xf3dfb6),
  groundDeep0: hex(0x8b8478), groundDeep1: hex(0xc9beaa),
  groundBottom0: hex(0x6f6a66), groundBottom1: hex(0xb8ad9a),
  shadow: hex(0x3a3550), shadowAlpha: 0.34, shadowSlide: 0.44,
  starColor: hex(0xf2ebda), starsGoOut: true,
  pageShade: 0.42, pageShadow: 0.32,
  flame: false,
  // The morning's veil is a mist in the page's own colour, not a shade.
  veil: hex(0xede6d8), veilAlpha: 0.74, dawnGlow: hex(0xf6dda0),
  page: "#f2ebda",
  tableAspect: 849 / 1600,
};

const DARK = hex(0x04081a);
const WARM = hex(0xf0c070);
const PAGE_SHADE = hex(0x3c2814);
const BLACK: Rgb = [0, 0, 0];
const COIN_FACE = "#c9a45c";
const COIN_RING = "#8e6b2c";
const COIN_HOLE = "#3a2a18";
const FLAME_OUTER = "rgba(242,166,59,0.95)";
const FLAME_CORE = "rgba(255,241,194,0.95)";
const FLAME_BLUE = hex(0x7fb0ff);

// ─── Easing ────────────────────────────────────────────────────────────────────────────

/** A CSS/Compose cubic-bezier easing, solved by bisection. */
function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number) {
  const bx = (u: number) => 3 * (1 - u) * (1 - u) * u * p1x + 3 * (1 - u) * u * u * p2x + u * u * u;
  const by = (u: number) => 3 * (1 - u) * (1 - u) * u * p1y + 3 * (1 - u) * u * u * p2y + u * u * u;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let u = x;
    for (let i = 0; i < 24; i++) {
      u = (lo + hi) / 2;
      if (bx(u) < x) lo = u;
      else hi = u;
    }
    return by(u);
  };
}

/** Material 3 "emphasised". */
export const emph = cubicBezier(0.2, 0, 0, 1);
/** Paper: slow to lift, quick through the middle, soft to settle. */
const paper = cubicBezier(0.55, 0.05, 0.25, 1);

export const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rgba = (c: Rgb, a: number) =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.min(1, Math.max(0, a))})`;

/** A slow organic wobble in 0..1 — several incommensurate sines. For the flame. */
const wob = (t: number, s: number) =>
  0.5 + 0.25 * Math.sin(t * 0.0071 + s) + 0.15 * Math.sin(t * 0.0193 + 2.1 * s) + 0.1 * Math.sin(t * 0.0431 + 4.3 * s);

// ─── The stage ─────────────────────────────────────────────────────────────────────────

/** The widest the scene is composed, as a fraction of the screen's height. */
const MAX_SCENE_ASPECT = 0.78;

/** Where everything stands, in CSS px (Stage in SplashScreen.kt). */
export class Stage {
  readonly cx: number;
  readonly sceneW: number;
  readonly sagesW: number;
  readonly sagesX: number;
  readonly sagesY: number;
  readonly sagesH: number;
  readonly tableW: number;
  readonly tableX: number;
  readonly tableY: number;
  readonly tableH: number;
  readonly wickX: number;
  readonly wickY: number;
  readonly flameH: number;
  readonly horizon: number;
  readonly groundH: number;
  readonly groundW: number;
  readonly groundX: number;
  readonly groundY: number;
  readonly dawnX: number;
  readonly dawnY: number;
  /** The phones' fixed sizes (cards, coins) were set on a 402-wide phone; this keeps
   *  them in proportion with the paintings on a wider scene. 1 on a phone. */
  readonly k: number;

  constructor(
    readonly w: number,
    readonly h: number,
    tableAspect: number,
  ) {
    this.cx = w / 2;
    this.sceneW = Math.min(w, h * MAX_SCENE_ASPECT);
    this.sagesW = this.sceneW * 1.02;
    this.sagesX = this.cx - this.sagesW / 2 + 6;
    this.sagesY = h * 0.235;
    this.sagesH = (this.sagesW * 1021) / 1600;
    this.tableW = this.sceneW * 0.98;
    this.tableX = this.cx - this.tableW / 2 - 4;
    this.tableY = this.sagesY + this.sagesH * 0.6 + 12;
    this.tableH = this.tableW * tableAspect;
    this.wickX = this.tableX + this.tableW * 0.7564;
    this.wickY = this.tableY;
    this.flameH = this.tableH * 0.066;
    this.horizon = this.sagesY + this.sagesH * 0.9;
    this.groundH = Math.max((h - this.horizon) / 0.907 + 6, (w * 1.04 * 899) / 2000);
    this.groundW = (this.groundH * 2000) / 899;
    this.groundX = this.cx - this.groundW / 2;
    this.groundY = this.horizon - this.groundH * 0.093;
    this.dawnX = this.cx + this.sceneW * 0.2;
    this.dawnY = this.horizon - 6;
    this.k = Math.max(1, this.sceneW / 402);
  }
}

export interface Paintings {
  sages?: HTMLImageElement | null;
  table?: HTMLImageElement | null;
  ground?: HTMLImageElement | null;
  cardBack?: HTMLImageElement | null;
}

/** A painting at a size, or nothing if it isn't loaded or the size isn't a real one. */
function paint(x: CanvasRenderingContext2D, img: HTMLImageElement | null | undefined, l: number, t: number, w: number, h: number) {
  if (img && w > 0 && h > 0) x.drawImage(img, l, t, w, h);
}

/** Stars in the sky: x, y as fractions of the screen, and a twinkle phase. */
const STARS: readonly (readonly [number, number, number])[] = [
  [0.08, 0.06, 0.0], [0.22, 0.11, 0.4], [0.36, 0.04, 0.7],
  [0.55, 0.09, 0.2], [0.12, 0.19, 0.55], [0.88, 0.05, 0.9],
  [0.93, 0.17, 0.3], [0.7, 0.03, 0.6], [0.47, 0.16, 0.15],
];

// ─── The room, as a function of time ───────────────────────────────────────────────────

export function drawRoom(x: CanvasRenderingContext2D, t: number, p: Paintings, st: Stage, L: Light) {
  const { w, h } = st;
  const pg = paper(seg(t, Beats.PAGE0, Beats.PAGE1));

  // Before the page lifts it covers everything: the room isn't drawn under it.
  if (pg <= 0) {
    x.fillStyle = L.page;
    x.fillRect(0, 0, w, h);
    return;
  }

  const birth = easeOutCubic(seg(t, Beats.CATCH0, Beats.CATCH1));
  const lit = emph(seg(t, Beats.LIGHT0, Beats.LIGHT1));
  const skyTop = mix(L.skyTop0, L.skyTop1, lit);
  const sky = mix(L.sky0, L.sky1, lit);
  const skyLow = mix(L.skyLow0, L.skyLow1, lit);
  const u = emph(seg(t, Beats.APPROACH0, Beats.APPROACH1));

  // The approach: a step closer and a little lower, each layer at its own distance.
  const approach = (depth: number, block: () => void) => {
    const s = 1 + 0.085 * u * depth;
    const dy = -14 * u * depth;
    x.save();
    x.translate(st.cx, h * 0.5);
    x.scale(s, s);
    x.translate(-st.cx, -h * 0.5 + dy);
    block();
    x.restore();
  };

  const radial = (cx: number, cy: number, r: number, stops: readonly (readonly [number, string])[]) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, r));
    for (const [o, c] of stops) g.addColorStop(o, c);
    x.fillStyle = g;
    x.fillRect(-w, -h, 3 * w, 3 * h);
  };

  // 1. Sky and stars — far.
  approach(0.25, () => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgba(skyTop, 1));
    g.addColorStop(0.5, rgba(sky, 1));
    g.addColorStop(1, rgba(skyLow, 1));
    x.fillStyle = g;
    x.fillRect(-w, -h, 3 * w, 3 * h);
    const starsAlpha = L.starsGoOut ? 1 - lit : 1;
    if (starsAlpha > 0.02) {
      for (const [fx, fy, ph] of STARS) {
        const tw = 0.5 + 0.5 * Math.sin(t / 1400 + ph * 6.283);
        star(x, w * fx, h * fy, 1.4 + 1.1 * tw, rgba(L.starColor, starsAlpha * (0.35 + 0.45 * tw)));
      }
    }
    if (!L.flame) {
      // the day coming over the ridge: a wide, soft warmth low in the sky — never a beam
      radial(st.dawnX, st.dawnY, h * 0.55, [
        [0, rgba(L.dawnGlow, 0.55 * lit)],
        [0.5, rgba(L.dawnGlow, 0.18 * lit)],
        [1, rgba(L.dawnGlow, 0)],
      ]);
    }
  });

  // 2. The stone terrace — its far ridge where the Sages sit, its near slabs under the table.
  approach(0.6, () => {
    const gy = st.groundY;
    const gh = st.groundH;
    const top = gy + gh - 40;
    if (h > top) {
      const g = x.createLinearGradient(0, top, 0, h);
      g.addColorStop(0, rgba(mix(L.groundDeep0, L.groundDeep1, lit), 1));
      g.addColorStop(1, rgba(mix(L.groundBottom0, L.groundBottom1, lit), 1));
      x.fillStyle = g;
      x.fillRect(-w, top, 3 * w, h);
    }
    paint(x, p.ground, st.groundX, gy, st.groundW, gh);
    // the ridge sinks into the sky
    const r = x.createLinearGradient(0, gy, 0, gy + gh * 0.3);
    r.addColorStop(0, rgba(skyLow, 0.7));
    r.addColorStop(1, rgba(skyLow, 0));
    x.fillStyle = r;
    x.fillRect(-w, gy - 2, 3 * w, gh * 0.3 + 2);
    if (L.flame) {
      x.fillStyle = rgba(DARK, 0.1);
      x.fillRect(-w, gy, 3 * w, 2 * h);
    }
  });

  // 3. The Sages — middle distance.
  approach(0.72, () => paint(x, p.sages, st.sagesX, st.sagesY, st.sagesW, st.sagesH));

  // 4. The table, its shadow, the cards and the coins — near.
  approach(1.0, () => {
    const tx = st.tableX;
    const ty = st.tableY;
    const tw = st.tableW;
    const th = st.tableH;
    // the shadow under the table's footprint, thrown a little away from the candle
    {
      const scx = tx + tw * L.shadowSlide;
      const sy = ty + th * 0.9;
      const r = tw * 0.5;
      x.save();
      x.translate(0, sy);
      x.scale(1, 0.26);
      x.translate(0, -sy);
      const g = x.createRadialGradient(scx, sy, 0, scx, sy, Math.max(1, r));
      g.addColorStop(0, rgba(L.shadow, L.shadowAlpha));
      g.addColorStop(0.55, rgba(L.shadow, L.shadowAlpha * 0.55));
      g.addColorStop(1, rgba(L.shadow, 0));
      x.fillStyle = g;
      x.beginPath();
      x.arc(scx, sy, Math.max(0, r), 0, Math.PI * 2);
      x.fill();
      x.restore();
    }
    paint(x, p.table, tx, ty, tw, th);
    // three cards, face down, lying on the table's plane
    const cw = 46 * st.k;
    const ch = cw * 1.49;
    for (let i = 0; i < 3; i++) {
      const px = tx + tw * (0.25 + i * 0.105);
      const py = ty + th * (0.305 + i * 0.008);
      x.save();
      x.translate(px, py);
      x.transform(1, -0.073, -0.16, 0.5, 0, 0);
      x.rotate(0.015 * (i - 1));
      x.beginPath();
      x.roundRect(-cw / 2, -ch / 2, cw, ch, 3 * st.k);
      x.clip();
      paint(x, p.cardBack, -cw / 2, -ch / 2, cw, ch);
      x.fillStyle = rgba(BLACK, 0.1 - 0.04 * i);
      x.fillRect(-cw / 2, -ch / 2, cw, ch);
      x.restore();
    }
    const cr = 7.5 * st.k;
    coin(x, tx + tw * 0.585, ty + th * 0.312, cr);
    coin(x, tx + tw * 0.625, ty + th * 0.292, cr);
    coin(x, tx + tw * 0.652, ty + th * 0.322, cr);

    if (L.flame) {
      // 5a. Night: the darkness, and the candle lifting it. Before the wick takes, the room is night.
      const fx = st.wickX;
      const fy = st.wickY;
      const reach = lerp(h * 0.22, h * 1.25, lit) * (0.985 + 0.015 * wob(t, 0.9));
      const near = L.veilAlpha * (1 - lit);
      const far = lerp(L.veilAlpha, 0.6, lit);
      const veil = (k: number) => rgba(L.veil, lerp(near, far, k));
      radial(fx, fy, reach, [
        [0, veil(0)],
        [0.12, veil(0.08)],
        [0.3, veil(0.3)],
        [0.55, veil(0.62)],
        [0.8, veil(0.88)],
        [1, veil(1)],
      ]);
      if (birth > 0) {
        const flick = 0.94 + 0.06 * wob(t, 0.9);
        radial(fx, fy, h * 0.42 * flick, [
          [0, rgba(WARM, 0.22 * lit)],
          [0.5, rgba(WARM, 0.07 * lit)],
          [1, rgba(WARM, 0)],
        ]);
      }
      flame(x, t, birth, fx, fy, st.flameH);
    } else {
      // 5b. Morning: a pale mist over the whole picture, burning off from where the day
      // comes over the ridge; and a breath of that warmth on what it has reached.
      const reach = lerp(h * 0.3, h * 1.5, lit);
      const near = L.veilAlpha * (1 - lit);
      const far = L.veilAlpha * lerp(1, 0.12, lit);
      const veil = (k: number) => rgba(L.veil, lerp(near, far, k));
      radial(st.dawnX, st.dawnY, reach, [
        [0, veil(0)],
        [0.35, veil(0.35)],
        [0.7, veil(0.8)],
        [1, veil(1)],
      ]);
      radial(st.dawnX, st.dawnY, h * 0.9, [
        [0, rgba(L.dawnGlow, 0.16 * lit)],
        [1, rgba(L.dawnGlow, 0)],
      ]);
    }
  });

  // 6. The page: a leaf of the almanac that lifts at its right edge and turns about its
  // left, with the weight of paper. A perspective-projected quad, not a rotated layer.
  if (pg < 1) {
    const ang = pg * Math.PI;
    // its shadow falls across the room ahead of it
    const edge = w * Math.cos(Math.min(ang, Math.PI / 2));
    const sh = x.createLinearGradient(edge, 0, edge + 90, 0);
    sh.addColorStop(0, rgba(BLACK, L.pageShadow * Math.sin(ang)));
    sh.addColorStop(1, rgba(BLACK, 0));
    x.fillStyle = sh;
    x.fillRect(edge, 0, w - edge + 90, h);

    // the eye about a reading distance from the screen; the lifted edge comes toward it
    const eye = 1300;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const projX = (px: number) => {
      const s = eye / (eye - px * sinA);
      return w / 2 + (px * cosA - w / 2) * s;
    };
    const projY = (px: number, py: number) => {
      const s = eye / (eye - px * sinA);
      return h / 2 + (py - h / 2) * s;
    };
    const ax = projX(0), ay = projY(0, 0);
    const bx = projX(w), by = projY(w, 0);
    const cx = projX(w), cy = projY(w, h);
    const ex = projX(0), ey = projY(0, h);
    x.beginPath();
    x.moveTo(ax, ay);
    x.lineTo(bx, by);
    x.lineTo(cx, cy);
    x.lineTo(ex, ey);
    x.closePath();
    x.fillStyle = L.page;
    x.fill();
    // the paper darkens as it turns away from the light
    const shade = L.pageShade * sinA;
    if (shade > 0) {
      const from = Math.min(ax, ex);
      const to = Math.max(Math.max(bx, cx), from + 1);
      const g = x.createLinearGradient(from, 0, to, 0);
      g.addColorStop(0, rgba(PAGE_SHADE, 0));
      g.addColorStop(1, rgba(PAGE_SHADE, shade));
      x.fillStyle = g;
      x.fill();
    }
  }
}

function coin(x: CanvasRenderingContext2D, px: number, py: number, r: number) {
  x.save();
  x.translate(px, py);
  x.scale(1, 0.5);
  x.beginPath();
  x.arc(0, 0, r, 0, Math.PI * 2);
  x.fillStyle = COIN_FACE;
  x.fill();
  x.beginPath();
  x.arc(0, 0, r * 0.78, 0, Math.PI * 2);
  x.strokeStyle = COIN_RING;
  x.lineWidth = r * 0.07;
  x.stroke();
  x.fillStyle = COIN_HOLE;
  x.fillRect(-r * 0.24, -r * 0.24, r * 0.48, r * 0.48);
  x.restore();
}

/** The flame: an outer tongue, a pale core, and the blue at the wick. Alive, not looped. */
function flame(x: CanvasRenderingContext2D, t: number, birth: number, fx: number, fy: number, h: number) {
  if (birth <= 0) return;
  const w1 = wob(t, 0.3);
  const w2 = wob(t, 1.7);
  const hh = h * birth * (0.9 + 0.2 * w1);
  const ww = h * 0.36 * birth * (0.95 + 0.1 * w2);
  const lean = (w2 - 0.5) * h * 0.22;
  x.save();
  x.translate(fx, fy);
  x.beginPath();
  x.moveTo(-ww, 0);
  x.quadraticCurveTo(-ww * 1.05, -hh * 0.45, lean, -hh);
  x.quadraticCurveTo(ww * 1.05, -hh * 0.45, ww, 0);
  x.closePath();
  x.fillStyle = FLAME_OUTER;
  x.fill();
  x.beginPath();
  x.moveTo(-ww * 0.55, 0);
  x.quadraticCurveTo(-ww * 0.6, -hh * 0.4, lean * 0.8, -hh * 0.72);
  x.quadraticCurveTo(ww * 0.6, -hh * 0.4, ww * 0.55, 0);
  x.closePath();
  x.fillStyle = FLAME_CORE;
  x.fill();
  x.beginPath();
  x.ellipse(0, -hh * 0.06, ww * 0.32, hh * 0.1, 0, 0, Math.PI * 2);
  x.fillStyle = rgba(FLAME_BLUE, 0.55 * birth);
  x.fill();
  x.restore();
}

/** A four-point star — the same mark the deck's card backs carry. */
function star(x: CanvasRenderingContext2D, cx: number, cy: number, radius: number, color: string) {
  x.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.36;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const px = cx + r * Math.cos(a);
    const py = cy + r * Math.sin(a);
    if (i === 0) x.moveTo(px, py);
    else x.lineTo(px, py);
  }
  x.closePath();
  x.fillStyle = color;
  x.fill();
}
