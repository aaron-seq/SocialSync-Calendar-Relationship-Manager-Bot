<div align="center">

# SocialSync

**An open-source personal CRM. See who you're overdue to contact, get a message drafted, and send it yourself.**

[![CI](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/actions/workflows/ci.yml/badge.svg?branch=feature/production-readiness)](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Good first issues](https://img.shields.io/github/issues/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/good%20first%20issue?label=good%20first%20issues&color=7057ff)](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)

[Try the demo](#try-the-demo) · [Use it with your own data](#use-it-with-your-own-data) · [How it works](#how-it-works) · [Contribute](#contribute) · [Roadmap](ROADMAP.md) · [All docs](docs/README.md)

<img src="docs/images/dashboard.webp" width="900" alt="The SocialSync home page. Eight people circle the centre of the Orbit view. Beside it, a list called Reach out today shows Aiko Tanaka overdue by 21 days, Daniel Okafor by 9 days and Maya Fernandes by 4 days.">

</div>

## Try the demo

You need [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org/) 20.19+, 22.13+, or 24+ (CI runs Node 22; see `engines` in [`frontend/package.json`](frontend/package.json)). You don't need an account or an API key.

```sh
git clone https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot.git socialsync
cd socialsync/frontend
npm ci
npm run demo
```

Your browser opens `http://127.0.0.1:3100` with eight made-up people, their upcoming events and three drafts. Things to try:

1. On **Orbit**, look at **Reach out today**, then log a catch-up with the check mark beside a name.
2. In **War Room**, edit a draft, approve it, and choose **Mark as sent**.
3. In **Contacts**, open that person. A **Message sent** entry appears in their recent contact.

The demo keeps its data in memory on your computer, so stopping it (Ctrl+C) resets everything. Only the fonts are loaded from the internet, from Google Fonts.

<img src="docs/images/review-flow.webp" width="800" alt="A draft congratulating Tom Becker is edited, approved and marked as sent. Tom's contact page then lists the message under recent contact.">

<details>
<summary><b>More pictures: War Room and Contacts</b></summary>

<img src="docs/images/review.webp" width="800" alt="War Room, with a draft for Tom Becker, the reason for its wording, and buttons to approve, edit or cancel it.">

<img src="docs/images/contacts.webp" width="800" alt="The contact list sorted by who is most overdue, with Daniel Okafor's details, health score and recent contact beside it.">
</details>

## What it does

- **Shows who to contact.** Closer people come up more often. The Orbit view and **Reach out today** show who is overdue.
- **Remembers dates.** Birthdays, anniversaries and one-off events, with the age someone turns when you know the birth year.
- **Drafts messages.** From [Groq](https://groq.com/) if you add a key, or from built-in templates if you don't. Template drafts always wait for your review. For Groq drafts, each contact and event has a review setting. The contact form suggests automatic approval for people you mark as less close, and you can change that.
- **Never sends anything.** You copy the message, send it yourself, and mark it as sent. That logs the contact for you.
- **Keeps your data yours.** It lives in your own Supabase project. Export it as one JSON file, or delete all of it, from Settings.

> [!IMPORTANT]
> This is an early version with no hosted app. Your account is tied to one browser: if you clear its data, you can't get back in ([#33](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/33)). Export now and then. Reminders appear only while the app is open.

## Use it with your own data

The app stores your data in a [Supabase](https://supabase.com/) project that you own. Do the demo's `git clone` and `npm ci` first. The links below open the right page and ask which project you mean.

1. Create a **new** project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Open the [SQL editor](https://supabase.com/dashboard/project/_/sql/new), paste in all of [`database/schema.sql`](database/schema.sql), and select **Run**. Do this once: the file creates everything and can't be run twice.
3. Open the [sign-in providers](https://supabase.com/dashboard/project/_/auth/providers) and turn on **anonymous sign-ins**.
4. In `frontend/`, copy `.env.example` to `.env`. Fill in the project URL and the publishable key (`sb_publishable_…`) from your project's **Connect** dialog. An older `anon` key works too.
5. In `frontend/`, run `npm run dev`. Your browser opens `http://localhost:3000`.

You should see an empty Orbit page that says **No contacts yet**. If not, see [Troubleshooting](#troubleshooting).

> [!WARNING]
> Never put a secret key (`sb_secret_…` or `service_role`) in `.env`. Everything in that file that starts with `VITE_` ends up in the browser, where anyone who can open your site can read it. That includes the optional `VITE_GROQ_API_KEY`, so use it only on your own computer until [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5) is done.

A project made from an earlier `schema.sql` needs the files in [`database/migrations`](database/migrations), in order. Projects created since 30 May 2026 from an older `schema.sql` also need the `grant` under section 11 of [`database/schema.sql`](database/schema.sql) (see [Troubleshooting](#troubleshooting)).

## How it works

A React app in the browser talks straight to Supabase. There is no server of our own: the database decides which rows you can see.

```mermaid
flowchart LR
    UI["Pages and components<br/>src/pages, src/components"] --> Bloc["State hooks<br/>src/bloc"]
    Bloc --> Services["Services<br/>src/services"]
    Services --> DB[("Supabase<br/>Postgres, row-level security")]
    Services -. "optional" .-> Groq["Groq<br/>message drafts"]
    DB -. "live updates" .-> Bloc
```

```
database/       Schema, migrations and the row-level security test
docs/           Decisions, limits, threat model and product research
frontend/
├── demo/       The local stand-in for Supabase behind npm run demo
├── docs/       Architecture and API reference
└── src/        The app
```

Built with React 19, TypeScript, Vite, Tailwind CSS and Supabase. More in the [architecture guide](frontend/docs/architecture.md).

## Contribute

The demo is enough to work on most of the app, so you can start without a Supabase project. Pick a [good first issue](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) and read [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems [privately](SECURITY.md).

## Compared with similar projects

Checked from each project's README and GitHub metadata on 28 December 2026. All four open-source options can be self-hosted.

| | SocialSync | [Meerkat CRM](https://github.com/meerkatcrm/meerkat-crm) | [Monica](https://github.com/monicahq/monica) | [PingCRM](https://github.com/sneg55/pingcrm) |
| --- | --- | --- | --- | --- |
| Choose it for | A short list of who to contact, with drafts to review | An address book synced with your phone | A detailed record of the people in your life | Networking across email and chat apps |
| Try it | Local `npm run demo` (no account) | Hosted demo (resets) or Docker | Self-host or hosted tier | Docker self-host |
| Message drafts | Yes, never sent for you | No native AI (opt-in MCP) | No built-in AI | Yes (Claude), never sent for you |
| Reminders when the app is closed | No, [planned](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/34) | Email and `.ics` feeds | Email and CalDAV | Background worker |
| Bringing contacts in | By hand, [import planned](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/32) | CSV, vCard, CardDAV, Monica | vCard, CardDAV, API | Gmail, Telegram, X, WhatsApp, LinkedIn |
| License | MIT | MIT | AGPL-3.0 | AGPL-3.0 |

<sub>Not affiliated with `inertiajs/pingcrm` (Inertia.js demo app). Details and sources in [landscape research](docs/product/GAP-AUDIT.md).</sub>

## Troubleshooting

<details>
<summary><b>The app says "Connect your database"</b></summary>

`frontend/.env` is missing or one of its two Supabase values is empty. Fill both in and restart `npm run dev`. To look around without a project, run `npm run demo` instead.
</details>

<details>
<summary><b>The app says "Could not sign in"</b></summary>

If the message mentions anonymous sign-ins, turn them on (step 3 above). Otherwise check that the project URL and `VITE_SUPABASE_ANON_KEY` (publishable/`anon` key, not a secret key) are right and that the project isn't paused in the Supabase dashboard.
</details>

<details>
<summary><b>The app says "permission denied for table contacts"</b></summary>

Your project was set up with an older `schema.sql` that relied on access Supabase no longer gives by default. Open the [SQL editor](https://supabase.com/dashboard/project/_/sql/new) and run the last statement of [`database/schema.sql`](database/schema.sql), the `grant` under "11. TABLE ACCESS".
</details>

<details>
<summary><b>"Port 3100 is already in use"</b></summary>

The demo is already running in another terminal. Use that one, or stop it with Ctrl+C.
</details>

<details>
<summary><b>On Windows: "An Application Control policy has blocked this file"</b></summary>

Windows refused the native part of Rollup, a build tool. It's a setting on that computer, not a fault in the project, and it can come and go. Ask whoever manages the computer to allow it, or use another machine. Don't turn the protection off for this.
</details>

## License

[MIT](LICENSE)
