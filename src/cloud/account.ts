// DuoSages Web — the account itself (SupabaseAccount.kt): this browser checking in, the
// devices signed in, signing them out, reporting a reply, and leaving.

import { supabase, SUPABASE_KEY, SUPABASE_URL } from "./client";
import { accessToken } from "./auth";
import { cloudCall, unwrap, CloudFailure } from "./errors";
import { err, ok, type CloudResult } from "./types";

const fn = (name: string) => `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${name}`;
export const WEB_APP_VERSION = "web-0.1.0";

/** "Chrome on macOS": enough to recognise this browser in the devices list, nothing more. */
export function deviceName(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "the web";
  return `${browser} on ${os}`;
}

async function post(name: string, body: Record<string, unknown>): Promise<Response> {
  const token = await accessToken();
  if (!token) throw new CloudFailure({ kind: "unauthorized", message: "Sign in first." });
  return fetch(fn(name), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_KEY, "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    credentials: "omit",
  });
}

let checkedIn: string | null = null;
/** Tells the server this browser's name, once per session, so the devices list can say it. */
export async function checkIn(userId: string) {
  if (checkedIn === userId) return;
  checkedIn = userId;
  try {
    await post("account-security", { device_name: deviceName(), platform: "Web", app_version: WEB_APP_VERSION });
  } catch {
    checkedIn = null; // try again next time; the list just says "A device" meanwhile
  }
}

// ── Devices and sign-ins ─────────────────────────────────────────────────────

export interface SignedInDevice {
  sessionId: string;
  name: string | null;
  platform: string | null;
  signedInAt: number | null;
  lastActiveAt: number | null;
  isCurrent: boolean;
}
export interface SignInRecord {
  sessionId: string;
  at: number | null;
  name: string | null;
  platform: string | null;
  active: boolean;
}

const ms = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : null);
const s = (v: unknown) => (typeof v === "string" ? v : null);

export function security(): Promise<CloudResult<{ devices: SignedInDevice[]; history: SignInRecord[] }>> {
  return cloudCall(async () => {
    const data = unwrap(await supabase.rpc("duosages_account_security")) as { devices?: unknown[]; history?: unknown[] } | null;
    const devices = (data?.devices ?? []).map((x) => {
      const r = x as Record<string, unknown>;
      return {
        sessionId: String(r.session_id ?? ""),
        name: s(r.device_name),
        platform: s(r.platform),
        signedInAt: ms(r.signed_in_at),
        lastActiveAt: ms(r.last_active),
        isCurrent: r.is_current === true,
      };
    });
    const history = (data?.history ?? []).map((x) => {
      const r = x as Record<string, unknown>;
      return { sessionId: String(r.session_id ?? ""), at: ms(r.signed_in_at), name: s(r.device_name), platform: s(r.platform), active: r.active === true };
    });
    return { devices, history };
  });
}

export const signOutDevice = (sessionId: string) =>
  cloudCall(async () => void unwrap(await supabase.rpc("duosages_sign_out_session", { p_session_id: sessionId })));

export async function signOutOtherDevices(): Promise<CloudResult<void>> {
  const { error } = await supabase.auth.signOut({ scope: "others" });
  return error ? err({ kind: "retryable", message: "That didn't work. Try again." }) : ok(undefined);
}

// ── Leaving ──────────────────────────────────────────────────────────────────

/** Deletes the account and, by cascade, everything stored under it on the server. */
export async function deleteAccount(): Promise<CloudResult<void>> {
  try {
    const res = await post("delete-account", { confirm: "DELETE" });
    if (res.ok) return ok(undefined);
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    const message = body.error || "We couldn't delete your account just now. Try again, or contact support.";
    return err(res.status === 401 || res.status === 403 ? { kind: "unauthorized", message } : res.status === 400 ? { kind: "rejected", message } : { kind: "retryable", message });
  } catch (e) {
    if (e instanceof CloudFailure) return err(e.error);
    return err({ kind: "retryable", message: "Couldn't reach the server. Check your connection and try again." });
  }
}

/** Confirm by typing the email signed in with (or DELETE for a hidden Apple address). */
export function deleteConfirmation(email: string): { phrase: string; isWord: boolean; instruction: string; placeholder: string; matches: (typed: string) => boolean } {
  const hidden = email.trim().split("@")[1]?.toLowerCase() === "privaterelay.appleid.com";
  const phrase = hidden ? "DELETE" : email;
  return {
    phrase,
    isWord: hidden,
    instruction: hidden ? `type ${phrase}` : `type the email address you signed in with: ${phrase}`,
    placeholder: hidden ? `Type ${phrase}` : "Type your email",
    matches: (typed) => phrase.trim() !== "" && typed.trim().toLowerCase() === phrase.trim().toLowerCase(),
  };
}

// ── Reporting what the Sages wrote ──────────────────────────────────────────

export type ReportReason = "harmful" | "inaccurate" | "inappropriate" | "other";

export function reportReply(r: { reason: ReportReason; replyText: string; note?: string; threadId?: string | null; turnId?: string | null; readingId?: string | null }) {
  return cloudCall(async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw new CloudFailure({ kind: "unauthorized", message: "Sign in first." });
    unwrap(
      await supabase.from("reply_reports").insert({
        user_id: data.user.id,
        thread_id: r.threadId ?? null,
        turn_id: r.turnId ?? null,
        reading_id: r.readingId ?? null,
        reason: r.reason,
        note: (r.note ?? "").trim().slice(0, 1000),
        reply_text: r.replyText.trim().slice(0, 12000),
        diagnostics: { platform: "Web" },
      }),
    );
  });
}
