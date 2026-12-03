// DuoSages Web — Manage your data (ManageDataScreen.kt): delete sessions, readings, what the
// Sages noticed, or all of it, each with its scope said before the tap.

import { useId, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { authState } from "../cloud/auth";
import { userOf } from "../cloud/types";
import { attunement, readings, threads } from "../state/app";
import { deleteAllReadings, deleteAllSessions, deleteEverything, forgetNoticed } from "../state/data";
import { useObservable } from "../state/observable";
import { CATEGORIES } from "../domain/attunement";
import { Button, Dialog, DialogActions, Display, Muted } from "../ui/components/ui";
import { SubPage } from "./SubPage";
import y from "./you.module.css";
import s from "./more.module.css";

type Pending = "threads" | "readings" | "noticed" | "all";
const plural = (n: number) => (n === 1 ? "" : "s");

export default function ManageDataPage() {
  const navigate = useNavigate();
  const signedIn = useObservable(authState, (a) => userOf(a) !== null);
  const live = useObservable(readings.entries, (m) => [...m.values()].flatMap((r) => (!r.deleted && r.value ? [r.value] : [])));
  const threadCount = useObservable(threads.entries, (m) => [...m.values()].filter((r) => !r.deleted && r.value).length);
  const a = useObservable(attunement.value);
  const observationCount = CATEGORIES.reduce((n, c) => n + a[c.key].length, 0);
  const readingCount = live.length;
  const noteCount = live.reduce((n, r) => n + r.notes.filter((x) => !x.deleted).length, 0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const title = useId();

  const noteSuffix = noteCount === 0 ? "." : `, ${noteCount} note${plural(noteCount)}.`;

  const confirm: Record<Pending, { title: string; body: string; action: string; done: string }> = {
    threads: {
      title: "Delete all sessions?",
      body: `${threadCount} session${plural(threadCount)} will go. Your ${readingCount} reading${plural(readingCount)} stay in the journal.`,
      action: "Delete sessions",
      done: "Your sessions are deleted.",
    },
    readings: {
      title: "Delete all readings?",
      body: `${readingCount} reading${plural(readingCount)} and ${noteCount} note${plural(noteCount)} will go, permanently.`,
      action: "Delete readings",
      done: "Your readings are deleted.",
    },
    noticed: {
      title: "Forget everything noticed?",
      body: "Readings and sessions stay. The Sages start noticing again from your next reading.",
      action: "Forget",
      done: "The Sages have forgotten what they noticed.",
    },
    all: {
      title: "Delete everything?",
      body: "Readings, sessions and everything the Sages have noticed. Your account, your settings and your downloaded decks stay. This is the content, not the login.",
      action: "Delete everything",
      done: "Everything is deleted.",
    },
  };

  const run = async () => {
    if (!pending) return;
    setBusy(true);
    const op = { threads: deleteAllSessions, readings: deleteAllReadings, noticed: forgetNoticed, all: deleteEverything }[pending];
    await op();
    setBusy(false);
    setDone(confirm[pending].done);
    setPending(null);
  };

  const anything = readingCount > 0 || threadCount > 0 || observationCount > 0 || a.openLoops.length > 0;
  const c = pending ? confirm[pending] : null;

  return (
    <SubPage title="Manage your data">
      <Muted>{signedIn ? "Deleting removes it from every device on your account, not just this one." : "Everything here is on this device only."}</Muted>
      {done ? (
        <p className={s.note} role="status">
          {done}
        </p>
      ) : null}

      <div className={s.group} style={{ marginTop: 12 }}>
        <DataRow
          title="Sessions"
          detail={threadCount === 0 ? "None yet." : `${threadCount} session${plural(threadCount)} you've followed.`}
          survives="Your readings stay. Only the sessions around them go."
          enabled={threadCount > 0}
          onDelete={() => (setDone(null), setPending("threads"))}
        />
        <DataRow
          title="Readings"
          detail={readingCount === 0 ? "None yet." : `${readingCount} reading${plural(readingCount)}${noteSuffix}`}
          survives="Your sessions stay, but the casts inside them will be missing."
          enabled={readingCount > 0}
          onDelete={() => (setDone(null), setPending("readings"))}
        />
        <DataRow
          title="What the Sages notice"
          detail={observationCount === 0 ? "Nothing noticed yet." : `${observationCount} observation${plural(observationCount)}.`}
          survives="Readings and sessions stay. The Sages start noticing again from your next reading."
          enabled={observationCount > 0 || a.openLoops.length > 0}
          onDelete={() => (setDone(null), setPending("noticed"))}
        />
      </div>

      <p className={`${s.groupLabel} ${s.danger}`} style={{ marginTop: 24 }}>
        All of it
      </p>
      <p className={s.note} style={{ marginTop: 0 }}>
        Readings, sessions and everything the Sages have noticed. Your account, your settings and your downloaded decks stay. This is the content,
        not the login.
      </p>
      <div style={{ marginTop: 10 }}>
        <Button block variant="outline" className={s.danger} disabled={!anything} onClick={() => (setDone(null), setPending("all"))}>
          Delete everything
        </Button>
      </div>
      {signedIn ? (
        <p className={s.note} style={{ marginTop: 16 }}>
          To delete your account itself, open{" "}
          <button className={s.topAction} style={{ padding: 0, color: "var(--gold-ink)", fontSize: 12.5 }} onClick={() => void navigate({ to: "/you/security" })}>
            Account & security
          </button>{" "}
          from Account on the You tab.
        </p>
      ) : null}

      <Dialog open={c !== null} onClose={() => !busy && setPending(null)} labelledBy={title}>
        <Display size={22} as="h2" id={title}>
          {c?.title ?? ""}
        </Display>
        <Muted>{c?.body ?? ""}</Muted>
        <DialogActions>
          <Button variant="outline" onClick={() => setPending(null)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void run()} busy={busy}>
            {c?.action ?? ""}
          </Button>
        </DialogActions>
      </Dialog>
    </SubPage>
  );
}

function DataRow(props: { title: string; detail: string; survives: string; enabled: boolean; onDelete: () => void }) {
  return (
    <div className={y.row} style={{ alignItems: "flex-start" }}>
      <span className={y.rowText}>
        <span className={y.rowTitle}>{props.title}</span>
        <span className={y.rowSub}>{props.detail}</span>
        <span className={y.rowSub} style={{ fontStyle: "italic" }}>
          {props.survives}
        </span>
      </span>
      <button className={`${s.rowAction} ${s.danger}`} onClick={props.onDelete} disabled={!props.enabled} style={props.enabled ? undefined : { opacity: 0.4 }}>
        Delete
      </button>
    </div>
  );
}
