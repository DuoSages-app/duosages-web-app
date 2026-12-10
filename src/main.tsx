import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import "./ui/theme.css";
import "./ui/desktop.css";
import { installSprings } from "./ui/motion";

installSprings();

// Apply a stored appearance choice before the first paint, so a dark-mode choice on a
// light-mode system never flashes parchment. (No inline script: the CSP forbids it.)
try {
  const t = localStorage.getItem("duosages.theme");
  if (t === "dark" || t === "light") document.documentElement.dataset.theme = t;
} catch {
  /* storage blocked */
}

if (import.meta.env.DEV) void import("./dev");

const root = document.getElementById("root");
if (!root) throw new Error("#root missing");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
