# Changelog

Changes that people using SocialSync would notice. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). There are no releases yet; the first will use [semantic versioning](https://semver.org/).

## [Unreleased]

### Added

- `npm run demo`: try the app with sample people and no accounts.
- Log a catch-up in one tap, with undo, and see who is overdue under **Reach out today**.
- **Mark as sent** for an approved draft, which logs the contact once and can be undone.
- Search and filter contacts by tag.
- Export all your data as one JSON file, or delete all of it, from Settings.
- The age someone turns, when the birth year is known.

### Changed

- Templates and drafts from an unknown model always wait for review, and editing an approved draft needs a new approval.
- Deleting a contact asks first and names what goes with it.
- Existing Supabase projects need `database/migrations/0001` to `0003`, in order.

### Fixed

- `schema.sql` works on Supabase projects made since 30 May 2026. Before, every page failed with "permission denied".
- A lost connection no longer replaces your saved account with an empty one.
- Pages say when loading failed, instead of looking empty.
- Birthdays and recurring events show on the right local day.
- Reminders no longer crash browsers that don't support notifications.

### Security

- The database's helper views follow each user's access rules.
- The app's offline cache no longer stores personal data.
- Dependencies with known advisories were updated.

[Unreleased]: https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/commits/feature/production-readiness
