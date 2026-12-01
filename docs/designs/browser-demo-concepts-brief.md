# Browser demo of Hearthwise

* **Author:** kingchappers
* **Date:** 2026-11-29
* **Tracking:** Linear HOA-65

## Overview

A public demo that lets a stranger try Hearthwise in a browser with no account. It is a separate build of the same app. Everything runs in the visitor's browser: an in-memory copy of the server answers the app's requests, filled with invented data for a household of two, with dates set relative to today. A banner switches between the two people so the visitor can see a proposal, an agreement request or a hold from both sides. Changes are not saved. A reload, or a "Reset demo" button, returns it to the start.

The demo is meant to be shared by link. It is not a way to run the real app.

## Analysis

The reviewers found the idea feasible but not a copy of the Hoardwise demo. Hoardwise has one person, no offline layer and no service worker. Hearthwise has two people, a saved offline cache, a service worker and server code that cannot run in a browser. Four problems change the shape of the work; the rest are smaller.

**1. The people switch is the hardest part, and it is a client problem.**
The server side is easy: the in-memory API takes a user id on each call. The client is harder. It keeps one saved cache per person, opens the cache of whoever is stored on the device, and deletes the previous person's cache when the person changes. A switch without a reload has to do three things together: change who the demo API treats as the caller, change who the app thinks is signed in, and throw away the old client so nothing from the first person (a private event, a draft, a device-local setting) shows for the second. The private event is the demo's main point, so a leak there defeats it. The local sign-in code sends no identity with a request today, so the demo needs its own sign-in provider that attaches one, rather than a global "current person" variable that would mislabel a request in flight at the moment of the switch.

**2. "Writes reset on reload" is false unless the offline layer is switched off.**
The app saves its lists and every waiting write to IndexedDB and reopens them at launch. In the demo that would restore the last visit's lists over a freshly seeded store and replay old writes against it, with ids and versions that no longer exist. Turning off the service worker is not enough: the saved cache must be off or held in memory, and a leftover cache from an earlier visit must be ignored.

**3. The server's route list cannot be bundled for the browser.**
`registerApiRoutes` pulls in `node:crypto`, `node:fs`, `node:dns`, a worker thread for calendar files and the web-push library. The invite and subscription code uses a synchronous SHA-256 that the browser does not offer. So the demo registers its own route list (core, households, tasks, shopping, meals, money, projects and the calendar event routes) and answers the feed-link and push routes with a fixed "this needs a real account" reply. The calendar feed code and push code must never enter the demo bundle, and a check must fail the build if they do.

**4. Nothing stops demo code reaching the real app, or real settings reaching the demo, unless a check enforces it.**
Hoardwise runs a check inside its production build that fails on any demo marker, and a second check that fails the demo bundle if it holds server-only code. Hearthwise has neither. The new deploy also adds a Cloudflare token to a public repository, and a copied workflow could name the other app's Pages project (`budget-demo`) or reuse its secret names. Both are real risks and need tests, not care.

**Smaller points the brief carries forward.**

* The seed has to build the household and its two members directly (the normal route is an invite with a token), then add everything else through the API, so per-field times, agreement and holds follow the real rules.
* Seeding "relative to today" needs one date function, a decision on whose time zone, and tests with a frozen clock around midnight, a week boundary and a clock change.
* Sign out, invite links, feed links and push are all reachable from existing screens. Each has to be intercepted before it runs, or the visitor gets an error (banned wording) or is logged out into a login screen.
* The in-app guides (HOA-66) describe sign-in, install and notifications. The demo must not contradict them.
* Hosting is a separate Pages project on its own origin. A subdomain of a real domain risks cookie scope; `pages.dev` first avoids it.
* The offline wording and timeouts cannot be shown, because an in-memory answer never times out. That is a stated limit of the demo.

**Scope warning from the zoom-out review.** Four pieces are separate projects inside one ticket: the people switch, the seed breadth, the explained features, and the deploy pipeline. They can be built in order, but the pipeline hardening (checksums, pinned wrangler, a full CSP) is the part most likely to inflate the ticket. The brief therefore ships the demo first with a manual first deploy and treats automated deploy as a later phase.

## Goals vs. Non-Goals

* **In-Scope Goals**
  * A visitor opens the demo on a phone or a computer, with no account, and tries each area as either person.
  * The visitor switches person without a reload and sees the other person's view, including a proposal, a money entry waiting for agreement, a project hold, and a private event shown only as busy.
  * Every request is answered in the browser. Nothing reaches a real store, a Hoardwise resource or the network.
  * A reload or "Reset demo" returns the demo to its seeded start, with dates relative to today.
  * A banner on every screen says it is a demo and nothing is saved.
  * Sign-in, push, feed links and invites are explained in place, not broken.
  * Wording follows the banned-word tests for every phase, and the demo copy is held to them.
  * A production build contains no demo code; the demo bundle contains no server-only code, no real hostnames and no Auth0 values.
  * The demo is published as its own Cloudflare Pages project, `hearthwise-demo`, on `pages.dev` first.
* **Out-of-Scope Non-Goals**
  * No real accounts, sign-in, push, calendar feed fetching, invites or email.
  * No saved state of any kind: no local storage, IndexedDB or service worker.
  * No analytics, and no tracking of visitors.
  * No server or infrastructure change, and nothing in `infra/`.
  * No recorded tour or screenshots (see Alternatives).
  * No offline or slow-network demonstration.
  * No change to the real app's behaviour. Demo awareness is limited to the banner, the people switch, and one build-time seam.
  * No custom hostname in this ticket.

## Alternatives Weighed

