// DuoSages Web — the six synced tables (the twin of SupabaseRemoteMirrors.kt).

import { supabase } from "./client";
import { cloudCall, unwrap } from "./errors";
import type { RemoteMirror, RemotePage, Versioned } from "./types";
import type { Attunement, DailyRecord, Profile, SavedReading, Settings, Thread } from "../domain/models";
import * as rows from "./rows";

type Row = Record<string, unknown>;

export const PUSH_BATCH = 200;

/**
 * Drops the trailing rows that share the last row's timestamp, on a full page.
 *
 * A page cut by the limit may have stopped in the middle of a group of rows written in
 * one transaction (same updated_at). The next pull asks for `> cursor`, which would skip
 * the rest of that group. Leaving the whole group for the next page costs a re-read.
 */
export function trimTrailingTimestampGroup<R>(list: R[], isFullPage: boolean, stamp: (r: R) => string): R[] {
  if (!isFullPage || list.length === 0) return list;
  const newest = stamp(list[list.length - 1]!);
  let end = list.length;
  while (end > 0 && stamp(list[end - 1]!) === newest) end--;
  return end === 0 ? list : list.slice(0, end);
}

async function selectSince(table: string, userId: string, since: number | null, limit: number): Promise<Row[]> {
  let q = supabase.from(table).select("*").eq("user_id", userId);
  if (since !== null) q = q.gt("updated_at", rows.millisToIso(since));
  return unwrap(await q.order("updated_at", { ascending: true }).limit(limit)) as Row[];
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Readings, threads and daily draws: many rows per user, keyed by a client id. */
function keyedMirror<T>(opts: {
  table: string;
  conflict: string;
  keyOf: (r: Row) => string;
  decode: (r: Row) => T;
  upsert: (userId: string, v: T) => object;
  tombstone: ((userId: string, key: string, version: number) => object) | null;
}): RemoteMirror<T> {
  return {
    collection: opts.table,
    pull: (userId, since, limit) =>
      cloudCall(async (): Promise<RemotePage<T>> => {
        const list = await selectSince(opts.table, userId, since, limit);
        const isFullPage = list.length >= limit;
        const usable = trimTrailingTimestampGroup(list, isFullPage, (r) => String(r.updated_at ?? ""));
        const last = usable[usable.length - 1];
        return {
          rows: usable.map(
            (r): Versioned<T> => ({
              key: opts.keyOf(r),
              version: Number(r.client_updated_at ?? 0),
              deleted: Boolean(r.deleted),
              value: r.deleted ? null : opts.decode(r),
            }),
          ),
          cursor: last ? rows.isoToMillis(last.updated_at) : null,
          hasMore: isFullPage,
        };
      }),
    push: (userId, records) =>
      cloudCall(async () => {
        for (const batch of chunk(records, PUSH_BATCH)) {
          const body = batch.flatMap((rec) => {
            if (rec.value) return [opts.upsert(userId, rec.value)];
            return opts.tombstone ? [opts.tombstone(userId, rec.key, rec.version)] : [];
          });
          if (body.length === 0) continue;
          const res = await supabase.from(opts.table).upsert(body, { onConflict: opts.conflict });
          unwrap(res);
        }
      }),
  };
}

/** Settings, profile and attunement: one row per user, keyed by the user id. */
function singleMirror<T>(opts: {
  table: string;
  decode: (r: Row) => T;
  upsert: (userId: string, v: T) => object;
}): RemoteMirror<T> {
  return {
    collection: opts.table,
    pull: (userId, since) =>
      cloudCall(async (): Promise<RemotePage<T>> => {
        const list = await selectSince(opts.table, userId, since, 1);
        const last = list[list.length - 1];
        return {
          rows: list.map((r) => ({
            key: userId,
            version: Number(r.client_updated_at ?? 0),
            deleted: false,
            value: opts.decode(r),
          })),
          cursor: last ? rows.isoToMillis(last.updated_at) : null,
          hasMore: false,
        };
      }),
    push: (userId, records) =>
      cloudCall(async () => {
        const latest = records[records.length - 1]?.value;
        if (!latest) return;
        unwrap(await supabase.from(opts.table).upsert(opts.upsert(userId, latest), { onConflict: "user_id" }));
      }),
  };
}

export function createMirrors(emailOf: () => string) {
  return {
    readings: keyedMirror<SavedReading>({
      table: "readings",
      conflict: "user_id,id",
      keyOf: (r) => String(r.id),
      decode: rows.readingFromRow,
      upsert: rows.readingUpsert,
      tombstone: rows.deletedReadingUpsert,
    }),
    threads: keyedMirror<Thread>({
      table: "threads",
      conflict: "user_id,id",
      keyOf: (r) => String(r.id),
      decode: rows.threadFromRow,
      upsert: rows.threadUpsert,
      tombstone: rows.deletedThreadUpsert,
    }),
    daily: keyedMirror<DailyRecord>({
      table: "daily_draws",
      conflict: "user_id,day",
      keyOf: (r) => String(r.day),
      decode: rows.dailyFromRow,
      upsert: rows.dailyUpsert,
      // Daily draws are never deleted from a device; Kotlin skips them too.
      tombstone: null,
    }),
    settings: singleMirror<Settings>({ table: "app_settings", decode: rows.settingsFromRow, upsert: rows.settingsUpsert }),
    profile: singleMirror<Profile>({
      table: "profiles",
      decode: (r) => rows.profileFromRow(r, emailOf()),
      upsert: rows.profileUpsert,
    }),
    attunement: singleMirror<Attunement>({
      table: "attunements",
      decode: rows.attunementFromRow,
      upsert: rows.attunementUpsert,
    }),
  };
}

export type Mirrors = ReturnType<typeof createMirrors>;
