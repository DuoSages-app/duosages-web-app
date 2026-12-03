// DuoSages Web — routes. Each tab's code loads on first visit (or on hover/touch of its
// tab, thanks to intent preloading), so the first screen ships only what it shows.

import {
  Link,
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
  useRouterState,
} from "@tanstack/react-router";
import type { ComponentType } from "react";
import s from "./shell.module.css";
import { ConsentDialog } from "./ConsentDialog";
import { ReportHost } from "../session/ReportReply";
import { CardStageHost } from "../stage/CardStage";

const TABS = [
  { to: "/", label: "Home", icon: "M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { to: "/daily", label: "Daily", icon: "M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17m10-10 1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" },
  { to: "/journal", label: "Journal", icon: "M6 3h11a2 2 0 0 1 2 2v15a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm0 14h13M9 7h6" },
  { to: "/you", label: "You", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0" },
] as const;

function TabBar(props: { hidden: boolean }) {
  const path = useRouterState({ select: (st) => st.location.pathname });
  const index = Math.max(
    0,
    TABS.findIndex((t) => (t.to === "/" ? path === "/" : path.startsWith(t.to))),
  );
  return (
    <nav className={s.tabbar} aria-label="Main" data-hidden={props.hidden || undefined} inert={props.hidden || undefined}>
      <div className={s.tabs}>
        <span className={s.indicator} style={{ transform: `translate3d(${index * 100}%, 0, 0)` }} aria-hidden />
        {TABS.map((t) => (
          <Link key={t.to} to={t.to} className={s.tab} activeOptions={{ exact: t.to === "/" }} preload="intent">
            <span className={s.halo} aria-hidden>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d={t.icon} />
              </svg>
            </span>
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Full-screen places (the ritual, a reading) hide the tab bar. */
function Chrome() {
  const path = useRouterState({ select: (st) => st.location.pathname });
  const bare = path.startsWith("/dev/") || path.startsWith("/cast") || path.startsWith("/reading/") || path.startsWith("/session") || path.startsWith("/you/");
  return (
    <div className={bare ? undefined : s.shell}>
      <Outlet />
      {bare ? null : <div className="ds-edge-top" aria-hidden />}
      <TabBar hidden={bare} />
      <ConsentDialog />
      <ReportHost />
      <CardStageHost />
    </div>
  );
}

const root = createRootRoute({
  component: Chrome,
  notFoundComponent: () => (
    <div className={s.content}>
      <h1 className={s.sectionTitle}>Nothing here</h1>
      <Link to="/">Back home</Link>
    </div>
  ),
});

const tab = <P extends string>(path: P, load: () => Promise<{ default: ComponentType }>) =>
  createRoute({ getParentRoute: () => root, path, component: lazyRouteComponent(load) });

/**
 * One route for every session, new or existing: `t` is the session (thread) id. A session
 * that becomes real mid-page only changes a search parameter, which never re-mounts the
 * page, so a cast that is starting is never thrown away.
 */
type SessionSearch = { t?: string; q?: string; daily?: string; open?: boolean };
const sessionSearch = (search: Record<string, unknown>): SessionSearch => {
  const out: SessionSearch = {};
  if (typeof search.t === "string" && /^[\w-]{1,80}$/.test(search.t)) out.t = search.t;
  if (typeof search.q === "string" && search.q.length <= 600) out.q = search.q;
  if (typeof search.daily === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.daily)) out.daily = search.daily;
  if (search.open === true || search.open === "1" || search.open === 1) out.open = true;
  return out;
};

const sessionRoute = createRoute({
  getParentRoute: () => root,
  path: "/session",
  validateSearch: sessionSearch,
  component: lazyRouteComponent(() => import("../session/SessionRoute"), "NewSessionRoute"),
});

/** The earlier address for a session; still answered, by moving to the one route. */
const threadRoute = createRoute({
  getParentRoute: () => root,
  path: "/session/$threadId",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/session", search: { t: params.threadId }, replace: true });
  },
});

/** The phase 2 address: anything still linking here lands in a new session. */
const askRoute = createRoute({
  getParentRoute: () => root,
  path: "/ask",
  validateSearch: sessionSearch,
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/session", search, replace: true });
  },
});

const castRoute = createRoute({
  getParentRoute: () => root,
  path: "/cast",
  component: lazyRouteComponent(() => import("../ritual/Ritual")),
});

const readingRoute = createRoute({
  getParentRoute: () => root,
  path: "/reading/$id",
  component: lazyRouteComponent(() => import("../reading/ReadingRoute")),
});

export { sessionRoute, threadRoute, readingRoute };

const youPage = <P extends string>(path: P, load: () => Promise<{ default: ComponentType }>) =>
  createRoute({ getParentRoute: () => root, path, component: lazyRouteComponent(load) });

const decksRoute = youPage("/you/decks", () => import("../you/DecksTarot"));
const ichingRoute = youPage("/you/iching", () => import("../you/DecksIChing"));
const attunementRoute = youPage("/you/attunement", () => import("../you/Attunement"));
const securityRoute = youPage("/you/security", () => import("../you/Security"));
const noticesRoute = youPage("/you/notices", () => import("../you/Notices"));
const dataRoute = youPage("/you/data", () => import("../you/DataTransfer"));
const manageRoute = youPage("/you/manage", () => import("../you/ManageData"));
const feedbackRoute = youPage("/you/feedback", () => import("../you/Feedback"));

/** `new` opens the form, its value a category to start on ("" for none). */
const supportRoute = createRoute({
  getParentRoute: () => root,
  path: "/you/support",
  validateSearch: (q: Record<string, unknown>): { new?: string } =>
    typeof q.new === "string" && /^[a-z_]{0,20}$/.test(q.new) ? { new: q.new } : {},
  component: lazyRouteComponent(() => import("../you/Support")),
});
const ticketRoute = createRoute({
  getParentRoute: () => root,
  path: "/you/support/$id",
  component: lazyRouteComponent(() => import("../you/Support"), "SupportTicketPage"),
});
const sentFeedbackRoute = createRoute({
  getParentRoute: () => root,
  path: "/you/feedback/sent",
  validateSearch: (q: Record<string, unknown>): { f?: string } => (typeof q.f === "string" && /^[\w-]{1,80}$/.test(q.f) ? { f: q.f } : {}),
  component: lazyRouteComponent(() => import("../you/Feedback"), "MyFeedbackPage"),
});

/** Development only: walk pieces of the app without a session or the network. */
const devRoutes = import.meta.env.DEV ? [youPage("/dev/reveal", () => import("../devtools/RevealDemo"))] : [];

const routeTree = root.addChildren([
  ...devRoutes,
  decksRoute,
  ichingRoute,
  attunementRoute,
  securityRoute,
  noticesRoute,
  dataRoute,
  manageRoute,
  feedbackRoute,
  sentFeedbackRoute,
  supportRoute,
  ticketRoute,
  sessionRoute,
  threadRoute,
  askRoute,
  castRoute,
  readingRoute,
  tab("/", () => import("../screens/tabs/Home")),
  tab("/daily", () => import("../screens/tabs/Daily")),
  tab("/journal", () => import("../screens/tabs/Journal")),
  tab("/you", () => import("../screens/tabs/You")),
]);

/** How deep a place sits: the tabs, then what is pushed over them. */
function depthOf(path: string): number {
  if (path === "/" || path === "/daily" || path === "/journal" || path === "/you") return 0;
  if (/^\/you\/support\/.+|^\/you\/feedback\/sent/.test(path)) return 2;
  return 1;
}
const tabIndex = (path: string) => TABS.findIndex((t) => (t.to === "/" ? path === "/" : path === t.to));

/**
 * Screen transitions as the phones have them (AppNavHost.kt): pushed pages slide in over
 * the one beneath, popping is the mirror, tabs slide a short way in the direction of the
 * tab. Search-only changes, the ritual and a hidden document get none.
 */
function transitionTypes(info: { fromLocation?: { pathname: string }; toLocation: { pathname: string }; pathChanged: boolean }): string[] | false {
  if (!info.pathChanged || !info.fromLocation || document.visibilityState !== "visible") return false;
  const from = info.fromLocation.pathname;
  const to = info.toLocation.pathname;
  if ([from, to].some((p) => p.startsWith("/cast") || p.startsWith("/dev/"))) return false;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return ["fade"];
  const a = depthOf(from);
  const b = depthOf(to);
  if (a === 0 && b === 0) return [tabIndex(to) >= tabIndex(from) ? "tab-forward" : "tab-back"];
  return [b >= a ? "push" : "pop"];
}

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  scrollRestoration: true,
  defaultViewTransition: { types: transitionTypes },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
