// DuoSages Web — support conversations, notices and feedback (SupabaseSupport, SupabaseInbox,
// SupabaseFeedback). Plain rows under the account's own row-level security.

import { supabase } from "./client";
import { cloudCall, unwrap, CloudFailure } from "./errors";
import { WEB_APP_VERSION } from "./account";
import { entitlement } from "../state/entitlement";

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new CloudFailure({ kind: "unauthorized", message: "Sign in to contact support." });
  return data.user.id;
}

/** What support sees with a message so they don't have to ask. Nothing from readings. */
export function diagnostics() {
  const e = entitlement.get();
  return {
    platform: "Web",
    app_version: WEB_APP_VERSION,
    membership: e.membership,
    plus_status: e.plusStatus,
    billing_problem: e.billingProblem,
    purchased_readings: e.purchasedReadings,
    bonus_readings: e.bonusReadings,
    captured_at: new Date().toISOString(),
  };
}

// ── Support ──────────────────────────────────────────────────────────────────

export const SUPPORT_CATEGORIES = [
  { wire: "billing", label: "Payments & billing" },
  { wire: "account", label: "My account" },
  { wire: "reading", label: "A reading" },
  { wire: "bug", label: "Something's broken" },
  { wire: "other", label: "Something else" },
] as const;

export const SUPPORT_STATUS: Record<string, string> = {
  open: "Open",
  pending: "Our team is on it",
  awaiting_reply: "Our team has replied",
  resolved: "Sorted together",
  closed: "Closed",
};

export interface SupportTicket {
  id: string;
  subject: string;
  category: string;
  status: string;
  lastMessageAt: string;
  hasUnread: boolean;
  createdAt: string;
  lastAuthor: string | null;
  lastBody: string | null;
}
export interface SupportMessage {
  id: string;
  ticketId: string;
  author: string;
  body: string;
  createdAt: string;
}

const ticket = (r: Record<string, unknown>): SupportTicket => ({
  id: String(r.id ?? ""),
  subject: String(r.subject ?? ""),
  category: String(r.category ?? "other"),
  status: String(r.status ?? "open"),
  lastMessageAt: String(r.last_message_at ?? ""),
  hasUnread: r.has_unread === true,
  createdAt: String(r.created_at ?? ""),
  lastAuthor: typeof r.last_author === "string" ? r.last_author : null,
  lastBody: typeof r.last_body === "string" ? r.last_body : null,
});
const message = (r: Record<string, unknown>): SupportMessage => ({
  id: String(r.id ?? ""),
  ticketId: String(r.ticket_id ?? ""),
  author: String(r.author ?? "user"),
  body: String(r.body ?? ""),
  createdAt: String(r.created_at ?? ""),
});

export const tickets = () =>
  cloudCall(async () =>
    (unwrap(await supabase.from("support_ticket_list").select("*").order("last_message_at", { ascending: false })) as Record<string, unknown>[]).map(ticket),
  );

export const messages = (ticketId: string) =>
  cloudCall(async () =>
    (unwrap(await supabase.from("support_messages").select("*").eq("ticket_id", ticketId).order("created_at", { ascending: true })) as Record<string, unknown>[]).map(message),
  );

export function openTicket(subject: string, category: string, body: string) {
  return cloudCall(async () => {
    const user_id = await uid();
    const t = unwrap(
      await supabase
        .from("support_tickets")
        .insert({ user_id, subject: subject.trim().slice(0, 140), category, diagnostics: diagnostics() })
        .select("*")
        .single(),
    ) as Record<string, unknown>;
    unwrap(await supabase.from("support_messages").insert({ ticket_id: t.id, user_id, author: "user", body: body.trim().slice(0, 8000) }));
    return ticket(t);
  });
}

export function replyToTicket(ticketId: string, body: string) {
  return cloudCall(async () => {
    const user_id = await uid();
    return message(
      unwrap(
        await supabase.from("support_messages").insert({ ticket_id: ticketId, user_id, author: "user", body: body.trim().slice(0, 8000) }).select("*").single(),
      ) as Record<string, unknown>,
    );
  });
}

export const markTicketSeen = (id: string) =>
  cloudCall(async () => void unwrap(await supabase.from("support_tickets").update({ has_unread: false }).eq("id", id)));

