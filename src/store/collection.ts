// DuoSages Web — one synced collection on this device (the LocalMirror of SyncTypes.kt).
//
// Memory holds the whole collection for instant reads; IndexedDB holds it across
// reloads. Every operation runs under a per-collection lock, because pull-and-merge
// happens across a network round trip and must not interleave with a local edit.

import type { Versioned } from "../cloud/types";
import type { MergeOutcome } from "../sync/mergers";
import { observable, type Observable } from "../state/observable";
import { clearCollection, deleteRecords, loadCollection, putRecords, type StoredRecord } from "./db";

/** The key single-record collections are stored under on this device. */
export const SELF_KEY = "self";

export interface LocalMirror<T> {
  readonly collection: string;
  pending(): Promise<Versioned<T>[]>;
  allKeys(): Promise<Set<string>>;
  applyRemote(outcomes: MergeOutcome<T>[]): Promise<void>;
  clearPending(acknowledged: Versioned<T>[]): Promise<void>;
  markAllPending(): Promise<void>;
  wipe(): Promise<void>;
  reconcileAgainst(remoteKeys: Set<string>): Promise<void>;
}

type Entries<T> = ReadonlyMap<string, StoredRecord<T>>;

class Lock {
  private tail: Promise<unknown> = Promise.resolve();
  run<R>(fn: () => Promise<R>): Promise<R> {
    const next = this.tail.then(fn, fn);
    this.tail = next.catch(() => undefined);
    return next;
  }
}

const toVersioned = <T>(r: StoredRecord<T>): Versioned<T> => ({
  key: r.key,
  version: r.version,
  deleted: r.deleted,
  value: r.value,
});

/** Never let a new edit carry a version at or below the one it replaces. */
export const nextVersion = (previous: number) => Math.max(Date.now(), previous + 1);

/** Many records keyed by id: readings, threads, daily draws. */
export class KeyedCollection<T> implements LocalMirror<T> {
  readonly entries: Observable<Entries<T>> = observable<Entries<T>>(new Map());
  private readonly lock = new Lock();
  private loaded: Promise<void> | null = null;

  constructor(
    readonly collection: string,
    private readonly onLocalWrite: () => void,
  ) {}

  load(): Promise<void> {
    this.loaded ??= this.lock.run(async () => {
      const list = await loadCollection<T>(this.collection);
      this.entries.set(new Map(list.map((r) => [r.key, r])));
    });
    return this.loaded;
  }

  private commit(changed: StoredRecord<T>[], removed: string[] = []) {
    const next = new Map(this.entries.get());
    for (const r of changed) next.set(r.key, r);
    for (const k of removed) next.delete(k);
    this.entries.set(next);
    return Promise.all([putRecords(changed as StoredRecord[]), deleteRecords(this.collection, removed)]);
  }

  /** A local edit: stamped, saved, queued for the server, and a sync requested. */
  async put(key: string, value: T & { updatedAt: number }): Promise<void> {
    await this.load();
    await this.lock.run(async () => {
      const prev = this.entries.get().get(key);
      const version = nextVersion(Math.max(prev?.version ?? 0, value.updatedAt));
      await this.commit([
        { collection: this.collection, key, version, deleted: false, value: { ...value, updatedAt: version }, pending: 1 },
      ]);
    });
    this.onLocalWrite();
  }

  /** A local delete leaves a tombstone, so the deletion reaches every other device. */
  async remove(key: string): Promise<void> {
    await this.load();
    await this.lock.run(async () => {
      const prev = this.entries.get().get(key);
      if (!prev) return;
      await this.commit([
        { collection: this.collection, key, version: nextVersion(prev.version), deleted: true, value: null, pending: 1 },
      ]);
    });
    this.onLocalWrite();
  }

  /**
   * Many local edits in one write (an import, "delete all"). Each is stamped now, like
   * Kotlin's putAll, so it syncs; a null value is a tombstone.
   */
  async putAll(records: { key: string; value: T | null }[]): Promise<void> {
    if (records.length === 0) return;
    await this.load();
    await this.lock.run(async () => {
      const current = this.entries.get();
      const changed: StoredRecord<T>[] = records.map(({ key, value }) => {
        const version = nextVersion(current.get(key)?.version ?? 0);
        return value === null
          ? { collection: this.collection, key, version, deleted: true, value: null, pending: 1 }
          : { collection: this.collection, key, version, deleted: false, value: { ...value, updatedAt: version }, pending: 1 };
      });
      await this.commit(changed);
    });
    this.onLocalWrite();
  }

  pending = () =>
    this.load().then(() =>
      this.lock.run(async () => [...this.entries.get().values()].filter((r) => r.pending).map(toVersioned)),
    );

  allKeys = () => this.load().then(() => this.lock.run(async () => new Set(this.entries.get().keys())));

