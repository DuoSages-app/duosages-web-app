// DuoSages Web — You (YouScreen.kt): who you are to the Sages, how readings are made,
// and the app's own settings. Sections fold, and remember which you left open.

import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { authState, signOut } from "../../cloud/auth";
import { userOf } from "../../cloud/types";
import type { Profile } from "../../domain/models";
import { engine, attunement, profile, readings, settings } from "../../state/app";
import { goToAuth } from "../../state/launch";
import { useObservable } from "../../state/observable";
import { entitlement, entitlementKnown, isPlus, dailyFreeAvailable, type Entitlement } from "../../state/entitlement";
import type { SyncStatus } from "../../sync/engine";
import { SPREADS, SPREAD_SETTING_ASK, SPREAD_SETTING_SUGGEST, spreadPreference } from "../../data/spreads";
import { VOICES, DEPTHS, voiceForPreference } from "../../data/voices";
import { catalog, tarotDeckFor } from "../../decks/decks";
import { CATEGORIES } from "../../domain/attunement";
import { Button, Dialog, DialogActions, Display, Field, Muted } from "../../ui/components/ui";
import s from "../../you/you.module.css";

const OPEN_KEY = "duosages.youOpen";
function useOpenSections(): [Set<string>, (k: string) => void] {
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '["readings"]') as string[]);
    } catch {
      return new Set(["readings"]);
    }
  });
  const toggle = (k: string) =>
    setOpen((cur) => {
      const n = new Set(cur);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify([...n]));
      } catch {
        /* still toggles for this visit */
      }
      return n;
    });
  return [open, toggle];
}

function Section(props: { id: string; title: string; summary: string; open: Set<string>; toggle: (k: string) => void; children: ReactNode; i?: number }) {
  const isOpen = props.open.has(props.id);
  const bodyId = useId();
  return (
    <section className={`${s.section} ${isOpen ? s.sectionOpen : ""} ds-reveal`} style={{ "--i": (props.i ?? 0) + 1 } as React.CSSProperties}>
      <button className={s.sectionHead} onClick={() => props.toggle(props.id)} aria-expanded={isOpen} aria-controls={bodyId}>
        <span>
          <span className={s.sectionTitle}>{props.title}</span>
          <span className={s.sectionSummary}>{props.summary}</span>
        </span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {/* Always there, folded to nothing: so it can open and close with its height (Group.kt). */}
      <div id={bodyId} className={s.sectionFold} data-open={isOpen || undefined} inert={!isOpen || undefined}>
        <div className={s.sectionBody}>{props.children}</div>
      </div>
    </section>
  );
}

const Chevron = () => (
  <svg className={s.chev} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    <path d="M9 6l6 6-6 6" />
  </svg>
);

function Row(props: { title: string; sub?: string; onClick?: () => void; to?: "/you/decks" | "/you/iching" | "/you/attunement" | "/you/security" | "/you/data" | "/you/manage" | "/you/notices" | "/you/feedback" | "/you/feedback/sent"; right?: ReactNode }) {
  const inner = (
    <>
      <span className={s.rowText}>
        <span className={s.rowTitle}>{props.title}</span>
        {props.sub ? <span className={s.rowSub}>{props.sub}</span> : null}
      </span>
      {props.right ?? (props.onClick || props.to ? <Chevron /> : null)}
    </>
  );
  if (props.to)
    return (
      <Link to={props.to} className={s.row} preload="intent">
        {inner}
      </Link>
    );
  if (props.onClick)
    return (
      <button className={s.row} onClick={props.onClick}>
        {inner}
      </button>
    );
  return <div className={s.row}>{inner}</div>;
}

function Toggle(props: { title: string; sub: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={s.row}>
      <span className={s.rowText}>
        <span className={s.rowTitle}>{props.title}</span>
        <span className={s.rowSub}>{props.sub}</span>
      </span>
      <button className={s.switch} role="switch" aria-checked={props.value} aria-label={props.title} onClick={() => props.onChange(!props.value)} />
    </div>
  );
}

function syncLine(st: SyncStatus): string {
  switch (st.kind) {
    case "offline":
      return "Not syncing";
    case "idle":
      return "Waiting";
    case "syncing":
      return "Syncing…";
    case "synced":
      return `Synced ${new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(st.at)}`;
    case "failed":
      return st.willRetry ? "Offline · will retry" : st.message;
  }
}

