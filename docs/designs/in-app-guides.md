# In-app guides: a welcome guide and a Help page

*   **Author:** kingchappers
*   **Status:** Revised after review and re-audited once (2026-11-28). Review reports: `consolidated_review_report.md` and the stage reports beside it.
*   **Date:** 2026-11-28
*   **Tracking:** Linear HOA-66

--------------------------------------------------------------------------------

## Overview

Add two guides inside Hearthwise, written once and shown two ways. "Guide" below means either; "the welcome guide" and "the Help page" name each.

1.  **The welcome guide** (`/guide`) is a short page for someone new. It opens straight after they join or create a household, and can be opened again from the Help page. For the person who made the household it leads with adding the other person. For the person who joined by invite it skips that step, because the other person is already there. Both then see one line on what each area is for.
2.  **The Help page** (`/help`) is for someone coming back to the app. It has a collapsible section for each feature (chores and to-dos, shopping, recipes, dinners, money, calendar, projects) saying what it is for, how to use it well, and an example, plus general tips: working offline, installing on a phone, notifications, and getting back something deleted. A help control in the header opens it. The welcome guide is opened again from the top of the Help page.

Both read from one content file, so the description of an area is written once.

## The Problem

Hearthwise has chores, to-dos, shopping, recipes and a dinner plan, a money tracker, a calendar and DIY projects, shared by two people with proposals, agreements and holds between them. The app has no in-app help. A new person has no way to learn it inside the app, and a person returning after some weeks has no place to look up how a feature is meant to be used.

The guides give both a place to look. They are not a tour of buttons. They say what each area is for and how to use it, in the app's neutral, low-shame wording (`CLAUDE.md`, "Conventions").

## Goals

*   A person who creates a household is led to add the other person, and then sees what each area is for.
*   A person who joins by invite sees what each area is for, with no step to invite anyone.
*   The welcome guide can be left with one tap on "Skip", writes nothing, and is found again from the Help page.
*   The Help page has one section for each feature, with what it is for, how to use it well and an example, and a short set of general tips.
*   Each feature's empty state links to its section in Help with the words "How this works".
*   Wording is held to the same banned-word tests as the rest of the app, including text the guides write across more than one line.
*   A test fails if a tab, the calendar or the projects page has no Help section, or if a guide link points at a route that does not exist.
*   Both pages work offline, at 360px wide, and at every text size in Settings. Each passes `expectNoViolations` and `expectSoundHeadings`, and every control has a 44px minimum height or size set in code.

## Non-Goals

*   No tooltips, coach marks, tours, or hints that can be dismissed.
*   No search, no translation, no screenshots, no video.
*   No step counters or progress pressure, and nothing that blocks the app.
*   No usage tracking, and no stored "seen" record. Nothing is logged, sent or saved when someone opens, skips or finishes a guide.
*   No server change.
*   No demo link. HOA-65 (the demo page) may add one later.
*   Nothing about features that do not exist yet.
*   No Help section for `/settings`, `/deleted`, `/join` or `/welcome`. Deleted things are covered by the general tips.

## Critical User Journeys (CUJs)

### CUJ 1: Creating a household

*   **Given**: A person has just made a household. The other person has not joined.
*   **When**: The household is created.
*   **Then**: The welcome guide opens at `/guide`. Its first section helps them invite the other person, using the same invite link as Settings. The sections after it say in one line what each area is for. A "Skip" link at the top leaves the guide, and the page says the guide can be opened again from Help.

### CUJ 2: Joining by invite

*   **Given**: A person accepts an invite and joins an existing household, with an Auth0 or a local account.
*   **When**: The invite is accepted.
*   **Then**: The welcome guide opens with no invite step and goes straight to what each area is for. Nobody else is sent to it: an invite link, a notification link or any other link opens the page it names.

### CUJ 3: Coming back

*   **Given**: A person is partway through using the app and cannot remember how an area is meant to work.
*   **When**: They press the help control in the header.
*   **Then**: The Help page opens. Each feature is a closed section; opening one shows what it is for, how to use it well and an example. General tips follow. At the top is a link to the welcome guide.

### CUJ 4: An empty screen

*   **Given**: A household has no projects yet.
*   **When**: The person opens Projects.
*   **Then**: The empty state says what is there, and a "How this works" link opens the Help page with the Projects section already open.

### CUJ 5: Offline, and before the other person has joined

