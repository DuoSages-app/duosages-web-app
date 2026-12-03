// DuoSages Web — the 64-hexagram I Ching dataset, value for value with data/IChing.kt,
// plus the cast shape and the coin rules from domain/Casting.kt.
//
// Line encoding (bottom-to-top): 6 = old yin, 7 = young yang, 8 = young yin, 9 = old yang.
// The identity of a hexagram depends only on yin/yang: {6,8} = yin, {7,9} = yang.

export interface HexagramData {
  readonly number: number;
  readonly name: string;
  readonly meta: string;
  /** Canonical young pattern, bottom-to-top (7 = yang, 8 = yin). */
  readonly lines: readonly number[];
}

export type TrigramName = "Qian" | "Dui" | "Li" | "Zhen" | "Xun" | "Kan" | "Gen" | "Kun";

// Trigram bits, bottom-to-top (1 = yang, 0 = yin).
const TRIGRAM_BITS: Readonly<Record<TrigramName, string>> = {
  Qian: "111", // heaven
  Dui: "110", // lake
  Li: "101", // fire
  Zhen: "100", // thunder
  Xun: "011", // wind
  Kan: "010", // water
  Gen: "001", // mountain
  Kun: "000", // earth
};

/**
 * One of the eight trigrams, with the image and attribute the Shuogua (the Eighth Wing)
 * assigns it. Structural, not interpretive: a hexagram *is* two trigrams, and water over
 * fire is a different statement from fire over water, whatever the hexagram is called.
 */
export interface Trigram {
  readonly name: string;
  readonly chinese: string;
  /** The natural image: heaven, lake, fire, thunder, wind, water, mountain, earth. */
  readonly image: string;
  /** The attribute: what the trigram *does*. */
  readonly attribute: string;
}

export const TRIGRAMS: Readonly<Record<TrigramName, Trigram>> = {
  Qian: { name: "Qian", chinese: "乾", image: "heaven", attribute: "the creative, strong, initiating" },
  Dui: { name: "Dui", chinese: "兌", image: "lake", attribute: "the joyous, open, pleasing" },
  Li: { name: "Li", chinese: "離", image: "fire", attribute: "the clinging, radiant, giving light" },
  Zhen: { name: "Zhen", chinese: "震", image: "thunder", attribute: "the arousing, sudden movement, shock" },
  Xun: { name: "Xun", chinese: "巽", image: "wind and wood", attribute: "the gentle, penetrating, gradual" },
  Kan: { name: "Kan", chinese: "坎", image: "water", attribute: "the abysmal, danger, what flows on regardless" },
  Gen: { name: "Gen", chinese: "艮", image: "mountain", attribute: "keeping still, stopping, the boundary" },
  Kun: { name: "Kun", chinese: "坤", image: "earth", attribute: "the receptive, yielding, sustaining" },
};

const TRIGRAM_NAMES = Object.keys(TRIGRAM_BITS) as TrigramName[];

const TRIGRAM_BY_BITS: ReadonlyMap<string, Trigram> = new Map(
  TRIGRAM_NAMES.map((name) => [TRIGRAM_BITS[name], TRIGRAMS[name]] as const),
);

const isYangValue = (v: number): boolean => v === 7 || v === 9;

function bitsOf(lines: readonly number[]): string {
  return lines.map((v) => (isYangValue(v) ? "1" : "0")).join("");
}

/** The lower (inner) trigram: lines 1-3, the situation's inside. */
export function lowerTrigram(lines: readonly number[]): Trigram {
  return TRIGRAM_BY_BITS.get(bitsOf(lines.slice(0, 3))) ?? TRIGRAMS.Qian;
}

/** The upper (outer) trigram: lines 4-6, how it meets the world. */
export function upperTrigram(lines: readonly number[]): Trigram {
  return TRIGRAM_BY_BITS.get(bitsOf(lines.slice(3))) ?? TRIGRAMS.Qian;
}

/**
 * The nuclear hexagram (互卦 hu gua): lines 2-3-4 below, 3-4-5 above. Zhu Xi put this in
 * the Zhouyi Benyi as the situation's hidden interior. Derived, not tabulated.
 */
