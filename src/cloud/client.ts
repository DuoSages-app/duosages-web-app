// DuoSages Web — the one Supabase client. The only file that constructs one.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env.`);
  return value;
}

const url = required("VITE_SUPABASE_URL", import.meta.env.VITE_SUPABASE_URL);
const key = required("VITE_SUPABASE_KEY", import.meta.env.VITE_SUPABASE_KEY);

// A publishable key only. A service_role key in a browser bundle is a full database
// takeover for anyone who opens dev tools, so refuse to start with one.
if (!key.startsWith("sb_publishable_") && !key.startsWith("eyJ")) {
  throw new Error("VITE_SUPABASE_KEY must be the publishable key.");
}
if (key.startsWith("sb_secret_")) throw new Error("A secret key must never ship to a browser.");
if (!url.startsWith("https://") && !url.startsWith("http://localhost")) {
  throw new Error("VITE_SUPABASE_URL must be https.");
}

export const SUPABASE_URL = url;
export const SUPABASE_KEY = key;

export const supabase: SupabaseClient = createClient(url, key, {
  auth: {
    // PKCE: the redirect carries a one-time code, not tokens. A code in browser history
    // or a Referer header is useless without the verifier this tab holds.
    flowType: "pkce",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: "duosages.auth",
  },
  realtime: { params: { eventsPerSecond: 5 } },
  global: { headers: { "x-client-info": "duosages-web" } },
});
