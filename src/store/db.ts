// DuoSages Web — the on-device database (IndexedDB).
//
// The device copy is the source of truth for the UI, as on the phones: every read and
// write is local and immediate, and sync reconciles in the background. IndexedDB rather
// than localStorage because it is asynchronous (never blocks a frame), holds far more,
// and stores structured objects without a JSON round trip on every read.

import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export interface StoredRecord<T = unknown> {
  collection: string;
  key: string;
  version: number;
  deleted: boolean;
  value: T | null;
  /** 1 while the server has not acknowledged this version. The outbox. */
  pending: 0 | 1;
}

interface DuoSagesDB extends DBSchema {
  records: {
    key: [string, string];
    value: StoredRecord;
    indexes: { byCollection: string };
  };
  meta: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = "duosages";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<DuoSagesDB>> | null = null;

export function db(): Promise<IDBPDatabase<DuoSagesDB>> {
  dbPromise ??= openDB<DuoSagesDB>(DB_NAME, DB_VERSION, {
    upgrade(database) {
      const records = database.createObjectStore("records", { keyPath: ["collection", "key"] });
      records.createIndex("byCollection", "collection");
      database.createObjectStore("meta");
    },
    blocked() {
      console.warn("DuoSages db upgrade blocked by another tab");
    },
    terminated() {
      dbPromise = null;
    },
  });
  return dbPromise;
}

/** For tests: forget the open handle so a fresh fake database is used. */
export function resetDbHandle() {
  dbPromise = null;
}

export async function loadCollection<T>(collection: string): Promise<StoredRecord<T>[]> {
  return (await (await db()).getAllFromIndex("records", "byCollection", collection)) as StoredRecord<T>[];
}

export async function putRecords(list: StoredRecord[]): Promise<void> {
  if (list.length === 0) return;
  const tx = (await db()).transaction("records", "readwrite");
  await Promise.all([...list.map((r) => tx.store.put(r)), tx.done]);
}

export async function deleteRecords(collection: string, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const tx = (await db()).transaction("records", "readwrite");
  await Promise.all([...keys.map((k) => tx.store.delete([collection, k])), tx.done]);
}

export async function clearCollection(collection: string): Promise<void> {
  const tx = (await db()).transaction("records", "readwrite");
  const keys = await tx.store.index("byCollection").getAllKeys(collection);
  await Promise.all([...keys.map((k) => tx.store.delete(k)), tx.done]);
}

// ── Meta (sync bookkeeping) ──────────────────────────────────────────────────

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get("meta", key)) as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await (await db()).put("meta", value, key);
}

export async function deleteMeta(key: string): Promise<void> {
  await (await db()).delete("meta", key);
}

export async function deleteMetaPrefix(prefix: string): Promise<void> {
  const database = await db();
  const keys = await database.getAllKeys("meta");
  const tx = database.transaction("meta", "readwrite");
  await Promise.all([...keys.filter((k) => String(k).startsWith(prefix)).map((k) => tx.store.delete(k)), tx.done]);
}
