// DuoSages Web — what this account may use (Entitlement in domain/Billing.kt).
//
// Read from the server (duosages_entitlement), never decided here: Plus, the decks a
// person owns, their monthly Plus deck selections. The web sells nothing; whatever was
// bought on a phone applies here the moment the account signs in.

import { observable } from "./observable";
import { authState } from "../cloud/auth";
import { userOf } from "../cloud/types";
import { supabase } from "../cloud/client";
import { localDayKey } from "../domain/dates";
import { DEFAULT_DECK_ID } from "../domain/models";
import { DEFAULT_ICHING_DECK_ID, type DeckTheme } from "../decks/decks";

export interface Entitlement {
  membership: "plus" | "free";
  plusStatus: string;
  plusExpiry: string | null;
  cancelAtPeriodEnd: boolean;
  plusPlatform: string | null;
  dailyFreeDate: string | null;
  dailyFreeUsed: boolean;
  purchasedReadings: number;
  bonusReadings: number;
  premiumDecks: boolean;
  journalAccess: boolean;
  enhancedMemory: boolean;
  billingProblem: boolean;
  billingProblemMessage: string;
  /** Null on accounts from before per-deck Plus: then premiumDecks decides. */
  plusDecks: string[] | null;
  ownedDecks: string[];
  deckCredits: number;
  deckSelections: number;
  nextDeckSelectionAt: string | null;
}

export const FREE: Entitlement = {
  membership: "free",
  plusStatus: "none",
  plusExpiry: null,
  cancelAtPeriodEnd: false,
  plusPlatform: null,
  dailyFreeDate: null,
  dailyFreeUsed: false,
  purchasedReadings: 0,
  bonusReadings: 0,
  premiumDecks: false,
  journalAccess: false,
  enhancedMemory: false,
  billingProblem: false,
  billingProblemMessage: "",
  plusDecks: null,
  ownedDecks: [],
  deckCredits: 0,
  deckSelections: 0,
  nextDeckSelectionAt: null,
};

export const entitlement = observable<Entitlement>(FREE);
/** False until the first answer from the server: screens hold their locks quietly till then. */
export const entitlementKnown = observable(false);

const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function fromRow(o: Record<string, unknown>): Entitlement {
  return {
    membership: String(o.membership_type ?? "free").toLowerCase() === "plus" ? "plus" : "free",
    plusStatus: String(o.plus_status ?? "none"),
    plusExpiry: str(o.plus_expiry_date),
    cancelAtPeriodEnd: o.cancel_at_period_end === true,
    plusPlatform: str(o.plus_platform),
    dailyFreeDate: str(o.daily_free_reading_date),
    dailyFreeUsed: o.daily_free_reading_used === true,
    purchasedReadings: num(o.purchased_reading_balance),
    bonusReadings: num(o.bonus_reading_balance),
    premiumDecks: o.premium_decks === true,
    journalAccess: o.journal_access === true,
    enhancedMemory: o.enhanced_memory === true,
    billingProblem: o.billing_problem === true,
    billingProblemMessage: str(o.billing_problem_message) ?? "",
    plusDecks: Array.isArray(o.plus_decks) ? strings(o.plus_decks) : null,
    ownedDecks: strings(o.owned_decks),
    deckCredits: num(o.deck_credits),
    deckSelections: num(o.deck_selections),
    nextDeckSelectionAt: str(o.next_deck_selection_at),
  };
}

let inFlight: Promise<void> | null = null;

export function refreshEntitlement(): Promise<void> {
  if (!userOf(authState.get())) {
    entitlement.set(FREE);
    entitlementKnown.set(true);
    return Promise.resolve();
  }
  inFlight ??= (async () => {
    try {
      const { data, error } = await supabase.rpc("duosages_entitlement", { p_local_date: localDayKey() });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (row && typeof row === "object") entitlement.set(fromRow(row as Record<string, unknown>));
      entitlementKnown.set(true);
    } catch (e) {
      console.warn("DuoSages entitlement unavailable", e);
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

let started = false;
/** Keeps the entitlement current: on sign-in, and whenever the tab comes back. */
export function startEntitlement() {
  if (started) return;
  started = true;
  let last: string | null = null;
  const onAuth = () => {
    const id = userOf(authState.get())?.id ?? null;
    if (id === last) return;
    last = id;
    entitlementKnown.set(false);
    void refreshEntitlement();
  };
  authState.subscribe(onAuth);
  onAuth();
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void refreshEntitlement());
}

// ── Rules (Entitlement.opensDeck and friends) ────────────────────────────────

export const isPlus = (e: Entitlement) => e.membership === "plus";

export function opensDeck(e: Entitlement, deck: DeckTheme): boolean {
  if (!deck.premium) return true;
  if (deck.kind === "iching") return deck.id === DEFAULT_ICHING_DECK_ID || e.ownedDecks.includes(deck.id);
  return e.ownedDecks.includes(deck.id) || (e.plusDecks ? isPlus(e) && e.plusDecks.includes(deck.id) : e.premiumDecks);
}

export const deckInPlus = (e: Entitlement, deck: DeckTheme) => deck.kind !== "iching" && !!e.plusDecks?.includes(deck.id);

export function dailyFreeAvailable(e: Entitlement, today = localDayKey()) {
  return !e.dailyFreeUsed || e.dailyFreeDate !== today;
}

/** The deck a cast actually uses: the chosen one if this account may, else the default. */
export function usableDeckId(e: Entitlement, chosen: DeckTheme, fallback = DEFAULT_DECK_ID): string {
  return opensDeck(e, chosen) ? chosen.id : fallback;
}

// ── Plus deck selections and credits (not purchases: they spend what is owned) ──

async function deckRpc(fn: string, args: Record<string, string>): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    const o = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    if (o?.ok === true) {
      await refreshEntitlement();
      return null;
    }
    return typeof o?.message === "string" && o.message ? o.message : "That didn't work. Try again.";
  } catch (e) {
    console.warn("DuoSages deck", fn, e);
    return "That didn't work. Try again.";
  }
}

export const selectPlusDeck = (deckId: string, kind: string) => deckRpc("duosages_select_deck", { p_deck_id: deckId, p_kind: kind });
export const spendDeckCredit = (deckId: string) => deckRpc("duosages_spend_deck_credit", { p_deck_id: deckId });
