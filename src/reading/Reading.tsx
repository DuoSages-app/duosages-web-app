// DuoSages Web — a reading (ReadingScreen.kt): the question, the cast, the Sages' answer
// streaming in, and the full reading behind native <details> doors.
//
// The same page shows a fresh reading as it is written and any reading from the journal.

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { generation, retryReading, session } from "../state/reading";
import { useObservable } from "../state/observable";
import { goToAuth } from "../state/launch";
import { CARD_STEM_BY_CODE, type DrawnCard } from "../data/tarot";
import { castChangedSource, castSource, type HexagramCast } from "../data/iching";
import { classical } from "../data/classicalReading";
import { showPosition, type SpreadSnapshot } from "../data/spreads";
import { synthesisFromJson, isSafetyReply, essence, type ReadingSynthesis } from "../domain/synthesis";
import { openReport } from "../session/ReportReply";
import { useGlassBar } from "../ui/motion";
import { hexagramPages, openStage, originOf, tarotPages } from "../stage/store";
import { firstSentence, paragraphsOf, withParagraphBreaks } from "../domain/text";
import { fmtFullDate } from "../domain/dates";
import { catalog, plateUrl, readingIChingDeck, tarotDeckFor, loadCatalog } from "../decks/decks";
import { HexagramCard } from "../iching/HexagramCard";
import { useChosenIChingDeck } from "../iching/useChosenIChingDeck";
import type { SavedReading } from "../domain/models";
import { Banner, Button, Dialog, DialogActions, Display, Muted } from "../ui/components/ui";
import { HelpCard } from "./HelpCard";
import { HexagramLines } from "./HexagramLines";
import { addNote, deleteNote, editNote } from "../state/notes";
import { entitlement, entitlementKnown } from "../state/entitlement";
import { converseInThread } from "../state/threads";
import { readings, threads } from "../state/app";
import { readingIds } from "../domain/thread";
import s from "./reading.module.css";

const streamedIds = new Set<string>();

/** The session a reading was filed in, if it is on this device. */
function sessionOf(readingId: string): string | null {
  for (const r of threads.entries.get().values()) {
    if (r.value && !r.deleted && readingIds(r.value).includes(readingId)) return r.value.id;
  }
  return null;
}
const shownSynthesisReady = (gen: { kind: string }, saved: SavedReading | null | undefined) =>
  gen.kind === "success" || !!saved;

interface Shown {
  id: string;
  question: string;
  createdAt: number;
  depth: string;
  cards: DrawnCard[];
  hexagram: HexagramCast | null;
  spread: SpreadSnapshot | null;
  deckId: string;
  ichingDeckId: string;
  synthesis: ReadingSynthesis | null;
}

function fromSaved(r: SavedReading): Shown {
  const p = r.payload;
  return {
    id: r.id,
    question: r.question,
    createdAt: r.createdAt,
    depth: r.depth,
    cards: Array.isArray(p.cards) ? (p.cards as unknown as DrawnCard[]) : [],
    hexagram: p.hexagram && typeof p.hexagram === "object" ? (p.hexagram as unknown as HexagramCast) : null,
    spread: p.spread && typeof p.spread === "object" ? (p.spread as unknown as SpreadSnapshot) : null,
    deckId: typeof p.deckId === "string" ? p.deckId : "",
    ichingDeckId: typeof p.ichingDeckId === "string" ? p.ichingDeckId : "",
    synthesis: synthesisFromJson(p.synthesis),
  };
}

