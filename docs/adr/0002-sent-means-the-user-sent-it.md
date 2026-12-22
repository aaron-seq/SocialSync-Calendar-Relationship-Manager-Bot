# 2. SENT means the user sent it themselves

Date: 2026-12-22. Status: accepted.

## Context

SocialSync never sends messages to contacts. After sending an approved draft themselves, users had to log the contact separately. "Mark as sent" (issue #20) records both at once and needs a draft status. `SENT` already exists in `message_queue.status`, but nothing ever set it, and its schema comment said the message was successfully sent, as if by the app.

Undo has to put back the contact's last-contact date from before the mark. That date may have been entered by hand, with no log behind it, so it cannot always be worked out from the remaining logs.

## Decision

Reuse `SENT`. It means the user confirmed that they sent the message themselves.

Two Postgres functions make each change in one transaction, with the caller's rights: `mark_draft_sent` and `undo_mark_draft_sent`. The contact log they create or delete is linked through `interaction_logs.message_queue_id`, and a partial unique index allows one log per draft. The log also stores the replaced date in `interaction_logs.previous_last_interaction_date`. Undo restores the later of that date and the newest remaining touchpoint, only while the contact still has the date the mark set, and never a later date than that one.

## Alternatives considered

- Add a `MARKED_SENT` status. It keeps `SENT` free for a sender that does not exist and is out of scope, and it adds a second final state that every query must handle.
- Several requests from the app, as for a quick log. A failure halfway leaves a sent draft with no log, or a log with no date change.
- Return the earlier date to the app and pass it back for undo. No extra column, but undo is lost on reload and the function has to trust a date from the client.

## Consequences

If an automatic sender is ever added, it must distinguish its own sends, for example through `delivery_status`, which is empty on drafts marked by the user. Existing projects need `database/migrations/0002_mark_draft_sent.sql`; without it, "Mark as sent" shows an error and changes nothing. Deleting the linked log from the contact's timeline leaves the draft `SENT` and makes undo unavailable. The smoke test covers the functions in a single session; the two-callers case rests on the row lock and the unique index.