*   **Given**: A phone has no signal, and the household has only one member.
*   **When**: The person opens Help.
*   **Then**: The page opens from the app's saved copy. Where a feature needs two people (money), the section says so first, in the same words whether or not the other person has joined.

## Proposed Architecture

Everything is on the device, and nothing is stored. No server, store, API, log or `deviceKeys` change.

```text
Header (DefaultLayout.tsx)             Settings: a "Help" row (second way in)
  [Help control] ----> /help  (Help page, Accordion)
                         |   top link: "Welcome guide" ----> /guide (no state: no invite step)
                         v
app/lib/guideContent.ts  (typed data: AREAS, GENERAL, helpLink)
        ^                         ^
 /guide (welcome view)      /help (one Accordion item per area and per general tip)

Handoff, by router state (nothing stored):
  join (Auth0 or local)  -> navigate('/guide', { state: { due: 'joined' } })
  create                 -> in-memory flag, then the gate's /welcome redirect goes to /guide with { due: 'creator' }
  /guide                 -> reads the state through a guard; shows the invite step for 'creator' with fewer than two members

Empty states (tasks, shopping, recipes, dinners, money, projects)
  "How this works" ----> /help#<area id>
```

### Two new routes, no new tab
`/guide` and `/help` are new file routes (`app/routes/guide.tsx`, `app/routes/help.tsx`). Each wraps its content in `DefaultLayout` like every other route, so both sit behind `HouseholdGate` and are not in `PUBLIC_PATHS`. `/welcome` is not touched except for the redirect below. `NAV_ITEMS` stays six, so its pinned test does not change. The welcome guide's page title is `pageTitle('Welcome guide')` (`welcome.tsx` already uses `pageTitle('Welcome')`); Help is `pageTitle('Help')`. Because the routes are new, `yarn typecheck` (which runs `react-router typegen`) must run before the route tests compile.

### The header control
A help control is added to the group in `AppShell.Header`, before `ColorSchemeToggle`: an `ActionIcon` with `component={Link} to="/help"`, `IconHelp` from `@tabler/icons-react`, `variant="subtle"`, `size="lg"` and `aria-label="Help"`, the same props as `ColorSchemeToggle`. It shows when the session is signed in (`LayoutShell` already knows this), including offline. A person with no household who follows it is sent on to `/welcome` by the gate.

The header's fit at 360px and the largest text size is measured in Phase 3 (item 10). The control is not dropped either way. The rule in `app/app.css` already hides the wordmark below 30em at the large and largest text sizes; if the measurement shows the mark and three controls still clip, the same rule is widened to hide the wordmark below 30em at every text size. A "Help" row in Settings also links to `/help`, a second way in with no layout risk.

### One content file
`app/lib/guideContent.ts` exports plain data and one helper:

```text
Area    { id, title, path, purpose, howTo: string[], example, needsTwo?: boolean }
GENERAL { id, title, lines: string[] }
helpLink(id)  -> '/help#<id>'
```

The areas are fixed:

| id | title | path | needsTwo |
|----|-------|------|----------|
| tasks | Chores and to-dos | `/` | no |
| shopping | Shopping | `/shopping` | no |
| recipes | Recipes | `/recipes` | no |
| dinners | Dinners | `/plan` | no |
| money | Money | `/money` | yes |
| calendar | Calendar | `/plan/calendar` | no |
| projects | Projects | `/plan/projects` | no |

`GENERAL` has four entries with ids `offline`, `install`, `notifications` and `deleted`. The welcome guide shows each area's `purpose` and nothing else from it, so its lines are always derived (`AREAS.map`), never copied. The Help page shows everything. `needsTwo` sections start with a note that the feature needs the other person to have joined. A one-member household sees the same note, so no page reads the member count.

Content rules, so the text needs no further decisions: each area has two to four `howTo` lines and one `example`; each `howTo` line and `example` is at most 20 words and each `purpose` at most 30; a line names a screen only by the label the screen shows (for example "All square", not a description of it); no line uses a word from the global banned list or from the phase lists. In particular the money section says "sharing costs", not "settle", because `COST_VERDICT` bans "settle". The appendix gives the headings, the welcome lines and the first-person tone; the `howTo` lines and examples are drafted from the approved designs for each phase and read by the author before merge.

