// DuoSages Web — the three coins and the hexagram building beneath them
// (CoinView, TossedCoin, BuildingHex in the app).
//
// A coin spins end over end (rotateX) while it is in the air and comes to rest on the
// face the cast gave it. All motion is Web Animations on transform: the compositor runs
// it, so a busy main thread never makes a coin stutter.

import { useEffect, useRef } from "react";
import type { CoinFace } from "../domain/casting";
import { haptic, play } from "./sounds";
import s from "./ritual.module.css";

const EASE_OUT_CUBIC = "cubic-bezier(0.33, 1, 0.68, 1)";
const EASE_IN_CUBIC = "cubic-bezier(0.32, 0, 0.67, 0)";
const EASE_IN_OUT = "cubic-bezier(0.42, 0, 0.58, 1)";

/** Reads the current rotateX angle out of a running spin, so landing continues from it. */
function currentAngle(anim: Animation | null): number {
  if (!anim || anim.currentTime === null) return 0;
  const t = Number(anim.currentTime) % 340;
  return (t / 340) * 360;
}

export function Coin(props: { face: CoinFace | null; spinning: boolean; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const spin = useRef<Animation | null>(null);
  const angle = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (props.spinning) {
      spin.current?.cancel();
      spin.current = el.animate([{ transform: "rotateX(0deg)" }, { transform: "rotateX(360deg)" }], {
        duration: 340,
        iterations: Infinity,
        easing: "linear",
      });
      return;
    }
    if (props.face) {
      const from = spin.current ? currentAngle(spin.current) : angle.current % 360;
      spin.current?.cancel();
      spin.current = null;
      const turns = Math.ceil(from / 360) * 360;
      const target = props.face === "T" ? turns + 180 : turns + 360;
      angle.current = target;
      el.animate([{ transform: `rotateX(${from}deg)` }, { transform: `rotateX(${target}deg)` }], {
        duration: 460,
        easing: EASE_OUT_CUBIC,
        fill: "forwards",
      });
    }
  }, [props.spinning, props.face]);

  const size = props.size ?? 86;
  return (
    <div className={s.coinWrap} style={{ width: size, height: size }}>
      <div ref={ref} className={s.coin} style={{ width: size, height: size }}>
        <img className={s.coinFace} src="/img/coin_heads.webp" alt="" draggable={false} />
        <img className={`${s.coinFace} ${s.coinBack}`} src="/img/coin_tails.webp" alt="" draggable={false} />
      </div>
    </div>
  );
}

/** One coin's arc: thrown up as the toss starts, down with a small bounce as it lands. */
export function TossedCoin(props: { face: CoinFace | null; tossing: boolean; index: number; sound: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const lift = 64;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const i = props.index;
    let cancelled = false;
    const run = async () => {
      if (props.tossing) {
        await new Promise((r) => setTimeout(r, i * 110)); // three hands never release as one
        if (cancelled) return;
        play("coin_toss", { enabled: props.sound, volume: 0.7, pitch: 0.96 + 0.04 * i });
        shadow.current?.animate(
          [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0.55)", opacity: 0.35, offset: 0.54 }, { transform: "scale(0.6)", opacity: 0.4 }],
          { duration: 560, easing: EASE_OUT_CUBIC, fill: "forwards" },
        );
        await el.animate(
          [
            { transform: "translate3d(0,0,0) scale(1)" },
            { transform: `translate3d(0,${-lift}px,0) scale(0.94)`, offset: 0.54, easing: EASE_IN_OUT },
            { transform: `translate3d(0,${-0.82 * lift}px,0) scale(0.95)` },
          ],
          { duration: 560, easing: EASE_OUT_CUBIC, fill: "forwards" },
        ).finished.catch(() => undefined);
      } else if (props.face) {
        shadow.current?.animate(
          [{ transform: "scale(0.6)", opacity: 0.4 }, { transform: "scale(1)", opacity: 1, offset: 0.48 }, { transform: "scale(0.94)", opacity: 0.9, offset: 0.76 }, { transform: "scale(1)", opacity: 1 }],
          { duration: 500, easing: EASE_IN_CUBIC, fill: "forwards" },
        );
        const anim = el.animate(
          [
            { transform: `translate3d(0,${-0.82 * lift}px,0) scale(0.95)` },
            { transform: "translate3d(0,0,0) scale(1)", offset: 0.48, easing: EASE_OUT_CUBIC },
            { transform: `translate3d(0,${-0.12 * lift}px,0) scale(0.993)`, offset: 0.76, easing: EASE_IN_CUBIC },
            { transform: "translate3d(0,0,0) scale(1)" },
          ],
          { duration: 500, easing: EASE_IN_CUBIC, fill: "forwards" },
        );
        setTimeout(() => {
          if (cancelled) return;
          play(i === 1 ? "coin_land_2" : "coin_land_1", {
            enabled: props.sound,
            volume: i === 0 ? 0.85 : 0.6,
            pitch: 0.97 + 0.03 * i,
          });
          if (i === 0) haptic([18, 40, 12], props.sound);
        }, 240 + i * 35);
        await anim.finished.catch(() => undefined);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [props.tossing, props.face, props.index, props.sound]);

  return (
    <div className={s.coinSpot}>
      <div ref={ref} className={s.coinLift}>
        <Coin face={props.face} spinning={props.tossing} />
      </div>
      <div ref={shadow} className={s.coinShadow} aria-hidden />
    </div>
  );
}

/** The hexagram growing from the bottom line up as each toss lands. */
export function BuildingHex(props: { lines: number[]; drawn: number; width?: number }) {
  const rows = [];
  for (let i = 5; i >= 0; i--) {
    const drawn = i < props.drawn;
    if (!drawn) {
      rows.push(
        <div key={i} className={`${s.hexLine} ${s.empty}`}>
          <span />
        </div>,
      );
    } else {
      const v = props.lines[i];
      const yang = v === 7 || v === 9;
      rows.push(
        <div key={i} className={`${s.hexLine} ${s.enter} ${i === props.drawn - 1 ? s.newest : ""}`}>
          <span />
          {yang ? null : <span />}
        </div>,
      );
    }
  }
  return (
    <div
      className={s.hex}
      style={{ width: props.width ?? 84 }}
      role="img"
      aria-label={`${props.drawn} of 6 lines cast`}
    >
      {rows}
    </div>
  );
}
