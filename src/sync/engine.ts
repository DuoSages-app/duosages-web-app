// DuoSages Web — the sync engine, a line-by-line port of sync/SyncEngine.kt.
//
// The Kotlin file carries the long explanations (device claiming, adopt vs wipe, the
// rejection policy, the safety window); they apply here unchanged. Comments below say
// only what differs or what is easy to break.

import type { AuthState, CloudError, RemoteMirror } from "../cloud/types";
import { userOf } from "../cloud/types";
import type { LocalMirror } from "../store/collection";
import type { MergeOutcome, Merger } from "./mergers";
import { observable, until, type Observable } from "../state/observable";

export interface SyncedCollection<T> {
  local: LocalMirror<T>;
  remote: RemoteMirror<T>;
  merger: Merger<T>;
}

export type SyncTrigger = "lifecycle" | "localChange" | "remote" | "periodic" | "manual";

export type SyncStatus =
  | { kind: "offline" }
  | { kind: "idle" }
  | { kind: "syncing"; trigger: SyncTrigger }
  | { kind: "synced"; at: number }
  | { kind: "failed"; message: string; willRetry: boolean };

/** Where the engine keeps its bookkeeping. IndexedDB in the app, memory in tests. */
export interface SyncMeta {
  lastUserId(): Promise<string | null>;
  setLastUserId(id: string): Promise<void>;
  adoptPending(): Promise<boolean>;
  setAdoptPending(v: boolean): Promise<void>;
  watermark(collection: string): Promise<number | null>;
  setWatermark(collection: string, at: number): Promise<void>;
  clearCursors(): Promise<void>;
}

export interface SyncDeps {
  authState: Observable<AuthState>;
  meta: SyncMeta;
  collections: SyncedCollection<any>[];
  /** Starts the realtime doorbell for a user; returns a stop. */
  watch?: (userId: string, ring: () => void) => () => void;
  now?: () => number;
}

export const DEBOUNCE_MS = 250;
const PERIODIC_MS = 5 * 60_000;
export const PULL_PAGE_SIZE = 500;
const SAFETY_WINDOW_MS = 5_000;
/** Must match duosages_reap_tombstones() on the server. */
const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * 60_000;
const MAX_PAGES = 40;
const MAX_COALESCED_PASSES = 3;
const BASE_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 60_000;
const MAX_BACKOFF_STEPS = 5;

type PassMode = "delta" | "full" | "adopt" | "freshAccount";

/**
 * Runs every item; a rejection is remembered and the run continues, anything else stops
 * it. Returns the error that best explains the state, or null.
 */
export async function attemptEach<T>(
  items: T[],
  attempt: (item: T) => Promise<CloudError | null>,
): Promise<CloudError | null> {
  let rejected: CloudError | null = null;
  for (const item of items) {
    const error = await attempt(item);
    if (!error) continue;
    if (error.kind === "rejected") rejected ??= error;
    else return error;
  }
  return rejected;
}

export class SyncEngine {
  readonly status = observable<SyncStatus>({ kind: "offline" });
  /** The account the device was last claimed for. */
  private readonly claimedFor = observable<string | null>(null);

  private running = false;
  private rerunRequested = false;
  private consecutiveFailures = 0;
  private debounce: ReturnType<typeof setTimeout> | null = null;
  private pendingTrigger: SyncTrigger = "lifecycle";
  private stopWatch: (() => void) | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private currentUserId: string | null = null;
  private stopAuth: (() => void) | null = null;
  private readonly now: () => number;

  constructor(private readonly deps: SyncDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** Starts listening to the session. Call once at boot. */
  start() {
    const onAuth = () => void this.onUser(userOf(this.deps.authState.get())?.id ?? null);
    this.stopAuth = this.deps.authState.subscribe(onAuth);
    onAuth();
    this.timers.push(
      setInterval(() => {
        if (userOf(this.deps.authState.get())) this.request("periodic");
      }, PERIODIC_MS),
    );
    if (typeof window !== "undefined") {
      // The web's "app came to the foreground" and "network came back".
      const wake = () => userOf(this.deps.authState.get()) && this.request("lifecycle");
      window.addEventListener("online", wake);
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && wake());
    }
  }

  stop() {
    this.stopAuth?.();
    this.stopWatch?.();
    this.timers.forEach(clearInterval);
    if (this.debounce) clearTimeout(this.debounce);
  }

  private async onUser(userId: string | null) {
    if (userId === this.currentUserId) return;
    this.currentUserId = userId;
    this.stopWatch?.();
    this.stopWatch = null;
    if (!userId) {
      this.claimedFor.set(null);
      this.status.set({ kind: "offline" });
      return;
    }
    await this.claimDevice(userId);
    if (this.currentUserId !== userId) return;
    this.claimedFor.set(userId);
    this.request("lifecycle");
    this.stopWatch = this.deps.watch?.(userId, () => this.request("remote")) ?? null;
  }

  /** Resolves once this device's local data belongs to `userId`. */
  awaitClaim(userId: string): Promise<unknown> {
    return until(this.claimedFor, (v) => v === userId);
  }

  /** Stamps ownership from the sign-in itself, network or not. See SyncEngine.kt. */
  private async claimDevice(userId: string) {
    const { meta, collections } = this.deps;
    const previous = await meta.lastUserId();
    if (previous === userId) return;
    if (previous === null || previous === "") {
      let hasLocalWork = false;
      for (const c of collections) if ((await c.local.allKeys()).size > 0) hasLocalWork = true;
      await meta.setAdoptPending(hasLocalWork && previous === null);
      await meta.setLastUserId(userId);
      return;
    }
    for (const c of collections) await c.local.wipe();
    await meta.clearCursors();
    await meta.setAdoptPending(false);
    await meta.setLastUserId(userId);
  }

