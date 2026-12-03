// DuoSages Web — the spread menu: by category, with "More depth" set apart, and a small
// map of where each card falls (SpreadPickerSheet in SpreadChooser.kt).

import { useId, useRef, useState } from "react";
import { SPREAD_CATEGORIES, SPREADS, spreadColumns, spreadRows, type Spread } from "../data/spreads";
import { Button, Dialog, DialogActions, Display, Field, Muted } from "../ui/components/ui";
import type { SpreadChoice } from "./spreadChoice";
import s from "./session.module.css";

/** Where each card falls, drawn small inside a fixed slot so every label lines up. */
function SpreadMap({ spread }: { spread: Spread }) {
  const cols = spreadColumns(spread);
  const rows = spreadRows(spread);
  // Fit a 40 x 52 box: cards keep their 2:3 shape however many rows and columns.
  const cell = Math.max(5, Math.min(9, Math.floor((40 - (cols - 1) * 2) / cols), Math.floor((52 - (rows - 1) * 2) / (rows * 1.5))));
  return (
    <span className={s.mapSlot} aria-hidden>
      <span
        className={s.spreadMap}
        style={{ gridTemplateColumns: `repeat(${cols}, ${cell}px)`, gridTemplateRows: `repeat(${rows}, ${Math.round(cell * 1.5)}px)` }}
      >
        {spread.slots.map((slot, i) => (
          <span key={i} style={{ gridRow: slot.row, gridColumn: slot.column }} />
        ))}
      </span>
    </span>
  );
}

export function SpreadLine(props: { choice: SpreadChoice; onChange: () => void; compact?: boolean }) {
  const spread = props.choice.spread;
  return (
    <button className={s.spreadLine} onClick={props.onChange}>
      <SpreadMap spread={spread} />
      <span className={s.spreadText}>
        <span className={s.spreadLead}>{props.choice.lead}</span>
        <span className={s.spreadName}>{props.choice.needsPick ? "Pick one before the draw" : spread.name}</span>
        {!props.compact && props.choice.reason ? <span className={s.spreadReason}>{props.choice.reason}</span> : null}
      </span>
      <span className={s.spreadChange}>Change</span>
    </button>
  );
}

export function TwoPathsNames(props: { choice: SpreadChoice; a: string; b: string; missing: boolean }) {
  if (props.choice.spread.id !== "two_paths") return null;
  return (
    <div className={s.paths}>
      <Field label="Path A" hint="Stay where I am" value={props.a} onValue={(v) => props.choice.setOptions(v, props.b)} maxLength={60} />
      <Field
        label="Path B"
        hint="Take the new role"
        value={props.b}
        onValue={(v) => props.choice.setOptions(props.a, v)}
        maxLength={60}
        error={props.missing ? "Name both paths so the reading can compare them." : null}
      />
    </div>
  );
}

export function SpreadPicker(props: { open: boolean; selectedId: string | null; onPick: (id: string) => void; onClose: () => void }) {
  const title = useId();
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        Choose a spread
      </Display>
      <div className={s.pickerList}>
        {SPREAD_CATEGORIES.map((cat) => {
          const inCat = SPREADS.filter((x) => x.category === cat.id);
          if (!inCat.length) return null;
          const main = inCat.filter((x) => !x.moreDepth);
          const deep = inCat.filter((x) => x.moreDepth);
          const row = (x: Spread) => (
            <button
              key={x.id}
              className={s.pickerRow}
              aria-pressed={props.selectedId === x.id}
              onClick={() => props.onPick(x.id)}
            >
              <SpreadMap spread={x} />
              <span className={s.spreadText}>
                <span className={s.spreadName}>
                  {x.name} <span className={s.cardCount}>· {x.slots.length} card{x.slots.length === 1 ? "" : "s"}</span>
                </span>
                <span className={s.spreadReason}>{x.blurb}</span>
              </span>
            </button>
          );
          return (
            <section key={cat.id}>
              <p className={s.pickerCat}>{cat.label}</p>
              {main.map(row)}
              {deep.length ? <p className={s.pickerDeep}>More depth</p> : null}
              {deep.map(row)}
            </section>
          );
        })}
      </div>
      <DialogActions>
        <Button variant="outline" onClick={props.onClose}>
          Cancel
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * A cast with no question: the spread it will use, already chosen (Settings, or the
 * suggestion), and one button to begin. The chosen spread is itself the button that
 * opens the others; the list sits in the page's own scroll (no box scrolling inside a
 * box), and the Begin button stays pinned at the foot with a fade above it, so it is
 * always reachable and the fade says there is more above.
 */
