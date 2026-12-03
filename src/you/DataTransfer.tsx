// DuoSages Web — Export & Import (DataTransferScreen.kt): one file holds everything, and
// opening one shows what's in it before anything is written.

import { useRef, useState } from "react";
import { authState } from "../cloud/auth";
import { userOf } from "../cloud/types";
import { readings, threads } from "../state/app";
import { exportArchive, importArchive } from "../state/data";
import { useObservable } from "../state/observable";
import { ARCHIVE_PARTS, describeOutcome, parseArchive, partDetail, summarise, type ArchivePart, type ArchiveSummary, type DuoSagesArchive } from "../domain/archive";
import { Button, Muted, Spinner } from "../ui/components/ui";
import { SubPage, when } from "./SubPage";
import s from "./more.module.css";

/** Anything larger than this is not an export of ours; refuse before reading it into memory. */
const MAX_FILE_BYTES = 50 * 1024 * 1024;

type Stage =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "failed"; message: string }
  | { kind: "choosing"; archive: DuoSagesArchive; summary: ArchiveSummary }
  | { kind: "applying" }
  | { kind: "done"; message: string; changed: boolean };

const plural = (n: number) => (n === 1 ? "" : "s");

export default function DataTransferPage() {
  const signedIn = useObservable(authState, (a) => userOf(a) !== null);
  const readingCount = useObservable(readings.entries, (m) => [...m.values()].filter((r) => !r.deleted && r.value).length);
  const threadCount = useObservable(threads.entries, (m) => [...m.values()].filter((r) => !r.deleted && r.value).length);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [parts, setParts] = useState<Set<ArchivePart>>(new Set());
  const picker = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    setExporting(true);
    setExportNote(null);
    try {
      const r = await exportArchive();
      setExportNote(`Saved as ${r.name}.`);
    } catch {
      setExportNote("That didn't work. Try again.");
    } finally {
      setExporting(false);
    }
  };

  const open = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setStage({ kind: "failed", message: "That file isn't a DuoSages export." });
    setStage({ kind: "reading" });
    const parsed = parseArchive(await file.text().catch(() => ""));
    if (!parsed.ok) return setStage({ kind: "failed", message: parsed.message });
    const summary = summarise(parsed.archive);
    if (summary.available.length === 0) return setStage({ kind: "failed", message: "That export is empty. There's nothing in it to bring in." });
    // Everything is ticked to begin with: the usual wish is "restore my things".
    setParts(new Set(summary.available));
    setStage({ kind: "choosing", archive: parsed.archive, summary });
  };

  const apply = async () => {
    if (stage.kind !== "choosing") return;
    const archive = stage.archive;
    setStage({ kind: "applying" });
    try {
      const outcome = await importArchive(archive, parts);
      const changed = outcome.readingsAdded + outcome.readingsUpdated + outcome.threadsAdded + outcome.threadsUpdated > 0 || outcome.observationsImported || outcome.preferencesImported;
      setStage({ kind: "done", message: describeOutcome(outcome, signedIn), changed });
    } catch {
      setStage({ kind: "failed", message: "Something went wrong bringing that in. Nothing older replaced anything newer; try again." });
    }
  };

  const choosePart = (p: ArchivePart, on: boolean) =>
    setParts((cur) => {
      const n = new Set(cur);
      if (on) n.add(p);
      else n.delete(p);
      return n;
    });

  return (
    <SubPage title="Export & Import">
      <Muted>
        One file holds everything: your readings and their notes, your sessions and everything said in them, and what the Sages have
        noticed. Keep it as a backup, or use it to move to a new phone.
      </Muted>

      <p className={s.groupLabel} style={{ marginTop: 22 }}>
        Export
      </p>
      <p className={s.note} style={{ marginTop: 0 }}>
        {readingCount} reading{plural(readingCount)}, {threadCount} session{plural(threadCount)} and everything noticed, written to a file. It's
        plain JSON. Readable, and importable back into DuoSages.
      </p>
      <div style={{ marginTop: 10 }}>
        <Button block onClick={() => void doExport()} busy={exporting}>
          Export everything
        </Button>
      </div>
      {exportNote ? <p className={s.note} role="status">{exportNote}</p> : null}

      <p className={s.groupLabel} style={{ marginTop: 26 }}>
        Import
      </p>
      <input ref={picker} type="file" accept="application/json,.json" hidden onChange={(e) => (void open(e.target.files?.[0]), (e.target.value = ""))} />

      {stage.kind === "idle" || stage.kind === "failed" ? (
        <>
          <p className={s.note} style={{ marginTop: 0 }}>
            Open a DuoSages export. You'll see what's in it and choose what to bring in before anything is written.
          </p>
          {stage.kind === "failed" ? <p className={`${s.note} ${s.danger}`} role="alert">{stage.message}</p> : null}
          <div style={{ marginTop: 10 }}>
            <Button block variant="outline" onClick={() => picker.current?.click()}>
              Choose a file
            </Button>
          </div>
        </>
      ) : stage.kind === "reading" || stage.kind === "applying" ? (
        <div className={s.center} style={{ padding: 24 }}>
          <Spinner />
          <Muted>{stage.kind === "reading" ? "Reading the file…" : "Bringing everything in…"}</Muted>
        </div>
      ) : stage.kind === "choosing" ? (
        <>
          <p className={s.note} style={{ marginTop: 0 }}>
            Exported {when(stage.summary.exportedAt, true)}.
          </p>
          <div className={s.group}>
            {ARCHIVE_PARTS.filter((p) => stage.summary.available.includes(p.part)).map((p) => (
              <label key={p.part} className={s.check}>
                <input type="checkbox" checked={parts.has(p.part)} onChange={(e) => choosePart(p.part, e.target.checked)} />
                <span>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 500 }}>{p.label}</span>
                  <span className={s.note} style={{ display: "block", marginTop: 2 }}>
                    {partDetail(p.part, stage.summary)}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p className={s.note}>
            Nothing here is overwritten by something older. Where a reading or session already exists on this device, the newer version is kept, so
            a note you added yesterday survives importing last week's backup.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
            <Button block onClick={() => void apply()} disabled={parts.size === 0}>
              Import selected
            </Button>
            <Button block variant="outline" onClick={() => setStage({ kind: "idle" })}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className={s.emptyTitle} style={{ marginTop: 4 }}>
            {stage.changed ? "Imported." : "Nothing to bring in."}
          </p>
          <p className={s.note} role="status">
            {stage.message}
          </p>
          <div style={{ marginTop: 10 }}>
            <Button block variant="outline" onClick={() => picker.current?.click()}>
              Import another file
            </Button>
          </div>
        </>
      )}
    </SubPage>
  );
}
