// DuoSages Web — the security headers, in one place.
//
// The app has no server of its own: it is static files on a CDN that talk to Supabase
// (row-level security) and the oracle function. That makes the browser the only place an
// attacker can work, so these headers are the main line of defence and are deliberately
// strict:
//
//  - script-src 'self' only. No inline script, no eval, no third-party script host. An
//    injected <script> or onclick= simply does not run.
//  - require-trusted-types-for 'script'. String-to-DOM sinks (innerHTML and friends)
//    throw instead of parsing markup. The code never uses them; this makes sure nothing
//    pulled in later does either.
//  - connect-src lists the only hosts the app may talk to. A stolen session token has
//    nowhere to be sent.
//  - frame-ancestors 'none'. No one can frame the sign-in screen for clickjacking.
//
// `vite build` injects the CSP as a <meta> and emits these as dist/_headers.
// vercel.json carries the same values, and a test fails if they drift apart.

export const API_ORIGIN = "https://app.duosages.com";
const API_SOCKET = API_ORIGIN.replace(/^https:/, "wss:");

const directives: Record<string, string[]> = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'"],
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'"],
  "connect-src": ["'self'", API_ORIGIN, API_SOCKET],
  "media-src": ["'self'", "blob:"],
  "worker-src": ["'self'"],
  "manifest-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
  "require-trusted-types-for": ["'script'"],
  // No code here creates a Trusted Types policy, so none may be created at all.
  "trusted-types": ["'none'"],
  "upgrade-insecure-requests": [],
};

const join = (skip: string[] = []) =>
  Object.entries(directives)
    .filter(([name]) => !skip.includes(name))
    .map(([name, values]) => [name, ...values].join(" "))
    .join("; ");

/** The full policy, for the HTTP header. */
export const CONTENT_SECURITY_POLICY = join();

/** The <meta> form. Browsers ignore frame-ancestors in a meta tag, so it is left out. */
export const CONTENT_SECURITY_POLICY_META = join(["frame-ancestors"]);

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

/** Netlify / Cloudflare Pages format. */
export function headersFile(): string {
  const lines = Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`);
  return [
    "/*",
    ...lines,
    "",
    "/assets/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "/fonts/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "/sfx/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
  ].join("\n");
}