export default function ReadingPage({
  id,
  onBack,
  onExplore,
  onContinue,
}: {
  id: string;
  /** Inside a session the back arrow folds the reading into the conversation. */
  onBack?: () => void;
  /** Inside a session an Explore question is asked there; elsewhere it starts a new one. */
  onExplore?: (question: string) => void;
  onContinue?: () => void;
}) {
  const navigate = useNavigate();
  const saved = useObservable(readings.entries, (e) => e.get(id));
  const sess = useObservable(session);
  const gen = useObservable(generation);
  const live = sess?.casting?.id === id ? sess.casting : null;
  // Stream the answer the first time a fresh cast's reading is shown, never on a revisit.
  const [fresh] = useState(() => live !== null && !streamedIds.has(id));
  useEffect(() => {
    if (fresh && shownSynthesisReady(gen, saved?.value)) streamedIds.add(id);
  }, [fresh, gen, saved, id]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteTitle = useId();
  const bar = useGlassBar<HTMLElement>();
  useEffect(() => void loadCatalog(), []);

  const shown: Shown | null = useMemo(() => {
    if (saved?.value && !saved.deleted) return fromSaved(saved.value);
    if (live) {
      return {
        id: live.id,
        question: live.question,
        createdAt: live.createdAt,
        depth: live.depth,
        cards: live.cards,
        hexagram: live.hexagram,
        spread: live.spread,
        deckId: live.deckId,
        ichingDeckId: live.ichingDeckId,
        synthesis: gen.kind === "success" ? gen.synthesis : null,
      };
    }
    return null;
  }, [saved, live, gen]);

  if (!shown) {
    return (
      <main className={`${s.page} ds-fade`}>
        <Display size={26}>{saved?.deleted ? "This reading was deleted" : "Reading not found"}</Display>
        <Link to="/journal" className={s.backLink}>
          Back to the journal
        </Link>
      </main>
    );
  }

  const open = !shown.question.trim();
  const synthesis = shown.synthesis;

  return (
    <main className={`${s.page} ds-fade`}>
      <header ref={bar} className={`${s.topBar} ds-glass-top`}>
        <button
          className={s.back}
          onClick={() => (onBack ? onBack() : history.length > 1 ? history.back() : void navigate({ to: "/" }))}
          aria-label="Back"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <span className={s.topTitle} data-title>
          Your Reading
        </span>
        <span className={s.topDate}>{fmtFullDate(shown.createdAt)}</span>
      </header>

      <aside className={s.side}>
      <section className={s.questionBlock}>
        <p className={s.eyebrow}>{open ? "Open reading" : "Your question"}</p>
        <p className={s.questionText}>{open ? "What the cards and coins put in front of you." : shown.question}</p>
      </section>

      <CastPanel cards={shown.cards} hexagram={shown.hexagram} spread={shown.spread} deckId={shown.deckId} ichingDeckId={shown.ichingDeckId} />
      </aside>

      {synthesis ? (
        <ReadingBody
          synthesis={synthesis}
          open={open}
          deep={shown.depth === "DEEP"}
          cards={shown.cards}
          animate={fresh}
          onExplore={
            onExplore ??
            ((q) => {
              // Asked from a saved reading: it continues the session the reading belongs to.
              const threadId = sessionOf(shown.id);
              if (threadId) {
                void converseInThread(threadId, q, { aboutReadingId: shown.id, suggested: true });
                void navigate({ to: "/session", search: { t: threadId } });
              } else {
                void navigate({ to: "/session", search: { q } });
              }
            })
          }
          onContinue={onContinue}
        />
      ) : live ? (
        <Pending />
      ) : null}

      {synthesis && saved?.value ? <Notes reading={saved.value} /> : null}

      {synthesis && saved?.value ? (
        <footer className={s.footerActions}>
          <button
            className={s.deleteLink}
            style={{ color: "var(--muted)" }}
            onClick={() =>
              openReport({
                replyText: [synthesis.answer, synthesis.reading.trim() || synthesis.synthesis].filter((x) => x.trim()).join("\n\n") || essence(synthesis),
                threadId: saved.value?.threadId ?? null,
                readingId: shown.id,
              })
            }
          >
            Report this reading
          </button>
          <button className={s.deleteLink} onClick={() => setConfirmDelete(true)}>
            Delete this reading
          </button>
        </footer>
      ) : null}

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} labelledBy={deleteTitle}>
        <Display size={22} as="h2" id={deleteTitle}>
          Delete this reading?
        </Display>
        <Muted>It goes from your journal on every device. This can't be undone.</Muted>
        <DialogActions>
          <Button variant="outline" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              await readings.remove(shown.id);
              setConfirmDelete(false);
              void navigate({ to: "/journal", replace: true });
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </main>
  );
}

