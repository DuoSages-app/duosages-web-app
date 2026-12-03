// DuoSages Web — the ritual's sounds, on the Web Audio API.
//
// Decoded once into buffers, then each play is a fresh source node: zero latency, any
// number overlapping (three coins landing), and pitch via playbackRate as on the phones.
// The context starts on the first tap, because browsers refuse audio before a gesture.

export type Sfx = "coin_toss" | "coin_land_1" | "coin_land_2" | "card_square" | "card_shuffle";

let ctx: AudioContext | null = null;
const buffers = new Map<Sfx, Promise<AudioBuffer | null>>();

function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor({ latencyHint: "interactive" });
  return ctx;
}

function load(name: Sfx): Promise<AudioBuffer | null> {
  let p = buffers.get(name);
  if (!p) {
    p = fetch(`/sfx/${name}.m4a`)
      .then((r) => r.arrayBuffer())
      .then((data) => context()?.decodeAudioData(data) ?? null)
      .catch(() => null);
    buffers.set(name, p);
  }
  return p;
}

/** Call from a user gesture (the "By my own hand" tap) so later sounds may play. */
export function unlockAudio(names: Sfx[] = ["coin_toss", "coin_land_1", "coin_land_2", "card_square"]) {
  const c = context();
  if (c && c.state === "suspended") void c.resume();
  names.forEach((n) => void load(n));
}

export function play(name: Sfx, opts: { volume?: number; pitch?: number; enabled: boolean }) {
  if (!opts.enabled) return;
  const c = context();
  if (!c) return;
  void load(name).then((buffer) => {
    if (!buffer || c.state !== "running") return;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = opts.pitch ?? 1;
    const gain = c.createGain();
    gain.gain.value = opts.volume ?? 1;
    src.connect(gain).connect(c.destination);
    src.start();
  });
}

/** A short vibration where the platform allows it (Android browsers; iOS has none). */
export function haptic(pattern: number | number[], enabled: boolean) {
  if (!enabled || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* some browsers throw outside a gesture: never matters */
  }
}
