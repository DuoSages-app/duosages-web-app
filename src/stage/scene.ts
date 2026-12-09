// DuoSages Web — the room a card is shown in, derived from its own plate (CardStageScenery.kt).
//
// No runtime blur. The plate is shrunk to twelve pixels across and grown back by doubling,
// smoothing at each step, which converges on a soft field of the picture's own colours; the
// browser stretches that small canvas to the screen. The scrim is painted into it once.
// The glow, the veils and the header ink are measured from the same pixels.

export type RGB = [number, number, number];

export interface StageScene {
  /** The colour field, ~384px wide, scrim baked in. Stretched by CSS, never blurred. */
  cloud: HTMLCanvasElement;
  /** The light behind the card: the plate's mean tone warmed toward gold. */
  ambient: RGB;
  /** The plate's top, middle and bottom, made vivid: the colours of the drifting lights. */
  veils: RGB[];
  /** What the top and bottom of the screen show, for the ink of text laid over them. */
  topTone: RGB;
  bottomTone: RGB;
}

export const STAGE_GOLD: RGB = [201, 164, 92];
const GROUND: RGB = [5, 9, 10];

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function scaled(src: CanvasImageSource, sw: number, sh: number, w: number, h: number) {
  const c = canvas(w, h);
  const g = c.getContext("2d");
  if (g) {
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, sw, sh, 0, 0, c.width, c.height);
  }
  return c;
}

/** Halves with smoothing until the width is near [target]: true neighbourhood averages. */
function resampleTo(img: HTMLImageElement, target: number) {
  let w = img.naturalWidth;
  let h = img.naturalHeight;
  let cur: CanvasImageSource = img;
  while (Math.floor(w / 2) >= target) {
    const nw = Math.floor(w / 2);
    const nh = Math.max(1, Math.floor(h / 2));
    cur = scaled(cur, w, h, nw, nh);
    w = nw;
    h = nh;
  }
  return cur instanceof HTMLCanvasElement ? cur : scaled(cur, w, h, w, h);
}

function bakeScrim(c: HTMLCanvasElement) {
  const g = c.getContext("2d");
  if (!g) return;
  const top = c.height * 0.115;
  const span = c.height * 0.77;
  const grad = g.createLinearGradient(0, top, 0, top + span);
  grad.addColorStop(0, "rgba(0,0,0,0.30)");
  grad.addColorStop(0.35, "rgba(0,0,0,0.10)");
  grad.addColorStop(0.72, "rgba(0,0,0,0.30)");
  grad.addColorStop(1, "rgba(0,0,0,0.82)");
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
}

function meanColor(c: HTMLCanvasElement, y0: number, y1: number): RGB {
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g || y1 <= y0) return STAGE_GOLD;
  const d = g.getImageData(0, y0, c.width, y1 - y0).data;
  let r = 0;
  let gr = 0;
  let b = 0;
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i] ?? 0;
    gr += d[i + 1] ?? 0;
    b += d[i + 2] ?? 0;
  }
  return n ? [r / n, gr / n, b / n] : STAGE_GOLD;
}

export const luminance = ([r, g, b]: RGB) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const clamp = (v: number) => Math.min(255, Math.max(0, v));

function lifted(c: RGB, minimum: number): RGB {
  const l = luminance(c);
  const k = l < minimum ? minimum / Math.max(l, 0.04) : 1;
  return [clamp(c[0] * k), clamp(c[1] * k), clamp(c[2] * k)];
}

const lerp = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function vivid(c: RGB): RGB {
  const l = luminance(c) * 255;
  return lifted([clamp(l + (c[0] - l) * 2.2), clamp(l + (c[1] - l) * 2.2), clamp(l + (c[2] - l) * 2.2)], 0.5);
}

export function buildScene(img: HTMLImageElement): StageScene | null {
  if (!img.naturalWidth || !img.naturalHeight) return null;
  try {
    const tiny = resampleTo(img, 12);
    const sampled = resampleTo(img, 28);
    let cloud = tiny;
    for (let i = 0; i < 5; i++) cloud = scaled(cloud, cloud.width, cloud.height, cloud.width * 2, cloud.height * 2);
    bakeScrim(cloud);
    const h = cloud.height;
    const topTone = meanColor(cloud, Math.floor(h * 0.11), Math.floor(h * 0.27));
    const bottomTone = meanColor(cloud, Math.floor(h * 0.73), Math.floor(h * 0.89));
    const sh = sampled.height;
    const thirds = [0, 1, 2].map((i) => meanColor(sampled, Math.floor((sh * i) / 3), Math.max(Math.floor((sh * i) / 3) + 1, Math.floor((sh * (i + 1)) / 3))));
    const mean = meanColor(sampled, 0, sh);
    return { cloud, ambient: lifted(lerp(mean, STAGE_GOLD, 0.35), 0.42), veils: thirds.map(vivid), topTone, bottomTone };
  } catch {
    // A plate from another origin taints the canvas; the room stays dark rather than fail.
    return null;
  }
}

const lin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
/** WCAG relative luminance. */
const relLum = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const DARK_INK: RGB = [20, 34, 25];
const CREAM_INK: RGB = [240, 232, 212];

/**
 * Ink for text laid over the room: whichever of the dark ink and the cream reads with the
 * higher contrast against what is actually behind it. A fixed brightness threshold put dark
 * ink on mid-dark plates, where it all but vanished.
 */
export const inkOver = (tone: RGB | null | undefined) => {
  const bg = relLum(tone ?? GROUND);
  return contrast(bg, relLum(DARK_INK)) > contrast(bg, relLum(CREAM_INK)) ? "#142219" : "#f0e8d4";
};

export const rgba = ([r, g, b]: RGB, a: number) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;

const cache = new Map<string, Promise<StageScene | null>>();

/** The scene for a plate URL, built once and remembered for the visit. */
export function sceneFor(url: string): Promise<StageScene | null> {
  let p = cache.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(buildScene(img));
      img.onerror = () => resolve(null);
      img.src = url;
    });
    cache.set(url, p);
    if (cache.size > 120) cache.delete(cache.keys().next().value as string);
  }
  return p;
}
