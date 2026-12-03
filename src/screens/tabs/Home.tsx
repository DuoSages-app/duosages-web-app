// DuoSages Web — Home (ThreadsHomeScreen.kt): the masthead, the sessions, and the
// floating "Something new" action.

import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { profile, readings, threads } from "../../state/app";
import { useObservable } from "../../state/observable";
import { firstName, type Thread } from "../../domain/models";
import { fmtShortDate } from "../../domain/dates";
import { OPEN_READING_TITLE } from "../../domain/text";
import { lastRedAt, threadSafety } from "../../domain/thread";
import type { StoredRecord } from "../../store/db";
import s from "../../app/shell.module.css";
import h from "./home.module.css";
import launch from "../launch.module.css";

// ── The masthead ─────────────────────────────────────────────────────────────
//
// One of three night pictures, taking turns: each open of the app moves one along from
// the last (AppStore.homeHeroIndex), so the greeting never looks the same twice running.
// Chosen once per page load, so it never changes while the app is up.

const HERO_SCENES = ["hero_lantern", "hero_ledge", "hero_bench"] as const;
const HERO_KEY = "duosages.homeHero";

const heroIndex: number = (() => {
  try {
    const last = localStorage.getItem(HERO_KEY);
    const n = last === null ? 0 : (Number.parseInt(last, 10) + 1) % HERO_SCENES.length;
    const next = Number.isNaN(n) ? 0 : n;
    localStorage.setItem(HERO_KEY, String(next));
    return next;
  } catch {
    return 0;
  }
})();

const weekdayDate = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });

function Masthead({ name }: { name: string }) {
  const scene = HERO_SCENES[heroIndex]!;
  return (
    <section className={h.hero} aria-label="Greeting">
      <img
        className={h.heroImg}
        src={`/img/${scene}.webp`}
        srcSet={`/img/${scene}-800.webp 800w, /img/${scene}.webp 1600w`}
        sizes="(max-width: 600px) 100vw, 560px"
        alt=""
        fetchPriority="high"
        decoding="async"
      />
      <div className={h.heroText}>
        <p className={h.heroDate}>{weekdayDate.format(new Date())}</p>
        <h1 className={h.heroGreeting}>{name ? `Hello, ${name}` : "Welcome back"}</h1>
      </div>
    </section>
  );
}

// ── Sessions ─────────────────────────────────────────────────────────────────

const RESTING_AFTER_MILLIS = 30 * 24 * 60 * 60 * 1000;
const effectiveStatus = (t: Thread, now: number) =>
  t.status === "Open" && now - t.lastTouched > RESTING_AFTER_MILLIS ? "Resting" : t.status;

const cache = new WeakMap<ReadonlyMap<string, StoredRecord<Thread>>, { live: Thread[]; quiet: Thread[]; total: number }>();
function sections(entries: ReadonlyMap<string, StoredRecord<Thread>>) {
  let hit = cache.get(entries);
  if (!hit) {
    const now = Date.now();
    const all = [...entries.values()].flatMap((r) => (r.value && !r.deleted ? [r.value] : []));
    const byTouch = (a: Thread, b: Thread) => b.lastTouched - a.lastTouched;
    hit = {
      live: all.filter((t) => effectiveStatus(t, now) === "Open").sort(byTouch),
      quiet: all.filter((t) => effectiveStatus(t, now) !== "Open").sort(byTouch),
      total: all.length,
    };
    cache.set(entries, hit);
  }
  return hit;
}

/** What happened last in a session, in a few words. */
function lastLine(t: Thread, gone: (id: string) => boolean): string | null {
  const turns = [...t.turns].sort((a, b) => a.at - b.at);
  if (turns.at(-1)?.kind === "CheckIn") return "The Sages have a question for you";
  const last = [...turns].reverse().find((x) => x.text.trim() || (x.kind === "Reading" && x.readingId && !gone(x.readingId)));
  if (!last) return null;
  if (last.kind === "Reading") return "Last: a reading";
  if (last.kind === "Sage") return "The Sages replied";
  if (last.kind === "Note") return "You added a note";
  return "Waiting for the Sages";
}

/** A session that touched on safety is never titled on Home. */
function shownTitle(t: Thread): string {
  if (lastRedAt(t) !== null || threadSafety(t) !== "none") return "A private session";
  const title = t.title.trim() || "Untitled";
  return title === OPEN_READING_TITLE ? `${title} · ${fmtShortDate(t.createdAt)}` : title;
}

function ThreadRow({ t, dimmed, gone, i = 0 }: { t: Thread; dimmed?: boolean; gone: (id: string) => boolean; i?: number }) {
  const asked = t.turns.at(-1)?.kind === "CheckIn";
  const line = lastLine(t, gone);
  return (
    <li className="ds-reveal" style={{ "--i": i } as React.CSSProperties}>
      <Link
        to="/session"
        search={{ t: t.id }}
        className={`${s.item} ${s.itemLink} ${dimmed ? h.dimmed : ""}`}
        preload="intent"
      >
        <p className={s.itemMeta} style={asked ? { color: "var(--blush)" } : undefined}>
          {asked ? "The Sages asked" : fmtShortDate(t.lastTouched || t.createdAt)}
          {t.status === "Closed" ? " · Closed" : ""}
        </p>
        <p className={s.itemTitle} style={{ marginTop: 6 }}>
          {shownTitle(t)}
        </p>
        {line ? <p className={s.itemBody}>{line}</p> : null}
      </Link>
    </li>
  );
}

