// DuoSages Web — the session: one surface for the whole loop (SessionScreen.kt).
//
// Say what's on your mind → the question is found → the coins fall and the cards turn →
// the reading streams in → you push back, and it answers. The ritual and the reading are
// phases of this page, not separate destinations: the conversation stays mounted
// underneath, so returning from a reading lands exactly where you were.

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { authState } from "../cloud/auth";
import { userOf } from "../cloud/types";
import type { CastRefusal } from "../cloud/oracle";
import { goToAuth } from "../state/launch";
import { useObservable } from "../state/observable";
import { readings, settings, threads } from "../state/app";
import { journal } from "../state/selectors";
import { session, generation } from "../state/reading";
import {
  Intake,
  appendNote,
  castQuestions,
  castSuggested,
  checkBeforeCastInThread,
  converseInThread,
  deleteThread,
  discardIfEmpty,
  prepareThreadCast,
  preparingCast,
  renameThread,
  sessionError,
  setThreadStatus,
  thinking,
  threadSafety,
  type CastGate,
} from "../state/threads";
import { asksForACast, spreadSuggestionFor } from "../domain/castCue";
import { recentRecasts } from "../domain/text";
import { readingIds } from "../domain/thread";
import type { Thread, Turn } from "../domain/models";
import { RitualStage } from "../ritual/Ritual";
import ReadingPage from "../reading/Reading";
import { HelpCard } from "../reading/HelpCard";
import { Button, Dialog, DialogActions, Display, Field, Muted } from "../ui/components/ui";
import { useSpreadChoice, type SpreadChoice } from "./spreadChoice";
import { CastChooser, CastSheet, SpreadLine, SpreadPicker, TwoPathsNames } from "./SpreadPicker";
import { NoteTurn, NotPeopleLine, ReadingTurn, SageTurn, SeekerTurn, Thinking, useStickToBottom } from "./Turns";
import { openReport } from "./ReportReply";
import s from "./session.module.css";
import launch from "../screens/launch.module.css";

type Phase = "talk" | "cast" | "read";
const RECAST_GUARD_FROM = 2;

