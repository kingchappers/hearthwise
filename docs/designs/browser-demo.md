# Browser demo of Hearthwise

*   **Author:** kingchappers
*   **Status:** Built (2026-12-01), apart from the first deploy, which is the author's. Revised after review and re-audited once (2026-11-29). Differences from the plan are under "Build notes". Review reports: `reviews-browser-demo/consolidated_review_report.md`. Brief: `docs/designs/browser-demo-concepts-brief.md`.
*   **Date:** 2026-11-29
*   **Tracking:** Linear HOA-65

--------------------------------------------------------------------------------

## Overview

A public demo that lets a stranger try Hearthwise in a browser with no account. The demo build runs the app's own server code inside the page, over an in-memory store, and answers every request from there. The data is invented, and its dates are worked out from today's date. A demo banner holds a person switch, so the visitor can see the app as either of two people: a proposal, a money entry waiting for agreement, a held project step, and a private event that shows as "Busy". Nothing is saved. Reloading the page, or pressing "Reset demo", returns it to the start. Cloudflare Pages hosts it as its own project.

## The Problem

Hearthwise is for two people, and its value is in how their views interact: a proposal waits for the other person's say, an entry waits to be agreed, a step is held, a private event shows as "busy". A person who has not signed up cannot see any of that, and the only way to try the app is to make an account and invite someone. Hoardwise, the sibling app in `~/Projects/hoardwise`, has a browser demo for one person. Hearthwise needs one that shows both.

## Goals

*   A visitor opens the demo on a phone or computer with no account, and each of these works as either person: add a task, tick a shopping item, open a recipe, set a dinner on a day, agree or ask to check a money entry, add a calendar event, and take a project step.
*   The visitor switches person without reloading and sees the other person's view: a proposal waiting for their say, a money entry waiting for their agreement, a step held by the other person, and the private event as "Busy" only.
*   Every request is answered in the page. This is enforced three ways: a bundle check fails on named markers (`node:`, `web-push`, `hoardwise`, `amazonaws.com`), a Content-Security-Policy sets `connect-src 'self'`, and a browser test, served with those headers, fails on any request that leaves the demo's origin or any `securitypolicyviolation`.
*   Reloading, or "Reset demo", rebuilds the seed from the current date, and nothing from an earlier visit is restored.
*   The demo banner shows on every page and says it is a demo and nothing is saved.
*   Calendar links and notifications show a short note instead of acting. The household invite is not offered (the seeded household already has two people), and sign out and removing a member are not offered. A browser test presses each remaining control and finds no console error and no failed request.
*   `yarn build` fails if `build/client` contains the demo marker. The demo bundle contains no server-only code.
*   The demo's text passes the same banned-word tests as the app. The banner, person switch and note pass `expectNoViolations`. A browser test measures their controls at 360px wide at each text size the app offers (Standard, Large, Largest): each is at least 44px high and nothing overflows.
*   A manual deploy to `hearthwise-demo` cannot reach the data table, the real app's AWS role, or any Hoardwise resource, because the demo build holds no credentials and the first deploy uses a token scoped to that one Pages project.

## Non-Goals

*   No real accounts, sign-in, push, calendar feed fetching, invites or email.
*   No browser storage that survives a reload. The demo replaces `localStorage` and IndexedDB with in-memory copies, and registers no service worker.
*   No analytics or tracking of visitors.
*   No change to `infra/`, to `.github/workflows/yarnBuild.yml`, or to the behaviour of anything under `src/` outside `src/demo/`.
*   No offline or slow-network demonstration: an in-memory answer never times out.
*   No recorded tour (see Alternatives).
*   No custom hostname.
*   No automated deploy workflow in this ticket. A manual `wrangler pages deploy` is the first release; the workflow is a second ticket.

## Critical User Journeys (CUJs)

### CUJ 1: First visit

*   **Given**: A person opens the demo link on a phone.
*   **When**: The page loads.
*   **Then**: The app is open as Mara, with data in every area. The demo banner shows that this is a demo, that nothing is saved, a "Reset demo" button and the person switch.

### CUJ 2: Both sides of a proposal

*   **Given**: The visitor is Mara. The seed has a task of Theo's with a change Mara has proposed, waiting for Theo.
*   **When**: The visitor switches to Theo.
*   **Then**: Theo's view shows the proposal waiting for his say. The visitor accepts it, switches back to Mara, and sees it accepted.

### CUJ 3: A private event

*   **Given**: The seed has a private event owned by Mara.
*   **When**: The visitor opens the calendar as Mara, then as Theo, then as Mara again.
*   **Then**: Mara sees the details. Theo sees only "Busy". The details never appear for Theo, including after a refetch or from the query cache.

### CUJ 4: Something that needs a real account

*   **Given**: The visitor opens Settings or the calendar.
*   **When**: They open the Calendars sheet or the Notifications section.
*   **Then**: Each shows a short note that this needs a real account and what it does there. The household invite does not appear (the household has two people), and sign out and removing a member are not offered.

