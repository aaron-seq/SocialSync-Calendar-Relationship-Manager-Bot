# Landscape research

How comparable tools handle the jobs SocialSync covers. Known gaps in SocialSync itself are [open issues](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues), ordered in [ROADMAP.md](../../ROADMAP.md).

Checked on 28 December 2026 via public READMEs, docs, and GitHub metadata (live API values for open-source repos). Only SocialSync was exercised locally. Star counts and releases change over time.

| Job / Attribute | SocialSync | [Meerkat CRM](https://github.com/meerkatcrm/meerkat-crm) | [Monica](https://github.com/monicahq/monica) | [PingCRM](https://github.com/sneg55/pingcrm) | [Dex](https://getdex.com) | Status Quo (Google Contacts + Calendar / Sheets) |
| --- | --- | --- | --- | --- | --- | --- |
| License / model | MIT | MIT | AGPL-3.0 | AGPL-3.0 | Proprietary SaaS | Proprietary |
| Observed release / stars | 0 releases (pre-launch) | `v2.0.1` (27 Dec 2026); 327 stars | Stable `v4.1.2`, `v6.0.0-preview.3` (20 Dec 2026); 26,165 stars | Active Dec 2026; 139 stars | Active commercial SaaS | Active |
| Self-hosting / demo | Static app + Supabase; local `npm run demo` (PGlite) | Docker Compose; hosted resetting demo | Docker / Laravel + DB; hosted limited tier | Docker Compose (Postgres, Redis, Celery) | Cloud only | Cloud only |
| Contact import | By hand ([#32](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/32) planned) | CSV, vCard, CardDAV, Monica | vCard, CardDAV, API | Gmail, Telegram, X, WhatsApp, LinkedIn | 15+ syncs; CSV export | Google/Outlook CSV, vCard (drops reminders) |
| Reminders (app closed) | No ([#34](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/34)–[#36](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/36) planned) | Email (SMTP/Resend), `.ics` feeds | Email cron, CalDAV | Celery background worker | Mobile push, email digest | Birthdays via Calendar only |
| AI drafts | Groq or templates with review queue; never sends | No native AI; opt-in MCP server | No built-in AI | Claude drafts; read-only MCP server | Copilot drafts and briefs | None |

**Disambiguation:** `sneg55/pingcrm` (AGPL-3.0 personal CRM) is distinct from `inertiajs/pingcrm` (MIT Inertia.js demo app). Personal CRM `clay.earth` is distinct from B2B enrichment product `clay.com`.

## Category evidence (moderate to weak for SocialSync)

- **Recurring dates and background reminders (strong category signal, weak SocialSync demand):** Monica issues report a built-in life-event annual reminder failure, missing reminder emails, and demand for relative recurrence ([Monica #7975](https://github.com/monicahq/monica/issues/7975), [#7902](https://github.com/monicahq/monica/issues/7902), [#7846](https://github.com/monicahq/monica/issues/7846)). Meerkat CRM ships email reminders and `.ics` feeds.
- **Contact import (category parity signal):** Meerkat CRM ships CSV/vCard/CardDAV/Monica import and Monica ships vCard/CardDAV; manual entry remains SocialSync's largest onboarding gap ([#32](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/32)).
- **Privacy and numeric scores (hypothesis / unlinked community signal):** Whether users dislike numeric friendship scores or browser-side AI drafting in SocialSync specifically is unmeasured; keep the question open in launch feedback and avoid broad inbox OAuth scopes.
- **Account recovery and SocialSync demand (weak / unknown):** Personal-CRM-specific lockout frequency is weakly evidenced in public sources. SocialSync adoption, willingness to pay, and feature demand remain unmeasured.

Sources: [Monica v4.1.2 README](https://github.com/monicahq/monica/blob/v4.1.2/README.md) · [Monica license](https://github.com/monicahq/monica/blob/v4.1.2/LICENSE.md) · [Monica releases](https://github.com/monicahq/monica/releases) · [Monica 2026 update](https://monicahq.com/en/blog/new-version-of-monica-in-2026/) · [Meerkat CRM](https://github.com/meerkatcrm/meerkat-crm) · [PingCRM](https://github.com/sneg55/pingcrm) · [Dex Reminders](https://getdex.com/docs/workflows/reminders) · [Dex AI Assist](https://getdex.com/docs/ai/ai-assist) · [Dex changelog](https://getdex.com/docs/changelog/2026) · [Dex terms](https://getdex.com/termsofservice/).