export default function SessionPage(props: { threadId: string | null; seed?: string; dailyDay?: string; openCast?: boolean }) {
  const navigate = useNavigate();
  const user = useObservable(authState, userOf);
  const [threadId, setThreadId] = useState(props.threadId);
  const [phase, setPhase] = useState<Phase>("talk");
  const [refusal, setRefusal] = useState<CastRefusal | null>(null);
  const [ready, setReady] = useState<Promise<boolean> | null>(null);
  const sess = useObservable(session);
  const intake = useMemo(() => new Intake(), []);
  const defaultSpread = useObservable(settings.value, (v) => v.defaultSpread);
  const [directChoice, directState] = useSpreadChoice(defaultSpread);
  // Home's Direct cast: this page is only the spread and the button, never the conversation.
  const direct = !!props.openCast && !props.threadId;

  // The session this page made itself (the intake becoming one, or a cast filed by its
  // reading). Its id reaching the address must not reset the page.
  const madeHere = useRef<string | null>(null);

  // Keep the address in step once this page makes a session: only the search parameter
  // changes, which keeps this page (and the cast it may be in the middle of) mounted.
  useEffect(() => {
    if (!threadId || threadId === props.threadId) return;
    madeHere.current = threadId;
    void navigate({ to: "/session", search: { t: threadId }, replace: true });
  }, [threadId, props.threadId, navigate]);

  // Sent to a different session from outside (a link while already here): show it.
  useEffect(() => {
    if (props.threadId && props.threadId !== threadId && props.threadId !== madeHere.current) {
      setThreadId(props.threadId);
      setPhase("talk");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.threadId]);

  /**
   * Opens the ritual at once; the safety and allowance check runs behind it and the
   * ritual waits on it before the first coin. A refusal or a word from the Sages closes
   * the ritual again and is shown here or in the conversation.
   */
  const beginCast = (gate: Promise<CastGate>, onProceed?: () => void) => {
    setReady(
      gate.then(
        (g) => {
          if (g.refusal) setRefusal(g.refusal);
          if (g.proceed) onProceed?.();
          return g.proceed;
        },
        () => true, // the reading keeps its own safety rules if the check itself fails
      ),
    );
    setPhase("cast");
  };

  if (!user) {
    return (
      <main className={`${s.page} ds-fade`}>
        <div className={s.scroll}>
          <div className={s.empty}>
            <img className="ds-mascot" src="/img/mascot_cards.webp" alt="" width={160} height={160} />
            <Display size={26}>A session needs an account</Display>
            <Muted center>It's free, and it's what your readings are written into, so they follow you to every device.</Muted>
            <Button onClick={goToAuth}>Sign in or create an account</Button>
          </div>
        </div>
      </main>
    );
  }

  const leave = () => {
    intake.keepIfSubstantial();
    void navigate({ to: "/" });
  };

  if (phase === "cast" && sess) {
    return (
      <div className={s.phase}>
        <RitualStage
          key={sess.ritualId}
          session={sess}
          onComplete={() => {
            const id = session.get()?.threadId;
            if (id) setThreadId(id);
            setPhase("read");
          }}
          ready={ready}
          onAbandon={() => {
            if (threadId && discardIfEmpty(threadId)) setThreadId(null);
            setPhase("talk");
          }}
        />
      </div>
    );
  }

  if (phase === "read" && sess?.casting) {
    const readingId = sess.casting.id;
    return (
      <div className={s.phase}>
        <ReadingPage
          id={readingId}
          onBack={() => setPhase("talk")}
          onContinue={() => setPhase("talk")}
          onExplore={(q) => {
            const id = session.get()?.threadId ?? threadId;
            if (id) void converseInThread(id, q, { aboutReadingId: readingId, suggested: true });
            setPhase("talk");
          }}
        />
      </div>
    );
  }

  if (direct && !threadId) {
    return (
      <div className={`${s.page} ${s.phase}`}>
        <TopBar title="Direct cast" onBack={() => void navigate({ to: "/" })} />
        <main className={s.directPage}>
          <CastChooser
            choice={directChoice}
            a={directState.optionA}
            b={directState.optionB}
            missing={directState.pathsMissing}
            onBegin={() => {
              if (!directChoice.readyToCast) return directChoice.flagPathsMissing();
              beginCast(intake.beginCast("", directChoice.spread.id, directChoice.options).gate);
            }}
          />
        </main>
        <RefusalDialog refusal={refusal} onClose={() => (setRefusal(null), void navigate({ to: "/" }))} />
      </div>
    );
  }

  return (
    <div className={`${s.page} ${s.phase}`}>
      {threadId ? (
        <ThreadTalk
          threadId={threadId}
          onLeave={() => void navigate({ to: "/" })}
          onCast={(gate) => beginCast(gate)}
          onOpenReading={(id) => (sess?.casting?.id === id && generation.get().kind !== "idle" ? setPhase("read") : void navigate({ to: "/reading/$id", params: { id } }))}
        />
      ) : (
        <IntakeTalk
          intake={intake}
          seed={props.seed}
          dailyDay={props.dailyDay}
          onLeave={leave}
          onCast={(gate, threadId) => beginCast(gate, () => setThreadId(threadId))}
        />
      )}
      <RefusalDialog refusal={refusal} onClose={() => setRefusal(null)} />
    </div>
  );
}

// ── Header ───────────────────────────────────────────────────────────────────

function TopBar(props: { title: string; onBack: () => void; onMenu?: () => void }) {
  return (
    <header className={s.top}>
      <div className={s.topRow}>
        <button className={s.iconBtn} onClick={props.onBack} aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <p className={s.topTitle}>{props.title}</p>
        {props.onMenu ? (
          <button className={s.iconBtn} onClick={props.onMenu} aria-label="Session options">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <circle cx="5" cy="12" r="1.8" />
              <circle cx="12" cy="12" r="1.8" />
              <circle cx="19" cy="12" r="1.8" />
            </svg>
          </button>
        ) : (
          <span />
        )}
      </div>
    </header>
  );
}

// ── Composer ─────────────────────────────────────────────────────────────────

function Composer(props: {
  placeholder: string;
  busy: boolean;
  onSend: (text: string) => void;
  value: string;
  onChange: (v: string) => void;
  noteMode?: boolean;
  onNoteMode?: (on: boolean) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const text = props.value.trim();
    if (!text || props.busy) return;
    props.onSend(text);
    props.onChange("");
    ref.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e);
  };
  return (
    <form onSubmit={send}>
      {props.onNoteMode ? (
        <div className={s.modeRow} role="group" aria-label="What you're writing">
          <button type="button" className={s.mode} aria-pressed={!props.noteMode} onClick={() => props.onNoteMode?.(false)}>
            To the Sages
          </button>
          <button type="button" className={s.mode} aria-pressed={!!props.noteMode} onClick={() => props.onNoteMode?.(true)}>
            A note to myself
          </button>
        </div>
      ) : null}
      <div className={s.composer}>
        <textarea
          ref={ref}
          className={s.input}
          rows={1}
          value={props.value}
          placeholder={props.placeholder}
          onChange={(e) => props.onChange(e.target.value)}
          onKeyDown={onKey}
          maxLength={2000}
          aria-label={props.placeholder}
        />
        <button type="submit" className={s.send} disabled={!props.value.trim() || props.busy} aria-label={props.noteMode ? "Save note" : "Send"}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      </div>
    </form>
  );
}