### CUJ 5: Reset

*   **Given**: The visitor has changed things.
*   **When**: They reload, or press "Reset demo".
*   **Then**: The seed is rebuilt from the current date and the earlier changes are gone.

### CUJ 6: A tab left open across a redeploy

*   **Given**: The visitor's tab is open when the demo is redeployed.
*   **When**: They open a page whose files have been replaced.
*   **Then**: React Router reloads the page itself, and the demo starts again from the seed. This is the existing behaviour for a missing route file, and for the demo it acts as a reset.

## Proposed Architecture

```text
Real build (yarn build)                 Demo build (yarn build:demo, VITE_DEMO=true)
  app/ screens, unchanged                 the same screens
  real storage, service worker            in-memory localStorage and idb-keyval, no service worker
  fetch to the Lambda API                 fetch taken over (app/demo/installFetch.ts)
                                            -> router (explicit route list, src/demo/api.ts)
                                            -> MemoryStore, seeded at start-up (src/demo/seed.ts)
                                          local sign-in mode, current person held by the takeover
                                          demo banner with the person switch (app/demo/)

Everything runs in the visitor's browser. No request leaves the page.
```

### Evidence from the bundling spike

A throwaway Vite build on 2026-11-29 bundled the demo route groups for the browser. It showed that `registerApiRoutes` cannot be bundled as it stands, because `src/calendar/fetcher.ts` imports `node:zlib`. It showed that the build succeeds when three things are replaced: `node:crypto`; the four calendar modules `fetcher`, `secret`, `parseIcs` and `feedRuntime` (`src/api/calendar.ts` reaches them through `feeds.ts` as well as `feedRuntime.ts`); and the lazy `./dynamo` and `./sqlite` imports in `src/store/index.ts`. Result: the core, household, task, shopping, meal, money, project and calendar route groups bundled to about 272 kB (54 kB gzipped). The spike proved the bundle builds, not that it runs.

### The build seam

*   `VITE_DEMO=true` selects the demo. `scripts/build-demo.cjs` sets it, sets `BUILD_DIR=build/demo`, supplies dummy Auth0 values, and refuses to run if real `VITE_AUTH0_*` values are set. The demo reads no secret.
*   `app/entry.client.tsx` starts the demo before the app hydrates, through a guarded dynamic import, and skips hydration if start-up fails. This is the pattern of Hoardwise's `app/entry.client.tsx` and `app/demo/start.ts`.
*   The Node-only replacements (`node:crypto`, the four calendar modules, the store imports) apply in every build, like Hoardwise's `stubServerStores`: Rollup resolves the guarded import in every build, so a plugin active only under the flag breaks `yarn build`. Each is scoped to imports made from files under `src/`, so it cannot change an import made by `app/` code. The `idb-keyval` replacement and the PWA change apply only when `VITE_DEMO=true`, because real app code (`app/lib/persistedCache.ts`) imports `idb-keyval`. A test builds without the flag and checks the real `idb-keyval` is still bundled.
*   The demo marker (`DEMO_MARKER`, in `src/demo/marker.ts`) is imported by `app/demo/start.ts`, `app/demo/installFetch.ts` and the `idb-keyval` replacement, so it appears in the bundle only if one of them is. `DemoBanner`, `DemoNote` and `isDemo()` are small and do not import the marker; they ship in the real bundle and render nothing unless `isDemo()` is true. The guard in `entry.client.tsx` is written as the literal `import.meta.env.VITE_DEMO === 'true'`, so Vite removes the dynamic import in a production build. `scripts/check-demo-build.mjs` reads the marker with a regular expression from `src/demo/marker.ts`, as Hoardwise's does.
*   `scripts/check-demo-build.mjs --production build/client` runs in `yarn build` right after `react-router build`, and fails if any file in `build/client` holds the demo marker. `--demo build/demo/client` runs in `yarn build:demo`, and fails on `node:`, `web-push`, `hoardwise` or `amazonaws.com`. It also writes the demo's `_headers` and `_redirects` files into the demo output.
*   `scripts/build-demo.cjs` spawns `react-router build` with the demo environment, and `build:demo` then runs the checker. Neither runs `build-static-handler.cjs`, which writes real Auth0 values into `build/client`.

### The in-memory API

`src/demo/api.ts` builds a router, registers an explicit list of route groups from `src/demo/routes.ts` (core, households, tasks, items, meals, money, projects and calendar, not push), and calls `setStore(new MemoryStore())`. `app/demo/installFetch.ts` replaces `window.fetch` for same-origin `/api/*` and `/config.json`, builds the API Gateway event the handlers read, and calls `router.dispatch(event, userId)`. It sits under `app/` because `src/calendar/__tests__/noOtherFetch.test.ts` forbids any other `fetch` use under `src/`. Every answer carries an `X-Demo` header.

Replacements in the demo bundle:

