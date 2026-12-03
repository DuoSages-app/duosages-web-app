// DuoSages Web — reporting something the Sages wrote (ReportReplySheet.kt). Opened by a long
// press (or right-click) on a reply, or "Report this reading" at the foot of a reading. One
// sheet for the whole app, mounted beside the consent dialog.

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { reportReply, type ReportReason } from "../cloud/account";
import { observable, useObservable } from "../state/observable";
import { Button, Dialog, DialogActions, Display, Label, Muted } from "../ui/components/ui";
import s from "../you/more.module.css";

export interface ReportTarget {
  replyText: string;
  threadId?: string | null;
  turnId?: string | null;
  readingId?: string | null;
}

const target = observable<ReportTarget | null>(null);
export const openReport = (t: ReportTarget) => target.set(t);

const REASONS: { wire: ReportReason; label: string }[] = [
  { wire: "harmful", label: "Harmful or unsafe" },
  { wire: "inaccurate", label: "Wrong about the cards or the cast" },
  { wire: "inappropriate", label: "Inappropriate or offensive" },
  { wire: "other", label: "Something else" },
];

export function ReportHost() {
  const t = useObservable(target);
  const title = useId();
  return (
    <Dialog open={t !== null} onClose={() => target.set(null)} labelledBy={title}>
      {t ? <ReportForm key={t.turnId ?? t.readingId ?? t.replyText.slice(0, 40)} t={t} titleId={title} onClose={() => target.set(null)} /> : null}
    </Dialog>
  );
}

function ReportForm(props: { t: ReportTarget; titleId: string; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (sent) {
    return (
      <>
        <Label color="var(--gold-ink)">Report sent</Label>
        <Muted>Thank you. Every report is read, and it helps make the Sages better.</Muted>
        <DialogActions>
          <Button variant="outline" onClick={props.onClose}>
            Done
          </Button>
        </DialogActions>
      </>
    );
  }

  const send = async () => {
    if (!reason || sending) return;
    setSending(true);
    setProblem(null);
    const r = await reportReply({ reason, note, ...props.t });
    setSending(false);
    if (!r.ok) return setProblem("That didn't send. Check your connection and try again.");
    setSent(true);
  };

  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <Label>Report this reply</Label>
      <Display size={22} as="h2" id={props.titleId}>
        What's wrong with it?
      </Display>
      <div className={s.reasons} role="radiogroup">
        {REASONS.map((r) => (
          <button key={r.wire} type="button" role="radio" aria-checked={reason === r.wire} aria-pressed={reason === r.wire} className={s.reason} onClick={() => setReason(r.wire)}>
            {r.label}
          </button>
        ))}
      </div>
      <textarea
        className={s.textarea}
        style={{ minHeight: 80 }}
        value={note}
        maxLength={1000}
        placeholder="Anything you'd like to add (optional)"
        aria-label="Anything you'd like to add (optional)"
        onChange={(e) => setNote(e.target.value)}
      />
      {problem ? <p className={`${s.note} ${s.danger}`}>{problem}</p> : null}
      <DialogActions>
        <Button variant="outline" onClick={props.onClose} disabled={sending}>
          Cancel
        </Button>
        <Button type="submit" disabled={!reason} busy={sending}>
          {sending ? "Sending…" : "Send report"}
        </Button>
      </DialogActions>
    </form>
  );
}

const LONG_PRESS_MS = 550;

/**
 * A long press on touch (as on the phones) or a right-click, never a mark on the page.
 * Movement cancels it, so scrolling a long reply never reports it.
 */
export function useLongPress(onLongPress: (() => void) | undefined) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => () => void (timer.current !== null && clearTimeout(timer.current)), []);
  if (!onLongPress) return {};
  const cancel = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = window.setTimeout(() => {
        timer.current = null;
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      const p = start.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      cancel();
      onLongPress();
    },
  };
}
