// DuoSages Web — feedback (FeedbackScreen.kt, SentScreens.kt, MyFeedbackScreens.kt): an
// overall rating and a few words, the parts you've tried, and what we say back.

import { useEffect, useState } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { authState } from "../cloud/auth";
import { userOf } from "../cloud/types";
import {
  FEEDBACK_AREAS,
  STAR_WORDS,
  feedbackReplies,
  markFeedbackSeen,
  myFeedback,
  replyToFeedback,
  submitFeedback,
  type Feedback,
  type FeedbackReply,
} from "../cloud/support";
import { useObservable } from "../state/observable";
import { Button, Display, Muted, Spinner } from "../ui/components/ui";
import { SubPage, when } from "./SubPage";
import y from "./you.module.css";
import s from "./more.module.css";

const sentRoute = getRouteApi("/you/feedback/sent");

const STAR = "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z";

function Stars(props: { value: number | undefined; onChange: (v: number | undefined) => void; label: string; clearable: boolean; large?: boolean }) {
  return (
    <div className={s.stars} role="radiogroup" aria-label={props.label} style={props.large ? { justifyContent: "center" } : undefined}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={s.star}
          role="radio"
          aria-checked={props.value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}: ${STAR_WORDS[n]}`}
          data-on={(props.value ?? 0) >= n}
          onClick={() => props.onChange(props.clearable && props.value === n ? undefined : n)}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden style={props.large ? { width: 34, height: 34 } : undefined}>
            <path d={STAR} />
          </svg>
        </button>
      ))}
    </div>
  );
}

const thanksFor = (rating: number) => (rating <= 2 ? "Thank you for telling us" : rating === 3 ? "Thank you, noted" : "Thank you, truly");

export default function FeedbackPage() {
  const navigate = useNavigate();
  const user = useObservable(authState, userOf);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);

  if (!user) {
    return (
      <SubPage title="Your feedback">
        <Muted>Sign in to send feedback.</Muted>
      </SubPage>
    );
  }

  if (sent !== null) {
    return (
      <SubPage title="Your feedback" back={() => void navigate({ to: "/you" })}>
        <div className={s.center} style={{ paddingTop: 60 }}>
          <img className="ds-mascot" src="/img/mascot_avatar.webp" alt="" width={120} height={120} />
          <Display size={27} bold as="h2">
            {thanksFor(sent)}
          </Display>
          <Muted center>This goes straight to the people who make DuoSages, and it is how we decide what to build next.</Muted>
          <Muted center>If there is something to say back, you'll find it under "Feedback you've sent".</Muted>
          <div style={{ marginTop: 18 }}>
            <Button variant="gold" onClick={() => void navigate({ to: "/you" })}>
              Done
            </Button>
          </div>
        </div>
      </SubPage>
    );
  }

  const overall = ratings.app;
  const canSend = overall !== undefined && body.trim().length >= 3 && !busy;
  const set = (key: string, v: number | undefined) =>
    setRatings((cur) => {
      const n = { ...cur };
      if (v === undefined) delete n[key];
      else n[key] = v;
      return n;
    });

  const send = async () => {
    if (!canSend || overall === undefined) return;
    setBusy(true);
    setProblem(null);
    const r = await submitFeedback(ratings, body, "");
    setBusy(false);
    if (!r.ok) return setProblem("That didn't send. Check your connection and try again.");
    setSent(overall);
  };

  return (
    <SubPage title="Your feedback">
      <form
        style={{ display: "flex", flexDirection: "column", gap: 10 }}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <section className={s.group} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 className={y.deckName} style={{ fontSize: 19 }}>
            Your feedback on DuoSages
          </h2>
          <p className={y.rowSub} style={{ marginTop: 0 }}>
            What you loved, what you'd like improved, or something completely new. We welcome all of it, and we read every one.
          </p>
          <div style={{ marginTop: 12 }}>
            <Stars large value={overall} onChange={(v) => v !== undefined && set("app", v)} label="Overall rating" clearable={false} />
          </div>
          <p className={s.ratingLine} style={{ textAlign: "center", color: overall ? "var(--ink)" : undefined }}>
            {overall ? STAR_WORDS[overall] : "Tap a star"}
          </p>
          <label className={s.groupLabel} htmlFor="fb-body" style={{ marginTop: 10 }}>
            Your feedback
          </label>
          <textarea
            id="fb-body"
            className={s.textarea}
            value={body}
            maxLength={8000}
            placeholder="Write as much or as little as you like. The box grows with you."
            onChange={(e) => setBody(e.target.value)}
          />
        </section>

        <p className={s.groupLabel}>Rate what you've used</p>
        <p className={s.note} style={{ marginTop: 0 }}>
          Only the parts you've tried. Skip the rest: no pressure, and a blank tells us more than a guess.
        </p>
        <div className={s.group}>
          {FEEDBACK_AREAS.filter((a) => a.key !== "app").map((a) => (
            <div key={a.key} className={s.area}>
              <div className={s.areaHead}>
                <span className={s.areaName}>{a.label}</span>
                <span className={s.areaHint}>{a.hint}</span>
              </div>
              <div className={s.stars}>
                <Stars value={ratings[a.key]} onChange={(v) => set(a.key, v)} label={a.label} clearable />
                <span className={s.starWord}>{ratings[a.key] ? STAR_WORDS[ratings[a.key] ?? 0] : ""}</span>
              </div>
            </div>
          ))}
        </div>

        <section className={s.group} style={{ padding: 16, marginTop: 8 }}>
          <span className={y.rowTitle} style={{ fontFamily: "var(--font-serif)" }}>
            Need a hand with something?
          </span>
          <p className={y.rowSub}>
            This goes to the people who make DuoSages, but it isn't a support ticket and nobody is waiting on it. If something needs sorting,
            support will reach you fastest.
          </p>
          <button type="button" className={s.topAction} style={{ color: "var(--gold-ink)", letterSpacing: "0.12em" }} onClick={() => void navigate({ to: "/you/support", search: { new: "" } })}>
            CONTACT SUPPORT
          </button>
        </section>

        <p className={s.note}>We'll include your app version, platform and current plan so we don't have to ask. Nothing from your readings or your Journal is attached.</p>

        <Button type="submit" block disabled={!canSend} busy={busy}>
          Send
        </Button>
        {problem || !canSend ? (
          <p className={`${s.note} ${problem ? s.danger : ""}`} style={{ textAlign: "center" }}>
            {problem ?? (overall === undefined ? "A star and a few words, and you're done." : "Just a few words to go with it.")}
          </p>
        ) : null}
      </form>
    </SubPage>
  );
}

// ── Feedback you've sent ────────────────────────────────────────────────────

export function MyFeedbackPage() {
  const { f } = sentRoute.useSearch();
  const navigate = useNavigate();
  const [list, setList] = useState<Feedback[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void myFeedback().then((r) => {
      if (!live) return;
      if (r.ok) setList(r.value);
      else setFailed(true);
    });
    return () => void (live = false);
  }, []);

  const open = f ? list?.find((x) => x.id === f) : undefined;
  if (f && open) return <FeedbackThread entry={open} onBack={() => void navigate({ to: "/you/feedback/sent", search: {} })} />;

  return (
    <SubPage title="Your feedback" back={() => void navigate({ to: "/you" })}>
      {list === null && !failed ? (
        <div className={s.center}>
          <Spinner />
        </div>
      ) : failed ? (
        <Muted>Couldn't load your feedback. Check your connection and try again.</Muted>
      ) : list && list.length === 0 ? (
        <div className={s.center}>
          <img className="ds-mascot" src="/img/mascot_avatar.webp" alt="" width={120} height={120} />
          <p className={s.emptyTitle}>Nothing here yet</p>
          <Muted center>Tell us how the app is working for you and it will appear here, with anything we say back.</Muted>
          <Button variant="gold" onClick={() => void navigate({ to: "/you/feedback" })}>
            Share your feedback
          </Button>
        </div>
      ) : (
        <div className={s.group}>
          {(list ?? []).map((x) => (
            <button key={x.id} className={y.row} style={{ alignItems: "flex-start" }} onClick={() => void navigate({ to: "/you/feedback/sent", search: { f: x.id } })}>
              <span className={s.dotSlot}>{x.hasUnread ? <span className={s.dot} aria-label="New reply" /> : null}</span>
              <span className={y.rowText}>
                <span className={s.ratingLine}>
                  {x.ratings.app ? `${"★".repeat(x.ratings.app)} ${STAR_WORDS[x.ratings.app]}` : "Feedback"} · {when(x.createdAt)}
                </span>
                <span className={`${y.rowTitle} ${s.preview}`}>{x.body || x.suggestions || "Ratings only"}</span>
                {x.status === "answered" ? <span className={`${s.status} ${s.statusReplied}`}>Our team has replied to this feedback</span> : null}
              </span>
            </button>
          ))}
        </div>
      )}
    </SubPage>
  );
}

function FeedbackThread(props: { entry: Feedback; onBack: () => void }) {
  const e = props.entry;
  const [replies, setReplies] = useState<FeedbackReply[] | null>(null);
  const [replyingTo, setReplyingTo] = useState<FeedbackReply | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void feedbackReplies(e.id).then((r) => live && setReplies(r.ok ? r.value : []));
    if (e.hasUnread) void markFeedbackSeen(e.id);
    return () => void (live = false);
  }, [e.id, e.hasUnread]);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setProblem(null);
    const r = await replyToFeedback(e.id, replyingTo?.id ?? null, text);
    setSending(false);
    if (!r.ok) return setProblem("That didn't send. Try again.");
    setDraft("");
    setReplyingTo(null);
    setReplies((cur) => [...(cur ?? []), r.value]);
  };

  const rated = FEEDBACK_AREAS.filter((a) => e.ratings[a.key]);

  return (
    <SubPage title="Your feedback" back={props.onBack}>
      <section className={s.group} style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        <span className={s.when} style={{ marginTop: 0 }}>
          {when(e.createdAt)}
        </span>
        {rated.map((a) => (
          <span key={a.key} className={s.ratingLine}>
            {a.label}: <span style={{ color: "var(--gold)" }}>{"★".repeat(e.ratings[a.key] ?? 0)}</span> {STAR_WORDS[e.ratings[a.key] ?? 0]}
          </span>
        ))}
        {e.body ? <p className={y.obsText} style={{ whiteSpace: "pre-wrap" }}>{e.body}</p> : null}
        {e.suggestions ? (
          <>
            <span className={s.tag}>What you'd love to see</span>
            <p className={y.note} style={{ whiteSpace: "pre-wrap" }}>
              {e.suggestions}
            </p>
          </>
        ) : null}
      </section>

      {replies === null ? (
        <div className={s.center}>
          <Spinner />
        </div>
      ) : replies.length === 0 ? (
        <Muted>Thank you for this. We read every one. If there is something to say back, it will appear here.</Muted>
      ) : (
        <div className={s.thread}>
          {replies.map((r) => (
            <div key={r.id} className={`${s.msg} ${r.author === "support" ? s.msgTheirs : s.msgMine}`}>
              {r.author === "support" ? <span className={s.msgFrom}>DUOSAGES</span> : null}
              {r.body}
              <span className={s.msgWhen}>
                {when(r.createdAt, true)}
                {r.author === "support" ? (
                  <>
                    {" · "}
                    <button className={s.topAction} style={{ padding: 0, fontSize: 10, letterSpacing: "0.12em", color: "var(--gold-ink)" }} onClick={() => setReplyingTo(r)}>
                      REPLY
                    </button>
                  </>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      )}

      {problem ? <p className={`${s.note} ${s.danger}`}>{problem}</p> : null}
      {replyingTo ? (
        <p className={s.note} style={{ display: "flex", justifyContent: "space-between" }}>
          <span className={s.tag}>{replyingTo.author === "support" ? "Replying to DuoSages" : "Replying to you"}</span>
          <button className={s.topAction} style={{ padding: 0 }} onClick={() => setReplyingTo(null)}>
            CANCEL
          </button>
        </p>
      ) : null}
      <form
        className={s.composer}
        onSubmit={(ev) => {
          ev.preventDefault();
          void send();
        }}
      >
        <textarea
          className={s.textarea}
          rows={1}
          value={draft}
          maxLength={8000}
          placeholder={replyingTo ? "Write a reply" : "Add to your feedback"}
          aria-label={replyingTo ? "Write a reply" : "Add to your feedback"}
          onChange={(ev) => setDraft(ev.target.value)}
        />
        <button className={s.send} type="submit" disabled={!draft.trim() || sending}>
          SEND
        </button>
      </form>
    </SubPage>
  );
}
