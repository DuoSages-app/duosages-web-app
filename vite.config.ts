/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { CONTENT_SECURITY_POLICY_META, headersFile } from "./security/headers";

/**
 * Adds the CSP to the built page and writes dist/_headers.
 *
 * Build only: the dev server injects an inline React Refresh preamble that a strict
 * policy would (correctly) block.
 */
function securityHeaders(): Plugin {
  return {
    name: "duosages-security-headers",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(
        "<!--CSP-->",
        `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY_META}">`,
      );
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "_headers", source: headersFile() });
    },
  };
}

const CDN_PROXY = {
  target: "https://cdn.duosages.com",
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/cdn/, ""),
};

export default defineConfig({
  plugins: [react(), securityHeaders()],
  build: {
    target: "es2022",
    sourcemap: false,
    cssCodeSplit: true,
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        // The Supabase client is the biggest dependency and changes far less often than
        // the app. Its own chunk means an app release doesn't re-download it.
        manualChunks(id) {
          if (id.includes("node_modules/@supabase")) return "supabase";
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) return "react";
          if (id.includes("node_modules/@tanstack")) return "router";
          return undefined;
        },
      },
    },
  },
  // The deck CDN, served under our own origin (see src/decks/decks.ts). vercel.json does
  // the same in production.
  server: { port: 5173, strictPort: true, proxy: { "/cdn": CDN_PROXY } },
  preview: { port: 4173, strictPort: true, proxy: { "/cdn": CDN_PROXY } },
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
  },
});
