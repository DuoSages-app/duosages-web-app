// DuoSages Web — the deck library, read from the same CDN the phones use (DeckRepository.kt).
//
// Everything is requested under this site's own /cdn/ path, which the host forwards to
// cdn.duosages.com (vite.config.ts in development, vercel.json in production). Same
// origin means no CORS on the bucket, and the CSP can stay at connect-src 'self'.
//
// The phones download a whole deck before using it; the web streams plates on demand and
// lets the browser's HTTP cache keep them (they are immutable, cached for a year).

import { observable } from "../state/observable";
import { DEFAULT_DECK_ID } from "../domain/models";

export const CDN = "/cdn";
export const DEFAULT_ICHING_DECK_ID = "iching_classical";

export interface DeckTheme {
  id: string;
  name: string;
  tagline: string;
  slug: string;
  dark: boolean;
  version: number;
  aliases: string[];
  cardCount: number;
  previewCodes: string[];
  premium: boolean;
  kind: "tarot" | "iching" | string;
}

export interface LookFor {
  label: string;
  meaning: string;
}

export interface CardInfo {
  code: string;
  name: string;
  stem: string;
  summary: string;
  lookFor: LookFor[];
}

const DEFAULT_PREVIEW = ["0", "II", "X", "XVII", "CUPS-01", "PENTACLES-10"];

/** Used before the manifest has ever been read: the same stand-in the phones use. */
export const PLACEHOLDER_DECK: DeckTheme = {
  id: DEFAULT_DECK_ID,
  name: "Art Nouveau Daydream",
  tagline: "Flowing lines and soft light; scarves become clouds, hair becomes rivers.",
  slug: "artnouveaudaydream",
  dark: false,
  version: 1,
  aliases: [],
  cardCount: 78,
  previewCodes: DEFAULT_PREVIEW,
  premium: false,
  kind: "tarot",
};

export const deckDir = (d: DeckTheme) => `decks/${d.slug}/v${d.version}`;
export const answersTo = (d: DeckTheme, id: string) => d.id === id || d.aliases.includes(id);

export const catalog = observable<DeckTheme[]>([PLACEHOLDER_DECK]);

type RemoteDeck = Partial<DeckTheme> & { id: string; slug: string; version: number; name: string; preview?: string[] };

function toTheme(r: RemoteDeck): DeckTheme {
  const kind = r.kind ?? "tarot";
  return {
    id: r.id,
    name: r.name,
    tagline: r.tagline ?? "",
    slug: r.slug,
    dark: r.dark ?? false,
    version: r.version,
    aliases: r.aliases ?? [],
    cardCount: r.cardCount ?? 78,
    previewCodes: r.preview?.length ? r.preview : kind === "iching" ? ["HEX-01", "HEX-30", "HEX-29", "HEX-11", "HEX-63", "HEX-64"] : DEFAULT_PREVIEW,
    premium: r.premium ?? (r.id !== DEFAULT_DECK_ID && r.id !== DEFAULT_ICHING_DECK_ID),
    kind,
  };
}

const MANIFEST_KEY = "duosages.manifest";
let manifestLoad: Promise<void> | null = null;

