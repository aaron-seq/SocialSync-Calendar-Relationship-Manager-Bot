# SocialSync Architecture Documentation

## 1. System Overview

SocialSync is a React-based Progressive Web App (PWA) designed to help people keep up with personal contacts and recurring occasions. It uses a **BLoC (Business Logic Component)** pattern to separate UI from business logic and communicates with Supabase data through a dedicated **SDK Layer**.

```mermaid
graph TD
    subgraph browser ["Browser"]
        UI["Pages and components"] --> BLoC["BLoC layer (hooks)"]
        BLoC --> SDK["SDK layer (static classes)"]
        BLoC --> Utils["Utilities (pure functions)"]
        SDK --> Utils
        Live["useRealtime hook"] -.-> BLoC
    end

    subgraph supabase ["Supabase"]
        DB[("Postgres with row-level security")] --> Realtime["Realtime"]
    end

    SDK --> DB
    Realtime -.-> Live
```

## 2. State Management (BLoC Pattern)

We use the **BLoC (Business Logic Component)** pattern adapted for React custom hooks. This ensures that:

- **UI Components** are purely presentational.
- **Business Logic** is isolated in hooks (e.g., `useContacts`).
- **State** lives in each hook; pages that use the same bloc each load their own copy.

### Example Flow: Creating a Contact

1. `ContactForm` calls its `onSubmit` prop, and the page passes the data to `addContact` from `useContacts`.
2. `useContacts` calls `ContactsSDK.createContact(data)`.
3. `ContactsSDK` transforms data and calls `supabase.from('contacts').insert(...)`.
4. `ContactsSDK` returns a standardized `SDKResponse`.
5. On success `useContacts` loads the list again. On failure it throws, so the form stays open with its input.

## 3. SDK Layer Design

The SDK layer consists of static classes that every read and write goes through. The one other user of the Supabase client is `hooks/useRealtime.ts`, which only listens for changes so that a bloc knows when to load again.

**Key Responsibilities:**

- **Data Mapping**: Transforming Snake_case (DB) <-> CamelCase (Frontend).
- **Error Handling**: Catching Supabase errors and returning standardized result objects.
- **Telemetry**: Timing each call and logging timings/events to the browser console in development; errors are logged via `logger.error` in development and production. Nothing is sent anywhere.
- **Business Calculations**: Applying logic like `healthScore` calculation on fetch.

## 4. AI Integration Flow

`llm.service.ts` calls Groq to generate context-aware drafts and uses identified fallback templates when the provider is unconfigured or unavailable. `MessagesSDK` maps contact/event context, applies the [approval policy](../../docs/automation_policy.md), and persists the result. Templates require review. The browser currently holds the optional Groq key; [server-side credential handling](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) is required before public deployment. Approval updates queue state; no delivery worker is present.

```mermaid
sequenceDiagram
    participant UI as Contacts or Dashboard
    participant Bloc as useMessages (useDrafts)
    participant SDK as MessagesSDK
    participant AI as llm.service.ts
    participant Policy as determineDraftStatus
    participant DB as Supabase

    UI->>Bloc: generateDraft(contactId)
    Bloc->>SDK: generateDraft(contactId, eventId?)
    SDK->>DB: Fetch Contact & optional Event
    DB-->>SDK: Contact (& Event)
    SDK->>AI: generateDraftContent(contact, event)
    AI-->>SDK: { content, rationale, modelUsed }
    SDK->>Policy: determineDraftStatus(policy, event, modelUsed)
    Policy-->>SDK: status
    SDK->>DB: insert into message_queue
    DB-->>SDK: Draft Record
    SDK-->>Bloc: SDKResponse of DraftWithContext
    Bloc-->>UI: Update State
```

## 5. Directory Structure

```
demo/               # Local stand-in for Supabase, used by npm run demo
src/
├── App.tsx         # Sign-in, then the routes
├── bloc/           # Business Logic Components (Custom Hooks)
│   ├── account/
│   ├── contacts/
│   ├── events/
│   ├── interactions/
│   └── messages/
├── components/     # UI Components
│   ├── forms/
│   ├── ui/         # Generic UI (cards, dialogs, toasts)
│   └── ...
├── hooks/          # Realtime, reminders and reloading together
├── layouts/        # Navigation and page frame
├── lib/            # Logger and class name helpers
├── pages/          # One file per screen
├── services/       # SDK Layer & External Services
│   ├── accountSDK.ts
│   ├── contactsSDK.ts
│   ├── eventsSDK.ts
│   ├── interactionsSDK.ts
│   ├── llm.service.ts
│   ├── messagesSDK.ts
│   └── supabase.service.ts  # Client and sign-in
├── styles/         # Global CSS
├── types/          # TypeScript Definitions
└── utils/          # Helper Functions (Math, Date, etc.)
```

## 6. Design decisions

### BLoC hooks per domain

Each domain (account, contacts, events, interactions, messages) has one module in `src/bloc/<domain>/` that holds its custom hook and the pure helpers it uses, such as `sortContacts` or `getEventsInRange`. This keeps components presentational and lets logic be tested on its own: pure helpers are tested directly, and hooks such as `useMessages` are tested with `renderHook` against a mocked SDK. Components do not import `services/`; pages reach data through a bloc. Exceptions: `App.tsx` imports `supabase.service.ts` (session gate) and `llm.service.ts` (`isLLMConfigured`), and `hooks/useRealtime.ts` subscribes to Supabase Realtime.

### Layered approval policy

Approval evaluates event override, then contact default policy, then event significance, and fails closed to review for fallback templates or missing model provenance. See the authoritative rules in [docs/automation_policy.md](../../docs/automation_policy.md) and `src/utils/automation-policy.ts`.