export function nuclearLines(lines: readonly number[]): number[] {
  if (lines.length < 6) return [...lines];
  const young = lines.map((v) => (isYangValue(v) ? 7 : 8));
  const at = (i: number): number => young[i] ?? 8;
  return [at(1), at(2), at(3), at(2), at(3), at(4)];
}

// number -> [upper trigram, lower trigram, name, meta]
const COMPOSITION: ReadonlyArray<readonly [number, TrigramName, TrigramName, string, string]> = [
  [1, "Qian", "Qian", "Qián · The Creative", "INITIATIVE · PRIMAL FORCE"],
  [2, "Kun", "Kun", "Kūn · The Receptive", "YIELDING · DEVOTED GROUND"],
  [3, "Kan", "Zhen", "Zhūn · Difficulty at the Beginning", "SPROUTING · STRUGGLE"],
  [4, "Gen", "Kan", "Méng · Youthful Folly", "INEXPERIENCE · LEARNING"],
  [5, "Kan", "Qian", "Xū · Waiting", "PATIENCE · NOURISHMENT"],
  [6, "Qian", "Kan", "Sòng · Conflict", "TENSION · CAUTION"],
  [7, "Kun", "Kan", "Shī · The Army", "DISCIPLINE · LEADERSHIP"],
  [8, "Kan", "Kun", "Bǐ · Holding Together", "UNION · ALLIANCE"],
  [9, "Xun", "Qian", "Xiǎo Chù · Small Taming", "RESTRAINT · GATHERING"],
  [10, "Qian", "Dui", "Lǚ · Treading", "CONDUCT · CARE"],
  [11, "Kun", "Qian", "Tài · Peace", "FLOW · COMMUNION"],
  [12, "Qian", "Kun", "Pǐ · Standstill", "STAGNATION · OBSTRUCTION"],
  [13, "Qian", "Li", "Tóng Rén · Fellowship", "COMMUNITY · OPENNESS"],
  [14, "Li", "Qian", "Dà Yǒu · Great Possession", "ABUNDANCE · CLARITY"],
  [15, "Kun", "Gen", "Qiān · Modesty", "HUMILITY · BALANCE"],
  [16, "Zhen", "Kun", "Yù · Enthusiasm", "MOMENTUM · READINESS"],
  [17, "Dui", "Zhen", "Suí · Following", "ADAPTATION · ACCORD"],
  [18, "Gen", "Xun", "Gǔ · Work on the Decayed", "REPAIR · RENEWAL"],
  [19, "Kun", "Dui", "Lín · Approach", "ADVANCE · ATTENTION"],
  [20, "Xun", "Kun", "Guān · Contemplation", "OBSERVATION · INSIGHT"],
  [21, "Li", "Zhen", "Shì Kè · Biting Through", "RESOLVE · JUSTICE"],
  [22, "Gen", "Li", "Bì · Grace", "FORM · ADORNMENT"],
  [23, "Gen", "Kun", "Bō · Splitting Apart", "EROSION · DECLINE"],
  [24, "Kun", "Zhen", "Fù · Return", "TURNING POINT · RECOVERY"],
  [25, "Qian", "Zhen", "Wú Wàng · Innocence", "SPONTANEITY · TRUTH"],
  [26, "Gen", "Qian", "Dà Chù · Great Taming", "RESTRAINT · POTENTIAL"],
  [27, "Gen", "Zhen", "Yí · Nourishment", "CARE · SUSTENANCE"],
  [28, "Dui", "Xun", "Dà Guò · Great Preponderance", "EXCESS · CRITICAL MASS"],
  [29, "Kan", "Kan", "Kǎn · The Abysmal Water", "DEPTH · DANGER · TRUTH"],
  [30, "Li", "Li", "Lí · The Clinging Fire", "RADIANCE · DEPENDENCE"],
  [31, "Dui", "Gen", "Xián · Influence", "ATTRACTION · RESPONSE"],
  [32, "Zhen", "Xun", "Héng · Duration", "CONSTANCY · ENDURANCE"],
  [33, "Qian", "Gen", "Dùn · Retreat", "WITHDRAWAL · STRATEGY"],
  [34, "Zhen", "Qian", "Dà Zhuàng · Great Power", "STRENGTH · RESTRAINT"],
  [35, "Li", "Kun", "Jìn · Progress", "ADVANCE · RECOGNITION"],
  [36, "Kun", "Li", "Míng Yí · Darkening of the Light", "CONCEALMENT · ENDURANCE"],
  [37, "Xun", "Li", "Jiā Rén · The Family", "ORDER · BELONGING"],
  [38, "Li", "Dui", "Kuí · Opposition", "DIVERGENCE · TENSION"],
  [39, "Kan", "Gen", "Jiǎn · Obstruction", "OBSTACLE · REGROUPING"],
  [40, "Zhen", "Kan", "Xiè · Deliverance", "RELEASE · RELIEF"],
  [41, "Gen", "Dui", "Sǔn · Decrease", "SACRIFICE · SIMPLIFICATION"],
  [42, "Xun", "Zhen", "Yì · Increase", "EXPANSION · GENEROSITY"],
  [43, "Dui", "Qian", "Guài · Breakthrough", "RESOLUTION · DECISION"],
  [44, "Qian", "Xun", "Gòu · Coming to Meet", "ENCOUNTER · TEMPTATION"],
  [45, "Dui", "Kun", "Cuì · Gathering Together", "ASSEMBLY · FOCUS"],
  [46, "Kun", "Xun", "Shēng · Pushing Upward", "ASCENT · EFFORT"],
  [47, "Dui", "Kan", "Kùn · Oppression", "EXHAUSTION · CONFINEMENT"],
  [48, "Kan", "Xun", "Jǐng · The Well", "SOURCE · CONSTANCY"],
  [49, "Dui", "Li", "Gé · Revolution", "CHANGE · MOLTING"],
  [50, "Li", "Xun", "Dǐng · The Cauldron", "TRANSFORMATION · NOURISHMENT"],
  [51, "Zhen", "Zhen", "Zhèn · The Arousing Thunder", "SHOCK · AWAKENING"],
  [52, "Gen", "Gen", "Gèn · Keeping Still", "STILLNESS · MOUNTAIN"],
  [53, "Xun", "Gen", "Jiàn · Development", "GRADUAL PROGRESS · PATIENCE"],
  [54, "Zhen", "Dui", "Guī Mèi · The Marrying Maiden", "SUBORDINATION · TRANSITION"],
  [55, "Zhen", "Li", "Fēng · Abundance", "FULLNESS · ZENITH"],
  [56, "Li", "Gen", "Lǚ · The Wanderer", "TRANSIENCE · CAUTION"],
  [57, "Xun", "Xun", "Xùn · The Gentle Wind", "PENETRATION · INFLUENCE"],
  [58, "Dui", "Dui", "Duì · The Joyous Lake", "JOY · OPENNESS"],
  [59, "Xun", "Kan", "Huàn · Dispersion", "DISSOLUTION · RELEASE"],
  [60, "Kan", "Dui", "Jié · Limitation", "BOUNDARY · MEASURE"],
  [61, "Xun", "Dui", "Zhōng Fú · Inner Truth", "SINCERITY · TRUST"],
  [62, "Zhen", "Gen", "Xiǎo Guò · Small Preponderance", "CARE · MODESTY"],
  [63, "Kan", "Li", "Jì Jì · After Completion", "ORDER · VIGILANCE"],
  [64, "Li", "Kan", "Wèi Jì · Before Completion", "TRANSITION · THRESHOLD"],
];

