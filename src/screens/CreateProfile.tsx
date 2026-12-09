// DuoSages Web — the two first questions (the twin of CreateProfileScreen.kt).
//
// Skippable at every step, and the draft is saved on each change so a reload resumes
// where they were. The draft is not the profile: nothing syncs until they finish.

import { useId, useState, type FormEvent } from "react";
import { useObservable } from "../state/observable";
import * as launch from "../state/launch";
import { Body, Button, ChipCloud, Display, Field, Label, QuietAction } from "../ui/components/ui";
import s from "./launch.module.css";

const INTENTS = ["Clarity", "Decisions", "Self-knowledge", "Creative work", "Relationships", "Just curious"];
const QUESTION_COUNT = 2;

export default function CreateProfile() {
  const stored = useObservable(launch.launchState);
  const [question, setQuestion] = useState(Math.min(stored.profileQuestion, QUESTION_COUNT - 1));
  const [draft, setDraft] = useState(stored.profileDraft);
  const [busy, setBusy] = useState(false);
  const intentsId = useId();

  // Which way the last change went, so the next question slides in from that side.
  const [forward, setForward] = useState(true);
  const save = (q: number, d: typeof draft) => {
    if (q !== question) setForward(q > question);
    setQuestion(q);
    setDraft(d);
    launch.saveProfileDraft(q, d);
  };

  async function next(e?: FormEvent) {
    e?.preventDefault();
    if (question < QUESTION_COUNT - 1) return save(question + 1, draft);
    setBusy(true);
    await launch.completeProfile(draft);
  }

  return (
    <main className={s.screen}>
      <div className={s.column}>
        <header className={s.topBar}>
          <Label>
            {question + 1} OF {QUESTION_COUNT}
          </Label>
          <QuietAction onClick={() => void launch.skipProfile()}>Skip</QuietAction>
        </header>

        <form className={s.stack} style={{ flex: 1, paddingTop: 24 }} onSubmit={next}>
          {question === 0 ? (
            <div className={`${s.question} ${forward ? s.fromRight : s.fromLeft}`} key="name">
              <div className={s.stackTight}>
                <Label>First</Label>
                <Display size={32}>{"What should we\ncall you?"}</Display>
                <Body size={16}>Used to greet you, and nowhere else.</Body>
              </div>
              <Field
                label="Name"
                autoComplete="given-name"
                hint="Seeker"
                maxLength={60}
                value={draft.displayName}
                onValue={(v) => save(question, { ...draft, displayName: v })}
                autoFocus
              />
            </div>
          ) : (
            <div className={`${s.question} ${forward ? s.fromRight : s.fromLeft}`} key="intents">
              <div className={s.stackTight}>
                <Label>Second</Label>
                <Display size={32} id={intentsId}>
                  {"What brings\nyou here?"}
                </Display>
                <Body size={16}>Pick as many as fit. You can change this later.</Body>
              </div>
              <ChipCloud
                labelledBy={intentsId}
                options={INTENTS}
                selected={draft.intents}
                onToggle={(o) =>
                  save(question, {
                    ...draft,
                    intents: draft.intents.includes(o) ? draft.intents.filter((x) => x !== o) : [...draft.intents, o],
                  })
                }
              />
            </div>
          )}

          <div className={s.spacer} />
          <footer className={s.footer}>
            <Button type="submit" block busy={busy}>
              {question < QUESTION_COUNT - 1 ? "Next" : "Done"}
            </Button>
            {question > 0 ? (
              <QuietAction onClick={() => save(question - 1, draft)} style={{ alignSelf: "center" }}>
                ← Back
              </QuietAction>
            ) : null}
          </footer>
        </form>
      </div>
    </main>
  );
}
