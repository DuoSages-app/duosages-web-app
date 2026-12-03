// DuoSages Web — Support (SupportScreen.kt + SupportTicketScreen.kt): your conversations
// with the people who make DuoSages, starting one, and a conversation itself.

import { useEffect, useRef, useState } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { authState } from "../cloud/auth";
import { userOf } from "../cloud/types";
import {
  SUPPORT_CATEGORIES,
  SUPPORT_STATUS,
  markTicketSeen,
  messages as loadMessages,
  openTicket,
  replyToTicket,
  tickets as loadTickets,
  watchSupport,
  type SupportMessage,
  type SupportTicket,
} from "../cloud/support";
import { useObservable } from "../state/observable";
import { Button, Muted, Spinner } from "../ui/components/ui";
import { SubPage, when } from "./SubPage";
import y from "./you.module.css";
import s from "./more.module.css";

const listRoute = getRouteApi("/you/support");
const ticketRoute = getRouteApi("/you/support/$id");

const SUBJECT_MAX = 140;
const BODY_MAX = 8000;

export default function SupportPage() {
  const search = listRoute.useSearch();
  const navigate = useNavigate();
  const user = useObservable(authState, userOf);
  if (!user) {
    return (
      <SubPage title="Support">
        <Muted>Sign in to write to us. Or email support@duosages.com.</Muted>
      </SubPage>
    );
  }
  return search.new !== undefined ? (
    <NewTicket
      initialCategory={search.new}
      onBack={() => void navigate({ to: "/you/support", search: {}, replace: true })}
      onSent={(id) => void navigate({ to: "/you/support/$id", params: { id }, replace: true })}
    />
  ) : (
    <TicketList />
  );
}