### The wording tests read the guide text
`readableText` reads only quoted strings that stay on one line and JSX text that stays on one line. It is exported from a test file, `app/__tests__/wording.test.ts` (line 66), and only that file uses it; `sourceFiles` is private there, and `app/__tests__/palette.test.ts` keeps its own copy, which is left alone. (`app/test-utils/readableText.ts` is a different module: it exports `expectReadable`, a size and colour check, and is not touched.) So:
*   `readableText` and `sourceFiles` move to a new module, `app/test-utils/sourceText.ts`, and `wording.test.ts` imports them. Its existing `readableText` cases stay in `wording.test.ts`.
*   `readableText(source, { multiline: true })` also reads template strings and JSX text that span lines. Only `guideFiles()` uses the option, so no existing file is read differently. The new cases for it go in `app/test-utils/__tests__/sourceText.test.ts`.
*   Guide text may therefore be written across lines, and no single-line rule is needed.

### Who sees the welcome guide, and when
Nothing is stored, so there is nothing to expire, clear or go stale. The guide is shown only on the navigation that finishes a create or a join.

*   **Joining by invite.** In `join.tsx`, `AcceptInvite` and `LocalSignup` replace `navigate('/', …)` with `navigate('/guide', { replace: true, state: { due: 'joined' } })`, after `clearInviteToken()` as today. The household has been refetched by then (`useAcceptInvite` awaits it), and a local signup works as the `navigate('/')` already did.
*   **Creating.** `CreateHousehold` runs on `/welcome`, and `useCreateHousehold` awaits the household refetch in its `onSuccess`, so by the time `mutateAsync` resolves the gate has already left `/welcome`. So a component cannot navigate afterwards. Instead `app/lib/guideHandoff.ts` holds one in-memory flag: `CreateHousehold` calls `expectGuideAfterCreate()` before it calls `mutateAsync`, and `cancelGuideAfterCreate()` in its `catch`. `HouseholdGate`'s `/welcome` redirect, when a household exists, goes to `/guide` with `state={{ due: 'creator' }}` if `guideAfterCreateExpected()` is true (a plain read, safe to render twice), and to `/` otherwise. `/guide` clears the flag when it mounts. The flag is not stored, so a reload loses it.
*   **The guard.** `/guide` reads `useLocation().state` through `guideDue(state: unknown): 'creator' | 'joined' | undefined` in `guideHandoff.ts`, which accepts only those two strings. Anything else (no state, a reload that kept old state, garbage) is `undefined` and shows the guide without the invite step.
*   **Nothing else redirects.** The gate never sends anyone to `/guide` from any other path, so an invite link, a notification link or a deep link is never interrupted.
*   **A reload of `/guide`** keeps the router state in browser history, so the creator still sees the invite step if they are still alone, and nobody else is affected.
*   **The accepted cost.** A person who closes the page before the redirect, or who signs in on a new phone, is not sent to the welcome guide. The guide is one link from the top of the Help page.

### The creator's invite step
For `due: 'creator'` the first section shows `InviteLink`, the component `settings.tsx` renders under `data.household.memberCount < 2` from `useHousehold()`. `/guide` uses the same hook and the same condition. Once the other person has joined, the step is not shown. For `due: 'joined'`, and for anyone opening `/guide` from Help, there is no invite step.

### The Help page
*   One `h1` "Help". A link "Welcome guide" to `/guide`.
*   One Mantine `Accordion` with `multiple`, `variant="separated"` and `order={2}`, so each control is an `h2`. Each item has `value` and DOM `id` equal to the area or general id, so `/help#money` points at a real element. The `id` goes on `Accordion.Item`; Mantine builds its own control and panel ids with a different form, and a test checks `document.getElementById('money')` finds one element. All items are closed by default.
*   The open items are controlled state, `useState<string[]>`, seeded from `location.hash` on first render. An effect on `useLocation().hash` adds the matching id to the open items and scrolls its element into view, so following "How this works" while already on `/help` also opens it. An unknown hash is ignored.
*   Each area's panel (`AreaSection`) shows the `needsTwo` note if any, the purpose, an `h3` "How to use it well" over the `howTo` list, and the example. A general item's panel shows its `lines`.
*   No request is made.

### Empty states
Six components get one link, "How this works", an `Anchor component={Link}` to `helpLink(<area id>)` with `minHeight: 44`, shown only in the branch named here:

| Component | Branch | Notes |
|-----------|--------|-------|
| `TaskList` | the `GROUPS.every(… length === 0)` return | |
| `ShoppingList` | `sorted.length === 0` | |
| `RecipeList` | `recipes.length === 0` and not `filtered` | a filtered-empty list, "No recipes match.", gets no link |
| `WeekPlan` | no day in any shown week has a meal | `WeekPlan` has no whole-plan empty state today; when no entry in its `days` prop has a meal, the link is the first child of the outer `Stack`, after the "Add to shopping list" row. Its per-week "Nothing planned yet" is unchanged |
| `money._index.tsx` | `live.length === 0` | |
| `ProjectList` | `projects.length === 0` | the bare `<Text>` becomes a `Stack` with the text and the link; `COPY.empty` is unchanged |

The calendar has no empty state of its own, so it relies on the header control and the Settings row. The link is one small shared component, `app/components/guide/HowThisWorks.tsx`, so the wording and the `/help#<id>` form are in one place.

### Offline
Both routes render from bundled data with no request. `app/sw.ts` registers a `NavigationRoute` bound to `/index.html` and never calls `skipWaiting`, so a new route opens offline without a change to the worker. Help text can lag one app version on a phone that has not relaunched. No automated offline test is added: `e2e/offline/` is a spike that uses no app code. The manual check covers it.

### Wording and accessibility
`guideFiles()` (`guideContent.ts`, `guide.tsx`, `help.tsx`, `app/components/guide/`) is added to `app/__tests__/wording.test.ts`, read with `readableText(…, { multiline: true })` and held to the global banned list and the union of the phase lists: `BANNED`, `BANNED_PHASE_2`, `BANNED_PHASE_3`, `BANNED_PHASE_5` and `COST_VERDICT` as plain checks, and `BANNED_PHASE_4` on lines with whitespace, the same scoping the existing tests use. That bans, among others, assign, claim, lost, stuck, conflict, error, alert and warning in guide text. Words a help text would naturally use ("late", "missing", "owe", "behind", "settle") are avoided; where a section must name a feature that uses one, it uses the screen's own label if that passes. Each route has its own test using `expectNoViolations` and `expectSoundHeadings`, because no test runs on every route.

### Keeping the guides in step
Two guards:
1.  In `app/lib/__tests__/guideContent.test.ts`: every `NAV_ITEMS` path except `/settings`, plus `/plan/calendar` and `/plan/projects`, has an area with that `path`; and every area `path` is a real route. A path maps to a file in `app/routes/` by dropping the leading slash and replacing `/` with `.`; `/` is `_index.tsx`; a path matches `<name>.tsx` or `<name>._index.tsx`. `/help` is checked the same way.
2.  In `app/routes/__tests__/help.test.tsx`: the page renders, and every area and general `id` has an Accordion item with that DOM `id`. Each empty-state test checks its link's `href` equals `helpLink(<area id>)`.

`CLAUDE.md` gets one sentence in the Frontend line: guide text is in `app/lib/guideContent.ts`, and a change to a feature's wording or flow updates its section.

## Risks & Mitigations
*   **The guide goes stale**: the two guards, text kept to purpose and screen labels rather than button paths. A guide that names a label which later changes is not caught by a test (the quotes test was left out, see Alternatives); the cost is one stale line, and the reader checks sections when a screen's wording changes.
*   **The welcome guide is missed**: it is shown only on the navigation that finishes a create or join. A person who closes the page first, signs in on a new phone, or is an existing member sees it only from Help.
*   **The guide interrupts a link**: it cannot, because only the create and join navigations go to `/guide`.
*   **The create handoff fails**: the in-memory flag is set before the request and cleared on failure and on arrival at `/guide`, and a test drives the real gate through a create.
*   **A third header control does not fit at 360px**: measured in Phase 3; the wordmark rule is widened if needed, and the control stays. Settings and the empty-state links are further ways in.
*   **Phone-specific help is wrong**: installing and notification text is short, tied to `docs/MANUAL-CHECKS.md`, and gets a real-phone line; iPhone push needs Add to Home Screen first.
*   **The wording tests miss the new text**: `guideFiles()` is checked to find its files, and multi-line text is read.
*   **Security and privacy**: no new data, request, storage or log. The only inputs are the router state, which the guard narrows to two strings, and the URL hash, which is only compared with known ids.
*   **Size**: the content is a few kilobytes of text in a new route chunk. No lazy loading beyond the route split is added.

