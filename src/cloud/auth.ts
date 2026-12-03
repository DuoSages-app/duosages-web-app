// DuoSages Web — sign-in, the web twin of SupabaseAuthAdapter.kt.

import type { AuthError, Session, User } from "@supabase/supabase-js";
import { supabase } from "./client";
import { OFFLINE } from "./errors";
import { err, ok, type AuthState, type CloudResult, type CloudUser, type SignUpOutcome } from "./types";
import { observable } from "../state/observable";

export const authState = observable<AuthState>({ kind: "restoring" });

/** True while the user arrived from a password-reset link and owes us a new password. */
export const passwordRecovery = observable(false);

const toUser = (u: User): CloudUser => ({
  id: u.id,
  email: u.email ?? null,
  emailConfirmed: Boolean(u.email_confirmed_at),
});

function publish(session: Session | null) {
  const next: AuthState = session?.user ? { kind: "signedIn", user: toUser(session.user) } : { kind: "signedOut" };
  const prev = authState.get();
  // Same user, same confirmation: keep the old object so nothing downstream re-renders
  // on every hourly token refresh.
  if (
    prev.kind === next.kind &&
    (prev.kind !== "signedIn" ||
      (next.kind === "signedIn" && prev.user.id === next.user.id && prev.user.emailConfirmed === next.user.emailConfirmed))
  ) {
    return;
  }
  authState.set(next);
}

let started = false;

/** Restores the stored session and starts listening. Call once at boot. */
export function startAuth() {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") passwordRecovery.set(true);
    // Publish on the next task, never inside this callback: supabase-js holds its auth
    // lock while it runs, and anything a listener starts (the profile lookup) would wait
    // on that lock. A microtask can still run before the lock is released; a task cannot.
    setTimeout(() => publish(session), 0);
  });
  void supabase.auth.getSession().then(({ data }) => {
    publish(data.session);
    stripAuthParams();
  });
}

/** Drops ?code= / #access_token= from the address bar once supabase-js has used them. */
function stripAuthParams() {
  const url = new URL(window.location.href);
  let changed = false;
  for (const p of ["code", "error", "error_code", "error_description", "type"]) {
    if (url.searchParams.has(p)) {
      url.searchParams.delete(p);
      changed = true;
    }
  }
  if (url.hash.includes("access_token") || url.hash.includes("error")) {
    url.hash = "";
    changed = true;
  }
  if (changed) window.history.replaceState(window.history.state, "", url.toString());
}

export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match.",
  user_already_exists: "There's already an account with that email. Try signing in.",
  email_exists: "There's already an account with that email. Try signing in.",
  weak_password: "That password is too easy to guess. Try a longer one.",
  email_not_confirmed: "Check your inbox and confirm your email first.",
  user_not_found: "No account with that email.",
  signup_disabled: "New accounts aren't being accepted right now.",
  email_provider_disabled: "Email sign-in isn't enabled for this app.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
  over_email_send_rate_limit: "Too many attempts. Wait a minute and try again.",
  validation_failed: "That doesn't look like a valid email address.",
  email_address_invalid: "That doesn't look like a valid email address.",
  user_banned: "This account has been suspended.",
};

function authFailure(e: AuthError | unknown): CloudResult<never> {
  const error = e as AuthError & { code?: string; status?: number };
  if (error?.name === "AuthRetryableFetchError" || error?.status === 0 || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return err(OFFLINE);
  }
  const message = (error?.code && MESSAGES[error.code]) || "Couldn't complete that. Try again.";
  if (!error?.code || !MESSAGES[error.code]) console.warn("DuoSages auth", error);
  return err({ kind: "rejected", message });
}

/** Where email links and OAuth come back to: this origin, never a path someone supplied. */
const returnUrl = () => `${window.location.origin}/`;

export async function signIn(email: string, password: string): Promise<CloudResult<CloudUser>> {
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return authFailure(error);
    if (!data.user) return err({ kind: "unexpected", message: "Signed in, but no session arrived. Try again." });
    return ok(toUser(data.user));
  } catch (e) {
    return authFailure(e);
  }
}

export async function signUp(email: string, password: string): Promise<CloudResult<SignUpOutcome>> {
  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: returnUrl() },
    });
    if (error) return authFailure(error);
    if (data.session && data.user) return ok({ kind: "active", user: toUser(data.user) });
    return ok({ kind: "awaitingConfirmation", email });
  } catch (e) {
    return authFailure(e);
  }
}

export async function signOut(): Promise<CloudResult<void>> {
  try {
    // scope "local": this browser only. Other devices stay signed in, as on the phone.
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) return authFailure(error);
    return ok(undefined);
  } catch (e) {
    return authFailure(e);
  }
}

export async function sendPasswordReset(email: string): Promise<CloudResult<void>> {
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: returnUrl() });
    if (error) return authFailure(error);
    return ok(undefined);
  } catch (e) {
    return authFailure(e);
  }
}

export async function updatePassword(password: string): Promise<CloudResult<void>> {
  try {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return authFailure(error);
    passwordRecovery.set(false);
    return ok(undefined);
  } catch (e) {
    return authFailure(e);
  }
}

export async function resendConfirmation(email: string): Promise<CloudResult<void>> {
  try {
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: returnUrl() } });
    if (error) return authFailure(error);
    return ok(undefined);
  } catch (e) {
    return authFailure(e);
  }
}

/**
 * Leaves for Google and comes back to this origin with a one-time code. Ok means only
 * "the redirect started"; the sign-in itself arrives on authState after the return.
 */
export async function signInWithGoogle(): Promise<CloudResult<void>> {
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: returnUrl() },
    });
    if (error) return authFailure(error);
    return ok(undefined);
  } catch (e) {
    return authFailure(e);
  }
}