  /** Ask for a sync. Cheap, debounced, safe from anywhere. */
  request(trigger: SyncTrigger) {
    this.pendingTrigger = trigger;
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => {
      this.debounce = null;
      void this.runSync(this.pendingTrigger);
    }, DEBOUNCE_MS);
  }

  /** Runs a sync now and resolves when it ends. For "Sync now". */
  async syncNow(): Promise<SyncStatus> {
    await this.runSync("manual");
    return this.status.get();
  }

  async unsyncedCount(): Promise<number> {
    let n = 0;
    for (const c of this.deps.collections) n += (await c.local.pending()).length;
    return n;
  }

  /** Forgets everything on this device (after the account is deleted). */
  async forgetDevice() {
    for (const c of this.deps.collections) await c.local.wipe();
    await this.deps.meta.clearCursors();
    await this.deps.meta.setAdoptPending(false);
    await this.deps.meta.setLastUserId("");
  }

  private async runSync(trigger: SyncTrigger) {
    const user = userOf(this.deps.authState.get());
    if (!user) {
      this.status.set({ kind: "offline" });
      return;
    }
    if (this.claimedFor.get() !== user.id) await this.awaitClaim(user.id);
    // Single-flight: a request mid-pass coalesces into one more pass.
    if (this.running) {
      this.rerunRequested = true;
      return;
    }
    this.running = true;
    try {
      let passes = 0;
      do {
        this.rerunRequested = false;
        this.status.set({ kind: "syncing", trigger });
        const mode = await this.resolveMode(user.id);
        const failure = await this.runPass(user.id, mode);
        if (!failure) {
          await this.deps.meta.setLastUserId(user.id);
          await this.deps.meta.setAdoptPending(false);
          this.consecutiveFailures = 0;
          this.status.set({ kind: "synced", at: this.now() });
        } else {
          const retryable = failure.kind === "retryable";
          this.consecutiveFailures = retryable ? this.consecutiveFailures + 1 : 0;
          this.status.set({ kind: "failed", message: failure.message, willRetry: retryable });
          if (retryable) this.scheduleRetry();
          return;
        }
      } while (this.rerunRequested && ++passes < MAX_COALESCED_PASSES);
    } finally {
      this.running = false;
    }
  }

  private async resolveMode(userId: string): Promise<PassMode> {
    const { meta, collections } = this.deps;
    const lastUser = await meta.lastUserId();
    if (lastUser && lastUser !== userId) return "freshAccount";
    if (lastUser === null) return "full";
    if (await meta.adoptPending()) return "adopt";
    let stalest: number | null = null;
    for (const c of collections) {
      const w = await meta.watermark(c.local.collection);
      if (w !== null && (stalest === null || w < stalest)) stalest = w;
    }
    return stalest !== null && this.now() - stalest > TOMBSTONE_RETENTION_MS ? "full" : "delta";
  }

  private async runPass(userId: string, mode: PassMode): Promise<CloudError | null> {
    const { meta, collections } = this.deps;
    if (mode === "freshAccount") {
      for (const c of collections) await c.local.wipe();
      await meta.clearCursors();
    }
    if (mode === "adopt") for (const c of collections) await c.local.markAllPending();
    const fullPull = mode === "full" || mode === "freshAccount";
    return attemptEach(collections, (c) => this.syncCollection(c, userId, fullPull));
  }

  private async syncCollection<T>(c: SyncedCollection<T>, userId: string, fullPull: boolean): Promise<CloudError | null> {
    const name = c.local.collection;
    const outbox = new Map((await c.local.pending()).map((v) => [v.key, v]));
    const mark = fullPull ? null : await this.deps.meta.watermark(name);
    let since = mark === null ? null : Math.max(0, mark - SAFETY_WINDOW_MS);
    const seen = new Set<string>();

    for (let page = 0; ; ) {
      const result = await c.remote.pull(userId, since, PULL_PAGE_SIZE);
      if (!result.ok) return result.error;
      const batch = result.value;
      if (batch.rows.length > 0) {
        const outcomes: MergeOutcome<T>[] = batch.rows.map((remote) => {
          // Matches Kotlin exactly, including its quirk: single records (settings, profile,
          // attunement) sit in the outbox under "self" but arrive keyed by user id, so
          // they never reach their merger. The local applyRemote guard turns that into
          // last-write-wins. Kept identical so web and phones resolve the same way.
          const local = outbox.get(remote.key);
          return local ? c.merger(local, remote) : { record: remote, pendingPush: false };
        });
        await c.local.applyRemote(outcomes);
        batch.rows.forEach((r) => seen.add(r.key));
      }
      if (batch.cursor !== null) {
        since = batch.cursor;
        await this.deps.meta.setWatermark(name, batch.cursor);
      }
      if (!batch.hasMore || ++page >= MAX_PAGES) break;
    }

    if (fullPull) await c.local.reconcileAgainst(seen);

    const toPush = await c.local.pending();
    if (toPush.length === 0) return null;
    const pushed = await c.remote.push(userId, toPush);
    if (!pushed.ok) return pushed.error;
    await c.local.clearPending(toPush);
    return null;
  }

  private scheduleRetry() {
    const attempt = Math.min(this.consecutiveFailures, MAX_BACKOFF_STEPS);
    const delay = Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS);
    setTimeout(() => {
      if (userOf(this.deps.authState.get())) this.request("periodic");
    }, delay);
  }
}
