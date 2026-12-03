// DuoSages Web — derived views of the synced collections, memoised on the collection
// object itself, so every component reading "the journal" shares one sorted array and a
// sync that changes nothing in it re-renders nothing.

import type { StoredRecord } from "../store/db";
import type { SavedReading, Thread } from "../domain/models";

type Entries<T> = ReadonlyMap<string, StoredRecord<T>>;

function memoOn<T, R>(compute: (entries: Entries<T>) => R) {
  const cache = new WeakMap<Entries<T>, R>();
  return (entries: Entries<T>): R => {
    let hit = cache.get(entries);
    if (hit === undefined) {
      hit = compute(entries);
      cache.set(entries, hit);
    }
    return hit;
  };
}

const live = <T>(entries: Entries<T>): T[] => {
  const out: T[] = [];
  for (const r of entries.values()) if (!r.deleted && r.value) out.push(r.value);
  return out;
};

export const journal = memoOn<SavedReading, SavedReading[]>((e) => live(e).sort((a, b) => b.createdAt - a.createdAt));

export const openThreads = memoOn<Thread, Thread[]>((e) =>
  live(e)
    .filter((t) => t.status !== "Closed")
    .sort((a, b) => b.lastTouched - a.lastTouched),
);
