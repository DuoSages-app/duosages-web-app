// DuoSages Web — the launch gate: splash, then onboarding / sign-in / profile, then the
// app. Each launch screen is its own chunk, so a returning signed-in seeker never
// downloads the onboarding, and a new one never downloads the tabs until they need them.

import { lazy, Suspense, useEffect } from "react";
import { passwordRecovery } from "../cloud/auth";
import { settings } from "../state/app";
import { launchPhase, launchState, startLaunch } from "../state/launch";
import { useObservable } from "../state/observable";
import s from "../screens/launch.module.css";

const Onboarding = lazy(() => import("../screens/Onboarding"));
const Auth = lazy(() => import("../screens/Auth"));
const CreateProfile = lazy(() => import("../screens/CreateProfile"));
const NewPassword = lazy(() => import("../screens/NewPassword"));
const loadShell = () => import("./Shell");
const Shell = lazy(loadShell);

// A returning seeker almost always lands in the app: fetch it while the splash resolves
// the session, instead of after.
if (launchState.get().step === "ready") void loadShell();

function Splash() {
  return (
    <div className={s.splash} aria-busy="true">
      <div>
        <p className={s.splashMark}>DuoSages</p>
        <div className={s.splashRule} />
      </div>
    </div>
  );
}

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
  useTheme();

  useEffect(() => {
    void startLaunch();
  }, []);

  let screen;
  if (recovering) screen = <NewPassword />;
  else if (phase.kind === "resolving") screen = <Splash />;
  else if (phase.step === "onboarding") screen = <Onboarding />;
  else if (phase.step === "auth") screen = <Auth />;
  else if (phase.step === "profile") screen = <CreateProfile />;
  else screen = <Shell />;

  return <Suspense fallback={<Splash />}>{screen}</Suspense>;
}
