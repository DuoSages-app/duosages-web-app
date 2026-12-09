// DuoSages Web — the launch gate: splash, then onboarding / sign-in / profile, then the
// app. Each launch screen is its own chunk, so a returning signed-in seeker never
// downloads the onboarding, and a new one never downloads the tabs until they need them.

import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { passwordRecovery } from "../cloud/auth";
import { settings } from "../state/app";
import { launchPhase, launchState, startLaunch, type LaunchStep } from "../state/launch";
import { useObservable } from "../state/observable";
import Splash from "../screens/splash/Splash";
import { introSettled } from "../screens/splash/intro";

const loaders: Record<LaunchStep, () => Promise<unknown>> = {
  onboarding: () => import("../screens/Onboarding"),
  auth: () => import("../screens/Auth"),
  profile: () => import("../screens/CreateProfile"),
  ready: () => import("./Shell"),
};
const Onboarding = lazy(() => import("../screens/Onboarding"));
const Auth = lazy(() => import("../screens/Auth"));
const CreateProfile = lazy(() => import("../screens/CreateProfile"));
const NewPassword = lazy(() => import("../screens/NewPassword"));
const Shell = lazy(() => import("./Shell"));

// A returning seeker almost always lands in the app: fetch it while the splash resolves
// the session, instead of after.
if (launchState.get().step === "ready") void loaders.ready();

/** Applies the seeker's appearance choice; null follows the system (pure CSS). */
function useTheme() {
  const dark = useObservable(settings.value, (v) => v.themeIsDark);
  useEffect(() => {
    const root = document.documentElement;
    if (dark === null) delete root.dataset.theme;
    else root.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem("duosages.theme", dark === null ? "" : dark ? "dark" : "light");
    } catch {
      /* storage blocked: the choice still applies for this visit */
    }
  }, [dark]);
}

export default function App() {
  const phase = useObservable(launchPhase);
  const recovering = useObservable(passwordRecovery);
  const settled = useObservable(introSettled);
  useTheme();

  useEffect(() => {
    void startLaunch();
  }, []);

  // The gate (LaunchGate.kt): the opening plays to its settled picture before the gate
  // hands over, once per page load. A resolve that lands mid-opening waits for it; one that
  // lands after it goes through at once. The opening never holds the gate past its own
  // deadline (see Splash.tsx), and reduced motion settles it at once.
  const holding = !settled || (phase.kind === "resolving" && !recovering);

  // Fetch the screen the gate will hand over to while the opening finishes.
  useEffect(() => {
    if (phase.kind === "resolved") void loaders[phase.step]();
  }, [phase]);

  // The splash stays mounted, on top, until it has lifted away.
  const [splashGone, setSplashGone] = useState(false);
  const onSplashLeft = useCallback(() => setSplashGone(true), []);
  useEffect(() => {
    if (holding) setSplashGone(false);
  }, [holding]);

  let screen = null;
  if (holding) screen = null;
  else if (recovering) screen = <NewPassword />;
  else if (phase.kind === "resolving") screen = null;
  else if (phase.step === "onboarding") screen = <Onboarding />;
  else if (phase.step === "auth") screen = <Auth />;
  else if (phase.step === "profile") screen = <CreateProfile />;
  else screen = <Shell />;

  return (
    <>
      {/* While the opening is still lifting away it covers a screen that is loading. */}
      <Suspense fallback={splashGone ? <Splash /> : null}>{screen}</Suspense>
      {holding || !splashGone ? <Splash leaving={!holding} onLeft={onSplashLeft} /> : null}
    </>
  );
}