| Real module | Replacement | Why |
|-------------|-------------|-----|
| `node:crypto` | `src/demo/shims/crypto.ts`: `randomUUID` from the Web Crypto global; `createHash` and `randomBytes` throw | invites and push use them, and the demo never runs them |
| `src/calendar/fetcher.ts`, `secret.ts`, `parseIcs.ts`, `feedRuntime.ts` | `src/demo/shims/calendarNode.ts`, exporting every name the demo's code imports from them: `userCodeFor`, `encryptLink`, `decryptLink`, `getFeedDeps`, `fetchFeed`, `parseIcs` and `loadCalendarKey` (the types are erased); the functions return a failed result or throw | feed links need the network and a key; feed writes never reach them (below) |
| `./dynamo`, `./sqlite` imports in `src/store/index.ts` | `src/demo/unavailableStore.ts`, exporting `DynamoStore` (with a static `fromEnv`) and `SqliteStore`, which throw when used | no database in the browser |
| `idb-keyval` (only when `VITE_DEMO=true`) | `src/demo/shims/idbKeyval.ts`, a `Map` with `get`, `set` and `del` | the saved cache and `clearUserCache` use it |

Feed writes and push are answered before dispatch, in `installFetch.ts`: any non-`GET` request under `/api/hh/calendar/feeds` and any request under `/api/push` gets status 501 and `{ "error": "demo_unavailable", "feature": "feeds" | "push" }`. Reads of feeds and imported items are the real routes over the store and return empty lists. The hourly refresh, the reminder job and the scheduler are not started. `notifyOther` finds no push sender and does nothing.

### Storage

`app/demo/start.ts` installs an in-memory `Storage` (with `key`, `length`, `getItem`, `setItem`, `removeItem` and `clear`) over `window.localStorage` and `window.sessionStorage` with `Object.defineProperty(window, name, { value, configurable: true })`, before the app hydrates. A plain assignment is ignored by browsers. With the `idb-keyval` replacement, the saved cache, the stored user (`hearthwise-user`), the device keys, preferences and `clearUserCache` all run unchanged against memory. A reload starts with empty maps, so reset needs no clearing step, and a database left by an earlier visit is never opened. Mantine's colour-scheme choice, set under Settings, Appearance, is kept in memory too. A visitor's text size is also kept in memory only. The inline text-size script in the page head reads the real `localStorage` before the replacement is installed and finds nothing on the demo's own origin; `TextSize` sets the size after the app hydrates.

### Identity and the person switch

*   The demo uses the app's existing local sign-in mode. `installFetch.ts` answers `/config.json` with `{ "auth": "local" }`, and answers `/api/auth/me` and `/api/auth/status` itself, because those routes are not in `registerApiRoutes`. `/api/auth/me` returns `{ userId, email, displayName }` for the current person, the way a session cookie would in real local mode; `/api/auth/status` returns `{ setupRequired: false }`. Sign out is not offered, so `/api/auth/logout` is never called; any other `/api/auth/*` request gets the 501 reply. The takeover only ever dispatches as a seeded member, so no request is refused with a 401, which would otherwise show the sign-in form.
*   The takeover holds the current person (Mara or Theo) and passes that user id to `router.dispatch`. It counts requests in flight. The two people are written into the store as household members directly, because the normal route is an invite with a token.
*   The person switch, in the demo banner, does this in order:
    1.  Show a loading placeholder in place of the page content (`MainContent`), so no screen renders one person against the other's data. The "switching" flag lives in a module-level store (`app/demo/switchPerson.ts`), not in component state: `HouseholdProvider` sits above the whole app in `app/root.tsx`, so step 5 remounts the layout, the banner and every component state in them. `LayoutShell` itself stays mounted, because its effect is what stores the new user.
    2.  Wait until no demo request is in flight.
    3.  Set the current person in the takeover.
    4.  Run `refreshLocalAuth()`, so the signed-in user changes.
    5.  Wait until the stored user is the new person, through `subscribeStoredUser`. `LayoutShell` writes it, `HouseholdProvider` then builds a new client for that person, and the previous person's cache and device keys are removed by the existing sign-in-change rule. The first load also remounts once, when the stored user goes from none to Mara.
    6.  Remove the placeholder and refetch.
*   Because device keys are removed on a switch, a half-typed draft is lost when the visitor switches. This is accepted.
*   The switch is not authentication and gives no privilege either person lacks in the app.

### The seed

`src/demo/seed.ts` writes the household and the two members straight into the store, then adds everything else through the API, so per-field times, agreement and holds follow the real rules. `src/demo/people.ts` holds the two people (ids, names Mara and Theo, mark colours `hearth` and `honey`). The household time zone is the visitor's browser zone, so Today matches their clock. All dates are worked out from today's date by one function. Names, emails and any link are invented, and emails use `example.invalid`.