/** What the seeker wrote on this reading afterwards. Newest last, as the phones show it. */
function Notes({ reading }: { reading: SavedReading }) {
  // Reading your own notes is never gated; writing needs the Journal (Plus). Nothing is
  // ever hidden or deleted when Plus lapses.
  const canWrite = useObservable(entitlement, (e) => e.journalAccess);
  const known = useObservable(entitlementKnown);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ at: number; text: string } | null>(null);
  const notes = reading.notes.filter((n) => !n.deleted && n.text.trim());
  return (
    <section className={s.notes} aria-label="Your notes">
      <h2 className={s.sectionTitle}>Your notes</h2>
      {notes.length === 0 ? <p className={s.mutedSmall}>What happened next, what you noticed, what you did. Only you see these.</p> : null}
      {notes.map((n) =>
        editing?.at === n.at ? (
          <form
            key={n.at}
            className={s.noteEdit}
            onSubmit={(e) => {
              e.preventDefault();
              if (editing.text.trim()) void editNote(reading.id, n.at, editing.text);
              setEditing(null);
            }}
          >
            <textarea className={s.noteInput} value={editing.text} onChange={(e) => setEditing({ at: n.at, text: e.target.value })} autoFocus />
            <div className={s.noteActions}>
              <button type="button" className={s.noteLink} onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className={s.noteLink}>
                Save
              </button>
            </div>
          </form>
        ) : (
          <article key={n.at} className={s.note}>
            <p className={s.eyebrow}>{n.label || fmtFullDate(n.at)}</p>
            <p className={s.noteText}>{n.text}</p>
            <div className={s.noteActions}>
              {canWrite ? (
                <button className={s.noteLink} onClick={() => setEditing({ at: n.at, text: n.text })}>
                  Edit
                </button>
              ) : null}
              <button className={`${s.noteLink} ${s.noteDanger}`} onClick={() => void deleteNote(reading.id, n.at)}>
                Delete
              </button>
            </div>
          </article>
        ),
      )}
      {known && !canWrite ? (
        <div className={s.journalGate}>
          <p className={s.noteText} style={{ fontWeight: 500 }}>
            Your DuoSages Journal
          </p>
          <p className={s.mutedSmall} style={{ margin: "6px 0 0" }}>
            {notes.length === 0
              ? "Plus opens the Journal, a private record of what each reading meant, kept alongside it. Plus is available in the iPhone and Android apps and applies here when you sign in."
              : "Your notes are all still here. Plus lets you add to them again."}
          </p>
        </div>
      ) : null}
      {known && canWrite ? (
      <form
        className={s.noteEdit}
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) {
            void addNote(reading.id, draft);
            setDraft("");
          }
        }}
      >
        <textarea className={s.noteInput} placeholder="Add a note…" value={draft} maxLength={4000} onChange={(e) => setDraft(e.target.value)} />
        {draft.trim() ? (
          <div className={s.noteActions}>
            <button type="submit" className={s.noteLink}>
              Save note
            </button>
          </div>
        ) : null}
      </form>
      ) : null}
    </section>
  );
}

/** While the Sages write: the cast is already on screen; the answer follows. */
function Pending() {
  const gen = useObservable(generation);
  if (gen.kind === "failure") {
    return (
      <section className={s.failed} role="alert">
        <p className={s.eyebrow}>{gen.signIn ? "One more step" : navigator.onLine ? "Reading failed" : "You're offline"}</p>
        <p className={s.prose}>{gen.message}</p>
        <p className={s.mutedSmall}>Your cast is kept. The reading uses the same cards when you try again.</p>
        {gen.signIn ? <Button onClick={goToAuth}>Sign in</Button> : <Button onClick={retryReading}>Retry</Button>}
      </section>
    );
  }
  if (gen.kind === "refused") {
    return (
      <section className={s.failed}>
        <p className={s.eyebrow}>Come back soon</p>
        <p className={s.prose}>{gen.message}</p>
      </section>
    );
  }
  return (
    <section className={s.writing} aria-busy="true" aria-live="polite">
      <img src="/img/mascot_book.webp" alt="" width={96} height={96} className={s.writingMascot} />
      <p className={s.writingText}>The Sages are reading your cast</p>
      <div className={s.shimmer} />
      <div className={s.shimmer} style={{ width: "86%" }} />
      <div className={s.shimmer} style={{ width: "64%" }} />
    </section>
  );
}

