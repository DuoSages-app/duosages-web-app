// DuoSages Web — your data as a whole: export, import, the bulk deletes, and leaving
// (AppStore.buildArchive / importArchive / clear* / deleteAccount).
//
// Every write goes through the ordinary collections, so an import or a "delete all" is
// stamped, queued and synced exactly like an edit made by hand. Nothing here talks to the
// server except deleting the account itself.

import { attunement, engine, profile, readings, settings, threads } from "./app";
import { cleared } from "../domain/attunement";
import {
  archiveFileName,
  buildArchive,
  fromArchiveReading,
  mergedAttunement,
  newerThan,
  type ArchivePart,
  type DuoSagesArchive,
  type ImportOutcome,
} from "../domain/archive";
import { defaultSettings } from "../domain/models";
import { deleteAccount as deleteOnServer } from "../cloud/account";
import { signOut } from "../cloud/auth";
import type { CloudResult } from "../cloud/types";

// ── Export ───────────────────────────────────────────────────────────────────

export async function exportArchive(): Promise<{ name: string; count: number }> {
  await Promise.all([readings.load(), threads.load(), profile.load(), settings.load(), attunement.load()]);
  const archive = buildArchive({
    profile: profile.value.get(),
    settings: settings.value.get(),
    attunement: attunement.value.get(),
    readings: readings.entries.get().values(),
    threads: threads.entries.get().values(),
  });
  const name = archiveFileName(archive.exportedAt);
  const blob = new Blob([JSON.stringify(archive, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { name, count: archive.readings.filter((r) => r.deleted !== true).length };
}

// ── Import ───────────────────────────────────────────────────────────────────

export async function importArchive(archive: DuoSagesArchive, parts: Set<ArchivePart>): Promise<ImportOutcome> {
  const out: ImportOutcome = {
    readingsAdded: 0,
    readingsUpdated: 0,
    threadsAdded: 0,
    threadsUpdated: 0,
    observationsImported: false,
    preferencesImported: false,
  };

  // Threads first, as on the phones: a stop part-way leaves sessions whose readings exist.
  if (parts.has("Threads") && archive.threads.length) {
    await threads.load();
    const here = threads.entries.get();
    const m = newerThan(archive.threads, (id) => here.get(id)?.version);
    await threads.putAll(m.write.map((t) => ({ key: t.id, value: t.deleted ? null : t })));
    out.threadsAdded = m.added;
    out.threadsUpdated = m.updated;
  }

  if (parts.has("Readings") && archive.readings.length) {
    await readings.load();
    const here = readings.entries.get();
    const m = newerThan(archive.readings.map(fromArchiveReading), (id) => here.get(id)?.version);
    // As merged, tombstones included: an older backup must not bring back a deleted reading.
    await readings.putAll(m.write.map((r) => ({ key: r.id, value: r.deleted ? null : r })));
    out.readingsAdded = m.added;
    out.readingsUpdated = m.updated;
  }

  if (parts.has("Observations") && archive.attunement) {
    await attunement.load();
    const merged = mergedAttunement(attunement.value.get(), archive.attunement);
    if (merged) {
      await attunement.update(() => merged);
      out.observationsImported = true;
    }
  }

  if (parts.has("Preferences")) {
    await Promise.all([profile.load(), settings.load()]);
    const p = archive.profile;
    if (p && (p.updatedAt ?? 0) > profile.value.get().updatedAt) {
      // The email is the signed-in account's, never the backup's.
      await profile.update((cur) => ({ ...cur, ...p, email: cur.email }));
      out.preferencesImported = true;
    }
    const st = archive.settings;
    if (st && (st.updatedAt ?? 0) > settings.value.get().updatedAt) {
      await settings.update(() => ({ ...defaultSettings(), ...st }));
      out.preferencesImported = true;
    }
  }
  return out;
}

// ── Deleting content (ManageDataScreen) ─────────────────────────────────────

async function tombstoneAll(c: typeof readings | typeof threads) {
  await c.load();
  const live = [...c.entries.get().values()].filter((r) => !r.deleted && r.value);
  await c.putAll(live.map((r) => ({ key: r.key, value: null })));
}

export const deleteAllReadings = () => tombstoneAll(readings);
export const deleteAllSessions = () => tombstoneAll(threads);
export const forgetNoticed = () => attunement.update(cleared);

/** Threads first, so a stop part-way never leaves readings orphaned from their sessions. */
export async function deleteEverything() {
  await tombstoneAll(threads);
  await tombstoneAll(readings);
  await attunement.update(cleared);
}

// ── Leaving ──────────────────────────────────────────────────────────────────

/** Deletes the account on the server, then everything of it in this browser. */
export async function deleteAccount(): Promise<CloudResult<void>> {
  const res = await deleteOnServer();
  if (!res.ok) return res;
  await engine.forgetDevice();
  try {
    localStorage.removeItem("duosages.aiConsent");
  } catch {
    /* nothing to forget */
  }
  await signOut();
  return res;
}
