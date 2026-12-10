# DuoSages Web

The DuoSages app for the browser. It uses the same account, the same Supabase backend and the same rows as the Android and iOS apps, and syncs with them both ways.

**Stack:** Vite + React 19 + TypeScript, TanStack Router, supabase-js, IndexedDB (`idb`). It's a static SPA with no server of its own.

## Run

```bash
cp .env.example .env        # public values only (see the file)
npm install
npm run dev                 # http://localhost:5173
npm test                    # sync engine, mergers, wire rows, security headers
npm run build && npm run preview   # production build with the real CSP, :4173
```

In Claude Code: `preview_start web-app` (dev) or `web-app-prod` (built, CSP on).

## Trying the ritual without an account (development only)

`src/dev.ts` loads only under `npm run dev` and is not in production builds. In the browser console:

```js
__duosages.startSession("Should I take the new role?");
history.pushState({}, "", "/cast"); dispatchEvent(new PopStateEvent("popstate"));
__duosages.answer(); // pretend the oracle answered (writes nothing anywhere)
```

## Layout

```
security/headers.ts   CSP and security headers. The one source; build emits dist/_headers,
                      and a test keeps vercel.json identical.
src/cloud/            the only code that imports @supabase. auth, rows (wire format),
                      mirrors (six tables), changeFeed (realtime doorbell)
src/sync/             engine.ts + mergers.ts, ported rule for rule from
                      DuoSagesApp/shared/.../sync. Read the Kotlin files for the why.
src/store/            IndexedDB: per-collection local mirrors + the outbox
src/state/            composition root (app.ts), launch flow (launch.ts), observables
src/screens/          launch screens + tabs, each its own lazy chunk
src/ui/               theme tokens (Palette.kt twin) and shared components
src/data/             cards, hexagrams, spreads, voices, help lines, reference texts (ported verbatim)
src/domain/           casting, oracle context, synthesis, thread and text rules
src/ritual/           the casting ritual: coins, storm, pick, reveal, sounds
src/reading/          the reading page and the help card
src/decks/            deck catalog and plates from the CDN
src/stage/            the card stage: a card full screen in a room lit by its own colours
                      (scene.ts builds the room from the plate, no runtime blur), the
                      meaning sheet, and the spring/tween drivers (motion.ts)
src/session/          sessions: intake, talk, casting from a session, reporting a reply
src/you/              You's pages: decks, what the Sages notice, account & security,
                      support, notices, feedback, export & import, manage your data
```

## Motion

Ported from the phones' Compose code, numbers included:

- **Card stage** (stage/CardStage.kt): any card in a reading, the daily draw or a deck preview lifts into a full-screen room made from its own artwork, with gold dust and drifting light. Tilt toward the finger, swipe sideways through the spread, pull up (or scroll, or tap the card) for the meaning, pull down to close, hold to turn it over, pinch or ctrl-scroll to zoom. Arrow keys and Esc work too.
- **Reveal**: neighbours peek in and shrink as you swipe, cards deal in on a spring, only the card in front turns (flip, swell, gold glow settling to an ember), the room takes the colours of the card in front. No auto-advance. `npm run dev` has a demo at `/dev/reveal` that calls nothing.
- **Glass**: sticky headers soften the page passing under them and tuck their title away while you read down; a soft blurred edge at the bottom of pushed pages.
- **Everywhere**: the phones' springs are CSS variables (`--spring-snappy` etc., see ui/motion.ts), press gives with a spring release, lists arrive item by item, You sections fold with their height, pushed pages slide over the ones beneath (View Transitions), the tab bar slides away on pushed pages, dialogs are bottom sheets you can pull down on phone widths, mascots idle.
- Shared keyframes (`ds-enter`, `ds-fade`, `ds-spin`) must be written `global(ds-enter)` inside a `.module.css`, or the build renames them and nothing animates.
- **Opening** (onboarding/SplashScreen.kt): the page turns onto the room, a candle (dark theme) or the dawn (light theme) lights it, the name is written in; settled at 4000 ms. One canvas, one rAF loop, once per page load (screens/splash/). The gate waits for it as LaunchGate.kt does, never more than 7 s; reduced motion shows the settled picture.
- Not ported yet: the onboarding pages' sideways slides, the reading's rotating wait lines, the Journal's reflow on filter, the iOS floating tab pill, haptics outside the ritual and the stage.

## Desktop