  applyRemote = (outcomes: MergeOutcome<T>[]) =>
    this.load().then(() =>
      this.lock.run(async () => {
        if (outcomes.length === 0) return;
        const current = this.entries.get();
        const changed: StoredRecord<T>[] = [];
        for (const { record, pendingPush } of outcomes) {
          const existing = current.get(record.key);
          // Edited here while the pull was in flight: the local copy is newer than
          // anything the merge weighed. Keep it; the next pass pushes it.
          if (existing?.pending && existing.version > record.version) continue;
          changed.push({
            collection: this.collection,
            key: record.key,
            version: record.version,
            deleted: record.deleted,
            value: record.value,
            pending: pendingPush ? 1 : 0,
          });
        }
        await this.commit(changed);
      }),
    );

  clearPending = (acknowledged: Versioned<T>[]) =>
    this.load().then(() =>
      this.lock.run(async () => {
        const current = this.entries.get();
        const changed: StoredRecord<T>[] = [];
        for (const sent of acknowledged) {
          const r = current.get(sent.key);
          // Edited again during the push: that newer version still has to go.
          if (r?.pending && r.version === sent.version) changed.push({ ...r, pending: 0 });
        }
        await this.commit(changed);
      }),
    );

  markAllPending = () =>
    this.load().then(() =>
      this.lock.run(async () => {
        await this.commit([...this.entries.get().values()].map((r) => ({ ...r, pending: 1 as const })));
      }),
    );

  wipe = () =>
    this.load().then(() =>
      this.lock.run(async () => {
        this.entries.set(new Map());
        await clearCollection(this.collection);
      }),
    );

  reconcileAgainst = (remoteKeys: Set<string>) =>
    this.load().then(() =>
      this.lock.run(async () => {
        const gone = [...this.entries.get().values()]
          .filter((r) => !remoteKeys.has(r.key) && !r.pending)
          .map((r) => r.key);
        await this.commit([], gone);
      }),
    );
}

/** One record per account: settings, profile, attunement. */
export class SingleCollection<T extends { updatedAt: number }> implements LocalMirror<T> {
  readonly value: Observable<T>;
  private pendingFlag = false;
  private readonly lock = new Lock();
  private loaded: Promise<void> | null = null;

  constructor(
    readonly collection: string,
    private readonly initial: () => T,
    private readonly onLocalWrite: () => void,
    /** Takes a server copy while keeping what only this device decides. */
    private readonly adopt: (incoming: T, current: T) => T = (incoming) => incoming,
  ) {
    this.value = observable(initial());
  }

  load(): Promise<void> {
    this.loaded ??= this.lock.run(async () => {
      const [stored] = await loadCollection<T>(this.collection);
      if (stored?.value) {
        this.value.set({ ...this.initial(), ...stored.value });
        this.pendingFlag = stored.pending === 1;
      }
    });
    return this.loaded;
  }

  private async persist(v: T, pending: boolean) {
    this.value.set(v);
    this.pendingFlag = pending;
    await putRecords([
      { collection: this.collection, key: SELF_KEY, version: v.updatedAt, deleted: false, value: v, pending: pending ? 1 : 0 },
    ]);
  }

  async update(transform: (current: T) => T): Promise<void> {
    await this.load();
    await this.lock.run(async () => {
      const current = this.value.get();
      const next = transform(current);
      await this.persist({ ...next, updatedAt: nextVersion(current.updatedAt) }, true);
    });
    this.onLocalWrite();
  }

  pending = () =>
    this.load().then(() =>
      this.lock.run(async (): Promise<Versioned<T>[]> => {
        if (!this.pendingFlag) return [];
        const v = this.value.get();
        return [{ key: SELF_KEY, version: v.updatedAt, deleted: false, value: v }];
      }),
    );

  // Untouched defaults are not work worth uploading.
  allKeys = () =>
    this.load().then(() => this.lock.run(async () => new Set(this.value.get().updatedAt > 0 ? [SELF_KEY] : [])));

  applyRemote = (outcomes: MergeOutcome<T>[]) =>
    this.load().then(() =>
      this.lock.run(async () => {
        const outcome = outcomes[outcomes.length - 1];
        const incoming = outcome?.record.value;
        if (!outcome || !incoming) return;
        const current = this.value.get();
        if (this.pendingFlag && current.updatedAt > outcome.record.version) return;
        await this.persist(this.adopt(incoming, current), outcome.pendingPush);
      }),
    );

  clearPending = (acknowledged: Versioned<T>[]) =>
    this.load().then(() =>
      this.lock.run(async () => {
        const sent = acknowledged[acknowledged.length - 1];
        if (sent && this.value.get().updatedAt === sent.version) await this.persist(this.value.get(), false);
      }),
    );

  markAllPending = () =>
    this.load().then(() =>
      this.lock.run(async () => {
        if (this.value.get().updatedAt > 0) await this.persist(this.value.get(), true);
      }),
    );

  wipe = () =>
    this.load().then(() =>
      this.lock.run(async () => {
        this.value.set(this.initial());
        this.pendingFlag = false;
        await clearCollection(this.collection);
      }),
    );

  // A single record is never removed by a snapshot.
  reconcileAgainst = async () => {};
}
