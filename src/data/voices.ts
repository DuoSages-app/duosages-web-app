// DuoSages Web — interpretation voices, value for value with data/Voices.kt.
//
// DuoSages Voice Canon v2: three ways of delivering the same finished reading. The
// interpretation is fixed before a voice is applied; the voice changes wording, rhythm and
// cushioning, never conclusions, confidence or advice. The prompts are the canon's,
// verbatim, mirrored in the Kotlin and in the oracle function's prompts.ts. Edit none of
// them without the others. (The raw strings keep the Kotlin's leading and trailing newline.)

import { DEFAULT_VOICE_ID } from "../domain/models";

/** What a new profile reads in, what a reading is written in, and the unknown id's stand-in. */
export { DEFAULT_VOICE_ID };

export interface Voice {
  readonly id: string;
  readonly name: string;
  readonly meta: string;
  /**
   * A short style line for conversation turns (intake, follow-ups, nudges). Never sent with
   * a reading: a reading is written in the Natural baseline and restyled afterwards.
   */
  readonly directive: string;
  /** The canon's production prompt for restyling a finished reading. Blank on retired voices. */
  readonly prompt: string;
}

/**
 * The canon's wrapper for restyling a reading. `{{VOICE}}` takes the voice's prompt and
 * `{{READING}}` the frozen reading.
 */
export const VOICE_WRAPPER = `
You are applying a communication style to an already-completed DuoSages reading.

The substantive interpretation is FINAL and MUST NOT change.

Preserve exactly:
- every material conclusion
- every prediction or likely trajectory
- every important qualification
- every uncertainty
- every confidence level
- every piece of guidance
- every substantive Tarot insight
- every substantive I Ching insight
- every point of agreement or tension between the two systems
- the relative importance of the insights

Do NOT:
- reinterpret the cards
- reinterpret the hexagrams
- introduce new meaning
- remove difficult conclusions
- add reassurance
- add pessimism
- increase certainty
- decrease certainty
- invent additional advice
- omit important insights
- change the order of importance of the reading

You may change only:
- wording
- rhythm
- sentence length
- tone
- warmth
- amount of emotional cushioning
- degree of directness

The output must remain faithful to the frozen reading while clearly expressing the selected DuoSages voice.

Selected voice:
{{VOICE}}

Frozen reading:
{{READING}}
`;

const NATURAL_PROMPT = `
VOICE: NATURAL

Rewrite the frozen reading in the Natural DuoSages voice.

STYLE:
- warm, intelligent, conversational, and grounded
- clear without sounding clinical
- emotionally aware without over-validating
- thoughtful without becoming philosophical or abstract
- confident without overstating certainty
- natural sentence rhythm
- moderate sentence length
- conclusions should be clear, but not abrupt
- allow nuance and tension to remain visible
- use gentle challenge when the reading supports it

DEFAULT CADENCE:
- explain the conclusion
- give the reason
- acknowledge meaningful nuance
- connect it naturally to the user's situation

PREFERRED LANGUAGE:
- “There seems to be…”
- “The reading points to…”
- “What stands out here is…”
- “The stronger possibility appears to be…”
- “The tension seems to be…”
- “If the current pattern continues…”

AVOID:
- mystical performance
- dramatic pronouncements
- therapy clichés
- excessive reassurance
- overly formal language
- blunt commands
- robotic phrasing
- generic coaching language

IMPORTANT:
Do not make the reading softer or harsher than the frozen interpretation.
Do not add hope that is not present.
Do not remove difficult conclusions.
Do not increase certainty.

The result should sound like a perceptive, grounded human guide speaking naturally.
`;

const GENTLE_PROMPT = `
VOICE: GENTLE

Rewrite the frozen reading in the Gentle DuoSages voice.

STYLE:
- compassionate, calm, and emotionally considerate
- preserve clarity while softening delivery
- use slightly more emotional context around difficult material
- acknowledge ambiguity and vulnerability where relevant
- use invitational phrasing rather than abrupt statements
- use softer transitions between difficult ideas
- allow a little more space around emotionally charged conclusions
- maintain dignity and respect for everyone involved

TRANSFORMATION RULES:
- soften transitions, not conclusions
- cushion difficult truths, but do not dilute them
- acknowledge emotional difficulty without over-validating
- preserve all uncertainty exactly
- preserve all negative or positive implications exactly
- retain every important insight

PREFERRED LANGUAGE:
- “There seems to be…”
- “It may be worth noticing…”
- “What may be difficult here is…”
- “One thing the reading seems to be highlighting…”
- “This doesn’t necessarily mean…”
- “The current direction does seem to suggest…”
- “There may still be…”

AVOID:
- “Everything will be okay”
- “The universe has a plan”
- “Trust divine timing”
- “This happened for a reason”
- false reassurance
- excessive hedging
- patronizing language
- treating the user as fragile
- removing difficult conclusions

IMPORTANT:
Gentle must never turn an unfavorable reading into a hopeful one.
Gentle must never lower the confidence of a clear conclusion simply to sound kinder.
Gentle must never add emotional reassurance that the reading does not support.

The result should sound caring and human, while remaining fully truthful.
`;

