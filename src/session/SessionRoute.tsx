import { getRouteApi } from "@tanstack/react-router";
import SessionPage from "./Session";

const route = getRouteApi("/session");

/** No key: the page follows `t` itself, so the address can change under it freely. */
export function NewSessionRoute() {
  const { t, q, daily, open } = route.useSearch();
  return <SessionPage threadId={t ?? null} seed={q} dailyDay={daily} openCast={open} />;
}
