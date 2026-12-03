// DuoSages Web — the cloud layer's contract (the web twin of cloud/ports/Ports.kt).
//
// Nothing outside src/cloud imports @supabase. Screens and stores speak these types.

export type CloudError =
  /** Offline, timeout, 5xx. Back off and try again; nothing is wrong with us. */
  | { kind: "retryable"; message: string }
  /** Signed out, expired session, RLS refusal. Retrying changes nothing. */
  | { kind: "unauthorized"; message: string }
  /** The server answered and will not take *this* data. */
  | { kind: "rejected"; message: string }
  | { kind: "unexpected"; message: string };

export type CloudResult<T> = { ok: true; value: T } | { ok: false; error: CloudError };

export const ok = <T>(value: T): CloudResult<T> => ({ ok: true, value });
export const err = (error: CloudError): CloudResult<never> => ({ ok: false, error });

export interface CloudUser {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
}

export type AuthState =
  | { kind: "restoring" }
  | { kind: "signedOut" }
  | { kind: "signedIn"; user: CloudUser };

export const userOf = (s: AuthState): CloudUser | null => (s.kind === "signedIn" ? s.user : null);

export type SignUpOutcome =
  | { kind: "active"; user: CloudUser }
  | { kind: "awaitingConfirmation"; email: string };

/** A record plus the two facts sync reasons about. `value` is null exactly when deleted. */
export interface Versioned<T> {
  key: string;
  version: number;
  deleted: boolean;
  value: T | null;
}

export interface RemotePage<T> {
  rows: Versioned<T>[];
  /** Largest server timestamp in `rows`, floored to whole milliseconds. */
  cursor: number | null;
  hasMore: boolean;
}

export interface RemoteMirror<T> {
  readonly collection: string;
  pull(userId: string, since: number | null, limit: number): Promise<CloudResult<RemotePage<T>>>;
  /** Idempotent upsert on the record key. Safe to repeat after a timeout. */
  push(userId: string, rows: Versioned<T>[]): Promise<CloudResult<void>>;
}
