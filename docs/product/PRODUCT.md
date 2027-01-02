# SocialSync product brief

SocialSync gives people a calendar for personal occasions and a queue for reviewing check-in drafts. A draft can be edited, approved, or cancelled; approval records the review decision. Adoption, time saved, and willingness to pay are unmeasured.

| Audience | Job | Evidence |
| --- | --- | --- |
| Individuals keeping up with contacts | See the right occasion date and decide how to reconnect | Weak for SocialSync demand; moderate category signal from comparable reminder issues ([Research](GAP-AUDIT.md)) |
| Maintainers and operators | Install from lockfile, validate behavior, track unverified controls | Moderate (reproducible `npm ci`, CI checks, tracked boundary issues) |

Stored contact records carry privacy impact. Supabase handles identity and persistence; optional Groq receives draft context. Live provider/tenant checks are pending ([Threat model](../security/THREAT-MODEL.md)).

## Requirements

| ID | Requirement | Status / Evidence |
| --- | --- | --- |
| `FR-01` | Contact and notes CRUD with search, tag filter, and due filter | Implemented (`contactsSDK.ts`, `contacts.bloc.ts`) |
| `FR-02` | Recurring occasions calendar on local calendar days with birthday turning-age | Implemented (`date-logic.ts`, `eventsSDK.ts`) |
| `FR-03` | Keep-in-touch cadence and "Reach out today" list capped at 5 | Implemented (`cadence.ts`, `reach-out-card.tsx`) |
| `FR-04` | Touchpoint logging and undo preserving manual dates | Implemented; atomic RPCs and lock order in [#63](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/63) |
| `FR-05` | Draft generation with fail-closed review policy and manual **Mark as sent** + undo | Implemented (`automation-policy.ts`, `mark_draft_sent`); Copy button in [#53](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/53) |
| `FR-06` | Full user-owned JSON export and atomic delete-all | Implemented (`accountSDK.ts`, `delete_my_data()`) |
| `FR-07` | Account-free local demo running `database/schema.sql` in PGlite | Implemented (`frontend/demo/supabase.ts`) |
| `FR-08` | Non-goal: unattended outbound message delivery | Rejected (see below) |
| `NFR-01` | Date and reminder checks pass in `UTC`, `Asia/Kolkata`, and `America/Los_Angeles` | Enforced in CI (`.github/workflows/ci.yml`) |
| `NFR-02` | Degrade without crashing when notifications, refresh, or Groq fail | Implemented (`useReminders.ts`, `supabase.service.ts`, `llm.service.ts`) |
| `NFR-03` | Reproducible `npm ci` + CI checks with SHA-pinned Actions | Enforced in CI |
| `NFR-04` | Paginated list reads (`count: 'exact'`) and optimistic concurrency checks | Tracked in [#65](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/65) |
| `NFR-05` | Keyboard, focus, contrast, and small-screen usability baseline | Tracked in [#46](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/46) ([#54](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/54)–[#58](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/58)) |
| `SR-01` | Tenant isolation via RLS, `security_invoker` views, and `TABLE ACCESS` grants | Local Postgres CI; live Supabase pending ([#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7)) |
| `SR-02` | No provider API key in deployed browser bundles | Blocked on [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) |
| `SR-03` | Prompt-data minimization (`interaction_logs.summary` excluded; opt-in draft notes deferred to ROADMAP "Later") | Implemented (`interactionsSDK.ts`, `llm.service.ts`) |
| `SR-04` | Service worker caches only allowlisted same-origin assets; validates push payloads | Implemented (`frontend/public/sw.js`) |
| `SR-05` | Deployed CSP and HTTP security headers | Tracked in [#66](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/66) |
| `SR-06` | Local demo bound to `127.0.0.1:3100` with `Host`/`Origin`/`Content-Type` checks | Implemented (`frontend/demo/supabase.ts`) |
| `SR-07` | Preserve anonymous sessions on transient errors; wire new tables into export/delete/grants | Implemented (`supabase.service.ts`, `accountSDK.ts`, `schema.sql`) |

## Roadmap

[ROADMAP.md](../../ROADMAP.md) holds what is planned and the issue for each item.

## Open UX decision: health score vs days since contact

`contact-form.tsx` via `suggestAutoPolicy` suggests `ALWAYS_AUTO_SEND` for intimacy `1–3` and `AUTO_SEND_LOW_RISK` for intimacy `4–7` (only `8–10` keeps `schema.sql`'s default `ALWAYS_REVIEW`), and the hand-tuned health `%` score sits alongside plain overdue days (`DueChip`). Keep `ALWAYS_REVIEW` alignment and leading with plain days-since-contact under review before any public launch.

## Decided against: unattended delivery

SocialSync does not send messages. The strongest case for sending automatically is that it could save missed outreach, but there is no evidence that SocialSync users want it, and a wrong date or repeated message costs more when nobody reviews it. [Dex](https://getdex.com/docs/workflows/reminders) already documents recurring reminders and [AI drafting](https://getdex.com/docs/ai/ai-assist), so the feature would not set SocialSync apart either. Reopen this when users describe a recurring job the calendar and queue cannot meet, and a design for provider authorization, consent, cancellation and duplicate delivery exists.

## Measuring

Success is the right occasion on the right day and graceful degradation when notifications, the network, or Groq fail—currently checked only with fixtures.
