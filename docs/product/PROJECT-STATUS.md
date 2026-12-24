# Delivery checkpoint

Last verified: 24 December 2026 (Asia/Kolkata). Start here to pick the work up again. What is planned and why is in the [roadmap](../../ROADMAP.md); decisions and limits are in the [engineering notes](../engineering-evidence.md).

## Current state

- **Default branch (`origin/feature/production-readiness`, `f30759e`).** Includes merged PRs through [#49](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/49) (`npm run demo` and `database/schema.sql` §11 table grants). Nothing has been deployed.
- **Active branch (`chore/cleanup-security-and-docs`).** Draft PR for [#62](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/62) hardens LLM, session, service worker, and local demo server boundaries, fixes UI/timer/edit-policy/styling bugs, removes dead code and unused CSS/Tailwind tokens, colocates tests with 0 React `act(...)` warnings, and aligns docs and CI (`concurrency`, `timeout-minutes`, 3-time-zone date checks).
- **Existing Supabase projects** need `database/migrations/0001` to `0003`, in order, before the new app version. Projects created since 30 May 2026 from an older `schema.sql` also need the `grant` under section 11 of `database/schema.sql`.
- **Open PRs from Dependabot:** [#60](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/60) (Actions, CI green, pinned SHAs verified) and [#61](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/61) (npm group, CI failing — tracked in [#67](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/67)).
- **GitHub Project:** [SocialSync reliability and delivery (#15, private)](https://github.com/users/aaron-seq/projects/15), synced with open issues [#50](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/50)–[#59](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/59), [#62](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/62)–[#68](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/68), and PRs #49, #60, #61.
- **Local-only items preserved:** `launch/` and `.claude/worktrees/` (excluded via `.git/info/exclude`), plus `~/.codex/worktrees/*` (patch-identical to PR #13). `.playwright-mcp/` scratch output (159,688 bytes) was removed.

## Blocked outside this repository

- A disposable Supabase project: live access/RLS/Realtime/concurrency verification ([#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7)), server-side Groq key ([#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5)), email sign-in, digest, and push.
- Real vCard and CSV exports: contact import ([#32](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/32)).
- Maintainer decisions ([#68](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/68)): Git history `node_modules` cleanup (161.12 MB / 96.25% of uncompressed history blobs), branch protection/rulesets, code scanning, Dependabot security updates, Milestone 2 closure (0 open / 13 closed), and default-branch naming.

## Agent verification summary

Delegated subagent reviews ran from the same system (not independent human review): discovery/cartography, GitHub inventory, baseline metrics/checks, docs/health audit, two parallel domain security reviews, redacted secret/CI-pin/PR scan, test-architecture audit, fresh adversarial bypass verifier, correctness/security diff reviewer, and after-metrics/test-quality auditor. Findings from the fresh reviews (`DIFF-01`–`DIFF-10`, `VER-01`–`VER-09`, `TQ-01`–`TQ-06`) were fixed and re-tested on `chore/cleanup-security-and-docs`.

## Validation limits

- Local Windows checks cannot run `database/tests/rls-smoke.sh` (requires Postgres 15+ server binaries); CI runs it on Ubuntu.
- Live Supabase, live Groq, deployed HTTP headers, real OS notifications, and live browser rendering of the demo were not exercised locally.

## Resume here

1. Run `git status`, `git log -n 5 --oneline`, and inspect live CI on the draft PR for [#62](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/62).
2. Decide on [#60](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/60) (green Actions bump) and resolve [#67](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/67) (unblocks [#61](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/61)).
3. Pick next Milestone 4 items: [#63](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/63) (SQL lock ordering / atomic interaction RPCs), [#64](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/64) (Realtime scoping), [#65](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/65) (pagination / CAS), [#66](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/66) (CSP / security headers), [#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5), [#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7), or owner decisions in [#68](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/68).
4. To verify any change, run the checks in [CONTRIBUTING.md](../../CONTRIBUTING.md#before-opening-a-pull-request) and the [three time zones](../engineering-evidence.md#recurring-dates).
