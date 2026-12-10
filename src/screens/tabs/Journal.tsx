// DuoSages Web — the Journal: every reading, searchable and filterable (JournalScreen.kt).
//
// Long journals stay instant: the filtering runs in a deferred render (typing never
// waits on it), rows are added in pages as the end comes into view, and each row uses
// content-visibility so off-screen rows cost no layout or paint.

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { readings, threads } from "../../state/app";
import { useObservable } from "../../state/observable";
import { journal } from "../../state/selectors";
import type { DrawnCard } from "../../data/tarot";
import type { SavedReading, Thread } from "../../domain/models";
import { Muted } from "../../ui/components/ui";
import { catalog, loadCatalog } from "../../decks/decks";
import { JournalRow } from "./JournalRow";
import { useChosenIChingDeck } from "../../iching/useChosenIChingDeck";
import s from "../../app/shell.module.css";
import j from "./journal.module.css";

type When = "any" | "month" | "year";
type Only = "annotated" | "cameBack";
const PAGE = 40;

/** Turns that answer a reading: those after it until the next cast, and any tagged to it (Thread.followUpsOf). */
function followUpsOf(t: Thread, readingId: string) {
  const ordered = [...t.turns].sort((a, b) => a.at - b.at);
  const at = ordered.findIndex((x) => x.kind === "Reading" && x.readingId === readingId);
  if (at < 0) return [];
  const following: typeof ordered = [];
  for (const x of ordered.slice(at + 1)) {
    if (x.kind === "Reading") break;
    if (x.aboutReadingId == null) following.push(x);
  }
  const tagged = ordered.filter((x) => x.aboutReadingId === readingId && x.kind !== "CheckIn");
  const seen = new Set<string>();
  return [...following, ...tagged]
    .filter((x) => !seen.has(x.id) && seen.add(x.id))
    .filter((x) => x.text.trim() && x.kind !== "Reading");
}

/** Talked about afterwards, or cast on again (Thread.cameBackAfter). */
function cameBackAfter(t: Thread, readingId: string): boolean {
  const ordered = [...t.turns].sort((a, b) => a.at - b.at);
  const at = ordered.findIndex((x) => x.kind === "Reading" && x.readingId === readingId);
  if (at < 0) return false;
  return followUpsOf(t, readingId).length > 0 || ordered.slice(at + 1).some((x) => x.kind === "Reading");
}

function searchText(r: SavedReading): string {
  const cards = Array.isArray(r.payload.cards) ? (r.payload.cards as unknown as DrawnCard[]).map((c) => c.name).join(" ") : "";
  const notes = r.notes.filter((n) => !n.deleted).map((n) => n.text).join(" ");
  return `${r.question} ${r.excerpt} ${cards} ${notes} ${r.threadTitle ?? ""}`.toLowerCase();
}