/** Reads manifest.json once per visit; the last copy is shown instantly meanwhile. */
export function loadCatalog(): Promise<void> {
  if (manifestLoad) return manifestLoad;
  try {
    const cached = localStorage.getItem(MANIFEST_KEY);
    if (cached) catalog.set((JSON.parse(cached) as RemoteDeck[]).map(toTheme));
  } catch {
    /* blocked storage: fall through to the network */
  }
  manifestLoad = fetch(`${CDN}/manifest.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((m: { decks?: RemoteDeck[] }) => {
      const decks = (m.decks ?? []).filter((d) => d.id && d.slug && d.version);
      if (decks.length === 0) return;
      catalog.set(decks.map(toTheme));
      try {
        localStorage.setItem(MANIFEST_KEY, JSON.stringify(decks));
      } catch {
        /* see above */
      }
    })
    .catch((e) => {
      manifestLoad = null; // try again next time it is asked for
      console.warn("DuoSages decks: manifest unavailable", e);
    });
  return manifestLoad;
}

/** The tarot deck a cast uses: the seeker's choice when it exists, else the default. */
export function tarotDeckFor(deckId: string): DeckTheme {
  const decks = catalog.get().filter((d) => d.kind !== "iching");
  return (
    decks.find((d) => answersTo(d, deckId)) ??
    decks.find((d) => d.id === DEFAULT_DECK_ID) ??
    PLACEHOLDER_DECK
  );
}

// ── deck.json: card names, plate stems, and the card text the oracle is given ──

const deckFiles = new Map<string, Promise<Map<string, CardInfo>>>();

export function deckCards(deck: DeckTheme): Promise<Map<string, CardInfo>> {
  const key = deckDir(deck);
  let p = deckFiles.get(key);
  if (!p) {
    p = fetch(`${CDN}/${key}/deck.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((file: { cards?: Partial<CardInfo>[] }) => {
        const map = new Map<string, CardInfo>();
        for (const c of file.cards ?? []) {
          if (!c.code || !c.stem) continue;
          map.set(c.code, {
            code: c.code,
            name: c.name ?? "",
            stem: c.stem,
            summary: c.summary ?? "",
            lookFor: Array.isArray(c.lookFor) ? c.lookFor.filter((l) => l && l.label) : [],
          });
        }
        return map;
      });
    p.catch(() => deckFiles.delete(key));
    deckFiles.set(key, p);
  }
  return p;
}

export type PlateTier = "thumb" | "card" | "full";

export function plateUrl(deck: DeckTheme, stem: string, tier: PlateTier): string {
  return `${CDN}/${deckDir(deck)}/${tier}/${stem}.jpg`;
}

/** Starts fetching plates the seeker is about to see, so a flip never waits on the network. */
export function prefetchPlates(urls: string[]) {
  for (const url of urls) {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
  }
}

// ── I Ching decks (DeckModels.kt resolveIChingDeck) ──────────────────────────

/** The setting that means "the drawn six lines, chosen on purpose". */
export const ICHING_DRAWN_LINES = "drawn";

/**
 * The I Ching deck the hexagrams wear, or null for the drawn figure. Nothing chosen is the
 * free default (Classical); "drawn" is the figure; a deck that has left the catalog falls
 * back to the default. With [mayOpen], a deck this account may not use also falls back.
 */
export function resolveIChingDeck(chosenId: string | null | undefined, decks: DeckTheme[], mayOpen?: (d: DeckTheme) => boolean): DeckTheme | null {
  if (chosenId === ICHING_DRAWN_LINES) return null;
  const iching = decks.filter((d) => d.kind === "iching");
  const fallback = iching.find((d) => d.id === DEFAULT_ICHING_DECK_ID) ?? null;
  const chosen = chosenId ? iching.find((d) => d.id === chosenId || d.aliases.includes(chosenId)) : undefined;
  if (chosen && (!mayOpen || mayOpen(chosen))) return chosen;
  return fallback;
}

/**
 * The I Ching deck a reading's hexagrams are shown in (rememberIChingDeck): the deck it was
 * cast with, or, for a reading that names none (cast before I Ching decks, or whose deck
 * has left the catalog), the deck chosen now ([chosen], null when the drawn lines are).
 */
export function readingIChingDeck(ichingDeckId: string, decks: DeckTheme[], chosen: DeckTheme | null): DeckTheme | null {
  const own = ichingDeckId ? decks.find((d) => d.kind === "iching" && (d.id === ichingDeckId || d.aliases.includes(ichingDeckId))) : undefined;
  return own ?? chosen;
}

export const hexagramStem = (n: number) => `Hexagram_${String(n).padStart(2, "0")}`;

