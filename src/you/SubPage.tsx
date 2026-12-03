// DuoSages Web — the frame every page under You shares: back, a centred title, an optional
// action on the right.

import type { ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import { useGlassBar } from "../ui/motion";
import s from "./you.module.css";

export function SubPage(props: { title: string; back?: () => void; right?: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const bar = useGlassBar<HTMLElement>();
  const back = props.back ?? (() => (window.history.length > 1 ? router.history.back() : void router.navigate({ to: "/you" })));
  return (
    <main className={`${s.page} ds-fade`}>
      <header ref={bar} className={`${s.top} ds-glass-top`} style={{ gridTemplateColumns: "72px 1fr 72px" }}>
        <button className={s.back} onClick={back} aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 className={s.topTitle} data-title>
          {props.title}
        </h1>
        {props.right ?? <span />}
      </header>
      {props.children}
      <div className="ds-edge-bottom" aria-hidden />
    </main>
  );
}

/** "3 Dec", or "3 Dec 2025" outside this year; with the time when asked. */
export function when(iso: string | number | null, withTime = false): string {
  if (iso === null || iso === "") return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(d);
}

/** "5 minutes ago", "yesterday", or the date. */
export function relative(ms: number): string {
  const diff = Date.now() - ms;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const min = Math.round(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return rtf.format(-min, "minute");
  const h = Math.round(min / 60);
  if (h < 24) return rtf.format(-h, "hour");
  const d = Math.round(h / 24);
  if (d < 7) return rtf.format(-d, "day");
  return when(ms);
}
