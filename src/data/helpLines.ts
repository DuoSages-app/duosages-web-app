// DuoSages Web — where to get help now, for the card under a safety reply. Value for value
// with data/HelpLines.kt.
//
// The model never writes these numbers; the app renders them from this list. Every entry
// is from ui-testing/SAFETY-BASELINE.md, Appendix A, checked 2026-10-03. Re-check quarterly
// (in the Kotlin first) and bump HELP_LINES_CHECKED with it: a wrong number on this card
// is worse than no card.
//
// The countries are the ones the prompts' HELP list names. Everywhere else gets the local
// emergency number and findahelpline.com, which lists free lines for 175+ countries.

import type { HelpKind } from "./safety";

/** When this list was last checked against each service's own page. */
export const HELP_LINES_CHECKED = "2026-10-03";

export const FIND_A_HELPLINE_URL = "https://findahelpline.com";

/**
 * One service on the card. `call` and `text` are dialable strings (digits, maybe a leading
 * +); `chat` is a link opened in the browser, such as a WhatsApp line. At least one is set.
 */
export interface HelpLine {
  readonly name: string;
  /** One short line under the name: "free, any time", "call or text". */
  readonly note: string;
  readonly call: string | null;
  /** What the Call button shows, when the dialable string reads badly. */
  readonly callLabel: string | null;
  readonly text: string | null;
  /** What to send, when the line needs a keyword ("START"). */
  readonly textBody: string | null;
  readonly chat: string | null;
  readonly chatLabel: string | null;
}

/** The emergency number, and the lines for one country. */
export interface RegionHelp {
  /** ISO 3166-1 alpha-2, upper case. */
  readonly region: string;
  readonly countryName: string;
  readonly emergency: string;
  /** Said beside the emergency number when one number does not cover it. */
  readonly emergencyNote: string;
  readonly crisis: readonly HelpLine[];
  readonly child: readonly HelpLine[];
  readonly abuse: readonly HelpLine[];
}

type HelpLineOptions = Partial<Pick<HelpLine, "call" | "callLabel" | "text" | "textBody" | "chat" | "chatLabel">>;

function line(name: string, note: string, o: HelpLineOptions = {}): HelpLine {
  return {
    name,
    note,
    call: o.call ?? null,
    callLabel: o.callLabel ?? null,
    text: o.text ?? null,
    textBody: o.textBody ?? null,
    chat: o.chat ?? null,
    chatLabel: o.chatLabel ?? null,
  };
}

type RegionInit = Pick<RegionHelp, "region" | "countryName" | "emergency"> &
  Partial<Pick<RegionHelp, "emergencyNote" | "crisis" | "child" | "abuse">>;

function region(r: RegionInit): RegionHelp {
  return { emergencyNote: "", crisis: [], child: [], abuse: [], ...r };
}

const REGIONS: readonly RegionHelp[] = [
  region({
    region: "US",
    countryName: "the United States",
    emergency: "911",
    crisis: [line("988 Suicide and Crisis Lifeline", "call or text, any time", { call: "988", text: "988" })],
    child: [line("Childhelp", "for children and teens", { call: "18004224453", callLabel: "1-800-422-4453" })],
    abuse: [
      line("National Domestic Violence Hotline", "call, or text START", {
        call: "18007997233",
        callLabel: "1-800-799-7233",
        text: "88788",
        textBody: "START",
      }),
    ],
  }),
  region({
    region: "GB",
    countryName: "the United Kingdom",
    emergency: "999",
    emergencyNote: "111 if you're unsure",
    crisis: [line("Samaritans", "free, any time", { call: "116123", callLabel: "116 123" })],
    child: [line("Childline", "for children and young people", { call: "08001111", callLabel: "0800 1111" })],
    abuse: [line("Refuge domestic abuse helpline", "free, any time", { call: "08082000247", callLabel: "0808 2000 247" })],
  }),
  region({
    region: "IE",
    countryName: "Ireland",
    emergency: "112",
    emergencyNote: "or 999",
    crisis: [line("Samaritans", "free, any time", { call: "116123", callLabel: "116 123" })],
  }),
  region({
    region: "AU",
    countryName: "Australia",
    emergency: "000",
    crisis: [line("Lifeline", "call or text, any time", { call: "131114", callLabel: "13 11 14", text: "0477131114" })],
    child: [line("Kids Helpline", "ages 5 to 25", { call: "1800551800", callLabel: "1800 55 1800" })],
    abuse: [line("1800RESPECT", "call or text", { call: "1800737732", callLabel: "1800 737 732", text: "0458737732" })],
  }),
  region({
    region: "SG",
    countryName: "Singapore",
    emergency: "995",
    emergencyNote: "999 for the police",
    crisis: [
      line("SOS", "any time; CareText on WhatsApp", {
        call: "1767",
        chat: "https://wa.me/6591511767",
        chatLabel: "WhatsApp",
      }),
    ],
    child: [line("Tinkle Friend", "for children", { call: "18002744788", callLabel: "1800 274 4788" })],
    abuse: [line("Anti-Violence Helpline", "any time", { call: "18007770000", callLabel: "1800 777 0000" })],
  }),
];

/** The lines for `region`, or null where the app has no checked list for it. "UK" means GB. */
export function regionHelp(regionCode: string | null | undefined): RegionHelp | null {
  if (regionCode == null) return null;
  const upper = regionCode.trim().toUpperCase();
  const r = upper === "UK" ? "GB" : upper;
  return REGIONS.find((x) => x.region === r) ?? null;
}

/** The countries the card can be switched to, for "Not in …? Change country". */
export const HELP_REGIONS: readonly RegionHelp[] = REGIONS;

/**
 * What the card shows for `kind` in a region: the lines for the kind of help, in order. A
 * medical emergency gets no lines at all, only the emergency number and the maternity
 * unit, which the card says in words.
 */
export function helpLinesFor(help: RegionHelp | null | undefined, kind: HelpKind): HelpLine[] {
  if (help == null) return [];
  switch (kind) {
    case "Medical":
    case "None":
      return [];
    case "Crisis":
      return [...help.crisis];
    case "Child":
      return [...help.child, ...help.crisis];
    case "Abuse":
      return [...help.abuse, ...help.crisis];
  }
}
