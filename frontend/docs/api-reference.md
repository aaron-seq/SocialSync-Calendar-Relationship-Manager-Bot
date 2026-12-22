# API Reference

This document outlines the core SDK methods available for interacting with the backend.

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

## 1a. InteractionsSDK (`src/services/interactionsSDK.ts`)

The touchpoint log over `interaction_logs`. It keeps `contacts.last_interaction_date` in step, which the health score and cadence read. A `NOTE` is a memo, not a touchpoint, and never changes that date. Summaries are personal notes and are never added to LLM prompts.

### `list(contactId: string, limit = 10)`

The newest `limit` logs for one contact, newest first.

- **Returns**: `Promise<SDKResponse<InteractionLog[]>>`

### `log({ contactId, interactionType, platform?, summary?, interactionDate? })`

Inserts a log (date defaults to now, blank summary stored as null), then sets `last_interaction_date` to the newest non-`NOTE` `interaction_date` for that contact. The update only moves the date forward, so a back-dated log never moves it back. If the contact update fails the new log is deleted again and an error is returned. If that delete fails too, the log stays and the error is an `InteractionNotSyncedError`.

- **Returns**: `Promise<SDKResponse<InteractionLog & { previousLastInteractionDate? }>>`. The extra field is the contact's date from before the log; pass it to `remove` as `restoreTo` to undo.

### `remove(id: string, { restoreTo? })`

Updates the contact, then deletes the log, and puts the contact's date back if the delete fails, so a failed removal can be retried. `last_interaction_date` changes only when it came from this log: it is recomputed from the remaining touchpoints and the date "Mark as sent" saved on the log, or set to null when there are none. A date that is later, or that came from anywhere else, is never moved back. `restoreTo` (the date from before the log) makes it an undo: the newer of that date and the remaining touchpoints is restored.

- **Returns**: `Promise<SDKResponse<{ contactId, interactionDate }>>` for the removed log

## 2. EventsSDK (`src/services/eventsSDK.ts`)

### `getEvents(startDate, endDate)`

Fetches events and expands recurring events over both inclusive local calendar dates. Database date-only values stay on the same calendar day. Weekly and monthly expansion starts near the requested range. Short months use their last day for an anchor such as the 31st, and later months restore the anchor when possible. Annual February 29 occurrences use March 1 in non-leap years. Annual occasions can still appear before the anchor year.

- **Returns**: `Promise<SDKResponse<EventWithContact[]>>`

### `createEvent(data)`

Creates a new event (one-time or recurring).

- **Params**:
  - `recurrenceRule`: 'ONCE' | 'YEARLY' | 'MONTHLY' | 'WEEKLY'
  - `reminderDaysBefore`: number[]

### `deleteEvent(id)`

Deletes the stored event, which removes the whole series of a recurring one. Fails when no row was deleted.

## 3. MessagesSDK (`src/services/messagesSDK.ts`)

### `generateDraft(contactId: string, eventId?: string)`

Uses `llm.service.ts` (Groq, with a template fallback) to generate a draft from contact and optional event context. The event must be accessible and belong to the specified contact. Failed context lookup or unsuccessful/empty generation returns an error without saving.

- **Returns**: `Promise<SDKResponse<DraftWithContext>>`
- **Approval**: Applies event override → contact default → significance. Templates and missing model provenance always require review. See [approval policy](../../docs/automation_policy.md).
- **Context**: Returned data includes `contactName`, `contactAvatar`, `healthScore`, and optional `eventType`/`eventName` for immediate rendering.
- **Scheduling**: Retains the stored event date (or generation time for an ad-hoc draft); recurring-occurrence selection and a delivery worker are not implemented by this method.

The UI currently generates ad-hoc check-ins. Call the SDK with a stored event UUID to use event context; virtual IDs from recurrence expansion are not stored UUIDs.

### `getPendingDrafts()`

Fetches all drafts with status `WAITING_FOR_REVIEW` or `APPROVED_WAITING`.

### `approveDraft(draftId, updatedAt)`, `updateDraft(draftId, content)`, `rejectDraft(draftId)`

Approval requires `WAITING_FOR_REVIEW` and an `updatedAt` equal to the one loaded with the draft, so text changed in another tab is not approved unseen. `updateDraft` returns the new `updatedAt`. Edit/cancel accept review or approved drafts; editing trims nonblank content and resets approval. Each update filters by ID and allowed status and checks that exactly one row was returned. Missing/inaccessible/ineligible drafts return failure instead of success. Two edits at the same time are not detected; the last one wins.

### `markSent(draftId)`, `undoMarkSent(draftId)`

Return `Promise<SDKResponse<void>>`. `markSent` takes an approved draft to `SENT` and logs one interaction for the contact; `undoMarkSent` takes both back. Each is one database transaction and needs `database/migrations/0002_mark_draft_sent.sql` on older projects.

The app never sends messages. `SENT` means the user said they sent it.

## 4. AccountSDK (`src/services/accountSDK.ts`)

### `exportAll()`

Reads every row the signed-in user owns. Any failed read, or a row count that differs from the server's, fails the whole export, so a partial file is never produced.

### `deleteAll()`

Deletes all of those rows in one database transaction (`delete_my_data`, from `database/migrations/0003_delete_my_data.sql` on older projects). Succeeds only when the server returns the caller's own ID. Safe to call again after a failure.

## Data Types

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