// ── The cast controls ────────────────────────────────────────────────────────

function QuestionCard(props: {
  label?: string;
  hint: string;
  question: string;
  onEdit: (q: string) => void;
  onCast: () => void;
  onDismiss: () => void;
  choice: SpreadChoice;
  pathsA: string;
  pathsB: string;
  pathsMissing: boolean;
  onChangeSpread: () => void;
  preparing: boolean;
}) {
  const id = useId();
  return (
    <section className={s.questionCard} aria-labelledby={id}>
      <p id={id} className={s.qLabel}>
        {props.label ?? "The question underneath"}
      </p>
      <textarea className={s.qEdit} value={props.question} onChange={(e) => props.onEdit(e.target.value)} rows={1} aria-labelledby={id} />
      <p className={s.qHint}>{props.hint}</p>
      <SpreadLine choice={props.choice} onChange={props.onChangeSpread} />
      <TwoPathsNames choice={props.choice} a={props.pathsA} b={props.pathsB} missing={props.pathsMissing} />
      <div className={s.qActions}>
        <button className={s.castBtn} onClick={props.onCast} disabled={props.preparing}>
          {props.preparing ? "Getting the cast ready" : "Cast on this"}
        </button>
        <button className={s.notNow} onClick={props.onDismiss}>
          Not now
        </button>
      </div>
    </section>
  );
}

function CastControl(props: { lit: boolean; hasLines: boolean; enabled: boolean; preparing: boolean; onCast: () => void; onOpenCast: () => void }) {
  return (
    <div>
      {props.hasLines ? (
        <>
          <button className={`${s.castBtn} ${props.lit ? s.castGlow : ""}`} style={{ width: "100%" }} disabled={!props.enabled} onClick={props.onCast}>
            {props.preparing ? "Getting ready" : "Cast on this"}
          </button>
          {props.lit ? (
            <p className={s.castHint} style={{ marginTop: 6 }}>
              Tap Cast on this to draw the cards on your question.
            </p>
          ) : null}
        </>
      ) : (
        <button className={s.notNow} style={{ display: "block", margin: "0 auto" }} disabled={!props.enabled} onClick={props.onOpenCast}>
          Cast with no question
        </button>
      )}
    </div>
  );
}