/** All 64 hexagrams in King Wen order. */
export const HEXAGRAMS: readonly HexagramData[] = COMPOSITION.map(([number, upper, lower, name, meta]) => {
  const key = TRIGRAM_BITS[lower] + TRIGRAM_BITS[upper]; // full 6, bottom-to-top
  const lines = [...key].map((b) => (b === "1" ? 7 : 8));
  return { number, name, meta, lines };
});

// 6-bit key (bottom-to-top) -> HexagramData, and number -> HexagramData.
const BY_KEY: ReadonlyMap<string, HexagramData> = new Map(HEXAGRAMS.map((h) => [bitsOf(h.lines), h] as const));
const BY_NUMBER: ReadonlyMap<number, HexagramData> = new Map(HEXAGRAMS.map((h) => [h.number, h] as const));
const HEXAGRAM_ONE = BY_NUMBER.get(1) as HexagramData;

/** Look up a hexagram by its 6 lines (bottom-to-top, any of 6/7/8/9). */
export function hexagramFromLines(lines: readonly number[]): HexagramData {
  // Defensive: a malformed persisted cast falls back to hexagram 1 rather than crashing.
  return BY_KEY.get(bitsOf(lines)) ?? HEXAGRAM_ONE;
}

/** Apply changing lines (6 -> young yang, 9 -> young yin) to get the resulting hexagram. */
export function changedLines(lines: readonly number[]): number[] {
  return lines.map((v) => (v === 6 ? 7 : v === 9 ? 8 : v));
}

