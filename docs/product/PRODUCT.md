# SocialSync product brief

SocialSync gives people a calendar for personal occasions and a queue for reviewing check-in drafts. A draft can be edited, approved, or cancelled. Approval records the review decision. Usage, adoption, and willingness to pay are unknown.

| Audience | Job | Evidence |
| --- | --- | --- |
| Individuals keeping up with personal contacts | See the right occasion date and decide how to reconnect | Weak for SocialSync demand. The calendar and draft queue show intended use. Comparable reminder reports provide moderate evidence that dates and visibility matter in this category. [Research](GAP-AUDIT.md) |
| Maintainers and operators | Install from the lockfile, validate behavior, and understand which data and deployment controls need verification | Moderate, based on reproducible install and CI output and the tracked service boundary work. |

Contacts whose information is stored are affected by privacy decisions. Supabase provides identity and persistence, and optional Groq generation receives draft context. Live provider and tenant behavior need separate validation. [Threat model](../security/THREAT-MODEL.md)

## Roadmap

[ROADMAP.md](../../ROADMAP.md) holds what is planned and the issue for each item.

## Decided against: unattended delivery

SocialSync does not send messages. The strongest case for sending automatically is that it could save missed outreach, but there is no evidence that SocialSync users want it, and a wrong date or repeated message costs more when nobody reviews it. [Dex](https://getdex.com/docs/workflows/reminders) already documents recurring reminders and [AI drafting](https://getdex.com/docs/ai/ai-assist), so the feature would not set SocialSync apart either. Reopen this when users describe a recurring job the calendar and queue cannot meet, and a design for provider authorization, consent, cancellation and duplicate delivery exists.

## Measuring

Success is the right occasion on the right day and an app that keeps working when notifications, the network or the model provider do not. The repository checks this with fixtures. Adoption and time saved are unmeasured.
