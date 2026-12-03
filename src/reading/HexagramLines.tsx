// A hexagram drawn from its six lines, bottom line last on screen. Moving lines in gold.
// Drawn as shapes, never as a Unicode hexagram character (fonts disagree on those).

import h from "./hexagram.module.css";

export function HexagramLines(props: { lines: number[]; moving?: boolean; size?: number }) {
  const w = props.size ?? 56;
  return (
    <div className={h.lines} style={{ width: w }} aria-hidden>
      {[5, 4, 3, 2, 1, 0].map((i) => {
        const v = props.lines[i] ?? 7;
        const yang = v === 7 || v === 9;
        const moving = props.moving && (v === 6 || v === 9);
        return (
          <div key={i} className={`${h.line} ${moving ? h.moving : ""}`}>
            <span />
            {yang ? null : <span />}
          </div>
        );
      })}
    </div>
  );
}