| Area | Seed |
|------|------|
| Tasks | 6: two with repeat rules, one of Theo's with a change Mara proposed that waits for Theo, one marked small |
| Shopping | 6 items, one ticked |
| Recipes | 2, with ingredients and steps |
| Dinners | the next 4 days planned: three recipes and one named dinner |
| Money | an expense waiting for Theo's agreement, an agreed expense, and a loan of £300.00 with two payments totalling £120.00; `src/demo/seedFacts.ts` holds the expected `computeTotal` and `loanProgress` figures |
| Calendar | 4 events: a shared dinner out, Mara's private appointment, a work event of Theo's, one all-day |
| Projects | "Paint the hall": 4 ordered steps, one held by Theo, one with an energy mark, 3 materials |

### Unavailable features

Each place where a real-person feature would appear shows `app/demo/DemoNote.tsx` when `isDemo()` is true, or is hidden. The touch points are:

*   `app/routes/settings.tsx`: the Notifications card (push check, reminders and quiet hours, which call `Notification.requestPermission`) is replaced by the note; the "Signing in" card, with its session text and the Sign out button, is hidden.
*   `app/components/household/Members.tsx`: "Remove from household" is hidden, so the visitor cannot leave the demo with a non-member. `InviteLink` is unchanged: it renders only when the household has fewer than two members, and the seeded one has two.
*   `app/routes/plan.calendar.tsx` and `app/components/calendar/FeedsSheet.tsx`: the sheet shows the note in place of its form. The sheet's existing text is kept for the real build, because the calendar wording scan reads it.
*   `app/components/shared/LetThemKnow.tsx`: renders nothing in the demo ("Tell {name} when I save a change").
*   `app/components/authentication/Profile.tsx`: the account button shows the avatar with no menu, because "Logout" is its only item.
*   `app/components/layout/DefaultLayout.tsx`: the demo banner and the switching placeholder.
*   `app/lib/guideContent.ts`: one list of entries (offline, install, notifications) that the demo build filters or replaces, so the in-app guide does not describe sign-in, installing or notifications that the demo cannot do. The existing guards still cover the file.
*   `app/root.tsx` and `app/lib/serviceWorker.ts`: no service worker registration, and the manifest link is left out of `links` in the demo build.
*   `app/entry.client.tsx`: the start-up above.
*   `app/components/settings/PushPrompt.tsx` is unchanged. It shows only when `/config.json` carries a push key (`PushPrompt.tsx:31`), and the demo's config has none; a test checks that.

The 501 replies above are a safety net: no screen in the demo should send those requests.

### Start-up failure and a redeploy

`app/demo/start.ts` shows, in place of the page, "The demo could not start. Reload the page to try again." (or, outside a secure context, "The demo needs a secure connection (HTTPS).") if seeding or the takeover fails, and does not hydrate. A redeploy while a tab is open needs no code: React Router loads each route file with a plain `import()` and, when that fails, reloads the page. `_redirects` answers a missing hashed file with the HTML page, which fails the import the same way, so the page reloads and the demo restarts from the seed. Vite's `vite:preloadError` event does not fire for these files, so the design uses none.

### Hosting

A separate Cloudflare Pages project, `hearthwise-demo`, on its `pages.dev` host. The first release is deployed by hand: `wrangler pages deploy build/demo/client --project-name hearthwise-demo`. The checker writes into the demo output only (never `public/`, which `build/client` also copies):

*   `_redirects`: `/* /index.html 200`.
*   `_headers`: `Content-Security-Policy` with `default-src 'self'`, `script-src 'self'` plus the hash of every inline script in the built `index.html` (React Router's hydration script, Mantine's `ColorSchemeScript` and `TEXT_SIZE_SCRIPT`), `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`, `font-src 'self' data:`, `connect-src 'self'`, `frame-ancestors 'none'`; `Referrer-Policy: no-referrer`; `X-Robots-Tag: noindex`. Cloudflare limits a header line to 2,000 characters, so the CSP is checked against that.

Copying from Hoardwise is only from commit `b50544f`, and every `budget` name is renamed by hand. The Cloudflare token is limited to Pages edit on `hearthwise-demo`. `docs/DECISIONS.md` records it.

## Risks & Mitigations