/** Rings when support writes, so an open conversation updates by itself. Returns a stop. */
export function watchSupport(userId: string, onChange: () => void): () => void {
  const ch = supabase
    .channel(`duosages:support:${userId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "support_messages", filter: `user_id=eq.${userId}` }, () => onChange())
    .subscribe();
  return () => void supabase.removeChannel(ch);
}

// ── Notices ──────────────────────────────────────────────────────────────────

export interface AppNotice {
  id: string;
  category: string;
  title: string;
  body: string;
  severity: string;
  /** "support_ticket:<id>", "support", "subscription", "payment_methods", "billing" or "". */
  action: string;
  readAt: string | null;
  createdAt: string;
}

export const notices = (limit = 50) =>
  cloudCall(async () =>
    (unwrap(await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(limit)) as Record<string, unknown>[]).map(
      (r): AppNotice => ({
        id: String(r.id ?? ""),
        category: String(r.category ?? "product"),
        title: String(r.title ?? ""),
        body: String(r.body ?? ""),
        severity: String(r.severity ?? "info"),
        action: String(r.action ?? ""),
        readAt: typeof r.read_at === "string" && r.read_at ? r.read_at : null,
        createdAt: String(r.created_at ?? ""),
      }),
    ),
  );

export const markNoticeRead = (id: string) =>
  cloudCall(async () => void unwrap(await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null)));
export const markAllNoticesRead = () =>
  cloudCall(async () => void unwrap(await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null)));

// ── Feedback ─────────────────────────────────────────────────────────────────

export const FEEDBACK_AREAS = [
  { key: "app", column: "rating_app", label: "The app overall", hint: "How it feels to use" },
  { key: "readings", column: "rating_readings", label: "The readings", hint: "What the Sages tell you" },
  { key: "session", column: "rating_session", label: "The session", hint: "Asking, drawing, sitting with it" },
  { key: "cards", column: "rating_cards", label: "The cards", hint: "The art and the deck" },
  { key: "daily_draw", column: "rating_daily_draw", label: "The daily draw", hint: "Your one card each morning" },
  { key: "rituals", column: "rating_rituals", label: "The rituals", hint: "The practices around a reading" },
] as const;

export const STAR_WORDS = ["", "Not for me yet", "Could be better", "Pretty good", "I like it", "I love it"];

export interface Feedback {
  id: string;
  ratings: Record<string, number>;
  body: string;
  suggestions: string;
  status: string;
  hasUnread: boolean;
  createdAt: string;
}
export interface FeedbackReply {
  id: string;
  feedbackId: string;
  parentId: string | null;
  author: string;
  body: string;
  createdAt: string;
}

const feedback = (r: Record<string, unknown>): Feedback => {
  const ratings: Record<string, number> = {};
  for (const a of FEEDBACK_AREAS) if (typeof r[a.column] === "number") ratings[a.key] = r[a.column] as number;
  return {
    id: String(r.id ?? ""),
    ratings,
    body: String(r.body ?? ""),
    suggestions: String(r.suggestions ?? ""),
    status: String(r.status ?? "new"),
    hasUnread: r.has_unread === true,
    createdAt: String(r.created_at ?? ""),
  };
};
const fbReply = (r: Record<string, unknown>): FeedbackReply => ({
  id: String(r.id ?? ""),
  feedbackId: String(r.feedback_id ?? ""),
  parentId: typeof r.parent_id === "string" ? r.parent_id : null,
  author: String(r.author ?? "user"),
  body: String(r.body ?? ""),
  createdAt: String(r.created_at ?? ""),
});

export const myFeedback = () =>
  cloudCall(async () => (unwrap(await supabase.from("feedback").select("*").order("created_at", { ascending: false })) as Record<string, unknown>[]).map(feedback));

export const feedbackReplies = (id: string) =>
  cloudCall(async () =>
    (unwrap(await supabase.from("feedback_replies").select("*").eq("feedback_id", id).order("created_at", { ascending: true })) as Record<string, unknown>[]).map(fbReply),
  );

export function submitFeedback(ratings: Record<string, number>, body: string, suggestions: string) {
  return cloudCall(async () => {
    const row: Record<string, unknown> = { user_id: await uid(), body: body.trim().slice(0, 8000), suggestions: suggestions.trim().slice(0, 8000), diagnostics: diagnostics() };
    for (const a of FEEDBACK_AREAS) row[a.column] = ratings[a.key] ?? null;
    return feedback(unwrap(await supabase.from("feedback").insert(row).select("*").single()) as Record<string, unknown>);
  });
}

export function replyToFeedback(feedbackId: string, parentId: string | null, body: string) {
  return cloudCall(async () =>
    fbReply(
      unwrap(
        await supabase
          .from("feedback_replies")
          .insert({ feedback_id: feedbackId, user_id: await uid(), parent_id: parentId, author: "user", body: body.trim().slice(0, 8000) })
          .select("*")
          .single(),
      ) as Record<string, unknown>,
    ),
  );
}

export const markFeedbackSeen = (id: string) =>
  cloudCall(async () => void unwrap(await supabase.from("feedback").update({ has_unread: false }).eq("id", id)));
