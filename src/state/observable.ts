// DuoSages Web — a tiny observable value, and the hook that reads it.
//
// Why not a state library: every store in this app is "one value, many readers", and
// useSyncExternalStore already gives tear-free reads under concurrent rendering. A
// component re-renders only when the slice it selected changes, which is what keeps long
// lists and running animations from re-rendering on unrelated updates.

import { useCallback, useRef, useSyncExternalStore } from "react";

export interface Observable<T> {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(listener: () => void): () => void;
}

export function observable<T>(initial: T): Observable<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      const resolved = typeof next === "function" ? (next as (p: T) => T)(value) : next;
      if (Object.is(resolved, value)) return;
      value = resolved;
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Resolves when the observable first satisfies `test`. */
export function until<T>(source: Observable<T>, test: (v: T) => boolean): Promise<T> {
  return new Promise((resolve) => {
    if (test(source.get())) return resolve(source.get());
    const stop = source.subscribe(() => {
      const v = source.get();
      if (test(v)) {
        stop();
        resolve(v);
      }
    });
  });
}

/**
 * Reads an observable, optionally a slice of it. Re-renders only when the slice changes
 * (by Object.is), so selecting a count from a 2,000-reading journal costs nothing when a
 * reading's note changes.
 */
export function useObservable<T, S = T>(source: Observable<T>, select?: (v: T) => S): S {
  const selectRef = useRef(select);
  selectRef.current = select;
  const cache = useRef<{ input: T; output: S } | null>(null);
  const getSnapshot = useCallback(() => {
    const input = source.get();
    if (cache.current && Object.is(cache.current.input, input)) return cache.current.output;
    const output = selectRef.current ? selectRef.current(input) : (input as unknown as S);
    if (cache.current && Object.is(cache.current.output, output)) {
      cache.current = { input, output: cache.current.output };
      return cache.current.output;
    }
    cache.current = { input, output };
    return output;
  }, [source]);
  return useSyncExternalStore(source.subscribe, getSnapshot, getSnapshot);
}