export function hexagramByNumber(n: number): HexagramData | undefined {
  return BY_NUMBER.get(n);
}

// ── The cast (domain/Casting.kt) ─────────────────────────────────────────────

export type CoinFace = "H" | "T";

/**
 * A three-coin cast, as kotlinx serialises it. The Kotlin `source` / `changedSource` are
 * @Transient and recomputed on read: use castSource / castChangedSource, never put them on
 * the object.
 */
export interface HexagramCast {
  /** 6 values (6/7/8/9), bottom-to-top. */
  lines: number[];
  /** 6 tosses of 3 coins, retained so the animation can replay a known cast. */
  coinTosses: CoinFace[][];
  /** Indices (0 = bottom) carrying old yin / old yang. */
  changing: number[];
}

/** `HexagramCast.source`: the primary hexagram. */
export function castSource(cast: HexagramCast): HexagramData {
  return hexagramFromLines(cast.lines);
}

/** `HexagramCast.changedSource`: the hexagram after the moving lines change. */
export function castChangedSource(cast: HexagramCast): HexagramData {
  return hexagramFromLines(changedLines(cast.lines));
}

/** One coin, fair. `rand` returns [0, 1). */
export function tossCoin(rand: () => number): CoinFace {
  return rand() < 0.5 ? "H" : "T";
}

// Three-coin method. Heads counts toward yang.
//   3 heads -> 9 old yang (changing)   2 heads -> 7 young yang
//   1 head  -> 8 young yin             0 heads -> 6 old yin (changing)
export function lineFromCoins(coins: readonly CoinFace[]): number {
  switch (coins.filter((c) => c === "H").length) {
    case 3:
      return 9;
    case 2:
      return 7;
    case 1:
      return 8;
    default:
      return 6;
  }
}

/** The hexagram the six landed tosses make, bottom line first. Throws unless six tosses. */
export function hexagramFromTosses(coinTosses: CoinFace[][]): HexagramCast {
  if (coinTosses.length !== 6) throw new Error(`A hexagram is six lines, not ${coinTosses.length}`);
  const lines = coinTosses.map(lineFromCoins);
  const changing = lines.flatMap((v, i) => (v === 6 || v === 9 ? [i] : []));
  return { lines, coinTosses, changing };
}

/** Six lines thrown at once, by the app: the daily draw, and anything without a hand. */
export function castHexagram(rand: () => number): HexagramCast {
  return hexagramFromTosses(
    Array.from({ length: 6 }, () => Array.from({ length: 3 }, () => tossCoin(rand))),
  );
}

/**
 * Map a line value to coin faces, for replaying a known cast. Heads count toward yang, so
 * 9 is three heads, 7 two, 8 one and 6 none. Anything that is not a line value gets no
 * coins rather than coins that mean something else.
 */
export function coinsForValue(value: number): CoinFace[] {
  switch (value) {
    case 9:
      return ["H", "H", "H"];
    case 7:
      return ["H", "H", "T"];
    case 8:
      return ["T", "T", "H"];
    case 6:
      return ["T", "T", "T"];
    default:
      return [];
  }
}