function FirstRun() {
  return (
    <section className={h.firstRun}>
      <div className={launch.liveMascot} aria-hidden>
        <div className={launch.liveStrip} />
      </div>
      <p className={h.firstText}>Say what's on your mind and a session starts on its own. Come back any time. The Sages pick up where you left off.</p>
      <div className={h.firstActions}>
        <Link to="/session" className={h.firstPrimary} preload="intent">
          Start session
        </Link>
        <Link to="/session" search={{ open: true }} className={h.firstQuiet} preload="intent">
          Direct cast
        </Link>
      </div>
    </section>
  );
}

export default function Home() {
  const name = useObservable(profile.value, firstName);
  const { live, quiet, total } = useObservable(threads.entries, sections);
  const readingEntries = useObservable(readings.entries);
  const gone = (id: string) => !!readingEntries.get(id)?.deleted;
  const [showQuiet, setShowQuiet] = useState(false);

  return (
    <main className={`${s.content} ${h.page} ds-fade`}>
      <Masthead name={name} />

      {total === 0 ? (
        <FirstRun />
      ) : (
        <>
          <h2 className={h.sessionsTitle}>My Sessions</h2>
          {live.length === 0 ? (
            <p className={s.mutedLine} style={{ marginTop: 0 }}>
              No open sessions right now. Everything you've asked is still below, and anything new starts a new session.
            </p>
          ) : (
            <ul className={`${s.list} ${h.grid}`} aria-label="Open sessions">
              {live.map((t, i) => (
                <ThreadRow key={t.id} t={t} gone={gone} i={i} />
              ))}
            </ul>
          )}
          {quiet.length > 0 ? (
            <>
              <button className={h.quietToggle} onClick={() => setShowQuiet((v) => !v)} aria-expanded={showQuiet}>
                <span>Resting · {quiet.length}</span>
                <span className={h.quietAction}>{showQuiet ? "Hide" : "Show"}</span>
              </button>
              {showQuiet ? (
                <ul className={`${s.list} ${h.grid} ds-enter`} style={{ marginTop: 0 }} aria-label="Resting sessions">
                  {quiet.map((t, i) => (
                    <ThreadRow key={t.id} t={t} dimmed gone={gone} i={i} />
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </>
      )}

      {total > 0 ? <NewThreadAction /> : null}
    </main>
  );
}

// ── The floating action ──────────────────────────────────────────────────────
//
// Closed it is one gold pill; open, it lifts its two choices above it with the page
// dimmed behind. The label shows at rest and while scrolling back up, and folds away
// while reading downward (with a deadband, so it never flickers).

function useExpandsWithScroll(): boolean {
  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    let previous = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const v = window.scrollY;
        if (v <= 4) setExpanded(true);
        else if (v > previous + 8) setExpanded(false);
        else if (v < previous - 8) setExpanded(true);
        if (Math.abs(v - previous) > 8 || v <= 4) previous = v;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return expanded;
}

function NewThreadAction() {
  const [open, setOpen] = useState(false);
  const expanded = useExpandsWithScroll();
  const navigate = useNavigate();
  const menuId = useId();
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const go = (to: "session" | "cast") => {
    setOpen(false);
    void navigate(to === "session" ? { to: "/session" } : { to: "/session", search: { open: true } });
  };

  return (
    <>
      <div className={`${h.scrim} ${open ? h.scrimOn : ""}`} onClick={() => setOpen(false)} aria-hidden />
      <div className={h.fabWrap}>
        <div id={menuId} className={`${h.choices} ${open ? h.choicesOn : ""}`} role="menu" aria-hidden={!open}>
          <button ref={first} role="menuitem" className={h.choice} onClick={() => go("session")} tabIndex={open ? 0 : -1}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4 4v-4h-.5A1.5 1.5 0 0 1 4 14.5z" />
            </svg>
            <span>
              <span className={h.choiceTitle}>Start session</span>
              <span className={h.choiceNote}>Talk it through with the Sages</span>
            </span>
          </button>
          <button role="menuitem" className={h.choice} onClick={() => go("cast")} tabIndex={open ? 0 : -1}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" />
            </svg>
            <span>
              <span className={h.choiceTitle}>Direct cast</span>
              <span className={h.choiceNote}>Throw the coins, no question</span>
            </span>
          </button>
        </div>
        <button
          className={h.fab}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={open ? "Close" : "Something new"}
        >
          <svg className={`${h.plus} ${open ? h.plusOpen : ""}`} viewBox="0 0 14 14" aria-hidden>
            <path d="M7 1v12M1 7h12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <span className={`${h.fabLabel} ${expanded || open ? h.fabLabelOn : ""}`}>
            <span>Something new</span>
          </span>
        </button>
      </div>
    </>
  );
}