From 1024px wide the web app is laid out for a desktop, not a phone column in the middle of a monitor (`src/ui/desktop.css` plus a `@media (min-width: 1024px)` block in each screen's stylesheet):

- A side navigation (brand, New session, the four places, you) replaces the bottom tab bar and stays on every page but the ritual.
- Home's sessions and the Journal's readings go into columns; the deck pages into a grid; You's sections into two packed columns.
- Daily puts the cards on the left and the insight beside them; a reading keeps the question and the cast pinned on the left, large, while the reading scrolls on the right.
- The ritual's reveal cards grow; the card view has previous/next buttons for a mouse; everything clickable shows a pointer and a hover state.
- Below 1024px nothing changes: the phone layout is the phone app's.

## Rules that keep it compatible with the phones

- **Same rows, same rules.** Column names, defaults, tombstones, `client_updated_at` as the only conflict input, and every merger match the Kotlin code. If you change one side, change the other.
- **Pass-through payloads.** A reading's `payload` and a daily draw's data are stored as the JSON the server sent and written back untouched, so fields the web doesn't know about survive.
- **Kotlin omits default values on the wire.** Every decoder in `cloud/rows.ts` fills the Kotlin default for a missing field.
- **Known quirk, kept on purpose:** single-record collections (settings, profile, attunement) never reach their merger, in Kotlin or here, because the outbox key is `self` and the server key is the user id. They resolve as last-write-wins. Fix it in both places or neither.

## Security model

- **No server, no secrets.** Only the publishable Supabase key ships, and every table is behind RLS. `cloud/client.ts` refuses to start with a secret key.
- **PKCE auth.** OAuth and email links carry a one-time code, never tokens. The code is stripped from the address bar after use.
- **Strict CSP:**
  - `script-src 'self'`, so no inline script and no eval.
  - `require-trusted-types-for 'script'` + `trusted-types 'none'`, so `innerHTML` and similar sinks throw.
  - `connect-src` is limited to the app and `app.duosages.com`, so a stolen token has nowhere to go.
  - `frame-ancestors 'none'`.
  - Verified in the built app: injected markup, an outside image and an outside fetch are all blocked.
- **Session in localStorage.** This is supabase-js's default. An httpOnly cookie would need a server; the CSP above is what makes this acceptable.
- **Errors shown to people never name a table, URL or status.** Same rule as the app's `checkNoDeveloperStrings`.

## Before it can go live (needs a person, not code)

1. **Supabase → Auth → URL Configuration → Redirect URLs.** Add the web origins, for example `http://localhost:5173/**` and the production origin. Without them, Google sign-in, confirmation emails and reset links come back to the Site URL instead of the web app. Email + password sign-in works without this.
2. **Hosting.** `vercel.json` is ready (SPA rewrite, security headers, immutable caching for hashed assets), and `dist/_headers` covers Netlify/Cloudflare Pages. Nothing has been deployed.
3. **Deck CDN.** The app reads decks from `/cdn/…` on its own origin. The host forwards that path to `cdn.duosages.com`: the Vite proxy in development, the rewrite in `vercel.json` (or `public/_redirects`) in production. Same origin means the bucket needs no CORS and the CSP stays `'self'`. To serve straight from the CDN instead, add CORS on the bucket and the host to `img-src`/`connect-src`.

## Phases

1. ✅ Foundation, sign-in (email, Google, reset, confirmation), IndexedDB + sync engine, onboarding, profile, tab shell
2. ✅ Ask → safety check → ritual (coins, shuffle storm, pick, reveal) → oracle → reading → journal + thread
   - Coins by hand are tap / Space on the web; the phones' shake-to-cast and hand shuffle (accelerometer) are not ported yet.
   - Not yet: voice switching (revoice), distilling a reading into the attunement, choosing a spread (uses the Settings default), I Ching deck plates.
3. ✅ Sessions: the intake (talk before a session exists, the question the Sages find, the spread they suggest), replies inside a session, casting from a session (the ritual and the reading as phases of the same page), notes to self, rename / set aside / close / delete. Home lists sessions with their last line. Journal with search, filters and paged rendering; notes on readings. Daily draw with Both / Tarot / I-Ching, save to journal, talk it through. Each reading is distilled into the attunement, as on the phones.
   - Not yet: reporting a reply, the Sages' proactive check-ins and nudges (existing check-ins show and can be answered), private sessions on Home.
4. ✅ You: profile (name, birth date), sync, sign out, membership (read from the account, never sold here), reading preferences (default spread, voice, depth, reversed cards, cast for me), daily, appearance & sound. Deck libraries for Tarot and I Ching with previews, Plus deck selections and deck credits, and the decks each account may use (a lapsed deck falls back to the default). What the Sages notice: confirm, reword, remove, mark practices answered, forget. Writing notes follows the Plus Journal rule.
   - Not yet: notifications / push, app lock, shake-to-cast settings (no motion casting on the web yet).
5. ✅ Account & security: devices signed in (this browser checks in as "Chrome on macOS" etc.), recent sign-ins, sign out one device or all others, delete the account (typed email confirmation, then this browser is wiped and signed out). Support: conversations, starting one (diagnostics attached, nothing from readings), replies with live updates. Notices, with anything critical lifted to the top. Feedback: overall stars plus a few words, the parts you've tried, and "Feedback you've sent" with replies. Export & Import in the phones' archive format (`duosages.archive` v1, so a web export opens on a phone and the other way round), choosing parts, newer copies win, observations unioned. Manage your data: delete sessions, readings, what the Sages noticed, or all of it, as tombstones that reach every device. "Report this reply" by long press or right-click on a Sage reply, and "Report this reading" at the foot of a reading.
   - Checked in the browser pane read-only on a real account: nothing was sent, submitted or deleted. Not exercised live: sending a ticket, feedback or a report, signing a device out, importing, the bulk deletes, deleting an account.
   - Plan and payment notices open You, since the web sells nothing.
