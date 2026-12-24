# Landscape research

How comparable tools handle the jobs SocialSync covers. Known gaps in SocialSync itself are [open issues](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues), ordered in [ROADMAP.md](../../ROADMAP.md).

Reviewed on November 5, 2026 (see also the newer README-based comparison in [README.md](../../README.md#compared-with-similar-projects), checked December 23, 2026). The matrix compares documented behavior; only SocialSync was exercised locally.

| Job | SocialSync | Monica v4.1.2 | Dex |
| --- | --- | --- | --- |
| Keep contact context | Contacts and notes | Contacts and relationship context | Contacts and relationship context |
| See recurring occasions | Calendar and browser reminders while open | Birthday and interval reminders | Fixed recurrence and last-interaction cadence |
| Prepare a check-in | Groq or template with an approval queue | No built-in AI (per README) | AI message suggestions and email handoff |

Sources include [Monica's versioned README](https://github.com/monicahq/monica/blob/v4.1.2/README.md), [Dex Reminders](https://getdex.com/docs/workflows/reminders) and [Dex AI Assist](https://getdex.com/docs/ai/ai-assist). Monica v4.1.2 is AGPLv3. Its release history includes a 2025 beta, and the maintainer described a planned rebuild in August 2026. Dex is proprietary and reports updates in its 2026 changelog. [Monica license](https://github.com/monicahq/monica/blob/v4.1.2/LICENSE.md) · [Releases](https://github.com/monicahq/monica/releases) · [Maintainer update](https://monicahq.com/en/blog/new-version-of-monica-in-2026/) · [Dex terms](https://getdex.com/termsofservice/) · [Dex changelog](https://getdex.com/docs/changelog/2026)

A small sample of Monica reports describes missing annual reminders, missing emails, and demand for relative recurrence. This supports the relevance of reliable dates in the category. Frequency, user behavior, pricing preference and demand for new SocialSync features remain unknown. [Monica #7975](https://github.com/monicahq/monica/issues/7975) · [#7902](https://github.com/monicahq/monica/issues/7902) · [#7846](https://github.com/monicahq/monica/issues/7846)
