// DuoSages Web — the deck libraries (DeckPickerScreen.kt): the Tarot deck every reading
// casts from, and how the hexagram appears (drawn lines, or a deck of hexagram cards).
//
// The web streams each plate as it is shown and lets the browser cache it, so there is
// no download step. It sells nothing: a locked deck says how it opens, and a Plus deck
// selection or deck credit (which are already paid for) can be used here.

import { useEffect, useId, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { catalog, loadCatalog, plateUrl, resolveIChingDeck, DEFAULT_ICHING_DECK_ID, ICHING_DRAWN_LINES, type DeckTheme } from "../decks/decks";
import { CARD_STEM_BY_CODE, FULL_TAROT_DECK } from "../data/tarot";
import { DEFAULT_DECK_ID } from "../domain/models";
import { settings } from "../state/app";
import { useObservable } from "../state/observable";
import {
  deckInPlus,
  entitlement,
  entitlementKnown,
  isPlus,
  opensDeck,
  selectPlusDeck,
  spendDeckCredit,
  type Entitlement,
} from "../state/entitlement";
import { Banner, Button, Dialog, DialogActions, Display, Muted } from "../ui/components/ui";
import s from "./you.module.css";
import { deckPages, openStage, originOf } from "../stage/store";
import { hexagramByNumber } from "../data/iching";

export { ICHING_DRAWN_LINES } from "../decks/decks";

const hexCode = (n: number) => `HEX-${String(n).padStart(2, "0")}`;
const hexStem = (code: string) => `Hexagram_${code.slice(4)}`;
const stemOf = (deck: DeckTheme, code: string) => (deck.kind === "iching" ? hexStem(code) : CARD_STEM_BY_CODE.get(code));

const longDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long" });
function selectionLine(e: Entitlement): string | null {
  const next = e.nextDeckSelectionAt ? longDate.format(new Date(e.nextDeckSelectionAt)) : null;
  const waiting = e.deckSelections === 0 ? null : e.deckSelections === 1 ? "You have 1 deck selection to use." : `You have ${e.deckSelections} deck selections to use.`;
  if (waiting && next) return `${waiting} Your next arrives on ${next}.`;
  return waiting ?? (next ? `Your next deck selection arrives on ${next}.` : null);
}

export default function Decks({ kind }: { kind: "tarot" | "iching" }) {
  const navigate = useNavigate();
  const decks = useObservable(catalog);
  const e = useObservable(entitlement);
  const known = useObservable(entitlementKnown);
  const deckId = useObservable(settings.value, (v) => v.deckId);
  const ichingId = useObservable(settings.value, (v) => v.ichingDeckId);
  const [preview, setPreview] = useState<DeckTheme | null>(null);
  const [spend, setSpend] = useState<{ deck: DeckTheme; with: "selection" | "credit" } | null>(null);
  const [plusInfo, setPlusInfo] = useState<DeckTheme | null>(null);
  useEffect(() => void loadCatalog(), []);

  const iching = kind === "iching";
  const list = decks.filter((d) => (iching ? d.kind === "iching" : d.kind !== "iching")).sort((a, b) => {
    const first = iching ? DEFAULT_ICHING_DECK_ID : DEFAULT_DECK_ID;
    return Number(b.id === first) - Number(a.id === first);
  });

  const chosenTarot = (d: DeckTheme) => d.id === deckId || d.aliases.includes(deckId) || (!deckId && d.id === DEFAULT_DECK_ID);
  const use = (d: DeckTheme | null) =>
    void settings.update((v) => (iching ? { ...v, ichingDeckId: d ? d.id : ICHING_DRAWN_LINES } : { ...v, deckId: d!.id }));
  const ichingInUse = iching ? resolveIChingDeck(ichingId, decks, (d) => opensDeck(e, d)) : null;
  const drawnInUse = iching && ichingInUse === null;

  return (
    <main className={`${s.page} ${s.wide} ds-fade`}>
      <header className={`${s.top} ds-glass-top`}>
        <button className={s.back} onClick={() => void navigate({ to: "/you" })} aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 className={s.topTitle}>{iching ? "I Ching Cards" : "Your Deck"}</h1>
        <span />
      </header>

      <Muted>{iching ? "How the hexagram appears in your readings and on the Daily screen." : "Every reading casts from the set you choose here."}</Muted>
      {iching ? (
        <p className={s.note}>Classical is free. Other I Ching decks are bought one at a time; Plus and Plus deck selections don't include them.</p>
      ) : selectionLine(e) ? (
        <p className={s.note}>{selectionLine(e)}</p>
      ) : null}

      <div className={s.deckList}>
        {iching ? (
          <article className={`${s.deck} ${drawnInUse ? s.deckOn : ""} ds-reveal`}>
            <div className={s.drawnFigure} aria-hidden>
              {[0, 1, 0, 1, 1, 0].map((yin, i) => (
                <div key={i} className={s.drawnLine}>
                  <span />
                  {yin ? <span /> : null}
                </div>
              ))}
            </div>
            <div className={s.deckBody}>
              <h2 className={s.deckName}>Drawn lines</h2>
              <p className={s.deckTag}>The six lines alone, moving lines marked on the figure. Always free.</p>
              <div className={s.deckActions}>{drawnInUse ? <InUse /> : <Chip primary onClick={() => use(null)}>Use drawn lines</Chip>}</div>
            </div>
          </article>
        ) : null}

        {list.map((d, i) => {
          const open = opensDeck(e, d);
          const on = open && (iching ? ichingInUse?.id === d.id : chosenTarot(d));
          const codes = d.previewCodes.slice(0, 5);
          return (
            <article key={d.id} className={`${s.deck} ${on ? s.deckOn : ""} ds-reveal`} style={{ "--i": i + 1 } as React.CSSProperties}>
              <button className={s.fan} onClick={() => setPreview(d)} aria-label={`Preview ${d.name}`}>
                {codes.map((code, i) => {
                  const stem = stemOf(d, code);
                  return stem ? (
                    <img
                      key={code}
                      src={plateUrl(d, stem, "thumb")}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      style={{ transform: `translateX(${(i - (codes.length - 1) / 2) * 30}px) rotate(${(i - (codes.length - 1) / 2) * 6}deg)`, zIndex: i }}
                    />
                  ) : null;
                })}
              </button>
              <div className={s.deckBody}>
                <h2 className={s.deckName}>
                  {d.name}
                  {!open && known ? <span className={s.lock}> · Locked</span> : null}
                </h2>
                {d.tagline ? <p className={s.deckTag}>{d.tagline}</p> : null}
                <div className={s.deckActions}>
                  {!known && d.premium ? null : open ? (
                    on ? (
                      <InUse />
                    ) : (
                      <Chip primary onClick={() => use(d)}>
                        Use this deck
                      </Chip>
                    )
                  ) : e.deckSelections > 0 && d.kind !== "iching" ? (
                    <Chip primary onClick={() => setSpend({ deck: d, with: "selection" })}>
                      Use deck selection
                    </Chip>
                  ) : e.deckCredits > 0 ? (
                    <Chip primary onClick={() => setSpend({ deck: d, with: "credit" })}>
                      Use deck credit
                    </Chip>
                  ) : deckInPlus(e, d) && !isPlus(e) ? (
                    <Chip onClick={() => setPlusInfo(d)}>Included with Plus</Chip>
                  ) : (
                    <Chip onClick={() => setPlusInfo(d)}>Get it in the app</Chip>
                  )}
                  <Chip onClick={() => setPreview(d)}>Preview</Chip>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <PreviewDialog deck={preview} onClose={() => setPreview(null)} />
      <SpendDialog spend={spend} entitlement={e} onClose={() => setSpend(null)} onDone={(d) => (setSpend(null), use(d))} />
      <PlusInfo deck={plusInfo} plus={plusInfo ? deckInPlus(e, plusInfo) : false} onClose={() => setPlusInfo(null)} />
    </main>
  );
}

function Chip(props: { children: ReactNode; primary?: boolean; onClick?: () => void }) {
  return (
    <button className={`${s.chip} ${props.primary ? s.chipPrimary : ""}`} onClick={props.onClick}>
      {props.children}
    </button>
  );
}

function InUse() {
  return (
    <span className={s.inUse}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      In use
    </span>
  );
}

/** Every card in the deck, small, to see the art before choosing it. */
function PreviewDialog({ deck, onClose }: { deck: DeckTheme | null; onClose: () => void }) {
  const title = useId();
  const codes = deck?.kind === "iching" ? Array.from({ length: 64 }, (_, i) => hexCode(i + 1)) : FULL_TAROT_DECK.map((c) => c.code);
  const pageList = deck
    ? deckPages(
        deck,
        deck.kind === "iching"
          ? codes.map((code) => {
              const h = hexagramByNumber(Number(code.slice(4)));
              return { code, name: h?.name ?? code, meta: `Hexagram ${Number(code.slice(4))}` };
            })
          : FULL_TAROT_DECK.map((c) => ({ code: c.code, name: c.name, meta: c.meta })),
      )
    : [];
  return (
    <Dialog open={deck !== null} onClose={onClose} labelledBy={title}>
      {deck ? (
        <>
          <Display size={22} as="h2" id={title}>
            {deck.name}
          </Display>
          {deck.tagline ? <Muted>{deck.tagline}</Muted> : null}
          <div className={s.previewGrid}>
            {codes.map((code, i) => {
              const stem = stemOf(deck, code);
              return stem ? (
                <button
                  key={code}
                  className={s.previewCell}
                  aria-label={`Open ${pageList[i]?.name ?? code}`}
                  onClick={(e) => {
                    const origin = originOf(e.currentTarget);
                    onClose();
                    openStage({ pages: pageList, index: i, origin, title: deck.name });
                  }}
                >
                  <img src={plateUrl(deck, stem, "thumb")} alt="" loading="lazy" decoding="async" />
                </button>
              ) : null;
            })}
          </div>
          <DialogActions>
            <Button onClick={onClose}>Close</Button>
          </DialogActions>
        </>
      ) : null}
    </Dialog>
  );
}

function SpendDialog(props: {
  spend: { deck: DeckTheme; with: "selection" | "credit" } | null;
  entitlement: Entitlement;
  onClose: () => void;
  onDone: (d: DeckTheme) => void;
}) {
  const title = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [props.spend]);
  const sp = props.spend;
  const n = props.entitlement.deckSelections;
  return (
    <Dialog open={sp !== null} onClose={props.onClose} labelledBy={title}>
      {sp ? (
        <>
          <Display size={22} as="h2" id={title}>
            {sp.with === "selection" ? "Use a deck selection" : "Use my deck credit"}
          </Display>
          <Muted>
            {sp.deck.name}. Yours for good, on your DuoSages account: every device you sign in on has it.
          </Muted>
          <Muted>
            {sp.with === "credit"
              ? "Nothing is charged: your deck credit pays for it."
              : n > 1
                ? `Nothing is charged: one of your ${n} deck selections pays for it.`
                : "Nothing is charged: your deck selection pays for it."}
          </Muted>
          {error ? <Banner tone="error">{error}</Banner> : null}
          <DialogActions>
            <Button variant="outline" onClick={props.onClose}>
              Cancel
            </Button>
            <Button
              busy={busy}
              onClick={async () => {
                setBusy(true);
                const failed = sp.with === "selection" ? await selectPlusDeck(sp.deck.id, sp.deck.kind) : await spendDeckCredit(sp.deck.id);
                setBusy(false);
                if (failed) setError(failed);
                else props.onDone(sp.deck);
              }}
            >
              {sp.with === "selection" ? "Use a deck selection" : "Use my deck credit"}
            </Button>
          </DialogActions>
        </>
      ) : null}
    </Dialog>
  );
}

function PlusInfo({ deck, plus, onClose }: { deck: DeckTheme | null; plus: boolean; onClose: () => void }) {
  const title = useId();
  return (
    <Dialog open={deck !== null} onClose={onClose} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        {deck?.name}
      </Display>
      <Muted>
        {plus
          ? "This deck is included with DuoSages Plus. Plus is available in the DuoSages app for iPhone and Android, and opens it here as soon as you sign in."
          : "Decks are bought in the DuoSages app for iPhone and Android. Once it's yours, it opens here as soon as you sign in."}
      </Muted>
      <DialogActions>
        <Button onClick={onClose}>OK</Button>
      </DialogActions>
    </Dialog>
  );
}