*   **A private event leaks across the switch**: the switch unmounts the page, waits for requests, changes the person, and lets `HouseholdProvider` build a new client. Isolation tests (Phase 1 spike, then Phase 4) check a private event, an own-only setting and cached lists. If the spike fails, the design is revised before more is built.
*   **Old state survives a reload**: `localStorage`, `sessionStorage` and `idb-keyval` are replaced with memory. A test spies on `indexedDB.open` and fails if it is called.
*   **Server-only code reaches the browser**: the replacements, the explicit route list, and the `--demo` bundle check.
*   **Demo code reaches the real app**: `yarn build` runs the `--production` check, and it fails on the demo marker. The Node-only replacements apply only to imports from `src/`, the `idb-keyval` replacement only under the flag, and a test checks the real `idb-keyval` is still bundled.
*   **The demo drifts from the real server**: it runs the real handlers over the real store. The seed passes the app's validators, and a test checks the seed's known figures. A new route group must be added to `src/demo/routes.ts` or its absence is noticed when a screen fails in the browser smoke test. `CLAUDE.md` gets one sentence: a feature that adds data adds seed data.
*   **A shim builds but fails at run time** (a missing `process`, `Buffer` or `process.env`): a Chromium smoke test loads the built demo, with the generated headers, and checks the first screen renders as Mara with no `securitypolicyviolation`. It runs before the later features are built.
*   **Start-up fails**: the start-up message above, with a test. A redeploy under an open tab reloads the page and resets the demo.
*   **A second tab**: each tab has its own memory and its own replaced storage, so one tab cannot affect another.
*   **A copied workflow names the other app's project**: no workflow is copied in this ticket. The manual deploy command names `hearthwise-demo`.
*   **A secret in a public repo**: the demo reads none, and `build-demo.cjs` refuses real Auth0 values.
*   **Abuse**: there is no server and nothing is shared between visitors. Free text stays in one tab. The demo never asks for notification permission, and nothing renders a typed link as an address.
*   **Size**: the spike bundle is about 54 kB gzipped for the routes. The built size is checked against Cloudflare's limits in Phase 6.
*   **Time**: a tab open past midnight keeps the old seed; "Reset demo" fixes it. A frozen-clock test covers midnight, a week boundary and a clock change.
*   **Browser floor**: the demo needs a secure context (`crypto.randomUUID`) and a current browser, and says so if it cannot start.

## Alternatives Considered

### A: A static recorded tour
*   **Pros**: No code and nothing to break.
*   **Cons**: Nobody can write to it or switch person.
*   **Reason for rejection**: The goal is that a visitor can try each area. A tour can be added to the README later.

### B: Mock Service Worker for the fake API
*   **Pros**: Request-level handlers.
*   **Cons**: It needs a service worker, which the demo does not register. The fetch takeover is one small module.
*   **Reason for rejection**: It breaks the no-service-worker goal.

### C: A real staging environment with seeded data
*   **Pros**: Exactly the real behaviour.
*   **Cons**: It needs a real data store and credentials, which the Goals exclude.
*   **Reason for rejection**: The demo must hold no credentials.

### D: Two tabs or two origins, one per person
*   **Pros**: No switching code.
*   **Cons**: Each tab has its own memory, so a proposal does not cross over. Syncing them adds a second source of truth.
*   **Reason for rejection**: The two views must share one store.

### E: Saving demo state in the browser
*   **Pros**: A visit survives a reload.
*   **Cons**: It leaves visitor state behind and defeats reset.
*   **Reason for rejection**: Reset on reload is a goal.

### F: A runtime "is this the demo" branch through shared screens
*   **Pros**: One build.
*   **Cons**: Every later feature is written twice.
*   **Reason for rejection**: The seam is the build-time replacements, and the listed touch points are the only screen edits.

### G: Calling `registerApiRoutes` and intercepting the push and feed routes in the takeover
*   **Pros**: New route groups appear in the demo on their own, and there is no list to keep.
*   **Cons**: It still needs every Node shim, and a new route that reaches a Node module breaks the demo build instead of being left out.
*   **Reason for rejection**: An explicit list of eight groups fails loudly and is easy to read. The list is in one file.

### H: A new demo sign-in provider with a per-request token
*   **Pros**: A request in flight at a switch keeps its person.
*   **Cons**: A new provider, a token scheme, a change to `AuthProvider.tsx`, and an unanswered question about which `AuthState.mode` it reports. The app already has a local mode that works with no token.
*   **Reason for rejection**: Local mode with a takeover-held person is smaller. The switch waits for requests in flight instead.

### I: Aliasing individual functions in `persistedCache` and `deviceKeys`
*   **Pros**: Precise control.
*   **Cons**: Many importers, and the aliases would have to track the modules' APIs.
*   **Reason for rejection**: Replacing the storage backends (`localStorage`, `idb-keyval`) needs no change to any app module.

### J: A separate repository for the demo
*   **Pros**: Isolation by repository.
*   **Cons**: It copies the app and drifts. The existing repository is public anyway, so the copy hides nothing.
*   **Reason for rejection**: The build seam and the checks give the isolation.

## Detailed Implementation Plan

Build in phases. Every item with code starts with a failing test: write the test, run it, confirm it fails, then write the code. Tests live where vitest runs them: `src/demo/__tests__/` and `src/infra/__tests__/` (project `api`, node) and `app/demo/__tests__/` (project `app`, jsdom). Unchanged: the root `infra/` directory, `.github/workflows/yarnBuild.yml`, `app/sw.ts`, and `src/` outside `src/demo/` (`src/infra/__tests__/` gains a test file).

### Phase 0: Prerequisites (the author)

#### 1. The Cloudflare Pages project
*   Create `hearthwise-demo` and a token limited to Pages edit on that project. Checkpoint: `wrangler pages project list` shows it. This blocks only Phase 6.

### Phase 1: Switch spike (done 2026-11-29, thrown away)