/** The cast flow shared by the intake and a session: spread first, then the guards. */
function useCaster(choice: SpreadChoice, opts: { onOpenPicker: (after: string) => void }) {
  const [repeat, setRepeat] = useState<null | (() => void)>(null);
  const tryCast = (question: string, go: () => void) => {
    if (choice.needsPick) return opts.onOpenPicker(question);
    if (!choice.readyToCast) return choice.flagPathsMissing();
    const all = journal(readings.entries.get());
    if (question.trim() && recentRecasts(question, all) >= RECAST_GUARD_FROM) return setRepeat(() => go);
    go();
  };
  const dialog = (
    <RepeatDialog
      open={repeat !== null}
      onTalk={() => setRepeat(null)}
      onCast={() => {
        const go = repeat;
        setRepeat(null);
        go?.();
      }}
    />
  );
  return { tryCast, dialog };
}

function RepeatDialog(props: { open: boolean; onTalk: () => void; onCast: () => void }) {
  const title = useId();
  return (
    <Dialog open={props.open} onClose={props.onTalk} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        The same question again
      </Display>
      <Muted>A new reading won't know more than the first one did. You could talk it through with the Sages instead.</Muted>
      <DialogActions>
        <Button variant="outline" onClick={props.onCast}>
          Cast anyway
        </Button>
        <Button onClick={props.onTalk}>Talk it through</Button>
      </DialogActions>
    </Dialog>
  );
}

