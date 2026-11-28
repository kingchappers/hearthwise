# Calendar weekends view

*   **Author:** kingchappers
*   **Status:** Revised after review, approved to build
*   **Date:** 2026-11-28
*   **Tracking:** Linear HOA-64

--------------------------------------------------------------------------------

## Overview

Add a "Weekends" button to the Calendar page, beside Day and Week. It shows the next four weekends in one scroll. Each weekend is one card with a Saturday section above a Sunday section. Each day lists what the Day and Week views list for it: events, imported calendar items, tasks due, the dinner and planned project days.

It is built on the device from data the app already reads. No server, store or API change.

## The Problem

Two people planning weekend things together have to open the Week view and step forward one week at a time to see what is on. Seeing four weekends takes four visits and some memory. One scroll shows which weekends are free and which are full.

## Goals

*   Show the next four weekends in order from a button on the Calendar page. If today is a Saturday or Sunday, that weekend is the first.
*   Show each day with `buildTimeline`, so the items match the Day and Week views.
*   Say "Nothing on" for a day with nothing in it.
*   Do not let a day read as empty when it may not be. While any source is still loading, or has not loaded, one line says "Some items may not be showing yet". This covers tasks, the plan, projects and imported items, including a read that is paused because the phone is offline.
*   Show another person's private event as busy only, as the rest of the calendar does.
*   Read at 360px wide and at the largest text size.

## Non-Goals

*   No adding or editing here. Tapping an event opens the same detail sheet it opens in the Week view, and editing stays there.
*   No more than four weekends, no paging, no filter and no counts.
*   No expanding of repeating tasks. A repeating task shows on the weekend of its current due date, so weekends two to four can look emptier than they will be. This is accepted: the Day and Week views behave the same way.
*   No "See this day" button, since the Day view is one press away.
*   No server, store, API or log change.

## Critical User Journeys

### CUJ 1: Look at the coming weekends
*   **Given**: It is Wednesday 2 December 2026. Saturday's dinner is planned and a calendar feed has an event on the second Sunday.
*   **When**: The person opens the Calendar page and presses "Weekends".
*   **Then**: Four cards show, headed "5 and 6 December", "12 and 13 December", "19 and 20 December" and "26 and 27 December". The first Saturday shows its dinner and the second Sunday shows the feed event.

### CUJ 2: Open it on a Sunday
*   **Given**: It is Sunday 29 November 2026.
*   **When**: The person presses "Weekends".
*   **Then**: The first card is headed "This weekend" and holds Saturday 28 and Sunday 29 November. The Saturday looks like any other day, with no past, missed or struck-through styling.

### CUJ 3: Something has not loaded
*   **Given**: The phone is offline and the imported items for a far weekend were never saved.
*   **When**: The person opens "Weekends".
*   **Then**: A line above the cards says "Some items may not be showing yet". The cards still show what is known.

### CUJ 4: A private event
*   **Given**: The other person has a private event on a Saturday.
*   **When**: The viewer opens "Weekends".
*   **Then**: That Saturday shows a busy item and the event's title appears nowhere in the page.

## Technical Plan

```text
Calendar page (app/routes/plan.calendar.tsx)
  view: 'day' | 'week' | 'weekends'     third aria-pressed button, no new route
        |
        v
useTimelineSources(view === 'weekends' ? undefined : day)    imported window anchored on today
        |   inputsFor(day), calendar.today, calendar.me, complete
        v
WeekendsView  <- nextWeekends(today, 4)
   one <section> per weekend (h2: "This weekend" or "5 and 6 December")
     one <section> per day (h3 from dayHeading): TimelineList of buildTimeline(day, inputsFor(day), viewer)
```

### Which weekends
`nextWeekends(today, count)` in `src/shared/schedule.ts` returns `{ saturday, sunday }[]`. The first Saturday is `today` on a Saturday, yesterday on a Sunday, and otherwise the coming Saturday: `addDays(weekStart(today), 5)`, or the one before on a Sunday. Each later pair is seven days on. A `count` of zero or less gives an empty list. `today` is `calendar.today`, which is in the household's time zone, not the device's.

