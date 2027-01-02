# API Reference

This document outlines the core table-wrapping SDK methods. Session/auth helpers live in `src/services/supabase.service.ts`, and Groq/template draft generation lives in `src/services/llm.service.ts`. All SDK methods return `Promise<SDKResponse<T>>`, where:

```typescript
type SDKResponse<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: Error };
```

## 1. ContactsSDK (`src/services/contactsSDK.ts`)

### `getContacts()`

Fetches all contacts ordered by `full_name`, recalculating `healthScore` (once a contact has a last-contact date) and `ghostingRiskScore` from `last_interaction_date`. The contacts bloc re-sorts by cadence urgency (`utils/cadence.ts`), most overdue first.

- **Returns**: `Promise<SDKResponse<Contact[]>>`

### `createContact(data: Partial<Contact>)`

Creates a new contact record.

- **Params**: `fullName`, `intimacyLevel`, etc.
- **Returns**: `Promise<SDKResponse<Contact>>`

`updateContact(id, updates)` and `deleteContact(id)` change one contact. Deleting also removes its events, drafts and contact logs.

Contact rows no longer log touchpoints; use `InteractionsSDK` below.

## 2. InteractionsSDK (`src/services/interactionsSDK.ts`)

The touchpoint log over `interaction_logs`. It keeps `contacts.last_interaction_date` in step, which the health score and cadence read. A `NOTE` is a memo, not a touchpoint, and never changes that date. Summaries are personal notes and are never added to LLM prompts.

### `list(contactId: string, limit = 10)`

The newest `limit` logs for one contact, newest first.

- **Returns**: `Promise<SDKResponse<InteractionLog[]>>`

### `log({ contactId, interactionType, platform?, summary?, interactionDate? })`

Inserts a log (date defaults to now, blank summary stored as null), then sets `last_interaction_date` to the newest non-`NOTE` `interaction_date` for that contact (moving forward only). If the contact update fails, `replaceLastInteraction` attempts to restore `previousLastInteractionDate` and the new log is deleted; if deleting fails too, the log stays and an `InteractionNotSyncedError` is returned.

- **Returns**: `Promise<SDKResponse<InteractionLog & { previousLastInteractionDate?: string | null }>>`. The extra field is the contact's date from before the log; pass it to `remove` as `restoreTo` to undo.

### `remove(id: string, { restoreTo? })`

Updates the contact, then deletes the log, and puts the contact's date back if the delete fails, so a failed removal can be retried. `last_interaction_date` changes only when it came from this log: it is recomputed from the remaining touchpoints and the date "Mark as sent" saved on the log, or set to null when there are none. A date that is later, or that came from anywhere else, is never moved back. `restoreTo` (the date from before the log) makes it an undo: the newer of that date and the remaining touchpoints is restored.

- **Returns**: `Promise<SDKResponse<{ contactId, interactionDate }>>` for the removed log

## 3. EventsSDK (`src/services/eventsSDK.ts`)

### `getEvents(startDate?: Date, endDate?: Date)`

Fetches events and expands recurring events over both inclusive local calendar dates (defaults to `now - 1 month` through `now + 1 year`). Database date-only values stay on the same calendar day. See [engineering-evidence.md](../../docs/engineering-evidence.md#recurring-dates) for clamping and leap-day rules.

- **Returns**: `Promise<SDKResponse<EventWithContact[]>>`

### `createEvent(data)`

Creates a new event (one-time or recurring).

- **Params**: `contactId`, `eventType`, `eventDate`, optional `eventName`, `originalYear`, `reminderDaysBefore`, `notes`, and defaults `recurrenceRule` (`'YEARLY'`), `significanceLevel` (`'MEDIUM'`), `automationOverride` (`'USE_CONTACT_DEFAULT'`).

### `deleteEvent(id)`

Deletes the stored event, which removes the whole series of a recurring one. Fails when no row was deleted.

## 4. MessagesSDK (`src/services/messagesSDK.ts`)

### `generateDraft(contactId: string, eventId?: string)`

Uses `llm.service.ts` (Groq with bounded prompt data tags, sanitized errors, and a template fallback) to generate a draft from contact and optional event context. The event must be accessible and belong to the specified contact. Failed context lookup or unsuccessful/empty generation returns an error without saving.

- **Returns**: `Promise<SDKResponse<DraftWithContext>>`
- **Approval**: See [docs/automation_policy.md](../../docs/automation_policy.md) for the full rule matrix.
- **Context**: Returned data includes `contactName`, `contactAvatar`, `healthScore`, and optional `eventType`/`eventName` for immediate rendering.
- **Scheduling**: Retains the stored event date (or generation time for an ad-hoc draft); recurring-occurrence selection and a delivery worker are not implemented.

The UI currently generates ad-hoc check-ins. Call the SDK with a stored event UUID to use event context; virtual IDs from recurrence expansion are not stored UUIDs.

### `getPendingDrafts()`

Fetches all drafts with status `WAITING_FOR_REVIEW` or `APPROVED_WAITING`.

### `approveDraft(draftId, updatedAt)`, `updateDraft(draftId, content)`, `rejectDraft(draftId)`

`updateDraft` returns `Promise<SDKResponse<{ updatedAt: string }>>` for passing to `approveDraft`. See [Queue actions](../../docs/automation_policy.md#queue-actions) for allowed state transitions and concurrency limits.

### `markSent(draftId)`, `undoMarkSent(draftId)`

Return `Promise<SDKResponse<void>>`. Transactional RPC wrappers (`database/migrations/0002_mark_draft_sent.sql` on older projects); see [ADR 0002](../../docs/adr/0002-sent-means-the-user-sent-it.md).

## 5. AccountSDK (`src/services/accountSDK.ts`)

### `exportAll()`

Reads every row the signed-in user owns. Any failed read, or a row count that differs from the server's, fails the whole export, so a partial file is never produced.

### `deleteAll()`

Deletes all of those rows in one database transaction (`delete_my_data`, from `database/migrations/0003_delete_my_data.sql` on older projects). Succeeds only when the server returns the caller's own ID. Safe to call again after a failure.

## Data Types (excerpts)

Full definitions for `Contact`, `Event`, `EventWithContact`, `InteractionLog`, and `DraftWithContext` live in [`src/types/index.ts`](../src/types/index.ts); `AccountExport` lives in [`src/services/accountSDK.ts`](../src/services/accountSDK.ts).

### `Contact`

```typescript
interface Contact {
  id: string;
  fullName: string;
  intimacyLevel: number; // 1-10
  healthScore: number; // 0-100 (Calculated)
  defaultAutoPolicy:
    | "ALWAYS_REVIEW"
    | "AUTO_SEND_LOW_RISK"
    | "ALWAYS_AUTO_SEND";
}
```

### `DraftWithContext`

```typescript
interface DraftWithContext {
  id: string;
  generatedContent: string;
  aiRationale?: string; // Explanation for the generated content
  status:
    | "PENDING_GENERATION"
    | "WAITING_FOR_REVIEW"
    | "APPROVED_WAITING"
    | "SENT"
    | "FAILED"
    | "CANCELLED";
}
```
