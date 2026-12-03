// DuoSages Web — what the first screen should be (the twin of LaunchViewModel.kt).
//
// Onboarding → Auth → Profile → Ready, resumable at every step. The subtle part is the
// Profile step on a fresh browser: an empty local profile can mean "new account" or "not
// synced yet", and getting it wrong either skips the questionnaire for a new person or
// overwrites a real profile. So it asks the server, and on "don't know" stays quiet.

import * as auth from "../cloud/auth";
import { authState } from "../cloud/auth";
import { userOf, type CloudResult, type SignUpOutcome } from "../cloud/types";
import { PROFILE_CURRENT_VERSION, emptyProfile, profileIsComplete, type Profile } from "../domain/models";
import { observable, until } from "./observable";
import { boot, engine, mirrors, profile } from "./app";

export type LaunchStep = "onboarding" | "auth" | "profile" | "ready";

export interface LaunchState {
  step: LaunchStep;
  onboardingPage: number;
  profileQuestion: number;
  profileDraft: Pick<Profile, "displayName" | "intents">;
  skippedAuth: boolean;
}

export type LaunchPhase = { kind: "resolving" } | { kind: "resolved"; step: LaunchStep };

const STORAGE_KEY = "duosages.launch";
const CLAIM_TIMEOUT_MS = 3_000;
const PROFILE_LOOKUP_TIMEOUT_MS = 6_000;

const initialState = (): LaunchState => ({
  step: "onboarding",
  onboardingPage: 0,
  profileQuestion: 0,
  profileDraft: { displayName: "", intents: [] },
  skippedAuth: false,
});

function loadState(): LaunchState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...initialState(), ...(JSON.parse(raw) as Partial<LaunchState>) };
  } catch {
    // Private mode or blocked storage: start fresh, the flow still works in memory.
  }
  return initialState();
}

export const launchState = observable<LaunchState>(loadState());
export const launchPhase = observable<LaunchPhase>({ kind: "resolving" });

function patch(fn: (s: LaunchState) => LaunchState) {
  launchState.set(fn);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(launchState.get()));
  } catch {
    /* see loadState */
  }
}

const advanceTo = (step: LaunchStep) => launchPhase.set({ kind: "resolved", step });

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

/** True / false / null for "couldn't tell". */
async function accountHasProfile(userId: string): Promise<boolean | null> {
  const page = await withTimeout(mirrors.profile.pull(userId, null, 1), PROFILE_LOOKUP_TIMEOUT_MS);
  if (!page || !page.ok) return null;
  const row = page.value.rows[0]?.value;
  return row ? profileIsComplete(row) : false;
}

async function resolveStep(stored: LaunchState, userId: string | null): Promise<LaunchStep> {
  if (stored.step === "onboarding") return "onboarding";
  if (!userId) return stored.skippedAuth ? "ready" : "auth";
  const claimed = (await withTimeout(engine.awaitClaim(userId), CLAIM_TIMEOUT_MS)) !== null;
  if (claimed && profileIsComplete(profile.value.get())) return "ready";
  const has = await accountHasProfile(userId);
  if (has === false) return "profile";
  return "ready";
}

let started = false;

/** Boots the app and keeps the launch step in line with the session. */
export async function startLaunch() {
  if (started) return;
  started = true;
  await boot();
  const restored = await until(authState, (s) => s.kind !== "restoring");
  const step = await resolveStep(launchState.get(), userOf(restored)?.id ?? null);
  patch((s) => ({ ...s, step }));
  advanceTo(step);

  let lastUser = userOf(restored)?.id ?? null;
  authState.subscribe(() => {
    const user = userOf(authState.get())?.id ?? null;
    if (user === lastUser) return;
    lastUser = user;
    const phase = launchPhase.get();
    const current = phase.kind === "resolved" ? phase.step : null;
    if (user && current === "auth") {
      // Signed in (password, a confirmation link, or back from Google).
      void settleAfterSignIn(user);
    } else if (!user && current !== "onboarding") {
      patch((s) => ({ ...s, step: "auth", skippedAuth: false }));
      advanceTo("auth");
    }
  });
}

let settling: { userId: string; done: Promise<void> } | null = null;

/**
 * Moves on from the sign-in screen once `userId` is signed in: to the questions for a new
 * account, into the app otherwise. Called both by the session listener and by the sign-in
 * screen itself, so a missed event can never leave someone on a form they already
 * completed. Idempotent: concurrent calls share one resolution.
 */
export function settleAfterSignIn(userId: string): Promise<void> {
  if (settling?.userId === userId) return settling.done;
  const done = resolveStep({ ...launchState.get(), step: "auth" }, userId)
    .catch((): LaunchStep => "ready")
    .then((next) => {
      const phase = launchPhase.get();
      // Only from the sign-in screen: never yank someone out of the app or a question.
      if (phase.kind === "resolved" && phase.step !== "auth") return;
      patch((s) => ({ ...s, step: next, skippedAuth: false }));
      advanceTo(next);
    })
    .finally(() => {
      if (settling?.done === done) settling = null;
    });
  settling = { userId, done };
  return done;
}

// ── Actions ──────────────────────────────────────────────────────────────────

export function setOnboardingPage(page: number) {
  patch((s) => ({ ...s, onboardingPage: page }));
}

export function completeOnboarding() {
  const signedIn = userOf(authState.get());
  patch((s) => ({ ...s, step: "auth", onboardingPage: 0 }));
  if (signedIn) {
    void resolveStep({ ...launchState.get(), step: "auth" }, signedIn.id).then((step) => {
      patch((s) => ({ ...s, step }));
      advanceTo(step);
    });
  } else {
    advanceTo("auth");
  }
}

export function skipAuth() {
  patch((s) => ({ ...s, step: "ready", skippedAuth: true }));
  advanceTo("ready");
}

/** From inside the app ("Sign in" on the You tab while browsing without an account). */
export function goToAuth() {
  patch((s) => ({ ...s, step: "auth", skippedAuth: false }));
  advanceTo("auth");
}

export function saveProfileDraft(question: number, draft: LaunchState["profileDraft"]) {
  patch((s) => ({ ...s, profileQuestion: question, profileDraft: draft }));
}

async function finishProfile(fields: Partial<Profile>) {
  const email = userOf(authState.get())?.email ?? "";
  await profile.update((p) => ({ ...p, ...fields, email, profileVersion: PROFILE_CURRENT_VERSION }));
  patch((s) => ({ ...s, step: "ready", profileQuestion: 0, profileDraft: { displayName: "", intents: [] } }));
  advanceTo("ready");
}

export const completeProfile = (draft: LaunchState["profileDraft"]) =>
  finishProfile({ displayName: draft.displayName.trim(), intents: draft.intents });

/** Skipping still records a completed profile, so the questions don't come back. */
export const skipProfile = () => finishProfile({});

// Re-exported so screens import one module for the whole flow.
export const signIn = auth.signIn;
export const signUp: (e: string, p: string) => Promise<CloudResult<SignUpOutcome>> = auth.signUp;
export const sendPasswordReset = auth.sendPasswordReset;
export const resendConfirmation = auth.resendConfirmation;
export const signInWithGoogle = auth.signInWithGoogle;
export { emptyProfile };