## Alternatives Considered

### A: A per-person record in `localStorage`
*   **Pros**: Survives a reload and shows the guide once only.
*   **Cons**: A record with a due marker, a seen marker and an expiry, written at three places, read by the gate, and cleared at sign-out. It raised a race with the household refetch, a clock-skew question and a user id that the local signup does not have until it returns.
*   **Reason for rejection**: Router state does the same job at the point the person finishes a create or join, with no stored state. The cost is that a closed tab mid-redirect loses the guide, which stays in Help.

### B: Keep "seen" on the server, per person
*   **Pros**: Follows a person to every phone and survives a cleared browser.
*   **Cons**: A new setting, validator and route change, and existing members need a rule so they do not all see the guide the day it ships.
*   **Reason for rejection**: It needs a server change for a guide that costs one tap to reopen. The chosen design never shows the guide on a new phone and accepts that.

### C: Reuse `/welcome` for the guide
*   **Pros**: One fewer route name.
*   **Cons**: `HouseholdGate` sends anyone with a household away from `/welcome`, and it is the create-or-join page.
*   **Reason for rejection**: It would break the gate and confuse the two pages.

### D: A seventh tab, or a card in Settings only
*   **Pros**: A tab is always visible; a Settings card needs no layout work.
*   **Cons**: A seventh tab breaks a bar built and tested for six at 44px. A Settings card alone is hard to find from the screen where someone is stuck.
*   **Reason for rejection**: A header control is on every screen, with a Settings row as the fallback.

### E: Content in Markdown or JSON
*   **Pros**: Easier to write long text.
*   **Cons**: Typed data lets the tests check ids and paths, and the area list is small.
*   **Reason for rejection**: With the wording reader extended, TypeScript data can hold the text and be checked.

### F: Hints, tooltips or a tour
*   **Pros**: Help appears where the question arises.
*   **Cons**: Each needs dismissed state, a place on every screen and a test, and tours are hard at phone width.
*   **Reason for rejection**: An empty-state link gives a pointer from six screens with no stored state.

### G: One guide only
*   **Pros**: Half the content and half the upkeep.
*   **Cons**: A returning person has no reference.
*   **Reason for rejection**: Two views of one content file keep the extra cost small.

### H: A quotes test, phrase pins and a no-multi-line test
*   **Pros**: Catch a renamed button or an edited-away heading.
*   **Cons**: Each needs scoping to files and a definition of readable text, and the multi-line test is moot once the reader is extended. Six or seven mechanisms for one content file.
*   **Reason for rejection**: The two route guards cover the stated goal. Add the others if a guide goes stale in practice.

## Detailed Implementation Plan

Build in phases. Each phase leaves the code building and its tests passing. Write each test and confirm it fails before writing the code it covers. The checkpoint after each phase is the command named. Unchanged: `app/sw.ts`, `PUBLIC_PATHS`, `NAV_ITEMS`, `app/lib/deviceKeys.ts`, and everything under `src/`.

### Phase 1: the wording reader and the content

#### 1. `app/test-utils/sourceText.ts` and `app/test-utils/__tests__/sourceText.test.ts` (Create), `app/__tests__/wording.test.ts` (Modify)
*   **Proposed Changes**: First write `sourceText.test.ts`: a multi-line template string and multi-line JSX text are read with `{ multiline: true }` and not without it. Then move `readableText` and `sourceFiles` out of `wording.test.ts` into `sourceText.ts`, add the option, and import both in `wording.test.ts`. `yarn test app/__tests__/wording.test.ts` must still pass unchanged.

#### 2. `app/lib/guideContent.ts` (Create)
*   **Proposed Changes**: Export `AREAS` (the table above), `GENERAL` (four entries), `WELCOME_LINES = AREAS.map(area => area.purpose)` and `helpLink(id)`. Write the content to the rules under "One content file".

#### 3. `app/lib/guideHandoff.ts` (Create)
*   **Proposed Changes**: `guideDue(state: unknown)`, and the in-memory flag: `expectGuideAfterCreate()`, `cancelGuideAfterCreate()`, `guideAfterCreateExpected()`, `clearGuideAfterCreate()`.