export function CastChooser(props: {
  choice: SpreadChoice;
  a: string;
  b: string;
  missing: boolean;
  onBegin: () => void;
  onCancel?: () => void;
  titleId?: string;
}) {
  const [open, setOpen] = useState(props.choice.needsPick);
  const top = useRef<HTMLDivElement>(null);
  const spread = props.choice.spread;
  const picked = !props.choice.needsPick;
  const listId = useId();

  const pick = (id: string) => {
    props.choice.choose(id);
    if (id === "two_paths") return; // the paths still need their names, right below
    setOpen(false);
    requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  return (
    <div className={s.chooser}>
      <div ref={top} className={s.chooserHead}>
        <Display size={24} as="h2" id={props.titleId}>
          Cast with no question
        </Display>
        <Muted>The coins fall and the cards are drawn, and the Sages read what comes.</Muted>
      </div>

      <button
        className={`${s.chosen} ${open ? s.chosenOpen : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
      >
        {picked ? <SpreadMap spread={spread} /> : null}
        <span className={s.spreadText}>
          <span className={s.spreadLead}>{picked ? props.choice.lead : "Choose a spread"}</span>
          <span className={s.spreadName}>
            {picked ? spread.name : "Pick one to begin"}
            {picked ? <span className={s.cardCount}> · {spread.slots.length} card{spread.slots.length === 1 ? "" : "s"}</span> : null}
          </span>
          {picked ? <span className={s.spreadReason}>{spread.blurb}</span> : null}
        </span>
        <span className={s.chosenAction}>
          {open ? "Done" : "Change"}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>

      <TwoPathsNames choice={props.choice} a={props.a} b={props.b} missing={props.missing} />

      {open ? (
        <div id={listId} className={s.spreadList} role="listbox" aria-label="Spreads">
          {SPREAD_CATEGORIES.map((cat) => {
            const inCat = SPREADS.filter((x) => x.category === cat.id);
            if (!inCat.length) return null;
            return (
              <section key={cat.id} className={s.spreadGroup}>
                <p className={s.pickerCat}>{cat.label}</p>
                {inCat.map((x) => {
                  const on = picked && spread.id === x.id;
                  return (
                    <button key={x.id} role="option" aria-selected={on} className={`${s.spreadOption} ${on ? s.spreadOptionOn : ""}`} onClick={() => pick(x.id)}>
                      <SpreadMap spread={x} />
                      <span className={s.spreadText}>
                        <span className={s.spreadName}>
                          {x.name} <span className={s.cardCount}>· {x.slots.length}</span>
                        </span>
                        <span className={s.spreadReason}>{x.blurb}</span>
                      </span>
                      <span className={s.check} aria-hidden>
                        {on ? (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M5 12.5l4.5 4.5L19 7.5" />
                          </svg>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </section>
            );
          })}
        </div>
      ) : null}

      <div className={s.chooserFoot}>
        {props.onCancel ? (
          <Button variant="outline" onClick={props.onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button onClick={props.onBegin} disabled={!picked} block>
          Begin the cast
        </Button>
      </div>
    </div>
  );
}

export function CastSheet(props: {
  open: boolean;
  choice: SpreadChoice;
  a: string;
  b: string;
  missing: boolean;
  onBegin: () => void;
  onClose: () => void;
}) {
  const title = useId();
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <CastChooser {...props} titleId={title} onCancel={props.onClose} />
    </Dialog>
  );
}
