// parseSpreadSuggestion (OraclePort.kt): the spread the Sages suggest, accepted only when
// it names a spread that may be suggested, gives a reason, and for Two Paths names both.

import { SPREADS } from "../data/spreads";
import type { SpreadSuggestion } from "../domain/castCue";

export function spreadSuggestionFromWire(raw: unknown): SpreadSuggestion | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const field = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim() : "");
  const spread = SPREADS.find((s) => s.id === field("id") && s.autoEligible);
  const reason = field("reason");
  if (!spread || !reason) return null;
  if (spread.id !== "two_paths") return { spreadId: spread.id, reason };
  const options = Array.isArray(o.options)
    ? o.options.flatMap((x) => (typeof x === "string" ? [x.trim()] : []))
    : [field("optionA"), field("optionB")];
  return options.length === 2 && options.every(Boolean) ? { spreadId: spread.id, reason, options } : null;
}