function RefusalDialog(props: { refusal: CastRefusal | null; onClose: () => void }) {
  const title = useId();
  const r = props.refusal;
  const fairUse = r?.reason === "fair_use";
  let message = r?.message ?? "";
  if (r && fairUse && r.openAt) {
    const at = new Date(r.openAt);
    const sameDay = at.toDateString() === new Date().toDateString();
    const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(at);
    message = `You've had a lot of readings today. Readings open again ${sameDay ? `at ${clock}` : `tomorrow at ${clock}`}. You can keep talking with the Sages until then.`;
  }
  if (r && !message.trim()) {
    message = fairUse
      ? "You've had a lot of readings today. Readings open again in a few hours."
      : "Today's free reading is used. A new one arrives tomorrow.";
  }
  return (
    <Dialog open={r !== null} onClose={props.onClose} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        {fairUse ? "Come back soon" : "No readings left today"}
      </Display>
      <Muted>{message}</Muted>
      {!fairUse ? <Muted>DuoSages Plus is available in the iPhone and Android apps; it applies here as soon as you sign in.</Muted> : null}
      <DialogActions>
        <Button onClick={props.onClose}>OK</Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Before a session exists ──────────────────────────────────────────────────

function IntakeTalk(props: {
  intake: Intake;
  seed?: string;
  dailyDay?: string;
  onLeave: () => void;
  onCast: (gate: Promise<CastGate>, threadId: string) => void;
}) {
  const { intake } = props;
  const lines = useObservable(intake.lines);
  const busy = useObservable(intake.thinking);
  const preparing = useObservable(intake.preparing);
  const error = useObservable(intake.error);
  const signIn = useObservable(intake.signInNeeded);
  const question = useObservable(intake.question);
  const suggestion = useObservable(intake.suggestion);
  const safety = useObservable(intake.safety);
  const defaultSpread = useObservable(settings.value, (v) => v.defaultSpread);
  const [choice, spreadState] = useSpreadChoice(defaultSpread);
  const [draft, setDraft] = useState(props.seed ?? "");
  const [picker, setPicker] = useState<{ open: boolean; after: string | null }>({ open: false, after: null });
  const [sheet, setSheet] = useState(false);
  const held = safety !== "none";
  const lastSaid = [...lines].reverse().find((l) => !l.fromSage)?.text ?? "";
  const askedHere = question === null && !held && asksForACast(lastSaid);
  const end = useStickToBottom(lines.length + (busy ? 1 : 0) + (question ? 1 : 0));

  useEffect(() => choice.suggest(suggestion), [choice, suggestion]);
  useEffect(() => {
    if (askedHere && !suggestion) choice.suggest(spreadSuggestionFor(lastSaid));
  }, [askedHere, suggestion, lastSaid, choice]);
  useEffect(() => {
    if (props.dailyDay) intake.seedFromDaily(props.dailyDay);
  }, [intake, props.dailyDay]);

  const caster = useCaster(choice, { onOpenPicker: (after) => setPicker({ open: true, after }) });
  const castOn = (q: string) => {
    if (held) return;
    caster.tryCast(q, () => {
      const { threadId, gate } = intake.beginCast(q, choice.spread.id, choice.options);
      props.onCast(gate, threadId);
    });
  };

  const helpAt = lines.map((l) => l.fromSage && l.safety === "red").lastIndexOf(true);

  return (
    <>
      <TopBar title="The Sages" onBack={props.onLeave} />
      <main className={s.scroll}>
        {lines.length === 0 ? (
          <div className={s.empty}>
            <div className={launch.liveMascot} style={{ width: 120, height: 120 }} aria-hidden>
              <div className={launch.liveStrip} />
            </div>
            <h1 className={s.emptyTitle}>What's on your mind?</h1>
            <p className={s.emptyBody}>Tell me what's happening, or start with a question. We can explore what matters to you together.</p>
          </div>
        ) : (
          <NotPeopleLine />
        )}
        {lines.map((l, i) =>
          l.fromSage ? (
            <SageTurn key={l.id} text={l.text} onReport={() => openReport({ replyText: l.text, turnId: `i-${l.id}` })}>
              {i === helpAt ? <HelpCard kind={l.help} /> : null}
            </SageTurn>
          ) : (
            <SeekerTurn key={l.id} text={l.text} />
          ),
        )}
        {busy ? <Thinking /> : null}
        {error ? (
          <div className={s.errorCard} role="alert">
            {error}
            {signIn ? <Button onClick={goToAuth}>Sign in</Button> : null}
          </div>
        ) : null}
        {question !== null && !held ? (
          <QuestionCard
            hint="Change it if it isn't right, or keep talking and it will wait."
            question={question}
            onEdit={(q) => intake.question.set(q)}
            onCast={() => castOn(question)}
            onDismiss={() => intake.question.set(null)}
            choice={choice}
            pathsA={spreadState.optionA}
            pathsB={spreadState.optionB}
            pathsMissing={spreadState.pathsMissing}
            onChangeSpread={() => setPicker({ open: true, after: null })}
            preparing={preparing}
          />
        ) : null}
        <div ref={end} />
      </main>
      <div className={s.dock}>
        <div className={s.dockInner}>
          {question === null && !held && lines.length > 0 ? (
            <>
              <SpreadLine choice={choice} onChange={() => setPicker({ open: true, after: null })} compact />
              <TwoPathsNames choice={choice} a={spreadState.optionA} b={spreadState.optionB} missing={spreadState.pathsMissing} />
            </>
          ) : null}
          {question === null && !held ? (
            <CastControl
              lit={askedHere && !draft.trim()}
              hasLines={lines.length > 0}
              enabled={!busy && !preparing}
              preparing={preparing}
              onCast={() => castOn(draft.trim() || lastSaid)}
              onOpenCast={() => setSheet(true)}
            />
          ) : null}
          <Composer
            placeholder={lines.length === 0 ? "Share a situation or ask a question…" : question !== null ? "Or say what it actually is…" : "Say more…"}
            busy={busy || preparing}
            value={draft}
            onChange={setDraft}
            onSend={(t) => void intake.send(t)}
          />
        </div>
      </div>
      <SpreadPicker
        open={picker.open}
        selectedId={choice.needsPick ? null : choice.spread.id}
        onPick={(id) => {
          choice.choose(id);
          const after = picker.after;
          setPicker({ open: false, after: null });
          if (after !== null) castOn(after);
        }}
        onClose={() => setPicker({ open: false, after: null })}
      />
      <CastSheet
        open={sheet}
        choice={choice}
        a={spreadState.optionA}
        b={spreadState.optionB}
        missing={spreadState.pathsMissing}
        onClose={() => setSheet(false)}
        onBegin={() => {
          setSheet(false);
          castOn("");
        }}
      />
      {caster.dialog}
    </>
  );
}

// ── Inside a session ─────────────────────────────────────────────────────────

function ThreadTalk(props: {
  threadId: string;
  onLeave: () => void;
  onCast: (gate: Promise<CastGate>) => void;
  onOpenReading: (id: string) => void;
}) {
  const { threadId } = props;
  const record = useObservable(threads.entries, (e) => e.get(threadId));
  const thread: Thread | null = record?.value && !record.deleted ? record.value : null;
  const entries = useObservable(readings.entries);
  const isThinking = useObservable(thinking, (set) => set.has(threadId));
  const isPreparing = useObservable(preparingCast, (set) => set.has(threadId));
  const suggested = useObservable(castSuggested, (set) => set.has(threadId));
  const suggestedQ = useObservable(castQuestions, (m) => m.get(threadId) ?? null);
  const err = useObservable(sessionError, (e) => (e?.threadId === threadId ? e : null));
  const defaultSpread = useObservable(settings.value, (v) => v.defaultSpread);
  const [choice, spreadState] = useSpreadChoice(defaultSpread);
  const [draft, setDraft] = useState("");
  const [noteMode, setNoteMode] = useState(false);
  const [question, setQuestion] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ open: boolean; after: string | null }>({ open: false, after: null });
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const navigate = useNavigate();

  const turns = useMemo(() => [...(thread?.turns ?? [])].sort((a, b) => a.at - b.at), [thread]);
  const held = thread ? threadSafety(thread) !== "none" : false;
  const lastSeeker = [...turns].reverse().find((t) => t.kind === "Seeker")?.text ?? "";
  const lit = !held && asksForACast(lastSeeker);
  const end = useStickToBottom(turns.length + (isThinking ? 1 : 0));

  useEffect(() => {
    if (suggested && suggestedQ) setQuestion(suggestedQ);
  }, [suggested, suggestedQ]);
  useEffect(() => {
    const q = question ?? (lit ? lastSeeker : "");
    if (q) choice.suggest(spreadSuggestionFor(q));
  }, [question, lit, lastSeeker, choice]);

  const caster = useCaster(choice, { onOpenPicker: (after) => setPicker({ open: true, after }) });
  const castOn = (q: string) => {
    if (held) return;
    caster.tryCast(q, () => {
      // The check reads the conversation as it is now; start it before the session moves on.
      const gate = checkBeforeCastInThread(threadId, q);
      void prepareThreadCast(threadId, q, choice.spread.id, choice.options);
      setQuestion(null);
      castSuggested.set((set) => {
        const n = new Set(set);
        n.delete(threadId);
        return n;
      });
      props.onCast(gate);
    });
  };

  if (!thread) {
    return (
      <>
        <TopBar title="The Sages" onBack={props.onLeave} />
        <main className={s.scroll}>
          <Muted>{record?.deleted ? "This session was deleted." : "This session isn't on this device yet."}</Muted>
        </main>
      </>
    );
  }

  const helpAt = turns.map((t) => (t.kind === "Sage" || t.kind === "CheckIn") && t.safety === "red").lastIndexOf(true);
  const readingCount = readingIds(thread).length;

  const renderTurn = (t: Turn, i: number) => {
    switch (t.kind) {
      case "Seeker":
        return <SeekerTurn key={t.id || i} text={t.text} fromReading={t.suggested} />;
      case "Sage":
      case "CheckIn":
        return (
          <SageTurn
            key={t.id || i}
            label={t.kind === "CheckIn" ? "The Sages ask" : undefined}
            text={t.text}
            onReport={() => openReport({ replyText: t.text, threadId, turnId: t.id })}
          >
            {i === helpAt ? <HelpCard kind={t.help ?? "crisis"} /> : null}
            {t.kind === "CheckIn" && i === turns.length - 1 ? (
              <div className={s.checkAnswers}>
                {["Did it", "Not yet", "Not for me"].map((a) => (
                  <button key={a} className={s.chipBtn} onClick={() => void converseInThread(threadId, a, { aboutReadingId: t.aboutReadingId })}>
                    {a}
                  </button>
                ))}
              </div>
            ) : null}
          </SageTurn>
        );
      case "Note":
        return <NoteTurn key={t.id || i} text={t.text} />;
      case "Reading": {
        const r = t.readingId ? entries.get(t.readingId) : undefined;
        return (
          <ReadingTurn
            key={t.id || i}
            reading={r?.value && !r.deleted ? r.value : null}
            deleted={!!r?.deleted}
            onOpen={() => t.readingId && props.onOpenReading(t.readingId)}
          />
        );
      }
      default:
        return null;
    }
  };

  return (
    <>
      <TopBar title="The Sages" onBack={props.onLeave} onMenu={() => setMenu(true)} />
      <main className={s.scroll}>
        <div>
          <h1 className={s.threadTitle}>{thread.title || "Untitled"}</h1>
          <p className={s.threadMeta}>
            {readingCount} reading{readingCount === 1 ? "" : "s"}
            {thread.status !== "Open" ? ` · ${thread.status === "Resting" ? "Set aside" : "Closed"}` : ""}
          </p>
        </div>
        {thread.intention ? (
          <div className={s.intention}>
            <p className={s.sageLabel}>What you said you'd do</p>
            <p className={s.noteText}>{thread.intention}</p>
          </div>
        ) : null}
        <NotPeopleLine />
        {turns.map(renderTurn)}
        {isThinking ? <Thinking /> : null}
        {err ? (
          <div className={s.errorCard} role="alert">
            {err.message}
            {err.signIn ? <Button onClick={goToAuth}>Sign in</Button> : null}
          </div>
        ) : null}
        {question !== null && !held ? (
          <QuestionCard
            label="Cast on this"
            hint="Shape it however you like, then cast."
            question={question}
            onEdit={setQuestion}
            onCast={() => castOn(question)}
            onDismiss={() => {
              setQuestion(null);
              castSuggested.set((set) => {
                const n = new Set(set);
                n.delete(threadId);
                return n;
              });
            }}
            choice={choice}
            pathsA={spreadState.optionA}
            pathsB={spreadState.optionB}
            pathsMissing={spreadState.pathsMissing}
            onChangeSpread={() => setPicker({ open: true, after: null })}
            preparing={isPreparing}
          />
        ) : null}
        <div ref={end} />
      </main>
      <div className={s.dock}>
        <div className={s.dockInner}>
          {question === null && !held && !noteMode ? (
            <>
              <SpreadLine choice={choice} onChange={() => setPicker({ open: true, after: null })} compact />
              <TwoPathsNames choice={choice} a={spreadState.optionA} b={spreadState.optionB} missing={spreadState.pathsMissing} />
              <CastControl
                lit={lit && !draft.trim()}
                hasLines
                enabled={!isThinking && !isPreparing}
                preparing={isPreparing}
                onCast={() => castOn(draft.trim() || lastSeeker)}
                onOpenCast={() => setSheet(true)}
              />
            </>
          ) : null}
          <Composer
            placeholder={noteMode ? "Write a note only you will see…" : "Say what's on your mind"}
            busy={isThinking || isPreparing}
            value={draft}
            onChange={setDraft}
            noteMode={noteMode}
            onNoteMode={setNoteMode}
            onSend={(text) => (noteMode ? void appendNote(threadId, text) : void converseInThread(threadId, text))}
          />
        </div>
      </div>

      <SpreadPicker
        open={picker.open}
        selectedId={choice.needsPick ? null : choice.spread.id}
        onPick={(id) => {
          choice.choose(id);
          const after = picker.after;
          setPicker({ open: false, after: null });
          if (after !== null) castOn(after);
        }}
        onClose={() => setPicker({ open: false, after: null })}
      />
      <CastSheet
        open={sheet}
        choice={choice}
        a={spreadState.optionA}
        b={spreadState.optionB}
        missing={spreadState.pathsMissing}
        onClose={() => setSheet(false)}
        onBegin={() => {
          setSheet(false);
          castOn("");
        }}
      />
      {caster.dialog}
      <ThreadMenu
        open={menu}
        thread={thread}
        onClose={() => setMenu(false)}
        onRename={() => (setMenu(false), setRenaming(true))}
        onStatus={(st) => (setMenu(false), void setThreadStatus(threadId, st))}
        onDelete={() => (setMenu(false), setConfirmDelete(true))}
      />
      <RenameDialog open={renaming} initial={thread.title} onClose={() => setRenaming(false)} onSave={(t) => (setRenaming(false), void renameThread(threadId, t))} />
      <DeleteSessionDialog
        open={confirmDelete}
        readingCount={readingCount}
        onClose={() => setConfirmDelete(false)}
        onDelete={async () => {
          setConfirmDelete(false);
          await deleteThread(threadId);
          void navigate({ to: "/", replace: true });
        }}
      />
    </>
  );
}

function ThreadMenu(props: {
  open: boolean;
  thread: Thread;
  onClose: () => void;
  onRename: () => void;
  onStatus: (s: Thread["status"]) => void;
  onDelete: () => void;
}) {
  const title = useId();
  const st = props.thread.status;
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <p id={title} className={s.qLabel}>
        This session
      </p>
      <div className={s.menuList}>
        <button className={s.menuItem} onClick={props.onRename}>
          Rename it
        </button>
        {st === "Closed" ? (
          <button className={s.menuItem} onClick={() => props.onStatus("Open")}>
            Reopen it
          </button>
        ) : st === "Resting" ? (
          <>
            <button className={s.menuItem} onClick={() => props.onStatus("Open")}>
              Bring it back
            </button>
            <button className={s.menuItem} onClick={() => props.onStatus("Closed")}>
              Close it. I'm done with this
            </button>
          </>
        ) : (
          <>
            <button className={s.menuItem} onClick={() => props.onStatus("Resting")}>
              Set it aside for now
            </button>
            <button className={s.menuItem} onClick={() => props.onStatus("Closed")}>
              Close it. I'm done with this
            </button>
          </>
        )}
        <button className={`${s.menuItem} ${s.menuDanger}`} onClick={props.onDelete}>
          Delete the session
        </button>
      </div>
    </Dialog>
  );
}

function RenameDialog(props: { open: boolean; initial: string; onClose: () => void; onSave: (t: string) => void }) {
  const title = useId();
  const [value, setValue] = useState(props.initial);
  useEffect(() => setValue(props.initial), [props.initial, props.open]);
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) props.onSave(value.trim());
        }}
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
      >
        <Display size={22} as="h2" id={title}>
          Name this session
        </Display>
        <Field label="Name" value={value} onValue={setValue} maxLength={80} autoFocus />
        <Muted>The question that opened this is still on the reading. This is just what you call it.</Muted>
        <DialogActions>
          <Button variant="outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!value.trim()}>
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function DeleteSessionDialog(props: { open: boolean; readingCount: number; onClose: () => void; onDelete: () => void }) {
  const title = useId();
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        Delete this session?
      </Display>
      <Muted>
        {props.readingCount === 0
          ? "The session and everything said in it goes."
          : `The session goes, with everything said in it. ${props.readingCount === 1 ? "The reading stays in your journal." : "The readings stay in your journal."}`}
      </Muted>
      <DialogActions>
        <Button variant="outline" onClick={props.onClose}>
          Cancel
        </Button>
        <Button onClick={props.onDelete}>Delete</Button>
      </DialogActions>
    </Dialog>
  );
}