// ── The cast ─────────────────────────────────────────────────────────────────

function CastPanel(props: { cards: DrawnCard[]; hexagram: HexagramCast | null; spread: SpreadSnapshot | null; deckId: string; ichingDeckId: string }) {
  const deck = tarotDeckFor(props.deckId);
  // A card tapped in a reading opens on its meaning; a tap on the card shows the picture alone.
  const open = (i: number, el: Element) =>
    openStage({
      pages: tarotPages(
        props.cards.map((c) => ({ ...c, position: showPosition(c.position, props.spread?.options ?? null) })),
        deck,
      ),
      index: i,
      origin: originOf(el),
      openSheet: true,
      title: deck.name,
    });
  return (
    <section className={s.cast} aria-label="The cast">
      <div className={s.castHalf}>
        <p className={s.castTitle}>Tarot</p>
        <ul className={s.cards}>
          {props.cards.map((c, i) => {
            const stem = CARD_STEM_BY_CODE.get(c.code);
            return (
              <li key={c.code} className={s.cardItem}>
                <button className={s.cardThumb} onClick={(e) => open(i, e.currentTarget)} aria-label={`${c.name}${c.reversed ? ", reversed" : ""}. Open`}>
                  {stem ? (
                    <img
                      src={plateUrl(deck, stem, "thumb")}
                      srcSet={`${plateUrl(deck, stem, "thumb")} 300w, ${plateUrl(deck, stem, "card")} 720w`}
                      sizes="96px"
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className={c.reversed ? s.reversedImg : undefined}
                    />
                  ) : null}
                </button>
                <span className={s.cardPos}>{showPosition(c.position, props.spread?.options ?? null)}</span>
                <span className={s.cardName}>{c.name}</span>
                {c.reversed ? <span className={s.cardRev}>Reversed</span> : null}
              </li>
            );
          })}
        </ul>
      </div>
      {props.hexagram ? <HexagramPair cast={props.hexagram} ichingDeckId={props.ichingDeckId} /> : null}
    </section>
  );
}

function HexagramPair({ cast, ichingDeckId }: { cast: HexagramCast; ichingDeckId: string }) {
  const c = classical(cast);
  const decks = useObservable(catalog);
  // The I Ching deck this reading was cast with, else the one chosen now (rememberIChingDeck).
  const chosen = useChosenIChingDeck();
  const ichingDeck = readingIChingDeck(ichingDeckId, decks, chosen);
  const open = (resulting: boolean, el: Element) => {
    const pages = hexagramPages(cast, ichingDeck);
    const first = resulting ? pages.findIndex((p) => p.position === "Resulting hexagram") : 0;
    openStage({ pages, index: Math.max(0, first), origin: originOf(el), openSheet: true, title: ichingDeck?.name ?? "I Ching", cast });
  };
  const primary = castSource(cast);
  const changed = cast.changing.length > 0 ? castChangedSource(cast) : null;
  const changedLines = cast.lines.map((v) => (v === 6 ? 7 : v === 9 ? 8 : v));
  return (
    <div className={s.castHalf}>
      <p className={s.castTitle}>I Ching</p>
      <div className={`${s.hexPair} ${ichingDeck ? s.hexPairCards : ""}`}>
        <figure className={s.hexFigure} role="button" tabIndex={0} aria-label={`${primary.name}. Open`} onClick={(e) => open(false, e.currentTarget)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open(false, e.currentTarget))}>
          {ichingDeck ? (
            <span className={s.hexCardBox}>
              <HexagramCard number={primary.number} lines={cast.lines} deck={ichingDeck} name={primary.name} />
            </span>
          ) : (
            <HexagramLines lines={cast.lines} moving />
          )}
          <figcaption>
            <span className={s.hexNumber}>{primary.number}</span>
            <span className={s.hexName}>{primary.name}</span>
          </figcaption>
        </figure>
        {changed ? (
          <>
            <span className={s.becomes}>Becomes</span>
            <figure className={s.hexFigure} role="button" tabIndex={0} aria-label={`${changed.name}. Open`} onClick={(e) => open(true, e.currentTarget)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open(true, e.currentTarget))}>
              {ichingDeck ? (
                <span className={s.hexCardBox}>
                  <HexagramCard number={changed.number} lines={changedLines} deck={ichingDeck} name={changed.name} />
                </span>
              ) : (
                <HexagramLines lines={changedLines} />
              )}
              <figcaption>
                <span className={s.hexNumber}>{changed.number}</span>
                <span className={s.hexName}>{changed.name}</span>
              </figcaption>
            </figure>
          </>
        ) : null}
      </div>
      <p className={s.mutedSmall}>
        {c.movingPositions.length === 0
          ? "No lines moving."
          : c.movingPositions.length === 6
            ? "All six lines move."
            : `Line${c.movingPositions.length === 1 ? "" : "s"} ${c.movingPositions.join(", ")} moving.`}
      </p>
    </div>
  );
}