function TicketList() {
  const navigate = useNavigate();
  const [list, setList] = useState<SupportTicket[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void loadTickets().then((r) => {
      if (!live) return;
      if (r.ok) setList(r.value);
      else setFailed(true);
    });
    return () => void (live = false);
  }, []);

  return (
    <SubPage title="Support" back={() => void navigate({ to: "/you" })}>
      <section className={s.hello}>
        <h2>We're here</h2>
        <p>Payments, your account, a reading that went wrong. Whatever it is, write to us and we'll sort it out.</p>
        <div style={{ marginTop: 8 }}>
          <Button variant="gold" onClick={() => void navigate({ to: "/you/support", search: { new: "" } })}>
            Start a conversation
          </Button>
        </div>
      </section>

      {list === null && !failed ? (
        <div className={s.center}>
          <Spinner />
        </div>
      ) : failed ? (
        <Muted>Couldn't load your conversations. Check your connection and try again.</Muted>
      ) : list && list.length > 0 ? (
        <>
          <p className={s.groupLabel}>Your conversations</p>
          <div className={s.group}>
            {list.map((t) => (
              <button key={t.id} className={y.row} onClick={() => void navigate({ to: "/you/support/$id", params: { id: t.id } })}>
                <span className={s.dotSlot}>{t.hasUnread ? <span className={s.dot} aria-label="Unread" /> : null}</span>
                <span className={y.rowText}>
                  <span className={y.rowTitle}>{t.subject || "Your message"}</span>
                  {t.lastBody ? (
                    <span className={`${y.rowSub} ${s.preview}`}>
                      {t.lastAuthor === "support" ? "DuoSages: " : "You: "}
                      {t.lastBody}
                    </span>
                  ) : null}
                  <span className={`${s.status} ${t.status === "awaiting_reply" ? s.statusReplied : ""}`}>
                    {SUPPORT_STATUS[t.status] ?? t.status} · {when(t.lastMessageAt)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </SubPage>
  );
}

function NewTicket(props: { initialCategory: string; onBack: () => void; onSent: (id: string) => void }) {
  const [category, setCategory] = useState<string>(SUPPORT_CATEGORIES.some((c) => c.wire === props.initialCategory) ? props.initialCategory : "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = category !== "" && subject.trim() !== "" && body.trim() !== "";

  const send = async () => {
    setBusy(true);
    setProblem(null);
    const r = await openTicket(subject, category, body);
    setBusy(false);
    if (!r.ok) return setProblem("We couldn't send that just now. Check your connection and try again.");
    props.onSent(r.value.id);
  };

  return (
    <SubPage title="Support" back={props.onBack}>
      <h2 className={y.topTitle} style={{ textAlign: "left", fontSize: 24 }}>
        How can we help?
      </h2>
      <form
        style={{ display: "flex", flexDirection: "column", gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void send();
        }}
      >
        <p className={s.groupLabel} id="support-cat">
          What's it about
        </p>
        <div className={s.cats} role="group" aria-labelledby="support-cat">
          {SUPPORT_CATEGORIES.map((c) => (
            <button key={c.wire} type="button" className={s.cat} aria-pressed={category === c.wire} onClick={() => setCategory(c.wire)}>
              {c.label}
            </button>
          ))}
        </div>
        <label className={s.groupLabel} htmlFor="support-subject">
          Subject
        </label>
        <input id="support-subject" className={s.input} value={subject} maxLength={SUBJECT_MAX} onChange={(e) => setSubject(e.target.value)} />
        <label className={s.groupLabel} htmlFor="support-details">
          Details
        </label>
        <textarea
          id="support-details"
          className={s.textarea}
          value={body}
          maxLength={BODY_MAX}
          placeholder="Tell us what happened. We usually reply within a working day, and you'll get a notification here when we do."
          onChange={(e) => setBody(e.target.value)}
        />
        <p className={s.note}>
          We'll include your app version, platform and current plan so we don't have to ask. Nothing from your readings or your Journal is
          attached.
        </p>
        {problem ? <p className={`${s.note} ${s.danger}`}>{problem}</p> : null}
        <div style={{ marginTop: 10 }}>
          <Button type="submit" block disabled={!ready} busy={busy}>
            Send
          </Button>
        </div>
      </form>
    </SubPage>
  );
}

export function SupportTicketPage() {
  const { id } = ticketRoute.useParams();
  const navigate = useNavigate();
  const user = useObservable(authState, userOf);
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [msgs, setMsgs] = useState<SupportMessage[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    const refresh = async () => {
      const [t, m] = await Promise.all([loadTickets(), loadMessages(id)]);
      if (!live) return;
      const found = t.ok ? (t.value.find((x) => x.id === id) ?? null) : null;
      setTicket(found);
      // Only when there is something new: opening a read conversation writes nothing.
      if (found?.hasUnread) void markTicketSeen(id);
      if (m.ok) setMsgs(m.value);
      else setProblem("Couldn't load this conversation.");
    };
    void refresh();
    const stop = user ? watchSupport(user.id, () => void refresh()) : () => {};
    return () => {
      live = false;
      stop();
    };
  }, [id, user]);

  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [msgs?.length]);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setProblem(null);
    const r = await replyToTicket(id, text);
    setSending(false);
    if (!r.ok) return setProblem("That didn't send. Try again.");
    setDraft("");
    setMsgs((cur) => [...(cur ?? []), r.value]);
  };

  const closed = ticket?.status === "closed";

  return (
    <SubPage title="Support" back={() => void navigate({ to: "/you/support", search: {} })}>
      {ticket ? (
        <div>
          <h2 className={y.topTitle} style={{ textAlign: "left", fontSize: 21 }}>
            {ticket.subject || "Your message"}
          </h2>
          <span className={`${s.status} ${ticket.status === "awaiting_reply" ? s.statusReplied : ""}`}>
            {SUPPORT_STATUS[ticket.status] ?? ticket.status} · opened {when(ticket.createdAt)}
          </span>
        </div>
      ) : null}

      {msgs === null && !problem ? (
        <div className={s.center}>
          <Spinner />
        </div>
      ) : (
        <div className={s.thread} aria-live="polite">
          {(msgs ?? []).map((m) => (
            <div key={m.id} className={`${s.msg} ${m.author === "support" ? s.msgTheirs : s.msgMine}`}>
              {m.author === "support" ? <span className={s.msgFrom}>DUOSAGES</span> : null}
              {m.body}
              <span className={s.msgWhen}>{when(m.createdAt, true)}</span>
            </div>
          ))}
          <div ref={end} />
        </div>
      )}

      {problem ? <p className={`${s.note} ${s.danger}`}>{problem}</p> : null}

      {closed ? (
        <Muted>This conversation is closed. Start a new one any time.</Muted>
      ) : (
        <form
          className={s.composer}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <textarea
            className={s.textarea}
            value={draft}
            maxLength={BODY_MAX}
            placeholder="Write a reply"
            aria-label="Write a reply"
            rows={1}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.preventDefault(), void send());
            }}
          />
          <button className={s.send} type="submit" disabled={!draft.trim() || sending}>
            SEND
          </button>
        </form>
      )}
    </SubPage>
  );
}
