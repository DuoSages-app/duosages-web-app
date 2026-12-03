// DuoSages Web — turning whatever a request threw into a CloudError a person can read.
//
// Messages never carry a URL, a table name, a status code or a token (the same rule as
// the app's checkNoDeveloperStrings). The detail goes to the console for us.

import type { CloudError, CloudResult } from "./types";

interface PostgrestLikeError {
  code?: string;
  message?: string;
  status?: number;
}

function log(what: string, detail: unknown) {
  console.warn(`DuoSages cloud ${what}`, detail);
}

export const OFFLINE: CloudError = {
  kind: "retryable",
  message: "You're offline. Try again when you're connected.",
};

/** Classifies a PostgREST error object (what supabase-js returns in `error`). */
export function fromPostgrest(error: PostgrestLikeError, status?: number): CloudError {
  const code = error.code ?? "";
  const s = status ?? error.status ?? 0;
  if (s === 401 || s === 403 || code === "PGRST301" || code === "42501") {
    return { kind: "unauthorized", message: "Your session has expired. Sign in again." };
  }
  if (s === 0 || s === 408 || s === 429 || s >= 500) {
    log("server error", error);
    return { kind: "retryable", message: "The server had a problem. Try again in a moment." };
  }
  if (s === 404) {
    log("not found", error);
    return { kind: "unexpected", message: "Something went wrong. Try again in a moment." };
  }
  log("rejected", error);
  return { kind: "rejected", message: "We couldn't save that. Try again, or contact support." };
}

/** Runs a call and folds any thrown error into a CloudResult. Never throws. */
export async function cloudCall<T>(block: () => Promise<T>): Promise<CloudResult<T>> {
  try {
    return { ok: true, value: await block() };
  } catch (e) {
    if (e instanceof CloudFailure) return { ok: false, error: e.error };
    if (e instanceof TypeError || (typeof navigator !== "undefined" && !navigator.onLine)) {
      log("unreachable", e);
      return { ok: false, error: OFFLINE };
    }
    log("unexpected", e);
    return { ok: false, error: { kind: "unexpected", message: "Something went wrong. Try again." } };
  }
}

/** Thrown inside a cloudCall block to return a specific CloudError. */
export class CloudFailure extends Error {
  constructor(readonly error: CloudError) {
    super(error.message);
  }
}

/** Unwraps a supabase-js `{ data, error, status }` response, throwing a CloudFailure. */
export function unwrap<T>(res: { data: T | null; error: PostgrestLikeError | null; status: number }): T {
  if (res.error) {
    // supabase-js reports a network failure as status 0 with a FetchError message.
    if (res.status === 0) throw new CloudFailure(OFFLINE);
    throw new CloudFailure(fromPostgrest(res.error, res.status));
  }
  return res.data as T;
}
