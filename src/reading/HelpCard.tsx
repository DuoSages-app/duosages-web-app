// DuoSages Web — the help card shown when the Sages are worried about someone's safety
// (HelpCard.kt). Real numbers for the seeker's country, one tap to call or text.

import { useState } from "react";
import { FIND_A_HELPLINE_URL, HELP_REGIONS, helpLinesFor, regionHelp } from "../data/helpLines";
import { helpKindFromWire } from "../data/safety";
import s from "./reading.module.css";

const REGION_KEY = "duosages.helpRegion";
const ELSEWHERE = "--";

function guessRegion(): string {
  try {
    const stored = localStorage.getItem(REGION_KEY);
    if (stored) return stored;
  } catch {
    /* fall through */
  }
  for (const lang of navigator.languages ?? [navigator.language]) {
    const region = lang.split("-")[1]?.toUpperCase();
    if (region && region.length === 2 && regionHelp(region)) return region;
  }
  return ELSEWHERE;
}

export function HelpCard(props: { kind: string }) {
  const kind = helpKindFromWire(props.kind) === "None" ? "Crisis" : helpKindFromWire(props.kind);
  const [region, setRegion] = useState(guessRegion);
  const help = regionHelp(region);
  const medical = kind === "Medical";
  const lines = helpLinesFor(help, kind);

  return (
    <section className={s.helpCard} aria-label="Help">
      <p className={s.eyebrow}>{medical ? "Get help now" : "Talk to someone now"}</p>
      <p className={s.helpLead}>
        {medical && help
          ? `Call ${help.emergency} now, or your maternity unit or midwife.`
          : medical
            ? "Call your local emergency number now, or your maternity unit or midwife."
            : help
              ? `If you are in danger right now, call ${help.emergency}.`
              : "If you are in danger right now, call your local emergency number."}
      </p>
      {help ? (
        <a className={s.helpButton} href={`tel:${help.emergency}`}>
          Call {help.emergency}
        </a>
      ) : null}
      {lines.map((line) => (
        <div key={line.name} className={s.helpLine}>
          <p className={s.helpName}>{line.name}</p>
          <p className={s.helpNote}>{line.note}</p>
          <div className={s.helpActions}>
            {line.call ? (
              <a className={s.helpButton} href={`tel:${line.call}`}>
                Call {line.callLabel ?? line.call}
              </a>
            ) : null}
            {line.text ? (
              <a
                className={s.helpButton}
                href={`sms:${line.text}${line.textBody ? `?&body=${encodeURIComponent(line.textBody)}` : ""}`}
              >
                {line.textBody ? `Text ${line.textBody}` : "Text"}
              </a>
            ) : null}
            {line.chat ? (
              <a className={s.helpButton} href={line.chat} target="_blank" rel="noopener noreferrer">
                {line.chatLabel ?? "Chat"}
              </a>
            ) : null}
          </div>
        </div>
      ))}
      {!help || lines.length === 0 ? (
        <a className={s.helpLink} href={FIND_A_HELPLINE_URL} target="_blank" rel="noopener noreferrer">
          Find a free, confidential line in your country at findahelpline.com
        </a>
      ) : null}
      <label className={s.helpRegion}>
        <span>{help ? `Not in ${help.countryName}? Change country` : "Choose your country"}</span>
        <select
          value={region}
          onChange={(e) => {
            setRegion(e.target.value);
            try {
              localStorage.setItem(REGION_KEY, e.target.value);
            } catch {
              /* still applies now */
            }
          }}
        >
          {HELP_REGIONS.map((r) => (
            <option key={r.region} value={r.region}>
              {r.countryName.replace(/^the /, "")}
            </option>
          ))}
          <option value={ELSEWHERE}>Somewhere else</option>
        </select>
      </label>
    </section>
  );
}
