// DuoSages Web — page-load memory of whether the opening has played (SplashIntro in
// onboarding/SplashScreen.kt).
//
// The opening is a cold-start moment, so it plays once per page load; every later splash
// (the Suspense fallback, say) opens on the settled picture. The launch gate reads this to
// hand over: a resolve that lands mid-opening waits for it, one that lands after it goes
// through at once.

import { observable } from "../../state/observable";

/** True once the opening has settled (or was never going to play) this page load. */
export const introSettled = observable(false);

export function settleIntro() {
  introSettled.set(true);
}
