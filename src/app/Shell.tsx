// The signed-in app: the router and its tabs. Its own chunk, so the launch screens
// (splash, onboarding, sign-in) never download the router.

import { RouterProvider } from "@tanstack/react-router";
import { router } from "./router";

export default function Shell() {
  return <RouterProvider router={router} />;
}
