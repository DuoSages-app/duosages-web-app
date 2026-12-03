// DuoSages Web — What the Sages notice (AttunementScreen.kt): the guesses the Sages hold
// about the seeker, each one theirs to confirm, reword or remove, and the practices they
// were given and have not reported back on.

import { useId, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { attunement, readings } from "../state/app";
import { useObservable } from "../state/observable";
import {
  CATEGORIES,
  cleared,
  closeLoop,
  editObservation,
  pinObservation,
  pruned,
  removeObservation,
  type AttunementCategory,
} from "../domain/attunement";
import { fmtShortDate } from "../domain/dates";
import type { Observation } from "../domain/models";
import { Button, Dialog, DialogActions, Display, Field, Muted } from "../ui/components/ui";
import s from "./you.module.css";

const save = (f: Parameters<typeof attunement.update>[0]) => void attunement.update((a) => pruned(f(a), Date.now()));

export default function AttunementPage() {
  const navigate = useNavigate();
  const a = useObservable(attunement.value);
  const readingCount = useObservable(readings.entries, (e) => [...e.values()].filter((r) => r.value && !r.deleted).length);
  const [editing, setEditing] = useState<{ c: AttunementCategory; o: Observation } | null>(null);
  const [forget, setForget] = useState(false);
  const forgetTitle = useId();

  const any = CATEGORIES.some((c) => a[c.key].length > 0);
  const loops = a.openLoops.filter((l) => l.closedAt === null);

  return (
    <main className={`${s.page} ds-fade`}>
      <header className={`${s.top} ds-glass-top`}>
        <button className={s.back} onClick={() => void navigate({ to: "/you" })} aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 className={s.topTitle}>What the Sages notice</h1>
        <span />
      </header>

      <p className={s.intro}>
        These are guesses, drawn from your readings and your notes, not things you told us. They shape how your readings are
        written, so it matters that they're right. Correct anything that isn't.
      </p>

      {!any ? (
        <Muted>
          {readingCount === 0
            ? "Nothing yet. The Sages start noticing after your first reading, and notice most from the notes you write afterwards."
            : "Nothing so far. Most readings add nothing, which is as it should be, the Sages would rather notice little than invent."}
        </Muted>
      ) : null}

      {CATEGORIES.map(({ key: c, heading }) =>
        a[c].length ? (
          <section key={c} className={s.category}>
            <h2 className={s.categoryTitle}>{heading}</h2>
            {a[c].map((o, i) => (
              <article key={o.text} className={`${s.obs} ds-reveal`} style={{ "--i": i } as React.CSSProperties}>
                <span className={s.obsMeta}>{o.pinned ? "Your words" : o.timesSeen > 1 ? `Seen ${o.timesSeen} times` : "Seen once"}</span>
                <p className={s.obsText}>{o.text}</p>
                <div className={s.obsActions}>
                  <button className={s.verdict} onClick={() => save((x) => pinObservation(x, c, o.text, !o.pinned))}>
                    {o.pinned ? "Unconfirm" : "This is right"}
                  </button>
                  <button className={s.verdict} onClick={() => setEditing({ c, o })}>
                    In your words
                  </button>
                  <button className={`${s.verdict} ${s.verdictWrong}`} onClick={() => save((x) => removeObservation(x, c, o.text))}>
                    This is wrong
                  </button>
                </div>
              </article>
            ))}
          </section>
        ) : null,
      )}

      {loops.length ? (
        <section className={s.category}>
          <h2 className={s.categoryTitle}>Practices you haven't answered on</h2>
          {loops.map((l) => (
            <article key={l.readingId} className={s.obs}>
              <span className={s.obsMeta}>Given {fmtShortDate(l.issuedAt)}</span>
              <p className={s.obsText}>{l.practice}</p>
              <div className={s.obsActions}>
                <button className={s.verdict} onClick={() => save((x) => closeLoop(x, l.readingId))}>
                  Mark answered
                </button>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {any || loops.length ? (
        <button className={s.forget} onClick={() => setForget(true)}>
          Forget what you've noticed
        </button>
      ) : null}

      <EditDialog
        editing={editing}
        onClose={() => setEditing(null)}
        onSave={(text) => {
          if (editing) save((x) => editObservation(x, editing.c, editing.o.text, text));
          setEditing(null);
        }}
      />
      <Dialog open={forget} onClose={() => setForget(false)} labelledBy={forgetTitle}>
        <Display size={22} as="h2" id={forgetTitle}>
          Forget everything?
        </Display>
        <Muted>Every observation and every open practice goes. Your readings and notes stay exactly as they are.</Muted>
        <DialogActions>
          <Button variant="outline" onClick={() => setForget(false)}>
            Cancel
          </Button>
          <Button onClick={() => (setForget(false), save(cleared))}>Forget</Button>
        </DialogActions>
      </Dialog>
    </main>
  );
}

function EditDialog(props: { editing: { o: Observation } | null; onClose: () => void; onSave: (t: string) => void }) {
  const title = useId();
  const o = props.editing?.o;
  return (
    <Dialog open={!!o} onClose={props.onClose} labelledBy={title}>
      {o ? <EditForm key={o.text} original={o.text} titleId={title} onClose={props.onClose} onSave={props.onSave} /> : null}
    </Dialog>
  );
}

function EditForm(props: { original: string; titleId: string; onClose: () => void; onSave: (t: string) => void }) {
  const [text, setText] = useState(props.original);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        props.onSave(text);
      }}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <Display size={22} as="h2" id={props.titleId}>
        In your words
      </Display>
      <Field label="Observation" value={text} onValue={setText} hint="Empty to remove" autoFocus />
      <Muted>Rewording this marks it as yours. The Sages will keep it as written and won't drift off it.</Muted>
      <DialogActions>
        <Button variant="outline" onClick={props.onClose}>
          Cancel
        </Button>
        <Button type="submit">{text.trim() ? "Save" : "Remove"}</Button>
      </DialogActions>
    </form>
  );
}