#### 2. A throwaway branch of the demo
*   Build, without tests, the minimum that exercises the switch: the replacements and shims, an in-memory API with the two members written directly and one private event, the fetch takeover, the in-memory storage, local sign-in mode, and a switch button that follows the order under "Identity and the person switch". Serve it with a static server.
*   **Pass**: after switching Mara, Theo, Mara, (a) Theo's calendar shows only "Busy" for the private event and never its title, in the page or in the query cache (the spike exposes the query client on `window` and the check serialises its cache); (b) `indexedDB.open` is never called; (c) `window.localStorage` is the in-memory one; (d) the layout never rendered one person against the other's data.
*   Result: passed on 2026-11-29 and recorded under "Switch spike result". The spike code is deleted; Phases 2 to 4 rewrite it test-first.

### Phase 2: The build seam and the guards

#### 3. `src/demo/marker.ts`, `scripts/check-demo-build.mjs`, `scripts/check-demo-build.d.mts` (Create)
*   Test first, in `src/infra/__tests__/demoBuild.test.ts`: the checker exits non-zero on a fixture directory that holds the marker (`--production`), and on one that holds `node:crypto`, `web-push`, `hoardwise` or `amazonaws.com` (`--demo`); it passes a clean directory; it writes `_headers` with the right hashes and `_redirects`. The checker reads the marker from `src/demo/marker.ts` the way Hoardwise's does.

#### 4. `scripts/build-demo.cjs` (Create), `package.json` (Modify)
*   Test first, in `src/infra/__tests__/demoBuild.test.ts`: the script refuses when a real `VITE_AUTH0_*` value is set. Add `build:demo` (`node scripts/build-demo.cjs && node scripts/check-demo-build.mjs --demo build/demo/client`) and insert `node scripts/check-demo-build.mjs --production build/client` after `react-router build` in `build`.

#### 5. `vite.config.ts` (Modify), `src/demo/shims/crypto.ts`, `calendarNode.ts`, `idbKeyval.ts`, `src/demo/unavailableStore.ts` (Create)
*   Test first, in `src/demo/__tests__/shims.test.ts`: each shim exports the names listed in the table, `createHash` and `randomBytes` throw, `randomUUID` returns a UUID, the `idb-keyval` replacement stores, reads and deletes in memory, and no shim imports a Node network module or calls `fetch` (`noOtherFetch.test.ts` scans `src/demo/`). In `src/infra/__tests__/demoBuild.test.ts`, a build without `VITE_DEMO` still bundles the real `idb-keyval`. Add the plugins as described under "The build seam", and skip `VitePWA` when `VITE_DEMO` is `true`. `react-router.config.ts` is unchanged: it already honours `BUILD_DIR`.

Checkpoint: `yarn test src/demo src/infra`, then `yarn build:demo`, then `yarn build` (the production check passes) and confirm `build/demo/client` is still there afterwards. Check that the container build copies only its named outputs and ignores `build/demo`.

### Phase 3: The API, the seed and start-up

#### 6. `src/demo/routes.ts`, `src/demo/api.ts`, `src/demo/people.ts` (Create)
*   Test first, in `src/demo/__tests__/api.test.ts`: each registered route group answers a request as Mara; a request for a user who is not a member is refused; no push route is registered.

#### 7. `app/demo/installFetch.ts` (Create)
*   Test first, in `app/demo/__tests__/installFetch.test.tsx`: same-origin `/api/*` and `/config.json` are answered locally and other requests pass through; `/config.json` is `{ "auth": "local" }`; `/api/auth/me` returns `{ userId, email, displayName }` for the current person and `/api/auth/status` returns `{ setupRequired: false }`; the in-flight counter rises and falls with requests; non-`GET` requests under `/api/hh/calendar/feeds` and any `/api/push` request return 501 `demo_unavailable`; every answer has `X-Demo`.

#### 8. `src/demo/seed.ts`, `src/demo/seedFacts.ts` (Create)
*   Test first, in `src/demo/__tests__/seed.test.ts`: the counts in the seed table; the seed passes the app's validators; `computeTotal` and `loanProgress` equal `seedFacts.ts`; Mara's private event reaches Theo only as `BusyView`; with a frozen clock at midnight, a week boundary and a clock change, every date equals the value in the test's table.

#### 9. `app/demo/start.ts`, `app/demo/flag.ts`, `app/entry.client.tsx` (Create/Modify), `app/root.tsx`, `app/lib/serviceWorker.ts` (Modify)
*   Test first, in `app/demo/__tests__/start.test.tsx`: `start.ts` defines in-memory `localStorage` and `sessionStorage` that behave as `Storage` (including `key`, `length` and `Object.keys`), takes over `fetch`, seeds, and sets the marker attribute; on failure it shows the start-up message and does not hydrate. `root.tsx` registers no service worker and links no manifest when `isDemo()`.