export default function Journal() {
  const all = useObservable(readings.entries, journal);
  const threadEntries = useObservable(threads.entries);
  const [query, setQuery] = useState("");
  const [when, setWhen] = useState<When>("any");
  const [only, setOnly] = useState<Set<Only>>(new Set());
  const [oldestFirst, setOldestFirst] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const deferredQuery = useDeferredValue(query);
  const decks = useObservable(catalog);
  const chosenIChing = useChosenIChingDeck();
  useEffect(() => void loadCatalog(), []);
  // The row lays out its cards against its own width, as the app's does.
  const listRef = useRef<HTMLUListElement>(null);
  const [rowWidth, setRowWidth] = useState(360);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    // One column on a phone, several on a desktop: each row lays out against its own width.
    const measure = () => setRowWidth((el.firstElementChild as HTMLElement | null)?.clientWidth || el.clientWidth);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [all.length > 0]);
  /** The session a reading was cast in, by its current name. */
  const sessionName = (r: SavedReading) => (r.threadId ? (threadEntries.get(r.threadId)?.value?.title ?? r.threadTitle) : null) || null;

  const index = useMemo(() => new Map(all.map((r) => [r.id, searchText(r)])), [all]);
  const cameBackIds = useMemo(() => {
    const ids = new Set<string>();
    if (!only.has("cameBack")) return ids;
    for (const rec of threadEntries.values()) {
      const t = rec.value;
      if (!t || rec.deleted) continue;
      for (const x of t.turns) if (x.kind === "Reading" && x.readingId && cameBackAfter(t, x.readingId)) ids.add(x.readingId);
    }
    return ids;
  }, [threadEntries, only]);

  const list = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const now = new Date();
    const from =
      when === "month" ? new Date(now.getFullYear(), now.getMonth(), 1).getTime() : when === "year" ? new Date(now.getFullYear(), 0, 1).getTime() : 0;
    const out = all.filter(
      (r) =>
        r.createdAt >= from &&
        (!q || q.split(/\s+/).every((w) => index.get(r.id)?.includes(w))) &&
        (!only.has("annotated") || r.notes.some((n) => !n.deleted && n.text.trim())) &&
        (!only.has("cameBack") || cameBackIds.has(r.id)),
    );
    return oldestFirst ? out.reverse() : out;
  }, [all, deferredQuery, when, only, oldestFirst, index, cameBackIds]);

  useEffect(() => setShown(PAGE), [deferredQuery, when, only, oldestFirst]);

  // Add a page when the end of the list comes near.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && setShown((n) => n + PAGE), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [list.length]);

  const filtered = when !== "any" || only.size > 0 || oldestFirst;
  const toggleOnly = (o: Only) =>
    setOnly((set) => {
      const n = new Set(set);
      if (n.has(o)) n.delete(o);
      else n.add(o);
      return n;
    });

  return (
    <main className={`${s.content} ds-fade`}>
      <h1 className={s.sectionTitle}>Journal</h1>
      {all.length === 0 ? (
        <div className={s.empty}>
          <img className="ds-mascot" src="/img/mascot_book.webp" alt="" width={140} height={140} decoding="async" />
          <p className={s.itemTitle}>Nothing written yet</p>
          <Muted center>Cast your first reading and it will appear here, ready to revisit and annotate.</Muted>
        </div>
      ) : (
        <>
          <div className={j.searchRow}>
            <input
              className={j.search}
              type="search"
              placeholder="Search questions, cards, notes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search the journal"
            />
            <button className={`${j.filterBtn} ${filtered ? j.filterOn : ""}`} onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}>
              Filter
            </button>
          </div>

          {filtersOpen ? (
            <section className={j.filters} aria-label="Filter the record">
              <p className={j.filterLabel}>When</p>
              <div className={j.chips}>
                {(
                  [
                    ["any", "Any time"],
                    ["month", "This month"],
                    ["year", "This year"],
                  ] as const
                ).map(([v, label]) => (
                  <button key={v} className={j.chip} aria-pressed={when === v} onClick={() => setWhen(v)}>
                    {label}
                  </button>
                ))}
              </div>
              <p className={j.filterLabel}>Only show</p>
              <div className={j.chips}>
                <button className={j.chip} aria-pressed={only.has("annotated")} onClick={() => toggleOnly("annotated")} title="Ones you came back and wrote on">
                  Readings I've annotated
                </button>
                <button className={j.chip} aria-pressed={only.has("cameBack")} onClick={() => toggleOnly("cameBack")} title="The ones that led to more questions or another reading">
                  Readings I came back to
                </button>
              </div>
              <p className={j.filterLabel}>Order</p>
              <div className={j.chips}>
                <button className={j.chip} aria-pressed={!oldestFirst} onClick={() => setOldestFirst(false)}>
                  Newest first
                </button>
                <button className={j.chip} aria-pressed={oldestFirst} onClick={() => setOldestFirst(true)}>
                  Oldest first
                </button>
              </div>
              {filtered ? (
                <button className={j.clear} onClick={() => (setWhen("any"), setOnly(new Set()), setOldestFirst(false))}>
                  Clear all
                </button>
              ) : null}
            </section>
          ) : null}

          <Muted>
            {list.length === all.length ? `${all.length} reading${all.length === 1 ? "" : "s"}` : `${list.length} of ${all.length} readings`}
          </Muted>

          {list.length === 0 ? (
            <div className={s.empty}>
              <p className={s.itemTitle}>No readings match</p>
              <Muted center>Try a different word, or clear the filter to see the whole record.</Muted>
            </div>
          ) : (
            <ul ref={listRef} className={`${s.list} ${j.grid}`} aria-label="Readings">
              {list.slice(0, shown).map((r, i) => (
                <li key={r.id} className="ds-reveal" style={{ "--i": i } as React.CSSProperties}>
                  <JournalRow reading={r} session={sessionName(r)} decks={decks} chosenIChing={chosenIChing} width={rowWidth} />
                </li>
              ))}
            </ul>
          )}
          {shown < list.length ? <div ref={sentinel} style={{ height: 1 }} /> : null}
        </>
      )}
    </main>
  );
}
