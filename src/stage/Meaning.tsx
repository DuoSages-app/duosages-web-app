// DuoSages Web — the meaning under the card stage (CardFocusPage in CardStageScenery.kt,
// HexagramFocusEntry in HexagramReferenceSheet.kt). The same definition wherever the card
// is opened and whatever the deck; the question and the reading never reach it.
//
// Each block carries data-bloom: the stage fades and lifts it in as the sheet's own travel
// passes its slot, so the words arrive in order under the finger.

import { useEffect, useState, type ReactNode } from "react";
import { cardFocus, hexagramFocus, hexagramReference, PERSPECTIVE_AREAS, type CardFocus, type HexagramFocus, type HexagramReference, type PerspectiveArea } from "../data/reference/symbolReference";
import type { HexagramCast } from "../data/iching";
import { HexagramLines } from "../reading/HexagramLines";
import type { StagePage } from "./store";
import s from "./stage.module.css";

export function StageMeaning(props: { page: StagePage; cast: HexagramCast | null }) {
  return props.page.hexagram ? <HexagramMeaning key={props.page.code} page={props.page} cast={props.cast} /> : <TarotMeaning key={props.page.code} page={props.page} />;
}

function useLoaded<T>(load: () => Promise<T | undefined>, deps: unknown[]): T | undefined | null {
  const [v, setV] = useState<T | undefined | null>(null);
  useEffect(() => {
    let live = true;
    setV(null);
    void load().then((x) => live && setV(x));
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}

const Bloom = (props: { i: number; children: ReactNode; gap?: number }) => (
  <div data-bloom={props.i} style={{ opacity: 0, marginTop: props.gap }}>
    {props.children}
  </div>
);

const Prose = ({ paragraphs }: { paragraphs: readonly string[] }) => (
  <div className={s.prose}>
    {paragraphs.map((p, i) => (
      <p key={i}>{p}</p>
    ))}
  </div>
);

const Keywords = ({ words }: { words: readonly string[] }) => <p className={s.keywords}>{words.join(" · ")}</p>;

const Heart = ({ label, text }: { label: string; text: string }) => (
  <div className={s.heart}>
    <span className={s.heartLabel}>{label}</span>
    <p>{text}</p>
  </div>
);

function Expand(props: { title: string; children: ReactNode }) {
  return (
    <details className={s.expand}>
      <summary>
        {props.title}
        <svg viewBox="0 0 12 7" aria-hidden>
          <path d="M1 1l5 5 5-5" />
        </svg>
      </summary>
      <div className={s.expandBody}>{props.children}</div>
    </details>
  );
}

function Perspectives(props: { available: PerspectiveArea[]; render: (a: PerspectiveArea) => ReactNode; note: string }) {
  const [area, setArea] = useState<PerspectiveArea | "">("");
  return (
    <>
      <h3 className={s.focusHeading}>Perspectives</h3>
      <p className={s.focusNote}>{props.note}</p>
      <select className={s.select} value={area} onChange={(e) => setArea(e.target.value as PerspectiveArea | "")} aria-label="Choose a perspective">
        <option value="">Choose a perspective</option>
        {PERSPECTIVE_AREAS.filter((a) => props.available.includes(a.area)).map((a) => (
          <option key={a.area} value={a.area}>
            {a.label}
          </option>
        ))}
      </select>
      {area ? <div style={{ marginTop: 20 }}>{props.render(area)}</div> : null}
    </>
  );
}

/** "Major Arcana · VIII", "Cups · Ace". */
function identity(page: StagePage) {
  if (page.code.includes("-")) {
    const [rank, suit = ""] = page.name.split(" of ");
    return `${suit} · ${rank}`;
  }
  return `Major Arcana · ${page.code}`;
}

function TarotMeaning({ page }: { page: StagePage }) {
  const focus = useLoaded<CardFocus>(() => cardFocus(page.code), [page.code]);
  if (focus === null) return null;
  if (!focus) return <h2 className={s.focusName}>{page.name}</h2>;
  const oriented = (reversed: boolean, paragraphs: readonly string[]) => (
    <div className={s.oriented}>
      <div className={s.orientedHead}>
        {page.plate ? <img src={page.plate.thumb} alt="" className={reversed ? s.rev : undefined} /> : null}
        <span>{reversed ? "Reversed" : "Upright"}</span>
      </div>
      <Prose paragraphs={paragraphs} />
    </div>
  );
  return (
    <>
      <Bloom i={0}>
        <p className={s.identity}>{identity(page)}</p>
        <h2 className={s.focusName}>{page.name}</h2>
        {page.reversed ? <p className={s.drawnReversed}>Drawn reversed</p> : null}
        <Keywords words={focus.keywords} />
      </Bloom>
      <Bloom i={1} gap={22}>
        <Heart label="The heart of the card" text={focus.heart} />
      </Bloom>
      <Bloom i={2} gap={30}>
        <h3 className={s.focusHeading}>Meaning</h3>
      </Bloom>
      <Bloom i={3} gap={18}>
        {oriented(false, focus.upright)}
      </Bloom>
      <Bloom i={4} gap={26}>
        {oriented(true, focus.reversed)}
      </Bloom>
      <hr className={s.rule} />
      <Bloom i={5}>
        <Perspectives
          note="The card's meaning across different parts of life."
          available={focus.perspectives.map((p) => p.area)}
          render={(a) => {
            const p = focus.perspectives.find((x) => x.area === a);
            return p ? (
              <>
                <p className={s.orientLabel}>Upright</p>
                <p className={s.perspective}>{p.upright}</p>
                <div className={s.reversedNote}>
                  <p className={s.orientLabel} style={{ color: "var(--stage-muted)" }}>
                    Reversed
                  </p>
                  <p className={s.perspective}>{p.reversed}</p>
                </div>
              </>
            ) : null;
          }}
        />
      </Bloom>
      <hr className={s.rule} />
      <Bloom i={6}>
        <h3 className={s.focusHeading}>Traditional symbolism</h3>
        <p className={s.focusNote}>Traditional Tarot imagery, shared across decks.</p>
        <Expand title="Traditional Tarot imagery">
          <Prose paragraphs={focus.symbolism} />
        </Expand>
      </Bloom>
      <Bloom i={7} gap={30}>
        <h3 className={s.focusHeading}>Deeper reading</h3>
        <Expand title="A Jungian perspective">
          <Prose paragraphs={focus.jungian} />
        </Expand>
      </Bloom>
    </>
  );
}

function movingSummary(lines: number[]) {
  const moving = lines.flatMap((v, i) => (v === 6 || v === 9 ? [i + 1] : []));
  if (moving.length === 0) return null;
  if (moving.length === 6) return "All six lines are moving.";
  const list = moving.length === 1 ? `Line ${moving[0]}` : `Lines ${moving.slice(0, -1).join(", ")} and ${moving[moving.length - 1]}`;
  return `${list} ${moving.length === 1 ? "is" : "are"} moving.`;
}

function HexagramMeaning({ page }: { page: StagePage; cast: HexagramCast | null }) {
  const n = page.hexagram ?? 1;
  const data = useLoaded<[HexagramReference, HexagramFocus]>(async () => {
    const [r, f] = await Promise.all([hexagramReference(n), hexagramFocus(n)]);
    return r && f ? [r, f] : undefined;
  }, [n]);
  if (data === null) return null;
  if (!data) return <h2 className={s.focusName}>Hexagram {n}</h2>;
  const [ref, focus] = data;
  const isCast = page.position === "The hexagram cast";
  const lines = page.lines ?? [];
  const changing = isCast ? lines.flatMap((v, i) => (v === 6 || v === 9 ? [i] : [])) : [];
  return (
    <>
      <Bloom i={0}>
        <p className={s.role}>{page.position || "Hexagram"}</p>
        {!isCast && page.position ? <p className={s.focusNote}>The figure formed by the moving lines.</p> : null}
        {isCast && movingSummary(lines) ? <p className={s.focusNote}>{movingSummary(lines)}</p> : null}
        <p className={s.identity} style={{ marginTop: 10 }}>
          Hexagram {n}
        </p>
        <h2 className={s.focusName}>{ref.name}</h2>
        <p className={s.hexAlt}>
          {ref.chinese} · {ref.pinyin}
        </p>
        <p className={s.identity}>
          {ref.upperTrigram} above · {ref.lowerTrigram} below
        </p>
        <Keywords words={focus.keywords} />
      </Bloom>
      <Bloom i={1} gap={22}>
        <Heart label="The heart of the hexagram" text={focus.heart} />
      </Bloom>
      <Bloom i={2} gap={30}>
        <h3 className={s.focusHeading}>Meaning</h3>
        <div className={s.oriented}>
          <div className={s.orientedHead}>
            <HexagramLines lines={lines.map((v) => (v === 7 || v === 9 ? 7 : 8))} size={44} />
          </div>
          <Prose paragraphs={focus.meaning} />
        </div>
      </Bloom>
      {focus.perspectives.length ? (
        <>
          <hr className={s.rule} />
          <Bloom i={3}>
            <Perspectives
              note="DuoSages applications of this hexagram's theme to different areas of life."
              available={focus.perspectives.map((p) => p.area)}
              render={(a) => <Prose paragraphs={focus.perspectives.find((p) => p.area === a)?.paragraphs ?? []} />}
            />
          </Bloom>
        </>
      ) : null}
      <hr className={s.rule} />
      <Bloom i={4}>
        <Expand title="Traditional symbolism">
          <Prose paragraphs={focus.symbolism} />
        </Expand>
        <Expand title="Change & timing">
          <Prose paragraphs={[focus.timing]} />
        </Expand>
        <Expand title="Line meanings">
          <p className={s.focusNote}>Line 1 is the bottom line; line 6 is the top.</p>
          {isCast ? (
            <p className={s.focusNote}>
              {changing.length === 0 ? "No lines moved in this cast." : changing.length === 1 ? "One line moved in this cast." : changing.length === 6 ? "All six lines moved in this cast." : `${changing.length} lines moved in this cast.`}
            </p>
          ) : null}
          {ref.lines.map((note, i) => (
            <div key={i} className={`${s.lineNote} ${changing.includes(i) ? s.lineMoving : ""}`}>
              <span>Line {i + 1}</span>
              <p>{note}</p>
            </div>
          ))}
          {ref.allLinesChanging && changing.length === 6 ? <p className={s.perspective}>{ref.allLinesChanging}</p> : null}
        </Expand>
        {focus.jungian ? (
          <Expand title="A Jungian perspective">
            <Prose paragraphs={focus.jungian} />
          </Expand>
        ) : null}
      </Bloom>
    </>
  );
}