// ── The reading ──────────────────────────────────────────────────────────────

function Prose({ text }: { text: string }) {
  return (
    <>
      {paragraphsOf(withParagraphBreaks(text)).map((p, i) => (
        <p key={i} className={s.prose}>
          {p}
        </p>
      ))}
    </>
  );
}

function Door(props: { title: string; text: string; open?: boolean; children?: ReactNode }) {
  if (!props.text.trim()) return null;
  return (
    <details className={s.door} open={props.open}>
      <summary>
        <span>{props.title}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className={s.doorBody}>{props.children ?? <Prose text={props.text} />}</div>
    </details>
  );
}

/** Types the answer in, four characters every 12 ms, writing the DOM directly. */
function StreamedAnswer(props: { text: string; animate: boolean; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(props.onDone);
  done.current = props.onDone;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const paragraphs = paragraphsOf(props.text);
    const render = (upTo: number) => {
      el.replaceChildren();
      let left = upTo;
      for (const p of paragraphs) {
        if (left <= 0) break;
        const node = document.createElement("p");
        node.className = s.answer ?? "";
        node.textContent = p.slice(0, left);
        el.appendChild(node);
        left -= p.length;
      }
    };
    const total = paragraphs.reduce((n, p) => n + p.length, 0);
    if (!props.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      render(total);
      done.current();
      return;
    }
    let shown = 0;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      shown = Math.min(total, shown + Math.max(1, Math.floor(((now - last) / 12) * 4)));
      last = now;
      render(shown);
      if (shown < total) frame = requestAnimationFrame(tick);
      else done.current();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [props.text, props.animate]);
  return <div ref={ref} aria-live="off" />;
}