* **A static recorded tour (video or screenshots).** Rejected by author: the ticket asks that a visitor can try each area. A tour costs little and never breaks, but nobody can write to it or switch person. It can be added to the README later.
* **Mock Service Worker for the fake API.** Rejected: it needs a service worker, and the demo has none by design. The fetch takeover Hoardwise uses is about thirty lines and has no worker.
* **A real staging environment with seeded data.** Rejected: it is a real store and a real credential surface, which is what the demo is meant to avoid.
* **Two tabs or two origins, one per person.** Rejected: each has its own memory, so a proposal would not cross over. Syncing them with a BroadcastChannel adds a second source of truth.
* **Saving demo state in the browser.** Rejected by author: reset on reload is the requirement, and a public demo should leave no visitor state behind.
* **A runtime "is this the demo" branch in shared screens.** Rejected: every later feature would be written twice. The seam is the API client and the sign-in provider, swapped at build time.
* **Writing the seed straight into the store.** Rejected for everything except the household and its two members: direct writes skip per-field times, agreement and holds and drift from the real rules.
* **Fixed-date seed.** Rejected: calendar, due dates and the dinner plan go stale. Dates are worked out from today.
* **A separate repository for the demo.** Rejected: it duplicates the code and the repository is public anyway.
* **Reusing `registerApiRoutes` with a long list of stubbed Node modules.** Rejected by author: a long alias list is fragile, and a stub that leaks into the production bundle would break the real calendar and push. An explicit demo route list is smaller.
* **A global "current person" variable in the fetch shim.** Rejected: a request in flight or replayed at the switch is labelled with the wrong person. The sign-in provider attaches the person to each request.

## Key Decisions & Staging for Next Steps

Decisions the author delegated and I made, for review:

1. **Where it runs.** All in the visitor's browser, one store per tab. No server, no Worker, nothing shared between visitors.
2. **Reset.** Reload resets, and a "Reset demo" button reloads. A tab left open past midnight is fixed by the button.
3. **Build seam.** A `VITE_DEMO` build flag. The demo starts before the app hydrates, as in Hoardwise's `app/demo/start.ts`. The build refuses real Auth0 values. A check inside `yarn build` fails if a demo marker is in the production bundle, and another fails the demo bundle on `node:*`, `web-push`, calendar feed code or `hoardwise`.
4. **Routes.** An explicit demo route list. The feed-link and push routes return one fixed "explained" reply.
5. **Identity and switch.** A demo sign-in provider whose token carries the person; the fetch shim reads it and passes it to the router. The toggle updates the stored user, refreshes the local sign-in state, re-keys the client so the old cache is dropped, and refetches. A test proves a private event, an own-only setting and a draft do not cross over.
6. **No persistence.** The persister runs on an in-memory store or is off in the demo build, the service worker and registration are off, the manifest is not linked, and the demo clears any `hearthwise-*` key and unregisters any worker at start.
7. **Seed.** The household and two members are written directly. Everything else goes through the API: two people with different colours; tasks with repeat rules and one proposal; a short shopping list; two recipes and a few planned dinners; a money entry waiting for agreement and a loan with payments; calendar events including one private; a project with an ordered step, an energy mark and a step held by the other person. Two or three records per area, not realistic volume. The household time zone is the visitor's browser zone, so Today matches their clock.
8. **Explained features.** One short note component, with text that follows the banned-word lists, shown where sign-in, sign-out, invite links, feed links and push would be. The demo hides sign out and push set-up. The in-app guide and Help text that describe sign-in, installing and notifications are adjusted or hidden in the demo, and the guide copy stays in `app/lib/guideContent.ts`, not in a third place.
9. **Deploy.** A separate workflow, `demo.yml`, with no AWS role and no access to the real deploy's secrets. A Cloudflare token scoped to Pages edit for `hearthwise-demo` only, stored in a repository environment limited to `main`. The project name is hard-coded, and a test fails if the workflow names any other project, uses an AWS role, or contains a sibling name. The first deploy is manual (`wrangler pages deploy`). Automated deploy follows once the demo works.
10. **Headers.** `_headers` with a Content-Security-Policy whose `connect-src` is `'self'`, `frame-ancestors 'none'`, a referrer policy and `noindex`.
11. **Sibling copying.** Copy from Hoardwise only from commit `b50544f`, name it in the design, and rename every `budget` reference by hand.
12. **Record the decision** that adds a deploy credential to the public repo in `docs/DECISIONS.md`.
13. **Drift guards.** A line in `CLAUDE.md` and a failing test: new routes or `node:` imports that break the demo build fail a normal PR, and the demo build runs on pull requests without secrets.

Order for the draft:

1. **Spike first, time-boxed.** A throwaway `VITE_DEMO` build that imports the route list into the client, to see which `node:` modules fail, and a trial of the identity switch with the persister off. These settle decisions 3 to 6 with evidence.
2. Phase 1: the build seam, the production and demo bundle checks, and the guard tests, before any feature work.
3. Phase 2: the in-memory API, the demo route list, the seed and its tests.
4. Phase 3: the sign-in provider, the banner, the people switch and Reset.
5. Phase 4: the explained features and the guide adjustments.
6. Phase 5: headers, workflow, manual deploy, docs and manual checks.

Open questions for the author:

* Which Cloudflare account hosts the project, and does `hearthwise-demo` exist yet? These are outside the repository and block the first deploy.
* The `demo` environment and token must be created in GitHub and Cloudflare by you.
* Should automated deploy be in this ticket or a second one? (I recommend a second.)
* Should the demo's "Tell them when I save a change" tick be hidden, or say in the demo what it would have done?
* Is a custom hostname wanted later, and on which domain?
