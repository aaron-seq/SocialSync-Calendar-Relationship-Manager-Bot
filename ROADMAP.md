# Roadmap

What SocialSync is working on, in order. There are no dates: items move up as the ones before them land. Each item links its issue or pull request, where the acceptance criteria live.

## Done: merged, not deployed yet

All of this is on `feature/production-readiness` (through [#77](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/77)). Most earlier items were merged in [#47](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/47), followed by demo mode, setup docs, and table grants in [#49](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/49).

| Outcome | Tracked in | Done when |
| --- | --- | --- |
| Readable event type labels everywhere | [#52](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/52) · [#77](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/77) | One shared label map drives forms, filters, dashboard, calendar, drafts, and reminders |
| Try the app without accounts and set up new Supabase projects cleanly | [#49](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/49) | `npm run demo` runs against in-memory Postgres; `schema.sql` grants table access for post–30 May 2026 projects |
| Drafts follow the review policy, and stale queue actions are refused | [#4](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/4) · [#42](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/42) | Templates and unusable model replies always need review; a draft changed elsewhere is not approved unseen |
| Occasions show on the right day and the app works without browser notifications | [#8](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/8) · [#10](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/10) | Recurrence checked in three time zones; reminders never crash a page |
| Losing the network never costs you your account | [#39](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/39) | A failed sign-in refresh keeps the saved account; a new one is created only on a first run or by choice |
| Pages say when loading failed instead of looking empty or healthy | [#24](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/24) · [#40](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/40) | Every page shows the error with Retry; empty states appear only after a successful load |
| The calendar does what its buttons say | [#11](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/11) · [#23](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/23) · [#31](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/31) | Delete covers the series and checks the write; the filter works; the timeline counts days and shows ages |
| Forms keep your input, and cleared fields stay cleared | [#12](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/12) | Failed saves keep the form open; blanked fields are saved as empty |
| Log a catch-up in one tap and see who is overdue | [#17](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/17) · [#41](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/41) | Undo and delete always leave the right last-contact date |
| Record an approved message you sent yourself | [#20](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/20) · [#19](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/19) | Only from Approved; logs exactly once; undo works; drafts see the same contact as the Contacts page |
| Take your data out, or delete all of it | [#18](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/18) · [#44](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/44) · [#21](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/21) | The export holds every table you own and misses no row; deleting needs a typed phrase and touches nobody else |
| Deleting a contact asks first | [#22](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/22) | The question names the contact and what goes with it |
| Initial mobile layout pass on Contacts and Calendar | [#45](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/45) | Remaining 320/390 px defects tracked in [#58](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/58) |
| The app installs from the browser and opens offline | [#25](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/25) · [#38](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/38) · [#26](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/26) · [#28](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/28) · [#29](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/29) | The manifest is linked; only app files are cached; the service worker is tested |
| Live updates keep working while the app is open | [#27](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/27) | One channel per use; two lists on one table don't close each other's channel |
| Loosening an access rule fails CI | [#43](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/43) | The local database test catches a loosened write policy on every table |
| Lean repo and CI coverage checks | [#15](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/15) · [#6](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/6) · [#30](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/30) | Docs hold reference material, not delivery logs; see [#67](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/67) / [#61](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/61) for pending npm bumps |

## In review: open pull requests

| Outcome | Issue / PR | Waiting on |
| --- | --- | --- |
| Harden client/demo boundaries, fix timer and edit-policy bugs, clean up dead code and docs | [#62](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/62) · [#69](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/69) | Maintainer review & merge |
| Orbit 40–69% amber ring matching the legend | [#50](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/50) · [#71](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/71) | Maintainer review & merge |
| Event draft dates without midnight time or west-of-UTC day shift | [#51](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/51) · [#74](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/74) | Maintainer review & merge |
| Copy button on approved drafts | [#53](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/53) · [#75](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/75) | Maintainer review & merge |
| Self-host Inter, Outfit, and JetBrains Mono via Fontsource | [#59](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/59) · [#72](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/72) | Maintainer review & merge |
| Support `@supabase/supabase-js` 2.120+ and TypeScript 5.9+ | [#67](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/67) · [#73](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/73) | Maintainer review & merge (unblocks [#61](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/61)) |
| Lock-order deadlock fix, atomic interaction RPCs, and Realtime scoping | [#63](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/63) · [#64](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/64) · [#78](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/78) | Maintainer review & merge; live check in [#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7) |
| Keyset pagination and optimistic concurrency checks | [#65](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/65) · [#79](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/79) | Maintainer review & merge |
| Escape closes a contact's "⋯" menu and returns focus | [#54](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/54) · [#80](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/80) | CI & maintainer review (aligns with [#70](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/70)) |
| Patch `minimatch`, `js-yaml`, and `ws` npm advisories (lockfile only) | [#81](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/81) | CI & maintainer review |
| Keep keyboard focus inside dialogs and return it on close | [#57](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/57) · [#70](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/70) | Review updates (backdrop click, double-Escape guard, reopen focus, `onBlur` nesting, `contacts.tsx` rebase) |
| Hint-text contrast and dark date-picker icon | [#55](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/55) · [#76](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/76) | Bump `/80` → `/90` for WCAG AA on `#1E1B4B`/glass/animated orb surfaces |
| Dependency bumps (GitHub Actions & npm) | [#60](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/60) · [#61](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/61) | `#60` ready to merge after `#69`; `#61` blocked on `#73` |

## Next: planned

| Outcome | Tracked in | Done when | Waiting on |
| --- | --- | --- | --- |
| Dialog top-strip fix and Escape on remaining two overlays | [#56](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/56) | War Room and Dashboard overlays use `Modal` with inline errors and Escape | Sequence after [#70](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/70) (note top-layer inerting of `ToastContainer`) |
| Fix three small-phone layout bugs | [#58](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/58) | Details scroll/drawer, Orbit scales, cards fit at 320/390 px | Live Chrome/mobile visual check |
| Two users on a real Supabase project can't see or change each other's data | [#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7) | User B reads and changes none of user A's rows; signed-out callers see nothing; `contacts` `DELETE` filter and deadlocks checked | A disposable Supabase project |
| The Groq key never reaches the browser | [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) | Build holds no provider key; unauthenticated calls refused; daily cap per user; template fallback works; key rotated | The project above |
| HTTP security headers (CSP, clickjacking, referrer policy) | [#66](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/66) | Headers verified live on staging with fonts, Supabase, Realtime, and SW working | Host choice, [#72](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/72), and [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) |
| Owner decisions: Git history `node_modules`, security settings, Milestone 2, default branch | [#68](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/68) | Decisions recorded and authorized actions run | Maintainer |
| Bring contacts in from phone and Google exports without duplicates | [#32](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/32) | Formats parse without overwriting fields; re-import creates nothing | Real redacted export files to test with |
| Recover your account on another device with an email | [#33](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/33) | Email links to the same user id; second browser sees the same data; taken addresses refused | The project above, with email set up |
| A daily or weekly email digest at your local time | [#34](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/34) | At most 5 due contacts; nothing sent twice; one-click unsubscribe | [#33](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/33), hosted scheduler/cron, and email provider |
| Web push reminders | [#35](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/35) | iOS delivery check first; then desktop Chrome and standalone installed iOS | Hosted HTTPS build, VAPID backend, subscription table in `delete_my_data()`/`exportAll()` |
| Occasions in the calendar you already use | [#36](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/36) | Private rotatable/revocable link; no attendees, organizer, or notes; checked in Google, Apple, Outlook | Hosted function and revocable token table in `delete_my_data()` |
| Dialogs, menus, and details meet keyboard and contrast basics | [#46](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/46) | Each sub-issue ([#54](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/54)–[#58](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/58)) is merged and verified | Items above |

## Later: waiting on a trigger

| Outcome | Moves up when |
| --- | --- |
| Custom cadence, snooze, and don't-track per contact | due chips in use and a formula cadence reported as wrong (for example intimacy 10 gives every 5 days via `Math.max(2, 60 - intimacy * 5.5)`) |
| Group cadence defaults (for example family monthly) | custom cadence shipped |
| Linked contacts (partner, children) as a field | import shipped and households arrive as separate contacts |
| Drafts that use recent contact notes, off by default | Groq server function ([#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5)) shipped and an opt-in privacy design reviewed |
| Edit an event (base series first; single-occurrence exceptions later) | someone reports needing to fix an occasion without deleting and re-adding |
| CSV and vCard export | import shipped (shares its parser and fixtures) |
| Browser-hosted static PGlite demo (spike first) | timeboxed spike confirms WASM size, subpath load, mobile Safari memory, and zero prod-bundle leak |
| Telegram reminders (spike first) | email digest shipped and users ask for a chat channel |
| Server-side duplicate search | a measured contact list where client-side search is noticeably slow |

## Decided against (for now)

- **Unattended message delivery:** see [product brief](docs/product/PRODUCT.md#decided-against-unattended-delivery).
- **MCP server, `.devcontainer`, `stale.yml`, `labeler.yml` / welcome bot, automated `release.yml`:** rejected at current scale (0 releases, 1 maintainer, loopback-restricted `npm run demo` breaks Codespaces forwarding, and write-scoped bot workflows conflict with keeping workflows read-only). Revisit only when real volume justifies them.

## How items get here

A feature joins the roadmap only with public evidence that people need it, such as long-standing requests in comparable projects or reviews of comparable apps. Each feature issue links that evidence. Ideas without it stay out, however appealing.

Suggest something with the [feature request form](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/new?template=feature_request.yml).