function ReadingBody(props: {
  synthesis: ReadingSynthesis;
  open: boolean;
  deep: boolean;
  cards: DrawnCard[];
  animate: boolean;
  onExplore: (q: string) => void;
  onContinue?: () => void;
}) {
  const x = props.synthesis;
  const [streamed, setStreamed] = useState(!props.animate);
  const [fullOpen, setFullOpen] = useState(props.deep);
  const full = useRef<HTMLDivElement>(null);

  if (isSafetyReply(x)) {
    return (
      <section className={s.body}>
        <Prose text={x.reading || x.answer} />
        <HelpCard kind={x.help} />
      </section>
    );
  }

  const answer = withParagraphBreaks(x.answer);
  const reading = withParagraphBreaks(x.reading || x.synthesis);
  return (
    <section className={s.body}>
      {!props.open && x.answer.trim() ? (
        <div className={s.shortAnswer}>
          <p className={s.eyebrowGold}>In short</p>
          <p className={s.shortText}>{firstSentence(x.answer)}</p>
        </div>
      ) : null}

      <div className={s.sagesSay}>
        <h2 className={s.sectionTitle}>What the Sages Say</h2>
        <p className={s.eyebrowGold}>The answer in brief</p>
        {/* The full answer for screen readers at once; the typed one is visual. */}
        <div className="visually-hidden">{answer}</div>
        <div aria-hidden>
          <StreamedAnswer text={answer} animate={props.animate} onDone={() => setStreamed(true)} />
        </div>
        {streamed ? (
          <div className="ds-enter">
            {x.keyInsights.length ? (
              <div className={s.insights}>
                <h3 className={s.insightsTitle}>What matters most</h3>
                {x.keyInsights.map((k, i) => (
                  <div key={i} className={s.insight}>
                    <p className={s.insightTitle}>{k.title}</p>
                    {k.body.trim() ? <p className={s.insightBody}>{k.body}</p> : null}
                  </div>
                ))}
              </div>
            ) : null}
            {x.takeaway.trim() ? <Prose text={x.takeaway} /> : null}
            {x.keepInMind.trim() ? (
              <div className={s.keep}>
                <img className="ds-mascot" src="/img/mascot_meditate.webp" alt="" width={52} height={52} />
                <div>
                  <p className={s.eyebrowGold}>One thing to keep in mind</p>
                  <p className={s.keepText}>{x.keepInMind}</p>
                </div>
              </div>
            ) : null}
            {x.practice.trim() ? (
              <div className={s.practice}>
                <p className={s.eyebrowGold}>Something to try this week</p>
                <p className={s.keepText}>{x.practice}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {streamed ? (
        <div className="ds-enter">
          <button
            className={s.continueLink}
            onClick={() => {
              setFullOpen(true);
              requestAnimationFrame(() => full.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
            }}
          >
            Continue to the full reading ↓
          </button>

          <div ref={full} className={s.doors}>
            <p className={s.eyebrow}>The full reading</p>
            <details className={s.door} open={fullOpen} onToggle={(e) => setFullOpen((e.target as HTMLDetailsElement).open)}>
              <summary>
                <span>Your Reading</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <div className={s.doorBody}>
                <Prose text={reading} />
              </div>
            </details>
            <p className={s.eyebrow} style={{ marginTop: 18 }}>
              The cast in detail
            </p>
            <Door title="The Tarot" text={x.tarot} open={props.deep}>
              <TarotByCard synthesis={x} cards={props.cards} />
            </Door>
            <Door title="The I Ching" text={x.iching} open={props.deep} />
            <Door title="Where the Two Systems Meet" text={x.convergence} open={props.deep} />
            <Door title="What to Watch For" text={x.trajectory} open={props.deep} />
            {x.jungian.trim() ? (
              <>
                <p className={s.eyebrow} style={{ marginTop: 18 }}>
                  A different lens
                </p>
                <Door title="A Jungian Perspective" text={x.jungian}>
                  <p className={s.mutedSmall}>A symbolic lens inspired by Jung's work.</p>
                  <Prose text={x.jungian} />
                </Door>
              </>
            ) : null}
          </div>

          {x.explore.length ? (
            <div className={s.explore}>
              <h2 className={s.sectionTitle}>Explore Further</h2>
              <p className={s.mutedSmall}>Follow a thread of this reading into the session.</p>
              {x.explore.map((q) => (
                <button key={q} className={s.exploreItem} onClick={() => props.onExplore(q)}>
                  <span>{q}</span>
                  <span aria-hidden>›</span>
                </button>
              ))}
            </div>
          ) : null}
          {props.onContinue ? (
            <button className={s.keepTalking} onClick={props.onContinue}>
              Keep talking with the Sages
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** The Tarot section split per card when the Sages wrote it that way, else as prose. */
function TarotByCard({ synthesis, cards }: { synthesis: ReadingSynthesis; cards: DrawnCard[] }) {
  if (synthesis.tarotCards.length === 0) return <Prose text={synthesis.tarot} />;
  const byNumber = new Map(synthesis.tarotCards.map((c) => [c.number, c.text]));
  const tail = paragraphsOf(synthesis.tarot).slice(synthesis.tarotCards.length);
  return (
    <>
      {cards.map((c, i) => {
        const text = byNumber.get(i + 1);
        if (!text) return null;
        return (
          <div key={c.code} className={s.byCard}>
            <p className={s.byCardName}>
              {c.name}
              {c.reversed ? <span className={s.cardRev}> Reversed</span> : null}
            </p>
            <p className={s.prose}>{text}</p>
          </div>
        );
      })}
      {tail.map((p, i) => (
        <p key={`t${i}`} className={s.prose}>
          {p}
        </p>
      ))}
    </>
  );
}

export { Banner };