#### 10. `playwright.demo.config.ts`, `e2e/demo/serve.mjs`, `e2e/demo/smoke.spec.ts` (Create), `playwright.config.ts`, `package.json` (Modify)
*   Test first: `smoke.spec.ts` loads the built demo from `build/demo/client`, checks the first screen renders as Mara, and fails on any request outside the origin and on any `securitypolicyviolation` event. `serve.mjs` is a small static server on port 5198 that applies the generated `_headers` and the `_redirects` fallback. `playwright.demo.config.ts` has `testDir: 'e2e/demo'`, `baseURL: 'http://localhost:5198'`, its own `webServer` (`node e2e/demo/serve.mjs`) and the same one worker. `playwright.config.ts` gets `testIgnore: ['demo/**']` so `yarn test:e2e` and the existing CI job never run the demo specs. Add `"test:e2e:demo": "playwright test -c playwright.demo.config.ts"`.

Checkpoint: `yarn typecheck`, `yarn test src/demo app/demo`, `yarn build:demo`, then `yarn test:e2e:demo`.

### Phase 4: The demo banner and the person switch

#### 11. `app/demo/DemoBanner.tsx`, `app/demo/PersonSwitch.tsx`, `app/demo/switchPerson.ts` (Create), `app/components/layout/DefaultLayout.tsx` (Modify)
*   Test first, in `app/demo/__tests__/`: the banner shows on every page and names the demo, with a "Reset demo" button that reloads; the person switch runs the steps in order and renders the placeholder in between; a private event, an own-only setting and cached lists do not cross a switch; a request in flight delays the switch until it settles; `indexedDB.open` is never called; the banner, switch and note pass `expectNoViolations` and set `minHeight` of at least 44 on their controls. In `e2e/demo/layout.spec.ts`, measured bounding boxes at 360px wide at Standard, Large and Largest show each control at least 44px high and no horizontal overflow. Add the banner to `LayoutShell`, and the placeholder in place of `MainContent`'s children, with its flag in `app/demo/switchPerson.ts`.

Checkpoint: `yarn test app/demo app/components/layout`, then `yarn test:e2e:demo`.

### Phase 5: The unavailable features

#### 12. `app/demo/DemoNote.tsx` (Create); `app/routes/settings.tsx`, `app/components/household/Members.tsx`, `app/routes/plan.calendar.tsx`, `app/components/calendar/FeedsSheet.tsx`, `app/components/shared/LetThemKnow.tsx`, `app/components/authentication/Profile.tsx`, `app/lib/guideContent.ts` (Modify)
*   Test first, in the existing test of each file plus `app/demo/__tests__/DemoNote.test.tsx`: with the demo flag on, each touch point shows the note or is hidden as listed under "Unavailable features" and sends no request; with it off, nothing changes. A test checks `PushPrompt` shows nothing with the demo's `/config.json`. A Playwright case presses the Calendars button and the Notifications section in the built demo and fails on a console error or a failed request. `app/__tests__/wording.test.ts` and `palette.test.ts` already scan `app/demo/`: new text must avoid the banned words, and no demo file may contain `hoardwise`, `budget-app` or the banned colour names (`palette.test.ts` fails on them, comments included, so copied Hoardwise code is renamed).

Checkpoint: `yarn test`, then `yarn test:e2e:demo`.

### Phase 6: Checks in CI, docs and the first deploy

#### 13. `.github/workflows/demoCheck.yml`, `src/demo/__tests__/builtDemo.test.ts` (Create), `package.json` (Modify)
*   Test first: `builtDemo.test.ts` reads `build/demo/client` and checks `index.html`, `_headers` and `_redirects` exist, the CSP has `connect-src 'self'` and a hash for every inline script in `index.html`, and no file holds a forbidden string. It skips when the output is missing unless `REQUIRE_DEMO_OUTPUT=1`, the pattern of `buildOutputs.test.ts`. Add `"test:demo": "REQUIRE_DEMO_OUTPUT=1 vitest run src/demo/__tests__/builtDemo.test.ts"`.
*   `demoCheck.yml` runs on pull requests with no secrets and no AWS role: checkout, Node and yarn set up as in `yarnBuild.yml`, `yarn install --frozen-lockfile`, `yarn typecheck`, `yarn build:demo`, `yarn test:demo`, `yarn playwright install --with-deps chromium`, and `yarn test:e2e:demo`. `yarnBuild.yml` is unchanged.

#### 14. `docs/MANUAL-CHECKS.md`, `CLAUDE.md`, `docs/DECISIONS.md` (Modify)
*   Manual checks: open the deployed demo with the network panel open and confirm no request leaves its origin and no storage is written; switch person on a phone; open the private event as each person and confirm Theo sees only "Busy". `CLAUDE.md` adds `build:demo`, the `src/demo/` and `app/demo/` entries, and: "A feature that adds data adds seed data to `src/demo/seed.ts`." `docs/DECISIONS.md` records the Cloudflare token, its scope and its owner.

#### 15. The first deploy (the author)
*   Run `yarn build:demo`, then `wrangler pages deploy build/demo/client --project-name hearthwise-demo`. Checkpoint: the `pages.dev` URL loads as Mara, and the network panel shows no cross-origin request.

