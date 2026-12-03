// DuoSages Web — notes on a reading (JournalRepository.addNote / editNote / deleteNote).
//
// A note is identified by when it was written. Editing or deleting stamps editedAt, so the
// change wins on every device; a deleted note stays as an empty marker so no sync can
// bring it back (see mergeNotes).

import { attunement, readings } from "./app";
import { distill } from "./reading";
import { closeLoop, pruned } from "../domain/attunement";
import { fmtFullDateApp } from "../domain/dates";
import { synthesisFromJson } from "../domain/synthesis";
import type { Note, SavedReading } from "../domain/models";

function current(id: string): SavedReading | null {
  const r = readings.entries.get().get(id);
  return r?.value && !r.deleted ? r.value : null;
}

export async function addNote(id: string, text: string) {
  const r = current(id);
  const said = text.trim();
  if (!r || !said) return;
  const now = Date.now();
  const note: Note = { at: now, label: fmtFullDateApp(now).toUpperCase(), text: said, editedAt: 0, deleted: false };
  await readings.put(id, { ...r, notes: [...r.notes, note], updatedAt: now });
  // Writing on a reading is the answer to its practice, and something the Sages should know.
  await attunement.update((a) => pruned(closeLoop(a, id, now), now));
  const updated = current(id);
  const syn = updated ? synthesisFromJson(updated.payload.synthesis) : null;
  if (updated && syn) void distill(updated, syn, true);
}

async function changeNote(id: string, at: number, change: (n: Note) => Note) {
  const r = current(id);
  if (!r || !r.notes.some((n) => n.at === at)) return;
  const now = Date.now();
  await readings.put(id, { ...r, notes: r.notes.map((n) => (n.at === at ? { ...change(n), editedAt: now } : n)), updatedAt: now });
}

export const editNote = (id: string, at: number, text: string) => changeNote(id, at, (n) => ({ ...n, text: text.trim() }));
export const deleteNote = (id: string, at: number) => changeNote(id, at, (n) => ({ ...n, text: "", deleted: true }));
