# In-app guides: a welcome guide and a Help page (HOA-66)

* **Author:** kingchappers
* **Date:** 2026-11-28

## Overview

Two guides inside Hearthwise, because the app does a lot and a new person may be overwhelmed.

1. **A welcome guide** for someone new. It shows when they first join and can be opened again later as a page. By the end they have added the other person (if they are the one who made the household) and understand at a high level what each area is for.
2. **A Help page** for someone coming back to the app. It has a section for each feature (chores and to-dos, shopping, recipes and dinners, money, calendar, projects) saying what it is for, how to use it well, and examples, plus general tips.

Both read from one set of text, so the area descriptions are written once.

## Analysis

Six reviewers read the concept. Their findings, merged and in order of weight:

**Things that would break or mislead if left as written**
* `/welcome` is already the create-or-join-a-household page, and `HouseholdGate` sends anyone who has a household away from it. The guide needs its own route, such as `/guide`.
* "Seen the guide" cannot live in `hearthwise.preferences`: it is one object for the whole device, not per person. A per-person device key (`deviceKeys.ts`) is better, but it does not follow the person to a second phone or after a cleared browser, so a long-time user would see the guide again. A per-person server setting (`MemberSettings`, which the app already treats as "yours alone") follows them. Whichever is chosen, existing members must count as having seen it, or everyone sees the guide on the day it ships. Do not use `joinedAt` to decide who is new.
* There is no menu to add a Help item to. Navigation is six tabs (`NAV_ITEMS`), pinned by a test, with no "more" menu. Settings already holds Deleted and Signing in cards, so a "Help and guide" card fits there.
* The wording tests will not see most of the text unless it is arranged for them. They read single-line quoted strings and one-line JSX only, and the phase banned lists apply to named file lists. Content must be single-line strings in a typed `.ts` data file, a `guideFiles()` list must be added, and the guide must follow the union of the phase lists. Natural help wording ("error", "missing", "owe", "behind", "stuck") will trip them.
* The concept said an accessibility test runs on every route. It does not. Each route has its own test, so the new routes need their own, using `expectNoViolations` and `expectSoundHeadings`.
* The invite step needs care. The household creator needs it. The person who joined by invite already has someone to share with, so it should be hidden for them. The invite component shows only while the household has fewer than two members, so use the same condition.
* A guide cannot assume the other person has joined. Until they do, "Ask them to check" and proposals are not usable, and money needs exactly two members.

**Scope and upkeep**
* The scope reviewer's view is that this is two and a half features: one short guide would meet the aim, and the Help manual, the general tips and on-screen hints are the costly, fast-staling parts. The author chose two guides. The risk stays: prose that mirrors the screens goes stale silently.
* Mitigations reviewers agree on: one content module with two views (the welcome is a short view over the same text as Help); keep text at the level of purpose and avoid button paths and screenshots; import the labels the screens use, so a rename breaks a test; a test that each top-level route has a Help section and each "where to find it" link is a real route; a line in `CLAUDE.md` that a change to a feature updates its Help section.
* Hints on screens: do not build them. Extend existing empty states with a "How this works" link to the matching Help section instead. No tooltips, coach marks or tours.

**Behaviour**
* Keep the welcome guide short (three or four screens, or one scrolling page). Skip is one tap and costs nothing, with no "step 2 of 7" counters and no blocking of the app. Prefer a normal page to a modal.
* Write "seen" on open or skip, not only on finish, and tolerate the write failing offline without re-showing in a loop.
* Never treat a failed load of the person's record as "new". The guide must not intercept an invite, a notification link or a deep link.
* Offline: the guide is static data in the bundle, so any new route works offline with no change. A new version reaches people only at the next launch, because the worker never calls `skipWaiting`.
* Phone install, offline and notification help depends on the device. Keep it short, tie it to `docs/MANUAL-CHECKS.md` (iPhone needs Add to Home Screen first) and add a real-phone first-run check.
* The demo (HOA-65) does not exist yet. A link to it should be optional, from one place, and the guides must stand on their own.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * A welcome guide for a new member, shown on first join and reopenable from a page.
  * A Help page with a section for each feature and general tips, reachable from Settings.
  * One content source for both, as plain typed strings under the wording tests.
  * Tests that fail when a Help section is missing for a route or a link is broken.
  * Working offline, at phone width, with an accessibility test on each new route.
* **Out-of-Scope Non-Goals:**
  * On-screen hints, tooltips, coach marks and tours.
  * Search, translation, screenshots and video.
  * Usage tracking. Nothing is logged beyond the single "seen" setting.
  * A sample household for the demo.
  * Help for features that do not exist yet.

## Alternatives Weighed

* **One guide only** (scope reviewer): a single page with a short paragraph per area, deferring the Help manual until real questions arrive. Not chosen: the author wants a reference for returning users. Kept as the fallback if upkeep proves too heavy.
* **"Seen" in device preferences:** rejected, because it is one object for the whole device, not per person.
* **"Seen" per person in a device key:** not chosen as the main store, because it shows the guide again on every new phone and after a cleared browser.
* **Reusing `/welcome`:** rejected, because the gate sends a person who has a household away from it.
* **A seventh tab:** rejected, because the bar is built and tested for six.
* **Content in Markdown or JSON:** rejected, because the wording test cannot read it.
* **Hints on every screen:** rejected for this version, because each needs dismissed state, a place on every screen and a test.

## Key Decisions & Staging for Next Steps

Decided by the author (2026-11-28):
1. Two guides: a short welcome for a new member (shown on first join, reopenable as a page) and a Help page for returning users, reading from one content source.
2. "Seen" is stored per person on the device (a per-user key in `deviceKeys.ts`, cleared at sign-out), not on the server. Accepted cost: the guide shows once more on a new phone or after a cleared browser. Existing members must not all see it on the day it ships, so the rule for who counts as new needs settling in the design (for example, shown only straight after joining or creating a household, never on an ordinary launch).
3. The Help page is reached from the header, as a help control on every screen, not from Settings and not as a seventh tab. The header currently holds only the colour toggle and the sign-in control, so this adds a control and its tests, and it must stay reachable while the pending-writes banner or the offline state shows. The welcome guide is reopened from the top of the Help page.
4. Each feature's empty state gets a "How this works" link to its Help section in this version. No tooltips, tours or dismissible hints.
5. A route that is not `/welcome`. Content as typed single-line strings under the wording tests.

Still to settle in the design: the exact rule for who is shown the welcome (and that it never intercepts an invite, a notification link or a deep link, or treats a failed load as new); the creator-only invite step; the header control's placement at phone width; whether the demo link is included.
