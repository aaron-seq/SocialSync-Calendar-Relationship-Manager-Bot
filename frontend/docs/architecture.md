# SocialSync Architecture Documentation

## 1. System Overview

SocialSync is a React-based Progressive Web App (PWA) designed to manage relationships through "High-Touch" interactions. It uses a **BLoC (Business Logic Component)** pattern to separate UI from business logic and communicates with Supabase data through a dedicated **SDK Layer**.

```mermaid
graph TD
    User[User Interface] --> BLoC[BLoC Layer (Hooks)]
    BLoC --> SDK[SDK Layer (Static Classes)]
    SDK --> Supabase[Supabase Client]

    subgraph "Frontend Architecture"
        UI[Components / Pages]
        BLoC
        SDK
        Utils[Utilities / Helpers]
    end

    subgraph "Backend"
        Supabase
        DB[(Postgres DB)]
        Realtime[Realtime Service]
    end

    Supabase --> DB
    Supabase --> Realtime
    Realtime -.-> BLoC
```

## 2. State Management (BLoC Pattern)

We use the **BLoC (Business Logic Component)** pattern adapted for React custom hooks. This ensures that:

- **UI Components** are purely presentational.
- **Business Logic** is isolated in hooks (e.g., `useContacts`).
- **State** is managed locally within the BLoC or via Context if shared.

### Example Flow: Creating a Contact

1. `ContactForm` calls `createContact` from `useContacts` hook.
2. `useContacts` sets `isLoading` state.
3. `useContacts` calls `ContactsSDK.createContact(data)`.
4. `ContactsSDK` transforms data and calls `supabase.from('contacts').insert(...)`.
5. `ContactsSDK` returns a standardized `SDKResponse`.
6. `useContacts` updates local state or handles errors based on `SDKResponse`.

## 3. SDK Layer Design

The SDK layer consists of static classes that act as the **sole entry point** for all backend interactions.

**Key Responsibilities:**

- **Data Mapping**: Transforming Snake_case (DB) <-> CamelCase (Frontend).
- **Error Handling**: Catching Supabase errors and returning standardized result objects.
- **Telemetry**: Logging all API calls for performance monitoring.
- **Business Calculations**: Applying logic like `healthScore` calculation on fetch.

## 4. AI Integration Flow

`llm.service.ts` calls Groq to generate context-aware drafts and uses identified fallback templates when the provider is unconfigured or unavailable. `MessagesSDK` maps contact/event context, applies the [approval policy](../../docs/automation_policy.md), and persists the result. Templates require review. The browser currently holds the optional Groq key; [server-side credential handling](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) is required before public deployment. Approval updates queue state; no delivery worker is present.

```mermaid
sequenceDiagram
    participant UI as Contacts or Dashboard
    participant Bloc as MessagesBloc
    participant SDK as MessagesSDK
    participant AI as LLMService
    participant DB as Supabase

    UI->>Bloc: generateDraft(contactId)
    Bloc->>SDK: generateDraft(contactId)
    SDK->>DB: Fetch Contact & Event Context
    DB-->>SDK: Contact Context
    SDK->>AI: generateDraftContent(contact, event)
    AI-->>SDK: { content, rationale }
    SDK->>DB: insert into message_queue
    DB-->>SDK: Draft Record
    SDK-->>Bloc: DraftWithContext
    Bloc-->>UI: Update State
```

## 5. Directory Structure

```
src/
├── bloc/           # Business Logic Components (Custom Hooks)
│   ├── contacts/
│   ├── events/
│   └── messages/
├── components/     # UI Components
│   ├── forms/
│   ├── ui/         # Generic UI (Buttons, Cards)
│   └── ...
├── services/       # SDK Layer & External Services
│   ├── contactsSDK.ts
│   ├── eventsSDK.ts
│   ├── messagesSDK.ts
│   └── llm.service.ts
├── types/          # TypeScript Definitions
└── utils/          # Helper Functions (Math, Date, etc.)
```

## 6. Design decisions

### BLoC hooks per domain

Each domain (contacts, events, messages) has one module in `src/bloc/<domain>/` that holds its custom hook and the pure helpers it uses, such as `sortContacts` or `getEventsInRange`. This keeps components presentational and lets logic be tested on its own: pure helpers are tested directly, and hooks such as `useMessages` are tested with `renderHook` against a mocked SDK. Components do not import `services/`; pages reach data through a bloc. The Settings page is the exception: it reads configuration status from `services/` directly.

### Layered approval policy

Whether a draft needs review is decided in layers: an event's override first, then the contact's default policy, then the event's significance. This gives control over a single occasion, sensible defaults per contact, and a safe fallback: unknown values go to review, and the low-risk policy approves only low- or medium-significance events. Fallback templates always need review. The exact rules are in the [approval policy](../../docs/automation_policy.md) and `src/utils/automation-policy.ts`.