#### 4. `app/lib/__tests__/guideContent.test.ts` and `app/lib/__tests__/guideHandoff.test.ts` (Create)
*   **Proposed Changes**: Content: unique ids, non-empty `purpose` and `example`, guard 1 under "Keeping the guides in step", `GENERAL` has the four ids. Handoff: `guideDue` accepts `'creator'` and `'joined'` and nothing else (undefined, null, a string, an object with another value); the flag is set, read and cleared.

Checkpoint: `yarn test app/lib app/test-utils app/__tests__`.

### Phase 2: the two pages

#### 5. `app/components/guide/AreaSection.tsx` and `app/components/guide/HowThisWorks.tsx` (Create)
*   **Proposed Changes**: `AreaSection` renders one area's panel (the `needsTwo` note, purpose, the `h3` "How to use it well", the list, the example). `HowThisWorks` is the empty-state link.

#### 6. `app/routes/help.tsx` (Create)
*   **Proposed Changes**: As under "The Help page". `meta` from `pageTitle('Help')`.

#### 7. `app/routes/guide.tsx` (Create)
*   **Proposed Changes**: `meta` from `pageTitle('Welcome guide')`. One scrolling page. A "Skip" link to `/` first in the page, then the `h1`; the page moves focus to the `h1` on arrival (`tabIndex={-1}` and a focus effect). The first section is `InviteLink` when `guideDue(location.state) === 'creator'` and `useHousehold()` is ready with `memberCount < 2`. Then one line for each of `WELCOME_LINES`, the line "You can open this guide again from Help.", and one link "More detail in Help" to `/help`. While `useHousehold()` is not ready it renders nothing extra (the gate already shows the loader). It calls `clearGuideAfterCreate()` on mount. It renders its content only once the household is ready (it is behind the gate).

#### 8. `app/routes/__tests__/help.test.tsx` and `app/routes/__tests__/guide.test.tsx` (Create)
*   **Proposed Changes**: Each uses `expectNoViolations` and `expectSoundHeadings`; the guide test mocks `useHousehold`, and the help test stubs `Element.prototype.scrollIntoView`, which jsdom lacks. Help: an `h2` for every area and general item, all closed by default; `#money` opens the Money section; a hash change while on the page opens another; guard 2 under "Keeping the guides in step"; the money note appears first; no request is made; controls have `minHeight` or `size` set to at least 44. Guide: the invite step shows for `'creator'` with one member and not for `'joined'`, for a household of two, with no state, or with garbage state; "Skip" goes to `/`; focus is on the `h1`.

Checkpoint: `yarn typecheck`, then `yarn test app/routes`.

### Phase 3: the entry points

#### 9. `app/components/layout/DefaultLayout.tsx` (Modify)
*   **Proposed Changes**: Add the help control to the header group (Phase 3 fit rule below). In `HouseholdGate`, change `if (pathname === '/welcome') return <Navigate to="/" replace />;` to go to `/guide` with `state={{ due: 'creator' }}` when `guideAfterCreateExpected()`, and `/` otherwise.

#### 10. The header fit and `app/app.css` (Manual check, then Modify only if needed)
*   **Proposed Changes**: With the dev server at 360px, text size largest, signed in, check that the mark and the three controls do not overlap or clip. If they do, widen the existing wordmark rule to hide it below 30em at every text size, and update that rule's comment, which still counts four controls. The control stays either way.

#### 11. `app/components/household/CreateHousehold.tsx` and `app/routes/join.tsx` (Modify)
*   **Proposed Changes**: `CreateHousehold` calls `expectGuideAfterCreate()` just before `await create.mutateAsync(...)` and `cancelGuideAfterCreate()` in its `catch`. In `join.tsx`, `AcceptInvite.join` and `LocalSignup.signup` navigate to `/guide` with `{ replace: true, state: { due: 'joined' } }` after `clearInviteToken()`. The "Stay where I am" button still goes to `/`.

#### 12. `app/routes/settings.tsx` (Modify)
*   **Proposed Changes**: A row "Help" linking to `/help`, with a 44px target.