### Verification Plan

| Goal | Check |
|------|-------|
| Every area works as either person | `smoke.spec.ts` and the Phase 4 tests |
| The switch shows the other person's view without a leak | the Phase 1 spike, then `app/demo/__tests__/` |
| No request leaves the page | the `--demo` bundle check, the CSP, and the Playwright origin check |
| Reset rebuilds the seed | `start.test.tsx` and the frozen-clock seed tests |
| Banner on every page, accessible | `app/demo/__tests__/` with `expectNoViolations` |
| Unavailable features show a note | Phase 5 tests and the Playwright case |
| No demo code in production | `yarn build` and `src/infra/__tests__/demoBuild.test.ts` |
| Wording | `app/__tests__/wording.test.ts` |
| A deploy cannot reach the data table | the demo build holds no credentials; the token is scoped to one Pages project |

*   **Build**: `yarn typecheck`, `yarn build:demo`, `yarn build`.
*   **Tests**: `yarn test`, `yarn test:demo`, `yarn test:e2e:demo`.
*   **Manual**: the author runs the new lines in `docs/MANUAL-CHECKS.md` against the deployed `pages.dev` URL before sharing it.

## Switch spike result

Run on 2026-11-29 on a throwaway build (the spike code is deleted). The demo was built with `VITE_DEMO=true`, served as static files, and driven in Chrome at 390px wide against `build/demo/client`. The setup was the one in this design: the stand-in plugin scoped to imports under `src/`, the `idb-keyval` replacement and the PWA skip under the flag, an in-memory `localStorage` and `sessionStorage` defined in `start.ts`, the fetch takeover holding the current person, local sign-in mode, and a switch that follows the order under "Identity and the person switch". The seed was one household of two, written directly, and one private event of Mara's, created through the API.

| Check | Result |
|-------|--------|
| The calendar shows Mara the private event's title; her query cache holds it | yes |
| After the switch, Theo's page and his query cache hold none of the title, place or notes, and the page shows "Busy" | yes |
| 272 frames sampled every 15 ms across the switch: frames labelled Theo that showed the secret | 0 |
| Frames labelled Mara that showed only "Busy" | 0 |
| After switching back, Mara sees the title again | yes |
| `indexedDB.open` calls | 0 |
| The browser's own `localStorage` holds `hearthwise-user` (read from a same-origin iframe) | no, `null` |
| Requests to any other origin; console errors | none; none |
| The stored user after each switch | `demo|mara`, then `demo|theo` |

Findings that change the plan: none of the design's decisions failed. `react-router build` with `BUILD_DIR=build/demo` writes `build/demo/client/index.html`, so the build script needs no extra step to produce a single-page entry. The switch worked without a page reload or any change to `HouseholdProvider`, which re-keyed itself from the stored user. One thing to watch in Phase 4: the spike put the placeholder state in a module-level store, as the design says, and that is what kept it across the remount.

## Build notes

What differs from the plan above, as built:

*   **Phase 2 items 3 and 4** adapted Hoardwise's `check-demo-build.mjs`, `build-demo.cjs` and their tests (commit `b50544f`) together, so those tests passed as soon as the adapted code was in. The Hearthwise additions (`web-push`, `hoardwise` and `amazonaws.com` checks, `X-Robots-Tag`, `_redirects`) were added to the tests as well.
*   **The Phase 2 checkpoint** could run `yarn build` but not `yarn build:demo`, because the demo marker is only in the bundle once Phase 3's start-up exists. `build:demo` passed in Phase 3.
*   **An SNS stand-in** (`src/demo/shims/awsSns.ts`) was added. The bundle check found the AWS SDK in the demo bundle, through the lazy `@aws-sdk/client-sns` import in `src/security/events.ts`.
*   **The stand-in plugin** is `scripts/demo-stand-ins.mjs`, tested directly in `src/infra/__tests__/demoBuild.test.ts`, and `vite.config.ts` imports it.
*   **`api.sendAs` and `api.seed`** are on the demo API object, and the seed takes the household's time zone as an option, so the frozen-clock tests can set it.
*   **Responses are recorded in the page** in `switch.spec.ts`: the demo answers inside the page, so Playwright's network log cannot see it. The test wraps the page's `fetch` to record what the calendar route returned to each person.
*   **The Profile menu** is switched off with Mantine's `disabled` prop in the demo, instead of being removed, so the account button still shows who the visitor is.
*   **Not done here:** the first deploy to `hearthwise-demo`, the real-phone checks in `docs/MANUAL-CHECKS.md`, and the publishing workflow (a second ticket).

## Open Questions

*   Which Cloudflare account hosts `hearthwise-demo`, and does the project exist? Owner: the author. Blocks Phase 6.
*   Is a custom hostname wanted later, and on which domain? Owner: the author. Needed before a hostname ticket, not before this one.

--------------------------------------------------------------------------------

*Drafted with EGM*
