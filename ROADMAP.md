# Roadmap

What SocialSync is working on, in order. There are no dates: items move up as the ones before them land. Each item links its issue or pull request, where the acceptance criteria live.

## Done and in review

Merged outcomes on `feature/production-readiness` (through [#77](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/77)) are summarized in [CHANGELOG.md](CHANGELOG.md). Active open pull requests, CI state, review notes, and merge order live in the [delivery checkpoint](docs/product/PROJECT-STATUS.md).

## Next: planned

| Outcome | Tracked in | Done when | Waiting on |
| --- | --- | --- | --- |
| Dialog top-strip fix and Escape on remaining two overlays | [#56](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/56) | War Room and Dashboard overlays use `Modal` with inline errors and Escape | [#70](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/70) (note top-layer inerting of `ToastContainer`) |
| Three small-phone layout bugs | [#58](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/58) | Details scroll/drawer, Orbit scales, and cards fit at 320/390 px | Live Chrome/mobile visual check |
| Live tenant isolation on real Supabase | [#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7) | User B sees/changes none of user A's rows; signed-out callers see nothing; `contacts` `DELETE` filter and deadlocks checked | Disposable Supabase project |
| Groq key moved behind a server boundary | [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) | No provider key in build; unauthenticated calls refused; daily cap; template fallback; key rotated | Disposable Supabase project |
| HTTP security headers (CSP, clickjacking, referrer policy) | [#66](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/66) | Headers verified live with fonts, Supabase, Realtime, and SW working | Host choice, [#72](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/72), and [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) |
| Owner decisions: Git history `node_modules`, security settings, Milestone 2, default branch | [#68](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/68) | Decisions recorded and authorized actions run | Maintainer |
| Contact import from phone/Google exports | [#32](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/32) | Parses without overwriting fields; re-import creates nothing | Real redacted export files |
| Email account recovery across devices | [#33](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/33) | Same user id across browsers; taken addresses refused | Disposable Supabase project with email |
| Daily or weekly email digest | [#34](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/34) | Up to 5 due contacts; no duplicates; one-click unsubscribe | [#33](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/33), cron, and email provider |
| Web push reminders | [#35](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/35) | iOS check first; desktop Chrome and standalone iOS | Hosted HTTPS build, VAPID backend, `delete_my_data()`/`exportAll()` wiring |
| Private `.ics` calendar feed | [#36](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/36) | Rotatable/revocable link; no attendees, organizer, or notes | Hosted function and revocable token table in `delete_my_data()` |
| Keyboard, contrast, and small-screen baseline | [#46](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/46) | Sub-issues [#54](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/54)–[#58](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/58) merged and verified | Items above |

## Later: waiting on a trigger

| Outcome | Moves up when |
| --- | --- |
| Custom cadence, snooze, and don't-track per contact | Due chips are in use and a formula cadence is reported wrong (e.g., intimacy 10 gives 5 days via `Math.max(2, 60 - intimacy * 5.5)`) |
| Group cadence defaults | Custom cadence shipped |
| Linked contacts (partner, children) | Import shipped and households arrive separately |
| Opt-in draft context from recent notes | [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) shipped and privacy design reviewed |
| Edit an event (series first; single-occurrence later) | Users report needing edits without delete and re-add |
| CSV and vCard export | Import shipped (shares parser and fixtures) |
| Browser-hosted static PGlite demo (spike) | Spike confirms WASM size, subpath load, mobile Safari memory, and zero prod leak |
| Telegram reminders (spike) | Email digest shipped and users ask for chat |
| Server-side duplicate search | Measured contact list where client search lags |

## Decided against (for now)

- **Unattended message delivery:** see [product brief](docs/product/PRODUCT.md#decided-against-unattended-delivery).
- **MCP server, `.devcontainer`, `stale.yml`, `labeler.yml` / welcome bot, automated `release.yml`:** skipped at current scale (0 releases, 1 maintainer, loopback-only `npm run demo` breaks Codespaces forwarding, and write-scoped bot workflows conflict with keeping workflows read-only).

## How items get here

A feature joins the roadmap only with public evidence of need (such as recurring requests or reviews of comparable apps), linked in the issue. Suggest something with the [feature request form](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/new?template=feature_request.yml).