### Which data
`useTimelineSources` is called with no day when the view is Weekends, so the imported window is the one for today: `importedWindow` (`app/lib/imported.ts`) runs 42 days from a week before the Monday of today, so it ends 34 days after that Monday. The fourth Sunday is at most 27 days after that Monday, so every weekend is inside it with 7 days to spare. For the same reason it uses the same cache key as the Calendar page when the page is on today. The dinner plan has no upper bound: the server returns days from 14 days before today (`src/api/meals.ts`, `src/meals/plan.ts`), so four weekends fit. The view reads only `inputsFor`, never the raw events, so another person's private event reaches it only as the busy item the server already made.

### `complete`
`TimelineSources` gains `complete: boolean`: true when the tasks, plan, projects and imported reads all have status `ready` (their existing `status` shape). A read that is loading, errored or paused offline is not `ready`. While `complete` is false, `WeekendsView` shows one `role="status"` line, "Some items may not be showing yet", above the cards. Day and Week do not show it; this view is for planning ahead, where a missing item costs more, and changing them is out of scope.

### Each day
`TimelineList` is used as it is: events open the detail sheet through the page's existing `open` handler (which already refuses busy items), tasks, projects and the dinner link to their screens, and an empty day says "Nothing on". Day cards stack Saturday over Sunday at every width, as the Week view lists its days, so there is no grid and nothing that depends on the screen width.

### Wording
New strings are in `app/lib/calendarText.ts`: the weekend heading (`weekendHeading`), and the line "Some items may not be showing yet". The heading is "This weekend" for the first card when today is in it, and otherwise dates with long month names (`formatDay` gives short forms such as "Mon 16 Nov", so it is not reused): "5 and 6 December", "30 November and 1 December", "31 December and 1 January". The section name is its heading (`aria-labelledby`). New multi-word phrases are added to `CALENDAR_PHRASES` in the wording test. The base banned list already bans "overdue", "missed", "late" and "streak" in every source file, comments included, so no change to the lists is needed. The page's single-day "Not saved for offline yet" line is hidden in this view, since the line above covers it.

### Risks and mitigations
*   **A day that reads empty and is not**: the "Some items may not be showing yet" line, which covers loading, failed and offline-paused reads.
*   **Private event leaks**: only `inputsFor` is read; a test puts a private event owned by the other person into the inputs and checks its title is absent from the whole page text and every attribute.
*   **Layout at 360px and large text**: one column at every width, like the Week view; one line added to the manual checks.
*   **Midnight rollover while open**: `calendar.today` is recomputed by the hook, so the list moves on.
*   **Eight `buildTimeline` calls a render**: pure and cheap, no caching.
*   **Phone Back** leaves the Calendar page, since this is a view and not a route. Accepted.

## Alternatives Considered

### A: A new route
*   **Pros**: Phone Back closes it, and it can be linked to.
*   **Cons**: It repeats the page's loading, error and detail-sheet handling. The file must be named `plan.calendar_.weekends.tsx`, because `plan.calendar.weekends.tsx` would nest under a page with no `<Outlet/>`.
*   **Reason for rejection**: Back and linking are worth less than the duplicated handling.

### B: Saturday and Sunday side by side
*   **Pros**: Reads as a weekend at a glance.
*   **Cons**: About 150px a column at 360px. A grid switches on screen width, not text size, so large text still squeezes it on a wider screen. It needs a recorded departure from the Week view and a real-phone check.
*   **Reason for rejection**: The extra cost buys polish, not need.

### C: Inert events with a `readOnly` prop
*   **Pros**: Nothing can be opened or changed from this view.
*   **Cons**: A new prop on a shared component, an optional callback type, and no way to see an event's details.
*   **Reason for rejection**: The detail sheet is the same one the Week view opens. Editing is a deliberate extra press there.

### D: A state on each empty day (loading, not saved, empty)
*   **Pros**: Says what is wrong at the day.
*   **Cons**: Needs an empty-state override in `TimelineList`, three props on `WeekendsView`, an offline rule, and a notice per day that reverses the recorded decision "One notice, not one for each day of a week" (`docs/DECISIONS.md`).
*   **Reason for rejection**: One line above the cards covers the same cases with one flag.

### E: Extend the Week view to several weeks
*   **Pros**: No new view.
*   **Cons**: Four weeks is twenty-eight rows, and most of them are weekdays the two people are not planning.
*   **Reason for rejection**: The point is to see only weekends.

## Detailed Implementation Plan

Build in phases. Each phase leaves the code buildable, and each test is written and seen to fail before the code it covers.