function membershipLine(e: Entitlement): { title: string; sub: string } {
  if (isPlus(e)) {
    const ending = e.cancelAtPeriodEnd && e.plusExpiry ? ` · ending ${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long" }).format(new Date(e.plusExpiry))}` : "";
    return { title: `DuoSages Plus${ending}`, sub: "Journal, five premium decks and a new one each month, deeper memory." };
  }
  const saved = e.bonusReadings + e.purchasedReadings;
  return {
    title: "Free",
    sub: dailyFreeAvailable(e)
      ? `One complimentary reading, every day${saved ? ` · ${saved} more saved` : ""}`
      : `Today's is used. A fresh one arrives tomorrow.${saved ? ` ${saved} saved.` : ""}`,
  };
}

const depthLabel: Record<string, string> = { AUTO: "Auto", QUICK: "Quick", BALANCED: "Balanced", DEEP: "Deep" };
const depthSub: Record<string, string> = {
  AUTO: "The question sets the length",
  QUICK: "Short: the answer and what matters most",
  BALANCED: "Middle length: room for each part",
  DEEP: "Long: every card and line explained",
};

export default function You() {
  const user = useObservable(authState, userOf);
  const p = useObservable(profile.value);
  const prefs = useObservable(settings.value);
  const status = useObservable(engine.status);
  const e = useObservable(entitlement);
  const known = useObservable(entitlementKnown);
  const decks = useObservable(catalog);
  const readingCount = useObservable(readings.entries, (m) => [...m.values()].filter((r) => r.value && !r.deleted && !r.value.isFollowUp).length);
  const noticed = useObservable(attunement.value, (a) => CATEGORIES.reduce((n, c) => n + a[c.key].length, 0));
  const [open, toggle] = useOpenSections();
  const navigate = useNavigate();
  const [name, setName] = useState(p.displayName);
  const [dialog, setDialog] = useState<null | "spread" | "voice" | "birth" | "signout">(null);
  useEffect(() => setName(p.displayName), [p.displayName]);

  const saveName = () => {
    const trimmed = name.trim();
    if (trimmed !== p.displayName) void profile.update((x) => ({ ...x, displayName: trimmed }));
  };
  const setPref = (f: (v: typeof prefs) => typeof prefs) => void settings.update(f);
  const pref = spreadPreference(prefs.defaultSpread);
  const voice = voiceForPreference(p.preferredVoice);
  const depth = DEPTHS.includes(p.readingDepth) ? p.readingDepth : "DEEP";
  const deck = tarotDeckFor(prefs.deckId);
  const ichingDeck = decks.find((d) => d.kind === "iching" && d.id === prefs.ichingDeckId);
  const m = membershipLine(e);

  return (
    <main className={`${s.page} ${s.youPage} ds-fade`} style={{ paddingBottom: "calc(var(--tabbar-h) + 32px)" }}>
      <h1 className={`${s.topTitle} ${s.youTitle}`} style={{ textAlign: "left", fontSize: 28, marginTop: 8 }}>
        You
      </h1>

      <section className={`${s.hero} ds-reveal`}>
        <img className={`${s.heroAvatar} ds-mascot`} src="/img/mascot_avatar.webp" alt="" width={64} height={64} />
        <div className={s.heroText}>
          <input
            className={s.heroName}
            value={name}
            placeholder="Seeker"
            aria-label="Your name"
            maxLength={60}
            onChange={(ev) => setName(ev.target.value)}
            onBlur={saveName}
            onKeyDown={(ev) => ev.key === "Enter" && (ev.currentTarget.blur(), saveName())}
          />
          <p className={s.heroMeta}>
            {user?.email ?? "Not signed in"} · {readingCount} reading{readingCount === 1 ? "" : "s"}
            {known && isPlus(e) ? <span className={s.plusMark}>Plus</span> : null}
          </p>
        </div>
      </section>

      {known && e.billingProblem ? (
        <div className={s.note} role="status" style={{ borderRadius: 16, padding: "12px 14px", background: "color-mix(in srgb, var(--blush) 12%, transparent)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--blush) 35%, transparent)" }}>
          <span style={{ display: "block", color: "var(--blush)", fontSize: 14 }}>Your payment didn't go through</span>
          <span style={{ display: "block", color: "var(--muted)", fontSize: 12, marginTop: 3 }}>
            {e.billingProblemMessage || "Plus is paused until it's resolved. Nothing has been deleted."} Fix it in the app you subscribed with.
          </span>
        </div>
      ) : null}

      <Section i={1} id="account" title="Account" summary={user ? syncLine(status) : "Not signed in · your readings stay on this device"} open={open} toggle={toggle}>
        {user ? (
          <>
            <Row title="Email" sub={user.email ?? ""} />
            <Row title="Your birth date" sub={p.birthDate ?? "Optional. Helps the Sages speak to you at your age."} onClick={() => setDialog("birth")} />
            <Row
              title="Sync"
              sub={syncLine(status)}
              right={
                <button className={s.chip} onClick={() => void engine.syncNow()} disabled={status.kind === "syncing"}>
                  Sync now
                </button>
              }
            />
            <Row title="Account & security" sub="Devices signed in, recent sign-ins, delete your account" to="/you/security" />
            <Row title="Sign out" sub="Your readings stay in your account" onClick={() => setDialog("signout")} />
          </>
        ) : (
          <Row title="Sign in or create an account" sub="A reading needs a free account. It keeps your readings and follows you to every device." onClick={goToAuth} />
        )}
      </Section>

      {user ? (
        <Section i={2} id="membership" title="Membership" summary={known ? m.title : "…"} open={open} toggle={toggle}>
          <Row title={m.title} sub={m.sub} />
          <Row
            title={isPlus(e) ? "Your plan" : "DuoSages Plus"}
            sub={
              isPlus(e)
                ? `Manage it in the app you subscribed with${e.plusPlatform === "ios" ? " (App Store)" : e.plusPlatform === "android" ? " (Google Play)" : ""}.`
                : "Read more. Remember more. Reflect more deeply. Plus is in the DuoSages app for iPhone and Android, and applies here when you sign in."
            }
          />
        </Section>
      ) : null}

      <Section i={3}
        id="readings"
        title="Readings"
        summary={[pref.kind === "Pinned" ? pref.spread.name : pref.kind === "AlwaysAsk" ? "Ask for a spread" : "Suggested spread", voice.name, `${depthLabel[depth]} depth`].join(" · ")}
        open={open}
        toggle={toggle}
      >
        <Row
          title="Default spread"
          sub={pref.kind === "Suggest" ? "Suggested from each question" : pref.kind === "AlwaysAsk" ? "Ask me every time" : `${pref.spread.name}, with the question's suggestion beside it`}
          onClick={() => setDialog("spread")}
        />
        <Row title="Preferred voice" sub={voice.name} onClick={() => setDialog("voice")} />
        <Row title="Reading depth" sub={depthSub[depth]} />
        <div className={s.segmented} style={{ gridTemplateColumns: `repeat(${DEPTHS.length}, 1fr)` }} role="group" aria-label="Reading depth">
          {DEPTHS.map((d) => (
            <button key={d} className={s.segment} aria-pressed={depth === d} onClick={() => void profile.update((x: Profile) => ({ ...x, readingDepth: d }))}>
              {depthLabel[d] ?? d}
            </button>
          ))}
        </div>
        <Row title="Deck" sub={`${deck.name} · which artwork the cards wear`} to="/you/decks" />
        <Row title="I Ching cards" sub={ichingDeck ? `${ichingDeck.name} · the hexagram as a card` : "Drawn lines · or a deck of hexagram cards"} to="/you/iching" />
        <Toggle title="Reversed cards" sub="Allow cards to appear inverted" value={prefs.reversedCards} onChange={(v) => setPref((x) => ({ ...x, reversedCards: v }))} />
        <Toggle title="Cast for me" sub="The coins fall and your cards are drawn without your hand" value={prefs.autoDraw} onChange={(v) => setPref((x) => ({ ...x, autoDraw: v }))} />
      </Section>

      <Section i={4} id="daily" title="Daily" summary={prefs.dailyEnabled ? "Daily ritual on" : "Daily ritual off"} open={open} toggle={toggle}>
        <Toggle title="Daily ritual" sub="A fresh card & line each day" value={prefs.dailyEnabled} onChange={(v) => setPref((x) => ({ ...x, dailyEnabled: v }))} />
        {prefs.dailyEnabled ? (
          <Toggle title="Email delivery" sub="Receive the daily ritual in your inbox" value={prefs.dailyEmail} onChange={(v) => setPref((x) => ({ ...x, dailyEmail: v }))} />
        ) : null}
      </Section>

      <Section i={5}
        id="appearance"
        title="Appearance & sound"
        summary={`${prefs.themeIsDark === null ? "System" : prefs.themeIsDark ? "Dark" : "Light"} · ${prefs.soundEffects ? "sound on" : "sound off"}`}
        open={open}
        toggle={toggle}
      >
        <Row title="Theme" sub="Deep dark vs. warm light" />
        <div className={s.segmented} style={{ gridTemplateColumns: "repeat(3, 1fr)" }} role="group" aria-label="Theme">
          {(
            [
              ["System", null],
              ["Light", false],
              ["Dark", true],
            ] as const
          ).map(([label, value]) => (
            <button key={label} className={s.segment} aria-pressed={prefs.themeIsDark === value} onClick={() => setPref((x) => ({ ...x, themeIsDark: value }))}>
              {label}
            </button>
          ))}
        </div>
        <Toggle
          title="Sound effects"
          sub="Coins and cards while you cast. The speaker on the casting screen changes it for one cast"
          value={prefs.soundEffects}
          onChange={(v) => setPref((x) => ({ ...x, soundEffects: v }))}
        />
        <Toggle title="Vibration" sub="Feel the coins land and the deck turn, where your browser allows it" value={prefs.vibration} onChange={(v) => setPref((x) => ({ ...x, vibration: v }))} />
      </Section>

      <Section i={6} id="privacy" title="Privacy & data" summary={noticed ? `${noticed} thing${noticed === 1 ? "" : "s"} noticed` : "Nothing noticed yet"} open={open} toggle={toggle}>
        <Row title="What the Sages notice" sub="Review and correct anything wrong." to="/you/attunement" />
        <Row title="Export & import" sub="One file with everything, to keep or to move" to="/you/data" />
        <Row title="Manage your data" sub="Delete sessions, readings or what the Sages noticed" to="/you/manage" />
      </Section>

      {user ? (
        <Section i={7} id="help" title="Help & feedback" summary="Notices, support and feedback" open={open} toggle={toggle}>
          <Row title="Notices" sub="Your payments, your plan and replies from us" to="/you/notices" />
          <Row title="Contact support" sub="Write to the people who make DuoSages" onClick={() => void navigate({ to: "/you/support", search: {} })} />
          <Row title="Share your feedback" sub="What you love, and what could be better" to="/you/feedback" />
          <Row title="Feedback you've sent" sub="And anything we've said back" to="/you/feedback/sent" />
        </Section>
      ) : null}

      <SpreadDialog open={dialog === "spread"} current={prefs.defaultSpread} onClose={() => setDialog(null)} onPick={(v) => (setPref((x) => ({ ...x, defaultSpread: v })), setDialog(null))} />
      <VoiceDialog
        open={dialog === "voice"}
        current={voice.id}
        onClose={() => setDialog(null)}
        onPick={(id) => (void profile.update((x) => ({ ...x, preferredVoice: id })), setDialog(null))}
      />
      <BirthDialog
        open={dialog === "birth"}
        current={p.birthDate ?? ""}
        onClose={() => setDialog(null)}
        onSave={(d) => (void profile.update((x) => ({ ...x, birthDate: d || null })), setDialog(null))}
      />
      <SignOutDialog open={dialog === "signout"} onClose={() => setDialog(null)} />
    </main>
  );
}

