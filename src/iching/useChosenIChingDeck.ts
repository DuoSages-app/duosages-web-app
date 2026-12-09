// DuoSages Web — the I Ching deck chosen now (AppStore.activeIChingDeck): the setting,
// resolved against the catalog and what this account may open. Null for the drawn lines.

import { catalog, resolveIChingDeck, type DeckTheme } from "../decks/decks";
import { settings } from "../state/app";
import { entitlement, opensDeck } from "../state/entitlement";
import { useObservable } from "../state/observable";

export function useChosenIChingDeck(): DeckTheme | null {
  const id = useObservable(settings.value, (v) => v.ichingDeckId);
  const decks = useObservable(catalog);
  const e = useObservable(entitlement);
  return resolveIChingDeck(id, decks, (d) => opensDeck(e, d));
}