#### 13. Tests (Modify): `app/components/layout/__tests__/DefaultLayout.test.tsx`, `app/routes/__tests__/welcome.test.tsx`, `app/routes/__tests__/join.test.tsx`, `app/routes/__tests__/settings.test.tsx`
*   **Proposed Changes**: Layout: the help control is in the header, named "Help", linking to `/help`; the six tabs are unchanged; on `/welcome` with a household and the flag set, the real gate goes to `/guide` with `{ due: 'creator' }`; without the flag it goes to `/`; no other path is ever redirected to `/guide`. Welcome: a create sets the flag before the request and a failed create clears it. Join: a successful accept lands on `/guide` with `{ due: 'joined' }`; a successful local signup does the same, with the household read as ready (`signupWithInvite` signs in and does not refetch, so if the household were still `none` the gate would send the person to `/welcome` and drop the state, as it does for `/` today); a failed one stays; "Stay where I am" goes to `/`. Settings: the Help row.

Checkpoint: `yarn test app/components/layout app/components/household app/routes`.

### Phase 4: empty-state links

#### 14. Six components (Modify)
*   `app/components/tasks/TaskList.tsx`, `app/components/shopping/ShoppingList.tsx`, `app/components/meals/RecipeList.tsx`, `app/components/meals/WeekPlan.tsx`, `app/routes/money._index.tsx`, `app/components/projects/ProjectList.tsx`: add `HowThisWorks` in the branches in the table under "Empty states". Test first, in `app/components/tasks/__tests__/TaskList.test.tsx`, `app/components/shopping/__tests__/shopping.test.tsx`, `app/components/meals/__tests__/RecipeList.test.tsx`, `app/components/meals/__tests__/WeekPlan.test.tsx`, `app/routes/__tests__/money.test.tsx` and `app/routes/__tests__/plan.projects.test.tsx`: the link is there with the right `href` when empty, absent with items, and absent for a filtered-empty recipe list. `WeekPlan` also gets its own case for the new check (a meal in any week hides the link, which the existing per-week logic, weeks 3 and later only, does not cover).

Checkpoint: `yarn test app/components app/routes`.

### Phase 5: wording test and docs

#### 15. `app/__tests__/wording.test.ts` (Modify)
*   **Proposed Changes**: Add `guideFiles()` (the four paths in "Wording and accessibility"), read with `{ multiline: true }` and held to the lists under "Wording and accessibility", plus one case that `guideFiles()` finds `guideContent.ts`, `guide.tsx`, `help.tsx` and at least one file in `app/components/guide/`.

#### 16. `docs/MANUAL-CHECKS.md` (Modify)
*   **Proposed Changes**: Three lines. (1) On a phone: create a household and see the welcome guide with the invite step; join by invite and see it without one; reload `/` and confirm the guide does not return. (2) The header with the help control at 360px and the largest text size: nothing overlaps or clips. (3) Help opens with no signal; the installing and notification text on a real iPhone and an Android phone.

#### 17. `CLAUDE.md` (Modify)
*   **Proposed Changes**: Add to the Frontend line the one sentence under "Keeping the guides in step". Read the line first so the edit is exact.

### Verification Plan

*   **Compilation/Build**: `yarn typecheck`, then `yarn build`.
*   **Unit and component tests**: `yarn test`, including the new content, handoff, route, layout, empty-state and wording tests.
*   **Manual**: the three lines in `docs/MANUAL-CHECKS.md`, since jsdom does not compute layout and `e2e/offline/` does not run the app.

## Appendix: headings and welcome lines

Page headings: "Help"; "Welcome guide"; "How to use it well"; "Example"; the invite section "Add the other person". Other fixed text: the `needsTwo` note "This needs the other person to have joined."; the empty-state link "How this works"; the Settings row "Help"; the guide's line "You can open this guide again from Help." and link "More detail in Help"; the Help page's top link "Welcome guide". Welcome lines (the `purpose` of each area):

*   Chores and to-dos: Chores and to-dos for the two of you. Add one, say who it is for, and tick it off when it is done.
*   Shopping: One shared shopping list. Add things as you think of them and tick them off in the shop.
*   Recipes: Your household's recipes in one place. Scale them, and add the ingredients to the shopping list.
*   Dinners: The dinner plan for the next few weeks. Put a recipe on a day, and see tonight's dinner on Today.
*   Money: A shared record of costs and loans between the two of you. Each entry waits for the other person to agree.
*   Calendar: One calendar for events, calendars you link, tasks that are due and dinner. Private events show the other person only that you are busy.
*   Projects: Bigger jobs in steps, with materials and a planned day. Take a step so the other person knows you are on it.

--------------------------------------------------------------------------------

*Drafted with EGM*