function SpreadDialog(props: { open: boolean; current: string; onClose: () => void; onPick: (v: string) => void }) {
  const title = useId();
  const pref = spreadPreference(props.current);
  const isOn = (v: string) =>
    v === SPREAD_SETTING_SUGGEST ? pref.kind === "Suggest" : v === SPREAD_SETTING_ASK ? pref.kind === "AlwaysAsk" : pref.kind === "Pinned" && pref.spread.id === v;
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        Default spread
      </Display>
      <div className={s.optionList}>
        <button className={s.option} aria-pressed={isOn(SPREAD_SETTING_SUGGEST)} onClick={() => props.onPick(SPREAD_SETTING_SUGGEST)}>
          <span className={s.rowText}>
            <span className={s.rowTitle}>Suggest from my question</span>
            <span className={s.rowSub}>Recommended. The question picks, and you can always change it.</span>
          </span>
        </button>
        <button className={s.option} aria-pressed={isOn(SPREAD_SETTING_ASK)} onClick={() => props.onPick(SPREAD_SETTING_ASK)}>
          <span className={s.rowText}>
            <span className={s.rowTitle}>Ask me every time</span>
            <span className={s.rowSub}>No suggestion. Choose from the menu before each draw.</span>
          </span>
        </button>
        <p className={s.categoryTitle} style={{ margin: "10px 0 2px" }}>
          Or always start from
        </p>
        {SPREADS.map((x) => (
          <button key={x.id} className={s.option} aria-pressed={isOn(x.id)} onClick={() => props.onPick(x.id)}>
            <span className={s.rowText}>
              <span className={s.rowTitle}>
                {x.name} <span className={s.rowSub} style={{ display: "inline" }}>· {x.slots.length}</span>
              </span>
              <span className={s.rowSub}>{x.blurb}</span>
            </span>
          </button>
        ))}
      </div>
      <DialogActions>
        <Button variant="outline" onClick={props.onClose}>
          Cancel
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function VoiceDialog(props: { open: boolean; current: string; onClose: () => void; onPick: (id: string) => void }) {
  const title = useId();
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        Preferred voice
      </Display>
      <Muted>How the Sages speak to you in conversation. Readings are written in Natural.</Muted>
      <div className={s.optionList}>
        {VOICES.map((v) => (
          <button key={v.id} className={s.option} aria-pressed={props.current === v.id} onClick={() => props.onPick(v.id)}>
            <span className={s.rowText}>
              <span className={s.rowTitle}>{v.name}</span>
              <span className={s.optionMeta}>{v.meta}</span>
            </span>
          </button>
        ))}
      </div>
      <DialogActions>
        <Button variant="outline" onClick={props.onClose}>
          Cancel
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function BirthDialog(props: { open: boolean; current: string; onClose: () => void; onSave: (d: string) => void }) {
  const title = useId();
  const [value, setValue] = useState(props.current);
  useEffect(() => setValue(props.current), [props.current, props.open]);
  const valid = !value || /^\d{4}-\d{2}-\d{2}$/.test(value);
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (valid) props.onSave(value);
        }}
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
      >
        <Display size={22} as="h2" id={title}>
          Your birth date
        </Display>
        <Field label="Birth date" type="date" value={value} onValue={setValue} max={new Date().toISOString().slice(0, 10)} error={valid ? null : "YYYY-MM-DD (optional)"} />
        <Muted>Optional. Only used so the Sages speak to you as you are.</Muted>
        <DialogActions>
          <Button variant="outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid}>
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function SignOutDialog(props: { open: boolean; onClose: () => void }) {
  const title = useId();
  const [unsynced, setUnsynced] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (props.open) void engine.unsyncedCount().then(setUnsynced);
    else setUnsynced(null);
  }, [props.open]);
  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={title}>
      <Display size={22} as="h2" id={title}>
        Sign out?
      </Display>
      <Muted>
        {unsynced
          ? `${unsynced} change${unsynced === 1 ? " hasn't" : "s haven't"} reached your account yet. If someone else signs in on this browser, ${unsynced === 1 ? "it" : "they"} will be lost.`
          : "Your readings are safe in your account and will be back when you sign in again."}
      </Muted>
      <DialogActions>
        <Button variant="outline" onClick={props.onClose}>
          Cancel
        </Button>
        <Button
          busy={busy}
          onClick={async () => {
            setBusy(true);
            await signOut();
            setBusy(false);
            props.onClose();
          }}
        >
          Sign out
        </Button>
      </DialogActions>
    </Dialog>
  );
}
