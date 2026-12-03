// DuoSages Web — the call to the `oracle` edge function (ServerOracle.kt + OracleErrors.kt).
//
// The function holds the model key, the prompts and the entitlement gate; the browser
// only ever sends the seeker's words and the cast, with their own session token. Nothing
// here can reach the model directly, so nothing here can bypass metering.

import { accessToken } from "./auth";
import { SUPABASE_KEY, SUPABASE_URL } from "./client";
import { localDayKey } from "../domain/dates";
import { observable, until } from "../state/observable";

export const MSG_WENT_WRONG = "Something went wrong. Please try again after some time.";
export const MSG_HIGH_DEMAND = "We're experiencing high demand right now. Please try again in a moment.";
export const MSG_OFFLINE = "Couldn't reach the Sages. Check your connection and try again.";
export const SIGN_IN_TO_READ = "Sign in to receive a reading.";

/** Any failure a person should read. `message` is always safe to show. */
export class OracleError extends Error {
  constructor(
    message: string,
    readonly kind: "failed" | "signIn" | "paywall" | "declined" = "failed",
    readonly reason = "",
  ) {
    super(message);
  }
}

class Transient extends Error {
  constructor(
    readonly status: number,
    readonly networkLevel = false,
  ) {
    super(`transient oracle failure (${status})`);
  }
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const TIMEOUT_MS = 180_000;
const endpoint = `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/oracle`;

export type Json = Record<string, unknown>;

async function callOnce(token: string, body: Json, signal?: AbortSignal): Promise<Json> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_KEY,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      // Never let a reading request be cached or carry cookies.
      cache: "no-store",
      credentials: "omit",
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Transient(0, true);
  }
  let payload: Json;
  try {
    payload = (await response.json()) as Json;
  } catch {
    throw new Transient(response.ok ? 0 : response.status);
  }
  if (!response.ok) {
    if (RETRYABLE.has(response.status)) throw new Transient(response.status);
    const message = typeof payload.error === "string" && payload.error.trim() ? payload.error : MSG_WENT_WRONG;
    if (response.status === 402) throw new OracleError(message, "paywall", String(payload.reason || "paywall"));
    if (response.status === 401) throw new OracleError(message, "signIn");
    throw new OracleError(message);
  }
  return payload;
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });

/** Three attempts on a network blip, 429 or 5xx; anything else is an answer. */
export async function callOracle(op: string, fields: Json, signal?: AbortSignal): Promise<Json> {
  await ensureConsent();
  const token = await accessToken();
  if (!token) throw new OracleError(SIGN_IN_TO_READ, "signIn");
  const body = { op, localDate: localDayKey(), ...fields };
  let last: Transient | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await callOnce(token, body, signal);
    } catch (e) {
      if (!(e instanceof Transient)) throw e;
      last = e;
      if (attempt < 2) await wait(attempt === 0 ? 800 : 2000, signal);
    }
  }
  throw new OracleError(
    last?.networkLevel ? MSG_OFFLINE : last?.status === 429 || last?.status === 503 ? MSG_HIGH_DEMAND : MSG_WENT_WRONG,
  );
}

// ── Consent (state/AiConsent.kt) ─────────────────────────────────────────────
//
// Asked once, before anything the seeker typed leaves for the model provider. The web
// always asks: there is no store review deciding it for us, and it is the honest default.

export const AI_CONSENT_TITLE = "Before the Sages answer";
export const AI_CONSENT_BODY =
  "To write your readings and replies, DuoSages sends what you type to trusted AI service providers.";
export const AI_CONSENT_DECLINED =
  "Nothing was sent. The Sages can answer once you allow DuoSages to send what you type to trusted AI service providers. You'll be asked again next time.";

const CONSENT_KEY = "duosages.aiConsent";

function storedConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === "yes";
  } catch {
    return false;
  }
}

/** null: nobody is asking. "asking": the dialog is up. */
export const consentPrompt = observable<null | "asking">(null);
const answers = observable<null | boolean>(null);

export async function ensureConsent(): Promise<void> {
  if (storedConsent()) return;
  answers.set(null);
  consentPrompt.set("asking");
  const allowed = await until(answers, (a) => a !== null);
  if (!allowed) throw new OracleError(AI_CONSENT_DECLINED, "declined");
}

export function answerConsent(allow: boolean) {
  if (allow) {
    try {
      localStorage.setItem(CONSENT_KEY, "yes");
    } catch {
      /* the answer still holds for this visit */
    }
  }
  consentPrompt.set(null);
  answers.set(allow);
}

export const str = (o: Json, key: string): string => (typeof o[key] === "string" ? (o[key] as string) : "");
export const int = (o: Json, key: string): number | null =>
  typeof o[key] === "number" && Number.isInteger(o[key]) ? (o[key] as number) : null;