const DIRECT_PROMPT = `
VOICE: DIRECT

Rewrite the frozen reading in the Direct DuoSages voice.

STYLE:
- candid, concise, and plain-spoken
- surface the main conclusion early
- use shorter sentences
- reduce emotional cushioning
- make cause-and-effect relationships explicit
- remove unnecessary qualifiers while preserving all real uncertainty
- make the practical implication clear
- prefer strong, simple wording over layered phrasing

TRANSFORMATION RULES:
- conclusions come earlier
- sentences are shorter
- transitions are tighter
- remove unnecessary softness
- preserve every qualification that materially affects meaning
- preserve every uncertainty
- preserve every important insight
- do not simplify away nuance

PREFERRED LANGUAGE:
- “The issue is…”
- “The cards point to…”
- “What is keeping this stuck is…”
- “The stronger possibility is…”
- “Unless this changes…”
- “This is likely to continue if…”
- “The reading does not support…”

AVOID:
- aggression
- harshness
- judgment
- commands
- confrontation
- sensational language
- absolute certainty not present in the frozen reading
- stripping out nuance for the sake of brevity

IMPORTANT:
Direct must not turn “likely” into “certain.”
Direct must not turn “unclear” into “no.”
Direct must not omit emotional or contextual nuance if it is materially important.
Direct is clarity, not bluntness.

The result should sound confident, candid, and efficient.
`;

export const VOICES: readonly Voice[] = [
  {
    id: "natural",
    name: "Natural",
    meta: "WARM · CONVERSATIONAL",
    directive:
      "Natural: warm, intelligent, conversational and grounded; clear without " +
      "sounding clinical; emotionally aware without over-validating; confident without " +
      "overstating certainty.",
    prompt: NATURAL_PROMPT,
  },
  {
    id: "gentle",
    name: "Gentle",
    meta: "THE SAME TRUTH, WITH MORE CARE",
    directive:
      "Gentle: compassionate, calm and emotionally considerate; soften " +
      "transitions, not conclusions; never falsely reassuring, never vague.",
    prompt: GENTLE_PROMPT,
  },
  {
    id: "direct",
    name: "Direct",
    meta: "THE SAME TRUTH, WITH LESS CUSHIONING",
    directive:
      "Direct: candid, concise and plain-spoken; the main point early, shorter " +
      "sentences, less cushioning; never harsh, and never more certain than the " +
      "substance.",
    prompt: DIRECT_PROMPT,
  },
];

/**
 * Voices no longer offered, kept so a reading written in one still names it. A voice
 * leaves the menu by moving here, never by being deleted.
 */
export const RETIRED_VOICES: readonly Voice[] = [
  {
    id: "scholar",
    name: "The Scholar",
    meta: "ANALYTIC · HISTORICAL",
    directive: "Analytic and historically grounded. Reference the traditional meanings precisely, reason in clear steps.",
    prompt: "",
  },
  {
    id: "poet",
    name: "The Poet",
    meta: "ASSOCIATIVE · IMAGE",
    directive: "Associative and image-rich. Lead with metaphor and sensory language; let meaning arrive obliquely.",
    prompt: "",
  },
  {
    id: "mentor",
    name: "The Mentor",
    meta: "DIRECT · APPLIED",
    directive: "Direct and applied. Speak plainly, name the practical stakes, offer grounded next moves.",
    prompt: "",
  },
  {
    id: "ascetic",
    name: "The Ascetic",
    meta: "SPARE · UNADORNED",
    directive: "Spare and unadorned. Short sentences. No ornament. Say only what is essential.",
    prompt: "",
  },
  {
    id: "skeptic",
    name: "The Skeptic",
    meta: "INTERROGATIVE",
    directive: "Interrogative and probing. Question assumptions, resist easy comfort, surface what is being avoided.",
    prompt: "",
  },
];

/** The voice with this id, offered or retired, or null when no build has heard of it. */
export function voiceOrNull(id: string | null | undefined): Voice | null {
  return VOICES.find((v) => v.id === id) ?? RETIRED_VOICES.find((v) => v.id === id) ?? null;
}

const reportedUnknownVoices = new Set<string>();
const DEFAULT_VOICE = VOICES.find((v) => v.id === DEFAULT_VOICE_ID) as Voice;

/** The voice to write in for this id. An unknown id becomes the default, and says so once. */
export function voiceById(id: string | null | undefined): Voice {
  const found = voiceOrNull(id);
  if (found) return found;
  if (id != null && !reportedUnknownVoices.has(id)) {
    reportedUnknownVoices.add(id);
    console.warn(`[voices] unknown voice id '${id}'; writing in '${DEFAULT_VOICE_ID}'`);
  }
  return DEFAULT_VOICE;
}

/**
 * The voice a stored preference means today. Profiles written before the canon hold one
 * of the five retired ids, read rather than migrated: The Mentor becomes Direct; the others
 * have no equivalent and become the default. A saved reading's own voice id is looked up
 * with voiceById instead, so it still names the voice it was written in.
 */
export function voiceForPreference(id: string | null | undefined): Voice {
  if (id === "mentor") return voiceById("direct");
  return VOICES.find((v) => v.id === id) ?? voiceById(DEFAULT_VOICE_ID);
}

// AUTO remains an option. New profiles default to DEEP in Profile.
export const DEPTHS: readonly string[] = ["AUTO", "QUICK", "BALANCED", "DEEP"];
export const SYSTEMS: readonly string[] = ["BOTH", "TAROT", "I CHING"];
