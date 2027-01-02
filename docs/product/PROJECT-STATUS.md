# Delivery checkpoint

Last verified: 2 January 2027 (Asia/Riyadh). Start here to resume. Planned work and rationale live in [ROADMAP.md](../../ROADMAP.md); validation limits live in [engineering-evidence.md](../engineering-evidence.md#never-verified).

## Current state

- **Default branch (`origin/feature/production-readiness`, `32f922b`):** merged through [#77](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/77) ([#52](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/52)). Nothing is deployed.
- **Open advisories on `32f922b` / `f5f8512`:** Dependabot alert `#1` (`minimatch@11.0.20`, moderate dev-only, `GHSA-p9q2-3w37-w9wr`) plus `js-yaml@4.3.2` (high dev-only, `GHSA-2xrw-5p2q-h55j`), `@isaacs/nonrecursive-glob-match` (`GHSA-69rp-mmxg-f33g`, moderate dev-only), and `ws@8.23.0` (4 high GHSAs, prod transitive via `@supabase/realtime-js@2.90.1`). Lockfile-only draft PR [#81](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/81) patches them.
- **Open draft PRs (none merged yet; CI status as of 2 Jan 2027):**
  - [#69](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/69) (`chore/cleanup-security-and-docs`, closes [#62](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/62)): security hardening, UI/timer/policy fixes, dead-code/CSS/comment cleanup, docs consolidation, CI alignment.
  - [#71](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/71) (`c908009`, closes [#50](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/50)): 4/4 CI `SUCCESS`.
  - [#72](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/72) (`f56ed7d`, closes [#59](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/59)): 4/4 CI `SUCCESS` (self-hosted Fontsource fonts; `120,116 B` Latin first load).
  - [#73](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/73) (`e895823`, closes [#67](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/67)): 4/4 CI `SUCCESS`; unblocks [#61](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/61).
  - [#74](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/74) (`cf78203`, closes [#51](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/51)): 4/4 CI `SUCCESS`.
  - [#75](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/75) (`5957c0a`, closes [#53](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/53)): 4/4 CI `SUCCESS`.
  - [#78](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/78) (`052e84e`, closes [#63](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/63), [#64](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/64)): 4/4 CI `SUCCESS` (incl. Postgres 15+ `rls-smoke.sh`). Adds `database/migrations/0004_lock_order_and_interaction_rpcs.sql`.
  - [#79](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/79) (`6fd4d53`, closes [#65](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/65)): 4/4 CI `SUCCESS`.
  - [#80](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/80) (`7765845`, closes [#54](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/54)): 4/4 CI `SUCCESS`.
  - [#81](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/81) (`b9bdd61`): 4/4 CI `SUCCESS` (`npm audit` = `0` when verified 31 Dec 2026).
- **Other open PRs:**
  - [#60](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/60) (Dependabot Actions, 4/4 CI `SUCCESS`; SHAs verified against upstream tags).
  - [#61](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/61) (Dependabot npm 15 updates, CI failing — blocked on [#73](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/73); re-check `npm audit` after rebase).
  - [#70](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/70) (external `KingEmma7`, closes [#57](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/57)): current head `91f39ad` ended `action_required` with 0 check runs (earlier `6e09f6f` was green). Initial comment posted 30 Dec 2026; remaining unposted review notes cover backdrop click, reopen `[data-autofocus]`, `onBlur` `:disabled`/nesting, and `contacts.tsx:13` conflict with `#69`.
  - [#76](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/76) (external `Vuap12`, closes [#55](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/55)): 4/4 CI `SUCCESS`. Initial comment posted 30 Dec 2026 (`#1E1B4B` contrast → `/90`); remaining unposted notes cover animated orb dip (`4.39:1`) and 2 pre-existing `/80` lines.
- **Database upgrades:** see [README.md](../../README.md#use-it-with-your-own-data) (plus `0004` once `#78` merges).
- **GitHub Project:** [SocialSync reliability and delivery (#15, private)](https://github.com/users/aaron-seq/projects/15).

## Blockers and next actions

- **Suggested merge order (owner decision):** `#69` → `#60` → `#81` → `#71`, `#72`, `#73` → rebase `#61` (re-check `npm audit`) → `#74`, `#75`, `#78`, `#79`, `#80` (reconciling small per-PR conflicts listed in each PR body).
- **External PR follow-up:** approve CI run on `#70` (`91f39ad`) if wanted, and decide on formal reviews for `#70` and `#76`.
- **Remaining unblocked issues:** `#56` (after `#70`, note top-layer inerting of `ToastContainer`) and `#58` (needs 320/390 px browser screenshots).
- **Blocked outside this repo:** `#7`, `#5`, `#33`–`#36` (disposable Supabase project / hosting), `#32` (redacted CSV/vCard exports), `#66` (host choice), `#68` (maintainer decisions on Git history `node_modules` and security settings).
