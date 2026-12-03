// The sync engine end to end against an in-memory "server" and the real IndexedDB
// store (fake-indexeddb). These are the failure modes the Kotlin engine has history with.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import type { AuthState, CloudResult, RemoteMirror, RemotePage, Versioned } from "../cloud/types";
import { resetDbHandle } from "../store/db";
import { KeyedCollection, SingleCollection } from "../store/collection";
import { idbSyncMeta } from "../store/meta";
import { SyncEngine, attemptEach } from "../sync/engine";
import { ReadingMerger, lastWriteWins } from "../sync/mergers";
import { observable } from "../state/observable";
import { emptyProfile, type Profile } from "../domain/models";

type Doc = { id: string; text: string; updatedAt: number; notes: never[] };

/** A server table: rows keyed by user + key, with a monotonic updated_at. */
function fakeServer<T>(collection: string) {
  let clock = 1_000;
  const rows = new Map<string, { user: string; rec: Versioned<T>; at: number }>();
  let failNext: CloudResult<never> | null = null;
  const mirror: RemoteMirror<T> = {
    collection,
    async pull(user, since, limit): Promise<CloudResult<RemotePage<T>>> {
      if (failNext) {
        const f = failNext;
        failNext = null;
        return f;
      }
      const list = [...rows.values()]
        .filter((r) => r.user === user && (since === null || r.at > since))
        .sort((a, b) => a.at - b.at)
        .slice(0, limit);
      return {
        ok: true,
        value: { rows: list.map((r) => r.rec), cursor: list.at(-1)?.at ?? null, hasMore: list.length >= limit },
      };
    },
    async push(user, recs) {
      for (const rec of recs) rows.set(`${user}:${rec.key}`, { user, rec: { ...rec }, at: ++clock });
      return { ok: true, value: undefined };
    },
  };
  return {
    mirror,
    rows,
    write(user: string, rec: Versioned<T>) {
      rows.set(`${user}:${rec.key}`, { user, rec, at: ++clock });
    },
    failOnce(f: CloudResult<never>) {
      failNext = f;
    },
  };
}

const signedIn = (id: string): AuthState => ({ kind: "signedIn", user: { id, email: `${id}@x.test`, emailConfirmed: true } });

let auth = observable<AuthState>({ kind: "signedOut" });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetDbHandle();
  auth = observable<AuthState>({ kind: "signedOut" });
  vi.useRealTimers();
});

function setup() {
  const server = fakeServer<Doc>("readings");
  const notes = new KeyedCollection<Doc>("readings", () => engine.request("localChange"));
  const engine = new SyncEngine({
    authState: auth,
    meta: idbSyncMeta,
    collections: [{ local: notes, remote: server.mirror, merger: ReadingMerger as never }],
  });
  return { server, notes, engine };
}

const doc = (id: string, text: string, updatedAt = 1): Doc => ({ id, text, updatedAt, notes: [] });

describe("SyncEngine", () => {
  it("adopts work written before any account into the first account", async () => {
    const { server, notes, engine } = setup();
    await notes.put("a", doc("a", "offline"));
    engine.start();
    auth.set(signedIn("u1"));
    await engine.awaitClaim("u1");
    await engine.syncNow();
    expect(server.rows.get("u1:a")?.rec.value?.text).toBe("offline");
    engine.stop();
  });

  it("wipes the previous account's data when a different account signs in", async () => {
    const { server, notes, engine } = setup();
    engine.start();
    auth.set(signedIn("u1"));
    await engine.awaitClaim("u1");
    await notes.put("mine", doc("mine", "u1 private"));
    await engine.syncNow();
    auth.set({ kind: "signedOut" });
    auth.set(signedIn("u2"));
    await engine.awaitClaim("u2");
    await engine.syncNow();
    expect(notes.entries.get().has("mine")).toBe(false);
    expect(server.rows.has("u2:mine")).toBe(false);
    engine.stop();
  });

  it("pulls rows another device wrote", async () => {
    const { server, notes, engine } = setup();
    server.write("u1", { key: "x", version: 5, deleted: false, value: doc("x", "from phone", 5) });
    engine.start();
    auth.set(signedIn("u1"));
    await engine.awaitClaim("u1");
    await engine.syncNow();
    expect(notes.entries.get().get("x")?.value?.text).toBe("from phone");
    expect(notes.entries.get().get("x")?.pending).toBe(0);
    engine.stop();
  });

  it("keeps an edit made while a push was in flight in the outbox", async () => {
    const { server, notes, engine } = setup();
    engine.start();
    auth.set(signedIn("u1"));
    await engine.awaitClaim("u1");
    await notes.put("a", doc("a", "v1"));
    const realPush = server.mirror.push.bind(server.mirror);
    server.mirror.push = async (user, recs) => {
      await notes.put("a", doc("a", "v2")); // typed during the round trip
      return realPush(user, recs);
    };
    await engine.syncNow();
    expect(notes.entries.get().get("a")?.pending).toBe(1);
    expect(notes.entries.get().get("a")?.value?.text).toBe("v2");
    engine.stop();
  });

  it("propagates a delete as a tombstone", async () => {
    const { server, notes, engine } = setup();
    engine.start();
    auth.set(signedIn("u1"));
    await engine.awaitClaim("u1");
    await notes.put("a", doc("a", "x"));
    await engine.syncNow();
    await notes.remove("a");
    await engine.syncNow();
    expect(server.rows.get("u1:a")?.rec.deleted).toBe(true);
    engine.stop();
  });

  it("reports offline as retryable and keeps the work", async () => {
    const { server, notes, engine } = setup();
    engine.start();
    auth.set(signedIn("u1"));
    await engine.awaitClaim("u1");
    await notes.put("a", doc("a", "x"));
    server.failOnce({ ok: false, error: { kind: "retryable", message: "offline" } });
    const st = await engine.syncNow();
    expect(st).toEqual({ kind: "failed", message: "offline", willRetry: true });
    expect(notes.entries.get().get("a")?.pending).toBe(1);
    engine.stop();
  });

  it("does not let one rejected collection stop the rest", async () => {
    const order: string[] = [];
    const err = await attemptEach(["a", "b", "c"], async (x) => {
      order.push(x);
      return x === "a" ? { kind: "rejected", message: "bad" } : null;
    });
    expect(order).toEqual(["a", "b", "c"]);
    expect(err?.kind).toBe("rejected");
  });

  it("keeps a single record's local edit over an older server copy", async () => {
    const server = fakeServer<Profile>("profiles");
    const prof = new SingleCollection<Profile>("profiles", emptyProfile, () => {});
    const engine = new SyncEngine({
      authState: auth,
      meta: idbSyncMeta,
      collections: [{ local: prof, remote: server.mirror, merger: lastWriteWins }],
    });
    engine.start();
    auth.set(signedIn("u1"));
    await engine.awaitClaim("u1");
    server.write("u1", { key: "u1", version: 1, deleted: false, value: { ...emptyProfile(), displayName: "Old", updatedAt: 1 } });
    await prof.update((p) => ({ ...p, displayName: "New" }));
    await engine.syncNow();
    expect(prof.value.get().displayName).toBe("New");
    expect(server.rows.get("u1:self")?.rec.value?.displayName).toBe("New");
    engine.stop();
  });
});