**Phase 1: the weekends.** `src/shared/schedule.ts` (Modify): add `nextWeekends(today: string, count: number): { saturday: string; sunday: string }[]`. `src/shared/__tests__/schedule.test.ts` (Modify): Saturday 2026-11-28 gives 11-28 and 11-29 first; Sunday 2026-11-29 gives the same first pair; Monday 2026-11-30 gives 12-05 and 12-06; Friday 2026-12-04 gives 12-05 and 12-06; a pair across a month (2026-11-28 second pair 12-05); a pair across a year (2026-12-26 then 2027-01-02 and 2027-01-03); the weekends of 2026-03-28 and 2026-10-24 (clock changes) are consecutive days; `count` 4 gives four pairs and 0 or less gives none. Checkpoint: `yarn test src/shared`.

**Phase 2: `complete`.** `app/lib/calendar.ts` (Modify): add `complete: boolean` to `TimelineSources` (see above). `app/lib/__tests__/calendar.test.tsx` (Modify): with the existing mocks, `complete` is false while the projects or imported request is pending or rejected, false while tasks or plan is `loading` or `error`, and true when all four are ready; events are returned in every case. Checkpoint: `yarn test app/lib`.

**Phase 3: wording.** `app/lib/calendarText.ts` (Modify): export `weekendHeading(saturday, sunday, today)` and `SOME_MISSING = 'Some items may not be showing yet'`. `app/lib/__tests__/calendarText.test.ts` (Modify): headings for one month ("5 and 6 December"), across a month ("30 November and 1 December") and across a year ("31 December and 1 January"); "This weekend" when `today` is the Saturday or the Sunday of the pair, and the dates when `today` is a Friday. Checkpoint: `yarn test app/lib`.

**Phase 4: the view.** `app/components/calendar/WeekendsView.tsx` (Create): props `today`, `inputsFor`, `viewer`, `unsavedIds`, `now`, `complete`, `onOpen`. One `section` per weekend labelled by its `h2`; one `section` per day labelled by its `h3` from `dayHeading`; `TimelineList` for each day; the `role="status"` line when `complete` is false. `app/components/calendar/__tests__/WeekendsView.test.tsx` (Create): using `fixtures.tsx` and the task and project builders from `views.test.tsx` (copied), assert four weekends in order, Saturday before Sunday, the first card on a Saturday and a Sunday, each kind of item (event, imported, task, dinner, project), "Nothing on" on an empty day, the status line only when `complete` is false, events call `onOpen` and busy items do not, and that a private `EventView` owned by the other person with the title "Secret dentist" gives a page whose text and every `aria-label` and `title` attribute omit it. Every button and link has `minHeight: 44px` (copy the `noSmallButtons` helper). Checkpoint: `yarn test app/components/calendar`.

**Phase 5: the route.** `app/routes/plan.calendar.tsx` (Modify): move `useState` for `view` above the `useTimelineSources` call; add `'weekends'` to `View`; add the third `aria-pressed` button; call `useTimelineSources(view === 'weekends' ? undefined : day)`; render `WeekendsView` with `calendar.today`, `sources.inputsFor`, `calendar.me`, `calendar.unsavedIds`, `now`, `sources.complete` and `open`; hide the single-day `notSaved` line for this view. The `day` state is untouched, so going back to Day or Week returns to the day that was on screen. `app/routes/__tests__/plan.calendar.test.tsx` (Modify): make the `useTimelineSources` mock a `vi.fn` that records its argument, add `complete: true` to `sourcesOf`, and assert: the button is pressed and Day and Week are not; four weekends show; the hook is called with `undefined` in this view and with the browsed day in the others; going back to Day keeps the browsed day. Checkpoint: `yarn test app/routes`.

**Phase 6: wording test and docs.** `app/__tests__/wording.test.ts` (Modify): add "Some items may not be showing yet" and "This weekend" to `CALENDAR_PHRASES` (`WeekendsView.tsx` is already picked up by the `components/calendar/` rule). `docs/MANUAL-CHECKS.md` (Modify): under "Calendar (phase 4)", add one check: Weekends on a real phone at 360px and the largest text size, with nothing cut off. `CLAUDE.md` (Modify): one sentence on the Calendar line: the weekends view is `WeekendsView`, reads sources anchored on today, and `complete` drives its "Some items may not be showing yet" line. No other doc changes.

### Verification
`yarn typecheck`, `yarn test`, `yarn build`. The manual check above, since jsdom does not compute layout.

--------------------------------------------------------------------------------

*Drafted with EGM, revised after a consolidated review*
