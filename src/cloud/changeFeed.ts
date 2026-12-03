// DuoSages Web — the realtime doorbell (the twin of SupabaseChangeFeed.kt).
//
// An event carries no payload on purpose: it only means "go and pull". Applying the row
// from the socket would lose it for good if a frame dropped during a reconnect; pulling
// turns a missed event into a little latency instead of missing data.

import { supabase } from "./client";

const TABLES = ["readings", "app_settings", "profiles", "daily_draws"];

/** Calls `onChange` for every server-side change to this user's rows. Returns a stop. */
export function watchChanges(userId: string, onChange: () => void): () => void {
  const channel = supabase.channel(`duosages:${userId}`);
  for (const table of TABLES) {
    channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `user_id=eq.${userId}` }, () =>
      onChange(),
    );
  }
  channel.subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}
